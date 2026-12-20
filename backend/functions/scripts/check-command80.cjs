// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let lastTrafficRead=0,queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 if(p.endsWith("/traffic"))lastTrafficRead=rows.length;queryReads+=rows.length;return {docs:rows,size:rows.length};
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
(async()=>{
 const {corpsCommandView,commandReports}=require('../lib/corpsCommand');
 const users=['leader','target','watcher'],homes=[400,500,470];
 const raw=u=>docs.get(player(u)),sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a),tile=(u,x,y=520)=>call(u,'getWorldTile',{x,y});
 const registry=r=>r.derived.military.command;
 function consistency(result){
  const m=result.derived.military,c=m.command;
  assert.equal(c.observedAtMs,result.serverTimeMs);
  assert.equal(c.away,m.totals.away);assert.equal(c.stationed,m.totals.stationed);
  assert.equal(c.duties.reduce((n,d)=>n+(d.kind==='GARRISON'?0:d.unitCount),0),m.totals.away);
  assert.equal(c.duties.reduce((n,d)=>n+(d.kind==='GARRISON'?d.unitCount:0),0),m.totals.stationed);
  assert.deepEqual(c.slots.map(s=>s.slot),[1,2,3]);return c;
 }
 for(const [i,u] of users.entries()){
  await sync(u);await call(u,'joinWorld');const s=clone(raw(u)),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;
  s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  s.troops['INFANTRY:1']={available:1200,wounded:15};s.troops['CAVALRY:1']={available:600,wounded:0};s.troops['ARCHER:1']={available:500,wounded:0};
  s.formations={};s.heroes['2'].unlocked=true;s.heroes['2'].stars=1;
  docs.set(player(u),s);consistency(await sync(u));
 }
 const group={type:'SET_CORPS_GROUP',reserve:25,plans:{
  '1':{'INFANTRY:1':300,'CAVALRY:1':150},'2':{'INFANTRY:1':300,'CAVALRY:1':150},'3':{'INFANTRY:1':300,'CAVALRY:1':150}}};
 const base=await sync('watcher'),unchanged=clone([...docs]);
 const batch={operationId:randomUUID(),expectedRevision:base.state.revision,action:group};
 const offer=await call('watcher','previewGameAction',{expectedRevision:batch.expectedRevision,action:group});
 assert.deepEqual(offer.corpsGroup.map(x=>x.after.count),[450,450,450]);
 for(const [action,reason] of [
  [{...group,reserve:-1},'INVALID_FORMATION'],[{...group,reserve:99},'INVALID_FORMATION'],
  [{...group,plans:{1:group.plans[1]}},'INVALID_FORMATION'],
  [{...group,plans:{1:group.plans[1],4:group.plans[2]}},'INVALID_FORMATION'],
  [{...group,plans:{...group.plans,3:{}}},'INVALID_FORMATION'],
  [{...group,plans:{...group.plans,3:{'ARCHER:2':-1}}},'INVALID_FORMATION'],
  [{...group,plans:{...group.plans,3:{'INFANTRY:1':301}}},'RESERVE_TOO_LOW'],
  [{...group,plans:{...group.plans,3:{'INFANTRY:1':601}}},'NOT_ENOUGH_AVAILABLE'],
  [{...group,plans:{...group.plans,3:{'ARCHER:1':3001}}},'FORMATION_CAPACITY'],
  [{...group,hero:1},'INVALID_ACTION_FIELDS']
 ])await assert.rejects(call('watcher','gameAction',{...batch,operationId:randomUUID(),action}),err(reason));
 assert.deepEqual([...docs],unchanged);
 const saves=await Promise.all(Array.from({length:20},()=>call('watcher','gameAction',batch)));
 assert.equal(saves.filter(x=>!x.replayed).length,1);
 const drawn=raw('watcher');
 assert.deepEqual(drawn.troops,base.state.troops);assert.deepEqual(drawn.resources,base.state.resources);
 for(const slot of ['1','2','3'])assert.deepEqual(drawn.formations[slot].units,group.plans[slot]);
 await assert.rejects(call('watcher','gameAction',{...batch,operationId:randomUUID()}),err('REVISION_CONFLICT'));
 const pair={type:'SET_CORPS_GROUP',reserve:50,plans:{1:{'ARCHER:1':125},2:{'ARCHER:1':125}}};
 await run('watcher',pair);assert.deepEqual(raw('watcher').formations['3'],drawn.formations['3']);
 console.log('PASS 89 atomic two/three corps, exact reserve, malformed plans, stock conservation, stale revisions and 20 retries');
 const plan={type:'SET_FORMATION_PLAN',slot:1,hero:1,units:{'INFANTRY:1':500,'CAVALRY:1':200,'ARCHER:1':100}};
 const start=await sync('leader'),startDocs=clone([...docs]);
 const req={operationId:randomUUID(),expectedRevision:start.state.revision,action:plan};
 const preview=await call('leader','previewGameAction',{expectedRevision:req.expectedRevision,action:plan});
 assert.deepEqual([...docs],startDocs);assert.deepEqual(preview.balanceDelta,{wheat:0,iron:0,gold:0});
 assert.equal(preview.projected.formations[0].count,800);assert.equal(preview.projected.formations[0].hero,1);
 const comparison=preview.formationComparison;
 assert.equal(comparison.slot,1);assert.equal(comparison.before.count,0);assert.equal(comparison.after.count,800);
 assert(comparison.after.slowest.length>0);
 const rejects=[
  [{...plan,units:[]},'INVALID_FORMATION'],
  [{...plan,units:{'INFANTRY:1':0}},'INVALID_FORMATION'],
  [{...plan,units:{'INFANTRY:1':1.5}},'INVALID_FORMATION'],
  [{...plan,units:{'INFANTRY:1':-10}},'INVALID_FORMATION'],
  [{...plan,units:{'SIEGE:1':10}},'INVALID_FORMATION'],
  [{...plan,units:{'INFANTRY:11':10}},'INVALID_FORMATION'],
  [{...plan,units:JSON.parse('{"__proto__":1}')},'INVALID_FORMATION'],
  [{...plan,units:{'INFANTRY:1':10001}},'INVALID_FORMATION'],
  [{...plan,hero:10},'HERO_REQUIREMENTS'],
  [{...plan,units:{'INFANTRY:1':1201}},'NOT_ENOUGH_AVAILABLE'],
  [{...plan,units:{'INFANTRY:1':2500,'CAVALRY:1':2500}},'FORMATION_CAPACITY'],
  [{...plan,approved:true},'INVALID_ACTION_FIELDS']
 ];
 for(const [action,reason] of rejects)
  await assert.rejects(call('leader','previewGameAction',{expectedRevision:req.expectedRevision,action}),err(reason));
 assert.deepEqual([...docs],startDocs);
 const results=await Promise.all(Array.from({length:20},()=>call('leader','gameAction',req)));
 assert.equal(results.filter(x=>!x.replayed).length,1);
 const committed=(await sync('leader')).derived.military.warCorps.corps[0];
 for(const key of ['attackScore','fieldDefenseScore','health','load','speed','count'])assert.equal(comparison.after[key],committed[key]);
 assert.deepEqual(comparison.after.slowest,committed.rows.filter(r=>r.speed===committed.speed).map(r=>r.key));
 assert.equal(comparison.after.attackBonus,committed.doctrine.attackBonus);
 assert.equal(comparison.after.defenseBonus,committed.doctrine.defenseBonus);
 console.log('PASS 88 private tactical comparison matches committed corps, slowest tiers, field scores, capacity and doctrine');
 assert.deepEqual(raw('leader').formations['1'],{hero:1,units:plan.units});
 assert.deepEqual(raw('leader').troops,start.state.troops);assert.deepEqual(raw('leader').resources,start.state.resources);
 await assert.rejects(call('leader','gameAction',{...req,operationId:randomUUID()}),err('REVISION_CONFLICT'));
 await assert.rejects(call('leader','gameAction',{...req,action:{...plan,hero:2}}),e=>/OPERATION|RECEIPT|CONFLICT/.test(e.message));
 console.log('PASS 80 atomic full formation: immutable preview, strict 12 invalid inputs, 20 concurrent receipt replays, zero stock or resource reservation, stale revision and changed receipt rejected');
 // Different presets may name the same hero; dispatch locks only the actual committed hero.
 await run('leader',{type:'SET_FORMATION_PLAN',slot:2,hero:1,units:{'ARCHER:1':200}});
 await assert.rejects(run('leader',pair),err('DUPLICATE_COMMANDER'));
 const target=await tile('leader',500);
 const launched=await run('leader',{type:'START_CITY_MARCH',x:500,y:520,slot:1,targetToken:target.cityTarget.token});
 let c=consistency(launched);
 assert.equal(c.duties.length,1);assert.equal(c.duties[0].phase,'OUTBOUND');assert.equal(c.duties[0].unitCount,800);
 assert.equal(c.duties[0].pendingWounded,0);assert.deepEqual(c.duties[0].position,{x:400,y:520});
 assert.equal(c.slots[0].editLocked,true);assert.equal(c.slots[1].heroCommittedSlot,1);assert.equal(c.slots[1].editLocked,false);
 const def=consistency(await sync('target'));assert.equal(def.duties[0].role,'DEFENDER');assert.equal(def.duties[0].slot,0);assert.equal(def.duties[0].unitCount,0);assert.equal(def.duties[0].phase,'DEFENDING');
 assert.equal(consistency(await sync('watcher')).duties.length,0);
 for(const action of [pair,plan,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:1},{type:'SET_FORMATION_HERO',slot:1,hero:2},{type:'CLEAR_FORMATION',slot:1}])
  await assert.rejects(run('leader',action),err('FORMATION_OR_HERO_AWAY'));
 await run('leader',{type:'SET_FORMATION_PLAN',slot:2,hero:2,units:{'ARCHER:1':200}});
 c=consistency(await sync('leader'));assert.equal(c.slots[1].heroCommittedSlot,null);
 const duty=raw('leader').cityMarch;clock=duty.departAtMs+Math.floor((duty.arriveAtMs-duty.departAtMs)/2);
 c=consistency(await sync('leader'));assert(c.duties[0].position.x>400&&c.duties[0].position.x<500);
 const recalled=await run('leader',{type:'RECALL_CITY_MARCH',marchId:duty.id});
 c=consistency(recalled);assert.equal(c.duties[0].phase,'RETURNING');assert.equal(c.duties[0].unitCount,800);
 assert.equal(c.reports[0].status,'RECALLED');assert.equal(c.reports[0].id,duty.id);
 clock=raw('leader').cityMarch.returnAtMs;c=consistency(await sync('leader'));assert.equal(c.duties.length,0);assert(!c.slots[0].editLocked);
 assert.equal(raw('leader').troops['INFANTRY:1'].available,1200);
 console.log('PASS 80 command registry: exact private city corps, zero-unit defense warning, shared hero conflict, both legacy and atomic edits reject in-flight slot, return and report release');
 // Standing garrison, then release; royal journey locks template but doesn't invent geographic position.
 await run('leader',{type:'STATION_CITY_GARRISON',slot:1});
 c=consistency(await sync('leader'));assert.equal(c.stationed,800);assert.equal(c.away,0);assert.equal(c.duties[0].kind,'GARRISON');assert.equal(c.duties[0].deadlineMs,null);
 await assert.rejects(run('leader',plan),err('FORMATION_OR_HERO_AWAY'));
 await run('leader',{type:'RELEASE_CITY_GARRISON'});
 const j=await run('leader',{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});
 c=consistency(j);assert.equal(c.duties[0].kind,'JOURNEY');assert.equal(c.duties[0].position,null);
 await assert.rejects(run('leader',{type:'CLEAR_FORMATION',slot:1}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('leader',plan),err('FORMATION_OR_HERO_AWAY'));
 clock=j.state.adventures.active[0].endsAtMs;c=consistency(await sync('leader'));assert.equal(c.duties.length,0);assert.equal(c.reports[0].kind,'JOURNEY');assert.equal(c.reports[0].status,'UNCLAIMED');
 console.log('PASS 80 standing garrison and abstract journey: exact camp reconciliation, no false map coordinate, same slot lock and server deadline, unclaimed report does not award anything');
 // Report projection bounded and sorted from read-only canonical archives.
 const before=clone(raw('leader'));const records=commandReports(before);assert.deepEqual(before,raw('leader'));assert(records.every(x=>!Object.hasOwn(x,'reward')));
 const sample=clone(before);sample.cityReports=Array.from({length:40},(_,i)=>({id:'sample'+i,realm:w.REALM,role:'ATTACKER',from:{x:400,y:520},to:{x:500,y:520},outcome:'RECALLED',atMs:clock-i,ownScore:1,otherScore:0,wounded:0,units:1}));
 const view=commandReports(sample);assert.equal(view.length,24);assert(view.every((r,i)=>i===0||view[i-1].atMs>=r.atMs));assert.deepEqual(corpsCommandView(before,clock).reports,records);
 await assert.rejects(call(null,'syncState'),err('AUTH_REQUIRED'));
 console.log('PASS 80 private report archive: bounded 24, deterministic newest-first ordering, no reward claim or opponent identifiers, authentication required');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Date.now=originalNow);
