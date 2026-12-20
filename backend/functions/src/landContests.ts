import {rallyBusy} from './rallies';
import {marchBusy} from './cityMarch';
// Fictional border contest: deterministic team score, no random outcome or troop losses.
import type {State,Resources} from './engine';
import {validId,validTag,type Role} from './alliance';
import {validCoord,tileKey,type Point} from './world';
import {checkAllianceLand,checkLandBoard,connected,neighbors,protectedLand,LAND_CAP,type AllianceLand,type LandBoard,type Plot} from './worldLand';
import {validKingdom} from './kingdoms';
import {formationSummary,getFormation,formationCapacity} from './formations';
import {troopStats} from './strategy';
import type {Troop} from './catalog';
import {adventureState} from './adventures';
import {trials} from './trials';
import {frontier} from './frontier';
import {wildlifeBusy} from './wildlife';
export const CONTEST_RULES={durationMs:86400000,cooldownMs:172800000,minAgeMs:86400000,castle:8,minUnits:100,minPower:500,maxScore:5000,maxMembers:5,minChallengers:2,flagDefense:500,developmentDefense:300,openCost:{wheat:1800,iron:1000,gold:150},joinCost:{wheat:350,iron:200,gold:25}} as const;
export const CONTEST_ACTIONS=['OPEN_LAND_CONTEST','JOIN_LAND_CONTEST','RESOLVE_LAND_CONTEST'] as const;
export const contestAction=(x:unknown)=>CONTEST_ACTIONS.includes(x as typeof CONTEST_ACTIONS[number]);
export type Side='CHALLENGER'|'HOLDER';
export type ContestEntry={side:Side;score:number;atMs:number;units:number};
export type Contest=Point & {id:string;revision:number;baseRevision:number;challenger:string;holder:string;challengerRevision:number;holderRevision:number;holderFlagLevel:number;holderDevelopment:number;openedAtMs:number;endsAtMs:number;entries:Record<string,ContestEntry>;resolvedAtMs:number|null;winner:string|null;cooldownUntilMs:number};
export type ContestLock=Point & {id:string;tag:string;side:Side};
export type ContestMark=Point & {id:string;challenger:string;holder:string;endsAtMs:number};
export type ContestIndex={revision:number;items:Record<string,ContestMark>};
export type LandDuty=Point & {id:string;realm:string;tag:string;side:Side;slot:number;hero:number;units:Record<string,number>;score:number;startedAtMs:number;endsAtMs:number};
const fail=(why:string):never=>{throw Error('CONTEST_'+why);};
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[])=>map(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const side=(v:unknown):v is Side=>v==='CHALLENGER'||v==='HOLDER';
const same=(p:Point,q:Point)=>p.x===q.x&&p.y===q.y;
const count=(units:Record<string,number>)=>Object.values(units).reduce((a,b)=>a+b,0);
const power=(units:Record<string,number>)=>Object.entries(units).reduce((a,[k,n])=>{const [t,l]=k.split(':');return a+troopStats(t as Troop,Number(l)).power*n;},0);
const score=(p:number)=>Math.min(CONTEST_RULES.maxScore,p);
export function contestTotals(c:Contest){
 const a=Object.values(c.entries).filter(e=>e.side==='CHALLENGER'),b=Object.values(c.entries).filter(e=>e.side==='HOLDER');
 const challenger=a.reduce((n,e)=>n+e.score,0),holder=b.reduce((n,e)=>n+e.score,0)+c.holderFlagLevel*CONTEST_RULES.flagDefense+c.holderDevelopment*CONTEST_RULES.developmentDefense;
 return {challenger,holder,challengers:a.length,holders:b.length,winner:a.length>=CONTEST_RULES.minChallengers&&challenger>holder?c.challenger:c.holder};
}
export function checkContest(raw:unknown,p:Point):Contest|null{
 if(raw===undefined)return null;const c=raw as Contest;
 if(!exact(c,['x','y','id','revision','baseRevision','challenger','holder','challengerRevision','holderRevision','holderFlagLevel','holderDevelopment','openedAtMs','endsAtMs','entries','resolvedAtMs','winner','cooldownUntilMs'])||!same(c,p)||!validCoord(c.x)||!validCoord(c.y)||protectedLand(c.x,c.y)||!validId(c.id)||!validTag(c.challenger)||!validTag(c.holder)||c.challenger===c.holder||!int(c.baseRevision)||!int(c.revision,1)||!int(c.challengerRevision,1)||!int(c.holderRevision,1)||!int(c.holderFlagLevel,1,3)||!int(c.holderDevelopment,0,3)||!int(c.openedAtMs)||c.endsAtMs!==c.openedAtMs+CONTEST_RULES.durationMs||!map(c.entries)||Object.keys(c.entries).length<1||Object.keys(c.entries).length>2*CONTEST_RULES.maxMembers)return fail('INTEGRITY');
 for(const [id,e] of Object.entries(c.entries))if(!validId(id)||!exact(e,['side','score','atMs','units'])||!side(e.side)||!int(e.score,CONTEST_RULES.minPower,CONTEST_RULES.maxScore)||!int(e.units,CONTEST_RULES.minUnits,10000)||!int(e.atMs,c.openedAtMs,c.endsAtMs-1))return fail('INTEGRITY');
 const t=contestTotals(c),len=Object.keys(c.entries).length;
 if(t.challengers<1||t.challengers>CONTEST_RULES.maxMembers||t.holders>CONTEST_RULES.maxMembers||!Object.values(c.entries).some(e=>e.side==='CHALLENGER'&&e.atMs===c.openedAtMs)||c.revision!==c.baseRevision+len+Number(c.resolvedAtMs!==null)||!(c.resolvedAtMs===null?c.winner===null&&c.cooldownUntilMs===0:int(c.resolvedAtMs,c.endsAtMs)&&c.winner===t.winner&&c.cooldownUntilMs===c.resolvedAtMs+CONTEST_RULES.cooldownMs))return fail('INTEGRITY');return c;
}
export function checkLock(raw:unknown,tag:string):ContestLock|null{
 if(raw===undefined)return null;const l=raw as ContestLock;
 if(!exact(l,['id','tag','side','x','y'])||l.tag!==tag||!validTag(tag)||!validId(l.id)||!side(l.side)||!validCoord(l.x)||!validCoord(l.y)||protectedLand(l.x,l.y))return fail('INTEGRITY');return l;
}
export function lockFor(c:Contest,s:Side):ContestLock{return {id:c.id,tag:s==='CHALLENGER'?c.challenger:c.holder,side:s,x:c.x,y:c.y};}
export function lockMatches(l:ContestLock|null,c:Contest,s:Side){const expected=lockFor(c,s);if(!l||l.id!==expected.id||l.tag!==expected.tag||l.side!==s||!same(l,c))return fail('LOCK_INTEGRITY');}
export function markFor(c:Contest):ContestMark{return {id:c.id,x:c.x,y:c.y,challenger:c.challenger,holder:c.holder,endsAtMs:c.endsAtMs};}
export function checkContestIndex(raw:unknown,cx:number,cy:number):ContestIndex{
 if(raw===undefined)return {revision:0,items:{}};const b=raw as ContestIndex;
 if(!exact(b,['revision','items'])||!int(b.revision)||!map(b.items)||Object.keys(b.items).length>1024||Object.keys(b.items).length>b.revision)return fail('INTEGRITY');
 for(const [k,m] of Object.entries(b.items))if(!exact(m,['id','x','y','challenger','holder','endsAtMs'])||!validId(m.id)||!validCoord(m.x)||!validCoord(m.y)||Math.floor(m.x/32)!==cx||Math.floor(m.y/32)!==cy||tileKey(m.x,m.y)!==k||!validTag(m.challenger)||!validTag(m.holder)||m.challenger===m.holder||!int(m.endsAtMs)||protectedLand(m.x,m.y))return fail('INTEGRITY');return b;
}
export function indexTransition(b:ContestIndex,c:Contest,add:boolean){
 const next=structuredClone(b),key=tileKey(c.x,c.y),mark=next.items[key];
 if(add){if(mark)return fail('INDEX_INTEGRITY');next.items[key]=markFor(c);}
 else{if(!mark||!same(mark,c)||mark.id!==c.id||mark.challenger!==c.challenger||mark.holder!==c.holder||mark.endsAtMs!==c.endsAtMs)return fail('INDEX_INTEGRITY');delete next.items[key];}
 next.revision++;return checkContestIndex(next,Math.floor(c.x/32),Math.floor(c.y/32));
}
export function topology(a:AllianceLand|null,b:AllianceLand|null,p:Point,plot:Plot|null){
 const blockers:string[]=[],key=tileKey(p.x,p.y);
 if(!a||!b||a.tag===b.tag||!plot||plot.tag!==b.tag)blockers.push('CONTEST_RIVAL_REQUIRED');
 if(!a?.flag||!b?.flag)blockers.push('CONTEST_FLAG_REQUIRED');
 if(plot?.flagLevel||b?.flag===key)blockers.push('CONTEST_FLAG_PROTECTED');
 if(a&&a.plots.length>=LAND_CAP[a.level])blockers.push('CONTEST_LAND_CAPACITY');
 if(a&&!neighbors(p).some(k=>a.plots.includes(k)))blockers.push('CONTEST_CONNECTION_REQUIRED');
 if(b&&(!b.plots.includes(key)||!connected(b.plots.filter(k=>k!==key))))blockers.push('CONTEST_HOLDER_CONNECTION');
 return blockers;
}
export function dutyBusy(s:State,slot:number,hero:number){const d=s.landDuty,p=s.palaceDuty;return !!p&&(p.slot===slot||hero>0&&p.hero===hero)||!!d&&(d.slot===slot||hero>0&&d.hero===hero)||marchBusy(s,slot,hero)||rallyBusy(s,slot,hero);}
export const dutyAway=(s:State)=>count(s.landDuty?.units??{})+count(s.palaceDuty?.units??{});
export function dutyQuote(s:State,slot:number,cost:Resources){
 const f=formationSummary(s,slot),blockers:string[]=[];
 if(!s.home)blockers.push('JOIN_WORLD_REQUIRED');
 if(s.buildings.CASTLE<CONTEST_RULES.castle)blockers.push('CONTEST_CASTLE_REQUIRED');
 if(s.landDuty)blockers.push('CONTEST_DUTY_ACTIVE');
 if(!f.ready||!f.hero||f.count<CONTEST_RULES.minUnits||f.power<CONTEST_RULES.minPower)blockers.push('FORMATION_NOT_READY');
 if(adventureState(s).active.some(j=>j.slot===slot||j.hero===f.hero)||trials(s).active?.slot===slot||trials(s).active?.hero===f.hero||frontier(s).active?.slot===slot||frontier(s).active?.hero===f.hero||wildlifeBusy(s,slot,f.hero)||s.palaceDuty?.slot===slot||s.palaceDuty?.hero===f.hero||marchBusy(s,slot,f.hero)||rallyBusy(s,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]<cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {slot,hero:f.hero,count:f.count,score:score(f.power),cost,eligible:!blockers.length,blockers};
}
export function openContestQuote(s:State,role:Role|null,a:AllianceLand|null,b:AllianceLand|null,p:Point,plot:Plot|null,old:Contest|null,ownLock:ContestLock|null,otherLock:ContestLock|null,now:number,slot:number){
 const q=dutyQuote(s,slot,CONTEST_RULES.openCost),blockers=[...topology(a,b,p,plot),...q.blockers];
 if(role!=='LEADER'&&role!=='OFFICER')blockers.push('CONTEST_STAFF_REQUIRED');
 if(old?.resolvedAtMs===null||ownLock||otherLock)blockers.push('CONTEST_GUILD_LOCKED');
 if(old&&now<old.cooldownUntilMs)blockers.push('CONTEST_COOLDOWN');
 if(plot&&now<plot.claimedAtMs+CONTEST_RULES.minAgeMs)blockers.push('CONTEST_NEW_LAND_PROTECTED');
 return {...q,eligible:!blockers.length,blockers};
}
export function joinContestQuote(s:State,c:Contest|null,tag:string|null,id:string,slot:number,now:number){
 const q=dutyQuote(s,slot,CONTEST_RULES.joinCost),blockers=[...q.blockers],which:Side|null=tag===c?.challenger?'CHALLENGER':tag===c?.holder?'HOLDER':null;
 if(!c||c.resolvedAtMs!==null||now>=c.endsAtMs)blockers.push('CONTEST_NOT_OPEN');
 if(!which)blockers.push('CONTEST_SIDE_REQUIRED');
 if(c&&Object.hasOwn(c.entries,id))blockers.push('CONTEST_ALREADY_JOINED');
 if(c&&which&&Object.values(c.entries).filter(e=>e.side===which).length>=CONTEST_RULES.maxMembers)blockers.push('CONTEST_SIDE_FULL');
 return {...q,side:which,eligible:!blockers.length,blockers};
}
function reserve(s:State,c:Contest,tag:string,which:Side,id:string,q:ReturnType<typeof dutyQuote>,now:number){
 if(!q.eligible)throw Error(q.blockers[0]??'CONTEST_INELIGIBLE');
 const units={...getFormation(s,q.slot).units};
 for(const [k,n] of Object.entries(units))s.troops[k].available-=n;
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.cost[k];
 s.landDuty={x:c.x,y:c.y,id:c.id,realm:s.home!.realm,tag,side:which,slot:q.slot,hero:q.hero,units,score:q.score,startedAtMs:now,endsAtMs:c.endsAtMs};
 c.entries[id]={side:which,score:q.score,units:q.count,atMs:now};c.revision++;
}
export function openContest(s:State,role:Role|null,a:AllianceLand,b:AllianceLand,p:Point,plot:Plot,old:Contest|null,ownLock:ContestLock|null,otherLock:ContestLock|null,now:number,slot:number,id:string,contestId:string){
 const q=openContestQuote(s,role,a,b,p,plot,old,ownLock,otherLock,now,slot);
 if(!q.eligible)throw Error(q.blockers[0]??'CONTEST_INELIGIBLE');
 const c:Contest={...p,id:contestId,revision:old?.revision??0,baseRevision:old?.revision??0,challenger:a.tag,holder:b.tag,challengerRevision:a.revision,holderRevision:b.revision,holderFlagLevel:b.level,holderDevelopment:plot.development??0,openedAtMs:now,endsAtMs:now+CONTEST_RULES.durationMs,entries:{},resolvedAtMs:null,winner:null,cooldownUntilMs:0};
 reserve(s,c,a.tag,'CHALLENGER',id,q,now);return checkContest(c,p)!;
}
export function joinContest(s:State,old:Contest,tag:string|null,id:string,slot:number,now:number){
 const q=joinContestQuote(s,old,tag,id,slot,now);if(!q.eligible||!q.side||!tag)throw Error(q.blockers[0]??'CONTEST_INELIGIBLE');
 const c=structuredClone(old);reserve(s,c,tag,q.side,id,q,now);return checkContest(c,c)!;
}
export function resolveContest(c:Contest,a:AllianceLand,b:AllianceLand,board:LandBoard,now:number){
 if(c.resolvedAtMs!==null||now<c.endsAtMs)return fail('NOT_READY');
 const key=tileKey(c.x,c.y),plot=board.plots[key]??null;
 if(a.revision!==c.challengerRevision||b.revision!==c.holderRevision||a.tag!==c.challenger||b.tag!==c.holder||b.level!==c.holderFlagLevel||(plot?.development??0)!==c.holderDevelopment||topology(a,b,c,plot).length)return fail('LAND_INTEGRITY');
 const next=structuredClone(c),winner=contestTotals(c).winner;
 next.winner=winner;next.resolvedAtMs=now;next.cooldownUntilMs=now+CONTEST_RULES.cooldownMs;next.revision++;
 const lands={challenger:structuredClone(a),holder:structuredClone(b),board:structuredClone(board)};
 if(winner===a.tag){
  lands.challenger.plots.push(key);lands.challenger.plots.sort();lands.challenger.revision++;
  lands.holder.plots=lands.holder.plots.filter(k=>k!==key);lands.holder.revision++;
  lands.board.plots[key]={x:c.x,y:c.y,tag:a.tag,claimedAtMs:now,flagLevel:0,...(plot?.development?{development:plot.development}:{})};lands.board.revision++;
 }
 checkAllianceLand(lands.challenger,a.tag);checkAllianceLand(lands.holder,b.tag);checkLandBoard(lands.board,Math.floor(c.x/32),Math.floor(c.y/32));
 return {contest:checkContest(next,c)!,...lands,changed:winner===a.tag};
}
export function contestView(c:Contest|null,now:number,id:string){
 if(!c)return null;const t=contestTotals(c);
 return {id:c.id,x:c.x,y:c.y,revision:c.revision,challenger:c.challenger,holder:c.holder,openedAtMs:c.openedAtMs,endsAtMs:c.endsAtMs,resolvedAtMs:c.resolvedAtMs,winner:c.winner,cooldownUntilMs:c.cooldownUntilMs,phase:c.resolvedAtMs!==null?'RESOLVED':now>=c.endsAtMs?'READY':'OPEN',challengerScore:t.challenger,holderScore:t.holder,holderDevelopment:c.holderDevelopment,holderFlagLevel:c.holderFlagLevel,challengers:t.challengers,holders:t.holders,mine:c.entries[id]?.side??null,resolveEligible:c.resolvedAtMs===null&&now>=c.endsAtMs};
}
export function expireDuty(s:State,now:number){
 const d=s.landDuty;if(!d||now<d.endsAtMs)return false;
 for(const [k,n] of Object.entries(d.units))s.troops[k].available+=n;
 delete s.landDuty;return true;
}
export function checkDuty(s:State){
 const d=s.landDuty;if(d===undefined)return;
 if(!exact(d,['x','y','id','realm','tag','side','slot','hero','units','score','startedAtMs','endsAtMs'])||!validCoord(d.x)||!validCoord(d.y)||protectedLand(d.x,d.y)||!validId(d.id)||!s.home||!validKingdom(d.realm)||d.realm!==s.home.realm||!validTag(d.tag)||!side(d.side)||!int(d.slot,1,3)||!int(d.hero,1,10)||!s.heroes[String(d.hero)]?.unlocked||!map(d.units)||!Object.keys(d.units).length||Object.entries(d.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!int(n,1,10000)||!s.troops[k])||!int(d.startedAtMs)||!int(d.endsAtMs,d.startedAtMs+1,d.startedAtMs+CONTEST_RULES.durationMs)||s.buildings.CASTLE<CONTEST_RULES.castle||count(d.units)<CONTEST_RULES.minUnits||count(d.units)>formationCapacity(s)||power(d.units)<CONTEST_RULES.minPower||d.score!==score(power(d.units))||adventureState(s).active.some(j=>j.slot===d.slot||j.hero===d.hero)||trials(s).active?.slot===d.slot||trials(s).active?.hero===d.hero||frontier(s).active?.slot===d.slot||frontier(s).active?.hero===d.hero||wildlifeBusy(s,d.slot,d.hero))return fail('DUTY_INTEGRITY');
}

// Public bounded per-parcel result register; full immutable records remain server-private.
export type ContestHistoryEntry={id:string;challenger:string;holder:string;winner:string;atMs:number;challengerScore:number;holderScore:number};
export type ContestHistory={revision:number;results:ContestHistoryEntry[]};
export function checkContestHistory(raw:unknown):ContestHistory{
 if(raw===undefined)return {revision:0,results:[]};const h=raw as ContestHistory;
 if(!exact(h,['revision','results'])||!int(h.revision)||!Array.isArray(h.results)||h.results.length!==Math.min(8,h.revision)||new Set(h.results.map(r=>r?.id)).size!==h.results.length)return fail('HISTORY_INTEGRITY');
 let last=0;for(const r of h.results){if(!exact(r,['id','challenger','holder','winner','atMs','challengerScore','holderScore'])||!validId(r.id)||!validTag(r.challenger)||!validTag(r.holder)||r.challenger===r.holder||![r.challenger,r.holder].includes(r.winner)||!int(r.atMs,last)||!int(r.challengerScore,CONTEST_RULES.minPower,CONTEST_RULES.maxMembers*CONTEST_RULES.maxScore)||!int(r.holderScore,CONTEST_RULES.flagDefense,CONTEST_RULES.maxMembers*CONTEST_RULES.maxScore+3*(CONTEST_RULES.flagDefense+CONTEST_RULES.developmentDefense))||r.winner===r.challenger&&r.challengerScore<=r.holderScore)return fail('HISTORY_INTEGRITY');last=r.atMs;}
 return h;
}
export function appendContestHistory(old:ContestHistory,c:Contest){
 if(c.resolvedAtMs===null||!c.winner||old.results.some(r=>r.id===c.id))return fail('HISTORY_INTEGRITY');
 const t=contestTotals(c);return checkContestHistory({revision:old.revision+1,results:[...old.results,{id:c.id,challenger:c.challenger,holder:c.holder,winner:c.winner,atMs:c.resolvedAtMs,challengerScore:t.challenger,holderScore:t.holder}].slice(-8)});
}
