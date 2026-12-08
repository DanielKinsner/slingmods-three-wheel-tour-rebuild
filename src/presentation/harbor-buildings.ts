import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Harbor buildings (graphics pass 5). The kit warehouse read as a plain box from the road: its detailed face (windows,
 * door, sign, dock) looks away from both tracks on most placements. Two changes, neither adding a draw:
 *
 * - Geometry merged into the warehouse's existing material primitives before the kit is instanced: corrugated roller
 *   doors with frames on both side walls and the back, a fascia, downpipes and a louvre (the walls' own high windows
 *   are kept as they are).
 * - Facade shading chained onto the shared concrete and glass after the surface finish: precast panel seams, a darker
 *   plinth, rain streaks under the roof edge; window grids on the far-bank blocks; at night some window panes glow
 *   softly (kept under the bloom threshold: lit offices, not floodlights).
 *
 * No brands or logos. Runs on both Harbor and Express (same kit).
 */
type Kind=0|1|3;
/** Facade kind (1 precast panels, 3 window grid) and wall height (m) per kit module, read off kit.glb. */
export const MODULE_FACADE:Record<string,[Kind,number]>={warehouse:[1,7.5],terminal:[1,6.2],waterfrontHall0:[1,6.8],waterfrontHall1:[1,8.4],waterfrontHall2:[1,6],shore0:[3,10],shore1:[3,6.5],shore2:[3,18.65]};

