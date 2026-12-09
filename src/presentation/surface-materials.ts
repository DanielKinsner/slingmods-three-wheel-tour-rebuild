import * as THREE from 'three';
import {loadKTX2} from './ktx2';
import {SURFACE_SETS,type SurfaceKind} from './surface-assets';

type Rule={kind:SurfaceKind;detailOnly:boolean;tint:boolean};
/** Races only (graphics pass 3): large grass patches, and on flat routes a grime line at the foot of walls and barriers. */
export type RaceSurface={groundY?:number};
/** Race turf (graphics pass 4): chroma kept from the scan (1 = untouched), a lift for its dark albedo, and the width of one
 *  mowing stripe. */
export const TURF_SATURATION=.68,TURF_GAIN=1.15,TURF_STRIPE_METRES=1.4;
const SURFACE_NOISE=`float surfaceHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float surfaceNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(surfaceHash(i),surfaceHash(i+vec2(1.,0.)),f.x),mix(surfaceHash(i+vec2(0.,1.)),surfaceHash(i+vec2(1.,1.)),f.x),f.y);}
`;
const kinds:Record<string,SurfaceKind>={
 Quality_Painted_White:'concrete',Quality_Slingmods_Red:'concrete',Quality_Aluminum:'metal',Quality_Powdercoat:'metal',Waterfront_Marine_Paint:'metal',Harbor_Road_Paint:'concrete',
 Quality_Mineral_Stucco:'concrete',Quality_Cast_Concrete:'concrete',Quality_Quay_Concrete:'concrete',Harbor_Concrete:'concrete',Quality_Showroom_Epoxy:'concrete',Quality_Dock_Timber:'wood',Quality_Maintained_Turf:'grass',Quality_Planted_Ground:'grass',
 Ridge_warm_timber:'wood',Ridge_anthracite_metal:'metal',Ridge_layered_stone:'stone',
 rollup_galvanized_gray:'metal',studio_handle_brushed:'metal',studio_cabinet_door:'metal',studio_graphite_cabinet:'metal',studio_grid_black:'metal',studio_slingmods_red:'concrete',studio_charcoal_tile:'concrete',studio_warm_white:'concrete',studio_warm_wood:'wood',utility_safety_yellow:'concrete',utility_rubber:'concrete',
 Refined_vented_charcoal:'concrete',Refined_vented_gray:'concrete',Refined_vented_red:'concrete',
};
/** Explicit scenery/room materials only: never vehicle paint, logos, glass, emissives, water or foliage shaders. */
export function surfaceRule(material:THREE.Material,meshName:string):Rule|undefined{
 if(!(material instanceof THREE.MeshStandardMaterial)||material.transparent||material.alphaTest>0||material.emissiveIntensity>0&&material.emissive.getHex()!==0||material.onBeforeCompile!==THREE.Material.prototype.onBeforeCompile)return;
 let kind=kinds[material.name];
 if(!kind){if(/^Express_(runoff|curb|edge|center_dashes)$/.test(meshName)||/^Ridge_(edge_|center_dashes)/.test(meshName))kind='concrete';else if(/^(Express_rails_exact_collision_boxes|Ridge_rails_EXACT_collision_boxes|Ridge_rail_terminals|Ridge_signpost)$/.test(meshName))kind='metal';else if(meshName==='Express_land'||/^Ridge_(gravel_|physical_terrain_|scenic_land)/.test(meshName))kind='grass'}
 if(!kind)return;
 return{kind,detailOnly:!!(material.map&&material.normalMap&&material.roughnessMap),tint:kind==='metal'||kind==='concrete'};
}

