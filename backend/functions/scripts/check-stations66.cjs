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
 const D=require('../lib/combatDoctrine'),W=require('../lib/warProperties'),H=3600000;
 const station=async(u,slot=1)=>({type:'STATION_REINFORCEMENT',x:500,y:520,slot,targetToken:(await tile(u,500)).cityTarget.token});
 const extend=id=>({type:'EXTEND_REINFORCEMENT',reinforcementId:id});
 const repair={type:'REPAIR_FORTIFICATION'};
 const completeReturns=async(...us)=>{clock=Math.max(clock,...us.map(u=>raw(u).supportDuty?.returnAtMs??clock));await workers.runSupportReturnBatch(w.REALM);for(const u of us){assert(!raw(u).supportDuty);preserve(u);}};
 assert((await tile('ally1',500)).reinforcementOptions[0].blockers.includes('SUPPORT_NO_THREAT'));
 assert.equal((await tile('outsider',500)).stationOptions.length,0);
 await assert.rejects(run('outsider',await station('outsider')),err('SUPPORT_ALLIANCE_REQUIRED'));
 const a=await sync('ally1'),q=(await tile('ally1',500)).stationOptions[0],action=await station('ally1');
 assert(q.eligible,JSON.stringify(q));let before=clone([...docs]);
 const preview=await call('ally1','previewGameAction',{expectedRevision:a.state.revision,action});assert.deepEqual([...docs],before);assert.equal(preview.balanceDelta.wheat,-q.cost.wheat);
 const req={operationId:randomUUID(),expectedRevision:a.state.revision,action};
 const answers=await Promise.all(Array.from({length:20},()=>call('ally1','gameAction',req)));
 assert.equal(answers.filter(x=>!x.replayed).length,1);
 let t=raw('ally1').supportDuty;assert.equal(t.kind,'STANDING');assert.equal(t.id,t.battleId);assert.equal(t.stationUntilMs,t.departAtMs+24*H);
 assert.equal(docs.get(ret(t.id)).phase,'STATION');assert.equal(docs.get(ret(t.id)).dueAtMs,t.stationUntilMs);
 assert.equal(raw('host').incomingSupports[0].stationUntilMs,t.stationUntilMs);assert.equal(troops('ally1').available,1400);
 assert.equal((await sync('ally1')).derived.camp.occupied,a.derived.camp.occupied);
 await assert.rejects(run('ally1',{type:'CLEAR_FORMATION',slot:1}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('host',extend(t.id)),err('SUPPORT_PERMISSION'));
 await assert.rejects(run('ally1',extend(t.id)),err('SUPPORT_STATION_EXTEND_UNAVAILABLE'));
 await assert.rejects(command('ally1','LEAVE','DEF',(await guild('host','DEF')).revision),err('SUPPORT_MEMBERSHIP_LOCKED'));
 console.log('PASS standing reserve without active threat, truthful quote, 20 retries, alliance-only access, ownership and movement/membership locks');
 clock+=1000;const fast=await run('ally1',boost(t.id,'OUTBOUND','SPEED_5M'));assert(fast.state.supportDuty.arriveAtMs<t.arriveAtMs);t=fast.state.supportDuty;
 clock=t.arriveAtMs;const after=await sync('ally1');assert.equal(after.derived.reinforcements.active.phase,'STATIONED');
 const ex=extend(t.id),old=t.stationUntilMs;before=clone([...docs]);
 const exq=await call('ally1','previewGameAction',{expectedRevision:after.state.revision,action:ex});assert.deepEqual([...docs],before);assert.equal(exq.balanceDelta.wheat,-2000);
 const op={operationId:randomUUID(),expectedRevision:after.state.revision,action:ex};
 assert.equal((await Promise.all(Array.from({length:12},()=>call('ally1','gameAction',op)))).filter(x=>!x.replayed).length,1);
 t=raw('ally1').supportDuty;assert.equal(t.stationUntilMs,old+24*H);assert.equal(raw('host').incomingSupports[0].stationUntilMs,t.stationUntilMs);assert.equal(docs.get(ret(t.id)).dueAtMs,t.stationUntilMs);
 for(let i=0;i<5;i++)await run('ally1',ex);
 t=raw('ally1').supportDuty;assert.equal(t.stationUntilMs,t.departAtMs+7*24*H);
 await assert.rejects(run('ally1',ex),err('SUPPORT_STATION_EXTEND_UNAVAILABLE'));
 const other=(await run('ally2',await station('ally2'))).state.supportDuty;
 assert((await tile('ally3',500)).stationOptions[0].blockers.includes('SUPPORT_CAPACITY'));
 await run('host',{type:'DISMISS_REINFORCEMENT',reinforcementId:other.id});await completeReturns('ally2');
 clock=t.stationUntilMs;const expired=await Promise.all(Array.from({length:10},()=>workers.runSupportReturnBatch(w.REALM)));
 assert.equal(expired.reduce((n,x)=>n+x.stationTransitions,0),1);
 assert.equal(raw('ally1').supportDuty.outcome,'EXPIRED');assert.equal(raw('ally1').supportReports.at(-1).wounded,0);assert.equal(raw('ally1').supportDuty.returnStartedAtMs,t.stationUntilMs);
 assert(!raw('host').incomingSupports);assert.equal(docs.get(ret(t.id)).phase,undefined);
 await completeReturns('ally1');assert(!docs.has(ret(t.id)));assert.deepEqual(docs.get(index),{});
 console.log('PASS boost, atomic renewal, seven-day cap, two-corps capacity, exact expiry and ten-worker return without casualties or duplicated troops');
 // A recalled attack must leave a standing contract alone; an actual battle uses it once.
 clock+=24*H;await sync('enemy');let host=clone(raw('host'));host.fortificationLevel=3;docs.set(player('host'),host);
 t=(await run('ally1',await station('ally1'))).state.supportDuty;clock=t.arriveAtMs;await run('ally1',extend(t.id));t=raw('ally1').supportDuty;
 let attack=(await start()).state.cityMarch;
 assert((await tile('ally3',500)).stationOptions[0].blockers.includes('SUPPORT_STATION_THREAT'));
 await assert.rejects(run('ally1',extend(t.id)),err('SUPPORT_STATION_EXTEND_UNAVAILABLE'));
 clock+=1000;await run('enemy',{type:'RECALL_CITY_MARCH',marchId:attack.id});
 assert.equal(raw('ally1').supportDuty.id,t.id);assert.equal(raw('ally1').supportReports.filter(x=>x.id===t.id).length,0);assert.equal(D.fortificationDamage(raw('host')),0);
 clock+=2*H;await sync('enemy');attack=(await start()).state.cityMarch;
 const regular=(await run('ally2',await send('ally2'))).state.supportDuty;
 const defense=clone(raw('host').cityMarch);assert.equal(defense.breakdown.fortificationCondition,10000);
 clock=attack.arriveAtMs;await Promise.all(Array.from({length:12},()=>cityWorker(w.REALM)));
 let report=raw('host').cityReports.at(-1),sr=raw('ally1').supportReports.at(-1);
 assert.deepEqual(sr.engagement,{kind:'CITY',battleId:attack.id});assert.equal(sr.outcome,report.outcome);assert.equal(raw('ally1').supportDuty.returnStartedAtMs,clock);
 assert.equal(raw('ally2').supportReports.at(-1).id,regular.id);assert(!raw('host').incomingSupports);
 assert.equal(report.fortWear.snapshotCondition,10000);assert.equal(report.fortWear.damage,report.outcome==='VICTORY'?600:2000);
 assert.equal(D.fortificationCondition(raw('host')),report.fortWear.after);
 assertPlayerIntegrity(raw('host'));const forged=clone(raw('host'));forged.cityReports.at(-1).fortWear.after++;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 await completeReturns('ally1','ally2');
 console.log('PASS standing reserves survive enemy recall, participate alongside ordinary reserves once; battle-linked receipt, actual fortification wear, forged receipt rejection');
 // Repair publication and queue accounting: preview has no writes, a duplicate cannot charge twice.
 const h=await sync('host'),rq=D.repairQuote(raw('host'));assert(rq.eligible);assert(rq.damage>0);
 before=clone([...docs]);const pq=await call('host','previewGameAction',{expectedRevision:h.state.revision,action:repair});assert.deepEqual([...docs],before);assert.equal(pq.balanceDelta.iron,-rq.resources.iron);
 const rp={operationId:randomUUID(),expectedRevision:h.state.revision,action:repair};
 assert.equal((await Promise.all(Array.from({length:20},()=>call('host','gameAction',rp)))).filter(x=>!x.replayed).length,1);
 let job=raw('host').jobs.find(x=>x.kind==='FORTIFICATION_REPAIR');assert.equal(job.amount,rq.damage);assert.deepEqual(job.cost,rq.resources);
 assert.equal(D.fortificationQuote(raw('host')).blockers.includes('QUEUE_BUSY'),true);
 assert.equal(require('../lib/strategy').speedupMatches('FORTIFICATION_REPAIR','SPEED_BUILD_15M'),true);
 assert.equal(require('../lib/strategy').speedupMatches('FORTIFICATION_REPAIR','SPEED_TRAIN_15M'),false);
 const hold=D.fortificationDamage(raw('host'));clock=job.endsAtMs-1;await sync('host');assert.equal(D.fortificationDamage(raw('host')),hold);
 clock++;await sync('host');assert.equal(D.fortificationDamage(raw('host')),0);assert.equal(raw('host').fortificationLevel,3);assert(!raw('host').jobs.some(x=>x.id===job.id));
 await assert.rejects(run('host',repair),err('FORTIFICATION_REPAIR_UNNEEDED'));
 console.log('PASS repair exact resources, zero-write preview, 20 duplicate requests, shared queue, scoped speedups and deadline-only completion without level inflation');
 // Pure state: repairing during a frozen battle cannot retroactively strengthen its defense,
 // nor can completion erase new wear accrued after the repair was ordered.
 const base=clone(raw('host'));base.fortificationDamage=3000;base.resources={wheat:1e6,iron:1e6,gold:1e6};
 const snap={fortificationLevel:3,fortificationCondition:7000};
 let s=E.applyAction(base,repair,'repair-order',clock),s2=clone(s);job=s.jobs.find(x=>x.kind==='FORTIFICATION_REPAIR');
 D.wearFortification(s,snap,'RALLY',false);s=E.settle(s,job.endsAtMs);
 s2=E.settle(s2,job.endsAtMs);D.wearFortification(s2,snap,'RALLY',false);
 assert.equal(D.fortificationDamage(s),2800);assert.equal(D.fortificationDamage(s2),2800);
 assert.equal(D.fortificationTerms(3,10000,10000,7000).wallBonus,2520);assert.equal(D.fortificationTerms(3,10000,10000,0).wallBonus,0);
 const cancel=E.applyAction(base,repair,'cancel-order',clock),cj=cancel.jobs.find(x=>x.kind==='FORTIFICATION_REPAIR'),cx=E.applyAction(cancel,{type:'CANCEL_JOB',jobId:cj.id},'cancel',clock);
 assert.equal(D.fortificationDamage(cx),3000);assert.equal(cx.resources.iron,cancel.resources.iron+Math.floor(cj.cost.iron/2));
 const malformed={...base,fortificationDamage:10001};assert.throws(()=>D.checkDoctrineState(malformed),/FORTIFICATION/);
 console.log('PASS repair and subsequent rally wear commute, frozen condition controls bonus, fully worn bonus zero, cancellation preserves debt and invalid damage rejected');
 // A late standing march is not automatically dismissed by a faster hostile arrival.
 clock+=24*H;await sync('enemy');await sync('host');t=(await run('ally3',await station('ally3'))).state.supportDuty;
 attack=(await start()).state.cityMarch;clock+=1000;attack=(await run('enemy',{type:'BOOST_CITY_MARCH',marchId:attack.id,phase:'OUTBOUND',item:'SPEED_15M'})).state.cityMarch;
 assert(attack.arriveAtMs<t.arriveAtMs);clock=attack.arriveAtMs;await cityWorker(w.REALM);
 assert.equal(raw('ally3').supportDuty.id,t.id);assert(!raw('ally3').supportReports?.some(x=>x.id===t.id));
 assert.equal(docs.get(ret(t.id)).phase,'STATION');clock=t.stationUntilMs;
 await workers.runSupportReturnBatch(w.REALM);await completeReturns('ally3');
 console.log('PASS late standing reserve remains on contract instead of joining a concluded battle or losing troops');
 // If maintenance runs late, actual earlier combat must settle before contract expiration.
 clock+=24*H;await sync('enemy');await sync('host');t=(await run('ally1',await station('ally1'))).state.supportDuty;
 clock=t.arriveAtMs;attack=(await start()).state.cityMarch;assert(attack.arriveAtMs<t.stationUntilMs);
 clock=t.stationUntilMs;await workers.runSupportReturnBatch(w.REALM);
 assert.equal(raw('ally1').supportReports.at(-1).engagement.battleId,attack.id);assert(raw('ally1').supportReports.at(-1).wounded>0);
 assert(!raw('ally1').supportDuty);assert(!docs.has(ret(t.id)));preserve('ally1');
 console.log('PASS delayed contract worker settles earlier confirmed combat before expiry and conserves ownership without player login');
 // Exact tie at expiry: the reserve cannot participate even if it arrived long before.
 clock+=24*H;await sync('enemy');await sync('host');t=(await run('ally1',await station('ally1'))).state.supportDuty;
 const duration=(await tile('enemy',500)).attackOptions[0].durationMs;clock=t.stationUntilMs-duration;
 attack=(await start()).state.cityMarch;assert.equal(attack.arriveAtMs,t.stationUntilMs);
 clock=t.stationUntilMs;await workers.runSupportReturnBatch(w.REALM);await cityWorker(w.REALM);
 assert.equal(raw('ally1').supportReports.at(-1).outcome,'EXPIRED');assert.equal(raw('ally1').supportReports.at(-1).engagement,undefined);assert.equal(raw('ally1').supportReports.at(-1).wounded,0);
 report=raw('host').cityReports.at(-1);assert.equal(report.ownScore,report.breakdown.score);await completeReturns('ally1');
 console.log('PASS exact tie excludes expired reserve even when arrival predates battle, regardless of worker order');
 // Genuine rally integration: standing ally links to actual rally settlement; wear belongs only to host.
 clock+=24*H;await sync('host');await sync('enemy');await sync('enemy2');
 t=(await run('ally1',await station('ally1'))).state.supportDuty;clock=t.arriveAtMs;
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 const board=async()=>(await call('enemy','getAllianceRally')).rally;let r=await board();
 await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();
 clock+=R.RALLY_RULES.minAssemblyMs;await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 assert.equal(raw('host').rallyDuty.breakdown.fortificationCondition,D.fortificationCondition(raw('host')));
 const startCondition=D.fortificationCondition(raw('host'));clock=r.arriveAtMs;
 await Promise.all(Array.from({length:10},()=>workers.runRallyDeadlineBatch(w.REALM)));
 report=raw('host').rallyReports.at(-1);sr=raw('ally1').supportReports.at(-1);
 assert.deepEqual(sr.engagement,{kind:'RALLY',battleId:r.id});assert.equal(sr.outcome,report.outcome);
 assert.equal(report.fortWear.damage,Math.min(startCondition,report.outcome==='VICTORY'?1000:2800));
 assert.equal(report.fortWear.after,D.fortificationCondition(raw('host')));
 const missing=clone(raw('host'));delete missing.rallyReports.at(-1).fortWear;assert.throws(()=>assertPlayerIntegrity(missing),/STATE_INTEGRITY_FAILED/);
 await completeReturns('ally1');
 console.log('PASS actual multiplayer rally shares standing reserve outcome, applies capped fortification wear once and rejects missing new report');
 for(const u of users)assertPlayerIntegrity(raw(u));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
