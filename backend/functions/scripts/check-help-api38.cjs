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
 const users=['a','b','c','d','e','f','g','outsider'];await Promise.all(users.map(uid=>call(uid,'syncState')));
 const get=uid=>call(uid,'getAllianceHelp'),cmd=(uid,type,tag,revision,target=null,mode=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target,mode}}),err=reason=>e=>e.message===reason;
 await cmd('a','CREATE','BTT',0,null,'OPEN');for(let i=1;i<=6;i++)await cmd(users[i],'JOIN','BTT',i);
 const a=await call('a','syncState'),started=await game('a',a,{type:'UPGRADE_BUILDING',building:'CASTLE'}),job=started.state.jobs[0];
 const ownerId=(await get('a')).selfId,request=()=>call('a','requestAllianceHelp',{jobId:job.id}),give=uid=>call(uid,'giveAllianceHelp',{ownerId,jobId:job.id});
 assert.equal((await request()).replayed,false);assert.equal((await request()).replayed,true);assert.equal((await get('b')).requests.length,1);
 assert(!JSON.stringify(await get('b')).includes('ownerUid'));await assert.rejects(get('outsider'),err('ALLIANCE_NOT_MEMBER'));await assert.rejects(give('outsider'),err('ALLIANCE_NOT_MEMBER'));await assert.rejects(give('a'),err('ALLIANCE_HELP_SELF'));
 const prior=structuredClone(docs.get('demoPlayers/a')),helper=structuredClone(docs.get('demoPlayers/b'));
 const retries=await Promise.all(Array.from({length:100},()=>give('b')));assert.equal(retries.filter(r=>!r.replayed).length,1);assert.equal(retries.filter(r=>r.replayed).length,99);assert.equal(docs.get('demoPlayers/a').revision,prior.revision+1);assert.deepEqual(docs.get('demoPlayers/a').resources,prior.resources);assert.deepEqual(docs.get('demoPlayers/b'),helper);
 console.log('PASS help API: authenticated board, no UID exposure, 100 duplicate requests, single reduction, no resource transfer');
 const many=await Promise.allSettled(['c','d','e','f','g'].map(give));assert(many.every(r=>r.status==='fulfilled'||r.reason.message==='ALLIANCE_HELP_LIMIT'));const view=(await get('a')).requests[0];assert(view.usedMs<=view.budgetMs&&view.helpCount<=5);assert.equal(docs.get('demoPlayers/a').jobs[0].endsAtMs,job.endsAtMs-view.usedMs);
 // Cannot recreate a ticket in a different guild or after rejoining.
 await cmd('a','TRANSFER','BTT',7,(await get('b')).selfId);await cmd('a','LEAVE','BTT',8);await cmd('a','CREATE','NEW',0,null,'OPEN');assert.equal((await request()).replayed,true);assert.equal((await get('a')).requests.length,0);
 console.log('PASS help API: competing helpers, capped time, ticket survives alliance change');
 // New owner, cancellation, expired job and no extra changes on rejected help.
 const d=await call('d','syncState'),dstarted=await game('d',d,{type:'UPGRADE_BUILDING',building:'CASTLE'}),dj=dstarted.state.jobs[0],did=(await get('d')).selfId;
 await call('d','requestAllianceHelp',{jobId:dj.id});await game('d',dstarted,{type:'CANCEL_JOB',jobId:dj.id});const unchanged=structuredClone([...docs]);await assert.rejects(call('b','giveAllianceHelp',{ownerId:did,jobId:dj.id}),err('ALLIANCE_HELP_JOB_UNAVAILABLE'));assert.deepEqual([...docs],unchanged);
 const es=await call('e','syncState'),ej=(await game('e',es,{type:'UPGRADE_BUILDING',building:'CASTLE'})).state.jobs[0],eid=(await get('e')).selfId;await call('e','requestAllianceHelp',{jobId:ej.id});clock=ej.endsAtMs-1000;
 const finished=await call('b','giveAllianceHelp',{ownerId:eid,jobId:ej.id});assert.equal(finished.reducedMs,1000);assert.equal(docs.get('demoPlayers/e').buildings.CASTLE,2);assert.equal(docs.get('demoPlayers/e').completionLog.filter(x=>x.id===ej.id).length,1);
 const realmBefore=docs.get('demoRealms/demo-realm-1').points;assert.equal((await call('b','giveAllianceHelp',{ownerId:eid,jobId:ej.id})).replayed,true);await call('e','syncState');assert.equal(docs.get('demoRealms/demo-realm-1').points,realmBefore);
 console.log('PASS help API: cancellation rollback, final-second completion and no duplicate realm points');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(get('b'),err('DEMO_ONLY'));console.log('PASS help API: production gate');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
