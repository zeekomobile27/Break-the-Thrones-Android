import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {strategyAction} from '../src/strategy.mjs';
import {storyAction} from '../src/story.mjs';
import {castleAppearanceAction,createCastleAppearanceAction,castleStage,FREE_SKIN,
 APPROVED_LEVEL1_ASSET,PUBLISHED_CASTLE_SKINS} from '../src/castle-appearance.mjs';

const pp='lotv_strategy_v2_players/owner',vp='lotv_strategy_v2_villages/village-000001';
const hash=n=>n.toString(16).repeat(64);
// THESE ARE SYNTHETIC CONTRACT DIGESTS, not real art or approved skins.
const synthetic=()=>[{skinId:'fixture_style',version:1,approvedManifestSha256:hash(1),
 map:{house:APPROVED_LEVEL1_ASSET,ground:hash(2),second:hash(3),full:hash(4)},
 estate:{house:APPROVED_LEVEL1_ASSET,ground:hash(5),second:hash(6),full:hash(7)}},
 {skinId:'fixture_other',version:1,approvedManifestSha256:hash(8),
 map:{house:APPROVED_LEVEL1_ASSET,ground:hash(9),second:hash(10),full:hash(11)},
 estate:{house:APPROVED_LEVEL1_ASSET,ground:hash(12),second:hash(13),full:hash(14)}}];
const entitlement=d=>({skinId:d.skinId,version:d.version,manifestFingerprint:createHash('sha256').update(JSON.stringify(d)).digest('hex')});
function store(){
 const data=new Map();let chain=Promise.resolve(),writes=0;
 return {data,get writes(){return writes;},run(fn){const task=chain.then(async()=>{
  const pending=new Map();let wrote=false;
  const tx={read:async k=>{assert(!wrote);return structuredClone(data.get(k)??null)},readMany:async ks=>{assert(!wrote);return ks.map(k=>structuredClone(data.get(k)??null))},
   create:(k,v)=>{wrote=true;assert(!data.has(k));pending.set(k,structuredClone(v));},
   write:(k,v)=>{wrote=true;pending.set(k,structuredClone(v));},serverTime:()=>1};
  const out=await fn(tx);for(const [k,v] of pending){data.set(k,v);writes++;}return out;
 });chain=task.catch(()=>{});return task;}};
}
const enter=(s,u='owner')=>strategyAction(s,u,{action:'enter',name:'Fixture House'});
const upgrade=(s,id='appearance_fixture_upgrade_02')=>strategyAction(s,'owner',{action:'upgrade',expectedRevision:s.data.get(pp).revision,requestId:id});
const open=(a,s,u='owner')=>a(s,u,{action:'open'});
const select=(a,s,skinId='fixture_style',revision=0,requestId='appearance_select_fixture_01',version=1,u='owner')=>a(s,u,{action:'select',skinId,version,expectedRevision:revision,requestId});
// Simulated SERVER-OWNED entitlement data. No app/real account/production
// grant or actual ownership is created by the module under test.
function seedEntitlements(s,defs=synthetic()){
 s.data.get(pp).castleSkinEntitlementsV1={schemaVersion:1,entries:defs.map(entitlement)};
}

