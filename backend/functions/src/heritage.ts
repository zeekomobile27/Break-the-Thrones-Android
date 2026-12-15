// Original, historically inspired civic works. Game values are provisional, not historical statistics.
import type {State,Resources} from './engine';
import type {Property} from './strategy';
import type {Research, Building} from './catalog';
type Benefit=Property|'STORAGE'|'TRADE';
type Definition={castle:number;branch:Research;basic:number;cost:Resources;seconds:number;property:Benefit;bonus:number;requires?:Heritage};
export const HERITAGE={
 QANAT:{castle:3,branch:'ECONOMY',basic:1,cost:{wheat:900,iron:700,gold:300},seconds:600,property:'WHEAT',bonus:3},
 GRANARY:{castle:4,branch:'ECONOMY',basic:2,cost:{wheat:1000,iron:900,gold:400},seconds:900,property:'STORAGE',bonus:10,requires:'QANAT'},
 FOUNDRY:{castle:5,branch:'ECONOMY',basic:2,cost:{wheat:1200,iron:1600,gold:600},seconds:1200,property:'IRON',bonus:3},
 CARAVANSERAI:{castle:7,branch:'CONSTRUCTION',basic:3,cost:{wheat:2200,iron:1800,gold:900},seconds:1800,property:'TRADE',bonus:4,requires:'GRANARY'},
 MINT:{castle:9,branch:'ECONOMY',basic:4,cost:{wheat:2500,iron:3000,gold:1200},seconds:2700,property:'GOLD',bonus:3,requires:'FOUNDRY'},
 LIBRARY:{castle:10,branch:'CONSTRUCTION',basic:4,cost:{wheat:3200,iron:2400,gold:1500},seconds:3600,property:'RESEARCH',bonus:3,requires:'CARAVANSERAI'},
 BIMARISTAN:{castle:12,branch:'TRAINING',basic:5,cost:{wheat:4000,iron:3200,gold:1800},seconds:5400,property:'HEAL',bonus:3,requires:'LIBRARY'},
} as const;
export type Heritage=keyof typeof HERITAGE;
export const heritageLevel=(s:State,id:Heritage)=>s.heritage?.[id]??0;
export function heritageBonus(s:State,property:Benefit){let value=0;for(const id of Object.keys(HERITAGE) as Heritage[]){const d:Definition=HERITAGE[id];if(d.property===property)value+=heritageLevel(s,id)*d.bonus;}return value;}
export function heritageQuote(s:State,id:Heritage){const d:Definition=HERITAGE[id],level=heritageLevel(s,id)+1;if(level>4)return null;const n=level*level;return {level,castle:d.castle+(level-1)*4,branch:d.branch,basicLevel:d.basic+level-1,requires:d.requires??null,requiresLevel:d.requires?level:0,resources:{wheat:d.cost.wheat*n,iron:d.cost.iron*n,gold:d.cost.gold*n},durationMs:d.seconds*1000*n};}
export function heritageView(s:State){const busy=s.jobs.some(j=>j.kind==='HERITAGE');return (Object.keys(HERITAGE) as Heritage[]).map(id=>{const d:Definition=HERITAGE[id],level=heritageLevel(s,id),next=heritageQuote(s,id);const job=s.jobs.find(j=>j.kind==='HERITAGE'&&j.target===id);return {id,level,property:d.property,bonus:level*d.bonus,next,active:!!job,endsAtMs:job?.endsAtMs??0,eligible:!!next&&!busy&&s.buildings.CASTLE>=next.castle&&s.research[next.branch]>=next.basicLevel&&(!next.requires||heritageLevel(s,next.requires)>=next.requiresLevel)};});}
export function storageCapacity(s:State,level:number,building?:Building){return Math.floor(level*5000*(100+heritageBonus(s,'STORAGE')+8*(building?s.hazm?.[building]??0:0))/100);}
export function deliveryDuration(s:State,base:number){return Math.max(1000,Math.ceil(base*100/(100+heritageBonus(s,'TRADE'))/1000)*1000);}
