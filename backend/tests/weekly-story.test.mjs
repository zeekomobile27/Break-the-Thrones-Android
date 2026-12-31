import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction} from '../src/strategy.mjs';
import {storyAction,STORY_BEATS,STORY_WEEK_MS} from '../src/story.mjs';
import {createWeeklyStoryAction,weeklyStoryAction,PUBLISHED_WEEKLY_CHAPTERS} from '../src/weekly-story.mjs';

const START=1_800_000_000_000,W=STORY_WEEK_MS;
const clock=t=>({now:()=>t});
const owner='owner',pp='lotv_strategy_v2_players/owner',vp='lotv_strategy_v2_villages/village-000001';
const synthetic=()=>[
 {id:'synthetic-two',week:2,version:1,releaseAtMs:START+W,beats:[
  {id:'fixture-a',minimumHome:2,choices:['option-a','option-b']},
  {id:'fixture-b',minimumHome:3,choices:['option-c','option-d']}]},
 {id:'synthetic-three',week:3,version:1,releaseAtMs:START+2*W,beats:[
  {id:'fixture-c',minimumHome:0,choices:['option-e','option-f']}]}
];
// Serializable in-memory transactions; no project or production account.
function store(){
 const data=new Map();let chain=Promise.resolve(),writes=0;
 return {data,get writes(){return writes;},run(fn){const task=chain.then(async()=>{
  const pending=new Map();let wrote=false;
  const tx={read:async k=>{assert(!wrote);return structuredClone(data.get(k)??null)},readMany:async ks=>{assert(!wrote);return ks.map(k=>structuredClone(data.get(k)??null))},
   create:(k,v)=>{wrote=true;assert(!data.has(k));pending.set(k,structuredClone(v))},
   write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v))},serverTime:()=>START};
  const out=await fn(tx);for(const [k,v] of pending){data.set(k,v);writes++;}return out;
 });chain=task.catch(()=>{});return task;}};
}
async function first(s,complete=true,u=owner,start=START){
 await strategyAction(s,u,{action:'enter',name:'Fixture Home'},clock(start));
 await storyAction(s,u,{action:'open'},clock(start));
 if(!complete)return;
 for(let i=0;i<STORY_BEATS.length;i++){
  const p=s.data.get('lotv_strategy_v2_players/'+u),b=STORY_BEATS[i];
  while(p.homeTier<b.minimumHome){
   const row=s.data.get('lotv_strategy_v2_players/'+u);
   await strategyAction(s,u,{action:row.homeTier===0?'build':'upgrade',expectedRevision:row.revision,requestId:'fixture_upgrade_'+row.revision},clock(start));
   if(s.data.get('lotv_strategy_v2_players/'+u).homeTier>=b.minimumHome)break;
  }
  await storyAction(s,u,{action:'choose',beat:b.id,choice:b.choices[0],expectedRevision:i,requestId:'legacy_fixture_choice_'+i},clock(start));
 }
}
const open=(a,s,t,u=owner)=>a(s,u,{action:'open'},clock(t));
const begin=(a,s,t,chapter='synthetic-two',rev=4,id='weekly_begin_two_001',u=owner)=>a(s,u,{action:'begin',chapter,expectedRevision:rev,requestId:id},clock(t));
const choose=(a,s,t,chapter='synthetic-two',rev=0,beat='fixture-a',choice='option-a',id='weekly_choice_a_001',u=owner)=>a(s,u,{action:'choose',chapter,expectedRevision:rev,beat,choice,requestId:id},clock(t));
async function home3(s,t=START+W){
 const p=s.data.get(pp);
 return strategyAction(s,owner,{action:'upgrade',expectedRevision:p.revision,requestId:'weekly_fixture_home3'},clock(t));
}
async function completeTwo(a,s,t){
 await begin(a,s,t);await choose(a,s,t);await home3(s,t);
 return choose(a,s,t+1,'synthetic-two',1,'fixture-b','option-c','weekly_choice_b_001');
}

