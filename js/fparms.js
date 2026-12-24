/* fparms.js — FIRST-PERSON VIEWMODEL: gloved hands, forearms and a rifle, all built from code (no skin shown).
   FOUR MOTION STATES (modelled on Call of Duty: Modern Warfare), chosen from the player's real velocity and whether a weapon
   is equipped (F draws / holsters it):
     1 unarmedWalk   : LOW READY GUARD: hands held low at the bottom corners of the view, only a faint step bob and breathing
     2 unarmedSprint : hands pump alternately forward/back in the lower peripheral view (each one dips toward the bottom edge)
     3 armedWalk     : rifle LEVEL in the lower-right hip-fire position, very subtle slow breathing / step sway
     4 armedSprint   : rifle tilted DIAGONALLY across the chest (both hands on it), swung left-to-right in a weighted arc,
                       with a roll on every step (and a lagging roll/yaw for weight and inertia)
   Each state keeps its own weight (0..1) that is smoothed every frame, so switching between states never snaps.
   TUNING: every state has  frequency (speed),  amplitude (intensity)  and  smoothing  in Game.fparms.params.
           Press T in first person for a live slider panel (Esc frees the mouse), or edit Game.fparms.params in the console.
   Gear reference: combat-shirt sleeves in desert camo ripstop, velcro cuffs, tactical gloves with a hard knuckle shell.
   Game.fparms.attach(camera) / detach() / setArmed(true|false). */
