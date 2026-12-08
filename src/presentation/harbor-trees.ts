import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {GraphicsQuality} from './graphics-settings';
import {loadKTX2} from './ktx2';
import {TREE_LINE_MESH_URLS} from './p11-assets';
import {FOLIAGE_TINT} from '../ridge/forest';
import type {Plant} from './harbor-ground-cover';

/**
 * Harbor and Express grove trees up close (graphics pass 5b). The pass-5 groves were the far-distance eucalyptus imposter
 * everywhere, so the nearest trees (70-150 m from the road, 100+ px tall) read as pale, blocky cut-outs. Now, the way the
 * Ridge forest switches LODs, the trees nearest the camera are the real P11 eucalyptus meshes (LOD1 about 3,000
 * triangles; LOD2 about 600) and only the far ones are the imposter. Bark and leaves share one draw per LOD (the bark is
 * shaded procedurally, so no bark texture is loaded); the leaf atlas is the half-size variant (top mip dropped, 2048 px).
 * Mesh LODs are culled to the view frustum on the CPU, so a turn does not pay for trees behind the camera. No shadows.
 * Low draws no trees at all; Medium has no LOD1. If the meshes fail to load, every tree stays an imposter.
 */
/** Per preset: LOD1 mesh within `near` m of the camera, LOD2 within `mid`, the imposter beyond (out to GROVE_PRESET).
 *  LOD2 is Medium's only mesh. The imposter only starts where a tree is under ~75 px tall (High): nearer, its flat-lit,
 *  lobed crown read as a cut-out against a low sun even at the right colour. */
export const TREE_LOD:Record<GraphicsQuality,{near:number;mid:number}>={low:{near:0,mid:0},medium:{near:0,mid:150},high:{near:170,mid:260},ultra:{near:220,mid:320}};
/** Leaf colour shared by meshes and imposters, matched to the Harbor palms by day (graphics pass 5b captures). */
export const TREE_LEAF_TINT=[.53,.75,.6] as const;
/** Bounding sphere of a unit-scale eucalyptus (crown centre and radius, m), padded for one frame of camera lag. */
const CROWN={y:9.6,radius:11.5};

/** The LOD's bark and leaf primitives merged into one geometry; `treePart` is 0 on bark, 1 on leaves. */
export function mergeTreeLOD(scene:THREE.Object3D){
 const parts:THREE.BufferGeometry[]=[];scene.updateMatrixWorld(true);
 scene.traverse(o=>{if(!(o instanceof THREE.Mesh))return;const leaf=/leaf/i.test((o.material as THREE.Material).name),g=o.geometry.clone().applyMatrix4(o.matrixWorld);
  for(const key of Object.keys(g.attributes))if(!['position','normal','uv','color'].includes(key))g.deleteAttribute(key);
  const color=g.getAttribute('color');if(color&&(color.itemSize!==3||color.normalized||!(color.array instanceof Float32Array))){const c=new Float32Array(color.count*3);for(let i=0;i<color.count;i++){c[i*3]=color.getX(i);c[i*3+1]=color.getY(i);c[i*3+2]=color.getZ(i)}g.setAttribute('color',new THREE.BufferAttribute(c,3))}
  g.setAttribute('treePart',new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(leaf?1:0),1));parts.push(g)});
 const merged=parts.length?mergeGeometries(parts,false):null;parts.forEach(g=>g.dispose());
 if(!merged)throw Error('Eucalyptus LOD could not be merged');return merged;
}

/** One material for both mesh LODs: leaf atlas with alpha to coverage, procedural pale bark, per-tree tint, gentle sway.
 *  Both faces of a leaf card keep its authored (mostly upward) normal: from road height the driver sees the undersides,
 *  which three's two-sided flip turned to face the ground, so near crowns went near-black beside lit imposters. */
export function treeMeshMaterial(leaves:THREE.Texture){
 const time={value:0},wind={value:1};
 const m=new THREE.MeshStandardMaterial({name:'Harbor_grove_tree',map:leaves,alphaTest:.5,side:THREE.DoubleSide,roughness:.86,metalness:0});m.alphaToCoverage=true;
 m.onBeforeCompile=shader=>{Object.assign(shader.uniforms,{treeTime:time,treeWind:wind});
  shader.vertexShader=`attribute float treePart;attribute vec3 color;uniform float treeTime;uniform float treeWind;varying float vTreePart;varying vec3 vTreeTint;varying float vTreeBark;varying float vTreeY;
${FOLIAGE_TINT}`+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vec3 treeOrigin=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float treePhase=treeOrigin.x*.11+treeOrigin.z*.07;
   transformed.x+=treeWind*(color.r*color.r*.35*sin(treeTime*.9+treePhase+position.y*.13)+color.g*.12*sin(treeTime*2.1+treePhase));
   transformed.z+=treeWind*color.g*.12*cos(treeTime*1.6+treePhase);
   vTreePart=treePart;vTreeY=position.y;vTreeBark=fract(sin(dot(floor(position.xz*1.7)+floor(position.y*.6)*vec2(3.1,1.7),vec2(12.9898,78.233)))*43758.5453);
   vTreeTint=foliageTint(treeOrigin.xz)*vec3(${TREE_LEAF_TINT.join(',')});`);
  shader.fragmentShader='varying float vTreePart;varying vec3 vTreeTint;varying float vTreeBark;varying float vTreeY;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#ifdef USE_MAP
   if(vTreePart>.5){vec4 sampledDiffuseColor=texture2D(map,vMapUv);diffuseColor*=sampledDiffuseColor;diffuseColor.rgb*=vTreeTint;}
   else{diffuseColor.rgb*=mix(vec3(.47,.44,.38),vec3(.34,.25,.16),step(.66,vTreeBark))*mix(.62,1.,smoothstep(0.,2.5,vTreeY));}
   #endif`).replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n\tnormal=normalize(vNormal);');
 };
 m.customProgramCacheKey=()=>'harbor-grove-tree-v2';
 return{material:m,time,wind};
}

