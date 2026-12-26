// Serialized transaction double: exercises actual admin and player handlers, not a live Firestore engine.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let failQueryPath=null,advanceOnQuery=false;
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 if(advanceOnQuery){advanceOnQuery=false;clock+=50000;}if(p===failQueryPath)throw Error('TEST_QUERY_DOWN');assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const S=require('../lib/stageScheduler'),M=require('../lib/maintenance'),D=require('../lib/marchDeadlines');
const project='btt-stage-scheduler',users=['StageAlpha','StageBravo','StageCaptain','StageMember','StageDefender','StageSupport','StageBuilder'];
const [a,b,c,m,d,f,builder]=users;
const env={BTT_STAGE_ENABLED:'true',BTT_STAGE_PROJECT:project,BTT_STAGE_UIDS:JSON.stringify(users),GCLOUD_PROJECT:project,FIREBASE_CONFIG:JSON.stringify({projectId:project})};
for(const k of ['FUNCTIONS_EMULATOR','FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','DATASTORE_EMULATOR_HOST','GOOGLE_CLOUD_PROJECT','BTT_STAGE_SCHEDULER_ENABLED'])delete process.env[k];
Object.assign(process.env,env);
let scheduleOpts=null,initializedProject=null;
function load(){
 const loader=Module._load;
 Module._load=function(id,...args){
  if(id==='firebase-admin/app')return {initializeApp(opts){initializedProject=opts?.projectId??null;}};
  if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};
  if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};
  if(id==='firebase-functions/v2/scheduler')return {onSchedule(o,f){scheduleOpts=o;return Object.assign(f,{run:f,__endpoint:{scheduleTrigger:{schedule:o.schedule}}});}};
  return loader.call(this,id,...args);
 };
 const file=path.resolve(__dirname,'../lib/index.mock.cjs'),mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
 try{mod._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);return mod.exports;}finally{Module._load=loader;}
}
const disabled=load();assert.equal(disabled.stageMaintenance,undefined);assert.equal(scheduleOpts,null);
process.env.BTT_STAGE_SCHEDULER_ENABLED='true';
const api=load();assert.equal(initializedProject,project);assert.equal(typeof api.stageMaintenance,'function');assert.equal(scheduleOpts.retryCount,0);assert.equal(scheduleOpts.maxInstances,1);assert.equal(scheduleOpts.concurrency,1);assert.equal(scheduleOpts.schedule,'* * * * *');
const originalNow=Date.now;Date.now=()=>clock;
const A=(uid=a)=>({uid,token:{aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,email_verified:true,bttStage:true,firebase:{sign_in_provider:'password'}}});
const call=(uid,name,data={})=>Promise.resolve().then(()=>api[name]({auth:uid?A(uid):undefined,data}));
const sync=uid=>call(uid,'syncState');
const game=async(uid,action)=>call(uid,'gameAction',{operationId:randomUUID(),expectedRevision:(await sync(uid)).state.revision,action});
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
const root='demoRealms/demo-realm-1',player=uid=>'demoPlayers/'+uid,raw=uid=>docs.get(player(uid));
const cell=h=>root+'/chunks/'+w.chunkKey(Math.floor(h.x/32),Math.floor(h.y/32))+'/cells/'+w.tileKey(h.x,h.y);
const checkpoint='demoRealms/demo-operations/scheduler/stageMaintenance',lanes='demoRealms/demo-operations/maintenanceLanes/';
const active=root+'/cityMarchDeadlines/',retries=root+'/cityMarchDeadlineRetries/';
const event=(at=clock)=>({jobName:'projects/'+project+'/locations/europe-west1/jobs/firebase-schedule-stageMaintenance-europe-west1',scheduleTime:new Date(Math.floor(at/60000)*60000).toISOString()});
const run=()=>api.stageMaintenance.run(event());
const status=()=>call(a,'getStageStatus');
const emptySummary={waves:1,attempted:0,succeeded:0,failed:0,invalid:0,degraded:0,leased:0,saturated:0,remainingDue:0,examined:0,cutoff:false};
const align=at=>Math.ceil(at/60000)*60000;
(async()=>{
 assert.equal(S.schedulerProject({...env,BTT_STAGE_SCHEDULER_ENABLED:'true',FIRESTORE_EMULATOR_HOST:'x'}),null);
 assert.equal((await status()).status,'AWAITING_FIRST_TICK');
 await assert.rejects(call(null,'getStageStatus'),err('AUTH_REQUIRED','unauthenticated'));
 await assert.rejects(call(a,'getStageStatus',{token:'forged'}),err('INVALID_FIELDS'));
 await assert.rejects(api.stageMaintenance.run({...event(),jobName:'wrong'}),err('STAGE_SCHEDULER_EVENT'));
 await assert.rejects(api.stageMaintenance.run(event(clock-240000)),err('STAGE_SCHEDULER_EVENT'));
 assert(!docs.has(checkpoint));
 process.env.BTT_STAGE_SCHEDULER_ENABLED='false';
 assert.equal((await status()).status,'DISABLED');await assert.rejects(run(),err('STAGE_SCHEDULER_DISABLED'));
 process.env.BTT_STAGE_SCHEDULER_ENABLED='true';
 const token=randomUUID(),slot=Math.floor(clock/60000),first=S.claimScheduler(null,slot,token,clock);
 assert(first&&S.ownsScheduler(first,slot,1,token,clock));
 assert.equal(S.claimScheduler(first,slot+1,randomUUID(),clock+60000),null);
 assert.equal(S.claimScheduler(first,slot,randomUUID(),clock+S.SCHEDULER_LEASE_MS),null);
 const replacement=S.claimScheduler(first,slot+3,randomUUID(),clock+S.SCHEDULER_LEASE_MS);
 assert.equal(replacement.recoveries,1);assert.equal(replacement.epoch,2);
 assert.equal(S.finishScheduler(replacement,slot,1,token,clock+S.SCHEDULER_LEASE_MS,emptySummary),null);
 assert.throws(()=>S.readScheduler({...first,recoveries:2}),err('STAGE_SCHEDULER_INTEGRITY'));
 console.log('PASS 75 scheduler discovery disabled by default, real stage-only flag, event scope, exact minute admission, overlap fencing and expired-owner recovery');
 // Independent players are only seeded inside the test double. All game operations use actual callables.
 const xs=[500,504,508,512,516,520,524];
 for(const [i,uid] of users.entries()){
  await sync(uid);await call(uid,'joinWorld');const s=clone(raw(uid)),old=cell(s.home),v=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:xs[i],y:520};docs.set(cell(s.home),{...v,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;
  s.resources={wheat:1000000,iron:1000000,gold:1000000};
  s.troops['INFANTRY:1']={available:1600,wounded:uid===builder?50:0};
  s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};s.inventory.SPEED_5M=4;
  if(uid===builder)s.buildings.FARM_1=1;
  assertPlayerIntegrity(s);docs.set(player(uid),s);await sync(uid);
 }
 const alliance=(uid,type,tag,revision,mode=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,mode,target:null}});
 await alliance(c,'CREATE','AAA',0,'OPEN');await alliance(m,'JOIN','AAA',1);
 await alliance(d,'CREATE','BBB',0,'OPEN');await alliance(f,'JOIN','BBB',1);
 const tile=(uid,x)=>call(uid,'getWorldTile',{x,y:520});
 const t=await tile(c,516);assert(t.rallyOptions[0].eligible,JSON.stringify(t.rallyOptions));
 await game(c,{type:'OPEN_RALLY',x:516,y:520,slot:1,targetToken:t.cityTarget.token});
 let r=(await call(c,'getAllianceRally')).rally;
 await game(m,{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});
 clock+=require('../lib/rallies').RALLY_RULES.minAssemblyMs;
 await sync(c);r=(await call(c,'getAllianceRally')).rally;
 const launched=await game(c,{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});
 const q=await tile(a,504);assert(q.attackOptions[0].eligible,JSON.stringify(q.attackOptions));
 const direct=await game(a,{type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:q.cityTarget.token}),id=direct.state.cityMarch.id;
 for(const action of [{type:'UPGRADE_BUILDING',building:'FARM_1'},{type:'TRAIN',troop:'INFANTRY',tier:1,amount:30},{type:'RESEARCH',branch:'ECONOMY'},{type:'HEAL',troop:'INFANTRY',tier:1,amount:20}])await game(builder,action);
 const jobEnds=raw(builder).jobs.map(j=>j.endsAtMs);assert.equal(jobEnds.length,4);
 const marchRecord=root+'/cityMarches/'+id,original=clone(docs.get(marchRecord)),task=clone(docs.get(active+id));
 docs.delete(marchRecord); // valid task with a missing backing event; this must be deferred, not spin at queue head.
 docs.set(active+'broken-task',{id:'broken-task',dueAtMs:clock-1});
 clock=align(Math.max(direct.state.cityMarch.arriveAtMs,launched.state.rallyDuty.arriveAtMs,...jobEnds))+60000;
 // From here until assertions, no player calls settle jobs or battles.
 await Promise.all([run(),run(),run()]);
 const rec=docs.get(checkpoint);assert.equal(rec.epoch,1);assert.equal(rec.lease,null);assert.equal(rec.last.summary.attempted,19);assert.equal(rec.last.summary.waves,5);
 assert.equal(rec.last.summary.failed,1);assert.equal(rec.last.summary.degraded,1);
 assert(!docs.has(active+id));assert.equal(docs.get(retries+id).task.dueAtMs,task.dueAtMs);assert.equal(docs.get(retries+id).attempts,1);
 assert(docs.has(root+'/cityMarchDeadlineFailures/active-broken-task'));
 assert.equal(raw(builder).jobs.length,0);assert.equal(raw(builder).buildings.FARM_1,2);assert.equal(raw(builder).research.ECONOMY,1);
 assert.equal(raw(builder).troops['INFANTRY:1'].available,1650);assert.equal(raw(builder).troops['INFANTRY:1'].wounded,30);
 assert.equal(raw(c).rallyReports.length,1);assert.equal(raw(m).rallyReports.length,1);assert.equal((raw(a).cityReports??[]).length,0);
 const firstReport=clone(raw(c).rallyReports);
 assert.equal((await status()).status,'DEGRADED');
 console.log('PASS 75 scheduled engine without player login: 19 lanes in five waves, one claimant under three deliveries, four personal queues complete, rally resolved, missing city event deferred, malformed work quarantined');
 docs.set(marchRecord,original);
 clock=align(Math.max(clock+60000,docs.get(retries+id).runAtMs));
 await run();assert.equal(raw(a).cityReports.filter(x=>x.id===id).length,1);assert(!docs.has(retries+id));
 assert.deepEqual(raw(c).rallyReports,firstReport);
 const activeReturn=raw(a).cityMarch?.returnAtMs??clock;
 const rallyReturns=[raw(c).rallyDuty?.returnAtMs??clock,raw(m).rallyDuty?.returnAtMs??clock];
 clock=align(Math.max(clock+60000,activeReturn,...rallyReturns))+60000;
 await run();assert(!raw(a).cityMarch);assert(!raw(c).rallyDuty);assert(!raw(m).rallyDuty);assert(!docs.has(active+id));assert(!docs.has(retries+id));assert.deepEqual(raw(c).rallyReports,firstReport);
 console.log('PASS 75 scheduled retries and returns: immutable march deadline, recovered missing record, exact one report, all corps released without client sync');
 // Bad lane checkpoints remain visible even if not selected. New lanes still run.
 const bad=lanes+M.LANES[2].id,legit=clone(docs.get(bad));docs.set(bad,{garbage:true});
 clock+=60000;await run();const badHealth=await status();assert.equal(badHealth.status,'DEGRADED');assert.equal(badHealth.summary.invalid,1);assert(badHealth.summary.succeeded>0);
 assert(!JSON.stringify(badHealth).includes('token'));assert(!JSON.stringify(badHealth).includes('StageAlpha'));
 docs.set(bad,legit);clock+=60000;await run();
 const current=docs.get(checkpoint),nextSlot=Math.floor((clock+60000)/60000),abandoned=S.claimScheduler(current,nextSlot,randomUUID(),clock+60000);
 docs.set(checkpoint,abandoned);clock=abandoned.lease.untilMs+60000;assert.equal((await status()).status,'STALE');
 await run();assert.equal(docs.get(checkpoint).recoveries,1);assert.equal(docs.get(checkpoint).lease,null);
 clock+=S.SCHEDULER_STALE_MS+1;assert.equal((await status()).status,'STALE');
 const valid=clone(docs.get(checkpoint));docs.set(checkpoint,{garbage:true});assert.equal((await status()).status,'INTEGRITY_ERROR');await assert.rejects(run(),err('STAGE_SCHEDULER_INTEGRITY'));
 docs.set(checkpoint,valid);
 console.log('PASS 75 scheduler heartbeat aggregate: isolated corrupt lane, old lease recovery, heartbeat expiry, corrupt global checkpoint rejected, no identity or lease token exposed');
 // A delayed city task must not supersede a newer active action. The original authoritative record is never rewritten by retries.
 const sample=D.retryMarchDeadline(task,0,task.dueAtMs);assert.equal(sample.task.dueAtMs,task.dueAtMs);assert.equal(sample.runAtMs,task.dueAtMs+30000);
 assert.throws(()=>D.checkMarchRetry({...sample,runAtMs:task.dueAtMs},task.id,task.realm),err('MARCH_RETRY_INTEGRITY'));
 clock+=24*3600000;
 const newMarch=await game(a,{type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:(await tile(a,504)).cityTarget.token});
 const mid=newMarch.state.cityMarch.id,oldTask=clone(docs.get(active+mid));
 docs.set(retries+mid,D.retryMarchDeadline(oldTask,0,clock)); // represents an older concurrent failed worker
 clock+=1000;
 const boosted=await game(a,{type:'BOOST_CITY_MARCH',marchId:mid,phase:'OUTBOUND',item:'SPEED_5M'});
 assert(!docs.has(retries+mid));assert.equal(docs.get(active+mid).dueAtMs,boosted.state.cityMarch.arriveAtMs);
 assert(docs.get(active+mid).dueAtMs<=oldTask.dueAtMs);
 console.log('PASS 75 retry vs acceleration: authoritative action removes stale retry atomically, original travel deadline cannot be changed by retry');
 // A time-limited cycle must publish PARTIAL rather than claim all lanes were served.
 clock=align(clock+60000);advanceOnQuery=true;await run();
 const partial=docs.get(checkpoint).last.summary;assert(partial.cutoff&&partial.remainingDue>0);assert.equal(partial.waves,1);assert.equal((await status()).status,'PARTIAL');
 clock=align(clock+60000);await run();assert.equal(docs.get(checkpoint).last.summary.remainingDue,0);
 console.log('PASS 75 bounded soft runtime: interrupted wave coverage reported, remaining due lanes picked up in a later cycle');
 // Governance and standing support deadlines also work with all game clients closed.
 clock=Date.parse('2026-12-19T15:00:00Z');const window=(await call(c,'getPalace')).palace;
 assert.equal(window.phase,'OPEN');
 for(const uid of [c,m]){await call(uid,'palaceAction',{type:'JOIN',weekId:window.weekId});await game(uid,{type:'RESEARCH',branch:'ECONOMY'});}
 const stationTile=await tile(f,516);assert(stationTile.stationOptions[0].eligible,JSON.stringify(stationTile.stationOptions));
 const station=await game(f,{type:'STATION_REINFORCEMENT',x:516,y:520,slot:1,targetToken:stationTile.cityTarget.token});
 const supportId=station.state.supportDuty.id,expiry=station.state.supportDuty.stationUntilMs;
 clock=align(window.endAtMs)+60000;await run();
 const palace=root+'/governance/palace',archive=docs.get(palace+'/archives/'+window.weekId);
 assert(archive&&archive.winningTag==='AAA');assert.equal(archive.closedAtMs,window.endAtMs);
 assert.equal(docs.get(root+'/governance/royalCourt').startsAtMs,window.endAtMs);
 clock=align(expiry)+60000;await run();
 const returnedAt=raw(f).supportDuty?.returnAtMs;
 if(returnedAt){clock=align(Math.max(clock+60000,returnedAt))+60000;await run();}
 assert(!raw(f).supportDuty);assert(!raw(d).incomingSupports?.some(s=>s.id===supportId));
 assert.deepEqual(docs.get(palace+'/archives/'+window.weekId),archive);
 console.log('PASS 75 scheduled governance and allied support: palace final archive and reign without login, standing support expiry and return, archive immutable');

 const entry=fs.readFileSync(path.resolve(__dirname,'../../../app/src/debug/java/com/zeekoltd/breakthethrones/StageEntryActivity.kt'),'utf8');
 const ui=fs.readFileSync(path.resolve(__dirname,'../../../app/src/debug/java/com/zeekoltd/breakthethrones/StageOperationsPresentation.kt'),'utf8');
 assert(entry.includes('transport.call("getStageStatus"')&&entry.includes('worker.execute')&&ui.includes('"STALE"')&&!ui.includes('lease.token'));
 console.log('PASS 75 Android diagnostics source contract: read-only, background request, no operator commands or lease credentials (static only)');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
