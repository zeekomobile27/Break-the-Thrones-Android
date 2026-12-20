// A private, read-only dossier of committed game reports. Never a settlement or reward source.
import type {State,Resources} from './engine';
import type {Point} from './world';
import type {CommandKind} from './corpsCommand';
import type {MatchResult} from './matchup';
import type {ScoreBreakdown,FortWear} from './combatDoctrine';
import type {WildJourneyReceipt} from './wildlife';
import type {TroopReceipt} from './warProperties';
import type {LootReceipt} from './warLoot';
import {frontier} from './frontier';
import {trials} from './trials';
import {adventureState} from './adventures';

type Role='OWN'|'DEFENDER';
type AggregateMatch=Pick<MatchResult,'attackRaw'|'defenseRaw'|'attackDelta'|'defenseDelta'|'attackEffective'|'defenseEffective'|'attackerWon'>;
export type MilitaryReport={
 ref:string;id:string;kind:CommandKind;atMs:number;status:string;role:Role;realm:string|null;from:Point|null;target:Point|null;
 unitCount:number|null;wounded:number|null;region:number|null;detail:string|null;ownScore:number|null;opponentScore:number|null;groupScore:number|null;
 resourceDelta:Resources|null;overflow:Resources|null;cargoCapacity:number|null;breakdown:ScoreBreakdown|null;fortWear:FortWear|null;match:AggregateMatch|null;wildJourney?:WildJourneyReceipt;troopReceipt?:TroopReceipt;
};
export function militaryReportRef(kind:CommandKind,id:string,atMs:number,role:Role='OWN'){
 return JSON.stringify(['military-report-v1',kind,id,atMs,role]);
}
const point=(p:Point):Point=>({x:p.x,y:p.y});
const resources=(r:Resources,loss=false):Resources=>({wheat:loss?-r.wheat||0:r.wheat,iron:loss?-r.iron||0:r.iron,gold:loss?-r.gold||0:r.gold});
function aggregate(m:MatchResult|undefined):AggregateMatch|null{
 // Intentionally exclude attackers/defenders arrays and profiles from this correspondence surface.
 return m?{attackRaw:m.attackRaw,defenseRaw:m.defenseRaw,attackDelta:m.attackDelta,defenseDelta:m.defenseDelta,attackEffective:m.attackEffective,defenseEffective:m.defenseEffective,attackerWon:m.attackerWon}:null;
}
function breakdown(b:ScoreBreakdown|undefined):ScoreBreakdown|null{
 if(!b)return null;
 return {mode:b.mode,doctrine:b.doctrine,base:b.base,doctrineBonus:b.doctrineBonus,walls:b.walls,fortificationLevel:b.fortificationLevel,
  fortificationBonus:b.fortificationBonus,scalePercent:b.scalePercent,score:b.score,
  ...(b.fortificationCondition===undefined?{}:{fortificationCondition:b.fortificationCondition})};
}
function wear(w:FortWear|undefined):FortWear|null{
 return w?{snapshotCondition:w.snapshotCondition,damage:w.damage,before:w.before,after:w.after}:null;
}
function combat(r:{loot?:LootReceipt;breakdown?:ScoreBreakdown;fortWear?:FortWear;match?:MatchResult;troopReceipt?:TroopReceipt},loss=false){
 return {resourceDelta:r.loot?resources(r.loot.resources,loss):null,cargoCapacity:r.loot?.capacity??null,
  breakdown:breakdown(r.breakdown),fortWear:wear(r.fortWear),match:aggregate(r.match),...(r.troopReceipt?{troopReceipt:structuredClone(r.troopReceipt)}:{})};
}
function report(id:string,kind:CommandKind,atMs:number,status:string,opts:Partial<Omit<MilitaryReport,'ref'|'id'|'kind'|'atMs'|'status'>>={}):MilitaryReport{
 const role=opts.role??'OWN';
 return {ref:militaryReportRef(kind,id,atMs,role),id,kind,atMs,status,role,realm:null,from:null,target:null,
  unitCount:null,wounded:null,region:null,detail:null,ownScore:null,opponentScore:null,groupScore:null,resourceDelta:null,overflow:null,cargoCapacity:null,
  breakdown:null,fortWear:null,match:null,...opts};
}
/** The complete bounded canonical source history; consumers retain their own limits. */
export function militaryReportRows(s:State):MilitaryReport[]{
 const rows=[
  ...(s.cityReports??[]).map(r=>report(r.id,'CITY',r.atMs,r.outcome,{role:r.role==='DEFENDER'?'DEFENDER':'OWN',realm:r.realm,from:point(r.from),
   target:point(r.to),unitCount:r.units,wounded:r.wounded,ownScore:r.ownScore,opponentScore:r.otherScore,...combat(r,r.role==='DEFENDER')})),
  ...(s.rallyReports??[]).map(r=>report(r.id,'RALLY',r.atMs,r.outcome,{role:r.role==='DEFENDER'?'DEFENDER':'OWN',realm:r.realm,
   target:point(r.target),unitCount:r.units,wounded:r.wounded,ownScore:r.ownScore,groupScore:r.groupScore,opponentScore:r.opponentScore,...combat(r,r.role==='DEFENDER')})),
  ...(s.supportReports??[]).map(r=>report(r.id,'SUPPORT',r.atMs,r.outcome,{realm:r.realm,target:point(r.to),unitCount:r.count,wounded:r.wounded,
   detail:r.kind,ownScore:r.score,...combat(r)})),
  ...(s.wildlife?.history??[]).map(r=>report(r.id,'WILDLIFE',r.atMs,r.status,{realm:r.realm,target:point(r),detail:String(r.level),
   resourceDelta:r.reward?resources(r.reward):null,overflow:r.overflow?resources(r.overflow):null,
   ...(r.journey?{from:point(r.journey.from),unitCount:r.journey.unitCount,wounded:0,ownScore:r.journey.score,wildJourney:structuredClone(r.journey)}:{})})),
  ...frontier(s).history.map(r=>report(r.id,'FRONTIER',r.atMs,r.status,{wounded:r.wounded,region:r.region,detail:String(r.tier),ownScore:r.score})),
  ...trials(s).history.map(r=>report(r.id,'TRIAL',r.atMs,r.status,{wounded:r.wounded,detail:r.stage,ownScore:r.score})),
  ...adventureState(s).mail.map(r=>report(r.id,'JOURNEY',r.atMs,r.claimed?'CLAIMED':'UNCLAIMED',{detail:r.site,ownScore:r.score}))
 ];
 const seen=new Set<string>();
 return rows.sort((a,b)=>b.atMs-a.atMs||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id)).filter(r=>{if(seen.has(r.ref))return false;seen.add(r.ref);return true;});
}