/**
 * Every grove tree, each frame drawn as LOD1, LOD2 or the imposter by its distance from the camera (TREE_LOD), and the
 * meshes only when their crown sphere is in the view frustum. Trees past the preset's share (by rank) or range are not
 * drawn. The instance buffers are rebuilt only when the camera moves 1.5 m or turns ~2 degrees.
 */
export class TreeField {
 readonly meshes:THREE.InstancedMesh[];private lodMeshes:(THREE.InstancedMesh|null)[];readonly counts=[0,0,0];
 private matrices:Float32Array;private sphere=new THREE.Sphere();private frustum=new THREE.Frustum();private screen=new THREE.Matrix4();private dir=new THREE.Vector3();private lastKey='';
 constructor(readonly trees:Plant[],lods:(THREE.BufferGeometry|null)[],meshMaterial:THREE.Material|null,imposter:THREE.BufferGeometry,imposterMaterial:THREE.Material,private presets:Record<GraphicsQuality,{share:number;range:number}>,name:string){
  const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),pos=new THREE.Vector3(),scale=new THREE.Vector3();this.matrices=new Float32Array(trees.length*16);
  trees.forEach((p,i)=>{m.compose(pos.set(p.x,0,p.z),q.setFromAxisAngle(up,p.yaw),scale.set(p.width,p.height,p.width));m.toArray(this.matrices,i*16)});
  const make=(g:THREE.BufferGeometry,mat:THREE.Material,label:string):THREE.InstancedMesh=>{const mesh=new THREE.InstancedMesh(g,mat,Math.max(1,trees.length));mesh.name=name+'_'+label;mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);return mesh};
  this.lodMeshes=lods.map((g,i)=>g&&meshMaterial?make(g,meshMaterial,'lod'+(i+1)):null);
  this.meshes=[...this.lodMeshes.filter((m):m is THREE.InstancedMesh=>m!==null),make(imposter,imposterMaterial,'imposter')];
 }
 get imposter(){return this.meshes[this.meshes.length-1]}
 /** Returns [LOD1, LOD2, imposter] drawn counts. */
 update(camera:THREE.Vector3,quality:GraphicsQuality,view?:THREE.Camera){
  if(view){view.getWorldDirection(this.dir)}else this.dir.set(0,0,0);
  const key=quality+':'+Math.round(camera.x/1.5)+':'+Math.round(camera.z/1.5)+':'+Math.round(Math.atan2(this.dir.x,this.dir.z)/.035)+':'+Math.round(this.dir.y/.035);
  if(key===this.lastKey)return this.counts;this.lastKey=key;
  if(view){view.updateMatrixWorld();this.screen.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.screen)}
  const {share,range}=this.presets[quality],lod=TREE_LOD[quality],targets=[this.lodMeshes[0],this.lodMeshes[1],this.imposter];
  const n=[0,0,0];
  if(share>0)for(let i=0;i<this.trees.length;i++){const p=this.trees[i];if(p.rank>=share)continue;const d=Math.hypot(p.x-camera.x,p.z-camera.z);if(d>range)continue;
   let level=d<lod.near?0:d<lod.mid?1:2;if(level<2&&!targets[level])level=2;
   if(level<2&&view){this.sphere.center.set(p.x,CROWN.y*p.height,p.z);this.sphere.radius=CROWN.radius*Math.max(p.width,p.height);if(!this.frustum.intersectsSphere(this.sphere))continue}
   (targets[level]!.instanceMatrix.array as Float32Array).set(this.matrices.subarray(i*16,i*16+16),n[level]*16);n[level]++}
  targets.forEach((mesh,k)=>{if(!mesh)return;mesh.count=n[k];mesh.visible=n[k]>0;mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,n[k]*16);mesh.instanceMatrix.needsUpdate=true});
  this.counts[0]=n[0];this.counts[1]=n[1];this.counts[2]=n[2];return this.counts;
 }
 dispose(){for(const m of this.meshes){m.removeFromParent();m.dispose()}}
}

/** Loads the LOD meshes and the leaf atlas; on any failure the grove keeps the imposter only. */
export async function loadTreeMeshes(renderer:THREE.WebGLRenderer){
 try{
  const loader=new GLTFLoader(),[lod1,lod2]=await Promise.all(TREE_LINE_MESH_URLS.lods.map(u=>loader.loadAsync(u))),leaves=await loadKTX2(renderer,TREE_LINE_MESH_URLS.leaves,{srgb:true,repeat:false,anisotropy:4});
  const geometries=[mergeTreeLOD(lod1.scene),mergeTreeLOD(lod2.scene)];
  for(const gltf of[lod1,lod2])gltf.scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of[o.material].flat())(m as THREE.Material).dispose()}});
  return{geometries,leaves,...treeMeshMaterial(leaves)};
 }catch(error){console.warn('Grove tree meshes unavailable; imposters only',error);return null}
}
