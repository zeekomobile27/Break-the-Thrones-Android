const assert=require('node:assert/strict'),{transition,parseCommand,checkGuild,viewGuild,MEMBER_LIMIT}=require('../lib/alliance.js');
const id=n=>n.toString(16).padStart(64,'0'),a=id(1);const now=1700000000000;
const c=(type,revision,target=null,mode=null)=>parseCommand({type,tag:'BTT',revision,target,mode});
let g=transition(undefined,a,{tag:null},undefined,c('CREATE',0,null,'OPEN'),now).guild;
for(let i=2;i<=MEMBER_LIMIT;i++){const before=structuredClone(g);g=transition(g,id(i),{tag:null},undefined,c('JOIN',g.revision),now+i).guild;assert.equal(before.members.length,i-1);}
assert.equal(g.members.length,50);assert.throws(()=>transition(g,id(51),{tag:null},undefined,c('JOIN',g.revision),now+51),/ALLIANCE_FULL/);assert(Buffer.byteLength(JSON.stringify(g))<20000);assert.equal(viewGuild(g,id(51),now).members.length,0);
console.log('PASS alliance core: capacity, bounded ledger, pure transition, outsider privacy');
const bad=structuredClone(g);bad.members[1].role='LEADER';assert.throws(()=>checkGuild(bad,'BTT'),/ALLIANCE_INTEGRITY/);bad.members[1].role='MEMBER';bad.members[1].id=a;assert.throws(()=>checkGuild(bad,'BTT'),/ALLIANCE_INTEGRITY/);
assert.throws(()=>transition(g,a,{tag:null},undefined,c('MODE',g.revision,null,'APPROVAL'),now+100),/ALLIANCE_INTEGRITY/);
assert.throws(()=>parseCommand({type:'CREATE',tag:'BTT',revision:0,target:null,mode:['OPEN']}),/ALLIANCE_INVALID_COMMAND/);
assert.throws(()=>parseCommand({type:'JOIN',tag:'BTT',revision:1,target:null,mode:null,role:'LEADER'}),/ALLIANCE_INVALID_COMMAND/);
console.log('PASS alliance core: duplicate members, double leader, inconsistent index, invalid payload');
