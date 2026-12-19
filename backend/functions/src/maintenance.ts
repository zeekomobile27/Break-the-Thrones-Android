// Persistent scheduling metadata only; domain workers retain their own transactional idempotency.
import {KINGDOMS,MAX_KINGDOMS,type KingdomId} from './kingdoms';
export const LEASE_MS=10*60_000,MAX_LANES_PER_TICK=4,MAX_MAINTENANCE_BATCH=8;
export const WORKERS=['CITY','RALLY','SUPPORT','WORLD','GOVERNANCE','PERSONAL'] as const;
export type Worker=typeof WORKERS[number]|'COMPENSATION';
export type Lane={id:string;realm:KingdomId|null;worker:Worker};
export const lanesFor=(ids:readonly KingdomId[]):readonly Lane[]=>[...ids.flatMap(id=>WORKERS.map(worker=>({id:id+'-'+worker,realm:id,worker}))),{id:'global-COMPENSATION',realm:null,worker:'COMPENSATION'}];
export const LANES=lanesFor(KINGDOMS.map(k=>k.id));
export const MAX_REGISTRY_LANES=MAX_KINGDOMS*WORKERS.length+1;
type Lease={token:string;untilMs:number};
export type LaneState={version:1;id:string;epoch:number;lease:Lease|null;nextAtMs:number;lastStartAtMs:number|null;lastFinishAtMs:number|null;lastSuccessAtMs:number|null;failures:number;recoveries:number;lastFailure:string|null;lastCounts:Record<string,number>|null};
const fail=():never=>{throw Error('MAINTENANCE_STATE_INTEGRITY');};
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const nullableTime=(v:unknown)=>v===null||int(v);
const exact=(v:unknown,keys:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const tokenOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const countsOk=(v:unknown):v is Record<string,number>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length<=20&&Object.entries(v).every(([k,n])=>/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(k)&&int(n));
const at=(v:number)=>{if(!int(v))return fail();return v;};
export function readLane(lane:Lane,raw:unknown):LaneState{
 if(raw===undefined)return {version:1,id:lane.id,epoch:0,lease:null,nextAtMs:0,lastStartAtMs:null,lastFinishAtMs:null,lastSuccessAtMs:null,failures:0,recoveries:0,lastFailure:null,lastCounts:null};
 const s=raw as LaneState;
 if(!exact(s,['version','id','epoch','lease','nextAtMs','lastStartAtMs','lastFinishAtMs','lastSuccessAtMs','failures','recoveries','lastFailure','lastCounts'])||s.version!==1||s.id!==lane.id||!int(s.epoch)||!int(s.nextAtMs)||!nullableTime(s.lastStartAtMs)||!nullableTime(s.lastFinishAtMs)||!nullableTime(s.lastSuccessAtMs)||!int(s.failures)||s.failures>12||!int(s.recoveries)||s.recoveries>s.epoch||!(s.lastFailure===null||typeof s.lastFailure==='string'&&/^[A-Z_]{1,48}$/.test(s.lastFailure))||!(s.lastCounts===null||countsOk(s.lastCounts)))return fail();
 if(s.lease!==null&&(!exact(s.lease,['token','untilMs'])||!tokenOk(s.lease.token)||!int(s.lease.untilMs)||s.lastStartAtMs===null||s.lease.untilMs!==s.lastStartAtMs+LEASE_MS||s.epoch===0))return fail();
 if(s.lastSuccessAtMs!==null&&(s.lastFinishAtMs===null||s.lastSuccessAtMs>s.lastFinishAtMs)||s.lastFinishAtMs!==null&&(s.lastStartAtMs===null||s.lastFinishAtMs>s.lastStartAtMs&&s.lease!==null))return fail();
 return s;
}
export const eligibleAt=(s:LaneState)=>s.lease?s.lease.untilMs:s.nextAtMs;
export function claimLane(lane:Lane,prior:LaneState,token:string,now:number):LaneState|null{
 if(!tokenOk(token)||!int(now)||now>Number.MAX_SAFE_INTEGER-LEASE_MS) return fail();
 if(eligibleAt(prior)>now)return null;
 return readLane(lane,{...prior,epoch:at(prior.epoch+1),lease:{token,untilMs:now+LEASE_MS},lastStartAtMs:now,recoveries:at(prior.recoveries+Number(prior.lease!==null))});
}
export function finishLane(lane:Lane,prior:LaneState,epoch:number,token:string,now:number,counts:Record<string,number>|null,batch:number):LaneState|null{
 if(!int(now)||!int(batch)||batch<1||batch>MAX_MAINTENANCE_BATCH||counts!==null&&!countsOk(counts))return fail();
 if(!prior.lease||prior.epoch!==epoch||prior.lease.token!==token||now>=prior.lease.untilMs||now<prior.lastStartAtMs!)return null;
 const partial=counts!==null&&Object.entries(counts).some(([k,v])=>/failed$|quarantined$/i.test(k)&&v>0),ok=counts!==null&&!partial;
 const failures=ok?0:Math.min(12,prior.failures+1);
 const delay=ok?(lane.worker==='COMPENSATION'?300_000:(counts!.examined??0)>=batch?5_000:30_000):Math.min(300_000,5_000*2**(failures-1));
 return readLane(lane,{...prior,lease:null,nextAtMs:at(now+delay),lastFinishAtMs:now,lastSuccessAtMs:ok?now:prior.lastSuccessAtMs,failures,lastFailure:ok?null:partial?'WORKER_PARTIAL_FAILURE':'WORKER_EXCEPTION',lastCounts:counts});
}
