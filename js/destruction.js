// Keep the original index buffers for round resets. One draw call per material survives a breach.
Game.destruction = (() => {
  const V = BABYLON.Vector3,
    changes = new Map(),
    debris = [],
    history = [];
  let scene, dust, fire;
  function init(s) {
    scene = s;
    dust = new BABYLON.StandardMaterial("rubble", s);
    dust.diffuseColor.set(0.42, 0.33, 0.24);
    fire = new BABYLON.StandardMaterial("flash", s);
    fire.emissiveColor.set(1, 0.52, 0.14);
    fire.disableLighting = true;
  }
  // Find load paths upward from foundations. A slab can bridge two adjacent
  // panels, but loose furniture never supports walls. Compare with the intact
  // graph so pre-existing ruins aren't triggered by an unrelated explosion.
  function supported(parts) {
    const depth = new Map(),
      queue = [];
    for (const a of parts) {
      if (!a.gone && a.y - a.h / 2 <= 0.15) {
        depth.set(a, 0);
        queue.push(a);
      }
    }
    for (let i = 0; i < queue.length; i++) {
      const a = queue[i];
      if (!a.structural) continue;
      for (const b of parts) {
        if (a === b || b.gone || depth.get(b) === 0) continue;
        const gapX = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
        const gapZ = Math.abs(a.z - b.z) - (a.d + b.d) / 2;
        const gapY = b.y - a.y - (a.h + b.h) / 2;
        if (gapX > 0.09 || gapZ > 0.09 || gapY > 0.14 || gapY < -a.h - b.h - 0.1) continue;
        const above = b.y > a.y + 0.08 && gapY > -0.46;
        const span = above ? 0 : depth.get(a) + 1;
        if (b.structural && !above && (b.y < a.y - 0.14 || span > 2)) continue;
        if (span >= (depth.get(b) ?? Infinity)) continue;
        depth.set(b, span);
        queue.push(b);
      }
    }
    return depth;
  }
  function rebuild(mesh) {
    if (!changes.has(mesh)) changes.set(mesh, mesh.getIndices().slice());
    const original = changes.get(mesh),
      keep = [];
    let cursor = 0;
    for (const part of mesh.sections) {
      if (!part.gone) continue;
      for (; cursor < part.start; cursor++) keep.push(original[cursor]);
      cursor = part.end;
    }
    for (; cursor < original.length; cursor++) keep.push(original[cursor]);
    if (keep.length) mesh.setIndices(keep);
    else mesh.setEnabled(false);
  }
  function collapseBlock(b, a) {
    if (debris.length >= (Game.device.tier === "high" ? 85 : 30)) return;
    const yaw = b.spec.yaw || 0,
      cs = Math.cos(yaw),
      sn = Math.sin(yaw);
    const m = BABYLON.MeshBuilder.CreateBox("fallingSection", { width: a.w, height: a.h, depth: a.d }, scene);
    m.material = dust;
    m.isPickable = false;
    m.position.set(b.spec.x + cs * a.x + sn * a.z, b.baseY + a.y, b.spec.z - sn * a.x + cs * a.z);
    m.rotation.y = yaw;
    debris.push({
      mesh: m,
      t: 0,
      v: new V(Math.random() - 0.5, 0, Math.random() - 0.5),
      block: true,
      floor: b.baseY + Math.min(0.38, a.h / 2),
      spin: Math.random() - 0.5,
    });
  }
  function breach(point) {
    for (const b of Game.buildings.list) {
      const dx = point.x - b.spec.x,
        dz = point.z - b.spec.z;
      if (Math.hypot(dx, dz) > Math.hypot(b.spec.w, b.spec.d) + 10) continue;
      const yaw = b.spec.yaw || 0,
        cs = Math.cos(yaw),
        sn = Math.sin(yaw);
      const x = cs * dx - sn * dz,
        z = sn * dx + cs * dz,
        y = point.y - b.baseY;
      const parts = b.meshes.flatMap((m) => m.sections || []);
      const dirty = new Set();
      for (const a of parts) {
        if (a.gone || (a.slab && a.y < 0.1)) continue;
        const distance = Math.hypot(
          Math.max(0, Math.abs(x - a.x) - a.w / 2),
          Math.max(0, Math.abs(y - a.y) - a.h / 2),
          Math.max(0, Math.abs(z - a.z) - a.d / 2),
        );
        if (distance >= 6) continue;
        const strength = a.slab ? 0.68 : !a.structural ? 0.19 : b.spec.style === "concrete" ? 0.58 : 0.35;
        a.damage = (a.damage || 0) + (1 - distance / 6) ** 1.35;
        changes.set(a.mesh, changes.get(a.mesh) || a.mesh.getIndices().slice());
        if (a.damage >= strength) dirty.add(a);
      }
      if (!dirty.size) continue;
      b.intact ||= supported(parts);
      for (const a of dirty) a.gone = true;
      const stable = supported(parts);
      for (const a of parts) {
        if (a.gone || !b.intact.has(a) || stable.has(a)) continue;
        a.gone = true;
        dirty.add(a);
        if (a.structural) collapseBlock(b, a);
      }
      for (const mesh of new Set([...dirty].map((a) => a.mesh))) rebuild(mesh);
    }
  }
  function blast(p, team, visualOnly = false) {
    history.push([p.x, p.y, p.z, team]);
    breach(p);
    Game.audio.sound("blast", p);
    if (!visualOnly) {
      const damage = (q) => Math.max(0, 180 - 15 * V.Distance(p, q));
      for (const b of Game.bots.list) {
        if (b.dead || b.team === team || b.pilot) continue;
        const amount = damage(new V(b.x, b.y + 1, b.z));
        if (amount) Game.bots.hit(b, amount, p, p);
      }
      if (Game.teams.role !== team && !Game.aircraft.flying) {
        const amount = damage(scene.activeCamera.position);
        if (amount) Game.player.damage(amount);
      }
      if (team === "A") Game.aircraft.damage(damage(Game.aircraft.position));
      for (const { box } of Game.objects.crates)
        if (box.checkCollisions && damage(box.position) > 40) box.setEnabled(false);
    }
    const count = Game.device.tier === "low" ? 9 : 22;
    for (let i = 0; i < count; i++) {
      const mesh = i
        ? BABYLON.MeshBuilder.CreateBox("fragment", { size: 0.08 + Math.random() * 0.32 }, scene)
        : BABYLON.MeshBuilder.CreateSphere("detonation", { diameter: 1, segments: 6 }, scene);
      mesh.position.copyFrom(p);
      mesh.material = i ? dust : fire;
      mesh.isPickable = false;
      debris.push({
        mesh,
        v: new V(Math.random() * 18 - 9, Math.random() * 13, Math.random() * 18 - 9),
        t: 0,
        flash: !i,
      });
    }
  }
  function update(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i],
        m = d.mesh;
      d.t += dt;
      if (d.t > (d.flash ? 0.32 : d.block ? 5 : 2.4)) {
        m.dispose();
        debris.splice(i, 1);
        continue;
      }
      if (d.flash) {
        m.scaling.setAll(2 + 22 * d.t);
        m.visibility = 1 - d.t / 0.32;
        continue;
      }
      if (d.settled) {
        if (d.t > (d.block ? 4.5 : 1.9)) m.visibility = Math.max(0, m.visibility - 2 * dt);
        continue;
      }
      d.v.y -= 9.81 * dt;
      m.position.addInPlace(d.v.scale(dt));
      m.rotation.x += dt * (d.spin ?? 6);
      m.rotation.y += dt * (d.spin ?? 4);
      const ground = d.floor ?? Game.world.heightAt(m.position.x, m.position.z) + 0.08;
      if (m.position.y <= ground && d.v.y < 0) {
        m.position.y = ground;
        d.v.scaleInPlace(0.28);
        d.v.y *= -1;
        if (d.v.y < 0.8 || d.block) d.settled = true;
      }
    }
  }
  function reset() {
    for (const [m, indices] of changes) {
      m.setIndices(indices);
      m.setEnabled(true);
      for (const part of m.sections) {
        part.gone = false;
        part.damage = 0;
      }
    }
    changes.clear();
    history.length = 0;
    for (const d of debris) d.mesh.dispose();
    debris.length = 0;
  }
  return { init, blast, reset, update, history };
})();
