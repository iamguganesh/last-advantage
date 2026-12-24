// Portable cover. Only marked crates can be moved.
Game.objects = (() => {
  const crates = [];
  let held = null;
  function init(scene) {
    const tex = new BABYLON.DynamicTexture("cratePlanks",256,scene,true);
    const c = tex.getContext(), rand = Game.utils.rng(248);
    c.fillStyle = "#493623";
    c.fillRect(0,0,256,256);
    for(let y=0;y<256;y+=32) {
      c.fillStyle = rand()>.5 ? "#986e47" : "#ad8354";
      c.fillRect(0,y,256,30);
      for(let i=0;i<100;i++) {
        c.fillStyle = rand()>.4 ? "#3a251522" : "#fff2c722";
        c.fillRect(rand()*256,y+rand()*29,rand()*55,1);
      }
    }
    for(const x of [18,224]) {
      c.fillStyle = "#45483c";
      c.fillRect(x,0,14,256);
      for(let y=14;y<256;y+=32) {
        c.fillStyle = "#9d9987";
        c.fillRect(x+5,y,4,4);
      }
    }
    c.fillStyle = "#efe5be";
    c.font = "bold 24px monospace";
    c.fillText("LA / 07",69,151);
    c.fillStyle="#191b17ab";c.fillRect(43,43,84,37);
    c.fillStyle="#dbbd82";c.font="bold 10px monospace";
    c.fillText("FIELD KIT",51,58);c.fillText("GROSS 32 KG",51,71);
    c.fillStyle="#28251f";c.fillRect(95,6,66,16);
    c.fillStyle="#f3dfad";c.fillRect(152,188,58,37);
    c.fillStyle="#231e17";for(let x=156;x<206;x+=3)c.fillRect(x,192,rand()*2+.4,18);
    c.fillText("007-483",158,221);
    for(let i=0;i<4500;i++){
      c.fillStyle=rand()<.5?"#22151335":"#ffdfac38";c.fillRect(rand()*256,rand()*256,rand()*5,1);
    }
    tex.update();
    const mat = new BABYLON.StandardMaterial("crateWood",scene);
    mat.diffuseTexture = tex;
    mat.specularColor.set(.08,.08,.08);
    for(const p of [Game.world.teamASpawn,Game.world.teamBBase,...Game.world.sites]) {
      for(const side of [-1,1]) {
        const box = BABYLON.MeshBuilder.CreateBox("fieldCrate",{width:1.25,height:1.28,depth:1},scene);
        box.material = mat;
        const x=p.x+side*5, z=p.z+7;
        crates.push({box,home:new BABYLON.Vector3(x,Game.world.heightAt(x,z)+.64,z)});
      }
    }
    reset();
  }
  function reset() {
    held = null;
    for(const {box,home} of crates) {
      box.setEnabled(true);
      box.position.copyFrom(home);
      box.checkCollisions = box.isPickable = true;
      box.rotation.y = 0;
      box.computeWorldMatrix(true);
    }
  }
  function nearby(cam) {
    return crates.find(({box})=>box.checkCollisions && box.isEnabled() && BABYLON.Vector3.Distance(cam.position,box.position)<2.6);
  }
  function carry(cam) {
    const yaw=cam.rotation.y, x=cam.position.x+1.7*Math.sin(yaw), z=cam.position.z+1.7*Math.cos(yaw);
    const ground=Game.world.heightAt(x,z);
    held.position.set(x,Math.max(ground+.64,cam.position.y-.85),z);
    held.rotation.y=yaw;
    held.computeWorldMatrix(true);
    return ground;
  }
  function interact(cam,remote=false) {
    if (!remote && Game.bike.riding) return false;
    if (held) {
      const floor = carry(cam);
      held.position.y = floor+.64;
      held.computeWorldMatrix(true);
      if (Math.abs(floor-cam.position.y)>3 || Game.world.slopeAt(held.position.x,held.position.z)>.45 ||
          Game.scene.meshes.some(m=>m.checkCollisions && m.isEnabled() && held.intersectsMesh(m,true))) {
        if(!remote) Game.ui.toast("Move to clear, level ground");
        return true;
      }
      held.checkCollisions = held.isPickable = true;
      held = null;
      if(!remote) Game.ui.prompt(null);
      return true;
    }
    const item = nearby(cam);
    if (!item) return false;
    held = item.box;
    held.checkCollisions = held.isPickable = false;
    carry(cam);
    return true;
  }
  function update() {
    if (Game.network.guest) {
      if(Game.player.active && (Game.network.holding || nearby(Game.scene.activeCamera)))
        Game.ui.prompt(Game.network.holding?"E / USE · Place crate":"E / USE · Carry crate");
      return;
    }
    if (held && (!Game.player.active || Game.player.dead)) {
      held.position.y = Game.world.heightAt(held.position.x,held.position.z)+.64;
      held.checkCollisions = held.isPickable = true;
      held = null;
    }
    if (!Game.player.active || Game.bike.riding) return;
    const cam = Game.scene.activeCamera;
    if (held) carry(cam);
    if (held || nearby(cam)) Game.ui.prompt((Game.ui.touch?"USE":"E")+(held?" · Place crate":" · Carry crate"));
  }
  // Use the same placement and collision rules for each connected carrier.
  function remote(b,pos,use) {
    const local=held;
    held=b.crate;
    try {
      const cam={position:pos,rotation:{y:b.yaw}};
      if(!pos && held) {
        held.position.y=Game.world.heightAt(held.position.x,held.position.z)+.64;
        held.checkCollisions=held.isPickable=true;
        held=null;
      } else if(use) return interact(cam,true);
      else if(held)carry(cam);
      return false;
    } finally {b.crate=held;held=local;}
  }
  return {remote,crates,init,reset,interact,update,get carrying(){return !!held}};
})();
