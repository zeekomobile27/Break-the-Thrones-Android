// Real emulator integration only. No Admin import or production endpoint.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const a=await account();await a('syncState');const joined=await a('joinWorld'),home=joined.state.home;
 assert.equal(joined.derived.logistics.regions.length,16);assert.equal(joined.derived.logistics.range,64);
 await assert.rejects(a('previewGameAction',{expectedRevision:joined.state.revision,action:{type:'UPGRADE_LOGISTICS_STATION',region:joined.derived.logistics.homeRegion}}),e=>e.status==='FAILED_PRECONDITION');
 const sector=await a('getSector',{cx:Math.floor(home.x/32),cy:Math.floor(home.y/32),after:null});
 const action={type:'EXPLORE_CARAVAN',nodeId:sector.nodes[0].id,mode:'SMALL'};
 const operationId=randomUUID(),request={operationId,expectedRevision:sector.playerRevision,action};
 const q=await a('previewGameAction',{expectedRevision:sector.playerRevision,action});assert.equal(q.expedition.amount,sector.nodes[0].amount);
 const result=await a('gameAction',request);assert((await a('gameAction',request)).replayed);
 const cancel=await a('gameAction',{operationId:randomUUID(),expectedRevision:result.state.revision,action:{type:'CANCEL_EXPEDITION',jobId:operationId}});
 assert.equal(cancel.state.logistics,undefined);assert.equal(cancel.derived.logistics.regions.reduce((n,r)=>n+r.totalTrips,0),0);
 console.log('PASS BTT_LOGISTICS_EMULATOR: station directory, locked upgrade, sector quote, replay and canceled cargo excluded');
})().catch(e=>{console.error(e);process.exitCode=1;});
