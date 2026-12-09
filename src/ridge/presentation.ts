import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RIDGE_ROUTE,RIDGE_DESIGN,RIDGE_SURFACES,ridgePoint,ridgeRibbon,ridgeCrossHeight,type RidgeMeshData} from './route';
import {sampleRoad,projectRoad} from '../course/environment';
import {RIDGE_ASSETS} from './assets';
import {loadRidgeForest,SCENERY_NOISE} from './forest';
import {loadRidgeDressing} from './dressing';
import {wBeamGeometry,railMatrix,railTerminalGeometry,railTerminalMatrices} from './guardrails';
import {delineatorGeometry,delineatorMaterial} from './delineators';
import type {GroundCaster} from '../presentation/ground-light';
import type {GraphicsQuality} from '../presentation/graphics-settings';
export {RIDGE_ASSETS} from './assets';
const noise=(x:number,z:number)=>Math.sin(x*.021+Math.cos(z*.018))*Math.cos(z*.027)+.37*Math.sin(x*.093-z*.063);
export function ridgeScenicHeight(x:number,z:number){const p=projectRoad(RIDGE_ROUTE,x,z),offset=(x-p.x)*-p.dz+(z-p.z)*p.dx,near=ridgeCrossHeight(p.progress,Math.sign(offset)*Math.min(60,Math.abs(offset))),far=-25+50*Math.exp(-(((x-400)/600)**2)-((z+750)/900)**2)+12*Math.sin(x*.006)*Math.cos(z*.006),raw=Math.max(0,Math.min(1,(p.distance-60)/160)),blend=raw*raw*(3-2*raw);return near*(1-blend)+far*blend}

function geometry(data:RidgeMeshData){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(data.vertices,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv,2));g.setIndex(data.indices);g.computeVertexNormals();return g}
/** Scenic land edge: see ridgeCrossHeight (route.ts) for the start-line wrap; this keeps the baked land glued to it. */
export function snapRidgeLandEdge(land:RidgeMeshData):RidgeMeshData{const n=RIDGE_ROUTE.centerline.length,vertices=land.vertices.slice();
 // The baked scenic land's first rows are the 60 m verges. Snap each onto the physical terrain edge it duplicates, so the
 // start-line wrap in ridgeCrossHeight (and any later height change) can never open a sliver between them.
 for(const[side,column,from]of[[0,0,0],[5,1,n]]as const){const d=RIDGE_SURFACES.terrain[side];for(let i=0;i<n;i++){const v=(from+i)*3,r=(i*2+column)*3;if(Math.abs(land.vertices[v]-d.vertices[r])<1e-3&&Math.abs(land.vertices[v+2]-d.vertices[r+2])<1e-3)vertices[v+1]=d.vertices[r+1]}}
 return{...land,vertices}}
const hash1=(n:number)=>{const s=Math.sin(n*127.1)*43758.5453;return s-Math.floor(s)},noise1=(x:number)=>{const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return(hash1(i)*(1-u)+hash1(i+1)*u)*2-1};
/**
 * Five distant ridge layers in one draw, all inside the 2.2 km camera far plane. Silhouettes carry ridge, spur and canopy detail;
 * each column is lit by its slope against the sun; each layer fades from darker, richer forest at the base to a hazy, sky-tinted
 * ridgeline, and farther layers sit further into the haze. Scene fog still applies on top.
 */
