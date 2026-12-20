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
const mailbox=slot=>call(slot,'getRoyalDispatches');
const reportFor=(snapshot,kind)=>snapshot.derived.military.command.reports.find(r=>r.kind===kind);
const oldMailId=(slot,category,id,kind,target,atMs)=>crypto.createHash('sha256').update(JSON.stringify(['dispatch-v1','practice-council-'+slot,category,id,kind,target,atMs])).digest('hex');
(async()=>{
 for(const slot of ['A','B','C'])await sync(slot);
 await game('A',{type:'SET_WAR_DOCTRINE',slot:1,doctrine:'ADAPTIVE'});
 const q=await tile('A',504,520);
 assert(q.attackOptions[0].eligible);
 const attack=await game('A',{type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:q.cityTarget.token});
 const id=attack.state.cityMarch.id;
 clock=attack.state.cityMarch.arriveAtMs;await sync('C');
 const sa=await sync('A'),sb=await sync('B'),before=snapshot();
 const ra=reportFor(sa,'CITY'),rb=reportFor(sb,'CITY');
 assert(ra&&rb);assert.equal(ra.id,id);assert.equal(rb.id,id);assert.notEqual(ra.ref,rb.ref);
 for(const [slot,r,role] of [['A',ra,'ATTACKER'],['B',rb,'DEFENDER']]){
  const original=raw(slot).cityReports.find(t=>t.id===id),mail=await mailbox(slot);
  const entry=mail.messages.find(m=>m.military?.ref===r.ref);
  assert(entry);assert.deepEqual(entry.military,r);assert.equal(entry.id,oldMailId(slot,'BATTLE',id,r.status,role,r.atMs));
  assert.equal(r.realm,original.realm);assert.deepEqual(r.target,original.to);assert.deepEqual(r.from,original.from);
  assert.deepEqual(r.breakdown,original.breakdown??null);assert.deepEqual(r.fortWear,original.fortWear??null);
  assert.deepEqual(r.resourceDelta,entry.resourceChange);
  assert.equal(r.unitCount,original.units);assert.equal(r.wounded,original.wounded);
  assert(r.match);assert.equal(r.match.attackEffective,original.match.attackEffective);
  assert.equal(r.match.defenseEffective,original.match.defenseEffective);
  assert(!Object.hasOwn(r.match,'attackers')&&!Object.hasOwn(r.match,'defenders'));
  assert(!JSON.stringify(r).includes('practice-council-'));
 }
 assert.equal(snapshot(),before);assert(!(await mailbox('C')).messages.some(m=>m.military?.id===id));
 console.log('PASS 84 actual council battle: both dossier projections agree verbatim with private mail and stored report; stable legacy ID; aggregate matchup only; no writes or third-account exposure');
 const ma=await mailbox('A'),entry=ma.messages.find(m=>m.military?.ref===ra.ref),mark={id:entry.id,status:'ARCHIVED',revision:ma.revision};
 const stateBefore=structuredClone(raw('A'));await call('A','royalDispatchAction',mark);
 assert((await call('A','royalDispatchAction',mark)).replayed);
 await assert.rejects(call('B','royalDispatchAction',{id:entry.id,status:'READ',revision:0}),err('MAIL_NOT_AVAILABLE'));
 await assert.rejects(call('A','royalDispatchAction',{...mark,resourceDelta:{gold:1}}),err('INVALID_FIELDS'));
 boot();
 const archived=(await mailbox('A')).messages.find(m=>m.id===entry.id);
 assert.equal(archived.status,'ARCHIVED');assert.deepEqual(archived.military,ra);assert.deepEqual(raw('A'),stateBefore);
 console.log('PASS 84 report marks survive reload and replay without altering the combat report, army or treasury; cross-account marks and forged payout rejected');
 // Release the returning army through actual server-clock settlement, then a completed journey.
 const move=raw('A').cityMarch;if(move?.returnAtMs){clock=move.returnAtMs;await sync('C');}
 const j=await game('C',{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});
 clock=j.state.adventures.active[0].endsAtMs;await sync('B');
 let jr=reportFor(await sync('C'),'JOURNEY'),jm=(await mailbox('C')).messages.filter(m=>m.military?.ref===jr.ref);
 assert.equal(jr.status,'UNCLAIMED');assert.equal(jm.length,1);assert.equal(jm[0].category,'WORK');assert.equal(jr.resourceDelta,null);
 const key=jm[0].id,ref=jr.ref;
 await call('C','royalDispatchAction',{id:key,status:'READ',revision:(await mailbox('C')).revision});
 await game('C',{type:'CLAIM_ROYAL_LETTER',site:'MOON_GARDEN'});
 jr=reportFor(await sync('C'),'JOURNEY');jm=(await mailbox('C')).messages.filter(m=>m.military?.ref===ref);
 assert.equal(jr.status,'CLAIMED');assert.equal(jm.length,1);assert.equal(jm[0].id,key);assert.equal(jm[0].status,'READ');assert.deepEqual(jm[0].military,jr);
 console.log('PASS 84 journey work mail enriched in place, stable dossier reference and read mark when legitimate claim changes outcome, no duplicate mail or fabricated receipt');
 const wild=(await sector('C',508,520)).wildlifeDirectory.find(w=>w.x===531&&w.y===531);
 const target=await tile('C',wild.x,wild.y);
 const hunt=await game('C',{type:'START_WILD_AUTO',x:wild.x,y:wild.y,slot:1,spawnRevision:target.creature.revision});
 clock=hunt.state.wildlife.active.readyAtMs;await sync('B');
 const wr=reportFor(await sync('C'),'WILDLIFE'),wm=(await mailbox('C')).messages.find(m=>m.military?.ref===wr.ref);
 assert(wm);assert.deepEqual(wr,wm.military);assert.deepEqual(wr.resourceDelta,raw('C').wildlife.history.at(-1).reward);
 console.log('PASS 84 discovered wildlife through actual completion: matching field archive and system mail, only credited resources shown');
 const trial=await game('C',{type:'START_BANNER_TRIAL',stage:'BANNER_01',slot:1});
 const canceled=await game('C',{type:'CANCEL_BANNER_TRIAL',jobId:trial.state.trials.active.id});
 const cr=reportFor(canceled,'TRIAL'),cm=(await mailbox('C')).messages.filter(m=>m.military?.ref===cr.ref);
 assert.equal(cr.status,'CANCELLED');assert.equal(cm.length,1);assert.equal(cm[0].category,'FIELD');assert.deepEqual(cm[0].military,cr);
 assert(!canceled.state.completionLog.some(j=>j.id===cr.id));
 console.log('PASS 84 actual canceled banner trial: one informational field dispatch despite no completion receipt; no claim or duplicated work record');
 // Pure read model edge cases from retained histories; no mutation or fake public route.
 const {militaryReportRows}=require('../lib/militaryReports'),{dispatches}=require('../lib/royalDispatches');
 const original=structuredClone(raw('A')),fixture=structuredClone(original);
 fixture.cityReports[0].realm='demo-realm-2'; // historical coordinate in another realm
 fixture.frontier={regions:{},retryAtMs:0,history:[{id:'cancel-field',region:5,tier:1,nodeId:'n',score:100,atMs:clock,status:'CANCELLED',wounded:0}]};
 fixture.trials={earned:{},retryAtMs:0,history:[{id:'trial-success',stage:'STAGE_1',score:200,atMs:clock,status:'SUCCESS',wounded:3}]};
 fixture.completionLog.push({id:'trial-success',kind:'BANNER_TRIAL',target:'STAGE_1',atMs:clock});
 const stored=structuredClone(fixture),rows=militaryReportRows(fixture),mail=dispatches('fixture',fixture,clock);
 assert.deepEqual(fixture,stored);
 assert.equal(rows.find(r=>r.kind==='CITY').realm,'demo-realm-2');
 const f=mail.filter(m=>m.military?.id==='cancel-field');assert.equal(f.length,1);assert.equal(f[0].category,'FIELD');assert.equal(f[0].military.realm,null);
 const t=mail.filter(m=>m.military?.id==='trial-success');assert.equal(t.length,1);assert.equal(t[0].category,'WORK');assert.equal(t[0].military.wounded,3);
 assert(mail.every(m=>!m.military||m.military.atMs===m.atMs));
 console.log('PASS 84 historical realm preserved, canceled mission gets one non-claimable letter, completed trial enriches only existing work entry, immutable projections');
})().catch(e=>{console.error(e);process.exitCode=1;});