test('existing legacy free house/levels always preserve approved stage thresholds, no write or store',async()=>{
 assert.deepEqual(Array.from({length:11},(_,i)=>castleStage(i)),
  ['unbuilt','house','ground','ground','ground','second','second','second','second','second','full']);
 for(const x of [-1,11,1.5,'1',NaN])assert.throws(()=>castleStage(x),/APPEARANCE_STATE_INVALID/);
 const s=store();await enter(s);const before=structuredClone(s.data),w=s.writes;
 const r=await open(castleAppearanceAction,s);
 assert.deepEqual(PUBLISHED_CASTLE_SKINS,[]);assert.equal(r.stage,'house');
 assert.deepEqual(r.selected,{skinId:FREE_SKIN,version:1});assert.deepEqual(r.available,[r.selected]);assert.deepEqual(r.renderSkin,r.selected);
 await assert.rejects(select(castleAppearanceAction,s,FREE_SKIN),/APPEARANCE_ALREADY_SELECTED/);
 await assert.rejects(select(castleAppearanceAction,s),/APPEARANCE_UNAVAILABLE/);
 assert.deepEqual(s.data,before);assert.equal(s.writes,w);
 // A true legacy level-zero plot stays unbuilt, not a synthetic house grant.
 const row=s.data.get(pp);row.homeTier=0;s.data.get(vp).slots[row.seat].homeTier=0;
 const legacy=await open(castleAppearanceAction,s);assert.equal(legacy.stage,'unbuilt');assert.equal(legacy.renderSkin.skinId,FREE_SKIN);
 assert.equal(s.writes,w);assert(!Object.hasOwn(row,'castleAppearanceV1'));
});
test('complete server catalog and actual ownership required; level-one stays original',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);
 const w=s.writes;assert.deepEqual((await open(a,s)).available,[{skinId:FREE_SKIN,version:1}]);
 await assert.rejects(select(a,s),/APPEARANCE_NOT_OWNED/);
 seedEntitlements(s);assert.equal((await open(a,s)).available.length,3);
 await assert.rejects(select(a,s),/APPEARANCE_HOME_REQUIRED/);
 await assert.rejects(select(a,s,'fixture_style',0,'appearance_version_invalid',2),/APPEARANCE_UNAVAILABLE/);
 await assert.rejects(a(s,'owner',{action:'grant',skinId:'fixture_style'}),/APPEARANCE_REQUEST_INVALID/);
 await assert.rejects(a(s,'owner',{action:'select',skinId:'fixture_style',expectedRevision:0,requestId:'appearance_bad_path_01',version:1,path:'res://other.glb'}),/APPEARANCE_REQUEST_INVALID/);
 assert.equal(s.writes,w);assert.equal((await open(a,s)).renderSkin.skinId,FREE_SKIN);
});
test('selection atomically changes only owner cosmetic revision and public ID/version; old clients ignore it',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await enter(s,'neighbor');
 await upgrade(s);seedEntitlements(s);
 const p=structuredClone(s.data.get(pp)),v=structuredClone(s.data.get(vp));
 const neighbor=structuredClone(s.data.get('lotv_strategy_v2_players/neighbor')),w=s.writes;
 const r=await select(a,s);assert.equal(r.revision,1);assert.equal(r.stage,'ground');
 assert.deepEqual(r.selected,{skinId:'fixture_style',version:1});assert.deepEqual(r.selected,r.renderSkin);
 assert.deepEqual(r.receipt,{requestId:'appearance_select_fixture_01',skinId:'fixture_style',version:1,replayed:false});
 const next=structuredClone(s.data.get(pp));delete next.castleAppearanceV1;assert.deepEqual(next,p);
 const updated=structuredClone(s.data.get(vp));assert.equal(updated.revision,v.revision+1);
 assert.deepEqual(updated.slots[p.seat].castleAppearanceV1,{skinId:'fixture_style',version:1});
 delete updated.slots[p.seat].castleAppearanceV1;updated.revision--;assert.deepEqual(updated,v);
 assert.deepEqual(s.data.get('lotv_strategy_v2_players/neighbor'),neighbor);assert.equal(s.writes,w+2);
 const old=await strategyAction(s,'owner',{action:'snapshot'});
 assert.equal(old.ownRevision,p.revision);assert.equal(old.plots[p.seat].homeTier,2);
 assert(!Object.hasOwn(old.plots[p.seat],'castleAppearanceV1'));assert(!JSON.stringify(old).includes('fixture_style'));
 await upgrade(s,'appearance_fixture_upgrade_03');const after=await open(a,s);
 assert.equal(after.homeTier,3);assert.equal(after.revision,1);assert.deepEqual(after.renderSkin,r.renderSkin);
 assert.deepEqual(s.data.get(vp).slots[p.seat].castleAppearanceV1,r.selected);
 assert.equal((await open(a,s,'neighbor')).selected.skinId,FREE_SKIN);
});
test('return to free does not revoke ownership; exact old replay remains read-only',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await upgrade(s);seedEntitlements(s);
 const before=structuredClone(s.data.get(pp).castleSkinEntitlementsV1);
 await select(a,s);await select(a,s,'fixture_other',1,'appearance_select_other_01');
 const back=await select(a,s,FREE_SKIN,2,'appearance_return_free_01');
 assert.equal(back.revision,3);assert.deepEqual(back.available,[{skinId:FREE_SKIN,version:1},{skinId:'fixture_style',version:1},{skinId:'fixture_other',version:1}]);
 const w=s.writes,r=await select(a,s);
 assert.equal(r.selected.skinId,FREE_SKIN);assert.equal(r.receipt.skinId,'fixture_style');assert(r.receipt.replayed);
 await assert.rejects(select(a,s,'fixture_other',0),/APPEARANCE_REQUEST_REUSED/);
 await assert.rejects(select(a,s,'fixture_style',3),/APPEARANCE_REQUEST_REUSED/);
 assert.equal(s.writes,w);assert.deepEqual(s.data.get(pp).castleSkinEntitlementsV1,before);
});
test('competing simultaneous selections commit one; exact repeated ID creates no duplicate write',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await upgrade(s);seedEntitlements(s);
 const w=s.writes;
 const races=await Promise.allSettled([select(a,s),select(a,s,'fixture_other',0,'appearance_select_other_01')]);
 assert.equal(races.filter(x=>x.status==='fulfilled').length,1);assert.equal(s.writes,w+2);
 const hit=races.find(x=>x.status==='fulfilled').value.receipt;
 const replay=await select(a,s,hit.skinId,0,hit.requestId);assert(replay.receipt.replayed);assert.equal(s.writes,w+2);
 const w2=s.writes;
 const repeated=await Promise.all([select(a,s,FREE_SKIN,1,'appearance_return_free_01'),select(a,s,FREE_SKIN,1,'appearance_return_free_01')]);
 assert.equal(repeated.filter(r=>r.receipt.replayed).length,1);assert.equal(s.writes,w2+2);
});
test('registry rejects missing stages, altered first house, paths, duplicate skin IDs, mutable/unverified manifests',async()=>{
 const changes=[
  a=>delete a[0].map.full,a=>delete a[0].estate,a=>a[0].map.house='different_house',
  a=>a[0].estate.house='res://fixture.glb',a=>a[0].map.ground='https://example.invalid/skin.glb',
  a=>a[0].map.second=a[0].map.ground,a=>a[0].approvedManifestSha256='not-a-digest',
  a=>a[0].skinId=FREE_SKIN,a=>a[0].skinId='../asset',a=>a[1].skinId=a[0].skinId,
  a=>a[0].version=0,a=>a[0].price=1000,a=>delete a[0]
 ];
 for(const f of changes){const c=synthetic();f(c);assert.throws(()=>createCastleAppearanceAction(c),/APPEARANCE_CATALOG_INVALID/);}
 assert.throws(()=>createCastleAppearanceAction(Array(33).fill(synthetic()[0])),/APPEARANCE_CATALOG_INVALID/);
 const fixture=synthetic(),a=createCastleAppearanceAction(fixture),s=store();await enter(s);await upgrade(s);seedEntitlements(s,fixture);
 fixture[0].map.ground=hash(15);await select(a,s);assert.equal((await open(a,s)).selected.skinId,'fixture_style');
 const fallback=await open(createCastleAppearanceAction(fixture),s);assert(fallback.selectionUnavailable);assert.equal(fallback.renderSkin.skinId,FREE_SKIN);
 const removed=await open(castleAppearanceAction,s);assert(removed.selectionUnavailable);assert.equal(removed.selected.skinId,FREE_SKIN);
 const w=s.writes;await assert.rejects(select(createCastleAppearanceAction(fixture),s,'fixture_style',1,'appearance_new_asset_01'),/APPEARANCE_NOT_OWNED/);assert.equal(s.writes,w);
});
test('corrupt entitlements/public selection/history fail closed; no caller can inject ownership',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await upgrade(s);seedEntitlements(s);await select(a,s);
 const backup=structuredClone(s.data.get(pp)),v=structuredClone(s.data.get(vp)),w=s.writes;
 s.data.get(vp).slots[0].castleAppearanceV1.skinId='fixture_other';await assert.rejects(open(a,s),/APPEARANCE_STATE_INVALID/);
 s.data.set(vp,structuredClone(v));s.data.get(pp).castleSkinEntitlementsV1.entries.push(synthetic()[0]);
 await assert.rejects(open(a,s),/APPEARANCE_STATE_INVALID/);
 s.data.set(pp,structuredClone(backup));s.data.get(pp).castleAppearanceV1.history[0].expectedRevision=5;
 await assert.rejects(open(a,s),/APPEARANCE_STATE_INVALID/);
 s.data.set(pp,structuredClone(backup));s.data.get(pp).castleSkinEntitlementsV1.entries=[];
 const fallback=await open(a,s);assert(fallback.selectionUnavailable);assert.equal(fallback.selected.skinId,FREE_SKIN);
 await assert.rejects(select(a,s,'fixture_other',1,'appearance_bad_owner_01'),/APPEARANCE_NOT_OWNED/);
 await assert.rejects(a(s,'owner',{action:'open',uid:'other'}),/APPEARANCE_REQUEST_INVALID/);
 assert.equal(s.writes,w);
});
test('bounded replay ring cannot be used to roll back cosmetic revision or change economy',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await upgrade(s);seedEntitlements(s);
 await select(a,s);
 for(let i=1;i<=66;i++)await select(a,s,i%2?FREE_SKIN:'fixture_style',i,'appearance_ring_'+String(i).padStart(8,'0'));
 const state=s.data.get(pp).castleAppearanceV1;assert.equal(state.revision,67);assert.equal(state.history.length,64);
 const w=s.writes;
 await assert.rejects(select(a,s),/APPEARANCE_STATE_CHANGED/);
 assert.equal(s.writes,w);assert.equal(s.data.get(pp).revision,1);
});
test('story and real economy writes preserve selected appearance, membership and owner isolation',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await upgrade(s);seedEntitlements(s);
 const p=s.data.get(pp),before=structuredClone(p.resources);
 await Promise.all([select(a,s),storyAction(s,'owner',{action:'open'}),strategyAction(s,'owner',{action:'claim_starter_pack',expectedRevision:p.revision,requestId:'appearance_real_starter'})]);
 assert.equal((await open(a,s)).selected.skinId,'fixture_style');
 assert(s.data.get(pp).storyV1);assert(s.data.get(pp).starterPackClaim);
 assert.equal(s.data.get(pp).resources.gold,before.gold+300);assert.equal(s.data.get(pp).revision,2);
 await assert.rejects(open(a,s,'unknown'),/APPEARANCE_MEMBERSHIP_REQUIRED/);
 s.data.get(pp).status='suspended';await assert.rejects(open(a,s),/APPEARANCE_MEMBERSHIP_REQUIRED/);
});
test('abandoned transaction attempts cannot duplicate cosmetic receipt or public revision',async()=>{
 const a=createCastleAppearanceAction(synthetic()),s=store();await enter(s);await upgrade(s);seedEntitlements(s);
 const snap=structuredClone(s.data),run=s.run.bind(s);let abandoned=0,attempts=0;const w=s.writes;
 s.run=async fn=>{
  attempts++;await fn({read:async k=>structuredClone(snap.get(k)??null),write(){abandoned++}});
  attempts++;return run(fn);
 };
 const r=await select(a,s);assert.equal(r.revision,1);assert.equal(attempts,2);assert.equal(abandoned,2);assert.equal(s.writes,w+2);
 assert.equal(s.data.get(pp).castleAppearanceV1.history.length,1);
 assert.equal(s.data.get(vp).revision,snap.get(vp).revision+1);
});
