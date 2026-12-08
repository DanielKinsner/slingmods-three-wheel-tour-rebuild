import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {projectRoad,type CourseBox,type CourseRoute} from '../course/environment';

/**
 * Harbor jersey barriers (graphics pass 5). The authored barriers were plain 0.46 x 0.8 m boxes merged with the kerbs into
 * one foundation draw. This rebuilds only the barrier boxes, inside that same draw, as a safety-shape profile: a vertical
 * toe, the sloped lower face, a near-vertical upper face and a chamfered top. Every vertex stays inside the collision box
 * and no face sits more than 8 cm inside it (5 cm on the sides, 8 cm at the top edge), so contact still looks right.
 * Drain slots, lifting notches, grooves, stencils, scuffs and tyre marks are shader detail. Collision is untouched.
 */
/** Half width (m) against height (m), toe to top. */
export const BARRIER_PROFILE:readonly (readonly [number,number])[]=[[.23,0],[.23,.075],[.195,.3],[.18,.74],[.168,.79],[.15,.8]];
const FAR_SIDE=-1,ROAD_SIDE=1,TOP=0;

/** Which local x side of a barrier faces the road: +1 if local +x, -1 if local -x. */
export function roadSideOf(box:CourseBox,route:CourseRoute){
 const yaw=box.yaw??0,ax=Math.cos(yaw),az=-Math.sin(yaw),[cx,,cz]=box.center,h=box.size[0]/2;
 return projectRoad(route,cx+ax*h,cz+az*h).distance<projectRoad(route,cx-ax*h,cz-az*h).distance?1:-1;
}
const hash=(n:number)=>{const s=Math.sin(n*12.9898+78.233)*43758.5453;return s-Math.floor(s)};

/**
 * One barrier's geometry in world space: the profile swept along its length with flat-shaded strips, plus convex end caps.
 * Attribute `barrier` = (metres along, metres up, face: +1 road side / -1 far side / 0 top and caps, per-barrier hash).
 */
