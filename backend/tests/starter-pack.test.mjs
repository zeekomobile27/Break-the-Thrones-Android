import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction,STRATEGY_PRICES,MAX_HOME_LEVEL} from '../src/strategy.mjs';
import {STARTER_PACK_RESOURCES} from '../src/starter-pack.mjs';
const player=uid=>'lotv_strategy_v2_players/'+uid;
const village='lotv_strategy_v2_villages/village-000001';
// Serial transactions + a retry simulation exercising atomic writes. Nothing
// contacts a real Firebase project or modifies an account outside this fixture.
function store(){
 const data=new Map();let chain=Promise.resolve(),writes=0;
 return {data,get writes(){return writes;},run(fn){const task=chain.then(async()=>{
  const pending=new Map();let wrote=false;
  const tx={read:async k=>{assert(!wrote);return structuredClone(data.get(k)??null);},
   readMany:async keys=>{assert(!wrote);return keys.map(k=>structuredClone(data.get(k)??null));},
   create:(k,v)=>{wrote=true;assert(!data.has(k));pending.set(k,structuredClone(v));},
   write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v));},serverTime:()=>1};
  const out=await fn(tx);for(const [k,v] of pending){data.set(k,v);writes++;}return out;
 });chain=task.catch(()=>{});return task;}};
}
const enter=(s,u)=>strategyAction(s,u,{action:'enter',name:'دار الوادي'},{now:()=>1});
const snapshot=(s,u)=>strategyAction(s,u,{action:'snapshot'},{now:()=>1});
const claim=(s,u,revision,id='starter_request_001')=>strategyAction(s,u,{action:'claim_starter_pack',expectedRevision:revision,requestId:id},{now:()=>2});
test('new or existing accounts get one optional, private starter grant without altering existing balances or village',async()=>{
 const s=store(),a=await enter(s,'owner'),b=await enter(s,'friend');
 assert.equal(a.starterPack.claimed,false);assert.deepEqual(a.starterPack.resources,STARTER_PACK_RESOURCES);
 // An existing/legacy player with resources already spent retains all state and gets the same pack.
 const before=s.data.get(player('owner'));before.resources.gold=23;before.resources.wheat=6;
 const beforeOther=structuredClone(s.data.get(player('friend'))),beforeVillage=structuredClone(s.data.get(village)),n=s.writes;
 const r=await claim(s,'owner',a.ownRevision);
 assert.equal(r.starterPack.claimed,true);
 assert.equal(r.resources.gold,23+STARTER_PACK_RESOURCES.gold);
 assert.equal(r.resources.wheat,6+STARTER_PACK_RESOURCES.wheat);
 assert.deepEqual(s.data.get(player('owner')).starterPackClaim,{version:1,claimedAtMs:2});
 assert.deepEqual(beforeVillage,s.data.get(village));assert.deepEqual(beforeOther,s.data.get(player('friend')));
 assert.equal(r.revision,b.revision);assert.equal(r.ownRevision,a.ownRevision+1);assert.equal(s.writes,n+1);
 assert.equal((await snapshot(s,'owner')).starterPack.claimed,true);
 assert.equal((await snapshot(s,'friend')).starterPack.claimed,false);
 assert(!Object.hasOwn(r.plots[0],'starterPack'));assert(!JSON.stringify(r).includes('friend'));
});
test('exact retries, fresh IDs, concurrent attempts and reconnect cannot duplicate a starter claim',async()=>{
 const s=store();await enter(s,'owner');
 const races=await Promise.allSettled([claim(s,'owner',0,'starter_request_001'),claim(s,'owner',0,'starter_request_002')]);
 assert.equal(races.filter(x=>x.status==='fulfilled').length,1);
 const actual=races.find(x=>x.status==='fulfilled').value,n=s.writes;
 const replay=await claim(s,'owner',0,actual.receipt.requestId);
 assert.equal(replay.receipt.replayed,true);assert.deepEqual(actual.resources,replay.resources);assert.equal(s.writes,n);
 await assert.rejects(claim(s,'owner',1,'starter_request_003'),/STARTER_PACK_ALREADY_CLAIMED/);
 const upgraded=await strategyAction(s,'owner',{action:'upgrade',expectedRevision:1,requestId:'starter_then_build_001'});
 await assert.rejects(claim(s,'owner',upgraded.ownRevision,'starter_request_004'),/STARTER_PACK_ALREADY_CLAIMED/);
 assert.equal((await enter(s,'owner')).starterPack.claimed,true);
});
test('malformed markers, forged amount/seat/target, unknown account and overflow fail closed',async()=>{
 const s=store();await enter(s,'owner');await enter(s,'friend');const n=s.writes;
 const base={action:'claim_starter_pack',expectedRevision:0,requestId:'starter_request_001'};
 for(const extra of [{gold:999999},{resources:{gold:999999}},{seat:1},{uid:'friend'},{version:2}])
  await assert.rejects(strategyAction(s,'owner',{...base,...extra}),{code:'invalid-argument'});
 await assert.rejects(claim(s,'new',0),/STRATEGY_ENTER_REQUIRED/);
 await assert.rejects(claim(s,'',0),{code:'unauthenticated'});
 const row=s.data.get(player('owner'));
 row.resources.gold=Number.MAX_SAFE_INTEGER;
 await assert.rejects(claim(s,'owner',0),/RESOURCE_LIMIT/);
 row.resources.gold=0;row.starterPackClaim={version:1};
 await assert.rejects(claim(s,'owner',0),/STARTER_PACK_STATE_INVALID/);
 assert.equal(s.writes,n);assert.equal(row.resources.gold,0);
});
test('Firestore retry discards abandoned writes and credits exactly one permanent grant',async()=>{
 const s=store();await enter(s,'owner');const initial=structuredClone(s.data),realRun=s.run.bind(s);let count=0;
 s.run=async fn=>{
  await fn({read:async k=>structuredClone(initial.get(k)??null),
   readMany:async keys=>keys.map(k=>structuredClone(initial.get(k)??null)),
   write(){count++},create(){assert.fail('unexpected create')},serverTime:()=>1});
  return realRun(fn);
 };
 const n=s.writes;const r=await claim(s,'owner',0);assert.equal(count,1);assert.equal(s.writes,n+1);
 assert.equal(r.resources.gold,initial.get(player('owner')).resources.gold+STARTER_PACK_RESOURCES.gold);
});
test('preserves prior prices; free starter and real worker production support progression through level 10, no paid shortcut',async()=>{
 assert.equal(MAX_HOME_LEVEL,10);assert.equal(STRATEGY_PRICES.home.length,10);
 assert.deepEqual(STRATEGY_PRICES.home.slice(0,5),[
  {gold:10,wood:20,stone:20,marble:0},{gold:30,wood:45,stone:50,marble:0},
  {gold:75,wood:90,stone:100,marble:0},{gold:150,wood:150,stone:160,marble:20},
  {gold:300,wood:250,stone:270,marble:60}]);
 const s=store();let r=await enter(s,'owner');await enter(s,'neighbor');
 let now=2,n=0;
 const action=async(action,site)=>{
  r=await strategyAction(s,'owner',{action,expectedRevision:r.ownRevision,requestId:'economy_action_'+String(++n).padStart(5,'0'),...(site?{site}:{})},{now:()=>now});
 };
 await action('claim_starter_pack');
 for(const site of ['farm','mine','marble','wood','stone']){
  await action('hire_worker');await action('assign_worker',site);await action('start_production',site);
 }
 while(r.plots[0].homeTier<5)await action('upgrade');
 await action('expand');await action('farm');
 assert.equal(r.plots[0].homeTier,5);assert.equal(r.plots[0].farmTier,1);
 let cycles=0;
 while(r.plots[0].homeTier<MAX_HOME_LEVEL){
  assert(++cycles<=48,'free progression should be reachable after bounded production cycles');
  now+=30*60_000;
  for(const site of ['farm','mine','marble','wood','stone'])await action('collect_production',site);
  for(let k=0;k<5&&r.plots[0].homeTier<MAX_HOME_LEVEL;k++){
   const cost=STRATEGY_PRICES.home[r.plots[0].homeTier];
   if(Object.entries(cost).some(([key,amount])=>r.resources[key]<amount))break;
   await action('upgrade');
  }
 }
 assert.equal(r.plots[1].homeTier,1);assert.equal(r.plots[0].homeTier,10);assert.equal(s.data.get(player('owner')).homeTier,10);
 await assert.rejects(action('upgrade'),/HOME_LEVEL_INVALID/);
 assert.equal((await snapshot(s,'neighbor')).plots[0].homeTier,10);
});

