import * as THREE from 'three';
import type {CourseRoute} from '../course/environment';
import type {GraphicsQuality} from './graphics-settings';
import {FOLIAGE_TINT} from '../ridge/forest';

/**
 * Harbor ground cover (graphics pass 5): instanced grass tufts and plant clumps on the lawn beside the road, a dense
 * fringe at the barrier or rail feet and along paving edges, clumps thinning with distance, and planted rings of
 * ornamental grass round palm bases. One draw, alpha-tested with alpha to coverage (never blended), no shadows, sway that
 * stops under reduced motion. Low draws none.
 *
 * The plants are a small procedural card atlas drawn at load (4 x 3 tiles, 1024 x 768; the third row is the shrubs and
 * hedge of harbor-massing.ts): no runtime file. The P11
 * ground-cover cards were tried first; recoloured from straw they read as round green buns from road height.
 */
export const TILE={short:0,medium:1,wild:2,feather:3,fescue:4,flowering:5,dry:6,fountain:7,hedge:8,dome:9,blossom:10,cordyline:11} as const;
export const ATLAS_ROWS=3;
/** Per preset: share of the planned plants drawn and how far out (m). Low: none. */
export const GROUND_COVER_PRESET:Record<GraphicsQuality,{share:number;range:number}>={low:{share:0,range:0},medium:{share:.35,range:42},high:{share:.65,range:68},ultra:{share:1,range:92}};
/** Seeded 0..1 sequence (the atlas is identical on every machine). */
export function seeded(seed:number){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}}
type Rgb=[number,number,number];
/** Blade recipe per tile: count, height and spread (fractions of the tile), lean, base and tip colours (sRGB 0-255), plume or flower heads. */
export const GRASS_TILES:{blades:number;height:[number,number];spread:number;lean:number;width:number;base:Rgb;tip:Rgb;dry:number;heads?:'plume'|'flower'|'seed'}[]=[
 {blades:70,height:[.32,.62],spread:.34,lean:.22,width:.018,base:[44,58,26],tip:[104,122,54],dry:.06},
 {blades:60,height:[.45,.85],spread:.3,lean:.28,width:.016,base:[46,60,28],tip:[112,128,58],dry:.18},
 {blades:42,height:[.5,.95],spread:.38,lean:.35,width:.012,base:[52,64,30],tip:[128,134,70],dry:.3,heads:'seed'},
 {blades:70,height:[.6,.98],spread:.2,lean:.18,width:.011,base:[96,92,52],tip:[196,174,118],dry:0,heads:'plume'},
 {blades:90,height:[.25,.5],spread:.4,lean:.45,width:.012,base:[60,82,84],tip:[132,160,160],dry:0},
 {blades:55,height:[.3,.6],spread:.36,lean:.25,width:.017,base:[44,62,28],tip:[98,126,52],dry:.05,heads:'flower'},
 {blades:48,height:[.25,.55],spread:.36,lean:.38,width:.014,base:[92,86,48],tip:[176,158,98],dry:1},
 {blades:65,height:[.55,.95],spread:.24,lean:.3,width:.012,base:[70,40,40],tip:[150,96,82],dry:0,heads:'plume'},
];
/** Draws the plant atlas: 4 x 2 grass tiles, then a row of leafy shrubs (each tile 256 px, base at the bottom). */
export function drawGrassAtlas(c:CanvasRenderingContext2D,size=256){
 c.clearRect(0,0,size*4,size*ATLAS_ROWS);
 GRASS_TILES.forEach((tile,t)=>{const ox=(t%4)*size,oy=Math.floor(t/4)*size,r=seeded(7919*(t+1));
  for(let i=0;i<tile.blades;i++){
   const h=(tile.height[0]+(tile.height[1]-tile.height[0])*r())*size*.96,bx=ox+size/2+(r()-.5)*2*tile.spread*size*.6,lean=(r()-.5)*2*tile.lean*size,w=tile.width*size*(.7+.6*r()),dry=r()<tile.dry;
   const tip:Rgb=dry?[176,160,100]:tile.tip,mix=r(),col=(k:number)=>Math.round(tile.base[k]+(tip[k]-tile.base[k])*(.55+.45*mix));
   const by=oy+size-2,tx=bx+lean,ty=by-h,cx=bx+lean*.35,cy=by-h*.6,g=c.createLinearGradient(bx,by,tx,ty);g.addColorStop(0,`rgb(${tile.base.join(',')})`);g.addColorStop(1,`rgb(${col(0)},${col(1)},${col(2)})`);
   c.fillStyle=g;c.beginPath();c.moveTo(bx-w,by);c.quadraticCurveTo(cx-w*.6,cy,tx,ty);c.quadraticCurveTo(cx+w*.6,cy,bx+w,by);c.closePath();c.fill();
   if(tile.heads==='plume'&&r()<.55){c.fillStyle=`rgba(${tip.map(v=>Math.min(255,v+30)).join(',')},.95)`;c.beginPath();c.ellipse(tx,ty+h*.05,w*1.5,h*.075,Math.atan2(lean,h)*.8,0,Math.PI*2);c.fill()}
   if(tile.heads==='seed'&&r()<.3){c.fillStyle='rgb(150,132,80)';c.beginPath();c.ellipse(tx,ty+h*.04,w*1.1,h*.06,0,0,Math.PI*2);c.fill()}
   if(tile.heads==='flower'&&r()<.3){c.fillStyle=r()<.5?'rgb(236,226,200)':'rgb(232,196,62)';c.beginPath();c.arc(tx,ty,w*1.35,0,Math.PI*2);c.fill()}
  }});
}
/** Leaf colours (sRGB) for the shrub row: dark, mid and light greens per tile, flower colour for the blossom shrub. */
const LEAVES:[number,number,number][][]=[[[34,52,26],[52,74,34],[78,100,46]],[[38,56,30],[58,82,40],[92,116,54]],[[40,58,30],[62,86,42],[96,118,56]],[[46,62,40],[78,100,66],[120,140,96]]];
/**
 * Third atlas row: 8 a clipped hedge face (full width, ragged top), 9 a rounded shrub, 10 a flowering shrub (bougainvillea
 * pinks), 11 a cordyline (spiky leaves on a short stem). Thousands of small leaves in three greens, darker inside.
 */
