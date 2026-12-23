import {SIEGE_POINT,type siegePersonalReport} from './palaceSiege';
import type {CompensationReceipt} from './compensations';
import {createHash} from 'node:crypto';
import type {State,Resources} from './engine';
import {militaryReportRows,militaryReportRef,type MilitaryReport} from './militaryReports';

export const MAIL_LIMIT=120;
export type MailStatus='UNREAD'|'READ'|'ARCHIVED';
export type Dispatch={id:string;category:'WORK'|'BATTLE'|'RALLY'|'SUPPORT'|'WILDLIFE'|'TRADE'|'CARAVAN'|'COMPENSATION'|'FIELD'|'PALACE';kind:string;target:string;atMs:number;x:number|null;y:number|null;units:number|null;wounded:number|null;resourceChange:Resources|null;military?:MilitaryReport};
export type Mailbox={version:1;revision:number;marks:Partial<Record<string,Exclude<MailStatus,'UNREAD'>>>};
const fail=():never=>{throw Error('MAIL_INTEGRITY');};
const idValid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const token=(v:unknown,max=160):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
export const mailStatus=(v:unknown):v is MailStatus=>v==='UNREAD'||v==='READ'||v==='ARCHIVED';
export function checkMailbox(raw:unknown):Mailbox{
 if(raw===undefined)return {version:1,revision:0,marks:{}};
 const m=raw as Mailbox;
 if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).length!==3||m.version!==1||!integer(m.revision)||!m.marks||typeof m.marks!=='object'||Array.isArray(m.marks)||Object.keys(m.marks).length>MAIL_LIMIT||Object.entries(m.marks).some(([id,status])=>!idValid(id)||status!=='READ'&&status!=='ARCHIVED'))return fail();
 return m;
}
// The inbox is a bounded read model of authoritative, retained reports; it is not a reward source.
// No client-authored text, sender, attachment, coordinates, or report contents are accepted.
export function dispatches(uid:string,s:State,now:number,compensations:CompensationReceipt[]=[],palace:ReturnType<typeof siegePersonalReport>[]=[]):Dispatch[]{
 const rows:Dispatch[]=[],seen=new Set<string>();
 const reports=militaryReportRows(s),byRef=new Map(reports.map(r=>[r.ref,r]));
 function add(category:Dispatch['category'],source:string,kind:string,target:string,atMs:number,point?:{x:number;y:number},units?:number,wounded?:number,resourceChange?:Resources,military?:MilitaryReport){
  if(!token(source)||!token(kind)||!token(target)||!integer(atMs)||point&&(!integer(point.x)||!integer(point.y)||point.x>999||point.y>999)||units!==undefined&&!integer(units)||wounded!==undefined&&!integer(wounded))return fail();
  if(resourceChange&&(!['wheat','iron','gold'].every(k=>Number.isSafeInteger(resourceChange[k as keyof Resources])&&Math.abs(resourceChange[k as keyof Resources])<=1_000_000_000_000)))return fail();
  if(atMs>now)return;
  const id=createHash('sha256').update(JSON.stringify(['dispatch-v1',uid,category,source,kind,target,atMs])).digest('hex');
  if(seen.has(id))return;seen.add(id);
  rows.push({id,category,kind,target,atMs,x:point?.x??null,y:point?.y??null,units:units??null,wounded:wounded??null,resourceChange:resourceChange??null,...(military?{military}:{})});
 }
 const loot=(r:Resources|undefined,loss:boolean)=>r?{wheat:r.wheat?(loss?-r.wheat:r.wheat):0,iron:r.iron?(loss?-r.iron:r.iron):0,gold:r.gold?(loss?-r.gold:r.gold):0}:undefined;
 // Preserve the original dispatch IDs and status marks. Enrich rather than duplicate
 // completed mission mail already represented by a city work receipt.
 for(const j of s.completionLog){
  const m=j.kind==='FRONTIER'?byRef.get(militaryReportRef('FRONTIER',j.id,j.atMs)):
   j.kind==='BANNER_TRIAL'?byRef.get(militaryReportRef('TRIAL',j.id,j.atMs)):
   j.kind==='ROYAL_JOURNEY'?reports.find(r=>r.kind==='JOURNEY'&&r.detail===j.target&&r.atMs===j.atMs):undefined;
  add('WORK',j.id,j.kind,j.target,j.atMs,undefined,undefined,undefined,s.treasuryLedger?.find(e=>e.id===j.id&&e.kind==='COMPLETE_'+j.kind&&e.atMs===j.atMs)?.delta,m);
 }
 for(const r of s.cityReports??[])add('BATTLE',r.id,r.outcome,r.role,r.atMs,r.to,r.units,r.wounded,loot(r.loot?.resources,r.role==='DEFENDER'),byRef.get(militaryReportRef('CITY',r.id,r.atMs,r.role==='DEFENDER'?'DEFENDER':'OWN')));
 for(const r of s.rallyReports??[])add('RALLY',r.id,r.outcome,r.role,r.atMs,r.target,r.units,r.wounded,loot(r.loot?.resources,r.role==='DEFENDER'),byRef.get(militaryReportRef('RALLY',r.id,r.atMs,r.role==='DEFENDER'?'DEFENDER':'OWN')));
 for(const r of s.supportReports??[])add('SUPPORT',r.id,r.outcome,r.kind,r.atMs,r.to,r.count,r.wounded,undefined,byRef.get(militaryReportRef('SUPPORT',r.id,r.atMs)));
 for(const r of s.wildlife?.history??[])add('WILDLIFE',r.id,r.status,String(r.level),r.atMs,r,r.journey?.unitCount,r.journey?0:undefined,r.reward,byRef.get(militaryReportRef('WILDLIFE',r.id,r.atMs)));
 // Canceled field missions have no completion log; add exactly one informational receipt.
 for(const r of reports)if((r.kind==='FRONTIER'||r.kind==='TRIAL')&&r.status==='CANCELLED')add('FIELD',r.id,r.status,r.kind,r.atMs,undefined,undefined,r.wounded??undefined,undefined,r);
 for(const r of s.exchange?.history??[])add('TRADE',r.id,r.status,r.give,r.atMs);
 // Completed expeditions already have a work receipt. Only canceled caravans need another entry.
 for(const r of s.expeditionHistory??[])if(r.status==='CANCELLED')add('CARAVAN',r.id,r.status,r.resource,r.atMs,r);
 for(const r of compensations)add('COMPENSATION',r.id,r.reason,r.scope,r.claimedAtMs,undefined,undefined,undefined,r.reward.resources);
 // Stable IDs derive from the frozen registration, not the mutable claim status.
 for(const r of palace)if(r.entry&&(r.closed||r.entry.recallAtMs!==undefined)){
  const e=r.entry,target=String(r.weekId),kind=r.kind==='WINNER'?'PALACE_VICTORY':r.kind==='PARTICIPANT'?'PALACE_PARTICIPATION':r.status==='NO_CONTEST'?'PALACE_NO_CONTEST':'PALACE_UNQUALIFIED';
  if(e.recallAtMs!==undefined)add('PALACE',e.id,'PALACE_WITHDRAWAL',target,e.recallAtMs,SIEGE_POINT,e.count,r.recovery?.wounded??0);
  else add('PALACE',e.id,kind,target,r.cutoff,SIEGE_POINT,e.count,r.recovery?.wounded??0);
  add('PALACE',e.id,'PALACE_RETURN_DUE',target,e.returnAtMs,SIEGE_POINT,e.count,r.recovery?.wounded??0);
 }
 return rows.sort((a,b)=>b.atMs-a.atMs||a.id.localeCompare(b.id)).slice(0,MAIL_LIMIT);
}
export function mailSummary(m:Mailbox,rows:Dispatch[]){
 let unread=0,archived=0;
 for(const row of rows){const status=m.marks[row.id]??'UNREAD';if(status==='UNREAD')unread++;else if(status==='ARCHIVED')archived++;}
 return {revision:m.revision,unread,archived,retained:rows.length};
}
export function mailView(m:Mailbox,rows:Dispatch[]){
 const messages=rows.map(row=>({...row,status:m.marks[row.id]??'UNREAD' as MailStatus}));
 return {...mailSummary(m,rows),messages};
}
// Only explicitly observed IDs may be marked read. Newly arrived letters and
// archived letters are never included implicitly; no gameplay state is changed.
export function markDispatchesRead(m:Mailbox,rows:Dispatch[],ids:unknown,revision:unknown){
 if(!Array.isArray(ids)||ids.length===0||ids.length>MAIL_LIMIT||!ids.every(idValid)||new Set(ids).size!==ids.length||!integer(revision))throw Error('MAIL_INVALID_COMMAND');
 const retained=new Set(rows.map(r=>r.id));
 if(ids.some(id=>!retained.has(id)))throw Error('MAIL_NOT_AVAILABLE');
 if(ids.every(id=>m.marks[id]==='READ'))return {mailbox:m,changed:false};
 if(m.revision!==revision)throw Error('MAIL_REVISION_CONFLICT');
 if(ids.some(id=>m.marks[id]==='ARCHIVED'))throw Error('MAIL_NOT_AVAILABLE');
 if(m.revision>=Number.MAX_SAFE_INTEGER)return fail();
 const marks=Object.fromEntries(Object.entries(m.marks).filter(([id])=>retained.has(id))) as Mailbox['marks'];
 for(const id of ids)marks[id]='READ';
 return {mailbox:checkMailbox({version:1,revision:m.revision+1,marks}),changed:true};
}
export function markDispatch(m:Mailbox,rows:Dispatch[],id:unknown,status:unknown,revision:unknown){
 if(!idValid(id)||!mailStatus(status)||!integer(revision))throw Error('MAIL_INVALID_COMMAND');
 if(!rows.some(r=>r.id===id))throw Error('MAIL_NOT_AVAILABLE');
 const current=m.marks[id]??'UNREAD';
 if(current===status)return {mailbox:m,changed:false};
 if(m.revision!==revision)throw Error('MAIL_REVISION_CONFLICT');
 if(m.revision>=Number.MAX_SAFE_INTEGER)return fail();
 const ids=new Set(rows.map(r=>r.id)),marks=Object.fromEntries(Object.entries(m.marks).filter(([key])=>ids.has(key))) as Mailbox['marks'];
 if(status==='UNREAD')delete marks[id];else marks[id]=status;
 return {mailbox:checkMailbox({version:1,revision:m.revision+1,marks}),changed:true};
}
