// Multi-tier promotion uses the current highest unlocked tier of each separate barracks.
// The manifest is a reservation of existing virtual units, never a purchase or grant.
import type {State,Job,Resources} from './engine';
import type {Building} from './catalog';
import {PLAN_TROOPS,validPersonnelPlan,type PlanTroop,type TreatmentPlan} from './personnelPlan';
import {hospitalCapacity,treatmentQuote} from './hospital';
import {promotionTerms,trainingTier,troopTierView,hazmLevel,hazmQuote} from './realm';
import {camp,jobQueueBusy,modifiers,TROOP_BUILDING,troopBatchLimit,troopStats,troopWorkTerms,prerequisites,normalBuildingTerms} from './strategy';
export type PromotionSources=Record<string,number>;
export type ModernizationGroup={targetTier:number;units:PromotionSources};
export type ModernizationPlan=Partial<Record<PlanTroop,ModernizationGroup>>;
export type ReadinessTraining=Partial<Record<PlanTroop,{tier:number;amount:number}>>;
export function validReadinessPlan(groups:unknown,training:unknown,treatment:unknown){
 if(!map(groups)||!map(training)||!map(treatment))return false;
 if(Object.keys(groups).length&&!validModernizationPlan(groups))return false;
 if(Object.keys(treatment).length&&!validPersonnelPlan({},treatment))return false;
 if(!Object.entries(training).every(([t,r])=>PLAN_TROOPS.includes(t as PlanTroop)&&!Object.hasOwn(groups,t)&&map(r)&&Object.keys(r).length===2&&Object.hasOwn(r,'tier')&&Object.hasOwn(r,'amount')&&int(r.tier,1,10)&&int(r.amount,1,10000)))return false;
 return Object.keys(groups).length+Object.keys(training).length+Object.keys(treatment).length>0;
}
const resources=['wheat','iron','gold'] as const;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
const int=(v:unknown,min:number,max:number):v is number=>Number.isSafeInteger(v)&&Number(v)>=min&&Number(v)<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const sum=(u:PromotionSources)=>Object.values(u).reduce((a,n)=>a+n,0);
export function validPromotionSources(t:PlanTroop,target:number,raw:unknown):raw is PromotionSources{
 if(!map(raw)||!int(target,2,10)||!PLAN_TROOPS.includes(t))return false;
 const entries=Object.entries(raw);
 return entries.length>=1&&entries.length<=9&&entries.every(([key,n])=>{
  const [type,tier,...rest]=key.split(':');return !rest.length&&type===t&&/^[1-9]$/.test(tier??'')&&Number(tier)<target&&int(n,1,10000);
 })&&entries.reduce((a,[,n])=>a+Number(n),0)<=10000;
}
export function validModernizationPlan(raw:unknown):raw is ModernizationPlan{
 if(!map(raw))return false;
 const rows=Object.entries(raw);
 return rows.length>=1&&rows.length<=3&&rows.every(([t,g])=>PLAN_TROOPS.includes(t as PlanTroop)&&map(g)&&Object.keys(g).length===2&&Object.hasOwn(g,'targetTier')&&Object.hasOwn(g,'units')&&int(g.targetTier,2,10)&&validPromotionSources(t as PlanTroop,g.targetTier,g.units));
}
export function promotionSources(job:Job):PromotionSources{
 return job.promotionSources??(job.source?{[job.source]:job.amount}:{});
}
export function groupTerms(t:PlanTroop,target:number,units:PromotionSources){
 const cost=zero(),dest=troopStats(t,target);let durationMs=0,powerGain=0,attackGain=0,defenseGain=0,healthGain=0,loadGain=0;
 for(const [key,n] of Object.entries(units)){
  const tier=Number(key.split(':')[1]),q=promotionTerms(t,tier,target,n),src=troopStats(t,tier);
  for(const k of resources)cost[k]+=q.cost[k];durationMs+=q.durationMs;
  powerGain+=(dest.power-src.power)*n;attackGain+=(dest.attack-src.attack)*n;defenseGain+=(dest.defense-src.defense)*n;
  healthGain+=(dest.health-src.health)*n;loadGain+=(dest.load-src.load)*n;
 }
 return {count:sum(units),cost,durationMs,powerGain,attackGain,defenseGain,healthGain,loadGain};
}
export function checkModernizationJob(s:State,j:Job){
 if(!Object.hasOwn(j,'promotionSources'))return;
 const [type,tier]=j.target.split(':'),t=type as PlanTroop,target=Number(tier),u=j.promotionSources;
 if(j.kind!=='PROMOTE'||j.source!==undefined||!validPromotionSources(t,target,u)||Object.entries(u).some(([key])=>!s.troops[key])||
  sum(u)!==j.amount||j.amount>troopBatchLimit(s,t,'PROMOTE')||!troopTierView(s,t,target).unlocked)throw Error('PROMOTION_INTEGRITY');
 const q=groupTerms(t,target,u);
 if(resources.some(k=>q.cost[k]!==j.cost[k])||j.endsAtMs-j.startsAtMs>q.durationMs)throw Error('PROMOTION_INTEGRITY');
}
const affordable=(budget:Resources,c:Resources)=>Math.min(10000,...resources.map(k=>c[k]>0?Math.floor(budget[k]/c[k]):10000));
function proposal(s:State,t:PlanTroop,target:number,budget:Resources,limit:number):ModernizationGroup|null{
 if(target<=1||jobQueueBusy(s,'PROMOTE',t+':'+target))return null;
 const units:PromotionSources={};let remaining=limit;
 // Start with the nearest lower tiers; fixed deterministic order and shared virtual budget.
 for(let tier=target-1;tier>=1&&remaining>0;tier--){
  const key=t+':'+tier,c=promotionTerms(t,tier,target,1).cost,n=Math.min(remaining,s.troops[key]?.available??0,affordable(budget,c));
  if(n<=0)continue;units[key]=n;remaining-=n;for(const k of resources)budget[k]-=n*c[k];
 }
 return Object.keys(units).length?{targetTier:target,units}:null;
}
/** Read-only ordered dependency route for a normal-building gate. Never reserves
 * construction, research, medals or resources, and never advances the live state.
 * Return a short visible prefix plus full counts/costs to bound response size.
 */
