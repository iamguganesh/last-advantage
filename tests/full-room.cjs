// Run server.py first. Each isolated browser context loads the actual game,
// with Babylon's NullEngine and no GPU rendering. Connect all before deploying.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  const room = "load" + Date.now(),
    clients = [],
    errors = [];
  async function join() {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on("pageerror", (e) => {
      if (!errors.length) console.log(e.stack);
      errors.push(e.message);
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", { value: 3 });
      HTMLCanvasElement.prototype.requestPointerLock = () => {};
      const Base = WebSocket;
      window.stats = { count: 0, sent: 0, bytes: 0 };
      window.WebSocket = class extends Base {
        constructor(...a) {
          super(...a);
          this.addEventListener("message", (e) => {
            const msg = JSON.parse(e.data);
            if (msg.slot !== undefined) stats.id = msg.slot;
            if (msg.list) {
              stats.count++;
              stats.bytes += e.data.length;
              stats.round = msg.round;
            }
          });
        }
        send(x) {
          stats.sent++;
          super.send(x);
        }
      };
    });
    await page.route("**/main.js", async (route) => {
      const r = await route.fetch();
      const src = (await r.text())
        .replace('new BABYLON.Engine(canvas, Game.device.tier === "high")', "new BABYLON.NullEngine()")
        .replace("scene.render();", "scene.activeCamera.computeWorldMatrix(true);")
        .replace("engine.runRenderLoop(() => {", "setInterval(() => {")
        .replace("    adapt(dt);", "    if(!Game.player.active){Game.network.update(dt);return;} adapt(dt);")
        .replace("engine.getDeltaTime() / 1000", "0.05")
        .replace("  });\n  window.addEventListener", "  },50);\n  window.addEventListener");
      await route.fulfill({ response: r, body: src });
    });
    await page.goto("http://localhost:8091/?room=" + room, { timeout: 120000 });
    await page.waitForFunction(() => stats.id !== undefined, null, { timeout: 20000 });
    clients.push(page);
  }
  try {
    await join();
    for (let wave = 0; wave < 8; wave++) {
      await Promise.all([join(), join(), join()]);
      console.log(clients.length, "joined");
    }
    const host = clients[0],
      guests = clients.slice(1);
    const all = (fn) => Promise.all(clients.map((p) => p.evaluate(fn)));
    const ids = await all(() => stats.id);
    assert.equal(new Set(ids).size, 25);
    await host.evaluate(() => document.querySelector("#deploy").click());
    await Promise.all(
      guests.map(async (p) => {
        await p.waitForFunction(() => !document.querySelector("#deploy").disabled);
        await p.evaluate(() => document.querySelector("#deploy").click());
      }),
    );
    await host.waitForFunction(() => Game.bots.list.filter((b) => b.remote).length === 24);
    const teams = await all(() => Game.teams.role);
    assert.equal(teams.filter((t) => t === "A").length, 20);
    assert.equal(teams.filter((t) => t === "B").length, 5);
    const rejected = await host.evaluate(
      (room) =>
        new Promise((resolve) => {
          const s = new WebSocket("ws://" + location.host + "/match/" + room);
          s.onclose = (e) => resolve(e.code);
          s.onmessage = () => {
            s.close();
            resolve(0);
          };
        }),
      room,
    );
    assert.equal(rejected, 1008);
    await all(() => {
      stats.count = stats.bytes = stats.sent = 0;
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    });
    // No render pass means no camera integration. Feed a distinct position per slot.
    await all(() => {
      if (stats.id) Game.scene.activeCamera.position.x += stats.id / 10;
    });
    const xs = await all(() => [stats.id, Game.scene.activeCamera.position.x]);
    await host.waitForFunction(
      (xs) => xs.every(([slot, x]) => !slot || Math.abs(Game.bots.list[slot - 1].x - x) < 0.01),
      xs,
    );
    const started = Date.now();
    await host.waitForTimeout(2000);
    await all(() => window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyW" })));
    await host.evaluate(() =>
      Game.destruction.blast(Game.buildings.list[0].meshes[0].sections[0].lo.clone(), "A", true),
    );
    await Promise.all(guests.map((p) => p.waitForFunction(() => Game.destruction.history.length === 1)));
    const damage = await all(() =>
      Game.buildings.list[0].meshes.reduce((n, m) => n + (m.sections || []).filter((a) => a.gone).length, 0),
    );
    assert.ok(damage[0] > 0 && damage.every((n) => n === damage[0]));
    await host.waitForTimeout(8000);
    const results = await all(() => ({ ...stats, active: Game.player.active }));
    console.log(
      "ms",
      Date.now() - started,
      "host packets",
      results[0].sent,
      "guest min/max",
      Math.min(...results.slice(1).map((s) => s.count)),
      Math.max(...results.slice(1).map((s) => s.count)),
      "guest bytes",
      results.reduce((a, s) => a + s.bytes, 0),
    );
    assert.ok(results.slice(1).every((s) => s.active && s.count > 20 && s.sent > 20));
    await host.evaluate(() => Game.teams.restart());
    await Promise.all(
      guests.map((p) => p.waitForFunction(() => stats.round === 1 && !Game.destruction.history.length)),
    );
    await guests[0].close();
    await host.waitForFunction(() => Game.bots.list.filter((b) => b.remote).length === 23);
    assert.deepEqual(errors, []);
    console.log("25-player test passed");
  } finally {
    await browser.close();
  }
})();
