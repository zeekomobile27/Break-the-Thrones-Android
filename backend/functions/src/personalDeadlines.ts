import {createHash} from 'node:crypto';
import type {State} from './engine';
import {validKingdom,type KingdomId} from './kingdoms';

export const PERSONAL_DEADLINE_BATCH=20;
export type PersonalDeadline={id:string;uid:string;realm:KingdomId;dueAtMs:number;runAtMs:number;attempts:number;signature:string};
const time=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const validUid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\/\u0000]/.test(v)&&v!=='.'&&v!=='..'&&!/^__.*__$/.test(v);
export function personalDeadlineKey(uid:string){if(!validUid(uid))throw Error('PERSONAL_DEADLINE_INTEGRITY');return hash(['personal-v1',uid]);}
// No passive production task, no polling per second, and no device timer. An active
// construction/training/etc. or a VIP modifier boundary is sufficient to wake the player.
export function personalDeadline(uid:string,realm:KingdomId,s:State):PersonalDeadline|null{
 if(!validKingdom(realm))throw Error('PERSONAL_DEADLINE_INTEGRITY');
 const id=personalDeadlineKey(uid),jobs=s.jobs.map(j=>[j.id,j.kind,j.target,j.endsAtMs,j.amount]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
 const vip=s.vip.activeUntilMs>s.production.atMs?s.vip.activeUntilMs:null;
 const due=Math.min(...s.jobs.map(j=>j.endsAtMs),vip??Infinity);
 if(due===Infinity)return null;
 if(!time(due))throw Error('PERSONAL_DEADLINE_INTEGRITY');
 return {id,uid,realm,dueAtMs:due,runAtMs:due,attempts:0,signature:hash([jobs,vip])};
}
export function checkPersonalDeadline(raw:unknown,id:string,realm:KingdomId):PersonalDeadline{
 const t=raw as PersonalDeadline;
 if(!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).length!==7||!['id','uid','realm','dueAtMs','runAtMs','attempts','signature'].every(k=>Object.hasOwn(t,k))||!validUid(t.uid)||t.id!==id||id!==personalDeadlineKey(t.uid)||t.realm!==realm||!validKingdom(realm)||!time(t.dueAtMs)||!time(t.runAtMs)||t.runAtMs<t.dueAtMs||!time(t.attempts)||t.attempts>10||typeof t.signature!=='string'||!/^[a-f0-9]{64}$/.test(t.signature))throw Error('PERSONAL_DEADLINE_INTEGRITY');
 return t;
}
export function samePersonalDeadline(a:PersonalDeadline,b:PersonalDeadline){return a.id===b.id&&a.realm===b.realm&&a.dueAtMs===b.dueAtMs&&a.signature===b.signature;}
export function retryPersonalDeadline(t:PersonalDeadline,now:number):PersonalDeadline{const attempts=Math.min(10,t.attempts+1);return {...t,attempts,runAtMs:Math.max(now,t.dueAtMs)+Math.min(900000,30000*2**(attempts-1))};}
