import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {projectRoad} from '../course/environment';
import type {GraphicsQuality} from '../presentation/graphics-settings';
import type {GroundCaster} from '../presentation/ground-light';
import {loadKTX2} from '../presentation/ktx2';
import {sceneryGeometryURL} from '../presentation/p11-assets';
import {PlantField,plantMaterial,crossedCards,hash2,type Plant} from '../presentation/harbor-ground-cover';
import {GROUND_ROOT} from './forest-assets';
import {FOREST_BUDGET} from './forest-layout';
import {RIDGE_ROUTE,RIDGE_SEAM_METRES,ridgeElevation} from './route';

/**
 * Smoky Ridge set dressing (graphics pass 6). From the driver's seat the forest floor read as bare dirt with a few
 * scattered plants. This adds, with
 * the plant system built for the Harbor district (instanced cards, alpha to coverage, no shadows, sway that stops under
 * reduced motion, Low none):
 *
 * - Understory from the existing P11 ground-cover cards: grass growing into the gravel, a dense fringe at the shoulder
 *   edge and the rail feet, ferns, grasses, sage, brush and a few wildflowers in patches on the forest floor, thickest
 *   near the road and in rings round the trunks; tall brush in place of saplings.
 * - Leaf litter and fallen twigs lying on the slope; pebbles on the gravel strip and stones on the floor.
 * - Boulder outcrops on the uphill bank, with baked contact shade.
 *
 * Guardrails and delineators are in guardrails.ts and delineators.ts. Nothing that looks solid comes within SOLID_CLEAR
 * of the centre line (8 m beside the 12 m road): pebbles on the gravel are under 15 cm and plants are soft.
 */
/** P11 ground-cover card atlas (cards-baseColor.ktx2, 4 x 3 tiles, image top at v = 0). */
export const CARD={fern:0,grassLow:1,grassMid:2,grassPlume:3,poppy:4,lupine:5,sage:6,brush:7,branch:8,twigs:9,seedGrass:10,lowFern:11} as const;
type Preset=Record<GraphicsQuality,{share:number;range:number}>;
/** Per preset: share of the planned plants drawn and range (m), inside the forest's own cover ranges. Low: none. */
export const UNDERSTORY_PRESET:Preset={low:{share:0,range:0},medium:{share:.45,range:FOREST_BUDGET.medium.cover},high:{share:.75,range:FOREST_BUDGET.high.cover},ultra:{share:1,range:FOREST_BUDGET.ultra.cover}};
export const LITTER_PRESET:Preset={low:{share:0,range:0},medium:{share:.5,range:45},high:{share:.8,range:60},ultra:{share:1,range:80}};
export const STONE_PRESET:Preset={low:{share:0,range:0},medium:{share:.5,range:50},high:{share:.8,range:70},ultra:{share:1,range:90}};
/** Boulders are part of the landform: every preset draws them, Low and Medium to a shorter range. */
export const OUTCROP_PRESET:Preset={low:{share:1,range:260},medium:{share:1,range:320},high:{share:1,range:420},ultra:{share:1,range:520}};
/** Nearest a solid-looking object may stand to the centre line (m): 8 m beside the 12 m road. */
export const SOLID_CLEAR=14;
/** Stations and sides the forest floor is planted (the forest's own floor plan: none on the open overlook side). */
export const UNDERSTORY_SPAN=[180,3090] as const;
const floorSide=(s:number,side:number)=>!(side<0&&s>1440&&s<2140);
/**
 * The road and the authored cross-section, sampled fast for planting: sampleRoad walks the centre line from the start on
 * every call, which made a lap's 100,000 plants take seconds. Same arithmetic, binary search over cumulative lengths;
 * tests pin both to sampleRoad and ridgeCrossHeight.
 */
