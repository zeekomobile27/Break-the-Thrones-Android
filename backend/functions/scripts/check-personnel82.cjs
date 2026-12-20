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
 const S=require('../lib/strategy'),R=require('../lib/realm'),P=require('../lib/personnelPlan'),H=require('../lib/hospital');
 const u='marshal',v='observer',raw=id=>docs.get(player(id)),sync=id=>call(id,'syncState'),run=async(id,action,op)=>game(id,await sync(id),action,op);
 for(const id of [u,v]){
  await sync(id);await call(id,'joinWorld');const s=clone(raw(id));
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;
  s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=4;
  s.troops={'INFANTRY:1':{available:500,wounded:60},'CAVALRY:1':{available:600,wounded:30},'ARCHER:1':{available:250,wounded:40}};
  s.inventory.SPEED_TRAIN_15M=2;s.inventory.SPEED_PROMOTE_15M=2;s.inventory.SPEED_HEAL_15M=2;
  docs.set(player(id),s);await sync(id);
 }
 const plan={type:'START_PERSONNEL_PLAN',barracks:{INFANTRY:{kind:'TRAIN',tier:2,amount:200},CAVALRY:{kind:'PROMOTE',tier:1,amount:150},ARCHER:{kind:'TRAIN',tier:1,amount:300}},treatment:{'INFANTRY:1':40,'CAVALRY:1':20,'ARCHER:1':20}};
 const start=await sync(u),revision=start.state.revision,before=clone([...docs]);
 const preview=a=>call(u,'previewGameAction',{expectedRevision:revision,action:a});
 const q=await preview(plan);
 assert.deepEqual([...docs],before);assert.equal(q.personnelPlan.jobs.length,4);assert.equal(q.job,null);
 assert.equal(q.personnelPlan.campAfter.reserved-q.personnelPlan.campBefore.reserved,500);
 assert.equal(q.personnelPlan.campAfter.occupied,q.personnelPlan.campBefore.occupied);
 const promoted=q.personnelPlan.jobs.find(j=>j.kind==='PROMOTE');assert.equal(promoted.target,'CAVALRY:'+R.trainingTier(start.state,'CAVALRY'));
 assert.deepEqual(q.personnelPlan.jobs.find(j=>j.kind==='HEAL_GROUP').treatment,plan.treatment);
 for(const k of ['wheat','iron','gold'])assert.equal(q.balanceDelta[k]+q.personnelPlan.jobs.reduce((n,j)=>n+j.cost[k],0),0);
 const bad=[
  [{...plan,barracks:[]},'INVALID_PERSONNEL_PLAN'],[{...plan,barracks:{SIEGE:{kind:'TRAIN',tier:1,amount:1}}},'INVALID_PERSONNEL_PLAN'],
  [{...plan,barracks:{INFANTRY:{kind:'TRAIN',tier:0,amount:1}}},'INVALID_PERSONNEL_PLAN'],
  [{...plan,barracks:{INFANTRY:{kind:'TRAIN',tier:1,amount:1.5}}},'INVALID_PERSONNEL_PLAN'],
  [{...plan,barracks:{INFANTRY:{kind:'PROMOTE',tier:1,amount:2,toTier:3}}},'INVALID_PERSONNEL_PLAN'],
  [{...plan,treatment:{'INFANTRY:1':10001}},'INVALID_PERSONNEL_PLAN'],
  [{...plan,barracks:{},treatment:{}},'INVALID_PERSONNEL_PLAN'],
  [{...plan,treatment:JSON.parse('{"__proto__":1}')},'INVALID_PERSONNEL_PLAN'],
  [{...plan,barracks:{...plan.barracks,ARCHER:{kind:'TRAIN',tier:10,amount:1}}},'TIER_LOCKED'],
  [{...plan,barracks:{...plan.barracks,CAVALRY:{kind:'PROMOTE',tier:1,amount:601}}},'NOT_ENOUGH_AVAILABLE'],
  [{...plan,treatment:{'INFANTRY:1':61}},'NOT_ENOUGH_WOUNDED'],
  [{...plan,extra:true},'INVALID_ACTION_FIELDS']
 ];
 for(const [action,reason] of bad)await assert.rejects(preview(action),err(reason));
 assert.deepEqual([...docs],before);
 // Last queue failure cannot leak earlier allocations, even when directly executing the real callable.
 const invalid={...plan,treatment:{'INFANTRY:1':61}};
 await assert.rejects(call(u,'gameAction',{operationId:randomUUID(),expectedRevision:revision,action:invalid}),err('NOT_ENOUGH_WOUNDED'));
 assert.deepEqual([...docs],before);
 console.log('PASS 82 four-queue plan: strict 12 invalid payloads, read-only quote, exact group treatment, highest unlocked promotion, one atomic rollback after late failure');
 // Joint resources and capacity are tested separately: each order fits on its own but the total does not.
 const scarce=clone(start.state);scarce.resources={wheat:0,iron:0,gold:0};
 const c=S.troopWorkTerms('INFANTRY',1,50,false).cost,ca=S.troopWorkTerms('CAVALRY',1,50,false).cost;
 for(const k of ['wheat','iron','gold'])scarce.resources[k]=Math.max(c[k],ca[k]);
 const over={type:plan.type,barracks:{INFANTRY:{kind:'TRAIN',tier:1,amount:50},CAVALRY:{kind:'TRAIN',tier:1,amount:50}},treatment:{}};
 assert.throws(()=>E.applyAction(scarce,over,'scarce82',clock),/INSUFFICIENT_RESOURCES/);
 const tight=clone(start.state);const cap=S.camp(tight,clock).capacity;const free=S.camp(tight,clock).free;
 tight.troops['INFANTRY:1'].available+=free-75;assert.equal(S.camp(tight,clock).free,75);
 assert.throws(()=>E.applyAction(tight,over,'tight82',clock),/CAMP_CAPACITY/);
 assert.equal(S.camp(tight,clock).free,75);
 console.log('PASS 82 combined camp and budget caps: individually affordable queues cannot oversubscribe shared resources or troop capacity');
 const operationId='x'.repeat(80),req={operationId,expectedRevision:revision,action:plan};
 const results=await Promise.all(Array.from({length:20},()=>call(u,'gameAction',req)));
 assert.equal(results.filter(x=>!x.replayed).length,1);
 const after=clone(raw(u));assert.equal(after.jobs.length,4);assert.equal(new Set(after.jobs.map(j=>j.id)).size,4);assertPlayerIntegrity(after);
 assert.equal(after.jobs.find(j=>j.kind==='HEAL_GROUP').id,operationId);
 assert(after.jobs.filter(j=>j.kind!=='HEAL_GROUP').every(j=>j.id.length===82));
 assert.equal(after.troops['CAVALRY:1'].available,450);assert.equal(after.troops['INFANTRY:1'].wounded,20);
 assert.equal(after.troops['ARCHER:1'].available,250);assert.equal((await sync(u)).derived.military.totals.training,500);
 assert.equal((await sync(v)).state.jobs.length,0);
 await assert.rejects(call(u,'gameAction',{...req,operationId:randomUUID()}),err('REVISION_CONFLICT'));
 const active=(await sync(u)),initial=clone([...docs]);
 await assert.rejects(call(u,'gameAction',{operationId:randomUUID(),expectedRevision:active.state.revision,action:{type:plan.type,barracks:{INFANTRY:{kind:'TRAIN',tier:1,amount:1}},treatment:{}}}),err('QUEUE_BUSY'));
 assert.deepEqual([...docs],initial);
 console.log('PASS 82 20 concurrent receipt retries, one four-job reservation, 80-character parent IDs, no cross-account leakage, stale revision and busy queue fail closed');
 // The centralized deadline worker sees the earliest of the four independent jobs.
 const D=require('../lib/personalDeadlines'),first=D.personalDeadline(u,w.REALM,after);
 assert.equal(first.dueAtMs,Math.min(...after.jobs.map(j=>j.endsAtMs)));
 const partial=E.settlePersonal(after,first.dueAtMs);
 assert(partial.jobs.length<after.jobs.length);assert(partial.jobs.every(j=>j.endsAtMs>first.dueAtMs));
 const nextDeadline=D.personalDeadline(u,w.REALM,partial);
 if(partial.jobs.length){assert(nextDeadline.dueAtMs>first.dueAtMs);assert.notEqual(nextDeadline.signature,first.signature);}
 const allDone=E.settlePersonal(partial,Math.max(...after.jobs.map(j=>j.endsAtMs)));
 assert.equal(allDone.jobs.length,0);assert.equal(D.personalDeadline(u,w.REALM,allDone),null);
 assert.equal(after.jobs.length,4);assertPlayerIntegrity(allDone);
 console.log('PASS 82 central personal deadline projection: earliest queue, reschedule signature, settle every independent order once without device clock');
 const train=after.jobs.find(j=>j.id.endsWith(':I')),archer=after.jobs.find(j=>j.id.endsWith(':A')),promotion=after.jobs.find(j=>j.kind==='PROMOTE'),hospital=after.jobs.find(j=>j.kind==='HEAL_GROUP');
 await assert.rejects(run(u,{type:'SPEEDUP',jobId:train.id,item:'SPEED_HEAL_15M'}),err('SPEEDUP_KIND_MISMATCH'));
 await run(u,{type:'SPEEDUP',jobId:train.id,item:'SPEED_TRAIN_15M'});
 assert(!raw(u).jobs.some(j=>j.id===train.id)||raw(u).jobs.find(j=>j.id===train.id).endsAtMs<train.endsAtMs);
 // The other orders remain untouched after an individual speedup.
 assert.deepEqual(raw(u).jobs.find(j=>j.id===archer.id),archer);
 await run(u,{type:'CANCEL_JOB',jobId:promotion.id});assert.equal(raw(u).troops['CAVALRY:1'].available,600);
 await run(u,{type:'CANCEL_JOB',jobId:hospital.id});assert.equal(raw(u).troops['INFANTRY:1'].wounded,60);assert.equal(raw(u).troops['CAVALRY:1'].wounded,30);
 assert.equal(raw(u).troops['ARCHER:1'].wounded,40);
 assert.equal(raw(u).jobs.filter(j=>j.kind==='HEAL_GROUP'||j.kind==='PROMOTE').length,0);
 const finalAt=Math.max(...raw(u).jobs.map(j=>j.endsAtMs),clock);clock=finalAt;
 const final=await sync(u);assert.equal(final.state.jobs.length,0);assert.equal(final.state.troops['ARCHER:1'].available,550);
 assert.equal(final.state.troops['INFANTRY:2'].available,200);assert.equal(final.derived.military.totals.training,0);
 const again=await sync(u);assert.equal(again.state.troops['INFANTRY:2'].available,200);assertPlayerIntegrity(again.state);
 assert.equal(again.state.completionLog.filter(j=>j.id===archer.id).length,1);
 console.log('PASS 82 independent speedup, cancellation restoring each original stack, exact training completion and replay-safe deadline settlement');
 // Treatment-only plan, no client choice changes the canonical cost or reservation.
 const treatment={type:plan.type,barracks:{},treatment:{'INFANTRY:1':10,'ARCHER:1':5}};
 const treated=await run(u,treatment);assert.equal(treated.state.jobs.length,1);assert.equal(treated.state.jobs[0].kind,'HEAL_GROUP');
 const end=treated.state.jobs[0].endsAtMs;clock=end;
 const healed=await sync(u);assert.equal(healed.state.troops['INFANTRY:1'].available,510);assert.equal(healed.state.troops['ARCHER:1'].available,555);
 assert.equal(healed.state.troops['INFANTRY:1'].wounded,50);assert.equal(healed.state.troops['ARCHER:1'].wounded,35);
 console.log('PASS 82 exact selected treatment completes only the selected wounded and preserves remaining waiting troops');
 // Verify the single-player embedded bundle also resolves the new dependency and reaches the identical state.
 const vm=require('node:vm'),ctx=vm.createContext({});
 vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
 const fixture=clone(start.state);delete fixture.sharedRealmPoints;
 const callLocal=q=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify(q))));
 const local=callLocal({method:'preview',state:fixture,now:start.serverTimeMs,action:plan});
 assert(local.ok,JSON.stringify(local));assert.equal(local.result.personnelPlan.jobs.length,4);
 const exec=callLocal({method:'execute',state:fixture,now:start.serverTimeMs,action:plan,id:'offline-plan82',revision:fixture.revision});
 assert(exec.ok,JSON.stringify(exec));assert.equal(exec.result.state.jobs.length,4);
 assert.deepEqual(exec.result.state.jobs,E.applyAction(fixture,plan,'offline-plan82',start.serverTimeMs).jobs);
 console.log('PASS 82 embedded single-player runtime: exact mixed work-plan quote and reducer parity');

})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Date.now=originalNow);
