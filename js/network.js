// Optional private room. The host runs one simulation. Guests supply poses and actions.
// Movement is trusted, so use with friends, not on a competitive public server.
Game.network = (() => {
  const V = BABYLON.Vector3;
  let holding = false;
  let socket,
    slot = -1,
    timer = 0,
    round = 0,
    received = -1,
    events = 0,
    action = "",
    badge;
  const peers = new Map();
  const guest = () => slot > 0;
  const me = () => Game.bots.list[slot - 1];
  function send(packet) {
    if (socket?.readyState === 1 && socket.bufferedAmount < 262144) socket.send(JSON.stringify(packet));
  }
  function init() {
    if (!Game.room) return;
    badge = document.createElement("small");
    badge.style.cssText = "position:fixed;bottom:0;left:2px;background:#13211d;color:white;z-index:20";
    badge.textContent = "Connecting…";
    document.body.append(badge);
    const btn = document.getElementById("deploy");
    btn.disabled = true;
    socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/match/" +
        encodeURIComponent(Game.room),
    );
    socket.onclose = () => {
      badge.textContent = "Room closed · refresh to reconnect";
      btn.disabled = true;
    };
    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.slot !== undefined) {
        slot = msg.slot;
        if (!guest()) btn.disabled = false;
        else {
          Game.teams.role = slot <= 20 ? "A" : "B";
          Game.bots.makeBot(24, 0, 0, "B");
          Game.weapons.reset();
          Game.ui.briefing();
        }
        badge.textContent = Game.room + " · " + (guest() ? "Joining…" : "Host · Team B");
      } else if (guest()) receive(msg);
      else if (msg.left) release(msg.left);
      else if (msg.slotId) {
        try {
          input(msg.slotId, JSON.parse(msg.input));
        } catch (err) {
          console.warn("Ignored malformed peer input", err);
        }
      }
    };
  }
  function park(id) {
    const bike=Game.bike.list.find(b=>b.remoteSlot===id);
    if(!bike)return;
    bike.remoteSlot=0;
    Game.bike.release(bike);
  }
  function release(id) {
    park(id);
    const b = Game.bots.list[id - 1];
    if (b) {
      Game.objects.remote(b, null);
      b.remote = false;
      b.seated=false;
      b.state = b.dead ? "dead" : "patrol";
      b.wp = null;
    }
    peers.delete(id);
  }
  function input(id, data) {
    if (!data || data.round !== round || ![data.x, data.y, data.z, data.yaw, data.pitch].every(Number.isFinite))
      return;
    if (Math.max(Math.abs(data.x), Math.abs(data.z)) > 750 || Math.abs(data.y) > 500) return;
    const b = Game.bots.list[id - 1];
    if (!b || b.dead || b.pilot) return;
    if (b.bike) Game.bots.leaveBike(b);
    if (b.bikeTarget) {
      b.bikeTarget.botRider = null;
      b.bikeTarget = null;
    }
    b.remote = true;
    peers.set(id, true);
    const pos = new V(data.x, data.y, data.z);
    const dir = new V(
      Math.sin(data.yaw) * Math.cos(data.pitch),
      -Math.sin(data.pitch),
      Math.cos(data.yaw) * Math.cos(data.pitch),
    );
    b.x = data.x;
    b.z = data.z;
    b.y = data.y - (data.crouch ? 1.05 : 1.7);
    b.yaw = data.yaw;
    b.cr = data.crouch ? 1 : 0;
    b.pr = 0;
    b.moving = !!data.moving;
    b.spd = b.moving ? Math.max(0,Math.min(6.6,Number(data.speed)||4)) : 0;
    b.walkDir = Number.isFinite(data.walkDir) ? data.walkDir : b.yaw;
    b.seated=Game.bike.list.some(m=>m.remoteSlot===id);
    b.state = data.fire || data.aim ? "combat" : "patrol";
    b.root.position.set(b.x, b.y - 0.4 * b.cr, b.z);
    b.root.rotation.y = b.yaw;
    Game.bots.animate(b, 0.065);
    const ride=Game.bike.list.find(m=>m.remoteSlot===id);
    if(ride){
      if(data.action==="off")park(id);
      else if(data.ride && Math.hypot(data.ride[0]-b.x,data.ride[2]-b.z)<3)
        Game.bike.sync(ride,data.ride);
      return;
    }
    if(data.action==="bike" && !b.crate){
      const n=Game.bike.nearest(b.x,b.z);
      if(n.dist<=3.6)n.bike.remoteSlot=id;
      return;
    }
    if (Game.objects.remote(b, pos, data.action === "use") || b.crate) return;
    if (data.action === "use") {
      const gun = Game.weapons.guns.find((g) => !g.taken && Math.hypot(g.x - b.x, g.z - b.z) < 2.2);
      if (!b.hasGun && gun) Game.weapons.claimGun(gun.id, b);
      else if (b.team === "A" && Game.resources.reserve(pos)) b.heavy = true;
      else if (b.ammo < 30 && Game.resources.take(pos)) {
        b.hasGun = true;
        b.ammo = 30;
        b.gun.setEnabled(true);
      }
    }
    if ((data.action === "launch" || data.action === "guided") && b.heavy) {
      b.heavy = false;
      const toward = Game.aircraft.position.subtract(pos);
      Game.aircraft.fire(
        pos,
        dir,
        "A",
        data.action === "guided" && toward.length() <= 550 && V.Dot(dir, toward.normalize()) > 0.975
          ? Game.aircraft
          : null,
      );
    }
    if (!data.fire || performance.now() < (b.nextShot || 0)) return;
    const armed = b.ammo > 0;
    b.nextShot = performance.now() + (armed ? 110 : 900);
    if (armed) {
      b.ammo--;
      Game.audio.sound("shot", pos);
      Game.bots.noise(pos, 170, b.team);
    }
    const ray = new BABYLON.Ray(pos, dir, armed ? 600 : 2.1);
    const hit = Game.scene.pickWithRay(
      ray,
      (m) =>
        m.isEnabled() &&
        m.isVisible &&
        m.isPickable &&
        ((m.metadata?.soldier && m.metadata.soldier !== b) ||
          m.checkCollisions ||
          m.metadata?.air ||
          m.metadata?.walkable ||
          m.name === "terrain"),
    );
    const md = hit?.pickedMesh?.metadata,
      enemy = md?.soldier;
    const host = Game.scene.activeCamera.position,
      diff = host.subtract(pos),
      along = V.Dot(dir, diff);
    const damage = armed ? 34 : 20;
    if (
      b.team === "A" &&
      !Game.aircraft.flying &&
      along > 0 &&
      along < (hit?.hit ? hit.distance : ray.length) &&
      V.Distance(pos.add(dir.scale(along)), host.add(new V(0, -0.55, 0))) < 0.84
    )
      Game.player.damage(damage);
    else if (enemy && enemy.team !== b.team) Game.bots.hit(enemy, damage, hit.pickedPoint, b);
    else if (md?.air && b.team === "A") Game.aircraft.damage(damage * 0.17);
  }
  function snapshot() {
    const a = Game.aircraft,
      w = Game.weapons.status(),
      r = Game.resources,
      cam = Game.scene.activeCamera;
    const cm = (value) => Math.round(value * 100) / 100;
    const list = Game.bots.list.map((b) => [
      cm(b.x),
      cm(b.y),
      cm(b.z),
      cm(b.yaw),
      cm(b.hp),
      b.ammo,
      b.hasGun,
      b.moving,
      cm(b.cr),
      cm(b.pr),
      b.heavy,
      b.pilot,
      !!b.crate,
      b.aim>.45,
      !!(b.bike || b.seated), cm(b.spd), cm(b.walkDir),
    ]);
    const c = cam.position;
    list.push([
      cm(c.x),
      cm(c.y - (Game.player.state.crouch ? 1.05 : 1.7)),
      cm(c.z),
      cm(cam.rotation.y),
      Game.player.health,
      w.ammo,
      w.has,
      Game.player.state.moving,
      Number(Game.player.state.crouch),
      0,
      false,
      a.flying || !Game.player.active,
      false, Game.player.state.aiming || Game.player.wantsFire(), !!Game.bike.riding,
      cm(Game.player.state.speed), cm(Game.player.state.walkDir||0),
    ]);
    send({
      round,
      list,
      active: Game.player.active,
      alive: Game.teams.alive,
      site: r.site.id,
      stock: r.stock,
      launcher: r.available,
      guns: Game.weapons.guns.map((g) => g.taken),
      air: a.snapshot(),
      bikes: Game.bike.list.map(b=>[b.remoteSlot || (b.botRider || b===Game.bike.riding ? -1 : 0),Game.bike.pose(b)]),
      blasts: Game.destruction.history,
      boxes: Game.objects.crates.map(({ box }) => [
        ...box.position.asArray(),
        box.rotation.y,
        box.isEnabled(),
        box.checkCollisions,
      ]),
    });
  }
  function receive(msg) {
    if (!msg.list) return;
    if (received !== msg.round) {
      events = 0;
      received = msg.round;
      Game.destruction.reset();
      Game.weapons.reset();
      if(Game.bike.riding)Game.player.toggleBike(false);
      Game.player.respawn();
      Game.ui.setHealth(100);
    }
    const btn = document.getElementById("deploy");
    btn.disabled = !msg.active;
    badge.textContent = Game.room + " · " + (msg.active ? "Team " + Game.teams.role : "Waiting for host");
    Game.resources.sync(msg.site, msg.stock, msg.launcher, !!msg.list[slot - 1][10]);
    Game.aircraft.sync(msg.air);
    if(msg.bikes){
      const mine=Game.bike.list[msg.bikes.findIndex(([owner])=>owner===slot)];
      if(Game.bike.riding && Game.bike.riding!==mine)Game.player.toggleBike(false);
      msg.bikes.forEach(([owner,pose],i)=>{
        const bike=Game.bike.list[i];
        if(!bike)return;
        bike.remoteSlot=owner;
        if(bike!==Game.bike.riding)Game.bike.sync(bike,pose);
      });
      if(mine && !Game.bike.riding)Game.player.toggleBike(mine);
    }
    if (msg.alive.A === 0 || msg.alive.B === 0)
      Game.ui.banner(msg.alive[Game.teams.role] ? "VICTORY" : "DEFEAT", 1);
    if (Game.teams.alive.A !== msg.alive.A || Game.teams.alive.B !== msg.alive.B) {
      Object.assign(Game.teams.alive, msg.alive);
      Game.ui.setTeamInfo(msg.alive.A, msg.alive.B);
    }
    Game.weapons.guns.forEach((g, i) => {
      g.taken = msg.guns[i];
      g.root.setEnabled(!g.taken);
    });
    msg.list.forEach(([x, y, z, yaw, hp, ammo, hasGun, moving, cr, pr, heavy, hidden, carrying, aiming, seated, spd=4, walkDir=yaw], i) => {
      const b = Game.bots.list[i];
      b.root.setEnabled(b !== me() && !hidden && hp > 0);
      if (b === me()) {
        holding = !!msg.list[i][12];
        Game.weapons.sync(hasGun, ammo);
        Game.player.sync(hp);
      }
      if (b.ammo > ammo && hp > 0) Game.audio.sound("shot", new V(x, y, z));
      Object.assign(b, { x, y, z, yaw, hp, ammo, dead: hp <= 0, hasGun, moving, cr, pr, spd, walkDir });
      b.root.position.set(x, y - 0.4 * cr, z);
      b.root.rotation.y = yaw;
      b.state=aiming?"combat":"patrol";
      b.seated=seated;
      Game.bots.animate(b, 0.08);
      b.root.rotation.x += pr * 1.4;
    });
    msg.boxes.forEach(([x, y, z, yaw, enabled, solid], i) => {
      const box = Game.objects.crates[i].box;
      box.position.set(x, y, z);
      box.rotation.y = yaw;
      box.setEnabled(enabled);
      box.checkCollisions = solid;
    });
    while (events < msg.blasts.length) {
      const [x, y, z, team] = msg.blasts[events++];
      Game.destruction.blast(new V(x, y, z), team, true);
    }
  }
  function update(dt) {
    if (!Game.room || slot < 0) return;
    if (!guest())
      for (const id of peers.keys()) {
        const b = Game.bots.list[id - 1];
        b.remote = true;
        if (b.dead) park(id);
        if (b.dead && b.crate) Game.objects.remote(b, null);
        if (!b.dead && b.alert < 6) b.hp = Math.min(100, b.hp + dt * 3);
        b.alert = Math.max(0, b.alert - dt);
      }
    timer -= dt;
    if (timer > 0 && !action) return;
    // Carry the fractional interval across frames. Skip obsolete frames after a stall.
    timer = Math.min(1 / 15, Math.max(0, timer + 1 / 15));
    if (!guest() && !Game.player.active) timer = 0.5;
    if (!guest()) snapshot();
    else if (Game.player.active && !Game.player.dead) {
      const c = Game.scene.activeCamera;
      send({
        round: received,
        x: c.position.x,
        y: c.position.y,
        z: c.position.z,
        yaw: c.rotation.y,
        pitch: c.rotation.x,
        aim: Game.player.state.aiming,
        crouch: Game.player.state.crouch,
        moving: Game.player.state.moving, speed: Game.player.state.speed, walkDir: Game.player.state.walkDir,
        fire: Game.player.wantsFire() && (!Game.weapons.has || Game.fparms.isArmed()),
        ride: Game.bike.riding ? Game.bike.pose(Game.bike.riding) : undefined,
        action,
      });
      action = "";
    }
  }
  return {
    init,
    update,
    get holding() {
      return holding;
    },
    get guest() {
      return guest();
    },
    requestBike() {
      action=Game.bike.riding?"off":"bike";
    },
    use() {
      action = "use";
    },
    launch(locked) {
      action = locked ? "guided" : "launch";
    },
    restart() {
      round++;
    },
  };
})();