export function ridgeBackdrop(preset:'day'|'night',sun:THREE.Vector3){
 const night=preset==='night',columns=2048,layers=5,position:number[]=[],tint:number[]=[],data:number[]=[],index:number[]=[],sunXZ=new THREE.Vector2(sun.x,sun.z).normalize();
 const forest=night?new THREE.Color(.016,.026,.042):new THREE.Color(.048,.074,.044),haze=night?new THREE.Color(.12,.16,.25):new THREE.Color(.38,.43,.47);
 for(let layer=0;layer<layers;layer++){
  const radius=1000+layer*105,lift=radius*Math.tan((5.4+layer*.9)*Math.PI/180),base=forest.clone().lerp(haze,.08+layer/(layers-1)*.55),first=position.length/3;
  const broad=(a:number)=>lift+55*Math.sin(a*3+layer*.8)+28*Math.sin(a*8+layer)+24*noise1(a*radius/240+layer*17),profile=(a:number)=>{const arc=a*radius;return Math.max(28,broad(a)+8*noise1(arc/65+layer*5)+(layer<3?3:1.5)*noise1(arc/12+layer*3))};
  for(let j=0;j<=columns;j++){
   const a=j/columns*Math.PI*2,r=radius+45*Math.sin(a*7+layer),x=340+Math.cos(a)*r,z=-350+Math.sin(a)*r,y=profile(a),slope=(broad(a+.01)-broad(a-.01))/(.02*radius);
   // Relief from the broad profile only (canopy noise would stripe every column): downhill faces turn along the ring; the inward term dims ridges seen against the sun.
   const facing=-slope*(-Math.sin(a)*sunXZ.x+Math.cos(a)*sunXZ.y),inward=-(Math.cos(a)*sunXZ.x+Math.sin(a)*sunXZ.y),shade=1+(night?.35:1)*(Math.max(-.32,Math.min(.32,facing*2.4))+.1*inward),c=base.clone().multiplyScalar(shade);
   position.push(x,-250,z,x,y,z);for(let k=0;k<2;k++){tint.push(c.r,c.g,c.b);data.push(a*radius,y,0)}
   if(j<columns){const k=first+j*2;index.push(k,k+1,k+2,k+1,k+3,k+2)}
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));g.setAttribute('ridgeTint',new THREE.Float32BufferAttribute(tint,3));g.setAttribute('ridgeData',new THREE.Float32BufferAttribute(data,3));g.setIndex(index);g.computeBoundingSphere();
 const material=new THREE.ShaderMaterial({uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{haze:{value:haze},hazeTop:{value:night?.34:.38}}]),fog:true,side:THREE.DoubleSide,vertexShader:`attribute vec3 ridgeTint;attribute vec3 ridgeData;varying vec3 vTint;varying vec3 vRidge;
  #include <fog_pars_vertex>
  void main(){vTint=ridgeTint;vRidge=vec3(ridgeData.x,position.y,ridgeData.y);vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
  }`,fragmentShader:`uniform vec3 haze;uniform float hazeTop;varying vec3 vTint;varying vec3 vRidge;
  #include <fog_pars_fragment>
  float rh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float rn(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);return mix(mix(rh(i),rh(i+vec2(1.,0.)),u.x),mix(rh(i+vec2(0.,1.)),rh(i+vec2(1.,1.)),u.x),u.y);}
  void main(){
   float t=clamp(vRidge.y/max(vRidge.z,1.),0.,1.);
   // Tree crowns, forest stands and vertical drainage gullies, in metres along the ridge and up it.
   float crowns=rn(vRidge.xy/vec2(11.,8.)),stands=rn(vRidge.xy/vec2(140.,70.)+7.3),gully=rn(vRidge.xy/vec2(30.,90.)+3.1);
   vec3 c=vTint*(.86+.2*crowns)*(.86+.26*stands)*(.9+.16*smoothstep(.3,.7,gully));
   gl_FragColor=vec4(mix(c,haze,pow(t,1.6)*hazeTop),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   #include <fog_fragment>
  }`});
 return{geometry:g,material};
}
export const RIDGE_SUN=new THREE.Vector3(-.74,.29,-.60).normalize();
/** The pass-1 sky: a cloud-free haze gradient. Since graphics pass 4 it lights the scene (the probe) and no longer shows,
 *  so the clouds above it cannot shift the tuned ambient balance (sun 3.3, fill .6, exposure 1.08). Linear RGB. */
export function ridgeHazeSky(x:number,y:number,z:number,night:boolean,out:number[]){
 const t=Math.pow(Math.max(0,y),.45),haze=Math.exp(-Math.abs(y)*9),warm=Math.max(0,x*RIDGE_SUN.x+y*RIDGE_SUN.y+z*RIDGE_SUN.z);
 if(night){out[0]=.095+.20*haze;out[1]=.15+.15*haze;out[2]=.26+.10*haze}else{out[0]=.65-.32*t+.27*haze*warm;out[1]=.62-.15*t+.06*haze;out[2]=.62-.03*t-.12*haze*warm}
 if(y<0){out[0]*=.4;out[1]*=.4;out[2]*=.4}
}
// Value noise for the clouds: a seeded 256 x 256 lattice, wrapped, smoothstep-interpolated. Deterministic.
let skyLattice:Float32Array|undefined;
function skyNoise(x:number,y:number){
 if(!skyLattice){skyLattice=new Float32Array(65536);let s=0x51d6e;for(let i=0;i<65536;i++){s=(Math.imul(s,1664525)+1013904223)>>>0;skyLattice[i]=s/4294967296}}
 const xi=Math.floor(x),yi=Math.floor(y),fx=x-xi,fy=y-yi,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy),x0=xi&255,x1=(xi+1)&255,y0=(yi&255)<<8,y1=((yi+1)&255)<<8,l=skyLattice;
 const a=l[y0+x0],b=l[y0+x1],c=l[y1+x0],d=l[y1+x1];return a+(b-a)*u+(c-a+(a-b+d-c)*u)*v;
}
/** Fractal noise, 0..1; each octave doubles the frequency and turns 37 degrees so no lattice axis shows. */
function skyFbm(x:number,y:number,octaves:number){let sum=0,weight=0,amp=.5;for(let i=0;i<octaves;i++){sum+=amp*skyNoise(x,y);weight+=amp;const nx=x*1.6-y*1.2+17.3;y=x*1.2+y*1.6+9.1;x=nx;amp*=.5}return sum/weight}
const SUN_FLAT=Math.hypot(RIDGE_SUN.x,RIDGE_SUN.z),SUN_X=RIDGE_SUN.x/SUN_FLAT,SUN_Z=RIDGE_SUN.z/SUN_FLAT;
/** Cloud cores (grey-violet), sunlit edges (warm white) and the silver rim near the sun, linear RGB. */
const CLOUD_SHADE=[.42,.44,.52],CLOUD_LIT=[1.15,1.02,.86],CLOUD_SILVER=[1,.8,.55];
/**
 * The visible Smoky Ridge sky (graphics pass 4), linear RGB. Late afternoon: a hazy blue overhead, pale near the horizon,
 * warm towards the low sun, with scattered cumulus on a flat cloud deck: sunlit edges on the sun side, grey-violet cores,
 * silver rims near the sun, thinning into the haze at the horizon. Blue hour keeps the pass-1 gradient and only adds
 * thin cloud bands a shade darker than the sky behind them, so it never brightens.
 */
