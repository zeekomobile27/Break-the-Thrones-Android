import {dutyBusy} from './landContests';
import {wildlifeBusy} from './wildlife';
import {frontierBusy} from './frontier';
import {trialBusy} from './trials';
// Original fantasy exploration challenges. Fixed, transparent game rules; no real-world simulation.
import type {State,Resources,Job} from './engine';
import type {Item} from './catalog';
import {getFormation,formationSummary} from './formations';
import {heroStats} from './strategy';

type Reward={resources:Resources;items:Partial<Record<Item,number>>;hero:number;shards:number};
type Site={id:string;castle:number;units:number;score:number;durationMs:number;reward:Reward};
export const SITES:readonly Site[]=[
 {id:'MOON_GARDEN',castle:2,units:25,score:100,durationMs:180000,reward:{resources:{wheat:500,iron:300,gold:200},items:{HERO_XP_BOOK:1},hero:1,shards:3}},
 {id:'CRYSTAL_CAVE',castle:4,units:60,score:280,durationMs:600000,reward:{resources:{wheat:1200,iron:1000,gold:500},items:{FORGE_MATERIAL:1},hero:2,shards:6}},
 {id:'PHOENIX_LIBRARY',castle:6,units:120,score:650,durationMs:1200000,reward:{resources:{wheat:2400,iron:1800,gold:1000},items:{HERO_XP_BOOK:3,REFINE_MATERIAL:1},hero:3,shards:10}},
 {id:'DRAGON_SANCTUARY',castle:9,units:250,score:1600,durationMs:2400000,reward:{resources:{wheat:5000,iron:3500,gold:2000},items:{FORGE_MATERIAL:2,DEVELOPMENT_MEDAL:1},hero:4,shards:15}},
 {id:'STAR_TEMPLE',castle:13,units:500,score:4000,durationMs:5400000,reward:{resources:{wheat:10000,iron:8000,gold:4000},items:{REFINE_MATERIAL:2,DEVELOPMENT_MEDAL:1},hero:7,shards:20}},
 {id:'CROWN_ARCHIVE',castle:18,units:1000,score:10000,durationMs:10800000,reward:{resources:{wheat:24000,iron:20000,gold:10000},items:{DEVELOPMENT_MEDAL:3,HERO_XP_BOOK:5},hero:9,shards:40}},
 {id:'CELESTIAL_GATE',castle:24,units:1800,score:24000,durationMs:21600000,reward:{resources:{wheat:45000,iron:40000,gold:22000},items:{DEVELOPMENT_MEDAL:5,REFINE_MATERIAL:4},hero:10,shards:60}},
 {id:'ETERNAL_ATLAS',castle:30,units:3000,score:45000,durationMs:43200000,reward:{resources:{wheat:100000,iron:80000,gold:50000},items:{DEVELOPMENT_MEDAL:8,HERO_XP_BOOK:10},hero:10,shards:100}},
];
export type Journey={id:string;site:string;slot:number;hero:number;units:Record<string,number>;score:number;startsAtMs:number;endsAtMs:number};
export type RoyalLetter={id:string;site:string;atMs:number;reward:Reward;claimed:boolean;score:number};
export type AdventureState={active:Journey[];completed:string[];mail:RoyalLetter[]};
export const adventureState=(s:State):AdventureState=>s.adventures??{active:[],completed:[],mail:[]};
export const siteById=(id:unknown)=>SITES.find(s=>s.id===id);
export const journeyLimit=(s:State)=>s.buildings.CASTLE>=18?3:s.buildings.CASTLE>=8?2:1;
export const awayCount=(s:State)=>adventureState(s).active.reduce((n,j)=>n+Object.values(j.units).reduce((a,b)=>a+b,0),0);
export function journeyScore(s:State,slot:number){const f=formationSummary(s,slot);const h=heroStats(s,f.hero);const hero=h?Math.floor((h.attack+h.defense+h.health/10)/5)+h.skill*5:0;return f.power+hero;}
export function adventureView(s:State){const a=adventureState(s);return {limit:journeyLimit(s),away:awayCount(s),active:a.active,mail:a.mail,unclaimed:a.mail.filter(m=>!m.claimed).length,sites:SITES.map(site=>({...site,open:s.buildings.CASTLE>=site.castle,completed:a.completed.includes(site.id),active:a.active.some(j=>j.site===site.id),formations:[1,2,3].map(slot=>{const f=formationSummary(s,slot);const score=journeyScore(s,slot);return {slot,count:f.count,hero:f.hero,score,ready:s.buildings.CASTLE>=site.castle&&!a.completed.includes(site.id)&&!a.active.some(j=>j.site===site.id)&&a.active.length<journeyLimit(s)&&f.ready&&f.hero>0&&!!heroStats(s,f.hero)&&f.count>=site.units&&score>=site.score&&!a.active.some(j=>j.slot===slot||j.hero===f.hero)&&!trialBusy(s,slot,f.hero)&&!frontierBusy(s,slot,f.hero)&&!wildlifeBusy(s,slot,f.hero)&&!dutyBusy(s,slot,f.hero)};})}))};}
function check(ok:unknown,error:string):asserts ok{if(!ok)throw Error(error);}
export function launch(s:State,siteId:string,slot:number,id:string,now:number):Job{
 const site=siteById(siteId);check(site,'INVALID_SITE');const a=s.adventures??(s.adventures=adventureState(s));
 check(s.buildings.CASTLE>=site.castle,'SITE_LOCKED');check(!a.completed.includes(site.id),'SITE_COMPLETE');check(!a.active.some(j=>j.site===site.id),'SITE_ACTIVE');check(a.active.length<journeyLimit(s),'JOURNEY_LIMIT');
 const f=getFormation(s,slot),view=formationSummary(s,slot);check(view.ready&&f.hero>0&&!!heroStats(s,f.hero),'FORMATION_NOT_READY');check(!a.active.some(j=>j.slot===slot||j.hero===f.hero)&&!trialBusy(s,slot,f.hero)&&!frontierBusy(s,slot,f.hero)&&!wildlifeBusy(s,slot,f.hero)&&!dutyBusy(s,slot,f.hero),'FORMATION_OR_HERO_AWAY');
 const score=journeyScore(s,slot);check(view.count>=site.units&&score>=site.score,'SITE_REQUIREMENTS');
 const units={...f.units};for(const [key,n] of Object.entries(units)){check(s.troops[key]?.available>=n,'NOT_ENOUGH_AVAILABLE');s.troops[key].available-=n;}
 const endsAtMs=now+site.durationMs;a.active.push({id,site:site.id,slot,hero:f.hero,units,score,startsAtMs:now,endsAtMs});
 return {id,kind:'ROYAL_JOURNEY',target:site.id,amount:1,startsAtMs:now,endsAtMs,ruleset:s.ruleset,cost:{wheat:0,iron:0,gold:0}};
}
function release(s:State,id:string){const a=s.adventures;const j=a?.active.find(j=>j.id===id);check(a&&j,'JOURNEY_NOT_FOUND');for(const [key,n] of Object.entries(j.units)){const t=s.troops[key]??(s.troops[key]={available:0,wounded:0});t.available+=n;}a.active=a.active.filter(x=>x.id!==id);return {a,j};}
export function finishJourney(s:State,id:string,now:number){const {a,j}=release(s,id);const site=siteById(j.site);check(site&&!a.completed.includes(j.site),'STATE_INCONSISTENT');a.completed.push(j.site);a.mail.push({id:j.site,site:j.site,atMs:now,reward:structuredClone(site.reward),claimed:false,score:j.score});}
export function cancelJourney(s:State,id:string){release(s,id);}
export function letter(s:State,id:unknown){return adventureState(s).mail.find(m=>m.id===id);}
