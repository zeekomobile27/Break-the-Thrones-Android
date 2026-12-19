// Private command registry derived from canonical player state. No writes or claims.
import type {State} from './engine';
import type {Point} from './world';
import {getFormation} from './formations';
import {marchView} from './cityMarch';
import {rallyPersonalView} from './rallies';
import {supportView} from './reinforcements';
import {adventureState} from './adventures';
import {trials} from './trials';
import {frontier} from './frontier';
import {fieldMissionPhase,fieldMissionView} from './worldFieldMissions';

type Units=Record<string,number>;
export type CommandKind='CITY'|'RALLY'|'SUPPORT'|'GARRISON'|'FRONTIER'|'WILDLIFE'|'CONTEST'|'JOURNEY'|'TRIAL';
export type CommandPhase='OUTBOUND'|'RETURNING'|'ASSEMBLY'|'STATIONED'|'DEFENDING'|'WORKING'|'RESERVED'|'AWAITING';
type Position={x:number;y:number};
type Duty={
 id:string|null;kind:CommandKind;role:'OWN'|'DEFENDER';slot:number;hero:number;
 units:Units;unitCount:number;pendingWounded:number;phase:CommandPhase;startedAtMs:number;
 deadlineMs:number|null;target:Point|null;position:Position|null;region:number|null;
};
const count=(u:Units)=>Object.values(u).reduce((n,v)=>n+v,0);
const point=(p:Point)=>({x:p.x,y:p.y});
function position(a:Point,b:Point,ppm:number):Position {
 const f=Math.max(0,Math.min(1000000,ppm))/1000000;
 return {x:Math.round((a.x+(b.x-a.x)*f)*1000)/1000,y:Math.round((a.y+(b.y-a.y)*f)*1000)/1000};
}
const fraction=(now:number,start:number,end:number)=>Math.floor(Math.max(0,Math.min(1,(now-start)/Math.max(1,end-start)))*1000000);
function phase(now:number,deadline:number,p:CommandPhase):CommandPhase{return now>=deadline?'AWAITING':p;}
function entry(base:Omit<Duty,'unitCount'|'pendingWounded'>,wounded:Units={}):Duty {
 const units={...base.units},unitCount=count(units),pendingWounded=count(wounded);
 if(!Number.isSafeInteger(unitCount)||!Number.isSafeInteger(pendingWounded)||pendingWounded<0||pendingWounded>unitCount||
  Object.entries(units).some(([k,n])=>!Number.isSafeInteger(n)||n<=0||!(/^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/).test(k))||
  Object.entries(wounded).some(([k,n])=>!Number.isSafeInteger(n)||n<0||n>(units[k]??0)))throw Error('MILITARY_LEDGER_INTEGRITY');
 if(base.slot===0&&(base.role!=='DEFENDER'||base.hero!==0||unitCount!==0)||base.slot!==0&&(!Number.isInteger(base.slot)||base.slot<1||base.slot>3||base.hero<1||unitCount<1))throw Error('MILITARY_LEDGER_INTEGRITY');
 return {...base,units,unitCount,pendingWounded};
}
type CommandReport={id:string;kind:CommandKind;atMs:number;status:string;role:'OWN'|'DEFENDER';unitCount:number|null;wounded:number|null;target:Point|null;region:number|null;detail:string|null;ownScore:number|null;opponentScore:number|null;groupScore:number|null};
function report(id:string,kind:CommandKind,atMs:number,status:string,opts:Partial<Omit<CommandReport,'id'|'kind'|'atMs'|'status'>>={}):CommandReport{
 return {id,kind,atMs,status,role:'OWN',unitCount:null,wounded:null,target:null,region:null,detail:null,ownScore:null,opponentScore:null,groupScore:null,...opts};
}
export function commandReports(s:State):CommandReport[]{
 const rows=[
  ...(s.cityReports??[]).map(r=>report(r.id,'CITY',r.atMs,r.outcome,{role:r.role==='DEFENDER'?'DEFENDER':'OWN',unitCount:r.units,wounded:r.wounded,target:point(r.to),ownScore:r.ownScore,opponentScore:r.otherScore})),
  ...(s.rallyReports??[]).map(r=>report(r.id,'RALLY',r.atMs,r.outcome,{role:r.role==='DEFENDER'?'DEFENDER':'OWN',unitCount:r.units,wounded:r.wounded,target:point(r.target),ownScore:r.ownScore,opponentScore:r.opponentScore,groupScore:r.groupScore})),
  ...(s.supportReports??[]).map(r=>report(r.id,'SUPPORT',r.atMs,r.outcome,{unitCount:r.count,wounded:r.wounded,target:point(r.to),ownScore:r.score})),
  ...(s.wildlife?.history??[]).map(r=>report(r.id,'WILDLIFE',r.atMs,r.status,{target:point(r),detail:String(r.level)})),
  ...frontier(s).history.map(r=>report(r.id,'FRONTIER',r.atMs,r.status,{wounded:r.wounded,region:r.region,detail:String(r.tier),ownScore:r.score})),
  ...trials(s).history.map(r=>report(r.id,'TRIAL',r.atMs,r.status,{wounded:r.wounded,detail:r.stage,ownScore:r.score})),
  ...adventureState(s).mail.map(r=>report(r.id,'JOURNEY',r.atMs,r.claimed?'CLAIMED':'UNCLAIMED',{detail:r.site}))
 ];
 return rows.sort((a,b)=>b.atMs-a.atMs||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id)).slice(0,24);
}
export function corpsCommandView(s:State,now:number){
 const duties:Duty[]=[];
 for(const m of marchView(s,now).activeMarches){
  const defender=m.role==='DEFENDER',deadline=m.returnAtMs??m.arriveAtMs;
  duties.push(entry({id:m.id,kind:'CITY',role:defender?'DEFENDER':'OWN',slot:m.slot,hero:m.hero,units:m.units,
   startedAtMs:m.departAtMs,deadlineMs:deadline,phase:phase(now,deadline,defender?'DEFENDING':m.returnAtMs!==null?'RETURNING':'OUTBOUND'),
   target:point(m.to),position:defender?point(m.to):position(m.from,m.to,m.movement.progressPpm),region:null},m.wounded));
 }
 const r=rallyPersonalView(s,now).active;
 if(r){
  const defender=r.role==='DEFENDER',deadline=r.returnAtMs??r.arriveAtMs,move=r.movement;
  duties.push(entry({id:r.id,kind:'RALLY',role:defender?'DEFENDER':'OWN',slot:r.slot,hero:r.hero,units:r.units,startedAtMs:r.joinedAtMs,
   deadlineMs:deadline,phase:deadline===null?'ASSEMBLY':phase(now,deadline,defender?'DEFENDING':r.returnAtMs!==null?'RETURNING':'OUTBOUND'),
   target:point(r.target),position:defender?point(r.target):move?position(r.home,r.target,move.progressPpm):point(r.home),region:null},r.wounded));
 }
 const support=supportView(s,now).active;
 if(support){
  const returning=support.returnAtMs!==null,arrived=now>=support.arriveAtMs;
  const deadline=returning?support.returnAtMs:arrived?support.stationUntilMs??null:support.arriveAtMs;
  duties.push(entry({id:support.id,kind:'SUPPORT',role:'OWN',slot:support.slot,hero:support.hero,units:support.units,
   startedAtMs:support.departAtMs,deadlineMs:deadline,phase:deadline!==null&&now>=deadline?'AWAITING':returning?'RETURNING':arrived?'STATIONED':'OUTBOUND',
   target:point(support.to),position:position(support.from,support.to,support.movement.progressPpm),region:null},support.wounded));
 }
 const g=s.standingGarrison;
 if(g) duties.push(entry({id:null,kind:'GARRISON',role:'OWN',slot:g.slot,hero:g.hero,units:g.units,startedAtMs:g.assignedAtMs,
  deadlineMs:null,phase:'STATIONED',target:s.home?point(s.home):null,position:s.home?point(s.home):null,region:null}));
 for(const f of fieldMissionView(s)){
  const source=f.kind==='FRONTIER'?s.frontier!.active!:f.kind==='WILDLIFE'?s.wildlife!.active!:s.landDuty!;
  const p=fieldMissionPhase(f,now);
  const actual=p==='OUTBOUND'?position(f.from,f.target,fraction(now,f.startsAtMs,f.arrivesAtMs!)):
   p==='RETURNING'?position(f.target,f.from,fraction(now,f.workEndsAtMs,f.returnAtMs!)):p==='EXPIRED'&&f.kind==='FRONTIER'?point(f.from):point(f.target);
  const deadline=p==='OUTBOUND'?f.arrivesAtMs:p==='WORKING'||p==='RESERVED'?f.workEndsAtMs:p==='RETURNING'?f.returnAtMs:f.visibleUntilMs;
  duties.push(entry({id:f.id,kind:f.kind,role:'OWN',slot:f.slot,hero:source.hero,units:source.units,startedAtMs:f.startsAtMs,
   phase:p==='EXPIRED'?'AWAITING':p,deadlineMs:deadline,target:point(f.target),position:actual,region:f.kind==='FRONTIER'?s.frontier!.active!.region:null}));
 }
 for(const j of adventureState(s).active) duties.push(entry({id:j.id,kind:'JOURNEY',role:'OWN',slot:j.slot,hero:j.hero,units:j.units,
  startedAtMs:j.startsAtMs,deadlineMs:j.endsAtMs,phase:phase(now,j.endsAtMs,'WORKING'),target:null,position:null,region:null}));
 const trial=trials(s).active;
 if(trial) duties.push(entry({id:trial.id,kind:'TRIAL',role:'OWN',slot:trial.slot,hero:trial.hero,units:trial.units,startedAtMs:trial.startsAtMs,
  deadlineMs:trial.endsAtMs,phase:phase(now,trial.endsAtMs,'WORKING'),target:null,position:null,region:null}));
 const active=duties.filter(d=>d.slot!==0),slots=new Set<number>(),heroes=new Set<number>();
 for(const d of active){
  if(slots.has(d.slot)||heroes.has(d.hero))throw Error('MILITARY_LEDGER_INTEGRITY');
  slots.add(d.slot);heroes.add(d.hero);
 }
 const slotsView=[1,2,3].map(slot=>{
  const template=getFormation(s,slot),own=active.find(d=>d.slot===slot),heroDuty=active.find(d=>d.hero===template.hero);
  return {slot,editLocked:!!own,kind:own?.kind??null,heroCommittedSlot:heroDuty?.slot??null};
 });
 const away=duties.filter(d=>d.kind!=='GARRISON').reduce((n,d)=>n+d.unitCount,0),stationed=duties.filter(d=>d.kind==='GARRISON').reduce((n,d)=>n+d.unitCount,0);
 return {schema:1,observedAtMs:now,duties:duties.sort((a,b)=>a.slot-b.slot||a.kind.localeCompare(b.kind)),slots:slotsView,away,stationed,reports:commandReports(s)};
}
