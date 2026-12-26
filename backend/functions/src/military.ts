import {defenseReadiness} from './defenseReadiness';
import {promotionSources} from './modernization';
import {characterCommandView} from './characterCommand';
import {corpsCommandView} from './corpsCommand';
import {protectionView} from './warLoot';
import {hospitalView} from './hospital';
import {cityDuties} from './cityMarch';
import {warCorpsView} from './warProperties';
import {frontier} from './frontier';
import {trials} from './trials';
// Server-only personnel board. Game units are abstract counts; no client supplied outcomes.
import type {State,Resources,Job} from './engine';
import type {Troop} from './catalog';
import {camp,jobQueueBusy,troopBatchLimit,troopStats,troopWorkTerms} from './strategy';
import {promotionTerms,troopTierView} from './realm';
import {formationSummary} from './formations';
import {adventureState,journeyScore} from './adventures';
import {MILESTONES} from './rewards';

type Work='TRAIN'|'HEAL'|'PROMOTE';
const keys=['wheat','iron','gold'] as const;
const types=['INFANTRY','CAVALRY','ARCHER','SIEGE'] as const;
function affordability(s:State,c:Resources){return Math.min(10000,...keys.map(k=>c[k]===0?10000:Math.floor(s.resources[k]/c[k])));}
function option(s:State,kind:Work,target:string,limit:number,stock:number,unit:{cost:Resources;durationMs:number},unlocked:boolean){
 const queue=jobQueueBusy(s,kind,target),affordable=affordability(s,unit.cost);
 const max=unlocked&&!queue?Math.min(limit,stock,affordable):0;
 const blockers:string[]=[];
 if(!unlocked)blockers.push('TIER_LOCKED');
 if(queue)blockers.push('QUEUE_BUSY');
 if(stock===0)blockers.push(kind==='TRAIN'?'CAMP_CAPACITY':kind==='HEAL'?'NOT_ENOUGH_WOUNDED':'NOT_ENOUGH_AVAILABLE');
 if(affordable===0)blockers.push('INSUFFICIENT_RESOURCES');
 return {limit,stock,affordable,max,costPerUnit:unit.cost,baseMsPerUnit:unit.durationMs,blockers,eligible:max>0};
}
type Ledger={stationed:number;available:number;wounded:number;training:number;healing:number;promoting:number;away:number};
const zero=():Ledger=>({stationed:0,available:0,wounded:0,training:0,healing:0,promoting:0,away:0});
const personnelJobs=new Set<Job['kind']>(['TRAIN','HEAL','HEAL_GROUP','PROMOTE']);
export function militaryView(s:State,now:number){
 const capacity=camp(s,now),journeys=[...adventureState(s).active,...(trials(s).active?[trials(s).active!]:[]),...(frontier(s).active?[frontier(s).active!]:[]),...(s.wildlife?.active?[s.wildlife.active]:[]),...(s.landDuty?[s.landDuty]:[]),...(s.palaceDuty?[s.palaceDuty]:[]),...cityDuties(s),...(s.rallyDuty?[s.rallyDuty]:[]),...(s.supportDuty?[s.supportDuty]:[])],totals=zero();
 const tiers=types.flatMap(troop=>Array.from({length:10},(_,i)=>{
  const tier=i+1,key=`${troop}:${tier}`,stack=s.troops[key],counts=zero();
  counts.available=stack?.available??0;counts.wounded=stack?.wounded??0;counts.stationed=s.standingGarrison?.units[key]??0;
  for(const j of s.jobs){
   if(j.kind==='TRAIN'&&j.target===key)counts.training+=j.amount;
   if(j.kind==='HEAL'&&j.target===key)counts.healing+=j.amount;if(j.kind==='HEAL_GROUP')counts.healing+=j.treatment?.[key]??0;
   if(j.kind==='PROMOTE')counts.promoting+=promotionSources(j)[key]??0;
  }
  for(const journey of journeys)counts.away+=journey.units[key]??0;
  for(const field of Object.keys(counts) as (keyof Ledger)[])totals[field]+=counts[field];
  const gate=troopTierView(s,troop,tier),stats=troopStats(troop,tier);
  const train=option(s,'TRAIN',key,troopBatchLimit(s,troop,'TRAIN'),capacity.free,troopWorkTerms(troop,tier,1,false),gate.unlocked);
  // Retain healing for legacy tiers even if the new training gate is locked.
  const heal=option(s,'HEAL',key,troopBatchLimit(s,troop,'HEAL'),counts.wounded,troopWorkTerms(troop,tier,1,true),true);
  const promotions=troop==='SIEGE'||counts.available===0?[]:Array.from({length:10-tier},(_,i)=>{
   const toTier=tier+i+1,target=`${troop}:${toTier}`,next=troopTierView(s,troop,toTier);
   return {toTier,requiredNormal:next.requiredNormal,requiredHazm:next.requiredHazm,...option(s,'PROMOTE',target,troopBatchLimit(s,troop,'PROMOTE'),counts.available,promotionTerms(troop,tier,toTier,1),next.unlocked)};
  });
  return {key,troop,...gate,stats,counts,train,heal,promotions};
 })).filter(r=>r.troop!=='SIEGE'||Object.values(r.counts).some(n=>n>0));
 const occupied=totals.available+totals.wounded+totals.healing+totals.promoting+totals.away+totals.stationed,reserved=totals.training;
 if(occupied!==capacity.occupied||reserved!==capacity.reserved||!Number.isSafeInteger(occupied+reserved))throw Error('MILITARY_LEDGER_INTEGRITY');
 const formations=[1,2,3].map(slot=>{
  const f=formationSummary(s,slot),away=journeys.some(j=>j.slot===slot)||s.standingGarrison?.slot===slot,heroAway=f.hero>0&&(journeys.some(j=>j.hero===f.hero)||s.standingGarrison?.hero===f.hero);
  const blockers:string[]=[];
  if(f.count===0)blockers.push('EMPTY_FORMATION');
  if(f.count>f.capacity)blockers.push('FORMATION_CAPACITY');
  if(f.units.some(u=>u.available<u.count))blockers.push('NOT_ENOUGH_AVAILABLE');
  if(f.hero===0)blockers.push('HERO_REQUIRED');
  if(away||heroAway)blockers.push('FORMATION_OR_HERO_AWAY');
  return {...f,score:journeyScore(s,slot),away,heroAway,operational:f.ready&&f.hero>0&&!away&&!heroAway,blockers};
 });
 const claimed=new Set<string>(s.claimedMilestones??[]);const milestones=Object.entries(MILESTONES).map(([id,m])=>({...m,id,claimed:claimed.has(id),ready:s.buildings.CASTLE>=m.castle&&!claimed.has(id)}));
 const command=corpsCommandView(s,now);
 if(command.away!==totals.away||command.stationed!==totals.stationed)throw Error('MILITARY_LEDGER_INTEGRITY');
 // Reconcile each troop type/tier, not just coincidentally equal army totals.
 const ledger=new Map(tiers.map(t=>[t.key,{away:t.counts.away,stationed:t.counts.stationed}]));
 for(const d of command.duties)for(const [key,n] of Object.entries(d.units)){
  const row=ledger.get(key);if(!row)throw Error('MILITARY_LEDGER_INTEGRITY');
  const field=d.kind==='GARRISON'?'stationed':'away';row[field]-=n;
  if(row[field]<0)throw Error('MILITARY_LEDGER_INTEGRITY');
 }
 if([...ledger.values()].some(t=>t.away!==0||t.stationed!==0))throw Error('MILITARY_LEDGER_INTEGRITY');
 return {command,defense: defenseReadiness(s,now),characters:characterCommandView(s,command),treasuryProtection:protectionView(s),hospital:hospitalView(s,now),warCorps:warCorpsView(s,now),milestones,totals,camp:capacity,overCapacity:Math.max(0,occupied+reserved-capacity.capacity),
  tiers,formations,jobs:s.jobs.filter(j=>personnelJobs.has(j.kind)||j.kind==='HERO'||j.kind==='WEAPON'),away:journeys.length};
}
