// One player-authorized plan of independent personal queues. No automatic future
// execution, pricing, grants, or account mutation is defined in this module.
import type {Action,Resources,State,Job} from './engine';
import {BUILDINGS,type Building} from './catalog';
import {normalBuildingTerms,prerequisites} from './strategy';
export const DEVELOPMENT_GROUPS=['CONSTRUCTION','RESEARCH','HERITAGE','LOGISTICS','INFANTRY','CAVALRY','ARCHER','HOSPITAL','HERO','WEAPON'] as const;
export type DevelopmentGroup=typeof DEVELOPMENT_GROUPS[number];
export function developmentGroup(a:unknown):DevelopmentGroup|null{
 if(!a||typeof a!=='object'||Array.isArray(a))return null;
 const o=a as Action;
 switch(o.type){
  case 'UPGRADE_BUILDING':case 'UPGRADE_HAZM':case 'UPGRADE_FORTIFICATION':case 'REPAIR_FORTIFICATION':return 'CONSTRUCTION';
  case 'RESEARCH':case 'STUDY_ACADEMY':return 'RESEARCH';
  case 'BUILD_HERITAGE':return 'HERITAGE';
  case 'UPGRADE_LOGISTICS_STATION':return 'LOGISTICS';
  case 'TRAIN':case 'PROMOTE':return ['INFANTRY','CAVALRY','ARCHER'].includes(o.troop as string)?o.troop as DevelopmentGroup:null;
  case 'HEAL':case 'HEAL_GROUP':return 'HOSPITAL';
  case 'UPGRADE_HERO':return 'HERO';
  case 'UPGRADE_WEAPON':return 'WEAPON';
  default:return null;
 }
}
export function validDevelopmentPlan(raw:unknown):raw is Action[]{
 if(!Array.isArray(raw)||raw.length<1||raw.length>DEVELOPMENT_GROUPS.length)return false;
 const groups=raw.map(developmentGroup);
 return groups.every(g=>g!==null)&&new Set(groups).size===groups.length;
}
export const developmentChildId=(id:string,i:number)=>id+':D'+i;
export function developmentJobs(s:State,id:string,orders:Action[]):Job[]{
 return orders.map((_,i)=>s.jobs.find(j=>j.id===developmentChildId(id,i))).filter((j):j is Job=>!!j);
}
const keys=['wheat','iron','gold'] as const;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
type Terms={cost:Resources;durationMs:number};
type Step={kind:'BUILD'|'RESEARCH';target:string;from:number;to:number;status:'RUNNING'|'REQUIRED';endsAtMs:number|null;cost:Resources;medals:number;baseDurationMs:number;action:Action};
// Expands the actual prerequisite graph for the next normal castle level, not
// a hard-coded upgrade list. Planned levels are a disposable graph cursor.
export function castleRoadmap(s:State,researchTerms:(level:number)=>Terms){
 const current=s.buildings.CASTLE,target=current<30?current+1:null,steps:Step[]=[],levels={...s.buildings};let research=s.research.CONSTRUCTION;
 const baseCost=zero();let medals=0,baseWorkMs=0;
 function append(step:Step){
  steps.push(step);
  if(step.status==='REQUIRED'){for(const k of keys)baseCost[k]+=step.cost[k];medals+=step.medals;baseWorkMs+=step.baseDurationMs;}
 }
 const buildingOrder=new Set<string>();
 function requireBuilding(b:Building,needed:number){
  while(levels[b]<needed){
   const from=levels[b],to=from+1,tag=b+':'+to;
   if(buildingOrder.has(tag)||steps.length>300)throw Error('DEVELOPMENT_GRAPH_INTEGRITY');
   buildingOrder.add(tag);
   const req=prerequisites(b,to);
   for(const [dep,n] of Object.entries(req.buildings))requireBuilding(dep as Building,n);
   requireResearch(req.research);
   const running=from===s.buildings[b]?s.jobs.find(j=>j.kind==='BUILD'&&j.target===b):undefined;
   const q=normalBuildingTerms(b,from);
   append({kind:'BUILD',target:b,from,to,status:running?'RUNNING':'REQUIRED',endsAtMs:running?.endsAtMs??null,
    cost:running?zero():q.cost,medals:running?0:req.medals,baseDurationMs:running?0:q.durationMs,action:{type:'UPGRADE_BUILDING',building:b}});
   levels[b]=to;buildingOrder.delete(tag);
  }
 }
 function requireResearch(needed:number){
  while(research<needed){
   const from=research,to=from+1,tag='RESEARCH:'+to;
   if(buildingOrder.has(tag))throw Error('DEVELOPMENT_GRAPH_INTEGRITY');
   buildingOrder.add(tag);requireBuilding('CASTLE',to);
   const running=from===s.research.CONSTRUCTION?s.jobs.find(j=>j.kind==='RESEARCH'&&j.target==='CONSTRUCTION'):undefined,q=researchTerms(from);
   append({kind:'RESEARCH',target:'CONSTRUCTION',from,to,status:running?'RUNNING':'REQUIRED',endsAtMs:running?.endsAtMs??null,
    cost:running?zero():q.cost,medals:0,baseDurationMs:running?0:q.durationMs,action:{type:'RESEARCH',branch:'CONSTRUCTION'}});
   research=to;buildingOrder.delete(tag);
  }
 }
 if(target!==null)requireBuilding('CASTLE',target);
 const direct=target===null?[]:Object.entries(prerequisites('CASTLE',target).buildings).map(([building,required])=>({building,required,current:s.buildings[building as Building]}));
 const missing=Object.fromEntries(keys.map(k=>[k,Math.max(0,baseCost[k]-s.resources[k])]));
 return {current,target,steps,direct,remainingCost:baseCost,missing,medals,missingMedals:Math.max(0,medals-s.inventory.DEVELOPMENT_MEDAL),baseWorkMs,
  requiredResearch:target===null?0:prerequisites('CASTLE',target).research,currentResearch:s.research.CONSTRUCTION,
  constructionBusy:!!s.jobs.find(j=>['BUILD','HAZM','FORTIFICATION','FORTIFICATION_REPAIR'].includes(j.kind)),
  researchBusy:!!s.jobs.find(j=>['RESEARCH','ACADEMY'].includes(j.kind))};
}
