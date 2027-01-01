import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strategyAction,STRATEGY_CAPACITY,STRATEGY_PRICES} from '../src/strategy.mjs';
// Test-only serial transaction harness; no fallback packaged into the client.
function store(){
 const data=new Map();let chain=Promise.resolve(),writes=0;
 return {data,get writes(){return writes;},run(fn){const task=chain.then(async()=>{
  const pending=new Map();let wrote=false;
  const tx={read:async k=>{assert(!wrote,'read after write');return structuredClone(data.get(k)??null);},create:(k,v)=>{wrote=true;assert(!data.has(k));pending.set(k,structuredClone(v));},write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v));},serverTime:()=>1};
  const out=await fn(tx);for(const [k,v] of pending){data.set(k,v);writes++;}return out;
 });chain=task.catch(()=>{});return task;}};
}
const enter=(s,u,name='دار الوادي')=>strategyAction(s,u,{action:'enter',name});
// Fixture-only conversion to an actual old level-zero account for compatibility.
async function legacyEnter(s,u){
 const r=await enter(s,u),p=s.data.get('lotv_strategy_v2_players/'+u);
 p.homeTier=0;s.data.get('lotv_strategy_v2_villages/'+r.villageId).slots[r.ownSeat].homeTier=0;
 return strategyAction(s,u,{action:'snapshot'});
}
const act=(s,u,action,revision,id='action_'+String(revision).padStart(14,'0'))=>strategyAction(s,u,{action,expectedRevision:revision,requestId:id});
test('starts with no occupied player parcels, then allocates 100 and opens next village',async()=>{
 const s=store();assert.deepEqual(await strategyAction(s,'early',{action:'enter'}),{schemaVersion:2,needsName:true});assert.equal(s.writes,0);
 const members=await Promise.all(Array.from({length:101},(_,i)=>enter(s,'uid'+i,'عائلة '+i)));
 assert.equal(members[0].plots.length,STRATEGY_CAPACITY);assert.equal(members[0].npcHomes,20);
 assert.equal(members[99].memberCount,100);assert.equal(members[100].memberCount,1);assert.notEqual(members[100].villageId,members[99].villageId);
 assert.equal(new Set(members.map(m=>m.villageId+'/'+m.ownSeat)).size,101);
 assert(members[99].plots.every(p=>p.homeTier===1&&!p.expanded));
 assert(!JSON.stringify(members[99]).includes('uid0'));
});
test('retry/relogin same seat, no writes, and no disclosure of other UID or resources',async()=>{
 const s=store();const a=await enter(s,'member');await enter(s,'other');const n=s.writes;
 const b=await strategyAction(s,'member',{action:'enter'});assert.equal(b.ownSeat,a.ownSeat);assert.equal(s.writes,n);
 assert(!JSON.stringify(b).includes('other'));assert(!Object.hasOwn(b.plots[1],'resources'));
});
test('build, upgrade, expand and farm mutate own state only and debit server prices',async()=>{
 const s=store();let p=await legacyEnter(s,'owner');await enter(s,'neighbor');const initial=p.resources;
 p=await act(s,'owner','build',0);assert.equal(p.plots[0].homeTier,1);assert.equal(p.resources.wood,initial.wood-STRATEGY_PRICES.home[0].wood);
 assert.equal(p.plots[1].homeTier,1);
 p=await act(s,'owner','upgrade',1);assert.equal(p.plots[0].homeTier,2);
 p=await act(s,'owner','expand',2);assert(p.plots[0].expanded);
 p=await act(s,'owner','farm',3);assert.equal(p.plots[0].farmTier,1);
});
test('retries are idempotent and old revisions cannot replay',async()=>{
 const s=store();await legacyEnter(s,'owner');const a=await act(s,'owner','build',0,'test_action_id_0001'),n=s.writes;
 const b=await act(s,'owner','build',0,'test_action_id_0001');assert(b.receipt.replayed);assert.deepEqual(a.resources,b.resources);assert.equal(s.writes,n);
 await assert.rejects(act(s,'owner','upgrade',0,'test_action_id_0002'),{code:'failed-precondition'});
});
test('cannot forge victim seat, gold, prices, or escape own restrictions',async()=>{
 const s=store();await legacyEnter(s,'owner');await enter(s,'neighbor');
 await assert.rejects(strategyAction(s,'owner',{action:'build',expectedRevision:0,requestId:'test_valid_001',seat:1}),{code:'invalid-argument'});
 await assert.rejects(strategyAction(s,'owner',{action:'build',expectedRevision:0,requestId:'test_valid_001',gold:1000000}),{code:'invalid-argument'});
 await assert.rejects(act(s,'owner','farm',0),{code:'failed-precondition'});
 await assert.rejects(act(s,'owner','upgrade',0),{code:'failed-precondition'});
 const p=s.data.get('lotv_strategy_v2_players/owner');p.resources={gold:0,wood:0,stone:0,marble:0};
 await assert.rejects(act(s,'owner','build',0),{code:'resource-exhausted'});
 assert.equal(s.data.get('lotv_strategy_v2_villages/village-000001').slots[1].homeTier,1);
});
test('concurrent distinct requests for one expected revision only one commits',async()=>{
 const s=store();await legacyEnter(s,'owner');
 const result=await Promise.allSettled([act(s,'owner','build',0,'test_race_action_0000'),act(s,'owner','build',0,'test_race_action_0001')]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal(result.filter(r=>r.status==='rejected').length,1);
});
test('rejected anonymous, corrupt or suspended memberships and invalid names',async()=>{
 const s=store();await assert.rejects(enter(s,''),{code:'unauthenticated'});await assert.rejects(enter(s,'uid','x'),{code:'invalid-argument'});
 await enter(s,'owner');s.data.get('lotv_strategy_v2_players/owner').status='suspended';
 await assert.rejects(strategyAction(s,'owner',{action:'snapshot'}),{code:'permission-denied'});
});

test('optimistic transaction contention with 101 interleaved joins preserves uniqueness',async()=>{
 let revision=0;const data=new Map();
 const s={async run(fn){
  for(let attempt=0;attempt<300;attempt++){
   const base=revision,view=new Map([...data].map(([k,v])=>[k,structuredClone(v)])),changes=new Map();
   const result=await fn({read:async k=>{await new Promise(r=>setImmediate(r));return view.get(k)??null;},create:(k,v)=>{assert(!view.has(k));changes.set(k,v);},write:(k,v)=>changes.set(k,v),serverTime:()=>1});
   if(base!==revision)continue;
   for(const [k,v] of changes)data.set(k,structuredClone(v));
   revision++;return result;
  }
  throw Error('optimistic test retry exhausted');
 }};
 const rows=await Promise.all(Array.from({length:101},(_,i)=>enter(s,'race-user-'+i,'دار '+i)));
 assert.equal(new Set(rows.map(r=>r.villageId+'/'+r.ownSeat)).size,101);
 const a=data.get('lotv_strategy_v2_villages/village-000001'),b=data.get('lotv_strategy_v2_villages/village-000002');
 assert.equal(a.memberCount,100);assert.equal(b.memberCount,1);
});

test('direct automatic entry is private, stable, and backwards compatible',async()=>{
 const s=store();assert.deepEqual(await strategyAction(s,'old',{action:'enter'}),{schemaVersion:2,needsName:true});
 const a=await strategyAction(s,'private-user-identifier',{action:'enter',autoName:true});
 assert.equal(a.profile.name,'فارس 000001-001');assert.equal(a.profile.avatarId,'default');
 assert.deepEqual(a.profile,{name:a.plots[a.ownSeat].name,avatarId:a.plots[a.ownSeat].avatarId});
 assert(!JSON.stringify(a).includes('private-user-identifier'));assert.equal(a.plots[a.ownSeat].homeTier,1);
 const n=s.writes,b=await strategyAction(s,'private-user-identifier',{action:'enter',autoName:true});
 assert.equal(s.writes,n);assert.deepEqual(b.profile,a.profile);assert.equal(b.ownSeat,a.ownSeat);
 const old=await enter(s,'old','دار الاختبار');assert.equal(old.profile.name,'دار الاختبار');
 const c=await strategyAction(s,'new-user',{action:'enter',autoName:true});assert.equal(c.profile.name,'فارس 000001-003');
 await assert.rejects(strategyAction(s,'invalid',{action:'enter',autoName:'true'}),{code:'invalid-argument'});
 await assert.rejects(strategyAction(s,'invalid',{action:'enter',autoName:true,name:'اسم مكرر'}),{code:'invalid-argument'});
});
test('profile mutation updates only own authoritative name/avatar and preserves legacy player data',async()=>{
 const s=store(),a=await enter(s,'owner'),other=await enter(s,'neighbor','اسم الجار');
 const pp='lotv_strategy_v2_players/owner',vp='lotv_strategy_v2_villages/'+a.villageId;
 delete s.data.get(pp).avatarId;delete s.data.get(vp).slots[a.ownSeat].avatarId;
 const old=await strategyAction(s,'owner',{action:'snapshot'});assert.equal(old.profile.avatarId,'default');
 const before=structuredClone(s.data.get(pp)),neighbor=structuredClone(s.data.get(vp).slots[other.ownSeat]);
 const raw={action:'profile',name:'القاضي',avatarId:'wolf-knight',expectedRevision:a.ownRevision,requestId:'profile_test_0001'};
 const r=await strategyAction(s,'owner',raw);
 assert.deepEqual(r.profile,{name:'القاضي',avatarId:'wolf-knight'});assert.equal(r.ownRevision,a.ownRevision+1);
 assert.deepEqual(s.data.get(vp).slots[other.ownSeat],neighbor);
 const after=s.data.get(pp);
 for(const k of Object.keys(before))if(!['name','avatarId','revision','updatedAt'].includes(k))assert.deepEqual(after[k],before[k],k);
 assert.equal(after.seat,before.seat);assert.deepEqual(after.resources,before.resources);
 const second=await strategyAction(s,'neighbor',{action:'snapshot'});
 assert.equal(second.plots[a.ownSeat].name,'القاضي');assert.equal(second.plots[a.ownSeat].avatarId,'wolf-knight');
 const writes=s.writes,b=await strategyAction(s,'owner',raw);
 assert.equal(b.receipt.replayed,true);assert.equal(s.writes,writes);assert.deepEqual(b.profile,r.profile);
 await assert.rejects(strategyAction(s,'owner',{...raw,name:'اسم مختلف'}),{code:'invalid-argument'});
 await assert.rejects(strategyAction(s,'owner',{...raw,avatarId:'sun-knight'}),{code:'invalid-argument'});
 await assert.rejects(strategyAction(s,'owner',{...raw,requestId:'profile_test_0002'}),{code:'failed-precondition'});
 const sameName=await strategyAction(s,'owner',{...raw,avatarId:'sun-knight',expectedRevision:1,requestId:'profile_test_0003'});
 assert.equal(sameName.profile.name,'القاضي');assert.equal(sameName.profile.avatarId,'sun-knight');
});
test('profile rejects arbitrary avatars and all identity/economy overrides before writing',async()=>{
 const s=store();await enter(s,'owner');await enter(s,'victim');const writes=s.writes;
 const raw={action:'profile',name:'اسم اللاعب',avatarId:'road-companion',expectedRevision:0,requestId:'profile_test_0004'};
 for(const x of [{avatarId:'https://example.test/portrait.png'},{avatarId:'../secret'},{avatarId:null},{name:'<script>'},{uid:'victim'},{seat:1},{resources:{gold:9999}},{photoUrl:'https://example.test/p.png'}]) {
  await assert.rejects(strategyAction(s,'owner',{...raw,...x}),{code:'invalid-argument'});
 }
 await assert.rejects(strategyAction(s,'',raw),{code:'unauthenticated'});
 await assert.rejects(strategyAction(s,'unallocated',raw),{code:'failed-precondition'});
 assert.equal(s.writes,writes);
 const attempts=await Promise.allSettled([strategyAction(s,'owner',raw),strategyAction(s,'owner',{...raw,avatarId:'royal-warrior',requestId:'profile_test_0005'})]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
});
