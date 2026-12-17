const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const E=require('../lib/engine'),W=require('../lib/world'),F=require('../lib/frontier'),L=require('../lib/logistics'),I=require('../lib/integrity'),S=require('../lib/strategy'),M=require('../lib/military'),P=require('../lib/protocol');
let now=Date.parse('2026-12-17T00:00:00Z'),serial=0;
const act=(s,a,t=now)=>E.applyAction(s,a,'frontier-'+(++serial),t);
function rich(region=10,amount=800){let s=E.initialState(now);s.home={realm:W.REALM,x:Math.floor(region%4)*250+100,y:Math.floor(region/4)*250+100};for(const k of Object.keys(s.buildings))s.buildings[k]=30;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.troops['INFANTRY:1']={available:1500,wounded:0};s=act(s,{type:'SET_FORMATION_HERO',slot:1,hero:1});s=act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount});return s;}
const start=(region,tier,slot=1)=>({type:'START_FRONTIER',region,tier,slot}),claim=(region,tier)=>({type:'CLAIM_FRONTIER',region,tier});
function finish(s){const end=s.frontier.active.endsAtMs;assert(E.settle(s,end-1).frontier.active);now=end;const o=E.settle(s,end);I.assertPlayerIntegrity(o);return o;}
let s=rich();const p=E.previewAction(s,start(10,1),now),snapshot=structuredClone(s);assert.equal(p.balanceDelta.wheat,-150);assert.deepEqual(s,snapshot);
const oldPower=S.derived(s,now).power,oldOccupied=M.militaryView(s,now).camp.occupied;
s=act(s,start(10,1));const mission=structuredClone(s.frontier.active);assert.equal(mission.endsAtMs,p.job.endsAtMs);assert.equal(s.troops['INFANTRY:1'].available,700);assert.equal(M.militaryView(s,now).totals.away,800);assert.equal(M.militaryView(s,now).camp.occupied,oldOccupied);assert.equal(S.derived(s,now).power,oldPower);assert(S.derived(s,now).heroDossiers['1'].away);
I.assertPlayerIntegrity(s);
assert.throws(()=>act(s,{type:'START_BANNER_TRIAL',stage:'BANNER_01',slot:1}),/FORMATION_NOT_READY|FORMATION_OR_HERO_AWAY/);
assert.throws(()=>act(s,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1}),/FORMATION_NOT_READY|FORMATION_OR_HERO_AWAY/);
assert.throws(()=>act(s,{type:'CANCEL_JOB',jobId:mission.id}),/JOB_NOT_FOUND/);
assert.throws(()=>act(s,{type:'SPEEDUP',jobId:mission.id,item:'SPEED_5M'}),/EXPEDITION_SPEEDUP_UNSUPPORTED/);
for(const corrupt of [n=>n.frontier.active.terms.score++,n=>n.frontier.active.arrivesAtMs++,n=>n.frontier.active.profile.homeLevel=4,n=>n.frontier.active.units['INFANTRY:1']++,n=>n.frontier.active.region=0,n=>delete n.frontier.active]){
 const n=structuredClone(s);corrupt(n);assert.throws(()=>I.assertPlayerIntegrity(n),/STATE_INTEGRITY_FAILED/);
}
s=finish(s);assert.equal(s.frontier.history.at(-1).status,'SUCCESS');assert.equal(s.troops['INFANTRY:1'].available+s.troops['INFANTRY:1'].wounded,1500);assert.equal(s.activities.counts.explore,1);assert.throws(()=>act(s,start(10,2)),/FRONTIER_PREVIOUS_REQUIRED/);
let gold=s.resources.gold;s=act(s,claim(10,1));assert.equal(s.resources.gold-gold,150);assert.throws(()=>act(s,claim(10,1)),/FRONTIER_REWARD_UNAVAILABLE/);
console.log('PASS frontier: immutable quote, locked score and timing, shared army accounting, exclusive formation, conservation, forged-state rejection');
let retry=rich(10,25);assert.equal(F.frontierView(retry,now).regions[10].stages[0].formations[0].expected,'RETRY');retry=act(retry,start(10,1));retry=finish(retry);assert.equal(retry.frontier.history.at(-1).status,'RETRY');assert.equal(F.frontierRegion(retry,10).earned.length,0);assert.throws(()=>act(retry,start(10,1)),/FRONTIER_COOLDOWN/);
now=retry.frontier.retryAtMs;retry=act(retry,start(10,1));const id=retry.frontier.active.id,cargo=retry.resources.wheat;retry=act(retry,{type:'CANCEL_FRONTIER',jobId:id});assert.equal(retry.resources.wheat,cargo);assert.equal(retry.frontier.history.at(-1).status,'CANCELLED');assert.equal(F.frontierRegion(retry,10).earned.length,0);assert.equal(retry.troops['INFANTRY:1'].available+retry.troops['INFANTRY:1'].wounded,1500);I.assertPlayerIntegrity(retry);
assert.throws(()=>act(s,{...start(10,2),score:9}),/INVALID_ACTION_FIELDS/);assert.throws(()=>act(s,start(0,1)),/FRONTIER_UNREACHABLE/);
console.log('PASS frontier: failed mission, cooldown, cancellation, no reward or supply refund, unreachable and forged request blocked');
let completed=0;
for(let region=0;region<16;region++){
 let n=rich(region);
 for(let tier=1;tier<=3;tier++){
  assert(F.frontierView(n,now).regions[region].stages[tier-1].formations[0].eligible);
  n=act(n,start(region,tier));n=finish(n);n=act(n,claim(region,tier));I.assertPlayerIntegrity(n);completed++;
 }
 assert.equal(F.frontierRegion(n,region).earned.length,3);assert.equal(F.frontierView(n,now).totalClaimed,3);
}
assert.equal(completed,48);
console.log('PASS frontier: all 48 regional stages exercised through launches, settlement and claims');
const f=rich();let ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const q=JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method:'preview',state:f,action:start(10,1),now,revision:f.revision,id:'vm-id'}))));
assert(q.ok);assert.deepEqual(q.result.frontierMission,E.previewAction(f,start(10,1),now).frontierMission);assert.deepEqual(P.strategyCatalog().frontier.communityTargets,[2,3,5]);
let aggregate=F.emptyFrontierPublic(10);const marks=[];
for(let i=0;i<5;i++){const v=F.reportFrontier(aggregate,undefined,3);aggregate=v.public;marks.push({achieved:v.reported});const again=F.reportFrontier(aggregate,marks[i],3);assert(!again.changed);assert.deepEqual(again.public,aggregate);}
assert.deepEqual(aggregate.tiers,[5,5,5]);assert.throws(()=>F.reportFrontier(aggregate,{achieved:3},2),/FRONTIER_INTEGRITY/);
assert.throws(()=>act(s,{type:'REPORT_FRONTIER',region:10}),/FRONTIER_REPORT_UNAVAILABLE/);
assert.throws(()=>act(s,{type:'CLAIM_FRONTIER_COMMUNITY',region:10,tier:1}),/FRONTIER_COMMUNITY_UNAVAILABLE/);
console.log('PASS frontier: offline VM canonical preview, distinct member high-water marks, shared rewards inaccessible in offline mode');