export function ridgeSkyColour(x:number,y:number,z:number,night:boolean,out:number[]){
 const e=Math.max(0,y),flat=Math.hypot(x,z)||1,toward=(x*SUN_X+z*SUN_Z)/flat;
 if(night)ridgeHazeSky(x,y,z,true,out);
 else{
  const side=Math.pow(Math.max(0,toward*.5+.5),2.5)*.85,g=1-Math.exp(-e*5),lift=Math.exp(-e*14)*.05;
  const hr=.60+(.95-.60)*side,hg=.64+(.78-.64)*side,hb=.70+(.55-.70)*side;
  out[0]=hr+(.20-hr)*g+lift;out[1]=hg+(.36-hg)*g+lift;out[2]=hb+(.68-hb)*g+lift;
  // Below the horizon only distant ridges and terrain show; ease into the pass-1 ground tone instead of a hard step.
  if(y<0){const k=.4+.6*Math.max(0,1+y/.06);out[0]*=k;out[1]*=k;out[2]*=k}
 }
 if(y>-.01){
  // A flat deck: directions near the horizon reach farther across it, so clouds shrink and crowd there as in a real sky.
  const reach=1/(e+.035),px=x*reach,pz=z*reach,fade=Math.min(1,Math.max(0,(e-.012)/.07));
  if(night){
   const n=skyFbm(px*.35+3.1,pz*1.3,3),d=Math.min(1,Math.max(0,(n-.56)/.2))*fade*.55;
   out[0]*=1-d*.3;out[1]*=1-d*.28;out[2]*=1-d*.22;
  }else if(fade>0){
   const cover=.52+.18*(skyNoise(px*.2+41,pz*.2+7)-.5)*2,n=skyFbm(px*.9,pz*.9,5);
   const d=Math.min(1,Math.max(0,(n-cover)/.14));
   if(d>0){
    const ahead=skyFbm(px*.9+SUN_X*.08,pz*.9+SUN_Z*.08,3),lit=Math.min(1,Math.max(0,.5+(n-ahead)*6)),core=Math.min(1,Math.max(0,(n-cover-.06)/.22));
    const glow=Math.min(1,Math.max(0,lit*.8+(1-core)*.3)),rim=Math.pow(Math.max(0,x*RIDGE_SUN.x+y*RIDGE_SUN.y+z*RIDGE_SUN.z),6)*(1-core)*.7,haze=Math.exp(-e*7)*.5;
    const k=d*.9*fade;
    for(let i=0;i<3;i++){let c=CLOUD_SHADE[i]+(CLOUD_LIT[i]-CLOUD_SHADE[i])*glow+CLOUD_SILVER[i]*rim;c+=(out[i]-c)*haze;out[i]+=(c-out[i])*k}
   }
  }
 }
}
/** Equirect RGBA (linear, rows north to south, uploaded with flipY) of a Ridge sky, sun halo included. Pure. */
export function ridgeSkyPixels(w:number,night:boolean,shade:(x:number,y:number,z:number,night:boolean,out:number[])=>void){
 const h=w/2,data=new Float32Array(w*h*4),cosL=new Float64Array(w),sinL=new Float64Array(w),rgb=[0,0,0],sun=RIDGE_SUN;
 for(let i=0;i<w;i++){const lng=((i+.5)/w-.5)*Math.PI*2;cosL[i]=Math.cos(lng);sinL[i]=Math.sin(lng)}
 for(let j=0;j<h;j++){const lat=(.5-(j+.5)/h)*Math.PI,cy=Math.sin(lat),cl=Math.cos(lat);for(let i=0;i<w;i++){const x=cl*cosL[i],z=cl*sinL[i];shade(x,cy,z,night,rgb);
  // One texel spans a fraction of a degree, so the texture only carries a soft, filtered halo; the round disc is a sprite.
  if(!night){const a=Math.acos(Math.min(1,Math.max(-1,x*sun.x+cy*sun.y+z*sun.z))),core=Math.exp(-((a/.03)**2)),halo=Math.exp(-a/.22);rgb[0]+=1.1*core+.12*halo;rgb[1]+=.85*core+.08*halo;rgb[2]+=.55*core+.04*halo}
  const o=(j*w+i)*4;data[o]=rgb[0];data[o+1]=rgb[1];data[o+2]=rgb[2];data[o+3]=1}}
 return data;
}
/** Dedicated low afternoon / blue-hour sky. Reuses the one-sun, two-headlight budget. `width` is the visible sky's
 *  equirect width (2:1); the cloud-free lighting probe stays at its pass-1 512 px. */
