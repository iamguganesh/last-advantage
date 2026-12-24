/* minimap.js — MINIMAP (always on in first person) and FULL MAP (press M, or the MAP button on phones).
   The map picture is painted once from the real terrain (a few frames after the game starts): shaded hills, canyon, salt flat at the
   Team B base, edge walls, all roads (Game.roads.paths) and every building (Game.buildings.list).
   MINIMAP : round, bottom-left (top-centre on phones). The map turns so that the way you look is always UP. Shows about 120 m around
             you, an arrow for you, an N for north, and pins for your camp, the Team B base and the resource site.
             Pins that are far away stick to the edge of the circle and point the way. Under it: grid cell and place name.
   FULL MAP: north is up, grid A-J (west to east) and 1-10 (south to north) like Game.places.cellAt, all place names, your arrow.
             Tap or click it, or press M again, to close.
   Only enemies currently marked in view appear on the small map. The Team B base pin is on for testing: set SHOW_BASE_B = false for real matches.
   RESOURCE SITE: when resources.js picks the site of the match it should set  Game.resources.site = { x, z, name }  and the pin appears. */
Game.minimap = (function () {
  const HALF = Game.config.map.half, SIZE = Game.config.map.size, N = 512, MPP = SIZE / N;
  const VIEW_R = 120, SHOW_BASE_B = true, ROWS = 32, MS = 176;
  const U = Game.utils;
  let preview=false, legend, mapSize;
  let base = null, H = null, row = 0, ready = false;
  let wrap = null, mini = null, mctx = null, label = null, overlay = null, full = null, fctx = null, fullOpen = false, lastLabel = "";
  const px = (x) => (x + HALF) / MPP, py = (z) => (HALF - z) / MPP;     // world metres -> map picture pixels (north is up)

  function init() {
    base = document.createElement("canvas"); base.width = base.height = N;
    H = new Float32Array(N * N);
    const touch = !!(Game.ui && Game.ui.touch);

    wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;z-index:19;display:none;pointer-events:none;text-align:center;font:11px sans-serif;color:#fff;text-shadow:0 1px 2px #000;" +
    (touch ? "left:clamp(170px,30vw,calc(100vw - 318px));top:6px;transform:translateX(-50%);" : "left:16px;bottom:56px;");
    mini = document.createElement("canvas"); mini.width = mini.height = MS; mctx = mini.getContext("2d");
    const css = touch ? 86 : MS;
    mini.style.cssText = "width:" + css + "px;height:" + css + "px;border-radius:50%;border:2px solid rgba(255,255,255,.7);background:#222;box-shadow:0 0 8px #000";
    label = document.createElement("div");
    wrap.appendChild(mini); wrap.appendChild(label); document.body.appendChild(wrap);

    overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:22;display:none;background:rgba(0,0,0,.6);align-items:center;justify-content:center;flex-direction:column;" +
                            "font:13px sans-serif;color:#fff";
    full = document.createElement("canvas"); fctx = full.getContext("2d");
    full.style.cssText = "border:2px solid rgba(255,255,255,.8);box-shadow:0 0 20px #000";
    overlay.style.cssText+=";background:#090f13eb;flex-direction:row;gap:4vw;z-index:60";
    full.style.cssText="border:1px solid #d8b784;box-shadow:0 12px 40px #0009";
    legend=document.createElement("aside");
    legend.style.cssText="font:600 clamp(11px,2.5vh,16px)/1.7 Tektur,sans-serif;width:min(29vw,270px)";
    const tip=document.createElement("button");
    tip.textContent="CLOSE";
    tip.style.cssText="margin-top:2vh;padding:12px 18px;border:1px solid #ffd08988;background:#33291f;color:#ffd089;font:inherit;cursor:pointer";
    legend.innerHTML='<span style="color:#eab764;letter-spacing:.14em">TACTICAL MAP</span><h2 style="margin:0 0 3vh">DUST BASIN</h2><div style="color:#86dfff">A　Survivor camp</div><div style="color:#ff9284">B　Airfield</div><div style="color:#6bffea">H　Summit pad</div><div style="color:#ffda69">R　Supply depot</div><div id="rideKey" style="color:#a5e4a0">D　Nearest bike</div><div style="margin-top:3vh;color:#cabda7">1 square = 150 m</div>';
    const screenButton=document.createElement("button");
    screenButton.id="mapScreen";
    screenButton.dataset.screen="";
    screenButton.textContent="FULLSCREEN";
    legend.append(tip,screenButton);
    document.getElementById("recon").onclick=()=>openFull(true);
    overlay.addEventListener("click",e=>{if(e.target!==screenButton)closeFull();});
    overlay.appendChild(full); overlay.appendChild(legend); document.body.appendChild(overlay);


    window.addEventListener("resize",()=>{if(fullOpen)openFull(preview);});
    window.addEventListener("keydown", (e) => {
      if(fullOpen && (e.code==="Escape"||e.code==="KeyM")&&!e.repeat){closeFull();return;}
      if (e.code === "KeyM" && !e.repeat && Game.player && Game.player.active) toggleFull();
    });
  }

  // ---------- painting the map picture (spread over several frames so the game starts fast) ----------
  function generate() {
    const end = Math.min(N, row + ROWS);
    for (; row < end; row++)
      for (let i = 0; i < N; i++) H[row * N + i] = Game.world.heightAt(-HALF + (i + 0.5) * MPP, HALF - (row + 0.5) * MPP);
    if (row >= N) {
      paint(); ready=true;
      const overview=document.getElementById("survey").getContext("2d");
      overview.drawImage(base,56,113,400,286,0,0,210,150);
      document.getElementById("recon").disabled=false;
    }
  }

  function paint() {
    const ctx = base.getContext("2d"), img = ctx.createImageData(N, N), W = Game.world, S = SIZE / 2000, K = Math.min(1, S), B = W.teamBBase;
    const SAND = [0.88, 0.76, 0.58], ROCK = [0.62, 0.40, 0.28], HIGH = [0.68, 0.46, 0.32], RIVER = [0.66, 0.55, 0.42], SALT = [0.93, 0.91, 0.85], WALL = [0.35, 0.26, 0.20];
    const random=U.rng(455);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const h = H[y * N + x];
      const hl = H[y * N + Math.max(0, x - 1)], hr = H[y * N + Math.min(N - 1, x + 1)], hu = H[Math.max(0, y - 1) * N + x], hd = H[Math.min(N - 1, y + 1) * N + x];
      const contour=Math.floor(h/12)!==Math.floor(hr/12)||Math.floor(h/12)!==Math.floor(hd/12);
      const shade = Math.max(.48,Math.min(1.3,.94+random()*.08-((hl-hr)+(hu-hd))*.104))*(contour?.78:1);          // light from the north-west
      const wx = -HALF + (x + 0.5) * MPP, wz = HALF - (y + 0.5) * MPP, slope = Math.hypot(hr - hl, hd - hu) / (2 * MPP);
      let c = U.mixColor(SAND, HIGH, U.smoothstep(10, 90, h) * 0.7);
      const rock = U.smoothstep(0.12, 0.4, slope);
      c = U.mixColor(c, ROCK, rock);
      c = U.mixColor(c, RIVER, 1 - U.smoothstep(15 * S, 70 * S, Math.abs(wz - W.canyonZ(wx))));
      c = U.mixColor(c, SALT, (1 - U.smoothstep(150 * K, 260 * K, Math.hypot(wx - B.x, wz - B.z))) * (1 - rock));
      c = U.mixColor(c, WALL, U.smoothstep(HALF - 170 * K, HALF - 20 * K, Math.max(Math.abs(wx), Math.abs(wz))) * 0.8);
      const o = (y * N + x) * 4;
      img.data[o] = Math.min(255, c[0] * shade * 255); img.data[o + 1] = Math.min(255, c[1] * shade * 255); img.data[o + 2] = Math.min(255, c[2] * shade * 255); img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const stripX=px(B.x-150),stripY=py(B.z);
    ctx.fillStyle="#484847";ctx.fillRect(stripX,stripY-4,300/MPP,8);
    ctx.fillStyle="#eee2be";
    for(let i=3;i<300/MPP;i+=6)ctx.fillRect(stripX+i,stripY,3,1);

    if (Game.roads && Game.roads.ready()) {                                                     // roads
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      for (const path of Game.roads.paths) {
        ctx.beginPath();
        path.pts.forEach((p, i) => { if (i === 0) ctx.moveTo(px(p.x), py(p.z)); else ctx.lineTo(px(p.x), py(p.z)); });
        ctx.strokeStyle="#4a3e31";ctx.lineWidth=path.kind==="road"?3:1.35;ctx.stroke();
        if(path.kind==="road"){ctx.strokeStyle="#fbe8b7";ctx.lineWidth=1.35;ctx.stroke();}
      }
    }
    if (Game.buildings) for (const b of Game.buildings.list) {                                  // buildings (red roofs, grey ruins)
      const sp = b.spec, cs = Math.cos(sp.yaw || 0), sn = Math.sin(sp.yaw || 0);
      ctx.beginPath();
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((q, i) => {
        const lx = q[0] * sp.w / 2, lz = q[1] * sp.d / 2, wx = sp.x + lx * cs + lz * sn, wz = sp.z - lx * sn + lz * cs;
        if (i === 0) ctx.moveTo(px(wx), py(wz)); else ctx.lineTo(px(wx), py(wz));
      });
      ctx.closePath(); ctx.fillStyle = b.hasRoof ? "#8a3a2a" : "#6b5f52"; ctx.fill();
    }
  }

  // ---------- pins ----------
  function pins() {
    const W = Game.world, out = [{ x: W.teamASpawn.x, z: W.teamASpawn.z, color: "#3df", letter: "A" }];
    const cam=Game.scene.activeCamera;
    if(!preview && cam && !Game.aircraft.flying && !Game.bike.riding){
      const n=Game.bike.nearest(cam.position.x,cam.position.z);
      if(n.bike)out.push({x:n.bike.s.x,z:n.bike.s.z,color:"#7ffa93",letter:"D"});
    }
    out.push({...W.summit,color:"#5dffec",letter:"H"});
    if (SHOW_BASE_B) out.push({ x: W.teamBBase.x, z: W.teamBBase.z, color: "#f44", letter: "B" });
    const r = Game.resources && Game.resources.site;
    if (r) out.push({ x: r.x, z: r.z, color: "#fd2", letter: "R" });
    return out;
  }
  function dot(c, x, y, r, color) {
    c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fillStyle = color; c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#000"; c.stroke();
  }

  // ---------- the minimap ----------
  function drawMini(cam) {
    const R = MS / 2, yaw = cam.rotation.y, ppx = px(cam.position.x), ppy = py(cam.position.z), sc = (R - 2) / (VIEW_R / MPP), c = mctx;
    c.clearRect(0, 0, MS, MS);
    c.save(); c.beginPath(); c.arc(R, R, R - 1, 0, 6.2832); c.clip();
    c.fillStyle = "#2a2219"; c.fillRect(0, 0, MS, MS);
    c.translate(R, R); c.rotate(-yaw); c.scale(sc, sc); c.drawImage(base, -ppx, -ppy);        // the map turns, you stay in the middle
    c.restore();
    const ca = Math.cos(-yaw), sa = Math.sin(-yaw), lim = R - 9;
    for (const p of pins()) {
      const dx = (px(p.x) - ppx) * sc, dy = (py(p.z) - ppy) * sc;
      let sx = dx * ca - dy * sa, sy = dx * sa + dy * ca;
      const d = Math.hypot(sx, sy), far = d > lim;
      if (far) { sx *= lim / d; sy *= lim / d; }
      dot(c,R+sx,R+sy,p.letter==="H"?10:far?4:5.5,p.color);
      if(p.letter==="H"){
        c.font="bold 15px sans-serif"; c.textAlign="center";c.textBaseline="middle";c.fillStyle="#112128";
        c.fillText("H",R+sx,R+sy);
      }
    }
    for(const {head} of Game.contacts.visible){
      const dx=(px(head.x)-ppx)*sc,dy=(py(head.z)-ppy)*sc;
      if(Math.hypot(dx,dy)<lim)dot(c,R+dx*ca-dy*sa,R+dx*sa+dy*ca,5,"#ff4328");
    }
    c.save(); c.translate(R, R);                                                              // you: an arrow pointing up
    c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 7); c.lineTo(0, 3.5); c.lineTo(-6, 7); c.closePath();
    c.fillStyle = "#fff"; c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#000"; c.stroke(); c.restore();
    c.font = "bold 12px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";          // north
    c.lineWidth = 3; c.strokeStyle = "#000"; c.fillStyle = "#f55";
    const nx = R - (R - 11) * Math.sin(yaw), ny = R - (R - 11) * Math.cos(yaw);
    c.strokeText("N", nx, ny); c.fillText("N", nx, ny);
  }

  // ---------- the full map ----------
  function drawFull(cam) {
    const S = mapSize, f = fctx, cell = S / 10, W = Game.world;
    f.clearRect(0, 0, S, S); f.drawImage(base, 0, 0, S, S);
    f.strokeStyle = "rgba(0,0,0,.28)"; f.lineWidth = 1;
    for (let i = 1; i < 10; i++) { f.beginPath(); f.moveTo(i * cell, 0); f.lineTo(i * cell, S); f.moveTo(0, i * cell); f.lineTo(S, i * cell); f.stroke(); }
    f.font = "bold 12px sans-serif"; f.textAlign = "center"; f.textBaseline = "middle"; f.fillStyle = "rgba(255,255,255,.9)"; f.strokeStyle = "rgba(0,0,0,.8)"; f.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const a = "ABCDEFGHIJ"[i], b = String(10 - i);
      f.strokeText(a, (i + 0.5) * cell, 10); f.fillText(a, (i + 0.5) * cell, 10);
      f.strokeText(b, 10, (i + 0.5) * cell); f.fillText(b, 10, (i + 0.5) * cell);
    }
    const hideSites = new Set(W.sites.map((s) => s.name)), r = Game.resources && Game.resources.site;
    f.font = "bold 10px sans-serif"; f.lineWidth = 3;
    const labels=[];
    for (const p of Game.places.list()) {
      if (hideSites.has(p.name) && !(r && r.name === p.name)) continue;
      if (p.name === "Team B base" && !SHOW_BASE_B) continue;
      const x = (p.x + HALF) / SIZE * S, y = (HALF - p.z) / SIZE * S;
      const w=f.measureText(p.name).width/2+3;
      const cx=Math.max(w+12,Math.min(S-w-3,x));
      if(labels.some(r=>Math.abs(r.x-cx)<r.w+w&&Math.abs(r.y-y)<13))continue;
      labels.push({x:cx,y,w});
      f.strokeText(p.name,cx,y+12); f.fillText(p.name,cx,y+12);
    }
    for (const p of pins()) {
      const x = (p.x + HALF) / SIZE * S, y = (HALF - p.z) / SIZE * S;
      dot(f, x, y, 8, p.color);
      f.fillStyle = "#000"; f.font = "bold 10px sans-serif"; f.fillText(p.letter, x, y + 0.5); f.fillStyle = "rgba(255,255,255,.9)";
    }
    if(!preview){
    const x = (cam.position.x + HALF) / SIZE * S, y = (HALF - cam.position.z) / SIZE * S;       // you
    f.save(); f.translate(x, y); f.rotate(cam.rotation.y);
    f.beginPath(); f.moveTo(0, -10); f.lineTo(7, 8); f.lineTo(0, 4); f.lineTo(-7, 8); f.closePath();
    f.fillStyle = "#fff"; f.fill(); f.lineWidth = 2; f.strokeStyle = "#000"; f.stroke(); f.restore();
    }
    f.font = "bold 14px sans-serif"; f.fillStyle = "#f55"; f.strokeStyle = "#000"; f.lineWidth = 3; f.strokeText("N", S - 14, 16); f.fillText("N", S - 14, 16);
  }

  function openFull(beforeMatch=false) {
    if(!ready)return;
    preview=beforeMatch;
    document.getElementById("rideKey").hidden=preview;
    mapSize=Math.floor(Math.min(innerWidth*.61,innerHeight*.89));
    const scale=Math.min(2,devicePixelRatio||1);
    full.width=full.height=Math.round(mapSize*scale);
    full.style.width=full.style.height=mapSize+"px";
    fctx.setTransform(scale,0,0,scale,0,0);
    overlay.style.display="flex"; fullOpen=true;
    drawFull(Game.scene.activeCamera);
    legend.querySelector("button").focus({preventScroll:true});
  }
  function closeFull() {
    overlay.style.display="none";fullOpen=false;
    if(preview)document.getElementById("recon").focus();
    preview=false;
  }
  function toggleFull() { fullOpen ? closeFull() : openFull(); }

  function update() {
    if (!base) return;
    if (!ready) generate();
    const P = Game.player, act = !!(P && P.active);
    wrap.style.display = act && ready && (!Game.ui.touch || innerWidth>535) ? "block" : "none";
    if (!act) { if (fullOpen && !preview) closeFull(); return; }
    if (!ready) return;
    const cam = Game.scene.activeCamera;

    const text = Game.places.cellAt(cam.position.x, cam.position.z) + "  " + (Game.places.nameAt(cam.position.x, cam.position.z) || "open desert");
    if (text !== lastLabel) { label.textContent = text; lastLabel = text; }
    if (fullOpen) drawFull(cam);
  }

  function refreshContacts(){
    if(ready && Game.player.active && wrap.style.display!=="none")drawMini(Game.scene.activeCamera);
  }
  return { init, update, refreshContacts, toggleFull, openFull, closeFull };
})();
