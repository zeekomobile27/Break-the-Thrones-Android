// Optional daily world activities, separate from weekly narrative.
// Only successful authoritative economy actions count; opening a screen,
// local estimates, starter grants, buys and failed/replayed actions never do.
import {DomainError} from './allocation.mjs';
export const DAILY_ACTION='claim_daily_task';
export const DAILY_VERSION=1;
export const RESIDENT_DELIVERY_REPUTATION=2;
const DAY=86400000;
const task=(goal,reputation)=>Object.freeze({goal,reputation});
export const DAILY_TASKS=Object.freeze({
 grain:task(25,1),materials:task(30,2),surplus:task(1,1)
});
const keys=Object.keys(DAILY_TASKS);
const fail=(code,message)=>{throw new DomainError(code,message);};
const int=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export const validTask=id=>typeof id==='string'&&Object.hasOwn(DAILY_TASKS,id);
export function validateDailyRequest(raw){
 if(!validTask(raw.task)||!int(raw.dailyVersion,1,1000)||!int(raw.dailyDay))fail('invalid-argument','DAILY_REQUEST_INVALID');
}
function dayOf(nowMs){
 if(!int(nowMs))fail('internal','DAILY_CLOCK_INVALID');
 return Math.floor(nowMs/DAY);
}
function fresh(day,reputation=0){
 return {day,reputation,progress:Object.fromEntries(keys.map(k=>[k,0])),claimed:[]};
}
function readState(p,nowMs){
 const day=dayOf(nowMs),d=p.dailyLifeV1;
 if(d===undefined)return {day,state:fresh(day),backward:false};
 if(!d||!int(d.day)||!int(d.reputation)||!d.progress||typeof d.progress!=='object'||Array.isArray(d.progress)||
   Object.keys(d.progress).length!==keys.length||keys.some(k=>!int(d.progress[k],0,DAILY_TASKS[k].goal))||
   !Array.isArray(d.claimed)||d.claimed.length>keys.length||new Set(d.claimed).size!==d.claimed.length||
   d.claimed.some(k=>!validTask(k)||d.progress[k]!==DAILY_TASKS[k].goal)||
   d.claimed.reduce((total,k)=>total+DAILY_TASKS[k].reputation,0)>d.reputation)
  fail('failed-precondition','DAILY_STATE_INVALID');
 if(d.day>day)return {day:d.day,state:{day:d.day,reputation:d.reputation,progress:{...d.progress},claimed:[...d.claimed]},backward:true};
 return {day,state:d.day===day?{day,reputation:d.reputation,progress:{...d.progress},claimed:[...d.claimed]}:fresh(day,d.reputation),backward:false};
}
export function projectDaily(p,nowMs){
 const {day,state,backward}=readState(p,nowMs);
 return {version:DAILY_VERSION,day,available:p.homeTier>=1&&!backward,reputation:state.reputation,
  tasks:Object.fromEntries(keys.map(k=>[k,{goal:DAILY_TASKS[k].goal,rewardReputation:DAILY_TASKS[k].reputation,progress:state.progress[k],claimed:state.claimed.includes(k)}]))};
}
export function recordDaily(p,action,details,nowMs){
 if(p.homeTier<1||!details)return p;
 let key=null,amount=0;
 if(action==='collect_production'&&int(details.amount,1,1000)){
  if(details.resource==='wheat')key='grain';
  else if(['wood','stone','marble'].includes(details.resource))key='materials';
  amount=details.amount;
 }else if(action==='market_sell'&&['wheat','wood','stone','marble'].includes(details.good)&&int(details.quantity,1,1000)){
  key='surplus';amount=1;
 }
 if(!key)return p;
 const {state,backward}=readState(p,nowMs);
 if(backward)return p; // don't fail real production/exchange for clock recovery
 const next=Math.min(DAILY_TASKS[key].goal,state.progress[key]+amount);
 if(next===state.progress[key])return p;
 state.progress[key]=next;
 return {...p,dailyLifeV1:state};
}
export function mutateDaily(p,raw,nowMs){
 validateDailyRequest(raw);
 if(raw.action!==DAILY_ACTION)fail('invalid-argument','DAILY_REQUEST_INVALID');
 if(raw.dailyVersion!==DAILY_VERSION)fail('failed-precondition','DAILY_CATALOG_CHANGED');
 const {day,state,backward}=readState(p,nowMs);
 if(p.homeTier<1||backward)fail('failed-precondition','DAILY_UNAVAILABLE');
 if(raw.dailyDay!==day)fail('failed-precondition','DAILY_DAY_CHANGED');
 if(state.claimed.includes(raw.task))fail('failed-precondition','DAILY_ALREADY_CLAIMED');
 const def=DAILY_TASKS[raw.task];
 if(state.progress[raw.task]<def.goal)fail('failed-precondition','DAILY_GOAL_REQUIRED');
 if(!int(state.reputation+def.reputation))fail('resource-exhausted','RESOURCE_LIMIT');
 state.claimed.push(raw.task);
 state.reputation+=def.reputation;
 return {next:{...p,dailyLifeV1:state},details:{task:raw.task,day,version:DAILY_VERSION,reputation:def.reputation}};
}
export function dailyReceipt(raw,details){
 // Persist and validate the original claim date/version/reward. A replay
 // after midnight remains a receipt for the old day and never awards again.
 if(!details||details.task!==raw.task||details.day!==raw.dailyDay||details.version!==raw.dailyVersion||!int(details.reputation,1,100))
  fail('failed-precondition','DAILY_RECEIPT_INVALID');
 return {task:details.task,day:details.day,version:details.version,reputation:details.reputation};
}

// Internal-only trusted resident delivery credit. The resident contract module
// invokes this after validating and debiting the exact server quote; this is
// never a callable action or client-controlled reward.
export function creditResidentDeliveryReputation(p,nowMs){
 const {state,backward}=readState(p,nowMs);
 if(p.homeTier<1||backward)fail('failed-precondition','DAILY_UNAVAILABLE');
 if(!int(state.reputation+RESIDENT_DELIVERY_REPUTATION))fail('resource-exhausted','RESOURCE_LIMIT');
 state.reputation+=RESIDENT_DELIVERY_REPUTATION;
 return {...p,dailyLifeV1:state};
}
