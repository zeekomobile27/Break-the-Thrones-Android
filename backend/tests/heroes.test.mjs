import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction} from '../src/strategy.mjs';
import {storyAction,STORY_BEATS} from '../src/story.mjs';
import {heroAction,READINESS_TRAINING_MS} from '../src/heroes.mjs';
const START=1800000000000;
const clock=(t=START)=>({now:()=>t});
function store(){
 const data=new Map();let chain=Promise.resolve(),writes=0;
 return {data,get writes(){return writes;},run(fn){const task=chain.then(async()=>{
  const pending=new Map();let wrote=false;
  const tx={read:async k=>{assert(!wrote);return structuredClone(data.get(k)??null);},create:(k,v)=>{wrote=true;assert(!data.has(k));pending.set(k,structuredClone(v));},write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v));},serverTime:()=>START};
  const out=await fn(tx);for(const [k,v] of pending){data.set(k,v);writes++;}return out;
 });chain=task.catch(()=>{});return task;}};
}
const enter=(s,u='owner')=>strategyAction(s,u,{action:'enter',name:'دار الوادي'},clock());
const own=(s,u='owner')=>s.data.get('lotv_strategy_v2_players/'+u);
const open=(s,u='owner',time=START)=>heroAction(s,u,{action:'open'},clock(time));
const act=(s,a,rev,time=START,id='hero_action_'+String(rev).padStart(8,'0'),uid='owner')=>heroAction(s,uid,{action:a,requestId:id,expectedRevision:rev,hero:'road-companion'},clock(time));
async function prepare(s){
 await enter(s);
 if(own(s).homeTier===0)await strategyAction(s,'owner',{action:'build',expectedRevision:0,requestId:'real_build_00001'},clock());
 if(own(s).homeTier===1)await strategyAction(s,'owner',{action:'upgrade',expectedRevision:own(s).revision,requestId:'real_upgrade_00001'},clock());
 await storyAction(s,'owner',{action:'open'},clock());
 for(let i=0;i<STORY_BEATS.length;i++)await storyAction(s,'owner',{action:'choose',expectedRevision:i,requestId:'story_choice_'+String(i).padStart(8,'0'),beat:STORY_BEATS[i].id,choice:STORY_BEATS[i].choices[0]},clock());
}
test('read-only locked panel never creates a hero; true chapter and home required',async()=>{
 const s=store();await enter(s);const w=s.writes,r=await open(s);
 assert.equal(r.level,0);assert.equal(r.lockedCompanions,2);assert(!r.recruitAvailable);assert.equal(s.writes,w);
 await assert.rejects(act(s,'recruit',0),{message:'HERO_REQUIREMENTS_NOT_MET'});
 await assert.rejects(heroAction(s,'owner',{action:'recruit',requestId:'forge_hero_001',expectedRevision:0,hero:'hero-2'},clock()),{message:'HERO_REQUEST_INVALID'});
});
test('one recruit and real free server-timed readiness; no economy or story changes',async()=>{
 const s=store();await prepare(s);const before=structuredClone(own(s)),shared=structuredClone(s.data.get('lotv_strategy_v2_villages/village-000001'));
 let r=await open(s);assert(r.recruitAvailable);
 r=await act(s,'recruit',0);assert.equal(r.level,1);assert.equal(r.lockedCompanions,2);
 const w=s.writes;assert((await act(s,'recruit',0)).receipt.replayed);assert.equal(s.writes,w);
 r=await act(s,'start_training',1);const due=START+READINESS_TRAINING_MS[1];assert.equal(r.training.readyAtMs,due);
 await assert.rejects(act(s,'finish_training',2,due-1),{message:'HERO_TRAINING_NOT_READY'});
 assert.equal((await open(s,'owner',due)).level,1);assert((await open(s,'owner',due)).training.ready);
 r=await act(s,'finish_training',2,due);assert.equal(r.level,2);
 r=await act(s,'start_training',3,due);const due2=due+READINESS_TRAINING_MS[2];assert.equal(r.training.readyAtMs,due2);
 r=await act(s,'finish_training',4,due2);assert.equal(r.level,3);assert.equal(r.trainingDurationMs,0);assert.equal(r.training,null);
 await assert.rejects(act(s,'start_training',5,due2),{message:'HERO_TRAINING_UNAVAILABLE'});
 const after=structuredClone(own(s));delete after.heroV1;assert.deepEqual(after,before);
 assert.deepEqual(s.data.get('lotv_strategy_v2_villages/village-000001'),shared);
});
test('replay after later actions stays read-only; different request reuse and stale rejected',async()=>{
 const s=store();await prepare(s);await act(s,'recruit',0);await act(s,'start_training',1);
 const w=s.writes,r=await act(s,'recruit',0);assert(r.receipt.replayed);assert.equal(r.revision,2);assert.equal(s.writes,w);
 await assert.rejects(act(s,'finish_training',0,START,'hero_action_00000000'),{message:'HERO_REQUEST_REUSED'});
 await assert.rejects(act(s,'finish_training',1,START,'fresh_random_id_01'),{message:'HERO_STATE_CHANGED'});
});
test('first unlock and training are exclusive under concurrent taps',async()=>{
 const s=store();await prepare(s);let race=await Promise.allSettled([act(s,'recruit',0,START,'race_recruit_0001'),act(s,'recruit',0,START,'race_recruit_0002')]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 race=await Promise.allSettled([act(s,'start_training',1,START,'race_start_0001'),act(s,'start_training',1,START,'race_start_0002')]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
});
test('account isolation and membership checks; no client-clock or paid fields',async()=>{
 const s=store();await prepare(s);await enter(s,'other');await act(s,'recruit',0);assert.equal((await open(s,'other')).level,0);
 for(const field of ['uid','paid','gold','clock','readyAtMs']){
  await assert.rejects(heroAction(s,'owner',{action:'open',[field]:99999999},clock()),{message:'HERO_REQUEST_INVALID'});
 }
 own(s).status='suspended';await assert.rejects(open(s),{message:'HERO_MEMBERSHIP_REQUIRED'});
});
test('tampered story or training ledger fails closed',async()=>{
 const s=store();await prepare(s);own(s).storyV1.choices[0].choice='forged';await assert.rejects(open(s),{message:'STORY_STATE_INVALID'});
 own(s).storyV1.choices[0].choice=STORY_BEATS[0].choices[0];await act(s,'recruit',0);
 own(s).heroV1.history.push({action:'finish_training',requestId:'bad_history_001',atMs:START});await assert.rejects(open(s),{message:'HERO_STATE_INVALID'});
});
test('server clock rollback never shortens training or allows early completion',async()=>{
 const s=store();await prepare(s);await act(s,'recruit',0);await act(s,'start_training',1,START+1000);
 const r=await open(s,'owner',START-1000);assert.equal(r.serverTimeMs,START+1000);assert.equal(r.training.remainingMs,READINESS_TRAINING_MS[1]);
 await assert.rejects(act(s,'finish_training',2,START),{message:'HERO_TRAINING_NOT_READY'});
});

test('isolated shard economy uses the authenticated roster and a bounded atomic ledger',async()=>{
 const s=store();await prepare(s);await act(s,'recruit',0);
 const before=structuredClone(own(s));
 const shardPolicy={
  id:'isolated-test-v1',
  rewards:{'fixture-milestone':{amount:3,eligible:({hero})=>hero.level>=1}},
  upgrades:{2:2,3:2}
 };
 const send=(req,policy=shardPolicy,uid='owner')=>heroAction(s,uid,req,{...clock(),shardPolicy:policy});
 const command=(action,expectedRevision,expectedShardRevision,requestId,extra={})=>({action,hero:'road-companion',expectedRevision,expectedShardRevision,requestId,...extra});
 const claim=command('claim_shard_reward',1,0,'fixture_reward_0001',{reward:'fixture-milestone'});
 const upgrade=command('upgrade_with_shards',1,1,'fixture_upgrade_001');
 assert.equal((await open(s)).shards,undefined);
 await assert.rejects(send(claim,null),{message:'HERO_REQUEST_INVALID'});
 await assert.rejects(send({...claim,amount:500}),{message:'HERO_REQUEST_INVALID'});
 await assert.rejects(send(upgrade),{message:'HERO_SHARD_STATE_CHANGED'});
 assert.equal((await send(claim)).shards.balance,3);
 assert((await send(claim)).receipt.replayed);
 await assert.rejects(send({...claim,requestId:'other_fixture_claim',expectedShardRevision:1}),{message:'HERO_SHARD_REWARD_UNAVAILABLE'});
 const races=await Promise.allSettled([send(upgrade),send({...upgrade,requestId:'other_shard_upgrade'})]);
 assert.equal(races.filter(x=>x.status==='fulfilled').length,1);
 const settled=await send(upgrade);
 assert.equal(settled.level,2);
 assert.equal(settled.shards.balance,1);
 assert(settled.receipt.replayed);
 await assert.rejects(send(command('upgrade_with_shards',2,2,'fixture_price_check')),{message:'HERO_SHARD_UPGRADE_UNAVAILABLE'});
 await enter(s,'other');assert.equal((await send({action:'open'},shardPolicy,'other')).shards.balance,0);
 const actual=structuredClone(own(s));
 delete actual.heroShardsV1;actual.heroV1=before.heroV1;
 assert.deepEqual(actual,before);
 own(s).heroShardsV1.entries[0].amount=9;
 await assert.rejects(send({action:'open'}),{message:'HERO_SHARD_LEDGER_INVALID'});
});
