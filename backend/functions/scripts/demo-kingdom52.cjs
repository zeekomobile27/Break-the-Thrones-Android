// Real emulator: current free-transfer policy, no fake progression, no Admin SDK.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){
 const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;
}
async function account(){
 const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});
 return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};
}
const request=(state,action)=>({expectedRevision:state.revision,action,operationId:randomUUID()});
const denied=reason=>e=>e.status==='FAILED_PRECONDITION'&&e.message.includes(reason);
const portable=['resources','buildings','troops','research','inventory','heroes','weapons','skins','activeSkin'];
async function exerciseKingdom(a){
 const s=await a.call('syncState'),source=s.state.kingdom.id;
 assert.equal(s.state.buildings.CASTLE,1);
 assert(['demo-realm-1','demo-realm-2'].includes(source),'Realm three is reserved for the CI governance fixture');
 const joined=await a.call('joinWorld'),home=joined.state.home;assert.equal(home.realm,source);
 const k=await a.call('getKingdoms'),c=await a.call('getRoyalCourt');
 assert.equal(k.realm,source);assert.equal(k.freeStatus,'AVAILABLE');assert.equal(k.kingdoms.length,3);assert.equal(c.realm,source);assert.equal(k.paidTransferEnabled,false);assert.deepEqual(k.transferBlockers,[]);
 const dest=k.kingdoms.find(r=>r.id!==source&&r.id!=='demo-realm-3'&&r.available);assert(dest,'Test requires a genuinely available second kingdom');
 const transfer={type:'TRANSFER_KINGDOM',destination:dest.id},req=request(joined.state,transfer);
 // Current rule (v104+): one free transfer from castle 1 through 5, including 1.
 const quote=await a.call('previewGameAction',{expectedRevision:req.expectedRevision,action:transfer});
 assert.equal(quote.kingdomMove.to,dest.id);
 const unchanged=await a.call('getKingdoms');assert.equal(unchanged.realm,source);assert.equal(unchanged.freeStatus,'AVAILABLE');assert.equal(unchanged.playerRevision,joined.state.revision);assert.deepEqual(unchanged.home,home);assert.equal(unchanged.clearance.transferReceipt,null);
 const moved=await a.call('gameAction',req);
 assert.equal(moved.state.kingdom.id,dest.id);assert.equal(moved.state.home.realm,dest.id);assert.equal(moved.state.revision,joined.state.revision+1);
 for(const key of portable)assert.deepEqual(moved.state[key],joined.state[key],`transfer changed ${key}`);
 const replay=await a.call('gameAction',req);assert(replay.replayed);assert.deepEqual(replay.state.home,moved.state.home);
 const now=await a.call('getKingdoms');assert.equal(now.realm,dest.id);assert.equal(now.freeStatus,'USED');assert(now.transferBlockers.includes('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 assert.equal(now.clearance.transferReceipt.from.realm,source);assert.equal(now.clearance.transferReceipt.to.realm,dest.id);
 assert.deepEqual({x:now.clearance.transferReceipt.to.x,y:now.clearance.transferReceipt.to.y},{x:moved.state.home.x,y:moved.state.home.y});
 const again=request(moved.state,{type:'TRANSFER_KINGDOM',destination:source});
 await assert.rejects(a.call('previewGameAction',{expectedRevision:again.expectedRevision,action:again.action}),denied('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 await assert.rejects(a.call('gameAction',again),denied('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 // Read world only in the new realm; use an authoritative unoccupied relocation suggestion.
 const position=moved.state.home,cx=Math.floor(position.x/32),cy=Math.floor(position.y/32);
 const sector=await a.call('getSector',{cx,cy,after:null});assert.equal(sector.realm,dest.id);
 assert(now.clearance.suggestions.length>0);const target=now.clearance.suggestions[0];
 const action={type:'RELOCATE_CITY',x:target.x,y:target.y},relocate=request(moved.state,action);
 const localQuote=await a.call('previewGameAction',{expectedRevision:relocate.expectedRevision,action});assert.equal(localQuote.kingdomMove.to,dest.id);
 const local=await a.call('gameAction',relocate);assert.equal(local.state.home.x,target.x);assert.equal(local.state.home.y,target.y);assert((await a.call('gameAction',relocate)).replayed);
 const after=await a.call('getKingdoms');assert(after.relocateBlockers.includes('KINGDOM_RELOCATE_COOLDOWN'));assert.equal(after.freeStatus,'USED');
 assert.equal(after.clearance.relocateReceipt.to.realm,dest.id);assert.deepEqual(after.clearance.transferReceipt,now.clearance.transferReceipt);
 return {source,destination:dest.id};
}
module.exports={exerciseKingdom};
if(require.main===module)(async()=>{
 const a=await account(),{source,destination}=await exerciseKingdom(a);
 // Both old/new kingdoms' private records are denied to clients.
 for(const realm of [source,destination]){
  const url='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/'+realm+'/governance/royalCourt';
  assert.equal((await fetch(url,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 }
 console.log('PASS BTT_KINGDOM_EMULATOR: level-one free transfer, read-only quote, portable assets, exact replay, spent right, local relocation and private rules');
})().catch(e=>{console.error(e);process.exitCode=1;});
