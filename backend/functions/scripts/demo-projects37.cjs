// Firebase emulator integration, real anonymous accounts; no production deployment.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const [a,b,c]=await Promise.all([account(),account(),account()]);const [as,bs,cs]=await Promise.all([a,b,c].map(x=>x.call('syncState')));
 const tag='P'+randomBytes(3).toString('hex').toUpperCase();
 const cmd=(x,type,revision,mode=null)=>x.call('allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target:null,mode}});
 const get=x=>x.call('getAllianceProjects');
 const donate=(x,rev,resource,amount,operationId=randomUUID())=>x.call('donateAllianceProject',{operationId,donation:{tag,project:'GRANARY',stage:1,resource,amount,expectedRevision:rev}});
 await cmd(a,'CREATE',0,'OPEN');await cmd(b,'JOIN',1);
 await assert.rejects(get(c),e=>e.status==='FAILED_PRECONDITION');
 await assert.rejects(donate(c,cs.state.revision,'wheat',1000),e=>e.status==='FAILED_PRECONDITION');
 const op=randomUUID();const responses=await Promise.all([donate(a,as.state.revision,'wheat',1000,op),donate(a,as.state.revision,'wheat',1000,op)]);
 assert.equal(responses.filter(x=>x.replayed).length,1);assert.equal(responses[0].state.resources.wheat,9000);
 const av=await get(a),bv=await get(b);assert.equal(av.cooperation.personalTotal.wheat,1000);assert.equal(bv.cooperation.personalTotal.wheat,0);
 const race=await Promise.allSettled([donate(a,av.playerRevision,'gold',4000),donate(b,bv.playerRevision,'gold',4000)]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);assert.equal(race.filter(x=>x.status==='rejected').length,1);
 assert.equal((await get(a)).cooperation.projects[0].funded.gold,4000);
 await cmd(b,'LEAVE',2);await assert.rejects(get(b),e=>e.status==='FAILED_PRECONDITION');
 const base=`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/demoRealms/demo-realm-1`;
 assert.equal((await fetch(`${base}/alliances/${tag}/cooperation/projects`,{headers:{Authorization:`Bearer ${a.token}`}})).status,403);
 console.log('PASS BTT_PROJECTS_EMULATOR: atomic donation, duplicate receipt, competing donors, membership and direct read denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
