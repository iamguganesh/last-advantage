// Start a local HTTP server on 8090 and run with Node and Playwright installed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 720, height: 440 } });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.stack);
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", { value: 2 });
      HTMLCanvasElement.prototype.requestPointerLock = () => {};
    });
    await page.goto("http://localhost:8090");
    const results = await page.evaluate(() => {
      Game.engine.stopRenderLoop();
      document.getElementById("deploy").click();
      Game.ui.update(0.016);
      const bots = Game.bots.list;
      const a = bots[0],
        b = bots.at(-1);
      const guns = Game.weapons.guns;
      const firstSite = Game.resources.site;
      const start = Game.weapons.status().ammo;
      const expectations = [
        Game.player.active,
        document.getElementById("brief").hidden,
        Game.device.tier === "low",
        bots.length === 24,
        guns.length === 5,
        start === (Game.teams.role === "B" ? 90 : 0),
        bots.every((o) => o.ammo === (o.team === "B" ? 90 : 0)),
      ];
      Object.assign(a, { x: guns[0].x, z: guns[0].z, y: guns[0].y });
      Game.bots.update(0.05);
      expectations.push(a.ammo === 30, !Game.weapons.claimGun(0, bots[1]));
      Object.assign(b, { x: a.x + 6, z: a.z, y: a.y, driver: false });
      a.driver = false;
      for (let i = 0; i < 70; i++) Game.bots.update(0.05);
      expectations.push(
        a.ammo < 30 || b.ammo < 90,
        bots.every((o) => Number.isFinite(o.root.position.y)),
      );
      const cam = Game.scene.activeCamera;
      const crate = Game.scene.getMeshByName("fieldCrate");
      cam.position.copyFrom(crate.position);
      cam.position.y += 1;
      cam.position.z -= 1.5;
      cam.rotation.set(0, 0, 0);
      Game.objects.interact(cam);
      expectations.push(Game.objects.carrying && !crate.checkCollisions);
      cam.position.x += 2;
      Game.objects.interact(cam);
      expectations.push(!Game.objects.carrying && crate.checkCollisions);
      Game.resources.take(firstSite);
      expectations.push(Game.resources.stock < Game.config.supplyKits);
      while (Game.resources.stock) Game.resources.take(firstSite);
      expectations.push(!Game.resources.take(firstSite));
      Game.teams.restart();
      expectations.push(
        Game.resources.site !== firstSite,
        Game.resources.stock === Game.config.supplyKits,
        bots.length === 24,
        guns.every((g) => !g.taken),
      );
      const air = Game.aircraft,
        role = Game.teams.role;
      Game.teams.role = "B";
      for (const type of ["helicopter", "jet"]) {
        air.reset(type);
        const gear = Game.scene.getTransformNodeByName("landing gear");
        if(type==="jet") expectations.push(gear.isEnabled(), gear.getChildMeshes().length>0);
        expectations.push(Math.hypot(air.position.x-Game.world.teamBBase.x,air.position.z-Game.world.teamBBase.z)>200,air.position.y>Game.world.teamBBase.y+40);
        cam.position.copyFrom(air.position);
        expectations.push(air.interact(cam), air.flying, air.missiles === (type === "jet" ? 2 : 3));
        const press = (code) => window.dispatchEvent(new KeyboardEvent("keydown", { code }));
        press("Space");
        for(let i=0;i<40;i++)Game.player.update(.05);
        expectations.push(air.position.y>Game.world.summit.y+4,air.speed<.01);
        press("KeyW");
        for (let i = 0; i < (type === "jet" ? 76 : 44); i++) Game.player.update(0.05);
        expectations.push(air.speed > 0, air.position.y > Game.world.teamBBase.y + 4);
        if(type==="helicopter") expectations.push(Game.scene.getTransformNodeByName("rotor").rotation.y>0,Game.scene.getTransformNodeByName("tail hub").rotation.x>0);
        else {
          for(let i=0;i<24;i++) Game.player.update(.05);
          expectations.push(!gear.isEnabled());
        }
        const count = air.missiles;
        press("KeyR");
        air.update(0.05);
        expectations.push(air.missiles === count - 1);
        for (const code of ["Space", "KeyW"]) window.dispatchEvent(new KeyboardEvent("keyup", { code }));
        for (let i = 0; i < count; i++) {
          for (let t = 0; t < 25; t++) air.update(0.05);
          press("KeyR");
          air.update(0.05);
        }
        expectations.push(air.missiles === 0);
        air.leave();
      }
      air.reset("helicopter");
      Game.teams.role = "A";
      const site = Game.resources.site;
      cam.position.set(site.x - 3.8, site.y + 1.7, site.z);
      expectations.push(Game.resources.interact(cam), Game.resources.heavy);
      Game.resources.spend();
      expectations.push(!Game.resources.interact(cam), !Game.resources.heavy);
      const wall = Game.buildings.list[0].meshes.find((m) => m.name === "b_walls");
      const before = wall.getTotalIndices();
      const point = wall.sections[0].lo.clone();
      Game.destruction.blast(point, "A");
      expectations.push(!wall.isEnabled() || wall.getTotalIndices() < before);
      Game.destruction.reset();
      expectations.push(wall.isEnabled() && wall.getTotalIndices() === before);
      const launch = point.add(new BABYLON.Vector3(0, 3, 0));
      air.fire(launch, new BABYLON.Vector3(0, -1, 0), "B", null);
      for (let i = 0; i < 4; i++) air.update(0.05);
      expectations.push(Game.destruction.history.length > 0);
      const startPos = air.position.clone();
      air.fire(startPos.add(new BABYLON.Vector3(0, 16, 0)), new BABYLON.Vector3(0, -1, 0), "A", air);
      for (let i = 0; i < 6; i++) air.update(0.05);
      expectations.push(air.hp === 0);
      Game.teams.role = role;
      return expectations;
    });
    assert.deepEqual(errors, []);
    assert.ok(results.every(Boolean), JSON.stringify(results));
    console.log(results.length + " game checks passed");
  } finally {
    await browser.close();
  }
})();
