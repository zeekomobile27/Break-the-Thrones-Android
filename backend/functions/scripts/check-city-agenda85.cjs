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
const player=slot=>'demoPlayers/practice-council-'+slot;
const raw=slot=>records.get(player(slot));

const {cityOperations}=require('../lib/cityOperations');
const view=s=>s.derived.cityOperations;
const verify=s=>{
 const a=view(s),c=s.derived.military.command;
 assert.equal(a.observedAtMs,s.serverTimeMs);assert.equal(a.playerRevision,s.state.revision);
 assert.equal(a.realm,s.state.home.realm);assert.deepEqual(a.home,{x:s.state.home.x,y:s.state.home.y});
 assert.equal(a.rows.length,new Set(a.rows.map(r=>r.key)).size);
 assert.deepEqual(a.rows.flatMap(r=>r.jobId?[r.jobId]:[]).sort(),s.state.jobs.map(j=>j.id).sort());
 assert.equal(a.counts.jobs,s.state.jobs.length);assert.equal(a.counts.army,c.duties.length);
 assert.equal(a.counts.away,c.away);assert.equal(a.counts.stationed,c.stationed);
 assert.equal(a.counts.incoming,c.duties.filter(d=>d.role==='DEFENDER').length);
 assert.equal(a.counts.caravans,a.rows.filter(r=>r.group==='CARAVAN').length);
 const deadlines=a.rows.map(r=>r.nextAtMs).filter(x=>x!==null);assert.equal(a.nextAtMs,deadlines.length?Math.min(...deadlines):null);
 assert.deepEqual(deadlines,[...deadlines].sort((a,b)=>a-b));
 return a;
};
(async()=>{
 const first=await sync('A');verify(first);verify(await sync('B'));verify(await sync('C'));
 const before=snapshot();const repeated=await sync('A');assert.deepEqual(view(first),view(repeated));assert.equal(snapshot(),before);
 console.log('PASS 85 city agenda: stable private snapshot, exact home and revision, no extra writes');
 const research=await game('A',{type:'RESEARCH',branch:'ECONOMY'});const job=research.state.jobs.find(j=>j.kind==='RESEARCH');
 let a=verify(research);assert(a.rows.some(r=>r.jobId===job.id&&r.group==='WORK'&&r.nextAtMs===job.endsAtMs));
 const journey=await game('A',{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});
 a=verify(journey);const journeyRow=a.rows.find(r=>r.kind==='JOURNEY');
 assert(journeyRow&&journeyRow.id===journeyRow.jobId);assert.equal(a.rows.filter(r=>r.jobId===journeyRow.id).length,1);
 assert.equal(journeyRow.finishAtMs,journey.state.adventures.active[0].endsAtMs);
 console.log('PASS 85 construction/research queues and army-linked journey use one row per job, exact server deadlines');
 const home=journey.state.home;
 const map=await sector('A',home.x,home.y);const node=map.nodes[0];assert(node);
 const caravan=await game('A',{type:'EXPLORE_CARAVAN',nodeId:node.id,mode:'SMALL'});
 const exp=caravan.state.expedition;const row=verify(caravan).rows.find(r=>r.group==='CARAVAN');assert(row&&exp);
 assert.equal(row.phase,'OUTBOUND');assert.equal(row.nextAtMs,exp.arrivesAtMs);assert.equal(row.finishAtMs,exp.endsAtMs);
 assert.deepEqual(row.target,{x:exp.x,y:exp.y});
 const checkCaravan=async(t,phase,next)=>{clock=t;await sync('C');const agenda=verify(await sync('A')),r=agenda.rows.find(r=>r.key===row.key);assert(r);assert.equal(r.phase,phase);assert.equal(r.nextAtMs,next);};
 await checkCaravan(exp.arrivesAtMs,'GATHERING',exp.gatherEndsAtMs);
 await checkCaravan(exp.gatherEndsAtMs,'RETURNING',exp.endsAtMs);
 clock=exp.endsAtMs;await sync('C');assert(!verify(await sync('A')).rows.some(r=>r.key===row.key));
 console.log('PASS 85 actual caravan advances outbound, gathering and returning; remote clock settlement removes exactly one linked row');
 if(clock<journeyRow.finishAtMs)clock=journeyRow.finishAtMs;await sync('B');
 assert(!verify(await sync('A')).rows.some(r=>r.key===journeyRow.key));
 const q=await tile('B',508,520);assert(q.attackOptions[0].eligible);
 const attack=await game('B',{type:'START_CITY_MARCH',x:508,y:520,slot:1,targetToken:q.cityTarget.token});
 const m=attack.state.cityMarch;
 const out=verify(attack).rows.find(r=>r.id===m.id);
 assert.equal(out.phase,'OUTBOUND');assert.equal(out.nextAtMs,m.arriveAtMs);
 const def=verify(await sync('C')).rows.find(r=>r.id===m.id);assert(def.defender);assert(!verify(await sync('A')).rows.some(r=>r.id===m.id));
 clock=m.arriveAtMs;await sync('A');const returned=verify(await sync('B')).rows.find(r=>r.key===out.key);
 assert(returned);assert.equal(returned.phase,'RETURNING');assert.equal(returned.nextAtMs,returned.finishAtMs);
 clock=returned.finishAtMs;await sync('A');assert(!verify(await sync('B')).rows.some(r=>r.key===out.key));
 console.log('PASS 85 military duties isolated by account, defender reservation, return deadline and server settlement without stale duplicates');
 const g=await game('D',{type:'STATION_CITY_GARRISON',slot:1});
 const stationed=verify(g).rows.find(r=>r.kind==='GARRISON');assert(stationed&&stationed.nextAtMs===null);
 assert.equal(stationed.phase,'STATIONED');assert.equal(stationed.finishAtMs,null);
 const data=raw('D'),command=g.derived.military.command,saved=JSON.stringify(data);
 assert.deepEqual(cityOperations(data,clock,command),view(g));assert.equal(JSON.stringify(data),saved);
 assert.throws(()=>cityOperations(data,clock,{...command,observedAtMs:clock-1}),/CITY_OPERATION_VIEW_INTEGRITY/);
 assert.throws(()=>cityOperations({...data,jobs:[...data.jobs,{id:'invalid-link',kind:'ROYAL_JOURNEY',target:'MOON_GARDEN',endsAtMs:clock+1000}]},clock,command),/CITY_OPERATION_VIEW_INTEGRITY/);
 console.log('PASS 85 indefinite garrison has no false completion; read-only computation rejects inconsistent observation and orphaned task');
 // Real server actions for both expirations; never locally award benefits when the display reaches zero.
 await game('E',{type:'CLAIM_SUPPLY'});
 await game('E',{type:'VIP_ACTIVATE',item:'VIP_1H'});
 const protectedState=await game('E',{type:'SHIELD',item:'SHIELD_8H'});
 const protections=verify(protectedState).rows.filter(r=>r.group==='PROTECTION');
 assert.equal(protections.length,2);
 const vip=protections.find(r=>r.kind==='VIP'),shield=protections.find(r=>r.kind==='SHIELD');
 assert.equal(vip.nextAtMs,protectedState.state.vip.activeUntilMs);assert.equal(shield.nextAtMs,protectedState.state.shieldUntilMs);
 clock=vip.nextAtMs;const mid=verify(await sync('E'));assert(!mid.rows.some(r=>r.key===vip.key));assert(mid.rows.some(r=>r.key===shield.key));
 clock=shield.nextAtMs;assert(!verify(await sync('E')).rows.some(r=>r.group==='PROTECTION'));
 console.log('PASS 85 VIP and shield independent server deadlines, deterministic expiry and no phantom protection');
})().catch(e=>{console.error(e);process.exitCode=1;});
