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
const project='btt-stage-visuals',users=Array.from({length:5},(_,i)=>'StageMap'+i);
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


const V=require('../lib/cityAppearance');
const visual=h=>'demoRealms/'+h.realm+'/cityVisuals/'+w.tileKey(h.x,h.y);
const occupancy=h=>'demoRealms/'+h.realm+'/chunks/'+w.chunkKey(Math.floor(h.x/32),Math.floor(h.y/32))+'/cells/'+w.tileKey(h.x,h.y);
const sector=(uid,h)=>call(uid,'getSector',{cx:Math.floor(h.x/32),cy:Math.floor(h.y/32),after:null});
const getAppearance=(page,h)=>page.castleAppearances.find(x=>x.x===h.x&&x.y===h.y)?.appearance??null;
const gameSnapshot=()=>clone([...docs].filter(([p])=>!p.includes('/stageRequestLimits/')));
(async()=>{
 await sync(a);await sync(b);await call(a,'joinWorld');await call(b,'joinWorld');
 const ha=clone(raw(a).home),hb=clone(raw(b).home);
 assert.equal(ha.realm,hb.realm);
 assert.deepEqual(V.cityAppearance(raw(b)),{level:1,skin:'DEFAULT',hazm:0});
 assert.deepEqual(docs.get(visual(hb)),V.appearanceRecord(raw(b)));
 const stateBefore=gameSnapshot(),page=await sector(a,hb);
 assert.deepEqual(getAppearance(page,hb),{level:1,skin:'DEFAULT',hazm:0});assert.deepEqual(page.homeAppearance,{level:1,skin:'DEFAULT',hazm:0});
 assert(page.castles.every(x=>Object.keys(x).sort().join(',')==='kind,x,y'));
 assert(page.castleAppearances.every(x=>Object.keys(x).sort().join(',')==='appearance,x,y'&&Object.keys(x.appearance).sort().join(',')==='hazm,level,skin'));
 assert(!JSON.stringify(page.castleAppearances).includes(b));assert.deepEqual(gameSnapshot(),stateBefore);
 console.log('PASS 77 public projection: exact canonical coordinates, no UID, no player/private data, stable legacy cell contract, read-only sector');
 const saved=clone(docs.get(visual(hb)));docs.delete(visual(hb));
 assert.equal(getAppearance(await sector(a,hb),hb),null);
 const rev=raw(b).revision;await sync(b);assert.equal(raw(b).revision,rev);assert.deepEqual(docs.get(visual(hb)),saved);
 docs.set(visual(hb),{...saved,realm:'demo-realm-2'});assert.equal(getAppearance(await sector(a,hb),hb),null);
 docs.set(visual(hb),{...saved,skin:'FAKE'});assert.equal(getAppearance(await sector(a,hb),hb),null);
 await sync(b);assert.deepEqual(docs.get(visual(hb)),saved);
 const orphan={...hb,x:hb.x===999?998:hb.x+1};if(!docs.has(occupancy(orphan))&&!w.reserved(orphan.x,orphan.y)){
  docs.set(visual(orphan),{...saved,x:orphan.x,y:orphan.y});
  const p=await sector(a,orphan);assert(!p.castles.some(c=>c.x===orphan.x&&c.y===orphan.y));assert.equal(getAppearance(p,orphan),null);
 }
 console.log('PASS 77 migration and corruption: unknown is not fabricated, sync repairs legacy projection without player revision, orphan does not create castle');
 // Seed a legitimate test-only balance; the authoritative skin action debits the existing catalog cost.
 const rich=clone(raw(b));rich.resources.gold=3_000_000;docs.set(player(b),rich);await sync(b);
 const bought=await game(b,{type:'BUY_SKIN',skin:'AMETHYST'});assert.equal(bought.state.activeSkin,'AMETHYST');assert.equal(bought.state.resources.gold,1_000_000);
 assert.deepEqual(getAppearance(await sector(a,hb),hb),{level:1,skin:'AMETHYST',hazm:0});
 assert.deepEqual((await call(a,'getWorldTile',{x:hb.x,y:hb.y})).castleAppearance,{level:1,skin:'AMETHYST',hazm:0});
 const previewState=gameSnapshot();
 await call(b,'previewGameAction',{expectedRevision:raw(b).revision,action:{type:'EQUIP_SKIN',skin:'DEFAULT'}});
 assert.deepEqual(gameSnapshot(),previewState);
 await game(b,{type:'EQUIP_SKIN',skin:'DEFAULT'});assert.equal(getAppearance(await sector(a,hb),hb).skin,'DEFAULT');
 await game(b,{type:'EQUIP_SKIN',skin:'AMETHYST'});assert.equal(raw(b).resources.gold,1_000_000);
 console.log('PASS 77 equipped skin: server purchase with exact debit, read-only preview, equip update and no repeated charge');
 const upgrade=await game(b,{type:'UPGRADE_BUILDING',building:'CASTLE'});assert.equal(getAppearance(await sector(a,hb),hb).level,1);
 const deadline=upgrade.state.jobs.find(j=>j.kind==='BUILD').endsAtMs;clock=deadline;
 await api.internalPersonalMaintenance.runPersonalDeadlineBatch('demo-realm-1');
 assert.equal(raw(b).buildings.CASTLE,2);assert.deepEqual(getAppearance(await sector(a,hb),hb),{level:2,skin:'AMETHYST',hazm:0});
 console.log('PASS 77 deadline: remote castle appearance updates on server completion without player login');
 const seeded=clone(raw(a));seeded.buildings.CASTLE=5;docs.set(player(a),seeded);await sync(a);
 await sync(c);await call(c,'joinWorld');const hc=clone(raw(c).home);assert.equal(hc.realm,'demo-realm-2');
 const move={type:'TRANSFER_KINGDOM',destination:'demo-realm-2'},rid=randomUUID(),expectedRevision=raw(a).revision;
 const results=await Promise.all([call(a,'gameAction',{operationId:rid,expectedRevision,action:move}),call(a,'gameAction',{operationId:rid,expectedRevision,action:move})]);
 assert.equal(results.filter(r=>!r.replayed).length,1);
 const newHome=raw(a).home;assert.equal(newHome.realm,'demo-realm-2');assert(!docs.has(visual(ha)));assert(!docs.has(occupancy(ha)));
 assert.equal(getAppearance(await sector(b,ha),ha),null);assert.equal(getAppearance(await sector(c,newHome),newHome).level,5);
 assert.deepEqual(docs.get(visual(newHome)),V.appearanceRecord(raw(a)));
 console.log('PASS 77 atomic transfer: source visual removal, destination appearance and realm isolation, duplicate operation safe');
 // Sprite/renderer source contracts. Android compilation is separate and not represented as executed.
 const root=path.resolve(__dirname,'../../..'),readFile=p=>fs.readFileSync(path.join(root,p),'utf8');
 const renderer=readFile('app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt');
 const bridge=readFile('app/src/debug/java/com/zeekoltd/breakthethrones/SharedSectorMap.kt');
 assert(renderer.includes('marks.take(6)')&&renderer.includes('val heading=t.cameraHeading(m.heading(now))')&&renderer.includes('val goal=m.goal(now)'));
 assert(renderer.includes('drawMarchPaths(canvas,now)')&&renderer.includes('positioned=candidates')&&renderer.includes('sharedSpriteWidths(')&&renderer.includes('drawWildLabels'));
 assert(renderer.includes('worldSpriteRect(q,factor')&&renderer.includes('phase!="RESPAWNING"')&&renderer.includes('spriteBox'));
 assert(bridge.includes('homeAppearance=homeAppearance')&&bridge.includes('castleAppearances.keys.all')&&bridge.includes('nextAtMs'));
 assert(bridge.includes('if(active.getString("role")=="ATTACKER")composition(active) else null')&&renderer.includes('!m.incoming && m.unitCount!=null'));
 for(const id of ['wild_wolf_0','wild_wolf_1','wild_boar_0','wild_boar_1','wild_bear_0','wild_bear_1','corps_n','corps_ne','corps_e','corps_se','corps_s','corps_sw']){
  const data=fs.readFileSync(path.join(root,'app/src/main/res/drawable-nodpi/btt_world_'+id+'.webp'));
  assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WEBP');assert(data.length<60000);
 }
 console.log('PASS 77 Android map source and 12 WebP sprite assets: directional movement, six duties, canonical anchors, respawn status and compatibility (static checks only)');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
