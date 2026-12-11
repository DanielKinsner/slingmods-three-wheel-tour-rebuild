import * as THREE from 'three';
import type {RallyPlacement} from './layout';

/**
 * The far mesas (graphics pass 7): the 27 stretched redstone placements, 700 to 800 m out on the basin rim. Their
 * colliders are boxes (3.5 x 5.6 x 2.3 kit units, scaled 7 to 18 and stretched up to 4.3 times), and the basin is
 * drivable everywhere, so a car can in principle reach one. Their ground climbs up to 22 m across a footprint, which a
 * single instanced mesh cannot follow: so each mesa is baked once at load, its authored foot (the lowest MESA_FOOT kit
 * units, which stand on the box outline, scripts/build-rally-scenery.py) carried onto the ground under it and the shift
 * fading out up to MESA_LEVEL, where the bench and everything above stay level. Above the foot the talus apron, cliffs,
 * bench and cap-rock rim are free to recede inside the box, out of a car's reach. All 27 draw as one mesh.
 */
export const MESA_FOOT=.3;
export const MESA_LEVEL=3.55;
/** World position of every vertex of one mesa's authored mesh (kit units, level ground) on its own ground. */
export function conformMesa(local:ArrayLike<number>,p:RallyPlacement,ground:(x:number,z:number)=>number,out=new Float32Array(local.length)){
 const k=p.scale,w=p.stretch??1,c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 for(let i=0;i<local.length;i+=3){const lx=local[i]*k*w,ly=local[i+1],lz=local[i+2]*k*w,x=p.x+lx*c+lz*s,z=p.z-lx*s+lz*c;
  const fade=Math.max(0,Math.min(1,(MESA_LEVEL-Math.max(ly,MESA_FOOT))/(MESA_LEVEL-MESA_FOOT)));
  out[i]=x;out[i+1]=p.y+ly*k+(ground(x,z)-p.y)*fade;out[i+2]=z}
 return out;
}
/**
 * One indexed mesh for every far mesa. `variants`: the authored mesa_0..2 geometries (indexed, kit units, with the
 * strata in vertex colour). Adds `rkLocal` (kit height / 6.13, metres above the ground) for the sandstone shader, which
 * cannot read either from an instance matrix here; uv as the instanced kit gets it (from the authored shape).
 */
export function buildMesaGeometry(variants:readonly THREE.BufferGeometry[],placements:readonly {placement:RallyPlacement;variant:number}[],ground:(x:number,z:number)=>number,tint:THREE.Color){
 let vertices=0,indices=0;for(const {variant} of placements){vertices+=variants[variant].getAttribute('position').count;indices+=variants[variant].index!.count}
 const position=new Float32Array(vertices*3),color=new Float32Array(vertices*3),uv=new Float32Array(vertices*2),rkLocal=new Float32Array(vertices*2),index=new Uint32Array(indices);
 let v0=0,i0=0;
 for(const {placement,variant} of placements){const g=variants[variant],pos=g.getAttribute('position'),norm=g.getAttribute('normal'),col=g.getAttribute('color'),idx=g.index!,n=pos.count;
  const local=new Float32Array(n*3);for(let i=0;i<n;i++){local[i*3]=pos.getX(i);local[i*3+1]=pos.getY(i);local[i*3+2]=pos.getZ(i)}
  const world=conformMesa(local,placement,ground);position.set(world,v0*3);
  for(let i=0;i<n;i++){const o=v0+i,flat=Math.abs(norm.getY(i))>.7;
   color[o*3]=tint.r*(col?col.getX(i):1);color[o*3+1]=tint.g*(col?col.getY(i):1);color[o*3+2]=tint.b*(col?col.getZ(i):1);
   uv[o*2]=(flat?local[i*3]:local[i*3]+local[i*3+2])*.3;uv[o*2+1]=(flat?local[i*3+2]:local[i*3+1])*.3;
   rkLocal[o*2]=local[i*3+1]/6.13;rkLocal[o*2+1]=world[i*3+1]-ground(world[i*3],world[i*3+2])}
  for(let i=0;i<idx.count;i++)index[i0+i]=idx.getX(i)+v0;
  v0+=n;i0+=idx.count}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(position,3));geometry.setAttribute('color',new THREE.BufferAttribute(color,3));
 geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setAttribute('rkLocal',new THREE.BufferAttribute(rkLocal,2));geometry.setIndex(new THREE.BufferAttribute(index,1));
 geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}