export function drawShrubTiles(c:CanvasRenderingContext2D,size=256){
 const oy=size*2;
 for(let t=0;t<4;t++){const ox=t*size,r=seeded(31337*(t+3)),shades=LEAVES[t];
  if(t===3){for(let i=0;i<46;i++){const a=-Math.PI/2+(r()-.5)*2.6,len=size*(.3+.35*r()),bx=ox+size/2,by=oy+size*.62,tx=bx+Math.cos(a)*len,ty=by+Math.sin(a)*len,w=size*.022,s=shades[Math.floor(r()*3)];
    c.fillStyle=`rgb(${s.join(',')})`;c.beginPath();c.moveTo(bx-w,by);c.quadraticCurveTo((bx+tx)/2-w,(by+ty)/2,tx,ty);c.quadraticCurveTo((bx+tx)/2+w,(by+ty)/2,bx+w,by);c.fill()}
   c.fillStyle='rgb(92,76,58)';c.fillRect(ox+size/2-size*.03,oy+size*.6,size*.06,size*.4);continue}
  const inside=(x:number,y:number)=>t===0?y>.16+.05*Math.sin(x*23)+.04*Math.sin(x*61):Math.hypot((x-.5)/.46,(y-.62)/.4)<1&&y<.97;
  for(let i=0;i<5200;i++){const x=r(),y=r();if(!inside(x,y))continue;const depth=t===0?Math.min(1,(y-.16)*3):Math.hypot((x-.5)/.46,(y-.62)/.4),shade=depth<.45&&r()<.7?2:depth>.8&&r()<.6?0:1,s=shades[shade],v=.85+.3*r();
   c.fillStyle=`rgb(${s.map(k=>Math.min(255,Math.round(k*v))).join(',')})`;c.beginPath();c.ellipse(ox+x*size,oy+y*size,size*.016,size*.009,r()*Math.PI,0,Math.PI*2);c.fill()}
  if(t===2)for(let i=0;i<260;i++){const x=r(),y=r();if(!inside(x,y)||y>.8)continue;c.fillStyle=r()<.7?'rgb(196,52,120)':'rgb(222,96,156)';c.beginPath();c.arc(ox+x*size,oy+y*size,size*.011,0,Math.PI*2);c.fill()}
 }
}
export function grassAtlas(){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256*ATLAS_ROWS;const c=canvas.getContext('2d')!;drawGrassAtlas(c);drawShrubTiles(c);
 const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.name='harbor-grass-atlas';return t;
}

