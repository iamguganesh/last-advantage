/* rocks.js — BOULDERS and ROCKS made from code. Nothing is a ball: every rock is a lumpy, cut and sheared shape,
   and they sit HALF BURIED in the sand.
   How a rock is made: start from a sphere, push every point in or out with layered 3D noise (lumpy), stretch and shear it
   (so no two axes match), then slice off several flat faces (like a fractured stone), flatten-shade it so the cuts show,
   and colour it in sandstone layers with sand dusted over the lower part. 8 different shapes are made once and reused.
   - Boulder clusters: a big stone (2.5-6 m tall, 5-11 m wide) with smaller ones around it, 35-55% under the sand.
     Each cluster is merged into one mesh that the player collides with (some near the canyon walls, some in the open).
   - Small rocks: hundreds of 0.35-1.4 m stones, drawn as thin instances (very cheap), 30-50% buried.
   Tweak counts and sizes in init(). */
Game.rocks = (function () {
  const C = Game.config, U = Game.utils;
  const S = C.map.size / 2000, K = Math.min(1, S);
  const variants = [];
  const clusters = [];                                  // { x, z, r } of every boulder cluster (so vehicles can keep clear)
  let rockMat = null;

  // ---- 3D value noise ----
  function h3(ix, iy, iz, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1103515245) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  function n3(x, y, z, seed) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(h3(ix, iy, iz, seed), h3(ix + 1, iy, iz, seed), u), L(h3(ix, iy + 1, iz, seed), h3(ix + 1, iy + 1, iz, seed), u), v),
             L(L(h3(ix, iy, iz + 1, seed), h3(ix + 1, iy, iz + 1, seed), u), L(h3(ix, iy + 1, iz + 1, seed), h3(ix + 1, iy + 1, iz + 1, seed), u), v), w);
  }
  const fbm3 = (x, y, z, seed) => n3(x, y, z, seed) * 0.55 + n3(x * 2.1, y * 2.1, z * 2.1, seed + 1) * 0.30 + n3(x * 4.3, y * 4.3, z * 4.3, seed + 2) * 0.15;

  // ---- rock surface: speckles, pits, cracks and blotches, with a bump map ----
  function makeMaterial(scene) {
    const SZ = 256, rand = U.rng(C.seed + 501);
    const tex = new BABYLON.DynamicTexture("rockTex", { width: SZ, height: SZ }, scene, true), c = tex.getContext();
    const htex = new BABYLON.DynamicTexture("rockH", { width: SZ, height: SZ }, scene, false), hc = htex.getContext();
    c.fillStyle = "rgb(205,205,205)"; c.fillRect(0, 0, SZ, SZ); hc.fillStyle = "rgb(128,128,128)"; hc.fillRect(0, 0, SZ, SZ);
    for (let i = 0; i < 5000; i++) {
      const st = rand() > 0.5 ? "rgba(255,255,255," + rand() * 0.12 + ")" : "rgba(0,0,0," + rand() * 0.16 + ")";
      const x = rand() * SZ, y = rand() * SZ, s = 1 + rand() * 2;
      c.fillStyle = st; c.fillRect(x, y, s, s); hc.fillStyle = st; hc.fillRect(x, y, s, s);
    }
    for (let i = 0; i < 60; i++) {                                     // dark and light blotches
      const x = rand() * SZ, y = rand() * SZ, r = 8 + rand() * 30, g = c.createRadialGradient(x, y, 0, x, y, r);
      const dark = rand() > 0.4;
      g.addColorStop(0, dark ? "rgba(0,0,0,0.20)" : "rgba(255,255,255,0.14)"); g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); hc.fillStyle = g; hc.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 16; i++) {                                     // cracks
      let x = rand() * SZ, y = rand() * SZ;
      c.strokeStyle = "rgba(20,14,10,0.5)"; hc.strokeStyle = "rgba(0,0,0,0.9)"; c.lineWidth = 1.2; hc.lineWidth = 2;
      c.beginPath(); c.moveTo(x, y); hc.beginPath(); hc.moveTo(x, y);
      for (let k = 0; k < 10; k++) { x += (rand() - 0.5) * 24; y += (rand() - 0.5) * 24; c.lineTo(x, y); hc.lineTo(x, y); }
      c.stroke(); hc.stroke();
    }
    tex.update(); htex.update();
    const src = hc.getImageData(0, 0, SZ, SZ).data;
    const ntex = new BABYLON.DynamicTexture("rockN", { width: SZ, height: SZ }, scene, true), nc = ntex.getContext();
    const out = nc.createImageData(SZ, SZ), STR = 3;
    const H = (x, y) => src[(((y + SZ) % SZ) * SZ + ((x + SZ) % SZ)) * 4] / 255;
    for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
      const nx = -(H(x + 1, y) - H(x - 1, y)) * STR, ny = -(H(x, y + 1) - H(x, y - 1)) * STR, l = Math.sqrt(nx * nx + ny * ny + 1), o = (y * SZ + x) * 4;
      out.data[o] = (nx / l * 0.5 + 0.5) * 255; out.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; out.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
    }
    nc.putImageData(out, 0, 0); ntex.update();
    const m = new BABYLON.StandardMaterial("rockMat", scene);
    m.diffuseTexture = tex; m.bumpTexture = ntex; m.specularColor = new BABYLON.Color3(0.05, 0.05, 0.045);
    return m;
  }

  // ---- one rock shape (height normalised to 1, base at y = 0) ----
  const PAL = [[0.72, 0.54, 0.38], [0.60, 0.45, 0.34], [0.80, 0.64, 0.46], [0.50, 0.38, 0.30]], SAND = [0.82, 0.68, 0.50];
    function makeVariant(scene, seed, sub) {
    const rand = U.rng(seed * 7919 + 13), VB = BABYLON.VertexBuffer;
    const mesh = BABYLON.MeshBuilder.CreateIcoSphere("rockVariant" + seed, { radius: 1, subdivisions: sub || 3, flat: false, updatable: true }, scene);
    const pos = mesh.getVerticesData(VB.PositionKind), idx = mesh.getIndices();
    const type = seed % 3;                                                                   // 0 = flat slab, 1 = tall chunk, 2 = blocky
    let sx, sy, sz;
    if (type === 0) { sx = 1.3 + rand() * 0.6; sy = 0.4 + rand() * 0.2; sz = 1.0 + rand() * 0.5; }
    else if (type === 1) { sx = 0.8 + rand() * 0.3; sy = 0.9 + rand() * 0.4; sz = 0.7 + rand() * 0.3; }
    else { sx = 1.0 + rand() * 0.4; sy = 0.7 + rand() * 0.2; sz = 0.9 + rand() * 0.4; }
    const amp = 0.35 + rand() * 0.25, freq = 0.9 + rand() * 0.9, shear = (rand() - 0.5) * 0.7, jit = 0.18 + rand() * 0.14;
    const cuts = [];
    for (let i = 0, nCut = 5 + Math.floor(rand() * 5); i < nCut; i++) {                      // many planes: sharp, uneven faces
      const nx = rand() * 2 - 1, ny = rand() * 1.6 - 0.5, nz = rand() * 2 - 1, l = Math.hypot(nx, ny, nz) || 1;
      cuts.push([nx / l, ny / l, nz / l, 0.45 + rand() * 0.35]);
    }
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i], y = pos[i + 1], z = pos[i + 2];
      const q = (h3(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40), seed + 31) - 0.5) * 2;   // per-point roughness (same for shared points, so no gaps)
      const d = 1 + amp * (fbm3(x * freq + seed, y * freq, z * freq, seed) - 0.5) * 2 + jit * q;
      x *= d * sx; y *= d * sy; z *= d * sz;
      x += shear * y;
      for (const c of cuts) {
        const dot = x * c[0] + y * c[1] + z * c[2];
        if (dot > c[3]) { const t = dot - c[3]; x -= t * c[0]; y -= t * c[1]; z -= t * c[2]; }
      }
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const k = 1 / Math.max(0.001, maxY - minY), cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    mesh.rockW = (maxX - minX) * k; mesh.rockD = (maxZ - minZ) * k;                         // footprint relative to height (used by the big walls)
    const col = [], uv = [];
    for (let i = 0; i < pos.length; i += 3) {
      const x = (pos[i] - cx) * k, y = (pos[i + 1] - minY) * k, z = (pos[i + 2] - cz) * k;
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
      const band = y * 6 + 1.6 * (n3(x * 2, y * 0.5, z * 2, seed + 9) - 0.5), bi = Math.floor(band), f = band - bi;   // sandstone layers
      let c = U.mixColor(PAL[((bi % 4) + 4) % 4], PAL[(((bi + 1) % 4) + 4) % 4], U.smoothstep(0.65, 1, f));
      const v = 0.88 + 0.24 * n3(x * 9, y * 9, z * 9, seed + 5);
      c = U.mixColor(c, SAND, (1 - U.smoothstep(0.30, 0.78, y)) * 0.6);                                          // sand dusted over the lower part
      col.push(c[0] * v, c[1] * v, c[2] * v, 1);
      uv.push(x * 2 + z * 0.7, z * 2 + y * 1.4);
    }
    mesh.updateVerticesData(VB.PositionKind, pos);
    const nor = [];
    BABYLON.VertexData.ComputeNormals(pos, idx, nor);
    mesh.updateVerticesData(VB.NormalKind, nor);
    mesh.setVerticesData(VB.ColorKind, col, false);
    mesh.setVerticesData(VB.UVKind, uv, false);
    mesh.convertToFlatShadedMesh();                                                         // facets show the cuts
    mesh.material = rockMat; mesh.setEnabled(false);
    return mesh;
  }

  // ---- placement helpers ----
  function blockedPoint(x, z, m) {
    const W = Game.world;
    if (Math.hypot(x - W.teamASpawn.x, z - W.teamASpawn.z) < 95 + m) return true;
    if (Math.hypot(x - W.teamBBase.x, z - W.teamBBase.z) < 170 * K + m) return true;
    for (const s of W.sites) if (Math.hypot(x - s.x, z - s.z) < 55 + m) return true;
    const R = Game.roads;
    if (R && R.ready() && (R.weight(x, z) > 0.02 || R.weight(x + m, z) > 0.02 || R.weight(x - m, z) > 0.02 || R.weight(x, z + m) > 0.02 || R.weight(x, z - m) > 0.02)) return true;
    const st = Game.settlements;
    return !!(st && (st.blocked(x, z) || st.blocked(x + m, z) || st.blocked(x - m, z) || st.blocked(x, z + m) || st.blocked(x, z - m)));
  }
  function groundY(x, z, r) {                                // average of the centre and the lowest nearby point, so slopes bury the uphill side
    const W = Game.world, lo = Math.min(W.heightAt(x + r, z), W.heightAt(x - r, z), W.heightAt(x, z + r), W.heightAt(x, z - r));
    return (W.heightAt(x, z) + lo) / 2;
  }

    // ---- BIG uneven rock walls: a path between two huge cliffs, built from stacked big angular rocks (solid, sunk into the ground) ----
  const bigVariants = [];
  function makeWall(scene, o) {
    const W = Game.world, rr = U.rng(o.seed * 131 + 7), list = [];
    const dax = Math.sin(o.ang), daz = Math.cos(o.ang), dpx = Math.cos(o.ang), dpz = -Math.sin(o.ang);
    const TIER = [0.42, 0.34, 0.28, 0.22];                                                         // each tier is a smaller layer of rocks on top of the one below
    for (let a = -o.len / 2; a <= o.len / 2; a += 7 + rr() * 3) {
      const ti = Math.min(a + o.len / 2, o.len / 2 - a), taper = 0.35 + 0.65 * U.smoothstep(0, 25, ti);   // lower at both ends
      const lat = o.bend * Math.sin(a * 0.035 + o.phase);                                                 // the path curves
      for (let row = 0; row < 2; row++) {                                                                 // row 0 = the cliff face, row 1 = the mass behind it
        let topY = null;
        for (let t = 0; t < TIER.length; t++) {
          const hs = o.H * taper * TIER[t] * (0.85 + rr() * 0.4) * (row ? 1.2 : 1);
          const v = bigVariants[Math.floor(rr() * bigVariants.length)];
          const fx = 0.75 + rr() * 0.4, fz = 0.75 + rr() * 0.4;
          const ext = 0.5 * Math.max(v.rockW * fx, v.rockD * fz) * hs, extF = 0.25 * o.H * taper;
          const p = o.halfW + (row ? 2 * extF + 0.8 * ext : 0.9 * ext) + t * 2.5 + (rr() - 0.5) * 2;     // each tier steps back from the path
          const aa = a + (rr() - 0.5) * 3;
          const wx = o.cx + dax * aa + dpx * (lat + o.side * p), wz = o.cz + daz * aa + dpz * (lat + o.side * p);
          const r4 = ext * 0.8, g0 = Math.min(W.heightAt(wx, wz), W.heightAt(wx + r4, wz), W.heightAt(wx - r4, wz), W.heightAt(wx, wz + r4), W.heightAt(wx, wz - r4));
          const y = topY === null ? g0 - 0.4 * hs : topY - 0.3 * hs;                                      // first tier sinks 40% under the LOWEST ground nearby, upper tiers overlap the one below
          const m = v.clone("wallRock"); m.setEnabled(true);
          m.scaling.set(fx * hs, hs, fz * hs);
          m.rotation.set((rr() - 0.5) * 0.3, rr() * 6.283, (rr() - 0.5) * 0.3);
          m.position.set(wx, y, wz); m.computeWorldMatrix(true);
          list.push(m); topY = y + hs * 0.95;
        }
      }
    }
    const merged = BABYLON.Mesh.MergeMeshes(list, true, true);
    merged.name = "rockWall"; merged.material = rockMat; merged.checkCollisions = true;
    merged.metadata = { castShadow: true }; merged.freezeWorldMatrix();
    return merged;
  }

  function init(scene) {
    const W = Game.world, rand = U.rng(C.seed + 77);
    const t0 = performance.now(), area = Math.pow(C.map.size / 1500, 2), lim = C.map.half - 170 * K - 30;
    rockMat = makeMaterial(scene);
        for (let i = 0; i < 8; i++) variants.push(makeVariant(scene, i + 1, 3));                       // angular boulders and small rocks
    [31, 32, 34, 35, 37, 38].forEach((sd) => bigVariants.push(makeVariant(scene, sd, 2)));        // low-poly tall and blocky shapes for the big walls

    // ---- boulder clusters (merged, collidable) ----
    const centers = [], want = Math.round(26 * area);
    for (let tries = 0; tries < want * 80 && centers.length < want; tries++) {
      let x = (rand() * 2 - 1) * lim, z = (rand() * 2 - 1) * lim;
      if (rand() < 0.4) { z = W.canyonZ(x) + (rand() < 0.5 ? -1 : 1) * (45 + rand() * 80) * S; }      // many along the canyon walls
      if (Math.max(Math.abs(x), Math.abs(z)) > lim || W.slopeAt(x, z) > 0.55 || blockedPoint(x, z, 16)) continue;
      if (centers.some((c) => Math.hypot(c.x - x, c.z - z) < 60)) continue;
      centers.push({ x, z });
    }
    let boulders = 0;
    for (const c of centers) {
      const list = [], n = 2 + Math.floor(rand() * 4);
      let mainW = 0;
      for (let i = 0; i < n; i++) {
        const big = i === 0, s = big ? 2.5 + rand() * 3.5 : 1.0 + rand() * 2.2;                      // s = height in metres
        const sxw = 0.85 + rand() * 0.5, szw = 0.85 + rand() * 0.5, wide = s * 1.8 * Math.max(sxw, szw);
        if (big) mainW = wide;
        const a = rand() * 6.283, d = big ? 0 : (mainW * 0.45 + wide * 0.35) * (0.7 + rand() * 0.6);
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        const y = groundY(x, z, s * 0.8) - (0.35 + rand() * 0.20) * s;                               // 35-55% buried in the sand
        const m = variants[Math.floor(rand() * variants.length)].clone("boulder");
        m.setEnabled(true);
        m.scaling.set(sxw * s, s, szw * s);
        m.rotation.set((rand() - 0.5) * 0.5, rand() * 6.283, (rand() - 0.5) * 0.5);                  // leaning, never level
        m.position.set(x, y, z);
        m.computeWorldMatrix(true);
        list.push(m);
      }
      const merged = BABYLON.Mesh.MergeMeshes(list, true, true);
      merged.name = "boulders"; merged.material = rockMat; merged.checkCollisions = true;
      merged.metadata = { castShadow: true }; merged.freezeWorldMatrix();
      clusters.push({ x: c.x, z: c.z, r: mainW * 0.5 + 4 });
      boulders += n;
    }

        // ---- BIG rock walls: paths between two huge cliffs ----
    {
      const wantC = Math.max(3, Math.round(6 * area)), made = [];
      const keyNear = (x, z, m) => {                                  // only the camp, the Team B base and the resource sites block the path itself
        if (Math.hypot(x - W.teamASpawn.x, z - W.teamASpawn.z) < 70 + m) return true;
        if (Math.hypot(x - W.teamBBase.x, z - W.teamBBase.z) < 120 * K + m) return true;
        for (const s of W.sites) if (Math.hypot(x - s.x, z - s.z) < 45 + m) return true;
        return false;
      };
      for (let tries = 0; tries < 4000 && made.length < wantC; tries++) {
        const len = 100 + rand() * 70, halfW = 9 + rand() * 4, depth = 24 + rand() * 14;
        const cx = (rand() * 2 - 1) * lim;
        let cz, ang;
        if (rand() < 0.5) { cz = W.canyonZ(cx); ang = Math.atan2(1, (W.canyonZ(cx + 5) - W.canyonZ(cx - 5)) / 10); }   // along the dry riverbed
        else { cz = (rand() * 2 - 1) * lim; ang = rand() * Math.PI; }                                                   // or in the open
        const dax = Math.sin(ang), daz = Math.cos(ang), dpx = Math.cos(ang), dpz = -Math.sin(ang);
        if (Math.max(Math.abs(cx), Math.abs(cz)) + len / 2 > lim - 20) continue;
        if (made.some((m) => Math.hypot(m.cx - cx, m.cz - cz) < 110)) continue;
        let bad = false;
        for (let a = -len / 2; a <= len / 2 && !bad; a += 20) {
          if (keyNear(cx + dax * a, cz + daz * a, 5) || W.slopeAt(cx + dax * a, cz + daz * a) > 0.7) { bad = true; break; }
          for (const s of [-1, 1]) for (const off of [halfW + 4, halfW + depth * 0.6]) {
            const x = cx + dax * a + dpx * s * off, z = cz + daz * a + dpz * s * off;
            if (keyNear(x, z, 5)) { bad = true; break; }
            const st = Game.settlements, R = Game.roads;
            if ((st && st.blocked(x, z)) || (R && R.ready() && R.weight(x, z) > 0.02)) { bad = true; break; }
          }
        }
        if (bad) continue;
        const o = { cx, cz, ang, len, halfW, depth, H: 30 + rand() * 25, bend: 3 + rand() * 5, phase: rand() * 6.283 }, seed = 100 + made.length * 17;
        makeWall(scene, Object.assign({ side: 1, seed }, o));
        makeWall(scene, Object.assign({ side: -1, seed: seed + 50 }, o));
        for (let a = -len / 2; a <= len / 2; a += 18) for (const s of [-1, 1])
          clusters.push({ x: cx + dax * a + dpx * s * (halfW + depth * 0.4), z: cz + daz * a + dpz * s * (halfW + depth * 0.4), r: depth * 0.6 + 6 });   // vehicles keep clear
        made.push({ cx, cz });
        console.log("[Last Advantage] rock corridor at x=" + Math.round(cx) + " z=" + Math.round(cz));
      }
      console.log("[Last Advantage] big rock walls: " + made.length + " paths between cliffs");
    }

    // ---- small rocks (thin instances, no collision) ----
    const perVariant = variants.map(() => []);
    const wantSmall = Math.round(420 * area);
    for (let tries = 0, made = 0; tries < wantSmall * 20 && made < wantSmall; tries++) {
      const x = (rand() * 2 - 1) * lim, z = (rand() * 2 - 1) * lim;
      if (W.slopeAt(x, z) > 0.7 || blockedPoint(x, z, 3)) continue;
      const s = 0.35 + Math.pow(rand(), 2) * 1.1, vi = Math.floor(rand() * variants.length);
      const y = groundY(x, z, s * 0.6) - (0.30 + rand() * 0.20) * s;
      const q = BABYLON.Quaternion.RotationYawPitchRoll(rand() * 6.283, (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5);
      const mat = BABYLON.Matrix.Compose(new BABYLON.Vector3(s * (0.85 + rand() * 0.5), s, s * (0.85 + rand() * 0.5)), q, new BABYLON.Vector3(x, y, z));
      perVariant[vi].push(mat); made++;
    }
    let small = 0;
    perVariant.forEach((mats, vi) => {
      if (!mats.length) return;
      const buf = new Float32Array(mats.length * 16);
      mats.forEach((m, i) => m.copyToArray(buf, i * 16));
      const v = variants[vi];
      v.setEnabled(true); v.isPickable = false; v.metadata = { castShadow: false };
      v.thinInstanceSetBuffer("matrix", buf, 16, true); v.thinInstanceRefreshBoundingInfo(true);
      small += mats.length;
    });
    console.log("[Last Advantage] rocks: " + boulders + " boulders in " + centers.length + " clusters + " + small + " small rocks in " + Math.round(performance.now() - t0) + " ms");
  }
  function blocked(x, z, m) { for (const c of clusters) if (Math.hypot(x - c.x, z - c.z) < c.r + m) return true; return false; }
  return { init, variants, clusters, blocked };
})();
