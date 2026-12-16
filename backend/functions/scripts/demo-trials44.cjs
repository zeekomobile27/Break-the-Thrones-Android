// Firebase emulator only. Uses anonymous isolated profiles and legal game actions.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/us-central1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);let s=await a('syncState');await b('syncState');
 const act=async action=>{s=await a('gameAction',{operationId:randomUUID(),expectedRevision:s.state.revision,action});return s;};
 assert.equal(s.derived.trials.stages.length,12);assert.equal(s.derived.daily.tasks.length,6);
 await act({type:'CLAIM_SUPPLY'});
 const id=randomUUID(),train={type:'TRAIN',troop:'INFANTRY',tier:1,amount:25};
 s=await a('gameAction',{operationId:id,expectedRevision:s.state.revision,action:train});
 await act({type:'SPEEDUP',jobId:id,item:'SPEED_5M'});
 const task=s.derived.daily.tasks.find(t=>t.id==='TRAIN_25');assert.equal(task.available,1);
 const req={operationId:randomUUID(),expectedRevision:s.state.revision,action:{type:'CLAIM_DAILY',task:task.id,claimNumber:task.claimNumber}};
 const both=await Promise.all([a('gameAction',req),a('gameAction',req)]);assert.equal(both.filter(x=>x.replayed).length,1);s=both[0];
 assert.equal(s.derived.daily.tasks.find(t=>t.id==='TRAIN_25').available,0);
 assert.equal((await b('syncState')).derived.daily.tasks.find(t=>t.id==='TRAIN_25').earned,0);
 await assert.rejects(a('previewGameAction',{expectedRevision:s.state.revision,action:{type:'START_BANNER_TRIAL',stage:'BANNER_01',slot:1}}),e=>e.status==='FAILED_PRECONDITION');
 console.log('PASS BTT_TRIALS_EMULATOR: daily entitlement, concurrent replay, isolation, locked early challenge');
})().catch(e=>{console.error(e);process.exitCode=1;});
