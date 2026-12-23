/* tacticalController.js — TACTICAL CHARACTER CONTROLLER (a .glb soldier body driven like a real person).
   Loads a rigged .glb that has the AnimationGroups 'Idle', 'Walk', 'Run' and gives it:
     - camera-relative WASD, Shift = sprint, momentum (acceleration, braking, ground friction)
     - gravity + moveWithCollisions (ellipsoid) for ramps/uneven ground, optional terrain height function
     - Idle/Walk/Run cross-fade by speed (setWeightForAllAnimatables) with speedRatio matched to speed
     - Quaternion.Slerp turning, spine lean into turns, upper-body twist/pitch toward the camera aim
   USE:   const tc = new Game.TacticalCharacterController(scene, camera, { modelUrl, modelFile, heightAt });
          await tc.load();  tc.spawnAt(x, undefined, z);      update() then runs by itself every frame.
   MOBILE: tc.setVirtualInput(stickX, stickY, sprint) feeds a touch joystick instead of the keyboard.
   TUNING: every number is in DEFAULTS below (or pass it in the options object). */
window.Game = window.Game || {};
Game.TacticalCharacterController = (function () {
  const V3 = BABYLON.Vector3, Q = BABYLON.Quaternion;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clamp01 = (v) => clamp(v, 0, 1);
  const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const damp = (rate, dt) => 1 - Math.exp(-rate * dt);                 // frame-rate independent smoothing factor

  const DEFAULTS = {
    // ---------- MODEL: PLUG IN YOUR .GLB HERE ----------
    modelUrl: "models/",                    // folder that holds the .glb (keep the trailing "/")
    modelFile: "tactical_soldier.glb",      // the .glb file name
    modelScale: 1,                          // use 0.01 if the soldier appears 100x too big (exported in cm)
    modelYawOffset: 0,                      // use Math.PI if the soldier walks backwards
    animNames: { idle: "Idle", walk: "Walk", run: "Run" },   // AnimationGroup names inside the .glb
    // ---------- SPEED (metres per second) ----------
    walkSpeed: 1.8,                         // tactical walk
    runSpeed: 5.2,                          // Shift sprint
    sprintNeedsForward: true,               // sprint only while moving forward (W)
    // ---------- MOMENTUM (lower = heavier) ----------
    acceleration: 7,                        // m/s² when speeding up
    deceleration: 10,                       // m/s² braking / ground friction (keys released, slowing, or reversing)
    airControl: 0.2,                        // share of acceleration/braking available while in the air
    gravity: 18, maxFallSpeed: 40,
    groundStick: 2,                         // small downward push so feet stay on ramps and downhill
    // ---------- COLLIDER ----------
    radius: 0.35, height: 1.8,
    heightAt: null,                         // optional (x, z) => ground y, e.g. (x, z) => Game.world.heightAt(x, z)
    // ---------- ANIMATION BLEND ----------
    blendDamping: 6,                        // how fast weights follow speed (higher = snappier, lower = softer)
    idleBlendEnd: 0.6,                      // m/s where Idle has fully faded into Walk
    walkAnimSpeed: 1.5,                     // ground speed the Walk clip was made for. Feet skate (steps too slow) -> lower it; steps too fast -> raise it
    runAnimSpeed: 4.8,                      // same for the Run clip
    // ---------- TURNING & UPPER BODY ----------
    turnSpeed: 9,                           // body turn rate toward the movement direction
    runTurnDrag: 0.4,                       // turning is this much slower at full sprint
    leanAmount: 0.05, maxLean: 0.14,        // sideways lean into turns (radians). Leans outward? make leanAmount negative
    accelLean: 0.012, maxAccelLean: 0.08,   // forward lean when speeding up, back when braking
    aimWeight: 0.6,                         // how much of the camera aim the upper body follows (0 = none)
    aimTwistMax: 0.6, aimPitchMax: 0.4,     // radians
    spineSmoothing: 8,
    spineBoneName: null,                    // e.g. "mixamorig:Spine2"; null = found automatically
    leanAxis: [0, 0, 1], twistAxis: [0, 1, 0], pitchAxis: [1, 0, 0],   // spine bone local axes; a motion goes the wrong way -> negate that axis
    // ---------- MISC ----------
    autoUpdate: true                        // hooks update() into scene.onBeforeRenderObservable
  };

  class TacticalCharacterController {
    constructor(scene, camera, options) {
      this.scene = scene; this.camera = camera || null;
      this.o = Object.assign({}, DEFAULTS, options || {});
      this.o.animNames = Object.assign({}, DEFAULTS.animNames, (options && options.animNames) || {});
      this.ready = false; this.enabled = true; this.keys = {}; this.virtual = null;
      this.vel = new V3(0, 0, 0); this.vy = 0; this.grounded = false;
      this.yaw = 0; this.targetYaw = 0; this.prevSpeed = 0;
      this.lean = 0; this.accLean = 0; this.twist = 0; this.pitch = 0;
      this.w = { idle: 1, walk: 0, run: 0 }; this._runSynced = false; this._dur = new Map();
      this._wish = new V3(); this._target = new V3(); this._move = new V3(); this._q = new Q(); this._off = new Q();
    }

    async load() {
      const o = this.o, scene = this.scene;
      scene.collisionsEnabled = true;

      // collider: empty mesh at the FEET; ellipsoidOffset lifts the ellipsoid to cover the body
      const c = this.collider = new BABYLON.Mesh("tcCollider", scene);
      c.isPickable = false; c.checkCollisions = false;
      c.ellipsoid = new V3(o.radius, o.height / 2, o.radius);
      c.ellipsoidOffset = new V3(0, o.height / 2, 0);

      // collider (position) -> visual (turning) -> tilt (whole-body lean if no spine) -> offset (facing fix) -> glTF root
      this.visual = new BABYLON.TransformNode("tcVisual", scene); this.visual.parent = c; this.visual.rotationQuaternion = Q.Identity();
      this.tilt = new BABYLON.TransformNode("tcTilt", scene); this.tilt.parent = this.visual;
      const off = new BABYLON.TransformNode("tcOffset", scene); off.parent = this.tilt; off.rotation.y = o.modelYawOffset;
      this.cameraAnchor = new BABYLON.TransformNode("tcCameraAnchor", scene);   // lock a third-person camera here
      this.cameraAnchor.parent = c; this.cameraAnchor.position.y = o.height * 0.9;
      this._nodes = [this.cameraAnchor, off, this.tilt, this.visual];

      const res = await BABYLON.SceneLoader.ImportMeshAsync("", o.modelUrl, o.modelFile, scene);
      this.root = res.meshes[0]; this.root.parent = off; this.root.scaling.scaleInPlace(o.modelScale);
      this.meshes = res.meshes;
      for (const m of res.meshes) { m.checkCollisions = false; m.isPickable = false; }   // own shots and bot sight rays pass through

      // animations: stop what the loader auto-played, start all three looping, Idle 1 / Walk 0 / Run 0
      this.groups = res.animationGroups;
      this.groups.forEach((g) => g.stop());
      const find = (n) => this.groups.find((g) => g.name === n) || this.groups.find((g) => g.name.toLowerCase().includes(n.toLowerCase()));
      this.anims = {};
      for (const k of ["idle", "walk", "run"]) {
        const g = find(o.animNames[k]);
        if (!g) throw new Error("[TacticalController] no '" + o.animNames[k] + "' animation in " + o.modelFile + ". Found: " + this.groups.map((x) => x.name).join(", "));
        g.loopAnimation = true;
        g.start(true, 1.0, g.from, g.to, false);
        this.anims[k] = g;
      }
      this._applyWeights();

      // spine bone for lean + aim (Mixamo "Spine2", Blender "spine.002", etc.)
      const nodes = res.transformNodes;
      const prefer = o.spineBoneName ? [o.spineBoneName.toLowerCase()] : ["spine2", "spine_02", "spine.002", "upperchest", "chest", "spine1", "spine_01", "spine"];
      this.spine = null;
      for (const p of prefer) { this.spine = nodes.find((n) => n.name.toLowerCase().endsWith(p)); if (this.spine) break; }
      if (this.spine) {
        if (!this.spine.rotationQuaternion) this.spine.rotationQuaternion = Q.FromEulerVector(this.spine.rotation);
        const animated = this.groups.some((g) => g.targetedAnimations.some((t) => t.target === this.spine && t.animation.targetProperty === "rotationQuaternion"));
        this.spineBase = animated ? null : this.spine.rotationQuaternion.clone();   // not animated: offset from a fixed base so it never accumulates
      } else console.warn("[TacticalController] no spine bone found, leaning the whole body. Bones: " + nodes.map((n) => n.name).join(", "));
      const ax = (a) => new V3(a[0], a[1], a[2]).normalize();
      this.axes = { lean: ax(o.leanAxis), twist: ax(o.twistAxis), pitch: ax(o.pitchAxis) };

      // keyboard (event.code so it works on any keyboard layout)
      this._kb = scene.onKeyboardObservable.add((kb) => { this.keys[kb.event.code] = kb.type === BABYLON.KeyboardEventTypes.KEYDOWN; });
      this._blur = () => { this.keys = {}; };
      window.addEventListener("blur", this._blur);

      if (o.autoUpdate) this._upd = scene.onBeforeRenderObservable.add(() => this.update(scene.getEngine().getDeltaTime() / 1000));
      this.ready = true;
      return this;
    }

    spawnAt(x, y, z) {
      if (y === undefined || y === null) y = this.o.heightAt ? this.o.heightAt(x, z) : 0;
      this.collider.position.set(x, y + 0.05, z);
      this.vel.set(0, 0, 0); this.vy = 0;
    }

    setVirtualInput(x, z, sprint) { this.virtual = (x || z) ? { x, z, sprint: !!sprint } : null; }
    setEnabled(on) { this.enabled = on; if (!on) { this.keys = {}; this.vel.set(0, 0, 0); } }
    get position() { return this.collider.position; }
    get speed() { return Math.hypot(this.vel.x, this.vel.z); }

    // ================= runs every frame (before render, after Babylon evaluated the animations) =================
    update(dt) {
      if (!this.ready || !this.enabled) return;
      dt = Math.min(dt, 0.05); if (!(dt > 0)) return;
      const o = this.o, cam = this.camera || this.scene.activeCamera; if (!cam) return;

      // ---- 1. input -> wished direction relative to the camera, flattened onto the ground ----
      const fwd = cam.getDirection(BABYLON.Axis.Z), right = cam.getDirection(BABYLON.Axis.X);
      fwd.y = 0; right.y = 0;
      if (fwd.lengthSquared() > 1e-6) fwd.normalize();
      if (right.lengthSquared() > 1e-6) right.normalize();
      let ix, iz, sprintKey;
      if (this.virtual) { ix = this.virtual.x; iz = this.virtual.z; sprintKey = this.virtual.sprint; }
      else { const k = this.keys; ix = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0); iz = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0); sprintKey = k.ShiftLeft || k.ShiftRight; }
      const wish = this._wish.set(fwd.x * iz + right.x * ix, 0, fwd.z * iz + right.z * ix);
      const len = wish.length(), amount = Math.min(1, len);                  // a joystick half-pushed = half speed
      if (len > 1e-3) wish.scaleInPlace(1 / len);
      const sprint = sprintKey && amount > 0.1 && (!o.sprintNeedsForward || iz > 0.3);
      const target = this._target.copyFrom(wish).scaleInPlace(amount * (sprint ? o.runSpeed : o.walkSpeed));

      // ---- 2. momentum: velocity moves toward the target at a limited rate (never instant) ----
      const cur = Math.hypot(this.vel.x, this.vel.z), tgt = target.length();
      const braking = tgt < 0.01 || tgt < cur - 0.05 || (this.vel.x * target.x + this.vel.z * target.z) < 0;
      const rate = (braking ? o.deceleration : o.acceleration) * (this.grounded ? 1 : o.airControl);
      const dx = target.x - this.vel.x, dz = target.z - this.vel.z, dl = Math.hypot(dx, dz), step = rate * dt;
      if (dl <= step) { this.vel.x = target.x; this.vel.z = target.z; }
      else { this.vel.x += dx / dl * step; this.vel.z += dz / dl * step; }

      // ---- 3. gravity + collision move ----
      if (this.grounded && this.vy <= 0) this.vy = -o.groundStick;
      else this.vy = Math.max(this.vy - o.gravity * dt, -o.maxFallSpeed);
      const pos = this.collider.position, bx = pos.x, by = pos.y, bz = pos.z;
      const want = this._move.set(this.vel.x * dt, this.vy * dt, this.vel.z * dt);
      this.collider.moveWithCollisions(want);
      const mx = pos.x - bx, my = pos.y - by, mz = pos.z - bz;

      let ground = this.vy < 0 && my > want.y + 1e-4;                       // something stopped the fall = standing on it
      if (!ground && this.vy <= 0) ground = this._probe();
      if (o.heightAt) { const h = o.heightAt(pos.x, pos.z); if (pos.y < h + 0.03) { if (pos.y < h) pos.y = h; ground = true; } }
      if (ground && this.vy < 0) this.vy = 0;
      this.grounded = ground;

      const wantH = Math.hypot(want.x, want.z), gotH = Math.hypot(mx, mz);   // walked into a wall: lose that momentum, keep the slide
      if (wantH > 1e-4 && gotH < wantH * 0.6) { this.vel.x = mx / dt; this.vel.z = mz / dt; }

      // ---- 4. animation, turning, upper body ----
      const speed = Math.hypot(this.vel.x, this.vel.z);
      this._animate(speed, dt);
      const yawRate = this._turn(speed, dt);
      this._upperBody(speed, yawRate, dt, cam);
    }

    _probe() {                                                               // short ray under the feet
      const p = this.collider.position;
      const hit = this.scene.pickWithRay(new BABYLON.Ray(new V3(p.x, p.y + 0.3, p.z), new V3(0, -1, 0), 0.45),
        (m) => m.checkCollisions && m.isEnabled() && m !== this.collider);
      return !!(hit && hit.hit);
    }

    _applyWeights() { for (const k in this.anims) this.anims[k].setWeightForAllAnimatables(this.w[k]); }

    _len(g) {                                                                // clip length in seconds
      if (!this._dur.has(g)) { const a = g.targetedAnimations[0]; this._dur.set(g, Math.max(0.01, (g.to - g.from) / ((a && a.animation.framePerSecond) || 30))); }
      return this._dur.get(g);
    }

    _animate(speed, dt) {
      const o = this.o, t = { idle: 0, walk: 0, run: 0 };
      if (speed <= o.walkSpeed) { const a = clamp01(speed / o.idleBlendEnd); t.idle = 1 - a; t.walk = a; }
      else { const a = clamp01((speed - o.walkSpeed) / (o.runSpeed - o.walkSpeed)); t.walk = 1 - a; t.run = a; }
      const s = damp(o.blendDamping, dt); let sum = 0;
      for (const k in t) { this.w[k] += (t[k] - this.w[k]) * s; sum += this.w[k]; }
      for (const k in t) this.w[k] /= sum || 1;                              // weights always add up to 1
      this._applyWeights();

      // playback speed follows ground speed so the feet don't slide
      const W = this.anims.walk, R = this.anims.run, dW = this._len(W), dR = this._len(R);
      let rW = clamp(speed / o.walkAnimSpeed, 0.5, 1.8), rR = clamp(speed / o.runAnimSpeed, 0.6, 1.5);
      if (this.w.walk > 0.02 && this.w.run > 0.02) {                         // while blending: same steps-per-second so legs don't cross
        const f = (this.w.walk * rW / dW + this.w.run * rR / dR) / (this.w.walk + this.w.run);
        rW = f * dW; rR = f * dR;
      }
      if (this.w.run > 0.02 && !this._runSynced) {                           // Run fades in on the same foot as Walk
        const a = W.animatables[0];
        if (a) { const ph = (a.masterFrame - W.from) / Math.max(1e-3, W.to - W.from); R.goToFrame(R.from + clamp01(ph) * (R.to - R.from)); }
        this._runSynced = true;
      } else if (this.w.run <= 0.02) this._runSynced = false;
      this.anims.idle.speedRatio = 1; W.speedRatio = rW; R.speedRatio = rR;
    }

    _turn(speed, dt) {                                                       // slerp the body toward the movement direction
      const o = this.o;
      if (speed > 0.3) this.targetYaw = Math.atan2(this.vel.x, this.vel.z);
      Q.RotationYawPitchRollToRef(this.targetYaw, 0, 0, this._q);
      const q = this.visual.rotationQuaternion;
      Q.SlerpToRef(q, this._q, damp(o.turnSpeed * (1 - o.runTurnDrag * this.w.run), dt), q);
      const prev = this.yaw;
      this.yaw = q.toEulerAngles().y;
      return angDiff(prev, this.yaw) / dt;                                   // turn rate (rad/s) for the lean
    }

    _upperBody(speed, yawRate, dt, cam) {
      const o = this.o;
      const leanT = clamp(-yawRate * o.leanAmount * clamp01(speed / o.walkSpeed), -o.maxLean, o.maxLean);
      const acc = (speed - this.prevSpeed) / dt; this.prevSpeed = speed;
      const accT = clamp(acc * o.accelLean, -o.maxAccelLean, o.maxAccelLean);
      const f = cam.getDirection(BABYLON.Axis.Z);
      const d = angDiff(this.yaw, Math.atan2(f.x, f.z));
      const fade = clamp01((2.6 - Math.abs(d)) / 0.8);                       // aiming behind the body: fade out instead of flipping sides
      const twistT = clamp(d, -o.aimTwistMax, o.aimTwistMax) * fade * o.aimWeight;
      const pitchT = clamp(-Math.asin(clamp(f.y, -1, 1)), -o.aimPitchMax, o.aimPitchMax) * o.aimWeight;
      const s = damp(o.spineSmoothing, dt);
      this.lean += (leanT - this.lean) * s; this.accLean += (accT - this.accLean) * s;
      this.twist += (twistT - this.twist) * s; this.pitch += (pitchT - this.pitch) * s;

      if (this.spine) {                                                      // offset in the bone's local space, on top of this frame's animation pose
        const a = this.axes, off = this._off;
        Q.RotationAxisToRef(a.twist, this.twist, off);
        off.multiplyInPlace(Q.RotationAxis(a.pitch, this.pitch + this.accLean));
        off.multiplyInPlace(Q.RotationAxis(a.lean, this.lean));
        (this.spineBase || this.spine.rotationQuaternion).multiplyToRef(off, this.spine.rotationQuaternion);
      } else this.tilt.rotation.set(this.accLean, 0, this.lean);
    }

    dispose() {
      if (this._upd) this.scene.onBeforeRenderObservable.remove(this._upd);
      if (this._kb) this.scene.onKeyboardObservable.remove(this._kb);
      if (this._blur) window.removeEventListener("blur", this._blur);
      (this.groups || []).forEach((g) => g.dispose());
      if (this.root) this.root.dispose(false, true);
      (this._nodes || []).forEach((n) => n.dispose());
      if (this.collider) this.collider.dispose();
      this.ready = false;
    }
  }

  return TacticalCharacterController;
})();
