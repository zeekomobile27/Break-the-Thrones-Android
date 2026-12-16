const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){return post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});}
async function call(name,data,token){return (await post(`http://127.0.0.1:5001/${project}/us-central1/${name}`,{data},token)).result;}
const expect=(p,status)=>assert.rejects(p,e=>e.status===status);
(async()=>{
 const a=await account(),b=await account();const c=(name,data)=>call(name,data,a.idToken),d=(name,data)=>call(name,data,b.idToken);
 const [first,second]=await Promise.all([c('syncState',{}),d('syncState',{})]);
 const action={type:'UPGRADE_BUILDING',building:'CASTLE'};
 const req={action,expectedRevision:first.state.revision,operationId:randomUUID()};
 // Real Firestore retries can return ABORTED under contention: retry only identical IDs.
 async function sendSame(){for(let i=0;i<4;i++){try{return await c('gameAction',req);}catch(e){if(e.status!=='ABORTED'||i===3)throw e;await new Promise(r=>setTimeout(r,100*(i+1)));}}}
 const replies=await Promise.all(Array.from({length:6},sendSame));
 assert.equal(replies.filter(r=>!r.replayed).length,1);assert(replies.every(r=>r.state.resources.wheat===7500));
 const synced=await c('syncState',{});assert.equal(synced.state.jobs.length,1);
 const otherReq={action,expectedRevision:second.state.revision};
 const conflicting=await Promise.allSettled(Array.from({length:4},()=>d('gameAction',{...otherReq,operationId:randomUUID()})));
 assert.equal(conflicting.filter(r=>r.status==='fulfilled').length,1);
 assert(conflicting.filter(r=>r.status==='rejected').every(r=>r.reason.status==='ABORTED'));
 const other=await d('syncState',{});assert.equal(other.state.resources.wheat,7500);assert.equal(other.state.jobs.length,1);
 await expect(c('gameAction',{'action,expectedRevision':1,operationId:randomUUID()}),'INVALID_ARGUMENT');
 await expect(c('gameAction',{...req,operationId:'__reserved_operation__'}),'INVALID_ARGUMENT');
 await expect(c('gameAction',{...req,action:{type:'COLLECT'}}),'ALREADY_EXISTS');
 await expect(c('gameAction',{expectedRevision:synced.state.revision,operationId:randomUUID(),action:{type:'BUY_ITEM',item:'VIP_30D',amount:100}}),'FAILED_PRECONDITION');
 const after=await c('syncState',{});assert.equal(after.state.resources.wheat,7500);assert.equal(after.state.resources.gold,4200);
 console.log('Firebase emulator reliability: replay, concurrent revision conflict, malformed request, rejected spend, account isolation passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
