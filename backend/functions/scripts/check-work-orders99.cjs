const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const E=require('../lib/engine'),W=require('../lib/workOrders'),I=require('../lib/integrity'),S=require('../lib/strategy'),D=require('../lib/personalDeadlines'),{ITEMS}=require('../lib/catalog');
const now=Date.parse('2026-12-21T00:00:00Z'),clone=structuredClone;
let s=E.initialState(now);
for(const k of Object.keys(s.buildings))s.buildings[k]=20;s.research.CONSTRUCTION=20;s.inventory.DEVELOPMENT_MEDAL=100;
s.resources={wheat:1e8,iron:1e8,gold:1e8};s.troops={'INFANTRY:1':{available:250,wounded:40},'INFANTRY:3':{available:150,wounded:0},'CAVALRY:1':{available:120,wounded:30}};
const start={type:'START_MODERNIZATION',groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:1':250,'INFANTRY:3':150}}},training:{ARCHER:{tier:7,amount:500},CAVALRY:{tier:7,amount:300}},treatment:{'INFANTRY:1':40,'CAVALRY:1':30}};
s=E.applyAction(s,start,'readiness99',now);
s=E.applyAction(s,{type:'UPGRADE_BUILDING',building:'CASTLE'},'castle99',now);
s=E.applyAction(s,{type:'RESEARCH',branch:'TRAINING'},'research99',now);
for(const k of Object.keys(ITEMS))if(k.startsWith('SPEED_'))s.inventory[k]=10;
I.assertPlayerIntegrity(s);assert.equal(s.jobs.length,6);
const before=clone(s),view=W.workOrdersView(s,now);assert.deepEqual(s,before);assert.equal(view.rows.length,6);assert(view.shared&&view.shared.orders.length>=3);
const byid=id=>s.jobs.find(j=>j.id===id);
for(const row of view.shared.rows){assert.equal(row.wastedMs,0);assert.equal(row.endsAtMs-row.newEndsAtMs,row.effectiveMs);assert(row.newEndsAtMs>=now);}
for(const [k,n] of Object.entries(view.shared.used))assert(n<=s.inventory[k]);
for(const f of view.horizons){const due=s.jobs.filter(j=>j.endsAtMs<=f.atMs);assert.equal(f.orders,due.length);assert.equal(f.trained,due.filter(j=>j.kind==='TRAIN').reduce((a,j)=>a+j.amount,0));}
const action={type:'SPEEDUP_WORK_PLAN',orders:view.shared.orders},p=E.previewAction(s,action,now);
assert.deepEqual(s,before);assert.deepEqual(p.workPlan.rows,view.shared.rows);assert.deepEqual(p.balanceDelta,{wheat:0,iron:0,gold:0});
const out=E.applyAction(s,action,'boost99',now);I.assertPlayerIntegrity(out);
for(const [k,n] of Object.entries(view.shared.used))assert.equal(out.inventory[k],s.inventory[k]-n);
for(const r of view.shared.rows){const j=out.jobs.find(j=>j.id===r.jobId);if(r.finishes){assert(!j);assert.equal(out.workHistory.find(x=>x.id===r.jobId).status,'COMPLETE');}else{assert.equal(j.endsAtMs,r.newEndsAtMs);assert.equal(j.startsAtMs,byid(r.jobId).startsAtMs);}}
assert.equal(D.personalDeadline('work-user','demo-realm-1',out).dueAtMs,Math.min(...out.jobs.map(j=>j.endsAtMs)));
const order=view.shared.orders[0];
for(const a of [
 {...action,orders:[order,order]},
 {...action,orders:[{...order,items:{SPEED_5M:0}}]},
 {...action,orders:[{...order,items:{SPEED_5M:1.5}}]},
 {...action,orders:[{...order,items:{SPEED_5M:1001}}]},
 {...action,orders:[{...order,items:{SHIELD_8H:1}}]},
 {...action,orders:[{...order,jobId:'other-player'}]},
 {...action,orders:[{...order,endsAtMs:order.endsAtMs+1}]},
 {...action,orders:[{...order,items:{SPEED_8H:10}}]},
 {...action,orders:[{...order,items:{SPEED_5M:11}}]}
]){assert.throws(()=>E.applyAction(s,a,'bad99',now));assert.deepEqual(s,before);}
const inf=s.jobs.find(j=>j.kind==='PROMOTE'),arch=s.jobs.find(j=>j.target==='ARCHER:7');
assert.throws(()=>E.applyAction(s,{type:'SPEEDUP_WORK_PLAN',orders:[{jobId:inf.id,endsAtMs:inf.endsAtMs,items:{SPEED_HEAL_15M:1}}]},'wrong99',now),/SPEEDUP_KIND_MISMATCH/);
const poor=clone(s);poor.inventory.SPEED_5M=1;
assert.throws(()=>E.applyAction(poor,{type:'SPEEDUP_WORK_PLAN',orders:[inf,arch].map(j=>({jobId:j.id,endsAtMs:j.endsAtMs,items:{SPEED_5M:1}}))},'shared-poor99',now),/ITEM_NOT_OWNED/);
console.log('PASS 99 atomic multi-queue speed plan: exact owned item debit, independent deadlines, immutable quote, personal wakeup, shared stock, malformed/stale/foreign jobs and scope rejection');
// Test selected cancellations across training, promotion and hospital, exact units and half resources.
const heal=s.jobs.find(j=>j.kind==='HEAL_GROUP'),selected=[inf,heal,arch];
const cancel={type:'CANCEL_WORK_PLAN',orders:selected.map(j=>({jobId:j.id,endsAtMs:j.endsAtMs}))},q=E.previewAction(s,cancel,now),cancelled=E.applyAction(s,cancel,'cancel99',now);
assert.deepEqual(s,before);I.assertPlayerIntegrity(cancelled);
assert.equal(q.cancelledWork.length,3);assert.equal(cancelled.jobs.length,3);assert.equal(cancelled.troops['INFANTRY:1'].available,250);assert.equal(cancelled.troops['INFANTRY:3'].available,150);
assert.equal(cancelled.troops['INFANTRY:1'].wounded,40);assert.equal(cancelled.troops['CAVALRY:1'].wounded,30);assert.equal(cancelled.troops['ARCHER:7']?.available??0,0);
for(const k of ['wheat','iron','gold'])assert.equal(cancelled.resources[k]-s.resources[k],selected.reduce((n,j)=>n+Math.floor(j.cost[k]/2),0));
assert.equal(cancelled.workHistory.length,3);assert.deepEqual(cancelled.workHistory.find(r=>r.id===inf.id).units,inf.promotionSources);
assert.throws(()=>E.applyAction(s,{...cancel,orders:[cancel.orders[0],{jobId:'absent',endsAtMs:now+10}]},'invalid-cancel99',now),/WORK_ORDER_CHANGED/);
assert.throws(()=>E.applyAction(s,cancel,'expired99',Math.max(...selected.map(j=>j.endsAtMs))),/WORK_ORDER_CHANGED/);
const cap=clone(s);cap.resources.wheat=1e12;const capBefore=clone(cap);assert.throws(()=>E.applyAction(cap,cancel,'refund-limit99',now),/BALANCE_LIMIT/);assert.deepEqual(cap,capBefore);
const final=E.settle(out,Math.max(...out.jobs.map(j=>j.endsAtMs),now));I.assertPlayerIntegrity(final);assert.equal(final.workHistory.length,6);assert.equal(final.activities.counts.train,800);assert.equal(final.activities.counts.promote,400);
assert(final.workHistory.every(x=>x.status==='COMPLETE'));assert.deepEqual(E.settle(final,final.production.atMs),final);
const forged=clone(final);forged.workHistory[0].refund.gold=123;assert.throws(()=>I.assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
const forged2=clone(final);forged2.workHistory.find(x=>x.kind==='PROMOTE').units['INFANTRY:1']++;assert.throws(()=>I.assertPlayerIntegrity(forged2),/STATE_INTEGRITY_FAILED/);
const old=clone(final);delete old.workHistory;assert.equal(W.workOrdersView(old,now).history.length,0);I.assertPlayerIntegrity(old);
console.log('PASS 99 selected cancellation: source tiers and wounded restored, training reservation released, refunds exact, no partial cancellation, no duplicate completion, receipt tamper and old-state compatibility');
// Randomized stock and remainder exercises the deterministic allocator and cap.
for(let i=0;i<160;i++){
 const x=clone(s),at=now+i*791;for(const k of Object.keys(ITEMS))if(k.startsWith('SPEED_'))x.inventory[k]=(i*17+k.length*7)%13;
 const v=W.workOrdersView(x,at);
 if(v.shared){assert.equal(v.shared.wastedMs,0);assert(W.validSpeedPlan(v.shared.orders));const n=E.applyAction(x,{type:'SPEEDUP_WORK_PLAN',orders:v.shared.orders},'random99-'+i,at);I.assertPlayerIntegrity(n);for(const k of Object.keys(ITEMS))assert(n.inventory[k]>=0);}
 for(const r of v.rows){if(r.finish){assert.equal(r.finish.completed,1);assert(W.validSpeedPlan(r.finish.orders));const n=E.applyAction(x,{type:'SPEEDUP_WORK_PLAN',orders:r.finish.orders},'finish99-'+i,at);assert(!n.jobs.some(j=>j.id===r.id));I.assertPlayerIntegrity(n);}}
}
let rolling=E.initialState(now);rolling.resources={wheat:1e10,iron:1e10,gold:1e10};let t=now;
for(let i=0;i<60;i++){rolling=E.applyAction(rolling,{type:'TRAIN',troop:'INFANTRY',tier:1,amount:1},'receipt99-'+i,t);t=rolling.jobs[0].endsAtMs;rolling=E.settle(rolling,t);}
assert.equal(rolling.workHistory.length,48);assert.equal(rolling.workHistory[0].id,'receipt99-12');I.assertPlayerIntegrity(rolling);
console.log('PASS 99 allocator stress: 160 inventories/time offsets, exact finish proposals and bounded 48 actual receipts');
// Real local executable parity, not a source mock.
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const local=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));
const lp=local({method:'preview',state:s,now,action});assert(lp.ok,JSON.stringify(lp));assert.deepEqual(lp.result.workPlan.rows,p.workPlan.rows);
const run=local({method:'execute',state:s,now,action,revision:s.revision,id:'offline99'});assert(run.ok,JSON.stringify(run));assert.deepEqual(run.result.state.jobs,out.jobs);assert.deepEqual(run.result.state.inventory,out.inventory);
const restored=local({method:'sync',state:JSON.parse(JSON.stringify(run.result.state)),now:final.production.atMs});assert(restored.ok,JSON.stringify(restored));assert.deepEqual(restored.result.state.workHistory,final.workHistory);
console.log('PASS 99 actual offline runtime: quote parity, exact inventory and jobs, receipt persistence through serialization');
