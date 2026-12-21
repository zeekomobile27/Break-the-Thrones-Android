// Serialized transaction double for atomicity, order and race/replay regression; not a live Firestore test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let failQueryPath=null;
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 if(p===failQueryPath)throw Error('TEST_QUERY_DOWN');assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const loader=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp(){}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};return loader.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);}finally{Module._load=loader;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});const originalNow=Date.now;Date.now=()=>clock;
const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const sync=uid=>call(uid,'syncState');
const root='demoRealms/demo-realm-1',root2='demoRealms/demo-realm-2',palacePath=root+'/governance/palace',courtPath=root+'/governance/royalCourt',calendarPath=root+'/configuration/royalOccasions',player=u=>'demoPlayers/'+u;

const {journaled}=require('./journal-test-helpers102.cjs');
const {parseJournal,JOURNALED_METHODS}=require('../lib/operationJournal');
const frozen=()=>clone([...docs]),status=(u,method,request)=>call(u,'getPendingOperation',{method,request}),close=(u,method,request)=>call(u,'closePendingOperation',{method,request});
(async()=>{
 await sync('a');await sync('b');
 await journaled(call,'a','joinWorld',{},docs);
 const start=await sync('a'),method='gameAction',request={requestId:randomUUID(),operationId:randomUUID(),expectedRevision:start.state.revision,action:{type:'UPGRADE_BUILDING',building:'CASTLE'}};
 const all=await Promise.allSettled(Array.from({length:20},()=>call('a',method,request)));
 if(!all.some(x=>x.status==="fulfilled"))console.error(all[0].reason);
 assert.equal(all.filter(x=>x.status==='fulfilled').length,1);assert(all.filter(x=>x.status==='rejected').every(x=>x.reason.message==='JOURNAL_ALREADY_ACCEPTED'));
 const accepted=all.find(x=>x.status==='fulfilled').value;assert.equal(accepted.state.jobs.length,1);assert.equal(accepted.journalReceipt.status,'ACCEPTED');
 const saved=frozen(),receipt=await status('a',method,{action:{building:'CASTLE',type:'UPGRADE_BUILDING'},expectedRevision:request.expectedRevision,requestId:request.requestId,operationId:request.operationId});
 assert.equal(receipt.status,'ACCEPTED');assert.equal((await status('b',method,request)).status,'NOT_FOUND');
 assert.equal((await status('a',method,{...request,action:{type:'UPGRADE_BUILDING',building:'FARM_1'}})).status,'CONFLICT');
 assert.equal((await status('a','joinWorld',{requestId:request.requestId})).status,'CONFLICT');
 assert.equal((await close('a',method,request)).status,'ACCEPTED');assert.deepEqual(frozen(),saved);
 assert.equal(Object.keys(docs.get(player('a')+'/requestReceipts/'+request.requestId)).length,5);
 console.log('PASS 102 gameAction: 20 duplicate submissions, one exact charge, canonical reorder, cross-account isolation, method/payload collision and compact receipt');
 // Receipt resolution is independent of gameplay validity or current kingdom.
 const original=docs.get(player('a'));docs.set(player('a'),{schemaVersion:999});
 assert.equal((await status('a',method,request)).status,'ACCEPTED');
 await assert.rejects(call('a',method,request),err('JOURNAL_ALREADY_ACCEPTED'));
 docs.set(player('a'),original);
 // Corrupt receipt fails closed, rather than being overwritten or re-executed.
 const rp=player('a')+'/requestReceipts/'+request.requestId,originalReceipt=docs.get(rp);
 docs.set(rp,{...originalReceipt,digest:'bad'});const bad=frozen();
 assert.equal((await status('a',method,request)).status,'UNVERIFIED');assert.equal((await close('a',method,request)).status,'UNVERIFIED');
 await assert.rejects(call('a',method,request),err('JOURNAL_RECEIPT_INCONSISTENT'));assert.deepEqual(frozen(),bad);docs.set(rp,originalReceipt);
 console.log('PASS 102 receipt survives stale/corrupt gameplay state; malformed receipt blocks replay and closing');
 // A server transaction racing a close has just two outcomes: accepted or permanently closed.
 for(let n=0;n<12;n++){
  const req={requestId:randomUUID()},before=await status('b','joinWorld',req);assert.equal(before.status,'NOT_FOUND');
  const old=frozen();
  const operations=n%2?[()=>call('b','joinWorld',req),()=>close('b','joinWorld',req)]:[()=>close('b','joinWorld',req),()=>call('b','joinWorld',req)];
  const outcomes=await Promise.allSettled(operations.map(f=>f()));const final=await status('b','joinWorld',req);
  assert.equal(final.status,n%2?'ACCEPTED':'CLOSED');
  if(final.status==='CLOSED'){assert(outcomes.some(x=>x.status==='rejected'&&x.reason.message==='JOURNAL_CLOSED'));const only=frozen().filter(([p])=>p!==player('b')+'/requestReceipts/'+req.requestId);assert.deepEqual(only,old);}
  await assert.rejects(call('b','joinWorld',req),err(final.status==='CLOSED'?'JOURNAL_CLOSED':'JOURNAL_ALREADY_ACCEPTED'));
 }
 console.log('PASS 102 12 deterministic close/submit races: close wins without gameplay writes or commit wins without cancellation');
 const refused={requestId:randomUUID(),operationId:randomUUID(),expectedRevision:0,action:{type:'UPGRADE_BUILDING',building:'CASTLE'}},pre=frozen();
 await assert.rejects(call('a',method,refused));assert.deepEqual(frozen(),pre);
 assert.equal((await status('a',method,refused)).status,'NOT_FOUND');assert.equal((await close('a',method,refused)).status,'CLOSED');
 await assert.rejects(call('a',method,refused),err('JOURNAL_CLOSED'));
 await assert.rejects(status(null,method,request),err('AUTH_REQUIRED'));
 await assert.rejects(status('a','getCatalog',request),err('JOURNAL_INVALID_REQUEST'));
 await assert.rejects(status('a',method,{...request,requestId:'../x'}),err('JOURNAL_INVALID_REQUEST'));
 await assert.rejects(status('a',method,{...request,large:'x'.repeat(33000)}),err('JOURNAL_REQUEST_TOO_LARGE'));
 const same={requestId:randomUUID(),x:[1,2],nested:{z:3,a:4}};
 assert.equal(parseJournal(method,same).digest,parseJournal(method,{nested:{a:4,z:3},x:[1,2],requestId:same.requestId}).digest);
 assert.notEqual(parseJournal(method,same).digest,parseJournal(method,{...same,x:[2,1]}).digest);
 assert.equal(JOURNALED_METHODS.size,13);
 console.log('PASS 102 failed writes roll back receipt, authenticated status, path/size validation, canonical nested arrays and explicit 13-method scope');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
