// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}

(async()=>{
 const a=await account(),s=await a.call('syncState'),market=await a.call('getAllianceExchange');
 assert.equal(market.membership,null);assert.equal(market.offers.length,0);assert.equal(market.own.length,0);assert.equal(market.access.lots.length,4);
 const catalog=await a.call('getCatalog');assert.equal(catalog.regionalExchange.ttlMs,86400000);
 await assert.rejects(a.call('previewGameAction',{expectedRevision:s.state.revision,action:{type:'POST_EXCHANGE',give:'wheat',tier:1}}),e=>e.status==='FAILED_PRECONDITION');
 const url='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/demo-realm-1/alliances/AAA/cooperation/regionalExchange';
 assert.equal((await fetch(url,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 console.log('PASS BTT_EXCHANGE_EMULATOR: locked nonmember, catalog, private board rules');
})().catch(e=>{console.error(e);process.exitCode=1;});
