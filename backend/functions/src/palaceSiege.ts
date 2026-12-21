// Original weekly fictional occupation league. Canonical, bounded realm ledger; no client scores.
import type {State} from './engine';
import type {Gift} from './civic';
import {palaceEndOf} from './palace';
import {palaceWindow} from './realm';
import {formationCapacity,formationSummary,getFormation} from './formations';
import {corpsTerms} from './warProperties';
import {marchDuration,marchSlotBusy} from './cityMarch';
import {validTag,validId} from './alliance';
import {validKingdom} from './kingdoms';
import {validCoord} from './world';
import {travelTimeline,boostOptions,spendBoost,sameBoosts,type TravelBoost,type TravelPhase} from './marchBoosts';
import {PALACE_RECOVERY_BASIS,PALACE_RECOVERY_RULES,palaceRecoveryView} from './palaceRecovery';
export const SIEGE_POINT={x:500,y:500} as const;
export const SIEGE_RULES={castle:10,minUnits:100,minMembers:2,teamLimit:5,roundLimit:100,recovery:PALACE_RECOVERY_RULES} as const;
export type SiegeDuty={id:string;realm:string;weekId:number;tag:string;slot:number;hero:number;units:Record<string,number>;attack:number;defense:number;speed:number;startedAtMs:number;arrivesAtMs:number;endsAtMs:number;returnAtMs:number;recoveryBasis?:typeof PALACE_RECOVERY_BASIS;recallAtMs?:number;baseTravelMs?:number;outboundBoosts?:TravelBoost[];returnBoosts?:TravelBoost[]};
type Entry=Omit<SiegeDuty,'units'|'realm'|'weekId'|'endsAtMs'> & {count:number;manifest?:Record<string,number>};
type Standing={tag:string;joined:number;arrived:number;attack:number;defense:number;controlMs:number};
type ControlChange={atMs:number;from:string|null;to:string|null;attack:number;opposingDefense:number};
type Result={holder:string|null;winner:string|null;competitive:boolean;ranking:Standing[];changes:ControlChange[]};
export type SiegeRound={weekId:number;revision:number;entries:Record<string,Entry>;result?:Result};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>Number.isSafeInteger(x)&&Number(x)>=min&&Number(x)<=max;
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const idOk=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(x)&&!/^__.*__$/.test(x);
const count=(u:Record<string,number>)=>Object.values(u).reduce((a,b)=>a+b,0);
const fail=():never=>{throw Error('PALACE_SIEGE_INTEGRITY');};
const tagOrder=(a:string,b:string)=>a<b?-1:a>b?1:0;
const timeKeys=['startedAtMs','arrivesAtMs','returnAtMs'];
const boostKeys=(e:Entry|SiegeDuty)=>['recoveryBasis','recallAtMs','baseTravelMs','outboundBoosts','returnBoosts'].filter(k=>Object.hasOwn(e,k));
export function siegeTimeline(d:Pick<SiegeDuty,'weekId'|'startedAtMs'|'arrivesAtMs'|'returnAtMs'|'recallAtMs'|'baseTravelMs'|'outboundBoosts'|'returnBoosts'>){
 const end=palaceEndOf(d.weekId),base=d.baseTravelMs??d.arrivesAtMs-d.startedAtMs;
 if(!int(base,1,14400000)||d.baseTravelMs!==undefined&&(!int(d.baseTravelMs,1,14400000)||!d.outboundBoosts&&!d.returnBoosts)||d.baseTravelMs===undefined&&(d.outboundBoosts!==undefined||d.returnBoosts!==undefined))return fail();
 const outbound=travelTimeline(d.startedAtMs,d.startedAtMs+base,d.outboundBoosts,'OUTBOUND');
 if(d.recallAtMs!==undefined&&(!int(d.recallAtMs,d.startedAtMs,end-1)||outbound.anchor>d.recallAtMs))return fail();
 const workEnd=d.recallAtMs??end,turnPpm=d.recallAtMs===undefined?1000000:outbound.at(workEnd);
 // Recall keeps the original route and turn fraction; the return uses the normal
 // rate for the actual traveled fraction, with a minimum one-second reservation.
 const baseReturn=workEnd+(d.recallAtMs===undefined?base:Math.max(1000,Math.ceil(base*turnPpm/1000000)));
 const returning=travelTimeline(workEnd,baseReturn,d.returnBoosts,'RETURN');
 if(outbound.end!==d.arrivesAtMs||returning.end!==d.returnAtMs||outbound.end>=end)return fail();
 return {base,outbound,returning,workEnd,baseReturn,turnPpm};
}
function recoveryBasisForRound(r:SiegeRound){return Object.values(r.entries).some(e=>e.recoveryBasis===undefined)?undefined:PALACE_RECOVERY_BASIS;}
function validTimeline(e:Entry,week:number){try{siegeTimeline({...e,weekId:week});return true;}catch{return false;}}
function validEntry(e:Entry,week:number){
 const end=palaceEndOf(week);
 return exact(e,['id','tag','slot','hero','attack','defense','speed','count',...timeKeys,...boostKeys(e??{} as Entry),...(e?.manifest!==undefined?['manifest']:[])])&&idOk(e.id)&&validTag(e.tag)&&int(e.slot,1,3)&&int(e.hero,1,10)&&int(e.attack,1,1e12)&&int(e.defense,1,1e12)&&int(e.speed,1,1000)&&int(e.count,SIEGE_RULES.minUnits,300000)&&int(e.startedAtMs,end-14400000,end-1)&&int(e.arrivesAtMs,e.startedAtMs+1,end-1)&&validTimeline(e,week)&&(!Object.hasOwn(e,'recoveryBasis')||e.recoveryBasis===PALACE_RECOVERY_BASIS)&&(e.manifest===undefined||obj(e.manifest)&&Object.keys(e.manifest).length<=30&&Object.entries(e.manifest).every(([k,n])=>/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)&&int(n,1,10000))&&count(e.manifest)===e.count);
}
export function siegeResult(r:SiegeRound,now:number):Result{
 const end=palaceEndOf(r.weekId),cut=Math.min(now,end),entries=Object.values(r.entries),rows=new Map<string,Standing>();
 for(const e of entries){if(!rows.has(e.tag))rows.set(e.tag,{tag:e.tag,joined:0,arrived:0,attack:0,defense:0,controlMs:0});rows.get(e.tag)!.joined++;}
 // One deterministic event per arrival or departure. Simultaneous events
 // are applied as a group before comparing fictional team scores.
 const events=entries.flatMap(e=>e.recallAtMs!==undefined&&e.recallAtMs<=e.arrivesAtMs?[]:[
  {at:e.arrivesAtMs,e,delta:1},...(e.recallAtMs!==undefined?[{at:e.recallAtMs,e,delta:-1}]:[])
 ]).filter(v=>v.at<=cut).sort((a,b)=>a.at-b.at);
 const changes:ControlChange[]=[];let holder:string|null=null,previous=cut;
 for(let i=0;i<events.length;){
  const at=events[i].at;if(holder)rows.get(holder)!.controlMs+=at-previous;
  const arriving=new Set<string>(),departing=new Set<string>();
  do{const {e,delta}=events[i++],row=rows.get(e.tag)!;(delta===1?arriving:departing).add(row.tag);row.arrived+=delta;row.attack+=delta*e.attack;row.defense+=delta*e.defense;}while(i<events.length&&events[i].at===at);
  const prior:string|null=holder,opposingDefense:number=prior?rows.get(prior)!.defense:0;
  if(holder&&rows.get(holder)!.arrived<SIEGE_RULES.minMembers)holder=null;
  const reconsider:boolean=!holder||!!prior&&departing.has(prior);
  const challengers:Standing[]=[...rows.values()].filter(row=>row.arrived>=SIEGE_RULES.minMembers&&row.tag!==holder&&(reconsider||arriving.has(row.tag))).sort((a,b)=>b.attack-a.attack||tagOrder(a.tag,b.tag));
  if(challengers.length&&(!holder||challengers[0].attack>opposingDefense))holder=challengers[0].tag;
  if(holder!==prior)changes.push({atMs:at,from:prior,to:holder,attack:holder?rows.get(holder)!.attack:0,opposingDefense});
  previous=at;
 }
 if(holder)rows.get(holder)!.controlMs+=cut-previous;
 const ranking=[...rows.values()].sort((a,b)=>(entries.some(e=>e.recallAtMs!==undefined)?Number(b.arrived>=SIEGE_RULES.minMembers)-Number(a.arrived>=SIEGE_RULES.minMembers):0)||b.controlMs-a.controlMs||Number(b.tag===holder)-Number(a.tag===holder)||tagOrder(a.tag,b.tag));
 const competitive=ranking.filter(r=>r.arrived>=SIEGE_RULES.minMembers).length>=2;
 return {holder,winner:now>=end&&competitive?ranking.find(r=>r.arrived>=SIEGE_RULES.minMembers)?.tag??null:null,competitive,ranking,changes};
}
// Aggregate attendance never exposes player IDs, unit manifests or route times.
export function siegeAttendance(r:SiegeRound,now:number){
 const cut=Math.min(now,palaceEndOf(r.weekId)),teams=new Map<string,{tag:string;registered:number;atSite:number;enRoute:number;withdrawn:number}>();
 for(const e of Object.values(r.entries)){
  if(!teams.has(e.tag))teams.set(e.tag,{tag:e.tag,registered:0,atSite:0,enRoute:0,withdrawn:0});
  const row=teams.get(e.tag)!;row.registered++;
  if(e.recallAtMs!==undefined&&e.recallAtMs<=cut)row.withdrawn++;
  else if(e.arrivesAtMs<=cut)row.atSite++;
  else row.enRoute++;
 }
 return [...teams.values()].sort((a,b)=>tagOrder(a.tag,b.tag)).map(r=>({...r,qualified:r.atSite>=SIEGE_RULES.minMembers,slotsLeft:SIEGE_RULES.teamLimit-r.registered}));
}
export function readSiege(raw:unknown,week:number):SiegeRound{
 if(raw===undefined)return {weekId:week,revision:0,entries:{}};
 const r=raw as SiegeRound;
 if(!exact(r,['weekId','revision','entries',...(r?.result!==undefined?['result']:[])])||r.weekId!==week||!int(week)||!obj(r.entries)||!int(r.revision,0,SIEGE_RULES.roundLimit)||Object.keys(r.entries).length!==r.revision)return fail();
 const teams=new Map<string,number>(),ids=new Set<string>();
 for(const [id,e] of Object.entries(r.entries)){if(!validId(id)||!validEntry(e,week)||e.recoveryBasis!==undefined&&e.manifest===undefined||ids.has(e.id))return fail();ids.add(e.id);const n=(teams.get(e.tag)??0)+1;if(n>SIEGE_RULES.teamLimit)return fail();teams.set(e.tag,n);}
 const recoveryBasis=recoveryBasisForRound(r);
 if(Object.values(r.entries).some(e=>e.recoveryBasis!==recoveryBasis))return fail();
 if(r.result!==undefined){const canonical=siegeResult(r,palaceEndOf(week));if(!exact(r.result,['holder','winner','competitive','ranking','changes'])||r.result.holder!==canonical.holder||r.result.winner!==canonical.winner||r.result.competitive!==canonical.competitive||!Array.isArray(r.result.ranking)||r.result.ranking.length!==canonical.ranking.length||r.result.ranking.some((v,i)=>!exact(v,Object.keys(canonical.ranking[i]))||Object.entries(canonical.ranking[i]).some(([k,n])=>v[k as keyof Standing]!==n))||!Array.isArray(r.result.changes)||r.result.changes.length!==canonical.changes.length||r.result.changes.some((v,i)=>!exact(v,Object.keys(canonical.changes[i]))||Object.entries(canonical.changes[i]).some(([k,n])=>v[k as keyof ControlChange]!==n)))return fail();}
 return r;
}
export function siegeQuote(s:State,r:SiegeRound,tag:string|null,actor:string,slot:number,level:number,now:number){
 const window=palaceWindow(now,level),f=formationSummary(s,slot),terms=corpsTerms(s,slot,now),travelMs=s.home&&terms.speed?marchDuration(s.home,SIEGE_POINT,terms.speed):0;
 const arrivesAtMs=now+travelMs,returnAtMs=window.endAtMs+travelMs,cost={wheat:100+2*f.count,iron:50+Math.ceil(f.count/2),gold:30},blockers:string[]=[];
 if(window.phase!=='OPEN'||r.result||r.weekId!==window.weekId)blockers.push('PALACE_SIEGE_NOT_OPEN');
 if(!s.home||!tag)blockers.push('PALACE_SIEGE_MEMBERSHIP_REQUIRED');
 if(s.buildings.CASTLE<SIEGE_RULES.castle)blockers.push('PALACE_SIEGE_CASTLE_REQUIRED');
 if(s.palaceDuty||r.entries[actor])blockers.push('PALACE_SIEGE_ALREADY_JOINED');
 if(r.revision>=SIEGE_RULES.roundLimit||Object.values(r.entries).filter(e=>e.tag===tag).length>=SIEGE_RULES.teamLimit)blockers.push('PALACE_SIEGE_CAPACITY');
 if(!f.ready||!f.hero||f.count<SIEGE_RULES.minUnits)blockers.push('FORMATION_NOT_READY');
 if(marchSlotBusy(s,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if(!travelMs||arrivesAtMs>=window.endAtMs)blockers.push('PALACE_SIEGE_TOO_LATE');
 if(s.resources.wheat<cost.wheat||s.resources.iron<cost.iron||s.resources.gold<cost.gold)blockers.push('INSUFFICIENT_RESOURCES');
 const recovery=palaceRecoveryView({arrivesAtMs,returnAtMs,recoveryBasis:recoveryBasisForRound(r)},Object.fromEntries(f.units.map(u=>[u.key,u.count])),window.endAtMs,now);
 return {slot,hero:f.hero,count:f.count,units:f.units,recovery,attack:terms.attackScore,defense:terms.fieldDefenseScore,speed:terms.speed,travelMs,arrivesAtMs,returnAtMs,cost,eligible:!blockers.length,blockers};
}
export function siegeEntry(d:SiegeDuty):Entry{const {realm,weekId,endsAtMs,units,...rest}=d;return {...rest,count:count(units)};}
export function joinSiege(s:State,r:SiegeRound,tag:string,actor:string,slot:number,level:number,id:string,now:number){
 const q=siegeQuote(s,r,tag,actor,slot,level,now);if(!q.eligible)throw Error(q.blockers[0]);
 const units=structuredClone(getFormation(s,slot).units);
 for(const [k,n] of Object.entries(units))s.troops[k].available-=n;
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.cost[k];
 const basis=recoveryBasisForRound(r);
 const d:SiegeDuty={...(basis?{recoveryBasis:basis}:{}),id,realm:s.home!.realm,weekId:r.weekId,tag,slot,hero:q.hero,units,attack:q.attack,defense:q.defense,speed:q.speed,startedAtMs:now,arrivesAtMs:q.arrivesAtMs,endsAtMs:palaceEndOf(r.weekId),returnAtMs:q.returnAtMs};
 s.palaceDuty=d;
 const round=readSiege({...r,revision:r.revision+1,entries:{...r.entries,[actor]:{...siegeEntry(d),manifest:structuredClone(units)}}},r.weekId);
 return {round,duty:d,quote:q};
}
// The ledger mirrors the same travel trail. A boost never rewrites the
// occupied interval retrospectively and a return boost cannot change the winner.
export function matchesSiegeEntry(entry:Entry|undefined,d:SiegeDuty){
 if(!entry)return false;
 const expected=siegeEntry(d);
 return Object.entries(expected).every(([k,v])=>k==='outboundBoosts'||k==='returnBoosts'||entry[k as keyof Entry]===v)&&
  entry.recoveryBasis===d.recoveryBasis&&entry.recallAtMs===d.recallAtMs&&entry.baseTravelMs===d.baseTravelMs&&sameBoosts(entry.outboundBoosts,d.outboundBoosts)&&sameBoosts(entry.returnBoosts,d.returnBoosts)&&
  (!entry.manifest||Object.keys(entry.manifest).length===Object.keys(d.units).length&&Object.entries(d.units).every(([k,n])=>entry.manifest![k]===n));
}
export function siegeSpeedups(s:State,now:number){
 const d=s.palaceDuty;if(!d)return null;
 const t=siegeTimeline(d),phase=now<Math.min(d.arrivesAtMs,t.workEnd)?'OUTBOUND':now>=t.workEnd&&now<d.returnAtMs?'RETURN':null;
 return phase?{id:d.id,phase,options:phase==='OUTBOUND'?boostOptions(s,d.startedAtMs,d.startedAtMs+t.base,d.outboundBoosts,phase,now):boostOptions(s,t.workEnd,t.baseReturn,d.returnBoosts,phase,now)}:null;
}
export function boostSiege(s:State,round:SiegeRound,actor:string,id:string,phase:TravelPhase,item:unknown,now:number){
 const d=s.palaceDuty;
 if(!d||d.id!==id||d.weekId!==round.weekId||!matchesSiegeEntry(round.entries[actor],d))throw Error('PALACE_SIEGE_DUTY_CHANGED');
 const t=siegeTimeline(d),actual=siegeSpeedups(s,now);
 if(!actual||actual.phase!==phase||phase==='OUTBOUND'&&round.result)throw Error('PALACE_SIEGE_TRAVEL_REQUIRED');
 const boost=phase==='OUTBOUND'?spendBoost(s,d.startedAtMs,d.startedAtMs+t.base,d.outboundBoosts,phase,item,now):spendBoost(s,t.workEnd,t.baseReturn,d.returnBoosts,phase,item,now);
 d.baseTravelMs=t.base;
 if(phase==='OUTBOUND'){d.outboundBoosts=boost.steps;d.arrivesAtMs=boost.endsAtMs;}
 else {d.returnBoosts=boost.steps;d.returnAtMs=boost.endsAtMs;}
 const updated=readSiege({...round,entries:{...round.entries,[actor]:{...round.entries[actor],...siegeEntry(d)}}},round.weekId);
 return {round:updated,duty:d,boost,recovery:palaceRecoveryView(d,d.units,d.endsAtMs,now)};
}
export function recallSiege(s:State,round:SiegeRound,actor:string,id:string,now:number){
 const d=s.palaceDuty;
 if(!d||d.id!==id||d.weekId!==round.weekId||!matchesSiegeEntry(round.entries[actor],d))throw Error('PALACE_SIEGE_DUTY_CHANGED');
 if(d.recallAtMs!==undefined||round.result||now<d.startedAtMs||now>=d.endsAtMs)throw Error('PALACE_SIEGE_RECALL_UNAVAILABLE');
 const t=siegeTimeline(d),turnPpm=t.outbound.at(now),previousEndMs=d.returnAtMs;
 d.recallAtMs=now;d.returnAtMs=now+Math.max(1000,Math.ceil(t.base*turnPpm/1000000));
 if(d.returnAtMs>previousEndMs)throw Error('PALACE_SIEGE_INTEGRITY');
 const updated=readSiege({...round,entries:{...round.entries,[actor]:{...round.entries[actor],...siegeEntry(d)}}},round.weekId);
 return {round:updated,duty:d,recovery:palaceRecoveryView(d,d.units,d.endsAtMs,now),recall:{atMs:now,turnPpm,previousEndMs,returnAtMs:d.returnAtMs}};
}
export function siegeMotion(d:SiegeDuty){
 const t=siegeTimeline(d);return {outboundAnchorMs:t.outbound.anchor,outboundProgressPpm:t.outbound.progress,returnAnchorMs:t.returning.anchor,returnProgressPpm:t.returning.progress,turnPpm:t.turnPpm};
}
export function releaseSiege(s:State,now:number){
 const d=s.palaceDuty;if(!d||now<d.returnAtMs)return false;
 const care=palaceRecoveryView(d,d.units,d.endsAtMs,now);
 for(const [k,n] of Object.entries(d.units)){const injured=care.woundedUnits[k]??0;s.troops[k].available+=n-injured;s.troops[k].wounded+=injured;}
 delete s.palaceDuty;return true;
}
export function checkSiegeDuty(s:State){
 const d=s.palaceDuty;if(d===undefined)return;
 if(!exact(d,['id','realm','weekId','tag','slot','hero','units','attack','defense','speed','startedAtMs','arrivesAtMs','endsAtMs','returnAtMs',...boostKeys(d)])||!validKingdom(d.realm)||!s.home||d.realm!==s.home.realm||!validCoord(s.home.x)||!validCoord(s.home.y)||!int(d.weekId)||d.endsAtMs!==palaceEndOf(d.weekId)||!obj(d.units)||!Object.keys(d.units).length||Object.entries(d.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!int(n,1,10000)||!s.troops[k])||!validEntry(siegeEntry(d),d.weekId)||!s.heroes[String(d.hero)]?.unlocked||count(d.units)>formationCapacity(s)||s.buildings.CASTLE<SIEGE_RULES.castle||d.speed!==corpsTerms(s,d.slot,0,d.units,d.hero).speed||siegeTimeline(d).base!==marchDuration(s.home,SIEGE_POINT,d.speed)||marchSlotBusy({...s,palaceDuty:undefined},d.slot,d.hero))return fail();
}


// Private immutable participation record and fixed virtual (non-purchasable) rewards.
// No eligibility from the current alliance, mutable player power or a client-supplied score.
export const SIEGE_REWARD_BASIS='OCCUPATION_V1' as const;
type AwardKind='WINNER'|'PARTICIPANT';
export const SIEGE_AWARDS:Record<AwardKind,Gift>={
 WINNER:{resources:{wheat:6000,iron:4000,gold:300},items:{FORGE_MATERIAL:2,DEVELOPMENT_MEDAL:1}},
 PARTICIPANT:{resources:{wheat:2000,iron:1200,gold:80},items:{SPEED_15M:2}},
};
export type SiegeClaim={basis:typeof SIEGE_REWARD_BASIS;weekId:number;dutyId:string;kind:AwardKind;claimedAtMs:number};
function awardKind(round:SiegeRound,actor:string):AwardKind|null{
 const e=round.entries[actor],result=siegeResult(round,palaceEndOf(round.weekId));
 if(!e||e.recallAtMs!==undefined||!result.competitive||!result.winner||!result.ranking.some(r=>r.tag===e.tag&&r.arrived>=SIEGE_RULES.minMembers))return null;
 return result.winner===e.tag?'WINNER':'PARTICIPANT';
}
export function siegePersonalReport(round:SiegeRound,actor:string,raw:unknown,now:number){
 const e=round.entries[actor],cutoff=palaceEndOf(round.weekId),closed=now>=cutoff,final=closed?siegeResult(round,cutoff):null;
 const kind=closed?awardKind(round,actor):null;
 let claim:SiegeClaim|null=null;
 if(raw!==undefined){
  const c=raw as SiegeClaim;
  if(!exact(c,['basis','weekId','dutyId','kind','claimedAtMs'])||!e||!kind||c.basis!==SIEGE_REWARD_BASIS||c.weekId!==round.weekId||c.dutyId!==e.id||c.kind!==kind||!int(c.claimedAtMs,e.returnAtMs,now)||!round.result)return fail();
  claim=c;
 }
 const status=!e?'NOT_JOINED':e.recallAtMs!==undefined?(now<e.returnAtMs?'WITHDRAWING':'WITHDRAWN'):!closed?'PENDING':!final!.competitive?'NO_CONTEST':!kind?'UNQUALIFIED':claim?'CLAIMED':now<e.returnAtMs?'RETURNING':'AVAILABLE';
 const actualArrival=e&&e.arrivesAtMs<=now&&(e.recallAtMs===undefined||e.recallAtMs>e.arrivesAtMs)?e.arrivesAtMs:null;
 const leftAt=e&&Math.min(e.recallAtMs??cutoff,cutoff)<=now?Math.min(e.recallAtMs??cutoff,cutoff):null;
 const participation=e?{arrivedAtMs:actualArrival,leftAtMs:leftAt,presenceMs:actualArrival===null?0:Math.max(0,Math.min(now,leftAt??cutoff)-actualArrival)}:null;
 const recovery=e?palaceRecoveryView(e,e.manifest??{},cutoff,now):null;
 if(recovery&&e&&!e.manifest){recovery.total=e.count;recovery.ready=e.count;}
 return {weekId:round.weekId,cutoff,closed,entry:e??null,participation,recovery,standing:e&&final?final.ranking.find(r=>r.tag===e.tag)??null:null,winner:final?.winner??null,status,kind,reward:kind?structuredClone(SIEGE_AWARDS[kind]):null,claimedAtMs:claim?.claimedAtMs??null};
}
export function claimSiegePrize(round:SiegeRound,actor:string,raw:unknown,now:number){
 const report=siegePersonalReport(round,actor,raw,now);
 if(report.status==='CLAIMED')throw Error('PALACE_SIEGE_PRIZE_CLAIMED');
 if(report.status!=='AVAILABLE')throw Error('PALACE_SIEGE_PRIZE_LOCKED');
 const closed=round.result?round:readSiege({...round,result:siegeResult(round,palaceEndOf(round.weekId))},round.weekId);
 const receipt:SiegeClaim={basis:SIEGE_REWARD_BASIS,weekId:round.weekId,dutyId:report.entry!.id,kind:report.kind!,claimedAtMs:now};
 return {round:closed,receipt,reward:report.reward!,report:siegePersonalReport(closed,actor,receipt,now)};
}
