const assert=require('node:assert/strict');
const {emptyProjects,emptyPersonal,terms,projectView,contribute,parseDonation,checkProjects,checkPersonal,MAX_DONATION}=require('../lib/allianceProjects.js');
const tag='BTT',keys=['wheat','iron','gold'],initial={wheat:1e9,iron:1e9,gold:1e9};
let l=emptyProjects(tag),p=emptyPersonal(tag),balance={...initial};
const c=(project='GRANARY',stage=1,resource='wheat',amount=1)=>({tag,project,stage,resource,amount,expectedRevision:0});
const give=(project,stage,resource,amount,realm=100)=>{const r=contribute(l,p,balance,c(project,stage,resource,amount),realm);l=r.ledger;p=r.personal;balance=r.resources;return r.completed;};
assert.equal(projectView(l,p,1).level,1);assert.equal(projectView(l,p,1).projects[1].unlocked,false);
assert.throws(()=>contribute(l,p,balance,c('CARAVANSERAI'),100),/PROJECT_LOCKED/);
assert.throws(()=>contribute(l,p,balance,c('GRANARY',2),100),/PROJECT_STAGE_CHANGED/);
assert.throws(()=>contribute(l,p,balance,c('GRANARY',1,'wheat',20001),100),/PROJECT_OVERFUND/);
assert.throws(()=>contribute(l,p,{...balance,wheat:0},c(),100),/PROJECT_INSUFFICIENT_RESOURCES/);
for(const raw of [{...c(),amount:0},{...c(),amount:1.2},{...c(),amount:MAX_DONATION+1},{...c(),resource:'vip'},{...c(),score:10},{...c(),project:'__proto__'},{...c(),stage:4}])assert.throws(()=>parseDonation(raw),/INVALID_PROJECT_COMMAND/);
assert.deepEqual(l,emptyProjects(tag));assert.deepEqual(p,emptyPersonal(tag));assert.deepEqual(balance,initial);
console.log('PASS projects: strict command, zero/fractional/oversized amounts, stage, realm, funds, no mutation');
let count=0;
for(const project of ['GRANARY','CARAVANSERAI','LIBRARY']){
 if(project!=='GRANARY')assert.throws(()=>contribute(l,p,balance,c(project),project==='LIBRARY'?19:9),/PROJECT_LOCKED/);
 for(let stage=1;stage<=3;stage++){
  const cost=terms(project,stage);
  for(const k of keys){let remaining=cost[k];while(remaining){const n=Math.min(remaining,MAX_DONATION);const before=structuredClone(l);const done=give(project,stage,k,n);remaining-=n;assert.equal(done,k==='gold'&&remaining===0);assert.equal(before.projects[project].completed,stage-1);}}
  count++;assert.equal(projectView(l,p,100).level,1+count);
  assert.throws(()=>contribute(l,p,balance,c(project,stage),100),/PROJECT_STAGE_CHANGED/);
 }
}
const view=projectView(l,p,100);assert.equal(view.level,10);assert.equal(count,9);
for(const k of keys){assert.equal(initial[k]-balance[k],p.total[k]);assert.equal(p.total[k],view.allianceTotal[k]);}
assert.deepEqual(view.allianceTotal,{wheat:4760000,iron:3528000,gold:1176000});
assert(Buffer.byteLength(JSON.stringify(l))<1000);
console.log('PASS projects: all nine stages, exact resource conservation, fixed budgets, permanent unlocks and level 10');
const corrupt=structuredClone(l);corrupt.projects.GRANARY.funded.wheat=1;assert.throws(()=>checkProjects(corrupt,tag),/PROJECT_INTEGRITY/);
const impossible=emptyProjects(tag);impossible.projects.LIBRARY.completed=1;impossible.revision=3;assert.throws(()=>checkProjects(impossible,tag),/PROJECT_INTEGRITY/);
assert.throws(()=>checkPersonal({tag,total:{wheat:1e9,iron:0,gold:0}},l),/PROJECT_INTEGRITY/);
assert.throws(()=>checkProjects({...l,tag:'XYZ'},tag),/PROJECT_INTEGRITY/);
console.log('PASS projects: corrupt storage, excess contribution and wrong tag fail closed');
