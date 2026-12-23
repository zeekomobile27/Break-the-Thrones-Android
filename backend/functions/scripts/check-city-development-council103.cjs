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
 const initial=await sync('A'),other=await sync('B');
 const d=initial.derived.administration.development;
 const options=d.groups.filter(g=>['CONSTRUCTION','RESEARCH','INFANTRY','CAVALRY','ARCHER','HERO'].includes(g.group)&&g.choices.length);
 assert(options.length>=5);
 const action={type:'START_DEVELOPMENT_PLAN',orders:options.map(g=>g.choices[0].action)},expectedRevision=initial.state.revision;
 const before=snapshot(),q=await call('A','previewGameAction',{action,expectedRevision});assert.equal(snapshot(),before);
 const req={operationId:crypto.randomUUID(),requestId:crypto.randomUUID(),expectedRevision,action};
 const result=await call('A','gameAction',req);assert.equal(result.state.jobs.length,options.length);assert.deepEqual(result.state.resources,q.developmentPlan.balanceAfter);
 const persisted=snapshot();boot();assert.equal((await call('A','getPendingOperation',{method:'gameAction',request:req})).status,'ACCEPTED');
 await assert.rejects(call('A','gameAction',req),err('JOURNAL_ALREADY_ACCEPTED'));assert.equal(snapshot(),persisted);
 assert.deepEqual(records.get('demoPlayers/practice-council-B'),other.state);
 clock=Math.max(...result.state.jobs.map(j=>j.endsAtMs));await sync('B');
 const done=await sync('A');assert.equal(done.state.jobs.length,0);assert.equal(done.state.workHistory.length,options.length);
 console.log('PASS 103 bundled council actual VM: simultaneous private jobs persist across restart, receipt prevents duplicate charge, inactive city completes deadlines');
 const independent=await sync('B');
 const claims=done.derived.courtRewards.entries.slice(0,24).map(r=>({id:r.id,count:1}));assert(claims.length>=2);
 const rewards={type:'CLAIM_REWARD_PLAN',claims},rewardReq={operationId:crypto.randomUUID(),requestId:crypto.randomUUID(),expectedRevision:done.state.revision,action:rewards},prior=snapshot();
 const rewardQuote=await call('A','previewGameAction',{action:rewards,expectedRevision:done.state.revision});assert.equal(snapshot(),prior);assert.equal(rewardQuote.rewardPlan.totalClaims,claims.length);
 const granted=await call('A','gameAction',rewardReq);assert.equal(granted.state.revision,done.state.revision+1);
 for(const k of ['wheat','iron','gold'])assert.equal(granted.state.resources[k]-done.state.resources[k],rewardQuote.balanceDelta[k]);
 const saved=snapshot();boot();assert.equal((await call('A','getPendingOperation',{method:'gameAction',request:rewardReq})).status,'ACCEPTED');
 await assert.rejects(call('A','gameAction',rewardReq),err('JOURNAL_ALREADY_ACCEPTED'));assert.equal(snapshot(),saved);
 assert.deepEqual((await sync('B')).derived.courtRewards,independent.derived.courtRewards);
 console.log('PASS 111 actual council: earned rewards, aggregate preview, atomic receipt and persisted replay after restart, isolated second account');

})().catch(e=>{console.error(e);process.exitCode=1;});
