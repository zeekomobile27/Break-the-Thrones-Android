// Firebase emulator integration, real anonymous accounts; no production deployment.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const [a,b,c]=await Promise.all([account(),account(),account()]);const [as]=await Promise.all([a,b,c].map(x=>x.call('syncState')));
 const tag='H'+randomBytes(3).toString('hex').toUpperCase(),cmd=(x,type,revision,mode=null)=>x.call('allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target:null,mode}});
 await cmd(a,'CREATE',0,'OPEN');await cmd(b,'JOIN',1);
 const start=await a.call('gameAction',{operationId:randomUUID(),expectedRevision:as.state.revision,action:{type:'UPGRADE_BUILDING',building:'CASTLE'}}),job=start.state.jobs[0];
 const ownerId=(await a.call('getAllianceHelp')).selfId;
 assert.equal((await a.call('requestAllianceHelp',{jobId:job.id})).replayed,false);assert.equal((await a.call('requestAllianceHelp',{jobId:job.id})).replayed,true);
 await assert.rejects(c.call('getAllianceHelp'),e=>e.status==='FAILED_PRECONDITION');
 const give=()=>b.call('giveAllianceHelp',{ownerId,jobId:job.id});const result=await Promise.all([give(),give()]);assert.equal(result.filter(x=>!x.replayed).length,1);
 const reduced=result.find(x=>!x.replayed).reducedMs,next=await a.call('syncState');assert.equal(next.state.jobs[0].endsAtMs,job.endsAtMs-reduced);assert.deepEqual(next.state.resources,start.state.resources);
 const base=`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/demoRealms/demo-realm-1`;
 assert.equal((await fetch(`${base}/alliances/${tag}/cooperation/help`,{headers:{Authorization:`Bearer ${a.token}`}})).status,403);
 console.log('PASS BTT_HELP_EMULATOR: cross-account timer assistance, replay, membership, private storage');
})().catch(e=>{console.error(e);process.exitCode=1;});
