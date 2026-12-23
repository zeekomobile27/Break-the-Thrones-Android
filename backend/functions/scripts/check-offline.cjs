const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const run=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));let now=1700000000000;
const init=run({method:'sync',state:null,now});assert(init.ok);let state=init.result.state;assert.equal(state.buildings.CASTLE,1);assert.equal(state.buildings.ARCHERY_RANGE,1);
const a={type:'UPGRADE_BUILDING',building:'CASTLE'};const quote=run({method:'preview',state,now,action:a});assert(quote.ok,JSON.stringify(quote));assert.equal(quote.result.job.endsAtMs-now,600000);
const started=run({method:'execute',state,now,action:a,revision:state.revision,id:'offline-check-1'});assert(started.ok,JSON.stringify(started));state=started.result.state;assert.equal(state.jobs.length,1);assert.equal(state.buildings.CASTLE,1);
const restored=run({method:'sync',state:JSON.parse(JSON.stringify(state)),now:now+600000});assert(restored.ok);assert.equal(restored.result.state.buildings.CASTLE,2);assert.equal(restored.result.state.jobs.length,0);
const repeat=run({method:'sync',state:restored.result.state,now:now+600000});assert.deepEqual(repeat.result.state,restored.result.state);
assert.equal(run({method:'execute',state:restored.result.state,now:now+600000,action:a,revision:0,id:'offline-check-2'}).ok,false);
assert(run({method:'catalog',state:null,now}).result.goldShop.VIP_1H>0);
console.log('PASS offline bundle: initial state, quote, execute, serialized restore, exact completion, no repeated completion, stale revision and catalog');
// v0.5.3: save migration, local map, deterministic rewards and practice alliance.
let qstate=restored.result.state, t=now+600000;
delete qstate.activities; delete qstate.home;
let result=run({method:'sync',state:qstate,now:t});assert(result.ok);qstate=result.result.state;assert.equal(qstate.home.x,500);assert(result.result.derived.localNodes.length>0);
const preview=(action)=>run({method:'preview',state:qstate,now:t,action});
const execute=(action)=>{let r=run({method:'execute',state:qstate,now:t,action,revision:qstate.revision,id:'test-'+qstate.revision});assert(r.ok,JSON.stringify(r));qstate=r.result.state;return r.result};
assert.equal(preview({type:'CLAIM_GOAL',goal:'BUILD_3'}).ok,false);
const n=result.result.derived.localNodes[0];let old=qstate.resources[n.resource];execute({type:'EXPLORE',nodeId:n.id});assert.equal(qstate.expedition.nodeId,n.id);t=qstate.expedition.endsAtMs;
result=run({method:'sync',state:qstate,now:t});assert(result.ok);qstate=result.result.state;assert.equal(qstate.resources[n.resource],old+n.amount);assert.equal(qstate.activities.counts.explore,1);assert(!qstate.expedition);
result=run({method:'sync',state:qstate,now:t});assert.equal(result.result.state.resources[n.resource],old+n.amount);
assert.equal(preview({type:'PRACTICE_GUILD_DONATE'}).ok,false);execute({type:'PRACTICE_GUILD_JOIN'});assert.equal(preview({type:'PRACTICE_GUILD_REWARD'}).ok,false);let wheat=qstate.resources.wheat;assert(wheat>=5000);for(let i=0;i<10;i++)execute({type:'PRACTICE_GUILD_DONATE'});assert.equal(qstate.resources.wheat,wheat-5000);assert.equal(qstate.practiceGuild.contribution,1000);assert.equal(preview({type:'PRACTICE_GUILD_DONATE'}).ok,false);let gold=qstate.resources.gold;assert(preview({type:'PRACTICE_GUILD_REWARD'}).ok);assert.equal(qstate.resources.gold,gold);execute({type:'PRACTICE_GUILD_REWARD'});assert.equal(qstate.resources.gold,gold+1500);assert.equal(preview({type:'PRACTICE_GUILD_REWARD'}).ok,false);
qstate.activities.counts.build=3;gold=qstate.resources.gold;assert(preview({type:'CLAIM_GOAL',goal:'BUILD_3'}).ok);assert.equal(qstate.resources.gold,gold);execute({type:'CLAIM_GOAL',goal:'BUILD_3'});assert.equal(qstate.resources.gold,gold+300);assert.equal(preview({type:'CLAIM_GOAL',goal:'BUILD_3'}).ok,false);
assert.equal(result.result.derived.troopCatalog.ARCHER.length,10);
console.log('PASS local v0.5.3: legacy save without home, map, expedition settlement once, tier catalog, practice guild join/donation/reward, goal claims and replay rejection');
let real=run({method:'sync',state:null,now});let state2=real.result.state;let time=now;
for(const building of ['CASTLE','FARM_1','MINE_1']) {const a={type:'UPGRADE_BUILDING',building};let r=run({method:'execute',state:state2,now:time,action:a,revision:state2.revision,id:'build-'+building});assert(r.ok,JSON.stringify(r));state2=r.result.state;time=state2.jobs[0].endsAtMs;r=run({method:'sync',state:state2,now:time});assert(r.ok);state2=r.result.state;}
assert.equal(state2.activities.counts.build,3);let before=state2.resources.gold;real=run({method:'execute',state:state2,now:time,action:{type:'CLAIM_GOAL',goal:'BUILD_3'},revision:state2.revision,id:'claim-build'});assert(real.ok);assert.equal(real.result.state.resources.gold,before+300);
assert.throws(()=>require('../lib/engine').parseAction({type:'PRACTICE_GUILD_JOIN'}),/UNKNOWN_ACTION/);
console.log('PASS goals from three actual completed upgrades; practice actions excluded from server parser');
// New fields survive JSON serialization and old v0.5.3 data remains accepted.
let nr=run({method:'sync',state:null,now});let ns=nr.result.state;ns.troops['INFANTRY:1']={available:100,wounded:0};
let r4=run({method:'execute',state:ns,now,action:{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:50},revision:ns.revision,id:'formation-local'});assert(r4.ok,JSON.stringify(r4));assert.equal(r4.result.derived.formations[0].count,50);assert.equal(r4.result.state.troops['INFANTRY:1'].available,100);
r4=run({method:'sync',state:JSON.parse(JSON.stringify(r4.result.state)),now:now+120000});assert(r4.ok);assert.equal(r4.result.derived.formations[0].count,50);assert.equal(r4.result.derived.weekly.goals.length,4);assert.equal(r4.result.derived.buildingRequirements.FARM_1.buildings.CASTLE,2);
console.log('PASS v0.5.4 offline bundle: persisted formation, untouched troop counts, weekly catalog and next-level requirements');
// v0.5.5: old guild preservation, sequential local projects and royal chapter reward once.
let v5=run({method:'sync',state:null,now});let s5=v5.result.state, t5=now;
s5.practiceGuild={joined:true,contribution:700,claimed:false};s5.resources={wheat:50000,iron:50000,gold:50000};s5.buildings.CASTLE=4;
const call5=(action,method='execute')=>run({method,state:s5,now:t5,action,revision:s5.revision,id:'v5-'+s5.revision});
const do5=a=>{const r=call5(a);assert(r.ok,JSON.stringify(r));s5=r.result.state;return r.result};
assert.equal(call5({type:'PRACTICE_GUILD_PROJECT_DONATE',project:'WORKSHOP'}).ok,false);
assert.equal(call5({type:'PRACTICE_GUILD_PROJECT_REWARD',project:'GRANARY'}).ok,false);
const startWheat=s5.resources.wheat;const donate={type:'PRACTICE_GUILD_PROJECT_DONATE',project:'GRANARY'};
assert.equal(call5(donate,'preview').result.balanceDelta.wheat,-500);assert.equal(s5.resources.wheat,startWheat);
for(let i=0;i<5;i++)do5(donate);assert.equal(s5.resources.wheat,startWheat-2500);assert.equal(s5.practiceGuild.contribution,700);assert.equal(call5(donate).ok,false);
let d5=do5({type:'PRACTICE_GUILD_PROJECT_REWARD',project:'GRANARY'});assert.equal(d5.derived.practiceGuild.level,2);assert.equal(s5.resources.wheat,startWheat-1500);assert(d5.derived.practiceGuild.projectList.find(p=>p.id==='WORKSHOP').unlocked);assert.equal(call5({type:'PRACTICE_GUILD_PROJECT_REWARD',project:'GRANARY'}).ok,false);
s5=JSON.parse(JSON.stringify(s5));d5=run({method:'sync',state:s5,now:t5}).result;assert.equal(d5.derived.practiceGuild.level,2);assert.equal(d5.state.practiceGuild.contribution,700);
s5.activities.counts={build:3,collect:1000};const claim={type:'CLAIM_ROYAL_CHAPTER',chapter:'FOUNDATION'};assert.equal(call5(claim,'preview').result.balanceDelta.gold,500);const oldGold=s5.resources.gold;do5(claim);assert.equal(s5.resources.gold,oldGold+500);assert.equal(call5(claim).ok,false);
const site=d5.derived.localNodes[0];do5({type:'EXPLORE',nodeId:site.id});const deadline=s5.expedition.endsAtMs;const oldRes=JSON.stringify(s5.resources);do5({type:'CANCEL_EXPEDITION'});assert(!s5.expedition);const synced=run({method:'sync',state:s5,now:deadline+1});assert(synced.ok);assert.equal(JSON.stringify(synced.result.state.resources),oldRes);
console.log('PASS v0.5.5 offline: legacy guild, project preview/payment/order/claim, serialization, royal chapter and cancellation');
// v0.5.6: installed bundle uses same actions and preserves existing state fields.
let s6=run({method:'sync',state:null,now}).result.state,t6=now;s6.buildings.CASTLE=5;s6.resources.gold=5000000;s6.inventory.FORGE_MATERIAL=3;s6.troops['INFANTRY:1']={available:100,wounded:0};s6.royalChapters=['FOUNDATION'];
const call6=(a,method='execute')=>run({method,state:s6,now:t6,action:a,revision:s6.revision,id:'v6-'+s6.revision});const do6=a=>{const r=call6(a);assert(r.ok,JSON.stringify(r));s6=r.result.state;return r.result;};
do6({type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:50});do6({type:'SET_FORMATION_HERO',slot:1,hero:1});const start6={type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1};assert(call6(start6,'preview').ok);const journey=do6(start6);assert.equal(journey.derived.adventures.away,50);assert.equal(s6.troops['INFANTRY:1'].available,50);assert.equal(journey.derived.camp.occupied,100);t6=s6.jobs.find(j=>j.kind==='ROYAL_JOURNEY').endsAtMs;s6=run({method:'sync',state:JSON.parse(JSON.stringify(s6)),now:t6}).result.state;assert.equal(s6.troops['INFANTRY:1'].available,100);assert.equal(s6.adventures.mail.length,1);do6({type:'CLAIM_ROYAL_LETTER',site:'MOON_GARDEN'});assert(!call6({type:'CLAIM_ROYAL_LETTER',site:'MOON_GARDEN'}).ok);do6({type:'BUY_SKIN',skin:'AMETHYST'});const skin6=do6({type:'UPGRADE_SKIN',skin:'AMETHYST'});assert.equal(s6.skinLevels.AMETHYST,2);assert.equal(skin6.derived.modifiers.totals.BUILD,6);assert.deepEqual(s6.royalChapters,['FOUNDATION']);
console.log('PASS v0.5.6 offline: journey, reservation, return, mail claim, decoration mastery, previous progress');
s6.research.ECONOMY=2;const study=do6({type:'STUDY_ACADEMY',study:'AGRICULTURE'});assert.equal(study.derived.academy.find(a=>a.id==='AGRICULTURE').level,0);t6=s6.jobs.find(j=>j.kind==='ACADEMY').endsAtMs;const studied=run({method:'sync',state:s6,now:t6});assert(studied.ok);assert.equal(studied.result.state.academy.AGRICULTURE,1);assert.equal(studied.result.derived.modifiers.totals.WHEAT,12);console.log('PASS v0.5.6 offline academy: timed study activates modifier, serialized state');
let s7=run({method:'sync',state:null,now}).result.state,t7=now;s7.buildings.CASTLE=3;s7.activities.counts.build=10;
const call7=(a,method='execute')=>run({method,state:s7,now:t7,action:a,revision:s7.revision,id:'v7-'+s7.revision});const do7=a=>{const r=call7(a);assert(r.ok,JSON.stringify(r));s7=r.result.state;return r.result;};
let p7=call7({type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'},'preview');assert(p7.ok);assert.equal(p7.result.balanceDelta.wheat,-600);do7({type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});assert(!call7({type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'}).ok);do7({type:'START_CAMPAIGN',campaign:'BUILDERS'});t7=s7.jobs.find(j=>j.kind==='CIVIC_DELIVERY').endsAtMs;
s7=run({method:'sync',state:JSON.parse(JSON.stringify(s7)),now:t7}).result.state;do7({type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'});assert(!call7({type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'}).ok);
for(const building of ['FARM_1','MINE_1','GOLD_1']){do7({type:'UPGRADE_BUILDING',building});t7=s7.jobs[0].endsAtMs;s7=run({method:'sync',state:s7,now:t7}).result.state;}
assert.equal(run({method:'sync',state:s7,now:t7}).result.derived.civic.campaigns[0].progress,3);do7({type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1});assert(!call7({type:'CLAIM_CAMPAIGN',campaign:'BUILDERS',tier:1}).ok);console.log('PASS v0.5.7 offline contracts and campaigns: quote, payment, serialized settlement, completed upgrades, claim once');
// v0.5.8: recurring contract behavior through the actual embedded bridge.
{
 let t=now;let s=run({method:'sync',state:null,now:t}).result.state;s.buildings.CASTLE=3;s.resources={wheat:20000,iron:20000,gold:20000};
 function call(action,method='execute'){const out=run({method,state:s,now:t,action,revision:s.revision,id:'v58-'+s.revision});assert(out.ok,JSON.stringify(out));if(method==='execute')s=out.result.state;return out.result;}
 call({type:'ACCEPT_DELIVERY',offer:'GRAIN_ROAD'});t=s.jobs[0].endsAtMs;call({type:'CLAIM_DELIVERY',offer:'GRAIN_ROAD'});
 const accept={type:'ACCEPT_DELIVERY',offer:'HARVEST_CARAVAN'},claim={type:'CLAIM_DELIVERY',offer:'HARVEST_CARAVAN'};
 const before=JSON.stringify(s);assert.equal(call(accept,'preview').balanceDelta.wheat,-1200);assert.equal(JSON.stringify(s),before);
 call(accept);t=s.jobs[0].endsAtMs;call(claim);
 assert.equal(s.civic.deliveries.HARVEST_CARAVAN.completed,1);
 assert.equal(run({method:'preview',state:s,now:t,action:accept}).error,'DELIVERY_COOLDOWN');
 t+=21600000;s=run({method:'sync',state:JSON.parse(JSON.stringify(s)),now:t}).result.state;
 call(accept);t=s.jobs[0].endsAtMs;call(claim);assert.equal(s.civic.deliveries.HARVEST_CARAVAN.completed,2);
 assert.equal(run({method:'preview',state:s,now:t,action:claim}).ok,false);
 console.log('PASS v0.5.8 offline: fixed quote, recurring cooldown, serialized restore, second delivery, duplicate claim rejected');
}
// New embedded bridge: legacy state without heritage, real quote, completion and no duplicate settlement.
{
 let t=now;let s=run({method:'sync',state:null,now:t}).result.state;s.buildings.CASTLE=4;s.research.ECONOMY=2;
 const a={type:'BUILD_HERITAGE',project:'QANAT'};const before=JSON.stringify(s);let r=run({method:'preview',state:s,now:t,action:a});assert(r.ok,JSON.stringify(r));assert.equal(r.result.balanceDelta.wheat,-900);assert.equal(JSON.stringify(s),before);
 r=run({method:'execute',state:s,now:t,action:a,revision:s.revision,id:'heritage-1'});assert(r.ok,JSON.stringify(r));s=r.result.state;assert.equal(r.result.derived.heritage[0].level,0);t=s.jobs[0].endsAtMs;
 r=run({method:'sync',state:JSON.parse(JSON.stringify(s)),now:t});assert(r.ok,JSON.stringify(r));s=r.result.state;assert.equal(s.heritage.QANAT,1);assert.equal(r.result.derived.modifiers.totals.WHEAT,7);assert.equal(run({method:'sync',state:s,now:t}).result.state.completionLog.length,1);
 console.log('PASS v0.5.9 offline: heritage quote, exact deadline, serialized restore, modifier and single completion');
}
// v0.5.10 embedded bundle supplies the same new chapter and trade data.
{
 let s=run({method:'sync',state:null,now}).result.state;s.resources.wheat=0;
 let r=run({method:'sync',state:s,now});assert(r.ok);assert.equal(r.result.derived.royalChapters.length,9);const o=r.result.derived.civic.offers.find(o=>o.id==='GRAIN_ROAD');assert(!o.affordable);assert(o.blockers.includes('wheat'));assert(o.blockers.includes('CASTLE'));
 assert.equal(run({method:'preview',state:s,now,action:{type:'CLAIM_ROYAL_CHAPTER',chapter:'CIVILIZATION'}}).ok,false);
 console.log('PASS v0.5.10 offline: late chapter gates and trade affordability are exposed in bundled engine');
}
// v0.5.11: offline catalog does not mutate player state or grant money/ad rewards.
{
 const init=run({method:'sync',state:null,now});const state=init.result.state;const old=JSON.stringify(state);const catalog=run({method:'catalog',state,now});assert(catalog.ok);const c=catalog.result.commerce;
 assert.equal(c.mode,'CATALOG_PREVIEW_ONLY');assert.equal(c.purchasesEnabled,false);assert.equal(c.adsEnabled,false);assert.equal(c.resourceAdOffers.length,3);assert.equal(c.products.length,require('../lib/commerce').COMMERCE.products.length);assert.equal(JSON.stringify(state),old);
 for(const type of ['BUY_PRODUCT','CLAIM_AD_REWARD']){const q=run({method:'execute',state,now,action:{type},revision:state.revision,id:'reject-'+type});assert.equal(q.ok,false);}
 const a={type:'BUY_ITEM',item:'XP_BOOK',amount:1};const quote=run({method:'preview',state,now,action:a});assert(quote.ok);assert.equal(quote.result.balanceDelta.gold,-catalog.result.goldShop.XP_BOOK);assert.equal(quote.result.itemDelta.XP_BOOK,1);assert.equal(JSON.stringify(state),old);
 const n=run({method:'execute',state,now,action:a,revision:state.revision,id:'earned-gold-book'});assert(n.ok);assert.equal(n.result.state.inventory.XP_BOOK,state.inventory.XP_BOOK+1);
 console.log('PASS v0.5.11 offline: read-only commerce catalog, real-payment/ad grant rejection, existing gold purchase');
}
// v0.5.12: same derived inbox and title actions in the embedded JS and TypeScript reducer.
{
 const e=require('../lib/engine'),d=require('../lib/strategy');let s=run({method:'sync',state:null,now}).result.state,t=now;
 const apply=a=>{const old=s;const next=run({method:'execute',state:s,now:t,revision:s.revision,id:'court-'+s.revision,action:a});assert(next.ok,JSON.stringify(next));assert.deepEqual(next.result.state,e.applyAction(old,a,'court-'+old.revision,t));s=next.result.state;return next.result;};
 apply({type:'UPGRADE_BUILDING',building:'CASTLE'});t=s.jobs[0].endsAtMs;let r=run({method:'sync',state:s,now:t});s=r.result.state;
 assert.deepEqual(r.result.derived.courtRewards,d.derived(s,t).courtRewards);assert.deepEqual(r.result.derived.royalTitles,d.derived(s,t).royalTitles);
 const reward=r.result.derived.courtRewards.entries.find(x=>x.id==='castle:CASTLE_2');assert(reward);r=apply(reward.action);assert(!r.derived.courtRewards.entries.some(x=>x.id===reward.id));assert(!run({method:'preview',state:s,now:t,action:reward.action}).ok);
 r=apply({type:'SET_ROYAL_TITLE',title:'FOUNDER'});assert.equal(r.derived.royalTitles.selected,'FOUNDER');r=run({method:'sync',state:JSON.parse(JSON.stringify(s)),now:t});assert.equal(r.result.derived.royalTitles.selected,'FOUNDER');assert.equal(run({method:'preview',state:s,now:t,action:{type:'SET_ROYAL_TITLE',title:'LEGACY'}}).ok,false);
 console.log('PASS v0.5.12 offline: direct reducer parity, reward source claim, persisted cosmetic title, lock rejection');
}
// v0.5.13: additional permanent tiers use the same authoritative reducer in local preview.
{
 const e=require('../lib/engine'),d=require('../lib/strategy');let s=run({method:'sync',state:null,now}).result.state;
 s.activities.counts.build=50;s.activities.claimed=['BUILD_3'];const a={type:'CLAIM_GOAL',goal:'BUILD_15'};
 const r=run({method:'sync',state:s,now});assert(r.ok);assert.equal(r.result.derived.goals.length,24);assert.deepEqual(r.result.derived.courtRewards,d.derived(s,now).courtRewards);
 const q=run({method:'preview',state:s,now,action:a});assert(q.ok);assert.deepEqual(q.result.balanceDelta,{wheat:3000,iron:2400,gold:900});const n=run({method:'execute',state:s,now,action:a,revision:s.revision,id:'goals-new'});assert(n.ok);assert.deepEqual(n.result.state,e.applyAction(s,a,'goals-new',now));assert(!run({method:'preview',state:n.result.state,now,action:a}).ok);assert(n.result.state.activities.claimed.includes('BUILD_3'));assert(n.result.derived.courtRewards.entries.some(x=>x.id==='goal:BUILD_50'));
 console.log('PASS v0.5.13 offline: all 24 goals, reducer parity, historical claims, new reward one time');
}
// v0.5.14: identical VIP progression and eligible tools in the bundled client.
{
 const e=require('../lib/engine'),d=require('../lib/strategy');let s=run({method:'sync',state:null,now}).result.state;s.inventory.SPEED_BUILD_15M=1;s.inventory.SPEED_TRAIN_15M=1;s.vip.points=600;
 let r=run({method:'execute',state:s,now,revision:s.revision,id:'v14-build',action:{type:'UPGRADE_BUILDING',building:'CASTLE'}});assert(r.ok);s=r.result.state;assert.deepEqual(r.result.derived.vipStatus,d.derived(s,now).vipStatus);assert.deepEqual(r.result.derived.speedupOptions,d.derived(s,now).speedupOptions);const j=s.jobs[0];assert(!r.result.derived.speedupOptions[j.id].some(x=>x.item==='SPEED_TRAIN_15M'));
 const a={type:'SPEEDUP',jobId:j.id,item:'SPEED_BUILD_15M'};r=run({method:'execute',state:s,now,revision:s.revision,id:'v14-speed',action:a});assert(r.ok,JSON.stringify(r));assert.deepEqual(r.result.state,e.applyAction(s,a,'v14-speed',now));assert.deepEqual(r.result.derived.speedupOptions,{});assert.equal(r.result.state.buildings.CASTLE,2);console.log('PASS v0.5.14 offline: VIP progression, speedup filtering, state parity, exact completion');
}
{
 const e=require('../lib/engine'),d=require('../lib/strategy');let s=run({method:'sync',state:null,now}).result.state;s.heroes['2'].unlocked=true;s.heroes['2'].stars=1;s.weapons['1'].owned=true;
 const a={type:'ASSIGN_WEAPON',hero:2,weapon:1},q={method:'execute',state:s,now,revision:s.revision,id:'v15-assign',action:a};const result=run(q);assert(result.ok,JSON.stringify(result));assert.deepEqual(result.result.state,e.applyAction(s,a,q.id,now));assert.deepEqual(result.result.derived.heroDossiers,d.heroDossiers(result.result.state));assert.deepEqual(result.result.derived.weaponDossiers,d.weaponDossiers(result.result.state));
 // Pure replay from the original serialized pending request yields same state; Android commit semantics still require device testing.
 assert.deepEqual(run(JSON.parse(JSON.stringify(q))),result);assert(!run({...q,state:result.result.state}).ok);console.log('PASS v0.5.15 offline: dossier parity, explicit loadout, deterministic pending replay, stale revision rejection');
}
// v0.5.16: node and caravan quote parity, cost, cancellation, completion and old save restore.
{
 const e=require('../lib/engine'),w=require('../lib/world');let s=run({method:'sync',state:null,now}).result.state;s.buildings.CASTLE=7;s.heritage={CARAVANSERAI:1};const synced=run({method:'sync',state:s,now});assert(synced.ok);const node=synced.result.derived.localNodes.find(x=>x.resource==='iron');assert.deepEqual(node,w.resourceSite(s.home,w.nodeById(node.id),7,1));const action={type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'MERCHANT'};const request={method:'execute',state:s,now,revision:s.revision,id:'caravan-new',action};const preview=run({method:'preview',state:s,now,action});assert(preview.ok);assert.equal(preview.result.expedition.amount,1200);const result=run(request);assert(result.ok,JSON.stringify(result));assert.deepEqual(result.result.state,e.applyAction(s,action,request.id,now));assert.equal(result.result.state.resources.wheat,s.resources.wheat-80);const started=result.result.state;const restored=run({method:'sync',state:JSON.parse(JSON.stringify(started)),now:started.expedition.endsAtMs});assert(restored.ok);assert.equal(restored.result.state.resources.iron,s.resources.iron-20+1200);assert.equal(restored.result.state.activities.counts.explore,1);assert.deepEqual(run({method:'sync',state:restored.result.state,now:started.expedition.endsAtMs}).result.state,restored.result.state);
 const cancelled=run({method:'execute',state:started,now:now+1,revision:started.revision,id:'cancel-caravan',action:{type:'CANCEL_EXPEDITION'}});assert(cancelled.ok);assert.deepEqual(cancelled.result.state.resources,s.resources);assert(!cancelled.result.state.expedition);
 assert.equal(run({method:'catalog',state:null,now}).result.world.caravans.ROYAL.cargo,12);console.log('PASS v0.5.16 offline: resource site parity, selected cargo, exact cost, serialized return, cancellation and no duplicate grant');
}
{
 const e=require('../lib/engine'),w=require('../lib/world');let s=run({method:'sync',state:null,now}).result.state;s.buildings.CASTLE=22;s.heritage={CARAVANSERAI:4};const sites=w.nodes(15,15);for(let i=0;i<3;i++){const action={type:'EXPLORE_CARAVAN',nodeId:sites[i].id,mode:'SMALL'};const id='fleet-'+i;const r=run({method:'execute',state:s,now,revision:s.revision,id,action});assert(r.ok,JSON.stringify(r));assert.deepEqual(r.result.state,e.applyAction(s,action,id,now));s=r.result.state;assert.equal(r.result.derived.caravanFleet.active,i+1);}
 const target=s.extraExpeditions[0].id;const action={type:'CANCEL_EXPEDITION',jobId:target};const r=run({method:'execute',state:s,now:now+1,revision:s.revision,id:'fleet-cancel',action});assert(r.ok);assert.deepEqual(r.result.state,e.applyAction(s,action,'fleet-cancel',now+1));s=r.result.state;const end=Math.max(...w.activeExpeditions(s).map(t=>t.endsAtMs));const restored=run({method:'sync',state:JSON.parse(JSON.stringify(s)),now:end});assert(restored.ok);assert.deepEqual(restored.result.state,e.settle(s,end));assert.equal(restored.result.derived.caravanFleet.active,0);console.log('PASS v0.5.23 offline: three concurrent caravans, selective cancellation, serialized settlement and direct engine parity');
}

 // 111: actual embedded engine, legitimate completion, bulk grant and save/revision parity.
 {
 const E=require('../lib/engine'),C=require('../lib/court');let clock=Date.UTC(2026,11,1),s=run({method:'sync',state:null,now:clock}).result.state;
 for(const b of ['CASTLE','FARM_1','MINE_1']){
  const a={type:'UPGRADE_BUILDING',building:b},r=run({method:'execute',state:s,now:clock,action:a,revision:s.revision,id:'actual-'+b});
  assert(r.ok,JSON.stringify(r));s=r.result.state;clock=s.jobs[0].endsAtMs;
  s=run({method:'sync',state:s,now:clock}).result.state;
 }
 const claims=C.courtRewards(s,clock).entries.slice(0,24).map(r=>({id:r.id,count:1}));assert(claims.length>=3);
 const a={type:'CLAIM_REWARD_PLAN',claims},before=JSON.stringify(s),quote=run({method:'preview',state:s,now:clock,action:a});assert(quote.ok,JSON.stringify(quote));assert.equal(quote.result.rewardPlan.totalClaims,claims.length);assert.equal(JSON.stringify(s),before);
 const receipt=run({method:'execute',state:s,now:clock,action:a,revision:s.revision,id:'batch-actual'});assert(receipt.ok,JSON.stringify(receipt));
 const direct=E.applyAction(s,a,'batch-actual',clock);assert.deepEqual(receipt.result.state,direct);assert.equal(receipt.result.state.revision,s.revision+1);
 const restored=run({method:'sync',state:JSON.parse(JSON.stringify(receipt.result.state)),now:clock});assert(restored.ok);assert.deepEqual(restored.result.state,receipt.result.state);
 assert(!run({method:'execute',state:restored.result.state,now:clock,action:a,revision:s.revision,id:'batch-retry'}).ok);
 console.log('PASS 111 actual offline engine: real building completions, complete multi-source claim parity, persistent saved state and stale rejection');
 }
