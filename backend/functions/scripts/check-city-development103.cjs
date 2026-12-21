const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../lib/engine'),S=require('../lib/strategy'),I=require('../lib/integrity'),C=require('../lib/cityDevelopment'),D=require('../lib/personalDeadlines'),P=require('../lib/personnelPlan'),H=require('../lib/allianceHelp');
const now=Date.parse('2026-12-21T05:00:00Z'),clone=structuredClone,keys=['wheat','iron','gold'];
const rich=()=>{const s=E.initialState(now);for(const k of Object.keys(s.buildings))s.buildings[k]=18;s.resources={wheat:1e9,iron:1e9,gold:1e9};
 s.home={realm:'demo-realm-1',x:500,y:520};s.research={CONSTRUCTION:8,ECONOMY:8,TRAINING:8};s.weapons['1'].owned=true;s.inventory.DEVELOPMENT_MEDAL=20;
 s.activities.counts.explore=3;s.logistics={'10':{level:0,trips:{wheat:2,iron:1,gold:0},delivered:{wheat:500,iron:250,gold:0}}};
 s.troops={'INFANTRY:1':{available:500,wounded:70},'CAVALRY:1':{available:300,wounded:20}};return I.assertPlayerIntegrity(s);};
let s=rich(),before=clone(s);
const board=E.administrationView(s,now),g=board.development.groups;assert.equal(g.length,10);
assert(g.every(r=>r.choices.length));assert.deepEqual(s,before);
const orders=g.map(r=>{let o=r.choices[0];if(r.group==='INFANTRY')o=r.choices.find(v=>v.kind==='PROMOTE');if(r.group==='HOSPITAL')o=r.choices.find(v=>v.kind==='HEAL_GROUP');return {...o.action,...(o.action.amount?{amount:Math.min(o.maxAmount,10)}:{})};});
const a={type:'START_DEVELOPMENT_PLAN',orders},q=E.previewAction(s,a,now),id='a'.repeat(80),committed=E.applyAction(s,a,id,now);
I.assertPlayerIntegrity(committed);assert.deepEqual(s,before);
assert.equal(committed.revision,s.revision+1);assert.equal(committed.jobs.length,10);assert.equal(q.developmentPlan.jobs.length,10);
assert.equal(committed.treasuryLedger.length,10);
for(let i=0;i<orders.length;i++){
 const j=committed.jobs[i],expected=q.developmentPlan.jobs[i];assert.equal(j.id,C.developmentChildId(id,i));assert(P.validWorkJobId(j.id));assert(H.validJobId(j.id));
 assert.equal(j.startsAtMs,now);assert.equal(j.endsAtMs,expected.endsAtMs);assert.deepEqual(j.cost,expected.cost);
}
for(const k of keys){const cost=committed.jobs.reduce((n,j)=>n+j.cost[k],0);assert.equal(s.resources[k]-committed.resources[k],cost);assert.equal(q.balanceDelta[k],-cost);}
assert.equal(D.personalDeadline('account','demo-realm-1',committed).dueAtMs,Math.min(...committed.jobs.map(j=>j.endsAtMs)));
assert.deepEqual(q.developmentPlan.balanceAfter,committed.resources);
console.log('PASS 103 ten independent city queues in one revision, exact preview and debit, valid long child IDs and personal scheduling');
const rejected=[{...a,orders:[]},{...a,orders:[orders[0],orders[0]]},{...a,orders:[{type:'COLLECT'}]},{...a,orders:[a]},{...a,orders:[{...orders[0],cost:{wheat:0}}]},{...a,orders:[...orders,{type:'BUY_ITEM',item:'SPEED_5M',amount:1}]},{...a,orders:[orders[0],{type:'TRAIN',troop:'SIEGE',tier:1,amount:1}]},{...a,orders:[orders[0],{type:'HEAL',troop:'INFANTRY',tier:1,amount:10000}]}];
for(const v of rejected){assert.throws(()=>E.applyAction(s,v,'reject103',now));assert.deepEqual(s,before);}
const poor=clone(s);poor.resources={...committed.jobs[0].cost};const poorBefore=clone(poor);assert.throws(()=>E.applyAction(poor,a,'poor103',now));assert.deepEqual(poor,poorBefore);
assert.throws(()=>E.applyAction(committed,a,'busy103',now),/QUEUE_BUSY|REQUIREMENTS|NOT_ENOUGH_AVAILABLE/);
const ended=E.settle(committed,Math.max(...committed.jobs.map(j=>j.endsAtMs)));I.assertPlayerIntegrity(ended);assert.equal(ended.jobs.length,0);assert.equal(ended.workHistory.length,10);
const cancelled=E.applyAction(committed,{type:'CANCEL_WORK_PLAN',orders:committed.jobs.map(j=>({jobId:j.id,endsAtMs:j.endsAtMs}))},'cancel103',now);
I.assertPlayerIntegrity(cancelled);assert.equal(cancelled.jobs.length,0);assert.deepEqual(cancelled.troops,s.troops);
for(const k of keys)assert.equal(cancelled.resources[k]-committed.resources[k],committed.jobs.reduce((total,j)=>total+Math.floor(j.cost[k]/2),0));
console.log('PASS 103 all-or-nothing rollback on malformed, duplicate, nested, unaffordable or locked orders; completion and cancellation conserve troops');
for(let l=1;l<=30;l++){
 const v=E.initialState(now);v.buildings.CASTLE=l;v.inventory.DEVELOPMENT_MEDAL=20;v.resources={wheat:1e10,iron:1e10,gold:1e10};
 const frozen=clone(v),view=E.administrationView(v,now).castleRoadmap;
 assert.deepEqual(v,frozen);assert.equal(view.target,l===30?null:l+1);
 const projected=clone(v);
 for(const step of view.steps){
  if(step.kind==='BUILD'){
   assert.equal(projected.buildings[step.target],step.from);
   const req=S.prerequisites(step.target,step.to);
   for(const [b,n] of Object.entries(req.buildings))assert(projected.buildings[b]>=n,step.target+' '+b);
   assert(projected.research.CONSTRUCTION>=req.research);
   projected.buildings[step.target]=step.to;
   assert.deepEqual(step.cost,S.normalBuildingTerms(step.target,step.from).cost);
  }else{assert.equal(projected.research.CONSTRUCTION,step.from);assert(projected.buildings.CASTLE>=step.to);projected.research.CONSTRUCTION++;}
 }
 if(l<30)assert.equal(projected.buildings.CASTLE,l+1);
 for(const k of keys)assert.equal(view.remainingCost[k],view.steps.reduce((n,j)=>n+j.cost[k],0));
 assert.equal(new Set(view.steps.map(j=>j.kind+':'+j.target+':'+j.to)).size,view.steps.length);
 for(const step of view.steps.filter(j=>j.readyNow))assert.doesNotThrow(()=>E.applyAction(v,step.action,'ready103',now));
}
const early=E.initialState(now),running=E.applyAction(early,{type:'UPGRADE_BUILDING',building:'CASTLE'},'build103',now);
const road=E.administrationView(running,now).castleRoadmap;assert.equal(road.steps[0].status,'RUNNING');assert.equal(road.steps[0].readyNow,false);assert.deepEqual(road.remainingCost,{wheat:0,iron:0,gold:0});
console.log('PASS 103 castle roadmap across all 30 levels: expanded real prerequisite graph, exact remaining cost, ready steps legal, running cost not counted twice');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('../../app/src/main/assets/btt/strategy.js','utf8'),ctx);
const offline=method=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method,state:s,now,id,revision:s.revision,action:a}))));
const preview=offline('preview'),execute=offline('execute');assert(preview.ok,JSON.stringify(preview));assert(execute.ok,JSON.stringify(execute));
assert.deepEqual(preview.result.developmentPlan,q.developmentPlan);assert.deepEqual(execute.result.state,committed);
console.log('PASS 103 exact bundled offline preview and execution parity');