const LINE=RIDGE_ROUTE.centerline,ELEV=RIDGE_ROUTE.elevations!,CUM=(()=>{const c=new Float64Array(LINE.length+1);for(let i=0;i<LINE.length;i++){const a=LINE[i],b=LINE[(i+1)%LINE.length];c[i+1]=c[i]+Math.hypot(b[0]-a[0],b[1]-a[1])}return c})();
export function ridgeRoadFast(distance:number){
 const L=RIDGE_ROUTE.length,d=((distance%L)+L)%L;let lo=0,hi=LINE.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(CUM[mid+1]>=d)hi=mid;else lo=mid+1}
 const i=lo,a=LINE[i],b=LINE[(i+1)%LINE.length],l=CUM[i+1]-CUM[i],t=(d-CUM[i])/l,j=(i+1)%LINE.length;
 return{x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,dx:(b[0]-a[0])/l,dz:(b[1]-a[1])/l,y:ELEV[i]+(ELEV[j]-ELEV[i])*t};
}
function rawCross(station:number,offset:number){const base=ridgeRoadFast(station).y??ridgeElevation(station),d=Math.abs(offset);if(d<=9)return base-(Math.max(0,d-6)*.025);const fade=Math.min(1,(d-9)/35),bank=Math.sin(station/3200*Math.PI*4)*.55+(offset>0?.45:-.45);return base-.075+fade*(d-9)*bank*.47+Math.sin(station*.035)*fade*1.3}
export function ridgeGroundFast(station:number,offset:number){const h=rawCross(station,offset);if(Math.abs(offset)<=9)return h;const t=Math.min(1,(station-(RIDGE_ROUTE.length-RIDGE_SEAM_METRES))/RIDGE_SEAM_METRES);if(t<=0)return h;return h+t*t*(3-2*t)*(rawCross(0,offset)-rawCross(RIDGE_ROUTE.length,offset))}
const ground=ridgeGroundFast;
/** Terrain normal at a station and offset (finite differences of the authored cross-section). */
export function ridgeNormal(s:number,offset:number):[number,number,number]{
 const p=ridgeRoadFast(s),ga=(ground(s+.5,offset)-ground(s-.5,offset)),gc=(ground(s,offset+.5)-ground(s,offset-.5)),across=[-p.dz,p.dx];
 const n=new THREE.Vector3(-ga*p.dx-gc*across[0],1,-ga*p.dz-gc*across[1]).normalize();return[n.x,n.y,n.z];
}
const at=(s:number,offset:number)=>{const p=ridgeRoadFast(s);return{x:p.x-p.dz*offset,z:p.z+p.dx*offset,y:ground(s,offset)}};
/** Smooth 0..1 patches (value noise over a hash lattice), so species grow in drifts, not salt and pepper. */
export function patchNoise(u:number,v:number,salt:number){const i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j,a=hash2(i,j,salt),b=hash2(i+1,j,salt),c=hash2(i,j+1,salt),d=hash2(i+1,j+1,salt),sf=f*f*(3-2*f),sg=g*g*(3-2*g);return a+(b-a)*sf+(c-a)*sg+(a-b-c+d)*sf*sg}
const SIZE:Record<number,[number,number,number,number]>={[CARD.fern]:[1.1,1.6,.65,1],[CARD.lowFern]:[.9,1.3,.45,.7],[CARD.grassLow]:[.8,1.1,.4,.6],[CARD.grassMid]:[.8,1.1,.55,.85],[CARD.grassPlume]:[.7,1,.8,1.15],
 [CARD.seedGrass]:[.7,1,.6,.9],[CARD.sage]:[1,1.4,.6,1],[CARD.brush]:[1.1,1.5,.7,1.2],[CARD.poppy]:[.6,.8,.4,.6],[CARD.lupine]:[.6,.8,.5,.8]};
function plant(list:Plant[],s:number,offset:number,tile:number,salt:number,scale=1){
 const p=at(s,offset),[w0,w1,h0,h1]=SIZE[tile],k=hash2(Math.round(s*7),Math.round(offset*7),salt);
 list.push({x:p.x,z:p.z,y:p.y-.04,yaw:hash2(Math.round(s*5),Math.round(offset*5),salt+1)*Math.PI*2,width:(w0+(w1-w0)*k)*scale,height:(h0+(h1-h0)*hash2(Math.round(s*3),Math.round(offset*3),salt+2))*scale,tile,rank:hash2(Math.round(s*11),Math.round(offset*13),salt+3)});
}
/**
 * The understory plan, deterministic. `rails(s, side)` says whether a guardrail runs there; `trees` are the forest's
 * placements (rings of ferns and grass at the trunks within 45 m of the road).
 */
