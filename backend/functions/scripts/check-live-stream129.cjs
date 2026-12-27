// Serialized transaction double: exercises actual admin and player handlers, not a live Firestore engine.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let failQueryPath=null;
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),select:(...fields)=>{assert.equal(fields.length,0);return n({projected:true});},get:async()=>{
 if(p===failQueryPath)throw Error('TEST_QUERY_DOWN');assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const commits=[];const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];const changed=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;changed.push(r.path);writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;changed.push(r.path);writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;changed.push(r.path);writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());commits.push(changed);return val;});queue=next.catch(()=>{});return next;}};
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
 env(liveEnv);
 const {viewSignals,landViews}=require('../lib/liveViewSignals');
 const realm='demo-realm-1',root='liveRealms/'+realm,player=id=>'livePlayers/'+id,signal=id=>'liveViewPlayers/'+id;
 const visual=(x,y)=>root+'/cityVisuals/'+w.tileKey(x,y);
 const cell=(x,y)=>root+'/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
 const owner=(x,y)=>root+'/cityOwners/'+w.tileKey(x,y);
 const game=(id,revision,action,operationId=randomUUID())=>invoke('gameAction',auth(id),{operationId,expectedRevision:revision,action});
 const sync=id=>invoke('syncState',auth(id));
 const sig=()=>[...docs].filter(([k])=>k.startsWith('liveView')).map(([k,v])=>[k,clone(v)]);
 const atomic=(...keys)=>assert(commits.some(c=>keys.every(x=>c.includes(x))),keys.join(','));
 // Actual LIVE callable execution with independent signed-in identities against a transaction double.
 for(const [id,x,y] of [[u,10,10],[v,980,980],["LiveObserver",20,20]]){
  let a=await sync(id);if(!a.state.home)a=await invoke('joinWorld',auth(id));
  const h=a.state.home;docs.delete(cell(h.x,h.y));docs.delete(visual(h.x,h.y));docs.delete(owner(h.x,h.y));
  const state=clone(docs.get(player(id)));state.home={realm,x,y};
  for(const k of Object.keys(state.buildings))state.buildings[k]=15;
  state.buildings.FARM_1=14;state.resources={wheat:1e7,iron:1e7,gold:1e7};state.troops['INFANTRY:1']={available:1500,wounded:0};
  state.formations={'1':{hero:1,units:{'INFANTRY:1':500}}};
  docs.set(player(id),state);docs.set(cell(x,y),{x,y,kind:'CASTLE'});docs.set(owner(x,y),{uid:id});
  await sync(id);assert.equal(docs.get(visual(x,y)).realm,realm);
  assert.equal(docs.get(signal(id)).revision,docs.get(player(id)).revision);
 }
 const before=docs.get(signal(u)).event;
 let a=await sync(u);
 a=await game(u,a.state.revision,{type:'COLLECT'});
 assert.notEqual(docs.get(signal(u)).event,before);
 assert.equal(docs.get(signal(u)).revision,a.state.revision);
 atomic(player(u),signal(u));
 // A rejected forged command cannot publish changes.
 const snapshot=sig();
 await assert.rejects(game(u,a.state.revision-1,{type:'COLLECT'}),err('REVISION_CONFLICT'));
 assert.deepEqual(sig(),snapshot);
 // Actual public city appearance and sector observations from a separate account.
 const castles=await invoke('getKingdomCastles',auth(v),{after:null});
 assert(castles.castles.some(c=>c.x===10&&c.y===10));
 // Start and accelerate a real construction; notification includes committed revision only.
 a=await game(u,a.state.revision,{type:'UPGRADE_BUILDING',building:'FARM_1'});
 assert.equal(docs.get(signal(u)).revision,a.state.revision);
 const target=await invoke('getWorldTile',auth(u),{x:980,y:980});
 assert(target.attackOptions[0].eligible,JSON.stringify(target.attackOptions[0]));
 a=await game(u,a.state.revision,{type:'START_CITY_MARCH',x:980,y:980,slot:1,targetToken:target.cityTarget.token});
 const traffic=[...docs].filter(([k])=>k.startsWith('liveViewRealms/'+realm+'/traffic/'));
 assert.equal(traffic.length,1);
 assert.equal(traffic[0][1].activeUntilMs,clock+60000);
 atomic(player(u),signal(u),traffic[0][0]);
 const readings=await invoke('getViewportTraffic',auth('LiveObserver'),{sectors:[{cx:0,cy:0},{cx:1,cy:0},{cx:30,cy:30}]});
 assert.equal(readings.sectors.length,3);
 assert.equal(readings.sectors[0].sightings.length,1);
 assert.equal(readings.sectors[0].sightings[0].untilMs<=clock+15000,true);
 assert(!JSON.stringify(readings).includes(u));assert(!JSON.stringify(readings).includes(a.state.cityMarch.id));
 await assert.rejects(invoke('getViewportTraffic',auth(v),{sectors:[{cx:0,cy:0},{cx:0,cy:0}]}),err('INVALID_SECTOR'));
 clock+=60000;a=await sync(u);a=await game(u,a.state.revision,{type:'RECALL_CITY_MARCH',marchId:a.state.cityMarch.id});
 clock=a.state.cityMarch.returnAtMs;a=await sync(u);
 // Real relocation using the server's legal suggested destination.
 clock+=86400000;a=await sync(u);const status=await invoke('getKingdoms',auth(u));
 const point=status.clearance.suggestions.find(p=>p.x!==10||p.y!==10);
 assert(point,JSON.stringify(status.clearance));
 a=await game(u,a.state.revision,{type:'RELOCATE_CITY',x:point.x,y:point.y});
 assert(!docs.has(visual(10,10)));assert(docs.has(visual(point.x,point.y)));
 atomic(visual(10,10),visual(point.x,point.y),player(u),signal(u));
 const observed=await invoke('getKingdomCastles',auth(v),{after:null});
 assert(observed.castles.some(c=>c.x===point.x&&c.y===point.y));assert(!observed.castles.some(c=>c.x===10&&c.y===10));

 await invoke('allianceAction',auth(u),{operationId:randomUUID(),command:{type:'CREATE',tag:'AAA',revision:0,target:null,mode:'OPEN'}});
 let landPoint;for(let x=Math.max(0,point.x-8);x<=Math.min(999,point.x+8)&&!landPoint;x++)
  for(let y=Math.max(0,point.y-8);y<=Math.min(999,point.y+8)&&!landPoint;y++)
   if(!require('../lib/worldLand').protectedLand(x,y)&&!docs.has(cell(x,y)))landPoint={x,y};
 assert(landPoint);
 const landTile=await invoke('getWorldTile',auth(u),landPoint);
 a=await sync(u);a=await game(u,a.state.revision,{type:'PLANT_FLAG',...landPoint,landRevision:landTile.landRevision});
 const landChunk=w.chunkKey(Math.floor(landPoint.x/32),Math.floor(landPoint.y/32));
 const landPath='liveViewRealms/'+realm+'/lands/'+landChunk;
 assert(docs.get(landPath).plots.some(p=>p.x===landPoint.x&&p.y===landPoint.y&&p.tag==='AAA'));
 atomic(root+'/chunks/'+landChunk+'/land/board',landPath,player(u),signal(u));
 assert.equal((await invoke('getWorldTile',auth(v),landPoint)).territory.tag,'AAA');
 // Model sanitization, coalescing, no raw operation receipt or account payload.
 const path=root+'/chunks/0_0/land/board';
 let xy;for(let x=1;x<30&&!xy;x++)for(let y=1;y<30&&!xy;y++)if(!require('../lib/worldLand').protectedLand(x,y))xy={x,y};
 const board={revision:1,plots:{[w.tileKey(xy.x,xy.y)]:{...xy,tag:'AAA',claimedAtMs:clock,flagLevel:1}}};
 const projections=landViews([{path,value:board}]);
 assert.deepEqual(projections.get('liveViewRealms/'+realm+'/lands/0_0'),{version:1,revision:1,plots:[{...xy,tag:'AAA',flagLevel:1,development:0}]});
 assert.equal(viewSignals([{path,value:board},{path,value:board},{path:player(u)+'/requestReceipts/private',value:{gold:999}},{path:'demoPlayers/no',value:{revision:1}}],clock).size,2);
 assert(!JSON.stringify(traffic).includes(a.state.home.realm+'/private'));
 for(const [k,val] of sig().filter(([k])=>!k.includes("/lands/")&&!k.includes("/contests/")))assert.deepEqual(Object.keys(val).sort(),['activeUntilMs','atMs','event','mailChanged','profileChanged','revision','version']);
 console.log('PASS 129: LIVE transaction double; two independent accounts, collect, construction, march, recall, relocation, atomic owner/castle/traffic publication, sanitized land projection, rejected mutation leaves view unchanged.');
 console.log('No live Firestore listener delivery or device latency measurement is implied.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{Date.now=originalNow;});
