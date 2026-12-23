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
  function breach(point, radius) {
    for (const building of Game.buildings.list)
      for (const mesh of building.meshes) {
        if (
          !mesh.sections ||
          !mesh.isEnabled() ||
          !mesh.getBoundingInfo().boundingBox.intersectsSphere({ centerWorld: point, radiusWorld: radius })
        )
          continue;
        let dirty = false;
        for (const part of mesh.sections) {
          if (part.gone || V.DistanceSquared(point, V.Clamp(point, part.lo, part.hi)) > radius * radius)
            continue;
          part.gone = dirty = true;
        }
        if (!dirty) continue;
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
  }
  function blast(p, team, visualOnly = false) {
    history.push([p.x, p.y, p.z, team]);
    breach(p, 5.5);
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
      if (d.t > (d.flash ? 0.32 : 1.7)) {
        m.dispose();
        debris.splice(i, 1);
        continue;
      }
      if (d.flash) {
        m.scaling.setAll(2 + 22 * d.t);
        m.visibility = 1 - d.t / 0.32;
        continue;
      }
      d.v.y -= 18 * dt;
      m.position.addInPlace(d.v.scale(dt));
      m.rotation.x += dt * 6;
      m.rotation.y += dt * 4;
    }
  }
  function reset() {
    for (const [m, indices] of changes) {
      m.setIndices(indices);
      m.setEnabled(true);
      for (const part of m.sections) part.gone = false;
    }
    changes.clear();
    history.length = 0;
    for (const d of debris) d.mesh.dispose();
    debris.length = 0;
  }
  return { init, blast, reset, update, history };
})();
