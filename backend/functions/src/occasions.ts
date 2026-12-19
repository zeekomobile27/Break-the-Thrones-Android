// Fixed, versioned royal occasions. Only completed, server-timestamped activities count.
import type {Activities,Counter} from './activities';
import type {State} from './engine';
import type {Gift} from './civic';
import {realmLevelForState} from './realm';
type Progress=Partial<Record<Counter,number>>;
type Stage={requires:Progress;reward:Gift};
type Template={id:string;castle:number;realm:number;stages:Stage[]};
const gift=(wheat:number,iron:number,gold:number,items:Gift['items']):Gift=>({resources:{wheat,iron,gold},items});
const stage=(requires:Progress,reward:Gift):Stage=>({requires,reward});
export const OCCASIONS:readonly Template[]=[
 {id:'BUILDERS_CONGRESS_V1',castle:1,realm:1,stages:[stage({build:1,collect:500},gift(700,500,200,{SPEED_BUILD_15M:1})),stage({build:3,collect:2500},gift(1500,1300,400,{SPEED_BUILD_15M:2})),stage({build:6,collect:7500},gift(3500,3000,900,{FORGE_MATERIAL:2}))]},
 {id:'HARVEST_FAIR_V1',castle:1,realm:1,stages:[stage({collect:1500,build:1},gift(600,700,200,{SPEED_5M:2})),stage({collect:6000,build:3},gift(1800,2100,550,{SPEED_30M:1})),stage({collect:18000,build:5},gift(4000,4500,1200,{REFINE_MATERIAL:2}))]},
 {id:'SCHOLARS_FORUM_V1',castle:2,realm:2,stages:[stage({research:1,collect:1000},gift(600,800,250,{SPEED_RESEARCH_15M:1})),stage({research:3,collect:5000},gift(1800,2300,600,{SPEED_RESEARCH_15M:2})),stage({research:6,collect:15000},gift(4200,5000,1400,{HERO_XP_BOOK:3}))]},
 {id:'CARAVAN_FAIR_V1',castle:2,realm:2,stages:[stage({explore:1,collect:1000},gift(700,700,350,{FORGE_MATERIAL:1})),stage({explore:3,collect:5000},gift(2000,2000,850,{SPEED_30M:1})),stage({explore:6,collect:15000},gift(4500,4500,2000,{REFINE_MATERIAL:2}))]},
 {id:'ROYAL_MUSTER_FAIR_V1',castle:3,realm:3,stages:[stage({train:50,promote:10},gift(1000,650,300,{SPEED_TRAIN_15M:1})),stage({train:200,promote:50},gift(2400,1800,700,{SPEED_PROMOTE_15M:2})),stage({train:600,promote:200},gift(5500,4500,1600,{DEVELOPMENT_MEDAL:1}))]},
 {id:'HERO_REVIEW_V1',castle:4,realm:4,stages:[stage({hero:1,research:1},gift(700,700,350,{HERO_XP_BOOK:2})),stage({hero:3,research:3},gift(2200,2200,900,{HERO_XP_BOOK:3})),stage({hero:6,research:6},gift(4800,4800,1800,{REFINE_MATERIAL:3}))]}
];
export const occasionTemplate=(id:unknown)=>OCCASIONS.find(t=>t.id===id);
const HOUR=3600000, CYCLE=72*HOUR, DURATION=48*HOUR, HISTORY=10;
export type Window={template:string;startAtMs:number;endAtMs:number};
export type Calendar={version:1;revision:number;windows:Window[]};
type Mode='PERSONAL'|'SHARED';
export type Enrollment=Window&{id:string;joinedAtMs:number;progress:Progress;achieved:number};
export type OccasionLedger={mode:Mode;active:Enrollment;history:Enrollment[];earned:Record<string,number>;claimed:Record<string,number>};
const fail=(reason:string):never=>{throw Error(reason);};
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
export const windowId=(w:Window)=>w.template+'-'+w.startAtMs+'-'+w.endAtMs;
export const validEventId=(id:unknown):id is string=>typeof id==='string'&&id.length<=100&&/^[A-Z_0-9]+-[0-9]+-[0-9]+$/.test(id);
const key=(t:string,i:number)=>t+':'+i;
const allKeys=new Set(OCCASIONS.flatMap(t=>t.stages.map((_,i)=>key(t.id,i+1))));
export function checkedWindow(x:unknown):Window{
 if(!exact(x,['template','startAtMs','endAtMs'])||!occasionTemplate(x.template)||!int(x.startAtMs)||!int(x.endAtMs)||x.endAtMs-x.startAtMs<24*HOUR||x.endAtMs-x.startAtMs>7*24*HOUR) return fail('OCCASION_CALENDAR_INTEGRITY');
 return x as Window;
}
export function checkCalendar(x:unknown):Calendar{
 if(!exact(x,['version','revision','windows'])||x.version!==1||!int(x.revision,1)||!Array.isArray(x.windows)||x.windows.length>24)return fail('OCCASION_CALENDAR_INTEGRITY');
 let end=-1;for(const raw of x.windows){const w=checkedWindow(raw);if(w.startAtMs<end)return fail('OCCASION_CALENDAR_INTEGRITY');end=w.endAtMs;}
 return x as Calendar;
}
/** Only future windows may be introduced. A currently open one retains its exact terms. */
export function nextCalendar(previous:Calendar|undefined,future:unknown,expectedRevision:number,now:number):Calendar{
 if(!int(now)||!int(expectedRevision)||expectedRevision!==(previous?.revision??0)||!Array.isArray(future))return fail('OCCASION_CALENDAR_CONFLICT');
 const current=(previous?checkCalendar(previous).windows:defaultCalendar(now)).find(w=>w.startAtMs<=now&&now<w.endAtMs);
 const futureWindows=future.map(checkedWindow);
 if(futureWindows.some(w=>w.startAtMs<=now))return fail('OCCASION_CALENDAR_FUTURE_ONLY');
 return checkCalendar({version:1,revision:expectedRevision+1,windows:[...(current?[current]:[]),...futureWindows]});
}
export function defaultCalendar(now:number):Window[]{
 if(!int(now,0,Number.MAX_SAFE_INTEGER-5*CYCLE))return fail('INVALID_TIME');
 const cycle=Math.floor(now/CYCLE);
 return Array.from({length:5},(_,i)=>cycle+i-1).filter(i=>i>=0).map(i=>({template:OCCASIONS[i%OCCASIONS.length].id,startAtMs:i*CYCLE,endAtMs:i*CYCLE+DURATION}));
}
/** Each newly founded realm starts at cycle zero, regardless of global calendar age. */
export function foundingCalendar(openedAtMs:number,now:number):Window[]{
 if(!int(openedAtMs,0,now)||!int(now,0,Number.MAX_SAFE_INTEGER-5*CYCLE))return fail('INVALID_TIME');
 const cycle=Math.floor((now-openedAtMs)/CYCLE);
 return Array.from({length:5},(_,i)=>cycle+i-1).filter(i=>i>=0).map(i=>({template:OCCASIONS[i%OCCASIONS.length].id,startAtMs:openedAtMs+i*CYCLE,endAtMs:openedAtMs+i*CYCLE+DURATION}));
}
const reached=(t:Template,p:Progress)=>t.stages.filter(s=>Object.entries(s.requires).every(([k,v])=>(p[k as Counter]??0)>=v)).length;
function checkEnrollment(x:unknown):Enrollment{
 if(!exact(x,['template','startAtMs','endAtMs','id','joinedAtMs','progress','achieved']))return fail('OCCASION_INTEGRITY');
 const w=checkedWindow({template:x.template,startAtMs:x.startAtMs,endAtMs:x.endAtMs});
 if(x.id!==windowId(w)||!int(x.joinedAtMs,w.startAtMs,w.endAtMs-1)||!plain(x.progress)||!int(x.achieved,0,3))return fail('OCCASION_INTEGRITY');
 const t=occasionTemplate(w.template)!,cap=t.stages[2].requires;
 for(const [k,v] of Object.entries(x.progress))if(!Object.hasOwn(cap,k)||!int(v,1,cap[k as Counter]!))return fail('OCCASION_INTEGRITY');
 if(reached(t,x.progress as Progress)!==x.achieved)return fail('OCCASION_INTEGRITY');return x as Enrollment;
}
export function checkOccasions(a:Activities|undefined,mode?:Mode):OccasionLedger|undefined{
 const x=a?.occasions;if(x===undefined)return;
 if(!exact(x,['mode','active','history','earned','claimed'])||!['PERSONAL','SHARED'].includes(x.mode as string)||(mode&&x.mode!==mode)||!Array.isArray(x.history)||x.history.length>HISTORY||!plain(x.earned)||!plain(x.claimed))return fail('OCCASION_INTEGRITY');
 const active=checkEnrollment(x.active),observed:Record<string,number>={},observedProgress:Progress={};let end=-1;
 for(const raw of [...x.history,active]){const e=checkEnrollment(raw);if(e.startAtMs<end)return fail('OCCASION_INTEGRITY');end=e.endAtMs;
  for(const [k,v] of Object.entries(e.progress))observedProgress[k as Counter]=(observedProgress[k as Counter]??0)+v;
  for(let i=1;i<=e.achieved;i++)observed[key(e.template,i)]=(observed[key(e.template,i)]??0)+1;
 }
 const earned=x.earned as Record<string,number>,claimed=x.claimed as Record<string,number>;
 for(const [k,v] of Object.entries(earned))if(!allKeys.has(k)||!int(v,1,Math.floor(active.endAtMs/(24*HOUR))))return fail('OCCASION_INTEGRITY');
 for(const [k,v] of Object.entries(claimed))if(!allKeys.has(k)||!int(v,1,earned[k]??0))return fail('OCCASION_INTEGRITY');
 const required:Progress={};let joined=0;
 for(const t of OCCASIONS){joined+=earned[key(t.id,1)]??0;for(let i=1;i<=3;i++){const n=earned[key(t.id,i)]??0,next=earned[key(t.id,i+1)]??0;
  if(n<(observed[key(t.id,i)]??0)||next>n)return fail('OCCASION_INTEGRITY');
  for(const [k,v] of Object.entries(t.stages[i-1].requires))required[k as Counter]=(required[k as Counter]??0)+(n-next)*v;
 }}
 if(!int(joined,0,Math.floor(active.endAtMs/(24*HOUR))))return fail('OCCASION_INTEGRITY');
 for(const k of new Set([...Object.keys(required),...Object.keys(observedProgress)]))if(Math.max(required[k as Counter]??0,observedProgress[k as Counter]??0)>(a?.counts[k as Counter]??0))return fail('OCCASION_INTEGRITY');
 return x as OccasionLedger;
}
function eligible(s:State,w:Window){const t=occasionTemplate(w.template)!;return s.buildings.CASTLE>=t.castle&&realmLevelForState(s)>=t.realm;}
export function enrollOccasion(s:State,id:string,now:number,calendar:Window[],mode:Mode){
 const w=calendar.find(w=>windowId(w)===id&&w.startAtMs<=now&&now<w.endAtMs);
 if(!w)return fail('OCCASION_WINDOW_CHANGED');if(!eligible(s,w))return fail('OCCASION_LOCKED');
 const a=s.activities!,old=checkOccasions(a,mode);
 if(old&&old.active.endAtMs>w.startAtMs)return fail('OCCASION_ALREADY_ENROLLED');
 a.occasions={mode,active:{...w,id,joinedAtMs:now,progress:{},achieved:0},history:old?[...old.history,old.active].slice(-HISTORY):[],earned:old?.earned??{},claimed:old?.claimed??{}};
}
export function recordOccasion(a:Activities,k:Counter,n:number,at:number){
 const l=a.occasions;if(!l)return;const e=l.active;if(at<e.joinedAtMs||at>=e.endAtMs||!int(n,1))return;
 const t=occasionTemplate(e.template)!,max=t.stages[2].requires[k];if(max===undefined)return;
 e.progress[k]=Math.min(max,(e.progress[k]??0)+Math.min(n,max));
 const hit=reached(t,e.progress);for(let i=e.achieved+1;i<=hit;i++){const id=key(e.template,i);l.earned[id]=(l.earned[id]??0)+1;}e.achieved=hit;
}
export function occasionGift(a:Activities|undefined,t:string,tier:number,ordinal:number):Gift{
 const l=checkOccasions(a),r=occasionTemplate(t),k=key(t,tier);
 if(!l||!r||!int(tier,1,3)||(l.claimed[k]??0)+1!==ordinal||ordinal>(l.earned[k]??0))return fail('OCCASION_REWARD_NOT_AVAILABLE');
 l.claimed[k]=ordinal;return r.stages[tier-1].reward;
}
export function occasionHonors(a:Activities|undefined){
 const l=checkOccasions(a),earned=l?.earned??{};
 return {stages:Object.values(earned).reduce((n,v)=>n+v,0),completed:OCCASIONS.reduce((n,t)=>n+(earned[key(t.id,3)]??0),0),breadth:OCCASIONS.filter(t=>(earned[key(t.id,3)]??0)>0).length};
}
export function occasionView(s:State,now:number,calendar:Window[]=s.sharedRealmPoints===undefined?defaultCalendar(now):[]){
 const l=checkOccasions(s.activities),e=l?.active;
 const windows=calendar.filter(w=>w.endAtMs>now).map(w=>{const t=occasionTemplate(w.template)!;return {...w,id:windowId(w),castle:t.castle,realm:t.realm,status:now<w.startAtMs?'UPCOMING':'OPEN',eligible:eligible(s,w),canEnroll:w.startAtMs<=now&&now<w.endAtMs&&eligible(s,w)&&(!e||e.endAtMs<=w.startAtMs),stages:t.stages};});
 const active=e?{...e,status:now<e.endAtMs?'OPEN':'CLOSED',stages:occasionTemplate(e.template)!.stages.map((st,i)=>({...st,tier:i+1,achieved:e.achieved>i}))}:null;
 const rewards=OCCASIONS.flatMap(t=>t.stages.map((st,i)=>{const k=key(t.id,i+1),earned=l?.earned[k]??0,claimed=l?.claimed[k]??0;return {template:t.id,tier:i+1,earned,claimed,available:earned-claimed,claimNumber:claimed+1,reward:st.reward};}));
 return {windows,active,history:l?.history??[],honors:occasionHonors(s.activities),rewards,available:rewards.reduce((n,r)=>n+r.available,0)};
}
// Aggregate of distinct enrolled cities, not a ranking. Private member marks never leave the server.
export type PublicOccasion={window:Window;participants:number;tiers:[number,number,number];revision:number};
export type PublicMark={joinedAtMs:number;achieved:number};
export const COMMUNITY_TARGETS=[2,3,5] as const;
export function emptyPublic(w:Window):PublicOccasion {return {window:{template:w.template,startAtMs:w.startAtMs,endAtMs:w.endAtMs},participants:0,tiers:[0,0,0],revision:0};}
export function checkPublic(raw:unknown,w:Window):PublicOccasion {
 if(!exact(raw,['window','participants','tiers','revision'])||windowId(checkedWindow(raw.window))!==windowId(w)||!int(raw.participants)||!Array.isArray(raw.tiers)||raw.tiers.length!==3||!int(raw.revision,raw.participants,Math.min(Number.MAX_SAFE_INTEGER,Number(raw.participants)*4)))return fail('OCCASION_PUBLIC_INTEGRITY');
 let max=raw.participants;for(const n of raw.tiers){if(!int(n,0,max))return fail('OCCASION_PUBLIC_INTEGRITY');max=n;}return raw as PublicOccasion;
}
export function publicUpdate(publicDoc:PublicOccasion,prior:unknown,e:Enrollment){
 const p=structuredClone(checkPublic(publicDoc,e));checkEnrollment(e);
 if(prior!==undefined&&(!exact(prior,['joinedAtMs','achieved'])||prior.joinedAtMs!==e.joinedAtMs||!int(prior.achieved,0,e.achieved)||p.participants<1||p.tiers.slice(0,Number(prior.achieved)).some(n=>n<1)))return fail('OCCASION_PUBLIC_INTEGRITY');
 const old=prior as PublicMark|undefined;
 const changed=!old||old.achieved<e.achieved;
 if(!old)p.participants++;
 for(let i=old?.achieved??0;i<e.achieved;i++)p.tiers[i]++;
 if(changed)p.revision++;
 return {ledger:checkPublic(p,e),mark:{joinedAtMs:e.joinedAtMs,achieved:e.achieved},changed};
}
export function publicView(p:PublicOccasion){return {...p,id:windowId(p.window),milestones:p.tiers.map((count,i)=>({tier:i+1,count,target:COMMUNITY_TARGETS[i],reached:count>=COMMUNITY_TARGETS[i]}))};}
