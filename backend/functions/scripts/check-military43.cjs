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
const {militaryView}=require('../lib/military'),{settle,previewAction}=require('../lib/engine');
const tier=(s,key)=>militaryView(s,clock).tiers.find(t=>t.key===key);
const view=s=>militaryView(s,clock);
let serial=0;
const act=(s,action,t=clock)=>applyAction(s,action,'military43-'+(++serial),t);
const rich=()=>{const s=initialState(clock);s.resources={wheat:10000000,iron:10000000,gold:10000000};s.buildings.CASTLE=10;s.buildings.BARRACKS_1=7;s.buildings.ROYAL_CAMP=5;s.buildings.HOSPITAL=4;s.troops['INFANTRY:1']={available:100,wounded:50};return s;};
(async()=>{
 let s=rich();const before=clone(s);const initial=view(s);assert.deepEqual(s,before);assert.equal(initial.tiers.length,30);
 const r=tier(s,'INFANTRY:1');assert.equal(r.train.max,1000);assert.equal(r.heal.max,50);assert.equal(r.promotions.find(x=>x.toTier===3).max,100);
 assert.equal(tier(s,'ARCHER:2').train.max,0);assert.equal(tier(s,'INFANTRY:10').train.max,0);
 const train={type:'TRAIN',troop:'INFANTRY',tier:1,amount:23},q=previewAction(s,train,clock);assert.equal(q.job.cost.wheat,23*r.train.costPerUnit.wheat);
 s=act(s,train);assert.equal(view(s).totals.training,23);assert.equal(view(s).camp.reserved,23);assert.equal(tier(s,'INFANTRY:2').train.max,0);assert.equal(tier(s,'ARCHER:1').train.eligible,true);
 assert.equal(tier(s,'INFANTRY:1').promotions.find(x=>x.toTier===3).max,0);assertPlayerIntegrity(s);
 console.log('PASS military: canonical resource and tier quote, count and independent barracks queue');
 s=act(s,{type:'HEAL',troop:'INFANTRY',tier:1,amount:20});assert.equal(view(s).totals.healing,20);assert.equal(view(s).totals.wounded,30);assert.equal(view(s).camp.occupied,150);
 const heal=s.jobs.find(j=>j.kind==='HEAL');s=act(s,{type:'CANCEL_JOB',jobId:heal.id});assert.equal(view(s).totals.wounded,50);assert.equal(view(s).totals.healing,0);
 const tr=s.jobs.find(j=>j.kind==='TRAIN');s=settle(s,tr.endsAtMs);clock=tr.endsAtMs;assert.equal(view(s).totals.available,123);assert.equal(view(s).camp.reserved,0);
 const p={type:'PROMOTE',troop:'INFANTRY',tier:1,toTier:3,amount:40};const pv=previewAction(s,p,clock);assert.equal(pv.job.cost.iron,40*tier(s,'INFANTRY:1').promotions.find(x=>x.toTier===3).costPerUnit.iron);
 s=act(s,p);assert.equal(view(s).totals.promoting,40);assert.equal(view(s).totals.available,83);assert.equal(view(s).camp.occupied,173);assertPlayerIntegrity(s);
 const promo=s.jobs.find(j=>j.kind==='PROMOTE');s=act(s,{type:'CANCEL_JOB',jobId:promo.id});assert.equal(view(s).totals.available,123);
 assert.equal(view(s).totals.promoting,0);assert.equal(view(s).camp.occupied,173);
 console.log('PASS military: training settlement, heal and promotion reservations, cancellation conservation');
 // A stale template never reserves soldiers; only dispatch does. Actual completion creates one letter.
 for(const a of [{type:'SET_FORMATION_HERO',slot:1,hero:1},{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:30},{type:'SET_FORMATION_HERO',slot:2,hero:1},{type:'SET_FORMATION_UNIT',slot:2,troop:'INFANTRY',tier:1,amount:60}])s=act(s,a);
 assert.equal(view(s).totals.available,123);assert(view(s).formations[0].operational);
 s=act(s,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});assert.equal(view(s).totals.away,30);assert.equal(view(s).totals.available,93);assert.equal(view(s).camp.occupied,173);
 assert(!view(s).formations[1].operational);assert(view(s).formations[1].blockers.includes('FORMATION_OR_HERO_AWAY'));
 assertPlayerIntegrity(s);const j=s.adventures.active[0];
 for(const change of [bad=>bad.adventures.active[0].units['INFANTRY:1']=1,bad=>bad.adventures.active[0].endsAtMs++,bad=>bad.jobs.find(k=>k.id===j.id).cost.gold=1,bad=>bad.formations['1'].units['BAD:1']=1]){const bad=clone(s);change(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);}
 s=settle(s,j.endsAtMs);clock=j.endsAtMs;assertPlayerIntegrity(s);assert.equal(view(s).totals.away,0);assert.equal(view(s).totals.available,123);
 const mail=clone(s);mail.adventures.mail[0].reward.resources.gold++;assert.throws(()=>assertPlayerIntegrity(mail),/STATE_INTEGRITY_FAILED/);
 s=act(s,{type:'CLAIM_ROYAL_LETTER',site:'MOON_GARDEN'});assert(s.adventures.mail[0].claimed);assert.throws(()=>act(s,{type:'CLAIM_ROYAL_LETTER',site:'MOON_GARDEN'}),/MAIL_NOT_AVAILABLE/);
 assertPlayerIntegrity(s);
 console.log('PASS military: formation availability, exclusive hero journey, return and canonical one-time letter');
 s=act(s,{type:'CLAIM_MILESTONE',milestone:'CASTLE_2'});s=act(s,{type:'RECRUIT_HERO',hero:2});s=act(s,{type:'CLAIM_SUPPLY'});s=act(s,{type:'CRAFT_WEAPON',weapon:1});
 s=act(s,{type:'ASSIGN_WEAPON',hero:1,weapon:1});s=act(s,{type:'EQUIP_HERO',hero:1});s=act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:1});
 assertPlayerIntegrity(s);assert.equal(s.equippedWeapon,0);assert.equal(s.heroLoadouts['2'],1);
 const dup=clone(s);dup.heroLoadouts['1']=1;dup.equippedWeapon=1;assert.throws(()=>assertPlayerIntegrity(dup),/STATE_INTEGRITY_FAILED/);
 const fake=clone(s);fake.heroLoadouts['2']=4;assert.throws(()=>assertPlayerIntegrity(fake),/STATE_INTEGRITY_FAILED/);
 console.log('PASS military: equipment transfers remain exclusive and corrupt loadouts fail closed');
 // Legacy wounded units may be treated even if higher training is now locked.
 const legacy=rich();legacy.troops['INFANTRY:10']={available:3,wounded:2};assert.equal(tier(legacy,'INFANTRY:10').heal.max,2);assert.equal(tier(legacy,'INFANTRY:10').train.max,0);assertPlayerIntegrity(act(legacy,{type:'HEAL',troop:'INFANTRY',tier:10,amount:2}));
 console.log('PASS military: legacy tier preservation and healing without unlocking training');
 const a=await call('a','syncState'),b=await call('b','syncState');assert.equal(a.derived.military.tiers.length,30);
 const request={type:'TRAIN',troop:'ARCHER',tier:1,amount:25},operationId=randomUUID();const stored=clone([...docs]);
 const quote=await call('a','previewGameAction',{action:request,expectedRevision:a.state.revision});assert.equal(quote.balanceDelta.wheat,-1125);assert.deepEqual([...docs],stored);
 const replies=await Promise.all([game('a',a,request,operationId),game('a',a,request,operationId)]);assert.equal(replies.filter(r=>r.replayed).length,1);const next=replies[0];
 assert.equal(next.derived.military.totals.training,25);assert.equal((await call('b','syncState')).derived.military.totals.training,0);
 const bad=clone(docs.get('demoPlayers/a'));bad.formations={'4':{hero:1,units:{}}};docs.set('demoPlayers/a',bad);const frozen=clone([...docs]);await assert.rejects(call('a','syncState'),err('STATE_INTEGRITY_FAILED'));assert.deepEqual([...docs],frozen);
 console.log('PASS military API: private account ledger, read-only quote, exact replay and fail-closed malformed preset');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(call('b','syncState'),err('DEMO_ONLY'));
 console.log('PASS military API: production remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
