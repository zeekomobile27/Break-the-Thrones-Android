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
 const start=Date.parse('2026-12-19T15:00:00Z'),end=start+14400000;clock=start;
 const root='demoRealms/demo-realm-1',palacePath=root+'/governance/palace',users=['a','b','c','d'];
 await Promise.all(users.map(async(uid,i)=>{
  await call(uid,'syncState');const s=clone(docs.get('demoPlayers/'+uid));s.home={realm:w.REALM,x:530+i,y:530};docs.set(cellPath(s.home.x,s.home.y),{kind:'CASTLE',x:s.home.x,y:s.home.y});
  for(const k of Object.keys(s.buildings))s.buildings[k]=30;s.resources={wheat:1e8,iron:1e8,gold:1e8};s.troops['INFANTRY:1']={available:1500,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':800}}};docs.set('demoPlayers/'+uid,s);await call(uid,'syncState');
 }));
 const command=(uid,type,tag,revision)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target:null,mode:type==='CREATE'?'OPEN':null}});
 await command('a','CREATE','AAA',0);await command('b','JOIN','AAA',1);
 await command('c','CREATE','BBB',0);await command('d','JOIN','BBB',1);
 const view=async uid=>(await call(uid,'getPalace')).palace;
 const weekId=(await view('a')).weekId;
 await assert.rejects(call('a','palaceAction',{type:'JOIN',weekId,tag:'BBB'}),err('INVALID_FIELDS'));
 for(const uid of users){const r=await call(uid,'palaceAction',{type:'JOIN',weekId});assert.equal(r.palace.teamTag,uid==='a'||uid==='b'?'AAA':'BBB');assert.equal(r.palace.campaignProgress.earned,0);assert.equal(r.palace.campaignProgress.sources.length,4);assert.equal(r.palace.teamRace.contributors,0);}
 await command('b','LEAVE','AAA',2);await command('b','JOIN','BBB',2);
 assert.equal((await call('b','palaceAction',{type:'JOIN',weekId})).palace.teamTag,'AAA');
 // Three actual accepted frontier missions across three accounts. Close without settling the offline city.
 for(const uid of ['a','b','c']){const s=await call(uid,'syncState');const n=await game(uid,s,{type:'START_FRONTIER',region:10,tier:1,slot:1});assert(n.state.frontier.active.endsAtMs<end);assert.equal((await view(uid)).projectedPersonalPoints,120);}
 const aProgress=await view('a'),cProgress=await view('c');
 assert.equal(aProgress.campaignProgress.pending,120);assert.equal(aProgress.campaignProgress.earned,0);
 assert.deepEqual(aProgress.campaignProgress.sources.find(x=>x.key==='frontier'),{key:'frontier',baseline:0,earned:0,pending:120,projected:120});
 assert.equal(aProgress.teamRace.tag,'AAA');assert.equal(aProgress.teamRace.projectedPoints,240);assert.equal(aProgress.teamRace.contributors,2);assert(aProgress.teamRace.qualified&&aProgress.teamRace.ownCounted);
 assert.equal(cProgress.teamRace.contributors,1);assert(!cProgress.teamRace.qualified);assert.equal(cProgress.teamRace.gapToLead,121);
 assert(!JSON.stringify(aProgress.teamRace).includes('winningIds'));assert(!JSON.stringify(aProgress.teamRace).includes('teamRoster'));
 const same=clone([...docs]);await view('a');assert.deepEqual([...docs],same);
 const oldMember=clone(docs.get(palacePath+'/members/a'));delete oldMember.baselineParts;docs.set(palacePath+'/members/a',oldMember);
 assert.equal((await view('a')).campaignProgress,null);assert((await view('a')).teamRace.qualified);
 const invalid=clone(oldMember);invalid.baselineParts={development:-1,frontier:0,logistics:0,trials:0};docs.set(palacePath+'/members/a',invalid);
 await assert.rejects(view('a'),err('PALACE_INVALID_MEMBER'));docs.set(palacePath+'/members/a',oldMember);
 console.log('PASS 92 palace dashboard: baseline earned/pending by source, pinned team projected contributors and exact lead gap, no read writes, legacy and corrupted baseline checks');
 assert.equal((await view('a')).projectedTeams.leader.tag,'AAA');assert.equal((await view('a')).teams.leader,null);
 await assert.rejects(call('a','getPalacePrizes',{weekId}),err('PALACE_PRIZE_NOT_FINALIZED'));
 clock=end;const closed=await view('c');assert.equal(closed.teams.leader.tag,'AAA');assert.equal(closed.teams.leader.points,240);assert.equal(closed.teamCrown.tag,'AAA');assert.equal(docs.get('demoPlayers/a').frontier.active.tier,1);
 const archivePath=palacePath+'/archives/'+weekId,archive=clone(docs.get(archivePath));assert.equal(archive.scores.length,4);
 let s=await call('a','syncState');const action={type:'CLAIM_PALACE_PRIZE',weekId,tier:4};
 const before=clone([...docs]);const preview=await call('a','previewGameAction',{expectedRevision:s.state.revision,action});assert.deepEqual([...docs],before);assert.equal(preview.balanceDelta.gold,2500);
 const request={operationId:randomUUID(),expectedRevision:s.state.revision,action};s=await call('a','gameAction',request);assert((await call('a','gameAction',request)).replayed);assert.equal(s.state.palacePrizes[String(weekId)],8);
 await assert.rejects(game('a',s,action),err('PALACE_PRIZE_CLAIMED'));
 const c=await call('c','syncState');await assert.rejects(game('c',c,action),err('PALACE_PRIZE_LOCKED'));
 const b=await call('b','syncState');assert.equal((await game('b',b,action)).state.palacePrizes[String(weekId)],8);
 assert.equal((await call('a','getPalacePrizes',{weekId})).award.prizes[3].claimed,true);assert.equal((await call('c','getPalacePrizes',{weekId})).award.winner,false);
 assert(!JSON.stringify(closed).includes('winningIds'));assert.deepEqual(docs.get(archivePath),archive);
 // Simulate archive older than the rolling display; claims still use the immutable archive.
 docs.set(palacePath,{round:null,history:[]});clock=end+9*604800000;
 s=await call('a','syncState');s=await game('a',s,{...action,tier:1});assert.equal(s.state.palacePrizes[String(weekId)],9);
 docs.set(archivePath,{...archive,winningIds:['bad']});await assert.rejects(call('a','getPalacePrizes',{weekId}),err('PALACE_ARCHIVE_INVALID'));docs.set(archivePath,archive);
 await assert.rejects(call(null,'getPalacePrizes',{weekId}),err('AUTH_REQUIRED'));
 console.log('PASS palace campaign callable: verified enrollment, alliance switch, real frontier completions at cutoff, atomic archive, fixed rewards, preview/replay, account isolation and late claims');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
