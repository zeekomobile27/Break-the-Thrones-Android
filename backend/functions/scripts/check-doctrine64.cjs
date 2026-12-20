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

 const D=require('../lib/combatDoctrine'),W=require('../lib/warProperties');
 const doctrine=(slot,mode)=>({type:'SET_WAR_DOCTRINE',slot,doctrine:mode});
 const fort={type:'UPGRADE_FORTIFICATION'};
 const terms=(u,slot=1)=>W.corpsTerms(raw(u),slot,clock);
 const base=terms('enemy'),before=await sync('enemy'),snapshot=clone([...docs]);
 await call('enemy','previewGameAction',{expectedRevision:before.state.revision,action:doctrine(1,'INFANTRY_GUARD')});
 assert.deepEqual([...docs],snapshot);
 await assert.rejects(run('enemy',{...doctrine(1,'INFANTRY_GUARD'),score:999999}),/INVALID_ACTION_FIELDS|INVALID_FIELDS|UNKNOWN_FIELD|INVALID_ACTION/);
 await assert.rejects(run('enemy',doctrine(4,'INFANTRY_GUARD')),err('INVALID_DOCTRINE'));
 await assert.rejects(run('enemy',doctrine(1,'FAKE')),err('INVALID_DOCTRINE'));
 await run('enemy',doctrine(1,'INFANTRY_GUARD'));
 const focus=terms('enemy');assert.equal(focus.attackScore,base.attackScore+Math.floor(base.attack*8/100));assert.equal(focus.fieldDefenseScore,base.fieldDefenseScore+Math.floor(base.defense*20/100));
 assert.equal(terms('enemy',2).doctrine.doctrine,'BALANCED');assert.equal(focus.speed,base.speed);assert.equal(focus.count,base.count);
 await run('enemy',doctrine(1,'CAVALRY_WING'));assert.equal(terms('enemy').attackScore,base.attackScore);
 const row=(type,count)=>({type,count,attack:count*100,defense:count*90});
 assert.equal(D.doctrineTerms('COMBINED_ARMS',[row('INFANTRY',998),row('CAVALRY',1),row('ARCHER',1)]).attackBonus,0);
 assert.equal(D.doctrineTerms('COMBINED_ARMS',[row('INFANTRY',100),row('CAVALRY',100),row('ARCHER',100)]).defensePercent,18);
 assert.equal(D.doctrineTerms('COMBINED_ARMS',[row('INFANTRY',100),row('CAVALRY',100)]).attackBonus,0);
 await run('enemy',doctrine(1,'INFANTRY_GUARD'));
 console.log('PASS doctrine preview is read-only, strict action fields and IDs, class-only bonuses, per-slot isolation and bounded combined-arms distribution');
 const low=E.initialState(clock);assert.throws(()=>E.applyAction(low,fort,'low',clock),/FORTIFICATION_REQUIREMENTS/);
 const hostBefore=await sync('host'),price=D.fortificationQuote(raw('host')).resources,req={operationId:randomUUID(),expectedRevision:hostBefore.state.revision,action:fort};
 const preview=await call('host','previewGameAction',{expectedRevision:hostBefore.state.revision,action:fort});
 assert.deepEqual(preview.balanceDelta,Object.fromEntries(Object.entries(price).map(([k,v])=>[k,-v])));
 const tries=await Promise.all(Array.from({length:20},()=>call('host','gameAction',req)));assert.equal(tries.filter(r=>!r.replayed).length,1);
 const job=raw('host').jobs.find(j=>j.kind==='FORTIFICATION');assert(job);assert.equal(raw('host').fortificationLevel,undefined);
 assert.equal(raw('host').resources.iron,hostBefore.state.resources.iron-price.iron);
 await assert.rejects(run('host',fort),err('QUEUE_BUSY'));
 assert(require('../lib/strategy').jobQueueBusy(raw('host'),'BUILD','FARM_1'));
 const forged=clone(raw('host'));forged.jobs[0].cost.iron--;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 clock=job.endsAtMs-1;await sync('host');assert.equal(raw('host').fortificationLevel,undefined);
 clock++;await sync('host');assert.equal(raw('host').fortificationLevel,1);assert(!raw('host').jobs.length);assert.equal((await sync('host')).derived.military.warCorps.fortification.power,90);
 const walls=terms('host');assert.equal(walls.fortification.wallBonus,Math.floor(walls.baseWalls*12/100));
 assert.equal(walls.fortification.garrisonBonus,Math.floor(walls.fieldDefenseScore*2/100));
 const j2=(await run('host',fort)).state.jobs[0],bal=raw('host').resources.iron;
 await run('host',{type:'CANCEL_JOB',jobId:j2.id});assert.equal(raw('host').resources.iron,bal+Math.floor(j2.cost.iron/2));assert.equal(raw('host').fortificationLevel,1);
 assert.equal(require('../lib/strategy').speedupMatches('FORTIFICATION','SPEED_BUILD_15M'),true);
 assert.equal(require('../lib/strategy').speedupMatches('FORTIFICATION','SPEED_TRAIN_15M'),false);
 let endState=E.initialState(clock);
 endState.resources={wheat:1000000000,iron:1000000000,gold:1000000000};
 endState.buildings.CASTLE=30;endState.buildings.ROYAL_CAMP=30;
 let t=clock;
 for(let i=1;i<=10;i++){endState=E.applyAction(endState,fort,'fort-'+i,t);t=endState.jobs[0].endsAtMs;endState=E.settle(endState,t);assert.equal(endState.fortificationLevel,i);D.checkDoctrineState(endState);}
 assert.throws(()=>E.applyAction(endState,fort,'fort-11',t),/FORTIFICATION_MAX/);
 endState.fortificationLevel=11;assert.throws(()=>D.checkDoctrineState(endState),/FORTIFICATION_INTEGRITY/);
 console.log('PASS ten permanent levels with increasing requirements and strict level cap');
 console.log('PASS fortification prerequisite, preview, atomic 20 retries, exact costs, shared construction queue, deadline completion, cancellation and scoped speedups');
 // Fortifications completed after launch never strengthen that already committed engagement.
 await run('host',doctrine(1,'INFANTRY_GUARD'));await run('ally1',doctrine(1,'INFANTRY_GUARD'));
 const allyFort=clone(raw('ally1'));allyFort.fortificationLevel=3;assertPlayerIntegrity(allyFort);docs.set(player('ally1'),allyFort);
 let attack=(await start()).state.cityMarch;const defense=clone(raw('host').cityMarch);
 assert.equal(attack.breakdown.doctrine,'INFANTRY_GUARD');assert.equal(defense.breakdown.doctrine,'INFANTRY_GUARD');assert.equal(defense.breakdown.fortificationLevel,1);
 await assert.rejects(run('enemy',doctrine(1,'BALANCED')),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('host',doctrine(1,'BALANCED')),err('FORMATION_OR_HERO_AWAY'));
 await run('host',doctrine(2,'ARCHER_RANK'));
 const incoming=(await run('ally1',await send('ally1'))).state.supportDuty;
 assert.equal(incoming.breakdown.mode,'SUPPORT');assert.equal(incoming.breakdown.walls,0);assert.equal(incoming.breakdown.fortificationBonus,0);
 assert.equal(incoming.score,Math.floor((incoming.breakdown.base+incoming.breakdown.doctrineBonus)*80/100));
 assert(terms('ally1').fortification.garrisonBonus>0);
 const broken=clone(raw('ally1'));broken.supportDuty.breakdown.score++;assert.throws(()=>assertPlayerIntegrity(broken),/STATE_INTEGRITY_FAILED/);
 const old=clone(raw('enemy'));delete old.cityMarch.breakdown;assertPlayerIntegrity(old);
 // Simulate an already paid project completing within the locked window via ordinary speedups.
 const newFort=(await run('host',fort)).state.jobs[0];assert(newFort);
 const help=await call('host','requestAllianceHelp',{jobId:newFort.id});
 const owned=await call('host','getAllianceDashboard');assert(owned.ownJobs.some(j=>j.id===newFort.id));
 const available=await call('ally1','getAllianceHelp');
 const request=available.requests.find(j=>j.jobId===newFort.id);assert(request);
 await call('ally1','giveAllianceHelp',{ownerId:request.ownerId,jobId:newFort.id});
 assert(raw('host').jobs[0].endsAtMs<newFort.endsAtMs);
 const f=clone(raw('host'));f.inventory.SPEED_15M=100;docs.set(player('host'),f);
 while(raw('host').jobs.some(j=>j.id===newFort.id))await run('host',{type:'SPEEDUP',jobId:newFort.id,item:'SPEED_15M'});
 assert.equal(raw('host').fortificationLevel,2);assert.deepEqual(raw('host').cityMarch.breakdown,defense.breakdown);
 clock=attack.arriveAtMs;await Promise.all(Array.from({length:10},()=>cityWorker(w.REALM)));
 const ar=raw('enemy').cityReports.at(-1),dr=raw('host').cityReports.at(-1);
 assert.deepEqual(ar.breakdown,attack.breakdown);assert.deepEqual(dr.breakdown,defense.breakdown);
 assert.equal(ar.otherScore,defense.score+incoming.score);
 assert.equal(ar.outcome,attack.score>defense.score+incoming.score?'VICTORY':'DEFEAT');
 assert.deepEqual(raw('ally1').supportReports.at(-1).breakdown,incoming.breakdown);
 console.log('PASS locked city doctrines, unrelated-slot changes, reserve score excludes walls, corrupt snapshot rejection, legacy in-flight compatibility, fort completion cannot rewrite committed defense, worker/report consistency');
 clock+=24*3600000;await Promise.all(users.map(sync));
 await run('enemy2',doctrine(1,'INFANTRY_GUARD'));
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 const board=async()=>(await call('enemy','getAllianceRally')).rally;
 let r=await board();await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();
 const member=clone(raw('enemy').rallyDuty);assert(member.breakdown.doctrineBonus>0);
 clock+=2*60000;await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 assert.equal(r.defenseScore,null);assert.equal(r.breakdown,undefined);
 const g=raw('host').rallyDuty;assert.equal(g.breakdown.mode,'RALLY_DEFENSE');assert.equal(g.breakdown.scalePercent,160);assert.equal(g.breakdown.fortificationLevel,2);
 const reserve=(await run('ally2',await send('ally2'))).state.supportDuty;
 const total=g.score+reserve.score;
 clock=r.arriveAtMs;await workers.runRallyDeadlineBatch(w.REALM);
 const result=await board();assert.equal(result.defenseScore,total);assert.equal(result.outcome,r.score>total?'VICTORY':'DEFEAT');
 assert.deepEqual(raw('enemy').rallyReports.at(-1).breakdown,member.breakdown);
 assert.deepEqual(raw('host').rallyReports.at(-1).breakdown,g.breakdown);
 // 0.5.84: same real callable receipts, including the 160% defense and allied support.
 for(const [uid,kind] of [['enemy','RALLY'],['host','RALLY'],['ally2','SUPPORT']]){
  const snapshot=await sync(uid),report=snapshot.derived.military.command.reports.find(x=>x.kind===kind);
  assert(report?.breakdown,uid);
  const prior=clone([...docs]),mail=await call(uid,'getRoyalDispatches');
  const entry=mail.messages.find(m=>m.military?.ref===report.ref);
  assert(entry);assert.deepEqual(entry.military,report);assert.deepEqual([...docs],prior);
  const records=kind==='RALLY'?raw(uid).rallyReports:raw(uid).supportReports;
  const source=records.find(x=>x.id===report.id);assert(source);
  assert.deepEqual(report.breakdown,source.breakdown);
  assert.equal(report.breakdown.scalePercent,uid==='host'?160:uid==='ally2'?80:100);
 }
 console.log('PASS 84 real callable rally and allied support dossiers: committed personal breakdown, 160% defense, 80% support, exact private mail and no writes');

 console.log('PASS coalition frozen member doctrines, scaled fortified defense, hidden opponent during travel, reserve integration and report outcome');
 for(const u of users)assertPlayerIntegrity(raw(u));
 console.log('PASS all accounts retain valid resource, army, job, duty and report state');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
