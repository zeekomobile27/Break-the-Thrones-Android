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
 const start=Date.parse('2026-12-19T15:00:00Z');clock=start;
 await assert.rejects(Promise.resolve().then(()=>call(undefined,'getPalace')),e=>e.code==='unauthenticated');
 await assert.rejects(call('a','getPalace',{points:999}),e=>e.code==='invalid-argument');
 await assert.rejects(call('a','getPalace'),e=>e.code==='failed-precondition');
 const a=await call('a','syncState'),b=await call('b','syncState');
 const view=await call('a','getPalace'),weekId=view.palace.weekId;
 assert.equal(view.palace.phase,'LOCKED');
 const act=(uid,type,w=weekId)=>call(uid,'palaceAction',{type,weekId:w});
 await assert.rejects(act('a','JOIN'),e=>e.message==='PALACE_NOT_OPEN');
 await assert.rejects(call('a','palaceAction',{type:'JOIN',weekId,points:999}),e=>e.code==='invalid-argument');
 // Fixture simulates prior legitimate contributions by other players; no callable accepts this.
 const realmPath='demoRealms/demo-realm-1',palacePath=realmPath+'/governance/palace';
 docs.set(realmPath,{points:8100,revision:3,contributors:3});
 const [one,two]=await Promise.all([act('a','JOIN'),act('a','JOIN')]);assert.equal(two.palace.participants,1);assert.equal(one.palace.personalPoints,0);
 await assert.rejects(act('b','RECORD'),e=>e.message==='PALACE_JOIN_REQUIRED');
 await act('b','JOIN');assert.equal((await call('a','getPalace')).palace.participants,2);
 const x=await game('a',a,{type:'UPGRADE_BUILDING',building:'CASTLE'});
 assert.equal((await act('a','RECORD')).palace.personalPoints,0);
 clock=x.state.jobs[0].endsAtMs;
 const scored=await act('a','RECORD');assert.equal(scored.palace.personalPoints,30);assert.equal(scored.palace.leader.points,30);assert.equal(scored.state.buildings.CASTLE,2);assert.equal(scored.derived.sharedRealm.points,8130);
 const id=scored.palace.leader.id;assert.notEqual(id,'a');assert.equal(id.length,64);
 const [r1,r2]=await Promise.all([act('a','RECORD'),act('a','RECORD')]);assert.equal(r1.palace.personalPoints,30);assert.equal(r2.palace.personalPoints,30);
 const bJob=await game('b',b,{type:'UPGRADE_BUILDING',building:'CASTLE'});clock=bJob.state.jobs[0].endsAtMs;
 const synced=await call('b','syncState');assert.equal(synced.state.buildings.CASTLE,2);const tied=await call('b','getPalace');assert.equal(tied.palace.leader.id,id);assert.equal(tied.palace.personalPoints,30);
 const again=await act('b','RECORD');assert.equal(again.palace.personalPoints,30);
 clock=start+14400000;await assert.rejects(act('b','RECORD'),e=>e.message==='PALACE_NOT_OPEN');
 const [closed,other]=await Promise.all([call('a','getPalace'),call('b','getPalace')]);assert.equal(closed.palace.isRuler,true);assert.equal(other.palace.isRuler,false);assert.equal(closed.palace.history.length,1);assert.equal(docs.get(palacePath).history.length,1);assert.equal(closed.palace.crown.id,id);
 clock+=604800000;assert.equal((await call('a','getPalace')).palace.crown,null);
 await assert.rejects(act('a','JOIN'),e=>e.message==='PALACE_WEEK_CHANGED');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(Promise.resolve().then(()=>call('a','getPalace')),e=>e.code==='failed-precondition');
 console.log('PASS palace callable transaction suite: auth, schema, gate, two accounts, pending job, settlement, replay, tie, finalization, expiry, stale week, emulator guard');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
