// All units are fictional counters. One hospital queue; no unit is discarded by overflow.
import {palaceRecoveryView} from './palaceRecovery';
import type {State,Resources,Job} from './engine';
import type {Troop} from './catalog';
import {troopWorkTerms,troopStats,troopBatchLimit,jobQueueBusy,modifiers} from './strategy';
export const HOSPITAL_PRIORITIES=['FAST','ELITE','BALANCED'] as const;
export type HospitalPriority=typeof HOSPITAL_PRIORITIES[number];
export type TreatmentUnits=Record<string,number>;
const keys=['wheat','iron','gold'] as const;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
const count=(u:TreatmentUnits)=>Object.values(u).reduce((a,b)=>a+b,0);
const validKey=(v:string)=>/^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(v);
const integer=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
export const validHospitalPriority=(v:unknown):v is HospitalPriority=>HOSPITAL_PRIORITIES.includes(v as HospitalPriority);
export const hospitalCapacity=(s:State)=>500*s.buildings.HOSPITAL+75*s.buildings.HOSPITAL**2+5000*(s.hazm?.HOSPITAL??0);
export const healingJob=(j:Job)=>j.kind==='HEAL'||j.kind==='HEAL_GROUP';
export function treatmentTerms(units:TreatmentUnits){
 const cost=zero();let durationMs=0;
 for(const [key,n] of Object.entries(units)){
  const [type,tier]=key.split(':'),q=troopWorkTerms(type as Troop,Number(tier),n,true);
  for(const k of keys)cost[k]+=q.cost[k];durationMs+=q.durationMs;
 }
 return {cost,durationMs};
}
export function treatmentQuote(s:State,priority:HospitalPriority,requested:number,now:number){
 if(!validHospitalPriority(priority)||!integer(requested,1,10000))throw Error('INVALID_TREATMENT');
 const rows=Object.entries(s.troops).filter(([k,v])=>validKey(k)&&v.wounded>0).map(([key,v])=>{
  const [t,l]=key.split(':'),tier=Number(l),q=troopWorkTerms(t as Troop,tier,1,true);
  return {key,tier,count:v.wounded,unit:q.cost,ms:q.durationMs,power:troopStats(t as Troop,tier).power};
 });
 // FAST minimizes treatment time; ELITE recovers highest power per unit; BALANCED rotates equally through stacks.
 rows.sort((a,b)=>(priority==='FAST'?a.ms-b.ms:priority==='ELITE'?b.power-a.power:0)||a.key.localeCompare(b.key));
 const limit=Math.min(hospitalCapacity(s),troopBatchLimit(s,'INFANTRY','HEAL')),stock=rows.reduce((n,r)=>n+r.count,0);
 const cap=Math.min(requested,limit,stock),budget={...s.resources},units:TreatmentUnits={};let n=0;
 const take=(r:typeof rows[number],maximum:number)=>{
  const affordable=Math.min(...keys.map(k=>r.unit[k]?Math.floor(budget[k]/r.unit[k]):10000));
  const amount=Math.min(maximum,r.count-(units[r.key]??0),affordable,cap-n);
  if(amount<=0)return 0;units[r.key]=(units[r.key]??0)+amount;n+=amount;for(const k of keys)budget[k]-=amount*r.unit[k];return amount;
 };
 if(priority==='BALANCED'){
  // Bounded by requested <=10k; no unbounded work on malformed/legacy long queues.
  while(n<cap){let moved=0;for(const r of rows){moved+=take(r,1);if(n===cap)break;}if(!moved)break;}
 }else for(const r of rows){take(r,cap-n);if(n===cap)break;}
 const terms=treatmentTerms(units),blockers:string[]=[];
 if(jobQueueBusy(s,'HEAL_GROUP','HOSPITAL'))blockers.push('QUEUE_BUSY');
 if(!stock)blockers.push('NOT_ENOUGH_WOUNDED');
 if(requested>limit)blockers.push('CAPACITY');
 if(n<requested&&stock>=requested&&requested<=limit)blockers.push('INSUFFICIENT_RESOURCES');
 if(n<requested&&stock<requested)blockers.push('NOT_ENOUGH_WOUNDED');
 return {priority,requested,limit,stock,max:n,units,...terms,effectiveMs:Math.max(1000,Math.ceil(terms.durationMs*100/(100+modifiers(s,now).totals.HEAL)/1000)*1000),eligible:n===requested&&!blockers.length,blockers};
}
export function hospitalView(s:State,now:number){
 const waiting=Object.values(s.troops).reduce((n,t)=>n+t.wounded,0),active=s.jobs.find(healingJob)??null,healing=active?.amount??0,capacity=hospitalCapacity(s);
 const admitted=Math.min(waiting,Math.max(0,capacity-healing)),limit=Math.min(waiting,troopBatchLimit(s,'INFANTRY','HEAL'),capacity);
 const options=limit>0?HOSPITAL_PRIORITIES.map(p=>{
  const q=treatmentQuote(s,p,limit,now);return q.max>0&&q.max!==limit?treatmentQuote(s,p,q.max,now):q;
 }):[];
 const duty=s.palaceDuty,care=duty?palaceRecoveryView(duty,duty.units,duty.endsAtMs,now):null;
 const palaceIncoming=care&&care.phase==='CONFIRMED'?care.wounded:0;
 const incoming=palaceIncoming+[...([s.cityMarch,...(s.extraCityMarches??[]),s.rallyDuty,s.supportDuty].filter(t=>t?.returnAtMs!=null))].reduce((n,t)=>n+count(t!.wounded),0);
 const palaceArrival=care&&care.phase==='CONFIRMED'&&care.wounded>0?{returnAtMs:care.returnAtMs,units:care.woundedUnits,count:care.wounded,...treatmentTerms(care.woundedUnits)}:null;
 // Snapshot pressure only: future treatment/upgrade orders may change available space.
 const overflowIfArrivedNow=Math.max(0,waiting+healing+incoming-capacity);
 return {capacity,admitted,overflow:waiting-admitted,waiting,healing,incoming,palaceIncoming,palaceArrival,overflowIfArrivedNow,active,limit:troopBatchLimit(s,'INFANTRY','HEAL'),options};
}
export function checkTreatmentJob(s:State,j:Job){
 if(j.kind!=='HEAL_GROUP'){if(j.treatment!==undefined)throw Error('TREATMENT_INTEGRITY');return;}
 const u=j.treatment;
 if(!u||typeof u!=='object'||Array.isArray(u)||Object.keys(u).length<1||Object.keys(u).length>40||Object.entries(u).some(([k,n])=>!validKey(k)||!s.troops[k]||!integer(n,1,10000))||count(u)!==j.amount||j.amount>troopBatchLimit(s,'INFANTRY','HEAL')||j.amount>hospitalCapacity(s)||j.target!=='HOSPITAL'||j.source!==undefined)throw Error('TREATMENT_INTEGRITY');
 const q=treatmentTerms(u);if(keys.some(k=>q.cost[k]!==j.cost[k])||j.endsAtMs-j.startsAtMs>q.durationMs)throw Error('TREATMENT_INTEGRITY');
}
