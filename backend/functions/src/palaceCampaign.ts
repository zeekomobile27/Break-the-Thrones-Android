import type {State} from './engine';
import {contribution} from './realm';
import type {Gift} from './civic';
export const CAMPAIGN_BASIS='CAMPAIGN_V2' as const;
export const PALACE_FRONTIER_POINTS=[0,120,360,720] as const,PALACE_LOGISTICS_POINTS=[0,80,200,360,600] as const,PALACE_TRIAL_POINTS=100;
export function palaceScoreParts(s:State,realmPoints=contribution(s)){
 return {development:realmPoints,frontier:Object.values(s.frontier?.regions??{}).reduce((n,r)=>n+PALACE_FRONTIER_POINTS[r.earned.length],0),logistics:Object.values(s.logistics??{}).reduce((n,r)=>n+PALACE_LOGISTICS_POINTS[r.level],0),trials:Object.keys(s.trials?.earned??{}).length*PALACE_TRIAL_POINTS};
}
export function palaceScore(s:State,realmPoints:number){return Object.values(palaceScoreParts(s,realmPoints)).reduce((a,b)=>a+b,0);}
export const PALACE_PRIZES:{tier:number;minimum:number;team:boolean;reward:Gift}[]=[
 {tier:1,minimum:30,team:false,reward:{resources:{wheat:1000,iron:1000,gold:500},items:{SPEED_BUILD_15M:1}}},
 {tier:2,minimum:250,team:false,reward:{resources:{wheat:3500,iron:3500,gold:1750},items:{SPEED_RESEARCH_15M:2}}},
 {tier:3,minimum:800,team:false,reward:{resources:{wheat:9000,iron:9000,gold:4500},items:{FORGE_MATERIAL:3}}},
 {tier:4,minimum:30,team:true,reward:{resources:{wheat:5000,iron:5000,gold:2500},items:{DEVELOPMENT_MEDAL:2}}}
];
export type PalacePrizeContext={weekId:number;points:number;winner:boolean};
export function prizeView(s:State,context:PalacePrizeContext){
 const bits=s.palacePrizes?.[String(context.weekId)]??0;
 return {...context,prizes:PALACE_PRIZES.map(p=>({...p,eligible:context.points>=p.minimum&&(!p.team||context.winner),claimed:!!(bits&(1<<(p.tier-1)))}))};
}
export function palacePrize(s:State,weekId:number,tier:number,context?:PalacePrizeContext):Gift{
 if(s.sharedRealmPoints===undefined||!context||context.weekId!==weekId)throw Error('PALACE_SHARED_ONLY');
 const p=prizeView(s,context).prizes.find(p=>p.tier===tier);
 if(!p?.eligible)throw Error('PALACE_PRIZE_LOCKED');
 if(p.claimed)throw Error('PALACE_PRIZE_CLAIMED');
 const claims=s.palacePrizes??(s.palacePrizes={}),key=String(weekId);
 if(!Object.hasOwn(claims,key)&&Object.keys(claims).length>=5200)throw Error('PALACE_PRIZE_LIMIT');
 claims[key]=(claims[key]??0)|(1<<(tier-1));return p.reward;
}
