import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import type {CourseRoute} from '../src/course/environment';
import {BARRIER_PROFILE,jerseyBarrierGeometry,roadSideOf,barrierMaterial} from '../src/presentation/harbor-barriers';
import {projectRoad} from '../src/course/environment';
import {CoverageGrid,routeDistanceGrid,planGroundCover,PlantField,plantMaterial,crossedCards,shrubCards,GROUND_COVER_PRESET,GRASS_TILES,TILE} from '../src/presentation/harbor-ground-cover';
import {expressLawnZone,expressPlantable,FEET,groundCasters} from '../src/presentation/harbor-set-dressing';
import {EXPRESS_ROUTE} from '../src/express/route';
import {LOT} from '../src/game/gymkhana';
import {sampleRoad} from '../src/course/environment';
import {planMassing,planGroves,hedgeBlock,groveMaterial,groveCard,planPalmCompanions,MASSING_PRESET,GROVE_PRESET,HEDGE_OFFSET} from '../src/presentation/harbor-massing';
import {TREE_LOD,TreeField,mergeTreeLOD,treeMeshMaterial} from '../src/presentation/harbor-trees';
import {existsSync} from 'node:fs';
import {warehouseDetail,dressKitBuildings,shadeFacades,rollerDoor,MODULE_FACADE} from '../src/presentation/harbor-buildings';
import {TREE_LINE_ATLAS,TREE_LINE_MESH_URLS,speedDressingURLs} from '../src/presentation/p11-assets';

