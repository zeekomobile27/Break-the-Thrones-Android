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
 clock=Date.parse('2026-12-17T12:00:00Z');const root='demoRealms/demo-realm-1',users=['a','b','c','d'];
 for(const [i,uid] of users.entries()){
  await call(uid,'syncState');const s=clone(docs.get('demoPlayers/'+uid));s.home={realm:w.REALM,x:530+i,y:530};docs.set(cellPath(s.home.x,s.home.y),{kind:'CASTLE',x:s.home.x,y:s.home.y});
  for(const k of Object.keys(s.buildings))s.buildings[k]=3;s.resources={wheat:100000,iron:100000,gold:100000};docs.set('demoPlayers/'+uid,s);await call(uid,'syncState');
 }
 const command=(uid,type,tag,revision)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target:null,mode:type==='CREATE'?'OPEN':null}});
 await command('a','CREATE','AAA',0);await command('b','JOIN','AAA',1);await command('c','JOIN','AAA',2);
 await command('d','CREATE','BBB',0);
 const market=uid=>call(uid,'getAllianceExchange'),post={type:'POST_EXCHANGE',give:'wheat',tier:1};
 let a=await call('a','syncState');let before=clone([...docs]);const quote=await call('a','previewGameAction',{expectedRevision:a.state.revision,action:post});assert.equal(quote.balanceDelta.wheat,-510);assert.deepEqual([...docs],before);
 const request={operationId:randomUUID(),expectedRevision:a.state.revision,action:post};a=await call('a','gameAction',request);assert((await call('a','gameAction',request)).replayed);assert.equal(a.state.resources.wheat,99490);
 const offer=(await market('b')).offers[0];assert.equal(offer.amount,500);assert(!('ownerUid' in offer));assert.equal((await market('d')).offers.length,0);
 const buy={type:'ACCEPT_EXCHANGE',offerId:offer.id};
 let b=await call('b','syncState'),c=await call('c','syncState'),d=await call('d','syncState');
 await assert.rejects(game('a',a,buy),err('EXCHANGE_SELF_TRADE'));await assert.rejects(game('d',d,buy),err('EXCHANGE_OFFER_UNAVAILABLE'));
 before=clone([...docs]);const q=await call('b','previewGameAction',{expectedRevision:b.state.revision,action:buy});assert.equal(q.balanceDelta.iron,-510);assert.equal(q.balanceDelta.wheat,500);assert.deepEqual([...docs],before);
 const rb={operationId:randomUUID(),expectedRevision:b.state.revision,action:buy},rc={operationId:randomUUID(),expectedRevision:c.state.revision,action:buy};
 const results=await Promise.allSettled([call('b','gameAction',rb),call('c','gameAction',rc)]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(results[1].reason.message,'EXCHANGE_OFFER_UNAVAILABLE');assert((await call('b','gameAction',rb)).replayed);
 const seller=docs.get('demoPlayers/a');assert.equal(seller.resources.iron,100500);assert.equal(seller.resources.wheat,99490);assert.equal(seller.exchange.open.length,0);assert.equal(seller.exchange.completed,1);
 assert.equal(docs.get('demoPlayers/b').resources.wheat,100500);assert.equal(docs.get('demoPlayers/b').resources.iron,99490);
 assert.equal(docs.get('demoPlayers/c').resources.wheat,100000);
 await assert.rejects(game('a',a,post),err('REVISION_CONFLICT'));
 a=await call('a','syncState');a=await game('a',a,post);const open=a.state.exchange.open[0];
 const openBuy={type:'ACCEPT_EXCHANGE',offerId:open.id};
 const cpath='demoPlayers/c',saved=clone(docs.get(cpath)),full=clone(saved);full.resources.wheat=1e12;docs.set(cpath,full);
 let snapshot=clone([...docs]);await assert.rejects(game('c',{state:full},openBuy),err('EXCHANGE_BALANCE_LIMIT'));assert.deepEqual([...docs],snapshot);
 const daily=clone(saved);daily.exchange={open:[],history:[],day:Math.floor(clock/86400000),dayVolume:10000,completed:20,volume:10000};docs.set(cpath,daily);
 snapshot=clone([...docs]);await assert.rejects(game('c',{state:daily},openBuy),err('EXCHANGE_DAILY_LIMIT'));assert.deepEqual([...docs],snapshot);docs.set(cpath,saved);
 await assert.rejects(game('c',{state:saved},{...openBuy,amount:1000000}),err('INVALID_ACTION_FIELDS'));
 console.log('PASS regional exchange callable: full-balance and daily-cap failures roll back both accounts, board and receipt; forged amount rejected');

 // Remove seller membership, prune former offer on next post, then reclaim without membership.
 const pb=await call('b','syncState');let bb=await game('b',pb,{...post,give:'iron'});const old=bb.state.exchange.open[0];
 const guildPath=root+'/alliances/AAA',g=docs.get(guildPath);
 await command('b','LEAVE','AAA',g.revision);
 assert.equal((await market('b')).offers.length,0);assert.equal((await market('b')).own[0].membershipValid,false);
 c=await call('c','syncState');c=await game('c',c,post);
 bb=await call('b','syncState');bb=await game('b',bb,{type:'CANCEL_EXCHANGE',offerId:old.id});assert.equal(bb.state.exchange.open.length,0);
 // Expiry is exact and reclaim remains available after board pruning.
 clock=open.expiresAtMs;assert.equal((await market('c')).offers.length,0);a=await call('a','syncState');a=await game('a',a,{type:'CANCEL_EXCHANGE',offerId:open.id});assert.equal(a.state.exchange.history.at(-1).status,'EXPIRED');
 await assert.rejects(call(null,'getAllianceExchange'),err('AUTH_REQUIRED'));
 console.log('PASS regional exchange callable: real escrow, atomic two-account conservation, competing buyers, exact replay, stale revision, alliance isolation, leave/prune/reclaim, expiry and privacy');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
