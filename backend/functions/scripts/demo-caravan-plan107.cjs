// Production callable scenario for a new city. Runs against actual emulator HTTP in CI.
// No injected currency/levels or real accounts; the three-slot case is covered separately.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();
 if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;
}
async function account(){
 const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});
 return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;
}
async function exerciseCaravan(a,b){
 await Promise.all([a('syncState'),b('syncState')]);
 const [joined,other]=await Promise.all([a('joinWorld'),b('joinWorld')]);
 const plan=joined.derived.caravanPlan;
 assert.equal(plan.free,1);assert(plan.sites.length>=2);
 const orders=plan.sites.slice(0,2).map(n=>({nodeId:n.id,mode:'SMALL'}));
 const expectedRevision=joined.state.revision;
 const excessive={type:'START_CARAVAN_PLAN',orders};
 const reject=e=>e.status==='FAILED_PRECONDITION'&&e.message.includes('EXPEDITION_ACTIVE');
 await assert.rejects(a('previewGameAction',{expectedRevision,action:excessive}),reject);
 await assert.rejects(a('gameAction',{expectedRevision,operationId:randomUUID(),action:excessive}),reject);
 const action={type:'START_CARAVAN_PLAN',orders:orders.slice(0,1)};
 const q=await a('previewGameAction',{expectedRevision,action});
 assert.equal(q.caravanPlan.trips.length,1);assert.equal(q.caravanPlan.trips[0].nodeId,orders[0].nodeId);
 assert.equal(q.caravanPlan.trips[0].amount,plan.sites[0].amount);
 assert.equal(q.revision,expectedRevision);assert.deepEqual(q.caravanPlan.balanceAfter,joined.state.resources);
 const sector={cx:Math.floor(joined.state.home.x/32),cy:Math.floor(joined.state.home.y/32),after:null};
 const read=await a('getSector',sector);assert.equal(read.playerRevision,expectedRevision);assert.equal(read.active.length,0);
 const req={expectedRevision,operationId:randomUUID(),requestId:randomUUID(),action};
 const accepted=await a('gameAction',req);
 assert.equal(accepted.state.revision,expectedRevision+1);assert.equal(accepted.journalReceipt.status,'ACCEPTED');
 const job=accepted.state.jobs.find(j=>j.id===req.operationId+':V1');assert(job);
 assert.equal(accepted.derived.caravanFleet.active,1);
 const lookup={method:'gameAction',request:req};
 assert.equal((await a('getPendingOperation',lookup)).status,'ACCEPTED');
 assert.equal((await b('getPendingOperation',lookup)).status,'NOT_FOUND');
 await assert.rejects(a('gameAction',req),e=>e.status==='ALREADY_EXISTS'&&e.message.includes('JOURNAL_ALREADY_ACCEPTED'));
 assert.equal((await a('getSector',sector)).active[0].id,job.id);
 assert.equal((await b('getSector',sector)).active.length,0);
 const cancellation={expectedRevision:accepted.state.revision,operationId:randomUUID(),action:{type:'CANCEL_EXPEDITION',jobId:job.id}};
 const cancelled=await a('gameAction',cancellation);
 assert.equal(cancelled.state.jobs.length,0);assert.equal(cancelled.derived.caravanFleet.active,0);
 assert.equal(cancelled.state.expeditionHistory.at(-1).status,'CANCELLED');
 assert.deepEqual(cancelled.state.resources,joined.state.resources);
 assert((await a('gameAction',cancellation)).replayed);
 assert.equal((await b('getSector',sector)).playerRevision,other.state.revision);
}
module.exports={exerciseCaravan};
if(require.main===module)(async()=>{
 const [a,b]=await Promise.all([account(),account()]);
 await exerciseCaravan(a,b);
 console.log('PASS BTT_CARAVAN_PLAN_EMULATOR: true HTTP and Firestore integration, locked capacity, exact preview, private journal and child cancellation');
})().catch(e=>{console.error(e);process.exitCode=1;});
