// Display and input preferences never affect simulation, collision geometry or room membership.
Game.settings = (() => {
  const profiles = {
    low:       { pixels: 360000, scale: 1.18, shadows: false, detail: 0 },
    balanced:  { pixels: 660000, scale: .94, shadows: true, detail: .4 },
    high:      { pixels: 1200000, scale: .72, shadows: true, detail: .65 },
    ultra:     { pixels: 2100000, scale: .55, shadows: true, detail: .85 },
    cinematic: { pixels: 3800000, scale: .42, shadows: true, detail: 1 }
  };
  const key="last-advantage.settings.1";
  let markers=true, mode="auto", sensitivity=1, gyro=false, listening=false;
  const profile=()=>profiles[mode];
  function save() {
    try {
      localStorage.setItem(key,JSON.stringify({mode,sensitivity,markers,large:document.body.classList.contains("largeTargets")}));
    } catch { /* Session preferences still work in private browsing. */ }
  }
  function apply(scene) {
    const p=profile();
    scene.shadowsEnabled=p?.shadows ?? true;
    const detail=p?.detail ?? ({low:.32, medium:.6, high:1})[Game.device.tier];
    for(const mesh of scene.meshes){
      const count=mesh.metadata?.detailCount;
      if(!count)continue;
      mesh.thinInstanceCount=Math.max(1,Math.ceil(count*detail));
      mesh.setEnabled(detail>0);
    }
    Game.fitDisplay?.();
    document.getElementById("presetInfo").textContent=p
      ? (p.shadows?"Sun shadows":"Contact shadows only")+" · Up to "+(p.pixels/1000000).toFixed(2)+" MP"
      : "Automatic · "+Game.device.tier+" device tier";
  }
  function motion(e){
    const rate=e.rotationRate;
    if(!gyro || !rate || !Game.player.active || Game.player.dead || !Game.player.state.aiming || Game.aircraft.flying || Game.bike.riding)return;
    const angle=(screen.orientation?.angle ?? window.orientation ?? 0)*Math.PI/180;
    const elapsed=Math.min(.05,(e.interval || 16)/1000);
    const factor=elapsed*Math.PI/180/.0045;
    // Convert device axes to screen axes. Ignore roll about the screen normal.
    const pitch=(rate.beta||0)*Math.cos(angle)+(rate.gamma||0)*Math.sin(angle);
    const yaw=(rate.gamma||0)*Math.cos(angle)-(rate.beta||0)*Math.sin(angle);
    Game.ui.input.lookX-=yaw*factor;
    Game.ui.input.lookY-=pitch*factor;
  }
  function init(scene){
    const panel=document.getElementById("options"), select=document.getElementById("preset"),
      look=document.getElementById("lookSpeed"), large=document.getElementById("large"),
      contacts=document.getElementById("contacts"), sensor=document.getElementById("gyro");
    try{
      const prefs=JSON.parse(localStorage.getItem(key)||"{}");
      if(Object.hasOwn(profiles,prefs.mode))mode=prefs.mode;
      if(Number.isFinite(prefs.sensitivity))sensitivity=Math.max(.4,Math.min(2,prefs.sensitivity));
      large.checked=!!prefs.large;
      markers=prefs.markers!==false;
    }catch{}
    contacts.checked=markers;
    contacts.onchange=()=>{markers=contacts.checked;save();};
    select.value=mode;
    look.value=Math.round(sensitivity*100);
    function controls(){
      sensitivity=Number(look.value)/100;
      document.getElementById("lookValue").textContent=look.value+"%";
      document.body.classList.toggle("largeTargets",large.checked);
    }
    controls();apply(scene);
    document.getElementById("optionsOpen").onclick=()=>panel.showModal();
    select.onchange=()=>{mode=select.value;apply(scene);save();};
    look.oninput=large.onchange=()=>{controls();save();};
    document.getElementById("touchPrefs").hidden=!Game.ui.touch;
    sensor.disabled=!window.isSecureContext || !window.DeviceMotionEvent;
    if(sensor.disabled)document.getElementById("gyroText").textContent="Motion aiming unavailable on this connection or device";
    sensor.onchange=async()=>{
      try{
        if(sensor.checked && DeviceMotionEvent.requestPermission &&
           await DeviceMotionEvent.requestPermission()!=="granted")throw Error();
        gyro=sensor.checked;
        if(gyro&&!listening){window.addEventListener("devicemotion",motion);listening=true;}
      }catch{
        sensor.checked=gyro=false;
        document.getElementById("gyroText").textContent="Motion permission was denied";
      }
    };
  }
  return {init, profile, get markers(){return markers;}, get sensitivity(){return sensitivity;}};
})();
