// Private, server-authoritative production. No scheduled work or per-minute writes:
// a receipt projects whole elapsed minutes and writes the result only alongside
// an explicit transaction. A worker is a permanent in-game hire, never paid money.
import {DomainError} from './allocation.mjs';
const fail=(code,message)=>{throw new DomainError(code,message);};
const minuteMs=60_000;
const site=(resource,capacity,unitsPerMinute)=>Object.freeze({resource,capacity,unitsPerMinute});
export const PRODUCTION_CATALOG=Object.freeze({
 hireGold:30,
 maxWorkers:5,
 sites:Object.freeze({
  farm:site('wheat',100,5),
  marble:site('marble',30,1),
  mine:site('gold',60,2),
  wood:site('wood',120,4),
  stone:site('stone',90,3)
 })
});
const siteIds=Object.keys(PRODUCTION_CATALOG.sites);
const actionsWithSite=Object.freeze(['assign_worker','unassign_worker','start_production','stop_production','collect_production']);
export const PRODUCTION_ACTIONS=Object.freeze(['hire_worker',...actionsWithSite]);
export const productionHasSite=action=>actionsWithSite.includes(action);
export const validProductionSite=id=>typeof id==='string'&&Object.hasOwn(PRODUCTION_CATALOG.sites,id);
const unlocked=p=>p.homeTier>=1;
const units=(p,id)=>PRODUCTION_CATALOG.sites[id].unitsPerMinute+(id==='farm'?p.farmTier:0);
const countAssigned=prod=>siteIds.reduce((sum,id)=>sum+prod.sites[id].workers,0);
const intRange=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const validWheat=p=>p.resources.wheat===undefined||intRange(p.resources.wheat,0,Number.MAX_SAFE_INTEGER);
const stateError=()=>fail('failed-precondition','PRODUCTION_STATE_INVALID');

