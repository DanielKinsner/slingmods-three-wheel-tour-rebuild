import * as THREE from 'three';
import {projectRoad,sampleRoad,type CourseBox} from '../course/environment';
import {RIDGE_ROUTE} from './route';

/**
 * Smoky Ridge guardrails (graphics pass 6). The rails were drawn as their own grey collision boxes; now a W-beam with a
 * post and blockout at each joint, in the same instanced draw with the colliders' own matrices, and a bullnose end piece
 * at each of the eight run ends. Collision untouched: everything but the posts below the beam stays inside the boxes.
 */
// Guardrails. Every Ridge rail collider is the same 0.26 x 0.28 x 6.5 m box, 0.82 m above the ground at its centre, one
// every 6 m (they overlap 0.5 m on straights). The visual is authored in that box's unit space: the instance matrices
// stay the colliders' own, so one draw, the same 707 instances.
// ---------------------------------------------------------------------------------------------------------------------
export const RAIL_BOX={width:.26,height:.28,length:6.5,above:.816};
/** W-beam profile on the road face (local -x), metres: [height, depth]. Ridges at +-7.5 cm, valley at 0; with the 6 mm
 *  splice lap the road face stays 2 mm inside the 0.13 m half-width of the collision box. */
export const W_PROFILE:[number,number][]=[[-.135,-.078],[-.075,-.122],[-.03,-.096],[0,-.085],[.03,-.096],[.075,-.122],[.135,-.078]];
/**
 * One rail: a W-beam the full 6.5 m (its last 0.5 m set 6 mm toward the road, lapping over the next beam the way a
 * splice does, so the overlap never z-fights), a post at the joint end with its blockout behind the beam. Unit-box space.
 */
export function wBeamGeometry(){
 const {width:W,height:H,length:L}=RAIL_BOX,pos:number[]=[],uv:number[]=[],idx:number[]=[];
 const unit=(x:number,y:number,z:number)=>pos.push(x/W,y/H,z/L);
 const zs=[-L/2,L/2-.5,L/2-.47,L/2],joggle=(i:number)=>i>=2?-.006:0;let arc=0;const arcs=[0];for(let i=1;i<W_PROFILE.length;i++){arc+=Math.hypot(W_PROFILE[i][0]-W_PROFILE[i-1][0],W_PROFILE[i][1]-W_PROFILE[i-1][1]);arcs.push(arc)}
 for(let zi=0;zi<zs.length;zi++)for(let j=0;j<W_PROFILE.length;j++){const [y,x]=W_PROFILE[j];unit(x+joggle(zi),y,zs[zi]);uv.push(zs[zi]/3,arcs[j]/arc)}
 const row=W_PROFILE.length;for(let zi=0;zi<zs.length-1;zi++)for(let j=0;j<row-1;j++){const a=zi*row+j,b=a+1,c=a+row,d=c+1;idx.push(a,c,b,b,c,d)}
 const box=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,skipFront=false)=>{
  const quad=(p:number[][])=>{const k=pos.length/3;for(const q of p){unit(q[0],q[1],q[2]);uv.push(q[2]*.5,q[1]*.5)}idx.push(k,k+1,k+2,k,k+2,k+3)};
  if(!skipFront)quad([[x0,y0,z1],[x0,y0,z0],[x0,y1,z0],[x0,y1,z1]]);quad([[x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0]]);
  quad([[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]]);quad([[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0]]);quad([[x1,y0,z1],[x0,y0,z1],[x0,y1,z1],[x1,y1,z1]])};
 const ground=-RAIL_BOX.above,pz=-L/2+.25;
 box(-.02,.08,ground-.15,.12,pz-.075,pz+.075);box(-.085,-.02,-.1,.1,pz-.075,pz+.075,true);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);
 // Normals are computed in metres (unit-box space would tilt them), then carried to unit space with the inverse scale.
 const metres=g.clone();metres.scale(W,H,L);metres.computeVertexNormals();const n=metres.getAttribute('normal'),out=new Float32Array(n.count*3),v=new THREE.Vector3();
 for(let i=0;i<n.count;i++){v.fromBufferAttribute(n,i).multiply(new THREE.Vector3(W,H,L)).normalize();out.set([v.x,v.y,v.z],i*3)}g.setAttribute('normal',new THREE.BufferAttribute(out,3));metres.dispose();
 return g;
}
/** A rail's visual matrix: the collider's own, turned half round its vertical axis when its -x side faces away from the
 *  road (the box is symmetric, so it occupies exactly the same volume). */
