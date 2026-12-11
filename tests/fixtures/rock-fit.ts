import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {RALLY_ROUTE} from '../../src/rally/route';
import {rallyBasinGeometry,rallyBasinSampler,type RallyPlacement} from '../../src/rally/layout';

/**
 * Graphics pass 7: how well each visible Redstone rock matches its physics box where a car can touch it. For every
 * rock, sample the box outline, take the physical ground there (rallyGround below) and, from 0.2 to 1.4 m above that
 * ground and only where the box is (not below its foot or above its top), cut the rock mesh horizontally. Along each
 * ray from the box centre the deviation is the rock's outer edge minus the box's edge: positive means rock a car would
 * drive into, negative an invisible wall.
 */
export type Mesh={positions:Float32Array;indices:Uint32Array};
export function readGlbMesh(path:string,nodeName?:string):Mesh{
 const b=readFileSync(path),jsonLength=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+jsonLength).toString()),bin=b.subarray(20+jsonLength+8);
 const positions:number[]=[],indices:number[]=[];
 for(const node of j.nodes){if(node.mesh===undefined||nodeName&&node.name!==nodeName)continue;for(const prim of j.meshes[node.mesh].primitives){
  const base=positions.length/3,pa=j.accessors[prim.attributes.POSITION],pv=j.bufferViews[pa.bufferView],ia=j.accessors[prim.indices],iv=j.bufferViews[ia.bufferView];
  const pos=new Float32Array(bin.buffer,bin.byteOffset+(pv.byteOffset??0)+(pa.byteOffset??0),pa.count*3);positions.push(...pos);
  const off=bin.byteOffset+(iv.byteOffset??0)+(ia.byteOffset??0),idx=ia.componentType===5125?new Uint32Array(bin.buffer.slice(off,off+ia.count*4)):new Uint16Array(bin.buffer.slice(off,off+ia.count*2));
  for(const i of idx)indices.push(i+base)}}
 return{positions:new Float32Array(positions),indices:new Uint32Array(indices)};
}
/**
 * The physical ground at a point: the highest of the surfaces the race hands the physics (the route's road, shoulder and
 * terrain ribbons out to 32 m, RALLY_ROUTE.supportMeshes, and the scenic basin, loadRallyPresentation's `support`), each
 * interpolated over its own triangles as the tyre rays meet them.
 */
const basinHeight=rallyBasinSampler(rallyBasinGeometry()),CELL=8,ribbons=new Map<string,number[]>(),tris:number[][]=[];
for(const mesh of RALLY_ROUTE.supportMeshes??[])for(let t=0;t<mesh.indices.length;t+=3){const v=[0,1,2].map(k=>mesh.indices[t+k]*3),tri=v.flatMap(i=>[mesh.vertices[i],mesh.vertices[i+1],mesh.vertices[i+2]]),id=tris.push(tri)-1;
 const xs=[tri[0],tri[3],tri[6]],zs=[tri[2],tri[5],tri[8]];for(let gx=Math.floor(Math.min(...xs)/CELL);gx<=Math.floor(Math.max(...xs)/CELL);gx++)for(let gz=Math.floor(Math.min(...zs)/CELL);gz<=Math.floor(Math.max(...zs)/CELL);gz++){const key=gx+':'+gz;(ribbons.get(key)??ribbons.set(key,[]).get(key)!).push(id)}}
export function rallyGround(x:number,z:number){let best=basinHeight(x,z);if(Number.isNaN(best))best=-Infinity;
 for(const id of ribbons.get(Math.floor(x/CELL)+':'+Math.floor(z/CELL))??[]){const t=tris[id],ax=t[0],az=t[2],bx=t[3]-ax,bz=t[5]-az,cx=t[6]-ax,cz=t[8]-az,px=x-ax,pz=z-az,den=bx*cz-bz*cx;if(Math.abs(den)<1e-12)continue;
  const u=(px*cz-pz*cx)/den,v=(bx*pz-bz*px)/den;if(u<-1e-9||v<-1e-9||u+v>1+1e-9)continue;best=Math.max(best,t[1]+(t[4]-t[1])*u+(t[7]-t[1])*v)}
 return best}
