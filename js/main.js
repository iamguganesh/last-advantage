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
  "aircraft", "destruction", "bots", "effects", "audio", "ui", "loader", "scatter", "chunks", "basin", "grass", "shadows", "armory", "network", "minimap", "contacts"];
  for (const name of modules) if (Game[name] && Game[name].init) Game[name].init(scene);

  // Allow slow frames to lower resolution quickly, recover only after sustained headroom.
  let seconds = 0, frames = 0, fastWindows = 0;
  const low = Game.device.tier === "low";
  const mobile=Game.device.mobile;
  // Budget pixels on large tablets while preserving legibility on small phones.
  function limits() {
    const preset=Game.settings?.profile();
    const pixels=window.innerWidth*window.innerHeight;
    const dpr=window.devicePixelRatio||1;
    if(preset){
      const min=Math.max(preset.scale,Math.sqrt(pixels/preset.pixels));
      // Preserve the selected quality even during sustained load.
      return [min, Math.min(min*1.32,Math.max(min,mobile?1.25:1.65))];
    }
    if(!mobile)return [low?1.2:1,low?1.7:1.5];
    const min=Math.max(1/dpr,low ? .84 : .68,Math.sqrt(pixels/(low?580000:1050000)));
    return [min,Math.max(min,Math.min(low?1.18:1.04,window.innerHeight/340))];
  }
  function fitScreen() {
    const [min,max]=limits();
    engine.setHardwareScalingLevel(Math.max(min,Math.min(max,engine.getHardwareScalingLevel())));
  }
  Game.fitDisplay=()=>{
    engine.setHardwareScalingLevel(limits()[0]);
    if(mobile)fitScreen();
    seconds=frames=fastWindows=0;
  };
  if(Game.settings)Game.settings.init(scene);
  else if(mobile)fitScreen();
  function adapt(dt) {
    if ((Game.player && !Game.player.active) || document.hidden || dt <= 0 || dt > 1) return;
    frames++;
    seconds += dt;
    if (seconds < 2) return;
    const fps = frames / seconds;
    seconds = frames = 0;
    fastWindows = fps > (low ? 32 : 48) ? fastWindows + 1 : 0;
    const current = engine.getHardwareScalingLevel();
    const step = fps < (low ? 24 : 31) ? .1 : fastWindows >= 3 ? -.1 : 0;
    if (!step) return;
    fastWindows = 0;
    const [min,max]=limits();
    const next = Math.max(min, Math.min(max, current + step));
    if (next !== current) engine.setHardwareScalingLevel(next);
  }

  let firstFrame = true;
  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    adapt(dt);
    for (const name of modules) if (Game[name] && Game[name].update) Game[name].update(dt);
    if(Game.armory?.render())return;
    if(!firstFrame && !Game.player?.active && !document.getElementById("brief")?.classList.contains("viewer"))return;
    scene.render();
    if (firstFrame) { firstFrame = false; console.log("[Last Advantage] first frame drawn, total " + Math.round(performance.now()) + " ms since page opened"); }
  });
  window.addEventListener("resize", () => {if(mobile||Game.settings?.profile())fitScreen();engine.resize();});
})();
