import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {SPEED_BLUR_TAPS,speedBlurTaps,interleavedGradientNoise} from '../src/presentation/render-pipeline';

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
