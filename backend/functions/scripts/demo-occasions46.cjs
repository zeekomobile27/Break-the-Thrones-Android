// Real emulator smoke with two distinct anonymous test accounts. Works in a scheduled rest or locked event.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);await a('syncState');await b('syncState');
 const [one,two,cat]=await Promise.all([a('getRoyalEvents'),b('getRoyalEvents'),a('getCatalog')]);
 assert.equal(cat.royalOccasions.templates.length,6);assert.equal(one.active,null);assert.equal(two.active,null);assert.equal(one.available,0);assert.deepEqual(one.windows.map(w=>w.id),two.windows.map(w=>w.id));
 await assert.rejects(a('gameAction',{expectedRevision:one.playerRevision,operationId:randomUUID(),action:{type:'REPORT_OCCASION',eventId:'BUILDERS_CONGRESS_V1-0-172800000'}}),e=>e.status==='FAILED_PRECONDITION');
 const open=one.windows.find(w=>w.canEnroll);
 if(open){
  const action={type:'ENROLL_OCCASION',eventId:open.id},req={action,expectedRevision:one.playerRevision,operationId:randomUUID()};
  const q=await a('previewGameAction',{action,expectedRevision:one.playerRevision});assert.equal(q.balanceDelta.gold,0);
  await a('gameAction',req);assert((await a('gameAction',req)).replayed);
  const after=await a('getRoyalEvents'),other=await b('getRoyalEvents');
  assert.equal(after.active.id,open.id);assert.equal(other.active,null);assert.equal(after.aggregate.find(v=>v.id===open.id).participants,other.aggregate.find(v=>v.id===open.id).participants);
 }else{
  const future=one.windows[0];if(future)await assert.rejects(a('previewGameAction',{expectedRevision:one.playerRevision,action:{type:'ENROLL_OCCASION',eventId:future.id}}),e=>e.status==='FAILED_PRECONDITION');
 }
 console.log('PASS BTT_OCCASIONS_EMULATOR: calendar, isolated profiles, authorized enrollment or lock, replay and no forged reports');
})().catch(e=>{console.error(e);process.exitCode=1;});
