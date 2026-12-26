// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);
 await assert.rejects(a.call('getPalace'),e=>e.status==='FAILED_PRECONDITION');
 await Promise.all([a.call('syncState'),b.call('syncState')]);
 const first=await a.call('getPalace'),second=await b.call('getPalace');
 assert.equal(first.palace.requiredLevel,10);assert.equal(first.palace.contest,'STEWARDSHIP');
 assert.equal(first.palace.endAtMs-first.palace.startAtMs,14400000);
 // The two calls may straddle a week boundary; check the fixed weekly interval rather than identical timestamps.
 assert(Math.abs(first.palace.weekId-second.palace.weekId)<=1);
 assert.equal(first.palace.joined,false);assert(['LEGACY','CUTOFF'].includes(first.palace.scoring));assert.equal(typeof first.palace.rankingProvisional,'boolean');assert.equal(first.palace.projectedPersonalPoints,null);assert.equal(first.palace.personalRank,null);assert(!JSON.stringify(first.palace.history).includes('finalScores'));assert.equal(second.palace.joined,false);
 assert(first.palace.ranking.length<=20);assert(first.palace.history.length<=8);
 await assert.rejects(a.call('palaceAction',{type:'JOIN',weekId:first.palace.weekId,points:999}),e=>e.status==='INVALID_ARGUMENT');
 await assert.rejects(a.call('palaceAction',{type:'JOIN',weekId:first.palace.weekId-1}),e=>e.status==='FAILED_PRECONDITION');
 const path=`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/demoRealms/demo-realm-1/governance/palace`;
 assert.equal((await fetch(path,{headers:{Authorization:`Bearer ${a.token}`}})).status,403);
 assert.equal((await fetch(`${path}/members/${b.uid}`,{headers:{Authorization:`Bearer ${a.token}`}})).status,403);
 console.log('PASS BTT_PALACE_EMULATOR: authenticated isolated view, calendar, field rejection, stale week, direct read denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
