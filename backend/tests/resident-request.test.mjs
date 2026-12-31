import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction,NPC_HOME_COUNT} from '../src/strategy.mjs';
import {residentOffer,RESIDENT_HOME_COUNT} from '../src/resident-request.mjs';
const DAY=86400000,P=u=>'lotv_strategy_v2_players/'+u,V='lotv_strategy_v2_villages/village-000001';
function fixture(){
 const data=new Map();let queue=Promise.resolve(),clock=DAY*20000+1000,writes=0,n=0;
 const s={data,get clock(){return clock},set clock(v){clock=v},get writes(){return writes},run(fn){
  const work=queue.then(async()=>{
   let wrote=false;const pending=new Map();
   const read=k=>{assert(!wrote);return structuredClone(data.get(k)??null)};
   const out=await fn({read:async k=>read(k),readMany:async ks=>ks.map(read),
    create:(k,v)=>{assert(!data.has(k));wrote=true;pending.set(k,structuredClone(v))},
    write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v))},serverTime:()=>clock});
   for(const [k,v] of pending){data.set(k,v);writes++}
   return out;
  });queue=work.catch(()=>{});return work;
 },ask:(u,raw)=>strategyAction(s,u,raw,{now:()=>clock}),enter(u){return s.ask(u,{action:'enter',name:'Test Estate'})},snapshot(u){return s.ask(u,{action:'snapshot'})},
 make(r,action,extra={}){return {action,expectedRevision:r.ownRevision,requestId:'resident_fixture_'+String(++n).padStart(8,'0'),...extra}},
 act(u,r,action,extra={}){return s.ask(u,s.make(r,action,extra))},
 request(r){const c=r.residentRequest;return s.make(r,'deliver_resident_request',{contractId:c.contractId,residentIndex:c.residentIndex,contractDay:c.day,contractVersion:c.version})},
 deliver(u,r){return s.ask(u,s.request(r))}};
 return s;
}
test('a server-owned offer rotates among existing 20 house identities; same village/day stable and no snapshot writes',async()=>{
 assert.equal(RESIDENT_HOME_COUNT,NPC_HOME_COUNT);assert.equal(NPC_HOME_COUNT,20);
 const s=fixture(),a=await s.enter('owner'),b=await s.enter('neighbor'),n=s.writes;
 const c=a.residentRequest;assert.deepEqual(c,b.residentRequest);
 assert.equal(c.residentIndex,0);assert.equal(c.contractId,'resident-v1-1-20000-0');
 assert.equal(c.resource,'wheat');assert.equal(c.quantity,10);assert.equal(c.reputation,2);assert.equal(c.expiresAtMs,20001*DAY);
 for(let i=0;i<20;i++){
  const quote=residentOffer(1,20000+i);
  assert.equal(quote.residentIndex,i);assert(quote.quantity>0);assert.equal(quote.reputation,2);
 }
 assert.equal(new Set(Array.from({length:20},(_,i)=>residentOffer(1,20000+i).residentIndex)).size,20);
 const r=await s.snapshot('owner');assert.deepEqual(r.residentRequest,c);assert.equal(s.writes,n);assert(!Object.hasOwn(s.data.get(P('owner')),'residentRequestV1'));
});
test('real produced surplus is debited once and reputation is private, no daily-task credit, gold, or village write',async()=>{
 const s=fixture();let r=await s.enter('owner');await s.enter('neighbor');
 r=await s.act('owner',r,'hire_worker');r=await s.act('owner',r,'assign_worker',{site:'farm'});r=await s.act('owner',r,'start_production',{site:'farm'});
 s.clock+=2*60_000;r=await s.act('owner',r,'collect_production',{site:'farm'});
 assert.equal(r.resources.wheat,10);assert.equal(r.dailyLife.tasks.grain.progress,10);
 const before=s.writes,other=structuredClone(s.data.get(P('neighbor'))),v=structuredClone(s.data.get(V)),p=s.data.get(P('owner'));
 p.storyV1={sentinel:true};p.heroV1={sentinel:true};p.marketDayV1={day:20000,count:0};p.starterPackClaim={version:1,claimedAtMs:1};
 const old=structuredClone(p),quote=r.residentRequest;
 r=await s.deliver('owner',r);
 assert.equal(r.resources.wheat,0);assert.equal(r.resources.gold,old.resources.gold);assert.equal(r.dailyLife.reputation,2);
 assert.equal(r.dailyLife.tasks.surplus.progress,0);assert.equal(r.dailyLife.tasks.grain.progress,10);
 assert.equal(r.residentRequest.completed,true);assert.equal(r.residentRequest.available,false);
 const {available,completed,...expected}=quote;assert.deepEqual(r.receipt.residentDelivery,expected);
 assert.deepEqual(s.data.get(V),v);assert.deepEqual(s.data.get(P('neighbor')),other);assert.equal(s.writes,before+1);
 const next=s.data.get(P('owner'));
 for(const key of ['storyV1','heroV1','marketDayV1','starterPackClaim','production'])assert.deepEqual(next[key],old[key]);
 assert.equal((await s.snapshot('neighbor')).dailyLife.reputation,0);assert.equal((await s.snapshot('neighbor')).residentRequest.completed,false);
});
test('racing or replayed deliveries cannot double debit, wrong home/contract replay rejected',async()=>{
 const s=fixture();let r=await s.enter('owner');r=await s.act('owner',r,'claim_starter_pack');
 const raw=s.request(r),both=await Promise.allSettled([s.ask('owner',raw),s.ask('owner',{...raw,requestId:'resident_race_00001'})]);
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
 const actual=both.find(x=>x.status==='fulfilled').value,n=s.writes,used={...raw,requestId:actual.receipt.requestId};
 const again=await s.ask('owner',used);assert(again.receipt.replayed);assert.deepEqual(again.resources,actual.resources);assert.equal(again.dailyLife.reputation,2);assert.equal(s.writes,n);
 for(const extra of [{residentIndex:1},{contractId:'resident-v1-1-20000-1'},{contractDay:20001},{contractVersion:2}])
  await assert.rejects(s.ask('owner',{...used,...extra}),/REQUEST_ID_REUSED/);
 await assert.rejects(s.deliver('owner',actual),/RESIDENT_ALREADY_DELIVERED/);
});
test('server UTC expiry and rotation: old quote cannot deliver new day; exact replay old delivery preserves original identity and no absence penalty',async()=>{
 const s=fixture();let r=await s.enter('owner');r=await s.act('owner',r,'claim_starter_pack');
 const old=s.request(r),before=s.writes,now=s.clock;s.clock=now+DAY;
 await assert.rejects(s.ask('owner',old),/RESIDENT_EXPIRED/);assert.equal(s.writes,before);
 r=await s.snapshot('owner');assert.equal(r.residentRequest.residentIndex,1);assert.equal(r.residentRequest.resource,'wood');
 const req=s.request(r);r=await s.ask('owner',req);
 assert(r.residentRequest.completed);assert.equal(r.resources.wood,642);assert.equal(r.dailyLife.reputation,2);
 const n=s.writes;s.clock=now;const back=await s.snapshot('owner');assert.equal(back.residentRequest.available,false);
 await assert.rejects(s.deliver('owner',back),/RESIDENT_UNAVAILABLE/);assert.equal(s.writes,n);
 s.clock=now+DAY*8;const replay=await s.ask('owner',req);assert(replay.receipt.replayed);assert.equal(replay.receipt.residentDelivery.day,20001);
 assert.equal(replay.dailyLife.reputation,2);assert.equal(replay.residentRequest.day,20008);assert.equal(replay.residentRequest.completed,false);assert.equal(s.writes,n);
});
test('insufficient material, wrong resident, stale catalog, forged quantity/price/time/UID and locked homes fail without debit',async()=>{
 const s=fixture(),r=await s.enter('owner'),p=s.data.get(P('owner')),n=s.writes,raw=s.request(r);
 await assert.rejects(s.ask('owner',raw),/RESOURCES_INSUFFICIENT/);
 for(const extra of [{quantity:1000},{resource:'gold'},{reputation:1000},{gold:100},{reward:1000},{uid:'neighbor'},{nowMs:DAY},{residentIndex:20},{contractDay:-1},{contractVersion:0.5},{contractId:'fake'}])
  await assert.rejects(s.ask('owner',{...raw,...extra}),{code:'invalid-argument'});
 await assert.rejects(s.ask('owner',{...raw,residentIndex:1}),/RESIDENT_WRONG_HOME/);
 await assert.rejects(s.ask('owner',{...raw,contractId:'resident-v1-1-20000-1'}),/RESIDENT_WRONG_HOME/);
 await assert.rejects(s.ask('owner',{...raw,contractVersion:2}),/RESIDENT_QUOTE_CHANGED/);
 await assert.rejects(s.ask('',raw),{code:'unauthenticated'});await assert.rejects(s.ask('missing',raw),/STRATEGY_ENTER_REQUIRED/);
 p.homeTier=0;s.data.get(V).slots[p.seat].homeTier=0;assert.equal((await s.snapshot('owner')).residentRequest.available,false);
 await assert.rejects(s.ask('owner',raw),/RESIDENT_UNAVAILABLE/);
 assert.equal(s.writes,n);
});
test('transaction retry commits one delivery and one reputation increase, malformed stored offer fails closed',async()=>{
 const s=fixture();let r=await s.enter('owner');r=await s.act('owner',r,'claim_starter_pack');
 const raw=s.request(r),n=s.writes,old=structuredClone(s.data),oldBalance=r.resources.wheat;let discarded=0;
 const retry={run:async fn=>{
  await fn({read:async k=>structuredClone(old.get(k)??null),write:()=>{discarded++},create:()=>{throw Error('unexpected create')},serverTime:()=>s.clock});
  return s.run(fn);
 }};
 r=await strategyAction(retry,'owner',raw,{now:()=>s.clock});
 assert.equal(discarded,1);assert.equal(s.writes,n+1);assert.equal(r.resources.wheat,oldBalance-10);assert.equal(r.dailyLife.reputation,2);
 s.data.get(P('owner')).residentRequestV1.quantity=999;
 await assert.rejects(s.snapshot('owner'),/RESIDENT_STATE_INVALID/);assert.equal(s.writes,n+1);
});

