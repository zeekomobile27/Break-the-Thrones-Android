const assert=require('node:assert/strict'),P=require('../lib/palace'),C=require('../lib/palaceCampaign'),R=require('../lib/realm'),E=require('../lib/engine'),I=require('../lib/integrity');
const start=Date.parse('2026-12-19T15:00:00Z'),end=start+14400000,week=R.palaceWindow(start,10).weekId;
const id=n=>n.toString(16).padStart(64,'0');
let l=P.emptyPalace(),members=new Map();
function join(n,tag,points=100,forecast=points){let r=P.updatePalace(l,undefined,'JOIN',week,id(n),points,10,start,forecast,{tag});l=r.ledger;members.set(n,r.member);}
function record(n,points,forecast=points){const r=P.updatePalace(l,members.get(n),'RECORD',week,id(n),100+points,10,start,100+forecast);l=r.ledger;members.set(n,r.member);}
for(let n=1;n<=6;n++){join(n,'AAA');record(n,n===6?5:100);}
join(7,'BBB');record(7,250);join(8,'BBB');record(8,250);
join(9,'CCC');record(9,1000);join(10,null);record(10,900);
let v=P.palaceView(l,members.get(1),200,10,start,id(1));
assert.equal(v.teams.teams,3);assert.equal(v.teams.eligible,2);assert.equal(v.teams.leader.tag,'AAA');assert.equal(v.teams.leader.points,500);assert.equal(v.teams.leader.counted,5);assert.equal(v.teams.leader.contributors,6);assert(!JSON.stringify(v).includes('winningIds'));assert(!JSON.stringify(v).includes('teamRoster'));
record(8,250,500);assert.equal(P.palaceView(l,members.get(8),350,10,start,id(8)).projectedTeams.leader.tag,'BBB');
 const race=P.palaceTeamRace(l.round,members.get(6),id(6));assert.equal(race.projectedPoints,500);assert.equal(race.gapToLead,251);assert.equal(race.contributors,6);assert.equal(race.counted,5);assert.equal(race.ownCounted,false);assert.equal(race.projectedRank,2);
 const baseline={development:100,frontier:0,logistics:80,trials:0},current={...baseline,frontier:120},future={...current,logistics:200};
 const planned=C.campaignProgress(baseline,current,future,120,180);assert.equal(planned.earned,120);assert.equal(planned.pending,120);assert.equal(planned.projected,240);
 const canceled=C.campaignProgress(baseline,current,current,120,180);assert.equal(canceled.pending,0);assert.equal(canceled.projected,120);
 assert.throws(()=>C.campaignProgress(baseline,current,{...current,frontier:0},120,180),/PALACE_INVALID_FORECAST/);
 console.log('PASS 92 palace source forecast and team top-five contribution, removal of cancelled forecast and private exact gap');

const replay=P.updatePalace(l,members.get(1),'JOIN',week,id(1),200,10,start,200,{tag:'CCC'});assert.equal(replay.member.teamTag,'AAA');assert(!replay.changed);
assert.throws(()=>P.updatePalace(l,{...members.get(1),teamTag:'CCC'},'RECORD',week,id(1),200,10,start,200),/PALACE_INVALID_MEMBER/);
assert.strictEqual(P.advancePalace(l,end-1),l);
const final=P.advancePalace(l,end),archive=P.palaceArchive(final.history[0]);
assert.equal(final.history[0].teamResult.leader.tag,'BBB');assert.deepEqual(archive.winningIds,[id(8),id(7)]);assert.equal(archive.scores.length,10);assert.equal(P.palaceView(final,members.get(8),600,10,end,id(8)).teamCrown.tag,'BBB');assert.equal(P.palaceView(final,undefined,0,10,end+604800000,id(8)).teamCrown,null);
assert.throws(()=>P.checkPalaceArchive({...archive,winningIds:[id(10)]},week),/PALACE_ARCHIVE_INVALID/);
const old=P.updatePalace(P.emptyPalace(),undefined,'JOIN',week,id(100),0,10,start,30);
assert.equal(old.ledger.round.basis,undefined);assert.equal(P.palaceArchive(P.advancePalace(old.ledger,end).history[0]),null);
console.log('PASS palace campaign: independent team eligibility, top five cap, deterministic ties, pinned membership, projected cutoff, privacy, legacy continuity and crown expiry');
let state=E.initialState(start);state.frontier={regions:{'0':{earned:[{},{}],communityClaimed:0}},history:[],retryAtMs:0};state.logistics={'0':{level:2}};state.trials={earned:{BANNER_01:{}},history:[],retryAtMs:0};
assert.deepEqual(C.palaceScoreParts(state,100),{development:100,frontier:360,logistics:200,trials:100});assert.equal(C.palaceScore(state,100),760);
state=E.initialState(start);state.sharedRealmPoints=8100;const context={weekId:week,points:900,winner:true},claim=tier=>({type:'CLAIM_PALACE_PRIZE',weekId:week,tier});
for(let tier=1;tier<=4;tier++){
 const old=structuredClone(state),preview=E.previewAction(state,claim(tier),end,undefined,undefined,context);
 assert.deepEqual(state,old);assert(preview.balanceDelta.gold>0);
 state=E.applyAction(state,claim(tier),'prize-'+tier,end,undefined,undefined,context);assert.equal(state.palacePrizes[String(week)],(1<<tier)-1);I.assertPlayerIntegrity(state);
 assert.throws(()=>E.applyAction(state,claim(tier),'duplicate',end,undefined,undefined,context),/PALACE_PRIZE_CLAIMED/);
}
assert.throws(()=>E.applyAction(E.initialState(start),claim(1),'local',end,undefined,undefined,context),/PALACE_SHARED_ONLY/);
assert.throws(()=>E.applyAction({...E.initialState(start),sharedRealmPoints:8100},claim(4),'other',end,undefined,undefined,{...context,winner:false}),/PALACE_PRIZE_LOCKED/);
assert.throws(()=>I.assertPlayerIntegrity({...state,palacePrizes:{'1':16}}),/STATE_INTEGRITY_FAILED/);
console.log('PASS palace prizes: four fixed tiers, preview parity, exact-once bitmask, invalid claims, local isolation and integrity');
let ledger=P.emptyPalace();
for(let k=0;k<9;k++){
 const st=start+k*604800000,w=week+k;
 for(let n=1;n<=500;n++){const res=P.updatePalace(ledger,undefined,'JOIN',w,id(n),0,10,st,100+n,{tag:'G'+String(Math.floor((n-1)/5)).padStart(3,'0')});ledger=res.ledger;}
 assert.throws(()=>P.updatePalace(ledger,undefined,'JOIN',w,id(501),0,10,st,20,{tag:null}),/PALACE_LIMIT/);
 if(k===8)assert(Buffer.byteLength(JSON.stringify(ledger))<850000);
 ledger=P.advancePalace(ledger,st+14400000);
}
assert.equal(ledger.history.length,8);assert(Buffer.byteLength(JSON.stringify(ledger))<850000);
console.log('PASS palace campaign: 500 participants, nine weekly rounds, bounded history and document JSON size',Buffer.byteLength(JSON.stringify(ledger)));
