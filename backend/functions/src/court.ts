import {charterHonors} from './allianceCharters';
import {occasionView,occasionHonors} from './occasions';
import {dailyView} from './daily';
import {TRIALS,trials} from './trials';
import {localProvince,provinceView} from './provinces';
import {seasonView} from './season';
import {charterView} from './charters';
import {basicHeritageTotal} from './heritage';
import type {State, Action} from './engine';
import type {Gift} from './civic';
import {civicView} from './civic';
import {freshActivities,goals,weeklyGoals} from './activities';
import {royalChapters} from './royal';
import {MILESTONES} from './rewards';
import {adventureState} from './adventures';

// One source of truth: no duplicate reward balances or parallel grant path.
export type Entitlement={id:string;group:string;subject:string;tier?:number;available:number;reward:Gift;action:Action};
const empty=()=>({wheat:0,iron:0,gold:0});
export function courtRewards(s:State,now:number){
 const rows:Entitlement[]=[];
 for(const c of charterView(s).entries)if(c.ready)rows.push({id:'charter:'+c.id,group:'CHARTER',subject:c.id,available:1,reward:c.reward,action:{type:'CLAIM_CHARTER',charter:c.id}});
 const a=s.activities??freshActivities();
 for(const task of dailyView(a,now).tasks)if(task.available>0)rows.push({id:'daily:'+task.id,group:'DAILY',subject:task.id,available:task.available,reward:task.reward,action:{type:'CLAIM_DAILY',task:task.id,claimNumber:task.claimNumber}});
 for(const stage of TRIALS)if(trials(s).earned[stage.id]&&!trials(s).earned[stage.id].claimed)rows.push({id:'banner:'+stage.id,group:'BANNER',subject:stage.id,available:1,reward:stage.reward,action:{type:'CLAIM_BANNER_TRIAL',stage:stage.id}});
 if(s.home&&s.sharedRealmPoints===undefined&&s.province?.mode==='PERSONAL'){
  const l=localProvince(s)!;
  for(const w of provinceView(s,l,now).works)for(const t of w.stages)if(t.canClaim)rows.push({id:'province:'+w.id+':'+t.tier,group:'PROVINCE',subject:w.id,tier:t.tier,available:1,reward:t.reward,action:{type:'CLAIM_LOCAL_PROVINCE',work:w.id,tier:t.tier}});
 }

 for(const g of goals(a))if(!g.claimed&&g.progress>=g.target)rows.push({id:'goal:'+g.id,group:'GOAL',subject:g.id,available:1,reward:{resources:g.resources,items:{[g.item]:g.count}},action:{type:'CLAIM_GOAL',goal:g.id}});
 for(const g of weeklyGoals(a,now).goals)if(g.available>0)rows.push({id:'weekly:'+g.id,group:'WEEKLY',subject:g.id,available:g.available,reward:{resources:g.resources,items:{[g.item]:g.count}},action:{type:'CLAIM_WEEKLY',goal:g.id}});
 for(const [id,m] of Object.entries(MILESTONES))if(s.buildings.CASTLE>=m.castle&&!(s.claimedMilestones??[]).includes(id as keyof typeof MILESTONES))rows.push({id:'castle:'+id,group:'CASTLE',subject:id,available:1,reward:{resources:empty(),items:{[m.item]:m.count},hero:m.hero,shards:m.shards},action:{type:'CLAIM_MILESTONE',milestone:id}});
 for(const c of royalChapters(s))if(c.ready)rows.push({id:'chapter:'+c.id,group:'CHAPTER',subject:c.id,available:1,reward:{resources:c.resources,items:c.items,hero:c.hero,shards:c.shards},action:{type:'CLAIM_ROYAL_CHAPTER',chapter:c.id}});
 for(const reward of seasonView(s,now).rewards)if(reward.available>0)rows.push({id:"season:"+reward.route+":"+reward.tier,group:"SEASON",subject:reward.route,tier:reward.tier,available:reward.available,reward:reward.reward,action:{type:"CLAIM_SEASON",season:reward.route,tier:reward.tier,claimNumber:reward.claimNumber}});
 for(const r of occasionView(s,now,[]).rewards)if(r.available>0)rows.push({id:"occasion:"+r.template+":"+r.tier,group:"OCCASION",subject:r.template,tier:r.tier,available:r.available,reward:r.reward,action:{type:"CLAIM_OCCASION",template:r.template,tier:r.tier,claimNumber:r.claimNumber}});
 const civic=civicView(s,now);
 for(const o of civic.offers)if(o.status==='READY')rows.push({id:'trade:'+o.id,group:'TRADE',subject:o.id,available:1,reward:o.reward,action:{type:'CLAIM_DELIVERY',offer:o.id}});
 for(const c of civic.campaigns)for(const m of c.milestones)if(m.ready)rows.push({id:'campaign:'+c.id+':'+m.tier,group:'CAMPAIGN',subject:c.id,tier:m.tier,available:1,reward:m.reward,action:{type:'CLAIM_CAMPAIGN',campaign:c.id,tier:m.tier}});
 for(const m of adventureState(s).mail)if(!m.claimed)rows.push({id:'letter:'+m.id,group:'LETTER',subject:m.site,available:1,reward:m.reward,action:{type:'CLAIM_ROYAL_LETTER',site:m.site}});
 return {entries:rows,count:rows.reduce((n,r)=>n+r.available,0)};
}

