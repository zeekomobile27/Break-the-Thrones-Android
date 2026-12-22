// Civilian cooperation groups; pure deterministic transition, emulator only.
export const MEMBER_LIMIT=50, REQUEST_LIMIT=50, REQUEST_TTL=7*86400000;
export type Role='LEADER'|'OFFICER'|'MEMBER';
export type Member={id:string;role:Role;joinedAtMs:number;joinedRevision?:number};
export type Request={id:string;atMs:number};
export const HISTORY_LIMIT=40;
export type AllianceHistory={revision:number;atMs:number;type:Command["type"];actor:string;target:string|null;mode:Command["mode"]};
export type Guild={tag:string;revision:number;mode:'OPEN'|'APPROVAL';closed:boolean;createdAtMs:number;members:Member[];requests:Request[];history?:AllianceHistory[];coordination?:CoordinationBoard};
export type Link={tag:string|null};
export type Command={type:'CREATE'|'JOIN'|'REQUEST'|'WITHDRAW'|'APPROVE'|'REJECT'|'PROMOTE'|'DEMOTE'|'TRANSFER'|'REMOVE'|'LEAVE'|'CLOSE'|'MODE';tag:string;revision:number;target:string|null;mode:'OPEN'|'APPROVAL'|null};
const fail=(reason:string):never=>{throw new Error('ALLIANCE_'+reason);};
export const validTag=(x:unknown):x is string=>typeof x==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(x);
export const validId=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const integer=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const types=['CREATE','JOIN','REQUEST','WITHDRAW','APPROVE','REJECT','PROMOTE','DEMOTE','TRANSFER','REMOVE','LEAVE','CLOSE','MODE'];
const targets=['APPROVE','REJECT','PROMOTE','DEMOTE','TRANSFER','REMOVE'];
// Fixed in-game coordination only: no arbitrary text, addresses, recipient IDs or player data.
export const COORDINATION_KINDS=['CITY_WORKS','PROJECTS','REINFORCEMENTS','RALLIES','TERRITORY','PALACE'] as const;
export type CoordinationKind=typeof COORDINATION_KINDS[number];
export const COORDINATION_MEMBER_MS=2*60*60000,COORDINATION_FOCUS_MS=6*60*60000;
export const COORDINATION_MEMBER_COOLDOWN=60000,COORDINATION_FOCUS_COOLDOWN=5*60000;
type Signal={id:string;kind:CoordinationKind|null;atMs:number};
export type CoordinationBoard={revision:number;members:Signal[];focus:Signal|null};
export type CoordinationCommand={type:'COORDINATION_SIGNAL'|'COORDINATION_FOCUS';tag:string;revision:number;boardRevision:number;kind:CoordinationKind|null};
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const kind=(x:unknown):x is CoordinationKind|null=>x===null||COORDINATION_KINDS.includes(x as CoordinationKind);
const staff=(m:Member)=>m.role==='LEADER'||m.role==='OFFICER';
const emptyCoordination=():CoordinationBoard=>({revision:0,members:[],focus:null});
export function isCoordination(raw:unknown):boolean{
 return !!raw&&typeof raw==='object'&&['COORDINATION_SIGNAL','COORDINATION_FOCUS'].includes((raw as Record<string,unknown>).type as string);
}
export function parseCoordination(raw:unknown):CoordinationCommand{
 if(!exact(raw,['type','tag','revision','boardRevision','kind'])||!isCoordination(raw)||!validTag(raw.tag)||!integer(raw.revision)||raw.revision<1||!integer(raw.boardRevision)||!kind(raw.kind))return fail('INVALID_COMMAND');
 return {type:raw.type as CoordinationCommand['type'],tag:raw.tag,revision:raw.revision,boardRevision:raw.boardRevision,kind:raw.kind};
}
function checkCoordination(g:Guild):CoordinationBoard{
 if(g.coordination===undefined)return emptyCoordination();
 const b=g.coordination;
 if(!exact(b,['revision','members','focus'])||!integer(b.revision)||b.revision<1||!Array.isArray(b.members)||b.members.length>MEMBER_LIMIT)return fail('COORDINATION_INTEGRITY');
 function signal(e:Signal,lead:boolean){
  if(!exact(e,['id','kind','atMs'])||!validId(e.id)||!kind(e.kind)||!integer(e.atMs)||e.atMs>Number.MAX_SAFE_INTEGER-COORDINATION_FOCUS_MS)return fail('COORDINATION_INTEGRITY');
  const member=g.members.find(m=>m.id===e.id);
  if(!member||e.atMs<member.joinedAtMs||g.closed||lead&&!staff(member))return fail('COORDINATION_INTEGRITY');
 }
 const ids=new Set<string>();
 for(const e of b.members){signal(e,false);if(ids.has(e.id))return fail('COORDINATION_INTEGRITY');ids.add(e.id);}
 if(b.focus!==null)signal(b.focus,true);
 return b;
}
function bumpBoard(b:CoordinationBoard){if(b.revision>=Number.MAX_SAFE_INTEGER)return fail('COORDINATION_INTEGRITY');b.revision++;}
function pruneCoordination(g:Guild){
 const b=g.coordination;if(!b)return;
 const n=b.members.length,focus=b.focus;
 b.members=b.members.filter(e=>g.members.some(m=>m.id===e.id&&m.joinedAtMs<=e.atMs));
 if(b.focus&&!g.members.some(m=>m.id===b.focus!.id&&m.joinedAtMs<=b.focus!.atMs&&staff(m)))b.focus=null;
 if(n!==b.members.length||focus!==b.focus)bumpBoard(b);
}
function signalView(e:Signal|undefined|null,now:number,ttl:number,cooldown:number){
 if(e&&e.atMs>now)return fail('COORDINATION_INTEGRITY');
 const active=!!e&&e.kind!==null&&now-e.atMs<ttl;
 return {kind:active?e!.kind:null,untilMs:active?e!.atMs+ttl:null,nextAtMs:e?Math.max(now,e.atMs+cooldown):now};
}
export function coordinationView(g:Guild,actor:string,now:number){
 const me=g.members.find(m=>m.id===actor);
 if(!me||g.closed)return null;
 const b=checkCoordination(g);
 const counts=COORDINATION_KINDS.map(k=>({kind:k,count:b.members.filter(e=>signalView(e,now,COORDINATION_MEMBER_MS,COORDINATION_MEMBER_COOLDOWN).kind===k).length}));
 return {revision:b.revision,memberCount:g.members.length,counts,own:signalView(b.members.find(e=>e.id===actor),now,COORDINATION_MEMBER_MS,COORDINATION_MEMBER_COOLDOWN),focus:signalView(b.focus,now,COORDINATION_FOCUS_MS,COORDINATION_FOCUS_COOLDOWN),canSetFocus:staff(me)};
}
export function coordinate(old:Guild|undefined,actor:string,link:Link,raw:CoordinationCommand,now:number):Guild{
 const c=parseCoordination(raw);
 if(!validId(actor)||!integer(now))return fail('COORDINATION_INTEGRITY');
 if(checkLink(link).tag!==c.tag)return fail('NOT_MEMBER');
 if(!old)return fail('NOT_FOUND');
 const g=structuredClone(checkGuild(old,c.tag)),me=g.members.find(m=>m.id===actor);
 if(!me||g.closed)return fail('NOT_MEMBER');
 if(c.revision!==g.revision)return fail('REVISION_CONFLICT');
 const b=checkCoordination(g);if(c.boardRevision!==b.revision)return fail('REVISION_CONFLICT');
 const focus=c.type==='COORDINATION_FOCUS';
 if(focus&&!staff(me))return fail('FORBIDDEN');
 if(now<me.joinedAtMs||now>Number.MAX_SAFE_INTEGER-COORDINATION_FOCUS_MS)return fail('COORDINATION_INTEGRITY');
 const prev=focus?b.focus:b.members.find(e=>e.id===actor);
 const v=signalView(prev,now,focus?COORDINATION_FOCUS_MS:COORDINATION_MEMBER_MS,focus?COORDINATION_FOCUS_COOLDOWN:COORDINATION_MEMBER_COOLDOWN);
 if(c.kind===v.kind)return fail('COORDINATION_UNCHANGED');
 // Clear immediately; a fresh signal still respects cooldown. No economy or gameplay change.
 if(c.kind!==null&&now<v.nextAtMs)return fail('COORDINATION_COOLDOWN');
 const e={id:actor,kind:c.kind,atMs:now};
 if(focus)b.focus=e;else b.members=[...b.members.filter(x=>x.id!==actor),e];
 bumpBoard(b);g.coordination=b;
 return checkGuild(g,c.tag);
}
export function parseCommand(raw:unknown):Command{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('INVALID_COMMAND');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).length!==5||!['mode','revision','tag','target','type'].every(k=>Object.hasOwn(x,k))||typeof x.type!=='string'||!types.includes(x.type)||!validTag(x.tag)||!integer(x.revision))return fail('INVALID_COMMAND');
 if(targets.includes(x.type)?!validId(x.target):x.target!==null)return fail('INVALID_COMMAND');
 if(['CREATE','MODE'].includes(x.type)?!(x.mode==='OPEN'||x.mode==='APPROVAL'):x.mode!==null)return fail('INVALID_COMMAND');
 return {type:x.type,tag:x.tag,revision:x.revision,target:x.target,mode:x.mode} as Command;
}
export function checkLink(raw:unknown):Link{
 if(!raw||typeof raw!=='object'||Object.keys(raw).join(',')!=='tag')return fail('INTEGRITY');
 const x=(raw as Link).tag;if(x!==null&&!validTag(x))return fail('INTEGRITY');return {tag:x};
}
export function checkGuild(g:Guild,tag:string):Guild{
 if(!g||g.tag!==tag||!validTag(g.tag)||!integer(g.revision)||g.revision<1||!integer(g.createdAtMs)||typeof g.closed!=='boolean'||!['OPEN','APPROVAL'].includes(g.mode)||!Array.isArray(g.members)||!Array.isArray(g.requests)||g.members.length>MEMBER_LIMIT||g.requests.length>REQUEST_LIMIT)return fail('INTEGRITY');
 const ids=new Set<string>(),epochs=new Set<number>();let leaders=0;
 for(const m of g.members){if(!m||!validId(m.id)||ids.has(m.id)||!integer(m.joinedAtMs)||m.joinedAtMs<g.createdAtMs||(m.joinedRevision!==undefined&&(!integer(m.joinedRevision)||m.joinedRevision<1||m.joinedRevision>g.revision))||!['LEADER','OFFICER','MEMBER'].includes(m.role))return fail('INTEGRITY');ids.add(m.id);if(m.joinedRevision!==undefined){if(epochs.has(m.joinedRevision))return fail('INTEGRITY');epochs.add(m.joinedRevision);}if(m.role==='LEADER')leaders++;}
 for(const r of g.requests){if(!r||!validId(r.id)||ids.has(r.id)||!integer(r.atMs)||r.atMs<g.createdAtMs)return fail('INTEGRITY');ids.add(r.id);}
 if(g.closed?(g.members.length!==0||g.requests.length!==0):(leaders!==1))return fail('INTEGRITY');
 // Legacy guilds have no journal. The first new command begins a contiguous retained suffix.
 if(g.history!==undefined){
  if(!Array.isArray(g.history)||g.history.length<1||g.history.length>HISTORY_LIMIT)return fail('INTEGRITY');
  let previousTime=g.createdAtMs;
  for(const [i,e] of g.history.entries()){
   if(!e||Object.keys(e).length!==6||!integer(e.revision)||e.revision!==g.revision-g.history.length+i+1||e.revision<1||!integer(e.atMs)||e.atMs<previousTime||!validId(e.actor))return fail('INTEGRITY');
   try{parseCommand({type:e.type,tag:g.tag,revision:e.revision-1,target:e.target,mode:e.mode});}catch{return fail('INTEGRITY');}
   if((e.type==='CREATE')!==(e.revision===1))return fail('INTEGRITY');
   previousTime=e.atMs;
  }
 }
 checkCoordination(g);
 return g;
}
export function transition(old:Guild|undefined,actor:string,actorLink:Link,targetLink:Link|undefined,c:Command,now:number):{guild:Guild;actorLink:Link;targetLink?:Link}{
 if(!validId(actor)||!integer(now))return fail('INTEGRITY');
 const al=checkLink(actorLink);if(c.type==='CREATE'){
  if(old||c.revision!==0)return fail('TAG_RESERVED');if(al.tag!==null)return fail('ALREADY_MEMBER');
  return {guild:checkGuild({tag:c.tag,revision:1,mode:c.mode!,closed:false,createdAtMs:now,members:[{id:actor,role:'LEADER',joinedAtMs:now,joinedRevision:1}],requests:[],history:[{revision:1,atMs:now,type:c.type,actor,target:null,mode:c.mode}]},c.tag),actorLink:{tag:c.tag}};
 }
 if(!old)return fail('NOT_FOUND');const g=structuredClone(checkGuild(old,c.tag));if(g.closed)return fail('CLOSED');if(g.revision!==c.revision)return fail('REVISION_CONFLICT');if(now<g.createdAtMs||g.revision>=Number.MAX_SAFE_INTEGER)return fail('INTEGRITY');
 g.requests=g.requests.filter(r=>now-r.atMs<REQUEST_TTL);
 const me=g.members.find(m=>m.id===actor),other=g.members.find(m=>m.id===c.target),request=g.requests.find(r=>r.id===c.target);
 if((al.tag===c.tag)!==Boolean(me))return fail('INTEGRITY');
 const lead=me?.role==='LEADER',staff=lead||me?.role==='OFFICER';
 let next=al,tl:Link|undefined;
 const requireMember=()=>{if(!me)return fail('NOT_MEMBER');};
 const requireLeader=()=>{if(!lead)return fail('FORBIDDEN');};
 const requireStaff=()=>{if(!staff)return fail('FORBIDDEN');};
 const free=()=>{if(al.tag!==null)return fail('ALREADY_MEMBER');};
 const room=()=>{if(g.members.length>=MEMBER_LIMIT)return fail('FULL');};
 const removeRequest=(id:string)=>{g.requests=g.requests.filter(r=>r.id!==id);};
 const add=(id:string)=>{room();g.members.push({id,role:'MEMBER',joinedAtMs:now,joinedRevision:g.revision+1});removeRequest(id);};
 switch(c.type){
 case 'JOIN':free();if(g.mode!=='OPEN')return fail('APPROVAL_REQUIRED');add(actor);next={tag:c.tag};break;
 case 'REQUEST':free();if(g.mode!=='APPROVAL')return fail('OPEN_JOIN');if(g.requests.some(r=>r.id===actor))return fail('ALREADY_REQUESTED');if(g.requests.length>=REQUEST_LIMIT)return fail('REQUESTS_FULL');g.requests.push({id:actor,atMs:now});break;
 case 'WITHDRAW':if(!g.requests.some(r=>r.id===actor))return fail('NO_REQUEST');removeRequest(actor);break;
 case 'APPROVE':requireStaff();if(!request||!targetLink)return fail('NO_REQUEST');if(checkLink(targetLink).tag!==null)return fail('ALREADY_MEMBER');add(request.id);tl={tag:c.tag};break;
 case 'REJECT':requireStaff();if(!request)return fail('NO_REQUEST');removeRequest(request.id);break;
 case 'PROMOTE':case 'DEMOTE':case 'TRANSFER':case 'REMOVE':{
  requireLeader();if(!other||other.id===actor||!targetLink||checkLink(targetLink).tag!==c.tag)return fail('INVALID_TARGET');
  if(c.type==='PROMOTE'){if(other.role!=='MEMBER')return fail('INVALID_ROLE');other.role='OFFICER';}
  if(c.type==='DEMOTE'){if(other.role!=='OFFICER')return fail('INVALID_ROLE');other.role='MEMBER';}
  if(c.type==='TRANSFER'){me!.role='MEMBER';other.role='LEADER';}
  if(c.type==='REMOVE'){g.members=g.members.filter(m=>m.id!==other.id);tl={tag:null};}
  break;}
 case 'LEAVE':requireMember();if(lead)return fail('TRANSFER_OR_CLOSE');g.members=g.members.filter(m=>m.id!==actor);next={tag:null};break;
 case 'CLOSE':requireLeader();if(g.members.length!==1)return fail('MEMBERS_REMAIN');g.closed=true;g.members=[];g.requests=[];next={tag:null};break;
 case 'MODE':requireLeader();g.mode=c.mode!;break;
 default:return fail('INVALID_COMMAND');
 }
 g.revision++;pruneCoordination(g);g.history=[...(g.history??[]),{revision:g.revision,atMs:now,type:c.type,actor,target:c.target,mode:c.mode}].slice(-HISTORY_LIMIT);return {guild:checkGuild(g,c.tag),actorLink:next,...(tl?{targetLink:tl}:{})};
}
export function viewGuild(g:Guild,actor:string,now:number){
 checkGuild(g,g.tag);const me=g.members.find(m=>m.id===actor),staff=me?.role==='LEADER'||me?.role==='OFFICER';
 return {tag:g.tag,revision:g.revision,mode:g.mode,closed:g.closed,memberCount:g.members.length,memberLimit:MEMBER_LIMIT,role:me?.role??null,requested:g.requests.some(r=>r.id===actor&&now-r.atMs<REQUEST_TTL),members:me?g.members:[],requests:staff?g.requests.filter(r=>now-r.atMs<REQUEST_TTL):[],coordination:me?coordinationView(g,actor,now):null};
}

