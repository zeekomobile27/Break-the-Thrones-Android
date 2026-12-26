// Serialized transaction double: exercises actual admin and player handlers, not a live Firestore engine.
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
const A=require('../lib/stageAccess');
const project='btt-stage-strategy',u='StagePlayerA',v='StagePlayerB',scope='demoRealms/demo-operations/stageRequestLimits/';
const stageEnv={BTT_STAGE_ENABLED:'true',BTT_STAGE_PROJECT:project,GCLOUD_PROJECT:project,BTT_STAGE_UIDS:JSON.stringify([u,v]),FIREBASE_CONFIG:JSON.stringify({projectId:project})};
const auth=(uid=u,patch={})=>({uid,token:{aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,email_verified:true,bttStage:true,firebase:{sign_in_provider:'password'},...patch}});
const invoke=(name,identity=auth(),data={})=>Promise.resolve().then(()=>api[name]({auth:identity,data}));
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
function env(values){for(const k of ['BTT_STAGE_ENABLED','BTT_STAGE_PROJECT','GCLOUD_PROJECT','GOOGLE_CLOUD_PROJECT','BTT_STAGE_UIDS','FIREBASE_CONFIG','FUNCTIONS_EMULATOR','FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','DATASTORE_EMULATOR_HOST'])delete process.env[k];Object.assign(process.env,values);}
(async()=>{
 env({}); await assert.rejects(invoke('getCatalog'),err('DEMO_ONLY','failed-precondition'));
 for(const name of ['getRecoveryStatus','recoverDeadlines','getPendingOperation','closePendingOperation'])await assert.rejects(invoke(name),err('DEMO_ONLY','failed-precondition'));
 env({FUNCTIONS_EMULATOR:'true',GCLOUD_PROJECT:'demo-break-the-thrones',FIRESTORE_EMULATOR_HOST:'isolated',FIREBASE_AUTH_EMULATOR_HOST:'isolated'});
 assert.equal((await invoke('getSessionContract',{uid:'practice-council-A'})).environment,'DEMO');
 for(const patch of [{GCLOUD_PROJECT:'btt-production'},{GOOGLE_CLOUD_PROJECT:'production'},{FIREBASE_CONFIG:'{"projectId":"other"}'},{FIREBASE_CONFIG:'bad'},{BTT_STAGE_PROJECT:'demo-break-the-thrones'},{FUNCTIONS_EMULATOR:'true'},{FIRESTORE_EMULATOR_HOST:'x'},{FIREBASE_AUTH_EMULATOR_HOST:'x'},{DATASTORE_EMULATOR_HOST:'x'},{BTT_STAGE_UIDS:'[]'},{BTT_STAGE_UIDS:'["x","x"]'},{BTT_STAGE_UIDS:'["internal-worker"]'},{BTT_STAGE_UIDS:'["a/b"]'}]){
  env({...stageEnv,...patch});assert.equal(A.access(process.env).mode,'CLOSED');await assert.rejects(invoke('getSessionContract'),err('DEMO_ONLY'));
 }
 env(stageEnv);
 await assert.rejects(invoke('getSessionContract',null),err('AUTH_REQUIRED','unauthenticated'));
 for(const identity of [{uid:u},auth('Unapproved'),auth(u,{bttStage:false}),auth(u,{email_verified:false}),auth(u,{aud:'other'}),auth(u,{iss:'other'}),auth(u,{sub:v}),auth(u,{firebase:{sign_in_provider:'anonymous'}}),auth(u,{firebase:{sign_in_provider:'custom'}})]){
  await assert.rejects(invoke('syncState',identity),err('STAGE_FORBIDDEN','permission-denied'));
 }
 assert.equal(docs.size,0);
 const session=await invoke('getSessionContract');assert.deepEqual(session,{environment:'STAGE',project,uid:u,protocolVersion:1,operationJournalVersion:1,ruleset:'gdd-0.2-strategy-demo',serverTimeMs:clock});
 assert.equal((await invoke('getSessionContract',auth(v,{firebase:{sign_in_provider:'google.com'}}))).uid,v);
 console.log('PASS 74 stage closed-by-default, explicit isolated project, verified allowlist/claim/token identity, no emulator credential mixing, protocol handshake');
 let p=await invoke('syncState'),b=await invoke('syncState',auth(v));
 if(!p.state.home)p=await invoke('joinWorld');
 if(!b.state.home)b=await invoke('joinWorld',auth(v));
 const prev=structuredClone(docs.get('demoPlayers/'+v));
 const action={type:'UPGRADE_BUILDING',building:'CASTLE'};
 const q=await invoke('previewGameAction',auth(),{expectedRevision:p.state.revision,action});
 const request={operationId:randomUUID(),expectedRevision:q.revision,action};
 const result=await invoke('gameAction',auth(),request);
 assert.equal(result.replayed,false);
 const replay=await invoke('gameAction',auth(),request);
 assert(replay.replayed);assert.deepEqual(replay.state.jobs,result.state.jobs);assert.deepEqual(docs.get('demoPlayers/'+v),prev);
 await assert.rejects(invoke('gameAction',auth(),{...request,operationId:randomUUID()}),err('REVISION_CONFLICT','aborted'));
 await assert.rejects(invoke('syncState',auth(),{uid:v}),err('INVALID_FIELDS'));
 await assert.rejects(invoke('gameAction',auth(),{x:'x'.repeat(33000)}),err('STAGE_REQUEST_TOO_LARGE'));
 const recoveryTask='demoRealms/'+result.state.kingdom.id+'/personalDeadlines/'+require('../lib/personalDeadlines').personalDeadlineKey(u);
 const savedRecovery=clone(docs.get(recoveryTask));assert(savedRecovery);docs.delete(recoveryTask);
 const held=clone(docs.get('demoPlayers/'+u));
 assert.equal((await invoke('getRecoveryStatus')).repairable,1);
 assert.equal((await invoke('recoverDeadlines',auth(v))).documentsChanged,0);
 await assert.rejects(invoke('recoverDeadlines',auth('Unapproved')),err('STAGE_FORBIDDEN','permission-denied'));
 assert.equal((await invoke('recoverDeadlines')).repaired,1);assert.deepEqual(docs.get(recoveryTask),savedRecovery);
 assert.deepEqual(docs.get('demoPlayers/'+u),held);
 console.log('PASS 101 isolated stage recovery: approved account only, no cross-account repair, no player mutation and production guard');
 console.log('PASS 74 real handlers with staged identities: separate players, server quote/transaction, receipt replay, stale revision and injected identity rejected');
 const journal={requestId:randomUUID()},lookup={method:'joinWorld',request:journal};
 assert.equal((await invoke('joinWorld',auth(),journal)).journalReceipt.status,'ACCEPTED');
 assert.equal((await invoke('getPendingOperation',auth(),lookup)).status,'ACCEPTED');
 assert.equal((await invoke('getPendingOperation',auth(v),lookup)).status,'NOT_FOUND');
 await assert.rejects(invoke('closePendingOperation',auth('Unapproved'),lookup),err('STAGE_FORBIDDEN','permission-denied'));
 assert.equal((await invoke('closePendingOperation',auth(),lookup)).status,'ACCEPTED');
 const closed={requestId:randomUUID()},fence={method:'joinWorld',request:closed};
 assert.equal((await invoke('closePendingOperation',auth(v),fence)).status,'CLOSED');
 await assert.rejects(invoke('joinWorld',auth(v),closed),err('JOURNAL_CLOSED'));
 console.log('PASS 102 isolated stage journal: authenticated receipt, cross-account isolation, denied unapproved close, and fenced late execution');

 // Stage clients cannot bypass real return by invoking old launch commands.
 const staged=await invoke('syncState'),stateBefore=clone(docs.get('demoPlayers/'+u));
 for(const type of ['START_WILD','START_WILD_AUTO']){
  const legacy={type,x:531,y:531,slot:1,spawnRevision:0};
  await assert.rejects(invoke('previewGameAction',auth(),{expectedRevision:staged.state.revision,action:legacy}),err('WILD_ROUND_TRIP_REQUIRED'));
  await assert.rejects(invoke('gameAction',auth(),{operationId:randomUUID(),expectedRevision:staged.state.revision,action:legacy}),err('WILD_ROUND_TRIP_REQUIRED'));
 }
 assert.deepEqual(docs.get('demoPlayers/'+u),stateBefore);
 const catalogue=await invoke('getCatalog');
 assert.equal(catalogue.wildlife.automaticAction,'START_WILD_ROUND_TRIP');
 console.log('PASS 86 isolated stage handlers reject legacy launch shortcut before writes, catalogue advertises the real round trip');
 await assert.rejects(api.internalScheduledMaintenance.runMaintenanceTick(),err('DEMO_ONLY'));
 await assert.rejects(api.internalCompensationAdmin.createCompensationDraft('operator','campaign',{}),err('DEMO_ONLY'));
 const tick=await api.internalStageOperations.runMaintenanceTick(1,1);assert.equal(tick.results.length,1);assert.equal(tick.results[0].status,'OK');
 console.log('PASS 74 internal maintenance allowed only in its isolated environment; no new public administration callable');
 clock+=60000;
 const burst=await Promise.allSettled(Array.from({length:A.STAGE_READ_LIMIT+5},()=>invoke('getSessionContract')));
 assert.equal(burst.filter(r=>r.status==='fulfilled').length,A.STAGE_READ_LIMIT);assert(burst.filter(r=>r.status==='rejected').every(r=>err('STAGE_RATE_LIMIT','resource-exhausted')(r.reason)));
 const writes=await Promise.allSettled(Array.from({length:A.STAGE_WRITE_LIMIT+3},()=>invoke('syncState')));
 assert.equal(writes.filter(r=>r.status==='fulfilled').length,A.STAGE_WRITE_LIMIT);assert(writes.filter(r=>r.status==='rejected').every(r=>err('STAGE_RATE_LIMIT','resource-exhausted')(r.reason)));
 assert.deepEqual(docs.get(scope+u),{version:1,window:Math.floor(clock/60000),reads:A.STAGE_READ_LIMIT,writes:A.STAGE_WRITE_LIMIT});
 assert.equal((await invoke('getSessionContract',auth(v))).uid,v);
 clock+=60000;assert.equal((await invoke('getSessionContract')).uid,u);
 docs.set(scope+u,{version:1,window:Math.floor(clock/60000)+1,reads:0,writes:0});
 await assert.rejects(invoke('getCatalog'),err('STAGE_BUDGET_INTEGRITY','unavailable'));
 console.log('PASS 74 durable concurrent per-account read/write limits, isolated second account, window reset and corrupted budget fail closed');
 env({FUNCTIONS_EMULATOR:'true',GCLOUD_PROJECT:'demo-break-the-thrones',FIRESTORE_EMULATOR_HOST:'isolated',FIREBASE_AUTH_EMULATOR_HOST:'isolated'});
 await assert.rejects(api.internalStageOperations.runMaintenanceTick(),err('STAGE_ONLY'));
 console.log('PASS 74 previous local demo remains isolated and stage worker does not run on demo');
 const app=path.resolve(__dirname,'../../../app'),src=path.join(app,'src');
 const readFile=(root,name)=>fs.readFileSync(path.join(src,root,'java/com/zeekoltd/breakthethrones',name+'.kt'),'utf8');
 const gradle=fs.readFileSync(path.join(app,'build.gradle.kts'),'utf8'),manifest=fs.readFileSync(path.join(src,'debug/AndroidManifest.xml'),'utf8');
 const transport=readFile('debug','StageCallableTransport'),client=readFile('debug','BackendDemoClient'),factory=readFile('debug','PreviewCityGatewayFactory'),route=readFile('main','PreviewCityRoute'),city=readFile('main','OfflineStrategyActivity'),chamber=readFile('debug','SharedAllianceActivity'),entry=readFile('debug','StageEntryActivity'),splash=readFile('main','SplashActivity');
 assert(gradle.includes('applicationIdSuffix = ".stagepreview"')&&gradle.includes('!bttStagePreview || !bttOfflinePreview')&&gradle.includes('BTT_STAGE_PREVIEW", "false"')&&gradle.includes('bttOfflinePreview || bttStagePreview) throw GradleException'));
 assert(manifest.includes('android:name=".StageEntryActivity" android:exported="false"'));assert(!fs.existsSync(path.join(src,'release/java/com/zeekoltd/breakthethrones/StageCallableTransport.kt')));
 assert(transport.includes('FirebaseAuth.getInstance(app)')&&transport.includes('HttpsURLConnection')&&transport.includes('instanceFollowRedirects = false')&&transport.includes('c.optString("uid") != uid')&&transport.includes('verifyIdentity()')&&!transport.includes('127.0.0.1'));
 assert(client.includes('saved.getInt("version") == 2')&&client.includes('saved.getString("project") == transport.project')&&client.includes('else record.put("project", stage.project)')&&client.indexOf('stage?.let { return it.call(name, data) }')<client.indexOf('val url = "http://127.0.0.1:5001'));
 assert(factory.includes('DemoSessionJournal(context, transport.journalSlot())')&&factory.includes('check(BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW)'));
 assert(route.includes('slot == "S" && !external')&&route.includes('require(!BuildConfig.BTT_STAGE_PREVIEW)')&&city.includes('Server staging city')&&chamber.includes('if (BuildConfig.BTT_STAGE_PREVIEW) return'));
 assert(entry.includes('StageCallableTransport(auth).open()')&&entry.includes('signInWithEmailAndPassword')&&!entry.includes('createUserWithEmailAndPassword')&&splash.indexOf('if (BuildConfig.BTT_STAGE_PREVIEW)')<splash.indexOf('if (BuildConfig.BTT_OFFLINE_PREVIEW)'));
 console.log('PASS 74 Android source contract: separate package, release gate, pinned HTTPS identity, stage journal and no offline routing (static, not compiler)');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
