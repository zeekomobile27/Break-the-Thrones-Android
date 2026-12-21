// A receipt binds one authenticated user's request ID to an immutable method and
// canonical JSON digest. No response snapshot, personal data or raw action is stored.
import {createHash} from 'node:crypto';
export const JOURNALED_METHODS=new Set([
 'joinWorld','palaceAction','gameAction','donateAllianceProject','allianceAction',
 'requestAllianceHelp','giveAllianceHelp','provinceAction','allianceCharterAction',
 'royalCourtAction','diplomacyAction','royalDispatchAction','claimCompensation'
]);
export type JournalRequest={method:string;id:string;digest:string;payload:Record<string,unknown>};
type Receipt={version:1;method:string;digest:string;status:'ACCEPTED'|'CLOSED';recordedAtMs:number};
export type JournalStatus=Receipt['status']|'NOT_FOUND'|'CONFLICT'|'UNVERIFIED';
function plain(raw:unknown):raw is Record<string,unknown>{
 return raw!==null&&typeof raw==='object'&&!Array.isArray(raw)&&(Object.getPrototypeOf(raw)===Object.prototype||Object.getPrototypeOf(raw)===null);
}
export function hasRequestId(raw:unknown){return plain(raw)&&Object.hasOwn(raw,'requestId');}
export function parseJournal(method:unknown,raw:unknown):JournalRequest{
 if(typeof method!=='string'||!JOURNALED_METHODS.has(method)||!plain(raw)||typeof raw.requestId!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw.requestId)))throw Error('JOURNAL_INVALID_REQUEST');
 const {requestId:id,...payload}=raw;
 // Limit traversal before sorting or hashing. Strings and keys are bounded by the
 // encoded JSON budget, with a conservative cumulative UTF-16 count during traversal.
 let items=0,chars=0;
 function encode(v:unknown,depth:number):string{
  if(++items>2048||depth>12)throw Error('JOURNAL_REQUEST_TOO_LARGE');
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
  if(typeof v==='string'){chars+=v.length;if(chars>32768)throw Error('JOURNAL_REQUEST_TOO_LARGE');return JSON.stringify(v);}
  if(Array.isArray(v))return '['+v.map(x=>encode(x,depth+1)).join(',')+']';
  if(!plain(v))throw Error('JOURNAL_INVALID_REQUEST');
  const keys=Object.keys(v);if(keys.length>2048-items)throw Error('JOURNAL_REQUEST_TOO_LARGE');
  return '{'+keys.sort().map(k=>encode(k,depth+1)+':'+encode(v[k],depth+1)).join(',')+'}';
 }
 const encoded=encode(payload,0);let bytes=0;
 for(const c of encoded){const p=c.codePointAt(0)!;bytes+=p<=127?1:p<=2047?2:p<=65535?3:4;}
 if(bytes>32768)throw Error('JOURNAL_REQUEST_TOO_LARGE');
 return {method,id:id.toLowerCase(),digest:createHash('sha256').update(encoded).digest('hex'),payload};
}
export function newReceipt(j:JournalRequest,status:Receipt['status'],now:number):Receipt{
 return {version:1,method:j.method,digest:j.digest,status,recordedAtMs:now};
}
export function journalStatus(j:JournalRequest,raw:unknown,exists:boolean):{status:JournalStatus;recordedAtMs:number|null}{
 if(!exists)return {status:'NOT_FOUND',recordedAtMs:null};
 if(!plain(raw)||Object.keys(raw).length!==5||raw.version!==1||typeof raw.method!=='string'||!JOURNALED_METHODS.has(raw.method)||typeof raw.digest!=='string'||!(/^[a-f0-9]{64}$/.test(raw.digest))||(raw.status!=='ACCEPTED'&&raw.status!=='CLOSED')||typeof raw.recordedAtMs!=='number'||!Number.isSafeInteger(raw.recordedAtMs)||raw.recordedAtMs<0)return {status:'UNVERIFIED',recordedAtMs:null};
 if(raw.method!==j.method||raw.digest!==j.digest)return {status:'CONFLICT',recordedAtMs:null};
 return {status:raw.status,recordedAtMs:raw.recordedAtMs};
}
