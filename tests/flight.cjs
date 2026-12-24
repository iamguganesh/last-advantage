const assert = require("node:assert/strict");
global.Game = {};
for (const name of ["jet", "helicopter", "flight"]) require("../js/" + name + ".js");
function run(jet, hz = 60) {
  const model = jet ? Game.jet : Game.helicopter;
  const p = { x: 0, y: 1.7, z: 0 },
    s = Game.flight.start(0);
  function fly(seconds, thrust, turn, lift, terrain = () => 0) {
    for (let i = 0; i < Math.round(seconds * hz); i++)
      Game.flight.step(s, p, model, jet, 1 / hz, thrust, turn, lift, terrain, 3000);
  }
  return { s, p, fly };
}
const j = run(true);
j.fly(2, 0, 0, 1);
assert.ok(j.s.height>8 && j.s.speed===0 && j.p.z===0,"vertical lift");
j.fly(1, 1, 0, 1);
assert.ok(!j.s.grounded && j.s.speed>0,"forward transition");
j.fly(3, 1, 0, 1);
assert.ok(j.s.height > 5 && j.s.speed > 40, "rotation");
j.fly(1, 1, 1, 0);
assert.ok(j.s.roll < 0 && j.s.yaw > 0, "banked turn");
j.s.speed = 16;
j.fly(0.25, 0, 0, 1);
assert.ok(!j.s.stall && j.s.vy>0,"lift fan re-engages");
const h = run(false);
h.fly(4, 0, 0, 1);
assert.ok(h.s.height > 10);
h.fly(6, 0, 0, 0);
const height = h.p.y;
h.fly(1, 0, 0, 0, () => 8);
assert.ok(Math.abs(height - h.p.y) < 0.1, "terrain must not lift the aircraft");
h.fly(2, 1, 0, 0);
const speed = h.s.speed;
h.fly(0.2, 0, 0, 0);
assert.ok(h.s.speed > 0 && h.s.speed < speed, "coasting");
const hard = run(false);
hard.s.grounded = false;
hard.p.y = 2;
hard.s.height = 0.3;
hard.s.vy = -18;
hard.fly(1 / 60, 0, 0, 0);
assert.ok(hard.s.damage >= 150 && hard.s.grounded, "hard impact");
const gentle = run(false);
gentle.s.grounded = false;
gentle.p.y = 1.72;
gentle.s.height = 0.02;
gentle.s.vy = -2;
gentle.fly(1 / 60, 0, 0, 0);
assert.ok(gentle.s.grounded && !gentle.s.damage, "soft touchdown");
for (const jet of [true, false]) {
  const [a, b] = [30, 120].map((fps) => {
    const craft = run(jet, fps);
    craft.fly(5, 1, 0, 1);
    craft.fly(1, 0.6, 0.5, 0);
    return craft.p;
  });
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.1, "frame-rate consistency");
}
console.log("Flight checks passed");
