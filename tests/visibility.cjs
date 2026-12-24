const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--enable-unsafe-swiftshader"]});
  try{
    const p=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:"Android Mobile"});
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,"deviceMemory",{value:3});
      HTMLCanvasElement.prototype.requestPointerLock=()=>{};
    });
    await p.route("**/main.js",async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace("engine.runRenderLoop(","window.frame=(")});
    });
    await p.goto("http://localhost:8090",{timeout:120000});
    const result=await p.evaluate(async()=>{
      await Game.armory.ready;
      document.querySelector('[data-team="B"]').click();
      document.getElementById("deploy").click();
      const {scene,engine,world,contacts,bots}=Game;
      const cam=scene.activeCamera,b=world.teamBBase;
      cam.position.set(b.x+20,b.y+1.9,b.z);
      cam.rotation.set(0,-Math.PI/2,0);
      const actor=bots.list.find(o=>o.team==="A");
      for(const bot of bots.list)bot.root.setEnabled(bot===actor);
      const put=d=>actor.root.position.set(cam.position.x-d,b.y+.2,b.z);
      const count=()=>{scene.render();return contacts.visible.length;};
      put(34);
      const open=count();
      const wall=BABYLON.MeshBuilder.CreateBox("test wall",{width:1,height:6,depth:8},scene);
      wall.position.set(cam.position.x-15,b.y+2,b.z);
      wall.checkCollisions=true;
      const blocked=count();
      wall.checkCollisions=false;
      wall.name="sandTile";
      const terrain=count();
      wall.dispose();
      actor.team="B";
      const ally=count();
      actor.team="A";
      put(-26);
      const behind=count();
      put(34);
      const opt=document.getElementById("contacts");
      opt.click();
      const disabled=count();
      opt.click();
      const restored=count();
      actor.dead=true;
      const dead=count();
      return {open,blocked,terrain,ally,behind,disabled,restored,dead,
        height:engine.getRenderHeight(),clear:scene.fogStart};
    });
    console.log(result);
    assert.ok(result.height>=390 && result.clear>=320);
    assert.equal(result.open,1);
    assert.equal(result.restored,1);
    for(const k of ["blocked","terrain","ally","behind","disabled","dead"])assert.equal(result[k],0,k);
  }finally{await browser.close();}
})();