export type Fit={worstOut:number;worstIn:number;samples:number;worstInAt?:{angle:number;height:number;ground:number}};
/** `matrix`: the visual instance transform; the collider is the placement's box (3.5 x 5.6 x 2.3 kit units). */
export function rockFit(mesh:Mesh,matrix:THREE.Matrix4,p:RallyPlacement,rays=72,band:[number,number]=[.2,1.4]):Fit{
 const k=p.scale,w=p.stretch??1,hx=1.75*k*w,hz=1.15*k*w,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 // Box frame: local (u,v) -> world x = cx + u*c + v*s, z = cz - u*s + v*c (three's rotation about +y by yaw).
 const world=new Float32Array(mesh.positions.length),v=new THREE.Vector3();
 for(let i=0;i<mesh.positions.length;i+=3){v.set(mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]).applyMatrix4(matrix);world[i]=v.x-p.x;world[i+1]=v.y;world[i+2]=v.z-p.z}
 const dirs:{du:number;dv:number;rBox:number;lo:number;hi:number}[]=[];
 for(let r=0;r<rays;r++){const a=(r+.5)/rays*Math.PI*2,du=Math.cos(a),dv=Math.sin(a),rBox=Math.min(hx/Math.max(Math.abs(du),1e-9),hz/Math.max(Math.abs(dv),1e-9)),u=du*rBox,vv=dv*rBox,g=rallyGround(p.x+u*c+vv*s,p.z-u*s+vv*c);dirs.push({du,dv,rBox,lo:Math.max(g+band[0],p.y),hi:Math.min(g+band[1],p.y+5.6*k)})}
 // Only where the box is: below its foot (a downhill outline) or above its top there is no collider to match.
 const live=dirs.filter(d=>d.hi>=d.lo);dirs.length=0;dirs.push(...live);if(!dirs.length)return{worstOut:0,worstIn:0,samples:0};
 const lo=Math.min(...dirs.map(d=>d.lo)),hi=Math.max(...dirs.map(d=>d.hi));let worstOut=-Infinity,worstIn=Infinity,samples=0,worstInAt:Fit['worstInAt'];
 for(let h=lo;h<=hi+1e-6;h+=.2){
  const segs:number[]=[];
  for(let t=0;t<mesh.indices.length;t+=3){const a=mesh.indices[t]*3,b=mesh.indices[t+1]*3,cc=mesh.indices[t+2]*3,pts:number[]=[];
   for(const [i,j] of [[a,b],[b,cc],[cc,a]]){const yi=world[i+1]-h,yj=world[j+1]-h;if((yi<0)!==(yj<0)){const f=yi/(yi-yj),x=world[i]+(world[j]-world[i])*f,z=world[i+2]+(world[j+2]-world[i+2])*f;pts.push(x*c-z*s,x*s+z*c)}}
   if(pts.length===4)segs.push(...pts)}
  for(const d of dirs){if(h<d.lo-1e-6||h>d.hi+1e-6)continue;let far=0;
   for(let q=0;q<segs.length;q+=4){const ax=segs[q],ay=segs[q+1],bx=segs[q+2],by=segs[q+3],ex=bx-ax,ey=by-ay,den=d.du*ey-d.dv*ex;if(Math.abs(den)<1e-12)continue;
    const tRay=(ax*ey-ay*ex)/den,tSeg=(ax*d.dv-ay*d.du)/den;if(tRay>0&&tSeg>=0&&tSeg<=1)far=Math.max(far,tRay)}
   const dev=far-d.rBox;worstOut=Math.max(worstOut,dev);if(dev<worstIn){worstIn=dev;worstInAt={angle:Math.atan2(d.dv,d.du),height:h,ground:d.lo-band[0]}}samples++}
 }
 return{worstOut,worstIn,samples,worstInAt};
}
