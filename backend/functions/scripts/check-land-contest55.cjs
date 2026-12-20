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
 const C=require('../lib/landContests'),W=require('../lib/worldLand');
 clock=Date.parse('2026-12-14T00:30:00Z');
 for(const [i,uid] of ['alpha','beta','holder','guard','outsider'].entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:500+i*4,y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=15;s.resources={wheat:1000000,iron:1000000,gold:1000000};
  s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 const tile=(u,x,y)=>call(u,'getWorldTile',{x,y}),sync=u=>call(u,'syncState'),land=async(u,type,x,y)=>game(u,await sync(u),{type,x,y,landRevision:(await tile(u,x,y)).landRevision});
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('beta','JOIN','AAA',1);await command('holder','CREATE','BBB',0,null,'OPEN');await command('guard','JOIN','BBB',1);
 await land('alpha','PLANT_FLAG',511,521);await land('alpha','CLAIM_LAND',512,521);
 await land('holder','PLANT_FLAG',515,521);await land('holder','CLAIM_LAND',514,521);await land('holder','CLAIM_LAND',513,521);
 const p={x:513,y:521},get=u=>tile(u,p.x,p.y),contestPath=root1+'/landContests/'+w.tileKey(p.x,p.y);
 // Development is paid once, gated by banner level, and cannot alter a central banner.
 const devBefore=await sync('holder'),devTile=await get('holder'),dev={type:'DEVELOP_LAND',...p,landRevision:devTile.landRevision};
 const devReq={action:dev,expectedRevision:devBefore.state.revision,operationId:randomUUID()};
 const devPreview=await call('holder','previewGameAction',{action:dev,expectedRevision:devBefore.state.revision});assert.equal(devPreview.balanceDelta.wheat,-W.LAND_DEVELOP_TIERS[0].cost.wheat);
 const deve=await Promise.all(Array.from({length:20},()=>call('holder','gameAction',devReq)));assert.equal(deve.filter(r=>!r.replayed).length,1);assert.equal((await get('holder')).territory.development,1);
 await assert.rejects(land('holder','DEVELOP_LAND',513,521),err('LAND_DEVELOP_FLAG_LEVEL'));
 await assert.rejects(land('holder','DEVELOP_LAND',515,521),err('LAND_DEVELOP_PARCEL_REQUIRED'));
 await land('holder','UPGRADE_FLAG',515,521);await land('holder','DEVELOP_LAND',513,521);
 assert.equal((await get('holder')).territory.development,2);
 console.log('PASS land development: exact paid preview, 20 retries, flag gate, protected central banner, persistent second tier');

 const make=(v,type,slot=1)=>({type,x:v.x,y:v.y,landRevision:v.landRevision,contestRevision:v.contestRevision,...(type==='RESOLVE_LAND_CONTEST'?{}:{slot})});
 const doIt=async(u,type)=>game(u,await sync(u),make(await get(u),type));
 let v=await get('alpha');assert(v.challengeOptions[0].blockers.includes('CONTEST_NEW_LAND_PROTECTED'));
 clock+=C.CONTEST_RULES.minAgeMs;
 v=await get('alpha');assert(v.challengeOptions[0].eligible,JSON.stringify(v.challengeOptions[0]));
 assert((await get('beta')).challengeOptions[0].blockers.includes('CONTEST_STAFF_REQUIRED'));
 assert((await tile('alpha',515,521)).challengeOptions[0].blockers.includes('CONTEST_FLAG_PROTECTED'));
 assert((await tile('alpha',514,521)).challengeOptions[0].blockers.includes('CONTEST_HOLDER_CONNECTION'));
 const a=await sync('alpha'),action=make(v,'OPEN_LAND_CONTEST'),req={action,operationId:randomUUID(),expectedRevision:a.state.revision},prior=clone([...docs]);
 const q=await call('alpha','previewGameAction',{action,expectedRevision:a.state.revision});assert.deepEqual([...docs],prior);assert.equal(q.balanceDelta.wheat,-C.CONTEST_RULES.openCost.wheat);
 const many=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',req)));assert.equal(many.filter(r=>!r.replayed).length,1);
 const accepted=many[0];assert.equal(accepted.state.troops['INFANTRY:1'].available,200);assert.equal(accepted.state.landDuty.units['INFANTRY:1'],1000);
 assert.equal(accepted.derived.camp.occupied,a.derived.camp.occupied);
 assert.equal(accepted.derived.power,a.derived.power);
 const first=docs.get(contestPath);assert.equal(first.revision,1);assert.equal(first.holderDevelopment,2);assert.equal(C.contestTotals(first).holder,1600);assert.equal((await get('alpha')).territory.tag,'BBB');
 assert(!JSON.stringify(await get('outsider')).includes(Object.keys(first.entries)[0]));
 let sec=await sector('alpha',16,16);assert.equal(sec.contests.length,1);assert.equal(sec.ownContest.tag,'AAA');assert.equal(sec.contests[0].id,first.id);
 const lockedView=(await call('alpha','getAllianceTerritory',{page:0})).territory;
 assert.equal(lockedView.contest.id,first.id);assert.equal(lockedView.contest.phase,'OPEN');assert.equal(lockedView.contest.mine,'CHALLENGER');
 assert(lockedView.rows.every(p=>!p.option.eligible&&!p.release.eligible));assert(lockedView.expansion.every(p=>!p.option.eligible));
 const lockedStep=lockedView.expansion[0];
 await assert.rejects(game('alpha',accepted,{type:'APPLY_TERRITORY_PLAN',tag:'AAA',allianceRevision:lockedView.revision,steps:[{type:'CLAIM_LAND',x:lockedStep.x,y:lockedStep.y,boardRevision:lockedStep.option.boardRevision}]}),err('LAND_CONTEST_LOCKED'));
 await assert.rejects(land('alpha','CLAIM_LAND',512,522),err('LAND_CONTEST_LOCKED'));
 await assert.rejects(land('holder','RELEASE_LAND',513,521),err('LAND_CONTEST_LOCKED'));await assert.rejects(land('holder','DEVELOP_LAND',513,521),err('LAND_CONTEST_LOCKED'));
 await assert.rejects(game('alpha',accepted,{type:'RELOCATE_CITY',x:510,y:522}),err('KINGDOM_ACTIVE_WORK'));
 await assert.rejects(doIt('outsider','RESOLVE_LAND_CONTEST'),err('CONTEST_NOT_READY'));
 await assert.rejects(doIt('outsider','JOIN_LAND_CONTEST'),err('CONTEST_SIDE_REQUIRED'));
 const betaBefore=await sync('beta'), betaTile=await get('beta');
 await assert.rejects(game('beta',betaBefore,{...make(betaTile,'JOIN_LAND_CONTEST'),contestRevision:0}),err('CONTEST_REVISION_CONFLICT'));
 const joined=await doIt('beta','JOIN_LAND_CONTEST');assert.equal(joined.state.troops['INFANTRY:1'].available,200);assert.equal(joined.state.landDuty.id,first.id);
 await doIt('guard','JOIN_LAND_CONTEST');
 assert((await get('beta')).joinOptions[0].blockers.includes('CONTEST_ALREADY_JOINED'));
 // A different slot with the same hero cannot be sent on another shared encounter.
 const saved=clone(docs.get(player('beta')));saved.formations['2']={hero:1,units:{'INFANTRY:1':100}};docs.set(player('beta'),saved);
 const wildlife=require('../lib/wildlifeMap').wildAnchor(16,16);const wild=await tile('beta',wildlife.x,wildlife.y);
 assert(wild.creature.formations[1].blockers.includes('FORMATION_OR_HERO_AWAY'));
 console.log('PASS land contests: border-only, age/flag/topology gates, immutable preview, 20 open replays, exact reservations, camp/power conservation, guild locks, privacy, exclusive hero and formation');
 clock=first.endsAtMs;const restored=await sync('alpha');assert.equal(restored.state.troops['INFANTRY:1'].available,1200);assert(!restored.state.landDuty);
 v=await get('outsider');assert.equal(v.contest.phase,'READY');
 await assert.rejects(doIt('guard','JOIN_LAND_CONTEST'),err('CONTEST_NOT_OPEN'));assert(v.contest.resolveEligible);
 const before=clone([...docs]),neutral=await sync('outsider'),closeAction=make(await get('outsider'),'RESOLVE_LAND_CONTEST'),closeReq={action:closeAction,operationId:randomUUID(),expectedRevision:neutral.state.revision};
 const readBefore=clone([...docs]);const previewResult=await call('outsider','previewGameAction',{action:closeAction,expectedRevision:neutral.state.revision});assert.deepEqual([...docs],readBefore);assert.equal(previewResult.fieldAction.contest.winner,'AAA');
 const close=await Promise.all(Array.from({length:20},()=>call('outsider','gameAction',closeReq)));assert.equal(close.filter(x=>!x.replayed).length,1);
 v=await get('alpha');assert.equal(v.territory.tag,'AAA');assert.equal(v.territory.development,2);assert.equal(v.contest.winner,'AAA');assert.equal(v.contestHistory.length,1);assert.equal(v.allianceLand.plots.length,3);assert.equal((await get('holder')).allianceLand.plots.length,2);
 assert.equal((await sector('holder',16,16)).contests.length,0);assert.equal((await get('holder')).ownContest,null);assert(docs.has(root1+'/landContestArchive/'+first.id));
 assert.equal((await sync('beta')).state.troops['INFANTRY:1'].available,1200);assert.equal((await sync('guard')).state.troops['INFANTRY:1'].available,1200);
 assert((await get('holder')).challengeOptions[0].blockers.includes('CONTEST_COOLDOWN'));
 // Transfer removes one parcel and adds one exactly; after cooldown, a lone challenger cannot capture it.
 clock=v.contest.cooldownUntilMs;assert((await get('holder')).challengeOptions[0].eligible);
 const next=await doIt('holder','OPEN_LAND_CONTEST');const second=docs.get(contestPath);assert(second.revision>first.revision);assert(second.id!==first.id);
 clock=second.endsAtMs;await doIt('outsider','RESOLVE_LAND_CONTEST');
 assert.equal((await get('alpha')).territory.tag,'AAA');assert.equal((await get('alpha')).contest.winner,'AAA');assert.equal((await get('alpha')).contestHistory.length,2);
 assert.equal((await sync('holder')).state.troops['INFANTRY:1'].available,1200);
 console.log('PASS land contests: cutoff, neutral finalizer, immutable result preview, 20 settlement retries, atomic cross-chunk ledger transfer, index cleanup, archive, cooldown, single challenger denied, automatic return');
 // Independent kingdom sees no disputed land or history.
 docs.set(root1,{...docs.get(root1),contributors:500});await call('newrealm','syncState');await call('newrealm','joinWorld');
 assert.equal((await get('newrealm')).contest,null);assert.equal((await get('newrealm')).territory,null);
 const malformed=clone(docs.get(contestPath));malformed.winner='BBB';docs.set(contestPath,malformed);await assert.rejects(get('alpha'),err('CONTEST_INTEGRITY'));
 assert.throws(()=>E.applyAction(E.initialState(clock),{type:'OPEN_LAND_CONTEST',x:p.x,y:p.y,landRevision:0,contestRevision:0,slot:1},randomUUID(),clock),/WORLD_SHARED_ONLY/);
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(get('alpha'),err('DEMO_ONLY'));
 console.log('PASS land contests: cross-kingdom isolation, forged result rejected, local and production authority closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
