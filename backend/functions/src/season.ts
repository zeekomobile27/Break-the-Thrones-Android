// Royal seasonal commissions. Versioned fixed rewards and verified game activity only.
// No purchases, random prizes, streaks, public rankings, or expiry of earned awards.
import type {Activities,Counter} from './activities';
import type {State} from './engine';
import type {Gift} from './civic';
import {realmLevelForState} from './realm';
import {ITEMS} from './catalog';
export const SEASON_REALM_LEVEL=25, SEASON_WEEK_MS=604800000, SEASON_HISTORY_LIMIT=8;
const MONDAY_SHIFT=259200000;
type Requirements=Partial<Record<Counter,number>>;
type Stage={requires:Requirements;reward:Gift};
type Definition={id:string;castle:number;stages:readonly Stage[]};
const gift=(wheat:number,iron:number,gold:number,items:Gift['items']):Gift=>({resources:{wheat,iron,gold},items});
// IDs are reward versions; future revisions add a new ID, never edit a previously earned reward.
export const SEASON_ROUTES:readonly Definition[]=[
 {id:'ROYAL_WORKS_V1',castle:4,stages:[
  {requires:{build:2,collect:6000},reward:gift(1200,1000,300,{SPEED_BUILD_15M:1})},
  {requires:{build:5,collect:20000},reward:gift(3500,3000,900,{SPEED_BUILD_15M:2})},
  {requires:{build:9,collect:50000},reward:gift(8000,7000,2200,{DEVELOPMENT_MEDAL:1})}
 ]},
 {id:'HARVEST_ROADS_V1',castle:3,stages:[
  {requires:{collect:8000,explore:2},reward:gift(1000,1000,400,{FORGE_MATERIAL:1})},
  {requires:{collect:30000,explore:5},reward:gift(3000,3000,1200,{SPEED_30M:1})},
  {requires:{collect:75000,explore:10},reward:gift(7500,6500,3000,{REFINE_MATERIAL:2})}
 ]},
 {id:'HOUSE_OF_KNOWLEDGE_V1',castle:6,stages:[
  {requires:{research:2,hero:1},reward:gift(1200,1000,400,{HERO_XP_BOOK:2})},
  {requires:{research:4,hero:3},reward:gift(3500,3000,1000,{SPEED_RESEARCH_15M:2})},
  {requires:{research:8,hero:6},reward:gift(7500,6500,2500,{REFINE_MATERIAL:3})}
 ]},
 {id:'ROYAL_MUSTER_V1',castle:8,stages:[
  {requires:{train:100,promote:50},reward:gift(1600,1100,400,{SPEED_TRAIN_15M:1})},
  {requires:{train:400,promote:150},reward:gift(4000,2800,1200,{SPEED_PROMOTE_15M:2})},
  {requires:{train:1000,promote:400},reward:gift(9000,6500,2800,{DEVELOPMENT_MEDAL:1})}
 ]}
];
export const seasonRoute=(id:unknown)=>SEASON_ROUTES.find(r=>r.id===id);
type Enrollment={week:number;route:string;joinedAtMs:number;progress:Requirements;achieved:number};
export type SeasonLedger={active:Enrollment;history:Enrollment[];earned:Record<string,number>;claimed:Record<string,number>};
const fail=(reason:string):never=>{throw Error(reason);};
const plain=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const integer=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const keyFor=(route:string,tier:number)=>route+':'+tier;
const allKeys=new Set(SEASON_ROUTES.flatMap(r=>r.stages.map((_,i)=>keyFor(r.id,i+1))));
export function seasonWeek(now:number){if(!integer(now,0,Number.MAX_SAFE_INTEGER-MONDAY_SHIFT-SEASON_WEEK_MS))return fail('INVALID_TIME');return Math.floor((now+MONDAY_SHIFT)/SEASON_WEEK_MS);}
const weekStart=(week:number)=>week*SEASON_WEEK_MS-MONDAY_SHIFT;
function reached(route:Definition,progress:Requirements){let n=0;for(const stage of route.stages){if(!Object.entries(stage.requires).every(([k,v])=>(progress[k as Counter]??0)>=v))break;n++;}return n;}
function checkEnrollment(raw:unknown):Enrollment{
 if(!exact(raw,['week','route','joinedAtMs','progress','achieved'])||!integer(raw.week)||!integer(raw.joinedAtMs)||seasonWeek(raw.joinedAtMs)!==raw.week||!plain(raw.progress)||!integer(raw.achieved,0,3))return fail('SEASON_INTEGRITY');
 const r=seasonRoute(raw.route);if(!r)return fail('SEASON_INTEGRITY');
 const max=r.stages.at(-1)!.requires;
 for(const [k,v] of Object.entries(raw.progress)){if(!Object.hasOwn(max,k)||!integer(v,0,max[k as Counter]!))return fail('SEASON_INTEGRITY');}
 if(reached(r,raw.progress as Requirements)!==raw.achieved)return fail('SEASON_INTEGRITY');
 return raw as Enrollment;
}
export function checkSeason(raw:unknown):SeasonLedger{
 if(!exact(raw,['active','history','earned','claimed'])||!Array.isArray(raw.history)||raw.history.length>SEASON_HISTORY_LIMIT||!plain(raw.earned)||!plain(raw.claimed))return fail('SEASON_INTEGRITY');
 const current=checkEnrollment(raw.active);let last=-1;
 for(const row of raw.history){const e=checkEnrollment(row);if(e.week<=last||e.week>=current.week)return fail('SEASON_INTEGRITY');last=e.week;}
 const earned=raw.earned as Record<string,number>,claimed=raw.claimed as Record<string,number>;
 for(const [k,v] of Object.entries(earned))if(!allKeys.has(k)||!integer(v,1,current.week+1))return fail('SEASON_INTEGRITY');
 for(const [k,v] of Object.entries(claimed))if(!allKeys.has(k)||!integer(v,1,earned[k]??0))return fail('SEASON_INTEGRITY');
 // Every observed enrollment must be reflected in the ledger; higher stages cannot outnumber lower stages.
 const known:Record<string,number>={};
 for(const e of [...raw.history,current] as Enrollment[])for(let tier=1;tier<=e.achieved;tier++){const k=keyFor(e.route,tier);known[k]=(known[k]??0)+1;}
 for(const r of SEASON_ROUTES)for(let tier=1;tier<=r.stages.length;tier++){const k=keyFor(r.id,tier),n=earned[k]??0;if(n<(known[k]??0)||(tier>1&&n>(earned[keyFor(r.id,tier-1)]??0)))return fail('SEASON_INTEGRITY');}
 const totalStageOne=SEASON_ROUTES.reduce((n,r)=>n+(earned[keyFor(r.id,1)]??0),0);
 if(!integer(totalStageOne,0,current.week+1))return fail('SEASON_INTEGRITY');
 return raw as SeasonLedger;
}
export function validateSeasonCatalog(){
 const ids=new Set<string>();
 for(const route of SEASON_ROUTES){if(ids.has(route.id)||!integer(route.castle,1,30)||route.stages.length!==3)fail('SEASON_CATALOG');ids.add(route.id);let prev:Requirements={};
  for(const stage of route.stages){
   if(Object.keys(stage.requires).length!==2||Object.keys(prev).some(k=>!Object.hasOwn(stage.requires,k))||Object.entries(stage.requires).some(([k,v])=>!integer(v,(prev[k as Counter]??0)+1,1000000)))fail('SEASON_CATALOG');
   if(Object.values(stage.reward.resources).some(v=>!integer(v,0,1000000))||Object.entries(stage.reward.items).some(([k,v])=>!Object.hasOwn(ITEMS,k)||!integer(v,1,100)))fail('SEASON_CATALOG');
   prev=stage.requires;
  }
 }
}
export function enrollSeason(s:State,id:string,week:number,now:number){
 const r=seasonRoute(id);if(!r)return fail('INVALID_SEASON_ROUTE');
 const actual=seasonWeek(now);if(week!==actual)return fail('SEASON_ROUND_CHANGED');
 if(realmLevelForState(s)<SEASON_REALM_LEVEL)return fail('REALM_LEVEL_REQUIRED');
 if(s.buildings.CASTLE<r.castle)return fail('CASTLE_LEVEL_REQUIRED');
 const a=s.activities!;const old=a.season===undefined?undefined:checkSeason(a.season);
 if(old&&old.active.week>=actual)return fail('SEASON_ALREADY_ENROLLED');
 const e:Enrollment={week:actual,route:r.id,joinedAtMs:now,progress:{},achieved:0};
 a.season={active:e,history:old?[...old.history,old.active].slice(-SEASON_HISTORY_LIMIT):[],earned:old?.earned??{},claimed:old?.claimed??{}};
}
export function recordSeason(a:Activities,k:Counter,n:number,at:number){
 if(!a.season)return;const ledger=checkSeason(a.season),e=ledger.active;
 if(at<e.joinedAtMs||seasonWeek(at)!==e.week||!integer(n,1))return;
 const route=seasonRoute(e.route)!,max=route.stages.at(-1)!.requires[k];
 if(max===undefined)return;
 // Saturate to final-stage target: no uncapped counters in a rotating event.
 e.progress[k]=Math.min(max,(e.progress[k]??0)+Math.min(n,max));
 const hit=reached(route,e.progress);
 for(let tier=e.achieved+1;tier<=hit;tier++){const key=keyFor(e.route,tier);ledger.earned[key]=(ledger.earned[key]??0)+1;}
 e.achieved=hit;
}
export function seasonGift(a:Activities|undefined,id:string,tier:number,claimNumber:number):Gift{
 const r=seasonRoute(id),stage=r?.stages[tier-1];if(!stage||!a?.season)return fail('SEASON_REWARD_NOT_READY');
 const l=checkSeason(a.season),key=keyFor(id,tier),next=(l.claimed[key]??0)+1;
 if(claimNumber!==next)return fail('SEASON_CLAIM_CHANGED');
 if(next>(l.earned[key]??0))return fail('SEASON_REWARD_NOT_READY');
 l.claimed[key]=next;return structuredClone(stage.reward);
}
export function seasonView(s:State,now:number){
 const week=seasonWeek(now),level=realmLevelForState(s),l=s.activities?.season===undefined?undefined:checkSeason(s.activities.season);
 const active=l?.active.week===week?l.active:null;
 const history=l?(active?l.history:[...l.history,l.active].slice(-SEASON_HISTORY_LIMIT)):[]; 
 const routes=SEASON_ROUTES.map(r=>({id:r.id,castle:r.castle,eligible:level>=SEASON_REALM_LEVEL&&s.buildings.CASTLE>=r.castle&&!active,selected:active?.route===r.id,
  stages:r.stages.map((stage,i)=>({tier:i+1,requirements:Object.entries(stage.requires).map(([counter,target])=>({counter,target,progress:active?.route===r.id?active.progress[counter as Counter]??0:0})),achieved:active?.route===r.id&&active.achieved>=i+1,reward:stage.reward}))}));
 const rewards=SEASON_ROUTES.flatMap(r=>r.stages.map((stage,i)=>{const k=keyFor(r.id,i+1),earned=l?.earned[k]??0,claimed=l?.claimed[k]??0;return {route:r.id,tier:i+1,earned,claimed,available:earned-claimed,claimNumber:claimed+1,reward:stage.reward};}));
 return {week,startAtMs:weekStart(week),endAtMs:weekStart(week+1),realmLevel:level,requiredRealm:SEASON_REALM_LEVEL,active,history:history.slice().reverse(),routes,rewards,available:rewards.reduce((n,r)=>n+r.available,0)};
}
