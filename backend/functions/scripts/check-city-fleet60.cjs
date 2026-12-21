// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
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
(async()=>{
 const C=require('../lib/cityMarch'),W=require('../lib/warProperties');
 const users=['alpha','bravo','charlie','delta','echo','foxtrot'];
 const homes=[500,504,520,512,508,516];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  for(const t of ['INFANTRY','CAVALRY','ARCHER'])s.troops[t+':1']={available:1600,wounded:0};
  for(const h of ['2','3'])s.heroes[h]={...s.heroes['1'],unlocked:true};
  s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}},'2':{hero:2,units:{'CAVALRY:1':1000}},'3':{hero:3,units:{'ARCHER:1':1000}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 const sync=u=>call(u,'syncState'),tile=(u,x)=>call(u,'getWorldTile',{x,y:520}),run=async(u,a)=>game(u,await sync(u),a);
 const start=async(u,x,slot)=>{const q=await tile(u,x);return {type:'START_CITY_MARCH',x,y:520,slot,targetToken:q.cityTarget.token};};
 const a=await sync('alpha'),p=a.derived.power,camp=a.derived.camp.occupied;
 const original=clone(a.state);original.buildings.CASTLE=8;assert.equal(C.outgoingLimit(original),1);original.buildings.CASTLE=12;assert.equal(C.outgoingLimit(original),2);original.buildings.CASTLE=20;original.research.TRAINING=5;assert.equal(C.outgoingLimit(original),2);original.research.TRAINING=6;assert.equal(C.outgoingLimit(original),3);
 const one=await start('alpha',504,1),two=await start('alpha',520,2),three=await start('alpha',512,3);
 const first=await run('alpha',one);const d1=first.state.cityMarch;
 const q=await tile('alpha',520);assert(q.attackOptions[1].eligible);assert(q.attackOptions[0].blockers.includes('FORMATION_OR_HERO_AWAY'));assert.equal(q.attackOptions[1].speed,14);
 const before=clone([...docs]);await call('alpha','previewGameAction',{action:two,expectedRevision:first.state.revision});assert.deepEqual([...docs],before);
 const req={operationId:randomUUID(),expectedRevision:first.state.revision,action:two};const accepted=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',req)));assert.equal(accepted.filter(x=>!x.replayed).length,1);
 const second=await sync('alpha'),d2=second.state.extraCityMarches[0];assert.equal(d2.speed,14);assert.equal(d2.arriveAtMs,clock+C.marchDuration(d2.from,d2.to,14));assert(C.marchDuration(d2.from,d2.to,14)<C.marchDuration(d2.from,d2.to,8));
 const third=await run('alpha',three),d3=third.state.extraCityMarches[1];assert.equal(third.derived.cityWar.activeMarches.length,3);assert.equal(third.derived.cityWar.command.free,0);assert.equal(third.derived.power,p);assert.equal(third.derived.camp.occupied,camp);assert.equal(third.derived.military.totals.away,3000);assert.equal((await call('alpha','getKingdoms')).clearance.work.find(w=>w.kind==='CITY_MARCH').count,3);
 const full=await tile('alpha',516);assert(full.attackOptions[0].blockers.includes('MARCH_FLEET_FULL'));
 await assert.rejects(run('alpha',{type:'CLEAR_FORMATION',slot:2}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('alpha',{type:'ASSIGN_WEAPON',hero:3,weapon:0}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('alpha',{type:'RELOCATE_CITY',x:501,y:521}),err('KINGDOM_ACTIVE_WORK'));
 const corrupted=clone(third.state);corrupted.extraCityMarches[0].hero=1;assert.throws(()=>assertPlayerIntegrity(corrupted),/STATE_INTEGRITY_FAILED/);
 const forged=clone(third.state);forged.extraCityMarches[1].speed=14;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 const noPrimary=clone(third.state);delete noPrimary.cityMarch;assert.throws(()=>assertPlayerIntegrity(noPrimary),/STATE_INTEGRITY_FAILED/);
 console.log('PASS fleet formation limits, three independent reservations, speed, preview immutability, 20 replays, all equipment locks and corrupted state rejection');
 const inbound=await tile('echo',500);assert(inbound.attackOptions[0].eligible,JSON.stringify(inbound.attackOptions[0]));
 const incoming=await run('echo',await start('echo',500,1));const defense=(await sync('alpha')).state.extraCityMarches.find(x=>x.role==='DEFENDER');
 assert(defense);assert.equal(defense.slot,0);assert.deepEqual(defense.units,{});assert.equal((await sync('alpha')).derived.cityWar.activeMarches.length,4);assert.equal((await call('alpha','getKingdoms')).clearance.work.find(w=>w.kind==='CITY_MARCH').count,4);
 const denied=await tile('foxtrot',500);assert(denied.attackOptions[0].blockers.includes('MARCH_PARTY_BUSY'));
 // A later arrival can settle from a remote account before earlier arrivals; ordering and cooldown remain valid.
 clock=Math.max(d1.arriveAtMs,d2.arriveAtMs,d3.arriveAtMs,defense.arriveAtMs);
 await sync('charlie');await sync('bravo');const resolved=await Promise.all(Array.from({length:20},()=>sync('alpha')));
 assert(resolved.every(x=>x.state.cityReports.length===4));const result=resolved.at(-1);
 assert.equal(new Set(result.state.cityReports.map(x=>x.id)).size,4);
 assert.deepEqual(result.state.cityReports.map(x=>x.atMs),result.state.cityReports.map(x=>x.atMs).sort((a,b)=>a-b));
 assert.equal(result.derived.power,p);assert.equal(result.derived.camp.occupied,camp);assert(!C.hasIncoming(result.state));
 const latest=Math.max(...C.cityDuties(result.state).map(t=>t.returnAtMs));clock=latest;const home=await sync('alpha');
 assert.equal(C.cityDuties(home.state).length,0);assert.equal(home.state.extraCityMarches,undefined);assert.equal(home.derived.camp.occupied,camp);assert.equal(home.derived.power,p);
 for(const t of ['INFANTRY','CAVALRY','ARCHER']){const x=home.state.troops[t+':1'];assert.equal(x.available+x.wounded,1600);}
 for(const uid of users.slice(1,5))assert.equal((await sync(uid)).state.cityReports.length,1);
 console.log('PASS inbound defense during outbound fleet, no duplicate incoming, out-of-order settlement, 20 sync retries, four reports and complete troop conservation');
 // Start two further independent marches, recall the secondary by id, and ensure primary remains active.
 clock+=24*3600000;const r1=await run('alpha',await start('alpha',504,1)),r2=await run('alpha',await start('alpha',520,2));
 const id1=r1.state.cityMarch.id,id2=r2.state.extraCityMarches[0].id;clock+=1000;
 const cancel=await run('alpha',{type:'RECALL_CITY_MARCH',marchId:id2});
 assert.equal(cancel.state.cityMarch.id,id1);assert.equal(cancel.state.cityMarch.returnAtMs,null);assert(C.cityDuty(cancel.state,id2).returnAtMs>clock);assert.equal(cancel.fieldAction.march.id,id2);
 assert.equal(cancel.state.cityReports.find(r=>r.id===id2).outcome,'RECALLED');assert.equal((await sync('charlie')).state.cityMarch,undefined);
 const legacy=clone(r1.state.cityMarch);delete legacy.speed;const record=clone(docs.get(root1+'/cityMarches/'+id1));delete record.speed;C.checkMarchRecord(record,id1);
 const legacyPlayer=clone(r1.state);legacyPlayer.cityMarch=legacy;assertPlayerIntegrity(legacyPlayer);
 console.log('PASS nonprimary recall, exact selected id, untouched primary and backward-compatible legacy records');
 // The internal worker uses only a bounded, sorted deadline queue and may settle without any account sync.
 const runBatch=api.internalCityMaintenance.runCityDeadlineBatch;
 assert.equal(typeof api.runCityDeadlineBatch,'undefined');
 assert.equal(typeof api.internalCityMaintenance,'object');
 const queued=root1+'/cityMarchDeadlines/';
 const aTask=docs.get(queued+id1),bTask=docs.get(queued+id2);
 assert.equal(aTask.phase,'ARRIVAL');assert.equal(bTask.phase,'RETURN');
 await assert.rejects(runBatch(w.REALM,21),err('MARCH_DEADLINE_INVALID_BATCH'));
 assert.equal((await runBatch(w.REALM)).examined>=0,true);
 clock=aTask.dueAtMs;
 const sweeps=await Promise.all(Array.from({length:15},()=>runBatch(w.REALM,20)));
 assert.equal(sweeps.reduce((n,x)=>n+x.arrivals,0),1);
 const after=docs.get(player('alpha'));assert(after.cityReports.some(x=>x.id===id1));assert.equal(after.cityReports.filter(x=>x.id===id1).length,1);
 assert.equal(docs.get(queued+id1).phase,'RETURN');
 clock=Math.max(docs.get(queued+id1).dueAtMs,bTask.dueAtMs);
 const returns=await Promise.all(Array.from({length:8},()=>runBatch(w.REALM)));
 assert.equal(returns.reduce((n,x)=>n+x.returns,0)>=1,true);
 assert(!docs.has(queued+id1));assert(!docs.has(queued+id2));assert(!C.cityDuties(docs.get(player('alpha'))).length);
 assert.equal((await runBatch('demo-realm-2')).examined,0);
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(runBatch(w.REALM),err('DEMO_ONLY'));
 console.log('PASS private queued arrival and return, bounded batch, 15 overlapping workers, no player synchronization, cross-realm isolation and production guard');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
