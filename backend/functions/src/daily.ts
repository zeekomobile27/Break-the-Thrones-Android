// Daily civic commissions. Earned virtual rewards carry forward; no streak or missed-day penalty.
import type {Activities,Counter} from './activities';
import type {Gift} from './civic';
const DAY=86400000;
const reward=(wheat:number,iron:number,gold:number,items:Gift['items']={}):Gift=>({resources:{wheat,iron,gold},items});
type Task={counter:Counter;target:number;reward:Gift};
export const DAILY={
 BUILD_1:{counter:'build',target:1,reward:reward(250,200,80,{SPEED_5M:1})},
 COLLECT_1500:{counter:'collect',target:1500,reward:reward(200,200,100)},
 TRAIN_25:{counter:'train',target:25,reward:reward(300,200,100)},
 RESEARCH_1:{counter:'research',target:1,reward:reward(250,200,100)},
 EXPLORE_1:{counter:'explore',target:1,reward:reward(150,150,100)},
 HERO_1:{counter:'hero',target:1,reward:reward(150,100,150,{HERO_XP_BOOK:1})},
} as const satisfies Record<string,Task>;
export type DailyId=keyof typeof DAILY;
type Counts=Partial<Record<DailyId,number>>;
export type DailyLedger={day:number;progress:Counts;earned:Counts;claimed:Counts};
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const ids=Object.keys(DAILY) as DailyId[];
export const dailyId=(raw:unknown):raw is DailyId=>typeof raw==='string'&&Object.hasOwn(DAILY,raw);
export const dayId=(now:number)=>Math.floor(now/DAY);
function at(a:Activities,now:number):DailyLedger{
 const day=dayId(now),d=a.daily;
 return !d?{day,progress:{},earned:{},claimed:{}}:day>d.day?{day,progress:{},earned:{...d.earned},claimed:{...d.claimed}}:d;
}
export function recordDaily(a:Activities,counter:Counter,amount:number,now:number){
 const keys=ids.filter(id=>DAILY[id].counter===counter);if(!keys.length||amount<=0)return;
 const d=at(a,now);if(dayId(now)!==d.day)return;
 for(const id of keys){const old=d.progress[id]??0,target=DAILY[id].target,v=Math.min(target,old+amount);d.progress[id]=v;
  if(old<target&&v===target){const n=(d.earned[id]??0)+1;if(!int(n))throw Error('DAILY_LEDGER_INTEGRITY');d.earned[id]=n;}}
 a.daily=d;
}
export function dailyView(a:Activities,now:number){
 const d=at(a,now);
 const tasks=ids.map(id=>({id,...DAILY[id],progress:d.progress[id]??0,earned:d.earned[id]??0,claimed:d.claimed[id]??0,available:(d.earned[id]??0)-(d.claimed[id]??0),claimNumber:(d.claimed[id]??0)+1}));
 return {day:d.day,endsAtMs:(d.day+1)*DAY,tasks,available:tasks.reduce((n,t)=>n+t.available,0)};
}
export function dailyGift(a:Activities,raw:unknown,ordinal:number):Gift{
 if(!dailyId(raw))throw Error('INVALID_DAILY_TASK');const d=a.daily,claimed=d?.claimed[raw]??0,earned=d?.earned[raw]??0;
 if(!d||earned<=claimed)throw Error('DAILY_REWARD_UNAVAILABLE');
 if(!int(ordinal,1)||ordinal!==claimed+1)throw Error('DAILY_CLAIM_CHANGED');
 d.claimed[raw]=ordinal;return structuredClone(DAILY[raw].reward);
}
export function checkDaily(raw:unknown,lifetime?:Activities['counts']){
 if(raw===undefined)return;
 if(!map(raw)||!int(raw.day)||!map(raw.progress)||!map(raw.earned)||!map(raw.claimed))throw Error('DAILY_LEDGER_INTEGRITY');
 const {progress,earned,claimed}=raw;
 for(const [k,v] of Object.entries(progress))if(!dailyId(k)||!int(v,0,DAILY[k].target))throw Error('DAILY_LEDGER_INTEGRITY');
 for(const ledger of [earned,claimed])for(const [k,v] of Object.entries(ledger))if(!dailyId(k)||!int(v,0,Number(raw.day)+1))throw Error('DAILY_LEDGER_INTEGRITY');
 for(const id of ids){const e=Number(earned[id]??0),c=Number(claimed[id]??0);if(c>e||(progress[id]===DAILY[id].target&&e===0))throw Error('DAILY_LEDGER_INTEGRITY');if(lifetime){const total=lifetime[DAILY[id].counter]??0,target=DAILY[id].target,p=Number(progress[id]??0);if(e>Math.floor(total/target)||p>total||(p<target&&p>total-e*target))throw Error('DAILY_LEDGER_INTEGRITY');}}
}
