/* viewer.js — TEMPORARY free-fly camera + position display, so you can look around and tell me exactly where.
   Keys: drag = look, W/A/S/D = move, Q/E = down/up, Shift = fast,
         1 = Team A spawn, 2 = Team B base, 3 = overview, 4 = Team A camp from above,
         C = copy your position (x, z, grid cell, place name) so you can paste it in the chat.
   Will be deleted once player.js (real first-person walking) is written. */
Game.viewer = {
  init(scene) {
    const sp = Game.world.teamASpawn, sb = Game.world.teamBBase;
    const cam = new BABYLON.UniversalCamera("viewer", new BABYLON.Vector3(sp.x, sp.y + 2, sp.z), scene);
    cam.setTarget(new BABYLON.Vector3(0, sp.y, 0));
    cam.attachControl(Game.canvas, true);
    cam.keysUp = [87]; cam.keysDown = [83]; cam.keysLeft = [65]; cam.keysRight = [68];   // W S A D
    cam.keysUpward = [69]; cam.keysDownward = [81];                                       // E Q
    cam.speed = 0.25; cam.angularSensibility = 2500; cam.minZ = 0.3; cam.maxZ = 9000;
    scene.activeCamera = cam;
    this.cam = cam;

    // on-screen position display
    const hud = document.createElement("div");
    hud.style.cssText = "position:fixed;top:10px;right:10px;color:#fff;background:rgba(0,0,0,.55);padding:8px 12px;" +
                        "border-radius:6px;font:13px/1.5 monospace;text-align:right;white-space:pre";
    if (Game.config.debugMarkers) document.body.appendChild(hud);
    this.hud = hud; this.timer = 0;
    this.info = () => {
      const p = scene.activeCamera.position;
      return { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z),
               cell: Game.places.cellAt(p.x, p.z), place: Game.places.nameAt(p.x, p.z) || "open desert" };
    };

    const go = (x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); cam.setTarget(new BABYLON.Vector3(tx, ty, tz)); };
    window.addEventListener("keydown", (e) => {
      if (Game.player.active || Game.room) return;
      if (e.key === "Shift") cam.speed = 1.5;
      if (e.key === "1") go(sp.x, sp.y + 2, sp.z, 0, sp.y, 0);
      if (e.key === "2") go(sb.x, sb.y + 2, sb.z, 0, sb.y, 0);
      if (e.key === "3") { const k = Game.config.map.size / 2000; go(0, 900 * k, -1100 * k, 0, 0, 0); }
      if (e.key === "4") go(sp.x + 55, sp.y + 35, sp.z - 55, sp.x, sp.y, sp.z);
      if (e.key === "c" || e.key === "C") {
        const i = this.info();
        const text = "x: " + i.x + ", z: " + i.z + ", cell " + i.cell + ", near: " + i.place;
        console.log("[Last Advantage] " + text);
        if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
      }
    });
    window.addEventListener("keyup", (e) => { if (e.key === "Shift") cam.speed = 0.25; });
  },
  update(dt) {
    if (!Game.config.debugMarkers) return;
    this.hud.hidden = Game.player.active;
    if (this.hud.hidden) return;
    this.timer += dt;
    if (this.timer < 0.2) return;
    this.timer = 0;
    const i = this.info();
    this.hud.textContent = "x " + i.x + "   z " + i.z + "   height " + i.y + "\ncell " + i.cell + "\n" + i.place + "\n" + Math.round(Game.engine.getFps()) + " fps   " + Game.scene.getActiveMeshes().length + " meshes drawn\n[C] copy   [P] first person";
  }
};
