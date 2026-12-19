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
(async()=>{
 assert.deepEqual(sectorBounds(31,31),{minX:992,maxX:999,minY:992,maxY:999});assert.equal(SECTOR_PAGE_SIZE,100);
 for(const bad of [[32,0,null],[0,0,'32_2'],[0,0,'01_2'],[0,0,'1_1'],[0,0,{}],[0,-1,null]])assert.throws(()=>sectorQuery(...bad),/INVALID_SECTOR/);
 for(const bad of [{x:1,y:1,kind:'CASTLE'},{x:2,y:2,kind:'OTHER'},{x:2,y:2,kind:'CASTLE',uid:'raw'},{x:3,y:2,kind:'CASTLE'}])assert.throws(()=>checkCell('2_2',bad,0,0),/WORLD_CELL_INTEGRITY/);
 assert.throws(()=>sectorPage(sectorQuery(0,0,null),[{id:'2_2',data:{x:2,y:2,kind:'CASTLE'}},{id:'2_2',data:{x:2,y:2,kind:'CASTLE'}}]),/WORLD_CELL_INTEGRITY/);
 console.log('PASS world sector: edge bounds, canonical cursor, reserved coordinates, malformed and duplicate cells');
 await assert.rejects(sector(null,0,0),err('AUTH_REQUIRED'));await assert.rejects(sector('x',0,0),err('SYNC_REQUIRED'));
 const [a,b]=await Promise.all(['a','b'].map(u=>call(u,'syncState')));await assert.rejects(sector('a',0,0),err('JOIN_WORLD_REQUIRED'));
 const joins=await Promise.all([call('a','joinWorld'),call('a','joinWorld'),call('b','joinWorld')]);assert.equal(joins.filter(j=>j.replayed).length,1);assert.deepEqual(joins[0].state.home,joins[1].state.home);assert.notDeepEqual(joins[0].state.home,joins[2].state.home);
 const h=joins[0].state.home,cx=Math.floor(h.x/32),cy=Math.floor(h.y/32);
 const p=cellPath(h.x,h.y),cell=clone(docs.get(p));docs.delete(p);
 const lost=clone([...docs]);await assert.rejects(call('a','joinWorld'),err('WORLD_CELL_INTEGRITY'));await assert.rejects(sector('a',cx,cy),err('WORLD_CELL_INTEGRITY'));assert.deepEqual([...docs],lost);docs.set(p,cell);
 console.log('PASS world API: idempotent allocation, unique account locations, missing home fails without resetting data');
 // Dense independent sector, 116 canonical occupied tiles. Query never exceeds 101.
 const tx=0,ty=0;let inserted=0;
 for(let x=0;x<32&&inserted<115;x++)for(let y=0;y<32&&inserted<115;y++){if(w.reserved(x,y)||docs.has(cellPath(x,y)))continue;docs.set(cellPath(x,y),{x,y,kind:'CASTLE'});inserted++;}
 const before=clone([...docs]);const first=await sector('a',tx,ty),second=await sector('a',tx,ty,first.nextCursor);
 assert.equal(first.castles.length,100);assert(second.castles.length>=15);assert.equal(second.nextCursor,null);assert.equal(largest,101);
 const unique=new Set([...first.castles,...second.castles].map(c=>w.tileKey(c.x,c.y)));assert.equal(unique.size,first.castles.length+second.castles.length);
 assert(first.castles.every(c=>Object.keys(c).sort().join(',')==='kind,x,y'));assert.deepEqual([...docs],before);
 await assert.rejects(sector('a',0,0,'999_999'),err('INVALID_SECTOR','invalid-argument'));
 const bad=cellPath(0,0),saved=clone(docs.get(bad));docs.set(bad,{x:999,y:999,kind:'CASTLE'});await assert.rejects(sector('a',0,0),err('WORLD_CELL_INTEGRITY'));if(saved)docs.set(bad,saved);else docs.delete(bad);
 console.log('PASS world API: dense 100-cell pages, no private fields, query budget, read only, bad cell fails closed');
 // Fixture gives the current account established castle/realm milestones; no economy values are modified.
 const old=clone(docs.get('demoPlayers/a'));old.buildings.CASTLE=15;old.heritage={CARAVANSERAI:3};docs.set('demoPlayers/a',old);docs.set('demoRealms/demo-realm-1',{points:realmThreshold(25),revision:10,contributors:2});
 let s=await call('a','syncState');s=await game('a',s,{type:'ENROLL_SEASON',season:'HARVEST_ROADS_V1',week:seasonWeek(clock)});
 const homeSector=await sector('a',cx,cy),node=homeSector.nodes[0],mode='MERCHANT',action={type:'EXPLORE_CARAVAN',nodeId:node.id,mode},quote=node.caravans.find(q=>q.mode===mode);
 const preview=await call('a','previewGameAction',{expectedRevision:s.state.revision,action});assert.equal(preview.expedition.amount,quote.amount);assert.equal(preview.expedition.endsAtMs-clock,quote.roundTripMs);assert.equal(homeSector.playerRevision,s.state.revision);
 const travelId=randomUUID(),both=await Promise.all([game('a',s,action,travelId),game('a',s,action,travelId)]);assert.equal(both.filter(x=>x.replayed).length,1);
 const started=both[0];assert.equal(started.state.expedition.id,travelId);
 const active=await sector('a',cx,cy);assert.equal(active.fleet.active,1);assert.equal(active.active[0].id,travelId);
 const other=await sector('b',cx,cy);assert.equal(other.fleet.active,0);assert(!JSON.stringify(other).includes(travelId));
 console.log('PASS world API: sector quote equals actual action, cross-account fleet isolation, concurrent replay');
 // Tampering with any route field or the associated job must not be settled as income.
 const good=clone(docs.get('demoPlayers/a'));for(const [key,value] of [['x',999],['amount',9999],['resource','gold'],['mode',null],['arrivesAtMs',clock],['gatherEndsAtMs',clock],['nodeId','31_31_0']]){
  const bad=clone(good);bad.expedition[key]=value;assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);
 }
 let badTrip=clone(good);badTrip.jobs.find(j=>j.id===travelId).cost.wheat++;assert.throws(()=>assertPlayerIntegrity(badTrip),/STATE_INTEGRITY_FAILED/);
 const legacy=initialState(clock);legacy.home={...h};const startedLegacy=applyAction(legacy,{type:'EXPLORE',nodeId:node.id},'legacy',clock);delete startedLegacy.expedition.mode;delete startedLegacy.expedition.gatherEndsAtMs;assertPlayerIntegrity(startedLegacy);
 console.log('PASS world integrity: canonical destination, cargo, stored timeline, job cost and legacy small caravan');
 // Read at the exclusive return deadline projects cargo without writing, then sync settles once.
 const end=started.state.expedition.endsAtMs,paid=started.state.resources[node.resource];clock=end;
 const frozen=clone([...docs]),returned=await sector('a',cx,cy);assert.deepEqual([...docs],frozen);assert.equal(returned.fleet.active,0);assert.equal(returned.balance[node.resource],paid+quote.amount);
 assert.equal(returned.history.at(-1).status,'COMPLETE');let final=await call('a','syncState');assert.equal(final.state.resources[node.resource],paid+quote.amount);
 assert.equal(final.derived.season.active.progress.explore,1);assert.equal(final.state.completionLog.filter(j=>j.id===travelId).length,1);
 final=await call('a','joinWorld');assert.equal(final.state.resources[node.resource],paid+quote.amount);assert.equal(final.derived.season.active.progress.explore,1);
 console.log('PASS world API: deadline projection is read-only, return credits exactly once, season progress is linked');
 // Cancellation refunds supplies and does not create cargo, progress or a second cancellation.
 const next=await game('a',final,{type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'MERCHANT'});const cancelId=randomUUID(),cancel={type:'CANCEL_EXPEDITION',jobId:next.state.expedition.id};
 const cancelled=await game('a',next,cancel,cancelId);assert.deepEqual(cancelled.state.resources,final.state.resources);assert.equal(cancelled.state.expeditionHistory.at(-1).status,'CANCELLED');assert.equal(cancelled.derived.season.active.progress.explore,1);
 const replay=await game('a',next,cancel,cancelId);assert(replay.replayed);assert.deepEqual(replay.state.resources,final.state.resources);
 clock=next.state.expedition.endsAtMs+1;assert.equal((await call('a','syncState')).derived.season.active.progress.explore,1);
 console.log('PASS world API: cancel, exact refund, idempotent retry and no seasonal credit');
 const ledger=clone(cancelled.state);
 for(const [key,value] of [['x',999],['amount',1],['resource','iron'],['status','WAITING'],['mode',null],['atMs',-1]]){
  const bad=clone(ledger);bad.expeditionHistory.at(-1)[key]=value;assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);
 }
 const dup=clone(ledger);dup.expeditionHistory.push(dup.expeditionHistory[0]);assert.throws(()=>assertPlayerIntegrity(dup),/STATE_INTEGRITY_FAILED/);
 const partial=clone(ledger);partial.expeditionHistory[0].amount=0;assertPlayerIntegrity(partial);
 console.log('PASS world integrity: bounded distinct history, canonical sites and credited cargo at balance ceiling');

 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(sector('a',0,0),err('DEMO_ONLY'));await assert.rejects(call('a','joinWorld'),err('DEMO_ONLY'));
 console.log('PASS world API: production remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
