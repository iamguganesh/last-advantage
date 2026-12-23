// Locally bundled CC0 photographs. Babylon shares underlying GPU texture data by URL.
Game.surfaces = (()=>{
  function texture(scene,file,u=1,v=u) {
    const t=new BABYLON.Texture("textures/"+file,scene,false,true,BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
    t.uScale=u;t.vScale=v;
    t.anisotropicFilteringLevel=Game.device.tier==="low"?4:8;
    return t;
  }
  function apply(mat,id,u=1,v=u,normal=.55) {
    const scene=mat.getScene();
    mat.diffuseTexture=texture(scene,id+"_diff.webp",u,v);
    mat.bumpTexture=texture(scene,id+"_nor_gl.webp",u,v);
    mat.bumpTexture.level=normal;
    mat.specularColor.set(.025,.025,.025);
    return mat;
  }
  function runway(scene,strip) {
    const mat=apply(new BABYLON.StandardMaterial("stripMat",scene),"asphalt_02",32,2.4,.36);
    strip.material=mat;
    const marks=[];
    function line(x,z,length,width) {
      const m=BABYLON.MeshBuilder.CreateGround("paint",{width:length,height:width},scene);
      m.position.set(x,.014,z);marks.push(m);
    }
    for(const s of [-1,1]){
      line(0,s*10.5,294,.18);
      for(let k=0;k<10;k++)line(s*137,k*1.85-8.325,17,1);
      for(let k=0;k<3;k++)line(s*102,s*6+k*.76,10,.42);
    }
    for(let x=-112;x<=112;x+=14)line(x,0,7,.26);
    const paint=BABYLON.Mesh.MergeMeshes(marks,true,true);
    paint.position.copyFrom(strip.position);
    paint.isPickable=false;
    paint.material=new BABYLON.StandardMaterial("worn stripe",scene);
    paint.material.diffuseColor.set(.84,.81,.7);
    paint.material.alpha=.72;
    paint.material.specularColor.setAll(0);
    paint.material.zOffset=-1;
  }
  return {apply,texture,runway};
})();
