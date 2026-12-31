import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction} from '../src/strategy.mjs';
import {DAILY_TASKS} from '../src/daily-life.mjs';
const DAY=86400000;
const P=u=>'lotv_strategy_v2_players/'+u,V='lotv_strategy_v2_villages/village-000001';
function store(){
 const data=new Map();let chain=Promise.resolve(),clock=DAY*20000+1000,writes=0,n=0;
 const s={data,get clock(){return clock},set clock(value){clock=value},get writes(){return writes},run(fn){
  const work=chain.then(async()=>{
   const pending=new Map();let wrote=false;
   const read=k=>{assert(!wrote);return structuredClone(data.get(k)??null)};
   const out=await fn({read:async k=>read(k),readMany:async ks=>ks.map(read),
    create:(k,v)=>{assert(!data.has(k));wrote=true;pending.set(k,structuredClone(v))},
    write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v))},serverTime:()=>clock});
   for(const [k,v] of pending){data.set(k,v);writes++}
   return out;
  });chain=work.catch(()=>{});return work;
 },ask:(u,raw)=>strategyAction(s,u,raw,{now:()=>clock}),enter(u){return s.ask(u,{action:'enter',name:'Daily household'})},snapshot(u){return s.ask(u,{action:'snapshot'})},
 make(r,action,extra={}){return {action,expectedRevision:r.ownRevision,requestId:'daily_fixture_'+String(++n).padStart(9,'0'),...extra}},
 action(u,r,action,extra={}){return s.ask(u,s.make(r,action,extra))},
 claim(u,r,task){return s.action(u,r,'claim_daily_task',{task,dailyVersion:1,dailyDay:r.dailyLife.day})}};
 return s;
}
const progress=(r,key)=>r.dailyLife.tasks[key].progress;
async function working(s,r,sites,u='owner'){
 for(const site of sites){
  r=await s.action(u,r,'hire_worker');
  r=await s.action(u,r,'assign_worker',{site});
  r=await s.action(u,r,'start_production',{site});
 }
 return r;
}
test('only actual collection/sale progress; starter grants, visits, purchases, hiring or assignment give no fake task progress',async()=>{
 const s=store();let r=await s.enter('owner');await s.enter('neighbor');const n=s.writes;
 const initial=await s.snapshot('owner');
 assert.equal(s.writes,n);assert.equal(initial.dailyLife.reputation,0);assert(!Object.hasOwn(s.data.get(P('owner')),'dailyLifeV1'));
 await assert.rejects(s.claim('owner',r,'grain'),/DAILY_GOAL_REQUIRED/);
 r=await s.action('owner',r,'claim_starter_pack');
 r=await s.action('owner',r,'market_buy',{good:'wheat',marketVersion:1});
 r=await working(s,r,['farm','mine','wood','stone']);
 for(const key in DAILY_TASKS)assert.equal(progress(r,key),0);
 await assert.rejects(s.action('owner',r,'collect_production',{site:'farm'}),/PRODUCTION_EMPTY/);
 s.clock+=5*60_000;
 r=await s.action('owner',r,'collect_production',{site:'mine'});assert.equal(progress(r,'materials'),0);
 const farm=s.make(r,'collect_production',{site:'farm'});
 r=await s.ask('owner',farm);assert.equal(progress(r,'grain'),25);
 const writes=s.writes;const repeated=await s.ask('owner',farm);assert(repeated.receipt.replayed);assert.equal(progress(repeated,'grain'),25);assert.equal(s.writes,writes);
 r=await s.action('owner',r,'collect_production',{site:'wood'});assert.equal(progress(r,'materials'),20);
 r=await s.action('owner',r,'collect_production',{site:'stone'});assert.equal(progress(r,'materials'),30);
 r=await s.action('owner',r,'market_sell',{good:'wheat',marketVersion:1});assert.equal(progress(r,'surplus'),1);
 for(const key in DAILY_TASKS)assert.equal(r.dailyLife.tasks[key].claimed,false);
 assert.equal((await s.snapshot('neighbor')).dailyLife.reputation,0);
});
test('individual reputation claims are optional, isolated and exact; no gold/resources or village write',async()=>{
 const s=store();let r=await s.enter('owner');r=await working(s,r,['farm','wood']);s.clock+=10*60_000;
 r=await s.action('owner',r,'collect_production',{site:'farm'});r=await s.action('owner',r,'collect_production',{site:'wood'});r=await s.action('owner',r,'market_sell',{good:'wheat',marketVersion:1});
 const p=s.data.get(P('owner'));p.storyV1={sentinel:true};p.heroV1={sentinel:true};p.starterPackClaim={version:1,claimedAtMs:1};
 const oldResources={...r.resources},oldVillage=structuredClone(s.data.get(V)),before=s.writes,oldMarket=structuredClone(p.marketDayV1),oldProd=structuredClone(p.production);
 for(const [key,def] of Object.entries(DAILY_TASKS)){
  r=await s.claim('owner',r,key);assert.equal(r.receipt.dailyClaim.reputation,def.reputation);assert(r.dailyLife.tasks[key].claimed);
  await assert.rejects(s.claim('owner',r,key),/DAILY_ALREADY_CLAIMED/);
 }
 assert.equal(r.dailyLife.reputation,4);assert.deepEqual(r.resources,oldResources);assert.deepEqual(s.data.get(V),oldVillage);
 assert.equal(s.writes,before+3);assert.deepEqual(s.data.get(P('owner')).marketDayV1,oldMarket);assert.deepEqual(s.data.get(P('owner')).production,oldProd);
 assert.deepEqual(s.data.get(P('owner')).storyV1,{sentinel:true});assert.deepEqual(s.data.get(P('owner')).heroV1,{sentinel:true});
 assert.deepEqual(s.data.get(P('owner')).starterPackClaim,{version:1,claimedAtMs:1});
});
test('two claims at one revision commit once; exact replay including old day, no fresh-day reward by an old request',async()=>{
 const s=store();let r=await s.enter('owner');r=await s.action('owner',r,'market_sell',{good:'wood',marketVersion:1});
 const raw=s.make(r,'claim_daily_task',{task:'surplus',dailyVersion:1,dailyDay:r.dailyLife.day});
 const both=await Promise.allSettled([s.ask('owner',raw),s.ask('owner',{...raw,requestId:'other_daily_claim_001'})]);
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
 const actual=both.find(x=>x.status==='fulfilled').value,used={...raw,requestId:actual.receipt.requestId},n=s.writes;
 const replay=await s.ask('owner',used);assert(replay.receipt.replayed);assert.equal(replay.dailyLife.reputation,1);
 for(const changed of [{...used,task:'grain'},{...used,dailyVersion:2},{...used,dailyDay:used.dailyDay+1}])await assert.rejects(s.ask('owner',changed),/REQUEST_ID_REUSED/);
 s.clock+=DAY;const after=await s.ask('owner',used);assert(after.receipt.replayed);assert.equal(after.receipt.dailyClaim.day,used.dailyDay);
 assert.equal(after.dailyLife.reputation,1);assert.equal(progress(after,'surplus'),0);assert.equal(after.dailyLife.tasks.surplus.claimed,false);assert.equal(s.writes,n);
 const fresh={...used,expectedRevision:after.ownRevision,requestId:'midnight_old_day_0001'};
 await assert.rejects(s.ask('owner',fresh),/DAILY_DAY_CHANGED/);
});
test('server rollover retains reputation, backward clock never resets progress, no absence penalty or snapshot writes',async()=>{
 const s=store();let r=await s.enter('owner');
 r=await s.action('owner',r,'market_sell',{good:'wood',marketVersion:1});r=await s.claim('owner',r,'surplus');
 const before=s.writes,now=s.clock;
 s.clock=now-DAY;const back=await s.snapshot('owner');assert.equal(back.dailyLife.available,false);assert.equal(back.dailyLife.reputation,1);
 await assert.rejects(s.claim('owner',back,'surplus'),/DAILY_UNAVAILABLE/);
 s.clock=now+DAY*8;const after=await s.snapshot('owner');assert.equal(after.dailyLife.available,true);assert.equal(after.dailyLife.reputation,1);
 for(const key in DAILY_TASKS){assert.equal(progress(after,key),0);assert.equal(after.dailyLife.tasks[key].claimed,false)}
 assert.equal(s.writes,before);
 r=await s.action('owner',after,'market_sell',{good:'wood',marketVersion:1});assert.equal(progress(r,'surplus'),1);
 r=await s.claim('owner',r,'surplus');assert.equal(r.dailyLife.reputation,2);
});
test('forged inputs, stale day, bad version, old levels and malformed persisted progress reject without reward',async()=>{
 const s=store();const r=await s.enter('owner'),p=s.data.get(P('owner')),n=s.writes;
 const raw=s.make(r,'claim_daily_task',{task:'grain',dailyVersion:1,dailyDay:r.dailyLife.day});
 for(const extra of [{gold:99},{resources:{gold:1000}},{reputation:1000},{progress:25},{amount:25},{target:'victim'},{uid:'victim'},{nowMs:0},{task:'__proto__'},{task:'invalid'},{dailyVersion:0.5},{dailyDay:-1}])
  await assert.rejects(s.ask('owner',{...raw,...extra}),{code:'invalid-argument'});
 await assert.rejects(s.ask('owner',{...raw,dailyVersion:2}),/DAILY_CATALOG_CHANGED/);
 await assert.rejects(s.ask('owner',{...raw,dailyDay:raw.dailyDay+1}),/DAILY_DAY_CHANGED/);
 await assert.rejects(s.ask('',raw),{code:'unauthenticated'});
 await assert.rejects(s.ask('missing',raw),/STRATEGY_ENTER_REQUIRED/);
 p.homeTier=0;s.data.get(V).slots[p.seat].homeTier=0;assert.equal((await s.snapshot('owner')).dailyLife.available,false);
 await assert.rejects(s.ask('owner',raw),/DAILY_UNAVAILABLE/);
 p.homeTier=1;s.data.get(V).slots[p.seat].homeTier=1;
 p.dailyLifeV1={day:raw.dailyDay,reputation:0,progress:{grain:0,materials:0,surplus:0},claimed:['grain']};
 await assert.rejects(s.snapshot('owner'),/DAILY_STATE_INVALID/);
 assert.equal(s.writes,n);
});
test('transaction retry does not double count actual collection or reputation claim',async()=>{
 const s=store();let r=await s.enter('owner');r=await working(s,r,['farm']);s.clock+=5*60_000;
 let discarded=0;
 const retry={run:async fn=>{
  const before=structuredClone(s.data);
  await fn({read:async k=>structuredClone(before.get(k)??null),write:()=>{discarded++},create:()=>{throw Error('unexpected create')},serverTime:()=>s.clock});
  return s.run(fn);
 }};
 const n=s.writes,oldWheat=r.resources.wheat;
 r=await strategyAction(retry,'owner',s.make(r,'collect_production',{site:'farm'}),{now:()=>s.clock});
 assert.equal(r.resources.wheat,oldWheat+25);assert.equal(progress(r,'grain'),25);
 r=await strategyAction(retry,'owner',s.make(r,'claim_daily_task',{task:'grain',dailyVersion:1,dailyDay:r.dailyLife.day}),{now:()=>s.clock});
 assert.equal(r.dailyLife.reputation,1);assert.equal(s.writes,n+2);assert.equal(discarded,2);
});
