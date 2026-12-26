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
const project='btt-stage-realms',users=Array.from({length:13},(_,i)=>'StageFounder'+i);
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
delete process.env.BTT_STAGE_DYNAMIC_KINGDOMS;delete process.env.BTT_STAGE_KINGDOM_CAPACITY;
const disabled=load();assert.equal(disabled.stageMaintenance,undefined);assert.equal(scheduleOpts,null);
process.env.BTT_STAGE_SCHEDULER_ENABLED='true';
process.env.BTT_STAGE_DYNAMIC_KINGDOMS='true';process.env.BTT_STAGE_KINGDOM_CAPACITY='2';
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

const R=require('../lib/realmRegistry'),O=require('../lib/occasions'),K=require('../lib/kingdoms');
const registry='demoRealms/demo-operations/configuration/kingdomRegistry',realm=n=>'demoRealms/demo-realm-'+n,reg=()=>docs.get(registry);
const assertRealm=(s,n)=>assert.equal(s.state.kingdom.id,'demo-realm-'+n);
const list=uid=>call(uid,'getKingdoms');
const events=uid=>call(uid,'getRoyalEvents');
const command=(uid,tag)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type:'CREATE',tag,revision:0,target:null,mode:'OPEN'}});
(async()=>{
 assert.equal(R.registryCapacity({...env,BTT_STAGE_DYNAMIC_KINGDOMS:'true',BTT_STAGE_KINGDOM_CAPACITY:'2'}),2);
 assert.equal(R.registryCapacity({...env,BTT_STAGE_DYNAMIC_KINGDOMS:'true',FUNCTIONS_EMULATOR:'true'}),null);
 assert.throws(()=>R.registryCapacity({...env,BTT_STAGE_DYNAMIC_KINGDOMS:'true',BTT_STAGE_KINGDOM_CAPACITY:'1'}),err('KINGDOM_REGISTRY_CONFIG'));
 assert(K.validKingdom('demo-realm-32'));assert(!K.validKingdom('demo-realm-33'));assert(!K.validKingdom('demo-realm-01'));
 assert.deepEqual(O.foundingCalendar(clock,clock)[0],{template:'BUILDERS_CONGRESS_V1',startAtMs:clock,endAtMs:clock+48*3600000});
 assert.equal(O.foundingCalendar(clock,clock+72*3600000)[1].template,'HARVEST_FAIR_V1');
 let full=null;for(let i=0;i<64;i++)full=R.admitRealm(full,2,clock).registry;
 assert.equal(full.entries.length,32);assert.throws(()=>R.admitRealm(full,2,clock),err('KINGDOM_REGISTRY_LIMIT'));
 console.log('PASS 76 registry: bounded IDs, immutable capacity, age calendar and hard admission ceiling');
 assert.deepEqual((await call(a,'getCatalog')).kingdoms.kingdoms,[]);
 const initial=clock;
 const first=await Promise.all(Array.from({length:12},()=>sync(a)));
 first.forEach(s=>assertRealm(s,1));assert.equal(reg().entries.length,1);assert.equal(reg().entries[0].admitted,1);assert.equal(docs.get(realm(1)).contributors,1);
 assertRealm(await sync(b),1);assert.equal(reg().entries[0].admitted,2);
 const before=await events(a);assert.equal(before.calendarOrigin,'FOUNDING');assert.equal(before.windows[0].startAtMs,initial);assert.equal(before.windows[0].template,'BUILDERS_CONGRESS_V1');
 await call(a,'joinWorld');await call(b,'joinWorld');await command(b,'ACE');
 const grow=clone(raw(a));grow.buildings.CASTLE=5;docs.set(player(a),grow);await sync(a);
 assert(docs.get(realm(1)).points>0);
 console.log('PASS 76 handlers: authenticated repeated admission is idempotent and first kingdom has real progress');
 clock+=72*3600000+60000;
 const [c1,c2]=await Promise.all([sync(c),sync(m)]);assertRealm(c1,2);assertRealm(c2,2);
 assert.equal(reg().entries[1].openedAtMs,clock);assert.equal(docs.get(realm(2)).points,0);
 const old=await events(a),fresh=await events(c);
 assert.equal(old.windows.find(x=>x.status==='OPEN').template,'HARVEST_FAIR_V1');
 assert.equal(fresh.windows.find(x=>x.status==='OPEN').template,'BUILDERS_CONGRESS_V1');
 assert.equal(fresh.aggregate[0].participants,0);assert.equal(fresh.finalHistory.length,0);
 assert.equal((await call(c,'getAlliance',{tag:'ACE'})).alliance,null);
 assert.equal((await call(c,'getRoyalCourt')).term,null);
 assert.equal((await call(c,'getPalace')).palace.phase,'LOCKED');
 await call(c,'joinWorld');await command(c,'ACE');
 assert.equal((await call(b,'getAlliance',{tag:'ACE'})).alliance.tag,'ACE');
 console.log('PASS 76 independent kingdom: zero inherited score, current event, standings, palace, alliances and archive');
 const enroll=fresh.windows.find(x=>x.status==='OPEN');
 await game(c,{type:'ENROLL_OCCASION',eventId:enroll.id});
 assert.equal((await events(c)).aggregate.find(x=>x.id===enroll.id).participants,1);
 assert.equal((await events(a)).aggregate[0].participants,0);
 await assert.rejects(game(a,{type:'ENROLL_OCCASION',eventId:enroll.id}),err('OCCASION_WINDOW_CHANGED'));
 console.log('PASS 76 occasions: real enrollment in new kingdom, old kingdom enrollment and counters unaffected');
 const opened=[];for(let i=4;i<users.length-1;i++){const s=await sync(users[i]);opened.push(s);}
 assertRealm(opened.at(-1),6);assert.equal(reg().entries.length,6);
 const newest=users.at(-1),first6=users.at(-2); // All six are full; seventh opens on next admission.
 assertRealm(await sync(newest),7);assert.equal(reg().entries[6].admitted,1);
 const l=await list(newest);assert.equal(l.kingdoms.length,7);assert.equal((await call(newest,'getCatalog')).kingdoms.kingdoms.length,7);assert.equal(l.kingdoms.at(-1).ageMs,0);assert.equal(l.kingdoms.at(-1).registered,1);
 await call(newest,'joinWorld');
 const h=raw(newest).home,sector=await call(newest,'getSector',{cx:Math.floor(h.x/32),cy:Math.floor(h.y/32),after:null});
 assert.equal(sector.realm,'demo-realm-7');
 const action={type:'TRANSFER_KINGDOM',destination:'demo-realm-8'},oldRevision=raw(a).revision;
 await assert.rejects(call(a,'previewGameAction',{action,expectedRevision:oldRevision}),err('KINGDOM_REGISTRY_NOT_OPEN'));
 const move={type:'TRANSFER_KINGDOM',destination:'demo-realm-7'},snapshot=clone([...docs].filter(([k])=>!k.includes('stageRequestLimits')));
 const preview=await call(a,'previewGameAction',{action:move,expectedRevision:oldRevision});
 assert.equal(preview.kingdomMove.to,'demo-realm-7');assert.equal(reg().entries[6].admitted,1);
 assert.deepEqual([...docs].filter(([k])=>!k.includes('stageRequestLimits')),snapshot);
 const req={action:move,expectedRevision:oldRevision,operationId:randomUUID()},prior=docs.get(realm(1)).points;
 const results=await Promise.all([call(a,'gameAction',req),call(a,'gameAction',req)]);
 assert.equal(results.filter(x=>!x.replayed).length,1);assertRealm(results[0],7);assert.equal(reg().entries[6].admitted,2);assert.equal(reg().entries[0].admitted,2);
 assert.equal(docs.get(realm(7)).points,0);assert.equal(docs.get(realm(1)).points,prior);assert.equal((await list(a)).freeStatus,'USED');
 console.log('PASS 76 new IDs and transfer: realm seven map, unknown destination blocked, read-only preview, atomic admission and portable score baseline');
 // Seed a test formation and economy (not client data); real API queues the work.
 const warrior=clone(raw(newest));
 for(const k of Object.keys(warrior.buildings))warrior.buildings[k]=15;
 warrior.buildings.FARM_1=1;warrior.resources={wheat:1000000,iron:1000000,gold:1000000};
 warrior.troops['INFANTRY:1']={available:1200,wounded:0};warrior.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};
 assertPlayerIntegrity(warrior);docs.set(player(newest),warrior);await sync(newest);
 const wild=require('../lib/wildlifeMap'),anchors=Array.from({length:1024},(_,i)=>wild.wildAnchor(i%32,Math.floor(i/32))).filter(p=>p&&w.distance(h,p)<=64).sort((a,b)=>w.distance(h,a)-w.distance(h,b));
 assert(anchors.length);const p=anchors[0],point={x:p.x,y:p.y},tile=uid=>call(uid,'getWorldTile',point);
 const beforeHunt=await tile(newest);assert.equal(beforeHunt.creature.phase,'AVAILABLE');
 const oldSite=await tile(b);assert.equal(oldSite.creature.revision,0);
 const queued=await game(newest,{type:'START_WILD_ROUND_TRIP',...point,slot:1,spawnRevision:beforeHunt.creature.revision});
 assert.equal(queued.state.wildlife.active.autoVersion,2);assert.equal((await tile(b)).creature.phase,'AVAILABLE');
 const build=await game(newest,{type:'UPGRADE_BUILDING',building:'FARM_1'});
 const due=Math.max(queued.state.wildlife.active.readyAtMs,...build.state.jobs.map(j=>j.endsAtMs));
 clock=align(due);
 await run();const scheduled=await status();assert.equal(scheduled.summary.attempted,20);assert(scheduled.summary.remainingDue>0);
 clock+=60000;await run();clock+=60000;await run();
 assert([...docs.keys()].some(k=>k.startsWith(lanes+'demo-realm-7-')));
 assert(![...docs.keys()].some(k=>k.startsWith(lanes+'demo-realm-8-')));
 assert((await status()).summary.attempted<=20);
 assert.equal(raw(newest).buildings.FARM_1,2);assert.equal(raw(newest).wildlife.completed,1);assert.equal(raw(newest).wildlife.active,undefined);
 const freshSite=await tile(newest);assert(freshSite.creature.revision>0);assert.equal((await tile(b)).creature.revision,0);
 clock=Math.max(clock,freshSite.creature.nextAtMs);assert.equal((await tile(newest)).creature.phase,'AVAILABLE');
 console.log('PASS 76 map and city: seventh kingdom autonomous wildlife settlement and respawn, building deadline completion without login, old realm untouched');
 await assert.rejects(api.internalCityMaintenance.runCityDeadlineBatch('demo-realm-8'),err('KINGDOM_REGISTRY_NOT_OPEN'));
 console.log('PASS 76 scheduler: dynamic lane set, bounded waves and later kingdom service across cycles');
 const saved=clone(reg());
 docs.set(registry,{...saved,entries:saved.entries.map((e,i)=>i===6?{...e,admitted:3}:e)});
 await assert.rejects(sync(a),err('KINGDOM_REGISTRY_INTEGRITY'));
 docs.set(registry,saved);
 process.env.BTT_STAGE_DYNAMIC_KINGDOMS='false';await assert.rejects(sync(a),err('KINGDOM_REGISTRY_MODE'));await assert.rejects(api.internalStageOperations.runMaintenanceTick(),err('KINGDOM_REGISTRY_MODE'));
 process.env.BTT_STAGE_DYNAMIC_KINGDOMS='true';process.env.BTT_STAGE_KINGDOM_CAPACITY='3';await assert.rejects(sync(a),err('KINGDOM_REGISTRY_INTEGRITY'));process.env.BTT_STAGE_KINGDOM_CAPACITY='2';
 console.log('PASS 76 guards: corrupt registry, disabling mode and changing capacity fail closed');
 // Legacy stage migration: keep the exact prior ledger, never manufacture an opening date.
 docs.clear();process.env.BTT_STAGE_DYNAMIC_KINGDOMS='false';
 const pre=await sync(a);assertRealm(pre,1);
 await call(a,'joinWorld');const legacy=clone(raw(a));legacy.buildings.CASTLE=5;docs.set(player(a),legacy);await sync(a);
 const preserved=clone(docs.get(realm(1)));
 process.env.BTT_STAGE_DYNAMIC_KINGDOMS='true';
 const migrated=await sync(a);assertRealm(migrated,1);assert.deepEqual(docs.get(realm(1)),preserved);
 assert.equal(reg().entries.length,3);assert.equal(reg().entries[0].openedAtMs,null);assert.equal(reg().entries[0].origin,'LEGACY');
 assert.equal((await events(a)).calendarOrigin,'LEGACY');
 assert.equal((await list(a)).kingdoms[0].capacity,500);
 console.log('PASS 76 compatibility: legacy stage history, capacity and calendar retained without reset');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
