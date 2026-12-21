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
 clock=Date.parse('2026-12-19T15:00:00Z');const end=clock+4*3600000;
 for(const u of ['A','B','C','E'])await sync(u);
 await journaled(call,'A','allianceAction',{operationId:crypto.randomUUID(),command:{type:'CREATE',tag:'ROY',revision:0,mode:'OPEN',target:null}},records);await command('B','JOIN','ROY',1);
 const weekId=(await call('A','getPalace')).palace.weekId;
 for(const u of ['A','B']){
  await journaled(call,u,'palaceAction',{type:'JOIN',weekId},records);await game(u,{type:'RESEARCH',branch:'ECONOMY'});
 }
 clock=end;await sync('E');boot();
 const court=slot=>call(slot,'getRoyalCourt');
 let v=await court('A');assert.equal(v.term.tag,'ROY');assert(v.canCrown);
 const b=(await call('B','getAlliance',{tag:null})).selfId;
 const cmd=(type,revision,target=null,value=null)=>({operationId:crypto.randomUUID(),command:{type,weekId,revision,target,value}});
 await journaled(call,'A','royalCourtAction',cmd('CROWN',0,b),records);v=await court('B');assert(v.isKing);assert(v.patronageOptions.some(x=>x.policy==='SCHOLARSHIP'));
 await call('B','royalCourtAction',cmd('SPONSOR',1,null,'SCHOLARSHIP'));boot();
 const event=(await court('C')).patronage.window,eventId=require('../lib/occasions').windowId(event);
 assert((await call('C','getRoyalEvents')).windows.some(x=>x.id===eventId));
 clock=event.startAtMs;
 await game('A',{type:'ENROLL_OCCASION',eventId});await game('A',{type:'COLLECT'});await game('A',{type:'RESEARCH',branch:'ECONOMY'});
 let f=(await call('C','getRoyalEvents')).forecasts[0];assert.deepEqual(f.tiers,[1,0,0]);assert.equal(f.actual[0],0);
 clock=event.endAtMs;await sync('C');boot();
 const finals=(await call('C','getRoyalEvents')).finalHistory;assert.equal(finals.at(-1).id,eventId);assert.deepEqual(finals.at(-1).tiers,[1,0,0]);
 assert.equal(records.get('demoPlayers/practice-council-A').activities.occasions.active.achieved,1);
 assert.equal((await sync('A')).state.activities.occasions.active.achieved,1);
 await game('A',{type:'CLAIM_OCCASION',template:event.template,tier:1,claimNumber:1});
 clock=end+604800000;await sync('E');boot();v=await court('C');assert.equal(v.term,null);assert.equal(v.pastTerms.at(-1).tag,'ROY');
 assert.equal(v.pastTerms.at(-1).patronage.window.template,event.template);
 console.log('PASS 69 bundled council: automatic palace, sponsorship, cutoff forecast and absent profile, reward claim, persisted reign archive after WebView restart');
})().catch(e=>{console.error(e);process.exitCode=1;});