test('daily activity reputation max four plus separate resident delivery two; no daily task or spendable balance bonus',async()=>{
 const s=fixture();let r=await s.enter('owner');r=await s.act('owner',r,'claim_starter_pack');
 for(const site of ['farm','wood']){
  r=await s.act('owner',r,'hire_worker');r=await s.act('owner',r,'assign_worker',{site});r=await s.act('owner',r,'start_production',{site});
 }
 s.clock+=10*60_000;
 r=await s.act('owner',r,'collect_production',{site:'farm'});
 r=await s.act('owner',r,'collect_production',{site:'wood'});
 r=await s.act('owner',r,'market_sell',{good:'wheat',marketVersion:1});
 for(const task of ['grain','materials','surplus'])r=await s.act('owner',r,'claim_daily_task',{task,dailyVersion:1,dailyDay:r.dailyLife.day});
 assert.equal(r.dailyLife.reputation,4);
 const before={...r.resources};
 r=await s.deliver('owner',r);assert.equal(r.dailyLife.reputation,6);
 assert.deepEqual(r.resources,{...before,wheat:before.wheat-10});
 for(const task of ['grain','materials','surplus'])assert(r.dailyLife.tasks[task].claimed);
 await assert.rejects(s.deliver('owner',r),/RESIDENT_ALREADY_DELIVERED/);
});
