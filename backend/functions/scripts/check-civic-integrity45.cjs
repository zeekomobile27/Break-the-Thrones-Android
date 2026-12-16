// Real reducer and entitlement projections, with deliberate corrupt-save mutations.
const assert=require('node:assert/strict'),E=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),S=require('../lib/strategy'),{count}=require('../lib/activities');
let now=Date.parse('2026-12-17T08:00:00Z'),serial=0;
const act=(s,a,t=now)=>E.applyAction(s,a,'civic45-'+(++serial),t);
const rich=()=>{const s=E.initialState(now);s.buildings.CASTLE=4;s.resources={wheat:10000000,iron:10000000,gold:10000000};s.home={realm:'demo-realm-1',x:500,y:500};s.troops['INFANTRY:1']={available:100,wounded:0};s.buildings.ROYAL_CAMP=5;return s;};
let s=rich();
s=act(s,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});assertPlayerIntegrity(s);
for(const mutate of [x=>x.civic.deliveries.GRAIN_ROAD.offer.reward.resources.gold++,x=>x.civic.deliveries.GRAIN_ROAD.offer.version++,x=>x.jobs[0].cost.wheat++,x=>x.jobs[0].endsAtMs++,x=>delete x.civic.deliveries.GRAIN_ROAD,x=>x.civic.deliveries.GRAIN_ROAD.status='READY']){const bad=structuredClone(s);mutate(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);}
now=s.jobs[0].endsAtMs;s=E.settle(s,now);assertPlayerIntegrity(s);s=act(s,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'});assertPlayerIntegrity(s);
s=act(s,{type:'ACCEPT_DELIVERY',offer:'HARVEST_CARAVAN'});now=s.jobs[0].endsAtMs;s=E.settle(s,now);s=act(s,{type:'CLAIM_DELIVERY',offer:'HARVEST_CARAVAN'});assertPlayerIntegrity(s);
now+=21600000;s=act(s,{type:'ACCEPT_DELIVERY',offer:'HARVEST_CARAVAN'});assertPlayerIntegrity(s);const prior=structuredClone(s.civic.deliveries.HARVEST_CARAVAN.prior);
const bad=structuredClone(s);bad.civic.deliveries.HARVEST_CARAVAN.prior.completed++;assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);
s=act(s,{type:'CANCEL_DELIVERY',offer:'HARVEST_CARAVAN'});assert.deepEqual(s.civic.deliveries.HARVEST_CARAVAN,{...prior,status:'CLAIMED'});assertPlayerIntegrity(s);
console.log('PASS civic integrity: canonical catalog and exact active job, settled mail, recurring order cooldown and cancellation rollback');
s=act(s,{type:'START_CAMPAIGN',campaign:'BUILDERS'});count(s.activities,'build',3,now);s=act(s,{type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1});assertPlayerIntegrity(s);
for(const mutate of [x=>x.civic.enrollments.BUILDERS.baseline=99,x=>x.civic.enrollments.BUILDERS.campaign.milestones[0].reward.resources.gold++,x=>x.civic.enrollments.BUILDERS.claimed=[2],x=>x.civic.enrollments.BUILDERS.claimed=[1,2]]){const bad=structuredClone(s);mutate(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);}
console.log('PASS campaign integrity: real counter baseline, contiguous eligible milestones, canonical rewards');
let x=rich();count(x.activities,'collect',1500,now);count(x.activities,'explore',1,now);x=act(x,{type:'SET_FORMATION_HERO',slot:1,hero:1});x=act(x,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:40});
x=act(x,{type:'START_BANNER_TRIAL',stage:'BANNER_01',slot:1});x=act(x,{type:'PLEDGE_LOCAL_PROVINCE',work:'ROADS_V1',tier:1});now=x.province.local.works.ROADS_V1[0].readyAtMs;x=E.settle(x,now);
const ready=S.derived(x,now).courtRewards.entries;
for(const id of ['daily:COLLECT_1500','banner:BANNER_01','province:ROADS_V1:1']){
 const row=ready.find(e=>e.id===id);assert(row,id);const q=E.previewAction(x,row.action,now);assert.deepEqual(q.balanceDelta,row.reward.resources);x=act(x,row.action);assertPlayerIntegrity(x);assert(!S.derived(x,now).courtRewards.entries.some(e=>e.id===id));assert.throws(()=>act(x,row.action));
}
console.log('PASS unified treasury: daily, banner and regional rewards use canonical original actions, no duplicates');

// Retiring a live catalog entry does not invalidate its immutable archived V1 acceptance.
const {OFFERS,CAMPAIGNS}=require('../lib/civic');let retired=rich();retired=act(retired,{type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});retired=act(retired,{type:'START_CAMPAIGN',campaign:'BUILDERS'});const oldOffer=OFFERS.shift(),oldCampaign=CAMPAIGNS.shift();
try{assertPlayerIntegrity(retired);const end=retired.jobs[0].endsAtMs;retired=E.settle(retired,end);retired=act(retired,{type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'},end);assertPlayerIntegrity(retired);}finally{OFFERS.unshift(oldOffer);CAMPAIGNS.unshift(oldCampaign);}
console.log('PASS retired catalog: archived legitimate acceptance remains valid and claimable');
