// Separate fictional kingdoms, each with 16 internal regions. Demo-only catalog.
import type {State} from './engine';
export const KINGDOMS=[{id:'demo-realm-1',number:1,capacity:500},{id:'demo-realm-2',number:2,capacity:500},{id:'demo-realm-3',number:3,capacity:500}] as const;
export const FIRST_KINGDOM=KINGDOMS[0].id;
export const MAX_KINGDOMS=32;
export type KingdomId=`demo-realm-${number}`;
// Syntax only; shared operations separately check that the registry contains the realm.
export const validKingdom=(v:unknown):v is KingdomId=>typeof v==='string'&&/^demo-realm-[1-9][0-9]?$/.test(v)&&Number(v.slice(11))<=MAX_KINGDOMS;
export const FREE_TRANSFER_LEVEL=5,RELOCATION_COOLDOWN=86400000;
export type KingdomResidence={id:KingdomId;freeUsed:boolean;assignedAtMs:number;lastTransferAtMs:number|null;lastRelocateAtMs:number|null};
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const fail=(reason:string):never=>{throw Error('KINGDOM_'+reason);};
export function residenceId(s:Partial<State>|undefined):KingdomId{
 const id=s?.kingdom?.id??s?.home?.realm??FIRST_KINGDOM;
 if(!validKingdom(id)||s?.home&&s.home.realm!==id)return fail('RESIDENCE_INTEGRITY');return id;
}
export function residence(s:State,now:number):KingdomResidence{return s.kingdom??{id:residenceId(s),freeUsed:false,assignedAtMs:now,lastTransferAtMs:null,lastRelocateAtMs:null};}
export function checkResidence(s:State){
 const id=residenceId(s),k=s.kingdom;if(k===undefined)return;
 if(!k||typeof k!=='object'||Array.isArray(k)||Object.keys(k).length!==5||!['id','freeUsed','assignedAtMs','lastTransferAtMs','lastRelocateAtMs'].every(x=>Object.hasOwn(k,x))||k.id!==id||typeof k.freeUsed!=='boolean'||!int(k.assignedAtMs)||!(k.lastTransferAtMs===null||int(k.lastTransferAtMs)&&k.lastTransferAtMs>=k.assignedAtMs)||!(k.lastRelocateAtMs===null||int(k.lastRelocateAtMs)&&k.lastRelocateAtMs>=k.assignedAtMs)||k.freeUsed!==(k.lastTransferAtMs!==null))return fail('RESIDENCE_INTEGRITY');
}
export function chooseKingdom(counts:Record<string,number>):KingdomId{
 for(const k of KINGDOMS){const n=counts[k.id];if(!int(n))return fail('POPULATION_INTEGRITY');if(n<k.capacity)return k.id;}return fail('CAPACITY');
}
export function moveBlockers(s:State,member:boolean,palaceEnrolled:boolean,now:number,kind:'TRANSFER'|'RELOCATE'){
 const r=residence(s,now),out:string[]=[];
 if(!s.home)out.push('JOIN_WORLD_REQUIRED');
 if(s.jobs.length||s.standingGarrison||s.supportDuty||s.incomingSupports?.length||s.rallyDuty||s.cityMarch||s.landDuty||s.palaceDuty||s.wildlife?.active||s.frontier?.active||s.trials?.active||(s.extraExpeditions?.length??0)||s.expedition)out.push('KINGDOM_ACTIVE_WORK');
 if(kind==='TRANSFER'){
  if(s.buildings.CASTLE!==FREE_TRANSFER_LEVEL||r.freeUsed)out.push('KINGDOM_FREE_TRANSFER_UNAVAILABLE');
  if(member)out.push('KINGDOM_ALLIANCE_MEMBER');
  if(palaceEnrolled)out.push('KINGDOM_PALACE_ENROLLED');
  if(s.exchange?.open.length)out.push('KINGDOM_ESCROW_OPEN');
  if(Object.values(s.frontier?.regions??{}).some(r=>r.earned.some(e=>!e.claimed))||Object.values(s.province?.entries??{}).some(e=>e.claimedAtMs===null)||Object.entries(s.activities?.occasions?.earned??{}).some(([k,v])=>v>(s.activities?.occasions?.claimed[k]??0)))out.push('KINGDOM_UNCLAIMED_REWARDS');
 }else if(r.lastRelocateAtMs!==null&&now<r.lastRelocateAtMs+RELOCATION_COOLDOWN)out.push('KINGDOM_RELOCATE_COOLDOWN');
 return out;
}
export function transferResidence(s:State,to:KingdomId,now:number){
 const prior=residence(s,now);if(prior.id===to||!validKingdom(to))return fail('DESTINATION');
 if(s.buildings.CASTLE!==FREE_TRANSFER_LEVEL||prior.freeUsed)return fail('FREE_TRANSFER_UNAVAILABLE');
 return {...prior,id:to,freeUsed:true,lastTransferAtMs:now,lastRelocateAtMs:null};
}
// A kingdom's infrastructure and cooperative records remain attached to the source kingdom.
// Portable city, inventory, heroes, troops, research, cumulative activities and personal claims remain.
export function detachRegional(s:State){
 const bound={...(s.frontier?{frontier:s.frontier}:{}),...(s.logistics?{logistics:s.logistics}:{}),...(s.province?{province:s.province}:{}),...(s.activities?.allianceCharter?{allianceCharter:s.activities.allianceCharter}:{}),...(s.activities?.occasions?{occasions:s.activities.occasions}:{}),...(s.palacePrizes?{palacePrizes:s.palacePrizes}:{})};
 delete s.frontier;delete s.logistics;delete s.province;
 if(s.activities){delete s.activities.allianceCharter;delete s.activities.occasions;}
 delete s.palacePrizes;
 // Route/mission history references the previous map and is archived, not interpreted in the new one.
 const journeys={...(s.expeditionHistory?{expeditionHistory:s.expeditionHistory}:{}),...(s.lastExpedition?{lastExpedition:s.lastExpedition}:{})};
 delete s.expeditionHistory;delete s.lastExpedition;
 return {...bound,...journeys};
}
export function kingdomCatalog(){return {kingdoms:KINGDOMS,regionsPerKingdom:16,freeTransferCastle:FREE_TRANSFER_LEVEL,freeTransferUses:1,relocationCooldownMs:RELOCATION_COOLDOWN,paidTransferEnabled:false};}
