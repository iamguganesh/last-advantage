/* zone-teamA.js — TEAM A CAMP (first pass, placeholder shapes).
   A ruined desert camp inside the canyon, around Game.world.teamASpawn:
   4 ruined buildings (made by buildings.js), 5 tents, crates (movable later), barrels, rocks,
   and 5 hidden gun spots (Game.zoneTeamA.gunSpots, used later by weapons.js).
   Tweak the lists inside init() to move/add things. Everything is simple boxes for now; real models come later. */
Game.zoneTeamA = (function () {
  const gunSpots = [];

  function init(scene) {
    const W = Game.world, rand = Game.utils.rng(Game.config.seed + 7);
    const cx = W.teamASpawn.x, cz = W.teamASpawn.z;
    const gy = (x, z) => W.heightAt(x, z);

    const mat = (name, r, g, b) => {
      const m = new BABYLON.StandardMaterial(name, scene);
      m.diffuseColor = new BABYLON.Color3(r, g, b); m.specularColor = new BABYLON.Color3(0, 0, 0); return m;
    };
    const wallMat = mat("campWall", 0.72, 0.62, 0.48), tentMat = mat("campTent", 0.45, 0.48, 0.32);
    const crateMat = mat("campCrate", 0.45, 0.36, 0.22), barrelMat = mat("campBarrel", 0.38, 0.24, 0.18);
    const rockMat = mat("campRock", 0.55, 0.36, 0.25);

    function tent(x, z) {
      const m = BABYLON.MeshBuilder.CreateCylinder("campTent",
        { diameterTop: 0, diameterBottom: 4.2, height: 2.4, tessellation: 4 }, scene);
      m.position.set(x, gy(x, z) + 1.2, z); m.rotation.y = Math.PI / 4; m.material = tentMat;
    }
    function crate(x, z) {
      const s = 0.8 + rand() * 0.4;
      const m = BABYLON.MeshBuilder.CreateBox("crate", { size: s }, scene);
      m.position.set(x, gy(x, z) + s / 2, z); m.rotation.y = rand() * 3; m.material = crateMat;
      m.metadata = { movable: true };
      if (rand() < 0.3) {   // sometimes stack a second one
        const m2 = BABYLON.MeshBuilder.CreateBox("crate", { size: s * 0.8 }, scene);
        m2.position.set(x, gy(x, z) + s + s * 0.4, z); m2.rotation.y = rand() * 3; m2.material = crateMat;
        m2.metadata = { movable: true };
      }
    }
    function barrel(x, z) {
      const m = BABYLON.MeshBuilder.CreateCylinder("barrel", { diameter: 0.7, height: 1 }, scene);
      m.position.set(x, gy(x, z) + 0.5, z); m.material = barrelMat; m.metadata = { movable: true };
    }
    function rock(x, z) {
      const m = BABYLON.MeshBuilder.CreateSphere("rock", { diameter: 1, segments: 6 }, scene);
      const sx = 4 + rand() * 5, sy = 2 + rand() * 2, sz = 3 + rand() * 4;
      m.scaling.set(sx, sy, sz); m.rotation.y = rand() * 3;
      m.position.set(x, gy(x, z) + sy * 0.25, z); m.material = rockMat; m.checkCollisions = true;
    }

        // ---- army tents: canvas walls and roof, ridge pole, door frame, guy ropes and stakes ----
    const armyMat = new BABYLON.StandardMaterial("armyTentMat", scene);
    armyMat.diffuseColor = new BABYLON.Color3(1, 1, 1); armyMat.specularColor = new BABYLON.Color3(0, 0, 0); armyMat.backFaceCulling = false;
    armyMat.bumpTexture=Game.surfaces.texture(scene,"weave.webp",2);
    armyMat.bumpTexture.level=.32;
    armyMat.diffuseTexture=Game.surfaces.texture(scene,"aerial_sand.webp",.56);
    armyMat.diffuseColor.set(1.42,1.53,1.63);
    function armyTent(X, Z, yaw) {
      const Wd = 3.6 + rand() * 0.6, L = 4.8 + rand() * 1.2, wh = 1.3, rh = 2.5 + rand() * 0.3, hw = Wd / 2, hl = L / 2;
      const Y = gy(X, Z) - 0.05, cs = Math.cos(yaw), sn = Math.sin(yaw);
      const base = rand() < 0.5 ? [0.40, 0.42, 0.28] : [0.55, 0.49, 0.35];
      const roof = [base[0] * 1.12, base[1] * 1.12, base[2] * 1.12];
      const dust = [0.58, 0.49, 0.36], dark = [0.05, 0.05, 0.045], wood = [0.30, 0.22, 0.14], rope = [0.62, 0.55, 0.40];
      const pos = [], nor = [], col = [], idx = [], uv=[];
      const toW = (p) => [X + p[0] * cs + p[2] * sn, Y + p[1], Z - p[0] * sn + p[2] * cs];
      const gp = (lx, lz) => { const w = toW([lx, 0, lz]); return [lx, gy(w[0], w[2]) - Y, lz]; };   // point on the ground
      let panelRand=rand;
      const q = (a, b, c, d, color, ref) => {                                  // one flat panel; its normal always points away from ref
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const r = ref || [0, 1, 0];
        const mx = (a[0] + b[0] + c[0] + d[0]) / 4 - r[0], my = (a[1] + b[1] + c[1] + d[1]) / 4 - r[1], mz = (a[2] + b[2] + c[2] + d[2]) / 4 - r[2];
        if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const k = 0.94 + panelRand() * 0.10, b0 = pos.length / 3;
        for (const p of [a, b, c, d]) {
          uv.push(Math.abs(nx)>.6?p[2]:p[0],Math.abs(ny)>.6?p[2]:p[1]);
          const w = toW(p); pos.push(w[0], w[1], w[2]);
          nor.push(nx * cs + nz * sn, ny, -nx * sn + nz * cs); col.push(color[0] * k, color[1] * k, color[2] * k, 1);
        }
        idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
      };
      const beam = (a, b, t, color) => {                                       // a thin square pole or rope from a to b
        let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const len = Math.hypot(dx, dy, dz);
        if (len < 1e-4) return;
        dx /= len; dy /= len; dz /= len;
        const up = Math.abs(dy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        let sx = dy * up[2] - dz * up[1], sy = dz * up[0] - dx * up[2], sz = dx * up[1] - dy * up[0];
        const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
        const vx = dy * sz - dz * sy, vy = dz * sx - dx * sz, vz = dx * sy - dy * sx, h = t / 2;
        const ring = (e) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((o) => [e[0] + (sx * o[0] + vx * o[1]) * h, e[1] + (sy * o[0] + vy * o[1]) * h, e[2] + (sz * o[0] + vz * o[1]) * h]);
        const ra = ring(a), rb = ring(b), cen = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        for (let i = 0; i < 4; i++) q(ra[i], ra[(i + 1) % 4], rb[(i + 1) % 4], rb[i], color, cen);
      };

      for (const s of [-1, 1]) {
        q([s * hw, 0, -hl], [s * hw, 0.4, -hl], [s * hw, 0.4, hl], [s * hw, 0, hl], dust);          // dusty lower wall
        q([s * hw, 0.4, -hl], [s * hw, wh, -hl], [s * hw, wh, hl], [s * hw, 0.4, hl], base);        // canvas wall
        q([s * hw, wh, -hl], [0, rh, -hl], [0, rh, hl], [s * hw, wh, hl], roof);                    // roof panel
      }
      for (const z of [-hl, hl]) {                                                                   // back and front ends
        q([-hw, 0, z], [-hw, wh, z], [hw, wh, z], [hw, 0, z], base);
        q([-hw, wh, z], [0, rh, z], [hw, wh, z], [hw, wh, z], roof);
      }
      q([-0.55, 0, hl + 0.02], [-0.55, 1.7, hl + 0.02], [0.55, 1.7, hl + 0.02], [0.55, 0, hl + 0.02], dark);   // dark doorway
      for (const s of [-1, 1]) beam([s * 0.6, 0, hl + 0.05], [s * 0.6, 1.75, hl + 0.05], 0.07, wood);          // door frame
      beam([-0.65, 1.75, hl + 0.05], [0.65, 1.75, hl + 0.05], 0.07, wood);
      beam([0, rh + 0.03, -hl - 0.45], [0, rh + 0.03, hl + 0.45], 0.08, wood);                                  // ridge pole
      const stake = (p) => beam(p, [p[0], p[1] + 0.26, p[2]], 0.05, wood);
      for (const s of [-1, 1]) for (const z of [-hl * 0.6, 0, hl * 0.6]) {                                      // side guy ropes
        const g = gp(s * (hw + 1.6), z); beam([s * hw, wh, z], [g[0], g[1] + 0.2, g[2]], 0.025, rope); stake(g);
      }
      for (const s of [-1, 1]) { const g = gp(0, s * (hl + 2.2)); beam([0, rh, s * (hl + 0.45)], [g[0], g[1] + 0.2, g[2]], 0.025, rope); stake(g); }   // ridge ropes

      // Rolled window covers, webbing and two water cans share the tent batch.
      // Keep the layout RNG independent of these purely decorative panels.
      panelRand=Game.utils.rng(546);
      for(const side of [-1,1]){
        const x=side*(hw+.018);
        for(const z of [-hl*.34,hl*.34]){
          q([x,.64,z-.51],[x,1.11,z-.51],[x,1.11,z+.51],[x,.64,z+.51],dark);
          beam([x,1.14,z-.57],[x,1.14,z+.57],.105,dust);
          for(const t of [-.38,0,.38])beam([x,.63,z+t],[x,1.2,z+t],.039,wood);
        }
        for(const z of [-hl*.61,0,hl*.61])
          beam([x,wh,z],[0,rh+.018,z],.044,wood);
        const can=side<0?[.26,.38,.36]:[.69,.55,.31];
        for(const z of [.42,.92]){
          const a=x+side*.21, y=gp(a,z)[1];
          beam([a,y,z],[a,y+.53,z],.36,can);
          beam([a,y+.51,z],[a,y+.55,z],.38,wood);
          beam([a,y+.62,z-.1],[a,y+.62,z+.1],.045,can);
          for(const t of [-.1,.1])beam([a,y+.55,z+t],[a,y+.62,z+t],.04,can);
          for(const t of [-.14,.14])beam([a+side*.19,y+.07,z+t],[a+side*.19,y+.46,z-t],.025,dust);
        }
      }
      const vd = new BABYLON.VertexData(); vd.positions = pos; vd.normals = nor; vd.uvs=uv; vd.colors = col; vd.indices = idx;
      const m = new BABYLON.Mesh("armyTent", scene); vd.applyToMesh(m);
      m.material = armyMat; m.isPickable = false; m.metadata = { castShadow: true }; m.freezeWorldMatrix();
      const c = BABYLON.MeshBuilder.CreateBox("armyTentBody", { width: Wd, height: rh, depth: L }, scene);   // invisible solid body to collide with
      c.position.set(X, Y + rh / 2, Z); c.rotation.y = yaw; c.isVisible = false; c.isPickable = false; c.checkCollisions = true;
    }

    // --- layout: offsets in metres from the spawn centre (east = +x, north = +z) ---
    // buildings (types from buildings.js: 1 house, 4 warehouse, 5 bunker ...); positions are metres from the spawn centre
    const brand = Game.utils.rng(Game.config.seed + 3);
    for (const b of [
      { type: 1, x: -25, z: 20, yaw: 0.15, ruin: 0.3 },
      { type: 1, x: 30, z: 25, yaw: -0.3, ruin: 0.5 },
      { type: 4, x: 0, z: -36, yaw: 0.05, ruin: 0.55 },
      { type: 5, x: -42, z: -20, yaw: 0.7, ruin: 0.6 }
    ]) {
      const spec = Game.buildings.plan(b.type, brand);
      spec.x = cx + b.x; spec.z = cz + b.z; spec.yaw = b.yaw; spec.ruin = b.ruin;
      Game.buildings.make(scene, spec);
    }
        // placeholder tents, crates, barrels and rocks switched off
    // for (const t of [[12, -10], [18, 4], [-14, -8], [-6, 40], [40, -5]]) tent(cx + t[0], cz + t[1]);
    // for (let i = 0; i < 16; i++) { const a = rand() * 6.283, r = 8 + rand() * 38; crate(cx + Math.cos(a) * r, cz + Math.sin(a) * r); }
    // for (let i = 0; i < 8; i++) { const a = rand() * 6.283, r = 8 + rand() * 38; barrel(cx + Math.cos(a) * r, cz + Math.sin(a) * r); }
    // for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + rand(); const r = 55 + rand() * 20; rock(cx + Math.cos(a) * r, cz + Math.sin(a) * r); }
    for (const t of [[24, -12, 0.5], [-14, -8, -0.3], [-6, 40, 1.4], [40, -5, 0.1], [18, 6, -0.6]]) armyTent(cx + t[0], cz + t[1], t[2]);
    // --- 5 gun spots (first one to find a gun keeps it) ---
    for (const g of [[-23, 21], [31, 24], [2, -34], [14, -8], [-44, -24]]) {
      const x = cx + g[0], z = cz + g[1];
      gunSpots.push({ x, y: gy(x, z), z });
    }
    if (Game.config.debugMarkers) {
      const gm = mat("gunMarker", 0, 0, 0); gm.disableLighting = true; gm.emissiveColor = new BABYLON.Color3(0.2, 1, 0.2);
      gunSpots.forEach((p, i) => {
        const m = BABYLON.MeshBuilder.CreateBox("gunSpot" + i, { width: 0.8, height: 0.3, depth: 0.5 }, scene);
        m.position.set(p.x, p.y + 0.3, p.z); m.material = gm; m.isPickable = false;
      });
    }
  }
  return { init, gunSpots };
})();
