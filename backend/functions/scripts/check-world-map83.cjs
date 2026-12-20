// Tests the actual bundled WebView callable transport, not a hand-written replica of its API.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const bundle=fs.readFileSync(path.join(__dirname,'../../../app/src/debug/assets/btt/council.js'),'utf8');
const world=require('../lib/world'),C=require('../lib/landContests'),W=require('../lib/worldLand');
let ctx,records=new Map(),clock=Date.parse('2026-12-18T00:30:00Z'),initialized=false,sequence=0;
function boot(){ctx=vm.createContext({TextEncoder});vm.runInContext(bundle,ctx);}
boot();
const snapshot=()=>JSON.stringify([...records]);
async function send(slot,method,data={},override={}){
 const key='r'+(++sequence),q={slot,method,data,now:clock,initialized,records:[...records],...override};
 assert(ctx.bttCouncilPrepare(key));const input=JSON.stringify(q);
 for(let i=0;i<input.length;i+=32000)assert(ctx.bttCouncilAppend(key,input.slice(i,i+32000)));
 assert(ctx.bttCouncilStart(key));
 assert(!ctx.bttCouncilPrepare('concurrent'),'must serialize calls');
 let n;for(let i=0;i<500;i++){n=ctx.bttCouncilLength(key);if(n>=0)break;await new Promise(r=>setTimeout(r,2));}
 assert(n>0,method+' did not complete');
 let out='';for(let i=0;i<n;i+=32000)out+=ctx.bttCouncilChunk(key,i,32000);
 assert.equal(out.length,n);assert(ctx.bttCouncilClear(key));return JSON.parse(out);
}
async function call(slot,method,data={}){
 const r=await send(slot,method,data);
 if(!r.ok){const e=Error(r.reason);e.status=r.status;throw e;}
 for(const [p,v] of r.changes){if(v===null)records.delete(p);else records.set(p,v);}
 initialized=true;return r.result;
}
const sync=slot=>call(slot,'syncState');
const tile=(slot,x,y)=>call(slot,'getWorldTile',{x,y});
const sector=(slot,x,y)=>call(slot,'getSector',{cx:Math.floor(x/32),cy:Math.floor(y/32),after:null});
const command=(slot,type,tag,revision,mode=null,target=null)=>call(slot,'allianceAction',{operationId:crypto.randomUUID(),command:{type,tag,revision,mode,target}});
const request=async(slot,action)=>({operationId:crypto.randomUUID(),expectedRevision:(await sync(slot)).state.revision,action});
const game=async(slot,action)=>call(slot,'gameAction',await request(slot,action));
const land=async(slot,type,x,y)=>game(slot,{type,x,y,landRevision:(await tile(slot,x,y)).landRevision});
const err=reason=>e=>e.message===reason;
(async()=>{
 const wild=require('../lib/wildlifeMap');
 for(const slot of ['A','B','C'])await sync(slot);
 const before=snapshot(),a=await sector('A',500,520);
 assert.deepEqual(a.castles.map(c=>[c.x,c.y]).sort((a,b)=>a[0]-b[0]),[[500,520],[504,520],[508,520]]);
 assert.equal(a.creatures.length,0);
 assert(a.wildlifeDirectory.length>0);
 assert.deepEqual(a.wildlifeDirectory,wild.nearbyWildAnchors({x:500,y:520}));
 assert(a.wildlifeDirectory.some(w=>w.x===467&&w.y===499));
 assert(a.wildlifeDirectory.some(w=>w.x===531&&w.y===531));
 for(const target of a.wildlifeDirectory){
  assert.deepEqual(Object.keys(target).sort(),['distance','level','type','x','y']);
  assert.equal(target.distance,world.distance(a.home,target));
  assert(target.distance<=wild.WILD_RANGE);
  const q=await tile('A',target.x,target.y);
  assert.equal(q.kind,'WILDLIFE');
  const visible=await sector('A',target.x,target.y);
  assert.deepEqual(visible.wildlifeDirectory,a.wildlifeDirectory);
  assert(visible.creatures.some(w=>w.x===target.x&&w.y===target.y&&w.level===target.level));
 }
 assert.equal(snapshot(),before);
 console.log('PASS 83 actual council VM: three canonical castles, empty home sector discovery, real wilderness tile/sector inspection and zero writes');
 for(const slot of ['B','C']){
  const h=(await sector(slot,504,520)).home;
  assert.deepEqual((await sector(slot,531,531)).wildlifeDirectory,wild.nearbyWildAnchors(h));
 }
 assert.equal(snapshot(),before);
 boot();assert.deepEqual((await sector('A',500,520)).wildlifeDirectory,a.wildlifeDirectory);
 assert.equal(snapshot(),before);
 console.log('PASS 83 directory tied to each account home, stable across browsing and runtime restart, no writes');
 for(const x of [0,1,31,32,64,500,935,968,999])for(const y of [0,1,31,32,64,520,935,968,999]){
  const home={x,y},all=[];
  for(let cy=0;cy<32;cy++)for(let cx=0;cx<32;cx++){
   const v=wild.wildAnchor(cx,cy);
   if(v&&world.distance(home,v)<=wild.WILD_RANGE)all.push({...v,distance:world.distance(home,v)});
  }
  all.sort((a,b)=>a.distance-b.distance||a.y-b.y||a.x-b.x);
  assert.deepEqual(wild.nearbyWildAnchors(home),all);
  assert(all.length<=25);
 }
 assert.deepEqual(wild.nearbyWildAnchors({x:-1,y:0}),[]);
 console.log('PASS 83 bounded exact discovery vs full atlas at 81 boundary/interior positions');
 // Use an actual discovered target and the tile-issued lease revision, not a fabricated command.
 const target=a.wildlifeDirectory.find(v=>v.x===531&&v.y===531);
 const q=await tile('A',target.x,target.y);assert(q.creature.formations[0].eligible);
 const hunt={type:'START_WILD_AUTO',x:target.x,y:target.y,slot:1,spawnRevision:q.creature.revision};
 const r=await request('A',hunt),initial=snapshot();
 await call('A','previewGameAction',{expectedRevision:r.expectedRevision,action:hunt});
 assert.equal(snapshot(),initial);
 const launched=await call('A','gameAction',r),duty=launched.state.wildlife.active;
 assert(duty);assert.equal((await tile('B',target.x,target.y)).creature.phase,'ENGAGED');
 const field=(await sector('A',target.x,target.y)).fieldMissions[0];
 assert.equal(field.id,duty.id);
 assert.deepEqual(field.target,{x:target.x,y:target.y});
 assert.deepEqual((await sector('B',target.x,target.y)).fieldMissions,[]);
 clock=duty.readyAtMs;await sync('C');
 const cooling=(await tile('B',target.x,target.y)).creature;
 assert.equal(cooling.phase,'RESPAWNING');assert(cooling.nextAtMs>clock);
 assert.equal((await sector('A',target.x,target.y)).fieldMissions.length,0);
 const cooled=snapshot();clock=cooling.nextAtMs;
 assert.equal((await tile('B',target.x,target.y)).creature.phase,'AVAILABLE');
 assert.equal(snapshot(),cooled);
 console.log('PASS 83 discovered target through actual preview and commit: private moving corps, contested lease, deadline settlement, respawn and read-only availability');
})().catch(e=>{console.error(e);process.exitCode=1;});
