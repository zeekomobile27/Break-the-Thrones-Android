const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const e=require('../lib/engine'),s=require('../lib/season'),d=require('../lib/strategy'),r=require('../lib/realm'),a=require('../lib/activities'),i=require('../lib/integrity'),p=require('../lib/protocol'),c=require('../lib/court');
const WEEK=604800000,start=Date.parse('2026-12-14T00:00:00Z'),now=start+3600000;let id=0,passed=0;
const test=(name,fn)=>{fn();console.log('PASS season: '+name);passed++};
const run=(x,action,t=x.production.atMs)=>e.applyAction(x,action,'season-test-'+(++id),t);
const fixture=(t=now)=>{const x=e.initialState(t);x.buildings.CASTLE=12;x.resources={wheat:1e8,iron:1e8,gold:1e8};x.sharedRealmPoints=r.realmThreshold(25);return x};
const join=(x,route='ROYAL_WORKS_V1',t=now)=>run(x,{type:'ENROLL_SEASON',season:route,week:s.seasonWeek(t)},t);
const claim=(x,route='ROYAL_WORKS_V1',tier=1,claimNumber=1,t=x.production.atMs)=>run(x,{type:'CLAIM_SEASON',season:route,tier,claimNumber},t);
const view=(x,t=x.production.atMs)=>s.seasonView(x,t);
const reward=(x,route='ROYAL_WORKS_V1',tier=1,t=x.production.atMs)=>view(x,t).rewards.find(r=>r.route===route&&r.tier===tier);
test('validated versioned catalog, four distinct paths, twelve fixed tiers, exact Monday boundary',()=>{
 s.validateSeasonCatalog();assert.equal(s.SEASON_ROUTES.length,4);assert.equal(s.SEASON_ROUTES.reduce((n,x)=>n+x.stages.length,0),12);
 assert.equal(s.seasonWeek(start)-s.seasonWeek(start-1),1);assert.equal(view(fixture(),start).endAtMs,start+WEEK);
 assert.deepEqual(p.strategyCatalog().seasonal.routes,s.SEASON_ROUTES);
});
test('realm 25 and castle gates, stale round and malicious action fields denied',()=>{
 const x=fixture();const locked={...x,sharedRealmPoints:r.realmThreshold(24)};
 assert.throws(()=>join(locked),/REALM_LEVEL_REQUIRED/);assert.throws(()=>join({...x,buildings:{...x.buildings,CASTLE:1}}),/CASTLE_LEVEL_REQUIRED/);
 assert.throws(()=>run(x,{type:'ENROLL_SEASON',season:'ROYAL_WORKS_V1',week:s.seasonWeek(now)-1}),/SEASON_ROUND_CHANGED/);
 assert.throws(()=>run(x,{type:'ENROLL_SEASON',season:'ROYAL_WORKS_V1',week:s.seasonWeek(now),points:99999}),/INVALID_ACTION_FIELDS/);
 assert.throws(()=>run(x,{type:'CLAIM_SEASON',season:'__proto__',tier:1,claimNumber:1}),/INVALID_SEASON_REWARD/);
 assert.throws(()=>claim(x),/SEASON_REWARD_NOT_READY/);
});
test('enrollment is free and single choice, earlier activity and another counter do not count',()=>{
 const x=fixture();a.count(x.activities,'collect',100000,now-1);a.count(x.activities,'build',20,now-1);
 const before=structuredClone(x),j=join(x);
 assert.deepEqual(x,before);assert.deepEqual(j.resources,x.resources);assert.deepEqual(j.inventory,x.inventory);
 assert.deepEqual(view(j).active.progress,{});assert.throws(()=>join(j,'HARVEST_ROADS_V1'),/SEASON_ALREADY_ENROLLED/);
 a.count(j.activities,'collect',9999,now-1);a.count(j.activities,'research',99,now);
 assert.deepEqual(view(j).active.progress,{});
});
test('actual builds and collection, cancellation excluded, preview immutable, claims through court exactly once',()=>{
 let x=join(fixture());
 x=run(x,{type:'UPGRADE_BUILDING',building:'FARM_1'});assert.equal(view(x).active.achieved,0);
 x=run(x,{type:'CANCEL_JOB',jobId:x.jobs[0].id});assert.equal(view(x).active.progress.build,undefined);
 for(const b of ['FARM_1','MINE_1']){x=run(x,{type:'UPGRADE_BUILDING',building:b});x=e.settle(x,x.jobs[0].endsAtMs);}
 assert.equal(view(x).active.progress.build,2);assert.equal(reward(x).available,0);
 const t=x.production.atMs+86400000;x=e.settle(x,t);x=run(x,{type:'COLLECT'},t);
 assert.equal(view(x).active.achieved,1);assert.equal(reward(x).available,1);
 const row=c.courtRewards(x,t).entries.find(e=>e.group==='SEASON');assert.equal(row.action.claimNumber,1);
 const snapshot=structuredClone(x),preview=e.previewAction(x,row.action,t);
 assert.deepEqual(x,snapshot);assert.deepEqual(preview.balanceDelta,row.reward.resources);
 const next=run(x,row.action,t);assert.equal(next.inventory.SPEED_BUILD_15M,x.inventory.SPEED_BUILD_15M+1);
 assert.equal(reward(next).available,0);assert.equal(c.courtRewards(next,t).entries.filter(e=>e.group==='SEASON').length,0);
 assert.throws(()=>run(next,row.action,t),/SEASON_CLAIM_CHANGED/);assert.throws(()=>claim(next,'ROYAL_WORKS_V1',1,2,t),/SEASON_REWARD_NOT_READY/);
 assert.equal(next.treasuryLedger.at(-1).kind,'CLAIM_SEASON');assert.equal(next.treasuryLedger.at(-1).target,'ROYAL_WORKS_V1');
 i.assertPlayerIntegrity(next);
});
test('each path achieves all three stages only when both objectives satisfied; saturates oversized counters',()=>{
 for(const route of s.SEASON_ROUTES){let x=join(fixture(),route.id);const max=route.stages[2].requires;const [first,second]=Object.keys(max);
  a.count(x.activities,first,1e9,now);assert.equal(view(x).active.achieved,0);
  a.count(x.activities,second,1e9,now);assert.equal(view(x).active.achieved,3);
  assert.deepEqual(view(x).active.progress,max);assert.equal(view(x).available,3);
  a.count(x.activities,second,1e9,now);assert.equal(view(x).available,3);i.assertPlayerIntegrity(x);
  for(let tier=1;tier<=3;tier++)x=claim(x,route.id,tier);assert.equal(view(x).available,0);
 }
});
test('late settlement uses actual completion time before cutoff; exact close does not count',()=>{
 const end=start+WEEK;let x=join(fixture());
 const job={kind:'BUILD',target:'GOLD_1',amount:1,startsAtMs:end-10000,ruleset:x.ruleset,cost:{wheat:0,iron:0,gold:0}};
 x.jobs=[{...job,id:'before',endsAtMs:end-1},{...job,id:'boundary',endsAtMs:end}];
 a.count(x.activities,'build',1,now);a.count(x.activities,'collect',6000,now);
 x=e.settle(x,end+300000);
 assert.equal(view(x).active,null);assert.equal(view(x).history[0].progress.build,2);assert.equal(reward(x).available,1);
 const settled=structuredClone(x);x=e.settle(x,end+600000);assert.deepEqual(x.activities.season,settled.activities.season);
 x=claim(x);assert.equal(reward(x).available,0);
});
test('claims survive history eviction; one ordinal per reward; same route next week independent',()=>{
 let x=fixture();
 for(let w=0;w<40;w++){
  const t=now+w*WEEK;x=join(x,'ROYAL_WORKS_V1',t);a.count(x.activities,'build',9,t);a.count(x.activities,'collect',50000,t);
  i.assertPlayerIntegrity(x);
 }
 assert.equal(x.activities.season.history.length,8);assert.equal(reward(x).earned,40);assert.equal(view(x).available,120);
 x=claim(x);assert.equal(reward(x).available,39);assert.throws(()=>claim(x),/SEASON_CLAIM_CHANGED/);
 x=claim(x,'ROYAL_WORKS_V1',1,2);assert.equal(reward(x).available,38);
 assert(Buffer.byteLength(JSON.stringify(x.activities.season))<10000);
 // Reload unchanged and retain all previously earned rewards.
 const reload=e.migrate(JSON.parse(JSON.stringify(x)),x.production.atMs);assert.deepEqual(view(reload),view(x));
});
test('corrupt ledger, fake unknown rewards, impossible sequence, malformed earned counts rejected',()=>{
 const x=join(fixture());a.count(x.activities,'build',2,now);a.count(x.activities,'collect',6000,now);
 for(const mutation of [q=>q.active.achieved=3,q=>q.earned['evil:1']=1,q=>q.claimed['ROYAL_WORKS_V1:1']=9,q=>q.active.progress.collect=999999,q=>q.earned['ROYAL_WORKS_V1:2']=2,q=>q.history=[structuredClone(q.active)]]){
  const bad=structuredClone(x);mutation(bad.activities.season);assert.throws(()=>i.assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED|activities.season/);
 }
});
test('Android bundled reducer uses actual local kingdom contribution; parity and stale revision',()=>{
 const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('../../app/src/main/assets/btt/strategy.js','utf8'),ctx);
 const call=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));
 const x=fixture();delete x.sharedRealmPoints;for(const k of Object.keys(x.buildings))x.buildings[k]=30;x.home={realm:'demo-realm-1',x:500,y:500};
 assert(r.realmLevelForState(x)>=25);const synced=call({method:'sync',state:x,now});assert(synced.ok);const st=synced.result.state;
 const action={type:'ENROLL_SEASON',season:'ROYAL_WORKS_V1',week:s.seasonWeek(now)};
 const y=call({method:'execute',state:st,now,id:'bundle-op',revision:st.revision,action});assert(y.ok);assert.deepEqual(y.result.state,e.applyAction(st,action,'bundle-op',now));
 assert.deepEqual(y.result.derived.season,view(y.result.state,now));
 assert.equal(call({method:'execute',state:y.result.state,now,id:'bundle-op2',revision:st.revision,action}).error,'REVISION_CONFLICT');
 const fresh=fixture();fresh.buildings.CASTLE=4;const locked=call({method:'sync',state:fresh,now});assert(locked.result.derived.season.realmLevel<25);
});
console.log(passed+' seasonal core suites passed.');