export function planUnderstory(rails:(s:number,side:number)=>boolean,trees:readonly {x:number;z:number}[]){
 const out:Plant[]=[];
 for(let s=UNDERSTORY_SPAN[0];s<UNDERSTORY_SPAN[1];s++)for(const side of[-1,1]){const k=s*2+(side>0?1:0);
  // Grass growing into the gravel, and the fringe where the gravel gives way to the forest floor.
  if(hash2(k,1,601)<.32)plant(out,s+hash2(k,2,601),side*(7.3+1.3*hash2(k,3,601)),hash2(k,4,601)<.6?CARD.grassLow:CARD.seedGrass,1,.6);
  const fringe=2+Number(hash2(k,5,602)<.6)+Number(hash2(k,6,602)<.25);
  for(let i=0;i<fringe;i++){const off=8.6+1.6*hash2(k,i,603),pick=hash2(k,i,604);plant(out,s+hash2(k,i,605),side*off,pick<.45?CARD.grassLow:pick<.7?CARD.grassMid:pick<.85||off<9.2?CARD.seedGrass:CARD.lowFern,2)}
  if(rails(s,side))plant(out,s+hash2(k,7,606),side*(10+hash2(k,8,606)),hash2(k,9,606)<.5?CARD.grassMid:CARD.seedGrass,3);
  if(!floorSide(s,side))continue;
  // Forest floor, 11-58 m (the physical bank ends at 60 m): densest near the road, species in drifts.
  for(let off=11;off<58;off++){const density=off<16?.7:off<26?.42:off<38?.26:.16;if(hash2(k,off,607)>=density)continue;
   const os=s+hash2(k,off,608),oo=off+hash2(k,off,609),fern=patchNoise(os/24,oo/8+side*7,610),dry=patchNoise(os/31+5,oo/11,611),pick=hash2(k,off,612);
   const tile=fern>.6?(pick<.6?CARD.fern:CARD.lowFern):dry>.64?(pick<.55?CARD.grassPlume:CARD.grassMid):pick<.12?CARD.sage:pick<.2?CARD.brush:pick<.235?CARD.poppy:pick<.26?CARD.lupine:pick<.6?CARD.grassLow:pick<.82?CARD.grassMid:CARD.seedGrass;
   plant(out,os,side*oo,tile,4,off>26?1.25:1);
   // Tall brush in place of saplings (the forest's real saplings are 12,000-triangle meshes up close).
   if(off>=SOLID_CLEAR&&hash2(k,off,613)<.04)plant(out,os+.5,side*(oo+.4),hash2(k,off,614)<.6?CARD.brush:CARD.sage,5,1.6);
  }
 }
 for(const [n,t] of trees.entries()){const p=projectRoad(RIDGE_ROUTE,t.x,t.z);if(p.distance<11||p.distance>45)continue;const side=Math.sign((t.x-p.x)*-p.dz+(t.z-p.z)*p.dx)||1;
  const count=6+Math.floor(hash2(n,1,615)*4);for(let i=0;i<count;i++){const a=hash2(n,i,616)*Math.PI*2,r=.7+1.8*hash2(n,i,617),x=t.x+Math.cos(a)*r,z=t.z+Math.sin(a)*r,q=projectRoad(RIDGE_ROUTE,x,z);if(q.distance<11)continue;
   const pick=hash2(n,i,618);plant(out,q.progress,side*q.distance,pick<.55?CARD.fern:pick<.75?CARD.lowFern:CARD.grassMid,6+i)}}
 return out;
}
/** Leaf litter and fallen twigs, lying on the slope (flat cards tilted to the terrain), 11-36 m out; branches past 12 m. */
export function planLitter(){
 const out:(Plant&{normal:[number,number,number]})[]=[];
 for(let s=UNDERSTORY_SPAN[0];s<UNDERSTORY_SPAN[1];s+=1)for(const side of[-1,1]){if(!floorSide(s,side))continue;const k=s*2+(side>0?1:0);
  for(let off=11;off<36;off+=1){if(hash2(k,off,620)>=.1)continue;const os=s+hash2(k,off,621),oo=off+hash2(k,off,622),branch=oo>12&&hash2(k,off,623)<.3,p=at(os,side*oo),w=branch?1.2+.8*hash2(k,off,624):1.2+.9*hash2(k,off,625);
   out.push({x:p.x,z:p.z,y:p.y+.02,yaw:hash2(k,off,626)*Math.PI*2,width:w,height:1,depth:w,tile:branch?CARD.branch:CARD.twigs,rank:hash2(k,off,627),normal:ridgeNormal(os,side*oo)})}}
 return out;
}
/** Pebbles on the gravel strip (6.25-8.9 m, under 15 cm: a car drives over them) and stones on the floor past SOLID_CLEAR. */
export function planStones(){
 const out:(Plant&{normal:[number,number,number]})[]=[];
 for(let s=UNDERSTORY_SPAN[0];s<UNDERSTORY_SPAN[1];s+=.5)for(const side of[-1,1]){const k=Math.round(s*2)*2+(side>0?1:0);
  if(hash2(k,1,630)<.28){const off=6.25+2.65*hash2(k,2,630),size=.05+.09*hash2(k,3,630),p=at(s,side*off);out.push({x:p.x,z:p.z,y:p.y-size*.25,yaw:hash2(k,4,630)*Math.PI*2,width:size,height:size*(.55+.25*hash2(k,5,630)),depth:size*(.8+.4*hash2(k,6,630)),tile:0,rank:hash2(k,7,630),normal:ridgeNormal(s,side*off)})}
  if(floorSide(s,side))for(let off=SOLID_CLEAR;off<34;off+=2){if(hash2(k,off,631)>=.012)continue;const oo=off+2*hash2(k,off,632),size=.18+.37*hash2(k,off,633),p=at(s,side*oo);
   out.push({x:p.x,z:p.z,y:p.y-size*.3,yaw:hash2(k,off,634)*Math.PI*2,width:size,height:size*(.6+.3*hash2(k,off,635)),depth:size*(.8+.4*hash2(k,off,636)),tile:0,rank:hash2(k,off,637),normal:ridgeNormal(s,side*oo)})}}
 return out;
}
/**
 * Boulder outcrops on the uphill bank: every 36 m, on a side whose ground rises 4 m or more between 10 and 32 m out, a
 * cluster of two to four boulders 16-30 m from the centre line, sunk into the slope and clear of trunks.
 */
