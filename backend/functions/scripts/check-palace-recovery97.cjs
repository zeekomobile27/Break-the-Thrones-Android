// Exercise the production recovery calculation and settlement, independent of the app renderer.
const assert=require('node:assert/strict');
const R=require('../lib/palaceRecovery'),S=require('../lib/palaceSiege'),E=require('../lib/engine'),H=require('../lib/hospital');
const {PALACE_RECOVERY_BASIS:b}=R,step=15*60*1000;
const roster={'INFANTRY:1':301,'CAVALRY:2':199,'ARCHER:3':100};
const sum=o=>Object.values(o).reduce((a,n)=>a+n,0);
for(const [time,expected] of [[0,0],[step-1,0],[step,6],[2*step,12],[12*step,72],[16*step,72]]){
 const p=R.palaceRecovery(roster,time,b);assert.equal(p.wounded,expected);assert.equal(p.total,600);
 assert.equal(sum(p.woundedUnits),expected);assert.equal(sum(p.readyUnits),600-expected);
 for(const [k,n] of Object.entries(roster))assert.equal((p.woundedUnits[k]??0)+(p.readyUnits[k]??0),n);
 assert.deepEqual(p,R.palaceRecovery(Object.fromEntries(Object.entries(roster).reverse()),time,b));
}
assert.equal(R.palaceRecovery(roster,16*step).wounded,0);
for(let i=1;i<=300;i++){
 const units={'INFANTRY:1':i,'CAVALRY:2':i*7,'ARCHER:3':1,'ARCHER:10':i*3};
 for(let j=0;j<=16;j++){
  const p=R.palaceRecovery(units,j*step,b),expected=Math.floor(sum(units)*Math.min(j,12)/100);
  assert.equal(p.wounded,expected);assert.equal(sum(p.woundedUnits),expected);
  for(const [k,n] of Object.entries(units)){assert((p.woundedUnits[k]??0)<=n);assert.equal((p.woundedUnits[k]??0)+(p.readyUnits[k]??0),n);}
 }
}
console.log('PASS 97 recovery ratios: 5,100 deterministic tier cases, exact sum, stable tie-breaking, zero early return, cap and legacy rules');
const t=Date.parse('2026-12-19T15:00:00Z'),cut=t+4*3600000;
const duty={id:'palace-recovery-fixture',recoveryBasis:b,units:roster,arrivesAtMs:t+1000,returnAtMs:cut+1000,endsAtMs:cut};
const early={...duty,recallAtMs:t+500,returnAtMs:t+1500};
assert.equal(R.palaceRecoveryView(early,roster,cut,t+500).wounded,0);
const onsite={...duty,recallAtMs:t+1000+2*step,returnAtMs:t+2000+2*step};
assert.equal(R.palaceRecoveryView(onsite,roster,cut,onsite.recallAtMs).wounded,12);
const s=E.initialState(t);s.buildings.HOSPITAL=1;s.palaceDuty=duty;
for(const k of Object.keys(roster))s.troops[k]={available:0,wounded:200};
assert.equal(H.hospitalView(s,cut-1).palaceIncoming,0);
const h=H.hospitalView(s,cut);assert.equal(h.palaceIncoming,72);assert.equal(h.incoming,72);assert.equal(h.palaceArrival.count,72);
assert.equal(h.overflowIfArrivedNow,97);assert.equal(sum(h.palaceArrival.units),72);assert(h.palaceArrival.durationMs>0);
assert.equal(S.releaseSiege(s,cut+999),false);
assert.equal(S.releaseSiege(s,cut+1000),true);const after=structuredClone(s);
assert.equal(S.releaseSiege(s,cut+1001),false);assert.deepEqual(s,after);
for(const [k,n] of Object.entries(roster))assert.equal(s.troops[k].available+s.troops[k].wounded,n+200);
const done=H.hospitalView(s,cut+1000);assert.equal(done.palaceIncoming,0);assert.equal(done.palaceArrival,null);assert.equal(done.waiting,672);assert.equal(done.overflow,97);
const legacy=E.initialState(t);legacy.palaceDuty={...duty};delete legacy.palaceDuty.recoveryBasis;
for(const k of Object.keys(roster))legacy.troops[k]={available:0,wounded:0};
assert(S.releaseSiege(legacy,cut+1000));for(const [k,n] of Object.entries(roster))assert.deepEqual(legacy.troops[k],{available:n,wounded:0});
console.log('PASS 97 recovery settlement: no early release, returning hospital forecast, overflow preserved, once-only tier accounting and old full-ready duty');
// A rolling upgrade must not apply new economics to an already opened legacy ledger.
const player=()=>{
 const x=E.initialState(t);x.home={realm:'demo-realm-1',x:520,y:520};
 for(const k of Object.keys(x.buildings))x.buildings[k]=30;
 x.resources={wheat:10000000,iron:10000000,gold:10000000};
 x.troops['INFANTRY:1']={available:1200,wounded:0};
 x.formations={'1':{hero:1,units:{'INFANTRY:1':400}}};return x;
};
const week=require('../lib/realm').palaceWindow(t,100).weekId,actor='a'.repeat(64),other='b'.repeat(64);
const first=S.joinSiege(player(),S.readSiege(undefined,week),'AAA',actor,1,100,'recovery-legacy-first',t);
assert.equal(first.duty.recoveryBasis,b);
const old=structuredClone(first.round);delete old.entries[actor].recoveryBasis;
const migrated=S.readSiege(old,week),nextState=player();
const q=S.siegeQuote(nextState,migrated,'AAA',other,1,100,t+1000);
assert.equal(q.recovery.basis,'LEGACY_FULL_READY');assert.equal(q.recovery.wounded,0);assert(q.eligible);
const next=S.joinSiege(nextState,migrated,'AAA',other,1,100,'recovery-legacy-next',t+1000);
assert.equal(next.duty.recoveryBasis,undefined);assert.equal(next.round.entries[other].recoveryBasis,undefined);
assert(S.releaseSiege(nextState,next.duty.returnAtMs));assert.equal(nextState.troops['INFANTRY:1'].available,1200);
console.log('PASS 97 rolling upgrade: an already-started legacy weekly round preserves full-ready settlement for subsequent joiners');
