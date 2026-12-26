// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const a=await account();await a.call('syncState');const joined=await a.call('joinWorld'),h=joined.state.home;
 const tile=await a.call('getWorldTile',{x:h.x,y:h.y}),sec=await a.call('getSector',{cx:Math.floor(h.x/32),cy:Math.floor(h.y/32),after:null});
 assert.equal(tile.kind,'CASTLE');assert.equal(tile.contest,null);assert.equal(tile.contestRevision,0);assert.deepEqual(tile.contestHistory,[]);assert.equal(tile.landOptions.length,5);assert.deepEqual(tile.challengeOptions,[]);assert(Array.isArray(sec.contests));assert.equal(sec.ownContest,null);assert.equal(sec.landDuty,null);
 await assert.rejects(a.call('previewGameAction',{action:{type:'OPEN_LAND_CONTEST',x:h.x,y:h.y,slot:1,landRevision:tile.landRevision,contestRevision:0},expectedRevision:joined.state.revision}),e=>e.status==='FAILED_PRECONDITION');
 const base='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/'+h.realm;
 for(const path of ['/landContests/'+h.x+'_'+h.y,'/landContestArchive/private','/landContestHistory/'+h.x+'_'+h.y,'/alliances/AAA/territory/contestLock','/chunks/'+Math.floor(h.x/32)+'_'+Math.floor(h.y/32)+'/land/contests']){
  assert.equal((await fetch(base+path,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 }
 console.log('PASS BTT_LAND_CONTEST_EMULATOR: private records, sector and tile protocol, unauthorized opening denied');
})().catch(e=>{console.error(e);process.exitCode=1;});
