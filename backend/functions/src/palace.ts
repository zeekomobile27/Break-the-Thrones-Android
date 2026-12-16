import {palaceWindow} from './realm';
/** Server-owned weekly stewardship contest. No client scores, paid entries or rewards. */
export const PALACE_REQUIRED_LEVEL=10;
const WEEK=604800000;
export type PalaceLeader={id:string;points:number};
export type PalaceRound={weekId:number;participants:number;leader:PalaceLeader|null;ranking:PalaceLeader[]};
export type PalaceResult=PalaceRound & {closedAtMs:number};
export type PalaceLedger={round:PalaceRound|null;history:PalaceResult[]};
export type PalaceMember={weekId:number;baseline:number;points:number};
export type PalaceAction='JOIN'|'RECORD';
export const emptyPalace=():PalaceLedger=>({round:null,history:[]});
export const PALACE_HISTORY_LIMIT=8, PALACE_RANKING_LIMIT=20;
function valid(n:number){return Number.isSafeInteger(n)&&n>=0;}
function fail(reason:string):never{throw new Error(reason);}
// The same UTC week anchor as palaceWindow. End is Saturday 19:00 UTC.
function endOf(weekId:number){return weekId*WEEK-259200000+5*86400000+19*3600000;}
export function advancePalace(old:PalaceLedger,now:number):PalaceLedger {
 if(!valid(now))fail('PALACE_INVALID_TIME');
 const r=old.round;if(!r||now<endOf(r.weekId))return old;
 return {round:null,history:[{...r,closedAtMs:endOf(r.weekId)},...old.history].slice(0,PALACE_HISTORY_LIMIT)};
}
export function updatePalace(old:PalaceLedger,member:PalaceMember|undefined,action:PalaceAction,weekId:number,id:string,personalPoints:number,realmLevel:number,now:number){
 if(!valid(personalPoints)||!valid(weekId)||!/^[a-f0-9]{64}$/.test(id))fail('PALACE_INVALID_DATA');
 const window=palaceWindow(now,realmLevel);
 if(weekId!==window.weekId)fail('PALACE_WEEK_CHANGED');
 if(window.phase!=='OPEN')fail('PALACE_NOT_OPEN');
 const base=advancePalace(old,now);const r=base.round??{weekId,participants:0,leader:null,ranking:[]};
 if(r.weekId!==weekId)fail('PALACE_WEEK_CHANGED');
 const existing=member?.weekId===weekId?member:undefined;
 if(action==='JOIN'){
  if(existing)return {ledger:base,member:existing,changed:base!==old,memberChanged:false};
  const participants=r.participants+1;if(!valid(participants))fail('PALACE_LIMIT');
  return {ledger:{...base,round:{...r,participants}},member:{weekId,baseline:personalPoints,points:0},changed:true,memberChanged:true};
 }
 if(action!=='RECORD')fail('PALACE_INVALID_ACTION');
 if(!existing)fail('PALACE_JOIN_REQUIRED');
 if(!valid(existing.baseline)||!valid(existing.points)||personalPoints<existing.baseline||existing.points>personalPoints-existing.baseline)fail('PALACE_INVALID_MEMBER');
 const points=personalPoints-existing.baseline;
 if(points===existing.points)return {ledger:base,member:existing,changed:base!==old,memberChanged:false};
 // Stable sort: first to record an equal score keeps precedence. Keep only the top 20.
 const ranking=[...r.ranking.filter(x=>x.id!==id),{id,points}].sort((a,b)=>b.points-a.points).slice(0,PALACE_RANKING_LIMIT);
 const rankingChanged=ranking.length!==r.ranking.length||ranking.some((x,i)=>x.id!==r.ranking[i]?.id||x.points!==r.ranking[i]?.points);
 const leader=ranking[0]??null;
 return {ledger:rankingChanged?{...base,round:{...r,ranking,leader}}:base,member:{...existing,points},changed:base!==old||rankingChanged,memberChanged:true};
}
export function palaceView(old:PalaceLedger,member:PalaceMember|undefined,personalPoints:number,realmLevel:number,now:number,id:string){
 const ledger=advancePalace(old,now),window=palaceWindow(now,realmLevel);
 const r=ledger.round?.weekId===window.weekId?ledger.round:null;
 const mine=member?.weekId===window.weekId?member:undefined;
 const last=ledger.history[0]??null;
 // A term expires at the end of the next weekly contest, even if it has no entrants.
 const crown=last?.leader&&now<last.closedAtMs+WEEK?{...last.leader,untilMs:last.closedAtMs+WEEK}:null;
 return {...window,mode:'SHARED_EMULATOR',contest:'STEWARDSHIP',participants:r?.participants??(last?.weekId===window.weekId?last.participants:0),leader:r?.leader??(last?.weekId===window.weekId?last.leader:null),ranking:r?.ranking??(last?.weekId===window.weekId?last.ranking:[]),joined:!!mine,personalPoints:mine?.points??0,unrecordedPoints:window.phase==='OPEN'&&mine?Math.max(0,personalPoints-mine.baseline-mine.points):0,crown,isRuler:crown?.id===id,history:ledger.history};
}
