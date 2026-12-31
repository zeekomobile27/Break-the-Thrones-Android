import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction,STRATEGY_PRICES} from '../src/strategy.mjs';
import {PRODUCTION_CATALOG} from '../src/production.mjs';

// Same transaction contract used by the authenticated Firebase callable.
// Read-after-write violations and partial commits are errors in this harness.
function store(){
 const docs=new Map();let serial=Promise.resolve(),writes=0,clock=1_800_000_000_000,requestN=0;
 const s={docs,
  get writes(){return writes;},
  get clock(){return clock;},
  set clock(value){clock=value;},
  tick(ms){clock+=ms;},
  run(work){
   const task=serial.then(async()=>{
    let wrote=false;const pending=new Map();
    const tx={
     read:async key=>{assert(!wrote,'read after write');return structuredClone(docs.get(key)??null);},
     create:(key,value)=>{wrote=true;assert(!docs.has(key));pending.set(key,structuredClone(value));},
     write:(key,value)=>{wrote=true;pending.set(key,structuredClone(value));},
     serverTime:()=>clock
    };
    const result=await work(tx);
    for(const [key,value] of pending){docs.set(key,value);writes++;}
    return result;
   });
   serial=task.catch(()=>{});return task;
  },
  request:(uid,raw)=>strategyAction(s,uid,raw,{now:()=>clock}),
  enter(uid,name='دار الوادي'){return s.request(uid,{action:'enter',name});},
  snapshot(uid){return s.request(uid,{action:'snapshot'});},
  mutate(uid,p,action,site){
   const raw={action,expectedRevision:p.ownRevision,requestId:'production-test-'+String(++requestN).padStart(8,'0')};
   if(site)raw.site=site;
   return s.request(uid,raw);
  }
 };
 return s;
}
const row=(p,id)=>p.production.sites[id];
const error=(code,message)=>({code,message});
const playerPath=uid=>'lotv_strategy_v2_players/'+uid;
const villagePath='lotv_strategy_v2_villages/village-000001';
// Fixture-only legacy account conversion keeps the previous build tests
// meaningful even though new registrations inherit a finished level-one home.
async function legacyEnter(s,uid){
 const r=await s.enter(uid);
 s.docs.get(playerPath(uid)).homeTier=0;
 s.docs.get('lotv_strategy_v2_villages/'+r.villageId).slots[r.ownSeat].homeTier=0;
 return s.snapshot(uid);
}
async function building(s,uid='owner'){
 return s.mutate(uid,await legacyEnter(s,uid),'build');
}
async function runSite(s,p,id,uid='owner'){
 p=await s.mutate(uid,p,'hire_worker');
 p=await s.mutate(uid,p,'assign_worker',id);
 return s.mutate(uid,p,'start_production',id);
}

test('old records and old build/expand/farm requests remain schema2, no snapshot writes or other-player disclosure',async()=>{
 const s=store();
 let p=await legacyEnter(s,'owner'),q=await s.enter('neighbor');
 // Exact representation of a legacy schema-2 account, including recent
 // pre-production build receipt fields rather than production metadata.
 const legacy=s.docs.get(playerPath('owner'));
 assert(!Object.hasOwn(legacy,'production'));
 assert(!Object.hasOwn(legacy.resources,'wheat'));
 const before=s.writes;
 const snap=await s.snapshot('owner');
 assert.equal(s.writes,before);
 assert.equal(snap.schemaVersion,2);assert.equal(snap.capacity,100);assert.equal(snap.npcHomes,20);
 assert.equal(snap.production.hiredWorkers,0);assert.equal(snap.resources.wheat,0);
 assert.equal(snap.serverTimeMs,s.clock);
 assert.equal(snap.catalog.production.hireGold,30);
 for(const id in PRODUCTION_CATALOG.sites){assert.equal(row(snap,id).stock,0);assert.equal(row(snap,id).unlocked,false);assert.equal(row(snap,id).nextTickAtMs,null);}
 p=await s.mutate('owner',p,'build');
 p=await s.mutate('owner',p,'upgrade');
 p=await s.mutate('owner',p,'expand');
 p=await s.mutate('owner',p,'farm');
 assert.equal(p.plots[p.ownSeat].homeTier,2);assert.equal(p.plots[p.ownSeat].farmTier,1);assert.equal(row(p,'farm').unitsPerMinute,6);
 q=await s.snapshot('neighbor');
 assert.equal(q.ownRevision,0);
 assert.equal(q.production.hiredWorkers,0);
 assert.equal(q.resources.gold,500);
 for(const info of q.plots.filter(Boolean)){assert(!Object.hasOwn(info,'production'));assert(!Object.hasOwn(info,'resources'));assert(!Object.hasOwn(info,'uid'));}
});

