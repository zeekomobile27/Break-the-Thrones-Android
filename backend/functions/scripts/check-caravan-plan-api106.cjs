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


const D=require('../lib/personalDeadlines'),P=require('../lib/caravanPlan'),W=require('../lib/world');
(async()=>{
 await sync('a');await sync('b');await call('a','joinWorld');await call('b','joinWorld');
 const s=clone(docs.get(player('a')));s.buildings.CASTLE=22;s.heritage={CARAVANSERAI:4};s.resources={wheat:100000,iron:100000,gold:100000};docs.set(player('a'),s);
 const before=await sync('a'),other=clone(docs.get(player('b'))),frozen=clone([...docs]);
 const sites=before.derived.caravanPlan.sites,orders=['wheat','iron','gold'].map((k,i)=>({nodeId:sites.find(n=>n.resource===k).id,mode:['MERCHANT','ROYAL','SMALL'][i]}));
 const action={type:'START_CARAVAN_PLAN',orders},expectedRevision=before.state.revision;
 const q=await call('a','previewGameAction',{action,expectedRevision});
 assert.deepEqual([...docs],frozen);assert.equal(q.caravanPlan.trips.length,3);
 const request={operationId:'v'.repeat(80),requestId:randomUUID(),expectedRevision,action};
 const attempts=await Promise.allSettled(Array.from({length:20},()=>call('a','gameAction',request)));
 assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
 assert(attempts.filter(r=>r.status==='rejected').every(r=>r.reason.message==='JOURNAL_ALREADY_ACCEPTED'));
 const result=attempts.find(r=>r.status==='fulfilled').value;
 assert.equal(result.state.revision,expectedRevision+1);assert.deepEqual(result.state.resources,q.caravanPlan.balanceAfter);
 assert.equal(result.state.jobs.length,3);assert.equal(result.journalReceipt.status,'ACCEPTED');assert.deepEqual(docs.get(player('b')),other);
 assert.equal((await call('a','getPendingOperation',{method:'gameAction',request})).status,'ACCEPTED');
 assert.equal((await call('b','getPendingOperation',{method:'gameAction',request})).status,'NOT_FOUND');
 const task=root+'/personalDeadlines/'+D.personalDeadlineKey('a');
 assert.equal(docs.get(task).dueAtMs,Math.min(...result.state.jobs.map(j=>j.endsAtMs)));
 const latest=clone([...docs]);
 await assert.rejects(call('a','gameAction',{...request,requestId:randomUUID(),operationId:randomUUID()}),err('REVISION_CONFLICT'));
 assert.deepEqual([...docs],latest);
 const j=result.state.jobs.find(j=>j.id.endsWith(':V2'));
 const cancellation=await call('a','gameAction',{operationId:randomUUID(),requestId:randomUUID(),expectedRevision:result.state.revision,action:{type:'CANCEL_EXPEDITION',jobId:j.id}});
 assert.equal(cancellation.state.jobs.length,2);
 assert.equal(cancellation.state.resources.wheat,result.state.resources.wheat+240);
 assert.equal(cancellation.state.resources.iron,result.state.resources.iron+60);
 clock=Math.max(...cancellation.state.jobs.map(j=>j.endsAtMs));
 const worker=api.internalPersonalMaintenance.runPersonalDeadlineBatch;
 await Promise.all(Array.from({length:10},()=>worker(W.REALM,10)));
 const done=clone(docs.get(player('a')));assert.equal(done.jobs.length,0);assert.equal(done.activities.counts.explore,2);assert.equal(done.expeditionHistory.length,3);
 assert(!docs.has(task));assert.deepEqual(docs.get(player('b')),other);
 await worker(W.REALM,10);assert.deepEqual(docs.get(player('a')),done);
 console.log('PASS 106 authenticated callable: read-only quote, 20 identical submissions, one charge, journal and cross-account isolation, independent cancel, concurrent worker returns exactly once without player login');
 const {exerciseCaravan}=require('./demo-caravan-plan107.cjs');
 const account=uid=>async(name,data={})=>{
  try{return await call(uid,name,data);}
  catch(e){e.status=e.code?.toUpperCase().replaceAll('-','_');throw e;}
 };
 await exerciseCaravan(account('emulator-caravan-a'),account('emulator-caravan-b'));
 console.log('PASS 107 shared new-city caravan integration scenario on actual callable handlers (in-memory transactions): locked capacity, exact quote, private journal and child cancellation');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