/** World-metre projection survives merged modules and nonuniform instance scales without editing any geometry. */
export function prepareSurfaceMaterial(source:THREE.MeshStandardMaterial,rule:Rule,maps?:THREE.Texture[],race?:RaceSurface){
 const material=source.clone(),tile=SURFACE_SETS[rule.kind].tile;
 if(!rule.detailOnly){
  if(!maps)throw Error('Matched surface maps required');
  material.map=maps[0];material.normalMap=maps[1];material.roughnessMap=maps[2];material.metalnessMap=null;material.aoMap=null;
  material.normalScale.set(rule.kind==='grass'?.55:rule.tint?.18:.5,rule.kind==='grass'?.55:rule.tint?-.18:-.5);
  // Preserve paint/metal identity, including the wet-look roughness already applied by the route.
  if(!rule.tint)material.color.set(0xffffff);
 }
 const detailStrength=rule.kind==='grass'?.12:rule.tint?.10:.18;
 material.userData.surfaceFinish={source:source.name||'route surface',kind:rule.kind,detailOnly:rule.detailOnly,tileMetres:rule.detailOnly?null:tile,detailRepeat:8,detailStrength};
 material.onBeforeCompile=shader=>{
  if(!rule.detailOnly){
   shader.vertexShader='#undef USE_TANGENT\n'+shader.vertexShader;shader.fragmentShader='#undef USE_TANGENT\n'+shader.fragmentShader;
   shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
    vec4 surfaceLocal=vec4(position,1.);vec3 surfaceNormal=normal;
    #ifdef USE_INSTANCING
    surfaceLocal=instanceMatrix*surfaceLocal;surfaceNormal=mat3(instanceMatrix)*surfaceNormal;
    #endif
    // Excluding object translation keeps the garage shutter texture attached as it opens.
    vec3 surfaceP=mat3(modelMatrix)*surfaceLocal.xyz;vec3 surfaceAxis=abs(normalize(mat3(modelMatrix)*surfaceNormal));
    vec2 surfaceUV=(surfaceAxis.y>=surfaceAxis.x&&surfaceAxis.y>=surfaceAxis.z?surfaceP.xz:surfaceAxis.x>=surfaceAxis.z?surfaceP.zy:surfaceP.xy)/${tile.toFixed(3)};
    vMapUv=surfaceUV;vNormalMapUv=surfaceUV;vRoughnessMapUv=surfaceUV;`);
   if(rule.tint)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`vec3 surfaceGrain=texture2D(map,vMapUv).rgb;float surfaceVariation=clamp(dot(surfaceGrain,vec3(.2126,.7152,.0722))*2.,0.,1.);diffuseColor.rgb*=mix(.82,1.12,surfaceVariation);`);
  }
  // Expand this chunk explicitly: onBeforeCompile runs before Three resolves shader includes.
  const normalChunk=THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',`vec3 surfaceDetail=texture2D(normalMap,vNormalMapUv*8.).xyz*2.-1.;
   mapN.xy+=surfaceDetail.xy*${detailStrength.toFixed(3)}*(1.-smoothstep(6.,28.,length(vViewPosition)));
   mapN=normalize(mapN);mapN.xy *= normalScale;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',normalChunk);
  if(race){
   shader.vertexShader=`varying vec3 vSurfaceWorld;
`+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    #ifdef USE_INSTANCING
    vSurfaceWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    #else
    vSurfaceWorld=(modelMatrix*vec4(transformed,1.)).xyz;
    #endif`);
   shader.fragmentShader=`varying vec3 vSurfaceWorld;
`+SURFACE_NOISE+shader.fragmentShader;
   // Turf: greener and drier patches at ~55 m and ~13 m, so a field no longer reads as one flat carpet to the horizon.
   // Grass is rough and self-shadowing: at the driver's grazing angle the stock sky sheen washed the whole field to one tone.
   // Graphics pass 4: the turf scan is neon (its blue channel is near zero), so it is pulled toward a believable lawn; the
   // patches are domain-warped and gentler, and 1.4 m mowing stripes (lighter or darker with the viewing side) give the
   // eye lines that converge with the road instead of flat bands.
   if(rule.kind==='grass')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    float surfaceL=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(vec3(surfaceL),diffuseColor.rgb,${TURF_SATURATION.toFixed(2)})*(${TURF_GAIN.toFixed(2)}*vec3(1.,1.,1.15));
    vec2 surfaceP=vSurfaceWorld.xz+vec2(surfaceNoise(vSurfaceWorld.xz/9.),surfaceNoise(vSurfaceWorld.zx/9.+3.1))*6.;
    float surfaceMacro=surfaceNoise(surfaceP/55.)*.6+surfaceNoise(surfaceP/13.+7.3)*.4;
    diffuseColor.rgb*=mix(vec3(.74,.82,.68),vec3(1.2,1.1,.8),smoothstep(.36,.64,surfaceMacro));
    float surfaceStripe=smoothstep(-.4,.4,sin(vSurfaceWorld.x*${(Math.PI/TURF_STRIPE_METRES).toFixed(4)}))-.5;
    diffuseColor.rgb*=1.+surfaceStripe*.16*normalize(cameraPosition-vSurfaceWorld).z;`).replace('#include <aomap_fragment>',`#include <aomap_fragment>
    reflectedLight.indirectSpecular*=.35;reflectedLight.directSpecular*=.5;`);
   // Walls, barriers and posts: splash grime at the foot (vertical faces only, never pavement), grounding them on the quay.
   else if(race.groundY!==undefined)shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`{vec3 surfaceUp=(vec4(normal,0.)*viewMatrix).xyz;float surfaceWall=1.-smoothstep(.55,.8,abs(surfaceUp.y));
    diffuseColor.rgb*=mix(1.,mix(.7,1.,smoothstep(.02,.45,vSurfaceWorld.y-${race.groundY.toFixed(3)})),surfaceWall);}
    #include <emissivemap_fragment>`);
  }
 };
 material.customProgramCacheKey=()=>`surface-finish-v1-${rule.kind}-${rule.detailOnly}-${rule.tint}`+(race?`-race${race.groundY!==undefined&&rule.kind!=='grass'?'-grime':''}`:'');
 return material;
}

/** Optional, transactional scenery pass. Failed/timed-out sets leave their original materials intact. */
export async function loadSurfaceMaterials(renderer:THREE.WebGLRenderer,root:THREE.Object3D,enabled=true,race?:RaceSurface){
 const slots:{mesh:THREE.Mesh;original:THREE.Material|THREE.Material[];next:THREE.Material|THREE.Material[]}[]=[],materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),cache=new Map<string,THREE.MeshStandardMaterial>();
 const wanted=new Set<SurfaceKind>(),targets:{mesh:THREE.Mesh;rules:(Rule|undefined)[]}[]=[];
 if(enabled)root.traverse(o=>{if(!(o instanceof THREE.Mesh))return;const rules=(Array.isArray(o.material)?o.material:[o.material]).map(m=>surfaceRule(m,o.name));if(rules.some(Boolean)){targets.push({mesh:o,rules});rules.forEach(r=>{if(r&&!r.detailOnly)wanted.add(r.kind)})}});
 const maps=new Map<SurfaceKind,THREE.Texture[]>(),failed:string[]=[];
 await Promise.all([...wanted].map(async kind=>{
  const owned:THREE.Texture[]=[];let abandoned=false,timer:ReturnType<typeof setTimeout>;
  const jobs=SURFACE_SETS[kind].urls.map(async(url,i)=>{const texture=url.endsWith('.ktx2')?await loadKTX2(renderer,url,{srgb:i===0}):await new THREE.TextureLoader().loadAsync(url);if(abandoned){texture.dispose();throw Error('Late optional surface discarded')}texture.name=url;if(!url.endsWith('.ktx2')){texture.colorSpace=i===0?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())}owned.push(texture);return texture});
  const result=await Promise.race([Promise.allSettled(jobs),new Promise<PromiseSettledResult<THREE.Texture>[]>(resolve=>{timer=setTimeout(()=>{abandoned=true;resolve([{status:'rejected',reason:'timeout'}])},30000)})]);clearTimeout(timer!);
  if(result.some(r=>r.status==='rejected')){owned.forEach(t=>t.dispose());failed.push(kind);return}
  const set=result.map(r=>(r as PromiseFulfilledResult<THREE.Texture>).value);maps.set(kind,set);set.forEach(t=>textures.add(t));
 }));
 for(const {mesh,rules}of targets){const original=mesh.material,list=Array.isArray(original)?original:[original],next=list.map((m,i)=>{const rule=rules[i];if(!rule||!rule.detailOnly&&!maps.has(rule.kind))return m;const key=m.uuid+':'+JSON.stringify(rule);let replacement=cache.get(key);if(!replacement){replacement=prepareSurfaceMaterial(m as THREE.MeshStandardMaterial,rule,maps.get(rule.kind),race);cache.set(key,replacement);materials.add(replacement)}return replacement});if(next.some((m,i)=>m!==list[i]))slots.push({mesh,original,next:Array.isArray(original)?next:next[0]})}
 for(const slot of slots)slot.mesh.material=slot.next;
 let disposed=false;
 return{inspect:()=>({version:'surface-finish-v1',enabled,changedMeshes:slots.filter(s=>s.next!==s.original).length,materials:[...materials].map(m=>m.userData.surfaceFinish),loadedSets:[...maps.keys()],failedSets:failed,addedDrawCalls:0}),dispose(){if(disposed)return;disposed=true;for(const s of slots)s.mesh.material=s.original;materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose())}};
}
