import {deliveryDuration} from './heritage';
// Shared deterministic civic progression. All values are fictional resources, no payments.
// Accepted offers snapshot their rules, so a future catalog update cannot change earned rewards.
import type {State,Resources,Job} from './engine';
import type {Counter} from './activities';
import type {Item} from './catalog';
export type Gift={resources:Resources;items:Partial<Record<Item,number>>;hero?:number;shards?:number};
type Offer={id:string;version:number;castle:number;previous?:string;cost:Resources;durationMs:number;reward:Gift;repeatMs?:number};
type Milestone={target:number;reward:Gift};
type Campaign={id:string;version:number;castle:number;counter:Counter;milestones:Milestone[]};
const res=(wheat:number,iron:number,gold:number):Resources=>({wheat,iron,gold});
const gift=(w:number,i:number,g:number,items:Gift['items']={},hero?:number,shards?:number):Gift=>({resources:res(w,i,g),items,...(hero===undefined?{}:{hero,shards})});
export const OFFERS:readonly Offer[]=[
 {id:'GRAIN_ROAD',version:1,castle:2,cost:res(600,0,0),durationMs:180000,reward:gift(0,400,200,{HERO_XP_BOOK:1})},
 {id:'IRON_GUILD',version:1,castle:4,previous:'GRAIN_ROAD',cost:res(0,1200,0),durationMs:600000,reward:gift(1200,0,500,{FORGE_MATERIAL:1})},
 {id:'ARTISAN_FAIR',version:1,castle:6,previous:'GRAIN_ROAD',cost:res(2200,1600,0),durationMs:1800000,reward:gift(0,0,1800,{REFINE_MATERIAL:2})},
 {id:'SCHOLAR_CARAVAN',version:1,castle:9,previous:'IRON_GUILD',cost:res(5000,4000,1000),durationMs:3600000,reward:gift(1000,1000,3500,{HERO_XP_BOOK:5,DEVELOPMENT_MEDAL:1},4,8)},
 {id:'ROYAL_EXCHANGE',version:1,castle:14,previous:'ARTISAN_FAIR',cost:res(14000,12000,3000),durationMs:10800000,reward:gift(0,0,15000,{FORGE_MATERIAL:4,REFINE_MATERIAL:3,DEVELOPMENT_MEDAL:2})},
 {id:'CROWN_TREATY',version:1,castle:20,previous:'ROYAL_EXCHANGE',cost:res(40000,30000,15000),durationMs:21600000,reward:gift(10000,10000,40000,{DEVELOPMENT_MEDAL:4,HERO_XP_BOOK:10},9,25)},
 {id:'HARVEST_CARAVAN',version:1,castle:3,previous:'GRAIN_ROAD',cost:res(1200,0,0),durationMs:600000,repeatMs:21600000,reward:gift(0,650,300)},
 {id:'FOUNDRY_ORDER',version:1,castle:7,previous:'IRON_GUILD',cost:res(1400,1800,0),durationMs:1800000,repeatMs:43200000,reward:gift(0,0,1000,{FORGE_MATERIAL:1})},
 {id:'SCHOLAR_ORDER',version:1,castle:12,previous:'SCHOLAR_CARAVAN',cost:res(3000,2400,1500),durationMs:5400000,repeatMs:86400000,reward:gift(0,0,0,{HERO_XP_BOOK:3,REFINE_MATERIAL:1})},
 {id:'ROYAL_EXPORT',version:1,castle:22,previous:'CROWN_TREATY',cost:res(25000,22000,8000),durationMs:14400000,repeatMs:172800000,reward:gift(0,0,18000,{FORGE_MATERIAL:3,REFINE_MATERIAL:2})},
];
export const CAMPAIGNS:readonly Campaign[]=[
 {id:'BUILDERS',version:1,castle:2,counter:'build',milestones:[{target:3,reward:gift(500,500,200,{SPEED_BUILD_15M:1})},{target:10,reward:gift(1800,1500,500,{SPEED_BUILD_15M:2})},{target:25,reward:gift(4000,3000,1500,{DEVELOPMENT_MEDAL:1})}]},
 {id:'HARVEST',version:1,castle:2,counter:'collect',milestones:[{target:3000,reward:gift(500,400,200)},{target:15000,reward:gift(1500,1200,800,{VIP_1H:1})},{target:60000,reward:gift(5000,4000,2000,{FORGE_MATERIAL:2})}]},
 {id:'SCHOLARS',version:1,castle:4,counter:'research',milestones:[{target:2,reward:gift(800,600,300,{SPEED_RESEARCH_15M:1})},{target:6,reward:gift(2400,2000,1000,{REFINE_MATERIAL:2})},{target:15,reward:gift(8000,6500,2500,{DEVELOPMENT_MEDAL:2})}]},
 {id:'HERO_SCHOOL',version:1,castle:4,counter:'hero',milestones:[{target:3,reward:gift(500,500,300,{HERO_XP_BOOK:2},2,5)},{target:10,reward:gift(1500,1000,800,{HERO_XP_BOOK:4},3,10)},{target:25,reward:gift(5000,4000,2000,{HERO_XP_BOOK:8},7,20)}]},
 {id:'EXPLORERS',version:1,castle:6,counter:'explore',milestones:[{target:3,reward:gift(1000,800,400,{FORGE_MATERIAL:1})},{target:12,reward:gift(3000,2500,1200,{REFINE_MATERIAL:2})},{target:30,reward:gift(9000,8000,3000,{DEVELOPMENT_MEDAL:2},8,20)}]},
 {id:'CAMP_SCHOOL',version:1,castle:6,counter:'promote',milestones:[{target:100,reward:gift(1500,1000,400,{SPEED_PROMOTE_15M:1})},{target:500,reward:gift(4000,3000,1200,{SPEED_PROMOTE_15M:2})},{target:1500,reward:gift(12000,10000,4000,{DEVELOPMENT_MEDAL:2})}]},
];
type Delivery={offer:Offer;jobId:string;status:'ACTIVE'|'READY'|'CLAIMED';completed?:number;lastClaimMs?:number;prior?:{offer:Offer;jobId:string;completed:number;lastClaimMs:number}};
type Enrollment={campaign:Campaign;baseline:number;claimed:number[]};
export type Civic={deliveries:Record<string,Delivery>;enrollments:Record<string,Enrollment>};
const empty=():Civic=>({deliveries:{},enrollments:{}});
const get=(s:State)=>s.civic??empty();
const mutable=(s:State)=>s.civic??(s.civic=empty());
export const offerById=(id:unknown)=>OFFERS.find(o=>o.id===id);
export const campaignById=(id:unknown)=>CAMPAIGNS.find(o=>o.id===id);
const counter=(s:State,c:Counter)=>s.activities?.counts[c]??0;
const limit=(s:State)=>s.buildings.CASTLE>=14?2:1;
const activeCount=(s:State)=>Object.values(get(s).deliveries).filter(d=>d.status==='ACTIVE').length;
function requireRule(ok:unknown,msg:string):asserts ok{if(!ok)throw Error(msg);}
export function startDelivery(s:State,id:string,jobId:string,now:number):Job{
 const o=offerById(id),c=mutable(s);requireRule(o,'INVALID_OFFER');const prior=c.deliveries[id];requireRule(!prior||(prior.status==='CLAIMED'&&!!o.repeatMs),'OFFER_ALREADY_ACCEPTED');requireRule(!prior||now>=(prior.lastClaimMs??0)+(prior.offer.repeatMs??o.repeatMs??0),'DELIVERY_COOLDOWN');requireRule(s.buildings.CASTLE>=o.castle,'OFFER_LOCKED');requireRule(!o.previous||c.deliveries[o.previous]?.status==='CLAIMED','OFFER_PREVIOUS_REQUIRED');requireRule(activeCount(s)<limit(s),'DELIVERY_LIMIT');
 for(const k of ['wheat','iron','gold'] as const)requireRule(s.resources[k]>=o.cost[k],'INSUFFICIENT_RESOURCES');
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=o.cost[k];
 c.deliveries[id]={offer:structuredClone(o),jobId,status:'ACTIVE',...(prior?{completed:prior.completed??1,prior:{offer:structuredClone(prior.offer),jobId:prior.jobId,completed:prior.completed??1,lastClaimMs:prior.lastClaimMs??0}}:{})};
 return {id:jobId,kind:'CIVIC_DELIVERY',target:id,amount:1,startsAtMs:now,endsAtMs:now+deliveryDuration(s,o.durationMs),ruleset:s.ruleset,cost:structuredClone(o.cost)};
}
export function finishDelivery(s:State,j:Job){const d=get(s).deliveries[j.target];requireRule(d&&d.jobId===j.id&&d.status==='ACTIVE','DELIVERY_STATE');d.status='READY';}
export function cancelDelivery(s:State,id:string){const d=get(s).deliveries[id];requireRule(d?.status==='ACTIVE','DELIVERY_NOT_ACTIVE');const j=s.jobs.find(j=>j.id===d.jobId&&j.kind==='CIVIC_DELIVERY');requireRule(j,'DELIVERY_STATE');for(const k of ['wheat','iron','gold'] as const)requireRule(s.resources[k]+j.cost[k]<=1e12,'BALANCE_LIMIT');for(const k of ['wheat','iron','gold'] as const)s.resources[k]+=j.cost[k];s.jobs=s.jobs.filter(x=>x.id!==j.id);if(d.prior){const p=d.prior;get(s).deliveries[id]={...p,status:'CLAIMED'};}else delete get(s).deliveries[id];}
export function deliveryGift(s:State,id:string,now:number):Gift{const d=get(s).deliveries[id];requireRule(d?.status==='READY','DELIVERY_NOT_READY');d.status='CLAIMED';d.completed=(d.completed??0)+1;d.lastClaimMs=now;delete d.prior;return d.offer.reward;}
export function enroll(s:State,id:string){const c=campaignById(id);requireRule(c,'INVALID_CAMPAIGN');requireRule(s.buildings.CASTLE>=c.castle,'CAMPAIGN_LOCKED');const state=mutable(s);requireRule(!state.enrollments[id],'CAMPAIGN_ALREADY_STARTED');state.enrollments[id]={campaign:structuredClone(c),baseline:counter(s,c.counter),claimed:[]};}
export function campaignGift(s:State,id:string,tier:number):Gift{const e=get(s).enrollments[id];requireRule(e,'CAMPAIGN_NOT_STARTED');const m=e.campaign.milestones[tier-1];requireRule(m,'INVALID_TIER');requireRule(!e.claimed.includes(tier),'ALREADY_CLAIMED');requireRule(tier===1||e.claimed.includes(tier-1),'CAMPAIGN_PREVIOUS_REQUIRED');requireRule(counter(s,e.campaign.counter)-e.baseline>=m.target,'CAMPAIGN_NOT_READY');e.claimed.push(tier);return m.reward;}
export function civicView(s:State,now:number){const c=get(s);return {deliveryLimit:limit(s),activeDeliveries:activeCount(s),offers:[...OFFERS,...Object.values(c.deliveries).map(d=>d.offer).filter(o=>!offerById(o.id))].map(o=>{const d=c.deliveries[o.id],offer=d?.offer??o;const job=d&&s.jobs.find(j=>j.id===d.jobId&&j.kind==='CIVIC_DELIVERY');const nextAt=d?.status==='CLAIMED'&&offer.repeatMs?(d.lastClaimMs??0)+offer.repeatMs:0;const open=!d||(d.status==='CLAIMED'&&!!offer.repeatMs&&now>=nextAt);const blockers:string[]=[];if(!open)blockers.push(d?.status==='CLAIMED'&&offer.repeatMs?'COOLDOWN':'NOT_OPEN');if(s.buildings.CASTLE<o.castle)blockers.push('CASTLE');if(o.previous&&c.deliveries[o.previous]?.status!=='CLAIMED')blockers.push('PREVIOUS');if(activeCount(s)>=limit(s))blockers.push('QUEUE');for(const k of ['wheat','iron','gold'] as const)if(s.resources[k]<o.cost[k])blockers.push(k);return {...offer,effectiveDurationMs:job?job.endsAtMs-job.startsAtMs:deliveryDuration(s,offer.durationMs),blockers,affordable:['wheat','iron','gold'].every(k=>s.resources[k as keyof Resources]>=o.cost[k as keyof Resources]),status:open?'OPEN':d?.status==='CLAIMED'&&offer.repeatMs?'COOLDOWN':d?.status??'OPEN',completed:d?.completed??(d?.status==='CLAIMED'?1:0),nextAtMs:nextAt,eligible:open&&s.buildings.CASTLE>=o.castle&&(!o.previous||c.deliveries[o.previous]?.status==='CLAIMED')&&activeCount(s)<limit(s),endsAtMs:job?.endsAtMs??0};}),campaigns:[...CAMPAIGNS,...Object.values(c.enrollments).map(e=>e.campaign).filter(o=>!campaignById(o.id))].map(catalog=>{const e=c.enrollments[catalog.id],campaign=e?.campaign??catalog;const progress=e?Math.max(0,counter(s,campaign.counter)-e.baseline):0;return {...campaign,started:!!e,eligible:!e&&s.buildings.CASTLE>=campaign.castle,progress,milestones:campaign.milestones.map((m,i)=>({...m,tier:i+1,claimed:!!e?.claimed.includes(i+1),ready:!!e&&!e.claimed.includes(i+1)&&(i===0||e.claimed.includes(i))&&progress>=m.target}))};})};}

