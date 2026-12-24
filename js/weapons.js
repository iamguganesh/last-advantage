/* weapons.js — SHOOTING AND AMMO (version 1).
   Hold fire (left mouse / FIRE button) with the rifle drawn (F). Full-auto, 30 rounds, NO reloading (as designed).
   You cannot shoot while sprinting or riding the bike. Bullets are raycasts from the centre of the screen with a small spread
   (bigger when moving, smaller when aiming or crouching). Each shot: recoil kick, muzzle flash, impact puff.

   HOW OTHER FILES PLUG IN
   - GUN PICKUPS: 5 rifles lie at the gun spots of the Team A camp (zone-teamA.js). Walk close, press E / tap USE. First one to claim a gun
                    gets it (Game.weapons.claimGun(id) is the single claim point; reset() starts a new match)
   - Game.weapons.giveGun(rounds)  : gives the player a gun directly (used by claimGun)
   - Game.weapons.addAmmo(n)       : ammo box (resources.js)
   - Game.weapons.status()         : { has, ammo, armed, spread } for the HUD
   - Making something shootable    : give its mesh  mesh.metadata = { onHit(damage, point) { ... } }  (bots, Team B vehicles)
   - Making something bullets pass through: mesh.metadata = { noShoot: true } */
Game.weapons = (function () {
  const START_WITH_GUN = false;                        // false = you start with NO weapon and must find one. true = test mode with a rifle.
  const PICKUP_R = 2.2;                                // how close (metres) you must be to pick a gun up
  const RATE = 0.11, DAMAGE = 34, RANGE = 600, KICK_UP = 0.011, KICK_SIDE = 0.004;

  let scene = null, has = false, ammo = 0, cd = 0, flash = null, flashT = 0, spread = 8, bloom = 0, fxNext = 0;
  const fx = [], brass=[];
  let nextCase=0;
  // A small pool in world space lets spent cases fall away as the camera turns.
  function cycleShot(strength,side){
    const rig=Game.fparms.rifle;
    Game.fparms.kick(strength,side);
    const shell=brass[nextCase++%brass.length], V=BABYLON.Vector3;
    const world=rig.computeWorldMatrix(true);
    V.TransformCoordinatesFromFloatsToRef(.04,.13,.05,world,shell.mesh.position);
    V.TransformNormalToRef(new V(1.6+Math.random()*.5,1.1+Math.random()*.5,-.32),world,shell.velocity);
    shell.age=0;shell.mesh.setEnabled(true);
    flash.parent=rig;flash.position.set(0,.119,.735);
    flash.scaling.set(.57,.57,1.1+Math.random());
    flash.setEnabled(true);flashT=.045;
  }
  const guns = [];                                     // { id, x, y, z, root, marker, taken }
  let nearGun = null;

  function init(s) {
    scene = s;
    const fm = new BABYLON.StandardMaterial("muzzleFlashMat", scene);
    fm.emissiveColor = new BABYLON.Color3(1, 0.8, 0.35); fm.disableLighting = true; fm.fogEnabled = false;
    flash = BABYLON.MeshBuilder.CreateSphere("muzzleFlash", { diameter: 0.09, segments: 6 }, scene);
    flash.material = fm; flash.renderingGroupId = 1; flash.isPickable = false; flash.setEnabled(false);

    const metal=new BABYLON.StandardMaterial("brass",scene);
    metal.diffuseColor.set(.76,.45,.14);metal.specularColor.set(.9,.68,.36);
    for(let i=0;i<6;i++){
      const mesh=BABYLON.MeshBuilder.CreateCylinder("spent case",{diameter:.012,height:.044,tessellation:8},scene);
      mesh.material=metal;mesh.isPickable=false;mesh.setEnabled(false);
      brass.push({mesh,age:1,velocity:new BABYLON.Vector3()});
    }
    const im = new BABYLON.StandardMaterial("impactFxMat", scene);
    im.emissiveColor = new BABYLON.Color3(1, 0.7, 0.35); im.disableLighting = true;
    for (let i = 0; i < 12; i++) {
      const m = BABYLON.MeshBuilder.CreateSphere("impactFx", { diameter: 1, segments: 5 }, scene);
      m.material = im; m.isPickable = false; m.setEnabled(false);
      fx.push({ mesh: m, t: 1 });
    }
    reset();
  }

  function giveGun(rounds) {
    has = true; ammo = rounds;
    if (Game.fparms) Game.fparms.setArmed(true);
    if (Game.ui && Game.player.active) Game.ui.toast("Rook equipped", 2);
  }
  function addAmmo(n) { ammo += n; }
  function status() { return { has, ammo, armed: !!(Game.fparms && Game.fparms.isArmed()), spread }; }

  // ---------- gun pickups: 5 rifles hidden around the Team A camp ----------
    function buildGunMesh() {
    const MB = BABYLON.MeshBuilder, parts = [];
    const METAL = [0.10, 0.10, 0.11], STEEL = [0.22, 0.22, 0.23], WOOD = [0.38, 0.21, 0.10], POLY = [0.06, 0.06, 0.065];
    const paint = (m, c) => {
      const n = m.getTotalVertices(), col = [];
      for (let i = 0; i < n; i++) col.push(c[0], c[1], c[2], 1);
      m.setVerticesData(BABYLON.VertexBuffer.ColorKind, col);
    };
    const box = (w, h, d, x, y, z, c, rz) => {
      const m = MB.CreateBox("pk", { width: w, height: h, depth: d }, scene);
      m.position.set(x, y, z); m.rotation.z = rz || 0; paint(m, c); parts.push(m);
    };
    const cyl = (dia, len, x, y, z, c) => {
      const m = MB.CreateCylinder("pk", { diameter: dia, height: len, tessellation: 10 }, scene);
      m.rotation.z = Math.PI / 2; m.position.set(x, y, z); paint(m, c); parts.push(m);
    };
    box(0.36, 0.075, 0.05, 0, 0, 0, METAL);                    // receiver
    box(0.34, 0.02, 0.046, 0, 0.046, 0, STEEL);                // dust cover
    box(0.02, 0.022, 0.02, 0.03, 0.035, 0.03, STEEL);          // charging handle
    box(0.02, 0.026, 0.03, 0.12, 0.066, 0, METAL);             // rear sight
    box(0.27, 0.058, 0.05, 0.31, -0.008, 0, WOOD);             // lower handguard
    box(0.27, 0.02, 0.046, 0.31, 0.036, 0, WOOD);              // upper handguard
    cyl(0.02, 0.30, 0.31, 0.062, 0, STEEL);                    // gas tube
    cyl(0.02, 0.34, 0.63, 0.012, 0, METAL);                    // barrel
    cyl(0.034, 0.06, 0.82, 0.012, 0, METAL);                   // muzzle brake
    box(0.012, 0.045, 0.012, 0.74, 0.04, 0, METAL);            // front sight post
    box(0.28, 0.08, 0.042, -0.31, -0.012, 0, WOOD, -0.10);     // stock
    box(0.03, 0.10, 0.048, -0.455, -0.03, 0, POLY, -0.10);     // butt pad
    box(0.045, 0.13, 0.05, 0.05, -0.10, 0, POLY, 0.12);        // magazine (upper, curved)
    box(0.045, 0.09, 0.05, 0.085, -0.195, 0, POLY, 0.30);      // magazine (lower, curved)
    box(0.04, 0.10, 0.04, -0.11, -0.085, 0, POLY, -0.28);      // pistol grip
    box(0.075, 0.008, 0.03, -0.03, -0.054, 0, STEEL);          // trigger guard
    parts.forEach((m) => m.computeWorldMatrix(true));
    const merged = BABYLON.Mesh.MergeMeshes(parts, true, true);
    gunMat.diffuseColor = new BABYLON.Color3(1, 1, 1);         // colours come from the parts
    gunMat.specularColor = new BABYLON.Color3(0.35, 0.35, 0.35); gunMat.specularPower = 40;
    merged.material = gunMat; merged.isPickable = false;
    return merged;
  }
  let gunMat = null;
  function spawnGuns() {
    guns.forEach((g) => g.root.dispose());
    guns.length = 0; nearGun = null;
    const cfg = Game.config, n = cfg.teamA.guns || 5;
    if (!gunMat) {
      gunMat = new BABYLON.StandardMaterial("pickupGunMat", scene);
      gunMat.diffuseColor = new BABYLON.Color3(0.13, 0.13, 0.14); gunMat.specularColor = new BABYLON.Color3(0.3, 0.3, 0.3);
    }
    // positions: the 5 hidden gun spots of the Team A camp (zone-teamA.js, it draws the green debug markers itself)
    const spots = ((Game.zoneTeamA && Game.zoneTeamA.gunSpots) || []).slice(0, n);
    if (!spots.length) {                                                          // fallback: random flat spots around the camp
      const sp = cfg.teamA.spawn, rnd = Game.utils.rng((cfg.seed || 7) + 101);
      for (let tries = 0; spots.length < n && tries < 300; tries++) {
        const a = rnd() * Math.PI * 2, d = 12 + rnd() * 34, x = sp.x + Math.cos(a) * d, z = sp.z + Math.sin(a) * d;
        if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < 10)) continue;
        if (tries < 150 && Game.world.slopeAt(x, z) > 0.6) continue;
        spots.push({ x, y: Game.world.heightAt(x, z), z });
      }
    }
    const template = buildGunMesh();
    spots.forEach((s, i) => {
      const root = template.clone("pickupGun" + i);
      root.position.set(s.x, s.y + 0.14, s.z); root.rotation.set(0, (i * 2.399) % 6.283, 0.04); root.isPickable = false;
      Game.armory.equip(root,true);
      guns.push({ id: i, x: s.x, y: s.y, z: s.z, root, marker: null, taken: false });
    });
    template.dispose();
  }

  // The ONE place a gun is claimed. When multiplayer exists, the server decides who got there first and calls this.
  function claimGun(id, bot) {
    const g = guns[id];
    if (!g || g.taken || (bot ? bot.hasGun : has)) return false;
    g.taken = true; g.root.setEnabled(false); if (g.marker) g.marker.setEnabled(false);
    if (bot) {
      bot.hasGun = true;
      bot.ammo = Game.config.teamA.gunRounds;
      bot.gun.setEnabled(true);
    } else giveGun(Game.config.teamA.gunRounds);
    return true;
  }

  function scanPickups() {
    nearGun = null;
    if (Game.bike && Game.bike.riding) { if (Game.ui) Game.ui.prompt(null); return; }
    const p = scene.activeCamera.position;
    let bd = PICKUP_R;
    for (const g of guns) {
      if (g.taken) continue;
      const d = Math.hypot(g.x - p.x, g.z - p.z), dy = p.y - g.y;
      if (d < bd && dy > 0.3 && dy < 3.2) { bd = d; nearGun = g; }
    }
    if (Game.ui) Game.ui.prompt(nearGun && !has ? (Game.ui.touch ? "Tap USE to pick up the rifle" : "Press E to pick up the rifle") : null);
  }

  function interact() {                                // called by player.js (E key / USE button)
    if (!nearGun) return false;
    if (has) { if (Game.ui) Game.ui.toast("You already carry a weapon", 1.5); return true; }
    return claimGun(nearGun.id);
  }

  // new match: put every gun back and take the player's weapon away
  function reset() {
    has = false; ammo = cd = bloom = flashT = 0;
    flash.setEnabled(false);
    for(const shell of brass){shell.age=1;shell.mesh.setEnabled(false);}
    Game.fparms.setArmed(false);
    spawnGuns();
    if (Game.teams.role === "B") giveGun(Game.config.teamB.gunRounds);
    else if (START_WITH_GUN) giveGun(Game.config.teamA.gunRounds);
  }

  function impact(p) {
    const f = fx[fxNext++ % fx.length];
    f.mesh.position.copyFrom(p); f.mesh.scaling.setAll(0.05); f.mesh.visibility = 1; f.mesh.setEnabled(true); f.t = 0;
  }

  const shootable = (m) => m.isPickable && m.isEnabled() && m.isVisible && (m.visibility > 0 || m.name === "terrain") && !(m.metadata && m.metadata.noShoot) &&
                           !/sky|grass|muzzle|impactFx/i.test(m.name);

  function fire() {
    const cam = scene.activeCamera, P = Game.player;
    Game.audio.sound("shot",cam.position);
    ammo--; cd = RATE;
    const aim = P.state.aiming, mv = P.state.moving, cr = P.state.crouch;
    const sp = (1+bloom*.55) * (mv ? 0.03 : 0.008) * (aim ? 0.4 : 1) * (cr ? 0.7 : 1);
    const yaw = cam.rotation.y + (Math.random() - 0.5) * sp, pitch = cam.rotation.x + (Math.random() - 0.5) * sp;
    const dir = new BABYLON.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const hit = scene.pickWithRay(new BABYLON.Ray(cam.position.clone(), dir, RANGE), shootable);
    if (hit && hit.hit && hit.pickedPoint) {
      impact(hit.pickedPoint);
      const md = hit.pickedMesh && hit.pickedMesh.metadata;
      if (md && md.onHit) { md.onHit(DAMAGE, hit.pickedPoint); if (Game.ui) Game.ui.hitMarker(); }
    }
    const strength=(aim ? .65 : 1)*(cr ? .78 : 1)*(1+bloom*.27);
    const side=(Math.random()*2-1)*strength;
    P.addRecoil(KICK_UP*strength,KICK_SIDE*side);
    if (Game.bots && Game.bots.noise) Game.bots.noise(cam.position, 170);          // enemies hear the shot
    cycleShot(strength,side);
    bloom = Math.min(1, bloom + 0.34);
  }

  function update(dt) {
    cd -= dt;
    for(const shell of brass){
      if(shell.age>=.56)continue;
      const m=shell.mesh,v=shell.velocity;
      shell.age+=dt;
      if(shell.age>=.56){m.setEnabled(false);continue;}
      m.position.x+=v.x*dt;m.position.z+=v.z*dt;
      m.position.y+=(v.y-4.905*dt)*dt;v.y-=9.81*dt;
      m.rotation.set(shell.age*34,shell.age*15,shell.age*22);
    }
    for (const f of fx) {                                                   // impact puffs grow and fade
      if (f.t >= 1) continue;
      f.t += dt / 0.25; if (f.t >= 1) { f.mesh.setEnabled(false); continue; }
      f.mesh.scaling.setAll(0.05 + f.t * 0.3); f.mesh.visibility = 1 - f.t;
    }
    if (flashT > 0) { flashT -= dt; if (flashT <= 0) flash.setEnabled(false); }
    const P = Game.player;
    if (!P || !P.active) return;
    if(Game.aircraft.flying)return;
    scanPickups();
    if(Game.network.guest)return;
    if (!has && Game.fparms.isArmed()) Game.fparms.setArmed(false);     // no gun = nothing in your hands
    bloom = Math.max(0, bloom - dt * 2.5);
    let tgt = 8 + (P.state.moving ? 10 : 0) + bloom * 14;
    if (P.state.aiming) tgt *= 0.6;
    if (P.state.crouch) tgt *= 0.75;
    spread += (tgt - spread) * Math.min(1, dt * 12);

    const riding = !!(Game.bike && Game.bike.riding);
    if (!riding && !Game.objects.carrying && !ammo && cd <= 0 && P.wantsFire()) {
      cd = .9;
      const hit = scene.pickWithRay(scene.activeCamera.getForwardRay(2.1),shootable);
      if (hit?.pickedMesh?.metadata?.onHit) {
        hit.pickedMesh.metadata.onHit(20,hit.pickedPoint);
        Game.ui.hitMarker();
      }
      return;
    }
    if (Game.objects.carrying || !has || !Game.fparms.isArmed() || riding || P.state.sprint || cd > 0 || !P.wantsFire()) return;
    if (ammo > 0) fire();
    else { cd = 0.3; if (Game.ui) Game.ui.toast("Out of ammo - find an ammo box", 1.5); }
  }

  return { sync(own,n){
    if(own && has && n<ammo && Game.player.active && Game.fparms.isArmed())cycleShot(Game.player.state.aiming ? .65 : 1,0);
    if(own!==has)Game.fparms.setArmed(own);has=own;ammo=n;},init, update, giveGun, addAmmo, status, interact, claimGun, spawnGuns, reset, guns, get has() { return has; } };
})();
