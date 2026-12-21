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
 const C=require('../lib/characterCommand'),S=require('../lib/strategy'),W=require('../lib/warProperties');
 const raw=u=>docs.get(player(u)),sync=u=>call(u,'syncState'),run=async(u,a)=>game(u,await sync(u),a);
 const u='captain',target='opponent';
 for(const [i,id] of [u,target].entries()){
  await sync(id);await call(id,'joinWorld');const p=clone(raw(id)),cell=clone(docs.get(cp(p.home)));docs.delete(cp(p.home));
  p.home={realm:w.REALM,x:400+i*100,y:520};docs.set(cp(p.home),{...cell,x:p.home.x,y:520});
  for(const k of Object.keys(p.buildings))p.buildings[k]=20;
  p.resources={wheat:1000000,iron:1000000,gold:1000000};p.research.TRAINING=6;
  p.troops['INFANTRY:1']={available:1200,wounded:0};p.troops['CAVALRY:1']={available:600,wounded:0};
  p.heroes['2'].unlocked=true;p.heroes['2'].stars=1;p.heroes['3'].unlocked=true;p.heroes['3'].stars=1;
  p.weapons['1']={owned:true,level:4,refine:1};p.weapons['2']={owned:true,level:10,refine:2};p.equippedHero=1;p.equippedWeapon=1;p.heroLoadouts={'1':1,'2':2,'3':0};
  p.formations={'1':{hero:1,units:{'INFANTRY:1':200}},'2':{hero:2,units:{'CAVALRY:1':200}}};
  docs.set(player(id),p);await sync(id);
 }
 const plan={type:'SET_HERO_LOADOUTS',loadouts:{'1':2,'2':1,'3':0}};
 const start=await sync(u),before=clone([...docs]),revision=start.state.revision;
 const quote=await call(u,'previewGameAction',{expectedRevision:revision,action:plan});
 assert.deepEqual([...docs],before);assert.deepEqual(quote.balanceDelta,{wheat:0,iron:0,gold:0});
 assert.deepEqual(quote.equipmentPreview.assignments,plan.loadouts);
 assert.equal(quote.equipmentPreview.changes.length,2);assert.equal(quote.equipmentPreview.corps.length,2);
 const nextCopy=clone(start.state);C.commitEquipmentPlan(nextCopy,plan.loadouts);
 for(const row of quote.equipmentPreview.corps){
  assert.equal(row.attackBefore,W.corpsTerms(start.state,row.slot,clock).attackScore);
  assert.equal(row.attackAfter,W.corpsTerms(nextCopy,row.slot,clock).attackScore);
  assert.notEqual(row.attackBefore,row.attackAfter);
 }
 for(const [loadouts,reason] of [[[],'INVALID_LOADOUT'],[{'1':1,'2':1,'3':0},'WEAPON_ASSIGNED'],[{'1':3,'2':1,'3':0},'WEAPON_REQUIREMENTS'],[{'1':2,'2':1},'LOADOUT_ROSTER_CHANGED'],[{'1':2,'2':1,'10':0},'LOADOUT_ROSTER_CHANGED'],[{'1':2,'2':1,'3':-1},'INVALID_LOADOUT'],[{'1':2,'2':1,'3':1.1},'INVALID_LOADOUT'],[JSON.parse('{"1":2,"2":1,"__proto__":0}'),'INVALID_LOADOUT']]){
  await assert.rejects(call(u,'previewGameAction',{expectedRevision:revision,action:{type:plan.type,loadouts}}),err(reason));
 }
 assert.deepEqual([...docs],before);
 const req={operationId:randomUUID(),expectedRevision:revision,action:plan};
 const replies=await Promise.all(Array.from({length:20},()=>call(u,'gameAction',req)));
 assert.equal(replies.filter(x=>!x.replayed).length,1);
 assert.equal(raw(u).equippedHero,1);assert.equal(raw(u).equippedWeapon,2);
 assert.deepEqual(C.equipmentAssignments(raw(u)),plan.loadouts);
 assert.deepEqual(raw(u).weapons,start.state.weapons);assert.deepEqual(raw(u).resources,start.state.resources);
 await assert.rejects(call(u,'gameAction',{...req,operationId:randomUUID()}),err('REVISION_CONFLICT'));
 const r=await sync(u),record=r.derived.military.characters;
 assert.equal(record.heroes[0].equipmentBonus.attack,S.heroStats(raw(u),1).attack-S.heroStats(raw(u),1,false).attack);
 assert.equal(record.weapons[1].owner,1);assert.deepEqual(record.heroes[0].presets,[1]);
 assert.equal(r.derived.military.warCorps.corps[0].attackScore,quote.equipmentPreview.corps[0].attackAfter);
 console.log('PASS 81 atomic hero equipment: exact roster, eight invalid plans, no writes on preview, 20 receipt replays, revision guard, unique ownership, combat preview equals committed terms');
 const tile=await call(u,'getWorldTile',{x:500,y:520});
 await run(u,{type:'START_CITY_MARCH',x:500,y:520,slot:1,targetToken:tile.cityTarget.token});
 const active=clone(raw(u).cityMarch);
 const locks=(await sync(u)).derived.military.characters;
 assert.equal(locks.heroes[0].locked,true);assert.equal(locks.heroes[0].duty.lockedScore,active.score);assert.equal(locks.weapons[1].locked,true);
 for(const action of [{type:'SET_HERO_LOADOUTS',loadouts:{'1':0,'2':1,'3':2}},{type:'ASSIGN_WEAPON',hero:3,weapon:2},{type:'EQUIP_WEAPON',weapon:0}])await assert.rejects(run(u,action),err('FORMATION_OR_HERO_AWAY'));
 await run(u,{type:'SET_HERO_LOADOUTS',loadouts:{'1':2,'2':0,'3':1}});
 assert.deepEqual(raw(u).cityMarch,active);
 const recalled=await run(u,{type:'RECALL_CITY_MARCH',marchId:active.id});
 assert.equal(recalled.derived.military.command.reports[0].ownScore,raw(u).cityReports[0].ownScore);
 clock=raw(u).cityMarch.returnAtMs;await sync(u);assert.equal((await sync(u)).derived.military.characters.heroes[0].locked,false);
 console.log('PASS 81 city duty: locked source and destination, unrelated zero-cost change, immutable dispatch snapshot, report score from canonical history, release on return');
 await run(u,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1});
 const journey=clone(raw(u).adventures.active[0]);
 assert.equal((await sync(u)).derived.military.characters.heroes[0].duty.lockedScore,journey.score);
 for(const action of [{type:'ASSIGN_WEAPON',hero:1,weapon:0},{type:'ASSIGN_WEAPON',hero:3,weapon:2},{type:'EQUIP_WEAPON',weapon:0},{type:'SET_HERO_LOADOUTS',loadouts:{'1':0,'2':0,'3':1}}])await assert.rejects(run(u,action),err('FORMATION_OR_HERO_AWAY'));
 clock=journey.endsAtMs;await sync(u);
 await run(u,{type:'STATION_CITY_GARRISON',slot:1});
 const g=(await sync(u)).derived.military.characters.heroes[0];assert(g.locked);assert.equal(g.duty.lockedScore,null);
 await assert.rejects(run(u,{type:'SET_HERO_LOADOUTS',loadouts:{'1':0,'2':0,'3':1}}),err('FORMATION_OR_HERO_AWAY'));
 await run(u,{type:'RELEASE_CITY_GARRISON'});
 assert.equal((await sync(u)).derived.military.characters.heroes[0].locked,false);
 console.log('PASS 81 royal journey and standing garrison: common equipment lock, locked journey evaluation and live garrison distinguished');
 // All commitment families use the very same lock even for heroes outside the active city role.
 const base=clone(raw(u));
 for(const [name,attach] of [
  ['CITY',s=>s.cityMarch={slot:1,hero:1}],
  ['RALLY',s=>s.rallyDuty={slot:1,hero:1}],
  ['SUPPORT',s=>s.supportDuty={slot:1,hero:1}],
  ['GARRISON',s=>s.standingGarrison={slot:1,hero:1}],
  ['FRONTIER',s=>s.frontier={regions:{},retryAtMs:0,active:{slot:1,hero:1}}],
  ['WILDLIFE',s=>s.wildlife={active:{slot:1,hero:1}}],
  ['CONTEST',s=>s.landDuty={slot:1,hero:1}],
  ['JOURNEY',s=>s.adventures={active:[{slot:1,hero:1}],completed:[],mail:[]}],
  ['TRIAL',s=>s.trials={active:{slot:1,hero:1},earned:{},history:[],retryAtMs:0}]
 ]){
  const fixture=clone(base);attach(fixture);
  assert(C.heroCommitted(fixture,1),name);assert(!C.heroCommitted(fixture,2),name);
  const old=C.equipmentAssignments(fixture);assert.equal(C.equipmentPlanError(fixture,{...old,'1':0}),'FORMATION_OR_HERO_AWAY',name);
 }
 console.log('PASS 81 common lock: all nine duty families reject changing a committed hero while unrelated heroes stay available (synthetic lock fixtures)');
 // Legacy no-active-hero weapon is not silently lost or duplicated.
 const legacy=clone(raw(u));legacy.equippedHero=0;legacy.equippedWeapon=2;legacy.heroLoadouts={'1':0,'2':0,'3':1};
 const next=E.applyAction(legacy,{type:'SET_HERO_LOADOUTS',loadouts:{'1':2,'2':0,'3':1}},'legacy81',clock);
 assert.equal(next.equippedWeapon,0);assert.equal(C.equipmentAssignments(next)['1'],2);assert.equal(legacy.equippedWeapon,2);
 const keep=E.applyAction(legacy,{type:'SET_HERO_LOADOUTS',loadouts:{'1':0,'2':0,'3':1}},'legacy82',clock);
 assert.equal(keep.equippedWeapon,2);
 console.log('PASS 81 legacy loose city weapon: explicitly transferred or preserved, no ownership duplication');
 // v100: one authenticated atomic plan with actual future mission properties.
 const s100=await sync(u),p100=s100.derived.commandPlanner.options.find(p=>p.reserve===10),b100=clone(raw(target));assert(p100&&Object.keys(p100.slots).length>=2);
 const a100={type:'SET_COMMAND_PLAN',slots:p100.slots,loadouts:p100.loadouts,reserve:p100.reserve},op100={operationId:randomUUID(),expectedRevision:s100.state.revision,action:a100},before100=clone([...docs]);
 const q100=await call(u,'previewGameAction',{expectedRevision:s100.state.revision,action:a100});assert.deepEqual([...docs],before100);assert(q100.commandPlan.readiness.ready);
 const results100=await Promise.all(Array.from({length:20},()=>call(u,'gameAction',op100)));assert.equal(results100.filter(x=>!x.replayed).length,1);
 const done100=await sync(u);assert.deepEqual(done100.state.troops,s100.state.troops);assert.deepEqual(done100.state.resources,s100.state.resources);assert.deepEqual(C.equipmentAssignments(done100.state),a100.loadouts);assert.deepEqual(raw(target),b100);
 for(const r of q100.commandPlan.rows)assert.equal(W.corpsTerms(done100.state,r.slot,clock).attackScore,r.after.attackScore);
 console.log('PASS 100 actual callable: immutable atomic roster preview, twenty concurrent receipts apply once, independent account and exact effective corps properties');

})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Date.now=originalNow);
