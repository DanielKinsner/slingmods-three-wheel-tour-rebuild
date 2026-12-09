import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {cardAtlasMips,drawGrassAtlas,GRASS_TILES} from '../src/presentation/harbor-ground-cover';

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

