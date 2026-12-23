/* bike.js — a DRIVABLE DESERT DIRT BIKE (enduro / motocross style), built from code, no model files.
   Walk up to a bike and press B to get on, B again to get off. W = throttle, S = brake (then reverse), A / D = steer,
   Space = rear brake (slides and throws dust), Shift = TURBO (fast travel for testing the map). Look around with the mouse.
   Each side gets one starter bike and the rest at random locations. debugBike adds a test bike.
   THE MODEL (about 20,000 vertices, 8 meshes): twin-spar frame with gussets and engine mounts, head tube, engine with finned cylinder,
   crankcase, clutch and sprocket covers, carburettor and intake boot, radiator hoses, three-part radiator shrouds with vents, tank,
   three-part seat, curved rear fender with mud flap and tail light, side number plates, airbox, bent exhaust with a banded silencer and
   heat shield, rear shock with coil spring and reservoir, suspension linkage, brake master cylinder and brake lines, gold fork with seals
   and guards, triple clamps, bars on risers with a bar pad, grips, hand guards, levers, cables and hoses, kill switch, headlight in a housing,
   front number plate, front fender, skid plate, pegs with teeth, brake pedal, gear lever and kick-starter, swingarm with a real chain
   (individual links) and a toothed sprocket, drilled brake discs and calipers, and two spoked wheels with rim lock, valve stem, hub
   flanges and a three-row knobbly tread. Decals (number plates and a shroud graphic) are painted on a texture.
   Two materials: glossy metal (frame, fork, rims, pipes) and matte plastic and rubber. Splashes of dried mud and dust build up toward
   the bottom. MOVING PARTS: the bars and fork steer on the tilted steering axis, the fork compresses, the swingarm swings, the wheels spin,
   the bike leans into corners, follows the slope, takes off and lands.
   RIDER (first person): both gloved hands are on both grips and follow the steering; both legs are shown (look down): the LEFT boot
   rests on the footpeg and the RIGHT boot rests on the rear BRAKE pedal, like on a real bike. */
