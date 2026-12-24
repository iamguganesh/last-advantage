// Share the field mesh across all pickups and soldiers, including replacements on round reset.
Game.armory = (() => {
  let field, ready;
  function equip(target, pickup=false) {
    if(!field)return;
    field.geometry.applyToMesh(target);
    target.material=field.material;
    target.sideOrientation=field.sideOrientation;
    target.useVertexColors=true;
    if(pickup){
      target.rotation.y+=Math.PI/2;
      target.rotation.z=Math.PI/2;
      target.position.y-=.094;
    }
    target.refreshBoundingInfo();
  }
  async function load(scene){
    const {meshes}=await BABYLON.SceneLoader.ImportMeshAsync("", "models/", "rook.glb", scene);
    const view=meshes.find(m=>m.name==="Rook.View");
    const prop=meshes.find(m=>m.name==="Rook.Field");
    if(!view || !prop){
      meshes.forEach(m=>m.dispose());
      throw Error("Missing carbine mesh");
    }
    for(const m of [view,prop]){
      m.parent=null;
      m.isPickable=false;
      m.setEnabled(false);
      // Symmetric mesh authored along +Z. Use the native left-handed rig winding.
      m.sideOrientation=BABYLON.Material.ClockWiseSideOrientation;
      m.material.directIntensity=1.55;
      m.material.specularIntensity=.72;
      m.material.metallic=.17;
      m.material.roughness=.55;
    }
    meshes[0].dispose();
    field=prop;
    view.material=view.material.clone("Rook finish");
    view.material.albedoTexture=Game.fparms.grain;
    view.material.albedoTexture.level=1.18;
    view.material.fogEnabled=false;
    view.renderingGroupId=1;
    view.alwaysSelectAsActiveMesh=true;
    view.parent=Game.fparms.rifle;
    view.position.set(0,.115,.05);
    view.setEnabled(true);
    for(const m of view.parent.getChildMeshes())if(m.name==="fallbackGun")m.dispose();
    for(const b of Game.bots.list)equip(b.gun);
    for(const g of Game.weapons.guns)equip(g.root,true);
    return true;
  }
  // A separate preview scene avoids changing the world camera or the room state.
  let stage, camera, drag, items, selected, paints;
  const catalog={
    rook:{title:"ROOK",radius:.99,width:2.08},
    helicopter:{title:"KESTREL",radius:15.5,width:25},
    jet:{title:"SHRIKE",radius:17.5,width:28},
  };
  function select(type){
    if(!items[type]){
      paints??=Game.aircraft.finishes(stage);
      items[type]=Game.aircraft.makeAirframe(stage,Game[type],paints);
    }
    for(const [key,item] of Object.entries(items))item.root.setEnabled(type===key);
    selected=type;
    const rifle=type==="rook";
    // Match the standard aircraft paint to the PBR carbine under the same rig.
    stage.getLightByName("softbox").intensity=rifle ? 1.07 : .52;
    stage.getLightByName("key").intensity=rifle ? 2.45 : .94;
    stage.getLightByName("rim").intensity=rifle ? 2.2 : .68;
    camera.target.set(0, rifle ? -.005 : .25, rifle ? .143 : type==="jet" ? 0 : -.72);
    camera.alpha=rifle ? .36 : .78;
    camera.beta=rifle?1.35:1.25;
    document.getElementById("modelName").textContent=catalog[type].title;
    for(const b of document.querySelectorAll("[data-preview]"))
      b.setAttribute("aria-pressed",String(b.dataset.preview===type));
  }
  function open(){
    if(stage || Game.player.active)return;
    const source=Game.scene.getMeshByName("Rook.View");
    if(!source)return;
    stage=new BABYLON.Scene(Game.engine);
    stage.clearColor=new BABYLON.Color4(.155,.18,.19,1);
    const V=BABYLON.Vector3;
    camera=new BABYLON.ArcRotateCamera("inspect",.36,1.35,1,new V(0,-.005,.143),stage);
    camera.minZ=.01;
    camera.fov=.62;
    const prop=new BABYLON.Mesh("Rook",stage);
    BABYLON.VertexData.ExtractFromMesh(source,true,true).applyToMesh(prop);
    prop.sideOrientation=source.sideOrientation;
    const finish=new BABYLON.PBRMaterial("display",stage);
    finish.metallic=.24;finish.roughness=.49;
    const surface=new BABYLON.DynamicTexture("metal",512,stage,true);
    surface.getContext().drawImage(Game.fparms.grain.getContext().canvas,0,0);
    surface.update();surface.level=1.18;
    finish.albedoTexture=surface;
    prop.material=finish;
    items={rook:{root:prop}};
    const ambient=new BABYLON.HemisphericLight("softbox",V.Up(),stage);
    ambient.intensity=1.07;ambient.groundColor.set(.48,.42,.41);
    const key=new BABYLON.DirectionalLight("key",new V(-1,-1,.6),stage);
    key.intensity=2.45;key.diffuse.set(1,.9,.75);
    const rim=new BABYLON.DirectionalLight("rim",new V(1,-.42,-.12),stage);
    rim.intensity=2.2;rim.diffuse.set(.58,.78,1);
    select("rook");
    document.getElementById("brief").hidden=true;
    document.getElementById("showcase").hidden=false;
    document.getElementById("back").focus();
  }
  function close(){
    if(!stage)return;
    stage.dispose();
    stage=camera=drag=items=paints=null;
    document.getElementById("showcase").hidden=true;
    document.getElementById("brief").hidden=Game.player.active;
    if(!Game.player.active)document.getElementById("inspect").focus();
  }
  function render(){
    if(!stage)return false;
    const {radius,width}=catalog[selected];
    camera.radius=Math.max(radius,width/Game.engine.getAspectRatio(camera));
    if(selected==="helicopter"){
      const dt=Math.min(100,Game.engine.getDeltaTime())*.001;
      items.helicopter.rotor.rotation.y+=dt*.58;
      items.helicopter.tail.rotation.x+=dt*2.2;
    }
    stage.render();
    return true;
  }
  function bind(){
    const panel=document.getElementById("showcase");
    const button=document.getElementById("inspect");
    ready.then(ok=>{button.disabled=!ok;button.hidden=!ok;});
    button.onclick=open;
    for(const b of panel.querySelectorAll("[data-preview]"))b.onclick=()=>select(b.dataset.preview);
    document.getElementById("back").onclick=close;
    window.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
    panel.onpointerdown=e=>{
      if(e.target.closest("button"))return;
      panel.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    panel.onpointermove=e=>{
      if(!drag || e.pointerId!==drag.id)return;
      camera.alpha-=(e.clientX-drag.x)*.009;
      camera.beta=Math.min(2.98,Math.max(.16,camera.beta-(e.clientY-drag.y)*.009));
      drag.x=e.clientX;drag.y=e.clientY;
    };
    panel.onlostpointercapture=()=>{drag=null;};
  }
  function init(scene){
    BABYLON.SceneLoader.ShowLoadingScreen=false;
    ready=load(scene).catch(e=>{
      console.warn("Using built-in rifle",e);
      return false;
    });
    bind();
  }
  return {init,equip,render,close,get inspecting(){return !!stage;},get ready(){return ready;}};
})();