/** Top-down ground classes, rasterised from the scene itself. bit 1 = lawn, bit 2 = hard (paving, road, roofs, water). */
export class CoverageGrid {
 readonly cols:number;readonly rows:number;readonly data:Uint8Array;
 constructor(readonly x0:number,readonly z0:number,x1:number,z1:number,readonly cell:number){this.cols=Math.ceil((x1-x0)/cell);this.rows=Math.ceil((z1-z0)/cell);this.data=new Uint8Array(this.cols*this.rows)}
 /** Marks every cell whose centre lies inside the triangle (top view). */
 triangle(ax:number,az:number,bx:number,bz:number,cx:number,cz:number,bit:number){
  const s=this.cell,i0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-this.x0)/s)),i1=Math.min(this.cols-1,Math.floor((Math.max(ax,bx,cx)-this.x0)/s)),j0=Math.max(0,Math.floor((Math.min(az,bz,cz)-this.z0)/s)),j1=Math.min(this.rows-1,Math.floor((Math.max(az,bz,cz)-this.z0)/s));
  const area=(bx-ax)*(cz-az)-(bz-az)*(cx-ax);if(Math.abs(area)<1e-9)return;
  for(let j=j0;j<=j1;j++){const z=this.z0+(j+.5)*s;for(let i=i0;i<=i1;i++){const x=this.x0+(i+.5)*s,w0=(bx-ax)*(z-az)-(bz-az)*(x-ax),w1=(cx-bx)*(z-bz)-(cz-bz)*(x-bx),w2=(ax-cx)*(z-cz)-(az-cz)*(x-cx);if(area>0?w0>=0&&w1>=0&&w2>=0:w0<=0&&w1<=0&&w2<=0)this.data[j*this.cols+i]|=bit}}
 }
 at(x:number,z:number){const i=Math.floor((x-this.x0)/this.cell),j=Math.floor((z-this.z0)/this.cell);return i<0||j<0||i>=this.cols||j>=this.rows?0:this.data[j*this.cols+i]}
 lawn(x:number,z:number){return this.at(x,z)===1}
 /** Lawn with hard ground within `metres` (a paving edge, a kerb, a building). */
 edge(x:number,z:number,metres:number){for(const [dx,dz] of[[metres,0],[-metres,0],[0,metres],[0,-metres]])if(this.at(x+dx,z+dz)&2)return true;return false}
}
/** Not ground: plants, lamps, glass and window atlases never mark cover. */
const IGNORE=/Leaflets|Palm|Luminaire|Practical|Glazing|Frond|Bark/;
/** Rasterises the scenery under `root`: horizontal turf triangles as lawn, every other horizontal surface as hard. */
export function rasterizeGround(root:THREE.Object3D,bounds:[number,number,number,number],cell=.5,classify:(mesh:THREE.Mesh,material:string)=>number=(_m,name)=>/Turf/.test(name)?1:2){
 const grid=new CoverageGrid(...bounds,cell),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),m=new THREE.Matrix4(),instance=new THREE.Matrix4(),n=new THREE.Vector3(),e1=new THREE.Vector3(),e2=new THREE.Vector3();
 root.updateMatrixWorld(true);
 root.traverse(o=>{
  if(!(o instanceof THREE.Mesh)||!o.visible||Array.isArray(o.material))return;const name=(o.material as THREE.Material).name;if(IGNORE.test(name))return;
  const bit=classify(o,name),p=o.geometry.getAttribute('position'),idx=o.geometry.getIndex();if(!p)return;const count=idx?idx.count:p.count;
  const copies=o instanceof THREE.InstancedMesh?o.count:1;
  for(let k=0;k<copies;k++){
   if(o instanceof THREE.InstancedMesh){o.getMatrixAt(k,instance);m.multiplyMatrices(o.matrixWorld,instance)}else m.copy(o.matrixWorld);
   for(let t=0;t<count;t+=3){
    const i0=idx?idx.getX(t):t,i1=idx?idx.getX(t+1):t+1,i2=idx?idx.getX(t+2):t+2;
    a.fromBufferAttribute(p,i0).applyMatrix4(m);b.fromBufferAttribute(p,i1).applyMatrix4(m);c.fromBufferAttribute(p,i2).applyMatrix4(m);
    n.crossVectors(e1.subVectors(b,a),e2.subVectors(c,a));const len=n.length();if(len<1e-9||Math.abs(n.y)/len<.6||Math.max(a.y,b.y,c.y)<-.35)continue;
    grid.triangle(a.x,a.z,b.x,b.z,c.x,c.z,bit);
   }
  }
 });
 return grid;
}
/** Distance (m) from each 1 m cell to the route centre line, out to `band`; Infinity beyond. */
export function routeDistanceGrid(route:CourseRoute,band:number){
 let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;for(const [x,z] of route.centerline){x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z)}
 x0=Math.floor(x0-band-1);z0=Math.floor(z0-band-1);x1=Math.ceil(x1+band+1);z1=Math.ceil(z1+band+1);
 const cols=x1-x0,rows=z1-z0,dist=new Float32Array(cols*rows).fill(Infinity),line=route.centerline;
 for(let s=0;s<line.length;s++){const [ax,az]=line[s],[bx,bz]=line[(s+1)%line.length],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1;
  const i0=Math.max(0,Math.floor(Math.min(ax,bx)-band-x0)),i1=Math.min(cols-1,Math.ceil(Math.max(ax,bx)+band-x0)),j0=Math.max(0,Math.floor(Math.min(az,bz)-band-z0)),j1=Math.min(rows-1,Math.ceil(Math.max(az,bz)+band-z0));
  for(let j=j0;j<=j1;j++){const z=z0+j+.5;for(let i=i0;i<=i1;i++){const x=x0+i+.5,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/l2)),d=Math.hypot(x-ax-dx*t,z-az-dz*t),k=j*cols+i;if(d<dist[k])dist[k]=d}}}
 return{x0,z0,cols,rows,dist,at(x:number,z:number){const i=Math.floor(x-x0),j=Math.floor(z-z0);return i<0||j<0||i>=cols||j>=rows?Infinity:dist[j*cols+i]}};
}
/** Deterministic 0..1 hash of two integers and a salt. */
export const hash2=(i:number,j:number,salt=0)=>{const s=Math.sin(i*127.1+j*311.7+salt*74.7)*43758.5453;return s-Math.floor(s)};

