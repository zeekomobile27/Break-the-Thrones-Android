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
 clock=Date.parse('2026-12-19T15:00:00Z');
 let a=await call('traveller','syncState');assert.equal(a.state.kingdom.id,w.REALM);
 a=await call('traveller','joinWorld');
 const from=a.state.home,originalCell=cp(from);assert(docs.has(originalCell));
 for(const uid of ['resident','applicant','grown']){await call(uid,'syncState');await call(uid,'joinWorld');}
 await command('resident','CREATE','AAA',0,null,'APPROVAL');
 const firstId=(await call('applicant','getAlliance',{tag:null})).selfId;
 const pendingRequest={operationId:randomUUID(),command:{type:'REQUEST',tag:'AAA',revision:1,target:null,mode:null}};await call('applicant','allianceAction',pendingRequest);
 const move={type:'TRANSFER_KINGDOM',destination:'demo-realm-2'};
 a=await setCastle('traveller',4);assert.equal((await status('traveller')).freeStatus,'AVAILABLE');
 a=await setCastle('traveller',5);assert.equal((await status('traveller')).freeStatus,'AVAILABLE');
 const before=clone([...docs]),q=await call('traveller','previewGameAction',{action:move,expectedRevision:a.state.revision});assert.deepEqual([...docs],before);assert.equal(q.kingdomMove.to,'demo-realm-2');assert(q.kingdomMove.effects.retained.includes('TROOPS'));
 const rev=a.state.revision,request={action:move,operationId:randomUUID(),expectedRevision:rev};const priorPoints=docs.get(root1).points,priorAssets=clone(a.state);
 const results=await Promise.all(Array.from({length:20},()=>call('traveller','gameAction',request)));a=results[0];
 assert.equal(results.filter(r=>!r.replayed).length,1);assert.equal(a.state.kingdom.id,'demo-realm-2');assert(a.state.kingdom.freeUsed);assert.equal(a.state.revision,rev+1);
 assert(!docs.has(originalCell));assert(docs.has(cp(a.state.home)));for(const key of ['buildings','resources','heroes','inventory','troops','research'])assert.deepEqual(a.state[key],priorAssets[key]);
 assert.equal(docs.get(root1).points,priorPoints);assert.equal(docs.get(root2).points,0);assert.equal(docs.get(root2).contributors,1);assert.equal((await status('traveller')).freeStatus,'USED');assert.equal((await status('traveller')).clearance.transferReceipt.to.realm,'demo-realm-2');
 assert(docs.has(player('traveller')+'/kingdomTransfers/'+request.operationId));assert.equal((await sector('traveller',Math.floor(a.state.home.x/32),Math.floor(a.state.home.y/32))).realm,'demo-realm-2');
 assert.equal((await call('traveller','getAlliance',{tag:'AAA'})).alliance,null);await command('traveller','CREATE','AAA',0,null,'OPEN');
 assert.equal((await call('resident','getAlliance',{tag:'AAA'})).alliance.mode,'APPROVAL');
 assert.equal((await call('traveller','getAlliance',{tag:null})).alliance.mode,'OPEN');
 await assert.rejects(game('traveller',a,{...move,destination:'demo-realm-3'}),err('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 a=await setCastle('traveller',6);assert.equal(docs.get(root2).points,110);
 assert.equal(docs.get(root1).points,priorPoints);console.log('PASS kingdoms: atomic move, 20 retries, portable assets, scoped map and alliances, no duplicated growth');
 let app=await setCastle('applicant',5);const movedApp=await game('applicant',app,move);assert.equal(movedApp.state.home.realm,'demo-realm-2');const destGuild=clone(docs.get(root2+'/alliances/AAA'));assert((await call('applicant','allianceAction',pendingRequest)).replayed);assert.deepEqual(docs.get(root2+'/alliances/AAA'),destGuild);
 await assert.rejects(command('resident','APPROVE','AAA',2,firstId),err('KINGDOM_RESIDENT_DEPARTED'));
 let grown=await setCastle('grown',6);assert.equal((await status('grown')).freeStatus,'EXPIRED');await assert.rejects(game('grown',grown,move),err('KINGDOM_FREE_TRANSFER_UNAVAILABLE'));
 const same={type:'RELOCATE_CITY',x:a.state.home.x,y:a.state.home.y};await assert.rejects(game('traveller',a,same),err('KINGDOM_DESTINATION'));
 let point;for(let i=0;i<100;i++){let p={x:600+i,y:601};if(!w.reserved(p.x,p.y)&&!docs.has(cp({...p,realm:'demo-realm-2'}))){point=p;break;}}
 const old=cp(a.state.home);a=await game('traveller',a,{type:'RELOCATE_CITY',...point});assert(!docs.has(old));assert(docs.has(cp(a.state.home)));assert.equal(a.state.home.x,point.x);assert.equal((await status('traveller')).relocateBlockers[0],'KINGDOM_RELOCATE_COOLDOWN');assert.equal((await status('traveller')).clearance.relocateReceipt.to.x,point.x);assert.equal((await status('traveller')).clearance.suggestions.length,0);
 assert.equal((await call('traveller','getAlliance',{tag:null})).membership,'AAA');
 await assert.rejects(game('traveller',a,{type:'RELOCATE_CITY',x:601,y:602}),err('KINGDOM_RELOCATE_COOLDOWN'));
 console.log('PASS kingdoms: expired level-six right, stale pending membership denied, one-day local relocation with membership retained');
 // Seed the population counters at the configured capacity, then assert allocation and full-target protection.
 docs.set(root1,{...docs.get(root1),contributors:500});docs.set(root2,{...docs.get(root2),contributors:500});
 const newcomer=await call('newcomer','syncState');assert.equal(newcomer.state.kingdom.id,'demo-realm-3');await call('newcomer','joinWorld');
 let n=await setCastle('newcomer',5);await assert.rejects(game('newcomer',n,{...move,destination:'demo-realm-1'}),err('KINGDOM_CAPACITY'));
 assert.equal((await status('newcomer')).paidTransferEnabled,false);console.log('PASS kingdoms: deterministic capacity allocation, full destination rejection and paid transfer disabled');
 // Final palace round from actual server work. Independent kingdoms can have same alliance tags.
 await call('ruler2','syncState');await call('ruler2','joinWorld');
 await command('newcomer','CREATE','ROY',0,null,'OPEN');await command('ruler2','JOIN','ROY',1);
 const start=clock,end=start+4*3600000;
 for(const uid of ['newcomer','ruler2']){
   const s=clone(docs.get(player(uid)));for(const key of Object.keys(s.buildings))s.buildings[key]=30;s.resources={wheat:100000000,iron:100000000,gold:100000000};s.troops['INFANTRY:1']={available:1500,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':800}}};docs.set(player(uid),s);await call(uid,'syncState');
 }
 // Directly boost independent test ledger for the event gate; real accepted research creates score.
 docs.set(root3,{...docs.get(root3),points:Math.max(docs.get(root3).points,realmThreshold(10))});
 const pw=(await call('newcomer','getPalace')).palace.weekId;
 for(const uid of ['newcomer','ruler2']){
   await call(uid,'palaceAction',{type:'JOIN',weekId:pw});const s=await call(uid,'syncState');await game(uid,s,{type:'RESEARCH',branch:'ECONOMY'});
 }
 clock=end;
 const view=uid=>call(uid,'getRoyalCourt');
 let c=await view('newcomer');assert.equal(c.term.tag,'ROY');assert(c.canCrown);
 const nominee=(await call('ruler2','getAlliance',{tag:null})).selfId;
 const rulerCmd=(type,revision,target=null,value=null)=>({operationId:randomUUID(),command:{type,weekId:pw,revision,target,value}});
 await assert.rejects(call('ruler2','royalCourtAction',rulerCmd('CROWN',0,nominee)),err('COURT_CROWN_FORBIDDEN'));
 const crown=rulerCmd('CROWN',0,nominee);c=await call('newcomer','royalCourtAction',crown);assert.equal(c.kingId,nominee);assert((await call('newcomer','royalCourtAction',crown)).replayed);
 c=await view('ruler2');assert(c.isKing&&c.canAnnounce);assert.equal((await view('resident')).term,null);
 const arrival=rulerCmd('ARRIVAL',1);await call('ruler2','royalCourtAction',arrival);assert((await call('ruler2','royalCourtAction',arrival)).replayed);assert.equal((await view('newcomer')).notice.type,'ARRIVAL');
 await assert.rejects(call('ruler2','royalCourtAction',rulerCmd('ARRIVAL',2)),err('COURT_ARRIVAL_COOLDOWN'));
 await assert.rejects(call('newcomer','royalCourtAction',rulerCmd('DECREE',2,null,'HARVEST')),err('COURT_KING_REQUIRED'));
 await call('ruler2','royalCourtAction',rulerCmd('DECREE',2,null,'HARVEST'));
 const leader=(await call('newcomer','getAlliance',{tag:null})).selfId;
 await call('ruler2','royalCourtAction',rulerCmd('APPOINT',3,leader,'STEWARD'));c=await view('newcomer');assert.equal(c.agenda,'HARVEST');assert.equal(c.offices.STEWARD,leader);
 await assert.rejects(call('ruler2','royalCourtAction',rulerCmd('CLEAR_OFFICE',3,null,'STEWARD')),err('COURT_REVISION_CONFLICT'));
 // The king cannot regain a removed title by rejoining under a new membership epoch.
 await command('ruler2','LEAVE','ROY',2);await command('ruler2','JOIN','ROY',3);
 c=await view('ruler2');assert.equal(c.kingId,null);assert(!c.isKing);assert((await view('newcomer')).canCrown);
 clock=end+604800000;assert.equal((await view('ruler2')).term,null);
 assert.equal((await view('resident')).kingId,null);console.log('PASS court: real palace finalization, leadership-only nomination, optional announcement, replay, cooldown, decree, office, stale revision, cross-realm isolation and expiry');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(status('traveller'),err('DEMO_ONLY'));await assert.rejects(view('resident'),err('DEMO_ONLY'));console.log('PASS kingdoms/court: production gate remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
