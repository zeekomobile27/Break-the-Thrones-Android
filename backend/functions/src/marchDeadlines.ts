import {travelTimeline} from './marchBoosts';
// Private server work queue; no account, phone clock or client payload may enqueue a task.
// New battles are queued in their launch transaction. Legacy battles join at their next resolution.
import {validId} from './alliance';
import {validKingdom,type KingdomId} from './kingdoms';
import {cityReturnBase,type MarchRecord} from './cityMarch';
export const MARCH_DEADLINE_BATCH=20;
export type MarchDeadline={id:string;realm:KingdomId;attackerUid:string;phase:'ARRIVAL'|'RETURN';dueAtMs:number};
export function marchReturnAt(r:MarchRecord){if(r.resolution===null||r.closedAtMs===null)throw Error('MARCH_DEADLINE_INTEGRITY');return travelTimeline(r.closedAtMs,cityReturnBase(r,r.closedAtMs,r.resolution==='RECALLED'),r.returnBoosts,'RETURN').end;}
export function marchDeadline(r:MarchRecord):MarchDeadline {
 if(!validKingdom(r.realm))throw Error('MARCH_DEADLINE_INTEGRITY');
 return {id:r.id,realm:r.realm,attackerUid:r.attackerUid,phase:r.resolution===null?'ARRIVAL':'RETURN',dueAtMs:r.resolution===null?r.arriveAtMs:marchReturnAt(r)};
}
export function checkMarchDeadline(raw:unknown,id:string,realm:KingdomId):MarchDeadline{
 const t=raw as MarchDeadline;
 const keys=['id','realm','attackerUid','phase','dueAtMs'];
 if(!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).length!==keys.length||!keys.every(k=>Object.hasOwn(t,k))||!validId(id)||t.id!==id||t.realm!==realm||typeof t.attackerUid!=='string'||!t.attackerUid||t.attackerUid.includes('/')||t.attackerUid.length>128||!['ARRIVAL','RETURN'].includes(t.phase)||!Number.isSafeInteger(t.dueAtMs)||t.dueAtMs<0)throw Error('MARCH_DEADLINE_INTEGRITY');
 return t;
}
export function verifyMarchDeadline(t:MarchDeadline,r:MarchRecord){const expected=marchDeadline(r);if(t.id!==expected.id||t.realm!==expected.realm||t.attackerUid!==expected.attackerUid||t.phase!==expected.phase||t.dueAtMs!==expected.dueAtMs)throw Error('MARCH_DEADLINE_INTEGRITY');}

// A separate retry queue preserves the legacy active queue and authoritative travel time.
// A delayed worker must never extend an army's travel time or resurrect a newer action.
export type MarchRetry={version:1;task:MarchDeadline;runAtMs:number;attempts:number};
export function checkMarchRetry(raw:unknown,id:string,realm:KingdomId):MarchRetry{
 const r=raw as MarchRetry;
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==4||!['version','task','runAtMs','attempts'].every(k=>Object.hasOwn(r,k))||r.version!==1||!Number.isSafeInteger(r.attempts)||r.attempts<1||r.attempts>10||!Number.isSafeInteger(r.runAtMs))throw Error('MARCH_RETRY_INTEGRITY');
 const task=checkMarchDeadline(r.task,id,realm);
 if(r.runAtMs<=task.dueAtMs)throw Error('MARCH_RETRY_INTEGRITY');
 return r;
}
export function retryMarchDeadline(t:MarchDeadline,priorAttempts:number,now:number):MarchRetry{
 if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(priorAttempts)||priorAttempts<0||priorAttempts>10)throw Error('MARCH_RETRY_INTEGRITY');
 const attempts=Math.min(10,priorAttempts+1),runAtMs=Math.max(now,t.dueAtMs)+Math.min(900000,30000*2**(attempts-1));
 return checkMarchRetry({version:1,task:t,runAtMs,attempts},t.id,t.realm);
}
