/** URL lists only (no renderer imports), so the showroom can warm these downloads without pulling in the loaders. */
const P11='/assets/p11/';
export const BASIS_TRANSCODER_URLS=['/assets/basis/basis_transcoder.js','/assets/basis/basis_transcoder.wasm'];
/** Only requested by wet looks. */
export const PUDDLE_MASK_URL=P11+'race-asphalt/puddle-mask.ktx2';
export const HARBOR_WATER_URLS={swell:P11+'harbor-water/swell-normal.ktx2',chop:P11+'harbor-water/chop-normal.ktx2',foam:P11+'harbor-water/foam.ktx2'} as const;
export const RACE_ASPHALT_URLS=['track-4m-baseColor','dry-4m-normal','dry-4m-ORM','detail-normal'].map(n=>P11+'race-asphalt/'+n+'.ktx2');
export const ROAD_DECAL_URLS=[...['baseColor','normal','ORM'].map(n=>P11+'road-decals/'+n+'.ktx2'),P11+'road-decals/atlas.json'];
export const TRACKSIDE_KIT=P11+'trackside-props/';
/** Runtime derivatives retain exact geometry and omit the unused source PNG bindings. */
export const sceneryGeometryURL=(source:string)=>source.replace('/assets/p11/','/assets/runtime-scenery/');
export const tracksideAssetURLs=(props:readonly string[])=>[...props.flatMap(p=>[0,1,2].map(l=>sceneryGeometryURL(`${TRACKSIDE_KIT}${p}-lod${l}.glb`))),...['trim-baseColor','trim-normal','trim-ORM','chain-link'].map(n=>TRACKSIDE_KIT+n+'.ktx2')];
export const EXPRESS_PROPS=['armco-straight','jersey-red-white','catch-fence','streetlight','distance-150','distance-100','distance-50']as const;
export const HARBOR_PROPS=['catch-fence','distance-150','distance-100','distance-50']as const;
/** Everything Phase 1 adds to a flat harbour-side route. */
/** Harbor and Express tree line (graphics pass 5): the existing P11 eucalyptus imposter atlas. */
export const TREE_LINE_ATLAS=P11+'ridge-trees/eucalyptus-imposter-baseColor.ktx2';
/** Grove trees near the road (graphics pass 5b): eucalyptus LOD1/LOD2 geometry and the half-size leaf atlas. */
export const TREE_LINE_MESH_URLS={lods:[1,2].map(l=>sceneryGeometryURL(P11+'ridge-trees/eucalyptus-lod'+l+'.glb')),leaves:P11+'ridge-trees/eucalyptus-leaves-baseColor.half.ktx2'};
export const speedDressingURLs=(route:'express'|'harbor')=>[...BASIS_TRANSCODER_URLS,TREE_LINE_ATLAS,...TREE_LINE_MESH_URLS.lods,TREE_LINE_MESH_URLS.leaves,...RACE_ASPHALT_URLS,PUDDLE_MASK_URL,...ROAD_DECAL_URLS,...tracksideAssetURLs(route==='express'?EXPRESS_PROPS:HARBOR_PROPS),...(route==='harbor'?Object.values(HARBOR_WATER_URLS):[])];
