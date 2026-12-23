/* utils.js — small math helpers (noise for terrain, colour mixing, seeded random). */
Game.utils = (function () {
  function hash(ix, iz) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(Game.config.seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }

  // value noise, returns 0..1
  function noise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const u = smooth(x - ix), v = smooth(z - iz);
    const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  // layered noise: big shapes + smaller details, returns 0..1
  function fbm(x, z, octaves) {
    let sum = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < octaves; i++) { sum += noise(x * f, z * f) * amp; norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  }
  function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function mix(a, b, t) { return a + (b - a) * t; }
  function mixColor(c1, c2, t) { return [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)]; }

  // seeded random generator (mulberry32)
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  // 3D value noise (0..1), used for weathering, rust and rocks
  function h3(ix, iy, iz) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1103515245) ^ Math.imul(Game.config.seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  function noise3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz, u = smooth(fx), v = smooth(fy), w = smooth(fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), u), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), u), v),
             L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), u), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), u), v), w);
  }

  // turns a painted height canvas (grey = flat, light = high) into a bump (normal) texture
  function normalMap(scene, name, hctx, SZ, STR) {
    const src = hctx.getImageData(0, 0, SZ, SZ).data;
    const tex = new BABYLON.DynamicTexture(name, { width: SZ, height: SZ }, scene, true), nc = tex.getContext();
    const out = nc.createImageData(SZ, SZ);
    const H = (x, y) => src[(((y + SZ) % SZ) * SZ + ((x + SZ) % SZ)) * 4] / 255;
    for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
      const nx = -(H(x + 1, y) - H(x - 1, y)) * STR, ny = -(H(x, y + 1) - H(x, y - 1)) * STR, l = Math.sqrt(nx * nx + ny * ny + 1), o = (y * SZ + x) * 4;
      out.data[o] = (nx / l * 0.5 + 0.5) * 255; out.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; out.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
    }
    nc.putImageData(out, 0, 0); tex.update();
    return tex;
  }
  return { noise, noise3, fbm, smoothstep, mix, mixColor, rng, normalMap };
})();
