import * as THREE from 'three';
import {projectRoad,type CourseRoute} from '../course/environment';
import type {GraphicsQuality} from './graphics-settings';
import type {GroundCaster} from './ground-light';
import {dressHarborBarriers} from './harbor-barriers';
import {rasterizeGround,planGroundCover,plantMaterial,crossedCards,shrubCards,PlantField,grassAtlas,GROUND_COVER_PRESET,type CoverSite,type Plant} from './harbor-ground-cover';
import {shadeFacades} from './harbor-buildings';
import {LOT as GYMKHANA_LOT} from '../game/gymkhana';
import {planPalmCompanions,planMassing,planGroves,hedgeBlock,groveCard,groveMaterial,loadGroveAtlas,MASSING_PRESET,GROVE_PRESET,HEDGE_OFFSET,type PalmSpot} from './harbor-massing';
import {TreeField,loadTreeMeshes} from './harbor-trees';

/**
 * Harbor district set dressing (graphics pass 5): the flat harbour routes read as a built, planted waterfront. Everything
 * here is presentation only and sits outside the drivable area (behind the barriers or rails); colliders, routes and
 * physics are untouched.
 */
export type SetDressingOptions={place:'harbor'|'express';route:CourseRoute;root:THREE.Object3D;night:boolean;/** The preset at load: Low plants no palm companions. */quality?:GraphicsQuality};
/** Barrier or rail feet, lawn side, as centre-line distance (m): Harbor barriers sit at 10 m, Express rails at 11.2 m. */
export const FEET:Record<SetDressingOptions['place'],[number,number]>={harbor:[10.26,11.3],express:[11.45,12.5]};
const PLANT_BAND=50;

/** GLSL mod for negative numbers, as the Express land shader uses it. */
const glslMod=(a:number,b:number)=>a-b*Math.floor(a/b);
/** Express lawn is one plane; its shader paints the quay apron (x > 12.5) and the warehouse yards as concrete. */
export function expressLawnZone(x:number,z:number){
 if(x>12.5)return false;
 const yard=Math.abs(x+42)<31&&Math.abs(glslMod(z+105,94)-47)<27&&z>=-745&&z<=-30;return!yard;
}
/** Express land that may be planted: the lawn zone, minus the strip at the quay rail and the walled Gymkhana Lot (a
 *  drivable asphalt pad in ?gymkhana=1 free drives; plants there would look solid but not collide), 3 m round its walls. */
export function expressPlantable(x:number,z:number){
 const lot=Math.abs(x-GYMKHANA_LOT.cx)<=GYMKHANA_LOT.w/2+3&&Math.abs(z-GYMKHANA_LOT.cz)<=GYMKHANA_LOT.l/2+3;
 return expressLawnZone(x,z)&&!(x>11.8&&x<13.2)&&!lot;
}
function routeBounds(route:CourseRoute,margin:number):[number,number,number,number]{let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;for(const [x,z] of route.centerline){x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z)}return[x0-margin,z0-margin,x1+margin,z1+margin]}
function palmBases(root:THREE.Object3D){const out:{x:number;z:number}[]=[],m=new THREE.Matrix4(),p=new THREE.Vector3();root.updateMatrixWorld(true);
 root.traverse(o=>{if(!(o instanceof THREE.InstancedMesh))return;const harbor=typeof o.userData.module==='string'&&o.userData.module.startsWith('palm')&&o.userData.lodLevel===0&&/Bark/.test((o.material as THREE.Material).name),express=/^Express_palm/.test(o.name)&&/Bark/.test((o.material as THREE.Material).name);if(!harbor&&!express)return;
  for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);p.setFromMatrixPosition(m);out.push({x:p.x,z:p.z})}});
 return out}
const BUILDING=/^(terminal|warehouse|service|pavilion|paddock|waterfrontHall\d|shore[012]|lift|gantry)$/;
/** Building positions (one per placement), for keeping groves clear of them. */
function buildingSpots(root:THREE.Object3D){const out:{x:number;z:number}[]=[],m=new THREE.Matrix4(),p=new THREE.Vector3();
 root.traverse(o=>{if(!(o instanceof THREE.InstancedMesh))return;const module=typeof o.userData.module==='string'?o.userData.module:o.name.match(/^Express_([A-Za-z]+\d?)_/)?.[1];if(!module||!BUILDING.test(module)||o.userData.lodLevel>0)return;
  for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);p.setFromMatrixPosition(m);if(!out.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<1))out.push({x:p.x,z:p.z})}});
 return out}
