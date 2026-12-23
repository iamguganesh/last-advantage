/* bike-terrain.js — helps the bike stay ON TOP of the mountains and stop at cliffs (used by bike.js).
   WHY THE BIKE WENT INSIDE MOUNTAINS: the ground you SEE is a mesh of flat triangles (6 m squares), but the bike asked the exact height
   function (Game.world.heightAt) for its height. Between the mesh corners the two differ, so on bumpy slopes the wheels sank into the
   visible ground. Also the old cliff check only looked 0.9 m ahead, so a fast bike skipped over it.
   WHAT THIS FILE DOES:
   - surfaceAt(x, z): the height of the ground mesh you actually see (it takes the higher of the two ways a square can be cut into triangles,
                      so the bike is never below the picture).
   - ground(...)    : where the bike body should sit: both wheels and the middle on the surface, lifted a little on steep slopes
                      (a round wheel touches a slope in front of its axle).
   - limit(...)     : moves the bike in small steps; if a step would climb a cliff (steeper than CLIFF) the bike slides along the cliff
                      instead of driving into it. Gentle and steep hills (up to about 49 degrees) can still be climbed. */
Game.bikeTerrain = (function () {
  const CLIFF = 1.15;                                   // steepest climbable grade (rise / run). 1.0 = 45 degrees
  let HALF = 0, RES = 0, CELL = 0, cache = null;

  function setup() {
    if (cache) return;
    const m = Game.config.map;
    HALF = m.half; RES = m.resolution; CELL = m.size / RES;
    cache = new Float32Array((RES + 1) * (RES + 1)).fill(NaN);
  }
  function node(i, j) {                                 // height at one corner of the ground mesh (worked out once, then remembered)
    const k = j * (RES + 1) + i;
    if (cache[k] !== cache[k]) cache[k] = Game.world.heightAt(-HALF + i * CELL, -HALF + j * CELL);
    return cache[k];
  }

  function surfaceAt(x, z) {
    setup();
    const fx0 = (x + HALF) / CELL, fz0 = (z + HALF) / CELL;
    const i = Math.max(0, Math.min(RES - 1, Math.floor(fx0))), j = Math.max(0, Math.min(RES - 1, Math.floor(fz0)));
    const fx = Math.max(0, Math.min(1, fx0 - i)), fz = Math.max(0, Math.min(1, fz0 - j));
    const h00 = node(i, j), h10 = node(i + 1, j), h01 = node(i, j + 1), h11 = node(i + 1, j + 1);
    const a = fz <= fx ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h01 - h00) * fz + (h11 - h01) * fx;                 // cut along one diagonal
    const b = fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);  // cut along the other
    return Math.max(a, b);
  }

  function ground(x, z, fx, fz, wb) {
    const hF = surfaceAt(x + fx * wb / 2, z + fz * wb / 2), hR = surfaceAt(x - fx * wb / 2, z - fz * wb / 2), hC = surfaceAt(x, z);
    const k = (hF - hR) / wb, lift = 0.34 * (Math.sqrt(1 + k * k) - 1);          // a wheel on a slope sits higher above the ground below its axle
    return { hF, hR, y: Math.max((hF + hR) / 2, hC) + lift };
  }

  function limit(s, fx, fz, dx, dz, wb) {
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return { dx: 0, dz: 0, blocked: false };
    const n = Math.max(1, Math.ceil(len / 0.5)), sx = dx / n, sz = dz / n;      // small steps so a fast bike cannot jump over a cliff
    const front = (px, pz) => surfaceAt(px + fx * wb / 2, pz + fz * wb / 2);
    const ok = (ax, az, bx, bz, l) => Math.max(front(bx, bz) - front(ax, az), surfaceAt(bx, bz) - surfaceAt(ax, az)) / l <= CLIFF;
    let x = s.x, z = s.z, blocked = false;
    for (let i = 0; i < n; i++) {
      if (ok(x, z, x + sx, z + sz, Math.hypot(sx, sz))) { x += sx; z += sz; continue; }
      blocked = true;                                                           // too steep: try to slide along the cliff
      const tries = Math.abs(sx) >= Math.abs(sz) ? [[sx, 0], [0, sz]] : [[0, sz], [sx, 0]];
      let moved = false;
      for (const t of tries) {
        const l = Math.hypot(t[0], t[1]);
        if (l < 1e-6) continue;
        if (ok(x, z, x + t[0], z + t[1], l)) { x += t[0]; z += t[1]; moved = true; break; }
      }
      if (!moved) break;
    }
    return { dx: x - s.x, dz: z - s.z, blocked };
  }

  return { surfaceAt, ground, limit, CLIFF };
})();
