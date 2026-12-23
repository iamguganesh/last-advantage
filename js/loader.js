/* loader.js — loads 3D models (.glb files) from the models/ folder.
   Each file is loaded ONCE and every copy shares the same geometry and textures (saves a lot of memory).
   Game.loader.load("cactus.glb", 3)           -> Promise of a mesh scaled to 3 m tall, base at y = 0 (or null if it fails)
   Game.loader.place("house.glb", x, z, {height: 6, yaw: 1.2, collide: false})  -> puts a copy on the ground (Promise of the mesh, or null)
   If a file is missing or broken, you get null plus a warning in the console, and the game keeps running. */
Game.loader = (function () {
  let scene = null;
  const masters = {};
  let count = 0;

  function init(s) { scene = s; }

  // loads the file once, merges it into one mesh that is exactly 1 m tall with its base at y = 0, keeps it hidden
  function loadMaster(file) {
    if (masters[file]) return masters[file];
    masters[file] = BABYLON.SceneLoader.ImportMeshAsync("", "models/", file, scene || Game.scene).then((res) => {
      const parts = res.meshes.filter((m) => m.getTotalVertices && m.getTotalVertices() > 0);
      if (!parts.length) throw new Error("no geometry inside " + file);
      parts.forEach((m) => m.setParent(null));
      const merged = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
      res.meshes.forEach((m) => { if (m !== merged && !m.isDisposed()) m.dispose(); });   // remove leftover empty nodes
      merged.name = file;
      merged.refreshBoundingInfo();
      const bb = merged.getBoundingInfo().boundingBox;
      const k = 1 / Math.max(0.001, bb.maximum.y - bb.minimum.y);
      merged.bakeTransformIntoVertices(BABYLON.Matrix.Scaling(k, k, k).multiply(BABYLON.Matrix.Translation(0, -bb.minimum.y * k, 0)));
      merged.refreshBoundingInfo();
      merged.setEnabled(false);
      return merged;
    }).catch((e) => {
      console.warn("[Last Advantage] could not load models/" + file, e);
      return null;
    });
    return masters[file];
  }

  // a visible copy of the model (shares geometry + textures with the master)
  function load(file, targetHeight) {
    return loadMaster(file).then((master) => {
      if (!master) return null;
      const c = master.clone(file + "_" + (count++));
      c.setEnabled(true);
      c.scaling.setAll(targetHeight || 1);
      return c;
    });
  }

  function place(file, x, z, opts) {
    opts = opts || {};
    return load(file, (opts.height || 5) * (opts.scale || 1)).then((m) => {
      if (!m) return null;
      m.position.set(x, Game.world.heightAt(x, z) - 0.1, z);
      m.rotation.y = opts.yaw || 0;
      m.checkCollisions = opts.collide !== false;   // pass collide:false for very detailed models
      if (Game.shadows) Game.shadows.add(m);
      return m;
    });
  }
  return { init, load, place };
})();
