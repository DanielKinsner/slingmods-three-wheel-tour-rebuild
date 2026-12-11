import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {rallyBasinGeometry,rallyPlacements,rallyKitObstacles,rallyScenicHeight} from '../src/rally/layout';
import {planRallyVegetation} from '../src/rally/vegetation';

const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
/**
 * What loadRallyPresentation hands the physics, recorded at 5470e7b (before pass 7) by running it in a browser
 * (.tools/graphics/rallypin.mjs): SHA-256 of JSON.stringify of each array. Node's V8 differs from the browser's in the
 * last bit of some Math results (at most 1.1e-13 m here), so the obstacle hash in Node is its own; numbers rounded to
 * 10 significant digits hash the same in both engines, and that is the cross-engine pin.
 */
export const RALLY_PHYSICS_5470E7B={browser:{support:'10f7bc3b81fab5ad7bbb55aace08db55d233876e50f8f6fc237bf05ed56ccad6',obstacles:'10d59039a75d3d8c11e247a22bb3f008aea1d1cc0f86477862b814f4694ab278'},
 node:{support:'10f7bc3b81fab5ad7bbb55aace08db55d233876e50f8f6fc237bf05ed56ccad6',obstacles:'09f59e329f0909853a0e0ce03b1f163d30f9565299f93e17f23100162656e4fe'},
 rounded:{support:'6257b1ae73dce541cf7ce3a0a63cd66078131c3ca19286fe8e9d5edbd4b1da7a',obstacles:'c666b71ac70b41d7f2f217df903549305485c8fdc001a5a45fa8e9c37f61cf3c'},
 supportVertices:198147,supportIndices:393216,obstacleCount:1769};
const rounded=(x:unknown)=>JSON.stringify(x,(_k,v)=>typeof v==='number'?+v.toPrecision(10):v);
export function rallyPhysics(){
 const basin=rallyBasinGeometry(),support={vertices:Array.from(basin.getAttribute('position').array),indices:Array.from(basin.index!.array)};
 const obstacles=[...rallyKitObstacles(rallyPlacements()),...planRallyVegetation(rallyScenicHeight).obstacles];
 return{support,obstacles};
}

test('pass 7 physics: Redstone support and obstacles are byte-identical to 5470e7b (recorded in a browser before any change)',()=>{
 const {support,obstacles}=rallyPhysics(),pin=RALLY_PHYSICS_5470E7B;
 assert.equal(support.vertices.length,pin.supportVertices);assert.equal(support.indices.length,pin.supportIndices);assert.equal(obstacles.length,pin.obstacleCount);
 assert.equal(sha(JSON.stringify(support)),pin.node.support,'support, exact');assert.equal(sha(JSON.stringify(obstacles)),pin.node.obstacles,'obstacles, exact in Node');
 assert.equal(sha(rounded(support)),pin.rounded.support,'support, as recorded in the browser');assert.equal(sha(rounded(obstacles)),pin.rounded.obstacles,'obstacles, as recorded in the browser');
 const rally=readFileSync('src/rally/presentation.ts','utf8');
 assert.ok(rally.includes('const placements=rallyPlacements();')&&rally.includes('const obstacles:CourseBox[]=rallyKitObstacles(placements);')&&rally.includes('obstacles.push(...vegetation.obstacles);'),'the race gets exactly these arrays');
 assert.ok(rally.includes("const support={vertices:Array.from(basinGeo.getAttribute('position').array),indices:Array.from(basinGeo.index!.array)};")&&rally.includes('basinGeo=rallyBasinGeometry()'));
 const vegetation=readFileSync('src/rally/vegetation.ts','utf8');assert.ok(vegetation.includes('const {trees,cover,obstacles}=planRallyVegetation(ground)'));
});
