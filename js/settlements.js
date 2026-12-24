/* settlements.js — the named places across the whole map (see Game.config.places in config.js).
   Each place uses its own mix of building types, so no two places look the same, e.g. place A = types 1,1,6,8 and place B = 2,3,4,7.
   Types: 1 Adobe house  2 Barracks  3 Watchtower  4 Warehouse  5 Bunker  6 Apartment block  7 Workshop  8 Store
   Buildings are put on flat ground, away from the roads, the camp, the base and the resource sites.
   A place with station: true gets a petrol station in front of its store (built by props.js, see Game.settlements.stations).
   On phones only part of each place is built (config quality.buildingScale). */
Game.settlements = (function () {
  const C = Game.config, HALF = C.map.half, K = Math.min(1, C.map.size / 2000);
  const placed = [];       // footprints { x, z, r } so scatter, rocks and vehicles keep out of buildings
  const places = [];       // for the on-screen name display
  const stations = [];     // stores that get a petrol station: { x, z, yaw, d }
  const fires = [];        // burning barrels (effects.js): { x, z }

  function blocked(x, z) {
    for (const p of placed) if (Math.hypot(x - p.x, z - p.z) < p.r) return true;
    return false;
  }

  function special(x, z, rad) { if(Game.world.padClearance(x,z,rad))return true;   // keep clear of the camp, the base and resource sites
    const W = Game.world;
    if (Math.hypot(x - W.teamASpawn.x, z - W.teamASpawn.z) < 95 + rad) return true;
    if (Math.hypot(x - W.teamBBase.x, z - W.teamBBase.z) < 170 * K + rad) return true;
    for (const s of W.sites) if (Math.hypot(x - s.x, z - s.z) < 55 + rad) return true;
    return false;
  }

  function onRoad(x, z, rad) {
    const R = Game.roads;
    if (!R || !R.ready()) return false;
    const m = rad * 0.8;
    return R.weight(x, z) > 0.02 || R.weight(x + m, z) > 0.02 || R.weight(x - m, z) > 0.02 || R.weight(x, z + m) > 0.02 || R.weight(x, z - m) > 0.02;
  }

  function findSpot(place, spec, rand) {
    const W = Game.world, rad = Math.hypot(spec.w, spec.d) / 2;
    for (let t = 0; t < 220; t++) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * place.radius;
      const x = place.x + Math.cos(a) * r, z = place.z + Math.sin(a) * r;
      if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 200 * K) continue;     // not near the edge walls
      if (Math.abs(z - W.canyonZ(x)) < 35) continue;                          // not in the dry riverbed
      if (special(x, z, rad) || onRoad(x, z, rad)) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + rad + 3)) continue;
      let lo = 1e9, hi = -1e9;                                                 // flat ground under the whole building
      for (const c of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const h = W.heightAt(x + c[0] * spec.w * 0.5, z + c[1] * spec.d * 0.5);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (hi - lo > 1.5) continue;
      return { x, z, rad };
    }
    return null;
  }

  // rubbish around a building: tyres, sacks, pallets and a sheet of scrap metal
  let _clutter = null;
  function clutter(spot, rand) {
    if (!_clutter) return;
    const put = (list, extra) => {
      const a = rand() * 6.283, r = spot.rad + 1.5 + rand() * 4, x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r;
      if (onRoad(x, z, 1)) return;
      list.push(Object.assign({ x, z, yaw: rand() * 6.283 }, extra));
    };
    if (rand() < 0.5) put(_clutter.tires, { n: 1 + Math.floor(rand() * 3) });
    if (rand() < 0.4) put(_clutter.sacks, {});
    if (rand() < 0.5) put(_clutter.pallets, {});
    if (rand() < 0.3) put(_clutter.scraps, {});
  }

  function init(scene) {
    const crates = [], barrels = [], tires = [], sacks = [], pallets = [], scraps = [];
    let count = 0, missed = 0;
    const scale = (C.quality || {}).buildingScale || 1;
    _clutter = { tires, sacks, pallets, scraps };
    C.places.forEach((pl, idx) => {
      const rand = Game.utils.rng(C.seed + 101 * (idx + 1));
      const place = { name: pl.name, x: pl.fx * HALF, z: pl.fz * HALF, radius: pl.radius };
      const baseYaw = rand() * Math.PI;                                        // buildings in a place face roughly the same way
      const keep = Math.max(1, Math.round(pl.types.length * scale));
      for (let ti = 0; ti < keep; ti++) {
        const typeId = pl.types[ti];
        const spec = Game.buildings.plan(typeId, rand);
        spec.ruin = Math.min(1, spec.ruin + (pl.ruinBoost || 0));
        const spot = findSpot(place, spec, rand);
        if (!spot) { missed++; console.warn("[Last Advantage] no flat spot for " + spec.name + " in " + pl.name); continue; }
        spec.x = spot.x; spec.z = spot.z; spec.yaw = baseYaw + (rand() - 0.5) * (pl.ruinBoost ? 1.2 : 0.5);
        Game.buildings.make(scene, spec);
        placed.push({ x: spot.x, z: spot.z, r: spot.rad + 4 });
        count++;
        if (pl.station && typeId === 8 && spec.ruin <= 0.4) stations.push({ x: spot.x, z: spot.z, yaw: spec.yaw, d: spec.d, w: spec.w, place: pl.name });
        for (let k = 0; k < 0; k++) {                                          // a few crates and barrels around each building                                         // a few crates and barrels around each building
          const a = rand() * 6.283, r = spot.rad + 1.5 + rand() * 3;
          const x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r;
          if (onRoad(x, z, 1)) continue;
          if (k < 2) crates.push({ x, z, s: 0.8 + rand() * 0.4, yaw: rand() * 3 }); else barrels.push({ x, z });
        }
        clutter(spot, rand);
      }
      places.push(place);
    });
    // burning barrels at some of the places, as if someone is still around
    for (let i = 0; i < places.length * 3 && fires.length < 8; i++) {
      const pl = places[(i * 7 + 3) % places.length], b = placed.find((p) => Math.hypot(p.x - pl.x, p.z - pl.z) < pl.radius + 10);
      if (!b || fires.some((f) => Math.hypot(f.x - b.x, f.z - b.z) < 150)) continue;
      const a = i * 2.1, x = b.x + Math.cos(a) * (b.r + 3), z = b.z + Math.sin(a) * (b.r + 3);
      if (!onRoad(x, z, 2) && Game.world.slopeAt(x, z) < 0.25) fires.push({ x, z });
    }
    // LONE BUILDINGS in the stretches of desert where nothing stands, so no part of the map feels empty
    {
      const rand = Game.utils.rng(C.seed + 777), lim = HALF - 220 * K, want = Math.round((scale < 1 ? 12 : 26) * Math.pow(C.map.size / 1500, 2));
      let lone = 0;
      for (let tries = 0; tries < 1200 && lone < want; tries++) {
        const x = (rand() * 2 - 1) * lim, z = (rand() * 2 - 1) * lim;
        if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 125)) continue;               // only where it is empty
        const spec = Game.buildings.plan([1, 1, 5, 7, 3, 4, 8, 1][Math.floor(rand() * 8)], rand);
        spec.ruin = Math.min(1, spec.ruin + rand() * 0.4);
        const spot = findSpot({ x, z, radius: 20 }, spec, rand);
        if (!spot) continue;
        spec.x = spot.x; spec.z = spot.z; spec.yaw = rand() * 6.283;
        Game.buildings.make(scene, spec);
        placed.push({ x: spot.x, z: spot.z, r: spot.rad + 4 });
        clutter(spot, rand); lone++; count++;
      }
    }

    // crates and barrels, merged into two meshes
    const kit = Game.buildings.kit, M = kit.materials(scene), group = kit.newGroup(M.props);
    for (const cr of crates) {
      const c = kit.makeCtx(cr.x, cr.z, cr.yaw, Math.floor(cr.x * 13 + cr.z * 7) + 3);
      kit.addBox(group, c, { x: 0, y: cr.s / 2, z: 0, w: cr.s, h: cr.s, d: cr.s, color: kit.COL.wood });
    }
    for (const b of barrels) {
      const c = kit.makeCtx(b.x, b.z, 0, Math.floor(b.x * 13 + b.z * 7) + 5, { rust: 0.5 });
      kit.addCyl(group, c, { x: 0, y: 0.5, z: 0, w: 0.7, h: 1, color: [0.38, 0.24, 0.18] });
    }
    const RUBBER = [0.06, 0.06, 0.06], SACK = [0.62, 0.55, 0.40], PAL = [0.52, 0.42, 0.28], SCRAP = [0.46, 0.34, 0.26];
    for (const t of tires) { const c = kit.makeCtx(t.x, t.z, t.yaw, Math.floor(Math.abs(t.x * 7 + t.z)) + 9); for (let i = 0; i < t.n; i++) kit.addCyl(group, c, { x: 0, y: 0.11 + i * 0.22, z: 0, w: 0.74, h: 0.22, color: RUBBER }); }
    for (const s of sacks) { const c = kit.makeCtx(s.x, s.z, s.yaw, Math.floor(Math.abs(s.x * 5 + s.z)) + 11); for (let i = 0; i < 4; i++) kit.addMound(group, c, { x: (i % 2) * 0.6, y: Math.floor(i / 2) * 0.28 - 0.05, z: (i % 3) * 0.3, w: 0.42, h: 0.30, d: 0.28, color: SACK }); }
    for (const p of pallets) { const c = kit.makeCtx(p.x, p.z, p.yaw, Math.floor(Math.abs(p.x * 3 + p.z)) + 13); kit.addBox(group, c, { x: 0, y: 0.08, z: 0, w: 1.2, h: 0.14, d: 0.8, color: PAL }); kit.addBox(group, c, { x: 0.3, y: 0.18, z: 0, w: 0.5, h: 0.08, d: 0.7, color: PAL, ry: 0.3 }); }
    for (const s of scraps) { const c = kit.makeCtx(s.x, s.z, s.yaw, Math.floor(Math.abs(s.x * 9 + s.z)) + 15, { rust: 0.8 }); kit.addBox(group, c, { x: 0, y: 0.55, z: 0, w: 1.7, h: 0.03, d: 1.1, color: SCRAP, rz: 0.55 }); }
    kit.commit(scene, { props: group }, { name: "props_crates" });
    console.log("[Last Advantage] settlements: " + count + " buildings in " + places.length + " places" + (missed ? " (" + missed + " could not be placed)" : ""));
  }
  return { init, blocked, places, stations, fires };
})();
