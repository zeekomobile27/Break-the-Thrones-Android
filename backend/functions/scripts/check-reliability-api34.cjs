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
 const u='reliability', v='other';const a=await call(u,'syncState'),b=await call(v,'syncState');
 const action={type:'UPGRADE_BUILDING',building:'CASTLE'},op=randomUUID(),playerPath='demoPlayers/'+u,realmPath='demoRealms/demo-realm-1';
 const initial=clone(docs.get(playerPath));
 await assert.rejects(Promise.resolve().then(()=>call(u,'gameAction',{'action,expectedRevision':1,operationId:op})),e=>e.code==='invalid-argument');
 await assert.rejects(game(u,a,action,'__reserved_operation__'),e=>e.code==='invalid-argument');
 assert.deepEqual(docs.get(playerPath),initial);
 const results=await Promise.all(Array.from({length:100},()=>game(u,a,action,op)));
 assert.equal(results.filter(x=>!x.replayed).length,1);assert.equal(docs.get(playerPath).resources.wheat,7500);assert.equal(docs.get(playerPath).jobs.length,1);
 assert.equal([...docs.keys()].filter(k=>k.startsWith(playerPath+'/operations/')).length,1);
 const rival=await Promise.allSettled(Array.from({length:30},()=>game(v,b,action)));
 assert.equal(rival.filter(x=>x.status==='fulfilled').length,1);assert.equal(rival.filter(x=>x.status==='rejected'&&x.reason.code==='aborted').length,29);
 const saved=clone(docs.get(playerPath));const receiptPath=playerPath+'/operations/'+op,receipt=clone(docs.get(receiptPath));
 docs.set(receiptPath,{...receipt,acceptedRevision:receipt.acceptedRevision+10});
 await assert.rejects(game(u,a,action,op),e=>e.message==='OPERATION_RECEIPT_INCONSISTENT');assert.deepEqual(docs.get(playerPath),saved);docs.set(receiptPath,receipt);
 const broken=clone(saved);broken.jobs.push(clone(broken.jobs[0]));docs.set(playerPath,broken);const beforeRealm=clone(docs.get(realmPath));
 clock=saved.jobs[0].endsAtMs;
 await assert.rejects(call(u,'syncState'),e=>e.message==='STATE_INTEGRITY_FAILED');assert.deepEqual(docs.get(playerPath),broken);assert.deepEqual(docs.get(realmPath),beforeRealm);
 docs.set(playerPath,saved);
 const finished=await Promise.all(Array.from({length:100},()=>call(u,'syncState')));
 assert(finished.every(x=>x.state.buildings.CASTLE===2&&x.derived.sharedRealm.personalPoints===30));
 assert.equal(docs.get(playerPath).completionLog.length,1);assert.equal(docs.get(realmPath).points,30);
 const settled=clone(docs.get(playerPath));await assert.rejects(game(u,{state:{revision:settled.revision}},{type:'BUY_ITEM',item:'VIP_30D',amount:100}),e=>e.message==='INSUFFICIENT_RESOURCES');assert.deepEqual(docs.get(playerPath),settled);
 const other=await call(v,'syncState');assert.equal(other.derived.sharedRealm.points,60);assert.equal(other.derived.sharedRealm.personalPoints,30);
 console.log('PASS reliability callable: malformed fields, reserved ID, 100 replays, 30 conflicting writes, corrupt receipt, corrupt snapshot rollback, 100 settlements, insufficient funds rollback, independent account');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
