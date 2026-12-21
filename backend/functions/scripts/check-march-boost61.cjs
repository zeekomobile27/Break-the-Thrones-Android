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
 const C=require('../lib/cityMarch'),B=require('../lib/marchBoosts'),R=require('../lib/rallies'),D=require('../lib/marchDeadlines');
 const users=['alpha','bravo','charlie','captain','member','defender'];
 const homes=[500,600,540,700,720,790];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  for(const t of ['INFANTRY','CAVALRY','ARCHER'])s.troops[t+':1']={available:1600,wounded:0};
  for(const h of ['2','3'])s.heroes[h]={...s.heroes['1'],unlocked:true};
  s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}},'2':{hero:2,units:{'CAVALRY:1':1000}},'3':{hero:3,units:{'ARCHER:1':1000}}};
  s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;docs.set(player(uid),s);await call(uid,'syncState');
 }
 const sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a);
 const preview=async(u,a)=>call(u,'previewGameAction',{expectedRevision:(await sync(u)).state.revision,action:a});
 const tile=(u,x)=>call(u,'getWorldTile',{x,y:520});
 const start=async(u,x,slot)=>({type:'START_CITY_MARCH',x,y:520,slot,targetToken:(await tile(u,x)).cityTarget.token});
 const boost=(marchId,phase='OUTBOUND',item='SPEED_5M')=>({type:'BOOST_CITY_MARCH',marchId,phase,item});
 const queue=root1+'/cityMarchDeadlines/',records=root1+'/cityMarches/';
 const first=await run('alpha',await start('alpha',600,1)),id=first.state.cityMarch.id,oldEnd=first.state.cityMarch.arriveAtMs;
 const second=await run('alpha',await start('alpha',540,2)),other=second.state.extraCityMarches[0];
 clock+=10000;
 const before=await sync('alpha'),movement=before.derived.cityWar.activeMarches.find(t=>t.id===id).movement.progressPpm;
 const req={operationId:randomUUID(),expectedRevision:before.state.revision,action:boost(id)};
 const snapshot=clone([...docs]),q=await call('alpha','previewGameAction',{expectedRevision:before.state.revision,action:req.action});
 assert.deepEqual([...docs],snapshot);assert.equal(q.itemDelta.SPEED_5M,-1);assert.equal(q.fieldAction.boost.savedMs,Math.floor((oldEnd-clock)/4));
 const results=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',req)));
 assert.equal(results.filter(x=>!x.replayed).length,1);
 const after=await sync('alpha'),d=C.cityDuty(after.state,id),newEnd=d.arriveAtMs;
 assert.equal(after.state.inventory.SPEED_5M,before.state.inventory.SPEED_5M-1);
 assert.equal(after.derived.cityWar.activeMarches.find(t=>t.id===id).movement.progressPpm,movement);
 assert.equal(newEnd,oldEnd-q.fieldAction.boost.savedMs);assert.equal(docs.get(queue+id).dueAtMs,newEnd);
 assert.deepEqual(C.cityDuty(after.state,other.id),other);assert.equal(docs.get(player('bravo')).cityMarch.arriveAtMs,newEnd);
 assert.equal(docs.get(records+id).arriveAtMs,newEnd);
 await assert.rejects(run('bravo',boost(id)),err('MARCH_BOOST_PHASE'));
 await assert.rejects(run('alpha',boost(id,'RETURN')),err('MARCH_BOOST_PHASE'));
 await assert.rejects(run('alpha',boost(id,'OUTBOUND','SHIELD_8H')),err('INVALID_MARCH_BOOST'));
 const forged=clone(after.state);forged.cityMarch.outboundBoosts[0].endsAtMs--;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 const badRecord=clone(docs.get(records+id));badRecord.arriveAtMs++;assert.throws(()=>C.checkMarchRecord(badRecord,id));
 assert.equal(C.cityDuty(after.state,id).units['INFANTRY:1'],1000);
 console.log('PASS city boost quote, atomic 20 identical retries, exact inventory debit, defender mirror, deadline advance, continuous position and isolation of second corps');
 for(let i=1;i<5;i++)await run('alpha',boost(id));
 assert.equal(docs.get(player('alpha')).cityMarch.outboundBoosts.length,5);
 await assert.rejects(run('alpha',boost(id)),err('MARCH_BOOST_LIMIT'));
 const {exerciseRecovery,snapshot:recoverySnapshot}=require('./recovery-test-helpers101.cjs');
 await exerciseRecovery(call,docs,'bravo','CITY',[queue+id],'ARRIVAL');
 const originalTask=clone(docs.get(queue+id)),retryPath=root1+'/cityMarchDeadlineRetries/'+id;
 docs.delete(queue+id);docs.set(retryPath,D.retryMarchDeadline(originalTask,1,clock));
 const deferred=recoverySnapshot(docs);assert((await call('alpha','getRecoveryStatus')).rows.some(r=>r.kind==='CITY'&&r.status==='DEFERRED'));
 assert.equal((await call('alpha','recoverDeadlines')).documentsChanged,0);assert.deepEqual(recoverySnapshot(docs),deferred);
 docs.delete(retryPath);docs.set(queue+id,originalTask);
 const cleanRecord=clone(docs.get(records+id));docs.delete(queue+id);docs.set(records+id,{...cleanRecord,arriveAtMs:cleanRecord.arriveAtMs+1});
 const disputed=recoverySnapshot(docs),refused=await call('bravo','recoverDeadlines');assert(refused.rows.some(r=>r.kind==='CITY'&&r.status==='UNVERIFIED'));assert.equal(refused.documentsChanged,0);assert.deepEqual(recoverySnapshot(docs),disputed);
 docs.set(records+id,cleanRecord);assert.equal((await call('bravo','recoverDeadlines')).documentsChanged,1);assert.deepEqual(docs.get(queue+id),originalTask);
 const task=docs.get(queue+id),runner=api.internalCityMaintenance.runCityDeadlineBatch;
 clock=task.dueAtMs-1;await runner(w.REALM);assert(!docs.get(player('alpha')).cityReports?.some(x=>x.id===id));
 clock++;const settled=await Promise.all(Array.from({length:12},()=>runner(w.REALM)));
 assert.equal(settled.reduce((n,s)=>n+s.arrivals,0),1);
 const battle=clone(docs.get(player('alpha')).cityReports.find(x=>x.id===id)),cooldown=docs.get(player('alpha')).cityCooldownUntilMs,returnTask=docs.get(queue+id);
 clock+=5000;const ret=await sync('alpha'),beforeRet=ret.derived.cityWar.activeMarches.find(t=>t.id===id).movement.progressPpm;
 const rq=await preview('alpha',boost(id,'RETURN','SPEED_15M'));assert.equal(rq.itemDelta.SPEED_15M,-1);
 const back=await run('alpha',boost(id,'RETURN','SPEED_15M')),retDuty=C.cityDuty(back.state,id);
 assert.equal(retDuty.returnAtMs,returnTask.dueAtMs-rq.fieldAction.boost.savedMs);assert.equal(back.state.cityCooldownUntilMs,cooldown);
 assert.equal(back.derived.cityWar.activeMarches.find(t=>t.id===id).movement.progressPpm,beforeRet);
 assert.deepEqual(back.state.cityReports.find(x=>x.id===id),battle);assert.equal(docs.get(queue+id).dueAtMs,retDuty.returnAtMs);
 await exerciseRecovery(call,docs,'alpha','CITY',[queue+id],'RETURN');
 console.log('PASS 101 two-sided city deadline recovery: accelerated arrival, preserved deferred retry, verified return, no other corps changes');
 clock=retDuty.returnAtMs;await runner(w.REALM);assert(!C.cityDuty(docs.get(player('alpha')),id));assert(!docs.has(queue+id));
 const troop=docs.get(player('alpha')).troops['INFANTRY:1'];assert.equal(troop.available+troop.wounded,1600);
 console.log('PASS maximum five boosts, early arrival exactly once under concurrent workers, independent return acceleration, preserved cooldown/report/troops and updated return queue');
 clock+=24*3600000;await sync('alpha');const recall=(await run('alpha',await start('alpha',600,1))).state.cityMarch;
 clock+=10000;await run('alpha',boost(recall.id,'OUTBOUND','SPEED_15M'));clock+=60000;
 const advanced=await sync('alpha'),active=C.cityDuty(advanced.state,recall.id),distance=C.cityOutbound(active).at(clock);
 const fresh=await run('alpha',{type:'RECALL_CITY_MARCH',marchId:recall.id}),returned=C.cityDuty(fresh.state,recall.id);
 assert.equal(returned.returnAtMs,clock+Math.max(C.MARCH_RULES.baseMs,Math.ceil(C.marchDuration(active.from,active.to,active.speed)*distance/1000000)));assert.equal(fresh.state.cityReports.find(x=>x.id===recall.id).wounded,0);
 clock=returned.returnAtMs-5000;const noTime=await sync('alpha');assert.equal(noTime.derived.cityWar.activeMarches.find(x=>x.id===recall.id).speedups.length,0);
 await assert.rejects(run('alpha',boost(recall.id,'RETURN')),err('MARCH_BOOST_MINIMUM'));
 clock++;assert.equal((await sync('alpha')).state.cityMarch.returnAtMs,returned.returnAtMs);
 console.log('PASS recall after boost uses distance travelled, not wall time; floor and no-wound return respected');
 // Direct bounds and forged trail checks, including non-owned inventory.
 const single=initialState(clock);single.inventory.SPEED_15M=0;
 assert.throws(()=>B.spendBoost(single,clock,clock+60000,undefined,'OUTBOUND','SPEED_15M',clock),err('MARCH_BOOST_ITEM_NOT_OWNED'));
 single.inventory.SPEED_15M=1;const max=B.spendBoost(single,clock,clock+3600000,undefined,'OUTBOUND','SPEED_15M',clock);
 assert.equal(max.savedMs,900000);assert.equal(single.inventory.SPEED_15M,0);
 assert.throws(()=>B.travelTimeline(clock,clock+3600000,[{...max.steps[0],atMs:clock-1}],'OUTBOUND'),err('MARCH_BOOST_INTEGRITY'));
 assert.throws(()=>E.parseAction({...boost(id),endsAtMs:1}));
 console.log('PASS inventory ownership, absolute saving cap, strict action schema and forged timeline rejection');
 // Cooperative group outbound uses captain inventory, mirrors everyone; return is individually controlled.
 await command('captain','CREATE','AAA',0,null,'OPEN');await command('member','JOIN','AAA',1);
 const target=await tile('captain',790);await run('captain',{type:'OPEN_RALLY',x:790,y:520,slot:1,targetToken:target.cityTarget.token});
 const board=()=>call('captain','getAllianceRally');let r=(await board()).rally;
 await run('member',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=(await board()).rally;
 const rallyBoost=(phase='OUTBOUND',item='SPEED_5M')=>({type:'BOOST_RALLY_MARCH',rallyId:r.id,phase,item});
 await assert.rejects(run('captain',rallyBoost()),err('MARCH_BOOST_PHASE'));
 clock+=R.RALLY_RULES.minAssemblyMs;await run('captain',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=(await board()).rally;
 clock+=10000;const cap=await sync('captain'),member=await sync('member'),def=await sync('defender');
 await assert.rejects(run('member',rallyBoost()),err('RALLY_STAFF_REQUIRED'));await assert.rejects(run('defender',rallyBoost('RETURN')),err('MARCH_BOOST_PHASE'));
 const hold=clone([...docs]),rp=await call('captain','previewGameAction',{expectedRevision:cap.state.revision,action:rallyBoost()});assert.deepEqual([...docs],hold);assert.equal(rp.itemDelta.SPEED_5M,-1);
 const groupReq={operationId:randomUUID(),expectedRevision:cap.state.revision,action:rallyBoost()};
 const group=await Promise.all(Array.from({length:20},()=>call('captain','gameAction',groupReq)));
 assert.equal(group.filter(x=>!x.replayed).length,1);const advancedR=(await board()).rally;
 assert.equal(advancedR.arriveAtMs,r.arriveAtMs-rp.fieldAction.boost.savedMs);
 const sectorView=await sector('captain',Math.floor(700/32),Math.floor(520/32));
 assert.equal(sectorView.rally.active.arriveAtMs,advancedR.arriveAtMs);
 assert.equal(sectorView.rally.active.movement.progressPpm,cap.derived.rally.active.movement.progressPpm);
 assert.equal(sectorView.rally.active.movement.atMs,clock);
 for(const who of ['captain','member','defender']){
  const d=docs.get(player(who)).rallyDuty;assert.equal(d.arriveAtMs,advancedR.arriveAtMs);assert.deepEqual(d.outboundBoosts,advancedR.outboundBoosts);
 }
 assert.equal(docs.get(player('captain')).inventory.SPEED_5M,cap.state.inventory.SPEED_5M-1);assert.equal(docs.get(player('member')).inventory.SPEED_5M,member.state.inventory.SPEED_5M);assert.equal(docs.get(player('defender')).inventory.SPEED_5M,def.state.inventory.SPEED_5M);
 clock=advancedR.arriveAtMs;await Promise.all(Array.from({length:15},(_,i)=>sync(['captain','member','defender'][i%3])));
 for(const who of ['captain','member','defender'])assert.equal(docs.get(player(who)).rallyReports.length,1);
 const originalCaptain=clone(docs.get(player('captain')).rallyDuty),originalMember=clone(docs.get(player('member')).rallyDuty),memberCooldown=docs.get(player('member')).rallyCooldownUntilMs;
 const oldProgress=(await sync('member')).derived.rally.active.movement.progressPpm;const personal=await run('member',rallyBoost('RETURN','SPEED_15M'));assert.equal(personal.derived.rally.active.movement.progressPpm,oldProgress);
 assert(personal.state.rallyDuty.returnAtMs<originalMember.returnAtMs);assert.deepEqual(docs.get(player('captain')).rallyDuty,originalCaptain);assert.equal(personal.state.rallyCooldownUntilMs,memberCooldown);
 clock=personal.state.rallyDuty.returnAtMs;assert(!(await sync('member')).state.rallyDuty);assert((await sync('captain')).state.rallyDuty);
 clock=originalCaptain.returnAtMs;for(const who of ['captain','member','defender']){const s=(await sync(who)).state;assert(!s.rallyDuty);assert.equal(s.troops['INFANTRY:1'].available+s.troops['INFANTRY:1'].wounded,1600);}
 console.log('PASS rally captain-only outbound, 20 retries, all participant/defender mirrors, shared settlement and each member controls only their return');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
