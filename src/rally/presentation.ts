import * as THREE from 'three';
import {RALLY_KIT,RALLY_TEXTURES,RALLY_MESAS} from './assets';
import {loadRallyVegetation,rallyFoliage} from './vegetation';
import {loadRallyDressing} from './dressing';
import {buildMesaGeometry} from './mesas';
import {SCENERY_NOISE} from '../ridge/forest';
import type {GroundCaster} from '../presentation/ground-light';
import type {GraphicsQuality} from '../presentation/graphics-settings';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {loadKTX2} from '../presentation/ktx2';
import {disposeGraph} from '../presentation/scene-lifetime';
import {projectRoad,type CourseBox} from '../course/environment';
import {RALLY_ROUTE,RALLY_SURFACES,rallyPoint,rallyRibbon,RALLY_SECTORS} from './route';
import {rallyScenicHeight,rallyBasinGeometry,rallyBasinSampler,rallyPlacements,shapeRallyRocks,kitMatrix,rallyKitObstacles,type RallyPlacement} from './layout';

/** Offset (m) of the graded berm's crest inside each 9 m road edge (graphics pass 4). */
export const RALLY_BERM=8.1;
/**
 * Redstone sandstone (graphics pass 4), shader only: warped horizontal beds of deep red and pale cream with thin bedding
 * lines, dark desert-varnish streaks down steep faces, pale dust on ledges and tops, a damp darker foot, warmer sun and
 * cooler sky fill so the sunlit and shaded sides separate by colour; far mesas get a lower fill so their form survives the haze.
 */
