// Bounded private work orders for the three fictional barracks and the single hospital.
// All prices, unlocks, queue limits, and deadlines are resolved by the reducer.
import type {State,Job} from './engine';
import {trainingTier} from './realm';
export const PLAN_TROOPS=['INFANTRY','CAVALRY','ARCHER'] as const;
export type PlanTroop=typeof PLAN_TROOPS[number];
export type BarracksOrder={kind:'TRAIN'|'PROMOTE';tier:number;amount:number};
export type BarracksPlan=Partial<Record<PlanTroop,BarracksOrder>>;
export type TreatmentPlan=Record<string,number>;
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validPersonnelPlan(barracks:unknown,treatment:unknown):boolean{
 if(!map(barracks)||!map(treatment))return false;
 const orders=Object.entries(barracks),healing=Object.entries(treatment);
 if(orders.length>3||healing.length>40||orders.length+healing.length===0)return false;
 if(!orders.every(([k,v])=>PLAN_TROOPS.includes(k as PlanTroop)&&map(v)&&Object.keys(v).length===3&&['kind','tier','amount'].every(x=>Object.hasOwn(v,x))&&
  (v.kind==='TRAIN'||v.kind==='PROMOTE')&&integer(v.tier,1,v.kind==='PROMOTE'?9:10)&&integer(v.amount,1,10000)))return false;
 return healing.every(([k,v])=>/^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(k)&&integer(v,1,10000))&&healing.reduce((n,[,v])=>n+(v as number),0)<=10000;
}
export const personnelTarget=(s:State,t:PlanTroop)=>trainingTier(s,t);
// ':' is excluded from callable operation IDs, so child IDs cannot be another operation's ID.
// Keep hospital at the original ID to preserve existing alliance-help ticket contract.
const suffix:Record<PlanTroop,string>={INFANTRY:'I',CAVALRY:'C',ARCHER:'A'};
export const personnelChildId=(operationId:string,t:PlanTroop)=>operationId+':'+suffix[t];
export const validWorkJobId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&(v.length<=80||/^[A-Za-z0-9_-]{80}:[ICA]$/.test(v)||/^[A-Za-z0-9_-]{79}:[ICA]$/.test(v)||/^[A-Za-z0-9_-]{78,80}:D[0-9]$/.test(v)||/^[A-Za-z0-9_-]{78,80}:V[1-3]$/.test(v));
export function personnelPlanJobs(s:State,id:string):Job[]{
 const ids=new Set([id,...PLAN_TROOPS.map(t=>personnelChildId(id,t))]);
 return s.jobs.filter(j=>ids.has(j.id));
}