/** Ground the bake shades on Harbor: lawn, paving, quay, planted beds and the race asphalt. Express patches its own. */
const HARBOR_GROUND=/^(Quality_Maintained_Turf|Quality_Cast_Concrete|Harbor_Concrete|Quality_Quay_Concrete|Quality_Planted_Ground|P11_race_asphalt)$/;
function harborGround(root:THREE.Object3D,route:CourseRoute,massing:{hedges:Plant[];shrubs:Plant[]}){
 const meshes:THREE.Mesh[]=[];root.traverse(o=>{if(o instanceof THREE.Mesh&&!Array.isArray(o.material)&&HARBOR_GROUND.test((o.material as THREE.Material).name))meshes.push(o)});
 return{meshes,casters:groundCasters(root,route,massing)};
}
/**
 * Casters within 60 m of the road (the bake covers them at ~0.25 m a texel; far groves stay out of it): barrier contact
 * strips, building footprints with long low-sun shadows, palm crowns, planters, hedges and shrubs.
 */
export function groundCasters(root:THREE.Object3D,route:CourseRoute,massing:{hedges:Plant[];shrubs:Plant[]}){
 const casters:GroundCaster[]=[],near=(x:number,z:number)=>projectRoad(route,x,z).distance<60,m=new THREE.Matrix4(),p=new THREE.Vector3(),s=new THREE.Vector3(),q=new THREE.Quaternion(),box=new THREE.Box3();
 for(const b of route.colliders)if(b.id.startsWith('barrier')){const yaw=b.yaw??0,lx=Math.sin(yaw),lz=Math.cos(yaw);for(const t of[-.375,-.125,.125,.375])casters.push({x:b.center[0]+lx*t*b.size[2],z:b.center[2]+lz*t*b.size[2],low:0,high:.8,radius:.3,opacity:0,contact:.45,contactRadius:1.1})}
 root.updateMatrixWorld(true);
 root.traverse(o=>{if(!(o instanceof THREE.InstancedMesh)||o.userData.lodLevel>0)return;const module=typeof o.userData.module==='string'?o.userData.module:o.name.match(/^Express_([A-Za-z]+\d?)_/)?.[1];if(!module)return;
  const palm=/^palm/.test(module)&&/Frond/.test((o.material as THREE.Material).name),building=BUILDING.test(module)&&/Stucco|Aluminum/.test((o.material as THREE.Material).name),planter=/^(planter|plantgroup)$/.test(module)&&/Leaflets/.test((o.material as THREE.Material).name);
  if(!palm&&!building&&!planter)return;o.geometry.computeBoundingBox();const g=o.geometry.boundingBox!;
  for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);m.decompose(p,q,s);if(!near(p.x,p.z))continue;box.copy(g).applyMatrix4(m);const sx=box.max.x-box.min.x,sz=box.max.z-box.min.z,cx=(box.min.x+box.max.x)/2,cz=(box.min.z+box.max.z)/2;
   if(palm)casters.push({x:p.x,z:p.z,low:box.min.y-p.y,high:box.max.y-p.y,radius:Math.max(sx,sz)*.32,opacity:.55,contact:.5,contactRadius:.8});
   else if(building){if(casters.some(c=>c.opacity===.85&&Math.hypot(c.x-cx,c.z-cz)<1))continue;casters.push({x:cx,z:cz,low:0,high:box.max.y-p.y,radius:Math.max(sx,sz)*.46,opacity:.85,contact:.55,contactRadius:Math.max(sx,sz)*.55})}
   else casters.push({x:cx,z:cz,low:.2,high:box.max.y-p.y,radius:Math.max(sx,sz)*.5,opacity:.4,contact:.5,contactRadius:Math.max(sx,sz)*.6});
  }});
 for(const h of massing.hedges)if(near(h.x,h.z))casters.push({x:h.x,z:h.z,low:0,high:h.height,radius:h.width*.5,opacity:.5,contact:.5,contactRadius:h.width*.45});
 for(const sh of massing.shrubs)if(near(sh.x,sh.z))casters.push({x:sh.x,z:sh.z,low:.15,high:sh.height,radius:sh.width*.45,opacity:.4,contact:.45,contactRadius:sh.width*.5});
 return casters;
}
/** Far land for groves: Harbor's east land and the west bank's strip (the basin between is water); Express west of the quay. */
const GROVE_AREA={harbor:[-380,-720,760,680],express:[-860,-1460,15,460]} as const;
const groveLand={harbor:(x:number,_z:number)=>x>-20||x>-385&&x<-100,express:(x:number,z:number)=>x<11&&expressPlantable(x,z)};

