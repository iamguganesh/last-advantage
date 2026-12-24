/* player.js — FIRST-PERSON PLAYER (version 2: shooting-game controls).
   P = switch between the map viewer and first person.   In first person: click the game to capture the mouse,
   W/A/S/D walk, Shift sprint, Space jump, C or Ctrl = sit/crouch (C toggles, Ctrl holds), mouse look,
   Left mouse = fire (weapons.js), Right mouse = aim (zoom), E = use / pick up, F rifle, B ride bike, T tune hands,
   Esc releases the mouse, P goes back to the viewer.
   Phones: the same actions come from the on-screen buttons in ui.js (Game.ui.input). */
Game.player = (function () {
  const EYE = 1.7, EYE_CROUCH = 1.05, WALK = 3.8, SPRINT = 6.6, JUMP = 5.0, GRAV = 16, SENS = 0.0022, TOUCH_SENS = 0.0045;
  const ADS_FOV = 0.62, ADS_SENS = 0.55;
  let scene = null, cam = null, active = false, locked = false, first = true;
  let yaw = 0, pitch = 0, vy = 0, onGround = false, jumpReq = false, hint = null, lastX = 0, lastZ = 0;
  let eye = EYE, crouchTog = false, kickP = 0, kickY = 0, mouseFire = false, mouseAim = false;
  let health = 100, dead = false, deadT = 0, sinceHit = 99;
  let vx=0, vz=0, stride=0, run=0, impact=0, weight=0;
  function resetMotion(){
    vx=vz=stride=run=impact=weight=state.stepDelta=state.speed=state.stride=state.impact=0;
    state.moving=state.sprint=false;
  }
  const keys = {};
  const NOINPUT = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, fire: false, aim: false, sprint: false };
  const U = () => (Game.ui && Game.ui.input) || NOINPUT;
  const isTouch = () => !!(Game.ui && Game.ui.touch);
  const state = { moving: false, sprint: false, speed: 0, fwd: 0, strafe: 0, dYaw: 0, dPitch: 0, crouch: false, aiming: false };   // read by fparms.js / weapons.js

  function init(s) {
    scene = s;
    cam = new BABYLON.UniversalCamera("fp", new BABYLON.Vector3(0, 10, 0), scene);
    cam.minZ = 0.03; cam.maxZ = 5000; cam.fov = 1.0; cam.inertia = 0;
    cam.checkCollisions = true;
    cam.ellipsoid = new BABYLON.Vector3(0.4, 0.8, 0.4);
    cam.ellipsoidOffset = new BABYLON.Vector3(0, -0.5, 0);     // body below the eye; fits through 2.1 m doors
    cam.applyGravity = false;                                  // we do gravity ourselves from the terrain height

    hint = document.createElement("div");
    hint.style.cssText = "position:fixed;bottom:14px;left:50%;transform:translateX(-50%);color:#fff;background:rgba(0,0,0,.55);" +
                         "padding:6px 12px;border-radius:6px;font:13px sans-serif;display:none;pointer-events:none;white-space:nowrap";
    hint.textContent = "Click = capture mouse   WASD move   Shift sprint   Space jump   C sit   LMB fire   RMB aim   E use   F rifle   B bike   M map   R missile";
    document.body.appendChild(hint);

    window.addEventListener("keydown", (e) => {
      keys[e.code] = true;
      if (e.code === "KeyP" && !Game.room && !e.repeat && !Game.armory.inspecting && !document.getElementById("options").open) toggle();
      if (active && !e.repeat && e.code === "KeyB") toggleBike();
      if (active && e.code === "KeyC" && !e.repeat) toggleCrouch();
      if (active && e.code === "KeyE" && !e.repeat) interact();
      if (active && e.code === "Space") { jump(); e.preventDefault(); }
      if (active && e.code === "ControlLeft") e.preventDefault();
    });
    window.addEventListener("keyup", (e) => { keys[e.code] = false; });
    Game.canvas.addEventListener("click", () => {
      if (active && !locked && !isTouch() && Game.canvas.requestPointerLock) Game.canvas.requestPointerLock();
    });
    Game.canvas.addEventListener("mousedown", (e) => {
      if (!active || !locked) return;
      if (e.button === 0) mouseFire = true;
      if (e.button === 2) mouseAim = true;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) mouseFire = false;
      if (e.button === 2) mouseAim = false;
    });
    Game.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("pointerlockchange", () => {
      locked = document.pointerLockElement === Game.canvas;
      if (!locked) { mouseFire = false; mouseAim = false; }
    });
    document.addEventListener("mousemove", (e) => {
      if (!active || !locked) return;
      const s = SENS * Game.settings.sensitivity * (state.aiming ? ADS_SENS : 1);
      const dx = (e.movementX || 0) * s, dy = (e.movementY || 0) * s;
      yaw += dx; pitch = Math.max(-1.45, Math.min(1.45, pitch + dy));
      state.dYaw += dx; state.dPitch += dy;
    });
  }

  function toggleBike(assigned=null) {                                              // get on / off a dirt bike
    if (dead || Game.aircraft.flying) return;
    if (Game.objects.carrying || Game.network.holding) return Game.ui.toast("Drop the crate with USE first",2);

    if (!active || !Game.bike) return;
    if (Game.network.guest && assigned===null) {
      const n=Game.bike.nearest(cam.position.x,cam.position.z);
      if(Game.bike.riding || n.dist<=3.6)return Game.network.requestBike();
    }
    if (Game.bike.riding) {
      const d = Game.bike.dismount();
      cam.position.set(d.x, d.y + EYE, d.z); yaw = d.yaw; pitch = 0; vy = 0; cam.fov = 1.0; eye = EYE;
      lastX = d.x; lastZ = d.z; resetMotion();
      Game.fparms.attach(cam);
    } else if (Game.bike.tryMount(cam.position.x, cam.position.z, assigned)) {
      jumpReq=false;
      Game.fparms.detach(); yaw = 0; pitch = 0.12; cam.fov = 1.12;   // yaw is now the head turn relative to the bike
      crouchTog = false; mouseFire = false; mouseAim = false;
    } else {
      const n = Game.bike.nearest(cam.position.x, cam.position.z), old = hint.textContent;
      const msg = n.bike ? "Bike · " + Math.round(n.dist) + " m · green dot on map" : "All bikes occupied";
      if (Game.ui) Game.ui.toast(msg, 2.5);
      hint.textContent = msg;
      setTimeout(() => { hint.textContent = old; }, 2500);
    }
  }

  function toggleCrouch() { if (active && !(Game.bike && Game.bike.riding)) crouchTog = !crouchTog; }
  function jump() { jumpReq = true; }
  function addRecoil(up, side) { kickP += up; kickY += side; }        // called by weapons.js on every shot
  function wantsFire() { return active && !dead && (mouseFire || U().fire); }

  function interact() {                                                // E / USE button: guns, ammo boxes, movable objects
    if (!active || dead || Game.bike.riding) return false;
    if(Game.network.guest){Game.network.use();return true;}
    for (const m of ["aircraft","objects", "weapons", "resources"]) if (Game[m] && Game[m].interact && Game[m].interact(cam)) return true;
    if (Game.ui) Game.ui.toast("Nothing here to use", 1.2);
    return false;
  }

  // ---------- health ----------
  function damage(n) {                                                 // called by bots.js when a bullet hits you
    if (!active || dead) return;
    health = Math.max(0, health - n); sinceHit = 0;
    if (Game.ui) { Game.ui.setHealth(health); Game.ui.damageFlash(); }
    if (health <= 0) die();
  }
    function die() {
    if (Game.bike && Game.bike.riding) toggleBike();                   // get off the bike first
    dead = true; deadT = 3.5; mouseFire = false; mouseAim = false;
    const u = U(); u.fire = false; u.aim = false; u.sprint = false; u.moveX = 0; u.moveY = 0;
    if (Game.ui) Game.ui.banner("YOU WERE ELIMINATED", 3.5);
    if (Game.teams) Game.teams.eliminate(Game.teams.role);             // your team loses one player; if it was the last, the other team wins
  }

    function spawnPoint() {                                              // where you stand at the start of a round, by role
    const W = Game.world, role = (Game.teams && Game.teams.role) || "A";
    let x, z;
    if (role === "B") {
      const b = W.teamBBase;
      x = b.x - 5; z = b.z - 9;
    } else { const s = W.teamASpawn; x = s.x + 4; z = s.z + 4; }
    const yaw=role==="B"?Math.atan2(W.summit.x-x,W.summit.z-z):Math.atan2(-x,-z);
    return { x, z, y: W.heightAt(x, z), yaw };
  }

    function respawn() {                                                 // back to your team's start with full health and no weapon
    const sp = spawnPoint();
    dead = false; health = 100; sinceHit = 99; vy = 0; eye = EYE; crouchTog = false; kickP = 0; kickY = 0;
    cam.position.set(sp.x, sp.y + EYE, sp.z);
    cam.cameraDirection.set(0, 0, 0); cam.rotation.z = 0;
    yaw = sp.yaw; pitch = 0.05; lastX = cam.position.x; lastZ = cam.position.z; resetMotion();
    if (Game.weapons) Game.weapons.reset();
    if (Game.ui) Game.ui.setHealth(100);
  }

  function toggle() { active ? exit() : enter(); }

  function enter() {
    if (active) return;
    const v = Game.viewer && Game.viewer.cam;
    if (v) v.detachControl();
     if (first) {                                               // first time: stand at your team's start, looking at the map centre
      const sp = spawnPoint();
      cam.position.set(sp.x, sp.y + EYE, sp.z);
      yaw = sp.yaw; pitch = 0.05; first = false;
    }
    scene.activeCamera = cam;
    Game.fparms.attach(cam);
    active = true; vy = 0; eye = EYE; crouchTog = false; hint.style.display = isTouch() ? "none" : "block";
    lastX = cam.position.x; lastZ = cam.position.z; resetMotion();
    if (!isTouch() && Game.canvas.requestPointerLock) Game.canvas.requestPointerLock();
  }

  function exit() {
    if (!active || Game.aircraft.flying || Game.room) return;
    if (Game.bike && Game.bike.riding) { const d = Game.bike.dismount(); cam.position.set(d.x, d.y + EYE, d.z); Game.fparms.attach(cam); }
    cam.fov = 1.0; eye = EYE; crouchTog = false; mouseFire = false; mouseAim = false; kickP = 0; kickY = 0;
    const u = U(); u.fire = false; u.aim = false; u.sprint = false; u.moveX = 0; u.moveY = 0; u.lookX = 0; u.lookY = 0;
    active = false; hint.style.display = "none";
    if (document.exitPointerLock) document.exitPointerLock();
    Game.fparms.detach();
    const v = Game.viewer && Game.viewer.cam;
    if (v) { scene.activeCamera = v; v.attachControl(Game.canvas, true); }
  }

  function update(dt) {
    if (!active) return;
    dt = Math.min(dt, 0.05);
    if (dead) {                                                        // eliminated: camera sinks and tilts, then respawn
      deadT -= dt;
      cam.rotation.z += (0.9 - cam.rotation.z) * Math.min(1, dt * 3);
      const gy = Game.world.heightAt(cam.position.x, cam.position.z) + 0.4;
      cam.position.y += (gy - cam.position.y) * Math.min(1, dt * 4);
      if (deadT <= 0 && !Game.teams) respawn();                        // with teams: you stay down until the round restarts (teams.js calls respawn)
      return;
    }
    sinceHit += dt;
    if (health < 100 && sinceHit > 8) { health = Math.min(100, health + 3 * dt); if (Game.ui) Game.ui.setHealth(health); }   // slow regeneration
    const u = U(), riding = !!(Game.bike && Game.bike.riding);
    const aimed = !riding && (mouseAim || u.aim);
    state.aiming = aimed;

    if (u.lookX || u.lookY) {                                          // touch look (drag on the right side of the screen)
      const s = TOUCH_SENS * Game.settings.sensitivity * (aimed ? ADS_SENS : 1), tx = u.lookX * s, ty = u.lookY * s;
      yaw += tx; pitch = Math.max(-1.45, Math.min(1.45, pitch + ty));
      state.dYaw += tx; state.dPitch += ty; u.lookX = 0; u.lookY = 0;
    }
    kickP *= Math.exp(-9 * dt); kickY *= Math.exp(-9 * dt);            // recoil settles back

    if (Game.aircraft.flying) {
      jumpReq=false;
      resetMotion();
      Game.aircraft.control(dt,cam,yaw,pitch);
      state.sprint=state.moving=state.crouch=false;
      return;
    }
    if (riding) {                                                      // ON THE BIKE: the bike drives, the camera sits on the rider's head
      jumpReq=false;
      resetMotion();
      Game.bike.drive(dt, keys);
      yaw = Math.max(-2.2, Math.min(2.2, yaw));
      const e = Game.bike.eye();
      cam.position.copyFromFloats(e.x, e.y, e.z);
      cam.rotation.set(pitch + e.pitch * 0.5, e.yaw + yaw, e.roll * 0.35);
      state.speed = Math.abs(Game.bike.speed()); state.moving = false; state.sprint = false; state.crouch = false;
      state.dYaw *= 0.5; state.dPitch *= 0.5;
      lastX = cam.position.x; lastZ = cam.position.z;
      return;
    }
    cam.rotation.set(pitch - kickP, yaw + kickY, 0);


    let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + u.moveY;
    let r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + u.moveX;
    f = Math.max(-1, Math.min(1, f)); r = Math.max(-1, Math.min(1, r));
    state.fwd = f; state.strafe = r;                           // read by fparms.js (weapon tilts when strafing)

    const ctrl = !!keys.ControlLeft;
    const wantSprint = !!(keys.ShiftLeft || keys.ShiftRight || u.sprint) && f > 0.2;
    const sprint = wantSprint && !ctrl && !aimed && !wantsFire();
    if (sprint) crouchTog = false;                             // sprinting stands you up
    const crouching = crouchTog || ctrl;
    state.crouch = crouching;
    const speed = (sprint ? SPRINT : WALK) * (crouching ? 0.5 : aimed ? .68 : 1);
    eye += ((crouching ? EYE_CROUCH : EYE) - eye) * Math.min(1, dt * 10);

    let dx = 0, dz = 0;
    const len = Math.hypot(f, r);
    if (len > 0) {
      const mag = Math.min(1, len); f /= len; r /= len;
      dx = (Math.sin(yaw) * f + Math.cos(yaw) * r) * speed * mag * dt;
      dz = (Math.cos(yaw) * f - Math.sin(yaw) * r) * speed * mag * dt;
    }
    // Blend velocity in world space so reversals and turns carry momentum.
    const response=1-Math.exp(-dt*(onGround ? (len ? 14 : 23) : 6));
    vx+=(dx/Math.max(dt,1e-5)-vx)*response;
    vz+=(dz/Math.max(dt,1e-5)-vz)*response;
    dx=vx*dt; dz=vz*dt;
    const W = Game.world, p = cam.position, lim = Game.config.map.half - 30;
    const actual = Math.hypot(p.x - lastX, p.z - lastZ) / Math.max(dt, 1e-4);     // real horizontal speed (m/s), after collisions
    const measured=Math.min(actual,SPRINT);
    state.speed += (measured-state.speed)*(1-Math.exp(-16*dt));
    if(measured>.1)state.walkDir=Math.atan2(p.x-lastX,p.z-lastZ);
    lastX = p.x; lastZ = p.z;
    if (Math.abs(p.x + dx) > lim) dx = 0;
    if (Math.abs(p.z + dz) > lim) dz = 0;
    if ((dx || dz) && W.slopeAt(p.x + dx, p.z + dz) > 0.9 &&
        W.heightAt(p.x + dx, p.z + dz) > W.heightAt(p.x, p.z)) { dx = 0; dz = 0; }       // too steep to climb

    let groundY = W.heightAt(p.x + dx, p.z + dz) + eye;
    // floors, stairs and roofs of buildings: cast a ray down from the eye and stand on whatever is there
    const ray = new BABYLON.Ray(new BABYLON.Vector3(p.x + dx, p.y, p.z + dz), new BABYLON.Vector3(0, -1, 0), eye + 1.5);
    const hit = scene.pickWithRay(ray, (m) => m.isEnabled() && !!(m.metadata && m.metadata.walkable));
    if (hit && hit.hit && hit.pickedPoint) groundY = Math.max(groundY, hit.pickedPoint.y + eye);
    if (jumpReq && onGround) { vy = JUMP; onGround = false; crouchTog = false; }
    jumpReq = false;
    vy -= GRAV * dt;
    let ny = p.y + vy * dt;
    if (ny <= groundY || (onGround && vy <= 0 && groundY - p.y > -0.8)) {
      if(!onGround)impact=Math.min(1,Math.max(0,(-vy-2)/4));
      ny = groundY; vy = 0; onGround = true;
    }
    else onGround = false;
    cam.cameraDirection.copyFromFloats(dx, ny - p.y, dz);   // Babylon moves the camera and stops it at building walls

    state.moving = measured>.16 && onGround;
    state.sprint = sprint && state.moving;
    run+=((state.sprint ? 1 : 0)-run)*(1-Math.exp(-10*dt));
    weight+=((state.moving ? Math.min(1,state.speed/2) : 0)-weight)*(1-Math.exp(-15*dt));
    // One cycle per left/right pair. A blocked player cannot generate steps.
    state.stepDelta=state.moving ? dt*Math.min(12,measured*(crouching ? 3.15 : 2.32-.65*run)) : 0;
    stride+=state.stepDelta;
    state.stride=stride;
    state.impact=impact;
    const motion=(aimed ? .12 : crouching ? .45 : 1);
    cam.rotation.x+=motion*(weight*(.003+.003*run)*Math.sin(2*stride)+impact*.029);
    cam.rotation.z=motion*weight*((.006+.007*run)*Math.sin(stride)-state.strafe*.014);
    cam.fov+=((aimed ? ADS_FOV : 1+.052*run)-cam.fov)*(1-Math.exp(-12*dt));
    impact*=Math.exp(-12*dt);
    Game.player.state.dYaw *= 0.5; Game.player.state.dPitch *= 0.5;   // arm lag fades out
  }
  return {
    sync(hp){
      if(hp<=0 && Game.bike.riding)toggleBike(false);
      if(hp<health)Game.ui.damageFlash();
      if(hp<=0 && !dead)Game.ui.banner("YOU WERE ELIMINATED",3);
      dead=hp<=0;health=Math.max(0,hp);Game.ui.setHealth(health);
    },
    init, update, toggle, enter, exit, face(y){yaw=y;pitch=.22;}, state, jump, damage, respawn, toggleCrouch, toggleBike, interact, addRecoil, wantsFire,
    get active() { return active; }, get dead() { return dead; }, get health() { return health; }
  };
})();
