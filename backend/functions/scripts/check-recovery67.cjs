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
 const H=require('../lib/hospital'),L=require('../lib/warLoot'),{militaryView}=require('../lib/military'),D=require('../lib/strategy');
 const resources=['wheat','iron','gold'],add=(a,b)=>Object.fromEntries(resources.map(k=>[k,a[k]+b[k]])),sub=(a,b)=>Object.fromEntries(resources.map(k=>[k,a[k]-b[k]])),total=rs=>Object.values(rs).reduce((a,b)=>a+b,0);
 const one='ally1';let s=clone(raw(one));
 s.troops['INFANTRY:1'].wounded=240;s.troops['CAVALRY:3']={available:200,wounded:160};s.troops['ARCHER:5']={available:200,wounded:180};
 // Legacy locked tiers remain treatable; no training unlock or tier conversion.
 docs.set(player(one),s);let old=await sync(one);
 const fast=H.treatmentQuote(raw(one),'FAST',300,clock),elite=H.treatmentQuote(raw(one),'ELITE',300,clock),balanced=H.treatmentQuote(raw(one),'BALANCED',300,clock);
 assert(fast.eligible&&elite.eligible&&balanced.eligible);assert(fast.units['INFANTRY:1']>(elite.units['INFANTRY:1']??0));
 assert.equal(elite.units['ARCHER:5'],180);
 assert.equal(balanced.units['INFANTRY:1'],100);assert.equal(balanced.units['CAVALRY:3'],100);assert.equal(balanced.units['ARCHER:5'],100);
 assert(fast.durationMs<elite.durationMs);
 const action={type:'HEAL_GROUP',priority:'BALANCED',amount:300},before=clone([...docs]);
 let q=await call(one,'previewGameAction',{expectedRevision:old.state.revision,action});assert.deepEqual([...docs],before);assert.deepEqual(q.job.treatment,balanced.units);assert.deepEqual(q.balanceDelta,sub({wheat:0,iron:0,gold:0},balanced.cost));
 const req={operationId:randomUUID(),expectedRevision:old.state.revision,action};
 assert.equal((await Promise.all(Array.from({length:20},()=>call(one,'gameAction',req)))).filter(x=>!x.replayed).length,1);
 let j=raw(one).jobs.find(x=>x.kind==='HEAL_GROUP');assert.deepEqual(j.treatment,balanced.units);
 let next=await sync(one);assert.equal(next.derived.camp.occupied,old.derived.camp.occupied);assert.equal(next.derived.power,old.derived.power);assert.equal(next.derived.military.totals.healing,300);
 for(const k of Object.keys(j.treatment))assert.equal(next.derived.military.tiers.find(t=>t.key===k).counts.healing,j.treatment[k]);
 assert.equal(next.derived.military.hospital.healing,300);
 await assert.rejects(run(one,{type:'HEAL',troop:'INFANTRY',tier:1,amount:1}),err('QUEUE_BUSY'));
 assert.equal(D.speedupMatches('HEAL_GROUP','SPEED_HEAL_15M'),true);assert.equal(D.speedupMatches('HEAL_GROUP','SPEED_TRAIN_15M'),false);
 const forged=clone(raw(one));forged.jobs[0].treatment['INFANTRY:1']++;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 console.log('PASS deterministic three-way treatment priority, locked legacy tiers, exact multi-stack allocation, 20 retries, single queue and army/power conservation');
 const cancBefore=clone(raw(one));await run(one,{type:'CANCEL_JOB',jobId:j.id});
 for(const [k,n] of Object.entries(j.treatment))assert.equal(raw(one).troops[k].wounded,cancBefore.troops[k].wounded+n);
 assert.equal(raw(one).resources.iron,cancBefore.resources.iron+Math.floor(j.cost.iron/2));
 await run(one,action);j=raw(one).jobs.find(x=>x.kind==='HEAL_GROUP');const pre=clone(raw(one));clock=j.endsAtMs;
 const after=await Promise.all(Array.from({length:15},()=>sync(one)));assert(!raw(one).jobs.some(x=>x.id===j.id));
 for(const [k,n] of Object.entries(j.treatment))assert.equal(raw(one).troops[k].available,pre.troops[k].available+n);
 assert.equal(raw(one).completionLog.filter(x=>x.id===j.id).length,1);
 assert.equal(after[0].derived.camp.occupied,old.derived.camp.occupied);
 const test=E.initialState(clock);test.resources={wheat:1,iron:1,gold:0};test.troops['INFANTRY:1']={available:0,wounded:2000};
 const overflow=H.hospitalView(test,clock);assert.equal(overflow.capacity,575);assert.equal(overflow.overflow,1425);assert.equal(overflow.waiting,2000);assert.equal(overflow.options[0].max,0);
 assert.throws(()=>E.applyAction(test,{type:'HEAL_GROUP',priority:'FAST',amount:10},'bad',clock),/INSUFFICIENT_RESOURCES/);
 assert.throws(()=>E.parseAction({...action,units:{'INFANTRY:1':1}}),/INVALID_ACTION_FIELDS/);
 // Council help is granted once per member per job; scoped speedup and full treatment composition are preserved.
 const group={type:'HEAL_GROUP',priority:'FAST',amount:100};await run(one,group);j=raw(one).jobs.find(x=>x.kind==='HEAL_GROUP');
 const dashboard=await call(one,'getAllianceDashboard');assert(dashboard.ownJobs.some(x=>x.id===j.id&&x.kind==='HEAL_GROUP'));
 const asks=await Promise.all(Array.from({length:10},()=>call(one,'requestAllianceHelp',{jobId:j.id})));assert.equal(asks.filter(x=>!x.replayed).length,1);
 const ownerId=dashboard.selfId,deadline=j.endsAtMs;
 const helped=await Promise.all(Array.from({length:12},()=>call('host','giveAllianceHelp',{ownerId,jobId:j.id})));
 assert.equal(helped.filter(x=>!x.replayed).length,1);assert(raw(one).jobs[0].endsAtMs<deadline);
 assert.deepEqual(raw(one).jobs[0].treatment,j.treatment);
 const shortened=raw(one).jobs[0].endsAtMs;const speed=await run(one,{type:'SPEEDUP',jobId:j.id,item:'SPEED_15M'});assert(!speed.state.jobs.some(x=>x.id===j.id)||speed.state.jobs[0].endsAtMs<shortened);if(raw(one).jobs.some(x=>x.id===j.id)){clock=raw(one).jobs[0].endsAtMs;await sync(one);}
 console.log('PASS hospital alliance ticket, one helper credit across 12 retries, speedup and stable group composition');
 console.log('PASS treatment cancellation/refund and 15 concurrent deadline syncs, overflow retained, insufficient resources and client-composition spoof denied');
 // First real city raid: outcome is favorable, treasury protected at commitment and only actual transferred balances are reported.
 let host=clone(raw('host'));host.resources={wheat:500000,iron:200000,gold:100000};host.fortificationLevel=1;docs.set(player('host'),host);
 const target=await tile('enemy',500);assert(!JSON.stringify(target).includes('lootProtection'));assert(!JSON.stringify(target).includes('500000'));
 let attack=(await start()).state.cityMarch;assert.equal(attack.lootVersion,1);assert.deepEqual(raw('host').cityMarch.lootProtection,L.treasuryProtection(host));
 assert(!attack.lootProtection);
 const a0=clone(raw('enemy').resources),d0=clone(raw('host').resources);
 clock=attack.arriveAtMs;let results=await Promise.all(Array.from({length:16},()=>cityWorker(w.REALM)));
 assert.equal(results.reduce((n,r)=>n+r.arrivals,0),1);
 let ar=raw('enemy').cityReports.at(-1),dr=raw('host').cityReports.at(-1);assert.equal(ar.outcome,'VICTORY');assert.equal(dr.outcome,'DEFEAT');
 assert(total(ar.loot.resources)>0);assert.deepEqual(ar.loot,dr.loot);
 assert.deepEqual(sub(raw('enemy').resources,a0),ar.loot.resources);assert.deepEqual(sub(d0,raw('host').resources),dr.loot.resources);
 assert.deepEqual(add(a0,d0),add(raw('enemy').resources,raw('host').resources));
 assert.equal(ar.loot.resources.gold,0);assert.equal(raw('host').resources.gold,100000);
 assert.equal(raw('enemy').treasuryLedger.filter(x=>x.kind==='WAR_LOOT_GAIN'&&x.target===attack.id).length,1);
 const beforeMail=clone([...docs]),attackerMail=(await call('enemy','getRoyalDispatches')).messages.find(x=>x.category==='BATTLE'&&x.atMs===ar.atMs),defenderMail=(await call('host','getRoyalDispatches')).messages.find(x=>x.category==='BATTLE'&&x.atMs===dr.atMs);
 assert.deepEqual(attackerMail.resourceChange,ar.loot.resources);
 assert.deepEqual(defenderMail.resourceChange,Object.fromEntries(Object.entries(dr.loot.resources).map(([k,v])=>[k,v?-v:0])));
 assert.notEqual(attackerMail.id,defenderMail.id);assert.deepEqual([...docs],beforeMail);
 console.log('PASS 70 battle correspondence: committed gain/loss, private identity, read-only treasury, no claim or repeated award');

 const rbad=clone(raw('enemy'));rbad.cityReports.at(-1).loot.capacity++;assert.throws(()=>assertPlayerIntegrity(rbad),/STATE_INTEGRITY_FAILED/);
 clock=raw('enemy').cityMarch.returnAtMs;await cityWorker(w.REALM);assert.deepEqual(sub(raw('enemy').resources,a0),ar.loot.resources);
 console.log('PASS city settlement transfers existing resources once across 16 workers; protected stock, surviving load, paired reports, ledger and no second award on return');
 // A withdrawn attack never touches balances (only existing dispatch supplies).
 clock+=24*3600000;await sync('enemy');await sync('host');attack=(await start()).state.cityMarch;const d1=clone(raw('host').resources),a1=clone(raw('enemy').resources);
 clock+=1000;await run('enemy',{type:'RECALL_CITY_MARCH',marchId:attack.id});assert.deepEqual(raw('host').resources,d1);assert.deepEqual(raw('enemy').resources,a1);assert.equal(raw('enemy').cityReports.at(-1).loot,undefined);
 clock+=24*3600000;await sync('enemy');await sync('host');await sync('enemy2');
 // Shared rally victory; each member receives their own proportional cargo, defender loses aggregate only.
 const hs=clone(raw('host'));hs.resources={wheat:500000,iron:500000,gold:500000};docs.set(player('host'),hs);
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 const board=async()=>(await call('enemy','getAllianceRally')).rally;let r=await board();
 await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();
 clock+=R.RALLY_RULES.minAssemblyMs;await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 const initial={enemy:clone(raw('enemy').resources),enemy2:clone(raw('enemy2').resources),host:clone(raw('host').resources)};
 assert(!JSON.stringify(r).includes('lootProtection'));clock=r.arriveAtMs;
 results=await Promise.all(Array.from({length:12},()=>workers.runRallyDeadlineBatch(w.REALM)));
 assert.equal(results.reduce((n,r)=>n+r.arrivals,0),1);
 const first=raw('enemy').rallyReports.at(-1),second=raw('enemy2').rallyReports.at(-1),def=raw('host').rallyReports.at(-1);
 assert.equal(first.outcome,'VICTORY');assert.equal(second.outcome,'VICTORY');assert.equal(def.outcome,'DEFEAT');
 assert(total(first.loot.resources)>0&&total(second.loot.resources)>0);assert.deepEqual(add(first.loot.resources,second.loot.resources),def.loot.resources);
 assert.equal(first.loot.capacity+second.loot.capacity,def.loot.capacity);
 assert.deepEqual(sub(raw('enemy').resources,initial.enemy),first.loot.resources);assert.deepEqual(sub(raw('enemy2').resources,initial.enemy2),second.loot.resources);assert.deepEqual(sub(initial.host,raw('host').resources),def.loot.resources);
 console.log('PASS two-member rally distributes one conserved transfer by bounded cargo, personal reports and defender ledger; recall is zero transfer');
 // Pure edge tests: warehouse stock, cap headroom, defeated actor, and legacy duties.
 const rich=()=>{const p=E.initialState(clock);p.resources={wheat:1e12,iron:1e12,gold:1e12};return p;};
 const d=rich(),a=rich(),b=rich();b.resources.iron-=5;
 const P=(id,state)=>({id,state,units:{'INFANTRY:1':1000},wounded:{'INFANTRY:1':80}});
 const cap=L.settleLoot(d,{wheat:0,iron:0,gold:0},[P('b',b),P('a',a)],'cap',clock,true);
 assert.equal(total(cap.loss.resources),5);assert.equal(b.resources.iron,1e12);assert.equal(total(cap.receipts.get('a').resources),0);
 const no=L.settleLoot(d,{wheat:0,iron:0,gold:0},[P('a',a)],'defeat',clock,false);assert.equal(total(no.loss.resources),0);
 const protectedD=rich();protectedD.resources={wheat:100,iron:100,gold:100};const poor=E.initialState(clock);assert.equal(total(L.settleLoot(protectedD,{wheat:100,iron:100,gold:100},[P('poor',poor)],'safe',clock,true).loss.resources),0);
 console.log('PASS incoming balance cap does not burn resources, protected balances unchanged, defeated participants receive no resources');
 // Explicitly simulate legacy in-flight city work: no retroactive loot on old duties.
 clock+=24*3600000;await sync('enemy');await sync('enemy2');await sync('host');await sync('ally1');
 attack=(await start()).state.cityMarch;let ea=clone(raw('enemy')),hd=clone(raw('host')),recordPath=root1+'/cityMarches/'+attack.id,record=clone(docs.get(recordPath));
 delete ea.cityMarch.lootVersion;delete hd.cityMarch.lootVersion;delete hd.cityMarch.lootProtection;delete record.lootVersion;
 docs.set(player('enemy'),ea);docs.set(player('host'),hd);docs.set(recordPath,record);
 clock=attack.arriveAtMs;await cityWorker(w.REALM);assert.equal(raw('enemy').cityReports.at(-1).loot,undefined);assert.deepEqual(raw('host').resources,hd.resources);
 console.log('PASS in-flight legacy battle remains on prior rules and cannot transfer treasury resources retroactively');
 // City deadline worker must preserve exact adaptive result shared by allied defend reports.
 clock+=24*3600000;await sync('enemy');await sync('host');
 await run('enemy',{type:'SET_WAR_DOCTRINE',slot:1,doctrine:'ADAPTIVE'});
 await run('ally1',{type:'SET_WAR_DOCTRINE',slot:2,doctrine:'ADAPTIVE'});
 attack=(await start()).state.cityMarch;
 const reserveAction=await send('ally1',2),reserveDuty=(await run('ally1',reserveAction)).state.supportDuty;
 const guard=raw('host').cityMarch,Match=require('../lib/matchup'),expected=Match.resolveMatch([{score:attack.score,profile:attack.profile}],[{score:guard.score,profile:guard.profile},{score:reserveDuty.score,profile:reserveDuty.profile}]);
 assert(expected&&reserveDuty.arriveAtMs<=attack.arriveAtMs);clock=attack.arriveAtMs;await cityWorker(w.REALM);
 assert.deepEqual(raw('host').cityReports.at(-1).match,expected);assert.deepEqual(raw('ally1').supportReports.at(-1).match,expected);assert.deepEqual(raw('enemy').cityReports.at(-1).match,expected);
 assert.equal(raw('enemy').cityReports.at(-1).outcome,expected.attackerWon?'VICTORY':'DEFEAT');
 console.log('PASS deadline-only city settlement retains each allied adaptive profile and uses one authoritative result for every participant');
 for(const u of users)assertPlayerIntegrity(raw(u));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
