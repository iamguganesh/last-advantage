/* Local squad simulation for both teams. Bots share camp pickups and depot stock
   with the player. Individual perception is sampled, but damage checks the firing lane again. */
Game.bots = (function () {
  const EYE = 1.62, MUZZLE_H = 1.25, HP = 100;
  const PATROL_R = 70, WALK = 2.6, RUN = 6.0, DETECT = 130, ALERT_RANGE = 170, SHOOT_R = 95, NEAR = 18, FOV_DOT = 0.34;
  const DMG = [7, 12], RATE = [0.45, 0.8], REACT = 0.7;
  let scene = null, rand = null, mats = null, tmpl = null, tNext = 0;
  const bots = [], tracers = [];
  let spawnedRole = null;

  const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; return d; };
  const obstacle = (m) => m.checkCollisions && m.isEnabled() && m.isVisible && !(m.metadata && m.metadata.bot);

  // Reject distant meshes before Babylon transforms a ray into each mesh's local space.
  function blockedRay(ray) {
    const a = ray.origin, end = a.add(ray.direction.scale(ray.length));
    const low = BABYLON.Vector3.Minimize(a,end), high = BABYLON.Vector3.Maximize(a,end);
    return scene.pickWithRay(ray, m => {
      if (!obstacle(m)) return false;
      const box = m.getBoundingInfo().boundingBox;
      return box.intersectsMinMax(low,high);
    }, true)?.hit;
  }

  function init(s) {
    scene = s; rand = Game.utils.rng((Game.config.seed || 7) + 500);
    const tm = new BABYLON.StandardMaterial("botTracer", scene);
    tm.emissiveColor = new BABYLON.Color3(1, 0.85, 0.4); tm.disableLighting = true; tm.fogEnabled = false;
    for (let i = 0; i < 14; i++) {
      const m = BABYLON.MeshBuilder.CreateBox("botTracerMesh", { size: 1 }, scene);
      m.material = tm; m.isPickable = false; m.setEnabled(false);
      tracers.push({ mesh: m, t: 0 });
    }
    buildTemplates();
    spawnAll();
  }

    const GP = [0.12, 1.20, 0.10], L1 = 0.31, L2 = 0.33, SHOULDER = { 1: [0.25, 1.46, 0], "-1": [-0.25, 1.46, 0] };   // rifle pivot, arm bone lengths, shoulders

  // Atlas left half is ripstop camouflage, right half plain woven webbing.
  // Solid trim samples a white patch. Each team shares one material.
  function uniform(team) {
    const tex=new BABYLON.DynamicTexture("uniform"+team,512,scene,true);
    const ctx=tex.getContext(), rng=Game.utils.rng(391);
    const colors=team==="A"
      ? ["#c6b393","#8d795e","#716551","#554c42","#d2bf9d"]
      : ["#868669","#555c44","#a19774","#353e30","#797954"];
    ctx.fillStyle="#e1d8c3"; ctx.fillRect(0,0,512,512);
    ctx.fillStyle=colors[0];ctx.fillRect(0,0,256,512);
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,256,512);ctx.clip();
    for(let i=0;i<490;i++){
      ctx.fillStyle=colors[1+Math.floor(rng()*4)];
      let x=rng()*256,y=rng()*512;
      for(let j=0;j<9;j++){
        x+=(rng()-.5)*19; y+=(rng()-.5)*13;
        ctx.fillRect(Math.floor(x/3)*3,Math.floor(y/3)*3,3+Math.floor(rng()*4)*3,3+Math.floor(rng()*3)*3);
      }
    }
    ctx.restore();
    for(let i=0;i<512;i+=3){
      ctx.fillStyle="#201c161b";ctx.fillRect(i,0,1,512);
      ctx.fillStyle="#ffffff16";ctx.fillRect(0,i,512,1);
    }
    ctx.fillStyle="#fff";ctx.fillRect(432,432,80,80);
    // Reserve a narrow strip of the unused atlas for the stitched chest tape.
    ctx.fillStyle="#292820";ctx.fillRect(268,436,154,52);
    ctx.strokeStyle="#af9a72";ctx.setLineDash([3,2]);ctx.strokeRect(271,439,148,46);
    ctx.fillStyle="#f2dfb2";ctx.font="bold 31px monospace";
    ctx.textAlign="center";ctx.fillText(team==="A" ? "DUST 02" : "ROOK 09",345,473);
    tex.update();tex.anisotropicFilteringLevel=4;
    const mat=new BABYLON.StandardMaterial("kit"+team,scene);
    mat.diffuseTexture=tex;mat.specularColor.setAll(.036);
    return mat;
  }

  function buildTemplates() {
    const MB = BABYLON.MeshBuilder, VB = BABYLON.VertexBuffer, U = Game.utils, G = {};
    const paint = (m, c, c2) => {
      const n = m.getTotalVertices(), k = 0.93 + rand() * 0.14, col = [], p = c2 ? m.getVerticesData(VB.PositionKind) : null;
      for (let i = 0; i < n; i++) {
        let r = c[0], g = c[1], b = c[2];
        if (c2) {
          const t = U.smoothstep(0.46, 0.58, U.noise((m.position.x + p[i * 3]) * 13 + (m.position.z + p[i * 3 + 2]) * 7, (m.position.y + p[i * 3 + 1]) * 13));
          r += (c2[0] - r) * t; g += (c2[1] - g) * t; b += (c2[2] - b) * t;
        }
        col.push(r * k, g * k, b * k, 1);
      }
      m.setVerticesData(VB.ColorKind, col);
      const uv=m.getVerticesData(VB.UVKind);
      const fabric=c===SUIT || c===HELMET, web=c===PACK||c===STRAP||c===VEST;
      for(let j=0;j<uv.length;j+=2){
        uv[j]=fabric ? .012+.475*uv[j] : web ? .51+.46*uv[j] : .92;
        uv[j+1]=fabric ? .02+.96*uv[j+1] : web ? .2+.78*uv[j+1] : .08;
      }
      m.setVerticesData(VB.UVKind,uv);
    };
    const put = (g, m, c, c2) => { paint(m, c, c2); (G[g] || (G[g] = [])).push(m); };
    const box = (g, c, w, h, d, x, y, z, rx) => { const m = MB.CreateBox("bt", { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); if (rx) m.rotation.x = rx; put(g, m, c); };
    const ball = (g, c, dia, sx, sy, sz, x, y, z, c2) => { const m = MB.CreateSphere("bt", { diameter: dia, segments: Game.device.tier==="high" ? 10 : 5 }, scene); m.scaling.set(sx, sy, sz); m.position.set(x, y, z); put(g, m, c, c2); };
    const cyl = (g, c, dia, len, x, y, z, rx, rz) => { const m = MB.CreateCylinder("bt", { diameter: dia, height: len, tessellation: 10 }, scene); m.rotation.set(rx || 0, 0, rz || 0); m.position.set(x, y, z); put(g, m, c); };
    const seg = (g, c, a, b, r1, r2, c2) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], hz = Math.hypot(dx, dz), len = Math.hypot(dx, dy, dz);
      const m = MB.CreateCylinder("bt", { height: len, diameterTop: r2 * 2, diameterBottom: r1 * 2, tessellation: 10 }, scene);
      m.rotation.x = Math.PI / 2; m.bakeCurrentTransformIntoVertices();
      m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      m.rotation.x = -Math.atan2(dy, hz); m.rotation.y = Math.atan2(dx, dz);
      put(g, m, c, c2);
    };
    const zseg = (g, c, len, r1, r2, c2) => {
      const m = MB.CreateCylinder("bt", { height: len, diameterTop: r2 * 2, diameterBottom: r1 * 2, tessellation: 10 }, scene);
      m.rotation.x = Math.PI / 2; m.bakeCurrentTransformIntoVertices(); m.position.z = len / 2; put(g, m, c, c2);
    };
    // full-body tactical suit palette
    const SUIT = [.95,.95,.95], CAMO = [.75,.76,.74], MASK = [0.06, 0.06, 0.07], VEST = [.56,.52,.43], STRAP = [.34,.32,.27];
    const DARK = [0.08, 0.08, 0.09], BOOT = [0.10, 0.09, 0.08], GUN = [0.10, 0.10, 0.11], POLY = [0.17, 0.17, 0.16], PACK = [.51,.48,.4];
    const RED = [0.70, 0.10, 0.08], HELMET = [.76,.76,.74], LENS = [0.05, 0.11, 0.13];

    // Contour the fabric around the body. Each row gives height, radii,
    // centre depth and seam shading. Share one UV seam down the back.
    function shell(group,material,x,rows,power=.78,steps=12){
      const positions=[],indices=[],uvs=[],normals=[],colors=[];
      const signed=v=>Math.sign(v)*Math.abs(v)**power;
      const fabric=material===SUIT || material===HELMET;
      rows.forEach(([y,w,d,z,tone=1],i)=>{
        for(let j=0;j<=steps;j++){
          const a=2*Math.PI*(j/steps-.5),u=signed(Math.sin(a)),v=signed(Math.cos(a));
          const fold=1+.022*Math.sin(4*a+i*.84);
          positions.push(x+w*u*fold,y,z+d*v*fold);
          const light=tone*(1-.12*Math.abs(u));
          colors.push(material[0]*light,material[1]*light,material[2]*light,1);
          uvs.push((fabric ? .012 : .515)+.466*j/steps,.23+.74*(y-rows[0][0])/(rows.at(-1)[0]-rows[0][0]));
          if(i&&j){
            const n=i*(steps+1)+j,k=n-steps-1;
            indices.push(k-1,n-1,k,k,n-1,n);
          }
        }
      });
      BABYLON.VertexData.ComputeNormals(positions,indices,normals);
      const m=new BABYLON.Mesh(group+" seam",scene);
      Object.assign(new BABYLON.VertexData(),{positions,indices,uvs,normals,colors}).applyToMesh(m);
      (G[group]??=[]).push(m);
    }
    for(const s of [-1,1]){
      const thigh="thigh"+s,shin="shin"+s,x=s*.107;
      shell(thigh,SUIT,x,[
        [.47,.026,.025,.07,.64],[.51,.071,.077,.069],[.55,.078,.08,.068],
        [.592,.075,.079,.06,.72],[.61,.087,.09,.057],[.635,.081,.088,.053,.79],
        [.69,.097,.102,.042],[.82,.104,.115,.022],[.904,.1,.108,.005],[.978,.083,.082,0]]);
      shell(shin,SUIT,x,[
        [.16,.048,.046,.005],[.216,.061,.063,0,.68],[.235,.078,.07,.002],
        [.25,.07,.065,.001,.78],[.274,.079,.073,.004],[.33,.072,.073,.01],
        [.395,.076,.081,.02],[.468,.067,.074,.05,.74],[.524,.068,.07,.07]]);
      shell(thigh,VEST,x,[[.474,.035,.013,.13],[.5,.063,.026,.14],[.557,.068,.029,.145],
        [.59,.046,.02,.135],[.605,.025,.008,.126]],.63,8);
      box(thigh,PACK,.04,.153,.134,s*.202,.772,.027);
      box(thigh,STRAP,.046,.043,.142,s*.205,.824,.03);
      box(thigh,VEST,.009,.057,.031,s*.231,.806,.032);
      shell(shin,BOOT,x,[[.016,.058,.139,.077],[.061,.064,.144,.078],
        [.093,.063,.125,.061],[.137,.061,.079,.016],[.19,.059,.067,.003],
        [.207,.065,.068,.003],[.22,.058,.059,0]],.65,10);
      box(shin,DARK,.12,.032,.285,x,.016,.078);
      for(let k=0;k<4;k++)box(shin,STRAP,.078,.009,.013,x,.115+.021*k,.115-.014*k,.3);
    }
    shell("uni",SUIT,0,[[.871,.152,.115,0],[.935,.194,.134,0],[1.04,.18,.12,0],
      [1.09,.166,.119,0,.68],[1.124,.185,.129,0],[1.151,.173,.121,0,.75],
      [1.29,.202,.135,.004],[1.412,.218,.139,.01],[1.48,.204,.105,0],
      [1.54,.091,.076,0]],.74,16);
    seg("uni", MASK, [0, 1.48, 0], [0, 1.61, 0.015], 0.058, 0.052);                      // neck (balaclava)
    for (const s of [1, -1]) {
      ball("uni", SUIT, 0.16, 1.02, .91, 1, s * 0.222, 1.455, 0, CAMO);                    // shoulder
      seg("uni", SUIT, [s * 0.05, 1.53, 0], [s * 0.22, 1.47, 0], 0.05, 0.06, CAMO);      // trapezius
    }
    // gear: belt, plate carrier, pouches, radio, slim pack
    box("gear", STRAP, 0.36, 0.06, 0.25, 0, 1.06, 0);
    box("gear", DARK, 0.06, 0.045, 0.02, 0, 1.06, 0.13);
    for (const s of [1, -1]) box("gear", PACK, 0.07, 0.09, 0.05, s * 0.139, 1.06, 0.119);
    box("thigh1", VEST, 0.07, 0.20, 0.10, 0.19, 0.80, 0.02);                               // thigh holster
    ball("gear", VEST, 0.36, 1.02, 1.0, 0.30, 0, 1.31, 0.125);                           // front plate
    ball("gear", VEST, 0.36, 1.02, 1.0, 0.28, 0, 1.31, -0.125);                          // back plate
    for (const s of [1, -1]) { box("gear", VEST, 0.07, 0.03, 0.27, s * 0.13, 1.53, 0); box("gear", VEST, 0.04, 0.16, 0.20, s * 0.19, 1.24, 0); }
    for (const x of [-0.11, 0, 0.11]) { box("gear", PACK, 0.08, 0.13, 0.05, x, 1.20, 0.20); box("gear", DARK, 0.06, 0.03, 0.04, x, 1.275, 0.20); }
    box("gear", DARK, 0.05, 0.13, 0.05, -0.17, 1.52, -0.03); cyl("gear", DARK, 0.012, 0.22, -0.17, 1.69, -0.03);
    box("gear", PACK, 0.26, 0.30, 0.10, 0, 1.30, -0.22);
    // Carrier webbing and stitched utility pockets follow the torso and thighs.
    box("gear",VEST,.31,.255,.069,0,1.339,.137);
    for(const s of [-1,1]){
      const x=.126*s;
      box("gear",PACK,.054,.26,.05,x,1.404,.137,-.18);
      box("gear",DARK,.052,.029,.054,x,1.445,.134);
      box("gear",STRAP,.041,.014,.06,x,1.445,.134);
      box("gear",STRAP,.048,.31,.03,x*.82,1.298,-.27);
    }
    for(let i=0;i<3;i++)box("gear",STRAP,.24,.013,.01,0,1.24+.064*i,-.277);
    for(let j=0;j<4;j++)box("gear",STRAP,.246,.017,.012,0,1.31+j*.035,.175);
    for(const x of [-.11,0,.11]){
      box("gear",STRAP,.085,.044,.012,x,1.237,.227);
      box("gear",VEST,.019,.065,.012,x,1.218,.235);
    }
    const patch=MB.CreatePlane("call sign",{width:.168,height:.053},scene);
    patch.rotation.y=Math.PI;
    patch.position.set(0,1.415,.187);
    patch.setVerticesData(VB.UVKind,[.523,.047,.824,.047,.824,.148,.523,.148]);
    patch.setVerticesData(VB.ColorKind,Array(16).fill(1));
    G.gear.push(patch);
    // arm bones: upper arm (shoulder -> elbow), forearm + glove (elbow -> hand)
    zseg("upper", SUIT, L1, 0.06, 0.047, CAMO);
    ball("upper", SUIT, 0.10, 1, 1, 2.0, 0, 0, L1 * 0.45, CAMO);                         // bicep
    ball("upper", VEST, 0.105, 1, 1, 0.9, 0, 0, L1);                                     // elbow pad
    cyl("upper", RED, .136,.067,0,0,.115,Math.PI/2);                                   // team armband
    for(const z of [.081,.149])cyl("upper",STRAP,.137,.008,0,0,z,Math.PI/2);
    zseg("fore", SUIT, L2, 0.05, 0.038, CAMO);
    ball("fore", SUIT, 0.095, 1, 1, 2.1, 0, 0, 0.10, CAMO);                              // forearm
    ball("fore", MASK, 0.10, 0.95, 0.85, 1.3, 0, 0, L2);                                 // glove
    box("fore", MASK, 0.07, 0.035, 0.06, 0, -0.02, L2 + 0.06);                           // fingers
    cyl("fore",STRAP,.093,.041,0,0,.257,Math.PI/2);
    // rifle (pivot GP)
    box("gun", GUN, 0.07, 0.10, 0.32, 0.12, 1.22, 0.28);
    box("gun", POLY, 0.07, 0.07, 0.26, 0.12, 1.21, 0.56);
    cyl("gun", GUN, 0.025, 0.22, 0.12, 1.22, 0.73, Math.PI / 2);
    cyl("gun", GUN, 0.04, 0.05, 0.12, 1.22, 0.83, Math.PI / 2);
    cyl("gun", DARK, 0.05, 0.14, 0.12, 1.30, 0.30, Math.PI / 2);
    box("gun", DARK, 0.04, 0.16, 0.06, 0.12, 1.10, 0.30, -0.2);
    box("gun", GUN, 0.04, 0.10, 0.05, 0.12, 1.13, 0.13, 0.3);
    box("gun", POLY, 0.06, 0.12, 0.20, 0.12, 1.20, 0.04);
    // Open helmet, sculpted jaw and cheekbones. Merge all features into one hit zone.
    for(let j=0;j<7;j++)box("gun",DARK,.08,.019,.018,.12,1.218,.459+.026*j);
    for(let j=0;j<9;j++)box("gun",POLY,.046,.009,.014,.12,1.274,.16+.029*j);
    const skin = [0.68,0.43,0.29], beard = [0.24,0.15,0.11];
    cyl("head", STRAP, .145,.12,0,1.54,0);
    // Continuous elliptical cross sections from chin to crown, with a flatter face.
    const rings = [
      // height, half-width, front, back
      [1.548,.024,.079,.045], [1.559,.048,.099,-.009],
      [1.58,.066,.106,-.048], [1.609,.073,.11,-.068],
      [1.64,.081,.105,-.089], [1.653,.085,.103,-.094],
      [1.674,.086,.096,-.099], [1.69,.088,.103,-.103],
      [1.735,.087,.094,-.1], [1.78,.062,.067,-.076], [1.797,.001,0,-.002]
    ];
    const face = new BABYLON.Mesh("face",scene), data = new BABYLON.VertexData();
    const positions = [], indices = [], colors = [], normals = [];
    const sides = 24;
    rings.forEach(([y,w,front,back],row) => {
      for (let j=0;j<sides;j++) {
        const angle = j*2*Math.PI/sides, x = Math.sin(angle), z = Math.cos(angle);
        const depth = z>0 ? Math.pow(z,.62) : z;
        positions.push(w*x,y,(front+back+(front-back)*depth)*.5);
        const stubble = y < 1.59 || (Math.abs(x)>.69 && y<1.63);
        colors.push(...(stubble ? [.32,.21,.15] : skin),1);
        if (!row) continue;
        const i = (row-1)*sides+j, next = (row-1)*sides+(j+1)%sides;
        indices.push(i,i+sides,next,next,i+sides,next+sides);
      }
    });
    BABYLON.VertexData.ComputeNormals(positions,indices,normals);
    data.uvs = Array.from({length:rings.length*sides},()=>[.92,.08]).flat();
    Object.assign(data,{positions,indices,normals,colors});
    data.applyToMesh(face);
    G.head.push(face);
    seg("head",skin,[0,1.637,.115],[0,1.682,.096],.011,.006);
    ball("head",skin,.024,1.13,.73,.8,0,1.638,.118);
    ball("head", [.35,.16,.12],.04,1.06,.16,.21,0,1.608,.109);
    for (const side of [-1,1]) {
      ball("head",[.83,.77,.68],.03,1,.47,.51,side*.035,1.674,.09);
      ball("head",DARK,.012,1,1,.7,side*.035,1.674,.097);
      box("head",beard,.044,.009,.014,side*.037,1.69,.095);
      cyl("head",DARK,.074,.04,side*.104,1.66,-.006,0,Math.PI/2);
      seg("head",STRAP,[side*.096,1.65,.018],[side*.055,1.56,.066],.009,.008);
    }
    shell("head",HELMET,0,[
      [1.703,.121,.14,-.004,.64],[1.719,.126,.146,-.006],[1.745,.125,.14,-.009],
      [1.784,.115,.131,-.011],[1.815,.091,.104,-.014],[1.837,.053,.07,-.017],
      [1.844,0,0,-.017]],.85,18);
    // Layered ear protection, accessory rails and helmet mounting bracket.
    for(const s of [-1,1]){
      cyl("head",STRAP,.061,.013,s*.126,1.657,-.008,0,Math.PI/2);
      cyl("head",DARK,.037,.015,s*.133,1.657,-.008,0,Math.PI/2);
      for(let j=0;j<3;j++)box("head",PACK,.008,.01,.016,s*.137,1.736,.029-.024*j);
      seg("head",STRAP,[s*.105,1.76,.052],[s*.046,1.815,.079],.008,.008);
    }
    box("head",STRAP,.039,.033,.012,0,1.751,.139);
    box("head",MASK,.022,.02,.006,0,1.751,.146);
    shell("gear",PACK,0,[[1.465,.144,.134,.003,.6],[1.49,.152,.139,0],
      [1.503,.134,.129,0,.7],[1.521,.138,.127,0],[1.55,.109,.104,0,.73],
      [1.563,.098,.096,0]],.87,14);
    // Alternate face wrap for operators. Keep the head hit volume attached to its pivot.
    shell("wrap",STRAP,0,[[1.524,.087,.088,.008],[1.55,.097,.102,.009],
      [1.57,.091,.106,.013,.72],[1.583,.095,.108,.012],[1.604,.085,.112,.016,.82],
      [1.627,.087,.116,.017],[1.649,.082,.109,.014]],.9,16);
    for(let j=-2;j<=2;j++)box("wrap",DARK,.004,.018,.007,j*.009,1.617,.131);

    ball("head",STRAP,.25,1,.12,1.16,0,1.711,.006);
    box("head",DARK,.054,.048,.034,0,1.751,.121);

    // Protective glasses, side rails, headset and chin strap.
    for(const s of [-1,1]){
      ball("head",DARK,.096,1,.63,.43,.047*s,1.671,.089);
      ball("head",LENS,.086,1,.55,.43,.047*s,1.672,.097);
      box("head",[.39,.48,.46],.043,.004,.005,.045*s,1.68,.114);
      box("head",STRAP,.029,.04,.126,s*.114,1.732,0);
      box("head",MASK,.019,.025,.084,s*.126,1.737,0);
      seg("head",MASK,[s*.09,1.676,.08],[s*.095,1.68,-.04],.009,.009);
    }
    box("head",DARK,.033,.01,.014,0,1.675,.103);
    seg("head",DARK,[.112,1.639,.01],[.049,1.604,.116],.004,.004);
    box("head",MASK,.034,.017,.018,.041,1.604,.119);
    mats={A:uniform("A"),B:uniform("B")};
    const mat=mats.A;
    mat.diffuseColor = new BABYLON.Color3(1, 1, 1); mat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
    const done = (k, o) => {
      G[k].forEach((m) => m.computeWorldMatrix(true));
      const m = BABYLON.Mesh.MergeMeshes(G[k], true, true);
      m.material = mat; m.name = "bot" + k; m.setEnabled(false);
      if (o) m.bakeTransformIntoVertices(BABYLON.Matrix.Translation(-o[0], -o[1], -o[2]));
      return m;
    };
    tmpl = { uni: done("uni"), gear: done("gear"), head: done("head"), gun: done("gun", GP), upper: done("upper"), fore: done("fore") };
    const wrap=done("wrap");
    tmpl.masked=BABYLON.Mesh.MergeMeshes([tmpl.head,wrap],false,true);
    tmpl.masked.material=mat;
    tmpl.masked.setEnabled(false);
    wrap.dispose();
    tmpl.blueArm = tmpl.upper.clone("blueArm");
    tmpl.blueArm.makeGeometryUnique();
    const blue = tmpl.blueArm.getVerticesData(VB.ColorKind);
    for (let i=0;i<blue.length;i+=4) {
      if (blue[i]>.5 && blue[i+1]<.2) { blue[i]=.08; blue[i+1]=.29; blue[i+2]=.75; }
    }
    tmpl.blueArm.setVerticesData(VB.ColorKind,blue);
    tmpl.blueArm.setEnabled(false);
    for (const s of [1, -1]) { tmpl["thigh" + s] = done("thigh" + s, [s * 0.10, 0.96, 0]); tmpl["shin" + s] = done("shin" + s, [s * 0.11, 0.53, 0.07]); }
  }

    function makeBot(i, x, z, team) {
    const root = new BABYLON.TransformNode("bot" + i, scene);
    const b = { id: i, team, tgt: null, role: (() => { const q = rand(); return q < 0.5 ? "rusher" : q < 0.8 ? "flanker" : "holder"; })(), stance: "stand", cr: 0, pr: 0,  driver: rand() < 0.4, bike: null, bikeTarget: null, root, meshes: [], hp: HP, dead: false, deadT: 0, state: "patrol", x, z, y: Game.world.heightAt(x, z), yaw: rand() * 6.283,
                wp: null, wpT: 0, wait: rand() * 3, stuck: 0, moving: false, walkDir: 0, avoidT: 0, avoidSign: 1, obsT: 0, blocked: false,
                sightT: rand() * 0.3, sees: false, alert: 0, lastSeen: null, lostT: 0, searchT: 0, react: 0, cd: 1, strafe: 1, strafeT: 0, t: rand() * 6,
                spd: 0, vs: 0, ph: rand() * 6.283, aim: 0, bob: 0, legs: [], arms: [], gun: null };
    const add = (k, parent, isHead) => {
      const m = tmpl[k].clone("bot" + k + i, parent);
      m.setEnabled(true); m.isVisible = true; m.isPickable = true;
      m.material=mats[team];
      m.metadata = { bot: true, soldier:b, onHit: (dmg, pt) => hit(b, dmg * (isHead ? 2 : 1), pt) };
      b.meshes.push(m); return m;
    };
    add("uni",root);add("gear",root);b.head=add(team==="B" || i%3===0 ? "masked" : "head",root,true);
    b.head.setPivotPoint(new BABYLON.Vector3(0,1.55,0));
    b.gun = add("gun", root);
    Game.armory.equip(b.gun);
    b.hasGun = team === "B";
    b.ammo = b.hasGun ? Game.config.teamB.gunRounds : 0;
    b.gun.setEnabled(b.hasGun);
    root.position.set(x,b.y,z);
    for (const s of [1, -1]) {
      const th = add("thigh" + s, root); th.position.set(s * 0.10, 0.96, 0);
      const sh = add("shin" + s, th); sh.position.set(s * 0.01, -0.43, 0.07);
      b.legs.push({ th, sh, s });
      b.arms.push({ up: add(team === "A" ? "blueArm" : "upper", root), fo: add("fore", root), s });
    }
    animate(b,0);
    bots.push(b);
    return b;
  }

    function spawnAll() {
    const W = Game.world, C = Game.config, role = (Game.teams && Game.teams.role) || "A";
    spawnedRole = role;
    const nA = C.teamA.players - (role === "A" ? 1 : 0), nB = C.teamB.players - (role === "B" ? 1 : 0);
    let id = 0;
    const ring = (team, base, n) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rand(), r = 12 + rand() * 33;
        makeBot(id++, base.x + Math.cos(a) * r, base.z + Math.sin(a) * r, team);
      }
    };
    ring("A", W.teamASpawn, nA); ring("B", W.teamBBase, nB);
    console.log("[Last Advantage] bots: " + nA + " Team A + " + nB + " Team B");
  }

    function respawnAll() {
    for (const b of bots) { b.meshes.forEach((m) => m.dispose()); b.root.dispose(); }
    bots.length = 0;
    if (Game.bike) { Game.bike.list.forEach((k) => { k.botRider = null; }); if (Game.bike.respawn && !Game.bike.riding) Game.bike.respawn(); }
    spawnAll();
  }

  function targetPos() {
    const P = Game.player;
    if (!P || !P.active || P.dead) return null;
    return scene.activeCamera.position;
  }

  // can the bot see this point? terrain is checked by stepping along the line (cheap), buildings and rocks with one ray
  function clearLine(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz), steps = Math.ceil(d / 5);
    for (let i = 1; i < steps; i++) {
      const t = i / steps, x = ax + dx * t, y = ay + dy * t, z = az + dz * t;
      if (Game.world.heightAt(x, z) > y - 0.1) return false;
    }
    return !blockedRay(new BABYLON.Ray(new BABYLON.Vector3(ax, ay, az), new BABYLON.Vector3(dx / d, dy / d, dz / d), d));
  }

  function canSee(b, tp) {
    if (!tp) return false;
    const dx = tp.x - b.x, dz = tp.z - b.z, d = Math.hypot(dx, dz);
    if (d > (b.alert > 0 ? ALERT_RANGE : DETECT)) return false;
    if (!(b.alert > 0 || d < NEAR) && (Math.sin(b.yaw) * dx + Math.cos(b.yaw) * dz) / Math.max(d, 1e-3) < FOV_DOT) return false;
    return clearLine(b.x, b.y + EYE - b.cr*.46 - b.pr*1.14, b.z, tp.x, tp.y - 0.3, tp.z);
  }

    function findTarget(b) {                                                // nearest enemy (bot or you) that this bot can see
    const P = Game.player, list = [];
    if (P && P.active && !P.dead && !Game.aircraft.flying && Game.teams && Game.teams.role !== b.team) {
      const c = scene.activeCamera.position; list.push({ player: true, x: c.x, y: c.y, z: c.z });
    }
    for (const o of bots) if (!o.dead && !o.pilot && o.team !== b.team) list.push({ bot: o, x: o.x, y: o.y + 1.4 - .42*o.cr - .93*o.pr, z: o.z });
    // Check nearby threats first. Keep focus across small changes in distance.
    let best = null, score = Infinity, contacts = 0;
    for (const t of list) t.d = Math.hypot(t.x-b.x,t.z-b.z);
    list.sort((a,c) => a.d-c.d);
    let checks = 0;
    for (const t of list) {
      if (t.d > ALERT_RANGE || checks >= 5) break;
      checks++;
      if (!canSee(b,t)) continue;
      contacts++;
      const locked = b.tgt && (t.player ? b.tgt.player : t.bot === b.tgt.bot);
      const attacking = t.bot && t.bot.sees && t.bot.tgt?.bot === b;
      const cost = t.d - (locked ? 9 : 0) - (attacking ? 16 : 0);
      if (cost < score) { best = t; score = cost; }
    }
    // Nearby support affects willingness to push into multiple firing lanes.
    if (best) {
      const support = bots.filter(o => o !== b && !o.dead && o.team === b.team &&
        Math.hypot(o.x-b.x,o.z-b.z) < 30).length;
      b.outnumbered = contacts > support + 1;
      if (b.role === "flanker" && !b.flankSide) {
        const dx = best.x-b.x, dz = best.z-b.z;
        let crowd = 0;
        for (const o of bots) if (o.team === b.team && !o.dead && Math.hypot(o.x-b.x,o.z-b.z)<30)
          crowd += Math.sign((o.x-b.x)*dz-(o.z-b.z)*dx);
        b.flankSide = crowd ? -Math.sign(crowd) : (b.id%2 ? 1 : -1);
      }
    } else b.flankSide = 0;
    return best;
  }
  function livePos(t) {                                                   // where the target is right now (null = gone)
    if (!t) return null;
    if (t.bot) return t.bot.dead ? null : { x: t.bot.x, y: t.bot.y + 1.4 - .42*t.bot.cr - .93*t.bot.pr, z: t.bot.z };
    const P = Game.player; if (!P || !P.active || P.dead) return null;
    const c = scene.activeCamera.position; return { x: c.x, y: c.y, z: c.z };
  }

  function blockedAhead(b, dx, dz) {                                       // 0 = clear, 1 = low obstacle (jump it), 2 = wall
    const y = b.y + (b.jy || 0), dir = new BABYLON.Vector3(dx, 0, dz);
    const ray = (h) => { return blockedRay(new BABYLON.Ray(new BABYLON.Vector3(b.x, y + h, b.z), dir, 1.6)); };
    if (ray(1.3)) return 2;
    return ray(0.4) ? 1 : 0;
  }
  function jump(b, v) { if (!(b.jy > 0)) { b.jy = 0.001; b.jv = v; } }

  function move(b, dx, dz, speed, dt) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return false;
    dx /= l; dz /= l;
    if (b.avoidT > 0) {                                                   // going around an obstacle: turn sideways for a moment
      b.avoidT -= dt;
      const a = b.avoidSign * 1.1, c = Math.cos(a), s = Math.sin(a), nx = dx * c - dz * s, nz = dx * s + dz * c; dx = nx; dz = nz;
    }
    b.obsT -= dt;
    if (b.obsT <= 0) {
      b.obsT = 0.15; const k = blockedAhead(b, dx, dz);
      if (k === 1 && !(b.jy > 0) && b.stance === "stand") { jump(b, 4.6); b.blocked = false; }   // vault low cover
      else b.blocked = k === 2 || (k === 1 && !(b.jy > 0));
      if (b.blocked && b.avoidT <= 0) { b.avoidT = 0.8; b.avoidSign = rand() < 0.5 ? -1 : 1; b.stuck++; }
    }
    if (b.blocked) return false;
    const nx = b.x + dx * speed * dt, nz = b.z + dz * speed * dt, lim = Game.config.map.half - 40;
    if (Math.abs(nx) > lim || Math.abs(nz) > lim || Game.world.slopeAt(nx, nz) > 0.7) { b.stuck++; b.avoidT = 0.6; b.avoidSign = rand() < 0.5 ? -1 : 1; return false; }
    b.x = nx; b.z = nz; b.moving = true; b.walkDir = Math.atan2(dx, dz); b.spd = speed;
    return true;
  }

    // ---------- bot brain: squads of 4 make their own plan; team shares what it sees ----------
  const squads = {}, intel = {};
  let epoch = null;
  function squadGoal(b) {
    if (epoch !== bots[0]) { epoch = bots[0]; for (const k in squads) delete squads[k]; delete intel.A; delete intel.B; }   // new round
    const W = Game.world, sq = Math.floor(b.id / 4), key = b.team + ":" + sq, now = performance.now() / 1000;
    let g = squads[key];
    if (g && now < g.until) {
      if (g.type === "defend") return g;
      let all = true;                                                     // move on only when the squad has gathered
      for (const o of bots) if (!o.dead && !o.bike && o.team === b.team && Math.floor(o.id / 4) === sq && Math.hypot(o.x - g.x, o.z - g.z) > 18) { all = false; break; }
      if (!all) return g;
    }
    const enemyBase = b.team === "A" ? W.teamBBase : W.teamASpawn, home = b.team === "A" ? W.teamASpawn : W.teamBBase;
    const info = intel[b.team], fresh = info && now - info.t < 40 && !(g && g.type === "hunt" && g.x === info.x && g.z === info.z);
    let type, x, z;
    if (fresh && rand() < 0.55) { type = "hunt"; x = info.x; z = info.z; }                 // go where the team last saw enemies
    else if (b.team === "A") {                                            // push toward the enemy base in hops, choosing its own route
      const from = g || b, dx = enemyBase.x - from.x, dz = enemyBase.z - from.z, d = Math.hypot(dx, dz) || 1;
      const hop = Math.min(d, 60 + rand() * 60), side = (rand() - 0.5) * 70;
      type = "push"; x = from.x + dx / d * hop - dz / d * side; z = from.z + dz / d * hop + dx / d * side;
    } else { type = "defend"; x = home.x; z = home.z; }
    g = squads[key] = { type, x, z, until: now + 20 + rand() * 20 };
    return g;
  }
  function pickWaypoint(b) {
    const g = squadGoal(b);
    if (g.type === "defend") { const a = rand() * 6.283, r = 25 + rand() * PATROL_R; b.wp = { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r }; }   // own overwatch spot
    else { const a = (b.id % 4) * 1.571 + rand() * 0.8, r = 4 + rand() * 8; b.wp = { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r }; }       // spread around squad point
    b.wpT = 25; b.stuck = 0; b.goal = g.type;
  }
  function findCover(b, tp) {                                             // nearby spot the enemy cannot see when crouched
    let best = null, bestS = -1e9;
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785 + rand() * 0.5, r = 5 + rand() * 10, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
      if (Game.world.slopeAt(x, z) > 0.7) continue;
      if (clearLine(tp.x, tp.y, tp.z, x, Game.world.heightAt(x, z) + 1.0, z)) continue;
      const s = Math.hypot(x - tp.x, z - tp.z) - r * 0.5;
      if (s > bestS) { bestS = s; best = { x, z }; }
    }
    return best;
  }
  function share(b, t) {                                                  // spotted an enemy: tell the team
    const now = performance.now() / 1000;
    intel[b.team] = { x: t.x, z: t.z, t: now };
    if (now - (b.calledAt || 0) < 4) return;
    b.calledAt = now;
    for (const o of bots) {
      if (o === b || o.dead || o.team !== b.team || o.bike || o.state === "combat" || o.state === "tobike") continue;
      if (Math.hypot(o.x - b.x, o.z - b.z) > 150) continue;
      if (o.role === "holder" && rand() < 0.7) { o.scan = Math.atan2(t.x - o.x, t.z - o.z); o.scanT = 4; o.alert = 8; continue; }   // holders keep their spot and watch
      const sd = o.role === "flanker" ? (rand() < 0.5 ? -1 : 1) * 25 : 0, dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) || 1;
      o.state = "search"; o.searchT = 15; o.alert = 8;
      o.wp = o.lastSeen = { x: t.x - dz / d * sd, z: t.z + dx / d * sd };                  // flankers come in from the side
    }
  }

  function tracer(x,y,z,ex,ey,ez) {
    const slot = tracers[tNext++ % tracers.length], m = slot.mesh;
    slot.t = .065;
    m.setEnabled(true);
    m.position.set((x+ex)/2,(y+ey)/2,(z+ez)/2);
    m.scaling.set(.018,.018,Math.hypot(ex-x,ey-y,ez-z));
    m.lookAt(new BABYLON.Vector3(ex,ey,ez));
  }

  function shoot(b, tp, d) {
    b.cd = RATE[0] + rand() * (RATE[1] - RATE[0]);
    const isP = !!(b.tgt && b.tgt.player);
    let p = Math.max(0.08, Math.min(0.6, 0.62 - d * 0.006));
    if (isP) { const S = Game.player.state;    if (b.stance === "prone") p *= 1.3; else if (b.stance === "crouch") p *= 1.1; else if (b.moving) p *= 0.75;
    p = Math.min(0.75, p); if (S.crouch) p *= 0.8; if (S.speed > 3) p *= 0.7; }
    const hitIt = rand() < p;
    const mx = b.x + Math.sin(b.yaw) * 0.8 + Math.cos(b.yaw) * 0.18, my = b.y + MUZZLE_H * (1 - 0.7 * b.pr - 0.2 * b.cr), mz = b.z + Math.cos(b.yaw) * 0.8 - Math.sin(b.yaw) * 0.18;
    let ex = tp.x, ey = tp.y - (isP ? 0.5 : 0.1), ez = tp.z;
    if (!clearLine(b.x,my,b.z,mx,my,mz) || !clearLine(mx,my,mz,ex,ey,ez)) return;
    if (!hitIt) { const s = 1.5 + rand() * 2.5; ex += (rand() - 0.5) * 2 * s; ey += (rand() - 0.3) * s; ez += (rand() - 0.5) * 2 * s; }
    Game.audio.sound("shot",new BABYLON.Vector3(mx,my,mz));
    b.ammo--;
    b.kick=1;
    tracer(mx, my, mz, ex, ey, ez);
    noise({ x: b.x, z: b.z }, 90, b.team);                                // bots hear each other's shots
    if (hitIt) {
      const dmg = DMG[0] + rand() * (DMG[1] - DMG[0]);
      if (isP) Game.player.damage(dmg); else if (b.tgt && b.tgt.bot) hit(b.tgt.bot, dmg, null, { x: b.x, z: b.z });
    }
  }

  function hit(b, dmg, pt, from) {                                        // from = who shot (undefined = you)
    if (b.dead) return;
    if (!from && Game.teams && b.team === Game.teams.role) return;       // you cannot hurt your own team
    b.hp -= dmg; b.alert = 12;
    if (b.bike && b.hp > 0) leaveBike(b);                                 // shot off the bike: fights on foot
    const src = from || targetPos();
    if (src && b.state !== "combat") { b.lastSeen = { x: src.x, z: src.z }; b.state = "search"; b.searchT = 10; b.wp = b.lastSeen; }
    if (b.hp <= 0) die(b);
  }

  function die(b) {
    if (b.bike) leaveBike(b);
    if (b.bikeTarget) { b.bikeTarget.botRider = null; b.bikeTarget = null; }
    b.dead = true; b.deadT = 0; b.state = "dead";
    b.meshes.forEach((m) => { m.metadata.onHit = null; });
    if (Game.ui && Game.teams && b.team !== Game.teams.role) Game.ui.toast("Enemy down", 1.5);
    if (Game.teams) Game.teams.eliminate(b.team);
  }

  function noise(pos, radius, team) {                                     // gunfire wakes the enemies of whoever fired
    team = team || (Game.teams && Game.teams.role) || "A";
    for (const b of bots) {
      if (b.dead || b.state === "combat" || b.team === team) continue;
      if (Math.hypot(b.x - pos.x, b.z - pos.z) > radius) continue;
      b.alert = 10; b.lastSeen = { x: pos.x, z: pos.z }; b.wp = b.lastSeen; b.state = "search"; b.searchT = 10;
    }
  }

    // ---------- walking animation: swinging legs with bent knees, two-bone arms that hold the rifle (aimed) or swing (patrol) ----------
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  function aimAt(m, a, c) {                                                // point a mesh that lies along +z from point a toward point c
    const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
    m.position.set(a[0], a[1], a[2]);
    m.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz)); m.rotation.y = Math.atan2(dx, dz);
  }
  function armTo(a, T) {                                                   // shoulder -> elbow -> hand at T
    const S = SHOULDER[a.s];
    let dx = T[0] - S[0], dy = T[1] - S[1], dz = T[2] - S[2], d = Math.hypot(dx, dy, dz) || 1e-3;
    const reach = (L1 + L2) * 0.985;
    if (d > reach) { const k = reach / d; dx *= k; dy *= k; dz *= k; d = reach; }
    const ux = dx / d, uy = dy / d, uz = dz / d, aa = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
    let px = a.s * 0.6, py = -1, pz = -0.4; const dot = px * ux + py * uy + pz * uz; px -= dot * ux; py -= dot * uy; pz -= dot * uz;   // elbow points down and out
    const pl = Math.hypot(px, py, pz) || 1;
    const E = [S[0] + ux * aa + px / pl * h, S[1] + uy * aa + py / pl * h, S[2] + uz * aa + pz / pl * h];
    aimAt(a.up, S, E); aimAt(a.fo, E, [S[0] + dx, S[1] + dy, S[2] + dz]);
  }


    function animate(b, dt) {
    const lerp = (p, q, t) => p + (q - p) * t;
    b.vs += ((b.moving ? b.spd : 0) - b.vs) * Math.min(1, dt * 8);
    const cr = b.cr, pr = b.pr, run = clamp01((b.vs - 2) / 3.8), wk = clamp01(b.vs / 1.0);
    const still = clamp01(1 - b.vs / 1.0), air = clamp01((b.jy || 0) * 4), land = Math.min(1, (b.land || 0) * 4);
    b.t += dt;
    b.gun.setEnabled(b.hasGun && !b.bike && !b.seated);
    const idle = still * (1 - b.aim) * (1 - pr);
    b.head.rotation.y = idle * .32 * Math.sin(b.t * 1.55);
    b.head.rotation.x = idle * .045 * Math.sin(b.t * 2.4) - .035 * wk * Math.cos(b.ph * 2);
    // Keep the torso facing the target while the feet travel across or backwards.
    const travel=b.walkDir-b.yaw;
    const forward=Math.cos(travel), lateral=Math.sin(travel);
    if(b.moving && !b.seated && !b.bike)
      b.ph+=dt*Math.min(12,b.spd*(3.85-2.05*run)*(1+.17*cr+1.2*pr))*(1-air);
    const upright=wk*(1-cr)*(1-pr)*(1-air)*(b.seated||b.bike ? 0 : 1);
    const A = (0.45 + 0.30 * run) * wk * (1 - 0.4 * cr), Kn = (0.9 + 0.5 * run) * wk;
    for (const L of b.legs) {
      const r = L.s > 0, p = b.ph + (r ? 0 : Math.PI), sw = Math.sin(p), up = Math.max(0, Math.cos(p));
      let sh = Kn * up + .12*wk*Math.max(0,-Math.cos(p));
      let th = -A * sw * forward - .44*sh;                                                        // walk / run
      th = lerp(th, lerp(-0.9 + th * 0.6, r ? -0.5 : -1.45, still), cr);                      // crouch: squat-walk, kneel on right knee when still
      sh = lerp(sh, lerp(1.5 + sh * 0.5, r ? 1.9 : 2.1, still), cr);
      th = lerp(th, -0.35, land * (1 - cr)); sh = lerp(sh, 0.7, land * (1 - cr));            // landing: knees absorb
      th = lerp(th, r ? -0.9 : -0.45, air); sh = lerp(sh, r ? 1.4 : 0.9, air);               // in the air: knees tucked
      th = lerp(th, 0.12 * sw * wk, pr); sh = lerp(sh, 0.15 + 0.5 * up * wk, pr);             // prone: legs back, crawl kick
      L.th.rotation.x = th; L.sh.rotation.x = sh; L.th.rotation.z = L.s * 0.12 * pr + .42*lateral*sw*upright;
    }
    if(b.seated)for(const leg of b.legs){
      leg.th.rotation.x=-1.25;
      leg.sh.rotation.x=1.3;
    }
    b.drop = lerp(0.26, 0.49, still) * cr * (1 - air) + 0.06 * land;                        // hips go down
    b.bob = 0.28 * (1 - Math.cos(A * Math.abs(Math.sin(b.ph)))) * (1 - pr) * (1 - air);
    b.root.rotation.z = upright*(.023*Math.sin(b.ph)-.085*lateral);
    b.root.rotation.x = (.055+.105*run)*forward*upright + 0.15 * cr * (1 - still) + 0.1 * land;                  // body lean
    const aimT = (b.state === "combat" || b.state === "search" || pr > 0.5) ? 1 : 0;
    b.aim += (aimT - b.aim) * Math.min(1, dt * 5);
    const sway=Math.sin(b.ph), breath=Math.sin(b.t*2.2)*still;
    const raise=b.aim*(1-pr);
    b.kick=(b.kick||0)*Math.exp(-13*dt);
    const pitch=-.078*b.kick+.42*(1-b.aim)+.045*sway*wk*(1-pr)-1.4*pr-b.root.rotation.x;
    const gy=.108+.184*raise+.014*Math.cos(2*b.ph)*wk+.006*breath;
    const gx=GP[0]-.058*raise+.026*sway*upright*(1-raise), gz=GP[2]+.091-.027*raise-.042*b.kick;
    b.gun.position.set(gx,GP[1]+gy,gz);
    b.gun.rotation.x=pitch;
    b.head.rotation.z=.12*raise;
    b.head.position.y=-.024*raise+.004*breath;
    b.head.position.x=.023*raise;
    const c=Math.cos(pitch), s=Math.sin(pitch);
    const grip=(ry,rz)=>[gx,GP[1]+gy+ry*c-rz*s,gz+ry*s+rz*c];
    const right=grip(-.07,.03), left=grip(-.022,.296);
    for (const a of b.arms) {
      const free = [a.s*(.29-.05*run), .89 + .18*run - a.s*.085*sway*run, .06 + .16*run - a.s*(.24+.15*run)*sway*wk*forward];
      const hand=b.hasGun ? (a.s>0 ? right : left) : free;
      armTo(a,b.bike || b.seated ? [a.s*.31,1.13,.48] : hand);
    }
  }

    function mountBot(b, bk) {                                              // sit on the bike
    b.bike = bk; b.bikeTarget = null; b.state = "ride"; b.rideT = 0; b.rideStuck = 0; b.avoidSign = rand() < 0.5 ? -1 : 1;
    b.stance = "stand"; b.cr = 0; b.pr = 0; b.vs = 0; b.moving = false;
    b.root.parent = bk.root; b.root.scaling.y = 1;
    console.log("[Last Advantage] bot " + b.id + " (Team " + b.team + ") took a bike");
  }
  function leaveBike(b) {                                                 // get off on the left side and fight on foot
    const bk = b.bike, s = bk.s;
    b.bike = null; b.root.parent = null;
    b.x = s.x - Math.cos(s.yaw) * 1.2; b.z = s.z + Math.sin(s.yaw) * 1.2; b.yaw = s.yaw;
    b.y = Game.world.heightAt(b.x, b.z);
    b.root.rotation.set(0, b.yaw, 0); b.root.position.set(b.x, b.y, b.z);
    Game.bike.release(bk);
    b.gun.setEnabled(b.hasGun);
    b.state = "patrol"; b.wp = null; b.wait = 0.3; b.stuck = 0; b.driver = false;
  }
  function rideStep(b, dt) {                                              // the bot's driving brain: steer to the enemy base, avoid obstacles
    const bk = b.bike, s = bk.s, W = Game.world, dest = b.team === "A" ? W.teamBBase : W.teamASpawn;
    b.state = "ride"; b.rideT += dt;
    const dx = dest.x - s.x, dz = dest.z - s.z, d = Math.hypot(dx, dz);
    let err = angDiff(s.yaw, Math.atan2(dx, dz));
    b.obsT -= dt;
    if (b.obsT <= 0) {
      b.obsT = 0.25;
      const ray = new BABYLON.Ray(new BABYLON.Vector3(s.x, s.y + 1.0, s.z), new BABYLON.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), 14);
      b.blocked = blockedRay(ray) || W.slopeAt(s.x + Math.sin(s.yaw) * 8, s.z + Math.cos(s.yaw) * 8) > 0.65;
    }
    if (b.blocked) err = b.avoidSign * 1.2;
    const keys = {};
    if (err > 0.08) keys.KeyD = 1; else if (err < -0.08) keys.KeyA = 1;
    if (s.v < 18 && (Math.abs(err) < 1.0 || s.v < 5)) keys.KeyW = 1;
    if (b.blocked && s.v > 8) keys.KeyS = 1;
    Game.bike.botDrive(bk, dt, keys);
    if (b.rideT > 2 && Math.abs(s.v) < 1) b.rideStuck += dt; else b.rideStuck = 0;
    if (b.rideStuck > 2 || d < 45) { leaveBike(b); return; }
    b.x = s.x; b.z = s.z; b.y = s.y; b.yaw = s.yaw;
    b.vs = 0; b.moving = false;
    animate(b, dt);
    b.root.position.set(0, 0.07, -0.42); b.root.rotation.set(0.2, 0, 0);   // sitting on the seat, leaning forward a little
    for (const L of b.legs) { L.th.rotation.x = -1.25; L.sh.rotation.x = 1.3; }   // knees bent
  }

    const SPD = { stand: 1, crouch: 0.5, prone: 0.2 };
  function setStance(b, d) {                                              // each role picks its own stance by distance
    if (b.role === "rusher") b.stance = (d < 22 && b.hp < 50) ? "crouch" : "stand";
    else if (b.role === "holder") b.stance = d > 30 ? "prone" : "crouch";
    else b.stance = d > 50 ? "stand" : "crouch";
  }

  // Search the camp before crossing the map. Never reserve a gun remotely.
  function scavenge(b,dt) {
    let dest = null, distance = Infinity;
    if (!b.hasGun && b.team === "A" && !b.leftCamp) {
      b.huntTime = (b.huntTime || 0) + dt;
      for (const g of Game.weapons.guns) {
        const d = Math.hypot(g.x-b.x,g.z-b.z);
        if (!g.taken && d < distance) { dest = g; distance = d; }
      }
      if (dest && distance < 2.2) {
        Game.weapons.claimGun(dest.id,b);
        b.state = "patrol";
        return;
      }
      if (!dest || b.huntTime > 24) b.leftCamp = true;
      if (b.leftCamp) dest = null;
    }
    if (!dest) {
      dest = Game.resources.site;
      // In solo rounds against a human pilot, one scavenger collects the launcher.
      if(!Game.room && Game.teams.role==="B" && b.team==="A" && Game.resources.available) {
        dest={x:dest.x-3.8,z:dest.z};
        if(Game.resources.reserve(new BABYLON.Vector3(b.x,b.y+1,b.z))) b.heavy=true;
        else { move(b,dest.x-b.x,dest.z-b.z,RUN,dt); return; }
      }
      if (Game.resources.take(b)) {
        b.ammo = Game.config.teamA.gunRounds;
        b.hasGun = true;
        b.gun.setEnabled(true);
        b.state = "patrol";
        b.wp = null;
        return;
      }
    }
    b.state = "supply";
    if (b.sees && b.tgt.d < 18 && b.stuck < 3)
      move(b,b.x-b.tgt.x,b.z-b.tgt.z,RUN,dt);
    else move(b,dest.x-b.x,dest.z-b.z,RUN,dt);
  }

  function update(dt) {
    if (Game.network.guest || !Game.player.active) return;
    dt = Math.min(dt, 0.05);
    if (Game.teams && Game.teams.role !== spawnedRole) { respawnAll(); return; }   // role changed: rebuild both teams
    for (const t of tracers) if (t.t > 0) { t.t -= dt; if (t.t <= 0) t.mesh.setEnabled(false); }
    for (const b of bots) {
      if (b.pilot || b.remote) continue;
      if (b.dead) {                                                       // fall over backwards and stay there
        if (b.deadT < 1) { b.deadT = Math.min(1, b.deadT + dt * 2.5); b.root.rotation.x = -b.deadT * 1.45; b.root.scaling.y = 1; }
        continue;
      }
      if(b.heavy && Game.aircraft.running && !b.bike) {
        const origin=new BABYLON.Vector3(b.x,b.y+1.5,b.z), delta=Game.aircraft.position.subtract(origin);
        b.checkAir=(b.checkAir||0)-dt;
        if(delta.length()<430 && b.checkAir<=0) {
          b.checkAir=.25;
          const q=Game.aircraft.position;
          if(clearLine(origin.x,origin.y,origin.z,q.x,q.y,q.z)) {
            if(!b.track) {Game.audio.sound("lock");Game.ui.toast("Missile lock warning",2);}
            b.track=(b.track||0)+.25;
            if(b.track>=1.5) {Game.aircraft.fire(origin,delta.normalize(),"A",Game.aircraft);b.heavy=false;}
          } else b.track=0;
        }
      }
      b.moving = false; b.alert = Math.max(0, b.alert - dt);
      if (b.brave === undefined) b.brave = rand();
      if (b.hp < HP && b.alert < 6) b.hp = Math.min(HP, b.hp + 5 * dt);        // heals when not being hit
      b.sightT -= dt;
      if (b.sightT <= 0) { b.sightT = 0.2 + rand() * 0.1; const t = findTarget(b); if (t) { b.tgt = t; share(b, t); } b.sees = !!t; }
      const tp = livePos(b.tgt);
      if (!tp) b.sees = false;

      if (b.bikeTarget && b.state !== "tobike") { b.bikeTarget.botRider = null; b.bikeTarget = null; }   // gave up on the bike: free it
      if (b.bike) {                                                       // riding: get off when an enemy is close, otherwise drive
        if (b.sees && tp && Math.hypot(tp.x - b.x, tp.z - b.z) < 90) leaveBike(b);
        else { rideStep(b, dt); continue; }
      }
      if (b!==Game.aircraft.crew && b.ammo && b.state === "patrol" && b.driver && !b.sees && Game.bike) {     // a driver looks for a free bike every 3 s
        b.bikeCheckT = (b.bikeCheckT || 0) - dt;
        if (b.bikeCheckT <= 0) {
          b.bikeCheckT = 3;
          const n = Game.bike.nearest(b.x, b.z, true);
          if (n.bike && n.dist < 250) { n.bike.botRider = b; b.bikeTarget = n.bike; b.state = "tobike"; }
        }
      }
      if ((b.ammo || !Game.resources.stock) && b.sees && b.state !== "combat") { b.state = "combat"; b.react = REACT; b.lostT = 0; }

      let faceYaw = null;
      b.stance = "stand";
      if(b===Game.aircraft.crew && !b.sees){
        const a=Game.aircraft.position;
        if(Math.hypot(a.x-b.x,a.z-b.z)>5)move(b,a.x-b.x,a.z-b.z,RUN,dt);
      } else if (!b.ammo && (Game.resources.stock || (!b.hasGun && !b.leftCamp))) {
        scavenge(b,dt);
      } else if (!b.ammo && b.sees && tp) {
        // A depleted depot must not make elimination impossible.
        const dx = tp.x-b.x, dz = tp.z-b.z;
        faceYaw = Math.atan2(dx,dz);
        b.cd -= dt;
        if (Math.hypot(dx,dz)>1.65) move(b,dx,dz,RUN,dt);
        else if (b.cd <= 0 && canSee(b,tp) && Math.abs(angDiff(b.yaw,faceYaw)) < .5) {
          b.cd = 1;
          if (b.tgt.player) Game.player.damage(20);
          else hit(b.tgt.bot,20,null,b);
        }
      } else if (b.state === "combat") {
        if (b.sees && tp) {
          b.lostT = 0; b.lastSeen = { x: tp.x, z: tp.z };
          const dx = tp.x - b.x, dz = tp.z - b.z, d = Math.hypot(dx, dz);
          faceYaw = Math.atan2(dx, dz);
          b.strafeT -= dt; if (b.strafeT <= 0) { b.strafeT = 1 + rand() * 1.5; b.strafe = rand() < 0.5 ? -1 : 1; }
          setStance(b, d);
          const f = SPD[b.stance], hurt = b.outnumbered || b.hp < 25 + 30 * (1 - b.brave);
          if (hurt) { b.coverT = (b.coverT || 0) - dt; if (!b.cover && b.coverT <= 0) { b.coverT = 3; b.cover = findCover(b, tp); b.stuck = 0; } }
          else b.cover = null;
          if (b.cover) {                                                  // hurt: get behind cover, crouch, heal, keep shooting
            const cx = b.cover.x - b.x, cz = b.cover.z - b.z;
            b.stance = "stand";
            if (Math.hypot(cx, cz) > 1.5) { move(b, cx, cz, RUN, dt); if (b.stuck > 3) b.cover = null; }
            else b.stance = "crouch";
          } else if (hurt && b.brave < 0.5) {                             // no cover: back off while shooting
            b.stance = "stand"; move(b, -dx + dz * b.strafe, -dz - dx * b.strafe, RUN, dt);
          } else if (b.role === "holder") {
            if (d > 80) move(b, dx, dz, RUN, dt);
            else if (d < 20) move(b, -dx, -dz, RUN, dt);
            else if (b.stance === "crouch") move(b, dz * b.strafe, -dx * b.strafe, WALK * f, dt);
          } else if (b.role === "rusher") {
            if (d > 14) move(b, dx, dz, RUN * f, dt);
            else move(b, dz * b.strafe, -dx * b.strafe, RUN * 0.6 * f, dt);
          } else {
            if (d > 40) move(b, dx + dz * b.flankSide * 0.8, dz - dx * b.flankSide * 0.8, RUN * f, dt);
            else if (d < 18) move(b, -dx, -dz, WALK, dt);
            else move(b, dz * b.strafe, -dx * b.strafe, WALK * f, dt);
          }
          b.react -= dt; b.cd -= dt;
          if (b.ammo && b.react <= 0 && b.cd <= 0 && d < SHOOT_R && Math.abs(angDiff(b.yaw, faceYaw)) < 0.25) shoot(b, tp, d);
        } else {
          if (b.cover && b.lostT < 3) {
            const dx = b.cover.x-b.x, dz = b.cover.z-b.z;
            if (Math.hypot(dx,dz)>1.5) move(b,dx,dz,RUN,dt);
            else b.stance = "crouch";
            b.lostT += dt;
          } else {
            b.cover = null; b.lostT += dt;
          }
          if (!b.cover && b.lostT > 1.5) { b.state = "search"; b.searchT = 8; b.wp = b.lastSeen; }
        }
      } else if (b.state === "tobike") {
        const bk = b.bikeTarget;
        if (!bk || bk.botRider !== b || b.stuck > 4) b.state = "patrol";
        else {
          const dx = bk.s.x - b.x, dz = bk.s.z - b.z;
          if (Math.hypot(dx, dz) < 2.5) { mountBot(b, bk); continue; }
          move(b, dx, dz, RUN, dt);
        }
      } else if (b.state === "search") {
        b.searchT -= dt;
        if (b.wp) {
          const dx = b.wp.x - b.x, dz = b.wp.z - b.z;
          if (Math.hypot(dx, dz) < 3 || b.searchT <= 0 || b.stuck > 4) { b.state = "patrol"; b.wp = null; b.wait = 1; b.stuck = 0; }
          else move(b, dx, dz, RUN, dt);
        } else b.state = "patrol";
            } else {                                                            // patrol: follow the squad's own plan (push, defend or hunt)
        if (b.wait > 0) {
          b.wait -= dt; b.stance = "crouch";                              // holding a spot: crouch and look around
          b.scanT = (b.scanT || 0) - dt;
          if (b.scanT <= 0) { b.scanT = 1.5 + rand() * 2.5; const e = b.team === "A" ? Game.world.teamBBase : Game.world.teamASpawn; b.scan = Math.atan2(e.x - b.x, e.z - b.z) + (rand() - 0.5) * 2.4; }
          faceYaw = b.scan;
        } else {
          if (!b.wp || b.wpT <= 0 || b.stuck > 4) pickWaypoint(b);
          const dx = b.wp.x - b.x, dz = b.wp.z - b.z, dd = Math.hypot(dx, dz);
          b.wpT -= dt;
          if (dd < 2.5) { b.wp = null; b.wait = b.goal === "push" ? 0.5 + rand() * 1.5 : 3 + rand() * 6; }
          else move(b, dx, dz, b.goal === "defend" && dd < 40 ? WALK : RUN, dt);
        }
      }
      if (faceYaw === null && b.moving) faceYaw = b.walkDir;
      if (faceYaw !== null) b.yaw += angDiff(b.yaw, faceYaw) * Math.min(1, dt * 8);

      b.y = Game.world.heightAt(b.x, b.z);
      if (b.jy > 0) { b.jv -= 13 * dt; b.jy += b.jv * dt; if (b.jy <= 0) { b.jy = 0; b.jv = 0; b.land = 0.25; } }
      b.land = Math.max(0, (b.land || 0) - dt);
      b.cr += ((b.stance === "crouch" ? 1 : 0) - b.cr) * Math.min(1, dt * 8);
      b.pr += ((b.stance === "prone" ? 1 : 0) - b.pr) * Math.min(1, dt * 5);
      animate(b, dt);
      const back = 0.95 * b.pr;                                           // prone: hips stay on the bot's spot
      b.root.position.set(b.x - Math.sin(b.yaw) * back, b.y + (b.jy || 0) - b.bob - b.drop + 0.2 * b.pr, b.z - Math.cos(b.yaw) * back);
      b.root.rotation.x += 1.4 * b.pr;
      b.root.scaling.y = 1;
      b.root.rotation.y = b.yaw;
  }

  }
  return { makeBot, animate, leaveBike, init, update, hit, noise, respawnAll, list: bots };
})();