export type Plant={x:number;z:number;yaw:number;width:number;height:number;tile:number;rank:number;/** Defaults to width (round plants); hedges are longer than deep. */depth?:number};
export type CoverSite={
 /** Is this point planted lawn (behind the barriers or rails, never on paving, road or under a building)? */
 lawn(x:number,z:number):boolean;
 /** Lawn next to paving, kerb or building: plants gather along the edge. */
 edge(x:number,z:number):boolean;
 /** Centre-line distance band of the barrier or rail feet (lawn side). */
 feet:[number,number];
 /** Palm bases: ornamental grass rings. */
 palms:readonly {x:number;z:number}[];
};
/**
 * The plant plan: a dense, low fringe on the lawn at the barrier or rail feet and along paving edges; clumps of three to six
 * tufts on the open lawn, thinning out to `band`; planted rings of ornamental grass round palm bases. Deterministic (hash of
 * the 1 m cell), so every run and every machine plants the same lawn. Densities are for Ultra; other presets draw a share.
 */
export function planGroundCover(route:CourseRoute,site:CoverSite,band=40){
 const grid=routeDistanceGrid(route,band),plants:Plant[]=[];
 const push=(x:number,z:number,tile:number,width:number,height:number,salt:number)=>plants.push({x,z,yaw:hash2(Math.round(x*7),Math.round(z*7),salt+3)*Math.PI*2,width:width*(.8+.4*hash2(x*13,z*5,salt)),height:height*(.75+.5*hash2(z*11,x*3,salt+1)),tile,rank:hash2(Math.round(x*31),Math.round(z*17),salt+9)});
 for(let j=0;j<grid.rows;j++)for(let i=0;i<grid.cols;i++){
  const d=grid.dist[j*grid.cols+i];if(!(d>=site.feet[0]&&d<=band))continue;
  const cx=grid.x0+i,cz=grid.z0+j,feet=d<=site.feet[1];
  // Fringe: up to five low tufts a square metre at the feet and paving edges, overlapping into a continuous unmown edge.
  for(let k=0;k<5;k++){
   const x=cx+hash2(i,j,k*2+1),z=cz+hash2(i,j,k*2+2);if(!site.lawn(x,z))continue;
   const edge=!feet&&site.edge(x,z),density=feet?4.2:edge?3:0;if(hash2(i,j,k+40)*5>=density)continue;
   const pick=hash2(i,j,k+60);push(x,z,pick<.5?TILE.short:pick<.8?TILE.medium:pick<.92?TILE.dry:TILE.wild,.7,.42,k);
  }
  // Clumps on the open lawn: a clump centre in this cell with a chance that falls off with distance from the road.
  if(feet||hash2(i,j,90)>=.2*Math.exp(-(d-site.feet[1])/11)+.025)continue;
  const ox=cx+hash2(i,j,91),oz=cz+hash2(i,j,92);if(!site.lawn(ox,oz))continue;
  const n=3+Math.floor(hash2(i,j,93)*4),kind=hash2(i,j,94);
  for(let k=0;k<n;k++){const a=hash2(i,j,100+k)*Math.PI*2,r=.15+.45*hash2(i,j,120+k),x=ox+Math.cos(a)*r,z=oz+Math.sin(a)*r;if(!site.lawn(x,z))continue;
   push(x,z,kind<.55?TILE.medium:kind<.8?TILE.wild:kind<.92?TILE.short:TILE.flowering,.8,.62,k+7)}
 }
 // Palm bases: a planted ring of feather, fountain and blue fescue grass with a few flowering clumps.
 for(const [n,p] of site.palms.entries())for(let k=0;k<10;k++){
  const a=k/10*Math.PI*2+hash2(n,k,5),r=.5+1.2*hash2(n,k,6),x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;if(!site.lawn(x,z))continue;
  const pick=hash2(n,k,7),tall=pick<.6;push(x,z,pick<.35?TILE.feather:pick<.6?TILE.fountain:pick<.85?TILE.fescue:TILE.flowering,tall?1:.75,tall?1.05:.5,n+k);
 }
 return plants;
}

