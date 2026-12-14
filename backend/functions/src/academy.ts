import type {State} from './engine';
import type {Property} from './strategy';
import type {Research} from './catalog';
// Independent advanced paths; five levels each. Basic research retains original identifiers.
export const ACADEMY={
 AGRICULTURE:{branch:'ECONOMY',castle:4,base:600,property:'WHEAT',bonus:2},
 METALLURGY:{branch:'ECONOMY',castle:5,base:850,property:'IRON',bonus:2},
 TREASURY:{branch:'ECONOMY',castle:6,base:1000,property:'GOLD',bonus:2},
 ENGINEERING:{branch:'CONSTRUCTION',castle:7,base:1200,property:'BUILD',bonus:2},
 MEDICINE:{branch:'TRAINING',castle:8,base:1300,property:'HEAL',bonus:3},
 LOGISTICS:{branch:'TRAINING',castle:9,base:1500,property:'CAMP',bonus:2},
 SCHOLARSHIP:{branch:'CONSTRUCTION',castle:10,base:1600,property:'RESEARCH',bonus:2},
} as const satisfies Record<string,{branch:Research;castle:number;base:number;property:Property;bonus:number}>;
export type Study=keyof typeof ACADEMY;
export const studyLevel=(s:State,key:Study)=>s.academy?.[key]??0;
export function studyQuote(s:State,key:Study){const d=ACADEMY[key],level=studyLevel(s,key)+1;if(level>5)return null;return {level,castle:d.castle+(level-1)*3,branch:d.branch,basicLevel:level*2,resources:{wheat:d.base*level*level,iron:Math.ceil(d.base*.8)*level*level,gold:Math.ceil(d.base*.3)*level*level},durationMs:300000*level*level};}
export function academyView(s:State){return (Object.keys(ACADEMY) as Study[]).map(id=>{const d=ACADEMY[id],level=studyLevel(s,id),next=studyQuote(s,id);return {id,level,property:d.property,bonus:level*d.bonus,next,eligible:!!next&&s.buildings.CASTLE>=next.castle&&s.research[next.branch]>=next.basicLevel};});}
