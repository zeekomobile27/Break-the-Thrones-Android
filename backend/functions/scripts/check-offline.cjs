const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const run=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));let now=1700000000000;
const init=run({method:'sync',state:null,now});assert(init.ok);let state=init.result.state;assert.equal(state.buildings.CASTLE,1);assert.equal(state.buildings.ARCHERY_RANGE,1);
const a={type:'UPGRADE_BUILDING',building:'CASTLE'};const quote=run({method:'preview',state,now,action:a});assert(quote.ok,JSON.stringify(quote));assert.equal(quote.result.job.endsAtMs-now,600000);
const started=run({method:'execute',state,now,action:a,revision:state.revision,id:'offline-check-1'});assert(started.ok,JSON.stringify(started));state=started.result.state;assert.equal(state.jobs.length,1);assert.equal(state.buildings.CASTLE,1);
const restored=run({method:'sync',state:JSON.parse(JSON.stringify(state)),now:now+600000});assert(restored.ok);assert.equal(restored.result.state.buildings.CASTLE,2);assert.equal(restored.result.state.jobs.length,0);
const repeat=run({method:'sync',state:restored.result.state,now:now+600000});assert.deepEqual(repeat.result.state,restored.result.state);
assert.equal(run({method:'execute',state:restored.result.state,now:now+600000,action:a,revision:0,id:'offline-check-2'}).ok,false);
assert(run({method:'catalog',state:null,now}).result.goldShop.VIP_1H>0);
console.log('PASS offline bundle: initial state, quote, execute, serialized restore, exact completion, no repeated completion, stale revision and catalog');
// v0.5.3: save migration, local map, deterministic rewards and practice alliance.
let qstate=restored.result.state, t=now+600000;
delete qstate.activities; delete qstate.home;
let result=run({method:'sync',state:qstate,now:t});assert(result.ok);qstate=result.result.state;assert.equal(qstate.home.x,500);assert(result.result.derived.localNodes.length>0);
const preview=(action)=>run({method:'preview',state:qstate,now:t,action});
const execute=(action)=>{let r=run({method:'execute',state:qstate,now:t,action,revision:qstate.revision,id:'test-'+qstate.revision});assert(r.ok,JSON.stringify(r));qstate=r.result.state;return r.result};
assert.equal(preview({type:'CLAIM_GOAL',goal:'BUILD_3'}).ok,false);
const n=result.result.derived.localNodes[0];let old=qstate.resources[n.resource];execute({type:'EXPLORE',nodeId:n.id});assert.equal(qstate.expedition.nodeId,n.id);t=qstate.expedition.endsAtMs;
result=run({method:'sync',state:qstate,now:t});assert(result.ok);qstate=result.result.state;assert.equal(qstate.resources[n.resource],old+n.amount);assert.equal(qstate.activities.counts.explore,1);assert(!qstate.expedition);
result=run({method:'sync',state:qstate,now:t});assert.equal(result.result.state.resources[n.resource],old+n.amount);
assert.equal(preview({type:'PRACTICE_GUILD_DONATE'}).ok,false);execute({type:'PRACTICE_GUILD_JOIN'});assert.equal(preview({type:'PRACTICE_GUILD_REWARD'}).ok,false);let wheat=qstate.resources.wheat;assert(wheat>=5000);for(let i=0;i<10;i++)execute({type:'PRACTICE_GUILD_DONATE'});assert.equal(qstate.resources.wheat,wheat-5000);assert.equal(qstate.practiceGuild.contribution,1000);assert.equal(preview({type:'PRACTICE_GUILD_DONATE'}).ok,false);let gold=qstate.resources.gold;assert(preview({type:'PRACTICE_GUILD_REWARD'}).ok);assert.equal(qstate.resources.gold,gold);execute({type:'PRACTICE_GUILD_REWARD'});assert.equal(qstate.resources.gold,gold+1500);assert.equal(preview({type:'PRACTICE_GUILD_REWARD'}).ok,false);
qstate.activities.counts.build=3;gold=qstate.resources.gold;assert(preview({type:'CLAIM_GOAL',goal:'BUILD_3'}).ok);assert.equal(qstate.resources.gold,gold);execute({type:'CLAIM_GOAL',goal:'BUILD_3'});assert.equal(qstate.resources.gold,gold+300);assert.equal(preview({type:'CLAIM_GOAL',goal:'BUILD_3'}).ok,false);
assert.equal(result.result.derived.troopCatalog.ARCHER.length,10);
console.log('PASS local v0.5.3: legacy save without home, map, expedition settlement once, tier catalog, practice guild join/donation/reward, goal claims and replay rejection');
let real=run({method:'sync',state:null,now});let state2=real.result.state;let time=now;
for(const building of ['CASTLE','FARM_1','MINE_1']) {const a={type:'UPGRADE_BUILDING',building};let r=run({method:'execute',state:state2,now:time,action:a,revision:state2.revision,id:'build-'+building});assert(r.ok,JSON.stringify(r));state2=r.result.state;time=state2.jobs[0].endsAtMs;r=run({method:'sync',state:state2,now:time});assert(r.ok);state2=r.result.state;}
assert.equal(state2.activities.counts.build,3);let before=state2.resources.gold;real=run({method:'execute',state:state2,now:time,action:{type:'CLAIM_GOAL',goal:'BUILD_3'},revision:state2.revision,id:'claim-build'});assert(real.ok);assert.equal(real.result.state.resources.gold,before+300);
assert.throws(()=>require('../lib/engine').parseAction({type:'PRACTICE_GUILD_JOIN'}),/UNKNOWN_ACTION/);
console.log('PASS goals from three actual completed upgrades; practice actions excluded from server parser');
// New fields survive JSON serialization and old v0.5.3 data remains accepted.
let nr=run({method:'sync',state:null,now});let ns=nr.result.state;ns.troops['INFANTRY:1']={available:100,wounded:0};
let r4=run({method:'execute',state:ns,now,action:{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:50},revision:ns.revision,id:'formation-local'});assert(r4.ok,JSON.stringify(r4));assert.equal(r4.result.derived.formations[0].count,50);assert.equal(r4.result.state.troops['INFANTRY:1'].available,100);
r4=run({method:'sync',state:JSON.parse(JSON.stringify(r4.result.state)),now:now+120000});assert(r4.ok);assert.equal(r4.result.derived.formations[0].count,50);assert.equal(r4.result.derived.weekly.goals.length,4);assert.equal(r4.result.derived.buildingRequirements.FARM_1.buildings.CASTLE,2);
console.log('PASS v0.5.4 offline bundle: persisted formation, untouched troop counts, weekly catalog and next-level requirements');
