/* places.js — names and a grid for the map, so we can say exactly where we mean.
   GRID: 10 x 10 squares (250 m each on the 2.5 km map). Columns A-J go west -> east, rows 1-10 go south -> north.
         A1 = south-west corner (Team A side), J10 = north-east corner (Team B side).
   NAMES: add a new place in list() and it will show on screen when you are near it. */
Game.places = (function () {
  const C = Game.config, S = C.map.size / 2000, HALF = C.map.half, CELL = C.map.size / 10;

  function list() {
    const W = Game.world;
    const l = [
      {name:"Summit pad",x:W.summit.x,z:W.summit.z,r:32},
      { name: "Team A camp", x: W.teamASpawn.x, z: W.teamASpawn.z, r: 90 },
      { name: "Team B base", x: W.teamBBase.x, z: W.teamBBase.z, r: 220 },
      { name: "Mountain", x: -600 * S, z: 600 * S, r: 200 * S },
      { name: "Mesa One", x: 150 * S, z: 150 * S, r: 130 * S },
      { name: "Mesa Two", x: -300 * S, z: 250 * S, r: 110 * S }
    ];
    for (const s of W.sites) l.push({ name: s.name, x: s.x, z: s.z, r: 70 });
    if (Game.settlements) for (const p of Game.settlements.places) l.push({ name: p.name, x: p.x, z: p.z, r: p.radius + 30 });
    return l;
  }

  function nameAt(x, z) {
    if(Game.world.padClearance(x,z,8))return "Summit pad";
    let best = "", bestScore = 1;
    for (const p of list()) {
      const score = Math.hypot(x - p.x, z - p.z) / p.r;   // < 1 means inside the place
      if (score < bestScore) { bestScore = score; best = p.name; }
    }
    if (!best && Math.abs(z - Game.world.canyonZ(x)) < 60 * S) best = "Dry River canyon";
    return best;
  }

  function cellAt(x, z) {
    const c = Math.min(9, Math.max(0, Math.floor((x + HALF) / CELL)));
    const r = Math.min(9, Math.max(0, Math.floor((z + HALF) / CELL)));
    return "ABCDEFGHIJ"[c] + (r + 1);
  }
  return { list, nameAt, cellAt };
})();
