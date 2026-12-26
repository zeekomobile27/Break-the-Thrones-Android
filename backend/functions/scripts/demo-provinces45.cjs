// Firebase emulator only. Uses anonymous isolated profiles and legal game actions.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const d=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return async(name,data={})=>(await post('http://127.0.0.1:5001/demo-break-the-thrones/europe-west1/'+name,{data},d.idToken)).result;}
(async()=>{
 const [a,b]=await Promise.all([account(),account()]);let s=await a('syncState');await b('syncState');
 s=await a('joinWorld');const h=s.state.home,region=Math.floor(h.y/250)*4+Math.floor(h.x/250),board=await a('getProvince',{region});
 assert.equal(board.home,region);assert.equal(board.directory.length,16);assert.equal(board.works.length,4);assert.equal(board.works.reduce((sum,w)=>sum+w.stages.length,0),16);assert.equal(board.participations.length,0);
 const sector=await a('getSector',{cx:Math.floor(h.x/32),cy:Math.floor(h.y/32),after:null});assert(sector.regions.some(r=>r.region===region));
 const request={expectedRevision:board.playerRevision,expectedProvinceRevision:board.revision,command:{type:'PLEDGE',region,work:'ROADS_V1',tier:1}};
 await assert.rejects(a('previewProvinceAction',request),e=>e.status==='FAILED_PRECONDITION');
 await assert.rejects(a('provinceAction',{...request,operationId:randomUUID()}),e=>e.status==='FAILED_PRECONDITION');
 const other=await b('getProvince',{region});assert.equal(other.participations.length,0);assert.equal(other.revision,board.revision);assert.equal((await a('syncState')).state.resources.wheat,s.state.resources.wheat);
 await assert.rejects(a('gameAction',{operationId:randomUUID(),expectedRevision:board.playerRevision,action:{type:'PLEDGE_LOCAL_PROVINCE',work:'ROADS_V1',tier:1}}),e=>e.status==='INVALID_ARGUMENT');
 console.log('PASS BTT_PROVINCES_EMULATOR: real account isolation, directory, sector intersection, lock and local-branch denial');
})().catch(e=>{console.error(e);process.exitCode=1;});
