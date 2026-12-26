// Real emulator integration only. No Admin import or production endpoint.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);await Promise.all([a('syncState'),b('syncState')]);
 const [x,y]=await Promise.all([a('joinWorld'),b('joinWorld')]);
 const region=Math.floor(x.state.home.y/250)*4+Math.floor(x.state.home.x/250);
 assert.equal(x.derived.frontier.regions.length,16);assert.equal(x.derived.frontier.totalCompleted,0);
 const b0=await a('getFrontierRegion',{region});assert.equal(b0.completed,0);assert.equal(b0.reported,0);assert.deepEqual(b0.milestones.map(m=>m.count),[0,0,0]);
 await assert.rejects(a('previewGameAction',{expectedRevision:x.state.revision,action:{type:'START_FRONTIER',region,tier:1,slot:1}}),e=>e.status==='FAILED_PRECONDITION');
 await assert.rejects(a('gameAction',{operationId:randomUUID(),expectedRevision:x.state.revision,action:{type:'REPORT_FRONTIER',region}}),e=>e.status==='FAILED_PRECONDITION');
 await assert.rejects(a('previewGameAction',{expectedRevision:x.state.revision,action:{type:'CLAIM_FRONTIER_COMMUNITY',region,tier:1}}),e=>e.status==='FAILED_PRECONDITION');
 assert.equal((await b('getFrontierRegion',{region})).reported,0);assert.equal((await a('getFrontierRegion',{region})).playerRevision,x.state.revision);
 console.log('PASS BTT_FRONTIER_EMULATOR: isolated world profiles, catalog, regional board, rejection and no forged reports');
})().catch(e=>{console.error(e);process.exitCode=1;});
