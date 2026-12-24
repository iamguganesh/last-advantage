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

  const summit={x:200,z:530,y:0};
  const padClearance=(x,z,r)=>Math.hypot(x-summit.x,z-summit.z)<26+r;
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
    const edge=Math.max(Math.abs(x),Math.abs(z));
    if(edge>HALF-EDGE-55){
      const folds=U.fbm(x*.016,z*.016,4);
      h+=(64+125*folds)*U.smoothstep(HALF-EDGE-55*folds,HALF-15,edge);
    }
    return h;
  }

  // final ground height = base terrain, smoothed flat along roads (roads.js)
  function heightAt(x, z) {
    const h = baseHeightAt(x, z);
    const terrain=(Game.roads && Game.roads.ready()) ? Game.roads.apply(x,z,h) : h;
    const dx=x-summit.x,dz=z-summit.z;
    if(Math.abs(dx)>170||Math.abs(dz)>170)return terrain;
    const shoulder=154+14*Math.tanh(dx/40);
    return summit.y+(terrain-summit.y)*U.smoothstep(31,shoulder,Math.hypot(dx,dz));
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
    summit.y=rawHeight(teamBBase.x,teamBBase.z)+49;
    if (Game.roads) Game.roads.generate();          // plan and rasterise the road network before anything stands on the ground

    teamASpawn.y = heightAt(teamASpawn.x, teamASpawn.z);
    teamBBase.y = heightAt(teamBBase.x, teamBBase.z);
    for (const s of sites) s.y = heightAt(s.x, s.z);

    const rand = U.rng(C.seed + 1);
    bikeSpots.A = makeSpots(teamASpawn, 80 * S, 380 * S, C.bikes.spotsPerSide, rand);
    bikeSpots.B = makeSpots(teamBBase, 120 * S, 420 * S, C.bikes.spotsPerSide, rand);
  }

  // Sand and gravel photographs over terrain vertex colours. Tiles repeat; fog and mip-mapping hide the repeat.
  function build(scene) {
    prepare();
    const V = BABYLON.VertexBuffer;

    // Cool skylight balances sunlit earth and warm highlights.
    const haze = new BABYLON.Color3(.64,.73,.80);
    scene.clearColor = new BABYLON.Color4(haze.r, haze.g, haze.b, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
    // Leave the entire combat envelope clear on every device.
    scene.fogStart=420;
    scene.fogEnd=2650;
    scene.fogColor = haze;

    const hemi = new BABYLON.HemisphericLight("sky", new BABYLON.Vector3(0, 1, 0), scene);
    hemi.intensity = .72;
    hemi.diffuse = new BABYLON.Color3(.84,.91,1);
    hemi.groundColor = new BABYLON.Color3(.55,.50,.44);   // soft purple in the shadows
    hemi.specular = new BABYLON.Color3(0, 0, 0);

    const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-.79,-.75,.52), scene);   // low sun = long shadows
    sun.intensity = 1.25;
    sun.diffuse = new BABYLON.Color3(1,.92,.79);
    sun.specular = new BABYLON.Color3(.64,.60,.53);
    Game.sun = sun;   // later: shadows

    const tex=Game.surfaces.texture(scene,"sky.jpg");
    tex.anisotropicFilteringLevel=1; tex.vScale=-.84; tex.vOffset=.885;
    const skyMat = new BABYLON.StandardMaterial("skyMat", scene);
    skyMat.backFaceCulling = false; skyMat.disableLighting = true; skyMat.fogEnabled = false;
    skyMat.emissiveTexture = tex; skyMat.diffuseColor = new BABYLON.Color3(0, 0, 0); skyMat.specularColor = new BABYLON.Color3(0, 0, 0);
    const sky = BABYLON.MeshBuilder.CreateSphere("sky", { diameter: 6000, segments: 16 }, scene);
    sky.material = skyMat; sky.infiniteDistance = true; sky.isPickable = false;

    // A distant haze belt and three layered ridges hide the panorama's
    // lower edge. Sampling noise on a circle closes the seam at due north.
    const skyline=new BABYLON.DynamicTexture("mesa skyline",{width:2048,height:256},scene,true);
    const ctx=skyline.getContext(), veil=ctx.createLinearGradient(0,0,0,84);
    veil.addColorStop(0,"rgba(170,201,238,0)");
    veil.addColorStop(1,"#bbcee0");ctx.fillStyle=veil;ctx.fillRect(0,0,2048,256);
    for(const [k,color] of ["#879ab1","#788799","#646e7d"].entries()){
      ctx.beginPath();ctx.moveTo(0,256);
      for(let i=0;i<=2048;i++){
        const a=i*Math.PI/1024,x=13*Math.cos(a)+30*k,z=13*Math.sin(a);
        const ridges=U.fbm(x,z,6);
        ctx.lineTo(i,104+12*k-64*ridges-11*U.smoothstep(.54,.6,ridges));
      }
      ctx.lineTo(2048,256);ctx.fillStyle=color;ctx.fill();
    }
    const mist=ctx.createLinearGradient(0,53,0,127);
    mist.addColorStop(0,"rgba(220,202,179,0)");mist.addColorStop(1,"#8696a4");
    ctx.fillStyle=mist;ctx.fillRect(0,36,2048,220);
    skyline.hasAlpha=true;skyline.wrapV=BABYLON.Texture.CLAMP_ADDRESSMODE;skyline.update();
    const belt=BABYLON.MeshBuilder.CreateCylinder("skyRidge",{diameter:4800,height:1400,
      cap:BABYLON.Mesh.NO_CAP,tessellation:96},scene);
    const distant=new BABYLON.StandardMaterial("sunlit haze",scene);
    distant.disableLighting=true;distant.fogEnabled=false;distant.backFaceCulling=false;
    distant.emissiveTexture=skyline;distant.opacityTexture=skyline;
    belt.material=distant;belt.infiniteDistance=true;belt.isPickable=false;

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
      col.push(c[0] * v * .82, c[1] * v * .99, c[2] * v * 1.39, 1);
    }
    ground.setVerticesData(V.PositionKind, pos, true);
    ground.setVerticesData(V.NormalKind, nor, true);
    ground.setVerticesData(V.ColorKind, col, false);
    ground.refreshBoundingInfo();
    const mat=Game.surfaces.apply(new BABYLON.StandardMaterial("terrainMat",scene),"sandy_gravel_02",C.map.size/5,C.map.size/5,.49);
    mat.diffuseColor.set(.85,1.13,1.13); mat.diffuseTexture.level=1.41;
    // Combine close gravel with dunes on a different scale to hide the repeat.
    ground.material = mat;
    ground.checkCollisions = false;   // the player follows heightAt() instead; testing 45k triangles every frame would be slow

    // --- airstrip (placeholder) ---
    const strip = BABYLON.MeshBuilder.CreateGround("airstrip", { width: 400 * K, height: 30 * K }, scene);
    strip.position.set(teamBBase.x, teamBBase.y + 0.2, teamBBase.z);
    Game.surfaces.runway(scene,strip);
    Game.basin.pad(scene,summit);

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

  return { prepare, build, heightAt, baseHeightAt, slopeAt, slopeBaseAt, canyonZ, sites, bikeSpots, teamASpawn, teamBBase, summit, padClearance };
})();
