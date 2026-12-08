import * as THREE from 'three';
import {projectRoad,sampleRoad,type CourseRoute} from '../course/environment';
import type {GraphicsQuality} from './graphics-settings';
import {loadKTX2} from './ktx2';
import {TREE_LINE_ATLAS} from './p11-assets';
import {FOLIAGE_TINT} from '../ridge/forest';
import {TILE,hash2,routeDistanceGrid,type Plant,type CoverSite} from './harbor-ground-cover';

/**
 * Harbor horizon and massing (graphics pass 5): clipped hedge runs and shrub groups in the mid-ground behind the barriers,
 * and groves of eucalyptus on the far lawn and the far bank, so the land no longer meets the sky as a bare line. Hedges
 * and shrubs share the ground-cover material and atlas; the groves are the existing P11 eucalyptus imposter, lit (so every
 * look, day to night, shades them like the rest of the scene). Three draws, no shadows. Low draws none. Pass 5b: the
 * trees nearest the camera are the real eucalyptus meshes (harbor-trees.ts), and near-road palms gain companions.
 */
/** From eucalyptus-imposter.json: the 8 views' square world size and the crown-centred card offset. */
export const EUCALYPTUS={width:24.94,center:[.327,9.314] as const};
/** Imposter albedo against the mesh trees (pass 5b): the card is lit flat from above and its baked colour is olive, so it
 *  read pale and yellow beside the palms; darker and bluer here, it meets the LOD1 meshes at the switch distance. */
export const IMPOSTER_TINT=[.104,.208,.146] as const;
export const MASSING_PRESET:Record<GraphicsQuality,{share:number;range:number}>={low:{share:0,range:0},medium:{share:.6,range:110},high:{share:.85,range:160},ultra:{share:1,range:220}};
export const GROVE_PRESET:Record<GraphicsQuality,{share:number;range:number}>={low:{share:0,range:0},medium:{share:.6,range:700},high:{share:1,range:950},ultra:{share:1,range:1300}};
/** Hedge line offset from the centre line (m) per place: a few metres behind the barrier or rail feet. */
export const HEDGE_OFFSET={harbor:13.6,express:14.8} as const;

/** A hedge block, 1 x 1 x 1 with its base at y=0: faces carry the hedge tile, the top a solid leafy band (no hard rim). */
export function hedgeBlock(){
 const pos:number[]=[],nor:number[]=[],uv:number[]=[],idx:number[]=[];
 const quad=(corners:number[][],n:number[],uvs:number[][])=>{const k=pos.length/3;corners.forEach((c,i)=>{pos.push(...c);nor.push(...n);uv.push(...uvs[i])});idx.push(k,k+1,k+2,k,k+2,k+3)};
 const face=[[0,0],[1,0],[1,1],[0,1]],top=[[0,0],[1,0],[1,.7],[0,.7]],end=[[0,0],[.3,0],[.3,1],[0,1]];
 quad([[-.5,0,.5],[.5,0,.5],[.5,1,.5],[-.5,1,.5]],[0,0,1],face);
 quad([[.5,0,-.5],[-.5,0,-.5],[-.5,1,-.5],[.5,1,-.5]],[0,0,-1],face);
 quad([[-.5,.86,.5],[.5,.86,.5],[.5,.86,-.5],[-.5,.86,-.5]],[0,1,0],top);
 quad([[.5,0,.5],[.5,0,-.5],[.5,1,-.5],[.5,1,.5]],[1,0,0],end);
 quad([[-.5,0,-.5],[-.5,0,.5],[-.5,1,.5],[-.5,1,-.5]],[-1,0,0],end);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
}

/**
 * Hedge runs and shrub groups. Hedges sit at `offset` on straights only (heading change under 20 degrees across 30 m, so
 * corners keep their sightlines), in runs of 5 to 13 segments with gaps, wholly on lawn. Shrub groups gather at paving and
 * building edges and at the ends of hedge runs.
 */
