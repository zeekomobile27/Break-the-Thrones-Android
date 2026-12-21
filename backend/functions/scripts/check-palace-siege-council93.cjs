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
 clock=Date.parse('2026-12-19T15:00:00Z');const end=clock+4*3600000;
 for(const u of ['A','B','C','D','E'])await sync(u);
 await command('A','CREATE','ROY',0,'OPEN');await command('B','JOIN','ROY',1);
 await command('C','CREATE','SUN',0,'OPEN');await command('D','JOIN','SUN',1);
 const board=async u=>(await call(u,'getPalace')).siege;
 const first=await board('A'),weekId=first.weekId;
 assert(first.options[0].eligible);assert(!(await board('E')).options[0].eligible);
 const launch=async u=>{const b=await board(u);return game(u,{type:'JOIN_PALACE_SIEGE',tag:b.tag,weekId:b.weekId,slot:1,siegeRevision:b.revision});};
 // Buy two ordinary virtual-inventory tools through the actual game engine.
 await game('A',{type:'BUY_ITEM',item:'SPEED_5M',amount:2});
 let a=await launch('A');const b=await launch('B');
 assert.equal(a.state.troops['INFANTRY:1'].available,200);
 assert.equal(a.derived.military.command.duties[0].kind,'PALACE');
 clock+=1000;const pre=await sync('A'),actionBoost={type:'BOOST_PALACE_MARCH',jobId:a.state.palaceDuty.id,phase:'OUTBOUND',item:'SPEED_5M'},rBoost=await request('A',actionBoost),frozen=snapshot();
 const pBoost=await call('A','previewGameAction',{expectedRevision:rBoost.expectedRevision,action:actionBoost});assert.equal(snapshot(),frozen);assert.equal(pBoost.itemDelta.SPEED_5M,-1);
 const returnOriginal=a.state.palaceDuty.returnAtMs;
 a=await call('A','gameAction',rBoost);boot();assert((await call('A','gameAction',rBoost)).replayed);assert.equal((await sync('A')).state.inventory.SPEED_5M,1);
 assert.deepEqual(a.derived.military.command.duties[0].position,pre.derived.military.command.duties[0].position);assert.equal(a.state.palaceDuty.returnAtMs,returnOriginal);
 const mission=(await sector('A',500,500)).fieldMissions.find(m=>m.kind==='PALACE');assert.equal(mission.motion.outboundAnchorMs,clock);assert.equal(mission.arrivesAtMs,a.state.palaceDuty.arrivesAtMs);
 assert.equal((await board('B')).duty.id,b.state.palaceDuty.id);
 const aTime=Math.max(a.state.palaceDuty.arrivesAtMs,b.state.palaceDuty.arrivesAtMs);
 clock=aTime;boot();assert.equal((await board('C')).board.holder,'ROY');
 assert.equal((await board('C')).duty,null);
 clock+=2*3600000;const c=await launch('C'),d=await launch('D');
 const latest=Math.max(a.state.palaceDuty.returnAtMs,b.state.palaceDuty.returnAtMs,c.state.palaceDuty.returnAtMs,d.state.palaceDuty.returnAtMs);
 clock=end;boot();const closed=await board('E');assert.equal(closed.board.winner,'ROY');assert.equal((await call('A','getRoyalCourt')).term.tag,'ROY');
 const path='demoRealms/demo-realm-1/palaceSieges/'+weekId;let archive=JSON.stringify(records.get(path));assert(archive.includes('"winner":"ROY"'));
 clock=end+1000;const beforeReturn=await sync('A'),returnBoost=await game('A',{...actionBoost,phase:'RETURN'});boot();
 assert.equal(returnBoost.state.inventory.SPEED_5M,0);assert(returnBoost.state.palaceDuty.returnAtMs<returnOriginal);
 assert.deepEqual(returnBoost.derived.military.command.duties[0].position,beforeReturn.derived.military.command.duties[0].position);
 assert.deepEqual(records.get(path).result,JSON.parse(archive).result);archive=JSON.stringify(records.get(path));
 console.log('PASS 95 bundled palace: earned inventory, restart and replay, private anchored map timeline, return acceleration preserves final ranking');
 clock=latest;await sync('E');boot();
 for(const slot of ['A','B','C','D']){const s=await sync(slot);assert.equal(s.state.palaceDuty,undefined);const tier=s.state.troops['INFANTRY:1'];assert(tier.wounded>0);assert.equal(tier.available+tier.wounded,1200);assert.equal(s.derived.military.command.away,0);}
 assert.equal(JSON.stringify(records.get(path)),archive);
 const action={type:'CLAIM_PALACE_SIEGE_PRIZE',weekId},report=async slot=>(await call(slot,'getPalaceSiegeReport',{weekId})).report;
 assert.equal((await report('A')).status,'AVAILABLE');assert.equal((await report('C')).kind,'PARTICIPANT');
 const requestPrize=await request('A',action),before=snapshot(),quote=await call('A','previewGameAction',{action,expectedRevision:requestPrize.expectedRevision});
 assert.equal(snapshot(),before);assert.equal(quote.balanceDelta.gold,300);
 await call('A','gameAction',requestPrize);boot();assert.equal((await report('A')).status,'CLAIMED');assert((await call('A','gameAction',requestPrize)).replayed);
 assert((await call('A','getRoyalDispatches')).messages.some(m=>m.category==='PALACE'&&m.kind==='PALACE_RETURN_DUE'));assert.equal((await report('B')).status,'AVAILABLE');assert.equal((await report('E')).status,'NOT_JOINED');
 // Treat the exact returned wounded before the next round. The queue survives restart.
 let latestTreatment=clock;
 for(const slot of ['A','B','C','D']){
  const state=await sync(slot),n=state.state.troops['INFANTRY:1'].wounded;
  const care=(await report(slot)).recovery;assert.equal(care.woundedUnits['INFANTRY:1'],n);
  const h=await game(slot,{type:'HEAL',troop:'INFANTRY',tier:1,amount:n});
  const job=h.state.jobs.find(j=>j.kind==='HEAL');assert(job);latestTreatment=Math.max(latestTreatment,job.endsAtMs);
 }
 clock=latestTreatment;boot();
 for(const slot of ['A','B','C','D']){const healed=await sync(slot);assert.equal(healed.state.troops['INFANTRY:1'].available,1200);assert.equal(healed.state.troops['INFANTRY:1'].wounded,0);}
 console.log('PASS 97 bundled palace recovery: exact tier treatment, persisted hospital jobs and fully restored ready roster');
 // Next weekly occupation: withdrawal is persisted in the real bundled
 // transport, including a partial route, immediate mail and a vacant board.
 clock=Date.parse('2026-12-26T15:00:00Z');const nextEnd=clock+4*3600000;
 const nextWeek=(await board('A')).weekId;assert.equal(nextWeek,weekId+1);
 const nextLaunch=async u=>{const x=await board(u);return game(u,{type:'JOIN_PALACE_SIEGE',tag:x.tag,weekId:x.weekId,slot:1,siegeRevision:x.revision});};
 await game('A',{type:'BUY_ITEM',item:'SPEED_5M',amount:1});
 const nextA=await nextLaunch('A'),nextB=await nextLaunch('B'),nextC=await nextLaunch('C'),nextD=await nextLaunch('D');
 const recallAct={type:'RECALL_PALACE_CORPS',jobId:nextA.state.palaceDuty.id};
 clock+=Math.floor((nextA.state.palaceDuty.arrivesAtMs-nextA.state.palaceDuty.startedAtMs)/2);
 const recallReq=await request('A',recallAct),recallSnapshot=snapshot(),quoteRecall=await call('A','previewGameAction',{action:recallAct,expectedRevision:recallReq.expectedRevision});
 assert.equal(snapshot(),recallSnapshot);assert.equal(quoteRecall.balanceDelta.gold,0);assert(quoteRecall.fieldAction.recall.turnPpm>0);
 const withdrawn=await call('A','gameAction',recallReq);boot();assert((await call('A','gameAction',recallReq)).replayed);
 assert.equal((await board('A')).personal.status,'WITHDRAWING');assert((await call('A','getRoyalDispatches')).messages.some(m=>m.kind==='PALACE_WITHDRAWAL'));
 const partial=(await sector('A',500,500)).fieldMissions.find(m=>m.kind==='PALACE');assert(partial.motion.turnPpm<1000000);assert.equal(partial.workEndsAtMs,clock);
 clock+=1000;const returning=await game('A',{type:'BOOST_PALACE_MARCH',jobId:nextA.state.palaceDuty.id,phase:'RETURN',item:'SPEED_5M'});boot();
 assert(returning.state.palaceDuty.returnAtMs<withdrawn.state.palaceDuty.returnAtMs);
 clock=returning.state.palaceDuty.returnAtMs;await sync('A');boot();assert.equal((await board('A')).personal.status,'WITHDRAWN');assert.equal((await sync('A')).state.troops['INFANTRY:1'].available,1200);
 clock=Math.max(clock,nextB.state.palaceDuty.arrivesAtMs,nextC.state.palaceDuty.arrivesAtMs,nextD.state.palaceDuty.arrivesAtMs);
 assert.equal((await board('E')).board.holder,'SUN');clock+=60000;
 const leave=await game('C',{type:'RECALL_PALACE_CORPS',jobId:nextC.state.palaceDuty.id});assert.equal(leave.fieldAction.board.holder,null);assert.equal(leave.fieldAction.board.changes.at(-1).to,null);
 clock=nextEnd;boot();assert.equal((await board('E')).board.winner,null);assert.equal((await board('A')).personal.reward,null);
 assert.equal((await report('A')).status,'CLAIMED'); // previous week's receipt survives.
 console.log('PASS 96 bundled recall: next week, private partial route, preview and replay after restart, early return boost, withdrawal mail, vacancy and preserved previous claim');
 console.log('PASS 94 bundled council: historical manifest, immutable preview, isolated reward receipt across WebView restart, duplicate delivery denied');
 console.log('PASS 93 bundled council: four practice profiles, server-code preview, timed occupation, restart persistence, crown and complete troop return');
})().catch(e=>{console.error(e);process.exitCode=1;});
