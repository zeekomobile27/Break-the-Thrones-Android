// Fictional alliance diplomacy; all times and authorization are supplied by the server.
// A compact pair ledger is authoritative. Mirrored bounded indices make discovery cheap.
import {validTag,type Role} from './alliance';
export const DIPLOMACY_RULES={castle:8,minimumMembers:2,offerMs:86400000,pactMs:7*86400000,noticeMs:86400000,reofferMs:12*3600000,maxActive:4,maxOutgoing:3,maxIncoming:6,historyLimit:8} as const;
export const PACT_KINDS=['NON_AGGRESSION','TRADE_ACCORD'] as const;
export const PACT_COMMANDS=['PROPOSE','ACCEPT','DECLINE','WITHDRAW','NOTICE'] as const;
export type PactKind=typeof PACT_KINDS[number];
export type PactCommand=typeof PACT_COMMANDS[number];
type Phase='OFFER'|'ACTIVE'|'NOTICE'|'DECLINED'|'WITHDRAWN'|'EXPIRED_OFFER'|'EXPIRED_PACT';
type Summary={round:number,kind:PactKind,proposer:string,resolution:Phase,atMs:number};
export type Pact={a:string,b:string,revision:number,baseRevision:number,round:number,kind:PactKind,proposer:string,offeredAtMs:number,acceptedAtMs:number|null,noticeAtMs:number|null,noticeBy:string|null,closedAtMs:number|null,closedBy:string|null,closedReason:'DECLINED'|'WITHDRAWN'|null,history:Summary[]};
type Mark={revision:number,proposer:string,phase:'OFFER'|'PACT',untilMs:number};
export type DiplomacyIndex={tag:string,revision:number,partners:Record<string,Mark>};
export type DiplomacyCommand={type:PactCommand,partner:string,kind:PactKind|null,revision:number};
export type DiplomacyContext={tag:string|null,role:Role|null,castle:number,hasHome:boolean,ownMembers:number,otherMembers:number,ownFlag:boolean,otherFlag:boolean,rivalExists:boolean,contest:boolean};
const fail=(why:string):never=>{throw Error('DIPLOMACY_'+why);};
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const kind=(v:unknown):v is PactKind=>PACT_KINDS.includes(v as PactKind);
export const pactPair=(a:string,b:string)=>{if(!validTag(a)||!validTag(b)||a===b)return fail('INVALID_PARTNER');return [a,b].sort() as [string,string];};
export const pactKey=(a:string,b:string)=>pactPair(a,b).join('_');
const participant=(p:Pact,tag:unknown):tag is string=>tag===p.a||tag===p.b;
export const offerEnd=(p:Pact)=>p.offeredAtMs+DIPLOMACY_RULES.offerMs;
export function pactEnd(p:Pact){if(p.acceptedAtMs===null)return offerEnd(p);const end=p.acceptedAtMs+DIPLOMACY_RULES.pactMs;return p.noticeAtMs===null?end:Math.min(end,p.noticeAtMs+DIPLOMACY_RULES.noticeMs);}
export function pactPhase(p:Pact,now:number):Phase{
 if(p.closedReason)return p.closedReason;
 if(p.acceptedAtMs===null)return now<offerEnd(p)?'OFFER':'EXPIRED_OFFER';
 return now>=pactEnd(p)?'EXPIRED_PACT':p.noticeAtMs===null?'ACTIVE':'NOTICE';
}
export const pactLive=(p:Pact|null,now:number)=>!!p&&['ACTIVE','NOTICE'].includes(pactPhase(p,now));
export const tradeLive=(p:Pact|null,now:number)=>p?.kind==='TRADE_ACCORD'&&pactLive(p,now);
const indexed=(p:Pact,now:number)=>['OFFER','ACTIVE','NOTICE'].includes(pactPhase(p,now));
export function checkPact(raw:unknown,x:string,y:string):Pact|null{
 const [a,b]=pactPair(x,y);if(raw===undefined)return null;const p=raw as Pact;
 if(!exact(p,['a','b','revision','baseRevision','round','kind','proposer','offeredAtMs','acceptedAtMs','noticeAtMs','noticeBy','closedAtMs','closedBy','closedReason','history'])||p.a!==a||p.b!==b||!int(p.baseRevision)||!int(p.revision,1)||!int(p.round,1)||p.baseRevision<p.round-1||!kind(p.kind)||!participant(p,p.proposer)||!int(p.offeredAtMs,0,Number.MAX_SAFE_INTEGER-8*86400000))return fail('INTEGRITY');
 const accepted=p.acceptedAtMs!==null,noticed=p.noticeAtMs!==null,closed=p.closedAtMs!==null;
 if(accepted&&!int(p.acceptedAtMs,p.offeredAtMs,offerEnd(p)-1)||noticed&&(!accepted||!int(p.noticeAtMs,p.acceptedAtMs!,p.acceptedAtMs!+DIPLOMACY_RULES.pactMs-1)||!participant(p,p.noticeBy))||!noticed&&p.noticeBy!==null)return fail('INTEGRITY');
 if(closed&&(accepted||!int(p.closedAtMs,p.offeredAtMs,offerEnd(p)-1)||!participant(p,p.closedBy)||!(p.closedReason==='DECLINED'&&p.closedBy!==p.proposer||p.closedReason==='WITHDRAWN'&&p.closedBy===p.proposer))||!closed&&(p.closedBy!==null||p.closedReason!==null)||p.revision!==p.baseRevision+1+Number(accepted)+Number(noticed)+Number(closed))return fail('INTEGRITY');
 if(!Array.isArray(p.history)||p.history.length!==Math.min(p.round-1,DIPLOMACY_RULES.historyLimit))return fail('INTEGRITY');
 let last=0;for(const [i,h] of p.history.entries()){
  if(!exact(h,['round','kind','proposer','resolution','atMs'])||h.round!==p.round-p.history.length+i||!kind(h.kind)||!participant(p,h.proposer)||!['DECLINED','WITHDRAWN','EXPIRED_OFFER','EXPIRED_PACT'].includes(h.resolution)||!int(h.atMs,last,p.offeredAtMs-DIPLOMACY_RULES.reofferMs))return fail('INTEGRITY');last=h.atMs;
 }
 return p;
}
export const emptyDiplomacy=(tag:string):DiplomacyIndex=>({tag,revision:0,partners:{}});
export function checkDiplomacy(raw:unknown,tag:string):DiplomacyIndex{
 if(!validTag(tag))return fail('INTEGRITY');if(raw===undefined)return emptyDiplomacy(tag);const b=raw as DiplomacyIndex;
 if(!exact(b,['tag','revision','partners'])||b.tag!==tag||!int(b.revision)||!plain(b.partners)||Object.keys(b.partners).length>DIPLOMACY_RULES.maxActive+DIPLOMACY_RULES.maxOutgoing+DIPLOMACY_RULES.maxIncoming||Object.keys(b.partners).length>b.revision)return fail('INDEX_INTEGRITY');
 for(const [k,m] of Object.entries(b.partners))if(!validTag(k)||k===tag||!exact(m,['revision','proposer','phase','untilMs'])||!int(m.revision,1)||!(m.proposer===tag||m.proposer===k)||!['OFFER','PACT'].includes(m.phase)||!int(m.untilMs))return fail('INDEX_INTEGRITY');
 return b;
}
const current=(b:DiplomacyIndex,now:number)=>Object.fromEntries(Object.entries(b.partners).filter(([,m])=>m.untilMs>now));
function counts(b:DiplomacyIndex,now:number){const items=Object.values(current(b,now));const result={active:items.filter(m=>m.phase==='PACT').length,outgoing:items.filter(m=>m.phase==='OFFER'&&m.proposer===b.tag).length,incoming:items.filter(m=>m.phase==='OFFER'&&m.proposer!==b.tag).length};if(result.active>DIPLOMACY_RULES.maxActive||result.outgoing>DIPLOMACY_RULES.maxOutgoing||result.incoming>DIPLOMACY_RULES.maxIncoming)return fail('INDEX_INTEGRITY');return result;}
const mark=(p:Pact):Mark=>({revision:p.revision,proposer:p.proposer,phase:p.acceptedAtMs===null?'OFFER':'PACT',untilMs:pactEnd(p)});
export function validatePairIndex(p:Pact|null,a:DiplomacyIndex,b:DiplomacyIndex,now:number){
 const matched=(idx:DiplomacyIndex,other:string)=>{const m=idx.partners[other];if(!p||!indexed(p,now)){if(m&&m.untilMs>now)return fail('INDEX_INTEGRITY');return;}
  const e=mark(p);if(!m||m.revision!==e.revision||m.proposer!==e.proposer||m.phase!==e.phase||m.untilMs!==e.untilMs)return fail('INDEX_INTEGRITY');};
 matched(a,b.tag);matched(b,a.tag);
}
export function updateDiplomacyIndex(b:DiplomacyIndex,other:string,p:Pact,now:number):DiplomacyIndex{
 const partners=current(b,now);if(indexed(p,now))partners[other]=mark(p);else delete partners[other];
 return checkDiplomacy({tag:b.tag,revision:b.revision+1,partners},b.tag);
}
export function parseDiplomacy(raw:unknown):DiplomacyCommand{
 if(!exact(raw,['type','partner','kind','revision']))return fail('INVALID_COMMAND');const c=raw as DiplomacyCommand;
 if(!PACT_COMMANDS.includes(c.type)||!validTag(c.partner)||!int(c.revision)||!(c.type==='PROPOSE'?kind(c.kind):c.kind===null))return fail('INVALID_COMMAND');return c;
}
export function diplomacyOptions(ctx:DiplomacyContext,p:Pact|null,a:DiplomacyIndex,b:DiplomacyIndex,now:number){
 const phase=p?pactPhase(p,now):null,ours=counts(a,now),theirs=counts(b,now);
 const common:string[]=[];if(ctx.role!=='LEADER')common.push('DIPLOMACY_LEADER_REQUIRED');if(!ctx.hasHome)common.push('JOIN_WORLD_REQUIRED');
 const start=[...common];if(!ctx.rivalExists)start.push('DIPLOMACY_PARTNER_UNAVAILABLE');if(ctx.castle<DIPLOMACY_RULES.castle)start.push('DIPLOMACY_CASTLE_REQUIRED');if(ctx.ownMembers<DIPLOMACY_RULES.minimumMembers||ctx.otherMembers<DIPLOMACY_RULES.minimumMembers)start.push('DIPLOMACY_MEMBERS_REQUIRED');if(!ctx.ownFlag||!ctx.otherFlag)start.push('DIPLOMACY_FLAGS_REQUIRED');if(ctx.contest)start.push('DIPLOMACY_CONTEST_ACTIVE');
 const ended=p?.closedAtMs??(p?pactEnd(p):0);
 const q=(type:PactCommand,blockers:string[])=>({type,eligible:!blockers.length,blockers});
 const propose=[...start];if(p&&indexed(p,now))propose.push('DIPLOMACY_ALREADY_OPEN');else if(p&&now<ended+DIPLOMACY_RULES.reofferMs)propose.push('DIPLOMACY_REOFFER_COOLDOWN');
 if(ours.outgoing>=DIPLOMACY_RULES.maxOutgoing)propose.push('DIPLOMACY_OUTGOING_FULL');if(theirs.incoming>=DIPLOMACY_RULES.maxIncoming)propose.push('DIPLOMACY_INCOMING_FULL');
 const accept=[...start];if(phase!=='OFFER'||p?.proposer===ctx.tag)accept.push('DIPLOMACY_OFFER_REQUIRED');if(ours.active>=DIPLOMACY_RULES.maxActive||theirs.active>=DIPLOMACY_RULES.maxActive)accept.push('DIPLOMACY_ACTIVE_FULL');
 const decline=[...common],withdraw=[...common],notice=[...common];
 if(phase!=='OFFER'||p?.proposer===ctx.tag)decline.push('DIPLOMACY_OFFER_REQUIRED');
 if(phase!=='OFFER'||p?.proposer!==ctx.tag)withdraw.push('DIPLOMACY_OUTGOING_REQUIRED');
 if(phase!=='ACTIVE')notice.push('DIPLOMACY_ACTIVE_REQUIRED');
 return [q('PROPOSE',propose),q('ACCEPT',accept),q('DECLINE',decline),q('WITHDRAW',withdraw),q('NOTICE',notice)];
}
export function transitionDiplomacy(ctx:DiplomacyContext,old:Pact|null,a:DiplomacyIndex,b:DiplomacyIndex,c:DiplomacyCommand,now:number){
 if(ctx.tag!==a.tag||c.partner!==b.tag)return fail('INVALID_PARTNER');
 validatePairIndex(old,a,b,now);
 if(old&&now<old.offeredAtMs)return fail('CLOCK_INTEGRITY');
 if(c.revision!==(old?.revision??0))return fail('REVISION_CONFLICT');
 const option=diplomacyOptions(ctx,old,a,b,now).find(x=>x.type===c.type)!;if(!option.eligible)throw Error(option.blockers[0]);
 let next:Pact;
 if(c.type==='PROPOSE'){
  const [x,y]=pactPair(a.tag,b.tag),history=old?[...old.history,{round:old.round,kind:old.kind,proposer:old.proposer,resolution:pactPhase(old,now),atMs:old.closedAtMs??pactEnd(old)}].slice(-DIPLOMACY_RULES.historyLimit):[];
  next={a:x,b:y,revision:(old?.revision??0)+1,baseRevision:old?.revision??0,round:(old?.round??0)+1,kind:c.kind!,proposer:a.tag,offeredAtMs:now,acceptedAtMs:null,noticeAtMs:null,noticeBy:null,closedAtMs:null,closedBy:null,closedReason:null,history};
 }else{
  if(!old)return fail('OFFER_REQUIRED');next=structuredClone(old);next.revision++;
  if(c.type==='ACCEPT')next.acceptedAtMs=now;
  else if(c.type==='NOTICE'){next.noticeAtMs=now;next.noticeBy=a.tag;}
  else{next.closedAtMs=now;next.closedBy=a.tag;next.closedReason=c.type==='DECLINE'?'DECLINED':'WITHDRAWN';}
 }
 checkPact(next,a.tag,b.tag);
 return {pact:next,a:updateDiplomacyIndex(a,b.tag,next,now),b:updateDiplomacyIndex(b,a.tag,next,now)};
}
export function viewPact(p:Pact|null,tag:string,now:number){
 if(!p)return null;
 return {partner:p.a===tag?p.b:p.a,revision:p.revision,round:p.round,kind:p.kind,proposer:p.proposer,phase:pactPhase(p,now),offeredAtMs:p.offeredAtMs,acceptedAtMs:p.acceptedAtMs,deadlineMs:p.closedAtMs??pactEnd(p),noticeBy:p.noticeBy,protection:pactLive(p,now),trade:tradeLive(p,now),history:p.history};
}
export const diplomacyCounts=counts;
