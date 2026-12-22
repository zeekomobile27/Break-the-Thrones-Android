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
 for(const [i,slot] of ['A','B','C','D','E'].entries()){
  const s=await sync(slot);
  assert.equal(s.state.buildings.CASTLE,slot==='E'?5:18);
  assert.equal(s.state.home.x,500+i*4);assert.equal(s.state.home.y,520);
  assert.equal(s.state.home.realm,world.REALM);
  assert.equal((await call(slot,'joinWorld')).replayed,true); // no duplicate castle
 }
 // No real auth/crypto dependencies are present in VM; exact hash via getAlliance.
 const a=await call('A','getAlliance',{tag:null}),identity=crypto.createHash('sha256').update('alliance:'+world.REALM+':practice-council-A').digest('hex');
 assert.equal(a.selfId,identity);
 const beforeInvalid=snapshot();
 assert.equal((await send('F','syncState')).status,'INVALID_ARGUMENT');
 assert.equal((await send('A','getFirestore')).status,'INVALID_ARGUMENT');
 assert.equal((await send('A','syncState',{resources:{gold:999999999}})).status,'INVALID_ARGUMENT');
 assert.equal(snapshot(),beforeInvalid);
 console.log('PASS local council: five isolated practice profiles and real callable/identity parity, reentry and arbitrary methods/payloads denied');
 // Exercise the entire initial chamber capture and read surfaces.
 for(const [name,data] of [
  ['getCatalog',{}],['getAllianceDashboard',{}],['getAllianceDirectory',{prefix:'',after:null}],
  ['getKingdoms',{}],['getPalace',{}],['getRoyalCourt',{}],['getProvince',{region:10}],['getRegionalSeat',{region:10,awardWeek:null}],['getRoyalEvents',{}],
  ['getAllianceCharters',{after:null}],['getFrontierRegion',{region:10}],['getAllianceExchange',{}],['getSector',{cx:15,cy:16,after:null}],['getWorldTile',{x:500,y:520}]
 ])try{assert(await call('A',name,data),name);}catch(e){throw Error(name+': '+e.message);}
 console.log('PASS local council: every initial chamber read, atlas, regional council, royal court, market and directory works without network');
 await command('A','CREATE','AAA',0,'OPEN');await command('B','JOIN','AAA',1);
 await command('C','CREATE','BBB',0,'OPEN');await command('D','JOIN','BBB',1);
 assert.equal((await call('B','getAlliance',{tag:null})).membership,'AAA');
 assert(await call('A','getAllianceProjects'));assert(await call('A','getAllianceHelp'));
 assert.equal((await call('D','getAlliance',{tag:null})).membership,'BBB');
 const list=await call('E','getAllianceDirectory',{prefix:'',after:null});
 assert(JSON.stringify(list).includes('AAA')&&JSON.stringify(list).includes('BBB'));
 // Actual shared barter between A and B: create on A, accept on B, persisted across WebViews.
 const market=await call('A','getAllianceExchange');assert.equal(market.membership,'AAA');
 const post={type:'POST_EXCHANGE',give:'wheat',tier:1};
 const quote=await request('A',post),before=snapshot();
 assert(await call('A','previewGameAction',{expectedRevision:quote.expectedRevision,action:post}));assert.equal(snapshot(),before);
 const posted=await call('A','gameAction',quote);assert(!posted.replayed);
 boot();const restored=await call('A','gameAction',quote);assert(restored.replayed);
 const offers=(await call('B','getAllianceExchange')).offers;assert.equal(offers.length,1);
 await game('B',{type:'ACCEPT_EXCHANGE',offerId:offers[0].id});
 assert.equal((await call('A','getAllianceExchange')).offers.length,0);
 console.log('PASS local council: shared membership, real hash identity, directory query, barter preview, persisted receipt after runtime restart, remote profile settlement');
 // Actual cross-alliance land contest under local clock.
 await land('A','PLANT_FLAG',511,521);await land('A','CLAIM_LAND',512,521);
 await land('C','PLANT_FLAG',515,521);await land('C','CLAIM_LAND',514,521);await land('C','CLAIM_LAND',513,521);
 await land('C','DEVELOP_LAND',513,521);await land('C','UPGRADE_FLAG',515,521);await land('C','DEVELOP_LAND',513,521);
 let v=await tile('A',513,521);assert(v.challengeOptions[0].blockers.includes('CONTEST_NEW_LAND_PROTECTED'));
 clock+=C.CONTEST_RULES.minAgeMs;v=await tile('A',513,521);assert(v.challengeOptions[0].eligible);
 const action=(v,type)=>({type,x:v.x,y:v.y,landRevision:v.landRevision,contestRevision:v.contestRevision,...(type==='RESOLVE_LAND_CONTEST'?{}:{slot:1})});
 const open=await request('A',action(v,'OPEN_LAND_CONTEST'));
 assert.equal((await call('A','gameAction',open)).state.landDuty.units['INFANTRY:1'],1000);
 boot();assert((await call('A','gameAction',open)).replayed);
 await assert.rejects(land('C','RELEASE_LAND',513,521),err('LAND_CONTEST_LOCKED'));
 await game('B',action(await tile('B',513,521),'JOIN_LAND_CONTEST'));
 await game('D',action(await tile('D',513,521),'JOIN_LAND_CONTEST'));
 const bId=(await call('B','getAlliance',{tag:null})).selfId;
 await assert.rejects(command('B','LEAVE','AAA',2),err('CONTEST_MEMBER_RESERVED'));
 await assert.rejects(command('A','REMOVE','AAA',2,null,bId),err('CONTEST_MEMBER_RESERVED'));
 assert.equal((await call('B','getAlliance',{tag:null})).membership,'AAA');
 assert.equal((await sector('C',513,521)).contests.length,1);
 clock=(await tile('E',513,521)).contest.endsAtMs;
 // Any practice account refresh now pumps the same private world queue.
 assert.equal((await sync('E')).state.home.realm,world.REALM);
 for(const slot of ['A','B','D']){const raw=records.get('demoPlayers/practice-council-'+slot);assert.equal(raw.troops['INFANTRY:1'].available,1200);assert(!raw.landDuty);}
 await command('B','LEAVE','AAA',2);
 assert.equal((await call('B','getAlliance',{tag:null})).membership,null);
 boot();v=await tile('C',513,521);assert.equal(v.contest.phase,'RESOLVED');assert.equal(v.territory.tag,'AAA');assert.equal(v.territory.development,2);assert.equal(v.contestHistory.length,1);assert.equal((await sector('A',513,521)).contests.length,0);
 await sync('E');assert.equal((await tile('A',513,521)).contestHistory.length,1);
 console.log('PASS local council: developed parcel, 24-hour contest, automatic private world queue on practice refresh, absent members released, atomic transfer, persistent result and exactly-once settlement');
 // The same private queue can award another practice profile without its login.
 const wm=require('../lib/wildlifeMap'),anchor=wm.wildAnchor(16,16),site={x:anchor.x,y:anchor.y};
 let creature=(await tile('A',site.x,site.y)).creature;
 const encounter=await game('A',{type:'START_WILD_AUTO',...site,slot:1,spawnRevision:creature.revision});
 clock=encounter.state.wildlife.active.readyAtMs;
 await sync('C');boot();
 const report=records.get('demoPlayers/practice-council-A').wildlife;
 assert(!report.active);assert.equal(report.completed,1);assert.deepEqual(report.history.at(-1).reward,wm.wildTier(site).reward);
 assert.equal(records.get('demoPlayers/practice-council-A').troops['INFANTRY:1'].available,1200);
 assert.equal((await tile('D',site.x,site.y)).creature.phase,'RESPAWNING');
 console.log('PASS local council: automatic wildlife for inactive practice account, persisted reward receipt, troop release and respawn');
 // Level-five traveler, no virtual purchase and no production configuration.
 const transfer={type:'TRANSFER_KINGDOM',destination:'demo-realm-2'};
 const old=(await sync('E')).state.home;
 const clearance=await call('E','getKingdoms');assert.equal(clearance.freeStatus,'AVAILABLE');assert(clearance.clearance.suggestions.length>0);
 const clean=snapshot();await call('E','getKingdoms');assert.equal(snapshot(),clean);
 const moved=await game('E',transfer);assert.equal(moved.state.home.realm,'demo-realm-2');assert(moved.state.kingdom.freeUsed);
 assert.equal((await tile('E',513,521)).territory,null);
 assert.equal((await tile('A',513,521)).territory.tag,'AAA');
 assert.equal((await tile('A',old.x,old.y)).isHome,false);
 await assert.rejects(game('E',{...transfer,destination:'demo-realm-3'}),err('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 boot();
 const relocated=await call('E','getKingdoms');assert.equal(relocated.clearance.transferReceipt.from.realm,world.REALM);assert.equal(relocated.clearance.transferReceipt.to.realm,'demo-realm-2');
 const point=relocated.clearance.suggestions[0];assert(point);
 await game('E',{type:'RELOCATE_CITY',x:point.x,y:point.y});boot();
 const reloaded=await call('E','getKingdoms');assert.equal(reloaded.clearance.relocateReceipt.to.x,point.x);assert(reloaded.relocateBlockers.includes('KINGDOM_RELOCATE_COOLDOWN'));assert(!reloaded.clearance.suggestions.length);
 assert.equal((await call('A','getKingdoms')).clearance.transferReceipt,null);
 console.log('PASS local council: level-five one-time transfer, distinct kingdom records, read-only suggestions and both receipts after WebView restart');
 // Exercise the actual packaged coordination handlers after a restart and realm migration.
 const coordGet=slot=>call(slot,'getAllianceDashboard');
 const coordA=await coordGet('A'),coordC=await coordGet('C');
 const coordCmd={type:'COORDINATION_FOCUS',tag:coordA.membership,revision:coordA.alliance.revision,boardRevision:coordA.alliance.coordination.revision,kind:'PALACE'};
 const coordRequest={operationId:crypto.randomUUID(),command:coordCmd},originalCity=(await sync('A')).state;
 assert.equal((await call('A','allianceAction',coordRequest)).replayed,false);
 boot();
 assert.equal((await call('A','allianceAction',coordRequest)).replayed,true);
 assert.equal((await coordGet('A')).alliance.coordination.focus.kind,'PALACE');
 assert.notEqual(coordA.membership,coordC.membership);
 assert.equal((await coordGet('C')).alliance.coordination.focus.kind,null);
 assert.equal((await call('E','getAllianceDashboard')).alliance,null);
 assert.deepEqual((await sync('A')).state,originalCity);
 console.log('PASS 109 actual council VM: fixed priority survives WebView restart, replay, different alliance and kingdom isolation, no player-state mutation');
 // An invalid write or corrupt world is never accepted by host. Failed call returns no changes.
 const unchanged=snapshot(),failure=await send('A','gameAction',{operationId:crypto.randomUUID(),expectedRevision:0,action:{type:'COLLECT'}});
 assert(!failure.ok&&!failure.changes);assert.equal(snapshot(),unchanged);
 const damaged=await send('A','syncState',{}, {records:[...records].filter(([p])=>p!=='demoPlayers/practice-council-B')});
 assert(!damaged.ok);assert.equal(damaged.reason,'LOCAL_COUNCIL_CORRUPT');
 assert(!ctx.bttCouncilAppend('wrong','garbage'));
 const stale=await send('A','syncState',{}, {initialized:true,records:[]});assert(!stale.ok);
 // Release source set and local persona data never share the user's personal city storage.
 const root=path.join(__dirname,'../../..');
 assert(fs.existsSync(path.join(root,'app/src/debug/assets/btt/council.js')));assert(!fs.existsSync(path.join(root,'app/src/main/assets/btt/council.js')));
 const kt=fs.readFileSync(path.join(root,'app/src/debug/java/com/zeekoltd/breakthethrones/LocalCouncilTransport.kt'),'utf8');
 assert(kt.includes('blockNetworkLoads = true')&&kt.includes('allowFileAccess = false')&&!/\.addJavascriptInterface\(/.test(kt));
 assert(kt.includes('btt_private_council_v1.json')&&!kt.includes('btt_offline_strategy_v1'));
 console.log('PASS local council: error rollback, corrupt store rejection, no implicit reset, bounded chunk protocol, debug-only asset and private storage');
})().catch(e=>{console.error(e);process.exitCode=1;});
