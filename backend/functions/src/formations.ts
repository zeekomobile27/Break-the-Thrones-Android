import type { State } from './engine';
import { troopStats, heroStats } from './strategy';
import type { Troop } from './catalog';
// Presets are fictional game templates, not reserved units or a launched expedition.
export type Formation={hero:number;units:Record<string,number>};
export const formationCapacity=(s:State)=>Math.min(10000,200+s.buildings.CASTLE*100+s.commander.level*20+s.research.TRAINING*50);
export const getFormation=(s:State,slot:number):Formation=>s.formations?.[String(slot)]??{hero:0,units:{}};
export function formationSummary(s:State,slot:number){const f=getFormation(s,slot);const units=Object.entries(f.units).map(([key,count])=>{const [troop,tier]=key.split(':');return {key,troop,tier:Number(tier),count,available:s.troops[key]?.available??0,power:troopStats(troop as Troop,Number(tier)).power*count};});const count=units.reduce((n,u)=>n+u.count,0),capacity=formationCapacity(s);return {slot,hero:f.hero,units,count,capacity,power:units.reduce((n,u)=>n+u.power,0),ready:count>0&&count<=capacity&&units.every(u=>u.count<=u.available)&&(!f.hero||!!heroStats(s,f.hero))};}
