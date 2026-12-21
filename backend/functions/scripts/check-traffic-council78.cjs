// Tests the actual bundled WebView callable transport, not a hand-written replica of its API.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const bundle=fs.readFileSync(path.join(__dirname,'../../../app/src/debug/assets/btt/council.js'),'utf8');
const world=require('../lib/world'),C=require('../lib/landContests'),W=require('../lib/worldLand');
let ctx,records=new Map(),clock=Date.parse('2026-12-18T00:30:00Z'),initialized=false,sequence=0;
function boot(){ctx=vm.createContext({TextEncoder});vm.runInContext(bundle,ctx);}
boot();
const snapshot=()=>JSON.stringify([...records]);
async function send(slot,method,data={},override={}){
 const key='r'+(++sequence),q={slot,method,data,now:clock,initialized,records:[...records],...override};
 assert(ctx.bttCouncilPrepare(key));const input=JSON.stringify(q);
 for(let i=0;i<input.length;i+=32000)assert(ctx.bttCouncilAppend(key,input.slice(i,i+32000)));
 assert(ctx.bttCouncilStart(key));
 assert(!ctx.bttCouncilPrepare('concurrent'),'must serialize calls');
 let n;for(let i=0;i<500;i++){n=ctx.bttCouncilLength(key);if(n>=0)break;await new Promise(r=>setTimeout(r,2));}
 assert(n>0,method+' did not complete');
 let out='';for(let i=0;i<n;i+=32000)out+=ctx.bttCouncilChunk(key,i,32000);
 assert.equal(out.length,n);assert(ctx.bttCouncilClear(key));return JSON.parse(out);
}
async function call(slot,method,data={}){
 const r=await send(slot,method,data);
 if(!r.ok){const e=Error(r.reason);e.status=r.status;throw e;}
 for(const [p,v] of r.changes){if(v===null)records.delete(p);else records.set(p,v);}
 initialized=true;return r.result;
}
const sync=slot=>call(slot,'syncState');
const tile=(slot,x,y)=>call(slot,'getWorldTile',{x,y});
const sector=(slot,x,y)=>call(slot,'getSector',{cx:Math.floor(x/32),cy:Math.floor(y/32),after:null});
const command=(slot,type,tag,revision,mode=null,target=null)=>call(slot,'allianceAction',{operationId:crypto.randomUUID(),command:{type,tag,revision,mode,target}});
const request=async(slot,action)=>({operationId:crypto.randomUUID(),expectedRevision:(await sync(slot)).state.revision,action});
const game=async(slot,action)=>call(slot,'gameAction',await request(slot,action));
const land=async(slot,type,x,y)=>game(slot,{type,x,y,landRevision:(await tile(slot,x,y)).landRevision});
const err=reason=>e=>e.message===reason;
(async()=>{
 const T=require('../lib/worldTraffic'),raw=slot=>records.get('demoPlayers/practice-council-'+slot);
 for(const slot of ['A','B','C'])await sync(slot);
 const q=await tile('A',504,520);assert(q.attackOptions[0].eligible,JSON.stringify(q.attackOptions));
 const action={type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:q.cityTarget.token};
 const req=await request('A',action),before=snapshot();
 assert(await call('A','previewGameAction',{expectedRevision:req.expectedRevision,action}));assert.equal(snapshot(),before);
 const launched=await call('A','gameAction',req);assert(!launched.replayed);
 const r=T.routeSnapshots(raw('A'),clock)[0];assert(r);assert.equal(r.kind,'CITY');
 // This VM transport serializes calls, so exercise its exact persistence separately.
 const path='demoRealms/demo-realm-1/cityMarchDeadlines/'+launched.state.cityMarch.id,original=structuredClone(records.get(path)),stateBefore=JSON.stringify(raw('A'));
 assert(original);records.delete(path);
 const missing=snapshot();assert.equal((await call('A','getRecoveryStatus')).rows.find(r=>r.kind==='CITY').status,'MISSING');assert.equal(snapshot(),missing);
 assert.equal((await call('A','recoverDeadlines')).documentsChanged,1);assert.deepEqual(records.get(path),original);assert.equal(JSON.stringify(raw('A')),stateBefore);
 boot();assert.equal((await call('A','recoverDeadlines')).documentsChanged,0);
 console.log('PASS 101 actual council VM queue repair and restart, no mutation of saved game state');
 const journalRequest={requestId:crypto.randomUUID()},lookup={method:'joinWorld',request:journalRequest};
 const journal=await call('A','joinWorld',journalRequest);assert.equal(journal.journalReceipt.status,'ACCEPTED');
 const journalSaved=snapshot();boot();assert.equal((await call('A','getPendingOperation',lookup)).status,'ACCEPTED');
 await assert.rejects(call('A','joinWorld',journalRequest),err('JOURNAL_ALREADY_ACCEPTED'));assert.equal(snapshot(),journalSaved);
 const closed={requestId:crypto.randomUUID()},closeLookup={method:'joinWorld',request:closed};
 assert.equal((await call('A','closePendingOperation',closeLookup)).status,'CLOSED');boot();
 await assert.rejects(call('A','joinWorld',closed),err('JOURNAL_CLOSED'));
 console.log('PASS 102 actual bundled council: accepted and closed receipts persist across VM restart with no duplicate gameplay writes');

 const traffic=()=>call('C','getSectorTraffic',{cx:15,cy:16});
 const v=await traffic();assert.equal(v.sightings.length,1);assert.equal(v.sightings[0].kind,'CITY');
 assert.equal((await call('B','getSectorTraffic',{cx:15,cy:16})).sightings.length,0);
 const persisted=snapshot();boot();
 assert((await call('A','gameAction',req)).replayed);assert.deepEqual((await traffic()).sightings,v.sightings);
 assert.equal(snapshot(),persisted);
 clock+=5000;const pos=(await traffic()).sightings[0].point.x;
 await game('A',{type:'RECALL_CITY_MARCH',marchId:launched.state.cityMarch.id});
 const ret=(await traffic()).sightings[0];assert.equal(ret.leg,'RETURN');assert(Math.abs(ret.point.x-pos)<.001);assert(ret.next.x<ret.point.x);
 const r2=T.routeSnapshots(raw('A'),clock)[0];assert(r2);
 clock=r2.endMs;assert.deepEqual((await traffic()).sightings,[]);
 assert(raw('A').cityMarch,'read-only traffic must not settle duties');
 await sync('C');assert(!raw('A').cityMarch);
 assert(![...records.keys()].some(k=>k.endsWith('/'+T.cleanupKey(r2))));
 console.log('PASS 78 actual offline council VM: authenticated practice profiles, persisted route and replay across reload, anonymous light read, recall, automatic queue cleanup and troop release on normal sync');
 const wild=require('../lib/wildlifeMap'),anchor=wild.wildAnchor(16,16),site={x:anchor.x,y:anchor.y};
 const creature=(await tile('A',site.x,site.y)).creature;
 assert(creature.formations[0].eligible,JSON.stringify(creature.formations[0]));
 const hunted=await game('A',{type:'START_WILD_AUTO',...site,slot:1,spawnRevision:creature.revision});
 const duty=hunted.state.wildlife.active;
 const privateView=await sector('A',site.x,site.y),field=privateView.fieldMissions[0];
 assert.equal(field.id,duty.id);assert.equal(field.troopKind,'INFANTRY');assert.equal(field.unitCount,1000);
 assert.equal(field.arrivesAtMs,duty.readyAtMs-wild.wildTier(site).workMs);assert.equal(field.returnAtMs,null);
 assert.deepEqual((await sector('C',site.x,site.y)).fieldMissions,[]);
 const saved=snapshot();boot();assert.deepEqual((await sector('A',site.x,site.y)).fieldMissions,[field]);assert.equal(snapshot(),saved);
 clock=duty.readyAtMs;await sync('C');assert.deepEqual((await sector('A',site.x,site.y)).fieldMissions,[]);assert(!raw('A').wildlife.active);
 console.log('PASS 79 actual offline council VM: private hunt projection, persisted across runtime restart, other-account isolation, authoritative deadline removal');
 const plan={type:'SET_FORMATION_PLAN',slot:1,hero:1,units:{'INFANTRY:1':250}},requestPlan=await request('A',plan),prior=snapshot();
 const quote=await call('A','previewGameAction',{action:plan,expectedRevision:requestPlan.expectedRevision});
 assert.equal(quote.projected.formations[0].count,250);assert.equal(snapshot(),prior);
 const savedPlan=await call('A','gameAction',requestPlan);assert.equal(savedPlan.state.formations['1'].units['INFANTRY:1'],250);
 assert.equal(savedPlan.derived.military.command.duties.length,0);const persistedPlan=snapshot();boot();
 const replay=await call('A','gameAction',requestPlan);assert(replay.replayed);assert.equal(snapshot(),persistedPlan);
 assert.equal(raw('B').formations['1'].units['INFANTRY:1'],1000);
 console.log('PASS 80 actual council VM: atomic complete preset preview, commit, persistent replay and independent account formation');
 // Fixture owns earned test weapons. The actual WebView callable validates and commits the complete roster.
 const char=structuredClone(raw('A'));char.heroes['2'].unlocked=true;char.heroes['2'].stars=1;
 char.weapons['1'].owned=true;char.weapons['2'].owned=true;char.equippedHero=1;char.equippedWeapon=1;char.heroLoadouts={'1':1,'2':2};
 records.set('demoPlayers/practice-council-A',char);
 const roster=(await sync('A')).derived.military.characters.assignments;
 const loadout={type:'SET_HERO_LOADOUTS',loadouts:{...roster,'1':2,'2':1}},weaponRequest=await request('A',loadout),beforeLoadout=snapshot();
 const weaponQuote=await call('A','previewGameAction',{action:loadout,expectedRevision:weaponRequest.expectedRevision});
 assert.deepEqual(weaponQuote.equipmentPreview.assignments,loadout.loadouts);assert.equal(snapshot(),beforeLoadout);
 const bBefore=JSON.stringify(raw('B'));
 const savedWeapons=await call('A','gameAction',weaponRequest);assert.equal(savedWeapons.state.equippedWeapon,2);
 const weaponsPersisted=snapshot();boot();
 assert((await call('A','gameAction',weaponRequest)).replayed);assert.equal(snapshot(),weaponsPersisted);
 assert.equal(JSON.stringify(raw('B')),bBefore);
 console.log('PASS 81 actual council VM: zero-write equipment preview, atomic swap, replay after restart, separate account roster');

 // Actual bundled callable: mixed barracks and hospital order, persistent replay and separate account.
 const planFixture=structuredClone(raw('A'));planFixture.troops['INFANTRY:1'].wounded=30;
 planFixture.troops['CAVALRY:1']={available:100,wounded:10};
 records.set('demoPlayers/practice-council-A',planFixture);
 const personnel={type:'START_PERSONNEL_PLAN',barracks:{INFANTRY:{kind:'TRAIN',tier:1,amount:40},CAVALRY:{kind:'PROMOTE',tier:1,amount:20}},treatment:{'INFANTRY:1':10,'CAVALRY:1':5}};
 const personnelReq=await request('A',personnel),beforePersonnel=snapshot();
 const personnelQuote=await call('A','previewGameAction',{action:personnel,expectedRevision:personnelReq.expectedRevision});
 assert.equal(personnelQuote.personnelPlan.jobs.length,3);assert.equal(snapshot(),beforePersonnel);
 const bRoster=JSON.stringify(raw('B'));
 const queued=await call('A','gameAction',personnelReq);
 assert.equal(queued.state.jobs.filter(j=>j.kind==='TRAIN'||j.kind==='PROMOTE'||j.kind==='HEAL_GROUP').length,3);
 const personnelSaved=snapshot();boot();
 assert((await call('A','gameAction',personnelReq)).replayed);assert.equal(snapshot(),personnelSaved);assert.equal(JSON.stringify(raw('B')),bRoster);
 console.log('PASS 82 actual council VM: atomic personnel plan, exact preview, receipt replay after runtime restart and independent account');
 // Finish the old plan, then reserve multiple source tiers in one barracks.
 clock=Math.max(clock,...queued.state.jobs.map(j=>j.endsAtMs));const afterPersonnel=await sync('A');
 const fixture=structuredClone(afterPersonnel.state);fixture.buildings.CASTLE=20;fixture.buildings.BARRACKS_1=20;fixture.resources={wheat:10000000,iron:10000000,gold:10000000};
 fixture.troops['INFANTRY:1']={available:150,wounded:10};fixture.troops['INFANTRY:3']={available:80,wounded:0};records.set('demoPlayers/practice-council-A',fixture);
 const upgrade={type:'START_MODERNIZATION',groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:1':60,'INFANTRY:3':40}}},treatment:{'INFANTRY:1':10}};
 const req98=await request('A',upgrade),frozen98=snapshot(),q98=await call('A','previewGameAction',{expectedRevision:req98.expectedRevision,action:upgrade});
 assert.deepEqual(q98.personnelPlan.jobs.find(j=>j.kind==='PROMOTE').promotionSources,upgrade.groups.INFANTRY.units);assert.equal(snapshot(),frozen98);
 const committed98=await call('A','gameAction',req98),job98=committed98.state.jobs.find(j=>j.promotionSources),saved98=snapshot();boot();
 assert((await call('A','gameAction',req98)).replayed);assert.equal(snapshot(),saved98);
 const cancel98=await game('A',{type:'CANCEL_JOB',jobId:job98.id});boot();
 assert.equal(cancel98.state.troops['INFANTRY:1'].available,150);assert.equal(cancel98.state.troops['INFANTRY:3'].available,80);
 assert.equal((await sync('A')).state.jobs.filter(j=>j.kind==='PROMOTE').length,0);
 console.log('PASS 98 actual council VM: multiple tier reservations, exact preview and restored source stacks after restart and cancellation');
 // Work 99: owned speedups, exact projected deadlines and durable receipt across WebView restart.
 const f99=structuredClone(raw('A'));f99.inventory.SPEED_5M=100;f99.inventory.SPEED_PROMOTE_15M=20;f99.resources={wheat:1e8,iron:1e8,gold:1e8};records.set('demoPlayers/practice-council-A',f99);
 const start99={type:'START_MODERNIZATION',groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:1':150,'INFANTRY:3':80}}},training:{CAVALRY:{tier:require('../lib/realm').trainingTier(f99,'CAVALRY'),amount:100}}};
 const jobs99=await game('A',start99),boost99=jobs99.derived.workOrders.shared;assert(boost99&&boost99.orders.length>=2);
 const speed99={type:'SPEEDUP_WORK_PLAN',orders:boost99.orders},request99=await request('A',speed99),before99=snapshot(),b99=JSON.stringify(raw('B'));
 const q99=await call('A','previewGameAction',{action:speed99,expectedRevision:request99.expectedRevision});assert.deepEqual(q99.workPlan.rows,boost99.rows);assert.equal(snapshot(),before99);
 const sped99=await call('A','gameAction',request99),persisted99=snapshot();boot();assert((await call('A','gameAction',request99)).replayed);assert.equal(snapshot(),persisted99);
 for(const [k,n] of Object.entries(boost99.used))assert.equal(sped99.state.inventory[k],jobs99.state.inventory[k]-n);
 const pending99=(await sync('A')).state.jobs.filter(j=>j.kind==='PROMOTE'||j.kind==='TRAIN');
 if(pending99.length){const cancelled99=await game('A',{type:'CANCEL_WORK_PLAN',orders:pending99.map(j=>({jobId:j.id,endsAtMs:j.endsAtMs}))});for(const j of pending99)assert(cancelled99.state.workHistory.some(r=>r.id===j.id&&r.status==='CANCELLED'));}
 const recorded99=JSON.stringify(raw('A').workHistory);boot();assert.equal(JSON.stringify((await sync('A')).state.workHistory),recorded99);assert.equal(JSON.stringify(raw('B')),b99);
 console.log('PASS 99 actual council VM: exact shared speed quote, persistent operation replay, live deadline and cancellation receipts after restart, private account isolation');
 // v100: exact joint command plan in the actual bundled authenticated practice runtime.
 const f100=structuredClone(raw('A'));for(let i=1;i<=3;i++){f100.heroes[String(i)].unlocked=true;f100.heroes[String(i)].stars=1;}
 for(let i=1;i<=3;i++){f100.weapons[String(i)].owned=true;f100.weapons[String(i)].level=3;}
 f100.troops['INFANTRY:1']={available:1000,wounded:5};f100.troops['CAVALRY:1']={available:500,wounded:0};f100.troops['ARCHER:1']={available:500,wounded:0};
 records.set('demoPlayers/practice-council-A',f100);
 const setup100=await sync('A'),p100=setup100.derived.commandPlanner.options.find(p=>p.reserve===10);assert(p100&&Object.keys(p100.slots).length===3);
 const plan100={type:'SET_COMMAND_PLAN',slots:p100.slots,loadouts:p100.loadouts,reserve:p100.reserve},req100=await request('A',plan100),before100=snapshot(),b100=JSON.stringify(raw('B'));
 const quote100=await call('A','previewGameAction',{expectedRevision:req100.expectedRevision,action:plan100});assert(quote100.commandPlan.readiness.ready);assert.equal(snapshot(),before100);
 const applied100=await call('A','gameAction',req100),saved100=snapshot();boot();assert((await call('A','gameAction',req100)).replayed);assert.equal(snapshot(),saved100);
 assert.deepEqual(applied100.state.troops,setup100.state.troops);assert.equal(JSON.stringify(raw('B')),b100);
 for(const r of quote100.commandPlan.rows)assert.equal(applied100.derived.military.warCorps.corps.find(c=>c.slot===r.slot).attackScore,r.after.attackScore);
 console.log('PASS 100 actual council VM: joint plan with exact canonical evaluations, private roster, persisted replay across restart and no troop reservation before dispatch');




})().catch(e=>{console.error(e);process.exitCode=1;});