export function planOutcrops(trees:readonly {x:number;z:number}[]){
 const out:(Plant&{normal:[number,number,number];size:number})[]=[];
 for(let s=200;s<3080;s+=36)for(const side of[-1,1]){if(!floorSide(s,side))continue;const rise=ground(s,side*32)-ground(s,side*10);if(rise<4)continue;const k=s*2+(side>0?1:0),n=2+Math.floor(hash2(k,1,640)*3);
  for(let i=0;i<n;i++){const os=s+(hash2(k,i,641)-.5)*14,oo=16+14*hash2(k,i,642),p=at(os,side*oo);if(trees.some(t=>Math.hypot(t.x-p.x,t.z-p.z)<3))continue;
   const scale=.7+1.1*hash2(k,i,643);out.push({x:p.x,z:p.z,y:p.y-1.87*scale*(.35+.15*hash2(k,i,644)),yaw:hash2(k,i,645)*Math.PI*2,width:scale,height:scale,tile:0,rank:hash2(k,i,646),normal:ridgeNormal(os,side*oo),size:scale})}}
 return out;
}
/** Litter card: a 1 x 1 quad lying flat, centred on the plant. */
export function flatCard(){const g=new THREE.PlaneGeometry(1,1);g.rotateX(-Math.PI/2);g.translate(0,.01,0);const n=g.getAttribute('normal');for(let i=0;i<n.count;i++)n.setXYZ(i,0,1,0);return g}
/** A pebble or stone: an icosahedron (80 triangles) with its vertices pushed in and out, base at y = 0, unit size. */
export function stoneGeometry(){const g=new THREE.IcosahedronGeometry(.5,1),p=g.getAttribute('position'),v=new THREE.Vector3();
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=.82+.3*hash2(Math.round(v.x*40),Math.round(v.y*40)+Math.round(v.z*40)*7,650);v.multiplyScalar(k);if(v.y<0)v.y*=.55;p.setXYZ(i,v.x,v.y+.28,v.z)}
 g.computeVertexNormals();return g}

