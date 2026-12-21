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
 const C=require('../lib/landContests'),W=require('../lib/worldLand');
 clock=Date.parse('2026-12-14T00:30:00Z');
 for(const [i,uid] of ['alpha','beta','holder','guard','outsider'].entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:500+i*4,y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=15;s.resources={wheat:1000000,iron:1000000,gold:1000000};
  s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 const tile=(u,x,y)=>call(u,'getWorldTile',{x,y}),sync=u=>call(u,'syncState'),land=async(u,type,x,y)=>game(u,await sync(u),{type,x,y,landRevision:(await tile(u,x,y)).landRevision});
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('beta','JOIN','AAA',1);await command('holder','CREATE','BBB',0,null,'OPEN');await command('guard','JOIN','BBB',1);
 await land('alpha','PLANT_FLAG',511,521);await land('alpha','CLAIM_LAND',512,521);
 await land('holder','PLANT_FLAG',515,521);await land('holder','CLAIM_LAND',514,521);await land('holder','CLAIM_LAND',513,521);
 const p={x:513,y:521},get=u=>tile(u,p.x,p.y),contestPath=root1+'/landContests/'+w.tileKey(p.x,p.y);
 const worker=api.internalWorldMaintenance.runWorldDeadlineBatch;
 const {worldDeadlineKey}=require('../lib/worldDeadlines'),wild=require('../lib/wildlifeMap'),base=root1+'/worldDeadlines/';
 const tasks=()=>[...docs].filter(([k])=>k.startsWith(base));
 assert.equal(typeof api.runWorldDeadlineBatch,'undefined');
 await assert.rejects(worker(w.REALM,21),/WORLD_DEADLINE_INVALID_BATCH/);
 // Contest and each participant's release are registered in the same accepted operation.
 clock+=C.CONTEST_RULES.minAgeMs;
 const make=(v,type)=>({type,x:v.x,y:v.y,landRevision:v.landRevision,contestRevision:v.contestRevision,...(type==='RESOLVE_LAND_CONTEST'?{}:{slot:1})});
 const open=make(await get('alpha'),'OPEN_LAND_CONTEST');
 const a=await sync('alpha'),op=randomUUID(),req={action:open,expectedRevision:a.state.revision,operationId:op};
 const before=clone([...docs]);await call('alpha','previewGameAction',{action:open,expectedRevision:a.state.revision});assert.deepEqual([...docs],before);
 const launches=await Promise.all(Array.from({length:12},()=>call('alpha','gameAction',req)));assert.equal(launches.filter(x=>!x.replayed).length,1);
 await game('beta',await sync('beta'),make(await get('beta'),'JOIN_LAND_CONTEST'));
 await game('guard',await sync('guard'),make(await get('guard'),'JOIN_LAND_CONTEST'));
 const contest=clone(docs.get(contestPath));assert.equal(tasks().length,4);
 const {exerciseRecovery,snapshot:recoverySnapshot}=require('./recovery-test-helpers101.cjs');
 await exerciseRecovery(call,docs,'alpha','LAND',[base+worldDeadlineKey(w.REALM,'CONTEST',p,contest.id,null),base+worldDeadlineKey(w.REALM,'DUTY',p,contest.id,'alpha')]);
 assert(!docs.get(player('holder')).landDuty);
 await exerciseRecovery(call,docs,'holder','CONTEST',[base+worldDeadlineKey(w.REALM,'CONTEST',p,contest.id,null)],'SETTLEMENT');
 console.log('PASS 101 contest settlement and personal release task restoration with verified territory, ownership and index');
 const field=require('../lib/worldFieldMissions'),beforeFields=clone([...docs]);
 for(const u of ['alpha','beta','guard']){
  const d=docs.get(player(u)).landDuty,rows=(await sector(u,16,16)).fieldMissions;
  const command=require('../lib/corpsCommand').corpsCommandView(docs.get(player(u)),clock);
  assert.equal(command.duties[0].phase,'RESERVED');assert.equal(command.duties[0].kind,'CONTEST');
  assert.equal(command.slots[0].editLocked,true);assert.equal(command.away,1000);
  assert.equal(rows.length,1);const m=rows[0];assert.equal(m.id,d.id);assert.equal(m.kind,'CONTEST');assert.equal(m.unitCount,1000);assert.equal(m.arrivesAtMs,null);assert.equal(m.returnAtMs,null);
  assert.equal(field.fieldMissionPhase(m,clock),'RESERVED');assert.equal(field.fieldMissionPhase(m,d.endsAtMs),'EXPIRED');
 }
 assert.deepEqual((await sector('outsider',16,16)).fieldMissions,[]);assert.deepEqual([...docs],beforeFields);
 console.log('PASS 79 contest reservation: three participants see only their own formation, no invented travel, deadline and read-only sector');
 assert.equal((await worker(w.REALM)).examined,0);
 assert.equal((await worker('demo-realm-2')).examined,0);
 assert.equal(docs.get(player('alpha')).troops['INFANTRY:1'].available,200);
 clock=contest.endsAtMs+5400000;
 const done=await Promise.all(Array.from({length:10},()=>worker(w.REALM)));
 assert.equal(done.reduce((n,r)=>n+r.contests,0),1);assert.equal(done.reduce((n,r)=>n+r.returns,0),3);
 assert.equal(done.reduce((n,r)=>n+r.failed,0),0);assert.equal(tasks().length,0);
 for(const u of ['alpha','beta','guard']){assert.equal(docs.get(player(u)).troops['INFANTRY:1'].available,1200);assert(!docs.get(player(u)).landDuty);}
 const closed=docs.get(contestPath);assert.equal(closed.resolvedAtMs,contest.endsAtMs);assert.equal(closed.winner,'AAA');
 assert.equal(closed.cooldownUntilMs,contest.endsAtMs+C.CONTEST_RULES.cooldownMs);
 assert.equal((await get('outsider')).territory.tag,'AAA');assert.equal((await get('outsider')).territory.claimedAtMs,contest.endsAtMs);
 assert.equal((await get('outsider')).contestHistory.length,1);
 assert.deepEqual(docs.get(root1+'/landContestArchive/'+contest.id),closed);
 assert.equal((await sector('alpha',16,16)).contests.length,0);
 await land('alpha','CLAIM_LAND',512,522); // Locks really released.
 console.log('PASS 68 world worker: 12 launch retries, 10 competing sweeps, three absent players returned intact, deadline-based ownership/cooldown/archive/index, no client finalizer, kingdom isolation');
 // Old or manually finalised events leave release tasks safely collectible.
 clock=closed.cooldownUntilMs;const reopen=make(await get('holder'),'OPEN_LAND_CONTEST');
 await game('holder',await sync('holder'),reopen);const second=clone(docs.get(contestPath));clock=second.endsAtMs+60000;
 await game('outsider',await sync('outsider'),make(await get('outsider'),'RESOLVE_LAND_CONTEST'));
 assert.equal(docs.get(contestPath).resolvedAtMs,second.endsAtMs);assert.equal(tasks().length,1);
 const returned=await sync('holder');assert.equal(returned.state.troops['INFANTRY:1'].available,1200);
 assert.equal((await worker(w.REALM)).skipped,1);assert.equal(tasks().length,0);
 console.log('PASS 68 manual fallback and stale duty: identical cutoff, released once, no duplicate archive or troops');
 // Wildlife deadline survives the former lease expiry; no other player can overwrite it.
 const anchor=wild.wildAnchor(16,16),site={x:anchor.x,y:anchor.y},tier=wild.wildTier(site);
 const launchWild=async u=>{const s=await sync(u),t=await tile(u,site.x,site.y),action={type:'START_WILD_AUTO',...site,slot:1,spawnRevision:t.creature.revision};return game(u,s,action);};
 const first=await launchWild('alpha'),trip=first.state.wildlife.active,leasePath=root1+'/wildlife/'+w.tileKey(site.x,site.y),taskPath=base+worldDeadlineKey(w.REALM,'WILD',site,trip.id,'alpha');
 assert.equal(trip.autoVersion,1);assert.equal(docs.get(taskPath).dueAtMs,trip.readyAtMs);
 await exerciseRecovery(call,docs,'alpha','WILD',[taskPath],'RETURN');
 // Missing queue cannot be rebuilt from a corrupt lease or another account.
 const goodLease=clone(docs.get(leasePath)),goodTask=clone(docs.get(taskPath));docs.delete(taskPath);docs.set(leasePath,{...goodLease,revision:goodLease.revision+1});
 const broken=recoverySnapshot(docs);const blocked=await call('alpha','recoverDeadlines');assert.equal(blocked.unverified,1);assert.equal(blocked.documentsChanged,0);
 assert.equal((await call('beta','recoverDeadlines')).documentsChanged,0);assert.deepEqual(recoverySnapshot(docs),broken);
 docs.set(leasePath,goodLease);assert.equal((await call('alpha','recoverDeadlines')).documentsChanged,1);assert.deepEqual(docs.get(taskPath),goodTask);
 console.log('PASS 101 wilderness queue restoration refuses damaged canonical lease or other account and never awards during recovery');
 const activeHunt=first.derived.military.command.duties[0];assert.equal(activeHunt.kind,'WILDLIFE');assert.equal(activeHunt.phase,'OUTBOUND');
 assert.equal(first.derived.military.command.slots[0].editLocked,true);
 await assert.rejects(call('alpha','previewGameAction',{expectedRevision:first.state.revision,action:{type:'CLEAR_FORMATION',slot:1}}),err('FORMATION_OR_HERO_AWAY'));
 assert.equal(docs.get(leasePath).autoVersion,1);assert.equal((await worker(w.REALM)).examined,0);
 const beforeHunt=clone([...docs]),hunter=(await sector('alpha',16,16)).fieldMissions;
 assert.equal(hunter.length,1);const hunt=hunter[0];assert.equal(hunt.id,trip.id);assert.equal(hunt.kind,'WILDLIFE');
 assert.equal(hunt.arrivesAtMs,trip.readyAtMs-tier.workMs);assert.equal(hunt.workEndsAtMs,trip.readyAtMs);assert.equal(hunt.returnAtMs,null);
 assert.equal(hunt.visibleUntilMs,trip.readyAtMs);assert.equal(field.fieldMissionPhase(hunt,clock),'OUTBOUND');
 assert.equal(field.fieldMissionPhase(hunt,hunt.arrivesAtMs),'WORKING');assert.equal(field.fieldMissionPhase(hunt,trip.readyAtMs),'EXPIRED');
 assert.deepEqual((await sector('beta',16,16)).fieldMissions,[]);assert.deepEqual([...docs],beforeHunt);
 clock=hunt.arrivesAtMs;assert.deepEqual((await sector('alpha',16,16)).fieldMissions,[hunt]);assert.deepEqual([...docs],beforeHunt);
 clock=trip.readyAtMs;assert.deepEqual((await sector('alpha',16,16)).fieldMissions,[hunt]);assert.deepEqual([...docs],beforeHunt);
 console.log('PASS 80 contest and hunt registry: exact reserved forces and deadline, slot editing forbidden while wildlife is active');
 console.log('PASS 79 wildlife field projection: actual automatic hunt travel and work, server cutoff, no fake return, privacy and reads do not settle rewards');
 clock=trip.expiresAtMs+2*86400000;
 const freshOther=await tile('beta',site.x,site.y);assert.equal(freshOther.creature.phase,'ENGAGED');assert(freshOther.creature.formations[0].blockers.includes('WILD_NOT_AVAILABLE'));
 await assert.rejects(game('alpha',first,{type:'CANCEL_WILD',...site,jobId:trip.id}),err('WILD_SYNC_REQUIRED'));
 const pBefore=clone(docs.get(player('alpha'))),sweeps=await Promise.all(Array.from({length:12},()=>worker(w.REALM)));
 assert.equal(sweeps.reduce((n,r)=>n+r.wildlife,0),1);assert.equal(sweeps.reduce((n,r)=>n+r.failed,0),0);
 const after=docs.get(player('alpha'));assert(!after.wildlife.active);assert.equal(after.wildlife.history.at(-1).atMs,trip.readyAtMs);assert.equal(after.wildlife.completed,1);
 assert.equal(after.troops['INFANTRY:1'].available,1200);
 for(const k of Object.keys(tier.reward))assert.equal(after.resources[k],pBefore.resources[k]+tier.reward[k]);
 assert.equal(docs.get(leasePath).respawnAtMs,trip.readyAtMs+tier.respawnMs);assert.equal((await tile('beta',site.x,site.y)).creature.phase,'AVAILABLE');
 assert.equal(tasks().length,0);assert.equal(after.treasuryLedger.at(-1).kind,'COMPLETE_WILD_AUTO');assert.deepEqual(after.wildlife.history.at(-1).reward,tier.reward);
 console.log('PASS 68 wildlife: absent player, delayed beyond lease grace, fixed return/respawn, no lease overwrite, exact once-only reward and troop return under 12 sweeps');
 // Cancellation before cutoff deletes work; delayed sync settles another trip even without a worker.
 const secondWild=await launchWild('beta'),cancelTrip=secondWild.state.wildlife.active;
 await game('beta',secondWild,{type:'CANCEL_WILD',...site,jobId:cancelTrip.id});
 assert(!docs.get(player('beta')).wildlife.active);assert.equal(tasks().length,0);assert.equal(docs.get(player('beta')).wildlife.completed,0);
 clock=docs.get(leasePath).respawnAtMs;const third=await launchWild('beta'),thirdTrip=third.state.wildlife.active;
 clock=thirdTrip.readyAtMs;const synced=await sync('beta');
 assert.equal(synced.state.wildlife.completed,1);assert.equal(synced.state.wildlife.history.at(-1).atMs,thirdTrip.readyAtMs);assert.equal(tasks().length,0);
 assert.equal((await worker(w.REALM)).wildlife,0);
 console.log('PASS 68 wildlife: early cancellation deletes job, sync fallback settles from authoritative lease, no later repeated reward');
 // Structural corruption is quarantined; canonical task with a temporarily bad lease backs off and recovers.
 clock=docs.get(leasePath).respawnAtMs;const fourth=await launchWild('alpha'),ft=fourth.state.wildlife.active,good=clone(docs.get(leasePath)),fp=base+worldDeadlineKey(w.REALM,'WILD',site,ft.id,'alpha');
 clock=ft.readyAtMs;docs.set(base+'malformed',{runAtMs:clock-1,kind:'UNKNOWN'});
 docs.set(leasePath,{...good,revision:good.revision+1});
 const paused=await worker(w.REALM);
 assert.equal(paused.quarantined,1);assert.equal(paused.deferred,1);assert.equal(paused.failed,2);
 assert(!docs.has(base+'malformed'));assert(docs.has(root1+'/worldDeadlineFailures/malformed'));
 assert.equal(docs.get(fp).attempts,1);assert.equal(docs.get(fp).runAtMs,clock+30000);
 assert.equal(docs.get(player('alpha')).wildlife.active.id,ft.id);assert.equal((await worker(w.REALM)).examined,0);
 docs.set(leasePath,good);
 const capped=clone(docs.get(player('alpha')));capped.resources.wheat=1_000_000_000_000-1;docs.set(player('alpha'),capped);
 clock+=30000;const recovered=await worker(w.REALM);assert.equal(recovered.wildlife,1);assert.equal(docs.get(player('alpha')).resources.wheat,1_000_000_000_000);assert.equal(tasks().length,0);
 assert(!docs.get(player('alpha')).wildlife.active);assert.equal(docs.get(player('alpha')).troops['INFANTRY:1'].available,1200);const receipt=docs.get(player('alpha')).wildlife.history.at(-1);assert.equal(receipt.reward.wheat,1);assert.equal(receipt.overflow.wheat,tier.reward.wheat-1);
 console.log('PASS 68 queue integrity: malformed quarantine, bad lease fail-closed, retry delay, recover, bounded reward at maximum balance');
 // A legacy-style explicit finish and the new worker share the same canonical settlement.
 clock=docs.get(leasePath).respawnAtMs;const fifth=await launchWild('guard'),fifthTrip=fifth.state.wildlife.active;
 clock=fifthTrip.readyAtMs;
 const finish={type:'FINISH_WILD',...site,jobId:fifthTrip.id},finishReq={action:finish,operationId:randomUUID(),expectedRevision:fifth.state.revision};
 const previewBefore=clone([...docs]);const projected=await call('guard','previewGameAction',{action:finish,expectedRevision:fifth.state.revision});
 assert.deepEqual([...docs],previewBefore);assert.deepEqual(projected.balanceDelta,tier.reward);
 const race=await Promise.allSettled([call('guard','gameAction',finishReq),worker(w.REALM)]);
 assert(race.some(r=>r.status==='fulfilled'));assert.equal(docs.get(player('guard')).wildlife.completed,1);
 assert.equal(docs.get(player('guard')).troops['INFANTRY:1'].available,1200);assert.equal(tasks().length,0);
 const stale=require('../lib/worldDeadlines').worldDeadline(w.REALM,'WILD',site,fifthTrip.id,'guard',fifthTrip.readyAtMs);
 docs.set(base+stale.id,stale);const prior=clone(docs.get(player('guard')));
 assert.equal((await worker(w.REALM)).skipped,1);assert.deepEqual(docs.get(player('guard')),prior);assert.equal(tasks().length,0);
 console.log('PASS 68 manual finish versus worker: immutable preview, race settles once, stale task cannot replay reward');
 // V2: same worker and queue, but no credit or troop release until the real return.
 const launchRound=async u=>{const s=await sync(u),t=await tile(u,site.x,site.y);return game(u,s,{type:'START_WILD_ROUND_TRIP',...site,slot:1,spawnRevision:t.creature.revision});};
 clock=docs.get(leasePath).respawnAtMs;
 const round=await launchRound('beta'),rt=round.state.wildlife.active,timeline=require('../lib/wildlife').wildTimeline(rt,round.state.home),roundPath=base+worldDeadlineKey(w.REALM,'WILD',site,rt.id,'beta');
 assert.equal(rt.autoVersion,2);assert.equal(docs.get(roundPath).dueAtMs,timeline.returnAt);
 clock=timeline.workEnd;
 assert.equal((await worker(w.REALM)).wildlife,0);assert.equal(docs.get(player('beta')).wildlife.active.id,rt.id);
 assert.equal((await sync('beta')).derived.military.command.duties.find(d=>d.id===rt.id).phase,'RETURNING');
 assert.equal(docs.get(player('beta')).troops['INFANTRY:1'].available,200);
 await assert.rejects(game('beta',await sync('beta'),{type:'CANCEL_WILD',...site,jobId:rt.id}),err('WILD_RECALL_UNAVAILABLE'));
 clock=rt.readyAtMs;const raceV2=await Promise.all([worker(w.REALM),worker(w.REALM),worker(w.REALM)]);
 assert.equal(raceV2.reduce((n,r)=>n+r.wildlife,0),1);const completed=docs.get(player('beta'));
 assert.equal(completed.troops['INFANTRY:1'].available,1200);assert.deepEqual(completed.wildlife.history.at(-1).reward,tier.reward);assert.equal(completed.wildlife.history.at(-1).atMs,rt.readyAtMs);
 console.log('PASS 86 real deadline worker: work cutoff is not payout, return holds formations, late recall rejected, concurrent worker rewards exactly once');
 // Recall rewrites the original task and releases troops only at the shortened deadline.
 clock=docs.get(leasePath).respawnAtMs;
 const mission=await launchRound('guard'),g=mission.state.wildlife.active,gt=require('../lib/wildlife').wildTimeline(g,mission.state.home),gp=base+worldDeadlineKey(w.REALM,'WILD',site,g.id,'guard');
 clock=g.startedAtMs+Math.floor(gt.travel/2);
 const recalled=await game('guard',await sync('guard'),{type:'CANCEL_WILD',...site,jobId:g.id}),r=recalled.state.wildlife.active;
 assert.equal(r.recallAtMs,clock);assert(r.readyAtMs<g.readyAtMs);assert.equal(docs.get(gp).dueAtMs,r.readyAtMs);
 assert.equal(docs.get(player('guard')).troops['INFANTRY:1'].available,200);assert.equal(tasks().length,1);
 const cancelResources=clone(recalled.state.resources);
 clock=r.readyAtMs-1;assert.equal((await worker(w.REALM)).wildlife,0);
 clock=r.readyAtMs;assert.equal((await worker(w.REALM)).wildlife,1);
 const cancelled=docs.get(player('guard'));assert.equal(cancelled.troops['INFANTRY:1'].available,1200);
 assert.equal(cancelled.wildlife.history.at(-1).status,'CANCELLED');assert.equal(cancelled.wildlife.history.at(-1).reward,undefined);assert.deepEqual(cancelled.resources,cancelResources);
 assert.equal(tasks().length,0);assert.equal((await worker(w.REALM)).wildlife,0);
 console.log('PASS 86 real deadline worker: recall replaces one task, reserves troops until actual return, cancelled history has no credit or refund, repeat sweep is inert');
 // V2 boosted deadline follows the same production callable and worker transaction.
 clock=docs.get(leasePath).respawnAtMs;const testPlayer=clone(docs.get(player('outsider')));
 testPlayer.inventory.SPEED_5M=3;testPlayer.inventory.SPEED_15M=3;docs.set(player('outsider'),testPlayer);
 const accelerated=await launchRound('outsider'),at=accelerated.state.wildlife.active,wt=require('../lib/wildlife').wildTimeline(at,accelerated.state.home);
 const ap=base+worldDeadlineKey(w.REALM,'WILD',site,at.id,'outsider');
 clock=at.startedAtMs+Math.floor(wt.travel/4);
 const fast=await game('outsider',await sync('outsider'),{type:'BOOST_WILD_MARCH',...site,jobId:at.id,phase:'OUTBOUND',item:'SPEED_5M'});
 const aw=fast.state.wildlife.active,updated=require('../lib/wildlife').wildTimeline(aw,fast.state.home);
 assert.equal(docs.get(ap).dueAtMs,aw.readyAtMs);assert(aw.readyAtMs<at.readyAtMs);
 clock=updated.workEnd+Math.floor(updated.travel/4);
 const faster=await game('outsider',await sync('outsider'),{type:'BOOST_WILD_MARCH',...site,jobId:at.id,phase:'RETURN',item:'SPEED_15M'});
 const finalTrip=faster.state.wildlife.active;
 assert.equal(tasks().length,1);assert.equal(docs.get(ap).dueAtMs,finalTrip.readyAtMs);assert(finalTrip.readyAtMs<aw.readyAtMs);
 clock=finalTrip.readyAtMs-1;assert.equal((await worker(w.REALM)).wildlife,0);
 clock=finalTrip.readyAtMs;const boostsRace=await Promise.all([worker(w.REALM),worker(w.REALM),worker(w.REALM)]);
 assert.equal(boostsRace.reduce((n,r)=>n+r.wildlife,0),1);const boostedResult=docs.get(player('outsider'));
 assert.equal(boostedResult.wildlife.history.at(-1).journey.returnBoosts.length,1);
 assert.equal(boostedResult.wildlife.history.at(-1).journey.outboundBoosts.length,1);
 assert.equal(boostedResult.troops['INFANTRY:1'].available,1200);assert.equal(tasks().length,0);
 console.log('PASS 87 production deadline worker: two accelerated legs replace one deadline, no early settlement, exact once-only return and reward');
 const cycle=await api.internalRealmMaintenance.runRealmMaintenanceCycle(2);assert.equal(cycle.realms.length,3);assert(cycle.realms.every(r=>r.world.examined===0));assert.equal(typeof api.runRealmMaintenanceCycle,'undefined');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(worker(w.REALM),err('DEMO_ONLY'));await assert.rejects(api.internalRealmMaintenance.runRealmMaintenanceCycle(),err('DEMO_ONLY'));
 console.log('PASS 68 worker authority: no public callable, production guard preserved');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
