// World-space sand, erosion and contact shading share a single terrain UV atlas.
Game.basin=(()=>{
  const U=Game.utils;
  // Mix a rotated, larger gravel sample across the transition into the aerial
  // view. Beyond that range the world-space river and sediment map dominates.
  class Gravel extends BABYLON.MaterialPluginBase {
    constructor(mat){
      super(mat,"Gravel",201,{},true,true);
      this.stone=Game.surfaces.texture(mat.getScene(),"rock_face_03_diff.webp");
    }
    getSamplers(list){list.push("stoneSampler");}
    bindForSubMesh(ubo){ubo.setTexture("stoneSampler",this.stone);}
    getClassName(){return "Gravel";}
    getCustomCode(kind){
      if(kind!=="fragment")return null;
      return {CUSTOM_FRAGMENT_DEFINITIONS:"uniform sampler2D stoneSampler;",CUSTOM_FRAGMENT_UPDATE_ALPHA:`
        #ifdef DIFFUSE
        float rangeM=length(vEyePosition.xyz-vPositionW);
        // Add fine grit in the foreground and preserve broad gravel at distance.
        vec3 grit=TEXRD(diffuseSampler,vDiffuseUV*3.7).rgb;
        baseColor.rgb*=mix(vec3(1.),clamp(.43+grit*1.12,.70,1.28),1.-smoothstep(2.,16.,rangeM));
        vec2 coarseUV=mat2(.128,.087,-.087,.128)*vDiffuseUV;
        vec3 gravel=TEXRD(diffuseSampler,coarseUV).rgb;
        baseColor.rgb=mix(baseColor.rgb,gravel,.25+.58*smoothstep(14.,125.,rangeM));
        baseColor.rgb=mix(baseColor.rgb,vec3(.67,.57,.46),.62*smoothstep(145.,500.,rangeM));
        // Broad stone fractures remain legible at flight altitude. Tilt the
        // projection with elevation to keep cliff faces from stretching.
        #ifdef NORMAL
        float steep=smoothstep(.035,.35,1.-abs(normalize(vNormalW).y));
        vec2 rockUV=(vPositionW.xz+vec2(.36,-.53)*vPositionW.y)/58.;
        vec3 stone=TEXRD(stoneSampler,rockUV).rgb;
        float grain=clamp(1.+(stone.g-.39)*2.25,.54,1.54);
        float relief=.14+.24*smoothstep(65.,240.,rangeM)+.62*steep;
        baseColor.rgb*=mix(1.,grain,min(1.,relief));
        #endif
        #endif
      `};
    }
  }
  // Assemble silhouettes by material, keeping each outpost independently culled.
  function outpost(scene,x,z,number){
    const B=BABYLON,M=B.MeshBuilder,groups=new Map(),y=Game.world.heightAt(x,z);
    function part(m,paint,a,b,c){
      m.position.set(x+a,y+b,z+c);
      if(!groups.has(paint))groups.set(paint,[]);
      groups.get(paint).push(m);
    }
    function tube(p,a,b,c,d,h,top=d){
      part(M.CreateCylinder("tank",{height:h,diameterBottom:d,diameterTop:top,tessellation:20},scene),p,a,b,c);
    }
    function bar(a,b,r=.09,paint="iron"){
      const start=B.Vector3.FromArray(a),end=B.Vector3.FromArray(b),axis=end.subtract(start);
      const m=M.CreateCylinder("steel",{height:axis.length(),diameter:r*2,tessellation:6},scene);
      m.rotationQuaternion=B.Quaternion.FromUnitVectorsToRef(B.Vector3.Up(),axis.normalize(),new B.Quaternion());
      part(m,paint,...B.Vector3.Center(start,end).asArray());
    }
    for(let i=0;i<4;i++){
      const at=(k,h)=>[Math.cos(k*Math.PI/2+.785)*(4-h*.08),h,Math.sin(k*Math.PI/2+.785)*(4-h*.08)];
      bar(at(i,-2),at(i,14),.24);
      for(const h of [0,6]){
        bar(at(i,h),at(i+1,h+6));bar(at(i+1,h),at(i,h+6));bar(at(i,h+6),at(i+1,h+6),.14);
      }
    }
    tube("iron",0,13,0,3,2,8);
    tube("bone",0,16.5,0,8,5);
    tube("oxide",0,17,0,8.05,1.45);
    tube("iron",0,19.55,0,8.6,1.1,1);
    tube("iron",0,14,0,9,.23);
    for(let i=0;i<16;i++){
      const pt=(n,h)=>[4.42*Math.cos(n*Math.PI/8),h,4.42*Math.sin(n*Math.PI/8)];
      bar(pt(i,14),pt(i,15),.05);bar(pt(i,15),pt(i+1,15),.05);
    }
    for(const a of [-.36,.36])bar([a,-1,-4.6],[a,15,-4.6],.06);
    for(let h=0;h<15;h+=.45)bar([-.36,h,-4.6],[.36,h,-4.6],.046);
    const palette={iron:[.19,.21,.22],oxide:[.74,.225,.075],bone:[.82,.78,.65]};
    for(const [name,parts] of groups){
      const m=B.Mesh.MergeMeshes(parts,true,true);
      m.name="waterTower"+number;m.checkCollisions=true;m.metadata={castShadow:true};
      const material=new B.StandardMaterial("tower "+name,scene);
      material.diffuseColor.set(...palette[name]);material.specularColor.setAll(.13);
      material.diffuseTexture=Game.surfaces.texture(scene,"concrete_wall_004_diff.webp",2,1);
      material.diffuseTexture.level=1.48;m.material=material;m.freezeWorldMatrix();
    }
  }
  function pad(scene,p){
    const B=BABYLON, MB=B.MeshBuilder;
    const deck=MB.CreateGround("summitPad",{width:30,height:30},scene);
    deck.position.set(p.x,p.y+.19,p.z);
    const mat=Game.surfaces.apply(new B.StandardMaterial("landing concrete",scene),"concrete_wall_004",5,5,.4);
    mat.diffuseColor.set(.52,.57,.6);deck.material=mat;deck.receiveShadows=true;
    const tex=new B.DynamicTexture("summit markings",1024,scene,true);
    const c=tex.getContext(),rng=U.rng(118);
    c.translate(512,512);
    c.strokeStyle="#20282a88";c.lineWidth=3;
    for(let i=-512;i<=512;i+=128){
      c.beginPath();c.moveTo(i,-512);c.lineTo(i,512);c.moveTo(-512,i);c.lineTo(512,i);c.stroke();
    }
    c.strokeStyle="#fbba41";c.lineWidth=21;c.beginPath();c.arc(0,0,373,0,Math.PI*2);c.stroke();
    c.lineWidth=7;c.strokeRect(-481,-481,962,962);
    c.fillStyle="#fff4d9";
    for(let i=0;i<4;i++){
      c.fillRect(-13,332,26,87);c.rotate(Math.PI/2);
    }
    c.fillRect(-155,-179,70,358);c.fillRect(85,-179,70,358);c.fillRect(-97,-35,194,70);
    c.font="bold 47px monospace";c.fillText("G9 / 07",-428,452);
    c.globalCompositeOperation="destination-out";
    for(let i=0;i<24000;i++)c.fillRect(rng()*1024-512,rng()*1024-512,rng()*7,1.5);
    tex.hasAlpha=true;tex.update();
    const paint=deck.clone("pad paint");paint.position.y+=.011;paint.isPickable=false;
    paint.material=new B.StandardMaterial("stencil",scene);
    paint.material.diffuseTexture=tex;paint.material.useAlphaFromDiffuseTexture=true;
    paint.material.specularColor.setAll(0);paint.material.zOffset=-2;
    const lamps=[],posts=[];
    for(const x of [-14,0,14])for(const z of [-14,0,14]){
      if(!x&&!z)continue;
      const base=MB.CreateCylinder("beacon",{diameter:.52,height:.44,tessellation:8},scene);
      base.position.set(p.x+x,p.y+.34,p.z+z);posts.push(base);
      const light=MB.CreateCylinder("lens",{diameter:.37,height:.24,tessellation:8},scene);
      light.position.set(p.x+x,p.y+.67,p.z+z);lamps.push(light);
    }
    for(const group of [lamps,posts]){
      const m=B.Mesh.MergeMeshes(group,true,true);m.isPickable=false;
      m.material=new B.StandardMaterial("guides",scene);
      m.material.diffuseColor.setAll(.18);
      if(group===lamps)m.material.emissiveColor.set(.25,1,.91);
    }
  }
  function freight(scene,ctx){
    // Ribbed steel, corner posts, identification paint and door hardware share
    // a texture atlas. Keep one collision mesh per yard for local ray tests.
    const B=BABYLON,W=Game.world,rng=U.rng(550);
    const tex=new B.DynamicTexture("freight paint",1024,scene,true);
    const c=tex.getContext();
    for(const [i,color] of ["#985133","#416066","#9e895a","#60674f"].entries()){
      c.save();c.translate(0,i*256);
      c.fillStyle=color;c.fillRect(0,0,1024,256);
      for(let x=12;x<1010;x+=34){
        c.fillStyle="#0c131655";c.fillRect(x,10,7,236);
        c.fillStyle="#fff1ce35";c.fillRect(x+7,10,5,236);
      }
      c.fillStyle="#ffefd8cd";c.font="900 57px sans-serif";c.fillText("LA",76,112);
      c.font="bold 18px monospace";c.fillText("TRANSIT   /   0"+(i+3),76,139);
      c.fillStyle="#302e25";c.fillRect(808,64,130,74);
      c.fillStyle="#ffba44";c.fillRect(814,70,118,62);
      c.fillStyle="#302e25";c.font="900 40px monospace";c.fillText("0"+(i+3),850,114);
      for(const y of [0,242]){
        c.fillStyle="#211e1c99";c.fillRect(0,y,1024,14);
        c.fillStyle="#f3dbab66";c.fillRect(0,y+3,1024,3);
      }
      for(let j=0;j<13000;j++){
        c.fillStyle=j%2?"#171c1f33":"#fff2dd22";c.fillRect(rng()*1024,rng()*256,rng()*4,1+rng()**6*17);
      }
      c.restore();
    }
    tex.update();tex.anisotropicFilteringLevel=4;
    const mat=new B.StandardMaterial("shipping steel",scene);
    mat.diffuseTexture=tex;mat.specularColor.setAll(.09);
    function yard(x,z,count){
      const parts=[];
      for(let i=0;i<count;i++){
        const a=x+Math.floor(i/3)*10,b=z+i%3*3.5;
        if(W.padClearance(a,b,8)||W.slopeAt(a,b)>.16||Game.roads.weight(a,b)>.1||
          Game.rocks.blocked(a,b,5)||[-5,0,5].some(dx=>Game.settlements.blocked(a+dx,b)))continue;
        const y=W.heightAt(a,b);
        if(Math.abs(W.heightAt(a-4,b)-y)>.38||Math.abs(W.heightAt(a+4,b)-y)>.38)continue;
        const levels=i===1||i===5?2:1;
        for(let level=0;level<levels;level++){
          const v=Math.floor(rng()*4)/4;
          const uv=Array.from({length:6},(_,i)=>new B.Vector4(.003,v+.002,i===2||i===3?.32:.997,v+.248));
          const box=B.MeshBuilder.CreateBox("freight",{width:8.8,depth:2.7,height:2.82,faceUV:uv},scene);
          box.position.set(a,y+1.26+level*2.82,b);parts.push(box);
        }
        ctx.fillStyle="#201e2190";ctx.fillRect(a-4.5-levels*2.5,b-.7,9+levels*2.5,2.3+levels*1.6);
      }
      if(!parts.length)return;
      const m=B.Mesh.MergeMeshes(parts,true,true);
      m.material=mat;m.name="freight";m.metadata={castShadow:true,walkable:true};
      m.checkCollisions=true;m.freezeWorldMatrix();
    }
    yard(428,430,6);yard(459,470,6);yard(391,422,9);yard(-482,-493,3);
    for(const place of Game.settlements.places){
      const x=Math.round(place.x+28),z=Math.round(place.z-23);
      if(Math.hypot(x-330,z-490)>165)yard(x,z,6);
    }
  }
  // Cut camouflage netting stretched between uprights, with a staggered
  // sandbag parapet. Merge the cloth and masonry separately for collision.
  function checkpoints(scene){
    const B=BABYLON,M=B.MeshBuilder,W=Game.world,rand=U.rng(445);
    const net=new B.DynamicTexture("cut netting",256,scene,true);
    const c=net.getContext();
    c.fillStyle="#544d38";c.fillRect(0,0,256,256);
    for(let i=0;i<620;i++){
      c.fillStyle=["#93815b","#393f2e","#736843","#b19e73"][i%4];
      c.fillRect(rand()*256,rand()*256,rand()*22,rand()*13);
    }
    c.globalCompositeOperation="destination-out";
    for(let j=0;j<16;j++)for(let i=0;i<16;i++){
      c.beginPath();c.ellipse(i*16+8,j*16+8,5+rand()*3,3+rand()*3,rand()*3,0,Math.PI*2);c.fill();
    }
    net.hasAlpha=true;net.uScale=3;net.vScale=2;net.update();
    const fabric=new B.StandardMaterial("scrim",scene);
    fabric.diffuseTexture=net;fabric.backFaceCulling=false;fabric.twoSidedLighting=true;
    fabric.transparencyMode=B.Material.MATERIAL_ALPHATEST;fabric.specularColor.setAll(0);
    const canvas=new B.StandardMaterial("hessian",scene);
    canvas.bumpTexture=Game.surfaces.texture(scene,"weave.webp",2,1);
    canvas.bumpTexture.level=.42;
    canvas.diffuseTexture=Game.surfaces.texture(scene,"rough_plaster_03_diff.webp");
    canvas.diffuseTexture.level=1.17;canvas.specularColor.setAll(.018);
    const signed=t=>Math.sign(t)*Math.abs(t)**.56;
    for(const [anchor,dx,dz,yaw,label] of [
      [W.teamASpawn,8,18,.53,"B2   /   DEPOT"],
      [W.teamBBase,-31,16,-1.12,"G9   /   SUMMIT"],
      [W.summit,21,5,1.39,"G9   /   FLIGHT"]
    ]){
      const x=anchor.x+dx,z=anchor.z+dz,root=new B.TransformNode("field station",scene);
      root.position.set(x,W.heightAt(x,z),z);root.rotation.y=yaw;
      const parts=[];
      function tint(m,v){
        const colors=[];
        for(let i=0;i<m.getTotalVertices();i++)colors.push(v,v*.87,v*.64,1);
        m.setVerticesData("color",colors);parts.push(m);
      }
      for(let j=0;j<5;j++)for(let i=0;i<7-(j%2);i++){
        const m=M.CreateSphere("sack",{segments:3},scene);
        const p=m.getVerticesData("position");
        for(let k=0;k<p.length;k+=3){
          const end=Math.abs(p[k]*2);
          p[k]=.403*signed(2*p[k]);
          p[k+1]=.134*signed(2*p[k+1])*(1-.4*end**6);
          p[k+2]=.226*signed(2*p[k+2])+.009*Math.sin(p[k]*41);
        }
        m.setVerticesData("position",p);m.createNormals();
        m.position.set((i-3+.5*(j%2))*.74,.084+j*.204,-1.88+rand()*.07);
        m.rotation.set(rand()*.13,rand()*.12-.06,rand()*.06-.03);
        tint(m,.53+rand()*.23);
      }
      for(const a of [-3,3])for(const b of [-2,2]){
        const pole=M.CreateCylinder("upright",{height:3.73,diameter:.087,tessellation:8},scene);
        pole.position.set(a,1.8,b);tint(pole,.26);
        const collar=M.CreateCylinder("band",{height:.19,diameter:.11,tessellation:8},scene);
        collar.position.set(a,3.29,b);tint(collar,.7);
      }
      const wall=B.Mesh.MergeMeshes(parts,true,true);
      wall.name="sandbag post";wall.material=canvas;wall.checkCollisions=true;
      const pathArray=[];
      for(let j=0;j<=16;j++){
        const row=[];
        for(let i=0;i<=22;i++){
          const u=i/11-1,v=j/8-1;
          const sag=.56*(1-u*u)+.29*(1-v*v);
          row.push(new B.Vector3(3.1*u,3.47-sag+.084*Math.sin(i*2.3+j*.51)+rand()*.05,2.12*v));
        }
        pathArray.push(row);
      }
      const roof=M.CreateRibbon("shade sail",{pathArray},scene);
      roof.material=fabric;roof.isPickable=false;
      for(const m of [wall,roof]){
        m.parent=root;m.metadata={castShadow:true};m.receiveShadows=true;m.freezeWorldMatrix();
      }
      const board=M.CreateBox("sector plate",{width:2.65,height:.58,depth:.05},scene);
      board.parent=root;board.position.set(-1.67,2.45,-2.09);
      const plate=new B.DynamicTexture(label,{width:512,height:112},scene,true);
      const ctx=plate.getContext();
      ctx.fillStyle="#252d2c";ctx.fillRect(0,0,512,112);
      ctx.strokeStyle=ctx.fillStyle="#eac57d";ctx.lineWidth=5;ctx.strokeRect(8,8,496,96);
      ctx.font="bold 51px monospace";ctx.textAlign="center";ctx.fillText(label,256,75);
      for(let i=0;i<3400;i++){
        ctx.fillStyle=i%2?"#13111180":"#bbb29366";ctx.fillRect(rand()*512,rand()*112,rand()*5,1);
      }
      plate.update();
      board.material=new B.StandardMaterial("painted aluminium",scene);
      board.material.diffuseTexture=plate;board.material.emissiveColor.setAll(.26);board.material.specularColor.setAll(.09);
      board.isPickable=false;board.freezeWorldMatrix();
    }
  }
  function init(scene){
    checkpoints(scene);
    const N=Game.device.tier==="low"?1024:1280;
    const W=Game.world,metres=Game.config.map.size/N,half=Game.config.map.half;
    const atlas=new BABYLON.DynamicTexture("basin tint",N,scene,true);
    const ctx=atlas.getContext(),img=ctx.createImageData(N,N),data=img.data;
    const rng=U.rng(6732),smooth=U.smoothstep;
    // Reuse the grid for slope and elevation. Avoid a second world generation.
    const ground=scene.getMeshByName("terrain"),pos=ground.getVerticesData("position");
    const res=Game.config.map.resolution,stride=res+1;
    const h=i=>pos[i*3+1];
    const river=Array.from({length:N},(_,i)=>W.canyonZ(i*metres-half));
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const x=i*metres-half,z=half-j*metres,k=(j*N+i)*4;
      const u=i*res/N,v=j*res/N,a=Math.floor(u)+Math.floor(v)*stride;
      const dx=u%1,dz=v%1;
      const y=U.mix(U.mix(h(a),h(a+1),dx),U.mix(h(a+stride),h(a+stride+1),dx),dz);
      const warp=U.fbm(x*.023,z*.024,4)-.5;
      const grit=U.fbm(x*.094+warp,z*.087,3);
      const fan=U.noise(x*.009+warp,z*.014+grit*.52);
      const seams=Math.sin(y*1.12+warp*6+grit*3);
      const rock=smooth(.51,.78,fan+.24*warp+.36*(grit-.5)+.1*seams);
      const bed=Math.abs(z-river[i]+warp*35+12*Math.sin(x*.046));
      const wash=1-smooth(3,19,bed+grit*6);
      const stripe=1-smooth(.3,3.8,Math.abs(bed-5+warp*16));
      const wind=U.noise(x*.024+warp*.6,z*.19+x*.05);
      const light=166+45*warp+49*(grit-.5)+23*(wind-.5)+16*rng()-49*rock+26*wash-31*stripe;
      data[k]=light*1.16-25*wash-16*rock;
      data[k+1]=light*1.075+12*rock;
      data[k+2]=light*.99+30*rock+14*wash;data[k+3]=255;
    }
    ctx.putImageData(img,0,0);
    ctx.translate(N/2,N/2);ctx.scale(1/metres,-1/metres);
    // Worn shoulders and branching tire marks, drawn in map coordinates.
    ctx.lineCap="round";ctx.lineJoin="round";
    for(const path of Game.roads.paths){
      ctx.beginPath();for(const p of path.pts)ctx.lineTo(p.x,p.z);
      ctx.strokeStyle="#edba8240";ctx.lineWidth=14;ctx.stroke();
      ctx.strokeStyle="#332c2c68";ctx.lineWidth=8;ctx.stroke();
    }
    for(const place of Game.settlements.places){
      const pad=ctx.createRadialGradient(place.x,place.z,0,place.x,place.z,62);
      pad.addColorStop(0,"#d2ad7abc");pad.addColorStop(1,"#edb47800");
      ctx.fillStyle=pad;ctx.fillRect(place.x-62,place.z-62,124,124);
      for(let k=0;k<4;k++){
        ctx.beginPath();ctx.moveTo(place.x-35,place.z+k*10-20);
        ctx.lineTo(place.x+28,place.z+k*10-20);
        ctx.lineTo(place.x+38,place.z+28);
        ctx.strokeStyle="#5a4b4344";ctx.lineWidth=2;ctx.stroke();
      }
    }
    freight(scene,ctx);
    function shade(x,z,w,d){
      ctx.save();ctx.translate(x,z);ctx.scale(w,d);
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,"#181720b0");g.addColorStop(1,"#241e2200");
      ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    // Sun-facing walls stay bright. Offset the scuffed ground on the opposing
    // side so roof silhouettes read beyond the real-time shadow distance.
    for(const {spec:b} of Game.buildings.list){
      shade(b.x-3,b.z+2,b.w+5,b.d+5);
      ctx.save();ctx.translate(b.x,b.z);
      ctx.rotate(-(b.yaw||0));
      ctx.strokeStyle="#e8cba052";ctx.lineWidth=2;
      ctx.strokeRect(-b.w/2-3,-b.d/2-3,b.w+6,b.d+6);
      ctx.restore();
      const reach=Math.min(b.h,10)*(1-b.ruin*.7);
      for(let i=1;i<=3;i++){
        ctx.save();ctx.translate(b.x-reach*i/3,b.z+reach*i*.22);
        ctx.rotate(-(b.yaw||0));ctx.fillStyle="#1b202a43";
        ctx.fillRect(-b.w/2,-b.d/2,b.w,b.d);ctx.restore();
      }
    }
    // Bands of scrub and exposed stone read at aircraft altitude even after
    // the individual grass meshes have streamed out.
    ctx.fillStyle="#342f23a0";
    for(let i=0;i<2600;i++){
      const x=(rng()-.5)*1380,z=(rng()-.5)*1380;
      if(U.noise(x*.011,z*.014)<.47||Game.roads.weight(x,z)>.1)continue;
      for(let j=0;j<18;j++){
        const size=.55+rng()**2*2.7;
        ctx.fillRect(x+(rng()-.5)*34,z+(rng()-.5)*16,size,size*.75);
      }
    }
    for(const b of Game.rocks.clusters)shade(b.x,b.z,b.r+4,b.r+4);
    const towers=[[-452,-471],[420,400],[112,343],[-165,-148],[294,-363],[-305,222]];
    towers.forEach(([x,z],i)=>{
      if(Game.roads.weight(x,z)>.15||Game.settlements.blocked(x,z)||Game.rocks.blocked(x,z,5))return;
      outpost(scene,x,z,i);
      shade(x,z,9,9);shade(x-16,z+11,7,6);
    });
    for(const m of scene.meshes){
      if(m.name==="armyTentBody")shade(m.position.x-1,m.position.z+1,5,5);
    }
    atlas.update();atlas.level=1.19;atlas.anisotropicFilteringLevel=4;
    const mat=ground.material;
    mat.ambientTexture=atlas;
    mat.diffuseTexture.level=1.48;
    new Gravel(mat);
  }
  return {init,pad};
})();
