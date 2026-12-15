import {HERO_SHARDS, SKINS, type Skin} from './catalog';
import {contribution, realmLevel} from './realm';
import type {State} from './engine';
// Fixed progression thresholds for all players. Personal realm is preview-only.
const HERO_CASTLE=[1,1,1,8,12,16,22,26,18,30];
const HERO_REALM=[1,1,1,5,8,12,20,24,15,30];
const STAR_LEVEL=[1,10,20,35,50];
const STAR_CASTLE=[1,5,10,15,20];
const GEAR_CASTLE=[1,5,15,20];
const GEAR_REALM=[1,3,10,15];
const FORGE=[1,2,4,6];
const SKIN_CASTLE:Record<Skin,number>={DEFAULT:1,AMETHYST:1,EMERALD:8,INFERNO:12,LUNAR:18,COSMIC:25};
const SKIN_REALM:Record<Skin,number>={DEFAULT:1,AMETHYST:1,EMERALD:5,INFERNO:10,LUNAR:15,COSMIC:20};
export function progressionGate(s:State,castle:number,realm:number){const currentCastle=s.buildings.CASTLE,currentRealm=realmLevel(contribution(s));return {castle,realm,currentCastle,currentRealm,met:currentCastle>=castle&&currentRealm>=realm};}
export function heroGate(s:State,id:number){return progressionGate(s,HERO_CASTLE[id-1],HERO_REALM[id-1]);}
export function heroLevelCap(s:State,id:number){const h=s.heroes[String(id)];return Math.min(100,Math.max(10,s.buildings.CASTLE*4),20*Math.max(1,h.stars));}
export function starTerms(s:State,id:number){const h=s.heroes[String(id)],index=h.stars-1;if(index<0||index>=5)return null;const level=STAR_LEVEL[index],castle=STAR_CASTLE[index],shards=HERO_SHARDS[id-1]*h.stars;return {level,castle,shards,met:h.level>=level&&s.buildings.CASTLE>=castle&&h.shards>=shards};}
export function skillTerms(s:State,id:number){const h=s.heroes[String(id)];if(h.skill>=10)return null;const level=5*(h.skill+1),stars=Math.max(1,Math.ceil((h.skill+1)/2)),gold=1000*(h.skill+1);return {level,stars,gold,met:h.level>=level&&h.stars>=stars&&s.resources.gold>=gold};}
export function gearGate(s:State,id:number){return progressionGate(s,GEAR_CASTLE[id-1],GEAR_REALM[id-1]);}
export function gearForgeMaterials(id:number){return FORGE[id-1];}
export function gearLevelCap(s:State){return Math.min(100,Math.max(10,s.buildings.CASTLE*4));}
export function gearRefineTerms(s:State,id:number){const w=s.weapons[String(id)],r=w.refine??0;if(r>=10)return null;const level=1+r*5,material=1+Math.floor(r/2);return {level,material,met:w.level>=level&&s.inventory.REFINE_MATERIAL>=material};}
export function skinGate(s:State,skin:Skin){return progressionGate(s,SKIN_CASTLE[skin],SKIN_REALM[skin]);}
export function skinBuyReady(s:State,skin:Skin){return skinGate(s,skin).met&&s.resources.gold>=SKINS[skin][0];}
// Permanent, deterministic earned shard grants for heroes with no original castle milestone.
// No purchase, random draw, expiry, or client-defined reward amount.
export const HERO_HONORS={
 H9_I:{hero:9,castle:18,realm:15,research:8,branch:'ECONOMY',hazm:0,shards:60,previous:null},
 H9_II:{hero:9,castle:20,realm:17,research:12,branch:'ECONOMY',hazm:0,shards:80,previous:'H9_I'},
 H9_III:{hero:9,castle:22,realm:20,research:15,branch:'ECONOMY',hazm:0,shards:110,previous:'H9_II'},
 H10_I:{hero:10,castle:26,realm:23,research:15,branch:'CONSTRUCTION',hazm:0,shards:80,previous:null},
 H10_II:{hero:10,castle:30,realm:30,research:18,branch:'CONSTRUCTION',hazm:0,shards:120,previous:'H10_I'},
 H10_III:{hero:10,castle:30,realm:30,research:20,branch:'CONSTRUCTION',hazm:1,shards:150,previous:'H10_II'}
} as const;
export type HeroHonor=keyof typeof HERO_HONORS;
export function honorView(s:State,id:HeroHonor){const h=HERO_HONORS[id],gate=progressionGate(s,h.castle,h.realm),claimed=(s.heroHonors??[]).includes(id),previousMet=h.previous===null||(s.heroHonors??[]).includes(h.previous),currentResearch=s.research[h.branch],currentHazm=s.hazm?.CASTLE??0;return {id,...h,gate,claimed,previousMet,currentResearch,currentHazm,ready:!claimed&&previousMet&&gate.met&&currentResearch>=h.research&&currentHazm>=h.hazm};}
export function heroHonors(s:State,hero:number){return (Object.keys(HERO_HONORS) as HeroHonor[]).filter(id=>HERO_HONORS[id].hero===hero).map(id=>honorView(s,id));}
