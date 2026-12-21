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
 const S=require('../lib/palaceSiege'),start=Date.parse('2026-12-19T15:00:00Z'),end=start+14400000;
 clock=start;const users=['alpha','beta','holder','guard','outsider'];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:530+i,y:530};docs.set(cp(s.home),{...cell,x:s.home.x,y:s.home.y});
  for(const k of Object.keys(s.buildings))s.buildings[k]=30;
  s.resources={wheat:100000000,iron:100000000,gold:100000000};s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;
  s.troops['INFANTRY:1']={available:1500,wounded:0};s.troops['ARCHER:1']={available:1500,wounded:0};
  s.formations={'1':{hero:1,units:{'INFANTRY:1':i<2?300:750,'ARCHER:1':i<2?200:500}}};
  docs.set(player(uid),s);await call(uid,'syncState');
 }
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('beta','JOIN','AAA',1);await command('holder','CREATE','BBB',0,null,'OPEN');await command('guard','JOIN','BBB',1);
 const board=async u=>(await call(u,'getPalace')).siege,sync=u=>call(u,'syncState');
 const first=await board('alpha'),week=first.weekId;assert.equal(first.phase,'OPEN');assert(first.options[0].eligible);assert(!((await board('outsider')).options[0].eligible));
 const key=root1+'/palaceSieges/'+week;
 const action=(b,slot=1)=>({type:'JOIN_PALACE_SIEGE',weekId:week,tag:b.tag,siegeRevision:b.revision,slot});
 const a=await sync('alpha'),req={operationId:randomUUID(),expectedRevision:a.state.revision,action:action(first)};
 const frozen=clone([...docs]),preview=await call('alpha','previewGameAction',{expectedRevision:a.state.revision,action:req.action});
 assert.deepEqual([...docs],frozen);assert.equal(preview.fieldAction.duty.units['ARCHER:1'],200);
 assert.equal(preview.fieldAction.quote.recovery.phase,'FORECAST');assert.equal(preview.fieldAction.quote.recovery.wounded,60);
 const results=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',req)));assert.equal(results.filter(x=>!x.replayed).length,1);
 const joined=results.find(x=>!x.replayed);let d=joined.state.palaceDuty;
 assert.equal(joined.state.troops['INFANTRY:1'].available,1200);assert.equal(joined.state.troops['ARCHER:1'].available,1300);
 assert.equal(joined.derived.military.command.duties[0].kind,'PALACE');assert.equal(joined.derived.military.command.away,500);
 assert.equal(joined.derived.cityOperations.rows.find(r=>r.kind==='PALACE').phase,'OUTBOUND');
 assert.equal(joined.derived.military.command.slots[0].editLocked,true);
 assert.equal(d.arrivesAtMs,first.options[0].arrivesAtMs);
 const privateView=await board('beta');assert.equal(privateView.duty,null);assert(!JSON.stringify(privateView.board).includes(d.id));
 const report=async u=>(await call(u,'getPalaceSiegeReport',{weekId:week})).report,claimAction={type:'CLAIM_PALACE_SIEGE_PRIZE',weekId:week};
 assert.equal((await report('alpha')).status,'PENDING');
 assert.deepEqual((await report('alpha')).entry.manifest,{'INFANTRY:1':300,'ARCHER:1':200});
 assert.equal((await report('beta')).entry,null);
 await assert.rejects(game('alpha',await sync('alpha'),claimAction),err('PALACE_SIEGE_PRIZE_LOCKED'));
 await assert.rejects(call('beta','getPalaceSiegeReport',{weekId:week+1}),err('PALACE_WEEK_CHANGED'));
 await assert.rejects(call('beta','getPalaceSiegeReport',{weekId:week,id:d.id}),err('INVALID_FIELDS'));
 assert(!JSON.stringify(privateView.board).includes('manifest'));
 await assert.rejects(game('beta',await sync('beta'),action(first)),err('PALACE_SIEGE_REVISION_CONFLICT','aborted'));
 await assert.rejects(game('alpha',await sync('alpha'),{type:'CLEAR_FORMATION',slot:1}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(game('alpha',await sync('alpha'),action(await board('alpha'))),err('PALACE_SIEGE_ALREADY_JOINED'));
 await assert.rejects(game('beta',await sync('beta'),{...action(await board('beta')),tag:'BBB'}),err('PALACE_SIEGE_MEMBERSHIP_REQUIRED'));
 // Acceleration is private, consumes earned inventory, preserves position, and updates the canonical arrival only.
 const boost=(jobId,phase='OUTBOUND',item='SPEED_5M')=>({type:'BOOST_PALACE_MARCH',jobId,phase,item});
 clock+=1000;const beforeBoost=await sync('alpha'),pos=beforeBoost.derived.military.command.duties[0].position,boostAction=boost(d.id),boostReq={operationId:randomUUID(),expectedRevision:beforeBoost.state.revision,action:boostAction};
 assert((await board('alpha')).speedups.options.some(q=>q.item==='SPEED_5M'));assert.equal((await board('beta')).speedups,null);
 await assert.rejects(game('beta',await sync('beta'),boostAction),err('PALACE_SIEGE_DUTY_CHANGED'));
 const beforePreview=clone([...docs]),q=await call('alpha','previewGameAction',{expectedRevision:beforeBoost.state.revision,action:boostAction});assert.deepEqual([...docs],beforePreview);assert.equal(q.itemDelta.SPEED_5M,-1);
 const repeats=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',boostReq)));assert.equal(repeats.filter(x=>!x.replayed).length,1);
 const boosted=repeats.find(x=>!x.replayed),next=boosted.state.palaceDuty;
 assert.equal(boosted.state.inventory.SPEED_5M,beforeBoost.state.inventory.SPEED_5M-1);assert.equal(next.arrivesAtMs,d.arrivesAtMs-q.fieldAction.boost.savedMs);assert.equal(next.returnAtMs,d.returnAtMs);
 assert.deepEqual(boosted.derived.military.command.duties[0].position,pos);assert.deepEqual((await report('alpha')).entry.outboundBoosts,next.outboundBoosts);
 const tampered=clone(docs.get(key)),actor=Object.keys(tampered.entries)[0];tampered.entries[actor].outboundBoosts[0].endsAtMs++;
 assert.throws(()=>S.readSiege(tampered,week),/PALACE_SIEGE_INTEGRITY/);
 d=next;await assert.rejects(game('alpha',await sync('alpha'),boost(d.id,'RETURN')),err('PALACE_SIEGE_TRAVEL_REQUIRED'));
 const b=await game('beta',await sync('beta'),action(await board('beta')));assert.equal(b.state.palaceDuty.tag,'AAA');
 await assert.rejects(command('beta','LEAVE','AAA',2),err('PALACE_SIEGE_MEMBER_RESERVED'));
 const alphaArrival=Math.max(d.arrivesAtMs,b.state.palaceDuty.arrivesAtMs);clock=alphaArrival;
 assert.equal((await board('alpha')).board.holder,'AAA');assert.equal((await board('alpha')).board.winner,null);assert.equal((await board('alpha')).speedups,null);await assert.rejects(game('alpha',await sync('alpha'),boost(d.id)),err('PALACE_SIEGE_TRAVEL_REQUIRED'));
 clock=start+3600000;
 const c=await game('holder',await sync('holder'),action(await board('holder')));
 const g=await game('guard',await sync('guard'),action(await board('guard')));
 const betaArrival=Math.max(c.state.palaceDuty.arrivesAtMs,g.state.palaceDuty.arrivesAtMs);
 clock=betaArrival;assert.equal((await board('holder')).board.holder,'BBB');
 assert.equal((await board('holder')).board.competitive,true);
 clock=end-1;assert(!(await board('outsider')).options[0].eligible);assert.equal((await board('holder')).board.winner,null);
 clock=end;
 const closed=await board('alpha'),rank=closed.board.ranking;
 assert.equal(closed.personal.status,'RETURNING');assert.equal(closed.personal.kind,'PARTICIPANT');
 assert.equal((await report('holder')).kind,'WINNER');
 const palaceMail=async u=>(await call(u,'getRoyalDispatches')).messages.filter(m=>m.category==='PALACE');
 const winNotice=(await palaceMail('holder')).find(m=>m.kind==='PALACE_VICTORY');
 assert(winNotice);assert.equal(winNotice.units,1250);assert.equal(winNotice.target,String(week));assert.equal(winNotice.resourceChange,null);
 assert.equal((await palaceMail('outsider')).length,0);
 assert.equal((await palaceMail('alpha'))[0].kind,'PALACE_PARTICIPATION');
 const mailBefore=await call('holder','getRoyalDispatches');
 await call('holder','royalDispatchAction',{id:winNotice.id,status:'READ',revision:mailBefore.revision});
 assert.equal((await palaceMail('holder'))[0].status,'READ');

 await assert.rejects(game('holder',await sync('holder'),claimAction),err('PALACE_SIEGE_PRIZE_LOCKED'));
 assert.equal(closed.board.winner,'BBB');assert.equal(rank[0].controlMs,end-betaArrival);assert.equal(rank[1].controlMs,betaArrival-alphaArrival);assert.deepEqual(closed.board.changes.map(x=>[x.from,x.to,x.atMs]),[[null,'AAA',alphaArrival],['AAA','BBB',betaArrival]]);
 const court=await call('holder','getRoyalCourt');assert.equal(court.term.tag,'BBB');assert.equal(court.term.weekId,week);
 assert.equal(docs.get(key).result.winner,'BBB');assert.equal((await call('alpha','getRoyalCourt')).term.tag,'BBB');
 assert(court.canCrown);assert(!(await call('alpha','getRoyalCourt')).canCrown);
 const nominee=(await call('guard','getAlliance',{tag:null})).selfId;
 const crown={operationId:randomUUID(),command:{type:'CROWN',weekId:week,revision:0,target:nominee,value:null}};
 await assert.rejects(call('alpha','royalCourtAction',crown),e=>e.code==='failed-precondition');
 const appointed=await call('holder','royalCourtAction',crown);assert.equal(appointed.kingId,nominee);
 assert((await call('guard','getRoyalCourt')).isKing);
 let result=clone(docs.get(key));const altered=clone(result);altered.result.ranking[0].controlMs++;
 docs.set(key,altered);await assert.rejects(board('alpha'),err('PALACE_SIEGE_INTEGRITY'));docs.set(key,result);
 await command('beta','LEAVE','AAA',2);
 // Return acceleration may advance eligibility and release, but never change final ranking or coronation.
 clock=end+1000;const ret0=await sync('guard'),rd=ret0.state.palaceDuty,retAct=boost(rd.id,'RETURN','SPEED_15M'),retPos=ret0.derived.military.command.duties[0].position;
 const retQuote=await call('guard','previewGameAction',{expectedRevision:ret0.state.revision,action:retAct});assert.equal(retQuote.itemDelta.SPEED_15M,-1);
 const ret=await game('guard',ret0,retAct),returned=ret.state.palaceDuty;
 assert.equal(returned.returnAtMs,rd.returnAtMs-retQuote.fieldAction.boost.savedMs);assert.equal(returned.arrivesAtMs,rd.arrivesAtMs);
 assert.deepEqual(ret.derived.military.command.duties[0].position,retPos);assert.deepEqual(docs.get(key).result,result.result);
 const dl=[...docs.values()].find(v=>v?.kind==='PALACE'&&v.eventId===rd.id);assert.equal(dl.dueAtMs,returned.returnAtMs);
 const {exerciseRecovery,snapshot:recoverySnapshot}=require('./recovery-test-helpers101.cjs');
 await exerciseRecovery(call,docs,'guard','PALACE',[root1+'/worldDeadlines/'+dl.id],'RETURN');
 console.log('PASS 101 palace return queue recovery after acceleration, preserves immutable occupation and prize manifest');
 assert.equal((await report('guard')).status,'RETURNING');assert.deepEqual((await report('guard')).entry.returnBoosts,returned.returnBoosts);
 result=clone(docs.get(key));
 const corrupt=clone(result),retActor=Object.keys(corrupt.entries).find(k=>corrupt.entries[k].id===rd.id);corrupt.entries[retActor].returnAtMs++;
 assert.throws(()=>S.readSiege(corrupt,week),/PALACE_SIEGE_INTEGRITY/);
 console.log('PASS 95 palace travel acceleration: private options, immutable preview, 20 replays, continuous movement, canonical trail, immutable winner and rescheduled return worker');
 const worker=api.internalWorldMaintenance.runWorldDeadlineBatch;
 clock=returned.returnAtMs-1;assert.equal((await worker(w.REALM,20)).returns,0);assert.equal((await report('guard')).status,'RETURNING');
 const incoming=await sync('guard'),careBefore=(await report('guard')).recovery;
 assert.equal(careBefore.phase,'CONFIRMED');assert.equal(incoming.derived.military.hospital.palaceIncoming,careBefore.wounded);
 assert.equal(incoming.derived.military.hospital.palaceArrival.returnAtMs,returned.returnAtMs);
 clock++;const early=await worker(w.REALM,20);assert.equal(early.returns,1);assert.equal(early.failed,0);
 assert.equal((await sync('guard')).state.palaceDuty,undefined);assert.equal((await report('guard')).status,'AVAILABLE');
 assert.equal((await sync('guard')).derived.military.hospital.palaceIncoming,0);
 clock=Math.max(...[d,b.state.palaceDuty,c.state.palaceDuty,g.state.palaceDuty].map(v=>v.returnAtMs));
 const done=await worker(w.REALM,20);assert.equal(done.returns,3);assert.equal(done.failed,0);
 for(const uid of users.slice(0,4)){const s=await sync(uid);assert.equal(s.state.palaceDuty,undefined);const care=(await report(uid)).recovery;assert.equal(care.phase,'RETURN_DUE');assert(care.wounded>0);
 for(const k of ['INFANTRY:1','ARCHER:1']){assert.equal(s.state.troops[k].wounded,care.woundedUnits[k]??0);assert.equal(s.state.troops[k].available+s.state.troops[k].wounded,1500);}assert.equal(s.derived.military.command.away,0);}
 assert.equal((await worker(w.REALM,20)).returns,0);
 assert.deepEqual(docs.get(key),result);
 assert.equal((await report('beta')).status,'AVAILABLE');assert.equal((await report('outsider')).status,'NOT_JOINED');
 await assert.rejects(game('outsider',await sync('outsider'),claimAction),err('PALACE_SIEGE_PRIZE_LOCKED'));
 // Actual preview, reward grant and separate immutable claim; membership changes after cutoff do not rewrite eligibility.
 const loser=await sync('beta'),loserBefore=clone([...docs]),lp=await call('beta','previewGameAction',{expectedRevision:loser.state.revision,action:claimAction});
 assert.deepEqual([...docs],loserBefore);assert.equal(lp.balanceDelta.gold,80);assert.equal(lp.itemDelta.SPEED_15M,2);
 const win=await sync('holder'),reqPrize={operationId:randomUUID(),expectedRevision:win.state.revision,action:claimAction};
 const winning=await Promise.all(Array.from({length:20},()=>call('holder','gameAction',reqPrize)));
 const accepted=winning.find(x=>!x.replayed);assert.equal(winning.filter(x=>!x.replayed).length,1);
 assert.equal(accepted.state.resources.gold,win.state.resources.gold+300);assert.equal(accepted.state.inventory.FORGE_MATERIAL,win.state.inventory.FORGE_MATERIAL+2);
 assert.equal((await report('holder')).status,'CLAIMED');assert.equal((await board('holder')).personal.status,'CLAIMED');
 const messages=await palaceMail('holder');
 assert(messages.some(m=>m.id===winNotice.id&&m.status==='READ'));assert(messages.some(m=>m.kind==='PALACE_RETURN_DUE'));
 assert.equal(messages.filter(m=>m.kind==='PALACE_VICTORY').length,1);
 console.log('PASS 94 palace correspondence: private cutoff and return notices, stable read mark after claim, no award through mail, outsider isolated');

 await assert.rejects(game('holder',await sync('holder'),claimAction),err('PALACE_SIEGE_PRIZE_CLAIMED'));
 const lost=await game('beta',loser,claimAction);assert.equal(lost.state.resources.gold,loser.state.resources.gold+80);
 assert.equal((await report('beta')).status,'CLAIMED');assert.deepEqual(docs.get(key),result);
 const claimPath=[...docs.keys()].find(k=>k.startsWith(key+'/claims/')&&docs.get(k).kind==='WINNER'),saved=clone(docs.get(claimPath));
 docs.set(claimPath,{...saved,kind:'PARTICIPANT'});await assert.rejects(report('holder'),err('PALACE_SIEGE_INTEGRITY'));docs.set(claimPath,saved);
 // Reject reward overflow without consuming one-time entitlement, then permit retry.
 const guardBefore=clone(docs.get(player('guard'))),full=clone(guardBefore);full.resources.gold=1000000000000;docs.set(player('guard'),full);
 const guardState=await sync('guard'),beforeOverflow=clone([...docs]);
 await assert.rejects(game('guard',guardState,claimAction),err('BALANCE_LIMIT'));assert.deepEqual([...docs],beforeOverflow);
 assert.equal((await report('guard')).status,'AVAILABLE');
 assert.equal((await sync('guard')).derived.military.hospital.palaceIncoming,0);docs.set(player('guard'),guardBefore);
 const rawRound=clone(result);delete rawRound.result;
 const winnerActor=Object.entries(rawRound.entries).find(([,e])=>e.tag==='BBB')[0];
 const finalized=S.claimSiegePrize(S.readSiege(rawRound,week),winnerActor,undefined,clock);
 assert.deepEqual(finalized.round.result,result.result);assert.equal(finalized.report.status,'CLAIMED');assert.equal(rawRound.result,undefined);
 const badManifest=clone(result);badManifest.entries[winnerActor].manifest['ARCHER:1']++;
 assert.throws(()=>S.readSiege(badManifest,week),/PALACE_SIEGE_INTEGRITY/);
 console.log('PASS 94 occupation reward atomicity: full-balance rejection keeps entitlement, on-demand finalization, malformed manifest denied');
 clock=end+3*604800000;
 assert.equal((await report('holder')).status,'CLAIMED');assert.equal((await report('alpha')).status,'AVAILABLE');
 const late=await game('alpha',await sync('alpha'),claimAction);assert.equal(late.fieldAction.palaceSiegeReport.status,'CLAIMED');
 console.log('PASS 94 occupation prizes: frozen private manifest, no premature/nonmember award, two reward tiers, read-only preview, 20 replays, alliance-change retention, tamper rejection and late archive claim');
 const single=clone(result);delete single.result;single.entries=Object.fromEntries(Object.entries(single.entries).filter(([,e])=>e.tag==='AAA'));single.revision=2;
 assert.equal(S.siegeResult(S.readSiege(single,week),end).winner,null);
 const own=Object.keys(single.entries)[0];assert.equal(S.siegePersonalReport(single,own,undefined,clock).status,'NO_CONTEST');
 const missing=clone(single);delete missing.entries[own].manifest;
 assert.throws(()=>S.readSiege(missing,week),/PALACE_SIEGE_INTEGRITY/);
 const mixed=clone(single);delete mixed.entries[own].recoveryBasis;
 assert.throws(()=>S.readSiege(mixed,week),/PALACE_SIEGE_INTEGRITY/);
 for(const e of Object.values(single.entries)){delete e.manifest;delete e.recoveryBasis;}
 assert.equal(S.readSiege(single,week).entries[own].manifest,undefined);assert.equal(S.siegePersonalReport(single,own,undefined,clock).recovery.wounded,0);
 console.log('PASS 97 palace API: preview, incoming hospital forecast, immutable roster, legacy archive and tamper rejection');

 const synthetic=clone(result);delete synthetic.result;const entries=Object.values(synthetic.entries);
 // All arrive together with equal attack/defense: lexicographically first qualified tag holds and an exact tie cannot dislodge it.
 for(const e of entries){delete e.baseTravelMs;delete e.outboundBoosts;delete e.returnBoosts;e.attack=e.defense=100;e.startedAtMs=start;e.arrivesAtMs=start+60000;e.returnAtMs=end+60000;}
 const tied=S.siegeResult(S.readSiege(synthetic,week),end);
 assert.equal(tied.winner,'AAA');assert.equal(tied.changes.length,1);assert.equal(tied.ranking[0].controlMs,14400000-60000);
 const swapped={...synthetic,entries:Object.fromEntries(Object.entries(synthetic.entries).reverse())};
 assert.deepEqual(tied,S.siegeResult(S.readSiege(swapped,week),end));
 console.log('PASS 93 palace occupation: real mixed troops, unique reservations, 20 replays, private board, army and city agenda, locked alliance, timed occupation, crown, immutable result, offline returns and fallback');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
