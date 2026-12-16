import type {State} from './engine';
import type {Gift} from './civic';
import {realmLevelForState} from './realm';
export type CharterTrack='ECONOMY'|'KNOWLEDGE'|'EXPLORATION'|'LEGACY';
export type Metric='castle'|'realm'|'farm'|'mine'|'goldMine'|'economy'|'construction'|'training'|'academy'|'heritage'|'deliveries'|'journeys'|'heroes'|'heroLevel'|'equipment'|'refinement'|'hazmCastle'|'hazmTotal'|'buildings30'|'advancedWorks';
type Charter={id:string;track:CharterTrack;stage:number;requirements:Partial<Record<Metric,number>>;reward:Gift};
const gift=(wheat:number,iron:number,gold:number,items:Gift['items']):Gift=>({resources:{wheat,iron,gold},items});
// Permanent, fixed rewards. No enrolment clock, payment, random draws or repeated grants.
export const CHARTERS:readonly Charter[]=[
 {id:'ECONOMY_1',track:'ECONOMY',stage:1,requirements:{castle:5,farm:4,mine:4,economy:3},reward:gift(3000,2500,800,{DEVELOPMENT_MEDAL:1})},
 {id:'ECONOMY_2',track:'ECONOMY',stage:2,requirements:{castle:12,farm:10,mine:10,goldMine:8,economy:8},reward:gift(15000,12000,4000,{DEVELOPMENT_MEDAL:2})},
 {id:'ECONOMY_3',track:'ECONOMY',stage:3,requirements:{castle:22,farm:20,mine:20,goldMine:18,economy:15,advancedWorks:2},reward:gift(65000,55000,18000,{DEVELOPMENT_MEDAL:3})},
 {id:'KNOWLEDGE_1',track:'KNOWLEDGE',stage:1,requirements:{castle:7,construction:4,economy:4,academy:3},reward:gift(3000,2500,1200,{REFINE_MATERIAL:2})},
 {id:'KNOWLEDGE_2',track:'KNOWLEDGE',stage:2,requirements:{castle:16,construction:10,training:10,academy:12,heritage:8},reward:gift(15000,13000,5000,{FORGE_MATERIAL:3,REFINE_MATERIAL:3})},
 {id:'KNOWLEDGE_3',track:'KNOWLEDGE',stage:3,requirements:{castle:28,construction:20,economy:20,training:20,academy:30,heritage:22},reward:gift(80000,65000,25000,{REFINE_MATERIAL:6,DEVELOPMENT_MEDAL:4})},
 {id:'EXPLORATION_1',track:'EXPLORATION',stage:1,requirements:{castle:6,journeys:5,deliveries:2},reward:gift(3000,3000,1500,{HERO_XP_BOOK:3})},
 {id:'EXPLORATION_2',track:'EXPLORATION',stage:2,requirements:{castle:14,journeys:25,deliveries:10,heroes:3,heroLevel:20},reward:gift(18000,18000,8000,{HERO_XP_BOOK:6,FORGE_MATERIAL:3})},
 {id:'EXPLORATION_3',track:'EXPLORATION',stage:3,requirements:{castle:25,realm:25,journeys:60,deliveries:25,heroes:5,heroLevel:40},reward:gift(70000,70000,30000,{HERO_XP_BOOK:10,FORGE_MATERIAL:5})},
 {id:'LEGACY_1',track:'LEGACY',stage:1,requirements:{castle:15,heroes:3,heroLevel:20,equipment:2,refinement:2},reward:gift(18000,16000,6000,{REFINE_MATERIAL:3})},
 {id:'LEGACY_2',track:'LEGACY',stage:2,requirements:{castle:30,buildings30:9,hazmCastle:1,realm:30,heroes:5},reward:gift(120000,100000,35000,{DEVELOPMENT_MEDAL:5})},
 {id:'LEGACY_3',track:'LEGACY',stage:3,requirements:{hazmCastle:10,hazmTotal:90,realm:40,advancedWorks:12,heroLevel:60},reward:gift(400000,350000,100000,{DEVELOPMENT_MEDAL:8,REFINE_MATERIAL:10})},
];
export function charterById(id:unknown){return CHARTERS.find(c=>c.id===id);}
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
export function charterMetrics(s:State):Record<Metric,number>{const heroes=Object.values(s.heroes).filter(h=>h.unlocked),gear=Object.values(s.weapons).filter(w=>w.owned);return {castle:s.buildings.CASTLE,realm:realmLevelForState(s),farm:s.buildings.FARM_1,mine:s.buildings.MINE_1,goldMine:s.buildings.GOLD_1,economy:s.research.ECONOMY,construction:s.research.CONSTRUCTION,training:s.research.TRAINING,academy:sum(Object.values(s.academy??{})),heritage:sum(['QANAT','GRANARY','FOUNDRY','CARAVANSERAI','MINT','LIBRARY','BIMARISTAN'].map(k=>s.heritage?.[k as keyof NonNullable<State['heritage']>]??0)),deliveries:sum(Object.values(s.civic?.deliveries??{}).map(d=>d.completed??(d.status==='CLAIMED'?1:0))),journeys:s.activities?.counts.explore??0,heroes:heroes.length,heroLevel:Math.max(0,...heroes.map(h=>h.level)),equipment:gear.length,refinement:sum(gear.map(w=>w.refine??0)),hazmCastle:s.hazm?.CASTLE??0,hazmTotal:sum(Object.values(s.hazm??{})),buildings30:Object.values(s.buildings).filter(l=>l===30).length,advancedWorks:sum([s.heritage?.ROYAL_RESERVOIR??0,s.heritage?.GRAND_BAZAAR??0,s.heritage?.OBSERVATORY??0])};}
export function charterView(s:State){const metrics=charterMetrics(s),claimed=s.claimedCharters??[];const entries=CHARTERS.map(c=>{const previous=c.stage===1||claimed.includes(`${c.track}_${c.stage-1}`);const done=claimed.includes(c.id);const requirements=Object.entries(c.requirements).map(([key,target])=>({key,target,current:metrics[key as Metric],met:metrics[key as Metric]>=target}));return {...c,requirements,previous,claimed:done,ready:!done&&previous&&requirements.every(r=>r.met)};});return {entries,claimed:entries.filter(c=>c.claimed).length,ready:entries.filter(c=>c.ready).length,total:entries.length};}
