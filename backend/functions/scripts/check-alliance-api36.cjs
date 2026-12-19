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
 const ids=['a','b','c','d'];await Promise.all(ids.map(uid=>call(uid,'syncState')));
 const get=(uid,tag=null)=>call(uid,'getAlliance',{tag});
 const cmd=(uid,type,tag,revision,target=null,mode=null,operationId=randomUUID())=>call(uid,'allianceAction',{operationId,command:{type,tag,revision,target,mode}});
 const aid=(await get('a')).selfId,bid=(await get('b')).selfId,cid=(await get('c')).selfId;
 const err=reason=>e=>e.message===reason;
 assert.equal((await get('a')).alliance,null);
 await assert.rejects(get('not-synced'),err('SYNC_REQUIRED'));
 const op=randomUUID();await cmd('a','CREATE','BTT',0,null,'APPROVAL',op);
 const replay=await cmd('a','CREATE','BTT',0,null,'APPROVAL',op);assert.equal(replay.replayed,true);
 await assert.rejects(cmd('a','CREATE','BTT',0,null,'OPEN',op),err('OPERATION_ID_REUSED'));
 assert.equal((await get('a')).alliance.role,'LEADER');assert.equal((await get('b','BTT')).alliance.members.length,0);
 await assert.rejects(cmd('b','JOIN','BTT',1),err('ALLIANCE_APPROVAL_REQUIRED'));
 await cmd('b','REQUEST','BTT',1);assert.equal((await get('b','BTT')).alliance.requested,true);assert.equal((await get('c','BTT')).alliance.requests.length,0);
 await assert.rejects(cmd('c','APPROVE','BTT',2,bid),err('ALLIANCE_FORBIDDEN'));
 await cmd('a','APPROVE','BTT',2,bid);assert.equal((await get('b')).membership,'BTT');assert.equal((await get('b')).alliance.role,'MEMBER');
 await assert.rejects(cmd('b','PROMOTE','BTT',3,aid),err('ALLIANCE_FORBIDDEN'));
 await cmd('a','PROMOTE','BTT',3,bid);await cmd('c','REQUEST','BTT',4);await cmd('b','APPROVE','BTT',5,cid);
 assert.equal((await get('c')).alliance.memberCount,3);
 await assert.rejects(cmd('a','LEAVE','BTT',6),err('ALLIANCE_TRANSFER_OR_CLOSE'));
 await assert.rejects(cmd('a','CLOSE','BTT',6),err('ALLIANCE_MEMBERS_REMAIN'));
 await assert.rejects(cmd('b','REMOVE','BTT',6,cid),err('ALLIANCE_FORBIDDEN'));
 await cmd('a','TRANSFER','BTT',6,bid);assert.equal((await get('a')).alliance.role,'MEMBER');assert.equal((await get('b')).alliance.role,'LEADER');
 await assert.rejects(cmd('b','REMOVE','BTT',6,cid),err('ALLIANCE_REVISION_CONFLICT'));
 await cmd('b','REMOVE','BTT',7,cid);assert.equal((await get('c')).membership,null);
 await cmd('a','LEAVE','BTT',8);await cmd('b','CLOSE','BTT',9);assert.equal((await get('b')).membership,null);
 await assert.rejects(cmd('d','CREATE','BTT',0,null,'OPEN'),err('ALLIANCE_TAG_RESERVED'));
 console.log('PASS alliance API: approval, roles, authorization, transfer, removal, leave, close, private roster, idempotency');
 await cmd('a','CREATE','AAA',0,null,'OPEN');await cmd('b','CREATE','BBB',0,null,'OPEN');
 const results=await Promise.allSettled([cmd('d','JOIN','AAA',1),cmd('d','JOIN','BBB',1)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.message==='ALLIANCE_ALREADY_MEMBER').length,1);
 assert.equal((await get('d')).membership,'AAA');
 await assert.rejects(cmd('a','MODE','AAA',2,null,['OPEN']),err('ALLIANCE_INVALID_COMMAND'));
 await cmd('b','MODE','BBB',1,null,'APPROVAL');await cmd('c','REQUEST','BBB',2);clock+=7*86400000;await assert.rejects(cmd('b','APPROVE','BBB',3,cid),err('ALLIANCE_NO_REQUEST'));
 await cmd('c','REQUEST','BBB',3);await cmd('c','WITHDRAW','BBB',4);assert.equal((await get('b')).alliance.requests.length,0);
 console.log('PASS alliance API: competing joins, expiry, withdrawal, strict input, revision conflict');
 const playerBefore=structuredClone(docs.get('demoPlayers/a'));await get('a');assert.deepEqual(docs.get('demoPlayers/a'),playerBefore);
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(get('a'),err('DEMO_ONLY'));
 console.log('PASS alliance API: player state unchanged and emulator-only gate');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
