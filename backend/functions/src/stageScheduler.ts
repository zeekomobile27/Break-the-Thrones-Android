// Persistent scheduler coordination, not game state. Lane transactions own all game changes.
import {access,type Env} from './stageAccess';
import {LANES,MAX_REGISTRY_LANES,MAX_LANES_PER_TICK,MAX_MAINTENANCE_BATCH} from './maintenance';
export const SCHEDULER_REGION='europe-west1',SCHEDULER_NAME='stageMaintenance';
export const SCHEDULER_INTERVAL_MS=60_000,SCHEDULER_LEASE_MS=180_000,SCHEDULER_SOFT_MS=45_000,SCHEDULER_STALE_MS=180_000;
export const SCHEDULER_MAX_WAVES=Math.ceil(LANES.length/MAX_LANES_PER_TICK);
export const SCHEDULER_BATCH=MAX_MAINTENANCE_BATCH;
export type ScheduleSummary={waves:number,attempted:number,succeeded:number,failed:number,invalid:number,degraded:number,leased:number,saturated:number,remainingDue:number,examined:number,cutoff:boolean};
type SummaryRecord={slot:number,finishedAtMs:number,summary:ScheduleSummary};
export type SchedulerState={version:1,epoch:number,slot:number,startedAtMs:number,lease:{token:string,untilMs:number}|null,recoveries:number,last:SummaryRecord|null};
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const tok=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const exact=(v:unknown,k:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const fail=():never=>{throw Error('STAGE_SCHEDULER_INTEGRITY');};
export function schedulerProject(env:Env):string|null{
 const cfg=access(env);
 return (cfg.mode==='STAGE'&&env.BTT_STAGE_SCHEDULER_ENABLED==='true'||cfg.mode==='LIVE'&&env.BTT_LIVE_SCHEDULER_ENABLED==='true')?cfg.project:null;
}
export function eventSlot(project:string,event:{jobName?:unknown,scheduleTime?:unknown},now:number):number{
 const name='projects/'+project+'/locations/'+SCHEDULER_REGION+'/jobs/firebase-schedule-'+SCHEDULER_NAME+'-'+SCHEDULER_REGION;
 if(event.jobName!==name||typeof event.scheduleTime!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(event.scheduleTime)||!int(now))throw Error('STAGE_SCHEDULER_EVENT');
 const at=Date.parse(event.scheduleTime);
 if(!int(at)||at>now+15_000||now-at>3*SCHEDULER_INTERVAL_MS)throw Error('STAGE_SCHEDULER_EVENT');
 return Math.floor(at/SCHEDULER_INTERVAL_MS);
}
export function checkSummary(raw:unknown):ScheduleSummary{
 const r=raw as ScheduleSummary;
 if(!exact(r,['waves','attempted','succeeded','failed','invalid','degraded','leased','saturated','remainingDue','examined','cutoff'])||
  !['waves','attempted','succeeded','failed','invalid','degraded','leased','saturated','remainingDue','examined'].every(k=>int(r[k as keyof ScheduleSummary]))||
  r.waves>SCHEDULER_MAX_WAVES||r.attempted>SCHEDULER_MAX_WAVES*MAX_LANES_PER_TICK||r.attempted>r.waves*MAX_LANES_PER_TICK||r.succeeded+r.failed!==r.attempted||r.saturated>r.attempted||r.invalid>MAX_REGISTRY_LANES||r.degraded>MAX_REGISTRY_LANES||r.leased>MAX_REGISTRY_LANES||r.remainingDue>MAX_REGISTRY_LANES||r.examined>10000||typeof r.cutoff!=='boolean')return fail();
 return r;
}
export function readScheduler(raw:unknown):SchedulerState|null{
 if(raw===undefined)return null;
 const s=raw as SchedulerState;
 if(!exact(s,['version','epoch','slot','startedAtMs','lease','recoveries','last'])||s.version!==1||!int(s.epoch)||s.epoch<1||!int(s.slot)||!int(s.startedAtMs)||s.startedAtMs>Number.MAX_SAFE_INTEGER-SCHEDULER_LEASE_MS||s.slot>Math.floor((s.startedAtMs+15000)/SCHEDULER_INTERVAL_MS)||!int(s.recoveries)||s.recoveries>=s.epoch)return fail();
 if(s.lease!==null&&(!exact(s.lease,['token','untilMs'])||!tok(s.lease.token)||!int(s.lease.untilMs)||s.lease.untilMs!==s.startedAtMs+SCHEDULER_LEASE_MS))return fail();
 if(s.last!==null){
  if(!exact(s.last,['slot','finishedAtMs','summary'])||!int(s.last.slot)||!int(s.last.finishedAtMs)||s.last.slot>s.slot||s.last.finishedAtMs+15000<s.last.slot*SCHEDULER_INTERVAL_MS)return fail();
  checkSummary(s.last.summary);
  if(s.lease===null?(s.last.slot!==s.slot||s.last.finishedAtMs<s.startedAtMs||s.last.finishedAtMs>=s.startedAtMs+SCHEDULER_LEASE_MS):(s.last.slot>=s.slot||s.last.finishedAtMs>s.startedAtMs))return fail();
 }else if(s.lease===null)return fail();
 return s;
}
export function claimScheduler(prior:SchedulerState|null,slot:number,token:string,now:number):SchedulerState|null{
 if(!int(slot)||!tok(token)||!int(now)||now>Number.MAX_SAFE_INTEGER-SCHEDULER_LEASE_MS||slot>Math.floor((now+15000)/SCHEDULER_INTERVAL_MS))return fail();
 if(prior&&now<prior.startedAtMs)return fail();
 if(prior&&(slot<=prior.slot||prior.lease&&prior.lease.untilMs>now))return null;
 return readScheduler({version:1,epoch:(prior?.epoch??0)+1,slot,startedAtMs:now,lease:{token,untilMs:now+SCHEDULER_LEASE_MS},recoveries:(prior?.recoveries??0)+Number(!!prior?.lease),last:prior?.last??null});
}
export function ownsScheduler(prior:SchedulerState|null,slot:number,epoch:number,token:string,now:number):boolean{
 return !!prior?.lease&&prior.slot===slot&&prior.epoch===epoch&&prior.lease.token===token&&now>=prior.startedAtMs&&now<prior.lease.untilMs;
}
export function finishScheduler(prior:SchedulerState|null,slot:number,epoch:number,token:string,now:number,summary:ScheduleSummary):SchedulerState|null{
 checkSummary(summary);
 if(!ownsScheduler(prior,slot,epoch,token,now))return null;
 return readScheduler({...prior!,lease:null,last:{slot,finishedAtMs:now,summary}});
}
export function schedulerView(enabled:boolean,raw:unknown,now:number){
 const base={serverTimeMs:now,enabled,intervalMs:SCHEDULER_INTERVAL_MS,status:'DISABLED',lastStartAtMs:null as number|null,lastFinishAtMs:null as number|null,summary:null as ScheduleSummary|null};
 if(!enabled)return base;
 try{
  const s=readScheduler(raw);if(!s)return {...base,status:'AWAITING_FIRST_TICK'};
  const last=s.last,summary=last?.summary??null;
  const status=now<s.startedAtMs||last&&now<last.finishedAtMs?'INTEGRITY_ERROR':s.lease?(s.lease.untilMs<=now?'STALE':'RUNNING'):
   !last||now-last.finishedAtMs>=SCHEDULER_STALE_MS?'STALE':
   summary!.failed||summary!.invalid||summary!.degraded?'DEGRADED':summary!.cutoff||summary!.remainingDue||summary!.saturated||summary!.leased?'PARTIAL':'HEALTHY';
  return {...base,status,lastStartAtMs:s.startedAtMs,lastFinishAtMs:last?.finishedAtMs??null,summary};
 }catch{return {...base,status:'INTEGRITY_ERROR'};}
}
