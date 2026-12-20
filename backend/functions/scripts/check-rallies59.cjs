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
 const R=require('../lib/rallies'),W=require('../lib/warProperties');
 const users=['captain','member','defender','outsider'];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:500+i*4,y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=15;s.resources={wheat:1000000,iron:1000000,gold:1000000};
  s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':uid==='defender'?500:1000}},'2':{hero:1,units:{'INFANTRY:1':1100}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 const sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a),board=u=>call(u,'getAllianceRally');
 await command('captain','CREATE','AAA',0,null,'OPEN');await command('member','JOIN','AAA',1);
 await run('defender',{type:'SET_CITY_GARRISON',slot:1});
 const a=await sync('captain'),tile=await call('captain','getWorldTile',{x:508,y:520});
 assert(tile.rallyOptions[0].eligible,JSON.stringify(tile.rallyOptions));
 const open={type:'OPEN_RALLY',x:508,y:520,slot:1,targetToken:tile.cityTarget.token};
 const saved=clone([...docs]);const quote=await call('captain','previewGameAction',{expectedRevision:a.state.revision,action:open});assert.deepEqual([...docs],saved);assert.equal(quote.balanceDelta.wheat,-tile.rallyOptions[0].cost.wheat);
 const req={operationId:randomUUID(),expectedRevision:a.state.revision,action:open};const results=await Promise.all(Array.from({length:20},()=>call('captain','gameAction',req)));assert.equal(results.filter(x=>!x.replayed).length,1);
 let r=(await board('captain')).rally;assert.equal(r.members,1);assert.equal(r.units,1000);assert.equal(docs.get(player('captain')).troops['INFANTRY:1'].available,200);assert.deepEqual((await board('outsider')).rally,null);
 const act=(type,extra={})=>({type,rallyId:r.id,rallyRevision:r.revision,...extra});
 await assert.rejects(run('outsider',act('JOIN_RALLY',{slot:1})),err('RALLY_NOT_MEMBER'));
 await assert.rejects(run('member',{...act('JOIN_RALLY',{slot:1}),rallyRevision:r.revision+1}),err('RALLY_REVISION_CONFLICT','aborted'));
 await assert.rejects(run('captain',act('LAUNCH_RALLY')),err('RALLY_LAUNCH_NOT_READY'));
 const memberBefore=await sync('member');await run('member',act('JOIN_RALLY',{slot:1}));r=(await board('captain')).rally;
 assert.equal(r.units,2000);assert.equal(r.members,2);assert.equal((await sync('member')).derived.camp.occupied,memberBefore.derived.camp.occupied);assert.equal((await sync('member')).derived.power,memberBefore.derived.power);
 const assembled=await board('member'),oldMember=clone(docs.get(player('member')));
 assert.equal(assembled.rally.assembly.missing,0);
 assert.equal(assembled.rally.assembly.freeUnits,r.capacity-2000);
 assert.equal(assembled.swapOptions.length,2);
 assert.equal(assembled.swapOptions[0].cost.wheat,100);
 assert.equal(assembled.swapOptions[0].cost.iron,25);
 assert.equal(assembled.swapOptions[0].cost.gold,0);
 assert.equal(assembled.swapOptions[0].eligible,true);
 assert(!JSON.stringify(assembled.swapOptions).includes('targetUid'));
 const change=act('SWAP_RALLY_CORPS',{slot:2});
 const swapRequest={expectedRevision:oldMember.revision,operationId:randomUUID(),action:change};
 const beforeSwap=clone([...docs]);
 const swapQuote=await call('member','previewGameAction',{expectedRevision:oldMember.revision,action:change});
 assert.deepEqual(swapQuote.balanceDelta,{wheat:-100,iron:-25,gold:0});
 assert.equal(swapQuote.fieldAction.swap.previousSlot,1);
 assert.equal(swapQuote.fieldAction.rally.units,2100);
 for(const [alter,reason] of [[{slot:0},'INVALID_RALLY'],[{slot:1},'RALLY_SAME_CORPS'],[{slot:3},'FORMATION_NOT_READY'],[{rallyRevision:r.revision-1},'RALLY_REVISION_CONFLICT'],[{gold:1},'INVALID_ACTION_FIELDS']]){
  await assert.rejects(call('member','gameAction',{...swapRequest,action:{...change,...alter},operationId:randomUUID()}),err(reason));
 }
 assert.deepEqual([...docs],beforeSwap);
 const swapped=await Promise.all(Array.from({length:20},()=>call('member','gameAction',swapRequest)));
 assert.equal(swapped.filter(x=>!x.replayed).length,1);
 const afterSwap=clone(docs.get(player('member')));
 assert.equal(afterSwap.troops['INFANTRY:1'].available,100);
 assert.equal(afterSwap.resources.wheat,oldMember.resources.wheat-100);
 assert.equal(afterSwap.rallyDuty.joinedAtMs,oldMember.rallyDuty.joinedAtMs);
 assert.equal(afterSwap.rallyDuty.slot,2);
 assert.deepEqual(afterSwap.rallyReports,oldMember.rallyReports);
 r=(await board('captain')).rally;
 assert.equal(r.revision,change.rallyRevision+1);
 assert.equal(r.members,2);
 const oldLeader=r.captain;
 await run('member',act('SWAP_RALLY_CORPS',{slot:1}));
 assert.deepEqual(docs.get(player('member')).resources,afterSwap.resources);
 assert.deepEqual(docs.get(player('member')).troops,oldMember.troops);
 r=(await board('captain')).rally;
 for(const slot of [2,1]){
  await run('captain',act('SWAP_RALLY_CORPS',{slot}));r=(await board('captain')).rally;
  assert.equal(r.captain,oldLeader);assert.equal(r.members,2);assert.equal(r.expiresAtMs,assembled.rally.expiresAtMs);
 }
 const predicted=r.assembly.firstArrivalMs;
 console.log('PASS 90 rally replacement: captain and member, malformed and stale rejection, private preview, 20 retries, incremental cost, no refunds, conserved reservations');
 await assert.rejects(run('member',act('LAUNCH_RALLY')),err('RALLY_STAFF_REQUIRED'));
 await assert.rejects(command('member','LEAVE','AAA',2),err('RALLY_MEMBERSHIP_LOCKED'));
 await assert.rejects(run('member',{type:'RELOCATE_CITY',x:505,y:521}),err('KINGDOM_ACTIVE_WORK'));
 await assert.rejects(run('member',{type:'CLEAR_FORMATION',slot:1}),err('FORMATION_OR_HERO_AWAY'));
 await assert.rejects(run('member',{type:'SHIELD',item:'SHIELD_8H'}),err('MARCH_PARTY_BUSY'));
 let tmp=clone(docs.get(player('captain'))),q=W.corpsTerms(tmp,1,clock);tmp.equippedHero=0;tmp.equippedWeapon=0;assert.equal(W.corpsTerms(tmp,1,clock).attackScore,q.attackScore);
 const load=clone(tmp);load.heroes['2']={...load.heroes['1'],level:20};load.weapons['1']={level:12,owned:true};load.weapons['2']={level:20,owned:true};load.heroLoadouts={'1':1,'2':2};load.equippedHero=2;load.equippedWeapon=2;
 const terms=W.corpsTerms(load,1,clock);assert.equal(terms.weapon,1);assert(terms.propertySources.some(x=>x.source==='WEAPON'&&x.property==='INFANTRY'));assert(!terms.propertySources.some(x=>x.source==='WEAPON'&&x.property==='CAVALRY'));
 load.equippedHero=1;load.equippedWeapon=1;assert.equal(W.corpsTerms(load,1,clock).attackScore,terms.attackScore);
 assert(R.rallyTravel({x:0,y:0},{x:10,y:0},14)<R.rallyTravel({x:0,y:0},{x:10,y:0},8));
 const speedState=clone(tmp);speedState.formations['1']={hero:1,units:{'CAVALRY:1':100,'INFANTRY:1':100}};assert.equal(W.corpsTerms(speedState,1,clock).speed,8);speedState.formations['1'].units={'CAVALRY:1':200};assert.equal(W.corpsTerms(speedState,1,clock).speed,14);
 console.log('PASS rally preview, idempotency, capacity, membership, hero/corps identity and troop conservation while assembled');
 clock+=R.RALLY_RULES.minAssemblyMs;
 const defenderPath=player('defender'),defenderBefore=clone(docs.get(defenderPath));docs.set(defenderPath,{...defenderBefore,shieldUntilMs:clock+3600000});
 await assert.rejects(run('captain',act('LAUNCH_RALLY')),err('MARCH_SHIELDED'));assert.equal((await board('captain')).rally.phase,'ASSEMBLY');docs.set(defenderPath,defenderBefore);
 await run('captain',act('LAUNCH_RALLY'));r=(await board('captain')).rally;
 assert.equal(r.arriveAtMs,predicted);
 assert.deepEqual((await board('member')).swapOptions,[]);
 await assert.rejects(run('member',act('SWAP_RALLY_CORPS',{slot:2})),err('RALLY_ASSEMBLY_CLOSED'));
 assert.equal(r.phase,'MARCHING');assert.equal(r.defenseScore,null);
 const recordPath=root1+'/allianceRallies/AAA',record=clone(docs.get(recordPath));const forged=clone(record);Object.values(forged.entries)[0].speed=3;assert.throws(()=>R.checkRallyRecord(forged,'AAA'),err('RALLY_RECORD_INTEGRITY'));
 assert(!JSON.stringify(r).includes('targetUid')&&!JSON.stringify(r).includes('targetToken')&&!JSON.stringify(r).includes('epoch'));assert.equal(docs.get(player('defender')).rallyDuty.role,'DEFENDER');assert.equal(docs.get(player('defender')).troops['INFANTRY:1'].available,700);
 await assert.rejects(run('defender',{type:'SET_CITY_GARRISON',slot:0}),err('MARCH_PARTY_BUSY'));
 clock=r.arriveAtMs;const finished=await Promise.all(Array.from({length:25},(_,i)=>sync(users[i%3])));
 assert(finished.every(x=>x.state.rallyReports.length===1));r=(await board('captain')).rally;assert.equal(r.phase,'CLOSED');assert(r.defenseScore>0);
 for(const uid of users.slice(0,2)){const s=docs.get(player(uid));assert.equal(s.rallyReports.length,1);assert(s.rallyDuty.returnAtMs>clock);assert.equal(s.troops['INFANTRY:1'].available+R.rallyAway(s),1200);}
 clock=Math.max(...users.slice(0,2).map(uid=>docs.get(player(uid)).rallyDuty.returnAtMs));for(const uid of users.slice(0,3)){const s=(await sync(uid)).state;assert(!s.rallyDuty);assert.equal(s.troops['INFANTRY:1'].available+s.troops['INFANTRY:1'].wounded,1200);}
 console.log('PASS shared launch, defender reservation, hidden score, concurrent one-time settlement, timed returns, conserved personnel');
 clock+=24*3600000;await run('captain',open);r=(await board('captain')).rally;await run('member',act('JOIN_RALLY',{slot:1}));r=(await board('captain')).rally;await run('member',act('LEAVE_RALLY'));r=(await board('captain')).rally;
 assert.equal(r.members,1);assert(!(await sync('member')).state.rallyDuty);
 await assert.rejects(run('member',act('JOIN_RALLY',{slot:1})),err('RALLY_ALREADY_JOINED'));
 await run('captain',act('CANCEL_RALLY'));assert(!(await sync('captain')).state.rallyDuty);
 await run('captain',open);r=(await board('captain')).rally;clock=r.expiresAtMs;await sync('captain');assert.equal((await board('captain')).rally.outcome,'EXPIRED');assert(!(await sync('captain')).state.rallyDuty);
 console.log('PASS leave, duplicate rejoin rejection, captain cancellation, deadline expiry and release');
 console.log('PASS alliance rally API: equipment isolation, speed, membership pin, shield revalidation, private fields and malformed record rejection');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