// The caller only obtains nowMs from the server process; tests can inject a
// clock through strategyAction's non-request options. Reject invalid clocks.
export function productionClock(nowMs){
 if(!intRange(nowMs,0,Number.MAX_SAFE_INTEGER))fail('internal','PRODUCTION_CLOCK_INVALID');
 return nowMs;
}
function blankProduction(nowMs){
 return {hiredWorkers:0,sites:Object.fromEntries(siteIds.map(id=>[id,{workers:0,active:false,stock:0,lastAtMs:nowMs}]))};
}
function productionState(p,nowMs){
 if(!validWheat(p))stateError();
 // Old schema-2 records have no production data. Project defaults without
 // writing them to Firestore on entry or snapshot.
 if(p.production===undefined)return blankProduction(nowMs);
 const prod=p.production;
 if(!prod||!intRange(prod.hiredWorkers,0,PRODUCTION_CATALOG.maxWorkers)||!prod.sites||typeof prod.sites!=='object'||Array.isArray(prod.sites)||Object.keys(prod.sites).length!==siteIds.length)stateError();
 const next={hiredWorkers:prod.hiredWorkers,sites:{}};
 for(const id of siteIds){
  const row=prod.sites[id],def=PRODUCTION_CATALOG.sites[id];
  if(!row||!intRange(row.workers,0,1)||typeof row.active!=='boolean'||(row.active&&(!row.workers||!unlocked(p)))||!intRange(row.stock,0,def.capacity)||!intRange(row.lastAtMs,0,Number.MAX_SAFE_INTEGER))stateError();
  next.sites[id]={workers:row.workers,active:row.active,stock:row.stock,lastAtMs:row.lastAtMs};
 }
 if(countAssigned(next)>next.hiredWorkers)stateError();
 return next;
}
export function settleProduction(p,nowMs){
 const next=productionState(p,productionClock(nowMs));
 for(const id of siteIds){
  const row=next.sites[id],capacity=PRODUCTION_CATALOG.sites[id].capacity;
  if(!row.active)continue;
  const elapsed=Math.max(0,nowMs-row.lastAtMs);
  const elapsedMinutes=Math.floor(elapsed/minuteMs);
  if(row.stock>=capacity){
   // Nothing accumulates beyond storage capacity, including fractional time.
   row.lastAtMs=Math.max(row.lastAtMs,nowMs);
   continue;
  }
  if(!elapsedMinutes)continue;
  const rate=units(p,id);
  const added=Math.min(capacity-row.stock,Math.min(elapsedMinutes,Math.ceil(capacity/rate))*rate);
  row.stock+=added;
  if(row.stock>=capacity)row.lastAtMs=Math.max(row.lastAtMs,nowMs);
  else row.lastAtMs+=elapsedMinutes*minuteMs; // preserve partial minutes
 }
 return next;
}
export function projectProduction(p,nowMs){
 const prod=settleProduction(p,nowMs);
 return {
  hiredWorkers:prod.hiredWorkers,
  availableWorkers:prod.hiredWorkers-countAssigned(prod),
  sites:Object.fromEntries(siteIds.map(id=>{
   const row=prod.sites[id],d=PRODUCTION_CATALOG.sites[id];
   return [id,{resource:d.resource,workers:row.workers,active:row.active,stock:row.stock,capacity:d.capacity,unitsPerMinute:units(p,id),unlocked:unlocked(p),nextTickAtMs:row.active&&row.stock<d.capacity?row.lastAtMs+minuteMs:null}];
  }))
 };
}
// Called only after strategyAction verifies account, membership, revision and
// replay identity. Returns an isolated next state plus an optional claim receipt.
export function mutateProduction(p,raw,nowMs){
 const prod=settleProduction(p,nowMs),next={...p,resources:{...p.resources},production:prod};
 if(raw.action==='hire_worker'){
  if(prod.hiredWorkers>=PRODUCTION_CATALOG.maxWorkers)fail('resource-exhausted','WORKER_LIMIT');
  if(next.resources.gold<PRODUCTION_CATALOG.hireGold)fail('resource-exhausted','RESOURCES_INSUFFICIENT');
  next.resources.gold-=PRODUCTION_CATALOG.hireGold;prod.hiredWorkers++;
  return {next};
 }
 if(!validProductionSite(raw.site))fail('invalid-argument','PRODUCTION_SITE_INVALID');
 if(!unlocked(p))fail('failed-precondition','PRODUCTION_SITE_LOCKED');
 const row=prod.sites[raw.site];
 const checkpoint=()=>{row.lastAtMs=Math.max(row.lastAtMs,nowMs);};
 switch(raw.action){
 case 'assign_worker':
  if(row.workers!==0)fail('failed-precondition','WORKER_ALREADY_ASSIGNED');
  if(countAssigned(prod)>=prod.hiredWorkers)fail('resource-exhausted','NO_AVAILABLE_WORKERS');
  row.workers=1;checkpoint();break;
 case 'unassign_worker':
  if(!row.workers)fail('failed-precondition','WORKER_REQUIRED');
  row.workers=0;row.active=false;checkpoint();break;
 case 'start_production':
  if(!row.workers)fail('failed-precondition','WORKER_REQUIRED');
  if(row.active)fail('failed-precondition','PRODUCTION_ALREADY_ACTIVE');
  row.active=true;checkpoint();break;
 case 'stop_production':
  if(!row.active)fail('failed-precondition','PRODUCTION_NOT_ACTIVE');
  row.active=false;checkpoint();break;
 case 'collect_production': {
  const amount=row.stock,resource=PRODUCTION_CATALOG.sites[raw.site].resource;
  if(amount===0)fail('failed-precondition','PRODUCTION_EMPTY');
  const balance=(next.resources[resource]??0)+amount;
  if(!intRange(balance,0,Number.MAX_SAFE_INTEGER))fail('resource-exhausted','RESOURCE_LIMIT');
  next.resources[resource]=balance;
  row.stock=0;
  return {next,details:{resource,amount}};
 }
 default:fail('invalid-argument','ACTION_INVALID');
 }
 return {next};
}
