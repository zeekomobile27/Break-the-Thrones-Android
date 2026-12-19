// Runs the actual callable handlers with an isolated transactional in-memory adapter.
// This is not a substitute for Firestore emulator integration or SDK type checking.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const docs=new Map();const clone=x=>x===undefined?undefined:structuredClone(x);let pending=Promise.resolve(),clock=1700000000000;
const ref=p=>({path:p,collection:n=>({doc:id=>ref(`${p}/${n}/${id}`)}),get:async()=>snapshot(p)});
const snapshot=p=>({exists:docs.has(p),data:()=>clone(docs.get(p))});
const db={collection:n=>({doc:id=>ref(`${n}/${id}`)}),runTransaction(fn){const next=pending.then(async()=>{const writes=[];let write=false;const tx={delete:r=>{write=true;writes.push(()=>docs.delete(r.path));},get:async r=>{assert(!write,'read after write');return snapshot(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path),'duplicate create');docs.set(r.path,clone(data));});}};const result=await fn(tx);for(const apply of writes)apply();return result;});pending=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const originalLoad=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp:()=>{}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>''}};if(id==='firebase-functions/v2/https')return {onCall:(_o,fn)=>fn,HttpsError};return originalLoad.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),source=fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8');const moduleCode=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(moduleCode,file);}finally{Module._load=originalLoad;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});const originalNow=Date.now;Date.now=()=>clock;const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});const game=(uid,s,action,id=randomUUID())=>call(uid,'gameAction',{operationId:id,expectedRevision:s.state.revision,action});const realm=x=>x.derived.sharedRealm;
(async()=>{
 const {realmThreshold}=require('../lib/realm'),{seasonWeek,checkSeason}=require('../lib/season');
 const start=Date.parse('2026-12-14T00:00:00Z');clock=start+3600000;
 const blank=await call('a','syncState'),b=await call('b','syncState'),week=seasonWeek(clock);
 const join={type:'ENROLL_SEASON',season:'ROYAL_WORKS_V1',week};
 const err=message=>e=>e.message===message;
 await assert.rejects(game('a',blank,join),err('REALM_LEVEL_REQUIRED'));
 // Test-only direct adapter fixtures, not a callable or production path.
 const realmPath='demoRealms/demo-realm-1';docs.set(realmPath,{points:realmThreshold(25),revision:10,contributors:2});
 const p=docs.get('demoPlayers/a');p.buildings.CASTLE=12;p.resources={wheat:100000,iron:100000,gold:100000};p.inventory.SPEED_BUILD_15M=2;
 const seeded=await call('a','syncState');
 assert.equal(seeded.derived.season.realmLevel,25);
 const op=randomUUID(),requests=await Promise.all(Array.from({length:20},()=>game('a',seeded,join,op)));
 assert.equal(requests.filter(x=>!x.replayed).length,1);assert.equal(requests.filter(x=>x.replayed).length,19);
 const joined=await call('a','syncState');assert.equal(joined.derived.season.active.route,'ROYAL_WORKS_V1');
 assert.equal((await call('b','syncState')).derived.season.active,null);
 const other=await call('b','syncState');await assert.rejects(game('b',other,join),err('CASTLE_LEVEL_REQUIRED'));
 console.log('PASS season API: shared gate, individual castle requirement, isolated accounts, 20 enrollment retries');
 let current=joined;
 for(const building of ['FARM_1','MINE_1']){
  current=await game('a',current,{type:'UPGRADE_BUILDING',building});
  const job=current.state.jobs[0];clock=job.endsAtMs;current=await call('a','syncState');
 }
 clock+=86400000;current=await call('a','syncState');current=await game('a',current,{type:'COLLECT'});
 assert.equal(current.derived.season.available,1);
 const row=current.derived.courtRewards.entries.find(e=>e.group==='SEASON'),action=row.action;
 const snapshot=structuredClone([...docs]),preview=await call('a','previewGameAction',{expectedRevision:current.state.revision,action});assert.deepEqual([...docs],snapshot);assert.deepEqual(preview.balanceDelta,row.reward.resources);
 const rewardId=randomUUID();const result=await Promise.all(Array.from({length:30},()=>game('a',current,action,rewardId)));
 assert.equal(result.filter(x=>!x.replayed).length,1);assert.equal(result.filter(x=>x.replayed).length,29);
 const claimed=await call('a','syncState');for(const k of ['wheat','iron','gold'])assert.equal(claimed.state.resources[k],current.state.resources[k]+row.reward.resources[k]);
 assert.equal(claimed.derived.season.available,0);assert.equal(claimed.state.inventory.SPEED_BUILD_15M,current.state.inventory.SPEED_BUILD_15M+1);
 await assert.rejects(game('a',claimed,action),err('SEASON_CLAIM_CHANGED'));
 await assert.rejects(game('a',current,{...action,claimNumber:2},rewardId),err('OPERATION_ID_REUSED'));
 console.log('PASS season API: actual operation progress, preview without write, 30 claim retries, exact grants, old ordinal rejected');
 clock=start+604800000;const next=await call('a','syncState');assert.equal(next.derived.season.active,null);assert.equal(next.derived.season.history.length,1);
 await assert.rejects(game('a',next,join),err('SEASON_ROUND_CHANGED'));
 const newJoin=await game('a',next,{type:'ENROLL_SEASON',season:'HARVEST_ROADS_V1',week:seasonWeek(clock)});
 assert.equal(newJoin.derived.season.active.route,'HARVEST_ROADS_V1');assert.equal(newJoin.derived.season.history[0].route,'ROYAL_WORKS_V1');
 const stored=docs.get('demoPlayers/a');assert.equal(stored.sharedRealmPoints,undefined);checkSeason(stored.activities.season);
 console.log('PASS season API: closed cycle, archival and new route; no persisted shared authority');
 const bad=structuredClone(stored);bad.activities.season.claimed['ROYAL_WORKS_V1:1']=999;docs.set('demoPlayers/a',bad);
 await assert.rejects(call('a','syncState'),err('STATE_INTEGRITY_FAILED'));assert.deepEqual(docs.get('demoPlayers/a'),bad);
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(call('a','syncState'),err('DEMO_ONLY'));
 console.log('PASS season API: corrupt ledger fails without write; production stays closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
