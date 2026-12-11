import * as THREE from 'three';
import {projectRoad,type CourseBox} from '../course/environment';
import type {GraphicsQuality} from '../presentation/graphics-settings';
import {loadKTX2} from '../presentation/ktx2';
import {PlantField,plantMaterial,crossedCards,hash2,type Plant} from '../presentation/harbor-ground-cover';
import {GROUND_ROOT} from '../ridge/forest-assets';
import type {RallyPlacement} from './layout';
import {RALLY_BERM} from './presentation';
import {RALLY_ROUTE,rallyPoint} from './route';

/**
 * Redstone set dressing (graphics pass 7), with the plant system built for the Harbor district (instanced, alpha to
 * coverage, no shadows, Low none):
 *
 * - Talus at every roadside butte's foot: angular blocks hugging the walls, never more than 0.28 m outside the butte's
 *   collision box (the 0.3 m match a car may touch), and scree of pebbles under 15 cm spreading a few metres out.
 * - Pebbles under 15 cm along the graded berm. Under 15 cm a car simply drives over them.
 * - Sparse canyon-floor cover from the P11 ground-cover cards (dry grasses, sage, brush) from the gravel edge out to
 *   60 m, kept off the stage, off every collision box and away from the buttes.
 */
type Preset=Record<GraphicsQuality,{share:number;range:number}>;
export const ROCK_PRESET:Preset={low:{share:0,range:0},medium:{share:.5,range:70},high:{share:.8,range:110},ultra:{share:1,range:150}};
export const COVER_PRESET:Preset={low:{share:0,range:0},medium:{share:.45,range:70},high:{share:.75,range:100},ultra:{share:1,range:140}};
/** Largest a loose stone may be away from a collider (m): a car drives over it. */
export const PEBBLE=.15;
/** Furthest a loose stone reaches from its centre, per unit of width or depth (looseStoneGeometry). */
export const STONE_RADIUS=.57;
/** Widest a stone is drawn, in metres. */
export const stoneExtent=(s:{width:number;depth?:number})=>2*STONE_RADIUS*Math.max(s.width,s.depth??s.width);
/** Farthest a talus block may reach beyond its butte's collision box (m), inside the 0.3 m a car may touch. */
export const TALUS_REACH=.28;
/** P11 ground-cover card atlas tiles used on the canyon floor. */
export const CANYON_CARDS={grassLow:1,grassMid:2,grassPlume:3,sage:6,brush:7,seedGrass:10} as const;
type Stone=Plant&{normal?:[number,number,number]};
const boxFrame=(p:RallyPlacement)=>{const k=p.scale,w=p.stretch??1;return{hx:1.75*k*w,hz:1.15*k*w,c:Math.cos(p.yaw),s:Math.sin(p.yaw)}};
/** Signed distance (m) from a point to a placement's collision box outline, in plan (negative inside). */
export function boxDistance(p:RallyPlacement,x:number,z:number){const {hx,hz,c,s}=boxFrame(p),dx=x-p.x,dz=z-p.z,u=dx*c-dz*s,v=dx*s+dz*c,qx=Math.abs(u)-hx,qz=Math.abs(v)-hz;return Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0)}
/** Plan the loose rock: talus blocks and scree at each roadside butte (the stretched far mesas excluded), berm pebbles. */
export function planLooseRock(buttes:readonly RallyPlacement[],ground:(x:number,z:number)=>number){
 const out:Stone[]=[];
 buttes.forEach((p,n)=>{if(p.stretch)return;const {hx,hz,c,s}=boxFrame(p),perimeter=4*(hx+hz),world=(u:number,v:number)=>({x:p.x+u*c+v*s,z:p.z-u*s+v*c});
  // Walk the outline: blocks every 1.3-2.2 m, centred 0.15 m inside to 0.05 m outside the face, sized so they reach at most TALUS_REACH out.
  for(let d=hash2(n,1,701)*1.5,i=0;d<perimeter;d+=1.3+.9*hash2(n,i,702),i++){
   const e=d%(2*(hx+hz)),side=d<2*(hx+hz)?1:-1,onX=e<2*hz,along=onX?e-hz:e-2*hz-hx,u=onX?side*hx:side*along,v=onX?side*along:side*hz,nu=onX?side:0,nv=onX?0:side;
   // Sized from the centre's distance to the box itself, so a block near a corner does not poke past the next face.
   const inset=-.15+.2*hash2(n,i,703),q=world(u+nu*inset,v+nv*inset),size=Math.min(.6,(TALUS_REACH-boxDistance(p,q.x,q.z))/(STONE_RADIUS*1.1))*(.55+.45*hash2(n,i,704));
   out.push({x:q.x,z:q.z,y:ground(q.x,q.z)-size*.22,yaw:hash2(n,i,705)*Math.PI*2,width:size,height:size*(.55+.35*hash2(n,i,706)),depth:size*(.7+.4*hash2(n,i,707)),tile:0,rank:hash2(n,i,708)});
  }
  // Scree: pebbles from 0.4 m to 4 m off the walls, thinning out.
  const count=Math.round(perimeter*1.6);for(let i=0;i<count;i++){const t=hash2(n,i,710)*perimeter,e=t%(2*(hx+hz)),side=t<2*(hx+hz)?1:-1,onX=e<2*hz,along=onX?e-hz:e-2*hz-hx,u=onX?side*hx:side*along,v=onX?side*along:side*hz,nu=onX?side:0,nv=onX?0:side;
   const out_=.4+3.6*Math.pow(hash2(n,i,711),1.8),q=world(u+nu*out_,v+nv*out_),size=.035+.065*hash2(n,i,712);
   out.push({x:q.x,z:q.z,y:ground(q.x,q.z)-size*.25,yaw:hash2(n,i,713)*Math.PI*2,width:size,height:size*(.5+.3*hash2(n,i,714)),depth:size*(.8+.4*hash2(n,i,715)),tile:0,rank:hash2(n,i,716)})}
 });
 // Berm pebbles: along the graded crest inside each 9 m road edge.
 for(let s=0;s<RALLY_ROUTE.length;s+=.5)for(const side of [-1,1]){const k=Math.round(s*2)*2+(side>0?1:0);if(hash2(k,1,720)>=.32)continue;
  const p=rallyPoint(s+hash2(k,2,720)*.5,side*(RALLY_BERM-.5+hash2(k,3,720))),size=.035+.065*hash2(k,4,720);
  out.push({x:p.x,z:p.z,y:p.y-size*.25,yaw:hash2(k,5,720)*Math.PI*2,width:size,height:size*(.5+.3*hash2(k,6,720)),depth:size*(.8+.4*hash2(k,7,720)),tile:0,rank:hash2(k,8,720)})}
 return out;
}
/** Sparse canyon-floor cover, 14.5-60 m from the road, off every collision box (with 1.5 m to spare). */
export function planCanyonCover(obstacles:readonly CourseBox[],buttes:readonly RallyPlacement[],ground:(x:number,z:number)=>number){
 const out:Plant[]=[],cell=20,grid=new Map<string,CourseBox[]>();
 for(const b of obstacles){const r=Math.hypot(b.size[0],b.size[2])/2+1.5;for(let gx=Math.floor((b.center[0]-r)/cell);gx<=Math.floor((b.center[0]+r)/cell);gx++)for(let gz=Math.floor((b.center[2]-r)/cell);gz<=Math.floor((b.center[2]+r)/cell);gz++){const key=gx+':'+gz;(grid.get(key)??grid.set(key,[]).get(key)!).push(b)}}
 const blocked=(x:number,z:number)=>(grid.get(Math.floor(x/cell)+':'+Math.floor(z/cell))??[]).some(b=>{const c=Math.cos(b.yaw??0),s=Math.sin(b.yaw??0),dx=x-b.center[0],dz=z-b.center[2],u=dx*c-dz*s,v=dx*s+dz*c;return Math.abs(u)<b.size[0]/2+1.5&&Math.abs(v)<b.size[2]/2+1.5});
 const sizes:Record<number,[number,number,number,number]>={1:[.8,1.1,.35,.55],2:[.8,1.1,.5,.8],3:[.7,1,.7,1.05],6:[.9,1.3,.5,.85],7:[1,1.4,.6,1.1],10:[.7,1,.5,.8]};
 for(let s=0;s<RALLY_ROUTE.length;s+=1)for(const side of [-1,1]){const k=s*2+(side>0?1:0);
  for(let off=14.5;off<60;off+=1){const density=off<25?.14:off<40?.08:.05;if(hash2(k,Math.round(off*2),730)>=density)continue;
   const os=s+hash2(k,Math.round(off*2),731),oo=off+hash2(k,Math.round(off*2),732),p=rallyPoint(os,side*oo);if(projectRoad(RALLY_ROUTE,p.x,p.z).distance<14.5||blocked(p.x,p.z)||buttes.some(b=>!b.stretch&&boxDistance(b,p.x,p.z)<1.5))continue;
   const pick=hash2(k,Math.round(off*2),733),tile=pick<.2?CANYON_CARDS.grassLow:pick<.45?CANYON_CARDS.grassMid:pick<.55?CANYON_CARDS.seedGrass:pick<.63?CANYON_CARDS.grassPlume:pick<.83?CANYON_CARDS.sage:CANYON_CARDS.brush;
   const [w0,w1,h0,h1]=sizes[tile],r=hash2(k,Math.round(off*2),734);out.push({x:p.x,z:p.z,y:ground(p.x,p.z)-.04,yaw:hash2(k,Math.round(off*2),735)*Math.PI*2,width:w0+(w1-w0)*r,height:h0+(h1-h0)*hash2(k,Math.round(off*2),736),tile,rank:hash2(k,Math.round(off*2),737)});
  }}
 return out;
}
/** A loose stone: an icosahedron (20 triangles) pushed in and out, base at y = 0, at most STONE_RADIUS across per unit. Angular, like broken sandstone. */
export function looseStoneGeometry(){const g=new THREE.IcosahedronGeometry(.5,0),p=g.getAttribute('position'),v=new THREE.Vector3();
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=.78+.36*hash2(Math.round(v.x*40),Math.round(v.y*40)+Math.round(v.z*40)*7,750);v.multiplyScalar(k);if(v.y<0)v.y*=.6;p.setXYZ(i,v.x,v.y+.3,v.z)}
 g.computeVertexNormals();return g}
