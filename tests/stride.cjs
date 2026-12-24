const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--enable-unsafe-swiftshader"]});
  try{
    const p=await browser.newPage();
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,"deviceMemory",{value:3});
      HTMLCanvasElement.prototype.requestPointerLock=()=>{};
    });
    await p.route("**/main.js",async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace("engine.runRenderLoop(","window.frame=(")});
    });
    await p.goto("http://localhost:8090",{timeout:120000});
    const result=await p.evaluate(()=>{
      document.querySelector('[data-team="B"]').click();
      document.querySelector('[data-air="jet"]').click();
      document.getElementById("deploy").click();
      const {player,ui,scene,aircraft,world}=Game;
      const camera=scene.activeCamera,input=ui.input;
      // Integrate camera displacement without rendering each simulation tick.
      function advance(n,blocked=false){
        for(let i=0;i<n;i++){
          player.update(1/60);
          if(!blocked)camera.position.addInPlace(camera.cameraDirection);
          Game.fparms.update(1/60);
        }
        return {...player.state,fov:camera.fov};
      }
      advance(5);
      input.moveY=1;
      const start=advance(4),walk=advance(50);
      input.sprint=true;
      const run=advance(50);
      input.aim=true;
      const aim=advance(55);
      input.aim=input.sprint=false;
      const wall=advance(30,true),still=advance(10,true);
      input.moveY=0;
      advance(30);
      player.jump();
      let impact=0;
      for(let i=0;i<60;i++)impact=Math.max(impact,advance(1).impact);
      const s=world.summit;
      camera.position.copyFrom(aircraft.position);
      const boarded=aircraft.interact(camera);
      input.sprint=true;
      for(let i=0;i<100;i++)aircraft.control(.05,camera,0,.2);
      return {start:start.speed,walk:walk.speed,run:run.speed,aim:aim.speed,
        zoom:aim.fov,blocked:!still.moving && wall.stride===still.stride,impact,
        boarded,type:aircraft.type,lift:aircraft.position.y-s.y,
        drift:Math.hypot(aircraft.position.x-s.x,aircraft.position.z-s.z)};
    });
    console.log(result);
    assert.ok(result.start<result.walk && result.walk>3.6 && result.run>6.3);
    assert.ok(result.aim<3 && result.zoom<.65 && result.blocked && result.impact>.3);
    assert.ok(result.boarded && result.type==="jet" && result.lift>12 && result.drift<.1);
  }finally{await browser.close();}
})();
