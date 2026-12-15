import {skinGate,skinBuyReady} from './characterProgress';
import {SKINS,Skin} from './catalog';
import type {State} from './engine';
// Original provisional mastery table. Base prices and art remain unchanged.
export const MAX_SKIN_LEVEL=5;
export function skinLevel(s:State,skin:Skin){return skin==='DEFAULT'?1:(s.skinLevels?.[skin]??1);}
export function skinUpgradeQuote(s:State,skin:Skin){const level=skinLevel(s,skin);if(skin==='DEFAULT'||level>=MAX_SKIN_LEVEL)return null;return {level:level+1,castle:5*level,gold:Math.ceil(SKINS[skin][0]*0.02*level),material:2*level};}
export function skinValues(s:State,skin:Skin){const [price,...base]=SKINS[skin];const level=skinLevel(s,skin);return {price,level,bonus:base.map(v=>v>0?v+level-1:0)};}
export function decorations(s:State){return (Object.keys(SKINS) as Skin[]).map(skin=>({id:skin,...skinValues(s,skin),owned:s.skins.includes(skin),active:s.activeSkin===skin,gate:skinGate(s,skin),canBuy:!s.skins.includes(skin)&&skinBuyReady(s,skin),next:skinUpgradeQuote(s,skin)}));}