Game.fparms = (function () {
  const U = Game.utils;
  let scene = null, mats = null, shown = false, armed = false, equip = 0, t = 0, strafe = 0, lagX = 0, lagP = 0;
  let vm = null, vmFree = null, freeArms = [];                 // vm = armed unit (hands + rifle), vmFree = arms hanging at the sides
  const w = { uw: 0, us: 0, aw: 0, as: 0 };                    // smoothed weight of each of the 4 states
  const ph = { uw: 0, us: 0, aw: 0, as: 0 };                   // each state's own phase (advances with its frequency and your speed)
  let panel = null;
  let kickV = 0, sight = 0;
  // Moving action and coated sight share the same local frame as the rifle.
  let action, recoil=0, roll=0, cycle=1;
  function fittings(){
    const B=BABYLON,M=B.MeshBuilder;
    const optic=new B.StandardMaterial("coated sight",scene);
    optic.diffuseColor.set(.08,.23,.26);
    optic.emissiveColor.set(.03,.12,.15);
    optic.specularColor.setAll(.25);
    optic.alpha=.125; optic.backFaceCulling=false;
    const glass=M.CreateDisc("Rook.Lens",{radius:.032,tessellation:32},scene);
    glass.position.set(0,.226,.052);
    glass.material=optic;
    const trim=[];
    for(const s of [-1,1]){
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6;
        const rib=M.CreateBox("knurl",{width:.012,height:.0025,depth:.003},scene);
        rib.position.set(s*.048,.226+.014*Math.cos(a),.038+.014*Math.sin(a));
        rib.rotation.x=a;trim.push(rib);
      }
      // Receiver protection rails, with a hood over the reciprocating bolt.
      const rail=M.CreateBox("guard",{width:.006,height:.007,depth:.102},scene);
      rail.position.set(s*.032,.141,.05);trim.push(rail);
    }
    const hardware=B.Mesh.MergeMeshes(trim,true,true);
    hardware.name="Rook.Hardware";hardware.material=mats.hard;
    action=M.CreateBox("Rook.Action",{width:.067,height:.013,depth:.047},scene);
    action.material=mats.gun;
    action.position.set(0,.129,.038);
    for(const part of [hardware,action,glass]){
      part.parent=vm;part.isPickable=false;part.renderingGroupId=1;
    }
  }


  // ====== PUBLIC TUNING VALUES (edit here, or live with the T panel / console: Game.fparms.params) ======
  //   frequency = speed of the motion (radians per second)     amplitude = overall intensity (1 = as designed)
  //   smoothing = how fast this state blends in and out (higher = quicker)   The other numbers shape the motion (metres / radians).
  const params = {
    unarmedWalk:   { frequency: 4.0,  amplitude: 1.0, smoothing: 6, sway: 0.004, bobY: 0.005, swingZ: 0.006, pitch: 0.015 },
    unarmedSprint: { frequency: 10.0, amplitude: 1.0, smoothing: 8, pumpZ: 0.11, pumpY: 0.035, pitch: 0.22, roll: 0.16, drop: 0.012 },
    armedWalk:     { frequency: 3.4,  amplitude: 1.0, smoothing: 5, sway: 0.003, bob: 0.0022, roll: 0.004 },
    armedSprint:   { frequency: 11.0, amplitude: 1.0, smoothing: 5.5, sweepX: 0.06, dipY: 0.022, arcY: 0.012, rollStep: 0.07, roll: 0.10,
                     yaw: 0.10, lag: 0.7, liftPitch: 0.35, turnYaw: 0.85, tiltRoll: 0.45, dropY: 0.03 },
    general:       { equipSpeed: 5, walkSpeed: 3.8, sprintSpeed: 6.6, moveThreshold: 0.4, sprintThreshold: 5.2, breathing: 1.0, lookLag: 1.0 }
  };

  // ---- layout (camera space: +x right, +y up, +z forward) ----
  const ORIGIN = { x: 0.19, y: -0.205, z: 0.47 };  // ARMED hip-fire: centre of the right palm (lower right); the rifle and left hand sit relative to it
  const BASE_YAW = -0.04, BASE_PITCH = 0.0;        // rifle is LEVEL, pointing almost straight ahead
  const GUN = { x: 0, y: 0.115, z: 0.05 };         // rifle centre in viewmodel space (puts its pistol grip in the right palm)
  const PALM = 0.107;                              // wrist -> palm centre distance
  // each hand: palm centre, forearm direction (elbow -> hand), roll of the hand around the forearm, finger curls (radians, 3 joints)
  const ARMED_HANDS = [
    { side: 1,  palm: [0, 0, 0],          dir: [-0.213, 0.627, 0.752], roll: -1.30,
      curls: [[0.45, 0.50, 0.30], [1.10, 1.30, 0.90], [1.15, 1.30, 0.90], [1.10, 1.25, 0.85]], thumb: 0.8 },    // right: pistol grip, index near trigger
    { side: -1, palm: [0, 0.08, 0.29],    dir: [0.345, 0.655, 0.672],  roll: 2.20,
      curls: [[1.00, 1.25, 0.85], [1.05, 1.30, 0.90], [1.10, 1.30, 0.90], [1.05, 1.25, 0.85]], thumb: 0.5 }     // left: supports the handguard
  ];
  const FREE_HANDS = [                                // UNARMED low ready guard: relaxed fists held low in the bottom corners
    { side: 1,  palm: [0.275, -0.222, 0.42],  dir: [-0.20, 0.55, 0.81], roll: -1.20,
      curls: [[0.55, 0.85, 0.60], [0.65, 0.95, 0.65], [0.75, 1.00, 0.70], [0.80, 1.05, 0.70]], thumb: 0.55 },
    { side: -1, palm: [-0.275, -0.222, 0.42], dir: [0.20, 0.55, 0.81],  roll: 1.20,
      curls: [[0.55, 0.85, 0.60], [0.65, 0.95, 0.65], [0.75, 1.00, 0.70], [0.80, 1.05, 0.70]], thumb: 0.55 }
  ];

  // ---------- painted fabric / leather materials ----------
  function normalMap(name, hc, HS) {
    const src = hc.getImageData(0, 0, HS, HS).data;
    const ntex = new BABYLON.DynamicTexture(name + "N", { width: HS, height: HS }, scene, true), nc = ntex.getContext();
    const out = nc.createImageData(HS, HS), STR = 3;
    const H = (x, y) => src[(((y + HS) % HS) * HS + ((x + HS) % HS)) * 4] / 255;
    for (let y = 0; y < HS; y++) for (let x = 0; x < HS; x++) {
      const nx = -(H(x + 1, y) - H(x - 1, y)) * STR, ny = -(H(x, y + 1) - H(x, y - 1)) * STR;
      const len = Math.sqrt(nx * nx + ny * ny + 1), o = (y * HS + x) * 4;
      out.data[o] = (nx / len * 0.5 + 0.5) * 255; out.data[o + 1] = (ny / len * 0.5 + 0.5) * 255;
      out.data[o + 2] = (1 / len * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
    }
    nc.putImageData(out, 0, 0); ntex.update();
    return ntex;
  }

  function paintedMaterial(name, paint, o) {
    const S = 512, HS = 256, rand = U.rng(o.seed);
    const tex = new BABYLON.DynamicTexture(name, { width: S, height: S }, scene, true), c = tex.getContext();
    const htex = new BABYLON.DynamicTexture(name + "H", { width: HS, height: HS }, scene, false), hc = htex.getContext();
    hc.scale(HS / S, HS / S);
    paint(c, hc, S, rand);
    tex.update(); htex.update();
    const ntex = normalMap(name, hc, HS);
    tex.uScale = ntex.uScale = o.u; tex.vScale = ntex.vScale = o.v; ntex.level = o.bump;
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseTexture = tex; m.bumpTexture = ntex;
    m.specularColor = new BABYLON.Color3(o.spec, o.spec, o.spec); m.specularPower = o.power;
    m.fogEnabled = false;
    return m;
  }

  function speckle(c, hc, S, rand, count) {
    for (let i = 0; i < count; i++) {
      const st = rand() > 0.5 ? "rgba(255,255,255," + (rand() * 0.10) + ")" : "rgba(0,0,0," + (rand() * 0.13) + ")";
      const x = rand() * S, y = rand() * S, sz = 1 + rand() * 2;
      c.fillStyle = st; c.fillRect(x, y, sz, sz); hc.fillStyle = st; hc.fillRect(x, y, sz, sz);
    }
  }

  // desert camouflage: sand base with light-sand, olive, brown and dark blotches, over a ripstop weave
  function paintCamo(c, hc, S, rand) {
    c.fillStyle = "rgb(176,158,114)"; c.fillRect(0, 0, S, S);
    hc.fillStyle = "rgb(128,128,128)"; hc.fillRect(0, 0, S, S);
    const layers = [["rgb(214,198,160)", 16], ["rgb(120,118,84)", 14], ["rgb(112,88,64)", 12], ["rgb(78,70,50)", 16]];
    for (const L of layers) for (let i = 0; i < L[1]; i++) {
      const x = rand() * S, y = rand() * S, r = 28 + rand() * 55, pts = [];
      const n = 9 + Math.floor(rand() * 5);
      for (let k = 0; k < n; k++) { const a = k / n * 6.283, rr = r * (0.6 + rand() * 0.7); pts.push([Math.cos(a) * rr * 1.3, Math.sin(a) * rr * 0.8]); }
      c.fillStyle = L[0];
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {       // repeated so the pattern tiles without seams
        c.beginPath();
        pts.forEach((p, k) => { if (k === 0) c.moveTo(x + ox + p[0], y + oy + p[1]); else c.lineTo(x + ox + p[0], y + oy + p[1]); });
        c.closePath(); c.fill();
      }
    }
    for (let i = 0; i < S; i += 3) {                                     // fine weave
      c.fillStyle = "rgba(0,0,0,0.05)"; c.fillRect(i, 0, 1, S); c.fillRect(0, i, S, 1);
      hc.fillStyle = "rgba(0,0,0,0.30)"; hc.fillRect(i, 0, 1, S); hc.fillRect(0, i, S, 1);
    }
    for (let i = 0; i < S; i += 24) {                                    // thicker ripstop threads
      c.fillStyle = "rgba(0,0,0,0.10)"; c.fillRect(i, 0, 1.5, S); c.fillRect(0, i, S, 1.5);
      hc.fillStyle = "rgba(255,255,255,0.35)"; hc.fillRect(i, 0, 1.5, S); hc.fillRect(0, i, S, 1.5);
    }
    speckle(c, hc, S, rand, 4000);
  }

  // dark coyote leather-like glove: grain, stitching, worn patches
  function paintGlove(c, hc, S, rand) {
    c.fillStyle = "rgb(49,44,39)"; c.fillRect(0, 0, S, S);
    hc.fillStyle = "rgb(128,128,128)"; hc.fillRect(0, 0, S, S);
    speckle(c, hc, S, rand, 9000);
    for (let i = 0; i < 18; i++) {                                       // worn, lighter patches
      const x = rand() * S, y = rand() * S, r = 20 + rand() * 50, g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(140,118,90,0.25)"); g.addColorStop(1, "rgba(140,118,90,0)");
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (const y of [90, 250, 410]) for (let x = 0; x < S; x += 14) {   // stitching
      c.fillStyle = "rgba(28,20,12,0.7)"; c.fillRect(x, y, 8, 2);
      hc.fillStyle = "rgba(255,255,255,0.5)"; hc.fillRect(x, y, 8, 2);
    }
  }

  function solid(name, r, g, b, spec, power) {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseColor = new BABYLON.Color3(r, g, b); m.specularColor = new BABYLON.Color3(spec, spec, spec);
    m.specularPower = power; m.fogEnabled = false; return m;
  }

  // ---------- one arm, built from simple shapes, then merged into 4 meshes ----------
  // arm axis = +z, wrist at z = 0, elbow end at z = -0.34, hand ahead of the wrist. side: +1 right arm, -1 left arm.
  function buildArm(H, parent) {
    const side = H.side;
    const MB = BABYLON.MeshBuilder, nodes = [], parts = { camo: [], glove: [], hard: [], tan: [] };
    const node = (parent) => { const n = new BABYLON.TransformNode("armNode", scene); n.parent = parent || null; nodes.push(n); return n; };
    const mesh = (key, m, parent) => { m.parent = parent; parts[key].push(m); return m; };
    const along = (m) => { m.rotation.x = Math.PI / 2; return m; };            // cylinders/capsules default to the y axis; turn them along z
    const root = node(null);

    // forearm sleeve, wrinkles at the cuff and bicep-style velcro patch panel
    const sleeve = along(MB.CreateCylinder("sleeve", { height: 0.32, diameterTop: 0.072, diameterBottom: 0.094, tessellation: 18 }, scene));
    sleeve.position.z = -0.18; mesh("camo", sleeve, root);
    for (const w of [[-0.10, 0.080], [-0.17, 0.084], [-0.25, 0.090]]) {
      const ring = along(MB.CreateTorus("wrinkle", { diameter: w[1], thickness: 0.007, tessellation: 20 }, scene));
      ring.position.z = w[0]; mesh("camo", ring, root);
    }
    const cuff = along(MB.CreateCylinder("cuff", { height: 0.045, diameter: 0.079, tessellation: 18 }, scene));
    cuff.position.z = -0.0225; mesh("tan", cuff, root);
    const patch = MB.CreateBox("patch", { width: 0.004, height: 0.05, depth: 0.07 }, scene);
    patch.position.set(side * 0.0435, 0.0, -0.20); mesh("tan", patch, root);
    if (side < 0) {                                                             // wristwatch on the left arm
      const strap = along(MB.CreateCylinder("strap", { height: 0.02, diameter: 0.080, tessellation: 18 }, scene));
      strap.position.z = -0.075; mesh("hard", strap, root);
      const face = MB.CreateBox("watch", { width: 0.036, height: 0.012, depth: 0.042 }, scene);
      face.position.set(0, 0.046, -0.075); mesh("hard", face, root);
    }

    // glove: gauntlet, palm, hard knuckle shell, four fingers (3 segments each) and a thumb (2 segments)
    const gaunt = along(MB.CreateCylinder("gauntlet", { height: 0.06, diameterTop: 0.068, diameterBottom: 0.066, tessellation: 16 }, scene));
    gaunt.position.z = 0.03; mesh("glove", gaunt, root);
    const hand = node(root); hand.rotation.z = H.roll;                           // how the hand is turned around the forearm
    const palm = MB.CreateCapsule("palm", { radius: 0.02, height: 0.09, tessellation: 10, capSubdivisions: 4 }, scene);
    palm.rotation.z = Math.PI / 2; palm.scaling.set(0.9, 1, 2.1); palm.position.set(0, 0, 0.107); mesh("glove", palm, hand);
    const shell = MB.CreateBox("knuckleShell", { width: 0.078, height: 0.009, depth: 0.04 }, scene);
    shell.position.set(0, 0.022, 0.135); shell.rotation.x = -0.12; mesh("hard", shell, hand);
    for (let i = 0; i < 4; i++) {                                               // raised knuckle blocks
      const k = MB.CreateBox("knuckle", { width: 0.016, height: 0.009, depth: 0.014 }, scene);
      k.position.set(-side * (0.032 - i * 0.0213), 0.027, 0.152); mesh("hard", k, hand);
    }
    const fingerLen = [0.95, 1.0, 0.93, 0.78], curls = H.curls;
    for (let i = 0; i < 4; i++) {
      const f = node(hand); f.position.set(-side * (0.032 - i * 0.0213), 0.004, 0.148); f.rotation.y = side * (i - 1.5) * 0.05;
      const L = [0.034 * fingerLen[i], 0.025 * fingerLen[i], 0.021 * fingerLen[i]];
      let p = f;
      for (let s = 0; s < 3; s++) {
        const seg = node(p); seg.rotation.x = curls[i][s]; if (s > 0) seg.position.z = L[s - 1];
        const cap = along(MB.CreateCapsule("finger", { radius: 0.0105 - s * 0.0007, height: L[s] + 0.012, tessellation: 8, capSubdivisions: 3 }, scene));
        cap.position.z = L[s] / 2; mesh(s===2?"hard":"glove",cap,seg); p=seg;
        if(s!==2){
          const band=along(MB.CreateCylinder("reinforcement",{diameter:.0218-s*.0014,height:.005,tessellation:10},scene));
          band.position.z=L[s]*.7;mesh(s?"hard":"tan",band,seg);
        }
      }
    }
    const th1 = node(hand); th1.position.set(-side * 0.040, 0.0, 0.105); th1.rotation.set(-0.25, -side * 0.35, 0);
    const t1 = along(MB.CreateCapsule("thumb", { radius: 0.0115, height: 0.046, tessellation: 8, capSubdivisions: 3 }, scene)); t1.position.z = 0.017; mesh("glove", t1, th1);
    const th2 = node(th1); th2.position.z = 0.034; th2.rotation.x = H.thumb;
    const t2 = along(MB.CreateCapsule("thumb", { radius: 0.0105, height: 0.038, tessellation: 8, capSubdivisions: 3 }, scene)); t2.position.z = 0.014; mesh("glove", t2, th2);

    // merge every material group into one mesh (4 draw calls per arm) and parent them to one pivot
    const pivot = new BABYLON.TransformNode("fpArm" + side, scene);
    const d = H.dir, dl = Math.hypot(d[0], d[1], d[2]), n = [d[0] / dl, d[1] / dl, d[2] / dl];
    pivot.position.set(H.palm[0] - PALM * n[0], H.palm[1] - PALM * n[1], H.palm[2] - PALM * n[2]);   // wrist, so the palm lands on H.palm
    pivot.rotation.set(-Math.atan2(n[1], Math.hypot(n[0], n[2])), Math.atan2(n[0], n[2]), 0);        // forearm axis points along dir
    pivot.side = side; pivot.base = { x: pivot.position.x, y: pivot.position.y, z: pivot.position.z, rx: pivot.rotation.x, ry: pivot.rotation.y };
    pivot.parent = parent;
    for (const key in parts) {
      parts[key].forEach((m) => m.computeWorldMatrix(true));
      const merged = BABYLON.Mesh.MergeMeshes(parts[key], true, true);
      merged.material = mats[key]; merged.parent = pivot; merged.renderingGroupId = 1;   // drawn on top: never clips into walls
      merged.isPickable = false; merged.alwaysSelectAsActiveMesh = true;
    }
    nodes.forEach((nd) => nd.dispose());
    return pivot;
  }

  // Carbine with a hooded reflex sight, in viewmodel space
    function buildGun() {
    const MB = BABYLON.MeshBuilder, parts = { gun: [], poly: [], wood: [] };
    if (!mats.wood) mats.wood = solid("fpWood", 0.38, 0.31, 0.21, 0.14, 22);
    const box = (key, w, h, d, x, y, z, rx) => {
      const m = MB.CreateBox("gun", { width: w, height: h, depth: d }, scene);
      m.position.set(x + GUN.x, y + GUN.y, z + GUN.z); if (rx) m.rotation.x = rx; parts[key].push(m);
    };
    const cyl = (key, dia, len, x, y, z) => {
      const m = MB.CreateCylinder("gun", { diameter: dia, height: len, tessellation: 14 }, scene);
      m.rotation.x = Math.PI / 2; m.position.set(x + GUN.x, y + GUN.y, z + GUN.z); parts[key].push(m);
    };
    box("gun", 0.050, 0.075, 0.28, 0, 0, 0);                  // receiver
    box("gun", 0.046, 0.020, 0.26, 0, 0.047, 0);              // dust cover
    box("gun", 0.014, 0.016, 0.030, 0.032, 0.030, -0.03);     // charging handle
    // Rail teeth, mount and hood share the receiver's draw call.
    for(let i=0;i<22;i++)box("gun",.028,.008,.007,0,.06,-.126+i*.012);
    box("poly",.053,.014,.064,0,.071,.015);
    const hood=MB.CreateTorus("aperture",{diameter:.068,thickness:.007,tessellation:40},scene);
    hood.rotation.x=Math.PI/2;
    hood.position.set(0,GUN.y+.111,GUN.z+.015);
    parts.gun.push(hood);
    for(const side of [-1,1]){
      box("poly",.013,.029,.035,.027*side,.09,.015);
      box("gun",.009,.018,.023,.035*side,.095,.015);
      for(let j=0;j<8;j++)box("poly",.005,.011,.018,side*.026,.01,.16+.026*j);
      for(let j=0;j<5;j++)box("gun",.004,.014,.014,side*.026,.016,-.115+.045*j);
    }
    for(const z of [.145,.353])box("gun",.057,.076,.012,0,.004,z);
    for(let i=0;i<6;i++)cyl("poly",.036,.004,0,.004,.61+.008*i);
    box("wood", 0.054, 0.056, 0.24, 0, -0.006, 0.26);         // lower handguard
    box("wood", 0.046, 0.022, 0.22, 0, 0.034, 0.26);          // upper handguard
    cyl("gun", 0.020, 0.26, 0, 0.060, 0.31);                  // gas tube
    cyl("gun", 0.020, 0.24, 0, 0.004, 0.50);                  // barrel
    box("gun", 0.026, 0.050, 0.020, 0, 0.030, 0.54);          // front sight base
    box("gun", 0.007, 0.030, 0.007, 0, 0.068, 0.54);          // front sight post
    cyl("gun", 0.032, 0.05, 0, 0.004, 0.63);                  // muzzle brake
    box("wood", 0.046, 0.070, 0.22, 0, -0.02, -0.24, 0.06);   // stock
    box("poly", 0.050, 0.085, 0.020, 0, -0.02, -0.355, 0.06); // butt pad
    box("poly", 0.034, 0.110, 0.046, 0, -0.095, -0.06, 0.25); // pistol grip
    box("poly", 0.030, 0.130, 0.050, 0, -0.100, 0.05, -0.15); // magazine (upper)
    box("poly", 0.030, 0.090, 0.050, 0, -0.185, 0.082, -0.45); // magazine (curved lower)
    box("gun", 0.006, 0.008, 0.070, 0, -0.045, -0.02);        // trigger guard
    box("gun", 0.006, 0.026, 0.008, 0, -0.030, -0.01);        // trigger
    for (const key in parts) {
      parts[key].forEach((m) => m.computeWorldMatrix(true));
      const merged = BABYLON.Mesh.MergeMeshes(parts[key], true, true);
      merged.name="fallbackGun"; merged.material = mats[key]; merged.parent = vm; merged.renderingGroupId = 1;
      merged.isPickable = false; merged.alwaysSelectAsActiveMesh = true;
    }
  }

  function init(s) {
    scene = s;
    scene.setRenderingAutoClearDepthStencil(1, true, true, false);          // the viewmodel gets its own depth layer
    mats = {
      camo: paintedMaterial("fpCamo", paintCamo, { seed: 11, u: 1.2, v: 1.4, bump: 0.7, spec: 0.03, power: 8 }),
      glove: paintedMaterial("fpGlove", paintGlove, { seed: 12, u: 2, v: 2, bump: 0.9, spec: 0.12, power: 14 }),
      hard: solid("fpHard", 0.13, 0.13, 0.14, 0.30, 28),
      tan: solid("fpTan", 0.50, 0.43, 0.30, 0.02, 6),
      gun: solid("fpGun", 0.12, 0.12, 0.13, 0.35, 40),
      poly: solid("fpPoly", 0.17, 0.16, 0.14, 0.10, 16)
    };
    // Subtle machining marks on the receiver and sight.
    const grain=new BABYLON.DynamicTexture("brushed metal",512,scene,true);
    const ctx=grain.getContext(), random=U.rng(317);
    ctx.fillStyle="#dfdfdf";ctx.fillRect(0,0,512,512);
    // Stencils line up with the receiver and stock UV islands in tools/carbine.py.
    ctx.fillStyle="#32302c";ctx.font="900 42px sans-serif";
    ctx.fillText("ROOK",69,132);
    ctx.fillRect(65,143,136,4);
    ctx.font="bold 15px monospace";ctx.fillText("LA   /   01",79,164);
    ctx.fillStyle="#141820";ctx.font="bold 7px monospace";
    ctx.fillText("ROOK  /  01",308,81);
    ctx.fillText("LA",441,135);
    for(let i=0;i<4;i++)ctx.fillRect(437+i*5,139,3,8);
    // Fine wear plus broad finish variation survive different mip levels.
    for(let i=0;i<90;i++){
      const x=random()*512,y=random()*512,r=16+random()*45;
      const blot=ctx.createRadialGradient(x,y,0,x,y,r);
      blot.addColorStop(0,"#302c2330");blot.addColorStop(1,"#302c2300");
      ctx.fillStyle=blot;ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    for(let i=0;i<22000;i++){
      ctx.fillStyle=random()<.5?"#151b2444":"#ffffffaa";
      ctx.fillRect(random()*512,random()*512,random()*7,.9);
    }
    for(let i=0;i<320;i++){
      const x=random()*512,y=random()*512;
      ctx.strokeStyle=i%2?"#ffffffb0":"#312c2880";
      ctx.lineWidth=.65;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+random()*25,y+random()*12-6);ctx.stroke();
    }
    grain.update();
    mats.gun.diffuseTexture=grain;
    mats.gun.diffuseColor.set(.22,.23,.24);
    vm = new BABYLON.TransformNode("fpArmed", scene);
    vmFree = new BABYLON.TransformNode("fpFree", scene);
    ARMED_HANDS.forEach((H) => buildArm(H, vm));
    freeArms = FREE_HANDS.map((H) => buildArm(H, vmFree));
    buildGun();
    fittings();
    vm.setEnabled(false); vmFree.setEnabled(false);
    window.addEventListener("keydown", (e) => {
      if (!shown) return;
      if (e.code === "KeyF") setArmed(!armed);          // draw / holster the rifle
      if (e.code === "KeyT") togglePanel();             // live tuning sliders
    });
  }

  function attach(cam) { vm.parent = cam; vmFree.parent = cam; shown = true; }
  function detach() { cycle=1; roll=recoil=sight=kickV=0; vm.setEnabled(false); vmFree.setEnabled(false); shown = false; if (panel) panel.style.display = "none"; }
  function setArmed(on) { armed = !!on; }
  function kick(strength=1,side=0) {
    cycle=0;
    kickV=Math.min(75,kickV+strength*60);
    roll+=side*.019;
  }
  function isArmed() { return armed; }

  // ---------- the four motion states ----------
  function update(dt) {
    if (!shown) return;
    dt = Math.min(dt, 0.05); t += dt;
    const P = Game.player.state, G = params.general, k = (rate) => Math.min(1, dt * rate);

    // which state? from the real speed of the player and whether a weapon is equipped
    const speed = P.speed || 0, moving = P.moving && speed > G.moveThreshold;
    const sprinting = moving && P.sprint && speed>G.sprintThreshold;
    equip += ((armed ? 1 : 0) - equip) * k(G.equipSpeed);
    const ease = equip * equip * (3 - 2 * equip), un = 1 - equip;
    const target = { uw: un * (moving && !sprinting ? 1 : 0), us: un * (sprinting ? 1 : 0),
                     aw: equip * (moving && !sprinting ? 1 : 0), as: equip * (sprinting ? 1 : 0) };
    const sp = { uw: params.unarmedWalk, us: params.unarmedSprint, aw: params.armedWalk, as: params.armedSprint };
    for (const key in w) {
      w[key] += (target[key] - w[key]) * k(sp[key].smoothing);                       // Lerp: each state fades in/out on its own
      const refSpeed=key==="as"||key==="us" ? 6.6/G.sprintSpeed : 3.8/G.walkSpeed;
      const refFrequency={aw:3.4,as:11,uw:4,us:10}[key];
      ph[key]+=(P.stepDelta||0)*(key==="as" ? 2 : 1)*refSpeed*sp[key].frequency/refFrequency;
    }
    strafe += ((P.strafe || 0) - strafe) * k(8);
    lagX += (Math.max(-0.06, Math.min(0.06, -P.dYaw * 4 * G.lookLag)) - lagX) * k(10);
    lagP += (Math.max(-0.06, Math.min(0.06, -P.dPitch * 4 * G.lookLag)) - lagP) * k(10);
    const br = Math.sin(t * 1.4) * G.breathing;

    // ---- ARMED: hands and rifle move as one unit ----
    const aw = sp.aw, as = sp.as, Aw = w.aw * aw.amplitude, As = w.as * as.amplitude;
    let x = ORIGIN.x, y = ORIGIN.y, z = ORIGIN.z, rx = BASE_PITCH, ry = BASE_YAW, rz = 0;
    x += Aw * aw.sway * Math.sin(ph.aw);                      // 3) walking: rifle level at the hip, tiny slow figure-eight sway
    y += Aw * aw.bob * Math.sin(2 * ph.aw);
    rz += Aw * aw.roll * Math.sin(ph.aw);
    const sweep = Math.cos(ph.as * 0.5);                      // 4) sprinting: one left-right sweep per two steps (half the step frequency)
    x += As * as.sweepX * sweep;
    y += As * (as.dipY * Math.sin(ph.as) + as.arcY * sweep * sweep);   //    dip on every step + the rise of a weighted arc at each end
    rz += As * (as.rollStep * Math.sin(ph.as) + as.roll * Math.cos(ph.as * 0.5 - as.lag));   // roll on each step + lagging roll (inertia)
    ry += As * as.yaw * Math.cos(ph.as * 0.5 - as.lag * 1.4);
    y -= as.dropY * w.as; z -= 0.04 * w.as;                   //    pose: rifle across the chest, tilted diagonally, muzzle up and left
    rx -= as.liftPitch * w.as; ry -= as.turnYaw * w.as; rz += as.tiltRoll * w.as;
    x += lagX * 0.4 + strafe * 0.012; rx += lagP + br * 0.003; ry += lagX; rz -= strafe * 0.05; y += br * 0.0025;
    y-=(P.impact||0)*.046; rx+=(P.impact||0)*.085;
    z-=Aw*.009*Math.cos(ph.aw*2-.4);
    y -= (1 - ease) * 0.40; rx += (1 - ease) * 0.5;
    // The optical axis runs down +Z through the centre of the aperture.
    sight += ((P.aiming && armed ? 1 : 0) - sight) * (1-Math.exp(-19*dt));
    const alignment=sight*ease;
    x *= 1-alignment;
    y += (-GUN.y-.111-y)*alignment;
    z += (.375-z)*alignment;
    rx *= 1-alignment; ry *= 1-alignment; rz *= 1-alignment;
    // Exact damped spring response keeps recovery stable on slower phones.
    const decay=Math.exp(-18*dt),c=Math.cos(25*dt),s=Math.sin(25*dt);
    const previous=recoil;
    recoil=decay*(previous*c+(kickV+18*previous)*s/25);
    kickV=decay*(kickV*c-(949*previous+18*kickV)*s/25);
    roll*=Math.exp(-13*dt);
    z-=recoil*.041; y+=recoil*.005; rx-=recoil*.045; rz+=roll;
    cycle=Math.min(1,cycle+dt/.098);
    action.position.z=.038-.058*Math.sin(Math.PI*cycle);
    // A short shoulder transition when lifting from low ready.
    rz-=.095*Math.sin(Math.PI*alignment);
    y-=.016*Math.sin(Math.PI*alignment);
// holstered: lowered out of view
    vm.position.set(x, y, z); vm.rotation.set(rx, ry, rz);
    vm.setEnabled(equip > 0.002);

    // ---- UNARMED: each arm moves on its own ----
    const uw = sp.uw, us = sp.us, Uw = w.uw * uw.amplitude, Us = w.us * us.amplitude;
    for (const p of freeArms) {
      const s = p.side, off = s > 0 ? 0 : Math.PI, a = ph.uw + off, b = ph.us + off;      // left and right are half a cycle apart
      let px = p.base.x + lagX * 0.4, py = p.base.y + br * 0.0025, pz = p.base.z, prx = p.base.rx, pry = p.base.ry, prz = 0;
      px += Uw * uw.sway * Math.sin(a) * s;                    // 1) walking: hands stay in the low guard; only a faint sway and step bob
      pz += Uw * uw.swingZ * Math.sin(a);
      py += Uw * uw.bobY * -0.5 * Math.cos(2 * a);
      prx -= Uw * uw.pitch * Math.sin(a);
      const step = 0.5 + 0.5 * Math.sin(b);
      pz += Us * us.pumpZ * Math.sin(b);                       // 2) jogging: hands pump forward/back and up/down, alternately
      py += Us * us.pumpY * Math.sin(b) - w.us * us.drop;      //    (the back-swing drops the hand toward the bottom edge)
      prx -= Us * us.pitch * Math.sin(b);
      prz -= s * Us * us.roll * step; pry -= s * Us * us.roll * 0.6 * step;   //    slight inward roll/tilt on each step
      py -= (P.impact||0)*.04 + ease * 0.35;                                       // drawing the rifle: the free hands move out of view
      pry += lagX;
      p.position.set(px, py, pz); p.rotation.set(prx, pry, prz);
    }
    vmFree.setEnabled(equip < 0.998);
  }

  // ---------- live tuning panel (T) ----------
  const RANGES = {
    frequency: [0, 20, 0.1], amplitude: [0, 3, 0.05], smoothing: [0.5, 20, 0.5],
    swingZ: [0, 0.1, 0.001], arcY: [0, 0.05, 0.001], rollStep: [0, 0.3, 0.005], bobY: [0, 0.05, 0.001], pitch: [0, 0.6, 0.01], pumpZ: [0, 0.25, 0.005], pumpY: [0, 0.15, 0.005],
    roll: [0, 0.4, 0.001], drop: [0, 0.1, 0.005], sway: [0, 0.03, 0.0005], bob: [0, 0.03, 0.0005], sweepX: [0, 0.15, 0.0025],
    dipY: [0, 0.08, 0.001], yaw: [0, 0.3, 0.005], lag: [0, 3, 0.05], liftPitch: [0, 0.8, 0.01], turnYaw: [0, 0.8, 0.01],
    tiltRoll: [0, 0.6, 0.01], dropY: [0, 0.12, 0.005], equipSpeed: [0.5, 15, 0.1], walkSpeed: [1, 10, 0.1], sprintSpeed: [2, 14, 0.1],
    moveThreshold: [0, 2, 0.05], sprintThreshold: [2, 10, 0.1], breathing: [0, 3, 0.05], lookLag: [0, 3, 0.05]
  };
  function buildPanel() {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;top:10px;left:10px;width:310px;max-height:88vh;overflow:auto;background:rgba(0,0,0,.75);" +
                        "color:#fff;font:12px sans-serif;padding:8px 10px;border-radius:6px;display:none;z-index:50";
    const head = document.createElement("div");
    head.innerHTML = "<b>VIEWMODEL TUNING</b><br>T = hide &nbsp; F = draw/holster &nbsp; Esc = free the mouse";
    box.appendChild(head);
    for (const group in params) {
      const h = document.createElement("div"); h.style.cssText = "margin:8px 0 2px;color:#9cf;font-weight:bold"; h.textContent = group; box.appendChild(h);
      for (const key in params[group]) {
        const r = RANGES[key] || [0, Math.max(1, params[group][key] * 3), 0.01];
        const row = document.createElement("div"); row.style.cssText = "display:flex;align-items:center;gap:6px;margin:1px 0";
        const label = document.createElement("span"); label.style.cssText = "width:88px"; label.textContent = key;
        const input = document.createElement("input"); input.type = "range"; input.min = r[0]; input.max = r[1]; input.step = r[2];
        input.value = params[group][key]; input.style.cssText = "flex:1;min-width:0";
        const val = document.createElement("span"); val.style.cssText = "width:44px;text-align:right"; val.textContent = params[group][key];
        input.oninput = () => { params[group][key] = parseFloat(input.value); val.textContent = input.value; };
        row.appendChild(label); row.appendChild(input); row.appendChild(val); box.appendChild(row);
      }
    }
    const copy = document.createElement("button"); copy.textContent = "Copy settings"; copy.style.cssText = "margin-top:8px";
    copy.onclick = () => {
      const text = JSON.stringify(params, null, 1);
      console.log("[Last Advantage] viewmodel settings:\n" + text);
      if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    };
    box.appendChild(copy);
    document.body.appendChild(box);
    return box;
  }
  function togglePanel() {
    if (!panel) panel = buildPanel();
    panel.style.display = panel.style.display === "none" ? "block" : "none";
  }

  // an extra pair of arms for something else to own (the bike builds arms that grip its handlebars)
  function makeArm(H, parent) { return buildArm(H, parent); }
  return { kick, get grain(){return mats.gun.diffuseTexture;}, get rifle(){return vm;}, init, attach, detach, update, params, setArmed, isArmed, togglePanel, makeArm, _dbg: () => ({ vm, vmFree, freeArms }) };
})();