/** Harbor palm clusters (pass 5b): appends the planned companions to every LOD and piece of their parent's instance
 *  cell, in place (same meshes, same draws), before anything reads the palm positions (grass rings, shade). */
function addPalmClusters(root:THREE.Object3D,route:CourseRoute,lawn:(x:number,z:number)=>boolean){
 const extended:{mesh:THREE.InstancedMesh;base:number;full:number}[]=[];
 const groups=new Map<string,THREE.InstancedMesh[]>();
 root.traverse(o=>{if(o instanceof THREE.InstancedMesh&&typeof o.userData.module==='string'&&o.userData.module.startsWith('palm')){const key=o.name.split('__lod')[0];groups.set(key,[...(groups.get(key)??[]),o])}});
 const spots:(PalmSpot&{group:string;index:number})[]=[],m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
 for(const [key,meshes] of groups)for(let i=0;i<meshes[0].count;i++){meshes[0].getMatrixAt(i,m);p.setFromMatrixPosition(m);spots.push({x:p.x,z:p.z,cell:key,group:key,index:i})}
 // The cell of a point is the group whose palms are nearest within 45 m (instance cells are 90 m squares).
 const cell=(x:number,z:number)=>{let best='',bd=45;for(const t of spots){const d=Math.hypot(t.x-x,t.z-z);if(d<bd){bd=d;best=t.cell}}return best};
 const companions=planPalmCompanions(spots,lawn,(x,z)=>projectRoad(route,x,z).distance,cell),y=new THREE.Vector3(0,1,0);
 for(const [key,meshes] of groups){const mine=companions.filter(c=>spots[c.parent].group===key);if(!mine.length)continue;
  const extra=new Float32Array(mine.length*16);mine.forEach((c,k)=>{meshes[0].getMatrixAt(spots[c.parent].index,m);m.decompose(p,q,s);m.compose(p.set(c.x,p.y,c.z),q.setFromAxisAngle(y,c.yaw),s.multiplyScalar(c.scale));m.toArray(extra,k*16)});
  for(const mesh of meshes){const n=mesh.count,old=mesh.instanceMatrix,array=new Float32Array((n+mine.length)*16);array.set((old.array as Float32Array).subarray(0,n*16));array.set(extra,n*16);
   mesh.instanceMatrix=new THREE.InstancedBufferAttribute(array,16).setUsage(old.usage);mesh.count=n+mine.length;mesh.instanceColor=null;mesh.computeBoundingBox();mesh.computeBoundingSphere();extended.push({mesh,base:n,full:n+mine.length})}}
 return{count:companions.length,extended};
}
export async function loadSetDressing(renderer:THREE.WebGLRenderer,options:SetDressingOptions){
 const {place,route,root}=options,started=performance.now();
 const barriers=place==='harbor'?dressHarborBarriers(root,route):undefined,facades=shadeFacades(root,options.night);
 // Ground cover: the lawn is read from the scene itself (turf vs paving, road, roofs and water), then planted.
 const grid=rasterizeGround(root,routeBounds(route,PLANT_BAND+6),.5,place==='express'?(mesh)=>mesh.name==='Express_land'?1:2:undefined);
 // Palm clusters (pass 5b): companions are appended after each cell's own palms, so a later switch to Low hides them by count.
 const palms=place==='harbor'&&options.quality!=='low'?addPalmClusters(root,route,(x,z)=>grid.lawn(x,z)):{count:0,extended:[]},palmCompanions=palms.count;
 const site:CoverSite={lawn:place==='express'?(x,z)=>grid.lawn(x,z)&&expressPlantable(x,z):(x,z)=>grid.lawn(x,z),edge:(x,z)=>grid.edge(x,z,.6)||place==='express'&&!expressLawnZone(x+.6,z)||place==='express'&&!expressLawnZone(x-.6,z),feet:FEET[place],palms:palmBases(root)};
 const plants=planGroundCover(route,site,PLANT_BAND),atlas=grassAtlas(),shared=plantMaterial(atlas);
 const cover=new PlantField(plants,crossedCards(2),shared.material,GROUND_COVER_PRESET,place+'_ground_cover');root.add(cover.mesh);
 // Horizon and massing: hedge runs and shrub groups behind the barriers, eucalyptus groves on the far land.
 const massing=planMassing(route,site,HEDGE_OFFSET[place]),mid=plantMaterial(atlas);
 const hedges=new PlantField(massing.hedges,hedgeBlock(),mid.material,MASSING_PRESET,place+'_hedges',40),shrubs=new PlantField(massing.shrubs,shrubCards(3),mid.material,MASSING_PRESET,place+'_shrubs',40);
 const inGrid=(x:number,z:number)=>x>grid.x0&&z>grid.z0&&x<grid.x0+grid.cols*grid.cell&&z<grid.z0+grid.rows*grid.cell;
 const groves=planGroves(route,[...GROVE_AREA[place]],(x,z)=>inGrid(x,z)?site.lawn(x,z):groveLand[place](x,z),buildingSpots(root)),groveAtlas=await loadGroveAtlas(renderer),treeMaterial=groveMaterial(groveAtlas),treeMeshes=await loadTreeMeshes(renderer);
 // Pass 5b: the nearest grove trees are real eucalyptus meshes (LOD1, LOD2), the far ones the imposter (harbor-trees.ts).
 const trees=new TreeField(groves,treeMeshes?.geometries??[null,null],treeMeshes?.material??null,groveCard(),treeMaterial,GROVE_PRESET,place+'_tree_line');root.add(hedges.mesh,shrubs.mesh,...trees.meshes);
 // Grounding (ground-light.ts, already used by Ridge and Redstone): baked sun shade and contact shade from barriers,
 // buildings, palms, planters, hedges and shrubs on the ground, paving, road and plants within reach of the road.
 // Low draws no hedges or shrubs, so it bakes no shade for them either (pass 5 baked it on every preset).
 const shading=options.quality==='low'?{hedges:[],shrubs:[]}:massing;
 const ground=place==='harbor'?harborGround(root,route,shading):{meshes:[] as THREE.Mesh[],casters:groundCasters(root,route,shading)};
 ground.meshes.push(cover.mesh,hedges.mesh,shrubs.mesh);
 const planMs=Math.round(performance.now()-started);let drawn=0,disposed=false;
 return{
  update(camera:THREE.Vector3,time:number,quality:GraphicsQuality,reduced:boolean,view?:THREE.Camera){
   shared.time.value=Number.isFinite(time)?time:0;shared.wind.value=reduced?0:1;shared.range.value=GROUND_COVER_PRESET[quality].range;
   mid.time.value=shared.time.value;mid.wind.value=reduced?0:.25;mid.range.value=MASSING_PRESET[quality].range;
   for(const e of palms.extended)e.mesh.count=quality==='low'?e.base:e.full;
   drawn=cover.update(camera,quality);hedges.update(camera,quality);shrubs.update(camera,quality);trees.update(camera,quality,view);
   if(treeMeshes){treeMeshes.time.value=shared.time.value;treeMeshes.wind.value=reduced?0:1}
  },
  ground,
  inspect:()=>({version:'set-dressing-v1',place,planMs,casters:ground.casters.length,groundMaterials:ground.meshes.length,barriers:barriers?{replaced:barriers.replaced,keptKerbTriangles:barriers.keptKerbTriangles,addedTriangles:barriers.addedTriangles,retiredSeamDraws:barriers.retiredSeamDraws}:null,groundCover:{planned:plants.length,drawn,palmRings:site.palms.length},palmCompanions,facades,massing:{hedges:massing.hedges.length,shrubs:massing.shrubs.length,trees:groves.length,drawn:[hedges.mesh.count,shrubs.mesh.count,trees.counts[2]]},trees:{meshes:!!treeMeshes,lod1:trees.counts[0],lod2:trees.counts[1],imposters:trees.counts[2]}}),
  dispose(){if(disposed)return;disposed=true;barriers?.stencil?.dispose();barriers?.material?.dispose();cover.dispose();hedges.dispose();shrubs.dispose();trees.dispose();shared.material.dispose();mid.material.dispose();treeMaterial.dispose();groveAtlas.dispose();treeMeshes?.material.dispose();treeMeshes?.leaves.dispose();treeMeshes?.geometries.forEach(g=>g.dispose());atlas.dispose()},
 };
}
