/* effects.js — VISUAL EFFECTS that make the world feel real instead of a clean model viewer.
   1. Look: filmic tone mapping, a little contrast, soft vignette, a gentle glow on bright things and edge smoothing (desktop only).
   2. Sunbeams: warm beams of light pour through every open window and doorway that faces the sun and land as bright patches on the
      dark floor inside (all merged into a few meshes).
   3. Blowing sand: fine dust drifting across the ground with the wind, with gusts, around the player.
   4. Dust motes: tiny specks floating in the air whenever you are indoors.
   5. Fires: burning barrels at some of the places, with flames, smoke and a flickering warm light on the ground and walls.
   6. Flags: rags and flags on rooftops that flap in the wind.
   Particles and fires are switched on only near the player to stay fast. Phones get a lighter version (config quality). */
Game.effects = (function () {
  const C = Game.config, U = Game.utils;
  const Q = () => C.quality || {};
  let scene = null, windPS = null, windEmit = null, motePS = null, moteEmit = null, fireLight = null, t = 0, lod = 0;
  const fires = [], flags = [];
  const WIND = [0.92, 0, 0.38];
  const camPos = () => (scene.activeCamera ? scene.activeCamera.position : { x: 0, y: 0, z: 0 });

  function softDot(name) {
    const tex = new BABYLON.DynamicTexture(name, { width: 64, height: 64 }, scene, true), c = tex.getContext(), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.5, "rgba(255,255,255,0.5)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 64); tex.update();
    return tex;
  }

  // ---------- 1. the look ----------
  function look() {
    if (!Q().post) {
      // Grade in each material's existing shader, without a full-screen render target.
      const ip=scene.imageProcessingConfiguration;
      ip.toneMappingEnabled=true;
      ip.toneMappingType=BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
      ip.exposure=1.18;
      ip.contrast=.965;
      return;
    }
    try {
      const pipe = new BABYLON.DefaultRenderingPipeline("lookPipe", true, scene, scene.cameras);
      pipe.fxaaEnabled = true; pipe.samples = 1;
      pipe.bloomEnabled = true; pipe.bloomThreshold = 0.8; pipe.bloomWeight = 0.22; pipe.bloomKernel = 40; pipe.bloomScale = 0.5;
      pipe.imageProcessingEnabled = true;
      const ip = pipe.imageProcessing;
      ip.toneMappingEnabled = true; ip.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
      ip.exposure = 1.05; ip.contrast = 1.12;
      ip.vignetteEnabled = true; ip.vignetteWeight = 1.5; ip.vignetteStretch = 0.3; ip.vignetteColor = new BABYLON.Color4(0, 0, 0, 0);
    } catch (e) { console.warn("[Last Advantage] post-processing look not available", e); }
  }

  // ---------- 2. sunbeams through open windows ----------
  function shafts() {
    const S = Game.sun && Game.sun.direction ? [Game.sun.direction.x, Game.sun.direction.y, Game.sun.direction.z] : [-0.5, -0.75, -0.4];
    const sl = Math.hypot(S[0], S[1], S[2]), d = [S[0] / sl, S[1] / sl, S[2] / sl], hl = Math.hypot(d[0], d[2]);
    const CH = 250, HALF = C.map.half, chunks = {};
    const mat = new BABYLON.StandardMaterial("sunbeamMat", scene);
    mat.disableLighting = true; mat.diffuseColor = new BABYLON.Color3(1, 1, 1); mat.emissiveColor = new BABYLON.Color3(0, 0, 0); mat.specularColor = new BABYLON.Color3(0, 0, 0);
    mat.alphaMode = BABYLON.Engine.ALPHA_ADD; mat.backFaceCulling = false; mat.disableDepthWrite = true;
    let count = 0;
    for (const b of Game.buildings.list) {
      if (!b.hasRoof) continue;
      const sp = b.spec, cs = Math.cos(sp.yaw || 0), sn = Math.sin(sp.yaw || 0), gy = Game.world.heightAt(sp.x, sp.z), FH = sp.floorH || 3.2, W = sp.w, D = sp.d;
      const toWorld = (x, z) => [sp.x + x * cs + z * sn, sp.z - x * sn + z * cs];
      for (const o of b.openings) {
        if (!o.open) continue;
        const N = o.side === "front" ? [0, 1] : o.side === "back" ? [0, -1] : o.side === "left" ? [-1, 0] : [1, 0];      // outward normal (object space x, z)
        const T = o.side === "front" || o.side === "back" ? [1, 0] : [0, 1];
        const c0 = o.side === "front" ? [o.along, D / 2] : o.side === "back" ? [o.along, -D / 2] : o.side === "left" ? [-W / 2, o.along] : [W / 2, o.along];
        const wn = [N[0] * cs + N[1] * sn, -N[0] * sn + N[1] * cs], wt = [T[0] * cs + T[1] * sn, -T[0] * sn + T[1] * cs];
        if (d[0] * wn[0] + d[2] * wn[1] > -0.25 * hl) continue;                          // the wall does not face the sun
        const wc = toWorld(c0[0] - N[0] * 0.12, c0[1] - N[1] * 0.12), hw = o.w / 2;
        const floorY = gy + Math.floor(o.bottom / FH + 0.001) * FH + 0.13;
        const P = (side, y) => [wc[0] + wt[0] * hw * side, y, wc[1] + wt[1] * hw * side];
        const yb = gy + o.bottom, yt = gy + Math.min(o.top, o.bottom + 2.6);
        const A = P(-1, yb), B2 = P(1, yb), Dd = P(-1, yt), E = P(1, yt);
        const hit = (p) => { const k = Math.min(6, Math.max(0, (p[1] - floorY) / -d[1])); return [p[0] + d[0] * k, floorY, p[2] + d[2] * k]; };
        const A2 = hit(A), B3 = hit(B2), D2 = hit(Dd), E2 = hit(E);
        const key = Math.floor((wc[0] + HALF) / CH) + "," + Math.floor((wc[1] + HALF) / CH);
        const g = chunks[key] || (chunks[key] = { pos: [], col: [], idx: [] });
        const quad = (p0, p1, p2, p3, a0, a1, a2, a3) => {
          const base = g.pos.length / 3;
          for (const [p, a] of [[p0, a0], [p1, a1], [p2, a2], [p3, a3]]) { g.pos.push(p[0], p[1], p[2]); g.col.push(1.0, 0.90, 0.68, a); }
          g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        const aw = 0.085, af = 0.02;
        quad(A, Dd, D2, A2, aw, aw, af, af); quad(B2, E, E2, B3, aw, aw, af, af);          // the two sides of the beam
        quad(Dd, E, E2, D2, aw, aw, af, af); quad(A, B2, B3, A2, aw * 0.8, aw * 0.8, af, af);   // top and bottom
        const lift = (p) => [p[0], p[1] + 0.02, p[2]];
        quad(lift(A2), lift(B3), lift(E2), lift(D2), 0.26, 0.26, 0.10, 0.10);              // the bright patch on the floor
        count++;
      }
    }
    for (const key in chunks) {
      const g = chunks[key], vd = new BABYLON.VertexData(), nor = [];
      for (let i = 0; i < g.pos.length / 3; i++) nor.push(0, 1, 0);
      vd.positions = g.pos; vd.normals = nor; vd.colors = g.col; vd.indices = g.idx;
      const m = new BABYLON.Mesh("sunbeams_" + key, scene); vd.applyToMesh(m);
      m.material = mat; m.hasVertexAlpha = true; m.isPickable = false; m.freezeWorldMatrix();
    }
    return count;
  }

  // ---------- 3 + 4. blowing sand and dust motes ----------
  function particles() {
    const mobile = Game.device.tier !== "high";
    windEmit = BABYLON.MeshBuilder.CreateBox("windEmit", { size: 0.1 }, scene); windEmit.isVisible = false; windEmit.isPickable = false;
    windPS = new BABYLON.ParticleSystem("windDust", mobile ? 200 : 520, scene);
    windPS.particleTexture = softDot("windDot"); windPS.emitter = windEmit;
    windPS.minEmitBox = new BABYLON.Vector3(-30, 0, -30); windPS.maxEmitBox = new BABYLON.Vector3(30, 1.6, 30);
    windPS.color1 = new BABYLON.Color4(0.86, 0.74, 0.56, 0.34); windPS.color2 = new BABYLON.Color4(0.80, 0.68, 0.50, 0.22); windPS.colorDead = new BABYLON.Color4(0.8, 0.7, 0.55, 0);
    windPS.minSize = 0.10; windPS.maxSize = 0.36; windPS.minLifeTime = 2.5; windPS.maxLifeTime = 4.5;
    windPS.minEmitPower = 1; windPS.maxEmitPower = 2.5; windPS.emitRate = mobile ? 40 : 100;
    windPS.direction1 = new BABYLON.Vector3(WIND[0] * 2, 0, WIND[2] * 2); windPS.direction2 = new BABYLON.Vector3(WIND[0] * 3, 0.3, WIND[2] * 3);
    windPS.gravity = new BABYLON.Vector3(0, 0, 0); windPS.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD; windPS.start();

    moteEmit = BABYLON.MeshBuilder.CreateBox("moteEmit", { size: 0.1 }, scene); moteEmit.isVisible = false; moteEmit.isPickable = false;
    motePS = new BABYLON.ParticleSystem("dustMotes", 160, scene);
    motePS.particleTexture = softDot("moteDot"); motePS.emitter = moteEmit;
    motePS.minEmitBox = new BABYLON.Vector3(-5, -1, -5); motePS.maxEmitBox = new BABYLON.Vector3(5, 1.2, 5);
    motePS.color1 = new BABYLON.Color4(1, 0.95, 0.8, 0.55); motePS.color2 = new BABYLON.Color4(1, 0.9, 0.7, 0.35); motePS.colorDead = new BABYLON.Color4(1, 0.9, 0.7, 0);
    motePS.minSize = 0.02; motePS.maxSize = 0.05; motePS.minLifeTime = 4; motePS.maxLifeTime = 7;
    motePS.minEmitPower = 0.05; motePS.maxEmitPower = 0.25; motePS.emitRate = 0;
    motePS.direction1 = new BABYLON.Vector3(-0.4, 0.1, -0.4); motePS.direction2 = new BABYLON.Vector3(0.4, 0.4, 0.4);
    motePS.gravity = new BABYLON.Vector3(0, -0.01, 0); motePS.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD; motePS.start();
  }
  function insideBuilding(x, y, z) {
    for (const b of Game.buildings.list) {
      if (!b.hasRoof) continue;
      const sp = b.spec, dx = x - sp.x, dz = z - sp.z;
      if (Math.abs(dx) > 25 || Math.abs(dz) > 25) continue;
      const cs = Math.cos(sp.yaw || 0), sn = Math.sin(sp.yaw || 0), lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      if (Math.abs(lx) < sp.w / 2 - 0.3 && Math.abs(lz) < sp.d / 2 - 0.3 && y < Game.world.heightAt(sp.x, sp.z) + b.height) return true;
    }
    return false;
  }

  // ---------- 5. fires ----------
  function makeFires() {
    const list = (Game.settlements && Game.settlements.fires) || [];
    const mobile = Game.device.tier !== "high", dot = softDot("fireDot");
    const barrelMat = new BABYLON.StandardMaterial("fireBarrelMat", scene);
    barrelMat.diffuseColor = new BABYLON.Color3(0.30, 0.18, 0.12); barrelMat.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1);
    const glowMat = new BABYLON.StandardMaterial("fireGlowMat", scene);
    glowMat.disableLighting = true; glowMat.emissiveColor = new BABYLON.Color3(1.0, 0.45, 0.1); glowMat.diffuseColor = new BABYLON.Color3(0, 0, 0);
    for (const f of list.slice(0, mobile ? 3 : 8)) {
      const gy = Game.world.heightAt(f.x, f.z);
      const barrel = BABYLON.MeshBuilder.CreateCylinder("fireBarrel", { diameter: 0.72, height: 1.0, tessellation: 12 }, scene);
      barrel.position.set(f.x, gy + 0.5, f.z); barrel.material = barrelMat; barrel.checkCollisions = true; barrel.freezeWorldMatrix();
      const glow = BABYLON.MeshBuilder.CreateCylinder("fireGlow", { diameter: 0.6, height: 0.04, tessellation: 12 }, scene);
      glow.position.set(f.x, gy + 0.99, f.z); glow.material = glowMat; glow.freezeWorldMatrix();
      const emit = new BABYLON.Vector3(f.x, gy + 1.05, f.z);
      const flame = new BABYLON.ParticleSystem("flame", 120, scene);
      flame.particleTexture = dot; flame.emitter = emit; flame.minEmitBox = new BABYLON.Vector3(-0.18, 0, -0.18); flame.maxEmitBox = new BABYLON.Vector3(0.18, 0, 0.18);
      flame.color1 = new BABYLON.Color4(1, 0.65, 0.18, 1); flame.color2 = new BABYLON.Color4(1, 0.35, 0.05, 0.9); flame.colorDead = new BABYLON.Color4(0.2, 0.05, 0, 0);
      flame.minSize = 0.22; flame.maxSize = 0.5; flame.minLifeTime = 0.35; flame.maxLifeTime = 0.8; flame.emitRate = 90;
      flame.direction1 = new BABYLON.Vector3(-0.2, 1.2, -0.2); flame.direction2 = new BABYLON.Vector3(0.2, 2.0, 0.2); flame.minEmitPower = 0.5; flame.maxEmitPower = 1.4;
      flame.gravity = new BABYLON.Vector3(0, 1.5, 0); flame.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
      const smoke = new BABYLON.ParticleSystem("smoke", 110, scene);
      smoke.particleTexture = dot; smoke.emitter = new BABYLON.Vector3(f.x, gy + 1.5, f.z); smoke.minEmitBox = new BABYLON.Vector3(-0.15, 0, -0.15); smoke.maxEmitBox = new BABYLON.Vector3(0.15, 0, 0.15);
      smoke.color1 = new BABYLON.Color4(0.25, 0.24, 0.23, 0.30); smoke.color2 = new BABYLON.Color4(0.35, 0.34, 0.32, 0.22); smoke.colorDead = new BABYLON.Color4(0.4, 0.4, 0.4, 0);
      smoke.minSize = 0.5; smoke.maxSize = 1.8; smoke.minLifeTime = 2.5; smoke.maxLifeTime = 4.5; smoke.emitRate = 24;
      smoke.direction1 = new BABYLON.Vector3(WIND[0] * 0.8, 1.2, WIND[2] * 0.8); smoke.direction2 = new BABYLON.Vector3(WIND[0] * 1.4 + 0.3, 2.0, WIND[2] * 1.4 + 0.3);
      smoke.minEmitPower = 0.5; smoke.maxEmitPower = 1.2; smoke.gravity = new BABYLON.Vector3(0, 0.2, 0); smoke.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
      fires.push({ x: f.x, y: gy + 1.4, z: f.z, flame, smoke, on: false });
    }
    fireLight = new BABYLON.PointLight("fireLight", new BABYLON.Vector3(0, -50, 0), scene);
    fireLight.diffuse = new BABYLON.Color3(1, 0.58, 0.25); fireLight.specular = new BABYLON.Color3(0.3, 0.15, 0.05); fireLight.range = 16; fireLight.intensity = 0;
  }

  // ---------- 6. flags on rooftops ----------
  function makeFlags() {
    const cols = [[0.55, 0.14, 0.10], [0.30, 0.38, 0.25], [0.25, 0.32, 0.45], [0.62, 0.55, 0.38]];
    let n = 0;
    for (const b of Game.buildings.list) {
      if (n >= (Game.device.tier !== "high" ? 4 : 12)) break;
      const sp = b.spec;
      if (!b.hasRoof || sp.gable || sp.type === 3 || Math.abs(Math.floor(sp.x * 13 + sp.z * 7)) % 5 > 1) continue;
      const cs = Math.cos(sp.yaw || 0), sn = Math.sin(sp.yaw || 0), lx = sp.w / 2 - 0.5, lz = sp.d / 2 - 0.5;
      const x = sp.x + lx * cs + lz * sn, z = sp.z - lx * sn + lz * cs, y = Game.world.heightAt(sp.x, sp.z) + b.height + 0.3;
      const pole = BABYLON.MeshBuilder.CreateCylinder("flagPole", { diameter: 0.05, height: 2.4, tessellation: 6 }, scene);
      pole.position.set(x, y + 1.2, z);
      const pm = new BABYLON.StandardMaterial("flagPoleMat", scene); pm.diffuseColor = new BABYLON.Color3(0.3, 0.28, 0.26); pole.material = pm; pole.freezeWorldMatrix();
      const flag = BABYLON.MeshBuilder.CreatePlane("flag", { width: 1.2, height: 0.7 }, scene);
      const fm = new BABYLON.StandardMaterial("flagMat", scene), c = cols[n % cols.length];
      fm.diffuseColor = new BABYLON.Color3(c[0], c[1], c[2]); fm.specularColor = new BABYLON.Color3(0, 0, 0); fm.backFaceCulling = false; flag.material = fm;
      flag.position.set(x + 0.6, y + 2.0, z);
      flags.push({ mesh: flag, phase: n * 1.7, x: x + 0.6, z });
      n++;
    }
  }

  function init(s) {
    scene = s;
    look();
    let beams = 0;
    try { beams = shafts(); } catch (e) { console.warn("[Last Advantage] sunbeams skipped", e); }
    try { particles(); } catch (e) { console.warn("[Last Advantage] particles not available", e); windPS = motePS = null; }
    try { makeFires(); } catch (e) { console.warn("[Last Advantage] fires not available", e); }
    try { makeFlags(); } catch (e) { console.warn("[Last Advantage] flags skipped", e); }
    console.log("[Last Advantage] effects: " + beams + " sunbeams, " + fires.length + " fires, " + flags.length + " flags, blowing sand" + (Q().post ? ", filmic look" : ""));
  }

  function update(dt) {
    if (!scene) return;
    dt = Math.min(dt, 0.05); t += dt;
    const p = camPos();
    if (windPS) {
      windEmit.position.set(p.x, Game.world.heightAt(p.x, p.z) + 0.1, p.z);
      const gust = 0.75 + 0.45 * Math.sin(t * 0.45) + 0.25 * Math.sin(t * 1.3 + 2), sp = (Game.player && Game.player.state ? Game.player.state.speed : 0) || 0;
      windPS.direction1.set(WIND[0] * 2 * gust, 0, WIND[2] * 2 * gust); windPS.direction2.set(WIND[0] * 3.2 * gust, 0.35, WIND[2] * 3.2 * gust);
      windPS.emitRate = (Game.device.tier !== "high" ? 40 : 100) * (0.5 + gust * 0.7) + sp * 3;
    }
    lod -= dt;
    if (lod <= 0) {                                                                // every 0.4 s: switch things on or off by distance
      lod = 0.4;
      if (motePS) { moteEmit.position.set(p.x, p.y, p.z); motePS.emitRate = insideBuilding(p.x, p.y, p.z) ? 38 : 0; }
      let near = null, nd = 1e9;
      for (const f of fires) {
        const d = Math.hypot(f.x - p.x, f.z - p.z);
        if (d < 140 && !f.on) { f.flame.start(); f.smoke.start(); f.on = true; } else if (d >= 160 && f.on) { f.flame.stop(); f.smoke.stop(); f.on = false; }
        if (d < nd) { nd = d; near = f; }
      }
      if (fireLight) { if (near && nd < 55) { fireLight.position.set(near.x, near.y + 0.3, near.z); fireLight.intensity = 1; } else fireLight.intensity = 0; }
    }
    if (fireLight && fireLight.intensity > 0) fireLight.intensity = 0.9 + 0.35 * Math.sin(t * 17) * Math.sin(t * 5.3 + 1) + 0.15 * Math.sin(t * 31);   // flicker
    for (const f of flags) {
      if (Math.abs(f.x - p.x) > 160 || Math.abs(f.z - p.z) > 160) continue;
      const w = Math.sin(t * 2.4 + f.phase);
      f.mesh.rotation.y = 0.35 * w + 0.15 * Math.sin(t * 5.1 + f.phase); f.mesh.rotation.z = 0.06 * Math.sin(t * 3.7 + f.phase);
      f.mesh.scaling.x = 1 - 0.08 * Math.abs(w);
    }
  }
  return { init, update, insideBuilding };
})();