const harbor=JSON.parse(readFileSync('public/assets/harbor/route.json','utf8')) as CourseRoute;
const shader=()=>({uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <lights_fragment_begin>\n#include <aomap_fragment>\n#include <opaque_fragment>\n}'});

test('Harbor barriers: a jersey profile that stays inside each collision box and close to its faces',()=>{
 const boxes=harbor.colliders.filter(b=>b.id.startsWith('barrier'));assert.equal(boxes.length,248);
 assert.equal(BARRIER_PROFILE[0][0],.23,'the toe is the full collision width');assert.ok(BARRIER_PROFILE.every(([w],i)=>i===0||w<=BARRIER_PROFILE[i-1][0]),'never wider going up');
 for(const [i,box] of boxes.entries()){
  const g=jerseyBarrierGeometry(box,roadSideOf(box,harbor),i),p=g.getAttribute('position'),yaw=box.yaw??0,[cx,cy,cz]=box.center,[sx,sy,sz]=box.size;
  let deepest=0;
  for(let k=0;k<p.count;k++){
   const dx=p.getX(k)-cx,dz=p.getZ(k)-cz,u=dx*Math.cos(yaw)-dz*Math.sin(yaw),a=dx*Math.sin(yaw)+dz*Math.cos(yaw),y=p.getY(k)-(cy-sy/2);
   assert.ok(Math.abs(u)<=sx/2+1e-4&&Math.abs(a)<=sz/2+1e-4&&y>=-1e-6&&y<=sy+1e-6,'inside the collision box');
   deepest=Math.max(deepest,sx/2-Math.abs(u));
  }
  assert.ok(deepest<=.081,'no part sits more than 8 cm inside the box (5 cm on the sides, the top edge chamfer 8)');
  if(i===0)assert.equal(g.getIndex()!.count/3,42,'42 triangles a barrier (was 10)');
  g.dispose();
 }
});

test('Harbor barriers: drain slots, notches, stencils and tyre marks are shader detail on a clone of the concrete',()=>{
 const source=new THREE.MeshStandardMaterial({name:'Quality_Mineral_Stucco'}),m=barrierMaterial(source,new THREE.Texture()),s=shader();
 m.onBeforeCompile(s as never,undefined as never);
 assert.notEqual(m,source);assert.equal(source.onBeforeCompile,THREE.Material.prototype.onBeforeCompile,'buildings keep the shared concrete untouched');
 for(const k of['bhDrain','bhNotch','bhStencil','bhTyre','bhScuff','bhGroove'])assert.ok(s.fragmentShader.includes(k),k);
 assert.ok(s.vertexShader.includes('attribute vec4 barrier;')&&'barrierStencil' in s.uniforms);
 // The road side is the side nearer the centre line.
 const left=harbor.colliders.find(b=>b.id==='barrier-0--1')!,right=harbor.colliders.find(b=>b.id==='barrier-0-1')!;
 assert.equal(roadSideOf(left,harbor),-roadSideOf(right,harbor));
});

test('ground cover: the lawn is read top-down from the scene, and distance to the road from the centre line',()=>{
 const grid=new CoverageGrid(0,0,10,10,.5);grid.triangle(0,0,10,0,0,10,1);grid.triangle(6,6,10,6,10,10,2);
 assert.equal(grid.at(1,1),1);assert.equal(grid.at(9,9),2,'hard only where the second triangle is (the first stops at x+z=10)');assert.equal(grid.at(4.2,4.2),1);
 assert.ok(grid.lawn(1,1)&&!grid.lawn(9.5,9.5));assert.ok(grid.edge(5.8,5.8,.6)===false&&grid.at(-1,-1)===0);
 const d=routeDistanceGrid(harbor,20),[x,z]=harbor.centerline[100];assert.ok(d.at(x,z)<1);
 const p=projectRoad(harbor,x+12,z);assert.ok(Math.abs(d.at(x+12,z)-p.distance)<1.2,'agrees with projectRoad within the 1 m cell');
});

test('ground cover: planted only behind the barriers, densest at the feet, the same every run',()=>{
 const palms=[{x:-16,z:-120},{x:-16,z:-60}],site={lawn:()=>true,edge:()=>false,feet:FEET.harbor,palms};
 const plants=planGroundCover(harbor,site,30),again=planGroundCover(harbor,site,30);
 assert.deepEqual(plants.slice(0,50),again.slice(0,50));assert.ok(plants.length>8000&&plants.length<90000,`${plants.length} plants on an all-lawn Harbor (pass 5b: denser fringe, open-lawn tufts)`);
 let nearest=Infinity,feet=0,open=0;for(const p of plants.filter((_,i)=>i%7===0)){const d=projectRoad(harbor,p.x,p.z).distance;nearest=Math.min(nearest,d);if(d<=FEET.harbor[1])feet++;else if(d>20&&d<=30)open++}
 assert.ok(nearest>=FEET.harbor[0]-.75,`nothing on the drivable side of the barriers (nearest ${nearest.toFixed(2)} m)`);
 assert.ok(feet/1.05>open/10*3,'the barrier feet carry several times the open-lawn density');
 assert.ok(plants.some(p=>p.tile===TILE.feather||p.tile===TILE.fountain),'ornamental rings round palm bases');
 assert.ok(plants.every(p=>p.height<1.6&&p.width<1.6),'low plants only: sightlines through corners stay open');
});

test('ground cover: presets (Low none), one alpha-tested draw without shadows, sway and range fade in the shader',()=>{
 assert.equal(GROUND_COVER_PRESET.low.share,0);assert.ok(GROUND_COVER_PRESET.medium.share<GROUND_COVER_PRESET.high.share&&GROUND_COVER_PRESET.high.share<=GROUND_COVER_PRESET.ultra.share);
 assert.ok(GROUND_COVER_PRESET.medium.range<GROUND_COVER_PRESET.high.range&&GROUND_COVER_PRESET.high.range<GROUND_COVER_PRESET.ultra.range);
 assert.equal(GRASS_TILES.length,8,'4 x 2 procedural atlas');
 const plants=Array.from({length:400},(_,i)=>({x:(i%20)*3,z:Math.floor(i/20)*3,yaw:0,width:.6,height:.4,tile:i%8,rank:(i*.618)%1}));
 const shared=plantMaterial(new THREE.Texture()),field=new PlantField(plants,crossedCards(2),shared.material,GROUND_COVER_PRESET,'test');
 assert.equal(field.mesh.castShadow,false);assert.ok(shared.material.alphaTest>0&&shared.material.alphaToCoverage&&!shared.material.transparent,'alpha tested, never blended');
 assert.equal(field.update(new THREE.Vector3(30,1,30),'low'),0);assert.equal(field.mesh.visible,false);
 const high=field.update(new THREE.Vector3(30,1,30),'high'),ultra=field.update(new THREE.Vector3(30,1,30),'ultra'),medium=field.update(new THREE.Vector3(30,1,30),'medium');
 assert.ok(medium<high&&high<ultra&&ultra<=400,`${medium} < ${high} < ${ultra}`);
 assert.ok(field.update(new THREE.Vector3(5000,1,5000),'ultra')===0,'nothing drawn far from the camera');
 const s={uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <begin_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <normal_fragment_begin>\n}'};shared.material.onBeforeCompile(s as never,undefined as never);
 assert.ok(s.vertexShader.includes('transformed*=gcFade')&&s.vertexShader.includes('gcWind')&&'gcWind' in s.uniforms);
 shared.wind.value=0;assert.equal((s.uniforms.gcWind as {value:number}).value,0,'reduced motion stops the sway (same uniform)');
 field.dispose();
});

test('Express lawn mirrors the land shader: no plants on the quay apron or in the warehouse yards',()=>{
 assert.equal(expressLawnZone(20,-300),false,'quay apron');assert.equal(expressLawnZone(-42,-58),false,'yard round the inner warehouses (centred on each, z = -58 - 94 i)');assert.equal(expressLawnZone(-42,-105),true,'lawn between two yards');
 assert.equal(expressLawnZone(-20,-500),true);assert.equal(expressLawnZone(-42,-900),true,'yards stop at z -745');
 assert.ok(FEET.express[0]>11.2,'behind the 11.2 m rail line');assert.ok(FEET.harbor[0]>10.23,'behind the barrier face');
});

test('massing: hedge runs on straights only, a few metres behind the barriers; groves far from the road and buildings',()=>{
 const site={lawn:()=>true,edge:()=>false,feet:FEET.harbor,palms:[]},{hedges,shrubs}=planMassing(harbor,site,HEDGE_OFFSET.harbor);
 assert.ok(hedges.length>150&&shrubs.length>20,`${hedges.length} hedge segments, ${shrubs.length} shrubs`);
 for(const h of hedges){const p=projectRoad(harbor,h.x,h.z);assert.ok(Math.abs(p.distance-HEDGE_OFFSET.harbor)<1.3,'on the hedge line');
  const a=Math.atan2(sampleRoad(harbor,p.progress+15).dx,sampleRoad(harbor,p.progress+15).dz),c=Math.atan2(sampleRoad(harbor,p.progress-15).dx,sampleRoad(harbor,p.progress-15).dz);
  assert.ok(Math.abs(Math.atan2(Math.sin(a-c),Math.cos(a-c)))<.45,'never in a corner (sightlines)');
  assert.ok(Math.abs(Math.cos(h.yaw)*p.dx-Math.sin(h.yaw)*p.dz)>.95,'runs along the road');assert.ok(h.height<1.1,'clipped low')}
 assert.equal(hedgeBlock().getIndex()!.count/3,10);
 const buildings=[{x:420,z:0}],groves=planGroves(harbor,[-380,-720,760,680],x=>x>-20,buildings);
 assert.ok(groves.length>60,`${groves.length} trees`);assert.deepEqual(groves,planGroves(harbor,[-380,-720,760,680],x=>x>-20,buildings));
 for(const t of groves.filter((_,i)=>i%3===0)){assert.ok(projectRoad(harbor,t.x,t.z).distance>=85-18.5,'groves stay clear of the road');assert.ok(Math.hypot(t.x-420,t.z)>=28,'and of buildings')}
 for(const preset of[MASSING_PRESET,GROVE_PRESET])assert.equal(preset.low.share,0,'Low: no new plant clusters');
 const m=groveMaterial(new THREE.Texture());assert.ok(m instanceof THREE.MeshStandardMaterial&&m.alphaTest>0&&m.alphaToCoverage&&!m.transparent,'lit, alpha tested, never blended');
 const s={uniforms:{},vertexShader:'void main(){\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n}'};m.onBeforeCompile(s as never,undefined as never);
 assert.ok(s.vertexShader.includes('objectNormal=vec3(0.,1.,0.)'),'shaded as the ground is, so night darkens it like the rest');
 assert.ok(speedDressingURLs('harbor').includes(TREE_LINE_ATLAS)&&speedDressingURLs('express').includes(TREE_LINE_ATLAS));
 assert.ok((JSON.parse(readFileSync('demo-assets.json','utf8')).assets as string[]).includes(TREE_LINE_ATLAS.slice(1)),'the live build ships the tree atlas');
});

test('buildings: warehouse detail merged into the kit primitives, inside its walls by a few centimetres; facade shading chains',()=>{
 const detail=warehouseDetail();let tris=0;
 for(const g of Object.values(detail)){g.computeBoundingBox();const b=g.boundingBox!;assert.ok(b.max.x<=12.4&&b.min.x>=-12.4&&b.min.z>=-11.25&&b.max.z<=11.25&&b.max.y<=7.6&&b.min.y>=-1e-6,'within 0.25 m of the warehouse walls');tris+=g.getIndex()!.count/3}
 assert.ok(tris>400&&tris<1200,`${tris} triangles a warehouse`);assert.equal(rollerDoor(0,4,0,4,0,10).getIndex()!.count/3,40);
 const kit=new THREE.Group(),stucco=new THREE.MeshStandardMaterial({name:'Quality_Mineral_Stucco'}),alu=new THREE.MeshStandardMaterial({name:'Quality_Aluminum'});
 const wall=new THREE.Mesh(new THREE.BoxGeometry(24,7.5,22),stucco);wall.name='kit_warehouse__Quality_Mineral_Stucco';const trim=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),alu);trim.name='kit_warehouse__Quality_Aluminum';kit.add(wall,trim);
 const report=dressKitBuildings(kit);assert.equal(report.taggedFacades,1);assert.ok(trim.geometry.getIndex()!.count/3>12+100,'doors and pipes joined the aluminium primitive (no new mesh)');assert.equal(kit.children.length,2);
 assert.deepEqual(Array.from(wall.geometry.getAttribute('facade').array.slice(0,2)),MODULE_FACADE.warehouse);
 const facades=shadeFacades(kit,true);assert.deepEqual(facades,{concrete:1,glass:0});
 const s={uniforms:{} as Record<string,{value:number}>,vertexShader:'void main(){\n#include <project_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>\n}'};stucco.onBeforeCompile(s as never,undefined as never);
 assert.ok(s.fragmentShader.includes('fcSeam')&&s.fragmentShader.includes('totalEmissiveRadiance+=fcOn')&&s.uniforms.facadeNight.value===1);
 assert.ok(stucco.customProgramCacheKey().endsWith('|harbor-facade-v1'));
});

