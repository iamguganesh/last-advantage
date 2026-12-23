/* grass.js — DESERT GRASS: tufts of dry, straw-coloured grass growing where people used to be, so places do not feel empty.
   Where: in clumps around every building (as if the area was once tended), along the roadsides, in the dry riverbed (canyon),
   and tucked against boulders. Nothing grows on the roads or inside buildings.
   How: one tuft = 9 bent blades (5 vertices each, darker at the root, paler at the tip, a few greener ones); the tuft is drawn
   thousands of times as thin instances, so it costs about one draw call. Set the amount with config scatterDensity or quality.grass. */
Game.grass = (function () {
  const C = Game.config, U = Game.utils, HALF = C.map.half, S = C.map.size / 2000, K = Math.min(1, S);

  function tuft(scene) {
    const rand = U.rng(C.seed + 1234), pos = [], col = [], idx = [];
    for (let b = 0; b < 9; b++) {
      const a = rand() * 6.283, r0 = rand() * 0.12, bx = Math.cos(a) * r0, bz = Math.sin(a) * r0;
      const h = 0.22 + rand() * 0.34, w = 0.022 + rand() * 0.02, phi = a + (rand() - 0.5) * 1.2, lean = 0.06 + rand() * 0.16;
      const dx = Math.cos(phi), dz = Math.sin(phi), wx = -dz, wz = dx;                  // lean direction and blade width direction
      const v = 0.85 + rand() * 0.3, green = rand() < 0.22;
      const C0 = green ? [0.36, 0.40, 0.18] : [0.40, 0.34, 0.17], C1 = green ? [0.50, 0.55, 0.26] : [0.66, 0.58, 0.30], C2 = green ? [0.62, 0.66, 0.34] : [0.84, 0.76, 0.46];
      const base = pos.length / 3;
      const P = [[bx - wx * w, 0, bz - wz * w, C0], [bx + wx * w, 0, bz + wz * w, C0],
                 [bx + dx * lean * 0.4 - wx * w * 0.7, h * 0.55, bz + dz * lean * 0.4 - wz * w * 0.7, C1], [bx + dx * lean * 0.4 + wx * w * 0.7, h * 0.55, bz + dz * lean * 0.4 + wz * w * 0.7, C1],
                 [bx + dx * lean, h, bz + dz * lean, C2]];
      for (const p of P) { pos.push(p[0], p[1], p[2]); col.push(p[3][0] * v, p[3][1] * v, p[3][2] * v, 1); }
      idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
    }
    const nor = []; for (let i = 0; i < pos.length / 3; i++) nor.push(0, 1, 0);           // lit like the ground: no dark undersides
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.normals = nor; vd.colors = col; vd.indices = idx;
    const m = new BABYLON.Mesh("grassTuft", scene); vd.applyToMesh(m);
    const mat = new BABYLON.StandardMaterial("grassMat", scene);
    mat.diffuseColor = new BABYLON.Color3(1, 1, 1); mat.emissiveColor = new BABYLON.Color3(0.13, 0.12, 0.08); mat.specularColor = new BABYLON.Color3(0, 0, 0); mat.backFaceCulling = false;
    m.material = mat; m.isPickable = false;
    return m;
  }

  function init(scene) {
    const W = Game.world, R = Game.roads, rand = U.rng(C.seed + 4321), t0 = performance.now();
    const density = ((C.quality || {}).grass !== undefined ? C.quality.grass : 1) * (C.scatterDensity || 1);
    if (density <= 0) return;
    const lim = HALF - 170 * K - 25, mats = [];
    const buildings = Game.buildings.list.map((b) => ({ x: b.spec.x, z: b.spec.z, r: Math.hypot(b.spec.w, b.spec.d) / 2 + 0.8 }));
    const free = (x, z) => {
      if (Math.max(Math.abs(x), Math.abs(z)) > lim || W.slopeAt(x, z) > 0.5) return false;
      if (R && R.ready() && R.weight(x, z) > 0.04) return false;
      for (const b of buildings) if (Math.hypot(b.x - x, b.z - z) < b.r) return false;
      if (Game.rocks && Game.rocks.blocked && Game.rocks.blocked(x, z, 0)) return false;
      return true;
    };
    const clump = (cx, cz, n, rad) => {
      for (let i = 0; i < n; i++) {
        const a = rand() * 6.283, r = Math.sqrt(rand()) * rad, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (!free(x, z)) continue;
        const s = 0.7 + rand() * 0.9;
        mats.push(BABYLON.Matrix.Compose(new BABYLON.Vector3(s, s * (0.8 + rand() * 0.5), s), BABYLON.Quaternion.RotationYawPitchRoll(rand() * 6.283, 0, 0), new BABYLON.Vector3(x, W.heightAt(x, z) - 0.02, z)));
      }
    };
    // around every building, as if the ground there was once looked after
    for (const b of buildings) for (let k = 0, n = Math.round((3 + rand() * 3) * density); k < n; k++) {
      const a = rand() * 6.283, d = b.r + 2 + rand() * 14;
      clump(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, 5 + Math.floor(rand() * 8), 2.2);
    }
    // along the roads
    if (R && R.ready()) for (const path of R.paths) {
      for (let i = 4; i < path.pts.length - 4; i += Math.max(2, Math.round((11 + rand() * 9) / density))) {
        const p = path.pts[i], q = path.pts[i + 1]; let tx = q.x - p.x, tz = q.z - p.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const off = (rand() < 0.5 ? -1 : 1) * (p.w / 2 + 2 + rand() * 3);
        clump(p.x - tz * off, p.z + tx * off, 3 + Math.floor(rand() * 4), 1.8);
      }
    }
    // the dry riverbed
    for (let x = -lim; x < lim; x += 16 / density) clump(x, W.canyonZ(x) + (rand() - 0.5) * 60 * S, 6 + Math.floor(rand() * 5), 5);
    // against boulders
    if (Game.rocks && Game.rocks.clusters) for (const c of Game.rocks.clusters) clump(c.x + (rand() - 0.5) * c.r, c.z + (rand() - 0.5) * c.r, Math.round(6 * density), c.r + 1.5);

    const m = tuft(scene);
    // Dry grass and stones around the camps, clustered off the runway.
    // The two extra batches are cosmetic and never participate in hit tests.
    const debrisRand=U.rng(C.seed+873);
    const stones=[],blades=[];
    for(let i=0;i<185;i++){
      const base=i%3?W.teamASpawn:W.teamBBase;
      const theta=debrisRand()*Math.PI*2;
      const radius=5+debrisRand()*36;
      const px=base.x+Math.sin(theta)*radius,pz=base.z+Math.cos(theta)*radius;
      if(base===W.teamBBase && Math.abs(pz-base.z)<14)continue;
      if(!free(px,pz))continue;
      for(let j=0;j<12;j++){
        const x=px+(debrisRand()-.5)*3,z=pz+(debrisRand()-.5)*3;
        const grass=j<5 && i%3!==1;
        const scale=grass ? .32+debrisRand()*.55:.027+debrisRand()**3*.19;
        const size=new BABYLON.Vector3(scale,scale*(grass ? .84:.48),scale*(.57+debrisRand()*.72));
        const rot=BABYLON.Quaternion.RotationYawPitchRoll(debrisRand()*6.283,0,0);
        const offset=new BABYLON.Vector3(x,W.heightAt(x,z)-(grass ? .026:0),z);
        (grass?blades:stones).push(BABYLON.Matrix.Compose(size,rot,offset));
      }
    }
    function details(mesh,transforms){
      if(!transforms.length){mesh.dispose();return;}
      const buffer=new Float32Array(transforms.length*16);
      transforms.forEach((t,i)=>t.copyToArray(buffer,16*i));
      mesh.isPickable=false;
      mesh.thinInstanceSetBuffer("matrix",buffer,16,true);
      mesh.thinInstanceRefreshBoundingInfo(true);
      mesh.metadata={detailCount:transforms.length};
    }
    const stone=BABYLON.MeshBuilder.CreateIcoSphere("campStones",{radius:1,subdivisions:1,flat:true},scene);
    const rock=new BABYLON.StandardMaterial("dryStone",scene);
    rock.diffuseColor.set(.46,.36,.26);rock.specularColor.setAll(.015);
    stone.material=rock;
    details(stone,stones);
    details(tuft(scene),blades);
    const buf = new Float32Array(mats.length * 16);
    mats.forEach((mm, i) => mm.copyToArray(buf, i * 16));
    m.thinInstanceSetBuffer("matrix", buf, 16, true); m.thinInstanceRefreshBoundingInfo(true);
    console.log("[Last Advantage] grass: " + mats.length + " tufts in " + Math.round(performance.now() - t0) + " ms");
  }
  return { init };
})();
