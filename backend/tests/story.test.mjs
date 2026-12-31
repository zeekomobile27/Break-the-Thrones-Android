import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction} from '../src/strategy.mjs';
import {storyAction,STORY_BEATS,STORY_WEEK_MS} from '../src/story.mjs';

const START=1_800_000_000_000;
function store(){
 const data=new Map();let chain=Promise.resolve(),writes=0;
 return {data,get writes(){return writes;},run(fn){const task=chain.then(async()=>{
  const pending=new Map();let wrote=false;
  const tx={read:async k=>{assert(!wrote,'read after write');return structuredClone(data.get(k)??null);},create:(k,v)=>{wrote=true;assert(!data.has(k));pending.set(k,structuredClone(v));},write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v));},serverTime:()=>START};
  const out=await fn(tx);for(const [k,v] of pending){data.set(k,v);writes++;}return out;
 });chain=task.catch(()=>{});return task;}};
}
const clock=(t=START)=>({now:()=>t});
const enter=(s,u)=>strategyAction(s,u,{action:'enter',name:'دار الوادي'},clock());
const open=(s,u='owner',t=START)=>storyAction(s,u,{action:'open'},clock(t));
const choose=(s,i,c=0,u='owner',id='choice_'+String(i).padStart(10,'0'),t=START)=>storyAction(s,u,{action:'choose',expectedRevision:i,beat:STORY_BEATS[i].id,choice:STORY_BEATS[i].choices[c],requestId:id},clock(t));
const build=(s,action,rev)=>strategyAction(s,'owner',{action,expectedRevision:rev,requestId:'construction_'+String(rev).padStart(10,'0')},clock());
const own=s=>s.data.get('lotv_strategy_v2_players/owner');
test('open once anchors the first weekly release and is read-only thereafter',async()=>{
 const s=store();await enter(s,'owner');const before=structuredClone(own(s));let r=await open(s),w=s.writes;assert.equal(r.nextChapterEarliestMs,START+STORY_WEEK_MS);
 const after=structuredClone(own(s));delete after.storyV1;assert.deepEqual(after,before);
 r=await open(s,'owner',START+20*STORY_WEEK_MS);assert.equal(r.revision,0);assert.equal(r.startedAtMs,START);assert.equal(s.writes,w);assert(!r.nextChapterPublished);
});
test('actual home level gates progression and only story changes',async()=>{
 const s=store();await enter(s,'owner');
 // Future starting balances/level may move; use real strategy actions as needed.
 await open(s);const p=structuredClone(own(s)),v=structuredClone(s.data.get('lotv_strategy_v2_villages/village-000001'));
 let r=await choose(s,0);assert.equal(r.revision,1);const after=structuredClone(own(s));delete after.storyV1;delete p.storyV1;assert.deepEqual(after,p);assert.deepEqual(v,s.data.get('lotv_strategy_v2_villages/village-000001'));
 if(!r.beat.available){await assert.rejects(choose(s,1),{message:'STORY_GOAL_REQUIRED'});await build(s,'build',p.revision);}
 r=await choose(s,1);assert.equal(r.revision,2);r=await choose(s,2,1);assert.equal(r.revision,3);
 if(!r.beat.available){await assert.rejects(choose(s,3),{message:'STORY_GOAL_REQUIRED'});await build(s,'upgrade',own(s).revision);}
 r=await choose(s,3);assert(r.complete);assert.equal(r.week,1);assert.equal(r.choices[2].choice,'inspect-ledger');assert.equal(r.beat,null);
});
test('different accounts isolated; no forged uid or client time; invalid advance rejected',async()=>{
 const s=store();await enter(s,'owner');await enter(s,'neighbor');await open(s);await open(s,'neighbor');await choose(s,0);
 assert.equal((await open(s,'neighbor')).revision,0);await assert.rejects(storyAction(s,'owner',{action:'open',uid:'neighbor'},clock()),{message:'STORY_REQUEST_INVALID'});
 await assert.rejects(storyAction(s,'owner',{action:'open',now:START+STORY_WEEK_MS},clock()),{message:'STORY_REQUEST_INVALID'});
 await assert.rejects(choose(s,2),{message:'STORY_STATE_CHANGED'});
 await assert.rejects(storyAction(s,'unknown',{action:'open'},clock()),{message:'STORY_MEMBERSHIP_REQUIRED'});
});
test('exact replay is read-only; reused ID with another choice fails',async()=>{
 const s=store();await enter(s,'owner');await open(s);await choose(s,0);const w=s.writes;
 const b=await choose(s,0);assert(b.receipt.replayed);assert.equal(s.writes,w);
 await assert.rejects(choose(s,0,1),{message:'STORY_REQUEST_REUSED'});
 const two=await Promise.allSettled([choose(s,0,0,'owner','new_request_id_000'),choose(s,0,1,'owner','other_request_id_000')]);assert(two.every(x=>x.status==='rejected'));
});
test('concurrent distinct choices on same story revision cannot both commit',async()=>{
 const s=store();await enter(s,'owner');await open(s);const result=await Promise.allSettled([choose(s,0,0,'owner','concurrent_000001'),choose(s,0,1,'owner','concurrent_000002')]);
 assert.equal(result.filter(x=>x.status==='fulfilled').length,1);assert.equal((await open(s)).revision,1);
});
test('clock rollback and stale corrupted state do not move time or grant access',async()=>{
 const s=store();await enter(s,'owner');await open(s);const b=await open(s,'owner',START-10000);assert.equal(b.serverTimeMs,START);
 own(s).storyV1.choices.push({beat:'invalid'});await assert.rejects(open(s),{message:'STORY_STATE_INVALID'});
});
test('suspended user and tampered slot cannot read story',async()=>{
 const s=store();await enter(s,'owner');await open(s);own(s).status='suspended';await assert.rejects(open(s),{message:'STORY_MEMBERSHIP_REQUIRED'});
 own(s).status='active';s.data.get('lotv_strategy_v2_villages/village-000001').slots[0].uid='wrong';await assert.rejects(open(s),{message:'STORY_MEMBERSHIP_REQUIRED'});
});
test('story and economy transactions preserve independent state across retries and concurrent writes',async()=>{
 const s=store();await enter(s,'owner');await open(s);await choose(s,0);
 const before=own(s).revision;
 if(own(s).homeTier===0) await build(s,'build',before);
 assert.equal((await open(s)).revision,1);
 const rev=own(s).revision;
 await Promise.all([choose(s,1),build(s,'upgrade',rev)]);
 assert.equal((await open(s)).revision,2);
 assert.equal(own(s).revision,rev+1);
 const writes=s.writes,old=await choose(s,0);
 assert(old.receipt.replayed);assert.equal(old.revision,2);assert.equal(s.writes,writes);
});
