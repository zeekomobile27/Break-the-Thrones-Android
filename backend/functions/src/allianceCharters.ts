// Weekly cooperative charters. Versioned fixed virtual rewards, no purchases or rankings.
import type {Activities,Counter} from './activities';
import type {Gift} from './civic';
import type {State} from './engine';
type Progress=Partial<Record<Counter,number>>;
type Stage={requires:Progress;reward:Gift};
const gift=(wheat:number,iron:number,gold:number,items:Gift['items']):Gift=>({resources:{wheat,iron,gold},items});
const phase=(requires:Progress,reward:Gift):Stage=>({requires,reward});
export const ALLIANCE_CHARTERS=[
 {id:'BUILDERS_OATH_V1',castle:1,realm:1,projectLevel:1,prestigeRequired:0,stages:[phase({build:1,collect:500},gift(900,700,200,{SPEED_BUILD_15M:1})),phase({build:3,collect:2500},gift(2400,1900,600,{SPEED_BUILD_15M:2})),phase({build:6,collect:8000},gift(5100,4300,1300,{FORGE_MATERIAL:2}))]},
 {id:'GRAIN_PACT_V1',castle:1,realm:1,projectLevel:1,prestigeRequired:0,stages:[phase({collect:1000,build:1},gift(700,900,250,{SPEED_5M:2})),phase({collect:5000,build:3},gift(2200,2600,650,{SPEED_30M:1})),phase({collect:16000,build:5},gift(4800,5200,1500,{REFINE_MATERIAL:2}))]},
 {id:'CARAVAN_LEAGUE_V1',castle:2,realm:5,projectLevel:2,prestigeRequired:1,stages:[phase({explore:1,collect:1500},gift(1100,900,350,{FORGE_MATERIAL:1})),phase({explore:4,collect:7000},gift(2900,2400,1000,{SPEED_30M:2})),phase({explore:9,collect:20000},gift(6000,5200,2300,{REFINE_MATERIAL:3}))]},
 {id:'ARCHIVISTS_PACT_V1',castle:3,realm:10,projectLevel:3,prestigeRequired:3,stages:[phase({research:1,hero:1},gift(1000,1100,400,{HERO_XP_BOOK:2})),phase({research:4,hero:3},gift(2900,3100,1000,{SPEED_RESEARCH_15M:2})),phase({research:8,hero:6},gift(6000,6300,2200,{REFINE_MATERIAL:3}))]},
 {id:'GUARDIANS_OATH_V1',castle:4,realm:15,projectLevel:4,prestigeRequired:5,stages:[phase({train:100,promote:20},gift(1400,900,350,{SPEED_TRAIN_15M:1})),phase({train:350,promote:100},gift(3600,2600,950,{SPEED_PROMOTE_15M:2})),phase({train:900,promote:300},gift(7800,5700,2100,{DEVELOPMENT_MEDAL:1}))]},
] as const;
export const charterTemplate=(x:unknown)=>ALLIANCE_CHARTERS.find(t=>t.id===x);
export const CHARTER_WEEK_MS=604800000, CHARTER_ROUND_LIMIT=100, CHARTER_PAGE_SIZE=8;
const SHIFT=259200000;
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,fields:string[]):x is Record<string,unknown>=>plain(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const tagValid=(x:unknown):x is string=>typeof x==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(x);
const fail=(reason:string):never=>{throw Error('CHARTER_'+reason);};
export const charterWeek=(now:number)=>Math.floor((now+SHIFT)/CHARTER_WEEK_MS);
export const charterStart=(week:number)=>week*CHARTER_WEEK_MS-SHIFT;
const weekValid=(week:unknown):week is number=>int(week,1,Math.floor((Number.MAX_SAFE_INTEGER-CHARTER_WEEK_MS)/CHARTER_WEEK_MS));
export const charterKey=(week:number)=>String(week).padStart(10,'0');
export function validCharterCursor(x:unknown):x is string{return typeof x==='string'&&/^\d{10}$/.test(x)&&weekValid(Number(x));}
export const charterTargets=(size:number):[number,number,number]=>size>=20?[5,10,15]:size>=8?[3,5,8]:[2,3,5];
export type CharterRound={tag:string;week:number;route:string;openedAtMs:number;openedWith:number;participants:number;tiers:[number,number,number];revision:number};
export type CharterTicket={tag:string;week:number;route:string;epoch:string;joinedAtMs:number;reported:number;claimed:number};
export type CharterActive={tag:string;week:number;route:string;epoch:string;joinedAtMs:number;progress:Progress;achieved:number};
const epochValid=(x:unknown):x is string=>typeof x==='string'&&/^\d{1,16}:\d{1,16}$/.test(x)&&x.split(':').every(n=>int(Number(n)));
export const membershipEpoch=(m:{joinedAtMs:number;joinedRevision?:number})=>m.joinedAtMs+':'+(m.joinedRevision??0);
export function checkRound(raw:unknown,tag:string,week:number):CharterRound{
 if(!exact(raw,['tag','week','route','openedAtMs','openedWith','participants','tiers','revision'])||!tagValid(tag)||raw.tag!==tag||!weekValid(week)||raw.week!==week||!charterTemplate(raw.route)||!int(raw.openedAtMs,charterStart(week),charterStart(week+1)-1)||!int(raw.openedWith,1,50)||!int(raw.participants,0,CHARTER_ROUND_LIMIT)||!Array.isArray(raw.tiers)||raw.tiers.length!==3||!int(raw.revision,1+raw.participants,1+raw.participants*4))return fail('ROUND_INTEGRITY');
 let upper=raw.participants;for(const n of raw.tiers){if(!int(n,0,upper))return fail('ROUND_INTEGRITY');upper=n;}
 if(raw.revision<1+raw.participants+raw.tiers[0]||raw.revision>1+raw.participants+raw.tiers.reduce((a,b)=>a+b,0))return fail('ROUND_INTEGRITY');
 return raw as CharterRound;
}
export function checkTicket(raw:unknown,r:CharterRound):CharterTicket{
 if(!exact(raw,['tag','week','route','epoch','joinedAtMs','reported','claimed'])||raw.tag!==r.tag||raw.week!==r.week||raw.route!==r.route||!epochValid(raw.epoch)||!int(raw.joinedAtMs,r.openedAtMs,charterStart(r.week+1)-1)||Number(raw.epoch.split(':')[0])>raw.joinedAtMs||!int(raw.reported,0,3)||!int(raw.claimed,0,raw.reported)||r.participants<1||r.tiers.slice(0,raw.reported).some(n=>n<1)||r.tiers.slice(0,raw.claimed).some((n,i)=>n<charterTargets(r.openedWith)[i]))return fail('TICKET_INTEGRITY');
 return raw as CharterTicket;
}
const reached=(route:string,p:Progress)=>charterTemplate(route)!.stages.filter(st=>Object.entries(st.requires).every(([k,n])=>(p[k as Counter]??0)>=n)).length;
export function checkCharterActive(a:Activities|undefined):CharterActive|undefined{
 const x=a?.allianceCharter;if(x===undefined)return;
 if(!exact(x,['tag','week','route','epoch','joinedAtMs','progress','achieved'])||!tagValid(x.tag)||!weekValid(x.week)||!charterTemplate(x.route)||!epochValid(x.epoch)||!int(x.joinedAtMs,charterStart(x.week),charterStart(x.week+1)-1)||Number(x.epoch.split(':')[0])>x.joinedAtMs||!plain(x.progress)||!int(x.achieved,0,3))return fail('ACTIVE_INTEGRITY');
 const cap=charterTemplate(x.route)!.stages[2].requires;
 for(const [k,n] of Object.entries(x.progress))if(!Object.hasOwn(cap,k)||!int(n,1,(cap as Progress)[k as Counter]!)||n>(a?.counts[k as Counter]??0))return fail('ACTIVE_INTEGRITY');
 if(reached(x.route,x.progress as Progress)!==x.achieved)return fail('ACTIVE_INTEGRITY');
 return x as CharterActive;
}
export function recordCharter(a:Activities,k:Counter,n:number,at:number){
 const e=a.allianceCharter;if(!e||at<e.joinedAtMs||at>=charterStart(e.week+1)||!int(n,1))return;
 const cap=(charterTemplate(e.route)!.stages[2].requires as Progress)[k];if(cap===undefined)return;
 e.progress[k]=Math.min(cap,(e.progress[k]??0)+Math.min(cap,n));e.achieved=reached(e.route,e.progress);
}
type Member={joinedAtMs:number;joinedRevision?:number;role:string};
export function openCharter(tag:string,week:number,route:string,now:number,size:number,member:Member,castle:number,realm:number,projectLevel:number,prestige:number):CharterRound{
 const t=charterTemplate(route);if(!t||!weekValid(week)||charterWeek(now)!==week)return fail('WINDOW_CHANGED');
 if(!['LEADER','OFFICER'].includes(member.role))return fail('FORBIDDEN');
 if(castle<t.castle||realm<t.realm||projectLevel<t.projectLevel||!int(prestige,t.prestigeRequired))return fail('LOCKED');
 return checkRound({tag,week,route,openedAtMs:now,openedWith:size,participants:0,tiers:[0,0,0],revision:1},tag,week);
}
export function enrollCharter(s:State,r:CharterRound,member:Member,now:number){
 checkRound(r,r.tag,r.week);const t=charterTemplate(r.route)!;
 if(charterWeek(now)!==r.week||now<r.openedAtMs)return fail('WINDOW_CHANGED');
 if(!s.home)return fail('WORLD_REQUIRED');if(s.buildings.CASTLE<t.castle)return fail('LOCKED');
 if(checkCharterActive(s.activities)?.week===r.week)return fail('ALREADY_ENROLLED');
 if(r.participants>=CHARTER_ROUND_LIMIT)return fail('ROUND_FULL');
 const active:CharterActive={tag:r.tag,week:r.week,route:r.route,epoch:membershipEpoch(member),joinedAtMs:now,progress:{},achieved:0};
 const next=checkRound({...r,participants:r.participants+1,revision:r.revision+1},r.tag,r.week);
 const ticket:CharterTicket={tag:r.tag,week:r.week,route:r.route,epoch:active.epoch,joinedAtMs:now,reported:0,claimed:0};
 return {active,ticket:checkTicket(ticket,next),round:next};
}
export function reportCharter(r:CharterRound,ticket:CharterTicket,active:CharterActive,member:Member){
 checkRound(r,r.tag,r.week);checkTicket(ticket,r);
 if(active.tag!==ticket.tag||active.week!==ticket.week||active.route!==ticket.route||active.epoch!==ticket.epoch||active.joinedAtMs!==ticket.joinedAtMs||membershipEpoch(member)!==ticket.epoch)return fail('MEMBERSHIP_CHANGED');
 if(!int(active.achieved,ticket.reported,3)||reached(active.route,active.progress)!==active.achieved)return fail('ACTIVE_INTEGRITY');
 if(active.achieved===ticket.reported)return {round:r,ticket,changed:false};
 const next=structuredClone(r);for(let i=ticket.reported;i<active.achieved;i++)next.tiers[i]++;
 next.revision++;checkRound(next,next.tag,next.week);
 return {round:next,ticket:checkTicket({...ticket,reported:active.achieved},next),changed:true};
}
export function claimCharter(r:CharterRound,ticket:CharterTicket,tier:number){
 checkRound(r,r.tag,r.week);checkTicket(ticket,r);
 if(!int(tier,1,3)||tier!==ticket.claimed+1||tier>ticket.reported||r.tiers[tier-1]<charterTargets(r.openedWith)[tier-1])return fail('REWARD_UNAVAILABLE');
 return {ticket:checkTicket({...ticket,claimed:tier},r),reward:charterTemplate(r.route)!.stages[tier-1].reward};
}
export function charterRoundView(r:CharterRound,ticket:CharterTicket|null){
 checkRound(r,r.tag,r.week);if(ticket)checkTicket(ticket,r);
 const targets=charterTargets(r.openedWith),t=charterTemplate(r.route)!;
 return {...r,endAtMs:charterStart(r.week+1),targets,stages:t.stages.map((s,i)=>({...s,tier:i+1,contributors:r.tiers[i],target:targets[i],complete:r.tiers[i]>=targets[i],reported:(ticket?.reported??0)>i,claimed:(ticket?.claimed??0)>i,canClaim:ticket!==null&&ticket.claimed===i&&ticket.reported>i&&r.tiers[i]>=targets[i]}))};
}
export type CharterCommand={type:'OPEN';tag:string;week:number;route:string;guildRevision:number}|{type:'ENROLL';tag:string;week:number;route:string}|{type:'REPORT';week:number}|{type:'CLAIM';week:number;tier:number};
export function parseCharterCommand(raw:unknown):CharterCommand{
 if(!plain(raw)||!weekValid(raw.week))return fail('INVALID_COMMAND');
 switch(raw.type){
 case 'OPEN':if(exact(raw,['type','tag','week','route','guildRevision'])&&tagValid(raw.tag)&&charterTemplate(raw.route)&&int(raw.guildRevision,1))return raw as CharterCommand;break;
 case 'ENROLL':if(exact(raw,['type','tag','week','route'])&&tagValid(raw.tag)&&charterTemplate(raw.route))return raw as CharterCommand;break;
 case 'REPORT':if(exact(raw,['type','week']))return raw as CharterCommand;break;
 case 'CLAIM':if(exact(raw,['type','week','tier'])&&int(raw.tier,1,3))return raw as CharterCommand;break;
 }return fail('INVALID_COMMAND');
}

// Permanent, compact recognition of claimed stages; no stat or power multiplier.
export type CharterHonors={routes:Record<string,{claims:number;finished:number}>};
export function charterHonors(a:Activities|undefined){
 const h=a?.charterHonors;
 if(h===undefined)return {claims:0,finished:0,breadth:0};
 if(!exact(h,['routes'])||!plain(h.routes)||Object.keys(h.routes).length>ALLIANCE_CHARTERS.length)return fail('HONORS_INTEGRITY');
 let claims=0,finished=0,breadth=0;const required:Progress={};
 for(const [route,row] of Object.entries(h.routes)){
  const t=charterTemplate(route);if(!t||!exact(row,['claims','finished'])||!int(row.claims,1)||!int(row.finished,0,Math.floor(Number(row.claims)/3)))return fail('HONORS_INTEGRITY');
  // Every completed charter consumed the final stage's real activity; every remaining claim consumed at least first-stage activity.
  const first=t.stages[0].requires as Progress,last=t.stages[2].requires as Progress;
  const partial=Math.ceil((row.claims-3*row.finished)/2);
  for(const [k,v] of Object.entries(last)){const key=k as Counter;required[key]=(required[key]??0)+row.finished*v+partial*(first[key]??0);}

  claims+=row.claims;finished+=row.finished;if(row.finished>0)breadth++;
 }
 if(!int(claims)||!int(finished)||Object.entries(required).some(([k,v])=>!int(v)||v>(a?.counts[k as Counter]??0)))return fail('HONORS_INTEGRITY');
 return {claims,finished,breadth};
}
export function markCharterHonor(a:Activities,route:string,tier:number){
 if(!charterTemplate(route)||!int(tier,1,3))return fail('HONORS_INTEGRITY');charterHonors(a);
 const ledger=a.charterHonors??(a.charterHonors={routes:{}}),row=ledger.routes[route]??(ledger.routes[route]={claims:0,finished:0});
 row.claims++;if(tier===3)row.finished++;charterHonors(a);
}

// Permanent shared recognition: milestones are recognized only on the atomic crossing of a round threshold.
export type CharterPrestige={tag:string;revision:number;stages:number;finished:number;routes:Record<string,{stages:number;finished:number}>};
export const emptyPrestige=(tag:string):CharterPrestige=>({tag,revision:0,stages:0,finished:0,routes:{}});
export function checkPrestige(raw:unknown,tag:string):CharterPrestige{
 if(!exact(raw,['tag','revision','stages','finished','routes'])||!tagValid(tag)||raw.tag!==tag||!int(raw.stages)||!int(raw.finished,0,Math.floor(raw.stages/3))||!int(raw.revision,Math.ceil(raw.stages/3),raw.stages)||!plain(raw.routes)||Object.keys(raw.routes).length>ALLIANCE_CHARTERS.length)return fail('PRESTIGE_INTEGRITY');
 let stages=0,finished=0;
 for(const [route,v] of Object.entries(raw.routes)){
  if(!charterTemplate(route)||!exact(v,['stages','finished'])||!int(v.stages,1)||!int(v.finished,0,Math.floor(v.stages/3)))return fail('PRESTIGE_INTEGRITY');
  stages+=v.stages;finished+=v.finished;
 }
 if(stages!==raw.stages||finished!==raw.finished)return fail('PRESTIGE_INTEGRITY');
 return raw as CharterPrestige;
}
export function prestigeCrossing(old:CharterRound,next:CharterRound){
 checkRound(old,old.tag,old.week);checkRound(next,old.tag,old.week);
 if(old.route!==next.route||old.openedAtMs!==next.openedAtMs||old.openedWith!==next.openedWith||old.participants!==next.participants||next.revision<old.revision||next.tiers.some((n,i)=>n<old.tiers[i]||n>old.tiers[i]+1))return fail('PRESTIGE_INTEGRITY');
 const targets=charterTargets(old.openedWith),crossed=next.tiers.map((n,i)=>old.tiers[i]<targets[i]&&n>=targets[i]);
 return {stages:crossed.filter(Boolean).length,finished:crossed[2]?1:0};
}
export function awardPrestige(ledger:CharterPrestige,old:CharterRound,next:CharterRound){
 checkPrestige(ledger,old.tag);const delta=prestigeCrossing(old,next);
 if(delta.stages===0)return {ledger,changed:false};
 const p=structuredClone(ledger),route=p.routes[old.route]??(p.routes[old.route]={stages:0,finished:0});
 p.revision++;p.stages+=delta.stages;p.finished+=delta.finished;route.stages+=delta.stages;route.finished+=delta.finished;
 return {ledger:checkPrestige(p,p.tag),changed:true};
}
export function prestigeView(p:CharterPrestige){checkPrestige(p,p.tag);const level=Math.min(10,1+Math.floor(p.stages/3));return {...p,level,nextLevelStages:level===10?null:level*3,breadth:Object.values(p.routes).filter(r=>r.finished>0).length};}
