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
const project='break-the-thrones',u='LivePlayerA',v='LivePlayerB';
const liveEnv={BTT_LIVE_ENABLED:'true',BTT_LIVE_PROJECT:project,GCLOUD_PROJECT:project,FIREBASE_CONFIG:JSON.stringify({projectId:project})};
const auth=(uid=u,patch={})=>({uid,token:{aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,email_verified:true,firebase:{sign_in_provider:'google.com'},name:'Ruler '+uid,auth_time:Math.floor(clock/1000),...patch}});
const invoke=(name,identity=auth(),data={})=>Promise.resolve().then(()=>api[name]({auth:identity,data}));
const err=reason=>e=>e.message===reason;
function env(values){for(const k of Object.keys(process.env))if(k.startsWith('BTT_STAGE_')||k.startsWith('BTT_LIVE_')||k.endsWith('EMULATOR_HOST')||['FIREBASE_CONFIG','GCLOUD_PROJECT','GOOGLE_CLOUD_PROJECT','FUNCTIONS_EMULATOR'].includes(k))delete process.env[k];Object.assign(process.env,values);}
(async()=>{
 env({});await assert.rejects(invoke('getSessionContract'),err('DEMO_ONLY'));
 for(const patch of [{GCLOUD_PROJECT:'other'},{GOOGLE_CLOUD_PROJECT:'other'},{FIREBASE_CONFIG:'bad'},{FUNCTIONS_EMULATOR:'true'},{FIRESTORE_EMULATOR_HOST:'local'},{BTT_STAGE_ENABLED:'true'}]){
  env({...liveEnv,...patch});assert.equal(A.access(process.env).mode,'CLOSED');await assert.rejects(invoke('syncState'),err('DEMO_ONLY'));
 }
 env(liveEnv);
 for(const identity of [auth('bad/uid'),auth('practice-abuse'),auth(u,{firebase:{sign_in_provider:'anonymous'}}),auth(u,{email_verified:false}),auth(u,{aud:'other'}),auth(u,{iss:'other'}),auth(u,{sub:v}),auth(u,{firebase:{sign_in_provider:'password'}})])await assert.rejects(invoke('getSessionContract',identity),err('LIVE_FORBIDDEN'));
 assert.equal(docs.size,0);
 const contract=await invoke('getSessionContract');assert.equal(contract.environment,'LIVE');assert.equal(contract.region,'europe-west1');
 // No UID allowlist: independently authenticated accounts beyond the old twenty-account ceiling.
 for(let i=0;i<25;i++){const identity=auth('GooglePlayer'+i);assert.equal((await invoke('getSessionContract',identity)).uid,identity.uid);const state=await invoke('syncState',identity);assert.equal(state.state.resources.gold,5000);assert(docs.has('livePlayers/'+identity.uid));}
 assert.equal((await invoke('getSessionContract',auth('PreviouslyUnapproved',{bttLive:false}))).environment,'LIVE');
 await assert.rejects(invoke('syncState',auth(),{resources:{gold:99999999}}),err('INVALID_FIELDS'));
 docs.set('users/BlockedLegacy',{ownerUid:'BlockedLegacy',deletionPending:true});
 await assert.rejects(invoke('syncState',auth('BlockedLegacy')),err('LIVE_ACCOUNT_DISABLED'));
 assert(!docs.has('liveAccounts/BlockedLegacy')&&!docs.has('livePlayers/BlockedLegacy'));
 docs.set('users/'+u,{ownerUid:u,deletionPending:false});
 docs.set('users/'+u+'/saves/current',{gold:999999999});
 docs.set('demoPlayers/'+u,{gold:888888888});
 const concurrent=await Promise.all(Array.from({length:6},()=>invoke('syncState')));
 let a=concurrent[0],b=await invoke('syncState',auth(v));
 assert(concurrent.every(r=>JSON.stringify(r.state)===JSON.stringify(a.state)));
 assert.equal((await invoke('getLiveProfile')).revision,1);
 assert.equal((await invoke('getLiveProfile',auth(v))).revision,1);
 assert.equal(docs.get('liveAccounts/'+u).ownerUid,u);
 assert.equal(docs.get('liveAccounts/'+v).ownerUid,v);
 if(!a.state.home)a=await invoke('joinWorld');
 if(!b.state.home)b=await invoke('joinWorld',auth(v));
 assert.equal(a.state.kingdom.id,b.state.kingdom.id);
 assert.deepEqual(a.state.resources,{wheat:10000,iron:10000,gold:5000});
 assert.notDeepEqual(a.state.home,b.state.home);
 for(const action of [{type:'CLAIM_AD_REWARD',amount:999999},{type:'PURCHASE',productId:'btt_supply_gold',purchaseToken:'fake'},{type:'SET_RESOURCES',gold:99999999}]){
  await assert.rejects(invoke('gameAction',auth(),{operationId:randomUUID(),expectedRevision:a.state.revision,action}));
 }
 const priorB=clone(docs.get('livePlayers/'+v)),action={type:'UPGRADE_BUILDING',building:'CASTLE'};
 const q=await invoke('previewGameAction',auth(),{expectedRevision:a.state.revision,action});
 const request={operationId:randomUUID(),expectedRevision:q.revision,action};
 const first=await invoke('gameAction',auth(),request),again=await invoke('gameAction',auth(),request);
 assert.equal(first.replayed,false);assert.equal(again.replayed,true);
 assert.deepEqual(again.state.jobs,first.state.jobs);
 assert.deepEqual(docs.get('livePlayers/'+v),priorB);
 assert.deepEqual(docs.get('users/'+u+'/saves/current'),{gold:999999999});
 assert.deepEqual(docs.get('demoPlayers/'+u),{gold:888888888});
 assert([...docs.keys()].some(k=>k.startsWith('liveRealms/')));
 const job=first.state.jobs.find(j=>j.target==='CASTLE');assert(job);
 clock=job.endsAtMs-1;
 assert.equal((await invoke('syncState')).state.buildings.CASTLE,1);
 clock=Math.ceil(job.endsAtMs/60000)*60000;
 env({...liveEnv,BTT_LIVE_SCHEDULER_ENABLED:'true'});
 const workerEvent={jobName:'projects/'+project+'/locations/europe-west1/jobs/firebase-schedule-stageMaintenance-europe-west1',scheduleTime:new Date(clock).toISOString()};
 const worker=await api.internalStageOperations.runStageScheduled(workerEvent);
 assert.equal(worker.status,'FINISHED');assert.equal(worker.summary.failed,0);
 assert.equal(docs.get('livePlayers/'+u).buildings.CASTLE,2);
 env(liveEnv);
 const settled=await invoke('syncState');assert.equal(settled.state.buildings.CASTLE,2);
 assert.equal((await invoke('syncState')).state.completionLog.filter(j=>j.id===job.id).length,1);
 const scheduler=require('../lib/stageScheduler');
 assert.equal(scheduler.schedulerProject(liveEnv),null);
 assert.equal(scheduler.schedulerProject({...liveEnv,BTT_LIVE_SCHEDULER_ENABLED:'true'}),project);
 assert.equal(scheduler.SCHEDULER_REGION,'europe-west1');
 const event={jobName:'projects/'+project+'/locations/europe-west1/jobs/firebase-schedule-stageMaintenance-europe-west1',scheduleTime:new Date(Math.floor(clock/60000)*60000).toISOString()};
 assert.equal(scheduler.eventSlot(project,event,clock),Math.floor(clock/60000));
 assert.throws(()=>scheduler.eventSlot(project,{...event,jobName:event.jobName.replaceAll('europe-west1','us-central1')},clock));

 console.log('PASS 115 verified Google open admission, 25+ identities, concurrent automatic server registration, legacy deletion fence, isolated live state, no client snapshot, exact action receipt and scheduled completion without login');
 const p={displayName:'New Ruler',avatarKind:'builtin',avatarResource:'king',avatarBase64:''},op={operationId:randomUUID(),expectedRevision:1,profile:p};
 const saved=await invoke('updateLiveProfile',auth(),op);assert.equal(saved.revision,2);assert.deepEqual(saved.profile,p);
 assert.equal((await invoke('updateLiveProfile',auth(),op)).replayed,true);
 await assert.rejects(invoke('updateLiveProfile',auth(),{...op,profile:{...p,displayName:'Different'}}),err('LIVE_PROFILE_OPERATION_REUSED'));
 await assert.rejects(invoke('updateLiveProfile',auth(),{...op,operationId:randomUUID()}),err('LIVE_PROFILE_CONFLICT'));
 await assert.rejects(invoke('updateLiveProfile',auth(),{...op,profile:{...p,gold:1000}}),err('LIVE_PROFILE_INPUT'));
 assert.equal((await invoke('getLiveProfile',auth(v))).revision,1);
 await assert.rejects(invoke('requestLiveDeletion',auth(u,{auth_time:0}),{confirm:true}),err('LIVE_RECENT_AUTH_REQUIRED'));
 const pending=await invoke('requestLiveDeletion',auth(),{confirm:true});assert(pending.deletionPending);
 assert.equal((await invoke('requestLiveDeletion',auth(),{confirm:true})).replayed,true);
 assert(docs.has('liveDeletionRequests/'+u));assert(docs.has('livePlayers/'+u));
 await assert.rejects(invoke('syncState'),err('LIVE_ACCOUNT_DISABLED'));
 assert.equal((await invoke('getLiveProfile',auth(v))).revision,1);
 const budgetIdentity=auth('RateProbe');
 for(let i=0;i<90;i++)await invoke('getSessionContract',budgetIdentity);
 await assert.rejects(invoke('getSessionContract',budgetIdentity),err('STAGE_RATE_LIMIT'));
 clock+=60000;assert.equal((await invoke('getSessionContract',budgetIdentity)).uid,budgetIdentity.uid);
 console.log('PASS 115 private profile identity, exact revision/concurrent replay, forged profile denial, recent-auth deletion fence and durable owner review');
 const root=path.resolve(__dirname,'../../..'),readFile=f=>fs.readFileSync(path.join(root,f),'utf8');
 const gradle=readFile('app/build.gradle.kts'),manifest=readFile('app/src/live/AndroidManifest.xml'),transport=readFile('app/src/main/java/com/zeekoltd/breakthethrones/LiveCallableTransport.kt');
 const version=Number(require('node:child_process').execFileSync('python3',[path.join(root,'backend/scripts/read-preview-version.py')],{encoding:'utf8'}).trim());assert(version>=115);assert(gradle.includes('BTT_LIVE_SERVER'));assert(manifest.includes('android:usesCleartextTraffic="false"'));assert(manifest.includes('.LiveEntryActivity'));
 assert(transport.includes('https://europe-west1-break-the-thrones.cloudfunctions.net/')&&transport.includes('c.optString("region")'));
 assert(readFile('backend/firestore.live.rules').includes('allow read, write: if false;'));
 console.log('PASS 115 original release routing, pinned HTTPS and final direct-Firestore denial (source contract)');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