// An explicit set of earned entitlements, never a client-supplied grant.
// A bounded count allows old weekly/daily backlogs without unbounded processing.
export const REWARD_CLAIM_LIMIT=24;
export type RewardClaim={id:string;count:number};
export function validRewardClaims(raw:unknown):raw is RewardClaim[]{
 if(!Array.isArray(raw)||raw.length<1||raw.length>REWARD_CLAIM_LIMIT)return false;
 const seen=new Set<string>();let total=0;
 for(const row of raw){
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==2||!Object.hasOwn(row,'id')||!Object.hasOwn(row,'count')||typeof row.id!=='string'||!(/^[a-z]+:[A-Za-z0-9_:-]{1,120}$/).test(row.id)||!Number.isSafeInteger(row.count)||row.count<1||row.count>REWARD_CLAIM_LIMIT||seen.has(row.id))return false;
  seen.add(row.id);total+=row.count;if(total>REWARD_CLAIM_LIMIT)return false;
 }
 return true;
}
export function rewardClaimPlan(s:State,claims:RewardClaim[],now:number){
 if(!validRewardClaims(claims))return null;
 const entries=new Map(courtRewards(s,now).entries.map(r=>[r.id,r]));
 const rows=[];
 for(const c of claims){const r=entries.get(c.id);if(!r||r.available<c.count)return null;
  const {id,group,subject,tier,reward}=r;
  rows.push({id,group,subject,...(tier===undefined?{}:{tier}),count:c.count,reward});
 }
 return {totalClaims:claims.reduce((n,r)=>n+r.count,0),rows};
}

// Titles are earned only through permanent progression; cosmetic, no paid advantage.
export const TITLES=[
 {id:'FOUNDER',metric:'CASTLE',target:2}, {id:'ARCHITECT',metric:'BUILD',target:25},
 {id:'SCHOLAR',metric:'RESEARCH',target:20}, {id:'MERCHANT',metric:'DELIVERY',target:10},
 {id:'EXPLORER',metric:'EXPLORE',target:20}, {id:'PATRON',metric:'HERO',target:20},
 {id:'CIVIC_STEWARD',metric:'HERITAGE',target:14}, {id:'ACADEMIC',metric:'ACADEMY',target:25},
 {id:'CURATOR',metric:'SKINS',target:3}, {id:'CHRONICLER',metric:'CHAPTERS',target:6},
 {id:'SOVEREIGN',metric:'CASTLE',target:30}, {id:'LEGACY',metric:'CHAPTERS',target:9},
 {id:'ROYAL_HOST',metric:'OCCASION_STAGES',target:9},{id:'FESTIVAL_STEWARD',metric:'OCCASION_COMPLETED',target:6},{id:'CROWN_DIPLOMAT',metric:'OCCASION_BREADTH',target:6},
 {id:'PACT_STEWARD',metric:'PACT_CLAIMS',target:9},{id:'ALLIANCE_LEGATE',metric:'PACT_FINISHED',target:5},{id:'ROYAL_ENVOY',metric:'PACT_BREADTH',target:5}
] as const;
export type RoyalTitle=typeof TITLES[number]['id'];
export function titleView(s:State){
 const counts=s.activities?.counts??{},honors=occasionHonors(s.activities),pacts=charterHonors(s.activities);
 const metrics:Record<string,number>={PACT_CLAIMS:pacts.claims,PACT_FINISHED:pacts.finished,PACT_BREADTH:pacts.breadth,OCCASION_STAGES:honors.stages,OCCASION_COMPLETED:honors.completed,OCCASION_BREADTH:honors.breadth,CASTLE:s.buildings.CASTLE,BUILD:counts.build??0,RESEARCH:counts.research??0,DELIVERY:Object.values(s.civic?.deliveries??{}).reduce((n,d)=>n+(d.completed??(d.status==='CLAIMED'?1:0)),0),EXPLORE:counts.explore??0,HERO:counts.hero??0,HERITAGE:basicHeritageTotal(s),ACADEMY:Object.values(s.academy??{}).reduce((n,v)=>n+v,0),SKINS:s.skins.filter(k=>k!=='DEFAULT').length,CHAPTERS:(s.royalChapters??[]).length};
 const entries=TITLES.map(t=>({...t,progress:metrics[t.metric],unlocked:metrics[t.metric]>=t.target}));
 const selected=entries.some(t=>t.id===s.royalTitle&&t.unlocked)?s.royalTitle!:'NONE';
 return {selected,entries,unlocked:entries.filter(t=>t.unlocked).length};
}
export function isTitle(id:unknown):id is RoyalTitle|'NONE'{return id==='NONE'||TITLES.some(t=>t.id===id);}
