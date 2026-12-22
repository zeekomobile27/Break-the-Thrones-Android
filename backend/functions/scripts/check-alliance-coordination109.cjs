const assert=require('node:assert/strict'),A=require('../lib/alliance');
const id=n=>n.toString(16).padStart(64,'0'),tag='COO',t=1700000000000;
const cmd=(g,type,target=null,mode=null)=>({type,tag,revision:g?.revision??0,target,mode});
const link={tag};
const c=(g,kind,type='COORDINATION_SIGNAL')=>({type,tag,revision:g.revision,boardRevision:g.coordination?.revision??0,kind});
const post=(g,who,k,now=t,type='COORDINATION_SIGNAL')=>A.coordinate(g,who,link,c(g,k,type),now);
let g=A.transition(undefined,id(1),{tag:null},undefined,cmd(null,'CREATE',null,'OPEN'),t).guild;
for(let i=2;i<=50;i++)g=A.transition(g,id(i),{tag:null},undefined,cmd(g,'JOIN'),t).guild;
const untouched=structuredClone(g);
for(let i=1;i<=50;i++){
 const before=structuredClone(g),key=A.COORDINATION_KINDS[(i-1)%6];
 g=post(g,id(i),key);
 assert.equal(g.revision,before.revision);assert.deepEqual(g.history,before.history);
}
assert.equal(g.coordination.members.length,50);
const view=A.coordinationView(g,id(1),t);assert.equal(view.counts.reduce((s,e)=>s+e.count,0),50);
assert.equal(view.own.kind,'CITY_WORKS');assert.equal(A.coordinationView(g,id(51),t),null);
assert(!JSON.stringify(view).includes(id(2)));assert.equal(A.viewGuild(g,id(51),t).coordination,null);
assert.deepEqual(A.coordinationView(untouched,id(1),t).counts.map(e=>e.count),[0,0,0,0,0,0]);
assert(Buffer.byteLength(JSON.stringify(g))<35000);
console.log('PASS 109 coordination: 50 members, six fixed intents, bounded aggregate, no personal identifiers, immutable governance and legacy guild');
const frozen=structuredClone(g);
assert.throws(()=>post(g,id(2),'PALACE'),/ALLIANCE_COORDINATION_COOLDOWN/);
assert.throws(()=>post(g,id(51),'PALACE'),/ALLIANCE_NOT_MEMBER/);
assert.throws(()=>post(g,id(2),'PALACE',t,'COORDINATION_FOCUS'),/ALLIANCE_FORBIDDEN/);
assert.throws(()=>A.coordinate(g,id(1),link,{...c(g,'PALACE'),boardRevision:0},t),/ALLIANCE_REVISION_CONFLICT/);
for(const patch of [{kind:'free text'},{target:id(2)},{atMs:t},{kind:['PALACE']},{revision:0},{boardRevision:-1},{kind:undefined}]){
 assert.throws(()=>A.parseCoordination({...c(g,'PALACE'),...patch}),/ALLIANCE_INVALID_COMMAND/);
}
assert.deepEqual(g,frozen);
g=post(g,id(2),null,t);assert.equal(A.coordinationView(g,id(2),t).own.kind,null);
assert.throws(()=>post(g,id(2),'PROJECTS',t+A.COORDINATION_MEMBER_COOLDOWN-1),/ALLIANCE_COORDINATION_COOLDOWN/);
g=post(g,id(2),'PROJECTS',t+A.COORDINATION_MEMBER_COOLDOWN);
const expiry=t+A.COORDINATION_MEMBER_COOLDOWN+A.COORDINATION_MEMBER_MS;
assert.equal(A.coordinationView(g,id(2),expiry-1).own.kind,'PROJECTS');
assert.equal(A.coordinationView(g,id(2),expiry).own.kind,null);
const before=g;g=post(g,id(1),'PALACE',expiry,'COORDINATION_FOCUS');
assert.equal(A.coordinationView(g,id(50),expiry).focus.kind,'PALACE');
assert.equal(A.coordinationView(g,id(50),expiry+A.COORDINATION_FOCUS_MS).focus.kind,null);
assert.throws(()=>post(g,id(1),'RALLIES',expiry+1,'COORDINATION_FOCUS'),/ALLIANCE_COORDINATION_COOLDOWN/);
assert.equal(before.coordination.focus,null);
console.log('PASS 109 coordination: strict fields, leader-only priorities, independent cooldown, immediate clearing and exact half-open expiry');
const now=expiry+A.COORDINATION_FOCUS_MS;
g=A.transition(g,id(1),link,link,cmd(g,'PROMOTE',id(2)),now).guild;
g=post(g,id(2),'RALLIES',now,'COORDINATION_FOCUS');
const boardRev=g.coordination.revision;
g=A.transition(g,id(1),link,link,cmd(g,'DEMOTE',id(2)),now).guild;
assert.equal(g.coordination.focus,null);assert.equal(g.coordination.revision,boardRev+1);
g=post(g,id(2),'PALACE',now);
g=A.transition(g,id(2),link,undefined,cmd(g,'LEAVE'),now).guild;
assert(!g.coordination.members.some(e=>e.id===id(2)));
g=A.transition(g,id(2),{tag:null},undefined,cmd(g,'JOIN'),now).guild;
assert.equal(A.coordinationView(g,id(2),now).own.kind,null);
for(const mutate of [
 bad=>bad.coordination.members.push({...bad.coordination.members[0]}),
 bad=>bad.coordination.members[0].kind='untrusted',
 bad=>bad.coordination.members[0].atMs=t-1,
 bad=>bad.coordination.members[0].target=id(3),
 bad=>bad.coordination.focus={id:id(2),kind:'PALACE',atMs:now},
 bad=>bad.coordination.revision=0
]){
 const bad=structuredClone(g);mutate(bad);assert.throws(()=>A.checkGuild(bad,tag),/ALLIANCE_COORDINATION_INTEGRITY/);
}
console.log('PASS 109 coordination: demotion, removal and same-time rejoin invalidate old intent; tampered records fail closed');
