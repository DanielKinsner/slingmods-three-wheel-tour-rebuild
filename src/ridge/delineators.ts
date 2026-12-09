import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Smoky Ridge delineators (graphics pass 6): the dark box posts become white delineators on the rail posts, with a
 * white retroreflector facing approaching cars and a red one behind, which catch the headlights at blue hour.
 */
// Delineators: the old dark posts (every 12 m, at the joints of every other rail) become white delineator caps on the
// rail posts, standing 16 cm above the beam, with a white retroreflector facing approaching cars and a red one behind.
// ---------------------------------------------------------------------------------------------------------------------
/** Parts: 0 white body, 1 black band, 2 white reflector (faces -z, toward approaching cars), 3 red reflector (+z). Metres,
 *  from 10 cm below the ground to 1.12 m, local z along the road: where a rail post stands it hides behind it and the beam
 *  and shows 16 cm above them; at a run's open end it stands on its own. */
export function delineatorGeometry(){
 const part=(g:THREE.BufferGeometry,k:number)=>{g.setAttribute('dlPart',new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k),1));return g};
 const body=part(new THREE.BoxGeometry(.06,1.16,.1).translate(0,.48,0),0),band=part(new THREE.BoxGeometry(.062,.06,.102).translate(0,1.09,0),1);
 const white=part(new THREE.PlaneGeometry(.046,.11).rotateY(Math.PI).translate(0,.985,-.0515),2),red=part(new THREE.PlaneGeometry(.046,.11).translate(0,.985,.0515),3);
 const g=mergeGeometries([body,band,white,red])!;for(const x of[body,band,white,red])x.dispose();return g;
}
/** Reflector gain: a reflector straight down the headlights at 10 m reads about 2.6 (just past the bloom knee); it falls
 *  off with distance and angle, and is zero by day and outside the beam. */
export const REFLECTOR_GAIN=2.6;
export function delineatorMaterial(night:boolean){
 const camera={value:new THREE.Vector3()},forward={value:new THREE.Vector3(0,0,-1)},lit={value:night?1:0};
 const m=new THREE.MeshStandardMaterial({name:'Ridge_delineator',color:0xffffff,roughness:.55,metalness:0});
 m.onBeforeCompile=shader=>{Object.assign(shader.uniforms,{dlCamera:camera,dlForward:forward,dlNight:lit});
  shader.vertexShader='attribute float dlPart;uniform vec3 dlCamera;uniform vec3 dlForward;uniform float dlNight;varying float vDlPart;varying float vDlGlow;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
   vDlPart=dlPart;vec3 dlWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vec3 dlNormal=normalize(mat3(modelMatrix*instanceMatrix)*objectNormal);
   vec3 dlTo=dlCamera-dlWorld;float dlDist=length(dlTo);dlTo/=max(dlDist,1e-3);
   float dlBeam=smoothstep(.86,.985,dot(dlForward,-dlTo));vDlGlow=dlNight*step(1.5,dlPart)*pow(max(0.,dot(dlNormal,dlTo)),2.)*dlBeam/(1.+dlDist*dlDist/900.);`);
  shader.fragmentShader='varying float vDlPart;varying float vDlGlow;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   diffuseColor.rgb*=vDlPart<.5?vec3(.78,.78,.74):vDlPart<1.5?vec3(.03):vDlPart<2.5?vec3(.85,.82,.7):vec3(.6,.04,.03);`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
   totalEmissiveRadiance+=vDlGlow*(vDlPart<2.5?vec3(1.,.9,.72):vec3(1.,.06,.03))*${REFLECTOR_GAIN.toFixed(2)};`);
 };
 m.customProgramCacheKey=()=>'ridge-delineator-v1';
 return{material:m,camera,forward};
}

