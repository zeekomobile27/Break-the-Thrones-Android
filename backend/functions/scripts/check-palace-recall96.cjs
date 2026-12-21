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
 const S=require('../lib/palaceSiege'),W=require('../lib/worldFieldMissions'),start=Date.parse('2026-12-19T15:00:00Z'),end=start+14400000;
 clock=start;const users=['alpha','beta','third','holder','guard','crown','warden','outsider'];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:530+i,y:530};docs.set(cp(s.home),{...cell,x:s.home.x,y:s.home.y});
  for(const k of Object.keys(s.buildings))s.buildings[k]=30;
  s.resources={wheat:100000000,iron:100000000,gold:100000000};s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;
  s.troops['INFANTRY:1']={available:1500,wounded:0};s.troops['ARCHER:1']={available:1500,wounded:0};s.troops['CAVALRY:1']={available:1500,wounded:0};
  const n=i<3?450:i<5?250:200;
  s.formations={'1':{hero:1,units:{'INFANTRY:1':n,'ARCHER:1':n,'CAVALRY:1':n}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('beta','JOIN','AAA',1);await command('third','JOIN','AAA',2);
 await command('holder','CREATE','BBB',0,null,'OPEN');await command('guard','JOIN','BBB',1);
 await command('crown','CREATE','CCC',0,null,'OPEN');await command('warden','JOIN','CCC',1);
 const sync=u=>call(u,'syncState'),board=async u=>(await call(u,'getPalace')).siege,week=(await board('alpha')).weekId,key=root1+'/palaceSieges/'+week;
 const launch=async u=>{const b=await board(u);return game(u,await sync(u),{type:'JOIN_PALACE_SIEGE',weekId:week,tag:b.tag,siegeRevision:b.revision,slot:1});};
 const report=async u=>(await call(u,'getPalaceSiegeReport',{weekId:week})).report,recall=id=>({type:'RECALL_PALACE_CORPS',jobId:id}),boost=(id,phase)=>({type:'BOOST_PALACE_MARCH',jobId:id,phase,item:'SPEED_15M'});
 const mail=async u=>(await call(u,'getRoyalDispatches')).messages.filter(m=>m.category==='PALACE');
 const a=await launch('alpha'),b=await launch('beta'),t=await launch('third');
 const original=t.state.palaceDuty;clock=start+1000;
 const accelerated=await game('third',await sync('third'),boost(original.id,'OUTBOUND')),trip=accelerated.state.palaceDuty;
 clock=start+Math.floor((trip.arrivesAtMs-start)/2);
 const pre=await sync('third'),pos=pre.derived.military.command.duties[0].position,action=recall(trip.id),req={operationId:randomUUID(),expectedRevision:pre.state.revision,action};
 await assert.rejects(game('outsider',await sync('outsider'),action),err('PALACE_SIEGE_DUTY_CHANGED'));
 const before=clone([...docs]),q=await call('third','previewGameAction',{expectedRevision:pre.state.revision,action});assert.deepEqual([...docs],before);assert.deepEqual(q.balanceDelta,{wheat:0,iron:0,gold:0});assert.deepEqual(q.itemDelta,{});
 const results=await Promise.all(Array.from({length:20},()=>call('third','gameAction',req)));assert.equal(results.filter(v=>!v.replayed).length,1);
 const recalled=results.find(v=>!v.replayed),d=recalled.state.palaceDuty;
 assert.equal(d.recallAtMs,clock);assert(d.returnAtMs<original.returnAtMs);assert.deepEqual(recalled.derived.military.command.duties[0].position,pos);
 assert.equal(recalled.derived.military.command.duties[0].phase,'RETURNING');assert.equal(recalled.derived.military.command.away,1350);
 const field=(await call('third','getSector',{cx:15,cy:15,after:null})).fieldMissions.find(m=>m.kind==='PALACE');
 assert.equal(field.workEndsAtMs,clock);assert(field.motion.turnPpm>0&&field.motion.turnPpm<1000000);
 assert.equal((await report('third')).status,'WITHDRAWING');assert.equal((await report('third')).recovery.wounded,0);assert.equal(recalled.fieldAction.recovery.wounded,0);assert.equal((await report('third')).reward,null);assert.deepEqual((await report('third')).participation,{arrivedAtMs:null,leftAtMs:clock,presenceMs:0});
 const attendance=(await board('outsider')).attendance.find(r=>r.tag==='AAA');assert.deepEqual(attendance,{tag:'AAA',registered:3,atSite:0,enRoute:2,withdrawn:1,qualified:false,slotsLeft:2});
 assert((await mail('third')).some(m=>m.kind==='PALACE_WITHDRAWAL'));assert.equal((await mail('outsider')).length,0);
 assert(!JSON.stringify((await board('outsider')).board).includes(d.id));
 await assert.rejects(game('third',await sync('third'),recall(d.id)),err('PALACE_SIEGE_RECALL_UNAVAILABLE'));
 await assert.rejects(game('third',await sync('third'),boost(d.id,'OUTBOUND')),err('PALACE_SIEGE_TRAVEL_REQUIRED'));
 await assert.rejects(command('third','LEAVE','AAA',3),err('PALACE_SIEGE_MEMBER_RESERVED'));
 // Acceleration during the recalled return retains its original partial route and changes only the deadline.
 clock+=1000;const oldBack=await sync('third'),backPos=oldBack.derived.military.command.duties[0].position,back=await game('third',oldBack,boost(d.id,'RETURN')),rd=back.state.palaceDuty;
 assert(rd.returnAtMs<d.returnAtMs);assert.equal(rd.recallAtMs,d.recallAtMs);assert.deepEqual(back.derived.military.command.duties[0].position,backPos);
 const task=[...docs.values()].find(v=>v?.kind==='PALACE'&&v.eventId===d.id);assert.equal(task.dueAtMs,rd.returnAtMs);
 const worker=api.internalWorldMaintenance.runWorldDeadlineBatch;
 clock=rd.returnAtMs-1;assert.equal((await worker(w.REALM,20)).returns,0);assert.equal((await report('third')).status,'WITHDRAWING');
 clock++;assert.equal((await worker(w.REALM,20)).returns,1);const restored=await sync('third');assert(!restored.state.palaceDuty);
 for(const k of ['INFANTRY:1','ARCHER:1','CAVALRY:1'])assert.equal(restored.state.troops[k].available,1500);
 assert.equal((await report('third')).status,'WITHDRAWN');assert((await mail('third')).some(m=>m.kind==='PALACE_RETURN_DUE'));
 await assert.rejects(launch('third'),err('PALACE_SIEGE_ALREADY_JOINED'));
 const bad=clone(docs.get(key)),third=Object.keys(bad.entries).find(k=>bad.entries[k].id===rd.id);bad.entries[third].recallAtMs=rd.startedAtMs;assert.throws(()=>S.readSiege(bad,week),/PALACE_SIEGE_INTEGRITY/);
 console.log('PASS 96 outbound recall: mixed roster, immutable quote, 20 replays, no refund, partial route, recalled return boost, scheduler, no repeated enrollment, private correspondence');
 clock=Math.max(clock,a.state.palaceDuty.arrivesAtMs,b.state.palaceDuty.arrivesAtMs);
 assert.equal((await board('alpha')).board.holder,'AAA');assert.equal((await board('alpha')).board.ranking.find(r=>r.tag==='AAA').arrived,2);
 // Two rival teams qualify, but the original holder keeps its historical control.
 clock=start+3600000;const h=await launch('holder'),g=await launch('guard'),c=await launch('crown'),v=await launch('warden');
 clock=Math.max(h.state.palaceDuty.arrivesAtMs,g.state.palaceDuty.arrivesAtMs,c.state.palaceDuty.arrivesAtMs,v.state.palaceDuty.arrivesAtMs)+60000;
 const beforeWithdrawal=(await board('alpha')).board;assert.equal(beforeWithdrawal.holder,'AAA');const oldControl=beforeWithdrawal.ranking.find(r=>r.tag==='AAA').controlMs;
 const beforeStation=await sync('alpha'),station=await game('alpha',beforeStation,recall(a.state.palaceDuty.id)),stationDuty=station.state.palaceDuty;
 assert.equal(station.fieldAction.recall.turnPpm,1000000);assert.deepEqual(station.derived.military.command.duties[0].position,{x:500,y:500});
 const publicAfter=await board('holder'),after=publicAfter.board;assert.deepEqual(publicAfter.attendance.find(r=>r.tag==='AAA'),{tag:'AAA',registered:3,atSite:1,enRoute:0,withdrawn:2,qualified:false,slotsLeft:2});assert.equal(after.holder,'BBB');assert.equal(after.ranking.find(r=>r.tag==='AAA').arrived,1);assert.equal(after.ranking.find(r=>r.tag==='AAA').controlMs,oldControl);assert.equal((await report('alpha')).participation.presenceMs,clock-a.state.palaceDuty.arrivesAtMs);
 const treatment=(await report('alpha')).recovery,expectedBps=Math.min(1200,Math.floor((clock-a.state.palaceDuty.arrivesAtMs)/900000)*100);
 assert.equal(treatment.rateBps,expectedBps);assert.equal(treatment.wounded,Math.floor(1350*expectedBps/10000));assert(treatment.wounded>0);
 assert.deepEqual(station.fieldAction.recovery,treatment);assert.equal(station.derived.military.hospital.palaceIncoming,treatment.wounded);
 assert.deepEqual(after.changes.at(-1).from,'AAA');assert.equal(after.changes.at(-1).to,'BBB');
 // Simulate a sole qualified team withdrawing: a vacant interval is not credited to any team.
 const single=clone(docs.get(key));single.entries=Object.fromEntries(Object.entries(single.entries).filter(([,e])=>e.tag==='AAA'));single.revision=3;
 const vacant=S.siegeResult(S.readSiege(single,week),end);assert.equal(vacant.holder,null);assert.equal(vacant.changes.at(-1).to,null);assert.equal(vacant.winner,null);assert.equal(vacant.ranking[0].controlMs,oldControl);
 // Exact simultaneous arrivals/departures: aggregate first, one transition,
 // and no false tick of control. Immediate and arrival-boundary recalls count zero.
 const tiedRound=clone(docs.get(key));delete tiedRound.result;
 const source=Object.entries(tiedRound.entries).filter(([,e])=>['AAA','BBB'].includes(e.tag)).slice(0,5);
 tiedRound.entries=Object.fromEntries(source);tiedRound.revision=source.length;
 for(const [id,e] of source){
  delete e.baseTravelMs;delete e.outboundBoosts;delete e.returnBoosts;delete e.recallAtMs;
  e.startedAtMs=start;e.arrivesAtMs=start+(e.tag==='AAA'?60000:120000);e.returnAtMs=end+e.arrivesAtMs-start;
  if(e.tag==='AAA'){e.recallAtMs=start+120000;e.returnAtMs=e.recallAtMs+60000;}
 }
 const simultaneous=S.siegeResult(S.readSiege(tiedRound,week),end);assert.equal(simultaneous.holder,'BBB');assert.equal(simultaneous.changes.length,2);assert.equal(simultaneous.changes[1].atMs,start+120000);assert.equal(simultaneous.changes[1].to,'BBB');assert.equal(simultaneous.ranking.find(r=>r.tag==='AAA').controlMs,60000);
 const boundary=clone(tiedRound),firstActor=source[0][0],firstEntry=boundary.entries[firstActor];firstEntry.recallAtMs=firstEntry.arrivesAtMs;firstEntry.returnAtMs=firstEntry.recallAtMs+60000;
 assert.equal(S.siegePersonalReport(S.readSiege(boundary,week),firstActor,undefined,end).participation.arrivedAtMs,null);
 firstEntry.recallAtMs=start;firstEntry.returnAtMs=start+1000;assert.equal(S.siegePersonalReport(S.readSiege(boundary,week),firstActor,undefined,end).participation.presenceMs,0);
 // Simultaneous recall events are deterministic across insertion order.
 const mirror=clone(docs.get(key));mirror.entries=Object.fromEntries(Object.entries(mirror.entries).reverse());assert.deepEqual(S.siegeResult(mirror,clock),after);
 clock=stationDuty.returnAtMs;assert.equal((await worker(w.REALM,20)).returns,1);assert.equal((await report('alpha')).status,'WITHDRAWN');
 const settledAlpha=await sync('alpha');for(const k of Object.keys(stationDuty.units)){
  const row=settledAlpha.state.troops[k];assert.equal(row.available+row.wounded,1500);assert.equal(row.wounded,treatment.woundedUnits[k]??0);
 }
 assert.equal(settledAlpha.derived.military.hospital.palaceIncoming,0);assert.equal((await mail('alpha')).find(m=>m.kind==='PALACE_RETURN_DUE').wounded,treatment.wounded);
 console.log('PASS 97 on-site recall: treatment freezes at recall, actual tier split, mail and hospital agree');
 clock=end;const final=(await board('holder')).board;assert(final.competitive);assert.equal(final.winner,'BBB');assert.equal(final.ranking.find(r=>r.tag==='AAA').controlMs,oldControl);
 assert.equal((await report('beta')).status,'UNQUALIFIED');assert.equal((await report('alpha')).reward,null);
 assert.equal((await call('holder','getRoyalCourt')).term.tag,'BBB');
 await assert.rejects(game('holder',await sync('holder'),recall(h.state.palaceDuty.id)),err('PALACE_SIEGE_RECALL_UNAVAILABLE'));
 const claim={type:'CLAIM_PALACE_SIEGE_PRIZE',weekId:week};await assert.rejects(game('alpha',await sync('alpha'),claim),err('PALACE_SIEGE_PRIZE_LOCKED'));await assert.rejects(game('third',await sync('third'),claim),err('PALACE_SIEGE_PRIZE_LOCKED'));
 const archive=clone(docs.get(key));clock=Math.max(h.state.palaceDuty.returnAtMs,g.state.palaceDuty.returnAtMs,b.state.palaceDuty.returnAtMs,c.state.palaceDuty.returnAtMs,v.state.palaceDuty.returnAtMs);
 assert.equal((await worker(w.REALM,20)).returns,5);assert.equal((await worker(w.REALM,20)).returns,0);
 assert.deepEqual(docs.get(key),archive);assert.equal((await report('holder')).kind,'WINNER');assert.equal((await report('crown')).kind,'PARTICIPANT');
 for(const uid of users){const state=await sync(uid);assertPlayerIntegrity(state.state);assert(!state.state.palaceDuty);}
 console.log('PASS 96 occupation withdrawal: historical control, deterministic simultaneous events, vacancy, competing qualified teams, crown, no withdrawn or unqualified prize, exact tier return and immutable final ledger');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
