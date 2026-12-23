/* world.js — THE MAP. Desert valley (size is set in config.js).
   Everything else in the game asks this file "how high is the ground here?" via Game.world.heightAt(x, z).

   Layout (x = east/west, z = north/south, centre of map = 0,0):
   - Team A spawn : south-west, inside a winding canyon
   - Team B base  : north-east, flat dry salt plain with an airstrip
   - Canyon       : a winding dry riverbed running across the map
   - Mountain + 2 mesas for height, high rock walls around the edge
   - 4 possible resource sites (one will be chosen randomly each match, later, in resources.js)
   - 10 possible bike spots next to each team (2 chosen per side each match, later, in bikes.js)
*/
Game.world = (function () {
  const C = Game.config, U = Game.utils;
  const HALF = C.map.half;
  const S = C.map.size / 2000;     // the map was designed at 2 km; it is stretched by S (2.5 km -> 1.25, 1.5 km -> 0.75)
  const HS = Math.sqrt(S);         // hills/canyon get a little taller when stretched
  const K = Math.min(1, S);        // on small maps, flat areas and edge walls shrink too
  const EDGE = 170 * K;            // width of the rising rock wall at the map edge
  let ready = false;

  const teamASpawn = { x: C.teamA.spawn.x, y: 0, z: C.teamA.spawn.z };
  const teamBBase = { x: C.teamB.base.x, y: 0, z: C.teamB.base.z };

  // hills that rise out of the ground (flat top inside "inner", slopes down to "outer").
  // These numbers are in 2 km design units; they are stretched by S automatically.
  const bumps = [
    { x: -600, z: 600, height: 110, inner: 40, outer: 240 },   // mountain (bunker site on top)
    { x: 150, z: 150, height: 45, inner: 70, outer: 125 },     // mesa 1
    { x: -300, z: 250, height: 38, inner: 55, outer: 105 }     // mesa 2
  ];

  // possible resource locations (one is picked per match later)
  const sites = [
    { id: "bunker", name: "Cliff bunker", x: -600 * S, z: 600 * S, y: 0, color: [1, 0.85, 0.1] },
    { id: "mine", name: "Abandoned mine", x: -100 * S, z: 700 * S, y: 0, color: [1, 0.85, 0.1] },
    { id: "wreck", name: "Plane wreck", x: 250 * S, z: -600 * S, y: 0, color: [1, 0.85, 0.1] },
    { id: "tower", name: "Radio tower", x: 650 * S, z: -50 * S, y: 0, color: [1, 0.85, 0.1] }
  ];

  const bikeSpots = { A: [], B: [] };
  const zones = [];   // flat areas (spawn, base, site pads)

  // centre line of the winding dry riverbed (design units -> world metres)
  function canyonD(u) { return -450 + 250 * Math.sin(u * 0.0032 + 0.6) + 60 * Math.sin(u * 0.011 + 1); }
  function canyonZ(x) { return S * canyonD(x / S); }

  // ground height in design units (u, v) before flat areas and edge walls
  function rawHeightD(u, v) {
    let h = (U.fbm(u * 0.0015 + 10, v * 0.0015 + 10, 4) - 0.5) * 60;    // big rolling shapes
    const ridge = 1 - Math.abs(U.noise(u * 0.006, v * 0.006) * 2 - 1);
    h += ridge * ridge * 7;                                              // dunes
    h += U.noise(u * 0.05, v * 0.05) * 0.8;                              // small ripples
    const d = Math.abs(v - canyonD(u));
    h -= 22 * (1 - U.smoothstep(25, 130, d));                            // canyon
    for (const b of bumps) {
      const dd = Math.hypot(u - b.x, v - b.z);
      h += b.height * (1 - U.smoothstep(b.inner, b.outer, dd));
    }
    return h;
  }
  function rawHeight(x, z) { return HS * rawHeightD(x / S, z / S); }

  // final ground height. Use this everywhere.
  function baseHeightAt(x, z) {
    let h = rawHeight(x, z);
    for (const zn of zones) {
      const d = Math.hypot(x - zn.x, z - zn.z);
      const t = 1 - U.smoothstep(zn.radius, zn.radius + zn.blend, d);
      if (t > 0) h += (zn.h - h) * t;
    }
    h += 120 * U.smoothstep(HALF - EDGE, HALF - 20 * K, Math.max(Math.abs(x), Math.abs(z)));  // edge walls
    return h;
  }

  // final ground height = base terrain, smoothed flat along roads (roads.js)
  function heightAt(x, z) {
    const h = baseHeightAt(x, z);
    return (Game.roads && Game.roads.ready()) ? Game.roads.apply(x, z, h) : h;
  }
  function slopeBaseAt(x, z) {                    // slope before roads are cut in (used to plan the roads)
    const s = 3;
    const dx = (baseHeightAt(x + s, z) - baseHeightAt(x - s, z)) / (2 * s);
    const dz = (baseHeightAt(x, z + s) - baseHeightAt(x, z - s)) / (2 * s);
    return Math.hypot(dx, dz);
  }

  function slopeAt(x, z) {
    const s = 3;
    const dx = (heightAt(x + s, z) - heightAt(x - s, z)) / (2 * s);
    const dz = (heightAt(x, z + s) - heightAt(x, z - s)) / (2 * s);
    return Math.hypot(dx, dz);
  }

  function makeSpots(center, rMin, rMax, count, rand) {
    const out = [];
    for (let tries = 0; tries < 800 && out.length < count; tries++) {
      const a = rand() * Math.PI * 2, r = rMin + rand() * (rMax - rMin);
      const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
      if (Math.max(Math.abs(x), Math.abs(z)) > HALF - EDGE - 10) continue;   // not near the edge walls
      if (slopeAt(x, z) > 0.18) continue;                              // not on steep ground
      if (out.some(p => Math.hypot(p.x - x, p.z - z) < 40)) continue;  // not on top of each other
      out.push({ x, y: heightAt(x, z), z });
    }
    return out;
  }

  // works out flat areas, heights of key places and bike spots (no graphics needed)
  function prepare() {
    if (ready) return;
    ready = true;
    zones.push({ x: teamASpawn.x, z: teamASpawn.z, radius: 45, blend: 60 });
    zones.push({ x: teamBBase.x, z: teamBBase.z, radius: 200 * K, blend: 160 * K });
    for (const s of sites) zones.push({ x: s.x, z: s.z, radius: 30, blend: 25 });
    for (const zn of zones) zn.h = rawHeight(zn.x, zn.z);
    if (Game.roads) Game.roads.generate();          // plan and rasterise the road network before anything stands on the ground

    teamASpawn.y = heightAt(teamASpawn.x, teamASpawn.z);
    teamBBase.y = heightAt(teamBBase.x, teamBBase.z);
    for (const s of sites) s.y = heightAt(s.x, s.z);

    const rand = U.rng(C.seed + 1);
    bikeSpots.A = makeSpots(teamASpawn, 80 * S, 380 * S, C.bikes.spotsPerSide, rand);
    bikeSpots.B = makeSpots(teamBBase, 120 * S, 420 * S, C.bikes.spotsPerSide, rand);
  }

  // Sand surface, painted in code: fine grains (colour) + wind ripples (bump). Tiles repeat; fog and mip-mapping hide the repeat.
  function applySandTextures(scene, mat) {
    const TAU = 6.283185, anis = Game.device.tier === "low" ? 2 : 8;
    // fine grains: light, dark and mineral specks, slightly warm
    const GS = anis === 2 ? 256 : 512, gtex = new BABYLON.DynamicTexture("sandGrain", { width: GS, height: GS }, scene, true);
    const gctx = gtex.getContext(), gimg = gctx.createImageData(GS, GS), gr = U.rng(C.seed + 99);
    for (let i = 0; i < GS * GS; i++) {
      let v = 0.90 + (gr() - 0.5) * 0.16;
      // Seamless wind-sorted streaks and small pockets of darker mineral grains.
      const u = (i % GS) / GS, w = Math.floor(i / GS) / GS;
      const drift = Math.sin(TAU * (2*u + w)) * .18 + Math.sin(TAU * (u - 3*w)) * .09;
      const ridge = Math.cos(TAU * (6*u + drift));
      const pocket = Math.sin(TAU * (9*u + 7*w)) * Math.cos(TAU * (5*u - 11*w));
      v += .033 * ridge - .08 * Math.max(0, pocket - .35);
      const r = gr();
      if (r < 0.012) v *= 0.55; else if (r > 0.992) v = Math.min(1.1, v * 1.15);
      const o = i * 4;
      gimg.data[o] = Math.min(255, v * 255); gimg.data[o + 1] = Math.min(255, v * 0.985 * 255);
      gimg.data[o + 2] = Math.min(255, v * 0.955 * 255); gimg.data[o + 3] = 255;
    }
    gctx.putImageData(gimg, 0, 0); gtex.update();
    gtex.uScale = gtex.vScale = C.map.size / 3;            // one tile every 3 m
    gtex.anisotropicFilteringLevel = anis;

    // wind ripples: 24 across a 12 m tile, wobbly, with a gentle windward slope and a steep lee side, plus faint cross ripples
    const NS = GS, h = new Float32Array(NS * NS), nr = U.rng(C.seed + 123);
    for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
      const u = x / NS, v = y / NS;
      const warp = 0.30 * Math.sin(TAU * (2 * u + 3 * v) + 1.3) + 0.18 * Math.sin(TAU * (5 * u - 2 * v) + 0.4) + 0.10 * Math.sin(TAU * (9 * v + 4 * u));
      const p = 24 * u + warp, f = p - Math.floor(p);
      const rip = f < 0.7 ? Math.sin(f / 0.7 * 1.5708) : Math.cos((f - 0.7) / 0.3 * 1.5708);
      const q = 9 * v + 3 * u + 0.25 * Math.sin(TAU * (3 * u + 2 * v)), g = q - Math.floor(q);
      h[y * NS + x] = 0.55 * rip + 0.12 * (g < 0.5 ? g * 2 : 2 - g * 2) + 0.025 * nr();
    }
    const ntex = new BABYLON.DynamicTexture("sandNormal", { width: NS, height: NS }, scene, true);
    const nctx = ntex.getContext(), nimg = nctx.createImageData(NS, NS), STR = 10;
    const H = (x, y) => h[((y + NS) % NS) * NS + ((x + NS) % NS)];
    for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
      const nx = -(H(x + 1, y) - H(x - 1, y)) * STR, ny = -(H(x, y + 1) - H(x, y - 1)) * STR;
      const len = Math.sqrt(nx * nx + ny * ny + 1), o = (y * NS + x) * 4;
      nimg.data[o] = (nx / len * 0.5 + 0.5) * 255; nimg.data[o + 1] = (ny / len * 0.5 + 0.5) * 255;
      nimg.data[o + 2] = (1 / len * 0.5 + 0.5) * 255; nimg.data[o + 3] = 255;
    }
    nctx.putImageData(nimg, 0, 0); ntex.update();
    ntex.uScale = ntex.vScale = C.map.size / 12;           // one tile every 12 m
    ntex.anisotropicFilteringLevel = anis; ntex.level = 1.0;
    mat.diffuseTexture = gtex; mat.bumpTexture = ntex;
    mat.specularColor = new BABYLON.Color3(0.07, 0.065, 0.055); mat.specularPower = 40;   // faint sparkle on the sand
  }

  // draws the map
  function build(scene) {
    prepare();
    const V = BABYLON.VertexBuffer;

   // --- atmosphere: mid evening. Warm peach haze, low golden sun, soft purple shadows ---
    const haze = new BABYLON.Color3(0.88, 0.67, 0.48);
    scene.clearColor = new BABYLON.Color4(haze.r, haze.g, haze.b, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
    scene.fogDensity = Game.device.tier==="low" ? .00195 : Game.device.tier==="medium" ? .0016 : .0006;
    scene.fogColor = haze;

    const hemi = new BABYLON.HemisphericLight("sky", new BABYLON.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.58;
    hemi.diffuse = new BABYLON.Color3(1, 0.88, 0.78);
    hemi.groundColor = new BABYLON.Color3(0.42, 0.36, 0.46);   // soft purple in the shadows
    hemi.specular = new BABYLON.Color3(0, 0, 0);

    const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-0.8, -0.38, -0.45), scene);   // low sun = long shadows
    sun.intensity = 1.0;
    sun.diffuse = new BABYLON.Color3(1, 0.74, 0.45);
    sun.specular = new BABYLON.Color3(0, 0, 0);
    Game.sun = sun;   // later: shadows

    // --- sky dome with a gradient ---
    const tex = new BABYLON.DynamicTexture("skyTex", { width: 16, height: 256 }, scene, false);
    const ctx = tex.getContext();
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#4a6db0"); g.addColorStop(0.5, "#a9b6d0"); g.addColorStop(0.8, "#f0b988"); g.addColorStop(1, "#e2915b");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 256); tex.update();
    const skyMat = new BABYLON.StandardMaterial("skyMat", scene);
    skyMat.backFaceCulling = false; skyMat.disableLighting = true; skyMat.fogEnabled = false;
    skyMat.emissiveTexture = tex; skyMat.diffuseColor = new BABYLON.Color3(0, 0, 0); skyMat.specularColor = new BABYLON.Color3(0, 0, 0);
    const sky = BABYLON.MeshBuilder.CreateSphere("sky", { diameter: 6000, segments: 16 }, scene);
    sky.material = skyMat; sky.infiniteDistance = true; sky.isPickable = false;

    // --- terrain ---
    const ground = BABYLON.MeshBuilder.CreateGround("terrain",
      { width: C.map.size, height: C.map.size, subdivisions: C.map.resolution, updatable: true }, scene);
    const pos = ground.getVerticesData(V.PositionKind);
    for (let i = 0; i < pos.length; i += 3) pos[i + 1] = heightAt(pos[i], pos[i + 2]);
    const nor = [];
    BABYLON.VertexData.ComputeNormals(pos, ground.getIndices(), nor);

      // colours: sand in 3 tones, gravel patches, layered orange rock on slopes, pale dry cracked riverbed, pale salt plain near Team B.
    // Dips are a little darker and ridges a little lighter (cheap ambient occlusion), which makes dunes read as dunes.
    const SAND_A = [0.86, 0.74, 0.56], SAND_B = [0.76, 0.62, 0.45], SAND_C = [0.91, 0.81, 0.63];
    const ROCK_DARK = [0.42, 0.28, 0.22];
    const STRATA = [[0.72, 0.44, 0.28], [0.60, 0.36, 0.26], [0.79, 0.56, 0.37], [0.50, 0.32, 0.24]];
    const RIVER = [0.64, 0.52, 0.40], RIVER_DRY = [0.76, 0.66, 0.52], GRAVEL = [0.56, 0.51, 0.45], SALT = [0.92, 0.90, 0.84];
    const NV = C.map.resolution + 1;
    const col = [];
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2], vi = i / 3;
      const slope = 1 - nor[i + 1];
      const streak = U.noise(x * 0.004 + 7, z * 0.03 + 3);                       // long streaks along the wind direction
      const broad = U.fbm(x * 0.01 + 50, z * 0.01 + 50, 3);
      let c = U.mixColor(SAND_A, SAND_B, 0.6 * broad + 0.4 * streak);
      c = U.mixColor(c, SAND_C, 0.45 * U.smoothstep(0.55, 0.8, U.noise(x * 0.006 + 90, z * 0.006 + 20)));   // pale bleached sand patches
      c = U.mixColor(c, GRAVEL, 0.55 * U.smoothstep(0.60, 0.78, U.noise(x * 0.018 + 200, z * 0.018 + 70)));  // gravel patches
      const dR = Math.abs(z - canyonZ(x));
      c = U.mixColor(c, RIVER, 1 - U.smoothstep(15 * S, 70 * S, dR));
      c = U.mixColor(c, RIVER_DRY, (1 - U.smoothstep(4 * S, 30 * S, dR)) * (0.35 + 0.65 * U.smoothstep(0.45, 0.7, U.noise(x * 0.05, z * 0.05))));   // dry cracked clay in the riverbed
      const rock = U.smoothstep(0.10, 0.35, slope);
      const band = y / 6 + 1.4 * (U.noise(x * 0.02 + 5, z * 0.02 + 5) - 0.5), bi = Math.floor(band), f = band - bi;      // rock layers
      const layer = U.mixColor(STRATA[((bi % 4) + 4) % 4], STRATA[(((bi + 1) % 4) + 4) % 4], U.smoothstep(0.7, 1, f));
      c = U.mixColor(c, layer, rock);
      c = U.mixColor(c, ROCK_DARK, rock * U.smoothstep(30, 110, y) * 0.8);
      const salt = 1 - U.smoothstep(150 * K, 260 * K, Math.hypot(x - teamBBase.x, z - teamBBase.z));
      c = U.mixColor(c, SALT, salt * (1 - rock));
      let ao = 1;
      const row = Math.floor(vi / NV), cl = vi % NV;
      if (row > 0 && row < NV - 1 && cl > 0 && cl < NV - 1) {
        const around = (pos[(vi - 1) * 3 + 1] + pos[(vi + 1) * 3 + 1] + pos[(vi - NV) * 3 + 1] + pos[(vi + NV) * 3 + 1]) / 4;
        ao = 1 - Math.max(-0.08, Math.min(0.2, (around - y) * 0.09));
      }
      const v = ao * (0.97 + 0.06 * U.noise(x * 0.05, z * 0.05));
      col.push(c[0] * v, c[1] * v, c[2] * v, 1);
    }
    ground.setVerticesData(V.PositionKind, pos, true);
    ground.setVerticesData(V.NormalKind, nor, true);
    ground.setVerticesData(V.ColorKind, col, false);
    ground.refreshBoundingInfo();
    const mat = new BABYLON.StandardMaterial("terrainMat", scene);
    mat.diffuseColor = new BABYLON.Color3(1, 1, 1);
    mat.specularColor = new BABYLON.Color3(0, 0, 0);
    applySandTextures(scene, mat);
    ground.material = mat;
    ground.checkCollisions = false;   // the player follows heightAt() instead; testing 45k triangles every frame would be slow

    // --- airstrip (placeholder) ---
    const strip = BABYLON.MeshBuilder.CreateGround("airstrip", { width: 400 * K, height: 30 * K }, scene);
    strip.position.set(teamBBase.x, teamBBase.y + 0.2, teamBBase.z);
    const stripMat = new BABYLON.StandardMaterial("stripMat", scene);
    stripMat.diffuseColor = new BABYLON.Color3(0.25, 0.25, 0.27);
    stripMat.specularColor = new BABYLON.Color3(0, 0, 0);
    strip.material = stripMat;

    // --- debug markers (turn off in config.js) ---
    if (C.debugMarkers) {
      const marker = (name, x, y, z, w, h, color) => {
        const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: w }, scene);
        m.position.set(x, y + h / 2, z);
        const mm = new BABYLON.StandardMaterial(name + "Mat", scene);
        mm.disableLighting = true; mm.emissiveColor = new BABYLON.Color3(color[0], color[1], color[2]);
        m.material = mm; m.isPickable = false;
      };
      marker("markerTeamA", teamASpawn.x, teamASpawn.y, teamASpawn.z, 6, 40, [0, 0.9, 1]);
      marker("markerTeamB", teamBBase.x, teamBBase.y, teamBBase.z, 6, 40, [1, 0.15, 0.15]);
      for (const s of sites) marker("site_" + s.id, s.x, s.y, s.z, 5, 30, s.color);
      bikeSpots.A.forEach((p, i) => marker("bikeA" + i, p.x, p.y, p.z, 1.5, 1.5, [0, 0.9, 1]));
      bikeSpots.B.forEach((p, i) => marker("bikeB" + i, p.x, p.y, p.z, 1.5, 1.5, [1, 0.15, 0.15]));
    }
    if (Game.roads) Game.roads.build(scene);       // the road surface meshes
  }

  return { prepare, build, heightAt, baseHeightAt, slopeAt, slopeBaseAt, canyonZ, sites, bikeSpots, teamASpawn, teamBBase };
})();
