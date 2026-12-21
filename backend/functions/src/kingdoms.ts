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
// One source for both the enforcement and the clearance dossier. Deadlines are
// indicative, not promises: a battle can change its return time or need settlement.
export type MobilityWork={kind:string;count:number;untilMs:number|null};
export function activeMobilityWork(s:State):MobilityWork[]{
 const rows:MobilityWork[]=[];
 const group=(kind:string,ends:(number|null)[])=>{if(ends.length)rows.push({kind,count:ends.length,untilMs:ends.includes(null)?null:Math.max(...ends as number[])});};
 for(const kind of new Set(s.jobs.map(j=>j.kind)))group('JOB_'+kind,s.jobs.filter(j=>j.kind===kind).map(j=>j.endsAtMs));
 group('CITY_MARCH',[...(s.cityMarch?[s.cityMarch]:[]),...(s.extraCityMarches??[])].map(d=>d.returnAtMs));
 group('GARRISON',s.standingGarrison?[null]:[]);
 group('SUPPORT_OUT',s.supportDuty?[s.supportDuty.returnAtMs]:[]);
 group('SUPPORT_IN',(s.incomingSupports??[]).map(()=>null));
 group('RALLY',s.rallyDuty?[s.rallyDuty.returnAtMs]:[]);
 group('LAND',s.landDuty?[s.landDuty.endsAtMs]:[]);
 group('PALACE',s.palaceDuty?[s.palaceDuty.returnAtMs]:[]);
 group('WILDLIFE',s.wildlife?.active?[s.wildlife.active.expiresAtMs]:[]);
 group('FRONTIER',s.frontier?.active?[s.frontier.active.endsAtMs]:[]);
 group('TRIAL',s.trials?.active?[s.trials.active.endsAtMs]:[]);
 group('CARAVAN',[...(s.expedition?[s.expedition]:[]),...(s.extraExpeditions??[])].map(d=>d.endsAtMs));
 return rows;
}
export function freeTransferStatus(s:State,now:number){
 return residence(s,now).freeUsed?'USED':s.buildings.CASTLE<=FREE_TRANSFER_LEVEL?'AVAILABLE':'EXPIRED';
}
export function regionalPending(s:State){
 return {frontier:Object.values(s.frontier?.regions??{}).reduce((n,r)=>n+r.earned.filter(e=>!e.claimed).length,0),
 province:Object.values(s.province?.entries??{}).filter(e=>e.claimedAtMs===null).length,
 occasions:Object.entries(s.activities?.occasions?.earned??{}).reduce((n,[k,v])=>n+Math.max(0,v-(s.activities?.occasions?.claimed[k]??0)),0),
 exchange:s.exchange?.open.length??0};
}
export function moveBlockers(s:State,member:boolean,palaceEnrolled:boolean,now:number,kind:'TRANSFER'|'RELOCATE'){
 const r=residence(s,now),out:string[]=[];
 if(!s.home)out.push('JOIN_WORLD_REQUIRED');
 if(activeMobilityWork(s).length)out.push('KINGDOM_ACTIVE_WORK');
 if(kind==='TRANSFER'){
  if(s.buildings.CASTLE>FREE_TRANSFER_LEVEL||r.freeUsed)out.push('KINGDOM_FREE_TRANSFER_UNAVAILABLE');
  if(member)out.push('KINGDOM_ALLIANCE_MEMBER');
  if(palaceEnrolled)out.push('KINGDOM_PALACE_ENROLLED');
  if(s.exchange?.open.length)out.push('KINGDOM_ESCROW_OPEN');
  const pending=regionalPending(s);if(pending.frontier||pending.province||pending.occasions)out.push('KINGDOM_UNCLAIMED_REWARDS');
 }else if(r.lastRelocateAtMs!==null&&now<r.lastRelocateAtMs+RELOCATION_COOLDOWN)out.push('KINGDOM_RELOCATE_COOLDOWN');
 return out;
}
export function transferResidence(s:State,to:KingdomId,now:number){
 const prior=residence(s,now);if(prior.id===to||!validKingdom(to))return fail('DESTINATION');
 if(s.buildings.CASTLE>FREE_TRANSFER_LEVEL||prior.freeUsed)return fail('FREE_TRANSFER_UNAVAILABLE');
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
export function kingdomCatalog(){return {kingdoms:KINGDOMS,regionsPerKingdom:16,freeTransferCastle:FREE_TRANSFER_LEVEL,freeTransferMinCastle:1,freeTransferUses:1,relocationCooldownMs:RELOCATION_COOLDOWN,paidTransferEnabled:false};}

// Counts are an explanation of the actual archive, not a new inventory transfer.
export function mobilityEffects(s:State){
 const regional=detachRegional(structuredClone(s));
 return {retained:['CITY','RESOURCES','TROOPS','HEROES','EQUIPMENT','RESEARCH','INVENTORY','SKINS'],
 archived:Object.keys(regional).sort(),availableTroops:Object.values(s.troops).reduce((n,t)=>n+t.available,0),
 woundedTroops:Object.values(s.troops).reduce((n,t)=>n+t.wounded,0),resources:{...s.resources}};
}
export type MobilityPoint={realm:KingdomId;x:number;y:number};
export type MobilityReceipt={kind:'TRANSFER'|'RELOCATE';from:MobilityPoint;to:MobilityPoint;atMs:number;revision:number};
export function checkedMobilityReceipt(raw:unknown,kind:MobilityReceipt['kind'],s:State,now:number):MobilityReceipt|null{
 if(raw===undefined)return null;
 const r=raw as MobilityReceipt,point=(p:MobilityPoint)=>p&&Object.keys(p).length===3&&validKingdom(p.realm)&&int(p.x)&&p.x<1000&&int(p.y)&&p.y<1000;
 const k=residence(s,now),at=kind==='TRANSFER'?k.lastTransferAtMs:k.lastRelocateAtMs;
 if(!r||Object.keys(r).length!==5||r.kind!==kind||!point(r.from)||!point(r.to)||!int(r.atMs)||r.atMs!==at||r.atMs>now||!int(r.revision)||r.revision>s.revision||r.to.realm!==k.id||(kind==='TRANSFER'?r.from.realm===r.to.realm:r.from.realm!==r.to.realm||r.from.x===r.to.x&&r.from.y===r.to.y))return fail('RECEIPT_INTEGRITY');
 return r;
}
// At most sixteen distinct probes. No random sampling, no disclosure of residents.
export function mobilityCandidates(x:number,y:number){
 const dirs=[[0,-1],[1,0],[0,1],[-1,0],[1,-1],[1,1],[-1,1],[-1,-1]];
 return [8,16].flatMap(d=>dirs.map(([dx,dy])=>({x:x+d*dx,y:y+d*dy,distance:d}))).filter(p=>p.x>=0&&p.x<1000&&p.y>=0&&p.y<1000);
}