test('legacy last mutation exact retry is accepted without write or extra debit',async()=>{
 const s=store();let p=await building(s);
 const rec=s.docs.get(playerPath('owner')),raw={action:'build',expectedRevision:0,requestId:rec.lastRequestId};
 // Emulate old version's persisted shape.
 delete rec.production;delete rec.recentRequestIds;delete rec.lastSite;delete rec.lastExpectedRevision;delete rec.lastReceiptDetails;
 const before=s.writes;
 const again=await s.request('owner',raw);
 assert.equal(again.receipt.replayed,true);assert.equal(again.ownRevision,p.ownRevision);
 assert.deepEqual(again.resources,p.resources);assert.equal(s.writes,before);
});

test('worker market and all five site workflows are server-priced, private and capped',async()=>{
 const s=store();let p=await building(s);
 await s.enter('neighbor');
 const shared=structuredClone(s.docs.get(villagePath)),before=s.writes,oldGold=p.resources.gold;
 for(const site of Object.keys(PRODUCTION_CATALOG.sites)){
  p=await runSite(s,p,site);
  assert.equal(row(p,site).workers,1);assert.equal(row(p,site).active,true);
 }
 assert.equal(p.production.hiredWorkers,5);assert.equal(p.production.availableWorkers,0);
 assert.equal(p.resources.gold,oldGold-5*PRODUCTION_CATALOG.hireGold);
 assert.deepEqual(s.docs.get(villagePath),shared);assert.equal(s.writes,before+15);
 const writes=s.writes;
 await assert.rejects(s.mutate('owner',p,'hire_worker'),error('resource-exhausted','WORKER_LIMIT'));
 assert.equal(s.writes,writes);
 s.tick(14*24*60*60_000);
 const unseen=structuredClone(s.docs.get(playerPath('owner')));
 for(let i=0;i<6;i++){
  p=await s.snapshot('owner');
  for(const [id,def] of Object.entries(PRODUCTION_CATALOG.sites)){
   assert.equal(row(p,id).stock,def.capacity);assert.equal(row(p,id).active,true);
  }
 }
 assert.equal(s.writes,writes);assert.deepEqual(s.docs.get(playerPath('owner')),unseen);
 const pre={...p.resources};
 for(const [id,def] of Object.entries(PRODUCTION_CATALOG.sites)){
  p=await s.mutate('owner',p,'collect_production',id);
  assert.equal(p.resources[def.resource],pre[def.resource]+def.capacity);
  assert.equal(p.receipt.resource,def.resource);assert.equal(p.receipt.amount,def.capacity);assert.equal(row(p,id).stock,0);
 }
 // No backlog from weeks offline; only future minutes can refill capped sites.
 await assert.rejects(s.mutate('owner',p,'collect_production','mine'),error('failed-precondition','PRODUCTION_EMPTY'));
 s.tick(60_000);p=await s.snapshot('owner');
 for(const [id,def] of Object.entries(PRODUCTION_CATALOG.sites))assert.equal(row(p,id).stock,def.unitsPerMinute);
 assert.deepEqual(s.docs.get(villagePath),shared);
 const other=await s.snapshot('neighbor');
 assert.equal(other.production.hiredWorkers,0);assert.equal(other.resources.gold,500);assert.equal(other.resources.marble,80);assert.equal(other.resources.wheat,0);
});

