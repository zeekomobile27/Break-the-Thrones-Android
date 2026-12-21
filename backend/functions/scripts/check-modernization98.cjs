// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let lastTrafficRead=0,queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>c.field!=='__name__'?a.data()[c.field]-b.data()[c.field]||a.id.localeCompare(b.id):a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 if(p.endsWith("/traffic"))lastTrafficRead=rows.length;queryReads+=rows.length;return {docs:rows,size:rows.length};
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
const sector=(uid,cx,cy,after=null)=>call(uid,'getSector',{cx,cy,after});
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const cellPath=(x,y)=>'demoRealms/demo-realm-1/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
const L=require('../lib/logistics'),E=require('../lib/engine');
const F=require('../lib/frontier'),M=require('../lib/military');
const root1='demoRealms/demo-realm-1',root2='demoRealms/demo-realm-2',root3='demoRealms/demo-realm-3';
const root=realm=>'demoRealms/'+realm;
const cp=(h)=>root(h.realm)+'/chunks/'+w.chunkKey(Math.floor(h.x/32),Math.floor(h.y/32))+'/cells/'+w.tileKey(h.x,h.y);
const player=uid=>'demoPlayers/'+uid;
const setCastle=async(uid,l)=>{const s=clone(docs.get(player(uid)));s.buildings.CASTLE=l;docs.set(player(uid),s);return call(uid,'syncState');};
const command=(uid,type,tag,revision,target=null,mode=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target,mode}});
const status=uid=>call(uid,'getKingdoms');
(async()=>{
 const S=require('../lib/strategy'),R=require('../lib/realm'),M=require('../lib/modernization'),D=require('../lib/personalDeadlines'),E=require('../lib/engine'),I=require('../lib/integrity');
 const u='modern-marshal',v='modern-other',sync=id=>call(id,'syncState');
 const roster={'INFANTRY:1':{available:120,wounded:22},'INFANTRY:3':{available:240,wounded:7},'INFANTRY:6':{available:60,wounded:0},'CAVALRY:2':{available:150,wounded:15},'CAVALRY:5':{available:75,wounded:5},'ARCHER:7':{available:80,wounded:0}};
 for(const id of [u,v]){
  await sync(id);await call(id,'joinWorld');const s=clone(docs.get(player(id)));
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;
  s.resources={wheat:10000000,iron:10000000,gold:10000000};s.research.TRAINING=4;s.troops=clone(roster);s.inventory.SPEED_PROMOTE_15M=1;s.inventory.SPEED_HEAL_15M=1;docs.set(player(id),s);
 }
 const start=await sync(u),view=start.derived.modernization,plan=view.readiness,raw=id=>docs.get(player(id));
 assert.equal(view.rows[0].targetTier,7);assert.equal(view.rows[0].nextTier.requiredNormal,22);assert.equal(view.rows[0].nextTier.requiredHazm,0);
 assert.equal(view.rows[0].totalAvailable,420);assert.equal(view.rows[1].totalAvailable,225);assert.equal(view.rows[2].totalAvailable,0);
 assert.equal(plan.promoteCount,645);assert.equal(plan.treatCount,49);assert(plan.trainCount>0);
 assert.equal(plan.groups.INFANTRY.targetTier,7);assert.deepEqual(plan.groups.INFANTRY.units,{'INFANTRY:6':60,'INFANTRY:3':240,'INFANTRY:1':120});assert.equal(plan.training.ARCHER.tier,7);
 for(const k of ['wheat','iron','gold'])assert(plan.cost[k]<=start.state.resources[k]);assert(plan.campAfter>=0);
 const action={type:'START_MODERNIZATION',groups:plan.groups,training:plan.training,treatment:plan.treatment};
 const frozen=clone([...docs]),rev=start.state.revision,preview=action=>call(u,'previewGameAction',{expectedRevision:rev,action});
 const q=await preview(action);assert.deepEqual([...docs],frozen);assert.equal(q.personnelPlan.jobs.length,4);assert.equal(q.job,null);
 assert.equal(q.personnelPlan.campAfter.occupied,q.personnelPlan.campBefore.occupied);assert.equal(q.personnelPlan.campAfter.reserved-q.personnelPlan.campBefore.reserved,plan.trainCount);
 assert.equal(q.modernizationPreview.length,2);assert(q.modernizationPreview.every(x=>x.powerGain>0));
 for(const k of ['wheat','iron','gold'])assert.equal(q.balanceDelta[k]+plan.cost[k],0);
 const bad=[
  [{type:action.type,groups:{},training:{},treatment:{}},'INVALID_MODERNIZATION'],
  [{...action,groups:{INFANTRY:{targetTier:7,units:{'CAVALRY:1':1}}}},'INVALID_MODERNIZATION'],
  [{...action,groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:7':1}}}},'INVALID_MODERNIZATION'],
  [{...action,groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:1':1.5}}}},'INVALID_MODERNIZATION'],
  [{...action,groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:1':10000,'INFANTRY:3':1}}}},'INVALID_MODERNIZATION'],
  [{...action,training:{INFANTRY:{tier:7,amount:1}}},'INVALID_MODERNIZATION'],
  [{...action,groups:{INFANTRY:{targetTier:6,units:{'INFANTRY:1':1}}}},'TIER_CHANGED'],
  [{...action,groups:{INFANTRY:{targetTier:10,units:{'INFANTRY:1':1}}}},'TIER_CHANGED'],
  [{...action,groups:{INFANTRY:{targetTier:7,units:{'INFANTRY:1':121}}}},'NOT_ENOUGH_AVAILABLE'],
  [{...action,treatment:{'CAVALRY:2':999}},'NOT_ENOUGH_WOUNDED'],
  [{...action,training:null},'INVALID_MODERNIZATION'],
  [{...action,extra:true},'INVALID_ACTION_FIELDS']
 ];
 for(const [a,reason] of bad)await assert.rejects(preview(a),err(reason));
 await assert.rejects(game(u,start,bad[9][0]),err('NOT_ENOUGH_WOUNDED'));assert.deepEqual([...docs],frozen);
 const poor=clone(start.state);poor.resources={wheat:1,iron:1,gold:1};assert.throws(()=>E.applyAction(poor,action,'poor98',clock),/INSUFFICIENT_RESOURCES/);
 const tight=clone(start.state);tight.buildings.ROYAL_CAMP=1;assert.throws(()=>E.applyAction(tight,action,'tight98',clock),/CAMP_CAPACITY/);
 // All 30 normal levels, independent barracks unlocks, advanced tier at Hazm 10 only.
 for(let l=1;l<=30;l++)for(let h of (l===30?[0,9,10]:[0])){
  const x=clone(start.state);x.buildings.BARRACKS_1=l;x.hazm={BARRACKS_1:h};
  const row=M.modernizationView(x,clock).rows[0];assert.equal(row.targetTier,R.trainingTier(x,'INFANTRY'));assert.equal(row.targetTier===10,l===30&&h===10);
  assert.equal(M.modernizationView(x,clock).rows[1].targetTier,7);
 }
 // Preview strategies must remain within common resources/camp for randomized virtual stock.
 for(let i=0;i<50;i++){
  const x=clone(start.state);x.resources={wheat:i*173,iron:i*89,gold:i*43};
  const v=M.modernizationView(x,clock).readiness;
  if(v.totalWork){const a={type:action.type,groups:v.groups,training:v.training,treatment:v.treatment};const out=E.applyAction(x,a,'suggest-'+i,clock);assertPlayerIntegrity(out);for(const k of ['wheat','iron','gold'])assert.equal(out.resources[k],x.resources[k]-v.cost[k]);}
 }
 // Verify the proposed normal-building path by actually buying and completing
 // one level at a time in the real reducer, with research/medals already supplied.
 for(const target of ['BARRACKS_1','BARRACKS_2','ARCHERY_RANGE']){
  let x=E.initialState(clock);x.research.CONSTRUCTION=30;x.inventory.DEVELOPMENT_MEDAL=100;x.resources={wheat:1e11,iron:1e11,gold:1e11};
  const time=clock,expected=M.normalDevelopmentRoute(x,target,22),totals={wheat:0,iron:0,gold:0};let spentMs=0,steps=0,now=time;
  const original=clone(x);assert(expected.stepCount>5);assert(expected.steps.length<=5);assert.deepEqual(x,original);
  while(x.buildings[target]<22){
   const route=M.normalDevelopmentRoute(x,target,22),first=route.steps[0];assert(first);assert.equal(first.level,x.buildings[first.building]+1);
   const quote=E.quote(first.building,x.buildings[first.building]);assert.deepEqual(quote.cost,first.cost);assert.equal(quote.durationMs,first.durationMs);
   for(const k of ['wheat','iron','gold'])totals[k]+=first.cost[k];spentMs+=first.durationMs;
   const started=E.applyAction(x,{type:'UPGRADE_BUILDING',building:first.building},'build98-'+(++steps),now);
   const job=started.jobs[0];assert.equal(M.normalDevelopmentRoute(started,target,22).stepCount,route.stepCount-1);
   now=job.endsAtMs;x=E.settle(started,now);assert(steps<=261);
  }
  assert.equal(steps,expected.stepCount);assert.equal(spentMs,expected.durationMs);assert.deepEqual(totals,expected.cost);
 }
 console.log('PASS 98 construction routes: three barracks to tier-8 gate via actual one-level orders, fixed prerequisites, unchanged quotes, no double-count of active construction');
 console.log('PASS 98 building and readiness planning: 30 levels, Hazm 10 gate, independent barracks, shared budget, mixed manifests, immutable four-queue preview and rejected malformed plans');
 const operationId='m'.repeat(80),req={operationId,expectedRevision:rev,action};
 const results=await Promise.all(Array.from({length:20},()=>call(u,'gameAction',req)));assert.equal(results.filter(x=>!x.replayed).length,1);
 const queued=await sync(u),jobI=queued.state.jobs.find(j=>j.target==='INFANTRY:7'),jobC=queued.state.jobs.find(j=>j.target==='CAVALRY:7');
 assert.equal(queued.state.jobs.length,4);assert(jobI.promotionSources&&jobC.promotionSources);assert.equal(jobI.source,undefined);assert.equal(jobI.id.length,82);assertPlayerIntegrity(queued.state);
 assert.equal(queued.derived.components.troops,start.derived.components.troops);assert.equal(queued.derived.military.totals.promoting,645);
 assert.equal(queued.derived.military.tiers.find(t=>t.key==='INFANTRY:3').counts.promoting,240);
 assert.equal((await sync(v)).state.jobs.length,0);
 assert.equal(D.personalDeadline(u,w.REALM,queued.state).dueAtMs,Math.min(...queued.state.jobs.map(j=>j.endsAtMs)));
 for(const mutate of [j=>j.promotionSources['INFANTRY:3']++,j=>j.promotionSources['ARCHER:1']=1,j=>j.cost.iron++,j=>j.source='INFANTRY:1',j=>delete j.promotionSources]){
  const x=clone(queued.state);mutate(x.jobs.find(j=>j.id===jobI.id));assert.throws(()=>I.assertPlayerIntegrity(x),/STATE_INTEGRITY_FAILED/);
 }
 const cancel=await game(u,queued,{type:'CANCEL_JOB',jobId:jobI.id});
 for(const [key,n] of Object.entries(jobI.promotionSources)){assert.equal(cancel.state.troops[key].available,roster[key].available);assert.equal(n,roster[key].available);}
 assert.equal(cancel.state.resources.gold-queued.state.resources.gold,Math.floor(jobI.cost.gold/2));
 assert.deepEqual(cancel.state.jobs.find(j=>j.id===jobC.id),jobC);
 const speed=await game(u,await sync(u),{type:'SPEEDUP',jobId:jobC.id,item:'SPEED_PROMOTE_15M'});
 assert(!speed.state.jobs.some(j=>j.id===jobC.id)||speed.state.jobs.find(j=>j.id===jobC.id).endsAtMs<jobC.endsAtMs);
 const end=Math.max(clock,...speed.state.jobs.map(j=>j.endsAtMs));clock=end;
 const final=await sync(u);assert.equal(final.state.jobs.length,0);assertPlayerIntegrity(final.state);
 assert.equal(final.state.troops['CAVALRY:7'].available,225);
 assert.equal(final.state.troops['CAVALRY:2'].available,15);assert.equal(final.state.troops['CAVALRY:5'].available,5);
 assert.equal(final.state.troops['INFANTRY:1'].available,142);assert.equal(final.state.troops['INFANTRY:3'].available,247);
 assert.equal(final.state.troops['ARCHER:7'].available,80+plan.trainCount);
 assert.equal(final.derived.military.totals.promoting,0);assert.equal(final.derived.military.totals.healing,0);
 assert.equal((await sync(u)).state.completionLog.filter(j=>j.id===jobC.id).length,1);
 assert.deepEqual((await sync(v)).state.troops,roster);
 console.log('PASS 98 real callable: 20 idempotent retries, exact source-tier reservation and restoration, stable power/camp, forged job rejected, individual acceleration and automatic completion');
 // Verify the actual embedded offline executable uses the same quote and reducer.
 const vm=require('node:vm'),ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
 const fixture=clone(start.state);delete fixture.sharedRealmPoints;
 const local=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));
 const lp=local({method:'preview',state:fixture,now:start.serverTimeMs,action});assert(lp.ok,JSON.stringify(lp));assert.deepEqual(lp.result.balanceDelta,q.balanceDelta);
 const out=local({method:'execute',state:fixture,now:start.serverTimeMs,action,id:'local-readiness98',revision:fixture.revision});assert(out.ok,JSON.stringify(out));
 assert.deepEqual(out.result.state.jobs,E.applyAction(fixture,action,'local-readiness98',start.serverTimeMs).jobs);
 console.log('PASS 98 actual offline runtime: authoritative readiness proposal, multi-tier quote and exact job parity');
 // v99: a new server-side plan with shared owned inventory, explicit receipt replay and cancellation.
 const f99=clone(raw(u));f99.inventory.SPEED_5M=100;f99.inventory.SPEED_PROMOTE_15M=5;f99.resources={wheat:1e8,iron:1e8,gold:1e8};
 f99.troops['INFANTRY:1']={available:300,wounded:40};f99.troops['CAVALRY:2']={available:100,wounded:20};docs.set(player(u),f99);
 const s99=await sync(u),r99=s99.derived.modernization.readiness;
 const jobs99=await game(u,s99,{type:'START_MODERNIZATION',groups:r99.groups,training:r99.training,treatment:r99.treatment});
 const plan99=jobs99.derived.workOrders.shared;assert(plan99&&plan99.orders.length>=2);
 const boost99={type:'SPEEDUP_WORK_PLAN',orders:plan99.orders},id99=randomUUID(),req99={operationId:id99,expectedRevision:jobs99.state.revision,action:boost99},pre99=clone([...docs]);
 const quote99=await call(u,'previewGameAction',{expectedRevision:jobs99.state.revision,action:boost99});assert.deepEqual(quote99.workPlan.rows,plan99.rows);assert.deepEqual([...docs],pre99);
 const results99=await Promise.all(Array.from({length:20},()=>call(u,'gameAction',req99)));assert.equal(results99.filter(r=>!r.replayed).length,1);
 const accelerated99=await sync(u);for(const [k,n] of Object.entries(plan99.used))assert.equal(accelerated99.state.inventory[k],jobs99.state.inventory[k]-n);
 assert.deepEqual((await sync(v)).state.troops,roster);
 const cancel99={type:'CANCEL_WORK_PLAN',orders:accelerated99.state.jobs.slice(0,2).map(j=>({jobId:j.id,endsAtMs:j.endsAtMs}))};
 assert(cancel99.orders.length>0);const cq99=await call(u,'previewGameAction',{expectedRevision:accelerated99.state.revision,action:cancel99});assert.equal(cq99.cancelledWork.length,cancel99.orders.length);
 const c99=await game(u,accelerated99,cancel99);assertPlayerIntegrity(c99.state);for(const r of cancel99.orders)assert(c99.state.workHistory.some(h=>h.id===r.jobId&&h.status==='CANCELLED'));
 console.log('PASS 99 real callable: read-only shared quote, twenty concurrent retries debit once, foreign account isolation and exact selected cancellation receipts');

})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Date.now=originalNow);
