// Exercise both native terrain resolutions with a non-flat reference surface.
const assert=require("node:assert/strict");
const B=global.BABYLON=require("../libs/babylon.js");
const engine=new B.NullEngine();
for(const resolution of [150,250]){
  const scene=new B.Scene(engine);
  const heightAt=(x,z)=>Math.sin(x*.09)*3+Math.cos(z*.035)*5;
  global.Game={config:{map:{size:1500,resolution}},world:{heightAt},
    player:{active:true},device:{tier:resolution===150?"low":"high"},utils:{noise:()=>.5}};
  delete require.cache[require.resolve("../js/chunks.js")];
  require("../js/chunks.js");
  const g=B.MeshBuilder.CreateGround("terrain",{width:1500,height:1500,subdivisions:resolution},scene);
  const positions=g.getVerticesData("position");
  for(let k=0;k<positions.length;k+=3)positions[k+1]=heightAt(positions[k],positions[k+2]);
  g.setVerticesData("position",positions);
  g.setVerticesData("color",new Float32Array(g.getTotalVertices()*4).fill(1));
  const cam=new B.FreeCamera("travel",B.Vector3.Zero(),scene);
  const stream=Game.chunks;
  stream.init(scene);
  const cells=()=>scene.meshes.filter(m=>m.name==="sandTile");
  const bands=scene.meshes.filter(m=>m.name==="sandBand");
  assert.equal(bands.length,10);
  for(const [x,z] of [[-484,-514],[449,451],[.1,-.1],[745,-720],[-745,729],[-484,-514]]){
    cam.position.set(x,20,z);
    for(let tick=0;tick<22;tick++){
      const before=stream.count;
      stream.update();
      assert.ok(stream.count<=before+1);
      const far=bands.reduce((sum,m)=>sum+m.getTotalIndices(),0);
      assert.equal(far+stream.count*6*(resolution/10)**2,g.getTotalIndices());
    }
    assert.ok(Number.isFinite(stream.sample(x,z)));
    assert.equal(stream.count,cells().length);
    assert.equal(scene.meshes.length,11+stream.count);
    // Midpoints on the perimeter must sit on the coarse neighbor's edge.
    for(const m of cells()){
      assert.ok(!m.isPickable);
      const p=m.getVerticesData("position"), n=resolution/5;
      for(let i=1;i<n;i+=2){
        for(const [vertex,step] of [[i,1],[i+n*(n+1),1],[i*(n+1),n+1],[i*(n+1)+n,n+1]]){
          const avg=(p[3*(vertex-step)+1]+p[3*(vertex+step)+1])/2;
          assert.ok(Math.abs(avg-p[vertex*3+1])<1e-5);
        }
      }
    }
  }
  assert.equal(stream.sample(751,0),null);
  assert.equal(stream.sample(0,0),null);
  scene.dispose();
}
engine.dispose();
console.log("Both terrain grids passed coverage, seam, disposal and loading checks");
