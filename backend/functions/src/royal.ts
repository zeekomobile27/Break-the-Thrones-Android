import type {State} from './engine';
import type {Resources} from './engine';
import type {Item} from './catalog';
import type {Counter} from './activities';
// Permanent civic progression, original provisional balance. No time pressure or payments.
type Chapter={id:string;castle:number;requirements:Partial<Record<Counter,number>>;resources:Resources;items:Partial<Record<Item,number>>;hero:number;shards:number};
export const CHAPTERS:readonly Chapter[]=[
 {id:'FOUNDATION',castle:2,requirements:{build:3,collect:1000},resources:{wheat:1800,iron:1200,gold:500},items:{HERO_XP_BOOK:2},hero:1,shards:5},
 {id:'CRAFT',castle:4,requirements:{build:12,research:3},resources:{wheat:3500,iron:2500,gold:1000},items:{FORGE_MATERIAL:2,REFINE_MATERIAL:1},hero:2,shards:10},
 {id:'EXPLORATION',castle:6,requirements:{explore:10,collect:10000},resources:{wheat:7500,iron:5000,gold:2000},items:{SPEED_BUILD_15M:2,HERO_XP_BOOK:4},hero:3,shards:15},
 {id:'ACADEMY',castle:10,requirements:{research:12,hero:10},resources:{wheat:15000,iron:12000,gold:5000},items:{DEVELOPMENT_MEDAL:2,REFINE_MATERIAL:3},hero:4,shards:25},
 {id:'PROSPERITY',castle:15,requirements:{build:70,collect:100000,explore:30},resources:{wheat:45000,iron:35000,gold:15000},items:{DEVELOPMENT_MEDAL:3,HERO_XP_BOOK:8},hero:7,shards:50},
 {id:'ROYAL_LEGACY',castle:20,requirements:{build:120,research:30,hero:40,explore:60},resources:{wheat:100000,iron:85000,gold:35000},items:{DEVELOPMENT_MEDAL:5,REFINE_MATERIAL:5},hero:9,shards:80},
];
export function chapterById(id:unknown){return CHAPTERS.find(c=>c.id===id);}
export function royalChapters(s:State){const claimed=s.royalChapters??[];const counts=s.activities?.counts??{};return CHAPTERS.map((c,i)=>{const requirements=Object.entries(c.requirements).map(([key,target])=>({key,target,progress:counts[key as Counter]??0}));const previous=i===0||claimed.includes(CHAPTERS[i-1].id);const done=claimed.includes(c.id);return {...c,requirements,claimed:done,previous,ready:!done&&previous&&s.buildings.CASTLE>=c.castle&&requirements.every(r=>r.progress>=r.target)};});}
