// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert.equal(f,'__name__');return n({ordered:true});},limit:limit=>n({limit}),startAfter:after=>n({after}),select:(...fields)=>{assert.equal(fields.length,0);return n({projected:true});},get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:c.projected?rows.map(d=>({...d,data:()=>({})})):rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
let stateReads=0,transactions=0;const db={collection,runTransaction(fn){const next=queue.then(async()=>{transactions++;const writes=[];let write=false;const tx={delete:r=>{write=true;writes.push(()=>docs.delete(r.path));},get:async r=>{assert(!write,'read after write');if(/^demoPlayers\/[^/]+$/.test(r.path||''))stateReads++;return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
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
 const V=require('../lib/worldSector');
 const realm='demo-realm-1',root='demoRealms/'+realm,player=u=>'demoPlayers/'+u;
 const owner=(x,y,ro=root)=>ro+'/cityOwners/'+w.tileKey(x,y);
 const cell=(x,y,ro=root)=>ro+'/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
 const visual=(x,y)=>root+'/cityVisuals/'+w.tileKey(x,y);
 for(const [uid,x,y] of [['alpha',10,10],['beta',980,980]]){
  await call(uid,'syncState');await call(uid,'joinWorld');
  const s=clone(docs.get(player(uid))),h=s.home;
  assert.equal(h.realm,realm);docs.delete(cell(h.x,h.y));docs.delete(owner(h.x,h.y));docs.delete(visual(h.x,h.y));
  s.home={realm,x,y};s.buildings.CASTLE=15;s.resources={wheat:10000,iron:10000,gold:10000};
  docs.set(player(uid),s);docs.set(cell(x,y),{x,y,kind:'CASTLE'});docs.set(owner(x,y),{uid});await call(uid,'syncState');
 }
 const foreign='demoRealms/demo-realm-2';
 docs.set(cell(21,21,foreign),{x:21,y:21,kind:'CASTLE'});docs.set(owner(21,21,foreign),{uid:'other-kingdom'});
 const keys=[{cx:0,cy:0},{cx:30,cy:30},{cx:1,cy:0}];
 const before=clone([...docs]);
 let t=transactions,r=stateReads;
 const compact=await call('alpha','getViewportSectors',{sectors:keys});
 const batchTransactions=transactions-t,batchPlayerReads=stateReads-r;
 assert.equal(batchTransactions,1);assert(batchPlayerReads>=1);
 t=transactions;r=stateReads;
 const full=await Promise.all(keys.map(k=>sector('alpha',k.cx,k.cy)));
 assert.equal(transactions-t,3);assert.equal(stateReads-r,3*batchPlayerReads);
 assert.equal(compact.realm,realm);assert.deepEqual(compact.home,{x:10,y:10});
 assert.equal(compact.playerRevision,full[0].playerRevision);
 assert.deepEqual(compact.balance,full[0].balance);
 assert.deepEqual(compact.sectors.map(({cx,cy})=>({cx,cy})),keys);
 for(let i=0;i<keys.length;i++){
  const p=compact.sectors[i],q=full[i];
  assert.deepEqual(Object.keys(p).sort(),['bounds','castles','creatures','cx','cy','more','nodes','territory']);
  assert.deepEqual(p.bounds,q.bounds);
  assert.deepEqual(p.castles.map(({x,y,kind})=>({x,y,kind})),q.castles);
  assert.deepEqual(p.nodes,q.nodes.map(({x,y,id,resource})=>({x,y,id,resource})));
  assert.deepEqual(p.territory,q.territory.map(({x,y,tag,flagLevel,development})=>({x,y,tag,flagLevel,development:development??0,contested:q.contests.some(c=>c.x===x&&c.y===y)})));
  assert.deepEqual(p.creatures,q.creatures.map(({x,y,type,level,phase,nextAtMs,revision})=>({x,y,type,level,phase,nextAtMs,revision})));
  assert.equal(p.more,q.nextCursor!==null);
  for(const c of p.castles){assert.deepEqual(Object.keys(c).sort(),['appearance','kind','x','y']);assert.deepEqual(c.appearance,q.castleAppearances.find(a=>a.x===c.x&&a.y===c.y)?.appearance??null);}
 }
 assert(compact.sectors[1].castles.some(c=>c.x===980&&c.y===980));
 assert(!compact.sectors[0].castles.some(c=>c.x===21&&c.y===21));
 const beta=await call('beta','getViewportSectors',{sectors:keys});
 assert.deepEqual(beta.sectors,compact.sectors);
 assert.deepEqual(beta.home,{x:980,y:980});
 assert.deepEqual([...docs],before,'display reads must not write gameplay state');
 assert(!JSON.stringify(compact).includes('other-kingdom'));assert(!JSON.stringify(compact).includes('alpha'));
 console.log('PASS 128: actual compact callable matches three authoritative sector visuals in one transaction; player document reads '+batchPlayerReads+' vs '+3*batchPlayerReads+'; no private army or quote data, no gameplay writes, isolated realm.');
 for(const sectors of [[],[...keys,{cx:2,cy:2}],[keys[0],keys[0]],[{cx:32,cy:0}],[{cx:1.5,cy:0}],[{cx:1,cy:1,realm:'demo-realm-2'}],null])
   await assert.rejects(call('alpha','getViewportSectors',{sectors}),err('INVALID_SECTOR','invalid-argument'));
 await assert.rejects(call('alpha','getViewportSectors',{sectors:keys,realm:'demo-realm-2'}),err('INVALID_FIELDS','invalid-argument'));
 await assert.rejects(call(null,'getViewportSectors',{sectors:keys}),err('AUTH_REQUIRED','unauthenticated'));
 assert.throws(()=>V.viewportBatch(Array(4).fill(keys[0])),/INVALID_SECTOR/);
 console.log('PASS 128: malformed, repeated, oversized, foreign realm and anonymous queries rejected.');
 const app=path.resolve(__dirname,'../../../app/src/debug/java/com/zeekoltd/breakthethrones');
 const s=fs.readFileSync(path.join(app,'SharedAllianceActivity.kt'),'utf8');
 const reader=fs.readFileSync(path.join(app,'SharedSectorMap.kt'),'utf8').split('internal class WorldDisplayReader')[1];
 const viewport=s.slice(s.indexOf('private fun updateViewport()'),s.indexOf('private fun reconcileWorldDisplay'));
 assert(viewport.includes('viewportReader.execute')&&!viewport.includes('worker.execute')&&!viewport.includes('connection()'));
 assert(viewport.includes('viewportGeneration!=generation')&&viewport.includes('world!==anchor')&&viewport.includes('currentUser?.uid'));
 assert(viewport.includes('viewportReads.batch')&&viewport.includes('WorldDisplayResult.Reconcile'));
 assert(reader.includes('transport.call("getViewportSectors"')&&reader.includes('call("getSectorTraffic"')&&reader.includes('getSector"'));
 assert(!reader.includes('ChamberStrategyGateway')&&!reader.includes('gameAction')&&!reader.includes('previewGameAction'));
 assert(s.includes('g.worldTile(x,y)')&&s.includes('it.getLong("playerRevision")!=rev'));
 assert(!s.includes('options.add(t("تحديث القطاع الحالي"'));
 console.log('PASS 128: independent network lane, generation and UID fence, old-server fallback, fresh tile authority (source checks; Android compilation separate).');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
