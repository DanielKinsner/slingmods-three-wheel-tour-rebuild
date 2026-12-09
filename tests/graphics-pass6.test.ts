import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {sampleRoad,projectRoad} from '../src/course/environment';
import {cardAtlasMips,drawGrassAtlas,plantMaterial,GRASS_TILES} from '../src/presentation/harbor-ground-cover';
import {RIDGE_ROUTE,ridgeCrossHeight} from '../src/ridge/route';
import {FOREST_BUDGET} from '../src/ridge/forest-layout';
import {CARD,UNDERSTORY_PRESET,LITTER_PRESET,STONE_PRESET,OUTCROP_PRESET,SOLID_CLEAR,planUnderstory,planLitter,planStones,planOutcrops,ridgeRoadFast,ridgeGroundFast,stoneGeometry,flatCard} from '../src/ridge/dressing';
import {wBeamGeometry,railMatrix,railRunEnds,railTerminalMatrices,railTerminalGeometry,RAIL_BOX,W_PROFILE} from '../src/ridge/guardrails';
import {delineatorGeometry,delineatorMaterial,REFLECTOR_GAIN} from '../src/ridge/delineators';

const railKeys=new Set(RIDGE_ROUTE.colliders.map(b=>{const m=String(b.id).match(/-(\d+)-(-?1)$/)!;return Math.floor(+m[1]/6)+':'+m[2]}));
const rails=(s:number,side:number)=>railKeys.has(Math.floor(s/6)+':'+side);
const distance=(p:{x:number;z:number})=>projectRoad(RIDGE_ROUTE,p.x,p.z).distance;
const shaderOf=(m:THREE.Material)=>{const s={uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <aomap_fragment>\n#include <emissivemap_fragment>\n}'};m.onBeforeCompile(s as never,undefined as never);return s};

test('pass 6 near grass: card atlas mips keep blade colour in empty texels and keep the alpha-test coverage per tile',()=>{
 const w=64,h=32,rgba=new Uint8Array(w*h*4);// two tiles: thin 2 px green blades on transparent black
 for(let y=4;y<h;y++)for(let x=3;x<w-1;x+=6)for(const k of[0,1]){const i=(y*w+x+k)*4;rgba.set([60,120,30,255],i)}
 const levels=cardAtlasMips(rgba,w,h,2,1);assert.equal(levels.length,7);assert.deepEqual([levels[1].width,levels[1].height],[32,16]);
 const coverage=(l:{data:Uint8Array;width:number;height:number})=>{let n=0;for(let i=3;i<l.data.length;i+=4)if(l.data[i]>127)n++;return n/(l.width*l.height)};
 const c0=coverage(levels[0]);for(const k of[1,2,3])assert.ok(coverage(levels[k])>=c0*.9&&coverage(levels[k])<=c0*2.2,`level ${k} coverage ${coverage(levels[k]).toFixed(3)} against ${c0.toFixed(3)}: blades neither vanish nor fuse`);
 const empty=levels[0].data.subarray(((h-1-1)*w+1)*4,((h-1-1)*w+1)*4+4);assert.ok(empty[3]===0&&empty[1]>60,'an empty texel takes the blade colour, alpha stays 0 (no dark fringe in the mips)');
 assert.ok(levels[0].data[((h-1-31)*w+3)*4+3]===255,'rows are stored bottom first (flipY false keeps the canvas v convention)');
 const source=readFileSync('src/presentation/harbor-ground-cover.ts','utf8');assert.ok(source.includes('cardAtlasMips(c.getImageData(')&&source.includes('new THREE.DataTexture(')&&source.includes('t.generateMipmaps=false'));
});

test('pass 6 near grass: blades fan out of a narrow root instead of standing as a wide, dense block',()=>{
 const bases:number[]=[],tips:number[]=[];let move:[number,number]|null=null;
 const c={clearRect(){},createLinearGradient:()=>({addColorStop(){}}),beginPath(){},closePath(){},fill(){},ellipse(){},arc(){},set fillStyle(_v:unknown){},
  moveTo(x:number,y:number){move=[x,y]},quadraticCurveTo(_cx:number,_cy:number,x:number,y:number){if(move&&y<move[1]-10){bases.push(move[0]);tips.push(x);move=null}}};
 drawGrassAtlas(c as unknown as CanvasRenderingContext2D);
 const spread=(v:number[])=>{const m=v.reduce((a,b)=>a+b,0)/v.length;return Math.sqrt(v.reduce((a,b)=>a+(b-m)**2,0)/v.length)};
 const tile0=(x:number)=>x<256;assert.ok(spread(tips.filter(tile0))>spread(bases.filter(tile0))*2.5,'tips fan out well beyond the root');
 assert.ok(GRASS_TILES.length===8);
});

test('pass 6 Ridge sampling: the fast road and cross-section samplers match the route exactly',()=>{
 for(let i=0;i<600;i++){const s=(i*5.37)%3300-40,o=((i*7.91)%120)-60,a=sampleRoad(RIDGE_ROUTE,s),b=ridgeRoadFast(s);
  assert.ok(Math.abs(a.x-b.x)<1e-6&&Math.abs(a.z-b.z)<1e-6&&Math.abs((a.y??0)-b.y)<1e-6&&Math.abs(a.dx-b.dx)<1e-9);assert.ok(Math.abs(ridgeCrossHeight(s,o)-ridgeGroundFast(s,o))<1e-6)}
});

test('pass 6 Ridge understory: Low none, inside the forest cover ranges, densest near the road, soft plants only near it',()=>{
 for(const p of[UNDERSTORY_PRESET,LITTER_PRESET,STONE_PRESET])assert.equal(p.low.share,0);
 for(const q of['medium','high','ultra'] as const){assert.equal(UNDERSTORY_PRESET[q].range,FOREST_BUDGET[q].cover);assert.ok(UNDERSTORY_PRESET[q].share>0)}
 assert.ok(UNDERSTORY_PRESET.medium.share<UNDERSTORY_PRESET.high.share&&UNDERSTORY_PRESET.high.share<=UNDERSTORY_PRESET.ultra.share);
 const plants=planUnderstory(rails,[{x:-26,z:-600}]),again=planUnderstory(rails,[{x:-26,z:-600}]);assert.deepEqual(plants.slice(0,40),again.slice(0,40));
 assert.ok(plants.length>60000&&plants.length<140000,`${plants.length} plants`);
 const sample=plants.filter((_,i)=>i%11===0),d=sample.map(distance);assert.ok(Math.min(...d)>7.2,'never on the gravel nearer than 7.2 m (the road edge is 6 m)');
 const near=d.filter(x=>x<16).length/5,far=d.filter(x=>x>=30&&x<45).length/15;assert.ok(near>far*2,'densest near the road');
 const tiles=new Set(plants.map(p=>p.tile));for(const t of[CARD.fern,CARD.lowFern,CARD.grassLow,CARD.grassMid,CARD.sage,CARD.brush])assert.ok(tiles.has(t),`tile ${t}`);
 assert.ok(sample.filter(p=>distance(p)<20).every(p=>{const q=projectRoad(RIDGE_ROUTE,p.x,p.z),off=Math.sign((p.x-q.x)*-q.dz+(p.z-q.z)*q.dx)*q.distance;return Math.abs((p.y??0)+.04-ridgeCrossHeight(q.progress,off))<.15}),'standing on the slope');
 assert.ok(plants.filter(p=>distance(p)<SOLID_CLEAR&&p.height>1.3).length===0,'no tall brush within 14 m');
 const ring=plants.filter(p=>Math.hypot(p.x+26,p.z+600)<2.6);assert.ok(ring.length>=4,'ferns and grass round a trunk');
});

test('pass 6 Ridge litter, stones and outcrops: lie on the slope; nothing solid-looking within 14 m of the centre line',()=>{
 const litter=planLitter(),stones=planStones(),rocks=planOutcrops([]);
 assert.ok(litter.length>5000&&litter.every(p=>p.normal[1]>.75&&(p.tile===CARD.twigs||p.tile===CARD.branch)));
 assert.ok(litter.filter(p=>p.tile===CARD.branch).every(p=>distance(p)>11.5),'branches past 12 m');
 const near=stones.filter(p=>distance(p)<SOLID_CLEAR);assert.ok(near.length>1000&&near.every(p=>p.width<=.15&&p.height<=.15),'pebbles under 15 cm on the gravel: driven over');
 assert.ok(stones.filter(p=>distance(p)>=SOLID_CLEAR).every(p=>p.width<=.56));
 assert.ok(rocks.length>40&&rocks.every(r=>distance(r)>=16-.01),'boulders 16 m and more out');
 assert.equal(OUTCROP_PRESET.low.share,1);
 const s=stoneGeometry();s.computeBoundingBox();assert.ok(s.boundingBox!.min.y>-.05&&s.getAttribute('position').count/3===80);const f=flatCard();assert.equal(f.getAttribute('normal').getY(0),1);
 const source=readFileSync('src/ridge/dressing.ts','utf8');assert.ok(source.includes('casters:GroundCaster[]=outcrops.map'),'boulders bake contact shade');
});

test('pass 6 guardrails: a W-beam in the rails own draw, inside each collision box (posts below it), facing the road',()=>{
 const g=wBeamGeometry();g.computeBoundingBox();const b=g.boundingBox!;
 assert.ok(b.min.x>=-.5&&b.max.y<=.5&&b.min.z>=-.5&&b.max.z<=.5,'beam, blockout and post top inside the unit box');assert.ok(b.min.y<-3,'the post reaches the ground below the box');
 assert.ok(W_PROFILE.every(([y,x])=>Math.abs(y)<=RAIL_BOX.height/2&&x-.006>=-RAIL_BOX.width/2));assert.equal(g.getIndex()!.count/3,54);
 let flipped=0;const corners=[-.5,.5].flatMap(x=>[-.5,.5].flatMap(y=>[-.5,.5].map(z=>new THREE.Vector3(x,y,z))));
 for(const box of RIDGE_ROUTE.colliders){const own=new THREE.Matrix4().compose(new THREE.Vector3().fromArray(box.center as number[]),new THREE.Quaternion().setFromEuler(new THREE.Euler(box.pitch??0,box.yaw??0,0,'YXZ')),new THREE.Vector3().fromArray(box.size as number[]));
  const r=railMatrix(box);if(r.flipped)flipped++;const a=corners.map(c=>c.clone().applyMatrix4(own)),c2=corners.map(c=>c.clone().applyMatrix4(r.matrix));
  assert.ok(c2.every(p=>a.some(q=>q.distanceTo(p)<1e-6)),'the visual occupies exactly the collider');
  const face=new THREE.Vector3(-1,0,0).applyQuaternion(r.quaternion),p=projectRoad(RIDGE_ROUTE,r.center.x,r.center.z);assert.ok(face.x*(p.x-r.center.x)+face.z*(p.z-r.center.z)>0,'beam face toward the road')}
 assert.ok(flipped>0&&flipped<RIDGE_ROUTE.colliders.length);
 const t=railTerminalGeometry();t.computeBoundingBox();assert.ok(t.boundingBox!.max.z<=1e-9&&t.boundingBox!.min.z>=-.13&&t.boundingBox!.max.x<=.13&&t.boundingBox!.min.x>=-.13,'the end piece folds back inside the last box');
 const ends=railRunEnds(RIDGE_ROUTE.colliders);assert.equal(ends.length,8);const terms=railTerminalMatrices(RIDGE_ROUTE.colliders);assert.equal(terms.length,8);
 const presentation=readFileSync('src/ridge/presentation.ts','utf8');assert.ok(presentation.includes('new THREE.InstancedMesh(wBeamGeometry(),materials.rail,RIDGE_ROUTE.colliders.length)')&&presentation.includes("rails.name='Ridge_rails_EXACT_collision_boxes'"));
 assert.ok(readFileSync('src/presentation/surface-materials.ts','utf8').includes('|Ridge_rail_terminals|'),'terminals take the rails metal finish');
});

test('pass 6 delineators: the dark posts become delineators whose reflectors catch the headlights at night only',()=>{
 const g=delineatorGeometry();g.computeBoundingBox();assert.ok(g.boundingBox!.max.y<=1.13&&g.boundingBox!.min.y>=-.11);
 const parts=new Set(Array.from(g.getAttribute('dlPart').array));for(const k of[0,1,2,3])assert.ok(parts.has(k));
 const night=delineatorMaterial(true),day=delineatorMaterial(false),s=shaderOf(night.material);
 assert.ok(s.vertexShader.includes('dlBeam')&&s.fragmentShader.includes('totalEmissiveRadiance+=vDlGlow')&&(s.uniforms.dlNight as {value:number}).value===1);
 assert.equal((shaderOf(day.material).uniforms.dlNight as {value:number}).value,0,'no glow by day');assert.ok(REFLECTOR_GAIN>1&&REFLECTOR_GAIN<4);
 const presentation=readFileSync('src/ridge/presentation.ts','utf8');assert.ok(presentation.includes('for(let s=450;s<3140;s+=12)')&&presentation.includes('delineatorGeometry(),delineator.material,posts.length'),'same stations as the old posts, one draw');
 assert.ok(readFileSync('src/express.ts','utf8').includes('presentation.update(p,t,pipeline.quality,motionReduced(),camera)'),'the camera reaches the reflectors');
 assert.ok(presentation.includes('if(dressing)groundMeshes.push(...dressing.meshes)')&&presentation.includes('if(dressing)casters.push(...dressing.casters)'));
 assert.ok(plantMaterial(new THREE.Texture(),{rows:3,topAtZero:true}).material.customProgramCacheKey().includes('top'));
});
