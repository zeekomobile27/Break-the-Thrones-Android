import {palaceWindow} from './realm';
/** Server-owned weekly stewardship contest. No client scores, paid entries or rewards. */
export const PALACE_REQUIRED_LEVEL=10;
const WEEK=604800000;
export type PalaceLeader={id:string;points:number};
export type PalaceRound={weekId:number;participants:number;leader:PalaceLeader|null;ranking:PalaceLeader[];projections?:PalaceLeader[]};
export type PalaceResult=Omit<PalaceRound,'projections'> & {closedAtMs:number;scoring?:'CUTOFF'|'LEGACY';finalScores?:PalaceLeader[]};
export type PalaceLedger={round:PalaceRound|null;history:PalaceResult[]};
export type PalaceMember={weekId:number;baseline:number;points:number};
export type PalaceAction='JOIN'|'RECORD';
export const emptyPalace=():PalaceLedger=>({round:null,history:[]});
export const PALACE_HISTORY_LIMIT=8, PALACE_RANKING_LIMIT=20;
// Bounded single-document emulator implementation; production must shard/index registrations.
export const PALACE_PARTICIPANT_LIMIT=500;
function valid(n:number){return Number.isSafeInteger(n)&&n>=0;}
function fail(reason:string):never{throw new Error(reason);}
// The same UTC week anchor as palaceWindow. End is Saturday 19:00 UTC.
function endOf(weekId:number){return weekId*WEEK-259200000+5*86400000+19*3600000;}
function validLeader(x:unknown):x is PalaceLeader{
 if(!x||typeof x!=='object')return false;
 const row=x as PalaceLeader;
 return typeof row.id==='string'&&/^[a-f0-9]{64}$/.test(row.id)&&valid(row.points);
}
function rank(scores:PalaceLeader[]){return scores.filter(x=>x.points>0).sort((a,b)=>b.points-a.points);}
function assertActiveRound(r:PalaceRound){
 if(!valid(r.weekId)||!valid(r.participants)||!Array.isArray(r.ranking)||r.ranking.length>PALACE_RANKING_LIMIT||r.ranking.length>r.participants||r.ranking.some((x,i)=>!validLeader(x)||x.points===0||(i>0&&r.ranking[i-1].points<x.points))||new Set(r.ranking.map(x=>x.id)).size!==r.ranking.length)fail('PALACE_STATE_INCONSISTENT');
 const first=r.ranking[0];
 if(first?(!validLeader(r.leader)||r.leader.id!==first.id||r.leader.points!==first.points):r.leader!==null)fail('PALACE_STATE_INCONSISTENT');
 if(r.projections!==undefined){
  if(!Array.isArray(r.projections)||r.participants>PALACE_PARTICIPANT_LIMIT||r.projections.length!==r.participants||r.projections.some(x=>!validLeader(x)))fail('PALACE_STATE_INCONSISTENT');
  const scores=new Map(r.projections.map(x=>[x.id,x.points]));
  if(scores.size!==r.participants||r.ranking.some(x=>(scores.get(x.id)??-1)<x.points))fail('PALACE_STATE_INCONSISTENT');
 }
}