/** Loads the shared P11 cards and rock textures (already in the GPU cache from the forest) and builds the dressing. */
export async function loadRidgeDressing(renderer:THREE.WebGLRenderer,options:{rails:(s:number,side:number)=>boolean;trees:readonly {x:number;z:number}[]}){
 const started=performance.now(),loader=new GLTFLoader();
 const [cards,rockMap,rockNormal,rockModel]=await Promise.all([loadKTX2(renderer,GROUND_ROOT+'cards-baseColor.ktx2',{srgb:true,repeat:false,anisotropy:4}),loadKTX2(renderer,GROUND_ROOT+'rocks-baseColor.ktx2',{srgb:true,repeat:true,anisotropy:4}),loadKTX2(renderer,GROUND_ROOT+'rocks-normal.ktx2',{srgb:false,repeat:true,anisotropy:4}),loader.loadAsync(sceneryGeometryURL(GROUND_ROOT+'rock-0-lod1.glb'))]);
 const group=new THREE.Group();group.name='Ridge_set_dressing';
 const under=plantMaterial(cards,{rows:3,topAtZero:true,name:'Ridge_understory'}),litterShader=plantMaterial(cards,{rows:3,topAtZero:true,name:'Ridge_litter'});
 const understory=planUnderstory(options.rails,options.trees),litter=planLitter(),stones=planStones(),outcrops=planOutcrops(options.trees);
 const plants=new PlantField(understory,crossedCards(2),under.material,UNDERSTORY_PRESET,'Ridge_understory');
 const leaves=new PlantField(litter,flatCard(),litterShader.material,LITTER_PRESET,'Ridge_litter');
 const rock=new THREE.MeshStandardMaterial({name:'Ridge_stone',map:rockMap,normalMap:rockNormal,normalScale:new THREE.Vector2(.5,-.5),roughness:.95,metalness:0,color:0xc9bfae});
 const pebbles=new PlantField(stones,stoneGeometry(),rock,STONE_PRESET,'Ridge_stones');
 const boulderGeometries:THREE.BufferGeometry[]=[];rockModel.scene.updateMatrixWorld(true);rockModel.scene.traverse((o:THREE.Object3D)=>{if(o instanceof THREE.Mesh)boulderGeometries.push(o.geometry.clone().applyMatrix4(o.matrixWorld))});
 const boulderGeometry=boulderGeometries.length===1?boulderGeometries[0]:mergeGeometries(boulderGeometries)!;for(const g of boulderGeometries)if(g!==boulderGeometry)g.dispose();
 const boulders=new PlantField(outcrops,boulderGeometry,rock,OUTCROP_PRESET,'Ridge_outcrops',60);
 rockModel.scene.traverse((o:THREE.Object3D)=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of[o.material].flat())(m as THREE.Material).dispose()}});
 group.add(plants.mesh,leaves.mesh,pebbles.mesh,boulders.mesh);
 const casters:GroundCaster[]=outcrops.map(o=>({x:o.x,z:o.z,low:0,high:1.87*o.size*.6,radius:1.3*o.size,opacity:.55,contact:.75,contactRadius:1.6*o.size}));
 const planMs=Math.round(performance.now()-started);
 return{group,casters,meshes:[plants.mesh,leaves.mesh,pebbles.mesh,boulders.mesh],
  update(camera:THREE.Vector3,time:number,quality:GraphicsQuality,reduced:boolean){
   under.time.value=litterShader.time.value=Number.isFinite(time)?time:0;under.wind.value=reduced?0:.8;litterShader.wind.value=0;
   under.range.value=UNDERSTORY_PRESET[quality].range;litterShader.range.value=LITTER_PRESET[quality].range;
   plants.update(camera,quality);leaves.update(camera,quality);pebbles.update(camera,quality);boulders.update(camera,quality);
  },
  inspect:()=>({version:'ridge-dressing-v1',planMs,planned:{understory:understory.length,litter:litter.length,stones:stones.length,boulders:outcrops.length},drawn:{understory:plants.mesh.count,litter:leaves.mesh.count,stones:pebbles.mesh.count,boulders:boulders.mesh.count}}),
  dispose(){plants.dispose();leaves.dispose();pebbles.dispose();boulders.dispose();under.material.dispose();litterShader.material.dispose();rock.dispose();group.removeFromParent()},
 };
}
