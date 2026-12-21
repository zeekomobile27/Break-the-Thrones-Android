const {journaled}=require('./journal-test-helpers102.cjs');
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
 const get=uid=>call(uid,'getAllianceDashboard'),cmd=(uid,type,tag,revision,target=null,mode=null,operationId=randomUUID())=>call(uid,'allianceAction',{operationId,command:{type,tag,revision,target,mode}}),err=reason=>e=>e.message===reason;
 for(const uid of ['a','b','c','d'])await call(uid,'syncState');
 const a0=await get('a'),b0=await get('b'),c0=await get('c');
 assert.equal(a0.membership,null);assert.deepEqual(a0.history,[]);assert.equal(a0.cooperation,null);
 const op=randomUUID();await cmd('a','CREATE','BTT',0,null,'APPROVAL',op);await cmd('a','CREATE','BTT',0,null,'APPROVAL',op);
 await cmd('b','REQUEST','BTT',1);await cmd('a','APPROVE','BTT',2,b0.selfId);
 await cmd('c','REQUEST','BTT',3);await cmd('a','REJECT','BTT',4,c0.selfId);
 const [leader,member,outsider]=await Promise.all([get('a'),get('b'),get('c')]);
 assert.equal(leader.history.length,5);assert.equal(leader.history[0].revision,5);
 assert.equal(member.history.some(e=>e.actor===c0.selfId||e.target===c0.selfId),false);assert.equal(outsider.alliance,null);
 assert(!JSON.stringify(leader).includes('ownerUid'));assert.equal(leader.alliance.role,'LEADER');assert.equal(leader.cooperation.level,1);assert.equal(member.alliance.role,'MEMBER');
 assert.equal(leader.history.filter(e=>e.type==='CREATE').length,1);
 await assert.rejects(call('d','getAllianceDashboard',{tag:'BTT'}),err('INVALID_FIELDS'));
 console.log('PASS dashboard: consistent membership, private admission journal, replay and no outsider access');
 const donation={tag:'BTT',project:'GRANARY',stage:1,resource:'wheat',amount:1000,expectedRevision:member.playerRevision};
 await journaled(call,'b','donateAllianceProject',{operationId:randomUUID(),donation},docs);
 const bfund=await get('b'),afund=await get('a');
 assert.equal(bfund.balance.wheat,member.balance.wheat-1000);assert.equal(bfund.cooperation.personalTotal.wheat,1000);assert.equal(afund.cooperation.personalTotal.wheat,0);
 assert.equal(afund.cooperation.projects[0].funded.wheat,1000);assert.equal(bfund.cooperation.revision,afund.cooperation.revision);
 console.log('PASS dashboard: shared project funding, revision, private contribution and exact balance');
 const a=await call('a','syncState'),started=await game('a',a,{type:'UPGRADE_BUILDING',building:'CASTLE'}),job=started.state.jobs[0];
 assert.equal((await get('a')).ownJobs[0].canRequest,true);await journaled(call,'a','requestAllianceHelp',{jobId:job.id},docs);
 assert.equal((await get('a')).ownJobs[0].canRequest,false);const board=await get('b');assert.equal(board.requests[0].jobId,job.id);assert(board.requests[0].canHelp);
 await journaled(call,'b','giveAllianceHelp',{ownerId:a0.selfId,jobId:job.id},docs);assert(!(await get('b')).requests[0].canHelp);
 const before=structuredClone([...docs]);await get('a');await get('b');assert.deepEqual([...docs],before);
 console.log('PASS dashboard: actual jobs, ticket status, bounded help and read-only snapshot');
 const {checkGuild,transition,allianceHistory,HISTORY_LIMIT}=require('../lib/alliance');
 const path='demoRealms/demo-realm-1/alliances/BTT',guild=docs.get(path);
 let old=structuredClone(guild);delete old.history;old=transition(old,a0.selfId,{tag:'BTT'},undefined,{type:'MODE',tag:'BTT',revision:old.revision,target:null,mode:'OPEN'},clock).guild;
 assert.equal(old.history.length,1);assert.equal(old.history[0].revision,old.revision);
 for(let i=0;i<80;i++)old=transition(old,a0.selfId,{tag:'BTT'},undefined,{type:'MODE',tag:'BTT',revision:old.revision,target:null,mode:i%2?'OPEN':'APPROVAL'},clock+i).guild;
 assert.equal(old.history.length,HISTORY_LIMIT);assert.equal(allianceHistory(old,'f'.repeat(64)).length,0);assert.equal(old.history.at(-1).revision,old.revision);
 let bad=structuredClone(old);bad.history[1].revision++;assert.throws(()=>checkGuild(bad,'BTT'),/ALLIANCE_INTEGRITY/);
 bad=structuredClone(old);bad.history[0].actor='raw-uid';assert.throws(()=>checkGuild(bad,'BTT'),/ALLIANCE_INTEGRITY/);
 console.log('PASS alliance history: legacy migration, bounded contiguous revisions, integrity fail-closed');
 await cmd('a','REMOVE','BTT',5,b0.selfId);assert.equal((await get('b')).membership,null);assert.deepEqual((await get('b')).history,[]);
 // Previously untested boundary: assistance must update palace forecast before close.
 const start=Date.parse('2026-12-19T15:00:00Z'),end=start+14400000;clock=start;
 const realmPath='demoRealms/demo-realm-1';docs.set(realmPath,{points:8100,revision:3,contributors:3});
 const p=await call('palace-owner','syncState');await call('palace-helper','syncState');
 await cmd('palace-owner','CREATE','ROY',0,null,'OPEN');await cmd('palace-helper','JOIN','ROY',1);
 const weekId=(await call('palace-owner','getPalace')).palace.weekId;
 await call('palace-owner','palaceAction',{type:'JOIN',weekId});
 const duration=job.endsAtMs-job.startsAtMs;clock=end-duration;
 const ps=await call('palace-owner','syncState'),pj=(await game('palace-owner',ps,{type:'UPGRADE_BUILDING',building:'CASTLE'})).state.jobs[0];
 assert.equal(pj.endsAtMs,end);assert.equal((await call('palace-owner','getPalace')).palace.projectedPersonalPoints,0);
 await call('palace-owner','requestAllianceHelp',{jobId:pj.id});const po=(await get('palace-owner')).selfId;
 await call('palace-helper','giveAllianceHelp',{ownerId:po,jobId:pj.id});
 assert.equal((await call('palace-owner','getPalace')).palace.projectedPersonalPoints,30);
 clock=end;assert.equal((await call('palace-owner','getPalace')).palace.personalPoints,30);
 await call('palace-owner','syncState');assert.equal((await call('palace-owner','getPalace')).palace.personalPoints,30);
 console.log('PASS help during palace: exclusive deadline, forecast correction, closing and single settlement');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(get('a'),err('DEMO_ONLY'));
 console.log('PASS dashboard: access revoked on removal and production remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
