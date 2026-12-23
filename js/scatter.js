/* scatter.js — fills the open desert with cacti, dry shrubs, dead trees and rocks.
   Uses "thin instances": thousands of copies drawn at almost the cost of one, so it stays fast in a browser.
   Each kind uses a simple placeholder shape until you put a real .glb in models/ and write its name in config.js (models: {...}).
   Change how many / where in the "kinds" list below. Counts are for a 1.5 km map and grow with map area. */
Game.scatter = (function () {
  const C = Game.config;

  function mat(scene, name, r, g, b) {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseColor = new BABYLON.Color3(r, g, b); m.specularColor = new BABYLON.Color3(0, 0, 0); return m;
  }
  const cyl = (scene, d, h, x, y, z, rz) => {
    const m = BABYLON.MeshBuilder.CreateCylinder("p", { diameter: d, height: h, tessellation: 8 }, scene);
    m.position.set(x, y, z); if (rz) m.rotation.z = rz; return m;
  };

  // ---- placeholder shapes, all 1 m tall ----
  function makeCactus(scene) {
    const parts = [cyl(scene, 0.2, 1, 0, 0.5, 0), cyl(scene, 0.12, 0.4, -0.24, 0.58, 0), cyl(scene, 0.12, 0.4, 0.24, 0.5, 0),
                   cyl(scene, 0.1, 0.24, -0.12, 0.38, 0, Math.PI / 2), cyl(scene, 0.1, 0.24, 0.12, 0.32, 0, Math.PI / 2)];
    const m = BABYLON.Mesh.MergeMeshes(parts, true); m.material = mat(scene, "cactusMat", 0.30, 0.45, 0.25); return m;
  }
  function makeShrub(scene) {                                          // dry thorny bush: thin sticks leaning out in all directions, no round shape
    const r = Game.utils.rng(5), parts = [];
    for (let i = 0; i < 13; i++) {
      const a = i / 13 * 6.283 + (r() - 0.5) * 0.5, t = 0.25 + r() * 0.55, L = 0.55 + r() * 0.45;
      const s = BABYLON.MeshBuilder.CreateCylinder("p", { diameterTop: 0.01, diameterBottom: 0.05 + r() * 0.03, height: L, tessellation: 5 }, scene);
      const ox = Math.sin(t) * L / 2, oy = Math.cos(t) * L / 2;
      s.rotation.z = -t; s.rotation.y = a;
      s.position.set(ox * Math.cos(a), oy, -ox * Math.sin(a));
      parts.push(s);
    }
    for (let i = 0; i < 4; i++) {                                      // low angular dead clump at the base
      const b = BABYLON.MeshBuilder.CreateBox("p", { width: 0.22 + r() * 0.15, height: 0.10 + r() * 0.08, depth: 0.2 + r() * 0.15 }, scene);
      b.position.set((r() - 0.5) * 0.3, 0.05, (r() - 0.5) * 0.3); b.rotation.y = r() * 3; parts.push(b);
    }
    const m = BABYLON.Mesh.MergeMeshes(parts, true); m.convertToFlatShadedMesh();
    m.material = mat(scene, "shrubMat", 0.42, 0.34, 0.22); return m;
  }
  function makeDeadTree(scene) {
    const t = BABYLON.MeshBuilder.CreateCylinder("p", { diameterTop: 0.05, diameterBottom: 0.14, height: 1, tessellation: 6 }, scene);
    t.position.y = 0.5;
    const parts = [t, cyl(scene, 0.04, 0.5, 0.15, 0.75, 0, -0.9), cyl(scene, 0.04, 0.45, -0.14, 0.65, 0, 0.9), cyl(scene, 0.03, 0.3, 0.05, 0.9, 0.1, -0.4)];
    const m = BABYLON.Mesh.MergeMeshes(parts, true); m.material = mat(scene, "deadTreeMat", 0.36, 0.31, 0.27); return m;
  }
  function makeRock(scene) {
    const s = BABYLON.MeshBuilder.CreateSphere("p", { diameter: 1, segments: 4 }, scene);
    s.scaling.set(1.3, 0.8, 1); s.position.y = 0.4;
    const m = BABYLON.Mesh.MergeMeshes([s], true); m.convertToFlatShadedMesh();
    m.material = mat(scene, "rockMat2", 0.5, 0.34, 0.25); return m;
  }

  // ---- what to scatter. open/canyon = chance to appear in open desert / inside the dry canyon ----
  const kinds = [
    { id: "shrub",    count: 900, size: [0.5, 1.2], slopeMax: 0.45, maxY: 70, open: 0.55, canyon: 1.0, shadow: false, make: makeShrub },
    { id: "cactus",   count: 220, size: [1.8, 4.5], slopeMax: 0.35, maxY: 60, open: 0.9,  canyon: 0.3, shadow: true,  make: makeCactus },
    { id: "deadTree", count: 90,  size: [2.5, 5],   slopeMax: 0.35, maxY: 60, open: 0.25, canyon: 1.0, shadow: true,  make: makeDeadTree },
    { id: "tree",     count: 12,  size: [4, 6],     slopeMax: 0.3,  maxY: 50, open: 0.3,  canyon: 0.8, shadow: false, make: makeDeadTree },
  ];

  function blocked(x, z) {   // keep camp, base and resource sites clear
    const W = Game.world, K = Math.min(1, C.map.size / 2000);
    if (Math.hypot(x - W.teamASpawn.x, z - W.teamASpawn.z) < 85) return true;
    if (Math.hypot(x - W.teamBBase.x, z - W.teamBBase.z) < 170 * K) return true;
    for (const s of W.sites) if (Math.hypot(x - s.x, z - s.z) < 45) return true;
    if (Game.settlements && Game.settlements.blocked(x, z)) return true;
    if (Game.roads && Game.roads.ready() && Game.roads.weight(x, z) > 0.02) return true;
    return false;
  }

  function fill(scene, kind, src, rand) {
    const W = Game.world, K = Math.min(1, C.map.size / 2000), S = C.map.size / 2000;
    const area = Math.pow(C.map.size / 1500, 2), want = Math.round(kind.count * area * (C.scatterDensity || 1));
    const lim = C.map.half - 170 * K - 25;
    const buf = new Float32Array(want * 16);
    let n = 0;
    for (let tries = 0; tries < want * 40 && n < want; tries++) {
      const x = (rand() * 2 - 1) * lim, z = (rand() * 2 - 1) * lim;
      if (blocked(x, z)) continue;
      const y = W.heightAt(x, z);
      if (y > kind.maxY || W.slopeAt(x, z) > kind.slopeMax) continue;
      const inCanyon = Math.abs(z - W.canyonZ(x)) < 90 * S;
      if (rand() > (inCanyon ? kind.canyon : kind.open)) continue;
      const s = kind.size[0] + rand() * (kind.size[1] - kind.size[0]);
      const sc = kind.id === "rock"
        ? new BABYLON.Vector3(s * (0.8 + rand() * 0.8), s * (0.6 + rand() * 0.5), s * (0.8 + rand() * 0.6))
        : new BABYLON.Vector3(s * (0.85 + rand() * 0.3), s, s * (0.85 + rand() * 0.3));
      BABYLON.Matrix.Compose(sc, BABYLON.Quaternion.RotationYawPitchRoll(rand() * 6.283, 0, 0),
                             new BABYLON.Vector3(x, y - 0.1 * s, z)).copyToArray(buf, n * 16);
      n++;
    }
    src.name = "scatter_" + kind.id;
    src.setEnabled(true); src.isPickable = false;
    src.metadata = { castShadow: kind.shadow };
    src.thinInstanceSetBuffer("matrix", buf.subarray(0, n * 16), 16, true);
    src.thinInstanceRefreshBoundingInfo(true);
    return n;
  }

  function init(scene) {
    if ((C.quality || {}).scatter === false) return;
    const t0 = performance.now();
    const rand = Game.utils.rng(C.seed + 31);
    let pending = kinds.length, total = 0;
    for (const kind of kinds) {
      const file = (C.models || {})[kind.id];
      const source = file ? Game.loader.load(file, 1).then((m) => m || kind.make(scene)) : Promise.resolve(kind.make(scene));
      source.then((src) => {
        total += fill(scene, kind, src, rand);
        if (--pending === 0) console.log("[Last Advantage] scattered " + total + " plants and rocks in " + Math.round(performance.now() - t0) + " ms");
      });
    }
  }
  return { init };
})();
