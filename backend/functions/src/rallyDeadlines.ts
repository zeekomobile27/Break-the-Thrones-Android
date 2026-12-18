// Internal realm-scoped tasks. Group tasks track the current assembly/march.
// Personal return tasks survive replacement of the alliance board.
import {createHash} from 'node:crypto';
import {validId,validTag} from './alliance';
import {validKingdom,type KingdomId} from './kingdoms';
import type {RallyRecord,RallyDuty} from './rallies';
export const RALLY_DEADLINE_BATCH=20;
export type RallyDeadline={id:string;realm:KingdomId;tag:string;rallyId:string;phase:'ASSEMBLY'|'ARRIVAL'|'RETURN';uid:string|null;dueAtMs:number;runAtMs:number;attempts:number};
export const rallyGroupKey=(id:string)=>'g_'+id;
export const rallyReturnKey=(id:string,uid:string)=>'r_'+id+'_'+createHash('sha256').update(uid).digest('hex');
const fail=():never=>{throw Error('RALLY_DEADLINE_INTEGRITY');};
const validUid=(uid:unknown):uid is string=>typeof uid==='string'&&uid.length>0&&uid.length<=128&&!uid.includes('/');
const validTime=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export function rallyGroupDeadline(r:RallyRecord):RallyDeadline|null{
 if(r.phase==='CLOSED')return null;
 if(!validKingdom(r.realm))return fail();
 const dueAtMs=r.phase==='ASSEMBLY'?r.expiresAtMs:r.arriveAtMs;
 if(!validTime(dueAtMs))return fail();
 return {id:rallyGroupKey(r.id),realm:r.realm,tag:r.tag,rallyId:r.id,phase:r.phase==='ASSEMBLY'?'ASSEMBLY':'ARRIVAL',uid:null,dueAtMs,runAtMs:dueAtMs,attempts:0};
}
export function rallyReturnDeadline(uid:string,t:RallyDuty):RallyDeadline{
 if(!validUid(uid)||!validKingdom(t.realm)||t.role!=='MEMBER'||!validTime(t.returnAtMs))return fail();
 return {id:rallyReturnKey(t.id,uid),realm:t.realm,tag:t.tag,rallyId:t.id,phase:'RETURN',uid,dueAtMs:t.returnAtMs,runAtMs:t.returnAtMs,attempts:0};
}
export function checkRallyDeadline(raw:unknown,id:string,realm:KingdomId):RallyDeadline{
 const t=raw as RallyDeadline,keys=['id','realm','tag','rallyId','phase','uid','dueAtMs','runAtMs','attempts'];
 if(!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).length!==keys.length||!keys.every(k=>Object.hasOwn(t,k))||t.id!==id||!validKingdom(realm)||t.realm!==realm||!validTag(t.tag)||!validId(t.rallyId)||!validTime(t.dueAtMs)||!validTime(t.runAtMs)||t.runAtMs<t.dueAtMs||!Number.isSafeInteger(t.attempts)||t.attempts<0||t.attempts>10||t.attempts===0&&t.runAtMs!==t.dueAtMs)return fail();
 if(t.phase==='RETURN'){if(!validUid(t.uid)||id!==rallyReturnKey(t.rallyId,t.uid))return fail();}
 else if(!['ASSEMBLY','ARRIVAL'].includes(t.phase)||t.uid!==null||id!==rallyGroupKey(t.rallyId))return fail();
 return t;
}
export function verifyRallyDeadline(t:RallyDeadline,expected:RallyDeadline|null){
 if(!expected||t.id!==expected.id||t.realm!==expected.realm||t.tag!==expected.tag||t.rallyId!==expected.rallyId||t.phase!==expected.phase||t.uid!==expected.uid||t.dueAtMs!==expected.dueAtMs)fail();
}
// A failing reservation must not starve later due work. Only queue scheduling changes;
 // the authoritative event deadline remains untouched.
export function retryRallyDeadline(t:RallyDeadline,now:number):RallyDeadline{
 const attempts=Math.min(10,t.attempts+1),delay=Math.min(15*60000,30000*2**(attempts-1));
 return {...t,attempts,runAtMs:Math.max(now,t.dueAtMs)+delay};
}
