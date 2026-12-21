// Private logistics planning. The selected cargo is nominal; only actual credited cargo counts at return.
import type {Resources,State} from './engine';
import {activeExpeditions,caravanCapacity,caravanMode,visibleNodes,visibleResource,playerResourceSite,distance,CHUNK_SIZE,CHUNK_COUNT,type CaravanMode,type ResourceNode} from './world';
import {homeLevel,routeRange} from './logistics';
export const CARAVAN_PLAN_LIMIT=3;
export const CARAVAN_SITE_PER_RESOURCE=4;
const KEYS=['wheat','iron','gold'] as const;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export type CaravanOrder={nodeId:string;mode:CaravanMode};
export function validCaravanPlan(raw:unknown):raw is CaravanOrder[]{
 return Array.isArray(raw)&&raw.length>=1&&raw.length<=CARAVAN_PLAN_LIMIT&&raw.every(o=>map(o)&&Object.keys(o).length===2&&Object.hasOwn(o,'nodeId')&&Object.hasOwn(o,'mode')&&
  typeof o.nodeId==='string'&&/^\d{1,2}_\d{1,2}_[0-2]$/.test(o.nodeId)&&caravanMode(o.mode))&&new Set(raw.map(o=>o.nodeId)).size===raw.length;
}
// A colon cannot appear in a callable operation ID. Children retain independent deadlines and cancellation.
export const caravanChildId=(id:string,index:number)=>id+':V'+(index+1);
export function caravanPlanView(s:State){
 const fleet=activeExpeditions(s),capacity=caravanCapacity(s),occupied=new Set(fleet.map(e=>e.nodeId));
 const base={joined:!!s.home,revision:s.revision,capacity,active:fleet.length,free:capacity-fleet.length};
 if(!s.home)return {...base,sites:[]};
 const h=s.home,range=routeRange(homeLevel(s));
 const min=(v:number)=>Math.max(0,Math.floor((v-range)/CHUNK_SIZE));
 const max=(v:number)=>Math.min(CHUNK_COUNT-1,Math.floor((v+range)/CHUNK_SIZE));
 const nodes:ResourceNode[]=[];
 for(let cy=min(h.y);cy<=max(h.y);cy++)for(let cx=min(h.x);cx<=max(h.x);cx++)
  for(const n of visibleNodes(cx,cy))if(!occupied.has(n.id)&&distance(h,n)<=range)nodes.push(n);
 // Bounded, deterministic nearest-first suggestions per resource. All other visible sites remain
 // accessible from the ordinary world map and the same batch reducer.
 nodes.sort((a,b)=>distance(h,a)-distance(h,b)||a.y-b.y||a.x-b.x);
 const sites=KEYS.flatMap(k=>nodes.filter(n=>n.resource===k).slice(0,CARAVAN_SITE_PER_RESOURCE)).map(n=>playerResourceSite(s,n));
 return {...base,sites};
}
export function caravanPlanPreview(s:State,id:string,orders:CaravanOrder[]){
 const cost=zero(),cargo=zero();
 const trips=orders.map((o,i)=>{
  const e=activeExpeditions(s).find(e=>e.id===caravanChildId(id,i)),j=s.jobs.find(j=>j.id===caravanChildId(id,i));
  if(!e||!j||e.nodeId!==o.nodeId||e.mode!==o.mode||!visibleResource(e.nodeId))throw Error('CARAVAN_PLAN_INTEGRITY');
  for(const k of KEYS)cost[k]+=j.cost[k];
  cargo[e.resource]+=e.amount;
  return {...e,cost:j.cost};
 });
 return {trips,cost,cargo,balanceAfter:{...s.resources},latestReturnAtMs:Math.max(...trips.map(t=>t.endsAtMs)),fleet:caravanCapacity(s),active:activeExpeditions(s).length};
}
