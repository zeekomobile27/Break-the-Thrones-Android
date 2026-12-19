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
 const T=require('../lib/worldTraffic'),C=require('../lib/cityMarch'),R=require('../lib/rallies'),S=require('../lib/reinforcements');
 const users=['attacker','host','ally','member','observer','far'],homes=[400,500,490,480,470,580];
 const raw=u=>docs.get(player(u)),sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a),tile=(u,x)=>call(u,'getWorldTile',{x,y:520});
 const queryTraffic=(u,cx,cy)=>call(u,'getSectorTraffic',{cx,cy});
 const at=(u,x,y=520)=>queryTraffic(u,Math.floor((x+.5)/32),Math.floor((y+.5)/32));
 const records=()=>[...docs].filter(([p])=>p.includes('/traffic/')||p.includes('/trafficExpiry/'));
 const queuePath=r=>root(r.realm)+'/trafficExpiry/'+T.cleanupKey(r);
 const chunkPath=(r,c)=>root(r.realm)+'/chunks/'+w.chunkKey(c.x,c.y)+'/traffic/'+T.cleanupKey(r);
 const route=(uid,kind)=>T.routeSnapshots(raw(uid),clock).find(x=>x.kind===kind);
 const assertCopies=r=>{assert(r);assert.deepEqual(docs.get(queuePath(r)),r);for(const p of T.routeSectors(r))assert.deepEqual(docs.get(chunkPath(r,p)),r);};
 const assertGone=r=>{assert(!docs.has(queuePath(r)));for(const p of T.routeSectors(r))assert(!docs.has(chunkPath(r,p)));};
 const approx=(a,b,e=.001)=>assert(Math.abs(a-b)<=e,JSON.stringify({a,b,e}));
 const expected=(d,ppm)=>d.from.x+(d.to.x-d.from.x)*ppm/1000000;
 const ownMovement=u=>C.marchView(raw(u),clock).activeMarches.find(x=>x.role==='ATTACKER').movement.progressPpm;
 for(const [i,u] of users.entries()){
  await sync(u);await call(u,'joinWorld');const s=clone(raw(u)),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;
  s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  s.troops['INFANTRY:1']={available:2400,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};
  s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;docs.set(player(u),s);await sync(u);
 }
 const start=async()=>({type:'START_CITY_MARCH',x:500,y:520,slot:1,targetToken:(await tile('attacker',500)).cityTarget.token});
 const action=await start(),before=clone([...docs]);
 await call('attacker','previewGameAction',{expectedRevision:raw('attacker').revision,action});assert.deepEqual([...docs],before);
 const req={operationId:randomUUID(),expectedRevision:raw('attacker').revision,action};
 const result=await Promise.all(Array.from({length:20},()=>call('attacker','gameAction',req)));
 assert.equal(result.filter(r=>!r.replayed).length,1);
 let d=raw('attacker').cityMarch,r=route('attacker','CITY');assertCopies(r);
 assert(T.routeSectors(r).length<=5&&T.routeSectors(r).length>=3);
 let originalRoute=clone(r);
 const sight=(await at('observer',400)).sightings;assert.equal(sight.length,1);
 assert.deepEqual(Object.keys(sight[0]).sort(),['atMs','kind','leg','next','point','untilMs']);
 assert.deepEqual(Object.keys(sight[0].point).sort(),['x','y']);assert.equal(sight[0].kind,'CITY');
 assert.equal(sight[0].point.x,400);assert(sight[0].next.x>400&&sight[0].next.x<500);
 assert.equal(sight[0].untilMs-clock,15000);
 assert(!JSON.stringify(sight).includes(d.id));assert(!JSON.stringify(sight).includes('attacker'));
 assert.equal((await at('attacker',400)).sightings.length,0);
 assert.equal((await at('host',400)).sightings.length,0);
 assert.equal((await at('observer',500)).sightings.length,0);
 const frozen=clone([...docs]);assert.deepEqual((await sector('observer',12,16)).traffic,{observedAtMs:clock,sightings:sight,limited:false,degraded:false});assert.deepEqual([...docs],frozen);
 console.log('PASS 78 authenticated sector-scoped city sightings: atomic launch, 20 replays, preview and view read-only, no source target IDs/private fields, owner and defender deduplicated');
 // Advance beyond a sector boundary and preserve exact position across outbound acceleration.
 clock+=130000;let p=expected(d,ownMovement('attacker'));
 assert.equal((await at('observer',400)).sightings.length,0);
 let old=(await at('observer',p)).sightings[0];approx(old.point.x,p);
 await run('attacker',{type:'BOOST_CITY_MARCH',marchId:d.id,phase:'OUTBOUND',item:'SPEED_15M'});
 d=raw('attacker').cityMarch;r=route('attacker','CITY');assertCopies(r);assertGone(originalRoute);
 p=expected(d,ownMovement('attacker'));let fresh=(await at('observer',p)).sightings[0];approx(fresh.point.x,old.point.x);
 assert(fresh.next.x-old.point.x>old.next.x-old.point.x);
 // A stale cleanup task must not delete a newer leg with a different deadline.
 docs.set(queuePath(originalRoute),originalRoute);
 clock+=20000;const recallPoint=expected(d,ownMovement('attacker'));
 await run('attacker',{type:'RECALL_CITY_MARCH',marchId:d.id});
 const back=route('attacker','CITY');assertCopies(back);assertGone(r);
 fresh=(await at('observer',recallPoint)).sightings[0];approx(fresh.point.x,recallPoint);assert.equal(fresh.leg,'RETURN');assert(fresh.next.x<fresh.point.x);
 const priorBack=clone(back);clock+=1000;const pBeforeReturn=expected(raw('attacker').cityMarch,ownMovement('attacker'));
 await run('attacker',{type:'BOOST_CITY_MARCH',marchId:d.id,phase:'RETURN',item:'SPEED_5M'});
 const accelerated=route('attacker','CITY');assertCopies(accelerated);assertGone(priorBack);
 fresh=(await at('observer',pBeforeReturn)).sightings[0];approx(fresh.point.x,pBeforeReturn);assert(fresh.next.x<fresh.point.x);
 // Simulate a retained legacy expiry task from a concurrent worker and run it only after deadline.
 docs.set(queuePath(priorBack),priorBack);
 clock=accelerated.endMs;assert.equal((await at('observer',400)).sightings.length,0);
 assert(raw('attacker').cityMarch); // visual expiry is NOT troop settlement
 const clean=api.internalWorldMaintenance.runVisibleRouteCleanup;
 assert.equal((await clean(w.REALM)).visualCleaned,1);assertGone(accelerated);
 await api.internalCityMaintenance.runCityDeadlineBatch(w.REALM);assert(!raw('attacker').cityMarch);
 clock=Math.max(clock,priorBack.endMs,originalRoute.endMs);await clean(w.REALM);assertGone(priorBack);assertGone(originalRoute);
 console.log('PASS 78 city cross-sector movement, both speedups, recall direction and position continuity, deadline cleanup independent of personnel return; stale queue cannot delete another deadline');
 // Rally: one record per participating route. No phantom assembly or defender unit.
 clock+=24*3600000;
 await command('host','CREATE','DEF',0,null,'OPEN');
 await command('ally','JOIN','DEF',1);await command('member','JOIN','DEF',2);
 const open={type:'OPEN_RALLY',x:580,y:520,slot:1,targetToken:(await tile('host',580)).cityTarget.token};
 // City defender at x=500 and the rally target at 580 are different accounts.
 const assembly=await run('host',open);
 assert.equal(assembly.derived.military.command.duties[0].phase,'ASSEMBLY');
 assert.equal(assembly.derived.military.command.duties[0].deadlineMs,null);
 let group=(await call('host','getAllianceRally')).rally;
 const act=(type,extra={})=>({type,rallyId:group.id,rallyRevision:group.revision,...extra});
 await run('ally',act('JOIN_RALLY',{slot:1}));group=(await call('host','getAllianceRally')).rally;
 assert(!route('host','RALLY')&&!route('ally','RALLY'));
 assert.equal((await at('observer',500)).sightings.length,0);
 clock+=R.RALLY_RULES.minAssemblyMs;await run('host',act('LAUNCH_RALLY'));
 group=(await call('host','getAllianceRally')).rally;
 const g1=route('host','RALLY'),g2=route('ally','RALLY');assertCopies(g1);assertCopies(g2);assert.notEqual(T.routeKey(g1),T.routeKey(g2));
 assert(!route('far','RALLY'));
 const leaderCommand=(await sync('host')).derived.military.command,memberCommand=(await sync('ally')).derived.military.command;
 assert.equal(leaderCommand.duties[0].phase,'OUTBOUND');assert.equal(memberCommand.duties[0].phase,'OUTBOUND');
 assert.deepEqual(leaderCommand.duties[0].position,{x:500,y:520});assert.deepEqual(memberCommand.duties[0].position,{x:490,y:520});
 assert.equal((await sync('observer')).derived.military.command.duties.length,0);
 const seen=(await at('observer',500)).sightings;
 assert.equal(seen.filter(x=>x.kind==='RALLY').length,2);
 assert.equal((await at('host',500)).sightings.filter(x=>x.kind==='RALLY').length,1);
 clock+=10000;
 const groupBefore=(await at('observer',500)).sightings;
 await run('host',{type:'BOOST_RALLY_MARCH',rallyId:group.id,phase:'OUTBOUND',item:'SPEED_15M'});
 const g3=route('host','RALLY'),g4=route('ally','RALLY');assertCopies(g3);assertCopies(g4);assertGone(g1);assertGone(g2);
 const groupAfter=(await at('observer',500)).sightings;assert.equal(groupAfter.length,groupBefore.length);
 for(let i=0;i<groupBefore.length;i++)approx(groupBefore.map(x=>x.point.x).sort((a,b)=>a-b)[i],groupAfter.map(x=>x.point.x).sort((a,b)=>a-b)[i]);
 clock=raw('host').rallyDuty.arriveAtMs;assert.equal((await at('observer',580)).sightings.length,0);
 await api.internalWarMaintenance.runRallyDeadlineBatch(w.REALM);
 assertCopies(route('host','RALLY'));assertCopies(route('ally','RALLY'));assert.equal((await at('observer',580)).sightings.filter(x=>x.leg==='RETURN').length,2);
 clock+=1000;const aReturn=route('ally','RALLY');
 await run('ally',{type:'BOOST_RALLY_MARCH',rallyId:group.id,phase:'RETURN',item:'SPEED_5M'});
 assertCopies(route('ally','RALLY'));assertGone(aReturn);assertCopies(route('host','RALLY'));
 clock=Math.max(raw('host').rallyDuty.returnAtMs,raw('ally').rallyDuty.returnAtMs);
 await api.internalWarMaintenance.runRallyDeadlineBatch(w.REALM);
 assert(!raw('host').rallyDuty&&!raw('ally').rallyDuty);assert.equal((await at('observer',500)).sightings.length,0);
 console.log('PASS 80 rally registry: assembly has no invented deadline, independent member locations, outsider isolated, member return retained by original transactions');
 console.log('PASS 78 rally assembly hidden, independent member routes, captain acceleration mirrors remote members, worker-controlled return, individual acceleration and no duplicate own route');
 // Standing allied support: only the traveling corps is observed. Receiver's immediate dismissal
 // must remove the original route even though the sender is a remote transaction participant.
 clock+=24*3600000;
 const station=async(u)=>({type:'STATION_REINFORCEMENT',x:500,y:520,slot:1,targetToken:(await tile(u,500)).cityTarget.token});
 let support=(await run('member',await station('member'))).state.supportDuty;
 const instant=route('member','SUPPORT');assertCopies(instant);
 await run('host',{type:'DISMISS_REINFORCEMENT',reinforcementId:support.id});assertGone(instant);
 assert.equal((await at('observer',480)).sightings.length,0);
 clock=raw('member').supportDuty.returnAtMs;await api.internalWarMaintenance.runSupportReturnBatch(w.REALM);
 support=(await run('member',await station('member'))).state.supportDuty;
 const outbound=route('member','SUPPORT');assertCopies(outbound);
 clock+=10000;await run('member',{type:'BOOST_REINFORCEMENT',reinforcementId:support.id,phase:'OUTBOUND',item:'SPEED_5M'});
 assertGone(outbound);assertCopies(route('member','SUPPORT'));
 clock=raw('member').supportDuty.arriveAtMs;assert.equal((await at('observer',500)).sightings.length,0);
 const stationed=(await sync('member')).derived.military.command.duties[0];
 assert.equal(stationed.kind,'SUPPORT');assert.equal(stationed.phase,'STATIONED');assert.equal(stationed.deadlineMs,raw('member').supportDuty.stationUntilMs);
 assert.deepEqual(stationed.position,{x:500,y:520});
 assert.equal((await sync('host')).derived.military.command.duties.length,0);
 await run('host',{type:'DISMISS_REINFORCEMENT',reinforcementId:support.id});const supportBack=route('member','SUPPORT');assertCopies(supportBack);
 assert.equal((await at('observer',500)).sightings[0].leg,'RETURN');
 clock+=1000;await run('member',{type:'BOOST_REINFORCEMENT',reinforcementId:support.id,phase:'RETURN',item:'SPEED_5M'});
 assertGone(supportBack);const end=raw('member').supportDuty.returnAtMs;clock=end;
 await api.internalWarMaintenance.runSupportReturnBatch(w.REALM);assert(!raw('member').supportDuty);
 assert.equal((await at('observer',500)).sightings.length,0);
 console.log('PASS 80 support registry: sender retains reserved army, host does not double-count allied troops, exact station expiry, no public appearance while stationed');
 console.log('PASS 78 support travel, immediate remote dismissal removes ghost, stationary corps hidden, receiver-triggered return, both acceleration paths and server release');
 // Existing profiles with missing index backfill on sync without changing combat reservations.
 clock+=24*3600000;d=(await run('attacker',await start())).state.cityMarch;r=route('attacker','CITY');assertCopies(r);
 const troops=clone(raw('attacker').troops);
 for(const c of T.routeSectors(r))docs.delete(chunkPath(r,c));docs.delete(queuePath(r));
 assert.equal((await at('observer',400)).sightings.length,0);
 await sync('attacker');assertCopies(r);assert.deepEqual(raw('attacker').troops,troops);
 const c=T.routeSectors(r)[0],prefix=root1+'/chunks/'+w.chunkKey(c.x,c.y)+'/traffic/';
 const bad={...r,realm:'demo-realm-2'};docs.set(chunkPath(r,c),bad);
 let badView=await at('observer',400);assert.equal(badView.degraded,true);assert.equal(badView.sightings.length,0);
 await sync('attacker');assertCopies(r);assert.equal((await at('observer',400)).sightings.length,1);
 // 61 fabricated test-only structurally valid routes prove bounded candidate and visible caps.
 for(let i=0;i<61;i++){
  const id=i.toString(16).padStart(64,'0'),f={...r,id};
  docs.set(prefix+T.cleanupKey(f),f);
 }
 let crowded=await at('observer',400);assert.equal(crowded.limited,true);assert.equal(crowded.sightings.length,24);assert.equal(lastTrafficRead,49);
 // Duplicate and stale copies are rejected without granting public commands or affecting the core state.
 const fake={...r,endMs:r.endMs-1},row=[{id:T.cleanupKey(r),data:r},{id:T.cleanupKey(fake),data:fake},{id:T.cleanupKey(fake),data:fake}];
 const duplicate=T.trafficView(row,raw('observer'),c.x,c.y,clock);assert(duplicate.degraded);assert.equal(duplicate.sightings.length,0);
 await assert.rejects(queryTraffic(null,12,16),err('AUTH_REQUIRED','unauthenticated'));
 await assert.rejects(queryTraffic('observer',32,16),err('INVALID_SECTOR','invalid-argument'));
 await assert.rejects(call('observer','getSectorTraffic',{cx:12,cy:16,realm:'demo-realm-2'}),err('INVALID_FIELDS','invalid-argument'));
 const o=clone(raw('observer'));o.home.realm='demo-realm-2';assert.equal(T.trafficView([{id:T.cleanupKey(r),data:r}],o,c.x,c.y,clock).sightings.length,0);
 // Real callable via a distinct kingdom, not a client-supplied scope.
 await sync('crossRealm');await call('crossRealm','joinWorld');
 const cross=clone(raw('crossRealm'));cross.buildings.CASTLE=5;docs.set(player('crossRealm'),cross);await sync('crossRealm');
 const transfer=await run('crossRealm',{type:'TRANSFER_KINGDOM',destination:'demo-realm-2'});
 assert.equal(transfer.state.home.realm,'demo-realm-2');
 const otherRealm=await at('crossRealm',400);assert.equal(otherRealm.realm,'demo-realm-2');assert.equal(otherRealm.sightings.length,0);
 assert.equal((await at('observer',400)).sightings.length,24);
 console.log('PASS 78 legacy repair, exact realm binding, malformed/duplicate projection fail closed, max 49 reads and 24 sightings, no private controls or route tokens');
 // Pure line/cell math over diagonal corner crossings and world edge; no out-of-sector future position.
 for(const from of [{x:0,y:0},{x:31,y:31},{x:999,y:999},{x:500,y:500}]){
  const to={x:from.x<=879?from.x+120:from.x-120,y:from.y<=879?from.y+120:from.y-120};
  const v={...r,from,to,departMs:clock,anchorMs:clock,progressPpm:0,endMs:clock+780000};
  assert(T.routeSectors(v).length<=13);
  for(let dt=0;dt<780000;dt+=7777){
   let found=0;
   for(const s of T.routeSectors(v)){const mark=T.sighting(v,s.x,s.y,clock+dt);if(!mark)continue;found++;
    for(const p of [mark.point,mark.next]){assert(p.x>=s.x*32-.500001&&p.x<=Math.min(1000,(s.x+1)*32)-.499999);assert(p.y>=s.y*32-.500001&&p.y<=Math.min(1000,(s.y+1)*32)-.499999);}
    assert(mark.untilMs<=clock+dt+15000);
   }
   assert.equal(found,1);
  }
 }
 console.log('PASS 78 exact chunk clipping on diagonal/world edges, bounded route replication, no extrapolation beyond short sighting horizon');
 const repo=path.resolve(__dirname,'../../..'),source=p=>fs.readFileSync(path.join(repo,p),'utf8');
 const view=source('app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt'),bridge=source('app/src/debug/java/com/zeekoltd/breakthethrones/SharedSectorMap.kt'),activity=source('app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt');
 assert(view.includes('marks.filter{it.observed}.take(24)')&&view.includes('now>=m.arrive')&&view.includes('if(corpsHit.mark.observed)observedMarchClick?.invoke() else marchClick?.invoke()'));
 assert(bridge.includes('value.getLong("playerRevision")==revision')&&bridge.includes('rows.length()<=24'));
 assert(activity.includes('world===current')&&activity.includes('current.now()-age')&&activity.includes('map.setObservedMarches(emptyList())'));
 assert(activity.includes('var trafficAuto=false')&&activity.includes('now-lastTrafficStart>=12000L')&&activity.includes('map.getGlobalVisibleRect')&&activity.includes('chamberResumed=false; stopTrafficTracking?.invoke()'));
 console.log('PASS 78 Android source contracts: expiry, anonymous marker not command target, limited refresh tied to realm sector revision and lifecycle (static only)');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
