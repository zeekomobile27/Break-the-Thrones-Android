// Actual callable handler with an isolated bounded query adapter; not a Firebase performance test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const {transition,directoryQuery,directoryPage,DIRECTORY_PAGE_SIZE}=require('../lib/alliance');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let pending=Promise.resolve(),queried=0,maxLimit=0;
function collection(p){return {doc:id=>ref(p+'/'+id),where:(field,op,value)=>query(p,{field,op,value})};}
function query(p,c){const n=(fields)=>query(p,{...c,...fields});return {orderBy:f=>{assert.equal(f,'__name__');return n({ordered:true});},startAt:start=>n({start}),startAfter:after=>n({after}),endAt:end=>n({end}),limit:limit=>n({limit}),get:async()=>{
 assert.deepEqual([c.field,c.op,c.value,c.ordered],['closed','==',false,true]);assert(c.limit<=21);maxLimit=Math.max(maxLimit,c.limit);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).filter(d=>d.data().closed===false).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(d=>(c.start===undefined||d.id>=c.start)&&(c.after===undefined||d.id>c.after)&&(c.end===undefined||d.id<=c.end)).slice(0,c.limit);
 queried+=rows.length;return {docs:rows,size:rows.length};
 }};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=pending.then(async()=>{const writes=[];let write=false;const tx={delete:r=>{write=true;writes.push(()=>docs.delete(r.path));},get:async r=>{assert(!write);return r.path===undefined?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});pending=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const loader=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp(){}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};return loader.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);}finally{Module._load=loader;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});
const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});
const dir=(uid,prefix='',after=null)=>call(uid,'getAllianceDirectory',{prefix,after});
const op=(uid,type,tag,revision,mode=null,target=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,mode,target}});
const assertError=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
(async()=>{
 assert.equal(DIRECTORY_PAGE_SIZE,20);for(const x of [null,{},'a','_','A'.repeat(9),'A B'])assert.throws(()=>directoryQuery(x,null),/ALLIANCE_INVALID_DIRECTORY/);
 for(const x of ['OTHER','S','S!'])assert.throws(()=>directoryQuery('SEA',x),/ALLIANCE_INVALID_DIRECTORY/);
 assert.throws(()=>directoryPage([{tag:'SEA',guild:{}}],directoryQuery('',null)),/ALLIANCE_INTEGRITY/);
 await assert.rejects(dir(null),assertError('AUTH_REQUIRED'));await assert.rejects(dir('uninitialised'),assertError('SYNC_REQUIRED'));
 for(const uid of ['leader','member','reader'])await call(uid,'syncState');
 await assert.rejects(dir('reader','S','XYZ'),assertError('ALLIANCE_INVALID_DIRECTORY','invalid-argument'));
 await assert.rejects(call('reader','getAllianceDirectory',{prefix:'',after:null,limit:1000}),assertError('INVALID_FIELDS'));
 console.log('PASS directory: strict bounded input, cursor scope, authenticated initialized players only');
 // Populate old-compatible guild records using the real transition, plus a live alliance through callable.
 const root='demoRealms/demo-realm-1/alliances/',id='a'.repeat(64),now=1700000000000;
 for(let i=0;i<27;i++){const tag='SEA'+String(i).padStart(2,'0');const g=transition(undefined,id,{tag:null},undefined,{type:'CREATE',tag,revision:0,mode:i%2?'APPROVAL':'OPEN',target:null},now).guild;if(i===4){g.closed=true;g.members=[];g.requests=[];delete g.history;}docs.set(root+tag,g);}
 const g=transition(undefined,id,{tag:null},undefined,{type:'CREATE',tag:'ZED',revision:0,mode:'OPEN',target:null},now).guild;docs.set(root+'ZED',g);
 const before=clone([...docs]);const first=await dir('reader','SEA'),second=await dir('reader','SEA',first.nextCursor);assert.equal(first.entries.length,20);assert.equal(second.entries.length,6);assert.equal(second.nextCursor,null);
 const all=[...first.entries,...second.entries].map(x=>x.tag);assert.equal(new Set(all).size,26);assert(!all.includes('SEA04'));assert(all.every(x=>x.startsWith('SEA')));assert.equal(maxLimit,21);assert.equal(queried,27);assert.deepEqual([...docs],before);
 assert(first.entries.every(e=>Object.keys(e).sort().join(',')==='full,memberCount,memberLimit,mode,revision,tag'));
 assert.equal((await dir('reader','NONE')).entries.length,0);
 console.log('PASS directory: 27 bounded document reads over two pages, no duplicates, closed guilds excluded and public fields only');
 await op('leader','CREATE','BTT',0,'APPROVAL');
 const b=(await call('member','getAlliance',{tag:null})).selfId;await op('member','REQUEST','BTT',1);const card=(await dir('reader','BTT')).entries[0];assert.equal(card.memberCount,1);assert.equal(card.revision,2);assert(!JSON.stringify(card).includes(b));
 const d=(await call('leader','getAllianceDashboard')).alliance;assert.equal(d.requests[0].id,b);await op('leader','APPROVE','BTT',2,null,b);
 assert.equal((await dir('reader','BTT')).entries[0].memberCount,2);await op('leader','REMOVE','BTT',3,null,b);await op('leader','CLOSE','BTT',4);
 assert.equal((await dir('reader','BTT')).entries.length,0);assert.equal((await call('member','getAllianceDashboard')).membership,null);
 console.log('PASS directory: live create, admission, revocation, close and private applicant identity');
 docs.set(root+'SEA00',{...docs.get(root+'SEA00'),revision:0});
 await assert.rejects(dir('reader','SEA00'),assertError('ALLIANCE_INTEGRITY'));
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(dir('reader'),assertError('DEMO_ONLY'));
 console.log('PASS directory: corrupt record rejects whole page and production gate remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;});
