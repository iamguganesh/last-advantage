// One airframe and one ammunition ledger per round. Player and AI use the same world-space flight model.
Game.aircraft = (() => {
  const V = BABYLON.Vector3,
    MB = BABYLON.MeshBuilder,
    clamp = BABYLON.Scalar.Clamp;
  const air = { position: new V(), flying: false, running: false, speed: 0 };
  const p = air.position,
    shots = [],
    keys = {},
    mats = {};
  let motion,
    scene,
    root,
    gear,
    rotor,
    tail,
    model,
    heading,
    altitude,
    pilot,
    elapsed,
    trigger,
    gunCD,
    missileCD,
    lockTime,
    target,
    hud,
    button;
  const jet = () => air.type === "jet";
  const forward = (yaw) => new V(Math.sin(yaw), 0, Math.cos(yaw));
  const floor = () => Game.world.heightAt(p.x, p.z);
  function build() {
    ({root,rotor,tail,gear}=makeAirframe(scene,model,mats));
    root.position=p;
    root.rotation.y=heading;
    for(const m of root.getChildMeshes()){
      m.computeWorldMatrix(true);
      Game.shadows?.add(m);
    }
  }
  function makeAirframe(scene,model,mats) {
    const root = new BABYLON.TransformNode("airframe", scene);
    const rotor = new BABYLON.TransformNode("rotor", scene);
    rotor.parent = root;
    const tail = new BABYLON.TransformNode("tail hub", scene);
    tail.parent = root;
    const gear=new BABYLON.TransformNode("landing gear",scene);
    gear.parent=root;
    function part(m, color, x, y, z, rx = 0, parent = root) {
      m.parent = parent;
      m.position.set(x, y, z);
      m.rotation.x = rx;
      m.material = mats[color];
      m.metadata = {
        air: true,
        onHit: (n) => {
          if (Game.teams.role === "A") damage(n * 0.17);
        },
      };
      m.isPickable = parent === root;
    }
    const box = (c, width, height, depth, x, y, z, rx, parent) =>
      part(MB.CreateBox("hull", { width, height, depth }, scene), c, x, y, z, rx, parent);
    // Loft an airfoil or fin between its four corners.
    function panel(color, points, thickness, parent=root) {
      const mesh = new BABYLON.Mesh("panel", scene),
        data = new BABYLON.VertexData();
      const positions = [],
        indices = [],
        normals = [];
      for (const f of [-0.5, 0.5])
        for (const q of points) positions.push(...q.map((v, i) => v + f * thickness[i]));
      for (const face of [
        [0, 1, 2, 3],
        [7, 6, 5, 4],
        [0, 4, 5, 1],
        [1, 5, 6, 2],
        [2, 6, 7, 3],
        [3, 7, 4, 0],
      ]) {
        const [a, b, c, d] = face;
        indices.push(a, b, c, a, c, d);
      }
      BABYLON.VertexData.ComputeNormals(positions, indices, normals);
      Object.assign(data, { positions, indices, normals });
      // Stable panel UVs on both horizontal wings and vertical fins.
      const uv=[];
      for(let i=0;i<positions.length;i+=3)uv.push((positions[i]+positions[i+1])*.48,positions[i+2]*.48);
      data.uvs=uv;
      data.applyToMesh(mesh);
      mesh.convertToFlatShadedMesh();
      part(mesh, color, 0, 0, 0,0,parent);
    }
    // Fuselage sections run from tail to nose. The seam on the underside
    // lets panel lines wrap around the body without stretching across it.
    function loft(color, sections, power=1, sides=24) {
      const data=new BABYLON.VertexData(), mesh=new BABYLON.Mesh("skin",scene);
      const positions=[],indices=[],normals=[],uvs=[];
      const shape=t=>Math.sign(t)*Math.pow(Math.abs(t),power);
      sections.forEach(([z,y,w,h,x=0],i)=>{
        for(let j=0;j<=sides;j++){
          const a=j*2*Math.PI/sides;
          positions.push(x+w*shape(Math.sin(a)), y-h*shape(Math.cos(a)), z);
          uvs.push(j/sides*2,z*.33);
          if(i && j){
            const k=i*(sides+1)+j, l=k-sides-1;
            indices.push(l-1,k-1,k,l-1,k,l);
          }
        }
      });
      BABYLON.VertexData.ComputeNormals(positions,indices,normals);
      Object.assign(data,{positions,indices,normals,uvs});
      data.applyToMesh(mesh);part(mesh,color,0,0,0);
    }
    function strut(color,a,b,radius,parent=root){
      const start=V.FromArray(a),end=V.FromArray(b);
      const axis=end.subtract(start), mid=V.Center(start,end);
      const m=MB.CreateCylinder("strut",{height:axis.length(),diameter:radius*2,tessellation:10},scene);
      part(m,color,mid.x,mid.y,mid.z,0,parent);
      m.rotationQuaternion=BABYLON.Quaternion.FromUnitVectorsToRef(V.Up(),axis.normalize(),new BABYLON.Quaternion());
    }
    function wheel(x,z,r){
      const y=-1.5+r;
      strut("grey",[x*.73,-.18,z-.16],[x,y,z],.066,gear);
      strut("dark",[x*.73,-.35,z+.43],[x,y+.12,z],.038,gear);
      strut("dark",[x-.11,y,z],[x+.11,y,z],r,gear);
      strut("steel",[x-.12,y,z],[x+.12,y,z],r*.6,gear);
      strut("dark",[x-.13,y,z],[x+.13,y,z],r*.31,gear);
    }
    model.build({
      loft, strut, wheel, rotor, tail,
      box,
      panel,
      tailBlade: (...args) => box(...args, 0, tail),
      blade: (...args) => box(...args, 0, rotor),
      body: (c, diameterX, diameterY, diameterZ, ...a) =>
        part(MB.CreateSphere("canopy", { diameterX, diameterY, diameterZ, segments: 12 }, scene), c, ...a),
      tube: (c, diameterTop, diameterBottom, height, ...a) =>
        part(
          MB.CreateCylinder("air", { diameterTop, diameterBottom, height, tessellation: 12 }, scene),
          c,
          ...a,
        ),
    });
    // Merge separately for each articulation so moving parts keep their pivots.
    for(const parent of [root,gear,rotor,tail]){
      const batches=new Map();
      for(const m of parent.getChildMeshes(true)){
        if(!batches.has(m.material))batches.set(m.material,[]);
        batches.get(m.material).push(m);
      }
      for(const [material,group] of batches){
        if(group.length<2)continue;
        const md=group[0].metadata;
        const merged=BABYLON.Mesh.MergeMeshes(group,true,true);
        merged.parent=parent;merged.material=material;
        merged.name="airframe_"+material.name;
        merged.metadata=md;merged.isPickable=parent===root;
      }
    }
    tail.position.set(.29,1.37,-6.78);
    return {root,rotor,tail,gear};
  }
  function retractGear(height){
    if(!jet())return;
    const t=clamp((height-2)/12,0,1);
    gear.position.y=t*t*(3-2*t)*1.32;
    gear.setEnabled(t<.99);
  }
  function reset(kind = Math.random() < 0.5 ? "jet" : "helicopter") {
    if (air.flying) leave();
    if (pilot) {
      pilot.pilot = false;
      pilot.root.setEnabled(true);
      pilot = null;
    }
    root?.dispose();
    for (const s of shots) s.mesh.dispose();
    shots.length = 0;
    model = Game[kind];
    Object.assign(air, {
      type: kind,
      crew: null,
      hp: 150,
      speed: 0,
      running: false,
      rounds: model.rounds,
      missiles: kind === "jet" ? model.missiles : Game.config.helicopterMissiles,
    });
    const base = Game.world.summit;
    p.set(base.x, base.y + 1.7, base.z);
    heading = Math.atan2(-base.x,-base.z);
    motion = Game.flight.start(heading);
    altitude = elapsed = gunCD = missileCD = lockTime = 0;
    target = null;
    trigger = false;
    build();
  }
  function finishes(s) {
    const mats={};
    for (const [name, color] of Object.entries({
      steel: "#606564",
      rubber: "#121717",
      sand: "#988767",
      olive: "#515c42",
      dark: "#242832",
      grey: "#77848b",
      glass: "#26495c",
      paint: "#dbcfa7",
      red: "#ca4332",
      heat: "#342822",
      rocket: "#cdb887",
    })) {
      const mat = (mats[name] = new BABYLON.StandardMaterial(name, s));
      mat.backFaceCulling = false;
      mat.twoSidedLighting = true;
      mat.diffuseColor = BABYLON.Color3.FromHexString(color);
      mat.specularColor.setAll(name === "glass" ? 0.8 : 0.15);
      if (name === "rocket") mat.emissiveColor.set(0.9, 0.3, 0.04);
    }
    const panels=new BABYLON.DynamicTexture("aircraft panels",512,s,true);
    const ctx=panels.getContext(), rand=Game.utils.rng(718);
    ctx.fillStyle="#eaeaea";ctx.fillRect(0,0,512,512);
    for(let i=0;i<8500;i++){
      ctx.fillStyle=rand()<.5?"#2526211a":"#ffffff60";
      ctx.fillRect(rand()*512,rand()*512,rand()*5,2);
    }
    for(let i=0;i<4;i++){
      ctx.save();ctx.translate(256,256);ctx.rotate(i*Math.PI/2);ctx.translate(-256,-256);
      for(const h of [0,128]){
        ctx.fillStyle="#393a3d88";ctx.fillRect(0,h,512,1);
        ctx.fillStyle="#ffffff";ctx.fillRect(0,h+1,512,1);
        ctx.fillStyle="#44464677";
        for(let j=6;j<512;j+=14)ctx.fillRect(j,h+4,2,2);
      }
      ctx.restore();
    }
    panels.update();panels.anisotropicFilteringLevel=4;
    mats.olive.diffuseTexture=mats.grey.diffuseTexture=panels;
    mats.olive.diffuseColor.set(.39,.43,.31);
    mats.grey.diffuseColor.set(.35,.405,.45);
    mats.grey.specularColor.setAll(.075);
    const reflection=Game.surfaces.texture(s,"sky.jpg");
    reflection.coordinatesMode=BABYLON.Texture.SPHERICAL_MODE;
    reflection.level=.23;
    mats.glass.reflectionTexture=reflection;
    mats.glass.specularPower=88;
    return mats;
  }
  function init(s) {
    scene=s;
    Object.assign(mats,finishes(s));
    hud = document.createElement("div");
    hud.style.cssText =
      "position:fixed;top:15%;left:50%;transform:translateX(-50%);color:#e7fffa;background:linear-gradient(90deg,transparent,#08171ee0 12%,#08171ee0 88%,transparent);padding:6px 26px;border-bottom:1px solid #96e2ce77;text-align:center;font:700 clamp(9px,2vh,14px)/1.6 Tektur,sans-serif;pointer-events:none;white-space:pre;z-index:8";
    button = document.createElement("button");
    button.textContent = "MISSILE";
    button.style.cssText =
      "position:fixed;right:clamp(110px,18vw,165px);top:clamp(76px,23vh,140px);min-height:44px;padding:10px 15px;background:#2f221bdd;color:#ffcf89;border:1px solid #ffc57e;border-radius:6px;font:700 11px Tektur,sans-serif;z-index:25";
    button.onclick = () => (trigger = true);
    hud.hidden = button.hidden = true;
    document.body.append(hud, button);
    window.addEventListener("keydown", (e) => {
      keys[e.code] = true;
      if (e.code === "KeyR" && !e.repeat && Game.player.active) trigger = true;
    });
    window.addEventListener("keyup", (e) => (keys[e.code] = false));
    window.addEventListener("blur", () => {
      for (const k in keys) keys[k] = false;
    });
    reset();
  }
  function available(cam) {
    return air.hp > 0 && !air.running && Game.teams.role === "B" && V.Distance(cam.position, p) < 12;
  }
  function interact(cam) {
    if (air.flying) {
      if (!motion.grounded || Math.abs(air.speed) > 9) Game.ui.toast("Slow down and descend before leaving");
      else leave();
      return true;
    }
    if (!available(cam) || Game.objects.carrying || Game.bike.riding) return false;
    motion = Game.flight.start(heading);
    air.running = air.flying = true;
    Game.ui.flightMode(true);
    Game.player.face(0);
    Game.ui.toast(
      Game.ui.touch
        ? "Tap CLIMB or DOWN · Tap again to level off"
        : "Space climb · Ctrl descend · R missile · E exit on ground",
      5,
    );
    Game.fparms.detach();
    cam.cameraDirection.setAll(0);
    cam.checkCollisions = false;
    return true;
  }
  function leave() {
    const cam = scene.activeCamera;
    air.running = air.flying = false;
    air.speed = 0;
    for (const m of root.getChildMeshes()) m.visibility = 1;
    cam.checkCollisions = true;
    const q = p.add(forward(heading + Math.PI / 2).scale(6));
    cam.position.set(q.x, Game.world.heightAt(q.x, q.z) + 1.7, q.z);
    Game.fparms.attach(cam);
    Game.ui.flightMode(false);
    Game.player.face(heading);
  }
  function damage(n) {
    if (air.hp <= 0 || n <= 0) return;
    air.hp = Math.max(0, air.hp - n);
    if (air.hp) return;
    root.setEnabled(false);
    air.running = false;
    if (air.flying) {
      leave();
      Game.player.damage(200);
    }
    if (pilot) {
      pilot.pilot = false;
      pilot.root.setEnabled(true);
      Game.bots.hit(pilot, 200, p, p);
      pilot = null;
    }
    Game.ui.toast("Aircraft destroyed", 3);
  }
  function fly(dt, throttle, turn, lift) {
    const previous = p.clone();
    Game.flight.step(
      motion,
      p,
      model,
      jet(),
      dt,
      throttle,
      turn,
      lift,
      Game.world.heightAt,
      Game.config.map.half - 20,
    );
    // Sweep the fuselage center through nearby intact triangles. The same
    // query works after a wall is breached, without a separate collision map.
    const path = p.subtract(previous),
      distance = path.length();
    if (distance > 0.001 && motion.height < 40) {
      for (const b of Game.buildings.list) {
        if (
          Math.abs(b.spec.x - p.x) > b.spec.w + b.spec.d + 6 ||
          Math.abs(b.spec.z - p.z) > b.spec.w + b.spec.d + 6
        )
          continue;
        const ray = new BABYLON.Ray(previous, path.scale(1 / distance), distance);
        const impact = scene.pickWithRay(ray, (m) => m.isEnabled() && b.meshes.includes(m));
        if (!impact?.hit) continue;
        p.copyFrom(previous);
        motion.damage += Math.min(200, Math.max(0, distance / dt - 3) * 4);
        motion.vx = motion.vz = motion.vy = motion.speed = 0;
        motion.height = Math.max(0, p.y - floor() - 1.7);
        motion.grounded = motion.height === 0;
        break;
      }
    }
    heading = motion.yaw;
    altitude = motion.height;
    air.speed = motion.speed;
    root.rotation.set(-motion.pitch, heading, motion.roll);
    retractGear(motion.height);
    rotor.rotation.y += dt * 30 * motion.rpm;
    tail.rotation.x += dt * 51 * motion.rpm;
    if (motion.damage > 0) {
      damage(motion.damage);
      if (!air.hp) {
        Game.destruction.blast(p.clone(), "B");
        return;
      }
      Game.ui.toast("Impact · airframe damaged", 2);
    }
    if (pilot) {
      pilot.x = p.x;
      pilot.y = p.y;
      pilot.z = p.z;
    }
  }
  function control(dt, cam, yaw, pitch) {
    const u = Game.ui.input,
      down = (k) => Number(!!keys[k]);
    fly(
      dt,
      clamp(down("KeyW") - down("KeyS") + u.moveY, -1, 1),
      clamp(down("KeyD") - down("KeyA") + u.moveX, -1, 1),
      Number(keys.Space || u.sprint || false) - Number(keys.ControlLeft || keys.KeyC || u.aim || false),
    );
    if (!air.flying) return;
    cam.position.copyFrom(p.add(forward(heading).scale(jet() ? -21 : -16)));
    cam.position.y = Math.max(cam.position.y + (jet() ? 9.4 : 8), Game.world.heightAt(cam.position.x, cam.position.z) + 1);
    cam.rotation.set(pitch, heading + yaw, 0);
    cam.fov = 1.05;
    cam.computeWorldMatrix(true);
    // Keep the crosshair clear when the camera looks through the aircraft.
    const through = V.Dot(cam.getForwardRay().direction, p.subtract(cam.position).normalize()) > 0.987;
    for (const m of root.getChildMeshes()) m.visibility = through ? 0.23 : 1;
  }
  const solid = (m) =>
    m.isEnabled() &&
    m.isVisible &&
    !m.metadata?.air &&
    (m.checkCollisions || m.metadata?.walkable || m.name === "terrain" || m.name === "airstrip");
  function ray(origin, dir, length, team) {
    return scene.pickWithRay(
      new BABYLON.Ray(origin, dir, length),
      (m) =>
        solid(m) ||
        (m.isEnabled() && m.isPickable && (team === "A" ? m.metadata?.air : m.metadata?.soldier?.team === "A")),
    );
  }
  function fire(origin, dir, team, lock) {
    const mesh = MB.CreateCylinder("missile", { diameter: 0.21, height: 1.5, tessellation: 8 }, scene);
    mesh.material = mats.rocket;
    mesh.isPickable = false;
    mesh.position.copyFrom(origin);
    shots.push({ mesh, dir, team, lock, life: 6 });
    if (team === "A" && air.flying) {
      Game.audio.sound("lock");
      Game.ui.toast("Incoming missile", 2);
    }
    Game.audio.sound("shot", origin);
  }
  function stepShots(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i],
        q = s.mesh.position;
      if (s.lock && !s.lock.dead && s.lock.hp > 0) {
        const dest = s.lock === air ? p : new V(s.lock.x, s.lock.y + 1, s.lock.z);
        s.dir = V.Lerp(s.dir, dest.subtract(q).normalize(), Math.min(1, dt * 6)).normalize();
      }
      const len = dt * 185,
        hit = ray(q, s.dir, len, s.team);
      s.mesh.rotation.set(Math.acos(clamp(s.dir.y, -1, 1)), Math.atan2(s.dir.x, s.dir.z), 0);
      // Swept proximity fuse prevents a fast missile skipping over the fuselage.
      const closest = q.add(s.dir.scale(clamp(V.Dot(p.subtract(q), s.dir), 0, hit?.hit ? hit.distance : len)));
      const direct =
        s.team === "A" && air.hp > 0 && (hit?.pickedMesh?.metadata?.air || V.Distance(closest, p) < 1.8);
      q.addInPlace(s.dir.scale(len));
      const playerHit =
        s.team === "B" && Game.teams.role === "A" && V.Distance(q, scene.activeCamera.position) < 3;
      if (direct || hit?.hit || playerHit || q.y <= Game.world.heightAt(q.x, q.z)) {
        if (direct) damage(air.hp);
        Game.destruction.blast(direct ? closest : hit?.pickedPoint || q, s.team);
      } else if ((s.life -= dt) > 0) continue;
      s.mesh.dispose();
      shots.splice(i, 1);
    }
  }
  function acquire(cam, ground) {
    const origin = cam.position,
      dir = cam.getForwardRay().direction;
    let best = null,
      score = ground ? 0.975 : 0.987;
    for (const b of ground ? [air] : Game.bots.list) {
      if (b.dead || b.hp <= 0 || (!ground && b.team !== "A")) continue;
      const dest = b === air ? p : new V(b.x, b.y + 1, b.z);
      const delta = dest.subtract(origin),
        length = delta.length();
      if (length > 550) continue;
      const dot = V.Dot(dir, delta.normalize());
      if (dot <= score || scene.pickWithRay(new BABYLON.Ray(origin, delta, length), solid, true)?.hit) continue;
      best = b;
      score = dot;
    }
    return best;
  }
  function auto(dt) {
    if(Game.teams.role!=="A" || !air.hp || !air.missiles || air.running)air.crew=null;
    else if(!air.crew || air.crew.dead || !Game.bots.list.includes(air.crew))
      air.crew=Game.bots.list.find(b=>b.team==="B"&&!b.dead&&!b.remote&&!b.bike&&!b.bikeTarget);
    if (air.missiles && !pilot && !air.running && Game.teams.role === "A" && elapsed > 12 && air.hp > 0) {
      pilot = air.crew && Math.hypot(air.crew.x-p.x,air.crew.z-p.z)<10 ? air.crew : null;
      if (pilot) {
        pilot.pilot = true;
        pilot.root.setEnabled(false);
        if (pilot.bikeTarget) pilot.bikeTarget.botRider = null;
        pilot.bikeTarget = null;
        air.running = true;
      }
    }
    if (!pilot) return;
    const enemies = Game.bots.list.filter((b) => b.team === "A" && !b.dead);
    if (!Game.player.dead) enemies.push(scene.activeCamera.position);
    const dist = (b) => Math.hypot(b.x - p.x, b.z - p.z);
    const victim = enemies.sort((a, b) => dist(a) - dist(b))[0];
    if (!victim) return;
    const goal = victim;
    const delta = Math.atan2(goal.x - p.x, goal.z - p.z) - heading;
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    fly(
      dt,
      air.missiles ? (altitude<7 ? 0 : jet() ? .8 : dist(goal)>95 ? .88 : 0) : jet() ? -.6 : 0,
      air.missiles ? clamp(angle * 2, -1, 1) : 0,
      air.missiles ? clamp((90 - altitude) * 0.08, -0.45, 1) : -0.27,
    );
    if (!pilot) return;
    if (air.rounds && gunCD <= 0 && dist(victim) < 160 && Math.abs(angle) < 0.45 && altitude > 30) {
      const aim = new V(victim.x, victim.y + (victim.id === undefined ? 0 : 1), victim.z).subtract(p);
      const length = aim.length();
      if (!scene.pickWithRay(new BABYLON.Ray(p, aim.normalize(), length), solid, true)?.hit) {
        air.rounds--;
        Game.audio.sound("shot", p);
        if (Math.random() < 0.22) {
          if (victim.id === undefined) Game.player.damage(9);
          else Game.bots.hit(victim, 9, p, p);
        }
      }
      gunCD = 0.25;
    }
    if (air.missiles && missileCD <= 0 && dist(victim) < 260 && Math.abs(angle) < 0.65 && altitude > 40) {
      const dest = new V(victim.x, victim.y, victim.z);
      fire(p, dest.subtract(p).normalize(), "B", null);
      air.missiles--;
      missileCD = 10;
      Game.audio.sound("lock");
    }
    if (!air.missiles) {
      // Return the pilot to the battle after the last attack pass.
      if (motion.grounded && air.speed < 8) {
        pilot.pilot = false;
        pilot.root.setEnabled(true);
        pilot.y = floor();
        pilot = null;
        air.running = false;
        air.speed = 0;
        p.y = floor() + 1.7;
      }
    }
  }
  function update(dt) {
    dt = Math.min(0.06, dt);
    hud.hidden = button.hidden = true;
    mats.heat.emissiveColor.setAll(0);
    if(air.running)mats.heat.emissiveColor.set(.88,.28,.04);
    if (!Game.player.active) return;
    if (Game.network.guest) {
      if (air.running) {
        rotor.rotation.y += dt * 30;
        tail.rotation.x += dt * 51;
      }
    } else {
      elapsed += dt;
      gunCD -= dt;
      missileCD -= dt;
      auto(dt);
      stepShots(dt);
    }
    const cam = scene.activeCamera,
      ground = !air.flying;
    const ready = Game.resources.heavy && !Game.objects.carrying && !Game.network.holding && !Game.bike.riding;
    if (Game.player.dead || (ground && !ready)) {
      if (!Game.network.guest && available(cam)) Game.ui.prompt("E / USE · Pilot " + air.type);
      trigger = false;
      target = null;
      lockTime = 0;
      return;
    }
    const next = acquire(cam, ground);
    if (next !== target) {
      target = next;
      lockTime = 0;
    }
    if (target && lockTime < 0.65 && (lockTime += dt) >= 0.65) Game.audio.sound("lock");
    const locked = target && lockTime >= 0.65;
    if (trigger && Game.network.guest) {
      Game.network.launch(!!locked);
      trigger = false;
    }
    if (trigger || (!ground && Game.player.wantsFire() && gunCD <= 0 && air.rounds)) {
      const aim = cam.getForwardRay(750);
      const hit = ray(cam.position, aim.direction, 750, ground ? "A" : "B");
      const origin = ground ? cam.position : p;
      const dest = hit?.pickedPoint || cam.position.add(aim.direction.scale(750));
      const dir = dest.subtract(origin).normalize();
      if (trigger && missileCD <= 0 && (ground || air.missiles > 0)) {
        if (ground) Game.resources.spend();
        else air.missiles--;
        fire(origin, dir, ground ? "A" : "B", locked ? target : null);
        missileCD = 1.2;
      }
      trigger = false;
      if (!ground && Game.player.wantsFire() && gunCD <= 0 && air.rounds) {
        gunCD = 0.095;
        air.rounds--;
        const impact = ray(p, dir, 750, "B");
        const b = impact?.pickedMesh?.metadata?.soldier;
        if (b) Game.bots.hit(b, 35, impact.pickedPoint, p);
        Game.audio.sound("shot", p);
      }
    }
    hud.hidden = false;
    button.hidden = !Game.ui.touch;
    hud.textContent =
      (ground
        ? "LAUNCHER · 1"
        : air.type.toUpperCase() +
          "  " +
          Math.ceil(air.hp) +
          " HP  " +
          Math.round(altitude) +
          " m  " +
          Math.round(air.speed) +
          " m/s " +
          (jet() && air.speed<40 ? " VTOL " : motion.stall ? " STALL " : "") +
          " GUN " +
          air.rounds +
          "  MSL " +
          air.missiles) +
      "\n" +
      (locked ? "LOCKED" : target ? "TRACKING" : "FREE AIM") +
      " · " +
      (Game.ui.touch ? "MISSILE" : "R to launch");
  }
  function snapshot() {
    return [
      air.type,
      ...p.asArray(),
      ...root.rotation.asArray(),
      air.hp,
      air.running,
      air.speed,
      shots.map((s) => [...s.mesh.position.asArray(), ...s.dir.asArray()]),
    ];
  }
  function sync([kind, x, y, z, rx, ry, rz, hp, running, speed, projectiles]) {
    if (air.type !== kind) reset(kind);
    p.set(x, y, z);
    retractGear(p.y-floor()-1.7);
    root.rotation.set(rx, ry, rz);
    Object.assign(air, { hp, running, speed });
    root.setEnabled(hp > 0);
    while (shots.length > projectiles.length) shots.pop().mesh.dispose();
    projectiles.forEach(([x, y, z, dx, dy, dz], i) => {
      if (!shots[i]) fire(new V(x, y, z), new V(dx, dy, dz), "B", null);
      const m = shots[i].mesh;
      m.position.set(x, y, z);
      m.rotation.set(Math.acos(clamp(dy, -1, 1)), Math.atan2(dx, dz), 0);
    });
  }
  return Object.assign(air, { finishes, makeAirframe, snapshot, sync, init, reset, update, interact, control, damage, fire, leave });
})();