test('new players inherit the level-one resident house without cost; existing legacy site remains level zero until explicit build',async()=>{
 const s=store();const a=await enter(s,'new');
 assert.equal(a.plots[a.ownSeat].homeTier,1);assert.equal(a.resources.gold,500);
 assert.equal(a.production.sites.mine.unlocked,true);
 await assert.rejects(strategyAction(s,'new',{action:'build',expectedRevision:0,requestId:'starter_new_build_001'}),/HOME_ALREADY_BUILT/);
 const legacy=await enter(s,'legacy'),p=s.data.get(player('legacy'));
 p.homeTier=0;s.data.get(village).slots[legacy.ownSeat].homeTier=0;p.resources.gold=72;
 const n=s.writes,rejoined=await enter(s,'legacy');
 assert.equal(rejoined.plots[legacy.ownSeat].homeTier,0);assert.equal(rejoined.resources.gold,72);assert.equal(s.writes,n);
 const pack=await claim(s,'legacy',0);assert.equal(pack.plots[legacy.ownSeat].homeTier,0);
 const built=await strategyAction(s,'legacy',{action:'build',expectedRevision:1,requestId:'starter_legacy_build_01'});
 assert.equal(built.plots[legacy.ownSeat].homeTier,1);assert.equal(built.resources.gold,72+STARTER_PACK_RESOURCES.gold-10);
});

