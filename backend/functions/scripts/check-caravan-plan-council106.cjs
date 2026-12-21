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
 let a=await sync('A'),b=await sync('B');
 if(!a.state.home)a=await call('A','joinWorld');
 if(!b.state.home)b=await call('B','joinWorld');
 // Mature fixture modifies only test storage. The actual launch/settlement runs inside embedded server handlers.
 const playerA='demoPlayers/practice-council-A',playerB='demoPlayers/practice-council-B';
 const fixture=structuredClone(records.get(playerA));fixture.buildings.CASTLE=22;fixture.heritage={CARAVANSERAI:4};fixture.resources={wheat:100000,iron:100000,gold:100000};records.set(playerA,fixture);
 a=await sync('A');
 const choices=a.derived.caravanPlan.sites,orders=['wheat','iron','gold'].map((k,i)=>({nodeId:choices.find(n=>n.resource===k).id,mode:['ROYAL','MERCHANT','SMALL'][i]}));
 const action={type:'START_CARAVAN_PLAN',orders},expectedRevision=a.state.revision;
 const before=snapshot(),quote=await call('A','previewGameAction',{action,expectedRevision});assert.equal(snapshot(),before);
 const req={operationId:'v'.repeat(80),requestId:crypto.randomUUID(),expectedRevision,action};
 const result=await call('A','gameAction',req);assert.equal(result.state.jobs.length,3);
 assert.deepEqual(result.state.resources,quote.caravanPlan.balanceAfter);
 const saved=snapshot();boot();assert.equal((await call('A','getPendingOperation',{method:'gameAction',request:req})).status,'ACCEPTED');
 await assert.rejects(call('A','gameAction',req),err('JOURNAL_ALREADY_ACCEPTED'));assert.equal(snapshot(),saved);
 assert.deepEqual(records.get(playerB),b.state);
 clock=quote.caravanPlan.latestReturnAtMs;await sync('B');const done=await sync('A');
 assert.equal(done.state.jobs.length,0);assert.equal(done.state.expeditionHistory.length,3);assert.equal(done.state.activities.counts.explore,3);
 assert.deepEqual((await sync('A')).state,done.state);
 console.log('PASS 106 actual shared council VM: 3 selected trips, no duplicate charge on restart, isolated second profile and exact independent return settlement');
})().catch(e=>{console.error(e);process.exitCode=1;});
