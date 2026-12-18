import {corpsTerms} from './warProperties';
// Standing home garrison: a reservation of existing game units, not a second pool.
import type {State} from './engine';
import {formationCapacity,formationSummary,getFormation} from './formations';
import {marchSlotBusy,hasIncoming,cityDuties,MARCH_RULES} from './cityMarch';
import {adventureState} from './adventures';
import {trials} from './trials';
import {frontier} from './frontier';
export type StandingGarrison={slot:number;hero:number;units:Record<string,number>;assignedAtMs:number};
type DefenseDuty={slot:number;hero:number;units:Record<string,number>;wounded:Record<string,number>;standingSince?:number;role:string};
export const GARRISON_ACTIONS=['STATION_CITY_GARRISON','REPLENISH_CITY_GARRISON','RELEASE_CITY_GARRISON'] as const;
const count=(units:Record<string,number>)=>Object.values(units).reduce((n,v)=>n+v,0);
export const stationedCount=(s:State)=>count(s.standingGarrison?.units??{});
export const stationedBusy=(s:State,slot:number,hero:number)=>!!s.standingGarrison&&(slot>0&&s.standingGarrison.slot===slot||hero>0&&s.standingGarrison.hero===hero);
const fail=(code:string):never=>{throw Error(code);};
function reserve(s:State,units:Record<string,number>){
 for(const [k,n] of Object.entries(units))if(!s.troops[k]||s.troops[k].available<n)fail('GARRISON_RESERVATION_INTEGRITY');
 for(const [k,n] of Object.entries(units))s.troops[k].available-=n;
}
export function stationQuote(s:State,slot:number){
 const f=formationSummary(s,slot),blockers:string[]=[];
 if(!s.home||s.buildings.CASTLE<MARCH_RULES.castle)blockers.push('MARCH_CASTLE_REQUIRED');
 if(s.standingGarrison)blockers.push('GARRISON_ALREADY_STATIONED');
 if(hasIncoming(s)||s.rallyDuty?.role==='DEFENDER')blockers.push('MARCH_PARTY_BUSY');
 if(!f.ready||f.count<MARCH_RULES.minUnits||!f.hero)blockers.push('FORMATION_NOT_READY');
 if(marchSlotBusy(s,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 return {slot,count:f.count,hero:f.hero,eligible:!blockers.length,blockers};
}
export function stationGarrison(s:State,slot:number,now:number){
 const q=stationQuote(s,slot);if(!q.eligible)fail(q.blockers[0]);
 const units={...getFormation(s,slot).units};reserve(s,units);s.cityGarrison=slot;s.standingGarrison={slot,hero:q.hero,units,assignedAtMs:now};
}
export function replenishQuote(s:State){
 const g=s.standingGarrison;if(!g)return {units:{},count:0,target:0,missing:0,eligible:false};
 const f=getFormation(s,g.slot),units:Record<string,number>={};let room=formationCapacity(s)-stationedCount(s);
 for(const [k,n] of Object.entries(f.units).sort(([a],[b])=>a.localeCompare(b))){
  const amount=Math.min(room,Math.max(0,n-(g.units[k]??0)),s.troops[k]?.available??0);
  if(amount>0){units[k]=amount;room-=amount;}
 }
 return {units,count:count(units),target:count(f.units),missing:Math.max(0,count(f.units)-stationedCount(s)),eligible:count(units)>0&&!hasIncoming(s)&&s.rallyDuty?.role!=='DEFENDER'};
}
export function replenishGarrison(s:State){
 const g=s.standingGarrison,q=replenishQuote(s);if(!g||!q.eligible) return fail('GARRISON_REPLENISH_UNAVAILABLE');
 reserve(s,q.units);for(const [k,n] of Object.entries(q.units))g.units[k]=(g.units[k]??0)+n;return q.count;
}
export function releaseGarrison(s:State){
 const g=s.standingGarrison;if(!g||hasIncoming(s)||s.rallyDuty?.role==='DEFENDER')return fail('GARRISON_RELEASE_UNAVAILABLE');
 for(const [k,n] of Object.entries(g.units))s.troops[k].available+=n;delete s.standingGarrison;
 // Deliberately leave the chosen ordinary garrison slot unchanged.
}
export function reserveDefense(s:State){
 const standing=s.standingGarrison;if(standing){delete s.standingGarrison;return {slot:standing.slot,hero:standing.hero,units:{...standing.units},standingSince:standing.assignedAtMs};}
 const slot=s.cityGarrison??1,f=getFormation(s,slot),ready=slot>0&&formationSummary(s,slot).ready&&!!f.hero&&!marchSlotBusy(s,slot,f.hero);
 const units=ready?{...f.units}:{},hero=ready?f.hero:0;reserve(s,units);return {slot:ready?slot:0,hero,units};
}
export function restoreStanding(s:State,t:DefenseDuty){
 if(t.standingSince===undefined)return false;
 if(t.role!=='DEFENDER'||s.standingGarrison||s.cityGarrison!==t.slot)fail('GARRISON_PAIR_INTEGRITY');
 const units:Record<string,number>={};
 for(const [k,n] of Object.entries(t.units)){const w=t.wounded[k]??0;s.troops[k].wounded+=w;if(n>w)units[k]=n-w;}
 if(count(units))s.standingGarrison={slot:t.slot,hero:t.hero,units,assignedAtMs:t.standingSince};
 return true;
}
export function checkStandingDuty(s:State,t:DefenseDuty,at:number){
 if(t.standingSince===undefined)return;
 if(t.role!=='DEFENDER'||s.standingGarrison||s.cityGarrison!==t.slot||!Number.isSafeInteger(t.standingSince)||t.standingSince<0||t.standingSince>at||t.slot<1||t.hero<1)fail('GARRISON_PAIR_INTEGRITY');
 const f=getFormation(s,t.slot);if(f.hero!==t.hero||Object.entries(t.units).some(([k,n])=>n>(f.units[k]??0)))fail('GARRISON_PAIR_INTEGRITY');
}
export function checkStandingGarrison(s:State){
 const g=s.standingGarrison;if(g===undefined)return;
 if(!g||Array.isArray(g)||typeof g!=='object'||Object.keys(g).length!==4||!s.home||s.buildings.CASTLE<MARCH_RULES.castle||!Number.isSafeInteger(g.slot)||g.slot<1||g.slot>3||s.cityGarrison!==g.slot||!Number.isSafeInteger(g.hero)||g.hero<1||g.hero>10||!s.heroes[String(g.hero)]?.unlocked||!Number.isSafeInteger(g.assignedAtMs)||g.assignedAtMs<0||!g.units||typeof g.units!=='object'||Array.isArray(g.units))fail('GARRISON_STATE_INTEGRITY');
 const f=getFormation(s,g.slot);
 if(f.hero!==g.hero||count(g.units)<1||count(g.units)>formationCapacity(s)||Object.entries(g.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!s.troops[k]||!Number.isSafeInteger(n)||n<1||n>(f.units[k]??0)))fail('GARRISON_STATE_INTEGRITY');
 if(hasIncoming(s)||s.rallyDuty?.role==='DEFENDER'||[...cityDuties(s),s.rallyDuty,s.supportDuty,s.landDuty,s.wildlife?.active,trials(s).active,frontier(s).active,...adventureState(s).active].some(t=>t&&(t.slot===g.slot||t.hero===g.hero)))fail('GARRISON_STATE_INTEGRITY');
}
export function garrisonView(s:State,now=s.production.atMs){
 const g=s.standingGarrison;
 const defense=cityDuties(s).find(t=>t.standingSince!==undefined)??(s.rallyDuty?.standingSince!==undefined?s.rallyDuty:undefined);
 return {active:g??null,committed:!!defense,stationed:stationedCount(s),defenseScore:g?corpsTerms(s,g.slot,now,g.units,g.hero).defenseScore:null,replenish:replenishQuote(s),options:[1,2,3].map(slot=>stationQuote(s,slot)),canRelease:!!g&&!hasIncoming(s)&&s.rallyDuty?.role!=='DEFENDER'};
}
