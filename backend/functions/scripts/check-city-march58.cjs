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
 const C=require('../lib/cityMarch');
 const users=['alpha','holder','beta','guard','outsider'];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:500+i*4,y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=15;s.resources={wheat:1000000,iron:1000000,gold:1000000};
  s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':uid==='holder'?500:1000}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 const sync=u=>call(u,'syncState'),tile=(u,x,y)=>call(u,'getWorldTile',{x,y}),at=()=>tile('alpha',504,520);
 const run=(u,action)=>sync(u).then(s=>game(u,s,action));
 await run('holder',{type:'SET_CITY_GARRISON',slot:1});
 let a=await sync('alpha'),b=await sync('holder'),v=await at();
 assert.equal(v.cityTarget.castle,15);assert(v.attackOptions[0].eligible,JSON.stringify(v.attackOptions[0]));assert(!JSON.stringify(v).includes('ownerUid'));
 const start={type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:v.cityTarget.token};
 await assert.rejects(game('alpha',a,{...start,targetToken:'0'.repeat(64)}),err('MARCH_TARGET_CHANGED'));
 let before=clone([...docs]),q=await call('alpha','previewGameAction',{action:start,expectedRevision:a.state.revision});
 assert.deepEqual([...docs],before);assert.equal(q.balanceDelta.wheat,-v.attackOptions[0].cost.wheat);
 const req={operationId:randomUUID(),expectedRevision:a.state.revision,action:start};
 const launched=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',req)));
 assert.equal(launched.filter(r=>!r.replayed).length,1);
 let x=docs.get(player('alpha')),y=docs.get(player('holder')),m=x.cityMarch;
 assert.equal(x.troops['INFANTRY:1'].available,200);assert.equal(y.troops['INFANTRY:1'].available,700);
 assert.equal(m.arriveAtMs,clock+C.marchDuration(m.from,m.to));assert.equal(y.cityMarch.role,'DEFENDER');
 assert.equal(launched[0].derived.camp.occupied,a.derived.camp.occupied);assert.equal(launched[0].derived.power,a.derived.power);
 assert.equal((await sync('holder')).derived.military.totals.away,500);
 assert((await sync('alpha')).derived.military.formations[0].away);
 await assert.rejects(run('holder',{type:'SET_CITY_GARRISON',slot:2}),err('MARCH_PARTY_BUSY'));
 await assert.rejects(run('alpha',{type:'RELOCATE_CITY',x:501,y:521}),err('KINGDOM_ACTIVE_WORK'));
 await assert.rejects(run('holder',{type:'SHIELD',item:'SHIELD_8H'}),err('MARCH_PARTY_BUSY'));
 const third=await tile('outsider',504,520);assert(third.attackOptions[0].blockers.includes('MARCH_PARTY_BUSY'));
 await assert.rejects(run('outsider',{type:'START_CITY_MARCH',x:504,y:520,slot:1,targetToken:third.cityTarget.token}),err('MARCH_PARTY_BUSY'));
 assert.equal((await sync('holder')).state.cityReports,undefined);
 clock=m.arriveAtMs;
 const results=await Promise.all(Array.from({length:20},()=>sync('holder')));
 assert(results.every(r=>r.state.cityReports.length===1));
 x=docs.get(player('alpha'));y=docs.get(player('holder'));
 assert.equal(x.cityReports.length,1);assert.equal(y.cityReports.length,1);assert.equal(y.cityMarch,undefined);
 assert.equal(x.cityMarch.returnAtMs,clock+C.marchDuration(m.from,m.to));assert.equal(x.cityReports[0].outcome,y.cityReports[0].outcome==='VICTORY'?'DEFEAT':'VICTORY');
 assert.equal(x.cityReports[0].ownScore,y.cityReports[0].otherScore);
 const aw=x.cityReports[0].wounded,dw=y.cityReports[0].wounded;
 assert.equal(y.troops['INFANTRY:1'].available+y.troops['INFANTRY:1'].wounded,1200);assert.equal(y.troops['INFANTRY:1'].wounded,dw);
 clock=x.cityMarch.returnAtMs;const r=await sync('alpha');assert(!r.state.cityMarch);assert.equal(r.state.troops['INFANTRY:1'].available+r.state.troops['INFANTRY:1'].wounded,1200);assert.equal(r.state.troops['INFANTRY:1'].wounded,aw);
 assert.equal(r.derived.camp.occupied,a.derived.camp.occupied);assert.equal(r.derived.power,a.derived.power);
 assertPlayerIntegrity(r.state);assertPlayerIntegrity(y);
 assert((await at()).attackOptions[0].blockers.includes('MARCH_COOLDOWN'));
 console.log('PASS city siege: read-only target-bound quote, 20 launch retries, atomic paired reservation, camp and power conservation, defender and attacker locks, exact arrival auto-settlement under 20 sync retries, hospital and return conservation');
 // Recall after departure, no casualties; subsequent movement barred until return.
 clock=y.cityCooldownUntilMs;
 const t2=await at();const r2=await run('alpha',{...start,targetToken:t2.cityTarget.token});
 const duty=r2.state.cityMarch;clock+=10000;
 const recall={type:'RECALL_CITY_MARCH',marchId:duty.id};const rs=await sync('alpha'),rr={operationId:randomUUID(),expectedRevision:rs.state.revision,action:recall};
 const cancelled=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',rr)));
 assert.equal(cancelled.filter(z=>!z.replayed).length,1);
 const ret=docs.get(player('alpha')).cityMarch;assert.equal(ret.returnAtMs,clock+60000);assert.equal(docs.get(player('holder')).cityMarch,undefined);
 assert.equal(docs.get(player('holder')).cityCooldownUntilMs,y.cityCooldownUntilMs);assert.equal(docs.get(player('holder')).cityReports.at(-1).outcome,'RECALLED');assert.equal(docs.get(player('alpha')).cityReports.at(-1).wounded,0);
 clock=ret.returnAtMs;await sync('alpha');
 // Shields and alliance relationships enforce both start and preview paths.
 clock+=C.MARCH_RULES.defenderCooldownMs;const shielded=clone(docs.get(player('holder')));shielded.shieldUntilMs=clock+60000;docs.set(player('holder'),shielded);
 assert((await at()).attackOptions[0].blockers.includes('MARCH_SHIELDED'));await assert.rejects(run('alpha',start),err('MARCH_SHIELDED'));
 clock+=60000;
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('beta','JOIN','AAA',1);
 await command('holder','CREATE','BBB',0,null,'OPEN');await command('guard','JOIN','BBB',1);
 const friendly=await tile('alpha',508,520);assert(friendly.attackOptions[0].blockers.includes('MARCH_PACT_OR_ALLY'));
 const land=async(u,type,x,y)=>game(u,await sync(u),{type,x,y,landRevision:(await tile(u,x,y)).landRevision});
 await land('alpha','PLANT_FLAG',511,521);await land('holder','PLANT_FLAG',515,521);
 const dip=(u,type,partner,revision,kind=null)=>call(u,'diplomacyAction',{operationId:randomUUID(),command:{type,partner,revision,kind}});
 await dip('alpha','PROPOSE','BBB',0,'NON_AGGRESSION');await dip('holder','ACCEPT','AAA',1);
 assert((await at()).attackOptions[0].blockers.includes('MARCH_PACT_OR_ALLY'));await assert.rejects(run('alpha',start),err('MARCH_PACT_OR_ALLY'));
 console.log('PASS city siege: timed recall with no wounds, idempotent recall, active shield, same-alliance and bilateral pact restrictions, no friendly attacks');
 // Scoped ownership follows the real relocation transaction; old token invalid after movement.
 const h=await sync('holder'),relocated=await game('holder',h,{type:'RELOCATE_CITY',x:506,y:522});
 assert.equal((await tile('alpha',504,520)).kind,'EMPTY');const newTile=await tile('alpha',506,522);assert(newTile.cityTarget.token!==start.targetToken);
 assert.equal(docs.get(root1+'/cityOwners/506_522').uid,'holder');assert(!docs.has(root1+'/cityOwners/504_520'));
 await assert.rejects(run('alpha',{...start,x:506,y:522}),err('MARCH_TARGET_CHANGED'));
 assert.throws(()=>E.applyAction(E.initialState(clock),start,randomUUID(),clock),/WORLD_SHARED_ONLY/);
 console.log('PASS city siege: private coordinate registration and atomic relocation, stale target token, shared-authority gate');
 // Arriving while both accounts are closed retains the earlier server cutoff, not the later login.
 const last=await tile('outsider',512,520),otherStart={type:'START_CITY_MARCH',x:512,y:520,slot:1,targetToken:last.cityTarget.token};
 const late=await run('outsider',otherStart),ld=late.state.cityMarch;
 const unitCount=late.state.troops['INFANTRY:1'].available+C.marchCount(ld.units);
 clock=ld.arriveAtMs+C.marchDuration(ld.from,ld.to)+300000;
 const login=await sync('outsider'),def=await sync('guard');
 assert(!login.state.cityMarch);assert(!def.state.cityMarch);assert.equal(login.state.cityReports.at(-1).atMs,ld.arriveAtMs);
 assert.equal(login.state.troops['INFANTRY:1'].available+login.state.troops['INFANTRY:1'].wounded,unitCount);
 assert.equal(def.state.cityReports.at(-1).atMs,ld.arriveAtMs);
 docs.set(root1,{...docs.get(root1),contributors:500});await sync('newrealm');await call('newrealm','joinWorld');
 const scoped=await tile('newrealm',512,520);assert.equal(scoped.cityTarget,null);assert.equal(scoped.kind,'EMPTY');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(call('outsider','syncState'),err('DEMO_ONLY'));
 console.log('PASS city siege: offline late login settles at original arrival and return deadlines, independent kingdom sees no target, production gate remains unchanged');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