export async function loadRallyDressing(renderer:THREE.WebGLRenderer,options:{buttes:readonly RallyPlacement[];obstacles:readonly CourseBox[];ground:(x:number,z:number)=>number;rock:THREE.Texture}){
 const started=performance.now(),cards=await loadKTX2(renderer,GROUND_ROOT+'cards-baseColor.ktx2',{srgb:true,repeat:false,anisotropy:4});
 const stones=planLooseRock(options.buttes,options.ground),cover=planCanyonCover(options.obstacles,options.buttes,options.ground);
 const rockMat=new THREE.MeshStandardMaterial({name:'Rally_loose_rock',map:options.rock,color:'#c2876a',roughness:1,metalness:0});
 const rocks=new PlantField(stones,looseStoneGeometry(),rockMat,ROCK_PRESET,'Rally_loose_rock');
 const plants=plantMaterial(cards,{rows:3,topAtZero:true,name:'Rally_canyon_cover'});plants.material.color.set('#b8a48c');// sun-bleached, a touch darker than the Ridge's green cover
 const field=new PlantField(cover,crossedCards(2),plants.material,COVER_PRESET,'Rally_canyon_cover');
 const group=new THREE.Group();group.name='Rally_set_dressing';group.add(rocks.mesh,field.mesh);const planMs=Math.round(performance.now()-started);
 return{group,meshes:[rocks.mesh,field.mesh],
  update(camera:THREE.Vector3,quality:GraphicsQuality,time=0,reduced=false){plants.time.value=time;plants.wind.value=reduced?0:.7;plants.range.value=COVER_PRESET[quality].range;rocks.update(camera,quality);field.update(camera,quality)},
  inspect:()=>({version:'rally-dressing-v1',planMs,planned:{stones:stones.length,cover:cover.length},drawn:{stones:rocks.mesh.count,cover:field.mesh.count}}),
  dispose(){rocks.dispose();field.dispose();rockMat.dispose();plants.material.dispose();cards.dispose();group.removeFromParent()}};
}
