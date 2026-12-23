// Run python server.py first. Skip GPU rendering to run two real simulations in CI.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader"],
  });
  const errors = [];
  const room = "test" + Date.now();
  async function connect() {
    const page = await browser.newPage({ viewport: { width: 600, height: 360 } });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.stack);
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", { value: 2 });
      HTMLCanvasElement.prototype.requestPointerLock = () => {};
    });
    await page.route("**/main.js", async (route) => {
      const resp = await route.fetch();
      await route.fulfill({
        response: resp,
        body: (await resp.text()).replace("scene.render();", "scene.activeCamera.computeWorldMatrix(true);"),
      });
    });
    await page.goto("http://localhost:8091/?room=" + room, { timeout: 90000 });
    await page.waitForFunction(() => !document.querySelector("#deploy").disabled, null, { timeout: 45000 });
    await page.evaluate(() => document.querySelector("#deploy").click());
    return page;
  }
  try {
    const host = await connect();
    const guest = await connect();
    assert.equal(await host.evaluate(() => Game.teams.role), "B");
    assert.equal(await guest.evaluate(() => Game.teams.role), "A");
    await host.waitForFunction(() => Game.bots.list[0].remote);
    await guest.evaluate(() => {
      const p=document.getElementById("preset");
      p.value="low";p.dispatchEvent(new Event("change"));
      Game.ui.input.aim=true;
    });
    await host.waitForFunction(()=>Game.bots.list[0].aim>.5);
    await guest.evaluate(() => {
      Game.ui.input.aim=false;
      Game.player.toggleBike();
    });
    await guest.waitForFunction(()=>!!Game.bike.riding);
    await host.waitForFunction(()=>Game.bots.list[0].seated);
    const start=await host.evaluate(()=>Game.bike.list.find(b=>b.remoteSlot===1).s.x);
    await guest.keyboard.down("w");
    await host.waitForFunction(x=>Math.abs(Game.bike.list.find(b=>b.remoteSlot===1).s.x-x)>.15,start);
    await guest.keyboard.up("w");
    await guest.evaluate(()=>Game.player.toggleBike());
    await guest.waitForFunction(()=>!Game.bike.riding);
    assert.ok(await host.evaluate(()=>!Game.bike.list.some(b=>b.remoteSlot)));
    await guest.evaluate(() => {
      const c = Game.objects.crates[0].box.position;
      Game.scene.activeCamera.position.set(c.x, c.y + 1, c.z - 1.5);
      Game.player.interact();
    });
    await guest.waitForFunction(() => Game.network.holding);
    await guest.evaluate(() => {
      const p = Game.world.teamASpawn;
      Game.scene.activeCamera.position.set(p.x, p.y + 1.7, p.z);
      Game.player.interact();
    });
    await guest.waitForFunction(() => !Game.network.holding);
    const point = await host.evaluate(() => Game.resources.site);
    await guest.evaluate((s) => {
      Game.scene.activeCamera.position.set(s.x - 3.8, s.y + 1.7, s.z);
      Game.player.interact();
    }, point);
    await guest.waitForFunction(() => Game.resources.heavy);
    assert.equal(await host.evaluate(() => Game.resources.available), false);
    await guest.evaluate(() => {
      const a = Game.aircraft.position;
      Game.scene.activeCamera.position.set(a.x, a.y, a.z - 12);
      Game.player.face(0);
      Game.player.update(0.016);
      Game.scene.activeCamera.rotation.set(0, 0, 0);
      Game.scene.activeCamera.computeWorldMatrix(true);
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR" }));
      Game.aircraft.update(0.016);
      Game.network.update(0.08);
    });
    await guest.waitForFunction(() => Game.aircraft.hp === 0);
    await host.evaluate(() => Game.teams.restart());
    await guest.waitForFunction(() => Game.aircraft.hp === 150 && !Game.resources.heavy);
    await guest.close();
    await host.waitForFunction(() => !Game.bots.list[0].remote);
    assert.deepEqual(errors, []);
    console.log("Two-client room passed");
  } finally {
    await browser.close();
  }
})();
