import * as THREE from 'three';
import type {CourseRoute} from '../course/environment';
import type {GraphicsQuality} from './graphics-settings';
import {dressHarborBarriers} from './harbor-barriers';
import {rasterizeGround,planGroundCover,plantMaterial,crossedCards,PlantField,grassAtlas,GROUND_COVER_PRESET,type CoverSite} from './harbor-ground-cover';
import {shadeFacades} from './harbor-buildings';
import {planMassing,planGroves,hedgeBlock,groveCard,groveMaterial,loadGroveAtlas,MASSING_PRESET,GROVE_PRESET,HEDGE_OFFSET} from './harbor-massing';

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
const BUILDING=/^(terminal|warehouse|service|pavilion|paddock|waterfrontHall\d|shore[012]|lift|gantry)$/;
/** Building positions (one per placement), for keeping groves clear of them. */
function buildingSpots(root:THREE.Object3D){const out:{x:number;z:number}[]=[],m=new THREE.Matrix4(),p=new THREE.Vector3();
 root.traverse(o=>{if(!(o instanceof THREE.InstancedMesh))return;const module=typeof o.userData.module==='string'?o.userData.module:o.name.match(/^Express_([A-Za-z]+\d?)_/)?.[1];if(!module||!BUILDING.test(module)||o.userData.lodLevel>0)return;
  for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);p.setFromMatrixPosition(m);if(!out.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<1))out.push({x:p.x,z:p.z})}});
 return out}
/** Far land for groves: Harbor's east land and the west bank's strip (the basin between is water); Express west of the quay. */
const GROVE_AREA={harbor:[-380,-720,760,680],express:[-860,-1460,15,460]} as const;
const groveLand={harbor:(x:number,_z:number)=>x>-20||x>-385&&x<-100,express:(x:number,z:number)=>x<11&&expressLawnZone(x,z)};

export async function loadSetDressing(renderer:THREE.WebGLRenderer,options:SetDressingOptions){
 const {place,route,root}=options,started=performance.now();
 const barriers=place==='harbor'?dressHarborBarriers(root,route):undefined,facades=shadeFacades(root,options.night);
 // Ground cover: the lawn is read from the scene itself (turf vs paving, road, roofs and water), then planted.
 const grid=rasterizeGround(root,routeBounds(route,PLANT_BAND+6),.5,place==='express'?(mesh)=>mesh.name==='Express_land'?1:2:undefined);
 const site:CoverSite={lawn:place==='express'?(x,z)=>grid.lawn(x,z)&&expressLawnZone(x,z)&&!(x>11.8&&x<13.2):(x,z)=>grid.lawn(x,z),edge:(x,z)=>grid.edge(x,z,.6)||place==='express'&&!expressLawnZone(x+.6,z)||place==='express'&&!expressLawnZone(x-.6,z),feet:FEET[place],palms:palmBases(root)};
 const plants=planGroundCover(route,site,PLANT_BAND),atlas=grassAtlas(),shared=plantMaterial(atlas);
 const cover=new PlantField(plants,crossedCards(2),shared.material,GROUND_COVER_PRESET,place+'_ground_cover');root.add(cover.mesh);
 // Horizon and massing: hedge runs and shrub groups behind the barriers, eucalyptus groves on the far land.
 const massing=planMassing(route,site,HEDGE_OFFSET[place]),mid=plantMaterial(atlas);
 const hedges=new PlantField(massing.hedges,hedgeBlock(),mid.material,MASSING_PRESET,place+'_hedges',40),shrubs=new PlantField(massing.shrubs,crossedCards(3),mid.material,MASSING_PRESET,place+'_shrubs',40);
 const inGrid=(x:number,z:number)=>x>grid.x0&&z>grid.z0&&x<grid.x0+grid.cols*grid.cell&&z<grid.z0+grid.rows*grid.cell;
 const groves=planGroves(route,[...GROVE_AREA[place]],(x,z)=>inGrid(x,z)?site.lawn(x,z):groveLand[place](x,z),buildingSpots(root)),groveAtlas=await loadGroveAtlas(renderer),treeMaterial=groveMaterial(groveAtlas);
 const trees=new PlantField(groves,groveCard(),treeMaterial,GROVE_PRESET,place+'_tree_line',80);root.add(hedges.mesh,shrubs.mesh,trees.mesh);
 const planMs=Math.round(performance.now()-started);let drawn=0,disposed=false;
 return{
  update(camera:THREE.Vector3,time:number,quality:GraphicsQuality,reduced:boolean){
   shared.time.value=Number.isFinite(time)?time:0;shared.wind.value=reduced?0:1;shared.range.value=GROUND_COVER_PRESET[quality].range;
   mid.time.value=shared.time.value;mid.wind.value=reduced?0:.25;mid.range.value=MASSING_PRESET[quality].range;
   drawn=cover.update(camera,quality);hedges.update(camera,quality);shrubs.update(camera,quality);trees.update(camera,quality);
  },
  inspect:()=>({version:'set-dressing-v1',place,planMs,barriers:barriers?{replaced:barriers.replaced,keptKerbTriangles:barriers.keptKerbTriangles,addedTriangles:barriers.addedTriangles,retiredSeamDraws:barriers.retiredSeamDraws}:null,groundCover:{planned:plants.length,drawn,palmRings:site.palms.length},facades,massing:{hedges:massing.hedges.length,shrubs:massing.shrubs.length,trees:groves.length,drawn:[hedges.mesh.count,shrubs.mesh.count,trees.mesh.count]}}),
  dispose(){if(disposed)return;disposed=true;barriers?.stencil?.dispose();barriers?.material?.dispose();cover.dispose();hedges.dispose();shrubs.dispose();trees.dispose();shared.material.dispose();mid.material.dispose();treeMaterial.dispose();groveAtlas.dispose();atlas.dispose()},
 };
}
