// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}

(async()=>{
 const a=await account();await a.call('syncState');
 const {palace}=await a.call('getPalace'),catalog=await a.call('getCatalog');
 assert.equal(palace.nextBasis,'CAMPAIGN_V2');assert.equal(palace.scoreParts.frontier,0);assert.equal(catalog.palaceCampaign.maximumCounted,5);assert.equal(catalog.palaceCampaign.prizes.length,4);
 const weekId=palace.weekId+1;
 await assert.rejects(a.call('getPalacePrizes',{weekId}),e=>e.status==='FAILED_PRECONDITION');
 await assert.rejects(a.call('getPalacePrizes',{weekId,points:900}),e=>e.status==='INVALID_ARGUMENT');
 const path='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/demo-realm-1/governance/palace/archives/'+weekId;
 assert.equal((await fetch(path,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 console.log('PASS BTT_PALACE_CAMPAIGN_EMULATOR: score catalog, locked archive, strict fields, Firestore denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