/** A wall-aligned frame: outward normal n (horizontal), wall plane offset, horizontal axis u. */
type Wall={n:[number,number];offset:number;u:[number,number]};
const WAREHOUSE_WALLS:Wall[]=[{n:[1,0],offset:12.18,u:[0,-1]},{n:[-1,0],offset:12.18,u:[0,1]},{n:[0,-1],offset:11,u:[-1,0]}];
function toWall(w:Wall,g:THREE.BufferGeometry){
 // Local frame: x along the wall (u), y up, z outward (n). Columns of the basis map local to module space.
 const m=new THREE.Matrix4().makeBasis(new THREE.Vector3(w.u[0],0,w.u[1]),new THREE.Vector3(0,1,0),new THREE.Vector3(w.n[0],0,w.n[1])).setPosition(w.n[0]*w.offset,0,w.n[1]*w.offset);
 return g.applyMatrix4(m);
}
/** A box in wall-local metres: centre (u, y, out) and size (along, up, out). */
function slab(u:number,y:number,out:number,su:number,sy:number,so:number){const g=new THREE.BoxGeometry(su,sy,so);g.translate(u,y,out);return g}
/** A corrugated roller door panel: `ridges` vertical folds across its width, 2.5 cm deep, standing `out` proud of the wall. */
export function rollerDoor(u:number,width:number,bottom:number,height:number,out:number,ridges=18){
 const pos:number[]=[],nor:number[]=[],uv:number[]=[],idx:number[]=[],points=ridges*2+1;
 for(let i=0;i<points;i++){const t=i/(points-1),x=u-width/2+t*width,z=out+(i%2?.025:0),slope=(i%2?1:-1)*.7;const n=new THREE.Vector3(slope,0,1).normalize();
  for(const y of[bottom,bottom+height]){pos.push(x,y,z);nor.push(n.x,0,n.z);uv.push(t*width/2,y/2)}
  if(i){const k=i*2;idx.push(k-2,k,k-1,k-1,k,k+1)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
}
/** The warehouse additions, per kit material, in module space. */
export function warehouseDetail(){
 const aluminum:THREE.BufferGeometry[]=[],powder:THREE.BufferGeometry[]=[];
 const door=(w:Wall,u:number)=>{aluminum.push(toWall(w,rollerDoor(u,4.2,.32,4.6,.04)));for(const g of[slab(u,5.07,.06,4.7,.3,.12),slab(u-2.25,2.62,.05,.2,4.6,.1),slab(u+2.25,2.62,.05,.2,4.6,.1)])powder.push(toWall(w,g))};
 const [right,left,back]=WAREHOUSE_WALLS;
 for(const side of[right,left]){door(side,-5.6);door(side,4.6);powder.push(toWall(side,slab(0,7.36,.06,22.3,.3,.12)));for(const u of[-10.6,10.6])aluminum.push(toWall(side,slab(u,3.7,.1,.14,7.4,.14)))}
 door(back,-6);door(back,6);powder.push(toWall(back,slab(0,5.8,.08,3.2,.9,.16)),toWall(back,slab(0,7.36,.06,24.5,.3,.12)));for(const u of[-11.6,11.6])aluminum.push(toWall(back,slab(u,3.7,.1,.14,7.4,.14)));
 const merge=(list:THREE.BufferGeometry[])=>{const g=mergeGeometries(list,false)!;list.forEach(x=>x.dispose());return g};
 // Pass 5b: no clerestory band of our own; the kit's side walls already carry a row of high windows, and the band ran
 // into them (one long blue strip on Express).
 return{Quality_Aluminum:merge(aluminum),Quality_Powdercoat:merge(powder)};
}

/**
 * Before the kit is instanced (Harbor showcase and Express both clone kit meshes by name): merges the warehouse detail
 * into its aluminium, powder-coat and glass primitives, and tags each building's concrete with a `facade` attribute
 * (kind, wall height) for the facade shader. Returns the triangles added per warehouse.
 */
export function dressKitBuildings(kit:THREE.Object3D){
 let added=0,tagged=0;const detail=warehouseDetail();kit.updateMatrixWorld(true);
 kit.traverse(o=>{
  if(!(o instanceof THREE.Mesh)||!o.name.startsWith('kit_')||Array.isArray(o.material))return;const [module,material]=o.name.slice(4).split('__');
  const facade=MODULE_FACADE[module];
  if(facade&&material==='Quality_Mineral_Stucco'){const n=o.geometry.getAttribute('position').count;o.geometry.setAttribute('facade',new THREE.Float32BufferAttribute(new Float32Array(n*2).fill(0).map((_,i)=>i%2?facade[1]:facade[0]),2));tagged++}
  const extra=module==='warehouse'?detail[material as keyof typeof detail]:undefined;if(!extra)return;
  const local=extra.clone().applyMatrix4(o.matrixWorld.clone().invert()),base=o.geometry,names=Object.keys(base.attributes);
  for(const name of names)if(!local.getAttribute(name)){const a=base.getAttribute(name);local.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array(local.getAttribute('position').count*a.itemSize),a.itemSize))}
  for(const name of Object.keys(local.attributes))if(!base.getAttribute(name))local.deleteAttribute(name);
  const merged=mergeGeometries([base.index?base:base.toNonIndexed(),local.index?local:local.toNonIndexed()],false);if(!merged){local.dispose();return}
  added+=local.getIndex()!.count/3;o.geometry=merged;base.dispose();local.dispose();
 });
 for(const g of Object.values(detail))g.dispose();
 return{addedTrianglesPerWarehouse:added,taggedFacades:tagged};
}

const FACADE_NOISE=`float fcHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float fcNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fcHash(i),fcHash(i+vec2(1.,0.)),f.x),mix(fcHash(i+vec2(0.,1.)),fcHash(i+vec2(1.,1.)),f.x),f.y);}
float fcLine(float x,float hw){float w=fwidth(x)+1e-4;return 1.-smoothstep(hw-w,hw+w,abs(x));}
`;
/** Chains an extra shader edit onto a material's existing one (surface finish, ground light), as ground-light.ts does. */
function chain(m:THREE.Material,key:string,edit:(shader:THREE.WebGLProgramParametersWithUniforms)=>void){
 const compile=m.onBeforeCompile,previous=m.customProgramCacheKey.call(m);
 m.onBeforeCompile=(shader,renderer)=>{compile.call(m,shader,renderer);edit(shader)};m.customProgramCacheKey=()=>previous+'|'+key;m.needsUpdate=true;
}
/**
 * Facade shading for the kit's concrete (by its `facade` attribute; other concrete is untouched) and lit windows at night
 * on the kit's glass. Run after the surface finish has replaced the scenery materials.
 */
