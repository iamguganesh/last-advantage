// One shared depot per round. A kit includes a rifle if the claimant needs one.
Game.resources = (() => {
  let site, stock, caseMesh;
  function reset() {
    const choices = Game.world.sites.filter(s => s !== site);
    site = choices[Math.floor(Math.random() * choices.length)];
    stock = Game.config.supplyKits;
    caseMesh.position.set(site.x, site.y + .55, site.z);
    caseMesh.setEnabled(true);
  }
  function init(scene) {
    caseMesh = BABYLON.MeshBuilder.CreateBox("supply", {width:2.4,height:1.1,depth:1.2}, scene);
    caseMesh.material = new BABYLON.StandardMaterial("olive",scene);
    caseMesh.material.diffuseColor = new BABYLON.Color3(.22,.28,.15);
    const brass = new BABYLON.StandardMaterial("supplyBands",scene);
    brass.diffuseColor = new BABYLON.Color3(.95,.66,.15);
    for (const x of [-.82,.82]) {
      const band = BABYLON.MeshBuilder.CreateBox("band",{width:.13,height:1.13,depth:1.23},scene);
      band.parent = caseMesh;
      band.position.x = x;
      band.material = brass;
    }
    caseMesh.checkCollisions = true;
    reset();
  }
  function near(p) {
    return Math.hypot(p.x-site.x,p.z-site.z)<3.5 && Math.abs(p.y-site.y)<3.5;
  }
  function take(p) {
    if (!stock || !near(p)) return false;
    if (--stock === 0) caseMesh.setEnabled(false);
    return true;
  }
  function interact(cam) {
    if (!near(cam.position)) return false;
    const w = Game.weapons.status(), rounds = Game.config.teamA.gunRounds;
    if (!stock) Game.ui.toast("Depot empty");
    else if (w.ammo >= rounds) Game.ui.toast("You already have a full load");
    else if (take(cam.position)) {
      if (!w.has) Game.weapons.giveGun(rounds);
      else Game.weapons.addAmmo(rounds - w.ammo);
      Game.ui.toast("Resupplied · " + stock + " kits left");
    }
    return true;
  }
  function update() {
    if (Game.objects.carrying) return;
    if (Game.player.active && !Game.bike.riding && near(Game.scene.activeCamera.position))
      Game.ui.prompt(stock ? (Game.ui.touch ? "USE" : "E") + " · Supply depot · " + stock + " kits" : "Depot empty");
  }
  return {init,reset,take,interact,update,get site(){return site},get stock(){return stock}};
})();
