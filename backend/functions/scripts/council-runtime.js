// Isolated debug practice runtime. No Firebase, network, production credentials or external bridge.
// The callable module below is the exact compiled backend, with a bounded local transaction adapter.
function installCouncil(g, modules) {
 'use strict';
 const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
 if (!g.structuredClone) g.structuredClone = clone;
 if (!Object.hasOwn) Object.hasOwn = (o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 if (!Object.fromEntries) Object.fromEntries = xs=>{const o={};for(const [k,v] of xs)o[k]=v;return o;};
 const slots=['A','B','C','D','E'], uid=slot=>'practice-council-'+slot;
 const MAX_DOCS=6500, MAX_BYTES=2_000_000;
 const process={env:Object.freeze({FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'isolated',FIREBASE_AUTH_EMULATOR_HOST:'isolated',GCLOUD_PROJECT:'demo-break-the-thrones'})};
 // SHA-256, exactly the same byte order and UTF-8 identities as Node crypto.
 const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
 const rotr=(x,n)=>(x>>>n)|(x<<(32-n));
 function sha256(str){
  const bytes=new TextEncoder().encode(str),len=bytes.length,n=Math.ceil((len+9)/64)*64,b=new Uint8Array(n),v=new DataView(b.buffer),w=new Uint32Array(64);
  b.set(bytes);b[len]=128;v.setUint32(n-8,Math.floor(len*8/0x100000000));v.setUint32(n-4,len*8>>>0);
  const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  for(let off=0;off<n;off+=64){
   for(let i=0;i<16;i++)w[i]=v.getUint32(off+4*i);
   for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=(w[i-16]+(rotr(x,7)^rotr(x,18)^(x>>>3))+w[i-7]+(rotr(y,17)^rotr(y,19)^(y>>>10)))>>>0;}
   let [a,c,d,e,f,j,k,l]=h;
   for(let i=0;i<64;i++){const t1=(l+(rotr(f,6)^rotr(f,11)^rotr(f,25))+((f&j)^(~f&k))+K[i]+w[i])>>>0,t2=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&c)^(a&d)^(c&d)))>>>0;l=k;k=j;j=f;f=(e+t1)>>>0;e=d;d=c;c=a;a=(t1+t2)>>>0;}
   [a,c,d,e,f,j,k,l].forEach((q,i)=>h[i]=(h[i]+q)>>>0);
  }
  return h;
 }
 function createHash(algorithm){
  if(algorithm!=='sha256')throw Error('LOCAL_HASH_UNSUPPORTED');
  let value='',finished=false;
  return {update(s){if(finished||typeof s!=='string')throw Error('LOCAL_HASH_INPUT');value+=s;return this;},digest(format){if(finished)throw Error('LOCAL_HASH_DONE');finished=true;const h=sha256(value);
    if(format==='hex')return Array.from(h,x=>x.toString(16).padStart(8,'0')).join('');
    if(format!==undefined)throw Error('LOCAL_HASH_FORMAT');
    return {readUInt32BE(offset){if(!Number.isInteger(offset)||offset%4||offset<0||offset>28)throw Error('LOCAL_HASH_OFFSET');return h[offset/4];}};
  }};
 }
 // All top-level requests and all local transactions are strictly serial. No asynchronous
 // context can overlap; reject reentry rather than pretending to implement Node's full ALS.
 class SerialScope {
  getStore(){return this.value;}
  async run(value,fn){if(this.value!==undefined)throw Error('LOCAL_SCOPE_OVERLAP');this.value=value;try{return await fn();}finally{this.value=undefined;}}
 }
 class HttpsError extends Error {constructor(code,message){super(message);this.code=code;}}
 let records=null, transactionActive=false;
 const seg=s=>{if(typeof s!=='string'||!s.length||s.length>180||/[\/\u0000]/.test(s)||s==='.'||s==='..'||/^__.*__$/.test(s))throw Error('LOCAL_INVALID_PATH');return s;};
 const validPath=p=>typeof p==='string'&&p.length<=1024&&/^(demoPlayers|demoRealms)\//.test(p)&&p.split('/').length%2===0&&p.split('/').every(s=>{try{seg(s);return true;}catch{return false;}});
 const validObj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const ref=p=>({path:p,id:p.split('/').at(-1),collection:n=>collection(p+'/'+seg(n))});
 const query=(p,opt={})=>({
  kind:'query',path:p,opt,
  orderBy(key){
   const timed=key==='runAtMs'&&['/worldDeadlines','/occasionForecasts','/personalDeadlines','/rallyDeadlines','/reinforcementReturns','/cityMarchDeadlineRetries'].some(s=>p.endsWith(s))||key==='dueAtMs'&&p.endsWith('/cityMarchDeadlines');
   if(key!=='__name__'&&!timed)throw Error('LOCAL_QUERY_ORDER');return query(p,{...opt,ordered:key});
  },
  async get(){return read(query(p,opt));},
  where(key,op,value){if(key!=='closed'||op!=='=='||value!==false||opt.filter)throw Error('LOCAL_QUERY_FILTER');return query(p,{...opt,filter:true});},
  startAfter(after){if(opt.ordered!=='__name__')throw Error('LOCAL_QUERY_ORDER');return query(p,{...opt,after:seg(after)});},
  limit(limit){if(!Number.isSafeInteger(limit)||limit<1||limit>101)throw Error('LOCAL_QUERY_LIMIT');return query(p,{...opt,limit});}
 });
 const collection=p=>({...query(p),doc:id=>ref(p+'/'+seg(id))});
 const snap=(p,m)=>({id:p.split('/').at(-1),exists:m.has(p),data:()=>clone(m.get(p))});
 function read(r){
  if(r.kind==='query'){
   const {ordered,filter,after,limit}=r.opt;
   if(!ordered||!limit)throw Error('LOCAL_UNBOUNDED_QUERY');
   const keys=[...records.keys()].filter(p=>p.startsWith(r.path+'/')&&!p.slice(r.path.length+1).includes('/')).filter(p=>(!filter||records.get(p).closed===false)&&(ordered==='__name__'||typeof records.get(p)[ordered]==='number')).sort((a,b)=>ordered==='__name__'?(a<b?-1:a>b?1:0):records.get(a)[ordered]-records.get(b)[ordered]||(a<b?-1:a>b?1:0));
   const docs=keys.filter(p=>after===undefined||p.split('/').at(-1)>after).slice(0,limit).map(p=>snap(p,records));
   return {docs,size:docs.length,empty:docs.length===0};
  }
  if(!validPath(r.path))throw Error('LOCAL_INVALID_PATH');return snap(r.path,records);
 }
 const db={collection:n=>collection(seg(n)),async runTransaction(fn){
  if(!records||transactionActive)throw Error('LOCAL_TRANSACTION_OVERLAP');
  transactionActive=true;let writing=false;const writes=[];
  function write(r,value,kind,options){if(!validPath(r.path)||kind!=='delete'&&!validObj(value)||options&&options.merge!==true)throw Error('LOCAL_INVALID_WRITE');if(writes.length>=500)throw Error('LOCAL_WRITE_LIMIT');writing=true;writes.push({path:r.path,value:clone(value),kind,merge:options?.merge===true});}
  const tx={get:async r=>{if(writing)throw Error('LOCAL_READ_AFTER_WRITE');return read(r);},
   set:(r,v,o)=>write(r,v,'set',o),create:(r,v)=>write(r,v,'create'),delete:r=>write(r,undefined,'delete')};
  try{
   const result=await fn(tx), next=new Map(records);
   for(const w of writes){
    if(w.kind==='delete')next.delete(w.path);
    else {if(w.kind==='create'&&next.has(w.path))throw Error('LOCAL_ALREADY_EXISTS');next.set(w.path,w.merge?{...next.get(w.path),...w.value}:w.value);}
   }
   if(next.size>MAX_DOCS)throw Error('LOCAL_COUNCIL_STORAGE_LIMIT');records=next;return result;
  }finally{transactionActive=false;}
 }};
 const stubs={'node:crypto':{createHash},'node:async_hooks':{AsyncLocalStorage:SerialScope},'firebase-admin/app':{initializeApp(){}},'firebase-admin/firestore':{getFirestore:()=>db,FieldPath:{documentId:()=> '__name__'}},'firebase-functions/v2/https':{onCall:(_opts,fn)=>fn,HttpsError}};
 const cache=Object.create(null);
 function req(k){if(Object.hasOwn(stubs,k))return stubs[k];if(cache[k])return cache[k].exports;if(!Object.hasOwn(modules,k))throw Error('LOCAL_UNSUPPORTED_MODULE');const m={exports:{}};cache[k]=m;modules[k](m,m.exports,req,process);return m.exports;}
 const api=req('./index'),engine=req('./engine'),world=req('./world'),land=req('./worldLand'),integrity=req('./integrity');
 // Named, prepared practice accounts only. A-D allow two alliances; E tests level-five travel.
 // This fixture never runs in the server or personal city and cannot accept user-authored balances.
 function seed(now){
  const next=new Map();
  for(let i=0;i<slots.length;i++){
   const slot=slots[i],s=engine.initialState(now),x=500+i*4,y=520,realm=world.REALM,level=slot==='E'?5:18;
   if(land.protectedLand(x,y))throw Error('LOCAL_SEED_RESERVED');
   for(const k of Object.keys(s.buildings))s.buildings[k]=level;
   s.resources={wheat:1000000,iron:1000000,gold:1000000};
   if(slot!=='E'){s.troops['INFANTRY:1']={available:1200,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':1000}}};}
   s.home={realm,x,y};s.kingdom={id:realm,freeUsed:false,assignedAtMs:now,lastTransferAtMs:null,lastRelocateAtMs:null};
   integrity.assertPlayerIntegrity(s);
   next.set('demoPlayers/'+uid(slot),s);
   next.set('demoRealms/'+realm+'/chunks/'+world.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+world.tileKey(x,y),{x,y,kind:'CASTLE'});
  }
  return next;
 }
 function load(q){
  if(!Array.isArray(q.records)||q.records.length>MAX_DOCS)throw Error('LOCAL_COUNCIL_CORRUPT');
  if(q.records.length===0){if(q.initialized)throw Error('LOCAL_COUNCIL_CORRUPT');return seed(q.now);}
  if(!q.initialized)throw Error('LOCAL_COUNCIL_CORRUPT');
  const m=new Map();
  for(const pair of q.records){if(!Array.isArray(pair)||pair.length!==2||!validPath(pair[0])||!validObj(pair[1])||m.has(pair[0]))throw Error('LOCAL_COUNCIL_CORRUPT');m.set(pair[0],pair[1]);}
  for(const slot of slots)if(!m.has('demoPlayers/'+uid(slot)))throw Error('LOCAL_COUNCIL_CORRUPT');
  return m;
 }
 // Fixed practice-only compensation samples. No admin callable, no arbitrary reward
 // constructor exposed to Android. Install once without resetting existing saves.
 function installCompensationFixture(now){
  const root='demoRealms/demo-operations/',marker=root+'administration/practiceCompensationFixture',index=root+'administration/activeCompensations';
  if(records.has(marker)||records.has(index))return;
  const C=req('./compensations');
  let active=C.checkActiveCampaigns(undefined);
  const specs=[
   ['practice-compensation-all-v1',{scope:'ALL',realm:null,targetUid:null,reason:'MAINTENANCE',reward:{resources:{wheat:1200,iron:1000,gold:500},items:{SPEED_BUILD_15M:1}},delayMs:0,durationMs:7*86400000}],
   ['practice-compensation-A-v1',{scope:'PLAYER',realm:null,targetUid:uid('A'),reason:'CORRECTION',reward:{resources:{wheat:0,iron:0,gold:500},items:{FORGE_MATERIAL:1}},delayMs:0,durationMs:7*86400000}]
  ];
  for(const [id,spec] of specs){
   const path=root+'compensationCampaigns/'+id;if(records.has(path))throw Error('LOCAL_COMPENSATION_FIXTURE_INTEGRITY');
   const c=C.approveCampaign(C.newDraft(id,spec,'practice-issuer',now),'practice-reviewer',now);
   records.set(path,c);active=C.activeAfter(active,c,now);
  }
  records.set(index,active);records.set(marker,{version:1,installedAtMs:now});
 }
 const callableNames=Object.keys(api).filter(n=>typeof api[n]==='function');
 let inFlight=false;
 async function dispatch(raw){
  if(inFlight)return {ok:false,status:'UNAVAILABLE',reason:'LOCAL_COUNCIL_BUSY'};
  inFlight=true;const originalNow=Date.now;
  try{
   if(typeof raw!=='string'||raw.length>MAX_BYTES+10000)throw Error('LOCAL_COUNCIL_STORAGE_LIMIT');
   const q=JSON.parse(raw);
   if(!slots.includes(q.slot)||!Number.isSafeInteger(q.now)||q.now<0||typeof q.initialized!=='boolean'||!callableNames.includes(q.method)||!validObj(q.data))throw new HttpsError('invalid-argument','LOCAL_INVALID_CALL');
   records=load(q);const before=new Map(records);Date.now=()=>q.now;installCompensationFixture(q.now);
   // Only practice mode retimes work when the council refreshes; live maintenance is server-only.
   if(q.method==='syncState'&&Object.keys(q.data).length===0){
    const realm=req('./kingdoms').residenceId(records.get('demoPlayers/'+uid(q.slot)));
    await api.internalGovernanceMaintenance.runGovernanceDeadlineBatch(realm);
    await api.internalWarMaintenance.runWarDeadlineBatch(realm);
    await api.internalWorldMaintenance.runWorldDeadlineBatch(realm);
    await api.internalWorldMaintenance.runVisibleRouteCleanup(realm);
    await api.internalPersonalMaintenance.runPersonalDeadlineBatch(realm);
    await api.internalCompensationMaintenance.pruneCompensations();
   }
   const result=await api[q.method]({auth:{uid:uid(q.slot)},data:q.data});
   const next=[...records];if(new TextEncoder().encode(JSON.stringify(next)).length>MAX_BYTES)throw Error('LOCAL_COUNCIL_STORAGE_LIMIT');
   const changes=q.initialized?next.filter(([p,v])=>!before.has(p)||JSON.stringify(before.get(p))!==JSON.stringify(v)).concat([...before.keys()].filter(p=>!records.has(p)).map(p=>[p,null])):next;
   return {ok:true,result,changes};
  }catch(e){
   // Unknown errors are NOT definitive rejections: keep the journal for a safe retry.
   const status=e instanceof HttpsError?e.code.toUpperCase().replace(/-/g,'_'):'INTERNAL';
   return {ok:false,status,reason:String(e?.message||'LOCAL_COUNCIL_FAILED')};
  }finally{Date.now=originalNow;records=null;inFlight=false;}
 }
 // WebView JavaScript evaluation does not await promises. Use bounded chunk transport
 // (no native JS interface, no URL/file/network access, no exposed Firestore client).
 let transfer=null;
 g.bttCouncilPrepare=key=>{if(inFlight||transfer?.started&&transfer.result===null||typeof key!=='string'||key.length>80)return false;transfer={key,input:'',result:null,started:false};return true;};
 g.bttCouncilAppend=(key,part)=>{if(!transfer||transfer.key!==key||transfer.started||typeof part!=='string'||part.length>65536||transfer.input.length+part.length>MAX_BYTES+10000)return false;transfer.input+=part;return true;};
 g.bttCouncilStart=key=>{if(!transfer||transfer.key!==key||inFlight||transfer.started)return false;const current=transfer;current.started=true;const raw=current.input;current.input='';dispatch(raw).then(r=>{current.result=JSON.stringify(r);});return true;};
 g.bttCouncilLength=key=>transfer?.key===key&&transfer.result!==null?transfer.result.length:-1;
 g.bttCouncilChunk=(key,offset,n)=>transfer?.key===key&&Number.isInteger(offset)&&offset>=0&&Number.isInteger(n)&&n>0&&n<=65536&&transfer.result!==null?transfer.result.slice(offset,offset+n):null;
 g.bttCouncilClear=key=>{if(transfer?.key===key&&!inFlight&&(!transfer.started||transfer.result!==null))transfer=null;return true;};
 // Test harness uses the exact same chunk API as Android.
}
