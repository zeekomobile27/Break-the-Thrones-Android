// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let failQueryPath=null;
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 if(p===failQueryPath)throw Error('TEST_QUERY_DOWN');assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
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
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const sync=uid=>call(uid,'syncState');
const root='demoRealms/demo-realm-1',root2='demoRealms/demo-realm-2',palacePath=root+'/governance/palace',courtPath=root+'/governance/royalCourt',calendarPath=root+'/configuration/royalOccasions',player=u=>'demoPlayers/'+u;
const O=require('../lib/occasions'),P=require('../lib/palace'),Q=require('../lib/occasionForecasts'),C=require('../lib/royalCourt');
const worker=api.internalGovernanceMaintenance.runGovernanceDeadlineBatch,H=3600000;
(async()=>{
 const start=Date.parse('2026-12-19T15:00:00Z'),end=start+4*H;clock=start;
 for(const [i,uid] of ['a','b','outsider'].entries()){
  await sync(uid);await call(uid,'joinWorld');const s=clone(docs.get(player(uid)));
  for(const k of Object.keys(s.buildings))s.buildings[k]=15;s.buildings.FARM_1=1;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};
  docs.set(player(uid),s);await sync(uid);
 }
 const alliance=(uid,type,tag,revision)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target:null,mode:type==='CREATE'?'OPEN':null}});
 await alliance('a','CREATE','ROY',0);await alliance('b','JOIN','ROY',1);
 const weekId=(await call('a','getPalace')).palace.weekId;
 for(const u of ['a','b']){
  await call(u,'palaceAction',{type:'JOIN',weekId});const s=await game(u,await sync(u),{type:'RESEARCH',branch:'ECONOMY'});assert(s.state.jobs[0].endsAtMs<end);
 }
 assert.equal((await worker(w.REALM)).palaceClosed,0);
 const frozen=[clone(docs.get(player('a'))),clone(docs.get(player('b')))];
 clock=end+H;
 const closes=await Promise.all(Array.from({length:12},()=>worker(w.REALM)));
 assert.equal(closes.reduce((n,r)=>n+r.palaceClosed,0),1);assert.equal(closes.reduce((n,r)=>n+r.reignsStarted,0),1);
 assert.equal(closes.reduce((n,r)=>n+r.palaceFailed,0),0);assert.equal(docs.get(palacePath).round,null);
 const archivePath=palacePath+'/archives/'+weekId,archive=clone(docs.get(archivePath));assert.equal(archive.winningTag,'ROY');assert.equal(archive.closedAtMs,end);assert.equal(archive.winningPoints,400);
 assert.equal(docs.get(courtPath).kingId,null);assert.equal(docs.get(courtPath).startsAtMs,end);
 assert.deepEqual([docs.get(player('a')),docs.get(player('b'))],frozen);
 assert((await call('a','getPalacePrizes',{weekId})).award.winner);
 assert.equal((await worker('demo-realm-2')).palaceClosed,0);assert(!docs.has(root2+'/governance/royalCourt'));
 console.log('PASS 69 palace: 12 overlapping worker cycles, cutoff scores and immutable award archive, no player login, reign initialized atomically, realm isolation');
 // Bind the authority to the archived winning team, not just a mutable summary.
 docs.set(archivePath,{...archive,winningTag:'BAD'});await assert.rejects(call('a','getRoyalCourt'),err('PALACE_ARCHIVE_INVALID'));
 assert.equal((await worker(w.REALM)).palaceFailed,1);docs.set(archivePath,archive);
 const court=uid=>call(uid,'getRoyalCourt');
 const king=(await call('b','getAlliance',{tag:null})).selfId;
 const cmd=(type,revision,target=null,value=null)=>({operationId:randomUUID(),command:{type,weekId,revision,target,value}});
 await assert.rejects(call('outsider','royalCourtAction',cmd('CROWN',0,king)),err('COURT_CROWN_FORBIDDEN'));
 await call('a','royalCourtAction',cmd('CROWN',0,king));let v=await court('b');assert(v.isKing);
 const original=(await call('outsider','getRoyalEvents')).windows;
 assert(v.patronageOptions.some(x=>x.policy==='HARVEST'));
 // An installed administrator calendar is never overwritten by the king.
 docs.set(calendarPath,{version:1,revision:1,windows:O.defaultCalendar(clock)});
 assert.equal((await court('b')).patronageOptions.length,0);
 await assert.rejects(call('b','royalCourtAction',cmd('SPONSOR',1,null,'HARVEST')),err('COURT_PATRONAGE_UNAVAILABLE'));
 docs.delete(calendarPath);
 await assert.rejects(call('outsider','royalCourtAction',cmd('SPONSOR',1,null,'HARVEST')),err('COURT_KING_REQUIRED'));
 const req=cmd('SPONSOR',1,null,'HARVEST'),same=await Promise.all(Array.from({length:15},()=>call('b','royalCourtAction',req)));
 assert.equal(same.filter(r=>!r.replayed).length,1);const patronage=clone(docs.get(courtPath).patronage),window=patronage.window,eventId=O.windowId(window),forecastPath=root+'/occasionForecasts/'+eventId,finalPath=root+'/occasionFinals/'+eventId;
 assert.equal(window.template,'HARVEST_FAIR_V1');assert.equal(window.startAtMs,patronage.original.startAtMs);assert.equal(window.endAtMs,patronage.original.endAtMs);assert(window.startAtMs>=clock+H&&window.endAtMs<end+7*24*H);
 const after=await call('outsider','getRoyalEvents');assert.equal(after.patronage.tag,'ROY');assert(after.windows.some(x=>x.id===eventId));assert.deepEqual(after.windows.filter(x=>x.startAtMs<window.startAtMs),original.filter(x=>x.startAtMs<window.startAtMs));
 await assert.rejects(call('b','royalCourtAction',cmd('SPONSOR',2,null,'ROADS')),err('COURT_PATRONAGE_UNAVAILABLE'));
 await assert.rejects(game('outsider',await sync('outsider'),{type:'ENROLL_OCCASION',eventId}),err('OCCASION_WINDOW_CHANGED'));
 assert.deepEqual(docs.get(archivePath),archive);
 console.log('PASS 69 patronage: archive tamper denied, leader-only nomination, king-only sponsorship, 15 receipt replays, immutable existing window, administrator priority, fixed schedule and one sponsorship per reign');
 // A later administrative override cannot erase an accepted sponsored event.
 docs.set(calendarPath,{version:1,revision:2,windows:[{...window,template:'SCHOLARS_FORUM_V1'}]});
 assert((await call('outsider','getRoyalEvents')).windows.some(x=>x.id===eventId));
 docs.delete(calendarPath);
 clock=window.startAtMs;let a=await sync('a'),b=await sync('b');
 for(const u of ['a','b']){
  let s=await sync(u),enroll={type:'ENROLL_OCCASION',eventId};
  const prior=clone([...docs]);await call(u,'previewGameAction',{action:enroll,expectedRevision:s.state.revision});assert.deepEqual([...docs],prior);
  s=await game(u,s,enroll);s=await game(u,s,{type:'COLLECT'});
  assert(s.state.activities.occasions.active.progress.collect>=1500);
  s=await game(u,s,{type:'UPGRADE_BUILDING',building:'FARM_1'});
  assert.equal(s.state.activities.occasions.active.achieved,0);assert(s.state.jobs[0].endsAtMs<window.endAtMs);
 }
 let f=(await call('outsider','getRoyalEvents')).forecasts[0];assert.equal(f.status,'PROJECTED');assert.deepEqual(f.tiers,[2,0,0]);assert.deepEqual(f.actual,[0,0,0]);assert.equal(f.participants,2);assert(!JSON.stringify(f).includes('marks'));
 a=await sync('a');a=await game('a',a,{type:'CANCEL_JOB',jobId:a.state.jobs[0].id});
 f=(await call('outsider','getRoyalEvents')).forecasts[0];assert.deepEqual(f.tiers,[1,0,0]);
 a=await game('a',a,{type:'UPGRADE_BUILDING',building:'FARM_1'});
 assert.deepEqual((await call('outsider','getRoyalEvents')).forecasts[0].tiers,[2,0,0]);
 assert.equal((await worker(w.REALM)).occasionsClosed,0);
 const pBefore=clone(docs.get(player('a')));assert.equal(pBefore.activities.occasions.active.achieved,0);
 clock=window.endAtMs+2*H;
 const workers=await Promise.all(Array.from({length:14},()=>worker(w.REALM)));
 assert.equal(workers.reduce((n,r)=>n+r.occasionsClosed,0),1);assert.equal(workers.reduce((n,r)=>n+r.failed,0),0);
 const final=clone(docs.get(finalPath));assert.equal(final.closedAtMs,window.endAtMs);assert.deepEqual(final.tiers,[2,0,0]);assert.equal(final.participants,2);
 assert(!docs.has(forecastPath));assert.deepEqual(docs.get(player('a')),pBefore);assert.equal(docs.get(root+'/royalOccasions/'+eventId).tiers[0],0);
 let publicBoard=await call('outsider','getRoyalEvents');assert.deepEqual(publicBoard.finalHistory.at(-1),final);assert(!JSON.stringify(publicBoard.finalHistory).includes('marks'));
 a=await sync('a');assert.equal(a.state.activities.occasions.active.achieved,1);
 a=await game('a',a,{type:'CLAIM_OCCASION',template:window.template,tier:1,claimNumber:1});
 await assert.rejects(game('a',a,{type:'CLAIM_OCCASION',template:window.template,tier:1,claimNumber:1}),err('OCCASION_REWARD_NOT_AVAILABLE'));
 assert.deepEqual(docs.get(finalPath),final);
 console.log('PASS 69 occasion cutoff: accepted builds and real collection, projection decreases on cancellation, 14 overlapping workers, absent cities included, independent personal claim and immutable public history');
 // King title is tied to current membership, and the accepted decision survives a change of ruler.
 await alliance('b','LEAVE','ROY',2);await alliance('b','JOIN','ROY',3);
 assert.equal((await court('b')).kingId,null);assert((await court('a')).canCrown);
 const leader=(await call('a','getAlliance',{tag:null})).selfId;
 await call('a','royalCourtAction',cmd('CROWN',2,leader));
 assert.deepEqual(docs.get(courtPath).patronage,patronage);
 await assert.rejects(call('a','royalCourtAction',cmd('SPONSOR',3,null,'ROADS')),err('COURT_PATRONAGE_UNAVAILABLE'));
 clock=end+7*24*H;
 const ends=await Promise.all(Array.from({length:10},()=>worker(w.REALM)));
 assert.equal(ends.reduce((n,r)=>n+r.reignsExpired,0),1);assert(!docs.has(courtPath));
 const termArchive=clone(docs.get(root+'/royalCourtArchives/'+weekId));assert.equal(termArchive.expiredAtMs,clock);assert.equal(termArchive.court.kingId,leader);
 v=await court('outsider');assert.equal(v.term,null);assert.equal(v.pastTerms.at(-1).lastAppointedKingId,leader);
 assert.equal(v.pastTerms.at(-1).patronage.window.template,window.template);
 await assert.rejects(call('a','royalCourtAction',cmd('ARRIVAL',3)),err('COURT_NO_TERM'));
 assert.deepEqual(docs.get(root+'/royalCourtArchives/'+weekId),termArchive);
 console.log('PASS 69 reign rollover: verified membership epoch, immutable sponsorship under successor, 10 expiry cycles, archived old appointments, vacant throne and no stale authority');
 // Malformed forecast tasks never block independent due work.
 const lateWindow=O.defaultCalendar(clock).find(x=>x.startAtMs>clock),lateId=O.windowId(lateWindow);
 const enrollment={...lateWindow,id:lateId,joinedAtMs:lateWindow.startAtMs,progress:{},achieved:0};
 const valid=Q.updateOccasionForecast(undefined,w.REALM,enrollment,'a'.repeat(64),0,lateWindow.startAtMs).forecast;
 clock=lateWindow.endAtMs;
 const bad=root+'/occasionForecasts/bad';
 docs.set(bad,{runAtMs:clock-1});
 docs.set(root+'/occasionForecasts/'+lateId,valid);
 docs.set(root+'/occasionFinals/'+lateId,{bad:true});
 const failure=await worker(w.REALM);assert.equal(failure.quarantined,1);assert.equal(failure.deferred,1);assert.equal(failure.failed,2);
 assert(docs.has(root+'/occasionForecastFailures/bad'));assert.equal(docs.get(root+'/occasionForecasts/'+lateId).attempts,1);
 docs.delete(root+'/occasionFinals/'+lateId);clock+=30000;assert.equal((await worker(w.REALM)).occasionsClosed,1);
 assert.equal(docs.get(root+'/occasionFinals/'+lateId).closedAtMs,lateWindow.endAtMs);
 // 500-member aggregate remains bounded, and a missing query cannot stop other realms/workers.
 let bounded;for(let i=1;i<=Q.OCCASION_FORECAST_LIMIT;i++)bounded=Q.updateOccasionForecast(bounded,w.REALM,enrollment,i.toString(16).padStart(64,'0'),i%4,lateWindow.startAtMs).forecast;
 assert.equal(Object.keys(bounded.marks).length,500);assert(Buffer.byteLength(JSON.stringify(bounded))<1048576);
 assert.throws(()=>Q.updateOccasionForecast(bounded,w.REALM,enrollment,'f'.repeat(64),1,lateWindow.startAtMs),/OCCASION_FORECAST_LIMIT/);
 failQueryPath=root+'/occasionForecasts';
 const cycle=await api.internalRealmMaintenance.runRealmMaintenanceCycle(5);failQueryPath=null;
 assert.equal(cycle.realms[0].governance,null);assert.equal(cycle.realms[0].failures[0].worker,'GOVERNANCE');
 assert(cycle.realms[0].war&&cycle.realms[0].world);assert(cycle.realms.slice(1).every(r=>r.governance&&r.failures.length===0));
 console.log('PASS 69 capacity and realm isolation: 500-member bounded projection, overflow rejection, simulated query outage does not stop war, world or other kingdoms');
 assert.equal(typeof api.runGovernanceDeadlineBatch,'undefined');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(worker(w.REALM),err('DEMO_ONLY'));
 console.log('PASS 69 governance resilience: separate corrupt task quarantine and delayed retry, immutable closure, server-only entry and production guard');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
