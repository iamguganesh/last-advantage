/* shadows.js — sun shadows near the player (cascaded shadows: sharp up close, cheaper far away).
   Turn off or shorten in config.js: quality: { shadows: false } or shadowDistance: 100 — if the game feels slow.
   Other files can make a mesh cast a shadow with Game.shadows.add(mesh). */
Game.shadows = (function () {
  let gen = null;
  function contacts(scene){
    const tex=new BABYLON.DynamicTexture("contact",64,scene,false);
    const ctx=tex.getContext(), grad=ctx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,"rgba(20,13,8,.65)");
    grad.addColorStop(.46,"rgba(20,13,8,.44)");
    grad.addColorStop(1,"rgba(20,13,8,0)");
    ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);tex.hasAlpha=true;tex.update();
    const mat=new BABYLON.StandardMaterial("occlusion",scene);
    mat.diffuseTexture=tex;mat.useAlphaFromDiffuseTexture=true;
    mat.disableLighting=true;mat.emissiveColor.set(.07,.045,.024);mat.zOffset=-2;
    const source=BABYLON.MeshBuilder.CreateGround("contact",{width:1,height:1},scene);
    source.material=mat;source.isVisible=false;source.isPickable=false;
    const items=[];
    function project(target,w,h,stationary=false){
      const m=source.createInstance("shade");
      m.isPickable=false;m.scaling.set(w,1,h);
      items.push({m,target,stationary});
    }
    for(const m of scene.meshes.slice()){
      if(m.name==="armyTentBody")project(m,8,9,true);
      if(m.name==="fieldCrate")project(m,2.6,2.2);
    }
    for(const bike of Game.bike.list)project(bike.root,1.55,3.8);
    for(const b of Game.bots.list)project(b.id,1.35,1.1);
    const aircraftShade=source.createInstance("aircraft contact");
    aircraftShade.isPickable=false;
    aircraftShade.scaling.set(9,1,12);
    const base=Game.world.teamBBase;
    scene.onBeforeRenderObservable.add(()=>{
      const camera=scene.activeCamera.position;
      const a=Game.aircraft,pad=Game.world.summit;
      const onPad=a.hp>0 && Math.abs(a.position.x-pad.x)<9 && Math.abs(a.position.z-pad.z)<9 &&
        a.position.y<pad.y+5 && BABYLON.Vector3.DistanceSquared(camera,a.position)<120*120;
      aircraftShade.setEnabled(onPad);
      if(onPad){
        aircraftShade.position.set(a.position.x,pad.y+.23,a.position.z);
        aircraftShade.rotation.y=Math.atan2(-pad.x,-pad.z);
      }
      for(const {m,target:ref,stationary} of items){
        const target=typeof ref==="number"?Game.bots.list[ref]?.root:ref;
        if(!target){m.setEnabled(false);continue;}
        const p=target.position;
        const active=target.isEnabled() && BABYLON.Vector3.DistanceSquared(camera,p)<65*65;
        if(active!==m.isEnabled())m.setEnabled(active);
        if(!active||stationary && m.isWorldMatrixFrozen)continue;
        const runway=Math.abs(p.x-base.x)<150 && Math.abs(p.z-base.z)<11.25;
        const floor=runway?base.y+.2:Game.world.heightAt(p.x,p.z);
        m.position.set(p.x,floor+.024,p.z);
        m.rotation.y=target.rotation.y;
        if(stationary)m.freezeWorldMatrix();
      }
    });
  }
  function add(mesh) { if (!mesh) return; mesh.receiveShadows = true; if (gen) gen.addShadowCaster(mesh); }

  const caster=m=>/^(campWall|campTent|fieldCrate|crate|barrel|rock|bike_)/.test(m.name)||m.metadata?.castShadow||m.metadata?.air||m.metadata?.soldier;
  function init(scene) {
    const Q = Game.config.quality || {};
    if (scene.getEngine() instanceof BABYLON.NullEngine) return;
    const sun = Game.sun, cam = scene.activeCamera;
    if (!sun || !cam) { console.warn("[Last Advantage] shadows skipped: no sun or camera yet"); return; }
    try {
      contacts(scene);
      if (!Q.shadows) return;
      if (Q.shadows==="local") {
        // A single compact shadow atlas follows the player in four-metre increments.
        const g=new BABYLON.ShadowGenerator(Game.device.tier==="low"?768:1024,sun);
        g.usePercentageCloserFiltering=true;
        g.filteringQuality=BABYLON.ShadowGenerator.QUALITY_LOW;
        g.bias=.0006;g.normalBias=.035;
        g.setDarkness(.12);
        sun.autoUpdateExtends=false;
        sun.orthoLeft=sun.orthoBottom=-34;
        sun.orthoRight=sun.orthoTop=34;
        sun.shadowMinZ=1;sun.shadowMaxZ=145;
        const offset=sun.direction.clone().normalize().scale(70);
        let remaining=0, camera;
        scene.onBeforeRenderObservable.add(()=>{
          const p=scene.activeCamera.position;
          sun.position.set(Math.round(p.x/4)*4,Math.round(p.y/4)*4,Math.round(p.z/4)*4).subtractInPlace(offset);
          if(camera===scene.activeCamera && --remaining>0)return;
          camera=scene.activeCamera;
          remaining=8;
          const list=g.getShadowMap().renderList=[];
          for(const m of scene.meshes){
            // Nearby actors need articulated silhouettes, including legs and heads.
            if(m.metadata?.soldier && !m.name.startsWith("botuni") &&
               BABYLON.Vector3.DistanceSquared(m.metadata.soldier.root.position,p)>15*15)continue;
            if(!caster(m)||!m.isEnabled()||!m.isVisible)continue;
            const sphere=m.getBoundingInfo().boundingSphere;
            if(BABYLON.Vector3.DistanceSquared(sphere.centerWorld,p)<(39+sphere.radiusWorld)**2)list.push(m);
          }
        });
        for(const m of scene.meshes)if(/^(terrain|airstrip|armyTent)$/.test(m.name)||m.metadata?.castShadow)m.receiveShadows=true;
        return;
      }
      const g = new BABYLON.CascadedShadowGenerator(2048, sun)   // follows whichever camera is active;
      g.numCascades = 3;
      g.shadowMaxZ = Math.min(Q.shadowDistance || 180, cam.maxZ);
      g.stabilizeCascades = true;
      g.cascadeBlendPercentage = 0.1;
      g.filter = BABYLON.ShadowGenerator.FILTER_PCF;
      g.depthClamp = true;
      g.bias = 0.005; g.normalBias = 0.02;
      gen = g;
    } catch (e) { console.warn("[Last Advantage] shadows could not start", e); return; }

    for (const m of scene.meshes) {
      if (m.name !== "sky") m.receiveShadows = true;
      if (caster(m)) gen.addShadowCaster(m);
    }
  }
  return { init, add };
})();
