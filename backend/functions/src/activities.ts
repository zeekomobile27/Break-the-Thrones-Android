import {recordCharter,type CharterActive,type CharterHonors} from './allianceCharters';
import {recordOccasion,type OccasionLedger} from './occasions';
import {recordDaily,type DailyLedger} from './daily';
import {recordSeason,type SeasonLedger} from './season';
// Permanent, non-expiring goals: no streaks or forfeiture, fixed virtual rewards.
export const GOALS={TRIAL_3:{counter:'trial',target:3,resources:{wheat:1500,iron:1000,gold:500},item:'FORGE_MATERIAL',count:1},TRIAL_6:{counter:'trial',target:6,resources:{wheat:6000,iron:4000,gold:2000},item:'REFINE_MATERIAL',count:2},TRIAL_12:{counter:'trial',target:12,resources:{wheat:25000,iron:20000,gold:8000},item:'DEVELOPMENT_MEDAL',count:3},BUILD_3:{counter:'build',target:3,resources:{wheat:1000,iron:750,gold:300},item:'SPEED_BUILD_15M',count:1},TRAIN_100:{counter:'train',target:100,resources:{wheat:1200,iron:800,gold:400},item:'SPEED_TRAIN_15M',count:1},PROMOTE_50:{counter:'promote',target:50,resources:{wheat:1500,iron:1000,gold:500},item:'HERO_XP_BOOK',count:2},RESEARCH_3:{counter:'research',target:3,resources:{wheat:1500,iron:1200,gold:500},item:'REFINE_MATERIAL',count:1},EXPLORE_3:{counter:'explore',target:3,resources:{wheat:900,iron:900,gold:600},item:'FORGE_MATERIAL',count:1},HERO_3:{counter:'hero',target:3,resources:{wheat:500,iron:500,gold:800},item:'HERO_XP_BOOK',count:3},COLLECT_3000:{counter:'collect',target:3000,resources:{wheat:600,iron:600,gold:300},item:'VIP_1H',count:1},
BUILD_15:{counter:'build',target:15,resources:{wheat:3000,iron:2400,gold:900},item:'SPEED_BUILD_15M',count:2},
BUILD_50:{counter:'build',target:50,resources:{wheat:12000,iron:10000,gold:3000},item:'DEVELOPMENT_MEDAL',count:1},
TRAIN_500:{counter:'train',target:500,resources:{wheat:3000,iron:2200,gold:800},item:'SPEED_TRAIN_15M',count:2},
TRAIN_2500:{counter:'train',target:2500,resources:{wheat:10000,iron:8000,gold:2500},item:'SPEED_TRAIN_15M',count:4},
PROMOTE_300:{counter:'promote',target:300,resources:{wheat:3500,iron:2500,gold:900},item:'SPEED_PROMOTE_15M',count:2},
PROMOTE_1500:{counter:'promote',target:1500,resources:{wheat:12000,iron:9000,gold:3000},item:'DEVELOPMENT_MEDAL',count:1},
RESEARCH_12:{counter:'research',target:12,resources:{wheat:3500,iron:2800,gold:1000},item:'SPEED_RESEARCH_15M',count:2},
RESEARCH_30:{counter:'research',target:30,resources:{wheat:10000,iron:8000,gold:3000},item:'REFINE_MATERIAL',count:3},
EXPLORE_15:{counter:'explore',target:15,resources:{wheat:3000,iron:3000,gold:1500},item:'FORGE_MATERIAL',count:2},
EXPLORE_40:{counter:'explore',target:40,resources:{wheat:9000,iron:9000,gold:4000},item:'FORGE_MATERIAL',count:4},
HERO_10:{counter:'hero',target:10,resources:{wheat:2000,iron:2000,gold:1500},item:'HERO_XP_BOOK',count:4},
HERO_30:{counter:'hero',target:30,resources:{wheat:6000,iron:6000,gold:3500},item:'HERO_XP_BOOK',count:8},
COLLECT_20000:{counter:'collect',target:20000,resources:{wheat:1800,iron:1800,gold:800},item:'SPEED_30M',count:1},
COLLECT_100000:{counter:'collect',target:100000,resources:{wheat:6000,iron:6000,gold:2500},item:'VIP_1H',count:2}
} as const;
export type Goal=keyof typeof GOALS;
export type Counter=typeof GOALS[Goal]['counter'];
export type Activities={counts:Partial<Record<Counter,number>>;claimed:Goal[];weekly?:Weekly;season?:SeasonLedger;daily?:DailyLedger;occasions?:OccasionLedger;allianceCharter?:CharterActive;charterHonors?:CharterHonors};
// Monday UTC; completed weekly rewards remain claimable without an expiry.
export const WEEK_MS=604800000;
export const weekId=(ms:number)=>Math.floor((ms+259200000)/WEEK_MS);
export const WEEKLY={BUILD_3:{counter:'build',target:3,resources:{wheat:500,iron:500,gold:150},item:'SPEED_BUILD_15M',count:1},TRAIN_100:{counter:'train',target:100,resources:{wheat:500,iron:300,gold:150},item:'SPEED_TRAIN_15M',count:1},RESEARCH_3:{counter:'research',target:3,resources:{wheat:500,iron:400,gold:200},item:'REFINE_MATERIAL',count:1},EXPLORE_3:{counter:'explore',target:3,resources:{wheat:300,iron:300,gold:200},item:'FORGE_MATERIAL',count:1}} as const;
export type WeeklyGoal=keyof typeof WEEKLY;
type Weekly={week:number;counts:Partial<Record<Counter,number>>;earned:Partial<Record<WeeklyGoal,number>>;claimed:Partial<Record<WeeklyGoal,number>>};
export function weeklyAt(a:Activities,now:number):Weekly {const week=weekId(now),w=a.weekly;if(!w)return {week,counts:{},earned:{},claimed:{}};return week>w.week?{week,counts:{},earned:w.earned,claimed:w.claimed}:w;}
export function weeklyGoals(a:Activities,now:number){const w=weeklyAt(a,now);return {week:w.week,endsAtMs:(w.week+1)*WEEK_MS-259200000,goals:Object.entries(WEEKLY).map(([id,g])=>({...g,id,progress:w.counts[g.counter]??0,available:(w.earned[id as WeeklyGoal]??0)-(w.claimed[id as WeeklyGoal]??0)}))};}
export function recordWeekly(a:Activities,key:Counter,n:number,now:number){const w=a.weekly=weeklyAt(a,now);if(weekId(now)!==w.week)return;const old=w.counts[key]??0;const next=Math.min(Number.MAX_SAFE_INTEGER,old+n);w.counts[key]=next;for(const [id,g] of Object.entries(WEEKLY)){if(g.counter===key&&old<g.target&&next>=g.target){const k=id as WeeklyGoal;w.earned[k]=(w.earned[k]??0)+1;}}}

export function freshActivities():Activities{return {counts:{},claimed:[]};}
export function count(a:Activities,key:Counter,n:number,now?:number){a.counts[key]=Math.min(Number.MAX_SAFE_INTEGER,(a.counts[key]??0)+n);if(now!==undefined){recordWeekly(a,key,n,now);recordSeason(a,key,n,now);recordDaily(a,key,n,now);recordOccasion(a,key,n,now);recordCharter(a,key,n,now);}}
export function goals(a:Activities){return Object.entries(GOALS).map(([id,g])=>({id,...g,progress:a.counts[g.counter]??0,claimed:a.claimed.includes(id as Goal)}));}
