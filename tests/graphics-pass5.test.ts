import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import type {CourseRoute} from '../src/course/environment';
import {BARRIER_PROFILE,jerseyBarrierGeometry,roadSideOf,barrierMaterial} from '../src/presentation/harbor-barriers';

const harbor=JSON.parse(readFileSync('public/assets/harbor/route.json','utf8')) as CourseRoute;
const shader=()=>({uniforms:{} as Record<string,unknown>,vertexShader:'void main(){\n#include <uv_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',fragmentShader:'void main(){\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <lights_fragment_begin>\n#include <aomap_fragment>\n#include <opaque_fragment>\n}'});

test('Harbor barriers: a jersey profile that stays inside each collision box and close to its faces',()=>{
 const boxes=harbor.colliders.filter(b=>b.id.startsWith('barrier'));assert.equal(boxes.length,248);
 assert.equal(BARRIER_PROFILE[0][0],.23,'the toe is the full collision width');assert.ok(BARRIER_PROFILE.every(([w],i)=>i===0||w<=BARRIER_PROFILE[i-1][0]),'never wider going up');
 for(const [i,box] of boxes.entries()){
  const g=jerseyBarrierGeometry(box,roadSideOf(box,harbor),i),p=g.getAttribute('position'),yaw=box.yaw??0,[cx,cy,cz]=box.center,[sx,sy,sz]=box.size;
  let deepest=0;
  for(let k=0;k<p.count;k++){
   const dx=p.getX(k)-cx,dz=p.getZ(k)-cz,u=dx*Math.cos(yaw)-dz*Math.sin(yaw),a=dx*Math.sin(yaw)+dz*Math.cos(yaw),y=p.getY(k)-(cy-sy/2);
   assert.ok(Math.abs(u)<=sx/2+1e-4&&Math.abs(a)<=sz/2+1e-4&&y>=-1e-6&&y<=sy+1e-6,'inside the collision box');
   deepest=Math.max(deepest,sx/2-Math.abs(u));
  }
  assert.ok(deepest<=.081,'no part sits more than 8 cm inside the box (5 cm on the sides, the top edge chamfer 8)');
  if(i===0)assert.equal(g.getIndex()!.count/3,42,'42 triangles a barrier (was 10)');
  g.dispose();
 }
});

test('Harbor barriers: drain slots, notches, stencils and tyre marks are shader detail on a clone of the concrete',()=>{
 const source=new THREE.MeshStandardMaterial({name:'Quality_Mineral_Stucco'}),m=barrierMaterial(source,new THREE.Texture()),s=shader();
 m.onBeforeCompile(s as never,undefined as never);
 assert.notEqual(m,source);assert.equal(source.onBeforeCompile,THREE.Material.prototype.onBeforeCompile,'buildings keep the shared concrete untouched');
 for(const k of['bhDrain','bhNotch','bhStencil','bhTyre','bhScuff','bhGroove'])assert.ok(s.fragmentShader.includes(k),k);
 assert.ok(s.vertexShader.includes('attribute vec4 barrier;')&&'barrierStencil' in s.uniforms);
 // The road side is the side nearer the centre line.
 const left=harbor.colliders.find(b=>b.id==='barrier-0--1')!,right=harbor.colliders.find(b=>b.id==='barrier-0-1')!;
 assert.equal(roadSideOf(left,harbor),-roadSideOf(right,harbor));
});