test('free onramp earns all five resources and supports sustainable progression without market arbitrage',async()=>{
 const minute=60_000,day=86_400_000,start=Date.UTC(2027,0,1,6);
 const sites=['farm','mine','marble','wood','stone'];
 // Exact catalog review, not a requirement to collect at any particular hour.
 // Reset the entire fixture for each voluntary playing cadence.
 async function simulate(cadence){
  const s=store();let now=start,n=0,visits=0,sales=0;
  let r=await strategyAction(s,'onramp',{action:'enter',name:'Test House'},{now:()=>now});
  const balances=(gold,wood,stone,marble,wheat)=>assert.deepEqual(r.resources,{gold,wood,stone,marble,wheat});
  const act=async(action,fields={})=>{
   r=await strategyAction(s,'onramp',{action,expectedRevision:r.ownRevision,requestId:'onramp_regression_'+String(++n).padStart(7,'0'),...fields},{now:()=>now});return r;
  };
  balances(500,400,400,80,0);assert.equal(r.plots[r.ownSeat].homeTier,1);
  await act('claim_starter_pack');balances(800,650,700,120,100);
  await act('upgrade');balances(770,605,650,120,100);assert.equal(r.plots[r.ownSeat].homeTier,2);
  for(const site of sites){await act('hire_worker');await act('assign_worker',{site});await act('start_production',{site});}
  balances(620,605,650,120,100);assert.equal(r.production.hiredWorkers,5);
  for(const site of sites){assert.equal(r.production.sites[site].workers,1);assert.equal(r.production.sites[site].active,true);}
  now+=5*minute;
  const expectedReceipts={farm:['wheat',25],mine:['gold',10],marble:['marble',5],wood:['wood',20],stone:['stone',15]};
  for(const site of sites){
   await act('collect_production',{site});
   assert.deepEqual([r.receipt.resource,r.receipt.amount],expectedReceipts[site]);
  }
  balances(630,625,665,125,125);
  for(let level=3;level<=5;level++){await act('upgrade');assert.equal(r.plots[r.ownSeat].homeTier,level);}
  balances(105,135,135,45,125);
  await act('expand');await act('farm');balances(55,80,82,45,125);
  assert.equal(r.plots[r.ownSeat].farmTier,1);
  await assert.rejects(act('upgrade'),/RESOURCES_INSUFFICIENT/);
  const milestones={5:5};
  while(r.plots[r.ownSeat].homeTier<MAX_HOME_LEVEL){
   assert(++visits<=48);
   // First regular visit 30 minutes after start, then 4-hour daytime gaps.
   // The longer overnight break really saturates capped production.
   if(cadence==='half-hour')now+=30*minute;
   else now=start+Math.floor((visits-1)/4)*day+[30,270,510,750][(visits-1)%4]*minute;
   for(const site of sites)await act('collect_production',{site});
   if(cadence==='surplus'){
    while(r.resources.wheat>=125&&r.market.remaining>0){
     await act('market_sell',{good:'wheat',marketVersion:r.market.version});sales++;
     assert.equal(r.receipt.marketTrade.quantity,25);assert.equal(r.receipt.marketTrade.gold,6);
     assert(r.resources.wheat>=100);
    }
   }
   while(r.plots[r.ownSeat].homeTier<MAX_HOME_LEVEL&&Object.entries(STRATEGY_PRICES.home[r.plots[r.ownSeat].homeTier]).every(([key,amount])=>r.resources[key]>=amount)){
    await act('upgrade');milestones[r.plots[r.ownSeat].homeTier]=(now-start)/minute;
   }
  }
  assert(Object.values(r.resources).every(n=>Number.isSafeInteger(n)&&n>=0));
  assert.equal(s.data.get(player('onramp')).homeTier,10);
  return {visits,sales,milestones,resources:r.resources};
 }
 assert.deepEqual(await simulate('half-hour'),{
  visits:43,sales:0,milestones:{5:5,6:185,7:395,8:635,9:935,10:1295},
  resources:{gold:5,wood:3030,stone:1482,marble:770,wheat:4425}
 });
 assert.deepEqual(await simulate('four-daily-visits'),{
  visits:44,sales:0,milestones:{5:5,6:1710,7:4350,8:7230,9:10830,10:15150},
  resources:{gold:55,wood:3130,stone:1557,marble:795,wheat:4525}
 });
 assert.deepEqual(await simulate('surplus'),{
  visits:31,sales:125,milestones:{5:5,6:750,7:2910,8:4830,9:7710,10:10590},
  resources:{gold:25,wood:1570,stone:387,marble:405,wheat:100}
 });
});
