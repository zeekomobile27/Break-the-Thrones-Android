import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enterVillage,CAPACITY,validateCreation} from '../src/allocation.mjs';
import {firestoreStore,verifiedAccountUid} from '../src/firestore-adapter.mjs';
// Test-only optimistic store. It intentionally races all transactions and retries
// after revision changes. No runtime fallback; never packaged into the game.
function memoryStore(){
  let revision=0; const data=new Map();
  return {data, async run(work){
    for(let attempt=0;attempt<500;attempt++){
      const version=revision, snapshot=new Map([...data].map(([k,v])=>[k,structuredClone(v)])), changes=new Map();
      const result=await work({
        read:async k=>{await new Promise(r=>setImmediate(r));return snapshot.get(k)??null;},
        create:(k,v)=>{assert(!snapshot.has(k)); changes.set(k,structuredClone(v));},
        write:(k,v)=>changes.set(k,structuredClone(v)),
        serverTime:()=>1234567
      });
      if(revision!==version)continue;
      for(const [k,v] of changes)data.set(k,v);
      revision++; return result;
    }
    throw Error('test transactions exhausted');
  }};
}
const profile=(i)=>({playerName:'لاعب '+i,familyName:'دار '+i,
  face:'face01',hair:'hair03',clothing:'robe02',crest:'palm',language:'ar'});
test('one verified account enters alone and restores same seat on return',async()=>{
  const s=memoryStore(); const a=await enterVillage(s,'uid1',profile(1));
  const b=await enterVillage(s,'uid1',null);
  assert.deepEqual(a,b);assert.equal(a.ownSeat,0);assert.equal(a.occupants.filter(Boolean).length,1);
});
test('five concurrent accounts occupy 4+1 with no fifth seat',async()=>{
  const s=memoryStore();const rows=await Promise.all(Array.from({length:5},(_,i)=>enterVillage(s,'uid'+i,profile(i))));
  const counts={};for(const r of rows)counts[r.villageId]=(counts[r.villageId]??0)+1;
  assert.deepEqual(Object.values(counts).sort(),[1,4]);
  assert.equal(new Set(rows.map(r=>r.villageId+'/'+r.ownSeat)).size,5);
});
test('concurrent retries for one UID never reserve twice',async()=>{
  const s=memoryStore();const rows=await Promise.all(Array.from({length:10},()=>enterVillage(s,'same',profile(1))));
  assert.equal(new Set(rows.map(r=>r.ownFamilyId)).size,1);
  assert.equal(s.data.get('lotv_v1_regions/region-0001').memberCount,1);
});
test('100 registrations keep all villages isolated and <= 4',async()=>{
  const s=memoryStore();const rows=await Promise.all(Array.from({length:100},(_,i)=>enterVillage(s,'uid'+i,profile(i))));
  assert.equal(new Set(rows.map(r=>r.villageId)).size,25);
  for(const v of s.data.values()) if(v.slots) assert.equal(v.slots.filter(Boolean).length,CAPACITY);
});
test('account payload never reveals UIDs of other families',async()=>{
  const s=memoryStore();await enterVillage(s,'secretuid1',profile(1));
  const r=await enterVillage(s,'secretuid2',profile(2));
  assert(!JSON.stringify(r).includes('secretuid1'));
  assert(!JSON.stringify(r).includes('secretuid2'));
  assert.equal(r.occupants.filter(Boolean).length,2);
});
test('configured region capacity is never exceeded',async()=>{
  const s=memoryStore();for(let i=0;i<4;i++)await enterVillage(s,'uid'+i,profile(i),{regionLimit:4});
  await assert.rejects(enterVillage(s,'fifth',profile(5),{regionLimit:4}),{code:'resource-exhausted'});
  assert.equal(s.data.get('lotv_v1_regions/region-0001').memberCount,4);
});
test('same normalized family name conflicts in the assigned village',async()=>{
  const s=memoryStore();await enterVillage(s,'one',profile(1));
  await assert.rejects(enterVillage(s,'two',{...profile(2),familyName:' دار 1 '}),{code:'already-exists'});
});
test('suspended account cannot restore; appearance values are allowlisted',async()=>{
  const s=memoryStore();await enterVillage(s,'one',profile(1));
  s.data.get('lotv_v1_players/one').status='suspended';
  await assert.rejects(enterVillage(s,'one',null),{code:'permission-denied'});
  assert.throws(()=>validateCreation({...profile(2),face:'invented'}),{code:'invalid-argument'});
});
test('forged or anonymous authentication is not accepted',async()=>{
  let asked='';
  const auth={getUser:async uid=>{asked=uid;return {disabled:false,emailVerified:true};}};
  await assert.rejects(verifiedAccountUid(auth,null),{code:'unauthenticated'});
  await assert.rejects(verifiedAccountUid(auth,{uid:'a',token:{firebase:{sign_in_provider:'anonymous'}}}),{code:'unauthenticated'});
  assert.equal(await verifiedAccountUid(auth,{uid:'real',token:{firebase:{sign_in_provider:'google.com'}}}),'real');
  assert.equal(asked,'real');
});
test('Firestore adapter forwards operations atomically and forbids reads after writes',async()=>{
  const calls=[];const tx={get:async ref=>({exists:false}),create:(...a)=>calls.push(['create',...a]),set:(...a)=>calls.push(['set',...a])};
  const store=firestoreStore({runTransaction:fn=>fn(tx),doc:p=>p},()=>42);
  await store.run(async t=>{assert.equal(await t.read('doc'),null);t.create('doc',{time:t.serverTime()});await assert.rejects(t.read('late'));});
  assert.deepEqual(calls,[['create','doc',{time:42}]]);
});
