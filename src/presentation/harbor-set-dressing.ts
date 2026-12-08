import * as THREE from 'three';
import type {CourseRoute} from '../course/environment';
import type {GraphicsQuality} from './graphics-settings';
import {dressHarborBarriers} from './harbor-barriers';
import {rasterizeGround,planGroundCover,plantMaterial,crossedCards,PlantField,grassAtlas,GROUND_COVER_PRESET,type CoverSite} from './harbor-ground-cover';

/**
 * Harbor district set dressing (graphics pass 5): the flat harbour routes read as a built, planted waterfront. Everything
 * here is presentation only and sits outside the drivable area (behind the barriers or rails); colliders, routes and
 * physics are untouched.
 */
export type SetDressingOptions={place:'harbor'|'express';route:CourseRoute;root:THREE.Object3D;night:boolean};
/** Barrier or rail feet, lawn side, as centre-line distance (m): Harbor barriers sit at 10 m, Express rails at 11.2 m. */
export const FEET:Record<SetDressingOptions['place'],[number,number]>={harbor:[10.26,11.3],express:[11.45,12.5]};
const PLANT_BAND=40;

/** GLSL mod for negative numbers, as the Express land shader uses it. */
const glslMod=(a:number,b:number)=>a-b*Math.floor(a/b);
/** Express lawn is one plane; its shader paints the quay apron (x > 12.5) and the warehouse yards as concrete. */
export function expressLawnZone(x:number,z:number){
 if(x>12.5)return false;
 const yard=Math.abs(x+42)<31&&Math.abs(glslMod(z+105,94)-47)<27&&z>=-745&&z<=-30;return!yard;
}
function routeBounds(route:CourseRoute,margin:number):[number,number,number,number]{let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;for(const [x,z] of route.centerline){x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z)}return[x0-margin,z0-margin,x1+margin,z1+margin]}
function palmBases(root:THREE.Object3D){const out:{x:number;z:number}[]=[],m=new THREE.Matrix4(),p=new THREE.Vector3();root.updateMatrixWorld(true);
 root.traverse(o=>{if(!(o instanceof THREE.InstancedMesh))return;const harbor=typeof o.userData.module==='string'&&o.userData.module.startsWith('palm')&&o.userData.lodLevel===0&&/Bark/.test((o.material as THREE.Material).name),express=/^Express_palm/.test(o.name)&&/Bark/.test((o.material as THREE.Material).name);if(!harbor&&!express)return;
  for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);p.setFromMatrixPosition(m);out.push({x:p.x,z:p.z})}});
 return out}

export async function loadSetDressing(renderer:THREE.WebGLRenderer,options:SetDressingOptions){
 const {place,route,root}=options,started=performance.now();
 const barriers=place==='harbor'?dressHarborBarriers(root,route):undefined;
 // Ground cover: the lawn is read from the scene itself (turf vs paving, road, roofs and water), then planted.
 const grid=rasterizeGround(root,routeBounds(route,PLANT_BAND+6),.5,place==='express'?(mesh)=>mesh.name==='Express_land'?1:2:undefined);
 const site:CoverSite={lawn:place==='express'?(x,z)=>grid.lawn(x,z)&&expressLawnZone(x,z)&&!(x>11.8&&x<13.2):(x,z)=>grid.lawn(x,z),edge:(x,z)=>grid.edge(x,z,.6)||place==='express'&&!expressLawnZone(x+.6,z)||place==='express'&&!expressLawnZone(x-.6,z),feet:FEET[place],palms:palmBases(root)};
 const plants=planGroundCover(route,site,PLANT_BAND),atlas=grassAtlas(),shared=plantMaterial(atlas);
 const cover=new PlantField(plants,crossedCards(2),shared.material,GROUND_COVER_PRESET,place+'_ground_cover');root.add(cover.mesh);
 const planMs=Math.round(performance.now()-started);let drawn=0,disposed=false;
 return{
  update(camera:THREE.Vector3,time:number,quality:GraphicsQuality,reduced:boolean){
   shared.time.value=Number.isFinite(time)?time:0;shared.wind.value=reduced?0:1;shared.range.value=GROUND_COVER_PRESET[quality].range;
   drawn=cover.update(camera,quality);
  },
  inspect:()=>({version:'set-dressing-v1',place,planMs,barriers:barriers?{replaced:barriers.replaced,keptKerbTriangles:barriers.keptKerbTriangles,addedTriangles:barriers.addedTriangles,retiredSeamDraws:barriers.retiredSeamDraws}:null,groundCover:{planned:plants.length,drawn,palmRings:site.palms.length}}),
  dispose(){if(disposed)return;disposed=true;barriers?.stencil?.dispose();barriers?.material?.dispose();cover.dispose();shared.material.dispose();atlas.dispose()},
 };
}
