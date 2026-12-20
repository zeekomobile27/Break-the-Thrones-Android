// One private operational agenda from the same authoritative snapshot as the city and army.
// This is a read model only. A deadline marks a refresh boundary, never client settlement.
import type {State,Job} from './engine';
import type {Point} from './world';
import {activeExpeditions} from './world';
import type {corpsCommandView} from './corpsCommand';
type Command=ReturnType<typeof corpsCommandView>;
type Group='WORK'|'ARMY'|'CARAVAN'|'PROTECTION';
type Phase='RUNNING'|'ACTIVE'|'AWAITING'|'OUTBOUND'|'RETURNING'|'ASSEMBLY'|'STATIONED'|'DEFENDING'|'WORKING'|'RESERVED'|'GATHERING';
type Row={key:string;group:Group;kind:string;id:string|null;jobId:string|null;subject:string|null;phase:Phase;nextAtMs:number|null;finishAtMs:number|null;target:Point|null;slot:number|null;unitCount:number|null;defender:boolean;region:number|null};
const point=(p:Point):Point=>({x:p.x,y:p.y});
const fail=():never=>{throw Error('CITY_OPERATION_VIEW_INTEGRITY');};
const linkedKinds:Record<string,Job['kind']>={FRONTIER:'FRONTIER',TRIAL:'BANNER_TRIAL',JOURNEY:'ROYAL_JOURNEY'};
export function cityOperations(s:State,now:number,command:Command){
 if(command.observedAtMs!==now) return fail();
 const rows:Row[]=[],consumed=new Set<string>(),jobs=new Map(s.jobs.map(j=>[j.id,j]));
 function link(id:string|null,kind:Job['kind']):Job{
  const job=id===null?undefined:jobs.get(id);
  if(!job||job.kind!==kind||consumed.has(job.id))return fail();
  consumed.add(job.id);return job;
 }
 for(const d of command.duties){
  const linked=linkedKinds[d.kind],job=linked?link(d.id,linked):null;
  rows.push({key:JSON.stringify(['ARMY',d.kind,d.id,d.slot,d.role]),group:'ARMY',kind:d.kind,id:d.id,jobId:job?.id??null,subject:job?.target??null,
   phase:d.phase,nextAtMs:d.deadlineMs,finishAtMs:job?.endsAtMs??(d.phase==='RETURNING'?d.deadlineMs:null),
   target:d.target?point(d.target):null,slot:d.slot,unitCount:d.unitCount,defender:d.role==='DEFENDER',region:d.region});
 }
 for(const e of activeExpeditions(s)){
  const job=link(e.id,'EXPLORE'),gather=e.gatherEndsAtMs??e.arrivesAtMs+60000;
  const phase=now>=e.endsAtMs?'AWAITING':now>=gather?'RETURNING':now>=e.arrivesAtMs?'GATHERING':'OUTBOUND';
  const next=phase==='OUTBOUND'?e.arrivesAtMs:phase==='GATHERING'?gather:e.endsAtMs;
  rows.push({key:JSON.stringify(['CARAVAN',e.id]),group:'CARAVAN',kind:e.mode??'SMALL',id:e.id,jobId:job.id,subject:e.resource,phase,
   nextAtMs:next,finishAtMs:job.endsAtMs,target:{x:e.x,y:e.y},slot:null,unitCount:null,defender:false,region:null});
 }
 for(const j of s.jobs)if(!consumed.has(j.id)){
  if(['FRONTIER','ROYAL_JOURNEY','BANNER_TRIAL','EXPLORE'].includes(j.kind))return fail();
  consumed.add(j.id);
  rows.push({key:JSON.stringify(['WORK',j.id]),group:'WORK',kind:j.kind,id:j.id,jobId:j.id,subject:j.target,phase:now>=j.endsAtMs?'AWAITING':'RUNNING',
   nextAtMs:j.endsAtMs,finishAtMs:j.endsAtMs,target:null,slot:null,unitCount:null,defender:false,region:null});
 }
 for(const [kind,end] of [['VIP',s.vip.activeUntilMs],['SHIELD',s.shieldUntilMs]] as const)if(end>now){
  rows.push({key:JSON.stringify(['PROTECTION',kind]),group:'PROTECTION',kind,id:null,jobId:null,subject:null,phase:'ACTIVE',
   nextAtMs:end,finishAtMs:end,target:null,slot:null,unitCount:null,defender:false,region:null});
 }
 if(consumed.size!==jobs.size||new Set(rows.map(r=>r.key)).size!==rows.length)return fail();
 if(rows.some(r=>r.nextAtMs!==null&&(!Number.isSafeInteger(r.nextAtMs)||r.nextAtMs<0)||r.finishAtMs!==null&&(!Number.isSafeInteger(r.finishAtMs)||r.finishAtMs<0)))return fail();
 const timed=rows.filter(r=>r.nextAtMs!==null);
 return {schema:1,observedAtMs:now,playerRevision:s.revision,realm:s.home?.realm??null,home:s.home?point(s.home):null,
  counts:{jobs:s.jobs.length,army:command.duties.length,caravans:rows.filter(r=>r.group==='CARAVAN').length,protection:rows.filter(r=>r.group==='PROTECTION').length,
   incoming:command.duties.filter(d=>d.role==='DEFENDER').length,away:command.away,stationed:command.stationed},
  nextAtMs:timed.length?Math.min(...timed.map(r=>r.nextAtMs!)):null,
  rows:rows.sort((a,b)=> (a.nextAtMs??Number.MAX_SAFE_INTEGER)-(b.nextAtMs??Number.MAX_SAFE_INTEGER)||a.key.localeCompare(b.key))};
}
