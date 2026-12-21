// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/us-central1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const w=require('../lib/world'),{randomUUID}=require('node:crypto');
 const a=await account(),s=await a.call('syncState'),realm=s.state.kingdom.id;
 assert(['demo-realm-1','demo-realm-2','demo-realm-3'].includes(realm));
 const joined=await a.call('joinWorld'),home=joined.state.home;assert.equal(home.realm,realm);
 const k=await a.call('getKingdoms'),c=await a.call('getRoyalCourt');assert.equal(k.realm,realm);assert.equal(k.freeStatus,'AVAILABLE');assert.equal(k.kingdoms.length,3);assert.equal(c.realm,realm);assert.equal(k.paidTransferEnabled,false);
 const dest=k.kingdoms.find(r=>r.id!==realm&&r.available);if(dest)await assert.rejects(a.call('previewGameAction',{expectedRevision:joined.state.revision,action:{type:'TRANSFER_KINGDOM',destination:dest.id}}),e=>e.status==='FAILED_PRECONDITION');
 const cx=Math.floor(home.x/32),cy=Math.floor(home.y/32),sector=await a.call('getSector',{cx,cy,after:null});assert.equal(sector.realm,realm);
 let target;outer:for(let y=sector.bounds.minY;y<=sector.bounds.maxY;y++)for(let x=sector.bounds.minX;x<=sector.bounds.maxX;x++){
  if(!require('../lib/worldLand').protectedLand(x,y)&&!sector.castles.some(p=>p.x===x&&p.y===y)){target={x,y};break outer;}
 }
 assert(target);const action={type:'RELOCATE_CITY',...target},req={expectedRevision:joined.state.revision,action,operationId:randomUUID()};
 const quote=await a.call('previewGameAction',{expectedRevision:joined.state.revision,action});assert.equal(quote.kingdomMove.to,realm);
 const moved=await a.call('gameAction',req);assert.equal(moved.state.home.x,target.x);assert.equal(moved.state.home.y,target.y);assert((await a.call('gameAction',req)).replayed);
 assert((await a.call('getKingdoms')).relocateBlockers.includes('KINGDOM_RELOCATE_COOLDOWN'));
 const url='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/'+realm+'/governance/royalCourt';assert.equal((await fetch(url,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 console.log('PASS BTT_KINGDOM_EMULATOR: assignment, private world, free transfer gate, actual relocation, replay, court and rules');
})().catch(e=>{console.error(e);process.exitCode=1;});
