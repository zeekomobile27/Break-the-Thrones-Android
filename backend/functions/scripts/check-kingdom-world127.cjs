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
 const E=require('../lib/engine'),C=require('../lib/cityMarch'),R=require('../lib/rallies'),S=require('../lib/reinforcements'),T=require('../lib/worldTraffic'),V=require('../lib/worldSector');
 const realm='demo-realm-1',root='demoRealms/'+realm,player=u=>'demoPlayers/'+u;
 const owner=(x,y,ro=root)=>ro+'/cityOwners/'+w.tileKey(x,y);
 const cell=(x,y,ro=root)=>ro+'/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
 const visual=(x,y)=>root+'/cityVisuals/'+w.tileKey(x,y);
 for(const [uid,x,y] of [['alpha',10,10],['beta',980,980],['observer',20,20]]){
  await call(uid,'syncState');await call(uid,'joinWorld');
  const s=clone(docs.get(player(uid))),h=s.home;
  assert.equal(h.realm,realm);docs.delete(cell(h.x,h.y));docs.delete(owner(h.x,h.y));docs.delete(visual(h.x,h.y));
  s.home={realm,x,y};for(const k of Object.keys(s.buildings))s.buildings[k]=15;
  s.resources={wheat:1e7,iron:1e7,gold:1e7};s.troops['INFANTRY:1']={available:1500,wounded:0};
  s.formations={'1':{hero:1,units:{'INFANTRY:1':500}}};
  docs.set(player(uid),s);docs.set(cell(x,y),{x,y,kind:'CASTLE'});docs.set(owner(x,y),{uid});await call(uid,'syncState');
 }
 docs.set(owner(50,60,'demoRealms/demo-realm-2'),{uid:'other-kingdom'});docs.set(cell(50,60,'demoRealms/demo-realm-2'),{x:50,y:60,kind:'CASTLE'});
 const before=clone([...docs]);
 const dir=await call('alpha','getKingdomCastles',{after:null}),dir2=await call('beta','getKingdomCastles',{after:null});
 assert.deepEqual(dir.castles,dir2.castles);assert.equal(dir.castles.length,3);
 assert.deepEqual(dir.home,{x:10,y:10});assert.deepEqual(dir2.home,{x:980,y:980});
 assert(dir.castles.some(c=>c.x===980&&c.y===980));assert(!dir.castles.some(c=>c.x===50&&c.y===60));
 assert(dir.castles.every(c=>Object.keys(c).sort().join(',')==='kind,x,y'));
 assert.deepEqual([...docs],before);
 await assert.rejects(call(null,'getKingdomCastles',{after:null}),err('AUTH_REQUIRED','unauthenticated'));
 await assert.rejects(call('alpha','getKingdomCastles',{after:null,realm:'demo-realm-2'}),err('INVALID_FIELDS','invalid-argument'));
 await assert.rejects(call('alpha','getKingdomCastles',{after:'1000_0'}),err('INVALID_SECTOR','invalid-argument'));
 // Canonical pagination with no private UID values. Owner records alone cannot manufacture a castle.
 const added=[];
 for(let y=100;y<300&&added.length<105;y++){
  const x=100;if(w.reserved(x,y))continue;const id=w.tileKey(x,y);
  docs.set(owner(x,y),{uid:'private-'+id});docs.set(cell(x,y),{x,y,kind:'CASTLE'});added.push([x,y]);
 }
 const page=await call('alpha','getKingdomCastles',{after:null});assert.equal(page.castles.length,100);assert(page.nextCursor);
 const rest=await call('alpha','getKingdomCastles',{after:page.nextCursor});assert.equal(rest.nextCursor,null);assert.equal(page.castles.length+rest.castles.length,108);
 assert(!JSON.stringify([page,rest]).includes('private-'));assert.equal(new Set([...page.castles,...rest.castles].map(c=>w.tileKey(c.x,c.y))).size,108);
 docs.delete(cell(added[0][0],added[0][1]));await assert.rejects(call('alpha','getKingdomCastles',{after:null}),err('WORLD_CELL_INTEGRITY','failed-precondition'));
 for(const [x,y] of added){docs.delete(owner(x,y));docs.delete(cell(x,y));}
 console.log('PASS 127: actual callable, two independent viewers, cross-kingdom exclusion, bounded pagination, no private identity, forged cursor/realm and orphan rejection.');
 // Same kingdom far attack, one receipt and one long-route record rather than a sector write fanout.
 const a=await call('alpha','syncState'),tile=await call('alpha','getWorldTile',{x:980,y:980});
 const q=tile.attackOptions[0];assert(q.eligible,JSON.stringify(q));assert.equal(q.distance,970);
 assert.equal(q.durationMs,C.marchDuration({x:10,y:10},{x:980,y:980},q.speed));
 const action={type:'START_CITY_MARCH',x:980,y:980,slot:1,targetToken:tile.cityTarget.token};
 const req={operationId:randomUUID(),expectedRevision:a.state.revision,action};
 const responses=await Promise.all(Array.from({length:6},()=>call('alpha','gameAction',req)));
 assert.equal(responses.filter(r=>!r.replayed).length,1);
 const duty=docs.get(player('alpha')).cityMarch;
 assert.equal(duty.arriveAtMs,clock+q.durationMs);assert.equal(docs.get(player('alpha')).troops['INFANTRY:1'].available,1000);
 assert.equal([...docs.keys()].filter(k=>k.startsWith(root+'/longTraffic/')).length,1);
 assert.equal([...docs.keys()].filter(k=>k.includes('/traffic/')).length,0);
 const traffic=await call('observer','getSectorTraffic',{cx:0,cy:0});assert.equal(traffic.sightings.length,1);
 assert.equal((await call('observer','getSectorTraffic',{cx:26,cy:1})).sightings.length,0);
 assert.equal((await call('alpha','getSectorTraffic',{cx:0,cy:0})).sightings.length,0);
 clock+=60000;
 const synced=await call('alpha','syncState');await game('alpha',synced,{type:'RECALL_CITY_MARCH',marchId:duty.id});
 const back=docs.get(player('alpha')).cityMarch;assert(back.returnAtMs>clock);
 clock=back.returnAtMs;await call('alpha','syncState');assert.equal(docs.get(player('alpha')).troops['INFANTRY:1'].available,1500);
 // Expired display records are cleaned even if the owning city has already settled.
 await api.internalWorldMaintenance.runVisibleRouteCleanup(realm);
 assert.equal([...docs.keys()].filter(k=>k.startsWith(root+'/longTraffic/')).length,0);
 console.log('PASS 127: long authoritative attack, idempotent launch, real distance and time, anonymous long-route sighting, recall, troop conservation and cleanup.');
 // All military travel shares the kingdom bounds; cross-kingdom, shield and diplomacy checks survive.
 function fixture(x,y,realm='demo-realm-1'){
  const s=E.initialState(clock);s.home={realm,x,y};s.buildings.CASTLE=15;s.buildings.ROYAL_CAMP=15;
  s.resources={wheat:1e7,iron:1e7,gold:1e7};s.troops['INFANTRY:1']={available:1000,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':500}}};return s;
 }
 const far=fixture(999,998),src=fixture(0,0),foreign=fixture(999,998,'demo-realm-2');
 assert(C.marchQuote(src,far,1,clock,false).eligible);
 assert(R.rallyQuote(src,far.home,1,clock,null).eligible);
 assert(!R.targetBlockers(src,far,clock,false).length);
 assert(S.supportQuote(src,far,1,clock,true,true).eligible);
 assert(C.marchQuote(src,foreign,1,clock,false).blockers.includes('MARCH_TARGET_UNAVAILABLE'));
 assert(R.targetBlockers(src,foreign,clock,false).includes('MARCH_TARGET_UNAVAILABLE'));
 assert(S.supportQuote(src,foreign,1,clock,true,true).blockers.includes('SUPPORT_TARGET'));
 assert(C.marchQuote(src,far,1,clock,true).blockers.includes('MARCH_PACT_OR_ALLY'));
 far.shieldUntilMs=clock+1000;assert(C.marchQuote(src,far,1,clock,false).blockers.includes('MARCH_SHIELDED'));
 // The deployed short-journey key uses the original 120-cell maximum and is unchanged.
 const short={version:1,realm,kind:'CITY',id:'a'.repeat(64),from:{x:10,y:10},to:{x:30,y:30},departMs:clock,leg:'OUTBOUND',anchorMs:clock,progressPpm:0,endMs:clock+C.marchDuration({x:10,y:10},{x:30,y:30})};
 const oldKey=String(clock+2*(60000+120*6000)).padStart(16,'0')+'_CITY_'+short.id+'_10_10';
 assert.equal(T.routeKey(short),oldKey);assert(T.readRoute(short,realm,T.cleanupKey(short),true));
 const long={...short,version:2,to:{x:980,y:980},endMs:clock+C.marchDuration(short.from,{x:980,y:980})};
 assert(T.readRoute(long,realm,T.cleanupKey(long),true));assert(!T.readRoute({...long,version:1},realm,T.cleanupKey(long),true));
 console.log('PASS 127: world-edge military quotes; cross-kingdom, shield and pact still enforced; deployed short route keys remain compatible.');
 const main=path.resolve(__dirname,'../../../app/src/main/java/com/zeekoltd/breakthethrones'),shared=fs.readFileSync(path.resolve(__dirname,'../../../app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt'),'utf8');
 const entry=fs.readFileSync(path.join(main,'LiveEntryActivity.kt'),'utf8'),city=fs.readFileSync(path.join(main,'OfflineStrategyActivity.kt'),'utf8');
 assert(!entry.includes('LiveCallableTransport(applicationContext).open()')&&!entry.includes('loadingCard'));
 assert(entry.includes('PreviewCityRoute("P",false).city(this)')&&city.includes('client.openProfile()')&&city.includes('client.sync()'));
 assert(shared.includes('castleReader.execute')&&shared.includes('transport.call("getKingdomCastles"')&&shared.includes('mergeKingdomMapSites(pages.flatMap'));
 assert(shared.includes('showKingdomCastles(current)')&&!shared.includes('options.add(t("حدود الأقاليم"'));
 assert(shared.includes('g.worldTile(x,y)')&&shared.includes('it.getLong("playerRevision")!=rev'));
 console.log('PASS 127: one city loading surface, separate display read lane, realm-wide castle discovery, fresh authoritative tile inspection (source checks).');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
