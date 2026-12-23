// Reproducible render workload, not a physical-device FPS benchmark.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: "Android Mobile",
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", { value: 3 });
      let seed = 37;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto("http://localhost:8090", { timeout: 120000 });
    const metrics = await page.evaluate(() => {
      Game.engine.stopRenderLoop();
      document.getElementById("deploy").click();
      Game.ui.update(0.016);
      const cam = Game.scene.activeCamera;
      const a = Game.world.teamASpawn;
      cam.position.set(a.x, a.y + 4, a.z);
      cam.rotation.set(0.05, 0.79, 0);
      Game.scene.render();
      return {
        touch: Game.ui.touch,
        tier: Game.device.tier,
        active: Game.player.active,
        pixels: Game.engine.getRenderWidth() * Game.engine.getRenderHeight(),
        meshes: Game.scene.getActiveMeshes().length,
        indices: Game.scene.getActiveIndices(),
        buttons: [...document.querySelectorAll("#laTouch *")].filter((el) => el.textContent === "FIRE").length,
      };
    });
    console.log(metrics);
    assert.ok(metrics.active && metrics.touch && metrics.tier === "low");
    assert.ok(metrics.meshes < 500 && metrics.indices < 3000000 && metrics.buttons === 1);
    await page.evaluate(() => {
      Game.teams.role = "B";
      Game.aircraft.reset("helicopter");
      Game.scene.activeCamera.position.copyFrom(Game.aircraft.position);
    });
    await page.locator(".laBtn.use").tap({ timeout: 60000 });
    assert.ok(await page.evaluate(() => Game.aircraft.flying));
    await page.locator(".laBtn.spr").tap();
    assert.ok(await page.evaluate(() => Game.ui.input.sprint));
    await page.locator(".laBtn.aim").tap();
    assert.ok(await page.evaluate(() => Game.ui.input.aim && !Game.ui.input.sprint));
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      Game.aircraft.update(0.05);
    });
    assert.ok(await page.evaluate(() => !Game.ui.input.aim));
    await page.getByRole("button", { name: "MISSILE", exact: true }).tap();
    assert.equal(
      await page.evaluate(() => {
        Game.aircraft.update(0.05);
        return Game.aircraft.missiles;
      }),
      2,
    );
    assert.deepEqual(errors, []);
    console.log("Mobile controls passed");
  } finally {
    await browser.close();
  }
})();
