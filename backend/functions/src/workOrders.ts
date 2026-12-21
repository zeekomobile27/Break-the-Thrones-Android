// Private city work desk: bounded, read-only proposals and atomic use of owned
// virtual speedups. Dates, prices, and reservations always come from the engine.
import type {State,Job,Resources} from './engine';
import {ITEMS,type Item} from './catalog';
import {supportsSpeedup,speedupMatches} from './strategy';
import {validWorkJobId} from './personnelPlan';
import {promotionSources,validPromotionSources} from './modernization';

const keys=['wheat','iron','gold'] as const;
const SPEED_ITEMS=(Object.keys(ITEMS) as Item[]).filter(k=>k.startsWith('SPEED_'));
const specific=(k:string)=>/^SPEED_(BUILD|TRAIN|PROMOTE|HEAL|RESEARCH)_/.test(k);
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>Number.isSafeInteger(v)&&Number(v)>=min&&Number(v)<=max;
export type SpeedOrder={jobId:string;endsAtMs:number;items:Partial<Record<Item,number>>};
export const MAX_SPEED_ORDERS=16;
export const MAX_SPEED_ITEMS=1000;
export function validSpeedPlan(raw:unknown):raw is SpeedOrder[]{
 if(!Array.isArray(raw)||raw.length<1||raw.length>MAX_SPEED_ORDERS)return false;
 const seen=new Set<string>();
 return raw.every(r=>{
  if(!map(r)||Object.keys(r).length!==3||!validWorkJobId(r.jobId)||seen.has(r.jobId)||!int(r.endsAtMs)||!map(r.items))return false;
  seen.add(r.jobId);
  const items=Object.entries(r.items);
  return items.length>=1&&items.length<=SPEED_ITEMS.length&&items.every(([k,n])=>SPEED_ITEMS.includes(k as Item)&&int(n,1,MAX_SPEED_ITEMS))&&items.reduce((a,[,n])=>a+Number(n),0)<=MAX_SPEED_ITEMS;
 });
}
export function validCancelPlan(raw:unknown):raw is {jobId:string;endsAtMs:number}[]{
 return Array.isArray(raw)&&raw.length>=1&&raw.length<=MAX_SPEED_ORDERS&&new Set(raw.map(r=>r?.jobId)).size===raw.length&&raw.every(r=>map(r)&&Object.keys(r).length===2&&validWorkJobId(r.jobId)&&int(r.endsAtMs));
}
export function canCancel(kind:Job['kind']){return supportsSpeedup(kind);}
export function refundFor(j:Job):Resources{return {wheat:Math.floor(j.cost.wheat/2),iron:Math.floor(j.cost.iron/2),gold:Math.floor(j.cost.gold/2)};}
function orderMs(r:SpeedOrder){return Object.entries(r.items).reduce((n,[k,v])=>n+ITEMS[k as Item]*v!,0);}
export function speedPlanQuote(s:State,orders:SpeedOrder[],now:number){
 const used:Partial<Record<Item,number>>={};
 const rows=orders.map(r=>{
  const j=s.jobs.find(j=>j.id===r.jobId);
  if(!j||j.endsAtMs<=now||j.endsAtMs!==r.endsAtMs)throw Error('WORK_ORDER_CHANGED');
  if(!supportsSpeedup(j.kind))throw Error('EXPEDITION_SPEEDUP_UNSUPPORTED');
  for(const [key,n] of Object.entries(r.items)){
   const k=key as Item;
   if(!speedupMatches(j.kind,k))throw Error('SPEEDUP_KIND_MISMATCH');
   used[k]=(used[k]??0)+n!;
   if(used[k]!>s.inventory[k])throw Error('ITEM_NOT_OWNED');
  }
  const remaining=j.endsAtMs-now,allocated=orderMs(r),effectiveMs=Math.min(remaining,allocated),wastedMs=allocated-effectiveMs;
  // At most one final rounding item. Never consume a redundant whole item.
  if(wastedMs>=Math.min(...Object.keys(r.items).map(k=>ITEMS[k as Item])))throw Error('SPEEDUP_EXCESS');
  return {jobId:j.id,kind:j.kind,target:j.target,amount:j.amount,items:r.items,endsAtMs:j.endsAtMs,newEndsAtMs:j.endsAtMs-effectiveMs,effectiveMs,wastedMs,finishes:effectiveMs===remaining};
 });
 return {rows,used,effectiveMs:rows.reduce((a,r)=>a+r.effectiveMs,0),wastedMs:rows.reduce((a,r)=>a+r.wastedMs,0),completed:rows.filter(r=>r.finishes).length};
}
// Greedy bounded suggestion. Specialized tools first to preserve flexible tools.
// A shared no-rounding plan cannot waste a unit of time; user may choose a
// single-job finish proposal that explicitly quotes possible final rounding.
function suggest(j:Job,stock:State['inventory'],now:number,finish:boolean):SpeedOrder|null{
 if(!supportsSpeedup(j.kind)||j.endsAtMs<=now)return null;
 const order:SpeedOrder={jobId:j.id,endsAtMs:j.endsAtMs,items:{}};
 const candidates=SPEED_ITEMS.filter(k=>speedupMatches(j.kind,k)).sort((a,b)=>Number(specific(b))-Number(specific(a))||ITEMS[b]-ITEMS[a]||a.localeCompare(b));
 let left=j.endsAtMs-now,budget=MAX_SPEED_ITEMS;
 for(const k of candidates){
  const n=Math.min(stock[k],Math.floor(left/ITEMS[k]),budget);
  if(n>0){order.items[k]=n;stock[k]-=n;budget-=n;left-=n*ITEMS[k];}
 }
 if(finish&&left>0&&budget>0){
  const smallest=candidates.filter(k=>stock[k]>0&&ITEMS[k]>=left).sort((a,b)=>ITEMS[a]-ITEMS[b]||Number(specific(b))-Number(specific(a))||a.localeCompare(b))[0];
  if(smallest){
   // If this item would make a previously chosen whole item redundant,
   // leave the finish suggestion unavailable instead of hiding the waste.
   const waste=ITEMS[smallest]-left;
   if(Object.keys(order.items).every(k=>ITEMS[k as Item]>waste)){order.items[smallest]=(order.items[smallest]??0)+1;stock[smallest]--;left=0;}
  }
 }
 if(finish&&left>0)return null;
 return Object.keys(order.items).length?order:null;
}
export type WorkReceipt={id:string;kind:Job['kind'];target:string;amount:number;startsAtMs:number;atMs:number;status:'COMPLETE'|'CANCELLED';cost:Resources;refund:Resources;units?:Record<string,number>};
const personnel=(kind:Job['kind'])=>['TRAIN','PROMOTE','HEAL','HEAL_GROUP'].includes(kind);
function unitsFor(j:Job):Record<string,number>|undefined{
 if(j.kind==='PROMOTE')return promotionSources(j);
 if(j.kind==='HEAL_GROUP')return j.treatment;
 if(j.kind==='TRAIN'||j.kind==='HEAL')return {[j.target]:j.amount};
 return undefined;
}
export function recordWork(s:State,j:Job,atMs:number,status:WorkReceipt['status']){
 if(!supportsSpeedup(j.kind))return;
 const units=unitsFor(j),receipt:WorkReceipt={id:j.id,kind:j.kind,target:j.target,amount:j.amount,startsAtMs:j.startsAtMs,atMs,status,cost:{...j.cost},refund:status==='CANCELLED'?refundFor(j):{wheat:0,iron:0,gold:0},...(units?{units:{...units}}:{})};
 s.workHistory=[...(s.workHistory??[]).filter(r=>r.id!==j.id),receipt].slice(-48);
}
const unitKey=(k:string)=>/^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(k);
export function validWorkHistory(s:State):boolean{
 if(s.workHistory===undefined)return true;
 if(!Array.isArray(s.workHistory)||s.workHistory.length>48)return false;
 const seen=new Set<string>(),kinds=['FORTIFICATION_REPAIR','FORTIFICATION','HAZM','BUILD','TRAIN','PROMOTE','HEAL','HEAL_GROUP','HERO','WEAPON','RESEARCH','ACADEMY','HERITAGE','LOGISTICS'];
 return s.workHistory.every(r=>{
  if(!map(r)||!validWorkJobId(r.id)||seen.has(r.id)||!kinds.includes(r.kind)||typeof r.target!=='string'||r.target.length<1||r.target.length>96||!int(r.amount,1)||!int(r.startsAtMs)||!int(r.atMs,r.startsAtMs,s.production.atMs)||!['COMPLETE','CANCELLED'].includes(r.status))return false;
  seen.add(r.id);
  if(!map(r.cost)||!map(r.refund)||Object.keys(r.cost).length!==3||Object.keys(r.refund).length!==3||!keys.every(k=>int(r.cost[k],0,1e12)&&r.refund[k]===(r.status==='COMPLETE'?0:Math.floor(r.cost[k]/2))))return false;
  if(Object.keys(r).length!==(personnel(r.kind)?10:9))return false;
  if(!personnel(r.kind))return r.units===undefined;
  if(!int(r.amount,1,10000)||!map(r.units)||Object.keys(r.units).length<1||Object.keys(r.units).length>40||!Object.entries(r.units).every(([k,n])=>unitKey(k)&&int(n,1,10000))||Object.values(r.units).reduce((n,v)=>n+v,0)!==r.amount)return false;
  if(r.kind==='PROMOTE'){const [type,tier]=r.target.split(':');return unitKey(r.target)&&validPromotionSources(type as any,Number(tier),r.units);}
  if(r.kind==='HEAL_GROUP')return r.target==='HOSPITAL';
  return unitKey(r.target)&&Object.keys(r.units).length===1&&r.units[r.target]===r.amount;
 });
}
export function workOrdersView(s:State,now:number){
 const time=Math.max(now,s.production.atMs),jobs=s.jobs.filter(j=>j.endsAtMs>time).sort((a,b)=>a.endsAtMs-b.endsAtMs||a.id.localeCompare(b.id)),stock={...s.inventory};
 const orders:SpeedOrder[]=[];
 // Earliest deadline first, shared inventory, no tool rounded past deadline.
 for(const j of jobs){if(orders.length===MAX_SPEED_ORDERS)break;const p=suggest(j,stock,time,false);if(p)orders.push(p);}
 const rows=jobs.map(j=>{
  const one=suggest(j,{...s.inventory},time,false),finish=suggest(j,{...s.inventory},time,true);
  return {id:j.id,kind:j.kind,target:j.target,amount:j.amount,startsAtMs:j.startsAtMs,endsAtMs:j.endsAtMs,remainingMs:j.endsAtMs-time,
   cost:j.cost,refundable:canCancel(j.kind)?refundFor(j):null,units:unitsFor(j)??null,
   noWaste:one?{orders:[one],...speedPlanQuote(s,[one],time)}:null,
   finish:finish?{orders:[finish],...speedPlanQuote(s,[finish],time)}:null};
 });
 const horizons=[1,6,24].map(hours=>{
  const until=time+hours*3600000,due=jobs.filter(j=>j.endsAtMs<=until);
  return {hours,atMs:until,orders:due.length,trained:due.filter(j=>j.kind==='TRAIN').reduce((n,j)=>n+j.amount,0),promoted:due.filter(j=>j.kind==='PROMOTE').reduce((n,j)=>n+j.amount,0),healed:due.filter(j=>j.kind==='HEAL'||j.kind==='HEAL_GROUP').reduce((n,j)=>n+j.amount,0)};
 });
 return {atMs:time,rows,horizons,shared:orders.length?{orders,...speedPlanQuote(s,orders,time)}:null,history:[...(s.workHistory??[])].reverse()};
}
