import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {rallyBasinGeometry,rallyBasinSampler,rallyPlacements,rallyKitObstacles,rallyScenicHeight,shapeRallyRocks,kitMatrix,type RallyPlacement} from '../src/rally/layout';
import {planRallyVegetation} from '../src/rally/vegetation';
import {RALLY_KIT,RALLY_MESAS,rallyAssetURLs} from '../src/rally/assets';
import {conformMesa,MESA_FOOT,MESA_LEVEL} from '../src/rally/mesas';
import {planLooseRock,planCanyonCover,boxDistance,stoneExtent,looseStoneGeometry,STONE_RADIUS,ROCK_PRESET,COVER_PRESET,PEBBLE,TALUS_REACH} from '../src/rally/dressing';
import {sandstone} from '../src/rally/presentation';
import {projectRoad} from '../src/course/environment';
import {RALLY_ROUTE} from '../src/rally/route';
import {readGlbMesh,rockFit,rallyGround} from './fixtures/rock-fit';

const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
/**
 * What loadRallyPresentation hands the physics, recorded at 5470e7b (before pass 7) by running it in a browser
 * (.tools/graphics/rallypin.mjs): SHA-256 of JSON.stringify of each array. Node's V8 differs from the browser's in the
 * last bit of some Math results (at most 1.1e-13 m here), so the obstacle hash in Node is its own; numbers rounded to
 * 10 significant digits hash the same in both engines, and that is the cross-engine pin.
 */
export const RALLY_PHYSICS_5470E7B={browser:{support:'10f7bc3b81fab5ad7bbb55aace08db55d233876e50f8f6fc237bf05ed56ccad6',obstacles:'10d59039a75d3d8c11e247a22bb3f008aea1d1cc0f86477862b814f4694ab278'},
 node:{support:'10f7bc3b81fab5ad7bbb55aace08db55d233876e50f8f6fc237bf05ed56ccad6',obstacles:'09f59e329f0909853a0e0ce03b1f163d30f9565299f93e17f23100162656e4fe'},
 rounded:{support:'6257b1ae73dce541cf7ce3a0a63cd66078131c3ca19286fe8e9d5edbd4b1da7a',obstacles:'c666b71ac70b41d7f2f217df903549305485c8fdc001a5a45fa8e9c37f61cf3c'},
 supportVertices:198147,supportIndices:393216,obstacleCount:1769};
const rounded=(x:unknown)=>JSON.stringify(x,(_k,v)=>typeof v==='number'?+v.toPrecision(10):v);
export function rallyPhysics(){
 const basin=rallyBasinGeometry(),support={vertices:Array.from(basin.getAttribute('position').array),indices:Array.from(basin.index!.array)};
 const obstacles=[...rallyKitObstacles(rallyPlacements()),...planRallyVegetation(rallyScenicHeight).obstacles];
 return{support,obstacles};
}

test('pass 7 physics: Redstone support and obstacles are byte-identical to 5470e7b (recorded in a browser before any change)',()=>{
 const {support,obstacles}=rallyPhysics(),pin=RALLY_PHYSICS_5470E7B;
 assert.equal(support.vertices.length,pin.supportVertices);assert.equal(support.indices.length,pin.supportIndices);assert.equal(obstacles.length,pin.obstacleCount);
 assert.equal(sha(JSON.stringify(support)),pin.node.support,'support, exact');assert.equal(sha(JSON.stringify(obstacles)),pin.node.obstacles,'obstacles, exact in Node');
 assert.equal(sha(rounded(support)),pin.rounded.support,'support, as recorded in the browser');assert.equal(sha(rounded(obstacles)),pin.rounded.obstacles,'obstacles, as recorded in the browser');
 const rally=readFileSync('src/rally/presentation.ts','utf8');
 assert.ok(rally.includes('const placements=rallyPlacements();')&&rally.includes('const obstacles:CourseBox[]=rallyKitObstacles(placements);')&&rally.includes('obstacles.push(...vegetation.obstacles);'),'the race gets exactly these arrays');
 assert.ok(rally.includes("const support={vertices:Array.from(basinGeo.getAttribute('position').array),indices:Array.from(basinGeo.index!.array)};")&&rally.includes('basinGeo=rallyBasinGeometry()'));
 const vegetation=readFileSync('src/rally/vegetation.ts','utf8');assert.ok(vegetation.includes('const {trees,cover,obstacles}=planRallyVegetation(ground)'));
});

const buttes=()=>{const all=shapeRallyRocks(rallyPlacements());return [0,1,2].flatMap(v=>all['redstone-'+v].map((p,i)=>({p,v,i})))};
const glbTriangles=(file:string)=>{const m=readGlbMesh(file);return m.indices.length/3};

