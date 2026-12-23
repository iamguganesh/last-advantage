/* main.js — starts the engine and runs every module. Almost never needs changes.
   Each module (file) can have init(scene) and update(dt). Add a new file's name to "modules" to plug it in. */
(function () {
  const canvas = document.getElementById("gameCanvas");
  const engine = new BABYLON.Engine(canvas, !Game.device.mobile);
  const scene = new BABYLON.Scene(engine);
  Game.canvas = canvas; Game.engine = engine; Game.scene = scene;
  engine.setHardwareScalingLevel((Game.config.quality || {}).scale || 1);   // phones render at lower resolution
  scene.skipPointerMovePicking = true;

  const t0 = performance.now();
  Game.world.build(scene);
  console.log("[Last Advantage] map built in " + Math.round(performance.now() - t0) + " ms");

  const modules = ["viewer", "zoneTeamA", "settlements", "rocks", "props", "player", "fparms", "bike", "teams", "weapons", "objects", "resources", "bikes",
  "helicopter", "jet", "destruction", "bots", "effects", "audio", "ui", "loader", "scatter", "grass", "shadows", "network", "minimap"];
  for (const name of modules) if (Game[name] && Game[name].init) Game[name].init(scene);

  let firstFrame = true;
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    for (const name of modules) if (Game[name] && Game[name].update) Game[name].update(dt);
    scene.render();
    if (firstFrame) { firstFrame = false; console.log("[Last Advantage] first frame drawn, total " + Math.round(performance.now()) + " ms since page opened"); }
  });
  window.addEventListener("resize", () => engine.resize());
})();
