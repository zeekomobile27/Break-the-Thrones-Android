// Real emulator integration only. No Admin import or production endpoint.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);await Promise.all([a('syncState'),b('syncState')]);
 const [j,k]=await Promise.all([a('joinWorld'),b('joinWorld')]),home=j.state.home;assert.notDeepEqual(home,k.state.home);
 const params={cx:Math.floor(home.x/32),cy:Math.floor(home.y/32),after:null},s=await a('getSector',params);
 assert.deepEqual(s.home,home);assert.equal(s.playerRevision,j.state.revision);assert(s.castles.some(x=>x.x===home.x&&x.y===home.y));assert(s.castles.every(x=>Object.keys(x).sort().join(',')==='kind,x,y'));
 const node=s.nodes[0],action={type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'SMALL'},preview=await a('previewGameAction',{expectedRevision:s.playerRevision,action});assert.equal(preview.expedition.amount,node.amount);
 const operationId=randomUUID(),request={operationId,expectedRevision:s.playerRevision,action};const result=await a('gameAction',request);assert.equal((await a('gameAction',request)).replayed,true);
 assert.equal((await a('getSector',params)).active[0].id,operationId);assert.equal((await b('getSector',params)).active.length,0);
 const cancelled=await a('gameAction',{operationId:randomUUID(),expectedRevision:result.state.revision,action:{type:'CANCEL_EXPEDITION',jobId:operationId}});
 assert.equal((await a('getSector',params)).fleet.active,0);assert.equal(cancelled.state.expeditionHistory.at(-1).status,'CANCELLED');
 await assert.rejects(a('getSector',{...params,after:'1000_0'}),e=>e.status==='INVALID_ARGUMENT');
 console.log('PASS BTT_WORLD_SECTOR_EMULATOR: true transaction query, isolated fleet, quotes, replay and cancellation');
})().catch(e=>{console.error(e);process.exitCode=1;});
