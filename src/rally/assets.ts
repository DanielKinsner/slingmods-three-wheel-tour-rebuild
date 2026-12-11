import {artUrl} from '../game/loading-art';
export const RALLY_KIT=['redstone-0','redstone-1','redstone-2','ponderosa-0','ponderosa-1','deadwood','log-stack','marshal-hut','quarry-gantry'];
export const RALLY_TEXTURES=['canyon-dirt-baseColor','canyon-dirt-normal','gravel-shoulder-baseColor','shaded-soil-baseColor','leaf-litter-normal','rocks-baseColor'];
/** The far mesas' own forms (graphics pass 7), one node per redstone variant. */
export const RALLY_MESAS='/assets/rally/redstone-mesas.glb';
export const rallyAssetURLs=()=>[...RALLY_KIT.map(id=>'/assets/rally/'+id+'.glb'),RALLY_MESAS,artUrl('rally')];