test('a site requires its own assigned worker, inactive stock remains collectable, reallocation never double counts',async()=>{
 const s=store();let p=await legacyEnter(s,'owner');
 p=await s.mutate('owner',p,'hire_worker');
 assert.equal(p.production.availableWorkers,1);
 await assert.rejects(s.mutate('owner',p,'assign_worker','mine'),error('failed-precondition','PRODUCTION_SITE_LOCKED'));
 p=await s.mutate('owner',p,'build');
 await assert.rejects(s.mutate('owner',p,'start_production','mine'),error('failed-precondition','WORKER_REQUIRED'));
 p=await s.mutate('owner',p,'assign_worker','mine');
 await assert.rejects(s.mutate('owner',p,'assign_worker','mine'),error('failed-precondition','WORKER_ALREADY_ASSIGNED'));
 await assert.rejects(s.mutate('owner',p,'assign_worker','wood'),error('resource-exhausted','NO_AVAILABLE_WORKERS'));
 p=await s.mutate('owner',p,'start_production','mine');
 const gold=p.resources.gold;
 s.tick(90_000);p=await s.snapshot('owner');assert.equal(row(p,'mine').stock,2);
 p=await s.mutate('owner',p,'stop_production','mine');
 s.tick(120_000);p=await s.snapshot('owner');assert.equal(row(p,'mine').stock,2);
 p=await s.mutate('owner',p,'collect_production','mine');assert.equal(p.resources.gold,gold+2);
 p=await s.mutate('owner',p,'start_production','mine');s.tick(60_000);
 p=await s.mutate('owner',p,'unassign_worker','mine');
 assert.equal(row(p,'mine').active,false);assert.equal(row(p,'mine').workers,0);assert.equal(row(p,'mine').stock,2);
 p=await s.mutate('owner',p,'assign_worker','wood');
 p=await s.mutate('owner',p,'collect_production','mine');
 assert.equal(p.resources.gold,gold+4);
 assert.equal(p.production.hiredWorkers,1);assert.equal(p.production.availableWorkers,0);
 assert.equal(row(p,'wood').workers,1);assert.equal(row(p,'mine').workers,0);
});

test('fractional minutes survive ordinary collection and backwards clocks cannot produce duplicate units',async()=>{
 const s=store();let p=await runSite(s,await building(s),'wood');
 const start=s.clock,wood=p.resources.wood;
 s.tick(90_000);
 assert.equal(row(await s.snapshot('owner'),'wood').nextTickAtMs,start+120_000);
 p=await s.mutate('owner',p,'collect_production','wood');
 assert.equal(p.resources.wood,wood+4);
 s.clock=start+119_999;assert.equal(row(await s.snapshot('owner'),'wood').stock,0);
 s.clock=start+120_000;assert.equal(row(await s.snapshot('owner'),'wood').stock,4);
 p=await s.mutate('owner',p,'collect_production','wood');assert.equal(p.resources.wood,wood+8);
 s.clock=start+10_000;assert.equal(row(await s.snapshot('owner'),'wood').stock,0);
 s.clock=start+120_000;assert.equal(row(await s.snapshot('owner'),'wood').stock,0);
 s.clock=start+180_000;assert.equal(row(await s.snapshot('owner'),'wood').stock,4);
});

test('farm upgrades settle old-rate whole minutes before new rate and cannot backdate new output',async()=>{
 const s=store();let p=await building(s);
 p=await s.mutate('owner',p,'expand');p=await runSite(s,p,'farm');
 s.tick(90_000);
 p=await s.mutate('owner',p,'farm');
 assert.equal(row(p,'farm').stock,5);assert.equal(row(p,'farm').unitsPerMinute,6);
 s.tick(30_000);assert.equal(row(await s.snapshot('owner'),'farm').stock,5);
 s.tick(30_000);p=await s.snapshot('owner');assert.equal(row(p,'farm').stock,11);
 p=await s.mutate('owner',p,'collect_production','farm');assert.equal(p.resources.wheat,11);
});

