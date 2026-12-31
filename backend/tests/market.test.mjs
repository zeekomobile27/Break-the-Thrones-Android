import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction} from '../src/strategy.mjs';
import {MARKET_GOODS,MARKET_DAILY_LIMIT,MARKET_VERSION} from '../src/market.mjs';
const DAY=86400000;
const P=uid=>'lotv_strategy_v2_players/'+uid;
const V='lotv_strategy_v2_villages/village-000001';
function fixture(){
 const data=new Map();let chain=Promise.resolve(),writes=0,clock=DAY*20000+1000,n=0;
 const s={data,get writes(){return writes},get clock(){return clock},set clock(v){clock=v},
  run(fn){
   const work=chain.then(async()=>{
    let wrote=false;const pending=new Map();
    const read=k=>{assert(!wrote);return structuredClone(data.get(k)??null)};
    const result=await fn({read:async k=>read(k),readMany:async ks=>ks.map(read),
     create:(k,v)=>{assert(!data.has(k));wrote=true;pending.set(k,structuredClone(v))},
     write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v))},serverTime:()=>clock});
    for(const [k,v] of pending){data.set(k,v);writes++}
    return result;
   });chain=work.catch(()=>{});return work;
  },
  ask:(uid,raw)=>strategyAction(s,uid,raw,{now:()=>clock}),
  enter:(uid)=>s.ask(uid,{action:'enter',name:'Test Estate'}),
  snapshot:(uid)=>s.ask(uid,{action:'snapshot'}),
  request(action,revision,extra={}){return {action,expectedRevision:revision,requestId:'market_fixture_'+String(++n).padStart(8,'0'),...extra}},
  trade(uid,r,action,good){return s.ask(uid,s.request(action,r.ownRevision,{good,marketVersion:MARKET_VERSION}))},
  action(uid,r,action,site){return s.ask(uid,s.request(action,r.ownRevision,site?{site}:{}))}
 };
 return s;
}
test('fixed NPC quotes disallow arbitrage: every round trip loses only quoted gold, no material minting',async()=>{
 const s=fixture();let r=await s.enter('owner');await s.enter('neighbor');
 const oldVillage=structuredClone(s.data.get(V)),other=structuredClone(s.data.get(P('neighbor')));
 const player=s.data.get(P('owner'));player.storyV1={sentinel:'story'};player.heroV1={sentinel:'hero'};
 const grant=await s.action('owner',r,'claim_starter_pack');r=grant;
 const claim=structuredClone(s.data.get(P('owner')).starterPackClaim);
 const oldGold=r.resources.gold,n=s.writes;
 let loss=0;
 for(const [good,quote] of Object.entries(MARKET_GOODS)){
  const starting=r.resources[good];assert(quote.buyGold>quote.sellGold);
  r=await s.trade('owner',r,'market_buy',good);
  assert.equal(r.resources[good],starting+quote.quantity);
  assert.deepEqual(r.receipt.marketTrade,{good,version:1,quantity:quote.quantity,gold:quote.buyGold});
  r=await s.trade('owner',r,'market_sell',good);
  assert.equal(r.resources[good],starting);assert.equal(r.receipt.marketTrade.gold,quote.sellGold);
  loss+=quote.buyGold-quote.sellGold;
 }
 assert.equal(r.resources.gold,oldGold-loss);assert.equal(r.market.remaining,MARKET_DAILY_LIMIT-8);assert.equal(s.writes,n+8);
 assert.deepEqual(s.data.get(V),oldVillage);assert.deepEqual(s.data.get(P('neighbor')),other);
 assert.deepEqual(s.data.get(P('owner')).starterPackClaim,claim);
 assert.deepEqual(s.data.get(P('owner')).storyV1,{sentinel:'story'});
 assert.deepEqual(s.data.get(P('owner')).heroV1,{sentinel:'hero'});
 assert(!JSON.stringify(r.plots).includes('marketDayV1'));
});
test('exact receipt is replayable only with the exact action, item and quote version; racing requests commit once',async()=>{
 const s=fixture(),r=await s.enter('owner');
 const raw=s.request('market_buy',r.ownRevision,{good:'wood',marketVersion:1});
 const second={...raw,requestId:'different_trade_00001'};
 const both=await Promise.allSettled([s.ask('owner',raw),s.ask('owner',second)]);
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
 const committed=both.find(x=>x.status==='fulfilled').value,n=s.writes;
 const used=committed.receipt.requestId===raw.requestId?raw:second;
 const again=await s.ask('owner',used);
 assert(again.receipt.replayed);assert.deepEqual(again.resources,committed.resources);assert.equal(s.writes,n);
 for(const changed of [{...used,good:'stone'},{...used,action:'market_sell'},{...used,marketVersion:2}])
  await assert.rejects(s.ask('owner',changed),/REQUEST_ID_REUSED/);
 const next=await s.trade('owner',again,'market_sell','wood');
 await assert.rejects(s.ask('owner',used),/STRATEGY_STATE_CHANGED/);
 assert.equal(next.market.remaining,MARKET_DAILY_LIMIT-2);
});
test('shared quota is server UTC day, bounded with no backward-clock reset or writes on observation',async()=>{
 const s=fixture();let r=await s.enter('owner');
 const when=s.clock;
 for(let i=0;i<MARKET_DAILY_LIMIT;i++)r=await s.trade('owner',r,i%2?'market_sell':'market_buy','wood');
 assert.equal(r.market.remaining,0);const n=s.writes;
 await assert.rejects(s.trade('owner',r,'market_buy','wood'),/MARKET_DAILY_LIMIT/);
 s.clock=when-DAY;assert.equal((await s.snapshot('owner')).market.remaining,0);
 await assert.rejects(s.trade('owner',r,'market_sell','wood'),/MARKET_DAILY_LIMIT/);
 s.clock=when+DAY;const changed=await s.snapshot('owner');assert.equal(changed.market.remaining,MARKET_DAILY_LIMIT);
 assert.equal(s.writes,n);r=await s.trade('owner',changed,'market_buy','wood');assert.equal(r.market.remaining,MARKET_DAILY_LIMIT-1);
});
test('forged quantities/price/UID/clock, invalid good, stale quote, missing balances, overflow and legacy lock fail closed',async()=>{
 const s=fixture();let r=await s.enter('owner');const p=s.data.get(P('owner')),n=s.writes;
 const raw=s.request('market_buy',r.ownRevision,{good:'wood',marketVersion:1});
 for(const extra of [{amount:99},{gold:0},{price:0},{quantity:100000},{uid:'victim'},{seat:2},{nowMs:0},{good:'__proto__'},{good:'gold'},{marketVersion:0.5}])
  await assert.rejects(s.ask('owner',{...raw,...extra}),{code:'invalid-argument'});
 await assert.rejects(s.ask('owner',{...raw,marketVersion:2}),/MARKET_QUOTE_CHANGED/);
 await assert.rejects(s.ask('',raw),{code:'unauthenticated'});
 await assert.rejects(s.ask('not_registered',raw),/STRATEGY_ENTER_REQUIRED/);
 p.resources.gold=0;await assert.rejects(s.ask('owner',raw),/RESOURCES_INSUFFICIENT/);
 p.resources.gold=500;p.resources.wood=Number.MAX_SAFE_INTEGER;await assert.rejects(s.ask('owner',raw),/RESOURCE_LIMIT/);
 p.resources.wood=400;p.resources.wheat=0;
 await assert.rejects(s.ask('owner',{...raw,good:'wheat',action:'market_sell'}),/RESOURCES_INSUFFICIENT/);
 p.resources.gold=Number.MAX_SAFE_INTEGER;await assert.rejects(s.ask('owner',{...raw,action:'market_sell'}),/RESOURCE_LIMIT/);
 p.resources.gold=500;p.homeTier=0;s.data.get(V).slots[p.seat].homeTier=0;
 assert.equal((await s.snapshot('owner')).market.unlocked,false);
 await assert.rejects(s.ask('owner',raw),/MARKET_LOCKED/);
 assert.equal(s.writes,n);
});
test('starter and real production: sale of one wheat bundle earns less than mining in the same period; trade aids shortages, not free resources',async()=>{
 const s=fixture();let r=await s.enter('owner');
 r=await s.action('owner',r,'claim_starter_pack');
 for(const site of ['farm','mine']){
  r=await s.action('owner',r,'hire_worker');
  r=await s.action('owner',r,'assign_worker',site);
  r=await s.action('owner',r,'start_production',site);
 }
 const wheat=r.resources.wheat,old=r.resources.gold;
 s.clock+=5*60000;
 r=await s.action('owner',r,'collect_production','farm');
 assert.equal(r.resources.wheat,wheat+25);
 r=await s.action('owner',r,'collect_production','mine');
 assert.equal(r.resources.gold,old+10);
 r=await s.trade('owner',r,'market_sell','wheat');
 assert.equal(r.resources.wheat,wheat);assert.equal(r.resources.gold,old+16);
 assert(MARKET_GOODS.wheat.sellGold<10);
 const previousMarble=r.resources.marble,gold=r.resources.gold;
 r=await s.trade('owner',r,'market_buy','marble');
 assert.equal(r.resources.marble,previousMarble+10);assert.equal(r.resources.gold,gold-24);
 r=await s.action('owner',r,'upgrade');assert.equal(r.plots[r.ownSeat].homeTier,2);
});
test('transaction retry discards first attempt and charges one trade; malformed persisted limits reject without writes',async()=>{
 const s=fixture(),r=await s.enter('owner'),raw=s.request('market_buy',r.ownRevision,{good:'wood',marketVersion:1}),n=s.writes;
 const copy=structuredClone(s.data);let discarded=0;
 const retry={run:async fn=>{
  await fn({read:async k=>structuredClone(copy.get(k)??null),write:()=>{discarded++},create:()=>{throw Error('Unexpected create')},serverTime:()=>s.clock});
  return s.run(fn);
 }};
 const result=await strategyAction(retry,'owner',raw,{now:()=>s.clock});
 assert.equal(discarded,1);assert.equal(s.writes,n+1);
 assert.equal(result.resources.wood,r.resources.wood+20);assert.equal(result.market.remaining,MARKET_DAILY_LIMIT-1);
 const p=s.data.get(P('owner'));p.marketDayV1={day:0,count:999};
 await assert.rejects(s.snapshot('owner'),/MARKET_STATE_INVALID/);assert.equal(s.writes,n+1);
});
