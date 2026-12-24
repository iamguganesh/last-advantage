// Exercise the real frame loop with deterministic hardware hints and frame intervals.
const vm = require("node:vm");
const fs = require("node:fs");
const assert = require("node:assert/strict");
for (const [memory,cores,userAgent,tier] of [[2,8,"","low"],[8,8,"Android","medium"],[8,12,"","high"]]) {
  let frame, scale, ms;
  const context = vm.createContext({
    navigator:{deviceMemory:memory,hardwareConcurrency:cores,userAgent},
    document:{hidden:false,getElementById(){}},addEventListener(){},
    performance,console,URLSearchParams,
    BABYLON:{
      Engine:class {
        setHardwareScalingLevel(n){scale=n}
        getHardwareScalingLevel(){return scale}
        getDeltaTime(){return ms}
        runRenderLoop(f){frame=f}
      },
      Scene:class {render(){}}
    }
  });
  context.innerWidth=1280;context.innerHeight=720;context.window=context;
  const load = name => vm.runInContext(fs.readFileSync("js/"+name+".js","utf8"),context);
  load("config");
  context.Game.world={build(){}};
  load("main");
  assert.equal(context.Game.device.tier,tier);
  const initial=scale;
  ms=50;
  for(let i=0;i<45;i++) frame();
  assert.ok(scale>initial);
  const slow=scale;
  ms=16;
  for(let i=0;i<200;i++) frame();
  assert.equal(scale,slow);
  for(let i=0;i<400;i++) frame();
  assert.ok(scale<slow);
  if(tier==="medium"){
    context.innerWidth=844;context.innerHeight=390;context.devicePixelRatio=3;
    context.Game.fitDisplay();
    assert.ok(context.innerHeight/scale>=500);
    ms=70;
    for(let i=0;i<600;i++) frame();
    assert.ok(context.innerHeight/scale>=340);
  }
}
console.log("All three quality profiles passed");
