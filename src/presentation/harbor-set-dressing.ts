import * as THREE from 'three';
import type {CourseRoute} from '../course/environment';
import type {GraphicsQuality} from './graphics-settings';
import {dressHarborBarriers} from './harbor-barriers';

/**
 * Harbor district set dressing (graphics pass 5): the flat harbour routes read as a built, planted waterfront. Everything
 * here is presentation only and sits outside the drivable area (behind the barriers or rails); colliders, routes and
 * physics are untouched.
 */
export type SetDressingOptions={place:'harbor'|'express';route:CourseRoute;root:THREE.Object3D;night:boolean};
export async function loadSetDressing(_renderer:THREE.WebGLRenderer,options:SetDressingOptions){
 const barriers=options.place==='harbor'?dressHarborBarriers(options.root,options.route):undefined;
 let disposed=false;
 return{
  update(_camera:THREE.Vector3,_time:number,_quality:GraphicsQuality,_reduced:boolean){},
  inspect:()=>({version:'set-dressing-v1',place:options.place,barriers:barriers?{replaced:barriers.replaced,keptKerbTriangles:barriers.keptKerbTriangles,addedTriangles:barriers.addedTriangles,retiredSeamDraws:barriers.retiredSeamDraws}:null}),
  dispose(){if(disposed)return;disposed=true;barriers?.stencil?.dispose();barriers?.material?.dispose()},
 };
}