Game.bike = (function () {
  const C = Game.config, U = Game.utils, kit = Game.buildings.kit, HALF = C.map.half;
  const R_F = 0.345, R_R = 0.33, RAKE = 0.40, WB = 1.48, GRAV = 9.81;
  const HEAD = [0, 0.98, 0.42], AXF = [0, R_F, 0.745], AXR = [0, R_R, -0.74], PIV = [0, 0.38, -0.24];
  const UPV = [0, Math.cos(RAKE), -Math.sin(RAKE)];                         // up along the steering axis
  const along = (t, x) => [x || 0, HEAD[1] + UPV[1] * t, HEAD[2] + UPV[2] * t];   // a point on the steering axis
  const toSteer = (p) => { const y = p[1] - HEAD[1], z = p[2] - HEAD[2]; return [p[0] - HEAD[0], y * Math.cos(RAKE) - z * Math.sin(RAKE), y * Math.sin(RAKE) + z * Math.cos(RAKE)]; };
  const dirSteer = (d) => [d[0], d[1] * Math.cos(RAKE) - d[2] * Math.sin(RAKE), d[1] * Math.sin(RAKE) + d[2] * Math.cos(RAKE)];
  const EYE = [0, 1.52, -0.14];                                              // rider's eyes, in bike space
  const R2 = Math.PI / 2;
  const K = {                                                                // colours
    frame: [0.62, 0.63, 0.65], alu: [0.70, 0.71, 0.73], gold: [0.72, 0.56, 0.16], black: [0.07, 0.07, 0.08], rubber: [0.05, 0.05, 0.05],
    plastic: [0.80, 0.76, 0.64], orange: [0.78, 0.36, 0.12], seat: [0.09, 0.09, 0.09], engine: [0.22, 0.23, 0.25], pipe: [0.58, 0.56, 0.52],
    rim: [0.66, 0.67, 0.69], spring: [0.78, 0.30, 0.10], lens: [0.85, 0.82, 0.65], tail: [0.60, 0.10, 0.08], disc: [0.55, 0.55, 0.57],
    chain: [0.16, 0.15, 0.14], chain2: [0.26, 0.24, 0.20], hose: [0.05, 0.05, 0.06],
    trouser: [0.58, 0.50, 0.36], trouser2: [0.54, 0.47, 0.34], pad: [0.20, 0.19, 0.17], boot: [0.26, 0.20, 0.14], strap: [0.12, 0.11, 0.10]
  };
  const SHINY = new Set([K.frame, K.alu, K.gold, K.pipe, K.rim, K.disc, K.spring, K.chain2]);   // these go on the glossy material
  const list = [];            // every bike on the map
  let riding = null, mat = null, matShiny = null, matDecal = null, collider = null, riderParts = null, hud = null, dust = null, dustEmitter = null;
  const audio = { ctx: null };

  // ---------- small helpers to describe the model ----------
  function tube(L, a, b, dia, color, o) {                                    // a cylinder from point a to point b
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return;
    const nx = dx / len, ny = dy / len, nz = dz / len;
    L.push(Object.assign({ kind: "cyl", color, w: dia, h: len, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2,
      rx: Math.asin(Math.max(-1, Math.min(1, nz))), rz: Math.atan2(-nx, ny) }, o || {}));
  }
  const box = (L, color, w, h, d, x, y, z, o) => L.push(Object.assign({ color, w, h, d, x, y, z }, o || {}));
  const cylX = (L, color, dia, len, x, y, z, o) => L.push(Object.assign({ kind: "cyl", color, w: dia, h: len, x, y, z, rz: R2 }, o || {}));   // cylinder lying along x

  function addTorus(g, c, p) {                                               // ring around the x axis (tyre / rim)
    const nu = p.nu || 28, nv = p.nv || 8, base = g.pos.length / 3, k = 0.92 + c.rand() * 0.12;
    for (let i = 0; i <= nu; i++) {
      const th = i / nu * 6.2832, ct = Math.cos(th), st = Math.sin(th);
      for (let j = 0; j <= nv; j++) {
        const ph = j / nv * 6.2832, cp = Math.cos(ph), sp = Math.sin(ph), rr = p.R + p.r * cp;
        kit.vtx(g, c, [p.x + p.r * sp, p.y + rr * ct, p.z + rr * st], [sp, cp * ct, cp * st], k, false, p.color);
      }
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j, b = a + nv + 1; kit.tri(g, a, b, a + 1); kit.tri(g, a + 1, b, b + 1); }
  }

  const chain = (L, a, b, step) => {                                         // a row of individual chain links between two points
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz), n = Math.max(2, Math.round(len / step));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = a[0] + dx * t, y = a[1] + dy * t, z = a[2] + dz * t;
      L.push({ color: i % 2 ? K.chain : K.chain2, w: 0.012, h: 0.014, d: len / n * 0.82, x, y, z, rx: -Math.atan(dy / (dz || 1e-6)) });
    }
  };
  const cable = (L, pts, dia, color) => { for (let i = 0; i < pts.length - 1; i++) tube(L, pts[i], pts[i + 1], dia, color, { seg: 5 }); };

  // turns a list of pieces into meshes (one for plastic and rubber, one for glossy metal).
  // Pieces are in bike space; origin = where the part's own node sits; tilt = steering-frame tilt
  function bake(scene, pieces, name, o) {
    const groups = { props: kit.newGroup(mat), shiny: kit.newGroup(matShiny) };
    const c = kit.makeCtx(0, 0, 0, o.seed || 3, { gy: 0, tx: o.tilt || 0, rust: o.rust || 0, mud: o.mud === undefined ? 0.55 : o.mud, dirtH: o.dirtH || 0.7, dirtY0: o.dirtY0 || 0 });
    const org = o.origin || [0, 0, 0];
    for (const p of pieces) {
      const g = SHINY.has(p.color) ? groups.shiny : groups.props;
      const q = Object.assign({ keepBottom: true }, p, { x: p.x - org[0], y: p.y - org[1], z: p.z - org[2] });
      if (q.kind === "cyl") kit.addCyl(g, c, q); else if (q.kind === "torus") addTorus(g, c, q); else kit.addBox(g, c, q);
    }
    return kit.commit(scene, groups, { name, collide: false, freeze: false });
  }

  // ---------- the parts ----------
  function frameList() {
    const F = [];
    tube(F, along(0.15), along(-0.13), 0.075, K.frame);                                           // head tube
    cylX(F, K.black, 0.045, 0.02, 0, along(0.13)[1], along(0.13)[2]);                            // steering stem nut
    for (const s of [1, -1]) {
      tube(F, [s * 0.075, 1.00, 0.35], [s * 0.07, 0.93, -0.28], 0.045, K.frame);                  // twin spars
      tube(F, [s * 0.07, 0.95, 0.36], [s * 0.095, 0.42, 0.16], 0.036, K.frame);                   // down tubes
      tube(F, [s * 0.095, 0.42, 0.16], [s * 0.10, 0.38, -0.22], 0.034, K.frame);                  // cradle
      tube(F, [s * 0.10, 0.38, -0.22], [s * 0.075, 0.90, -0.30], 0.036, K.frame);                 // rear uprights
      tube(F, [s * 0.07, 0.93, -0.28], [s * 0.075, 0.90, -0.70], 0.03, K.frame);                  // sub-frame
      tube(F, [s * 0.10, 0.62, -0.26], [s * 0.075, 0.90, -0.62], 0.024, K.frame);
      box(F, K.alu, 0.012, 0.12, 0.12, s * 0.085, 1.00, 0.33);                                     // head gussets
      box(F, K.alu, 0.012, 0.15, 0.11, s * 0.108, 0.62, 0.18);                                     // engine mounts
      box(F, K.orange, 0.09, 0.15, 0.34, s * 0.19, 0.68, 0.20, { rx: 0.05 });                      // radiator shrouds: lower, middle, upper scoop
      box(F, K.orange, 0.075, 0.17, 0.34, s * 0.195, 0.82, 0.19, { rx: -0.2 });
      box(F, K.orange, 0.06, 0.10, 0.28, s * 0.17, 0.94, 0.14, { rx: -0.1 });
      for (const z of [0.11, 0.18, 0.25]) box(F, K.black, 0.006, 0.012, 0.045, s * 0.236, 0.80, z);   // vent slits
      tube(F, [s * 0.05, 0.86, 0.22], [s * 0.17, 0.88, 0.28], 0.022, K.hose);                     // radiator hoses
      box(F, K.plastic, 0.012, 0.17, 0.21, s * 0.13, 0.84, -0.34);                                 // side number plates
      box(F, K.alu, 0.11, 0.022, 0.08, s * 0.27, 0.355, -0.07);                                    // footpegs
      for (const z of [-0.105, -0.07, -0.035]) box(F, K.black, 0.09, 0.008, 0.012, s * 0.27, 0.369, z);   // peg teeth
    }
    box(F, K.engine, 0.20, 0.25, 0.30, 0, 0.45, -0.02);                                           // crankcase
    box(F, K.engine, 0.14, 0.12, 0.16, 0, 0.58, 0.06);
    box(F, K.engine, 0.13, 0.22, 0.13, 0, 0.72, 0.14, { rx: -0.35 });                             // cylinder, leaning forward
    for (let i = 0; i < 7; i++) box(F, K.engine, 0.18, 0.010, 0.18, 0, 0.62 + i * 0.033, 0.10 + i * 0.011, { rx: -0.35 });   // cooling fins
    box(F, K.engine, 0.15, 0.09, 0.15, 0, 0.86, 0.19, { rx: -0.35 });                             // cylinder head
    box(F, K.black, 0.10, 0.09, 0.13, 0, 0.72, -0.07);                                            // carburettor
    tube(F, [0, 0.74, -0.12], [0, 0.80, -0.22], 0.07, K.black);                                   // intake boot to the airbox
    tube(F, [0.07, 0.91, 0.17], [0.10, 0.99, 0.14], 0.025, K.black);                              // spark plug cap
    cylX(F, K.alu, 0.16, 0.03, 0.115, 0.45, -0.10); cylX(F, K.black, 0.10, 0.012, 0.135, 0.45, -0.10);   // clutch cover
    cylX(F, K.alu, 0.10, 0.02, -0.11, 0.44, -0.12);                                               // sprocket cover
    tube(F, [0.14, 0.40, -0.18], [0.30, 0.36, -0.26], 0.02, K.alu); box(F, K.black, 0.03, 0.02, 0.04, 0.30, 0.36, -0.27);   // kick-starter
    box(F, K.alu, 0.19, 0.014, 0.34, 0, 0.27, 0.02);                                              // skid plate
    box(F, K.plastic, 0.27, 0.19, 0.30, 0, 1.00, 0.22, { rx: -0.1 });                             // tank
    box(F, K.plastic, 0.24, 0.16, 0.26, 0, 1.01, -0.02);
    box(F, K.seat, 0.17, 0.06, 0.20, 0, 0.99, -0.10); box(F, K.seat, 0.25, 0.07, 0.26, 0, 0.975, -0.34); box(F, K.seat, 0.22, 0.07, 0.26, 0, 0.985, -0.58, { rx: 0.08 });   // seat
    box(F, K.plastic, 0.20, 0.025, 0.30, 0, 1.00, -0.80, { rx: 0.22 }); box(F, K.plastic, 0.18, 0.025, 0.24, 0, 1.04, -0.98, { rx: 0.5 });   // rear fender
    box(F, K.black, 0.14, 0.16, 0.012, 0, 0.90, -1.05);                                           // mud flap
    box(F, K.tail, 0.10, 0.04, 0.02, 0, 0.99, -1.07); box(F, K.lens, 0.04, 0.03, 0.012, 0, 0.94, -1.06);
    box(F, K.black, 0.22, 0.20, 0.22, 0, 0.82, -0.24);                                            // airbox
    const P = [[0.02, 0.68, 0.24], [0.12, 0.50, 0.30], [0.17, 0.42, 0.14], [0.17, 0.44, -0.18], [0.17, 0.58, -0.34]];   // exhaust header
    for (let i = 0; i < P.length - 1; i++) tube(F, P[i], P[i + 1], 0.04, K.pipe);
    tube(F, P[4], [0.17, 0.66, -0.68], 0.10, K.alu); tube(F, [0.17, 0.66, -0.68], [0.17, 0.665, -0.70], 0.075, K.black);   // silencer + end cap
    for (const t of [0.2, 0.5, 0.8]) { const z = -0.34 + (-0.68 + 0.34) * t, y = 0.58 + 0.08 * t; tube(F, [0.17, y, z], [0.17, y + 0.001, z - 0.012], 0.108, K.black); }   // silencer bands
    box(F, K.alu, 0.012, 0.07, 0.20, 0.235, 0.62, -0.30);                                         // heat shield
    tube(F, [0, 0.90, -0.27], [0, 0.50, -0.32], 0.045, K.black);                                  // rear shock...
    for (let i = 0; i < 14; i++) { const t = 0.06 + i * 0.062, p = [0, 0.90 - 0.40 * t, -0.27 - 0.05 * t]; tube(F, p, [p[0], p[1] - 0.012, p[2] - 0.0015], 0.075, K.spring); }   // ...with its spring
    tube(F, [0.06, 0.72, -0.27], [0.06, 0.58, -0.30], 0.04, K.black); tube(F, [0.04, 0.73, -0.27], [0.0, 0.64, -0.30], 0.01, K.hose);   // shock reservoir + hose
    tube(F, [0, 0.50, -0.32], [0, 0.30, -0.38], 0.02, K.alu); tube(F, [0, 0.33, -0.30], [0, 0.28, -0.40], 0.022, K.alu); tube(F, [0, 0.36, -0.20], [0, 0.28, -0.40], 0.022, K.alu);   // linkage
    box(F, K.black, 0.035, 0.06, 0.035, 0.12, 0.40, -0.36); tube(F, [0.12, 0.43, -0.36], [0.12, 0.47, -0.35], 0.03, K.alu);       // brake master cylinder + reservoir
    tube(F, [0.125, 0.38, -0.36], [0.13, 0.37, -0.68], 0.01, K.hose);                             // rear brake line
    tube(F, [0.14, 0.31, -0.22], [0.26, 0.285, 0.04], 0.014, K.alu); box(F, K.alu, 0.075, 0.012, 0.05, 0.27, 0.285, 0.075);      // rear BRAKE pedal + pad
    tube(F, [-0.14, 0.34, -0.18], [-0.26, 0.32, 0.06], 0.012, K.alu); box(F, K.alu, 0.05, 0.012, 0.04, -0.27, 0.32, 0.07);       // gear lever
    return F;
  }
  function swingList() {
    const S = [];
    for (const s of [1, -1]) { tube(S, [s * 0.10, 0.38, -0.24], [s * 0.105, 0.34, -0.74], 0.05, K.alu); box(S, K.alu, 0.014, 0.07, 0.06, s * 0.125, 0.335, -0.73); }   // arms + axle plates
    box(S, K.alu, 0.21, 0.035, 0.05, 0, 0.36, -0.46);
    chain(S, [-0.075, 0.475, -0.16], [-0.062, 0.432, -0.74], 0.022);                                // chain: top run and bottom run, link by link
    chain(S, [-0.075, 0.365, -0.16], [-0.062, 0.228, -0.74], 0.022);
    box(S, K.black, 0.03, 0.04, 0.16, -0.075, 0.40, -0.42);                                       // chain guide
    box(S, K.black, 0.05, 0.08, 0.07, 0.115, 0.36, -0.68); box(S, K.alu, 0.012, 0.03, 0.09, 0.14, 0.395, -0.66);   // rear brake caliper
    return S;
  }
  function wheelList(Rout, tireR, rimR, nTread, nSpokes, discR, sprocketR) {
    const W = [];
    W.push({ kind: "torus", color: K.rubber, x: 0, y: 0, z: 0, R: Rout - tireR, r: tireR, nu: 32, nv: 8 });     // tyre
    W.push({ kind: "torus", color: K.rim, x: 0, y: 0, z: 0, R: rimR, r: 0.011, nu: 32, nv: 6 });                // rim
    for (let i = 0; i < nTread; i++) {                                                                          // three-row knobbly tread
      const a = i / nTread * 6.2832, rad = Rout - 0.004, off = (i % 2 ? 1 : -1) * tireR * 0.35;
      W.push({ color: K.rubber, w: tireR * 0.62, h: 0.026, d: 0.05, x: off, y: Math.cos(a) * rad, z: Math.sin(a) * rad, rx: a });
      const a2 = a + 3.1416 / nTread, r2 = Rout - 0.02;
      W.push({ color: K.rubber, w: tireR * 0.30, h: 0.022, d: 0.04, x: (i % 2 ? -1 : 1) * tireR * 0.88, y: Math.cos(a2) * r2, z: Math.sin(a2) * r2, rx: a2 });   // shoulder knobs
    }
    for (let i = 0; i < nTread; i += 2) {                                                                       // centre rib
      const a = i / nTread * 6.2832, rad = Rout - 0.002;
      W.push({ color: K.rubber, w: tireR * 0.4, h: 0.02, d: 0.055, x: 0, y: Math.cos(a) * rad, z: Math.sin(a) * rad, rx: a });
    }
    for (let i = 0; i < nSpokes; i++) {                                                                         // spokes
      const a = i / nSpokes * 6.2832, side = i % 2 ? 1 : -1;
      tube(W, [side * 0.030, Math.cos(a) * 0.035, Math.sin(a) * 0.035], [side * 0.008, Math.cos(a) * (rimR - 0.012), Math.sin(a) * (rimR - 0.012)], 0.004, K.rim, { seg: 4, caps: false });
    }
    cylX(W, K.alu, 0.07, 0.11, 0, 0, 0); for (const s of [1, -1]) cylX(W, K.alu, 0.095, 0.012, s * 0.04, 0, 0);   // hub + flanges
    box(W, K.black, 0.02, 0.03, 0.012, 0.0, rimR + 0.01, 0);                                                     // valve stem
    cylX(W, K.alu, 0.03, 0.03, 0.02, Math.cos(2.0) * (rimR - 0.01), Math.sin(2.0) * (rimR - 0.01));            // rim lock
    cylX(W, K.disc, discR * 2, 0.004, 0.052, 0, 0);                                                             // brake disc, drilled
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; box(W, K.black, 0.006, 0.014, 0.014, 0.052, Math.cos(a) * discR * 0.74, Math.sin(a) * discR * 0.74, { rx: a }); }
    if (sprocketR) {
      cylX(W, K.black, sprocketR * 2, 0.006, -0.062, 0, 0);                                                     // rear sprocket with teeth
      for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832; box(W, K.black, 0.006, 0.018, 0.012, -0.062, Math.cos(a) * sprocketR, Math.sin(a) * sprocketR, { rx: a }); }
    }
    return W;
  }
  function upperForkList() {                                                                                    // everything that does not slide: stanchions, clamps, bars
    const U2 = [];
    for (const s of [1, -1]) {
      tube(U2, along(0.12, s * 0.105), along(-0.26, s * 0.105), 0.046, K.gold);
      tube(U2, along(-0.235, s * 0.105), along(-0.255, s * 0.105), 0.056, K.black);                              // fork seals
    }
    for (const t of [0.10, -0.14]) { const p = along(t); box(U2, K.alu, t > 0 ? 0.33 : 0.30, 0.042, 0.075, 0, p[1], p[2], { rx: -RAKE }); }   // triple clamps
    const B0 = along(0.16), by = B0[1] + 0.018, bz = B0[2];
    for (const s of [1, -1]) box(U2, K.black, 0.04, 0.05, 0.05, s * 0.07, by - 0.03, bz);                        // bar risers
    tube(U2, [-0.20, by, bz], [0.20, by, bz], 0.024, K.black);                                                  // handlebar
    tube(U2, [-0.17, by + 0.05, bz - 0.012], [0.17, by + 0.05, bz - 0.012], 0.012, K.alu);                       // cross brace
    box(U2, K.orange, 0.17, 0.07, 0.03, 0, by + 0.075, bz - 0.014);                                              // bar pad
    for (const s of [1, -1]) {
      tube(U2, [s * 0.20, by, bz], [s * 0.385, by + 0.087, bz - 0.055], 0.024, K.black);
      const G = [s * 0.40, B0[1] + 0.108, B0[2] - 0.058];                                                       // grip centre
      cylX(U2, K.rubber, 0.034, 0.125, G[0], G[1], G[2]); cylX(U2, K.black, 0.04, 0.012, s * 0.465, G[1], G[2]); cylX(U2, K.black, 0.036, 0.012, s * 0.335, G[1], G[2]);   // grip + flanges
      box(U2, K.orange, 0.012, 0.10, 0.13, s * 0.49, G[1] + 0.02, G[2] + 0.03);                                 // hand guard
      tube(U2, [s * 0.40, G[1] + 0.015, G[2] + 0.02], [s * 0.485, G[1] + 0.02, G[2] + 0.05], 0.012, K.alu);
      tube(U2, [s * 0.34, G[1] - 0.004, G[2] + 0.03], [s * 0.33, G[1] - 0.012, G[2] + 0.15], 0.010, K.alu);     // brake / clutch lever
      box(U2, K.black, 0.04, 0.035, 0.05, s * 0.30, G[1] - 0.012, G[2] + 0.01);                                 // lever perch
    }
    box(U2, K.black, 0.03, 0.03, 0.04, -0.27, by + 0.04, bz);                                                    // kill switch
    cable(U2, [[-0.32, B0[1] + 0.098, B0[2] - 0.03], [-0.22, by + 0.02, bz + 0.05], [-0.10, by - 0.09, bz + 0.04], [-0.09, by - 0.20, bz + 0.0]], 0.008, K.hose);   // clutch cable
    cable(U2, [[0.32, B0[1] + 0.098, B0[2] - 0.03], [0.22, by + 0.02, bz + 0.05], [0.10, by - 0.09, bz + 0.04], [0.09, by - 0.20, bz + 0.0]], 0.008, K.hose);        // throttle cable
    cable(U2, [[0.33, B0[1] + 0.09, B0[2] + 0.11], [0.26, by - 0.01, bz + 0.12], [0.15, by - 0.08, bz + 0.10], along(-0.10, 0.12)], 0.011, K.hose);                // front brake hose
    box(U2, K.black, 0.34, 0.30, 0.012, 0, 1.04, 0.655, { rx: -0.45 });                                          // number plate frame
    box(U2, K.plastic, 0.30, 0.26, 0.018, 0, 1.04, 0.66, { rx: -0.45 });                                         // front number plate
    box(U2, K.black, 0.17, 0.15, 0.07, 0, 1.10, 0.585, { rx: -0.2 }); box(U2, K.lens, 0.14, 0.12, 0.06, 0, 1.10, 0.60, { rx: -0.2 });   // headlight
    box(U2, K.plastic, 0.15, 0.02, 0.30, 0, 0.76, 0.76, { rx: -0.2 });                                          // front fender
    box(U2, K.plastic, 0.15, 0.02, 0.20, 0, 0.67, 0.96, { rx: 0.55 }); box(U2, K.plastic, 0.15, 0.02, 0.20, 0, 0.69, 0.55, { rx: -0.6 });
    return U2;
  }
  function lowerForkList() {                                                                                    // lower legs slide up the stanchions when the fork compresses
    const L2 = [];
    for (const s of [1, -1]) {
      tube(L2, along(-0.26, s * 0.105), [s * 0.115, AXF[1], AXF[2]], 0.052, K.alu);
      box(L2, K.alu, 0.03, 0.06, 0.06, s * 0.118, AXF[1], AXF[2]);                                              // axle clamp
      cylX(L2, K.black, 0.035, 0.02, s * 0.135, AXF[1], AXF[2]);                                                // axle nut
      const g = along(-0.42, s * 0.125); box(L2, K.black, 0.03, 0.20, 0.065, g[0], g[1], g[2] + 0.015, { rx: -RAKE });   // fork guards
    }
    box(L2, K.black, 0.04, 0.09, 0.06, 0.085, AXF[1] + 0.16, AXF[2] - 0.03); box(L2, K.alu, 0.012, 0.04, 0.08, 0.108, AXF[1] + 0.12, AXF[2] - 0.02);   // front brake caliper
    return L2;
  }
  function legList() {                                                                                          // rider's legs: trousers, knee pads, boots on peg and brake pedal
    const Lg = [];
    const ankle = { 1: [0.27, 0.451, -0.005], "-1": [-0.27, 0.526, -0.10] };                                    // right boot on the BRAKE pedal (lower), left on the peg
    for (const s of [1, -1]) {
      const hip = [s * 0.16, 0.93, -0.30], knee = [s * 0.265, 0.64, 0.07], an = ankle[s];
      tube(Lg, hip, knee, 0.17, K.trouser); tube(Lg, knee, an, 0.125, K.trouser2);
      box(Lg, K.trouser2, 0.07, 0.10, 0.05, s * 0.30, 0.78, -0.12);                                             // thigh pocket
      box(Lg, K.pad, 0.11, 0.15, 0.06, knee[0] + s * 0.03, knee[1] + 0.02, knee[2] + 0.07, { rx: -0.5 });       // knee pad
      const bc = [an[0], an[1] - 0.07, an[2] + 0.08];
      box(Lg, K.boot, 0.115, 0.12, 0.30, bc[0], bc[1], bc[2]); box(Lg, K.black, 0.12, 0.03, 0.32, bc[0], bc[1] - 0.075, bc[2]);   // boot + sole
      box(Lg, K.boot, 0.10, 0.10, 0.08, an[0], an[1] + 0.02, an[2] - 0.03);                                      // boot top
      for (const dz of [-0.04, 0.02, 0.08]) box(Lg, K.strap, 0.12, 0.016, 0.02, bc[0], bc[1] + 0.02, bc[2] + dz); // buckle straps
    }
    return Lg;
  }

  // ---------- decals (number plates and a shroud graphic) painted on one small texture ----------
  function decalTexture(scene) {
    const tex = new BABYLON.DynamicTexture("bikeDecals", { width: 512, height: 256 }, scene, true), c = tex.getContext();
    c.clearRect(0, 0, 512, 256);
    c.fillStyle = "rgb(235,228,205)"; c.fillRect(0, 0, 128, 128);                                   // A: number plate
    c.fillStyle = "rgb(20,20,20)"; c.font = "bold 110px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("7", 64, 70);
    c.strokeStyle = "rgb(20,20,20)"; c.lineWidth = 4; c.strokeRect(3, 3, 122, 122);
    c.fillStyle = "rgb(205,198,175)"; c.fillRect(130, 0, 382, 128);                                 // B: shroud graphic (stripes and a word)
    c.fillStyle = "rgb(30,28,26)"; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(130 + i * 86, 128); c.lineTo(190 + i * 86, 0); c.lineTo(214 + i * 86, 0); c.lineTo(154 + i * 86, 128); c.fill(); }
    c.fillStyle = "rgb(200,95,30)"; c.font = "bold 56px sans-serif"; c.fillText("DUNE", 320, 64);
    c.fillStyle = "rgba(0,0,0,0.28)"; for (let i = 0; i < 60; i++) c.fillRect(Math.random() * 512, Math.random() * 128, 6 + Math.random() * 20, 2 + Math.random() * 4);   // scuffs
    tex.update();
    return tex;
  }
  function decalMesh(scene) {                                                                                 // quads that face sideways, with UV windows into the atlas
    const g = kit.newGroup(matDecal), A = [0, 0.5, 0.25, 1.0], Bb = [0.255, 0.5, 1.0, 1.0];
    const quad = (x, cy, cz, hz, hy, face, uv) => {
      const left = face > 0 ? cz - hz : cz + hz, right = face > 0 ? cz + hz : cz - hz, base = g.pos.length / 3;
      const pts = [[x, cy - hy, left, uv[0], uv[1]], [x, cy + hy, left, uv[0], uv[3]], [x, cy + hy, right, uv[2], uv[3]], [x, cy - hy, right, uv[2], uv[1]]];
      for (const p of pts) { g.pos.push(p[0], p[1], p[2]); g.nor.push(face, 0, 0); g.uv.push(p[3], p[4]); g.col.push(1, 1, 1, 1); }
      kit.tri(g, base, base + 1, base + 2); kit.tri(g, base, base + 2, base + 3);
    };
    for (const s of [1, -1]) { quad(s * 0.1395, 0.84, -0.34, 0.095, 0.075, s, A); quad(s * 0.2375, 0.80, 0.19, 0.15, 0.11, s, Bb); }
    const vd = new BABYLON.VertexData(); vd.positions = g.pos; vd.normals = g.nor; vd.uvs = g.uv; vd.colors = g.col; vd.indices = g.idx;
    const m = new BABYLON.Mesh("bike_decals", scene); vd.applyToMesh(m); m.material = matDecal; m.isPickable = false;
    return m;
  }

  // ---------- one bike ----------
  let sceneRef = null;
  const node = (parent, p) => { const n = new BABYLON.TransformNode("bikeNode", sceneRef); n.parent = parent; if (p) n.position.set(p[0], p[1], p[2]); return n; };
  const adopt = (meshes, parent, all) => { for (const m of meshes) { m.parent = parent; m.metadata = { castShadow: true }; all.push(m); } };

  function buildBike(scene) {
    const root = new BABYLON.TransformNode("bike", scene), all = [];
    adopt(bake(scene, frameList(), "bike_frame", { dirtH: 0.7 }), root, all);
    const swingNode = node(root, PIV);
    adopt(bake(scene, swingList(), "bike_swing", { origin: PIV, dirtH: 0.5, dirtY0: 0.4 }), swingNode, all);
    const rearNode = node(swingNode, [AXR[0] - PIV[0], AXR[1] - PIV[1], AXR[2] - PIV[2]]);
    adopt(bake(scene, wheelList(R_R, 0.06, 0.229, 36, 32, 0.11, 0.10), "bike_rear", { dirtY0: R_R, dirtH: 0.6, mud: 0.8 }), rearNode, all);
    const tilt = node(root, HEAD); tilt.rotation.x = -RAKE;                                                     // the steering axis is tilted back
    const steer = node(tilt, [0, 0, 0]);
    adopt(bake(scene, upperForkList(), "bike_fork", { origin: HEAD, tilt: RAKE, dirtH: 0.8, dirtY0: 0.75 }), steer, all);
    const lowerNode = node(steer, [0, 0, 0]);
    adopt(bake(scene, lowerForkList(), "bike_forklow", { origin: HEAD, tilt: RAKE, dirtH: 0.8, dirtY0: 0.75, mud: 0.8 }), lowerNode, all);
    const frontNode = node(lowerNode, toSteer(AXF));
    adopt(bake(scene, wheelList(R_F, 0.045, 0.267, 36, 32, 0.13, 0), "bike_front", { dirtY0: R_F, dirtH: 0.6, mud: 0.8 }), frontNode, all);
    const dec = decalMesh(scene); dec.parent = root; all.push(dec);
    return { root, steer, lowerNode, swingNode, frontNode, rearNode, meshes: all,
            s: { x: 0, z: 0, y: 0, yaw: 0, vy: 0, v: 0, steer: 0, roll: 0.14, pitch: 0, susp: 0, dive: 0, air: false, spinF: 0, spinR: 0, skid: 0 } };
  }

  function place(b, x, z, yaw) {
    b.remoteSlot=0;
    const s = b.s; s.x = x; s.z = z; s.yaw = yaw; s.v = 0; s.steer = 0; s.roll = 0.14; s.susp = 0; s.air = false; s.vy = 0;
    const W = Game.world, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const hF = W.heightAt(x + fx * WB / 2, z + fz * WB / 2), hR = W.heightAt(x - fx * WB / 2, z - fz * WB / 2);
    s.y = (hF + hR) / 2; s.pitch = -Math.atan2(hF - hR, WB);
    visuals(b);
  }

  function visuals(b) {
    const s = b.s;
    b.root.position.set(s.x, s.y - s.susp * 0.3, s.z);
    b.root.rotation.set(s.pitch, s.yaw, s.roll);
    b.steer.rotation.y = s.steer;
    b.lowerNode.position.y = s.susp + s.dive;                              // fork compresses: lower legs slide up
    b.swingNode.rotation.x = s.susp * 0.6;                                 // swingarm swings up
    b.frontNode.rotation.x = s.spinF; b.rearNode.rotation.x = s.spinR;     // wheels turn
  }

  // ---------- the rider: arms on both grips, legs on peg and brake pedal ----------
  function makeRider(scene, bike) {
    const legs = bake(scene, legList(), "bike_legs", { dirtH: 0.7, mud: 0.2 });
    legs.forEach((m) => { m.setEnabled(false); m.isPickable = false; });
    const B0 = along(0.16), arms = [];
    for (const s of [1, -1]) {
      const grip = [s * 0.40, B0[1] + 0.108, B0[2] - 0.058];
      const palm = [grip[0], grip[1] + 0.04, grip[2] - 0.06], elbow = [s * 0.34, 1.06, -0.14];
      const H = { side: s, palm: toSteer(palm), dir: dirSteer([palm[0] - elbow[0], palm[1] - elbow[1], palm[2] - elbow[2]]), roll: 0,
                  curls: [[0.95, 1.30, 0.95], [1.00, 1.35, 0.95], [1.05, 1.35, 0.90], [1.05, 1.30, 0.90]], thumb: 0.9 };
      const p = Game.fparms.makeArm(H, bike.steer);                         // gloved hand wrapped around the grip
      p.setEnabled(false); arms.push(p);
    }
    return { legs, arms };
  }

  // ---------- mounting ----------
    function nearest(x, z, forBot=false) {                                                   // nearest bike that is free (not ridden, not reserved by a bot)
    let best = null, bd = 1e9;
    for (const b of list) {
      if (b === riding || b.botRider || b.remoteSlot || (forBot && b.starter)) continue;
      const d = Math.hypot(b.s.x - x, b.s.z - z); if (d < bd) { bd = d; best = b; }
    }
    return { bike: best, dist: bd };
  }

  
  function tryMount(x, z, assigned) {
    const n = assigned ? {bike:assigned,dist:0} : nearest(x, z);
    if (!n.bike || n.dist > 3.6) return false;
    riding = n.bike;
    Game.ui.bikeMode(true);
    riderParts.legs.forEach((m) => { m.parent = riding.root; m.setEnabled(true); });
    riderParts.arms.forEach((p) => { p.parent = riding.steer; p.setEnabled(true); });
    if (hud) hud.style.display = "block";
    audioStart();
    return true;
  }
  function dismount() {
    const b = riding;
    if (!b) return { x: 0, y: 0, z: 0, yaw: 0 };
    riding = null;
    Game.ui.bikeMode(false);
    riderParts.legs.forEach((m) => m.setEnabled(false)); riderParts.arms.forEach((p) => p.setEnabled(false));
    if (hud) hud.style.display = "none";
    b.s.v = 0; b.s.steer = 0; b.s.roll = 0.14;
    if (dust) dust.emitRate = 0;
    audioStop();
    const s = b.s, x = s.x - Math.cos(s.yaw) * 1.2, z = s.z + Math.sin(s.yaw) * 1.2;   // step off to the left of the bike
    visuals(b);
    return { x, y: Game.world.heightAt(x, z), z, yaw: s.yaw };
  }

  // ---------- engine sound (very simple, made with the browser's audio) ----------
  function audioStart() {
    try {
      if (audio.ctx) { audio.ctx.resume && audio.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ctx = new AC(), o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = "sawtooth"; o2.type = "square"; f.type = "lowpass"; f.frequency.value = 700; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(ctx.destination); o.start(); o2.start();
      audio.ctx = ctx; audio.o = o; audio.o2 = o2; audio.f = f; audio.g = g;
    } catch (e) { audio.ctx = null; }
  }
  function audioStop() { if (audio.ctx && audio.on !== false) { audio.g.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.1); audio.on = false; } }
  function audioUpdate(thr, speed) {
    if (!audio.ctx) return;
    const t = audio.ctx.currentTime, rpm = 55 + speed * 5.2 + thr * 38;
    audio.o.frequency.setTargetAtTime(rpm, t, 0.05); audio.o2.frequency.setTargetAtTime(rpm * 0.5, t, 0.05);
    audio.f.frequency.setTargetAtTime(500 + thr * 700 + speed * 30, t, 0.08);
    audio.on = true;
    audio.g.gain.setTargetAtTime(0.03 + 0.07 * thr + Math.min(0.03, speed * 0.002), t, 0.08);
  }

  // ---------- driving ----------
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function drive(dt, keys) { if (riding) driveBike(riding, dt, keys, true); }
  function botDrive(b, dt, keys) { driveBike(b, dt, keys, false); }
  function driveBike(b, dt, keys, isPlayer) {
    dt = Math.min(dt, 0.05);
    const s = b.s, W = Game.world;
    const u = isPlayer ? Game.ui.input : {};
    const hand = keys.Space || u.rear;
    const turbo = keys.ShiftLeft || keys.ShiftRight || u.boost;
    const brk = !hand && (keys.KeyS || keys.ArrowDown || u.brake || (!u.gas && !u.boost && u.moveY < -.36));
    const thr = hand || brk ? 0 : keys.KeyW || keys.ArrowUp || u.gas || u.boost ? 1 : u.moveY>.22 ? u.moveY : 0;
    const left = keys.KeyA || keys.ArrowLeft ? 1 : 0, right = keys.KeyD || keys.ArrowRight ? 1 : 0;
    const vmax = turbo ? 42 : 24;

    // speed
    let a = 0;
    if (thr) a += thr * (turbo ? 15 : 9.5) * Math.max(0, 1 - Math.max(0, s.v) / vmax);
    if (brk) a += s.v > 0.5 ? -18 : -5;                                    // brake, then reverse slowly
    if (hand) a -= Math.sign(s.v)*Math.min(10, Math.abs(s.v)/Math.max(.001,dt));
    a -= 0.0045 * s.v * Math.abs(s.v) + 0.25 * Math.sign(s.v);              // air drag and rolling resistance
    a -= GRAV * Math.sin(-s.pitch) * 0.45;                                   // uphill slows, downhill speeds up
    if (s.air) a = 0;
    s.v = clamp(s.v + a * dt, -4, vmax * 1.05);
    if (!thr && !brk && Math.abs(s.v) < 0.15) s.v = 0;

    // steering: tight at low speed, gentle at high speed; the bike leans into the turn
    const steerMax = Math.min(0.62, Math.atan(WB * 7 / Math.max(s.v * s.v, 1)));   // never turns harder than about 0.7 g of sideways grip
    s.steer += (clamp(right-left+(u.moveX||0),-1,1) * steerMax - s.steer) * Math.min(1, dt * 9);
    const yawRate = s.v / WB * Math.tan(s.steer) * (hand ? 1.35 : 1);
    s.yaw += yawRate * dt;
    s.roll += (clamp(-Math.atan2(s.v * yawRate, GRAV), -0.8, 0.8) - s.roll) * Math.min(1, dt * 6);

    // movement with collisions against buildings, rocks and vehicles
    let dx = Math.sin(s.yaw) * s.v * dt, dz = Math.cos(s.yaw) * s.v * dt;
    const lim = HALF - 30;
    if (Math.abs(s.x + dx) > lim) { dx = 0; s.v *= 0.6; }
    if (Math.abs(s.z + dz) > lim) { dz = 0; s.v *= 0.6; }
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    const step = Game.bikeTerrain.limit(s, fx, fz, dx, dz, WB);   // slide along steep cliffs instead of entering them
    dx = step.dx; dz = step.dz;
    if (step.blocked) s.v *= Math.max(0, 1 - 3 * dt);
    if (!isFinite(s.v)) s.v = 0;
    collider.position.set(s.x, s.y, s.z);
    const px = s.x, pz = s.z;
    collider.moveWithCollisions(new BABYLON.Vector3(dx, 0, dz));
    let nx = collider.position.x, nz = collider.position.z;
    const want = Math.hypot(dx, dz);
    if (!isFinite(nx) || !isFinite(nz) || Math.hypot(nx - px, nz - pz) > want + 1) { nx = px; nz = pz; s.v = 0; }   // collision glitch: stay where we were
    const moved = Math.hypot(nx - px, nz - pz);
    if (want > 1e-4 && moved < want * 0.55 && Math.abs(s.v) > 2.5) { s.v *= -0.12; s.susp = Math.min(0.14, s.susp + 0.08); }   // hit something
    s.x = nx; s.z = nz;

    // ground, slope and jumps
    const gr = Game.bikeTerrain.ground(s.x, s.z, fx, fz, WB), hF = gr.hF, hR = gr.hR, gnd = gr.y;
    if (s.air) {
      s.vy -= 16 * dt; s.y += s.vy * dt;
      if (s.y <= gnd) { s.susp = Math.min(0.14, -s.vy * 0.03); s.y = gnd; s.vy = 0; s.air = false; }           // landing squashes the suspension
    } else {
      const vg = (gnd - s.y) / Math.max(dt, 1e-3);
      if (vg < -5.5 && s.v > 5) { s.air = true; s.vy = vg * 0.7; } else s.y = gnd;                              // ground falls away fast: take off
    }
    const pitchT = s.air ? s.pitch + (s.vy < 0 ? 0.002 : -0.002) : -Math.atan2(hF - hR, WB);
    s.pitch += (pitchT - s.pitch) * Math.min(1, dt * (s.air ? 2 : 10));
    s.susp += (0 - s.susp) * Math.min(1, dt * 7);
    const bump = (U.noise(s.x * 0.9, s.z * 0.9) - 0.5) * 0.05 * Math.min(1, Math.abs(s.v) / 10);               // little bumps in the sand
    s.dive += (brk * 0.035 * Math.min(1, Math.abs(s.v) / 8) + bump - s.dive) * Math.min(1, dt * 8);
    s.spinF += s.v * dt / R_F; s.spinR += s.v * dt / R_R * (hand && s.v > 0.5 ? 0.15 : 1);
    visuals(b);

        // dust, sound, readout (only for the player's bike)
    if (isPlayer) {
      if (dust) {
        const rate = (!s.air && Math.abs(s.v) > 2) ? Math.min(260, Math.abs(s.v) * (hand ? 14 : 7)) : 0;
        dust.emitRate = rate;
        dustEmitter.position.set(s.x - fx * 0.75, s.y + 0.1, s.z - fz * 0.75);
        dust.direction1.set(-fx * s.v * 0.12 - 0.5, 0.9, -fz * s.v * 0.12 - 0.5); dust.direction2.set(-fx * s.v * 0.12 + 0.5, 1.7, -fz * s.v * 0.12 + 0.5);
      }
      audioUpdate(thr, Math.abs(s.v));
      if (hud) hud.textContent = Math.round(Math.abs(s.v) * 3.6) + " km/h" + (turbo ? "  TURBO" : "") + (Game.ui.touch ? (s.v<0?"  REV":"") : "     W gas  S brake  A/D steer  Space rear brake  Shift turbo  B get off");
    }
  }

  const eye = () => {
    const s = riding.s, r = (function (v) {
      let x = v[0], y = v[1], z = v[2], t;
      t = x * Math.cos(s.roll) - y * Math.sin(s.roll); y = x * Math.sin(s.roll) + y * Math.cos(s.roll); x = t;
      t = y * Math.cos(s.pitch) - z * Math.sin(s.pitch); z = y * Math.sin(s.pitch) + z * Math.cos(s.pitch); y = t;
      t = x * Math.cos(s.yaw) + z * Math.sin(s.yaw); z = -x * Math.sin(s.yaw) + z * Math.cos(s.yaw); x = t;
      return [x, y, z];
    })(EYE);
    return { x: s.x + r[0], y: s.y - s.susp * 0.3 + r[1], z: s.z + r[2], yaw: s.yaw, pitch: s.pitch, roll: s.roll };
  };

  // ---------- setup ----------
  function freeSpot(x0, z0, rand) {
    const W = Game.world;
    for (let t = 0; t < 60; t++) {
      const a = rand() * 6.283, r = 6 + rand() * 10, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      if (W.slopeAt(x, z) > 0.2) continue;
      if (Game.buildings.list.some((b) => Math.hypot(b.spec.x - x, b.spec.z - z) < Math.hypot(b.spec.w, b.spec.d) / 2 + 3)) continue;
      if (Game.rocks && Game.rocks.blocked && Game.rocks.blocked(x, z, 3)) continue;
      return [x, z];
    }
    return [x0 + 8, z0];
  }

  // Keep one slot near each spawn for human riders.
  function layout(rand) {
    const W = Game.world, sp = W.teamASpawn, out = [];
    if (C.bikes.debugBike) { const c0 = freeSpot(sp.x, sp.z, rand); out.push([c0[0], c0[1], Math.atan2(-sp.x, -sp.z)]); }
    for (const side of ["A", "B"]) {
      const pool = W.bikeSpots[side].slice();
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const base=W.teamBBase;
      out.push(side==="A"?[sp.x+6.2,sp.z+5.6,.78]:[base.x-6,base.z-12,Math.PI]);
      for (const p of pool.slice(1, C.bikes.perSide)) out.push([p.x, p.z, rand() * 6.283]);
    }
    return out;
  }
  function respawn(rand) {
    rand = rand || U.rng(Math.floor(Math.random() * 1e9));
    const spots = layout(rand);
    list.forEach((b, i) => { const q = spots[i % spots.length]; place(b, q[0], q[1], q[2]); });
  }

  function init(scene) {
    sceneRef = scene;
    mat = new BABYLON.StandardMaterial("bikeMat", scene);                                   // matte: plastic, rubber, cloth
    mat.diffuseColor = new BABYLON.Color3(1, 1, 1); mat.specularColor = new BABYLON.Color3(0.12, 0.12, 0.12); mat.specularPower = 20;
    matShiny = new BABYLON.StandardMaterial("bikeShiny", scene);                            // glossy: metal
    matShiny.diffuseColor = new BABYLON.Color3(1, 1, 1); matShiny.specularColor = new BABYLON.Color3(0.65, 0.65, 0.65); matShiny.specularPower = 70;
    matDecal = new BABYLON.StandardMaterial("bikeDecal", scene);
    matDecal.diffuseTexture = decalTexture(scene); matDecal.diffuseTexture.hasAlpha = true; matDecal.useAlphaFromDiffuseTexture = true;
    matDecal.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05); matDecal.backFaceCulling = false; matDecal.zOffset = -2;
    collider = BABYLON.MeshBuilder.CreateBox("bikeCollider", { size: 0.2 }, scene);
    collider.isVisible = false; collider.isPickable = false; collider.checkCollisions = false;
    collider.ellipsoid = new BABYLON.Vector3(0.6, 0.6, 0.6); collider.ellipsoidOffset = new BABYLON.Vector3(0, 0.75, 0);

    const rand = U.rng(C.seed + 313);
    for (const q of layout(rand)) { const b = buildBike(scene); place(b, q[0], q[1], q[2]); b.starter=(list.length-Number(C.bikes.debugBike))%C.bikes.perSide===0; list.push(b); }
    riderParts = makeRider(scene, list[0]);

    hud = document.createElement("div");
    hud.style.cssText = "position:fixed;bottom:44px;left:50%;transform:translateX(-50%);color:#fff;background:rgba(0,0,0,.6);padding:6px 14px;border-radius:6px;font:14px monospace;display:none;pointer-events:none";
    document.body.appendChild(hud);

    try {                                                                                                  // dust thrown up by the rear wheel
      const tex = new BABYLON.DynamicTexture("dustTex", { width: 64, height: 64 }, scene, true), c = tex.getContext(), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); tex.update();
      dustEmitter = BABYLON.MeshBuilder.CreateBox("dustEmitter", { size: 0.1 }, scene); dustEmitter.isVisible = false; dustEmitter.isPickable = false;
      dust = new BABYLON.ParticleSystem("bikeDust", 700, scene);
      dust.particleTexture = tex; dust.emitter = dustEmitter;
      dust.minEmitBox = new BABYLON.Vector3(-0.15, 0, -0.1); dust.maxEmitBox = new BABYLON.Vector3(0.15, 0, 0.1);
      dust.color1 = new BABYLON.Color4(0.86, 0.74, 0.56, 0.55); dust.color2 = new BABYLON.Color4(0.78, 0.66, 0.48, 0.40); dust.colorDead = new BABYLON.Color4(0.8, 0.7, 0.55, 0);
      dust.minSize = 0.25; dust.maxSize = 0.8; dust.minLifeTime = 0.5; dust.maxLifeTime = 1.4;
      dust.minEmitPower = 0.6; dust.maxEmitPower = 2.4; dust.gravity = new BABYLON.Vector3(0, -1.2, 0); dust.emitRate = 0;
      dust.direction1 = new BABYLON.Vector3(-0.5, 0.9, -0.5); dust.direction2 = new BABYLON.Vector3(0.5, 1.7, 0.5);
      dust.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD; dust.start();
    } catch (e) { dust = null; }
    console.log("[Last Advantage] bikes: " + list.length + " dirt bikes (" + C.bikes.perSide + " per side" + (C.bikes.debugBike ? " + 1 test bike at the camp" : "") + "); press B next to one to ride");
  }

  function update(dt) { if (!riding) audioStop(); }
    function release(b) { b.botRider = null; b.s.v = 0; b.s.steer = 0; b.s.roll = 0.14; visuals(b); }   // a bot got off
  // Replicate only the pose. Physics stays local to the rider.
  const fields=["x","y","z","yaw","pitch","roll","steer","spinF","spinR"];
  const pose=b=>fields.map(k=>Math.round(b.s[k]*1000)/1000);
  function sync(b,values) {
    if(!Array.isArray(values)||values.length!==fields.length||!values.every(Number.isFinite))return;
    if(Math.max(Math.abs(values[0]),Math.abs(values[2]))>750||Math.abs(values[1])>500)return;
    fields.forEach((k,i)=>b.s[k]=values[i]);
    visuals(b);
  }
  return { pose, sync, init, update, drive, botDrive, release, eye, tryMount, dismount, respawn, list, nearest, spawn: (scene, x, z, yaw) => { const b = buildBike(scene); place(b, x, z, yaw); list.push(b); return b; },
    get riding() { return riding; }, speed: () => (riding ? riding.s.v : 0) };
})();
