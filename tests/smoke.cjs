// Start a local HTTP server on 8090 and run with Node and Playwright installed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader"]
  });
  try {
    const page = await browser.newPage({viewport:{width:720,height:440}});
    const errors = [];
    page.on("pageerror", e => {errors.push(e.message); console.error(e.stack)});
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", {value:2});
      HTMLCanvasElement.prototype.requestPointerLock = () => {};
    });
    await page.goto("http://localhost:8090");
    const results = await page.evaluate(() => {
      Game.engine.stopRenderLoop();
      document.getElementById("deploy").click();
      Game.ui.update(.016);
      const bots = Game.bots.list;
      const a = bots[0], b = bots.at(-1);
      const guns = Game.weapons.guns;
      const firstSite = Game.resources.site;
      const start = Game.weapons.status().ammo;
      const expectations = [
        Game.player.active, document.getElementById("brief").hidden, Game.device.tier === "low", bots.length === 24, guns.length === 5,
        start === (Game.teams.role === "B" ? 90 : 0),
        bots.every(o => o.ammo === (o.team === "B" ? 90 : 0))
      ];
      Object.assign(a, {x:guns[0].x,z:guns[0].z,y:guns[0].y});
      Game.bots.update(.05);
      expectations.push(a.ammo === 30, !Game.weapons.claimGun(0,bots[1]));
      Object.assign(b,{x:a.x+6,z:a.z,y:a.y,driver:false});
      a.driver = false;
      for(let i=0;i<70;i++) Game.bots.update(.05);
      expectations.push(a.ammo < 30 || b.ammo < 90, bots.every(o=>Number.isFinite(o.root.position.y)));
      const cam = Game.scene.activeCamera;
      const crate = Game.scene.getMeshByName("fieldCrate");
      cam.position.copyFrom(crate.position);
      cam.position.y += 1;
      cam.position.z -= 1.5;
      cam.rotation.set(0,0,0);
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
      expectations.push(Game.resources.site !== firstSite, Game.resources.stock === Game.config.supplyKits,
        bots.length === 24, guns.every(g=>!g.taken));
      return expectations;
    });
    assert.deepEqual(errors,[]);
    assert.ok(results.every(Boolean),JSON.stringify(results));
    console.log(results.length+" game checks passed");
  } finally { await browser.close(); }
})();
