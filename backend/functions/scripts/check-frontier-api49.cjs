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
const L=require('../lib/logistics'),E=require('../lib/engine');
const F=require('../lib/frontier'),M=require('../lib/military');
(async()=>{
 const region=10,users=['u1','u2','u3','u4','u5'];
 // Trusted fixture for a mature group in one region; all mission completions use actual callable transactions.
 const setup=async(uid,i)=>{await call(uid,'syncState');const s=clone(docs.get('demoPlayers/'+uid));s.home={realm:w.REALM,x:530+i,y:530};docs.set(cellPath(s.home.x,s.home.y),{kind:'CASTLE',x:s.home.x,y:s.home.y});for(const k of Object.keys(s.buildings))s.buildings[k]=30;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.troops['INFANTRY:1']={available:1500,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':800}}};docs.set('demoPlayers/'+uid,s);return call(uid,'syncState');};
 const board=uid=>call(uid,'getFrontierRegion',{region});
 const report={type:'REPORT_FRONTIER',region},community=tier=>({type:'CLAIM_FRONTIER_COMMUNITY',region,tier});
 const states=await Promise.all(users.map(setup));
 let before=clone([...docs]);await assert.rejects(call('u1','previewGameAction',{expectedRevision:states[0].state.revision,action:report}),err('FRONTIER_REPORT_UNAVAILABLE'));assert.deepEqual([...docs],before);
 for(let i=0;i<users.length;i++){
  const uid=users[i];let s=await call(uid,'syncState');
  for(let tier=1;tier<=3;tier++){
   const action={type:'START_FRONTIER',region,tier,slot:1};
   before=clone([...docs]);const q=await call(uid,'previewGameAction',{expectedRevision:s.state.revision,action});assert.deepEqual([...docs],before);
   const op=randomUUID(),request={operationId:op,expectedRevision:s.state.revision,action};
   s=await call(uid,'gameAction',request);assert.equal(s.state.frontier.active.endsAtMs,q.job.endsAtMs);assert((await call(uid,'gameAction',request)).replayed);
   const mission=s.state.frontier.active,field=require('../lib/worldFieldMissions');
   const cmd=s.derived.military.command,out=cmd.duties[0];
   assert.equal(out.kind,'FRONTIER');assert.equal(out.unitCount,800);assert.equal(out.phase,'OUTBOUND');assert.equal(out.region,region);
   assert.equal(cmd.slots[0].editLocked,true);assert.equal(out.deadlineMs,mission.arrivesAtMs);
   await assert.rejects(call(uid,'previewGameAction',{expectedRevision:s.state.revision,action:{type:'SET_FORMATION_PLAN',slot:1,hero:1,units:{'INFANTRY:1':1}}}),err('FORMATION_OR_HERO_AWAY'));
   if(i===0){
    const readBefore=clone([...docs]),own=await sector(uid,16,16),other=await sector('u2',16,16);
    assert.deepEqual([...docs],readBefore);assert.equal(own.fieldMissions.length,1);assert.equal(other.fieldMissions.length,0);
    const m=own.fieldMissions[0];assert.deepEqual(m,{id:mission.id,kind:'FRONTIER',from:{x:530,y:530},target:{x:mission.x,y:mission.y},slot:1,unitCount:800,ranks:{INFANTRY:800,CAVALRY:0,ARCHER:0,SIEGE:0},troopKind:'INFANTRY',startsAtMs:mission.startsAtMs,arrivesAtMs:mission.arrivesAtMs,workEndsAtMs:mission.workEndsAtMs,returnAtMs:mission.endsAtMs,visibleUntilMs:mission.endsAtMs});
    assert.equal(field.fieldMissionPhase(m,mission.arrivesAtMs-1),'OUTBOUND');
    assert.equal(field.fieldMissionPhase(m,mission.arrivesAtMs),'WORKING');
    assert.equal(field.fieldMissionPhase(m,mission.workEndsAtMs),'RETURNING');
    clock=mission.workEndsAtMs;assert.deepEqual((await sector(uid,16,16)).fieldMissions,[m]);assert.deepEqual([...docs],readBefore);
    const returning=require('../lib/corpsCommand').corpsCommandView(docs.get('demoPlayers/'+uid),clock).duties[0];assert.equal(returning.phase,'RETURNING');assert.equal(returning.deadlineMs,mission.endsAtMs);
    clock=mission.endsAtMs;assert.deepEqual((await sector(uid,16,16)).fieldMissions,[]);assert.deepEqual([...docs],readBefore);
   }
   clock=mission.endsAtMs;s=await call(uid,'syncState');s=await game(uid,s,{type:'CLAIM_FRONTIER',region,tier});
  }
  const pre=await board(uid);assert.equal(pre.reported,0);assert.equal(pre.completed,3);
  before=clone([...docs]);await call(uid,'previewGameAction',{expectedRevision:s.state.revision,action:report});assert.deepEqual([...docs],before);
  const request={operationId:randomUUID(),expectedRevision:s.state.revision,action:report};
  s=await call(uid,'gameAction',request);assert((await call(uid,'gameAction',request)).replayed);
  s=await game(uid,s,report);const b=await board(uid);assert.equal(b.reported,3);assert.deepEqual(b.milestones.map(x=>x.count),[i+1,i+1,i+1]);
  if(i===0)await assert.rejects(call(uid,'previewGameAction',{expectedRevision:s.state.revision,action:community(1)}),err('FRONTIER_COMMUNITY_UNAVAILABLE'));
 }
 let s=await call('u1','syncState');for(let tier=1;tier<=3;tier++){
  const b=await board('u1');assert(b.milestones[tier-1].ready);
  const request={operationId:randomUUID(),expectedRevision:s.state.revision,action:community(tier)};
  s=await call('u1','gameAction',request);assert((await call('u1','gameAction',request)).replayed);
  await assert.rejects(call('u1','previewGameAction',{expectedRevision:s.state.revision,action:community(tier)}),err('FRONTIER_COMMUNITY_UNAVAILABLE'));
 }
 assert.equal((await board('u1')).communityClaimed,3);assert.equal((await board('u2')).communityClaimed,0);
 assert.equal((await call('u2','getFrontierRegion',{region:9})).completed,0);
 const exposed=JSON.stringify(await board('u2'));assert(!exposed.includes('u1')&&!exposed.includes('members'));
 const pubPath='demoRealms/'+w.REALM+'/frontier/10';const good=clone(docs.get(pubPath));docs.set(pubPath,{...good,tiers:[0,5,5]});await assert.rejects(board('u1'),err('FRONTIER_INTEGRITY'));docs.set(pubPath,good);
 await assert.rejects(call(null,'getFrontierRegion',{region}),err('AUTH_REQUIRED'));
 console.log('PASS 80 frontier command: all 15 real reservations lock template, return projection honors original deadlines');
 console.log('PASS 79 frontier field projection: three actual timed missions, private exact outbound/work/return, no writes at any read boundary, expiry before sync');
 console.log('PASS frontier callable: five distinct accounts, 15 real timed missions, immutable previews, atomic reports, independent claim and receipt replay, privacy and corrupt aggregate');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
