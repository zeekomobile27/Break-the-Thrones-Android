const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../lib/engine'),P=require('../lib/commandPlanner'),C=require('../lib/characterCommand'),W=require('../lib/warProperties'),I=require('../lib/integrity'),A=require('../lib/adventures'),S=require('../lib/strategy');
const now=Date.parse('2026-12-21T05:00:00Z'),clone=structuredClone,sum=x=>Object.values(x).reduce((n,v)=>n+v,0);
let s=E.initialState(now);for(const k of Object.keys(s.buildings))s.buildings[k]=20;
s.resources={wheat:1e8,iron:1e8,gold:1e8};s.research.TRAINING=8;
s.troops={'INFANTRY:1':{available:1500,wounded:100},'INFANTRY:7':{available:2700,wounded:10},'CAVALRY:3':{available:900,wounded:50},'CAVALRY:7':{available:3000,wounded:0},'ARCHER:4':{available:1800,wounded:30},'ARCHER:7':{available:2400,wounded:0}};
for(let i=1;i<=5;i++){s.heroes[i].unlocked=true;s.heroes[i].stars=1;s.heroes[i].level=i===4?20:10;}
for(let i=1;i<=4;i++)s.weapons[i]={owned:true,level:i*3,refine:1};
s.equippedHero=1;s.equippedWeapon=1;s.heroLoadouts={'1':1,'2':2,'3':3,'4':0,'5':4};
s.formations={'1':{hero:1,units:{'INFANTRY:1':1200}},'2':{hero:1,units:{'INFANTRY:1':1200}},'3':{hero:2,units:{'INFANTRY:1':1200}}};
I.assertPlayerIntegrity(s);
const before=clone(s),view=P.commandPlannerView(s,now);assert.deepEqual(s,before);assert.equal(view.current.length,7);assert.equal(view.options.length,4);
assert(view.current.find(g=>String(g.group)==='1').ready);assert(view.current.find(g=>String(g.group)==='2').ready);
const pair=view.current.find(g=>String(g.group)==='1,2');assert(!pair.ready);assert(pair.blockers.some(r=>r.reason==='DUPLICATE_COMMANDER'));assert.equal(pair.tiers.find(r=>r.key==='INFANTRY:1').deficit,900);
const all=view.current.find(g=>String(g.group)==='1,2,3');assert.equal(all.tiers[0].deficit,2100);assert(!all.ready);
for(const p of view.options){
 const action={type:'SET_COMMAND_PLAN',slots:p.slots,loadouts:p.loadouts,reserve:p.reserve},q=E.previewAction(s,action,now),out=E.applyAction(s,action,'plan100-'+p.reserve,now);
 assert.deepEqual(s,before);assert(q.commandPlan.readiness.ready);assert.equal(q.commandPlan.rows.length,3);
 assert.deepEqual(out.troops,s.troops);assert.deepEqual(out.resources,s.resources);assert.deepEqual(out.inventory,s.inventory);assert.deepEqual(out.weapons,s.weapons);assert.deepEqual(out.heroes,s.heroes);assert.deepEqual(out.jobs,s.jobs);
 assert.equal(new Set(Object.values(p.slots).map(r=>r.hero)).size,3);assert.equal(new Set(Object.values(p.loadouts).filter(Boolean)).size,Object.values(p.loadouts).filter(Boolean).length);
 for(const r of q.commandPlan.rows){
  const terms=W.corpsTerms(out,r.slot,now);assert.equal(terms.hero,r.hero);assert.equal(terms.weapon,r.weapon);assert.deepEqual(terms.propertyTotals,r.propertyTotals);
  assert.equal(terms.attackScore,r.after.attackScore);assert.equal(terms.fieldDefenseScore,r.after.fieldDefenseScore);assert.equal(terms.speed,r.after.speed);assert.equal(terms.health,r.after.health);assert.equal(terms.load,r.after.load);
  assert.equal(A.journeyScore(out,r.slot),r.journeyAfter);
 }
 for(const r of p.readiness.tiers)assert(r.remaining>=r.requiredReserve);
 I.assertPlayerIntegrity(out);
}
console.log('PASS 100 simultaneous readiness: seven subsets, duplicate leader and precise shared-grade deficit, four reserve/mix plans, all hero equipment and property scores equal canonical reducers');
const p=view.options.find(x=>x.reserve===10),action={type:'SET_COMMAND_PLAN',slots:p.slots,loadouts:p.loadouts,reserve:p.reserve};
const invalid=(change,reason)=>{const a=clone(action);change(a);assert.throws(()=>E.applyAction(s,a,'bad100',now),new RegExp(reason));assert.deepEqual(s,before);};
invalid(a=>a.slots={},'INVALID_COMMAND_PLAN');
invalid(a=>a.slots['1'].units={'INFANTRY:1':1.5},'INVALID_COMMAND_PLAN');
invalid(a=>a.slots['1'].units={'SIEGE:1':1},'INVALID_COMMAND_PLAN');
invalid(a=>a.slots['1'].hero=10,'HERO_REQUIRED|COMMAND_UNSELECTED_LOADOUT');
invalid(a=>a.slots['1'].hero=a.slots['2'].hero,'DUPLICATE_COMMANDER|COMMAND_UNSELECTED_LOADOUT');
invalid(a=>{a.slots['1'].units={'INFANTRY:1':1600};a.slots['2'].units={'INFANTRY:1':100};},'NOT_ENOUGH_AVAILABLE');
invalid(a=>{a.slots['1'].units={'INFANTRY:1':1400};a.slots['2'].units={'INFANTRY:1':1};a.slots['3'].units={'ARCHER:4':1};},'RESERVE_TOO_LOW');
invalid(a=>a.loadouts['1']=a.loadouts['2']||a.loadouts['3']||a.loadouts['4'],'WEAPON_ASSIGNED|COMMAND_UNSELECTED_LOADOUT');
invalid(a=>delete a.loadouts['5'],'LOADOUT_ROSTER_CHANGED');
invalid(a=>a.reserve=13,'INVALID_COMMAND_PLAN');
const selected=new Set(Object.values(p.slots).map(x=>String(x.hero))),outside=Object.keys(p.loadouts).find(k=>!selected.has(k));
if(p.loadouts[outside]>0)invalid(a=>a.loadouts[outside]=0,'COMMAND_UNSELECTED_LOADOUT');
else {const active=Object.keys(p.loadouts).find(k=>p.loadouts[k]>0&&selected.has(k));if(active)invalid(a=>{a.loadouts[outside]=a.loadouts[active];a.loadouts[active]=0;},'COMMAND_UNSELECTED_LOADOUT');}
const loose=clone(s);loose.equippedHero=0;loose.equippedWeapon=1;loose.heroLoadouts['1']=0;I.assertPlayerIntegrity(loose);
const lp=P.commandPlannerView(loose,now).options[0];assert(!Object.values(lp.loadouts).includes(1));
const steal=clone(lp.loadouts);steal[String(Object.values(lp.slots)[0].hero)]=1;
assert.throws(()=>E.applyAction(loose,{type:'SET_COMMAND_PLAN',slots:lp.slots,loadouts:steal,reserve:lp.reserve},'steal100',now),/COMMAND_LOOSE_WEAPON/);
console.log('PASS 100 strict atomic command plan: malformed fields, duplicated/locked commander, insufficient exact grades, reserve and ownership, nonselected loadouts and legacy loose weapon protected');
// Launch three actual distinct royal journeys against real reservations and compare frozen scores.
let launch=E.applyAction(s,action,'ready100',now),ready=clone(launch),sites=['MOON_GARDEN','CRYSTAL_CAVE','PHOENIX_LIBRARY'];
for(let slot=1;slot<=3;slot++){
 const r=E.previewAction(launch,{type:'START_ROYAL_JOURNEY',site:sites[slot-1],slot},now);assert(r.job);
 launch=E.applyAction(launch,{type:'START_ROYAL_JOURNEY',site:sites[slot-1],slot},'journey100-'+slot,now);
 const duty=launch.adventures.active.find(j=>j.slot===slot);assert.deepEqual(duty.units,ready.formations[slot].units);assert.equal(duty.score,A.journeyScore(ready,slot));
}
I.assertPlayerIntegrity(launch);assert.equal(launch.adventures.active.length,3);assert.equal(P.commandPlannerView(launch,now).options.length,0);
for(const [key,stack] of Object.entries(ready.troops))assert.equal(launch.troops[key].available,stack.available-Object.values(ready.formations).reduce((n,r)=>n+(r.units[key]??0),0));
assert.throws(()=>E.applyAction(launch,action,'locked100',now),/FORMATION_OR_HERO_AWAY/);
let one=E.applyAction(ready,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1},'locked-one100',now),duty=clone(one.adventures.active[0]),savedSlot=clone(one.formations['1']),savedWeapon=C.equipmentAssignments(one)[String(savedSlot.hero)];
const next=P.commandPlannerView(one,now).options[1];assert(next);assert(Object.keys(next.slots).every(k=>k!=='1'));assert(!Object.values(next.slots).some(r=>r.hero===savedSlot.hero));assert.equal(next.loadouts[String(savedSlot.hero)],savedWeapon);
one=E.applyAction(one,{type:'SET_COMMAND_PLAN',slots:next.slots,loadouts:next.loadouts,reserve:next.reserve},'unrelated100',now);
assert.deepEqual(one.adventures.active[0],duty);assert.deepEqual(one.formations['1'],savedSlot);I.assertPlayerIntegrity(one);
const final=E.settle(launch,Math.max(...launch.jobs.map(j=>j.endsAtMs)));I.assertPlayerIntegrity(final);assert.deepEqual(final.troops,ready.troops);assert.equal(final.adventures.mail.length,3);
console.log('PASS 100 three real parallel journeys: exact reserves, locked per-mission scores, unrelated plan with active leader preserved, all troops restored after deadlines');
// Deterministic and bounded allocator under small/large virtual stock, available hero counts, locks and all reserves.
for(let i=0;i<80;i++){
 const x=E.initialState(now);x.buildings.CASTLE=20;x.buildings.ROYAL_CAMP=20;
 for(let n=2;n<=Math.min(5,1+i%5);n++){x.heroes[n].unlocked=true;x.heroes[n].stars=1;}
 for(const t of ['INFANTRY','CAVALRY','ARCHER'])for(let k=1;k<=10;k++)x.troops[t+':'+k]={available:(i*47+k*17+t.length*11)%(i%2?2000:7),wounded:k};
 const frozen=clone(x),v=P.commandPlannerView(x,now);assert.deepEqual(x,frozen);
 for(const q of v.options){assert(q.readiness.ready);assert(P.validCommandPlan(q.slots,q.loadouts,q.reserve));const out=E.applyAction(x,{type:'SET_COMMAND_PLAN',slots:q.slots,loadouts:q.loadouts,reserve:q.reserve},'stress100-'+i,now);I.assertPlayerIntegrity(out);for(const r of q.readiness.slots)assert(r.count<=r.capacity);}
}
const tiny=E.initialState(now);tiny.troops['INFANTRY:1']={available:1,wounded:10};assert.equal(P.commandPlannerView(tiny,now).options[0].readiness.count,1);
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const local=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));
const sync=local({method:'sync',state:s,now});assert(sync.ok,JSON.stringify(sync));assert.deepEqual(sync.result.derived.commandPlanner.options,view.options);
const q=local({method:'preview',state:s,now,action});assert(q.ok,JSON.stringify(q));assert.deepEqual(q.result.commandPlan,E.previewAction(s,action,now).commandPlan);
const commit=local({method:'execute',state:s,now,action,id:'local100',revision:s.revision});assert(commit.ok,JSON.stringify(commit));assert.deepEqual(commit.result.state.formations,ready.formations);assert.deepEqual(commit.result.state.heroLoadouts,ready.heroLoadouts);
console.log('PASS 100 deterministic bulk allocation over 80 varied rosters and exact embedded offline runtime parity');
