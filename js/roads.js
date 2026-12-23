/* roads.js — a ROAD NETWORK across the whole map: winding, uneven roads that connect places in many directions.
   HOW IT WORKS
   1. Nodes: every place in config.js, the Team A camp, the Team B base, the 4 resource sites and 10 extra junctions.
   2. Links: a minimum tree so everything is reachable, then extra links to the nearest neighbours so there are loops and many crossings.
   3. Each link is routed in short steps. Every step tries a few sideways offsets and takes the one with the gentlest slope, plus a slow
      random meander, so no road is straight. A smooth curve (Catmull-Rom) is drawn through the points.
   4. The ground is flattened along each road (heightAt() asks roads.apply), so roads follow gentle cuts instead of floating.
   5. Road surface: worn asphalt with a faded centre line and cracks for main roads, a dirt track with tyre ruts for the rest.
      The width wobbles, the edges feather out into the sand and sand drifts across patches of the road.
   Game.roads.weight(x, z) tells other files whether a spot is on a road (so buildings and rocks keep off it).
   Game.roads.paths = list of roads { pts: [{x, z, h, w}], kind: "road" | "track", width }. */
Game.roads = (function () {
  const C = Game.config, U = Game.utils, HALF = C.map.half, S = C.map.size / 2000, K = Math.min(1, S);
  const CELL = 4, N = Math.ceil(C.map.size / CELL) + 2, OFF = HALF;
  const paths = [];
  let wgt = null, tgt = null, isReady = false;
  const rnd = U.rng(C.seed + 4242);

  const ready = () => isReady;

  // ---- ground flattening raster ----
  function stamp(px, pz, h, hw) {
    const R = hw + 3.5, i0 = Math.max(0, Math.floor((px - R + OFF) / CELL)), i1 = Math.min(N - 1, Math.ceil((px + R + OFF) / CELL));
    const j0 = Math.max(0, Math.floor((pz - R + OFF) / CELL)), j1 = Math.min(N - 1, Math.ceil((pz + R + OFF) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i * CELL - OFF - px, j * CELL - OFF - pz);
      if (d >= R) continue;
      const w = 1 - U.smoothstep(hw + 0.5, R, d), k = j * N + i;
      if (w > wgt[k]) { wgt[k] = w; tgt[k] = h; }
    }
  }
  function weight(x, z) {
    if (!isReady) return 0;
    const fx = (x + OFF) / CELL, fz = (z + OFF) / CELL, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const tx = fx - i, tz = fz - j, a = j * N + i;
    return wgt[a] * (1 - tx) * (1 - tz) + wgt[a + 1] * tx * (1 - tz) + wgt[a + N] * (1 - tx) * tz + wgt[a + N + 1] * tx * tz;
  }
  function apply(x, z, h) {
    if (!isReady) return h;
    const fx = (x + OFF) / CELL, fz = (z + OFF) / CELL, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return h;
    const tx = fx - i, tz = fz - j, a = j * N + i;
    const b00 = (1 - tx) * (1 - tz), b10 = tx * (1 - tz), b01 = (1 - tx) * tz, b11 = tx * tz;
    const w00 = wgt[a] * b00, w10 = wgt[a + 1] * b10, w01 = wgt[a + N] * b01, w11 = wgt[a + N + 1] * b11, ws = w00 + w10 + w01 + w11;
    if (ws < 0.001) return h;
    const t = (tgt[a] * w00 + tgt[a + 1] * w10 + tgt[a + N] * w01 + tgt[a + N + 1] * w11) / ws;
    return h + (t - h) * Math.min(1, ws * 1.05);
  }

  // ---- planning ----
  function collectNodes() {
    const W = Game.world, list = [];
    for (const p of C.places) list.push({ x: p.fx * HALF, z: p.fz * HALF, stop: 0, w: p.types.length + (p.station ? 2 : 0), name: p.name });
    list.push({ x: W.teamASpawn.x, z: W.teamASpawn.z, stop: 60, w: 6, name: "Team A camp" });
    list.push({ x: W.teamBBase.x, z: W.teamBBase.z, stop: 150 * K, w: 6, name: "Team B base" });
    for (const s of W.sites) list.push({ x: s.x, z: s.z, stop: 40, w: 2, name: s.name });
    const lim = HALF - 170 * K - 40;
    for (let added = 0, t = 0; added < 10 && t < 600; t++) {                     // extra junctions in the open
      const x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim;
      if (W.slopeBaseAt(x, z) > 0.3 || list.some((n) => Math.hypot(n.x - x, n.z - z) < 110 * S)) continue;
      list.push({ x, z, stop: 0, w: 1, name: "Junction", junction: true }); added++;
    }
    return list;
  }

  function links(nodes) {
    const n = nodes.length, dist = (a, b) => Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
    const inTree = new Array(n).fill(false), edges = [], key = (a, b) => (a < b ? a + "-" + b : b + "-" + a), have = {};
    inTree[0] = true;
    for (let c = 1; c < n; c++) {                                                // minimum spanning tree (Prim)
      let best = null, bd = 1e12;
      for (let a = 0; a < n; a++) if (inTree[a]) for (let b = 0; b < n; b++) if (!inTree[b]) { const d = dist(a, b); if (d < bd) { bd = d; best = [a, b]; } }
      inTree[best[1]] = true; edges.push({ a: best[0], b: best[1], tree: true }); have[key(best[0], best[1])] = 1;
    }
    const maxLen = 380 * S, deg = new Array(n).fill(0);
    for (const e of edges) { deg[e.a]++; deg[e.b]++; }
    for (let a = 0; a < n; a++) {                                                // extra links to near neighbours: loops and crossings
      const order = []; for (let b = 0; b < n; b++) if (b !== a) order.push(b);
      order.sort((p, q) => dist(a, p) - dist(a, q));
      let added = 0;
      for (const b of order) {
        if (added >= 1 || dist(a, b) > maxLen) break;
        if (have[key(a, b)] || deg[a] >= 4 || deg[b] >= 4) continue;
        if (rnd() < 0.75 * (C.roads.extraLinks || 1)) { edges.push({ a, b, tree: false }); have[key(a, b)] = 1; deg[a]++; deg[b]++; added++; }
      }
    }
    return edges;
  }

  function route(A, B) {                                                         // returns a smooth, winding list of points
    const W = Game.world;
    const dx = B.x - A.x, dz = B.z - A.z, dist = Math.hypot(dx, dz), ux = dx / dist, uz = dz / dist, nx = -uz, nz = ux;
    const sa = Math.min(A.stop, dist * 0.3), sb = Math.min(B.stop, dist * 0.3);
    const x0 = A.x + ux * sa, z0 = A.z + uz * sa, x1 = B.x - ux * sb, z1 = B.z - uz * sb;
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 45)), seed = rnd() * 100, amp = Math.min(180, len * 0.40);
    const lim = HALF - 170 * K - 10, pts = [{ x: x0, z: z0 }];
    let prev = 0;
    const bend = 1 + rnd() * 1.6, phase = rnd() * 6.283;                           // every road gets its own number of bends
    for (let i = 1; i < n; i++) {
      const t = i / n, bx = x0 + (x1 - x0) * t, bz = z0 + (z1 - z0) * t, taper = Math.pow(Math.sin(t * Math.PI), 0.7);
      const wob = ((U.noise(seed + t * 3.5, seed * 0.7) - 0.5) * 0.7 + (U.noise(seed * 1.3 + t * 9, 4.2) - 0.5) * 0.45) * 2 * amp * 1.6 + Math.sin(t * Math.PI * bend + phase) * amp * 0.45;   // bends + slow meander + shorter wiggles
      let best = null, bc = 1e12;
      for (const c of [-80, -40, 0, 40, 80]) {                                      // try a few offsets, keep the gentlest ground
        const off = (wob + c) * taper, px = bx + nx * off, pz = bz + nz * off;
        if (Math.max(Math.abs(px), Math.abs(pz)) > lim) continue;
        const cost = W.slopeBaseAt(px, pz) * 40 + Math.abs(off - prev) * 0.15 + Math.abs(c) * 0.03 + (Math.abs(pz - W.canyonZ(px)) < 25 * S ? 8 : 0);
        if (cost < bc) { bc = cost; best = { x: px, z: pz, off }; }
      }
      if (!best) best = { x: bx, z: bz, off: 0 };
      prev = best.off; pts.push(best);
    }
    pts.push({ x: x1, z: z1 });
    const P = [pts[0], ...pts, pts[pts.length - 1]], out = [];                       // Catmull-Rom curve through the points
    for (let i = 1; i < P.length - 2; i++) {
      const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2], steps = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 4));
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
      }
    }
    out.push({ x: x1, z: z1 });
    for (let i = 1; i < out.length - 1; i++) {                                        // fine wiggle so no stretch is perfectly smooth
      const a = out[i - 1], b = out[i + 1]; let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const e = Math.min(1, i / 12, (out.length - 1 - i) / 12), off = (U.noise(i * 0.07 + seed, 1.7) - 0.5) * 7 * e;
      out[i] = { x: out[i].x - tz * off, z: out[i].z + tx * off };
    }
    return out;
  }

  function generate() {
    if (isReady || C.roads.enabled === false) return;
    const W = Game.world;
    wgt = new Float32Array(N * N); tgt = new Float32Array(N * N);
    const nodes = collectNodes(), edges = links(nodes);
    for (const e of edges) {
      const A = nodes[e.a], B = nodes[e.b];
      const main = e.tree && (A.w + B.w >= 6) || (A.w >= 4 && B.w >= 4 && rnd() < 0.5);
      const width = main ? 6.2 : 4.2, kind = main ? "road" : "track";
      const pts = route(A, B);
      const hs = pts.map((p) => W.baseHeightAt(p.x, p.z));
      let sm = hs.slice();
      for (let pass = 0; pass < 3; pass++) sm = sm.map((_, i) => { let s = 0, c = 0; for (let k = -6; k <= 6; k++) { const q = sm[i + k]; if (q !== undefined) { s += q; c++; } } return s / c; });   // gentle road grade
      const seed = rnd() * 50;
      pts.forEach((p, i) => { p.h = sm[i]; p.w = width * (0.9 + 0.2 * U.noise(i * 0.05 + seed, seed)); });
      paths.push({ pts, kind, width, from: A.name, to: B.name });
    }
    for (const path of paths) for (const p of path.pts) stamp(p.x, p.z, p.h, p.w / 2);
    isReady = true;
    console.log("[Last Advantage] roads: " + paths.length + " roads between " + nodes.length + " places and junctions");
  }

  // ---- road surface ----
  // 512 x 512 texture, one tile = 12 m along the road (asphalt) or 8 m (track). Across: u 0..1 = shoulder, road, shoulder.
  // Everything is painted twice: colour and height (the height becomes the bump map).
  function paint(kind, scene) {
    const SZ = 512, rand = U.rng(C.seed + (kind === "road" ? 11 : 12)), asphalt = kind === "road";
    const tex = new BABYLON.DynamicTexture("roadTex_" + kind, { width: SZ, height: SZ }, scene, true), c = tex.getContext();
    const htex = new BABYLON.DynamicTexture("roadH_" + kind, { width: SZ, height: SZ }, scene, false), hc = htex.getContext();
    const tileN = (x, y, f, o) => {                                              // noise that repeats along the road (y) so the tile has no seam
      const t = y / SZ;
      return U.noise(x * f + o, y * f) * (1 - t) + U.noise(x * f + o, (y - SZ) * f) * t;
    };
    // 1) base: aggregate / grit with soft blotches, chips of light stone and dark pits
    const img = c.createImageData(SZ, SZ), him = hc.createImageData(SZ, SZ);
    const B = asphalt ? [62, 62, 65] : [128, 102, 78];
    for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
      const o = (y * SZ + x) * 4, r = rand();
      let v = 0.78 + 0.26 * tileN(x, y, 0.02, 1) + 0.16 * tileN(x, y, 0.09, 7) + 0.14 * (r - 0.5);
      if (r > 0.985) v *= asphalt ? 1.9 : 1.45; else if (r < 0.01) v *= 0.55;
      img.data[o] = Math.min(255, B[0] * v); img.data[o + 1] = Math.min(255, B[1] * v); img.data[o + 2] = Math.min(255, B[2] * v); img.data[o + 3] = 255;
      const hv = Math.max(0, Math.min(255, 128 + (v - 1) * 110)); him.data[o] = him.data[o + 1] = him.data[o + 2] = hv; him.data[o + 3] = 255;
    }
    c.putImageData(img, 0, 0); hc.putImageData(him, 0, 0);
    const both = (fc, fh, fn) => { c.fillStyle = c.strokeStyle = fc; hc.fillStyle = hc.strokeStyle = fh; fn(c); fn(hc); };
    const walk = (x, y, n, step, dx, dy, w, fc, fh) => {                           // a crack that wanders and sometimes branches
      for (let k = 0; k < n; k++) {
        const nx = x + dx * step + (rand() - 0.5) * step * 1.6, ny = y + dy * step + (rand() - 0.5) * step * 1.6;
        both(fc, fh, (g) => { g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); });
        if (rand() < 0.12) walk(nx, ny, 4 + Math.floor(rand() * 5), step * 0.8, (rand() - 0.5) * 2, (rand() - 0.5) * 2, w * 0.7, fc, fh);
        x = nx; y = ny;
      }
    };

    if (asphalt) {
      // 2) wear: polished tyre tracks, oil stains, construction seams, repair patches, cracking, potholes
      for (const u of [0.33, 0.67]) both("rgba(255,255,255,0.05)", "rgba(110,110,110,0.30)", (g) => g.fillRect(SZ * (u - 0.05), 0, SZ * 0.10, SZ));
      for (let i = 0; i < 9; i++) {
        const x = SZ * (0.38 + rand() * 0.24), y = rand() * SZ, r = 10 + rand() * 26, g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(8,8,10,0.45)"); g.addColorStop(1, "rgba(8,8,10,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (const u of [0.27, 0.73]) both("rgba(12,12,14,0.55)", "rgba(40,40,40,0.9)", (g) => { g.lineWidth = 3; g.beginPath(); g.moveTo(SZ * u, 0); g.lineTo(SZ * u + 4, SZ); g.stroke(); });
      for (let k = 0; k < 4; k++) {                                              // transverse seams (slightly wavy)
        const y = 60 + k * 128 + rand() * 20;
        both("rgba(12,12,14,0.5)", "rgba(45,45,45,0.9)", (g) => { g.lineWidth = 2.4; g.beginPath(); g.moveTo(SZ * 0.12, y); for (let x = 0.12; x <= 0.88; x += 0.08) g.lineTo(SZ * x, y + (rand() - 0.5) * 6); g.stroke(); });
      }
      for (let i = 0; i < 6; i++) {                                              // repair patches: a different, smoother tone
        const x = SZ * (0.15 + rand() * 0.55), y = rand() * SZ, w = 30 + rand() * 70, h = 20 + rand() * 50;
        both(rand() > 0.5 ? "rgba(30,30,33,0.35)" : "rgba(95,95,100,0.22)", "rgba(100,100,100,0.4)", (g) => g.fillRect(x, y, w, h));
        both("rgba(10,10,10,0.6)", "rgba(40,40,40,0.9)", (g) => { g.lineWidth = 1.6; g.strokeRect(x, y, w, h); });
      }
      for (let i = 0; i < 5; i++) walk(SZ * (0.2 + rand() * 0.6), rand() * SZ, 26 + Math.floor(rand() * 26), 7, rand() - 0.5, rand() < 0.5 ? 1 : -1, 1.3, "rgba(8,8,8,0.75)", "rgba(0,0,0,0.9)");
      for (let i = 0; i < 4; i++) {                                              // potholes with a broken, lighter rim and gravel inside
        const x = SZ * (0.2 + rand() * 0.6), y = rand() * SZ, r = 8 + rand() * 14;
        both("rgba(150,140,125,0.35)", "rgba(190,190,190,0.5)", (g) => { g.beginPath(); g.ellipse(x, y, r * 1.5, r * 1.15, 0, 0, 6.283); g.fill(); });
        both("rgba(34,30,26,0.9)", "rgba(10,10,10,0.95)", (g) => { g.beginPath(); g.ellipse(x, y, r * 1.2, r * 0.9, 0, 0, 6.283); g.fill(); });
        for (let k = 0; k < 14; k++) { c.fillStyle = "rgba(120,110,95,0.7)"; c.fillRect(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 1.4, 2, 2); }
      }
      // 3) markings: a faded dashed centre line and worn edge lines, chipped away in places
      both("rgba(214,196,132,0.8)", "rgba(150,150,150,0.5)", (g) => g.fillRect(SZ * 0.5 - 5, 36, 10, 132));
      for (const u of [0.15, 0.85]) both("rgba(205,203,190,0.5)", "rgba(145,145,145,0.4)", (g) => g.fillRect(SZ * u - 3, 0, 6, SZ));
      for (let i = 0; i < 160; i++) {
        const x = SZ * (rand() < 0.4 ? 0.5 : (rand() < 0.5 ? 0.15 : 0.85)) + (rand() - 0.5) * 10, y = rand() * SZ;
        c.fillStyle = "rgba(60,60,63,0.8)"; c.fillRect(x, y, 2 + rand() * 6, 3 + rand() * 12);
      }
    } else {
      // 2) dirt track: two compacted tyre ruts with a raised middle, dry cracked mud, loose sand, stones and tufts of dry grass
      for (const u of [0.36, 0.64]) {
        both("rgba(70,52,36,0.38)", "rgba(70,70,70,0.7)", (g) => g.fillRect(SZ * (u - 0.06), 0, SZ * 0.12, SZ));
        both("rgba(200,170,130,0.10)", "rgba(110,110,110,0.2)", (g) => g.fillRect(SZ * (u - 0.015), 0, SZ * 0.03, SZ));
      }
      both("rgba(190,165,125,0.22)", "rgba(190,190,190,0.5)", (g) => g.fillRect(SZ * 0.45, 0, SZ * 0.10, SZ));
      for (let i = 0; i < 22; i++) {                                             // dry mud plates cracking in the ruts
        const x = SZ * ((rand() < 0.5 ? 0.36 : 0.64) + (rand() - 0.5) * 0.08), y = rand() * SZ;
        walk(x, y, 9, 6, rand() - 0.5, rand() - 0.5, 1.2, "rgba(40,28,18,0.6)", "rgba(20,20,20,0.9)");
      }
      for (let i = 0; i < 16; i++) {                                             // loose sand drifting across
        const x = rand() * SZ, y = rand() * SZ, r = 20 + rand() * 50, g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(220,195,150,0.28)"); g.addColorStop(1, "rgba(220,195,150,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 360; i++) {                                            // stones with a little shadow
        const x = rand() * SZ, y = rand() * SZ, r = 1.2 + rand() * 3.2;
        c.fillStyle = "rgba(0,0,0,0.30)"; c.beginPath(); c.ellipse(x + 1.2, y + 1.2, r, r * 0.8, 0, 0, 6.283); c.fill();
        c.fillStyle = "rgba(" + (150 + rand() * 50) + "," + (135 + rand() * 40) + "," + (110 + rand() * 30) + ",0.95)"; c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0, 0, 6.283); c.fill();
        hc.fillStyle = "rgba(220,220,220,0.8)"; hc.beginPath(); hc.ellipse(x, y, r, r * 0.8, 0, 0, 6.283); hc.fill();
      }
      for (let i = 0; i < 90; i++) {                                             // dry grass along the edges and down the middle
        const side = rand(), x = SZ * (side < 0.38 ? 0.12 + rand() * 0.08 : side < 0.76 ? 0.80 + rand() * 0.08 : 0.47 + rand() * 0.06), y = rand() * SZ;
        for (let k = 0; k < 6; k++) {
          c.strokeStyle = "rgba(" + (150 + rand() * 60) + "," + (125 + rand() * 50) + "," + (70 + rand() * 30) + ",0.85)"; c.lineWidth = 1.3;
          c.beginPath(); c.moveTo(x + k * 1.5, y); c.lineTo(x + k * 1.5 + (rand() - 0.5) * 7, y - 6 - rand() * 9); c.stroke();
        }
      }
    }
    tex.update(); htex.update();
    const m = new BABYLON.StandardMaterial("roadMat_" + kind, scene);
    m.diffuseTexture = tex; m.bumpTexture = U.normalMap(scene, "roadN_" + kind, hc, SZ, asphalt ? 4 : 5); m.bumpTexture.level = 1.0;
    m.diffuseTexture.anisotropicFilteringLevel = 8;
    m.specularColor = asphalt ? new BABYLON.Color3(0.10, 0.10, 0.10) : new BABYLON.Color3(0.03, 0.03, 0.03); m.specularPower = 28;
    m.zOffset = -6; m.backFaceCulling = false;
    return m;
  }

  function build(scene) {
    if (!isReady) return;
    const W = Game.world, mats = { road: paint("road", scene), track: paint("track", scene) };
    const data = { road: { pos: [], nor: [], uv: [], col: [], idx: [] }, track: { pos: [], nor: [], uv: [], col: [], idx: [] } };
    paths.forEach((path, pi) => {
      const g = data[path.kind], pts = path.pts, lift = 0.10 + pi * 0.004, seed = pi * 7.3;
      let dist = 0;
      const rowStart = g.pos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let tx = b.x - a.x, tz = b.z - a.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const lx = -tz, lz = tx;                                                  // left of the direction of travel
        if (i > 0) dist += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        const hw = p.w / 2, fea = 1.6 + 1.0 * U.noise(i * 0.08 + seed, 3.1);       // soft feathered edge into the sand
        const drift = U.smoothstep(0.60, 0.80, U.noise(i * 0.045 + seed, 9.9));    // sand drifting over the road
        const v = dist / (path.kind === "road" ? 12 : 8);
        for (const c of [[-(hw + fea), 0, 0.0], [-hw, 1, 0.12], [hw, 1, 0.88], [hw + fea, 0, 1.0]]) {
          const x = p.x + lx * c[0], z = p.z + lz * c[0];
          g.pos.push(x, W.heightAt(x, z) + lift, z); g.nor.push(0, 1, 0); g.uv.push(c[2], v);
          const shade = 0.9 + 0.2 * U.noise(x * 0.05, z * 0.05);
          g.col.push(shade, shade, shade, c[1] * (1 - 0.55 * drift));
        }
      }
      const base = rowStart;
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 3; k++) {
        const a = base + i * 4 + k, b = a + 1, c = a + 4, d = c + 1;
        for (const t of [[a, b, c], [b, d, c]]) {                                  // winding: face up (cross dotted with the up normal < 0 in Babylon)
          const P = g.pos, ux = P[t[1] * 3] - P[t[0] * 3], uz = P[t[1] * 3 + 2] - P[t[0] * 3 + 2], vx = P[t[2] * 3] - P[t[0] * 3], vz = P[t[2] * 3 + 2] - P[t[0] * 3 + 2];
          if (uz * vx - ux * vz > 0) g.idx.push(t[0], t[2], t[1]); else g.idx.push(t[0], t[1], t[2]);
        }
      }
    });
    for (const kind of ["road", "track"]) {
      const g = data[kind]; if (!g.pos.length) continue;
      const vd = new BABYLON.VertexData();
      vd.positions = g.pos; vd.normals = g.nor; vd.uvs = g.uv; vd.colors = g.col; vd.indices = g.idx;
      const mesh = new BABYLON.Mesh("roads_" + kind, scene);
      vd.applyToMesh(mesh); mesh.material = mats[kind]; mesh.hasVertexAlpha = true; mesh.isPickable = false;
      mesh.freezeWorldMatrix();
    }
  }

  return { generate, build, apply, weight, ready, paths };
})();