// Archive accepted definitions independently of the active offer list. Future versions must
// retain the old definitions rather than replacing them. These are snapshots, never client data.
const archivedOffers:readonly Offer[]=structuredClone(OFFERS);
const archivedCampaigns:readonly Campaign[]=structuredClone(CAMPAIGNS);
// Validate the V1 catalog snapshots and their accounting links without rewriting legacy saves.
// Future versions must register an archived definition before accepting their persisted records.
const civicMap=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const civicInt=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
function sameCatalog(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameCatalog(v,b[i]));
 if(!civicMap(a)||!civicMap(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.hasOwn(a,k)&&sameCatalog(a[k],b[k]));
}
export function checkCivic(s:State){
 const c=s.civic,jobs=s.jobs.filter(j=>j.kind==='CIVIC_DELIVERY'),ids=new Set<string>();
 const need=(ok:unknown):void=>{if(!ok)throw Error('CIVIC_INTEGRITY');};
 if(c===undefined){need(jobs.length===0);return;}
 requireRule(civicMap(c)&&Object.keys(c).length===2&&civicMap(c.deliveries)&&civicMap(c.enrollments),'CIVIC_INTEGRITY');
 need(Object.keys(c.deliveries).length<=archivedOffers.length&&Object.keys(c.enrollments).length<=archivedCampaigns.length);
 let active=0;
 for(const [id,d] of Object.entries(c.deliveries)){
  const o=archivedOffers.find(x=>x.id===id&&x.version===d?.offer?.version);requireRule(o&&civicMap(d)&&sameCatalog(d.offer,o)&&typeof d.jobId==='string'&&d.jobId.length>0&&d.jobId.length<=128&&!ids.has(d.jobId)&&['ACTIVE','READY','CLAIMED'].includes(d.status),'CIVIC_INTEGRITY');
  ids.add(d.jobId);need(s.buildings.CASTLE>=o.castle&&(!o.previous||c.deliveries[o.previous]?.status==='CLAIMED'));
  const completed=d.completed??(d.status==='CLAIMED'?1:0);need(civicInt(completed,0,o.repeatMs?Number.MAX_SAFE_INTEGER:1));
  const job=jobs.find(j=>j.id===d.jobId);
  if(d.status==='ACTIVE'){
   active++;requireRule(job&&job.target===id&&job.amount===1&&sameCatalog(job.cost,o.cost),'CIVIC_INTEGRITY');
   const ms=job.endsAtMs-job.startsAtMs;need(ms>=deliveryDuration(s,o.durationMs)&&ms<=o.durationMs&&ms%1000===0);
  }else need(!job);
  if(d.status==='CLAIMED'){
   need(completed>=1&&d.prior===undefined&&(d.lastClaimMs===undefined||civicInt(d.lastClaimMs)));
  }else{
   need(d.lastClaimMs===undefined);
   if(d.prior){
    const prior=d.prior;need(!!o.repeatMs&&sameCatalog(prior.offer,o)&&typeof prior.jobId==='string'&&prior.jobId.length>0&&prior.jobId!==d.jobId&&civicInt(prior.completed,1)&&prior.completed===completed&&civicInt(prior.lastClaimMs));
    if(job)need(job.startsAtMs>=prior.lastClaimMs+o.repeatMs!);
   }else need(completed===0);
  }
  // Logs are bounded: a retained completion must correspond, but older legitimate mail can outlive logs.
  const log=s.completionLog.find(j=>j.id===d.jobId);if(log)need(d.status!=='ACTIVE'&&log.kind==='CIVIC_DELIVERY'&&log.target===id&&(d.lastClaimMs===undefined||d.lastClaimMs>=log.atMs));
 }
 need(active===jobs.length&&active<=limit(s));
 for(const j of jobs)need(c.deliveries[j.target]?.jobId===j.id&&c.deliveries[j.target].status==='ACTIVE');
 for(const [id,e] of Object.entries(c.enrollments)){
  const campaign=archivedCampaigns.find(x=>x.id===id&&x.version===e?.campaign?.version);requireRule(campaign&&civicMap(e)&&sameCatalog(e.campaign,campaign)&&s.buildings.CASTLE>=campaign.castle&&civicInt(e.baseline,0,counter(s,campaign.counter))&&Array.isArray(e.claimed)&&e.claimed.length<=campaign.milestones.length,'CIVIC_INTEGRITY');
  for(const [i,tier] of e.claimed.entries())need(tier===i+1&&counter(s,campaign.counter)-e.baseline>=campaign.milestones[i].target);
 }
}
