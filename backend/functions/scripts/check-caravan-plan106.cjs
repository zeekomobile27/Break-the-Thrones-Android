const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../lib/engine'),W=require('../lib/world'),P=require('../lib/caravanPlan'),I=require('../lib/integrity'),D=require('../lib/personalDeadlines'),S=require('../lib/strategy'),A=require('../lib/cityOperations');
const now=Date.parse('2026-12-22T00:00:00Z'),id='v'.repeat(80),keys=['wheat','iron','gold'];
const state=()=>{const s=E.initialState(now);s.home={realm:W.REALM,x:500,y:500};s.buildings.CASTLE=22;s.heritage={CARAVANSERAI:4};s.resources={wheat:100000,iron:100000,gold:100000};return I.assertPlayerIntegrity(s);};
const clone=structuredClone,act=(s,a,job=id,t=now)=>E.applyAction(s,a,job,t);
const nodes=W.visibleNodes(15,15);
assert.equal(nodes.length,3);
const orders=[{nodeId:nodes[0].id,mode:'MERCHANT'},{nodeId:nodes[1].id,mode:'ROYAL'},{nodeId:nodes[2].id,mode:'SMALL'}],action={type:'START_CARAVAN_PLAN',orders};
let s=state(),frozen=clone(s),q=E.previewAction(s,action,now),n=act(s,action);
assert.deepEqual(s,frozen);assert.equal(n.revision,s.revision+1);assert.equal(n.jobs.length,3);
assert.deepEqual(q.caravanPlan.cost,{wheat:320,iron:80,gold:0});
assert.deepEqual(q.caravanPlan.cargo,{wheat:1200,iron:3600,gold:100});
assert.deepEqual(q.caravanPlan.balanceAfter,n.resources);
assert.equal(n.treasuryLedger.length,1);assert.equal(n.treasuryLedger[0].kind,'START_CARAVAN_PLAN');
assert.deepEqual(n.treasuryLedger[0].delta,q.balanceDelta);
let expected=s;for(let i=0;i<orders.length;i++)expected=act(expected,{type:'EXPLORE_CARAVAN',...orders[i]},P.caravanChildId(id,i));
assert.deepEqual(W.activeExpeditions(n),W.activeExpeditions(expected));assert.deepEqual(n.jobs,expected.jobs);I.assertPlayerIntegrity(n);
assert.equal(D.personalDeadline('private-a',W.REALM,n).dueAtMs,Math.min(...n.jobs.map(j=>j.endsAtMs)));
assert.equal(S.derived(n,now).caravanFleet.active,3);
console.log('PASS 106 atomic caravan dispatch: three mixed modes/resources, exact supplies, one revision and treasury charge, canonical single-action parity and earliest deadline');

const reject=(s,a,reason)=>{const old=clone(s);assert.throws(()=>E.previewAction(s,a,now),reason);assert.throws(()=>act(s,a),reason);assert.deepEqual(s,old);};
for(const malformed of [[],[orders[0],orders[0]],Array(4).fill(orders[0]),[{...orders[0],amount:999}], [{...orders[0],mode:'FAKE'}],[null]])reject(s,{type:'START_CARAVAN_PLAN',orders:malformed},/INVALID_CARAVAN_PLAN/);
reject(s,{...action,cost:0},/INVALID_ACTION_FIELDS|INVALID_FIELDS|INVALID_ACTION/);
let low=state();low.resources={wheat:300,iron:80,gold:100};reject(low,action,/INSUFFICIENT_RESOURCES/);
let locked=state();locked.buildings.CASTLE=12;locked.heritage.CARAVANSERAI=2;reject(locked,action,/EXPEDITION_ACTIVE/);reject(locked,{type:'START_CARAVAN_PLAN',orders:[orders[1]]},/CARAVAN_REQUIREMENTS/);
const hidden=W.nodes(16,15).find(e=>!W.visibleResource(e.id));assert(hidden);
reject(s,{type:'START_CARAVAN_PLAN',orders:[orders[0],{nodeId:hidden.id,mode:'SMALL'}]},/WORLD_RESOURCE_RETIRED/);
const active=act(s,{type:'EXPLORE_CARAVAN',...orders[0]},'legacy-existing');
reject(active,{type:'START_CARAVAN_PLAN',orders:[orders[0]]},/EXPEDITION_SITE_BUSY/);
const fill=act(active,{type:'START_CARAVAN_PLAN',orders:orders.slice(1)});
assert.deepEqual(fill.expedition,active.expedition);I.assertPlayerIntegrity(fill);
console.log('PASS 106 strict plan schema, shared-budget rejection, tier/slot/site gating, hidden nodes denied, whole-plan rollback and existing legacy journey intact');