test('grounding: barrier contact strips, building and palm shade, all within reach of the road',()=>{
 const casters=groundCasters(new THREE.Group(),harbor,{hedges:[{x:0,z:-100,yaw:0,width:2.4,height:1,tile:8,rank:0}],shrubs:[]});
 assert.equal(casters.filter(c=>c.opacity===0).length,248*4,'four contact blobs a barrier, no sun shadow of their own');
 assert.ok(casters.every(c=>projectRoad(harbor,c.x,c.z).distance<60));
 assert.ok(casters.some(c=>c.opacity===.5&&c.high===1),'hedges shade the lawn');
 const route=readFileSync('src/express.ts','utf8');assert.ok(route.includes('groundSource.casters.push(...setDressing.ground.casters)'),'handed to the existing ground light');
});

test('Express set dressing keeps out of the walled Gymkhana Lot (drivable in ?gymkhana=1; plants would not collide)',()=>{
 const inLot=(p:{x:number;z:number})=>Math.abs(p.x-LOT.cx)<=LOT.w/2+1&&Math.abs(p.z-LOT.cz)<=LOT.l/2+1;
 assert.equal(expressPlantable(LOT.cx,LOT.cz),false);assert.equal(expressPlantable(LOT.cx+LOT.w/2+2,LOT.cz),false,'3 m round the walls');
 assert.equal(expressPlantable(LOT.cx,LOT.cz-LOT.l/2-6),true,'open lawn beyond it');
 const site={lawn:expressPlantable,edge:(x:number,z:number)=>!expressLawnZone(x+.6,z)||!expressLawnZone(x-.6,z),feet:FEET.express,palms:[]};
 const massing=planMassing(EXPRESS_ROUTE,site,HEDGE_OFFSET.express),groves=planGroves(EXPRESS_ROUTE,[-860,-1460,15,460],(x,z)=>x<11&&expressPlantable(x,z),[]);
 assert.ok(massing.shrubs.length>500&&groves.length>500,'Express is still planted');
 for(const [name,list] of [['ground cover',planGroundCover(EXPRESS_ROUTE,site)],['hedges',massing.hedges],['shrubs',massing.shrubs],['trees',groves]] as const)assert.equal(list.filter(inLot).length,0,name);
});

