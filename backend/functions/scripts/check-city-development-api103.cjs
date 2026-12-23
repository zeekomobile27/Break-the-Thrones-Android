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


const E=require('../lib/engine'),D=require('../lib/personalDeadlines');
(async()=>{
 await sync('a');await sync('b');
 const s=clone(docs.get(player('a')));s.buildings.CASTLE=4;s.resources={wheat:1e6,iron:1e6,gold:1e6};s.troops['INFANTRY:1']={available:50,wounded:20};docs.set(player('a'),s);
 const before=await sync('a'),other=clone(docs.get(player('b'))),frozen=clone([...docs]);
 const orders=[{type:'UPGRADE_BUILDING',building:'FARM_1'},{type:'RESEARCH',branch:'ECONOMY'},{type:'TRAIN',troop:'INFANTRY',tier:1,amount:10},{type:'TRAIN',troop:'CAVALRY',tier:1,amount:10},{type:'TRAIN',troop:'ARCHER',tier:1,amount:10},{type:'HEAL_GROUP',priority:'ELITE',amount:10}];
 const action={type:'START_DEVELOPMENT_PLAN',orders},expectedRevision=before.state.revision;
 const q=await call('a','previewGameAction',{action,expectedRevision});assert.deepEqual([...docs],frozen);assert.equal(q.developmentPlan.jobs.length,6);
 const request={operationId:'x'.repeat(80),requestId:randomUUID(),expectedRevision,action};
 const attempts=await Promise.allSettled(Array.from({length:20},()=>call('a','gameAction',request)));
 assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
 assert(attempts.filter(r=>r.status==='rejected').every(r=>r.reason.message==='JOURNAL_ALREADY_ACCEPTED'));
 const accepted=attempts.find(r=>r.status==='fulfilled').value;
 assert.equal(accepted.state.revision,expectedRevision+1);assert.equal(accepted.state.jobs.length,6);assert.equal(accepted.journalReceipt.status,'ACCEPTED');
 assert.deepEqual(accepted.state.resources,q.developmentPlan.balanceAfter);assert.deepEqual(docs.get(player('b')),other);
 const receipt=await call('a','getPendingOperation',{method:'gameAction',request});assert.equal(receipt.status,'ACCEPTED');
 assert.equal((await call('b','getPendingOperation',{method:'gameAction',request})).status,'NOT_FOUND');
 const scheduled=docs.get(root+'/personalDeadlines/'+D.personalDeadlineKey('a'));
 assert.equal(scheduled.dueAtMs,Math.min(...accepted.state.jobs.map(j=>j.endsAtMs)));
 await assert.rejects(call('a','gameAction',{...request,requestId:randomUUID(),operationId:randomUUID()}),err('REVISION_CONFLICT'));
 const latest=clone([...docs]);
 await assert.rejects(call('a','gameAction',{operationId:randomUUID(),expectedRevision:accepted.state.revision,action}),err('QUEUE_BUSY'));
 assert.deepEqual([...docs],latest);
 console.log('PASS 103 callable six parallel queues: exact read-only preview, 20 requests one commit, journal receipt, deadline, stale and busy rejection, account isolation');
 clock=Math.max(...accepted.state.jobs.map(j=>j.endsAtMs));
 const ready=await sync('a'),rows=ready.derived.courtRewards.entries;assert(rows.length>=2);
 const claims=rows.slice(0,24).map(r=>({id:r.id,count:1})),rewardAction={type:'CLAIM_REWARD_PLAN',claims},rev=ready.state.revision;
 const prior=clone([...docs]),otherState=clone(docs.get(player('b')));
 const rewardQuote=await call('a','previewGameAction',{action:rewardAction,expectedRevision:rev});assert.deepEqual([...docs],prior);
 assert.equal(rewardQuote.rewardPlan.totalClaims,claims.length);
 const rewardReq={operationId:randomUUID(),requestId:randomUUID(),expectedRevision:rev,action:rewardAction};
 const races=await Promise.allSettled(Array.from({length:20},()=>call('a','gameAction',rewardReq)));
 assert.equal(races.filter(x=>x.status==='fulfilled').length,1);assert(races.filter(x=>x.status==='rejected').every(x=>x.reason.message==='JOURNAL_ALREADY_ACCEPTED'));
 const rewardResult=races.find(x=>x.status==='fulfilled').value;
 assert.equal(rewardResult.state.revision,rev+1);
 for(const k of ['wheat','iron','gold'])assert.equal(rewardResult.state.resources[k]-ready.state.resources[k],rewardQuote.balanceDelta[k]);
 assert.deepEqual(docs.get(player('b')),otherState);
 assert.equal((await call('a','getPendingOperation',{method:'gameAction',request:rewardReq})).status,'ACCEPTED');
 const after=clone([...docs]);
 await assert.rejects(call('a','gameAction',{...rewardReq,requestId:randomUUID(),operationId:randomUUID()}),err('REVISION_CONFLICT'));
 await assert.rejects(call('a','gameAction',{operationId:randomUUID(),expectedRevision:rev+1,action:{type:'CLAIM_REWARD_PLAN',claims:[{id:'castle:CASTLE_30',count:1}]}}),err('REWARD_PLAN_CHANGED'));
 assert.deepEqual([...docs],after);
 console.log('PASS 111 authenticated reward batch: read-only quote, twenty concurrent journal submissions, single revision, exact credit, independent account and stale/locked rejection');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
