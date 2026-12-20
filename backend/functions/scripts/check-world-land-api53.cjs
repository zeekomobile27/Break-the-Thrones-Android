// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0,docReads=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert.equal(f,'__name__');return n({ordered:true});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');if(!r.query)docReads++;return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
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
 clock=Date.parse('2026-12-19T15:00:00Z');
 const land=require('../lib/worldLand'),wild=require('../lib/wildlifeMap');
 for(const [uid,x,y] of [['alpha',500,520],['member',501,520],['rival',502,520],['other',503,520]]){
   await call(uid,'syncState');const joined=await call(uid,'joinWorld'),s=clone(docs.get(player(uid)));
   const old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);s.home={realm:w.REALM,x,y};docs.set(cp(s.home),{...cell,x,y});
   for(const k of Object.keys(s.buildings))s.buildings[k]=15;
   s.resources={wheat:1000000,iron:1000000,gold:1000000};s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('member','JOIN','AAA',1);await command('rival','CREATE','BBB',0,null,'OPEN');
 const tile=(uid,x,y)=>call(uid,'getWorldTile',{x,y}),sync=uid=>call(uid,'syncState');
 const action=async(uid,type,x,y)=>({type,x,y,landRevision:(await tile(uid,x,y)).landRevision});
 const apply=async(uid,type,x,y)=>game(uid,await sync(uid),await action(uid,type,x,y));
 let a=await sync('alpha'),t=await tile('alpha',511,520);assert.equal(t.kind,'EMPTY');assert(t.relocation.eligible);
 assert.equal((await tile('alpha',500,520)).kind,'CASTLE');
 const flag=await action('alpha','PLANT_FLAG',511,520),prior=clone([...docs]);
 await call('alpha','previewGameAction',{action:flag,expectedRevision:a.state.revision});assert.deepEqual([...docs],prior);
 const request={operationId:randomUUID(),action:flag,expectedRevision:a.state.revision};
 const many=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',request)));assert.equal(many.filter(x=>!x.replayed).length,1);
 t=await tile('member',511,520);assert.equal(t.territory.tag,'AAA');assert.equal(t.territory.flagLevel,1);assert.equal(t.allianceLand.plots.length,1);assert(!t.relocation.eligible);
 await assert.rejects(apply('member','CLAIM_LAND',512,520),err('LAND_STAFF_REQUIRED'));
 await assert.rejects(apply('rival','PLANT_FLAG',511,520),err('LAND_OTHER_ALLIANCE'));
 await assert.rejects(apply('alpha','CLAIM_LAND',514,520),err('LAND_CONNECTION_REQUIRED'));
 const stale=await action('alpha','CLAIM_LAND',513,520);
 await apply('alpha','CLAIM_LAND',512,520);
 await assert.rejects(game('alpha',await sync('alpha'),stale),err('LAND_REVISION_CONFLICT'));
 await apply('alpha','CLAIM_LAND',513,520);
 await assert.rejects(apply('alpha','RELEASE_LAND',512,520),err('LAND_CONNECTION_REQUIRED'));
 await assert.rejects(apply('alpha','RELEASE_LAND',511,520),err('LAND_CONNECTION_REQUIRED'));
 await apply('alpha','UPGRADE_FLAG',511,520);await apply('alpha','UPGRADE_FLAG',511,520);
 assert.equal((await tile('alpha',511,520)).territory.flagLevel,3);
 await assert.rejects(apply('alpha','UPGRADE_FLAG',511,520),err('LAND_LEVEL_LIMIT'));
 const territory=(uid,page=0)=>call(uid,'getAllianceTerritory',{page});
 const viewBefore=clone([...docs]),readsBefore=docReads,boardView=(await territory('alpha')).territory;
 assert(docReads-readsBefore<=32,'territory dashboard must remain a bounded explicit read');
 assert.deepEqual([...docs],viewBefore);assert.equal(boardView.tag,'AAA');assert.equal(boardView.shape.used,3);assert.equal(boardView.shape.capacity,32);
 assert(boardView.rows.find(p=>p.x===512).critical);assert(boardView.rows.find(p=>p.flagLevel===3).critical);
 assert.equal(boardView.seat.eligible,true);assert.equal(boardView.seat.parcels,3);
 assert((await territory('member')).territory.expansion.every(p=>!p.option.eligible));
 assert.equal((await territory('other')).territory,null);assert.equal((await territory('rival')).territory.tag,'BBB');
 await assert.rejects(territory('alpha',7),err('LAND_INVALID_PAGE','invalid-argument'));
 await assert.rejects(call('alpha','getAllianceTerritory',{page:0,tag:'BBB'}),err('INVALID_FIELDS'));
 const step=(p)=>({type:p.option.type,x:p.x,y:p.y,boardRevision:p.option.boardRevision});
 const west=boardView.expansion.find(p=>p.x<512&&p.option.eligible),east=boardView.expansion.find(p=>p.x>=512&&p.option.eligible);
 const develop=boardView.rows.find(p=>p.x===512);assert(west&&east&&develop.option.eligible);
 const batch={type:'APPLY_TERRITORY_PLAN',tag:'AAA',allianceRevision:boardView.revision,steps:[step(west),step(east),step(develop)]};
 const owner=await sync('alpha'),saved=clone([...docs]);
 const q=await call('alpha','previewGameAction',{action:batch,expectedRevision:owner.state.revision});
 assert.deepEqual([...docs],saved);assert.deepEqual(q.balanceDelta,{wheat:-2500,iron:-1500,gold:-200});
 assert.equal(q.fieldAction.territoryPlan.after.used,5);assert.equal(q.fieldAction.territoryPlan.steps[2].after.development,1);
 const bads=[
  [{...batch,steps:[step(west),{...step(east),type:'DEVELOP_LAND'}]},'LAND_NOT_OWNED'],
  [{...batch,steps:[...batch.steps,step(west)]},'LAND_INVALID_PLAN'],
  [{...batch,allianceRevision:batch.allianceRevision-1},'LAND_REVISION_CONFLICT'],
  [{...batch,tag:'BBB'},'LAND_REVISION_CONFLICT'],
  [{...batch,steps:[step(west),{...step(east),boardRevision:east.option.boardRevision+1}]},'LAND_REVISION_CONFLICT'],
  [{...batch,steps:[{...step(west),cost:0}]},'LAND_INVALID_PLAN']
 ];
 for(const [action,reason] of bads){await assert.rejects(game('alpha',owner,action),err(reason));assert.deepEqual([...docs],saved);}
 await assert.rejects(game('member',await sync('member'),batch),err('LAND_STAFF_REQUIRED'));
 const poor=clone(docs.get(player('alpha')));poor.resources={wheat:300,iron:150,gold:30};docs.set(player('alpha'),poor);
 const low=await sync('alpha'),lowBefore=clone([...docs]);await assert.rejects(game('alpha',low,batch),err('INSUFFICIENT_RESOURCES'));assert.deepEqual([...docs],lowBefore);
 docs.set(player('alpha'),clone(saved.find(([key])=>key===player('alpha'))[1])); // fixture only: restore the pre-attempt player, not realm or land.
 const refreshed=await sync('alpha'),batchReq={operationId:randomUUID(),action:batch,expectedRevision:refreshed.state.revision};
 const attempts=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',batchReq)));assert.equal(attempts.filter(p=>!p.replayed).length,1);
 const newBoard=(await territory('alpha')).territory;
 assert.equal(newBoard.shape.used,5);assert.equal(newBoard.shape.developed,1);assert.equal(newBoard.shape.developmentLevels,1);assert.equal(newBoard.rows.find(p=>p.x===512&&p.y===520).defense,1800);
 assert.deepEqual(newBoard.rows.find(p=>p.x===512&&p.y===520).development,1);assert.equal(newBoard.revision,boardView.revision+3);
 assert.equal(attempts[0].state.resources.wheat,refreshed.state.resources.wheat-2500);
 await assert.rejects(game('alpha',await sync('alpha'),batch),err('LAND_REVISION_CONFLICT'));
 for(const p of [east,west])await apply('alpha','RELEASE_LAND',p.x,p.y);
 assert.equal((await territory('alpha')).territory.shape.used,3);
 console.log('PASS 92 alliance territory: read-only bounded own board, critical links, regional seat qualification, role privacy, mixed batch across chunks, exact cost, whole-plan rollback, stale revisions, 20 retries and safe release');

 await assert.rejects(game('rival',await sync('rival'),{type:'RELOCATE_CITY',x:512,y:520}),err('KINGDOM_CELL_OCCUPIED'));
 const board=await sector('alpha',16,16);assert(board.territory.some(p=>p.x===512&&p.y===520&&p.tag==='AAA'));
 await command('member','LEAVE','AAA',2);await assert.rejects(command('alpha','CLOSE','AAA',3),err('LAND_RELEASE_BEFORE_CLOSE'));
 await apply('alpha','RELEASE_LAND',513,520);await apply('alpha','RELEASE_LAND',512,520);await apply('alpha','RELEASE_LAND',511,520);
 assert.equal((await tile('alpha',511,520)).kind,'EMPTY');await command('alpha','CLOSE','AAA',3);
 console.log('PASS world land: immutable preview, twenty retries, cross-chunk ownership, staff, rival, adjacency, flag levels, relocation, safe release and closing');
 let count=0,hidden;
 for(let cx=0;cx<32;cx++)for(let cy=0;cy<32;cy++){count+=w.visibleNodes(cx,cy).length;if(cx===16&&cy===15)hidden=w.nodes(cx,cy).find(n=>!w.visibleResource(n.id));}
 assert.equal(count,1242);assert(hidden);
 assert.equal((await tile('alpha',hidden.x,hidden.y)).kind,'PROTECTED');
 assert(!(await sector('alpha',16,15)).nodes.some(n=>n.id===hidden.id));
 await assert.rejects(game('alpha',await sync('alpha'),{type:'EXPLORE',nodeId:hidden.id}),err('WORLD_RESOURCE_RETIRED'));
 // An accepted pre-upgrade journey keeps the canonical target and completes exactly once.
 let legacy=clone(docs.get(player('other')));legacy=E.applyAction(legacy,{type:'EXPLORE',nodeId:hidden.id},randomUUID(),clock);
 const ends=legacy.expedition.endsAtMs,qty=legacy.expedition.amount,key=legacy.expedition.resource,initial=legacy.resources[key];
 docs.set(player('other'),legacy);clock=ends;const restored=await sync('other');assert(!restored.state.expedition);assert.equal(restored.state.resources[key],initial+qty);
 console.log('PASS sparse resources: 1242 visible anchors, retired IDs protected, hidden site rejected for new shared journey, accepted legacy journey settled');
 const p=wild.wildAnchor(16,16);assert(p);
 t=await tile('alpha',p.x,p.y);assert.equal(t.kind,'WILDLIFE');assert.equal(t.creature.phase,'AVAILABLE');assert(t.creature.formations[0].eligible,JSON.stringify(t.creature.formations[0]));
 a=await sync('alpha');const start={type:'START_WILD',x:p.x,y:p.y,slot:1,spawnRevision:t.creature.revision},snapshot=clone([...docs]);
 await call('alpha','previewGameAction',{expectedRevision:a.state.revision,action:start});assert.deepEqual([...docs],snapshot);
 const launch=await game('alpha',a,start),active=launch.state.wildlife.active;assert.equal(launch.state.troops['INFANTRY:1'].available,200);
 await assert.rejects(game('rival',await sync('rival'),start),err('WILD_REVISION_CONFLICT'));
 await assert.rejects(game('rival',await sync('rival'),{...start,spawnRevision:active.spawnRevision}),err('WILD_NOT_AVAILABLE'));
 const finish={type:'FINISH_WILD',x:p.x,y:p.y,jobId:active.id};
 await assert.rejects(game('alpha',launch,finish),err('WILD_NOT_READY'));
 await assert.rejects(game('alpha',launch,{type:'RELOCATE_CITY',x:510,y:520}),e=>e.message.startsWith('KINGDOM_'));
 clock=active.readyAtMs;a=await sync('alpha');const fin={action:finish,expectedRevision:a.state.revision,operationId:randomUUID()};
 const finishes=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',fin)));assert.equal(finishes.filter(x=>!x.replayed).length,1);
 assert.equal(finishes[0].state.wildlife.completed,1);assert.equal(finishes[0].state.troops['INFANTRY:1'].available,1200);
 t=await tile('rival',p.x,p.y);assert.equal(t.creature.phase,'RESPAWNING');assert(t.creature.nextAtMs>clock);
 clock=t.creature.nextAtMs;t=await tile('rival',p.x,p.y);assert.equal(t.creature.phase,'AVAILABLE');
 const r=await game('rival',await sync('rival'),{...start,spawnRevision:t.creature.revision});
 clock=r.state.wildlife.active.expiresAtMs;const expired=await sync('rival');assert.equal(expired.state.troops['INFANTRY:1'].available,1200);assert(!expired.state.wildlife.active);assert.equal(expired.state.wildlife.completed,0);assert.equal(expired.state.wildlife.history.at(-1).status,'EXPIRED');assert.equal((await tile('alpha',p.x,p.y)).creature.phase,'AVAILABLE');
 console.log('PASS wildlife: immutable preview, reservation, concurrent exclusion, early finish denied, twenty exact replays, respawn, automatic expiry and troop conservation');
 const next=await tile('alpha',p.x,p.y);const launched=await game('alpha',await sync('alpha'),{...start,spawnRevision:next.creature.revision});
 const cancel=await game('alpha',launched,{type:'CANCEL_WILD',x:p.x,y:p.y,jobId:launched.state.wildlife.active.id});
 assert.equal(cancel.state.troops['INFANTRY:1'].available,1200);assert.equal(cancel.state.wildlife.completed,1);assert.equal(cancel.state.wildlife.history.at(-1).status,'CANCELLED');
 // Realm capacity allocation sends this account to a different kingdom; same coordinates have separate ownership and lease.
 await apply('rival','PLANT_FLAG',511,520);assert.equal((await tile('alpha',511,520)).territory.tag,'BBB');
 // Use capacity routing, not a forged kingdom parameter.
 docs.set(root1,{...docs.get(root1),contributors:500});await call('newrealm','syncState');await call('newrealm','joinWorld');
 const independent=await tile('newrealm',p.x,p.y);assert.equal(independent.realm,'demo-realm-2');assert.equal(independent.creature.revision,0);assert.equal(independent.creature.phase,'AVAILABLE');
 assert.equal((await tile('newrealm',511,520)).kind,'EMPTY');assert.equal((await territory('newrealm')).territory,null);
 console.log('PASS wildlife: cancellation without reward, independent kingdom lease and land isolation');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(tile('alpha',p.x,p.y),err('DEMO_ONLY'));await assert.rejects(territory('rival'),err('DEMO_ONLY'));console.log('PASS world tile: emulator-only production gate');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
