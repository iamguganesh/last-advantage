/* shadows.js — sun shadows near the player (cascaded shadows: sharp up close, cheaper far away).
   Turn off or shorten in config.js: quality: { shadows: false } or shadowDistance: 100 — if the game feels slow.
   Other files can make a mesh cast a shadow with Game.shadows.add(mesh). */
Game.shadows = (function () {
  let gen = null;
  function add(mesh) { if (!mesh) return; mesh.receiveShadows = true; if (gen) gen.addShadowCaster(mesh); }

  function init(scene) {
    const Q = Game.config.quality || {};
    if (!Q.shadows) return;
    const sun = Game.sun, cam = scene.activeCamera;
    if (!sun || !cam) { console.warn("[Last Advantage] shadows skipped: no sun or camera yet"); return; }
    try {
      const g = new BABYLON.CascadedShadowGenerator(2048, sun)   // follows whichever camera is active;
      g.numCascades = 3;
      g.shadowMaxZ = Math.min(Q.shadowDistance || 180, cam.maxZ);
      g.stabilizeCascades = true;
      g.cascadeBlendPercentage = 0.1;
      g.filter = BABYLON.ShadowGenerator.FILTER_PCF;
      g.depthClamp = true;
      g.bias = 0.005; g.normalBias = 0.02;
      gen = g;
    } catch (e) { console.warn("[Last Advantage] shadows could not start", e); return; }

    for (const m of scene.meshes) {
      if (m.name !== "sky") m.receiveShadows = true;
      if (/^(campWall|campTent|crate|barrel|rock)$/.test(m.name) || (m.metadata && m.metadata.castShadow)) gen.addShadowCaster(m);
    }
  }
  return { init, add };
})();