test('default empty release catalog never publishes or creates a future chapter, even years later',async()=>{
 const s=store();await strategyAction(s,owner,{action:'enter',name:'Fixture Home'},clock(START));
 await assert.rejects(open(weeklyStoryAction,s,START),/STORY_OPEN_REQUIRED/);
 await storyAction(s,owner,{action:'open'},clock(START));
 const w0=s.writes;let r=await open(weeklyStoryAction,s,START+10*W);
 assert.equal(r.chapter,'heirs-oath');assert(!r.complete&&!r.nextChapterPublished&&!r.nextChapterEligible);
 assert.deepEqual(PUBLISHED_WEEKLY_CHAPTERS,[]);assert.equal(s.writes,w0);
 for(let i=0;i<STORY_BEATS.length;i++){
  const b=STORY_BEATS[i],p=s.data.get(pp);
  if(p.homeTier<b.minimumHome)await strategyAction(s,owner,{action:'upgrade',expectedRevision:p.revision,requestId:'fixture_default_upgrade'},clock(START));
  await storyAction(s,owner,{action:'choose',beat:b.id,choice:b.choices[0],expectedRevision:i,requestId:'legacy_default_choice_'+i},clock(START));
 }
 const w=s.writes;r=await open(weeklyStoryAction,s,START+500*W);
 assert(r.complete);assert(!r.nextChapterPublished&&!r.nextChapterEligible);assert.equal(r.nextChapterId,null);
 await assert.rejects(begin(weeklyStoryAction,s,START+500*W),/WEEKLY_STORY_UNPUBLISHED/);
 assert(!Object.hasOwn(s.data.get(pp),'storyWeeklyV1'));assert.equal(s.writes,w);
 const old=await storyAction(s,owner,{action:'open'},clock(START+500*W));
 assert.equal(old.chapter,'heirs-oath');assert(old.complete&&!old.nextChapterPublished);
});
test('server release time, previous completion, true weekly anchor and home prerequisites all required',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s,false);
 await assert.rejects(begin(a,s,START+W,'synthetic-two',0),/WEEKLY_STORY_PREVIOUS_INCOMPLETE/);
 const t=store();await first(t);
 await assert.rejects(begin(a,t,START+W-1),/WEEKLY_STORY_UNPUBLISHED/);
 const before=structuredClone(t.data.get(pp)),v=structuredClone(t.data.get(vp));
 const r=await begin(a,t,START+W);assert.equal(r.week,2);assert.equal(r.startedAtMs,START+W);assert.equal(r.revision,0);
 assert.equal(r.nextChapterEarliestMs,START+2*W);assert(!r.nextChapterPublished);
 const after=structuredClone(t.data.get(pp));delete after.storyWeeklyV1;assert.deepEqual(after,before);assert.deepEqual(t.data.get(vp),v);
 assert.equal((await choose(a,t,START+W)).revision,1);
 await assert.rejects(choose(a,t,START+W,'synthetic-two',1,'fixture-b','option-c','weekly_choice_b_001'),/STORY_GOAL_REQUIRED/);
 await home3(t);const done=await choose(a,t,START+W+10,'synthetic-two',1,'fixture-b','option-c','weekly_choice_b_001');assert(done.complete);
 const old=await storyAction(t,owner,{action:'open'},clock(START+2*W));assert(old.complete&&!old.nextChapterPublished);assert.equal(old.week,1);
 assert.deepEqual(t.data.get(pp).storyV1,before.storyV1);assert.equal(t.data.get(pp).revision,before.revision+1);
});
test('late player starts at actual server clock, cannot catch up by skipping a week',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s);
 const late=START+20*W;const done=await completeTwo(a,s,late);assert(done.complete);
 assert.equal(done.nextChapterEarliestMs,late+W);
 await assert.rejects(begin(a,s,late+W-1,'synthetic-three',2,'weekly_begin_three_01'),/WEEKLY_STORY_WAIT/);
 let result=await begin(a,s,late+W,'synthetic-three',2,'weekly_begin_three_01');assert.equal(result.startedAtMs,late+W);assert.equal(result.week,3);
 assert(!result.nextChapterPublished);
 result=await choose(a,s,late+W,'synthetic-three',0,'fixture-c','option-e','weekly_choice_c_001');assert(result.complete);
 const persisted=s.data.get(pp).storyWeeklyV1;
 assert.equal(persisted.chapters[0].startedAtMs,late);assert.equal(persisted.chapters[1].startedAtMs,late+W);
});
test('late legacy anchor independently blocks a globally released chapter',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store(),late=START+3*W;await first(s,true,owner,late);
 const openResult=await open(a,s,late+W-1);assert(openResult.nextChapterPublished&&!openResult.nextChapterEligible);
 await assert.rejects(begin(a,s,late+W-1),/WEEKLY_STORY_WAIT/);
 const r=await begin(a,s,late+W);assert.equal(r.startedAtMs,late+W);
});
test('historical begin and choice replay read-only across chapters; changed argument or legacy ID reuse rejected',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s);await completeTwo(a,s,START+W);
 await begin(a,s,START+2*W,'synthetic-three',2,'weekly_begin_three_01');
 const w=s.writes;
 assert((await begin(a,s,START+3*W)).receipt.replayed);
 const old=await choose(a,s,START+3*W);assert(old.receipt.replayed);assert.equal(old.chapter,'synthetic-three');
 await assert.rejects(choose(a,s,START+3*W,'synthetic-two',0,'fixture-a','option-b'),/WEEKLY_STORY_REQUEST_REUSED/);
 await assert.rejects(begin(a,s,START+3*W,'synthetic-three',2,'weekly_begin_two_001'),/WEEKLY_STORY_REQUEST_REUSED/);
 await assert.rejects(choose(a,s,START+3*W,'synthetic-three',0,'fixture-c','option-e','legacy_fixture_choice_0'),/WEEKLY_STORY_REQUEST_REUSED/);
 await assert.rejects(choose(a,s,START+3*W,'synthetic-three',0,'fixture-c','option-f','weekly_choice_a_001'),/WEEKLY_STORY_REQUEST_REUSED/);
 assert.equal(s.writes,w);
 const prior=s.data.get(pp).storyWeeklyV1.chapters[0].choices[0];
 prior.choice='option-b'; // otherwise valid earlier choice, no longer digest matches
 await assert.rejects(open(a,s,START+3*W),/WEEKLY_STORY_STATE_INVALID/);
 assert.equal(s.writes,w);
});
test('distinct simultaneous starts and choices cannot both commit; exact retry cannot duplicate',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s);
 const w=s.writes;
 const races=await Promise.allSettled([begin(a,s,START+W),begin(a,s,START+W,'synthetic-two',4,'weekly_begin_race_001')]);
 assert.equal(races.filter(x=>x.status==='fulfilled').length,1);assert.equal(s.writes,w+1);
 const firstId=s.data.get(pp).storyWeeklyV1.chapters[0].beginRequestId;
 const exact=await begin(a,s,START+W,'synthetic-two',4,firstId);assert(exact.receipt.replayed);assert.equal(s.writes,w+1);
 const picks=await Promise.allSettled([choose(a,s,START+W),choose(a,s,START+W,'synthetic-two',0,'fixture-a','option-b','weekly_choice_race_01')]);
 assert.equal(picks.filter(x=>x.status==='fulfilled').length,1);assert.equal(s.writes,w+2);
 assert.equal((await open(a,s,START+W)).revision,1);
});
test('clock rollback does not rewind committed chapter, create premature release or accept caller time',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s);
 const t=START+W+120;await begin(a,s,t);await choose(a,s,t+100);
 const r=await open(a,s,t-250);assert.equal(r.serverTimeMs,t+100);assert.equal(r.startedAtMs,t);
 await assert.rejects(a(s,owner,{action:'open',now:START+99*W},clock(START)),/WEEKLY_STORY_REQUEST_INVALID/);
 await assert.rejects(open(a,s,NaN),/STORY_CLOCK_INVALID/);
 await home3(s,t+100);await choose(a,s,t-100,'synthetic-two',1,'fixture-b','option-c','weekly_choice_b_001');
 assert.equal(s.data.get(pp).storyWeeklyV1.chapters[0].completedAtMs,t+100);
 await assert.rejects(begin(a,s,t-W,'synthetic-three',2,'weekly_begin_three_01'),/WEEKLY_STORY_UNPUBLISHED/);
 await assert.rejects(begin(a,s,t+W-1,'synthetic-three',2,'weekly_begin_three_01'),/WEEKLY_STORY_WAIT/);
});
test('untrusted or corrupted catalogs and stored ledgers fail closed; definitions cloned and pinned',async()=>{
 const variants=[
  c=>c[1].id=c[0].id,c=>c[0].id='heirs-oath',c=>c[0].week=3,c=>c[1].releaseAtMs=START+W+1,
  c=>c[0].beats[1].id=c[0].beats[0].id,c=>c[0].beats[0].choices=['option-a','option-a'],
  c=>c[0].beats[0].choices=[,'option-a'],c=>delete c[0].beats[0],c=>delete c[0],c=>c[0].version=0,
  c=>c[0].beats[0].minimumHome=1000,c=>c[0].beats[0].reward=1000,c=>c[0].releaseAtMs=NaN,
  c=>c[0].beats=Array(17).fill(c[0].beats[0])
 ];
 for(const mutate of variants){const c=synthetic();mutate(c);assert.throws(()=>createWeeklyStoryAction(c),/WEEKLY_STORY_CATALOG_INVALID/);}
 assert.throws(()=>createWeeklyStoryAction(Array(53).fill(synthetic()[0])),/WEEKLY_STORY_CATALOG_INVALID/);
 const catalog=synthetic(),a=createWeeklyStoryAction(catalog),s=store();await first(s);
 catalog[0].beats[0].choices[0]='modified';await begin(a,s,START+W);
 assert.equal((await open(a,s,START+W)).beat.choices[0],'option-a');
 await assert.rejects(open(createWeeklyStoryAction(catalog),s,START+W),/WEEKLY_STORY_STATE_INVALID/);
 const backup=structuredClone(s.data.get(pp)),w=s.writes;
 const row=s.data.get(pp);
 row.storyWeeklyV1.chapters[0].lastActionAtMs=START;
 await assert.rejects(open(a,s,START+W),/WEEKLY_STORY_STATE_INVALID/);
 s.data.set(pp,structuredClone(backup));s.data.get(pp).storyV1.choices[0].choice=STORY_BEATS[0].choices[1];
 await assert.rejects(open(a,s,START+W),/WEEKLY_STORY_STATE_INVALID/);
 s.data.set(pp,structuredClone(backup));s.data.get(pp).storyWeeklyV1.chapters[0].choices.push({beat:'fake'});
 await assert.rejects(open(a,s,START+W),/WEEKLY_STORY_STATE_INVALID/);
 assert.equal(s.writes,w);
});
test('account isolation and real membership remain mandatory, story does not alter economy or village',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s);await first(s,false,'neighbor');
 const neighbor=structuredClone(s.data.get('lotv_strategy_v2_players/neighbor')),before=structuredClone(s.data.get(pp)),v=structuredClone(s.data.get(vp));
 await Promise.all([begin(a,s,START+W),strategyAction(s,owner,{action:'claim_starter_pack',expectedRevision:before.revision,requestId:'weekly_fixture_starter'},clock(START+W))]);
 assert.equal((await open(a,s,START+W)).week,2);assert(s.data.get(pp).starterPackClaim);
 assert.equal(s.data.get(pp).revision,before.revision+1);assert.deepEqual(s.data.get(pp).storyV1,before.storyV1);
 assert.deepEqual(s.data.get('lotv_strategy_v2_players/neighbor'),neighbor);assert.deepEqual(s.data.get(vp),v);
 await assert.rejects(a(s,owner,{action:'open',uid:'neighbor'},clock(START+W)),/WEEKLY_STORY_REQUEST_INVALID/);
 await assert.rejects(open(a,s,START+W,'unknown'),/STORY_MEMBERSHIP_REQUIRED/);
 s.data.get(pp).status='suspended';await assert.rejects(open(a,s,START+W),/STORY_MEMBERSHIP_REQUIRED/);
});
test('transaction retry repeats captured clock but commits only one append',async()=>{
 const a=createWeeklyStoryAction(synthetic()),s=store();await first(s);const snapshot=structuredClone(s.data);
 const real=s.run.bind(s);let attempts=0,clockReads=0,abandoned=0;
 s.run=async fn=>{
  attempts++;await fn({read:async k=>structuredClone(snapshot.get(k)??null),write(){abandoned++}});
  attempts++;return real(fn);
 };
 const args={action:'begin',chapter:'synthetic-two',expectedRevision:4,requestId:'weekly_begin_retry_01'};
 const w=s.writes;
 const r=await a(s,owner,args,{now:()=>{clockReads++;return START+W+clockReads}});
 assert.equal(r.startedAtMs,START+W+1);assert.equal(clockReads,1);assert.equal(attempts,2);assert.equal(abandoned,1);assert.equal(s.writes,w+1);
 assert.equal(s.data.get(pp).storyWeeklyV1.chapters.length,1);
});
