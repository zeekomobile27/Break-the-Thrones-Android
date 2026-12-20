// Private, bounded realm jobs. Keys bind the canonical event, location, and player.
import {createHash} from 'node:crypto';
import {validKingdom,type KingdomId} from './kingdoms';
import {validCoord,type Point} from './world';
export const WORLD_DEADLINE_BATCH=20;
export type WorldDeadlineKind='WILD'|'CONTEST'|'DUTY'|'PALACE';
export type WorldDeadline=Point & {id:string;realm:KingdomId;kind:WorldDeadlineKind;eventId:string;uid:string|null;dueAtMs:number;runAtMs:number;attempts:number};
export function worldDeadlineKey(realm:KingdomId,kind:WorldDeadlineKind,p:Point,eventId:string,uid:string|null){return createHash('sha256').update(JSON.stringify([realm,kind,p.x,p.y,eventId,uid])).digest('hex');}
export function worldDeadline(realm:KingdomId,kind:WorldDeadlineKind,p:Point,eventId:string,uid:string|null,dueAtMs:number):WorldDeadline{
 const id=worldDeadlineKey(realm,kind,p,eventId,uid);
 return checkWorldDeadline({id,realm,kind,x:p.x,y:p.y,eventId,uid,dueAtMs,runAtMs:dueAtMs,attempts:0},id,realm);
}
export function checkWorldDeadline(raw:unknown,id:string,realm:KingdomId):WorldDeadline{
 const t=raw as WorldDeadline,keys=['id','realm','kind','x','y','eventId','uid','dueAtMs','runAtMs','attempts'];
 if(!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).length!==keys.length||!keys.every(k=>Object.hasOwn(t,k))||t.id!==id||t.realm!==realm||!validKingdom(realm)||!['WILD','CONTEST','DUTY','PALACE'].includes(t.kind)||!validCoord(t.x)||!validCoord(t.y)||typeof t.eventId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(t.eventId)||/^__.*__$/.test(t.eventId)||(t.kind==='CONTEST'?t.uid!==null:typeof t.uid!=='string'||!t.uid||t.uid.includes('/')||t.uid.length>128)||!Number.isSafeInteger(t.dueAtMs)||t.dueAtMs<1||!Number.isSafeInteger(t.runAtMs)||t.runAtMs<t.dueAtMs||!Number.isSafeInteger(t.attempts)||t.attempts<0||t.attempts>10||worldDeadlineKey(realm,t.kind,t,t.eventId,t.uid)!==id)throw Error('WORLD_DEADLINE_INTEGRITY');
 return t;
}
export function retryWorldDeadline(t:WorldDeadline,now:number){const attempts=Math.min(10,t.attempts+1);return {...t,attempts,runAtMs:Math.max(now,t.dueAtMs)+Math.min(900000,30000*2**(attempts-1))};}
