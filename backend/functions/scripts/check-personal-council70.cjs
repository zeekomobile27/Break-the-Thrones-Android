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
 for(const slot of ['A','B','C'])await sync(slot);
 const a=await game('A',{type:'RESEARCH',branch:'ECONOMY'}),due=a.state.jobs[0].endsAtMs;
 let box=await call('A','getRoyalDispatches');assert.equal(box.retained,0);
 clock=due;await sync('B'); // A never logs in; B's refresh invokes the same private worker.
 const row=records.get('demoPlayers/practice-council-A');assert.equal(row.jobs.length,0);assert.equal(row.research.ECONOMY,1);
 boot();box=await call('A','getRoyalDispatches');assert.equal(box.unread,1);assert.equal(box.messages[0].category,'WORK');
 const id=box.messages[0].id;await call('A','royalDispatchAction',{id,status:'ARCHIVED',revision:box.revision});
 boot();assert.equal((await call('B','getRoyalDispatches')).retained,0);
 await assert.rejects(call('B','royalDispatchAction',{id,status:'READ',revision:0}),err('MAIL_NOT_AVAILABLE'));
 box=await call('A','getRoyalDispatches');assert.equal(box.archived,1);assert.equal(box.unread,0);
 await call('A','royalDispatchAction',{id,status:'UNREAD',revision:box.revision});boot();
 assert.equal((await call('A','getRoyalDispatches')).unread,1);
 assert.equal(records.get('demoPlayers/practice-council-A').research.ECONOMY,1);
 console.log('PASS 70 bundled council: absent player completion, private mailbox across switch/restart, archive and restore without repeat reward');
 box=await call('A','getRoyalDispatches');const digest=await call('A','getRoyalDispatches',{summary:true});
 assert.equal(digest.unread,1);assert.equal(digest.realm,'demo-realm-1');assert.equal(digest.playerRevision,box.playerRevision);assert(!('messages' in digest));
 const requestId=crypto.randomUUID(),cmd={requestId,ids:[id],status:'READ',revision:box.revision};
 await call('A','royalDispatchAction',cmd);boot();
 assert.equal((await call('A','getRoyalDispatches',{summary:true})).unread,0);
 assert.equal((await call('A','getPendingOperation',{method:'royalDispatchAction',request:cmd})).status,'ACCEPTED');
 await assert.rejects(call('A','royalDispatchAction',cmd),err('JOURNAL_ALREADY_ACCEPTED'));
 assert.equal((await call('A','getRoyalDispatches',{summary:true})).revision,box.revision+1);
 assert.equal((await call('B','getRoyalDispatches',{summary:true})).retained,0);
 assert.equal(records.get('demoPlayers/practice-council-A').research.ECONOMY,1);
 console.log('PASS 110 actual council VM: scoped digest, bulk mark receipt and persisted replay after restart, independent mailbox');

})().catch(e=>{console.error(e);process.exitCode=1;});
