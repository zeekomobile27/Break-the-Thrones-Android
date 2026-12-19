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
const O=require('../lib/occasions'),E=require('../lib/engine'),A=require('../lib/activities'),S=require('../lib/strategy'),C=require('../lib/court');
const H=3600000,DAY=24*H;const makeWindow=(template,startAtMs=clock)=>({template,startAtMs,endAtMs:startAtMs+2*DAY});
const id=O.windowId, enroll=w=>({type:'ENROLL_OCCASION',eventId:id(w)}), report=w=>({type:'REPORT_OCCASION',eventId:id(w)});
const reward=(template,tier,claimNumber)=>({type:'CLAIM_OCCASION',template,tier,claimNumber});
const rich=()=>{const s=initialState(clock);for(const k of Object.keys(s.buildings))s.buildings[k]=30;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.home={realm:w.REALM,x:500,y:500};return s;};
let serial=0;const op=()=> 'occasion-test-'+(++serial);
function progress(s,t,at){for(const [k,n] of Object.entries(t.stages[2].requires))A.count(s.activities,k,n,at);}
(async()=>{
 assert.equal(O.OCCASIONS.length,6);assert.equal(new Set(O.OCCASIONS.map(t=>t.id)).size,6);
 for(const t of O.OCCASIONS){assert.equal(t.stages.length,3);for(let i=1;i<3;i++)for(const [k,n] of Object.entries(t.stages[i].requires))assert(n>t.stages[i-1].requires[k]);}
 const start=clock,first=makeWindow(O.OCCASIONS[0].id),second=makeWindow(O.OCCASIONS[1].id,first.endAtMs);
 assert.equal(O.checkCalendar({version:1,revision:1,windows:[first,second]}).windows.length,2);
 for(const bad of [{version:1,revision:1,windows:[second,first]},{version:1,revision:1,windows:[first,{...second,startAtMs:first.endAtMs-1}]},{version:1,revision:1,windows:[{...first,template:'FAKE'}]},{version:1,revision:1,windows:[{...first,endAtMs:start+1}]},{version:1,revision:0,windows:[]},{version:1,revision:1,windows:[{...first,reward:1}]}])assert.throws(()=>O.checkCalendar(bad),/OCCASION_CALENDAR_INTEGRITY/);
 for(let t=0;t<20;t++) {const windows=O.defaultCalendar(t*72*H);assert.equal(windows.filter(w=>w.startAtMs<=t*72*H&&t*72*H<w.endAtMs).length,1);assert.equal(windows.filter(w=>w.startAtMs<=t*72*H+48*H&&t*72*H+48*H<w.endAtMs).length,0);}
 const defaultOpen=O.defaultCalendar(start).find(w=>w.startAtMs<=start&&start<w.endAtMs);
 const updated=O.nextCalendar(undefined,[],0,start);assert.deepEqual(updated.windows,defaultOpen?[defaultOpen]:[]);assert.throws(()=>O.nextCalendar(updated,[first],1,start),/OCCASION_CALENDAR_FUTURE_ONLY/);assert.throws(()=>O.nextCalendar(updated,[],0,start),/OCCASION_CALENDAR_CONFLICT/);
 console.log('PASS occasions: six versioned templates, 18 increasing dual requirements, default rotation and rest, validated bounded custom calendar');
 for(const t of O.OCCASIONS){
  const window=makeWindow(t.id),s=rich();const joined=E.applyAction(s,enroll(window),op(),clock,[window]);assert(!s.activities.occasions);assert.equal(joined.activities.occasions.active.achieved,0);
  progress(joined,t,clock-1);progress(joined,t,window.endAtMs);assert.equal(joined.activities.occasions.active.achieved,0);
  progress(joined,t,window.endAtMs-1);assert.equal(joined.activities.occasions.active.achieved,3);assertPlayerIntegrity(joined);
  assert.equal(C.courtRewards(joined,window.endAtMs).entries.filter(e=>e.group==='OCCASION').length,3);
  let settled=joined;for(let tier=1;tier<=3;tier++){
   const a=reward(t.id,tier,1),q=E.previewAction(settled,a,window.endAtMs+1);
   assert.deepEqual(q.balanceDelta,t.stages[tier-1].reward.resources);settled=E.applyAction(settled,a,op(),window.endAtMs+1);
   assert.throws(()=>E.applyAction(settled,a,op(),window.endAtMs+1),/OCCASION_REWARD_NOT_AVAILABLE/);
  }
  assert.equal(O.occasionView(settled,window.endAtMs+1,[]).available,0);
 }
 console.log('PASS occasions: all 18 reward stages, exact enrollment/closing cutoffs, fixed previews, treasury integration and no duplicate or expired claims');
 let s=rich();const l=O.OCCASIONS[0];for(let i=0;i<31;i++){let win=makeWindow(l.id,start+i*3*DAY);s=E.applyAction(s,enroll(win),op(),win.startAtMs,[win]);progress(s,l,win.startAtMs);}
 assert.equal(s.activities.occasions.history.length,10);assert.equal(O.occasionView(s,s.production.atMs,[]).available,93);assertPlayerIntegrity(s);assert.equal(O.occasionHonors(s.activities).completed,31);assert.equal(O.occasionHonors(s.activities).breadth,1);assert(C.titleView(s).entries.find(t=>t.id==='FESTIVAL_STEWARD').unlocked);assert(!C.titleView(s).entries.find(t=>t.id==='CROWN_DIPLOMAT').unlocked);
 const wrong=makeWindow(l.id,s.activities.occasions.active.startAtMs+DAY);assert.throws(()=>E.applyAction(s,enroll(wrong),op(),wrong.startAtMs,[wrong]),/OCCASION_ALREADY_ENROLLED/);
 for(const mutate of [x=>x.activities.occasions.claimed[l.id+':1']=32,x=>x.activities.occasions.earned[l.id+':3']=32,x=>x.activities.occasions.active.progress.build=0,x=>x.activities.occasions.history[0].joinedAtMs=0,x=>x.activities.occasions.active.id='fake',x=>x.activities.counts.collect=1]){
  const bad=clone(s);mutate(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);
 }
 let all=rich();for(const [i,t] of O.OCCASIONS.entries()){const win=makeWindow(t.id,start+i*3*DAY);all=E.applyAction(all,enroll(win),op(),win.startAtMs,[win]);progress(all,t,win.startAtMs);}assert.equal(O.occasionHonors(all.activities).breadth,6);assert(C.titleView(all).entries.find(t=>t.id==='CROWN_DIPLOMAT').unlocked);const crowned=E.applyAction(all,{type:'SET_ROYAL_TITLE',title:'CROWN_DIPLOMAT'},op(),all.production.atMs);assert.equal(C.titleView(crowned).selected,'CROWN_DIPLOMAT');assert.deepEqual(S.modifiers(crowned,crowned.production.atMs),S.modifiers(all,all.production.atMs));
 console.log('PASS occasions: 31 rotations, bounded archive, 93 enduring rewards, overlap/ordinal/forged-state rejection');
 // Actual completed construction and collection, with offline settlement crossing an event boundary.
 clock=Date.parse('2026-12-14T00:30:00Z');const win=makeWindow(l.id,clock),alice=rich();alice.buildings.FARM_1=1;
 let p=E.applyAction(alice,enroll(win),op(),clock,[win]);
 p=E.applyAction(p,{type:'UPGRADE_BUILDING',building:'FARM_1'},op(),clock);
 assert.equal(p.activities.occasions.active.progress.build,undefined);
 const ends=p.jobs[0].endsAtMs; p=E.settle(p,win.endAtMs+H);
 assert(ends<win.endAtMs);assert.equal(p.activities.occasions.active.progress.build,1);
 p=E.applyAction(p,{type:'COLLECT'},op(),win.endAtMs+H);assert.equal(p.activities.occasions.active.progress.collect,undefined);
 console.log('PASS occasions: real job completion timestamp survives late offline settlement; collection after closing excluded');
 // Exact local offline bundle parity from the default schedule.
 const vm=require('node:vm'),ctx=vm.createContext({});vm.runInContext(fs.readFileSync('../../app/src/main/assets/btt/strategy.js','utf8'),ctx);
 const local=rich(),def=O.defaultCalendar(clock).find(w=>w.startAtMs<=clock&&clock<w.endAtMs);
 if(!def){clock=Math.ceil(clock/(72*H))*72*H;}
 const active=O.defaultCalendar(clock).find(w=>w.startAtMs<=clock&&clock<w.endAtMs),a=enroll(active),operation=op(),base=rich();
 const offline=JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method:'execute',state:base,revision:base.revision,id:operation,action:a,now:clock}))));
 assert(offline.ok,JSON.stringify(offline));const direct=E.applyAction(base,a,operation,clock);assert.deepEqual(offline.result.state,direct);assert.deepEqual(offline.result.derived.royalEvents,S.derived(direct,clock).royalEvents);
 console.log('PASS occasions: offline WebView and native TypeScript reducer/canonical calendar parity');
 // Two authenticated cities, genuine server actions and atomic reports, calendar changes and replay.
 const basePath='demoRealms/'+w.REALM,calendarPath=basePath+'/configuration/royalOccasions';
 const testWindow=makeWindow(l.id,clock);docs.set(calendarPath,{version:1,revision:1,windows:[testWindow]});
 await call('a','syncState');await call('b','syncState');await call('outsider','syncState');
 const board=u=>call(u,'getRoyalEvents');
 const request={operationId:randomUUID(),expectedRevision:(await board('a')).playerRevision,action:enroll(testWindow)};
 const before=clone([...docs]);const quote=await call('a','previewGameAction',{expectedRevision:request.expectedRevision,action:request.action});assert.equal(quote.balanceDelta.gold,0);assert.deepEqual([...docs],before);
 const results=await Promise.all([call('a','gameAction',request),call('a','gameAction',request)]);assert.equal(results.filter(r=>r.replayed).length,1);
 let b=await call('b','syncState');b=await game('b',b,enroll(testWindow));assert.equal((await board('a')).aggregate[0].participants,2);
 assert.equal((await board('outsider')).active,null);assert.equal((await board('outsider')).recorded,null);
 await assert.rejects(game('outsider',await call('outsider','syncState'),report(testWindow)),err('OCCASION_NOT_ENROLLED'));
 assert.equal(Object.hasOwn((await board('outsider')).aggregate[0],'members'),false);
 for(const u of ['a','b']){
  let state=await call(u,'syncState');state=await game(u,state,{type:'UPGRADE_BUILDING',building:'CASTLE'});
  assert(state.state.jobs.length>0);
 }
 clock+=3*H;
 for(const u of ['a','b']){
  let state=await call(u,'syncState');state=await game(u,state,{type:'COLLECT'});
  assert.equal(state.state.activities.occasions.active.achieved,1);
  assert.equal((await board(u)).recorded,0);
  state=await game(u,state,report(testWindow));
  state=await game(u,state,report(testWindow));assert.equal((await board(u)).recorded,1);
 }
 const publicBoard=await board('outsider');assert.equal(publicBoard.aggregate[0].participants,2);assert.deepEqual(publicBoard.aggregate[0].tiers,[2,0,0]);assert.equal(publicBoard.aggregate[0].milestones[0].reached,true);
 // Enrolling in the next event atomically flushes any unreported old progress.
 let late=await call('outsider','syncState');late=await game('outsider',late,enroll(testWindow));
 late=await game('outsider',late,{type:'UPGRADE_BUILDING',building:'CASTLE'});clock+=3*H;
 late=await call('outsider','syncState');late=await game('outsider',late,{type:'COLLECT'});
 assert.equal(late.state.activities.occasions.active.achieved,1);assert.equal((await board('outsider')).recorded,0);
 const oldWindow=testWindow,next=makeWindow(O.OCCASIONS[1].id,oldWindow.endAtMs);
 docs.set(calendarPath,{version:1,revision:2,windows:[next]});
 const oldBoard=await board('a');assert.equal(oldBoard.active.id,id(oldWindow));assert.equal(oldBoard.aggregate[0].id,id(oldWindow));
 clock=next.startAtMs;let aa=await call('a','syncState');aa=await game('a',aa,enroll(next));assert.equal(aa.state.activities.occasions.history[0].id,id(oldWindow));assert.equal(aa.state.activities.occasions.active.id,id(next));
 late=await call('outsider','syncState');late=await game('outsider',late,enroll(next));assert.equal(docs.get(basePath+'/royalOccasions/'+id(oldWindow)).tiers[0],3);assert.equal(late.state.activities.occasions.history[0].achieved,1);
 const pub=clone(docs.get(basePath+'/royalOccasions/'+id(next)));const invalid=clone(pub);invalid.tiers=[0,2,0];assert.throws(()=>O.checkPublic(invalid,next),/OCCASION_PUBLIC_INTEGRITY/);
 aa=await game('a',aa,reward(l.id,1,1));await assert.rejects(game('a',aa,reward(l.id,1,1)),err('OCCASION_REWARD_NOT_AVAILABLE'));
 await assert.rejects(game('a',aa,{...report(next),achieved:3}),err('INVALID_ACTION_FIELDS'));
 await assert.rejects(call(undefined,'getRoyalEvents'),err('AUTH_REQUIRED'));
 const bad=clone(docs.get('demoPlayers/a'));bad.activities.occasions.mode='PERSONAL';docs.set('demoPlayers/a',bad);await assert.rejects(board('a'),err('STATE_INTEGRITY_FAILED'));
 console.log('PASS occasions API: configured calendar, preview immutable, same receipt replay, two distinct members, real completions, public milestones, no forged reports, independent rewards and shared mode isolation');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