export function planMassing(route:CourseRoute,site:CoverSite,offset:number){
 const hedges:Plant[]=[],shrubs:Plant[]=[],grid=routeDistanceGrid(route,60),step=2.4;
 const heading=(s:number)=>{const p=sampleRoad(route,s);return Math.atan2(p.dx,p.dz)};
 for(const side of[-1,1]){let run=0,gap=0;
  for(let s=0;s<route.length;s+=step){
   const n=Math.floor(s/step),turn=Math.abs(Math.atan2(Math.sin(heading(s+15)-heading(s-15)),Math.cos(heading(s+15)-heading(s-15))));
   if(gap>0){gap--;continue}
   const p=sampleRoad(route,s+step/2),nx=-p.dz*side,nz=p.dx*side,x=p.x+nx*offset,z=p.z+nz*offset,yaw=Math.atan2(-p.dz,p.dx);
   const ok=turn<.35&&[[0,0],[1.15,0],[-1.15,0],[0,.45],[0,-.45]].every(([a,b])=>site.lawn(x+p.dx*a+nx*b,z+p.dz*a+nz*b))&&Math.abs(grid.at(x,z)-offset)<1.2;
   if(!ok){if(run){for(const k of[0,1])shrubs.push(shrub(x-p.dx*(1.5+k*1.2),z-p.dz*(1.5+k*1.2),n*2+k))}run=0;continue}
   if(!run)run=5+Math.floor(hash2(n,side,1)*9);
   hedges.push({x,z,yaw,width:step*1.02,height:.95+.12*hash2(n,side,2),depth:.85,tile:TILE.hedge,rank:hash2(n,side,3)});
   if(!--run){gap=1+Math.floor(hash2(n,side,4)*4);shrubs.push(shrub(x+p.dx*2.2,z+p.dz*2.2,n))}
  }
 }
 function shrub(x:number,z:number,salt:number):Plant{const pick=hash2(salt,7,5);return{x,z,yaw:hash2(salt,7,6)*Math.PI*2,width:1.1+.7*hash2(salt,7,7),height:pick<.15?1.7:1+.6*hash2(salt,7,8),tile:pick<.15?TILE.cordyline:pick<.45?TILE.blossom:TILE.dome,rank:hash2(salt,7,9)}}
 for(let j=0;j<grid.rows;j++)for(let i=0;i<grid.cols;i++){
  const d=grid.dist[j*grid.cols+i];if(!(d>=offset-.5&&d<=55))continue;const x=grid.x0+i+.5,z=grid.z0+j+.5;
  if(!site.lawn(x,z)||hash2(i,j,77)>=(site.edge(x,z)?.02:.003))continue;
  const n=2+Math.floor(hash2(i,j,78)*3);for(let k=0;k<n;k++){const a=hash2(i,j,80+k)*Math.PI*2,r=.6+1.4*hash2(i,j,90+k),sx=x+Math.cos(a)*r,sz=z+Math.sin(a)*r;if(site.lawn(sx,sz)&&grid.at(sx,sz)>=offset-1)shrubs.push(shrub(sx,sz,i*131+j*7+k))}
 }
 return{hedges,shrubs};
}

/**
 * Groves of 3 to 7 eucalyptus on a 40 m grid over the far land: never within `clear` m of the road, never on water or
 * within 28 m of a building. Deterministic.
 */
export function planGroves(route:CourseRoute,area:[number,number,number,number],land:(x:number,z:number)=>boolean,buildings:readonly {x:number;z:number}[],clear=85){
 const trees:Plant[]=[],cell=40,[x0,z0,x1,z1]=area,nearBuilding=(x:number,z:number)=>buildings.some(b=>Math.hypot(b.x-x,b.z-z)<28);
 for(let i=0;x0+i*cell<x1;i++)for(let j=0;z0+j*cell<z1;j++){
  if(hash2(i,j,301)>.42)continue;const cx=x0+(i+hash2(i,j,302))*cell,cz=z0+(j+hash2(i,j,303))*cell;
  if(!land(cx,cz)||nearBuilding(cx,cz)||projectRoad(route,cx,cz).distance<clear)continue;
  const n=3+Math.floor(hash2(i,j,304)*5);
  for(let k=0;k<n;k++){const a=hash2(i,j,310+k)*Math.PI*2,r=4+14*hash2(i,j,320+k),x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r;if(!land(x,z)||nearBuilding(x,z))continue;
   const s=.7+.45*hash2(i,j,330+k);trees.push({x,z,yaw:hash2(i,j,340+k)*Math.PI*2,width:s,height:s,tile:0,rank:hash2(i,j,350+k)})}
 }
 return trees;
}

/** The eucalyptus imposter, lit: a camera-facing card choosing one of 8 azimuth views, with an up-facing normal so sun and
 *  sky shade the whole grove consistently in every look (an unlit card would glow at night). Per-tree tint. */
