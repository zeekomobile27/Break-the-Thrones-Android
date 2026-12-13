// GDD v0.1: provisional, original demo balance. Stable Android identifiers retained.
export const RULESET='gdd-0.1-economy-demo';
export const BUILDINGS={CASTLE:[2500,2000,800,180],FARM_1:[800,500,100,90],MINE_1:[900,600,150,120],GOLD_1:[1100,850,200,150],BARRACKS_1:[1400,1000,250,150],BARRACKS_2:[1600,1200,300,180],HOSPITAL:[1000,800,200,120]} as const;
export const TROOPS={INFANTRY:[40,25,0,12,4],CAVALRY:[55,35,0,15,5],ARCHER:[45,30,0,13,4],SIEGE:[65,50,5,20,6]} as const;
export const HERO_SHARDS=[10,20,30,50,80,100,150,200,250,350] as const;
export const SKINS={DEFAULT:[0,0,0,0,0,0,0],AMETHYST:[2000000,5,5,0,0,0,0],EMERALD:[4000000,0,0,8,0,8,0],INFERNO:[6000000,0,0,0,0,0,10],LUNAR:[8000000,0,0,0,12,0,0],COSMIC:[10000000,0,15,15,15,5,0]} as const; // price, build, wheat, iron, gold, healing, cavalry
export const RESEARCH=['ECONOMY','CONSTRUCTION','TRAINING'] as const;
export const ITEMS={SPEED_5M:300000,SPEED_15M:900000,SPEED_30M:1800000,SPEED_1H:3600000,SPEED_2H:7200000,SPEED_8H:28800000,SHIELD_8H:28800000,SHIELD_24H:86400000,SHIELD_3D:259200000,SHIELD_7D:604800000,XP_BOOK:100,FORGE_MATERIAL:1} as const;
export type Building=keyof typeof BUILDINGS; export type Troop=keyof typeof TROOPS; export type Skin=keyof typeof SKINS; export type Research=typeof RESEARCH[number]; export type Item=keyof typeof ITEMS;
export function has<T extends object>(obj:T,key:unknown):key is Extract<keyof T,string>{return typeof key==='string'&&Object.prototype.hasOwnProperty.call(obj,key);}

export const HERO_RARITIES=["COMMON","COMMON","COMMON","RARE","RARE","RARE","LEGENDARY","LEGENDARY","EPIC","MYTHIC"] as const;
export const HERO_COST_MULT=[1,1,1,3,3,3,8,8,5,12] as const;
export const HERO_TIME_MULT=[1,1,1,2,2,2,4,4,3,5] as const;
export const WEAPON_COST_MULT=[3,3,8,8] as const;
export const WEAPON_TIME_MULT=[2,2,4,4] as const;
