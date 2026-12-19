// Serialized transaction double: exercises actual admin and player handlers, not a live Firestore engine.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let failQueryPath=null;
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 if(p===failQueryPath)throw Error('TEST_QUERY_DOWN');assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const loader=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp(){}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};return loader.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);}finally{Module._load=loader;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});const originalNow=Date.now;Date.now=()=>clock;
const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const sync=uid=>call(uid,'syncState');
const root='demoRealms/demo-realm-1',root2='demoRealms/demo-realm-2',palacePath=root+'/governance/palace',courtPath=root+'/governance/royalCourt',calendarPath=root+'/configuration/royalOccasions',player=u=>'demoPlayers/'+u;
const M=require('../lib/maintenance'),C=require('../lib/contentCalendar'),O=require('../lib/occasions'),S=api.internalScheduledMaintenance,A=api.internalContentAdmin;
const laneBase='demoRealms/demo-operations/maintenanceLanes/';
const roleEnv=JSON.stringify({'issuer-a':'ISSUER','reviewer-b':'REVIEWER','auditor-c':'AUDITOR'});
process.env.BTT_DEMO_CONTENT_ROLES=roleEnv;
const H=3600000,D=24*H,realm='demo-realm-1',l=M.LANES[0];
const req=(start,template='HARVEST_FAIR_V1')=>[{template,startAtMs:start,endAtMs:start+2*D}];
(async()=>{
 const begin=clock;
 const s=M.readLane(l,undefined),token=randomUUID(),c=M.claimLane(l,s,token,clock);
 assert(c&&c.epoch===1);assert.equal(M.claimLane(l,c,randomUUID(),clock),null);
 assert.equal(M.finishLane(l,c,1,randomUUID(),clock+1,{},8),null);
 const expired=clock+M.LEASE_MS;
 assert.equal(M.finishLane(l,c,1,token,expired,{},8),null);
 const replacement=M.claimLane(l,c,randomUUID(),expired);
 assert.equal(replacement.recoveries,1);assert.equal(replacement.epoch,2);
 assert.equal(M.finishLane(l,replacement,1,token,expired+1,{},8),null);
 let done=M.finishLane(l,replacement,2,replacement.lease.token,expired+1,{examined:8,failed:1},8);
 assert.equal(done.lastFailure,'WORKER_PARTIAL_FAILURE');assert.equal(done.nextAtMs,expired+5001);assert.equal(done.lastSuccessAtMs,null);
 const retry=M.claimLane(l,done,randomUUID(),done.nextAtMs);
 done=M.finishLane(l,retry,3,retry.lease.token,done.nextAtMs+1,{examined:8,failed:0},8);
 assert.equal(done.failures,0);assert.equal(done.nextAtMs-done.lastSuccessAtMs,5000);
 assert.throws(()=>M.readLane(l,{...done,epoch:-1}),err('MAINTENANCE_STATE_INTEGRITY'));
 assert.equal((await S.maintenanceHealth()).lanes.length,19);
 await assert.rejects(S.runMaintenanceTick(5,1),err('MAINTENANCE_INVALID_LIMIT'));
 // Existing worker grouping is now separately supervised. 19 due lanes exactly once.
 const all=await Promise.all(Array.from({length:6},()=>S.runMaintenanceTick(4,2)));
 const results=all.flatMap(x=>x.results);
 assert.equal(results.length,19);assert.equal(new Set(results.map(x=>x.id)).size,19);assert(results.every(x=>x.status==='OK'));
 assert.equal((await S.runMaintenanceTick()).results.length,0);
 // A bad city lane must not stop other kingdoms or other worker types.
 clock+=30001;failQueryPath=root+'/cityMarchDeadlines';
 const group=await Promise.all(Array.from({length:5},()=>S.runMaintenanceTick()));
 const retryResult=group.flatMap(x=>x.results).find(x=>x.id===realm+'-CITY');
 assert.equal(retryResult.status,'RETRY');assert.equal(docs.get(laneBase+retryResult.id).lastFailure,'WORKER_EXCEPTION');
 assert(group.flatMap(x=>x.results).some(x=>x.id===realm+'-PERSONAL'&&x.status==='OK'));
 failQueryPath=null;clock+=5001;
 const recovered=(await S.runMaintenanceTick()).results.find(x=>x.id===retryResult.id);
 assert.equal(recovered.status,'OK');
 // Simulated process crash, stale owner and corrupt checkpoint are isolated.
 const old=docs.get(laneBase+l.id),claim=M.claimLane(l,{...old,nextAtMs:clock},randomUUID(),clock);docs.set(laneBase+l.id,claim);
 const corrupted=M.LANES[1];docs.set(laneBase+corrupted.id,{garbage:true});
 clock+=M.LEASE_MS+1;
 const many=await Promise.all(Array.from({length:6},()=>S.runMaintenanceTick()));
 assert(many.every(x=>x.invalid.includes(corrupted.id)));
 const recoveredLane=docs.get(laneBase+l.id);assert.equal(recoveredLane.recoveries,old.recoveries+1);
 assert.equal(recoveredLane.epoch,claim.epoch+1);
 assert.equal((await S.maintenanceHealth()).lanes.find(x=>x.id===corrupted.id).status,'INTEGRITY_ERROR');
 assert(!(await S.maintenanceHealth()).lanes.some(x=>x.lease?.token));
 process.env.FIRESTORE_EMULATOR_HOST='remote.invalid:8080';await assert.rejects(S.runMaintenanceTick(),err('MAINTENANCE_LOCAL_ONLY'));process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';
 console.log('PASS BTT_MAINTENANCE72: 19 lanes, disjoint ownership, bounded fairness, backoff, crash recovery, stale completion fencing, integrity isolation');
 // Actual calendar read path + transactional draft/review.
 clock=begin+4*D;
 const frozen={template:'BUILDERS_CONGRESS_V1',startAtMs:clock-2*H,endAtMs:clock+46*H};
 const near={template:'CARAVAN_FAIR_V1',startAtMs:clock+46*H,endAtMs:clock+94*H};
 // Use a currently open event ending shortly and a near-term future event.
 frozen.startAtMs=clock-40*H;frozen.endAtMs=clock+8*H;near.startAtMs=clock+10*H;near.endAtMs=clock+58*H;
 const existing={version:1,revision:1,windows:[frozen,near]};
 docs.set(calendarPath,existing);await sync('calendar-a');
 const input=req(clock+4*D),id='reviewed-calendar-72-a',id2='reviewed-calendar-72-b';
 await assert.rejects(A.draftCalendar('reviewer-b',realm,id,1,input),err('COMPENSATION_ADMIN_FORBIDDEN'));
 await assert.rejects(A.draftCalendar('issuer-a',realm,id,0,input),err('CONTENT_REVISION_CONFLICT'));
 await assert.rejects(A.draftCalendar('issuer-a',realm,id,1,req(clock+H)),err('CONTENT_NOTICE_OR_HORIZON'));
 const plan=await Promise.all(Array.from({length:5},()=>A.draftCalendar('issuer-a',realm,id,1,input)));
 assert.equal(plan.filter(x=>!x.replayed).length,1);assert.deepEqual(plan[0].draft.preview.windows,[frozen,near,...input]);
 assert.equal(docs.get(calendarPath).revision,1);
 await A.draftCalendar('issuer-a',realm,id2,1,req(clock+6*D));
 await assert.rejects(A.draftCalendar('issuer-a',realm,id,1,req(clock+5*D)),err('CONTENT_ID_REUSED'));
 process.env.BTT_DEMO_CONTENT_ROLES=JSON.stringify({...JSON.parse(roleEnv),'issuer-a':'REVIEWER'});
 await assert.rejects(A.approveCalendar('issuer-a',realm,id),err('CONTENT_SEPARATION_REQUIRED'));
 process.env.BTT_DEMO_CONTENT_ROLES=roleEnv;
 const published=await Promise.all(Array.from({length:5},()=>A.approveCalendar('reviewer-b',realm,id)));
 assert.equal(published.filter(x=>!x.replayed).length,1);assert.equal(docs.get(calendarPath).revision,2);
 await assert.rejects(A.approveCalendar('reviewer-b',realm,id2),err('CONTENT_REVISION_CONFLICT'));
 const view=await call('calendar-a','getRoyalEvents');assert.equal(view.calendarRevision,2);assert(view.windows.some(x=>x.id===O.windowId(frozen)));assert(view.windows.some(x=>x.id===O.windowId(input[0])));
 assert.equal(view.calendarCoverageUntilMs,input[0].endAtMs);
 assert.equal((await S.maintenanceHealth()).content.find(x=>x.realm===realm).status,'COVERAGE_ENDING');
 const audit=await A.inspectCalendar('auditor-c',realm,id);assert.equal(audit.publication.reviewer,'reviewer-b');assert.equal(audit.activeRevision,2);
 const other=await A.draftCalendar('issuer-a','demo-realm-2','other-calendar-72-1',0,req(clock+8*D));assert.equal(other.draft.preview.revision,1);assert.equal(docs.get(root2+'/configuration/royalOccasions'),undefined);
 const delayed=C.newCalendarDraft('delayed-calendar-72',realm,'issuer-a',2,req(clock+8*D),clock,docs.get(calendarPath));
 assert.throws(()=>C.publishCalendar(delayed,'reviewer-b',clock+D,docs.get(calendarPath)),err('CONTENT_DRAFT_EXPIRED'));
 assert.throws(()=>C.publishCalendar(delayed,'reviewer-b',clock+9*H,docs.get(calendarPath)),err('CONTENT_PREVIEW_CHANGED'));
 const patron={window:{template:'HARVEST_FAIR_V1',startAtMs:clock+4*D,endAtMs:clock+6*D}};
 assert.throws(()=>C.planCalendar(existing,input,1,clock,patron),err('CONTENT_PATRONAGE_PROTECTED'));
 clock=input[0].endAtMs;assert.equal((await S.maintenanceHealth()).content.find(x=>x.realm===realm).status,'COVERAGE_EXPIRED');
 assert(!Object.keys(api).some(k=>['draftCalendar','approveCalendar','runMaintenanceTick','maintenanceHealth'].includes(k)));
 console.log('PASS BTT_CONTENT72: independent review, freeze window, sponsorship protection, stale revisions, immutable publication, isolated realm, live calendar endpoint');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
