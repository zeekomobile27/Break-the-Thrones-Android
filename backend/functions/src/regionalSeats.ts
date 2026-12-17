// Regional stewardship: realm-local weekly civic competition using actual resources.
// No random outcome, no client-supplied score, no modification of other guilds' property.
import type {State,Resources} from './engine';
import {validTag,validId,type Member} from './alliance';
import {checkAllianceLand,parseTile,type AllianceLand} from './worldLand';
import {provinceAt,validProvince} from './provinces';
import {seasonWeek,SEASON_WEEK_MS} from './season';
import {validKingdom,type KingdomId} from './kingdoms';
export const SEAT_RULES={castle:8,minLand:3,dailyLimit:3,weeklyLimit:12,minMembers:2,minUnits:6,awardUnits:3,maxParticipants:500,honorCap:24,honorRealmPoints:25,cost:{wheat:1600,iron:900,gold:120},award:{wheat:3000,iron:1800,gold:200},weekMs:SEASON_WEEK_MS} as const;
export const SEAT_ACTIONS=['SUPPORT_REGIONAL_SEAT','CLAIM_REGIONAL_SEAT'] as const;
export const seatAction=(x:unknown)=>SEAT_ACTIONS.includes(x as typeof SEAT_ACTIONS[number]);
const fail=(x:string):never=>{throw Error('SEAT_'+x);};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const map=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,k:string[])=>map(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
export const seatWeek=seasonWeek;
export const seatStart=(week:number)=>week*SEASON_WEEK_MS-259200000;
const epoch=(m:Member)=>m.joinedAtMs+':'+(m.joinedRevision??0);
const validEpoch=(x:unknown):x is string=>typeof x==='string'&&/^\d{1,16}:\d{1,16}$/.test(x);
type Entry={tag:string;epoch:string;days:number[];units:number;firstAtMs:number;lastAtMs:number};
export type SeatRound={week:number;region:number;revision:number;entries:Record<string,Entry>};
export type SeatTicket={realm:KingdomId;week:number;region:number;tag:string;epoch:string;units:number;claimed:boolean};
export type SeatMembership={tag:string;member:Member;land:AllianceLand}|null;
export const emptySeat=(region:number,week:number):SeatRound=>({region,week,revision:0,entries:{}});
export function checkSeat(raw:unknown,region:number,week:number):SeatRound{
 if(!validProvince(region)||!int(week,1))return fail('INTEGRITY');
 if(raw===undefined)return emptySeat(region,week);
 const r=raw as SeatRound;
 if(!exact(r,['week','region','revision','entries'])||r.week!==week||r.region!==region||!int(r.revision,0,SEAT_RULES.maxParticipants*SEAT_RULES.weeklyLimit)||!map(r.entries)||Object.keys(r.entries).length>SEAT_RULES.maxParticipants)return fail('INTEGRITY');
 let sum=0;for(const [id,e] of Object.entries(r.entries)){
  if(!validId(id)||!exact(e,['tag','epoch','days','units','firstAtMs','lastAtMs'])||!validTag(e.tag)||!validEpoch(e.epoch)||!Array.isArray(e.days)||e.days.length!==7||e.days.some(d=>!int(d,0,SEAT_RULES.dailyLimit))||!int(e.units,1,SEAT_RULES.weeklyLimit)||e.days.reduce((a,b)=>a+b,0)!==e.units||!int(e.firstAtMs,seatStart(week),seatStart(week+1)-1)||!int(e.lastAtMs,e.firstAtMs,seatStart(week+1)-1)||!e.days[Math.floor((e.firstAtMs-seatStart(week))/86400000)]||!e.days[Math.floor((e.lastAtMs-seatStart(week))/86400000)]||e.days.some((d,i)=>d>0&&(i<Math.floor((e.firstAtMs-seatStart(week))/86400000)||i>Math.floor((e.lastAtMs-seatStart(week))/86400000))))return fail('INTEGRITY');
  sum+=e.units;
 }
 if(sum!==r.revision)return fail('INTEGRITY');return r;
}
export function checkSeatTicket(raw:unknown,week:number):SeatTicket|null{
 if(raw===undefined)return null;const t=raw as SeatTicket;
 if(!exact(t,['realm','week','region','tag','epoch','units','claimed'])||!validKingdom(t.realm)||t.week!==week||!validProvince(t.region)||!validTag(t.tag)||!validEpoch(t.epoch)||!int(t.units,1,SEAT_RULES.weeklyLimit)||typeof t.claimed!=='boolean'||t.claimed&&t.units<SEAT_RULES.awardUnits)return fail('INTEGRITY');
 return t;
}
export function seatTicketMatches(t:SeatTicket|null,r:SeatRound,id:string,realm:KingdomId){
 const e=r.entries[id];
 if(!t){if(e)return fail('INTEGRITY');return;}
 // A ticket for another region/kingdom is expected to have no entry in this board.
 if(t.realm!==realm||t.region!==r.region){if(e)return fail('INTEGRITY');return;}
 if(!e||t.tag!==e.tag||t.epoch!==e.epoch||t.units!==e.units)return fail('INTEGRITY');
}
export function seatRanking(r:SeatRound){
 const teams=new Map<string,{tag:string;units:number;members:number;firstAtMs:number}>();
 for(const e of Object.values(r.entries)){const t=teams.get(e.tag)??{tag:e.tag,units:0,members:0,firstAtMs:e.firstAtMs};t.units+=e.units;t.members++;t.firstAtMs=Math.min(t.firstAtMs,e.firstAtMs);teams.set(e.tag,t);}
 return [...teams.values()].map(t=>({...t,qualified:t.units>=SEAT_RULES.minUnits&&t.members>=SEAT_RULES.minMembers})).sort((a,b)=>Number(b.qualified)-Number(a.qualified)||b.units-a.units||b.members-a.members||a.firstAtMs-b.firstAtMs||a.tag.localeCompare(b.tag));
}
export function steward(r:SeatRound){return seatRanking(r).find(t=>t.qualified)??null;}
export function seatLandEligible(a:AllianceLand,region:number){
 const p=a.flag?parseTile(a.flag):null;
 return !!p&&provinceAt(p.x,p.y)===region&&a.plots.filter(k=>{const q=parseTile(k);return provinceAt(q.x,q.y)===region;}).length>=SEAT_RULES.minLand;
}
export function seatAccess(s:State,m:SeatMembership,region:number){
 const blockers:string[]=[];if(!s.home)blockers.push('JOIN_WORLD_REQUIRED');if(s.buildings.CASTLE<SEAT_RULES.castle)blockers.push('SEAT_CASTLE_REQUIRED');
 if(!m)blockers.push('SEAT_ALLIANCE_REQUIRED');
 else{const a=checkAllianceLand(m.land,m.tag);if(!seatLandEligible(a,region))blockers.push('SEAT_LAND_REQUIRED');}
 return blockers;
}
export function supportQuote(s:State,m:SeatMembership,r:SeatRound,t:SeatTicket|null,id:string,realm:KingdomId,now:number){
 seatTicketMatches(t,r,id,realm);
 const b=seatAccess(s,m,r.region),entry=r.entries[id],day=Math.floor((now-seatStart(r.week))/86400000);
 if(seatWeek(now)!==r.week)b.push('SEAT_WEEK_CHANGED');
 if(t?.claimed&&t.region===r.region&&t.realm===realm)return fail('INTEGRITY');
 if(t&&(t.region!==r.region||t.realm!==realm||t.tag!==m?.tag||t.epoch!==(m?epoch(m.member):null)))b.push('SEAT_PARTICIPATION_PINNED');
 if(entry&&entry.units>=SEAT_RULES.weeklyLimit)b.push('SEAT_WEEKLY_LIMIT');
 if(entry&&entry.days[day]>=SEAT_RULES.dailyLimit)b.push('SEAT_DAILY_LIMIT');
 if(!entry&&Object.keys(r.entries).length>=SEAT_RULES.maxParticipants)b.push('SEAT_CAPACITY');
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]<SEAT_RULES.cost[k]))b.push('INSUFFICIENT_RESOURCES');
 return {eligible:!b.length,blockers:b,cost:SEAT_RULES.cost,units:entry?.units??0,today:entry?.days[day]??0};
}
export function supportSeat(s:State,m:SeatMembership,r:SeatRound,t:SeatTicket|null,id:string,realm:KingdomId,now:number){
 const q=supportQuote(s,m,r,t,id,realm,now);if(!q.eligible||!m)throw Error(q.blockers[0]??'SEAT_ALLIANCE_REQUIRED');
 const next=structuredClone(r),prior=next.entries[id],day=Math.floor((now-seatStart(r.week))/86400000);
 const e=prior??{tag:m.tag,epoch:epoch(m.member),days:Array(7).fill(0),units:0,firstAtMs:now,lastAtMs:now};
 if(now<e.lastAtMs)return fail('INTEGRITY');e.days[day]++;e.units++;e.lastAtMs=now;next.entries[id]=e;next.revision++;
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.cost[k];
 const ticket:SeatTicket={realm,region:r.region,week:r.week,tag:e.tag,epoch:e.epoch,units:e.units,claimed:false};
 checkSeat(next,r.region,r.week);seatTicketMatches(ticket,next,id,realm);return {round:next,ticket};
}
export function claimQuote(s:State,m:SeatMembership,r:SeatRound,t:SeatTicket|null,id:string,realm:KingdomId,now:number){
 seatTicketMatches(t,r,id,realm);
 const b:string[]=[],w=steward(r);
 if(seatWeek(now)<=r.week)b.push('SEAT_AWARD_WINDOW');
 if(!t||t.realm!==realm||t.region!==r.region||!w||t.tag!==w.tag||t.units<SEAT_RULES.awardUnits)b.push('SEAT_AWARD_NOT_EARNED');
 else if(t.claimed)b.push('SEAT_AWARD_CLAIMED');
 if(!m||!t||m.tag!==t.tag||epoch(m.member)!==t.epoch)b.push('SEAT_MEMBERSHIP_CHANGED');
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]+SEAT_RULES.award[k]>1_000_000_000_000))b.push('BALANCE_LIMIT');
 return {eligible:!b.length,blockers:b,reward:SEAT_RULES.award};
}
export function claimSeat(s:State,m:SeatMembership,r:SeatRound,t:SeatTicket|null,id:string,realm:KingdomId,now:number){
 const q=claimQuote(s,m,r,t,id,realm,now);if(!q.eligible||!t)throw Error(q.blockers[0]??'SEAT_AWARD_NOT_EARNED');return {ticket:{...t,claimed:true},reward:{...q.reward} as Resources};
}
export function seatView(s:State,m:SeatMembership,current:SeatRound,previous:SeatRound,awardRound:SeatRound,t:SeatTicket|null,old:SeatTicket|null,id:string,realm:KingdomId,now:number){
 const ranking=seatRanking(current),rows=ranking.slice(0,20),mine=ranking.find(x=>x.tag===m?.tag)??null;
 return {region:current.region,week:current.week,revision:current.revision,endsAtMs:seatStart(current.week+1),ranking:rows,mine,teamCount:ranking.length,steward:steward(previous),termUntilMs:seatStart(current.week+1),support:supportQuote(s,m,current,t,id,realm,now),award:{week:awardRound.week,revision:awardRound.revision,winner:steward(awardRound),...claimQuote(s,m,awardRound,old,id,realm,now)},pinnedRegion:t?.region??null,awardRegion:old?.region??null,claimed:old?.region===awardRound.region&&old.claimed===true};
}