test('pass 7 buttes: where a car can touch one, the drawn rock stands within 0.3 m of its collision box (both ways)',()=>{
 // End to end: the exported meshes, drawn with the presentation's own transforms (kitMatrix; the far mesas baked onto
 // the basin by conformMesa), cut 0.2 to 1.4 m above the physical ground (the support meshes the race hands the physics).
 const basin=rallyBasinSampler(rallyBasinGeometry()),meshes=[0,1,2].map(v=>readGlbMesh(`public/assets/rally/redstone-${v}.glb`)),mesas=[0,1,2].map(v=>readGlbMesh('public'+RALLY_MESAS,'mesa_'+v));
 const worst={out:0,wall:0},count={butte:0,mesa:0};
 for(const {p,v,i} of buttes()){
  const fit=p.stretch?rockFit({positions:conformMesa(mesas[v].positions,p,basin),indices:mesas[v].indices},new THREE.Matrix4(),p,36):rockFit(meshes[v],kitMatrix(p),p,36);
  assert.ok(fit.samples>0,`redstone-${v}#${i} measured`);count[p.stretch?'mesa':'butte']++;
  assert.ok(fit.worstOut<=.3,`redstone-${v}#${i}: rock ${fit.worstOut.toFixed(2)} m outside its box`);assert.ok(fit.worstIn>=-.3,`redstone-${v}#${i}: invisible wall ${(-fit.worstIn).toFixed(2)} m`);
  worst.out=Math.max(worst.out,fit.worstOut);worst.wall=Math.max(worst.wall,-fit.worstIn)}
 assert.deepEqual(count,{butte:259,mesa:27});
 assert.ok(worst.out<.25&&worst.wall<.25,'with margin: '+JSON.stringify(worst));
});

test('pass 7 buttes: same or fewer triangles than the v2 butte (2,718); the far mesas their own forms; files listed and preloaded',()=>{
 for(const v of [0,1,2]){const t=glbTriangles(`public/assets/rally/redstone-${v}.glb`);assert.ok(t<=2718&&t>2000,`redstone-${v}: ${t}`)}
 for(const v of [0,1,2]){const t=readGlbMesh('public/assets/rally/redstone-mesas.glb','mesa_'+v).indices.length/3;assert.ok(t<=2718&&t>2000,`mesa_${v}: ${t}`)}
 assert.equal(RALLY_MESAS,'/assets/rally/redstone-mesas.glb');assert.ok(rallyAssetURLs().includes(RALLY_MESAS)&&!RALLY_KIT.includes('redstone-mesas' as never));
 const manifest=JSON.parse(readFileSync('public/assets/rally/scenery.json','utf8')) as {assets:{file:string;bytes:number}[]};
 for(const a of manifest.assets)assert.equal(readFileSync('public/assets/rally/'+a.file).length,a.bytes,a.file);
 assert.ok(manifest.assets.some(a=>a.file==='redstone-mesas.glb'));assert.ok(readFileSync('demo-assets.json','utf8').includes('"assets/rally/redstone-mesas.glb"'),'allowlisted for the demo build');
 assert.ok(MESA_FOOT*7.4>1.4+.6&&MESA_LEVEL>MESA_FOOT,'the box-true foot covers the car band at the smallest mesa scale, with room for the ground between vertices');
 const generator=readFileSync('scripts/build-rally-scenery.py','utf8');assert.ok(generator.includes('MESA_FOOT=.3')&&generator.includes("finish('redstone-mesas')"));
});

test('pass 7 far mesas: one mesh on its own ground, level from the bench up; the shader reads kit height from rkLocal',()=>{
 const p:RallyPlacement={x:0,y:10,z:0,scale:10,yaw:.3,stretch:2},ground=(x:number)=>10+x*.05,local=new Float32Array([1.75,0,0, 1.75,MESA_FOOT,0, 1.75,MESA_LEVEL,0, 0,6,0]),w=conformMesa(local,p,ground);
 assert.ok(Math.abs(w[1]-ground(w[0]))<1e-4&&Math.abs(w[4]-(ground(w[3])+MESA_FOOT*10))<1e-4,'the foot sits on its own ground');
 assert.ok(Math.abs(w[7]-(10+MESA_LEVEL*10))<1e-4&&Math.abs(w[10]-70)<1e-4,'bench and rim stay level');
 const rally=readFileSync('src/rally/presentation.ts','utf8');assert.ok(rally.includes("mesas.name='Rally_far_mesas'")&&rally.includes('if(p.stretch||isNear!==b.near||d>distance)continue;'),'mesas left out of the instanced batches');
 const m=new THREE.MeshStandardMaterial({vertexColors:true});sandstone(m,'mesas',true);const s=shaderStub();m.onBeforeCompile(s as never,undefined as never);
 assert.ok(s.vertexShader.startsWith('attribute vec2 rkLocal;')&&s.vertexShader.includes('rkRel=rkLocal.x;')&&s.vertexShader.includes('rkHeight=rkLocal.y;')&&s.fragmentShader.includes('rkLayer'),'kit height and beds for the mesas');
 assert.equal(m.customProgramCacheKey(),'rally-sandstone-v1-mesas');
 const r=new THREE.MeshStandardMaterial({vertexColors:true});sandstone(r,'redstone-0');const t=shaderStub();r.onBeforeCompile(t as never,undefined as never);
 assert.ok(!t.vertexShader.includes('rkLocal')&&t.vertexShader.includes('rkRel=transformed.y/6.13;')&&t.fragmentShader.includes('smoothstep(.12,.6,-rkN.y)')&&!t.fragmentShader.includes('rkLayer'),'kit buttes unchanged but for the ledge undersides');
});

