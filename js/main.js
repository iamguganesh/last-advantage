/* main.js — starts the engine and runs every module. Almost never needs changes.
   Each module (file) can have init(scene) and update(dt). Add a new file's name to "modules" to plug it in. */
(function () {
  const canvas = document.getElementById("gameCanvas");
  const engine = new BABYLON.Engine(canvas, Game.device.tier === "high");
  const scene = new BABYLON.Scene(engine);
  Game.canvas = canvas; Game.engine = engine; Game.scene = scene;
  engine.setHardwareScalingLevel((Game.config.quality || {}).scale || 1);   // phones render at lower resolution
  scene.skipPointerMovePicking = true;

  const t0 = performance.now();
  Game.world.build(scene);
  console.log("[Last Advantage] map built in " + Math.round(performance.now() - t0) + " ms");

  const modules = ["viewer", "zoneTeamA", "settlements", "rocks", "props", "player", "fparms", "bike", "teams", "weapons", "objects", "resources",
  "helicopter", "jet", "destruction", "bots", "effects", "audio", "ui", "loader", "scatter", "grass", "shadows", "network", "minimap"];
  for (const name of modules) if (Game[name] && Game[name].init) Game[name].init(scene);

  // Allow slow frames to lower resolution quickly, recover only after sustained headroom.
  let seconds = 0, frames = 0, fastWindows = 0;
  const low = Game.device.tier === "low";
  function adapt(dt) {
    if (document.hidden || dt <= 0 || dt > 1) return;
    frames++;
    seconds += dt;
    if (seconds < 2) return;
    const fps = frames / seconds;
    seconds = frames = 0;
    fastWindows = fps > (low ? 38 : 55) ? fastWindows + 1 : 0;
    const current = engine.getHardwareScalingLevel();
    const step = fps < (low ? 26 : 40) ? .15 : fastWindows >= 3 ? -.1 : 0;
    if (!step) return;
    fastWindows = 0;
    const next = Math.max(low ? 1.2 : 1, Math.min(low ? 2 : 1.75, current + step));
    if (next !== current) engine.setHardwareScalingLevel(next);
  }

  let firstFrame = true;
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    adapt(dt);
    for (const name of modules) if (Game[name] && Game[name].update) Game[name].update(dt);
    scene.render();
    if (firstFrame) { firstFrame = false; console.log("[Last Advantage] first frame drawn, total " + Math.round(performance.now()) + " ms since page opened"); }
  });
  window.addEventListener("resize", () => engine.resize());
})();
