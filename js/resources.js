// One shared depot per round. A kit includes a rifle if the claimant needs one.
Game.resources = (() => {
  let site, stock, caseMesh, launcher, heavy=false, available=true;
  function reset() {
    const choices = Game.world.sites.filter(s => s !== site);
    site = choices[Math.floor(Math.random() * choices.length)];
    stock = Game.config.supplyKits;
    caseMesh.position.set(site.x, site.y + .55, site.z);
    caseMesh.setEnabled(true);
    heavy=false;available=true;
    launcher.position.set(site.x-3.8,site.y+.55,site.z);
    launcher.setEnabled(true);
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
    launcher = BABYLON.MeshBuilder.CreateCylinder("launcher",{height:1.65,diameter:.31,tessellation:14},scene);
    launcher.material=caseMesh.material;
    for(const y of [-.72,.68]) {
      const collar=BABYLON.MeshBuilder.CreateCylinder("launcherBand",{height:.15,diameter:.37,tessellation:16},scene);
      collar.material=brass;collar.parent=launcher;collar.position.y=y;
    }
    for(const side of [-1,1]) {
      const grip=BABYLON.MeshBuilder.CreateBox("launcherGrip",{width:.1,height:.16,depth:.29},scene);
      grip.material=caseMesh.material;grip.parent=launcher;grip.position.set(0,.28*side,.22);
    }
    launcher.rotation.x=1.28;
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
  function canClaim(cam) {
    return available && Game.teams.role==="A" && BABYLON.Vector3.Distance(cam.position,launcher.position)<2.7;
  }
  function interact(cam) {
    if(Game.bike.riding)return false;
    if(canClaim(cam)){
      heavy=true;available=false;launcher.setEnabled(false);
      Game.ui.toast("Launcher · One shot · Aim to lock",3);
      return true;
    }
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
    if (Game.objects.carrying || Game.aircraft.flying) return;
    if(Game.player.active && canClaim(Game.scene.activeCamera)){
      Game.ui.prompt("E / USE · Take single-shot launcher");
      return;
    }
    if (Game.player.active && !Game.bike.riding && near(Game.scene.activeCamera.position))
      Game.ui.prompt(stock ? (Game.ui.touch ? "USE" : "E") + " · Supply depot · " + stock + " kits" : "Depot empty");
  }
  function sync(id,n,free,armed) {
    site=Game.world.sites.find(s=>s.id===id);
    stock=n;heavy=armed;available=free;
    caseMesh.position.set(site.x,site.y+.55,site.z);
    caseMesh.setEnabled(stock>0);
    launcher.position.set(site.x-3.8,site.y+.55,site.z);
    launcher.setEnabled(free);
  }
  function reserve(p) {
    if(!available || BABYLON.Vector3.Distance(p,launcher.position)>=2.7)return false;
    available=false;launcher.setEnabled(false);return true;
  }
  return {sync,reserve,get available(){return available},get heavy(){return heavy},spend(){heavy=false},init,reset,take,interact,update,get site(){return site},get stock(){return stock}};
})();