export function loadRidgeAtmosphere(scene:THREE.Scene,renderer:THREE.WebGLRenderer,preset:'day'|'night',width=1536){
 const night=preset==='night',sun=RIDGE_SUN.clone();
 const texture=(w:number,pixels:Float32Array)=>{const data=new Uint16Array(pixels.length);for(let i=0;i<pixels.length;i++)data[i]=THREE.DataUtils.toHalfFloat(pixels[i]);const tex=new THREE.DataTexture(data,w,w/2,THREE.RGBAFormat,THREE.HalfFloatType);tex.magFilter=tex.minFilter=THREE.LinearFilter;tex.mapping=THREE.EquirectangularReflectionMapping;tex.flipY=true;tex.needsUpdate=true;return tex};
 const lighting=texture(512,ridgeSkyPixels(512,night,ridgeHazeSky)),tex=texture(width,ridgeSkyPixels(width,night,ridgeSkyColour)),pmrem=new THREE.PMREMGenerator(renderer),probe=pmrem.fromEquirectangular(lighting);pmrem.dispose();lighting.dispose();scene.background=tex;scene.environment=probe.texture;scene.environmentIntensity=night?1.0:1.2;renderer.toneMappingExposure=night?1.15:1.08;scene.userData.outdoorSunDirection=sun.toArray();scene.userData.outdoorEnvironment={source:'Original procedural Appalachian atmosphere',preset:night?'blue-hour':'late-afternoon',sunElevationDegrees:Math.asin(sun.y)*180/Math.PI,sunDisc:!night,skyWidth:width,probe:'cloud-free pass-1 haze'};
 // Round sun: a camera-facing quad 2 km out along the light, depth-tested so ridges and trees can hide it. Quad half-width is 5 degrees; r is in degrees.
 let disc:THREE.Mesh|undefined;
 if(!night){const size=2000*Math.tan(5*Math.PI/180),at=new THREE.Vector3(),turn=new THREE.Quaternion(),unit=new THREE.Vector3(1,1,1);disc=new THREE.Mesh(new THREE.PlaneGeometry(size*2,size*2),new THREE.ShaderMaterial({uniforms:{core:{value:new THREE.Color(4.2,3.6,2.6)},glow:{value:new THREE.Color(1,.72,.45)}},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`uniform vec3 core;uniform vec3 glow;varying vec2 vUv;
  void main(){float r=length(vUv-.5)*10.;float d=1.-smoothstep(.48,.6,r);gl_FragColor=vec4(core*d+glow*(.45*exp(-r*r*1.4)+.1*exp(-r*.9))*(1.-d),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,fog:false}));disc.name='Ridge_sun_disc';disc.frustumCulled=false;disc.renderOrder=-1;disc.onBeforeRender=(_r,_s,camera)=>{at.setFromMatrixPosition(camera.matrixWorld);turn.setFromRotationMatrix(camera.matrixWorld);disc!.matrixWorld.compose(at.addScaledVector(sun,2000),turn,unit)};scene.add(disc)}
 return{inspect:()=>scene.userData.outdoorEnvironment,dispose(){if(scene.background===tex)scene.background=null;if(scene.environment===probe.texture)scene.environment=null;tex.dispose();probe.dispose();if(disc){disc.removeFromParent();disc.geometry.dispose();(disc.material as THREE.Material).dispose()}}};
}
/** Graphics pass 4, shader only: |offset| (m) of the tyre-polished tracks, two per lane (lane centre 3 m, +-0.85 m), and
 *  where the asphalt starts fraying into gravel dust before its 6 m edge. */
export const RIDGE_WHEEL_TRACKS=[2.15,3.85],RIDGE_EDGE_DUST=[5.05,5.95];
/**
 * Smoky Ridge asphalt (the route UVs are metres/5 across and along): tyre-polished wheel tracks (darker, smoother), broad
 * tone drift, rectangular repairs of newer asphalt, sealed transverse cracks, and gravel dust that frays the last half
 * metre into the shoulder. Chains with ground-light.ts (baked shade, headlight pools). No new texture.
 */
export function ridgeRoadFinish(road:THREE.MeshStandardMaterial,night=false){
 road.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 vRidgeRoad;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n\tvRidgeRoad=uv*5.;');
  shader.fragmentShader='varying vec2 vRidgeRoad;\n'+SCENERY_NOISE+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   float rgOff=abs(vRidgeRoad.x),rgS=vRidgeRoad.y;
   float rgTrack=exp(-pow((abs(rgOff-3.)-.85)/.32,2.))*(.7+.3*rgNoise(vec2(rgS/14.,vRidgeRoad.x)));
   vec2 rgGrid=vec2(rgS/9.,(vRidgeRoad.x+6.)/3.),rgIn=fract(rgGrid);float rgEdge=min(min(rgIn.x,1.-rgIn.x)*9.,min(rgIn.y,1.-rgIn.y)*3.)-.35,rgEw=fwidth(rgEdge)+1e-4;
   float rgPatch=step(.8,rgHash(floor(rgGrid)+.37))*smoothstep(-rgEw,rgEw,rgEdge);
   float rgCell=floor(rgS/13.),rgC=(fract(rgS/13.)-.5+.07*sin(vRidgeRoad.x*1.3+rgHash(vec2(rgCell,4.))*6.))*13.,rgW=fwidth(rgC)+1e-4;
   float rgCrack=step(.55,rgHash(vec2(rgCell,9.)))*clamp((.0125-abs(rgC))/rgW+.5,0.,1.)*min(1.,.025/rgW);
   float rgN=rgNoise(vec2(rgS*1.7,vRidgeRoad.x*2.3)),rgDust=smoothstep(${RIDGE_EDGE_DUST[0].toFixed(2)},${RIDGE_EDGE_DUST[1].toFixed(2)},rgOff+(rgN-.5)*.6);
   diffuseColor.rgb=mix(diffuseColor.rgb*(.93+.14*rgNoise(vec2(rgS/23.,vRidgeRoad.x/7.)))*(1.-rgTrack*.13)*(1.-rgPatch*.2)*(1.-rgCrack*.6),vec3(.20,.16,.13)*(${night?'.6':'1.'}*(.8+.4*rgN)),rgDust*.7);`)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n\troughnessFactor*=(1.-rgTrack*.28)*(1.-rgPatch*.08)*(1.+rgDust*.08);');
 };
 road.customProgramCacheKey=()=> 'ridge-road-v1-'+night;
}
/** Edge lines and centre dashes take the aggregate's grain and wear through to the asphalt in patches (pass 4). */
export function ridgePaintWear(paint:THREE.MeshStandardMaterial,asphalt:THREE.Texture,key:string){
 paint.onBeforeCompile=shader=>{shader.uniforms.ridgeAsphalt={value:asphalt};
  shader.vertexShader='varying vec3 vRidgePaint;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n\tvRidgePaint=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader='varying vec3 vRidgePaint;uniform sampler2D ridgeAsphalt;\n'+SCENERY_NOISE+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   vec3 rpAsphalt=texture2D(ridgeAsphalt,vRidgePaint.xz*.5).rgb;float rpGrain=dot(rpAsphalt,vec3(.333))/.11;
   float rpWear=smoothstep(.5,.85,rgNoise(vRidgePaint.xz*vec2(1.1,1.4))*.7+rgNoise(vRidgePaint.xz*7.)*.3);
   diffuseColor.rgb=mix(diffuseColor.rgb*clamp(.8+.2*rpGrain,.7,1.15),rpAsphalt,rpWear*.65);`);
 };paint.customProgramCacheKey=()=>'ridge-paint-v1-'+key;
}
/** Call after harborLighting to retain its exact lighting budget and dynamic follow. */
/** Graphics pass 1: a late sun that outweighs the sky fill so tree shade reads (day 3.3 / 0.6), and a true blue hour where
 *  the sky glows and the ground drops away for the headlights (night 0.25 / 0.32). World sky reflections are trimmed in
 *  express.ts (sceneryAmbient); cars keep theirs. */
export function configureRidgeLighting(scene:THREE.Scene,preset:'day'|'night') {const night=preset==='night';scene.fog=new THREE.Fog(night?'#71859e':'#c9bda6',night?320:440,night?2100:2900);scene.traverse(o=>{if(o instanceof THREE.DirectionalLight){o.color.set(night?'#9fbde9':'#ffce91');o.intensity=night?.25:3.3}else if(o instanceof THREE.HemisphereLight){o.color.set(night?'#a4bddd':'#d7e8f2');o.groundColor.set(night?'#434d57':'#806743');o.intensity=night?.32:.6}})}
export async function loadRidgePresentation(scene:THREE.Scene,preset:'day'|'night'='day',forestOptions?:{renderer:THREE.WebGLRenderer;enabled:boolean}){
 const root=new THREE.Group();root.name='Smoky_Ridge_layout_v1';const loader=new GLTFLoader(),tl=new THREE.TextureLoader();
 // Wait for every decode before rejecting, then release successful partial loads.
 const loaded=await Promise.allSettled([loader.loadAsync(RIDGE_ASSETS[0]),fetch(RIDGE_ASSETS[1]).then(r=>{if(!r.ok)throw Error("Ridge land load failed");return r.json()}),...RIDGE_ASSETS.slice(2).map(url=>tl.loadAsync(url))]);
 const failed=loaded.find(r=>r.status==='rejected');
 if(failed){const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>();for(const r of loaded){if(r.status!=='fulfilled')continue;const value=r.value;if(value instanceof THREE.Texture)ts.add(value);else if(value?.scene instanceof THREE.Object3D)value.scene.traverse((o:THREE.Object3D)=>{if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m)}})}for(const m of ms){for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);m.dispose()}gs.forEach(g=>g.dispose());ts.forEach(t=>t.dispose());throw failed.reason}
 const [kit,land,...textures]=loaded.map(r=>(r as PromiseFulfilledResult<any>).value);
 const [asphalt,normal,rough,grass,grassNormal,planks,bark,stone]=textures as THREE.Texture[];for(const t of textures as THREE.Texture[]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4}for(const t of[asphalt,grass,planks,bark,stone])t.colorSpace=THREE.SRGBColorSpace;for(const t of[asphalt,normal,rough])t.repeat.set(2.5,2.5);
 const materials={road:new THREE.MeshStandardMaterial({map:asphalt,normalMap:normal,roughnessMap:rough,roughness:.93,normalScale:new THREE.Vector2(.35,.35)}),shoulder:new THREE.MeshStandardMaterial({map:grass,color:'#aa9b77',roughness:1}),terrain:new THREE.MeshStandardMaterial({map:grass,normalMap:grassNormal,color:'#8c8e69',normalScale:new THREE.Vector2(.55,.55),roughness:1}),white:new THREE.MeshStandardMaterial({color:'#eee7d5',roughness:.85}),yellow:new THREE.MeshStandardMaterial({color:'#d1ac4b',roughness:.8}),rail:new THREE.MeshStandardMaterial({color:'#9a9e99',metalness:.5,roughness:.53}),dark:new THREE.MeshStandardMaterial({color:'#353c3a',roughness:.9}),stone:new THREE.MeshStandardMaterial({map:stone,color:'#777a71',roughness:1})};
 ridgeRoadFinish(materials.road,preset==='night');ridgePaintWear(materials.white,asphalt,'white');ridgePaintWear(materials.yellow,asphalt,'yellow');
 const add=(g:THREE.BufferGeometry,m:THREE.Material,name:string)=>{const mesh=new THREE.Mesh(g,m);mesh.name=name;mesh.receiveShadow=true;root.add(mesh);return mesh};
 add(geometry(RIDGE_SURFACES.road),materials.road,'Ridge_road_EXACT_support_vertices');for(const [name,data]of [['left',RIDGE_SURFACES.leftShoulder],['right',RIDGE_SURFACES.rightShoulder]]as const)add(geometry(data),materials.shoulder,'Ridge_gravel_'+name);RIDGE_SURFACES.terrain.forEach((data,i)=>add(geometry(data),materials.terrain,'Ridge_physical_terrain_'+i));
 for(const side of[-1,1])add(geometry(ridgeRibbon(side*5.75,side*5.90,.018)),materials.white,'Ridge_edge_'+side);
 const dashes:THREE.BufferGeometry[]=[];for(let s=15;s<3200;s+=21){const a=ridgePoint(s),b=ridgePoint(s+6),v:number[]=[];for(const p of[a,b])for(const o of[-.055,.055])v.push(p.x-p.dz*o,p.y+.026,p.z+p.dx*o);dashes.push(geometry({vertices:v,indices:[0,1,2,1,3,2],uv:[0,0,1,0,0,1,1,1]}))}add(mergeGeometries(dashes)!,materials.yellow,'Ridge_center_dashes');dashes.forEach(g=>g.dispose());
 // Scenic terrain connects the 60m physical verge to distant wooded land. No hidden support plane.
 add(geometry(snapRidgeLandEdge(land as RidgeMeshData)),materials.terrain,'Ridge_scenic_land_exact_bank_boundary');
 // Distant ridges: one merged, shaded backdrop (see ridgeBackdrop).
 {const backdrop=ridgeBackdrop(preset,new THREE.Vector3().fromArray(scene.userData.outdoorSunDirection??[-.74,.29,-.60]).normalize());add(backdrop.geometry,backdrop.material,'Ridge_distant_ridges').receiveShadow=false}
 const matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
 // Graphics pass 6: the rails were drawn as their own grey collision boxes. Same instanced draw and the colliders' own
 // matrices (turned half round where needed so the beam faces the road): a W-beam with a post and blockout at each
 // joint, inside each box but for the post below it; end terminals at the eight run ends (src/ridge/guardrails.ts).
 materials.rail.side=THREE.DoubleSide;const rails=new THREE.InstancedMesh(wBeamGeometry(),materials.rail,RIDGE_ROUTE.colliders.length);RIDGE_ROUTE.colliders.forEach((b,i)=>rails.setMatrixAt(i,railMatrix(b,matrix).matrix));rails.name='Ridge_rails_EXACT_collision_boxes';rails.computeBoundingSphere();root.add(rails);
 const terminalMatrices=railTerminalMatrices(RIDGE_ROUTE.colliders),terminals=new THREE.InstancedMesh(railTerminalGeometry(),materials.rail,terminalMatrices.length);terminalMatrices.forEach((m,i)=>terminals.setMatrixAt(i,m));terminals.name='Ridge_rail_terminals';terminals.computeBoundingSphere();root.add(terminals);
 // Graphics pass 6: the dark box posts (every 12 m, at rail joints) become delineators with retroreflectors that catch the
 // headlights at blue hour; same stations, one draw.
 const posts:{s:number;side:number}[]=[];for(let s=450;s<3140;s+=12)for(const side of[-1,1]){if(side===1&&s<1400||s>1790&&s<1885)continue;posts.push({s,side})}
 const delineator=delineatorMaterial(preset==='night'),postMesh=new THREE.InstancedMesh(delineatorGeometry(),delineator.material,posts.length);posts.forEach(({s,side},i)=>{const p=ridgePoint(s,side*10.44),r=sampleRoad(RIDGE_ROUTE,s);matrix.compose(new THREE.Vector3(p.x,p.y,p.z),q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,Math.atan2(r.dx,r.dz)),new THREE.Vector3(1,1,1));postMesh.setMatrixAt(i,matrix)});postMesh.name='Ridge_delineators';postMesh.computeBoundingSphere();root.add(postMesh);
 kit.scene.updateMatrixWorld(true);const library=new Map<string,Map<THREE.Material,THREE.BufferGeometry[]>>();kit.scene.traverse((o:THREE.Object3D)=>{if(!(o instanceof THREE.Mesh))return;const module=o.name.match(/^ridge_(tree\d_(?:near|far))_/)?.[1]??o.name.match(/^ridge_(pavilion|gantry|table|crate|rock\d)/)?.[1];if(!module)return;const m=(Array.isArray(o.material)?o.material[0]:o.material)as THREE.MeshStandardMaterial;if(m.name==='Ridge_bark'){m.map=bark;m.color.set('#777369')}if(m.name==='Ridge_warm_timber')m.map=planks;if(m.name==='Ridge_layered_stone')m.map=stone;if(m.name==='Ridge_broadleaf')m.side=THREE.DoubleSide;const by=library.get(module)??new Map(),gs=by.get(m)??[];gs.push(o.geometry.clone().applyMatrix4(o.matrixWorld));by.set(m,gs);library.set(module,by)});
 const modules=new Map<string,{geometry:THREE.BufferGeometry;material:THREE.Material}[]>();for(const[module,by]of library){const list=[];for(const[material,gs]of by){const geometry=gs.length===1?gs[0]:mergeGeometries(gs)!;if(gs.length>1)gs.forEach(g=>g.dispose());list.push({geometry,material})}modules.set(module,list)}
 type Placement={x:number;y:number;z:number;yaw:number;scale:number;variant:number};const trees:Placement[]=[];
 // Graphics pass 3: groves and clearings along the road instead of an even avenue; the far row stays denser (forest edge).
 // Position-based, so the shared random sequence (and every later placement) is unchanged.
 const grove=(s:number,side:number,row:number)=>Math.sin(s*.021+side*1.7)*.5+Math.sin(s*.0077+side*4.1+1.3)*.35+Math.sin(s*.043+row)*.15>(row===2?-.55:-.05);let seed=718;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
 for(let s=120;s<3180;s+=10)for(const side of[-1,1]){if(s>1460&&s<2100&&side===-1)continue;if(s>2140&&s<2740&&side===-1&&rand()>.18)continue;for(let row=0;row<3;row++){const offset=side*(15+row*16+rand()*10),p=ridgePoint(s+rand()*8,offset),tree={...p,y:p.y-.14,yaw:rand()*Math.PI*2,scale:row===2?.40+rand()*.45:.72+rand()*.46,variant:Math.floor(rand()*4)};if(grove(s,side,row))trees.push(tree)}}
 // Small clustered saplings break regular mature-tree spacing outside the gravel verge.
 for(let s=200;s<1350;s+=55)for(let j=0;j<3;j++){const side=s%110===0?-1:1,p=ridgePoint(s+rand()*18,side*(20+rand()*13));trees.push({...p,y:p.y-.15,yaw:rand()*Math.PI*2,scale:.18+rand()*.20,variant:Math.floor(rand()*4)})}
 for(let x=-240;x<990;x+=28)for(let z=-1150;z<410;z+=28){const px=x+rand()*16,pz=z+rand()*16,p=projectRoad(RIDGE_ROUTE,px,pz);if(p.distance<62||p.distance>245||p.distance<120&&p.progress>1480&&p.progress<2190&&(px-p.x)*-p.dz+(pz-p.z)*p.dx<0)continue;trees.push({x:px,y:ridgeScenicHeight(px,pz)-1.2,z:pz,yaw:rand()*Math.PI*2,scale:.68+rand()*.55,variant:Math.floor(rand()*4)})}
 let forest:Awaited<ReturnType<typeof loadRidgeForest>>|undefined,forestFailure='disabled';
 if(forestOptions?.enabled)try{forest=await loadRidgeForest(forestOptions.renderer,trees,new THREE.Vector3().fromArray(scene.userData.outdoorSunDirection??[-.74,.29,-.60]).normalize(),preset==='night');root.add(forest.group)}catch(error){forestFailure=String(error);console.warn('P11 forest unavailable; retaining the original Ridge trees.',error)}
 // Graphics pass 6: understory, litter, stones and boulder outcrops (src/ridge/dressing.ts); optional like the forest.
 let dressing:Awaited<ReturnType<typeof loadRidgeDressing>>|undefined;
 if(forestOptions?.enabled)try{const railKeys=new Set(RIDGE_ROUTE.colliders.map(b=>{const m=String(b.id).match(/-(\d+)-(-?1)$/);return m?Math.floor(+m[1]/6)+':'+m[2]:''}));dressing=await loadRidgeDressing(forestOptions.renderer,{rails:(s,side)=>railKeys.has(Math.floor(s/6)+':'+side),trees});root.add(dressing.group)}catch(error){console.warn('Ridge set dressing unavailable',error)}
 const cells=new Map<string,Placement[]>();for(const p of trees){const key=Math.floor(p.x/100)+':'+Math.floor(p.z/100),list=cells.get(key)??[];list.push(p);cells.set(key,list)}const lodCells:{near:THREE.Group;far:THREE.Group;center:THREE.Vector3}[]=[];
 function instances(module:string,list:Placement[],parent:THREE.Object3D,shadow=false){for(const part of modules.get(module)??[]){const mesh=new THREE.InstancedMesh(part.geometry,part.material,list.length);list.forEach((p,i)=>{matrix.compose(new THREE.Vector3(p.x,p.y,p.z),q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,p.yaw),new THREE.Vector3().setScalar(p.scale));mesh.setMatrixAt(i,matrix)});mesh.name='Ridge_'+module;mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();parent.add(mesh)}}
 if(!forest)for(const[key,list]of cells){const near=new THREE.Group(),far=new THREE.Group();near.name='Ridge_near_chunk_'+key;far.name='Ridge_far_chunk_'+key;for(let v=0;v<4;v++){const selected=list.filter(p=>p.variant===v);if(selected.length){instances('tree'+v+'_near',selected,near,true);instances('tree'+v+'_far',selected,far)}}root.add(near,far);const [cx,cz]=key.split(':').map(Number);lodCells.push({near,far,center:new THREE.Vector3(cx*100+50,0,cz*100+50)})}
 function fixture(module:string,s:number,offset:number,yaw=0,scale=1){const p=ridgePoint(s,offset);instances(module,[{...p,yaw,scale,variant:0}],root,true)}
 fixture('gantry',35,0,0,1);fixture('pavilion',90,-24,.08,1.2);fixture('pavilion',1850,-24,Math.PI*.5,.8);for(let i=0;i<5;i++){fixture('table',55+i*12,-20,.1,.8);fixture('crate',90+i*3,-17,0,.9)}for(let s=1380;s<1760;s+=18)fixture('rock'+Math.floor(s/18)%3,s,16+Math.sin(s)*1.4,s*.032,1.0+Math.sin(s*.11)*.15);
 // The start gantry's painted SlingMods board is authored in the kit (scripts/author-p10a-ridge.py); no runtime logo plane.
 function board(text:string,sub:string,s:number,offset:number,width=3){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const c=canvas.getContext('2d')!;c.fillStyle='#e6dfc9';c.fillRect(0,0,512,256);c.fillStyle='#34423a';c.fillRect(0,0,512,15);c.textAlign='center';c.fillStyle='#243b34';c.font='bold 68px sans-serif';c.fillText(text,256,115);c.font='bold 28px sans-serif';c.fillText(sub,256,182);const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;const mesh=add(new THREE.PlaneGeometry(width,width/2),new THREE.MeshStandardMaterial({map,roughness:.8,side:THREE.DoubleSide}),'Ridge_board_'+text),p=ridgePoint(s,offset);mesh.position.set(p.x,p.y+1.9,p.z);mesh.rotation.y=Math.atan2(-p.dx,-p.dz);const post=add(new THREE.BoxGeometry(.12,1.9,.12),materials.dark,'Ridge_signpost');post.position.set(p.x,p.y+.95,p.z)}
 board('SMOKY RIDGE','CLOSED COURSE · 3.2 KM',120,-13,4);board('SUMMIT','OVERLOOK  →',1790,-12,3);for(const m of[200,150,100,50])board(String(m),'BRAKE · DESCENT',2540-m,-11.9,1.6);board('PIT RETURN','KEEP RIGHT',3080,12,2.8);
 // Turnout stays outside race line and supported by existing shoulder/terrain mesh.
 const turnoutData=ridgeRibbon(-24,-9,.018);const trimmed=turnoutData.indices.filter((_,i)=>{const start=Math.floor(i/6)*6,vertex=turnoutData.indices[start],station=turnoutData.uv[vertex*2+1]*5;return station>=1800&&station<=1860});add(geometry({...turnoutData,indices:trimmed}),materials.shoulder,'Ridge_overlook_turnout');
 if(forest)root.traverse(o=>{if(o instanceof THREE.Mesh&&/^Ridge_(gravel_|physical_terrain_|scenic_land|overlook_turnout)/.test(o.name))o.material=forest!.ground});
 // Ground light (src/presentation/ground-light.ts): surfaces that take headlight pools and baked tree shade, and the trees that cast it.
 const groundMeshes:THREE.Mesh[]=[];root.traverse(o=>{if(o instanceof THREE.Mesh&&/^Ridge_(road_EXACT|gravel_|physical_terrain_|scenic_land|overlook_turnout|edge_|center_dashes)/.test(o.name))groundMeshes.push(o)});
 if(dressing)groundMeshes.push(...dressing.meshes);
 const casters:GroundCaster[]=forest?trees.map(p=>{const c=forest!.crowns[p.variant%2],r=c.radius*p.scale;return{x:p.x,z:p.z,low:c.low*p.scale,high:c.high*p.scale,radius:r,opacity:.8,contact:.6,contactRadius:Math.max(1.4,r*.4)}}):[];
 if(dressing)casters.push(...dressing.casters);
 scene.add(root);let disposed=false,activeNear=0,activeFar=0;return{root,ground:{meshes:groundMeshes,casters},update(camera:THREE.Vector3,_time:number,quality:GraphicsQuality='high',reduced=false,view?:THREE.Camera){forest?.update(camera,_time,quality,reduced);dressing?.update(camera,_time,quality,reduced);if(view){delineator.camera.value.copy(view.position);view.getWorldDirection(delineator.forward.value)}activeNear=activeFar=0;for(const cell of lodCells){const d=Math.hypot(camera.x-cell.center.x,camera.z-cell.center.z);cell.near.visible=d<180;cell.far.visible=d>=180&&d<520;activeNear+=Number(cell.near.visible);activeFar+=Number(cell.far.visible)}},inspect:()=>({forest:forest?.inspect()??{fallback:true,reason:forestFailure},dressing:dressing?.inspect()??null,route:RIDGE_DESIGN,trees:trees.length,chunks:lodCells.length,activeNear,activeFar,nearDistance:180,farDistance:520,assets:RIDGE_ASSETS,source:'assets/blender/ridge/ridge-district-kit.blend; src/ridge/route.ts',terrain:'Physical road/shoulders/60m bank exact support data, distant slopes scenic only',light:preset==='day'?'late-afternoon':'blue-hour'}),dispose(){if(disposed)return;disposed=true;forest?.dispose();dressing?.dispose();root.removeFromParent();const gs=new Set<THREE.BufferGeometry>(),ms=new Set<THREE.Material>(),ts=new Set<THREE.Texture>(textures as THREE.Texture[]);for(const tree of[root,kit.scene])tree.traverse((o:THREE.Object3D)=>{if(o instanceof THREE.Mesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m)}});for(const material of Object.values(materials))ms.add(material);for(const list of modules.values())for(const p of list){gs.add(p.geometry);ms.add(p.material)}for(const g of gs)g.dispose();for(const m of ms){for(const v of Object.values(m))if(v instanceof THREE.Texture)ts.add(v);m.dispose()}for(const t of ts)t.dispose()}};
}
