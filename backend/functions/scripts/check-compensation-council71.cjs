const {journaled}=require('./journal-test-helpers102.cjs');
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
 await sync('A');await sync('B');
 const oldV70=new Map([...records].filter(([key])=>!key.startsWith('demoRealms/demo-operations/')));
 let a=await call('A','getCompensations'),b=await call('B','getCompensations');
 assert.equal(a.unclaimed,2);assert.equal(b.unclaimed,1);
 const general=a.available.find(x=>x.scope==='ALL'),personal=a.available.find(x=>x.scope==='PLAYER');
 assert(general&&personal);assert(!b.available.some(x=>x.id===personal.id));
 let snap=records.get('demoPlayers/practice-council-A'),oldGold=snap.resources.gold;
 const req={campaignId:personal.id,expectedRevision:snap.revision};
 const receipt=await journaled(call,'A','claimCompensation',req,records);assert(!receipt.replayed);boot();
 assert.equal((await call('A','claimCompensation',req)).replayed,true);
 assert.equal(records.get('demoPlayers/practice-council-A').resources.gold,oldGold+personal.reward.resources.gold);
 assert.equal((await call('A','getCompensations')).history.length,1);
 await assert.rejects(call('B','claimCompensation',{campaignId:personal.id,expectedRevision:records.get('demoPlayers/practice-council-B').revision}),err('COMPENSATION_NOT_AVAILABLE'));
 const mail=await call('A','getRoyalDispatches'),m=mail.messages.find(x=>x.category==='COMPENSATION');assert(m);
 await journaled(call,'A','royalDispatchAction',{id:m.id,status:'ARCHIVED',revision:mail.revision},records);boot();
 assert.equal((await call('A','getRoyalDispatches')).archived,1);
 assert.equal((await call('B','getRoyalDispatches')).retained,0);
 const forged=await send('A','createCompensationDraft',{id:'invalid-campaign-71'});
 assert(!forged.ok);assert.equal(forged.reason,'LOCAL_INVALID_CALL');
 clock+=8*86400000;await sync('B');boot();
 assert.equal((await call('B','getCompensations')).unclaimed,0);assert.equal((await call('A','claimCompensation',req)).replayed,true);
 assert.equal((await call('A','getCompensations')).history.length,1);
 // Upgrade an existing v70 snapshot with no administration docs; installations use a single marker.
 records=new Map(oldV70);
 await sync('A');const installed=records.get('demoRealms/demo-operations/administration/practiceCompensationFixture');assert(installed);
 const saved=JSON.stringify(installed);boot();await sync('B');assert.equal(JSON.stringify(records.get('demoRealms/demo-operations/administration/practiceCompensationFixture')),saved);
 console.log('PASS 71 bundled council: original fixed samples, account-isolated claims, restart replay, private archived receipt, expiry, old-world fixture migration');
})().catch(e=>{console.error(e);process.exitCode=1;});
