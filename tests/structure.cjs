const assert = require("node:assert/strict");
const B = (global.BABYLON = require("../libs/babylon.js"));
const scene = new B.Scene(new B.NullEngine());
const V = B.Vector3;
global.Game = {
  world: { heightAt: () => 0 },
  device: { tier: "low" },
  audio: { sound() {} },
  buildings: { list: [] },
};
require("../js/destruction.js");
const d = Game.destruction;
d.init(scene);
// Two independent columns and roof panels on one material. An impact near
// the foot of one column should drop its roof beyond the blast radius.
function fixture(style, x) {
  const parts = [],
    pieces = [];
  for (const offset of [0, 10]) {
    for (const [y, w, h, slab] of [
      [1.5, 0.5, 3, false],
      [4.5, 0.5, 3, false],
      [6.15, 3, 0.3, true],
    ]) {
      const part = B.MeshBuilder.CreateBox("piece", { width: w, height: h, depth: w }, scene);
      part.position.set(x + offset, y, 0);
      part.computeWorldMatrix(true);
      pieces.push(part);
      const start = parts.length * 36;
      parts.push({ x: offset, z: 0, y, w, d: w, h, slab, structural: true, start, end: start + 36 });
    }
  }
  const mesh = B.Mesh.MergeMeshes(pieces, true, true);
  mesh.sections = parts;
  for (const part of parts) part.mesh = mesh;
  Game.buildings.list.push({ spec: { x, z: 0, w: 22, d: 4, style }, meshes: [mesh], baseY: 0 });
  return mesh;
}
const house = fixture("adobe", 0),
  bunker = fixture("concrete", 50);
const hit = (x) =>
  scene.pickWithRay(new B.Ray(new V(x, 1, -5), new V(0, 0, 1), 10), (m) => m === house || m === bunker).hit;
assert.ok(hit(0) && hit(10) && hit(50));
d.blast(new V(0, 0, 0), "B", true);
assert.ok(house.sections[2].gone && !house.sections[5].gone);
assert.ok(!hit(0) && hit(10));
assert.ok(scene.getMeshByName("fallingSection"));
d.blast(new V(50, 1, -3), "A", true);
assert.ok(hit(50), "concrete survives a glancing blast");
d.blast(new V(50, 1, -3), "A", true);
assert.ok(!hit(50), "damage accumulates");
for (let i = 0; i < 100; i++) d.update(0.025);
assert.ok(scene.getMeshByName("fallingSection").position.y >= 0);
d.reset();
assert.ok(hit(0) && hit(10) && hit(50));
assert.equal(scene.getMeshByName("fallingSection"), null);
assert.equal(d.history.length, 0);
console.log("Support, cumulative damage, collision and reset checks passed");
