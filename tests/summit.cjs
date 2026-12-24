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
      document.querySelector('[data-team="A"]').click();
      document.getElementById("deploy").click();
      const {bots,aircraft,world}=Game;
      const a=world.summit,b=world.teamBBase;
      const slope=Math.max(...Array.from({length:251},(_,i)=>world.slopeAt(b.x-i,b.z+.32*i)));
      aircraft.reset("jet");
      let walked=0,crew;
      for(let i=0;i<1400&&!aircraft.running;i++){
        aircraft.update(.05);
        crew=aircraft.crew;
        if(crew)walked=Math.max(walked,Math.hypot(crew.x-b.x,crew.z-b.z));
        bots.update(.05);
      }
      const boarding=crew?Math.hypot(crew.x-a.x,crew.z-a.z):Infinity;
      for(let i=0;i<75;i++)aircraft.update(.05);
      return {slope,walked,boarding,lift:aircraft.position.y-a.y,running:aircraft.running};
    });
    console.log(result);
    assert.ok(result.slope<.65&&result.walked>210&&result.boarding<10&&result.lift>9&&result.running);
  }finally{await browser.close();}
})();