test('exact claim/hire replays, forged fields, old IDs and races cannot duplicate or cross accounts',async()=>{
 const s=store();let p=await building(s);await legacyEnter(s,'neighbor');
 const raw={action:'hire_worker',requestId:'valid_hire_worker_00001',expectedRevision:p.ownRevision};
 p=await s.request('owner',raw);const writes=s.writes,gold=p.resources.gold;
 const again=await s.request('owner',raw);
 assert(again.receipt.replayed);assert.equal(again.resources.gold,gold);assert.equal(s.writes,writes);assert.equal(again.production.hiredWorkers,1);
 await assert.rejects(s.request('owner',{...raw,expectedRevision:p.ownRevision}),error('invalid-argument','REQUEST_ID_REUSED'));
 const invalid={action:'assign_worker',requestId:'valid_assign_00001',expectedRevision:p.ownRevision,site:'mine'};
 for(const bad of [{...invalid,uid:'neighbor'},{...invalid,seat:1},{...invalid,price:0},{...invalid,nowMs:s.clock+10**9},{...invalid,count:5},{...invalid,resource:'gold'}])await assert.rejects(s.request('owner',bad),{code:'invalid-argument'});
 await assert.rejects(s.request('owner',{...invalid,site:'__proto__'}),error('invalid-argument','PRODUCTION_SITE_INVALID'));
 await assert.rejects(s.request('owner',{...invalid,site:'unknown'}),error('invalid-argument','PRODUCTION_SITE_INVALID'));
 await assert.rejects(s.request('owner',{...invalid,site:null}),error('invalid-argument','PRODUCTION_SITE_INVALID'));
 p=await s.request('owner',invalid);
 await assert.rejects(s.request('owner',{...invalid,site:'wood'}),error('invalid-argument','REQUEST_ID_REUSED'));
 await assert.rejects(s.request('owner',{...raw,expectedRevision:p.ownRevision}),error('invalid-argument','REQUEST_ID_REUSED'));
 p=await s.mutate('owner',p,'start_production','mine');s.tick(120_000);
 const claim={action:'collect_production',site:'mine',requestId:'valid_collect_00001',expectedRevision:p.ownRevision};
 const race=await Promise.allSettled([s.request('owner',claim),s.request('owner',{...claim,requestId:'valid_collect_00002'})]);
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.equal(race.filter(r=>r.status==='rejected').length,1);
 const result=race.find(r=>r.status==='fulfilled').value;
 assert.equal(result.resources.gold,gold+4);
 s.tick(60_000);const replayed=await s.request('owner',claim);
 assert.equal(replayed.receipt.replayed,true);assert.equal(replayed.receipt.amount,4);assert.equal(replayed.resources.gold,gold+4);
 assert.equal(row(replayed,'mine').stock,2);
 await assert.rejects(s.mutate('neighbor',await s.snapshot('neighbor'),'collect_production','mine'),error('failed-precondition','PRODUCTION_SITE_LOCKED'));
 assert.equal((await s.snapshot('neighbor')).resources.gold,500);
});

test('insufficient funds, corrupt production data, anonymous and unknown members are rejected without new writes',async()=>{
 const s=store();await assert.rejects(s.request('',{action:'snapshot'}),{code:'unauthenticated'});
 let p=await building(s);
 const rec=s.docs.get(playerPath('owner'));rec.resources.gold=PRODUCTION_CATALOG.hireGold-1;
 const before=s.writes;
 await assert.rejects(s.mutate('owner',p,'hire_worker'),error('resource-exhausted','RESOURCES_INSUFFICIENT'));
 assert.equal(s.writes,before);
 rec.resources.gold=500;rec.production.hiredWorkers=0;rec.production.sites.mine.workers=1;
 await assert.rejects(s.snapshot('owner'),error('failed-precondition','PRODUCTION_STATE_INVALID'));
 assert.equal(s.writes,before);
 await assert.rejects(s.request('stranger',{action:'hire_worker',requestId:'valid_hire_unknown_1',expectedRevision:0}),{code:'failed-precondition'});
 assert.equal(s.writes,before);
});

test('clock captured once across transaction retry; abandoned attempt cannot credit resources or move production time',async()=>{
 const s=store();let p=await runSite(s,await building(s),'mine');s.tick(60_000);
 const old=s.docs.get(playerPath('owner')).resources.gold,raw={action:'collect_production',site:'mine',requestId:'claim_transaction_retry_001',expectedRevision:p.ownRevision};
 let timeReads=0,attempts=0;
 const retryStore={run:async work=>{
  // First simulated attempt reads correct committed data but discards all writes.
  await work({read:async path=>structuredClone(s.docs.get(path)??null),write:()=>{},create:()=>{},serverTime:()=>s.clock});
  attempts++;s.tick(10*60_000);
  attempts++;return s.run(work);
 }};
 const result=await strategyAction(retryStore,'owner',raw,{now:()=>{timeReads++;return s.clock;}});
 assert.equal(timeReads,1);assert.equal(attempts,2);assert.equal(result.receipt.amount,2);
 assert.equal(result.resources.gold,old+2);
 const next=await s.snapshot('owner');assert.equal(row(next,'mine').stock,20);
});
