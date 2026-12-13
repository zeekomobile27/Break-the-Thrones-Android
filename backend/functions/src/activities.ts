// Permanent, non-expiring goals: no streaks or forfeiture, fixed virtual rewards.
export const GOALS={BUILD_3:{counter:'build',target:3,resources:{wheat:1000,iron:750,gold:300},item:'SPEED_BUILD_15M',count:1},TRAIN_100:{counter:'train',target:100,resources:{wheat:1200,iron:800,gold:400},item:'SPEED_TRAIN_15M',count:1},PROMOTE_50:{counter:'promote',target:50,resources:{wheat:1500,iron:1000,gold:500},item:'HERO_XP_BOOK',count:2},RESEARCH_3:{counter:'research',target:3,resources:{wheat:1500,iron:1200,gold:500},item:'REFINE_MATERIAL',count:1},EXPLORE_3:{counter:'explore',target:3,resources:{wheat:900,iron:900,gold:600},item:'FORGE_MATERIAL',count:1},HERO_3:{counter:'hero',target:3,resources:{wheat:500,iron:500,gold:800},item:'HERO_XP_BOOK',count:3},COLLECT_3000:{counter:'collect',target:3000,resources:{wheat:600,iron:600,gold:300},item:'VIP_1H',count:1}} as const;
export type Goal=keyof typeof GOALS;
export type Counter=typeof GOALS[Goal]['counter'];
export type Activities={counts:Partial<Record<Counter,number>>;claimed:Goal[]};
export function freshActivities():Activities{return {counts:{},claimed:[]};}
export function count(a:Activities,key:Counter,n:number){a.counts[key]=Math.min(Number.MAX_SAFE_INTEGER,(a.counts[key]??0)+n);}
export function goals(a:Activities){return Object.entries(GOALS).map(([id,g])=>({id,...g,progress:a.counts[g.counter]??0,claimed:a.claimed.includes(id as Goal)}));}
