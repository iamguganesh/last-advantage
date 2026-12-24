// Keep the collision grid resident. Each 150 m tile has a cheap distant surface
// and an optional, denser local surface. Foliage streams on a smaller grid.
Game.chunks=(()=>{
  const C=Game.config, size=C.map.size/10, n=C.map.resolution/10;
  const tiles=[], bands=[], stride=C.map.resolution+1;
  let scene,ground,colors,normals,positions;
  function makeMesh(name,data){
    const m=new BABYLON.Mesh(name,scene);
    data.applyToMesh(m);
    m.isPickable=false;m.receiveShadows=true;m.material=ground.material;
    m.freezeWorldMatrix();
    return m;
  }
  // Batch the ten distant tiles in each row into one draw. When a local tile
  // changes, only that row's index buffer needs to be replaced.
  function refresh(row){
    const band=bands[row],indices=[];
    for(let i=row*10;i<row*10+10;i++){
      const tile=tiles[i];
      if(!tile.near)indices.push(...tile.indices);
    }
    band.mesh.setIndices(indices);
    band.dirty=false;
  }
  function surface(tile){
    const factor=2;
    const count=n*factor, data=new BABYLON.VertexData();
    const pos=[],uv=[],col=[],nor=[],idx=[];
    for(let j=0;j<=count;j++)for(let i=0;i<=count;i++){
      const u=i/factor,v=j/factor,dx=u%1,dz=v%1;
      const a=(tile.row*n+Math.floor(v))*stride+tile.column*n+Math.floor(u);
      const b=a+(dx?1:0),d=a+(dz?stride:0),e=d+b-a;
      const sample=(src,k,c)=> (1-dz)*((1-dx)*src[a*k+c]+dx*src[b*k+c])+
        dz*((1-dx)*src[d*k+c]+dx*src[e*k+c]);
      const x=sample(positions,3,0),z=sample(positions,3,2);
      // Constrain the perimeter to the distant grid to avoid cracks between LODs.
      const edge=Math.min(i,j,count-i,count-j), blend=Math.min(1,edge/factor);
      const base=sample(positions,3,1);
      const y=!edge ? base : base+blend*(Game.world.heightAt(x,z)-base);
      pos.push(x,y,z);uv.push(x/C.map.size+.5,z/C.map.size+.5);
      const tint=1+blend*.19*(Game.utils.noise(x*.105,z*.105)-.5);
      for(let c=0;c<3;c++){
        col.push(sample(colors,4,c)*tint);
        nor.push(sample(normals,3,c));
      }
      col.push(1);
      const k=j*(count+1)+i;
      if(i&&j)idx.push(k,k-count-1,k-count-2,k-1,k,k-count-2);
    }
    Object.assign(data,{positions:pos,normals:nor,uvs:uv,colors:col,indices:idx});
    return makeMesh("sandTile",data);
  }
  function init(s){
    scene=s;ground=s.getMeshByName("terrain");
    positions=ground.getVerticesData("position");normals=ground.getVerticesData("normal");
    colors=ground.getVerticesData("color");
    const uv=ground.getVerticesData("uv"),indices=ground.getIndices();
    for(let row=0;row<10;row++){
      const start=row*n*stride,end=start+(n+1)*stride;
      const data=new BABYLON.VertexData();
      data.positions=positions.slice(start*3,end*3);
      data.normals=normals.slice(start*3,end*3);
      data.colors=colors.slice(start*4,end*4);
      data.uvs=uv.slice(start*2,end*2);
      data.indices=[];
      for(let column=0;column<10;column++){
        const part=[];
        for(let j=0;j<n;j++){
          const offset=((row*n+j)*C.map.resolution+column*n)*6;
          for(let k=0;k<n*6;k++)part.push(indices[offset+k]-start);
        }
        tiles.push({row,column,x:(column-4.5)*size,z:(4.5-row)*size,indices:part});
        data.indices.push(...part);
      }
      bands.push({mesh:makeMesh("sandBand",data)});
    }
    ground.visibility=0;
  }
  function update(){
    if(!Game.player.active)return;
    const p=scene.activeCamera.position;
    const radius=Game.device.tier==="low"?110:170;
    let next=null,best=Infinity;
    for(const t of tiles){
      const d=Math.hypot(Math.max(0,Math.abs(t.x-p.x)-size/2),Math.max(0,Math.abs(t.z-p.z)-size/2));
      if(t.near && d>radius+42){
        bands[t.row].dirty=true;t.near.dispose();t.near=null;
      }else if(!t.near && d<radius && d<best){
        best=d;next=t;
      }
    }
    if(next){
      next.near=surface(next);
      bands[next.row].dirty=true;
    }
    for(let i=0;i<bands.length;i++)if(bands[i].dirty)refresh(i);
  }
  // Plant roots follow the actual triangles, even on the blended edge.
  function sample(x,z){
    const u=x/size+5,v=5-z/size;
    if(u<0||u>=10||v<0||v>=10)return null;
    const t=tiles[Math.floor(v)*10+Math.floor(u)];
    if(!t?.near)return null;
    const steps=n*2, a=(u%1)*steps,b=(v%1)*steps;
    const i=Math.floor(a),j=Math.floor(b),dx=a-i,dz=b-j;
    const heights=t.near.getVerticesData("position");
    const h=(i,j)=>heights[(j*(steps+1)+i)*3+1];
    return (1-Math.max(dx,dz))*h(i,j)+Math.min(dx,dz)*h(i+1,j+1)
      +(dx>dz?(dx-dz)*h(i+1,j):(dz-dx)*h(i,j+1));
  }
  return {init,update,sample,get count(){return tiles.filter(t=>t.near).length;}};
})();