export function groveMaterial(map:THREE.Texture){
 const m=new THREE.MeshStandardMaterial({name:'Harbor_tree_line',map,alphaTest:.42,side:THREE.DoubleSide,roughness:1,metalness:0});m.alphaToCoverage=true;
 m.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 groveCell;varying vec3 groveTint;\n'+FOLIAGE_TINT+shader.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n\tobjectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>',`#include <begin_vertex>
   vec3 center=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;vec3 view=normalize(vec3(cameraPosition.x-center.x,0.,cameraPosition.z-center.z));
   float yaw=atan(instanceMatrix[2].x,instanceMatrix[2].z);float angle=mod(atan(view.x,view.z)-yaw+6.2831853,6.2831853);float frame=mod(floor(angle/0.78539816+.5),8.);groveCell=vec2(mod(frame,4.),floor(frame/4.));
   vec3 right=vec3(view.z,0.,-view.x);vec3 localRight=transpose(mat3(instanceMatrix))*right/length(instanceMatrix[0].xyz);transformed=localRight*position.x+vec3(0.,position.y,0.);
   groveTint=foliageTint(center.xz)*vec3(${IMPOSTER_TINT.join(',')});`);
  shader.fragmentShader='varying vec2 groveCell;varying vec3 groveTint;\n'+shader.fragmentShader.replace('#include <map_fragment>',`vec2 atlasUv=(groveCell+vec2(clamp(vMapUv.x,.002,.998),clamp(1.-vMapUv.y,.002,.998)))/vec2(4.,2.);diffuseColor*=texture2D(map,atlasUv);diffuseColor.rgb*=groveTint*mix(.72,1.06,smoothstep(.1,.75,vMapUv.y));`);
 };
 m.customProgramCacheKey=()=>'harbor-tree-line-v2';
 return m;
}
export function groveCard(){const g=new THREE.PlaneGeometry(EUCALYPTUS.width,EUCALYPTUS.width);g.translate(EUCALYPTUS.center[0],EUCALYPTUS.center[1],0);return g}
export async function loadGroveAtlas(renderer:THREE.WebGLRenderer){const t=await loadKTX2(renderer,TREE_LINE_ATLAS,{srgb:true,repeat:false,anisotropy:4});t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;return t}

/**
 * Palm clusters (graphics pass 5b). Harbor's 49 palms near the road (12-45 m out) stood alone; about two in three now get
 * one or two companions 2.6-3.8 m away, smaller (72-95%), on lawn only, never nearer the road than their parent and never
 * within 12.3 m of the centre line (behind the barrier line, which has no gap a car fits through), at least 2.2 m from
 * every other palm, and in the parent's own instance cell (`cell`), so they join the existing palm draws.
 */
export type PalmSpot={x:number;z:number;cell:string};
export type PalmCompanion={parent:number;x:number;z:number;yaw:number;scale:number};
export function planPalmCompanions(palms:readonly PalmSpot[],lawn:(x:number,z:number)=>boolean,roadDistance:(x:number,z:number)=>number,cell:(x:number,z:number)=>string,minRoad=12.3){
 const out:PalmCompanion[]=[],taken=palms.map(p=>({x:p.x,z:p.z}));
 palms.forEach((p,i)=>{
  const d=roadDistance(p.x,p.z);if(d<12||d>45||hash2(i,7,401)>.68)return;
  const gx=roadDistance(p.x+1,p.z)-roadDistance(p.x-1,p.z),gz=roadDistance(p.x,p.z+1)-roadDistance(p.x,p.z-1),away=Math.atan2(gz,gx);
  const n=1+(hash2(i,7,402)<.4?1:0);
  for(let k=0;k<n;k++)for(let tryIndex=0;tryIndex<6;tryIndex++){
   const a=away+(hash2(i,k*7+tryIndex,403)-.5)*2.6,r=2.6+1.2*hash2(i,k*7+tryIndex,404),x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;
   if(!lawn(x,z)||roadDistance(x,z)<Math.max(minRoad,d-.5)||cell(x,z)!==p.cell||taken.some(q=>Math.hypot(q.x-x,q.z-z)<2.2))continue;
   taken.push({x,z});out.push({parent:i,x,z,yaw:hash2(i,k,405)*Math.PI*2,scale:.72+.23*hash2(i,k,406)});break}
 });
 return out;
}