export function jerseyBarrierGeometry(box:CourseBox,roadSide:number,index:number){
 const yaw=box.yaw??0,[cx,cy,cz]=box.center,[sx,sy,sz]=box.size,base=cy-sy/2,kx=sx/.46,ky=sy/.8,length=sz;
 const ax=Math.cos(yaw),az=-Math.sin(yaw),lx=Math.sin(yaw),lz=Math.cos(yaw),seed=hash(index+1);
 const loop:[number,number][]=[...BARRIER_PROFILE.map(([w,h])=>[-w*kx,h*ky] as [number,number]),...[...BARRIER_PROFILE].reverse().map(([w,h])=>[w*kx,h*ky] as [number,number])];
 const position:number[]=[],normal:number[]=[],uv:number[]=[],tag:number[]=[];
 const world=(u:number,v:number,a:number)=>[cx+ax*u+lx*(a-length/2),base+v,cz+az*u+lz*(a-length/2)];
 // `along` runs left to right as seen from the road, so stencils read the right way round on either side.
 const along=(a:number)=>roadSide>0?length-a:a;
 const faceOf=(u:number,v:number)=>v>=.79*ky&&Math.abs(u)<.169*kx?TOP:Math.sign(u)===roadSide?ROAD_SIDE:FAR_SIDE;
 let arc=0;
 for(let i=0;i+1<loop.length;i++){
  const [u0,v0]=loop[i],[u1,v1]=loop[i+1],du=u1-u0,dv=v1-v0,len=Math.hypot(du,dv);if(len<1e-6)continue;
  // Outward normal of a strip in the cross-section plane (the loop runs up the -x side, over the top, down the +x side).
  const nu=-dv/len,nv=du/len,n=[ax*nu,nv,az*nu],face=faceOf((u0+u1)/2,(v0+v1)/2);
  for(const [u,v,a,arcAt] of[[u0,v0,0,arc],[u1,v1,0,arc+len],[u0,v0,length,arc],[u1,v1,length,arc+len]] as const){position.push(...world(u,v,a));normal.push(...n);uv.push(a/2,arcAt/2);tag.push(along(a),v,face,seed)}
  arc+=len;
 }
 const strips=position.length/12,index_:number[]=[];
 for(let s=0;s<strips;s++){const k=s*4;index_.push(k,k+2,k+1,k+1,k+2,k+3)}
 // End caps: the profile is convex, so a fan from its first point closes each end.
 for(const [a,sign] of[[0,-1],[length,1]] as const){const first=position.length/3;
  for(const [u,v] of loop){position.push(...world(u,v,a));normal.push(lx*sign,0,lz*sign);uv.push((u+.25)/2,v/2);tag.push(along(a),v,TOP,seed)}
  for(let i=1;i+1<loop.length;i++)index_.push(...(sign<0?[first,first+i,first+i+1]:[first,first+i+1,first+i]));
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('barrier',new THREE.Float32BufferAttribute(tag,4));g.setIndex(index_);return g;
}

/** Stencilled barrier numbers on a small canvas atlas (8 cells), drawn at load: no runtime file. */
export function barrierStencils(){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=128;const c=canvas.getContext('2d')!;c.fillStyle='#000';c.fillRect(0,0,1024,128);
 c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.font='bold 74px "Arial Narrow", Arial, sans-serif';
 ['H-04','H-11','H-17','H-23','H-30','H-36','H-42','H-48'].forEach((label,i)=>{c.save();c.translate(i*128+64,64);c.scale(.62,1);c.fillText(label,0,4);c.restore()});
 // Stencil bridges: thin gaps cut through every glyph, as a cut-out stencil leaves them.
 c.fillStyle='#000';for(let x=0;x<1024;x+=128){c.fillRect(x,58,128,5)}
 const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.NoColorSpace;t.anisotropy=4;t.name='harbor-barrier-stencils';return t;
}

const BARRIER_FRAGMENT=`varying vec4 vBarrier;varying vec3 vBarrierWorld;uniform sampler2D barrierStencil;
float bhHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float bhNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bhHash(i),bhHash(i+vec2(1.,0.)),f.x),mix(bhHash(i+vec2(0.,1.)),bhHash(i+vec2(1.,1.)),f.x),f.y);}
// Box mask with a one-pixel soft edge: 1 inside [lo,hi] in both axes.
float bhBox(vec2 p,vec2 lo,vec2 hi){vec2 w=fwidth(p)+1e-4;vec2 a=smoothstep(lo-w,lo+w,p)*(1.-smoothstep(hi-w,hi+w,p));return a.x*a.y;}
`;
/** The barrier material: the shared concrete, plus per-barrier detail from the `barrier` attribute (kerbs carry w < 0). */
export function barrierMaterial(source:THREE.MeshStandardMaterial,stencil:THREE.Texture){
 const m=source.clone();m.name=source.name+'_jersey';
 m.onBeforeCompile=shader=>{shader.uniforms.barrierStencil={value:stencil};
  shader.vertexShader='attribute vec4 barrier;varying vec4 vBarrier;varying vec3 vBarrierWorld;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n\tvBarrier=barrier;vBarrierWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader=BARRIER_FRAGMENT+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   float bhIs=step(0.,vBarrier.w),bhRoad=step(.5,vBarrier.z),bhSide=step(.5,abs(vBarrier.z)),bhA=vBarrier.x,bhY=vBarrier.y,bhSeed=vBarrier.w,bhLen=9.33;
   vec2 bhP=vec2(bhA,bhY);float bhN=bhNoise(vBarrierWorld.xz*vec2(1.3,1.3)+bhY*2.);
   // Cast concrete: each unit a slightly different pour, a darker damp foot, faint rain streaks from the top.
   float bhTone=(.9+.2*bhSeed)*(1.-.3*(1.-smoothstep(.02,.16,bhY))*bhSide)*(1.-.12*smoothstep(.55,.8,bhNoise(vec2((vBarrierWorld.x+vBarrierWorld.z)*3.,bhY*.6)))*bhSide);
   // Groove near the top, the casting joint mid-length, drain slots at the toe and lifting notches on the top.
   float bhGroove=bhBox(bhP,vec2(-1.,.733),vec2(99.,.747))*bhSide+bhBox(bhP,vec2(bhLen*.5-.012,.0),vec2(bhLen*.5+.012,.8))*bhSide;
   float bhDrain=(bhBox(bhP,vec2(bhLen*.3-.16,0.),vec2(bhLen*.3+.16,.085))+bhBox(bhP,vec2(bhLen*.7-.16,0.),vec2(bhLen*.7+.16,.085)))*bhSide;
   float bhNotch=(bhBox(bhP,vec2(bhLen*.22-.07,.77),vec2(bhLen*.22+.07,.9))+bhBox(bhP,vec2(bhLen*.78-.07,.77),vec2(bhLen*.78+.07,.9)))*(1.-bhSide);
   // Road side only: scuffs low down, black tyre marks on some units, and a stencilled number on about one in three.
   float bhScuff=smoothstep(.55,.85,bhNoise(vec2(bhA*1.7,bhY*5.)+bhSeed*37.))*(1.-smoothstep(.2,.5,bhY))*bhRoad;
   float bhTyre=step(.62,bhSeed)*smoothstep(.6,.9,bhNoise(vec2(bhA*.45+bhSeed*13.,bhY*14.)))*bhBox(bhP,vec2(bhLen*fract(bhSeed*7.)*.6,.1),vec2(bhLen*fract(bhSeed*7.)*.6+2.5+bhSeed*2.,.36))*bhRoad;
   vec2 bhSt=(bhP-vec2(bhLen*.5+.25,.43))/vec2(.62,.22);float bhStencil=0.;
   if(bhRoad>.5&&bhSeed<.36&&all(greaterThan(bhSt,vec2(0.)))&&all(lessThan(bhSt,vec2(1.))))bhStencil=texture2D(barrierStencil,vec2((floor(bhSeed*22.)+bhSt.x)/8.,bhSt.y)).r*(.55+.45*smoothstep(.2,.6,bhN));
   vec3 bhC=diffuseColor.rgb*bhTone*(1.-.55*bhGroove)*(1.-.8*bhDrain)*(1.-.6*bhNotch)*(1.-.35*bhScuff)*(1.-.75*bhTyre);
   bhC=mix(bhC,vec3(.75,.74,.7),bhStencil*.85);
   diffuseColor.rgb=mix(diffuseColor.rgb,bhC,bhIs);
   float bhShine=bhIs*bhTyre;`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n\troughnessFactor*=1.-.35*bhShine;');
 };
 m.customProgramCacheKey=()=>'harbor-jersey-barrier-v1';
 return m;
}

/**
 * Replaces the barrier boxes inside the merged foundation kerb-and-barrier mesh with jersey profiles built from the route's
 * barrier colliders (same draw, new material clone), and retires the decorative seam overlay those boxes needed (its
 * grooves are now shader detail). Returns what changed, for inspection; a no-op when the mesh is not found.
 */
export function dressHarborBarriers(root:THREE.Object3D,route:CourseRoute){
 const boxes=route.colliders.filter(b=>b.id.startsWith('barrier'));let target:THREE.Mesh|undefined;const seams:THREE.Mesh[]=[];
 root.updateMatrixWorld(true);
 // The foundation's one merged kerb-and-barrier mesh: the only non-instanced concrete mesh no taller than a barrier.
 root.traverse(o=>{if(!(o instanceof THREE.Mesh))return;if(o.userData.module==='barrierseam')seams.push(o);if(o instanceof THREE.InstancedMesh||Array.isArray(o.material)||(o.material as THREE.Material).name!=='Quality_Mineral_Stucco')return;o.geometry.computeBoundingBox();const top=o.geometry.boundingBox!.max.y;if(top>.5&&top<1)target??=o});
 if(!target||!boxes.length)return{replaced:0,keptKerbTriangles:0,addedTriangles:0,retiredSeamDraws:0,stencil:null as THREE.Texture|null,material:null as THREE.Material|null};
 const source=target.geometry,pos=source.getAttribute('position'),idx=source.getIndex(),matrix=target.matrixWorld.clone();
 // Keep every triangle that does not rise above kerb height (the kerbs); drop the barrier boxes.
 const keep:number[]=[],count=idx?idx.count:pos.count,at=(i:number)=>idx?idx.getX(i):i;
 for(let t=0;t<count;t+=3){const a=at(t),b=at(t+1),c=at(t+2);if(Math.max(pos.getY(a),pos.getY(b),pos.getY(c))<.3)keep.push(a,b,c)}
 const kerbs=new THREE.BufferGeometry();for(const name of['position','normal','uv'])if(source.getAttribute(name))kerbs.setAttribute(name,source.getAttribute(name));kerbs.setIndex(keep);
 if(!kerbs.getAttribute('uv'))kerbs.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(pos.count*2),2));
 kerbs.setAttribute('barrier',new THREE.Float32BufferAttribute(new Float32Array(pos.count*4).fill(-1),4));
 const inverse=matrix.clone().invert(),parts=boxes.map((b,i)=>{const g=jerseyBarrierGeometry(b,roadSideOf(b,route),i);g.applyMatrix4(inverse);return g});
 const merged=mergeGeometries([kerbs,...parts],false);parts.forEach(g=>g.dispose());kerbs.dispose();
 if(!merged)return{replaced:0,keptKerbTriangles:keep.length/3,addedTriangles:0,retiredSeamDraws:0,stencil:null,material:null};
 const stencil=barrierStencils(),material=barrierMaterial(target.material as THREE.MeshStandardMaterial,stencil),before=count/3;
 target.geometry=merged;target.material=material;merged.computeBoundingBox();merged.computeBoundingSphere();source.dispose();
 for(const s of seams){s.visible=false;s.removeFromParent()}
 return{replaced:boxes.length,keptKerbTriangles:keep.length/3,addedTriangles:(merged.getIndex()!.count/3)-before,retiredSeamDraws:seams.length,stencil,material};
}
