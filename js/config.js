/* config.js — every number you may want to tweak lives here. */
window.Game = {};
Game.room = new URLSearchParams(window.location?.search || "").get("room");

// phones/tablets get lighter settings automatically
Game.device = {
  mobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform))
};

const limited = navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4;
Game.device.tier = limited ? "low" : Game.device.mobile ? "medium" : "high";

Game.config = {
  seed: 7,                       // same seed = same map every time (one fixed map)
  debugMarkers: false,            // show coloured markers for spawns, sites, bike spots

  map: { size: 1500, half: 750, resolution: limited || Game.device.mobile ? 150 : 250 },   // grid of the ground (250 = about 6 m squares)   // 1.5 km x 1.5 km prototype map, 150x150 grid (10 m squares)

  teamA: { spawn: { x: -488, z: -518 }, players: 20, guns: 5, gunRounds: 30 },
  teamB: { base: { x: 450, z: 450 }, players: 5, gunRounds: 90 },

  bikes: { total: 6, perSide: 3, spotsPerSide: 10, debugBike: false },   // 2 bikes per side as designed; debugBike adds 1 extra at the camp (turn off for real matches)  // 2 per side picked from 10 possible spots
  // Named places (settlements). fx/fz = position from -1 to 1 across the half-map, radius = how far buildings spread, types = which
  // building types stand there (see buildings.js: 1 house 2 barracks 3 watchtower 4 warehouse 5 bunker 6 apartments 7 workshop 8 store).
  // station: true = a petrol station canopy and pumps are built in front of its store. Roads connect all of these.
  places: [
    { name: "Dry River Village", fx: -0.35, fz: -0.45, radius: 80, types: [1, 1, 6, 8] },
    { name: "Roadside Outpost",  fx: -0.16, fz: -0.23, radius: 80, types: [2, 3, 4, 7] },
    { name: "Pump Station",      fx: 0.01,  fz: -0.44, radius: 75, types: [4, 5, 3, 7] },
    { name: "West Ruins",        fx: -0.56, fz: -0.15, radius: 70, types: [6, 5, 1], ruinBoost: 0.45 },
    { name: "Central Crossing",  fx: -0.04, fz: -0.06, radius: 85, types: [6, 4, 3, 8, 1] },
    { name: "Mesa Village",      fx: 0.04,  fz: 0.14,  radius: 75, types: [1, 6, 5, 1] },
    { name: "Salt Flats Depot",  fx: 0.62,  fz: 0.12,  radius: 85, types: [4, 4, 2, 7] },
    { name: "Ridge Outpost",     fx: 0.20,  fz: 0.58,  radius: 75, types: [3, 5, 1, 4] },
    { name: "North Ruins",       fx: 0.30,  fz: 0.74,  radius: 70, types: [2, 6, 1], ruinBoost: 0.40 },
    { name: "Quarry Camp",       fx: -0.20, fz: 0.62,  radius: 75, types: [7, 1, 3, 4] },
    { name: "West Hamlet",       fx: -0.66, fz: 0.30,  radius: 75, types: [1, 1, 4, 1] },
    { name: "East Wells",        fx: 0.64,  fz: -0.24, radius: 80, types: [1, 6, 7, 1] },
    { name: "Southern Yard",     fx: 0.28,  fz: -0.58, radius: 80, types: [2, 5, 7, 4] },
    { name: "Far East Ruins",    fx: 0.72,  fz: -0.55, radius: 70, types: [5, 1, 4], ruinBoost: 0.45 },
    { name: "Station Junction",  fx: -0.30, fz: -0.02, radius: 70, types: [8, 1, 7], station: true },
    { name: "Hilltop Hamlet",    fx: -0.44, fz: 0.10,  radius: 70, types: [1, 7, 1, 5] },
    { name: "South Gate",        fx: -0.10, fz: -0.66, radius: 75, types: [7, 4, 2, 5] },
    { name: "Lower Mill",        fx: 0.12,  fz: -0.30, radius: 75, types: [4, 1, 7, 1] },
    { name: "Old Market",        fx: 0.35,  fz: -0.15, radius: 80, types: [8, 1, 1, 6, 4] },
    { name: "East Garage",       fx: 0.50,  fz: -0.38, radius: 75, types: [8, 7, 7, 5], station: true },
    { name: "Dune Hamlet",       fx: 0.12,  fz: 0.30,  radius: 70, types: [1, 1, 5, 7] },
    { name: "North Crossing",    fx: 0.05,  fz: 0.50,  radius: 75, types: [2, 8, 3, 1], station: true },
    { name: "Quarry Annex",      fx: -0.38, fz: 0.45,  radius: 70, types: [4, 5, 7, 1] },
    { name: "Highway Rest Stop", fx: -0.10, fz: 0.30,  radius: 75, types: [8, 6, 4, 1], station: true },
    { name: "Border Post",       fx: 0.45,  fz: 0.35,  radius: 75, types: [3, 5, 2, 5] },
    { name: "Rail Depot",        fx: 0.74,  fz: 0.42,  radius: 70, types: [4, 4, 7, 2] },
    { name: "Ghost Town",        fx: -0.65, fz: -0.35, radius: 80, types: [1, 1, 1, 6, 8], ruinBoost: 0.45 },
    { name: "South Ruins",       fx: -0.20, fz: -0.76, radius: 65, types: [5, 1, 7], ruinBoost: 0.40 },
    { name: "East Hamlet",       fx: 0.72,  fz: -0.12, radius: 70, types: [1, 1, 4, 7] }
  ],
  roads: { enabled: true, extraLinks: 1.0 },

  supplyKits: 25,
  helicopterMissiles: 3,

  // Turn things off here if the game feels slow
  // scale: 1 = full sharpness, 1.5 = drawn at 2/3 size then stretched (much faster on phones)
  quality: limited ? { shadows: false, scatter: true, scale: 1.6, buildingScale: 0.6, post: false, grass: 0.3 }
                              : Game.device.mobile ? { shadows: false, shadowDistance: 80, scatter: true, scale: 1.25, buildingScale: 0.8, post: false, grass: 0.5 }
                              : { shadows: true, shadowDistance: 180, scatter: true, scale: 1, buildingScale: 1, post: true, grass: 1 },   // buildingScale: share of buildings kept per place
  scatterDensity: limited ? 0.32 : Game.device.mobile ? 0.5 : 1,   // 1 = normal, 0.5 = half as many plants/rocks, 2 = double

  // 3D model files. Put the .glb file in the models/ folder and write its name here, e.g. cactus: "cactus.glb".
  // null = use the built-in placeholder shape.
  models: { cactus: null, shrub: null, deadTree: null, rock: null, tree: "tree_small_02_low.glb" }
};

// Use the same collision layout across every participant.
if (Game.room) {
  Game.config.quality.buildingScale=.8;
  Game.config.map.resolution=150;
}
