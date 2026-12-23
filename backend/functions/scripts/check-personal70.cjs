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
const {personalDeadlineKey,personalDeadline}=require('../lib/personalDeadlines');
const {dispatches,mailView,checkMailbox,markDispatch}=require('../lib/royalDispatches');
const {settlePersonal,settle}=require('../lib/engine');
const worker=api.internalPersonalMaintenance.runPersonalDeadlineBatch,task=(uid,realm='demo-realm-1')=>'demoRealms/'+realm+'/personalDeadlines/'+personalDeadlineKey(uid);
const mail=uid=>call(uid,'getRoyalDispatches'),stamp=uid=>player(uid)+'/private/royalDispatches';
const jobAction=(u,s,action)=>game(u,s,action);
(async()=>{
 // Fixture balances are set within the isolated transactional test only.
 clock=Date.parse('2026-12-20T02:00:00Z');
 for(const uid of ['a','b','c','d','e']){
  await sync(uid);
  const s=clone(docs.get(player(uid)));for(const k of Object.keys(s.buildings))s.buildings[k]=12;s.buildings.FARM_1=1;
  s.resources={wheat:1e7,iron:1e7,gold:1e7};s.troops['INFANTRY:1']={available:100,wounded:50};
  docs.set(player(uid),s);
 }
 let a=await sync('a');const before=clone([...docs]);
 await call('a','previewGameAction',{action:{type:'UPGRADE_BUILDING',building:'FARM_1'},expectedRevision:a.state.revision});assert.deepEqual([...docs],before);
 a=await game('a',a,{type:'UPGRADE_BUILDING',building:'FARM_1'});a=await game('a',a,{type:'TRAIN',troop:'INFANTRY',tier:1,amount:30});a=await game('a',a,{type:'RESEARCH',branch:'ECONOMY'});a=await game('a',a,{type:'HEAL',troop:'INFANTRY',tier:1,amount:20});
 assert.equal(a.state.jobs.length,4);assert.equal(docs.get(task('a')).dueAtMs,Math.min(...a.state.jobs.map(j=>j.endsAtMs)));
 const {exerciseRecovery,snapshot:recoverySnapshot}=require('./recovery-test-helpers101.cjs');
 await exerciseRecovery(call,docs,'a','PERSONAL',[task('a')],'WORK');
 const saved=clone(docs.get(task('a')));docs.set(task('a'),{...saved,attempts:2,runAtMs:saved.dueAtMs+60000});
 const delayed=recoverySnapshot(docs);assert.equal((await call('a','getRecoveryStatus')).rows[0].status,'DEFERRED');
 assert.equal((await call('a','recoverDeadlines')).documentsChanged,0);assert.deepEqual(recoverySnapshot(docs),delayed);docs.set(task('a'),saved);
 await assert.rejects(call(null,'getRecoveryStatus'),err('AUTH_REQUIRED'));await assert.rejects(call('a','recoverDeadlines',{uid:'b'}),err('INVALID_FIELDS'));
 const missingTask=clone(docs.get(task('a')));docs.delete(task('a'));
 const back=await api.internalRecovery.backfillRecovery(null,2);assert.equal(back.documentsChanged,1);assert.equal(back.nextAfter,'b');assert.deepEqual(docs.get(task('a')),missingTask);
 assert.equal(typeof api.backfillRecovery,'undefined');await assert.rejects(api.internalRecovery.backfillRecovery(null,11),/RECOVERY_INVALID_BATCH/);
 console.log('PASS 101 personal work restoration: missing and forged dates, retained deferred retry, private bounded backfill and concurrent exact repair');
 const due=docs.get(task('a')).dueAtMs;
 assert.equal((await worker(w.REALM)).settled,0);
 clock=due;const expected=settlePersonal(a.state,clock);const first=await Promise.all(Array.from({length:12},()=>worker(w.REALM)));
 assert.equal(first.reduce((n,x)=>n+x.settled,0),1);assert.deepEqual(docs.get(player('a')),expected);
 clock=Math.max(...a.state.jobs.map(j=>j.endsAtMs))+1000;const second=await Promise.all(Array.from({length:10},()=>worker(w.REALM)));
 assert.equal(second.reduce((n,x)=>n+x.completedJobs,0),expected.jobs.length);
 const result=docs.get(player('a'));assert.equal(result.jobs.length,0);assert.equal(result.buildings.FARM_1,2);assert.equal(result.research.ECONOMY,1);assert.equal(result.troops['INFANTRY:1'].available,150);
 assert(!docs.has(task('a')));assert.equal(result.completionLog.length,4);
 console.log('PASS 70 personal deadlines: 4 independent queues, exact cutoff, 22 overlapping workers, precise engine results without login or duplicate troops');
 // A queued operation is rescheduled by help/speedup/cancel, including an old missing queue.
 let b=await sync('b');b=await game('b',b,{type:'RESEARCH',branch:'ECONOMY'});let j=b.state.jobs[0],oldTask=clone(docs.get(task('b')));
 docs.delete(task('b'));const pBefore=clone(docs.get(player('b')));
 const backfill=api.internalPersonalMaintenance.backfillPersonalDeadlines,firstPage=await backfill(null,2);
 assert.equal(firstPage.nextAfter,'b');assert.equal(firstPage.repaired,1);assert(docs.has(task('b')));assert.deepEqual(docs.get(player('b')),pBefore);
 const next=await backfill(firstPage.nextAfter,2);assert.equal(next.nextAfter,'d');assert.equal((await backfill(next.nextAfter,2)).nextAfter,null);
 docs.delete(task('b'));await sync('b');assert(docs.has(task('b')));
 const alliance=(u,type,revision)=>call(u,'allianceAction',{operationId:randomUUID(),command:{type,tag:'CLK',revision,target:null,mode:type==='CREATE'?'OPEN':null}});
 await alliance('b','CREATE',0);await alliance('c','JOIN',1);
 const owner=(await call('b','getAlliance',{tag:null})).selfId;
 await call('b','requestAllianceHelp',{jobId:j.id});await call('c','giveAllianceHelp',{ownerId:owner,jobId:j.id});
 assert(docs.get(task('b')).dueAtMs<oldTask.dueAtMs);
 b=await sync('b');b=await game('b',b,{type:'CANCEL_JOB',jobId:j.id});assert(!docs.has(task('b')));
 docs.set(task('b'),oldTask);clock=oldTask.dueAtMs;
 assert.equal((await worker(w.REALM)).skipped,1);assert.equal(docs.get(player('b')).research.ECONOMY,0);assert(!docs.has(task('b')));
 b=await sync('b');const owned=clone(b.state); // obtain a legitimate catalog item in this isolated fixture
 const catalog=require('../lib/catalog').ITEMS,item=Object.keys(catalog).find(k=>k.startsWith('SPEED_')&&typeof catalog[k]==='number'&&catalog[k]>=60000);
 assert(item);owned.inventory={...b.state.inventory,[item]:1};docs.set(player('b'),owned);
 b=await game('b',await sync('b'),{type:'RESEARCH',branch:'ECONOMY'});j=b.state.jobs[0];
 b=await game('b',b,{type:'SPEEDUP',item,jobId:j.id});assert.equal(b.state.research.ECONOMY,1);assert(!docs.has(task('b')));
 console.log('PASS 70 queue lifecycle: read-only preview, bounded legacy backfill and sync repair, help reduces deadline, cancel and stale task cannot grant, speedup completes once');
 // Retry and isolation: corrupt a valid player's state, insert malformed task, leave healthy work due.
 let d=await game('d',await sync('d'),{type:'RESEARCH',branch:'ECONOMY'}),e=await game('e',await sync('e'),{type:'RESEARCH',branch:'ECONOMY'});
 const pristine=clone(docs.get(player('d'))),corrupt=clone(pristine);corrupt.resources.gold=-1;docs.set(player('d'),corrupt);
 const bad=root+'/personalDeadlines/bad';docs.set(bad,{runAtMs:clock,dueAtMs:clock});
 clock=Math.max(d.state.jobs[0].endsAtMs,e.state.jobs[0].endsAtMs);
 const r=await worker(w.REALM);assert.equal(r.quarantined,1);assert.equal(r.deferred,1);assert.equal(r.settled,1);assert.equal(docs.get(player('e')).research.ECONOMY,1);
 assert.equal(docs.get(task('d')).attempts,1);assert.equal((await worker(w.REALM)).examined,0);docs.set(player('d'),pristine);
 clock+=30000;assert.equal((await worker(w.REALM)).settled,1);
 assert.equal((await worker('demo-realm-2')).settled,0);
 console.log('PASS 70 deadline resilience: quarantine malformed task, exponential retry on corrupt player, independent healthy work, realm isolation');
 // Mail view is derived only from retained real receipts; read/archive changes never mutate city balances.
 const prior=clone([...docs]);let box=await mail('a');assert.equal(box.unread,4);assert.equal(box.retained,4);assert.deepEqual([...docs],prior);
 const id=box.messages[0].id,cmd={id,status:'READ',revision:box.revision},stateBefore=clone(docs.get(player('a')));
 const race=await Promise.all(Array.from({length:8},()=>call('a','royalDispatchAction',cmd)));assert.equal(race.filter(x=>!x.replayed).length,1);
 box=await mail('a');assert.equal(box.unread,3);assert.equal(box.revision,1);
 await assert.rejects(call('a','royalDispatchAction',{id,status:'ARCHIVED',revision:0}),err('MAIL_REVISION_CONFLICT','aborted'));
 box=await call('a','royalDispatchAction',{id,status:'ARCHIVED',revision:1});assert.equal(box.archived,1);assert.equal(box.unread,3);
 box=await call('a','royalDispatchAction',{id,status:'UNREAD',revision:2});assert.equal(box.archived,0);assert.equal(box.unread,4);
 await assert.rejects(call('b','royalDispatchAction',{id,status:'READ',revision:0}),err('MAIL_NOT_AVAILABLE'));
 await assert.rejects(call('a','royalDispatchAction',{id,status:'READ',revision:3,amount:100}),err('INVALID_FIELDS'));
 await assert.rejects(call(null,'getRoyalDispatches'),err('AUTH_REQUIRED'));
 assert.deepEqual(docs.get(player('a')),stateBefore);assert.equal(docs.get(stamp('a')).revision,3);
 console.log('PASS 70 correspondence: private committed receipts, replay, read/archive/restore, stale revision, cross-account denial, no city revision or rewards');
 {
 const beforeDigest=clone([...docs]),full=await mail('a'),digest=await call('a','getRoyalDispatches',{summary:true});
 const {messages,...expectedDigest}=full;assert.deepEqual(digest,expectedDigest);assert(!('messages' in digest));assert.equal(digest.realm,'demo-realm-1');assert.deepEqual([...docs],beforeDigest);
 await assert.rejects(call('a','getRoyalDispatches',{summary:false}),err('INVALID_FIELDS'));
 await assert.rejects(call('a','getRoyalDispatches',{summary:true,uid:'b'}),err('INVALID_FIELDS'));
 await assert.rejects(call(null,'getRoyalDispatches',{summary:true}),err('AUTH_REQUIRED'));
 const [first,second,third,fourth]=messages.map(x=>x.id);
 const archived=await call('a','royalDispatchAction',{id:fourth,status:'ARCHIVED',revision:full.revision});
 const selected={ids:[first,second],status:'READ',revision:archived.revision};
 const beforeMalformed=clone([...docs]);
 for(const cmd of [{...selected,ids:[]},{...selected,ids:[first,first]},{...selected,ids:Array(121).fill(first)},{...selected,status:'ARCHIVED'},{...selected,ids:[first,third],revision:full.revision},{...selected,ids:[first,fourth]},{...selected,ids:[first,'f'.repeat(64)]}]){
  await assert.rejects(call('a','royalDispatchAction',cmd));
  assert.deepEqual([...docs],beforeMalformed);
 }
 await assert.rejects(call('b','royalDispatchAction',selected),err('MAIL_NOT_AVAILABLE'));
 const mass=await Promise.all(Array.from({length:20},()=>call('a','royalDispatchAction',selected)));
 assert.equal(mass.filter(x=>!x.replayed).length,1);
 const final=await mail('a');assert.equal(final.unread,1);assert.equal(final.archived,1);assert.equal(final.revision,archived.revision+1);
 assert.equal(final.messages.find(x=>x.id===third).status,'UNREAD');
 assert.equal(final.messages.find(x=>x.id===fourth).status,'ARCHIVED');
 assert.deepEqual(docs.get(player('a')),stateBefore);
 assert.deepEqual(await call('a','getRoyalDispatches',{summary:true}),Object.fromEntries(Object.entries(final).filter(([k])=>k!=='messages')));
 console.log('PASS 110 compact private mail digest and exact batch read: zero writes on summary, malformed/stale/foreign/archived IDs rejected, 20 retries, unselected letters and player unchanged');
 }

 // VIP expires on the boundary without generating a timer for passive resource production.
 const c=clone(docs.get(player('c')));c.vip.activeUntilMs=clock+1000;docs.set(player('c'),c);await sync('c');assert.equal(docs.get(task('c')).dueAtMs,c.vip.activeUntilMs);
 clock=c.vip.activeUntilMs;assert.equal((await worker(w.REALM)).settled,1);assert(!docs.has(task('c')));
 assert(docs.get(player('c')).production.atMs>=clock);
 const p=clone(docs.get(player('a')));p.completionLog=Array.from({length:130},(_,i)=>({id:'old'+i,kind:'BUILD',target:'FARM_1',atMs:i}));
 const rows=dispatches('fixture',p,clock);assert.equal(rows.length,120);assert.equal(new Set(rows.map(x=>x.id)).size,120);
 let marks=checkMailbox(undefined);for(const x of rows)marks=markDispatch(marks,rows,x.id,'READ',marks.revision).mailbox;
 const newer=dispatches('fixture',{...p,completionLog:[...p.completionLog,{id:'new',kind:'RESEARCH',target:'ECONOMY',atMs:clock}]},clock);
 marks=markDispatch(marks,newer,newer[0].id,'READ',marks.revision).mailbox;assert.equal(Object.keys(marks.marks).length,120);
 console.log('PASS 70 bounded mail and VIP: retention pruning, no unbounded markers, one modifier expiry, no passive production wakeups');
 // Internal entry cannot be called remotely or from production configuration.
 const guardValue=process.env.FUNCTIONS_EMULATOR;process.env.FUNCTIONS_EMULATOR='false';
 await assert.rejects(worker(w.REALM),err('DEMO_ONLY'));await assert.rejects(mail('a'),err('DEMO_ONLY'));process.env.FUNCTIONS_EMULATOR=guardValue;
 assert.equal(typeof api.runPersonalDeadlineBatch,'undefined');
 console.log('PASS 70 production guard and private worker entry');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
