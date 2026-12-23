/* buildings.js — builds buildings from CODE (no 3D model files).
   TYPES (numbers are used by config.js places, settlements.js and zone-teamA.js):
     1 Adobe house (1-2 floors, shutters, chimney)   2 Barracks (2 floors)   3 Watchtower (3 floors)   4 Warehouse (tall hall, tin gable roof)
     5 Bunker (low concrete)   6 Apartment block (3 floors, rooftop units)   7 Workshop (tin gable roof)   8 Store (big shop windows)
   Game.buildings.plan(typeId, rand)  -> rolls a random size / floor count / ruin level for that type
   Game.buildings.make(scene, spec)   -> builds it on the ground. spec: { x, z, w, d, floors, floorH, style, ruin, yaw, ...}
   WHY IT LOOKS LESS LIKE A CARTOON (all done in vertex colours and real geometry):
     - bump-mapped plaster with cracks and exposed brick, planar-mapped so the texture runs continuously over the walls
     - weathering on every vertex: big soft mottling, dirt at the base, rain stains under every ledge, dust on flat surfaces
     - every building gets its own faded paint colour on frames, shutters, doors and porch
     - window frames and sills, dark glass (some panes missing), iron bars, drain pipes, a horizontal pipe, chimneys
     - doors left ajar, porch roofs, tin gable roofs, rooftop tanks / antennas / AC units, ledges and a cornice
     - ruins: jagged tops, sticking-out rebar, piles of rubble around the walls, whole top floors gone (nothing floats)
   OPTIMIZED: geometry goes straight into vertex arrays and ends up in only 3 meshes per building (walls, slabs, props).
   Game.buildings.kit lets props.js build vehicles and petrol stations with the same tools. */