export function normalDevelopmentRoute(s:State,building:Building,target:number){
 const levels={...s.buildings},cost=zero(),steps:{building:Building;level:number;cost:Resources;durationMs:number;research:number;medals:number}[]=[];
 let durationMs=0,medals=0,research=0;
 const active=s.jobs.find(j=>j.kind==='BUILD'||j.kind==='HAZM'||j.kind==='FORTIFICATION'||j.kind==='FORTIFICATION_REPAIR');
 if(active?.kind==='BUILD'){const key=active.target as Building;levels[key]=Math.min(30,levels[key]+1);}
 const add=(b:Building,level:number)=>{
  while(levels[b]<level){
   const next=levels[b]+1,req=prerequisites(b,next);
   // Every prerequisite goes to an earlier level, or the same-level castle.
   for(const [key,n] of Object.entries(req.buildings))add(key as Building,n);
   const q=normalBuildingTerms(b,levels[b]);levels[b]=next;
   for(const k of resources)cost[k]+=q.cost[k];durationMs+=q.durationMs;medals+=req.medals;research=Math.max(research,req.research);
   steps.push({building:b,level:next,...q,research:req.research,medals:req.medals});
  }
 };
 add(building,target);
 return {building,target,stepCount:steps.length,steps:steps.slice(0,5),cost,durationMs,constructionResearch:research,
  researchMissing:Math.max(0,research-s.research.CONSTRUCTION),medals,medalsMissing:Math.max(0,medals-s.inventory.DEVELOPMENT_MEDAL),
  active:active?{kind:active.kind,target:active.target,endsAtMs:active.endsAtMs}:null};
}
export function modernizationView(s:State,now:number){
 const budget={...s.resources},groups:ModernizationPlan={},space=camp(s,now).free,properties=modifiers(s,now).totals;
 const rows=PLAN_TROOPS.map(t=>{
  const building=TROOP_BUILDING[t],targetTier=trainingTier(s,t),limit=troopBatchLimit(s,t,'PROMOTE'),trainLimit=troopBatchLimit(s,t,'TRAIN');
  const busy=jobQueueBusy(s,'PROMOTE',t+':'+targetTier);
  const available=Array.from({length:targetTier-1},(_,i)=>({tier:i+1,count:s.troops[t+':'+(i+1)]?.available??0,wounded:s.troops[t+':'+(i+1)]?.wounded??0}));
  const independently=proposal(s,t,targetTier,{...s.resources},limit),shared=proposal(s,t,targetTier,budget,limit);
  if(shared)groups[t]=shared;
  const stats=troopStats(t,targetTier),train=troopWorkTerms(t,targetTier,1,false);
  const trainSpeed=properties.TRAIN+(t==='CAVALRY'?Math.min(100-properties.TRAIN,properties.CAVALRY):0);
  const trainMax=busy?0:Math.min(space,trainLimit,affordable(s.resources,train.cost));
  const training={limit:trainLimit,available:trainMax,unit:train,trainSpeed,effectiveMs:Math.ceil(train.durationMs*trainMax*100/(100+trainSpeed)/1000)*1000};
  const quote=independently?groupTerms(t,targetTier,independently.units):null;
  const nextTier=targetTier<10?troopTierView(s,t,targetTier+1):null;
  const development=nextTier?{normal:normalDevelopmentRoute(s,building,nextTier.requiredNormal),hazmRemaining:Math.max(0,nextTier.requiredHazm-hazmLevel(s,building)),nextHazm:nextTier.requiredHazm>0&&s.buildings[building]===30?hazmQuote(s,building):null}:null;
  return {troop:t,building,level:s.buildings[building],hazm:hazmLevel(s,building),targetTier,stats,busy,limit,available,
   totalAvailable:available.reduce((n,r)=>n+r.count,0),totalWounded:available.reduce((n,r)=>n+r.wounded,0),
   nextTier,development,training,proposal:independently,quote,
   effectiveMs:quote?Math.ceil(quote.durationMs*100/(100+properties.TRAIN)/1000)*1000:0};
 });
 const cost=zero();let count=0,powerGain=0,attackGain=0,defenseGain=0,healthGain=0,loadGain=0,durationMs=0;
 for(const t of PLAN_TROOPS){const g=groups[t];if(!g)continue;const q=groupTerms(t,g.targetTier,g.units);for(const k of resources)cost[k]+=q.cost[k];count+=q.count;powerGain+=q.powerGain;attackGain+=q.attackGain;defenseGain+=q.defenseGain;healthGain+=q.healthGain;loadGain+=q.loadGain;durationMs=Math.max(durationMs,Math.ceil(q.durationMs*100/(100+properties.TRAIN)/1000)*1000);}
 // A second, explicit optional plan prioritizes existing wounded, then modernization,
 // then training in unused barracks; it never exceeds the shared virtual budget/camp.
 const remaining={...s.resources},readinessGroups:ModernizationPlan={},training:ReadinessTraining={};
 const waiting=Object.values(s.troops).reduce((n,v)=>n+v.wounded,0);
 let treatment:TreatmentPlan={},totalWork=0,readyCount=0,promoteCount=0,trainCount=0,treatCount=0,finishMs=0,free=space;
 const charge=(cost:Resources)=>{for(const k of resources)remaining[k]-=cost[k];};
 const request=Math.min(waiting,hospitalCapacity(s),troopBatchLimit(s,'INFANTRY','HEAL'));
 if(request>0&&!jobQueueBusy(s,'HEAL_GROUP','HOSPITAL')){
  const q=treatmentQuote({...s,resources:remaining},'BALANCED',request,now);
  if(q.max>0){treatment=q.units;treatCount=q.max;charge(q.cost);totalWork+=q.max;readyCount+=q.max;finishMs=Math.max(finishMs,q.effectiveMs);}
 }
 for(const row of rows){
  const t=row.troop,g=proposal(s,t,row.targetTier,remaining,row.limit);
  if(g){readinessGroups[t]=g;const q=groupTerms(t,g.targetTier,g.units);promoteCount+=q.count;totalWork+=q.count;finishMs=Math.max(finishMs,Math.ceil(q.durationMs*100/(100+properties.TRAIN)/1000)*1000);}
 }
 for(const row of rows){
  const t=row.troop;if(row.busy||readinessGroups[t]||row.totalAvailable>0)continue;
  const q=row.training.unit,n=Math.min(free,row.training.limit,affordable(remaining,q.cost));
  if(n>0){training[t]={tier:row.targetTier,amount:n};charge(Object.fromEntries(resources.map(k=>[k,q.cost[k]*n])) as Resources);free-=n;trainCount+=n;totalWork+=n;readyCount+=n;finishMs=Math.max(finishMs,Math.ceil(q.durationMs*n*100/(100+row.training.trainSpeed)/1000)*1000);}
 }
 return {rows,combined:{groups,count,cost,powerGain,attackGain,defenseGain,healthGain,loadGain,durationMs},readiness:{groups:readinessGroups,training,treatment,totalWork,readyCount,promoteCount,trainCount,treatCount,cost:Object.fromEntries(resources.map(k=>[k,s.resources[k]-remaining[k]])),durationMs:finishMs,campAfter:free}};

}
