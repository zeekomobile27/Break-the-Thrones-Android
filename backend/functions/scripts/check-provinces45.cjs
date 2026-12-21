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
const P=require('../lib/provinces'),E=require('../lib/engine'),R=require('../lib/realm'),S=require('../lib/strategy');
const rich=()=>{const s=initialState(clock);s.buildings.CASTLE=20;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.activities.counts={build:80,collect:150000,research:28,explore:35};s.research.ECONOMY=20;s.research.CONSTRUCTION=20;s.research.TRAINING=20;s.home={realm:w.REALM,x:500,y:500};return s;};
let serial=0;const op=()=> 'province-test-'+(++serial);
const action=(type,region=10,work='ROADS_V1',tier=1)=>({type,region,work,tier});
const local=(s,type,work,tier,t=clock)=>applyAction(s,{type:type+'_LOCAL_PROVINCE',work,tier},op(),t);
const view=(s,l,t=clock)=>P.provinceView(s,l,t);
const entry=(s,work,tier)=>s.province.entries[work+':'+tier];
(async()=>{
 for(let y=0;y<1000;y++)for(let x=0;x<1000;x++){const n=P.provinceAt(x,y),b=P.provinceBounds(n);assert(x>=b.minX&&x<=b.maxX&&y>=b.minY&&y<=b.maxY);}
 assert.equal(P.provinceDirectory().length,16);assert.throws(()=>P.provinceAt(1000,0),/INVALID_PROVINCE/);
 const crossed=sectorPage({cx:7,cy:7,after:null},[]);assert.equal(crossed.castles.length,0);
 const sectorProjection=require('../lib/worldSector').sectorView({cx:7,cy:7,after:null},[],rich(),0,clock);
 assert.deepEqual(sectorProjection.regions.map(r=>r.region),[0,1,4,5]);assert.equal(sectorProjection.homeProvince,10);
 console.log('PASS province geography: exhaustive million tiles, 16 disjoint regions and four-region boundary sector');
 let a=rich(),b=rich(),ledger=P.emptyProvince(10,'SHARED');const a0=clone(a),l0=clone(ledger);
 const first=E.applyProvinceCommand(a,ledger,action('PLEDGE'),op(),clock);assert.deepEqual(a,a0);assert.deepEqual(ledger,l0);a=first.state;ledger=first.ledger;assertPlayerIntegrity(a);assert.equal(ledger.revision,1);assert.equal(a.resources.wheat,a0.resources.wheat-600);
 assert.equal(view(a,ledger).works[0].stages[0].phase,'FUNDING');assert.equal(view(b,ledger).participations.length,0);
 assert.throws(()=>E.applyProvinceCommand(a,ledger,action('PLEDGE'),op(),clock),/PROVINCE_ALREADY_PLEDGED/);
 assert.throws(()=>E.applyProvinceCommand(a,P.emptyProvince(1,'SHARED'),action('PLEDGE',1),op(),clock),/PROVINCE_ALREADY_PLEDGED/);
 assert.throws(()=>E.applyProvinceCommand(a,ledger,action('CLAIM'),op(),clock),/PROVINCE_NOT_COMPLETE/);
 const second=E.applyProvinceCommand(b,ledger,action('PLEDGE'),op(),clock);b=second.state;ledger=second.ledger;assert.equal(ledger.revision,2);
 const end=ledger.works.ROADS_V1[0].readyAtMs;assert.equal(end,clock+300000);assert.equal(view(a,ledger,end-1).works[0].stages[0].phase,'BUILDING');
 assert.throws(()=>E.applyProvinceCommand(b,ledger,action('PLEDGE',10,'ROADS_V1',2),op(),end-1),/PROVINCE_PREVIOUS_REQUIRED/);assert(!view(a,ledger,end-1).works[0].stages[0].canClaim);
 const points=R.contribution(a),before=S.modifiers(a,end).totals.BUILD;assert(view(a,ledger,end).works[0].stages[0].canClaim);
 a=E.applyProvinceCommand(a,ledger,action('CLAIM'),op(),end).state;assert.equal(R.contribution(a),points+100);assert.equal(S.modifiers(a,end).totals.BUILD,before+1);
 assertPlayerIntegrity(a);assert(entry(a,'ROADS_V1',1).claimedAtMs===end);assert.throws(()=>E.applyProvinceCommand(a,ledger,action('CLAIM'),op(),end),/PROVINCE_REWARD_UNAVAILABLE/);
 const unpledged=rich();assert(!view(unpledged,ledger,end).works[0].stages[0].canClaim);assert.throws(()=>E.applyProvinceCommand(unpledged,ledger,action('CLAIM'),op(),end),/PROVINCE_REWARD_UNAVAILABLE/);
 assert.throws(()=>E.applyProvinceCommand(b,ledger,{...action('CLAIM'),amount:500},op(),end),/INVALID_PROVINCE_COMMAND/);
 console.log('PASS shared province: resource debit once, two independent contributors, fixed construction deadline, one permanent reward and modifier');
 for(const mutate of [x=>x.revision++,x=>x.works.ROADS_V1[0].orders++,x=>x.works.ROADS_V1[0].readyAtMs++,x=>x.works.ROADS_V1.push({orders:1,firstAtMs:clock,lastAtMs:clock,readyAtMs:0}),x=>x.works.EXTRA=[]]){const bad=clone(ledger);mutate(bad);assert.throws(()=>P.checkProvince(bad,10,'SHARED'),/PROVINCE_INTEGRITY/);}
 for(const mutate of [x=>x.province.entries['ROADS_V1:1'].claimedAtMs=clock,x=>x.province.entries['ROADS_V1:1'].region=16,x=>x.province.entries['ROADS_V1:5']={region:10,pledgedAtMs:clock,claimedAtMs:null},x=>x.province.local=ledger]){const bad=clone(a);mutate(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);}
 const l=rich();l.activities.counts.explore=0;assert.throws(()=>E.applyProvinceCommand(l,P.emptyProvince(10,'SHARED'),action('PLEDGE'),op(),clock),/PROVINCE_ACTIVITY_REQUIRED/);
 console.log('PASS province integrity: bad totals, timers, hidden fields, invalid claims, fake activity and cross-mode data rejected');
 // A full shared regional charter requires several accounts; later guild levels cannot be filled by one player.
 const citizens=Array.from({length:5},()=>{const p=rich();Object.keys(p.buildings).forEach(k=>p.buildings[k]=30);return p;});
 let regional=P.emptyProvince(0,'SHARED'),at=clock;
 for(const work of P.PROVINCE_WORKS)for(let tier=1;tier<=4;tier++){
  const target=work.stages[tier-1].orders;
  for(let i=0;i<target;i++){const result=E.applyProvinceCommand(citizens[i],regional,action('PLEDGE',0,work.id,tier),op(),at);citizens[i]=result.state;regional=result.ledger;assertPlayerIntegrity(citizens[i]);}
  const record=regional.works[work.id][tier-1];assert.equal(record.orders,target);at=record.readyAtMs;
  for(let i=0;i<target;i++){citizens[i]=E.applyProvinceCommand(citizens[i],regional,action('CLAIM',0,work.id,tier),op(),at).state;assertPlayerIntegrity(citizens[i]);}
 }
 assert.equal(regional.revision,56);assert(JSON.stringify(regional).length<8000);assert.equal(Object.keys(citizens[0].province.entries).length,16);assert.equal(P.provinceBonuses(citizens[0]).filter(p=>p.value===4).length,4);assert.equal(Object.keys(citizens[4].province.entries).length,4);
 console.log('PASS full shared regional charter: five accounts, 56 distinct accepted contributions, 16 completed stages, bounded public document');
 // A claim changes production only from its actual receipt instant, never retroactively.
 let irrigated=rich();irrigated=local(irrigated,'PLEDGE','IRRIGATION_V1',1,clock);
 const when=irrigated.province.local.works.IRRIGATION_V1[0].readyAtMs,unclaimed=E.settle(irrigated,when);
 const claimed=local(irrigated,'CLAIM','IRRIGATION_V1',1,when);assert.deepEqual(claimed.production,unclaimed.production);
 assert.equal(E.settle(claimed,when+3600000).production.pending.wheat-E.settle(unclaimed,when+3600000).production.pending.wheat,3);
 console.log('PASS provincial modifier: no retroactive production, exact bounded rate after claim');
 let x=rich();Object.keys(x.buildings).forEach(k=>x.buildings[k]=30);let t=clock;
 const vm=require('node:vm'),ctx=vm.createContext({});vm.runInContext(fs.readFileSync('../../app/src/main/assets/btt/strategy.js','utf8'),ctx);
 for(const work of P.PROVINCE_WORKS){for(let tier=1;tier<=4;tier++){
  const ac={type:'PLEDGE_LOCAL_PROVINCE',work:work.id,tier};
  const q=E.previewAction(x,ac,t),id=op();const offline=JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method:'execute',state:x,revision:x.revision,id,action:ac,now:t}))));
  assert(offline.ok,JSON.stringify(offline));x=E.applyAction(x,ac,id,t);assert.deepEqual(offline.result.state,x);assert.deepEqual(offline.result.derived.provincePersonal,S.derived(x,t).provincePersonal);
  assert.equal(q.balanceDelta.wheat,-work.stages[tier-1].cost.wheat);
  const r=x.province.local.works[work.id][tier-1];t=r.readyAtMs;assert(S.derived(x,t).provincePersonal.works.find(w=>w.id===work.id).stages[tier-1].canClaim);
  x=local(x,'CLAIM',work.id,tier,t);assertPlayerIntegrity(x);
 }}
 assert.equal(Object.keys(x.province.entries).length,16);assert.equal(P.provinceBonuses(x).every(b=>b.value===4),true);
 assert.equal(x.province.local.revision,16);assert.throws(()=>local(x,'CLAIM','CLINIC_V1',4,t),/PROVINCE_REWARD_UNAVAILABLE/);
 console.log('PASS personal campaign: all 16 phases, real deadlines, bounded four bonuses, deterministic offline bundle parity');
 // Actual callable source exercised under a serial transactional adapter.
 const uids=['p1','p2','p3'];for(const uid of uids){await call(uid,'syncState');await call(uid,'joinWorld');const old=docs.get('demoPlayers/'+uid);const seeded=rich();seeded.revision=old.revision;seeded.home=old.home;docs.set('demoPlayers/'+uid,seeded);await call(uid,'syncState');}
 const region=3,board=uid=>call(uid,'getProvince',{region}),cmd=(type)=>action(type,region);
 const make=(b,type,id=randomUUID())=>({operationId:id,command:cmd(type),expectedRevision:b.playerRevision,expectedProvinceRevision:b.revision});
 const p1=await board('p1'),p2=await board('p2'),p3=await board('p3');assert.equal(p1.revision,0);
 const req=make(p1,'PLEDGE'),{operationId:unused,...preview}=req,stored=clone([...docs]);
 const quote=await call('p1','previewProvinceAction',preview);assert.equal(quote.balanceDelta.wheat,-600);assert.deepEqual([...docs],stored);
 const replies=await Promise.all([call('p1','provinceAction',req),call('p1','provinceAction',req)]);assert.equal(replies.filter(r=>r.replayed).length,1);
 await assert.rejects(call('p2','provinceAction',make(p2,'PLEDGE')),err('REVISION_CONFLICT','aborted'));
 const next=await board('p2'),next3=await board('p3'),r=await Promise.allSettled([call('p2','provinceAction',make(next,'PLEDGE')),call('p3','provinceAction',make(next3,'PLEDGE'))]);assert.equal(r.filter(z=>z.status==='fulfilled').length,1);assert.equal(r.filter(z=>z.status==='rejected'&&z.reason.code==='aborted').length,1);
 const winner=r[0].status==='fulfilled'?'p2':'p3',loser=winner==='p2'?'p3':'p2';const full=await board('p1');assert.equal(full.revision,2);assert.equal(full.works[0].stages[0].fundedOrders,2);assert.equal((await board(loser)).participations.length,0);
 await assert.rejects(call(loser,'provinceAction',make(await board(loser),'PLEDGE')),err('PROVINCE_STAGE_FUNDED','failed-precondition'));
 await assert.rejects(call('p1','provinceAction',make(full,'CLAIM')),err('PROVINCE_NOT_COMPLETE','failed-precondition'));
 clock=full.works[0].stages[0].readyAtMs;
 const claimReq=make(await board('p1'),'CLAIM'),oldPoints=(await call('p1','syncState')).derived.sharedRealm.personalPoints;
 // sync can advance the personal revision, rebuild the action token before committing.
 const claim=make(await board('p1'),'CLAIM',claimReq.operationId);
 const rr=await Promise.all([call('p1','provinceAction',claim),call('p1','provinceAction',claim)]);
 assert.equal(rr.filter(z=>z.replayed).length,1);assert.equal(rr[0].derived.sharedRealm.personalPoints,oldPoints+100);assert.equal(rr[0].province.revision,2);
 await journaled(call,winner,'provinceAction',make(await board(winner),'CLAIM'),docs);
 await assert.rejects(call(loser,'provinceAction',make(await board(loser),'CLAIM')),err('PROVINCE_REWARD_UNAVAILABLE','failed-precondition'));
 await assert.rejects(game('p1',await call('p1','syncState'),{type:'PLEDGE_LOCAL_PROVINCE',work:'ROADS_V1',tier:2}),err('PROVINCE_LOCAL_ONLY','invalid-argument'));
 const outsider=await board(loser);assert(!JSON.stringify(outsider).includes('p1'));assert(!JSON.stringify(outsider).includes('p2'));
 await assert.rejects(call(null,'getProvince',{region}),err('AUTH_REQUIRED','unauthenticated'));
 const corrupted=clone(docs.get('demoRealms/'+w.REALM+'/provinces/'+region));corrupted.revision++;docs.set('demoRealms/'+w.REALM+'/provinces/'+region,corrupted);const frozen=clone([...docs]);await assert.rejects(board('p1'),err('PROVINCE_INTEGRITY','failed-precondition'));assert.deepEqual([...docs],frozen);
 console.log('PASS province callable: zero-write preview, concurrency and replay, exact cap, account isolation, realm credit, corrupt ledger fail closed');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(board('p1'),err('DEMO_ONLY'));console.log('PASS province production gate: remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
