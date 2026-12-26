// Tests the actual bundled WebView callable transport, not a hand-written replica of its API.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const bundle=fs.readFileSync(path.join(__dirname,'../../../app/src/debug/assets/btt/council.js'),'utf8');
const {commanderXpRequired}=require('../lib/strategy');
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
const command=(slot,type,tag,revision,mode=null,target=null)=>call(slot,'allianceAction',{operationId:crypto.randomUUID(),command:{type,tag,revision,mode,target}});
const request=async(slot,action)=>({operationId:crypto.randomUUID(),expectedRevision:(await sync(slot)).state.revision,action});
const game=async(slot,action)=>call(slot,'gameAction',await request(slot,action));
// New scene and old chamber call the identical account and transaction endpoints.
const raw=slot=>records.get('demoPlayers/practice-council-'+slot);
const board=slot=>call(slot,'getAllianceRally');
(async()=>{
 for(const slot of ['A','B','C','D','E'])await sync(slot);
 const city=await sync('A');
 const hud=city.derived.commanderProgress;assert.equal(hud.required,commanderXpRequired(hud.level));assert.equal(hud.xp,city.state.commander.xp);assert.equal(hud.percent,Math.min(100,Math.floor(100*hud.xp/hud.required)));
 const emptyDash=await call('A','getAllianceDashboard');assert.equal(emptyDash.playerRevision,city.state.revision);assert.equal(emptyDash.realm,city.state.home.realm);assert.equal(emptyDash.membership,null);
 const other=structuredClone(raw('B')),train={type:'TRAIN',troop:'INFANTRY',tier:1,amount:30};
 const old=snapshot(),q=await call('A','previewGameAction',{expectedRevision:city.state.revision,action:train});
 assert.equal(snapshot(),old);assert.equal(q.revision,city.state.revision);
 const req={operationId:crypto.randomUUID(),expectedRevision:q.revision,action:train};
 const committed=await call('A','gameAction',req);assert.equal(committed.replayed,false);
 assert.deepEqual(raw('B'),other);
 boot(); // recreate the WebView while keeping the canonical practice document store.
 const chamber=await sync('A');assert.equal(chamber.state.revision,committed.state.revision);assert.deepEqual(chamber.state.resources,committed.state.resources);assert.deepEqual(chamber.state.jobs,committed.state.jobs);
 const repeated=await call('A','gameAction',req);assert(repeated.replayed);assert.deepEqual(repeated.state.jobs,committed.state.jobs);
 const stale=await send('A','gameAction',{operationId:crypto.randomUUID(),expectedRevision:q.revision,action:train});assert.equal(stale.status,'ABORTED');
 clock=committed.state.jobs.find(j=>j.kind==='TRAIN').endsAtMs;await sync('E');
 assert.equal(raw('A').troops['INFANTRY:1'].available,1230);assert(!raw('A').jobs.length);
 assert.equal(raw('A').home.x,500);assert.equal(raw('B').home.x,504);
 console.log('PASS 73 connected city: immutable quote, one receipt across scene restart, stale confirmation denied, shared worker completion, resources and home agree, separate profile unchanged');
 await command('A','CREATE','AAA',0,'OPEN');await command('B','JOIN','AAA',1);
 await command('C','CREATE','BBB',0,'OPEN');await command('D','JOIN','BBB',1);
 const seedTile=await tile('A',511,520);assert.equal(seedTile.kind,'EMPTY');
 await game('A',{type:'PLANT_FLAG',x:511,y:520,landRevision:seedTile.landRevision});
 const initialLand=(await call('A','getAllianceTerritory',{page:0})).territory;
 const step=p=>({type:p.option.type,x:p.x,y:p.y,boardRevision:p.option.boardRevision});
 const choices=initialLand.expansion.filter(p=>p.option.eligible).slice(0,2);assert.equal(choices.length,2);
 const expansion={type:'APPLY_TERRITORY_PLAN',tag:'AAA',allianceRevision:initialLand.revision,steps:choices.map(step)};
 const expansionReq=await request('A',expansion),landBefore=snapshot(),bBefore=structuredClone(raw('B'));
 const expansionQuote=await call('A','previewGameAction',{action:expansion,expectedRevision:expansionReq.expectedRevision});assert.equal(snapshot(),landBefore);
 assert.equal(expansionQuote.fieldAction.territoryPlan.after.used,3);
 await call('A','gameAction',expansionReq);const landSaved=snapshot();boot();assert((await call('A','gameAction',expansionReq)).replayed);assert.equal(snapshot(),landSaved);
 const afterExpansion=(await call('A','getAllianceTerritory',{page:0})).territory;
 assert.equal(afterExpansion.shape.used,3);assert(afterExpansion.seat.eligible);
 assert.deepEqual(raw('B'),bBefore);assert((await call('B','getAllianceTerritory',{page:0})).territory.rows.every(p=>!p.option.eligible));
 const development={type:'APPLY_TERRITORY_PLAN',tag:'AAA',allianceRevision:afterExpansion.revision,steps:afterExpansion.rows.filter(p=>p.flagLevel===0).map(step)};
 await game('A',development);assert.equal((await call('A','getAllianceTerritory',{page:0})).territory.shape.developmentLevels,2);
 for(const p of [...choices,{x:511,y:520}]){const q=await tile('A',p.x,p.y);await game('A',{type:'RELEASE_LAND',x:p.x,y:p.y,landRevision:q.landRevision});}
 assert.equal((await call('A','getAllianceTerritory',{page:0})).territory.shape.used,0);
 console.log('PASS 92 actual council VM: private territory page, atomic batch and preview, persisted replay after restart, regional seat eligibility, role privacy and exact development');

 // Start research in the visual city's data model and accelerate it via a different alliance member.
 const research=await game('A',{type:'RESEARCH',branch:'ECONOMY'});
 const job=research.state.jobs.find(j=>j.kind==='RESEARCH');assert(job);
 const dash=await call('A','getAllianceDashboard');assert.equal(dash.playerRevision,research.state.revision);assert.equal(dash.realm,research.state.home.realm);assert(dash.ownJobs.some(j=>j.id===job.id&&j.canRequest));
 await call('A','requestAllianceHelp',{jobId:job.id});
 await call('B','giveAllianceHelp',{ownerId:dash.selfId,jobId:job.id});
 boot();const returned=await sync('A');const reduced=returned.state.jobs.find(j=>j.id===job.id);assert(reduced&&reduced.endsAtMs<job.endsAtMs);
 assert.equal((await call('A','getAllianceDashboard')).playerRevision,returned.state.revision);
 console.log('PASS 73 cross-screen alliance help: city research, member request and assistance, reduced authoritative deadline after recreation, coherent dashboard revision and realm');
 const standingTile=await tile('D',508,520);assert(standingTile.stationOptions[0].eligible,JSON.stringify(standingTile.stationOptions));
 const station=await game('D',{type:'STATION_REINFORCEMENT',x:508,y:520,slot:1,targetToken:standingTile.cityTarget.token});
 clock=station.state.supportDuty.arriveAtMs;
 await sync('E');assert.equal((await sync('D')).derived.reinforcements.active.phase,'STATIONED');
 assert(raw('C').incomingSupports.length===1);
 await game('C',{type:'SET_CITY_GARRISON',slot:1});
 const enemy=await tile('A',508,520);assert(enemy.rallyOptions[0].eligible,JSON.stringify(enemy.rallyOptions));
 await game('B',{type:'SET_FORMATION_PLAN',slot:2,hero:1,units:{'INFANTRY:1':1100}});
 await game('A',{type:'OPEN_RALLY',x:508,y:520,slot:1,targetToken:enemy.cityTarget.token});
 let r=(await board('A')).rally;
 await game('B',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=(await board('A')).rally;assert.equal(r.members,2);
 const offered=await board('B'),swap=offered.swapOptions.find(x=>x.slot===2);
 assert(swap.eligible);assert.equal(swap.roomAfter,r.capacity-2100);
 const replacement=await request('B',{type:'SWAP_RALLY_CORPS',slot:2,rallyId:r.id,rallyRevision:r.revision});
 const unchanged=snapshot();
 const previewSwap=await call('B','previewGameAction',{action:replacement.action,expectedRevision:replacement.expectedRevision});
 assert.equal(snapshot(),unchanged);assert.equal(previewSwap.fieldAction.swap.count,1100);
 const confirmed=await call('B','gameAction',replacement);
 assert.equal(confirmed.state.rallyDuty.slot,2);assert.equal(confirmed.state.troops['INFANTRY:1'].available,100);
 const savedSwap=snapshot();boot();
 assert((await call('B','gameAction',replacement)).replayed);assert.equal(snapshot(),savedSwap);
 r=(await board('A')).rally;
 assert.equal(r.units,2100);assert.equal(r.members,2);assert.equal(r.assembly.durationMs,swap.groupMs);
 const expectedArrival=r.assembly.firstArrivalMs;
 clock+=require('../lib/rallies').RALLY_RULES.minAssemblyMs;
 // Preparation before the launch reads the current rally.
 await sync('A');r=(await board('A')).rally;
 const march=await game('A',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});
 assert.equal(march.state.rallyDuty.arriveAtMs,expectedArrival);
 assert.equal(raw('B').rallyDuty.slot,2);
 assert.equal(raw('B').rallyDuty.arriveAtMs,expectedArrival);
 console.log('PASS 90 bundled council: private swap, immutable preview, persisted reservation across reboot, idempotent retry and synchronized launch');
 assert(march.state.rallyDuty.arriveAtMs>clock);
 boot();clock=march.state.rallyDuty.arriveAtMs;
 // An unrelated profile triggers the server worker for the whole kingdom, not a participating account.
 await sync('E');assert.equal(raw('A').rallyReports.length,1);assert.equal(raw('B').rallyReports.length,1);assert(raw('A').rallyDuty.returnAtMs>clock);assert(raw('B').rallyDuty.returnAtMs>clock);
 const aReport=structuredClone(raw('A').rallyReports);
 clock=Math.max(raw('A').rallyDuty.returnAtMs,raw('B').rallyDuty.returnAtMs);
 await sync('E');assert(!raw('A').rallyDuty&&!raw('B').rallyDuty);assert.deepEqual(raw('A').rallyReports,aReport);
 // Whether support stayed standing or was recalled by settlement, its exact server deadline owns the return.
 const duty=raw('D').supportDuty;
 if(duty){
  clock=Math.max(clock,duty.returnAtMs??duty.stationUntilMs);await sync('E');
  if(raw('D').supportDuty?.returnAtMs){clock=raw('D').supportDuty.returnAtMs;await sync('E');}
 }
 assert(!raw('D').supportDuty);assert(!raw('C').incomingSupports?.length);
 console.log('PASS 73 bundled war: allied reserve and rally, real callable quotes, two corps, third-party deadline settlement, both returns, report idempotency, WebView restart');
 // Fresh isolated fixture: test the direct city march worker and both boost phases.
 records=new Map();initialized=false;clock+=86400000;boot();
 for(const slot of ['A','B','E'])await sync(slot);
 await game('A',{type:'BUY_ITEM',item:'SPEED_5M',amount:2});
 const target=await tile('A',504,520);
 assert(target.attackOptions[0].eligible,JSON.stringify(target.attackOptions));
 const attack=await game('A',{type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:target.cityTarget.token});
 const m=attack.state.cityMarch;clock+=1000;
 const boosted=await game('A',{type:'BOOST_CITY_MARCH',marchId:m.id,phase:'OUTBOUND',item:'SPEED_5M'});
 assert(boosted.state.cityMarch.arriveAtMs<m.arriveAtMs);assert.equal(boosted.state.inventory.SPEED_5M,1);
 assert.equal(raw('B').cityMarch.arriveAtMs,boosted.state.cityMarch.arriveAtMs);
 clock=boosted.state.cityMarch.arriveAtMs;boot();await sync('E');
 const battle=structuredClone(raw('A').cityReports[0]);assert(battle&&raw('A').cityMarch.returnAtMs>clock);
 const originalReturn=raw('A').cityMarch.returnAtMs;clock+=1000;
 const returnedFast=await game('A',{type:'BOOST_CITY_MARCH',marchId:m.id,phase:'RETURN',item:'SPEED_5M'});
 assert(returnedFast.state.cityMarch.returnAtMs<originalReturn);assert.equal(returnedFast.state.inventory.SPEED_5M,0);
 clock=returnedFast.state.cityMarch.returnAtMs;await sync('E');
 assert(!raw('A').cityMarch);assert.deepEqual(raw('A').cityReports[0],battle);assert.equal(raw('A').cityReports.length,1);
 console.log('PASS 73 bundled direct march: virtual speed items, exact mirrored outbound and return deadlines, remote account settlement, one report');
 // Persist an actual change to the standing garrison through the same Android council bundle.
 const guardAction={type:'SET_GARRISON_PLAN',slot:1,hero:1,units:{'INFANTRY:1':150}};
 const guardReq=await request('A',guardAction),guardBefore=snapshot(),peer=structuredClone(raw('B'));
 const guardQuote=await call('A','previewGameAction',{expectedRevision:guardReq.expectedRevision,action:guardAction});
 assert.equal(snapshot(),guardBefore);assert.equal(guardQuote.fieldAction.garrisonComparison.after.count,150);
 const guard=await call('A','gameAction',guardReq);
 assert.equal(guard.state.standingGarrison.units['INFANTRY:1'],150);
 assert.equal(guard.derived.cityWar.standing.strength.defense,guardQuote.fieldAction.garrisonComparison.after.defense);
 assert.deepEqual(raw('B'),peer);const guardSaved=snapshot();boot();
 assert((await call('A','gameAction',guardReq)).replayed);assert.equal(snapshot(),guardSaved);
 const aGuard=await sync('A');assert.equal(aGuard.derived.cityWar.standing.planning.supply['INFANTRY:1'],aGuard.state.troops['INFANTRY:1'].available+150);
 assert.deepEqual(aGuard.state.cityReports[0].troopReceipt,battle.troopReceipt);
 assert.deepEqual(aGuard.derived.military.command.reports.find(r=>r.id===battle.id).troopReceipt,battle.troopReceipt);
 const aMail=await call('A','getRoyalDispatches');assert.deepEqual(aMail.messages.find(m=>m.military?.id===battle.id).military.troopReceipt,battle.troopReceipt);
 await game('A',{type:'RELEASE_CITY_GARRISON'});assert(!raw('A').standingGarrison);
 console.log('PASS 91 real bundled council: garrison preview, atomic commitment, replay through reboot, restored stock, separate peer, original tier receipt in archive and mail');

 await game('E',{type:'TRANSFER_KINGDOM',destination:'demo-realm-2'});
 boot();const moved=await sync('E'),movedDash=await call('E','getAllianceDashboard');
 assert.equal(moved.state.home.realm,'demo-realm-2');assert.equal(movedDash.realm,moved.state.home.realm);assert.equal(movedDash.playerRevision,moved.state.revision);
 assert.equal(raw('A').home.realm,'demo-realm-1');
 console.log('PASS 73 realm handoff: same slot after migration and restart, dashboard and scene in new kingdom, original kingdom remains separate');
 // Structural Android contract checks; these do not replace an Android compile or UI run.
 const androidRoot=path.join(__dirname,'../../../app/src');
 const kotlin=(source,name)=>fs.readFileSync(path.join(androidRoot,source,'java/com/zeekoltd/breakthethrones',name+'.kt'),'utf8');
 const route=kotlin('main','PreviewCityRoute'),cityUi=kotlin('main','OfflineStrategyActivity'),chamberUi=kotlin('debug','SharedAllianceActivity');
 const factory=kotlin('debug','PreviewCityGatewayFactory'),release=kotlin('release','PreviewCityGatewayFactory'),journal=kotlin('debug','DemoSessionJournal'),client=kotlin('debug','BackendDemoClient');
 assert(route.includes('!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW'));
 assert(cityUi.includes('PreviewCityGatewayFactory.create(this, cityRoute)')&&chamberUi.includes('PreviewCityGatewayFactory.shared(applicationContext, PreviewCityRoute(slot, externalEmulator))'));
 assert(cityUi.includes('client.close()')&&chamberUi.includes('startActivity(route.city(this))')&&factory.includes('"local_council_"'));
 assert(cityUi.includes('snapshot()?.revision != quotedRevision')&&chamberUi.includes('snapshot()?.revision != quotedRevision'));
 assert(journal.includes('owners[slot]')&&client.includes('journal?.assertOwner(journalOwner)')&&client.includes('journal?.release(journalOwner)'));
 assert(!release.includes('EmulatorStrategyGateway')&&!release.includes('LocalCouncilTransport'));
 assert(!chamberUi.includes('externalEmulator && target!=null'));
 console.log('PASS 73 Android source contract: explicit preview-only identity routing, journal ownership, quote revision guard, debug/release transport separation (static, not compiler)');


})().catch(e=>{console.error(e);process.exitCode=1;});
