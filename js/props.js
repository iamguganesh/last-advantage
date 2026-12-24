/* props.js — PETROL STATIONS and ABANDONED VEHICLES, built from code with the same tools as the buildings (buildings.js kit).
   - Petrol station: a canopy on four pillars with a red band, two pump islands with four pumps, a price pylon with a lit "PETROL" sign,
     tank covers on the ground, a stack of tyres. It is built in front of the store of every place marked station: true (config.js).
   - Vehicles (4 kinds): cargo truck, tanker, bus, car. Each is made of boxes and cylinders (chassis, cab, windscreen, wheels, tank,
     lights, bumpers), randomly painted, rusted in streaks, tilted to sit on the slope, sunk a little in the sand, with some flat tyres
     and missing windows. Every vehicle is one mesh and you collide with it.
   - Placement: parked at the roadside, abandoned across roads (some jack-knifed), among the buildings, out in the open, and at the camp.
   Game.props.makeVehicle(scene, type, x, z, yaw, rand) builds one anywhere ("truck" | "tanker" | "bus" | "car"). */
Game.props = (function () {
  const C = Game.config, U = Game.utils, HALF = C.map.half, K = Math.min(1, C.map.size / 2000);
  const kit = Game.buildings.kit;
  const PAINTS = [[0.45, 0.48, 0.36], [0.62, 0.60, 0.52], [0.50, 0.30, 0.22], [0.30, 0.40, 0.52], [0.60, 0.52, 0.30], [0.35, 0.37, 0.33], [0.55, 0.14, 0.10]];
  const DARK = [0.10, 0.10, 0.11], GLASS = [0.05, 0.07, 0.09], LIGHT = [0.75, 0.72, 0.55], TIRE = [0.06, 0.06, 0.06], CHROME = [0.55, 0.55, 0.55];
  const CONC = [0.60, 0.58, 0.54], RED = [0.55, 0.14, 0.10], WHITE = [0.72, 0.70, 0.64], SILVER = [0.62, 0.62, 0.60];
  const R2 = Math.PI / 2;
  let M = null;

  // ---------- vehicle designs (object space: +z = front, +x = right, y = up) ----------
  function toolbox(P) {
    const B = (color, w, h, d, x, y, z, o) => P.push(Object.assign({ color, w, h, d, x, y, z }, o || {}));
    const Cy = (color, dia, len, x, y, z, o) => P.push(Object.assign({ kind: "cyl", color, w: dia, h: len, x, y, z }, o || {}));
    return { B, Cy };
  }
  const pick = (a, rand) => a[Math.floor(rand() * a.length)];

  function wheels(T, rand, list, dia, wid, y) {
    for (const w of list) {
      if (rand() < 0.06) continue;                                          // a missing wheel
      const flat = rand() < 0.2;
      if(dia>=1.09){
        const h=flat?y*.88:y;
        T.Cy(CHROME,dia*.54,wid+.03,w[0],h,w[1],{rz:R2});
        T.Cy(DARK,dia*.29,wid+.08,w[0],h,w[1],{rz:R2});
      }
      T.Cy(TIRE, flat ? dia * 0.86 : dia, wid, w[0], flat ? y * 0.88 : y, w[1], { rz: R2 });
    }
  }
  function cab(T, rand, paint, z0) {                                        // shared truck cab + hood + lights
    const { B, Cy } = T;
    B(paint, 2.4, 1.9, 1.9, 0, 2.15, z0); B(paint, 2.3, 1.0, 1.5, 0, 1.65, z0 + 1.7);
    B(GLASS, 2.0, 0.85, 0.06, 0, 2.75, z0 + 0.95, { rx: -0.25 });
    for (const s of [-1, 1]) if (rand() > 0.2) B(GLASS, 0.06, 0.7, 1.1, s * 1.21, 2.5, z0);
    B(DARK, 1.5, 0.7, 0.08, 0, 1.7, z0 + 2.47); B(CHROME, 2.5, 0.3, 0.35, 0, 0.85, z0 + 2.5);
    for (const s of [-1, 1]) { B(LIGHT, 0.4, 0.28, 0.1, s * 0.8, 1.55, z0 + 2.47); B(paint, 0.4, 0.15, 1.4, s * 1.2, 1.2, z0 + 1.7); }
    B(paint,.075,.9,.09,0,2.75,z0+.96,{rx:-.25});
    for(let i=-2;i<=2;i++) B(CHROME,1.38,.036,.035,0,1.7+i*.12,z0+2.52);
    for(const s of [-1,1]){
      B(DARK,.37,.05,.06,s*1.31,2.7,z0+.68);
      B(DARK,.12,.35,.19,s*1.48,2.6,z0+.68);
      B(CHROME,.28,.1,1.56,s*1.24,1.07,z0);
      B(LIGHT,.14,.09,.15,s*.85,3.13,z0+.81);
    }
    Cy(CHROME, 0.16, 1.8, 1.15, 2.9, z0 - 0.8);
  }
  const DESIGNS = {
    truck(rand) {
      const P = [], T = toolbox(P), { B, Cy } = T, paint = pick(PAINTS, rand), paint2 = pick(PAINTS, rand);
      B(DARK, 2.1, 0.35, 8.2, 0, 0.95, 0.3);                                  // chassis
      B(paint2, 2.6, 2.6, 5.0, 0, 2.55, -1.7);                                // cargo box
      if (rand() < 0.4) B([0.30, 0.33, 0.24], 2.7, 0.2, 5.1, 0, 3.95, -1.7);  // canvas cover
      for (const z of [-4.0, -2.9, -1.8, -0.7]) B(DARK, 2.66, 0.12, 0.12, 0, 3.7, z);
      for(const y of [1.49,1.96,2.43]) B(paint,2.65,.08,5.04,0,y,-1.7);
      for(const z of [-3.8,-2.4,-1,.4]) B(DARK,2.68,2.64,.075,0,2.56,z);
      cab(T, rand, paint, 2.2);
      Cy(CHROME, 0.6, 1.3, 1.25, 0.8, 0.5, { rx: R2 });
      wheels(T, rand, [[-1.15, 3.9], [1.15, 3.9], [-1.15, -0.8], [1.15, -0.8], [-1.15, -2.4], [1.15, -2.4]], 1.1, 0.45, 0.55);
      return { parts: P, L: 9.0, W: 2.6 };
    },
    tanker(rand) {
      const P = [], T = toolbox(P), { B, Cy } = T, paint = pick(PAINTS, rand);
      B(DARK, 2.1, 0.35, 8.2, 0, 0.95, 0.3);
      Cy(rand() < 0.6 ? SILVER : pick(PAINTS, rand), 2.3, 6.4, 0, 2.5, -1.7, { rx: R2 });   // the tank, lying along the truck
      Cy(DARK, 0.7, 0.2, 0, 3.7, -1.2);
      for(const z of [-4.6,-2.7,-.8,1.1]) Cy(DARK,2.36,.1,0,2.5,z,{rx:R2});
      B([.72,.29,.08],2.32,.15,6.36,0,2.5,-1.7);
      for(const s of [-1,1]) B(DARK,.055,2.48,.055,s*.24,2.45,-4.96);
      for(let i=0;i<8;i++) B(CHROME,.52,.052,.05,0,1.32+i*.32,-4.96);
      cab(T, rand, paint, 2.2);
      wheels(T, rand, [[-1.15, 3.9], [1.15, 3.9], [-1.15, -0.8], [1.15, -0.8], [-1.15, -2.4], [1.15, -2.4]], 1.1, 0.45, 0.55);
      return { parts: P, L: 9.0, W: 2.6 };
    },
    bus(rand) {
      const P = [], T = toolbox(P), { B } = T, paint = pick([PAINTS[1], PAINTS[4], PAINTS[3], PAINTS[0]], rand);
      B(paint, 2.5, 2.7, 10.4, 0, 2.35, 0); B(DARK, 2.52, 0.5, 10.42, 0, 1.2, 0);
      for (const s of [-1, 1]) for (let i = 0; i < 8; i++) if (rand() > 0.2) B(GLASS, 0.05, 0.9, 0.95, s * 1.26, 2.95, -4 + i * 1.15);
      B(GLASS, 2.2, 1.1, 0.06, 0, 2.9, 5.22, { rx: -0.12 }); B(DARK, 2.2, 0.15, 6, 0, 3.75, -0.5);
      for (const s of [-1, 1]) B(LIGHT, 0.4, 0.28, 0.1, s * 0.9, 1.5, 5.22);
      B(CHROME, 2.5, 0.3, 0.3, 0, 0.9, 5.3);
      wheels(T, rand, [[-1.15, 3.6], [1.15, 3.6], [-1.15, -3.4], [1.15, -3.4]], 1.05, 0.4, 0.52);
      return { parts: P, L: 10.4, W: 2.6 };
    },
    car(rand) {
      const P = [], T = toolbox(P), { B } = T, burnt = rand() < 0.25, paint = burnt ? [0.09, 0.08, 0.07] : pick(PAINTS, rand), paint2 = burnt ? paint : pick(PAINTS, rand);
      B(paint, 1.85, 0.75, 4.3, 0, 0.8, 0); B(paint2, 1.6, 0.65, 2.1, 0, 1.5, -0.25);
      B(GLASS, 1.5, 0.55, 0.05, 0, 1.5, 0.8, { rx: -0.5 }); B(GLASS, 1.5, 0.5, 0.05, 0, 1.5, -1.3, { rx: 0.5 });
      for (const s of [-1, 1]) if (rand() > 0.25) B(GLASS, 0.05, 0.45, 1.5, s * 0.81, 1.52, -0.25);
      B(DARK, 1.9, 0.25, 0.3, 0, 0.55, 2.2); B(DARK, 1.9, 0.25, 0.3, 0, 0.55, -2.2);
      for (const s of [-1, 1]) B(LIGHT, 0.35, 0.2, 0.08, s * 0.65, 0.95, 2.17);
      wheels(T, rand, [[-0.88, 1.4], [0.88, 1.4], [-0.88, -1.4], [0.88, -1.4]], 0.72, 0.26, 0.36);
      if (rand() < 0.3) B(paint, 1.7, 0.1, 1.5, 0, 1.25, 1.55, { rx: -0.9 });  // hood popped open
      return { parts: P, L: 4.3, W: 1.9 };
    }
  };

  function makeVehicle(scene, type, x, z, yaw, rand) {
    const W = Game.world, d = DESIGNS[type](rand), L = d.L, Wd = d.W, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const hF = W.heightAt(x + sn * L / 2, z + cs * L / 2), hB = W.heightAt(x - sn * L / 2, z - cs * L / 2);
    const hR = W.heightAt(x + cs * Wd / 2, z - sn * Wd / 2), hL = W.heightAt(x - cs * Wd / 2, z + sn * Wd / 2);
    const gy = (hF + hB + hR + hL) / 4 - 0.1 - rand() * 0.1;                       // sunk a little into the sand
    const tx = -Math.atan2(hF - hB, L) + (rand() - 0.5) * 0.05, tz = Math.atan2(hR - hL, Wd) + (rand() - 0.5) * 0.05;   // rests on the slope
    const c = kit.makeCtx(x, z, yaw, Math.floor(Math.abs(x * 17 + z * 29)) + 11, { gy, tx, tz, rust: 0.35 + rand() * 0.5 });
    const g = kit.newGroup(M.props);
    for (const p of d.parts) (p.kind === "cyl" ? kit.addCyl : kit.addBox)(g, c, p);
    for (const s of [-1, 1]) if (rand() < 0.6) kit.addMound(g, c, { x: s * (Wd / 2 + 0.6), y: -0.1, z: (rand() - 0.5) * L * 0.6, w: 1.2 + rand(), h: 0.45 + rand() * 0.3, d: 1.0 + rand() });
    return kit.commit(scene, { props: g }, { name: "vehicle" });
  }

  // ---------- petrol station ----------
  function signMaterial(scene) {
    const tex = new BABYLON.DynamicTexture("petrolSign", { width: 512, height: 320 }, scene, true), c = tex.getContext();
    c.fillStyle = "rgb(150,32,24)"; c.fillRect(0, 0, 512, 320);
    c.fillStyle = "rgb(235,225,200)"; c.fillRect(14, 14, 484, 292);
    c.fillStyle = "rgb(150,32,24)"; c.fillRect(24, 24, 464, 272);
    c.fillStyle = "rgb(235,225,200)"; c.font = "bold 118px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("PETROL", 256, 130);
    c.font = "bold 58px sans-serif"; c.fillText("24 H  \u2022  OPEN", 256, 235);
    c.fillStyle = "rgba(0,0,0,0.28)";                                                  // faded and dusty
    for (let i = 0; i < 40; i++) c.fillRect(Math.random() * 512, Math.random() * 320, 20 + Math.random() * 60, 3 + Math.random() * 8);
    tex.update();
    const m = new BABYLON.StandardMaterial("petrolSignMat", scene);
    m.diffuseTexture = tex; m.emissiveColor = new BABYLON.Color3(0.25, 0.25, 0.25); m.specularColor = new BABYLON.Color3(0, 0, 0);
    return m;
  }

  function station(scene, st, rand) {
    const W = Game.world, cs = Math.cos(st.yaw), sn = Math.sin(st.yaw), off = st.d / 2 + 11;
    const cx = st.x + sn * off, cz = st.z + cs * off;
    let lo = 1e9, hi = -1e9, sum = 0;
    for (const q of [[0, 0], [6, 3.5], [-6, 3.5], [6, -3.5], [-6, -3.5]]) {
      const h = W.heightAt(cx + q[0] * cs + q[1] * sn, cz - q[0] * sn + q[1] * cs); lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h;
    }
    if (hi - lo > 2.5) return false;
    const c = kit.makeCtx(cx, cz, st.yaw, Math.floor(Math.abs(cx * 7 + cz * 3)) + 21, { gy: sum / 5, rust: 0.15 }), g = kit.newGroup(M.props);
    const B = (color, w, h, d, x, y, z, o) => kit.addBox(g, c, Object.assign({ color, w, h, d, x, y, z }, o || {}));
    const Cy = (color, dia, len, x, y, z, o) => kit.addCyl(g, c, Object.assign({ color, w: dia, h: len, x, y, z }, o || {}));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(CONC, 0.5, 4.8, 0.5, sx * 5, 2.0, sz * 2.8);      // pillars
    B(WHITE, 12.2, 0.5, 7.8, 0, 4.65, 0); B(RED, 12.4, 0.28, 8.0, 0, 4.4, 0);                               // canopy roof and red band
    for (const sx of [-1, 1]) {
      B(CONC, 1.4, 0.22, 5.8, sx * 2.4, 0.11, 0);                                                           // pump islands
      for (const sz of [-1, 1]) {
        B(RED, 0.85, 1.7, 0.55, sx * 2.4, 1.05, sz * 1.4); B(DARK, 0.8, 0.35, 0.5, sx * 2.4, 2.05, sz * 1.4);
        B(GLASS, 0.5, 0.2, 0.06, sx * 2.4, 2.05, sz * 1.4 + 0.27); Cy(DARK, 0.07, 1.1, sx * 2.4 + 0.5, 1.0, sz * 1.4, { rz: 0.25 });
      }
    }
    B(CONC, 0.35, 7, 0.35, 8.3, 3.5, -3.2); B(RED, 0.5, 0.5, 0.5, 8.3, 7.1, -3.2);                          // price pylon
    for (const x of [-1, 0, 1]) B(DARK, 1.0, 0.06, 1.0, x * 2.2, 0.03, 4.6);                                // tank covers in the ground
    for (let i = 0; i < 4; i++) Cy(TIRE, 0.8, 0.25, -8, 0.13 + i * 0.25, 2.0, { rx: R2 });                  // stack of tyres
    kit.commit(scene, { props: g }, { name: "station" });
    const sm = signMaterial(scene);                                                                         // the sign: two planes back to back
    for (const f of [0, Math.PI]) {
      const p = BABYLON.MeshBuilder.CreatePlane("petrolSign", { width: 2.8, height: 1.75 }, scene), dz = f ? -0.2 : 0.2;
      p.position.set(cx + 8.3 * cs + (-3.2 + dz) * sn, c.gy + 5.7, cz - 8.3 * sn + (-3.2 + dz) * cs);
      p.rotation.y = st.yaw + f; p.material = sm; p.isPickable = false;
    }
    st.canopy = { x: cx, z: cz };
    return true;
  }


  // ---------- infrastructure: power lines along the main roads, water towers, wells ----------
  function infrastructure(scene, rand, done) {
    const W = Game.world, R = Game.roads, S = Game.settlements, mobile = Game.room || Game.device.mobile;
    const WOOD = [0.38, 0.30, 0.22], INS = [0.55, 0.60, 0.62], WIRE = [0.05, 0.05, 0.06], STEEL = [0.30, 0.30, 0.31], TANK = [0.46, 0.32, 0.24], STONE = [0.62, 0.55, 0.45];
    const wc = kit.makeCtx(0, 0, 0, 5, { gy: 0, dirtY0: 1e6 });                         // world-space ctx for wires (no dirt gradient)
    const chunks = {}, CH = 300;
    const grp = (x, z) => { const k = Math.floor((x + HALF) / CH) + "," + Math.floor((z + HALF) / CH); return chunks[k] || (chunks[k] = kit.newGroup(M.props)); };
    const clear = (x, z, r) => !(W.slopeAt(x, z) > 0.35 || S.blocked(x, z) || S.blocked(x + r, z) || S.blocked(x - r, z) || S.blocked(x, z + r) || S.blocked(x, z - r)
      || (Game.rocks && Game.rocks.blocked && Game.rocks.blocked(x, z, r)));
    const tubeAt = (g, c, a, b, dia, color, o) => {                                        // a cylinder from point a to b (in ctx space)
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
      if (len < 1e-6) return;
      kit.addCyl(g, c, Object.assign({ w: dia, h: len, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2,
        rx: Math.asin(Math.max(-1, Math.min(1, dz / len))), rz: Math.atan2(-dx / len, dy / len), color }, o || {}));
    };
    const wire = (a, b, g) => {                                                            // a sagging wire between two points, 4 straight pieces
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]), sag = 0.5 + len * 0.012;
      let prev = a;
      for (let i = 1; i <= 4; i++) {
        const t = i / 4, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
        tubeAt(g, wc, prev, p, 0.025, WIRE, { seg: 4, caps: false }); prev = p;
      }
    };

    // power poles, one side of every main road, joined by sagging wires (a few poles have fallen and the wires are cut)
    let poles = 0;
    const gap = mobile ? 70 : 46;
    if (R && R.ready()) for (const path of R.paths) {
      if (path.kind !== "road") continue;
      const side = rand() < 0.5 ? -1 : 1;
      let acc = 0, prev = null;
      for (let i = 1; i < path.pts.length - 1; i++) {
        const p = path.pts[i], a = path.pts[i - 1], q = path.pts[i + 1];
        acc += Math.hypot(p.x - a.x, p.z - a.z);
        if (acc < gap) continue;
        acc = 0;
        let tx = q.x - a.x, tz = q.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const off = side * (p.w / 2 + 3.4), x = p.x - tz * off, z = p.z + tx * off;
        if (!clear(x, z, 1.5)) { prev = null; continue; }
        const yaw = Math.atan2(tx, tz), gy = W.heightAt(x, z), broken = rand() < 0.08, lean = broken ? 0.5 : (rand() - 0.5) * 0.04;
        const g = grp(x, z), c = kit.makeCtx(x, z, yaw, Math.floor(Math.abs(x * 3 + z)) + 31, { gy });
        kit.addCyl(g, c, { x: 0, y: 4.3, z: 0, w: 0.2, h: 8.6, seg: 8, color: WOOD, rz: lean });                   // the pole
        kit.addBox(g, c, { x: 0, y: 7.9, z: 0, w: 2.3, h: 0.12, d: 0.14, color: WOOD, rz: lean });                  // cross-arm
        for (const xj of [-0.9, 0, 0.9]) kit.addBox(g, c, { x: xj, y: 8.04, z: 0, w: 0.07, h: 0.14, d: 0.07, color: INS });   // insulators
        poles++;
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        const tops = broken ? null : [-0.9, 0, 0.9].map((xj) => [x + xj * cs, gy + 8.15, z - xj * sn]);
        if (prev && tops) for (let j = 0; j < 3; j++) wire(prev[j], tops[j], grp((prev[j][0] + tops[j][0]) / 2, (prev[j][2] + tops[j][2]) / 2));
        prev = tops;
      }
    }
    for (const k in chunks) kit.commit(scene, { props: chunks[k] }, { name: "powerline" });

    // water towers: a tank on a steel frame with a ladder and a conical roof (some lean, rusted)
    let towers = 0;
    const g2 = kit.newGroup(M.props);
    for (let n = 0, tries = 0; n < (mobile ? 2 : 4) && tries < 200; tries++) {
      const pl = S.places[Math.floor(rand() * S.places.length)], a = rand() * 6.283, r = 25 + rand() * 25, x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r;
      if (!clear(x, z, 4) || (R && R.ready() && R.weight(x, z) > 0.05)) continue;
      const c = kit.makeCtx(x, z, rand() * 6.283, 700 + n, { rust: 0.7, tx: (rand() - 0.5) * 0.05, tz: (rand() - 0.5) * 0.05, gy: W.heightAt(x, z) - 0.2 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) tubeAt(g2, c, [sx * 2.1, 0, sz * 2.1], [sx * 1.8, 7.6, sz * 1.8], 0.16, STEEL);   // legs
      for (const y of [2.6, 5.0]) for (const s of [-1, 1]) {                                                                                        // cross braces
        kit.addBox(g2, c, { x: 0, y, z: s * 1.95, w: 4.0, h: 0.09, d: 0.09, color: STEEL }); kit.addBox(g2, c, { x: s * 1.95, y, z: 0, w: 0.09, h: 0.09, d: 4.0, color: STEEL });
      }
      kit.addBox(g2, c, { x: 0, y: 7.7, z: 0, w: 4.6, h: 0.2, d: 4.6, color: STEEL });                                                              // platform
      kit.addCyl(g2, c, { x: 0, y: 9.4, z: 0, w: 5.0, h: 3.2, seg: 16, color: TANK });                                                              // the tank
      for (let i = 0; i < 3; i++) kit.addCyl(g2, c, { x: 0, y: 11.15 + i * 0.28, z: 0, w: 4.8 - i * 1.5, h: 0.3, seg: 16, color: TANK });           // roof
      tubeAt(g2, c, [2.7, 0, 0.4], [2.7, 9.0, 0.4], 0.08, STEEL); for (let y = 0.5; y < 9; y += 0.5) kit.addBox(g2, c, { x: 2.7, y, z: 0.4, w: 0.05, h: 0.05, d: 0.5, color: STEEL });   // ladder
      done.push({ x, z, r: 6 }); n++; towers++;
    }
    // wells: a stone ring, two posts, a cross-bar and a bucket
    let wells = 0;
    for (let n = 0, tries = 0; n < (mobile ? 3 : 7) && tries < 200; tries++) {
      const pl = S.places[Math.floor(rand() * S.places.length)], a = rand() * 6.283, r = 10 + rand() * 30, x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r;
      if (!clear(x, z, 2) || (R && R.ready() && R.weight(x, z) > 0.05)) continue;
      const c = kit.makeCtx(x, z, rand() * 6.283, 800 + n, { gy: W.heightAt(x, z) - 0.05 });
      kit.addCyl(g2, c, { x: 0, y: 0.45, z: 0, w: 1.8, h: 0.9, seg: 14, color: STONE });
      for (const s of [-1, 1]) kit.addBox(g2, c, { x: s * 0.85, y: 1.2, z: 0, w: 0.12, h: 2.4, d: 0.12, color: WOOD });
      kit.addBox(g2, c, { x: 0, y: 2.35, z: 0, w: 2.1, h: 0.1, d: 0.12, color: WOOD }); kit.addCyl(g2, c, { x: 0.2, y: 1.7, z: 0, w: 0.3, h: 0.3, seg: 8, color: STEEL });
      done.push({ x, z, r: 2 }); n++; wells++;
    }
    kit.commit(scene, { props: g2 }, { name: "landmarks" });
    return { poles, towers, wells };
  }

  // ---------- placement ----------
  function init(scene) {
    M = kit.materials(scene);
    const rand = U.rng(C.seed + 909), W = Game.world, R = Game.roads, S = Game.settlements;
    const area = Math.pow(C.map.size / 1500, 2), scale = (C.quality || {}).buildingScale || 1, lim = HALF - 170 * K - 30;
    const done = [];
    let stations = 0, roadN = 0, placeN = 0, openN = 0, campN = 0;
    for (const st of S.stations) if (station(scene, st, rand)) { stations++; done.push({ x: st.canopy.x, z: st.canopy.z, r: 10 }); }

    const pickType = () => { const r = rand(); return r < 0.32 ? "truck" : r < 0.46 ? "tanker" : r < 0.62 ? "bus" : "car"; };
    const LEN = { truck: 9, tanker: 9, bus: 10.4, car: 4.3 };
    const ok = (x, z, type) => {
      if(W.padClearance(x,z,6))return false;
      const h = LEN[type] / 2;
      if (Math.max(Math.abs(x), Math.abs(z)) > lim || W.slopeAt(x, z) > 0.3) return false;
      if (S.blocked(x, z) || S.blocked(x + h, z) || S.blocked(x - h, z) || S.blocked(x, z + h) || S.blocked(x, z - h)) return false;
      if (Game.rocks && Game.rocks.blocked && Game.rocks.blocked(x, z, h)) return false;
      if (Math.hypot(x - W.teamASpawn.x, z - W.teamASpawn.z) < 48 || Math.hypot(x - W.teamBBase.x, z - W.teamBBase.z) < 120 * K) return false;
      return !done.some((d) => Math.hypot(d.x - x, d.z - z) < d.r + h);
    };
    const put = (type, x, z, yaw) => { makeVehicle(scene, type, x, z, yaw, rand); done.push({ x, z, r: LEN[type] / 2 }); };

    // 1) along the roads: parked at the side, some abandoned across the road (some jack-knifed)
    const paths = R ? R.paths : [];
    for (let n = 0, tries = 0, want = Math.round(24 * area * scale); n < want && tries < want * 40 && paths.length; tries++) {
      const path = paths[Math.floor(rand() * paths.length)], pts = path.pts;
      if (pts.length < 10) continue;
      const i = 3 + Math.floor(rand() * (pts.length - 6)), p = pts[i], q = pts[i + 1];
      let tx = q.x - p.x, tz = q.z - p.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const side = rand() < 0.5 ? -1 : 1, onRoad = rand() < 0.3, off = onRoad ? (rand() - 0.5) * p.w * 0.5 : p.w / 2 + 2.2 + rand() * 1.5;
      const x = p.x + (-tz) * off * side, z = p.z + tx * off * side, type = pickType();
      let yaw = Math.atan2(tx, tz) + (rand() < 0.5 ? 0 : Math.PI) + (rand() < 0.25 ? (rand() - 0.5) * 1.8 : (rand() - 0.5) * 0.35);
      if (!ok(x, z, type)) continue;
      put(type, x, z, yaw); n++; roadN++;
    }
    // 2) among the buildings of each place
    for (let n = 0, tries = 0, want = Math.round(16 * area * scale); n < want && tries < want * 40; tries++) {
      const pl = S.places[Math.floor(rand() * S.places.length)], a = rand() * 6.283, r = Math.sqrt(rand()) * pl.radius * 0.9, type = pickType();
      const x = pl.x + Math.cos(a) * r, z = pl.z + Math.sin(a) * r;
      if (R && R.ready() && R.weight(x, z) > 0.4) continue;
      if (!ok(x, z, type)) continue;
      put(type, x, z, rand() * 6.283); n++; placeN++;
    }
    // 3) out in the open
    for (let n = 0, tries = 0, want = Math.round(8 * area * scale); n < want && tries < want * 60; tries++) {
      const x = (rand() * 2 - 1) * lim, z = (rand() * 2 - 1) * lim, type = pickType();
      if (R && R.ready() && R.weight(x, z) > 0.1) continue;
      if (!ok(x, z, type)) continue;
      put(type, x, z, rand() * 6.283); n++; openN++;
    }
    // 4) two wrecks at the edge of the Team A camp
    for (let n = 0, tries = 0; n < 2 && tries < 80; tries++) {
      const a = rand() * 6.283, r = 54 + rand() * 12, type = rand() < 0.5 ? "truck" : "car";
      const x = W.teamASpawn.x + Math.cos(a) * r, z = W.teamASpawn.z + Math.sin(a) * r;
      if (R && R.ready() && R.weight(x, z) > 0.1) continue;
      if (!ok(x, z, type)) continue;
      put(type, x, z, rand() * 6.283); n++; campN++;
    }
    const infra = infrastructure(scene, rand, done);
    console.log("[Last Advantage] props: " + stations + " petrol stations, vehicles: " + roadN + " on roads, " + placeN + " in places, " + openN + " in the open, " + campN + " at the camp; " + infra.poles + " power poles, " + infra.towers + " water towers, " + infra.wells + " wells");
  }
  return { init, makeVehicle };
})();
