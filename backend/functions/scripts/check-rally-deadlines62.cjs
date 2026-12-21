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
 const R=require('../lib/rallies'),Q=require('../lib/rallyDeadlines');
 const users=['captain','member','defender','captain2','member2','defender2'];
 const homes=[500,520,590,700,730,790],queuePath=root1+'/rallyDeadlines/',boardPath=root1+'/allianceRallies/';
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  for(const t of ['INFANTRY','CAVALRY','ARCHER'])s.troops[t+':1']={available:1600,wounded:0};
  for(const h of ['2','3'])s.heroes[h]={...s.heroes['1'],unlocked:true};
  s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}},'2':{hero:2,units:{'CAVALRY:1':1000}},'3':{hero:3,units:{'ARCHER:1':1000}}};
  s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;docs.set(player(uid),s);await call(uid,'syncState');
 }
 const sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a),board=async u=>(await call(u,'getAllianceRally')).rally;
 const target=(u,x)=>call(u,'getWorldTile',{x,y:520});
 const open=async(u,x)=>run(u,{type:'OPEN_RALLY',x,y:520,slot:1,targetToken:(await target(u,x)).cityTarget.token});
 const group=r=>queuePath+Q.rallyGroupKey(r.id),ret=(r,u)=>queuePath+Q.rallyReturnKey(r.id,u);
 const seq=(r,type,extras={})=>({type,rallyId:r.id,rallyRevision:r.revision,...extras});
 const boost=(r,phase,item='SPEED_15M')=>({type:'BOOST_RALLY_MARCH',rallyId:r.id,phase,item});
 const worker=api.internalWarMaintenance.runRallyDeadlineBatch;
 assert.equal(typeof api.runRallyDeadlineBatch,'undefined');
 assert.equal(typeof api.runWarDeadlineBatch,'undefined');
 await assert.rejects(worker(w.REALM,21),err('RALLY_DEADLINE_INVALID_BATCH'));
 await command('captain','CREATE','AAA',0,null,'OPEN');await command('member','JOIN','AAA',1);
 await command('captain2','CREATE','BBB',0,null,'OPEN');await command('member2','JOIN','BBB',1);
 const available=(u)=>docs.get(player(u)).troops['INFANTRY:1'].available;
 // Expiry releases all two corps without either user syncing.
 await open('captain',590);let r=await board('captain');
 await run('member',seq(r,'JOIN_RALLY',{slot:1}));r=await board('captain');
 const id=r.id;
 const {exerciseRecovery,snapshot:recoverySnapshot}=require('./recovery-test-helpers101.cjs');
 await exerciseRecovery(call,docs,'member','RALLY',[group(r)],'ASSEMBLY');
 // Restore a v61-style unqueued assembly via a single authenticated sync.
 docs.delete(group(r));for(const uid of ['captain','member']){const old=clone(docs.get(player(uid)));delete old.rallyDuty.deadlineVersion;docs.set(player(uid),old);}
 assert.equal((await sync('member')).state.rallyDuty.deadlineVersion,1);
 assert.equal(docs.get(group(r)).dueAtMs,r.expiresAtMs);
 const current=clone(docs.get(group(r)));await sync('captain');assert.deepEqual(docs.get(group(r)),current);
 assert.equal(docs.get(group(r)).phase,'ASSEMBLY');assert.equal(docs.get(group(r)).dueAtMs,r.expiresAtMs);
 assert.equal(available('captain'),600);assert.equal(available('member'),600);
 clock=r.expiresAtMs-1;assert.equal((await worker(w.REALM)).examined,0);
 clock++;const ex=await Promise.all(Array.from({length:15},()=>worker(w.REALM)));
 assert.equal(ex.reduce((a,x)=>a+x.assemblies,0),1);assert(!docs.has(group(r)));
 for(const u of ['captain','member']){const s=docs.get(player(u));assert(!s.rallyDuty);assert.equal(available(u),1600);assert.equal(s.rallyReports.filter(x=>x.id===id&&x.outcome==='EXPIRED').length,1);}
 assert.equal(docs.get(boardPath+'AAA').outcome,'EXPIRED');
 console.log('PASS bounded private assembly expiry without account activity, 15 overlapping workers, exact deadline and conservation');
 // A manual cancellation removes group deadline in the same transaction.
 clock+=1000;await open('captain',590);r=await board('captain');await run('captain',seq(r,'CANCEL_RALLY'));assert(!docs.has(group(r)));
 assert.equal(docs.get(boardPath+'AAA').outcome,'CANCELLED');
 // Two-player launch, boosted arrival, worker-only battle and each member's return queue.
 clock+=1000;await open('captain',590);r=await board('captain');await run('member',seq(r,'JOIN_RALLY',{slot:1}));r=await board('captain');
 clock+=R.RALLY_RULES.minAssemblyMs;await run('captain',seq(r,'LAUNCH_RALLY'));r=await board('captain');
 assert.equal(docs.get(group(r)).phase,'ARRIVAL');const oldArrival=r.arriveAtMs;
 clock+=10000;await run('captain',boost(r,'OUTBOUND'));r=await board('captain');assert(r.arriveAtMs<oldArrival);assert.equal(docs.get(group(r)).dueAtMs,r.arriveAtMs);
 clock=r.arriveAtMs-1;assert.equal((await worker(w.REALM)).arrivals,0);
 clock++;const battle=await Promise.all(Array.from({length:15},()=>worker(w.REALM)));
 assert.equal(battle.reduce((a,x)=>a+x.arrivals,0),1);assert(!docs.has(group(r)));
 for(const u of ['captain','member','defender'])assert.equal(docs.get(player(u)).rallyReports.filter(x=>x.id===r.id).length,1);
 assert.equal(docs.get(boardPath+'AAA').closedAtMs,r.arriveAtMs);
 for(const u of ['captain','member']){const duty=docs.get(player(u)).rallyDuty,task=docs.get(ret(r,u));assert.equal(task.phase,'RETURN');assert.equal(task.dueAtMs,duty.returnAtMs);}
 assert(!docs.has(ret(r,'defender')));assert(!docs.get(player('defender')).rallyDuty);
 await exerciseRecovery(call,docs,'member','RALLY',[ret(r,'member')],'RETURN');
 console.log('PASS 101 rally queue restoration: shared assembly and individual return, exact canonical deadlines and 10 racing repairs');
 const captainOld=docs.get(ret(r,'captain')).dueAtMs,memberOld=docs.get(ret(r,'member')).dueAtMs;
 const legacyReturn=clone(docs.get(player('member')));delete legacyReturn.rallyDuty.deadlineVersion;docs.set(player('member'),legacyReturn);docs.delete(ret(r,'member'));
 assert.equal((await sync('member')).state.rallyDuty.deadlineVersion,1);assert.equal(docs.get(ret(r,'member')).dueAtMs,memberOld);
 console.log('PASS legacy unqueued assembly and personal return repair on authenticated sync, no duplicate task');
 const savedReports=clone(docs.get(player('member')).rallyReports);clock+=5000;await run('member',boost(r,'RETURN'));
 const memberNew=docs.get(ret(r,'member')).dueAtMs;assert(memberNew<memberOld);assert.equal(docs.get(ret(r,'captain')).dueAtMs,captainOld);
 clock=memberNew;const wr=await Promise.all(Array.from({length:10},()=>worker(w.REALM)));assert.equal(wr.reduce((a,x)=>a+x.returns,0),1);
 assert(!docs.get(player('member')).rallyDuty);assert(docs.get(player('captain')).rallyDuty);
 assert.deepEqual(docs.get(player('member')).rallyReports,savedReports);
 // Normal sync wins the race against worker; cleans its task and does not double-release.
 clock=captainOld;await sync('captain');assert(!docs.has(ret(r,'captain')));assert.equal((await worker(w.REALM)).returns,0);
 for(const u of ['captain','member','defender']){const s=docs.get(player(u)),t=s.troops['INFANTRY:1'];assert.equal(t.available+t.wounded,1600);}
 console.log('PASS cancellation removes task, accelerated arrival mirrors, worker-only battle, independent boosted returns and sync/worker race conservation');
 // Tactical recall from a group accelerated in flight. No hidden combat intelligence is released.
 clock+=24*3600000;
 await open('captain2',790);let r2=await board('captain2');await run('member2',seq(r2,'JOIN_RALLY',{slot:1}));r2=await board('captain2');
 clock+=R.RALLY_RULES.minAssemblyMs;await run('captain2',seq(r2,'LAUNCH_RALLY'));r2=await board('captain2');
 clock+=10000;await run('captain2',boost(r2,'OUTBOUND'));r2=await board('captain2');clock+=60000;
 assert(r2.canRecall);const recall=seq(r2,'RECALL_RALLY');
 await assert.rejects(run('member2',recall),err('RALLY_STAFF_REQUIRED'));
 await assert.rejects(run('captain2',{...recall,rallyRevision:r2.revision-1}),err('RALLY_REVISION_CONFLICT','aborted'));
 const before=await sync('captain2'),move=before.derived.rally.active.movement.progressPpm;
 const snap=clone([...docs]);const quote=await call('captain2','previewGameAction',{expectedRevision:before.state.revision,action:recall});
 assert.deepEqual([...docs],snap);assert.equal(quote.fieldAction.rally.outcome,'RECALLED');assert.equal(quote.fieldAction.rally.defenseScore,null);
 const req={operationId:randomUUID(),expectedRevision:before.state.revision,action:recall};
 const replay=await Promise.all(Array.from({length:20},()=>call('captain2','gameAction',req)));assert.equal(replay.filter(x=>!x.replayed).length,1);
 const a=await sync('captain2');assert.equal(a.derived.rally.active.movement.progressPpm,move);
 assert(!docs.has(group(r2)));assert.equal(docs.get(boardPath+'BBB').outcome,'RECALLED');assert.equal((await board('captain2')).defenseScore,null);
 for(const u of ['captain2','member2']){
  const s=docs.get(player(u)),d=s.rallyDuty,timing=R.rallyReturnTiming(d);
  assert.equal(d.returnStartedAtMs,clock);assert.equal(d.returnAtMs,timing.baseEnd);assert.equal(timing.fraction,move);
  assert.equal(docs.get(ret(r2,u)).dueAtMs,d.returnAtMs);assert.equal(s.rallyReports.at(-1).wounded,0);assert.equal(s.rallyReports.at(-1).opponentScore,0);assert.equal(available(u),600);
  assert.equal(s.rallyCooldownUntilMs,timing.baseEnd+require('../lib/cityMarch').MARCH_RULES.attackerCooldownMs);
 }
 const def=docs.get(player('defender2'));assert(!def.rallyDuty);assert.equal(available('defender2'),1600);assert.equal(def.rallyReports.at(-1).outcome,'RECALLED');assert.equal(def.rallyReports.at(-1).opponentScore,0);assert.equal(def.rallyCooldownUntilMs,undefined);
 const corrupt=clone(a.state);corrupt.rallyDuty.returnStartedAtMs--;assert.throws(()=>assertPlayerIntegrity(corrupt),/STATE_INTEGRITY_FAILED/);
 const accelerated=await run('captain2',boost(r2,'RETURN','SPEED_5M'));
 assert(accelerated.state.rallyDuty.returnAtMs<a.state.rallyDuty.returnAtMs);assert.equal(docs.get(ret(r2,'captain2')).dueAtMs,accelerated.state.rallyDuty.returnAtMs);
 const latest=Math.max(docs.get(ret(r2,'captain2')).dueAtMs,docs.get(ret(r2,'member2')).dueAtMs);clock=Math.max(latest,r2.arriveAtMs);
 await worker(w.REALM);assert(!docs.get(player('captain2')).rallyDuty);assert(!docs.get(player('member2')).rallyDuty);
 for(const u of users.slice(3))assert.equal(available(u),1600);
 console.log('PASS captain-only 20-replay tactical recall, unchanged preview, no scout disclosure or injuries, continuous route, independent return acceleration');
 // Failure handling: valid but mismatched task defers without changing canonical state;
 // a malformed task is quarantined and other work is not starved.
 clock+=24*3600000;await open('captain',590);r=await board('captain');await run('member',seq(r,'JOIN_RALLY',{slot:1}));r=await board('captain');
 await open('captain2',790);r2=await board('captain2');await run('member2',seq(r2,'JOIN_RALLY',{slot:1}));r2=await board('captain2');
 const good=clone(docs.get(group(r))),bad={...good,dueAtMs:good.dueAtMs-1,runAtMs:good.runAtMs-1};docs.set(group(r),bad);
 const malformedId='malformed_fixture';docs.set(queuePath+malformedId,{runAtMs:clock,garbage:true});
 clock=Math.max(r.expiresAtMs,r2.expiresAtMs);
 const fail=await worker(w.REALM);assert.equal(fail.failed,2);assert.equal(fail.deferred,1);assert.equal(fail.quarantined,1);assert.equal(fail.assemblies,1);
 assert(!docs.has(queuePath+malformedId));assert(docs.has(root1+'/rallyDeadlineFailures/'+malformedId));
 assert.equal(docs.get(group(r)).dueAtMs,bad.dueAtMs);assert(docs.get(group(r)).runAtMs>clock);assert.equal(docs.get(group(r)).attempts,1);
 assert(docs.get(player('captain')).rallyDuty);assert(!docs.get(player('captain2')).rallyDuty);
 assert.equal((await worker(w.REALM)).examined,0);
 docs.set(group(r),{...good,runAtMs:docs.get(group(r)).runAtMs,attempts:1});clock=docs.get(group(r)).runAtMs;
 assert.equal((await worker(w.REALM)).assemblies,1);assert(!docs.get(player('captain')).rallyDuty);
 console.log('PASS bounded retry backoff protects later due tasks, malformed quarantine, no altered event time, repaired task resumes safely');
 assert.deepEqual((await api.internalWarMaintenance.runWarDeadlineBatch('demo-realm-2')).rally,{examined:0,assemblies:0,arrivals:0,returns:0,skipped:0,failed:0,deferred:0,quarantined:0});
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(worker(w.REALM),err('DEMO_ONLY'));
 console.log('PASS private combined city/rally worker, realm isolation and preview-only environment guard');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