// Graphics pass 5b: Harbor vegetation refinement.
const shaderOf=(m:THREE.Material)=>{const s={uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <aomap_fragment>\n}'};m.onBeforeCompile(s as never,undefined as never);return s};

test('pass 5b trees: eucalyptus meshes near the camera, the imposter far; Low none, Medium no LOD1; meshes culled to the view',()=>{
 assert.deepEqual(TREE_LOD.low,{near:0,mid:0});assert.equal(TREE_LOD.medium.near,0);assert.ok(TREE_LOD.medium.mid>0);
 for(const q of['high','ultra'] as const)assert.ok(TREE_LOD[q].near>=150&&TREE_LOD[q].mid>TREE_LOD[q].near&&TREE_LOD[q].mid<GROVE_PRESET[q].range);
 const tree=(z:number,rank:number)=>({x:0,z,yaw:0,width:1,height:1,tile:0,rank});
 const trees=[tree(-100,.1),tree(-200,.2),tree(-500,.3),tree(100,.4),tree(-1400,.5)];
 const field=new TreeField(trees,[new THREE.BoxGeometry(),new THREE.BoxGeometry()],new THREE.MeshStandardMaterial(),groveCard(),new THREE.MeshStandardMaterial(),GROVE_PRESET,'t');
 const cam=new THREE.PerspectiveCamera(42,16/9,.1,3000);cam.position.set(0,1.2,0);cam.lookAt(0,1.2,-10);cam.updateMatrixWorld();
 assert.deepEqual([...field.update(cam.position,'high',cam)],[1,1,1],'LOD1 at 100 m, LOD2 at 200 m, imposter at 500 m; the tree behind is culled, the one past range not drawn');
 assert.deepEqual([...field.update(cam.position,'medium',cam)],[0,1,2],'Medium: LOD2 near, imposters beyond');
 assert.deepEqual([...field.update(cam.position,'low',cam)],[0,0,0]);
 assert.deepEqual([...field.update(cam.position,'high')],[2,1,1],'without a camera nothing is culled');
 assert.ok(field.meshes.length===3&&field.meshes.every(m=>!m.castShadow&&!m.frustumCulled));
 const fallback=new TreeField(trees,[null,null],null,groveCard(),new THREE.MeshStandardMaterial(),GROVE_PRESET,'f');
 assert.deepEqual([...fallback.update(cam.position,'high',cam)],[0,0,4],'no meshes: every tree in range is an imposter');assert.equal(fallback.meshes.length,1);
});

test('pass 5b tree meshes: bark and leaves in one draw per LOD, leaves lit from their own side, shipped as geometry-only files',()=>{
 const scene=new THREE.Group(),bark=new THREE.BoxGeometry(),leaf=new THREE.PlaneGeometry();
 bark.setAttribute('color',new THREE.BufferAttribute(new Uint16Array(bark.getAttribute('position').count*4).fill(30000),4,true));leaf.setAttribute('color',new THREE.BufferAttribute(new Float32Array(leaf.getAttribute('position').count*3).fill(.5),3));
 scene.add(new THREE.Mesh(bark,new THREE.MeshStandardMaterial({name:'eucalyptus bark.001'})),new THREE.Mesh(leaf,new THREE.MeshStandardMaterial({name:'eucalyptus leaf card.001'})));
 const merged=mergeTreeLOD(scene),part=Array.from(merged.getAttribute('treePart').array);
 assert.equal(part.length,bark.getAttribute('position').count+leaf.getAttribute('position').count);assert.ok(part.includes(0)&&part.includes(1));
 assert.equal(merged.getAttribute('color').itemSize,3);assert.ok(Math.abs(merged.getAttribute('color').getX(0)-30000/65535)<1e-3,'wind weights kept');
 const {material}=treeMeshMaterial(new THREE.Texture());assert.ok(material.alphaToCoverage&&material.alphaTest>0&&!material.transparent);
 const s=shaderOf(material);assert.ok(s.fragmentShader.includes('vTreePart')&&s.fragmentShader.includes('normal=normalize(vNormal)'),'two-sided leaves keep the authored normal');
 for(const route of['harbor','express'] as const)assert.ok([...TREE_LINE_MESH_URLS.lods,TREE_LINE_MESH_URLS.leaves].every(u=>speedDressingURLs(route).includes(u)));
 const hosted=JSON.parse(readFileSync('demo-assets.json','utf8')).assets as string[];
 for(const [i,url] of TREE_LINE_MESH_URLS.lods.entries()){
  assert.ok(hosted.includes(url.slice(1))&&url.includes('/runtime-scenery/'),url);const bytes=readFileSync('public'+url),j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  const tris=j.meshes.flatMap((m:{primitives:{indices:number}[]})=>m.primitives).reduce((n:number,p:{indices:number})=>n+j.accessors[p.indices].count/3,0);
  assert.ok(!j.images&&tris===[3000,600][i],`${url}: geometry only, ${tris} triangles`)}
 assert.ok(hosted.includes(TREE_LINE_MESH_URLS.leaves.slice(1))&&existsSync('public'+TREE_LINE_MESH_URLS.leaves));
 assert.equal(readFileSync('public'+TREE_LINE_MESH_URLS.leaves).readUInt32LE(20),2048,'the half-size leaf atlas (top mip dropped)');
 assert.ok(!hosted.includes('assets/p11/ridge-trees/eucalyptus-leaves-baseColor.ktx2'),'the 4096 px original is not shipped');
});

test('pass 5b palm clusters: companions on lawn, behind the barrier line, never nearer the road, spaced, in the parent cell',()=>{
 const palms=[{x:20,z:0,cell:'a'},{x:-22,z:60,cell:'b'},{x:5,z:120,cell:'c'},{x:60,z:200,cell:'d'},{x:18,z:300,cell:'e'},{x:-30,z:400,cell:'f'}];
 const lawn=(x:number)=>Math.abs(x)>11,road=(x:number)=>Math.abs(x),cell=(x:number,z:number)=>{let best='',bd=45;for(const p of palms){const d=Math.hypot(p.x-x,p.z-z);if(d<bd){bd=d;best=p.cell}}return best};
 const out=planPalmCompanions(palms,(x)=>lawn(x),(x)=>road(x),cell),again=planPalmCompanions(palms,(x)=>lawn(x),(x)=>road(x),cell);
 assert.deepEqual(out,again);assert.ok(out.length>0);
 assert.ok(out.every(c=>![2,3].includes(c.parent)),'only palms 12-45 m from the road get companions');
 for(const c of out){const p=palms[c.parent];assert.ok(lawn(c.x)&&road(c.x)>=12.3&&road(c.x)>=road(p.x)-.5&&cell(c.x,c.z)===p.cell&&c.scale>=.72&&c.scale<=.95);
  assert.ok([...palms,...out.filter(o=>o!==c)].every(q=>Math.hypot(q.x-c.x,q.z-c.z)>=2.2))}
 const dressing=readFileSync('src/presentation/harbor-set-dressing.ts','utf8');
 assert.ok(dressing.indexOf('addPalmClusters(root,route')<dressing.indexOf('palms:palmBases(root)'),'clusters join the scene before grass rings and shade read the palms');
 assert.ok(dressing.includes("options.quality!=='low'?addPalmClusters")&&dressing.includes("quality==='low'?e.base:e.full"),'Low plants no companions, and a switch to Low hides them');
 assert.ok(dressing.includes("options.quality==='low'?{hedges:[],shrubs:[]}:massing"),'Low bakes no shade for the hedges and shrubs it does not draw');
 assert.ok(readFileSync('src/express.ts','utf8').includes("night:preset==='night',quality:graphics})"),'the load-time preset reaches the set dressing');
});

test('pass 5b grass and shrubs: lawn-coloured blades, a denser taller fringe, open-lawn tufts, rounded leafy shrubs, turf sheen',()=>{
 for(const t of[TILE.short,TILE.medium,TILE.wild,TILE.flowering]){const g=GRASS_TILES[t];for(const c of[g.base,g.tip])assert.ok(c[1]>c[0]&&c[2]<c[1]*.55,`tile ${t} is lawn green`);assert.ok(g.dry<=.1)}
 const site={lawn:()=>true,edge:()=>false,feet:FEET.harbor,palms:[]},plants=planGroundCover(harbor,site,30);
 const at=(p:{x:number;z:number})=>projectRoad(harbor,p.x,p.z).distance,feet=plants.filter(p=>at(p)<=FEET.harbor[1]);
 assert.ok(feet.length/harbor.length/2>4,`${(feet.length/harbor.length/2).toFixed(1)} fringe tufts a metre of barrier`);assert.ok(feet.filter(p=>p.height>=.45).length/feet.length>.9,'taller at the feet (a few open-lawn tufts from the next cell stray in)');
 const open=plants.filter(p=>p.width>=.8&&p.height<=.375&&at(p)>20);assert.ok(open.length/(harbor.length*2*10)>.08,'low tufts across the open lawn');
 const g=shrubCards(3),y=g.getAttribute('position'),n=g.getAttribute('normal');for(let i=0;i<y.count;i++)assert.ok(y.getY(i)>.5?n.getY(i)>.6:n.getY(i)<0,'shrub normals round off: up at the top, out and down at the foot');
 assert.ok(shaderOf(plantMaterial(new THREE.Texture()).material).fragmentShader.includes('indirectSpecular*=.3'),'plants lose the sky sheen like the turf');
});

test('pass 5b warehouses: no clerestory band of our own (it ran into the kit windows, one long blue strip on Express)',()=>{
 assert.ok(!('Quality_Glazing' in warehouseDetail()));assert.ok(Object.keys(warehouseDetail()).length===2);
});
