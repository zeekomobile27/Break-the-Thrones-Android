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
 const S=require('../lib/reinforcements'),R=require('../lib/rallies'),C=require('../lib/cityMarch');
 const users=['enemy','host','ally1','ally2','ally3','enemy2','outsider'],homes=[400,500,490,480,420,410,470];
 for(const [i,u] of users.entries()){
  await call(u,'syncState');await call(u,'joinWorld');const s=clone(docs.get(player(u))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  for(const t of ['INFANTRY','CAVALRY','ARCHER'])s.troops[t+':1']={available:2400,wounded:0};
  for(const h of ['2','3'])s.heroes[h]={...s.heroes['1'],unlocked:true};
  const count=u==='host'?300:u==='enemy2'?300:1000;
  s.formations={'1':{hero:1,units:{'INFANTRY:1':count}},'2':{hero:2,units:{'CAVALRY:1':800}},'3':{hero:3,units:{'ARCHER:1':500}}};
  s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;docs.set(player(u),s);await call(u,'syncState');
 }
 const sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a),tile=(u,x)=>call(u,'getWorldTile',{x,y:520}),raw=u=>docs.get(player(u));
 const guild=async(u,tag)=>(await call(u,'getAlliance',{tag})).alliance;
 await command('host','CREATE','DEF',0,null,'OPEN');
 for(const u of ['ally1','ally2','ally3'])await command(u,'JOIN','DEF',(await guild('host','DEF')).revision);
 await command('enemy','CREATE','WAR',0,null,'OPEN');await command('enemy2','JOIN','WAR',(await guild('enemy','WAR')).revision);
 const start=async()=>run('enemy',{type:'START_CITY_MARCH',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 const send=async(u,slot=1)=>({type:'SEND_REINFORCEMENT',x:500,y:520,slot,targetToken:(await tile(u,500)).cityTarget.token});
 const boost=(id,phase,item='SPEED_15M')=>({type:'BOOST_REINFORCEMENT',reinforcementId:id,phase,item});
 const recall=id=>({type:'RECALL_REINFORCEMENT',reinforcementId:id});
 const rec=id=>root1+'/reinforcements/'+id,ret=id=>root1+'/reinforcementReturns/'+id,index=root1+'/reinforcementIndexes/DEF';
 const workers=api.internalWarMaintenance,cityWorker=api.internalCityMaintenance.runCityDeadlineBatch;
 const troops=(u)=>raw(u).troops['INFANTRY:1'];
 const preserve=u=>assert.equal(troops(u).available+troops(u).wounded,2400);
 // No threatened ally, no foreign membership, no writes from preview.
 assert((await tile('ally1',500)).reinforcementOptions[0].blockers.includes('SUPPORT_NO_THREAT'));
 let attack=(await start()).state.cityMarch;
 assert.equal((await tile('outsider',500)).reinforcementOptions.length,0);
 await assert.rejects(run('outsider',await send('outsider')),err('SUPPORT_ALLIANCE_REQUIRED'));
 const a=await sync('ally1'),q=(await tile('ally1',500)).reinforcementOptions[0],action=await send('ally1');
 assert(q.eligible,JSON.stringify(q));const snapshot=clone([...docs]);
 const quote=await call('ally1','previewGameAction',{expectedRevision:a.state.revision,action});assert.deepEqual([...docs],snapshot);
 assert.equal(quote.balanceDelta.wheat,-q.cost.wheat);
 const req={operationId:randomUUID(),expectedRevision:a.state.revision,action};const replay=await Promise.all(Array.from({length:20},()=>call('ally1','gameAction',req)));
 assert.equal(replay.filter(x=>!x.replayed).length,1);
 const sent=await sync('ally1'),one=sent.state.supportDuty;
 assert.equal(sent.derived.camp.occupied,a.derived.camp.occupied);assert.equal(sent.derived.power,a.derived.power);assert.equal(sent.derived.military.totals.away,1000);
 assert.equal(troops('ally1').available,1400);assert.equal(raw('host').incomingSupports[0].id,one.id);
 assert.equal(raw('host').troops['INFANTRY:1'].available,2100);
 assert.equal(docs.get(rec(one.id)).duty.score,one.score);assert(docs.get(index)[one.id]);
 await assert.rejects(run('ally1',{type:'CLEAR_FORMATION',slot:1}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('ally1',{type:'ASSIGN_WEAPON',hero:1,weapon:0}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('ally1',{type:'RELOCATE_CITY',x:491,y:521}),err('KINGDOM_ACTIVE_WORK'));
 await assert.rejects(command('ally1','LEAVE','DEF',(await guild('host','DEF')).revision),err('SUPPORT_MEMBERSHIP_LOCKED'));
 assert((await tile('outsider',490)).attackOptions[0].eligible,'supporting a friend must not grant immunity');
 await assert.rejects(run('ally2',recall(one.id)),err('SUPPORT_PERMISSION'));
 const two=(await run('ally2',await send('ally2'))).state.supportDuty;
 assert((await tile('ally3',500)).reinforcementOptions[0].blockers.includes('SUPPORT_CAPACITY'));
 assert.equal(raw('host').incomingSupports.length,2);
 console.log('PASS allied threat-only quotes, atomic 20 retries, source ownership, two-corps limit, camp/power and equipment/membership/mobility locks, no immunity');
 // Add defensive score and resolve once, without an account sync. Compare frozen base defense and combined defense.
 const base=raw('host').cityMarch.score,combined=base+one.score+two.score;
 const defense=(await sync('host')).derived.military.defense;
 assert.equal(defense.mode,'COMMITTED');assert.equal(defense.threat.kind,'CITY');
 assert.equal(defense.threat.cutoffMs,attack.arriveAtMs);assert.equal(defense.ownUnits,300);
 assert.equal(defense.threat.frozenBaseScore,base);assert.equal(defense.threat.combinedUnadjustedScore,combined);
 assert.equal(defense.threat.eligibleAlliedUnits,2000);assert(defense.reserves.every(x=>x.cutoffStatus==='ELIGIBLE'));
 assert.equal((await sync('host')).derived.military.totals.away,300);
 const outside=(await sync('outsider')).derived.military.defense;
 assert.equal(outside.threat,null);assert.deepEqual(outside.reserves,[]);
 const privateText=JSON.stringify(defense);
 for(const key of ['targetToken','hostUid','senderUid','identity','enemyScore','otherScore'])assert(!privateText.includes('"'+key+'"'));
 console.log('PASS 113 actual callable defense readiness: frozen own defense, two allied reserves, own troop ledger and outsider privacy');
 assert(attack.score>base&&attack.score<=combined,JSON.stringify({atk:attack.score,base,combined}));
 clock=attack.arriveAtMs;const settle=await Promise.all(Array.from({length:15},()=>cityWorker(w.REALM)));
 assert.equal(settle.reduce((n,x)=>n+x.arrivals,0),1);
 assert.equal(raw('host').cityReports.at(-1).outcome,'VICTORY');assert.equal(raw('enemy').cityReports.at(-1).otherScore,combined);
 for(const u of ['ally1','ally2']){const t=raw(u).supportDuty;assert.equal(t.outcome,'VICTORY');assert.equal(t.wounded['INFANTRY:1'],80);assert.equal(raw(u).supportReports.length,1);assert.equal(docs.get(ret(t.id)).dueAtMs,t.returnAtMs);}
 assert.equal(raw('host').incomingSupports,undefined);assert.deepEqual(docs.get(index),{});
 const oldEnd=raw('ally1').supportDuty.returnAtMs,otherEnd=raw('ally2').supportDuty.returnAtMs,priorProgress=(await sync('ally1')).derived.reinforcements.active.movement.progressPpm;
 const boosted=await run('ally1',boost(one.id,'RETURN'));assert(boosted.state.supportDuty.returnAtMs<oldEnd);assert.equal(boosted.derived.reinforcements.active.movement.progressPpm,priorProgress);
 assert.equal(docs.get(ret(one.id)).dueAtMs,boosted.state.supportDuty.returnAtMs);assert.equal(docs.get(ret(two.id)).dueAtMs,otherEnd);
 clock=Math.max(boosted.state.supportDuty.returnAtMs,otherEnd);const returns=await Promise.all(Array.from({length:10},()=>workers.runSupportReturnBatch(w.REALM)));
 assert.equal(returns.reduce((n,x)=>n+x.returns,0),2);
 for(const u of ['ally1','ally2']){assert(!raw(u).supportDuty);preserve(u);assert.equal(troops(u).wounded,80);}
 console.log('PASS two arrived allied reserves reverse city battle outcome, 15 overlapping workers, injuries return to their own hospital, individual return boost and 10-worker conservation');
 // A new attacker acceleration arrives before the far reserve. Return from actual distance without wounds.
 clock+=24*3600000;await sync('enemy');attack=(await start()).state.cityMarch;
 const far=(await run('ally3',await send('ally3'))).state.supportDuty;
 clock+=1000;const accelerated=await run('enemy',{type:'BOOST_CITY_MARCH',marchId:attack.id,phase:'OUTBOUND',item:'SPEED_15M'});attack=accelerated.state.cityMarch;
 assert(attack.arriveAtMs<far.arriveAtMs);
 const lateView=(await sync('host')).derived.military.defense;
 assert.equal(lateView.threat.cutoffMs,attack.arriveAtMs);assert.equal(lateView.threat.eligibleAlliedUnits,0);
 assert.equal(lateView.reserves[0].cutoffStatus,'LATE');assert.equal(lateView.threat.combinedUnadjustedScore,lateView.threat.frozenBaseScore);
 console.log('PASS 113 attacker acceleration updates defender cutoff and excludes delayed allied reserve before actual settlement');
 clock=attack.arriveAtMs;await Promise.all(Array.from({length:12},()=>sync('ally3')));assert.equal(raw('ally3').supportReports.filter(x=>x.id===far.id).length,1);assert.equal(raw('ally3').supportDuty.outcome,'LATE');assert.equal(raw('ally3').supportReports.at(-1).wounded,0);
 assert.equal(raw('enemy').cityReports.at(-1).outcome,'VICTORY');assert.equal(raw('ally3').supportDuty.returnStartedAtMs,clock);
 const fraction=S.supportReturnTiming(raw('ally3').supportDuty).fraction;assert(fraction>0&&fraction<1000000);
 clock=raw('ally3').supportDuty.returnAtMs;await sync('ally3');assert(!docs.has(ret(far.id)));preserve('ally3');
 console.log('PASS enemy acceleration overtakes reserve; 12 donor-only syncs settle remote battle exactly once, late force returns exact distance with no injury');
 // Outbound boost, sender recall, receiver dismissal and attacker recall release every reserve atomically.
 clock+=24*3600000;await sync('enemy');attack=(await start()).state.cityMarch;
 const s1=(await run('ally1',await send('ally1'))).state.supportDuty, s2=(await run('ally2',await send('ally2'))).state.supportDuty;
 clock+=1000;const initial=(await sync('ally1')).derived.reinforcements.active;
 const faster=await run('ally1',boost(s1.id,'OUTBOUND','SPEED_5M'));
 assert(faster.state.supportDuty.arriveAtMs<initial.arriveAtMs);assert.equal(faster.derived.reinforcements.active.movement.progressPpm,initial.movement.progressPpm);
 assert.equal(raw('host').incomingSupports.find(l=>l.id===s1.id).arriveAtMs,faster.state.supportDuty.arriveAtMs);
 clock+=1000;await run('ally1',recall(s1.id));await run('host',{type:'DISMISS_REINFORCEMENT',reinforcementId:s2.id});
 assert.equal(raw('ally1').supportDuty.outcome,'RECALLED');assert.equal(raw('ally2').supportDuty.outcome,'DISMISSED');assert(!raw('host').incomingSupports);
 const s3=(await run('ally3',await send('ally3'))).state.supportDuty;
 clock+=1000;await run('enemy',{type:'RECALL_CITY_MARCH',marchId:attack.id});assert.equal(raw('ally3').supportDuty.outcome,'CANCELLED');assert(!raw('host').incomingSupports);
 clock=Math.max(...['ally1','ally2','ally3'].map(u=>raw(u).supportDuty.returnAtMs));await workers.runSupportReturnBatch(w.REALM);
 for(const u of ['ally1','ally2','ally3'])preserve(u);
 assert.deepEqual(docs.get(index),{});
 console.log('PASS outbound speedup preserves position and mirror; sender recall, host dismissal and enemy recall all conserve troops and remove alliance locks');
 // Same reserve workflow for a cooperative attack, using original frozen defender score plus arrived reserves only.
 clock+=24*3600000;await sync('enemy');const target=await tile('enemy',500);
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:target.cityTarget.token});
 const board=async()=>(await call('enemy','getAllianceRally')).rally;let r=await board();
 await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();
 clock+=R.RALLY_RULES.minAssemblyMs;await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 const reserved=(await run('ally1',await send('ally1'))).state.supportDuty;
 const reserved2=(await run('ally2',await send('ally2'))).state.supportDuty;
 assert.equal(reserved.kind,'RALLY');assert.equal(reserved.battleId,r.id);
 const rallyView=(await sync('host')).derived.military.defense;
 assert.equal(rallyView.cityScore,null);assert.equal(rallyView.rallyScore,raw('host').rallyDuty.score);
 assert.equal(rallyView.threat.kind,'RALLY');assert.equal(rallyView.threat.combinedUnadjustedScore,rallyView.rallyScore+reserved.score+reserved2.score);
 console.log('PASS 113 rally readiness retains exact scaled frozen defense, not a double-scaled score');
 clock=r.arriveAtMs;const beforeDef=raw('host').rallyDuty.score;
 await Promise.all(Array.from({length:12},()=>sync('ally1')));const rallyResult=await workers.runRallyDeadlineBatch(w.REALM);assert.equal(rallyResult.arrivals,0);assert.equal(raw('ally1').supportReports.filter(x=>x.id===reserved.id).length,1);
 const boardClosed=await board(),total=beforeDef+reserved.score+reserved2.score;
 assert.equal(boardClosed.defenseScore,total);assert.equal(boardClosed.reinforcementScore,reserved.score+reserved2.score);
 assert.equal(boardClosed.outcome,r.score>total?'VICTORY':'DEFEAT');
 assert(!raw('host').incomingSupports);assert(raw('ally1').supportDuty.returnAtMs>clock);
 const forged=clone(raw('ally1'));forged.supportDuty.returnAtMs--;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 clock=Math.max(raw('ally1').supportDuty.returnAtMs,raw('ally2').supportDuty.returnAtMs);
 const good=clone(docs.get(ret(reserved.id)));docs.set(ret(reserved.id),{...good,dueAtMs:good.dueAtMs-1,runAtMs:good.runAtMs-1});
 const fake=root1+'/reinforcementReturns/malformed';docs.set(fake,{runAtMs:clock-1,broken:true});
 const fail=await workers.runSupportReturnBatch(w.REALM);
 assert.equal(fail.deferred,1);assert.equal(fail.quarantined,1);assert.equal(fail.returns,1);assert(raw('ally1').supportDuty);assert(!raw('ally2').supportDuty&&docs.has(root1+'/reinforcementReturnFailures/malformed'));
 const delay=docs.get(ret(reserved.id)).runAtMs;assert(delay>clock);docs.set(ret(reserved.id),{...good,attempts:1,runAtMs:delay});clock=delay;
 assert.equal((await workers.runSupportReturnBatch(w.REALM)).returns,1);
 for(const u of ['ally1','ally2'])preserve(u);
 console.log('PASS support return failure backoff and malformed-task quarantine without starving other corps');
 console.log('PASS rally defense uses arrived allied reserve total, canonical record validation, separate return schedules and forged-state rejection');
 // Recall a cooperative attack after support has arrived: no combat, no reserve injuries.
 clock+=24*3600000;await sync('enemy');await sync('enemy2');await sync('host');
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 r=await board();await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();clock+=R.RALLY_RULES.minAssemblyMs;
 await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 const waiting=(await run('ally1',await send('ally1'))).state.supportDuty;clock=waiting.arriveAtMs;
 assert(clock<r.arriveAtMs);assert.equal((await sync('ally1')).derived.reinforcements.active.phase,'STATIONED');
 await run('enemy',{type:'RECALL_RALLY',rallyId:r.id,rallyRevision:r.revision});assert.equal(raw('ally1').supportDuty.outcome,'CANCELLED');assert.equal(raw('ally1').supportReports.at(-1).wounded,0);assert(!raw('host').incomingSupports);
 assert.equal(S.supportReturnTiming(raw('ally1').supportDuty).fraction,1000000);
 clock=raw('ally1').supportDuty.returnAtMs;await workers.runSupportReturnBatch(w.REALM);preserve('ally1');
 console.log('PASS recalled rally releases stationed reserve with full return distance and no combat disclosure or injury');
 assert.deepEqual((await workers.runWarDeadlineBatch('demo-realm-2')).support,{examined:0,returns:0,stationTransitions:0,skipped:0,failed:0,deferred:0,quarantined:0});
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(workers.runSupportReturnBatch(w.REALM),err('DEMO_ONLY'));
 console.log('PASS private support return worker and strict kingdom/environment isolation');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