test('pass 7 loose rock: talus within 0.28 m of a collision box, everything else under 15 cm; berm stones on the berm',()=>{
 const all=buttes().map(b=>b.p),stones=planLooseRock(all,rallyGround);let talus=0,berm=0;
 assert.ok(stones.length>3000&&stones.length<30000,String(stones.length));
 const g=looseStoneGeometry().getAttribute('position');let radius=0;for(let i=0;i<g.count;i++)radius=Math.max(radius,Math.hypot(g.getX(i),g.getZ(i)));assert.ok(radius<=STONE_RADIUS,'stone radius '+radius);
 for(const s of stones){const size=stoneExtent(s);
  if(size<PEBBLE){const d=projectRoad(RALLY_ROUTE,s.x,s.z).distance;if(d<9.5)berm++;continue}
  talus++;const reach=Math.min(...all.filter(p=>!p.stretch).map(p=>boxDistance(p,s.x,s.z)))+size/2;
  assert.ok(reach<=TALUS_REACH+1e-6&&TALUS_REACH<.3,`talus block reaches ${reach.toFixed(2)} m past its box`)}
 assert.ok(talus>800&&berm>1000,`${talus} talus blocks, ${berm} berm pebbles`);
 for(const s of stones.filter(s=>projectRoad(RALLY_ROUTE,s.x,s.z).distance<9.5))assert.ok(Math.abs(projectRoad(RALLY_ROUTE,s.x,s.z).distance-8.1)<.65,'berm stones only on the graded berm');
});

test('pass 7 canyon cover: P11 dry cards, 14.5 to 60 m out, clear of every collider; Low none, denser and further up the presets',()=>{
 const all=buttes().map(b=>b.p),placements=rallyPlacements(),obstacles=[...rallyKitObstacles(placements),...planRallyVegetation(rallyScenicHeight).obstacles];
 const cover=planCanyonCover(obstacles,all,rallyGround);assert.ok(cover.length>1500&&cover.length<20000,String(cover.length));
 for(const c of cover.filter((_,i)=>i%7===0)){const d=projectRoad(RALLY_ROUTE,c.x,c.z).distance;assert.ok(d>=14.5&&d<62,'off the stage: '+d.toFixed(1));
  assert.ok(obstacles.every(b=>{const co=Math.cos(b.yaw??0),si=Math.sin(b.yaw??0),dx=c.x-b.center[0],dz=c.z-b.center[2],u=dx*co-dz*si,v=dx*si+dz*co;return Math.abs(u)>=b.size[0]/2+1.5||Math.abs(v)>=b.size[2]/2+1.5}),'clear of colliders');
  assert.ok([1,2,3,6,7,10].includes(c.tile))}
 for(const preset of [ROCK_PRESET,COVER_PRESET]){assert.equal(preset.low.share,0);assert.ok(preset.medium.share<preset.high.share&&preset.high.share<=preset.ultra.share&&preset.medium.range<preset.high.range&&preset.high.range<preset.ultra.range)}
 const dressing=readFileSync('src/rally/dressing.ts','utf8');assert.ok(dressing.includes("plantMaterial(cards,{rows:3,topAtZero:true,name:'Rally_canyon_cover'})"),'alpha to coverage cards, never blended (plantMaterial)');
 const rally=readFileSync('src/rally/presentation.ts','utf8');assert.ok(rally.includes('const dressing=await loadRallyDressing(renderer,')&&rally.includes('dressing.update(camera,quality as GraphicsQuality)'));
});

const shaderStub=()=>({uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_fragment_begin>\n#include <aomap_fragment>\n#include <opaque_fragment>\n}'});
