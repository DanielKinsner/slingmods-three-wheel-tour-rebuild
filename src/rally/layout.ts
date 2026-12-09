import * as THREE from 'three';
import {projectRoad,type CourseBox} from '../course/environment';
import {RALLY_KIT} from './assets';
import {RALLY_ROUTE,rallyPoint,rallyCrossHeight} from './route';

/**
 * Redstone layout: where every kit prop stands, the colliders built from those placements, and the scenic basin the
 * physics drives on (graphics pass 7). Moved out of loadRallyPresentation unchanged, so the arrays the race feeds to the
 * physics can be computed without a renderer and pinned by a test (tests/graphics-pass7.test.ts): nothing visual may
 * move them. The colliders come from placement scale and stretch only, never from mesh geometry.
 */
export type RallyPlacement={x:number;y:number;z:number;scale:number;yaw:number;stretch?:number;/** Visual only (graphics pass 3): per-rock proportions and lean; colliders keep scale/stretch. */shape?:[number,number,number];tilt?:number};
function seeded(){let seed=0x725411;return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
/** Continuous scenic terrain: follows the nearest road height and stays beneath its exact support ribbons. */
export function rallyScenicHeight(x:number,z:number){const p=projectRoad(RALLY_ROUTE,x,z),d=p.distance;return rallyCrossHeight(p.progress,d)-.75+Math.max(0,Math.min(32,(d-32)*.23))*(.72+.28*Math.sin(x*.017)*Math.cos(z*.019));}
/** The 2300 x 2200 m scenic basin (256 x 256 cells), drawn and driven on. */
export function rallyBasinGeometry(){
 const basinGeo=new THREE.PlaneGeometry(2300,2200,256,256);basinGeo.rotateX(-Math.PI/2);const bp=basinGeo.getAttribute('position'),bu=basinGeo.getAttribute('uv');
 for(let i=0;i<bp.count;i++){const x=bp.getX(i)+240,z=bp.getZ(i)-120;bp.setXYZ(i,x,rallyScenicHeight(x,z),z);bu.setXY(i,x/7,z/7);}basinGeo.computeVertexNormals();
 return basinGeo;
}
/** Every kit placement, deterministic (one seeded sequence, consumed in this exact order). */
export function rallyPlacements(){
 const random=seeded(),scenicHeight=rallyScenicHeight;
 const placements=Object.fromEntries(RALLY_KIT.map(k=>[k,[] as RallyPlacement[]]));
 const place=(kind:string,s:number,offset:number,scale:number,yaw=random()*Math.PI*2)=>{const p=rallyPoint(s,offset),near=projectRoad(RALLY_ROUTE,p.x,p.z);if(near.distance<17)return;placements[kind].push({...p,scale,yaw});};
 for(let s=0;s<RALLY_ROUTE.length;s+=8){for(const side of [-1,1]){
   const quarry=s/RALLY_ROUTE.length>.25&&s/RALLY_ROUTE.length<.52;
   if(random()<(quarry?.35:.91))place('ponderosa-'+(random()>.5?1:0),s,side*(21+random()*10),.7+random()*.6);
   if(random()<.28)place('deadwood',s,side*(24+random()*6),.55+random()*.7);
   if(random()<(quarry?.9:.3))place('redstone-'+Math.floor(random()*3),s,side*(21+random()*9),quarry?1.2+random()*2.2:.3+random()*.6);
 }}
 // Distant pine stands and red buttes, deliberately kept clear of every road branch.
 for(let i=0;i<700;i++){const x=-230+random()*1020,z=-660+random()*1090,p=projectRoad(RALLY_ROUTE,x,z);if(p.distance<40)continue;placements['ponderosa-'+i%2].push({x,y:scenicHeight(x,z),z,scale:.7+random()*1.2,yaw:random()*6.28});}
 for(let i=0;i<27;i++){const a=i*Math.PI*2/27+random()*.08,x=250+Math.cos(a)*(700+random()*100),z=-100+Math.sin(a)*(700+random()*100);placements['redstone-'+i%3].push({x,y:scenicHeight(x,z)-8,z,scale:7+random()*11,stretch:1.8+random()*2.5,yaw:random()*6.28});}
 place('marshal-hut',70,-23,1,Math.PI/2);place('marshal-hut',RALLY_ROUTE.length*.70,24,.85,-Math.PI/2);
 place('quarry-gantry',RALLY_ROUTE.length*.35,-29,1.5,1.1);
 for(let i=0;i<7;i++)place('log-stack',RALLY_ROUTE.length*.59+i*8,-21,1,Math.PI*.2);
 return placements;
}
/** The redstone collider: a box from the placement's ground up, 3.5 x 5.6 x 2.3 kit units, stretched for far mesas. */
export function redstoneCollider(p:RallyPlacement,id:string):CourseBox{const k=p.scale,w=p.stretch??1;return{id,center:[p.x,p.y+2.8*k,p.z],size:[3.5*k*w,5.6*k,2.3*k*w],yaw:p.yaw};}
/** Kit colliders, in placement order (the broadleaf trees' follow from the vegetation plan). */
export function rallyKitObstacles(placements:Record<string,RallyPlacement[]>){
 const obstacles:CourseBox[]=[];
 for(const [kind,list] of Object.entries(placements))for(const [i,p] of list.entries()){
  const k=p.scale,id=`rally-${kind}-${i}`;
  if(kind.startsWith('redstone'))obstacles.push(redstoneCollider(p,id));
  else if(kind.startsWith('ponderosa')||kind==='deadwood')obstacles.push({id,center:[p.x,p.y+3*k,p.z],size:[.32*k,6*k,.32*k]});
  else if(kind==='marshal-hut')obstacles.push({id,center:[p.x,p.y+1.4*k,p.z],size:[4.4*k,2.7*k,3.6*k],yaw:p.yaw});
  else if(kind==='log-stack')obstacles.push({id,center:[p.x,p.y+.6*k,p.z],size:[1.8*k,1.2*k,4.4*k],yaw:p.yaw});
  else if(kind==='quarry-gantry')for(const x of [-3.6,3.6])for(const z of [-2.2,2.2])obstacles.push({id:id+x+z,center:[p.x+(x*Math.cos(p.yaw)+z*Math.sin(p.yaw))*k,p.y+2*k,p.z+(-x*Math.sin(p.yaw)+z*Math.cos(p.yaw))*k],size:[.4*k,4*k,.4*k]});
 }
 return obstacles;
}
