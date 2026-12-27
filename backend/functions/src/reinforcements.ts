import {profileFor,checkProfile,checkMatch,includesSide,type Profile,type MatchResult} from './matchup';
import {checkScoreBreakdown,sameScoreBreakdown,type ScoreBreakdown} from './combatDoctrine';
// Original fictional game: an allied reserve corps may reinforce one pending city/rally defense.
// Troops remain owned by their sender. Only arrived reserves contribute at the battle deadline.
import type {State,Resources} from './engine';
import type {Point} from './world';
import {distance,validCoord,WORLD_SIZE} from './world';
import {validId,validTag} from './alliance';
import {validKingdom} from './kingdoms';
import {formationCapacity,formationSummary,getFormation} from './formations';
import {troopReceipt,checkTroopReceipt,type TroopReceipt,scoreBreakdown,corpsTerms,type WarUnits} from './warProperties';
import {cityDuties,marchSlotBusy,marchDuration,MARCH_RULES} from './cityMarch';
import {travelTimeline,spendBoost,boostOptions,type TravelBoost} from './marchBoosts';
export const SUPPORT_RULES={castle:8,maxCorps:2,scorePercent:80,historyLimit:24,range:WORLD_SIZE-1,stationMs:24*3600000,maxStationMs:7*24*3600000} as const;
export const SUPPORT_ACTIONS=['SEND_REINFORCEMENT','STATION_REINFORCEMENT','EXTEND_REINFORCEMENT','RECALL_REINFORCEMENT','DISMISS_REINFORCEMENT','BOOST_REINFORCEMENT'] as const;
export const supportAction=(v:unknown)=>SUPPORT_ACTIONS.includes(v as typeof SUPPORT_ACTIONS[number]);
export type BattleKind='CITY'|'RALLY';
export type SupportKind=BattleKind|'STANDING';
export type Engagement={kind:BattleKind;battleId:string};
export type SupportOutcome='VICTORY'|'DEFEAT'|'LATE'|'RECALLED'|'DISMISSED'|'CANCELLED'|'EXPIRED';
export type SupportDuty={stationUntilMs?:number;engagement?:Engagement;profile?:Profile;breakdown?:ScoreBreakdown;id:string;realm:string;tag:string;from:Point;to:Point;battleId:string;kind:SupportKind;slot:number;hero:number;units:WarUnits;score:number;speed:number;departAtMs:number;arriveAtMs:number;outboundBoosts?:TravelBoost[];returnStartedAtMs:number|null;returnAtMs:number|null;returnBoosts?:TravelBoost[];wounded:WarUnits;outcome:SupportOutcome|null};
export type SupportLink={stationUntilMs?:number;id:string;battleId:string;kind:SupportKind;identity:string;from:Point;count:number;score:number;arriveAtMs:number};
export type SupportReport={troopReceipt?:TroopReceipt;engagement?:Engagement;match?:MatchResult;breakdown?:ScoreBreakdown;id:string;realm:string;tag:string;to:Point;battleId:string;kind:SupportKind;outcome:SupportOutcome;atMs:number;count:number;wounded:number;score:number};
export type SupportRecord={senderUid:string;hostUid:string;senderIdentity:string;hostIdentity:string;senderEpoch:string;hostEpoch:string;duty:SupportDuty};
export type SupportIndex=Record<string,{sender:string;host:string}>;
const fail=(x:string):never=>{throw Error('SUPPORT_'+x);};
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(a:unknown):a is Record<string,unknown>=>!!a&&typeof a==='object'&&!Array.isArray(a);
const exact=(a:unknown,keys:string[])=>map(a)&&Object.keys(a).length===keys.length&&keys.every(k=>Object.hasOwn(a,k));
const point=(p:unknown):p is Point=>exact(p,['x','y'])&&validCoord((p as Point).x)&&validCoord((p as Point).y);
const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
const xy=(p:Point)=>({x:p.x,y:p.y});
export const supportCount=(u:WarUnits)=>Object.values(u).reduce((a,b)=>a+b,0);
export const supportAway=(s:State)=>supportCount(s.supportDuty?.units??{});
export const supportBusy=(s:State,slot:number,hero:number)=>!!s.supportDuty&&(slot>0&&s.supportDuty.slot===slot||hero>0&&s.supportDuty.hero===hero);
export const supportLinks=(s:State)=>s.incomingSupports??[];
// Arrival is inclusive, station expiry is exclusive, in both projection and settlement.
export function supportEligibleAt(link:Pick<SupportLink,'kind'|'arriveAtMs'|'stationUntilMs'>,at:number):boolean{
 return link.arriveAtMs<=at&&(link.kind!=='STANDING'||link.stationUntilMs!>at);
}
export function threatened(s:State):{id:string,kind:BattleKind,endsAtMs:number}|null{
 const c=cityDuties(s).find(t=>t.role==='DEFENDER'&&t.returnAtMs===null);
 if(c)return {id:c.id,kind:'CITY',endsAtMs:c.arriveAtMs};
 const r=s.rallyDuty;if(r?.role==='DEFENDER'&&r.arriveAtMs!==null)return {id:r.id,kind:'RALLY',endsAtMs:r.arriveAtMs};
 return null;
}
export function supportQuote(source:State,host:State|null,slot:number,now:number,allied:boolean,standing=false){
 const f=formationSummary(source,slot),t=corpsTerms(source,slot,now);
 const dist=source.home&&host?.home?distance(source.home,host.home):0,speed=t.speed||8,durationMs=source.home&&host?.home?marchDuration(source.home,host.home,speed):0;
 const cost:Resources={wheat:80+f.count+dist*4+(standing?2*f.count:0),iron:40+Math.ceil(f.count/5)+(standing?Math.ceil(f.count/4):0),gold:20+(standing?30:0)};
 const b:string[]=[],battle=host?threatened(host):null,links=host?supportLinks(host):[];
 if(!source.home||!host?.home||source.home.realm!==host.home.realm||same(source.home,host.home))b.push('SUPPORT_TARGET');
 if(!allied)b.push('SUPPORT_ALLIANCE_REQUIRED');
 if(source.buildings.CASTLE<SUPPORT_RULES.castle||!host||host.buildings.CASTLE<SUPPORT_RULES.castle)b.push('SUPPORT_CASTLE_REQUIRED');
 if(source.cityMarch||source.rallyDuty||source.supportDuty||supportLinks(source).length||host?.supportDuty)b.push('SUPPORT_BUSY');
 if(source.shieldUntilMs>now)b.push('MARCH_SHIELDED');
 if(dist>SUPPORT_RULES.range)b.push('SUPPORT_RANGE');
 if(standing){if(battle)b.push('SUPPORT_STATION_THREAT');}
 else if(!battle||battle.endsAtMs<=now)b.push('SUPPORT_NO_THREAT');
 else if(now+durationMs>battle.endsAtMs)b.push('SUPPORT_TOO_LATE');
 if(links.length>=SUPPORT_RULES.maxCorps||host&&links.reduce((n,x)=>n+x.count,0)+f.count>formationCapacity(host))b.push('SUPPORT_CAPACITY');
 if(!f.ready||!f.hero||f.count<MARCH_RULES.minUnits)b.push('FORMATION_NOT_READY');
 if(marchSlotBusy(source,slot,f.hero))b.push('FORMATION_OR_HERO_AWAY');
 if((['wheat','iron','gold'] as const).some(k=>source.resources[k]<cost[k]))b.push('INSUFFICIENT_RESOURCES');
 return {slot,hero:f.hero,count:f.count,score:Math.max(1,Math.floor(t.fieldDefenseScore*SUPPORT_RULES.scorePercent/100)),speed,durationMs,cost,battle,...(standing?{stationUntilMs:now+SUPPORT_RULES.stationMs}:{}),eligible:!b.length,blockers:b};
}
export function supportLink(r:SupportRecord):SupportLink{
 const t=r.duty;return {...(t.stationUntilMs!==undefined?{stationUntilMs:t.stationUntilMs}:{}),id:t.id,battleId:t.battleId,kind:t.kind,identity:r.senderIdentity,from:t.from,count:supportCount(t.units),score:t.score,arriveAtMs:t.arriveAtMs};
}
export function dispatchSupport(source:State,host:State,record:Omit<SupportRecord,'duty'>,id:string,tag:string,slot:number,now:number,standing=false){
 const q=supportQuote(source,host,slot,now,true,standing);if(!q.eligible||!standing&&!q.battle)throw Error(q.blockers[0]??'SUPPORT_NO_THREAT');
 const units={...getFormation(source,slot).units};
 for(const [k,n] of Object.entries(units)){if(source.troops[k].available<n)fail('RESERVATION_INTEGRITY');source.troops[k].available-=n;}
 for(const k of ['wheat','iron','gold'] as const)source.resources[k]-=q.cost[k];
 const duty:SupportDuty={id,realm:source.home!.realm,tag,from:xy(source.home!),to:xy(host.home!),battleId:standing?id:q.battle!.id,kind:standing?'STANDING':q.battle!.kind,...(standing?{stationUntilMs:now+SUPPORT_RULES.stationMs}:{}),slot,hero:q.hero,units,score:q.score,profile:profileFor(corpsTerms(source,slot,now,units,q.hero),'SUPPORT'),breakdown:scoreBreakdown(corpsTerms(source,slot,now,units,q.hero),'SUPPORT'),speed:q.speed,departAtMs:now,arriveAtMs:now+q.durationMs,returnStartedAtMs:null,returnAtMs:null,wounded:{},outcome:null};
 const r:SupportRecord={...record,duty};source.supportDuty=structuredClone(duty);host.incomingSupports=[...supportLinks(host),supportLink(r)];return r;
}
const outbound=(t:SupportDuty)=>travelTimeline(t.departAtMs,t.departAtMs+marchDuration(t.from,t.to,t.speed),t.outboundBoosts,'OUTBOUND');
export function supportReturnTiming(t:SupportDuty){
 if(t.returnStartedAtMs===null)return fail('STATE_INTEGRITY');
 const start=t.returnStartedAtMs,fraction=outbound(t).at(start);
 return {start,fraction,baseEnd:start+Math.max(MARCH_RULES.baseMs,Math.ceil(marchDuration(t.from,t.to,t.speed)*fraction/1000000))};
}
const canonical=(v:unknown):string=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':map(v)?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
export function verifySupportPair(r:SupportRecord,source:State,host:State){
 if(!source.supportDuty||canonical(source.supportDuty)!==canonical(r.duty)||r.duty.returnAtMs!==null||!source.home||!host.home||!same(source.home,r.duty.from)||!same(host.home,r.duty.to)||source.home.realm!==r.duty.realm||host.home.realm!==r.duty.realm||!supportLinks(host).some(x=>canonical(x)===canonical(supportLink(r))))fail('PAIR_INTEGRITY');
 const battle=threatened(host);if(r.duty.kind!=='STANDING'&&(!battle||battle.id!==r.duty.battleId||battle.kind!==r.duty.kind))fail('PAIR_INTEGRITY');
}
export function boostSupportOutbound(r:SupportRecord,source:State,host:State,item:unknown,now:number){
 verifySupportPair(r,source,host);const threat=threatened(host);if(r.duty.kind==='STANDING'?now>=r.duty.stationUntilMs!:!threat||now>=threat.endsAtMs)fail('NO_THREAT');
 const t=r.duty,q=spendBoost(source,t.departAtMs,t.departAtMs+marchDuration(t.from,t.to,t.speed),t.outboundBoosts,'OUTBOUND',item,now);
 t.outboundBoosts=q.steps;t.arriveAtMs=q.endsAtMs;source.supportDuty=structuredClone(t);host.incomingSupports=supportLinks(host).map(x=>x.id===t.id?supportLink(r):x);return q;
}
export function extensionQuote(t:SupportDuty,source:State,host:State,now:number){
 const count=supportCount(t.units),cost:Resources={wheat:2*count,iron:Math.ceil(count/4),gold:30};
 const until=(t.stationUntilMs??0)+SUPPORT_RULES.stationMs,eligible=t.kind==='STANDING'&&t.returnAtMs===null&&now<t.stationUntilMs!&&now>=t.arriveAtMs&&!threatened(host)&&until<=t.departAtMs+SUPPORT_RULES.maxStationMs&&(['wheat','iron','gold'] as const).every(k=>source.resources[k]>=cost[k]);
 return {cost,until,eligible};
}
export function extendStation(r:SupportRecord,source:State,host:State,now:number){
 verifySupportPair(r,source,host);const q=extensionQuote(r.duty,source,host,now);if(!q.eligible) return fail('STATION_EXTEND_UNAVAILABLE');
 for(const k of ['wheat','iron','gold'] as const)source.resources[k]-=q.cost[k];
 r.duty.stationUntilMs=q.until;source.supportDuty=structuredClone(r.duty);host.incomingSupports=supportLinks(host).map(x=>x.id===r.duty.id?supportLink(r):x);return q;
}
export function verifySupportReturn(r:SupportRecord,source:State){
 if(!source.supportDuty||canonical(source.supportDuty)!==canonical(r.duty)||r.duty.returnAtMs===null||!source.home||source.home.realm!==r.duty.realm||!same(source.home,r.duty.from))fail('PAIR_INTEGRITY');
}
export function boostSupportReturn(r:SupportRecord,source:State,item:unknown,now:number){
 verifySupportReturn(r,source);
 const t=r.duty,timing=supportReturnTiming(t),q=spendBoost(source,timing.start,timing.baseEnd,t.returnBoosts,'RETURN',item,now);
 t.returnBoosts=q.steps;t.returnAtMs=q.endsAtMs;source.supportDuty=structuredClone(t);return q;
}
export function beginSupportReturn(r:SupportRecord,source:State,host:State,at:number,outcome:SupportOutcome,now:number,match?:MatchResult,engagement?:Engagement){
 verifySupportPair(r,source,host);const t=r.duty;
 if(at<t.departAtMs||at>now||t.outboundBoosts?.some(b=>b.atMs>at))fail('PAIR_INTEGRITY');
 const combat=['VICTORY','DEFEAT'].includes(outcome);
 if(combat&&t.arriveAtMs>at||outcome==='LATE'&&t.arriveAtMs<=at)fail('PAIR_INTEGRITY');
 if(t.kind==='STANDING'){
  if(outcome==='EXPIRED'?at!==t.stationUntilMs:at>=t.stationUntilMs!)fail('PAIR_INTEGRITY');
  if(combat){const b=threatened(host);if(!engagement||b?.id!==engagement.battleId||b.kind!==engagement.kind||b.endsAtMs!==at)fail('PAIR_INTEGRITY');t.engagement=engagement;}
  else if(engagement||outcome==='LATE'||outcome==='CANCELLED')fail('PAIR_INTEGRITY');
 }else if(engagement||outcome==='EXPIRED')fail('PAIR_INTEGRITY');
 const rate=outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0;
 t.wounded=Object.fromEntries(Object.entries(t.units).map(([k,n])=>[k,Math.floor(n*rate/100)]).filter(([,n])=>Number(n)>0));
 t.returnStartedAtMs=at;t.outcome=outcome;t.returnAtMs=supportReturnTiming(t).baseEnd;
 source.supportDuty=structuredClone(t);
 source.supportReports=[...(source.supportReports??[]),{troopReceipt:troopReceipt(t.units,t.wounded),...(t.engagement?{engagement:t.engagement}:{}),...(match?{match}:{}),...(t.breakdown?{breakdown:t.breakdown}:{}),id:t.id,realm:t.realm,tag:t.tag,to:t.to,battleId:t.battleId,kind:t.kind,outcome,atMs:at,count:supportCount(t.units),wounded:supportCount(t.wounded),score:t.score}].slice(-SUPPORT_RULES.historyLimit);
 const rest=supportLinks(host).filter(x=>x.id!==t.id);if(rest.length)host.incomingSupports=rest;else delete host.incomingSupports;
 returnSupport(source,now);
}
export function returnSupport(s:State,now:number){
 const t=s.supportDuty;if(!t||t.returnAtMs===null||now<t.returnAtMs)return false;
 for(const [k,n] of Object.entries(t.units)){const w=t.wounded[k]??0;s.troops[k].available+=n-w;s.troops[k].wounded+=w;}delete s.supportDuty;return true;
}
const outcomes=['VICTORY','DEFEAT','LATE','RECALLED','DISMISSED','CANCELLED','EXPIRED'];
const kinds=['CITY','RALLY','STANDING'];
const validEngagement=(e:unknown):e is Engagement=>exact(e,['kind','battleId'])&&['CITY','RALLY'].includes((e as Engagement).kind)&&validId((e as Engagement).battleId);
function validStation(kind:SupportKind,battleId:string,id:string,until:unknown,depart:number,arrive:number){return kind==='STANDING'?id===battleId&&int(until,depart+SUPPORT_RULES.stationMs,depart+SUPPORT_RULES.maxStationMs)&&(until-depart)%SUPPORT_RULES.stationMs===0&&until>arrive:until===undefined;}
function validClosure(kind:SupportKind,outcome:SupportOutcome|null,engagement:unknown){return kind==='STANDING'?['VICTORY','DEFEAT'].includes(outcome??'')?validEngagement(engagement):engagement===undefined&&outcome!=='LATE'&&outcome!=='CANCELLED':engagement===undefined&&outcome!=='EXPIRED';}
const validUnits=(u:unknown,limit=10000)=>map(u)&&Object.entries(u).every(([k,n])=>/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)&&int(n,1,limit));
function checkDuty(raw:unknown):SupportDuty{
 const t=raw as SupportDuty;
 if(!exact(t,['id','realm','tag','from','to','battleId','kind','slot','hero','units','score','speed','departAtMs','arriveAtMs','returnStartedAtMs','returnAtMs','wounded','outcome',...(t?.stationUntilMs!==undefined?['stationUntilMs']:[]),...(t?.engagement!==undefined?['engagement']:[]),...(t?.breakdown!==undefined?['breakdown']:[]),...(t?.profile!==undefined?['profile']:[]),...(t?.outboundBoosts!==undefined?['outboundBoosts']:[]),...(t?.returnBoosts!==undefined?['returnBoosts']:[])])||!validId(t.id)||!validId(t.battleId)||!validKingdom(t.realm)||!validTag(t.tag)||!point(t.from)||!point(t.to)||same(t.from,t.to)||distance(t.from,t.to)>SUPPORT_RULES.range||!kinds.includes(t.kind)||!int(t.slot,1,3)||!int(t.hero,1,10)||!validUnits(t.units)||!validUnits(t.wounded)||supportCount(t.units)<MARCH_RULES.minUnits||supportCount(t.units)>10000||!int(t.score,1)||![8,10,14].includes(t.speed)||!int(t.departAtMs)||outbound(t).end!==t.arriveAtMs||!validStation(t.kind,t.battleId,t.id,t.stationUntilMs,t.departAtMs,t.arriveAtMs)||!validClosure(t.kind,t.outcome,t.engagement))return fail('STATE_INTEGRITY');
 if(t.breakdown!==undefined)checkScoreBreakdown(t.breakdown,t.score,'SUPPORT');if(t.profile!==undefined)checkProfile(t.profile,t.score,supportCount(t.units),t.units,t.breakdown?.doctrine,t.breakdown?Math.floor(t.breakdown.base*t.breakdown.scalePercent/100):t.score);
 if(t.returnAtMs===null){if(t.returnStartedAtMs!==null||t.outcome!==null||Object.keys(t.wounded).length||t.returnBoosts!==undefined)return fail('STATE_INTEGRITY');}
 else{
  if(t.outcome===null||!outcomes.includes(t.outcome)||!int(t.returnStartedAtMs,t.departAtMs)||t.outboundBoosts?.some(b=>b.atMs>t.returnStartedAtMs!)||['VICTORY','DEFEAT'].includes(t.outcome)&&t.returnStartedAtMs!<t.arriveAtMs||t.outcome==='LATE'&&t.returnStartedAtMs!>=t.arriveAtMs||t.kind==='STANDING'&&(t.outcome==='EXPIRED'?t.returnStartedAtMs!==t.stationUntilMs:t.returnStartedAtMs!>=t.stationUntilMs!))return fail('STATE_INTEGRITY');
  const timing=supportReturnTiming(t),rate=t.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:t.outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0;
  if(t.returnAtMs!==travelTimeline(timing.start,timing.baseEnd,t.returnBoosts,'RETURN').end||Object.entries(t.units).some(([k,n])=>(t.wounded[k]??0)!==Math.floor(n*rate/100))||Object.keys(t.wounded).some(k=>!t.units[k]))return fail('STATE_INTEGRITY');
 }
 return t;
}
const uid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128&&!v.includes('/');
export function checkSupportRecord(raw:unknown,id:string,realm:string):SupportRecord{
 const r=raw as SupportRecord;
 if(!exact(r,['senderUid','hostUid','senderIdentity','hostIdentity','senderEpoch','hostEpoch','duty'])||!uid(r.senderUid)||!uid(r.hostUid)||r.senderUid===r.hostUid||!validId(r.senderIdentity)||!validId(r.hostIdentity)||r.senderIdentity===r.hostIdentity||!/^\d+:\d+$/.test(r.senderEpoch)||!/^\d+:\d+$/.test(r.hostEpoch))return fail('RECORD_INTEGRITY');
 const t=checkDuty(r.duty);if(t.id!==id||t.realm!==realm)return fail('RECORD_INTEGRITY');return r;
}
export function checkSupportIndex(raw:unknown):SupportIndex{
 if(raw===undefined)return {};
 if(!map(raw)||Object.keys(raw).length>100)return fail('INDEX_INTEGRITY');
 const senders=new Set<string>(),hosts=new Map<string,number>();
 for(const [id,value] of Object.entries(raw)){
  const entry=value as {sender:string;host:string};if(!validId(id)||!exact(entry,['sender','host'])||!validId(entry.sender)||!validId(entry.host)||entry.sender===entry.host||senders.has(entry.sender))return fail('INDEX_INTEGRITY');
  senders.add(entry.sender);hosts.set(entry.host,(hosts.get(entry.host)??0)+1);
 }
 if([...hosts].some(([h,n])=>senders.has(h)||n>SUPPORT_RULES.maxCorps))return fail('INDEX_INTEGRITY');
 return raw as SupportIndex;
}
export function checkSupportState(s:State){
 const links=supportLinks(s),threat=threatened(s),seen=new Set<string>(),ids=new Set<string>();
 if(s.incomingSupports!==undefined&&(!Array.isArray(links)||!links.length||links.length>SUPPORT_RULES.maxCorps||s.supportDuty))fail('STATE_INTEGRITY');
 for(const l of links){
  if(!exact(l,['id','battleId','kind','identity','from','count','score','arriveAtMs',...(l?.stationUntilMs!==undefined?['stationUntilMs']:[])])||!validId(l.id)||seen.has(l.id)||(l.kind==='STANDING'?(l.battleId!==l.id||!int(l.stationUntilMs,l.arriveAtMs+1)):l.stationUntilMs!==undefined||l.battleId!==threat?.id||l.kind!==threat?.kind)||!validId(l.identity)||ids.has(l.identity)||!point(l.from)||!s.home||same(l.from,s.home)||!int(l.count,MARCH_RULES.minUnits,10000)||!int(l.score,1)||!int(l.arriveAtMs))fail('STATE_INTEGRITY');
  seen.add(l.id);ids.add(l.identity);
 }
 if(links.reduce((n,l)=>n+l.count,0)>formationCapacity(s))fail('STATE_INTEGRITY');
 const reports=s.supportReports??[];if(s.supportReports===null||!Array.isArray(reports)||reports.length>SUPPORT_RULES.historyLimit)fail('STATE_INTEGRITY');
 let last=0;const history=new Set<string>();
 for(const r of reports){
  if(!exact(r,['id','realm','tag','to','battleId','kind','outcome','atMs','count','wounded','score',...(r?.engagement!==undefined?['engagement']:[]),...(r?.troopReceipt!==undefined?['troopReceipt']:[]),...(r?.breakdown!==undefined?['breakdown']:[]),...(r?.match!==undefined?['match']:[])])||!validId(r.id)||history.has(r.id)||!validKingdom(r.realm)||!validTag(r.tag)||!point(r.to)||!validId(r.battleId)||!kinds.includes(r.kind)||!outcomes.includes(r.outcome)||!int(r.atMs,last)||!int(r.count,MARCH_RULES.minUnits,10000)||!int(r.wounded,0,r.count)||!['VICTORY','DEFEAT'].includes(r.outcome)&&r.wounded!==0||!int(r.score,1)||r.kind==='STANDING'&&r.battleId!==r.id||!validClosure(r.kind,r.outcome,r.engagement))fail('STATE_INTEGRITY');
  checkTroopReceipt(r.troopReceipt,r.count,r.wounded,r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:r.outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0);if(r.breakdown!==undefined)checkScoreBreakdown(r.breakdown,r.score,'SUPPORT');if(r.match!==undefined){if(!['VICTORY','DEFEAT'].includes(r.outcome))fail('STATE_INTEGRITY');checkMatch(r.match,r.match.attackRaw,r.match.defenseRaw,r.outcome==='DEFEAT');if(!r.match.defenders.some(d=>d.score===r.score))fail('STATE_INTEGRITY');}history.add(r.id);last=r.atMs;
 }
 const t=s.supportDuty;if(t===undefined)return;
 checkDuty(t);
 if(!s.home||s.home.realm!==t.realm||!same(s.home,t.from)||!s.heroes[String(t.hero)]?.unlocked||supportCount(t.units)>formationCapacity(s)||Object.keys(t.units).some(k=>!s.troops[k])||corpsTerms(s,0,0,t.units,0).speed!==t.speed||marchSlotBusy({...s,supportDuty:undefined},t.slot,t.hero)||cityDuties(s).some(x=>x.role==='ATTACKER')||s.rallyDuty?.role==='MEMBER')fail('STATE_INTEGRITY');
 if(t.returnAtMs===null?history.has(t.id):!reports.some(r=>r.id===t.id&&r.atMs===t.returnStartedAtMs&&r.outcome===t.outcome&&r.battleId===t.battleId&&r.realm===t.realm&&r.tag===t.tag&&r.kind===t.kind&&canonical(r.engagement??null)===canonical(t.engagement??null)&&same(r.to,t.to)&&r.count===supportCount(t.units)&&r.wounded===supportCount(t.wounded)&&r.score===t.score&&(!r.match||includesSide(r.match.defenders,t.score,t.profile))&&sameScoreBreakdown(t.breakdown,r.breakdown)))fail('STATE_INTEGRITY');
 if(t.returnAtMs!==null){const r=reports.find(r=>r.id===t.id)!;checkTroopReceipt(r.troopReceipt,r.count,r.wounded,r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:r.outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0,t.units,t.wounded);}
}
export function supportView(s:State,now:number){
 const t=s.supportDuty,threat=threatened(s);
 if(!t)return {active:null,incoming:supportLinks(s),threat,reports:s.supportReports??[]};
 const out=outbound(t),timing=t.returnAtMs!==null?supportReturnTiming(t):null;
 const back=timing?travelTimeline(timing.start,timing.baseEnd,t.returnBoosts,'RETURN'):null;
 const progress=timing&&back?Math.floor(timing.fraction*(1000000-back.at(now))/1000000):out.at(now);
 const speedups=timing?boostOptions(s,timing.start,timing.baseEnd,t.returnBoosts,'RETURN',now):boostOptions(s,t.departAtMs,t.departAtMs+marchDuration(t.from,t.to,t.speed),t.outboundBoosts,'OUTBOUND',now);
 return {active:{...t,extension:t.kind==='STANDING'&&t.returnAtMs===null?{cost:{wheat:2*supportCount(t.units),iron:Math.ceil(supportCount(t.units)/4),gold:30},until:t.stationUntilMs!+SUPPORT_RULES.stationMs,eligible:now>=t.arriveAtMs&&now<t.stationUntilMs!&&t.stationUntilMs!+SUPPORT_RULES.stationMs<=t.departAtMs+SUPPORT_RULES.maxStationMs}:null,phase:timing?'RETURNING':now>=t.arriveAtMs?'STATIONED':'MARCHING',movement:{atMs:now,progressPpm:progress},speedups},incoming:supportLinks(s),threat,reports:s.supportReports??[]};
}