export function shadeFacades(root:THREE.Object3D,night:boolean){
 const concrete=new Set<THREE.Material>(),glass=new Set<THREE.Material>();
 root.traverse(o=>{if(!(o instanceof THREE.Mesh)||Array.isArray(o.material))return;const m=o.material as THREE.Material;if(m.name==='Quality_Mineral_Stucco'&&o.geometry.getAttribute('facade'))concrete.add(m);else if(m.name==='Quality_Glazing')glass.add(m)});
 const lit={value:night?1:0};
 for(const m of concrete)chain(m,'harbor-facade-v1',shader=>{shader.uniforms.facadeNight=lit;
  shader.vertexShader='attribute vec2 facade;varying vec2 vFacade;varying vec3 vFacadeLocal;varying vec3 vFacadeNormal;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n\tvFacade=facade;vFacadeLocal=position;vFacadeNormal=normal;');
  shader.fragmentShader='uniform float facadeNight;varying vec2 vFacade;varying vec3 vFacadeLocal;varying vec3 vFacadeNormal;\n'+FACADE_NOISE+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   float fcWall=step(abs(vFacadeNormal.y),.3),fcKind=vFacade.x,fcTop=vFacade.y,fcY=vFacadeLocal.y,fcU=abs(vFacadeNormal.x)>abs(vFacadeNormal.z)?vFacadeLocal.z:vFacadeLocal.x;
   float fcPanels=step(.5,fcKind)*step(fcKind,1.5)*fcWall,fcGrid=step(2.5,fcKind)*fcWall;
   // Precast panels: 3 m joints, a joint at 3.6 m, a tone per panel, a damp plinth and rain streaks under the roof edge.
   float fcSeam=max(fcLine(fcU-3.*floor(fcU/3.+.5),.018),fcLine(fcY-3.6,.015));
   float fcStreak=smoothstep(.55,.85,fcNoise(vec2(fcU*1.6,fcY*.08)))*smoothstep(fcTop-3.,fcTop-.2,fcY);
   float fcPanel=.95+.1*fcHash(vec2(floor(fcU/3.),floor(fcY/3.6)));
   vec3 fcC=diffuseColor.rgb*fcPanel*(1.-.45*fcSeam)*mix(.72,1.,smoothstep(.25,.6,fcY))*(1.-.22*fcStreak);
   // Window grid on the far-bank blocks: floors every 3 m, bays every 2.8 m; dark glass, some lit at night.
   vec2 fcCell=vec2(fcU/2.8,(fcY-1.)/3.);vec2 fcIn=fract(fcCell);float fcWin=fcGrid*step(1.,fcY)*step(fcY,fcTop-1.)*step(.2,fcIn.x)*step(fcIn.x,.8)*step(.25,fcIn.y)*step(fcIn.y,.75);
   float fcOn=fcWin*step(fcHash(floor(fcCell)+floor(vFacadeLocal.xz*.01)),.42)*facadeNight;
   fcC=mix(fcC,vec3(.035,.045,.055),fcWin);
   diffuseColor.rgb=mix(diffuseColor.rgb,fcC,max(fcPanels,fcGrid));`).replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n\ttotalEmissiveRadiance+=fcOn*vec3(1.,.78,.5)*.35;').replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n\troughnessFactor=mix(roughnessFactor,.12,fcWin);');
 });
 for(const m of glass)chain(m,'harbor-glass-night-v1',shader=>{shader.uniforms.facadeNight=lit;
  shader.vertexShader='varying vec3 vGlassWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
   #ifdef USE_INSTANCING
   vGlassWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
   #else
   vGlassWorld=(modelMatrix*vec4(transformed,1.)).xyz;
   #endif`);
  shader.fragmentShader='uniform float facadeNight;varying vec3 vGlassWorld;\n'+FACADE_NOISE+shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n\tvec2 glCell=vec2(vGlassWorld.x+vGlassWorld.z,vGlassWorld.y)/vec2(1.5,1.2),glPane=fract(glCell);\n\ttotalEmissiveRadiance+=facadeNight*step(fcHash(floor(glCell/vec2(2.,2.))),.22)*step(.08,glPane.x)*step(glPane.x,.92)*step(.1,glPane.y)*step(glPane.y,.9)*vec3(1.,.8,.55)*.16;');
 });
 return{concrete:concrete.size,glass:glass.size};
}