Game.buildings = (function () {
  const U = Game.utils;
  const TILE = 3;          // one texture tile = 3 m
  const SINK = 0.6;        // walls start 0.6 m under the ground so they never float
  const th = 0.4;          // wall thickness
  const GL = 0.1;          // height of the ground floor surface
  const STAIR_L = 4.6, STEPS = 16, STRIP = 1.3;
  const cache = {}, list = [];
  const DUST = [0.74, 0.61, 0.45], RUST = [0.42, 0.20, 0.10], MUD = [0.52, 0.40, 0.28];
  const COL = { wood: [0.44, 0.33, 0.20], metal: [0.27, 0.30, 0.30], tin: [0.46, 0.31, 0.23], glass: [0.05, 0.07, 0.09], sand: [0.82, 0.68, 0.50], rubble: [0.70, 0.62, 0.50] };
  COL.cloth = [0.64, 0.55, 0.42];   // curtains: dusty linen
  COL.sheet = [0.66, 0.64, 0.60]; COL.rustp = [0.34, 0.17, 0.10];   // roof patches: bright galvanised sheet and dark rust
  const ACCENTS = [[0.36, 0.52, 0.52], [0.30, 0.40, 0.52], [0.52, 0.27, 0.22], [0.42, 0.44, 0.30], [0.62, 0.52, 0.30], [0.50, 0.50, 0.46]];   // faded paint

  function rgb(c) { return "rgb(" + Math.round(Math.min(1, c[0]) * 255) + "," + Math.round(Math.min(1, c[1]) * 255) + "," + Math.round(Math.min(1, c[2]) * 255) + ")"; }

  // paints a wall texture (colour) and a matching bump (normal) map. Everything is drawn twice so cracks and bricks line up.
  function makeTextures(scene, name, base, brick, seed) {
    const rand = U.rng(seed), S = 512, HS = 256;
    const tex = new BABYLON.DynamicTexture(name, { width: S, height: S }, scene, true), c = tex.getContext();
    const htex = new BABYLON.DynamicTexture(name + "H", { width: HS, height: HS }, scene, false), hc = htex.getContext();
    hc.scale(HS / S, HS / S);
    c.fillStyle = rgb(base); c.fillRect(0, 0, S, S);
    hc.fillStyle = "rgb(128,128,128)"; hc.fillRect(0, 0, S, S);
    for (let i = 0; i < 7000; i++) {                                   // grain
      const st = rand() > 0.5 ? "rgba(255,255,255," + (rand() * 0.12) + ")" : "rgba(0,0,0," + (rand() * 0.14) + ")";
      const x = rand() * S, y = rand() * S, sz = 1 + rand() * 2;
      c.fillStyle = st; c.fillRect(x, y, sz, sz); hc.fillStyle = st; hc.fillRect(x, y, sz, sz);
    }
    for (let i = 0; i < 16; i++) {                                     // stains (colour only)
      const x = rand() * S, y = rand() * S, r = 40 + rand() * 90;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(70,50,30,0.28)"); g.addColorStop(1, "rgba(70,50,30,0)");
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let p = 0; p < 5; p++) {                                      // exposed brick where the plaster fell off
      const px = rand() * (S - 150), py = rand() * (S - 120), pw = 70 + rand() * 80, ph = 50 + rand() * 60;
      c.fillStyle = "rgb(170,160,145)"; c.fillRect(px, py, pw, ph);    // mortar
      hc.fillStyle = "rgb(60,60,60)"; hc.fillRect(px, py, pw, ph);
      for (let row = 0; row * 14 < ph; row++) {
        for (let bx = -16 + (row % 2) * 16; bx < pw; bx += 32) {
          const x0 = Math.max(0, bx), x1 = Math.min(pw, bx + 31);
          if (x1 <= x0) continue;
          const j = 0.85 + rand() * 0.3;
          c.fillStyle = rgb([brick[0] * j, brick[1] * j, brick[2] * j]); c.fillRect(px + x0, py + row * 14, x1 - x0, 13);
          hc.fillStyle = "rgb(200,200,200)"; hc.fillRect(px + x0, py + row * 14, x1 - x0, 13);
        }
      }
    }
    c.lineWidth = 1.5; hc.lineWidth = 2.5;
    for (let k = 0; k < 7; k++) {                                      // cracks
      let x = rand() * S, y = rand() * S;
      c.strokeStyle = "rgba(40,30,20,0.55)"; hc.strokeStyle = "rgba(0,0,0,0.9)";
      c.beginPath(); c.moveTo(x, y); hc.beginPath(); hc.moveTo(x, y);
      for (let s = 0; s < 14; s++) { x += (rand() - 0.5) * 26; y += 6 + rand() * 14; c.lineTo(x, y); hc.lineTo(x, y); }
      c.stroke(); hc.stroke();
    }
    tex.update(); htex.update();
    // height map -> normal map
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
    return { diffuse: tex, bump: ntex };
  }

  function materials(scene) {
    if (cache.ok) return cache;
    const tmat = (name, t) => {
      const m = new BABYLON.StandardMaterial(name, scene);
      m.diffuseTexture = t.diffuse; m.bumpTexture = t.bump; m.bumpTexture.level = 1.2;
      m.specularColor = new BABYLON.Color3(0, 0, 0); return m;
    };
    const cmat = (name, r, g, b) => {
      const m = new BABYLON.StandardMaterial(name, scene);
      m.diffuseColor = new BABYLON.Color3(r, g, b); m.specularColor = new BABYLON.Color3(0, 0, 0); return m;
    };
    cache.adobe = tmat("adobeMat", makeTextures(scene, "adobeTex", [0.80, 0.68, 0.50], [0.55, 0.30, 0.22], 1));
    cache.concrete = tmat("concreteMat", makeTextures(scene, "concreteTex", [0.58, 0.58, 0.55], [0.50, 0.32, 0.26], 2));
    cache.roof = tmat("roofMat", makeTextures(scene, "roofTex", [0.42, 0.42, 0.42], [0.40, 0.30, 0.25], 3));
    cache.props = cmat("propsMat", 1, 1, 1);        // one white material: every colour comes from the vertex colours (wood, metal, tin, glass, paint...)
    cache.props.specularColor = new BABYLON.Color3(0.10, 0.10, 0.10); cache.props.specularPower = 24;
    cache.ok = true;
    return cache;
  }

  // ---------- geometry written straight into arrays ----------
  const BOX_N = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const newGroup = (mat) => ({ mat, pos: [], nor: [], uv: [], col: [], idx: [] });

  // one vertex. b = position and n = normal in OBJECT space (before the object's turn). flat = plain colour. rgb = paint colour.
  function vtx(g, c, b, n, k, flat, rgb) {
    let bx = b[0], by = b[1], bz = b[2], nx = n[0], ny = n[1], nz = n[2], t;
    if (c.tx || c.tz) {                                         // whole-object tilt (vehicles resting on a slope)
      t = by * c.ctx - bz * c.stx; bz = by * c.stx + bz * c.ctx; by = t;
      t = ny * c.ctx - nz * c.stx; nz = ny * c.stx + nz * c.ctx; ny = t;
      t = bx * c.ctz - by * c.stz; by = bx * c.stz + by * c.ctz; bx = t;
      t = nx * c.ctz - ny * c.stz; ny = nx * c.stz + ny * c.ctz; nx = t;
    }
    const wx = c.x + bx * c.cs + bz * c.sn, wy = c.gy + by, wz = c.z - bx * c.sn + bz * c.cs;
    g.pos.push(wx, wy, wz);
    g.nor.push(nx * c.cs + nz * c.sn, ny, -nx * c.sn + nz * c.cs);
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);               // planar texture mapping: continuous over all pieces
    if (ay >= ax && ay >= az) g.uv.push(bx / TILE + c.uo, bz / TILE + c.vo);
    else if (ax >= az) g.uv.push(bz / TILE + c.uo, by / TILE + c.vo);
    else g.uv.push(bx / TILE + c.uo, by / TILE + c.vo);
    const r = rgb ? rgb[0] : 1, gg = rgb ? rgb[1] : 1, bb = rgb ? rgb[2] : 1;
    if (flat) { g.col.push(r * k, gg * k, bb * k, 1); return; }
    const h = U.smoothstep(0, c.dirtH || 2.6, by + (c.dirtY0 || 0));                   // dirt height (the bike uses a much smaller value)
    let m = k * (0.92 + 0.16 * U.noise3(wx * 0.3, wy * 0.3, wz * 0.3));         // big soft mottling: no two patches of wall look the same
    if (c.FH && by > 0.3) { const d = c.FH - (((by % c.FH) + c.FH) % c.FH); if (d < 0.7) m *= 1 - 0.16 * (1 - d / 0.7); }   // rain stains under each ledge
    let col = [r * (0.55 + 0.45 * h) * m, gg * (0.48 + 0.52 * h) * m, bb * (0.40 + 0.60 * h) * m];     // dirt at the base
    if (ny > 0.7) col = U.mixColor(col, DUST, 0.30);                                                    // dust settles on flat tops
    if (c.rust) col = U.mixColor(col, RUST, c.rust * U.smoothstep(0.45, 0.78, U.noise3(wx * 0.7, wy * 1.4, wz * 0.7)));   // rust streaks
    if (c.mud) col = U.mixColor(col, MUD, c.mud * U.smoothstep(0.52, 0.74, U.noise3(wx * 5, wy * 5, wz * 5)) * (1 - 0.7 * h));   // splashes of dried mud, more toward the bottom
    if (c.inn) {                                                                                       // INDOORS IS DARKER: ceilings, floors and walls seen from inside
      const I = c.inn;
      if (Math.abs(bx) < I.hw - 0.05 && Math.abs(bz) < I.hd - 0.05 && by < I.h) {
        const f = ny < -0.7 ? 0.45 : ny > 0.7 ? 0.72 : (bx * nx + bz * nz < 0 ? 0.6 : 1);
        col = [col[0] * f, col[1] * f, col[2] * f];
      }
    }
    g.col.push(col[0], col[1], col[2], 1);
  }

  // rotation of a piece: tilt about x, then z, then a turn about y
  function makeRot(p) {
    const rx = p.rx || 0, rz = p.rz || 0, ry = p.ry || 0;
    if (!rx && !rz && !ry) return (v) => v;
    const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), cy = Math.cos(ry), sy = Math.sin(ry);
    return (v) => {
      let x = v[0], y = v[1], z = v[2], t;
      if (rx) { t = y * cx - z * sx; z = y * sx + z * cx; y = t; }
      if (rz) { t = x * cz - y * sz; y = x * sz + y * cz; x = t; }
      if (ry) { t = x * cy + z * sy; z = -x * sy + z * cy; x = t; }
      return [x, y, z];
    };
  }

  // triangle with the winding fixed so it faces the way its normal points
  function tri(g, a, b, c) {
    const P = g.pos, N = g.nor;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const dot = (uy * vz - uz * vy) * N[a * 3] + (uz * vx - ux * vz) * N[a * 3 + 1] + (ux * vy - uy * vx) * N[a * 3 + 2];
    if (dot > 0) g.idx.push(a, c, b); else g.idx.push(a, b, c);
  }

  function addBox(g, c, p) {
    const hw = p.w / 2, hh = p.h / 2, hd = p.d / 2, k = 0.9 + c.rand() * 0.16, rot = makeRot(p);
    const hidden = !p.keepBottom && (p.y - hh) < 0.02 && !p.rx && !p.rz;        // bottom face at or under the ground: never seen
    for (let f = 0; f < 6; f++) {
      if (f === 5 && hidden) continue;
      const n = BOX_N[f], s1 = [n[1], n[2], n[0]], s2 = cross(n, s1), rn = rot(n);
      const lv = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map((q) => [(n[0] + q[0] * s1[0] + q[1] * s2[0]) * hw, (n[1] + q[0] * s1[1] + q[1] * s2[1]) * hh, (n[2] + q[0] * s1[2] + q[1] * s2[2]) * hd]);
      const faceW = f < 2 ? p.w : p.d;
      const rows = (p.sub && f < 4 && p.h > 1.8 && faceW > 0.5 && !p.rx && !p.rz) ? Math.min(3, Math.ceil(p.h / 2.2)) : 1;   // tall walls get rows so dirt and stains can vary with height
      const base = g.pos.length / 3;
      if (rows === 1) {
        for (const v of lv) { const r = rot(v); vtx(g, c, [p.x + r[0], p.y + r[1], p.z + r[2]], rn, k, false, p.color); }
        g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      } else {
        const pairs = [];                                                       // vertical edges: each bottom corner with the top corner above it
        for (let i = 0; i < 4; i++) if (lv[i][1] < 0) for (let j = 0; j < 4; j++)
          if (lv[j][1] > 0 && Math.abs(lv[j][0] - lv[i][0]) < 1e-9 && Math.abs(lv[j][2] - lv[i][2]) < 1e-9) pairs.push([i, j]);
        for (let r = 0; r <= rows; r++) for (const pr of pairs) {
          const A = lv[pr[0]], B = lv[pr[1]], t = r / rows, rr = rot([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
          vtx(g, c, [p.x + rr[0], p.y + rr[1], p.z + rr[2]], rn, k, false, p.color);
        }
        for (let r = 0; r < rows; r++) { const a = base + r * 2; tri(g, a, a + 1, a + 3); tri(g, a, a + 3, a + 2); }
      }
    }
  }

  function addCyl(g, c, p) {                                                    // cylinder: w = diameter, h = length along its own y axis (use rx/rz to lay it down)
    const T = p.seg || 12, r = p.w / 2, hh = p.h / 2, k = 0.9 + c.rand() * 0.16, rot = makeRot(p), base = g.pos.length / 3;
    const V = (lx, ly, lz, n) => { const rr = rot([lx, ly, lz]); vtx(g, c, [p.x + rr[0], p.y + rr[1], p.z + rr[2]], rot(n), k, false, p.color); };
    for (let i = 0; i <= T; i++) { const a = i / T * 6.2832, cx = Math.cos(a), cz = Math.sin(a); V(cx * r, -hh, cz * r, [cx, 0, cz]); V(cx * r, hh, cz * r, [cx, 0, cz]); }
    for (let i = 0; i < T; i++) { const a = base + i * 2; tri(g, a, a + 1, a + 3); tri(g, a, a + 3, a + 2); }
    if (p.caps !== false) for (const s of [1, -1]) {
      const cap = g.pos.length / 3;
      V(0, s * hh, 0, [0, s, 0]);
      for (let i = 0; i <= T; i++) { const a = i / T * 6.2832; V(Math.cos(a) * r, s * hh, Math.sin(a) * r, [0, s, 0]); }
      for (let i = 0; i < T; i++) tri(g, cap, cap + 1 + i, cap + 2 + i);
    }
  }

  function addMound(g, c, p) {                                                  // upper half of an ellipsoid (sand piled against a wall); w, h, d = radii
    const R = 4, L = 10, base = g.pos.length / 3;
    for (let i = 0; i <= R; i++) {
      const ph = i / R * 1.5708, sy = Math.cos(ph), sr = Math.sin(ph);
      for (let j = 0; j <= L; j++) {
        const a = j / L * 6.2832, cx = Math.cos(a) * sr, cz = Math.sin(a) * sr;
        const nx = cx / p.w, ny = sy / p.h, nz = cz / p.d, l = Math.hypot(nx, ny, nz) || 1;
        vtx(g, c, [p.x + cx * p.w, p.y + sy * p.h, p.z + cz * p.d], [nx / l, ny / l, nz / l], 1.0, true, p.color || COL.sand);
      }
    }
    for (let i = 0; i < R; i++) for (let j = 0; j < L; j++) { const a = base + i * (L + 1) + j, b = a + L + 1; tri(g, a, b, a + 1); tri(g, a + 1, b, b + 1); }
  }

  // context for one object: where it stands, which way it faces, optional tilt / rust / floor height (for ledge stains)
  function makeCtx(x, z, yaw, seed, o) {
    o = o || {};
    const r = U.rng(seed || 1), tx = o.tx || 0, tz = o.tz || 0;
    return { x, z, gy: o.gy !== undefined ? o.gy : Game.world.heightAt(x, z), cs: Math.cos(yaw), sn: Math.sin(yaw), rand: U.rng((seed || 1) + 5),
             uo: r() * 3, vo: r() * 3, FH: o.FH || 0, rust: o.rust || 0, mud: o.mud || 0, inn: o.inn, dirtH: o.dirtH, dirtY0: o.dirtY0, tx, tz, ctx: Math.cos(tx), stx: Math.sin(tx), ctz: Math.cos(tz), stz: Math.sin(tz) };
  }

  // turns groups of arrays into meshes (one per material)
  function commit(scene, groups, o) {
    o = o || {};
    const meshes = [];
    for (const key in groups) {
      const g = groups[key];
      if (!g.pos.length) continue;
      const vd = new BABYLON.VertexData();
      vd.positions = g.pos; vd.normals = g.nor; vd.uvs = g.uv; vd.colors = g.col; vd.indices = g.idx;
      const mesh = new BABYLON.Mesh((o.name || "b") + "_" + key, scene);
      vd.applyToMesh(mesh);
      mesh.material = g.mat;
      // Rendering-only cutoffs. Keep the original collision and ray geometry.
      if(Game.device.tier!=="high") {
        const detail=key==="props" && o.name==="b";
        const range=detail?340:740;
        mesh.addLODLevel(range*(Game.device.tier==="medium"?1.22:1),null);
      }
      if (g.parts) mesh.sections = g.parts;
      mesh.checkCollisions = o.collide !== false && key !== "slab";            // walls, furniture, vehicles block you; floors and roofs are walked ON (player.js ray test)
      mesh.metadata = { castShadow: o.shadow !== false, destructible: !!o.destructible, walkable: key === "slab" };
      if (o.freeze !== false) mesh.freezeWorldMatrix();                       // static things are frozen (cheaper); moving parts pass freeze: false
      meshes.push(mesh);
    }
    return meshes;
  }

  // ---------- building types ----------
  const TYPES = {
    1: { name: "Adobe house", w: [10, 14], d: [8, 9.5], floors: [1, 2], style: "adobe", ruin: [0, 0.35], shutters: true, chimney: true },
    2: { name: "Barracks", w: [24, 32], d: [10.5, 12], floors: [2, 2], style: "concrete", ruin: [0.1, 0.5], windowEvery: 3.4 },
    3: { name: "Watchtower", w: [5.2, 6.2], d: [5.2, 6.2], floors: [3, 3], style: "concrete", ruin: [0, 0.3],
         doorW: 1.1, windowW: 0.8, windowEvery: 3, parapet: 1.0, noStairs: true, noAwning: true },
    4: { name: "Warehouse", w: [14, 20], d: [10, 13], floors: [1, 1], floorH: 5.5, style: "adobe", ruin: [0.15, 0.55],
         doorW: 4, doorTop: 4.2, windowBottom: 3.2, windowTop: 4.4, windowEvery: 6, noAwning: true, gable: true },
    5: { name: "Bunker", w: [10, 14], d: [8, 10], floors: [1, 1], floorH: 2.7, style: "concrete", ruin: [0, 0.3],
         doorW: 1.3, doorTop: 2.1, windowW: 1.0, windowBottom: 1.4, windowTop: 1.9, windowEvery: 3.5, parapet: 0.6, noAwning: true },
    6: { name: "Apartment block", w: [17, 22], d: [10.5, 12.5], floors: [3, 3], style: "concrete", ruin: [0.05, 0.4], windowEvery: 3.6, ac: true },
    7: { name: "Workshop", w: [9, 13], d: [7, 9], floors: [1, 1], floorH: 3.4, style: "concrete", ruin: [0.05, 0.5],
         doorW: 3.0, doorTop: 2.9, windowEvery: 5, noAwning: true, gable: true },
    8: { name: "Store", w: [10, 13], d: [7, 9], floors: [1, 1], floorH: 3.6, style: "concrete", ruin: [0, 0.45],
         doorW: 2.0, doorTop: 2.6, windowW: 2.4, windowBottom: 0.9, windowTop: 2.5, windowEvery: 3.8 }
  };

  function plan(typeId, rand) {
    const t = TYPES[typeId], r = (a) => a[0] + (a[1] - a[0]) * rand();
    const floors = t.floors[0] + Math.floor(rand() * (t.floors[1] - t.floors[0] + 1)), fh = t.floorH || 3.2;
    let d = r(t.d);
    if (floors > 1 && !t.noStairs && d < 10.5) d = 10.5 + rand() * 1.5;    // room for a staircase
    return { type: typeId, name: t.name, floors, floorH: fh, w: r(t.w), d, h: floors * fh, ruin: r(t.ruin), style: t.style,
             doorW: t.doorW, doorTop: t.doorTop, windowW: t.windowW, windowBottom: t.windowBottom, windowTop: t.windowTop,
             windowEvery: t.windowEvery, parapet: t.parapet, noStairs: t.noStairs, noAwning: t.noAwning,
             gable: t.gable, shutters: t.shutters, ac: t.ac, chimney: t.chimney };
  }

  function make(scene, spec) {
    const M = materials(scene);
    const rand = U.rng(spec.seed || Math.abs(Math.floor(spec.x * 7 + spec.z * 13)) + 1);
    const n = spec.floors || 1, FH = spec.floorH || spec.h || 3.2, H = n * FH;
    const W = spec.w, D = spec.d, ruin = Math.min(1, spec.ruin || 0);
    const hasRoof = ruin <= 0.4, wallRuin = hasRoof ? 0 : ruin;      // roofed buildings keep their walls up
    // a ruined building loses its TOP floors completely, so no floor, stair or block can float in the air
    const sf = hasRoof ? n : Math.max(1, Math.min(n, Math.ceil(n * (1 - ruin))));
    const wallMat = spec.style === "concrete" ? M.concrete : M.adobe;
    const accent = spec.accent || ACCENTS[Math.floor(rand() * ACCENTS.length)];
    const yaw = spec.yaw || 0;
    const pieces = [];
    // a piece: key picks the material/colour; centre (lx, ly, lz) in building space; kind "cyl" = cylinder; rx/rz = tilt, ry = extra turn
    const add = (key, w, h, d, lx, ly, lz, kind, rz, ry, rx) => { const p = { key, w, h, d, x: lx, y: ly, z: lz, kind, rz, ry, rx, sub: key === "walls" }; pieces.push(p); return p; };

    // ---- openings: columns of holes along each wall ----
    const lens = { front: W, back: W, left: D - th, right: D - th };
    const cols = { front: [], back: [], left: [], right: [] };
    const addCol = (side, c) => {
      const len = lens[side];
      if (c.at - c.w / 2 < 0.2 || c.at + c.w / 2 > len - 0.2) return null;
      if (cols[side].some((p) => Math.abs(p.at - c.at) < (p.w + c.w) / 2 + 0.4)) return null;
      cols[side].push(c); return c;
    };
    const ww = spec.windowW || 1.1, wb = spec.windowBottom || 1.1, wt = spec.windowTop || 2.2, we = spec.windowEvery || 4.5;
    const windowsOn = wt < FH - 0.3;
    const addHoles = (c, from) => { if (windowsOn) for (let k = from; k < n; k++) c.holes.push({ bottom: k * FH + wb, top: k * FH + wt, frame: "window" }); };
    const doorTop = spec.doorTop || 2.3;
    const door = addCol("front", { at: W / 2 + (rand() - 0.5) * W * 0.25, w: spec.doorW || 1.5, holes: [{ bottom: 0, top: doorTop, frame: "door" }] });
    if (door) addHoles(door, 1);
    if (ruin > 0.3) {                                                // one big breach on a random wall and floor
      const side = ["front", "back", "left", "right"][Math.floor(rand() * 4)], k = Math.floor(rand() * n);
      addCol(side, { at: 1.5 + rand() * (lens[side] - 3), w: 3, holes: [{ bottom: k * FH, top: k * FH + 2.8 }] });
    }
    for (const side of ["front", "back", "left", "right"]) {
      const count = Math.floor(lens[side] / we);
      for (let i = 0; i < count; i++) {
        const c = addCol(side, { at: (i + 0.5) * lens[side] / count, w: ww, holes: [] });
        if (c) addHoles(c, 0);
      }
    }

    // ---- one wall: piers between columns, wall above/below/between holes, frames, panes, ledges ----
    const openings = [];                                              // windows and doors that are open to the inside (used for the sunbeams)
    function wall(cx, cz, len, alongX, columns, inner, side) {
      const nCh = wallRuin > 0 ? Math.max(1, Math.round(len / 1.5)) : 1, lim = [];
      for (let i = 0; i < nCh; i++) lim.push(wallRuin > 0 ? (sf - 1) * FH + 0.4 + (FH - 0.4) * (1 - ruin * rand() * 0.9) : H);
      const place = (along, hh, thick, alongLen, y, key) => {
        const p = add(key || "walls", alongX ? alongLen : thick, hh, alongX ? thick : alongLen, cx + (alongX ? along : 0), y, cz + (alongX ? 0 : along));
        if (inner) p.sub = false;                                       // inner walls do not need the extra rows
      };
      const put = (a, b, y0, y1) => {                                 // wall section, cut to the ruin height of each 1.5 m chunk
        if (b - a < 0.05) return;
        const c0 = Math.floor(a / len * nCh), c1 = Math.min(nCh - 1, Math.floor((b - 1e-6) / len * nCh));
        for (let ci = c0; ci <= c1; ci++) {
          const sa = Math.max(a, ci * len / nCh), sb = Math.min(b, (ci + 1) * len / nCh), top = Math.min(y1, lim[ci]);
          if (sb - sa < 0.05 || top - y0 < 0.05) continue;
          const bottom = y0 === 0 ? -SINK : y0, h = top - bottom, mid = (sa + sb) / 2 - len / 2;
          place(mid, h, th, sb - sa, bottom + h / 2);
          if (wallRuin > 0 && top < y1 - 0.05 && rand() < 0.22)                                         // rebar sticking out of a broken top
            add("metal", 0.03, 0.9, 0.03, cx + (alongX ? mid : 0), top + 0.35, cz + (alongX ? 0 : mid), "cyl", (rand() - 0.5) * 0.5);
        }
      };
      const frame = (hole, a, b) => {
        if (!hole.frame || wallRuin > 0) return;
        const w = b - a, mid = (a + b) / 2 - len / 2, t = th + 0.18, hh = hole.top - hole.bottom;
        place(mid, 0.16, t, w + 0.34, hole.top + 0.08, "trim");                                   // painted header
        place(mid - w / 2 - 0.06, hh, t, 0.12, hole.bottom + hh / 2, "trim");                     // jambs
        place(mid + w / 2 + 0.06, hh, t, 0.12, hole.bottom + hh / 2, "trim");
        let paned = false;
        if (hole.frame === "window") {
          place(mid, 0.1, th + 0.24, w + 0.34, hole.bottom - 0.02, "trim");                       // sill
          if (!inner && rand() < 0.6) { place(mid, hh - 0.04, 0.03, w - 0.02, hole.bottom + hh / 2, "glass"); paned = true; }   // dark glass (some windows are left open)
          else if (!inner && hole.bottom < FH && w < 1.6 && rand() < 0.3)
            for (const q of [-1, 0, 1]) place(mid + q * w / 3.2, hh, 0.04, 0.03, hole.bottom + hh / 2, "metal");   // iron bars
            if (hole.frame === "window") {
          place(mid, 0.1, th + 0.24, w + 0.34, hole.bottom - 0.02, "trim");                       // sill
          if (!inner && rand() < 0.6) { place(mid, hh - 0.04, 0.03, w - 0.02, hole.bottom + hh / 2, "glass"); paned = true; }   // dark glass (some windows are left open)
          else if (!inner && hole.bottom < FH && w < 1.6 && rand() < 0.3)
            for (const q of [-1, 0, 1]) place(mid + q * w / 3.2, hh, 0.04, 0.03, hole.bottom + hh / 2, "metal");   // iron bars
          if (!inner && side && w > 0.7) {                                                            // window details: cross bars and curtains
            if (paned) {
              place(mid, hh, 0.05, 0.05, hole.bottom + hh / 2, "trim");                               // upright bar
              place(mid, 0.05, 0.05, w - 0.02, hole.bottom + hh * 0.58, "trim");                      // cross bar
            }
            if (rand() < 0.4) {                                                                       // curtains pulled to both sides
              const ix = side === "left" ? 1 : side === "right" ? -1 : 0, iz = side === "front" ? -1 : side === "back" ? 1 : 0;
              const cw = w * 0.22, cy = hole.top - hh * 0.46;
              for (const sgn of [-1, 1]) {
                const o = sgn * (w / 2 - cw / 2 - 0.04);
                if (alongX) add("cloth", cw, hh * 0.88, 0.04, cx + mid + o, cy, cz + iz * 0.16);
                else add("cloth", 0.04, hh * 0.88, cw, cx + ix * 0.16, cy, cz + mid + o);
              }
            }
          }
        }
        }
        if (!inner && side) openings.push({ side, along: mid, bottom: hole.bottom, top: hole.top, w, open: !paned });
      };
      let cursor = 0;
      for (const c of columns.slice().sort((p, q) => p.at - q.at)) {
        const a = c.at - c.w / 2, b = c.at + c.w / 2;
        put(cursor, a, 0, H);
        let y = 0;
        for (const h of c.holes.slice().sort((p, q) => p.bottom - q.bottom)) { put(a, b, y, h.bottom); y = h.top; frame(h, a, b); }
        if (!(wallRuin > 0 && rand() < wallRuin * 0.4)) put(a, b, y, H);
        cursor = b;
      }
      put(cursor, len, 0, H);
      if (hasRoof && !inner) for (let k = 1; k <= n; k++) {            // ledge at every floor, bigger cornice at the top
        const top = k === n;
        place(0, top ? 0.3 : 0.22, th + (top ? 0.3 : 0.16), len + (alongX ? (top ? 0.3 : 0.16) : 0), k * FH - 0.05);
      }
    }
    wall(0, D / 2, W, true, cols.front, false, "front");
    wall(0, -D / 2, W, true, cols.back, false, "back");
    wall(-W / 2, 0, D - th, false, cols.left, false, "left");
    wall(W / 2, 0, D - th, false, cols.right, false, "right");
    if (hasRoof) for (const sx of [-1, 1]) for (const sz of [-1, 1])    // corner pilasters
      add("walls", 0.6, H + SINK, 0.6, sx * (W / 2 + 0.05), (H - SINK) / 2, sz * (D / 2 + 0.05));

    // patches of fresh / stained plaster, a few cm proud of the wall: real relief and shadow lines instead of a flat texture
    {
      const holeAt = (side, along, y, pad) => {
        for (const c of cols[side]) if (Math.abs(along - (c.at - lens[side] / 2)) < c.w / 2 + pad)
          for (const hl of c.holes) if (y > hl.bottom - pad && y < hl.top + pad) return true;
        return false;
      };
      const ymax = hasRoof ? H - 0.7 : (sf - 1) * FH + 0.4;
      for (let i = 0, n2 = hasRoof ? 14 : 8; i < n2; i++) {
        const side = ["front", "back", "left", "right"][Math.floor(rand() * 4)], len = lens[side], pw = 0.5 + rand() * 1.0, ph = 0.4 + rand() * 0.8;
        const along = (rand() - 0.5) * (len - pw - 0.8), y = 0.5 + rand() * Math.max(0.1, ymax - 0.5);
        if (y > ymax || holeAt(side, along, y, 0.5)) continue;
        const o = th / 2 + 0.015;
        if (side === "front") add("walls", pw, ph, 0.03, along, y, D / 2 + o).sub = false;
        else if (side === "back") add("walls", pw, ph, 0.03, along, y, -D / 2 - o).sub = false;
        else if (side === "left") add("walls", 0.03, ph, pw, -W / 2 - o, y, along).sub = false;
        else add("walls", 0.03, ph, pw, W / 2 + o, y, along).sub = false;
      }
    }

    // inner partition wall (a second room) with a doorway on every floor
    if (W >= 12 && D >= 8) {
      const holes = [];
      for (let k = 0; k < sf; k++) holes.push({ bottom: k * FH, top: k * FH + 2.2, frame: "door" });
      wall(W * 0.12, 0, D - th, false, [{ at: (D - th) / 2 + (rand() - 0.5) * 2, w: 1.2, holes }], true);
    }
    // pipes on the walls
    if (hasRoof && rand() < 0.6) {
      add("metal", 0.12, H + 0.2, 0.12, (rand() < 0.5 ? -1 : 1) * (W / 2 - 0.7), (H + 0.2) / 2 - 0.1, D / 2 + th / 2 + 0.1, "cyl");              // drain pipe
      add("metal", 0.10, W * 0.5, 0.10, (rand() - 0.5) * W * 0.3, FH - 0.5, D / 2 + th / 2 + 0.1, "cyl", Math.PI / 2);                            // horizontal pipe
    }
    // doors left ajar and window shutters
    if (door && spec.type !== 3 && spec.type !== 5 && rand() < 0.7) {
      const lw = door.w * 0.9, ang = (rand() < 0.5 ? 1 : -1) * (0.8 + rand() * 0.7), hx = door.at - W / 2 - door.w / 2 + 0.04;
      add("trim", lw, doorTop - 0.1, 0.06, hx + lw / 2 * Math.cos(ang), doorTop / 2 - 0.05, D / 2 - lw / 2 * Math.sin(ang), undefined, 0, ang);
    }
    if (spec.shutters && hasRoof) for (const side of ["front", "back"]) for (const c of cols[side]) {
      if (!c.holes.some((h) => h.frame === "window") || rand() < 0.4) continue;
      const zz = (side === "front" ? 1 : -1) * (D / 2 + th / 2 + 0.05);
      for (const sx of [-1, 1]) add("trim", 0.45, wt - wb + 0.1, 0.04, c.at - W / 2 + sx * (c.w / 2 + 0.3), (wb + wt) / 2, zz, undefined, 0, sx * (rand() < 0.5 ? 0 : 0.5));
    }
    // furniture and storage on the ground floor, depending on the building type
    if (spec.type === 4) {                                                   // warehouse: stacks of crates
      for (let i = 0; i < 6; i++) {
        const bx = (rand() - 0.5) * (W - 4), bz = (rand() - 0.5) * (D - 4), stack = 1 + Math.floor(rand() * 3);
        for (let j = 0; j < stack; j++) add("wood", 1.2, 1.2, 1.2, bx, GL + 0.6 + j * 1.2, bz, undefined, 0, rand() * 0.5);
      }
    } else if (spec.type === 2) {                                            // barracks: a row of lockers along the back wall
      for (let i = 0; i < Math.floor((W - 3) / 1.3); i++) add("metal", 0.55, 1.9, 0.5, -W / 2 + 1.6 + i * 1.3, GL + 0.95, -D / 2 + th + 0.3);
    } else if (spec.type === 7) {                                            // workshop: workbench and barrels
      add("wood", 3.0, 0.9, 0.8, 0, GL + 0.45, -D / 2 + th + 0.6);
      for (let i = 0; i < 3; i++) add("metal", 0.6, 0.9, 0.6, W / 2 - 1.2, GL + 0.45, -D / 4 + i * 1.0, "cyl");
    } else if (spec.type === 8) {                                            // store: shelves and a counter
      for (let i = 0; i < 3; i++) add("wood", 0.5, 1.8, 3.5, -W / 4 + i * 1.8, GL + 0.9, -D / 6);
      add("wood", 3.2, 1.0, 0.8, W / 4, GL + 0.5, D / 4);
    } else if ((spec.type === 1 || spec.type === 6) && W > 8) {             // house: bed and table
      const bx = W * 0.3, bz = -D * 0.25;
      add("wood", 0.9, 0.45, 2.0, bx, GL + 0.225, bz);
      add("wood", 1.4, 0.08, 0.8, bx, GL + 0.75, D * 0.2);
      for (const lx of [-0.6, 0.6]) for (const lz of [-0.3, 0.3]) add("wood", 0.07, 0.72, 0.07, bx + lx, GL + 0.36, D * 0.2 + lz);
    }
        // stone plinth around the base (skips the doorway so you can still walk in)
    if (hasRoof) {
      const pt = th + 0.16, ph = 0.5, py = ph / 2 - 0.1, a = -W / 2 - 0.08, b = W / 2 + 0.08;
      if (door) {
        const dl = door.at - W / 2 - door.w / 2, dr = door.at - W / 2 + door.w / 2;
        if (dl - a > 0.1) add("rubble", dl - a, ph, pt, (a + dl) / 2, py, D / 2);
        if (b - dr > 0.1) add("rubble", b - dr, ph, pt, (dr + b) / 2, py, D / 2);
      } else add("rubble", b - a, ph, pt, 0, py, D / 2);
      add("rubble", b - a, ph, pt, 0, py, -D / 2);
      add("rubble", pt, ph, D + 0.16, -W / 2, py, 0);
      add("rubble", pt, ph, D + 0.16, W / 2, py, 0);
    }

    // porch roof over the front door
    if (hasRoof && !spec.noAwning && door) {
      const dx = door.at - W / 2, top = doorTop + 0.35;
      add("trim", door.w + 1.2, 0.12, 1.5, dx, top, D / 2 + 0.75);
      for (const sx of [-1, 1]) add("metal", 0.14, top, 0.14, dx + sx * (door.w / 2 + 0.5), top / 2, D / 2 + 1.4, "cyl");
    }
    // rubble around ruins
    if (!hasRoof) for (let i = 0; i < 16; i++) {
      const ws = 0.25 + rand() * 0.55, onX = rand() < 0.5;
      const x = onX ? (rand() - 0.5) * (W + 5) : (rand() < 0.5 ? -1 : 1) * (W / 2 + 0.6 + rand() * 2.2);
      const z = onX ? (rand() < 0.5 ? -1 : 1) * (D / 2 + 0.6 + rand() * 2.2) : (rand() - 0.5) * (D + 5);
      add("walls", ws, ws * (0.5 + rand() * 0.6), ws * (0.7 + rand() * 0.6), x, ws * 0.2, z, undefined, (rand() - 0.5) * 0.8, rand() * 3, (rand() - 0.5) * 0.8);
    }

    // ---- floors, stairs, roof ----
    add("slab", W, 0.3, D, 0, -0.05, 0);
    const Win = W - 2 * th, Din = D - 2 * th, stairsOn = n > 1 && !spec.noStairs && D >= 10.4;
    for (let k = 1; k < sf; k++) {                                      // upper floors (only floors that still stand)
      const y = k * FH - 0.05, drop = () => ruin > 0.45 && rand() < ruin * 0.7;
      if (!drop()) add("slab", Win - (stairsOn ? STRIP : 0), 0.3, Din, stairsOn ? STRIP / 2 : 0, y, 0);
      if (stairsOn && !drop()) {                                        // side strip, leaving the stairwell open
        const dirPrev = ((k - 1) % 2 === 0) ? 1 : -1, len = Din - 0.2 - STAIR_L;
        add("slab", STRIP, 0.3, len, -Win / 2 + STRIP / 2, y, dirPrev > 0 ? (0.2 + STAIR_L) / 2 : -(0.2 + STAIR_L) / 2);
      }
    }
    if (stairsOn) for (let k = 0; k < sf - 1; k++) {                    // zig-zag stairs between standing floors
      const dir = (k % 2 === 0) ? 1 : -1, zs = dir > 0 ? -Din / 2 + 0.2 : Din / 2 - 0.2, run = STAIR_L / STEPS, rise = FH / STEPS;
      for (let i = 0; i < STEPS; i++) {
        const hh = rise * (i + 1);
        add("slab", 1.1, hh, run, -Win / 2 + STRIP / 2, k * FH + GL + hh / 2, zs + dir * (i + 0.5) * run);
      }
    }
        if (hasRoof && spec.gable) {                                        // tin gable roof: corrugated sheets, ridge cap, patched sheets, smooth gable ends
      const ang = 0.28, S = W / 2 + 0.35, rise = (W / 2) * Math.tan(ang), panel = S / Math.cos(ang), apex = H + 0.05 + S * Math.tan(ang);
      for (const sx of [-1, 1]) {
        const rz = sx < 0 ? ang : -ang, px = sx * S / 2, py = H + (S / 2) * Math.tan(ang) + 0.05, nx = -Math.sin(rz), ny = Math.cos(rz);
        add("tin", panel, 0.1, D + 0.7, px, py, 0, undefined, rz);                                                  // the sheet
        for (let z = -D / 2 - 0.2; z <= D / 2 + 0.2; z += 0.45)                                                      // corrugation ribs running down the slope
          add("tin", panel, 0.05, 0.1, px + nx * 0.07, py + ny * 0.07, z, undefined, rz);
        for (let k = 0, np = 3 + Math.floor(rand() * 3); k < np; k++) {                                              // patched and rusty sheets
          const pw = panel * (0.25 + rand() * 0.2), u = (rand() - 0.5) * (panel - pw), pz = (rand() - 0.5) * (D - 1.5);
          add(rand() < 0.5 ? "sheet" : "rustp", pw, 0.03, 1.2 + rand() * 1.4, px + Math.cos(rz) * u + nx * 0.1, py + Math.sin(rz) * u + ny * 0.1, pz, undefined, rz);
        }
      }
      add("metal", 0.5, 0.12, D + 0.8, 0, apex + 0.1, 0);                                                            // ridge cap
      for (const sz of [-1, 1]) for (let i = 0; i < 7; i++)                                                          // gable ends: 7 thin steps make a smooth triangle
        add("walls", W * (1 - (i + 0.5) / 7), rise / 7 + 0.02, 0.3, 0, H + (i + 0.5) * rise / 7, sz * (D / 2 - 0.15));
    } else if (hasRoof) {
      const gone = ruin > 0.2 ? Math.floor(rand() * 4) : -1;            // sometimes one roof section has fallen in
      let i = 0;
      const kept = [];
      for (const qx of [-1, 1]) for (const qz of [-1, 1])
        if (i++ !== gone) { add("slab", W / 2, 0.3, D / 2, qx * W / 4, H + 0.15, qz * D / 4); kept.push([qx, qz]); }
      const p = spec.parapet || (n > 1 ? 0.8 : 0.45), y = H + 0.3 + p / 2;
      if (p) {                                                           // low wall around the roof edge
        add("walls", W, p, 0.3, 0, y, D / 2 - 0.15); add("walls", W, p, 0.3, 0, y, -D / 2 + 0.15);
        add("walls", 0.3, p, D - 0.6, W / 2 - 0.15, y, 0); add("walls", 0.3, p, D - 0.6, -W / 2 + 0.15, y, 0);
        const cy = H + 0.3 + p + 0.04;                                   // coping: a slightly wider cap along the top of the parapet
        add("walls", W + 0.14, 0.08, 0.44, 0, cy, D / 2 - 0.15); add("walls", W + 0.14, 0.08, 0.44, 0, cy, -D / 2 + 0.15);
        add("walls", 0.44, 0.08, D - 0.74, W / 2 - 0.15, cy, 0); add("walls", 0.44, 0.08, D - 0.74, -W / 2 + 0.15, cy, 0);
        for (const sx of [-0.3, 0.3])                                    // roof drain spouts through the front parapet
          add("metal", 0.12, 0.08, 0.7, sx * W, H + 0.3 + 0.1, D / 2 + 0.1);
      }
      if (spec.style === "adobe") {                                      // wooden roof beams poking out of the front and back walls
        const dxo = door ? door.at - W / 2 : 0, gap = door ? door.w / 2 + 0.9 : 0;
        for (let bx = -W / 2 + 0.9; bx < W / 2 - 0.5; bx += 0.95) {
          if (door && Math.abs(bx - dxo) < gap) continue;                // keep clear of the porch roof over the door
          add("wood", 0.15, 0.15, 0.55, bx, H - 0.42, D / 2 + 0.35);
          add("wood", 0.15, 0.15, 0.55, bx, H - 0.42, -D / 2 - 0.35);
        }
      }
      // rooftop details always stand on a roof section that exists
      const spot = () => { const q = kept[Math.floor(rand() * kept.length)]; return [q[0] * W / 4 + (rand() - 0.5) * Math.max(0, W / 2 - 3.2), q[1] * D / 4 + (rand() - 0.5) * Math.max(0, D / 2 - 3.2)]; };
      if (kept.length) {
        if (W > 9 && rand() < 0.6) { const s = spot(); add("walls", 2.6, 2.4, 2.6, s[0], H + 0.3 + 1.2, s[1]); }                    // stairwell hut
        if (spec.chimney && rand() < 0.6) { const s = spot(); add("walls", 0.6, 1.5, 0.6, s[0], H + 0.3 + 0.75, s[1]); }               // chimney
        if (W > 10 && rand() < 0.5) { const s = spot(); add("slab", 1.4, 0.5, 1.4, s[0], H + 0.3 + 0.25, s[1]); add("metal", 1.8, 1.5, 1.8, s[0], H + 0.3 + 1.25, s[1], "cyl"); }   // water tank
        if (spec.ac) for (let k = 0; k < 2; k++) { const s = spot(); add("metal", 1.0, 0.7, 0.8, s[0], H + 0.3 + 0.35, s[1]); }                    // AC units
        if (rand() < 0.6) { const s = spot(); add("metal", 0.08, 4, 0.08, s[0], H + 0.3 + 2, s[1], "cyl"); }                                       // antenna
      }
    }

    // ---- turn the pieces into one mesh per material ----
    const c = makeCtx(spec.x, spec.z, yaw, Math.floor(Math.abs(spec.x * 31 + spec.z * 17)) + 7, { FH, inn: hasRoof ? { hw: W / 2, hd: D / 2, h: H } : undefined });
    const mats = { walls: wallMat, slab: M.roof, props: M.props };
    const faded = U.mixColor([accent[0] * 0.8, accent[1] * 0.8, accent[2] * 0.8], DUST, 0.4);   // sun-faded, dusty paint instead of bright cartoon colours
    const groups = {};
    // Bound breach size even on warehouse walls and large roof slabs.
    function* panels(p) {
      if((p.key!=="walls" && p.key!=="slab") || p.rx || p.ry || p.rz || p.kind==="cyl") {
        yield p;return;
      }
      const nx=Math.ceil(p.w/3),nz=Math.ceil(p.d/3),ny=Math.ceil(p.h/4);
      const w=p.w/nx,d=p.d/nz,h=p.h/ny;
      for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)for(let k=0;k<ny;k++)
        yield {...p,w,d,h,x:p.x+(i+.5-nx/2)*w,z:p.z+(j+.5-nz/2)*d,y:p.y+(k+.5-ny/2)*h};
    }
    for (const piece of pieces) for(const p of panels(piece)) {
      const gk = p.key === "walls" ? "walls" : p.key === "slab" ? "slab" : "props";
      const g = groups[gk] || (groups[gk] = newGroup(mats[gk]));
      p.color = p.key === "trim" ? faded : COL[p.key];
      const start = g.idx.length, vertex = g.pos.length;
      if (p.kind === "cyl") addCyl(g, c, p); else addBox(g, c, p);
      const lo = new BABYLON.Vector3(Infinity,Infinity,Infinity), hi = lo.scale(-1);
      for (let i=vertex;i<g.pos.length;i+=3) {
        lo.minimizeInPlaceFromFloats(g.pos[i],g.pos[i+1],g.pos[i+2]);
        hi.maximizeInPlaceFromFloats(g.pos[i],g.pos[i+1],g.pos[i+2]);
      }
      (g.parts ||= []).push({start,end:g.idx.length,lo,hi,x:p.x,y:p.y,z:p.z,w:p.w,d:p.d,h:p.h,
        slab:gk==="slab",structural:gk!=="props"});
    }
    const dg = groups.props || (groups.props = newGroup(M.props));      // sand piled against the walls
    // the front mound sits BESIDE the doorway, never in front of it
    const dX = door ? door.at - W / 2 : 0, dW = door ? door.w : 0, fw = 1.3 + rand() * 1.3, fside = dX > 0 ? -1 : 1;
    addMound(dg, c, { x: dX + fside * (dW / 2 + 1.0 + fw), y: 0.0, z: D / 2 + 1.5, w: fw, h: 0.5 + rand() * 0.5, d: 0.8 + rand() * 0.8 });
    for (const q of [[-W / 2 - 1, -D / 2], [W / 2 + 1, D / 4]])
      addMound(dg, c, { x: q[0], y: 0.0, z: q[1], w: 1.3 + rand() * 1.3, h: 0.5 + rand() * 0.5, d: 0.8 + rand() * 0.8 });
    const meshes = commit(scene, groups, { name: "b", destructible: true });
    for(const mesh of meshes) for(const a of mesh.sections||[])a.mesh=mesh;
    const building = { baseY:c.gy, spec, pieces, meshes, floors: n, height: H, openings, hasRoof };
    list.push(building);
    return building;
  }
  const kit = { newGroup, addBox, addCyl, addMound, makeCtx, commit, materials, COL, vtx, tri };
  return { make, plan, TYPES, list, kit };
})();
