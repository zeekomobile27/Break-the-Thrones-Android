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
const C=require('../lib/compensations'),A=api.internalCompensationAdmin,K=require('../lib/kingdoms');
const roleEnv=JSON.stringify({'issuer-a':'ISSUER','reviewer-b':'REVIEWER','auditor-c':'AUDITOR','issuer-d':'ISSUER'});
process.env.BTT_DEMO_COMPENSATION_ROLES=roleEnv;
const basePath='demoRealms/demo-operations/compensationCampaigns/',indexPath='demoRealms/demo-operations/administration/activeCompensations';
const spec=(scope,realm=null,targetUid=null,reward={resources:{wheat:700,iron:300,gold:100},items:{SPEED_BUILD_15M:2}},delayMs=0,durationMs=600000)=>({scope,realm,targetUid,reason:'MAINTENANCE',reward,delayMs,durationMs});
const create=(id,s,actor='issuer-a')=>A.createCompensationDraft(actor,id,s);
const approve=(id,revision=0)=>A.reviewCompensation('reviewer-b',id,'APPROVE',revision);
const revoke=(id,revision=1)=>A.reviewCompensation('reviewer-b',id,'REVOKE',revision);
const list=u=>call(u,'getCompensations'),claim=(u,id,revision=docs.get(player(u)).revision)=>call(u,'claimCompensation',{campaignId:id,expectedRevision:revision});
const raw=u=>docs.get(player(u)),recdoc=(u,id)=>player(u)+'/compensationReceipts/'+id;
const ids={personal:'individual-case-71',all:'general-case-71-v1',realm:'kingdom-case-71-v1',later:'scheduled-case-71-v1',limit:'overflow-case-71-v1'};
(async()=>{
 clock=Date.parse('2026-12-21T01:00:00Z');
 // Fixture accounts receive real shared-engine registration and world allocation.
 for(const u of ['a','b','traveller','incoming']){
  if(u==='incoming'){
   const f=initialState(clock-1000);f.kingdom={id:'demo-realm-2',freeUsed:false,assignedAtMs:clock-1000,lastTransferAtMs:null,lastRelocateAtMs:null};for(const k of Object.keys(f.buildings))f.buildings[k]=5;docs.set(player(u),f);
  }
  await sync(u);
  if(u==='traveller'){const f=clone(raw(u));for(const k of Object.keys(f.buildings))f.buildings[k]=5;docs.set(player(u),f);await sync(u);}
  await call(u,'joinWorld');
 }
 await assert.rejects(create(ids.personal,spec('PLAYER',null,'a'),'reviewer-b'),err('COMPENSATION_ADMIN_FORBIDDEN'));
 await assert.rejects(create(ids.personal,spec('PLAYER',null,'missing')),err('COMPENSATION_TARGET_UNKNOWN'));
 await assert.rejects(create(ids.personal,spec('PLAYER',null,'a',{resources:{wheat:-1,iron:0,gold:0},items:{}})),err('COMPENSATION_INVALID_SPEC'));
 await assert.rejects(create(ids.personal,spec('PLAYER',null,'a',{resources:{wheat:1,iron:0,gold:0},items:{UNKNOWN:1}})),err('COMPENSATION_INVALID_SPEC'));
 const first=await Promise.all(Array.from({length:10},()=>create(ids.personal,spec('PLAYER',null,'a'))));
 assert.equal(first.filter(x=>!x.replayed).length,1);
 await assert.rejects(create(ids.personal,spec('PLAYER',null,'b')),err('COMPENSATION_ID_REUSED'));
 assert.equal((await list('a')).available.length,0);
 await assert.rejects(A.reviewCompensation('issuer-a',ids.personal,'APPROVE',0),err('COMPENSATION_ADMIN_FORBIDDEN'));
 process.env.BTT_DEMO_COMPENSATION_ROLES=JSON.stringify({...JSON.parse(roleEnv),'issuer-a':'REVIEWER'});
 await assert.rejects(A.reviewCompensation('issuer-a',ids.personal,'APPROVE',0),err('COMPENSATION_SEPARATION_REQUIRED'));
 process.env.BTT_DEMO_COMPENSATION_ROLES=roleEnv;
 const reviewed=await Promise.all(Array.from({length:10},()=>approve(ids.personal)));
 assert.equal(reviewed.filter(x=>!x.replayed).length,1);
 assert.equal((await list('a')).unclaimed,1);assert.equal((await list('b')).available.length,0);
 assert(!JSON.stringify(await list('a')).includes('issuer-a'));
 assert(!JSON.stringify(await list('a')).includes('targetUid'));
 console.log('PASS 71 administration: bounded catalog, strict target and scope, two roles, immutable ID/spec, 20 concurrent draft/review calls, no private admin data in player view');
 // Exact one-time virtual grant, with permanent receipt and audit, without counting as gameplay.
 const before=clone(raw('a')),priorRealm=clone(docs.get(root)),revision=before.revision,expected=spec('PLAYER',null,'a').reward;
 const attempts=await Promise.all(Array.from({length:20},()=>claim('a',ids.personal,revision)));
 assert.equal(attempts.filter(x=>!x.replayed).length,1);
 const after=raw('a'),receipt=attempts[0].receipt;
 for(const k of ['wheat','iron','gold'])assert.equal(after.resources[k]-before.resources[k],expected.resources[k]);
 assert.equal(after.inventory.SPEED_BUILD_15M-before.inventory.SPEED_BUILD_15M,2);
 assert.equal(after.revision,revision+1);assert.deepEqual(after.activities,before.activities);assert.deepEqual(after.jobs,before.jobs);
 assert.deepEqual(docs.get(root),priorRealm);assert.equal(after.treasuryLedger.filter(x=>x.kind==='COMPENSATION').length,1);
 assert.deepEqual(docs.get(recdoc('a',ids.personal)),receipt);assert.deepEqual(docs.get(basePath+ids.personal+'/redemptions/'+receipt.id),receipt);
 assert.equal((await list('a')).available[0].phase,'CLAIMED');assert.equal((await list('a')).history.length,1);
 const mail=await call('a','getRoyalDispatches');const m=mail.messages.find(m=>m.category==='COMPENSATION');assert.deepEqual(m.resourceChange,expected.resources);
 await call('a','royalDispatchAction',{id:m.id,status:'READ',revision:mail.revision});assert.equal((await call('a','getRoyalDispatches')).unread,0);
 await assert.rejects(claim('b',ids.personal),err('COMPENSATION_NOT_AVAILABLE'));
 await assert.rejects(call('a','claimCompensation',{campaignId:ids.personal,expectedRevision:revision,reward:expected}),err('INVALID_FIELDS'));
 await assert.rejects(call(null,'getCompensations'),err('AUTH_REQUIRED'));
 const page=await A.compensationAuditPage('auditor-c',ids.personal,null,1);
 assert.equal(page.count,1);assert.equal(page.rows[0].id,receipt.id);assert.deepEqual(page.totals,expected);assert.equal((await A.compensationAuditPage('auditor-c',ids.personal,page.nextAfter,1)).count,0);
 await revoke(ids.personal);assert.equal((await list('a')).available.length,0);assert((await claim('a',ids.personal,revision)).replayed);
 assert.equal(raw('a').revision,revision+1);
 console.log('PASS 71 receipt atomicity: 20 concurrent redemptions, exact amounts, private history/mail, audit pagination, no score or repeated grant after revocation');
 // Frozen collective cohort: existing accounts only; realm as of approval, even after a move.
 await create(ids.all,spec('ALL'));await approve(ids.all);
 await create(ids.realm,spec('KINGDOM','demo-realm-1'));await approve(ids.realm);
 assert.equal((await list('incoming')).available.some(x=>x.id===ids.realm),false);
 clock+=1000;
 await game('traveller',await sync('traveller'),{type:'TRANSFER_KINGDOM',destination:'demo-realm-2'});
 await game('incoming',await sync('incoming'),{type:'TRANSFER_KINGDOM',destination:'demo-realm-1'});
 assert.equal(K.residenceId(raw('traveller')),'demo-realm-2');assert.equal(K.residenceId(raw('incoming')),'demo-realm-1');
 assert((await list('traveller')).available.some(x=>x.id===ids.realm));
 assert(!(await list('incoming')).available.some(x=>x.id===ids.realm));
 await claim('traveller',ids.realm);await assert.rejects(claim('incoming',ids.realm),err('COMPENSATION_NOT_AVAILABLE'));
 await sync('newcomer');assert.equal((await list('newcomer')).available.length,0);
 await assert.rejects(claim('newcomer',ids.all),err('COMPENSATION_NOT_AVAILABLE'));
 await claim('incoming',ids.all);assert((await claim('incoming',ids.all)).replayed);
 const transferPath=[...docs.keys()].find(k=>k.startsWith(player('traveller')+'/kingdomTransfers/'));
 const archived=clone(docs.get(transferPath));docs.set(transferPath,{...archived,from:'demo-realm-2'});
 await assert.rejects(list('traveller'),err('COMPENSATION_RESIDENCE_HISTORY'));docs.set(transferPath,archived);
 console.log('PASS 71 frozen collective eligibility: genuine transfers out and in, new account excluded, global portable grant, corrupt residence history fails closed');
 // Window/overflow/revision races: no receipt unless every amount fits.
 await create(ids.later,spec('PLAYER',null,'b',undefined,60000,60000));await approve(ids.later);
 assert.equal((await list('b')).available.find(x=>x.id===ids.later).phase,'SCHEDULED');await assert.rejects(claim('b',ids.later),err('COMPENSATION_NOT_AVAILABLE'));
 clock+=60000;await claim('b',ids.later);const rev=raw('b').revision;clock+=60000;assert((await claim('b',ids.later,0)).replayed);assert.equal(raw('b').revision,rev);
 await create(ids.limit,spec('PLAYER',null,'b'));await approve(ids.limit);
 const full=clone(raw('b'));full.resources.wheat=1e12;docs.set(player('b'),full);const allBefore=clone([...docs]);
 await assert.rejects(claim('b',ids.limit),err('BALANCE_LIMIT'));assert.deepEqual([...docs],allBefore);
 full.resources.wheat-=1000;full.inventory.SPEED_BUILD_15M=Number.MAX_SAFE_INTEGER;docs.set(player('b'),full);const over=clone([...docs]);
 await assert.rejects(claim('b',ids.limit),err('INVENTORY_LIMIT'));assert.deepEqual([...docs],over);
 full.inventory.SPEED_BUILD_15M=0;docs.set(player('b'),full);
 await assert.rejects(claim('b',ids.limit,full.revision-1),err('COMPENSATION_REVISION_CONFLICT','aborted'));
 await claim('b',ids.limit);assert.equal(raw('b').inventory.SPEED_BUILD_15M,2);
 console.log('PASS 71 time and capacity: future/expired boundaries, replay after expiry, resource and inventory overflow rollback, stale state rejected');
 // A due job must finish chronologically before a new gift is applied; a concurrent normal
 // revisioned action cannot spend against the same pre-grant state.
 const dueId='due-work-campaign-71',raceId='revision-race-71-v1';
 await create(dueId,spec('PLAYER',null,'b'));await approve(dueId);
 let started=await game('b',await sync('b'),{type:'RESEARCH',branch:'ECONOMY'});clock=started.state.jobs[0].endsAtMs;
 const unchanged=clone([...docs]);await assert.rejects(claim('b',dueId),err('COMPENSATION_SYNC_REQUIRED'));assert.deepEqual([...docs],unchanged);
 await sync('b');await claim('b',dueId);assert.equal(raw('b').research.ECONOMY,1);
 await create(raceId,spec('PLAYER',null,'b'));await approve(raceId);
 const funds=clone(raw('b'));funds.resources.wheat=100000;docs.set(player('b'),funds);const prev=clone(raw('b'));const outcomes=await Promise.allSettled([claim('b',raceId,prev.revision),game('b',{state:prev},{type:'COLLECT'})]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(outcomes.filter(x=>x.status==='rejected'&&x.reason.code==='aborted').length,1);
 if(!docs.has(recdoc('b',raceId)))await claim('b',raceId);
 console.log('PASS 71 chronology and revision: due work must settle before a new claim; simultaneous city command and grant cannot consume one revision twice');

 // Registry capacity and admin audit fail closed; no collection-wide unbounded reads.
 for(let i=0;i<20;i++){
  const id='capacity-campaign-'+String(i).padStart(3,'0');await create(id,spec('ALL'));
  const active=docs.get(indexPath).ids.filter(x=>x.endsAtMs>clock).length;
  if(active<C.COMPENSATION_RULES.maxActive)await approve(id);else{
   const snapshot=clone([...docs]);await assert.rejects(approve(id),err('COMPENSATION_CAPACITY'));assert.deepEqual([...docs],snapshot);break;
  }
 }
 const active=docs.get(indexPath);assert.equal(active.ids.length,16);assert.equal(new Set(active.ids.map(x=>x.id)).size,16);
 // A historical index can be drained naturally on subsequent review. No re-approval of old campaigns.
 clock+=700000;const pruned=await Promise.all(Array.from({length:10},()=>api.internalCompensationMaintenance.pruneCompensations()));
 assert.equal(pruned.reduce((n,x)=>n+x.expired,0),16);assert.equal(docs.get(indexPath).ids.length,0);
 assert(docs.has(basePath+ids.personal));assert(docs.has(recdoc('a',ids.personal)));
 const fresh='post-expiry-campaign-71';await create(fresh,spec('ALL'));await approve(fresh);assert.deepEqual(docs.get(indexPath).ids.map(x=>x.id),[fresh]);
 await assert.rejects(A.compensationAuditPage('issuer-a',ids.personal),err('COMPENSATION_ADMIN_FORBIDDEN'));
 const auditPath=basePath+ids.personal+'/redemptions/'+receipt.id;const good=clone(docs.get(auditPath));docs.set(auditPath,{...good,reward:{...good.reward,resources:{wheat:999,iron:300,gold:100}}});
 await assert.rejects(claim('a',ids.personal,0),err('COMPENSATION_INTEGRITY'));await assert.rejects(A.compensationAuditPage('auditor-c',ids.personal),err('COMPENSATION_INTEGRITY'));docs.set(auditPath,good);
 assert.equal(typeof api.createCompensationDraft,'undefined');assert.equal(typeof api.reviewCompensation,'undefined');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(create('production-attempt-71',spec('ALL')),err('DEMO_ONLY'));await assert.rejects(list('a'),err('DEMO_ONLY'));process.env.FUNCTIONS_EMULATOR='true';
 process.env.FIRESTORE_EMULATOR_HOST='unsafe-host';await assert.rejects(create('remote-attempt-71-v1',spec('ALL')),err('COMPENSATION_ADMIN_LOCAL_ONLY'));process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';
 console.log('PASS 71 campaign limits and audit: 16 active, expired index pruned, tampered audit denied, bounded query, sealed admin and production gate');
 // Receipt permanence independent of the bounded inbox: expire each campaign before the next one.
 const historyBefore=raw('b').revision,ancient=clone(docs.get(recdoc('b',ids.later)));
 for(let i=0;i<34;i++){
  const id='retention-claim-'+String(i).padStart(4,'0');
  await create(id,spec('PLAYER',null,'b',{resources:{wheat:1,iron:0,gold:0},items:{}},0,60000));await approve(id);await claim('b',id);clock+=60000;
 }
 assert.equal((await list('b')).history.length,32);assert(!(await list('b')).history.some(x=>x.campaignId===ids.later));
 assert.deepEqual((await claim('b',ids.later,0)).receipt,ancient);assert.equal(raw('b').revision,historyBefore+34);
 assert.equal(raw('b').treasuryLedger.filter(x=>x.kind==='COMPENSATION').length>=34,true);
 console.log('PASS 71 archival rights: 34 later grants, bounded 32-receipt history, old canonical receipt still prevents a second award after pruning');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
