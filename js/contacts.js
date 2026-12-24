// Screen-space cues follow the rendered head, including bike and crouch poses.
// The minimap consumes this same short list. It never scans for hidden actors.
Game.contacts=(()=>{
  const B=BABYLON,V=B.Vector3,visible=[],icons=[],candidates=[],blockers=[];
  const identity=B.Matrix.Identity(),view=new B.Viewport(0,0,1,1);
  const ray=new B.Ray(new V(),new V());
  function clear(from,to){
    ray.origin.copyFrom(from);
    to.subtractToRef(from,ray.direction);
    ray.length=ray.direction.length()-.04;
    ray.direction.normalize();
    for(const m of blockers){
      const box=m.getBoundingInfo().boundingBox;
      if(!ray.intersectsBoxMinMax(box.minimumWorld,box.maximumWorld))continue;
      if(ray.intersectsMesh(m,true).hit)return false;
    }
    return true;
  }
  function draw(scene){
    visible.length=candidates.length=blockers.length=0;
    const camera=scene.activeCamera,origin=camera.position;
    const range=Game.aircraft.flying ? 320 : Game.player.state.aiming ? 210 : 140;
    if(Game.settings.markers && Game.player.active && !Game.player.dead){
      view.width=innerWidth;view.height=innerHeight;
      for(const b of Game.bots.list){
        if(b.team===Game.teams.role||b.dead||b.hp<=0||b.pilot||!b.head.isEnabled()||!b.head.isVisible)continue;
        const head=b.head.getBoundingInfo().boundingBox.centerWorld;
        const distance=V.DistanceSquared(origin,head);
        if(distance>range*range || distance<.16)continue;
        const p=V.Project(head,identity,scene.getTransformMatrix(),view);
        if(p.z<=0||p.z>=1||p.x<6||p.x>view.width-6||p.y<12||p.y>view.height)continue;
        candidates.push({p,head,distance});
      }
    }
    if(candidates.length){
      // Only test opaque world geometry that participated in this frame.
      // Use the rendered ground tiles so the ray respects the actual ridgeline.
      const meshes=scene.getActiveMeshes();
      for(let i=0;i<meshes.length;i++){
        const m=meshes.data[i];
        if(!m.isVisible||m.visibility<=0||m.metadata?.soldier)continue;
        if(m.checkCollisions||m.metadata?.walkable||m.metadata?.destructible||
           m.name==="sandBand"||m.name==="sandTile"||m.name==="airstrip"||
           m.name==="summitPad"||m.name==="armyTent"||m.name==="fieldCrate"||
           (m.metadata?.air&&!Game.aircraft.flying))blockers.push(m);
      }
      candidates.sort((a,b)=>a.distance-b.distance);
      for(const {p,head,distance} of candidates){
        if(!clear(origin,head))continue;
        const icon=icons[visible.length];
        const lift=6+.2*view.height/(2*Math.tan(camera.fov/2)*Math.sqrt(distance));
        const x=Math.round(p.x),y=Math.round(p.y-lift);
        if(y<8 || visible.some(q=>Math.abs(q.x-x)<14&&Math.abs(q.y-y)<11))continue;
        icon.style.transform="translate("+x+"px,"+y+"px)";
        icon.hidden=false;
        visible.push({x,y,head});
        if(visible.length===icons.length)break;
      }
    }
    for(let i=visible.length;i<icons.length;i++)icons[i].hidden=true;
  }
  function init(scene){
    const hud=document.getElementById("laHud");
    for(let i=0;i<6;i++){
      const icon=document.createElement("span");
      icon.className="contact";icon.hidden=true;
      icon.setAttribute("aria-hidden","true");
      hud.prepend(icon);icons.push(icon);
    }
    scene.onAfterRenderObservable.add(()=>{
      draw(scene);
      Game.minimap.refreshContacts();
    });
  }
  return {init,visible};
})();
