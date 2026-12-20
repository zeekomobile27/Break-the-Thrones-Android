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
const player=slot=>'demoPlayers/practice-council-'+slot;
const raw=slot=>records.get(player(slot));


const anchor={x:531,y:531};
const {wildTimeline,checkWildState,checkWildLease}=require('../lib/wildlife');
const {fieldMissionPhase}=require('../lib/worldFieldMissions');
const {WILD_LEVELS}=require('../lib/wildlifeMap');
const duty=s=>s.derived.military.command.duties.find(d=>d.kind==='WILDLIFE');
const agenda=s=>s.derived.cityOperations.rows.find(d=>d.kind==='WILDLIFE');
const launch=async(slot)=>{
 const t=await tile(slot,anchor.x,anchor.y),q=t.creature.formations[0];assert(q.eligible);
 const action={type:'START_WILD_ROUND_TRIP',...anchor,slot:1,spawnRevision:t.creature.revision};
 const req=await request(slot,action),before=snapshot();
 const preview=await call(slot,'previewGameAction',{expectedRevision:req.expectedRevision,action});
 assert.equal(snapshot(),before);assert.equal(preview.fieldAction.timeline.finishAt-clock,q.roundTripMs);
 assert.equal(preview.fieldAction.timeline.travel,q.travelMs);
 const launched=await call(slot,'gameAction',req),trip=launched.state.wildlife.active;
 assert.equal(trip.autoVersion,2);assert.equal(trip.readyAtMs-clock,q.roundTripMs);
 assert.equal((await call(slot,'gameAction',req)).replayed,true);
 return {launched,trip,q};
};
(async()=>{
 for(const slot of ['A','B','C'])await sync(slot);
 const a=await launch('A'),{launched,trip,q}=a,tl=wildTimeline(trip,launched.state.home);
 assert.equal(tl.returnAt,trip.readyAtMs);assert.equal(tl.workEnd,tl.arrival+q.workMs);
 const available=launched.state.troops['INFANTRY:1'].available,resources=structuredClone(launched.state.resources);
 assert.equal(duty(launched).phase,'OUTBOUND');assert.equal(agenda(launched).nextAtMs,tl.arrival);
 assert.equal((await sector('B',anchor.x,anchor.y)).fieldMissions.length,0);
 const readOnly=snapshot();const tileA=await tile('A',anchor.x,anchor.y);
 assert.deepEqual(tileA.activeTimeline,tl);
 assert.equal((await tile('B',anchor.x,anchor.y)).active,null);
 assert.equal(snapshot(),readOnly);
 const advance=async (at,phase,next)=>{
  clock=at;const v=await sync('A'),row=agenda(v),d=duty(v);
  assert.equal(row.phase,phase);assert.equal(row.nextAtMs,next);assert.equal(d.phase,phase);
  assert.equal(v.state.troops['INFANTRY:1'].available,available);
  assert.deepEqual(v.state.resources,resources);
  const f=(await sector('A',anchor.x,anchor.y)).fieldMissions[0];
  assert.equal(fieldMissionPhase(f,clock),phase);assert.equal(f.returnAtMs,tl.returnAt);
  return d;
 };
 await advance(tl.arrival,'WORKING',tl.workEnd);
 await advance(tl.workEnd,'RETURNING',tl.returnAt);
 assert.equal((await tile('B',anchor.x,anchor.y)).creature.phase,'ENGAGED');
 await assert.rejects(game('A',{type:'FINISH_WILD',...anchor,jobId:trip.id}),err('WILD_NOT_READY'));
 await assert.rejects(game('A',{type:'CANCEL_WILD',...anchor,jobId:trip.id}),err('WILD_RECALL_UNAVAILABLE'));
 await advance(tl.returnAt-1,'RETURNING',tl.returnAt);
 clock=tl.returnAt;await sync('A');const done=await sync('A');
 assert(!duty(done));assert(!agenda(done));assert(!done.state.wildlife.active);
 const record=done.state.wildlife.history.at(-1);assert.equal(record.id,trip.id);assert.equal(record.status,'COMPLETE');assert.deepEqual(record.reward,q.reward);
 const report=done.derived.military.command.reports.find(r=>r.id===trip.id);assert.deepEqual(report.resourceDelta,q.reward);assert.deepEqual(report.wildJourney,record.journey);assert.equal(report.unitCount,record.journey.unitCount);assert.equal(report.ownScore,trip.score);assert.equal(report.wildJourney.returnsAtMs,tl.returnAt);
 const mail=await call('A','getRoyalDispatches');const message=mail.messages.find(m=>m.military?.ref===report.ref);assert.deepEqual(message.military,report);assert.equal(message.units,report.unitCount);
 console.log('PASS 86 bundled actual 3-leg mission: preview replay, exact phases in command and city agenda, no early credit, private field trail and matching report/mail');
 clock=tl.returnAt+WILD_LEVELS[trip.level-1].respawnMs;
 const b=await launch('B'),bt=b.trip,btm=wildTimeline(bt,b.launched.state.home);
 clock=bt.startedAtMs+Math.floor(btm.travel/2);
 const before=await sync('B'),beforeDuty=duty(before),req=await request('B',{type:'CANCEL_WILD',...anchor,jobId:bt.id});
 const cancelBefore=snapshot();const quote=await call('B','previewGameAction',{expectedRevision:req.expectedRevision,action:req.action});assert.equal(snapshot(),cancelBefore);
 const recalled=await call('B','gameAction',req),rec=recalled.state.wildlife.active,newTime=wildTimeline(rec,recalled.state.home);
 assert.equal(rec.recallAtMs,clock);assert.equal(rec.readyAtMs-clock,clock-bt.startedAtMs);
 assert.equal(quote.fieldAction.timeline.finishAt,rec.readyAtMs);assert.equal(duty(recalled).phase,'RETURNING');
 assert.deepEqual(duty(recalled).position,beforeDuty.position);
 assert.equal((await call('B','gameAction',req)).replayed,true);
 await assert.rejects(game('B',req.action),err('WILD_RECALL_UNAVAILABLE'));
 const f=(await sector('B',anchor.x,anchor.y)).fieldMissions[0];assert.equal(f.workEndsAtMs,rec.recallAtMs);assert(f.arrivesAtMs>f.workEndsAtMs);
 assert.equal(fieldMissionPhase(f,clock),'RETURNING');
 const saved=structuredClone(raw('B'));assert.throws(()=>checkWildState({...saved,wildlife:{...saved.wildlife,active:{...rec,readyAtMs:rec.readyAtMs+1}}}),/WILD_INTEGRITY/);
 const balance=structuredClone(recalled.state.resources);
 boot();clock=rec.readyAtMs;const cancelled=await sync('B');assert(!duty(cancelled));assert.deepEqual(cancelled.state.resources,balance);
 assert.equal(cancelled.state.wildlife.history.at(-1).status,'CANCELLED');assert.equal(cancelled.state.wildlife.history.at(-1).reward,undefined);
 const cr=cancelled.derived.military.command.reports.find(r=>r.id===bt.id);assert.equal(cr.status,'CANCELLED');assert.equal(cr.resourceDelta,null);assert.equal(cr.wildJourney.recalledAtMs,rec.recallAtMs);assert.equal(cr.wildJourney.returnsAtMs,rec.readyAtMs);
 assert.notEqual(report.ref,cr.ref);
 console.log('PASS 86 bundled recall: partial distance, no teleport at turnaround, preview replay and reload, corrupted deadline rejected, cancellation correspondence without payout');
 clock=rec.readyAtMs+60000;
 const c=await launch('C'),ct=c.trip,ctm=wildTimeline(ct,c.launched.state.home);
 clock=ctm.arrival+Math.floor(c.q.workMs/2);
 const retreat=await game('C',{type:'CANCEL_WILD',...anchor,jobId:ct.id});
 const rt=retreat.state.wildlife.active;assert.equal(rt.readyAtMs-clock,ctm.travel);
 assert.deepEqual(duty(retreat).position,anchor);assert.equal(duty(retreat).phase,'RETURNING');
 clock=rt.readyAtMs;const cDone=await sync('C');assert.equal(cDone.state.wildlife.history.at(-1).status,'CANCELLED');
 const past=structuredClone(raw('C'));past.home={realm:'demo-realm-2',x:100,y:100};checkWildState(past);
 const malformed=structuredClone(past);malformed.wildlife.history.at(-1).journey.returnsAtMs++;
 assert.throws(()=>checkWildState(malformed),/WILD_INTEGRITY/);
 console.log('PASS 86 recall while at target uses full return, retained journey remains valid after migration and forged historical timestamp fails');
 clock=rt.readyAtMs+60000;
 const d=await launch('D');const immediate=await game('D',{type:'CANCEL_WILD',...anchor,jobId:d.trip.id});
 const it=immediate.state.wildlife.active;
 assert.equal(it.recallAtMs,it.startedAtMs);assert.equal(it.readyAtMs-it.startedAtMs,1000);
 assert.deepEqual(duty(immediate).position,{x:immediate.state.home.x,y:immediate.state.home.y});
 clock=it.readyAtMs;assert(!duty(await sync('D')));
 console.log('PASS 86 immediate recall uses minimum bounded return delay, no teleport, no stranded duty');
})().catch(e=>{console.error(e);process.exitCode=1;});