export function advancePalace(old:PalaceLedger,now:number):PalaceLedger {
 if(!valid(now))fail('PALACE_INVALID_TIME');
 const r=old.round;if(!r)return old;assertActiveRound(r);if(now<endOf(r.weekId))return old;
 const {projections,...round}=r;
 const ranking=projections?rank(projections).slice(0,PALACE_RANKING_LIMIT):round.ranking;
 return {round:null,history:[{...round,ranking,leader:ranking[0]??null,closedAtMs:endOf(r.weekId),scoring:projections?'CUTOFF' as const:'LEGACY' as const,...(projections?{finalScores:projections}:{})},...old.history].slice(0,PALACE_HISTORY_LIMIT)};
}
export function updatePalace(old:PalaceLedger,member:PalaceMember|undefined,action:PalaceAction,weekId:number,id:string,personalPoints:number,realmLevel:number,now:number,forecastPoints?:number){
 if(forecastPoints!==undefined&&(!valid(forecastPoints)||forecastPoints<personalPoints))fail('PALACE_INVALID_FORECAST');
 if(!valid(personalPoints)||!valid(weekId)||!/^[a-f0-9]{64}$/.test(id))fail('PALACE_INVALID_DATA');
 const window=palaceWindow(now,realmLevel);
 if(weekId!==window.weekId)fail('PALACE_WEEK_CHANGED');
 if(window.phase!=='OPEN')fail('PALACE_NOT_OPEN');
 const base=advancePalace(old,now);const r:PalaceRound=base.round??{weekId,participants:0,leader:null,ranking:[],...(forecastPoints!==undefined?{projections:[]}:{})};
 if(r.weekId!==weekId)fail('PALACE_WEEK_CHANGED');
 const existing=member?.weekId===weekId?member:undefined;
 if(action==='JOIN'){
  if(existing)return {ledger:base,member:existing,changed:base!==old,memberChanged:false};
  const participants=r.participants+1;if(!valid(participants)||(r.projections&&participants>PALACE_PARTICIPANT_LIMIT))fail('PALACE_LIMIT');
  if(r.projections&&(forecastPoints===undefined||r.projections.length!==r.participants||r.projections.some(x=>x.id===id)))fail('PALACE_STATE_INCONSISTENT');
  const nextRound={...r,participants,...(r.projections?{projections:[...r.projections,{id,points:forecastPoints!-personalPoints}]}:{})};
  return {ledger:{...base,round:nextRound},member:{weekId,baseline:personalPoints,points:0},changed:true,memberChanged:true};
 }
 if(action!=='RECORD')fail('PALACE_INVALID_ACTION');
 if(!existing)fail('PALACE_JOIN_REQUIRED');
 if(!valid(existing.baseline)||!valid(existing.points)||personalPoints<existing.baseline||existing.points>personalPoints-existing.baseline)fail('PALACE_INVALID_MEMBER');
 const points=personalPoints-existing.baseline;
 let projectionChanged=false;let projections=r.projections;
 if(projections){
  if(forecastPoints===undefined||projections.length!==r.participants||!projections.some(x=>x.id===id))fail('PALACE_STATE_INCONSISTENT');
  const projected=forecastPoints-existing.baseline;
  projectionChanged=projections.some(x=>x.id===id&&x.points!==projected);
  if(projectionChanged)projections=projections.map(x=>x.id===id?{id,points:projected}:x);
 }
 if(points===existing.points)return {ledger:projectionChanged?{...base,round:{...r,projections}}:base,member:existing,changed:base!==old||projectionChanged,memberChanged:false};
 // Stable sort: first to record an equal score keeps precedence. Keep only the top 20.
 const ranking=[...r.ranking.filter(x=>x.id!==id),{id,points}].sort((a,b)=>b.points-a.points).slice(0,PALACE_RANKING_LIMIT);
 const rankingChanged=ranking.length!==r.ranking.length||ranking.some((x,i)=>x.id!==r.ranking[i]?.id||x.points!==r.ranking[i]?.points);
 const leader=ranking[0]??null;
 return {ledger:rankingChanged||projectionChanged?{...base,round:{...r,ranking,leader,...(projections?{projections}:{})}}:base,member:{...existing,points},changed:base!==old||rankingChanged||projectionChanged,memberChanged:true};
}
export function palaceView(old:PalaceLedger,member:PalaceMember|undefined,personalPoints:number,realmLevel:number,now:number,id:string){
 const ledger=advancePalace(old,now),window=palaceWindow(now,realmLevel);
 const r=ledger.round?.weekId===window.weekId?ledger.round:null;
 const mine=member?.weekId===window.weekId?member:undefined;
 const last=ledger.history[0]??null;
 const currentResult=ledger.history.find(x=>x.weekId===window.weekId);
 const projected=r?.projections?.find(x=>x.id===id);
 // Closed score must include cutoff completions even when the member never returned.
 const finalRank=currentResult?.finalScores?.find(x=>x.id===id)??currentResult?.ranking.find(x=>x.id===id);
 const finalRankIndex=currentResult?rank(currentResult.finalScores??currentResult.ranking).findIndex(x=>x.id===id):-1;
 const liveRankIndex=r?.ranking.findIndex(x=>x.id===id)??-1;
 const lastPersonal=last?.finalScores?.find(x=>x.id===id)??last?.ranking.find(x=>x.id===id);
 // A term expires at the end of the next weekly contest, even if it has no entrants.
 const crown=last?.leader&&now<last.closedAtMs+WEEK?{...last.leader,untilMs:last.closedAtMs+WEEK}:null;
 return {...window,mode:'SHARED_EMULATOR',contest:'STEWARDSHIP',participants:r?.participants??(last?.weekId===window.weekId?last.participants:0),leader:r?.leader??(last?.weekId===window.weekId?last.leader:null),ranking:r?.ranking??(last?.weekId===window.weekId?last.ranking:[]),joined:!!mine,personalPoints:finalRank?.points??mine?.points??0,personalRank:currentResult?(finalRankIndex>=0?finalRankIndex+1:null):(liveRankIndex>=0?liveRankIndex+1:null),lastPersonalResult:last&&lastPersonal?{weekId:last.weekId,points:lastPersonal.points}:null,scoring:r?.projections||currentResult?.scoring==='CUTOFF'?'CUTOFF':'LEGACY',rankingProvisional:window.phase==='OPEN',projectedPersonalPoints:projected?.points??null,unrecordedPoints:window.phase==='OPEN'&&mine?Math.max(0,personalPoints-mine.baseline-mine.points):0,crown,isRuler:crown?.id===id,history:ledger.history.map(({finalScores,...result})=>result)};
}
