/* ui.js — ON-SCREEN DISPLAY AND TOUCH BUTTONS.
   HUD (first person only): crosshair (opens when you move/shoot), hit marker, ammo, health, team counts, toast messages.
   TOUCH (phones/tablets only): left joystick, drag the right side to look, and buttons:
     FIRE, JUMP, SIT (crouch toggle), AIM (zoom toggle), SPRINT (toggle, left), WEAPON (draw/holster), BIKE, USE (interact), MAP (back to viewer).
   Other files read Game.ui.input (player.js) and call Game.ui.toast / setHealth / setTeamInfo / hitMarker. */
Game.ui = (function () {
  const input = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, fire: false, aim: false, sprint: false };
  const touch = !!Game.device.mobile || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  let hud = null, touchUI = null, brief = null, xhair = null, ammoNum = null, ammoSub = null, healthFill = null, healthNum = null;
  let teamEl = null, toastEl = null, promptEl = null, bannerEl = null, dmgEl = null, bannerT = 0, dmgT = 0, hitEl = null, joyBase = null, joyKnob = null;
  let shown = false, gap = 8, toastT = 0, hitT = 0, health = 100, teamA = null, teamB = null, lastAmmo = "", lastSub = "";

  const CSS = `
  .contact{position:absolute;left:-8px;top:-10px;width:16px;height:10px;pointer-events:none;
    background:#300f0a;clip-path:polygon(0 0,50% 19%,100% 0,100% 41%,50% 100%,0 41%)}
  .contact:before{content:"";position:absolute;inset:1px 2px 2px;background:#ff4a31;clip-path:inherit}
  .contact:after{content:"";position:absolute;inset:1px 3px 5px;background:#ffceb3;clip-path:inherit}
  #laHud{position:fixed;inset:0;z-index:20;pointer-events:none;display:none;font-family:sans-serif;color:#fff;text-shadow:0 1px 3px #000}
  #laXhair{position:absolute;left:50%;top:50%;width:0;height:0}
  #laXhair i{position:absolute;background:#fff;box-shadow:0 0 2px #000;opacity:.9}
  #laXhair .t{left:-1px;top:calc(-1 * var(--g) - 9px);width:2px;height:9px}
  #laXhair .b{left:-1px;top:var(--g);width:2px;height:9px}
  #laXhair .l{top:-1px;left:calc(-1 * var(--g) - 9px);width:9px;height:2px}
  #laXhair .r{top:-1px;left:var(--g);width:9px;height:2px}
  #laHit{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;opacity:0;transition:opacity .15s}
  #laHit::before,#laHit::after{content:"";position:absolute;left:12px;top:-4px;width:2px;height:34px;background:#f55;transform:rotate(45deg)}
  #laHit::after{transform:rotate(-45deg)}
  #laHealth{position:absolute;left:18px;bottom:16px;width:210px;font-size:13px}
  #laHealth .bar{height:10px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.5);border-radius:5px;overflow:hidden;margin-bottom:3px}
  #laHealth .fill{height:100%;width:100%;background:#5c5;transition:width .2s}
  #laAmmo{position:absolute;right:20px;bottom:14px;text-align:right}
  #laAmmo b{display:block;font-size:44px;line-height:1}
  #laAmmo small{font-size:12px;opacity:.85}
  #laTeam{position:absolute;right:16px;top:12px;font-size:13px;text-align:right;line-height:1.5;background:rgba(0,0,0,.4);padding:5px 10px;border-radius:6px}
  #laToast{position:absolute;left:50%;bottom:90px;transform:translateX(-50%);background:rgba(0,0,0,.65);padding:6px 14px;border-radius:6px;font-size:14px;opacity:0;transition:opacity .2s;white-space:nowrap}
  #laBanner{position:absolute;left:50%;top:26%;transform:translateX(-50%);font:800 34px sans-serif;letter-spacing:2px;text-align:center;opacity:0;transition:opacity .3s;white-space:nowrap}
  #laDmg{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse at center,rgba(200,0,0,0) 45%,rgba(200,0,0,.75) 100%)}
  body.laTouch #laBanner{font-size:24px}
  #laPrompt{position:absolute;left:50%;bottom:130px;transform:translateX(-50%);background:rgba(0,0,0,.7);padding:7px 16px;border-radius:6px;font-size:15px;display:none;white-space:nowrap}
  body.laTouch #laHealth{top:12px;bottom:auto;left:12px;width:150px}
  body.laTouch #laTeam{right:auto;left:12px;top:44px}
  body.laTouch #laAmmo{top:64px;bottom:auto;right:14px}
  body.laTouch #laAmmo b{font-size:30px}
  body.laTouch #laToast{bottom:auto;top:12px}
  #laTouch{position:fixed;inset:0;z-index:21;pointer-events:none;display:none}
  .laPad{position:fixed;inset:0;pointer-events:auto;touch-action:none;z-index:1}
  .laZone{position:fixed;left:0;bottom:0;width:42%;height:70%;pointer-events:auto;touch-action:none;z-index:2}
  .laJoy{position:fixed;left:30px;bottom:40px;width:120px;height:120px;border-radius:50%;border:2px solid rgba(255,255,255,.4);background:rgba(255,255,255,.08);pointer-events:none;z-index:2}
  .laKnob{position:absolute;left:35px;top:35px;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.5)}
  .laBtn{position:fixed;border-radius:50%;background:rgba(255,255,255,.14);border:2px solid rgba(255,255,255,.55);color:#fff;font:700 12px sans-serif;
         display:flex;align-items:center;justify-content:center;text-align:center;pointer-events:auto;user-select:none;-webkit-user-select:none;touch-action:none;z-index:3}
  .laBtn.on{background:rgba(255,255,255,.4)} .laBtn.lock{background:rgba(255,200,60,.45);border-color:#fc4}
  .laBtn.fire{right:30px;bottom:56px;width:96px;height:96px;font-size:15px;background:rgba(255,70,50,.28);border-color:#f87}
  .laBtn.jump{right:146px;bottom:44px;width:64px;height:64px}
  .laBtn.sit{right:150px;bottom:118px;width:56px;height:56px}
  .laBtn.aim{right:34px;bottom:164px;width:56px;height:56px}
  .laBtn.spr{left:36px;bottom:178px;width:56px;height:56px}
  .laBtn.top{top:10px;width:46px;height:46px;font-size:10px}
  .laBtn.wpn{right:10px} .laBtn.bik{right:62px} .laBtn.use{right:114px} .laBtn.map{right:166px} .laBtn.mp{right:218px}
  .laBtn{box-sizing:border-box}
  #laTouch .laBtn{background-color:rgba(17,27,31,.58);text-shadow:0 1px 3px #000}
  #laTouch .laBtn:is(.on,.lock){background-color:#986022;border-color:#ffd884}
  #laTouch:not(.riding) .ride,#laTouch.riding .laBtn:not(.ride,.bik,.mp),body.onBike #laAmmo{display:none}
  #laTouch.riding .bik{right:16px;background:#843e2f}
  #laTouch.riding .mp{right:72px}
  .ride{width:65px;height:65px;bottom:24px;right:116px}
  #laTouch .gas{width:82px;height:82px;right:18px;background-color:#1b564cd9;font-size:16px}
  .ride.boost{bottom:118px;right:24px}
  .ride.rear{bottom:104px}
  .laBtn:active{background:#64857b}
  @media(max-height:440px){
    .laBtn.fire{width:78px;height:78px;bottom:16px;right:18px}
    .laBtn.jump,.laBtn.sit{right:110px;width:54px;height:54px}
    .laBtn.jump{bottom:14px}.laBtn.sit{bottom:76px}
    .laBtn.aim{bottom:106px;right:23px}
    .laBtn.spr{left:18px;bottom:136px}
    .laJoy{bottom:15px;left:18px;width:104px;height:104px}
    .laKnob{left:27px;top:27px}
    body.laTouch #laTeam{font-size:10px}
    body.laTouch #laAmmo{font-size:10px;top:58px}
  }
  body.laTouch #laToast{top:auto;bottom:17%;max-width:42vw;white-space:normal;text-align:center;font-size:12px}
  body.laTouch #laPrompt{bottom:31%;max-width:40vw;white-space:normal;text-align:center;font-size:12px}
  #laTouch .laBtn:not(.spr){translate:calc(-1 * env(safe-area-inset-right,0px)) 0}
  #laTouch :is(.spr,.laJoy),body.laTouch :is(#laHealth,#laTeam){translate:env(safe-area-inset-left,0px) 0}
  @media(max-width:700px){
    body.laTouch #laHealth{width:105px}
    body.laTouch #laAmmo small{font-size:10px}
    #laTouch .top{font-size:9px}
  }
  @media(orientation:portrait) and (max-width:540px){
    #laTouch .top{top:auto;bottom:205px}
    body.laTouch #laToast{bottom:39%;max-width:75vw}
    body.laTouch #laPrompt{bottom:48%;max-width:75vw}
    #laTouch .spr{left:14px;bottom:266px}
    #laTouch .aim{bottom:264px}
    #laTouch .jump{bottom:14px;right:124px}
    #laTouch .sit{bottom:91px;right:125px}
    #laTouch .fire{right:12px;bottom:25px}
    #laTouch .laJoy{left:8px;bottom:30px}
  }
  #laXhair.optic i{display:none}
  #laXhair.optic::after{content:"";position:absolute;left:-2px;top:-2px;width:4px;height:4px;border-radius:50%;background:#ff4322;box-shadow:0 0 4px #ff1900,0 0 1px black}
  #laHud, #laTouch .laBtn{font-family:Tektur,Arial,sans-serif}
  #laTouch .laBtn{border-width:1px;background-color:#09111599;font-size:10px;letter-spacing:.04em;
    border-color:#ffffff87;flex-direction:column;gap:3px;box-shadow:inset 0 0 0 3px #080e1159}
  #laTouch .laBtn.top{border-radius:5px;font-size:9px;box-shadow:none;background-color:#0c151acc}
  #laTouch .laBtn.fire{background:#3c2615aa;border:2px solid #ffbb64;font-size:12px}
  #laTouch .laBtn:is(.lock,.on){background-color:#835421dc;border-color:#ffc465}
  #laTouch .laBtn::before{content:"";width:22px;height:22px;background:currentColor;mask:var(--symbol) center/contain no-repeat}
  #laTouch .laBtn.top::before{width:18px;height:18px}
  #laTouch .laBtn.fire::before{width:32px;height:32px;color:#ffd78a}
  #laTouch .laBtn.ride::before,#laTouch.riding .bik::before{display:none}
  #laTouch .laBtn.ride{font-size:12px}
  #laTouch .laJoy{border:1px solid #fffc;background:radial-gradient(#15191a80,#15191a38);box-shadow:inset 0 0 0 5px #0002}
  #laTouch .laKnob{border:1px solid #fffd;box-sizing:border-box;background:#efe8d399}
  #laHud #laHealth,#laHud #laTeam,#laHud #laAmmo{box-sizing:border-box;background:#0a141cba;border-radius:3px;padding:7px 10px}
  #laHud #laHealth{display:flex;gap:8px;align-items:center;flex-direction:row-reverse;font-weight:700;letter-spacing:.04em;font-size:12px}
  #laHealth .bar{flex:1;height:6px;border:0;border-radius:1px;margin:0;background:#ffffff30}
  #laHealth .fill{background:#85dfae}
  #laHud #laTeam{display:flex;justify-content:space-between;align-items:center;gap:8px;letter-spacing:.06em;font-size:11px}
  .laTouch #laTeam{width:150px}
  #laTeam b:first-child{color:#89cfff}#laTeam b:last-child{color:#ff9682}
  #laTeam b{font-size:13px}
  #laHud #laAmmo{display:flex;align-items:center;gap:9px;flex-direction:row-reverse;max-width:206px}
  #laHud #laAmmo b{font-size:24px;color:#ffda92}
  #laHud #laAmmo small{max-width:120px;font-size:10px;font-weight:600;letter-spacing:.055em}
  #laHud #laPrompt,#laHud #laToast{font-family:Arial,sans-serif;background:#101719ca;border-left:2px solid #fcc272;border-radius:2px}
  body.laTouch #laHud #laPrompt{bottom:12%;padding:6px 12px}
  body.laTouch #laHud #laToast{bottom:22%}
  @media(max-width:700px){
    body.laTouch #laHud #laHealth,body.laTouch #laHud #laTeam{width:120px;padding:6px}
    body.laTouch #laHud #laTeam{gap:4px;font-size:9px}
    body.laTouch #laHud #laTeam b{font-size:11px}
  }
  #laPlay{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:14px 30px;font:700 18px sans-serif;background:rgba(0,0,0,.65);
          color:#fff;border:2px solid #fff;border-radius:12px;z-index:30;display:none;pointer-events:auto}`;

  function el(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // Single-colour vector marks stay legible across resolutions and button states.
  const symbols={
    fire:"M12 2a10 10 0 1 0 .001 0M12 7a5 5 0 1 0 .001 0M12 11v2M11 12h2",
    jump:"M12 20V4M5 11l7-7 7 7M4 20h16",
    sit:"M15 3a2 2 0 1 0 .001 0M14 8l-6 5 8 2-2 6M12 10l5 2 4-2M8 13l-3 5h6",
    aim:"M12 4a8 8 0 1 0 .001 0M12 1v6M12 17v6M1 12h6M17 12h6",
    spr:"M5 13l7-7 7 7M5 20l7-7 7 7",
    wpn:"M2 13h3l4-4h13v2H11l-1 2 2 4-3 1-2-4-5 3Z M13 12l2 4 3-1-2-3M7 8h4",
    bik:"M5 13a4 4 0 1 0 .001 0M19 13a4 4 0 1 0 .001 0M5 17l5-8 4 8H5M14 17l3-9M14 6h3l2 11M7 8h4",
    use:"M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7l-3 6H9l-6-8q0-3 4 0Z",
    map:"M2 12Q12-3 22 12Q12 27 2 12ZM12 9a3 3 0 1 0 .001 0",
    mp:"M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3ZM9 3v15M15 6v15"
  };
  function holdBtn(cls, label, onDown, onUp) {
    const b = el("div", "laBtn " + cls, touchUI, label);
    const path=symbols[cls.split(" ").pop()];
    if(path){
      const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="'+path+'" fill="none" stroke="white" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>';
      b.style.setProperty("--symbol",'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
    }
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} b.classList.add("on"); if (onDown) onDown(); });
    const up = () => { b.classList.remove("on"); if (onUp) onUp(); };
    b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
    return b;
  }
  function tapBtn(cls, label, fn) { return holdBtn(cls, label, fn, null); }
  function toggleBtn(cls, label, key) {
    const b = tapBtn(cls, label, () => {
      if(Game.aircraft.flying) {
        const other=key==="aim"?"sprint":"aim";
        input[other]=false;
        touchUI.querySelector(other==="aim"?".aim":".spr").classList.remove("lock");
      }
      input[key] = !input[key]; b.classList.toggle("lock", input[key]);
    });
    return b;
  }

  let clearTouch;
  function bikeMode(on){
    if(!touchUI)return;
    clearTouch();
    touchUI.classList.toggle("riding",on);
    touchUI.querySelector(".bik").textContent=on?"EXIT":"BIKE";
    document.body.classList.toggle("onBike",on);
    if(on)toast("Steer with the stick · Hold brake to reverse",2.5);
  }
  function buildTouch() {
    touchUI = el("div", null, document.body); touchUI.id = "laTouch";

    // look pad: drag anywhere on the right side
    const pad = el("div", "laPad", touchUI); let lid = null, lx = 0, ly = 0;
    pad.addEventListener("pointerdown", (e) => { lid = e.pointerId; try { pad.setPointerCapture(lid); } catch (x) {} lx = e.clientX; ly = e.clientY; });
    pad.addEventListener("pointermove", (e) => { if (e.pointerId !== lid) return; input.lookX += e.clientX - lx; input.lookY += e.clientY - ly; lx = e.clientX; ly = e.clientY; });
    const padEnd = (e) => { if (e.pointerId === lid) lid = null; };
    pad.addEventListener("pointerup", padEnd); pad.addEventListener("pointercancel", padEnd);

    // joystick
    joyBase = el("div", "laJoy", touchUI); joyKnob = el("div", "laKnob", joyBase);
    const zone = el("div", "laZone", touchUI); let jid = null;
    const joy = (e) => {
      const r = joyBase.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      if (m < 0.12) { dx = 0; dy = 0; }
      input.moveX = dx; input.moveY = -dy;
      joyKnob.style.transform = "translate(" + (dx * 35) + "px," + (dy * 35) + "px)";
    };
    const joyEnd = (e) => { if (e.pointerId !== jid) return; jid = null; input.moveX = 0; input.moveY = 0; joyKnob.style.transform = ""; };
    zone.addEventListener("pointerdown", (e) => { jid = e.pointerId; try { zone.setPointerCapture(jid); } catch (x) {} joy(e); });
    zone.addEventListener("pointermove", (e) => { if (e.pointerId === jid) joy(e); });
    zone.addEventListener("pointerup", joyEnd); zone.addEventListener("pointercancel", joyEnd);

    // Never carry touches through app switching or orientation changes.
    function cancelTouch(){
      lid=jid=null;
      for(const k of Object.keys(input))input[k]=typeof input[k]==="boolean"?false:0;
      joyKnob.style.transform="";
      touchUI.querySelectorAll(".laBtn").forEach(b=>b.classList.remove("on","lock"));
    }
    window.addEventListener("blur",cancelTouch);
    document.addEventListener("visibilitychange",cancelTouch);
    window.addEventListener("orientationchange",cancelTouch);
    clearTouch=cancelTouch;
    for(const [key,label] of [["gas","GAS"],["brake","BRAKE"],["boost","BOOST"],["rear","REAR"]]){
      input[key]=false;
      holdBtn("ride "+key,label,()=>input[key]=true,()=>input[key]=false);
    }
    // buttons
    holdBtn("fire", "FIRE", () => { input.fire = true; }, () => { input.fire = false; });
    tapBtn("jump", "JUMP", () => Game.player.jump());
    tapBtn("sit", "SIT", () => Game.player.toggleCrouch());
    toggleBtn("aim", "AIM", "aim");
    toggleBtn("spr", "SPRINT", "sprint");
    tapBtn("top wpn", "WEAPON", () => { const W = Game.weapons; if (!W || W.status().has) Game.fparms.setArmed(!Game.fparms.isArmed()); else toast("You have no weapon", 1.5); });
    tapBtn("top bik", "BIKE", () => Game.player.toggleBike());
    tapBtn("top use", "USE", () => Game.player.interact());
    if(!Game.room)tapBtn("top map", "VIEW", () => Game.player.exit());
    tapBtn("top mp", "MAP", () => { if (Game.minimap) Game.minimap.toggleFull(); });
  }

  function init() {
    el("style", null, document.head, CSS);
    if (touch) document.body.classList.add("laTouch");

    hud = el("div", null, document.body); hud.id = "laHud";
    xhair = el("div", null, hud); xhair.id = "laXhair";
    ["t", "b", "l", "r"].forEach((c) => el("i", c, xhair));
    hitEl = el("div", null, hud); hitEl.id = "laHit";
    const hp = el("div", null, hud); hp.id = "laHealth";
    const bar = el("div", "bar", hp); healthFill = el("div", "fill", bar); healthNum = el("span", null, hp, "+ 100");
    const am = el("div", null, hud); am.id = "laAmmo"; ammoNum = el("b", null, am, "--"); ammoSub = el("small", null, am, "");
    teamEl = el("div", null, hud); teamEl.id = "laTeam";
    toastEl = el("div", null, hud); toastEl.id = "laToast";
    promptEl = el("div", null, hud); promptEl.id = "laPrompt";
    bannerEl = el("div", null, hud); bannerEl.id = "laBanner";
    dmgEl = el("div", null, hud); dmgEl.id = "laDmg";
    const cfg = Game.config || {};
    teamA = cfg.teamA ? cfg.teamA.players : 20; teamB = cfg.teamB ? cfg.teamB.players : 5;
    renderTeam();

    if (touch) buildTouch();
    brief = document.getElementById("brief");
    const deploy = document.getElementById("deploy");
    deploy.disabled = false;
    deploy.textContent="DEPLOY";
    for(const button of brief.querySelectorAll("[data-team]")){
      button.disabled=!!Game.room;
      button.onclick=()=>{
        if(Game.room || Game.player.active || button.dataset.team===Game.teams.role)return;
        Game.teams.role=button.dataset.team;
        Game.bots.respawnAll();
        Game.weapons.reset();
        briefing();
      };
    }
    for(const button of brief.querySelectorAll("[data-air]")){
      button.onclick=()=>{
        if(Game.room || Game.teams.role!=="B" || Game.player.active || brief.classList.contains("viewer"))return;
        if(Game.aircraft.type!==button.dataset.air)Game.aircraft.reset(button.dataset.air);
        briefing();
      };
    }
    deploy.addEventListener("click", () => {
      deploy.blur();
      Game.player.enter();
    });
    briefing();
  }

  function briefing() {
    const team = Game.teams.role;
    document.getElementById("side").textContent = (Game.room?"ROOM "+Game.room:"SOLO") + "  /  DESERT SURVIVAL";
    for(const button of brief.querySelectorAll("[data-team]"))
      button.setAttribute("aria-pressed",String(button.dataset.team===team));
    const pick=document.getElementById("airPick");
    pick.hidden=team!=="B" || !!Game.room || brief.classList.contains("viewer");
    for(const button of pick.querySelectorAll("button"))
      button.setAttribute("aria-pressed",String(button.dataset.air===Game.aircraft.type));
    const orders=document.getElementById("orders");
    orders.hidden=!pick.hidden;
    orders.textContent = team==="A"
      ? "Five rifles for twenty survivors. Reach R for supplies and take out Team B."
      : Game.room && Game.network.guest
        ? "Defend the airfield. Cover your pilot and eliminate Team A."
        : "Reach the mountain pad at G9 to fly the "+Game.aircraft.type+". Follow the cyan H.";
  }

  function renderTeam() {
    teamEl.innerHTML="<b>A "+teamA+"</b><span>YOU · "+Game.teams.role+"</span><b>B "+teamB+"</b>";
  }
  function setTeamInfo(a, b) { teamA = a; teamB = b; if (teamEl) renderTeam(); }
  function setHealth(v) {
    health = Math.max(0, Math.min(100, v));
    healthFill.style.width = health + "%";
    healthFill.style.background = health > 50 ? "#85dfae" : health > 25 ? "#ec4" : "#e44";
    healthNum.textContent = "+ " + Math.round(health);
  }
  function toast(text, sec) { if (!toastEl) return; toastEl.textContent = text; toastEl.style.opacity = 1; toastT = sec || 2; }
  function prompt(text) {
    if (!promptEl) return;
    if(touch && text)text=text.replace("E / USE","USE");
    if (text) { if (promptEl.textContent !== text) promptEl.textContent = text; promptEl.style.display = "block"; }
    else promptEl.style.display = "none";
  }
  function banner(text, sec) { if (!bannerEl) return; bannerEl.textContent = text; bannerEl.style.opacity = 1; bannerT = sec || 3; }
  function damageFlash() { dmgT = 0.4; }
  function hitMarker() { if (!hitEl) return; hitEl.style.opacity = 1; hitT = 0.15; }

  function update(dt) {
    const P = Game.player, act = !!(P && P.active);
    if (act !== shown) {
      shown = act; hud.style.display = act ? "block" : "none";
      if (touch) touchUI.style.display = act ? "block" : "none";
      brief.hidden = act;
      if(act) {
        renderTeam();
        brief.classList.add("viewer");
        document.getElementById("deploy").textContent="RETURN";
      }
      if (!act) briefing();
      if (!act) { input.moveX = input.moveY = 0; input.fire = false; }
    }
    if (!act) return;

    const W = Game.weapons && Game.weapons.status ? Game.weapons.status() : null;
    let num = "--", sub = "";
    if (W) {
      if (!W.has) { num = "--"; sub = "Find a rifle or reach R"; }
      else { num = String(W.ammo); sub = W.armed ? (W.ammo ? "ROOK" : "REFILL AT R") : (touch?"Tap WEAPON to draw":"holstered  -  draw with F"); }
    }
    if (num !== lastAmmo) { ammoNum.textContent = num; lastAmmo = num; }
    if (sub !== lastSub) { ammoSub.textContent = sub; lastSub = sub; }
    if(Game.aircraft.flying) {
      ammoNum.textContent=String(Game.aircraft.rounds);
      ammoSub.textContent="AIRCRAFT CANNON";
      lastAmmo=lastSub="";
    }
    ammoNum.style.color = (W && W.has && W.ammo <= 5) ? "#f66" : "#fff";

    if(touch && !Game.aircraft.flying && !Game.bike.riding){
      const p=Game.scene.activeCamera.position;
      const btn=touchUI.querySelector(".bik");
      const near=Game.bike.nearest(p.x,p.z).dist<=3.6;
      btn.classList.toggle("lock",near);
      const label=near?"RIDE":"BIKE";
      if(btn.textContent!==label)btn.textContent=label;
    }
    const target = W ? W.spread : 8;
    gap += (target - gap) * Math.min(1, dt * 14);
    xhair.classList.toggle("optic",!!P.state.aiming && !Game.aircraft.flying);
    xhair.style.setProperty("--g", gap.toFixed(1) + "px");
    xhair.style.display = (!Game.bike.riding && W && W.has && W.armed) ? "block" : "none";

    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.style.opacity = 0; }
    if (hitT > 0) { hitT -= dt; if (hitT <= 0) hitEl.style.opacity = 0; }
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) bannerEl.style.opacity = 0; }
    dmgT = Math.max(0, dmgT - dt); dmgEl.style.opacity = (dmgT / 0.4).toFixed(2);
  }

  function flightMode(flying){
    if(!touchUI)return;
    clearTouch();
    touchUI.querySelector(".use").textContent=flying?"EXIT":"USE";
    for(const [key,caption] of [["spr",flying?"CLIMB":"SPRINT"],["aim",flying?"DOWN":"AIM"]]){
      const b=touchUI.querySelector("."+key);
      b.classList.remove("lock");b.textContent=caption;
    }
    for(const key of ["jump","sit","bik","wpn","map"])
      { const btn=touchUI.querySelector("."+key); if(btn)btn.style.display=flying?"none":""; }
  }
  return { bikeMode, flightMode, briefing, init, update, input, touch, toast, prompt, banner, damageFlash, setHealth, setTeamInfo, hitMarker };
})();
