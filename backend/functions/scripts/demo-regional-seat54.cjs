// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const a=await account();await a.call('syncState');const j=await a.call('joinWorld'),h=j.state.home,region=Math.floor(h.y/250)*4+Math.floor(h.x/250);
 const v=await a.call('getRegionalSeat',{region,awardWeek:null});
 assert.equal(v.realm,h.realm);assert.equal(v.region,region);assert.equal(v.playerRevision,j.state.revision);assert(v.support.blockers.includes('SEAT_ALLIANCE_REQUIRED'));assert.equal(v.fund.slots,20);assert(!v.fund.open.eligible);assert(!v.award.eligible);
 const denied=type=>a.call('previewGameAction',{expectedRevision:j.state.revision,action:{type,region,week:v.week,seatRevision:0}});
 await assert.rejects(denied('SUPPORT_REGIONAL_SEAT'),e=>e.status==='FAILED_PRECONDITION');await assert.rejects(denied('OPEN_SEAT_FUND'),e=>e.status==='FAILED_PRECONDITION');
 const root='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/';
 for(const path of ['demoRealms/'+h.realm+'/regionalSeats/'+region+'_'+v.week,'demoRealms/'+h.realm+'/regionalSeatFunds/'+region+'_'+v.week,'demoPlayers/'+a.uid+'/regionalSeatTickets/'+v.week]){
  assert.equal((await fetch(root+path,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 }
 console.log('PASS BTT_REGIONAL_SEAT_EMULATOR: callable, rank/fund gates, private ledger rules and denied unauthorized contribution');
})().catch(e=>{console.error(e);process.exitCode=1;});
