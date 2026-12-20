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
 for(const slot of ['A','B']){await sync(slot);const s=structuredClone(raw(slot));s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;records.set(player(slot),s);}
 const a=await launch('A'),trip=a.trip,initial=wildTimeline(trip,a.launched.state.home);
 const boost=(id,phase,item)=>({type:'BOOST_WILD_MARCH',...anchor,jobId:id,phase,item});
 const task=()=>[...records].find(([key,v])=>key.includes('/worldDeadlines/')&&v.operation===trip.id)??[...records].find(([key])=>key.includes('/worldDeadlines/'));
 assert(task());const taskKey=task()[0];
 clock=trip.startedAtMs+Math.floor(initial.travel/2);
 const pre=await sync('A'),oldPosition=duty(pre).position,req=await request('A',boost(trip.id,'OUTBOUND','SPEED_5M')),before=snapshot();
 const quote=await call('A','previewGameAction',{expectedRevision:req.expectedRevision,action:req.action});
 assert.equal(snapshot(),before);assert.equal(quote.itemDelta.SPEED_5M,-1);assert(quote.fieldAction.boost.savedMs>0);
 const out=await call('A','gameAction',req),t=out.state.wildlife.active,time=wildTimeline(t,out.state.home);
 assert.equal(out.state.inventory.SPEED_5M,pre.state.inventory.SPEED_5M-1);assert.deepEqual(duty(out).position,oldPosition);
 assert.equal(t.readyAtMs,trip.readyAtMs-quote.fieldAction.boost.savedMs);
 assert.equal(records.get(taskKey).dueAtMs,t.readyAtMs);assert.equal(t.spawnRevision,trip.spawnRevision+1);
 assert.equal((await call('A','gameAction',req)).replayed,true);assert.equal((await sync('A')).state.inventory.SPEED_5M,out.state.inventory.SPEED_5M);
 assert.equal((await tile('A',anchor.x,anchor.y)).activeSpeedups.phase,'OUTBOUND');
 assert.equal((await tile('B',anchor.x,anchor.y)).activeSpeedups,null);
 await assert.rejects(game('A',boost(trip.id,'RETURN','SPEED_5M')),err('WILD_BOOST_PHASE'));
 await assert.rejects(game('B',boost(trip.id,'OUTBOUND','SPEED_5M')),err('WILD_NO_ACTIVE'));
 const field=(await sector('A',anchor.x,anchor.y)).fieldMissions[0];
 assert.equal(field.motion.outboundAnchorMs,clock);assert.equal(field.motion.outboundProgressPpm,500000);
 clock=time.arrival;assert.equal((await tile('A',anchor.x,anchor.y)).activeSpeedups,null);
 await assert.rejects(game('A',boost(trip.id,'OUTBOUND','SPEED_5M')),err('WILD_BOOST_PHASE'));
 clock=time.workEnd+Math.floor(time.travel/2);
 const backBefore=await sync('A'),pos=duty(backBefore).position;
 const backReq=await request('A',boost(trip.id,'RETURN','SPEED_15M')),backQuote=await call('A','previewGameAction',{action:backReq.action,expectedRevision:backReq.expectedRevision});
 assert.equal(backQuote.itemDelta.SPEED_15M,-1);
 const returning=await call('A','gameAction',backReq),r=returning.state.wildlife.active;
 assert.deepEqual(duty(returning).position,pos);assert.equal(r.readyAtMs,t.readyAtMs-backQuote.fieldAction.boost.savedMs);
 assert.equal(records.get(taskKey).dueAtMs,r.readyAtMs);assert.equal(returning.state.inventory.SPEED_15M,backBefore.state.inventory.SPEED_15M-1);
 const motion=(await sector('A',anchor.x,anchor.y)).fieldMissions[0].motion;
 assert.equal(motion.returnAnchorMs,clock);assert.equal(motion.returnProgressPpm,500000);
 const bad=structuredClone(raw('A'));bad.wildlife.active.outboundBoosts[0].endsAtMs++;
 assert.throws(()=>checkWildState(bad),/WILD_INTEGRITY/);
 clock=r.readyAtMs-1;assert((await sync('A')).state.wildlife.active);
 clock=r.readyAtMs;boot();const settled=await sync('A'),record=settled.state.wildlife.history.at(-1);
 assert.equal(record.status,'COMPLETE');assert.equal(record.journey.outboundBoosts.length,1);assert.equal(record.journey.returnBoosts.length,1);
 assert.deepEqual(record.journey,settled.derived.military.command.reports.find(x=>x.id===trip.id).wildJourney);
 assert.equal(records.has(taskKey),false);
 const forged=structuredClone(raw('A'));forged.wildlife.history.at(-1).journey.returnBoosts[0].endsAtMs++;
 assert.throws(()=>checkWildState(forged),/WILD_INTEGRITY/);
 console.log('PASS 87 bundled outward and return boosts: immutable quotes, inventory debit once, route position continuity, private options, updated lease/task, exact history and tamper rejection');
 clock=r.readyAtMs+WILD_LEVELS[trip.level-1].respawnMs;
 const b=await launch('B'),bt=b.trip,tl=wildTimeline(bt,b.launched.state.home);
 clock=bt.startedAtMs+Math.floor(tl.travel/4);
 const boosted=await game('B',boost(bt.id,'OUTBOUND','SPEED_15M')),newTrip=boosted.state.wildlife.active,newTl=wildTimeline(newTrip,boosted.state.home);
 clock+=Math.floor((newTl.arrival-clock)/2);
 const preRecall=await sync('B'),old=duty(preRecall).position;
 const recalled=await game('B',{type:'CANCEL_WILD',...anchor,jobId:bt.id}),rec=recalled.state.wildlife.active;
 assert.deepEqual(duty(recalled).position,old);
 const m=(await sector('B',anchor.x,anchor.y)).fieldMissions[0].motion;
 assert.equal(rec.readyAtMs-clock,Math.max(1000,Math.ceil(tl.travel*m.turnPpm/1000000)));
 const res=structuredClone(recalled.state.resources);
 clock=rec.readyAtMs;const cancel=await sync('B');
 assert.equal(cancel.state.wildlife.history.at(-1).status,'CANCELLED');assert.deepEqual(cancel.state.resources,res);
 console.log('PASS 87 boosted recall turns at actual earned progress, returns at ordinary rate, cancels without reward');
 // Exercise the same wilderness action path with enough existing items to reach
 // the per-leg cap; each rejection must leave the persisted fixture unchanged.
 clock=rec.readyAtMs+60000;
 const c=structuredClone(raw('A'));c.inventory.SPEED_5M=20;records.set(player('A'),c);
 const many=await launch('A'),mid=many.trip.id;
 const forgedAction={...boost(mid,'OUTBOUND','SPEED_5M'),savedMs:999999};
 await assert.rejects(game('A',forgedAction));
 for(let i=0;i<5;i++)await game('A',boost(mid,'OUTBOUND','SPEED_5M'));
 const capped=await sync('A'),cappedSnap=snapshot();
 assert.equal(capped.state.wildlife.active.outboundBoosts.length,5);
 assert.equal((await tile('A',anchor.x,anchor.y)).activeSpeedups.options.length,0);
 await assert.rejects(game('A',boost(mid,'OUTBOUND','SPEED_5M')),err('MARCH_BOOST_LIMIT'));
 assert.equal(snapshot(),cappedSnap);
 console.log('PASS 87 wilderness per-leg cap, forged quote rejected, no sixth debit or deadline change');

})().catch(e=>{console.error(e);process.exitCode=1;});