/** `baked`: geometry already in world space (the far mesas, src/rally/mesas.ts), which carries its kit height and height above ground in `rkLocal`. */
export function sandstone(material:THREE.MeshStandardMaterial,key:string,baked=false){
  material.onBeforeCompile=s=>{
    s.vertexShader=(baked?'attribute vec2 rkLocal;\n':'')+'varying vec3 rkWorld;varying vec3 rkNormal;varying float rkHeight;varying float rkRel;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    rkRel=${baked?'rkLocal.x':'transformed.y/6.13'};
    #ifdef USE_INSTANCING
    rkWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;rkNormal=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal);rkHeight=rkWorld.y-(modelMatrix*instanceMatrix[3]).y;
    #else
    rkWorld=(modelMatrix*vec4(transformed,1.)).xyz;rkNormal=normalize(mat3(modelMatrix)*objectNormal);rkHeight=${baked?'rkLocal.y':'transformed.y'};
    #endif`);
    s.fragmentShader='varying vec3 rkWorld;varying vec3 rkNormal;varying float rkHeight;varying float rkRel;\n'+SCENERY_NOISE+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec3 rkN=normalize(rkNormal);float rkSteep=1.-abs(rkN.y);
    float rkBed=rkWorld.y*.62+rgNoise(rkWorld.xz*.05)*2.2+rgNoise(rkWorld.xz*.31)*.35,rkBand=.5+.5*sin(rkBed*2.4+rgHash(vec2(floor(rkBed),3.))*2.);
    // Once 1.6 m beds shrink below a pixel (far mesas) they would average to a flat tan; ~12 m beds take over there.
    float rkFine=fwidth(rkBed),rkCoarse=smoothstep(.15,.5,rkFine),rkBig=rkWorld.y*.085+rgNoise(rkWorld.xz*.01)*1.2;rkBand=mix(rkBand,.5+.5*sin(rkBig*2.4+rgHash(vec2(floor(rkBig),5.))*2.),rkCoarse);
    float rkLine=(1.-smoothstep(0.,.07+rkFine,fract(rkBed)))*(1.-rkCoarse);
    diffuseColor.rgb*=mix(vec3(1.),mix(mix(vec3(.78,.6,.55),vec3(.7,.55,.5),rkCoarse),mix(vec3(1.2,1.06,.88),vec3(1.26,1.1,.9),rkCoarse),smoothstep(.3,.7,rkBand))*(1.-.3*rkLine),rkSteep);
    // Top light over the whole butte or mesa (kit height 6.13 m): darker lower walls, a pale caprock band at the rim.
    diffuseColor.rgb*=mix(.74,1.,smoothstep(0.,.55,rkRel))*mix(vec3(1.),vec3(1.22,1.12,.96),smoothstep(.8,.93,rkRel)*rkSteep);
    vec2 rkAcross=vec2(-rkN.z,rkN.x);float rkStreak=smoothstep(.58,.82,rgNoise(vec2(dot(rkWorld.xz,rkAcross/max(length(rkAcross),1e-3))*1.4,rkWorld.y*.07)))*smoothstep(.3,.8,rkSteep);
    diffuseColor.rgb*=(1.-.38*rkStreak)*mix(vec3(1.),vec3(1.25,1.15,1.),smoothstep(.55,.9,rkN.y)*.6)*(1.-.25*(1.-smoothstep(0.,1.4,rkHeight)))
      // Pass 7: the buttes have real cap-rock ledges now; their undersides sit in shadow and the softer beds under them weather darker.
      *mix(1.,.6,smoothstep(.12,.6,-rkN.y));${baked?`
    // Far mesas (pass 7): beds keyed to the authored form, a pale cap-rock band and a rubble apron, strong enough to
    // read through the 60 to 70 per cent of canyon haze at their distance.
    float rkK=rkRel*6.13,rkLayer=smoothstep(.3,.7,.5+.5*sin((rkK*1.35+rgNoise(rkWorld.xz*.003)*.8)*6.2832));
    vec3 rkTone=mix(vec3(.62,.5,.46),vec3(1.35,1.2,1.),rkLayer);
    rkTone=mix(rkTone,vec3(1.45,1.3,1.08),smoothstep(5.15,5.3,rkK)*step(rkK,5.86));
    rkTone=mix(rkTone,vec3(.85,.72,.62),1.-smoothstep(1.2,1.5,rkK));
    diffuseColor.rgb*=mix(vec3(1.),rkTone,rkSteep);`:''}`).replace('#include <aomap_fragment>',`#include <aomap_fragment>
    float rkFar=smoothstep(250.,650.,length(vViewPosition));reflectedLight.indirectDiffuse*=vec3(.95,1.,1.12)*(1.-.4*rkFar);reflectedLight.directDiffuse*=vec3(1.06,1.,.92);`);
  };
  material.customProgramCacheKey=()=>'rally-sandstone-v1-'+key;
}
type Placement=RallyPlacement;
const KIT=RALLY_KIT;
function ribbon(data:ReturnType<typeof rallyRibbon>){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data.vertices,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));g.setIndex(data.indices);g.computeVertexNormals();return g;}
function labelTexture(text:string,small:string,color='#e69b45'){
  const c=document.createElement('canvas');c.width=1024;c.height=256;const g=c.getContext('2d')!;
  g.fillStyle='#17221d';g.fillRect(0,0,1024,256);g.fillStyle=color;g.fillRect(0,0,16,256);g.fillRect(1008,0,16,256);
  g.textAlign='center';g.fillStyle='#f6edda';g.font='900 82px sans-serif';g.fillText(text,512,122);g.fillStyle=color;g.font='600 30px sans-serif';g.fillText(small,512,196);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
/** Shared near/far instancing for the original Blender kit; density adds instances rather than a draw per prop. */
export async function loadRallyPresentation(scene:THREE.Scene,renderer:THREE.WebGLRenderer){
  const root=new THREE.Group();root.name='Redstone_Rally';scene.add(root);
  // Canyon haze. The race re-applies it after the shared lighting rig, which would otherwise install Harbor's fog.
  // Warm dust keeps the distant mesas sandstone-red instead of washing them to pale grey.
  const fog=new THREE.FogExp2('#a88a70',.00135);scene.fog=fog;const sun=new THREE.Vector3().fromArray(scene.userData.outdoorSunDirection??[-22,42,-28]).normalize();
  const textures:THREE.Texture[]=[],loader=new GLTFLoader();
  const ground='/assets/p11/ground-cover/';
  const [dirt,normal,gravel,soil,soilNormal,rock]=await Promise.all(RALLY_TEXTURES.map(async(n)=>{const t=await loadKTX2(renderer,ground+n+'.ktx2',{srgb:n.endsWith('baseColor')});t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;textures.push(t);return t;}));
  const dirtMat=new THREE.MeshStandardMaterial({map:dirt,normalMap:normal,normalScale:new THREE.Vector2(.75,.75),roughness:1,vertexColors:true,color:'#e3c3a0'});
  // Worn racing line and narrow, irregular wheel ruts follow physical metres along the route UVs. Graphics pass 4: the ruts
  // are darker and packed smoother, and graded loose dirt forms a pale berm near each edge with a darker foot inside it.
  dirtMat.onBeforeCompile=s=>{s.fragmentShader=SCENERY_NOISE+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float offset=vMapUv.x*5.;float along=vMapUv.y*5.;
    float line=1.-smoothstep(2.,8.,abs(offset+sin(along*.019)*1.5));
    float ruts=exp(-pow((abs(offset+sin(along*.035)*.22)-1.55)*5.,2.));
    float bermN=rgNoise(vec2(along/7.,offset*.4))-.5,berm=exp(-pow((abs(offset)-${RALLY_BERM.toFixed(2)}-bermN*.7)/.5,2.)),bermFoot=exp(-pow((abs(offset)-${(RALLY_BERM-.75).toFixed(2)}-bermN*.7)/.3,2.));
    diffuseColor.rgb*=mix(.82,1.08,line)*(1.-ruts*.2)*(1.+berm*.16)*(1.-bermFoot*.1);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11)))*vec3(1.08,1.,.88),berm*.3);
  `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n\troughnessFactor*=1.-ruts*.15;');};
  dirtMat.customProgramCacheKey=()=> 'rally-dirt-ruts-v2';
  const shoulder=new THREE.MeshStandardMaterial({map:gravel,normalMap:normal,normalScale:new THREE.Vector2(.5,.5),roughness:1,color:'#fff0ce',vertexColors:true});
  // The loose-gravel verge starts as the road's dirt and ends as the bank's earth, along irregular lines (pass 4).
  shoulder.onBeforeCompile=s=>{Object.assign(s.uniforms,{rallyDirt:{value:dirt},rallySoil:{value:soil},rallyDirtTint:{value:dirtMat.color},rallyEarthTint:{value:new THREE.Color('#9c9271')}});
    s.fragmentShader='uniform sampler2D rallyDirt;uniform sampler2D rallySoil;uniform vec3 rallyDirtTint;uniform vec3 rallyEarthTint;\n'+SCENERY_NOISE+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float verge=abs(vMapUv.x*5.),vergeN=rgNoise(vMapUv*vec2(2.,1.1))-.5;
    diffuseColor.rgb=mix(texture2D(rallyDirt,vMapUv).rgb*rallyDirtTint,diffuseColor.rgb,smoothstep(9.,10.4,verge+vergeN*.8));
    diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(rallySoil,vMapUv).rgb*rallyEarthTint,smoothstep(12.6,14.,verge+vergeN*.8));`);};
  shoulder.customProgramCacheKey=()=> 'rally-verge-v1';
  const earth=new THREE.MeshStandardMaterial({map:soil,normalMap:soilNormal,roughness:1,color:'#9c9271',vertexColors:true});
  const addRibbon=(name:string,data:ReturnType<typeof rallyRibbon>,mat:THREE.Material)=>{const m=new THREE.Mesh(ribbon(data),mat);m.name=name;m.receiveShadow=true;root.add(m);};
  addRibbon('Rally_compacted_dirt',RALLY_SURFACES.road,dirtMat);
  RALLY_SURFACES.shoulders.forEach((d,i)=>addRibbon('Rally_loose_gravel_'+i,d,shoulder));
  RALLY_SURFACES.terrain.forEach((d,i)=>addRibbon('Rally_earth_bank_'+i,d,earth));
  // Continuous scenic terrain follows the nearest road height and stays beneath its exact support ribbons (src/rally/layout.ts).
  const scenicHeight=rallyScenicHeight,basinGeo=rallyBasinGeometry();
  const basin=new THREE.Mesh(basinGeo,new THREE.MeshStandardMaterial({map:soil,normalMap:soilNormal,color:'#b5ae89',roughness:1}));basin.name='Rally_basin';basin.receiveShadow=true;root.add(basin);
  // Every placement and the colliders built from them come from src/rally/layout.ts (pinned by tests/graphics-pass7.test.ts).
  const placements=rallyPlacements();
  // Graphics pass 3 gave every sandstone rock its own proportions and a lean; pass 7's buttes stand on their collision
  // box up to car height (scripts/build-rally-scenery.py), so only the height varies now. Deterministic, visual only.
  shapeRallyRocks(placements);
  const batches:{mesh:THREE.InstancedMesh;placements:Placement[];near:boolean}[]=[],sources:THREE.Group[]=[],shapes:Record<string,{leaf:THREE.Box3;solid:THREE.Box3}>={};
  // The far mesas (the stretched redstone placements) have their own forms, mesa_0..2 (graphics pass 7); built below.
  const mesaSource=(await loader.loadAsync(RALLY_MESAS)).scene;sources.push(mesaSource);mesaSource.updateMatrixWorld(true);
  const prepare=(o:THREE.Mesh,original:THREE.MeshStandardMaterial,leaf:boolean)=>{const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
    for(const a of Object.keys(g.attributes))if(!['position','normal','uv','color'].includes(a))g.deleteAttribute(a);
    const pos=g.getAttribute('position'),norm=g.getAttribute('normal'),authored=g.getAttribute('color'),colors:number[]=[],uv:number[]=[];
    // Authored vertex colour (the sandstone strata) is kept, tinted by the material; other kit pieces use their material colour.
    for(let i=0;i<pos.count;i++){colors.push(original.color.r*(authored?authored.getX(i):1),original.color.g*(authored?authored.getY(i):1),original.color.b*(authored?authored.getZ(i):1));uv.push((Math.abs(norm.getY(i))>.7?pos.getX(i):pos.getX(i)+pos.getZ(i))*.3,(Math.abs(norm.getY(i))>.7?pos.getZ(i):pos.getY(i))*.3);}
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));if(!leaf||!g.getAttribute('uv'))g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g.index?g.toNonIndexed():g;};
  await Promise.all(KIT.map(async key=>{
    const source=(await loader.loadAsync('/assets/rally/'+key+'.glb')).scene;sources.push(source);source.updateMatrixWorld(true);
    const shape={leaf:new THREE.Box3(),solid:new THREE.Box3()};shapes[key]=shape;source.traverse(o=>{if(o instanceof THREE.Mesh)shape[(o.material as THREE.Material).name.includes('needles')?'leaf':'solid'].union(new THREE.Box3().setFromObject(o))});
    const pieces=new Map<string,{material:THREE.MeshStandardMaterial;geometry:THREE.BufferGeometry[]}>();
    source.traverse(o=>{if(!(o instanceof THREE.Mesh))return;const original=o.material as THREE.MeshStandardMaterial,leaf=original.name.includes('needles'),kind=leaf?'leaf':'solid',g=prepare(o,original,leaf);
      let group=pieces.get(kind);if(!group){const material=leaf?original.clone():new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,map:key.startsWith('redstone')?rock:null});
        if(leaf){material.alphaTest=.22;material.alphaToCoverage=true;material.emissiveMap=material.map;material.emissive.set('#ffffff');material.emissiveIntensity=.3;material.transparent=false;material.depthWrite=true;material.side=THREE.DoubleSide;material.roughness=1;material.color.set('#e4edce');rallyFoliage(material,sun,key,1.5);}else if(key.startsWith('redstone'))sandstone(material,key);
        group={material,geometry:[]};pieces.set(kind,group);}
      group.geometry.push(g);
    });
    for(const {material,geometry:parts} of pieces.values()){const geometry=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());
      for(const near of [true,false]){const inst=new THREE.InstancedMesh(geometry,material,placements[key].length);inst.name='Rally_'+key;inst.frustumCulled=false;inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);inst.count=0;inst.castShadow=near;inst.receiveShadow=true;root.add(inst);batches.push({mesh:inst,placements:placements[key],near});}
    }
  }));
  const matrix=new THREE.Matrix4(),lastCamera=new THREE.Vector3(Infinity,Infinity,Infinity);let lastQuality='';
  const postMat=new THREE.MeshStandardMaterial({color:'#614831',roughness:1}),flagMat=new THREE.MeshStandardMaterial({color:'#dd722b',roughness:1,side:THREE.DoubleSide}),white=new THREE.MeshStandardMaterial({color:'#ece1c4',roughness:1});
  const markerGeos=[new THREE.CylinderGeometry(.065,.09,1.5,6),new THREE.PlaneGeometry(.48,.34)];
  for(let s=8;s<RALLY_ROUTE.length;s+=22){for(const side of [-1,1]){const p=rallyPoint(s,side*13.5),post=new THREE.Mesh(markerGeos[0],postMat);post.position.set(p.x,p.y+.75,p.z);root.add(post);const flag=new THREE.Mesh(markerGeos[1],side===1?flagMat:white);flag.position.set(p.x,p.y+1.28,p.z);flag.rotation.y=Math.atan2(p.dx,p.dz);root.add(flag);}}
  function board(s:number,offset:number,text:string,sub:string,width=5){const p=rallyPoint(s,offset),t=labelTexture(text,sub);textures.push(t);const g=new THREE.Group(),face=new THREE.Mesh(new THREE.PlaneGeometry(width,width/4),new THREE.MeshStandardMaterial({map:t,roughness:1,side:THREE.DoubleSide}));face.position.y=3;g.add(face);for(const side of [-1,1]){const post=new THREE.Mesh(new THREE.BoxGeometry(.14,3.7,.14),postMat);post.position.set(side*(width/2-.2),1.85,0);g.add(post);}g.position.set(p.x,p.y,p.z);g.rotation.y=Math.atan2(-p.dx,-p.dz);root.add(g);}
  for(const s of RALLY_SECTORS.slice(1))board(s.at*RALLY_ROUTE.length-35,-16,s.name.toUpperCase(),'BRAKE  /  ROTATE  /  RELEASE',5.5);
  // A clear physical start line; the gantry feet sit beyond the rally corridor.
  const banner=labelTexture('REDSTONE RALLY','RYKER EXCLUSIVE   /   DIRT STAGE');textures.push(banner);
  const gate=new THREE.Mesh(new THREE.BoxGeometry(31,2,.4),new THREE.MeshStandardMaterial({map:banner,roughness:.9}));gate.position.set(0,6,0);root.add(gate);
  for(const x of [-15.3,15.3]){const pole=new THREE.Mesh(new THREE.BoxGeometry(.5,6,.5),postMat);pole.position.set(x,3,0);pole.castShadow=true;root.add(pole);}
  for(let i=0;i<18;i++){const tile=new THREE.Mesh(new THREE.PlaneGeometry(1,1.1).rotateX(-Math.PI/2),i%2?white:postMat);tile.position.set(i-8.5,.018,0);root.add(tile);}
  // Signs/flags are static and merged by material, preserving a small scenery draw budget.
  const staticGroups=new Map<THREE.Material,THREE.Mesh[]>();root.updateMatrixWorld(true);root.traverse(o=>{if(o instanceof THREE.Mesh&&!(o instanceof THREE.InstancedMesh)&&o.geometry!==basinGeo&&o.material!==dirtMat&&o.material!==shoulder&&o.material!==earth){const list=staticGroups.get(o.material as THREE.Material)??[];list.push(o);staticGroups.set(o.material as THREE.Material,list);}});
  for(const [mat,meshes] of staticGroups){if(meshes.length<2)continue;const geos=meshes.map(m=>{const g=m.geometry.clone().applyMatrix4(m.matrixWorld);return g.index?g.toNonIndexed():g;});const merged=mergeGeometries(geos);geos.forEach(g=>g.dispose());if(!merged)continue;meshes.forEach(m=>m.removeFromParent());const mesh=new THREE.Mesh(merged,mat);mesh.receiveShadow=true;root.add(mesh);}
  const courseHeight=RALLY_ROUTE.heightAt!;RALLY_ROUTE.heightAt=(x,z)=>projectRoad(RALLY_ROUTE,x,z).distance<=32?courseHeight(x,z):scenicHeight(x,z);
  const vegetation=await loadRallyVegetation(renderer,scenicHeight,sun);root.add(vegetation.root);
  const obstacles:CourseBox[]=rallyKitObstacles(placements);
  obstacles.push(...vegetation.obstacles);
  // The surfaces as drawn (and driven): the route's ribbons out to 32 m, the triangulated basin beyond.
  const basinHeight=rallyBasinSampler(basinGeo),visualGround=(x:number,z:number)=>projectRoad(RALLY_ROUTE,x,z).distance<=32?courseHeight(x,z):basinHeight(x,z);
  // Graphics pass 7: talus, scree and berm pebbles, sparse canyon-floor cover (src/rally/dressing.ts). Reads the colliders only.
  const dressing=await loadRallyDressing(renderer,{buttes:[...placements['redstone-0'],...placements['redstone-1'],...placements['redstone-2']],obstacles,ground:visualGround,rock});root.add(dressing.group);
  // Graphics pass 7: the 27 far mesas, each baked onto its own ground (src/rally/mesas.ts), drawn as one mesh.
  const mesaParts=[0,1,2].map(v=>{const node=mesaSource.getObjectByName('mesa_'+v) as THREE.Mesh;return node.geometry.clone().applyMatrix4(node.matrixWorld)});
  const mesaMaterial=new THREE.MeshStandardMaterial({name:'Rally_far_mesas',vertexColors:true,roughness:1,map:rock});sandstone(mesaMaterial,'mesas',true);
  const mesaTint=((mesaSource.getObjectByName('mesa_0') as THREE.Mesh).material as THREE.MeshStandardMaterial).color;
  const mesas=new THREE.Mesh(buildMesaGeometry(mesaParts,[0,1,2].flatMap(v=>placements['redstone-'+v].filter(p=>p.stretch).map(placement=>({placement,variant:v}))),basinHeight,mesaTint),mesaMaterial);
  mesas.name='Rally_far_mesas';mesas.receiveShadow=true;mesas.frustumCulled=false;root.add(mesas);mesaParts.forEach(g=>g.dispose());
  // Ground light (src/presentation/ground-light.ts): what casts baked shade on the stage; the backdrop mesas are too far to matter.
  const casters:GroundCaster[]=[],body=(b:THREE.Box3)=>({low:Math.max(0,b.min.y),high:b.max.y,radius:Math.max(b.max.x-b.min.x,b.max.z-b.min.z)*.4});
  const density:Record<string,number>={deadwood:.3,'quarry-gantry':.4,'log-stack':.8,'marshal-hut':.85};
  for(const [kind,list] of Object.entries(placements)){const s=shapes[kind];if(!s)continue;const tree=!s.leaf.isEmpty(),b=body(tree?s.leaf:s.solid),opacity=tree?.78:density[kind]??.85;
    for(const p of list){if(p.stretch)continue;const r=b.radius*p.scale;casters.push({x:p.x,z:p.z,low:b.low*p.scale,high:b.high*p.scale,radius:r,opacity,contact:.6,contactRadius:tree?Math.max(1.2,r*.4):r*1.15})}}
  for(const p of vegetation.trees){const c=vegetation.crowns[p.species],r=c.radius*p.scale;casters.push({x:p.x,z:p.z,low:c.low*p.scale,high:c.high*p.scale,radius:r,opacity:.78,contact:.6,contactRadius:Math.max(1.2,r*.4)})}
  const groundMeshes=root.children.filter((o):o is THREE.Mesh=>o instanceof THREE.Mesh&&/^Rally_(compacted_dirt|loose_gravel|earth_bank|basin)/.test(o.name));groundMeshes.push(...dressing.meshes);
  const support={vertices:Array.from(basinGeo.getAttribute('position').array),indices:Array.from(basinGeo.index!.array)};
  return {root,support,obstacles,fog,ground:{meshes:groundMeshes,casters},update(camera:THREE.Vector3,quality='high'){
    vegetation.update(camera,quality);dressing.update(camera,quality as GraphicsQuality);
    if(lastCamera.distanceToSquared(camera)<9&&quality===lastQuality)return;lastCamera.copy(camera);lastQuality=quality;const distance=quality==='low'?260:quality==='medium'?370:quality==='ultra'?600:490;
    for(const b of batches){b.mesh.count=0;for(const p of b.placements){const d=Math.hypot(p.x-camera.x,p.z-camera.z),isNear=d<120;if(p.stretch||isNear!==b.near||d>distance)continue;
      b.mesh.setMatrixAt(b.mesh.count++,kitMatrix(p,matrix));}
      b.mesh.visible=b.mesh.count>0;b.mesh.castShadow=b.near&&quality!=='low';b.mesh.instanceMatrix.needsUpdate=true;
    }
  },inspect(){return {name:RALLY_ROUTE.name,vegetation:vegetation.inspect(),dressing:dressing.inspect(),physicalProps:obstacles.length,assets:KIT.length,instances:Object.values(placements).reduce((n,p)=>n+p.length,0),batches:batches.length,visibleBatches:batches.filter(b=>b.mesh.visible).length,surface:'canyon dirt / normal maps / racing-line ruts',length:RALLY_ROUTE.length};},dispose(){vegetation.dispose();dressing.dispose();root.removeFromParent();batches.forEach(b=>b.mesh.dispose());disposeGraph(root);sources.forEach(disposeGraph);textures.forEach(t=>t.dispose());}};
}
