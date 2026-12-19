// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert.equal(f,'__name__');return n({ordered:true});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={delete:r=>{write=true;writes.push(()=>docs.delete(r.path));},get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const loader=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp(){}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};return loader.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);}finally{Module._load=loader;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});const originalNow=Date.now;Date.now=()=>clock;
const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
const sector=(uid,cx,cy,after=null)=>call(uid,'getSector',{cx,cy,after});
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const cellPath=(x,y)=>'demoRealms/demo-realm-1/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
const L=require('../lib/logistics'),E=require('../lib/engine');
(async()=>{
 const a=await call('a','syncState'),joined=await call('a','joinWorld'),b=await call('b','syncState');
 const h=joined.state.home,cx=Math.floor(h.x/32),cy=Math.floor(h.y/32),region=L.regionAt(h.x,h.y);
 assert.equal(joined.derived.logistics.range,64);const cat=await call('a','getCatalog');assert.equal(cat.logistics.levels.length,4);
 const upgrade={type:'UPGRADE_LOGISTICS_STATION',region};
 const before=clone([...docs]);await assert.rejects(call('a','previewGameAction',{expectedRevision:joined.state.revision,action:upgrade}),err('LOGISTICS_REQUIREMENTS'));assert.deepEqual([...docs],before);
 // Trusted mature fixture only for progressing timers in the transaction harness.
 const fixture=clone(docs.get('demoPlayers/a'));fixture.buildings.CASTLE=22;fixture.heritage={CARAVANSERAI:4};fixture.resources={wheat:1e8,iron:1e8,gold:1e8};docs.set('demoPlayers/a',fixture);
 let state=await call('a','syncState');
 const candidates=[];for(let y=Math.max(0,cy-2);y<=Math.min(31,cy+2);y++)for(let x=Math.max(0,cx-2);x<=Math.min(31,cx+2);x++)for(const n of w.visibleNodes(x,y))if(w.expeditionQuote(h,n.id)&&L.regionAt(n.x,n.y)===region)candidates.push(n);
 const targets=['wheat','iron','gold'].map(k=>candidates.find(n=>n.resource===k));assert(targets.every(Boolean));
 for(const n of targets){
  const action={type:'EXPLORE_CARAVAN',nodeId:n.id,mode:'ROYAL'},op=randomUUID();const q=await call('a','previewGameAction',{expectedRevision:state.state.revision,action});
  const request={operationId:op,expectedRevision:state.state.revision,action};const launch=await call('a','gameAction',request);assert.equal(launch.state.expedition.amount,q.expedition.amount);
  assert((await call('a','gameAction',request)).replayed);clock=launch.state.expedition.endsAtMs;state=await call('a','syncState');
 }
 assert.equal(state.derived.logistics.regions[region].totalTrips,3);
 const original=clone([...docs]),q=await call('a','previewGameAction',{expectedRevision:state.state.revision,action:upgrade});assert.deepEqual([...docs],original);
 const request={operationId:randomUUID(),expectedRevision:state.state.revision,action:upgrade};
 const started=await call('a','gameAction',request);assert(started.state.jobs.some(j=>j.kind==='LOGISTICS'));assert((await call('a','gameAction',request)).replayed);
 await assert.rejects(call('a','gameAction',{...request,action:{...upgrade,region:(region+1)%16}}),err('OPERATION_ID_REUSED'));
 clock=q.job.endsAtMs;state=await call('a','syncState');assert.equal(state.derived.logistics.range,88);
 const nodes=await sector('a',Math.floor(targets[0].x/32),Math.floor(targets[0].y/32));assert.equal(nodes.nodes.find(n=>n.id===targets[0].id).caravans[2].amount,3780);
 assert.equal((await call('b','syncState')).derived.logistics.regions.reduce((n,r)=>n+r.totalTrips,0),0);
 assert.throws(()=>call(null,'getCatalog'),err('AUTH_REQUIRED'));
 console.log('PASS logistics callable transactions: immutable preview, three timed deliveries, persisted upgrade, repeated receipts, route quote and account isolation');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
