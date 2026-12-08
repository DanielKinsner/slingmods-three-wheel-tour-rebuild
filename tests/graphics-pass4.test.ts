import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {SPEED_BLUR_TAPS,speedBlurTaps,interleavedGradientNoise} from '../src/presentation/render-pipeline';
import {LOOKS} from '../src/presentation/time-of-day';
import {prepareSurfaceMaterial,TURF_SATURATION,TURF_GAIN,TURF_STRIPE_METRES} from '../src/presentation/surface-materials';
import {GroundLight} from '../src/presentation/ground-light';
import {RIDGE_SUN,ridgeHazeSky,ridgeSkyColour,ridgeSkyPixels,ridgeRoadFinish,ridgePaintWear,RIDGE_WHEEL_TRACKS,RIDGE_EDGE_DUST} from '../src/ridge/presentation';
import {foliageTint,FOLIAGE_TINT,RIDGE_GRAVEL_TO_FLOOR} from '../src/ridge/forest';
import {sandstone,RALLY_BERM} from '../src/rally/presentation';
import {rallyFoliage} from '../src/rally/vegetation';

const smoothstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
/** A stand-in shader with every hook the race materials and ground-light.ts look for. */
const standard=()=>({uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_fragment_begin>\n#include <aomap_fragment>\n#include <opaque_fragment>\n}'});

test('speed blur: ten taps over the same reach, each pixel shifted by its own fraction of a step',()=>{
 assert.equal(SPEED_BLUR_TAPS,10);
 assert.deepEqual(speedBlurTaps(0),Array.from({length:10},(_,i)=>i/9),'with no jitter the taps sit where they always did');
 for(const j of[0,.25,.5,.999]){const taps=speedBlurTaps(j);assert.equal(taps.length,10);
  taps.forEach((t,k)=>{assert.ok(t>=0&&t<=1,'never beyond the original streak');if(k)assert.ok(t>(k-1)/9&&t<=k/9+1e-12,'each tap stays inside its own step')})}
 // Interleaved gradient noise spreads neighbouring pixels across the whole step, so the copies blend instead of stacking.
 const bins=new Array(10).fill(0);let sum=0;for(let y=0;y<64;y++)for(let x=0;x<64;x++){const v=interleavedGradientNoise(x+.5,y+.5);assert.ok(v>=0&&v<1);bins[Math.floor(v*10)]++;sum+=v}
 assert.ok(Math.abs(sum/4096-.5)<.02);assert.ok(bins.every(b=>b>300),'every tenth of a step is used');
 const shader=readFileSync('src/presentation/render-pipeline.ts','utf8');
 assert.ok(shader.includes('fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))')&&shader.includes('(float(i)-jitter)/9.'),'the composite uses the same jitter');
 assert.ok(shader.includes('float amount=strength*smoothstep(.30,.95,radius)'),'strength curve unchanged (0 under reduced motion)');
});

test('puddles: the shoreline is anti-aliased about the same centre, so placement and coverage do not move',()=>{
 const road=readFileSync('src/presentation/race-asphalt.ts','utf8');
 assert.ok(road.includes('float wetEdge=max(.08,fwidth(wetField));')&&road.includes('smoothstep(.64-wetEdge,.64+wetEdge,wetField)'),'half-width never below the old .56-.72 step');
 assert.ok(road.includes('(1.-smoothstep(.03,.1,max(wetFoot.x,wetFoot.y)))'),'the 1.3 m fray fades once a pixel outgrows its lobes');
 // Across a shoreline the field is locally a ramp: widening the step symmetrically keeps the wet area exactly the same.
 const wetArea=(half:number)=>{let a=0;for(let x=-2;x<=2;x+=.0005)a+=smoothstep(.64-half,.64+half,.64+x*.3)*.0005;return a};
 assert.ok(Math.abs(wetArea(.08)-wetArea(.5))<1e-3&&Math.abs(wetArea(.08)-2)<1e-3);
});

test('Smoky Ridge sky: clouds in the visible sky only; the lighting probe is the pass-1 sky, bit for bit',()=>{
 // The pass-1 formula, verbatim: the probe that lights the scene must not change (sun 3.3, fill .6, exposure 1.08 stay tuned).
 const old=(night:boolean)=>{const w=512,h=256,out=new Float32Array(w*h*4),sun=new THREE.Vector3(-.74,.29,-.60).normalize();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const lat=(.5-(y+.5)/h)*Math.PI,lng=((x+.5)/w-.5)*Math.PI*2,dir=new THREE.Vector3(Math.cos(lat)*Math.cos(lng),Math.sin(lat),Math.cos(lat)*Math.sin(lng)),t=Math.pow(Math.max(0,dir.y),.45),haze=Math.exp(-Math.abs(dir.y)*9),warm=Math.max(0,dir.dot(sun));let c:THREE.Color;if(night)c=new THREE.Color().setRGB(.095+.20*haze,.15+.15*haze,.26+.10*haze);else c=new THREE.Color().setRGB(.65-.32*t+.27*haze*warm,.62-.15*t+.06*haze,.62-.03*t-.12*haze*warm);if(dir.y<0)c.multiplyScalar(.4);if(!night){const a=dir.angleTo(sun),core=Math.exp(-((a/.03)**2)),halo=Math.exp(-a/.22);c.r+=1.1*core+.12*halo;c.g+=.85*core+.08*halo;c.b+=.55*core+.04*halo}out.set([c.r,c.g,c.b,1],(y*w+x)*4)}return out};
 for(const night of[false,true]){const now=ridgeSkyPixels(512,night,ridgeHazeSky),was=old(night);let worst=0;for(let i=0;i<was.length;i++)worst=Math.max(worst,Math.abs(now[i]-was[i]));assert.ok(worst<1e-6,`probe unchanged (${night?'blue hour':'day'})`)}
 assert.ok(RIDGE_SUN.distanceTo(new THREE.Vector3(-.74,.29,-.60).normalize())<1e-12,'sun direction unchanged');
 // Day: the visible sky has clouds (bright, varied) and colour (bluer overhead than at the horizon).
 const w=512,h=256,day=ridgeSkyPixels(w,false,ridgeSkyColour),lum=(i:number)=>.2126*day[i]+.7152*day[i+1]+.0722*day[i+2];
 // Between 12 and 60 degrees up the clear sky is clearly blue (blue/red > 1.6); cloud is white to grey-violet (< 1.35).
 let clouds=0,samples=0;const rgb=[0,0,0];
 for(let y=Math.round(h*(.5-60/180));y<h*(.5-12/180);y++)for(let x=0;x<w;x+=2){const lat=(.5-(y+.5)/h)*Math.PI,lng=((x+.5)/w-.5)*Math.PI*2;ridgeSkyColour(Math.cos(lat)*Math.cos(lng),Math.sin(lat),Math.cos(lat)*Math.sin(lng),false,rgb);samples++;if(rgb[2]/rgb[0]<1.35)clouds++}
 assert.ok(clouds/samples>.08&&clouds/samples<.6,`scattered cloud, not overcast (${(clouds/samples*100).toFixed(0)}% of the upper sky)`);
 const zenith=ridgeSkyPixels(64,false,ridgeSkyColour);const top=zenith.subarray(64*2*4,64*2*4+4);assert.ok(top[2]>top[0]*1.5,'a blue sky overhead, not a grey wash');
 // Brightest point is still the sun.
 let best=0,at=0;for(let i=0;i<day.length;i+=4)if(lum(i)>best){best=lum(i);at=i/4}
 const bx=at%w,by=Math.floor(at/w),lat=(.5-(by+.5)/h)*Math.PI,lng=((bx+.5)/w-.5)*Math.PI*2;
 assert.ok(new THREE.Vector3(Math.cos(lat)*Math.cos(lng),Math.sin(lat),Math.cos(lat)*Math.sin(lng)).angleTo(RIDGE_SUN)<.02);
 // Blue hour: cloud bands only ever darken the pass-1 sky.
 const blue=ridgeSkyPixels(256,true,ridgeSkyColour),base=ridgeSkyPixels(256,true,ridgeHazeSky);let darker=0;
 for(let i=0;i<blue.length;i+=4){for(let c=0;c<3;c++)assert.ok(blue[i+c]<=base[i+c]+1e-9,'never brighter at blue hour');if(blue[i+2]<base[i+2]-1e-4)darker++}
 assert.ok(darker>0,'and there are some');
});

test('Harbor haze: after rain takes the horizon colour of its sky and keeps the mid-ground clear',()=>{
 const fog=LOOKS['after-rain'].fog!,factor=(d:number)=>smoothstep(fog.near,fog.far,d);
 assert.ok(factor(100)<.05,'clear to 100 m');assert.ok(factor(300)>=.4&&factor(300)<=.6,'half-veiled at 300 m');assert.equal(factor(fog.far),1);
 const bytes=readFileSync('public/assets/p11/skies/after-rain-2k.hdr'),hdr=new HDRLoader().setDataType(THREE.FloatType).parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 const data=hdr.data as Float32Array,w=hdr.width as number,h=hdr.height as number,lumOf=(i:number)=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
 const upper:number[]=[];for(let y=0;y<h/2;y+=4)for(let x=0;x<w;x+=8)upper.push(lumOf((y*w+x)*4));upper.sort((a,b)=>a-b);const gain=.9/upper[Math.floor((upper.length-1)*.95)]*1.6*LOOKS['after-rain'].skyGain;
 const sum=[0,0,0];let n=0;for(let y=Math.round(h*(.5-3/180));y<Math.round(h*(.5-.5/180));y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;for(let c=0;c<3;c++)sum[c]+=data[i+c]*gain;n++}
 const horizon=sum.map(v=>v/n),haze=new THREE.Color(fog.color);
 [haze.r,haze.g,haze.b].forEach((v,c)=>assert.ok(Math.abs(v-horizon[c])/horizon[c]<.15,`channel ${c}: haze ${v.toFixed(3)} vs horizon ${horizon[c].toFixed(3)}`));
 for(const id of['golden-hour']as const)assert.ok(LOOKS[id].fog!.near<=150,'golden hour haze starts nearer too');
 assert.ok(readFileSync('src/presentation/harbor-lighting.ts','utf8').includes("scene.fog=new THREE.Fog(sky,night?240:140,night?900:1000)"),'base day rig: gentle haze from 140 m; night untouched');
});

test('Harbor lawn: the neon scan is pulled toward a real lawn, with mowing stripes; showroom untouched',()=>{
 const turf=prepareSurfaceMaterial(new THREE.MeshStandardMaterial(),{kind:'grass',detailOnly:true,tint:false},undefined,{groundY:0}),s=standard();turf.onBeforeCompile(s as never,undefined as never);
 assert.ok(s.fragmentShader.includes(`mix(vec3(surfaceL),diffuseColor.rgb,${TURF_SATURATION.toFixed(2)})`)&&s.fragmentShader.includes('surfaceStripe'));
 // The scan's mean colour (sRGB 61, 82, 16): blue at 6% of green is neon; a lawn sits nearer 35-50%.
 const scan=new THREE.Color().setRGB(61/255,82/255,16/255,THREE.SRGBColorSpace),l=.2126*scan.r+.7152*scan.g+.0722*scan.b;
 const pulled=[scan.r,scan.g,scan.b].map((v,i)=>(l+(v-l)*TURF_SATURATION)*TURF_GAIN*(i===2?1.15:1));
 assert.ok(scan.b/scan.g<.08&&pulled[2]/pulled[1]>.35&&pulled[2]/pulled[1]<.6);const lifted=.2126*pulled[0]+.7152*pulled[1]+.0722*pulled[2];assert.ok(lifted/l>1&&lifted/l<1.25,'a little brighter (the scan is dark), never a pale lawn');
 assert.ok(TURF_STRIPE_METRES>1&&TURF_STRIPE_METRES<2);
 const room=prepareSurfaceMaterial(new THREE.MeshStandardMaterial(),{kind:'grass',detailOnly:true,tint:false}),r=standard();room.onBeforeCompile(r as never,undefined as never);
 assert.ok(!r.fragmentShader.includes('surfaceStripe'),'showroom and workbench grass unchanged');
});

test('Smoky Ridge road: wheel tracks, repairs, cracks and an edge that frays into gravel; ground light still chains on',()=>{
 const tex=new THREE.Texture(),road=new THREE.MeshStandardMaterial({map:tex}),paint=new THREE.MeshStandardMaterial({color:'#eee7d5'});
 ridgeRoadFinish(road);ridgePaintWear(paint,tex,'white');const light=new GroundLight();light.patch(road,paint);
 const a=standard();road.onBeforeCompile(a as never,undefined as never);
 assert.ok(a.vertexShader.includes('vRidgeRoad=uv*5.')&&a.fragmentShader.includes('rgTrack')&&a.fragmentShader.includes('roughnessFactor*=(1.-rgTrack*.28)'));
 assert.ok(a.fragmentShader.includes('glShade')&&a.vertexShader.includes('glWorld='),'baked shade and headlight pools still patch the road');
 assert.equal(road.customProgramCacheKey(),'ridge-road-v1-false|ground-light-v1');
 const b=standard();paint.onBeforeCompile(b as never,undefined as never);assert.ok(b.fragmentShader.includes('rpWear')&&b.fragmentShader.includes('glShade')&&'ridgeAsphalt' in b.uniforms);
 // Cross-section order: polished tracks inside the lane, dust only in the last metre, gravel shoulder before the forest floor.
 assert.ok(RIDGE_WHEEL_TRACKS.every(t=>t>1&&t<5)&&RIDGE_EDGE_DUST[0]>4.5&&RIDGE_EDGE_DUST[1]<6);
 assert.ok(RIDGE_GRAVEL_TO_FLOOR[0]>RIDGE_EDGE_DUST[1]+1&&RIDGE_GRAVEL_TO_FLOOR[1]>RIDGE_GRAVEL_TO_FLOOR[0]);
 light.dispose();
});

test('foliage variation: one shade per plant from its position, mean unchanged, a few turning early',()=>{
 let n=0,early=0;const mean=[0,0,0],sq=[0,0,0];
 for(let i=0;i<4000;i++){const x=-900+i*.913*1.7%1800,z=-1200+i*7.37%2400,c=foliageTint(x,z);n++;if(c[0]/c[2]>1.6)early++;for(let k=0;k<3;k++){mean[k]+=c[k];sq[k]+=c[k]*c[k]}}
 const m=mean.map(v=>v/n),sd=sq.map((v,k)=>Math.sqrt(v/n-m[k]*m[k]));
 assert.ok(Math.abs((m[0]+m[1]+m[2])/3-.98)<.04,'about the same brightness on average');assert.ok(sd.every(v=>v>.04),'visibly varied');
 assert.ok(early/n>.02&&early/n<.12,`a few early-turning plants (${(early/n*100).toFixed(1)}%)`);
 assert.deepEqual(foliageTint(12.5,-80),foliageTint(12.5,-80),'deterministic');
 assert.ok(FOLIAGE_TINT.includes('vec3 foliageTint(vec2 p)'));
 const forest=readFileSync('src/ridge/forest.ts','utf8');assert.ok(forest.includes("forestTint=foliageTint(instanceMatrix[3].xz)"),'near trees and far cards share the tint');
});

test('Redstone: sandstone beds, varnish and dusty tops in the rock shader; foliage glows against the sun; berm inside the edge',()=>{
 const rock=new THREE.MeshStandardMaterial({vertexColors:true});sandstone(rock,'redstone-1');const a=standard();rock.onBeforeCompile(a as never,undefined as never);
 assert.ok(a.vertexShader.includes('rkWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz')&&a.fragmentShader.includes('rkBed')&&a.fragmentShader.includes('rkStreak'));
 assert.ok(a.fragmentShader.indexOf('#include <color_fragment>')<a.fragmentShader.indexOf('rkBed'),'beds tint the authored strata colour, after it is applied');
 assert.ok(a.fragmentShader.includes('reflectedLight.indirectDiffuse*=vec3(.95,1.,1.12)*(1.-.4*rkFar)'),'shade separates from sun, more so on far mesas');
 assert.equal(rock.customProgramCacheKey(),'rally-sandstone-v1-redstone-1');
 const leaves=new THREE.MeshStandardMaterial(),sun=new THREE.Vector3(0,1,0);rallyFoliage(leaves,sun,'oak',1.25);const b=standard();leaves.onBeforeCompile(b as never,undefined as never);
 assert.ok(b.vertexShader.includes('foliageTint(instanceMatrix[3].xz)')&&b.fragmentShader.includes('rallyToward')&&b.fragmentShader.includes('rallyTint*1.25'));
 assert.equal((b.uniforms.rallySun as {value:THREE.Vector3}).value,sun,'lit by the route sun');
 assert.ok(RALLY_BERM>7&&RALLY_BERM<9,'the berm sits inside the 9 m dirt edge');
 const rally=readFileSync('src/rally/presentation.ts','utf8');
 assert.ok(rally.includes("shoulder.customProgramCacheKey=()=> 'rally-verge-v1'")&&rally.includes("dirtMat.customProgramCacheKey=()=> 'rally-dirt-ruts-v2'"));
 assert.ok(rally.includes('const vegetation=await loadRallyVegetation(renderer,scenicHeight,sun)'),'broadleaf trees take the same sun');
});
