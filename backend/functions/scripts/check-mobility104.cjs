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
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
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
const F=require('../lib/frontier'),M=require('../lib/military');
const root1='demoRealms/demo-realm-1',root2='demoRealms/demo-realm-2',root3='demoRealms/demo-realm-3';
const root=realm=>'demoRealms/'+realm;
const cp=(h)=>root(h.realm)+'/chunks/'+w.chunkKey(Math.floor(h.x/32),Math.floor(h.y/32))+'/cells/'+w.tileKey(h.x,h.y);
const player=uid=>'demoPlayers/'+uid;
const setCastle=async(uid,l)=>{const s=clone(docs.get(player(uid)));s.buildings.CASTLE=l;docs.set(player(uid),s);return call(uid,'syncState');};
const command=(uid,type,tag,revision,target=null,mode=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target,mode}});
const status=uid=>call(uid,'getKingdoms');
const K=require('../lib/kingdoms'),W=require('../lib/worldLand');
(async()=>{
 const base=initialState(clock);base.home={realm:w.REALM,x:500,y:500};
 for(let level=1;level<=30;level++){
  base.buildings.CASTLE=level;
  assert.equal(K.freeTransferStatus(base,clock),level<=5?'AVAILABLE':'EXPIRED');
  assert.equal(K.moveBlockers(base,false,false,clock,'TRANSFER').includes('KINGDOM_FREE_TRANSFER_UNAVAILABLE'),level>5);
  if(level<=5)assert(K.transferResidence(base,'demo-realm-2',clock).freeUsed);else assert.throws(()=>K.transferResidence(base,'demo-realm-2',clock),/FREE_TRANSFER_UNAVAILABLE/);
 }
 const cases=[['extraCityMarches',[{returnAtMs:null}],'CITY_MARCH'],['incomingSupports',[{}],'SUPPORT_IN'],['standingGarrison',{},'GARRISON'],['extraExpeditions',[{endsAtMs:clock+1000}],'CARAVAN']];
 base.buildings.CASTLE=5;
 for(const [key,value,label] of cases){
  const s={...base,[key]:value};
  assert(K.moveBlockers(s,false,false,clock,'TRANSFER').includes('KINGDOM_ACTIVE_WORK'));
  assert.equal(K.activeMobilityWork(s).find(x=>x.kind===label).count,1);
 }
 for(const [x,y] of [[0,0],[999,999],[500,500],[0,999]]){
  const points=K.mobilityCandidates(x,y);
  assert(points.length<=16&&points.every(p=>w.validCoord(p.x)&&w.validCoord(p.y)));
  assert.equal(new Set(points.map(p=>p.x+','+p.y)).size,points.length);
 }
 console.log('PASS 104 inclusive transfer levels, future right expiry, all independent obligations and bounded edge-of-map probes');
 for(const uid of ['first','second','third']){await call(uid,'syncState');await call(uid,'joinWorld');}
 const k=await status('first'),prev=clone([...docs]);assert.equal(k.castle,1);assert.equal(k.freeStatus,'AVAILABLE');assert.equal(k.clearance.transferReceipt,null);
 assert.deepEqual(await status('first'),k);assert.deepEqual([...docs],prev);assert(k.clearance.suggestions.length>0&&k.clearance.suggestions.length<=6);
 for(const p of k.clearance.suggestions){assert(!W.protectedLand(p.x,p.y));assert(!docs.has(cp({...p,realm:k.realm})));}
 const spot=k.clearance.suggestions[0],relocate={type:'RELOCATE_CITY',x:spot.x,y:spot.y};
 const s1=await call('first','syncState'),s2=await call('second','syncState');
 const quote=await call('first','previewGameAction',{expectedRevision:s1.state.revision,action:relocate});assert.deepEqual(quote.kingdomMove.home,{x:spot.x,y:spot.y,realm:k.realm});
 // A competing player takes the location between preview and commit.
 const moved=await game('second',s2,relocate);assert.equal(moved.state.home.x,spot.x);
 const occupied=clone([...docs]);await assert.rejects(game('first',s1,relocate),err('KINGDOM_CELL_OCCUPIED'));assert.deepEqual([...docs],occupied);
 assert(!(await status('first')).clearance.suggestions.some(p=>p.x===spot.x&&p.y===spot.y));
 const local=await status('second');assert.equal(local.clearance.relocateReceipt.kind,'RELOCATE');assert(local.relocateBlockers.includes('KINGDOM_RELOCATE_COOLDOWN'));assert.equal(local.clearance.suggestions.length,0);
 assert.equal((await status('first')).clearance.relocateReceipt,null);
 console.log('PASS 104 authoritative suggestions, read-only repeated lookups, contested location rejection, per-account receipt isolation and cooldown');
 const a=await call('second','syncState'),transfer={type:'TRANSFER_KINGDOM',destination:'demo-realm-2'};
 const pre=clone([...docs]),q=await call('second','previewGameAction',{expectedRevision:a.state.revision,action:transfer});assert.deepEqual([...docs],pre);
 assert.equal(q.kingdomMove.effects.availableTroops,Object.values(a.state.troops).reduce((n,t)=>n+t.available,0));
 const request={operationId:randomUUID(),expectedRevision:a.state.revision,action:transfer};
 const results=await Promise.all(Array.from({length:20},()=>call('second','gameAction',request)));
 assert.equal(results.filter(r=>!r.replayed).length,1);
 const b=await status('second');assert.equal(b.realm,'demo-realm-2');assert.equal(b.freeStatus,'USED');
 assert.equal(b.clearance.transferReceipt.to.realm,b.realm);assert.equal(b.clearance.transferReceipt.from.realm,w.REALM);assert.equal(b.clearance.relocateReceipt,null);
 assert.deepEqual(b.clearance.effects.resources,a.state.resources);assert(b.clearance.suggestions.length>0);
 assert.equal((await status('third')).clearance.transferReceipt,null);
 await assert.rejects(game('second',results[0],{...transfer,destination:'demo-realm-3'}),err('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 const path=player('second')+'/mobility/TRANSFER',saved=clone(docs.get(path));docs.set(path,{...saved,revision:saved.revision+1000});await assert.rejects(status('second'),err('KINGDOM_RECEIPT_INTEGRITY'));docs.set(path,saved);
 console.log('PASS 104 immediate level-one transfer, twenty identical attempts, exact asset preservation, old relocation cleared, corrupted receipt rejected');
 // Execute the exact real-emulator scenario against the same production callable handlers.
 // HTTP/Auth/Firestore rules still require the real emulator; only transport is adapted here.
 const {exerciseKingdom}=require('./demo-kingdom52.cjs');
 await exerciseKingdom({call:async(name,data={})=>{
  try{return await call('emulator-regression-107',name,data);}
  catch(e){e.status=e.code?.toUpperCase().replaceAll('-','_');throw e;}
 }});
 console.log('PASS 107 shared kingdom integration scenario on actual callable handlers (in-memory transactions): free transfer, replay, no second transfer, relocate and receipt preservation');
 await assert.rejects(call(null,'getKingdoms'),e=>e.code==='unauthenticated');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(status('first'),err('DEMO_ONLY'));
 console.log('PASS 104 authenticated account isolation and sealed production gate');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