const trips=W.activeExpeditions(n),second=trips[1];assert.equal(second.id.length,83);
let cancelled=act(n,{type:'CANCEL_EXPEDITION',jobId:second.id},'selective-cancel',now+1);
assert.equal(W.activeExpeditions(cancelled).length,2);assert.deepEqual(W.activeExpeditions(cancelled),[trips[0],trips[2]]);
assert.equal(cancelled.resources.wheat,n.resources.wheat+240);assert.equal(cancelled.resources.iron,n.resources.iron+60);
I.assertPlayerIntegrity(cancelled);
let end=E.settle(JSON.parse(JSON.stringify(cancelled)),Math.max(...cancelled.jobs.map(j=>j.endsAtMs)));
I.assertPlayerIntegrity(end);assert.equal(end.expeditionHistory.length,3);assert.equal(end.activities.counts.explore,2);
assert.equal(end.resources.wheat,s.resources.wheat-80+1200);assert.equal(end.resources.iron,s.resources.iron-20);assert.equal(end.resources.gold,s.resources.gold+100);
assert.deepEqual(E.settle(end,end.production.atMs),end);
assert.equal(D.personalDeadline('private-a',W.REALM,end),null);
let saturated=state();saturated.resources.gold=1e12-5;
let cap=act(saturated,{type:'START_CARAVAN_PLAN',orders:[orders[2]]},'cap-plan');
cap=E.settle(cap,cap.jobs[0].endsAtMs);assert.equal(cap.lastExpedition.amount,5);I.assertPlayerIntegrity(cap);
console.log('PASS 106 independent child cancellation with 80-character parent, serialization, exact-once cargo and credited-only cap behavior');

for(const x of [0,31,32,249,500,999])for(const y of [0,31,250,500,999]){
 let st=state();st.home={realm:W.REALM,x,y};const v=P.caravanPlanView(st);assert(v.sites.length<=12);assert.equal(v.revision,st.revision);
 assert.equal(new Set(v.sites.map(e=>e.id)).size,v.sites.length);
 for(const k of keys)assert(v.sites.filter(e=>e.resource===k).length<=4);
 for(const node of v.sites){assert(W.visibleResource(node.id));assert.deepEqual(node,W.playerResourceSite(st,W.nodeById(node.id)));}
}
assert(!P.caravanPlanView(n).sites.some(e=>orders.some(o=>o.nodeId===e.id)));
console.log('PASS 106 bounded nearest-site proposals across 30 world edge/interior positions, no hidden or already-reserved sites');

const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const run=x=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(x))));
let local=run({method:'preview',state:s,action,now});assert(local.ok,JSON.stringify(local));assert.deepEqual(local.result.caravanPlan,q.caravanPlan);
local=run({method:'execute',state:s,action,now,revision:s.revision,id});assert(local.ok,JSON.stringify(local));assert.deepEqual(local.result.state,n);
local=run({method:'sync',state:local.result.state,now:q.caravanPlan.latestReturnAtMs});assert(local.ok);I.assertPlayerIntegrity(local.result.state);assert.equal(local.result.state.activities.counts.explore,3);
console.log('PASS 106 actual offline engine bundle: identical mixed plan, aggregate quote, stored jobs and complete return');
