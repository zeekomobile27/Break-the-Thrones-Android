const {journaled}=require('./journal-test-helpers102.cjs');
// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert.equal(f,'__name__');return n({ordered:true});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={delete:r=>{write=true;writes.push(()=>docs.delete(r.path));},get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const loader=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp(){}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};return loader.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);}finally{Module._load=loader;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});const originalNow=Date.now;Date.now=()=>clock;
const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
const sector=(uid,cx,cy,after=null)=>call(uid,'getSector',{cx,cy,after});
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const cellPath=(x,y)=>'demoRealms/demo-realm-1/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
const X=require('../lib/allianceCharters'),A=require('../lib/activities'),E=require('../lib/engine'),G=require('../lib/alliance');
const H=3600000,DAY=24*H,start=clock,week=X.charterWeek(clock),tag='PACT47',route=X.ALLIANCE_CHARTERS[0].id;
const rich=()=>{const s=initialState(clock);for(const k of Object.keys(s.buildings))s.buildings[k]=30;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.home={realm:w.REALM,x:500,y:500};return s;};
const member=(i=1)=>({joinedAtMs:start,joinedRevision:i,role:i===1?'LEADER':'MEMBER'});
const complete=(s,t,at)=>{for(const [k,n] of Object.entries(t.stages[2].requires))A.count(s.activities,k,n,at);};
const board=(uid,after=null)=>call(uid,'getAllianceCharters',{after});
const charter=(uid,b,command,operationId=randomUUID())=>call(uid,'allianceCharterAction',{operationId,expectedRevision:b.playerRevision,command});
const joinGuild=async(uid,type,tag,revision,mode=null,target=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target,mode}});
const gp=(tag)=>'demoRealms/'+w.REALM+'/alliances/'+tag;
const rp=(tag,week)=>gp(tag)+'/charters/'+X.charterKey(week);
const tp=(uid,week)=>'demoPlayers/'+uid+'/charterTickets/'+X.charterKey(week);
const cmdOpen=(b,route,tag=b.membership)=>({type:'OPEN',tag,week:b.week,route,guildRevision:b.guildRevision});
const cmdEnroll=(b,route)=>({type:'ENROLL',tag:b.membership,week:b.week,route});
(async()=>{
 assert.equal(X.ALLIANCE_CHARTERS.length,5);assert.equal(new Set(X.ALLIANCE_CHARTERS.map(t=>t.id)).size,5);
 assert.equal(X.charterStart(week),Date.parse('2026-12-14T00:00:00Z'));assert.equal(X.charterWeek(X.charterStart(week+1)-1),week);assert.equal(X.charterWeek(X.charterStart(week+1)),week+1);
 assert.deepEqual(X.charterTargets(1),[2,3,5]);assert.deepEqual(X.charterTargets(8),[3,5,8]);assert.deepEqual(X.charterTargets(20),[5,10,15]);
 assert.throws(()=>X.openCharter(tag,week,route,clock,2,member(2),30,100,10,100),/CHARTER_FORBIDDEN/);
 assert.throws(()=>X.openCharter(tag,week,X.ALLIANCE_CHARTERS[4].id,clock,2,member(),30,100,1,100),/CHARTER_LOCKED/);
 assert.throws(()=>X.openCharter(tag,week,X.ALLIANCE_CHARTERS[4].id,clock,2,member(),30,100,10,4),/CHARTER_LOCKED/);
 assert.throws(()=>X.openCharter(tag,week+1,route,clock,2,member(),30,100,10,100),/CHARTER_WINDOW_CHANGED/);
 for(const t of X.ALLIANCE_CHARTERS){
  for(let i=1;i<3;i++)for(const [k,n] of Object.entries(t.stages[i].requires))assert(n>t.stages[i-1].requires[k]);
  let round=X.openCharter(tag,week,t.id,clock,5,member(),30,100,10,100),rows=[],prestige=X.emptyPrestige(tag);
  for(let i=1;i<=5;i++){
   const s=rich(),e=X.enrollCharter(s,round,member(i),clock);s.activities.allianceCharter=e.active;round=e.round;
   // Exclude historical work and exact end instant; only accepted completion timestamps count.
   complete(s,t,clock-1);complete(s,t,X.charterStart(week+1));assert.equal(e.active.achieved,0);
   complete(s,t,X.charterStart(week+1)-1);assert.equal(e.active.achieved,3);assertPlayerIntegrity(s);
   rows.push({ticket:e.ticket,active:e.active,member:member(i)});
  }
  assert.throws(()=>X.claimCharter(round,rows[0].ticket,1),/CHARTER_REWARD_UNAVAILABLE/);
  for(let i=0;i<rows.length;i++){const e=rows[i],out=X.reportCharter(round,e.ticket,e.active,e.member);prestige=X.awardPrestige(prestige,round,out.round).ledger;round=out.round;e.ticket=out.ticket;const repeat=X.reportCharter(round,e.ticket,e.active,e.member);assert(!repeat.changed);assert.equal(repeat.round.revision,round.revision);}
  assert.deepEqual(round.tiers,[5,5,5]);assert.equal(round.participants,5);assert.equal(round.revision,11);assert.equal(prestige.stages,3);assert.equal(prestige.finished,1);assert.equal(X.prestigeView(prestige).level,2);assert.equal(X.awardPrestige(prestige,round,round).changed,false);
  for(const row of rows){for(let tier=1;tier<=3;tier++){const result=X.claimCharter(round,row.ticket,tier);assert.deepEqual(result.reward,t.stages[tier-1].reward);row.ticket=result.ticket;assert.throws(()=>X.claimCharter(round,row.ticket,tier),/CHARTER_REWARD_UNAVAILABLE/);}}
  assert.throws(()=>X.reportCharter(round,rows[0].ticket,rows[0].active,{...member(),joinedRevision:999}),/CHARTER_MEMBERSHIP_CHANGED/);
  const bad=clone(round);bad.tiers=[1,5,0];assert.throws(()=>X.checkRound(bad,tag,week),/CHARTER_ROUND_INTEGRITY/);
 }
 console.log('PASS alliance charters: all five routes, 15 stages, exact Monday/window cutoffs, two-component requirements, distinct contributors, adaptive targets, single claims');
 // Membership generation is stable for existing members and changes even on same-time rejoin.
 const ids=['a'.repeat(64),'b'.repeat(64)];let guild=G.transition(undefined,ids[0],{tag:null},undefined,{type:'CREATE',tag,revision:0,target:null,mode:'OPEN'},clock).guild;
 guild=G.transition(guild,ids[1],{tag:null},undefined,{type:'JOIN',tag,revision:guild.revision,target:null,mode:null},clock).guild;
 const original=X.membershipEpoch(guild.members[1]);guild=G.transition(guild,ids[1],{tag},undefined,{type:'LEAVE',tag,revision:guild.revision,target:null,mode:null},clock).guild;
 guild=G.transition(guild,ids[1],{tag:null},undefined,{type:'JOIN',tag,revision:guild.revision,target:null,mode:null},clock).guild;
 assert.notEqual(X.membershipEpoch(guild.members[1]),original);
 console.log('PASS alliance charters: membership generation invalidates same-millisecond leave/rejoin; legacy members supported');
 // Pure and offline engine count parity using actual build, not a synthetic progress message.
 let state=rich();state.buildings.FARM_1=1;const window=X.openCharter(tag,week,route,clock,2,member(),30,100,10,100);state.activities.allianceCharter=X.enrollCharter(state,window,member(),clock).active;
 const a={type:'UPGRADE_BUILDING',building:'FARM_1'},op='charter-build-test';let work=E.applyAction(state,a,op,clock);assert.equal(work.activities.allianceCharter.achieved,0);
 const end=work.jobs[0].endsAtMs;const vm=require('node:vm'),ctx=vm.createContext({});vm.runInContext(fs.readFileSync('../../app/src/main/assets/btt/strategy.js','utf8'),ctx);
 const off=JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method:'sync',state:work,revision:work.revision,now:end+1}))));
 assert(off.ok,JSON.stringify(off));const done=E.settle(work,end+1);assert.equal(done.activities.allianceCharter.progress.build,1);assert.deepEqual(off.result.state.activities.allianceCharter,done.activities.allianceCharter);
 for(const mutate of [x=>x.activities.allianceCharter.progress.build=100,x=>x.activities.allianceCharter.achieved=3,x=>x.activities.allianceCharter.joinedAtMs=X.charterStart(week+1),x=>x.activities.allianceCharter.epoch='fake']){const bad=clone(done);mutate(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);}
 const merit=rich();for(const t of X.ALLIANCE_CHARTERS){for(const [k,n] of Object.entries(t.stages[2].requires))A.count(merit.activities,k,n,clock);for(let tier=1;tier<=3;tier++)X.markCharterHonor(merit.activities,t.id,tier);}assert.deepEqual(X.charterHonors(merit.activities),{claims:15,finished:5,breadth:5});assert(require('../lib/court').titleView(merit).entries.filter(e=>e.metric.startsWith('PACT_')).every(e=>e.unlocked));assertPlayerIntegrity(merit);const tamper=clone(merit);tamper.activities.charterHonors.routes[route].claims=10000000;assert.throws(()=>assertPlayerIntegrity(tamper),/STATE_INTEGRITY_FAILED/);
 console.log('PASS alliance charters: verified completion, offline bundle parity, malformed progress rejected');
 // Actual server callables: no bundle-only or manually awarded points in this path.
 const users=['a','b','c','outsider'];for(const u of users){await call(u,'syncState');await call(u,'joinWorld');}
 await joinGuild('a','CREATE',tag,0,'OPEN');await joinGuild('b','JOIN',tag,1);await joinGuild('c','JOIN',tag,2);
 let ba=await board('a'),bb=await board('b');assert.equal(ba.current,null);assert.equal(ba.templates.length,5);assert.equal(ba.projectLevel,1);
 const blocked=cmdOpen(bb,route);await assert.rejects(charter('b',bb,blocked),err('CHARTER_FORBIDDEN'));
 await assert.rejects(charter('a',ba,cmdOpen(ba,X.ALLIANCE_CHARTERS[2].id)),err('CHARTER_LOCKED'));
 const req={operationId:randomUUID(),expectedRevision:ba.playerRevision,command:cmdOpen(ba,route)};
 const docsBefore=clone([...docs]);const preview=await call('a','previewAllianceCharter',{expectedRevision:req.expectedRevision,command:req.command});assert.equal(preview.balanceDelta.gold,0);assert.deepEqual([...docs],docsBefore);
 const results=await Promise.all([call('a','allianceCharterAction',req),call('a','allianceCharterAction',req)]);assert.equal(results.filter(r=>r.replayed).length,1);
 await assert.rejects(charter('a',await board('a'),cmdOpen(await board('a'),route)),err('CHARTER_ALREADY_OPEN'));
 assert.equal((await board('outsider')).current,null);assert.equal((await board('outsider')).history.length,0);
 for(const u of ['a','b','c']){let b=await board(u);await charter(u,b,cmdEnroll(b,route));b=await board(u);assert.equal(b.ownWeek,tag);assert.equal(b.canEnroll,false);await assert.rejects(charter(u,b,cmdEnroll(b,route)),err('CHARTER_ALREADY_ENROLLED'));let s=await call(u,'syncState');s=await game(u,s,{type:'UPGRADE_BUILDING',building:'CASTLE'});}
 assert.equal((await board('a')).current.participants,3);
 clock+=3*H;
 for(const u of ['a','b','c']){let s=await call(u,'syncState');s=await game(u,s,{type:'COLLECT'});assert.equal(s.state.activities.allianceCharter.achieved,1);}
 ba=await board('a');assert.equal(ba.active.reported,0);assert(ba.active.canReport);
 await charter('a',ba,{type:'REPORT',week});ba=await board('a');
 await assert.rejects(charter('a',ba,{type:'CLAIM',week,tier:1}),err('CHARTER_REWARD_UNAVAILABLE'));
 bb=await board('b');await charter('b',bb,{type:'REPORT',week});
 assert.deepEqual((await board('a')).current.tiers,[2,0,0]);assert.equal((await board('a')).prestige.stages,1);assert.equal((await board('a')).prestige.revision,1);assert.equal((await board('a')).current.stages[0].canClaim,true);
 await assert.rejects(charter('a',await board('a'),{type:'REPORT',week,score:3}),err('CHARTER_INVALID_COMMAND'));
 console.log('PASS alliance charter API: authenticated staff, project gate, zero-write preview, duplicate opening replay, three genuine cities and collective thresholds');
 // A departed member may claim earned rewards, never add progress or enroll in another alliance in the same week.
 await joinGuild('b','LEAVE',tag,3);await joinGuild('b','CREATE','PACTB',0,'OPEN');
 bb=await board('b');assert.equal(bb.membership,'PACTB');assert.equal(bb.ownWeek,tag);assert.equal(bb.history[0].stages[0].canClaim,true);assert(!bb.active.canReport);
 await assert.rejects(charter('b',bb,{type:'REPORT',week}),err('CHARTER_MEMBERSHIP_CHANGED'));
 await charter('b',bb,cmdOpen(bb,route));bb=await board('b');await assert.rejects(charter('b',bb,cmdEnroll(bb,route)),err('CHARTER_ALREADY_ENROLLED'));
 const claim={operationId:randomUUID(),expectedRevision:bb.playerRevision,command:{type:'CLAIM',week,tier:1}};
 const oldGold=(await call('b','syncState')).state.resources.gold;const out=await journaled(call,'b','allianceCharterAction',claim,docs);assert.equal(out.state.resources.gold,oldGold+X.ALLIANCE_CHARTERS[0].stages[0].reward.resources.gold);
 assert((await call('b','allianceCharterAction',claim)).replayed);bb=await board('b');assert.equal(bb.history[0].stages[0].claimed,true);assert.equal(bb.honors.claims,1);await assert.rejects(charter('b',bb,{type:'CLAIM',week,tier:1}),err('CHARTER_REWARD_UNAVAILABLE'));
 await assert.rejects(charter('outsider',await board('outsider'),{type:'CLAIM',week,tier:1}),err('CHARTER_NOT_ENROLLED'));
 console.log('PASS alliance charter API: cross-alliance enrollment denied, former member reward preserved, payout replay safe, outsider privacy');
 // New weekly enrollment must report old unreported progress in the same membership atomically.
 clock=X.charterStart(week+1)+1000;
 ba=await board('a');await charter('a',ba,cmdOpen(ba,route));
 let bc=await board('c');assert.equal(bc.active.reported,0);await charter('c',bc,cmdEnroll(bc,route));
 assert.equal(docs.get(rp(tag,week)).tiers[0],3);assert.equal((await board('c')).prestige.stages,1);assert.equal(docs.get(tp('c',week)).reported,1);assert.equal((await board('c')).active.week,week+1);
 // Long-lived tickets: nine further weeks, pagination with old claim preserved.
 for(let i=2;i<=10;i++){clock=X.charterStart(week+i)+1000;ba=await board('a');await charter('a',ba,cmdOpen(ba,route));bc=await board('c');await charter('c',bc,cmdEnroll(bc,route));}
 const page1=await board('c');assert.equal(page1.history.length,8);assert(page1.nextCursor);const page2=await board('c',page1.nextCursor);assert.equal(page2.history.length,3);assert.equal(page2.nextCursor,null);assert.equal(page1.history[0].week,week);assert.equal(page1.history[0].stages[0].canClaim,true);
 let claimOld=await charter('c',page2,{type:'CLAIM',week,tier:1});assert(claimOld.state.treasuryLedger.some(e=>e.kind==='ALLIANCE_CHARTER'));assert.equal(X.charterHonors(claimOld.state.activities).claims,1);
 console.log('PASS alliance charter API: atomic old-week report, 11 persistent tickets, bounded pagination, late reward and treasury integration');
 // Deliberately corrupt a shared document and verify that access fails closed.
 const bad=clone(docs.get(rp(tag,week)));bad.tiers=[0,8,0];docs.set(rp(tag,week),bad);
 await assert.rejects(board('c'),err('CHARTER_ROUND_INTEGRITY'));await assert.rejects(call(undefined,'getAllianceCharters',{after:null}),err('AUTH_REQUIRED'));
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(board('a'),err('DEMO_ONLY'));process.env.FUNCTIONS_EMULATOR='true';
 console.log('PASS alliance charter API: corrupt aggregate, authentication and emulator-only gate');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
