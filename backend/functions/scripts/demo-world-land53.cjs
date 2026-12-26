// Read-only protocol + rejection smoke test on the real emulator. No wall-clock override or test points.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
async function post(url,body,token){const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const data=await response.json();if(!response.ok||data.error){const error=Error(JSON.stringify(data));error.status=data.error?.status;throw error;}return data;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {uid:a.localId,token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
(async()=>{
 const w=require('../lib/world'),land=require('../lib/worldLand');
 const a=await account();await a.call('syncState');const joined=await a.call('joinWorld'),home=joined.state.home;
 const tile=await a.call('getWorldTile',{x:home.x,y:home.y});
 assert.equal(tile.kind,'CASTLE');assert(tile.isHome);assert.equal(tile.realm,home.realm);assert(!tile.relocation.eligible);
 const cx=Math.floor(home.x/32),cy=Math.floor(home.y/32),sector=await a.call('getSector',{cx,cy,after:null});
 assert.deepEqual(sector.nodes.map(n=>n.id),w.visibleNodes(cx,cy).map(n=>n.id));assert(sector.territory.length<=1024);assert(sector.creatures.length<=1);
 let free;
 outer:for(let y=sector.bounds.minY;y<=sector.bounds.maxY;y++)for(let x=sector.bounds.minX;x<=sector.bounds.maxX;x++)if(!land.protectedLand(x,y)&&!sector.castles.some(p=>p.x===x&&p.y===y)&&!sector.territory.some(p=>p.x===x&&p.y===y)){free={x,y};break outer;}
 assert(free);const plot=await a.call('getWorldTile',free);assert.equal(plot.kind,'EMPTY');assert(plot.landOptions.every(q=>!q.eligible&&q.blockers.includes('LAND_STAFF_REQUIRED')));
 await assert.rejects(a.call('previewGameAction',{action:{...free,type:'PLANT_FLAG',landRevision:plot.landRevision},expectedRevision:joined.state.revision}),e=>e.status==='FAILED_PRECONDITION');
 const base='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/'+home.realm;
 for(const path of ['/chunks/'+w.chunkKey(cx,cy)+'/land/board','/wildlife/531_531'])assert.equal((await fetch(base+path,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 console.log('PASS BTT_WORLD_LAND_EMULATOR: actual callable tile ownership, sparse sites, denied unauthorized claim and direct Firestore access');
})().catch(e=>{console.error(e);process.exitCode=1;});
