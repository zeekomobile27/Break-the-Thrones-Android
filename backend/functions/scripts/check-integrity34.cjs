const assert=require('node:assert/strict');
const {initialState,applyAction,settle,parseAction}=require('../lib/engine');
const {assertPlayerIntegrity,exactFields,validReceipt,IntegrityError}=require('../lib/integrity');
const t=1700000000000;let tests=0;const test=(n,fn)=>{fn();tests++;console.log('PASS integrity: '+n)};
const fresh=()=>initialState(t);
test('initial and serialized snapshots accepted',()=>{assertPlayerIntegrity(fresh());assertPlayerIntegrity(JSON.parse(JSON.stringify(fresh())));});
for(const [name,mutate] of Object.entries({
 'negative balance':s=>s.resources.gold=-1,
 'unsafe balance':s=>s.resources.gold=Number.MAX_SAFE_INTEGER+1,
 'fractional inventory':s=>s.inventory.SPEED_5M=.1,
 'invalid revision':s=>s.revision=Number.MAX_SAFE_INTEGER,
 'invalid building':s=>s.buildings.CASTLE=31,
 'unexpected building':s=>s.buildings.EXTRA=30,
 'premature hazm':s=>s.hazm={CASTLE:1},
 'invalid research':s=>s.research.ECONOMY=21,
 'invalid production remainder':s=>s.production.remainder.wheat=360000000,
 'negative troop stack':s=>s.troops['INFANTRY:1']={available:-1,wounded:0},
 'unknown troop stack':s=>s.troops['INFANTRY:11']={available:1,wounded:0},
 'invalid hero shards':s=>s.heroes['1'].shards=-1,
 'invalid weapon refinement':s=>s.weapons['1'].refine=11,
 'invalid completion count':s=>s.activities.counts.train=Infinity
})){test(name+' rejected without mutation',()=>{const s=fresh();mutate(s);const before=structuredClone(s);assert.throws(()=>assertPlayerIntegrity(s),IntegrityError);assert.deepEqual(s,before);});}
const start=()=>applyAction(fresh(),{type:'UPGRADE_BUILDING',building:'CASTLE'},'integrity-job',t);
test('duplicate active job and invalid time rejected',()=>{const s=start();s.jobs.push(structuredClone(s.jobs[0]));assert.throws(()=>assertPlayerIntegrity(s),IntegrityError);s.jobs.pop();s.jobs[0].endsAtMs=t-1;assert.throws(()=>assertPlayerIntegrity(s),IntegrityError);});
test('completed job cannot also be active',()=>{const s=start(),j=s.jobs[0];const done=settle(s,j.endsAtMs);assertPlayerIntegrity(done);done.jobs.push(j);assert.throws(()=>assertPlayerIntegrity(done),IntegrityError);});
test('duplicate completion rejected',()=>{const s=start(),done=settle(s,s.jobs[0].endsAtMs);done.completionLog.push(done.completionLog[0]);assert.throws(()=>assertPlayerIntegrity(done),IntegrityError);});
test('orphaned expedition rejected',()=>{const s=fresh();s.expedition={id:'x',nodeId:'0_0_0',startsAtMs:t,arrivesAtMs:t+1000,endsAtMs:t+2000,x:0,y:0,resource:'gold',amount:10};assert.throws(()=>assertPlayerIntegrity(s),IntegrityError);});
test('exact key comparisons reject comma collisions and inherited fields',()=>{assert(exactFields({a:1,b:2},['a','b']));assert(!exactFields({'a,b':1},['a','b']));assert(!exactFields(Object.create({a:1}),['a']));assert.throws(()=>parseAction({type:'PROMOTE','amount,tier':1,troop:'INFANTRY'}),/INVALID_ACTION_FIELDS/);});
test('receipt must correspond to a single committed revision',()=>{assert(validReceipt({expectedRevision:3,acceptedRevision:4},4));assert(validReceipt({expectedRevision:3,acceptedRevision:4},100));for(const r of [{expectedRevision:3,acceptedRevision:3},{expectedRevision:3,acceptedRevision:5},{expectedRevision:3,acceptedRevision:4.5},{expectedRevision:-1,acceptedRevision:0}])assert(!validReceipt(r,100));assert(!validReceipt({expectedRevision:3,acceptedRevision:4},3));});
test('1000 serial settlements preserve integer balance, production and exactly-once completion',()=>{let s=start();for(let i=1;i<=1000;i++){s=settle(s,t+i*60000);assertPlayerIntegrity(s);assert(s.buildings.CASTLE<=(i<10?1:2));}assert.equal(s.buildings.CASTLE,2);assert.equal(s.completionLog.filter(j=>j.id==='integrity-job').length,1);assert.equal(s.production.pending.wheat,5000);});
test('training, promotion, healing and cancellation conserve troop counts',()=>{
 const {camp}=require('../lib/strategy');let s=fresh();s.resources={wheat:1e8,iron:1e8,gold:1e8};s.buildings.CASTLE=7;s.buildings.BARRACKS_1=7;s.troops['INFANTRY:1']={available:100,wounded:20};let seq=0;
 const run=a=>{s=applyAction(s,a,'integrity-troops-'+(++seq),s.production.atMs);assertPlayerIntegrity(s);};
 const finish=()=>{s=settle(s,Math.max(...s.jobs.map(j=>j.endsAtMs)));assertPlayerIntegrity(s);};
 const occupied=()=>camp(s,s.production.atMs).occupied;
 const promote={type:'PROMOTE',troop:'INFANTRY',tier:1,toTier:3,amount:60};
 run(promote);assert.equal(occupied(),120);assert.equal(s.troops['INFANTRY:1'].available,40);
 const j=s.jobs[0],paid=structuredClone(s.resources);run({type:'CANCEL_JOB',jobId:j.id});assert.equal(occupied(),120);assert.equal(s.troops['INFANTRY:1'].available,100);for(const k of ['wheat','iron','gold'])assert.equal(s.resources[k],paid[k]+Math.floor(j.cost[k]/2));
 run(promote);finish();assert.equal(occupied(),120);assert.equal(s.troops['INFANTRY:3'].available,60);
 run({type:'HEAL',troop:'INFANTRY',tier:1,amount:20});assert.equal(occupied(),120);finish();assert.equal(occupied(),120);assert.equal(s.troops['INFANTRY:1'].wounded,0);
 run({type:'TRAIN',troop:'INFANTRY',tier:3,amount:50});assert.equal(camp(s,s.production.atMs).reserved,50);finish();assert.equal(occupied(),170);assert.equal(s.troops['INFANTRY:3'].available,110);
 const persisted=JSON.parse(JSON.stringify(s));assert.deepEqual(settle(persisted,persisted.production.atMs),persisted);
});
test('orphaned royal journey rejected',()=>{const s=fresh();s.jobs.push({id:'orphan',kind:'ROYAL_JOURNEY',target:'MOON_GARDEN',amount:1,startsAtMs:t,endsAtMs:t+1000,ruleset:s.ruleset,cost:{wheat:0,iron:0,gold:0}});assert.throws(()=>assertPlayerIntegrity(s),IntegrityError);});
console.log(`${tests} integrity suites passed.`);
