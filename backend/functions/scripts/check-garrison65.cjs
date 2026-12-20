// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert(['__name__','dueAtMs','runAtMs'].includes(f));return n({ordered:true,field:f});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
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
 const S=require('../lib/reinforcements'),R=require('../lib/rallies'),C=require('../lib/cityMarch');
 const users=['enemy','host','ally1','ally2','ally3','enemy2','outsider'],homes=[400,500,490,480,420,410,470];
 for(const [i,u] of users.entries()){
  await call(u,'syncState');await call(u,'joinWorld');const s=clone(docs.get(player(u))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:homes[i],y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=20;s.resources={wheat:1000000,iron:1000000,gold:1000000};s.research.TRAINING=6;
  for(const t of ['INFANTRY','CAVALRY','ARCHER'])s.troops[t+':1']={available:2400,wounded:0};
  for(const h of ['2','3'])s.heroes[h]={...s.heroes['1'],unlocked:true};
  const count=u==='host'?300:u==='enemy2'?300:1000;
  s.formations={'1':{hero:1,units:{'INFANTRY:1':count}},'2':{hero:2,units:{'CAVALRY:1':800}},'3':{hero:3,units:{'ARCHER:1':500}}};
  s.inventory.SPEED_5M=10;s.inventory.SPEED_15M=10;docs.set(player(u),s);await call(u,'syncState');
 }
 const sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a),tile=(u,x)=>call(u,'getWorldTile',{x,y:520}),raw=u=>docs.get(player(u));
 const guild=async(u,tag)=>(await call(u,'getAlliance',{tag})).alliance;
 await command('host','CREATE','DEF',0,null,'OPEN');
 for(const u of ['ally1','ally2','ally3'])await command(u,'JOIN','DEF',(await guild('host','DEF')).revision);
 await command('enemy','CREATE','WAR',0,null,'OPEN');await command('enemy2','JOIN','WAR',(await guild('enemy','WAR')).revision);
 const start=async()=>run('enemy',{type:'START_CITY_MARCH',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 const send=async(u,slot=1)=>({type:'SEND_REINFORCEMENT',x:500,y:520,slot,targetToken:(await tile(u,500)).cityTarget.token});
 const boost=(id,phase,item='SPEED_15M')=>({type:'BOOST_REINFORCEMENT',reinforcementId:id,phase,item});
 const recall=id=>({type:'RECALL_REINFORCEMENT',reinforcementId:id});
 const rec=id=>root1+'/reinforcements/'+id,ret=id=>root1+'/reinforcementReturns/'+id,index=root1+'/reinforcementIndexes/DEF';
 const workers=api.internalWarMaintenance,cityWorker=api.internalCityMaintenance.runCityDeadlineBatch;
 const troops=(u)=>raw(u).troops['INFANTRY:1'];
 const preserve=u=>assert.equal(troops(u).available+troops(u).wounded,2400);

 const W=require('../lib/warProperties'),T=require('../lib/matchup'),G=require('../lib/garrison');
 const doctrine=(slot,mode)=>({type:'SET_WAR_DOCTRINE',slot,doctrine:mode});
 const station={type:'STATION_CITY_GARRISON',slot:1},replenish={type:'REPLENISH_CITY_GARRISON'},release={type:'RELEASE_CITY_GARRISON'};
 const setTemplate=(u,slot,hero,units)=>{const x=clone(raw(u));x.formations[String(slot)]={hero,units};assertPlayerIntegrity(x);docs.set(player(u),x);};
 const troop=(u,k)=>raw(u).troops[k],sumTroops=(u,k)=>troop(u,k).available+troop(u,k).wounded;
 const p=(i,c,a,adaptive=true,score=1000)=>({infantry:i,cavalry:c,archer:a,adaptive,troopScore:score});
 const side=(score,profile)=>({score,profile});
 assert.equal(T.matchupBasisPoints(p(100,0,0),p(0,100,0)),1200);
 assert.equal(T.matchupBasisPoints(p(100,0,0),p(0,0,100)),-1200);
 assert.equal(T.matchupBasisPoints(p(100,100,100),p(0,0,300)),0);
 assert.equal(T.matchupBasisPoints(p(100,0,0,false),p(0,100,0)),0);
 const example=T.resolveMatch([side(1000,p(0,100,0))],[side(1050,p(0,0,100,false))]);
 assert.equal(example.attackEffective,1120);assert(example.attackerWon);assert.equal(example.defenseEffective,1050);
 assert.equal(T.resolveMatch([side(1000,p(0,100,0))],[{score:1050}]),undefined,'legacy battle must remain unchanged');
 assert.throws(()=>T.checkMatch({...example,attackDelta:999},1000,1050),/MATCHUP_RESULT_INTEGRITY/);
 const support=T.resolveMatch([side(1000,p(0,100,0))],[side(800,p(0,0,100,false,500)),side(250,p(100,0,0,false,200))]);
 assert.equal(support.attackDelta,0,'mixed defensive coalition changes the opponent relation mechanically');
 assert.equal(T.resolveMatch([side(1000,p(100,0,0,false))],[side(1000,p(0,100,0,false))]),undefined);
 console.log('PASS bounded signed fictional matchup, favorable and unfavorable cases, even distribution, coalition mix, legacy/no-adaptive neutral, canonical forged result rejection');
 setTemplate('host',1,1,{'ARCHER:1':500});
 await run('enemy',doctrine(1,'ADAPTIVE'));
 const before=await sync('host'),snap=clone([...docs]);
 await call('host','previewGameAction',{expectedRevision:before.state.revision,action:station});assert.deepEqual([...docs],snap);
 const req={operationId:randomUUID(),expectedRevision:before.state.revision,action:station};
 const replies=await Promise.all(Array.from({length:20},()=>call('host','gameAction',req)));
 assert.equal(replies.filter(r=>!r.replayed).length,1);
 const stationed=await sync('host');assert.equal(stationed.state.standingGarrison.units['ARCHER:1'],500);
 assert.equal(troop('host','ARCHER:1').available,1900);assert.equal(stationed.derived.camp.occupied,before.derived.camp.occupied);assert.equal(stationed.derived.power,before.derived.power);
 assert.equal(stationed.derived.military.totals.stationed,500);assert.equal(stationed.derived.military.totals.away,0);
 const replacement={type:'SET_GARRISON_PLAN',slot:2,hero:2,units:{'INFANTRY:1':160,'CAVALRY:1':300,'ARCHER:1':250}};
 const prev=clone([...docs]),preview=await call('host','previewGameAction',{expectedRevision:stationed.state.revision,action:replacement});
 assert.deepEqual([...docs],prev);
 const comparison=preview.fieldAction.garrisonComparison;
 assert.equal(comparison.before.count,500);assert.equal(comparison.after.count,710);
 assert.equal(comparison.before.hero,1);assert.equal(comparison.after.hero,2);
 assert.deepEqual(comparison.availableDelta,{'INFANTRY:1':-160,'CAVALRY:1':-300,'ARCHER:1':250});
 const replaceReq={operationId:randomUUID(),expectedRevision:stationed.state.revision,action:replacement};
 const replaced=await Promise.all(Array.from({length:20},()=>call('host','gameAction',replaceReq)));
 assert.equal(replaced.filter(r=>!r.replayed).length,1);
 const replacementState=await sync('host');
 assert.deepEqual(replacementState.state.standingGarrison.units,replacement.units);
 assert.deepEqual(replacementState.state.formations['2'],{hero:2,units:replacement.units});
 assert.equal(replacementState.derived.camp.occupied,before.derived.camp.occupied);
 assert.equal(replacementState.derived.power,before.derived.power);
 assert.equal(troop('host','INFANTRY:1').available,2240);assert.equal(troop('host','ARCHER:1').available,2150);assert.equal(troop('host','CAVALRY:1').available,2100);
 assert.equal(G.garrisonView(raw('host'),clock).strength.defense,comparison.after.defense);
 const locked=clone(raw('host'));locked.heroes['3'].unlocked=false;
 assert(!G.garrisonPlanning(locked).heroes.includes(3));
 for(const [action,reason] of [
  [{...replacement,units:{'ARCHER:1':99}},'FORMATION_NOT_READY'],
  [{...replacement,units:{'ARCHER:1':2800}},'FORMATION_CAPACITY'],
  [{...replacement,units:{'ARCHER:1':2401}},'NOT_ENOUGH_AVAILABLE'],
  [{...replacement,hero:10},'HERO_REQUIREMENTS'],
  [{...replacement,hero:0},'INVALID_GARRISON'],
  [{...replacement,units:{'SIEGE:1':100}},'INVALID_GARRISON']
 ]){
  const saved=clone(raw('host'));await assert.rejects(game('host',replacementState,action),err(reason));assert.deepEqual(raw('host'),saved);
 }
 await assert.rejects(game('host',stationed,replacement),err('REVISION_CONFLICT'));
 await run('host',{type:'SET_GARRISON_PLAN',slot:1,hero:1,units:{'ARCHER:1':500}});
 setTemplate('host',2,2,{'CAVALRY:1':800});
 assert.equal(troop('host','ARCHER:1').available,1900);
 assert.equal(troop('host','INFANTRY:1').available,2400);assert.equal(troop('host','CAVALRY:1').available,2400);
 console.log('PASS atomic garrison replacement with exact tier ledger, preview score, 20 retries, stale revision, invalid plans and full conservation');
 await assert.rejects(run('host',station),err('GARRISON_ALREADY_STATIONED'));
 await assert.rejects(run('host',replenish),err('GARRISON_REPLENISH_UNAVAILABLE'));
 await assert.rejects(run('host',{type:'CLEAR_FORMATION',slot:1}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('host',doctrine(1,'ADAPTIVE')),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('host',{type:'ASSIGN_WEAPON',hero:1,weapon:0}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('host',{type:'SET_CITY_GARRISON',slot:2}),err('GARRISON_ALREADY_STATIONED'));
 await assert.rejects(run('host',{type:'RELOCATE_CITY',x:501,y:521}),err('KINGDOM_ACTIVE_WORK'));
 await run('host',doctrine(2,'CAVALRY_WING'));
 const corrupted=clone(raw('host'));corrupted.standingGarrison.units['ARCHER:1']++;assert.throws(()=>assertPlayerIntegrity(corrupted),/STATE_INTEGRITY_FAILED/);
 console.log('PASS standing home garrison read-only preview and 20 idempotent requests, reservation/camp/power conservation, distinct stationed ledger, conflicting actions and relocation denied, unrelated corps allowed');
 // Find an actual close fictional match where the new adaptive rule changes the outcome.
 const dTerms=W.corpsTerms(raw('host'),1,clock,raw('host').standingGarrison.units,1);
 let selected=0,expected;
 for(let n=100;n<=2400;n++){
  const at=W.corpsTerms(raw('enemy'),1,clock,{'CAVALRY:1':n},1),m=T.resolveMatch([side(at.attackScore,T.profileFor(at,'ATTACK'))],[side(dTerms.defenseScore,T.profileFor(dTerms,'CITY_DEFENSE'))]);
  if(at.attackScore<=dTerms.defenseScore&&m.attackerWon){selected=n;expected=m;break;}
 }
 assert(selected>0,'fixture must create a close battle with a reversed outcome');
 setTemplate('enemy',1,1,{'CAVALRY:1':selected});
 const target=await tile('enemy',500);const launchAction={type:'START_CITY_MARCH',x:500,y:520,slot:1,targetToken:target.cityTarget.token};
 const quote=await call('enemy','previewGameAction',{expectedRevision:(await sync('enemy')).state.revision,action:launchAction});
 assert(!JSON.stringify(quote).includes('defenseProfile'));assert(!JSON.stringify(quote).includes('attackerWon'));
 let attack=(await run('enemy',launchAction)).state.cityMarch,def=raw('host').cityMarch;
 assert(!raw('host').standingGarrison);assert.equal(def.standingSince,stationed.state.standingGarrison.assignedAtMs);
 assert.equal(troop('host','ARCHER:1').available,1900);
 assert.equal(def.units['ARCHER:1'],500);assert.equal(def.profile.archer,500);
 await assert.rejects(run('host',release),err('GARRISON_RELEASE_UNAVAILABLE'));
 await assert.rejects(run('host',replacement),err('MARCH_PARTY_BUSY'));assert.deepEqual(G.garrisonPlanning(raw('host')).slots,[]);
 const forged=clone(raw('host'));forged.cityMarch.profile.archer++;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 clock=attack.arriveAtMs;const workersRun=await Promise.all(Array.from({length:15},()=>cityWorker(w.REALM)));assert.equal(workersRun.reduce((a,v)=>a+v.arrivals,0),1);
 const ar=raw('enemy').cityReports.at(-1),dr=raw('host').cityReports.at(-1);
 assert.equal(ar.outcome,'VICTORY');assert.equal(dr.outcome,'DEFEAT');assert.deepEqual(ar.match,expected);assert.deepEqual(dr.match,expected);
 assert.deepEqual(dr.troopReceipt,{'ARCHER:1':{sent:500,wounded:125}});
 assert.deepEqual(ar.troopReceipt,{'CAVALRY:1':{sent:selected,wounded:Math.floor(selected*0.08)}});
 const dossier=(await sync('host')).derived.military.command.reports.find(r=>r.id===dr.id);
 assert.deepEqual(dossier.troopReceipt,dr.troopReceipt);
 const dispatch=(await call('host','getRoyalDispatches')).messages.find(m=>m.military?.ref===dossier.ref);
 assert.deepEqual(dispatch.military.troopReceipt,dr.troopReceipt);
 for(const bad of [null,[],{'ARCHER:1':{sent:500,wounded:124}},{'SIEGE:1':{sent:500,wounded:125}},{'ARCHER:1':{sent:500,wounded:125,foreign:1}}]){
  const forged=clone(raw('host'));forged.cityReports.at(-1).troopReceipt=bad;assert.throws(()=>assertPlayerIntegrity(forged),/STATE_INTEGRITY_FAILED/);
 }
 const legacy=clone(raw('host'));delete legacy.cityReports.at(-1).troopReceipt;assertPlayerIntegrity(legacy);
 const fake=clone(raw('enemy'));fake.cityReports.at(-1).troopReceipt={'ARCHER:1':{sent:selected,wounded:Math.floor(selected*0.08)}};
 assert.throws(()=>assertPlayerIntegrity(fake),/STATE_INTEGRITY_FAILED/,'active returning duty must match tier receipt');
 console.log('PASS private per-tier report in battle archive and mailbox, legacy compatibility, forged receipt and return-ledger mismatch denied');
 assert.equal(raw('host').standingGarrison.units['ARCHER:1'],375);assert.equal(troop('host','ARCHER:1').wounded,125);assert.equal(troop('host','ARCHER:1').available,1900);
 assert.equal((await sync('host')).derived.camp.occupied,before.derived.camp.occupied);
 const r0=await sync('host'),rq={operationId:randomUUID(),expectedRevision:r0.state.revision,action:replenish};
 const rp=await Promise.all(Array.from({length:10},()=>call('host','gameAction',rq)));assert.equal(rp.filter(v=>!v.replayed).length,1);
 assert.equal(raw('host').standingGarrison.units['ARCHER:1'],500);assert.equal(troop('host','ARCHER:1').available,1775);assert.equal(troop('host','ARCHER:1').wounded,125);
 console.log('PASS real callable battle winner reversed by adaptive profile, no opponent leak in preview, frozen standing garrison moved once, concurrent settlement and replenishment, hospital/army conservation');
 clock+=24*3600000;await Promise.all(users.map(sync));
 attack=(await start()).state.cityMarch;const original=clone(raw('host').cityMarch.units);
 clock+=1000;await run('enemy',{type:'RECALL_CITY_MARCH',marchId:attack.id});
 assert.deepEqual(raw('host').standingGarrison.units,original);assert.equal(raw('host').cityReports.at(-1).outcome,'RECALLED');assert.equal(raw('host').cityReports.at(-1).match,undefined);
 assert.equal(troop('host','ARCHER:1').wounded,125);
 console.log('PASS recall returns entire standing garrison without extra injuries or match disclosure');
 // Huddle multiple players in a rally, with an allied adaptive reinforcement, against the fixed home garrison.
 clock+=24*3600000;await Promise.all(users.map(sync));
 await run('enemy2',doctrine(1,'ADAPTIVE'));await run('ally1',doctrine(1,'ADAPTIVE'));
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 const board=async()=>(await call('enemy','getAllianceRally')).rally;
 let r=await board();await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();
 clock+=2*60000;await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 assert.equal(r.defenseScore,null);assert.equal(r.defenseProfile,undefined);assert.equal(r.match,undefined);
 const guard=clone(raw('host').rallyDuty);assert(guard.standingSince!==undefined);assert(!raw('host').standingGarrison);
 const reinforcement=(await run('ally1',await send('ally1'))).state.supportDuty;assert(reinforcement.arriveAtMs<=r.arriveAtMs);
 const computed=T.resolveMatch(r.entries.map(e=>side(e.score,e.profile)),[side(guard.score,guard.profile),side(reinforcement.score,reinforcement.profile)]);
 assert(computed);clock=r.arriveAtMs;
 await Promise.all(Array.from({length:10},()=>sync('ally1')));
 const closed=await board();assert.deepEqual(closed.match,computed);assert.equal(closed.outcome,computed.attackerWon?'VICTORY':'DEFEAT');
 assert.equal(closed.defenseScore,guard.score+reinforcement.score);
 assert.deepEqual(raw('host').rallyReports.at(-1).troopReceipt,{'ARCHER:1':{sent:500,wounded:Math.floor(500*(computed.attackerWon?25:8)/100)}});
 assert.deepEqual(raw('ally1').supportReports.at(-1).troopReceipt,{'INFANTRY:1':{sent:1000,wounded:Math.floor(1000*(computed.attackerWon?25:8)/100)}});
 assert.deepEqual(raw('host').rallyReports.at(-1).match,computed);assert.deepEqual(raw('ally1').supportReports.at(-1).match,computed);
 assert.equal(raw('ally1').supportReports.at(-1).outcome,computed.attackerWon?'DEFEAT':'VICTORY');
 assert.equal(raw('host').standingGarrison.units['ARCHER:1'],500-Math.floor(500*(computed.attackerWon?25:8)/100));
 const record=clone(docs.get(root1+'/allianceRallies/WAR'));
 assert(record?.match);record.match.defenseEffective++;assert.throws(()=>R.checkRallyRecord(record,'WAR'),/MATCHUP_RESULT_INTEGRITY/);
 for(const u of users)assertPlayerIntegrity(raw(u));
 console.log('PASS rally and arrived allied reserves share one canonical matchup outcome, same hospital results, defender profile hidden until settlement, standing survivors restored');
 const g=clone(raw('host').standingGarrison),available=troop('host','ARCHER:1').available;
 await run('host',release);assert(!raw('host').standingGarrison);assert.equal(troop('host','ARCHER:1').available,available+g.units['ARCHER:1']);
 assert.equal((await sync('host')).derived.camp.occupied,before.derived.camp.occupied);
 await assert.rejects(run('host',release),err('GARRISON_RELEASE_UNAVAILABLE'));
 console.log('PASS explicit release restores only surviving stationed units exactly once; every account passes integrity');

 // A stationary home garrison must not block another independently commanded corps or make its city immune.
 clock+=24*3600000;await Promise.all(users.map(sync));
 await run('host',station);
 setTemplate('enemy',1,1,{'INFANTRY:1':500});
 const hostAttack=(await run('host',{type:'START_CITY_MARCH',x:470,y:520,slot:2,targetToken:(await tile('host',470)).cityTarget.token})).state.cityMarch;
 assert.equal(hostAttack.slot,2);assert(raw('host').standingGarrison);
 const availablePlan=G.garrisonPlanning(raw('host'));assert(!availablePlan.slots.includes(2));assert(!availablePlan.heroes.includes(2));
 assert(availablePlan.slots.includes(1)&&availablePlan.heroes.includes(1));
 await assert.rejects(run('host',replacement),err('FORMATION_OR_HERO_AWAY'));
 const incoming=(await start()).state.cityMarch,far=(await run('ally3',await send('ally3'))).state.supportDuty;
 assert(!raw('host').standingGarrison&&C.cityDuties(raw('host')).length===2);
 clock+=1000;const fast=(await run('enemy',{type:'BOOST_CITY_MARCH',marchId:incoming.id,phase:'OUTBOUND',item:'SPEED_15M'})).state.cityMarch;
 assert(fast.arriveAtMs<far.arriveAtMs);
 clock=fast.arriveAtMs;await sync('ally3');
 const late=raw('ally3').supportReports.at(-1),actual=raw('enemy').cityReports.at(-1);
 assert.deepEqual(late.troopReceipt,{'INFANTRY:1':{sent:1000,wounded:0}});
 assert.equal(late.outcome,'LATE');assert.equal(late.match,undefined);assert.equal(late.wounded,0);assert.equal(actual.match.defenders.length,1);
 assert(raw('host').standingGarrison);assertPlayerIntegrity(raw('host'));
 console.log('PASS standing garrison coexists with unrelated outgoing corps and incoming defense; overtaken reinforcement excluded from matchup with no injury or disclosure');
 clock+=24*3600000;await Promise.all(users.map(sync));
 // Refill after the city battle and verify recall path for an adaptive group.
 if(G.replenishQuote(raw('host')).eligible)await run('host',replenish);
 const guardBefore=clone(raw('host').standingGarrison);
 await run('enemy',{type:'OPEN_RALLY',x:500,y:520,slot:1,targetToken:(await tile('enemy',500)).cityTarget.token});
 r=await board();await run('enemy2',{type:'JOIN_RALLY',rallyId:r.id,rallyRevision:r.revision,slot:1});r=await board();
 clock+=2*60000;await run('enemy',{type:'LAUNCH_RALLY',rallyId:r.id,rallyRevision:r.revision});r=await board();
 clock+=1000;await run('enemy',{type:'RECALL_RALLY',rallyId:r.id,rallyRevision:r.revision});
 assert.deepEqual(raw('host').standingGarrison,guardBefore);assert.equal((await board()).match,undefined);
 assert.equal(raw('host').rallyReports.at(-1).match,undefined);
 for(const u of users)assertPlayerIntegrity(raw(u));
 console.log('PASS adaptive rally recall restores persistent home guards unchanged, preserves privacy, and all accounts pass final integrity');
 // A real mixed-tier defense produces the same per-tier counts in reservation, hospital and report.
 clock+=24*3600000;await Promise.all(users.map(sync));
 const mixed={type:'SET_GARRISON_PLAN',slot:1,hero:1,units:{'INFANTRY:1':113,'CAVALRY:1':211,'ARCHER:1':157}};
 const mixedBefore=await sync('host');assert.equal(mixedBefore.derived.camp.occupied,before.derived.camp.occupied);
 await run('host',mixed);
 const garrison=clone(raw('host').standingGarrison),oldHospital=Object.fromEntries(Object.keys(mixed.units).map(k=>[k,troop('host',k).wounded]));
 const finalAttack=(await start()).state.cityMarch;assert.deepEqual(raw('host').cityMarch.units,mixed.units);
 clock=finalAttack.arriveAtMs;await cityWorker(w.REALM);
 const finalReport=raw('host').cityReports.at(-1),rate=finalReport.outcome==='VICTORY'?8:25;
 for(const [key,n] of Object.entries(garrison.units)){
  const w=Math.floor(n*rate/100);assert.deepEqual(finalReport.troopReceipt[key],{sent:n,wounded:w});
  assert.equal(troop('host',key).wounded-oldHospital[key],w);
  assert.equal(raw('host').standingGarrison.units[key],n-w);
 }
 assertPlayerIntegrity(raw('host'));
 const ui=fs.readFileSync(path.resolve(__dirname,'../../../app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt'),'utf8');
 for(const expected of ['standingGarrisonBoard(g,board,snap)','editFormationPlan(snap,military,formations[i],planning)','result.canStation(hero(),minUnits)','quote(forceAction("SET_GARRISON_PLAN"','garrisonComparison','garrisonDetail','d.troopReceipt?.let'])assert(ui.includes(expected),expected);
 console.log('PASS mixed three-class defense settles each tier exactly to hospital and standing survivors; UI action and receipt contracts linked (static UI checks)');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
