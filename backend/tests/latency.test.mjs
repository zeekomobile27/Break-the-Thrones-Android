
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction} from '../src/strategy.mjs';
import {storyAction} from '../src/story.mjs';
import {heroAction} from '../src/heroes.mjs';
import {firestoreStore,verifiedAccountUid} from '../src/firestore-adapter.mjs';
const P=uid=>'lotv_strategy_v2_players/'+uid;
const V=n=>'lotv_strategy_v2_villages/village-'+String(n).padStart(6,'0');
const base=1700000000000;
function mockStore(){
 const data=new Map(),calls={single:0,batch:0,docs:0,writes:0};
 let chain=Promise.resolve();
 const store={data,calls,reset(){Object.keys(calls).forEach(k=>calls[k]=0)},run(fn){
  const work=chain.then(async()=>{
   let wrote=false;const writes=new Map();
   const read=path=>structuredClone(data.get(path)??null);
   const tx={
    read:async path=>{assert(!wrote);calls.single++;calls.docs++;return read(path)},
    readMany:async paths=>{assert(!wrote);calls.batch++;calls.docs+=paths.length;return paths.map(read)},
    create:(path,value)=>{assert(!data.has(path));wrote=true;writes.set(path,structuredClone(value))},
    write:(path,value)=>{wrote=true;writes.set(path,structuredClone(value))},
    serverTime:()=>base
   };
   const out=await fn(tx);
   for(const [k,v] of writes){data.set(k,v);calls.writes++}
   return out;
  });
  chain=work.catch(()=>{});return work;
 }};
 return store;
}
const run=(s,u,data,delta=0)=>strategyAction(s,u,data,{now:()=>base+delta});
const enter=(s,u,delta=0)=>run(s,u,{action:'enter',name:'Test '+u},delta);
test('cold and warm RPC count; warm receipt is current, no extra docs or writes',async()=>{
 const s=mockStore();await enter(s,'user');s.reset();
 const warm=await run(s,'user',{action:'snapshot'},1);
 assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 assert.equal(warm.resources.gold,500);
 s.data.get(P('user')).resources.gold=900;
 s.reset();const fresh=await run(s,'user',{action:'snapshot'},2);
 assert.equal(fresh.resources.gold,900);assert.equal(s.calls.batch,1);
 s.reset();const cold=await run(s,'user',{action:'snapshot'},60003);
 assert.equal(cold.resources.gold,900);assert.deepEqual(s.calls,{single:2,batch:0,docs:2,writes:0});
});
test('warm mutation and replay still transactionally authoritative, same two docs',async()=>{
 const s=mockStore();await enter(s,'user');s.reset();
 const request={action:'upgrade',requestId:'build_warm_00001',expectedRevision:0};
 const first=await run(s,'user',request,1);
 assert.equal(first.plots[0].homeTier,2);assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:2});
 s.reset();const second=await run(s,'user',request,2);
 assert.equal(second.receipt.replayed,true);assert.deepEqual(second.resources,first.resources);assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 await assert.rejects(run(s,'user',{action:'upgrade',requestId:'build_warm_00002',expectedRevision:0},3),{code:'failed-precondition'});
});
test('stale location hint cannot use old village, real player location wins; no migration feature added',async()=>{
 const s=mockStore();await enter(s,'user');
 const original=structuredClone(s.data.get(V(1))),p=s.data.get(P('user'));
 // Fixture only: simulate externally migrated consistent data.
 const newVillage={...original,id:'village-000002',ordinal:2,slots:original.slots.slice()};
 s.data.set(V(2),newVillage);
 s.data.get(V(1)).slots[p.seat]=null;s.data.get(V(1)).memberCount=0;p.ordinal=2;
 s.reset();const result=await run(s,'user',{action:'snapshot'},1);
 assert.equal(result.villageId,'village-000002');assert.deepEqual(s.calls,{single:1,batch:1,docs:3,writes:0});
 s.reset();const next=await run(s,'user',{action:'snapshot'},2);
 assert.equal(next.villageId,'village-000002');assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 s.data.get(V(2)).slots[p.seat]={...s.data.get(V(2)).slots[p.seat],uid:'different'};
 await assert.rejects(run(s,'user',{action:'snapshot'},3),{code:'permission-denied'});
});
test('warm hint must not revive deleted, disabled or inconsistent accounts',async()=>{
 const s=mockStore();await enter(s,'user');const p=s.data.get(P('user'));p.status='suspended';
 await assert.rejects(run(s,'user',{action:'snapshot'},1),{code:'permission-denied'});
 p.status='active';s.data.delete(P('user'));
 await assert.rejects(run(s,'user',{action:'snapshot'},2),{code:'failed-precondition'});
 assert.deepEqual(await run(s,'user',{action:'enter'},3),{schemaVersion:2,needsName:true});
});
test('bounded warm hints evict oldest; concurrent upgrades remain exclusive',async()=>{
 const s=mockStore();await enter(s,'first');
 for(let i=0;i<512;i++)await enter(s,'u'+i);
 s.reset();await run(s,'first',{action:'snapshot'},1);assert.deepEqual(s.calls,{single:2,batch:0,docs:2,writes:0});
 s.reset();await run(s,'u511',{action:'snapshot'},1);assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 await run(s,'u511',{action:'upgrade',requestId:'build_race_000001',expectedRevision:0},2);
 const both=await Promise.allSettled([run(s,'u511',{action:'upgrade',requestId:'upgrade_race_0001',expectedRevision:1},3),run(s,'u511',{action:'upgrade',requestId:'upgrade_race_0002',expectedRevision:1},3)]);
 assert.equal(both.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(both.filter(r=>r.status==='rejected').length,1);
 assert.equal(s.data.get(P('u511')).homeTier,3);
});
test('Firestore adapter maps reverse batch result by path and rejects incomplete/read-after-write',async()=>{
 const docs=new Map([['players/a',{ordinal:1}],['villages/1',{memberCount:1}]]);
 const snapshot=ref=>({ref,exists:docs.has(ref.path),data:()=>docs.get(ref.path)});
 let incomplete=false;
 const db={doc:path=>({path}),runTransaction:work=>work({get:async ref=>snapshot(ref),getAll:async(...refs)=>refs.reverse().slice(0,incomplete?1:refs.length).map(snapshot),create(){},set(){}})};
 const store=firestoreStore(db,()=>base);
 assert.deepEqual(await store.run(tx=>tx.readMany(['players/a','villages/1'])),[{ordinal:1},{memberCount:1}]);
 assert.deepEqual(await store.run(tx=>tx.readMany(['players/a','missing/1'])),[{ordinal:1},null]);
 incomplete=true;await assert.rejects(store.run(tx=>tx.readMany(['players/a','villages/1'])),/Incomplete Firestore/);
 await assert.rejects(store.run(async tx=>{tx.write('players/a',{});return tx.readMany(['players/a','villages/1'])}),/all reads before writes/);
});
test('snapshot and enter probe release write contention, admission and mutations retain write transactions',async()=>{
 const s=mockStore(),options=[];
 const monitored={run(work,mode){options.push(mode);return s.run(work);}};
 const fresh=await run(monitored,'user',{action:'enter'});
 assert.deepEqual(fresh,{schemaVersion:2,needsName:true});
 await enter(monitored,'user');
 const snapshot=await run(monitored,'user',{action:'snapshot'},1);
 const probe=await run(monitored,'user',{action:'enter'},2);
 assert.deepEqual(snapshot.resources,probe.resources);
 await run(monitored,'user',{action:'upgrade',requestId:'lock_mode_000001',expectedRevision:0},3);
 assert.deepEqual(options.map(o=>o.readOnly),[true,false,true,true,false]);

 let adapterMode;
 const db={runTransaction:(work,mode)=>{adapterMode=mode;return work({});}};
 const store=firestoreStore(db,()=>base);
 await assert.rejects(store.run(async tx=>tx.write('players/a',{}),{readOnly:true}),/read-only/);
 assert.deepEqual(adapterMode,{readOnly:true});
});
test('fresh Firebase Admin identity checked even for repeat auth, no cached auth',async()=>{
 let calls=0,disabled=false;
 const auth={getUser:async()=>{calls++;return {disabled,emailVerified:true,tokensValidAfterTime:'2020-01-01T00:00:00Z'}}};
 const token={uid:'user',token:{firebase:{sign_in_provider:'password'},auth_time:Math.floor(base/1000)}};
 assert.equal(await verifiedAccountUid(auth,token),'user');disabled=true;
 await assert.rejects(verifiedAccountUid(auth,token),{code:'permission-denied'});
 assert.equal(calls,2);
});

test('aborted transaction never seeds a route hint',async()=>{
 const s=mockStore();await enter(s,'user');
 let abort=true;
 const wrapper={run(fn){return s.run(async tx=>{
  const r=await fn(tx);
  if(abort)throw new Error('abandoned transaction attempt');
  return r;
 })}};
 await assert.rejects(run(wrapper,'user',{action:'snapshot'},1),/abandoned transaction/);
 abort=false;s.reset();await run(wrapper,'user',{action:'snapshot'},2);
 assert.deepEqual(s.calls,{single:2,batch:0,docs:2,writes:0});
 s.reset();await run(wrapper,'user',{action:'snapshot'},3);
 assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
});

test('one warm read batch across strategy, story and hero; fresh private state and no auth cache',async()=>{
 const s=mockStore();await run(s,'user',{action:'enter',autoName:true});s.reset();
 const story=await storyAction(s,'user',{action:'open'},{now:()=>base+1});
 assert.equal(story.revision,0);assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:1});
 s.reset();
 const hero=await heroAction(s,'user',{action:'open'},{now:()=>base+2});
 assert.equal(hero.level,0);assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 s.reset();const snap=await run(s,'user',{action:'snapshot'},3);
 assert.equal(snap.ownSeat,0);assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 const p=s.data.get(P('user'));p.status='suspended';
 await assert.rejects(storyAction(s,'user',{action:'open'},{now:()=>base+4}),{code:'permission-denied'});
 await assert.rejects(heroAction(s,'user',{action:'open'},{now:()=>base+5}),{code:'permission-denied'});
});
test('shared hint cannot trust outdated village; cold story route seeds valid warm hero; no mutation on incorrect membership',async()=>{
 const s=mockStore();await enter(s,'user');s.reset();
 await storyAction(s,'user',{action:'open'},{now:()=>base+60001});assert.deepEqual(s.calls,{single:2,batch:0,docs:2,writes:1});
 s.reset();await heroAction(s,'user',{action:'open'},{now:()=>base+60002});assert.deepEqual(s.calls,{single:0,batch:1,docs:2,writes:0});
 const p=s.data.get(P('user')),v=structuredClone(s.data.get(V(1)));p.ordinal=2;v.id='village-000002';v.ordinal=2;s.data.set(V(2),v);
 s.data.get(V(1)).slots[0]=null;s.data.get(V(1)).memberCount=0;s.reset();
 await heroAction(s,'user',{action:'open'},{now:()=>base+60003});assert.deepEqual(s.calls,{single:1,batch:1,docs:3,writes:0});
 s.data.get(V(2)).slots[0].uid='victim';s.reset();
 await assert.rejects(storyAction(s,'user',{action:'choose',requestId:'story_test_0001',expectedRevision:0,beat:'return',choice:'listen'},{now:()=>base+60004}),{code:'permission-denied'});
 assert.equal(s.calls.writes,0);
});
test('allocation skips identical global allocator write except initialization and rollover; old and new clients accepted',async()=>{
 const s=mockStore(),reg='lotv_strategy_v2_allocator/current';
 assert.deepEqual(await run(s,'old',{action:'enter'}),{schemaVersion:2,needsName:true});
 assert.equal(s.calls.writes,0);s.reset();
 const first=await run(s,'new',{action:'enter',autoName:true});assert.equal(first.profile.name,'فارس 000001-001');assert.equal(s.calls.writes,3);
 s.reset();
 const old=await run(s,'old',{action:'enter',name:'Old Name'});assert.equal(old.profile.name,'Old Name');assert.equal(s.calls.writes,2);assert.equal(s.data.get(reg).openVillage,1);
 for(let i=2;i<99;i++)await run(s,'member'+i,{action:'enter',autoName:true});
 s.reset();const full=await run(s,'last',{action:'enter',autoName:true});assert.equal(full.memberCount,100);assert.equal(s.calls.writes,3);assert.equal(s.data.get(reg).openVillage,2);
 s.reset();const next=await run(s,'next',{action:'enter',autoName:true});assert.equal(next.villageId,'village-000002');assert.equal(s.calls.writes,2);
 s.reset();const retry=await run(s,'new',{action:'enter',autoName:true});assert.equal(retry.ownSeat,first.ownSeat);assert.equal(s.calls.writes,0);
 const bytes=Buffer.byteLength(JSON.stringify(full));
 assert(bytes>1000&&bytes<50000);assert(!JSON.stringify(full).includes('"uid":'));
 console.log('SYNTHETIC full-100 receipt UTF-8 bytes:',bytes);
});
test('fresh Auth lookup every action still rejects revoked, deleted and disabled',async()=>{
 let n=0,variant='valid';const token={uid:'user',token:{firebase:{sign_in_provider:'google.com'},auth_time:Math.floor(base/1000)}};
 const auth={getUser:async uid=>{assert.equal(uid,'user');n++;if(variant==='deleted')throw Object.assign(Error('gone'),{code:'auth/user-not-found'});return {disabled:variant==='disabled',emailVerified:variant!=='unverified',tokensValidAfterTime:new Date(variant==='revoked'?base+1000:base-1000).toISOString()};}};
 assert.equal(await verifiedAccountUid(auth,token),'user');
 for(const v of ['revoked','deleted','disabled','unverified']){variant=v;await assert.rejects(verifiedAccountUid(auth,token));}
 assert.equal(n,5);
});
