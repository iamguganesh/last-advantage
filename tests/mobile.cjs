// Reproducible render workload, not a physical-device FPS benchmark.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: "Android Mobile",
    });
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "deviceMemory", { value: 3 });
      let seed = 37;
      Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    });
    await page.goto("http://localhost:8090", { timeout: 120000 });
    await page.evaluate(()=>Game.engine.stopRenderLoop());
    await page.evaluate(()=>{for(let i=0;i<17;i++)Game.minimap.update();});
    await page.locator("#recon").tap({timeout:60000});
    await page.getByRole("button",{name:"CLOSE",exact:true}).tap();
    assert.ok(await page.evaluate(()=>!Game.player.active));
    await page.locator("#optionsOpen").tap({ timeout:60000 });
    let previous=0;
    for(const mode of ["low","balanced","high","ultra","cinematic"]){
      await page.selectOption("#preset",mode);
      const [pixels,shadows,detail]=await page.evaluate(()=>[
        Game.engine.getRenderWidth()*Game.engine.getRenderHeight(),
        Game.scene.shadowsEnabled,
        Game.scene.getMeshByName("campStones").isEnabled()
      ]);
      assert.ok(pixels>previous,mode);
      assert.equal(shadows,mode!=="low");
      assert.equal(detail,mode!=="low");
      previous=pixels;
    }
    await page.selectOption("#preset","auto");
    await page.locator("#large").tap();
    await page.locator("#lookSpeed").fill("125");
    assert.equal(await page.evaluate(()=>Game.settings.sensitivity),1.25);
    await page.getByRole("button",{name:"DONE"}).tap();
    assert.ok(await page.evaluate(()=>Game.armory.ready), "local GLB loaded");
    await page.locator("#inspect").tap({timeout:60000});
    const alpha=await page.evaluate(()=>{
      Game.armory.render();
      return BABYLON.EngineStore.LastCreatedScene.activeCamera.alpha;
    });
    await page.mouse.move(340,180);
    await page.mouse.down();
    await page.mouse.move(470,190);
    await page.mouse.up();
    assert.notEqual(await page.evaluate(()=>BABYLON.EngineStore.LastCreatedScene.activeCamera.alpha),alpha);
    const original=await page.evaluate(()=>Game.aircraft.type);
    for(const type of ["helicopter","jet","rook"]){
      await page.locator('[data-preview="'+type+'"]').tap();
      assert.ok(await page.evaluate(({original,type})=>{
        Game.armory.render();
        const scene=BABYLON.EngineStore.LastCreatedScene;
        const active=scene.transformNodes.filter(n=>n.name==="airframe" && n.isEnabled());
        return Game.aircraft.type===original && active.length===(type==="rook"?0:1)
          && (type==="rook" || active[0].getChildMeshes().every(m=>m.material && m.getTotalIndices()>0));
      },{original,type}));
    }
    await page.locator("#back").tap();
    assert.ok(await page.evaluate(()=>!Game.armory.inspecting && !Game.player.active));
    for(const team of ["A","B","A"]){
      await page.locator('[data-team="'+team+'"]').tap();
      assert.ok(await page.evaluate(t=>{
        const field=Game.scene.getMeshByName("Rook.Field");
        const view=Game.scene.getMeshByName("Rook.View");
        return Game.teams.role===t && Game.bots.list.length===24 &&
          Game.bots.list.filter(b=>b.team==="A").length===(t==="A"?19:20) &&
          Game.weapons.status().ammo===(t==="A"?0:90) &&
          Game.weapons.guns.every(g=>g.root.geometry===field.geometry) &&
          Game.bots.list.every(b=>b.gun.geometry===field.geometry) &&
          view.parent===Game.fparms.rifle && !Game.scene.getMeshByName("fallbackGun");
      },team),"Loadout and field mesh for "+team);
      assert.equal(await page.locator("#airPick").isVisible(),team==="B");
      if(team==="B")for(const kind of ["helicopter","jet"]){
        await page.locator('[data-air="'+kind+'"]').tap();
        assert.ok(await page.evaluate(k=>Game.aircraft.type===k &&
          Math.hypot(Game.aircraft.position.x-Game.world.summit.x,
                     Game.aircraft.position.z-Game.world.summit.z)<1,kind));
      }
    }
    const metrics = await page.evaluate(() => {
      Game.engine.stopRenderLoop();
      document.getElementById("deploy").click();
      Game.ui.update(0.016);
      const cam = Game.scene.activeCamera;
      const a = Game.world.teamASpawn;
      cam.position.set(a.x, a.y + 4, a.z);
      cam.rotation.set(0.05, 0.79, 0);
      for(let i=0;i<32;i++){Game.chunks.update();Game.grass.update();}
      Game.scene.render();
      return {
        chunks: Game.chunks.count,
        foliage: Game.grass.count,
        touch: Game.ui.touch,
        tier: Game.device.tier,
        active: Game.player.active,
        pixels: Game.engine.getRenderWidth() * Game.engine.getRenderHeight(),
        meshes: Game.scene.getActiveMeshes().length,
        indices: Game.scene.getActiveIndices(),
        buttons: [...document.querySelectorAll("#laTouch *")].filter((el) => el.textContent === "FIRE").length,
      };
    });
    console.log(metrics);
    assert.ok(metrics.chunks>0 && metrics.chunks<=9 && metrics.foliage>0 && metrics.foliage<=16);
    const recycled=await page.evaluate(()=>{
      const {scene,world,chunks,grass}=Game,cam=scene.activeCamera;
      const original=cam.position.clone(), first=scene.getMeshByName("desertGrass");
      const sample=chunks.sample(original.x,original.z);
      const move=p=>{
        cam.position.copyFromFloats(p.x,p.y+2,p.z);
        for(let i=0;i<30;i++){chunks.update();grass.update();}
        const far=scene.meshes.filter(m=>m.name==="sandBand")
          .reduce((sum,m)=>sum+m.getTotalIndices(),0);
        const cell=6*(Game.config.map.resolution/10)**2;
        return far/cell+chunks.count===100;
      };
      return Number.isFinite(sample) && move(world.teamBBase) &&
        first.isDisposed() && chunks.sample(original.x,original.z)===null &&
        move(original) && chunks.sample(original.x,original.z)===sample;
    });
    assert.ok(recycled,"Unload distant cells, retain coarse tiles and rebuild at the same height");
    assert.ok(metrics.active && metrics.touch && metrics.tier === "low");
    assert.ok(metrics.meshes < 500 && metrics.indices < 3000000 && metrics.buttons === 1);
    await page.evaluate(() => {
      Game.teams.role="A";
      Game.player.respawn();
      Game.ui.update(.016);
    });
    const bike = page.locator(".laBtn.bik");
    assert.equal(await bike.textContent(),"RIDE");
    await bike.tap({timeout:60000});
    assert.ok(await page.locator(".gas").isVisible());
    const session=await page.context().newCDPSession(page);
    const touch=async(type, touchPoints)=>session.send("Input.dispatchTouchEvent",{type,touchPoints});
    async function point(selector,id,offset=0){
      const {x,y,width,height}=await page.locator(selector).boundingBox();
      return {id,x:x+width/2+offset,y:y+height/2};
    }
    const gas=await point(".gas",1),stick=await point(".laJoy",2,34);
    const drive=()=>page.evaluate(()=>{
      const s=Game.bike.riding.s;
      const x=s.x, yaw=s.yaw;
      for(let i=0;i<12;i++)Game.player.update(.03);
      return {distance:Math.abs(s.x-x), turn:Math.abs(s.yaw-yaw),speed:s.v};
    });
    await touch("touchStart",[gas,stick]);
    const moving=await drive();
    assert.ok(moving.distance>.1 && moving.turn>.01 && moving.speed>1,JSON.stringify(moving));
    await touch("touchEnd",[]);
    await touch("touchStart",[await point(".brake",3)]);
    assert.ok((await drive()).speed<0);
    await touch("touchEnd",[]);
    await touch("touchStart",[await point(".boost",4)]);
    assert.ok((await drive()).speed>1);
    await touch("touchCancel",[]);
    assert.ok(await page.evaluate(()=>!Game.ui.input.boost));
    await bike.tap();
    assert.ok(await page.evaluate(()=>!Game.bike.riding && !Game.ui.input.gas));
    assert.ok(await page.locator(".fire").isVisible());
    await page.evaluate(()=>Game.weapons.giveGun(30));
    await page.locator(".laBtn.aim").tap();
    assert.ok(await page.evaluate(()=>{
      for(let i=0;i<28;i++){
        Game.player.update(.04);Game.fparms.update(.04);Game.ui.update(.04);
      }
      const rifle=Game.fparms.rifle;
      const centered=Math.abs(rifle.position.x)<.001 && Math.abs(rifle.position.y+.226)<.001;
      const z=rifle.position.z;
      Game.fparms.kick();Game.fparms.update(.016);
      return centered && rifle.position.z<z && document.querySelector("#laXhair.optic")!==null;
    }));
    await page.locator(".laBtn.aim").tap();
    await page.evaluate(() => {
      Game.teams.role = "B";
      Game.aircraft.reset("helicopter");
      Game.scene.activeCamera.position.copyFrom(Game.aircraft.position);
    });
    await page.locator(".laBtn.use").tap({ timeout: 60000 });
    assert.ok(await page.evaluate(() => Game.aircraft.flying));
    await page.locator(".laBtn.spr").tap();
    assert.ok(await page.evaluate(() => Game.ui.input.sprint));
    await page.locator(".laBtn.aim").tap();
    assert.ok(await page.evaluate(() => Game.ui.input.aim && !Game.ui.input.sprint));
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      Game.aircraft.update(0.05);
    });
    assert.ok(await page.evaluate(() => !Game.ui.input.aim));
    await page.getByRole("button", { name: "MISSILE", exact: true }).tap();
    assert.equal(
      await page.evaluate(() => {
        Game.aircraft.update(0.05);
        return Game.aircraft.missiles;
      }),
      2,
    );
    assert.deepEqual(errors, []);
    console.log("Mobile controls passed");
  } finally {
    await browser.close();
  }
})();