export function railMatrix(box:CourseBox,out=new THREE.Matrix4()){
 const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(box.pitch??0,box.yaw??0,0,'YXZ')),c=new THREE.Vector3().fromArray(box.center as number[]),p=projectRoad(RIDGE_ROUTE,c.x,c.z),x=new THREE.Vector3(1,0,0).applyQuaternion(q);
 const flipped=x.x*(p.x-c.x)+x.z*(p.z-c.z)>0;if(flipped)q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI));
 return{matrix:out.compose(c,q,new THREE.Vector3().fromArray(box.size as number[])),flipped,quaternion:q,center:c};
}
/** End piece: the W-beam folding back behind itself in a half round (a bullnose), metres, from the beam's end at z = 0
 *  back into the box (z < 0, x up to +0.122): it stays inside the last collision box. A flared terminal would stand 0.6 m
 *  past the box, 4.4 m beside the road, with no collider. */
export function railTerminalGeometry(){
 const pos:number[]=[],uv:number[]=[],idx:number[]=[],steps=6,row=W_PROFILE.length;
 for(let i=0;i<=steps;i++){const t=i/steps,a=t*Math.PI;for(const [y,x] of W_PROFILE){const r=-x;pos.push(-r*Math.cos(a),y,-r*Math.sin(a));uv.push(t,y)}}
 for(let i=0;i<steps;i++)for(let j=0;j<row-1;j++){const a=i*row+j,b=a+1,c=a+row,d=c+1;idx.push(a,c,b,b,c,d)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
/** Run ends: for each side, the first and last rail of every run (a gap of more than 6.5 m between rail centres). */
export function railRunEnds(boxes:readonly CourseBox[]){
 const parsed=boxes.map((b,i)=>{const m=String(b.id).match(/-(\d+)-(-?1)$/);return{i,s:m?+m[1]:0,side:m?+m[2]:0}}),ends:{index:number;dir:-1|1}[]=[];
 for(const side of[-1,1]){const run=parsed.filter(p=>p.side===side).sort((a,b)=>a.s-b.s);run.forEach((p,k)=>{if(k===0||p.s-run[k-1].s>6.5)ends.push({index:p.i,dir:-1});if(k===run.length-1||run[k+1].s-p.s>6.5)ends.push({index:p.i,dir:1})})}
 return ends;
}
/** Terminal matrices: at the outer end of each run end's rail, its +z pointing out of the run, its -x still to the road. */
export function railTerminalMatrices(boxes:readonly CourseBox[]){
 const out:THREE.Matrix4[]=[],turn=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI);
 for(const end of railRunEnds(boxes)){const box=boxes[end.index],{quaternion,center}=railMatrix(box),z=new THREE.Vector3(0,0,1).applyQuaternion(quaternion),road=sampleRoad(RIDGE_ROUTE,projectRoad(RIDGE_ROUTE,center.x,center.z).progress);
  // The end pointing along increasing station is the run's far end; flip the terminal when its +z points the other way.
  const outward=(z.x*road.dx+z.z*road.dz)*end.dir>0,q=outward?quaternion.clone():quaternion.clone().multiply(turn),tip=center.clone().add(new THREE.Vector3(0,0,1).applyQuaternion(q).multiplyScalar(RAIL_BOX.length/2));
  out.push(new THREE.Matrix4().compose(tip,q,new THREE.Vector3(1,1,1)))}
 return out;
}

