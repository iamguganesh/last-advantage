// Start a static server on localhost:8090 before running this test.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
(async()=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),"la-install-"));
  const ctx=await chromium.launchPersistentContext(path.join(folder,"profile"),{
    executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--enable-unsafe-swiftshader"],
    viewport:{width:844,height:390},hasTouch:true,isMobile:true,userAgent:"Android Mobile"});
  try{
    const page=await ctx.newPage();
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.log(e.message)});
    page.on("console",m=>{if(m.type()==="error")console.log(m.text().slice(0,180))});
    await page.addInitScript(()=>Object.defineProperty(navigator,"deviceMemory",{value:3}));
    await page.goto("http://localhost:8090/",{timeout:120000});
    await page.evaluate(()=>Game.engine.stopRenderLoop());
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active,null,{timeout:60000});
    console.log("Offline worker active");
    const session=await ctx.newCDPSession(page);
    const {installabilityErrors}=await session.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors,[]);
    console.log("Chromium installability checks passed");
    await page.evaluate(()=>{for(let i=0;i<17;i++)Game.minimap.update();});
    if(process.env.LA_SCREENSHOT)await page.screenshot({path:process.env.LA_SCREENSHOT});
    const screen=page.locator("#appBar [data-screen]");
    await screen.tap();
    await page.waitForFunction(()=>!!document.fullscreenElement);
    await screen.tap();
    await page.waitForFunction(()=>!document.fullscreenElement);
    console.log("Fullscreen toggled");
    await page.evaluate(()=>{
      const event=new Event("beforeinstallprompt",{cancelable:true});
      event.prompt=async()=>{window.prompted=true};
      event.userChoice=Promise.resolve({outcome:"dismissed"});
      window.dispatchEvent(event);
    });
    await page.locator("#appBar [data-install]").tap();
    assert.ok(await page.evaluate(()=>window.prompted));
    await page.locator("#appBar [data-install]").tap();
    await page.locator("#appHelp button").tap();
    const file=path.join(folder,"Last-Advantage.zip");
    const pending=page.waitForEvent("download",{timeout:60000});
    await page.locator("#downloadGame").tap();
    await (await pending).saveAs(file);
    const list=await page.evaluate(()=>LA_BUNDLE.files);
    execFileSync("unzip",["-t",file]);
    const names=execFileSync("unzip",["-Z1",file],{encoding:"utf8"}).split("\n");
    assert.ok(list.every(name=>names.includes("Last-Advantage/"+name)));
    console.log("ZIP verified",list.length,"assets");
    await ctx.setOffline(true);
    await page.reload({timeout:120000});
    await page.evaluate(()=>Game.engine.stopRenderLoop());
    assert.ok(await page.evaluate(()=>Game.armory.ready));
    await page.locator("#deploy").tap({timeout:60000});
    await page.waitForFunction(()=>Game.player.active && !!document.fullscreenElement);
    await page.evaluate(()=>{for(let i=0;i<17;i++)Game.minimap.update();Game.minimap.openFull();});
    await page.locator("#mapScreen").tap();
    await page.waitForFunction(()=>!document.fullscreenElement);
    assert.deepEqual(errors,[]);
    console.log("Offline launch and automatic fullscreen on deploy passed");
  }finally{
    await ctx.close();
    fs.rmSync(folder,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
