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
 const start=Date.parse('2026-12-19T15:00:00Z'),end=start+14400000;clock=start;
 const realmPath='demoRealms/demo-realm-1',palacePath=realmPath+'/governance/palace';
 docs.set(realmPath,{points:8100,revision:3,contributors:3});
 const a=await call('offline','syncState'),b=await call('cancel','syncState'),c=await call('boundary','syncState'),d=await call('speed','syncState'),e=await call('old','syncState');
 const weekId=(await call('offline','getPalace')).palace.weekId;
 const act=(uid,type='JOIN')=>call(uid,'palaceAction',{type,weekId});
 for(const uid of ['offline','cancel','boundary','speed'])await act(uid);
 const action={type:'UPGRADE_BUILDING',building:'CASTLE'};
 const x=await game('offline',a,action);const duration=x.state.jobs[0].endsAtMs-start;
 assert.equal((await call('offline','getPalace')).palace.projectedPersonalPoints,30);assert.equal((await call('offline','getPalace')).palace.personalPoints,0);
 const y=await game('cancel',b,action);assert.equal((await call('cancel','getPalace')).palace.projectedPersonalPoints,30);
 await game('cancel',y,{type:'CANCEL_JOB',jobId:y.state.jobs[0].id});assert.equal((await call('cancel','getPalace')).palace.projectedPersonalPoints,0);
 // Work completed before joining must not score even if it was not synced.
 const old=await game('old',e,action);clock=old.state.jobs[0].endsAtMs;assert.equal((await act('old')).palace.projectedPersonalPoints,0);
 // Completion exactly at closing time is excluded; a speedup can move it inside.
 clock=end-duration;const cs=await call('boundary','syncState'),ds=await call('speed','syncState');
 const cjob=await game('boundary',cs,action);assert.equal(cjob.state.jobs[0].endsAtMs,end);assert.equal((await call('boundary','getPalace')).palace.projectedPersonalPoints,0);
 // Test-only fixture adds an owned speedup; no callable accepts inventory.
 const dp=docs.get('demoPlayers/speed');dp.inventory.SPEED_BUILD_15M=1;
 const dj=await game('speed',ds,action);assert.equal(dj.state.jobs[0].endsAtMs,end);
 const boosted=await game('speed',dj,{type:'SPEEDUP',jobId:dj.state.jobs[0].id,item:'SPEED_BUILD_15M'});assert.equal(boosted.state.inventory.SPEED_BUILD_15M,0);assert.equal((await call('speed','getPalace')).palace.projectedPersonalPoints,30);
 // Corrupt active ledger must fail without committing a result. Test-only direct fixture.
 const validLedger=structuredClone(docs.get(palacePath)),bad=structuredClone(validLedger);bad.round.projections[1].id=bad.round.projections[0].id;docs.set(palacePath,bad);await assert.rejects(call('old','getPalace'),e=>e.message==='PALACE_STATE_INCONSISTENT');assert.deepEqual(docs.get(palacePath),bad);docs.set(palacePath,validLedger);
 // Closing from a third party, before the offline account has settled, counts its job.
 clock=end;const closed=await call('old','getPalace');assert.equal(closed.palace.ranking.length,2);assert.equal(closed.palace.leader.points,30);assert.equal(docs.get('demoPlayers/offline').buildings.CASTLE,1);
 const ov=await call('offline','getPalace');assert.equal(ov.palace.isRuler,true);assert.equal(ov.palace.personalPoints,30);
 assert.equal((await call('boundary','getPalace')).palace.personalPoints,0);
 const result=structuredClone(docs.get(palacePath));clock=end+60000;await Promise.all([call('offline','syncState'),call('boundary','syncState'),call('speed','syncState')]);
 assert.equal(docs.get('demoPlayers/offline').buildings.CASTLE,2);assert.equal(docs.get('demoPlayers/boundary').buildings.CASTLE,2);assert.deepEqual(docs.get(palacePath),result);
 assert.equal((await call('boundary','getPalace')).palace.personalPoints,0);assert.equal((await call('offline','getPalace')).palace.personalPoints,30);
 await assert.rejects(act('cancel','RECORD'),e=>e.message==='PALACE_NOT_OPEN');
 console.log('PASS cutoff callable suite: offline result, cancellation, exact boundary, speedup, pre-enrollment exclusion, finalization immutability');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
