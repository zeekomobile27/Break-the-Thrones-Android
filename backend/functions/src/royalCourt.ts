// Authority comes from a finalized weekly alliance result, not from a client's title.
import type {Guild} from './alliance';
import {validId,validTag} from './alliance';
import type {PalaceLedger} from './palace';
export const ROYAL_WEEK=604800000,ARRIVAL_INTERVAL=21600000,DECREE_INTERVAL=43200000;
export const OFFICES=['CHANCELLOR','TREASURER','STEWARD'] as const;
export const DECREES=['HARVEST','ROADS','SCHOLARSHIP','COOPERATION'] as const;
type Office=typeof OFFICES[number];type Decree=typeof DECREES[number];
type Term={weekId:number;tag:string;startsAtMs:number;untilMs:number};
type Notice={type:'CROWN'|'ARRIVAL'|'DECREE'|'APPOINT'|'CLEAR_OFFICE';atMs:number;actor:string;target:string|null;value:string|null};
export type Court=Term & {revision:number;kingId:string|null;kingEpoch:string|null;offices:Partial<Record<Office,string>>;officeEpochs:Partial<Record<Office,string>>;agenda:Decree|null;lastArrivalAtMs:number|null;lastDecreeAtMs:number|null;history:Notice[]};
export type CourtCommand={type:Notice['type'];weekId:number;revision:number;target:string|null;value:string|null};
const fail=(message:string):never=>{throw Error('COURT_'+message);};
const int=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const isOffice=(x:unknown):x is Office=>OFFICES.includes(x as Office);
const isDecree=(x:unknown):x is Decree=>DECREES.includes(x as Decree);
const validEpoch=(x:unknown):x is string=>typeof x==='string'&&/^\d{1,16}:\d{1,16}$/.test(x);
const types=['CROWN','ARRIVAL','DECREE','APPOINT','CLEAR_OFFICE'];
export function royalTerm(ledger:PalaceLedger,now:number):Term|null{
 const r=ledger.history[0],tag=r?.teamResult?.leader?.tag;
 if(!r||!tag||!validTag(tag)||!int(r.closedAtMs)||!int(r.weekId)||now<r.closedAtMs||now>=r.closedAtMs+ROYAL_WEEK)return null;
 return {weekId:r.weekId,tag,startsAtMs:r.closedAtMs,untilMs:r.closedAtMs+ROYAL_WEEK};
}
function empty(term:Term):Court{return {...term,revision:0,kingId:null,kingEpoch:null,offices:{},officeEpochs:{},agenda:null,lastArrivalAtMs:null,lastDecreeAtMs:null,history:[]};}
export function readCourt(raw:unknown,term:Term):Court{
 if(raw===undefined)return empty(term);
 const c=raw as Court;
 if(!c||!int(c.weekId)||c.weekId>term.weekId) return fail('INTEGRITY');
 if(c.weekId<term.weekId)return empty(term);
 if(c.tag!==term.tag||c.startsAtMs!==term.startsAtMs||c.untilMs!==term.untilMs||!int(c.revision)||!(c.kingId===null?c.kingEpoch===null:validId(c.kingId)&&validEpoch(c.kingEpoch))||!c.officeEpochs||typeof c.officeEpochs!=='object'||Array.isArray(c.officeEpochs)||!c.offices||typeof c.offices!=='object'||Array.isArray(c.offices)||Object.entries(c.offices).some(([k,v])=>!isOffice(k)||!validId(v)||v===c.kingId)||Object.keys(c.officeEpochs).length!==Object.keys(c.offices).length||Object.keys(c.offices).some(k=>!validEpoch(c.officeEpochs[k as Office]))||new Set(Object.values(c.offices)).size!==Object.values(c.offices).length||!(c.agenda===null||isDecree(c.agenda))||![c.lastArrivalAtMs,c.lastDecreeAtMs].every(x=>x===null||int(x)&&x>=term.startsAtMs&&x<term.untilMs)||!Array.isArray(c.history)||c.history.length!==Math.min(c.revision,24)||c.history.some((n,i)=>!types.includes(n.type)||!int(n.atMs)||n.atMs<term.startsAtMs||n.atMs>=term.untilMs||i>0&&n.atMs<c.history[i-1].atMs||!validId(n.actor)||!(n.target===null||validId(n.target))||!(n.value===null||isOffice(n.value)||isDecree(n.value))))return fail('INTEGRITY');
 return structuredClone(c);
}
export function parseCourt(raw:unknown):CourtCommand{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('INVALID_COMMAND');
 const c=raw as CourtCommand;
 if(Object.keys(c).length!==5||!['type','weekId','revision','target','value'].every(k=>Object.hasOwn(c,k))||!types.includes(c.type)||!int(c.weekId)||!int(c.revision))return fail('INVALID_COMMAND');
 if((c.type==='CROWN'||c.type==='APPOINT')?!validId(c.target):c.target!==null)return fail('INVALID_COMMAND');
 if(c.type==='DECREE'?!isDecree(c.value):c.type==='APPOINT'||c.type==='CLEAR_OFFICE'?!isOffice(c.value):c.value!==null)return fail('INVALID_COMMAND');
 return {type:c.type,weekId:c.weekId,revision:c.revision,target:c.target,value:c.value};
}
const member=(g:Guild|null,id:string|null)=>!g||g.closed||!id?undefined:g.members.find(m=>m.id===id);
const epoch=(m:NonNullable<ReturnType<typeof member>>)=>m.joinedAtMs+':'+(m.joinedRevision??0);
export function courtView(c:Court|null,g:Guild|null,id:string,now:number){
 if(!c)return {term:null,kingId:null,isKing:false,canCrown:false,canAnnounce:false,canDecree:false,offices:{},agenda:null,notice:null,history:[],candidates:[]};
 const incumbent=member(g,c.kingId),king=incumbent&&epoch(incumbent)===c.kingEpoch?c.kingId:null,leader=member(g,id)?.role==='LEADER',isKing=king===id;
 const notice=[...c.history].reverse().find(n=>(n.type==='ARRIVAL'&&now-n.atMs<1800000||n.type==='CROWN'&&now-n.atMs<3600000||n.type==='DECREE'&&now-n.atMs<7200000)&&(n.type==='CROWN'?n.target===king:n.actor===king))??null;
 return {term:{weekId:c.weekId,tag:c.tag,startsAtMs:c.startsAtMs,untilMs:c.untilMs,revision:c.revision},kingId:king,isKing,canCrown:leader&&!king,canAnnounce:isKing&&(c.lastArrivalAtMs===null||now>=c.lastArrivalAtMs+ARRIVAL_INTERVAL),canDecree:isKing&&(c.lastDecreeAtMs===null||now>=c.lastDecreeAtMs+DECREE_INTERVAL),offices:king?Object.fromEntries(Object.entries(c.offices).filter(([k,v])=>{const m=member(g,v);return m&&epoch(m)===c.officeEpochs[k as Office];})):{},agenda:king?c.agenda:null,notice,history:c.history,candidates:leader&&!king||isKing?g!.members.map(m=>({id:m.id,role:m.role})):[]};
}
export function transitionCourt(c:Court,g:Guild|null,id:string,a:CourtCommand,now:number):Court{
 if(now<c.startsAtMs||now>=c.untilMs||a.weekId!==c.weekId)return fail('TERM_CHANGED');
 if(a.revision!==c.revision)return fail('REVISION_CONFLICT');
 const view=courtView(c,g,id,now),next=structuredClone(c);
 if(a.type==='CROWN'){
  if(!view.canCrown||!member(g,a.target))return fail('CROWN_FORBIDDEN');
  next.kingId=a.target;next.kingEpoch=epoch(member(g,a.target)!);next.offices={};next.officeEpochs={};next.agenda=null;
 }else{
  if(!view.isKing)return fail('KING_REQUIRED');
  if(a.type==='ARRIVAL'){if(!view.canAnnounce)return fail('ARRIVAL_COOLDOWN');next.lastArrivalAtMs=now;}
  if(a.type==='DECREE'){if(!view.canDecree)return fail('DECREE_COOLDOWN');next.agenda=a.value as Decree;next.lastDecreeAtMs=now;}
  if(a.type==='APPOINT'){if(!member(g,a.target)||a.target===id||Object.values(view.offices).includes(a.target!))return fail('OFFICE_FORBIDDEN');for(const k of OFFICES)if(next.offices[k]===a.target){delete next.offices[k];delete next.officeEpochs[k];}next.offices[a.value as Office]=a.target!;next.officeEpochs[a.value as Office]=epoch(member(g,a.target)!);}
  if(a.type==='CLEAR_OFFICE'){if(!next.offices[a.value as Office])return fail('OFFICE_VACANT');delete next.offices[a.value as Office];delete next.officeEpochs[a.value as Office];}
 }
 next.revision++;next.history=[...next.history,{type:a.type,atMs:now,actor:id,target:a.target,value:a.value}].slice(-24);
 return next;
}