// Admission requests are private to the applicant and staff. No free text or raw account UID.
export function allianceHistory(g:Guild,actor:string){
 checkGuild(g,g.tag);
 const me=g.members.find(m=>m.id===actor);
 if(!me)return [];
 const staff=me.role==='LEADER'||me.role==='OFFICER';
 const privateTypes=new Set<Command['type']>(['REQUEST','WITHDRAW','REJECT','APPROVE']);
 return (g.history??[]).filter(e=>staff||!privateTypes.has(e.type)||e.actor===actor||e.target===actor)
  .slice().reverse().map(e=>({...e}));
}

// Bounded public directory, no member IDs, candidate IDs or private contribution data.
// A tag prefix is optional. Cursor is the last returned tag, scoped to the same search.
export const DIRECTORY_PAGE_SIZE=20;
export function directoryQuery(prefix:unknown,after:unknown):{prefix:string;after:string|null}{
 if(typeof prefix!=='string'||!(/^(?:[A-Z][A-Z0-9]{0,7})?$/.test(prefix)))return fail('INVALID_DIRECTORY');
 if(after!==null&&(!validTag(after)||!after.startsWith(prefix)))return fail('INVALID_DIRECTORY');
 return {prefix,after:after as string|null};
}
export function directoryPage(rows:{tag:string;guild:Guild}[],query:ReturnType<typeof directoryQuery>){
 if(rows.length>DIRECTORY_PAGE_SIZE+1)return fail('INTEGRITY');
 let last=query.after??'';
 for(const row of rows){
  const g=checkGuild(row.guild,row.tag);
  if(g.closed||!row.tag.startsWith(query.prefix)||row.tag<=last)return fail('INTEGRITY');
  last=row.tag;
 }
 const visible=rows.slice(0,DIRECTORY_PAGE_SIZE);
 return {entries:visible.map(({guild:g})=>({tag:g.tag,revision:g.revision,mode:g.mode,memberCount:g.members.length,memberLimit:MEMBER_LIMIT,full:g.members.length>=MEMBER_LIMIT})),
  nextCursor:rows.length>DIRECTORY_PAGE_SIZE?visible[visible.length-1].tag:null};
}