const GROUND_VERTEX=`attribute vec2 gcData;uniform float gcTime;uniform float gcWind;uniform float gcRange;varying vec3 vGcTint;
${FOLIAGE_TINT}`;
/**
 * The shared plant material: atlas tile per instance, per-plant tint, up-facing lighting (cards are lit like the lawn they stand in, not edge-on), sway, and a shrink-out at the range
 * edge so plants never pop. Nothing emissive and no translucency: at night they darken with the lawn.
 */
export function plantMaterial(map:THREE.Texture){
 const time={value:0},wind={value:1},range={value:60};
 const material=new THREE.MeshStandardMaterial({name:'Harbor_ground_cover',map,alphaTest:.5,side:THREE.DoubleSide,roughness:1,metalness:0});material.alphaToCoverage=true;
 material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,{gcTime:time,gcWind:wind,gcRange:range});
  shader.vertexShader=GROUND_VERTEX+shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
   vMapUv=vec2((mod(gcData.x,4.)+uv.x)/4.,1.-(floor(gcData.x/4.)+1.-uv.y)/${ATLAS_ROWS}.);`).replace('#include <begin_vertex>',`#include <begin_vertex>
   vec3 gcOrigin=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
   float gcFade=1.-smoothstep(gcRange*.72,gcRange,distance(cameraPosition.xz,gcOrigin.xz)),gcH=max(0.,position.y);
   transformed.xz+=gcWind*gcH*gcH*.09*vec2(sin(gcTime*1.9+gcOrigin.x*.7+gcData.y*6.),cos(gcTime*1.45+gcOrigin.z*.6));
   transformed*=gcFade;
   vGcTint=foliageTint(gcOrigin.xz);`);
  shader.fragmentShader='varying vec3 vGcTint;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   diffuseColor.rgb*=vGcTint;`).replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n\tnormal=normalize(vNormal);');
 };
 material.customProgramCacheKey=()=>'harbor-ground-cover-v1';
 return{material,time,wind,range};
}
/** Crossed vertical cards, base at y=0, 1 x 1; normals lean up so the cards light like the ground they grow from. */
export function crossedCards(planes=2){
 const parts:number[]=[],normals:number[]=[],uvs:number[]=[],index:number[]=[];
 for(let p=0;p<planes;p++){const a=p*Math.PI/planes,cx=Math.cos(a)*.5,cz=Math.sin(a)*.5,nx=-Math.sin(a)*.35,nz=Math.cos(a)*.35,k=parts.length/3,n=new THREE.Vector3(nx,1,nz).normalize();
  for(const [x,y,z,u,v] of[[-cx,0,-cz,0,0],[cx,0,cz,1,0],[-cx,1,-cz,0,1],[cx,1,cz,1,1]]){parts.push(x,y,z);normals.push(n.x,n.y,n.z);uvs.push(u,v)}
  index.push(k,k+1,k+2,k+1,k+3,k+2)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(parts,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(index);return g;
}

/**
 * Instanced plants drawn from 24 m buckets near the camera. Plants in a bucket are stored densest-share first (by rank), so
 * a preset draws a prefix of each bucket; the instance buffer is rebuilt only when the camera crosses into new buckets.
 */
export class PlantField {
 readonly mesh:THREE.InstancedMesh;private buckets=new Map<string,{cx:number;cz:number;start:number;count:number}>();private matrices:Float32Array;private data:Float32Array;private lastKey='';
 constructor(readonly plants:Plant[],geometry:THREE.BufferGeometry,material:THREE.Material,private presets:Record<GraphicsQuality,{share:number;range:number}>,name:string,private bucket=24){
  const key=(p:Plant)=>Math.floor(p.x/bucket)+':'+Math.floor(p.z/bucket),sorted=[...plants].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:a.rank-b.rank);
  this.matrices=new Float32Array(sorted.length*16);this.data=new Float32Array(sorted.length*2);const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),pos=new THREE.Vector3(),scale=new THREE.Vector3();
  sorted.forEach((p,i)=>{m.compose(pos.set(p.x,0,p.z),q.setFromAxisAngle(up,p.yaw),scale.set(p.width,p.height,p.depth??p.width));m.toArray(this.matrices,i*16);this.data[i*2]=p.tile;this.data[i*2+1]=p.rank;const k=key(p),b=this.buckets.get(k);if(b)b.count++;else this.buckets.set(k,{cx:(Math.floor(p.x/bucket)+.5)*bucket,cz:(Math.floor(p.z/bucket)+.5)*bucket,start:i,count:1})});
  geometry.setAttribute('gcData',new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1,sorted.length)*2),2).setUsage(THREE.DynamicDrawUsage));
  this.mesh=new THREE.InstancedMesh(geometry,material,Math.max(1,sorted.length));this.mesh.name=name;this.mesh.count=0;this.mesh.frustumCulled=false;this.mesh.castShadow=false;this.mesh.receiveShadow=true;this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.mesh.visible=false;
 }
 /** Returns the drawn count. */
 update(camera:THREE.Vector3,quality:GraphicsQuality){
  const {share,range}=this.presets[quality],b=this.bucket,key=quality+':'+Math.floor(camera.x/(b/2))+':'+Math.floor(camera.z/(b/2));if(key===this.lastKey)return this.mesh.count;this.lastKey=key;
  const out=this.mesh.instanceMatrix.array as Float32Array,attr=this.mesh.geometry.getAttribute('gcData') as THREE.InstancedBufferAttribute,data=attr.array as Float32Array;let n=0;
  if(share>0)for(const bucket of this.buckets.values()){if(Math.hypot(bucket.cx-camera.x,bucket.cz-camera.z)>range+b*.71)continue;const take=Math.round(bucket.count*share);if(!take)continue;
   out.set(this.matrices.subarray(bucket.start*16,(bucket.start+take)*16),n*16);data.set(this.data.subarray(bucket.start*2,(bucket.start+take)*2),n*2);n+=take}
  this.mesh.count=n;this.mesh.visible=n>0;this.mesh.instanceMatrix.clearUpdateRanges();this.mesh.instanceMatrix.addUpdateRange(0,n*16);this.mesh.instanceMatrix.needsUpdate=true;attr.clearUpdateRanges();attr.addUpdateRange(0,n*2);attr.needsUpdate=true;
  return n;
 }
 dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.dispose()}
}
