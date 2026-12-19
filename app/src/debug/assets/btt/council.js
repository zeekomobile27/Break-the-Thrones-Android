(function(){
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

installCouncil(globalThis,{"./academy":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.studyLevel = exports.ACADEMY = void 0;
exports.studyQuote = studyQuote;
exports.academyView = academyView;
// Independent advanced paths; five levels each. Basic research retains original identifiers.
exports.ACADEMY = {
    AGRICULTURE: { branch: 'ECONOMY', castle: 4, base: 600, property: 'WHEAT', bonus: 2 },
    METALLURGY: { branch: 'ECONOMY', castle: 5, base: 850, property: 'IRON', bonus: 2 },
    TREASURY: { branch: 'ECONOMY', castle: 6, base: 1000, property: 'GOLD', bonus: 2 },
    ENGINEERING: { branch: 'CONSTRUCTION', castle: 7, base: 1200, property: 'BUILD', bonus: 2 },
    MEDICINE: { branch: 'TRAINING', castle: 8, base: 1300, property: 'HEAL', bonus: 3 },
    LOGISTICS: { branch: 'TRAINING', castle: 9, base: 1500, property: 'CAMP', bonus: 2 },
    SCHOLARSHIP: { branch: 'CONSTRUCTION', castle: 10, base: 1600, property: 'RESEARCH', bonus: 2 },
};
const studyLevel = (s, key) => s.academy?.[key] ?? 0;
exports.studyLevel = studyLevel;
function studyQuote(s, key) { const d = exports.ACADEMY[key], level = (0, exports.studyLevel)(s, key) + 1; if (level > 5)
    return null; return { level, castle: d.castle + (level - 1) * 3, branch: d.branch, basicLevel: level * 2, resources: { wheat: d.base * level * level, iron: Math.ceil(d.base * .8) * level * level, gold: Math.ceil(d.base * .3) * level * level }, durationMs: 300000 * level * level }; }
function academyView(s) { return Object.keys(exports.ACADEMY).map(id => { const d = exports.ACADEMY[id], level = (0, exports.studyLevel)(s, id), next = studyQuote(s, id); return { id, level, property: d.property, bonus: level * d.bonus, next, eligible: !!next && s.buildings.CASTLE >= next.castle && s.research[next.branch] >= next.basicLevel }; }); }

},
"./activities":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WEEKLY = exports.weekId = exports.WEEK_MS = exports.GOALS = void 0;
exports.weeklyAt = weeklyAt;
exports.weeklyGoals = weeklyGoals;
exports.recordWeekly = recordWeekly;
exports.freshActivities = freshActivities;
exports.count = count;
exports.goals = goals;
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const daily_1 = require("./daily");
const season_1 = require("./season");
// Permanent, non-expiring goals: no streaks or forfeiture, fixed virtual rewards.
exports.GOALS = { TRIAL_3: { counter: 'trial', target: 3, resources: { wheat: 1500, iron: 1000, gold: 500 }, item: 'FORGE_MATERIAL', count: 1 }, TRIAL_6: { counter: 'trial', target: 6, resources: { wheat: 6000, iron: 4000, gold: 2000 }, item: 'REFINE_MATERIAL', count: 2 }, TRIAL_12: { counter: 'trial', target: 12, resources: { wheat: 25000, iron: 20000, gold: 8000 }, item: 'DEVELOPMENT_MEDAL', count: 3 }, BUILD_3: { counter: 'build', target: 3, resources: { wheat: 1000, iron: 750, gold: 300 }, item: 'SPEED_BUILD_15M', count: 1 }, TRAIN_100: { counter: 'train', target: 100, resources: { wheat: 1200, iron: 800, gold: 400 }, item: 'SPEED_TRAIN_15M', count: 1 }, PROMOTE_50: { counter: 'promote', target: 50, resources: { wheat: 1500, iron: 1000, gold: 500 }, item: 'HERO_XP_BOOK', count: 2 }, RESEARCH_3: { counter: 'research', target: 3, resources: { wheat: 1500, iron: 1200, gold: 500 }, item: 'REFINE_MATERIAL', count: 1 }, EXPLORE_3: { counter: 'explore', target: 3, resources: { wheat: 900, iron: 900, gold: 600 }, item: 'FORGE_MATERIAL', count: 1 }, HERO_3: { counter: 'hero', target: 3, resources: { wheat: 500, iron: 500, gold: 800 }, item: 'HERO_XP_BOOK', count: 3 }, COLLECT_3000: { counter: 'collect', target: 3000, resources: { wheat: 600, iron: 600, gold: 300 }, item: 'VIP_1H', count: 1 },
    BUILD_15: { counter: 'build', target: 15, resources: { wheat: 3000, iron: 2400, gold: 900 }, item: 'SPEED_BUILD_15M', count: 2 },
    BUILD_50: { counter: 'build', target: 50, resources: { wheat: 12000, iron: 10000, gold: 3000 }, item: 'DEVELOPMENT_MEDAL', count: 1 },
    TRAIN_500: { counter: 'train', target: 500, resources: { wheat: 3000, iron: 2200, gold: 800 }, item: 'SPEED_TRAIN_15M', count: 2 },
    TRAIN_2500: { counter: 'train', target: 2500, resources: { wheat: 10000, iron: 8000, gold: 2500 }, item: 'SPEED_TRAIN_15M', count: 4 },
    PROMOTE_300: { counter: 'promote', target: 300, resources: { wheat: 3500, iron: 2500, gold: 900 }, item: 'SPEED_PROMOTE_15M', count: 2 },
    PROMOTE_1500: { counter: 'promote', target: 1500, resources: { wheat: 12000, iron: 9000, gold: 3000 }, item: 'DEVELOPMENT_MEDAL', count: 1 },
    RESEARCH_12: { counter: 'research', target: 12, resources: { wheat: 3500, iron: 2800, gold: 1000 }, item: 'SPEED_RESEARCH_15M', count: 2 },
    RESEARCH_30: { counter: 'research', target: 30, resources: { wheat: 10000, iron: 8000, gold: 3000 }, item: 'REFINE_MATERIAL', count: 3 },
    EXPLORE_15: { counter: 'explore', target: 15, resources: { wheat: 3000, iron: 3000, gold: 1500 }, item: 'FORGE_MATERIAL', count: 2 },
    EXPLORE_40: { counter: 'explore', target: 40, resources: { wheat: 9000, iron: 9000, gold: 4000 }, item: 'FORGE_MATERIAL', count: 4 },
    HERO_10: { counter: 'hero', target: 10, resources: { wheat: 2000, iron: 2000, gold: 1500 }, item: 'HERO_XP_BOOK', count: 4 },
    HERO_30: { counter: 'hero', target: 30, resources: { wheat: 6000, iron: 6000, gold: 3500 }, item: 'HERO_XP_BOOK', count: 8 },
    COLLECT_20000: { counter: 'collect', target: 20000, resources: { wheat: 1800, iron: 1800, gold: 800 }, item: 'SPEED_30M', count: 1 },
    COLLECT_100000: { counter: 'collect', target: 100000, resources: { wheat: 6000, iron: 6000, gold: 2500 }, item: 'VIP_1H', count: 2 }
};
// Monday UTC; completed weekly rewards remain claimable without an expiry.
exports.WEEK_MS = 604800000;
const weekId = (ms) => Math.floor((ms + 259200000) / exports.WEEK_MS);
exports.weekId = weekId;
exports.WEEKLY = { BUILD_3: { counter: 'build', target: 3, resources: { wheat: 500, iron: 500, gold: 150 }, item: 'SPEED_BUILD_15M', count: 1 }, TRAIN_100: { counter: 'train', target: 100, resources: { wheat: 500, iron: 300, gold: 150 }, item: 'SPEED_TRAIN_15M', count: 1 }, RESEARCH_3: { counter: 'research', target: 3, resources: { wheat: 500, iron: 400, gold: 200 }, item: 'REFINE_MATERIAL', count: 1 }, EXPLORE_3: { counter: 'explore', target: 3, resources: { wheat: 300, iron: 300, gold: 200 }, item: 'FORGE_MATERIAL', count: 1 } };
function weeklyAt(a, now) { const week = (0, exports.weekId)(now), w = a.weekly; if (!w)
    return { week, counts: {}, earned: {}, claimed: {} }; return week > w.week ? { week, counts: {}, earned: w.earned, claimed: w.claimed } : w; }
function weeklyGoals(a, now) { const w = weeklyAt(a, now); return { week: w.week, endsAtMs: (w.week + 1) * exports.WEEK_MS - 259200000, goals: Object.entries(exports.WEEKLY).map(([id, g]) => ({ ...g, id, progress: w.counts[g.counter] ?? 0, available: (w.earned[id] ?? 0) - (w.claimed[id] ?? 0) })) }; }
function recordWeekly(a, key, n, now) { const w = a.weekly = weeklyAt(a, now); if ((0, exports.weekId)(now) !== w.week)
    return; const old = w.counts[key] ?? 0; const next = Math.min(Number.MAX_SAFE_INTEGER, old + n); w.counts[key] = next; for (const [id, g] of Object.entries(exports.WEEKLY)) {
    if (g.counter === key && old < g.target && next >= g.target) {
        const k = id;
        w.earned[k] = (w.earned[k] ?? 0) + 1;
    }
} }
function freshActivities() { return { counts: {}, claimed: [] }; }
function count(a, key, n, now) { a.counts[key] = Math.min(Number.MAX_SAFE_INTEGER, (a.counts[key] ?? 0) + n); if (now !== undefined) {
    recordWeekly(a, key, n, now);
    (0, season_1.recordSeason)(a, key, n, now);
    (0, daily_1.recordDaily)(a, key, n, now);
    (0, occasions_1.recordOccasion)(a, key, n, now);
    (0, allianceCharters_1.recordCharter)(a, key, n, now);
} }
function goals(a) { return Object.entries(exports.GOALS).map(([id, g]) => ({ id, ...g, progress: a.counts[g.counter] ?? 0, claimed: a.claimed.includes(id) })); }

},
"./adventures":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.awayCount = exports.journeyLimit = exports.siteById = exports.adventureState = exports.SITES = void 0;
exports.journeyScore = journeyScore;
exports.adventureView = adventureView;
exports.launch = launch;
exports.finishJourney = finishJourney;
exports.cancelJourney = cancelJourney;
exports.letter = letter;
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const frontier_1 = require("./frontier");
const trials_1 = require("./trials");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
exports.SITES = [
    { id: 'MOON_GARDEN', castle: 2, units: 25, score: 100, durationMs: 180000, reward: { resources: { wheat: 500, iron: 300, gold: 200 }, items: { HERO_XP_BOOK: 1 }, hero: 1, shards: 3 } },
    { id: 'CRYSTAL_CAVE', castle: 4, units: 60, score: 280, durationMs: 600000, reward: { resources: { wheat: 1200, iron: 1000, gold: 500 }, items: { FORGE_MATERIAL: 1 }, hero: 2, shards: 6 } },
    { id: 'PHOENIX_LIBRARY', castle: 6, units: 120, score: 650, durationMs: 1200000, reward: { resources: { wheat: 2400, iron: 1800, gold: 1000 }, items: { HERO_XP_BOOK: 3, REFINE_MATERIAL: 1 }, hero: 3, shards: 10 } },
    { id: 'DRAGON_SANCTUARY', castle: 9, units: 250, score: 1600, durationMs: 2400000, reward: { resources: { wheat: 5000, iron: 3500, gold: 2000 }, items: { FORGE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 }, hero: 4, shards: 15 } },
    { id: 'STAR_TEMPLE', castle: 13, units: 500, score: 4000, durationMs: 5400000, reward: { resources: { wheat: 10000, iron: 8000, gold: 4000 }, items: { REFINE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 }, hero: 7, shards: 20 } },
    { id: 'CROWN_ARCHIVE', castle: 18, units: 1000, score: 10000, durationMs: 10800000, reward: { resources: { wheat: 24000, iron: 20000, gold: 10000 }, items: { DEVELOPMENT_MEDAL: 3, HERO_XP_BOOK: 5 }, hero: 9, shards: 40 } },
    { id: 'CELESTIAL_GATE', castle: 24, units: 1800, score: 24000, durationMs: 21600000, reward: { resources: { wheat: 45000, iron: 40000, gold: 22000 }, items: { DEVELOPMENT_MEDAL: 5, REFINE_MATERIAL: 4 }, hero: 10, shards: 60 } },
    { id: 'ETERNAL_ATLAS', castle: 30, units: 3000, score: 45000, durationMs: 43200000, reward: { resources: { wheat: 100000, iron: 80000, gold: 50000 }, items: { DEVELOPMENT_MEDAL: 8, HERO_XP_BOOK: 10 }, hero: 10, shards: 100 } },
];
const adventureState = (s) => s.adventures ?? { active: [], completed: [], mail: [] };
exports.adventureState = adventureState;
const siteById = (id) => exports.SITES.find(s => s.id === id);
exports.siteById = siteById;
const journeyLimit = (s) => s.buildings.CASTLE >= 18 ? 3 : s.buildings.CASTLE >= 8 ? 2 : 1;
exports.journeyLimit = journeyLimit;
const awayCount = (s) => (0, exports.adventureState)(s).active.reduce((n, j) => n + Object.values(j.units).reduce((a, b) => a + b, 0), 0);
exports.awayCount = awayCount;
function journeyScore(s, slot) { const f = (0, formations_1.formationSummary)(s, slot); const h = (0, strategy_1.heroStats)(s, f.hero); const hero = h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0; return f.power + hero; }
function adventureView(s) { const a = (0, exports.adventureState)(s); return { limit: (0, exports.journeyLimit)(s), away: (0, exports.awayCount)(s), active: a.active, mail: a.mail, unclaimed: a.mail.filter(m => !m.claimed).length, sites: exports.SITES.map(site => ({ ...site, open: s.buildings.CASTLE >= site.castle, completed: a.completed.includes(site.id), active: a.active.some(j => j.site === site.id), formations: [1, 2, 3].map(slot => { const f = (0, formations_1.formationSummary)(s, slot); const score = journeyScore(s, slot); return { slot, count: f.count, hero: f.hero, score, ready: s.buildings.CASTLE >= site.castle && !a.completed.includes(site.id) && !a.active.some(j => j.site === site.id) && a.active.length < (0, exports.journeyLimit)(s) && f.ready && f.hero > 0 && !!(0, strategy_1.heroStats)(s, f.hero) && f.count >= site.units && score >= site.score && !a.active.some(j => j.slot === slot || j.hero === f.hero) && !(0, trials_1.trialBusy)(s, slot, f.hero) && !(0, frontier_1.frontierBusy)(s, slot, f.hero) && !(0, wildlife_1.wildlifeBusy)(s, slot, f.hero) && !(0, landContests_1.dutyBusy)(s, slot, f.hero) }; }) })) }; }
function check(ok, error) { if (!ok)
    throw Error(error); }
function launch(s, siteId, slot, id, now) {
    const site = (0, exports.siteById)(siteId);
    check(site, 'INVALID_SITE');
    const a = s.adventures ?? (s.adventures = (0, exports.adventureState)(s));
    check(s.buildings.CASTLE >= site.castle, 'SITE_LOCKED');
    check(!a.completed.includes(site.id), 'SITE_COMPLETE');
    check(!a.active.some(j => j.site === site.id), 'SITE_ACTIVE');
    check(a.active.length < (0, exports.journeyLimit)(s), 'JOURNEY_LIMIT');
    const f = (0, formations_1.getFormation)(s, slot), view = (0, formations_1.formationSummary)(s, slot);
    check(view.ready && f.hero > 0 && !!(0, strategy_1.heroStats)(s, f.hero), 'FORMATION_NOT_READY');
    check(!a.active.some(j => j.slot === slot || j.hero === f.hero) && !(0, trials_1.trialBusy)(s, slot, f.hero) && !(0, frontier_1.frontierBusy)(s, slot, f.hero) && !(0, wildlife_1.wildlifeBusy)(s, slot, f.hero) && !(0, landContests_1.dutyBusy)(s, slot, f.hero), 'FORMATION_OR_HERO_AWAY');
    const score = journeyScore(s, slot);
    check(view.count >= site.units && score >= site.score, 'SITE_REQUIREMENTS');
    const units = { ...f.units };
    for (const [key, n] of Object.entries(units)) {
        check(s.troops[key]?.available >= n, 'NOT_ENOUGH_AVAILABLE');
        s.troops[key].available -= n;
    }
    const endsAtMs = now + site.durationMs;
    a.active.push({ id, site: site.id, slot, hero: f.hero, units, score, startsAtMs: now, endsAtMs });
    return { id, kind: 'ROYAL_JOURNEY', target: site.id, amount: 1, startsAtMs: now, endsAtMs, ruleset: s.ruleset, cost: { wheat: 0, iron: 0, gold: 0 } };
}
function release(s, id) { const a = s.adventures; const j = a?.active.find(j => j.id === id); check(a && j, 'JOURNEY_NOT_FOUND'); for (const [key, n] of Object.entries(j.units)) {
    const t = s.troops[key] ?? (s.troops[key] = { available: 0, wounded: 0 });
    t.available += n;
} a.active = a.active.filter(x => x.id !== id); return { a, j }; }
function finishJourney(s, id, now) { const { a, j } = release(s, id); const site = (0, exports.siteById)(j.site); check(site && !a.completed.includes(j.site), 'STATE_INCONSISTENT'); a.completed.push(j.site); a.mail.push({ id: j.site, site: j.site, atMs: now, reward: structuredClone(site.reward), claimed: false, score: j.score }); }
function cancelJourney(s, id) { release(s, id); }
function letter(s, id) { return (0, exports.adventureState)(s).mail.find(m => m.id === id); }

},
"./alliance":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DIRECTORY_PAGE_SIZE = exports.validId = exports.validTag = exports.HISTORY_LIMIT = exports.REQUEST_TTL = exports.REQUEST_LIMIT = exports.MEMBER_LIMIT = void 0;
exports.parseCommand = parseCommand;
exports.checkLink = checkLink;
exports.checkGuild = checkGuild;
exports.transition = transition;
exports.viewGuild = viewGuild;
exports.allianceHistory = allianceHistory;
exports.directoryQuery = directoryQuery;
exports.directoryPage = directoryPage;
// Civilian cooperation groups; pure deterministic transition, emulator only.
exports.MEMBER_LIMIT = 50, exports.REQUEST_LIMIT = 50, exports.REQUEST_TTL = 7 * 86400000;
exports.HISTORY_LIMIT = 40;
const fail = (reason) => { throw new Error('ALLIANCE_' + reason); };
const validTag = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
exports.validTag = validTag;
const validId = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
exports.validId = validId;
const integer = (x) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const types = ['CREATE', 'JOIN', 'REQUEST', 'WITHDRAW', 'APPROVE', 'REJECT', 'PROMOTE', 'DEMOTE', 'TRANSFER', 'REMOVE', 'LEAVE', 'CLOSE', 'MODE'];
const targets = ['APPROVE', 'REJECT', 'PROMOTE', 'DEMOTE', 'TRANSFER', 'REMOVE'];
function parseCommand(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return fail('INVALID_COMMAND');
    const x = raw;
    if (Object.keys(x).length !== 5 || !['mode', 'revision', 'tag', 'target', 'type'].every(k => Object.hasOwn(x, k)) || typeof x.type !== 'string' || !types.includes(x.type) || !(0, exports.validTag)(x.tag) || !integer(x.revision))
        return fail('INVALID_COMMAND');
    if (targets.includes(x.type) ? !(0, exports.validId)(x.target) : x.target !== null)
        return fail('INVALID_COMMAND');
    if (['CREATE', 'MODE'].includes(x.type) ? !(x.mode === 'OPEN' || x.mode === 'APPROVAL') : x.mode !== null)
        return fail('INVALID_COMMAND');
    return { type: x.type, tag: x.tag, revision: x.revision, target: x.target, mode: x.mode };
}
function checkLink(raw) {
    if (!raw || typeof raw !== 'object' || Object.keys(raw).join(',') !== 'tag')
        return fail('INTEGRITY');
    const x = raw.tag;
    if (x !== null && !(0, exports.validTag)(x))
        return fail('INTEGRITY');
    return { tag: x };
}
function checkGuild(g, tag) {
    if (!g || g.tag !== tag || !(0, exports.validTag)(g.tag) || !integer(g.revision) || g.revision < 1 || !integer(g.createdAtMs) || typeof g.closed !== 'boolean' || !['OPEN', 'APPROVAL'].includes(g.mode) || !Array.isArray(g.members) || !Array.isArray(g.requests) || g.members.length > exports.MEMBER_LIMIT || g.requests.length > exports.REQUEST_LIMIT)
        return fail('INTEGRITY');
    const ids = new Set(), epochs = new Set();
    let leaders = 0;
    for (const m of g.members) {
        if (!m || !(0, exports.validId)(m.id) || ids.has(m.id) || !integer(m.joinedAtMs) || m.joinedAtMs < g.createdAtMs || (m.joinedRevision !== undefined && (!integer(m.joinedRevision) || m.joinedRevision < 1 || m.joinedRevision > g.revision)) || !['LEADER', 'OFFICER', 'MEMBER'].includes(m.role))
            return fail('INTEGRITY');
        ids.add(m.id);
        if (m.joinedRevision !== undefined) {
            if (epochs.has(m.joinedRevision))
                return fail('INTEGRITY');
            epochs.add(m.joinedRevision);
        }
        if (m.role === 'LEADER')
            leaders++;
    }
    for (const r of g.requests) {
        if (!r || !(0, exports.validId)(r.id) || ids.has(r.id) || !integer(r.atMs) || r.atMs < g.createdAtMs)
            return fail('INTEGRITY');
        ids.add(r.id);
    }
    if (g.closed ? (g.members.length !== 0 || g.requests.length !== 0) : (leaders !== 1))
        return fail('INTEGRITY');
    // Legacy guilds have no journal. The first new command begins a contiguous retained suffix.
    if (g.history !== undefined) {
        if (!Array.isArray(g.history) || g.history.length < 1 || g.history.length > exports.HISTORY_LIMIT)
            return fail('INTEGRITY');
        let previousTime = g.createdAtMs;
        for (const [i, e] of g.history.entries()) {
            if (!e || Object.keys(e).length !== 6 || !integer(e.revision) || e.revision !== g.revision - g.history.length + i + 1 || e.revision < 1 || !integer(e.atMs) || e.atMs < previousTime || !(0, exports.validId)(e.actor))
                return fail('INTEGRITY');
            try {
                parseCommand({ type: e.type, tag: g.tag, revision: e.revision - 1, target: e.target, mode: e.mode });
            }
            catch {
                return fail('INTEGRITY');
            }
            if ((e.type === 'CREATE') !== (e.revision === 1))
                return fail('INTEGRITY');
            previousTime = e.atMs;
        }
    }
    return g;
}
function transition(old, actor, actorLink, targetLink, c, now) {
    if (!(0, exports.validId)(actor) || !integer(now))
        return fail('INTEGRITY');
    const al = checkLink(actorLink);
    if (c.type === 'CREATE') {
        if (old || c.revision !== 0)
            return fail('TAG_RESERVED');
        if (al.tag !== null)
            return fail('ALREADY_MEMBER');
        return { guild: checkGuild({ tag: c.tag, revision: 1, mode: c.mode, closed: false, createdAtMs: now, members: [{ id: actor, role: 'LEADER', joinedAtMs: now, joinedRevision: 1 }], requests: [], history: [{ revision: 1, atMs: now, type: c.type, actor, target: null, mode: c.mode }] }, c.tag), actorLink: { tag: c.tag } };
    }
    if (!old)
        return fail('NOT_FOUND');
    const g = structuredClone(checkGuild(old, c.tag));
    if (g.closed)
        return fail('CLOSED');
    if (g.revision !== c.revision)
        return fail('REVISION_CONFLICT');
    if (now < g.createdAtMs || g.revision >= Number.MAX_SAFE_INTEGER)
        return fail('INTEGRITY');
    g.requests = g.requests.filter(r => now - r.atMs < exports.REQUEST_TTL);
    const me = g.members.find(m => m.id === actor), other = g.members.find(m => m.id === c.target), request = g.requests.find(r => r.id === c.target);
    if ((al.tag === c.tag) !== Boolean(me))
        return fail('INTEGRITY');
    const lead = me?.role === 'LEADER', staff = lead || me?.role === 'OFFICER';
    let next = al, tl;
    const requireMember = () => { if (!me)
        return fail('NOT_MEMBER'); };
    const requireLeader = () => { if (!lead)
        return fail('FORBIDDEN'); };
    const requireStaff = () => { if (!staff)
        return fail('FORBIDDEN'); };
    const free = () => { if (al.tag !== null)
        return fail('ALREADY_MEMBER'); };
    const room = () => { if (g.members.length >= exports.MEMBER_LIMIT)
        return fail('FULL'); };
    const removeRequest = (id) => { g.requests = g.requests.filter(r => r.id !== id); };
    const add = (id) => { room(); g.members.push({ id, role: 'MEMBER', joinedAtMs: now, joinedRevision: g.revision + 1 }); removeRequest(id); };
    switch (c.type) {
        case 'JOIN':
            free();
            if (g.mode !== 'OPEN')
                return fail('APPROVAL_REQUIRED');
            add(actor);
            next = { tag: c.tag };
            break;
        case 'REQUEST':
            free();
            if (g.mode !== 'APPROVAL')
                return fail('OPEN_JOIN');
            if (g.requests.some(r => r.id === actor))
                return fail('ALREADY_REQUESTED');
            if (g.requests.length >= exports.REQUEST_LIMIT)
                return fail('REQUESTS_FULL');
            g.requests.push({ id: actor, atMs: now });
            break;
        case 'WITHDRAW':
            if (!g.requests.some(r => r.id === actor))
                return fail('NO_REQUEST');
            removeRequest(actor);
            break;
        case 'APPROVE':
            requireStaff();
            if (!request || !targetLink)
                return fail('NO_REQUEST');
            if (checkLink(targetLink).tag !== null)
                return fail('ALREADY_MEMBER');
            add(request.id);
            tl = { tag: c.tag };
            break;
        case 'REJECT':
            requireStaff();
            if (!request)
                return fail('NO_REQUEST');
            removeRequest(request.id);
            break;
        case 'PROMOTE':
        case 'DEMOTE':
        case 'TRANSFER':
        case 'REMOVE': {
            requireLeader();
            if (!other || other.id === actor || !targetLink || checkLink(targetLink).tag !== c.tag)
                return fail('INVALID_TARGET');
            if (c.type === 'PROMOTE') {
                if (other.role !== 'MEMBER')
                    return fail('INVALID_ROLE');
                other.role = 'OFFICER';
            }
            if (c.type === 'DEMOTE') {
                if (other.role !== 'OFFICER')
                    return fail('INVALID_ROLE');
                other.role = 'MEMBER';
            }
            if (c.type === 'TRANSFER') {
                me.role = 'MEMBER';
                other.role = 'LEADER';
            }
            if (c.type === 'REMOVE') {
                g.members = g.members.filter(m => m.id !== other.id);
                tl = { tag: null };
            }
            break;
        }
        case 'LEAVE':
            requireMember();
            if (lead)
                return fail('TRANSFER_OR_CLOSE');
            g.members = g.members.filter(m => m.id !== actor);
            next = { tag: null };
            break;
        case 'CLOSE':
            requireLeader();
            if (g.members.length !== 1)
                return fail('MEMBERS_REMAIN');
            g.closed = true;
            g.members = [];
            g.requests = [];
            next = { tag: null };
            break;
        case 'MODE':
            requireLeader();
            g.mode = c.mode;
            break;
        default: return fail('INVALID_COMMAND');
    }
    g.revision++;
    g.history = [...(g.history ?? []), { revision: g.revision, atMs: now, type: c.type, actor, target: c.target, mode: c.mode }].slice(-exports.HISTORY_LIMIT);
    return { guild: checkGuild(g, c.tag), actorLink: next, ...(tl ? { targetLink: tl } : {}) };
}
function viewGuild(g, actor, now) {
    checkGuild(g, g.tag);
    const me = g.members.find(m => m.id === actor), staff = me?.role === 'LEADER' || me?.role === 'OFFICER';
    return { tag: g.tag, revision: g.revision, mode: g.mode, closed: g.closed, memberCount: g.members.length, memberLimit: exports.MEMBER_LIMIT, role: me?.role ?? null, requested: g.requests.some(r => r.id === actor && now - r.atMs < exports.REQUEST_TTL), members: me ? g.members : [], requests: staff ? g.requests.filter(r => now - r.atMs < exports.REQUEST_TTL) : [] };
}
// Admission requests are private to the applicant and staff. No free text or raw account UID.
function allianceHistory(g, actor) {
    checkGuild(g, g.tag);
    const me = g.members.find(m => m.id === actor);
    if (!me)
        return [];
    const staff = me.role === 'LEADER' || me.role === 'OFFICER';
    const privateTypes = new Set(['REQUEST', 'WITHDRAW', 'REJECT', 'APPROVE']);
    return (g.history ?? []).filter(e => staff || !privateTypes.has(e.type) || e.actor === actor || e.target === actor)
        .slice().reverse().map(e => ({ ...e }));
}
// Bounded public directory, no member IDs, candidate IDs or private contribution data.
// A tag prefix is optional. Cursor is the last returned tag, scoped to the same search.
exports.DIRECTORY_PAGE_SIZE = 20;
function directoryQuery(prefix, after) {
    if (typeof prefix !== 'string' || !(/^(?:[A-Z][A-Z0-9]{0,7})?$/.test(prefix)))
        return fail('INVALID_DIRECTORY');
    if (after !== null && (!(0, exports.validTag)(after) || !after.startsWith(prefix)))
        return fail('INVALID_DIRECTORY');
    return { prefix, after: after };
}
function directoryPage(rows, query) {
    if (rows.length > exports.DIRECTORY_PAGE_SIZE + 1)
        return fail('INTEGRITY');
    let last = query.after ?? '';
    for (const row of rows) {
        const g = checkGuild(row.guild, row.tag);
        if (g.closed || !row.tag.startsWith(query.prefix) || row.tag <= last)
            return fail('INTEGRITY');
        last = row.tag;
    }
    const visible = rows.slice(0, exports.DIRECTORY_PAGE_SIZE);
    return { entries: visible.map(({ guild: g }) => ({ tag: g.tag, revision: g.revision, mode: g.mode, memberCount: g.members.length, memberLimit: exports.MEMBER_LIMIT, full: g.members.length >= exports.MEMBER_LIMIT })),
        nextCursor: rows.length > exports.DIRECTORY_PAGE_SIZE ? visible[visible.length - 1].tag : null };
}

},
"./allianceCharters":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyPrestige = exports.membershipEpoch = exports.charterTargets = exports.charterKey = exports.charterStart = exports.charterWeek = exports.CHARTER_PAGE_SIZE = exports.CHARTER_ROUND_LIMIT = exports.CHARTER_WEEK_MS = exports.charterTemplate = exports.ALLIANCE_CHARTERS = void 0;
exports.validCharterCursor = validCharterCursor;
exports.checkRound = checkRound;
exports.checkTicket = checkTicket;
exports.checkCharterActive = checkCharterActive;
exports.recordCharter = recordCharter;
exports.openCharter = openCharter;
exports.enrollCharter = enrollCharter;
exports.reportCharter = reportCharter;
exports.claimCharter = claimCharter;
exports.charterRoundView = charterRoundView;
exports.parseCharterCommand = parseCharterCommand;
exports.charterHonors = charterHonors;
exports.markCharterHonor = markCharterHonor;
exports.checkPrestige = checkPrestige;
exports.prestigeCrossing = prestigeCrossing;
exports.awardPrestige = awardPrestige;
exports.prestigeView = prestigeView;
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
const phase = (requires, reward) => ({ requires, reward });
exports.ALLIANCE_CHARTERS = [
    { id: 'BUILDERS_OATH_V1', castle: 1, realm: 1, projectLevel: 1, prestigeRequired: 0, stages: [phase({ build: 1, collect: 500 }, gift(900, 700, 200, { SPEED_BUILD_15M: 1 })), phase({ build: 3, collect: 2500 }, gift(2400, 1900, 600, { SPEED_BUILD_15M: 2 })), phase({ build: 6, collect: 8000 }, gift(5100, 4300, 1300, { FORGE_MATERIAL: 2 }))] },
    { id: 'GRAIN_PACT_V1', castle: 1, realm: 1, projectLevel: 1, prestigeRequired: 0, stages: [phase({ collect: 1000, build: 1 }, gift(700, 900, 250, { SPEED_5M: 2 })), phase({ collect: 5000, build: 3 }, gift(2200, 2600, 650, { SPEED_30M: 1 })), phase({ collect: 16000, build: 5 }, gift(4800, 5200, 1500, { REFINE_MATERIAL: 2 }))] },
    { id: 'CARAVAN_LEAGUE_V1', castle: 2, realm: 5, projectLevel: 2, prestigeRequired: 1, stages: [phase({ explore: 1, collect: 1500 }, gift(1100, 900, 350, { FORGE_MATERIAL: 1 })), phase({ explore: 4, collect: 7000 }, gift(2900, 2400, 1000, { SPEED_30M: 2 })), phase({ explore: 9, collect: 20000 }, gift(6000, 5200, 2300, { REFINE_MATERIAL: 3 }))] },
    { id: 'ARCHIVISTS_PACT_V1', castle: 3, realm: 10, projectLevel: 3, prestigeRequired: 3, stages: [phase({ research: 1, hero: 1 }, gift(1000, 1100, 400, { HERO_XP_BOOK: 2 })), phase({ research: 4, hero: 3 }, gift(2900, 3100, 1000, { SPEED_RESEARCH_15M: 2 })), phase({ research: 8, hero: 6 }, gift(6000, 6300, 2200, { REFINE_MATERIAL: 3 }))] },
    { id: 'GUARDIANS_OATH_V1', castle: 4, realm: 15, projectLevel: 4, prestigeRequired: 5, stages: [phase({ train: 100, promote: 20 }, gift(1400, 900, 350, { SPEED_TRAIN_15M: 1 })), phase({ train: 350, promote: 100 }, gift(3600, 2600, 950, { SPEED_PROMOTE_15M: 2 })), phase({ train: 900, promote: 300 }, gift(7800, 5700, 2100, { DEVELOPMENT_MEDAL: 1 }))] },
];
const charterTemplate = (x) => exports.ALLIANCE_CHARTERS.find(t => t.id === x);
exports.charterTemplate = charterTemplate;
exports.CHARTER_WEEK_MS = 604800000, exports.CHARTER_ROUND_LIMIT = 100, exports.CHARTER_PAGE_SIZE = 8;
const SHIFT = 259200000;
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, fields) => plain(x) && Object.keys(x).length === fields.length && fields.every(k => Object.hasOwn(x, k));
const tagValid = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
const fail = (reason) => { throw Error('CHARTER_' + reason); };
const charterWeek = (now) => Math.floor((now + SHIFT) / exports.CHARTER_WEEK_MS);
exports.charterWeek = charterWeek;
const charterStart = (week) => week * exports.CHARTER_WEEK_MS - SHIFT;
exports.charterStart = charterStart;
const weekValid = (week) => int(week, 1, Math.floor((Number.MAX_SAFE_INTEGER - exports.CHARTER_WEEK_MS) / exports.CHARTER_WEEK_MS));
const charterKey = (week) => String(week).padStart(10, '0');
exports.charterKey = charterKey;
function validCharterCursor(x) { return typeof x === 'string' && /^\d{10}$/.test(x) && weekValid(Number(x)); }
const charterTargets = (size) => size >= 20 ? [5, 10, 15] : size >= 8 ? [3, 5, 8] : [2, 3, 5];
exports.charterTargets = charterTargets;
const epochValid = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x) && x.split(':').every(n => int(Number(n)));
const membershipEpoch = (m) => m.joinedAtMs + ':' + (m.joinedRevision ?? 0);
exports.membershipEpoch = membershipEpoch;
function checkRound(raw, tag, week) {
    if (!exact(raw, ['tag', 'week', 'route', 'openedAtMs', 'openedWith', 'participants', 'tiers', 'revision']) || !tagValid(tag) || raw.tag !== tag || !weekValid(week) || raw.week !== week || !(0, exports.charterTemplate)(raw.route) || !int(raw.openedAtMs, (0, exports.charterStart)(week), (0, exports.charterStart)(week + 1) - 1) || !int(raw.openedWith, 1, 50) || !int(raw.participants, 0, exports.CHARTER_ROUND_LIMIT) || !Array.isArray(raw.tiers) || raw.tiers.length !== 3 || !int(raw.revision, 1 + raw.participants, 1 + raw.participants * 4))
        return fail('ROUND_INTEGRITY');
    let upper = raw.participants;
    for (const n of raw.tiers) {
        if (!int(n, 0, upper))
            return fail('ROUND_INTEGRITY');
        upper = n;
    }
    if (raw.revision < 1 + raw.participants + raw.tiers[0] || raw.revision > 1 + raw.participants + raw.tiers.reduce((a, b) => a + b, 0))
        return fail('ROUND_INTEGRITY');
    return raw;
}
function checkTicket(raw, r) {
    if (!exact(raw, ['tag', 'week', 'route', 'epoch', 'joinedAtMs', 'reported', 'claimed']) || raw.tag !== r.tag || raw.week !== r.week || raw.route !== r.route || !epochValid(raw.epoch) || !int(raw.joinedAtMs, r.openedAtMs, (0, exports.charterStart)(r.week + 1) - 1) || Number(raw.epoch.split(':')[0]) > raw.joinedAtMs || !int(raw.reported, 0, 3) || !int(raw.claimed, 0, raw.reported) || r.participants < 1 || r.tiers.slice(0, raw.reported).some(n => n < 1) || r.tiers.slice(0, raw.claimed).some((n, i) => n < (0, exports.charterTargets)(r.openedWith)[i]))
        return fail('TICKET_INTEGRITY');
    return raw;
}
const reached = (route, p) => (0, exports.charterTemplate)(route).stages.filter(st => Object.entries(st.requires).every(([k, n]) => (p[k] ?? 0) >= n)).length;
function checkCharterActive(a) {
    const x = a?.allianceCharter;
    if (x === undefined)
        return;
    if (!exact(x, ['tag', 'week', 'route', 'epoch', 'joinedAtMs', 'progress', 'achieved']) || !tagValid(x.tag) || !weekValid(x.week) || !(0, exports.charterTemplate)(x.route) || !epochValid(x.epoch) || !int(x.joinedAtMs, (0, exports.charterStart)(x.week), (0, exports.charterStart)(x.week + 1) - 1) || Number(x.epoch.split(':')[0]) > x.joinedAtMs || !plain(x.progress) || !int(x.achieved, 0, 3))
        return fail('ACTIVE_INTEGRITY');
    const cap = (0, exports.charterTemplate)(x.route).stages[2].requires;
    for (const [k, n] of Object.entries(x.progress))
        if (!Object.hasOwn(cap, k) || !int(n, 1, cap[k]) || n > (a?.counts[k] ?? 0))
            return fail('ACTIVE_INTEGRITY');
    if (reached(x.route, x.progress) !== x.achieved)
        return fail('ACTIVE_INTEGRITY');
    return x;
}
function recordCharter(a, k, n, at) {
    const e = a.allianceCharter;
    if (!e || at < e.joinedAtMs || at >= (0, exports.charterStart)(e.week + 1) || !int(n, 1))
        return;
    const cap = (0, exports.charterTemplate)(e.route).stages[2].requires[k];
    if (cap === undefined)
        return;
    e.progress[k] = Math.min(cap, (e.progress[k] ?? 0) + Math.min(cap, n));
    e.achieved = reached(e.route, e.progress);
}
function openCharter(tag, week, route, now, size, member, castle, realm, projectLevel, prestige) {
    const t = (0, exports.charterTemplate)(route);
    if (!t || !weekValid(week) || (0, exports.charterWeek)(now) !== week)
        return fail('WINDOW_CHANGED');
    if (!['LEADER', 'OFFICER'].includes(member.role))
        return fail('FORBIDDEN');
    if (castle < t.castle || realm < t.realm || projectLevel < t.projectLevel || !int(prestige, t.prestigeRequired))
        return fail('LOCKED');
    return checkRound({ tag, week, route, openedAtMs: now, openedWith: size, participants: 0, tiers: [0, 0, 0], revision: 1 }, tag, week);
}
function enrollCharter(s, r, member, now) {
    checkRound(r, r.tag, r.week);
    const t = (0, exports.charterTemplate)(r.route);
    if ((0, exports.charterWeek)(now) !== r.week || now < r.openedAtMs)
        return fail('WINDOW_CHANGED');
    if (!s.home)
        return fail('WORLD_REQUIRED');
    if (s.buildings.CASTLE < t.castle)
        return fail('LOCKED');
    if (checkCharterActive(s.activities)?.week === r.week)
        return fail('ALREADY_ENROLLED');
    if (r.participants >= exports.CHARTER_ROUND_LIMIT)
        return fail('ROUND_FULL');
    const active = { tag: r.tag, week: r.week, route: r.route, epoch: (0, exports.membershipEpoch)(member), joinedAtMs: now, progress: {}, achieved: 0 };
    const next = checkRound({ ...r, participants: r.participants + 1, revision: r.revision + 1 }, r.tag, r.week);
    const ticket = { tag: r.tag, week: r.week, route: r.route, epoch: active.epoch, joinedAtMs: now, reported: 0, claimed: 0 };
    return { active, ticket: checkTicket(ticket, next), round: next };
}
function reportCharter(r, ticket, active, member) {
    checkRound(r, r.tag, r.week);
    checkTicket(ticket, r);
    if (active.tag !== ticket.tag || active.week !== ticket.week || active.route !== ticket.route || active.epoch !== ticket.epoch || active.joinedAtMs !== ticket.joinedAtMs || (0, exports.membershipEpoch)(member) !== ticket.epoch)
        return fail('MEMBERSHIP_CHANGED');
    if (!int(active.achieved, ticket.reported, 3) || reached(active.route, active.progress) !== active.achieved)
        return fail('ACTIVE_INTEGRITY');
    if (active.achieved === ticket.reported)
        return { round: r, ticket, changed: false };
    const next = structuredClone(r);
    for (let i = ticket.reported; i < active.achieved; i++)
        next.tiers[i]++;
    next.revision++;
    checkRound(next, next.tag, next.week);
    return { round: next, ticket: checkTicket({ ...ticket, reported: active.achieved }, next), changed: true };
}
function claimCharter(r, ticket, tier) {
    checkRound(r, r.tag, r.week);
    checkTicket(ticket, r);
    if (!int(tier, 1, 3) || tier !== ticket.claimed + 1 || tier > ticket.reported || r.tiers[tier - 1] < (0, exports.charterTargets)(r.openedWith)[tier - 1])
        return fail('REWARD_UNAVAILABLE');
    return { ticket: checkTicket({ ...ticket, claimed: tier }, r), reward: (0, exports.charterTemplate)(r.route).stages[tier - 1].reward };
}
function charterRoundView(r, ticket) {
    checkRound(r, r.tag, r.week);
    if (ticket)
        checkTicket(ticket, r);
    const targets = (0, exports.charterTargets)(r.openedWith), t = (0, exports.charterTemplate)(r.route);
    return { ...r, endAtMs: (0, exports.charterStart)(r.week + 1), targets, stages: t.stages.map((s, i) => ({ ...s, tier: i + 1, contributors: r.tiers[i], target: targets[i], complete: r.tiers[i] >= targets[i], reported: (ticket?.reported ?? 0) > i, claimed: (ticket?.claimed ?? 0) > i, canClaim: ticket !== null && ticket.claimed === i && ticket.reported > i && r.tiers[i] >= targets[i] })) };
}
function parseCharterCommand(raw) {
    if (!plain(raw) || !weekValid(raw.week))
        return fail('INVALID_COMMAND');
    switch (raw.type) {
        case 'OPEN':
            if (exact(raw, ['type', 'tag', 'week', 'route', 'guildRevision']) && tagValid(raw.tag) && (0, exports.charterTemplate)(raw.route) && int(raw.guildRevision, 1))
                return raw;
            break;
        case 'ENROLL':
            if (exact(raw, ['type', 'tag', 'week', 'route']) && tagValid(raw.tag) && (0, exports.charterTemplate)(raw.route))
                return raw;
            break;
        case 'REPORT':
            if (exact(raw, ['type', 'week']))
                return raw;
            break;
        case 'CLAIM':
            if (exact(raw, ['type', 'week', 'tier']) && int(raw.tier, 1, 3))
                return raw;
            break;
    }
    return fail('INVALID_COMMAND');
}
function charterHonors(a) {
    const h = a?.charterHonors;
    if (h === undefined)
        return { claims: 0, finished: 0, breadth: 0 };
    if (!exact(h, ['routes']) || !plain(h.routes) || Object.keys(h.routes).length > exports.ALLIANCE_CHARTERS.length)
        return fail('HONORS_INTEGRITY');
    let claims = 0, finished = 0, breadth = 0;
    const required = {};
    for (const [route, row] of Object.entries(h.routes)) {
        const t = (0, exports.charterTemplate)(route);
        if (!t || !exact(row, ['claims', 'finished']) || !int(row.claims, 1) || !int(row.finished, 0, Math.floor(Number(row.claims) / 3)))
            return fail('HONORS_INTEGRITY');
        // Every completed charter consumed the final stage's real activity; every remaining claim consumed at least first-stage activity.
        const first = t.stages[0].requires, last = t.stages[2].requires;
        const partial = Math.ceil((row.claims - 3 * row.finished) / 2);
        for (const [k, v] of Object.entries(last)) {
            const key = k;
            required[key] = (required[key] ?? 0) + row.finished * v + partial * (first[key] ?? 0);
        }
        claims += row.claims;
        finished += row.finished;
        if (row.finished > 0)
            breadth++;
    }
    if (!int(claims) || !int(finished) || Object.entries(required).some(([k, v]) => !int(v) || v > (a?.counts[k] ?? 0)))
        return fail('HONORS_INTEGRITY');
    return { claims, finished, breadth };
}
function markCharterHonor(a, route, tier) {
    if (!(0, exports.charterTemplate)(route) || !int(tier, 1, 3))
        return fail('HONORS_INTEGRITY');
    charterHonors(a);
    const ledger = a.charterHonors ?? (a.charterHonors = { routes: {} }), row = ledger.routes[route] ?? (ledger.routes[route] = { claims: 0, finished: 0 });
    row.claims++;
    if (tier === 3)
        row.finished++;
    charterHonors(a);
}
const emptyPrestige = (tag) => ({ tag, revision: 0, stages: 0, finished: 0, routes: {} });
exports.emptyPrestige = emptyPrestige;
function checkPrestige(raw, tag) {
    if (!exact(raw, ['tag', 'revision', 'stages', 'finished', 'routes']) || !tagValid(tag) || raw.tag !== tag || !int(raw.stages) || !int(raw.finished, 0, Math.floor(raw.stages / 3)) || !int(raw.revision, Math.ceil(raw.stages / 3), raw.stages) || !plain(raw.routes) || Object.keys(raw.routes).length > exports.ALLIANCE_CHARTERS.length)
        return fail('PRESTIGE_INTEGRITY');
    let stages = 0, finished = 0;
    for (const [route, v] of Object.entries(raw.routes)) {
        if (!(0, exports.charterTemplate)(route) || !exact(v, ['stages', 'finished']) || !int(v.stages, 1) || !int(v.finished, 0, Math.floor(v.stages / 3)))
            return fail('PRESTIGE_INTEGRITY');
        stages += v.stages;
        finished += v.finished;
    }
    if (stages !== raw.stages || finished !== raw.finished)
        return fail('PRESTIGE_INTEGRITY');
    return raw;
}
function prestigeCrossing(old, next) {
    checkRound(old, old.tag, old.week);
    checkRound(next, old.tag, old.week);
    if (old.route !== next.route || old.openedAtMs !== next.openedAtMs || old.openedWith !== next.openedWith || old.participants !== next.participants || next.revision < old.revision || next.tiers.some((n, i) => n < old.tiers[i] || n > old.tiers[i] + 1))
        return fail('PRESTIGE_INTEGRITY');
    const targets = (0, exports.charterTargets)(old.openedWith), crossed = next.tiers.map((n, i) => old.tiers[i] < targets[i] && n >= targets[i]);
    return { stages: crossed.filter(Boolean).length, finished: crossed[2] ? 1 : 0 };
}
function awardPrestige(ledger, old, next) {
    checkPrestige(ledger, old.tag);
    const delta = prestigeCrossing(old, next);
    if (delta.stages === 0)
        return { ledger, changed: false };
    const p = structuredClone(ledger), route = p.routes[old.route] ?? (p.routes[old.route] = { stages: 0, finished: 0 });
    p.revision++;
    p.stages += delta.stages;
    p.finished += delta.finished;
    route.stages += delta.stages;
    route.finished += delta.finished;
    return { ledger: checkPrestige(p, p.tag), changed: true };
}
function prestigeView(p) { checkPrestige(p, p.tag); const level = Math.min(10, 1 + Math.floor(p.stages / 3)); return { ...p, level, nextLevelStages: level === 10 ? null : level * 3, breadth: Object.values(p.routes).filter(r => r.finished > 0).length }; }

},
"./allianceHelp":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyHelp = exports.validJobId = exports.HELP_STEP_MS = exports.HELP_LIMIT = void 0;
exports.checkHelp = checkHelp;
exports.activeHelp = activeHelp;
exports.helpView = helpView;
exports.openHelp = openHelp;
exports.applyHelp = applyHelp;
const alliance_1 = require("./alliance");
const integrity_1 = require("./integrity");
const engine_1 = require("./engine");
exports.HELP_LIMIT = 5, exports.HELP_STEP_MS = 60000;
const kinds = new Set(['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR', 'HEAL', 'HEAL_GROUP', 'RESEARCH', 'ACADEMY', 'HERITAGE']);
const fail = (s) => { throw Error('ALLIANCE_HELP_' + s); };
const int = (x) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const str = (x, max) => typeof x === 'string' && x.length > 0 && x.length <= max;
const validJobId = (x) => str(x, 80);
exports.validJobId = validJobId;
const emptyHelp = (tag) => ({ tag, entries: [] });
exports.emptyHelp = emptyHelp;
function checkHelp(raw, tag) {
    if (!(0, alliance_1.validTag)(tag) || !(0, integrity_1.exactFields)(raw, ['tag', 'entries']) || raw.tag !== tag || !Array.isArray(raw.entries) || raw.entries.length > 50)
        return fail('INTEGRITY');
    const owners = new Set();
    for (const e of raw.entries) {
        if (!(0, integrity_1.exactFields)(e, ['ownerId', 'ownerUid', 'joinedAtMs', 'jobId', 'kind', 'target', 'deadline', 'budgetMs', 'usedMs', 'helpers']) || !(0, alliance_1.validId)(e.ownerId) || owners.has(e.ownerId) || !str(e.ownerUid, 128) || e.ownerUid.includes('/') || !int(e.joinedAtMs) || !(0, exports.validJobId)(e.jobId) || typeof e.kind !== 'string' || !kinds.has(e.kind) || !str(e.target, 100) || !int(e.deadline) || !int(e.budgetMs) || e.budgetMs < 1 || e.budgetMs > exports.HELP_LIMIT * exports.HELP_STEP_MS || !int(e.usedMs) || e.usedMs > e.budgetMs || !Array.isArray(e.helpers) || e.helpers.length > exports.HELP_LIMIT || e.helpers.some(h => !(0, alliance_1.validId)(h) || h === e.ownerId) || new Set(e.helpers).size !== e.helpers.length || e.usedMs < e.helpers.length || e.usedMs > e.helpers.length * exports.HELP_STEP_MS)
            return fail('INTEGRITY');
        owners.add(e.ownerId);
    }
    return raw;
}
function activeHelp(board, guild, now) {
    return checkHelp(board, guild.tag).entries.filter(e => e.deadline > now && guild.members.some(m => m.id === e.ownerId && m.joinedAtMs === e.joinedAtMs));
}
function helpView(board, guild, actor, now) {
    return activeHelp(board, guild, now).map(({ ownerUid, ...e }) => ({ ownerId: e.ownerId, jobId: e.jobId, kind: e.kind, target: e.target, deadline: e.deadline, budgetMs: e.budgetMs, usedMs: e.usedMs, helpCount: e.helpers.length, helpLimit: exports.HELP_LIMIT, canHelp: e.ownerId !== actor && !e.helpers.includes(actor) && e.helpers.length < exports.HELP_LIMIT && e.usedMs < e.budgetMs }));
}
function openHelp(board, guild, ownerId, ownerUid, job, now) {
    const member = guild.members.find(m => m.id === ownerId);
    if (!member)
        return fail('NOT_MEMBER');
    if (!kinds.has(job.kind) || job.endsAtMs <= now || job.startsAtMs > now || !(0, exports.validJobId)(job.id))
        return fail('JOB_UNAVAILABLE');
    const budgetMs = Math.min(exports.HELP_LIMIT * exports.HELP_STEP_MS, Math.floor((job.endsAtMs - job.startsAtMs) / 10));
    if (budgetMs < 1)
        return fail('JOB_UNAVAILABLE');
    const entries = activeHelp(board, guild, now).filter(e => e.ownerId !== ownerId);
    entries.push({ ownerId, ownerUid, joinedAtMs: member.joinedAtMs, jobId: job.id, kind: job.kind, target: job.target, deadline: job.endsAtMs, budgetMs, usedMs: 0, helpers: [] });
    return checkHelp({ tag: guild.tag, entries }, guild.tag);
}
function applyHelp(old, e, helper, now) {
    if (!(0, alliance_1.validId)(helper) || helper === e.ownerId)
        return fail('SELF');
    if (e.helpers.includes(helper))
        return { state: old, entry: e, replayed: true, reducedMs: 0 };
    if (e.helpers.length >= exports.HELP_LIMIT || e.usedMs >= e.budgetMs)
        return fail('LIMIT');
    if (now >= e.deadline || now < old.production.atMs)
        return fail('JOB_UNAVAILABLE');
    const state = structuredClone((0, engine_1.settle)(old, now)), job = state.jobs.find(j => j.id === e.jobId);
    if (!job || job.kind !== e.kind || job.target !== e.target || job.endsAtMs <= now)
        return fail('JOB_UNAVAILABLE');
    const reducedMs = Math.min(exports.HELP_STEP_MS, e.budgetMs - e.usedMs, job.endsAtMs - now);
    job.endsAtMs -= reducedMs;
    const next = (0, engine_1.settle)(state, now);
    next.revision = old.revision + 1;
    return { state: next, entry: { ...e, deadline: job.endsAtMs, usedMs: e.usedMs + reducedMs, helpers: [...e.helpers, helper] }, replayed: false, reducedMs };
}

},
"./allianceProjects":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyPersonal = exports.emptyProjects = exports.MAX_DONATION = exports.RESOURCE_KEYS = void 0;
exports.terms = terms;
exports.parseDonation = parseDonation;
exports.checkProjects = checkProjects;
exports.checkPersonal = checkPersonal;
exports.projectView = projectView;
exports.contribute = contribute;
const integrity_1 = require("./integrity");
const alliance_1 = require("./alliance");
/** Cooperative construction. All amounts are virtual game resources, not purchases.
 * No withdrawal, player-to-player transfer, random reward or personal power bonus. */
exports.RESOURCE_KEYS = ['wheat', 'iron', 'gold'];
const PROJECTS = [
    { id: 'GRANARY', realm: 1, previous: null, base: { wheat: 20000, iron: 12000, gold: 4000 } },
    { id: 'CARAVANSERAI', realm: 10, previous: 'GRANARY', base: { wheat: 80000, iron: 60000, gold: 20000 } },
    { id: 'LIBRARY', realm: 20, previous: 'CARAVANSERAI', base: { wheat: 240000, iron: 180000, gold: 60000 } },
];
const ids = PROJECTS.map(p => p.id);
exports.MAX_DONATION = 100000;
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const fail = (reason) => { throw Error('ALLIANCE_' + reason); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
function projectId(x) { return typeof x === 'string' && ids.includes(x); }
function resource(x) { return typeof x === 'string' && exports.RESOURCE_KEYS.includes(x); }
function amounts(x) { return (0, integrity_1.exactFields)(x, exports.RESOURCE_KEYS) && exports.RESOURCE_KEYS.every(k => int(x[k])); }
const emptyProjects = (tag) => ({ tag, revision: 0, projects: { GRANARY: { completed: 0, funded: zero() }, CARAVANSERAI: { completed: 0, funded: zero() }, LIBRARY: { completed: 0, funded: zero() } } });
exports.emptyProjects = emptyProjects;
const emptyPersonal = (tag) => ({ tag, total: zero() });
exports.emptyPersonal = emptyPersonal;
function terms(project, stage) {
    const p = PROJECTS.find(p => p.id === project);
    if (!p || !int(stage, 1, 3))
        return fail('INVALID_PROJECT_COMMAND');
    return { wheat: p.base.wheat * stage ** 2, iron: p.base.iron * stage ** 2, gold: p.base.gold * stage ** 2 };
}
function parseDonation(raw) {
    if (!(0, integrity_1.exactFields)(raw, ['tag', 'project', 'stage', 'resource', 'amount', 'expectedRevision']) || !(0, alliance_1.validTag)(raw.tag) || !projectId(raw.project) || !int(raw.stage, 1, 3) || !resource(raw.resource) || !int(raw.amount, 1, exports.MAX_DONATION) || !int(raw.expectedRevision))
        return fail('INVALID_PROJECT_COMMAND');
    return { tag: raw.tag, project: raw.project, stage: raw.stage, resource: raw.resource, amount: raw.amount, expectedRevision: raw.expectedRevision };
}
function checkProjects(raw, tag) {
    if (!(0, alliance_1.validTag)(tag) || !(0, integrity_1.exactFields)(raw, ['tag', 'revision', 'projects']) || raw.tag !== tag || !int(raw.revision) || !(0, integrity_1.exactFields)(raw.projects, ids))
        return fail('PROJECT_INTEGRITY');
    let completed = 0, funding = 0;
    for (const p of PROJECTS) {
        const s = raw.projects[p.id];
        if (!(0, integrity_1.exactFields)(s, ['completed', 'funded']) || !int(s.completed, 0, 3) || !amounts(s.funded))
            return fail('PROJECT_INTEGRITY');
        const cost = s.completed === 3 ? zero() : terms(p.id, s.completed + 1);
        const funded = s.funded;
        if (exports.RESOURCE_KEYS.some(k => funded[k] > cost[k]) || (s.completed < 3 && exports.RESOURCE_KEYS.every(k => funded[k] === cost[k])))
            return fail('PROJECT_INTEGRITY');
        const hasProgress = s.completed > 0 || exports.RESOURCE_KEYS.some(k => funded[k] > 0);
        if (hasProgress && p.previous && raw.projects[p.previous]?.completed !== 3)
            return fail('PROJECT_INTEGRITY');
        completed += s.completed;
        funding += exports.RESOURCE_KEYS.reduce((n, k) => n + funded[k], 0);
    }
    if (raw.revision < completed || (raw.revision === 0 && (completed > 0 || funding > 0)))
        return fail('PROJECT_INTEGRITY');
    return raw;
}
function lifetime(l) {
    const total = zero();
    for (const p of PROJECTS) {
        const x = l.projects[p.id];
        for (let n = 1; n <= x.completed; n++) {
            const c = terms(p.id, n);
            for (const k of exports.RESOURCE_KEYS)
                total[k] += c[k];
        }
        for (const k of exports.RESOURCE_KEYS)
            total[k] += x.funded[k];
    }
    return total;
}
function checkPersonal(raw, l) {
    if (!(0, integrity_1.exactFields)(raw, ['tag', 'total']) || raw.tag !== l.tag || !amounts(raw.total))
        return fail('PROJECT_INTEGRITY');
    const total = raw.total, all = lifetime(l);
    if (exports.RESOURCE_KEYS.some(k => total[k] > all[k]))
        return fail('PROJECT_INTEGRITY');
    return raw;
}
function open(l, id, realm) { const p = PROJECTS.find(p => p.id === id); return realm >= p.realm && (!p.previous || l.projects[p.previous].completed === 3); }
function projectView(l, p, realm) {
    checkProjects(l, l.tag);
    checkPersonal(p, l);
    if (!int(realm, 1, 100))
        return fail('PROJECT_INTEGRITY');
    return { tag: l.tag, revision: l.revision, level: 1 + PROJECTS.reduce((n, x) => n + l.projects[x.id].completed, 0), maxLevel: 10, maxDonation: exports.MAX_DONATION, personalTotal: p.total, allianceTotal: lifetime(l), projects: PROJECTS.map(x => {
            const s = l.projects[x.id], stage = s.completed === 3 ? null : s.completed + 1, cost = stage === null ? zero() : terms(x.id, stage);
            return { id: x.id, realmRequired: x.realm, previous: x.previous, completed: s.completed, stage, unlocked: open(l, x.id, realm), cost, funded: s.funded, remaining: { wheat: cost.wheat - s.funded.wheat, iron: cost.iron - s.funded.iron, gold: cost.gold - s.funded.gold } };
        }) };
}
function contribute(old, personal, balance, raw, realm) {
    const c = parseDonation(raw);
    checkProjects(old, c.tag);
    checkPersonal(personal, old);
    if (!amounts(balance) || !int(realm, 1, 100) || old.revision >= Number.MAX_SAFE_INTEGER)
        return fail('PROJECT_INTEGRITY');
    if (!open(old, c.project, realm))
        return fail('PROJECT_LOCKED');
    const l = structuredClone(old), p = structuredClone(personal), s = l.projects[c.project];
    if (s.completed === 3 || c.stage !== s.completed + 1)
        return fail('PROJECT_STAGE_CHANGED');
    const cost = terms(c.project, c.stage), k = c.resource;
    if (c.amount > cost[k] - s.funded[k])
        return fail('PROJECT_OVERFUND');
    if (c.amount > balance[k])
        return fail('PROJECT_INSUFFICIENT_RESOURCES');
    const resources = { ...balance, [k]: balance[k] - c.amount };
    s.funded[k] += c.amount;
    p.total[k] += c.amount;
    l.revision++;
    const completed = exports.RESOURCE_KEYS.every(r => s.funded[r] === cost[r]);
    if (completed) {
        s.completed++;
        s.funded = zero();
    }
    checkProjects(l, c.tag);
    checkPersonal(p, l);
    return { ledger: l, personal: p, resources, completed };
}

},
"./catalog":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GOLD_SHOP = exports.WEAPON_TIME_MULT = exports.WEAPON_COST_MULT = exports.HERO_TIME_MULT = exports.HERO_COST_MULT = exports.HERO_RARITIES = exports.ITEMS = exports.RESEARCH = exports.SKINS = exports.HERO_SHARDS = exports.TROOPS = exports.BUILDINGS = exports.RULESET = void 0;
exports.has = has;
// GDD v0.1: provisional, original demo balance. Stable Android identifiers retained.
exports.RULESET = 'gdd-0.2-strategy-demo';
exports.BUILDINGS = { CASTLE: [2500, 2000, 800, 180], FARM_1: [800, 500, 100, 90], MINE_1: [900, 600, 150, 120], GOLD_1: [1100, 850, 200, 150], BARRACKS_1: [1400, 1000, 250, 150], BARRACKS_2: [1600, 1200, 300, 180], HOSPITAL: [1000, 800, 200, 120], ARCHERY_RANGE: [1500, 1100, 280, 165], ROYAL_CAMP: [1800, 1400, 400, 240] };
exports.TROOPS = { INFANTRY: [40, 25, 0, 12, 4], CAVALRY: [55, 35, 0, 15, 5], ARCHER: [45, 30, 0, 13, 4], SIEGE: [65, 50, 5, 20, 6] };
exports.HERO_SHARDS = [10, 20, 30, 50, 80, 100, 150, 200, 250, 350];
exports.SKINS = { DEFAULT: [0, 0, 0, 0, 0, 0, 0], AMETHYST: [2000000, 5, 5, 0, 0, 0, 0], EMERALD: [4000000, 0, 0, 8, 0, 8, 0], INFERNO: [6000000, 0, 0, 0, 0, 0, 10], LUNAR: [8000000, 0, 0, 0, 12, 0, 0], COSMIC: [10000000, 0, 15, 15, 15, 5, 0] }; // price, build, wheat, iron, gold, healing, cavalry
exports.RESEARCH = ['ECONOMY', 'CONSTRUCTION', 'TRAINING'];
exports.ITEMS = { SPEED_5M: 300000, SPEED_15M: 900000, SPEED_30M: 1800000, SPEED_1H: 3600000, SPEED_2H: 7200000, SPEED_8H: 28800000, SHIELD_8H: 28800000, SHIELD_24H: 86400000, SHIELD_3D: 259200000, SHIELD_7D: 604800000, XP_BOOK: 100, FORGE_MATERIAL: 1, HERO_XP_BOOK: 250, VIP_1H: 3600000, VIP_8H: 28800000, VIP_24H: 86400000, VIP_3D: 259200000, VIP_7D: 604800000, VIP_30D: 2592000000, DEVELOPMENT_MEDAL: 1, REFINE_MATERIAL: 1, SPEED_BUILD_15M: 900000, SPEED_TRAIN_15M: 900000, SPEED_HEAL_15M: 900000, SPEED_RESEARCH_15M: 900000, SPEED_PROMOTE_15M: 900000 };
function has(obj, key) { return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key); }
exports.HERO_RARITIES = ["COMMON", "COMMON", "COMMON", "RARE", "RARE", "RARE", "LEGENDARY", "LEGENDARY", "EPIC", "MYTHIC"];
exports.HERO_COST_MULT = [1, 1, 1, 3, 3, 3, 8, 8, 5, 12];
exports.HERO_TIME_MULT = [1, 1, 1, 2, 2, 2, 4, 4, 3, 5];
exports.WEAPON_COST_MULT = [3, 3, 8, 8];
exports.WEAPON_TIME_MULT = [2, 2, 4, 4];
// Prices in fictional gold only; provisional free-play catalog, no billing.
exports.GOLD_SHOP = { VIP_1H: 1000, VIP_8H: 6000, VIP_24H: 16000, VIP_3D: 45000, VIP_7D: 100000, VIP_30D: 400000, SHIELD_8H: 5000, SHIELD_24H: 12000, SHIELD_3D: 30000, SHIELD_7D: 65000, SPEED_BUILD_15M: 2000, SPEED_TRAIN_15M: 1500, SPEED_HEAL_15M: 1000, SPEED_RESEARCH_15M: 1800, SPEED_PROMOTE_15M: 1500, HERO_XP_BOOK: 750, FORGE_MATERIAL: 3000, REFINE_MATERIAL: 2500, SPEED_5M: 500, SPEED_15M: 1500, SPEED_30M: 3000, SPEED_1H: 6000, SPEED_2H: 12000, SPEED_8H: 48000, XP_BOOK: 600, DEVELOPMENT_MEDAL: 4000 };

},
"./characterProgress":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HERO_HONORS = void 0;
exports.progressionGate = progressionGate;
exports.heroGate = heroGate;
exports.heroLevelCap = heroLevelCap;
exports.starTerms = starTerms;
exports.skillTerms = skillTerms;
exports.gearGate = gearGate;
exports.gearForgeMaterials = gearForgeMaterials;
exports.gearLevelCap = gearLevelCap;
exports.gearRefineTerms = gearRefineTerms;
exports.skinGate = skinGate;
exports.skinBuyReady = skinBuyReady;
exports.honorView = honorView;
exports.heroHonors = heroHonors;
const catalog_1 = require("./catalog");
const realm_1 = require("./realm");
// Fixed progression thresholds for all players. Personal realm is preview-only.
const HERO_CASTLE = [1, 1, 1, 8, 12, 16, 22, 26, 18, 30];
const HERO_REALM = [1, 1, 1, 5, 8, 12, 20, 24, 15, 30];
const STAR_LEVEL = [1, 10, 20, 35, 50];
const STAR_CASTLE = [1, 5, 10, 15, 20];
const GEAR_CASTLE = [1, 5, 15, 20];
const GEAR_REALM = [1, 3, 10, 15];
const FORGE = [1, 2, 4, 6];
const SKIN_CASTLE = { DEFAULT: 1, AMETHYST: 1, EMERALD: 8, INFERNO: 12, LUNAR: 18, COSMIC: 25 };
const SKIN_REALM = { DEFAULT: 1, AMETHYST: 1, EMERALD: 5, INFERNO: 10, LUNAR: 15, COSMIC: 20 };
function progressionGate(s, castle, realm) { const currentCastle = s.buildings.CASTLE, currentRealm = (0, realm_1.realmLevelForState)(s); return { castle, realm, currentCastle, currentRealm, met: currentCastle >= castle && currentRealm >= realm }; }
function heroGate(s, id) { return progressionGate(s, HERO_CASTLE[id - 1], HERO_REALM[id - 1]); }
function heroLevelCap(s, id) { const h = s.heroes[String(id)]; return Math.min(100, Math.max(10, s.buildings.CASTLE * 4), 20 * Math.max(1, h.stars)); }
function starTerms(s, id) { const h = s.heroes[String(id)], index = h.stars - 1; if (index < 0 || index >= 5)
    return null; const level = STAR_LEVEL[index], castle = STAR_CASTLE[index], shards = catalog_1.HERO_SHARDS[id - 1] * h.stars; return { level, castle, shards, met: h.level >= level && s.buildings.CASTLE >= castle && h.shards >= shards }; }
function skillTerms(s, id) { const h = s.heroes[String(id)]; if (h.skill >= 10)
    return null; const level = 5 * (h.skill + 1), stars = Math.max(1, Math.ceil((h.skill + 1) / 2)), gold = 1000 * (h.skill + 1); return { level, stars, gold, met: h.level >= level && h.stars >= stars && s.resources.gold >= gold }; }
function gearGate(s, id) { return progressionGate(s, GEAR_CASTLE[id - 1], GEAR_REALM[id - 1]); }
function gearForgeMaterials(id) { return FORGE[id - 1]; }
function gearLevelCap(s) { return Math.min(100, Math.max(10, s.buildings.CASTLE * 4)); }
function gearRefineTerms(s, id) { const w = s.weapons[String(id)], r = w.refine ?? 0; if (r >= 10)
    return null; const level = 1 + r * 5, material = 1 + Math.floor(r / 2); return { level, material, met: w.level >= level && s.inventory.REFINE_MATERIAL >= material }; }
function skinGate(s, skin) { return progressionGate(s, SKIN_CASTLE[skin], SKIN_REALM[skin]); }
function skinBuyReady(s, skin) { return skinGate(s, skin).met && s.resources.gold >= catalog_1.SKINS[skin][0]; }
// Permanent, deterministic earned shard grants for heroes with no original castle milestone.
// No purchase, random draw, expiry, or client-defined reward amount.
exports.HERO_HONORS = {
    H9_I: { hero: 9, castle: 18, realm: 15, research: 8, branch: 'ECONOMY', hazm: 0, shards: 60, previous: null },
    H9_II: { hero: 9, castle: 20, realm: 17, research: 12, branch: 'ECONOMY', hazm: 0, shards: 80, previous: 'H9_I' },
    H9_III: { hero: 9, castle: 22, realm: 20, research: 15, branch: 'ECONOMY', hazm: 0, shards: 110, previous: 'H9_II' },
    H10_I: { hero: 10, castle: 26, realm: 23, research: 15, branch: 'CONSTRUCTION', hazm: 0, shards: 80, previous: null },
    H10_II: { hero: 10, castle: 30, realm: 30, research: 18, branch: 'CONSTRUCTION', hazm: 0, shards: 120, previous: 'H10_I' },
    H10_III: { hero: 10, castle: 30, realm: 30, research: 20, branch: 'CONSTRUCTION', hazm: 1, shards: 150, previous: 'H10_II' }
};
function honorView(s, id) { const h = exports.HERO_HONORS[id], gate = progressionGate(s, h.castle, h.realm), claimed = (s.heroHonors ?? []).includes(id), previousMet = h.previous === null || (s.heroHonors ?? []).includes(h.previous), currentResearch = s.research[h.branch], currentHazm = s.hazm?.CASTLE ?? 0; return { id, ...h, gate, claimed, previousMet, currentResearch, currentHazm, ready: !claimed && previousMet && gate.met && currentResearch >= h.research && currentHazm >= h.hazm }; }
function heroHonors(s, hero) { return Object.keys(exports.HERO_HONORS).filter(id => exports.HERO_HONORS[id].hero === hero).map(id => honorView(s, id)); }

},
"./charters":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHARTERS = void 0;
exports.charterById = charterById;
exports.charterMetrics = charterMetrics;
exports.charterView = charterView;
const realm_1 = require("./realm");
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
// Permanent, fixed rewards. No enrolment clock, payment, random draws or repeated grants.
exports.CHARTERS = [
    { id: 'ECONOMY_1', track: 'ECONOMY', stage: 1, requirements: { castle: 5, farm: 4, mine: 4, economy: 3 }, reward: gift(3000, 2500, 800, { DEVELOPMENT_MEDAL: 1 }) },
    { id: 'ECONOMY_2', track: 'ECONOMY', stage: 2, requirements: { castle: 12, farm: 10, mine: 10, goldMine: 8, economy: 8 }, reward: gift(15000, 12000, 4000, { DEVELOPMENT_MEDAL: 2 }) },
    { id: 'ECONOMY_3', track: 'ECONOMY', stage: 3, requirements: { castle: 22, farm: 20, mine: 20, goldMine: 18, economy: 15, advancedWorks: 2 }, reward: gift(65000, 55000, 18000, { DEVELOPMENT_MEDAL: 3 }) },
    { id: 'KNOWLEDGE_1', track: 'KNOWLEDGE', stage: 1, requirements: { castle: 7, construction: 4, economy: 4, academy: 3 }, reward: gift(3000, 2500, 1200, { REFINE_MATERIAL: 2 }) },
    { id: 'KNOWLEDGE_2', track: 'KNOWLEDGE', stage: 2, requirements: { castle: 16, construction: 10, training: 10, academy: 12, heritage: 8 }, reward: gift(15000, 13000, 5000, { FORGE_MATERIAL: 3, REFINE_MATERIAL: 3 }) },
    { id: 'KNOWLEDGE_3', track: 'KNOWLEDGE', stage: 3, requirements: { castle: 28, construction: 20, economy: 20, training: 20, academy: 30, heritage: 22 }, reward: gift(80000, 65000, 25000, { REFINE_MATERIAL: 6, DEVELOPMENT_MEDAL: 4 }) },
    { id: 'EXPLORATION_1', track: 'EXPLORATION', stage: 1, requirements: { castle: 6, journeys: 5, deliveries: 2 }, reward: gift(3000, 3000, 1500, { HERO_XP_BOOK: 3 }) },
    { id: 'EXPLORATION_2', track: 'EXPLORATION', stage: 2, requirements: { castle: 14, journeys: 25, deliveries: 10, heroes: 3, heroLevel: 20 }, reward: gift(18000, 18000, 8000, { HERO_XP_BOOK: 6, FORGE_MATERIAL: 3 }) },
    { id: 'EXPLORATION_3', track: 'EXPLORATION', stage: 3, requirements: { castle: 25, realm: 25, journeys: 60, deliveries: 25, heroes: 5, heroLevel: 40 }, reward: gift(70000, 70000, 30000, { HERO_XP_BOOK: 10, FORGE_MATERIAL: 5 }) },
    { id: 'LEGACY_1', track: 'LEGACY', stage: 1, requirements: { castle: 15, heroes: 3, heroLevel: 20, equipment: 2, refinement: 2 }, reward: gift(18000, 16000, 6000, { REFINE_MATERIAL: 3 }) },
    { id: 'LEGACY_2', track: 'LEGACY', stage: 2, requirements: { castle: 30, buildings30: 9, hazmCastle: 1, realm: 30, heroes: 5 }, reward: gift(120000, 100000, 35000, { DEVELOPMENT_MEDAL: 5 }) },
    { id: 'LEGACY_3', track: 'LEGACY', stage: 3, requirements: { hazmCastle: 10, hazmTotal: 90, realm: 40, advancedWorks: 12, heroLevel: 60 }, reward: gift(400000, 350000, 100000, { DEVELOPMENT_MEDAL: 8, REFINE_MATERIAL: 10 }) },
];
function charterById(id) { return exports.CHARTERS.find(c => c.id === id); }
const sum = (values) => values.reduce((a, b) => a + b, 0);
function charterMetrics(s) { const heroes = Object.values(s.heroes).filter(h => h.unlocked), gear = Object.values(s.weapons).filter(w => w.owned); return { castle: s.buildings.CASTLE, realm: (0, realm_1.realmLevelForState)(s), farm: s.buildings.FARM_1, mine: s.buildings.MINE_1, goldMine: s.buildings.GOLD_1, economy: s.research.ECONOMY, construction: s.research.CONSTRUCTION, training: s.research.TRAINING, academy: sum(Object.values(s.academy ?? {})), heritage: sum(['QANAT', 'GRANARY', 'FOUNDRY', 'CARAVANSERAI', 'MINT', 'LIBRARY', 'BIMARISTAN'].map(k => s.heritage?.[k] ?? 0)), deliveries: sum(Object.values(s.civic?.deliveries ?? {}).map(d => d.completed ?? (d.status === 'CLAIMED' ? 1 : 0))), journeys: s.activities?.counts.explore ?? 0, heroes: heroes.length, heroLevel: Math.max(0, ...heroes.map(h => h.level)), equipment: gear.length, refinement: sum(gear.map(w => w.refine ?? 0)), hazmCastle: s.hazm?.CASTLE ?? 0, hazmTotal: sum(Object.values(s.hazm ?? {})), buildings30: Object.values(s.buildings).filter(l => l === 30).length, advancedWorks: sum([s.heritage?.ROYAL_RESERVOIR ?? 0, s.heritage?.GRAND_BAZAAR ?? 0, s.heritage?.OBSERVATORY ?? 0]) }; }
function charterView(s) { const metrics = charterMetrics(s), claimed = s.claimedCharters ?? []; const entries = exports.CHARTERS.map(c => { const previous = c.stage === 1 || claimed.includes(`${c.track}_${c.stage - 1}`); const done = claimed.includes(c.id); const requirements = Object.entries(c.requirements).map(([key, target]) => ({ key, target, current: metrics[key], met: metrics[key] >= target })); return { ...c, requirements, previous, claimed: done, ready: !done && previous && requirements.every(r => r.met) }; }); return { entries, claimed: entries.filter(c => c.claimed).length, ready: entries.filter(c => c.ready).length, total: entries.length }; }

},
"./cityAppearance":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cityAppearance = cityAppearance;
exports.appearanceRecord = appearanceRecord;
exports.readCityAppearance = readCityAppearance;
exports.equalCityAppearance = equalCityAppearance;
exports.sameCityAppearance = sameCityAppearance;
const catalog_1 = require("./catalog");
const kingdoms_1 = require("./kingdoms");
const world_1 = require("./world");
const int = (x, min, max) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const validSkin = (x) => typeof x === 'string' && Object.hasOwn(catalog_1.SKINS, x);
function cityAppearance(s) {
    const a = { level: s.buildings.CASTLE, skin: s.activeSkin, hazm: s.hazm?.CASTLE ?? 0 };
    if (!int(a.level, 1, 30) || !validSkin(a.skin) || !int(a.hazm, 0, 10) || a.hazm > 0 && a.level !== 30)
        throw Error('WORLD_CITY_APPEARANCE_INTEGRITY');
    return a;
}
function appearanceRecord(s) {
    const h = s.home;
    if (!h || !(0, kingdoms_1.validKingdom)(h.realm) || !(0, world_1.validCoord)(h.x) || !(0, world_1.validCoord)(h.y))
        throw Error('WORLD_CITY_APPEARANCE_INTEGRITY');
    return { version: 1, realm: h.realm, x: h.x, y: h.y, ...cityAppearance(s) };
}
// Unknown/corrupt records never become fabricated level-one castles. A single bad visual
// projection must not deny access to the rest of the sector or to gameplay.
function readCityAppearance(raw, realm, p) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return null;
    const r = raw;
    if (Object.keys(r).length !== 7 || !['version', 'realm', 'x', 'y', 'level', 'skin', 'hazm'].every(k => Object.hasOwn(r, k)) || r.version !== 1 || r.realm !== realm || r.x !== p.x || r.y !== p.y || !int(r.level, 1, 30) || !validSkin(r.skin) || !int(r.hazm, 0, 10) || r.hazm > 0 && r.level !== 30)
        return null;
    return { level: r.level, skin: r.skin, hazm: r.hazm };
}
function equalCityAppearance(a, b) { return !!a && a.level === b.level && a.skin === b.skin && a.hazm === b.hazm; }
function sameCityAppearance(before, after) {
    return !!before?.home && !!after.home && before.home.realm === after.home.realm && before.home.x === after.home.x && before.home.y === after.home.y && equalCityAppearance(cityAppearance(before), cityAppearance(after));
}

},
"./cityMarch":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.marchDuration = exports.marchHeroes = exports.marchBusy = exports.marchAway = exports.dueMarches = exports.hasIncoming = exports.outgoingCount = exports.outgoingLimit = exports.cityDuty = exports.cityDuties = exports.marchCount = exports.marchAction = exports.MARCH_ACTIONS = exports.MARCH_RULES = void 0;
exports.cityOutbound = cityOutbound;
exports.cityReturnBase = cityReturnBase;
exports.boostCityOutbound = boostCityOutbound;
exports.boostCityReturn = boostCityReturn;
exports.marchSlotBusy = marchSlotBusy;
exports.marchQuote = marchQuote;
exports.launchMarch = launchMarch;
exports.finishMarch = finishMarch;
exports.returnMarch = returnMarch;
exports.checkMarchRecord = checkMarchRecord;
exports.verifyMarchPair = verifyMarchPair;
exports.checkCityState = checkCityState;
exports.marchView = marchView;
const warLoot_1 = require("./warLoot");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const rallies_1 = require("./rallies");
const warProperties_1 = require("./warProperties");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
const world_1 = require("./world");
const kingdoms_1 = require("./kingdoms");
const alliance_1 = require("./alliance");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
exports.MARCH_RULES = { castle: 8, maxCastleGap: 5, range: 120, minUnits: 100, baseMs: 60000, tileMs: 6000, defenderCooldownMs: 6 * 3600000, attackerCooldownMs: 30 * 60000, winnerWoundedPercent: 8, loserWoundedPercent: 25, historyLimit: 24, secondCastle: 12, secondCamp: 10, thirdCastle: 20, thirdCamp: 18, thirdResearch: 6, maxOutgoing: 3 };
exports.MARCH_ACTIONS = ['STATION_CITY_GARRISON', 'REPLENISH_CITY_GARRISON', 'RELEASE_CITY_GARRISON', 'START_CITY_MARCH', 'RECALL_CITY_MARCH', 'SET_CITY_GARRISON', 'BOOST_CITY_MARCH'];
const marchAction = (type) => exports.MARCH_ACTIONS.includes(type);
exports.marchAction = marchAction;
const fail = (x) => { throw Error('MARCH_' + x); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const map = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => map(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const point = (p) => exact(p, ['x', 'y']) && (0, world_1.validCoord)(p.x) && (0, world_1.validCoord)(p.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const xy = (p) => ({ x: p.x, y: p.y });
const marchCount = (u) => Object.values(u).reduce((a, b) => a + b, 0);
exports.marchCount = marchCount;
// Keep the first duty in the legacy field; the bounded extension is optional for old saves.
const cityDuties = (s) => [...(s.cityMarch ? [s.cityMarch] : []), ...(s.extraCityMarches ?? [])];
exports.cityDuties = cityDuties;
const cityDuty = (s, id) => (0, exports.cityDuties)(s).find(t => t.id === id);
exports.cityDuty = cityDuty;
const outgoingLimit = (s) => s.buildings.CASTLE >= exports.MARCH_RULES.thirdCastle && s.buildings.ROYAL_CAMP >= exports.MARCH_RULES.thirdCamp && s.research.TRAINING >= exports.MARCH_RULES.thirdResearch ? 3 : s.buildings.CASTLE >= exports.MARCH_RULES.secondCastle && s.buildings.ROYAL_CAMP >= exports.MARCH_RULES.secondCamp ? 2 : 1;
exports.outgoingLimit = outgoingLimit;
const outgoingCount = (s) => (0, exports.cityDuties)(s).filter(t => t.role === 'ATTACKER').length;
exports.outgoingCount = outgoingCount;
const hasIncoming = (s) => (0, exports.cityDuties)(s).some(t => t.role === 'DEFENDER');
exports.hasIncoming = hasIncoming;
const dueMarches = (s, now) => (0, exports.cityDuties)(s).filter(t => t.returnAtMs === null && t.arriveAtMs <= now).sort((a, b) => a.arriveAtMs - b.arriveAtMs || a.id.localeCompare(b.id));
exports.dueMarches = dueMarches;
const marchAway = (s) => (0, exports.cityDuties)(s).reduce((n, t) => n + (0, exports.marchCount)(t.units), 0);
exports.marchAway = marchAway;
const marchBusy = (s, slot, hero) => (0, garrison_1.stationedBusy)(s, slot, hero) || (0, reinforcements_1.supportBusy)(s, slot, hero) || (0, exports.cityDuties)(s).some(t => t.slot === slot && slot > 0 || hero > 0 && t.hero === hero);
exports.marchBusy = marchBusy;
const marchHeroes = (s) => [...(0, exports.cityDuties)(s).map(t => t.hero), s.supportDuty?.hero ?? 0, s.standingGarrison?.hero ?? 0].filter(n => n > 0);
exports.marchHeroes = marchHeroes;
const marchDuration = (a, b, speed = 8) => exports.MARCH_RULES.baseMs + Math.ceil((0, world_1.distance)(a, b) * exports.MARCH_RULES.tileMs * 8 / speed);
exports.marchDuration = marchDuration;
const validSpeed = (v) => v === 8 || v === 10 || v === 14;
function cityOutbound(t) { return (0, marchBoosts_1.travelTimeline)(t.departAtMs, t.departAtMs + (0, exports.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND'); }
function cityReturnBase(t, at, recall) {
    const duration = (0, exports.marchDuration)(t.from, t.to, t.speed);
    if (!recall)
        return at + duration;
    // Old recalls retain exact elapsed-time semantics; accelerated recalls use distance already travelled.
    return at + Math.max(exports.MARCH_RULES.baseMs, t.outboundBoosts ? Math.ceil(duration * cityOutbound(t).at(at) / 1000000) : at - t.departAtMs);
}
function boostCityOutbound(a, d, r, item, now) {
    verifyMarchPair(r, a, d);
    const x = (0, exports.cityDuty)(a, r.id), y = (0, exports.cityDuty)(d, r.id);
    const q = (0, marchBoosts_1.spendBoost)(a, x.departAtMs, x.departAtMs + (0, exports.marchDuration)(x.from, x.to, x.speed), x.outboundBoosts, 'OUTBOUND', item, now);
    for (const t of [x, y, r]) {
        t.outboundBoosts = structuredClone(q.steps);
        t.arriveAtMs = q.endsAtMs;
    }
    return q;
}
function boostCityReturn(s, r, item, now) {
    const t = (0, exports.cityDuty)(s, r.id);
    if (!t || t.role !== 'ATTACKER' || t.returnAtMs === null || r.resolution === null || r.closedAtMs === null || t.realm !== r.realm || !same(t.from, r.from) || !same(t.to, r.to) || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.speed !== r.speed || t.lootVersion !== r.lootVersion || !(0, marchBoosts_1.sameBoosts)(t.outboundBoosts, r.outboundBoosts) || !(0, marchBoosts_1.sameBoosts)(t.returnBoosts, r.returnBoosts))
        return fail('PAIR_INTEGRITY');
    const report = s.cityReports?.find(x => x.id === r.id);
    if (!report || report.atMs !== r.closedAtMs || (report.outcome === 'RECALLED') !== (r.resolution === 'RECALLED'))
        return fail('PAIR_INTEGRITY');
    const base = cityReturnBase(r, r.closedAtMs, r.resolution === 'RECALLED');
    if ((0, marchBoosts_1.travelTimeline)(r.closedAtMs, base, r.returnBoosts, 'RETURN').end !== t.returnAtMs)
        return fail('PAIR_INTEGRITY');
    const q = (0, marchBoosts_1.spendBoost)(s, r.closedAtMs, base, t.returnBoosts, 'RETURN', item, now);
    t.returnBoosts = structuredClone(q.steps);
    r.returnBoosts = structuredClone(q.steps);
    t.returnAtMs = q.endsAtMs;
    // Never shorten existing city protection from another battle or bypass the original cooldown.
    return q;
}
const dutySpeed = (t) => corpsSpeed(t.units);
function corpsSpeed(units) { return Math.min(...Object.keys(units).map(k => (0, strategy_1.troopStats)(k.split(':')[0], Number(k.split(':')[1])).speed)); }
function setDuties(s, list) { if (list.length)
    s.cityMarch = list[0];
else
    delete s.cityMarch; if (list.length > 1)
    s.extraCityMarches = list.slice(1);
else
    delete s.extraCityMarches; }
function addDuty(s, t) { setDuties(s, [...(0, exports.cityDuties)(s), t]); }
function marchSlotBusy(s, slot, hero) { return (0, exports.marchBusy)(s, slot, hero) || (0, rallies_1.rallyBusy)(s, slot, hero) || (0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === hero) || (0, trials_1.trials)(s).active?.slot === slot || (0, trials_1.trials)(s).active?.hero === hero || (0, frontier_1.frontier)(s).active?.slot === slot || (0, frontier_1.frontier)(s).active?.hero === hero || s.landDuty?.slot === slot || s.landDuty?.hero === hero || s.wildlife?.active?.slot === slot || s.wildlife?.active?.hero === hero; }
function marchQuote(a, d, slot, now, relationBlocked) {
    const f = (0, formations_1.formationSummary)(a, slot), terms = (0, warProperties_1.corpsTerms)(a, slot, now), speed = validSpeed(terms.speed) ? terms.speed : 8, dist = a.home && d?.home ? (0, world_1.distance)(a.home, d.home) : 0, durationMs = a.home && d?.home ? (0, exports.marchDuration)(a.home, d.home, speed) : 0;
    const cost = { wheat: 100 + f.count + dist * 5, iron: 50 + Math.ceil(f.count / 4), gold: 25 };
    const blockers = [];
    if (!a.home || !d?.home || a.home.realm !== d.home.realm || same(a.home, d.home))
        blockers.push('MARCH_TARGET_UNAVAILABLE');
    if (a.buildings.CASTLE < exports.MARCH_RULES.castle || !d || d.buildings.CASTLE < exports.MARCH_RULES.castle)
        blockers.push('MARCH_CASTLE_REQUIRED');
    if (d && Math.abs(a.buildings.CASTLE - d.buildings.CASTLE) > exports.MARCH_RULES.maxCastleGap)
        blockers.push('MARCH_LEVEL_GAP');
    if (dist > exports.MARCH_RULES.range)
        blockers.push('MARCH_RANGE');
    // An outbound fleet is not immunity from incoming attacks. A city may defend once while its other corps are away.
    if ((0, exports.hasIncoming)(a) || d && (0, exports.hasIncoming)(d) || a.rallyDuty || d?.rallyDuty || a.supportDuty)
        blockers.push('MARCH_PARTY_BUSY');
    if ((0, exports.outgoingCount)(a) >= (0, exports.outgoingLimit)(a))
        blockers.push('MARCH_FLEET_FULL');
    if (d?.home && (0, exports.cityDuties)(a).some(t => t.role === 'ATTACKER' && same(t.to, d.home)))
        blockers.push('MARCH_TARGET_ALREADY_BOOKED');
    if ((a.cityCooldownUntilMs ?? 0) > now || (d?.cityCooldownUntilMs ?? 0) > now || (a.rallyCooldownUntilMs ?? 0) > now || (d?.rallyCooldownUntilMs ?? 0) > now)
        blockers.push('MARCH_COOLDOWN');
    if (a.shieldUntilMs > now || (d?.shieldUntilMs ?? 0) > now)
        blockers.push('MARCH_SHIELDED');
    if (relationBlocked)
        blockers.push('MARCH_PACT_OR_ALLY');
    if (!f.ready || f.count < exports.MARCH_RULES.minUnits || !f.hero)
        blockers.push('FORMATION_NOT_READY');
    if (marchSlotBusy(a, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => a.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, count: f.count, hero: f.hero, score: terms.attackScore, speed, limit: (0, exports.outgoingLimit)(a), used: (0, exports.outgoingCount)(a), distance: dist, durationMs, cost, eligible: !blockers.length, blockers };
}
function reserve(s, units) { for (const [k, n] of Object.entries(units)) {
    if (!s.troops[k] || s.troops[k].available < n)
        return fail('RESERVATION_INTEGRITY');
    s.troops[k].available -= n;
} }
function launchMarch(a, d, id, slot, now, relationBlocked) {
    const q = marchQuote(a, d, slot, now, relationBlocked);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const from = xy(a.home), to = xy(d.home), base = { lootVersion: 1, id, realm: a.home.realm, from, to, departAtMs: now, arriveAtMs: now + q.durationMs, speed: q.speed, returnAtMs: null, wounded: {} };
    const f = (0, formations_1.getFormation)(a, slot), units = { ...f.units };
    reserve(a, units);
    for (const k of ['wheat', 'iron', 'gold'])
        a.resources[k] -= q.cost[k];
    addDuty(a, { ...base, role: 'ATTACKER', slot, hero: f.hero, units, score: q.score, profile: (0, matchup_1.profileFor)((0, warProperties_1.corpsTerms)(a, slot, now, units, f.hero), 'ATTACK'), breakdown: (0, warProperties_1.scoreBreakdown)((0, warProperties_1.corpsTerms)(a, slot, now, units, f.hero), 'ATTACK') });
    const guard = (0, garrison_1.reserveDefense)(d), terms = (0, warProperties_1.corpsTerms)(d, guard.slot, now, guard.units, guard.hero);
    addDuty(d, { ...base, ...guard, lootProtection: (0, warLoot_1.treasuryProtection)(d), role: 'DEFENDER', score: terms.defenseScore, profile: (0, matchup_1.profileFor)(terms, 'CITY_DEFENSE'), breakdown: (0, warProperties_1.scoreBreakdown)(terms, 'CITY_DEFENSE') });
    return q;
}
const wounds = (u, rate) => Object.fromEntries(Object.entries(u).map(([k, n]) => [k, Math.floor(n * rate / 100)]).filter(([, n]) => Number(n) > 0));
function report(s, t, other, outcome, atMs, wounded, match, fortWear, loot) {
    const entry = { ...(loot ? { loot } : {}), ...(fortWear ? { fortWear } : {}), ...(match ? { match } : {}), ...(t.breakdown ? { breakdown: t.breakdown } : {}), id: t.id, realm: t.realm, role: t.role, from: t.from, to: t.to, outcome, atMs, ownScore: t.score, otherScore: outcome === 'RECALLED' ? 0 : other.score, wounded: (0, exports.marchCount)(wounded), units: (0, exports.marchCount)(t.units) };
    s.cityReports = [...(s.cityReports ?? []), entry].sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id)).slice(-exports.MARCH_RULES.historyLimit);
}
function release(s, t) { if (!(0, garrison_1.restoreStanding)(s, t))
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].available += n - w;
        s.troops[k].wounded += w;
    } setDuties(s, (0, exports.cityDuties)(s).filter(j => j.id !== t.id)); }
function finishMarch(a, d, now, recall, id = a.cityMarch?.id, supportScore = 0, match) {
    const x = id ? (0, exports.cityDuty)(a, id) : undefined, y = id ? (0, exports.cityDuty)(d, id) : undefined;
    if (!x || !y || x.role !== 'ATTACKER' || y.role !== 'DEFENDER' || x.id !== y.id || x.returnAtMs !== null || y.returnAtMs !== null || x.realm !== y.realm || !same(x.from, y.from) || !same(x.to, y.to) || x.departAtMs !== y.departAtMs || x.arriveAtMs !== y.arriveAtMs || x.speed !== y.speed || x.lootVersion !== y.lootVersion || !(0, marchBoosts_1.sameBoosts)(x.outboundBoosts, y.outboundBoosts))
        return fail('PAIR_INTEGRITY');
    if (!int(now, x.departAtMs) || recall && now >= x.arriveAtMs || !recall && now < x.arriveAtMs)
        return fail('NOT_READY');
    const at = recall ? now : x.arriveAtMs, defense = { ...y, score: y.score + (recall ? 0 : supportScore) };
    const result = recall ? undefined : match ?? (0, matchup_1.resolveMatch)([{ score: x.score, profile: x.profile }], [{ score: y.score, profile: y.profile }, ...(supportScore ? [{ score: supportScore }] : [])]);
    if (result) {
        (0, matchup_1.checkMatch)(result, x.score, defense.score);
        if (!(0, matchup_1.includesSide)(result.attackers, x.score, x.profile) || !(0, matchup_1.includesSide)(result.defenders, y.score, y.profile))
            return fail('PAIR_INTEGRITY');
    }
    const win = result?.attackerWon ?? x.score > defense.score;
    const aW = recall ? {} : wounds(x.units, win ? exports.MARCH_RULES.winnerWoundedPercent : exports.MARCH_RULES.loserWoundedPercent), dW = recall ? {} : wounds(y.units, win ? exports.MARCH_RULES.loserWoundedPercent : exports.MARCH_RULES.winnerWoundedPercent);
    const loot = !recall && x.lootVersion === 1 ? (0, warLoot_1.settleLoot)(d, y.lootProtection, [{ id: x.id, state: a, units: x.units, wounded: aW }], x.id, now, win) : undefined;
    report(a, x, defense, recall ? 'RECALLED' : win ? 'VICTORY' : 'DEFEAT', at, aW, result, undefined, loot?.receipts.get(x.id));
    report(d, defense, x, recall ? 'RECALLED' : win ? 'DEFEAT' : 'VICTORY', at, dW, result, recall ? undefined : (0, combatDoctrine_1.wearFortification)(d, y.breakdown, 'CITY', !win), loot?.loss);
    x.wounded = aW;
    y.wounded = dW;
    x.returnAtMs = cityReturnBase(x, at, recall);
    a.cityCooldownUntilMs = Math.max(a.cityCooldownUntilMs ?? 0, x.returnAtMs + exports.MARCH_RULES.attackerCooldownMs);
    if (!recall)
        d.cityCooldownUntilMs = Math.max(d.cityCooldownUntilMs ?? 0, at + exports.MARCH_RULES.defenderCooldownMs);
    release(d, y);
    returnMarch(a, now);
    return { outcome: recall ? 'RECALLED' : win ? 'VICTORY' : 'DEFEAT', atMs: at, returnAtMs: x.returnAtMs };
}
function returnMarch(s, now) { let changed = false; for (const t of (0, exports.cityDuties)(s))
    if (t.returnAtMs !== null && now >= t.returnAtMs) {
        release(s, t);
        changed = true;
    } return changed; }
function checkMarchRecord(raw, id) {
    const r = raw;
    if (!exact(r, ['id', 'realm', 'attackerUid', 'defenderUid', 'from', 'to', 'departAtMs', 'arriveAtMs', 'closedAtMs', 'resolution', ...(r?.lootVersion !== undefined ? ['lootVersion'] : []), ...(r?.speed !== undefined ? ['speed'] : []), ...(r?.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(r?.returnBoosts !== undefined ? ['returnBoosts'] : [])]) || r?.lootVersion !== undefined && r.lootVersion !== 1 || (r?.speed !== undefined && !validSpeed(r.speed)) || !(0, alliance_1.validId)(id) || r.id !== id || !(0, kingdoms_1.validKingdom)(r.realm) || typeof r.attackerUid !== 'string' || typeof r.defenderUid !== 'string' || !r.attackerUid || !r.defenderUid || r.attackerUid === r.defenderUid || !point(r.from) || !point(r.to) || same(r.from, r.to) || (0, world_1.distance)(r.from, r.to) > exports.MARCH_RULES.range || !int(r.departAtMs) || r.arriveAtMs !== cityOutbound(r).end || r.resolution === null && r.returnBoosts !== undefined || r.returnBoosts !== undefined && (r.closedAtMs === null || (0, marchBoosts_1.travelTimeline)(r.closedAtMs, cityReturnBase(r, r.closedAtMs, r.resolution === 'RECALLED'), r.returnBoosts, 'RETURN').end <= r.closedAtMs) || !(r.resolution === null ? r.closedAtMs === null : r.resolution === 'BATTLE' ? r.closedAtMs === r.arriveAtMs : r.resolution === 'RECALLED' && int(r.closedAtMs, r.departAtMs, r.arriveAtMs - 1)))
        return fail('RECORD_INTEGRITY');
    if (r.resolution === 'RECALLED' && r.outboundBoosts?.some(b => b.atMs > r.closedAtMs))
        return fail('RECORD_INTEGRITY');
    return r;
}
function verifyMarchPair(r, a, b) {
    for (const [s, role, home] of [[a, 'ATTACKER', r.from], [b, 'DEFENDER', r.to]]) {
        const t = (0, exports.cityDuty)(s, r.id);
        if (!t || r.resolution !== null || t.id !== r.id || t.realm !== r.realm || t.role !== role || !s.home || !same(s.home, home) || !same(t.from, r.from) || !same(t.to, r.to) || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.speed !== r.speed || t.lootVersion !== r.lootVersion || !(0, marchBoosts_1.sameBoosts)(t.outboundBoosts, r.outboundBoosts) || t.returnAtMs !== null)
            return fail('PAIR_INTEGRITY');
    }
}
function checkCityState(s) {
    if (s.cityGarrison !== undefined && !int(s.cityGarrison, 0, 3) || s.cityCooldownUntilMs !== undefined && !int(s.cityCooldownUntilMs))
        return fail('STATE_INTEGRITY');
    const entries = s.cityReports ?? [];
    if (!Array.isArray(entries) || entries.length > exports.MARCH_RULES.historyLimit)
        return fail('STATE_INTEGRITY');
    const ids = new Set();
    let last = 0;
    for (const r of entries) {
        if (!exact(r, ['id', 'realm', 'role', 'from', 'to', 'outcome', 'atMs', 'ownScore', 'otherScore', 'wounded', 'units', ...(r?.breakdown !== undefined ? ['breakdown'] : []), ...(r?.match !== undefined ? ['match'] : []), ...(r?.fortWear !== undefined ? ['fortWear'] : []), ...(r?.loot !== undefined ? ['loot'] : [])]) || !(0, alliance_1.validId)(r.id) || ids.has(r.id) || !(0, kingdoms_1.validKingdom)(r.realm) || !point(r.from) || !point(r.to) || !['ATTACKER', 'DEFENDER'].includes(r.role) || !['VICTORY', 'DEFEAT', 'RECALLED'].includes(r.outcome) || !int(r.atMs, last) || !int(r.ownScore) || !int(r.otherScore) || !int(r.units, 0, 10000) || !int(r.wounded, 0, r.units) || r.outcome === 'RECALLED' && (r.wounded !== 0 || r.otherScore !== 0))
            return fail('STATE_INTEGRITY');
        if (r.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(r.breakdown, r.ownScore, r.role === 'ATTACKER' ? 'ATTACK' : 'CITY_DEFENSE', r.role === 'DEFENDER');
        if (r.match !== undefined) {
            if (r.outcome === 'RECALLED')
                return fail('STATE_INTEGRITY');
            (0, matchup_1.checkMatch)(r.match, r.role === 'ATTACKER' ? r.ownScore : r.otherScore, r.role === 'ATTACKER' ? r.otherScore : r.ownScore, r.role === 'ATTACKER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        if (r.role === 'DEFENDER' && r.outcome !== 'RECALLED' && r.breakdown?.fortificationCondition !== undefined && r.breakdown.fortificationLevel > 0 && r.fortWear === undefined)
            return fail('STATE_INTEGRITY');
        if (r.fortWear !== undefined) {
            if (r.role !== 'DEFENDER' || r.outcome === 'RECALLED')
                return fail('STATE_INTEGRITY');
            (0, combatDoctrine_1.checkFortWear)(r.fortWear, r.breakdown, 'CITY', r.outcome === 'VICTORY');
        }
        if (r.loot !== undefined) {
            if (r.outcome === 'RECALLED')
                return fail('STATE_INTEGRITY');
            (0, warLoot_1.checkLootReceipt)(r.loot, r.role === 'ATTACKER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        ids.add(r.id);
        last = r.atMs;
    }
    if (s.cityMarch !== undefined && !map(s.cityMarch))
        return fail('STATE_INTEGRITY');
    if (s.extraCityMarches !== undefined && (!s.cityMarch || !Array.isArray(s.extraCityMarches) || s.extraCityMarches.length < 1 || s.extraCityMarches.length > 3))
        return fail('STATE_INTEGRITY');
    const duties = (0, exports.cityDuties)(s), seen = new Set(), slots = new Set(), heroes = new Set(), targets = new Set();
    if ((0, exports.outgoingCount)(s) > (0, exports.outgoingLimit)(s) || duties.filter(t => t?.role === 'DEFENDER').length > 1 || duties.length > 4)
        return fail('STATE_INTEGRITY');
    for (const t of duties) {
        if (!t || seen.has(t.id) || t.slot > 0 && slots.has(t.slot) || t.hero > 0 && heroes.has(t.hero))
            return fail('STATE_INTEGRITY');
        seen.add(t.id);
        if (t.slot > 0)
            slots.add(t.slot);
        if (t.hero > 0)
            heroes.add(t.hero);
        if (!exact(t, ['id', 'realm', 'role', 'from', 'to', 'slot', 'hero', 'units', 'score', 'departAtMs', 'arriveAtMs', 'returnAtMs', 'wounded', ...(t.lootVersion !== undefined ? ['lootVersion'] : []), ...(t.lootProtection !== undefined ? ['lootProtection'] : []), ...(t.breakdown !== undefined ? ['breakdown'] : []), ...(t.profile !== undefined ? ['profile'] : []), ...(t.standingSince !== undefined ? ['standingSince'] : []), ...(t.speed !== undefined ? ['speed'] : []), ...(t.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(t.returnBoosts !== undefined ? ['returnBoosts'] : [])]) || (t.speed !== undefined && !validSpeed(t.speed)) || !(0, alliance_1.validId)(t.id) || !s.home || t.realm !== s.home.realm || !point(t.from) || !point(t.to) || same(t.from, t.to) || (0, world_1.distance)(t.from, t.to) > exports.MARCH_RULES.range || !['ATTACKER', 'DEFENDER'].includes(t.role) || !same(s.home, t.role === 'ATTACKER' ? t.from : t.to) || !int(t.slot, 0, 3) || !int(t.hero, 0, 10) || !map(t.units) || !map(t.wounded) || Object.entries(t.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || Object.entries(t.wounded).some(([k, n]) => !int(n, 1, t.units[k] ?? 0)) || (0, exports.marchCount)(t.units) > (0, formations_1.formationCapacity)(s) || !int(t.score, 1) || !int(t.departAtMs) || t.arriveAtMs !== cityOutbound(t).end)
            return fail('STATE_INTEGRITY');
        (0, warLoot_1.checkLootDuty)(t);
        if (t.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(t.breakdown, t.score, t.role === 'ATTACKER' ? 'ATTACK' : 'CITY_DEFENSE');
        (0, garrison_1.checkStandingDuty)(s, t, t.departAtMs);
        if (t.profile !== undefined)
            (0, matchup_1.checkProfile)(t.profile, t.score, (0, exports.marchCount)(t.units), t.units, t.breakdown?.doctrine, t.breakdown ? Math.floor(t.breakdown.base * t.breakdown.scalePercent / 100) : t.score);
        if (t.role === 'ATTACKER') {
            const key = t.to.x + ':' + t.to.y;
            if (targets.has(key) || t.speed !== undefined && t.speed !== dutySpeed(t))
                return fail('STATE_INTEGRITY');
            targets.add(key);
        }
        if (t.role === 'ATTACKER' && (t.slot === 0 || t.hero === 0 || (0, exports.marchCount)(t.units) < exports.MARCH_RULES.minUnits) || t.slot === 0 && (t.hero !== 0 || (0, exports.marchCount)(t.units) !== 0) || t.slot > 0 && (!t.hero || !s.heroes[String(t.hero)]?.unlocked || !(0, exports.marchCount)(t.units)))
            return fail('STATE_INTEGRITY');
        if (t.returnAtMs === null ? (ids.has(t.id) || Object.keys(t.wounded).length > 0 || t.returnBoosts !== undefined) : t.role !== 'ATTACKER' || !ids.has(t.id) || !int(t.returnAtMs, t.departAtMs + 1, t.arriveAtMs + (0, exports.marchDuration)(t.from, t.to, t.speed)))
            return fail('STATE_INTEGRITY');
        if (t.returnAtMs !== null) {
            const r = entries.find(x => x.id === t.id);
            const rate = r.outcome === 'RECALLED' ? 0 : r.outcome === 'VICTORY' ? exports.MARCH_RULES.winnerWoundedPercent : exports.MARCH_RULES.loserWoundedPercent;
            if ((r.loot !== undefined) !== (t.lootVersion === 1 && r.outcome !== 'RECALLED'))
                return fail('STATE_INTEGRITY');
            if (r.loot)
                (0, warLoot_1.checkLootReceipt)(r.loot, r.outcome === 'VICTORY', r.outcome === 'VICTORY' ? (0, warLoot_1.lootCapacity)(t.units, t.wounded) : 0);
            const expectedReturn = (0, marchBoosts_1.travelTimeline)(r.atMs, cityReturnBase(t, r.atMs, r.outcome === 'RECALLED'), t.returnBoosts, 'RETURN').end;
            if (r.realm !== t.realm || r.role !== t.role || !same(r.from, t.from) || !same(r.to, t.to) || r.ownScore !== t.score || r.match !== undefined && !(0, matchup_1.includesSide)(r.match.attackers, t.score, t.profile) || !(0, combatDoctrine_1.sameScoreBreakdown)(t.breakdown, r.breakdown) || r.units !== (0, exports.marchCount)(t.units) || r.wounded !== (0, exports.marchCount)(t.wounded) || Object.keys(wounds(t.units, rate)).some(k => t.wounded[k] !== wounds(t.units, rate)[k]) || Object.keys(t.wounded).length !== Object.keys(wounds(t.units, rate)).length || !int(r.atMs, t.departAtMs, t.arriveAtMs) || r.outcome !== 'RECALLED' && r.atMs !== t.arriveAtMs || r.outcome === 'RECALLED' && (r.atMs >= t.arriveAtMs || t.outboundBoosts?.some(b => b.atMs > r.atMs)) || t.returnAtMs !== expectedReturn || (s.cityCooldownUntilMs ?? 0) < cityReturnBase(t, r.atMs, r.outcome === 'RECALLED') + exports.MARCH_RULES.attackerCooldownMs)
                return fail('STATE_INTEGRITY');
        }
        if (t.slot > 0 && ((0, adventures_1.adventureState)(s).active.some(j => j.slot === t.slot || j.hero === t.hero) || (0, trials_1.trials)(s).active?.slot === t.slot || (0, trials_1.trials)(s).active?.hero === t.hero || (0, frontier_1.frontier)(s).active?.slot === t.slot || (0, frontier_1.frontier)(s).active?.hero === t.hero || s.landDuty?.slot === t.slot || s.landDuty?.hero === t.hero || s.wildlife?.active?.slot === t.slot || s.wildlife?.active?.hero === t.hero))
            return fail('STATE_INTEGRITY');
    }
}
function marchView(s, now) {
    const duties = (0, exports.cityDuties)(s).map(t => {
        const out = cityOutbound(t), r = t.returnAtMs !== null ? s.cityReports?.find(x => x.id === t.id) : undefined;
        const back = r ? (0, marchBoosts_1.travelTimeline)(r.atMs, cityReturnBase(t, r.atMs, r.outcome === 'RECALLED'), t.returnBoosts, 'RETURN') : null;
        const ppm = back && r ? Math.floor(out.at(r.atMs) * (1000000 - back.at(now)) / 1000000) : out.at(now);
        const speedups = t.role !== 'ATTACKER' ? [] : back && r ? (0, marchBoosts_1.boostOptions)(s, r.atMs, cityReturnBase(t, r.atMs, r.outcome === 'RECALLED'), t.returnBoosts, 'RETURN', now) : (0, marchBoosts_1.boostOptions)(s, t.departAtMs, t.departAtMs + (0, exports.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND', now);
        return { ...t, phase: t.returnAtMs !== null ? 'RETURNING' : now < t.arriveAtMs ? t.role === 'ATTACKER' ? 'MARCHING' : 'INCOMING' : 'READY', movement: { atMs: now, progressPpm: ppm }, speedups };
    });
    const limit = (0, exports.outgoingLimit)(s), used = (0, exports.outgoingCount)(s);
    return { standing: (0, garrison_1.garrisonView)(s, now), garrison: s.cityGarrison ?? 1, cooldownUntilMs: s.cityCooldownUntilMs ?? 0, active: duties[0] ?? null, activeMarches: duties, command: { limit, used, free: Math.max(0, limit - used), incoming: (0, exports.hasIncoming)(s), requirements: { second: { castle: exports.MARCH_RULES.secondCastle, camp: exports.MARCH_RULES.secondCamp }, third: { castle: exports.MARCH_RULES.thirdCastle, camp: exports.MARCH_RULES.thirdCamp, research: exports.MARCH_RULES.thirdResearch } } }, reports: s.cityReports ?? [] };
}

},
"./civic":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.campaignById = exports.offerById = exports.CAMPAIGNS = exports.OFFERS = void 0;
exports.startDelivery = startDelivery;
exports.finishDelivery = finishDelivery;
exports.cancelDelivery = cancelDelivery;
exports.deliveryGift = deliveryGift;
exports.enroll = enroll;
exports.campaignGift = campaignGift;
exports.civicView = civicView;
exports.checkCivic = checkCivic;
const heritage_1 = require("./heritage");
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const gift = (w, i, g, items = {}, hero, shards) => ({ resources: res(w, i, g), items, ...(hero === undefined ? {} : { hero, shards }) });
exports.OFFERS = [
    { id: 'GRAIN_ROAD', version: 1, castle: 2, cost: res(600, 0, 0), durationMs: 180000, reward: gift(0, 400, 200, { HERO_XP_BOOK: 1 }) },
    { id: 'IRON_GUILD', version: 1, castle: 4, previous: 'GRAIN_ROAD', cost: res(0, 1200, 0), durationMs: 600000, reward: gift(1200, 0, 500, { FORGE_MATERIAL: 1 }) },
    { id: 'ARTISAN_FAIR', version: 1, castle: 6, previous: 'GRAIN_ROAD', cost: res(2200, 1600, 0), durationMs: 1800000, reward: gift(0, 0, 1800, { REFINE_MATERIAL: 2 }) },
    { id: 'SCHOLAR_CARAVAN', version: 1, castle: 9, previous: 'IRON_GUILD', cost: res(5000, 4000, 1000), durationMs: 3600000, reward: gift(1000, 1000, 3500, { HERO_XP_BOOK: 5, DEVELOPMENT_MEDAL: 1 }, 4, 8) },
    { id: 'ROYAL_EXCHANGE', version: 1, castle: 14, previous: 'ARTISAN_FAIR', cost: res(14000, 12000, 3000), durationMs: 10800000, reward: gift(0, 0, 15000, { FORGE_MATERIAL: 4, REFINE_MATERIAL: 3, DEVELOPMENT_MEDAL: 2 }) },
    { id: 'CROWN_TREATY', version: 1, castle: 20, previous: 'ROYAL_EXCHANGE', cost: res(40000, 30000, 15000), durationMs: 21600000, reward: gift(10000, 10000, 40000, { DEVELOPMENT_MEDAL: 4, HERO_XP_BOOK: 10 }, 9, 25) },
    { id: 'HARVEST_CARAVAN', version: 1, castle: 3, previous: 'GRAIN_ROAD', cost: res(1200, 0, 0), durationMs: 600000, repeatMs: 21600000, reward: gift(0, 650, 300) },
    { id: 'FOUNDRY_ORDER', version: 1, castle: 7, previous: 'IRON_GUILD', cost: res(1400, 1800, 0), durationMs: 1800000, repeatMs: 43200000, reward: gift(0, 0, 1000, { FORGE_MATERIAL: 1 }) },
    { id: 'SCHOLAR_ORDER', version: 1, castle: 12, previous: 'SCHOLAR_CARAVAN', cost: res(3000, 2400, 1500), durationMs: 5400000, repeatMs: 86400000, reward: gift(0, 0, 0, { HERO_XP_BOOK: 3, REFINE_MATERIAL: 1 }) },
    { id: 'ROYAL_EXPORT', version: 1, castle: 22, previous: 'CROWN_TREATY', cost: res(25000, 22000, 8000), durationMs: 14400000, repeatMs: 172800000, reward: gift(0, 0, 18000, { FORGE_MATERIAL: 3, REFINE_MATERIAL: 2 }) },
];
exports.CAMPAIGNS = [
    { id: 'BUILDERS', version: 1, castle: 2, counter: 'build', milestones: [{ target: 3, reward: gift(500, 500, 200, { SPEED_BUILD_15M: 1 }) }, { target: 10, reward: gift(1800, 1500, 500, { SPEED_BUILD_15M: 2 }) }, { target: 25, reward: gift(4000, 3000, 1500, { DEVELOPMENT_MEDAL: 1 }) }] },
    { id: 'HARVEST', version: 1, castle: 2, counter: 'collect', milestones: [{ target: 3000, reward: gift(500, 400, 200) }, { target: 15000, reward: gift(1500, 1200, 800, { VIP_1H: 1 }) }, { target: 60000, reward: gift(5000, 4000, 2000, { FORGE_MATERIAL: 2 }) }] },
    { id: 'SCHOLARS', version: 1, castle: 4, counter: 'research', milestones: [{ target: 2, reward: gift(800, 600, 300, { SPEED_RESEARCH_15M: 1 }) }, { target: 6, reward: gift(2400, 2000, 1000, { REFINE_MATERIAL: 2 }) }, { target: 15, reward: gift(8000, 6500, 2500, { DEVELOPMENT_MEDAL: 2 }) }] },
    { id: 'HERO_SCHOOL', version: 1, castle: 4, counter: 'hero', milestones: [{ target: 3, reward: gift(500, 500, 300, { HERO_XP_BOOK: 2 }, 2, 5) }, { target: 10, reward: gift(1500, 1000, 800, { HERO_XP_BOOK: 4 }, 3, 10) }, { target: 25, reward: gift(5000, 4000, 2000, { HERO_XP_BOOK: 8 }, 7, 20) }] },
    { id: 'EXPLORERS', version: 1, castle: 6, counter: 'explore', milestones: [{ target: 3, reward: gift(1000, 800, 400, { FORGE_MATERIAL: 1 }) }, { target: 12, reward: gift(3000, 2500, 1200, { REFINE_MATERIAL: 2 }) }, { target: 30, reward: gift(9000, 8000, 3000, { DEVELOPMENT_MEDAL: 2 }, 8, 20) }] },
    { id: 'CAMP_SCHOOL', version: 1, castle: 6, counter: 'promote', milestones: [{ target: 100, reward: gift(1500, 1000, 400, { SPEED_PROMOTE_15M: 1 }) }, { target: 500, reward: gift(4000, 3000, 1200, { SPEED_PROMOTE_15M: 2 }) }, { target: 1500, reward: gift(12000, 10000, 4000, { DEVELOPMENT_MEDAL: 2 }) }] },
];
const empty = () => ({ deliveries: {}, enrollments: {} });
const get = (s) => s.civic ?? empty();
const mutable = (s) => s.civic ?? (s.civic = empty());
const offerById = (id) => exports.OFFERS.find(o => o.id === id);
exports.offerById = offerById;
const campaignById = (id) => exports.CAMPAIGNS.find(o => o.id === id);
exports.campaignById = campaignById;
const counter = (s, c) => s.activities?.counts[c] ?? 0;
const limit = (s) => s.buildings.CASTLE >= 14 ? 2 : 1;
const activeCount = (s) => Object.values(get(s).deliveries).filter(d => d.status === 'ACTIVE').length;
function requireRule(ok, msg) { if (!ok)
    throw Error(msg); }
function startDelivery(s, id, jobId, now) {
    const o = (0, exports.offerById)(id), c = mutable(s);
    requireRule(o, 'INVALID_OFFER');
    const prior = c.deliveries[id];
    requireRule(!prior || (prior.status === 'CLAIMED' && !!o.repeatMs), 'OFFER_ALREADY_ACCEPTED');
    requireRule(!prior || now >= (prior.lastClaimMs ?? 0) + (prior.offer.repeatMs ?? o.repeatMs ?? 0), 'DELIVERY_COOLDOWN');
    requireRule(s.buildings.CASTLE >= o.castle, 'OFFER_LOCKED');
    requireRule(!o.previous || c.deliveries[o.previous]?.status === 'CLAIMED', 'OFFER_PREVIOUS_REQUIRED');
    requireRule(activeCount(s) < limit(s), 'DELIVERY_LIMIT');
    for (const k of ['wheat', 'iron', 'gold'])
        requireRule(s.resources[k] >= o.cost[k], 'INSUFFICIENT_RESOURCES');
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= o.cost[k];
    c.deliveries[id] = { offer: structuredClone(o), jobId, status: 'ACTIVE', ...(prior ? { completed: prior.completed ?? 1, prior: { offer: structuredClone(prior.offer), jobId: prior.jobId, completed: prior.completed ?? 1, lastClaimMs: prior.lastClaimMs ?? 0 } } : {}) };
    return { id: jobId, kind: 'CIVIC_DELIVERY', target: id, amount: 1, startsAtMs: now, endsAtMs: now + (0, heritage_1.deliveryDuration)(s, o.durationMs), ruleset: s.ruleset, cost: structuredClone(o.cost) };
}
function finishDelivery(s, j) { const d = get(s).deliveries[j.target]; requireRule(d && d.jobId === j.id && d.status === 'ACTIVE', 'DELIVERY_STATE'); d.status = 'READY'; }
function cancelDelivery(s, id) { const d = get(s).deliveries[id]; requireRule(d?.status === 'ACTIVE', 'DELIVERY_NOT_ACTIVE'); const j = s.jobs.find(j => j.id === d.jobId && j.kind === 'CIVIC_DELIVERY'); requireRule(j, 'DELIVERY_STATE'); for (const k of ['wheat', 'iron', 'gold'])
    requireRule(s.resources[k] + j.cost[k] <= 1e12, 'BALANCE_LIMIT'); for (const k of ['wheat', 'iron', 'gold'])
    s.resources[k] += j.cost[k]; s.jobs = s.jobs.filter(x => x.id !== j.id); if (d.prior) {
    const p = d.prior;
    get(s).deliveries[id] = { ...p, status: 'CLAIMED' };
}
else
    delete get(s).deliveries[id]; }
function deliveryGift(s, id, now) { const d = get(s).deliveries[id]; requireRule(d?.status === 'READY', 'DELIVERY_NOT_READY'); d.status = 'CLAIMED'; d.completed = (d.completed ?? 0) + 1; d.lastClaimMs = now; delete d.prior; return d.offer.reward; }
function enroll(s, id) { const c = (0, exports.campaignById)(id); requireRule(c, 'INVALID_CAMPAIGN'); requireRule(s.buildings.CASTLE >= c.castle, 'CAMPAIGN_LOCKED'); const state = mutable(s); requireRule(!state.enrollments[id], 'CAMPAIGN_ALREADY_STARTED'); state.enrollments[id] = { campaign: structuredClone(c), baseline: counter(s, c.counter), claimed: [] }; }
function campaignGift(s, id, tier) { const e = get(s).enrollments[id]; requireRule(e, 'CAMPAIGN_NOT_STARTED'); const m = e.campaign.milestones[tier - 1]; requireRule(m, 'INVALID_TIER'); requireRule(!e.claimed.includes(tier), 'ALREADY_CLAIMED'); requireRule(tier === 1 || e.claimed.includes(tier - 1), 'CAMPAIGN_PREVIOUS_REQUIRED'); requireRule(counter(s, e.campaign.counter) - e.baseline >= m.target, 'CAMPAIGN_NOT_READY'); e.claimed.push(tier); return m.reward; }
function civicView(s, now) { const c = get(s); return { deliveryLimit: limit(s), activeDeliveries: activeCount(s), offers: [...exports.OFFERS, ...Object.values(c.deliveries).map(d => d.offer).filter(o => !(0, exports.offerById)(o.id))].map(o => { const d = c.deliveries[o.id], offer = d?.offer ?? o; const job = d && s.jobs.find(j => j.id === d.jobId && j.kind === 'CIVIC_DELIVERY'); const nextAt = d?.status === 'CLAIMED' && offer.repeatMs ? (d.lastClaimMs ?? 0) + offer.repeatMs : 0; const open = !d || (d.status === 'CLAIMED' && !!offer.repeatMs && now >= nextAt); const blockers = []; if (!open)
        blockers.push(d?.status === 'CLAIMED' && offer.repeatMs ? 'COOLDOWN' : 'NOT_OPEN'); if (s.buildings.CASTLE < o.castle)
        blockers.push('CASTLE'); if (o.previous && c.deliveries[o.previous]?.status !== 'CLAIMED')
        blockers.push('PREVIOUS'); if (activeCount(s) >= limit(s))
        blockers.push('QUEUE'); for (const k of ['wheat', 'iron', 'gold'])
        if (s.resources[k] < o.cost[k])
            blockers.push(k); return { ...offer, effectiveDurationMs: job ? job.endsAtMs - job.startsAtMs : (0, heritage_1.deliveryDuration)(s, offer.durationMs), blockers, affordable: ['wheat', 'iron', 'gold'].every(k => s.resources[k] >= o.cost[k]), status: open ? 'OPEN' : d?.status === 'CLAIMED' && offer.repeatMs ? 'COOLDOWN' : d?.status ?? 'OPEN', completed: d?.completed ?? (d?.status === 'CLAIMED' ? 1 : 0), nextAtMs: nextAt, eligible: open && s.buildings.CASTLE >= o.castle && (!o.previous || c.deliveries[o.previous]?.status === 'CLAIMED') && activeCount(s) < limit(s), endsAtMs: job?.endsAtMs ?? 0 }; }), campaigns: [...exports.CAMPAIGNS, ...Object.values(c.enrollments).map(e => e.campaign).filter(o => !(0, exports.campaignById)(o.id))].map(catalog => { const e = c.enrollments[catalog.id], campaign = e?.campaign ?? catalog; const progress = e ? Math.max(0, counter(s, campaign.counter) - e.baseline) : 0; return { ...campaign, started: !!e, eligible: !e && s.buildings.CASTLE >= campaign.castle, progress, milestones: campaign.milestones.map((m, i) => ({ ...m, tier: i + 1, claimed: !!e?.claimed.includes(i + 1), ready: !!e && !e.claimed.includes(i + 1) && (i === 0 || e.claimed.includes(i)) && progress >= m.target })) }; }) }; }
// Archive accepted definitions independently of the active offer list. Future versions must
// retain the old definitions rather than replacing them. These are snapshots, never client data.
const archivedOffers = structuredClone(exports.OFFERS);
const archivedCampaigns = structuredClone(exports.CAMPAIGNS);
// Validate the V1 catalog snapshots and their accounting links without rewriting legacy saves.
// Future versions must register an archived definition before accepting their persisted records.
const civicMap = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const civicInt = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
function sameCatalog(a, b) {
    if (a === b)
        return true;
    if (Array.isArray(a) || Array.isArray(b))
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameCatalog(v, b[i]));
    if (!civicMap(a) || !civicMap(b))
        return false;
    return Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(k => Object.hasOwn(a, k) && sameCatalog(a[k], b[k]));
}
function checkCivic(s) {
    const c = s.civic, jobs = s.jobs.filter(j => j.kind === 'CIVIC_DELIVERY'), ids = new Set();
    const need = (ok) => { if (!ok)
        throw Error('CIVIC_INTEGRITY'); };
    if (c === undefined) {
        need(jobs.length === 0);
        return;
    }
    requireRule(civicMap(c) && Object.keys(c).length === 2 && civicMap(c.deliveries) && civicMap(c.enrollments), 'CIVIC_INTEGRITY');
    need(Object.keys(c.deliveries).length <= archivedOffers.length && Object.keys(c.enrollments).length <= archivedCampaigns.length);
    let active = 0;
    for (const [id, d] of Object.entries(c.deliveries)) {
        const o = archivedOffers.find(x => x.id === id && x.version === d?.offer?.version);
        requireRule(o && civicMap(d) && sameCatalog(d.offer, o) && typeof d.jobId === 'string' && d.jobId.length > 0 && d.jobId.length <= 128 && !ids.has(d.jobId) && ['ACTIVE', 'READY', 'CLAIMED'].includes(d.status), 'CIVIC_INTEGRITY');
        ids.add(d.jobId);
        need(s.buildings.CASTLE >= o.castle && (!o.previous || c.deliveries[o.previous]?.status === 'CLAIMED'));
        const completed = d.completed ?? (d.status === 'CLAIMED' ? 1 : 0);
        need(civicInt(completed, 0, o.repeatMs ? Number.MAX_SAFE_INTEGER : 1));
        const job = jobs.find(j => j.id === d.jobId);
        if (d.status === 'ACTIVE') {
            active++;
            requireRule(job && job.target === id && job.amount === 1 && sameCatalog(job.cost, o.cost), 'CIVIC_INTEGRITY');
            const ms = job.endsAtMs - job.startsAtMs;
            need(ms >= (0, heritage_1.deliveryDuration)(s, o.durationMs) && ms <= o.durationMs && ms % 1000 === 0);
        }
        else
            need(!job);
        if (d.status === 'CLAIMED') {
            need(completed >= 1 && d.prior === undefined && (d.lastClaimMs === undefined || civicInt(d.lastClaimMs)));
        }
        else {
            need(d.lastClaimMs === undefined);
            if (d.prior) {
                const prior = d.prior;
                need(!!o.repeatMs && sameCatalog(prior.offer, o) && typeof prior.jobId === 'string' && prior.jobId.length > 0 && prior.jobId !== d.jobId && civicInt(prior.completed, 1) && prior.completed === completed && civicInt(prior.lastClaimMs));
                if (job)
                    need(job.startsAtMs >= prior.lastClaimMs + o.repeatMs);
            }
            else
                need(completed === 0);
        }
        // Logs are bounded: a retained completion must correspond, but older legitimate mail can outlive logs.
        const log = s.completionLog.find(j => j.id === d.jobId);
        if (log)
            need(d.status !== 'ACTIVE' && log.kind === 'CIVIC_DELIVERY' && log.target === id && (d.lastClaimMs === undefined || d.lastClaimMs >= log.atMs));
    }
    need(active === jobs.length && active <= limit(s));
    for (const j of jobs)
        need(c.deliveries[j.target]?.jobId === j.id && c.deliveries[j.target].status === 'ACTIVE');
    for (const [id, e] of Object.entries(c.enrollments)) {
        const campaign = archivedCampaigns.find(x => x.id === id && x.version === e?.campaign?.version);
        requireRule(campaign && civicMap(e) && sameCatalog(e.campaign, campaign) && s.buildings.CASTLE >= campaign.castle && civicInt(e.baseline, 0, counter(s, campaign.counter)) && Array.isArray(e.claimed) && e.claimed.length <= campaign.milestones.length, 'CIVIC_INTEGRITY');
        for (const [i, tier] of e.claimed.entries())
            need(tier === i + 1 && counter(s, campaign.counter) - e.baseline >= campaign.milestones[i].target);
    }
}

},
"./combatDoctrine":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fortificationCondition = exports.fortificationDamage = exports.fortificationLevel = exports.doctrineOf = exports.validDoctrine = exports.FORTIFICATION_RULES = exports.DOCTRINES = void 0;
exports.doctrineCatalog = doctrineCatalog;
exports.doctrineTerms = doctrineTerms;
exports.fortificationTerms = fortificationTerms;
exports.wearFortification = wearFortification;
exports.checkFortWear = checkFortWear;
exports.repairTerms = repairTerms;
exports.repairQuote = repairQuote;
exports.finishRepair = finishRepair;
exports.doctrineBusy = doctrineBusy;
exports.fortificationQuote = fortificationQuote;
exports.checkDoctrineState = checkDoctrineState;
exports.checkScoreBreakdown = checkScoreBreakdown;
exports.sameScoreBreakdown = sameScoreBreakdown;
exports.DOCTRINES = ['BALANCED', 'INFANTRY_GUARD', 'CAVALRY_WING', 'ARCHER_RANK', 'COMBINED_ARMS', 'ADAPTIVE'];
exports.FORTIFICATION_RULES = { max: 10, castleBase: 5, castleStep: 2, campBase: 2, campStep: 1, wallPercentPerLevel: 12, garrisonPercentPerLevel: 2, conditionMax: 10000, cityVictoryWear: 600, cityDefeatWear: 2000, rallyVictoryWear: 1000, rallyDefeatWear: 2800 };
const validDoctrine = (d) => exports.DOCTRINES.includes(d);
exports.validDoctrine = validDoctrine;
const doctrineOf = (s, slot) => s.warDoctrines?.[String(slot)] ?? 'BALANCED';
exports.doctrineOf = doctrineOf;
const fortificationLevel = (s) => s.fortificationLevel ?? 0;
exports.fortificationLevel = fortificationLevel;
const total = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const favored = {
    INFANTRY_GUARD: { type: 'INFANTRY', attack: 8, defense: 20 },
    CAVALRY_WING: { type: 'CAVALRY', attack: 20, defense: 6 },
    ARCHER_RANK: { type: 'ARCHER', attack: 16, defense: 12 }
};
function doctrineCatalog() { return exports.DOCTRINES.map(doctrine => ({ doctrine, focus: favored[doctrine]?.type ?? null, attackMax: favored[doctrine]?.attack ?? (doctrine === 'COMBINED_ARMS' ? 15 : 0), defenseMax: favored[doctrine]?.defense ?? (doctrine === 'COMBINED_ARMS' ? 18 : 0), matchup: doctrine === 'ADAPTIVE' })); }
function doctrineTerms(doctrine, rows) {
    const counts = { INFANTRY: 0, CAVALRY: 0, ARCHER: 0 };
    for (const r of rows)
        if (Object.hasOwn(counts, r.type))
            counts[r.type] += r.count;
    const count = Object.values(counts).reduce((a, b) => a + b, 0);
    // Combined arms requires real units of all three classes; token units give no meaningful bonus.
    const coverage = count ? Math.floor(100 * Math.min(...Object.values(counts)) / count) : 0;
    const focus = favored[doctrine];
    let attackBonus = 0, defenseBonus = 0, attackPercent = 0, defensePercent = 0;
    if (focus) {
        const selected = rows.filter(r => r.type === focus.type);
        attackPercent = focus.attack;
        defensePercent = focus.defense;
        attackBonus = Math.floor(total(selected, 'attack') * attackPercent / 100);
        defenseBonus = Math.floor(total(selected, 'defense') * defensePercent / 100);
    }
    else if (doctrine === 'COMBINED_ARMS') {
        attackPercent = Math.min(15, Math.floor(coverage * 15 / 30));
        defensePercent = Math.min(18, Math.floor(coverage * 18 / 30));
        attackBonus = Math.floor(total(rows, 'attack') * attackPercent / 100);
        defenseBonus = Math.floor(total(rows, 'defense') * defensePercent / 100);
    }
    return { doctrine, counts, coverage, attackPercent, defensePercent, attackBonus, defenseBonus };
}
const fortificationDamage = (s) => s.fortificationDamage ?? 0;
exports.fortificationDamage = fortificationDamage;
const fortificationCondition = (s) => exports.FORTIFICATION_RULES.conditionMax - (0, exports.fortificationDamage)(s);
exports.fortificationCondition = fortificationCondition;
function fortificationTerms(level, walls, fieldDefense, condition = 10000) {
    return { level, condition, wallBonus: Math.floor(walls * level * exports.FORTIFICATION_RULES.wallPercentPerLevel * condition / 1000000), garrisonBonus: Math.floor(fieldDefense * level * exports.FORTIFICATION_RULES.garrisonPercentPerLevel * condition / 1000000) };
}
function wearFortification(s, b, kind, defenderWon) {
    if (!b || b.fortificationLevel === 0 || b.fortificationCondition === undefined)
        return undefined; // legacy battles preserve pre-0.5.66 condition
    const expected = kind === 'CITY' ? (defenderWon ? exports.FORTIFICATION_RULES.cityVictoryWear : exports.FORTIFICATION_RULES.cityDefeatWear) : (defenderWon ? exports.FORTIFICATION_RULES.rallyVictoryWear : exports.FORTIFICATION_RULES.rallyDefeatWear);
    const damage = Math.min(b.fortificationCondition, expected), before = (0, exports.fortificationCondition)(s);
    // Repair projects subtract a reserved amount of damage; battle wear is additive and bounded by the original snapshot.
    if (before < b.fortificationCondition || damage > before)
        throw Error('FORTIFICATION_WEAR_INTEGRITY');
    if (damage > 0)
        s.fortificationDamage = (0, exports.fortificationDamage)(s) + damage;
    return { snapshotCondition: b.fortificationCondition, damage, before, after: before - damage };
}
function checkFortWear(w, b, kind, defenderWon) {
    const v = w, expected = kind === 'CITY' ? (defenderWon ? exports.FORTIFICATION_RULES.cityVictoryWear : exports.FORTIFICATION_RULES.cityDefeatWear) : (defenderWon ? exports.FORTIFICATION_RULES.rallyVictoryWear : exports.FORTIFICATION_RULES.rallyDefeatWear);
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== 4 || !b || b.fortificationLevel < 1 || v.snapshotCondition !== b.fortificationCondition || !Number.isSafeInteger(v.before) || v.before < v.snapshotCondition || v.before > 10000 || v.damage !== Math.min(v.snapshotCondition, expected) || v.after !== v.before - v.damage || v.after < 0)
        throw Error('FORTIFICATION_WEAR_INTEGRITY');
}
function repairTerms(level, damage) {
    return { resources: { wheat: Math.ceil(4000 * level ** 2 * damage / 10000), iron: Math.ceil(7000 * level ** 2 * damage / 10000), gold: Math.ceil(1500 * level ** 2 * damage / 10000) }, durationMs: Math.max(60000, Math.ceil(15 * 60000 * level * damage / 10000 / 1000) * 1000) };
}
function repairQuote(s) {
    const level = (0, exports.fortificationLevel)(s), damage = (0, exports.fortificationDamage)(s), q = repairTerms(level, damage), blockers = [];
    if (!level || !damage)
        blockers.push('FORTIFICATION_REPAIR_UNNEEDED');
    if (s.jobs.some(j => ['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind)))
        blockers.push('QUEUE_BUSY');
    if (Object.keys(q.resources).some(k => s.resources[k] < q.resources[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { damage, condition: (0, exports.fortificationCondition)(s), ...q, active: s.jobs.find(j => j.kind === 'FORTIFICATION_REPAIR') ?? null, eligible: !blockers.length, blockers };
}
function finishRepair(s, j) {
    if (j.amount < 1 || j.amount > (0, exports.fortificationDamage)(s))
        throw Error('FORTIFICATION_REPAIR_INTEGRITY');
    s.fortificationDamage = (0, exports.fortificationDamage)(s) - j.amount;
}
function doctrineBusy(s, slot) {
    return [s.standingGarrison, s.cityMarch, ...(s.extraCityMarches ?? []), s.rallyDuty, s.supportDuty, s.landDuty, s.wildlife?.active].some(d => d?.slot === slot);
}
function fortificationQuote(s) {
    const level = (0, exports.fortificationLevel)(s), next = level + 1, active = s.jobs.find(j => j.kind === 'FORTIFICATION') ?? null;
    const castle = exports.FORTIFICATION_RULES.castleBase + next * exports.FORTIFICATION_RULES.castleStep, camp = exports.FORTIFICATION_RULES.campBase + next * exports.FORTIFICATION_RULES.campStep;
    const resources = { wheat: 6000 * next ** 3, iron: 10000 * next ** 3, gold: 3500 * next ** 3 };
    const durationMs = next ** 2 * 30 * 60000;
    const blockers = [];
    if (level >= exports.FORTIFICATION_RULES.max)
        blockers.push('FORTIFICATION_MAX');
    if (s.buildings.CASTLE < castle || s.buildings.ROYAL_CAMP < camp)
        blockers.push('FORTIFICATION_REQUIREMENTS');
    if (s.jobs.some(j => ['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind)))
        blockers.push('QUEUE_BUSY');
    if (Object.keys(resources).some(k => s.resources[k] < resources[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { level, next, castle, camp, resources, durationMs, condition: (0, exports.fortificationCondition)(s), repair: repairQuote(s), power: level ** 2 * 90, nextPower: Math.min(exports.FORTIFICATION_RULES.max, next) ** 2 * 90, active, eligible: !blockers.length, blockers };
}
function checkDoctrineState(s) {
    const level = (0, exports.fortificationLevel)(s), damage = (0, exports.fortificationDamage)(s);
    if (!Number.isSafeInteger(damage) || damage < 0 || damage > 10000 || s.fortificationDamage === null || level === 0 && damage !== 0)
        throw Error('FORTIFICATION_DAMAGE_INTEGRITY');
    if (s.fortificationLevel === null || !Number.isSafeInteger(level) || level < 0 || level > exports.FORTIFICATION_RULES.max || level > 0 && (s.buildings.CASTLE < exports.FORTIFICATION_RULES.castleBase + level * exports.FORTIFICATION_RULES.castleStep || s.buildings.ROYAL_CAMP < exports.FORTIFICATION_RULES.campBase + level * exports.FORTIFICATION_RULES.campStep))
        throw Error('FORTIFICATION_INTEGRITY');
    if (s.warDoctrines !== undefined && (!s.warDoctrines || typeof s.warDoctrines !== 'object' || Array.isArray(s.warDoctrines) || Object.entries(s.warDoctrines).some(([slot, d]) => !['1', '2', '3'].includes(slot) || !(0, exports.validDoctrine)(d))))
        throw Error('DOCTRINE_INTEGRITY');
    const jobs = s.jobs.filter(j => j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR');
    if (jobs.length > 1 || jobs.length && s.jobs.some(j => j.kind === 'BUILD' || j.kind === 'HAZM'))
        throw Error('FORTIFICATION_QUEUE_INTEGRITY');
    if (jobs.length) {
        const j = jobs[0];
        if (j.kind === 'FORTIFICATION_REPAIR') {
            const q = repairTerms(level, j.amount);
            if (!level || j.target !== 'WALLS' || !Number.isSafeInteger(j.amount) || j.amount < 1 || j.amount > damage || j.source !== undefined || Object.entries(q.resources).some(([k, v]) => j.cost[k] !== v) || j.endsAtMs - j.startsAtMs > q.durationMs || j.endsAtMs < j.startsAtMs)
                throw Error('FORTIFICATION_REPAIR_INTEGRITY');
        }
        else {
            const q = fortificationQuote(s);
            if (j.target !== 'WALLS' || j.amount !== 1 || j.source !== undefined || level >= exports.FORTIFICATION_RULES.max || s.buildings.CASTLE < q.castle || s.buildings.ROYAL_CAMP < q.camp || Object.entries(q.resources).some(([k, v]) => j.cost[k] !== v) || j.endsAtMs - j.startsAtMs > q.durationMs || j.endsAtMs < j.startsAtMs)
                throw Error('FORTIFICATION_JOB_INTEGRITY');
        }
    }
}
function checkScoreBreakdown(b, score, mode, allowHostSupport = false) {
    const x = b;
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== (x.fortificationCondition === undefined ? 9 : 10) || x.mode !== mode || !(0, exports.validDoctrine)(x.doctrine))
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    for (const k of ['base', 'doctrineBonus', 'walls', 'fortificationLevel', 'fortificationBonus', 'scalePercent', 'score'])
        if (!Number.isSafeInteger(x[k]) || x[k] < 0)
            throw Error('DOCTRINE_SCORE_INTEGRITY');
    if (x.fortificationCondition !== undefined && (!Number.isSafeInteger(x.fortificationCondition) || x.fortificationCondition < 0 || x.fortificationCondition > 10000 || ['ATTACK', 'SUPPORT'].includes(mode)))
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    if (x.fortificationLevel > 10 || ['BALANCED', 'ADAPTIVE'].includes(x.doctrine) && x.doctrineBonus !== 0 || x.doctrineBonus > Math.floor(x.base * 20 / 100) || x.scalePercent !== (mode === 'SUPPORT' ? 80 : mode === 'RALLY_DEFENSE' ? 160 : 100) || (['ATTACK', 'SUPPORT'].includes(mode) && (x.walls !== 0 || x.fortificationLevel !== 0 || x.fortificationBonus !== 0)) || x.fortificationLevel === 0 && x.fortificationBonus !== 0)
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    if ((mode === 'CITY_DEFENSE' || mode === 'RALLY_DEFENSE') && x.fortificationBonus !== fortificationTerms(x.fortificationLevel, x.walls, x.base + x.doctrineBonus, x.fortificationCondition ?? 10000).wallBonus + fortificationTerms(x.fortificationLevel, x.walls, x.base + x.doctrineBonus, x.fortificationCondition ?? 10000).garrisonBonus)
        throw Error('DOCTRINE_SCORE_INTEGRITY');
    if (x.score !== Math.max(mode === 'SUPPORT' ? 1 : 0, Math.floor((x.base + x.doctrineBonus + x.walls + x.fortificationBonus) * x.scalePercent / 100)) || (allowHostSupport ? x.score > score : x.score !== score))
        throw Error('DOCTRINE_SCORE_INTEGRITY');
}
function sameScoreBreakdown(a, b) {
    if (!a || !b)
        return a === b;
    return Object.keys(a).every(k => a[k] === b[k]) && Object.keys(a).length === Object.keys(b).length;
}

},
"./commerce":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMMERCE = void 0;
// Catalog only: no payment or entitlement action is exposed. Prices are draft USD cents.
const catalog_1 = require("./catalog");
const itemCategory = (k) => k.startsWith('SPEED_') ? 'speedups' : k.startsWith('VIP_') || k.startsWith('SHIELD_') ? 'royal' : k.endsWith('XP_BOOK') ? 'heroes' : 'materials';
const draftPrice = (k) => k === 'VIP_30D' ? 999 : k.endsWith('_7D') ? 499 : k.endsWith('_3D') || k === 'SPEED_8H' ? 299 : k.endsWith('_24H') || k === 'SPEED_2H' ? 199 : 99;
const individual = Object.keys(catalog_1.ITEMS).map(raw => { const k = raw; return { id: 'btt_item_' + k.toLowerCase(), category: itemCategory(k), ar: '', en: '', priceCents: draftPrice(k), items: { [k]: 1 } }; });
const products = [...individual,
    { id: 'btt_supply_wheat', category: 'resources', ar: 'حمولة القمح', en: 'Wheat shipment', priceCents: 99, resources: { wheat: 10000, iron: 0, gold: 0 } },
    { id: 'btt_supply_iron', category: 'resources', ar: 'حمولة الحديد', en: 'Iron shipment', priceCents: 99, resources: { wheat: 0, iron: 10000, gold: 0 } },
    { id: 'btt_supply_gold', category: 'resources', ar: 'حمولة الذهب', en: 'Gold shipment', priceCents: 99, resources: { wheat: 0, iron: 0, gold: 5000 } },
    { id: 'btt_pack_foundation', category: 'packs', ar: 'حزمة المعمار', en: 'Builder pack', priceCents: 499, items: { SPEED_BUILD_15M: 4, DEVELOPMENT_MEDAL: 2 }, resources: { wheat: 5000, iron: 5000, gold: 1000 } },
    { id: 'btt_pack_academy', category: 'packs', ar: 'حزمة دار الحكمة', en: 'Academy pack', priceCents: 499, items: { SPEED_RESEARCH_15M: 4, XP_BOOK: 4, HERO_XP_BOOK: 4 } },
    { id: 'btt_pack_artisan', category: 'packs', ar: 'حزمة الحرفيين', en: 'Artisan pack', priceCents: 499, items: { FORGE_MATERIAL: 5, REFINE_MATERIAL: 5 } },
    { id: 'btt_pack_royal', category: 'packs', ar: 'حزمة الضيافة الملكية', en: 'Royal hospitality', priceCents: 499, items: { VIP_24H: 1, SHIELD_24H: 1, SPEED_15M: 4 } },
    ...Object.keys(catalog_1.SKINS).filter(k => k !== 'DEFAULT').map(k => ({ id: 'btt_skin_' + k.toLowerCase(), category: 'skins', ar: '', en: '', priceCents: 499, skin: k }))];
exports.COMMERCE = { version: 1, currency: 'USD', mode: 'CATALOG_PREVIEW_ONLY', products, resourceAdOffers: [{ id: 'ad_wheat', resource: 'wheat', amount: 500 }, { id: 'ad_iron', resource: 'iron', amount: 500 }, { id: 'ad_gold', resource: 'gold', amount: 200 }], adsEnabled: false, purchasesEnabled: false };

},
"./compensations":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validUid = exports.validOperator = exports.campaignId = exports.REASONS = exports.COMPENSATION_ITEMS = exports.COMPENSATION_RULES = void 0;
exports.checkReward = checkReward;
exports.checkCampaignSpec = checkCampaignSpec;
exports.newDraft = newDraft;
exports.checkCampaign = checkCampaign;
exports.campaignDigest = campaignDigest;
exports.approveCampaign = approveCampaign;
exports.revokeCampaign = revokeCampaign;
exports.campaignPhase = campaignPhase;
exports.checkActiveCampaigns = checkActiveCampaigns;
exports.activeAfter = activeAfter;
exports.eligibility = eligibility;
exports.receiptOf = receiptOf;
exports.checkReceipt = checkReceipt;
exports.checkAuditReceipt = checkAuditReceipt;
exports.checkClaimHistory = checkClaimHistory;
exports.appendClaim = appendClaim;
exports.publicCampaign = publicCampaign;
// Virtual game compensation only. The player never supplies a reward, audience or amount.
const catalog_1 = require("./catalog");
const kingdoms_1 = require("./kingdoms");
const node_crypto_1 = require("node:crypto");
exports.COMPENSATION_RULES = { maxActive: 16, maxDurationMs: 14 * 86400000, maxDelayMs: 7 * 86400000, maxResource: 1_000_000, maxResources: 2_000_000, maxItems: 50, historyLimit: 32 };
exports.COMPENSATION_ITEMS = Object.keys(catalog_1.ITEMS).filter(k => k.startsWith('SPEED_') || k.startsWith('SHIELD_') || ['XP_BOOK', 'HERO_XP_BOOK', 'FORGE_MATERIAL', 'REFINE_MATERIAL'].includes(k));
exports.REASONS = ['MAINTENANCE', 'SERVICE_INTERRUPTION', 'CORRECTION', 'KINGDOM_CELEBRATION'];
const fail = (code = 'INTEGRITY') => { throw Error('COMPENSATION_' + code); };
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const int = (v, lo = 0, hi = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi;
const campaignId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(v) && !/^__.*__$/.test(v);
exports.campaignId = campaignId;
const validOperator = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{3,64}$/.test(v) && !/^__.*__$/.test(v);
exports.validOperator = validOperator;
const validUid = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !/[\/\u0000-\u001f\u007f]/.test(v) && v !== '.' && v !== '..' && !/^__.*__$/.test(v);
exports.validUid = validUid;
const scopeValid = (v) => v === 'PLAYER' || v === 'KINGDOM' || v === 'ALL';
const reasonValid = (v) => exports.REASONS.includes(v);
const hash = (v) => (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(v)).digest('hex');
function checkReward(raw) {
    const r = raw;
    if (!exact(r, ['resources', 'items']) || !exact(r.resources, ['wheat', 'iron', 'gold']) || !Object.values(r.resources).every(v => int(v, 0, exports.COMPENSATION_RULES.maxResource)) || Object.values(r.resources).reduce((n, v) => n + v, 0) > exports.COMPENSATION_RULES.maxResources || !map(r.items))
        return fail();
    const entries = Object.entries(r.items);
    if (entries.some(([k, v]) => !exports.COMPENSATION_ITEMS.includes(k) || !int(v, 1, exports.COMPENSATION_RULES.maxItems)) || entries.reduce((n, [, v]) => n + v, 0) > exports.COMPENSATION_RULES.maxItems || Object.values(r.resources).every(v => !v) && entries.length === 0)
        return fail();
    return { resources: { wheat: r.resources.wheat, iron: r.resources.iron, gold: r.resources.gold }, items: Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))) };
}
function checkCampaignSpec(raw) {
    const s = raw;
    if (!exact(s, ['scope', 'realm', 'targetUid', 'reason', 'reward', 'delayMs', 'durationMs']) || !scopeValid(s.scope) || !reasonValid(s.reason) || !int(s.delayMs, 0, exports.COMPENSATION_RULES.maxDelayMs) || !int(s.durationMs, 60000, exports.COMPENSATION_RULES.maxDurationMs))
        return fail('INVALID_SPEC');
    if (s.scope === 'PLAYER' ? (!(0, exports.validUid)(s.targetUid) || s.realm !== null) : s.scope === 'KINGDOM' ? (!(0, kingdoms_1.validKingdom)(s.realm) || s.targetUid !== null) : (s.realm !== null || s.targetUid !== null))
        return fail('INVALID_SPEC');
    let reward;
    try {
        reward = checkReward(s.reward);
    }
    catch {
        return fail('INVALID_SPEC');
    }
    return { scope: s.scope, realm: s.realm, targetUid: s.targetUid, reason: s.reason, reward, delayMs: s.delayMs, durationMs: s.durationMs };
}
function newDraft(id, spec, actor, now) {
    if (!(0, exports.campaignId)(id) || !(0, exports.validOperator)(actor) || !int(now))
        return fail('INVALID_SPEC');
    return { version: 1, id, spec: checkCampaignSpec(spec), createdBy: actor, createdAtMs: now, approvedBy: null, approvedAtMs: null, startsAtMs: null, endsAtMs: null, revokedBy: null, revokedAtMs: null, revision: 0 };
}
function checkCampaign(raw, id) {
    const c = raw;
    if (!exact(c, ['version', 'id', 'spec', 'createdBy', 'createdAtMs', 'approvedBy', 'approvedAtMs', 'startsAtMs', 'endsAtMs', 'revokedBy', 'revokedAtMs', 'revision']) || c.version !== 1 || c.id !== id || !(0, exports.campaignId)(id) || !(0, exports.validOperator)(c.createdBy) || !int(c.createdAtMs) || !int(c.revision, 0, 2))
        return fail();
    let spec;
    try {
        spec = checkCampaignSpec(c.spec);
    }
    catch {
        return fail();
    }
    const approved = c.approvedBy !== null;
    if (approved ? (!(0, exports.validOperator)(c.approvedBy) || c.approvedBy === c.createdBy || !int(c.approvedAtMs, c.createdAtMs) || c.startsAtMs !== c.approvedAtMs + spec.delayMs || c.endsAtMs !== c.startsAtMs + spec.durationMs || !int(c.endsAtMs)) : (c.approvedAtMs !== null || c.startsAtMs !== null || c.endsAtMs !== null))
        return fail();
    const revoked = c.revokedBy !== null;
    if (revoked ? (!(0, exports.validOperator)(c.revokedBy) || !int(c.revokedAtMs, c.approvedAtMs ?? c.createdAtMs)) : (c.revokedAtMs !== null))
        return fail();
    if (c.revision !== Number(approved) + Number(revoked))
        return fail();
    return { ...c, spec };
}
function campaignDigest(c) { return hash([c.id, c.spec, c.createdBy, c.createdAtMs, c.approvedBy, c.approvedAtMs, c.startsAtMs, c.endsAtMs]); }
function approveCampaign(c, actor, now) {
    if (!(0, exports.validOperator)(actor) || actor === c.createdBy)
        return fail('SEPARATION_REQUIRED');
    if (c.revokedBy !== null)
        return fail('REVOKED');
    if (c.approvedBy !== null) {
        if (c.approvedBy !== actor)
            return fail('ALREADY_APPROVED');
        return c;
    }
    if (!int(now, c.createdAtMs) || !int(now + c.spec.delayMs + c.spec.durationMs))
        return fail();
    return { ...c, approvedBy: actor, approvedAtMs: now, startsAtMs: now + c.spec.delayMs, endsAtMs: now + c.spec.delayMs + c.spec.durationMs, revision: 1 };
}
function revokeCampaign(c, actor, now) {
    if (!(0, exports.validOperator)(actor) || !int(now, c.approvedAtMs ?? c.createdAtMs))
        return fail();
    if (c.revokedBy !== null) {
        if (c.revokedBy !== actor)
            return fail('ALREADY_REVOKED');
        return c;
    }
    return { ...c, revokedBy: actor, revokedAtMs: now, revision: c.revision + 1 };
}
function campaignPhase(c, now) { return c.revokedBy !== null ? 'REVOKED' : c.approvedAtMs === null ? 'DRAFT' : now < c.startsAtMs ? 'SCHEDULED' : now >= c.endsAtMs ? 'EXPIRED' : 'OPEN'; }
function checkActiveCampaigns(raw) {
    if (raw === undefined)
        return { version: 1, ids: [] };
    const a = raw;
    if (!exact(a, ['version', 'ids']) || a.version !== 1 || !Array.isArray(a.ids) || a.ids.length > exports.COMPENSATION_RULES.maxActive || a.ids.some(x => !exact(x, ['id', 'endsAtMs']) || !(0, exports.campaignId)(x.id) || !int(x.endsAtMs)) || new Set(a.ids.map(x => x.id)).size !== a.ids.length)
        return fail();
    return a;
}
function activeAfter(a, c, now) {
    const ids = a.ids.filter(x => x.endsAtMs > now && x.id !== c.id);
    if (c.approvedBy !== null && c.revokedBy === null && c.endsAtMs > now)
        ids.push({ id: c.id, endsAtMs: c.endsAtMs });
    if (ids.length > exports.COMPENSATION_RULES.maxActive)
        return fail('CAPACITY');
    return { version: 1, ids: ids.sort((a, b) => a.id.localeCompare(b.id)) };
}
// Only one free inter-kingdom transfer currently exists. Its archived from-realm is
// necessary when a player moves after the approval cutoff. Future multi-transfer
// support must replace this helper with a verified interval history.
function eligibility(c, uid, s, formerRealm) {
    if (c.approvedAtMs === null)
        return false;
    if (c.spec.scope === 'PLAYER')
        return c.spec.targetUid === uid;
    const k = s.kingdom;
    if (!k || k.assignedAtMs > c.approvedAtMs)
        return false;
    if (c.spec.scope === 'ALL')
        return true;
    if (k.lastTransferAtMs !== null && k.lastTransferAtMs > c.approvedAtMs) {
        if (!formerRealm)
            return fail('RESIDENCE_HISTORY');
        return formerRealm === c.spec.realm;
    }
    return k.id === c.spec.realm;
}
function receiptOf(c, uid, now, acceptedRevision) {
    if (campaignPhase(c, now) !== 'OPEN' || !(0, exports.validUid)(uid) || !int(acceptedRevision, 1))
        return fail();
    return { version: 1, id: hash(['compensation-receipt-v1', c.id, uid]), campaignId: c.id, claimedAtMs: now, acceptedRevision, scope: c.spec.scope, reason: c.spec.reason, reward: c.spec.reward, campaignDigest: campaignDigest(c) };
}
function checkReceipt(raw, uid, c, revision) {
    const r = checkHistoryReceipt(raw, uid);
    if (r.campaignId !== c.id || r.scope !== c.spec.scope || r.reason !== c.spec.reason || r.campaignDigest !== campaignDigest(c) || JSON.stringify(r.reward) !== JSON.stringify(c.spec.reward) || r.acceptedRevision > revision || c.approvedAtMs === null || r.claimedAtMs < c.startsAtMs || r.claimedAtMs >= c.endsAtMs || c.revokedAtMs !== null && r.claimedAtMs > c.revokedAtMs)
        return fail();
    return r;
}
function checkHistoryReceipt(raw, uid) {
    const r = raw;
    if (!exact(r, ['version', 'id', 'campaignId', 'claimedAtMs', 'acceptedRevision', 'scope', 'reason', 'reward', 'campaignDigest']) || r.version !== 1 || !(0, exports.campaignId)(r.campaignId) || r.id !== hash(['compensation-receipt-v1', r.campaignId, uid]) || !int(r.claimedAtMs) || !int(r.acceptedRevision, 1) || !scopeValid(r.scope) || !reasonValid(r.reason) || typeof r.campaignDigest !== 'string' || !/^[a-f0-9]{64}$/.test(r.campaignDigest))
        return fail();
    return { version: 1, id: r.id, campaignId: r.campaignId, claimedAtMs: r.claimedAtMs, acceptedRevision: r.acceptedRevision, scope: r.scope, reason: r.reason, reward: checkReward(r.reward), campaignDigest: r.campaignDigest };
}
function checkAuditReceipt(raw, id, c) {
    const r = raw;
    if (!exact(r, ['version', 'id', 'campaignId', 'claimedAtMs', 'acceptedRevision', 'scope', 'reason', 'reward', 'campaignDigest']) || r.version !== 1 || typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || r.id !== id || r.campaignId !== c.id || r.scope !== c.spec.scope || r.reason !== c.spec.reason || r.campaignDigest !== campaignDigest(c) || !int(r.acceptedRevision, 1) || !int(r.claimedAtMs) || c.approvedAtMs === null || r.claimedAtMs < c.startsAtMs || r.claimedAtMs >= c.endsAtMs || c.revokedAtMs !== null && r.claimedAtMs > c.revokedAtMs || JSON.stringify(checkReward(r.reward)) !== JSON.stringify(c.spec.reward))
        return fail();
    return { ...r, reward: c.spec.reward };
}
function checkClaimHistory(raw, uid) {
    if (raw === undefined)
        return { version: 1, receipts: [] };
    const h = raw;
    if (!exact(h, ['version', 'receipts']) || h.version !== 1 || !Array.isArray(h.receipts) || h.receipts.length > exports.COMPENSATION_RULES.historyLimit)
        return fail();
    const receipts = h.receipts.map(r => checkHistoryReceipt(r, uid));
    if (new Set(receipts.map(r => r.campaignId)).size !== receipts.length || receipts.some((r, i) => i > 0 && (r.claimedAtMs < receipts[i - 1].claimedAtMs || r.acceptedRevision <= receipts[i - 1].acceptedRevision)))
        return fail();
    return { version: 1, receipts };
}
function appendClaim(h, r, uid) {
    if (h.receipts.some(x => x.campaignId === r.campaignId))
        return fail();
    return checkClaimHistory({ version: 1, receipts: [...h.receipts, r].slice(-exports.COMPENSATION_RULES.historyLimit) }, uid);
}
function publicCampaign(c, now, claimed) {
    return { id: c.id, scope: c.spec.scope, reason: c.spec.reason, reward: c.spec.reward, startsAtMs: c.startsAtMs, endsAtMs: c.endsAtMs, phase: claimed ? 'CLAIMED' : campaignPhase(c, now) };
}

},
"./contentCalendar":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HORIZON_MS = exports.DRAFT_TTL_MS = exports.NOTICE_MS = void 0;
exports.planCalendar = planCalendar;
exports.newCalendarDraft = newCalendarDraft;
exports.readCalendarDraft = readCalendarDraft;
exports.publishCalendar = publishCalendar;
exports.readPublication = readPublication;
// Reviewed, bounded event-calendar changes. Existing open/near-term windows are frozen.
const occasions_1 = require("./occasions");
const compensations_1 = require("./compensations");
const kingdoms_1 = require("./kingdoms");
exports.NOTICE_MS = 24 * 3600_000, exports.DRAFT_TTL_MS = 24 * 3600_000, exports.HORIZON_MS = 180 * exports.NOTICE_MS;
const fail = (code) => { throw Error('CONTENT_' + code); };
const int = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const same = (a, b) => a.revision === b.revision && a.windows.length === b.windows.length && a.windows.every((w, i) => (0, occasions_1.windowId)(w) === (0, occasions_1.windowId)(b.windows[i]));
function future(input, now) {
    if (!Array.isArray(input) || input.length < 1 || input.length > 24 || !int(now) || now > Number.MAX_SAFE_INTEGER - exports.HORIZON_MS)
        return fail('INVALID_SCHEDULE');
    const list = input.map(occasions_1.checkedWindow);
    if (list.some(w => w.startAtMs < now + exports.NOTICE_MS || w.endAtMs > now + exports.HORIZON_MS))
        return fail('NOTICE_OR_HORIZON');
    return (0, occasions_1.checkCalendar)({ version: 1, revision: 1, windows: list }).windows;
}
function planCalendar(previous, requested, expected, now, p) {
    if (!int(expected) || expected !== (previous?.revision ?? 0) || !int(expected + 1))
        return fail('REVISION_CONFLICT');
    const list = future(requested, now), old = previous ? (0, occasions_1.checkCalendar)(previous).windows : (0, occasions_1.defaultCalendar)(now), live = p && p.window.endAtMs > now ? p : undefined;
    if (live && list.some(w => w.startAtMs < live.window.endAtMs && w.endAtMs > live.window.startAtMs))
        return fail('PATRONAGE_PROTECTED');
    const keep = old.filter(w => w.endAtMs > now && (w.startAtMs < now + exports.NOTICE_MS || live && w.startAtMs < live.window.endAtMs && w.endAtMs > live.window.startAtMs));
    return (0, occasions_1.checkCalendar)({ version: 1, revision: expected + 1, windows: [...keep, ...list].sort((a, b) => a.startAtMs - b.startAtMs) });
}
function newCalendarDraft(id, realm, issuer, expected, requested, now, previous, p) {
    if (!(0, compensations_1.campaignId)(id) || !(0, kingdoms_1.validKingdom)(realm) || !(0, compensations_1.validOperator)(issuer))
        return fail('INVALID_DRAFT');
    return { version: 1, id, realm, issuer, createdAtMs: now, expectedRevision: expected, requested: future(requested, now), preview: planCalendar(previous, requested, expected, now, p) };
}
function readCalendarDraft(raw, id, realm) {
    const d = raw;
    if (!exact(d, ['version', 'id', 'realm', 'issuer', 'createdAtMs', 'expectedRevision', 'requested', 'preview']) || d.version !== 1 || d.id !== id || !(0, compensations_1.campaignId)(id) || d.realm !== realm || !(0, kingdoms_1.validKingdom)(realm) || !(0, compensations_1.validOperator)(d.issuer) || !int(d.createdAtMs) || !int(d.expectedRevision))
        return fail('DRAFT_INTEGRITY');
    const r = future(d.requested, d.createdAtMs), preview = (0, occasions_1.checkCalendar)(d.preview);
    if (preview.revision !== d.expectedRevision + 1 || r.some(w => !preview.windows.some(x => (0, occasions_1.windowId)(w) === (0, occasions_1.windowId)(x))))
        return fail('DRAFT_INTEGRITY');
    return d;
}
function publishCalendar(d, reviewer, now, previous, p) {
    if (!(0, compensations_1.validOperator)(reviewer) || reviewer === d.issuer)
        return fail('SEPARATION_REQUIRED');
    if (!int(now) || now < d.createdAtMs || now >= d.createdAtMs + exports.DRAFT_TTL_MS)
        return fail('DRAFT_EXPIRED');
    const calendar = planCalendar(previous, d.requested, d.expectedRevision, now, p);
    // An event crossing the freeze threshold, expiring, or being sponsored after review began
    // invalidates the preview rather than silently changing the reviewed terms.
    if (!same(calendar, d.preview))
        return fail('PREVIEW_CHANGED');
    return { version: 1, draft: d, reviewer, publishedAtMs: now, calendar };
}
function readPublication(raw, id, realm) {
    const p = raw;
    if (!exact(p, ['version', 'draft', 'reviewer', 'publishedAtMs', 'calendar']) || p.version !== 1 || !(0, compensations_1.validOperator)(p.reviewer) || !int(p.publishedAtMs))
        return fail('PUBLICATION_INTEGRITY');
    const d = readCalendarDraft(p.draft, id, realm);
    if (p.reviewer === d.issuer || p.publishedAtMs < d.createdAtMs || p.publishedAtMs >= d.createdAtMs + exports.DRAFT_TTL_MS || !same((0, occasions_1.checkCalendar)(p.calendar), d.preview))
        return fail('PUBLICATION_INTEGRITY');
    return p;
}

},
"./corpsCommand":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commandReports = commandReports;
exports.corpsCommandView = corpsCommandView;
const formations_1 = require("./formations");
const cityMarch_1 = require("./cityMarch");
const rallies_1 = require("./rallies");
const reinforcements_1 = require("./reinforcements");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
const worldFieldMissions_1 = require("./worldFieldMissions");
const count = (u) => Object.values(u).reduce((n, v) => n + v, 0);
const point = (p) => ({ x: p.x, y: p.y });
function position(a, b, ppm) {
    const f = Math.max(0, Math.min(1000000, ppm)) / 1000000;
    return { x: Math.round((a.x + (b.x - a.x) * f) * 1000) / 1000, y: Math.round((a.y + (b.y - a.y) * f) * 1000) / 1000 };
}
const fraction = (now, start, end) => Math.floor(Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start))) * 1000000);
function phase(now, deadline, p) { return now >= deadline ? 'AWAITING' : p; }
function entry(base, wounded = {}) {
    const units = { ...base.units }, unitCount = count(units), pendingWounded = count(wounded);
    if (!Number.isSafeInteger(unitCount) || !Number.isSafeInteger(pendingWounded) || pendingWounded < 0 || pendingWounded > unitCount ||
        Object.entries(units).some(([k, n]) => !Number.isSafeInteger(n) || n <= 0 || !(/^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/).test(k)) ||
        Object.entries(wounded).some(([k, n]) => !Number.isSafeInteger(n) || n < 0 || n > (units[k] ?? 0)))
        throw Error('MILITARY_LEDGER_INTEGRITY');
    if (base.slot === 0 && (base.role !== 'DEFENDER' || base.hero !== 0 || unitCount !== 0) || base.slot !== 0 && (!Number.isInteger(base.slot) || base.slot < 1 || base.slot > 3 || base.hero < 1 || unitCount < 1))
        throw Error('MILITARY_LEDGER_INTEGRITY');
    return { ...base, units, unitCount, pendingWounded };
}
function report(id, kind, atMs, status, opts = {}) {
    return { id, kind, atMs, status, role: 'OWN', unitCount: null, wounded: null, target: null, region: null, detail: null, ...opts };
}
function commandReports(s) {
    const rows = [
        ...(s.cityReports ?? []).map(r => report(r.id, 'CITY', r.atMs, r.outcome, { role: r.role === 'DEFENDER' ? 'DEFENDER' : 'OWN', unitCount: r.units, wounded: r.wounded, target: point(r.to) })),
        ...(s.rallyReports ?? []).map(r => report(r.id, 'RALLY', r.atMs, r.outcome, { role: r.role === 'DEFENDER' ? 'DEFENDER' : 'OWN', unitCount: r.units, wounded: r.wounded, target: point(r.target) })),
        ...(s.supportReports ?? []).map(r => report(r.id, 'SUPPORT', r.atMs, r.outcome, { unitCount: r.count, wounded: r.wounded, target: point(r.to) })),
        ...(s.wildlife?.history ?? []).map(r => report(r.id, 'WILDLIFE', r.atMs, r.status, { target: point(r), detail: String(r.level) })),
        ...(0, frontier_1.frontier)(s).history.map(r => report(r.id, 'FRONTIER', r.atMs, r.status, { wounded: r.wounded, region: r.region, detail: String(r.tier) })),
        ...(0, trials_1.trials)(s).history.map(r => report(r.id, 'TRIAL', r.atMs, r.status, { wounded: r.wounded, detail: r.stage })),
        ...(0, adventures_1.adventureState)(s).mail.map(r => report(r.id, 'JOURNEY', r.atMs, r.claimed ? 'CLAIMED' : 'UNCLAIMED', { detail: r.site }))
    ];
    return rows.sort((a, b) => b.atMs - a.atMs || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id)).slice(0, 24);
}
function corpsCommandView(s, now) {
    const duties = [];
    for (const m of (0, cityMarch_1.marchView)(s, now).activeMarches) {
        const defender = m.role === 'DEFENDER', deadline = m.returnAtMs ?? m.arriveAtMs;
        duties.push(entry({ id: m.id, kind: 'CITY', role: defender ? 'DEFENDER' : 'OWN', slot: m.slot, hero: m.hero, units: m.units,
            startedAtMs: m.departAtMs, deadlineMs: deadline, phase: phase(now, deadline, defender ? 'DEFENDING' : m.returnAtMs !== null ? 'RETURNING' : 'OUTBOUND'),
            target: point(m.to), position: defender ? point(m.to) : position(m.from, m.to, m.movement.progressPpm), region: null }, m.wounded));
    }
    const r = (0, rallies_1.rallyPersonalView)(s, now).active;
    if (r) {
        const defender = r.role === 'DEFENDER', deadline = r.returnAtMs ?? r.arriveAtMs, move = r.movement;
        duties.push(entry({ id: r.id, kind: 'RALLY', role: defender ? 'DEFENDER' : 'OWN', slot: r.slot, hero: r.hero, units: r.units, startedAtMs: r.joinedAtMs,
            deadlineMs: deadline, phase: deadline === null ? 'ASSEMBLY' : phase(now, deadline, defender ? 'DEFENDING' : r.returnAtMs !== null ? 'RETURNING' : 'OUTBOUND'),
            target: point(r.target), position: defender ? point(r.target) : move ? position(r.home, r.target, move.progressPpm) : point(r.home), region: null }, r.wounded));
    }
    const support = (0, reinforcements_1.supportView)(s, now).active;
    if (support) {
        const returning = support.returnAtMs !== null, arrived = now >= support.arriveAtMs;
        const deadline = returning ? support.returnAtMs : arrived ? support.stationUntilMs ?? null : support.arriveAtMs;
        duties.push(entry({ id: support.id, kind: 'SUPPORT', role: 'OWN', slot: support.slot, hero: support.hero, units: support.units,
            startedAtMs: support.departAtMs, deadlineMs: deadline, phase: deadline !== null && now >= deadline ? 'AWAITING' : returning ? 'RETURNING' : arrived ? 'STATIONED' : 'OUTBOUND',
            target: point(support.to), position: position(support.from, support.to, support.movement.progressPpm), region: null }, support.wounded));
    }
    const g = s.standingGarrison;
    if (g)
        duties.push(entry({ id: null, kind: 'GARRISON', role: 'OWN', slot: g.slot, hero: g.hero, units: g.units, startedAtMs: g.assignedAtMs,
            deadlineMs: null, phase: 'STATIONED', target: s.home ? point(s.home) : null, position: s.home ? point(s.home) : null, region: null }));
    for (const f of (0, worldFieldMissions_1.fieldMissionView)(s)) {
        const source = f.kind === 'FRONTIER' ? s.frontier.active : f.kind === 'WILDLIFE' ? s.wildlife.active : s.landDuty;
        const p = (0, worldFieldMissions_1.fieldMissionPhase)(f, now);
        const actual = p === 'OUTBOUND' ? position(f.from, f.target, fraction(now, f.startsAtMs, f.arrivesAtMs)) :
            p === 'RETURNING' ? position(f.target, f.from, fraction(now, f.workEndsAtMs, f.returnAtMs)) : p === 'EXPIRED' && f.kind === 'FRONTIER' ? point(f.from) : point(f.target);
        const deadline = p === 'OUTBOUND' ? f.arrivesAtMs : p === 'WORKING' || p === 'RESERVED' ? f.workEndsAtMs : p === 'RETURNING' ? f.returnAtMs : f.visibleUntilMs;
        duties.push(entry({ id: f.id, kind: f.kind, role: 'OWN', slot: f.slot, hero: source.hero, units: source.units, startedAtMs: f.startsAtMs,
            phase: p === 'EXPIRED' ? 'AWAITING' : p, deadlineMs: deadline, target: point(f.target), position: actual, region: f.kind === 'FRONTIER' ? s.frontier.active.region : null }));
    }
    for (const j of (0, adventures_1.adventureState)(s).active)
        duties.push(entry({ id: j.id, kind: 'JOURNEY', role: 'OWN', slot: j.slot, hero: j.hero, units: j.units,
            startedAtMs: j.startsAtMs, deadlineMs: j.endsAtMs, phase: phase(now, j.endsAtMs, 'WORKING'), target: null, position: null, region: null }));
    const trial = (0, trials_1.trials)(s).active;
    if (trial)
        duties.push(entry({ id: trial.id, kind: 'TRIAL', role: 'OWN', slot: trial.slot, hero: trial.hero, units: trial.units, startedAtMs: trial.startsAtMs,
            deadlineMs: trial.endsAtMs, phase: phase(now, trial.endsAtMs, 'WORKING'), target: null, position: null, region: null }));
    const active = duties.filter(d => d.slot !== 0), slots = new Set(), heroes = new Set();
    for (const d of active) {
        if (slots.has(d.slot) || heroes.has(d.hero))
            throw Error('MILITARY_LEDGER_INTEGRITY');
        slots.add(d.slot);
        heroes.add(d.hero);
    }
    const slotsView = [1, 2, 3].map(slot => {
        const template = (0, formations_1.getFormation)(s, slot), own = active.find(d => d.slot === slot), heroDuty = active.find(d => d.hero === template.hero);
        return { slot, editLocked: !!own, kind: own?.kind ?? null, heroCommittedSlot: heroDuty?.slot ?? null };
    });
    const away = duties.filter(d => d.kind !== 'GARRISON').reduce((n, d) => n + d.unitCount, 0), stationed = duties.filter(d => d.kind === 'GARRISON').reduce((n, d) => n + d.unitCount, 0);
    return { schema: 1, observedAtMs: now, duties: duties.sort((a, b) => a.slot - b.slot || a.kind.localeCompare(b.kind)), slots: slotsView, away, stationed, reports: commandReports(s) };
}

},
"./court":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TITLES = void 0;
exports.courtRewards = courtRewards;
exports.titleView = titleView;
exports.isTitle = isTitle;
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const provinces_1 = require("./provinces");
const season_1 = require("./season");
const charters_1 = require("./charters");
const heritage_1 = require("./heritage");
const civic_1 = require("./civic");
const activities_1 = require("./activities");
const royal_1 = require("./royal");
const rewards_1 = require("./rewards");
const adventures_1 = require("./adventures");
const empty = () => ({ wheat: 0, iron: 0, gold: 0 });
function courtRewards(s, now) {
    const rows = [];
    for (const c of (0, charters_1.charterView)(s).entries)
        if (c.ready)
            rows.push({ id: 'charter:' + c.id, group: 'CHARTER', subject: c.id, available: 1, reward: c.reward, action: { type: 'CLAIM_CHARTER', charter: c.id } });
    const a = s.activities ?? (0, activities_1.freshActivities)();
    for (const task of (0, daily_1.dailyView)(a, now).tasks)
        if (task.available > 0)
            rows.push({ id: 'daily:' + task.id, group: 'DAILY', subject: task.id, available: task.available, reward: task.reward, action: { type: 'CLAIM_DAILY', task: task.id, claimNumber: task.claimNumber } });
    for (const stage of trials_1.TRIALS)
        if ((0, trials_1.trials)(s).earned[stage.id] && !(0, trials_1.trials)(s).earned[stage.id].claimed)
            rows.push({ id: 'banner:' + stage.id, group: 'BANNER', subject: stage.id, available: 1, reward: stage.reward, action: { type: 'CLAIM_BANNER_TRIAL', stage: stage.id } });
    if (s.home && s.sharedRealmPoints === undefined && s.province?.mode === 'PERSONAL') {
        const l = (0, provinces_1.localProvince)(s);
        for (const w of (0, provinces_1.provinceView)(s, l, now).works)
            for (const t of w.stages)
                if (t.canClaim)
                    rows.push({ id: 'province:' + w.id + ':' + t.tier, group: 'PROVINCE', subject: w.id, tier: t.tier, available: 1, reward: t.reward, action: { type: 'CLAIM_LOCAL_PROVINCE', work: w.id, tier: t.tier } });
    }
    for (const g of (0, activities_1.goals)(a))
        if (!g.claimed && g.progress >= g.target)
            rows.push({ id: 'goal:' + g.id, group: 'GOAL', subject: g.id, available: 1, reward: { resources: g.resources, items: { [g.item]: g.count } }, action: { type: 'CLAIM_GOAL', goal: g.id } });
    for (const g of (0, activities_1.weeklyGoals)(a, now).goals)
        if (g.available > 0)
            rows.push({ id: 'weekly:' + g.id, group: 'WEEKLY', subject: g.id, available: g.available, reward: { resources: g.resources, items: { [g.item]: g.count } }, action: { type: 'CLAIM_WEEKLY', goal: g.id } });
    for (const [id, m] of Object.entries(rewards_1.MILESTONES))
        if (s.buildings.CASTLE >= m.castle && !(s.claimedMilestones ?? []).includes(id))
            rows.push({ id: 'castle:' + id, group: 'CASTLE', subject: id, available: 1, reward: { resources: empty(), items: { [m.item]: m.count }, hero: m.hero, shards: m.shards }, action: { type: 'CLAIM_MILESTONE', milestone: id } });
    for (const c of (0, royal_1.royalChapters)(s))
        if (c.ready)
            rows.push({ id: 'chapter:' + c.id, group: 'CHAPTER', subject: c.id, available: 1, reward: { resources: c.resources, items: c.items, hero: c.hero, shards: c.shards }, action: { type: 'CLAIM_ROYAL_CHAPTER', chapter: c.id } });
    for (const reward of (0, season_1.seasonView)(s, now).rewards)
        if (reward.available > 0)
            rows.push({ id: "season:" + reward.route + ":" + reward.tier, group: "SEASON", subject: reward.route, tier: reward.tier, available: reward.available, reward: reward.reward, action: { type: "CLAIM_SEASON", season: reward.route, tier: reward.tier, claimNumber: reward.claimNumber } });
    for (const r of (0, occasions_1.occasionView)(s, now, []).rewards)
        if (r.available > 0)
            rows.push({ id: "occasion:" + r.template + ":" + r.tier, group: "OCCASION", subject: r.template, tier: r.tier, available: r.available, reward: r.reward, action: { type: "CLAIM_OCCASION", template: r.template, tier: r.tier, claimNumber: r.claimNumber } });
    const civic = (0, civic_1.civicView)(s, now);
    for (const o of civic.offers)
        if (o.status === 'READY')
            rows.push({ id: 'trade:' + o.id, group: 'TRADE', subject: o.id, available: 1, reward: o.reward, action: { type: 'CLAIM_DELIVERY', offer: o.id } });
    for (const c of civic.campaigns)
        for (const m of c.milestones)
            if (m.ready)
                rows.push({ id: 'campaign:' + c.id + ':' + m.tier, group: 'CAMPAIGN', subject: c.id, tier: m.tier, available: 1, reward: m.reward, action: { type: 'CLAIM_CAMPAIGN', campaign: c.id, tier: m.tier } });
    for (const m of (0, adventures_1.adventureState)(s).mail)
        if (!m.claimed)
            rows.push({ id: 'letter:' + m.id, group: 'LETTER', subject: m.site, available: 1, reward: m.reward, action: { type: 'CLAIM_ROYAL_LETTER', site: m.site } });
    return { entries: rows, count: rows.reduce((n, r) => n + r.available, 0) };
}
// Titles are earned only through permanent progression; cosmetic, no paid advantage.
exports.TITLES = [
    { id: 'FOUNDER', metric: 'CASTLE', target: 2 }, { id: 'ARCHITECT', metric: 'BUILD', target: 25 },
    { id: 'SCHOLAR', metric: 'RESEARCH', target: 20 }, { id: 'MERCHANT', metric: 'DELIVERY', target: 10 },
    { id: 'EXPLORER', metric: 'EXPLORE', target: 20 }, { id: 'PATRON', metric: 'HERO', target: 20 },
    { id: 'CIVIC_STEWARD', metric: 'HERITAGE', target: 14 }, { id: 'ACADEMIC', metric: 'ACADEMY', target: 25 },
    { id: 'CURATOR', metric: 'SKINS', target: 3 }, { id: 'CHRONICLER', metric: 'CHAPTERS', target: 6 },
    { id: 'SOVEREIGN', metric: 'CASTLE', target: 30 }, { id: 'LEGACY', metric: 'CHAPTERS', target: 9 },
    { id: 'ROYAL_HOST', metric: 'OCCASION_STAGES', target: 9 }, { id: 'FESTIVAL_STEWARD', metric: 'OCCASION_COMPLETED', target: 6 }, { id: 'CROWN_DIPLOMAT', metric: 'OCCASION_BREADTH', target: 6 },
    { id: 'PACT_STEWARD', metric: 'PACT_CLAIMS', target: 9 }, { id: 'ALLIANCE_LEGATE', metric: 'PACT_FINISHED', target: 5 }, { id: 'ROYAL_ENVOY', metric: 'PACT_BREADTH', target: 5 }
];
function titleView(s) {
    const counts = s.activities?.counts ?? {}, honors = (0, occasions_1.occasionHonors)(s.activities), pacts = (0, allianceCharters_1.charterHonors)(s.activities);
    const metrics = { PACT_CLAIMS: pacts.claims, PACT_FINISHED: pacts.finished, PACT_BREADTH: pacts.breadth, OCCASION_STAGES: honors.stages, OCCASION_COMPLETED: honors.completed, OCCASION_BREADTH: honors.breadth, CASTLE: s.buildings.CASTLE, BUILD: counts.build ?? 0, RESEARCH: counts.research ?? 0, DELIVERY: Object.values(s.civic?.deliveries ?? {}).reduce((n, d) => n + (d.completed ?? (d.status === 'CLAIMED' ? 1 : 0)), 0), EXPLORE: counts.explore ?? 0, HERO: counts.hero ?? 0, HERITAGE: (0, heritage_1.basicHeritageTotal)(s), ACADEMY: Object.values(s.academy ?? {}).reduce((n, v) => n + v, 0), SKINS: s.skins.filter(k => k !== 'DEFAULT').length, CHAPTERS: (s.royalChapters ?? []).length };
    const entries = exports.TITLES.map(t => ({ ...t, progress: metrics[t.metric], unlocked: metrics[t.metric] >= t.target }));
    const selected = entries.some(t => t.id === s.royalTitle && t.unlocked) ? s.royalTitle : 'NONE';
    return { selected, entries, unlocked: entries.filter(t => t.unlocked).length };
}
function isTitle(id) { return id === 'NONE' || exports.TITLES.some(t => t.id === id); }

},
"./daily":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dayId = exports.dailyId = exports.DAILY = void 0;
exports.recordDaily = recordDaily;
exports.dailyView = dailyView;
exports.dailyGift = dailyGift;
exports.checkDaily = checkDaily;
const DAY = 86400000;
const reward = (wheat, iron, gold, items = {}) => ({ resources: { wheat, iron, gold }, items });
exports.DAILY = {
    BUILD_1: { counter: 'build', target: 1, reward: reward(250, 200, 80, { SPEED_5M: 1 }) },
    COLLECT_1500: { counter: 'collect', target: 1500, reward: reward(200, 200, 100) },
    TRAIN_25: { counter: 'train', target: 25, reward: reward(300, 200, 100) },
    RESEARCH_1: { counter: 'research', target: 1, reward: reward(250, 200, 100) },
    EXPLORE_1: { counter: 'explore', target: 1, reward: reward(150, 150, 100) },
    HERO_1: { counter: 'hero', target: 1, reward: reward(150, 100, 150, { HERO_XP_BOOK: 1 }) },
};
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const ids = Object.keys(exports.DAILY);
const dailyId = (raw) => typeof raw === 'string' && Object.hasOwn(exports.DAILY, raw);
exports.dailyId = dailyId;
const dayId = (now) => Math.floor(now / DAY);
exports.dayId = dayId;
function at(a, now) {
    const day = (0, exports.dayId)(now), d = a.daily;
    return !d ? { day, progress: {}, earned: {}, claimed: {} } : day > d.day ? { day, progress: {}, earned: { ...d.earned }, claimed: { ...d.claimed } } : d;
}
function recordDaily(a, counter, amount, now) {
    const keys = ids.filter(id => exports.DAILY[id].counter === counter);
    if (!keys.length || amount <= 0)
        return;
    const d = at(a, now);
    if ((0, exports.dayId)(now) !== d.day)
        return;
    for (const id of keys) {
        const old = d.progress[id] ?? 0, target = exports.DAILY[id].target, v = Math.min(target, old + amount);
        d.progress[id] = v;
        if (old < target && v === target) {
            const n = (d.earned[id] ?? 0) + 1;
            if (!int(n))
                throw Error('DAILY_LEDGER_INTEGRITY');
            d.earned[id] = n;
        }
    }
    a.daily = d;
}
function dailyView(a, now) {
    const d = at(a, now);
    const tasks = ids.map(id => ({ id, ...exports.DAILY[id], progress: d.progress[id] ?? 0, earned: d.earned[id] ?? 0, claimed: d.claimed[id] ?? 0, available: (d.earned[id] ?? 0) - (d.claimed[id] ?? 0), claimNumber: (d.claimed[id] ?? 0) + 1 }));
    return { day: d.day, endsAtMs: (d.day + 1) * DAY, tasks, available: tasks.reduce((n, t) => n + t.available, 0) };
}
function dailyGift(a, raw, ordinal) {
    if (!(0, exports.dailyId)(raw))
        throw Error('INVALID_DAILY_TASK');
    const d = a.daily, claimed = d?.claimed[raw] ?? 0, earned = d?.earned[raw] ?? 0;
    if (!d || earned <= claimed)
        throw Error('DAILY_REWARD_UNAVAILABLE');
    if (!int(ordinal, 1) || ordinal !== claimed + 1)
        throw Error('DAILY_CLAIM_CHANGED');
    d.claimed[raw] = ordinal;
    return structuredClone(exports.DAILY[raw].reward);
}
function checkDaily(raw, lifetime) {
    if (raw === undefined)
        return;
    if (!map(raw) || !int(raw.day) || !map(raw.progress) || !map(raw.earned) || !map(raw.claimed))
        throw Error('DAILY_LEDGER_INTEGRITY');
    const { progress, earned, claimed } = raw;
    for (const [k, v] of Object.entries(progress))
        if (!(0, exports.dailyId)(k) || !int(v, 0, exports.DAILY[k].target))
            throw Error('DAILY_LEDGER_INTEGRITY');
    for (const ledger of [earned, claimed])
        for (const [k, v] of Object.entries(ledger))
            if (!(0, exports.dailyId)(k) || !int(v, 0, Number(raw.day) + 1))
                throw Error('DAILY_LEDGER_INTEGRITY');
    for (const id of ids) {
        const e = Number(earned[id] ?? 0), c = Number(claimed[id] ?? 0);
        if (c > e || (progress[id] === exports.DAILY[id].target && e === 0))
            throw Error('DAILY_LEDGER_INTEGRITY');
        if (lifetime) {
            const total = lifetime[exports.DAILY[id].counter] ?? 0, target = exports.DAILY[id].target, p = Number(progress[id] ?? 0);
            if (e > Math.floor(total / target) || p > total || (p < target && p > total - e * target))
                throw Error('DAILY_LEDGER_INTEGRITY');
        }
    }
}

},
"./decoration":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SKIN_LEVEL = void 0;
exports.skinLevel = skinLevel;
exports.skinUpgradeQuote = skinUpgradeQuote;
exports.skinValues = skinValues;
exports.decorations = decorations;
const characterProgress_1 = require("./characterProgress");
const catalog_1 = require("./catalog");
// Original provisional mastery table. Base prices and art remain unchanged.
exports.MAX_SKIN_LEVEL = 5;
function skinLevel(s, skin) { return skin === 'DEFAULT' ? 1 : (s.skinLevels?.[skin] ?? 1); }
function skinUpgradeQuote(s, skin) { const level = skinLevel(s, skin); if (skin === 'DEFAULT' || level >= exports.MAX_SKIN_LEVEL)
    return null; return { level: level + 1, castle: 5 * level, gold: Math.ceil(catalog_1.SKINS[skin][0] * 0.02 * level), material: 2 * level }; }
function skinValues(s, skin) { const [price, ...base] = catalog_1.SKINS[skin]; const level = skinLevel(s, skin); return { price, level, bonus: base.map(v => v > 0 ? v + level - 1 : 0) }; }
function decorations(s) { return Object.keys(catalog_1.SKINS).map(skin => ({ id: skin, ...skinValues(s, skin), owned: s.skins.includes(skin), active: s.activeSkin === skin, gate: (0, characterProgress_1.skinGate)(s, skin), canBuy: !s.skins.includes(skin) && (0, characterProgress_1.skinBuyReady)(s, skin), next: skinUpgradeQuote(s, skin) })); }

},
"./diplomacy":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.diplomacyCounts = exports.emptyDiplomacy = exports.tradeLive = exports.pactLive = exports.offerEnd = exports.pactKey = exports.pactPair = exports.PACT_COMMANDS = exports.PACT_KINDS = exports.DIPLOMACY_RULES = void 0;
exports.pactEnd = pactEnd;
exports.pactPhase = pactPhase;
exports.checkPact = checkPact;
exports.checkDiplomacy = checkDiplomacy;
exports.validatePairIndex = validatePairIndex;
exports.updateDiplomacyIndex = updateDiplomacyIndex;
exports.parseDiplomacy = parseDiplomacy;
exports.diplomacyOptions = diplomacyOptions;
exports.transitionDiplomacy = transitionDiplomacy;
exports.viewPact = viewPact;
// Fictional alliance diplomacy; all times and authorization are supplied by the server.
// A compact pair ledger is authoritative. Mirrored bounded indices make discovery cheap.
const alliance_1 = require("./alliance");
exports.DIPLOMACY_RULES = { castle: 8, minimumMembers: 2, offerMs: 86400000, pactMs: 7 * 86400000, noticeMs: 86400000, reofferMs: 12 * 3600000, maxActive: 4, maxOutgoing: 3, maxIncoming: 6, historyLimit: 8 };
exports.PACT_KINDS = ['NON_AGGRESSION', 'TRADE_ACCORD'];
exports.PACT_COMMANDS = ['PROPOSE', 'ACCEPT', 'DECLINE', 'WITHDRAW', 'NOTICE'];
const fail = (why) => { throw Error('DIPLOMACY_' + why); };
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const kind = (v) => exports.PACT_KINDS.includes(v);
const pactPair = (a, b) => { if (!(0, alliance_1.validTag)(a) || !(0, alliance_1.validTag)(b) || a === b)
    return fail('INVALID_PARTNER'); return [a, b].sort(); };
exports.pactPair = pactPair;
const pactKey = (a, b) => (0, exports.pactPair)(a, b).join('_');
exports.pactKey = pactKey;
const participant = (p, tag) => tag === p.a || tag === p.b;
const offerEnd = (p) => p.offeredAtMs + exports.DIPLOMACY_RULES.offerMs;
exports.offerEnd = offerEnd;
function pactEnd(p) { if (p.acceptedAtMs === null)
    return (0, exports.offerEnd)(p); const end = p.acceptedAtMs + exports.DIPLOMACY_RULES.pactMs; return p.noticeAtMs === null ? end : Math.min(end, p.noticeAtMs + exports.DIPLOMACY_RULES.noticeMs); }
function pactPhase(p, now) {
    if (p.closedReason)
        return p.closedReason;
    if (p.acceptedAtMs === null)
        return now < (0, exports.offerEnd)(p) ? 'OFFER' : 'EXPIRED_OFFER';
    return now >= pactEnd(p) ? 'EXPIRED_PACT' : p.noticeAtMs === null ? 'ACTIVE' : 'NOTICE';
}
const pactLive = (p, now) => !!p && ['ACTIVE', 'NOTICE'].includes(pactPhase(p, now));
exports.pactLive = pactLive;
const tradeLive = (p, now) => p?.kind === 'TRADE_ACCORD' && (0, exports.pactLive)(p, now);
exports.tradeLive = tradeLive;
const indexed = (p, now) => ['OFFER', 'ACTIVE', 'NOTICE'].includes(pactPhase(p, now));
function checkPact(raw, x, y) {
    const [a, b] = (0, exports.pactPair)(x, y);
    if (raw === undefined)
        return null;
    const p = raw;
    if (!exact(p, ['a', 'b', 'revision', 'baseRevision', 'round', 'kind', 'proposer', 'offeredAtMs', 'acceptedAtMs', 'noticeAtMs', 'noticeBy', 'closedAtMs', 'closedBy', 'closedReason', 'history']) || p.a !== a || p.b !== b || !int(p.baseRevision) || !int(p.revision, 1) || !int(p.round, 1) || p.baseRevision < p.round - 1 || !kind(p.kind) || !participant(p, p.proposer) || !int(p.offeredAtMs, 0, Number.MAX_SAFE_INTEGER - 8 * 86400000))
        return fail('INTEGRITY');
    const accepted = p.acceptedAtMs !== null, noticed = p.noticeAtMs !== null, closed = p.closedAtMs !== null;
    if (accepted && !int(p.acceptedAtMs, p.offeredAtMs, (0, exports.offerEnd)(p) - 1) || noticed && (!accepted || !int(p.noticeAtMs, p.acceptedAtMs, p.acceptedAtMs + exports.DIPLOMACY_RULES.pactMs - 1) || !participant(p, p.noticeBy)) || !noticed && p.noticeBy !== null)
        return fail('INTEGRITY');
    if (closed && (accepted || !int(p.closedAtMs, p.offeredAtMs, (0, exports.offerEnd)(p) - 1) || !participant(p, p.closedBy) || !(p.closedReason === 'DECLINED' && p.closedBy !== p.proposer || p.closedReason === 'WITHDRAWN' && p.closedBy === p.proposer)) || !closed && (p.closedBy !== null || p.closedReason !== null) || p.revision !== p.baseRevision + 1 + Number(accepted) + Number(noticed) + Number(closed))
        return fail('INTEGRITY');
    if (!Array.isArray(p.history) || p.history.length !== Math.min(p.round - 1, exports.DIPLOMACY_RULES.historyLimit))
        return fail('INTEGRITY');
    let last = 0;
    for (const [i, h] of p.history.entries()) {
        if (!exact(h, ['round', 'kind', 'proposer', 'resolution', 'atMs']) || h.round !== p.round - p.history.length + i || !kind(h.kind) || !participant(p, h.proposer) || !['DECLINED', 'WITHDRAWN', 'EXPIRED_OFFER', 'EXPIRED_PACT'].includes(h.resolution) || !int(h.atMs, last, p.offeredAtMs - exports.DIPLOMACY_RULES.reofferMs))
            return fail('INTEGRITY');
        last = h.atMs;
    }
    return p;
}
const emptyDiplomacy = (tag) => ({ tag, revision: 0, partners: {} });
exports.emptyDiplomacy = emptyDiplomacy;
function checkDiplomacy(raw, tag) {
    if (!(0, alliance_1.validTag)(tag))
        return fail('INTEGRITY');
    if (raw === undefined)
        return (0, exports.emptyDiplomacy)(tag);
    const b = raw;
    if (!exact(b, ['tag', 'revision', 'partners']) || b.tag !== tag || !int(b.revision) || !plain(b.partners) || Object.keys(b.partners).length > exports.DIPLOMACY_RULES.maxActive + exports.DIPLOMACY_RULES.maxOutgoing + exports.DIPLOMACY_RULES.maxIncoming || Object.keys(b.partners).length > b.revision)
        return fail('INDEX_INTEGRITY');
    for (const [k, m] of Object.entries(b.partners))
        if (!(0, alliance_1.validTag)(k) || k === tag || !exact(m, ['revision', 'proposer', 'phase', 'untilMs']) || !int(m.revision, 1) || !(m.proposer === tag || m.proposer === k) || !['OFFER', 'PACT'].includes(m.phase) || !int(m.untilMs))
            return fail('INDEX_INTEGRITY');
    return b;
}
const current = (b, now) => Object.fromEntries(Object.entries(b.partners).filter(([, m]) => m.untilMs > now));
function counts(b, now) { const items = Object.values(current(b, now)); const result = { active: items.filter(m => m.phase === 'PACT').length, outgoing: items.filter(m => m.phase === 'OFFER' && m.proposer === b.tag).length, incoming: items.filter(m => m.phase === 'OFFER' && m.proposer !== b.tag).length }; if (result.active > exports.DIPLOMACY_RULES.maxActive || result.outgoing > exports.DIPLOMACY_RULES.maxOutgoing || result.incoming > exports.DIPLOMACY_RULES.maxIncoming)
    return fail('INDEX_INTEGRITY'); return result; }
const mark = (p) => ({ revision: p.revision, proposer: p.proposer, phase: p.acceptedAtMs === null ? 'OFFER' : 'PACT', untilMs: pactEnd(p) });
function validatePairIndex(p, a, b, now) {
    const matched = (idx, other) => {
        const m = idx.partners[other];
        if (!p || !indexed(p, now)) {
            if (m && m.untilMs > now)
                return fail('INDEX_INTEGRITY');
            return;
        }
        const e = mark(p);
        if (!m || m.revision !== e.revision || m.proposer !== e.proposer || m.phase !== e.phase || m.untilMs !== e.untilMs)
            return fail('INDEX_INTEGRITY');
    };
    matched(a, b.tag);
    matched(b, a.tag);
}
function updateDiplomacyIndex(b, other, p, now) {
    const partners = current(b, now);
    if (indexed(p, now))
        partners[other] = mark(p);
    else
        delete partners[other];
    return checkDiplomacy({ tag: b.tag, revision: b.revision + 1, partners }, b.tag);
}
function parseDiplomacy(raw) {
    if (!exact(raw, ['type', 'partner', 'kind', 'revision']))
        return fail('INVALID_COMMAND');
    const c = raw;
    if (!exports.PACT_COMMANDS.includes(c.type) || !(0, alliance_1.validTag)(c.partner) || !int(c.revision) || !(c.type === 'PROPOSE' ? kind(c.kind) : c.kind === null))
        return fail('INVALID_COMMAND');
    return c;
}
function diplomacyOptions(ctx, p, a, b, now) {
    const phase = p ? pactPhase(p, now) : null, ours = counts(a, now), theirs = counts(b, now);
    const common = [];
    if (ctx.role !== 'LEADER')
        common.push('DIPLOMACY_LEADER_REQUIRED');
    if (!ctx.hasHome)
        common.push('JOIN_WORLD_REQUIRED');
    const start = [...common];
    if (!ctx.rivalExists)
        start.push('DIPLOMACY_PARTNER_UNAVAILABLE');
    if (ctx.castle < exports.DIPLOMACY_RULES.castle)
        start.push('DIPLOMACY_CASTLE_REQUIRED');
    if (ctx.ownMembers < exports.DIPLOMACY_RULES.minimumMembers || ctx.otherMembers < exports.DIPLOMACY_RULES.minimumMembers)
        start.push('DIPLOMACY_MEMBERS_REQUIRED');
    if (!ctx.ownFlag || !ctx.otherFlag)
        start.push('DIPLOMACY_FLAGS_REQUIRED');
    if (ctx.contest)
        start.push('DIPLOMACY_CONTEST_ACTIVE');
    const ended = p?.closedAtMs ?? (p ? pactEnd(p) : 0);
    const q = (type, blockers) => ({ type, eligible: !blockers.length, blockers });
    const propose = [...start];
    if (p && indexed(p, now))
        propose.push('DIPLOMACY_ALREADY_OPEN');
    else if (p && now < ended + exports.DIPLOMACY_RULES.reofferMs)
        propose.push('DIPLOMACY_REOFFER_COOLDOWN');
    if (ours.outgoing >= exports.DIPLOMACY_RULES.maxOutgoing)
        propose.push('DIPLOMACY_OUTGOING_FULL');
    if (theirs.incoming >= exports.DIPLOMACY_RULES.maxIncoming)
        propose.push('DIPLOMACY_INCOMING_FULL');
    const accept = [...start];
    if (phase !== 'OFFER' || p?.proposer === ctx.tag)
        accept.push('DIPLOMACY_OFFER_REQUIRED');
    if (ours.active >= exports.DIPLOMACY_RULES.maxActive || theirs.active >= exports.DIPLOMACY_RULES.maxActive)
        accept.push('DIPLOMACY_ACTIVE_FULL');
    const decline = [...common], withdraw = [...common], notice = [...common];
    if (phase !== 'OFFER' || p?.proposer === ctx.tag)
        decline.push('DIPLOMACY_OFFER_REQUIRED');
    if (phase !== 'OFFER' || p?.proposer !== ctx.tag)
        withdraw.push('DIPLOMACY_OUTGOING_REQUIRED');
    if (phase !== 'ACTIVE')
        notice.push('DIPLOMACY_ACTIVE_REQUIRED');
    return [q('PROPOSE', propose), q('ACCEPT', accept), q('DECLINE', decline), q('WITHDRAW', withdraw), q('NOTICE', notice)];
}
function transitionDiplomacy(ctx, old, a, b, c, now) {
    if (ctx.tag !== a.tag || c.partner !== b.tag)
        return fail('INVALID_PARTNER');
    validatePairIndex(old, a, b, now);
    if (old && now < old.offeredAtMs)
        return fail('CLOCK_INTEGRITY');
    if (c.revision !== (old?.revision ?? 0))
        return fail('REVISION_CONFLICT');
    const option = diplomacyOptions(ctx, old, a, b, now).find(x => x.type === c.type);
    if (!option.eligible)
        throw Error(option.blockers[0]);
    let next;
    if (c.type === 'PROPOSE') {
        const [x, y] = (0, exports.pactPair)(a.tag, b.tag), history = old ? [...old.history, { round: old.round, kind: old.kind, proposer: old.proposer, resolution: pactPhase(old, now), atMs: old.closedAtMs ?? pactEnd(old) }].slice(-exports.DIPLOMACY_RULES.historyLimit) : [];
        next = { a: x, b: y, revision: (old?.revision ?? 0) + 1, baseRevision: old?.revision ?? 0, round: (old?.round ?? 0) + 1, kind: c.kind, proposer: a.tag, offeredAtMs: now, acceptedAtMs: null, noticeAtMs: null, noticeBy: null, closedAtMs: null, closedBy: null, closedReason: null, history };
    }
    else {
        if (!old)
            return fail('OFFER_REQUIRED');
        next = structuredClone(old);
        next.revision++;
        if (c.type === 'ACCEPT')
            next.acceptedAtMs = now;
        else if (c.type === 'NOTICE') {
            next.noticeAtMs = now;
            next.noticeBy = a.tag;
        }
        else {
            next.closedAtMs = now;
            next.closedBy = a.tag;
            next.closedReason = c.type === 'DECLINE' ? 'DECLINED' : 'WITHDRAWN';
        }
    }
    checkPact(next, a.tag, b.tag);
    return { pact: next, a: updateDiplomacyIndex(a, b.tag, next, now), b: updateDiplomacyIndex(b, a.tag, next, now) };
}
function viewPact(p, tag, now) {
    if (!p)
        return null;
    return { partner: p.a === tag ? p.b : p.a, revision: p.revision, round: p.round, kind: p.kind, proposer: p.proposer, phase: pactPhase(p, now), offeredAtMs: p.offeredAtMs, acceptedAtMs: p.acceptedAtMs, deadlineMs: p.closedAtMs ?? pactEnd(p), noticeBy: p.noticeBy, protection: (0, exports.pactLive)(p, now), trade: (0, exports.tradeLive)(p, now), history: p.history };
}
exports.diplomacyCounts = counts;

},
"./engine":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBuilding = exports.GameError = exports.RULESET = exports.BUILDINGS = void 0;
exports.initialState = initialState;
exports.migrate = migrate;
exports.quote = quote;
exports.recordTreasury = recordTreasury;
exports.settle = settle;
exports.settlePersonal = settlePersonal;
exports.parseAction = parseAction;
exports.grantBoundedResources = grantBoundedResources;
exports.grantGift = grantGift;
exports.applyProvinceCommand = applyProvinceCommand;
exports.applyAction = applyAction;
exports.startUpgrade = startUpgrade;
exports.previewAction = previewAction;
exports.administrationView = administrationView;
const hospital_1 = require("./hospital");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const strategy_1 = require("./strategy");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const landContests_1 = require("./landContests");
const provinces_1 = require("./provinces");
const wildlife_1 = require("./wildlife");
const kingdoms_1 = require("./kingdoms");
const exchange_1 = require("./exchange");
const palaceCampaign_1 = require("./palaceCampaign");
const frontier_1 = require("./frontier");
const logistics_1 = require("./logistics");
const occasions_1 = require("./occasions");
const provinces_2 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const charters_1 = require("./charters");
const characterProgress_1 = require("./characterProgress");
const realm_1 = require("./realm");
const court_1 = require("./court");
const heritage_1 = require("./heritage");
const civic_1 = require("./civic");
const academy_1 = require("./academy");
const decoration_1 = require("./decoration");
const adventures_1 = require("./adventures");
const royal_1 = require("./royal");
const formations_1 = require("./formations");
const activities_1 = require("./activities");
const strategy_2 = require("./strategy");
const world_1 = require("./world");
const rewards_1 = require("./rewards");
const catalog_1 = require("./catalog");
Object.defineProperty(exports, "BUILDINGS", { enumerable: true, get: function () { return catalog_1.BUILDINGS; } });
Object.defineProperty(exports, "RULESET", { enumerable: true, get: function () { return catalog_1.RULESET; } });
const KEYS = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const MAX_BALANCE = 1_000_000_000_000;
function removeExpedition(s, id) { const remaining = (0, world_1.activeExpeditions)(s).filter(e => e.id !== id); if (remaining.length) {
    s.expedition = remaining[0];
    if (remaining.length > 1)
        s.extraExpeditions = remaining.slice(1);
    else
        delete s.extraExpeditions;
}
else {
    delete s.expedition;
    delete s.extraExpeditions;
} }
class GameError extends Error {
    reason;
    constructor(reason) {
        super(reason);
        this.reason = reason;
    }
}
exports.GameError = GameError;
function need(ok, reason) { if (!ok)
    throw new GameError(reason); }
const isBuilding = (v) => (0, catalog_1.has)(catalog_1.BUILDINGS, v);
exports.isBuilding = isBuilding;
const freshLevels = () => ({ ECONOMY: 0, CONSTRUCTION: 0, TRAINING: 0 });
function initialState(now = 0) { return { schemaVersion: 2, ruleset: catalog_1.RULESET, revision: 0, resources: { wheat: 10000, iron: 10000, gold: 5000 }, buildings: { CASTLE: 1, FARM_1: 1, MINE_1: 1, GOLD_1: 1, BARRACKS_1: 1, BARRACKS_2: 1, HOSPITAL: 1, ARCHERY_RANGE: 1, ROYAL_CAMP: 1 }, jobs: [], production: { atMs: now, pending: zero(), remainder: zero() }, troops: {}, commander: { level: 1, xp: 0, skills: freshLevels(), points: 0 }, heroes: Object.fromEntries(catalog_1.HERO_SHARDS.map((_, i) => [String(i + 1), { level: 1, stars: i === 0 ? 1 : 0, shards: 0, xp: 0, unlocked: i === 0, skill: 0 }])), weapons: Object.fromEntries([1, 2, 3, 4].map(i => [String(i), { level: 1, owned: false }])), equippedHero: 0, equippedWeapon: 0, skins: ['DEFAULT'], activeSkin: 'DEFAULT', research: freshLevels(), inventory: Object.fromEntries(Object.keys(catalog_1.ITEMS).map(k => [k, 0])), shieldUntilMs: 0, vip: { points: 0, activeUntilMs: 0 }, completionLog: [], activities: (0, activities_1.freshActivities)() }; }
// Only previous isolated demo snapshots can be migrated; never import Android or production balances.
function migrate(raw, now) { const old = raw; need(old && typeof old === 'object', 'INVALID_STATE'); if (old.schemaVersion === 2) {
    if (old.ruleset === catalog_1.RULESET) {
        if (Object.hasOwn(old, 'developmentTargets')) {
            const n = structuredClone(old);
            delete n.developmentTargets;
            return n;
        }
        return old;
    }
    need(old.ruleset === 'gdd-0.1-economy-demo', 'UNSUPPORTED_RULESET');
    const n = structuredClone(old);
    n.ruleset = catalog_1.RULESET;
    n.buildings.ARCHERY_RANGE = 1;
    n.buildings.ROYAL_CAMP = 1;
    n.vip = { points: 0, activeUntilMs: 0 };
    n.completionLog = [];
    n.inventory = { ...initialState(now).inventory, ...n.inventory };
    n.revision++;
    return n;
} need(old.schemaVersion === 1 && old.ruleset === 'gdd-0.1', 'UNSUPPORTED_SCHEMA'); const s = initialState(now); need(Number.isSafeInteger(old.revision) && old.revision >= 0, 'INVALID_REVISION'); s.revision = old.revision + 1; for (const k of KEYS) {
    need(Number.isSafeInteger(old.resources?.[k]) && old.resources[k] >= 0 && old.resources[k] <= MAX_BALANCE, 'INVALID_BALANCE');
    s.resources[k] = old.resources[k];
} for (const k of Object.keys(catalog_1.BUILDINGS)) {
    if (k === 'ARCHERY_RANGE' || k === 'ROYAL_CAMP')
        continue;
    need(Number.isInteger(old.buildings?.[k]) && old.buildings[k] >= 1 && old.buildings[k] <= 30, 'INVALID_BUILDING');
    s.buildings[k] = old.buildings[k];
} if (old.job) {
    const j = old.job;
    need((0, exports.isBuilding)(j.building) && j.fromLevel === s.buildings[j.building] && j.toLevel === j.fromLevel + 1 && j.toLevel <= 30 && Number.isSafeInteger(j.startsAtMs) && Number.isSafeInteger(j.endsAtMs) && j.endsAtMs >= j.startsAtMs && typeof j.id === 'string', 'INVALID_LEGACY_JOB');
    s.jobs.push({ id: j.id, kind: 'BUILD', target: j.building, amount: 1, startsAtMs: j.startsAtMs, endsAtMs: j.endsAtMs, ruleset: 'gdd-0.1', cost: j.cost });
} return s; }
function add(s, c) { for (const k of KEYS)
    need(Number.isSafeInteger(c[k]) && c[k] >= 0 && s.resources[k] + c[k] <= MAX_BALANCE, 'BALANCE_LIMIT'); for (const k of KEYS)
    s.resources[k] += c[k]; }
function pay(s, c) { for (const k of KEYS)
    need(Number.isSafeInteger(c[k]) && c[k] >= 0 && s.resources[k] >= c[k], 'INSUFFICIENT_RESOURCES'); for (const k of KEYS)
    s.resources[k] -= c[k]; }
function cost(wheat, iron, gold) { return { wheat, iron, gold }; }
function quote(b, level) { need((0, exports.isBuilding)(b) && Number.isInteger(level) && level >= 1 && level < 30, 'LEVEL_LIMIT'); const [w, i, g, t] = catalog_1.BUILDINGS[b], n = level - 1; return { cost: cost(Math.round(w * 1.30 ** n), Math.round(i * 1.30 ** n), Math.round(g * 1.28 ** n)), durationMs: (b === 'CASTLE' ? (0, strategy_2.castleSeconds)(level + 1) : Math.min(Math.ceil(t * 1.43 ** n), Math.ceil((0, strategy_2.castleSeconds)(level + 1) * 0.40))) * 1000 }; }
function researchQuote(level) { return { cost: cost(1000 * (level + 1), 800 * (level + 1), 250 * (level + 1)), durationMs: 60000 * (level + 1) }; }
function speed(s, kind, target, now) { const m = (0, strategy_2.modifiers)(s, now).totals; return 100 + ((kind === 'BUILD' || kind === 'HAZM' || kind === 'FORTIFICATION' || kind === 'FORTIFICATION_REPAIR') ? m.BUILD : kind === 'TRAIN' || kind === 'PROMOTE' ? m.TRAIN : (kind === 'HEAL' || kind === 'HEAL_GROUP') ? m.HEAL : (kind === 'RESEARCH' || kind === 'ACADEMY') ? m.RESEARCH : 0) + (kind === 'TRAIN' && target.startsWith('CAVALRY') ? Math.min(100 - m.TRAIN, m.CAVALRY) : 0); }
function addXp(s, xp) { s.commander.xp += xp; while (s.commander.level < 100) {
    const req = (0, strategy_1.commanderXpRequired)(s.commander.level);
    if (s.commander.xp < req)
        break;
    s.commander.xp -= req;
    s.commander.level++;
    s.commander.points++;
} if (s.commander.level === 100)
    s.commander.xp = 0; }
function production(s, until) { const p = s.production; const elapsed = Math.max(0, until - p.atMs); if (!elapsed)
    return; const levels = [s.buildings.FARM_1, s.buildings.MINE_1, s.buildings.GOLD_1]; const m = (0, strategy_2.modifiers)(s, p.atMs).totals; const den = 360000000; for (let i = 0; i < 3; i++) {
    const k = KEYS[i];
    const rate = (i === 2 ? 150 : 300) * levels[i] * (100 + m[['WHEAT', 'IRON', 'GOLD'][i]]);
    const cap = (0, heritage_1.storageCapacity)(s, levels[i], ['FARM_1', 'MINE_1', 'GOLD_1'][i]);
    const room = cap - p.pending[k];
    if (room <= 0 || elapsed >= Math.ceil((room * den - p.remainder[k]) / rate)) {
        p.pending[k] = cap;
        p.remainder[k] = 0;
    }
    else {
        const amount = elapsed * rate + p.remainder[k];
        p.pending[k] += Math.floor(amount / den);
        p.remainder[k] = amount % den;
    }
} p.atMs = until; }
function stack(s, target) { return s.troops[target] ?? (s.troops[target] = { available: 0, wounded: 0 }); }
function complete(s, j) { const a = s.activities ?? (s.activities = (0, activities_1.freshActivities)()); switch (j.kind) {
    case 'FORTIFICATION':
    case 'HAZM':
    case 'BUILD':
        (0, activities_1.count)(a, 'build', 1, j.endsAtMs);
        break;
    case 'TRAIN':
        (0, activities_1.count)(a, 'train', j.amount, j.endsAtMs);
        break;
    case 'PROMOTE':
        (0, activities_1.count)(a, 'promote', j.amount, j.endsAtMs);
        break;
    case 'RESEARCH':
    case 'ACADEMY':
        (0, activities_1.count)(a, 'research', 1, j.endsAtMs);
        break;
    case 'EXPLORE':
    case 'ROYAL_JOURNEY':
        (0, activities_1.count)(a, 'explore', 1, j.endsAtMs);
        break;
    case 'HERO':
        (0, activities_1.count)(a, 'hero', 1, j.endsAtMs);
        break;
} switch (j.kind) {
    case 'FORTIFICATION_REPAIR':
        (0, combatDoctrine_1.finishRepair)(s, j);
        break;
    case 'FORTIFICATION':
        need((0, combatDoctrine_1.fortificationLevel)(s) < 10, 'STATE_INCONSISTENT');
        s.fortificationLevel = (0, combatDoctrine_1.fortificationLevel)(s) + 1;
        addXp(s, 300 * s.fortificationLevel);
        break;
    case 'FRONTIER':
        if ((0, frontier_1.finishFrontier)(s, j)) {
            (0, activities_1.count)(a, 'explore', 1, j.endsAtMs);
            addXp(s, 200);
        }
        break;
    case 'LOGISTICS':
        (0, logistics_1.finishStation)(s, j);
        addXp(s, 200);
        break;
    case 'HAZM': {
        need((0, exports.isBuilding)(j.target) && s.buildings[j.target] === 30 && (0, realm_1.hazmLevel)(s, j.target) < 10, 'STATE_INCONSISTENT');
        (s.hazm ?? (s.hazm = {}))[j.target] = (0, realm_1.hazmLevel)(s, j.target) + 1;
        addXp(s, 1200);
        break;
    }
    case 'HERITAGE': {
        const k = j.target;
        need((0, catalog_1.has)(heritage_1.HERITAGE, k) && (0, heritage_1.heritageLevel)(s, k) < 4, 'STATE_INCONSISTENT');
        (s.heritage ?? (s.heritage = {}))[k] = (0, heritage_1.heritageLevel)(s, k) + 1;
        addXp(s, 200);
        break;
    }
    case 'CIVIC_DELIVERY':
        (0, civic_1.finishDelivery)(s, j);
        break;
    case 'BUILD':
        need((0, exports.isBuilding)(j.target) && s.buildings[j.target] < 30, 'STATE_INCONSISTENT');
        s.buildings[j.target]++;
        addXp(s, 400 * s.buildings[j.target]);
        s.vip.points += 20 * s.buildings[j.target];
        break;
    case 'HEAL_GROUP':
        for (const [k, n] of Object.entries(j.treatment))
            stack(s, k).available += n;
        addXp(s, Math.min(j.amount, 1000));
        break;
    case 'TRAIN':
    case 'PROMOTE':
    case 'HEAL':
        stack(s, j.target).available += j.amount;
        addXp(s, Math.min(j.amount, 1000));
        break;
    case 'HERO':
        s.heroes[j.target].level++;
        addXp(s, 100);
        break;
    case 'WEAPON':
        s.weapons[j.target].level++;
        addXp(s, 100);
        break;
    case 'ACADEMY': {
        const k = j.target;
        need((0, catalog_1.has)(academy_1.ACADEMY, k) && (0, academy_1.studyLevel)(s, k) < 5, 'STATE_INCONSISTENT');
        (s.academy ?? (s.academy = {}))[k] = (0, academy_1.studyLevel)(s, k) + 1;
        addXp(s, 150);
        break;
    }
    case 'RESEARCH':
        s.research[j.target]++;
        addXp(s, 100);
        break;
    case 'BANNER_TRIAL':
        if ((0, trials_1.finishTrial)(s, j)) {
            (0, activities_1.count)(a, 'trial', 1, j.endsAtMs);
            addXp(s, 150);
        }
        break;
    case 'ROYAL_JOURNEY':
        (0, adventures_1.finishJourney)(s, j.id, j.endsAtMs);
        addXp(s, 100);
        break;
    case 'EXPLORE': {
        const e = (0, world_1.activeExpeditions)(s).find(e => e.id === j.id);
        need(e, 'STATE_INCONSISTENT');
        const amount = Math.min(e.amount, MAX_BALANCE - s.resources[e.resource]);
        s.resources[e.resource] += amount;
        (0, logistics_1.recordDelivery)(s, e.x, e.y, e.resource, amount);
        s.lastExpedition = { id: e.id, resource: e.resource, amount, mode: e.mode ?? 'SMALL', endsAtMs: j.endsAtMs };
        s.expeditionHistory = [...(s.expeditionHistory ?? []), { id: e.id, nodeId: e.nodeId, x: e.x, y: e.y, resource: e.resource, amount, mode: e.mode ?? 'SMALL', ...(e.profile ? { profile: e.profile } : {}), atMs: j.endsAtMs, status: 'COMPLETE' }].slice(-24);
        removeExpedition(s, e.id);
        addXp(s, 20);
        break;
    }
} }
/** Bounded record of actual spendable balance movements, not passive stock production. */
function recordTreasury(s, before, id, kind, target, atMs) {
    const delta = zero();
    for (const k of KEYS)
        delta[k] = s.resources[k] - before[k];
    if (KEYS.some(k => delta[k] !== 0))
        s.treasuryLedger = [...(s.treasuryLedger ?? []), { id, kind, target, atMs, delta, balance: { ...s.resources } }].slice(-80);
}
function actionTarget(a) { for (const k of ['weekId', 'region', 'eventId', 'template', 'work', 'task', 'stage', 'season', 'charter', 'building', 'branch', 'resource', 'item', 'offer', 'campaign', 'site', 'goal', 'chapter', 'skin', 'milestone', 'nodeId', 'jobId', 'hero', 'weapon', 'project', 'troop']) {
    const v = a[k];
    if (typeof v === 'string' || typeof v === 'number')
        return String(v);
} return ''; }
function produceThrough(s, until) { const expiry = s.vip.activeUntilMs; if (expiry > s.production.atMs && expiry < until)
    production(s, expiry); production(s, until); }
function advance(s, now) { need(Number.isSafeInteger(now) && now >= 0, 'INVALID_TIME'); now = Math.max(now, s.production.atMs); (0, wildlife_1.expireWild)(s, now); (0, landContests_1.expireDuty)(s, now); (0, cityMarch_1.returnMarch)(s, now); (0, rallies_1.returnRally)(s, now); (0, reinforcements_1.returnSupport)(s, now); advancePersonal(s, now); }
// Personal work cannot release field reservations or settle another worker's battle.
function advancePersonal(s, now) { const due = s.jobs.filter(j => j.endsAtMs <= now).sort((a, b) => a.endsAtMs - b.endsAtMs || a.id.localeCompare(b.id)); for (const j of due) {
    produceThrough(s, Math.max(j.endsAtMs, s.production.atMs));
    const before = { ...s.resources };
    complete(s, j);
    recordTreasury(s, before, j.id, 'COMPLETE_' + j.kind, j.target, j.endsAtMs);
    s.completionLog.push({ id: j.id, kind: j.kind, target: j.target, atMs: j.endsAtMs });
    s.completionLog = s.completionLog.slice(-32);
} s.jobs = s.jobs.filter(j => j.endsAtMs > now); produceThrough(s, now); }
function settle(state, now) { if (!(state.supportDuty?.returnAtMs != null && now >= state.supportDuty.returnAtMs) && !(state.rallyDuty?.returnAtMs != null && now >= state.rallyDuty.returnAtMs) && !(0, cityMarch_1.cityDuties)(state).some(t => t.returnAtMs !== null && now >= t.returnAtMs) && !(state.landDuty && now >= state.landDuty.endsAtMs) && !(state.wildlife?.active && state.wildlife.active.autoVersion !== 1 && now >= state.wildlife.active.expiresAtMs) && !state.jobs.some(j => j.endsAtMs <= now) && !(state.vip.activeUntilMs > state.production.atMs && state.vip.activeUntilMs <= now) && now - state.production.atMs < 60000)
    return state; const s = structuredClone(state); advance(s, now); s.revision++; return s; }
/** Only called by the private deadline worker; the common engine remains the sole source of job results. */
function settlePersonal(state, now) {
    need(Number.isSafeInteger(now) && now >= 0, 'INVALID_TIME');
    if (!state.jobs.some(j => j.endsAtMs <= now) && !(state.vip.activeUntilMs > state.production.atMs && state.vip.activeUntilMs <= now))
        return state;
    const s = structuredClone(state);
    advancePersonal(s, Math.max(now, s.production.atMs));
    s.revision++;
    return s;
}
const int = (v, min, max) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
function fields(a, names) { need(Object.keys(a).length === names.length + 1 && ['type', ...names].every(k => Object.hasOwn(a, k)), 'INVALID_ACTION_FIELDS'); }
function validFormationPlan(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return false;
    const entries = Object.entries(raw);
    return entries.length <= 30 && entries.every(([k, n]) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, 10000));
}
function parseAction(raw) { need(raw && typeof raw === 'object' && !Array.isArray(raw), 'INVALID_ACTION'); const a = raw; need(typeof a.type === 'string', 'INVALID_ACTION'); switch (a.type) {
    case 'STATION_CITY_GARRISON':
        fields(a, ['slot']);
        need(int(a.slot, 1, 3), 'INVALID_GARRISON');
        break;
    case 'REPLENISH_CITY_GARRISON':
    case 'RELEASE_CITY_GARRISON':
        fields(a, []);
        break;
    case 'SET_WAR_DOCTRINE':
        fields(a, ['slot', 'doctrine']);
        need(int(a.slot, 1, 3) && (0, combatDoctrine_1.validDoctrine)(a.doctrine), 'INVALID_DOCTRINE');
        break;
    case 'REPAIR_FORTIFICATION':
    case 'UPGRADE_FORTIFICATION':
        fields(a, []);
        break;
    case 'STATION_REINFORCEMENT':
    case 'SEND_REINFORCEMENT':
        fields(a, ['x', 'y', 'slot', 'targetToken']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.slot, 1, 3) && typeof a.targetToken === 'string' && /^[a-f0-9]{64}$/.test(a.targetToken), 'INVALID_SUPPORT');
        break;
    case 'EXTEND_REINFORCEMENT':
    case 'RECALL_REINFORCEMENT':
    case 'DISMISS_REINFORCEMENT':
        fields(a, ['reinforcementId']);
        need(typeof a.reinforcementId === 'string' && /^[a-f0-9]{64}$/.test(a.reinforcementId), 'INVALID_SUPPORT');
        break;
    case 'BOOST_REINFORCEMENT':
        fields(a, ['reinforcementId', 'phase', 'item']);
        need(typeof a.reinforcementId === 'string' && /^[a-f0-9]{64}$/.test(a.reinforcementId) && (0, marchBoosts_1.validTravelPhase)(a.phase) && (0, marchBoosts_1.validMarchBoostItem)(a.item), 'INVALID_SUPPORT');
        break;
    case 'BOOST_CITY_MARCH':
    case 'BOOST_RALLY_MARCH':
        fields(a, [a.type === 'BOOST_CITY_MARCH' ? 'marchId' : 'rallyId', 'phase', 'item']);
        need(typeof a[a.type === 'BOOST_CITY_MARCH' ? 'marchId' : 'rallyId'] === 'string' && /^[a-f0-9]{64}$/.test(a[a.type === 'BOOST_CITY_MARCH' ? 'marchId' : 'rallyId']) && (0, marchBoosts_1.validTravelPhase)(a.phase) && (0, marchBoosts_1.validMarchBoostItem)(a.item), 'INVALID_MARCH_BOOST');
        break;
    case 'OPEN_RALLY':
        fields(a, ['x', 'y', 'slot', 'targetToken']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.slot, 1, 3) && typeof a.targetToken === 'string' && /^[a-f0-9]{64}$/.test(a.targetToken), 'INVALID_RALLY');
        break;
    case 'JOIN_RALLY':
    case 'LEAVE_RALLY':
    case 'CANCEL_RALLY':
    case 'LAUNCH_RALLY':
    case 'RECALL_RALLY':
        fields(a, a.type === 'JOIN_RALLY' ? ['rallyId', 'rallyRevision', 'slot'] : ['rallyId', 'rallyRevision']);
        need(typeof a.rallyId === 'string' && /^[a-f0-9]{64}$/.test(a.rallyId) && int(a.rallyRevision, 1, Number.MAX_SAFE_INTEGER) && (a.type !== 'JOIN_RALLY' || int(a.slot, 1, 3)), 'INVALID_RALLY');
        break;
    case 'START_CITY_MARCH':
        fields(a, ['x', 'y', 'slot', 'targetToken']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.slot, 1, 3) && typeof a.targetToken === 'string' && /^[a-f0-9]{64}$/.test(a.targetToken), 'INVALID_MARCH');
        break;
    case 'RECALL_CITY_MARCH':
        fields(a, ['marchId']);
        need(typeof a.marchId === 'string' && /^[a-f0-9]{64}$/.test(a.marchId), 'INVALID_MARCH');
        break;
    case 'SET_CITY_GARRISON':
        fields(a, ['slot']);
        need(int(a.slot, 0, 3), 'INVALID_MARCH');
        break;
    case 'OPEN_LAND_CONTEST':
    case 'JOIN_LAND_CONTEST':
    case 'RESOLVE_LAND_CONTEST':
        fields(a, a.type === 'RESOLVE_LAND_CONTEST' ? ['x', 'y', 'landRevision', 'contestRevision'] : ['x', 'y', 'landRevision', 'contestRevision', 'slot']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.landRevision, 0, Number.MAX_SAFE_INTEGER) && int(a.contestRevision, 0, Number.MAX_SAFE_INTEGER) && (a.type === 'RESOLVE_LAND_CONTEST' || int(a.slot, 1, 3)), 'INVALID_CONTEST');
        break;
    case 'OPEN_SEAT_FUND':
    case 'CLAIM_SEAT_FUND':
    case 'CLOSE_SEAT_FUND':
    case 'SUPPORT_REGIONAL_SEAT':
    case 'CLAIM_REGIONAL_SEAT':
        fields(a, ['region', 'week', 'seatRevision']);
        need((0, provinces_1.validProvince)(a.region) && int(a.week, 1, Number.MAX_SAFE_INTEGER) && int(a.seatRevision, 0, 6000), 'INVALID_SEAT');
        break;
    case 'CLAIM_LAND':
    case 'PLANT_FLAG':
    case 'UPGRADE_FLAG':
    case 'DEVELOP_LAND':
    case 'RELEASE_LAND':
        fields(a, ['x', 'y', 'landRevision']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.landRevision, 0, Number.MAX_SAFE_INTEGER), 'INVALID_LAND');
        break;
    case 'START_WILD_AUTO':
    case 'START_WILD':
        fields(a, ['x', 'y', 'spawnRevision', 'slot']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && int(a.spawnRevision, 0, Number.MAX_SAFE_INTEGER) && int(a.slot, 1, 3), 'INVALID_WILD');
        break;
    case 'FINISH_WILD':
    case 'CANCEL_WILD':
        fields(a, ['x', 'y', 'jobId']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999) && typeof a.jobId === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(a.jobId), 'INVALID_WILD');
        break;
    case 'TRANSFER_KINGDOM':
        fields(a, ['destination']);
        need((0, kingdoms_1.validKingdom)(a.destination), 'KINGDOM_DESTINATION');
        break;
    case 'RELOCATE_CITY':
        fields(a, ['x', 'y']);
        need(int(a.x, 0, 999) && int(a.y, 0, 999), 'KINGDOM_DESTINATION');
        break;
    case 'POST_EXCHANGE':
        fields(a, ['give', 'tier']);
        need((0, exchange_1.validExchangeResource)(a.give) && int(a.tier, 1, 4), 'INVALID_EXCHANGE');
        break;
    case 'ACCEPT_EXCHANGE':
    case 'CANCEL_EXCHANGE':
        fields(a, ['offerId']);
        need((0, exchange_1.validExchangeId)(a.offerId), 'INVALID_EXCHANGE');
        break;
    case 'ACCEPT_TREATY_EXCHANGE':
        fields(a, ['offerId', 'partnerTag', 'pactRevision']);
        need((0, exchange_1.validExchangeId)(a.offerId) && typeof a.partnerTag === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(a.partnerTag) && int(a.pactRevision, 1, Number.MAX_SAFE_INTEGER), 'INVALID_EXCHANGE');
        break;
    case 'CLAIM_PALACE_PRIZE':
        fields(a, ['weekId', 'tier']);
        need(int(a.weekId, 0, Number.MAX_SAFE_INTEGER) && int(a.tier, 1, 4), 'INVALID_PALACE_PRIZE');
        break;
    case 'START_FRONTIER':
        fields(a, ['region', 'tier', 'slot']);
        need((0, logistics_1.validRegion)(a.region) && int(a.tier, 1, 3) && int(a.slot, 1, 3), 'INVALID_FRONTIER');
        break;
    case 'CANCEL_FRONTIER':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length > 0 && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'CLAIM_FRONTIER':
    case 'CLAIM_FRONTIER_COMMUNITY':
        fields(a, ['region', 'tier']);
        need((0, logistics_1.validRegion)(a.region) && int(a.tier, 1, 3), 'INVALID_FRONTIER');
        break;
    case 'REPORT_FRONTIER':
        fields(a, ['region']);
        need((0, logistics_1.validRegion)(a.region), 'INVALID_FRONTIER');
        break;
    case 'UPGRADE_LOGISTICS_STATION':
        fields(a, ['region']);
        need((0, logistics_1.validRegion)(a.region), 'INVALID_REGION');
        break;
    case 'ENROLL_OCCASION':
    case 'REPORT_OCCASION':
        fields(a, ['eventId']);
        need((0, occasions_1.validEventId)(a.eventId), 'INVALID_OCCASION');
        break;
    case 'CLAIM_OCCASION':
        fields(a, ['template', 'tier', 'claimNumber']);
        need(!!(0, occasions_1.occasionTemplate)(a.template) && int(a.tier, 1, 3) && int(a.claimNumber, 1, Number.MAX_SAFE_INTEGER), 'INVALID_OCCASION_REWARD');
        break;
    case 'PLEDGE_LOCAL_PROVINCE':
    case 'CLAIM_LOCAL_PROVINCE':
        fields(a, ['work', 'tier']);
        need(!!(0, provinces_2.provinceWork)(a.work) && int(a.tier, 1, 4), 'INVALID_PROVINCE_COMMAND');
        break;
    case 'CLAIM_DAILY':
        fields(a, ['task', 'claimNumber']);
        need((0, daily_1.dailyId)(a.task) && int(a.claimNumber, 1, Number.MAX_SAFE_INTEGER), 'INVALID_DAILY_TASK');
        break;
    case 'START_BANNER_TRIAL':
        fields(a, ['stage', 'slot']);
        need(!!(0, trials_1.trialStage)(a.stage) && int(a.slot, 1, 3), 'INVALID_TRIAL');
        break;
    case 'CANCEL_BANNER_TRIAL':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length > 0 && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'CLAIM_BANNER_TRIAL':
        fields(a, ['stage']);
        need(!!(0, trials_1.trialStage)(a.stage), 'INVALID_TRIAL');
        break;
    case 'ENROLL_SEASON':
        fields(a, ['season', 'week']);
        need(!!(0, season_1.seasonRoute)(a.season) && int(a.week, 0, Number.MAX_SAFE_INTEGER), 'INVALID_SEASON_ROUTE');
        break;
    case 'CLAIM_SEASON':
        fields(a, ['season', 'tier', 'claimNumber']);
        need(!!(0, season_1.seasonRoute)(a.season) && int(a.tier, 1, 3) && int(a.claimNumber, 1, Number.MAX_SAFE_INTEGER), 'INVALID_SEASON_REWARD');
        break;
    case 'CLAIM_CHARTER':
        fields(a, ['charter']);
        need(!!(0, charters_1.charterById)(a.charter), 'INVALID_CHARTER');
        break;
    case 'CLAIM_HERO_HONOR':
        fields(a, ['honor']);
        need((0, catalog_1.has)(characterProgress_1.HERO_HONORS, a.honor), 'INVALID_HERO_HONOR');
        break;
    case 'SET_ROYAL_TITLE':
        fields(a, ['title']);
        need((0, court_1.isTitle)(a.title), 'INVALID_TITLE');
        break;
    case 'BUILD_HERITAGE':
        fields(a, ['project']);
        need((0, catalog_1.has)(heritage_1.HERITAGE, a.project), 'INVALID_HERITAGE');
        break;
    case 'ACCEPT_DELIVERY':
        fields(a, ['offer']);
        need(!!(0, civic_1.offerById)(a.offer), 'INVALID_OFFER');
        break;
    case 'CANCEL_DELIVERY':
    case 'CLAIM_DELIVERY':
        fields(a, ['offer']);
        need(typeof a.offer === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(a.offer), 'INVALID_OFFER');
        break;
    case 'START_CAMPAIGN':
        fields(a, ['campaign']);
        need(!!(0, civic_1.campaignById)(a.campaign), 'INVALID_CAMPAIGN');
        break;
    case 'CLAIM_CAMPAIGN':
        fields(a, ['campaign', 'tier']);
        need(typeof a.campaign === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(a.campaign) && int(a.tier, 1, 3), 'INVALID_CAMPAIGN');
        break;
    case 'STUDY_ACADEMY':
        fields(a, ['study']);
        need((0, catalog_1.has)(academy_1.ACADEMY, a.study), 'INVALID_STUDY');
        break;
    case 'START_ROYAL_JOURNEY':
        fields(a, ['site', 'slot']);
        need(!!(0, adventures_1.siteById)(a.site) && int(a.slot, 1, 3), 'INVALID_JOURNEY');
        break;
    case 'CANCEL_ROYAL_JOURNEY':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'CLAIM_ROYAL_LETTER':
        fields(a, ['site']);
        need(!!(0, adventures_1.siteById)(a.site), 'INVALID_SITE');
        break;
    case 'UPGRADE_HAZM':
    case 'UPGRADE_BUILDING':
        fields(a, ['building']);
        need((0, exports.isBuilding)(a.building), 'INVALID_BUILDING');
        break;
    case 'COLLECT':
        fields(a, []);
        break;
    case 'COLLECT_RESOURCE':
        fields(a, ['resource']);
        need(KEYS.includes(a.resource), 'INVALID_RESOURCE');
        break;
    case 'SET_FORMATION_PLAN':
        fields(a, ['slot', 'hero', 'units']);
        need(int(a.slot, 1, 3) && int(a.hero, 0, 10) && validFormationPlan(a.units), 'INVALID_FORMATION');
        break;
    case 'SET_FORMATION_UNIT':
        fields(a, ['slot', 'troop', 'tier', 'amount']);
        need(int(a.slot, 1, 3) && (0, catalog_1.has)(catalog_1.TROOPS, a.troop) && a.troop !== 'SIEGE' && int(a.tier, 1, 10) && int(a.amount, 0, 10000), 'INVALID_FORMATION');
        break;
    case 'SET_FORMATION_HERO':
        fields(a, ['slot', 'hero']);
        need(int(a.slot, 1, 3) && int(a.hero, 0, 10), 'INVALID_FORMATION');
        break;
    case 'CLEAR_FORMATION':
        fields(a, ['slot']);
        need(int(a.slot, 1, 3), 'INVALID_FORMATION');
        break;
    case 'CLAIM_WEEKLY':
        fields(a, ['goal']);
        need((0, catalog_1.has)(activities_1.WEEKLY, a.goal), 'INVALID_GOAL');
        break;
    case 'CLAIM_GOAL':
        fields(a, ['goal']);
        need((0, catalog_1.has)(activities_1.GOALS, a.goal), 'INVALID_GOAL');
        break;
    case 'HEAL_GROUP':
        fields(a, ['priority', 'amount']);
        need((0, hospital_1.validHospitalPriority)(a.priority) && int(a.amount, 1, 10000), 'INVALID_TREATMENT');
        break;
    case 'TRAIN':
    case 'HEAL':
        fields(a, ['troop', 'tier', 'amount']);
        need((0, catalog_1.has)(catalog_1.TROOPS, a.troop) && int(a.tier, 1, 10) && int(a.amount, 1, 10000), 'INVALID_TROOPS');
        break;
    case 'PROMOTE':
        fields(a, Object.hasOwn(a, 'toTier') ? ['troop', 'tier', 'amount', 'toTier'] : ['troop', 'tier', 'amount']);
        need((0, catalog_1.has)(catalog_1.TROOPS, a.troop) && int(a.tier, 1, 9) && int(a.amount, 1, 10000) && (!Object.hasOwn(a, 'toTier') || (int(a.toTier, 2, 10) && Number(a.toTier) > Number(a.tier))), 'INVALID_TROOPS');
        break;
    case 'VIP_ACTIVATE':
        fields(a, ['item']);
        need((0, catalog_1.has)(catalog_1.ITEMS, a.item) && a.item.startsWith('VIP_'), 'INVALID_VIP');
        break;
    case 'HERO_XP':
        fields(a, ['hero']);
        need(int(a.hero, 1, 10), 'INVALID_HERO');
        break;
    case 'CLAIM_SUPPLY':
        fields(a, []);
        break;
    case 'BUY_ITEM':
        fields(a, ['item', 'amount']);
        need((0, catalog_1.has)(catalog_1.GOLD_SHOP, a.item) && int(a.amount, 1, 100), 'INVALID_SHOP_ITEM');
        break;
    case 'CANCEL_JOB':
        fields(a, ['jobId']);
        need(typeof a.jobId === 'string' && a.jobId.length <= 80, 'INVALID_JOB');
        break;
    case 'REFINE_WEAPON':
        fields(a, ['weapon']);
        need(int(a.weapon, 1, 4), 'INVALID_WEAPON');
        break;
    case 'UPGRADE_SKIN':
        fields(a, ['skin']);
        need((0, catalog_1.has)(catalog_1.SKINS, a.skin) && a.skin !== 'DEFAULT', 'INVALID_SKIN');
        break;
    case 'BUY_SKIN':
    case 'EQUIP_SKIN':
        fields(a, ['skin']);
        need((0, catalog_1.has)(catalog_1.SKINS, a.skin), 'INVALID_SKIN');
        break;
    case 'RECRUIT_HERO':
    case 'UPGRADE_HERO':
    case 'STAR_HERO':
    case 'HERO_SKILL':
    case 'EQUIP_HERO':
        fields(a, ['hero']);
        need(int(a.hero, a.type === 'EQUIP_HERO' ? 0 : 1, 10), 'INVALID_HERO');
        break;
    case 'ASSIGN_WEAPON':
        fields(a, ['hero', 'weapon']);
        need(int(a.hero, 1, 10) && int(a.weapon, 0, 4), 'INVALID_ASSIGNMENT');
        break;
    case 'CRAFT_WEAPON':
    case 'UPGRADE_WEAPON':
    case 'EQUIP_WEAPON':
        fields(a, ['weapon']);
        need(int(a.weapon, a.type === 'EQUIP_WEAPON' ? 0 : 1, 4), 'INVALID_WEAPON');
        break;
    case 'RESEARCH':
    case 'COMMANDER_SKILL':
        fields(a, ['branch']);
        need(catalog_1.RESEARCH.includes(a.branch), 'INVALID_BRANCH');
        break;
    case 'SPEEDUP':
        fields(a, ['jobId', 'item']);
        need(typeof a.jobId === 'string' && a.jobId.length <= 80 && (0, catalog_1.has)(catalog_1.ITEMS, a.item) && a.item.startsWith('SPEED_'), 'INVALID_SPEEDUP');
        break;
    case 'SHIELD':
        fields(a, ['item']);
        need((0, catalog_1.has)(catalog_1.ITEMS, a.item) && a.item.startsWith('SHIELD_'), 'INVALID_SHIELD');
        break;
    case 'XP_BOOK':
        fields(a, []);
        break;
    case 'CLAIM_MILESTONE':
        fields(a, ['milestone']);
        need((0, catalog_1.has)(rewards_1.MILESTONES, a.milestone), 'INVALID_MILESTONE');
        break;
    case 'CLAIM_ROYAL_CHAPTER':
        fields(a, ['chapter']);
        need(!!(0, royal_1.chapterById)(a.chapter), 'INVALID_CHAPTER');
        break;
    case 'CANCEL_EXPEDITION':
        if (Object.hasOwn(a, 'jobId')) {
            fields(a, ['jobId']);
            need(typeof a.jobId === 'string' && a.jobId.length > 0 && a.jobId.length <= 80, 'INVALID_JOB');
        }
        else
            fields(a, []);
        break;
    case 'EXPLORE_CARAVAN':
        need((0, world_1.caravanMode)(a.mode), 'INVALID_CARAVAN');
        fields(a, ['nodeId', 'mode']);
        need(typeof a.nodeId === 'string' && /^\d{1,2}_\d{1,2}_[0-2]$/.test(a.nodeId), 'INVALID_NODE');
        break;
    case 'EXPLORE':
        fields(a, ['nodeId']);
        need(typeof a.nodeId === 'string' && /^\d{1,2}_\d{1,2}_[0-2]$/.test(a.nodeId), 'INVALID_NODE');
        break;
    default: throw new GameError('UNKNOWN_ACTION');
} return a; }
function grantBoundedResources(s, c) { const actual = { ...c }; for (const k of KEYS) {
    need(Number.isSafeInteger(c[k]) && c[k] >= 0, 'INVALID_BALANCE');
    actual[k] = Math.min(c[k], MAX_BALANCE - s.resources[k]);
} add(s, actual); return actual; }
function grantGift(s, g) { add(s, g.resources); for (const [key, n] of Object.entries(g.items)) {
    const k = key;
    need(Number.isSafeInteger(s.inventory[k] + n), 'INVENTORY_LIMIT');
    s.inventory[k] += n;
} if (g.hero !== undefined) {
    const h = s.heroes[String(g.hero)];
    need(h && Number.isSafeInteger(h.shards + (g.shards ?? 0)), 'INVENTORY_LIMIT');
    h.shards += g.shards ?? 0;
} }
function civicAction(f) { try {
    f();
}
catch (e) {
    throw new GameError(e.message);
} }
function use(s, i) { need(s.inventory[i] > 0, 'ITEM_NOT_OWNED'); s.inventory[i]--; }
function job(s, id, kind, target, amount, c, ms, now, source) { need(!(0, strategy_2.jobQueueBusy)(s, kind, target), 'QUEUE_BUSY'); pay(s, c); s.jobs.push({ id, kind, target, amount, startsAtMs: now, endsAtMs: now + Math.max(1000, Math.ceil(ms * 100 / speed(s, kind, target, now) / 1000) * 1000), ruleset: catalog_1.RULESET, cost: c, ...(source ? { source } : {}) }); }
// Only the dedicated server transaction may supply a SHARED province ledger.
function applyProvinceCommand(state, ledger, raw, id, now) {
    const s = structuredClone(state);
    advance(s, now);
    now = Math.max(now, s.production.atMs);
    const before = { ...s.resources }, result = applyProvinceMutation(s, ledger, raw, now);
    recordTreasury(s, before, id, 'PROVINCE_' + raw.type, raw.work, now);
    s.revision = state.revision + 1;
    return { state: s, ledger: result };
}
function applyProvinceMutation(s, ledger, raw, now) {
    let result;
    civicAction(() => { result = (0, provinces_2.provinceTransition)(s, ledger, raw, now); });
    const r = result;
    pay(s, r.cost);
    if (r.gift) {
        grantGift(s, r.gift);
        addXp(s, 100);
    }
    s.province = r.player;
    return r.ledger;
}
function applyAction(state, raw, id, now, calendar, frontierContext, prizeContext) {
    const a = parseAction(raw);
    const s = structuredClone(state);
    advance(s, now);
    now = Math.max(now, s.production.atMs);
    const balanceBefore = { ...s.resources };
    switch (a.type) {
        case 'SET_WAR_DOCTRINE': {
            const slot = a.slot;
            need(!(0, combatDoctrine_1.doctrineBusy)(s, slot), 'FORMATION_OR_HERO_AWAY');
            (s.warDoctrines ?? (s.warDoctrines = {}))[String(slot)] = a.doctrine;
            break;
        }
        case 'REPAIR_FORTIFICATION': {
            const q = (0, combatDoctrine_1.repairQuote)(s);
            need(q.eligible, q.blockers[0] ?? 'FORTIFICATION_REPAIR_UNNEEDED');
            job(s, id, 'FORTIFICATION_REPAIR', 'WALLS', q.damage, q.resources, q.durationMs, now);
            break;
        }
        case 'UPGRADE_FORTIFICATION': {
            const q = (0, combatDoctrine_1.fortificationQuote)(s);
            need(q.eligible, q.blockers[0] ?? 'FORTIFICATION_REQUIREMENTS');
            job(s, id, 'FORTIFICATION', 'WALLS', 1, q.resources, q.durationMs, now);
            break;
        }
        case 'STATION_CITY_GARRISON':
        case 'REPLENISH_CITY_GARRISON':
        case 'RELEASE_CITY_GARRISON':
        case 'STATION_REINFORCEMENT':
        case 'EXTEND_REINFORCEMENT':
        case 'SEND_REINFORCEMENT':
        case 'RECALL_REINFORCEMENT':
        case 'DISMISS_REINFORCEMENT':
        case 'BOOST_REINFORCEMENT':
        case 'BOOST_CITY_MARCH':
        case 'BOOST_RALLY_MARCH':
        case 'OPEN_RALLY':
        case 'JOIN_RALLY':
        case 'LEAVE_RALLY':
        case 'CANCEL_RALLY':
        case 'LAUNCH_RALLY':
        case 'RECALL_RALLY':
        case 'START_CITY_MARCH':
        case 'RECALL_CITY_MARCH':
        case 'SET_CITY_GARRISON':
        case 'OPEN_LAND_CONTEST':
        case 'JOIN_LAND_CONTEST':
        case 'RESOLVE_LAND_CONTEST':
        case 'OPEN_SEAT_FUND':
        case 'CLAIM_SEAT_FUND':
        case 'CLOSE_SEAT_FUND':
        case 'SUPPORT_REGIONAL_SEAT':
        case 'CLAIM_REGIONAL_SEAT':
        case 'CLAIM_LAND':
        case 'PLANT_FLAG':
        case 'UPGRADE_FLAG':
        case 'DEVELOP_LAND':
        case 'RELEASE_LAND':
        case 'START_WILD_AUTO':
        case 'START_WILD':
        case 'FINISH_WILD':
        case 'CANCEL_WILD': throw new GameError('WORLD_SHARED_ONLY');
        case 'TRANSFER_KINGDOM':
        case 'RELOCATE_CITY': throw new GameError('KINGDOM_SHARED_ONLY');
        case 'START_FRONTIER':
            civicAction(() => { s.jobs.push((0, frontier_1.startFrontier)(s, a.region, a.tier, a.slot, id, now)); });
            break;
        case 'CANCEL_FRONTIER': {
            const j = s.jobs.find(j => j.kind === 'FRONTIER' && j.id === a.jobId);
            need(j, 'FRONTIER_NOT_ACTIVE');
            civicAction(() => (0, frontier_1.cancelFrontier)(s, j.id, now));
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'POST_EXCHANGE':
        case 'ACCEPT_EXCHANGE':
        case 'ACCEPT_TREATY_EXCHANGE':
        case 'CANCEL_EXCHANGE': throw new GameError('EXCHANGE_SHARED_ONLY');
        case 'CLAIM_PALACE_PRIZE':
            civicAction(() => grantGift(s, (0, palaceCampaign_1.palacePrize)(s, a.weekId, a.tier, prizeContext)));
            break;
        case 'CLAIM_FRONTIER':
            civicAction(() => grantGift(s, (0, frontier_1.frontierGift)(s, a.region, a.tier)));
            break;
        case 'REPORT_FRONTIER':
            need(s.sharedRealmPoints !== undefined && (0, frontier_1.frontierRegion)(s, a.region).earned.length > 0, 'FRONTIER_REPORT_UNAVAILABLE');
            break;
        case 'CLAIM_FRONTIER_COMMUNITY':
            civicAction(() => grantGift(s, (0, frontier_1.frontierCommunityGift)(s, a.region, a.tier, frontierContext)));
            break;
        case 'UPGRADE_LOGISTICS_STATION': {
            const region = a.region, q = (0, logistics_1.stationQuote)(s, region);
            need(q, 'LEVEL_LIMIT');
            need(q.met, 'LOGISTICS_REQUIREMENTS');
            job(s, id, 'LOGISTICS', String(region), q.level, q.cost, q.durationMs, now);
            break;
        }
        case 'ENROLL_OCCASION':
            civicAction(() => { s.activities ??= (0, activities_1.freshActivities)(); need(s.sharedRealmPoints === undefined || calendar !== undefined, 'OCCASION_SERVER_CALENDAR_REQUIRED'); (0, occasions_1.enrollOccasion)(s, a.eventId, now, calendar ?? (0, occasions_1.defaultCalendar)(now), s.sharedRealmPoints === undefined ? 'PERSONAL' : 'SHARED'); });
            break;
        case 'REPORT_OCCASION':
            need(s.sharedRealmPoints !== undefined && calendar !== undefined, 'OCCASION_SHARED_ONLY');
            need((0, occasions_1.checkOccasions)(s.activities, 'SHARED')?.active.id === a.eventId, 'OCCASION_NOT_ENROLLED');
            break;
        case 'CLAIM_OCCASION':
            civicAction(() => grantGift(s, (0, occasions_1.occasionGift)(s.activities, a.template, a.tier, a.claimNumber)));
            break;
        case 'PLEDGE_LOCAL_PROVINCE':
        case 'CLAIM_LOCAL_PROVINCE': {
            need(s.sharedRealmPoints === undefined && s.province?.mode !== 'SHARED', 'PROVINCE_LOCAL_ONLY');
            const l = (0, provinces_2.localProvince)(s);
            need(l, 'JOIN_WORLD_REQUIRED');
            applyProvinceMutation(s, l, { type: a.type === 'PLEDGE_LOCAL_PROVINCE' ? 'PLEDGE' : 'CLAIM', region: l.region, work: a.work, tier: a.tier }, now);
            break;
        }
        case 'CLAIM_DAILY':
            civicAction(() => grantGift(s, (0, daily_1.dailyGift)(s.activities ?? (s.activities = (0, activities_1.freshActivities)()), a.task, a.claimNumber)));
            break;
        case 'START_BANNER_TRIAL':
            civicAction(() => { s.jobs.push((0, trials_1.startTrial)(s, a.stage, a.slot, id, now)); });
            break;
        case 'CANCEL_BANNER_TRIAL': {
            const j = s.jobs.find(j => j.kind === 'BANNER_TRIAL' && j.id === a.jobId);
            need(j, 'TRIAL_NOT_ACTIVE');
            civicAction(() => (0, trials_1.cancelTrial)(s, j.id, now));
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'CLAIM_BANNER_TRIAL':
            civicAction(() => grantGift(s, (0, trials_1.trialGift)(s, a.stage)));
            break;
        case 'ENROLL_SEASON':
            civicAction(() => { s.activities ??= (0, activities_1.freshActivities)(); (0, season_1.enrollSeason)(s, a.season, a.week, now); });
            break;
        case 'CLAIM_SEASON':
            civicAction(() => grantGift(s, (0, season_1.seasonGift)(s.activities, a.season, a.tier, a.claimNumber)));
            break;
        case 'SET_ROYAL_TITLE': {
            const title = a.title;
            need(title === 'NONE' || (0, court_1.titleView)(s).entries.some(t => t.id === title && t.unlocked), 'TITLE_LOCKED');
            s.royalTitle = title;
            break;
        }
        case 'CLAIM_CHARTER': {
            const c = (0, charters_1.charterView)(s).entries.find(c => c.id === a.charter);
            need(!c.claimed, 'ALREADY_CLAIMED');
            need(c.ready, 'CHARTER_LOCKED');
            grantGift(s, c.reward);
            (s.claimedCharters ?? (s.claimedCharters = [])).push(c.id);
            break;
        }
        case 'BUILD_HERITAGE': {
            const key = a.project, q = (0, heritage_1.heritageQuote)(s, key);
            need(q, 'LEVEL_LIMIT');
            need((0, realm_1.realmLevelForState)(s) >= q.requiredRealm, 'REALM_LEVEL_REQUIRED');
            need(s.buildings.CASTLE >= q.castle && s.research[q.branch] >= q.basicLevel && (!q.requires || (0, heritage_1.heritageLevel)(s, q.requires) >= q.requiresLevel), 'HERITAGE_REQUIREMENTS');
            job(s, id, 'HERITAGE', key, 1, q.resources, q.durationMs, now);
            break;
        }
        case 'ACCEPT_DELIVERY':
            civicAction(() => { s.jobs.push((0, civic_1.startDelivery)(s, a.offer, id, now)); });
            break;
        case 'CANCEL_DELIVERY':
            civicAction(() => (0, civic_1.cancelDelivery)(s, a.offer));
            break;
        case 'CLAIM_DELIVERY':
            civicAction(() => grantGift(s, (0, civic_1.deliveryGift)(s, a.offer, now)));
            break;
        case 'START_CAMPAIGN':
            civicAction(() => (0, civic_1.enroll)(s, a.campaign));
            break;
        case 'CLAIM_CAMPAIGN':
            civicAction(() => grantGift(s, (0, civic_1.campaignGift)(s, a.campaign, a.tier)));
            break;
        case 'STUDY_ACADEMY': {
            const key = a.study, q = (0, academy_1.studyQuote)(s, key);
            need(q, 'LEVEL_LIMIT');
            need(s.buildings.CASTLE >= q.castle && s.research[q.branch] >= q.basicLevel, 'RESEARCH_REQUIREMENTS');
            job(s, id, 'ACADEMY', key, 1, q.resources, q.durationMs, now);
            break;
        }
        case 'START_ROYAL_JOURNEY': {
            try {
                s.jobs.push((0, adventures_1.launch)(s, a.site, a.slot, id, now));
            }
            catch (e) {
                throw new GameError(e.message);
            }
            break;
        }
        case 'CANCEL_ROYAL_JOURNEY': {
            const j = s.jobs.find(j => j.id === a.jobId && j.kind === 'ROYAL_JOURNEY');
            need(j, 'JOURNEY_NOT_FOUND');
            (0, adventures_1.cancelJourney)(s, j.id);
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'CLAIM_ROYAL_LETTER': {
            const m = (0, adventures_1.letter)(s, a.site);
            need(m && !m.claimed, 'MAIL_NOT_AVAILABLE');
            add(s, m.reward.resources);
            for (const [key, n] of Object.entries(m.reward.items)) {
                const k = key;
                need(Number.isSafeInteger(s.inventory[k] + n), 'INVENTORY_LIMIT');
                s.inventory[k] += n;
            }
            const h = s.heroes[String(m.reward.hero)];
            need(Number.isSafeInteger(h.shards + m.reward.shards), 'INVENTORY_LIMIT');
            h.shards += m.reward.shards;
            m.claimed = true;
            break;
        }
        case 'UPGRADE_HAZM': {
            const b = a.building, q = (0, realm_1.hazmQuote)(s, b);
            need(q, 'LEVEL_LIMIT');
            need(q.ready, q.blockers[0] ?? 'HAZM_REQUIREMENTS');
            job(s, id, 'HAZM', b, 1, q.cost, q.durationMs, now);
            break;
        }
        case 'UPGRADE_BUILDING': {
            const b = a.building, l = s.buildings[b];
            need(b === 'CASTLE' || l < s.buildings.CASTLE, 'CASTLE_LEVEL_REQUIRED');
            const q = quote(b, l), req = (0, strategy_2.prerequisites)(b, l + 1);
            for (const [key, level] of Object.entries(req.buildings))
                need(s.buildings[key] >= level, 'BUILDING_REQUIREMENT:' + key + ':' + level);
            need(s.research.CONSTRUCTION >= req.research, 'RESEARCH_REQUIREMENTS');
            if (req.medals) {
                need(s.inventory.DEVELOPMENT_MEDAL >= req.medals, 'MEDAL_REQUIRED');
                s.inventory.DEVELOPMENT_MEDAL -= req.medals;
            }
            job(s, id, 'BUILD', b, 1, q.cost, q.durationMs, now);
            break;
        }
        case 'CLAIM_ROYAL_CHAPTER': {
            const c = (0, royal_1.chapterById)(a.chapter);
            const view = (0, royal_1.royalChapters)(s).find(x => x.id === c.id);
            need(!view.claimed, 'ALREADY_CLAIMED');
            need(view.ready, 'CHAPTER_LOCKED');
            add(s, c.resources);
            for (const [key, n] of Object.entries(c.items)) {
                const k = key;
                need(Number.isSafeInteger(s.inventory[k] + n), 'INVENTORY_LIMIT');
                s.inventory[k] += n;
            }
            const h = s.heroes[String(c.hero)];
            need(Number.isSafeInteger(h.shards + c.shards), 'INVENTORY_LIMIT');
            h.shards += c.shards;
            (s.royalChapters ?? (s.royalChapters = [])).push(c.id);
            break;
        }
        case 'CANCEL_EXPEDITION': {
            const fleet = (0, world_1.activeExpeditions)(s);
            need(a.jobId !== undefined || fleet.length <= 1, 'EXPEDITION_ID_REQUIRED');
            const e = a.jobId === undefined ? fleet[0] : fleet.find(e => e.id === a.jobId);
            const j = s.jobs.find(j => j.id === e?.id && j.kind === 'EXPLORE');
            need(e && j, 'EXPEDITION_NOT_FOUND');
            add(s, j.cost);
            s.jobs = s.jobs.filter(j => j.id !== e.id);
            s.expeditionHistory = [...(s.expeditionHistory ?? []), { id: e.id, nodeId: e.nodeId, x: e.x, y: e.y, resource: e.resource, amount: 0, mode: e.mode ?? 'SMALL', ...(e.profile ? { profile: e.profile } : {}), atMs: now, status: 'CANCELLED' }].slice(-24);
            removeExpedition(s, e.id);
            break;
        }
        case 'COLLECT':
        case 'COLLECT_RESOURCE': {
            const keys = a.type === 'COLLECT' ? KEYS : [a.resource];
            const collected = zero();
            for (const k of keys)
                collected[k] = s.production.pending[k];
            add(s, collected);
            (0, activities_1.count)(s.activities ?? (s.activities = (0, activities_1.freshActivities)()), 'collect', KEYS.reduce((n, k) => n + collected[k], 0), now);
            for (const k of keys)
                s.production.pending[k] = 0;
            break;
        }
        case 'SET_FORMATION_PLAN': {
            const slot = a.slot, hero = a.hero, units = a.units;
            need(!(0, cityMarch_1.marchSlotBusy)(s, slot, 0), 'FORMATION_OR_HERO_AWAY');
            need(!hero || s.heroes[String(hero)]?.unlocked, 'HERO_REQUIREMENTS');
            need(Object.values(units).reduce((n, v) => n + v, 0) <= (0, formations_1.formationCapacity)(s), 'FORMATION_CAPACITY');
            for (const [k, n] of Object.entries(units))
                need(n <= (s.troops[k]?.available ?? 0), 'NOT_ENOUGH_AVAILABLE');
            (s.formations ?? (s.formations = {}))[String(slot)] = { hero, units: { ...units } };
            break;
        }
        case 'SET_FORMATION_UNIT': {
            need(!(0, cityMarch_1.marchSlotBusy)(s, a.slot, 0), 'FORMATION_OR_HERO_AWAY');
            const f = (0, formations_1.getFormation)(s, a.slot), key = `${a.troop}:${a.tier}`, n = a.amount;
            need(n <= (s.troops[key]?.available ?? 0), 'NOT_ENOUGH_AVAILABLE');
            if (n === 0)
                delete f.units[key];
            else
                f.units[key] = n;
            need(Object.values(f.units).reduce((total, v) => total + v, 0) <= (0, formations_1.formationCapacity)(s), 'FORMATION_CAPACITY');
            (s.formations ?? (s.formations = {}))[String(a.slot)] = f;
            break;
        }
        case 'SET_FORMATION_HERO': {
            need(!(0, cityMarch_1.marchSlotBusy)(s, a.slot, 0), 'FORMATION_OR_HERO_AWAY');
            const h = a.hero;
            need(!h || s.heroes[String(h)].unlocked, 'HERO_REQUIREMENTS');
            const f = (0, formations_1.getFormation)(s, a.slot);
            f.hero = h;
            (s.formations ?? (s.formations = {}))[String(a.slot)] = f;
            break;
        }
        case 'CLEAR_FORMATION':
            need(!(0, cityMarch_1.marchSlotBusy)(s, a.slot, 0), 'FORMATION_OR_HERO_AWAY');
            delete (s.formations ?? (s.formations = {}))[String(a.slot)];
            break;
        case 'CLAIM_WEEKLY': {
            const k = a.goal, g = activities_1.WEEKLY[k], activity = s.activities ?? (s.activities = (0, activities_1.freshActivities)()), w = activity.weekly = (0, activities_1.weeklyAt)(activity, now);
            need((w.earned[k] ?? 0) > (w.claimed[k] ?? 0), 'GOAL_LOCKED');
            add(s, g.resources);
            s.inventory[g.item] += g.count;
            w.claimed[k] = (w.claimed[k] ?? 0) + 1;
            break;
        }
        case 'CLAIM_GOAL': {
            const id = a.goal, g = activities_1.GOALS[id], activity = s.activities ?? (s.activities = (0, activities_1.freshActivities)());
            need(!activity.claimed.includes(id), 'ALREADY_CLAIMED');
            need((activity.counts[g.counter] ?? 0) >= g.target, 'GOAL_LOCKED');
            add(s, g.resources);
            s.inventory[g.item] += g.count;
            activity.claimed.push(id);
            break;
        }
        case 'HEAL_GROUP': {
            const q = (0, hospital_1.treatmentQuote)(s, a.priority, a.amount, now);
            need(q.eligible, q.blockers[0] ?? 'INVALID_TREATMENT');
            for (const [k, n] of Object.entries(q.units))
                stack(s, k).wounded -= n;
            job(s, id, 'HEAL_GROUP', 'HOSPITAL', q.requested, q.cost, q.durationMs, now);
            s.jobs.at(-1).treatment = q.units;
            break;
        }
        case 'TRAIN':
        case 'HEAL': {
            const t = a.troop, tier = a.tier, n = a.amount, key = `${t}:${tier}`, healing = a.type === 'HEAL';
            need(n <= (0, strategy_2.troopBatchLimit)(s, t, healing ? 'HEAL' : 'TRAIN'), 'CAPACITY');
            if (!healing) {
                need(t !== 'SIEGE', 'SIEGE_NOT_ENABLED');
                need((0, realm_1.troopTierView)(s, t, tier).unlocked, 'TIER_LOCKED');
                need((0, strategy_2.camp)(s, now).free >= n, 'CAMP_CAPACITY');
            }
            else {
                need(stack(s, key).wounded >= n, 'NOT_ENOUGH_WOUNDED');
                stack(s, key).wounded -= n;
            }
            const q = (0, strategy_2.troopWorkTerms)(t, tier, n, healing);
            job(s, id, healing ? 'HEAL' : 'TRAIN', key, n, q.cost, q.durationMs, now);
            break;
        }
        case 'PROMOTE': {
            const t = a.troop, tier = a.tier, n = a.amount, target = (a.toTier ?? tier + 1);
            need(t !== 'SIEGE', 'SIEGE_NOT_ENABLED');
            const from = `${t}:${tier}`, to = `${t}:${target}`;
            need((0, realm_1.troopTierView)(s, t, target).unlocked, 'TIER_LOCKED');
            need(n <= (0, strategy_2.troopBatchLimit)(s, t, 'PROMOTE'), 'CAPACITY');
            need(stack(s, from).available >= n, 'NOT_ENOUGH_AVAILABLE');
            const q = (0, realm_1.promotionTerms)(t, tier, target, n);
            stack(s, from).available -= n;
            job(s, id, 'PROMOTE', to, n, q.cost, q.durationMs, now, from);
            break;
        }
        case 'VIP_ACTIVATE': {
            const item = a.item;
            const until = Math.max(now, s.vip.activeUntilMs) + catalog_1.ITEMS[item];
            need(until <= now + 90 * 86400000, 'VIP_DURATION_LIMIT');
            use(s, item);
            s.vip.activeUntilMs = until;
            break;
        }
        case 'HERO_XP': {
            const h = s.heroes[String(a.hero)];
            need(h.unlocked && h.level < 100, 'HERO_REQUIREMENTS');
            need(h.level < (0, characterProgress_1.heroLevelCap)(s, a.hero), 'HERO_LEVEL_CAP');
            need(!s.jobs.some(j => j.kind === 'HERO' && j.target === String(a.hero)), 'QUEUE_BUSY');
            use(s, 'HERO_XP_BOOK');
            h.xp += catalog_1.ITEMS.HERO_XP_BOOK;
            while (h.level < (0, characterProgress_1.heroLevelCap)(s, a.hero) && h.xp >= (0, strategy_2.heroXpRequired)(h.level)) {
                h.xp -= (0, strategy_2.heroXpRequired)(h.level);
                h.level++;
                (0, activities_1.count)(s.activities ?? (s.activities = (0, activities_1.freshActivities)()), 'hero', 1, now);
            }
            if (h.level === 100)
                h.xp = 0;
            break;
        }
        case 'BUY_ITEM': {
            const item = a.item, n = a.amount;
            pay(s, cost(0, 0, catalog_1.GOLD_SHOP[item] * n));
            s.inventory[item] += n;
            break;
        }
        case 'CANCEL_JOB': {
            const j = s.jobs.find(j => j.id === a.jobId);
            need(j && j.kind !== 'EXPLORE' && j.kind !== 'ROYAL_JOURNEY' && j.kind !== 'CIVIC_DELIVERY' && j.kind !== 'BANNER_TRIAL' && j.kind !== 'FRONTIER', 'JOB_NOT_FOUND');
            if (j.kind === 'PROMOTE')
                stack(s, j.source).available += j.amount;
            if (j.kind === 'HEAL')
                stack(s, j.target).wounded += j.amount;
            if (j.kind === 'HEAL_GROUP')
                for (const [k, n] of Object.entries(j.treatment))
                    stack(s, k).wounded += n;
            add(s, cost(Math.floor(j.cost.wheat / 2), Math.floor(j.cost.iron / 2), Math.floor(j.cost.gold / 2)));
            s.jobs = s.jobs.filter(x => x.id !== j.id);
            break;
        }
        case 'REFINE_WEAPON': {
            const w = s.weapons[String(a.weapon)], r = w.refine ?? 0;
            const q = (0, characterProgress_1.gearRefineTerms)(s, a.weapon);
            need(w.owned && q && w.level >= q.level, 'WEAPON_REQUIREMENTS');
            need(!s.jobs.some(j => j.kind === 'WEAPON' && j.target === String(a.weapon)), 'QUEUE_BUSY');
            need(s.inventory.REFINE_MATERIAL >= q.material, 'ITEM_NOT_OWNED');
            s.inventory.REFINE_MATERIAL -= q.material;
            w.refine = r + 1;
            break;
        }
        case 'CLAIM_SUPPLY': {
            const day = Math.floor(now / 86400000);
            need(s.lastSupplyDay !== day, 'ALREADY_CLAIMED');
            s.lastSupplyDay = day;
            const l = s.buildings.CASTLE;
            s.inventory.HERO_XP_BOOK += 2;
            s.inventory.FORGE_MATERIAL++;
            s.inventory.REFINE_MATERIAL++;
            s.inventory.VIP_1H++;
            s.inventory.SPEED_5M++;
            s.inventory.SHIELD_8H++;
            if (l >= 10)
                s.inventory.DEVELOPMENT_MEDAL++;
            for (const [key, h] of Object.entries(s.heroes))
                if (h.unlocked || (0, characterProgress_1.heroGate)(s, Number(key)).met)
                    h.shards += 1;
            s.vip.points += 25;
            break;
        }
        case 'UPGRADE_SKIN': {
            const skin = a.skin;
            need(s.skins.includes(skin), 'SKIN_NOT_OWNED');
            const q = (0, decoration_1.skinUpgradeQuote)(s, skin);
            need(q, 'LEVEL_LIMIT');
            need(s.buildings.CASTLE >= q.castle, 'CASTLE_LEVEL_REQUIRED');
            need(s.inventory.FORGE_MATERIAL >= q.material, 'ITEM_NOT_OWNED');
            pay(s, cost(0, 0, q.gold));
            s.inventory.FORGE_MATERIAL -= q.material;
            (s.skinLevels ?? (s.skinLevels = {}))[skin] = q.level;
            break;
        }
        case 'BUY_SKIN':
        case 'EQUIP_SKIN': {
            const skin = a.skin;
            if (!s.skins.includes(skin)) {
                need(a.type === 'BUY_SKIN', 'SKIN_NOT_OWNED');
                need((0, characterProgress_1.skinGate)(s, skin).met, 'SKIN_GATE');
                pay(s, cost(0, 0, catalog_1.SKINS[skin][0]));
                s.skins.push(skin);
            }
            s.activeSkin = skin;
            break;
        }
        case 'CLAIM_HERO_HONOR': {
            const key = a.honor, q = (0, characterProgress_1.honorView)(s, key);
            need(!q.claimed, 'ALREADY_CLAIMED');
            need(q.ready, 'HERO_HONOR_LOCKED');
            const h = s.heroes[String(q.hero)];
            need(Number.isSafeInteger(h.shards + q.shards), 'INVENTORY_LIMIT');
            h.shards += q.shards;
            (s.heroHonors ?? (s.heroHonors = [])).push(key);
            break;
        }
        case 'RECRUIT_HERO': {
            const h = s.heroes[String(a.hero)], req = catalog_1.HERO_SHARDS[a.hero - 1];
            need(!h.unlocked && h.shards >= req, 'HERO_REQUIREMENTS');
            need((0, characterProgress_1.heroGate)(s, a.hero).met, 'HERO_GATE');
            h.shards -= req;
            h.unlocked = true;
            h.stars = 1;
            break;
        }
        case 'UPGRADE_HERO': {
            const h = s.heroes[String(a.hero)];
            need(h.unlocked && h.level < 100, 'HERO_REQUIREMENTS');
            need(h.level < (0, characterProgress_1.heroLevelCap)(s, a.hero), 'HERO_LEVEL_CAP');
            const q = (0, strategy_2.heroUpgradeCost)(a.hero, h.level);
            job(s, id, 'HERO', String(a.hero), 1, cost(0, 0, q.gold), q.durationMs, now);
            break;
        }
        case 'STAR_HERO': {
            const h = s.heroes[String(a.hero)], req = catalog_1.HERO_SHARDS[a.hero - 1] * h.stars;
            need(h.unlocked && h.stars < 6 && h.shards >= req, 'HERO_REQUIREMENTS');
            need((0, characterProgress_1.starTerms)(s, a.hero)?.met, 'HERO_STAR_REQUIREMENTS');
            h.shards -= req;
            h.stars++;
            break;
        }
        case 'HERO_SKILL': {
            const h = s.heroes[String(a.hero)];
            need(h.unlocked && h.skill < 10, 'HERO_REQUIREMENTS');
            const q = (0, characterProgress_1.skillTerms)(s, a.hero);
            need(h.level >= q.level && h.stars >= q.stars, 'HERO_SKILL_REQUIREMENTS');
            pay(s, cost(0, 0, q.gold));
            h.skill++;
            break;
        }
        case 'EQUIP_HERO': {
            need(a.hero === 0 || s.heroes[String(a.hero)].unlocked, 'HERO_REQUIREMENTS');
            const old = s.equippedHero;
            const load = s.heroLoadouts ?? (s.heroLoadouts = {});
            if (old)
                load[String(old)] = s.equippedWeapon;
            else if (s.equippedWeapon && a.hero && !Object.values(load).includes(s.equippedWeapon))
                load[String(a.hero)] = s.equippedWeapon;
            s.equippedHero = a.hero;
            s.equippedWeapon = load[String(a.hero)] ?? 0;
            break;
        }
        case 'CRAFT_WEAPON': {
            const w = s.weapons[String(a.weapon)];
            need(!w.owned, 'ALREADY_OWNED');
            need((0, characterProgress_1.gearGate)(s, a.weapon).met, 'GEAR_GATE');
            const material = (0, characterProgress_1.gearForgeMaterials)(a.weapon);
            need(s.inventory.FORGE_MATERIAL >= material, 'ITEM_NOT_OWNED');
            s.inventory.FORGE_MATERIAL -= material;
            w.owned = true;
            break;
        }
        case 'UPGRADE_WEAPON': {
            const w = s.weapons[String(a.weapon)];
            need(w.owned && w.level < 100, 'WEAPON_REQUIREMENTS');
            need(w.level < (0, characterProgress_1.gearLevelCap)(s), 'GEAR_LEVEL_CAP');
            const q = (0, strategy_2.weaponUpgradeCost)(a.weapon, w.level);
            job(s, id, 'WEAPON', String(a.weapon), 1, cost(0, q.iron, q.gold), q.durationMs, now);
            break;
        }
        case 'ASSIGN_WEAPON': {
            const hero = a.hero, weapon = a.weapon;
            const committed = [...(0, cityMarch_1.marchHeroes)(s), s.rallyDuty?.hero ?? 0].filter(n => n > 0);
            need(committed.every(h => hero !== h && (!weapon || (0, strategy_1.heroStats)(s, h)?.weaponId !== weapon)), 'FORMATION_OR_HERO_AWAY');
            need(s.heroes[String(hero)].unlocked, 'HERO_REQUIREMENTS');
            need(!weapon || s.weapons[String(weapon)].owned, 'WEAPON_REQUIREMENTS');
            const load = s.heroLoadouts ?? (s.heroLoadouts = {});
            if (s.equippedHero)
                load[String(s.equippedHero)] = s.equippedWeapon;
            if (weapon) {
                for (const key of Object.keys(load))
                    if (load[key] === weapon)
                        delete load[key];
                if (s.equippedWeapon === weapon)
                    s.equippedWeapon = 0;
            }
            load[String(hero)] = weapon;
            if (s.equippedHero)
                s.equippedWeapon = load[String(s.equippedHero)] ?? 0;
            break;
        }
        case 'EQUIP_WEAPON': {
            const committed = [...(0, cityMarch_1.marchHeroes)(s), s.rallyDuty?.hero ?? 0].filter(n => n > 0);
            need(committed.every(h => s.equippedHero !== h && (!a.weapon || (0, strategy_1.heroStats)(s, h)?.weaponId !== a.weapon)), 'FORMATION_OR_HERO_AWAY');
            need(a.weapon === 0 || s.weapons[String(a.weapon)].owned, 'WEAPON_REQUIREMENTS');
            const load = s.heroLoadouts ?? (s.heroLoadouts = {});
            if (s.equippedHero) {
                for (const key of Object.keys(load))
                    if (a.weapon && load[key] === a.weapon)
                        delete load[key];
                load[String(s.equippedHero)] = a.weapon;
            }
            else
                need(!a.weapon || !Object.values(load).includes(a.weapon), 'WEAPON_ASSIGNED');
            s.equippedWeapon = a.weapon;
            break;
        }
        case 'RESEARCH': {
            const b = a.branch, l = s.research[b];
            need(l < 20 && s.buildings.CASTLE >= l + 1, 'RESEARCH_REQUIREMENTS');
            const q = researchQuote(l);
            job(s, id, 'RESEARCH', b, 1, q.cost, q.durationMs, now);
            break;
        }
        case 'COMMANDER_SKILL': {
            const b = a.branch;
            need(s.commander.points > 0 && s.commander.skills[b] < 20, 'SKILL_REQUIREMENTS');
            s.commander.points--;
            s.commander.skills[b]++;
            break;
        }
        case 'SPEEDUP': {
            const j = s.jobs.find(j => j.id === a.jobId);
            need(j, 'JOB_NOT_FOUND');
            need((0, strategy_2.supportsSpeedup)(j.kind), 'EXPEDITION_SPEEDUP_UNSUPPORTED');
            const item = a.item;
            need((0, strategy_2.speedupMatches)(j.kind, item), 'SPEEDUP_KIND_MISMATCH');
            use(s, item);
            j.endsAtMs = Math.max(now, j.endsAtMs - catalog_1.ITEMS[item]);
            advance(s, now);
            break;
        }
        case 'SHIELD': {
            need(!s.cityMarch && !s.rallyDuty && !s.supportDuty, 'MARCH_PARTY_BUSY');
            need(s.shieldUntilMs <= now, 'SHIELD_ACTIVE');
            need((0, world_1.activeExpeditions)(s).length === 0, 'ACTIVITY_ACTIVE');
            const item = a.item;
            use(s, item);
            s.shieldUntilMs = now + catalog_1.ITEMS[item];
            break;
        }
        case 'XP_BOOK':
            use(s, 'XP_BOOK');
            addXp(s, catalog_1.ITEMS.XP_BOOK);
            break;
        case 'CLAIM_MILESTONE': {
            const m = a.milestone, r = rewards_1.MILESTONES[m];
            const claimed = s.claimedMilestones ?? (s.claimedMilestones = []);
            need(!claimed.includes(m), 'ALREADY_CLAIMED');
            need(s.buildings.CASTLE >= r.castle, 'MILESTONE_LOCKED');
            s.heroes[String(r.hero)].shards += r.shards;
            s.inventory[r.item] += r.count;
            claimed.push(m);
            break;
        }
        case 'EXPLORE':
        case 'EXPLORE_CARAVAN': {
            need(s.home, 'JOIN_WORLD_REQUIRED');
            const fleet = (0, world_1.activeExpeditions)(s);
            need(fleet.length < (0, world_1.caravanCapacity)(s), 'EXPEDITION_ACTIVE');
            need(!fleet.some(e => e.nodeId === a.nodeId), 'EXPEDITION_SITE_BUSY');
            const mode = a.type === 'EXPLORE' ? 'SMALL' : a.mode;
            const q = (0, world_1.playerCaravanQuote)(s, a.nodeId, mode);
            need(q, 'NODE_UNAVAILABLE');
            need(q.unlocked, 'CARAVAN_REQUIREMENTS');
            pay(s, q.cost);
            const n = q.node;
            const endsAtMs = now + q.roundTripMs;
            const e = { id, nodeId: n.id, startsAtMs: now, arrivesAtMs: now + q.travelMs, gatherEndsAtMs: now + q.travelMs + q.gatherMs, mode, ...(q.profile && (q.profile.homeLevel || q.profile.stationLevel || q.profile.roadLevels) ? { profile: q.profile } : {}), endsAtMs, x: n.x, y: n.y, resource: n.resource, amount: q.amount };
            if (!s.expedition)
                s.expedition = e;
            else
                (s.extraExpeditions ?? (s.extraExpeditions = [])).push(e);
            s.jobs.push({ id, kind: 'EXPLORE', target: n.id, amount: 1, startsAtMs: now, endsAtMs, ruleset: catalog_1.RULESET, cost: q.cost });
            break;
        }
    }
    if (a.type !== 'SPEEDUP')
        recordTreasury(s, balanceBefore, id, a.type, actionTarget(a), now);
    s.revision = state.revision + 1;
    return s;
}
function startUpgrade(s, b, id, now) { return applyAction(s, { type: 'UPGRADE_BUILDING', building: b }, id, now); }
// Preview uses the same reducer as execution; no persistence, grants or deductions.
function previewAction(state, raw, now, calendar, frontierContext, prizeContext) {
    const action = parseAction(raw), baseline = structuredClone(state);
    advance(baseline, now);
    const id = 'preview-only-no-persistence';
    const projected = applyAction(state, action, id, now, calendar, frontierContext, prizeContext);
    const balanceDelta = zero();
    for (const k of KEYS)
        balanceDelta[k] = projected.resources[k] - baseline.resources[k];
    const job = projected.jobs.find(j => j.id === id);
    const itemDelta = Object.fromEntries(Object.keys(catalog_1.ITEMS).map(k => [k, projected.inventory[k] - baseline.inventory[k]]).filter(([, v]) => v !== 0));
    const heroShardDelta = Object.fromEntries(Object.keys(projected.heroes).map(k => [k, projected.heroes[k].shards - baseline.heroes[k].shards]).filter(([, v]) => v !== 0));
    return { revision: state.revision, balanceDelta, itemDelta, heroShardDelta, ...(job?.kind === 'FRONTIER' ? { frontierMission: (0, frontier_1.frontier)(projected).active } : {}), expedition: job?.kind === 'EXPLORE' ? (0, world_1.activeExpeditions)(projected).find(e => e.id === id) ?? null : null, projected: (0, strategy_2.derived)(projected, now), job: job ? { kind: job.kind, target: job.target, startsAtMs: job.startsAtMs, endsAtMs: job.endsAtMs, cost: job.cost, ...(job.treatment ? { treatment: job.treatment } : {}) } : null };
}
/** Read-only council projections. All settlement is performed on disposable copies.
 * No automatic collection, spending, grants or changes to player state. */
function administrationView(state, now) {
    const base = structuredClone(state);
    advance(base, now);
    const time = base.production.atMs;
    const m = (0, strategy_2.modifiers)(base, time).totals;
    const production = KEYS.map((resource, i) => {
        const building = ['FARM_1', 'MINE_1', 'GOLD_1'][i], level = base.buildings[building];
        const bonus = m[['WHEAT', 'IRON', 'GOLD'][i]], rate = (i === 2 ? 150 : 300) * level * (100 + bonus);
        const capacity = (0, heritage_1.storageCapacity)(base, level, building), pending = base.production.pending[resource];
        const fullInMs = Math.max(0, Math.ceil(((capacity - pending) * 360000000 - base.production.remainder[resource]) / rate));
        return { resource, building, level, balance: base.resources[resource], pending, capacity, bonus, perHour: rate / 100, fullInMs };
    });
    const forecasts = [1, 6, 24].map(hours => { const future = structuredClone(base); advance(future, time + hours * 3600000); return { hours, atMs: future.production.atMs, balance: future.resources, pending: future.production.pending, completed: base.jobs.filter(j => j.endsAtMs <= future.production.atMs).length }; });
    const buildingJob = base.jobs.find(j => j.kind === 'BUILD' || j.kind === 'HAZM' || j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR');
    const buildings = Object.keys(catalog_1.BUILDINGS).map(building => {
        const level = base.buildings[building], running = buildingJob?.target === building ? buildingJob : null;
        if (level >= 30)
            return { building, level, nextLevel: null, running, ready: false, blockers: ['LEVEL_LIMIT'] };
        const q = quote(building, level), req = (0, strategy_2.prerequisites)(building, level + 1), blockers = [];
        for (const [key, required] of Object.entries(req.buildings))
            if (base.buildings[key] < required)
                blockers.push('BUILDING_REQUIREMENT:' + key + ':' + required);
        if (base.research.CONSTRUCTION < req.research)
            blockers.push('RESEARCH_REQUIREMENTS');
        if (base.inventory.DEVELOPMENT_MEDAL < req.medals)
            blockers.push('MEDAL_REQUIRED');
        if (buildingJob)
            blockers.push('QUEUE_BUSY');
        const deficit = zero(), afterCollection = zero();
        for (const k of KEYS) {
            deficit[k] = Math.max(0, q.cost[k] - base.resources[k]);
            afterCollection[k] = Math.max(0, deficit[k] - base.production.pending[k]);
        }
        if (KEYS.some(k => deficit[k] > 0))
            blockers.push('INSUFFICIENT_RESOURCES');
        const durationMs = Math.max(1000, Math.ceil(q.durationMs * 100 / speed(base, 'BUILD', building, time) / 1000) * 1000);
        const requirementsStatus = Object.entries(req.buildings).map(([key, required]) => ({ building: key, required, current: base.buildings[key], met: base.buildings[key] >= required }));
        const unlocks = Object.keys(catalog_1.BUILDINGS).filter(key => key !== building && base.buildings[key] < 30).flatMap(key => {
            const needed = (0, strategy_2.prerequisites)(key, base.buildings[key] + 1).buildings[building];
            return needed === level + 1 ? [{ building: key, nextLevel: base.buildings[key] + 1 }] : [];
        });
        // Compare only the immediate level's permanent building effects, without spending or changing saved state.
        const effects = [{ key: 'POWER', current: level * level * 50, next: (level + 1) * (level + 1) * 50 }];
        const prod = production.find(p => p.building === building);
        if (prod) {
            effects.push({ key: 'PRODUCTION', current: prod.perHour, next: prod.perHour * (level + 1) / level }, { key: 'STORAGE', current: prod.capacity, next: (0, heritage_1.storageCapacity)(base, level + 1, building) });
        }
        if (building === 'ROYAL_CAMP') {
            const future = { ...base, buildings: { ...base.buildings, ROYAL_CAMP: level + 1 } };
            effects.push({ key: 'CAMP', current: (0, strategy_2.camp)(base, time).capacity, next: (0, strategy_2.camp)(future, time).capacity });
        }
        if (building === 'HOSPITAL')
            effects.push({ key: 'HEAL_BATCH', current: level * 500, next: (level + 1) * 500 });
        if (['BARRACKS_1', 'BARRACKS_2', 'ARCHERY_RANGE'].includes(building)) {
            const t = building === 'BARRACKS_1' ? 'INFANTRY' : building === 'BARRACKS_2' ? 'CAVALRY' : 'ARCHER';
            const future = { ...base, buildings: { ...base.buildings, [building]: level + 1 } };
            effects.push({ key: 'TROOP_TIER', current: Array.from({ length: 10 }, (_, i) => i + 1).filter(i => (0, realm_1.troopTierView)(base, t, i).unlocked).length, next: Array.from({ length: 10 }, (_, i) => i + 1).filter(i => (0, realm_1.troopTierView)(future, t, i).unlocked).length });
        }
        if (building === 'CASTLE')
            effects.push({ key: 'BUILDING_CAP', current: level, next: level + 1 });
        return { building, level, nextLevel: level + 1, cost: q.cost, requirements: req, requirementsStatus, unlocks, effects, deficit, afterCollection, durationMs, running, ready: blockers.length === 0, blockers };
    });
    return { asOfMs: time, production, forecasts, buildings, activeJobs: base.jobs.length, constructionEndsAtMs: buildingJob?.endsAtMs ?? 0 };
}

},
"./exchange":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exchangeCommand = exports.liveOffers = exports.emptyExchangeBoard = exports.emptyExchange = exports.validExchangeId = exports.opposite = exports.validExchangeResource = exports.exchangeFee = exports.EXCHANGE_HISTORY_LIMIT = exports.EXCHANGE_BOARD_LIMIT = exports.EXCHANGE_TTL = exports.EXCHANGE_LOTS = void 0;
exports.stripOwner = stripOwner;
exports.exchangeAccess = exchangeAccess;
exports.checkExchange = checkExchange;
exports.checkExchangeBoard = checkExchangeBoard;
exports.viewOffer = viewOffer;
exports.reachable = reachable;
exports.dayVolume = dayVolume;
exports.postExchange = postExchange;
exports.cancelExchange = cancelExchange;
exports.acceptExchange = acceptExchange;
const logistics_1 = require("./logistics");
const allianceCharters_1 = require("./allianceCharters");
exports.EXCHANGE_LOTS = [{ amount: 500, castle: 3, station: 0, frontier: 0 }, { amount: 1500, castle: 7, station: 1, frontier: 1 }, { amount: 5000, castle: 12, station: 2, frontier: 1 }, { amount: 15000, castle: 18, station: 3, frontier: 2 }];
exports.EXCHANGE_TTL = 24 * 3600000, exports.EXCHANGE_BOARD_LIMIT = 100, exports.EXCHANGE_HISTORY_LIMIT = 24;
const exchangeFee = (amount) => Math.ceil(amount * 2 / 100);
exports.exchangeFee = exchangeFee;
const validExchangeResource = (x) => x === 'wheat' || x === 'iron';
exports.validExchangeResource = validExchangeResource;
const opposite = (r) => r === 'wheat' ? 'iron' : 'wheat';
exports.opposite = opposite;
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const tagValid = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
const validExchangeId = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
exports.validExchangeId = validExchangeId;
const validEpoch = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x) && x.split(':').every(v => int(Number(v)));
const fail = (r) => { throw Error('EXCHANGE_' + r); };
const offerKeys = ['id', 'tag', 'give', 'tier', 'region', 'epoch', 'createdAtMs', 'expiresAtMs'];
const dayAt = (now) => Math.floor(now / 86400000);
const amount = (o) => exports.EXCHANGE_LOTS[o.tier - 1].amount;
const checkOffer = (x) => exact(x, offerKeys) && (0, exports.validExchangeId)(x.id) && tagValid(x.tag) && (0, exports.validExchangeResource)(x.give) && int(x.tier, 1, 4) && (0, logistics_1.validRegion)(x.region) && validEpoch(x.epoch) && int(x.createdAtMs) && int(x.expiresAtMs) && x.expiresAtMs === x.createdAtMs + exports.EXCHANGE_TTL && Number(x.epoch.split(':')[0]) <= x.createdAtMs;
function stripOwner(o) { const { ownerUid, ownerId, ...offer } = o; return offer; }
const same = (a, b) => offerKeys.every(k => a[k] === b[k]);
const emptyExchange = () => ({ open: [], history: [], day: 0, dayVolume: 0, completed: 0, volume: 0 });
exports.emptyExchange = emptyExchange;
const emptyExchangeBoard = (tag) => ({ tag, revision: 0, offers: [] });
exports.emptyExchangeBoard = emptyExchangeBoard;
function exchangeAccess(s) {
    const region = s.home ? (0, logistics_1.regionAt)(s.home.x, s.home.y) : null, station = (0, logistics_1.homeLevel)(s), frontier = region === null ? 0 : (s.frontier?.regions[String(region)]?.earned.length ?? 0);
    return { region, station, frontier, castle: s.buildings.CASTLE, slots: 1 + Math.floor(station / 2), dailyCap: 10000 + station * 10000, lots: exports.EXCHANGE_LOTS.map((l, i) => ({ ...l, tier: i + 1, fee: (0, exports.exchangeFee)(l.amount), eligible: region !== null && s.buildings.CASTLE >= l.castle && station >= l.station && frontier >= l.frontier })) };
}
function checkExchange(s) {
    const e = s.exchange;
    if (e === undefined)
        return;
    if (!s.home || !exact(e, ['open', 'history', 'day', 'dayVolume', 'completed', 'volume']) || !Array.isArray(e.open) || e.open.length > 3 || e.open.some(o => !checkOffer(o) || o.region !== (0, logistics_1.regionAt)(s.home.x, s.home.y)) || new Set(e.open.map(o => o.id)).size !== e.open.length || !Array.isArray(e.history) || e.history.length > exports.EXCHANGE_HISTORY_LIMIT || !int(e.day, 0, dayAt(Number.MAX_SAFE_INTEGER)) || !int(e.dayVolume, 0, 50000) || e.dayVolume % 500 !== 0 || !int(e.completed) || !int(e.volume) || e.volume % 500 !== 0 || e.volume < e.completed * 500 || e.volume > e.completed * 15000 || e.dayVolume > e.volume || (e.completed === 0 && e.volume !== 0))
        return fail('STATE_INTEGRITY');
    const seen = new Set(e.open.map(o => o.id));
    let recent = 0;
    for (const h of e.history) {
        if (!exact(h, ['id', 'tag', 'side', 'give', 'tier', 'status', 'atMs']) || !(0, exports.validExchangeId)(h.id) || !tagValid(h.tag) || !(0, exports.validExchangeResource)(h.give) || !int(h.tier, 1, 4) || !['SELLER', 'BUYER'].includes(h.side) || !['TRADED', 'CANCELLED', 'EXPIRED'].includes(h.status) || !int(h.atMs) || seen.has(h.id) || (h.side === 'BUYER' && h.status !== 'TRADED'))
            return fail('STATE_INTEGRITY');
        seen.add(h.id);
        if (h.status === 'TRADED')
            recent++;
    }
    if (recent > e.completed)
        return fail('STATE_INTEGRITY');
}
function checkExchangeBoard(raw, tag) {
    const b = raw;
    if (!exact(b, ['tag', 'revision', 'offers']) || !tagValid(tag) || b.tag !== tag || !int(b.revision) || !Array.isArray(b.offers) || b.offers.length > exports.EXCHANGE_BOARD_LIMIT)
        return fail('BOARD_INTEGRITY');
    const ids = new Set();
    for (const o of b.offers) {
        if (!exact(o, [...offerKeys, 'ownerUid', 'ownerId']) || !checkOffer(stripOwner(o)) || o.tag !== tag || typeof o.ownerUid !== 'string' || o.ownerUid.length < 1 || o.ownerUid.length > 128 || !(0, exports.validExchangeId)(o.ownerId) || ids.has(o.id))
            return fail('BOARD_INTEGRITY');
        ids.add(o.id);
    }
    return b;
}
const memberMatches = (o, members) => members.some(m => m.id === o.ownerId && (0, allianceCharters_1.membershipEpoch)(m) === o.epoch);
const liveOffers = (b, members, now) => b.offers.filter(o => now < o.expiresAtMs && memberMatches(o, members));
exports.liveOffers = liveOffers;
function viewOffer(o, ownId, access, now) {
    const { epoch, ...offer } = stripOwner(o);
    return { ...offer, own: o.ownerId === ownId, amount: amount(o), fee: (0, exports.exchangeFee)(amount(o)), want: (0, exports.opposite)(o.give), reachable: reachable(access.region, o.region, o.tier), eligible: access.lots[o.tier - 1].eligible && reachable(access.region, o.region, o.tier) && o.ownerId !== ownId && now < o.expiresAtMs };
}
function reachable(a, b, tier) { if (a === null)
    return false; if (a === b)
    return true; return tier >= 3 && Math.abs(a % 4 - b % 4) + Math.abs(Math.floor(a / 4) - Math.floor(b / 4)) === 1; }
const MAX = 1_000_000_000_000;
function adjust(s, r, delta) { const n = s.resources[r] + delta; if (!int(n, 0, MAX))
    return fail(delta < 0 ? 'INSUFFICIENT_RESOURCES' : 'BALANCE_LIMIT'); s.resources[r] = n; }
function data(s) { return s.exchange ?? (s.exchange = (0, exports.emptyExchange)()); }
function checkAccess(s, tier) { const a = exchangeAccess(s); if (!a.lots[tier - 1]?.eligible)
    return fail('REQUIREMENTS'); return a; }
function history(s, o, side, status, now) {
    const e = data(s);
    e.history = [...e.history, { id: o.id, tag: o.tag, side, give: side === 'SELLER' ? o.give : (0, exports.opposite)(o.give), tier: o.tier, status, atMs: now }].slice(-exports.EXCHANGE_HISTORY_LIMIT);
}
function dayVolume(s, now) { const e = s.exchange; return e && e.day === dayAt(now) ? e.dayVolume : 0; }
function useVolume(s, o, now) { const a = exchangeAccess(s), e = data(s), next = dayVolume(s, now) + amount(o); if (next > a.dailyCap)
    return fail('DAILY_LIMIT'); e.day = dayAt(now); e.dayVolume = next; if (!int(e.completed + 1) || !int(e.volume + amount(o)))
    return fail('LIMIT'); e.completed++; e.volume += amount(o); }
function changedBoard(b, offers) { return checkExchangeBoard({ ...b, revision: b.revision + 1, offers }, b.tag); }
function postExchange(s, b, uid, member, members, id, give, tier, now) {
    const access = checkAccess(s, tier), e = data(s);
    if (e.open.length >= access.slots)
        return fail('SLOTS_FULL');
    const live = (0, exports.liveOffers)(b, members, now);
    if (live.length >= exports.EXCHANGE_BOARD_LIMIT)
        return fail('BOARD_FULL');
    if (!(0, exports.validExchangeId)(id) || e.open.some(o => o.id === id) || live.some(o => o.id === id))
        return fail('ID_CONFLICT');
    const lot = exports.EXCHANGE_LOTS[tier - 1], o = { id, tag: b.tag, give, tier, region: access.region, epoch: (0, allianceCharters_1.membershipEpoch)(member), createdAtMs: now, expiresAtMs: now + exports.EXCHANGE_TTL };
    adjust(s, give, -lot.amount - (0, exports.exchangeFee)(lot.amount));
    e.open.push(o);
    return changedBoard(b, [...live, { ...o, ownerUid: uid, ownerId: member.id }]);
}
function cancelExchange(s, b, o, uid, member, now) {
    const row = b.offers.find(x => x.id === o.id);
    if (row && (row.ownerUid !== uid || !same(stripOwner(row), o)))
        return fail('ESCROW_INTEGRITY');
    if (!row && now < o.expiresAtMs && member && (0, allianceCharters_1.membershipEpoch)(member) === o.epoch)
        return fail('ESCROW_INTEGRITY');
    adjust(s, o.give, amount(o));
    const e = data(s);
    e.open = e.open.filter(x => x.id !== o.id);
    history(s, o, 'SELLER', now >= o.expiresAtMs ? 'EXPIRED' : 'CANCELLED', now);
    return row ? changedBoard(b, b.offers.filter(x => x.id !== o.id)) : b;
}
function acceptExchange(buyer, seller, b, o, buyerId, now) {
    if (o.ownerId === buyerId)
        return fail('SELF_TRADE');
    if (now >= o.expiresAtMs)
        return fail('EXPIRED');
    const a = checkAccess(buyer, o.tier), z = checkAccess(seller, o.tier);
    if (z.region !== o.region || !reachable(a.region, o.region, o.tier))
        return fail('REGION_UNREACHABLE');
    const escrow = seller.exchange?.open.find(x => x.id === o.id);
    if (!escrow || !same(escrow, stripOwner(o)))
        return fail('ESCROW_INTEGRITY');
    const n = amount(o), want = (0, exports.opposite)(o.give);
    // Validate all limits before commit; callers work on cloned states.
    useVolume(buyer, o, now);
    useVolume(seller, o, now);
    adjust(buyer, want, -n - (0, exports.exchangeFee)(n));
    adjust(buyer, o.give, n);
    adjust(seller, want, n);
    seller.exchange.open = seller.exchange.open.filter(x => x.id !== o.id);
    history(seller, o, 'SELLER', 'TRADED', now);
    history(buyer, o, 'BUYER', 'TRADED', now);
    return changedBoard(b, b.offers.filter(x => x.id !== o.id));
}
const exchangeCommand = (a) => ['POST_EXCHANGE', 'ACCEPT_EXCHANGE', 'ACCEPT_TREATY_EXCHANGE', 'CANCEL_EXCHANGE'].includes(a.type);
exports.exchangeCommand = exchangeCommand;

},
"./formations":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getFormation = exports.formationCapacity = void 0;
exports.formationSummary = formationSummary;
const strategy_1 = require("./strategy");
const formationCapacity = (s) => Math.min(10000, 200 + s.buildings.CASTLE * 100 + s.commander.level * 20 + s.research.TRAINING * 50);
exports.formationCapacity = formationCapacity;
const getFormation = (s, slot) => s.formations?.[String(slot)] ?? { hero: 0, units: {} };
exports.getFormation = getFormation;
function formationSummary(s, slot) { const f = (0, exports.getFormation)(s, slot); const units = Object.entries(f.units).map(([key, count]) => { const [troop, tier] = key.split(':'); return { key, troop, tier: Number(tier), count, available: s.troops[key]?.available ?? 0, power: (0, strategy_1.troopStats)(troop, Number(tier)).power * count }; }); const count = units.reduce((n, u) => n + u.count, 0), capacity = (0, exports.formationCapacity)(s); return { slot, hero: f.hero, units, count, capacity, power: units.reduce((n, u) => n + u.power, 0), ready: count > 0 && count <= capacity && units.every(u => u.count <= u.available) && (!f.hero || !!(0, strategy_1.heroStats)(s, f.hero)) }; }

},
"./frontier":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyFrontierPublic = exports.frontierBusy = exports.frontierAway = exports.frontierRegion = exports.frontier = exports.FRONTIER_TARGETS = exports.FRONTIER_STAGES = void 0;
exports.frontierSites = frontierSites;
exports.frontierView = frontierView;
exports.startFrontier = startFrontier;
exports.finishFrontier = finishFrontier;
exports.cancelFrontier = cancelFrontier;
exports.frontierGift = frontierGift;
exports.checkFrontierPublic = checkFrontierPublic;
exports.reportFrontier = reportFrontier;
exports.frontierMark = frontierMark;
exports.frontierCommunityGift = frontierCommunityGift;
exports.checkFrontier = checkFrontier;
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const formations_1 = require("./formations");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const strategy_1 = require("./strategy");
const realm_1 = require("./realm");
const logistics_1 = require("./logistics");
const world_1 = require("./world");
const keys = ['wheat', 'iron', 'gold'];
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const stage = (castle, realm, units, score, minutes, cost, reward, community) => ({ castle, realm, units, score, workMs: minutes * 60000, cost, reward, community });
exports.FRONTIER_STAGES = [
    stage(3, 1, 25, 200, 3, res(150, 80, 0), { resources: res(350, 220, 150), items: { HERO_XP_BOOK: 1 } }, { resources: res(200, 100, 100), items: { SPEED_5M: 1 } }),
    stage(8, 5, 100, 700, 10, res(800, 450, 100), { resources: res(1700, 1000, 650), items: { FORGE_MATERIAL: 2 } }, { resources: res(1000, 600, 350), items: { SPEED_TRAIN_15M: 1 } }),
    stage(15, 12, 300, 2500, 25, res(2700, 1600, 400), { resources: res(6000, 3500, 2000), items: { REFINE_MATERIAL: 2, DEVELOPMENT_MEDAL: 1 } }, { resources: res(3000, 1800, 1000), items: { DEVELOPMENT_MEDAL: 1 } })
];
exports.FRONTIER_TARGETS = [2, 3, 5];
const frontier = (s) => s.frontier ?? { regions: {}, history: [], retryAtMs: 0 };
exports.frontier = frontier;
const mut = (s) => s.frontier ?? (s.frontier = (0, exports.frontier)(s));
const emptyRegion = () => ({ earned: [], communityClaimed: 0 });
const frontierRegion = (s, region) => (0, exports.frontier)(s).regions[String(region)] ?? emptyRegion();
exports.frontierRegion = frontierRegion;
const mutableRegion = (s, region) => mut(s).regions[String(region)] ?? (mut(s).regions[String(region)] = emptyRegion());
const sum = (u) => Object.values(u).reduce((n, v) => n + v, 0);
const frontierAway = (s) => sum((0, exports.frontier)(s).active?.units ?? {});
exports.frontierAway = frontierAway;
const frontierBusy = (s, slot, hero) => { const m = (0, exports.frontier)(s).active; return !!m && (m.slot === slot || (hero > 0 && m.hero === hero)); };
exports.frontierBusy = frontierBusy;
function scoreWith(units, heroPower) { const unitPower = Object.entries(units).reduce((a, [k, n]) => { const [t, tier] = k.split(':'); return a + (0, strategy_1.troopStats)(t, Number(tier)).power * n; }, 0); return { unitPower, heroPower, score: unitPower + heroPower }; }
function terms(s, slot) { const f = (0, formations_1.getFormation)(s, slot), h = (0, strategy_1.heroStats)(s, f.hero); return scoreWith(f.units, h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0); }
// Nearest existing resource-site landmark per region; no new castle collisions or geometry changes.
function frontierSites(s) {
    const result = new Map(), home = s.home;
    if (!home)
        return result;
    const range = (0, logistics_1.routeRange)((0, logistics_1.homeLevel)(s)), radius = Math.ceil(range / 32), cx = Math.floor(home.x / 32), cy = Math.floor(home.y / 32);
    for (let y = Math.max(0, cy - radius); y <= Math.min(31, cy + radius); y++)
        for (let x = Math.max(0, cx - radius); x <= Math.min(31, cx + radius); x++)
            for (const n of (0, world_1.nodes)(x, y)) {
                const d = (0, world_1.distance)(home, n);
                if (d > range)
                    continue;
                const region = (0, logistics_1.regionAt)(n.x, n.y), old = result.get(region);
                if (!old || d < (0, world_1.distance)(home, old) || d === (0, world_1.distance)(home, old) && n.id < old.id)
                    result.set(region, n);
            }
    return result;
}
function timeQuote(s, n, tier, p = (0, logistics_1.routeProfile)(s, n.x, n.y)) {
    const q = s.home && (0, world_1.expeditionQuote)(s.home, n.id, (0, logistics_1.routeRange)(p.homeLevel));
    if (!q)
        return null;
    const travelMs = Math.ceil(q.travelMs * (100 - (0, logistics_1.travelReduction)(p)) / 100), workMs = exports.FRONTIER_STAGES[tier - 1].workMs;
    return { travelMs, workMs, durationMs: 2 * travelMs + workMs, profile: p };
}
function choices(s, region, tier, slot, now, n) {
    const d = exports.FRONTIER_STAGES[tier - 1], r = (0, exports.frontierRegion)(s, region), a = (0, exports.frontier)(s), f = (0, formations_1.formationSummary)(s, slot), t = terms(s, slot), blockers = [];
    if (!s.home || !n)
        blockers.push('FRONTIER_UNREACHABLE');
    if (s.buildings.CASTLE < d.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if ((0, realm_1.realmLevelForState)(s) < d.realm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (r.earned.length >= tier)
        blockers.push('FRONTIER_COMPLETE');
    else if (r.earned.length !== tier - 1 || tier > 1 && !r.earned[tier - 2]?.claimed)
        blockers.push('FRONTIER_PREVIOUS_REQUIRED');
    if (a.active)
        blockers.push('FRONTIER_ACTIVE');
    if (now < a.retryAtMs)
        blockers.push('FRONTIER_COOLDOWN');
    if (!f.ready || !f.hero || f.count < d.units)
        blockers.push('FORMATION_NOT_READY');
    if ((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || trialBusyLocal(s, slot, f.hero) || (0, wildlife_1.wildlifeBusy)(s, slot, f.hero) || (0, landContests_1.dutyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (keys.some(k => s.resources[k] < d.cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, count: f.count, hero: f.hero, ...t, expected: t.score >= d.score ? 'SUCCESS' : 'RETRY', eligible: blockers.length === 0, blockers };
}
function trialBusyLocal(s, slot, hero) { const a = (0, trials_1.trials)(s).active; return !!a && (a.slot === slot || a.hero === hero); }
function frontierView(s, now) {
    const a = (0, exports.frontier)(s), sites = frontierSites(s);
    return { joined: !!s.home, active: a.active ?? null, history: a.history, retryAtMs: a.retryAtMs, totalCompleted: Object.values(a.regions).reduce((n, r) => n + r.earned.length, 0), totalClaimed: Object.values(a.regions).reduce((n, r) => n + r.earned.filter(e => e.claimed).length, 0),
        regions: Array.from({ length: 16 }, (_, region) => {
            const r = (0, exports.frontierRegion)(s, region), n = sites.get(region);
            return { region, site: n ?? null, completed: r.earned.length, communityClaimed: r.communityClaimed, stages: exports.FRONTIER_STAGES.map((d, i) => ({ ...d, tier: i + 1, earned: r.earned[i] ?? null, route: n ? timeQuote(s, n, i + 1) : null, formations: n ? [1, 2, 3].map(slot => choices(s, region, i + 1, slot, now, n)) : [] })) };
        }) };
}
function startFrontier(s, region, tier, slot, id, now) {
    const n = frontierSites(s).get(region), d = exports.FRONTIER_STAGES[tier - 1];
    if (!(0, logistics_1.validRegion)(region) || !d || !n)
        throw Error('FRONTIER_UNREACHABLE');
    const q = choices(s, region, tier, slot, now, n);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const route = timeQuote(s, n, tier);
    const f = (0, formations_1.getFormation)(s, slot), score = terms(s, slot), units = { ...f.units };
    for (const [k, v] of Object.entries(units))
        s.troops[k].available -= v;
    for (const k of keys)
        s.resources[k] -= d.cost[k];
    const active = { id, region, tier, nodeId: n.id, x: n.x, y: n.y, slot, hero: f.hero, units, terms: score, profile: route.profile, startsAtMs: now, arrivesAtMs: now + route.travelMs, workEndsAtMs: now + route.travelMs + route.workMs, endsAtMs: now + route.durationMs };
    mut(s).active = active;
    return { id, kind: 'FRONTIER', target: String(region) + ':' + tier, amount: 1, startsAtMs: now, endsAtMs: active.endsAtMs, ruleset: s.ruleset, cost: { ...d.cost } };
}
function release(s, a, percent) { let wounded = 0; for (const [k, n] of Object.entries(a.units)) {
    const w = Math.floor(n * percent / 100), stack = s.troops[k] ?? (s.troops[k] = { available: 0, wounded: 0 });
    stack.available += n - w;
    stack.wounded += w;
    wounded += w;
} return wounded; }
function record(s, a, atMs, status, wounded) { const log = { id: a.id, region: a.region, tier: a.tier, nodeId: a.nodeId, score: a.terms.score, atMs, status, wounded }; const v = mut(s); v.history = [...v.history, log].slice(-24); delete v.active; return log; }
function finishFrontier(s, j) {
    const a = mut(s), m = a.active;
    if (!m || m.id !== j.id)
        throw Error('FRONTIER_INTEGRITY');
    const d = exports.FRONTIER_STAGES[m.tier - 1], r = (0, exports.frontierRegion)(s, m.region);
    if (r.earned.length !== m.tier - 1)
        throw Error('FRONTIER_INTEGRITY');
    const success = m.terms.score >= d.score, log = record(s, m, j.endsAtMs, success ? 'SUCCESS' : 'RETRY', release(s, m, success ? 5 : 15));
    if (success) {
        mutableRegion(s, m.region).earned.push({ ...log, claimed: false });
        a.retryAtMs = 0;
    }
    else
        a.retryAtMs = j.endsAtMs + 300000;
    return success;
}
function cancelFrontier(s, id, now) { const a = mut(s), m = a.active; if (!m || m.id !== id || now >= m.endsAtMs)
    throw Error('FRONTIER_NOT_ACTIVE'); record(s, m, now, 'CANCELLED', release(s, m, 0)); a.retryAtMs = now + 300000; }
function frontierGift(s, region, tier) { const r = (0, exports.frontierRegion)(s, region), e = r.earned[tier - 1]; if (!e || e.claimed)
    throw Error('FRONTIER_REWARD_UNAVAILABLE'); e.claimed = true; return structuredClone(exports.FRONTIER_STAGES[tier - 1].reward); }
const emptyFrontierPublic = (region) => ({ region, tiers: [0, 0, 0], revision: 0 });
exports.emptyFrontierPublic = emptyFrontierPublic;
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function check(ok) { if (!ok)
    throw Error('FRONTIER_INTEGRITY'); }
function checkFrontierPublic(raw, region) {
    check(map(raw) && Object.keys(raw).length === 3 && raw.region === region && (0, logistics_1.validRegion)(region) && Array.isArray(raw.tiers) && raw.tiers.length === 3 && raw.tiers.every(n => int(n, 0, 1e9)) && raw.tiers[0] >= raw.tiers[1] && raw.tiers[1] >= raw.tiers[2] && int(raw.revision, raw.tiers[0], raw.tiers.reduce((a, b) => a + b, 0)));
    return raw;
}
function reportFrontier(p, prior, earned) {
    p = structuredClone(checkFrontierPublic(p, p.region));
    check(int(earned, 1, 3));
    const reported = frontierMark(p, prior, earned);
    for (let i = reported; i < earned; i++)
        p.tiers[i]++;
    if (reported < earned)
        p.revision++;
    return { public: checkFrontierPublic(p, p.region), reported: earned, changed: reported < earned };
}
function frontierMark(p, prior, earned) {
    checkFrontierPublic(p, p.region);
    if (prior === undefined)
        return 0;
    check(map(prior) && Object.keys(prior).length === 1 && int(prior.achieved, 1, earned) && p.tiers.slice(0, prior.achieved).every(n => n > 0));
    return prior.achieved;
}
function frontierCommunityGift(s, region, tier, ctx) {
    const r = (0, exports.frontierRegion)(s, region);
    if (s.sharedRealmPoints === undefined || !ctx || ctx.public.region !== region || ctx.reported < tier || r.earned.length < tier || r.communityClaimed !== tier - 1 || ctx.public.tiers[tier - 1] < exports.FRONTIER_TARGETS[tier - 1])
        throw Error('FRONTIER_COMMUNITY_UNAVAILABLE');
    r.communityClaimed = tier;
    return structuredClone(exports.FRONTIER_STAGES[tier - 1].community);
}
function checkResult(r) {
    check(map(r) && typeof r.id === 'string' && r.id.length > 0 && r.id.length <= 128 && (0, logistics_1.validRegion)(r.region) && int(r.tier, 1, 3) && int(r.score) && int(r.atMs) && int(r.wounded, 0, 1500) && ['SUCCESS', 'RETRY', 'CANCELLED'].includes(r.status));
    const n = (0, world_1.nodeById)(r.nodeId);
    check(n && (0, logistics_1.regionAt)(n.x, n.y) === r.region);
    const d = exports.FRONTIER_STAGES[r.tier - 1];
    check(r.status === 'SUCCESS' ? r.score >= d.score && r.wounded <= 500 : r.status === 'RETRY' ? r.score < d.score : r.wounded === 0);
}
function checkFrontier(s) {
    const a = s.frontier, jobs = s.jobs.filter(j => j.kind === 'FRONTIER');
    if (a === undefined) {
        check(jobs.length === 0);
        return;
    }
    check(s.home && map(a) && map(a.regions) && Array.isArray(a.history) && a.history.length <= 24 && int(a.retryAtMs));
    const ids = new Map();
    let total = 0;
    for (const [key, r] of Object.entries(a.regions)) {
        check((0, logistics_1.validRegion)(Number(key)) && String(Number(key)) === key && map(r) && Array.isArray(r.earned) && r.earned.length >= 1 && r.earned.length <= 3 && int(r.communityClaimed, 0, r.earned.length));
        for (let i = 0; i < r.earned.length; i++) {
            const e = r.earned[i];
            checkResult(e);
            check(e.status === 'SUCCESS' && e.region === Number(key) && e.tier === i + 1 && typeof e.claimed === 'boolean' && !ids.has(e.id) && (i === 0 || r.earned[i - 1].claimed && e.atMs >= r.earned[i - 1].atMs));
            ids.set(e.id, e);
            total++;
        }
    }
    check(total <= (s.activities?.counts.explore ?? 0));
    const historyIds = new Set();
    let last = 0;
    for (const r of a.history) {
        checkResult(r);
        check(!historyIds.has(r.id) && r.atMs >= last);
        historyIds.add(r.id);
        last = r.atMs;
        const e = ids.get(r.id);
        if (r.status === 'SUCCESS')
            check(e && e.region === r.region && e.tier === r.tier && e.nodeId === r.nodeId && e.score === r.score && e.atMs === r.atMs && e.wounded === r.wounded);
        else
            check(!e);
    }
    if (!a.active) {
        check(jobs.length === 0);
        return;
    }
    const m = a.active, n = (0, world_1.nodeById)(m.nodeId);
    check(map(m) && n && (0, logistics_1.validRegion)(m.region) && (0, logistics_1.regionAt)(n.x, n.y) === m.region && m.x === n.x && m.y === n.y && int(m.tier, 1, 3) && int(m.slot, 1, 3) && int(m.hero, 1, 10) && s.heroes[String(m.hero)].unlocked && typeof m.id === 'string' && m.id.length > 0 && !ids.has(m.id) && !historyIds.has(m.id) && map(m.units) && map(m.terms) && (0, logistics_1.validRouteProfile)(s, m.profile, n.x, n.y) && int(m.startsAtMs) && int(m.endsAtMs));
    const d = exports.FRONTIER_STAGES[m.tier - 1], r = (0, exports.frontierRegion)(s, m.region), q = timeQuote(s, n, m.tier, m.profile);
    check(q && r.earned.length === m.tier - 1 && (m.tier === 1 || r.earned[m.tier - 2].claimed) && s.buildings.CASTLE >= d.castle);
    check(m.arrivesAtMs === m.startsAtMs + q.travelMs && m.workEndsAtMs === m.arrivesAtMs + q.workMs && m.endsAtMs === m.startsAtMs + q.durationMs);
    for (const [k, v] of Object.entries(m.units))
        check(/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(v, 1, 10000));
    check(sum(m.units) >= d.units && sum(m.units) <= (0, formations_1.formationCapacity)(s) && int(m.terms.heroPower, 0, 2000));
    const t = scoreWith(m.units, m.terms.heroPower);
    check(t.unitPower === m.terms.unitPower && t.score === m.terms.score);
    check(!(0, adventures_1.adventureState)(s).active.some(j => j.slot === m.slot || j.hero === m.hero) && !trialBusyLocal(s, m.slot, m.hero));
    const j = jobs[0];
    check(jobs.length === 1 && j.id === m.id && j.target === String(m.region) + ':' + m.tier && j.amount === 1 && j.startsAtMs === m.startsAtMs && j.endsAtMs === m.endsAtMs && keys.every(k => j.cost[k] === d.cost[k]));
}

},
"./garrison":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stationedBusy = exports.stationedCount = exports.GARRISON_ACTIONS = void 0;
exports.stationQuote = stationQuote;
exports.stationGarrison = stationGarrison;
exports.replenishQuote = replenishQuote;
exports.replenishGarrison = replenishGarrison;
exports.releaseGarrison = releaseGarrison;
exports.reserveDefense = reserveDefense;
exports.restoreStanding = restoreStanding;
exports.checkStandingDuty = checkStandingDuty;
exports.checkStandingGarrison = checkStandingGarrison;
exports.garrisonView = garrisonView;
const warProperties_1 = require("./warProperties");
const formations_1 = require("./formations");
const cityMarch_1 = require("./cityMarch");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
exports.GARRISON_ACTIONS = ['STATION_CITY_GARRISON', 'REPLENISH_CITY_GARRISON', 'RELEASE_CITY_GARRISON'];
const count = (units) => Object.values(units).reduce((n, v) => n + v, 0);
const stationedCount = (s) => count(s.standingGarrison?.units ?? {});
exports.stationedCount = stationedCount;
const stationedBusy = (s, slot, hero) => !!s.standingGarrison && (slot > 0 && s.standingGarrison.slot === slot || hero > 0 && s.standingGarrison.hero === hero);
exports.stationedBusy = stationedBusy;
const fail = (code) => { throw Error(code); };
function reserve(s, units) {
    for (const [k, n] of Object.entries(units))
        if (!s.troops[k] || s.troops[k].available < n)
            fail('GARRISON_RESERVATION_INTEGRITY');
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
}
function stationQuote(s, slot) {
    const f = (0, formations_1.formationSummary)(s, slot), blockers = [];
    if (!s.home || s.buildings.CASTLE < cityMarch_1.MARCH_RULES.castle)
        blockers.push('MARCH_CASTLE_REQUIRED');
    if (s.standingGarrison)
        blockers.push('GARRISON_ALREADY_STATIONED');
    if ((0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER')
        blockers.push('MARCH_PARTY_BUSY');
    if (!f.ready || f.count < cityMarch_1.MARCH_RULES.minUnits || !f.hero)
        blockers.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    return { slot, count: f.count, hero: f.hero, eligible: !blockers.length, blockers };
}
function stationGarrison(s, slot, now) {
    const q = stationQuote(s, slot);
    if (!q.eligible)
        fail(q.blockers[0]);
    const units = { ...(0, formations_1.getFormation)(s, slot).units };
    reserve(s, units);
    s.cityGarrison = slot;
    s.standingGarrison = { slot, hero: q.hero, units, assignedAtMs: now };
}
function replenishQuote(s) {
    const g = s.standingGarrison;
    if (!g)
        return { units: {}, count: 0, target: 0, missing: 0, eligible: false };
    const f = (0, formations_1.getFormation)(s, g.slot), units = {};
    let room = (0, formations_1.formationCapacity)(s) - (0, exports.stationedCount)(s);
    for (const [k, n] of Object.entries(f.units).sort(([a], [b]) => a.localeCompare(b))) {
        const amount = Math.min(room, Math.max(0, n - (g.units[k] ?? 0)), s.troops[k]?.available ?? 0);
        if (amount > 0) {
            units[k] = amount;
            room -= amount;
        }
    }
    return { units, count: count(units), target: count(f.units), missing: Math.max(0, count(f.units) - (0, exports.stationedCount)(s)), eligible: count(units) > 0 && !(0, cityMarch_1.hasIncoming)(s) && s.rallyDuty?.role !== 'DEFENDER' };
}
function replenishGarrison(s) {
    const g = s.standingGarrison, q = replenishQuote(s);
    if (!g || !q.eligible)
        return fail('GARRISON_REPLENISH_UNAVAILABLE');
    reserve(s, q.units);
    for (const [k, n] of Object.entries(q.units))
        g.units[k] = (g.units[k] ?? 0) + n;
    return q.count;
}
function releaseGarrison(s) {
    const g = s.standingGarrison;
    if (!g || (0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER')
        return fail('GARRISON_RELEASE_UNAVAILABLE');
    for (const [k, n] of Object.entries(g.units))
        s.troops[k].available += n;
    delete s.standingGarrison;
    // Deliberately leave the chosen ordinary garrison slot unchanged.
}
function reserveDefense(s) {
    const standing = s.standingGarrison;
    if (standing) {
        delete s.standingGarrison;
        return { slot: standing.slot, hero: standing.hero, units: { ...standing.units }, standingSince: standing.assignedAtMs };
    }
    const slot = s.cityGarrison ?? 1, f = (0, formations_1.getFormation)(s, slot), ready = slot > 0 && (0, formations_1.formationSummary)(s, slot).ready && !!f.hero && !(0, cityMarch_1.marchSlotBusy)(s, slot, f.hero);
    const units = ready ? { ...f.units } : {}, hero = ready ? f.hero : 0;
    reserve(s, units);
    return { slot: ready ? slot : 0, hero, units };
}
function restoreStanding(s, t) {
    if (t.standingSince === undefined)
        return false;
    if (t.role !== 'DEFENDER' || s.standingGarrison || s.cityGarrison !== t.slot)
        fail('GARRISON_PAIR_INTEGRITY');
    const units = {};
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].wounded += w;
        if (n > w)
            units[k] = n - w;
    }
    if (count(units))
        s.standingGarrison = { slot: t.slot, hero: t.hero, units, assignedAtMs: t.standingSince };
    return true;
}
function checkStandingDuty(s, t, at) {
    if (t.standingSince === undefined)
        return;
    if (t.role !== 'DEFENDER' || s.standingGarrison || s.cityGarrison !== t.slot || !Number.isSafeInteger(t.standingSince) || t.standingSince < 0 || t.standingSince > at || t.slot < 1 || t.hero < 1)
        fail('GARRISON_PAIR_INTEGRITY');
    const f = (0, formations_1.getFormation)(s, t.slot);
    if (f.hero !== t.hero || Object.entries(t.units).some(([k, n]) => n > (f.units[k] ?? 0)))
        fail('GARRISON_PAIR_INTEGRITY');
}
function checkStandingGarrison(s) {
    const g = s.standingGarrison;
    if (g === undefined)
        return;
    if (!g || Array.isArray(g) || typeof g !== 'object' || Object.keys(g).length !== 4 || !s.home || s.buildings.CASTLE < cityMarch_1.MARCH_RULES.castle || !Number.isSafeInteger(g.slot) || g.slot < 1 || g.slot > 3 || s.cityGarrison !== g.slot || !Number.isSafeInteger(g.hero) || g.hero < 1 || g.hero > 10 || !s.heroes[String(g.hero)]?.unlocked || !Number.isSafeInteger(g.assignedAtMs) || g.assignedAtMs < 0 || !g.units || typeof g.units !== 'object' || Array.isArray(g.units))
        fail('GARRISON_STATE_INTEGRITY');
    const f = (0, formations_1.getFormation)(s, g.slot);
    if (f.hero !== g.hero || count(g.units) < 1 || count(g.units) > (0, formations_1.formationCapacity)(s) || Object.entries(g.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !s.troops[k] || !Number.isSafeInteger(n) || n < 1 || n > (f.units[k] ?? 0)))
        fail('GARRISON_STATE_INTEGRITY');
    if ((0, cityMarch_1.hasIncoming)(s) || s.rallyDuty?.role === 'DEFENDER' || [...(0, cityMarch_1.cityDuties)(s), s.rallyDuty, s.supportDuty, s.landDuty, s.wildlife?.active, (0, trials_1.trials)(s).active, (0, frontier_1.frontier)(s).active, ...(0, adventures_1.adventureState)(s).active].some(t => t && (t.slot === g.slot || t.hero === g.hero)))
        fail('GARRISON_STATE_INTEGRITY');
}
function garrisonView(s, now = s.production.atMs) {
    const g = s.standingGarrison;
    const defense = (0, cityMarch_1.cityDuties)(s).find(t => t.standingSince !== undefined) ?? (s.rallyDuty?.standingSince !== undefined ? s.rallyDuty : undefined);
    return { active: g ?? null, committed: !!defense, stationed: (0, exports.stationedCount)(s), defenseScore: g ? (0, warProperties_1.corpsTerms)(s, g.slot, now, g.units, g.hero).defenseScore : null, replenish: replenishQuote(s), options: [1, 2, 3].map(slot => stationQuote(s, slot)), canRelease: !!g && !(0, cityMarch_1.hasIncoming)(s) && s.rallyDuty?.role !== 'DEFENDER' };
}

},
"./heritage":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.heritageLevel = exports.basicHeritageTotal = exports.HERITAGE = exports.ADVANCED_HERITAGE = exports.BASIC_HERITAGE = void 0;
exports.heritageBonus = heritageBonus;
exports.heritageQuote = heritageQuote;
exports.heritageView = heritageView;
exports.storageCapacity = storageCapacity;
exports.deliveryDuration = deliveryDuration;
const realm_1 = require("./realm");
exports.BASIC_HERITAGE = {
    QANAT: { castle: 3, branch: 'ECONOMY', basic: 1, cost: { wheat: 900, iron: 700, gold: 300 }, seconds: 600, property: 'WHEAT', bonus: 3 },
    GRANARY: { castle: 4, branch: 'ECONOMY', basic: 2, cost: { wheat: 1000, iron: 900, gold: 400 }, seconds: 900, property: 'STORAGE', bonus: 10, requires: 'QANAT' },
    FOUNDRY: { castle: 5, branch: 'ECONOMY', basic: 2, cost: { wheat: 1200, iron: 1600, gold: 600 }, seconds: 1200, property: 'IRON', bonus: 3 },
    CARAVANSERAI: { castle: 7, branch: 'CONSTRUCTION', basic: 3, cost: { wheat: 2200, iron: 1800, gold: 900 }, seconds: 1800, property: 'TRADE', bonus: 4, requires: 'GRANARY' },
    MINT: { castle: 9, branch: 'ECONOMY', basic: 4, cost: { wheat: 2500, iron: 3000, gold: 1200 }, seconds: 2700, property: 'GOLD', bonus: 3, requires: 'FOUNDRY' },
    LIBRARY: { castle: 10, branch: 'CONSTRUCTION', basic: 4, cost: { wheat: 3200, iron: 2400, gold: 1500 }, seconds: 3600, property: 'RESEARCH', bonus: 3, requires: 'CARAVANSERAI' },
    BIMARISTAN: { castle: 12, branch: 'TRAINING', basic: 5, cost: { wheat: 4000, iron: 3200, gold: 1800 }, seconds: 5400, property: 'HEAL', bonus: 3, requires: 'LIBRARY' },
};
exports.ADVANCED_HERITAGE = {
    ROYAL_RESERVOIR: { castle: 15, realm: 15, branch: 'ECONOMY', basic: 10, cost: { wheat: 35000, iron: 28000, gold: 10000 }, seconds: 86400, property: 'STORAGE', bonus: 5, requires: 'GRANARY' },
    GRAND_BAZAAR: { castle: 17, realm: 20, branch: 'ECONOMY', basic: 12, cost: { wheat: 50000, iron: 42000, gold: 15000 }, seconds: 129600, property: 'TRADE', bonus: 2, requires: 'CARAVANSERAI' },
    OBSERVATORY: { castle: 18, realm: 25, branch: 'CONSTRUCTION', basic: 14, cost: { wheat: 65000, iron: 55000, gold: 22000 }, seconds: 172800, property: 'RESEARCH', bonus: 2, requires: 'LIBRARY' },
};
exports.HERITAGE = { ...exports.BASIC_HERITAGE, ...exports.ADVANCED_HERITAGE };
const basicHeritageTotal = (s) => Object.keys(exports.BASIC_HERITAGE).reduce((n, k) => n + (s.heritage?.[k] ?? 0), 0);
exports.basicHeritageTotal = basicHeritageTotal;
const heritageLevel = (s, id) => s.heritage?.[id] ?? 0;
exports.heritageLevel = heritageLevel;
function heritageBonus(s, property) { let value = 0; for (const id of Object.keys(exports.HERITAGE)) {
    const d = exports.HERITAGE[id];
    if (d.property === property)
        value += (0, exports.heritageLevel)(s, id) * d.bonus;
} return value; }
function heritageQuote(s, id) { const d = exports.HERITAGE[id], level = (0, exports.heritageLevel)(s, id) + 1; if (level > 4)
    return null; const n = level * level; return { level, requiredRealm: d.realm ? d.realm + (level - 1) * 2 : 0, castle: d.castle + (level - 1) * 4, branch: d.branch, basicLevel: d.basic + level - 1, requires: d.requires ?? null, requiresLevel: d.requires ? level : 0, resources: { wheat: d.cost.wheat * n, iron: d.cost.iron * n, gold: d.cost.gold * n }, durationMs: d.seconds * 1000 * n }; }
function heritageView(s) { const busy = s.jobs.some(j => j.kind === 'HERITAGE'), realm = (0, realm_1.realmLevelForState)(s); return Object.keys(exports.HERITAGE).map(id => { const d = exports.HERITAGE[id], level = (0, exports.heritageLevel)(s, id), next = heritageQuote(s, id); const job = s.jobs.find(j => j.kind === 'HERITAGE' && j.target === id); const blockers = []; if (next) {
    if (busy)
        blockers.push('QUEUE_BUSY');
    if (realm < next.requiredRealm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (s.buildings.CASTLE < next.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if (s.research[next.branch] < next.basicLevel)
        blockers.push('RESEARCH_REQUIREMENTS');
    if (next.requires && (0, exports.heritageLevel)(s, next.requires) < next.requiresLevel)
        blockers.push('HERITAGE_REQUIREMENTS');
} const deficit = { wheat: 0, iron: 0, gold: 0 }; if (next) {
    for (const k of ['wheat', 'iron', 'gold'])
        deficit[k] = Math.max(0, next.resources[k] - s.resources[k]);
    if (Object.values(deficit).some(n => n > 0))
        blockers.push('INSUFFICIENT_RESOURCES');
} return { id, level, property: d.property, bonus: level * d.bonus, next, active: !!job, endsAtMs: job?.endsAtMs ?? 0, deficit, blockers, eligible: !!next && blockers.length === 0 }; }); }
function storageCapacity(s, level, building) { return Math.floor(level * 5000 * (100 + heritageBonus(s, 'STORAGE') + 8 * (building ? s.hazm?.[building] ?? 0 : 0)) / 100); }
function deliveryDuration(s, base) { return Math.max(1000, Math.ceil(base * 100 / (100 + heritageBonus(s, 'TRADE')) / 1000) * 1000); }

},
"./hospital":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.healingJob = exports.hospitalCapacity = exports.validHospitalPriority = exports.HOSPITAL_PRIORITIES = void 0;
exports.treatmentTerms = treatmentTerms;
exports.treatmentQuote = treatmentQuote;
exports.hospitalView = hospitalView;
exports.checkTreatmentJob = checkTreatmentJob;
const strategy_1 = require("./strategy");
exports.HOSPITAL_PRIORITIES = ['FAST', 'ELITE', 'BALANCED'];
const keys = ['wheat', 'iron', 'gold'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const count = (u) => Object.values(u).reduce((a, b) => a + b, 0);
const validKey = (v) => /^(INFANTRY|CAVALRY|ARCHER|SIEGE):(?:[1-9]|10)$/.test(v);
const integer = (n, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
const validHospitalPriority = (v) => exports.HOSPITAL_PRIORITIES.includes(v);
exports.validHospitalPriority = validHospitalPriority;
const hospitalCapacity = (s) => 500 * s.buildings.HOSPITAL + 75 * s.buildings.HOSPITAL ** 2 + 5000 * (s.hazm?.HOSPITAL ?? 0);
exports.hospitalCapacity = hospitalCapacity;
const healingJob = (j) => j.kind === 'HEAL' || j.kind === 'HEAL_GROUP';
exports.healingJob = healingJob;
function treatmentTerms(units) {
    const cost = zero();
    let durationMs = 0;
    for (const [key, n] of Object.entries(units)) {
        const [type, tier] = key.split(':'), q = (0, strategy_1.troopWorkTerms)(type, Number(tier), n, true);
        for (const k of keys)
            cost[k] += q.cost[k];
        durationMs += q.durationMs;
    }
    return { cost, durationMs };
}
function treatmentQuote(s, priority, requested, now) {
    if (!(0, exports.validHospitalPriority)(priority) || !integer(requested, 1, 10000))
        throw Error('INVALID_TREATMENT');
    const rows = Object.entries(s.troops).filter(([k, v]) => validKey(k) && v.wounded > 0).map(([key, v]) => {
        const [t, l] = key.split(':'), tier = Number(l), q = (0, strategy_1.troopWorkTerms)(t, tier, 1, true);
        return { key, tier, count: v.wounded, unit: q.cost, ms: q.durationMs, power: (0, strategy_1.troopStats)(t, tier).power };
    });
    // FAST minimizes treatment time; ELITE recovers highest power per unit; BALANCED rotates equally through stacks.
    rows.sort((a, b) => (priority === 'FAST' ? a.ms - b.ms : priority === 'ELITE' ? b.power - a.power : 0) || a.key.localeCompare(b.key));
    const limit = Math.min((0, exports.hospitalCapacity)(s), (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL')), stock = rows.reduce((n, r) => n + r.count, 0);
    const cap = Math.min(requested, limit, stock), budget = { ...s.resources }, units = {};
    let n = 0;
    const take = (r, maximum) => {
        const affordable = Math.min(...keys.map(k => r.unit[k] ? Math.floor(budget[k] / r.unit[k]) : 10000));
        const amount = Math.min(maximum, r.count - (units[r.key] ?? 0), affordable, cap - n);
        if (amount <= 0)
            return 0;
        units[r.key] = (units[r.key] ?? 0) + amount;
        n += amount;
        for (const k of keys)
            budget[k] -= amount * r.unit[k];
        return amount;
    };
    if (priority === 'BALANCED') {
        // Bounded by requested <=10k; no unbounded work on malformed/legacy long queues.
        while (n < cap) {
            let moved = 0;
            for (const r of rows) {
                moved += take(r, 1);
                if (n === cap)
                    break;
            }
            if (!moved)
                break;
        }
    }
    else
        for (const r of rows) {
            take(r, cap - n);
            if (n === cap)
                break;
        }
    const terms = treatmentTerms(units), blockers = [];
    if ((0, strategy_1.jobQueueBusy)(s, 'HEAL_GROUP', 'HOSPITAL'))
        blockers.push('QUEUE_BUSY');
    if (!stock)
        blockers.push('NOT_ENOUGH_WOUNDED');
    if (requested > limit)
        blockers.push('CAPACITY');
    if (n < requested && stock >= requested && requested <= limit)
        blockers.push('INSUFFICIENT_RESOURCES');
    if (n < requested && stock < requested)
        blockers.push('NOT_ENOUGH_WOUNDED');
    return { priority, requested, limit, stock, max: n, units, ...terms, effectiveMs: Math.max(1000, Math.ceil(terms.durationMs * 100 / (100 + (0, strategy_1.modifiers)(s, now).totals.HEAL) / 1000) * 1000), eligible: n === requested && !blockers.length, blockers };
}
function hospitalView(s, now) {
    const waiting = Object.values(s.troops).reduce((n, t) => n + t.wounded, 0), active = s.jobs.find(exports.healingJob) ?? null, healing = active?.amount ?? 0, capacity = (0, exports.hospitalCapacity)(s);
    const admitted = Math.min(waiting, Math.max(0, capacity - healing)), limit = Math.min(waiting, (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL'), capacity);
    const options = limit > 0 ? exports.HOSPITAL_PRIORITIES.map(p => {
        const q = treatmentQuote(s, p, limit, now);
        return q.max > 0 && q.max !== limit ? treatmentQuote(s, p, q.max, now) : q;
    }) : [];
    const incoming = [...([s.cityMarch, ...(s.extraCityMarches ?? []), s.rallyDuty, s.supportDuty].filter(t => t?.returnAtMs != null))].reduce((n, t) => n + count(t.wounded), 0);
    return { capacity, admitted, overflow: waiting - admitted, waiting, healing, incoming, active, limit: (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL'), options };
}
function checkTreatmentJob(s, j) {
    if (j.kind !== 'HEAL_GROUP') {
        if (j.treatment !== undefined)
            throw Error('TREATMENT_INTEGRITY');
        return;
    }
    const u = j.treatment;
    if (!u || typeof u !== 'object' || Array.isArray(u) || Object.keys(u).length < 1 || Object.keys(u).length > 40 || Object.entries(u).some(([k, n]) => !validKey(k) || !s.troops[k] || !integer(n, 1, 10000)) || count(u) !== j.amount || j.amount > (0, strategy_1.troopBatchLimit)(s, 'INFANTRY', 'HEAL') || j.amount > (0, exports.hospitalCapacity)(s) || j.target !== 'HOSPITAL' || j.source !== undefined)
        throw Error('TREATMENT_INTEGRITY');
    const q = treatmentTerms(u);
    if (keys.some(k => q.cost[k] !== j.cost[k]) || j.endsAtMs - j.startsAtMs > q.durationMs)
        throw Error('TREATMENT_INTEGRITY');
}

},
"./index":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.claimCompensation = exports.getCompensations = exports.internalCompensationMaintenance = exports.internalCompensationAdmin = exports.royalDispatchAction = exports.getRoyalDispatches = exports.internalGovernanceMaintenance = exports.internalRealmMaintenance = exports.internalPersonalMaintenance = exports.internalWorldMaintenance = exports.internalWarMaintenance = exports.internalCityMaintenance = exports.getAllianceRally = exports.diplomacyAction = exports.getAllianceDiplomacy = exports.getRegionalSeat = exports.getWorldTile = exports.royalCourtAction = exports.getRoyalCourt = exports.getKingdoms = exports.getAllianceExchange = exports.allianceCharterAction = exports.previewAllianceCharter = exports.getAllianceCharters = exports.getRoyalEvents = exports.provinceAction = exports.previewProvinceAction = exports.getProvince = exports.getAllianceDashboard = exports.giveAllianceHelp = exports.requestAllianceHelp = exports.getAllianceHelp = exports.donateAllianceProject = exports.getAllianceProjects = exports.allianceAction = exports.getAllianceDirectory = exports.getAlliance = exports.palaceAction = exports.getPalace = exports.getPalacePrizes = exports.getFrontierRegion = exports.previewGameAction = exports.getSectorTraffic = exports.getSector = exports.joinWorld = exports.upgradeBuilding = exports.gameAction = exports.syncState = exports.getCatalog = exports.getSessionContract = void 0;
exports.internalContentAdmin = exports.stageMaintenance = exports.internalStageOperations = exports.getStageStatus = exports.internalScheduledMaintenance = void 0;
const worldFieldMissions_1 = require("./worldFieldMissions");
const compensations_1 = require("./compensations");
const royalDispatches_1 = require("./royalDispatches");
const personalDeadlines_1 = require("./personalDeadlines");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const reinforcements_1 = require("./reinforcements");
const rallyDeadlines_1 = require("./rallyDeadlines");
const marchDeadlines_1 = require("./marchDeadlines");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const diplomacy_1 = require("./diplomacy");
const landContests_1 = require("./landContests");
const seatFunds_1 = require("./seatFunds");
const regionalSeats_1 = require("./regionalSeats");
const worldLand_1 = require("./worldLand");
const wildlifeMap_1 = require("./wildlifeMap");
const wildlife_1 = require("./wildlife");
const worldDeadlines_1 = require("./worldDeadlines");
const landContests_2 = require("./landContests");
const node_async_hooks_1 = require("node:async_hooks");
const realmRegistry_1 = require("./realmRegistry");
const kingdoms_1 = require("./kingdoms");
const exchange_1 = require("./exchange");
const palaceCampaign_1 = require("./palaceCampaign");
const frontier_1 = require("./frontier");
const occasions_1 = require("./occasions");
const occasionForecasts_1 = require("./occasionForecasts");
const royalPatronage_1 = require("./royalPatronage");
const provinces_1 = require("./provinces");
const integrity_1 = require("./integrity");
const protocol_1 = require("./protocol");
const realm_1 = require("./realm");
const palace_1 = require("./palace");
const strategy_1 = require("./strategy");
const node_crypto_1 = require("node:crypto");
const maintenance_1 = require("./maintenance");
const contentCalendar_1 = require("./contentCalendar");
const world_1 = require("./world");
const cityAppearance_1 = require("./cityAppearance");
const worldTraffic_1 = require("./worldTraffic");
const worldSector_1 = require("./worldSector");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const sharedRealm_1 = require("./sharedRealm");
const https_1 = require("firebase-functions/v2/https");
const stageAccess_1 = require("./stageAccess");
const stageScheduler_1 = require("./stageScheduler");
const military_1 = require("./military");
const engine_1 = require("./engine");
const catalog_1 = require("./catalog");
const bootAccess = (0, stageAccess_1.access)(process.env);
if (bootAccess.mode === 'STAGE')
    (0, app_1.initializeApp)({ projectId: bootAccess.project });
else
    (0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
const options = { region: 'us-central1', maxInstances: 2, timeoutSeconds: 20 };
function guard(auth) {
    const mode = (0, stageAccess_1.access)(process.env);
    if (mode.mode === 'CLOSED')
        throw new https_1.HttpsError('failed-precondition', 'DEMO_ONLY');
    if (!auth)
        throw new https_1.HttpsError('unauthenticated', 'AUTH_REQUIRED');
    if (mode.mode === 'STAGE' && !(0, stageAccess_1.stageAllowed)(mode, auth))
        throw new https_1.HttpsError('permission-denied', 'STAGE_FORBIDDEN');
    return auth.uid;
}
function demoGuard() { if ((0, stageAccess_1.access)(process.env).mode !== 'DEMO')
    throw new https_1.HttpsError('failed-precondition', 'DEMO_ONLY'); }
function workerGuard() { if ((0, stageAccess_1.access)(process.env).mode === 'CLOSED')
    throw new https_1.HttpsError('failed-precondition', 'DEMO_ONLY'); }
async function stageBudget(uid, name, data) {
    if (Buffer.byteLength(JSON.stringify(data ?? null), 'utf8') > 32_768)
        throw new https_1.HttpsError('invalid-argument', 'STAGE_REQUEST_TOO_LARGE');
    const ref = db.collection('demoRealms').doc('demo-operations').collection('stageRequestLimits').doc(uid);
    try {
        await db.runTransaction(async (tx) => { const d = await tx.get(ref); const next = (0, stageAccess_1.takeBudget)(d.exists ? d.data() : undefined, Date.now(), /^(get|preview)/.test(name)); tx.set(ref, next); });
    }
    catch (e) {
        if (e instanceof Error && e.message === 'STAGE_RATE_LIMIT')
            throw new https_1.HttpsError('resource-exhausted', 'STAGE_RATE_LIMIT');
        if (e instanceof Error && e.message === 'STAGE_BUDGET_INTEGRITY')
            throw new https_1.HttpsError('unavailable', 'STAGE_BUDGET_INTEGRITY');
        throw e;
    }
}
function playerCall(name, handler) {
    return (0, https_1.onCall)(options, request => {
        if ((0, stageAccess_1.access)(process.env).mode !== 'STAGE')
            return handler(request);
        const uid = guard(request.auth);
        return stageBudget(uid, name, request.data).then(() => handler(request));
    });
}
function stateRef(uid) { return db.collection('demoPlayers').doc(uid); }
function object(raw, keys) { if (!(0, integrity_1.exactFields)(raw, keys))
    throw new https_1.HttpsError('invalid-argument', 'INVALID_FIELDS'); return raw; }
function fingerprint(a) { return JSON.stringify(Object.fromEntries(Object.keys(a).sort().map(k => [k, a[k]]))); }
function rethrow(e) { if (e instanceof https_1.HttpsError)
    throw e; if (e instanceof engine_1.GameError)
    throw new https_1.HttpsError('failed-precondition', e.reason); if (e instanceof integrity_1.IntegrityError)
    throw new https_1.HttpsError('failed-precondition', 'STATE_INTEGRITY_FAILED'); if (e instanceof Error && ['BALANCE_LIMIT', 'FORMATION_NOT_READY', 'FORMATION_OR_HERO_AWAY', 'INSUFFICIENT_RESOURCES'].includes(e.message))
    throw new https_1.HttpsError('failed-precondition', e.message); if (e instanceof Error && /^(PALACE|OCCASION|FRONTIER|EXCHANGE|KINGDOM|COURT|LAND|WILD|WORLD|SEAT|CONTEST|DIPLOMACY|MARCH|RALLY|SUPPORT|GARRISON|MATCHUP)_[A-Z_]+$/.test(e.message))
    throw new https_1.HttpsError('failed-precondition', e.message); throw e; }
exports.getSessionContract = playerCall('getSessionContract', request => {
    const uid = guard(request.auth);
    object(request.data, []);
    const env = (0, stageAccess_1.access)(process.env);
    return { environment: env.mode, project: env.mode === 'STAGE' ? env.project : 'demo-break-the-thrones', uid, protocolVersion: stageAccess_1.STAGE_PROTOCOL, ruleset: catalog_1.RULESET, serverTimeMs: Date.now() };
});
exports.getCatalog = playerCall('getCatalog', request => {
    guard(request.auth);
    object(request.data, []);
    const catalog = (0, protocol_1.strategyCatalog)();
    if ((0, stageAccess_1.access)(process.env).mode !== 'STAGE')
        return catalog;
    return (async () => {
        try {
            const registry = registryFrom((await registryRef().get()).data(), Date.now());
            if ((0, realmRegistry_1.registryCapacity)(process.env) === null)
                return catalog;
            const entries = registry?.entries ?? [];
            const legacy = registry ? [] : await Promise.all(kingdoms_1.KINGDOMS.map(k => realmDoc(k.id).get()));
            const kingdoms = registry ? entries.map(({ id, number, capacity }) => ({ id, number, capacity })) : legacy.some(d => d.exists) ? kingdoms_1.KINGDOMS : [];
            return { ...catalog, kingdoms: { ...catalog.kingdoms, kingdoms, dynamic: true } };
        }
        catch (e) {
            return rethrow(e);
        }
    })();
});
// The same transaction owns the player, operation receipt and contribution high-water mark.
// Clients cannot provide any of these records or a kingdom score.
const realmScope = new node_async_hooks_1.AsyncLocalStorage();
const registryScope = new node_async_hooks_1.AsyncLocalStorage();
function registryRef() { return db.collection('demoRealms').doc('demo-operations').collection('configuration').doc('kingdomRegistry'); }
function fixedRealm(id) { return kingdoms_1.KINGDOMS.find(k => k.id === id); }
function validRealmLedger(ledger) { if (![ledger.points, ledger.revision, ledger.contributors].every(n => Number.isSafeInteger(n) && n >= 0))
    throw Error('KINGDOM_POPULATION_INTEGRITY'); return ledger; }
function registryFrom(raw, now) {
    const capacity = (0, realmRegistry_1.registryCapacity)(process.env);
    if (raw !== undefined && capacity === null)
        throw Error('KINGDOM_REGISTRY_MODE');
    return raw === undefined ? null : (0, realmRegistry_1.checkedRegistry)(raw, capacity, now);
}
async function activeMaintenanceRealms() {
    if ((0, stageAccess_1.access)(process.env).mode !== 'STAGE')
        return kingdoms_1.KINGDOMS.map(k => k.id);
    const r = registryFrom((await registryRef().get()).data(), Date.now());
    // Until bootstrap, old fixed kingdoms still need to be serviced if they exist.
    if (!r && (0, realmRegistry_1.registryCapacity)(process.env) !== null) {
        const legacy = await Promise.all(kingdoms_1.KINGDOMS.map(k => realmDoc(k.id).get()));
        return legacy.some(d => d.exists) ? kingdoms_1.KINGDOMS.map(k => k.id) : [];
    }
    return r ? r.entries.map(e => e.id) : kingdoms_1.KINGDOMS.map(k => k.id);
}
function currentRealm() { const id = realmScope.getStore(); if (!id)
    throw Error('KINGDOM_CONTEXT'); return id; }
async function assertWorkerRealm(realm) {
    if (!(await activeMaintenanceRealms()).includes(realm))
        throw Error('KINGDOM_REGISTRY_NOT_OPEN');
}
function realmDoc(id) { return db.collection('demoRealms').doc(id); }
function realmRef() { return realmDoc(currentRealm()); }
function personalDeadlineRef(realm, id) { return realmDoc(realm).collection('personalDeadlines').doc(id); }
function cityVisualRef(p, realm = currentRealm()) { return realmDoc(realm).collection('cityVisuals').doc((0, world_1.tileKey)(p.x, p.y)); }
function writeCityVisual(tx, state) {
    if (state.home)
        tx.set(cityVisualRef(state.home, (0, kingdoms_1.residenceId)(state)), (0, cityAppearance_1.appearanceRecord)(state));
}
function trafficCells(realm, cx, cy) { return realmDoc(realm).collection('chunks').doc((0, world_1.chunkKey)(cx, cy)).collection('traffic'); }
function trafficQueue(realm) { return realmDoc(realm).collection('trafficExpiry'); }
function writeTraffic(tx, r) {
    for (const p of (0, worldTraffic_1.routeSectors)(r))
        tx.set(trafficCells(r.realm, p.x, p.y).doc((0, worldTraffic_1.cleanupKey)(r)), r);
    tx.set(trafficQueue(r.realm).doc((0, worldTraffic_1.cleanupKey)(r)), r);
}
function deleteTraffic(tx, r) {
    for (const p of (0, worldTraffic_1.routeSectors)(r))
        tx.delete(trafficCells(r.realm, p.x, p.y).doc((0, worldTraffic_1.cleanupKey)(r)));
    tx.delete(trafficQueue(r.realm).doc((0, worldTraffic_1.cleanupKey)(r)));
}
// Track the already-read canonical player snapshot without any extra Firestore read.
// This also covers remote participants (recall at the source, group settlement, support
// dismissal) whose write plan does not carry an explicit previous State.
const trafficReads = new WeakMap();
function trafficReadMap(tx) { let map = trafficReads.get(tx); if (!map) {
    map = new Map();
    trafficReads.set(tx, map);
} return map; }
async function readPlayerDoc(tx, ref) {
    const doc = await tx.get(ref);
    if (/^demoPlayers\/[^/]+$/.test(ref.path)) {
        let prior = [];
        if (doc.exists && !requiresSync(doc)) {
            try {
                prior = (0, worldTraffic_1.routeSnapshots)(doc.data(), Date.now());
            }
            catch { /* readPlayer validates the real state */ }
        }
        trafficReadMap(tx).set(ref.path, prior);
    }
    return doc;
}
function updateTraffic(tx, ref, state, previous) {
    const now = Date.now(), next = (0, worldTraffic_1.routeSnapshots)(state, now), cache = trafficReadMap(tx), prior = cache.get(ref.path) ?? (previous ? (0, worldTraffic_1.routeSnapshots)(previous, now) : []);
    for (const r of prior) {
        const n = next.find(x => (0, worldTraffic_1.routeKey)(x) === (0, worldTraffic_1.routeKey)(r) && x.realm === r.realm);
        if (!n)
            deleteTraffic(tx, r);
        else if ((0, worldTraffic_1.cleanupKey)(r) !== (0, worldTraffic_1.cleanupKey)(n))
            deleteTraffic(tx, r);
    }
    for (const r of next)
        if (!prior.some(p => (0, worldTraffic_1.sameRoute)(p, r)))
            writeTraffic(tx, r);
    cache.set(ref.path, next);
}
async function readTraffic(tx, player, cx, cy, now) {
    const realm = currentRealm(), page = await tx.get(trafficCells(realm, cx, cy).orderBy(firestore_1.FieldPath.documentId()).startAfter((0, worldTraffic_1.trafficAfter)(now)).limit(worldTraffic_1.TRAFFIC_RULES.candidates + 1));
    return (0, worldTraffic_1.trafficView)(page.docs.map(d => ({ id: d.id, data: d.data() })), player, cx, cy, now);
}
function writePlayer(tx, ref, state, previous) {
    const uid = ref.path.split('/')[1];
    if (ref.path !== 'demoPlayers/' + uid)
        throw Error('PERSONAL_DEADLINE_INTEGRITY');
    const realm = (0, kingdoms_1.residenceId)(state), task = (0, personalDeadlines_1.personalDeadline)(uid, realm, state), work = personalDeadlineRef(realm, (0, personalDeadlines_1.personalDeadlineKey)(uid));
    tx.set(ref, state);
    if (task)
        tx.set(work, task);
    else
        tx.delete(work);
    // Separate from occupancy: a visual record alone can never create a castle.
    if (state.home && !(0, cityAppearance_1.sameCityAppearance)(previous, state))
        writeCityVisual(tx, state);
    updateTraffic(tx, ref, state, previous);
}
function memberRef(uid, realm = currentRealm()) { return realmDoc(realm).collection('contributions').doc(uid); }
function scopedTransaction(uid, fn, allocate = false) {
    return db.runTransaction(async (tx) => {
        const player = await readPlayerDoc(tx, stateRef(uid));
        let id = (0, kingdoms_1.residenceId)(player.exists ? player.data() : undefined);
        let registry = null, changed = false;
        if ((0, stageAccess_1.access)(process.env).mode === 'STAGE') {
            const now = Date.now(), capacity = (0, realmRegistry_1.registryCapacity)(process.env), record = await tx.get(registryRef());
            registry = registryFrom(record.data(), now);
            if (capacity !== null) {
                if (!registry) {
                    const legacy = await Promise.all(kingdoms_1.KINGDOMS.map(k => tx.get(realmDoc(k.id))));
                    registry = (0, realmRegistry_1.bootstrapRegistry)(capacity, legacy.map(d => ({ exists: d.exists, contributors: d.exists ? validRealmLedger(d.data()).contributors : 0 })));
                    changed = !!registry;
                    if (player.exists && !allocate)
                        throw new engine_1.GameError('SYNC_REQUIRED');
                }
                if (allocate && !player.exists) {
                    const admission = (0, realmRegistry_1.admitRealm)(registry, capacity, now), prior = registry?.entries.find(e => e.id === admission.id);
                    const ledger = await tx.get(realmDoc(admission.id));
                    if (admission.created && ledger.exists || !admission.created && (ledger.exists ? validRealmLedger(ledger.data()).contributors : 0) !== prior.admitted)
                        throw Error('KINGDOM_REGISTRY_LEDGER');
                    id = admission.id;
                    registry = admission.registry;
                    changed = true;
                }
                else if (player.exists) {
                    if (!registry)
                        throw Error('KINGDOM_REGISTRY_NOT_OPEN');
                    const entry = (0, realmRegistry_1.realmEntry)(registry, id);
                    {
                        const [ledger, member] = await Promise.all([tx.get(realmDoc(id)), tx.get(memberRef(uid, id))]);
                        if (!ledger.exists || !member.exists || validRealmLedger(ledger.data()).contributors !== entry.admitted)
                            throw Error('KINGDOM_REGISTRY_LEDGER');
                    }
                }
                if (allocate || player.exists) {
                    const result = await registryScope.run(registry, () => realmScope.run(id, () => fn(tx)));
                    // New player and allocation are committed together, after all handler reads.
                    if (changed)
                        tx.set(registryRef(), registry);
                    return result;
                }
            }
        }
        if (allocate && !player.exists) {
            const docs = await Promise.all(kingdoms_1.KINGDOMS.map(k => tx.get(realmDoc(k.id))));
            id = (0, kingdoms_1.chooseKingdom)(Object.fromEntries(kingdoms_1.KINGDOMS.map((k, i) => [k.id, docs[i].exists ? docs[i].data().contributors : 0])));
        }
        if (!fixedRealm(id))
            throw Error('KINGDOM_DESTINATION');
        return registryScope.run(null, () => realmScope.run(id, () => fn(tx)));
    });
}
function readRealm(realm, member) {
    const ledger = realm.exists ? realm.data() : (0, sharedRealm_1.emptyRealm)();
    return { ledger, member: member.exists ? member.data() : undefined };
}
function commitRealm(tx, uid, plan) {
    if (plan.changed) {
        tx.set(realmRef(), plan.ledger, { merge: true });
        tx.set(memberRef(uid), plan.member);
    }
}
function response(state, now, plan) {
    const player = (0, integrity_1.assertPlayerIntegrity)((0, sharedRealm_1.cleanPlayer)(state)), context = (0, sharedRealm_1.withRealm)(player, plan.ledger.points);
    return { serverTimeMs: now, state: player, derived: { ...(0, strategy_1.derived)(context, now), administration: (0, engine_1.administrationView)(context, now), military: (0, military_1.militaryView)(context, now), cityWar: (0, cityMarch_1.marchView)(player, now), rally: (0, rallies_1.rallyPersonalView)(player, now), reinforcements: (0, reinforcements_1.supportView)(player, now), sharedRealm: (0, sharedRealm_1.sharedRealmView)(plan.ledger, plan.member, now) } };
}
function readPlayer(doc, now) { const s = (0, integrity_1.assertPlayerIntegrity)((0, sharedRealm_1.cleanPlayer)((0, engine_1.migrate)(doc.data(), now))); try {
    if ((0, kingdoms_1.residenceId)(s) !== currentRealm())
        throw Error('realm');
    (0, provinces_1.checkProvincePlayer)(s, 'SHARED');
    (0, occasions_1.checkOccasions)(s.activities, 'SHARED');
}
catch {
    throw new integrity_1.IntegrityError('shared.mode');
} return s; }
function settledPlayer(doc, now) { return (0, integrity_1.assertPlayerIntegrity)((0, engine_1.settle)(doc.exists ? readPlayer(doc, now) : (0, engine_1.initialState)(now), now)); }
function requiresSync(doc) { const raw = doc.data(); return !doc.exists || raw?.schemaVersion !== 2 || raw?.ruleset !== catalog_1.RULESET || Object.hasOwn(raw ?? {}, 'developmentTargets') || Object.hasOwn(raw ?? {}, 'sharedRealmPoints'); }
exports.syncState = playerCall('syncState', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    const ref = stateRef(uid);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m] = await Promise.all([readPlayerDoc(tx, ref), tx.get(realmRef()), tx.get(memberRef(uid))]);
            const now = Date.now();
            let state = settledPlayer(doc, now);
            if (!doc.exists)
                state.kingdom = { id: currentRealm(), freeUsed: false, assignedAtMs: now, lastTransferAtMs: null, lastRelocateAtMs: null };
            const owner = await registerCityPlan(tx, uid, state);
            const supportDefense = await automaticSupportDefensePlan(tx, uid, state, now);
            const auto = supportDefense ? null : await automaticMarchPlan(tx, uid, state, now);
            if (auto)
                state = auto.state;
            const rally = supportDefense ? null : await automaticRallyPlan(tx, uid, state, now);
            if (rally)
                state = rally.state;
            const rallyRepair = await repairLegacyRallyDeadline(tx, uid, state);
            const wildAuto = await automaticWildPlan(tx, uid, state, now);
            if (wildAuto)
                state = wildAuto.state;
            const base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
            const changed = requiresSync(doc) || state.revision !== doc.data()?.revision;
            const task = changed ? null : (0, personalDeadlines_1.personalDeadline)(uid, currentRealm(), state);
            let repairVisual = false;
            if (state.home) {
                const [cell, visual] = await Promise.all([tx.get(cityCell(state.home)), tx.get(cityVisualRef(state.home))]);
                if (cell.exists) {
                    (0, worldSector_1.checkHomeCell)(state.home, cell.data());
                    repairVisual = !(0, cityAppearance_1.equalCityAppearance)((0, cityAppearance_1.readCityAppearance)(visual.data(), currentRealm(), state.home), (0, cityAppearance_1.cityAppearance)(state));
                }
            }
            const trafficRepairs = [];
            const priorRoutes = doc.exists && !requiresSync(doc) ? (0, worldTraffic_1.routeSnapshots)(doc.data(), now) : [];
            for (const route of (0, worldTraffic_1.routeSnapshots)(state, now).filter(r => !changed || priorRoutes.some(p => (0, worldTraffic_1.sameRoute)(p, r)))) {
                const q = await tx.get(trafficQueue(route.realm).doc((0, worldTraffic_1.cleanupKey)(route)));
                const saved = (0, worldTraffic_1.readRoute)(q.data(), route.realm, (0, worldTraffic_1.cleanupKey)(route), true);
                if (!saved || !(0, worldTraffic_1.sameRoute)(saved, route)) {
                    trafficRepairs.push(route);
                    continue;
                }
                // Repair the currently visible sector as well, even if its cleanup task survived.
                const sector = (0, worldTraffic_1.routeSectors)(route).find(p => (0, worldTraffic_1.sighting)(route, p.x, p.y, now) !== null);
                if (sector) {
                    const cell = await tx.get(trafficCells(route.realm, sector.x, sector.y).doc((0, worldTraffic_1.cleanupKey)(route)));
                    const current = (0, worldTraffic_1.readRoute)(cell.data(), route.realm, (0, worldTraffic_1.cleanupKey)(route), true);
                    if (!current || !(0, worldTraffic_1.sameRoute)(current, route))
                        trafficRepairs.push(route);
                }
            }
            let repairTask = false;
            if (task) {
                const existing = await tx.get(personalDeadlineRef(currentRealm(), task.id));
                try {
                    repairTask = !existing.exists || !(0, personalDeadlines_1.samePersonalDeadline)((0, personalDeadlines_1.checkPersonalDeadline)(existing.data(), task.id, currentRealm()), task);
                }
                catch {
                    repairTask = true;
                }
            }
            await recordEnrolledPalace(tx, uid, now, plan, state);
            if (repairTask && task)
                tx.set(personalDeadlineRef(currentRealm(), task.id), task);
            if (owner)
                tx.set(owner, { uid });
            if (supportDefense)
                for (const w of supportDefense)
                    commitMarchWrite(tx, w);
            if (auto)
                for (const w of auto.writes)
                    commitMarchWrite(tx, w);
            if (rally)
                for (const w of rally.writes)
                    commitMarchWrite(tx, w);
            if (rallyRepair)
                commitMarchWrite(tx, rallyRepair);
            if (wildAuto)
                for (const w of wildAuto.writes)
                    commitMarchWrite(tx, w);
            const oldSupport = doc.data()?.supportDuty;
            if (oldSupport?.returnAtMs != null && oldSupport.returnAtMs <= now && state.supportDuty?.id !== oldSupport.id)
                tx.delete(supportReturnRef(oldSupport.id));
            const priorDuty = doc.data()?.rallyDuty;
            if (priorDuty?.returnAtMs != null && priorDuty.returnAtMs <= now && state.rallyDuty?.id !== priorDuty.id)
                tx.delete(rallyDeadlineRef((0, rallyDeadlines_1.rallyReturnKey)(priorDuty.id, uid)));
            const previous = doc.exists && !requiresSync(doc) ? doc.data() : undefined;
            if (changed)
                writePlayer(tx, ref, state, previous);
            if (repairVisual && (!changed || (0, cityAppearance_1.sameCityAppearance)(previous, state)))
                writeCityVisual(tx, state);
            for (const route of trafficRepairs)
                writeTraffic(tx, route);
            commitRealm(tx, uid, plan);
            return response(state, now, plan);
        }, true);
    }
    catch (e) {
        return rethrow(e);
    }
});
async function execute(uid, data) {
    const { operationId, expectedRevision } = data;
    if (typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(operationId) || /^__.*__$/.test(operationId) || typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    let action;
    try {
        action = (0, engine_1.parseAction)(data.action);
        if (action.type === 'PLEDGE_LOCAL_PROVINCE' || action.type === 'CLAIM_LOCAL_PROVINCE')
            throw new engine_1.GameError('PROVINCE_LOCAL_ONLY');
    }
    catch (e) {
        if (e instanceof engine_1.GameError)
            throw new https_1.HttpsError('invalid-argument', e.reason);
        throw e;
    }
    const key = fingerprint(action), ref = stateRef(uid), op = ref.collection('operations').doc(operationId);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [record, doc, r, m] = await Promise.all([tx.get(op), readPlayerDoc(tx, ref), tx.get(realmRef()), tx.get(memberRef(uid))]);
            const now = Date.now();
            if (!doc.exists)
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const old = readPlayer(doc, now), base = readRealm(r, m);
            if (record.exists) {
                const prior = record.data();
                if (!(0, integrity_1.validReceipt)(prior, old.revision))
                    throw new https_1.HttpsError('failed-precondition', 'OPERATION_RECEIPT_INCONSISTENT');
                const priorKey = prior.actionKey ?? fingerprint({ type: 'UPGRADE_BUILDING', building: prior.building });
                if (priorKey !== key || prior.expectedRevision !== expectedRevision)
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                const state = (0, engine_1.settle)(old, now), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
                await recordEnrolledPalace(tx, uid, now, plan, state);
                if (requiresSync(doc) || state.revision !== old.revision)
                    writePlayer(tx, ref, state, old);
                commitRealm(tx, uid, plan);
                return { ...response(state, now, plan), acceptedRevision: prior.acceptedRevision, replayed: true };
            }
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            if (old.revision !== expectedRevision)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const settled = (0, engine_1.settle)(old, now), before = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled);
            if (wildPending(settled, now) && action.type !== 'FINISH_WILD')
                throw Error('WILD_SYNC_REQUIRED');
            if ((0, cityMarch_1.dueMarches)(settled, now).length)
                throw Error('MARCH_SYNC_REQUIRED');
            if (settled.rallyDuty?.returnAtMs === null && settled.rallyDuty.arriveAtMs !== null && now >= settled.rallyDuty.arriveAtMs)
                throw Error('RALLY_SYNC_REQUIRED');
            if ((0, cityMarch_1.marchAction)(action.type) || (0, rallies_1.rallyAction)(action.type) || (0, reinforcements_1.supportAction)(action.type)) {
                const result = (0, reinforcements_1.supportAction)(action.type) ? await planSupportAction(tx, uid, settled, action, operationId, now, old.revision) : (0, rallies_1.rallyAction)(action.type) ? await planRallyAction(tx, uid, settled, action, operationId, now, old.revision) : await planCityMarch(tx, uid, settled, action, operationId, now, old.revision);
                const remoteMember = result.other ? await tx.get(memberRef(result.other.uid)) : null;
                const remotePlan = result.other ? (0, sharedRealm_1.reconcileRealm)(base.ledger, remoteMember?.exists ? remoteMember.data() : undefined, result.other.state) : null;
                const plan = (0, sharedRealm_1.reconcileRealm)(remotePlan?.ledger ?? base.ledger, base.member, result.state);
                await recordEnrolledPalace(tx, uid, now, plan, result.state);
                if (remotePlan?.changed && result.other) {
                    tx.set(memberRef(result.other.uid), remotePlan.member);
                    if (!plan.changed)
                        tx.set(realmRef(), remotePlan.ledger, { merge: true });
                }
                for (const w of result.writes)
                    commitMarchWrite(tx, w);
                writePlayer(tx, ref, result.state, old);
                tx.create(op, { actionKey: key, expectedRevision, acceptedRevision: result.state.revision, createdAtMs: now });
                commitRealm(tx, uid, plan);
                return { ...response(result.state, now, plan), fieldAction: result.view, acceptedRevision: result.state.revision, replayed: false };
            }
            if (worldFieldAction(action) || (0, regionalSeats_1.seatAction)(action.type) || (0, seatFunds_1.fundAction)(action.type) || (0, landContests_1.contestAction)(action.type)) {
                const result = (0, landContests_1.contestAction)(action.type) ? await planContestAction(tx, uid, settled, action, operationId, now, old.revision) : (0, seatFunds_1.fundAction)(action.type) ? await planFundAction(tx, uid, settled, action, operationId, now, old.revision) : (0, regionalSeats_1.seatAction)(action.type) ? await planSeatAction(tx, uid, settled, action, operationId, now, old.revision) : await planFieldAction(tx, uid, settled, action, operationId, now, old.revision);
                const plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, result.state);
                await recordEnrolledPalace(tx, uid, now, plan, result.state);
                for (const write of result.writes)
                    commitMarchWrite(tx, write);
                writePlayer(tx, ref, result.state, old);
                tx.create(op, { actionKey: key, expectedRevision, acceptedRevision: result.state.revision, createdAtMs: now });
                commitRealm(tx, uid, plan);
                return { ...response(result.state, now, plan), fieldAction: result.view, acceptedRevision: result.state.revision, replayed: false };
            }
            requireVisibleResource(action);
            if (kingdomMove(action)) {
                const move = await planKingdomMove(tx, uid, settled, action, now, old.revision, before);
                if (move.transfer) {
                    if (move.registry)
                        tx.set(registryRef(), move.registry);
                    tx.delete(personalDeadlineRef(currentRealm(), (0, personalDeadlines_1.personalDeadlineKey)(uid)));
                    commitRealm(tx, uid, before);
                    tx.set(realmDoc(move.destination), move.plan.ledger, { merge: true });
                    tx.create(memberRef(uid, move.destination), move.plan.member);
                    tx.create(ref.collection('kingdomTransfers').doc(operationId), { from: currentRealm(), to: move.destination, oldHome: settled.home, newHome: move.state.home, atMs: now, regional: move.archive });
                    tx.set(realmRef().collection('departedResidents').doc(allianceIdentity(uid)), { atMs: now });
                }
                else {
                    await recordEnrolledPalace(tx, uid, now, before, move.state);
                    commitRealm(tx, uid, before);
                }
                tx.delete(cityVisualRef(settled.home));
                tx.delete(move.source);
                tx.create(move.target, { x: move.state.home.x, y: move.state.home.y, kind: 'CASTLE' });
                tx.delete(move.sourceOwner);
                tx.create(move.targetOwner, { uid });
                writePlayer(tx, ref, move.state, old);
                tx.create(op, { actionKey: key, expectedRevision, acceptedRevision: move.state.revision, createdAtMs: now });
                return { ...response(move.state, now, move.plan), acceptedRevision: move.state.revision, replayed: false };
            }
            if ((0, exchange_1.exchangeCommand)(action)) {
                const trade = await planExchange(tx, uid, settled, action, operationId, now, old.revision);
                const other = trade.partner ? await tx.get(memberRef(trade.partner.uid)) : null;
                const remotePlan = trade.partner ? (0, sharedRealm_1.reconcileRealm)(base.ledger, other?.exists ? other.data() : undefined, trade.partner.state) : null;
                const plan = (0, sharedRealm_1.reconcileRealm)(remotePlan?.ledger ?? base.ledger, base.member, trade.state);
                await recordEnrolledPalace(tx, uid, now, plan, trade.state);
                if (remotePlan?.changed && trade.partner) {
                    tx.set(memberRef(trade.partner.uid), remotePlan.member);
                    if (!plan.changed)
                        tx.set(realmRef(), remotePlan.ledger, { merge: true });
                }
                commitExchange(tx, trade);
                writePlayer(tx, ref, trade.state, old);
                tx.create(op, { actionKey: key, expectedRevision, acceptedRevision: trade.state.revision, createdAtMs: now });
                commitRealm(tx, uid, plan);
                return { ...response(trade.state, now, plan), acceptedRevision: trade.state.revision, replayed: false };
            }
            // Preserve the submitted revision contract: settlement and action are one atomic commit.
            const calendar = action.type === 'ENROLL_OCCASION' ? await readOccasionCalendar(tx, now) : action.type === 'REPORT_OCCASION' ? [] : undefined;
            const field = frontierCommand(action) ? await readFrontierContext(tx, uid, settled, action.region) : undefined;
            const prize = action.type === 'CLAIM_PALACE_PRIZE' ? await readPalacePrize(tx, uid, action.weekId, now) : undefined;
            const state = (0, sharedRealm_1.cleanPlayer)((0, engine_1.applyAction)((0, sharedRealm_1.withRealm)({ ...settled, revision: old.revision }, before.ledger.points), action, operationId, now, calendar, field?.context, prize));
            const fieldReport = action.type === 'REPORT_FRONTIER' && field ? (0, frontier_1.reportFrontier)(field.context.public, field.mark, (0, frontier_1.frontierRegion)(state, action.region).earned.length) : undefined;
            const eventWrites = occasionCommand(action) ? await planOccasionReports(tx, uid, settled, state) : [];
            const plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
            await recordEnrolledPalace(tx, uid, now, plan, state);
            commitOccasionReports(tx, eventWrites);
            if (fieldReport?.changed && field) {
                tx.set(field.ref, fieldReport.public);
                tx.set(field.member, { achieved: fieldReport.reported });
            }
            writePlayer(tx, ref, state, old);
            tx.create(op, { actionKey: key, expectedRevision, acceptedRevision: state.revision, createdAtMs: now });
            commitRealm(tx, uid, plan);
            return { ...response(state, now, plan), acceptedRevision: state.revision, replayed: false };
        });
    }
    catch (e) {
        return rethrow(e);
    }
}
exports.gameAction = playerCall('gameAction', request => execute(guard(request.auth), object(request.data, ['operationId', 'expectedRevision', 'action'])));
exports.upgradeBuilding = playerCall('upgradeBuilding', request => { const uid = guard(request.auth), data = object(request.data, ['operationId', 'expectedRevision', 'building']); return execute(uid, { operationId: data.operationId, expectedRevision: data.expectedRevision, action: { type: 'UPGRADE_BUILDING', building: data.building } }); });
function cells(cx, cy, realm = currentRealm()) { return realmDoc(realm).collection('chunks').doc((0, world_1.chunkKey)(cx, cy)).collection('cells'); }
function worldFailure(e) {
    if (e instanceof Error && e.message === 'INVALID_SECTOR')
        throw new https_1.HttpsError('invalid-argument', 'INVALID_SECTOR');
    if (e instanceof Error && ['WORLD_CELL_INTEGRITY', 'JOIN_WORLD_REQUIRED'].includes(e.message))
        throw new https_1.HttpsError('failed-precondition', e.message);
    return rethrow(e);
}
exports.joinWorld = playerCall('joinWorld', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    const ref = stateRef(uid);
    const seed = (0, node_crypto_1.createHash)('sha256').update(uid).digest().readUInt32BE(0);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m] = await Promise.all([readPlayerDoc(tx, ref), tx.get(realmRef()), tx.get(memberRef(uid))]);
            const now = Date.now();
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const old = readPlayer(doc, now), settled = (0, integrity_1.assertPlayerIntegrity)((0, engine_1.settle)(old, now)), base = readRealm(r, m);
            if (old.home) {
                const h = old.home, cell = await tx.get(cells(Math.floor(h.x / world_1.CHUNK_SIZE), Math.floor(h.y / world_1.CHUNK_SIZE)).doc((0, world_1.tileKey)(h.x, h.y)));
                (0, worldSector_1.checkHomeCell)(h, cell.data());
                const owner = await registerCityPlan(tx, uid, settled), visual = await tx.get(cityVisualRef(h));
                const plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled);
                await recordEnrolledPalace(tx, uid, now, plan, settled);
                if (owner)
                    tx.set(owner, { uid });
                if (settled.revision !== old.revision)
                    writePlayer(tx, ref, settled, old);
                if (!(0, cityAppearance_1.equalCityAppearance)((0, cityAppearance_1.readCityAppearance)(visual.data(), currentRealm(), h), (0, cityAppearance_1.cityAppearance)(settled)) && (settled.revision === old.revision || (0, cityAppearance_1.sameCityAppearance)(old, settled)))
                    writeCityVisual(tx, settled);
                commitRealm(tx, uid, plan);
                return { ...response(settled, now, plan), replayed: true };
            }
            for (let i = 0; i < 32; i++) {
                const p = (0, world_1.candidate)(seed, i);
                if ((0, worldLand_1.protectedLand)(p.x, p.y))
                    continue;
                const cell = cells(Math.floor(p.x / world_1.CHUNK_SIZE), Math.floor(p.y / world_1.CHUNK_SIZE)).doc((0, world_1.tileKey)(p.x, p.y));
                if ((await tx.get(cell)).exists || await hasPlot(tx, p) || (await tx.get(cityOwnerRef(p))).exists)
                    continue;
                const state = { ...settled, home: { ...p, realm: currentRealm() }, revision: settled.revision + 1 };
                const plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
                await recordEnrolledPalace(tx, uid, now, plan, state);
                tx.create(cell, { x: p.x, y: p.y, kind: 'CASTLE' });
                tx.create(cityOwnerRef(p), { uid });
                writePlayer(tx, ref, state);
                commitRealm(tx, uid, plan);
                return { ...response(state, now, plan), replayed: false };
            }
            throw new https_1.HttpsError('resource-exhausted', 'WORLD_ALLOCATION_BUSY');
        });
    }
    catch (e) {
        return worldFailure(e);
    }
});
exports.getSector = playerCall('getSector', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['cx', 'cy', 'after']);
    try {
        const search = (0, worldSector_1.sectorQuery)(data.cx, data.cy, data.after);
        return await scopedTransaction(uid, async (tx) => {
            const player = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(player))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(player, now);
            if (!old.home)
                throw new https_1.HttpsError('failed-precondition', 'JOIN_WORLD_REQUIRED');
            const h = old.home;
            let q = cells(search.cx, search.cy).orderBy(firestore_1.FieldPath.documentId()).limit(worldSector_1.SECTOR_PAGE_SIZE + 1);
            if (search.after !== null)
                q = q.startAfter(search.after);
            const [location, page] = await Promise.all([tx.get(cells(Math.floor(h.x / world_1.CHUNK_SIZE), Math.floor(h.y / world_1.CHUNK_SIZE)).doc((0, world_1.tileKey)(h.x, h.y))), tx.get(q)]);
            (0, worldSector_1.checkHomeCell)(h, location.data());
            // Read-only projection, no speculative writes or new realm contributions on map browsing.
            const projected = (0, integrity_1.assertPlayerIntegrity)((0, engine_1.settle)(old, now));
            const view = (0, worldSector_1.sectorView)(search, page.docs.map(d => ({ id: d.id, data: d.data() })), projected, old.revision, now);
            const visuals = await Promise.all(view.castles.map(c => tx.get(cityVisualRef(c))));
            const castleAppearances = view.castles.flatMap((c, i) => { const a = c.x === h.x && c.y === h.y ? (0, cityAppearance_1.cityAppearance)(old) : (0, cityAppearance_1.readCityAppearance)(visuals[i].data(), currentRealm(), c); return a ? [{ x: c.x, y: c.y, appearance: a }] : []; });
            const land = await readLand(tx, search.cx, search.cy), anchor = (0, wildlifeMap_1.wildAnchor)(search.cx, search.cy);
            let creatures = [];
            if (anchor) {
                const [w, c] = await Promise.all([tx.get(wildRef(anchor)), tx.get(cityCell(anchor))]);
                if (!c.exists)
                    creatures = [(0, wildlife_1.wildView)(anchor, (0, wildlife_1.checkWildLease)(w.data(), anchor), now, allianceIdentity(uid))];
            }
            const [contestIndex, member] = await Promise.all([readContestIndex(tx, search.cx, search.cy), charterMembership(tx, uid)]);
            const ownContest = member ? await readContestLock(tx, member.tag) : null;
            for (const mark of Object.values(contestIndex.board.items)) {
                const plot = land.board.plots[(0, world_1.tileKey)(mark.x, mark.y)];
                if (!plot || plot.tag !== mark.holder || plot.flagLevel !== 0)
                    throw Error('CONTEST_INDEX_INTEGRITY');
            }
            const traffic = await readTraffic(tx, projected, search.cx, search.cy, now);
            return { ...view, traffic, fieldMissions: (0, worldFieldMissions_1.fieldMissionView)(projected), castleAppearances, homeAppearance: (0, cityAppearance_1.cityAppearance)(old), cityWar: (0, cityMarch_1.marchView)(projected, now), rally: (0, rallies_1.rallyPersonalView)(projected, now), reinforcements: (0, reinforcements_1.supportView)(projected, now), contests: Object.values(contestIndex.board.items), ownContest, landDuty: projected.landDuty ?? null, nodes: (0, world_1.visibleNodes)(search.cx, search.cy).map(n => (0, world_1.playerResourceSite)(projected, n)), landRevision: land.board.revision, territory: Object.values(land.board.plots), creatures, wildlife: { active: projected.wildlife?.active ?? null, history: projected.wildlife?.history ?? [], completed: projected.wildlife?.completed ?? 0, dailyLimit: wildlifeMap_1.WILD_LIMIT } };
        });
    }
    catch (e) {
        return worldFailure(e);
    }
});
// A map-only request, no sync, no world atlas reads, no automatic background polling.
exports.getSectorTraffic = playerCall('getSectorTraffic', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['cx', 'cy']);
    try {
        const search = (0, worldSector_1.sectorQuery)(data.cx, data.cy, null);
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), player = readPlayer(doc, now);
            if (!player.home)
                throw new https_1.HttpsError('failed-precondition', 'JOIN_WORLD_REQUIRED');
            return { realm: currentRealm(), cx: search.cx, cy: search.cy, playerRevision: player.revision, ...await readTraffic(tx, player, search.cx, search.cy, now) };
        });
    }
    catch (e) {
        return worldFailure(e);
    }
});
exports.previewGameAction = playerCall('previewGameAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['action', 'expectedRevision']);
    if (typeof data.expectedRevision !== 'number' || !Number.isSafeInteger(data.expectedRevision) || data.expectedRevision < 0)
        throw new https_1.HttpsError('invalid-argument', 'INVALID_REVISION');
    let action;
    try {
        action = (0, engine_1.parseAction)(data.action);
        if (action.type === 'PLEDGE_LOCAL_PROVINCE' || action.type === 'CLAIM_LOCAL_PROVINCE')
            throw new engine_1.GameError('PROVINCE_LOCAL_ONLY');
    }
    catch (e) {
        if (e instanceof engine_1.GameError)
            throw new https_1.HttpsError('invalid-argument', e.reason);
        throw e;
    }
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid))]);
            const now = Date.now();
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const old = readPlayer(doc, now);
            if (old.revision !== data.expectedRevision)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const state = (0, engine_1.settle)(old, now), base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
            if (wildPending(state, now) && action.type !== 'FINISH_WILD')
                throw Error('WILD_SYNC_REQUIRED');
            if ((0, cityMarch_1.dueMarches)(state, now).length)
                throw Error('MARCH_SYNC_REQUIRED');
            if (state.rallyDuty?.returnAtMs === null && state.rallyDuty.arriveAtMs !== null && now >= state.rallyDuty.arriveAtMs)
                throw Error('RALLY_SYNC_REQUIRED');
            if ((0, cityMarch_1.marchAction)(action.type) || (0, rallies_1.rallyAction)(action.type) || (0, reinforcements_1.supportAction)(action.type)) {
                const next = (0, reinforcements_1.supportAction)(action.type) ? await planSupportAction(tx, uid, state, action, 'preview-support', now, old.revision, true) : (0, rallies_1.rallyAction)(action.type) ? await planRallyAction(tx, uid, state, action, 'preview-rally', now, old.revision, true) : await planCityMarch(tx, uid, state, action, 'preview-city-march', now, old.revision, true);
                return { serverTimeMs: now, revision: old.revision, balanceDelta: Object.fromEntries(['wheat', 'iron', 'gold'].map(k => [k, next.state.resources[k] - state.resources[k]])), itemDelta: Object.fromEntries(Object.entries(next.state.inventory).map(([k, v]) => [k, v - state.inventory[k]]).filter(([, v]) => v !== 0)), heroShardDelta: {}, job: null, expedition: null, fieldAction: next.view, projected: (0, strategy_1.derived)((0, sharedRealm_1.withRealm)(next.state, plan.ledger.points), now) };
            }
            if (worldFieldAction(action) || (0, regionalSeats_1.seatAction)(action.type) || (0, seatFunds_1.fundAction)(action.type) || (0, landContests_1.contestAction)(action.type)) {
                const next = (0, landContests_1.contestAction)(action.type) ? await planContestAction(tx, uid, state, action, 'preview-field-operation', now, old.revision) : (0, seatFunds_1.fundAction)(action.type) ? await planFundAction(tx, uid, state, action, 'preview-field-operation', now, old.revision) : (0, regionalSeats_1.seatAction)(action.type) ? await planSeatAction(tx, uid, state, action, 'preview-field-operation', now, old.revision) : await planFieldAction(tx, uid, state, action, 'preview-field-operation', now, old.revision);
                return { serverTimeMs: now, revision: old.revision, balanceDelta: Object.fromEntries(['wheat', 'iron', 'gold'].map(k => [k, next.state.resources[k] - state.resources[k]])), itemDelta: {}, heroShardDelta: {}, job: null, expedition: null, fieldAction: next.view, projected: (0, strategy_1.derived)((0, sharedRealm_1.withRealm)(next.state, plan.ledger.points), now) };
            }
            requireVisibleResource(action);
            if (kingdomMove(action)) {
                const move = await planKingdomMove(tx, uid, state, action, now, old.revision, plan);
                return { serverTimeMs: now, revision: old.revision, balanceDelta: { wheat: 0, iron: 0, gold: 0 }, itemDelta: {}, heroShardDelta: {}, job: null, expedition: null, kingdomMove: { from: currentRealm(), to: move.destination, home: move.state.home, regionalArchive: move.transfer }, projected: (0, strategy_1.derived)((0, sharedRealm_1.withRealm)(move.state, move.plan.ledger.points), now) };
            }
            if ((0, exchange_1.exchangeCommand)(action)) {
                const trade = await planExchange(tx, uid, state, action, 'preview-exchange', now, old.revision);
                return { serverTimeMs: now, revision: old.revision, balanceDelta: Object.fromEntries(['wheat', 'iron', 'gold'].map(k => [k, trade.state.resources[k] - state.resources[k]])), itemDelta: {}, heroShardDelta: {}, job: null, expedition: null, projected: (0, strategy_1.derived)((0, sharedRealm_1.withRealm)(trade.state, plan.ledger.points), now) };
            }
            const calendar = action.type === 'ENROLL_OCCASION' ? await readOccasionCalendar(tx, now) : action.type === 'REPORT_OCCASION' ? [] : undefined;
            const field = frontierCommand(action) ? await readFrontierContext(tx, uid, state, action.region) : undefined;
            const prize = action.type === 'CLAIM_PALACE_PRIZE' ? await readPalacePrize(tx, uid, action.weekId, now) : undefined;
            const preview = (0, engine_1.previewAction)((0, sharedRealm_1.withRealm)({ ...state, revision: old.revision }, plan.ledger.points), action, now, calendar, field?.context, prize);
            if (action.type === 'REPORT_FRONTIER' && field)
                (0, frontier_1.reportFrontier)(field.context.public, field.mark, (0, frontier_1.frontierRegion)(state, action.region).earned.length);
            return { serverTimeMs: now, ...preview };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// Regional community commissions: one aggregate per province plus private member high-water marks.
function frontierCommand(a) { return a.type === 'REPORT_FRONTIER' || a.type === 'CLAIM_FRONTIER_COMMUNITY'; }
function frontierRef(region) { return realmRef().collection('frontier').doc(String(region)); }
async function readFrontierContext(tx, uid, state, region) {
    const ref = frontierRef(region), member = ref.collection('members').doc(uid), [doc, m] = await Promise.all([tx.get(ref), tx.get(member)]);
    const pub = doc.exists ? (0, frontier_1.checkFrontierPublic)(doc.data(), region) : (0, frontier_1.emptyFrontierPublic)(region), mark = m.exists ? m.data() : undefined;
    const context = { public: pub, reported: (0, frontier_1.frontierMark)(pub, mark, (0, frontier_1.frontierRegion)(state, region).earned.length) };
    return { ref, member, mark, context };
}
exports.getFrontierRegion = playerCall('getFrontierRegion', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['region']);
    if (!(0, provinces_1.validProvince)(data.region))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_FRONTIER');
    const region = data.region;
    try {
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), state = (0, engine_1.settle)(old, now);
            if (!state.home)
                throw new engine_1.GameError('JOIN_WORLD_REQUIRED');
            const { context } = await readFrontierContext(tx, uid, state, region), r = (0, frontier_1.frontierRegion)(state, region);
            return { playerRevision: old.revision, serverTimeMs: now, region, reported: context.reported, completed: r.earned.length, communityClaimed: r.communityClaimed, canReport: r.earned.length > context.reported,
                milestones: context.public.tiers.map((count, i) => ({ tier: i + 1, count, target: frontier_1.FRONTIER_TARGETS[i], ready: count >= frontier_1.FRONTIER_TARGETS[i] && context.reported >= i + 1 && r.earned.length >= i + 1 && r.communityClaimed === i })) };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// Palace records are separate from player saves. Read-only outside these callables.
function palaceRef() { return realmRef().collection('governance').doc('palace'); }
function palaceMemberRef(uid) { return palaceRef().collection('members').doc(uid); }
function palaceIdentity(uid) { return (0, node_crypto_1.createHash)('sha256').update(`palace:${currentRealm()}:${uid}`).digest('hex'); }
/** Normal sync/action records eligible completed work for an enrolled player.
 * No reads outside the open window, no enrollment or score provided by the device.
 * Must run before any transaction write; at most one extra read for non-members.
 */
async function recordEnrolledPalace(tx, uid, now, plan, state) {
    const forecastWrite = await planOccasionForecast(tx, uid, state, now);
    const level = (0, realm_1.realmLevel)(plan.ledger.points), window = (0, realm_1.palaceWindow)(now, level);
    if (window.phase !== 'OPEN') {
        if (forecastWrite)
            commitMarchWrite(tx, forecastWrite);
        return;
    }
    const entry = await tx.get(palaceMemberRef(uid));
    const member = entry.exists ? entry.data() : undefined;
    if (!member || member.weekId !== window.weekId) {
        if (forecastWrite)
            commitMarchWrite(tx, forecastWrite);
        return;
    }
    const p = await tx.get(palaceRef());
    const ledger = p.exists ? p.data() : (0, palace_1.emptyPalace)();
    if (ledger.round?.weekId !== window.weekId)
        throw new https_1.HttpsError('failed-precondition', 'PALACE_STATE_INCONSISTENT');
    const campaign = ledger.round.basis === palaceCampaign_1.CAMPAIGN_BASIS, points = campaign ? (0, palaceCampaign_1.palaceScore)(state, plan.member.points) : plan.member.points;
    const forecast = palaceForecast(state, plan.member.points, window.endAtMs, campaign);
    const result = (0, palace_1.updatePalace)(ledger, member, 'RECORD', window.weekId, palaceIdentity(uid), points, level, now, forecast);
    if (forecastWrite)
        commitMarchWrite(tx, forecastWrite);
    if (result.changed)
        tx.set(palaceRef(), result.ledger);
    if (result.memberChanged)
        tx.set(palaceMemberRef(uid), result.member);
}
// Project only already accepted work through the exclusive closing boundary.
function palaceForecast(state, personalPoints, endAtMs, campaign = false) {
    const future = (0, engine_1.settle)(state, endAtMs - 1), base = Math.max(personalPoints, (0, realm_1.contribution)(future));
    return campaign ? (0, palaceCampaign_1.palaceScore)(future, base) : base;
}
function palaceArchiveRef(weekId) { return palaceRef().collection('archives').doc(String(weekId)); }
async function archiveClosedPalace(tx, old, next) {
    if (!old.round || next.round?.weekId === old.round.weekId)
        return;
    const result = next.history.find(r => r.weekId === old.round.weekId);
    if (!result)
        throw Error('PALACE_ARCHIVE_INVALID');
    const value = (0, palace_1.palaceArchive)(result);
    if (!value)
        return;
    const ref = palaceArchiveRef(value.weekId), doc = await tx.get(ref);
    if (doc.exists)
        throw Error('PALACE_ARCHIVE_CONFLICT');
    tx.create(ref, value);
}
async function readPalacePrize(tx, uid, weekId, now) {
    const doc = await tx.get(palaceArchiveRef(weekId));
    if (!doc.exists)
        throw Error('PALACE_PRIZE_NOT_FINALIZED');
    const a = (0, palace_1.checkPalaceArchive)(doc.data(), weekId);
    if (now < a.closedAtMs)
        throw Error('PALACE_PRIZE_NOT_FINALIZED');
    const id = palaceIdentity(uid);
    return { weekId, points: a.scores.find(x => x.id === id)?.points ?? 0, winner: a.winningIds.includes(id) };
}
async function registeredPalaceTeam(tx, uid) {
    const id = allianceIdentity(uid), link = allianceLink(await tx.get(allianceLinkRef(id)));
    if (link.tag === null)
        return null;
    const doc = await tx.get(allianceRef(link.tag));
    if (!doc.exists)
        throw Error('PALACE_TEAM_INTEGRITY');
    const guild = (0, alliance_1.checkGuild)(doc.data(), link.tag);
    if (guild.closed || !guild.members.some(m => m.id === id))
        throw Error('PALACE_TEAM_INTEGRITY');
    return link.tag;
}
function palaceResponse(ledger, entry, state, basePoints, level, now, id) {
    const window = (0, realm_1.palaceWindow)(now, level), campaign = ledger.round?.weekId === window.weekId ? ledger.round.basis === palaceCampaign_1.CAMPAIGN_BASIS : entry?.weekId === window.weekId && entry.basis === palaceCampaign_1.CAMPAIGN_BASIS;
    const parts = (0, palaceCampaign_1.palaceScoreParts)(state, basePoints);
    return { ...(0, palace_1.palaceView)(ledger, entry, campaign ? (0, palaceCampaign_1.palaceScore)(state, basePoints) : basePoints, level, now, id), scoreParts: parts, awards: ledger.history.filter(r => r.basis === palaceCampaign_1.CAMPAIGN_BASIS).map(r => (0, palaceCampaign_1.prizeView)(state, { weekId: r.weekId, points: r.finalScores?.find(x => x.id === id)?.points ?? 0, winner: r.teamResult?.winningIds.includes(id) ?? false })) };
}
exports.getPalacePrizes = playerCall('getPalacePrizes', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['weekId']);
    if (typeof data.weekId !== 'number' || !Number.isSafeInteger(data.weekId) || data.weekId < 0)
        throw new https_1.HttpsError('invalid-argument', 'INVALID_PALACE_ACTION');
    const weekId = data.weekId;
    try {
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid)), now = Date.now();
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            return { serverTimeMs: now, award: (0, palaceCampaign_1.prizeView)(readPlayer(doc, now), await readPalacePrize(tx, uid, weekId, now)) };
        });
    }
    catch (e) {
        return palaceFailure(e);
    }
});
function palaceFailure(e) {
    if (e instanceof Error && e.message.startsWith('PALACE_'))
        throw new https_1.HttpsError('failed-precondition', e.message);
    return rethrow(e);
}
exports.getPalace = playerCall('getPalace', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m, p, entry] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid)), tx.get(palaceRef()), tx.get(palaceMemberRef(uid))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), base = readRealm(r, m), old = p.exists ? p.data() : (0, palace_1.emptyPalace)(), ledger = (0, palace_1.advancePalace)(old, now);
            const state = (0, engine_1.settle)(readPlayer(doc, now), now), points = Math.max(base.member?.points ?? 0, (0, realm_1.contribution)(state));
            await archiveClosedPalace(tx, old, ledger);
            if (ledger !== old)
                tx.set(palaceRef(), ledger);
            return { serverTimeMs: now, palace: palaceResponse(ledger, entry.exists ? entry.data() : undefined, state, points, (0, realm_1.realmLevel)(base.ledger.points), now, palaceIdentity(uid)) };
        });
    }
    catch (e) {
        return palaceFailure(e);
    }
});
exports.palaceAction = playerCall('palaceAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['type', 'weekId']);
    if ((data.type !== 'JOIN' && data.type !== 'RECORD') || typeof data.weekId !== 'number' || !Number.isSafeInteger(data.weekId) || data.weekId < 0)
        throw new https_1.HttpsError('invalid-argument', 'INVALID_PALACE_ACTION');
    const type = data.type, weekId = data.weekId, ref = stateRef(uid);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m, p, entry] = await Promise.all([readPlayerDoc(tx, ref), tx.get(realmRef()), tx.get(memberRef(uid)), tx.get(palaceRef()), tx.get(palaceMemberRef(uid))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), state = (0, engine_1.settle)(old, now), base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
            const id = palaceIdentity(uid), level = (0, realm_1.realmLevel)(plan.ledger.points), ledger = p.exists ? p.data() : (0, palace_1.emptyPalace)();
            const window = (0, realm_1.palaceWindow)(now, level);
            const member = entry.exists ? entry.data() : undefined;
            const campaign = ledger.round?.weekId === window.weekId ? ledger.round.basis === palaceCampaign_1.CAMPAIGN_BASIS : true;
            const points = campaign ? (0, palaceCampaign_1.palaceScore)(state, plan.member.points) : plan.member.points;
            const forecast = window.phase === 'OPEN' ? palaceForecast(state, plan.member.points, window.endAtMs, campaign) : undefined;
            const team = campaign && window.phase === 'OPEN' && type === 'JOIN' && member?.weekId !== weekId ? { tag: await registeredPalaceTeam(tx, uid) } : undefined;
            const result = (0, palace_1.updatePalace)(ledger, member, type, weekId, id, points, level, now, forecast, team);
            await archiveClosedPalace(tx, ledger, result.ledger);
            if (state.revision !== old.revision)
                writePlayer(tx, ref, state);
            commitRealm(tx, uid, plan);
            if (result.changed)
                tx.set(palaceRef(), result.ledger);
            if (result.memberChanged)
                tx.set(palaceMemberRef(uid), result.member);
            return { ...response(state, now, plan), palace: palaceResponse(result.ledger, result.member, state, plan.member.points, level, now, id) };
        });
    }
    catch (e) {
        return palaceFailure(e);
    }
});
// Alliance API: separate ledgers, no extra reads in regular city/game actions.
const alliance_1 = require("./alliance");
function allianceIdentity(uid, realm = currentRealm()) { return (0, node_crypto_1.createHash)('sha256').update(`alliance:${realm}:${uid}`).digest('hex'); }
function allianceRef(tag) { return realmRef().collection('alliances').doc(tag); }
function allianceLinkRef(id) { return realmRef().collection('allianceMemberships').doc(id); }
function allianceLink(doc) { return doc.exists ? (0, alliance_1.checkLink)(doc.data()) : { tag: null }; }
function allianceFailure(e) {
    if (e instanceof Error && /^ALLIANCE_[A-Z_]+$/.test(e.message))
        throw new https_1.HttpsError(e.message === 'ALLIANCE_REVISION_CONFLICT' ? 'aborted' : ['ALLIANCE_INVALID_COMMAND', 'ALLIANCE_INVALID_PROJECT_COMMAND', 'ALLIANCE_INVALID_DIRECTORY'].includes(e.message) ? 'invalid-argument' : 'failed-precondition', e.message);
    return rethrow(e);
}
exports.getAlliance = playerCall('getAlliance', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['tag']);
    if (data.tag !== null && !(0, alliance_1.validTag)(data.tag))
        throw new https_1.HttpsError('invalid-argument', 'ALLIANCE_INVALID_TAG');
    try {
        return await scopedTransaction(uid, async (tx) => {
            const id = allianceIdentity(uid);
            const [player, entry] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(allianceLinkRef(id))]);
            if (requiresSync(player))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const link = allianceLink(entry), tag = (data.tag ?? link.tag), now = Date.now();
            if (tag === null)
                return { serverTimeMs: now, selfId: id, membership: link.tag, alliance: null };
            const doc = await tx.get(allianceRef(tag));
            if (!doc.exists) {
                if (link.tag === tag)
                    throw Error('ALLIANCE_INTEGRITY');
                return { serverTimeMs: now, selfId: id, membership: link.tag, alliance: null };
            }
            const guild = (0, alliance_1.checkGuild)(doc.data(), tag);
            if ((link.tag === tag) !== guild.members.some(m => m.id === id))
                throw Error('ALLIANCE_INTEGRITY');
            return { serverTimeMs: now, selfId: id, membership: link.tag, alliance: (0, alliance_1.viewGuild)(guild, id, now) };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
// Public filtered directory with a fixed upper read budget; no enumeration of roster contents.
// A fresh getAlliance view is required before the caller submits an admission command.
exports.getAllianceDirectory = playerCall('getAllianceDirectory', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['prefix', 'after']);
    try {
        const search = (0, alliance_1.directoryQuery)(data.prefix, data.after);
        return await scopedTransaction(uid, async (tx) => {
            const player = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(player))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            let query = realmRef().collection('alliances').where('closed', '==', false).orderBy(firestore_1.FieldPath.documentId());
            if (search.after !== null)
                query = query.startAfter(search.after);
            else if (search.prefix)
                query = query.startAt(search.prefix);
            if (search.prefix)
                query = query.endAt(search.prefix + '\uf8ff');
            const page = await tx.get(query.limit(alliance_1.DIRECTORY_PAGE_SIZE + 1)), result = (0, alliance_1.directoryPage)(page.docs.map(d => ({ tag: d.id, guild: d.data() })), search);
            return { serverTimeMs: Date.now(), prefix: search.prefix, ...result };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
exports.allianceAction = playerCall('allianceAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['operationId', 'command']), op = data.operationId;
    if (typeof op !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(op) || /^__.*__$/.test(op))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    try {
        const c = (0, alliance_1.parseCommand)(data.command), key = JSON.stringify(c);
        return await scopedTransaction(uid, async (tx) => {
            const id = allianceIdentity(uid), gref = allianceRef(c.tag), lref = allianceLinkRef(id), receipt = stateRef(uid).collection('allianceOperations').doc(op), legacy = realmDoc(kingdoms_1.FIRST_KINGDOM).collection('allianceMemberships').doc(allianceIdentity(uid, kingdoms_1.FIRST_KINGDOM)).collection('operations').doc(op);
            const [player, r, g, l, oldReceipt] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(receipt), tx.get(gref), tx.get(lref), tx.get(legacy)]);
            if (requiresSync(player))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            if (r.exists || oldReceipt.exists) {
                const prior = (r.exists ? r : oldReceipt).data();
                if (prior.key !== key)
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                if (!Number.isSafeInteger(prior.revision) || prior.revision < 1)
                    throw Error('ALLIANCE_INTEGRITY');
                return { tag: c.tag, acceptedRevision: prior.revision, replayed: true };
            }
            const target = c.target === null ? undefined : allianceLinkRef(c.target), targetDoc = target ? await tx.get(target) : undefined;
            if (c.target !== null && c.type === 'APPROVE' && (await tx.get(realmRef().collection('departedResidents').doc(c.target))).exists)
                throw Error('KINGDOM_RESIDENT_DEPARTED');
            const now = Date.now(), oldLink = allianceLink(l), oldTarget = targetDoc ? allianceLink(targetDoc) : undefined;
            const result = (0, alliance_1.transition)(g.exists ? g.data() : undefined, id, oldLink, oldTarget, c, now);
            if (c.type === 'LEAVE' || c.type === 'REMOVE') {
                const who = c.type === 'LEAVE' ? id : c.target;
                await assertContestMembershipMutable(tx, c.tag, who, now);
                const { r } = await readRally(tx, c.tag);
                if (r && r.phase !== 'CLOSED' && r.entries[who])
                    throw Error('RALLY_MEMBERSHIP_LOCKED');
            }
            if (c.type === 'CLOSE') {
                const { r } = await readRally(tx, c.tag);
                if (r && r.phase !== 'CLOSED')
                    throw Error('RALLY_MEMBERSHIP_LOCKED');
                if ((0, diplomacy_1.diplomacyCounts)(await readDiplomacyIndex(tx, c.tag), now).active)
                    throw Error('DIPLOMACY_PACT_ACTIVE');
                if (await readContestLock(tx, c.tag))
                    throw Error('LAND_CONTEST_LOCKED');
                const land = (0, worldLand_1.checkAllianceLand)((await tx.get(allianceLandRef(c.tag))).data(), c.tag);
                if (land.plots.length)
                    throw Error('LAND_RELEASE_BEFORE_CLOSE');
            }
            if (['LEAVE', 'REMOVE', 'CLOSE'].includes(c.type)) {
                const idx = (0, reinforcements_1.checkSupportIndex)((await tx.get(supportIndexRef(c.tag))).data()), who = c.type === 'REMOVE' ? c.target : id;
                if (Object.values(idx).some(x => c.type === 'CLOSE' || x.sender === who || x.host === who))
                    throw Error('SUPPORT_MEMBERSHIP_LOCKED');
            }
            tx.set(gref, result.guild);
            if (result.actorLink.tag !== oldLink.tag)
                tx.set(lref, result.actorLink);
            if (target && result.targetLink && result.targetLink.tag !== oldTarget?.tag)
                tx.set(target, result.targetLink);
            tx.create(receipt, { key, realm: currentRealm(), revision: result.guild.revision, createdAtMs: now });
            return { tag: c.tag, acceptedRevision: result.guild.revision, replayed: false };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
// Cooperative projects have their own bounded ledger. Normal city requests incur no new reads.
const allianceProjects_1 = require("./allianceProjects");
const engine_2 = require("./engine");
function projectRef(tag) { return allianceRef(tag).collection('cooperation').doc('projects'); }
function projectPersonalRef(tag, id) { return projectRef(tag).collection('members').doc(id); }
function requireProjectMember(g, l, tag, id) {
    if (allianceLink(l).tag !== tag)
        throw Error('ALLIANCE_NOT_MEMBER');
    if (!g.exists)
        throw Error('ALLIANCE_INTEGRITY');
    const guild = (0, alliance_1.checkGuild)(g.data(), tag);
    if (guild.closed || !guild.members.some(m => m.id === id))
        throw Error('ALLIANCE_INTEGRITY');
}
exports.getAllianceProjects = playerCall('getAllianceProjects', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const id = allianceIdentity(uid);
            const [player, l, r] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(allianceLinkRef(id)), tx.get(realmRef())]);
            if (requiresSync(player))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const tag = allianceLink(l).tag, now = Date.now();
            if (tag === null)
                throw Error('ALLIANCE_NOT_MEMBER');
            const [g, p, m] = await Promise.all([tx.get(allianceRef(tag)), tx.get(projectRef(tag)), tx.get(projectPersonalRef(tag, id))]);
            requireProjectMember(g, l, tag, id);
            const ledger = p.exists ? (0, allianceProjects_1.checkProjects)(p.data(), tag) : (0, allianceProjects_1.emptyProjects)(tag), personal = m.exists ? (0, allianceProjects_1.checkPersonal)(m.data(), ledger) : (0, allianceProjects_1.emptyPersonal)(tag);
            const state = readPlayer(player, now), level = (0, realm_1.realmLevel)((r.exists ? r.data() : (0, sharedRealm_1.emptyRealm)()).points);
            return { serverTimeMs: now, playerRevision: state.revision, balance: state.resources, realmLevel: level, cooperation: (0, allianceProjects_1.projectView)(ledger, personal, level) };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
exports.donateAllianceProject = playerCall('donateAllianceProject', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['operationId', 'donation']), op = data.operationId;
    if (typeof op !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(op) || /^__.*__$/.test(op))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    try {
        const c = (0, allianceProjects_1.parseDonation)(data.donation), key = JSON.stringify(c), ref = stateRef(uid), receipt = ref.collection('projectOperations').doc(op);
        return await scopedTransaction(uid, async (tx) => {
            const id = allianceIdentity(uid);
            const [doc, record, r, m] = await Promise.all([readPlayerDoc(tx, ref), tx.get(receipt), tx.get(realmRef()), tx.get(memberRef(uid))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), base = readRealm(r, m);
            if (record.exists) {
                const prior = record.data();
                if (prior.key !== key)
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                if (!(0, integrity_1.validReceipt)(prior, old.revision) || prior.expectedRevision !== c.expectedRevision || typeof prior.completed !== 'boolean' || !Number.isSafeInteger(prior.projectRevision) || prior.projectRevision < 1)
                    throw Error('ALLIANCE_PROJECT_INTEGRITY');
                // Replay is safe even after leaving the alliance; no private project or roster data returned.
                const state = (0, engine_1.settle)(old, now), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
                await recordEnrolledPalace(tx, uid, now, plan, state);
                if (state.revision !== old.revision)
                    writePlayer(tx, ref, state);
                commitRealm(tx, uid, plan);
                return { ...response(state, now, plan), acceptedRevision: prior.acceptedRevision, projectRevision: prior.projectRevision, completed: prior.completed, replayed: true };
            }
            if (old.revision !== c.expectedRevision)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const pref = projectRef(c.tag), mref = projectPersonalRef(c.tag, id);
            const [g, l, p, personalDoc] = await Promise.all([tx.get(allianceRef(c.tag)), tx.get(allianceLinkRef(id)), tx.get(pref), tx.get(mref)]);
            requireProjectMember(g, l, c.tag, id);
            const ledger = p.exists ? (0, allianceProjects_1.checkProjects)(p.data(), c.tag) : (0, allianceProjects_1.emptyProjects)(c.tag), personal = personalDoc.exists ? (0, allianceProjects_1.checkPersonal)(personalDoc.data(), ledger) : (0, allianceProjects_1.emptyPersonal)(c.tag);
            const settled = (0, engine_1.settle)(old, now), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled);
            const result = (0, allianceProjects_1.contribute)(ledger, personal, settled.resources, c, (0, realm_1.realmLevel)(plan.ledger.points));
            const state = structuredClone(settled);
            state.resources = result.resources;
            state.revision = old.revision + 1;
            (0, engine_2.recordTreasury)(state, settled.resources, `alliance-project:${op}`, 'ALLIANCE_PROJECT', `${c.tag}:${c.project}:${c.stage}`, Math.max(now, state.production.atMs));
            (0, integrity_1.assertPlayerIntegrity)(state);
            await recordEnrolledPalace(tx, uid, now, plan, state);
            writePlayer(tx, ref, state);
            tx.set(pref, result.ledger);
            tx.set(mref, result.personal);
            tx.create(receipt, { key, expectedRevision: c.expectedRevision, acceptedRevision: state.revision, projectRevision: result.ledger.revision, completed: result.completed, createdAtMs: now });
            commitRealm(tx, uid, plan);
            return { ...response(state, now, plan), acceptedRevision: state.revision, projectRevision: result.ledger.revision, completed: result.completed, replayed: false };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
// Civilian timed-job assistance, limited per job across all alliances. No resource transfers.
const alliance_2 = require("./alliance");
const allianceHelp_1 = require("./allianceHelp");
function helpRef(tag) { return allianceRef(tag).collection('cooperation').doc('help'); }
function helpTicket(uid, jobId) { return stateRef(uid).collection('helpTickets').doc((0, node_crypto_1.createHash)('sha256').update(jobId).digest('hex')); }
async function helpContext(tx, uid) {
    const id = allianceIdentity(uid), [player, link] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(allianceLinkRef(id))]);
    if (requiresSync(player))
        throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
    const tag = allianceLink(link).tag;
    if (!tag)
        throw Error('ALLIANCE_NOT_MEMBER');
    const [g, b] = await Promise.all([tx.get(allianceRef(tag)), tx.get(helpRef(tag))]);
    requireProjectMember(g, link, tag, id);
    const guild = (0, alliance_1.checkGuild)(g.data(), tag), board = b.exists ? (0, allianceHelp_1.checkHelp)(b.data(), tag) : (0, allianceHelp_1.emptyHelp)(tag);
    for (const e of board.entries)
        if (allianceIdentity(e.ownerUid) !== e.ownerId)
            throw Error('ALLIANCE_HELP_INTEGRITY');
    return { id, player, tag, guild, board };
}
exports.getAllianceHelp = playerCall('getAllianceHelp', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => { const c = await helpContext(tx, uid), now = Date.now(); return { tag: c.tag, serverTimeMs: now, selfId: c.id, requests: (0, allianceHelp_1.helpView)(c.board, c.guild, c.id, now) }; });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
exports.requestAllianceHelp = playerCall('requestAllianceHelp', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['jobId']);
    if (!(0, allianceHelp_1.validJobId)(data.jobId))
        throw new https_1.HttpsError('invalid-argument', 'ALLIANCE_HELP_INVALID_JOB');
    const jobId = data.jobId;
    try {
        return await scopedTransaction(uid, async (tx) => {
            const c = await helpContext(tx, uid), ticket = helpTicket(uid, jobId), t = await tx.get(ticket), now = Date.now();
            if (t.exists) {
                const p = t.data();
                if (p.jobId !== jobId)
                    throw Error('ALLIANCE_HELP_INTEGRITY');
                return { replayed: true, tag: p.tag, jobId };
            }
            const s = readPlayer(c.player, now), job = s.jobs.find(j => j.id === jobId);
            if (!job)
                throw Error('ALLIANCE_HELP_JOB_UNAVAILABLE');
            const board = (0, allianceHelp_1.openHelp)(c.board, c.guild, c.id, uid, job, now);
            tx.set(helpRef(c.tag), board);
            tx.create(ticket, { jobId, tag: c.tag, createdAtMs: now });
            return { replayed: false, tag: c.tag, jobId };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
exports.giveAllianceHelp = playerCall('giveAllianceHelp', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['ownerId', 'jobId']);
    if (!(0, alliance_2.validId)(data.ownerId) || !(0, allianceHelp_1.validJobId)(data.jobId))
        throw new https_1.HttpsError('invalid-argument', 'ALLIANCE_HELP_INVALID_JOB');
    try {
        return await scopedTransaction(uid, async (tx) => {
            const c = await helpContext(tx, uid), now = Date.now(), e = c.board.entries.find(x => x.ownerId === data.ownerId && x.jobId === data.jobId);
            if (!e || !c.guild.members.some(m => m.id === e.ownerId && m.joinedAtMs === e.joinedAtMs))
                throw Error('ALLIANCE_HELP_JOB_UNAVAILABLE');
            if (e.ownerId === c.id)
                throw Error('ALLIANCE_HELP_SELF');
            if (e.helpers.includes(c.id))
                return { replayed: true, reducedMs: 0, jobId: e.jobId, helpCount: e.helpers.length };
            const target = stateRef(e.ownerUid), [doc, link, r, m, t] = await Promise.all([readPlayerDoc(tx, target), tx.get(allianceLinkRef(e.ownerId)), tx.get(realmRef()), tx.get(memberRef(e.ownerUid)), tx.get(helpTicket(e.ownerUid, e.jobId))]);
            if (requiresSync(doc) || allianceLink(link).tag !== c.tag || !t.exists || t.data()?.tag !== c.tag || t.data()?.jobId !== e.jobId)
                throw Error('ALLIANCE_HELP_INTEGRITY');
            const result = (0, allianceHelp_1.applyHelp)(readPlayer(doc, now), e, c.id, now), state = (0, integrity_1.assertPlayerIntegrity)(result.state), base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
            const board = (0, allianceHelp_1.checkHelp)({ ...c.board, entries: c.board.entries.map(x => x.ownerId === e.ownerId ? result.entry : x) }, c.tag);
            await recordEnrolledPalace(tx, e.ownerUid, now, plan, state);
            writePlayer(tx, target, state);
            tx.set(helpRef(c.tag), board);
            commitRealm(tx, e.ownerUid, plan);
            return { replayed: false, reducedMs: result.reducedMs, jobId: e.jobId, helpCount: result.entry.helpers.length };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
// One read-only consistent snapshot for the royal alliance panel. No extra reads on normal city actions.
exports.getAllianceDashboard = playerCall('getAllianceDashboard', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const id = allianceIdentity(uid);
            const [player, l] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(allianceLinkRef(id))]);
            if (requiresSync(player))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const tag = allianceLink(l).tag, now = Date.now(), state = readPlayer(player, now);
            if (tag === null)
                return { serverTimeMs: now, playerRevision: state.revision, realm: currentRealm(), selfId: id, membership: null, alliance: null, cooperation: null, requests: [], history: [], ownJobs: [] };
            const [g, p, m, b, r] = await Promise.all([tx.get(allianceRef(tag)), tx.get(projectRef(tag)), tx.get(projectPersonalRef(tag, id)), tx.get(helpRef(tag)), tx.get(realmRef())]);
            requireProjectMember(g, l, tag, id);
            const guild = (0, alliance_1.checkGuild)(g.data(), tag), board = b.exists ? (0, allianceHelp_1.checkHelp)(b.data(), tag) : (0, allianceHelp_1.emptyHelp)(tag);
            for (const e of board.entries)
                if (allianceIdentity(e.ownerUid) !== e.ownerId)
                    throw Error('ALLIANCE_HELP_INTEGRITY');
            const ledger = p.exists ? (0, allianceProjects_1.checkProjects)(p.data(), tag) : (0, allianceProjects_1.emptyProjects)(tag), personal = m.exists ? (0, allianceProjects_1.checkPersonal)(m.data(), ledger) : (0, allianceProjects_1.emptyPersonal)(tag);
            const level = (0, realm_1.realmLevel)((r.exists ? r.data() : (0, sharedRealm_1.emptyRealm)()).points);
            const candidates = state.jobs.filter(j => ['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR', 'HEAL', 'HEAL_GROUP', 'RESEARCH', 'ACADEMY', 'HERITAGE'].includes(j.kind) && j.startsAtMs <= now && j.endsAtMs > now);
            // Read only this member's existing tickets, never other players' states.
            const tickets = await Promise.all(candidates.map(j => tx.get(helpTicket(uid, j.id))));
            const ownJobs = candidates.map((j, i) => ({ id: j.id, kind: j.kind, target: j.target, endsAtMs: j.endsAtMs, canRequest: !tickets[i].exists && j.endsAtMs - j.startsAtMs >= 10 }));
            return { serverTimeMs: now, realm: currentRealm(), selfId: id, membership: tag, alliance: (0, alliance_1.viewGuild)(guild, id, now), playerRevision: state.revision, balance: state.resources, realmLevel: level,
                cooperation: (0, allianceProjects_1.projectView)(ledger, personal, level), requests: (0, allianceHelp_1.helpView)(board, guild, id, now), history: (0, alliance_1.allianceHistory)(guild, id), ownJobs };
        });
    }
    catch (e) {
        return allianceFailure(e);
    }
});
// Bounded regional boards. All read/write authority stays on the emulator server.
function provinceRef(region) { return realmRef().collection('provinces').doc(String(region)); }
function provinceFailure(e) {
    if (e instanceof Error && e.message === 'INVALID_PROVINCE_COMMAND')
        throw new https_1.HttpsError('invalid-argument', e.message);
    if (e instanceof Error && /^(PROVINCE_[A-Z_]+|JOIN_WORLD_REQUIRED|CASTLE_LEVEL_REQUIRED|REALM_LEVEL_REQUIRED|INSUFFICIENT_RESOURCES)$/.test(e.message))
        throw new https_1.HttpsError('failed-precondition', e.message);
    return rethrow(e);
}
function readProvince(p, region) { return p.exists ? (0, provinces_1.checkProvince)(p.data(), region, 'SHARED') : (0, provinces_1.emptyProvince)(region, 'SHARED'); }
exports.getProvince = playerCall('getProvince', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['region']), region = data.region;
    if (!(0, provinces_1.validProvince)(region))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_PROVINCE');
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m, p] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid)), tx.get(provinceRef(region))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), state = (0, engine_1.settle)(old, now), base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
            return { playerRevision: old.revision, balance: state.resources, ...(0, provinces_1.provinceView)((0, sharedRealm_1.withRealm)(state, plan.ledger.points), readProvince(p, region), now) };
        });
    }
    catch (e) {
        return provinceFailure(e);
    }
});
function provinceRequest(raw) {
    const command = (0, provinces_1.parseProvinceCommand)(raw.command), revision = raw.expectedRevision, provinceRevision = raw.expectedProvinceRevision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || typeof provinceRevision !== 'number' || !Number.isSafeInteger(provinceRevision) || provinceRevision < 0 || provinceRevision > 256)
        throw new https_1.HttpsError('invalid-argument', 'INVALID_REVISION');
    return { command, revision, provinceRevision };
}
exports.previewProvinceAction = playerCall('previewProvinceAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['expectedRevision', 'expectedProvinceRevision', 'command']);
    try {
        const q = provinceRequest(data);
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m, p] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid)), tx.get(provinceRef(q.command.region))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), ledger = readProvince(p, q.command.region);
            if (old.revision !== q.revision || ledger.revision !== q.provinceRevision)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const settled = (0, engine_1.settle)(old, now), base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled), state = (0, sharedRealm_1.withRealm)({ ...settled, revision: old.revision }, plan.ledger.points);
            const projected = (0, engine_1.applyProvinceCommand)(state, ledger, q.command, 'preview-province', now);
            (0, integrity_1.assertPlayerIntegrity)((0, sharedRealm_1.cleanPlayer)(projected.state));
            const balanceDelta = Object.fromEntries(['wheat', 'iron', 'gold'].map(k => [k, projected.state.resources[k] - state.resources[k]]));
            const itemDelta = Object.fromEntries(Object.keys(state.inventory).map(k => [k, projected.state.inventory[k] - state.inventory[k]]).filter(([, n]) => n !== 0));
            return { playerRevision: old.revision, provinceRevision: ledger.revision, balanceDelta, itemDelta, projected: (0, provinces_1.provinceView)(projected.state, projected.ledger, now) };
        });
    }
    catch (e) {
        return provinceFailure(e);
    }
});
exports.provinceAction = playerCall('provinceAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['operationId', 'expectedRevision', 'expectedProvinceRevision', 'command']), op = data.operationId;
    if (typeof op !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(op) || /^__.*__$/.test(op))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    try {
        const q = provinceRequest(data), region = q.command.region, ref = stateRef(uid), receipt = ref.collection('operations').doc(op), key = JSON.stringify({ type: 'PROVINCE_V1', command: q.command, provinceRevision: q.provinceRevision });
        return await scopedTransaction(uid, async (tx) => {
            const pref = provinceRef(region);
            const [doc, r, m, p, record] = await Promise.all([readPlayerDoc(tx, ref), tx.get(realmRef()), tx.get(memberRef(uid)), tx.get(pref), tx.get(receipt)]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), base = readRealm(r, m), ledger = readProvince(p, region);
            if (!old.home)
                throw Error('JOIN_WORLD_REQUIRED');
            const h = old.home;
            (0, worldSector_1.checkHomeCell)(h, (await tx.get(cells(Math.floor(h.x / world_1.CHUNK_SIZE), Math.floor(h.y / world_1.CHUNK_SIZE)).doc((0, world_1.tileKey)(h.x, h.y)))).data());
            const settled = (0, engine_1.settle)(old, now), before = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled);
            if (record.exists) {
                const prior = record.data();
                if (!(0, integrity_1.validReceipt)(prior, old.revision))
                    throw new https_1.HttpsError('failed-precondition', 'OPERATION_RECEIPT_INCONSISTENT');
                if (prior.actionKey !== key || prior.expectedRevision !== q.revision)
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                const view = (0, provinces_1.provinceView)((0, sharedRealm_1.withRealm)(settled, before.ledger.points), ledger, now);
                await recordEnrolledPalace(tx, uid, now, before, settled);
                if (settled.revision !== old.revision)
                    writePlayer(tx, ref, settled);
                commitRealm(tx, uid, before);
                return { ...response(settled, now, before), province: view, acceptedRevision: prior.acceptedRevision, replayed: true };
            }
            if (old.revision !== q.revision || ledger.revision !== q.provinceRevision)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const next = (0, engine_1.applyProvinceCommand)((0, sharedRealm_1.withRealm)({ ...settled, revision: old.revision }, before.ledger.points), ledger, q.command, op, now), state = (0, integrity_1.assertPlayerIntegrity)((0, sharedRealm_1.cleanPlayer)(next.state));
            const plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state), view = (0, provinces_1.provinceView)((0, sharedRealm_1.withRealm)(state, plan.ledger.points), next.ledger, now);
            await recordEnrolledPalace(tx, uid, now, plan, state);
            writePlayer(tx, ref, state);
            if (next.ledger.revision !== ledger.revision)
                tx.set(pref, next.ledger);
            tx.create(receipt, { actionKey: key, expectedRevision: q.revision, acceptedRevision: state.revision, createdAtMs: now });
            commitRealm(tx, uid, plan);
            return { ...response(state, now, plan), province: view, acceptedRevision: state.revision, replayed: false };
        });
    }
    catch (e) {
        return provinceFailure(e);
    }
});
// Calendar overrides are administrator-provisioned emulator records, never client writes.
function occasionCalendarRef() { return realmRef().collection('configuration').doc('royalOccasions'); }
async function readOccasionSchedule(tx, now) {
    const [d, c] = await Promise.all([tx.get(occasionCalendarRef()), tx.get(royalCourtRef())]);
    const registry = registryScope.getStore(), foundation = registry ? (0, realmRegistry_1.realmEntry)(registry, currentRealm()).openedAtMs : null;
    const config = d.exists ? (0, occasions_1.checkCalendar)(d.data()) : null, base = config?.windows ?? (foundation === null ? (0, occasions_1.defaultCalendar)(now) : (0, occasions_1.foundingCalendar)(foundation, now)), patronage = c.exists ? (0, royalCourt_1.storedCourt)(c.data()).patronage : undefined;
    return { revision: config?.revision ?? 0, openedAtMs: foundation, calendarOrigin: config ? 'PUBLISHED' : foundation === null ? 'LEGACY' : 'FOUNDING', windows: (0, royalPatronage_1.sponsoredCalendar)(base, patronage, now), patronage: patronage && now < patronage.window.endAtMs ? patronage : null };
}
async function readOccasionCalendar(tx, now) { return (await readOccasionSchedule(tx, now)).windows; }
function occasionCommand(a) { return a.type === 'ENROLL_OCCASION' || a.type === 'REPORT_OCCASION'; }
function eventRef(id) { return realmRef().collection('royalOccasions').doc(id); }
function eventMemberRef(id, uid) { return eventRef(id).collection('members').doc(uid); }
function readPublic(d, w) { return d.exists ? (0, occasions_1.checkPublic)(d.data(), w) : (0, occasions_1.emptyPublic)(w); }
async function planOccasionReports(tx, uid, before, after) {
    const old = (0, occasions_1.checkOccasions)(before.activities, 'SHARED')?.active, next = (0, occasions_1.checkOccasions)(after.activities, 'SHARED')?.active;
    const events = [...(old && old.id !== next?.id ? [old] : []), ...(next ? [next] : [])];
    return Promise.all(events.map(async (e) => {
        const ref = eventRef(e.id), member = eventMemberRef(e.id, uid), [pub, mark] = await Promise.all([tx.get(ref), tx.get(member)]);
        return { ref, member, ...(0, occasions_1.publicUpdate)(readPublic(pub, e), mark.exists ? mark.data() : undefined, e) };
    }));
}
function commitOccasionReports(tx, rows) { for (const r of rows)
    if (r.changed) {
        tx.set(r.ref, r.ledger);
        tx.set(r.member, r.mark);
    } }
exports.getRoyalEvents = playerCall('getRoyalEvents', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), s = (0, engine_1.settle)(old, now), base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, s);
            const schedule = await readOccasionSchedule(tx, now), calendar = schedule.windows, own = (0, occasions_1.checkOccasions)(s.activities, 'SHARED')?.active;
            const current = calendar.find(w => w.startAtMs <= now && now < w.endAtMs), windows = [...(current ? [current] : []), ...(own && (0, occasions_1.windowId)(own) !== (current ? (0, occasions_1.windowId)(current) : '') ? [own] : [])];
            const aggregate = await Promise.all(windows.map(async (w) => (0, occasions_1.publicView)(readPublic(await tx.get(eventRef((0, occasions_1.windowId)(w))), w))));
            const ownMark = own ? await tx.get(eventMemberRef(own.id, uid)) : undefined;
            if (own) {
                const p = aggregate.find(p => p.id === own.id);
                (0, occasions_1.publicUpdate)(p ? { window: p.window, participants: p.participants, tiers: p.tiers, revision: p.revision } : (0, occasions_1.emptyPublic)(own), ownMark?.exists ? ownMark.data() : undefined, own);
            }
            const forecasts = (await Promise.all(windows.map(w => readOccasionForecastView(tx, w, now)))).filter(x => x !== null);
            const finalHistory = (0, occasionForecasts_1.checkOccasionHistory)((await tx.get(occasionHistoryRef())).data(), currentRealm()).events;
            return { playerRevision: old.revision, serverTimeMs: now, ...(0, occasions_1.occasionView)((0, sharedRealm_1.withRealm)(s, plan.ledger.points), now, calendar), calendarRevision: schedule.revision, calendarOrigin: schedule.calendarOrigin, openedAtMs: schedule.openedAtMs, calendarNoticeMs: contentCalendar_1.NOTICE_MS, calendarCoverageUntilMs: calendar.length ? Math.max(...calendar.map(w => w.endAtMs)) : null, patronage: schedule.patronage, forecasts, finalHistory, aggregate, recorded: ownMark?.exists ? ownMark.data().achieved : null };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// Joint weekly charters: bounded public rounds and permanent per-player claim tickets.
// Normal city actions count elapsed work in the player's private active charter and make no extra DB reads.
const allianceCharters_1 = require("./allianceCharters");
const activities_1 = require("./activities");
const engine_3 = require("./engine");
function charterRef(tag, week) { return allianceRef(tag).collection('charters').doc((0, allianceCharters_1.charterKey)(week)); }
function charterTickets(uid) { return currentRealm() === kingdoms_1.FIRST_KINGDOM ? stateRef(uid).collection('charterTickets') : stateRef(uid).collection('kingdomCharters').doc(currentRealm()).collection('tickets'); }
function charterTicketRef(uid, week) { return charterTickets(uid).doc((0, allianceCharters_1.charterKey)(week)); }
function charterFailure(e) {
    if (e instanceof Error && /^CHARTER_[A-Z_]+$/.test(e.message))
        throw new https_1.HttpsError(e.message === 'CHARTER_REVISION_CONFLICT' ? 'aborted' : e.message === 'CHARTER_INVALID_COMMAND' ? 'invalid-argument' : 'failed-precondition', e.message);
    return allianceFailure(e);
}
async function charterMembership(tx, uid) {
    const id = allianceIdentity(uid), l = await tx.get(allianceLinkRef(id)), tag = allianceLink(l).tag;
    if (!tag)
        return null;
    const g = await tx.get(allianceRef(tag));
    requireProjectMember(g, l, tag, id);
    const guild = (0, alliance_1.checkGuild)(g.data(), tag);
    return { tag, guild, member: guild.members.find(m => m.id === id) };
}
async function charterReadTicketDoc(tx, d, week) {
    if (!d.exists)
        return null;
    const tag = d.data()?.tag;
    if (!(0, alliance_1.validTag)(tag))
        throw Error('CHARTER_TICKET_INTEGRITY');
    const p = await tx.get(charterRef(tag, week));
    if (!p.exists)
        throw Error('CHARTER_ROUND_INTEGRITY');
    const round = (0, allianceCharters_1.checkRound)(p.data(), tag, week), ticket = (0, allianceCharters_1.checkTicket)(d.data(), round);
    return { round, ticket };
}
async function charterReadTicket(tx, uid, week) { return charterReadTicketDoc(tx, await tx.get(charterTicketRef(uid, week)), week); }
async function charterProjectLevel(tx, tag) {
    const p = await tx.get(projectRef(tag)), ledger = p.exists ? (0, allianceProjects_1.checkProjects)(p.data(), tag) : (0, allianceProjects_1.emptyProjects)(tag);
    return 1 + Object.values(ledger.projects).reduce((n, p) => n + p.completed, 0);
}
function charterPrestigeRef(tag) { return allianceRef(tag).collection('cooperation').doc('charterPrestige'); }
async function readCharterPrestige(tx, tag) { const d = await tx.get(charterPrestigeRef(tag)); return d.exists ? (0, allianceCharters_1.checkPrestige)(d.data(), tag) : (0, allianceCharters_1.emptyPrestige)(tag); }
async function planCharter(tx, uid, old, settled, c, now, level, operationId) {
    const state = structuredClone(settled), active = (0, allianceCharters_1.checkCharterActive)(state.activities), writes = [];
    const member = c.type === 'CLAIM' ? null : await charterMembership(tx, uid);
    if (c.type === 'OPEN' || c.type === 'ENROLL') {
        if (!member || member.tag !== c.tag)
            throw Error('CHARTER_NOT_MEMBER');
        if ((0, allianceCharters_1.charterWeek)(now) !== c.week)
            throw Error('CHARTER_WINDOW_CHANGED');
        const existing = await tx.get(charterRef(c.tag, c.week));
        if (c.type === 'OPEN') {
            if (member.guild.revision !== c.guildRevision)
                throw Error('CHARTER_REVISION_CONFLICT');
            if (existing.exists)
                throw Error('CHARTER_ALREADY_OPEN');
            if (!state.home)
                throw Error('CHARTER_WORLD_REQUIRED');
            const [projectLevel, prestige] = await Promise.all([charterProjectLevel(tx, c.tag), readCharterPrestige(tx, c.tag)]);
            const round = (0, allianceCharters_1.openCharter)(c.tag, c.week, c.route, now, member.guild.members.length, member.member, state.buildings.CASTLE, level, projectLevel, prestige.stages);
            writes.push({ round, roundChanged: true });
        }
        else {
            if (!existing.exists)
                throw Error('CHARTER_NOT_OPEN');
            const round = (0, allianceCharters_1.checkRound)(existing.data(), c.tag, c.week);
            if (round.route !== c.route)
                throw Error('CHARTER_WINDOW_CHANGED');
            const ticketDoc = await tx.get(charterTicketRef(uid, c.week));
            if (ticketDoc.exists)
                throw Error('CHARTER_ALREADY_ENROLLED');
            // Old, still-valid participation is reported atomically before replacement.
            if (active && active.week < c.week && active.tag === member.tag && active.epoch === (0, allianceCharters_1.membershipEpoch)(member.member)) {
                const previous = await charterReadTicket(tx, uid, active.week);
                if (!previous)
                    throw Error('CHARTER_TICKET_INTEGRITY');
                const updated = (0, allianceCharters_1.reportCharter)(previous.round, previous.ticket, active, member.member);
                if (updated.changed)
                    writes.push({ previous: previous.round, round: updated.round, ticket: updated.ticket, roundChanged: true });
            }
            const next = (0, allianceCharters_1.enrollCharter)(state, round, member.member, now);
            (state.activities ?? (state.activities = (0, activities_1.freshActivities)())).allianceCharter = next.active;
            writes.push({ round: next.round, ticket: next.ticket, roundChanged: true, newTicket: true });
        }
    }
    else {
        const entry = await charterReadTicket(tx, uid, c.week);
        if (!entry)
            throw Error('CHARTER_NOT_ENROLLED');
        if (c.type === 'REPORT') {
            if (!active || active.week !== c.week || !member || member.tag !== entry.ticket.tag)
                throw Error('CHARTER_MEMBERSHIP_CHANGED');
            const result = (0, allianceCharters_1.reportCharter)(entry.round, entry.ticket, active, member.member);
            if (result.changed)
                writes.push({ previous: entry.round, round: result.round, ticket: result.ticket, roundChanged: true });
        }
        else {
            const result = (0, allianceCharters_1.claimCharter)(entry.round, entry.ticket, c.tier);
            (0, engine_3.grantGift)(state, result.reward);
            (0, allianceCharters_1.markCharterHonor)(state.activities ?? (state.activities = (0, activities_1.freshActivities)()), entry.ticket.route, c.tier);
            (0, engine_2.recordTreasury)(state, settled.resources, operationId, 'ALLIANCE_CHARTER', entry.ticket.tag + ':' + entry.ticket.route + ':' + c.tier, Math.max(now, state.production.atMs));
            writes.push({ round: entry.round, ticket: result.ticket, roundChanged: false });
        }
    }
    const prestigeWrites = new Map();
    for (const w of writes)
        if (w.previous && (0, allianceCharters_1.prestigeCrossing)(w.previous, w.round).stages > 0) {
            const tag = w.round.tag, prior = prestigeWrites.get(tag) ?? await readCharterPrestige(tx, tag);
            const result = (0, allianceCharters_1.awardPrestige)(prior, w.previous, w.round);
            if (result.changed)
                prestigeWrites.set(tag, result.ledger);
        }
    state.revision = old.revision + 1;
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes, prestigeWrites: [...prestigeWrites.values()] };
}
function commitCharter(tx, uid, writes, prestigeWrites) {
    for (const p of prestigeWrites)
        tx.set(charterPrestigeRef(p.tag), p);
    for (const w of writes) {
        if (w.roundChanged)
            tx.set(charterRef(w.round.tag, w.round.week), w.round);
        if (w.ticket) {
            const ref = charterTicketRef(uid, w.ticket.week);
            if (w.newTicket)
                tx.create(ref, w.ticket);
            else
                tx.set(ref, w.ticket);
        }
    }
}
exports.getAllianceCharters = playerCall('getAllianceCharters', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['after']);
    if (data.after !== null && !(0, allianceCharters_1.validCharterCursor)(data.after))
        throw new https_1.HttpsError('invalid-argument', 'CHARTER_INVALID_CURSOR');
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid))]);
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), s = (0, engine_1.settle)(old, now), base = readRealm(r, m), realm = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, s);
            const level = (0, realm_1.realmLevel)(realm.ledger.points), week = (0, allianceCharters_1.charterWeek)(now), active = (0, allianceCharters_1.checkCharterActive)(s.activities), member = await charterMembership(tx, uid);
            let current = null, projectLevel = 0, prestige = null;
            const ownCurrent = await charterReadTicket(tx, uid, week);
            if (member) {
                const p = await tx.get(charterRef(member.tag, week));
                projectLevel = await charterProjectLevel(tx, member.tag);
                prestige = (0, allianceCharters_1.prestigeView)(await readCharterPrestige(tx, member.tag));
                if (p.exists) {
                    const round = (0, allianceCharters_1.checkRound)(p.data(), member.tag, week);
                    current = (0, allianceCharters_1.charterRoundView)(round, ownCurrent?.ticket.tag === member.tag ? ownCurrent.ticket : null);
                }
            }
            const ownActive = active ? (active.week === week ? ownCurrent : await charterReadTicket(tx, uid, active.week)) : null;
            if (active && (!ownActive || active.tag !== ownActive.ticket.tag || active.route !== ownActive.ticket.route || active.epoch !== ownActive.ticket.epoch || active.joinedAtMs !== ownActive.ticket.joinedAtMs || active.achieved < ownActive.ticket.reported))
                throw Error('CHARTER_ACTIVE_INTEGRITY');
            const query = charterTickets(uid).orderBy(firestore_1.FieldPath.documentId());
            const page = await tx.get((data.after === null ? query : query.startAfter(data.after)).limit(allianceCharters_1.CHARTER_PAGE_SIZE + 1));
            if (page.docs.length > allianceCharters_1.CHARTER_PAGE_SIZE + 1)
                throw Error('CHARTER_TICKET_INTEGRITY');
            const history = await Promise.all(page.docs.slice(0, allianceCharters_1.CHARTER_PAGE_SIZE).map(async (d) => {
                if (!(0, allianceCharters_1.validCharterCursor)(d.id))
                    throw Error('CHARTER_TICKET_INTEGRITY');
                const row = await charterReadTicketDoc(tx, d, Number(d.id));
                if (!row)
                    throw Error('CHARTER_TICKET_INTEGRITY');
                return (0, allianceCharters_1.charterRoundView)(row.round, row.ticket);
            }));
            const membershipValid = !!(active && ownActive && member?.tag === active.tag && (0, allianceCharters_1.membershipEpoch)(member.member) === active.epoch);
            const canReport = !!(membershipValid && active && ownActive && active.achieved > ownActive.ticket.reported);
            const canEnroll = !!(current && member && !ownCurrent && s.home && s.buildings.CASTLE >= (0, allianceCharters_1.charterTemplate)(current.route).castle && current.participants < allianceCharters_1.CHARTER_ROUND_LIMIT);
            return { playerRevision: old.revision, serverTimeMs: now, week, endAtMs: (0, allianceCharters_1.charterStart)(week + 1), membership: member?.tag ?? null, role: member?.member.role ?? null, guildRevision: member?.guild.revision ?? null, projectLevel, realmLevel: level, castle: s.buildings.CASTLE, hasHome: !!s.home,
                prestige, honors: (0, allianceCharters_1.charterHonors)(s.activities), templates: allianceCharters_1.ALLIANCE_CHARTERS.map(t => ({ ...t, eligible: !!s.home && s.buildings.CASTLE >= t.castle && level >= t.realm && projectLevel >= t.projectLevel && (prestige?.stages ?? 0) >= t.prestigeRequired })), current, canEnroll, ownWeek: ownCurrent?.ticket.tag ?? null,
                active: active && ownActive ? { ...active, reported: ownActive.ticket.reported, membershipValid, canReport, round: (0, allianceCharters_1.charterRoundView)(ownActive.round, ownActive.ticket) } : null,
                history, nextCursor: page.docs.length > allianceCharters_1.CHARTER_PAGE_SIZE ? page.docs[allianceCharters_1.CHARTER_PAGE_SIZE - 1].id : null };
        });
    }
    catch (e) {
        return charterFailure(e);
    }
});
function charterRevision(x) { if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0)
    throw new https_1.HttpsError('invalid-argument', 'INVALID_REVISION'); return x; }
exports.previewAllianceCharter = playerCall('previewAllianceCharter', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['expectedRevision', 'command']), rev = charterRevision(data.expectedRevision);
    try {
        const c = (0, allianceCharters_1.parseCharterCommand)(data.command);
        return await scopedTransaction(uid, async (tx) => {
            const [doc, r, m] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(realmRef()), tx.get(memberRef(uid))]);
            const now = Date.now();
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const old = readPlayer(doc, now);
            if (old.revision !== rev)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const settled = (0, engine_1.settle)(old, now), base = readRealm(r, m), realm = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled);
            const out = await planCharter(tx, uid, old, settled, c, now, (0, realm_1.realmLevel)(realm.ledger.points), 'preview-charter');
            return { playerRevision: old.revision, balanceDelta: Object.fromEntries(['wheat', 'iron', 'gold'].map(k => [k, out.state.resources[k] - settled.resources[k]])), itemDelta: Object.fromEntries(Object.keys(settled.inventory).map(k => [k, out.state.inventory[k] - settled.inventory[k]]).filter(([, v]) => v !== 0)), rounds: out.writes.map(w => (0, allianceCharters_1.charterRoundView)(w.round, w.ticket ?? null)), prestige: out.prestigeWrites.map(allianceCharters_1.prestigeView) };
        });
    }
    catch (e) {
        return charterFailure(e);
    }
});
exports.allianceCharterAction = playerCall('allianceCharterAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['operationId', 'expectedRevision', 'command']), rev = charterRevision(data.expectedRevision), op = data.operationId;
    if (typeof op !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(op) || /^__.*__$/.test(op))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    try {
        const c = (0, allianceCharters_1.parseCharterCommand)(data.command), key = fingerprint(c), ref = stateRef(uid), receipt = ref.collection('charterOperations').doc(op);
        return await scopedTransaction(uid, async (tx) => {
            const [doc, rec, r, m] = await Promise.all([readPlayerDoc(tx, ref), tx.get(receipt), tx.get(realmRef()), tx.get(memberRef(uid))]);
            const now = Date.now();
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const old = readPlayer(doc, now), settled = (0, engine_1.settle)(old, now), base = readRealm(r, m), before = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, settled);
            if (rec.exists) {
                const prior = rec.data();
                if (prior.key !== key || prior.expectedRevision !== rev)
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                if (!(0, integrity_1.validReceipt)(prior, old.revision))
                    throw Error('CHARTER_RECEIPT_INTEGRITY');
                await recordEnrolledPalace(tx, uid, now, before, settled);
                if (settled.revision !== old.revision)
                    writePlayer(tx, ref, settled);
                commitRealm(tx, uid, before);
                return { ...response(settled, now, before), acceptedRevision: prior.acceptedRevision, replayed: true };
            }
            if (old.revision !== rev)
                throw new https_1.HttpsError('aborted', 'REVISION_CONFLICT');
            const out = await planCharter(tx, uid, old, settled, c, now, (0, realm_1.realmLevel)(before.ledger.points), op), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, out.state);
            await recordEnrolledPalace(tx, uid, now, plan, out.state);
            commitCharter(tx, uid, out.writes, out.prestigeWrites);
            writePlayer(tx, ref, out.state);
            tx.create(receipt, { key, expectedRevision: rev, acceptedRevision: out.state.revision, createdAtMs: now });
            commitRealm(tx, uid, plan);
            return { ...response(out.state, now, plan), acceptedRevision: out.state.revision, replayed: false };
        });
    }
    catch (e) {
        return charterFailure(e);
    }
});
// Alliance exchange: actual two-account barter. Only the server reads partner saves.
function exchangeRef(tag) { return allianceRef(tag).collection('cooperation').doc('regionalExchange'); }
async function readExchangeBoard(tx, tag) { const d = await tx.get(exchangeRef(tag)); return d.exists ? (0, exchange_1.checkExchangeBoard)(d.data(), tag) : (0, exchange_1.emptyExchangeBoard)(tag); }
async function planExchange(tx, uid, settled, a, op, now, revision) {
    const state = structuredClone(settled), member = await charterMembership(tx, uid), id = allianceIdentity(uid);
    let board, next, target, partner;
    if (a.type === 'CANCEL_EXCHANGE') {
        const own = state.exchange?.open.find(o => o.id === a.offerId);
        if (!own)
            throw Error('EXCHANGE_OFFER_UNAVAILABLE');
        board = await readExchangeBoard(tx, own.tag);
        next = (0, exchange_1.cancelExchange)(state, board, own, uid, member?.tag === own.tag ? member.member : null, now);
        target = own.id;
    }
    else {
        if (!member)
            throw Error('EXCHANGE_NOT_MEMBER');
        let sellerTag = member.tag, sellerGuild = member.guild;
        if (a.type === 'ACCEPT_TREATY_EXCHANGE') {
            const tag = a.partnerTag;
            if (tag === member.tag)
                throw Error('EXCHANGE_PACT_REQUIRED');
            const pact = (await readPactPair(tx, member.tag, tag, now)).pact;
            if (!(0, diplomacy_1.tradeLive)(pact, now))
                throw Error('EXCHANGE_PACT_REQUIRED');
            if (a.pactRevision !== pact.revision)
                throw Error('EXCHANGE_PACT_CHANGED');
            const other = await tx.get(allianceRef(tag));
            if (!other.exists)
                throw Error('EXCHANGE_PACT_REQUIRED');
            sellerGuild = (0, alliance_1.checkGuild)(other.data(), tag);
            if (sellerGuild.closed)
                throw Error('EXCHANGE_PACT_REQUIRED');
            sellerTag = tag;
        }
        board = await readExchangeBoard(tx, sellerTag);
        if (a.type === 'POST_EXCHANGE') {
            target = (0, node_crypto_1.createHash)('sha256').update('exchange:' + currentRealm() + ':' + uid + ':' + op).digest('hex');
            next = (0, exchange_1.postExchange)(state, board, uid, member.member, member.guild.members, target, a.give, a.tier, now);
        }
        else if (a.type === 'ACCEPT_EXCHANGE' || a.type === 'ACCEPT_TREATY_EXCHANGE') {
            const offer = (0, exchange_1.liveOffers)(board, sellerGuild.members, now).find(o => o.id === a.offerId);
            if (!offer)
                throw Error('EXCHANGE_OFFER_UNAVAILABLE');
            if (offer.ownerUid === uid || offer.ownerId === id)
                throw Error('EXCHANGE_SELF_TRADE');
            if (allianceIdentity(offer.ownerUid) !== offer.ownerId)
                throw Error('EXCHANGE_BOARD_INTEGRITY');
            const [remote, link] = await Promise.all([readPlayerDoc(tx, stateRef(offer.ownerUid)), tx.get(allianceLinkRef(offer.ownerId))]);
            if (requiresSync(remote) || allianceLink(link).tag !== sellerTag)
                throw Error('EXCHANGE_OFFER_UNAVAILABLE');
            const original = readPlayer(remote, now), prior = (0, engine_1.settle)(original, now), seller = structuredClone(prior);
            next = (0, exchange_1.acceptExchange)(state, seller, board, offer, id, now);
            target = offer.id;
            // Remote jobs settle first; no trade generates development or palace points.
            seller.revision = original.revision + 1;
            (0, engine_2.recordTreasury)(seller, prior.resources, target, 'EXCHANGE_SALE', target, Math.max(now, seller.production.atMs));
            (0, integrity_1.assertPlayerIntegrity)(seller);
            partner = { uid: offer.ownerUid, state: seller };
        }
        else
            throw Error('EXCHANGE_INVALID_ACTION');
    }
    state.revision = revision + 1;
    (0, engine_2.recordTreasury)(state, settled.resources, op, a.type, target, Math.max(now, state.production.atMs));
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, board: next, changed: next !== board, partner };
}
function commitExchange(tx, plan) {
    if (plan.changed)
        tx.set(exchangeRef(plan.board.tag), plan.board);
    if (plan.partner)
        writePlayer(tx, stateRef(plan.partner.uid), plan.partner.state);
}
exports.getAllianceExchange = playerCall('getAllianceExchange', async (request) => {
    const uid = guard(request.auth), data = object(request.data, Object.hasOwn(request.data ?? {}, 'marketTag') ? ['marketTag'] : []);
    if (data.marketTag !== undefined && data.marketTag !== null && !(0, alliance_1.validTag)(data.marketTag))
        throw new https_1.HttpsError('invalid-argument', 'EXCHANGE_INVALID_MARKET');
    try {
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid)), now = Date.now();
            if (requiresSync(doc))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const old = readPlayer(doc, now), state = (0, engine_1.settle)(old, now), member = await charterMembership(tx, uid), access = (0, exchange_1.exchangeAccess)(state), id = allianceIdentity(uid);
            const marketTag = (data.marketTag ?? member?.tag ?? null), foreign = !!marketTag && marketTag !== member?.tag;
            const pact = member && foreign ? (await readPactPair(tx, member.tag, marketTag, now)).pact : null;
            let marketGuild = member?.guild ?? null;
            if (foreign) {
                marketGuild = null;
                if (member && (0, diplomacy_1.tradeLive)(pact, now)) {
                    const d = await tx.get(allianceRef(marketTag));
                    if (d.exists) {
                        const g = (0, alliance_1.checkGuild)(d.data(), marketTag);
                        if (!g.closed)
                            marketGuild = g;
                    }
                }
            }
            const board = marketGuild ? await readExchangeBoard(tx, marketGuild.tag) : null;
            const visible = board && marketGuild ? (0, exchange_1.liveOffers)(board, marketGuild.members, now).map(o => { const v = (0, exchange_1.viewOffer)(o, id, access, now); return { ...v, eligible: v.eligible && state.resources[v.want] >= v.amount + v.fee && (0, exchange_1.dayVolume)(state, now) + v.amount <= access.dailyCap }; }) : [];
            const own = (state.exchange?.open ?? []).map(({ epoch, ...o }) => ({ ...o, amount: exchange_1.EXCHANGE_LOTS[o.tier - 1].amount, want: (0, exchange_1.opposite)(o.give), fee: (0, exchange_1.exchangeFee)(exchange_1.EXCHANGE_LOTS[o.tier - 1].amount), expired: now >= o.expiresAtMs, membershipValid: member?.tag === o.tag && (0, allianceCharters_1.membershipEpoch)(member.member) === epoch }));
            return { playerRevision: old.revision, serverTimeMs: now, membership: member?.tag ?? null, marketTag, marketAvailable: !!marketGuild, treaty: member && pact ? (0, diplomacy_1.viewPact)(pact, member.tag, now) : null, access, revision: board?.revision ?? null, offers: visible, own, history: state.exchange?.history ?? [], completed: state.exchange?.completed ?? 0, volume: state.exchange?.volume ?? 0, dailyVolume: (0, exchange_1.dayVolume)(state, now) };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// Kingdom transfers/relocations are shared-only, server-allocated, atomic world operations.
function kingdomMove(a) { return a.type === 'TRANSFER_KINGDOM' || a.type === 'RELOCATE_CITY'; }
function cityCell(h, realm = currentRealm()) { return cells(Math.floor(h.x / world_1.CHUNK_SIZE), Math.floor(h.y / world_1.CHUNK_SIZE), realm).doc((0, world_1.tileKey)(h.x, h.y)); }
async function mobilityContext(tx, uid, state, now, ledger) {
    const [link, entry] = await Promise.all([tx.get(allianceLinkRef(allianceIdentity(uid))), tx.get(palaceMemberRef(uid))]);
    const window = (0, realm_1.palaceWindow)(now, (0, realm_1.realmLevel)(ledger.points)), member = allianceLink(link).tag !== null;
    return { member, palaceEnrolled: window.phase === 'OPEN' && entry.exists && entry.data()?.weekId === window.weekId };
}
async function planKingdomMove(tx, uid, settled, a, now, revision, before) {
    const state = structuredClone(settled), transfer = a.type === 'TRANSFER_KINGDOM', prior = (0, kingdoms_1.residence)(state, now);
    const ctx = await mobilityContext(tx, uid, state, now, before.ledger), blockers = (0, kingdoms_1.moveBlockers)(state, ctx.member, ctx.palaceEnrolled, now, transfer ? 'TRANSFER' : 'RELOCATE');
    if (blockers.length)
        throw new engine_1.GameError(blockers[0]);
    const h = state.home, source = cityCell(h);
    (0, worldSector_1.checkHomeCell)(h, (await tx.get(source)).data());
    let registry = null;
    let destination = prior.id, plan = before, archive = null, point;
    if (transfer) {
        if (!(0, kingdoms_1.validKingdom)(a.destination) || a.destination === prior.id)
            throw Error('KINGDOM_DESTINATION');
        destination = a.destination;
        const catalog = registryScope.getStore(), entry = catalog ? (0, realmRegistry_1.realmEntry)(catalog, destination) : fixedRealm(destination);
        if (!entry)
            throw Error('KINGDOM_DESTINATION');
        const [d, m] = await Promise.all([tx.get(realmDoc(destination)), tx.get(memberRef(uid, destination))]);
        const ledger = d.exists ? d.data() : (0, sharedRealm_1.emptyRealm)();
        if (m.exists)
            throw Error('KINGDOM_ALREADY_REGISTERED');
        validRealmLedger(ledger);
        if (catalog) {
            if (ledger.contributors !== (0, realmRegistry_1.realmEntry)(catalog, destination).admitted)
                throw Error('KINGDOM_REGISTRY_LEDGER');
            registry = (0, realmRegistry_1.admitRealm)(catalog, catalog.capacity, now, destination).registry;
        }
        else if (ledger.contributors >= entry.capacity)
            throw Error('KINGDOM_CAPACITY');
        const seed = (0, node_crypto_1.createHash)('sha256').update(uid + ':' + destination).digest().readUInt32BE(0);
        for (let i = 0; i < 32; i++) {
            const p = (0, world_1.candidate)(seed, i);
            if (!(0, worldLand_1.protectedLand)(p.x, p.y) && !(await tx.get(cityCell(p, destination))).exists && !await hasPlot(tx, p, destination)) {
                point = p;
                break;
            }
        }
        if (!point)
            throw Error('KINGDOM_ALLOCATION_BUSY');
        state.kingdom = (0, kingdoms_1.transferResidence)(state, destination, now);
        archive = (0, kingdoms_1.detachRegional)(state);
        const baseline = (0, realm_1.contribution)(state);
        plan = { ledger: { ...ledger, contributors: ledger.contributors + 1, revision: ledger.revision + 1 }, member: { points: baseline, baseline }, changed: true, delta: 0 };
    }
    else {
        point = { x: a.x, y: a.y };
        if ((point.x === h.x && point.y === h.y) || (0, worldLand_1.protectedLand)(point.x, point.y))
            throw Error('KINGDOM_DESTINATION');
        if ((await tx.get(cityCell(point))).exists || await hasPlot(tx, point))
            throw Error('KINGDOM_CELL_OCCUPIED');
        state.kingdom = { ...prior, lastRelocateAtMs: now };
    }
    state.home = { ...point, realm: destination };
    state.revision = revision + 1;
    (0, integrity_1.assertPlayerIntegrity)(state);
    const sourceOwner = cityOwnerRef(h), targetOwner = cityOwnerRef(point, destination), [aOwner, bOwner] = await Promise.all([tx.get(sourceOwner), tx.get(targetOwner)]);
    if (aOwner.exists && readCityOwner(aOwner) !== uid || bOwner.exists)
        throw Error('MARCH_OWNER_INTEGRITY');
    return { state, source, target: cityCell(point, destination), sourceOwner, targetOwner, destination, transfer, archive, plan, registry };
}
exports.getKingdoms = playerCall('getKingdoms', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw new engine_1.GameError('SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), state = (0, engine_1.settle)(old, now), r = (0, kingdoms_1.residence)(state, now);
            const registry = registryScope.getStore(), kingdoms = registry?.entries ?? kingdoms_1.KINGDOMS;
            const entries = await Promise.all(kingdoms.map(k => tx.get(realmDoc(k.id))));
            const list = kingdoms.map((k, i) => {
                const ledger = validRealmLedger(entries[i].exists ? entries[i].data() : (0, sharedRealm_1.emptyRealm)()), entry = registry ? (0, realmRegistry_1.realmEntry)(registry, k.id) : null;
                if (entry && entry.admitted !== ledger.contributors)
                    throw Error('KINGDOM_REGISTRY_LEDGER');
                return { id: k.id, number: k.number, capacity: k.capacity, registered: ledger.contributors, level: (0, realm_1.realmLevel)(ledger.points), available: ledger.contributors < k.capacity, openedAtMs: entry?.openedAtMs ?? null, ageMs: entry?.openedAtMs == null ? null : now - entry.openedAtMs, origin: entry?.origin ?? 'LEGACY' };
            });
            const current = entries[kingdoms.findIndex(k => k.id === r.id)], ctx = await mobilityContext(tx, uid, state, now, current.exists ? current.data() : (0, sharedRealm_1.emptyRealm)());
            return { realm: r.id, serverTimeMs: now, playerRevision: old.revision, home: state.home ?? null, castle: state.buildings.CASTLE, freeStatus: r.freeUsed ? 'USED' : state.buildings.CASTLE < 5 ? 'LOCKED' : state.buildings.CASTLE === 5 ? 'AVAILABLE' : 'EXPIRED', transferBlockers: (0, kingdoms_1.moveBlockers)(state, ctx.member, ctx.palaceEnrolled, now, 'TRANSFER'), relocateBlockers: (0, kingdoms_1.moveBlockers)(state, ctx.member, ctx.palaceEnrolled, now, 'RELOCATE'), relocateNextAtMs: r.lastRelocateAtMs === null ? null : r.lastRelocateAtMs + kingdoms_1.RELOCATION_COOLDOWN, paidTransferEnabled: false, kingdoms: list };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// The king is nominated by the leader of this kingdom's winning alliance after finalization.
const royalCourt_1 = require("./royalCourt");
function royalCourtRef() { return realmRef().collection('governance').doc('royalCourt'); }
function courtHistoryRef() { return realmRef().collection('governance').doc('royalReignHistory'); }
function courtArchiveRef(weekId) { return realmRef().collection('royalCourtArchives').doc(String(weekId)); }
async function verifyRoyalArchive(tx, prior, ledger, weekId) {
    // A newly closed round is being archived in this very transaction.
    if (prior.round?.weekId === weekId && ledger.round?.weekId !== weekId)
        return;
    const result = ledger.history.find(r => r.weekId === weekId);
    if (!result)
        throw Error('PALACE_ARCHIVE_INVALID');
    const expected = (0, palace_1.palaceArchive)(result);
    const raw = await tx.get(palaceArchiveRef(weekId));
    if (!expected || !raw.exists)
        throw Error('PALACE_ARCHIVE_INVALID');
    const archived = (0, palace_1.checkPalaceArchive)(raw.data(), weekId);
    if (archived.scores.length !== expected.scores.length || archived.scores.some((x, i) => x.id !== expected.scores[i].id || x.points !== expected.scores[i].points) || archived.winningIds.length !== expected.winningIds.length || archived.winningIds.some((x, i) => x !== expected.winningIds[i]) || (archived.winningTag !== undefined && archived.winningTag !== expected.winningTag))
        throw Error('PALACE_ARCHIVE_INVALID');
}
async function planRoyalLifecycle(tx, prior, ledger, doc, now, includeHistory = false) {
    const term = (0, royalCourt_1.royalTerm)(ledger, now), old = doc.exists ? (0, royalCourt_1.storedCourt)(doc.data()) : null;
    if (term)
        await verifyRoyalArchive(tx, prior, ledger, term.weekId);
    if (old && now < old.startsAtMs)
        throw Error('COURT_INTEGRITY');
    const expired = !!old && now >= old.untilMs;
    if (old && !expired && (!term || term.weekId !== old.weekId || term.tag !== old.tag))
        throw Error('COURT_INTEGRITY');
    if (old && expired && term && term.weekId <= old.weekId)
        throw Error('COURT_INTEGRITY');
    let history = (0, royalCourt_1.checkReignHistory)(undefined), archive = null;
    if (expired || includeHistory) {
        const h = await tx.get(courtHistoryRef());
        history = (0, royalCourt_1.checkReignHistory)(h.data());
    }
    if (expired) {
        const ref = courtArchiveRef(old.weekId);
        if ((await tx.get(ref)).exists)
            throw Error('COURT_ARCHIVE_INTEGRITY');
        archive = { ref, value: (0, royalCourt_1.courtArchive)(old) };
        history = (0, royalCourt_1.appendReignHistory)(history, old);
    }
    const court = term ? (0, royalCourt_1.readCourt)(old && !expired ? old : undefined, term) : null;
    const started = !!court && (!old || expired);
    return { court, history, archive, expired, started, changed: expired || started };
}
function commitRoyalLifecycle(tx, plan, override) {
    if (plan.archive) {
        tx.create(plan.archive.ref, plan.archive.value);
        tx.set(courtHistoryRef(), plan.history);
    }
    if (override)
        tx.set(royalCourtRef(), override);
    else if (plan.changed) {
        if (plan.court)
            tx.set(royalCourtRef(), plan.court);
        else
            tx.delete(royalCourtRef());
    }
}
async function royalContext(tx, uid, now) {
    const [player, p, c] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(palaceRef()), tx.get(royalCourtRef())]);
    if (requiresSync(player))
        throw new engine_1.GameError('SYNC_REQUIRED');
    readPlayer(player, now);
    const prior = p.exists ? p.data() : (0, palace_1.emptyPalace)(), ledger = (0, palace_1.advancePalace)(prior, now), lifecycle = await planRoyalLifecycle(tx, prior, ledger, c, now, true), court = lifecycle.court, id = allianceIdentity(uid);
    if (!court)
        return { prior, ledger, court: null, guild: null, id, lifecycle, calendarEditable: false };
    const g = await tx.get(allianceRef(court.tag)), guild = g.exists ? (0, alliance_1.checkGuild)(g.data(), court.tag) : null;
    const calendarEditable = (0, royalCourt_1.courtView)(court, guild, id, now).isKing && !court.patronage && !(await tx.get(occasionCalendarRef())).exists;
    return { prior, ledger, court, guild, id, lifecycle, calendarEditable };
}
exports.getRoyalCourt = playerCall('getRoyalCourt', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const now = Date.now(), c = await royalContext(tx, uid, now);
            await archiveClosedPalace(tx, c.prior, c.ledger);
            if (c.ledger !== c.prior)
                tx.set(palaceRef(), c.ledger);
            commitRoyalLifecycle(tx, c.lifecycle);
            return { realm: currentRealm(), serverTimeMs: now, ...(0, royalCourt_1.courtView)(c.court, c.guild, c.id, now, c.calendarEditable), pastTerms: c.lifecycle.history.terms };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
exports.royalCourtAction = playerCall('royalCourtAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['operationId', 'command']), op = data.operationId;
    if (typeof op !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(op) || /^__.*__$/.test(op))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    let command;
    try {
        command = (0, royalCourt_1.parseCourt)(data.command);
    }
    catch {
        throw new https_1.HttpsError('invalid-argument', 'COURT_INVALID_COMMAND');
    }
    try {
        return await scopedTransaction(uid, async (tx) => {
            const receipt = stateRef(uid).collection('royalOperations').doc(op), record = await tx.get(receipt), key = JSON.stringify(command), now = Date.now(), c = await royalContext(tx, uid, now);
            if (record.exists) {
                const saved = record.data();
                if (saved.key !== key || saved.realm !== currentRealm())
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                await archiveClosedPalace(tx, c.prior, c.ledger);
                if (c.ledger !== c.prior)
                    tx.set(palaceRef(), c.ledger);
                commitRoyalLifecycle(tx, c.lifecycle);
                return { realm: currentRealm(), serverTimeMs: now, ...(0, royalCourt_1.courtView)(c.court, c.guild, c.id, now, c.calendarEditable), pastTerms: c.lifecycle.history.terms, replayed: true };
            }
            if (!c.court)
                throw Error('COURT_NO_TERM');
            const next = (0, royalCourt_1.transitionCourt)(c.court, c.guild, c.id, command, now, c.calendarEditable);
            await archiveClosedPalace(tx, c.prior, c.ledger);
            if (c.ledger !== c.prior)
                tx.set(palaceRef(), c.ledger);
            commitRoyalLifecycle(tx, c.lifecycle, next);
            tx.create(receipt, { key, realm: currentRealm(), weekId: next.weekId, revision: next.revision, atMs: now });
            return { realm: currentRealm(), serverTimeMs: now, ...(0, royalCourt_1.courtView)(next, c.guild, c.id, now, c.calendarEditable), pastTerms: c.lifecycle.history.terms, replayed: false };
        });
    }
    catch (e) {
        if (e instanceof Error && e.message === 'COURT_REVISION_CONFLICT')
            throw new https_1.HttpsError('aborted', e.message);
        return rethrow(e);
    }
});
// World ownership and wildlife share the same realm transaction as the player and castle cell.
function worldFieldAction(a) { return (0, worldLand_1.landAction)(a.type) || ['START_WILD_AUTO', 'START_WILD', 'FINISH_WILD', 'CANCEL_WILD'].includes(a.type); }
function requireVisibleResource(a) { if ((a.type === 'EXPLORE' || a.type === 'EXPLORE_CARAVAN') && !(0, world_1.visibleResource)(a.nodeId))
    throw Error('WORLD_RESOURCE_RETIRED'); }
function landRef(cx, cy, realm = currentRealm()) { return realmDoc(realm).collection('chunks').doc((0, world_1.chunkKey)(cx, cy)).collection('land').doc('board'); }
async function readLand(tx, cx, cy, realm = currentRealm()) { const ref = landRef(cx, cy, realm), d = await tx.get(ref); return { ref, board: (0, worldLand_1.checkLandBoard)(d.data(), cx, cy) }; }
function allianceLandRef(tag) { return allianceRef(tag).collection('territory').doc('ledger'); }
async function hasPlot(tx, p, realm = currentRealm()) { return !!(await readLand(tx, Math.floor(p.x / 32), Math.floor(p.y / 32), realm)).board.plots[(0, world_1.tileKey)(p.x, p.y)]; }
function wildRef(p) { return realmRef().collection('wildlife').doc((0, world_1.tileKey)(p.x, p.y)); }
async function fieldTile(tx, uid, s, p, now) {
    const key = (0, world_1.tileKey)(p.x, p.y), cx = Math.floor(p.x / 32), cy = Math.floor(p.y / 32);
    if (!s.home)
        throw new engine_1.GameError('JOIN_WORLD_REQUIRED');
    const [cell, land, homeCell, member] = await Promise.all([tx.get(cityCell(p)), readLand(tx, cx, cy), tx.get(cityCell(s.home)), charterMembership(tx, uid)]);
    (0, worldSector_1.checkHomeCell)(s.home, homeCell.data());
    if (cell.exists)
        (0, worldSector_1.checkHomeCell)({ ...p, realm: currentRealm() }, cell.data());
    const plot = land.board.plots[key] ?? null;
    if (cell.exists && plot)
        throw Error('LAND_INTEGRITY');
    const ownRef = member ? allianceLandRef(member.tag) : null, own = member ? (0, worldLand_1.checkAllianceLand)((await tx.get(ownRef)).data(), member.tag) : null;
    const anchor = (0, wildlifeMap_1.wildAnchorAt)(p.x, p.y), wildDoc = anchor && !cell.exists ? await tx.get(wildRef(p)) : null, lease = wildDoc ? (0, wildlife_1.checkWildLease)(wildDoc.data(), p) : null;
    const canonical = [0, 1, 2].map(i => (0, world_1.nodeById)(cx + '_' + cy + '_' + i)).find(n => n?.x === p.x && n?.y === p.y);
    const resource = canonical && (0, world_1.visibleResource)(canonical.id) ? (0, world_1.playerResourceSite)(s, canonical) : null;
    const kind = cell.exists ? 'CASTLE' : plot ? 'TERRITORY' : resource ? 'RESOURCE' : anchor ? 'WILDLIFE' : canonical ? 'PROTECTED' : 'EMPTY';
    return { p, cell, land, member, ownRef, own, plot, anchor, lease, resource, kind, now };
}
async function planFieldAction(tx, uid, settled, a, id, now, rev) {
    const p = { x: a.x, y: a.y }, state = structuredClone(settled), prior = { ...state.resources };
    const ctx = await fieldTile(tx, uid, state, p, now), writes = [];
    let view;
    if ((0, worldLand_1.landAction)(a.type)) {
        if (ctx.member && await readContestLock(tx, ctx.member.tag))
            throw Error('LAND_CONTEST_LOCKED');
        if (a.landRevision !== ctx.land.board.revision)
            throw new https_1.HttpsError('aborted', 'LAND_REVISION_CONFLICT');
        if (ctx.own) {
            const boards = new Map([[(0, world_1.chunkKey)(Math.floor(p.x / 32), Math.floor(p.y / 32)), ctx.land.board]]);
            for (const key of ctx.own.plots) {
                const q = (0, worldLand_1.parseTile)(key), cx = Math.floor(q.x / 32), cy = Math.floor(q.y / 32), chunk = (0, world_1.chunkKey)(cx, cy);
                if (!boards.has(chunk))
                    boards.set(chunk, (await readLand(tx, cx, cy)).board);
                const plot = boards.get(chunk).plots[key];
                if (!plot || plot.tag !== ctx.own.tag || plot.flagLevel !== (ctx.own.flag === key ? ctx.own.level : 0))
                    throw Error('LAND_INTEGRITY');
            }
            for (const board of boards.values())
                for (const [key, plot] of Object.entries(board.plots))
                    if (plot.tag === ctx.own.tag && !ctx.own.plots.includes(key))
                        throw Error('LAND_INTEGRITY');
        }
        const next = (0, worldLand_1.changeLand)(state, ctx.member?.member.role ?? null, ctx.own, ctx.land.board, p, ctx.cell.exists, a.type, now);
        writes.push({ ref: ctx.land.ref, value: next.b }, { ref: ctx.ownRef, value: next.a });
        view = { type: a.type, x: p.x, y: p.y, territory: next.b.plots[(0, world_1.tileKey)(p.x, p.y)] ?? null, allianceLand: next.a, quote: next.quote };
    }
    else {
        if (!ctx.anchor || !ctx.lease)
            throw Error('WILD_INVALID_SITE');
        const owner = allianceIdentity(uid);
        if (a.type === 'START_WILD' || a.type === 'START_WILD_AUTO') {
            if (a.spawnRevision !== ctx.lease.revision)
                throw new https_1.HttpsError('aborted', 'WILD_REVISION_CONFLICT');
            const automatic = a.type === 'START_WILD_AUTO';
            const result = (0, wildlife_1.launchWild)(state, p, ctx.lease, owner, id, a.slot, now, ctx.cell.exists, automatic);
            if (automatic)
                writes.push(worldDeadlineWrite((0, worldDeadlines_1.worldDeadline)(currentRealm(), 'WILD', p, id, uid, result.active.readyAtMs)));
            writes.push({ ref: wildRef(p), value: result.lease });
            view = { type: a.type, encounter: result.active, site: (0, wildlife_1.wildView)(p, result.lease, now, owner) };
        }
        else {
            const trip = state.wildlife?.active, automatic = trip?.autoVersion === 1;
            const result = (0, wildlife_1.resolveWild)(state, p, ctx.lease, owner, a.jobId, now, a.type === 'CANCEL_WILD');
            let reward = result.reward;
            if (reward) {
                if (automatic) {
                    reward = (0, engine_3.grantBoundedResources)(state, reward);
                    (0, wildlife_1.recordWildReward)(state, reward);
                }
                else
                    (0, engine_3.grantGift)(state, { resources: reward, items: {} });
            }
            if (result.changed)
                writes.push({ ref: wildRef(p), value: result.lease });
            if (automatic)
                writes.push({ ref: worldDeadlineRef((0, worldDeadlines_1.worldDeadlineKey)(currentRealm(), 'WILD', p, trip.id, uid)), value: null });
            view = { type: a.type, site: (0, wildlife_1.wildView)(p, result.lease, now, owner), reward };
        }
    }
    state.revision = rev + 1;
    (0, engine_2.recordTreasury)(state, prior, id, a.type, (0, world_1.tileKey)(p.x, p.y), now);
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes, view };
}
exports.getWorldTile = playerCall('getWorldTile', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['x', 'y']);
    if (!(0, world_1.validCoord)(data.x) || !(0, world_1.validCoord)(data.y))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_TILE');
    const p = { x: data.x, y: data.y };
    try {
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw new engine_1.GameError('SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), s = (0, engine_1.settle)(old, now), ctx = await fieldTile(tx, uid, s, p, now);
            const blockers = (0, kingdoms_1.moveBlockers)(s, false, false, now, 'RELOCATE');
            if (ctx.kind !== 'EMPTY')
                blockers.push('KINGDOM_CELL_OCCUPIED');
            const ownContest = ctx.member ? await readContestLock(tx, ctx.member.tag) : null;
            const landOptions = worldLand_1.LAND_ACTIONS.map(type => { const q = (0, worldLand_1.landQuote)(s, ctx.member?.member.role ?? null, ctx.own, ctx.land.board, p, ctx.cell.exists, type); return ownContest ? { ...q, eligible: false, blockers: [...q.blockers, 'LAND_CONTEST_LOCKED'] } : q; });
            const [contestDoc, historyDoc] = await Promise.all([tx.get(contestRef(p)), tx.get(contestHistoryRef(p))]);
            const contest = (0, landContests_1.checkContest)(contestDoc.data(), p), contestHistory = (0, landContests_1.checkContestHistory)(historyDoc.data()), viewer = allianceIdentity(uid);
            const rival = ctx.plot && ctx.plot.tag !== ctx.member?.tag ? (0, worldLand_1.checkAllianceLand)((await tx.get(allianceLandRef(ctx.plot.tag))).data(), ctx.plot.tag) : null, rivalLock = rival ? await readContestLock(tx, rival.tag) : null;
            const diplomacy = ctx.plot && ctx.member && ctx.plot.tag !== ctx.member.tag ? (await readPactPair(tx, ctx.member.tag, ctx.plot.tag, now)).pact : null;
            const challengeOptions = ctx.plot ? [1, 2, 3].map(slot => { const q = (0, landContests_1.openContestQuote)(s, ctx.member?.member.role ?? null, ctx.own, rival, p, ctx.plot, contest, ownContest, rivalLock, now, slot); return (0, diplomacy_1.pactLive)(diplomacy, now) ? { ...q, eligible: false, blockers: [...q.blockers, 'CONTEST_PACT_ACTIVE'] } : q; }) : [];
            const joinOptions = contest && contest.resolvedAtMs === null ? [1, 2, 3].map(slot => (0, landContests_1.joinContestQuote)(s, contest, ctx.member?.tag ?? null, viewer, slot, now)) : [];
            const target = ctx.cell.exists && !(s.home?.x === p.x && s.home?.y === p.y) ? await cityTarget(tx, uid, s, p, now) : null;
            const attackOptions = ctx.cell.exists && !(s.home?.x === p.x && s.home?.y === p.y) ? [1, 2, 3].map(slot => (0, cityMarch_1.marchQuote)(s, target?.state ?? null, slot, now, target?.protected ?? false)) : [];
            const board = target && ctx.member ? (await readRally(tx, ctx.member.tag)).r : null;
            const rallyOptions = target && ctx.member ? [1, 2, 3].map(slot => { const q = (0, rallies_1.rallyQuote)(s, p, slot, now, null), b = [...q.blockers, ...(0, rallies_1.targetBlockers)(s, target.state, now, target.protected)]; if (!['LEADER', 'OFFICER'].includes(ctx.member.member.role))
                b.push('RALLY_STAFF_REQUIRED'); if (board && board.phase !== 'CLOSED')
                b.push('RALLY_ACTIVE'); return { ...q, eligible: b.length === 0, blockers: [...new Set(b)] }; }) : [];
            const reinforcementOptions = target && ctx.member && target.tag === ctx.member.tag ? [1, 2, 3].map(slot => (0, reinforcements_1.supportQuote)(s, target.state, slot, now, true)) : [];
            const stationOptions = target && ctx.member && target.tag === ctx.member.tag ? [1, 2, 3].map(slot => (0, reinforcements_1.supportQuote)(s, target.state, slot, now, true, true)) : [];
            const castleAppearance = target ? (0, cityAppearance_1.cityAppearance)(target.state) : ctx.cell.exists && s.home?.x === p.x && s.home?.y === p.y ? (0, cityAppearance_1.cityAppearance)(s) : null;
            return { realm: currentRealm(), serverTimeMs: now, playerRevision: old.revision, ...p, castleAppearance, reinforcementOptions, stationOptions, rallyOptions, cityTarget: target ? { token: target.token, castle: target.state.buildings.CASTLE, alliance: target.tag } : null, attackOptions, cityWar: (0, cityMarch_1.marchView)(s, now), diplomacy: diplomacy && ctx.member ? (0, diplomacy_1.viewPact)(diplomacy, ctx.member.tag, now) : null, contestHistory: contestHistory.results, contest: (0, landContests_1.contestView)(contest, now, viewer), contestRevision: contest?.revision ?? 0, challengeOptions, joinOptions, ownContest, landDuty: s.landDuty ?? null, kind: ctx.kind, isHome: s.home?.x === p.x && s.home?.y === p.y, landRevision: ctx.land.board.revision, territory: ctx.plot, allianceLand: ctx.own, landOptions, relocation: { eligible: blockers.length === 0, blockers }, resource: ctx.resource, creature: ctx.lease ? { ...(0, wildlife_1.wildView)(p, ctx.lease, now, allianceIdentity(uid)), formations: [1, 2, 3].map(slot => (0, wildlife_1.wildlifeQuote)(s, p, ctx.lease, now, slot, ctx.cell.exists)) } : null, active: s.wildlife?.active ?? null };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// Each province has one independent weekly competition, with immutable past boards.
// A private player ticket pins exactly one region and one membership epoch per week.
function seatRef(region, week) { return realmRef().collection('regionalSeats').doc(region + '_' + week); }
function seatTicketRef(uid, week) { return stateRef(uid).collection('regionalSeatTickets').doc(String(week)); }
async function verifiedSeatLand(tx, tag) {
    const land = (0, worldLand_1.checkAllianceLand)((await tx.get(allianceLandRef(tag))).data(), tag);
    // Every claimed parcel, including the flag, must actually exist on the sector board.
    const boards = new Map();
    for (const key of land.plots) {
        const p = (0, worldLand_1.parseTile)(key), cx = Math.floor(p.x / 32), cy = Math.floor(p.y / 32), chunk = (0, world_1.chunkKey)(cx, cy);
        if (!boards.has(chunk))
            boards.set(chunk, (await readLand(tx, cx, cy)).board);
        const plot = boards.get(chunk).plots[key];
        if (!plot || plot.tag !== tag || plot.flagLevel !== (key === land.flag ? land.level : 0))
            throw Error('LAND_INTEGRITY');
    }
    for (const board of boards.values())
        for (const [key, plot] of Object.entries(board.plots))
            if (plot.tag === tag && !land.plots.includes(key))
                throw Error('LAND_INTEGRITY');
    return land;
}
async function seatMembership(tx, uid) {
    const m = await charterMembership(tx, uid);
    if (!m)
        return null;
    return { tag: m.tag, member: m.member, land: await verifiedSeatLand(tx, m.tag) };
}
async function planSeatAction(tx, uid, settled, a, id, now, rev) {
    const region = a.region, week = a.week, activeWeek = (0, regionalSeats_1.seatWeek)(now), support = a.type === 'SUPPORT_REGIONAL_SEAT';
    if (support ? week !== activeWeek : week >= activeWeek)
        throw Error('SEAT_WEEK_CHANGED');
    const ref = seatRef(region, week), ticketRef = seatTicketRef(uid, week);
    const [d, t, m] = await Promise.all([tx.get(ref), tx.get(ticketRef), seatMembership(tx, uid)]);
    const round = (0, regionalSeats_1.checkSeat)(d.data(), region, week), ticket = (0, regionalSeats_1.checkSeatTicket)(t.data(), week), state = structuredClone(settled), prior = { ...state.resources };
    if (a.seatRevision !== round.revision)
        throw new https_1.HttpsError('aborted', 'SEAT_REVISION_CONFLICT');
    const writes = [];
    let view;
    if (support) {
        const next = (0, regionalSeats_1.supportSeat)(state, m, round, ticket, allianceIdentity(uid), currentRealm(), now);
        writes.push({ ref, value: next.round }, { ref: ticketRef, value: next.ticket });
        view = { type: a.type, region, week, units: next.ticket.units };
    }
    else {
        const next = (0, regionalSeats_1.claimSeat)(state, m, round, ticket, allianceIdentity(uid), currentRealm(), now);
        (0, engine_3.grantGift)(state, { resources: next.reward, items: {} });
        state.regionalSeatHonors = Math.min(regionalSeats_1.SEAT_RULES.honorCap, (state.regionalSeatHonors ?? 0) + 1);
        writes.push({ ref: ticketRef, value: next.ticket });
        view = { type: a.type, region, week, reward: next.reward };
    }
    state.revision = rev + 1;
    (0, engine_2.recordTreasury)(state, prior, id, a.type, 'seat:' + region + ':' + week, now);
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes, view };
}
exports.getRegionalSeat = playerCall('getRegionalSeat', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['region', 'awardWeek']);
    if (!(0, provinces_1.validProvince)(data.region))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_REGION');
    const region = data.region;
    try {
        return await scopedTransaction(uid, async (tx) => {
            const now = Date.now(), week = (0, regionalSeats_1.seatWeek)(now), doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw new engine_1.GameError('SYNC_REQUIRED');
            const old = readPlayer(doc, now), s = (0, engine_1.settle)(old, now);
            if (!s.home)
                throw new engine_1.GameError('JOIN_WORLD_REQUIRED');
            const awardWeek = data.awardWeek === null ? week - 1 : data.awardWeek;
            if (typeof awardWeek !== 'number' || !Number.isSafeInteger(awardWeek) || awardWeek < 1 || awardWeek >= week)
                throw new https_1.HttpsError('invalid-argument', 'INVALID_SEAT_WEEK');
            const [r, p, t, pt, m] = await Promise.all([tx.get(seatRef(region, week)), tx.get(seatRef(region, week - 1)), tx.get(seatTicketRef(uid, week)), tx.get(seatTicketRef(uid, awardWeek)), seatMembership(tx, uid)]);
            const archive = awardWeek === week - 1 ? p : await tx.get(seatRef(region, awardWeek));
            const previous = (0, regionalSeats_1.checkSeat)(p.data(), region, week - 1), winner = (0, regionalSeats_1.steward)(previous);
            let activeSteward = false;
            if (winner) {
                const g = await tx.get(allianceRef(winner.tag));
                if (!g.exists)
                    throw Error('SEAT_INTEGRITY');
                const guild = (0, alliance_1.checkGuild)(g.data(), winner.tag);
                if (!guild.closed)
                    activeSteward = (0, regionalSeats_1.seatLandEligible)(await verifiedSeatLand(tx, winner.tag), region);
            }
            const view = (0, regionalSeats_1.seatView)(s, m, (0, regionalSeats_1.checkSeat)(r.data(), region, week), previous, (0, regionalSeats_1.checkSeat)(archive.data(), region, awardWeek), (0, regionalSeats_1.checkSeatTicket)(t.data(), week), (0, regionalSeats_1.checkSeatTicket)(pt.data(), awardWeek), allianceIdentity(uid), currentRealm(), now);
            const [fundDoc, archiveFundDoc] = await Promise.all([tx.get(seatFundRef(region, week)), tx.get(seatFundRef(region, awardWeek))]);
            const fund = (0, seatFunds_1.checkFund)(fundDoc.data(), region, week), oldFund = (0, seatFunds_1.checkFund)(archiveFundDoc.data(), region, awardWeek);
            return { realm: currentRealm(), serverTimeMs: now, playerRevision: old.revision, honors: s.regionalSeatHonors ?? 0, ...view, steward: activeSteward ? view.steward : null, pastWinner: winner,
                fund: (0, seatFunds_1.fundView)(s, m, fund, activeSteward ? winner.tag : null, region, week, allianceIdentity(uid), now), archiveFund: (0, seatFunds_1.fundView)(s, m, oldFund, null, region, awardWeek, allianceIdentity(uid), now) };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
function seatFundRef(region, week) { return realmRef().collection('regionalSeatFunds').doc(region + '_' + week); }
async function planFundAction(tx, uid, settled, a, id, now, rev) {
    const region = a.region, week = a.week, type = a.type, active = (0, regionalSeats_1.seatWeek)(now);
    if (type === 'CLOSE_SEAT_FUND' ? week >= active : week !== active)
        throw Error('SEAT_FUND_TERM_CHANGED');
    const ref = seatFundRef(region, week), d = await tx.get(ref), f = (0, seatFunds_1.checkFund)(d.data(), region, week);
    if (a.seatRevision !== (f?.revision ?? 0))
        throw new https_1.HttpsError('aborted', 'SEAT_FUND_REVISION_CONFLICT');
    let m = null, winner = null;
    if (type === 'OPEN_SEAT_FUND') {
        const [p, member] = await Promise.all([tx.get(seatRef(region, week - 1)), seatMembership(tx, uid)]);
        winner = (0, regionalSeats_1.steward)((0, regionalSeats_1.checkSeat)(p.data(), region, week - 1))?.tag ?? null;
        m = member;
    }
    const state = structuredClone(settled), prior = { ...state.resources };
    const result = (0, seatFunds_1.transitionFund)(state, m, f, winner, region, week, allianceIdentity(uid), now, type);
    if (result.grant)
        (0, engine_3.grantGift)(state, { resources: result.grant, items: {} });
    state.revision = rev + 1;
    (0, engine_2.recordTreasury)(state, prior, id, type, 'seat-fund:' + region + ':' + week, now);
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes: [{ ref, value: result.fund }], view: { type, region, week, grant: result.grant } };
}
function contestRef(p) { return realmRef().collection('landContests').doc((0, world_1.tileKey)(p.x, p.y)); }
function contestHistoryRef(p) { return realmRef().collection('landContestHistory').doc((0, world_1.tileKey)(p.x, p.y)); }
function contestLockRef(tag) { return allianceRef(tag).collection('territory').doc('contestLock'); }
async function readContestLock(tx, tag) { return (0, landContests_1.checkLock)((await tx.get(contestLockRef(tag))).data(), tag); }
// A registered contributor cannot be transferred to a rival roster during the scoring period.
// Noncontributors are unaffected; expiry releases membership even before title settlement.
async function assertContestMembershipMutable(tx, tag, id, now) {
    const lock = await readContestLock(tx, tag);
    if (!lock)
        return;
    const contest = (0, landContests_1.checkContest)((await tx.get(contestRef(lock))).data(), lock);
    if (!contest || contest.resolvedAtMs !== null)
        throw Error('CONTEST_LOCK_INTEGRITY');
    (0, landContests_1.lockMatches)(lock, contest, lock.side);
    const entry = contest.entries[id];
    if (entry && entry.side === lock.side && now < contest.endsAtMs)
        throw Error('CONTEST_MEMBER_RESERVED');
}
function contestIndexRef(cx, cy) { return realmRef().collection('chunks').doc((0, world_1.chunkKey)(cx, cy)).collection('land').doc('contests'); }
async function readContestIndex(tx, cx, cy) { const ref = contestIndexRef(cx, cy), doc = await tx.get(ref); return { ref, board: (0, landContests_1.checkContestIndex)(doc.data(), cx, cy) }; }
async function readContestGuild(tx, tag) {
    const d = await tx.get(allianceRef(tag));
    if (!d.exists || (0, alliance_1.checkGuild)(d.data(), tag).closed)
        throw Error('CONTEST_GUILD_INTEGRITY');
    return verifiedSeatLand(tx, tag);
}
async function activeContestContext(tx, c, plot) {
    const [challenger, holder, aLock, bLock] = await Promise.all([readContestGuild(tx, c.challenger), readContestGuild(tx, c.holder), readContestLock(tx, c.challenger), readContestLock(tx, c.holder)]);
    (0, landContests_1.lockMatches)(aLock, c, 'CHALLENGER');
    (0, landContests_1.lockMatches)(bLock, c, 'HOLDER');
    if (challenger.revision !== c.challengerRevision || holder.revision !== c.holderRevision || holder.level !== c.holderFlagLevel || (plot?.development ?? 0) !== c.holderDevelopment || (0, landContests_1.topology)(challenger, holder, c, plot).length)
        throw Error('CONTEST_LAND_INTEGRITY');
    return { challenger, holder };
}
async function planContestAction(tx, uid, settled, a, id, now, rev) {
    const p = { x: a.x, y: a.y }, state = structuredClone(settled), prior = { ...settled.resources }, key = (0, world_1.tileKey)(p.x, p.y), actor = allianceIdentity(uid);
    const cx = Math.floor(p.x / 32), cy = Math.floor(p.y / 32), ref = contestRef(p);
    const [ctx, doc, index] = await Promise.all([fieldTile(tx, uid, state, p, now), tx.get(ref), readContestIndex(tx, cx, cy)]);
    const old = (0, landContests_1.checkContest)(doc.data(), p);
    if (a.contestRevision !== (old?.revision ?? 0) || a.landRevision !== ctx.land.board.revision)
        throw new https_1.HttpsError('aborted', 'CONTEST_REVISION_CONFLICT');
    const writes = [];
    let next;
    if (a.type === 'OPEN_LAND_CONTEST') {
        if (!ctx.member || !ctx.plot || !ctx.own || ctx.plot.tag === ctx.member.tag)
            throw Error('CONTEST_RIVAL_REQUIRED');
        if ((0, diplomacy_1.pactLive)((await readPactPair(tx, ctx.member.tag, ctx.plot.tag, now)).pact, now))
            throw Error('CONTEST_PACT_ACTIVE');
        const [challenger, holder, challengerLock, holderLock] = await Promise.all([readContestGuild(tx, ctx.member.tag), readContestGuild(tx, ctx.plot.tag), readContestLock(tx, ctx.member.tag), readContestLock(tx, ctx.plot.tag)]);
        const identity = (0, node_crypto_1.createHash)('sha256').update('land-contest:' + currentRealm() + ':' + uid + ':' + id).digest('hex');
        next = (0, landContests_1.openContest)(state, ctx.member.member.role, challenger, holder, p, ctx.plot, old, challengerLock, holderLock, now, a.slot, actor, identity);
        writes.push({ ref: contestLockRef(next.challenger), value: (0, landContests_1.lockFor)(next, 'CHALLENGER') }, { ref: contestLockRef(next.holder), value: (0, landContests_1.lockFor)(next, 'HOLDER') }, { ref: index.ref, value: (0, landContests_1.indexTransition)(index.board, next, true) });
    }
    else {
        if (!old || old.resolvedAtMs !== null)
            throw Error('CONTEST_NOT_OPEN');
        const { challenger, holder } = await activeContestContext(tx, old, ctx.plot);
        const mark = index.board.items[key];
        if (!mark || mark.id !== old.id || mark.challenger !== old.challenger || mark.holder !== old.holder || mark.endsAtMs !== old.endsAtMs)
            throw Error('CONTEST_INDEX_INTEGRITY');
        if (a.type === 'JOIN_LAND_CONTEST')
            next = (0, landContests_1.joinContest)(state, old, ctx.member?.tag ?? null, actor, a.slot, now);
        else {
            const settlement = await contestSettlementWrites(tx, old, challenger, holder, ctx.land, index, now);
            next = settlement.contest;
            writes.push(...settlement.writes);
        }
    }
    writes.push({ ref, value: next });
    if (a.type === 'OPEN_LAND_CONTEST')
        writes.push(worldDeadlineWrite((0, worldDeadlines_1.worldDeadline)(currentRealm(), 'CONTEST', p, next.id, null, next.endsAtMs)));
    if (a.type === 'OPEN_LAND_CONTEST' || a.type === 'JOIN_LAND_CONTEST')
        writes.push(worldDeadlineWrite((0, worldDeadlines_1.worldDeadline)(currentRealm(), 'DUTY', p, next.id, uid, next.endsAtMs)));
    state.revision = rev + 1;
    (0, engine_2.recordTreasury)(state, prior, id, a.type, key, now);
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes, view: { type: a.type, contest: (0, landContests_1.contestView)(next, now, actor), duty: state.landDuty ?? null } };
}
async function contestSettlementWrites(tx, old, challenger, holder, land, index, now) {
    if (now < old.endsAtMs)
        throw Error('CONTEST_NOT_READY');
    const mark = index.board.items[(0, world_1.tileKey)(old.x, old.y)];
    if (!mark || mark.id !== old.id || mark.challenger !== old.challenger || mark.holder !== old.holder || mark.endsAtMs !== old.endsAtMs)
        throw Error('CONTEST_INDEX_INTEGRITY');
    const result = (0, landContests_1.resolveContest)(old, challenger, holder, land.board, old.endsAtMs), next = result.contest;
    const archive = realmRef().collection('landContestArchive').doc(next.id), historyRef = contestHistoryRef(old);
    const [archiveDoc, historyDoc] = await Promise.all([tx.get(archive), tx.get(historyRef)]);
    if (archiveDoc.exists)
        throw Error('CONTEST_ARCHIVE_INTEGRITY');
    const writes = [{ ref: historyRef, value: (0, landContests_1.appendContestHistory)((0, landContests_1.checkContestHistory)(historyDoc.data()), next) }, { ref: archive, value: next }, { ref: contestLockRef(next.challenger), value: null }, { ref: contestLockRef(next.holder), value: null }, { ref: index.ref, value: (0, landContests_1.indexTransition)(index.board, next, false) }, { ref: worldDeadlineRef((0, worldDeadlines_1.worldDeadlineKey)(currentRealm(), 'CONTEST', old, old.id, null)), value: null }];
    if (result.changed)
        writes.push({ ref: land.ref, value: result.board }, { ref: allianceLandRef(next.challenger), value: result.challenger }, { ref: allianceLandRef(next.holder), value: result.holder });
    return { contest: next, writes };
}
// Inter-alliance agreements are canonical per kingdom and always bilateral.
function pactRef(a, b) { return realmRef().collection('diplomacyPacts').doc((0, diplomacy_1.pactKey)(a, b)); }
function diplomacyIndexRef(tag) { return allianceRef(tag).collection('diplomacy').doc('partners'); }
async function readDiplomacyIndex(tx, tag) { return (0, diplomacy_1.checkDiplomacy)((await tx.get(diplomacyIndexRef(tag))).data(), tag); }
async function readPactPair(tx, a, b, now) {
    const [doc, own, other] = await Promise.all([tx.get(pactRef(a, b)), readDiplomacyIndex(tx, a), readDiplomacyIndex(tx, b)]);
    const pact = (0, diplomacy_1.checkPact)(doc.data(), a, b);
    (0, diplomacy_1.validatePairIndex)(pact, own, other, now);
    return { pact, own, other };
}
async function diplomacyContext(tx, uid, state, partner, now) {
    const member = await charterMembership(tx, uid);
    if (!member || member.tag === partner)
        throw Error('DIPLOMACY_INVALID_PARTNER');
    const tag = member.tag;
    const [pair, remote, aLock, bLock, ownLand, otherLand] = await Promise.all([
        readPactPair(tx, tag, partner, now), tx.get(allianceRef(partner)), readContestLock(tx, tag), readContestLock(tx, partner),
        verifiedSeatLand(tx, tag), verifiedSeatLand(tx, partner)
    ]);
    const other = remote.exists ? (0, alliance_1.checkGuild)(remote.data(), partner) : null;
    // If both locks refer to the same contest, acceptance cannot cancel or override it.
    if (aLock && bLock && aLock.id === bLock.id && (aLock.x !== bLock.x || aLock.y !== bLock.y || aLock.side === bLock.side))
        throw Error('CONTEST_LOCK_INTEGRITY');
    const contest = !!aLock && !!bLock && aLock.id === bLock.id;
    const ctx = { tag, role: member.member.role, castle: state.buildings.CASTLE, hasHome: !!state.home, ownMembers: member.guild.members.length, otherMembers: other?.members.length ?? 0, ownFlag: !!ownLand.flag, otherFlag: !!otherLand.flag, rivalExists: !!other && !other.closed, contest };
    return { ...pair, ctx };
}
exports.getAllianceDiplomacy = playerCall('getAllianceDiplomacy', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['partner']);
    if (data.partner !== null && !(0, alliance_1.validTag)(data.partner))
        throw new https_1.HttpsError('invalid-argument', 'DIPLOMACY_INVALID_PARTNER');
    try {
        return await scopedTransaction(uid, async (tx) => {
            const now = Date.now(), doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw new engine_1.GameError('SYNC_REQUIRED');
            const player = readPlayer(doc, now), member = await charterMembership(tx, uid);
            if (!member)
                return { realm: currentRealm(), serverTimeMs: now, playerRevision: player.revision, membership: null, role: null, counts: null, relations: [], selected: null };
            const board = await readDiplomacyIndex(tx, member.tag);
            const relations = await Promise.all(Object.keys(board.partners).sort().map(async (partner) => {
                const { pact } = await readPactPair(tx, member.tag, partner, now);
                if (!pact)
                    throw Error('DIPLOMACY_INDEX_INTEGRITY');
                return (0, diplomacy_1.viewPact)(pact, member.tag, now);
            }));
            let selected = null;
            if (data.partner !== null) {
                const partner = data.partner, c = await diplomacyContext(tx, uid, player, partner, now);
                selected = { partner, revision: c.pact?.revision ?? 0, pact: (0, diplomacy_1.viewPact)(c.pact, member.tag, now), options: (0, diplomacy_1.diplomacyOptions)(c.ctx, c.pact, c.own, c.other, now) };
            }
            return { realm: currentRealm(), serverTimeMs: now, playerRevision: player.revision, membership: member.tag, role: member.member.role, counts: (0, diplomacy_1.diplomacyCounts)(board, now), relations, selected };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
exports.diplomacyAction = playerCall('diplomacyAction', async (request) => {
    const uid = guard(request.auth), data = object(request.data, ['operationId', 'command']), op = data.operationId;
    if (typeof op !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(op) || /^__.*__$/.test(op))
        throw new https_1.HttpsError('invalid-argument', 'INVALID_INPUT');
    let cmd;
    try {
        cmd = (0, diplomacy_1.parseDiplomacy)(data.command);
    }
    catch {
        throw new https_1.HttpsError('invalid-argument', 'DIPLOMACY_INVALID_COMMAND');
    }
    try {
        return await scopedTransaction(uid, async (tx) => {
            const now = Date.now(), ref = stateRef(uid), receipt = ref.collection('diplomacyOperations').doc(op), [doc, record] = await Promise.all([readPlayerDoc(tx, ref), tx.get(receipt)]), key = JSON.stringify(cmd);
            if (requiresSync(doc))
                throw new engine_1.GameError('SYNC_REQUIRED');
            const player = readPlayer(doc, now);
            if (record.exists) {
                const prior = record.data();
                if (prior.key !== key || prior.realm !== currentRealm())
                    throw new https_1.HttpsError('already-exists', 'OPERATION_ID_REUSED');
                if (!(0, alliance_1.validTag)(prior.tag) || !Number.isSafeInteger(prior.revision) || prior.revision < 1)
                    throw Error('DIPLOMACY_RECEIPT_INTEGRITY');
                return { tag: prior.tag, partner: cmd.partner, acceptedRevision: prior.revision, replayed: true };
            }
            const c = await diplomacyContext(tx, uid, player, cmd.partner, now);
            const next = (0, diplomacy_1.transitionDiplomacy)(c.ctx, c.pact, c.own, c.other, cmd, now);
            tx.set(pactRef(c.own.tag, c.other.tag), next.pact);
            tx.set(diplomacyIndexRef(c.own.tag), next.a);
            tx.set(diplomacyIndexRef(c.other.tag), next.b);
            tx.create(receipt, { key, realm: currentRealm(), tag: c.own.tag, revision: next.pact.revision, atMs: now });
            return { tag: c.own.tag, partner: cmd.partner, acceptedRevision: next.pact.revision, replayed: false };
        });
    }
    catch (e) {
        if (e instanceof Error && e.message === 'DIPLOMACY_REVISION_CONFLICT')
            throw new https_1.HttpsError('aborted', e.message);
        return rethrow(e);
    }
});
// Private coordinate ownership deliberately remains separate from the public map cell schema.
function cityOwnerRef(p, realm = currentRealm()) { return realmDoc(realm).collection('cityOwners').doc((0, world_1.tileKey)(p.x, p.y)); }
function readCityOwner(d) { const raw = d.data(); if (!d.exists || !(0, integrity_1.exactFields)(raw, ['uid']) || typeof raw?.uid !== 'string' || !raw.uid)
    return (() => { throw Error('MARCH_OWNER_INTEGRITY'); })(); return raw.uid; }
async function registerCityPlan(tx, uid, state) {
    if (!state.home)
        return null;
    const h = state.home, ref = cityOwnerRef(h), owner = await tx.get(ref);
    if (owner.exists) {
        if (readCityOwner(owner) !== uid)
            throw Error('MARCH_OWNER_INTEGRITY');
        return null;
    }
    const cell = await tx.get(cityCell(h));
    // Old isolated fixtures may have no map cell; do not invent an owner for nonexistent land.
    if (!cell.exists)
        return null;
    (0, worldSector_1.checkHomeCell)(h, cell.data());
    return ref;
}
function marchToken(uid, p) { return (0, node_crypto_1.createHash)('sha256').update('city-target:' + currentRealm() + ':' + uid + ':' + (0, world_1.tileKey)(p.x, p.y)).digest('hex'); }
async function cityTarget(tx, uid, source, p, now) {
    const [cell, owner] = await Promise.all([tx.get(cityCell(p)), tx.get(cityOwnerRef(p))]);
    if (!cell.exists || !owner.exists)
        return null;
    (0, worldSector_1.checkHomeCell)({ ...p, realm: currentRealm() }, cell.data());
    const targetUid = readCityOwner(owner);
    if (targetUid === uid)
        return null;
    const doc = await readPlayerDoc(tx, stateRef(targetUid));
    if (requiresSync(doc))
        return null;
    const old = readPlayer(doc, now);
    if (!old.home || old.home.x !== p.x || old.home.y !== p.y)
        throw Error('MARCH_OWNER_INTEGRITY');
    // Project due training/healing and completed returns before booking the garrison.
    const state = structuredClone((0, engine_1.settle)(old, now)), a = await charterMembership(tx, uid), b = await charterMembership(tx, targetUid);
    const blocked = !!a && !!b && (a.tag === b.tag || (0, diplomacy_1.pactLive)((await readPactPair(tx, a.tag, b.tag, now)).pact, now));
    return { uid: targetUid, state, token: marchToken(targetUid, p), tag: b?.tag ?? null, protected: blocked };
}
function marchRef(id) { return realmRef().collection('cityMarches').doc(id); }
function commitMarchWrite(tx, w) {
    // Any definitive city march revision supersedes an older delayed work record.
    if (/^demoRealms\/[^/]+\/cityMarchDeadlines\/[^/]+$/.test(w.ref.path))
        tx.delete(cityDeadlineRetryRef(w.ref.path.split('/').at(-1)));
    if (w.value === null)
        tx.delete(w.ref);
    else if (/^demoPlayers\/[^/]+$/.test(w.ref.path))
        writePlayer(tx, w.ref, w.value);
    else
        tx.set(w.ref, w.value);
}
function deadlineRef(id) { return realmRef().collection('cityMarchDeadlines').doc(id); }
function cityDeadlineRetryRef(id) { return realmRef().collection('cityMarchDeadlineRetries').doc(id); }
function deadlineWrite(r, now) { const t = (0, marchDeadlines_1.marchDeadline)(r); return { ref: deadlineRef(r.id), value: t.phase === 'RETURN' && t.dueAtMs <= now ? null : t }; }
async function marchPair(tx, uid, state, now, id) {
    const t = (0, cityMarch_1.cityDuty)(state, id);
    if (!t || t.returnAtMs !== null)
        throw Error('MARCH_NO_ACTIVE');
    const ref = marchRef(t.id), doc = await tx.get(ref), r = (0, cityMarch_1.checkMarchRecord)(doc.data(), t.id);
    if (r.realm !== currentRealm() || uid !== (t.role === 'ATTACKER' ? r.attackerUid : r.defenderUid))
        throw Error('MARCH_PAIR_INTEGRITY');
    const otherUid = t.role === 'ATTACKER' ? r.defenderUid : r.attackerUid, remote = await readPlayerDoc(tx, stateRef(otherUid));
    if (requiresSync(remote))
        throw Error('MARCH_PAIR_INTEGRITY');
    const other = structuredClone(readPlayer(remote, now));
    const a = t.role === 'ATTACKER' ? state : other, b = t.role === 'ATTACKER' ? other : state;
    (0, cityMarch_1.verifyMarchPair)(r, a, b);
    const [ac, bc, ao, bo] = await Promise.all([tx.get(cityCell(r.from)), tx.get(cityCell(r.to)), tx.get(cityOwnerRef(r.from)), tx.get(cityOwnerRef(r.to))]);
    (0, worldSector_1.checkHomeCell)(a.home, ac.data());
    (0, worldSector_1.checkHomeCell)(b.home, bc.data());
    if (readCityOwner(ao) !== r.attackerUid || readCityOwner(bo) !== r.defenderUid)
        throw Error('MARCH_OWNER_INTEGRITY');
    return { ref, r, otherUid, other, a, b };
}
// Private reserve records, separate from public map cells and bounded alliance index.
function supportRef(id) { return realmRef().collection('reinforcements').doc(id); }
function supportIndexRef(tag) { return realmRef().collection('reinforcementIndexes').doc(tag); }
function supportReturnRef(id) { return realmRef().collection('reinforcementReturns').doc(id); }
function supportReturnWrite(r, source) {
    const t = r.duty, station = t.returnAtMs === null && t.kind === 'STANDING', dueAtMs = station ? t.stationUntilMs : t.returnAtMs;
    return { ref: supportReturnRef(t.id), value: source.supportDuty?.id === t.id && dueAtMs !== null ? { id: t.id, realm: t.realm, uid: r.senderUid, dueAtMs, runAtMs: dueAtMs, attempts: 0, ...(station ? { phase: 'STATION' } : {}) } : null };
}
async function supportMembership(tx, r) {
    const [a, b] = await Promise.all([charterMembership(tx, r.senderUid), charterMembership(tx, r.hostUid)]);
    if (!a || !b || a.tag !== r.duty.tag || b.tag !== r.duty.tag || allianceIdentity(r.senderUid) !== r.senderIdentity || allianceIdentity(r.hostUid) !== r.hostIdentity || (0, allianceCharters_1.membershipEpoch)(a.member) !== r.senderEpoch || (0, allianceCharters_1.membershipEpoch)(b.member) !== r.hostEpoch)
        throw Error('SUPPORT_MEMBERSHIP_CHANGED');
}
function requireSupportIndex(r, idx) {
    const x = idx[r.duty.id];
    if (!x || x.sender !== r.senderIdentity || x.host !== r.hostIdentity)
        throw Error('SUPPORT_INDEX_INTEGRITY');
}
async function supportPlayer(tx, uid, now) {
    const doc = await readPlayerDoc(tx, stateRef(uid));
    if (requiresSync(doc))
        throw Error('SUPPORT_PAIR_INTEGRITY');
    return structuredClone(readPlayer(doc, now));
}
async function readSupport(tx, id) { return (0, reinforcements_1.checkSupportRecord)((await tx.get(supportRef(id))).data(), id, currentRealm()); }
async function planSupportAction(tx, uid, initial, a, op, now, revision, preview = false) {
    const state = structuredClone(initial), writes = [], prior = { ...state.resources };
    let view;
    if (a.type === 'SEND_REINFORCEMENT' || a.type === 'STATION_REINFORCEMENT') {
        const standing = a.type === 'STATION_REINFORCEMENT';
        const p = { x: a.x, y: a.y }, target = await cityTarget(tx, uid, state, p, now);
        const own = await charterMembership(tx, uid);
        if (!own || !target || target.tag !== own.tag)
            throw Error('SUPPORT_ALLIANCE_REQUIRED');
        if (a.targetToken !== target.token)
            throw Error('MARCH_TARGET_CHANGED');
        const host = await charterMembership(tx, target.uid);
        if (!host || host.tag !== own.tag)
            throw Error('SUPPORT_ALLIANCE_REQUIRED');
        await verifyRallyHome(tx, uid, state);
        await verifyRallyHome(tx, target.uid, target.state);
        const id = (0, node_crypto_1.createHash)('sha256').update((preview ? 'support-preview:' : 'support:') + currentRealm() + ':' + uid + ':' + op).digest('hex'), idxRef = supportIndexRef(own.tag), idx = (0, reinforcements_1.checkSupportIndex)((await tx.get(idxRef)).data());
        if (!preview && (await tx.get(supportRef(id))).exists)
            throw Error('SUPPORT_RECORD_INTEGRITY');
        if (Object.values(idx).some(x => x.sender === allianceIdentity(uid) || x.host === allianceIdentity(uid) || x.sender === allianceIdentity(target.uid)))
            throw Error('SUPPORT_BUSY');
        const r = (0, reinforcements_1.dispatchSupport)(state, target.state, { senderUid: uid, hostUid: target.uid, senderIdentity: allianceIdentity(uid), hostIdentity: allianceIdentity(target.uid), senderEpoch: (0, allianceCharters_1.membershipEpoch)(own.member), hostEpoch: (0, allianceCharters_1.membershipEpoch)(host.member) }, id, own.tag, a.slot, now, standing);
        idx[id] = { sender: r.senderIdentity, host: r.hostIdentity };
        (0, reinforcements_1.checkSupportIndex)(idx);
        (0, reinforcements_1.checkSupportRecord)(r, id, currentRealm());
        target.state.revision++;
        (0, integrity_1.assertPlayerIntegrity)(target.state);
        writes.push({ ref: supportRef(id), value: r }, { ref: idxRef, value: idx }, { ref: stateRef(target.uid), value: target.state });
        if (standing)
            writes.push(supportReturnWrite(r, state));
        (0, engine_2.recordTreasury)(state, prior, op, a.type, id, Math.max(now, state.production.atMs));
        view = { type: a.type, reinforcement: state.supportDuty };
    }
    else {
        const id = a.reinforcementId, r = await readSupport(tx, id), t = r.duty;
        if (a.type === 'BOOST_REINFORCEMENT' && a.phase === 'RETURN') {
            if (r.senderUid !== uid)
                throw Error('SUPPORT_PERMISSION');
            await verifyRallyHome(tx, uid, state);
            const boost = (0, reinforcements_1.boostSupportReturn)(r, state, a.item, now);
            (0, reinforcements_1.checkSupportRecord)(r, id, currentRealm());
            writes.push({ ref: supportRef(id), value: r }, supportReturnWrite(r, state));
            view = { type: a.type, boost, reinforcement: state.supportDuty };
        }
        else {
            const dismiss = a.type === 'DISMISS_REINFORCEMENT';
            if (uid !== (dismiss ? r.hostUid : r.senderUid) || t.returnAtMs !== null || a.type === 'BOOST_REINFORCEMENT' && a.phase !== 'OUTBOUND')
                throw Error('SUPPORT_PERMISSION');
            const otherUid = dismiss ? r.senderUid : r.hostUid, other = await supportPlayer(tx, otherUid, now), source = dismiss ? other : state, host = dismiss ? state : other;
            await supportMembership(tx, r);
            await verifyRallyHome(tx, r.senderUid, source);
            await verifyRallyHome(tx, r.hostUid, host);
            (0, reinforcements_1.verifySupportPair)(r, source, host);
            const threat = (0, reinforcements_1.threatened)(host);
            if (t.kind === 'STANDING' && now >= t.stationUntilMs)
                throw Error('SUPPORT_SYNC_REQUIRED');
            if (threat && now >= threat.endsAtMs)
                throw Error('SUPPORT_NO_THREAT');
            const ref = supportIndexRef(t.tag), idx = (0, reinforcements_1.checkSupportIndex)((await tx.get(ref)).data());
            requireSupportIndex(r, idx);
            if (a.type === 'EXTEND_REINFORCEMENT') {
                const extension = (0, reinforcements_1.extendStation)(r, source, host, now);
                (0, engine_2.recordTreasury)(state, prior, op, a.type, id, Math.max(now, state.production.atMs));
                writes.push(supportReturnWrite(r, source));
                view = { type: a.type, extension, reinforcement: source.supportDuty };
            }
            else if (a.type === 'BOOST_REINFORCEMENT') {
                const boost = (0, reinforcements_1.boostSupportOutbound)(r, source, host, a.item, now);
                view = { type: a.type, boost, reinforcement: source.supportDuty };
            }
            else {
                if (a.type !== 'RECALL_REINFORCEMENT' && !dismiss)
                    throw Error('SUPPORT_PERMISSION');
                (0, reinforcements_1.beginSupportReturn)(r, source, host, now, dismiss ? 'DISMISSED' : 'RECALLED', now);
                delete idx[id];
                writes.push({ ref, value: idx }, supportReturnWrite(r, source));
                view = { type: a.type, reinforcement: r.duty };
            }
            other.revision++;
            (0, integrity_1.assertPlayerIntegrity)(other);
            (0, reinforcements_1.checkSupportRecord)(r, id, currentRealm());
            writes.push({ ref: supportRef(id), value: r }, { ref: stateRef(otherUid), value: other });
        }
    }
    state.revision = revision + 1;
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes, view, other: null };
}
// Load all attached corps first. Settlement may not use any unverified client value.
async function closeDefensiveSupports(tx, hostUid, host, battleId, kind, at, now, attack, baseDefense, recall, override, sides) {
    const links = (0, reinforcements_1.supportLinks)(host);
    if (!links.length)
        return { score: 0, writes: [], match: !recall && sides ? (0, matchup_1.resolveMatch)(sides.attackers, [sides.defender]) : undefined };
    const entries = [];
    for (const l of links) {
        const r = await readSupport(tx, l.id);
        if (r.hostUid !== hostUid || r.duty.kind !== 'STANDING' && (r.duty.battleId !== battleId || r.duty.kind !== kind))
            throw Error('SUPPORT_PAIR_INTEGRITY');
        const source = override?.uid === r.senderUid ? override.state : await supportPlayer(tx, r.senderUid, now);
        await supportMembership(tx, r);
        await verifyRallyHome(tx, r.senderUid, source);
        (0, reinforcements_1.verifySupportPair)(r, source, host);
        entries.push({ r, source });
    }
    const tag = entries[0].r.duty.tag, idxRef = supportIndexRef(tag), idx = (0, reinforcements_1.checkSupportIndex)((await tx.get(idxRef)).data());
    if (entries.some(x => x.r.duty.tag !== tag))
        throw Error('SUPPORT_INDEX_INTEGRITY');
    const arrived = entries.filter(({ r }) => r.duty.arriveAtMs <= at && (r.duty.kind !== 'STANDING' || r.duty.stationUntilMs > at));
    const score = recall ? 0 : arrived.reduce((n, { r }) => n + r.duty.score, 0), match = !recall && sides ? (0, matchup_1.resolveMatch)(sides.attackers, [sides.defender, ...arrived.map(({ r }) => ({ score: r.duty.score, profile: r.duty.profile }))]) : undefined;
    const win = match ? !match.attackerWon : attack <= baseDefense + score, writes = [];
    for (const { r, source } of entries) {
        requireSupportIndex(r, idx);
        const standing = r.duty.kind === 'STANDING', expired = standing && r.duty.stationUntilMs <= at;
        if (standing && !expired && (recall || r.duty.arriveAtMs > at))
            continue;
        const outcome = expired ? 'EXPIRED' : recall ? 'CANCELLED' : r.duty.arriveAtMs > at ? 'LATE' : win ? 'VICTORY' : 'DEFEAT', combat = ['VICTORY', 'DEFEAT'].includes(outcome);
        (0, reinforcements_1.beginSupportReturn)(r, source, host, expired ? r.duty.stationUntilMs : at, outcome, now, combat ? match : undefined, standing && combat ? { kind, battleId } : undefined);
        delete idx[r.duty.id];
        source.revision++;
        (0, integrity_1.assertPlayerIntegrity)(source);
        (0, reinforcements_1.checkSupportRecord)(r, r.duty.id, currentRealm());
        writes.push({ ref: supportRef(r.duty.id), value: r }, supportReturnWrite(r, source));
        if (override?.uid !== r.senderUid)
            writes.push({ ref: stateRef(r.senderUid), value: source });
    }
    if (writes.length)
        writes.push({ ref: idxRef, value: idx });
    return { score, writes, match };
}
async function automaticSupportDefensePlan(tx, uid, source, now) {
    const t = source.supportDuty;
    if (!t || t.returnAtMs !== null)
        return null;
    const r = await readSupport(tx, t.id);
    if (r.senderUid !== uid)
        throw Error('SUPPORT_PAIR_INTEGRITY');
    const host = await supportPlayer(tx, r.hostUid, now);
    (0, reinforcements_1.verifySupportPair)(r, source, host);
    const threat = (0, reinforcements_1.threatened)(host), expired = t.kind === 'STANDING' && t.stationUntilMs <= now;
    if (expired && (!threat || threat.endsAtMs >= t.stationUntilMs)) {
        await supportMembership(tx, r);
        await verifyRallyHome(tx, r.senderUid, source);
        await verifyRallyHome(tx, r.hostUid, host);
        const ref = supportIndexRef(t.tag), idx = (0, reinforcements_1.checkSupportIndex)((await tx.get(ref)).data());
        requireSupportIndex(r, idx);
        (0, reinforcements_1.beginSupportReturn)(r, source, host, t.stationUntilMs, 'EXPIRED', now);
        delete idx[t.id];
        source.revision++;
        host.revision++;
        (0, integrity_1.assertPlayerIntegrity)(source);
        (0, integrity_1.assertPlayerIntegrity)(host);
        (0, reinforcements_1.checkSupportRecord)(r, t.id, currentRealm());
        return [{ ref: stateRef(r.hostUid), value: host }, { ref: supportRef(t.id), value: r }, { ref, value: idx }, supportReturnWrite(r, source)];
    }
    if (!threat || threat.endsAtMs > now)
        return null;
    const plan = threat.kind === 'CITY' ? await automaticMarchPlan(tx, r.hostUid, host, now, threat.id, { uid, state: source }) : await automaticRallyPlan(tx, r.hostUid, host, now, { uid, state: source });
    if (!plan)
        throw Error('SUPPORT_PAIR_INTEGRITY');
    return [{ ref: stateRef(r.hostUid), value: plan.state }, ...plan.writes];
}
async function automaticMarchPlan(tx, uid, initial, now, onlyId, override) {
    const due = (0, cityMarch_1.dueMarches)(initial, now).filter(t => onlyId === undefined || t.id === onlyId);
    if (!due.length)
        return null;
    const state = structuredClone(initial), writes = [], remotes = new Set();
    for (const t of due) {
        const pair = await marchPair(tx, uid, state, now, t.id);
        // Reciprocal simultaneous battles and duplicate city targets are not permitted by launch.
        if (remotes.has(pair.otherUid))
            throw Error('MARCH_PAIR_INTEGRITY');
        remotes.add(pair.otherUid);
        if ((0, reinforcements_1.supportLinks)(pair.b).length && writes.length)
            break;
        const x = (0, cityMarch_1.cityDuty)(pair.a, t.id), y = (0, cityMarch_1.cityDuty)(pair.b, t.id), support = await closeDefensiveSupports(tx, pair.r.defenderUid, pair.b, t.id, 'CITY', t.arriveAtMs, now, x.score, y.score, false, override, { attackers: [{ score: x.score, profile: x.profile }], defender: { score: y.score, profile: y.profile } });
        (0, cityMarch_1.finishMarch)(pair.a, pair.b, now, false, t.id, support.score, support.match);
        pair.other.revision++;
        (0, integrity_1.assertPlayerIntegrity)(pair.other);
        writes.push(...support.writes);
        const closed = { ...pair.r, resolution: 'BATTLE', closedAtMs: t.arriveAtMs };
        writes.push({ ref: pair.ref, value: closed }, { ref: stateRef(pair.otherUid), value: pair.other }, deadlineWrite(closed, now));
        if (support.writes.length)
            break;
    }
    state.revision++;
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes };
}
async function planCityMarch(tx, uid, initial, a, op, now, revision, preview = false) {
    const state = structuredClone(initial), writes = [];
    let view, other = null;
    if (a.type === 'STATION_CITY_GARRISON') {
        (0, garrison_1.stationGarrison)(state, a.slot, now);
        view = { type: a.type, standing: (0, garrison_1.garrisonView)(state, now) };
    }
    else if (a.type === 'REPLENISH_CITY_GARRISON') {
        const added = (0, garrison_1.replenishGarrison)(state);
        view = { type: a.type, added, standing: (0, garrison_1.garrisonView)(state, now) };
    }
    else if (a.type === 'RELEASE_CITY_GARRISON') {
        (0, garrison_1.releaseGarrison)(state);
        view = { type: a.type, standing: (0, garrison_1.garrisonView)(state, now) };
    }
    else if (a.type === 'SET_CITY_GARRISON') {
        if (state.standingGarrison)
            throw Error('GARRISON_ALREADY_STATIONED');
        if (!state.home || state.buildings.CASTLE < 8)
            throw Error('MARCH_CASTLE_REQUIRED');
        if (state.cityMarch || state.rallyDuty)
            throw Error('MARCH_PARTY_BUSY');
        state.cityGarrison = a.slot;
        view = { type: a.type, garrison: state.cityGarrison };
    }
    else if (a.type === 'START_CITY_MARCH') {
        if (!state.home)
            throw Error('MARCH_TARGET_UNAVAILABLE');
        const [ownCell, ownOwner] = await Promise.all([tx.get(cityCell(state.home)), tx.get(cityOwnerRef(state.home))]);
        (0, worldSector_1.checkHomeCell)(state.home, ownCell.data());
        if (readCityOwner(ownOwner) !== uid)
            throw Error('MARCH_OWNER_INTEGRITY');
        const p = { x: a.x, y: a.y }, target = await cityTarget(tx, uid, state, p, now);
        if (!target)
            throw Error('MARCH_TARGET_UNAVAILABLE');
        if (a.targetToken !== target.token)
            throw Error('MARCH_TARGET_CHANGED');
        const id = (0, node_crypto_1.createHash)('sha256').update((preview ? 'city-march-preview:' : 'city-march:') + currentRealm() + ':' + uid + ':' + op).digest('hex');
        const prior = { ...state.resources }, quote = (0, cityMarch_1.launchMarch)(state, target.state, id, a.slot, now, target.protected);
        const t = (0, cityMarch_1.cityDuty)(state, id), record = { lootVersion: t.lootVersion, id, realm: currentRealm(), attackerUid: uid, defenderUid: target.uid, from: t.from, to: t.to, speed: t.speed, departAtMs: t.departAtMs, arriveAtMs: t.arriveAtMs, closedAtMs: null, resolution: null }, ref = marchRef(id);
        if (!preview && (await tx.get(ref)).exists)
            throw Error('MARCH_RECORD_INTEGRITY');
        target.state.revision++;
        (0, integrity_1.assertPlayerIntegrity)(target.state);
        (0, engine_2.recordTreasury)(state, prior, op, a.type, (0, world_1.tileKey)(p.x, p.y), Math.max(now, state.production.atMs));
        writes.push({ ref, value: record }, { ref: stateRef(target.uid), value: target.state }, deadlineWrite(record, now));
        other = { uid: target.uid, state: target.state };
        view = { type: a.type, march: t, quote };
    }
    else if (a.type === 'BOOST_CITY_MARCH') {
        const t = (0, cityMarch_1.cityDuty)(state, a.marchId);
        if (!t || t.role !== 'ATTACKER' || (a.phase === 'RETURN') !== (t.returnAtMs !== null))
            throw Error('MARCH_BOOST_PHASE');
        if (a.phase === 'OUTBOUND') {
            const pair = await marchPair(tx, uid, state, now, t.id), q = (0, cityMarch_1.boostCityOutbound)(pair.a, pair.b, pair.r, a.item, now);
            (0, cityMarch_1.checkMarchRecord)(pair.r, t.id);
            pair.other.revision++;
            (0, integrity_1.assertPlayerIntegrity)(pair.other);
            writes.push({ ref: pair.ref, value: pair.r }, { ref: stateRef(pair.otherUid), value: pair.other }, deadlineWrite(pair.r, now));
            view = { type: a.type, boost: q, march: (0, cityMarch_1.cityDuty)(state, t.id) };
        }
        else {
            const ref = marchRef(t.id), r = (0, cityMarch_1.checkMarchRecord)((await tx.get(ref)).data(), t.id);
            if (r.attackerUid !== uid || r.realm !== currentRealm())
                throw Error('MARCH_PAIR_INTEGRITY');
            const q = (0, cityMarch_1.boostCityReturn)(state, r, a.item, now);
            (0, cityMarch_1.checkMarchRecord)(r, t.id);
            writes.push({ ref, value: r }, deadlineWrite(r, now));
            view = { type: a.type, boost: q, march: (0, cityMarch_1.cityDuty)(state, t.id) };
        }
    }
    else {
        const t = (0, cityMarch_1.cityDuty)(state, a.marchId);
        if (!t || t.role !== 'ATTACKER' || t.returnAtMs !== null)
            throw Error('MARCH_NO_ACTIVE');
        const pair = await marchPair(tx, uid, state, now, t.id), support = await closeDefensiveSupports(tx, pair.r.defenderUid, pair.b, t.id, 'CITY', now, now, 0, 0, true), result = (0, cityMarch_1.finishMarch)(pair.a, pair.b, now, true, t.id);
        writes.push(...support.writes);
        pair.other.revision++;
        (0, integrity_1.assertPlayerIntegrity)(pair.other);
        const closed = { ...pair.r, closedAtMs: now, resolution: 'RECALLED' };
        writes.push({ ref: pair.ref, value: closed }, { ref: stateRef(pair.otherUid), value: pair.other }, deadlineWrite(closed, now));
        view = { type: a.type, ...result, march: (0, cityMarch_1.cityDuty)(state, t.id) ?? null };
    }
    state.revision = revision + 1;
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, writes, view, other };
}
// Realm-scoped cooperative corps. All participant reservations and outcomes commit atomically.
function rallyRef(tag) { return realmRef().collection('allianceRallies').doc(tag); }
function rallyDeadlineRef(id) { return realmRef().collection('rallyDeadlines').doc(id); }
function rallyGroupWrite(r) { return { ref: rallyDeadlineRef((0, rallyDeadlines_1.rallyGroupKey)(r.id)), value: (0, rallyDeadlines_1.rallyGroupDeadline)(r) }; }
function rallyReturnWrite(uid, s) {
    const t = s.rallyDuty;
    if (!t || t.returnAtMs === null)
        throw Error('RALLY_DEADLINE_INTEGRITY');
    const task = (0, rallyDeadlines_1.rallyReturnDeadline)(uid, t);
    return { ref: rallyDeadlineRef(task.id), value: task };
}
function rallyClosedWrites(r, players) {
    const writes = [];
    for (const [id, s] of players) {
        const e = r.entries[id];
        if (s.rallyDuty?.id === r.id && s.rallyDuty.returnAtMs !== null)
            writes.push(rallyReturnWrite(e.uid, s));
    }
    return writes;
}
async function readRally(tx, tag) { const ref = rallyRef(tag), r = (0, rallies_1.checkRallyRecord)((await tx.get(ref)).data(), tag); if (r && r.realm !== currentRealm())
    throw Error('RALLY_RECORD_INTEGRITY'); return { ref, r }; }
async function verifyRallyHome(tx, uid, s) { if (!s.home)
    throw Error('RALLY_PAIR_INTEGRITY'); const [cell, owner] = await Promise.all([tx.get(cityCell(s.home)), tx.get(cityOwnerRef(s.home))]); (0, worldSector_1.checkHomeCell)(s.home, cell.data()); if (readCityOwner(owner) !== uid)
    throw Error('RALLY_PAIR_INTEGRITY'); }
async function rallyPlayers(tx, r, uid, state, now) {
    const players = new Map();
    for (const [id, e] of Object.entries(r.entries)) {
        if (allianceIdentity(e.uid) !== id)
            throw Error('RALLY_PAIR_INTEGRITY');
        const doc = e.uid === uid ? null : await readPlayerDoc(tx, stateRef(e.uid));
        if (doc && requiresSync(doc))
            throw Error('RALLY_PAIR_INTEGRITY');
        const s = doc ? structuredClone(readPlayer(doc, now)) : state;
        (0, rallies_1.verifyRallyMember)(s, r, e);
        await verifyRallyHome(tx, e.uid, s);
        const m = await charterMembership(tx, e.uid);
        if (!m || m.tag !== r.tag || (0, allianceCharters_1.membershipEpoch)(m.member) !== e.epoch)
            throw Error('RALLY_MEMBERSHIP_CHANGED');
        players.set(id, s);
    }
    return players;
}
function rallyWrites(r, players, uid) { const writes = []; for (const [id, s] of players) {
    const e = r.entries[id];
    if (e.uid !== uid) {
        s.revision++;
        (0, integrity_1.assertPlayerIntegrity)(s);
        writes.push({ ref: stateRef(e.uid), value: s });
    }
} return writes; }
function checkRallyTarget(s, target, now, token) { if (!target || target.token !== token)
    throw Error('MARCH_TARGET_CHANGED'); const b = (0, rallies_1.targetBlockers)(s, target.state, now, target.protected); if (b.length)
    throw Error(b[0]); return target; }
async function planRallyAction(tx, uid, initial, a, op, now, revision, preview = false) {
    const state = structuredClone(initial);
    if (a.type === 'BOOST_RALLY_MARCH' && a.phase === 'RETURN') {
        await verifyRallyHome(tx, uid, state);
        if (state.rallyDuty?.id !== a.rallyId)
            throw Error('MARCH_BOOST_PHASE');
        const boost = (0, rallies_1.boostRallyReturn)(state, a.item, now);
        state.revision = revision + 1;
        (0, integrity_1.assertPlayerIntegrity)(state);
        return { state, writes: [rallyReturnWrite(uid, state)], view: { type: a.type, boost, rallyDuty: state.rallyDuty }, other: null };
    }
    const member = await charterMembership(tx, uid);
    if (!member)
        throw Error('RALLY_NOT_MEMBER');
    const id = allianceIdentity(uid), read = await readRally(tx, member.tag), prior = { ...state.resources }, writes = [];
    let r = read.r, other = null, boost;
    await verifyRallyHome(tx, uid, state);
    if (a.type === 'OPEN_RALLY') {
        const p = { x: a.x, y: a.y }, target = checkRallyTarget(state, await cityTarget(tx, uid, state, p, now), now, a.targetToken);
        const rid = (0, node_crypto_1.createHash)('sha256').update((preview ? 'rally-preview:' : 'rally:') + currentRealm() + ':' + uid + ':' + op).digest('hex');
        r = (0, rallies_1.openRally)(state, member.member.role, member.tag, rid, currentRealm(), uid, id, (0, allianceCharters_1.membershipEpoch)(member.member), target.uid, target.token, p, r, a.slot, now).r;
    }
    else {
        if (!r || r.id !== a.rallyId)
            throw Error('RALLY_NOT_FOUND');
        if (a.type !== 'BOOST_RALLY_MARCH' && r.revision !== a.rallyRevision)
            throw new https_1.HttpsError('aborted', 'RALLY_REVISION_CONFLICT');
        if (a.type === 'BOOST_RALLY_MARCH') {
            if (id !== r.captain || !['LEADER', 'OFFICER'].includes(member.member.role))
                throw Error('RALLY_STAFF_REQUIRED');
            if (r.phase !== 'MARCHING' || a.phase !== 'OUTBOUND')
                throw Error('MARCH_BOOST_PHASE');
            const players = await rallyPlayers(tx, r, uid, state, now), doc = await readPlayerDoc(tx, stateRef(r.targetUid));
            if (requiresSync(doc))
                throw Error('RALLY_PAIR_INTEGRITY');
            const defender = structuredClone(readPlayer(doc, now));
            await verifyRallyHome(tx, r.targetUid, defender);
            boost = (0, rallies_1.boostRallyOutbound)(r, players, defender, state, a.item, now);
            defender.revision++;
            (0, integrity_1.assertPlayerIntegrity)(defender);
            writes.push({ ref: stateRef(r.targetUid), value: defender }, ...rallyWrites(r, players, uid));
        }
        else if (a.type === 'RECALL_RALLY') {
            if (id !== r.captain || !['LEADER', 'OFFICER'].includes(member.member.role))
                throw Error('RALLY_STAFF_REQUIRED');
            if (r.phase !== 'MARCHING')
                throw Error('RALLY_RECALL_NOT_READY');
            const players = await rallyPlayers(tx, r, uid, state, now), doc = await readPlayerDoc(tx, stateRef(r.targetUid));
            if (requiresSync(doc))
                throw Error('RALLY_PAIR_INTEGRITY');
            const defender = structuredClone(readPlayer(doc, now));
            await verifyRallyHome(tx, r.targetUid, defender);
            const support = await closeDefensiveSupports(tx, r.targetUid, defender, r.id, 'RALLY', now, now, 0, 0, true);
            writes.push(...support.writes);
            (0, rallies_1.recallRally)(r, players, defender, now);
            defender.revision++;
            (0, integrity_1.assertPlayerIntegrity)(defender);
            writes.push({ ref: stateRef(r.targetUid), value: defender }, ...rallyWrites(r, players, uid), ...rallyClosedWrites(r, players));
        }
        else if (a.type === 'JOIN_RALLY') {
            const target = checkRallyTarget(state, await cityTarget(tx, uid, state, r.target, now), now, r.targetToken);
            if (target.uid !== r.targetUid)
                throw Error('MARCH_TARGET_CHANGED');
            (0, rallies_1.enrollRally)(state, r, uid, id, (0, allianceCharters_1.membershipEpoch)(member.member), a.slot, now);
        }
        else if (a.type === 'LEAVE_RALLY') {
            (0, rallies_1.leaveRally)(state, r, id, now);
        }
        else {
            if (id !== r.captain || !['LEADER', 'OFFICER'].includes(member.member.role))
                throw Error('RALLY_STAFF_REQUIRED');
            if (r.phase !== 'ASSEMBLY')
                throw Error('RALLY_ASSEMBLY_CLOSED');
            const players = await rallyPlayers(tx, r, uid, state, now);
            if (a.type === 'CANCEL_RALLY')
                (0, rallies_1.closeAssembly)(r, players, now, false);
            else if (a.type === 'LAUNCH_RALLY') {
                const target = checkRallyTarget(state, await cityTarget(tx, uid, state, r.target, now), now, r.targetToken);
                if (target.uid !== r.targetUid)
                    throw Error('MARCH_TARGET_CHANGED');
                for (const s of players.values()) {
                    const b = (0, rallies_1.targetBlockers)(s, target.state, now, target.protected);
                    if (b.length)
                        throw Error(b[0]);
                }
                (0, rallies_1.departRally)(r, players, target.state, now);
                target.state.revision++;
                (0, integrity_1.assertPlayerIntegrity)(target.state);
                other = { uid: target.uid, state: target.state };
                writes.push({ ref: stateRef(target.uid), value: target.state });
            }
            else
                throw Error('RALLY_INVALID_ACTION');
            writes.push(...rallyWrites(r, players, uid));
        }
    }
    (0, engine_2.recordTreasury)(state, prior, op, a.type, r.id, Math.max(now, state.production.atMs));
    state.revision = revision + 1;
    (0, integrity_1.assertPlayerIntegrity)(state);
    (0, rallies_1.checkRallyRecord)(r, r.tag);
    writes.push({ ref: read.ref, value: r }, rallyGroupWrite(r));
    return { state, writes, view: { type: a.type, rally: (0, rallies_1.rallyView)(r, id, now), ...(boost ? { boost } : {}) }, other };
}
// v0.5.61 duties lacked a private queue. Repair once on a real authenticated sync,
// after checking the canonical state and ownership. New duties already carry the marker.
async function repairLegacyRallyDeadline(tx, uid, s) {
    const t = s.rallyDuty;
    if (!t || t.deadlineVersion === 1)
        return null;
    await verifyRallyHome(tx, uid, s);
    let expected;
    if (t.returnAtMs !== null)
        expected = (0, rallyDeadlines_1.rallyReturnDeadline)(uid, t);
    else {
        const { r } = await readRally(tx, t.tag);
        if (!r || r.id !== t.id || r.phase === 'CLOSED')
            throw Error('RALLY_PAIR_INTEGRITY');
        if (t.role === 'MEMBER') {
            const entry = r.entries[allianceIdentity(uid)];
            if (!entry || entry.uid !== uid)
                throw Error('RALLY_PAIR_INTEGRITY');
            (0, rallies_1.verifyRallyMember)(s, r, entry);
        }
        else {
            if (r.targetUid !== uid)
                throw Error('RALLY_PAIR_INTEGRITY');
            (0, rallies_1.verifyRallyDefender)(r, s);
        }
        expected = (0, rallyDeadlines_1.rallyGroupDeadline)(r);
        if (!expected)
            throw Error('RALLY_DEADLINE_INTEGRITY');
    }
    const ref = rallyDeadlineRef(expected.id), doc = await tx.get(ref);
    let write = { ref, value: expected };
    if (doc.exists) {
        try {
            (0, rallyDeadlines_1.verifyRallyDeadline)((0, rallyDeadlines_1.checkRallyDeadline)(doc.data(), expected.id, expected.realm), expected);
            write = null;
        }
        catch { /* canonical validated task can be repaired */ }
    }
    t.deadlineVersion = 1;
    s.revision++;
    (0, integrity_1.assertPlayerIntegrity)(s);
    return write;
}
async function automaticRallyPlan(tx, uid, initial, now, override) {
    const t = initial.rallyDuty;
    if (!t || t.returnAtMs !== null || t.arriveAtMs !== null && now < t.arriveAtMs)
        return null;
    const state = structuredClone(initial), { ref, r } = await readRally(tx, t.tag);
    if (!r || r.id !== t.id || r.phase === 'CLOSED')
        throw Error('RALLY_PAIR_INTEGRITY');
    if (r.phase === 'ASSEMBLY' && now < r.expiresAtMs)
        return null;
    if (t.role === 'MEMBER' && !r.entries[allianceIdentity(uid)] || t.role === 'DEFENDER' && r.targetUid !== uid)
        throw Error('RALLY_PAIR_INTEGRITY');
    const players = await rallyPlayers(tx, r, uid, state, now), writes = [];
    if (r.phase === 'ASSEMBLY')
        (0, rallies_1.closeAssembly)(r, players, now, true);
    else {
        const ddoc = r.targetUid === uid ? null : await readPlayerDoc(tx, stateRef(r.targetUid));
        if (ddoc && requiresSync(ddoc))
            throw Error('RALLY_PAIR_INTEGRITY');
        const d = ddoc ? structuredClone(readPlayer(ddoc, now)) : state;
        await verifyRallyHome(tx, r.targetUid, d);
        const support = await closeDefensiveSupports(tx, r.targetUid, d, r.id, 'RALLY', r.arriveAtMs, now, (0, rallies_1.rallyTotals)(r).score, r.defenseScore, false, override, { attackers: Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile })), defender: { score: r.defenseScore, profile: r.defenseProfile } });
        writes.push(...support.writes);
        (0, rallies_1.settleRally)(r, players, d, now, support.score, support.match);
        if (ddoc) {
            d.revision++;
            (0, integrity_1.assertPlayerIntegrity)(d);
            writes.push({ ref: stateRef(r.targetUid), value: d });
        }
    }
    writes.push(...rallyWrites(r, players, uid));
    state.revision++;
    (0, integrity_1.assertPlayerIntegrity)(state);
    (0, rallies_1.checkRallyRecord)(r, r.tag);
    writes.push({ ref, value: r }, rallyGroupWrite(r), ...rallyClosedWrites(r, players));
    return { state, writes };
}
exports.getAllianceRally = playerCall('getAllianceRally', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const doc = await readPlayerDoc(tx, stateRef(uid));
            if (requiresSync(doc))
                throw Error('RALLY_SYNC_REQUIRED');
            const now = Date.now(), old = readPlayer(doc, now), s = (0, engine_1.settle)(old, now), member = await charterMembership(tx, uid), id = allianceIdentity(uid), r = member ? (await readRally(tx, member.tag)).r : null;
            const target = r && r.phase === 'ASSEMBLY' && !r.entries[id] ? await cityTarget(tx, uid, s, r.target, now) : null;
            const joinOptions = r && r.phase === 'ASSEMBLY' && !r.entries[id] ? [1, 2, 3].map(slot => { const q = (0, rallies_1.rallyQuote)(s, r.target, slot, now, r), b = [...q.blockers, ...(0, rallies_1.targetBlockers)(s, target?.state ?? null, now, target?.protected ?? false)]; if (!target || target.token !== r.targetToken || target.uid !== r.targetUid)
                b.push('MARCH_TARGET_CHANGED'); return { ...q, eligible: b.length === 0, blockers: [...new Set(b)] }; }) : [];
            return { serverTimeMs: now, playerRevision: old.revision, rally: (0, rallies_1.rallyView)(r, id, now), personal: (0, rallies_1.rallyPersonalView)(s, now), joinOptions };
        });
    }
    catch (e) {
        return rethrow(e);
    }
});
// A bounded backend worker, deliberately not exported as an onCall or onRequest endpoint.
// Production scheduling/deployment is a later integration step, with the same demo guard today.
async function runCityDeadlineBatch(realm, limit = marchDeadlines_1.MARCH_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > marchDeadlines_1.MARCH_DEADLINE_BATCH)
        throw Error('MARCH_DEADLINE_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now();
    const [active, delayed] = await Promise.all([
        realmDoc(realm).collection('cityMarchDeadlines').orderBy('dueAtMs').limit(limit).get(),
        realmDoc(realm).collection('cityMarchDeadlineRetries').orderBy('runAtMs').limit(limit).get()
    ]);
    const time = (v) => typeof v === 'number' && Number.isSafeInteger(v) ? v : -1;
    const page = [...active.docs.map(item => ({ item, retry: false, at: time(item.data()?.dueAtMs) })), ...delayed.docs.map(item => ({ item, retry: true, at: time(item.data()?.runAtMs) }))]
        .filter(x => x.at <= now).sort((a, b) => a.at - b.at || Number(a.retry) - Number(b.retry) || a.item.id.localeCompare(b.item.id)).slice(0, limit);
    const result = { examined: 0, arrivals: 0, returns: 0, skipped: 0, failed: 0, deferred: 0, quarantined: 0 };
    for (const { item, retry } of page) {
        const original = item.data();
        result.examined++;
        try {
            const code = await db.runTransaction(tx => realmScope.run(realm, async () => {
                const activeRef = deadlineRef(item.id), retryRef = cityDeadlineRetryRef(item.id), ref = retry ? retryRef : activeRef;
                const doc = await tx.get(ref);
                if (!doc.exists)
                    return 'skipped';
                if (retry && (await tx.get(activeRef)).exists) {
                    tx.delete(retryRef);
                    return 'skipped';
                }
                const delayedTask = retry ? (0, marchDeadlines_1.checkMarchRetry)(doc.data(), item.id, realm) : null;
                const t = delayedTask?.task ?? (0, marchDeadlines_1.checkMarchDeadline)(doc.data(), item.id, realm);
                if (t.dueAtMs > now || delayedTask && delayedTask.runAtMs > now)
                    return 'skipped';
                const r = (0, cityMarch_1.checkMarchRecord)((await tx.get(marchRef(t.id))).data(), t.id);
                (0, marchDeadlines_1.verifyMarchDeadline)(t, r);
                const raw = await readPlayerDoc(tx, stateRef(t.attackerUid));
                if (requiresSync(raw))
                    throw Error('MARCH_PAIR_INTEGRITY');
                // A completed return can have been settled on an ordinary request before the worker.
                // Once the player legitimately changes kingdoms, there can be no old active duty.
                if (t.phase === 'RETURN' && (0, kingdoms_1.residenceId)(raw.data()) !== realm) {
                    tx.delete(activeRef);
                    tx.delete(retryRef);
                    return 'returns';
                }
                const state = structuredClone(readPlayer(raw, now));
                if (t.phase === 'ARRIVAL') {
                    const pair = await marchPair(tx, t.attackerUid, state, now, t.id);
                    const x = (0, cityMarch_1.cityDuty)(pair.a, t.id), y = (0, cityMarch_1.cityDuty)(pair.b, t.id), support = await closeDefensiveSupports(tx, r.defenderUid, pair.b, t.id, 'CITY', r.arriveAtMs, now, x.score, y.score, false, undefined, { attackers: [{ score: x.score, profile: x.profile }], defender: { score: y.score, profile: y.profile } });
                    (0, cityMarch_1.finishMarch)(pair.a, pair.b, now, false, t.id, support.score, support.match);
                    state.revision++;
                    pair.other.revision++;
                    (0, integrity_1.assertPlayerIntegrity)(state);
                    (0, integrity_1.assertPlayerIntegrity)(pair.other);
                    const closed = { ...r, resolution: 'BATTLE', closedAtMs: r.arriveAtMs };
                    tx.set(marchRef(r.id), closed);
                    writePlayer(tx, stateRef(t.attackerUid), state);
                    writePlayer(tx, stateRef(pair.otherUid), pair.other);
                    commitMarchWrite(tx, deadlineWrite(closed, now));
                    for (const w of support.writes)
                        commitMarchWrite(tx, w);
                    return 'arrivals';
                }
                const duty = (0, cityMarch_1.cityDuty)(state, t.id);
                if (duty) {
                    if (duty.role !== 'ATTACKER' || duty.returnAtMs !== t.dueAtMs)
                        throw Error('MARCH_DEADLINE_INTEGRITY');
                    if (!(0, cityMarch_1.returnMarch)(state, now))
                        throw Error('MARCH_DEADLINE_INTEGRITY');
                    state.revision++;
                    (0, integrity_1.assertPlayerIntegrity)(state);
                    writePlayer(tx, stateRef(t.attackerUid), state);
                }
                tx.delete(activeRef);
                tx.delete(retryRef);
                return 'returns';
            }));
            result[code]++;
        }
        catch (e) {
            result.failed++;
            const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN_ERROR';
            console.error('MARCH_DEADLINE_RETRY', item.id, reason);
            try {
                const kind = await db.runTransaction(tx => realmScope.run(realm, async () => {
                    const a = deadlineRef(item.id), r = cityDeadlineRetryRef(item.id), ref = retry ? r : a, doc = await tx.get(ref);
                    if (!doc.exists || JSON.stringify(doc.data()) !== JSON.stringify(original))
                        return null;
                    if (retry && (await tx.get(a)).exists) {
                        tx.delete(r);
                        return null;
                    }
                    let task, attempts = 0;
                    try {
                        if (retry) {
                            const previous = (0, marchDeadlines_1.checkMarchRetry)(doc.data(), item.id, realm);
                            task = previous.task;
                            attempts = previous.attempts;
                        }
                        else
                            task = (0, marchDeadlines_1.checkMarchDeadline)(doc.data(), item.id, realm);
                    }
                    catch {
                        tx.set(realmRef().collection('cityMarchDeadlineFailures').doc((retry ? 'retry-' : 'active-') + item.id), { task: doc.data(), failedAtMs: now, reason });
                        tx.delete(ref);
                        return 'quarantined';
                    }
                    tx.set(r, (0, marchDeadlines_1.retryMarchDeadline)(task, attempts, now));
                    if (!retry)
                        tx.delete(a);
                    return 'deferred';
                }));
                if (kind)
                    result[kind]++;
            }
            catch (error) {
                console.error('MARCH_DEADLINE_BACKOFF_FAILED', item.id, error instanceof Error ? error.message.slice(0, 160) : 'UNKNOWN_ERROR');
            }
        }
    }
    return result;
}
exports.internalCityMaintenance = { runCityDeadlineBatch };
// Same realm and transaction guards as every interactive military operation.
// No callable endpoint or scheduler is activated in the preview project.
async function runRallyDeadlineBatch(realm, limit = rallyDeadlines_1.RALLY_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > rallyDeadlines_1.RALLY_DEADLINE_BATCH)
        throw Error('RALLY_DEADLINE_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now();
    const page = await realmDoc(realm).collection('rallyDeadlines').orderBy('runAtMs').limit(limit).get();
    const result = { examined: 0, assemblies: 0, arrivals: 0, returns: 0, skipped: 0, failed: 0, deferred: 0, quarantined: 0 };
    for (const item of page.docs) {
        const original = item.data();
        if (typeof original?.runAtMs === 'number' && original.runAtMs > now)
            break;
        result.examined++;
        try {
            const code = await db.runTransaction(tx => realmScope.run(realm, async () => {
                const ref = rallyDeadlineRef(item.id), doc = await tx.get(ref);
                if (!doc.exists)
                    return 'skipped';
                const t = (0, rallyDeadlines_1.checkRallyDeadline)(doc.data(), item.id, realm);
                if (t.runAtMs > now || t.dueAtMs > now)
                    return 'skipped';
                if (t.phase === 'RETURN') {
                    const raw = await readPlayerDoc(tx, stateRef(t.uid));
                    if (requiresSync(raw))
                        throw Error('RALLY_PAIR_INTEGRITY');
                    if ((0, kingdoms_1.residenceId)(raw.data()) !== realm) {
                        if (raw.data()?.rallyDuty?.id === t.rallyId)
                            throw Error('RALLY_DEADLINE_INTEGRITY');
                        tx.delete(ref);
                        return 'returns';
                    }
                    const state = structuredClone(readPlayer(raw, now)), duty = state.rallyDuty;
                    if (duty?.id === t.rallyId) {
                        (0, rallyDeadlines_1.verifyRallyDeadline)(t, (0, rallyDeadlines_1.rallyReturnDeadline)(t.uid, duty));
                        await verifyRallyHome(tx, t.uid, state);
                        if (!(0, rallies_1.returnRally)(state, now))
                            throw Error('RALLY_DEADLINE_INTEGRITY');
                        state.revision++;
                        (0, integrity_1.assertPlayerIntegrity)(state);
                        writePlayer(tx, stateRef(t.uid), state);
                    }
                    // Sync may already have released this reservation, or the player may have a different rally.
                    tx.delete(ref);
                    return 'returns';
                }
                const { r } = await readRally(tx, t.tag);
                if (!r)
                    throw Error('RALLY_DEADLINE_INTEGRITY');
                (0, rallyDeadlines_1.verifyRallyDeadline)(t, (0, rallyDeadlines_1.rallyGroupDeadline)(r));
                const uid = r.entries[r.captain].uid, raw = await readPlayerDoc(tx, stateRef(uid));
                if (requiresSync(raw))
                    throw Error('RALLY_PAIR_INTEGRITY');
                const state = structuredClone(readPlayer(raw, now));
                if (state.rallyDuty?.id !== r.id)
                    throw Error('RALLY_PAIR_INTEGRITY');
                const plan = await automaticRallyPlan(tx, uid, state, now);
                if (!plan)
                    throw Error('RALLY_DEADLINE_INTEGRITY');
                writePlayer(tx, stateRef(uid), plan.state);
                for (const w of plan.writes)
                    commitMarchWrite(tx, w);
                return t.phase === 'ASSEMBLY' ? 'assemblies' : 'arrivals';
            }));
            result[code]++;
        }
        catch (e) {
            result.failed++;
            const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN_ERROR';
            console.error('RALLY_DEADLINE_RETRY', item.id, reason);
            // Defer only the same failed job. A new acceleration or settlement wins the race.
            try {
                const kind = await db.runTransaction(tx => realmScope.run(realm, async () => {
                    const ref = rallyDeadlineRef(item.id), doc = await tx.get(ref);
                    if (!doc.exists || JSON.stringify(doc.data()) !== JSON.stringify(original))
                        return null;
                    let t;
                    try {
                        t = (0, rallyDeadlines_1.checkRallyDeadline)(doc.data(), item.id, realm);
                    }
                    catch {
                        tx.set(realmRef().collection('rallyDeadlineFailures').doc(item.id), { task: doc.data(), failedAtMs: now, reason });
                        tx.delete(ref);
                        return 'quarantined';
                    }
                    tx.set(ref, (0, rallyDeadlines_1.retryRallyDeadline)(t, now));
                    return 'deferred';
                }));
                if (kind)
                    result[kind]++;
            }
            catch (retry) {
                console.error('RALLY_DEADLINE_BACKOFF_FAILED', item.id, retry instanceof Error ? retry.message : 'UNKNOWN_ERROR');
            }
        }
    }
    return result;
}
function checkSupportReturnTask(raw, id, realm) {
    if (!(0, integrity_1.exactFields)(raw, ['id', 'realm', 'uid', 'dueAtMs', 'runAtMs', 'attempts', ...(raw?.phase !== undefined ? ['phase'] : [])]))
        throw Error('SUPPORT_DEADLINE_INTEGRITY');
    const t = raw;
    if (t.phase !== undefined && t.phase !== 'STATION' || t.id !== id || !/^[a-f0-9]{64}$/.test(id) || t.realm !== realm || typeof t.uid !== 'string' || !t.uid || t.uid.length > 128 || t.uid.includes('/') || !Number.isSafeInteger(t.dueAtMs) || t.dueAtMs < 0 || !Number.isSafeInteger(t.runAtMs) || t.runAtMs < t.dueAtMs || !Number.isSafeInteger(t.attempts) || t.attempts < 0 || t.attempts > 10 || t.attempts === 0 && t.runAtMs !== t.dueAtMs)
        throw Error('SUPPORT_DEADLINE_INTEGRITY');
    return t;
}
async function runSupportReturnBatch(realm, limit = marchDeadlines_1.MARCH_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > marchDeadlines_1.MARCH_DEADLINE_BATCH)
        throw Error('SUPPORT_DEADLINE_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now(), page = await realmDoc(realm).collection('reinforcementReturns').orderBy('runAtMs').limit(limit).get(), result = { examined: 0, returns: 0, stationTransitions: 0, skipped: 0, failed: 0, deferred: 0, quarantined: 0 };
    for (const item of page.docs) {
        const original = item.data();
        if (typeof original?.runAtMs === 'number' && original.runAtMs > now)
            break;
        result.examined++;
        try {
            const code = await db.runTransaction(tx => realmScope.run(realm, async () => {
                const ref = supportReturnRef(item.id), doc = await tx.get(ref);
                if (!doc.exists)
                    return 'skipped';
                const task = checkSupportReturnTask(doc.data(), item.id, realm);
                if (task.runAtMs > now || task.dueAtMs > now)
                    return 'skipped';
                const r = await readSupport(tx, item.id);
                if (r.senderUid !== task.uid || (task.phase === 'STATION' ? r.duty.kind !== 'STANDING' || r.duty.returnAtMs !== null || r.duty.stationUntilMs !== task.dueAtMs : r.duty.returnAtMs !== task.dueAtMs))
                    throw Error('SUPPORT_DEADLINE_INTEGRITY');
                const raw = await readPlayerDoc(tx, stateRef(r.senderUid));
                if (requiresSync(raw))
                    throw Error('SUPPORT_PAIR_INTEGRITY');
                if ((0, kingdoms_1.residenceId)(raw.data()) !== realm) {
                    if (raw.data()?.supportDuty?.id === item.id)
                        throw Error('SUPPORT_DEADLINE_INTEGRITY');
                    tx.delete(ref);
                    return 'returns';
                }
                const source = structuredClone(readPlayer(raw, now)), t = source.supportDuty;
                if (task.phase === 'STATION') {
                    if (t?.id !== item.id)
                        throw Error('SUPPORT_DEADLINE_INTEGRITY');
                    const originalRevision = source.revision, writes = await automaticSupportDefensePlan(tx, r.senderUid, source, now);
                    if (!writes)
                        throw Error('SUPPORT_DEADLINE_INTEGRITY');
                    for (const w of writes)
                        commitMarchWrite(tx, w);
                    if (source.revision !== originalRevision) {
                        (0, integrity_1.assertPlayerIntegrity)(source);
                        writePlayer(tx, stateRef(r.senderUid), source);
                    }
                    return source.supportDuty?.id === item.id && source.supportDuty.returnAtMs === null ? 'skipped' : 'stationTransitions';
                }
                if (t?.id === item.id) {
                    (0, reinforcements_1.verifySupportReturn)(r, source);
                    await verifyRallyHome(tx, r.senderUid, source);
                    if (!(0, reinforcements_1.returnSupport)(source, now))
                        throw Error('SUPPORT_DEADLINE_INTEGRITY');
                    source.revision++;
                    (0, integrity_1.assertPlayerIntegrity)(source);
                    writePlayer(tx, stateRef(r.senderUid), source);
                }
                tx.delete(ref);
                return 'returns';
            }));
            result[code]++;
        }
        catch (e) {
            result.failed++;
            const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN';
            console.error('SUPPORT_DEADLINE_RETRY', item.id, reason);
            try {
                const kind = await db.runTransaction(tx => realmScope.run(realm, async () => {
                    const ref = supportReturnRef(item.id), doc = await tx.get(ref);
                    if (!doc.exists || JSON.stringify(doc.data()) !== JSON.stringify(original))
                        return null;
                    let t;
                    try {
                        t = checkSupportReturnTask(doc.data(), item.id, realm);
                    }
                    catch {
                        tx.set(realmRef().collection('reinforcementReturnFailures').doc(item.id), { task: doc.data(), failedAtMs: now, reason });
                        tx.delete(ref);
                        return 'quarantined';
                    }
                    const attempts = Math.min(10, t.attempts + 1);
                    tx.set(ref, { ...t, attempts, runAtMs: Math.max(now, t.dueAtMs) + Math.min(900000, 30000 * 2 ** (attempts - 1)) });
                    return 'deferred';
                }));
                if (kind)
                    result[kind]++;
            }
            catch (retry) {
                console.error('SUPPORT_DEADLINE_BACKOFF_FAILED', item.id, retry instanceof Error ? retry.message : 'UNKNOWN_ERROR');
            }
        }
    }
    return result;
}
async function runWarDeadlineBatch(realm, limit = marchDeadlines_1.MARCH_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > Math.min(marchDeadlines_1.MARCH_DEADLINE_BATCH, rallyDeadlines_1.RALLY_DEADLINE_BATCH))
        throw Error('MARCH_DEADLINE_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const city = await runCityDeadlineBatch(realm, limit), rally = await runRallyDeadlineBatch(realm, limit);
    const support = await runSupportReturnBatch(realm, limit);
    return { city, rally, support };
}
exports.internalWarMaintenance = { runRallyDeadlineBatch, runWarDeadlineBatch, runSupportReturnBatch };
// All realm work is generated by accepted game operations, never a client-provided task.
function worldDeadlineRef(id) { return realmRef().collection('worldDeadlines').doc(id); }
function worldDeadlineWrite(t) { return { ref: worldDeadlineRef(t.id), value: t }; }
function wildPending(s, now) { return s.wildlife?.active?.autoVersion === 1 && s.wildlife.active.readyAtMs <= now; }
async function automaticWildPlan(tx, uid, source, now) {
    const trip = source.wildlife?.active;
    if (!trip || trip.autoVersion !== 1 || now < trip.readyAtMs)
        return null;
    const state = structuredClone(source), ref = wildRef(trip), taskId = (0, worldDeadlines_1.worldDeadlineKey)(currentRealm(), 'WILD', trip, trip.id, uid), taskRef = worldDeadlineRef(taskId);
    const [leaseDoc, task, home] = await Promise.all([tx.get(ref), tx.get(taskRef), tx.get(cityCell(state.home))]);
    (0, worldSector_1.checkHomeCell)(state.home, home.data());
    if (task.exists) {
        const t = (0, worldDeadlines_1.checkWorldDeadline)(task.data(), taskId, currentRealm());
        if (t.dueAtMs !== trip.readyAtMs)
            throw Error('WORLD_DEADLINE_INTEGRITY');
    }
    const result = (0, wildlife_1.resolveWild)(state, { x: trip.x, y: trip.y }, (0, wildlife_1.checkWildLease)(leaseDoc.data(), trip), allianceIdentity(uid), trip.id, now, false);
    if (!result.changed || !result.reward)
        throw Error('WORLD_DEADLINE_INTEGRITY');
    const before = { ...state.resources };
    const reward = (0, engine_3.grantBoundedResources)(state, result.reward);
    (0, wildlife_1.recordWildReward)(state, reward);
    (0, engine_2.recordTreasury)(state, before, trip.id, 'COMPLETE_WILD_AUTO', (0, world_1.tileKey)(trip.x, trip.y), Math.max(now, state.production.atMs));
    state.revision++;
    (0, integrity_1.assertPlayerIntegrity)(state);
    return { state, reward, writes: [{ ref, value: result.lease }, { ref: taskRef, value: null }] };
}
async function readDeadlineContest(tx, t) {
    const current = (0, landContests_1.checkContest)((await tx.get(contestRef(t))).data(), t);
    if (current?.id === t.eventId) {
        if (current.endsAtMs !== t.dueAtMs)
            throw Error('WORLD_DEADLINE_INTEGRITY');
        return current;
    }
    const archived = (0, landContests_1.checkContest)((await tx.get(realmRef().collection('landContestArchive').doc(t.eventId))).data(), t);
    if (!archived || archived.id !== t.eventId || archived.endsAtMs !== t.dueAtMs || archived.resolvedAtMs === null)
        throw Error('WORLD_DEADLINE_INTEGRITY');
    return archived;
}
async function processWorldDeadline(tx, t, now) {
    const ref = worldDeadlineRef(t.id);
    if (t.kind === 'CONTEST') {
        const contest = await readDeadlineContest(tx, t);
        if (contest.resolvedAtMs !== null) {
            tx.delete(ref);
            return 'skipped';
        }
        const cx = Math.floor(t.x / 32), cy = Math.floor(t.y / 32), [land, index] = await Promise.all([readLand(tx, cx, cy), readContestIndex(tx, cx, cy)]);
        const { challenger, holder } = await activeContestContext(tx, contest, land.board.plots[(0, world_1.tileKey)(t.x, t.y)] ?? null);
        const result = await contestSettlementWrites(tx, contest, challenger, holder, land, index, now);
        for (const w of result.writes)
            commitMarchWrite(tx, w);
        tx.set(contestRef(t), result.contest);
        return 'contests';
    }
    const uid = t.uid, raw = await readPlayerDoc(tx, stateRef(uid));
    if (requiresSync(raw))
        throw Error('WORLD_DEADLINE_INTEGRITY');
    const actualRealm = (0, kingdoms_1.residenceId)(raw.data()), actor = allianceIdentity(uid);
    if (t.kind === 'WILD') {
        const trip = raw.data()?.wildlife?.active, lease = (0, wildlife_1.checkWildLease)((await tx.get(wildRef(t))).data(), t);
        if (trip?.id !== t.eventId || trip.realm !== t.realm) {
            // A stale job can never award or clear another encounter.
            if (lease.owner === actor && lease.operation === t.eventId)
                throw Error('WORLD_DEADLINE_INTEGRITY');
            tx.delete(ref);
            return 'skipped';
        }
        if (actualRealm !== t.realm || trip.x !== t.x || trip.y !== t.y || trip.autoVersion !== 1 || trip.readyAtMs !== t.dueAtMs)
            throw Error('WORLD_DEADLINE_INTEGRITY');
        const result = await automaticWildPlan(tx, uid, readPlayer(raw, now), now);
        if (!result)
            throw Error('WORLD_DEADLINE_INTEGRITY');
        for (const w of result.writes)
            commitMarchWrite(tx, w);
        writePlayer(tx, stateRef(uid), result.state);
        return 'wildlife';
    }
    const contest = await readDeadlineContest(tx, t), entry = contest.entries[actor], d = raw.data()?.landDuty;
    if (!entry)
        throw Error('WORLD_DEADLINE_INTEGRITY');
    if (d?.id !== t.eventId) {
        tx.delete(ref);
        return 'skipped';
    }
    if (actualRealm !== t.realm)
        throw Error('WORLD_DEADLINE_INTEGRITY');
    const state = structuredClone(readPlayer(raw, now)), duty = state.landDuty;
    if (duty.x !== t.x || duty.y !== t.y || duty.realm !== t.realm || duty.endsAtMs !== t.dueAtMs || duty.side !== entry.side || duty.score !== entry.score || duty.startedAtMs !== entry.atMs || Object.values(duty.units).reduce((n, v) => n + v, 0) !== entry.units || duty.tag !== (entry.side === 'CHALLENGER' ? contest.challenger : contest.holder))
        throw Error('WORLD_DEADLINE_INTEGRITY');
    if (!(0, landContests_2.expireDuty)(state, now))
        throw Error('WORLD_DEADLINE_INTEGRITY');
    state.revision++;
    (0, integrity_1.assertPlayerIntegrity)(state);
    writePlayer(tx, stateRef(uid), state);
    tx.delete(ref);
    return 'returns';
}
async function runWorldDeadlineBatch(realm, limit = worldDeadlines_1.WORLD_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > worldDeadlines_1.WORLD_DEADLINE_BATCH)
        throw Error('WORLD_DEADLINE_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now(), page = await realmDoc(realm).collection('worldDeadlines').orderBy('runAtMs').limit(limit).get();
    const result = { examined: 0, wildlife: 0, contests: 0, returns: 0, skipped: 0, failed: 0, deferred: 0, quarantined: 0 };
    for (const item of page.docs) {
        const original = item.data();
        if (typeof original?.runAtMs === 'number' && original.runAtMs > now)
            break;
        result.examined++;
        try {
            const outcome = await db.runTransaction(tx => realmScope.run(realm, async () => {
                const doc = await tx.get(worldDeadlineRef(item.id));
                if (!doc.exists)
                    return 'skipped';
                const task = (0, worldDeadlines_1.checkWorldDeadline)(doc.data(), item.id, realm);
                if (task.runAtMs > now || task.dueAtMs > now)
                    return 'skipped';
                return processWorldDeadline(tx, task, now);
            }));
            result[outcome]++;
        }
        catch (e) {
            result.failed++;
            const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN';
            console.error('WORLD_DEADLINE_RETRY', item.id, reason);
            try {
                const kind = await db.runTransaction(tx => realmScope.run(realm, async () => {
                    const ref = worldDeadlineRef(item.id), doc = await tx.get(ref);
                    if (!doc.exists || JSON.stringify(doc.data()) !== JSON.stringify(original))
                        return null;
                    let task;
                    try {
                        task = (0, worldDeadlines_1.checkWorldDeadline)(doc.data(), item.id, realm);
                    }
                    catch {
                        tx.set(realmRef().collection('worldDeadlineFailures').doc(item.id), { task: doc.data(), failedAtMs: now, reason });
                        tx.delete(ref);
                        return 'quarantined';
                    }
                    tx.set(ref, (0, worldDeadlines_1.retryWorldDeadline)(task, now));
                    return 'deferred';
                }));
                if (kind)
                    result[kind]++;
            }
            catch (e) {
                console.error('WORLD_DEADLINE_BACKOFF_FAILED', item.id, e instanceof Error ? e.message : 'UNKNOWN');
            }
        }
    }
    return result;
}
async function runVisibleRouteCleanup(realm, limit = worldTraffic_1.TRAFFIC_RULES.cleanupBatch) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > worldTraffic_1.TRAFFIC_RULES.cleanupBatch)
        throw Error('WORLD_TRAFFIC_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now(), queue = trafficQueue(realm), page = await queue.orderBy(firestore_1.FieldPath.documentId()).limit(limit).get();
    const result = { visualExamined: 0, visualCleaned: 0, visualFailed: 0 };
    for (const item of page.docs) {
        if (item.id > (0, worldTraffic_1.trafficAfter)(now))
            break;
        result.visualExamined++;
        try {
            const done = await db.runTransaction(async (tx) => {
                const ref = queue.doc(item.id), doc = await tx.get(ref);
                if (!doc.exists)
                    return false;
                const r = (0, worldTraffic_1.readRoute)(doc.data(), realm, item.id, true);
                if (!r) {
                    tx.delete(ref);
                    return true;
                } // disposable malformed queue, never player state
                if (r.endMs > now)
                    return false;
                const refs = (0, worldTraffic_1.routeSectors)(r).map(p => trafficCells(realm, p.x, p.y).doc((0, worldTraffic_1.cleanupKey)(r)));
                const rows = await Promise.all(refs.map(p => tx.get(p)));
                for (let i = 0; i < refs.length; i++) {
                    const current = (0, worldTraffic_1.readRoute)(rows[i].data(), realm, (0, worldTraffic_1.cleanupKey)(r), true);
                    if (current && (0, worldTraffic_1.sameRoute)(current, r))
                        tx.delete(refs[i]);
                }
                tx.delete(ref);
                return true;
            });
            if (done)
                result.visualCleaned++;
        }
        catch (e) {
            result.visualFailed++;
            console.error('WORLD_TRAFFIC_CLEANUP_FAILED', item.id);
        }
    }
    return result;
}
exports.internalWorldMaintenance = { runWorldDeadlineBatch, runVisibleRouteCleanup };
// A player with due jobs is settled from its stored state without the player's presence.
// Read all required state and contribution records before writes; one transaction per account.
async function runPersonalDeadlineBatch(realm, limit = personalDeadlines_1.PERSONAL_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > personalDeadlines_1.PERSONAL_DEADLINE_BATCH)
        throw Error('PERSONAL_DEADLINE_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now(), page = await realmDoc(realm).collection('personalDeadlines').orderBy('runAtMs').limit(limit).get();
    const counts = { examined: 0, settled: 0, completedJobs: 0, rebased: 0, skipped: 0, failed: 0, deferred: 0, quarantined: 0 };
    for (const row of page.docs) {
        const original = row.data();
        if (typeof original?.runAtMs === 'number' && original.runAtMs > now)
            break;
        counts.examined++;
        try {
            const outcome = await db.runTransaction(tx => realmScope.run(realm, async () => {
                const ref = personalDeadlineRef(realm, row.id), doc = await tx.get(ref);
                if (!doc.exists)
                    return { kind: 'skipped', jobs: 0 };
                const t = (0, personalDeadlines_1.checkPersonalDeadline)(doc.data(), row.id, realm);
                if (t.runAtMs > now)
                    return { kind: 'skipped', jobs: 0 };
                const p = stateRef(t.uid), [raw, r, m] = await Promise.all([readPlayerDoc(tx, p), tx.get(realmRef()), tx.get(memberRef(t.uid))]);
                if (!raw.exists || (0, kingdoms_1.residenceId)(raw.data()) !== realm) {
                    tx.delete(ref);
                    return { kind: 'skipped', jobs: 0 };
                }
                if (requiresSync(raw))
                    throw Error('PERSONAL_DEADLINE_SYNC_REQUIRED');
                const old = readPlayer(raw, now), expected = (0, personalDeadlines_1.personalDeadline)(t.uid, realm, old);
                if (!expected) {
                    tx.delete(ref);
                    return { kind: 'skipped', jobs: 0 };
                }
                if (!(0, personalDeadlines_1.samePersonalDeadline)(t, expected)) {
                    tx.set(ref, expected);
                    return { kind: 'rebased', jobs: 0 };
                }
                const state = (0, integrity_1.assertPlayerIntegrity)((0, engine_1.settlePersonal)(old, now));
                if (state === old)
                    throw Error('PERSONAL_DEADLINE_INTEGRITY');
                const base = readRealm(r, m), plan = (0, sharedRealm_1.reconcileRealm)(base.ledger, base.member, state);
                await recordEnrolledPalace(tx, t.uid, now, plan, state);
                writePlayer(tx, p, state);
                commitRealm(tx, t.uid, plan);
                return { kind: 'settled', jobs: old.jobs.length - state.jobs.length };
            }));
            counts[outcome.kind]++;
            counts.completedJobs += outcome.jobs;
        }
        catch (e) {
            counts.failed++;
            const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN';
            console.error('PERSONAL_DEADLINE_RETRY', row.id, reason);
            try {
                const kind = await db.runTransaction(tx => realmScope.run(realm, async () => {
                    const ref = personalDeadlineRef(realm, row.id), doc = await tx.get(ref);
                    if (!doc.exists || JSON.stringify(doc.data()) !== JSON.stringify(original))
                        return null;
                    let task;
                    try {
                        task = (0, personalDeadlines_1.checkPersonalDeadline)(doc.data(), row.id, realm);
                    }
                    catch {
                        tx.set(realmRef().collection('personalDeadlineFailures').doc(row.id), { task: doc.data(), failedAtMs: now, reason });
                        tx.delete(ref);
                        return 'quarantined';
                    }
                    tx.set(ref, (0, personalDeadlines_1.retryPersonalDeadline)(task, now));
                    return 'deferred';
                }));
                if (kind)
                    counts[kind]++;
            }
            catch (retry) {
                console.error('PERSONAL_DEADLINE_BACKOFF_FAILED', row.id, retry instanceof Error ? retry.message : 'UNKNOWN');
            }
        }
    }
    return counts;
}
// Explicit bounded maintenance for old demo saves that never receive a new mutation.
// Cursor is a private administrative checkpoint, never exposed as callable input.
async function backfillPersonalDeadlines(after = null, limit = personalDeadlines_1.PERSONAL_DEADLINE_BATCH) {
    workerGuard();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > personalDeadlines_1.PERSONAL_DEADLINE_BATCH || (after !== null && (!after || after.length > 128 || after.includes('/') || /^__.*__$/.test(after))))
        throw Error('PERSONAL_DEADLINE_INVALID_BATCH');
    let query = db.collection('demoPlayers').orderBy(firestore_1.FieldPath.documentId()).limit(limit);
    if (after !== null)
        query = query.startAfter(after);
    const page = await query.get(), now = Date.now(), result = { examined: 0, repaired: 0, unchanged: 0, unsupported: 0, failed: 0, nextAfter: null };
    for (const entry of page.docs) {
        result.examined++;
        try {
            const outcome = await db.runTransaction(async (tx) => {
                const raw = await readPlayerDoc(tx, stateRef(entry.id));
                if (requiresSync(raw))
                    return 'unsupported';
                const realm = (0, kingdoms_1.residenceId)(raw.data());
                return realmScope.run(realm, async () => {
                    const state = readPlayer(raw, now), expected = (0, personalDeadlines_1.personalDeadline)(entry.id, realm, state);
                    const ref = personalDeadlineRef(realm, (0, personalDeadlines_1.personalDeadlineKey)(entry.id)), doc = await tx.get(ref);
                    if (!expected) {
                        if (doc.exists) {
                            tx.delete(ref);
                            return 'repaired';
                        }
                        return 'unchanged';
                    }
                    if (doc.exists) {
                        try {
                            if ((0, personalDeadlines_1.samePersonalDeadline)((0, personalDeadlines_1.checkPersonalDeadline)(doc.data(), expected.id, realm), expected))
                                return 'unchanged';
                        }
                        catch { /* rebuild from verified state */ }
                    }
                    tx.set(ref, expected);
                    return 'repaired';
                });
            });
            result[outcome]++;
        }
        catch (e) {
            result.failed++;
            console.error('PERSONAL_BACKFILL_FAILED', entry.id, e instanceof Error ? e.message : 'UNKNOWN');
        }
    }
    // A failed page should be retried by its caller; never silently advance over an unprocessed account.
    result.nextAfter = result.failed ? after : page.docs.length === limit ? page.docs.at(-1).id : null;
    return result;
}
exports.internalPersonalMaintenance = { runPersonalDeadlineBatch, backfillPersonalDeadlines };
async function runRealmMaintenanceCycle(limit = worldDeadlines_1.WORLD_DEADLINE_BATCH) {
    workerGuard();
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > worldDeadlines_1.WORLD_DEADLINE_BATCH)
        throw Error('WORLD_DEADLINE_INVALID_BATCH');
    const realms = [];
    for (const id of await activeMaintenanceRealms()) {
        const k = { id };
        const failures = [];
        async function attempt(worker, run) {
            try {
                return await run();
            }
            catch (e) {
                const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN';
                failures.push({ worker, reason });
                console.error('REALM_MAINTENANCE_FAILED', k.id, worker, reason);
                return null;
            }
        }
        const governance = await attempt('GOVERNANCE', () => runGovernanceDeadlineBatch(k.id, limit)), war = await attempt('WAR', () => runWarDeadlineBatch(k.id, limit)), world = await attempt('WORLD', () => runWorldDeadlineBatch(k.id, limit)), personal = await attempt('PERSONAL', () => runPersonalDeadlineBatch(k.id, limit));
        realms.push({ realm: k.id, war, world, governance, personal, failures });
    }
    let compensations = null, compensationFailureReason = null;
    try {
        compensations = await pruneCompensations();
    }
    catch (e) {
        compensationFailureReason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN';
        console.error('COMPENSATION_MAINTENANCE_FAILED', compensationFailureReason);
    }
    return { serverTimeMs: Date.now(), realms, compensations, compensationFailureReason };
}
exports.internalRealmMaintenance = { runRealmMaintenanceCycle };
// The forecast is calculated at each committed player mutation, using only accepted work.
function occasionForecastRef(id) { return realmRef().collection('occasionForecasts').doc(id); }
function occasionFinalRef(id) { return realmRef().collection('occasionFinals').doc(id); }
function occasionHistoryRef() { return realmRef().collection('governance').doc('occasionFinalHistory'); }
async function planOccasionForecast(tx, uid, state, now) {
    const e = (0, occasions_1.checkOccasions)(state.activities, 'SHARED')?.active;
    if (!e || now >= e.endAtMs)
        return null;
    const ref = occasionForecastRef(e.id), [doc, archive] = await Promise.all([tx.get(ref), tx.get(occasionFinalRef(e.id))]);
    if (archive.exists)
        throw Error('OCCASION_FORECAST_INTEGRITY');
    const prior = doc.exists ? (0, occasionForecasts_1.checkOccasionForecast)(doc.data(), e.id, currentRealm()) : undefined;
    const future = (0, engine_1.settle)(state, e.endAtMs - 1), projected = (0, occasions_1.checkOccasions)(future.activities, 'SHARED')?.active;
    if (!projected || projected.id !== e.id)
        throw Error('OCCASION_FORECAST_INTEGRITY');
    const identity = (0, node_crypto_1.createHash)('sha256').update(JSON.stringify([currentRealm(), e.id, uid])).digest('hex');
    const result = (0, occasionForecasts_1.updateOccasionForecast)(prior, currentRealm(), e, identity, projected.achieved, now);
    return result.changed ? { ref, value: result.forecast } : null;
}
async function readOccasionForecastView(tx, w, now) {
    const id = (0, occasions_1.windowId)(w), [f, a] = await Promise.all([tx.get(occasionForecastRef(id)), tx.get(occasionFinalRef(id))]);
    return (0, occasionForecasts_1.forecastView)(f.exists ? (0, occasionForecasts_1.checkOccasionForecast)(f.data(), id, currentRealm()) : null, a.exists ? (0, occasionForecasts_1.checkOccasionFinal)(a.data(), id, currentRealm()) : null, now);
}
async function runGovernanceDeadlineBatch(realm, limit = occasionForecasts_1.OCCASION_DEADLINE_BATCH) {
    workerGuard();
    if (!(0, kingdoms_1.validKingdom)(realm) || !Number.isSafeInteger(limit) || limit < 1 || limit > occasionForecasts_1.OCCASION_DEADLINE_BATCH)
        throw Error('OCCASION_FORECAST_INVALID_BATCH');
    await assertWorkerRealm(realm);
    const now = Date.now(), result = { palaceClosed: 0, reignsStarted: 0, reignsExpired: 0, palaceFailed: 0, examined: 0, occasionsClosed: 0, skipped: 0, failed: 0, deferred: 0, quarantined: 0 };
    try {
        const state = await db.runTransaction(tx => realmScope.run(realm, async () => {
            const [p, c] = await Promise.all([tx.get(palaceRef()), tx.get(royalCourtRef())]), prior = p.exists ? p.data() : (0, palace_1.emptyPalace)(), ledger = (0, palace_1.advancePalace)(prior, now);
            const lifecycle = await planRoyalLifecycle(tx, prior, ledger, c, now);
            await archiveClosedPalace(tx, prior, ledger);
            if (ledger !== prior)
                tx.set(palaceRef(), ledger);
            commitRoyalLifecycle(tx, lifecycle);
            return { palaceClosed: Number(ledger !== prior), reignsStarted: Number(lifecycle.started), reignsExpired: Number(lifecycle.expired) };
        }));
        Object.assign(result, state);
    }
    catch (e) {
        result.palaceFailed++;
        console.error('GOVERNANCE_PALACE_FAILED', realm, e instanceof Error ? e.message : 'UNKNOWN');
    }
    const page = await realmDoc(realm).collection('occasionForecasts').orderBy('runAtMs').limit(limit).get();
    for (const item of page.docs) {
        const original = item.data();
        if (typeof original?.runAtMs === 'number' && original.runAtMs > now)
            break;
        result.examined++;
        try {
            const outcome = await db.runTransaction(tx => realmScope.run(realm, async () => {
                const ref = occasionForecastRef(item.id), doc = await tx.get(ref);
                if (!doc.exists)
                    return 'skipped';
                const f = (0, occasionForecasts_1.checkOccasionForecast)(doc.data(), item.id, realm);
                if (now < f.runAtMs || now < f.window.endAtMs)
                    return 'skipped';
                const archive = occasionFinalRef(item.id), historyRef = occasionHistoryRef(), [prior, h] = await Promise.all([tx.get(archive), tx.get(historyRef)]);
                if (prior.exists)
                    throw Error('OCCASION_FORECAST_INTEGRITY');
                const final = (0, occasionForecasts_1.closeOccasionForecast)(f, now), history = (0, occasionForecasts_1.appendOccasionHistory)((0, occasionForecasts_1.checkOccasionHistory)(h.data(), realm), final);
                tx.create(archive, final);
                tx.set(historyRef, history);
                tx.delete(ref);
                return 'occasionsClosed';
            }));
            result[outcome]++;
        }
        catch (e) {
            result.failed++;
            const reason = e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN';
            console.error('OCCASION_FORECAST_RETRY', item.id, reason);
            try {
                const category = await db.runTransaction(tx => realmScope.run(realm, async () => {
                    const ref = occasionForecastRef(item.id), doc = await tx.get(ref);
                    if (!doc.exists || JSON.stringify(doc.data()) !== JSON.stringify(original))
                        return null;
                    let f;
                    try {
                        f = (0, occasionForecasts_1.checkOccasionForecast)(doc.data(), item.id, realm);
                    }
                    catch {
                        tx.set(realmRef().collection('occasionForecastFailures').doc(item.id), { task: doc.data(), failedAtMs: now, reason });
                        tx.delete(ref);
                        return 'quarantined';
                    }
                    tx.set(ref, (0, occasionForecasts_1.retryOccasionForecast)(f, now));
                    return 'deferred';
                }));
                if (category)
                    result[category]++;
            }
            catch (retry) {
                console.error('OCCASION_FORECAST_BACKOFF_FAILED', item.id, retry instanceof Error ? retry.message : 'UNKNOWN');
            }
        }
    }
    return result;
}
exports.internalGovernanceMaintenance = { runGovernanceDeadlineBatch };
// Private system correspondence. The read model never creates game rewards or modifies the city revision.
function mailboxRef(uid) { return stateRef(uid).collection('private').doc('royalDispatches'); }
function mailFailure(e) {
    if (e instanceof Error && e.message === 'MAIL_INVALID_COMMAND')
        throw new https_1.HttpsError('invalid-argument', e.message);
    if (e instanceof Error && e.message === 'MAIL_REVISION_CONFLICT')
        throw new https_1.HttpsError('aborted', e.message);
    if (e instanceof Error && e.message.startsWith('MAIL_'))
        throw new https_1.HttpsError('failed-precondition', e.message);
    return rethrow(e);
}
exports.getRoyalDispatches = playerCall('getRoyalDispatches', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [p, m, h] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(mailboxRef(uid)), tx.get(compensationHistoryRef(uid))]), now = Date.now();
            if (requiresSync(p))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const state = readPlayer(p, now), rows = (0, royalDispatches_1.dispatches)(uid, state, now, (0, compensations_1.checkClaimHistory)(h.data(), uid).receipts);
            return { serverTimeMs: now, playerRevision: state.revision, ...(0, royalDispatches_1.mailView)((0, royalDispatches_1.checkMailbox)(m.data()), rows) };
        });
    }
    catch (e) {
        return mailFailure(e);
    }
});
exports.royalDispatchAction = playerCall('royalDispatchAction', async (request) => {
    const uid = guard(request.auth), d = object(request.data, ['id', 'status', 'revision']);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [p, m, h] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(mailboxRef(uid)), tx.get(compensationHistoryRef(uid))]), now = Date.now();
            if (requiresSync(p))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const state = readPlayer(p, now), rows = (0, royalDispatches_1.dispatches)(uid, state, now, (0, compensations_1.checkClaimHistory)(h.data(), uid).receipts), result = (0, royalDispatches_1.markDispatch)((0, royalDispatches_1.checkMailbox)(m.data()), rows, d.id, d.status, d.revision);
            if (result.changed)
                tx.set(mailboxRef(uid), result.mailbox);
            return { serverTimeMs: now, playerRevision: state.revision, replayed: !result.changed, ...(0, royalDispatches_1.mailView)(result.mailbox, rows) };
        });
    }
    catch (e) {
        return mailFailure(e);
    }
});
// Administrative records are separate from all playable kingdoms, never exposed as direct Firestore access.
function compensationRoot() { return db.collection('demoRealms').doc('demo-operations'); }
function compensationRef(id) { return compensationRoot().collection('compensationCampaigns').doc(id); }
function compensationIndexRef() { return compensationRoot().collection('administration').doc('activeCompensations'); }
function compensationReceiptRef(uid, id) { return stateRef(uid).collection('compensationReceipts').doc(id); }
function compensationHistoryRef(uid) { return stateRef(uid).collection('private').doc('compensationHistory'); }
function compensationAuditRef(c, r) { return compensationRef(c.id).collection('redemptions').doc(r.id); }
function compensationFailure(e) {
    if (e instanceof Error && e.message === 'COMPENSATION_INVALID_COMMAND')
        throw new https_1.HttpsError('invalid-argument', e.message);
    if (e instanceof Error && e.message === 'COMPENSATION_REVISION_CONFLICT')
        throw new https_1.HttpsError('aborted', e.message);
    if (e instanceof Error && e.message.startsWith('COMPENSATION_'))
        throw new https_1.HttpsError('failed-precondition', e.message);
    return rethrow(e);
}
// Separation of duties for trusted emulator-host operators; not a player role or a production IAM policy.
// Neither this object nor any admin function is exported as a callable.
function adminCompensationGuard(actor, role, roleEnv = 'BTT_DEMO_COMPENSATION_ROLES') {
    demoGuard();
    if (!['127.0.0.1:8080', 'localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST ?? '') || !['127.0.0.1:9099', 'localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? ''))
        throw Error('COMPENSATION_ADMIN_LOCAL_ONLY');
    let roles;
    try {
        roles = JSON.parse(process.env[roleEnv] ?? '{}');
    }
    catch {
        throw Error('COMPENSATION_ADMIN_FORBIDDEN');
    }
    if (!(0, compensations_1.validOperator)(actor) || !roles || typeof roles !== 'object' || Array.isArray(roles) || Object.keys(roles).length > 20 || !Object.hasOwn(roles, actor))
        throw Error('COMPENSATION_ADMIN_FORBIDDEN');
    const actual = roles[actor];
    if (role === 'AUDITOR' ? actual !== 'AUDITOR' && actual !== 'REVIEWER' : actual !== role)
        throw Error('COMPENSATION_ADMIN_FORBIDDEN');
}
async function createCompensationDraft(actor, id, spec) {
    adminCompensationGuard(actor, 'ISSUER');
    const draft = (0, compensations_1.newDraft)(id, spec, actor, Date.now()), ref = compensationRef(id);
    return db.runTransaction(async (tx) => {
        const prior = await tx.get(ref);
        if (prior.exists) {
            const c = (0, compensations_1.checkCampaign)(prior.data(), id);
            if (c.createdBy !== actor || JSON.stringify(c.spec) !== JSON.stringify(draft.spec))
                throw Error('COMPENSATION_ID_REUSED');
            return { campaign: c, replayed: true };
        }
        if (draft.spec.scope === 'PLAYER') {
            const p = await readPlayerDoc(tx, stateRef(draft.spec.targetUid));
            if (requiresSync(p))
                throw Error('COMPENSATION_TARGET_UNKNOWN');
            const realm = (0, kingdoms_1.residenceId)(p.data());
            await realmScope.run(realm, async () => readPlayer(p, Date.now()));
        }
        tx.create(ref, draft);
        return { campaign: draft, replayed: false };
    });
}
async function reviewCompensation(actor, id, kind, expectedRevision) {
    adminCompensationGuard(actor, 'REVIEWER');
    if (!(0, compensations_1.campaignId)(id) || !['APPROVE', 'REVOKE'].includes(kind) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2)
        throw Error('COMPENSATION_INVALID_COMMAND');
    return db.runTransaction(async (tx) => {
        const ref = compensationRef(id), index = compensationIndexRef(), [raw, idx] = await Promise.all([tx.get(ref), tx.get(index)]), now = Date.now();
        if (!raw.exists)
            throw Error('COMPENSATION_NOT_AVAILABLE');
        const prior = (0, compensations_1.checkCampaign)(raw.data(), id), active = (0, compensations_1.checkActiveCampaigns)(idx.data());
        const next = kind === 'APPROVE' ? (0, compensations_1.approveCampaign)(prior, actor, now) : (0, compensations_1.revokeCampaign)(prior, actor, now);
        if (next === prior)
            return { campaign: prior, replayed: true };
        if (prior.revision !== expectedRevision)
            throw Error('COMPENSATION_REVISION_CONFLICT');
        if (kind === 'APPROVE' && prior.spec.scope === 'PLAYER') {
            const owner = await readPlayerDoc(tx, stateRef(prior.spec.targetUid));
            if (requiresSync(owner))
                throw Error('COMPENSATION_TARGET_UNKNOWN');
        }
        const nextActive = (0, compensations_1.activeAfter)(active, next, now);
        tx.set(ref, (0, compensations_1.checkCampaign)(next, id));
        tx.set(index, nextActive);
        return { campaign: next, replayed: false };
    });
}
async function inspectCompensation(actor, id) {
    adminCompensationGuard(actor, 'AUDITOR');
    if (!(0, compensations_1.campaignId)(id))
        throw Error('COMPENSATION_INVALID_COMMAND');
    return db.runTransaction(async (tx) => { const p = await tx.get(compensationRef(id)); if (!p.exists)
        throw Error('COMPENSATION_NOT_AVAILABLE'); const c = (0, compensations_1.checkCampaign)(p.data(), id); return { campaign: c, phase: (0, compensations_1.campaignPhase)(c, Date.now()) }; });
}
async function compensationAuditPage(actor, id, after = null, limit = 40) {
    adminCompensationGuard(actor, 'AUDITOR');
    if (!(0, compensations_1.campaignId)(id) || after !== null && !/^[a-f0-9]{64}$/.test(after) || !Number.isSafeInteger(limit) || limit < 1 || limit > 40)
        throw Error('COMPENSATION_INVALID_COMMAND');
    return db.runTransaction(async (tx) => {
        const p = await tx.get(compensationRef(id));
        if (!p.exists)
            throw Error('COMPENSATION_NOT_AVAILABLE');
        const c = (0, compensations_1.checkCampaign)(p.data(), id);
        let q = compensationRef(id).collection('redemptions').orderBy(firestore_1.FieldPath.documentId()).limit(limit);
        if (after !== null)
            q = q.startAfter(after);
        const page = await tx.get(q), rows = page.docs.map(d => {
            const v = (0, compensations_1.checkAuditReceipt)(d.data(), d.id, c);
            return { id: d.id, atMs: v.claimedAtMs, reward: c.spec.reward };
        });
        const totals = { resources: Object.fromEntries(Object.entries(c.spec.reward.resources).map(([k, n]) => [k, n * rows.length])), items: Object.fromEntries(Object.entries(c.spec.reward.items).map(([k, n]) => [k, n * rows.length])) };
        return { campaignId: id, count: rows.length, totals, rows, nextAfter: rows.length === limit ? rows.at(-1).id : null };
    });
}
exports.internalCompensationAdmin = { createCompensationDraft, reviewCompensation, inspectCompensation, compensationAuditPage };
async function pruneCompensations() {
    workerGuard();
    return db.runTransaction(async (tx) => {
        const ref = compensationIndexRef(), doc = await tx.get(ref), now = Date.now(), index = (0, compensations_1.checkActiveCampaigns)(doc.data());
        const expired = index.ids.filter(x => x.endsAtMs <= now);
        const records = await Promise.all(expired.map(x => tx.get(compensationRef(x.id))));
        for (let i = 0; i < expired.length; i++) {
            const c = (0, compensations_1.checkCampaign)(records[i].data(), expired[i].id);
            if (c.endsAtMs !== expired[i].endsAtMs || c.approvedAtMs === null || c.revokedBy !== null)
                throw Error('COMPENSATION_INTEGRITY');
        }
        if (expired.length)
            tx.set(ref, { version: 1, ids: index.ids.filter(x => x.endsAtMs > now) });
        return { examined: index.ids.length, expired: expired.length, remaining: index.ids.length - expired.length };
    });
}
exports.internalCompensationMaintenance = { pruneCompensations };
// Return the original realm at the approved cutoff for the current one-transfer contract.
async function compensationFormerRealm(tx, uid, s) {
    const k = s.kingdom;
    if (!k || k.lastTransferAtMs === null)
        throw Error('COMPENSATION_RESIDENCE_HISTORY');
    const page = await tx.get(stateRef(uid).collection('kingdomTransfers').orderBy(firestore_1.FieldPath.documentId()).limit(2));
    if (page.docs.length !== 1)
        throw Error('COMPENSATION_RESIDENCE_HISTORY');
    const r = page.docs[0].data();
    if (!(0, kingdoms_1.validKingdom)(r.from) || r.from === k.id || r.to !== k.id || r.atMs !== k.lastTransferAtMs)
        throw Error('COMPENSATION_RESIDENCE_HISTORY');
    return r.from;
}
async function compensationEligible(tx, uid, s, c) {
    const k = s.kingdom;
    const former = c.spec.scope === 'KINGDOM' && c.approvedAtMs !== null && k && k.assignedAtMs <= c.approvedAtMs && k.lastTransferAtMs !== null && k.lastTransferAtMs > c.approvedAtMs ? await compensationFormerRealm(tx, uid, s) : undefined;
    return (0, compensations_1.eligibility)(c, uid, s, former);
}
exports.getCompensations = playerCall('getCompensations', async (request) => {
    const uid = guard(request.auth);
    object(request.data, []);
    try {
        return await scopedTransaction(uid, async (tx) => {
            const [raw, idx, h] = await Promise.all([readPlayerDoc(tx, stateRef(uid)), tx.get(compensationIndexRef()), tx.get(compensationHistoryRef(uid))]), now = Date.now();
            if (requiresSync(raw))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            const state = readPlayer(raw, now), index = (0, compensations_1.checkActiveCampaigns)(idx.data()), history = (0, compensations_1.checkClaimHistory)(h.data(), uid);
            const candidates = index.ids.filter(x => x.endsAtMs > now);
            const docs = await Promise.all(candidates.map(x => tx.get(compensationRef(x.id))));
            const available = [];
            for (let i = 0; i < docs.length; i++) {
                const c = (0, compensations_1.checkCampaign)(docs[i].data(), candidates[i].id);
                if (c.endsAtMs !== candidates[i].endsAtMs || c.revokedBy !== null || c.approvedBy === null)
                    throw Error('COMPENSATION_INTEGRITY');
                if (!await compensationEligible(tx, uid, state, c))
                    continue;
                const prior = await tx.get(compensationReceiptRef(uid, c.id));
                if (prior.exists)
                    (0, compensations_1.checkReceipt)(prior.data(), uid, c, state.revision);
                available.push((0, compensations_1.publicCampaign)(c, now, prior.exists));
            }
            return { serverTimeMs: now, playerRevision: state.revision, unclaimed: available.filter(c => c.phase === 'OPEN').length, available: available.sort((a, b) => a.endsAtMs - b.endsAtMs || a.id.localeCompare(b.id)), history: history.receipts.slice().reverse() };
        });
    }
    catch (e) {
        return compensationFailure(e);
    }
});
exports.claimCompensation = playerCall('claimCompensation', async (request) => {
    const uid = guard(request.auth), input = object(request.data, ['campaignId', 'expectedRevision']);
    if (!(0, compensations_1.campaignId)(input.campaignId) || typeof input.expectedRevision !== 'number' || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0)
        throw new https_1.HttpsError('invalid-argument', 'COMPENSATION_INVALID_COMMAND');
    const id = input.campaignId;
    try {
        return await scopedTransaction(uid, async (tx) => {
            const p = stateRef(uid), r = compensationReceiptRef(uid, id), h = compensationHistoryRef(uid), [raw, cDoc, prior, hDoc] = await Promise.all([readPlayerDoc(tx, p), tx.get(compensationRef(id)), tx.get(r), tx.get(h)]), now = Date.now();
            if (requiresSync(raw))
                throw new https_1.HttpsError('failed-precondition', 'SYNC_REQUIRED');
            if (!cDoc.exists)
                throw Error('COMPENSATION_NOT_AVAILABLE');
            const old = readPlayer(raw, now), c = (0, compensations_1.checkCampaign)(cDoc.data(), id), history = (0, compensations_1.checkClaimHistory)(hDoc.data(), uid);
            if (prior.exists) {
                const receipt = (0, compensations_1.checkReceipt)(prior.data(), uid, c, old.revision), audit = await tx.get(compensationAuditRef(c, receipt));
                if (!audit.exists || JSON.stringify((0, compensations_1.checkReceipt)(audit.data(), uid, c, old.revision)) !== JSON.stringify(receipt))
                    throw Error('COMPENSATION_INTEGRITY');
                return { serverTimeMs: now, playerRevision: old.revision, receipt, replayed: true };
            }
            if ((0, compensations_1.campaignPhase)(c, now) !== 'OPEN' || !await compensationEligible(tx, uid, old, c))
                throw Error('COMPENSATION_NOT_AVAILABLE');
            if (old.revision !== input.expectedRevision)
                throw Error('COMPENSATION_REVISION_CONFLICT');
            // Preserve the chronological order of due work and field transactions. The client can refresh
            // and claim again; an existing receipt always replays even when unrelated work is due.
            if (old.jobs.some(j => j.endsAtMs <= now) || old.vip.activeUntilMs > old.production.atMs && old.vip.activeUntilMs <= now || wildPending(old, now) || (0, cityMarch_1.dueMarches)(old, now).length || old.rallyDuty?.returnAtMs === null && old.rallyDuty.arriveAtMs !== null && old.rallyDuty.arriveAtMs <= now)
                throw Error('COMPENSATION_SYNC_REQUIRED');
            // A compensation is not a gameplay accomplishment. Do not complete jobs, change
            // activity counters or grant palace/occasion points while issuing the exact virtual gift.
            const state = structuredClone(old), before = { ...state.resources };
            (0, engine_3.grantGift)(state, c.spec.reward);
            state.revision++;
            const receipt = (0, compensations_1.receiptOf)(c, uid, now, state.revision), nextHistory = (0, compensations_1.appendClaim)(history, receipt, uid);
            (0, engine_2.recordTreasury)(state, before, receipt.id, 'COMPENSATION', c.id, Math.max(now, state.production.atMs));
            (0, integrity_1.assertPlayerIntegrity)(state);
            writePlayer(tx, p, state);
            tx.create(r, receipt);
            tx.create(compensationAuditRef(c, receipt), receipt);
            tx.set(h, nextHistory);
            return { serverTimeMs: now, playerRevision: state.revision, receipt, replayed: false };
        });
    }
    catch (e) {
        return compensationFailure(e);
    }
});
// Local operator-only coordination. Never an onCall endpoint or production scheduler.
function operationsLocalGuard() {
    demoGuard();
    if (!['127.0.0.1:8080', 'localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST ?? '') || !['127.0.0.1:9099', 'localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? ''))
        throw Error('MAINTENANCE_LOCAL_ONLY');
}
function laneRef(lane) { return db.collection('demoRealms').doc('demo-operations').collection('maintenanceLanes').doc(lane.id); }
async function runLane(lane, batch) {
    switch (lane.worker) {
        case 'CITY': return runCityDeadlineBatch(lane.realm, batch);
        case 'RALLY': return runRallyDeadlineBatch(lane.realm, batch);
        case 'SUPPORT': return runSupportReturnBatch(lane.realm, batch);
        case 'WORLD': {
            const base = await runWorldDeadlineBatch(lane.realm, batch), remaining = Math.min(worldTraffic_1.TRAFFIC_RULES.cleanupBatch, batch - base.examined);
            if (remaining <= 0)
                return base;
            const traffic = await runVisibleRouteCleanup(lane.realm, remaining);
            return { ...base, ...traffic, examined: base.examined + traffic.visualExamined };
        }
        case 'GOVERNANCE': return runGovernanceDeadlineBatch(lane.realm, batch);
        case 'PERSONAL': return runPersonalDeadlineBatch(lane.realm, batch);
        case 'COMPENSATION': return pruneCompensations();
    }
}
async function runMaintenanceTick(maxLanes = maintenance_1.MAX_LANES_PER_TICK, batch = maintenance_1.MAX_MAINTENANCE_BATCH) {
    operationsLocalGuard();
    return maintenanceTick(maxLanes, batch);
}
function schedulerRef() { return db.collection('demoRealms').doc('demo-operations').collection('scheduler').doc('stageMaintenance'); }
async function maintenanceTick(maxLanes, batch, exclude = new Set(), fence, lanes = maintenance_1.LANES) {
    if (!Number.isSafeInteger(maxLanes) || maxLanes < 1 || maxLanes > maintenance_1.MAX_LANES_PER_TICK || !Number.isSafeInteger(batch) || batch < 1 || batch > maintenance_1.MAX_MAINTENANCE_BATCH)
        throw Error('MAINTENANCE_INVALID_LIMIT');
    const token = (0, node_crypto_1.randomUUID)();
    const selected = await db.runTransaction(async (tx) => {
        const state = fence ? (0, stageScheduler_1.readScheduler)((await tx.get(schedulerRef())).data()) : null;
        const docs = await Promise.all(lanes.map(l => tx.get(laneRef(l)))), now = Date.now();
        if (fence && (!(0, stageScheduler_1.schedulerProject)(process.env) || !(0, stageScheduler_1.ownsScheduler)(state, fence.slot, fence.epoch, fence.token, now)))
            throw Error('STAGE_SCHEDULER_LEASE_LOST');
        const invalid = [], valid = lanes.flatMap((lane, i) => {
            try {
                return [{ lane, state: (0, maintenance_1.readLane)(lane, docs[i].data()) }];
            }
            catch {
                invalid.push(lane.id);
                return [];
            }
        });
        const due = valid.filter(x => !exclude.has(x.lane.id) && (0, maintenance_1.eligibleAt)(x.state) <= now).sort((a, b) => (0, maintenance_1.eligibleAt)(a.state) - (0, maintenance_1.eligibleAt)(b.state) || a.lane.id.localeCompare(b.lane.id));
        const claims = due.slice(0, maxLanes).map(({ lane, state }) => ({ lane, state: (0, maintenance_1.claimLane)(lane, state, token, now) }));
        for (const c of claims)
            tx.set(laneRef(c.lane), c.state);
        return { claims, invalid, remainingDue: due.length - claims.length };
    });
    const results = await Promise.all(selected.claims.map(async ({ lane, state }) => {
        let counts = null;
        try {
            counts = await runLane(lane, batch);
        }
        catch (e) {
            console.error('MAINTENANCE_LANE_WORKER_FAILED', lane.id, e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN');
        }
        try {
            const updated = await db.runTransaction(async (tx) => {
                const ref = laneRef(lane), d = await tx.get(ref), prior = (0, maintenance_1.readLane)(lane, d.data()), next = (0, maintenance_1.finishLane)(lane, prior, state.epoch, token, Date.now(), counts, batch);
                if (next)
                    tx.set(ref, next);
                return next;
            });
            return { id: lane.id, epoch: state.epoch, status: !updated ? 'LEASE_LOST' : updated.lastFailure ? 'RETRY' : 'OK', counts };
        }
        catch (e) {
            console.error('MAINTENANCE_LANE_FINISH_FAILED', lane.id, e instanceof Error ? e.message.slice(0, 160) : 'UNKNOWN');
            return { id: lane.id, epoch: state.epoch, status: 'CHECKPOINT_FAILED', counts };
        }
    }));
    return { serverTimeMs: Date.now(), results, invalid: selected.invalid, remainingDue: selected.remainingDue };
}
async function maintenanceHealth() {
    operationsLocalGuard();
    const [docs, calendars] = await Promise.all([Promise.all(maintenance_1.LANES.map(l => laneRef(l).get())), Promise.all(kingdoms_1.KINGDOMS.map(k => calendarRefFor(k.id).get()))]), now = Date.now();
    const content = kingdoms_1.KINGDOMS.map((k, i) => {
        try {
            if (!calendars[i].exists)
                return { realm: k.id, revision: 0, status: 'DEFAULT_ROTATION', coverageUntilMs: null };
            const config = (0, occasions_1.checkCalendar)(calendars[i].data()), end = config.windows.at(-1)?.endAtMs ?? 0;
            return { realm: k.id, revision: config.revision, status: end <= now ? 'COVERAGE_EXPIRED' : end - now <= 7 * contentCalendar_1.NOTICE_MS ? 'COVERAGE_ENDING' : 'PUBLISHED', coverageUntilMs: end || null };
        }
        catch {
            return { realm: k.id, status: 'INTEGRITY_ERROR' };
        }
    });
    return { serverTimeMs: now, content, lanes: maintenance_1.LANES.map((lane, i) => {
            try {
                const s = (0, maintenance_1.readLane)(lane, docs[i].data());
                return { ...lane, ...s, lease: s.lease ? { untilMs: s.lease.untilMs } : null, status: s.lease ? s.lease.untilMs <= now ? 'RECOVERABLE' : 'RUNNING' : s.lastFailure ? 'DEGRADED' : s.epoch === 0 ? 'NEW' : (0, maintenance_1.eligibleAt)(s) <= now ? 'DUE' : 'WAITING' };
            }
            catch {
                return { ...lane, status: 'INTEGRITY_ERROR' };
            }
        }) };
}
exports.internalScheduledMaintenance = { runMaintenanceTick, maintenanceHealth };
// Cloud Scheduler is an additional opt-in on the closed stage project only.
// No client can choose a lane, tick time, limits, token or operational identity.
async function runStageScheduled(event) {
    const project = (0, stageScheduler_1.schedulerProject)(process.env);
    if (!project)
        throw Error('STAGE_SCHEDULER_DISABLED');
    const token = (0, node_crypto_1.randomUUID)(), slot = (0, stageScheduler_1.eventSlot)(project, event, Date.now()), ref = schedulerRef();
    const lanes = (0, maintenance_1.lanesFor)(await activeMaintenanceRealms());
    const claimed = await db.runTransaction(async (tx) => {
        const now = Date.now(), prior = (0, stageScheduler_1.readScheduler)((await tx.get(ref)).data()), next = (0, stageScheduler_1.claimScheduler)(prior, slot, token, now);
        if (next)
            tx.set(ref, next);
        return next;
    });
    if (!claimed)
        return { status: 'DUPLICATE_OR_BUSY' };
    const fence = { slot, epoch: claimed.epoch, token }, seen = new Set(), invalid = new Set();
    const summary = { waves: 0, attempted: 0, succeeded: 0, failed: 0, invalid: 0, degraded: 0, leased: 0, saturated: 0, remainingDue: 0, examined: 0, cutoff: false };
    try {
        for (let wave = 0; wave < stageScheduler_1.SCHEDULER_MAX_WAVES; wave++) {
            if (Date.now() - claimed.startedAtMs >= stageScheduler_1.SCHEDULER_SOFT_MS) {
                summary.cutoff = true;
                break;
            }
            const tick = await maintenanceTick(maintenance_1.MAX_LANES_PER_TICK, stageScheduler_1.SCHEDULER_BATCH, seen, fence, lanes);
            summary.waves++;
            for (const id of tick.invalid)
                invalid.add(id);
            summary.remainingDue = tick.remainingDue;
            for (const r of tick.results) {
                seen.add(r.id);
                summary.attempted++;
                if (r.status === 'OK')
                    summary.succeeded++;
                else
                    summary.failed++;
                summary.examined += r.counts?.examined ?? 0;
                // Compensation scans its fixed small active index, not a limited deadline query.
                if (!r.id.endsWith('-COMPENSATION') && (r.counts?.examined ?? 0) >= stageScheduler_1.SCHEDULER_BATCH)
                    summary.saturated++;
            }
            if (tick.remainingDue === 0)
                break;
        }
        // Health includes lanes left in backoff or with a previous lease, even when not selected this minute.
        const health = await Promise.all(lanes.map(l => laneRef(l).get())), observedAt = Date.now();
        summary.remainingDue = 0;
        for (const [i, lane] of lanes.entries()) {
            try {
                const state = (0, maintenance_1.readLane)(lane, health[i].data());
                if (state.lastFailure)
                    summary.degraded++;
                if (state.lease)
                    summary.leased++;
                if (!seen.has(lane.id) && (0, maintenance_1.eligibleAt)(state) <= observedAt)
                    summary.remainingDue++;
            }
            catch {
                invalid.add(lane.id);
            }
        }
        summary.invalid = invalid.size;
        const safe = (0, stageScheduler_1.checkSummary)(summary);
        const committed = await db.runTransaction(async (tx) => {
            const prior = (0, stageScheduler_1.readScheduler)((await tx.get(ref)).data()), next = (0, stageScheduler_1.finishScheduler)(prior, slot, claimed.epoch, token, Date.now(), safe);
            if (next)
                tx.set(ref, next);
            return !!next;
        });
        if (!committed)
            throw Error('STAGE_SCHEDULER_LEASE_LOST');
        console.info('BTT_STAGE_SCHEDULER', JSON.stringify({ slot, epoch: claimed.epoch, ...safe }));
        return { status: 'FINISHED', summary: safe };
    }
    catch (e) {
        // Never manufacture a successful heartbeat. A crashed run is recovered after its lease.
        console.error('BTT_STAGE_SCHEDULER_FAILED', slot, claimed.epoch);
        throw e;
    }
}
exports.getStageStatus = playerCall('getStageStatus', async (request) => {
    guard(request.auth);
    object(request.data, []);
    if ((0, stageAccess_1.access)(process.env).mode !== 'STAGE')
        throw new https_1.HttpsError('failed-precondition', 'STAGE_ONLY');
    const enabled = !!(0, stageScheduler_1.schedulerProject)(process.env);
    return (0, stageScheduler_1.schedulerView)(enabled, enabled ? (await schedulerRef().get()).data() : undefined, Date.now());
});
exports.internalStageOperations = { async runMaintenanceTick(maxLanes = maintenance_1.MAX_LANES_PER_TICK, batch = maintenance_1.MAX_MAINTENANCE_BATCH) { if ((0, stageAccess_1.access)(process.env).mode !== 'STAGE')
        throw Error('STAGE_ONLY'); return maintenanceTick(maxLanes, batch, new Set(), undefined, (0, maintenance_1.lanesFor)(await activeMaintenanceRealms())); }, runStageScheduled };
// Only the isolated explicitly enabled deployment discovers a scheduler trigger.
// Dynamic require keeps the local council runtime and previous emulators isolated.
exports.stageMaintenance = (0, stageScheduler_1.schedulerProject)(process.env) ?
    require('firebase-functions/v2/scheduler').onSchedule({
        region: stageScheduler_1.SCHEDULER_REGION, schedule: '* * * * *', timeZone: 'UTC', timeoutSeconds: 120, maxInstances: 1, concurrency: 1, retryCount: 0
    }, async (event) => { await runStageScheduled(event); }) : undefined;
// Separate content operator allowlist; drafts are private, reviewed, and only then active.
function calendarAdminGuard(actor, role) {
    adminCompensationGuard(actor, role, 'BTT_DEMO_CONTENT_ROLES');
}
function calendarDraftRef(realm, id) { return realmDoc(realm).collection('calendarDrafts').doc(id); }
function calendarPublicationRef(realm, id) { return realmDoc(realm).collection('calendarPublications').doc(id); }
function calendarRefFor(realm) { return realmDoc(realm).collection('configuration').doc('royalOccasions'); }
function contentIdentity(realm, id) {
    if (!(0, kingdoms_1.validKingdom)(realm) || !fixedRealm(realm) || !(0, compensations_1.campaignId)(id))
        throw Error('CONTENT_INVALID_DRAFT');
}
async function draftCalendar(actor, realm, id, expected, requested) {
    calendarAdminGuard(actor, 'ISSUER');
    contentIdentity(realm, id);
    return db.runTransaction(tx => realmScope.run(realm, async () => {
        const ref = calendarDraftRef(realm, id), [old, active, court] = await Promise.all([tx.get(ref), tx.get(calendarRefFor(realm)), tx.get(royalCourtRef())]);
        if (old.exists) {
            const draft = (0, contentCalendar_1.readCalendarDraft)(old.data(), id, realm);
            if (draft.issuer !== actor || draft.expectedRevision !== expected || !Array.isArray(requested) || requested.length !== draft.requested.length || !requested.every((w, i) => w && Object.keys(w).length === 3 && w.template === draft.requested[i].template && w.startAtMs === draft.requested[i].startAtMs && w.endAtMs === draft.requested[i].endAtMs))
                throw Error('CONTENT_ID_REUSED');
            return { draft, replayed: true };
        }
        const draft = (0, contentCalendar_1.newCalendarDraft)(id, realm, actor, expected, requested, Date.now(), active.exists ? (0, occasions_1.checkCalendar)(active.data()) : undefined, court.exists ? (0, royalCourt_1.storedCourt)(court.data()).patronage : undefined);
        tx.create(ref, draft);
        return { draft, replayed: false };
    }));
}
async function approveCalendar(actor, realm, id) {
    calendarAdminGuard(actor, 'REVIEWER');
    contentIdentity(realm, id);
    return db.runTransaction(tx => realmScope.run(realm, async () => {
        const target = calendarRefFor(realm), pub = calendarPublicationRef(realm, id), [raw, prior, old, court] = await Promise.all([tx.get(calendarDraftRef(realm, id)), tx.get(pub), tx.get(target), tx.get(royalCourtRef())]);
        if (!raw.exists)
            throw Error('CONTENT_DRAFT_NOT_FOUND');
        const draft = (0, contentCalendar_1.readCalendarDraft)(raw.data(), id, realm);
        if (draft.issuer === actor)
            throw Error('CONTENT_SEPARATION_REQUIRED');
        if (prior.exists)
            return { publication: (0, contentCalendar_1.readPublication)(prior.data(), id, realm), replayed: true };
        const publication = (0, contentCalendar_1.publishCalendar)(draft, actor, Date.now(), old.exists ? (0, occasions_1.checkCalendar)(old.data()) : undefined, court.exists ? (0, royalCourt_1.storedCourt)(court.data()).patronage : undefined);
        tx.create(pub, publication);
        tx.set(target, publication.calendar);
        return { publication, replayed: false };
    }));
}
async function inspectCalendar(actor, realm, id) {
    calendarAdminGuard(actor, 'AUDITOR');
    contentIdentity(realm, id);
    return db.runTransaction(async (tx) => {
        const [raw, prior, active] = await Promise.all([tx.get(calendarDraftRef(realm, id)), tx.get(calendarPublicationRef(realm, id)), tx.get(calendarRefFor(realm))]);
        if (!raw.exists)
            throw Error('CONTENT_DRAFT_NOT_FOUND');
        return { draft: (0, contentCalendar_1.readCalendarDraft)(raw.data(), id, realm), publication: prior.exists ? (0, contentCalendar_1.readPublication)(prior.data(), id, realm) : null, activeRevision: active.exists ? (0, occasions_1.checkCalendar)(active.data()).revision : 0 };
    });
}
exports.internalContentAdmin = { draftCalendar, approveCalendar, inspectCalendar };

},
"./integrity":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegrityError = void 0;
exports.assertPlayerIntegrity = assertPlayerIntegrity;
exports.exactFields = exactFields;
exports.validReceipt = validReceipt;
const hospital_1 = require("./hospital");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const kingdoms_1 = require("./kingdoms");
const exchange_1 = require("./exchange");
const frontier_1 = require("./frontier");
const logistics_1 = require("./logistics");
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const civic_1 = require("./civic");
const provinces_1 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const catalog_1 = require("./catalog");
const world_1 = require("./world");
const adventures_1 = require("./adventures");
const formations_1 = require("./formations");
/** Fail closed on corrupt server snapshots. Never repair a balance by resetting a player.
 * This is a structural/accounting check, not a proof of legitimate provenance. */
class IntegrityError extends Error {
    field;
    constructor(field) {
        super('STATE_INTEGRITY_FAILED');
        this.field = field;
    }
}
exports.IntegrityError = IntegrityError;
const limit = 1_000_000_000_000;
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const kinds = new Set(['FORTIFICATION_REPAIR', 'FORTIFICATION', 'HAZM', 'BUILD', 'TRAIN', 'PROMOTE', 'HEAL', 'HEAL_GROUP', 'HERO', 'WEAPON', 'RESEARCH', 'EXPLORE', 'ROYAL_JOURNEY', 'ACADEMY', 'CIVIC_DELIVERY', 'HERITAGE', 'BANNER_TRIAL', 'LOGISTICS', 'FRONTIER']);
function requireField(ok, field) { if (!ok)
    throw new IntegrityError(field); }
function amounts(v, max, field) { requireField(map(v), field); for (const key of ['wheat', 'iron', 'gold'])
    requireField(integer(v[key], 0, max), field + '.' + key); }
function troopKey(v) { const [kind, tier, ...rest] = v.split(':'); return !rest.length && (0, catalog_1.has)(catalog_1.TROOPS, kind) && /^(?:[1-9]|10)$/.test(tier ?? ''); }
function assertPlayerIntegrity(s) {
    requireField(map(s) && s.schemaVersion === 2 && s.ruleset === catalog_1.RULESET, 'schema');
    requireField(integer(s.revision, 0, Number.MAX_SAFE_INTEGER - 1), 'revision');
    amounts(s.resources, limit, 'resources');
    requireField(map(s.production) && integer(s.production.atMs), 'production.atMs');
    amounts(s.production.pending, limit, 'production.pending');
    amounts(s.production.remainder, 359999999, 'production.remainder');
    requireField(map(s.buildings), 'buildings');
    for (const k of Object.keys(catalog_1.BUILDINGS))
        requireField(integer(s.buildings[k], 1, 30), 'buildings.' + k);
    requireField(Object.keys(s.buildings).length === Object.keys(catalog_1.BUILDINGS).length, 'buildings.keys');
    if (s.hazm !== undefined) {
        requireField(map(s.hazm), 'hazm');
        for (const [k, v] of Object.entries(s.hazm))
            requireField((0, catalog_1.has)(catalog_1.BUILDINGS, k) && integer(v, 0, 10) && (v === 0 || s.buildings[k] === 30), 'hazm.' + k);
    }
    requireField(map(s.research), 'research');
    for (const k of catalog_1.RESEARCH)
        requireField(integer(s.research[k], 0, 20), 'research.' + k);
    requireField(Object.keys(s.research).length === catalog_1.RESEARCH.length, 'research.keys');
    requireField(map(s.inventory), 'inventory');
    for (const k of Object.keys(catalog_1.ITEMS))
        requireField(integer(s.inventory[k]), 'inventory.' + k);
    requireField(map(s.troops), 'troops');
    for (const [k, v] of Object.entries(s.troops))
        requireField(troopKey(k) && map(v) && integer(v.available) && integer(v.wounded) && Number.isSafeInteger(v.available + v.wounded), 'troops.' + k);
    requireField(map(s.heroes) && map(s.weapons), 'characters');
    for (let i = 1; i <= 10; i++) {
        const h = s.heroes[String(i)];
        requireField(map(h) && integer(h.level, 1, 100) && integer(h.stars, 0, 6) && integer(h.shards) && integer(h.xp) && integer(h.skill) && typeof h.unlocked === 'boolean', 'heroes.' + i);
    }
    for (let i = 1; i <= 4; i++) {
        const w = s.weapons[String(i)];
        requireField(map(w) && integer(w.level, 1, 100) && typeof w.owned === 'boolean' && (w.refine === undefined || integer(w.refine, 0, 10)), 'weapons.' + i);
    }
    requireField(integer(s.equippedHero, 0, 10) && integer(s.equippedWeapon, 0, 4), 'equipment.active');
    requireField(s.equippedHero === 0 || s.heroes[String(s.equippedHero)].unlocked, 'equipment.hero');
    requireField(s.equippedWeapon === 0 || s.weapons[String(s.equippedWeapon)].owned, 'equipment.weapon');
    // A legacy active hero may not yet have a loadout entry. It still owns its equipped item.
    const equipped = new Set();
    if (s.equippedWeapon)
        equipped.add(s.equippedWeapon);
    if (s.heroLoadouts !== undefined) {
        requireField(map(s.heroLoadouts), 'equipment.loadouts');
        for (const [id, item] of Object.entries(s.heroLoadouts)) {
            requireField(/^(?:[1-9]|10)$/.test(id) && s.heroes[id].unlocked && integer(item, 0, 4) && (item === 0 || s.weapons[String(item)].owned), 'equipment.loadout');
            if (Number(id) === s.equippedHero) {
                requireField(item === s.equippedWeapon, 'equipment.activeLoadout');
                continue;
            }
            if (item) {
                requireField(!equipped.has(item), 'equipment.duplicate');
                equipped.add(item);
            }
        }
    }
    requireField(map(s.commander) && integer(s.commander.level, 1, 100) && integer(s.commander.xp) && integer(s.commander.points), 'commander');
    requireField(map(s.vip) && integer(s.vip.points) && integer(s.vip.activeUntilMs) && integer(s.shieldUntilMs), 'vip');
    if (s.activities !== undefined) {
        requireField(map(s.activities) && map(s.activities.counts), 'activities');
        for (const [k, v] of Object.entries(s.activities.counts))
            requireField(integer(v), 'activities.' + k);
        if (s.activities.season !== undefined) {
            try {
                (0, season_1.checkSeason)(s.activities.season);
            }
            catch {
                throw new IntegrityError('activities.season');
            }
        }
    }
    if (s.formations !== undefined) {
        requireField(map(s.formations), 'formations');
        for (const [slot, f] of Object.entries(s.formations)) {
            requireField(/^[1-3]$/.test(slot) && map(f) && integer(f.hero, 0, 10) && (f.hero === 0 || s.heroes[String(f.hero)].unlocked) && map(f.units), 'formation');
            let count = 0;
            for (const [k, n] of Object.entries(f.units)) {
                requireField(troopKey(k) && !k.startsWith('SIEGE:') && integer(n, 1, 10000), 'formation.unit');
                count += n;
            }
            // Presets may exceed today's available forces while an army is away; never erase them.
            requireField(count <= (0, formations_1.formationCapacity)(s), 'formation.capacity');
        }
    }
    requireField(Array.isArray(s.jobs) && Array.isArray(s.completionLog), 'jobs');
    const ids = new Set();
    for (const j of s.jobs) {
        requireField(map(j) && typeof j.id === 'string' && j.id.length > 0 && !ids.has(j.id) && kinds.has(j.kind) && typeof j.target === 'string' && j.target.length > 0 && integer(j.amount, 1) && integer(j.startsAtMs) && integer(j.endsAtMs, j.startsAtMs), 'job');
        ids.add(j.id);
        amounts(j.cost, limit, 'job.cost');
        if (['TRAIN', 'PROMOTE', 'HEAL'].includes(j.kind))
            requireField(troopKey(j.target), 'job.troop');
        if (j.kind === 'PROMOTE')
            requireField(typeof j.source === 'string' && troopKey(j.source), 'job.source');
    }
    const militaryQueues = new Set();
    for (const j of s.jobs) {
        try {
            (0, hospital_1.checkTreatmentJob)(s, j);
        }
        catch {
            throw new IntegrityError('hospital.treatment');
        }
        if (j.kind === 'HEAL_GROUP') {
            requireField(!militaryQueues.has('HEAL'), 'military.queue');
            militaryQueues.add('HEAL');
        }
        else if (j.kind === 'TRAIN' || j.kind === 'PROMOTE' || j.kind === 'HEAL') {
            requireField(integer(j.amount, 1, 10000), 'military.job.amount');
            const [type, tier] = j.target.split(':');
            if (j.kind === 'PROMOTE') {
                const [from, level] = j.source.split(':');
                requireField(type === from && Number(level) < Number(tier) && type !== 'SIEGE', 'military.promotion.source');
            }
            const queue = j.kind === 'HEAL' ? 'HEAL' : 'TRAIN:' + type;
            requireField(!militaryQueues.has(queue), 'military.queue');
            militaryQueues.add(queue);
        }
        else if (j.kind === 'HERO' || j.kind === 'WEAPON') {
            const valid = j.kind === 'HERO' ? /^(?:[1-9]|10)$/.test(j.target) && s.heroes[j.target].unlocked : /^[1-4]$/.test(j.target) && s.weapons[j.target].owned;
            const queue = j.kind + ':' + j.target;
            requireField(valid && j.amount === 1 && !militaryQueues.has(queue), 'character.job');
            militaryQueues.add(queue);
        }
    }
    const completed = new Set();
    for (const j of s.completionLog) {
        requireField(map(j) && typeof j.id === 'string' && !ids.has(j.id) && !completed.has(j.id) && integer(j.atMs), 'completionLog');
        completed.add(j.id);
    }
    (0, kingdoms_1.checkResidence)(s);
    if (s.home !== undefined)
        requireField(map(s.home) && (0, kingdoms_1.validKingdom)(s.home.realm) && (0, world_1.validCoord)(s.home.x) && (0, world_1.validCoord)(s.home.y), 'home');
    try {
        (0, provinces_1.checkProvincePlayer)(s);
    }
    catch {
        throw new IntegrityError('province');
    }
    try {
        (0, exchange_1.checkExchange)(s);
    }
    catch {
        throw new IntegrityError('exchange');
    }
    try {
        (0, logistics_1.checkLogistics)(s);
    }
    catch {
        throw new IntegrityError('logistics');
    }
    if (s.expedition !== undefined)
        requireField(map(s.expedition), 'expedition');
    if (s.extraExpeditions !== undefined)
        requireField(Array.isArray(s.extraExpeditions), 'extraExpeditions');
    const expeditionIds = new Set(), expeditionNodes = new Set(), fleet = (0, world_1.activeExpeditions)(s);
    requireField(fleet.length <= (0, world_1.caravanCapacity)(s), 'expedition.capacity');
    for (const e of fleet) {
        requireField(map(e) && typeof e.id === 'string' && !expeditionIds.has(e.id) && typeof e.nodeId === 'string' && !expeditionNodes.has(e.nodeId) && integer(e.amount, 1) && integer(e.startsAtMs) && integer(e.arrivesAtMs, e.startsAtMs) && integer(e.endsAtMs, e.arrivesAtMs) && s.home, 'expedition');
        const mode = e.mode === undefined ? 'SMALL' : e.mode;
        requireField((0, world_1.caravanMode)(mode), 'expedition.mode');
        requireField(e.profile === undefined || (0, logistics_1.validRouteProfile)(s, e.profile, e.x, e.y), 'expedition.profile');
        const quote = (0, world_1.caravanQuote)(s.home, e.nodeId, mode, s.buildings.CASTLE, s.heritage?.CARAVANSERAI ?? 0, e.profile);
        requireField(quote && quote.unlocked && e.x === quote.node.x && e.y === quote.node.y && e.resource === quote.node.resource && e.amount === quote.amount, 'expedition.cargo');
        const arrival = e.startsAtMs + quote.travelMs, gather = arrival + quote.gatherMs, end = e.startsAtMs + quote.roundTripMs;
        requireField(integer(end) && e.arrivesAtMs === arrival && e.endsAtMs === end && (e.gatherEndsAtMs === gather || (e.gatherEndsAtMs === undefined && mode === 'SMALL')), 'expedition.timeline');
        const j = s.jobs.find(j => j.kind === 'EXPLORE' && j.id === e.id);
        requireField(j && j.target === e.nodeId && j.amount === 1 && j.startsAtMs === e.startsAtMs && j.endsAtMs === end && ['wheat', 'iron', 'gold'].every(k => j.cost[k] === quote.cost[k]), 'expedition.job');
        expeditionIds.add(e.id);
        expeditionNodes.add(e.nodeId);
    }
    for (const j of s.jobs)
        if (j.kind === 'EXPLORE')
            requireField(expeditionIds.has(j.id), 'job.expedition');
    if (s.expeditionHistory !== undefined) {
        requireField(Array.isArray(s.expeditionHistory) && s.expeditionHistory.length <= 24, 'expedition.history');
        const historyIds = new Set();
        for (const e of s.expeditionHistory) {
            requireField(map(e) && typeof e.id === 'string' && e.id.length > 0 && !historyIds.has(e.id) && !expeditionIds.has(e.id) && integer(e.atMs), 'expedition.history.entry');
            const mode = e.mode === undefined ? 'SMALL' : e.mode;
            requireField((0, world_1.caravanMode)(mode), 'expedition.history.mode');
            const n = (0, world_1.nodeById)(e.nodeId);
            requireField(n && e.x === n.x && e.y === n.y && e.resource === n.resource, 'expedition.history.site');
            // Credited cargo may be smaller than planned at the global balance ceiling.
            requireField(e.profile === undefined || (0, logistics_1.validRouteProfile)(s, e.profile, e.x, e.y, s.kingdom?.lastRelocateAtMs !== null && s.kingdom?.lastRelocateAtMs !== undefined && e.atMs <= s.kingdom.lastRelocateAtMs), 'expedition.history.profile');
            requireField((e.status === 'CANCELLED' && e.amount === 0) || (e.status === 'COMPLETE' && integer(e.amount, 0, Math.floor(n.amount * world_1.CARAVANS[mode].cargo * (100 + (e.profile ? (0, logistics_1.cargoBonus)(e.profile) : 0)) / 100))), 'expedition.history.amount');
            historyIds.add(e.id);
        }
    }
    const journeyIds = new Set();
    if (s.adventures !== undefined) {
        requireField(map(s.adventures) && Array.isArray(s.adventures.active) && Array.isArray(s.adventures.completed) && Array.isArray(s.adventures.mail), 'adventures');
        requireField(s.adventures.active.length <= (0, adventures_1.journeyLimit)(s), 'journey.capacity');
        const completedSites = new Set(), letters = new Set();
        for (const id of s.adventures.completed) {
            requireField(typeof id === 'string' && !!(0, adventures_1.siteById)(id) && !completedSites.has(id), 'journey.completed');
            completedSites.add(id);
        }
        for (const m of s.adventures.mail) {
            requireField(map(m) && typeof m.site === 'string' && m.id === m.site && completedSites.has(m.site) && !letters.has(m.site) && integer(m.atMs) && integer(m.score) && typeof m.claimed === 'boolean', 'journey.mail');
            const site = (0, adventures_1.siteById)(m.site);
            const r = m.reward;
            requireField(map(r) && map(r.resources) && map(r.items) && r.hero === site.reward.hero && r.shards === site.reward.shards, 'journey.mail.reward');
            for (const k of ['wheat', 'iron', 'gold'])
                requireField(r.resources[k] === site.reward.resources[k], 'journey.mail.resources');
            const expected = Object.entries(site.reward.items);
            requireField(Object.keys(r.items).length === expected.length && expected.every(([key, n]) => r.items[key] === n), 'journey.mail.items');
            requireField(m.score >= site.score, 'journey.mail.score');
            letters.add(m.site);
        }
        requireField(letters.size === completedSites.size, 'journey.mail.missing');
        const sites = new Set(), slots = new Set(), heroes = new Set();
        for (const j of s.adventures.active) {
            requireField(map(j) && typeof j.id === 'string' && !journeyIds.has(j.id) && !!(0, adventures_1.siteById)(j.site) && !sites.has(j.site) && integer(j.slot, 1, 3) && !slots.has(j.slot) && integer(j.hero, 1, 10) && !heroes.has(j.hero) && map(j.units) && integer(j.score) && integer(j.startsAtMs) && integer(j.endsAtMs, j.startsAtMs), 'journey');
            const site = (0, adventures_1.siteById)(j.site);
            requireField(!completedSites.has(j.site) && s.heroes[String(j.hero)].unlocked && s.buildings.CASTLE >= site.castle && j.score >= site.score && j.endsAtMs === j.startsAtMs + site.durationMs, 'journey.terms');
            let count = 0;
            for (const [key, n] of Object.entries(j.units)) {
                requireField(troopKey(key) && !key.startsWith('SIEGE:') && integer(n, 1, 10000), 'journey.units');
                count += n;
            }
            requireField(count >= site.units && count <= (0, formations_1.formationCapacity)(s), 'journey.units.count');
            requireField(s.jobs.some(x => x.kind === 'ROYAL_JOURNEY' && x.id === j.id && x.target === j.site && x.startsAtMs === j.startsAtMs && x.endsAtMs === j.endsAtMs && x.amount === 1 && x.cost.wheat === 0 && x.cost.iron === 0 && x.cost.gold === 0), 'journey.job');
            journeyIds.add(j.id);
            sites.add(j.site);
            slots.add(j.slot);
            heroes.add(j.hero);
        }
    }
    for (const j of s.jobs)
        if (j.kind === 'ROYAL_JOURNEY')
            requireField(journeyIds.has(j.id), 'job.journey');
    try {
        (0, civic_1.checkCivic)(s);
    }
    catch {
        throw new IntegrityError('civic');
    }
    try {
        (0, trials_1.checkTrials)(s);
    }
    catch {
        throw new IntegrityError('trials');
    }
    if (s.palacePrizes !== undefined)
        requireField(map(s.palacePrizes) && Object.keys(s.palacePrizes).length <= 5200 && Object.entries(s.palacePrizes).every(([k, v]) => /^(0|[1-9][0-9]*)$/.test(k) && Number.isSafeInteger(Number(k)) && integer(v, 1, 15)), 'palacePrizes');
    if (s.regionalSeatHonors !== undefined)
        requireField(integer(s.regionalSeatHonors, 0, 24), 'regionalSeatHonors');
    try {
        (0, rallies_1.checkRallyState)(s);
    }
    catch {
        throw new IntegrityError('rallyDuty');
    }
    try {
        (0, combatDoctrine_1.checkDoctrineState)(s);
    }
    catch {
        throw new IntegrityError('combatDoctrine');
    }
    try {
        (0, garrison_1.checkStandingGarrison)(s);
    }
    catch {
        throw new IntegrityError('standingGarrison');
    }
    try {
        (0, cityMarch_1.checkCityState)(s);
    }
    catch {
        throw new IntegrityError('cityMarch');
    }
    try {
        (0, reinforcements_1.checkSupportState)(s);
    }
    catch {
        throw new IntegrityError('supportDuty');
    }
    try {
        (0, landContests_1.checkDuty)(s);
    }
    catch {
        throw new IntegrityError('landDuty');
    }
    try {
        (0, wildlife_1.checkWildState)(s);
    }
    catch {
        throw new IntegrityError('wildlife');
    }
    try {
        (0, frontier_1.checkFrontier)(s);
    }
    catch {
        throw new IntegrityError('frontier');
    }
    try {
        (0, allianceCharters_1.checkCharterActive)(s.activities);
        (0, allianceCharters_1.charterHonors)(s.activities);
    }
    catch {
        throw new IntegrityError('activities.allianceCharter');
    }
    try {
        (0, occasions_1.checkOccasions)(s.activities);
    }
    catch {
        throw new IntegrityError('activities.occasions');
    }
    try {
        (0, daily_1.checkDaily)(s.activities?.daily, s.activities?.counts);
    }
    catch {
        throw new IntegrityError('activities.daily');
    }
    return s;
}
/** Exact own-key matching; delimiter-joined keys can collide with comma-bearing keys. */
function exactFields(raw, keys) { return map(raw) && Object.keys(raw).length === keys.length && keys.every(k => Object.hasOwn(raw, k)); }
function validReceipt(raw, currentRevision) { return integer(raw.expectedRevision) && integer(raw.acceptedRevision) && raw.acceptedRevision === raw.expectedRevision + 1 && raw.acceptedRevision <= currentRevision; }

},
"./kingdoms":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RELOCATION_COOLDOWN = exports.FREE_TRANSFER_LEVEL = exports.validKingdom = exports.MAX_KINGDOMS = exports.FIRST_KINGDOM = exports.KINGDOMS = void 0;
exports.residenceId = residenceId;
exports.residence = residence;
exports.checkResidence = checkResidence;
exports.chooseKingdom = chooseKingdom;
exports.moveBlockers = moveBlockers;
exports.transferResidence = transferResidence;
exports.detachRegional = detachRegional;
exports.kingdomCatalog = kingdomCatalog;
exports.KINGDOMS = [{ id: 'demo-realm-1', number: 1, capacity: 500 }, { id: 'demo-realm-2', number: 2, capacity: 500 }, { id: 'demo-realm-3', number: 3, capacity: 500 }];
exports.FIRST_KINGDOM = exports.KINGDOMS[0].id;
exports.MAX_KINGDOMS = 32;
// Syntax only; shared operations separately check that the registry contains the realm.
const validKingdom = (v) => typeof v === 'string' && /^demo-realm-[1-9][0-9]?$/.test(v) && Number(v.slice(11)) <= exports.MAX_KINGDOMS;
exports.validKingdom = validKingdom;
exports.FREE_TRANSFER_LEVEL = 5, exports.RELOCATION_COOLDOWN = 86400000;
const int = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const fail = (reason) => { throw Error('KINGDOM_' + reason); };
function residenceId(s) {
    const id = s?.kingdom?.id ?? s?.home?.realm ?? exports.FIRST_KINGDOM;
    if (!(0, exports.validKingdom)(id) || s?.home && s.home.realm !== id)
        return fail('RESIDENCE_INTEGRITY');
    return id;
}
function residence(s, now) { return s.kingdom ?? { id: residenceId(s), freeUsed: false, assignedAtMs: now, lastTransferAtMs: null, lastRelocateAtMs: null }; }
function checkResidence(s) {
    const id = residenceId(s), k = s.kingdom;
    if (k === undefined)
        return;
    if (!k || typeof k !== 'object' || Array.isArray(k) || Object.keys(k).length !== 5 || !['id', 'freeUsed', 'assignedAtMs', 'lastTransferAtMs', 'lastRelocateAtMs'].every(x => Object.hasOwn(k, x)) || k.id !== id || typeof k.freeUsed !== 'boolean' || !int(k.assignedAtMs) || !(k.lastTransferAtMs === null || int(k.lastTransferAtMs) && k.lastTransferAtMs >= k.assignedAtMs) || !(k.lastRelocateAtMs === null || int(k.lastRelocateAtMs) && k.lastRelocateAtMs >= k.assignedAtMs) || k.freeUsed !== (k.lastTransferAtMs !== null))
        return fail('RESIDENCE_INTEGRITY');
}
function chooseKingdom(counts) {
    for (const k of exports.KINGDOMS) {
        const n = counts[k.id];
        if (!int(n))
            return fail('POPULATION_INTEGRITY');
        if (n < k.capacity)
            return k.id;
    }
    return fail('CAPACITY');
}
function moveBlockers(s, member, palaceEnrolled, now, kind) {
    const r = residence(s, now), out = [];
    if (!s.home)
        out.push('JOIN_WORLD_REQUIRED');
    if (s.jobs.length || s.standingGarrison || s.supportDuty || s.incomingSupports?.length || s.rallyDuty || s.cityMarch || s.landDuty || s.wildlife?.active || s.frontier?.active || s.trials?.active || (s.extraExpeditions?.length ?? 0) || s.expedition)
        out.push('KINGDOM_ACTIVE_WORK');
    if (kind === 'TRANSFER') {
        if (s.buildings.CASTLE !== exports.FREE_TRANSFER_LEVEL || r.freeUsed)
            out.push('KINGDOM_FREE_TRANSFER_UNAVAILABLE');
        if (member)
            out.push('KINGDOM_ALLIANCE_MEMBER');
        if (palaceEnrolled)
            out.push('KINGDOM_PALACE_ENROLLED');
        if (s.exchange?.open.length)
            out.push('KINGDOM_ESCROW_OPEN');
        if (Object.values(s.frontier?.regions ?? {}).some(r => r.earned.some(e => !e.claimed)) || Object.values(s.province?.entries ?? {}).some(e => e.claimedAtMs === null) || Object.entries(s.activities?.occasions?.earned ?? {}).some(([k, v]) => v > (s.activities?.occasions?.claimed[k] ?? 0)))
            out.push('KINGDOM_UNCLAIMED_REWARDS');
    }
    else if (r.lastRelocateAtMs !== null && now < r.lastRelocateAtMs + exports.RELOCATION_COOLDOWN)
        out.push('KINGDOM_RELOCATE_COOLDOWN');
    return out;
}
function transferResidence(s, to, now) {
    const prior = residence(s, now);
    if (prior.id === to || !(0, exports.validKingdom)(to))
        return fail('DESTINATION');
    if (s.buildings.CASTLE !== exports.FREE_TRANSFER_LEVEL || prior.freeUsed)
        return fail('FREE_TRANSFER_UNAVAILABLE');
    return { ...prior, id: to, freeUsed: true, lastTransferAtMs: now, lastRelocateAtMs: null };
}
// A kingdom's infrastructure and cooperative records remain attached to the source kingdom.
// Portable city, inventory, heroes, troops, research, cumulative activities and personal claims remain.
function detachRegional(s) {
    const bound = { ...(s.frontier ? { frontier: s.frontier } : {}), ...(s.logistics ? { logistics: s.logistics } : {}), ...(s.province ? { province: s.province } : {}), ...(s.activities?.allianceCharter ? { allianceCharter: s.activities.allianceCharter } : {}), ...(s.activities?.occasions ? { occasions: s.activities.occasions } : {}), ...(s.palacePrizes ? { palacePrizes: s.palacePrizes } : {}) };
    delete s.frontier;
    delete s.logistics;
    delete s.province;
    if (s.activities) {
        delete s.activities.allianceCharter;
        delete s.activities.occasions;
    }
    delete s.palacePrizes;
    // Route/mission history references the previous map and is archived, not interpreted in the new one.
    const journeys = { ...(s.expeditionHistory ? { expeditionHistory: s.expeditionHistory } : {}), ...(s.lastExpedition ? { lastExpedition: s.lastExpedition } : {}) };
    delete s.expeditionHistory;
    delete s.lastExpedition;
    return { ...bound, ...journeys };
}
function kingdomCatalog() { return { kingdoms: exports.KINGDOMS, regionsPerKingdom: 16, freeTransferCastle: exports.FREE_TRANSFER_LEVEL, freeTransferUses: 1, relocationCooldownMs: exports.RELOCATION_COOLDOWN, paidTransferEnabled: false }; }

},
"./landContests":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dutyAway = exports.contestAction = exports.CONTEST_ACTIONS = exports.CONTEST_RULES = void 0;
exports.contestTotals = contestTotals;
exports.checkContest = checkContest;
exports.checkLock = checkLock;
exports.lockFor = lockFor;
exports.lockMatches = lockMatches;
exports.markFor = markFor;
exports.checkContestIndex = checkContestIndex;
exports.indexTransition = indexTransition;
exports.topology = topology;
exports.dutyBusy = dutyBusy;
exports.dutyQuote = dutyQuote;
exports.openContestQuote = openContestQuote;
exports.joinContestQuote = joinContestQuote;
exports.openContest = openContest;
exports.joinContest = joinContest;
exports.resolveContest = resolveContest;
exports.contestView = contestView;
exports.expireDuty = expireDuty;
exports.checkDuty = checkDuty;
exports.checkContestHistory = checkContestHistory;
exports.appendContestHistory = appendContestHistory;
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const alliance_1 = require("./alliance");
const world_1 = require("./world");
const worldLand_1 = require("./worldLand");
const kingdoms_1 = require("./kingdoms");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
const wildlife_1 = require("./wildlife");
exports.CONTEST_RULES = { durationMs: 86400000, cooldownMs: 172800000, minAgeMs: 86400000, castle: 8, minUnits: 100, minPower: 500, maxScore: 5000, maxMembers: 5, minChallengers: 2, flagDefense: 500, developmentDefense: 300, openCost: { wheat: 1800, iron: 1000, gold: 150 }, joinCost: { wheat: 350, iron: 200, gold: 25 } };
exports.CONTEST_ACTIONS = ['OPEN_LAND_CONTEST', 'JOIN_LAND_CONTEST', 'RESOLVE_LAND_CONTEST'];
const contestAction = (x) => exports.CONTEST_ACTIONS.includes(x);
exports.contestAction = contestAction;
const fail = (why) => { throw Error('CONTEST_' + why); };
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const side = (v) => v === 'CHALLENGER' || v === 'HOLDER';
const same = (p, q) => p.x === q.x && p.y === q.y;
const count = (units) => Object.values(units).reduce((a, b) => a + b, 0);
const power = (units) => Object.entries(units).reduce((a, [k, n]) => { const [t, l] = k.split(':'); return a + (0, strategy_1.troopStats)(t, Number(l)).power * n; }, 0);
const score = (p) => Math.min(exports.CONTEST_RULES.maxScore, p);
function contestTotals(c) {
    const a = Object.values(c.entries).filter(e => e.side === 'CHALLENGER'), b = Object.values(c.entries).filter(e => e.side === 'HOLDER');
    const challenger = a.reduce((n, e) => n + e.score, 0), holder = b.reduce((n, e) => n + e.score, 0) + c.holderFlagLevel * exports.CONTEST_RULES.flagDefense + c.holderDevelopment * exports.CONTEST_RULES.developmentDefense;
    return { challenger, holder, challengers: a.length, holders: b.length, winner: a.length >= exports.CONTEST_RULES.minChallengers && challenger > holder ? c.challenger : c.holder };
}
function checkContest(raw, p) {
    if (raw === undefined)
        return null;
    const c = raw;
    if (!exact(c, ['x', 'y', 'id', 'revision', 'baseRevision', 'challenger', 'holder', 'challengerRevision', 'holderRevision', 'holderFlagLevel', 'holderDevelopment', 'openedAtMs', 'endsAtMs', 'entries', 'resolvedAtMs', 'winner', 'cooldownUntilMs']) || !same(c, p) || !(0, world_1.validCoord)(c.x) || !(0, world_1.validCoord)(c.y) || (0, worldLand_1.protectedLand)(c.x, c.y) || !(0, alliance_1.validId)(c.id) || !(0, alliance_1.validTag)(c.challenger) || !(0, alliance_1.validTag)(c.holder) || c.challenger === c.holder || !int(c.baseRevision) || !int(c.revision, 1) || !int(c.challengerRevision, 1) || !int(c.holderRevision, 1) || !int(c.holderFlagLevel, 1, 3) || !int(c.holderDevelopment, 0, 3) || !int(c.openedAtMs) || c.endsAtMs !== c.openedAtMs + exports.CONTEST_RULES.durationMs || !map(c.entries) || Object.keys(c.entries).length < 1 || Object.keys(c.entries).length > 2 * exports.CONTEST_RULES.maxMembers)
        return fail('INTEGRITY');
    for (const [id, e] of Object.entries(c.entries))
        if (!(0, alliance_1.validId)(id) || !exact(e, ['side', 'score', 'atMs', 'units']) || !side(e.side) || !int(e.score, exports.CONTEST_RULES.minPower, exports.CONTEST_RULES.maxScore) || !int(e.units, exports.CONTEST_RULES.minUnits, 10000) || !int(e.atMs, c.openedAtMs, c.endsAtMs - 1))
            return fail('INTEGRITY');
    const t = contestTotals(c), len = Object.keys(c.entries).length;
    if (t.challengers < 1 || t.challengers > exports.CONTEST_RULES.maxMembers || t.holders > exports.CONTEST_RULES.maxMembers || !Object.values(c.entries).some(e => e.side === 'CHALLENGER' && e.atMs === c.openedAtMs) || c.revision !== c.baseRevision + len + Number(c.resolvedAtMs !== null) || !(c.resolvedAtMs === null ? c.winner === null && c.cooldownUntilMs === 0 : int(c.resolvedAtMs, c.endsAtMs) && c.winner === t.winner && c.cooldownUntilMs === c.resolvedAtMs + exports.CONTEST_RULES.cooldownMs))
        return fail('INTEGRITY');
    return c;
}
function checkLock(raw, tag) {
    if (raw === undefined)
        return null;
    const l = raw;
    if (!exact(l, ['id', 'tag', 'side', 'x', 'y']) || l.tag !== tag || !(0, alliance_1.validTag)(tag) || !(0, alliance_1.validId)(l.id) || !side(l.side) || !(0, world_1.validCoord)(l.x) || !(0, world_1.validCoord)(l.y) || (0, worldLand_1.protectedLand)(l.x, l.y))
        return fail('INTEGRITY');
    return l;
}
function lockFor(c, s) { return { id: c.id, tag: s === 'CHALLENGER' ? c.challenger : c.holder, side: s, x: c.x, y: c.y }; }
function lockMatches(l, c, s) { const expected = lockFor(c, s); if (!l || l.id !== expected.id || l.tag !== expected.tag || l.side !== s || !same(l, c))
    return fail('LOCK_INTEGRITY'); }
function markFor(c) { return { id: c.id, x: c.x, y: c.y, challenger: c.challenger, holder: c.holder, endsAtMs: c.endsAtMs }; }
function checkContestIndex(raw, cx, cy) {
    if (raw === undefined)
        return { revision: 0, items: {} };
    const b = raw;
    if (!exact(b, ['revision', 'items']) || !int(b.revision) || !map(b.items) || Object.keys(b.items).length > 1024 || Object.keys(b.items).length > b.revision)
        return fail('INTEGRITY');
    for (const [k, m] of Object.entries(b.items))
        if (!exact(m, ['id', 'x', 'y', 'challenger', 'holder', 'endsAtMs']) || !(0, alliance_1.validId)(m.id) || !(0, world_1.validCoord)(m.x) || !(0, world_1.validCoord)(m.y) || Math.floor(m.x / 32) !== cx || Math.floor(m.y / 32) !== cy || (0, world_1.tileKey)(m.x, m.y) !== k || !(0, alliance_1.validTag)(m.challenger) || !(0, alliance_1.validTag)(m.holder) || m.challenger === m.holder || !int(m.endsAtMs) || (0, worldLand_1.protectedLand)(m.x, m.y))
            return fail('INTEGRITY');
    return b;
}
function indexTransition(b, c, add) {
    const next = structuredClone(b), key = (0, world_1.tileKey)(c.x, c.y), mark = next.items[key];
    if (add) {
        if (mark)
            return fail('INDEX_INTEGRITY');
        next.items[key] = markFor(c);
    }
    else {
        if (!mark || !same(mark, c) || mark.id !== c.id || mark.challenger !== c.challenger || mark.holder !== c.holder || mark.endsAtMs !== c.endsAtMs)
            return fail('INDEX_INTEGRITY');
        delete next.items[key];
    }
    next.revision++;
    return checkContestIndex(next, Math.floor(c.x / 32), Math.floor(c.y / 32));
}
function topology(a, b, p, plot) {
    const blockers = [], key = (0, world_1.tileKey)(p.x, p.y);
    if (!a || !b || a.tag === b.tag || !plot || plot.tag !== b.tag)
        blockers.push('CONTEST_RIVAL_REQUIRED');
    if (!a?.flag || !b?.flag)
        blockers.push('CONTEST_FLAG_REQUIRED');
    if (plot?.flagLevel || b?.flag === key)
        blockers.push('CONTEST_FLAG_PROTECTED');
    if (a && a.plots.length >= worldLand_1.LAND_CAP[a.level])
        blockers.push('CONTEST_LAND_CAPACITY');
    if (a && !(0, worldLand_1.neighbors)(p).some(k => a.plots.includes(k)))
        blockers.push('CONTEST_CONNECTION_REQUIRED');
    if (b && (!b.plots.includes(key) || !(0, worldLand_1.connected)(b.plots.filter(k => k !== key))))
        blockers.push('CONTEST_HOLDER_CONNECTION');
    return blockers;
}
function dutyBusy(s, slot, hero) { const d = s.landDuty; return !!d && (d.slot === slot || hero > 0 && d.hero === hero) || (0, cityMarch_1.marchBusy)(s, slot, hero) || (0, rallies_1.rallyBusy)(s, slot, hero); }
const dutyAway = (s) => count(s.landDuty?.units ?? {});
exports.dutyAway = dutyAway;
function dutyQuote(s, slot, cost) {
    const f = (0, formations_1.formationSummary)(s, slot), blockers = [];
    if (!s.home)
        blockers.push('JOIN_WORLD_REQUIRED');
    if (s.buildings.CASTLE < exports.CONTEST_RULES.castle)
        blockers.push('CONTEST_CASTLE_REQUIRED');
    if (s.landDuty)
        blockers.push('CONTEST_DUTY_ACTIVE');
    if (!f.ready || !f.hero || f.count < exports.CONTEST_RULES.minUnits || f.power < exports.CONTEST_RULES.minPower)
        blockers.push('FORMATION_NOT_READY');
    if ((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || (0, trials_1.trials)(s).active?.slot === slot || (0, trials_1.trials)(s).active?.hero === f.hero || (0, frontier_1.frontier)(s).active?.slot === slot || (0, frontier_1.frontier)(s).active?.hero === f.hero || (0, wildlife_1.wildlifeBusy)(s, slot, f.hero) || (0, cityMarch_1.marchBusy)(s, slot, f.hero) || (0, rallies_1.rallyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, hero: f.hero, count: f.count, score: score(f.power), cost, eligible: !blockers.length, blockers };
}
function openContestQuote(s, role, a, b, p, plot, old, ownLock, otherLock, now, slot) {
    const q = dutyQuote(s, slot, exports.CONTEST_RULES.openCost), blockers = [...topology(a, b, p, plot), ...q.blockers];
    if (role !== 'LEADER' && role !== 'OFFICER')
        blockers.push('CONTEST_STAFF_REQUIRED');
    if (old?.resolvedAtMs === null || ownLock || otherLock)
        blockers.push('CONTEST_GUILD_LOCKED');
    if (old && now < old.cooldownUntilMs)
        blockers.push('CONTEST_COOLDOWN');
    if (plot && now < plot.claimedAtMs + exports.CONTEST_RULES.minAgeMs)
        blockers.push('CONTEST_NEW_LAND_PROTECTED');
    return { ...q, eligible: !blockers.length, blockers };
}
function joinContestQuote(s, c, tag, id, slot, now) {
    const q = dutyQuote(s, slot, exports.CONTEST_RULES.joinCost), blockers = [...q.blockers], which = tag === c?.challenger ? 'CHALLENGER' : tag === c?.holder ? 'HOLDER' : null;
    if (!c || c.resolvedAtMs !== null || now >= c.endsAtMs)
        blockers.push('CONTEST_NOT_OPEN');
    if (!which)
        blockers.push('CONTEST_SIDE_REQUIRED');
    if (c && Object.hasOwn(c.entries, id))
        blockers.push('CONTEST_ALREADY_JOINED');
    if (c && which && Object.values(c.entries).filter(e => e.side === which).length >= exports.CONTEST_RULES.maxMembers)
        blockers.push('CONTEST_SIDE_FULL');
    return { ...q, side: which, eligible: !blockers.length, blockers };
}
function reserve(s, c, tag, which, id, q, now) {
    if (!q.eligible)
        throw Error(q.blockers[0] ?? 'CONTEST_INELIGIBLE');
    const units = { ...(0, formations_1.getFormation)(s, q.slot).units };
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    s.landDuty = { x: c.x, y: c.y, id: c.id, realm: s.home.realm, tag, side: which, slot: q.slot, hero: q.hero, units, score: q.score, startedAtMs: now, endsAtMs: c.endsAtMs };
    c.entries[id] = { side: which, score: q.score, units: q.count, atMs: now };
    c.revision++;
}
function openContest(s, role, a, b, p, plot, old, ownLock, otherLock, now, slot, id, contestId) {
    const q = openContestQuote(s, role, a, b, p, plot, old, ownLock, otherLock, now, slot);
    if (!q.eligible)
        throw Error(q.blockers[0] ?? 'CONTEST_INELIGIBLE');
    const c = { ...p, id: contestId, revision: old?.revision ?? 0, baseRevision: old?.revision ?? 0, challenger: a.tag, holder: b.tag, challengerRevision: a.revision, holderRevision: b.revision, holderFlagLevel: b.level, holderDevelopment: plot.development ?? 0, openedAtMs: now, endsAtMs: now + exports.CONTEST_RULES.durationMs, entries: {}, resolvedAtMs: null, winner: null, cooldownUntilMs: 0 };
    reserve(s, c, a.tag, 'CHALLENGER', id, q, now);
    return checkContest(c, p);
}
function joinContest(s, old, tag, id, slot, now) {
    const q = joinContestQuote(s, old, tag, id, slot, now);
    if (!q.eligible || !q.side || !tag)
        throw Error(q.blockers[0] ?? 'CONTEST_INELIGIBLE');
    const c = structuredClone(old);
    reserve(s, c, tag, q.side, id, q, now);
    return checkContest(c, c);
}
function resolveContest(c, a, b, board, now) {
    if (c.resolvedAtMs !== null || now < c.endsAtMs)
        return fail('NOT_READY');
    const key = (0, world_1.tileKey)(c.x, c.y), plot = board.plots[key] ?? null;
    if (a.revision !== c.challengerRevision || b.revision !== c.holderRevision || a.tag !== c.challenger || b.tag !== c.holder || b.level !== c.holderFlagLevel || (plot?.development ?? 0) !== c.holderDevelopment || topology(a, b, c, plot).length)
        return fail('LAND_INTEGRITY');
    const next = structuredClone(c), winner = contestTotals(c).winner;
    next.winner = winner;
    next.resolvedAtMs = now;
    next.cooldownUntilMs = now + exports.CONTEST_RULES.cooldownMs;
    next.revision++;
    const lands = { challenger: structuredClone(a), holder: structuredClone(b), board: structuredClone(board) };
    if (winner === a.tag) {
        lands.challenger.plots.push(key);
        lands.challenger.plots.sort();
        lands.challenger.revision++;
        lands.holder.plots = lands.holder.plots.filter(k => k !== key);
        lands.holder.revision++;
        lands.board.plots[key] = { x: c.x, y: c.y, tag: a.tag, claimedAtMs: now, flagLevel: 0, ...(plot?.development ? { development: plot.development } : {}) };
        lands.board.revision++;
    }
    (0, worldLand_1.checkAllianceLand)(lands.challenger, a.tag);
    (0, worldLand_1.checkAllianceLand)(lands.holder, b.tag);
    (0, worldLand_1.checkLandBoard)(lands.board, Math.floor(c.x / 32), Math.floor(c.y / 32));
    return { contest: checkContest(next, c), ...lands, changed: winner === a.tag };
}
function contestView(c, now, id) {
    if (!c)
        return null;
    const t = contestTotals(c);
    return { id: c.id, x: c.x, y: c.y, revision: c.revision, challenger: c.challenger, holder: c.holder, openedAtMs: c.openedAtMs, endsAtMs: c.endsAtMs, resolvedAtMs: c.resolvedAtMs, winner: c.winner, cooldownUntilMs: c.cooldownUntilMs, phase: c.resolvedAtMs !== null ? 'RESOLVED' : now >= c.endsAtMs ? 'READY' : 'OPEN', challengerScore: t.challenger, holderScore: t.holder, holderDevelopment: c.holderDevelopment, holderFlagLevel: c.holderFlagLevel, challengers: t.challengers, holders: t.holders, mine: c.entries[id]?.side ?? null, resolveEligible: c.resolvedAtMs === null && now >= c.endsAtMs };
}
function expireDuty(s, now) {
    const d = s.landDuty;
    if (!d || now < d.endsAtMs)
        return false;
    for (const [k, n] of Object.entries(d.units))
        s.troops[k].available += n;
    delete s.landDuty;
    return true;
}
function checkDuty(s) {
    const d = s.landDuty;
    if (d === undefined)
        return;
    if (!exact(d, ['x', 'y', 'id', 'realm', 'tag', 'side', 'slot', 'hero', 'units', 'score', 'startedAtMs', 'endsAtMs']) || !(0, world_1.validCoord)(d.x) || !(0, world_1.validCoord)(d.y) || (0, worldLand_1.protectedLand)(d.x, d.y) || !(0, alliance_1.validId)(d.id) || !s.home || !(0, kingdoms_1.validKingdom)(d.realm) || d.realm !== s.home.realm || !(0, alliance_1.validTag)(d.tag) || !side(d.side) || !int(d.slot, 1, 3) || !int(d.hero, 1, 10) || !s.heroes[String(d.hero)]?.unlocked || !map(d.units) || !Object.keys(d.units).length || Object.entries(d.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || !int(d.startedAtMs) || !int(d.endsAtMs, d.startedAtMs + 1, d.startedAtMs + exports.CONTEST_RULES.durationMs) || s.buildings.CASTLE < exports.CONTEST_RULES.castle || count(d.units) < exports.CONTEST_RULES.minUnits || count(d.units) > (0, formations_1.formationCapacity)(s) || power(d.units) < exports.CONTEST_RULES.minPower || d.score !== score(power(d.units)) || (0, adventures_1.adventureState)(s).active.some(j => j.slot === d.slot || j.hero === d.hero) || (0, trials_1.trials)(s).active?.slot === d.slot || (0, trials_1.trials)(s).active?.hero === d.hero || (0, frontier_1.frontier)(s).active?.slot === d.slot || (0, frontier_1.frontier)(s).active?.hero === d.hero || (0, wildlife_1.wildlifeBusy)(s, d.slot, d.hero))
        return fail('DUTY_INTEGRITY');
}
function checkContestHistory(raw) {
    if (raw === undefined)
        return { revision: 0, results: [] };
    const h = raw;
    if (!exact(h, ['revision', 'results']) || !int(h.revision) || !Array.isArray(h.results) || h.results.length !== Math.min(8, h.revision) || new Set(h.results.map(r => r?.id)).size !== h.results.length)
        return fail('HISTORY_INTEGRITY');
    let last = 0;
    for (const r of h.results) {
        if (!exact(r, ['id', 'challenger', 'holder', 'winner', 'atMs', 'challengerScore', 'holderScore']) || !(0, alliance_1.validId)(r.id) || !(0, alliance_1.validTag)(r.challenger) || !(0, alliance_1.validTag)(r.holder) || r.challenger === r.holder || ![r.challenger, r.holder].includes(r.winner) || !int(r.atMs, last) || !int(r.challengerScore, exports.CONTEST_RULES.minPower, exports.CONTEST_RULES.maxMembers * exports.CONTEST_RULES.maxScore) || !int(r.holderScore, exports.CONTEST_RULES.flagDefense, exports.CONTEST_RULES.maxMembers * exports.CONTEST_RULES.maxScore + 3 * (exports.CONTEST_RULES.flagDefense + exports.CONTEST_RULES.developmentDefense)) || r.winner === r.challenger && r.challengerScore <= r.holderScore)
            return fail('HISTORY_INTEGRITY');
        last = r.atMs;
    }
    return h;
}
function appendContestHistory(old, c) {
    if (c.resolvedAtMs === null || !c.winner || old.results.some(r => r.id === c.id))
        return fail('HISTORY_INTEGRITY');
    const t = contestTotals(c);
    return checkContestHistory({ revision: old.revision + 1, results: [...old.results, { id: c.id, challenger: c.challenger, holder: c.holder, winner: c.winner, atMs: c.resolvedAtMs, challengerScore: t.challenger, holderScore: t.holder }].slice(-8) });
}

},
"./logistics":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cargoBonus = exports.travelReduction = exports.routeRange = exports.homeLevel = exports.station = exports.STATION_LEVELS = exports.validRegion = exports.regionAt = exports.REGION_COUNT = exports.REGION_SIZE = void 0;
exports.routeProfile = routeProfile;
exports.validRouteProfile = validRouteProfile;
exports.recordDelivery = recordDelivery;
exports.stationQuote = stationQuote;
exports.finishStation = finishStation;
exports.logisticsView = logisticsView;
exports.checkLogistics = checkLogistics;
exports.REGION_SIZE = 250, exports.REGION_COUNT = 16;
const regionAt = (x, y) => Math.floor(y / exports.REGION_SIZE) * 4 + Math.floor(x / exports.REGION_SIZE);
exports.regionAt = regionAt;
const validRegion = (n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < exports.REGION_COUNT;
exports.validRegion = validRegion;
const keys = ['wheat', 'iron', 'gold'];
const res = (wheat = 0, iron = 0, gold = 0) => ({ wheat, iron, gold });
const cap = 1_000_000_000_000;
const sum = (r) => keys.reduce((a, k) => a + r[k], 0);
const stage = (castle, inn, trips, types, delivered, minutes, w, i, g) => ({ castle, inn, trips, types, delivered, durationMs: minutes * 60000, cost: res(w, i, g) });
exports.STATION_LEVELS = [stage(3, 0, 3, 2, 600, 5, 1200, 900, 300), stage(7, 1, 8, 3, 2400, 20, 3500, 2800, 900), stage(12, 2, 16, 3, 8000, 60, 9000, 7000, 2500), stage(18, 3, 30, 3, 20000, 180, 22000, 18000, 6000)];
const empty = () => ({ level: 0, trips: res(), delivered: res() });
const station = (s, region) => s.logistics?.[String(region)] ?? empty();
exports.station = station;
const homeLevel = (s) => s.home ? (0, exports.station)(s, (0, exports.regionAt)(s.home.x, s.home.y)).level : 0;
exports.homeLevel = homeLevel;
const routeRange = (level = 0) => 64 + 24 * level;
exports.routeRange = routeRange;
const travelReduction = (p) => 5 * p.stationLevel + 2 * p.roadLevels;
exports.travelReduction = travelReduction;
const cargoBonus = (p) => 5 * p.stationLevel;
exports.cargoBonus = cargoBonus;
function roadLevels(s) { if (!s.home)
    return 0; const region = (0, exports.regionAt)(s.home.x, s.home.y); return Object.entries(s.province?.entries ?? {}).filter(([k, v]) => /^ROADS_V1:[1-4]$/.test(k) && v.region === region && v.claimedAtMs !== null).length; }
function routeProfile(s, x, y) { return { version: 1, homeLevel: (0, exports.homeLevel)(s), stationLevel: (0, exports.station)(s, (0, exports.regionAt)(x, y)).level, roadLevels: roadLevels(s) }; }
function validRouteProfile(s, p, x, y, historical = false) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).length !== 4)
        return false;
    const a = p, cur = routeProfile(s, x, y);
    return a.version === 1 && ['homeLevel', 'stationLevel', 'roadLevels'].every(k => Number.isInteger(a[k]) && a[k] >= 0 && (historical && k !== 'stationLevel' || a[k] <= cur[k]) && a[k] <= 4);
}
function recordDelivery(s, x, y, resource, amount) {
    if (amount <= 0)
        return;
    const region = String((0, exports.regionAt)(x, y)), data = s.logistics ?? (s.logistics = {}), v = data[region] ?? (data[region] = empty());
    // Saturating storage keeps long-running kingdoms well within exact JS integers.
    v.trips[resource] = Math.min(cap, v.trips[resource] + 1);
    v.delivered[resource] = Math.min(cap, v.delivered[resource] + amount);
}
function meets(s, v, q) {
    return s.buildings.CASTLE >= q.castle && (s.heritage?.CARAVANSERAI ?? 0) >= q.inn && sum(v.trips) >= q.trips && keys.filter(k => v.trips[k] > 0).length >= q.types && sum(v.delivered) >= q.delivered;
}
function stationQuote(s, region) {
    if (!(0, exports.validRegion)(region))
        return null;
    const v = (0, exports.station)(s, region), q = exports.STATION_LEVELS[v.level];
    if (!q)
        return null;
    const met = !!s.home && meets(s, v, q), affordable = keys.every(k => s.resources[k] >= q.cost[k]), busy = s.jobs.some(j => j.kind === 'LOGISTICS');
    return { ...q, level: v.level + 1, met, affordable, busy, eligible: met && affordable && !busy };
}
function finishStation(s, j) {
    const region = Number(j.target), q = stationQuote(s, region), v = s.logistics?.[j.target];
    if (!v || !q || !q.met || q.level !== j.amount)
        throw Error('STATE_INCONSISTENT');
    v.level = j.amount;
}
function logisticsView(s) {
    return { joined: !!s.home, homeRegion: s.home ? (0, exports.regionAt)(s.home.x, s.home.y) : null, range: (0, exports.routeRange)((0, exports.homeLevel)(s)), roadLevels: roadLevels(s), regions: Array.from({ length: exports.REGION_COUNT }, (_, region) => {
            const v = (0, exports.station)(s, region), next = stationQuote(s, region), minX = (region % 4) * exports.REGION_SIZE, minY = Math.floor(region / 4) * exports.REGION_SIZE;
            const reachable = !!s.home && Math.max(0, minX - s.home.x, s.home.x - (minX + exports.REGION_SIZE - 1), minY - s.home.y, s.home.y - (minY + exports.REGION_SIZE - 1)) <= (0, exports.routeRange)((0, exports.homeLevel)(s));
            return { region, reachable, ...v, totalTrips: sum(v.trips), totalDelivered: sum(v.delivered), types: keys.filter(k => v.trips[k] > 0).length, travelReduction: v.level * 5, cargoBonus: v.level * 5, next, job: s.jobs.find(j => j.kind === 'LOGISTICS' && j.target === String(region)) ?? null };
        }) };
}
function checkLogistics(s) {
    const need = (ok) => { if (!ok)
        throw Error('LOGISTICS_INTEGRITY'); };
    const valid = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= cap;
    let total = 0;
    if (s.logistics !== undefined) {
        need(s.home && s.logistics && typeof s.logistics === 'object' && !Array.isArray(s.logistics));
        for (const [k, v] of Object.entries(s.logistics)) {
            need((0, exports.validRegion)(Number(k)) && String(Number(k)) === k && v && Object.keys(v).length === 3 && Number.isInteger(v.level) && v.level >= 0 && v.level <= 4);
            for (const r of [v.trips, v.delivered])
                need(r && typeof r === 'object' && !Array.isArray(r) && Object.keys(r).length === 3 && keys.every(key => valid(r[key])));
            for (const key of keys)
                need(v.delivered[key] >= v.trips[key] && ((v.trips[key] === 0) === (v.delivered[key] === 0)) && v.delivered[key] / Math.max(1, v.trips[key]) <= (key === 'gold' ? 1440 : 4320));
            need(sum(v.trips) > 0);
            total += sum(v.trips);
            if (v.level)
                need(meets(s, v, exports.STATION_LEVELS[v.level - 1]));
        }
    }
    need(total <= (s.activities?.counts.explore ?? 0));
    const jobs = s.jobs.filter(j => j.kind === 'LOGISTICS');
    need(jobs.length <= 1);
    for (const j of jobs) {
        const region = Number(j.target), q = stationQuote(s, region);
        need(q && q.met && String(region) === j.target && j.amount === q.level && j.endsAtMs <= j.startsAtMs + q.durationMs && j.endsAtMs >= j.startsAtMs && keys.every(k => j.cost[k] === q.cost[k]));
    }
}

},
"./maintenance":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.eligibleAt = exports.MAX_REGISTRY_LANES = exports.LANES = exports.lanesFor = exports.WORKERS = exports.MAX_MAINTENANCE_BATCH = exports.MAX_LANES_PER_TICK = exports.LEASE_MS = void 0;
exports.readLane = readLane;
exports.claimLane = claimLane;
exports.finishLane = finishLane;
// Persistent scheduling metadata only; domain workers retain their own transactional idempotency.
const kingdoms_1 = require("./kingdoms");
exports.LEASE_MS = 10 * 60_000, exports.MAX_LANES_PER_TICK = 4, exports.MAX_MAINTENANCE_BATCH = 8;
exports.WORKERS = ['CITY', 'RALLY', 'SUPPORT', 'WORLD', 'GOVERNANCE', 'PERSONAL'];
const lanesFor = (ids) => [...ids.flatMap(id => exports.WORKERS.map(worker => ({ id: id + '-' + worker, realm: id, worker }))), { id: 'global-COMPENSATION', realm: null, worker: 'COMPENSATION' }];
exports.lanesFor = lanesFor;
exports.LANES = (0, exports.lanesFor)(kingdoms_1.KINGDOMS.map(k => k.id));
exports.MAX_REGISTRY_LANES = kingdoms_1.MAX_KINGDOMS * exports.WORKERS.length + 1;
const fail = () => { throw Error('MAINTENANCE_STATE_INTEGRITY'); };
const int = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const nullableTime = (v) => v === null || int(v);
const exact = (v, keys) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const tokenOk = (v) => typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v);
const countsOk = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 20 && Object.entries(v).every(([k, n]) => /^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(k) && int(n));
const at = (v) => { if (!int(v))
    return fail(); return v; };
function readLane(lane, raw) {
    if (raw === undefined)
        return { version: 1, id: lane.id, epoch: 0, lease: null, nextAtMs: 0, lastStartAtMs: null, lastFinishAtMs: null, lastSuccessAtMs: null, failures: 0, recoveries: 0, lastFailure: null, lastCounts: null };
    const s = raw;
    if (!exact(s, ['version', 'id', 'epoch', 'lease', 'nextAtMs', 'lastStartAtMs', 'lastFinishAtMs', 'lastSuccessAtMs', 'failures', 'recoveries', 'lastFailure', 'lastCounts']) || s.version !== 1 || s.id !== lane.id || !int(s.epoch) || !int(s.nextAtMs) || !nullableTime(s.lastStartAtMs) || !nullableTime(s.lastFinishAtMs) || !nullableTime(s.lastSuccessAtMs) || !int(s.failures) || s.failures > 12 || !int(s.recoveries) || s.recoveries > s.epoch || !(s.lastFailure === null || typeof s.lastFailure === 'string' && /^[A-Z_]{1,48}$/.test(s.lastFailure)) || !(s.lastCounts === null || countsOk(s.lastCounts)))
        return fail();
    if (s.lease !== null && (!exact(s.lease, ['token', 'untilMs']) || !tokenOk(s.lease.token) || !int(s.lease.untilMs) || s.lastStartAtMs === null || s.lease.untilMs !== s.lastStartAtMs + exports.LEASE_MS || s.epoch === 0))
        return fail();
    if (s.lastSuccessAtMs !== null && (s.lastFinishAtMs === null || s.lastSuccessAtMs > s.lastFinishAtMs) || s.lastFinishAtMs !== null && (s.lastStartAtMs === null || s.lastFinishAtMs > s.lastStartAtMs && s.lease !== null))
        return fail();
    return s;
}
const eligibleAt = (s) => s.lease ? s.lease.untilMs : s.nextAtMs;
exports.eligibleAt = eligibleAt;
function claimLane(lane, prior, token, now) {
    if (!tokenOk(token) || !int(now) || now > Number.MAX_SAFE_INTEGER - exports.LEASE_MS)
        return fail();
    if ((0, exports.eligibleAt)(prior) > now)
        return null;
    return readLane(lane, { ...prior, epoch: at(prior.epoch + 1), lease: { token, untilMs: now + exports.LEASE_MS }, lastStartAtMs: now, recoveries: at(prior.recoveries + Number(prior.lease !== null)) });
}
function finishLane(lane, prior, epoch, token, now, counts, batch) {
    if (!int(now) || !int(batch) || batch < 1 || batch > exports.MAX_MAINTENANCE_BATCH || counts !== null && !countsOk(counts))
        return fail();
    if (!prior.lease || prior.epoch !== epoch || prior.lease.token !== token || now >= prior.lease.untilMs || now < prior.lastStartAtMs)
        return null;
    const partial = counts !== null && Object.entries(counts).some(([k, v]) => /failed$|quarantined$/i.test(k) && v > 0), ok = counts !== null && !partial;
    const failures = ok ? 0 : Math.min(12, prior.failures + 1);
    const delay = ok ? (lane.worker === 'COMPENSATION' ? 300_000 : (counts.examined ?? 0) >= batch ? 5_000 : 30_000) : Math.min(300_000, 5_000 * 2 ** (failures - 1));
    return readLane(lane, { ...prior, lease: null, nextAtMs: at(now + delay), lastFinishAtMs: now, lastSuccessAtMs: ok ? now : prior.lastSuccessAtMs, failures, lastFailure: ok ? null : partial ? 'WORKER_PARTIAL_FAILURE' : 'WORKER_EXCEPTION', lastCounts: counts });
}

},
"./marchBoosts":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validTravelPhase = exports.validMarchBoostItem = exports.MARCH_BOOST_RULES = void 0;
exports.travelTimeline = travelTimeline;
exports.sameBoosts = sameBoosts;
exports.boostOptions = boostOptions;
exports.spendBoost = spendBoost;
exports.MARCH_BOOST_RULES = { items: { SPEED_5M: { percent: 25, capMs: 300000 }, SPEED_15M: { percent: 50, capMs: 900000 } }, maxPerLeg: 5, minOutboundMs: 15000, minReturnMs: 5000, progressScale: 1000000 };
const validMarchBoostItem = (v) => typeof v === 'string' && Object.hasOwn(exports.MARCH_BOOST_RULES.items, v);
exports.validMarchBoostItem = validMarchBoostItem;
const validTravelPhase = (v) => v === 'OUTBOUND' || v === 'RETURN';
exports.validTravelPhase = validTravelPhase;
const fail = (r) => { throw Error('MARCH_BOOST_' + r); };
const integer = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const scale = exports.MARCH_BOOST_RULES.progressScale;
function shortened(end, now, item, phase) { const remaining = end - now, c = exports.MARCH_BOOST_RULES.items[item], min = phase === 'OUTBOUND' ? exports.MARCH_BOOST_RULES.minOutboundMs : exports.MARCH_BOOST_RULES.minReturnMs; return Math.max(0, Math.min(Math.floor(remaining * c.percent / 100), c.capMs, remaining - min)); }
function advance(start, end, done, now) { if (now <= start)
    return done; if (now >= end)
    return scale; return done + Math.floor((scale - done) * (now - start) / (end - start)); }
// Replay the exact bounded trail. Both records and participant mirrors use this validator.
function travelTimeline(start, baseEnd, trail, phase) {
    if (!integer(start) || !integer(baseEnd) || baseEnd <= start || trail !== undefined && (!Array.isArray(trail) || trail.length < 1 || trail.length > exports.MARCH_BOOST_RULES.maxPerLeg))
        return fail('INTEGRITY');
    let end = baseEnd, anchor = start, progress = 0;
    for (const s of trail ?? []) {
        if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).length !== 3 || !Object.hasOwn(s, 'atMs') || !Object.hasOwn(s, 'item') || !Object.hasOwn(s, 'endsAtMs') || !integer(s.atMs) || s.atMs < anchor || s.atMs >= end || !(0, exports.validMarchBoostItem)(s.item) || !integer(s.endsAtMs))
            return fail('INTEGRITY');
        const saved = shortened(end, s.atMs, s.item, phase);
        if (saved <= 0 || s.endsAtMs !== end - saved)
            return fail('INTEGRITY');
        progress = advance(anchor, end, progress, s.atMs);
        anchor = s.atMs;
        end = s.endsAtMs;
    }
    return { end, anchor, progress, at: (now) => advance(anchor, end, progress, now) };
}
function sameBoosts(a, b) { return (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((s, i) => s.atMs === b[i].atMs && s.item === b[i].item && s.endsAtMs === b[i].endsAtMs); }
function boostOptions(s, start, baseEnd, trail, phase, now) {
    const t = travelTimeline(start, baseEnd, trail, phase);
    if (now < t.anchor || now >= t.end || (trail?.length ?? 0) >= exports.MARCH_BOOST_RULES.maxPerLeg)
        return [];
    return Object.keys(exports.MARCH_BOOST_RULES.items).map(item => ({ item, count: s.inventory[item], percent: exports.MARCH_BOOST_RULES.items[item].percent, savedMs: shortened(t.end, now, item, phase), beforeEndMs: t.end, endsAtMs: t.end - shortened(t.end, now, item, phase) })).filter(q => q.count > 0 && q.savedMs > 0);
}
function spendBoost(s, start, baseEnd, trail, phase, item, now) {
    if (!(0, exports.validMarchBoostItem)(item) || !(0, exports.validTravelPhase)(phase))
        return fail('ITEM');
    const t = travelTimeline(start, baseEnd, trail, phase);
    if (now < t.anchor || now >= t.end)
        return fail('NOT_READY');
    if ((trail?.length ?? 0) >= exports.MARCH_BOOST_RULES.maxPerLeg)
        return fail('LIMIT');
    if (s.inventory[item] <= 0)
        return fail('ITEM_NOT_OWNED');
    const savedMs = shortened(t.end, now, item, phase);
    if (savedMs <= 0)
        return fail('MINIMUM');
    const endsAtMs = t.end - savedMs, steps = [...(trail ?? []), { atMs: now, item, endsAtMs }];
    s.inventory[item]--;
    return { phase, item, savedMs, beforeEndMs: t.end, endsAtMs, steps };
}

},
"./marchDeadlines":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MARCH_DEADLINE_BATCH = void 0;
exports.marchReturnAt = marchReturnAt;
exports.marchDeadline = marchDeadline;
exports.checkMarchDeadline = checkMarchDeadline;
exports.verifyMarchDeadline = verifyMarchDeadline;
exports.checkMarchRetry = checkMarchRetry;
exports.retryMarchDeadline = retryMarchDeadline;
const marchBoosts_1 = require("./marchBoosts");
// Private server work queue; no account, phone clock or client payload may enqueue a task.
// New battles are queued in their launch transaction. Legacy battles join at their next resolution.
const alliance_1 = require("./alliance");
const kingdoms_1 = require("./kingdoms");
const cityMarch_1 = require("./cityMarch");
exports.MARCH_DEADLINE_BATCH = 20;
function marchReturnAt(r) { if (r.resolution === null || r.closedAtMs === null)
    throw Error('MARCH_DEADLINE_INTEGRITY'); return (0, marchBoosts_1.travelTimeline)(r.closedAtMs, (0, cityMarch_1.cityReturnBase)(r, r.closedAtMs, r.resolution === 'RECALLED'), r.returnBoosts, 'RETURN').end; }
function marchDeadline(r) {
    if (!(0, kingdoms_1.validKingdom)(r.realm))
        throw Error('MARCH_DEADLINE_INTEGRITY');
    return { id: r.id, realm: r.realm, attackerUid: r.attackerUid, phase: r.resolution === null ? 'ARRIVAL' : 'RETURN', dueAtMs: r.resolution === null ? r.arriveAtMs : marchReturnAt(r) };
}
function checkMarchDeadline(raw, id, realm) {
    const t = raw;
    const keys = ['id', 'realm', 'attackerUid', 'phase', 'dueAtMs'];
    if (!t || typeof t !== 'object' || Array.isArray(t) || Object.keys(t).length !== keys.length || !keys.every(k => Object.hasOwn(t, k)) || !(0, alliance_1.validId)(id) || t.id !== id || t.realm !== realm || typeof t.attackerUid !== 'string' || !t.attackerUid || t.attackerUid.includes('/') || t.attackerUid.length > 128 || !['ARRIVAL', 'RETURN'].includes(t.phase) || !Number.isSafeInteger(t.dueAtMs) || t.dueAtMs < 0)
        throw Error('MARCH_DEADLINE_INTEGRITY');
    return t;
}
function verifyMarchDeadline(t, r) { const expected = marchDeadline(r); if (t.id !== expected.id || t.realm !== expected.realm || t.attackerUid !== expected.attackerUid || t.phase !== expected.phase || t.dueAtMs !== expected.dueAtMs)
    throw Error('MARCH_DEADLINE_INTEGRITY'); }
function checkMarchRetry(raw, id, realm) {
    const r = raw;
    if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).length !== 4 || !['version', 'task', 'runAtMs', 'attempts'].every(k => Object.hasOwn(r, k)) || r.version !== 1 || !Number.isSafeInteger(r.attempts) || r.attempts < 1 || r.attempts > 10 || !Number.isSafeInteger(r.runAtMs))
        throw Error('MARCH_RETRY_INTEGRITY');
    const task = checkMarchDeadline(r.task, id, realm);
    if (r.runAtMs <= task.dueAtMs)
        throw Error('MARCH_RETRY_INTEGRITY');
    return r;
}
function retryMarchDeadline(t, priorAttempts, now) {
    if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(priorAttempts) || priorAttempts < 0 || priorAttempts > 10)
        throw Error('MARCH_RETRY_INTEGRITY');
    const attempts = Math.min(10, priorAttempts + 1), runAtMs = Math.max(now, t.dueAtMs) + Math.min(900000, 30000 * 2 ** (attempts - 1));
    return checkMarchRetry({ version: 1, task: t, runAtMs, attempts }, t.id, t.realm);
}

},
"./matchup":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MATCHUP_RULES = void 0;
exports.profileFor = profileFor;
exports.checkProfile = checkProfile;
exports.sameProfile = sameProfile;
exports.matchupBasisPoints = matchupBasisPoints;
exports.resolveMatch = resolveMatch;
exports.checkMatch = checkMatch;
exports.includesSide = includesSide;
exports.matchingSides = matchingSides;
// Abstract game-only class interaction. New adaptive doctrine trades static bonuses for a signed matchup modifier.
// No opponent's profile appears in dispatch quotations.
exports.MATCHUP_RULES = { version: 1, maxBasisPoints: 1200 };
const int = (n, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const sum = (p) => p.infantry + p.cavalry + p.archer;
const fields = (x, names) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === names.length && names.every(k => Object.hasOwn(x, k));
function profileFor(terms, mode) {
    const c = terms.doctrine.counts, scale = mode === 'RALLY_DEFENSE' ? 160 : mode === 'SUPPORT' ? 80 : 100;
    return { infantry: c.INFANTRY, cavalry: c.CAVALRY, archer: c.ARCHER, troopScore: Math.floor((mode === 'ATTACK' ? terms.attack : terms.defense) * scale / 100), adaptive: terms.doctrine.doctrine === 'ADAPTIVE' };
}
function checkProfile(p, score, count, units, doctrine, troopBound = score) {
    const x = p;
    if (!fields(x, ['infantry', 'cavalry', 'archer', 'troopScore', 'adaptive']) || !int(x.infantry, 10000) || !int(x.cavalry, 10000) || !int(x.archer, 10000) || sum(x) > 10000 || !int(x.troopScore, Math.min(score, troopBound)) || typeof x.adaptive !== 'boolean' || sum(x) === 0 && x.troopScore !== 0 || count !== undefined && sum(x) !== count || doctrine !== undefined && x.adaptive !== (doctrine === 'ADAPTIVE'))
        throw Error('MATCHUP_PROFILE_INTEGRITY');
    if (units) {
        let i = 0, c = 0, a = 0;
        for (const [k, n] of Object.entries(units)) {
            if (k.startsWith('INFANTRY:'))
                i += n;
            else if (k.startsWith('CAVALRY:'))
                c += n;
            else if (k.startsWith('ARCHER:'))
                a += n;
        }
        if (i !== x.infantry || c !== x.cavalry || a !== x.archer)
            throw Error('MATCHUP_PROFILE_INTEGRITY');
    }
    return x;
}
function sameProfile(a, b) { return !a || !b ? a === b : a.infantry === b.infantry && a.cavalry === b.cavalry && a.archer === b.archer && a.troopScore === b.troopScore && a.adaptive === b.adaptive; }
const normalize = (s) => ({ score: s.score, profile: { infantry: s.profile.infantry, cavalry: s.profile.cavalry, archer: s.profile.archer, troopScore: s.profile.troopScore, adaptive: s.profile.adaptive } });
const sorted = (xs) => xs.map(normalize).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const aggregate = (xs) => xs.reduce((p, s) => ({ infantry: p.infantry + s.profile.infantry, cavalry: p.cavalry + s.profile.cavalry, archer: p.archer + s.profile.archer, troopScore: 0, adaptive: false }), { infantry: 0, cavalry: 0, archer: 0, troopScore: 0, adaptive: false });
function matchupBasisPoints(own, other) {
    const den = sum(own) * sum(other);
    if (!own.adaptive || !den)
        return 0;
    // Original rock-paper-scissors interaction among fictional game classes.
    const wins = own.infantry * other.cavalry + own.cavalry * other.archer + own.archer * other.infantry;
    const losses = own.infantry * other.archer + own.cavalry * other.infantry + own.archer * other.cavalry;
    return Math.trunc((wins - losses) * exports.MATCHUP_RULES.maxBasisPoints / den);
}
const delta = (p, other) => {
    const bp = matchupBasisPoints(p, other), q = Math.floor(p.troopScore / 10000), r = p.troopScore % 10000;
    return q * bp + Math.trunc(r * bp / 10000);
};
function resolveMatch(attackers, defenders) {
    if (!attackers.length || attackers.length > 5 || !defenders.length || defenders.length > 3)
        throw Error('MATCHUP_SIDE_INTEGRITY');
    const all = [...attackers, ...defenders];
    for (const x of all) {
        if (!x || !int(x.score))
            throw Error('MATCHUP_SIDE_INTEGRITY');
        if (x.profile !== undefined)
            checkProfile(x.profile, x.score);
    }
    // A battle dispatched by an older revision preserves the original exact rules.
    if (all.some(x => x.profile === undefined) || !all.some(x => x.profile.adaptive))
        return undefined;
    const a = sorted(attackers), d = sorted(defenders), ap = aggregate(a), dp = aggregate(d);
    const attackRaw = a.reduce((n, x) => n + x.score, 0), defenseRaw = d.reduce((n, x) => n + x.score, 0);
    const attackDelta = a.reduce((n, x) => n + delta(x.profile, dp), 0), defenseDelta = d.reduce((n, x) => n + delta(x.profile, ap), 0);
    const attackEffective = attackRaw + attackDelta, defenseEffective = defenseRaw + defenseDelta;
    if (!int(attackRaw) || !int(defenseRaw) || !int(attackEffective) || !int(defenseEffective))
        throw Error('MATCHUP_SCORE_INTEGRITY');
    return { version: 1, attackers: a, defenders: d, attackRaw, defenseRaw, attackDelta, defenseDelta, attackEffective, defenseEffective, attackerWon: attackEffective > defenseEffective };
}
function checkMatch(raw, attack, defense, attackerWon) {
    const m = raw;
    if (!fields(m, ['version', 'attackers', 'defenders', 'attackRaw', 'defenseRaw', 'attackDelta', 'defenseDelta', 'attackEffective', 'defenseEffective', 'attackerWon']) || !Array.isArray(m.attackers) || !Array.isArray(m.defenders) || [...m.attackers, ...m.defenders].some(x => !fields(x, ['score', 'profile'])))
        throw Error('MATCHUP_RESULT_INTEGRITY');
    const r = resolveMatch(m.attackers, m.defenders);
    if (!r || m.version !== 1 || m.attackRaw !== attack || m.defenseRaw !== defense || m.attackRaw !== r.attackRaw || m.defenseRaw !== r.defenseRaw || m.attackDelta !== r.attackDelta || m.defenseDelta !== r.defenseDelta || m.attackEffective !== r.attackEffective || m.defenseEffective !== r.defenseEffective || m.attackerWon !== r.attackerWon || attackerWon !== undefined && r.attackerWon !== attackerWon)
        throw Error('MATCHUP_RESULT_INTEGRITY');
    return r;
}
function includesSide(xs, score, profile) { return xs.some(x => x.score === score && sameProfile(x.profile, profile)); }
function matchingSides(a, b) { if (a.length !== b.length || a.some(x => !x.profile) || b.some(x => !x.profile))
    return false; return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b)); }

},
"./military":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.militaryView = militaryView;
const corpsCommand_1 = require("./corpsCommand");
const warLoot_1 = require("./warLoot");
const hospital_1 = require("./hospital");
const cityMarch_1 = require("./cityMarch");
const warProperties_1 = require("./warProperties");
const frontier_1 = require("./frontier");
const trials_1 = require("./trials");
const strategy_1 = require("./strategy");
const realm_1 = require("./realm");
const formations_1 = require("./formations");
const adventures_1 = require("./adventures");
const rewards_1 = require("./rewards");
const keys = ['wheat', 'iron', 'gold'];
const types = ['INFANTRY', 'CAVALRY', 'ARCHER', 'SIEGE'];
function affordability(s, c) { return Math.min(10000, ...keys.map(k => c[k] === 0 ? 10000 : Math.floor(s.resources[k] / c[k]))); }
function option(s, kind, target, limit, stock, unit, unlocked) {
    const queue = (0, strategy_1.jobQueueBusy)(s, kind, target), affordable = affordability(s, unit.cost);
    const max = unlocked && !queue ? Math.min(limit, stock, affordable) : 0;
    const blockers = [];
    if (!unlocked)
        blockers.push('TIER_LOCKED');
    if (queue)
        blockers.push('QUEUE_BUSY');
    if (stock === 0)
        blockers.push(kind === 'TRAIN' ? 'CAMP_CAPACITY' : kind === 'HEAL' ? 'NOT_ENOUGH_WOUNDED' : 'NOT_ENOUGH_AVAILABLE');
    if (affordable === 0)
        blockers.push('INSUFFICIENT_RESOURCES');
    return { limit, stock, affordable, max, costPerUnit: unit.cost, baseMsPerUnit: unit.durationMs, blockers, eligible: max > 0 };
}
const zero = () => ({ stationed: 0, available: 0, wounded: 0, training: 0, healing: 0, promoting: 0, away: 0 });
const personnelJobs = new Set(['TRAIN', 'HEAL', 'HEAL_GROUP', 'PROMOTE']);
function militaryView(s, now) {
    const capacity = (0, strategy_1.camp)(s, now), journeys = [...(0, adventures_1.adventureState)(s).active, ...((0, trials_1.trials)(s).active ? [(0, trials_1.trials)(s).active] : []), ...((0, frontier_1.frontier)(s).active ? [(0, frontier_1.frontier)(s).active] : []), ...(s.wildlife?.active ? [s.wildlife.active] : []), ...(s.landDuty ? [s.landDuty] : []), ...(0, cityMarch_1.cityDuties)(s), ...(s.rallyDuty ? [s.rallyDuty] : []), ...(s.supportDuty ? [s.supportDuty] : [])], totals = zero();
    const tiers = types.flatMap(troop => Array.from({ length: 10 }, (_, i) => {
        const tier = i + 1, key = `${troop}:${tier}`, stack = s.troops[key], counts = zero();
        counts.available = stack?.available ?? 0;
        counts.wounded = stack?.wounded ?? 0;
        counts.stationed = s.standingGarrison?.units[key] ?? 0;
        for (const j of s.jobs) {
            if (j.kind === 'TRAIN' && j.target === key)
                counts.training += j.amount;
            if (j.kind === 'HEAL' && j.target === key)
                counts.healing += j.amount;
            if (j.kind === 'HEAL_GROUP')
                counts.healing += j.treatment?.[key] ?? 0;
            if (j.kind === 'PROMOTE' && j.source === key)
                counts.promoting += j.amount;
        }
        for (const journey of journeys)
            counts.away += journey.units[key] ?? 0;
        for (const field of Object.keys(counts))
            totals[field] += counts[field];
        const gate = (0, realm_1.troopTierView)(s, troop, tier), stats = (0, strategy_1.troopStats)(troop, tier);
        const train = option(s, 'TRAIN', key, (0, strategy_1.troopBatchLimit)(s, troop, 'TRAIN'), capacity.free, (0, strategy_1.troopWorkTerms)(troop, tier, 1, false), gate.unlocked);
        // Retain healing for legacy tiers even if the new training gate is locked.
        const heal = option(s, 'HEAL', key, (0, strategy_1.troopBatchLimit)(s, troop, 'HEAL'), counts.wounded, (0, strategy_1.troopWorkTerms)(troop, tier, 1, true), true);
        const promotions = troop === 'SIEGE' || counts.available === 0 ? [] : Array.from({ length: 10 - tier }, (_, i) => {
            const toTier = tier + i + 1, target = `${troop}:${toTier}`, next = (0, realm_1.troopTierView)(s, troop, toTier);
            return { toTier, requiredNormal: next.requiredNormal, requiredHazm: next.requiredHazm, ...option(s, 'PROMOTE', target, (0, strategy_1.troopBatchLimit)(s, troop, 'PROMOTE'), counts.available, (0, realm_1.promotionTerms)(troop, tier, toTier, 1), next.unlocked) };
        });
        return { key, troop, ...gate, stats, counts, train, heal, promotions };
    })).filter(r => r.troop !== 'SIEGE' || Object.values(r.counts).some(n => n > 0));
    const occupied = totals.available + totals.wounded + totals.healing + totals.promoting + totals.away + totals.stationed, reserved = totals.training;
    if (occupied !== capacity.occupied || reserved !== capacity.reserved || !Number.isSafeInteger(occupied + reserved))
        throw Error('MILITARY_LEDGER_INTEGRITY');
    const formations = [1, 2, 3].map(slot => {
        const f = (0, formations_1.formationSummary)(s, slot), away = journeys.some(j => j.slot === slot) || s.standingGarrison?.slot === slot, heroAway = f.hero > 0 && (journeys.some(j => j.hero === f.hero) || s.standingGarrison?.hero === f.hero);
        const blockers = [];
        if (f.count === 0)
            blockers.push('EMPTY_FORMATION');
        if (f.count > f.capacity)
            blockers.push('FORMATION_CAPACITY');
        if (f.units.some(u => u.available < u.count))
            blockers.push('NOT_ENOUGH_AVAILABLE');
        if (f.hero === 0)
            blockers.push('HERO_REQUIRED');
        if (away || heroAway)
            blockers.push('FORMATION_OR_HERO_AWAY');
        return { ...f, score: (0, adventures_1.journeyScore)(s, slot), away, heroAway, operational: f.ready && f.hero > 0 && !away && !heroAway, blockers };
    });
    const claimed = new Set(s.claimedMilestones ?? []);
    const milestones = Object.entries(rewards_1.MILESTONES).map(([id, m]) => ({ ...m, id, claimed: claimed.has(id), ready: s.buildings.CASTLE >= m.castle && !claimed.has(id) }));
    const command = (0, corpsCommand_1.corpsCommandView)(s, now);
    if (command.away !== totals.away || command.stationed !== totals.stationed)
        throw Error('MILITARY_LEDGER_INTEGRITY');
    return { command, treasuryProtection: (0, warLoot_1.protectionView)(s), hospital: (0, hospital_1.hospitalView)(s, now), warCorps: (0, warProperties_1.warCorpsView)(s, now), milestones, totals, camp: capacity, overCapacity: Math.max(0, occupied + reserved - capacity.capacity),
        tiers, formations, jobs: s.jobs.filter(j => personnelJobs.has(j.kind) || j.kind === 'HERO' || j.kind === 'WEAPON'), away: journeys.length };
}

},
"./occasionForecasts":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OCCASION_DEADLINE_BATCH = exports.OCCASION_FORECAST_LIMIT = void 0;
exports.checkOccasionForecast = checkOccasionForecast;
exports.updateOccasionForecast = updateOccasionForecast;
exports.closeOccasionForecast = closeOccasionForecast;
exports.checkOccasionFinal = checkOccasionFinal;
exports.retryOccasionForecast = retryOccasionForecast;
exports.forecastView = forecastView;
exports.checkOccasionHistory = checkOccasionHistory;
exports.appendOccasionHistory = appendOccasionHistory;
// Bounded server-owned projection of existing accepted work at the occasion cutoff.
// Unlike actual personal achievements a projection may decrease after cancellation.
const occasions_1 = require("./occasions");
const kingdoms_1 = require("./kingdoms");
exports.OCCASION_FORECAST_LIMIT = 500, exports.OCCASION_DEADLINE_BATCH = 20;
const fail = () => { throw Error('OCCASION_FORECAST_INTEGRITY'); };
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const hash = (x) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const identity = (w) => ({ template: w.template, startAtMs: w.startAtMs, endAtMs: w.endAtMs });
function verifyWindow(w, id) { if ((0, occasions_1.windowId)((0, occasions_1.checkedWindow)(w)) !== id)
    return fail(); }
function checkOccasionForecast(raw, id, realm) {
    const f = raw;
    if (!exact(f, ['id', 'realm', 'window', 'revision', 'marks', 'runAtMs', 'attempts']) || f.id !== id || f.realm !== realm || !(0, kingdoms_1.validKingdom)(realm) || !plain(f.marks) || Object.keys(f.marks).length > exports.OCCASION_FORECAST_LIMIT || !int(f.revision, Object.keys(f.marks).length) || !int(f.attempts, 0, 10))
        return fail();
    verifyWindow(f.window, id);
    if (!int(f.runAtMs, f.window.endAtMs))
        return fail();
    for (const [k, m] of Object.entries(f.marks))
        if (!hash(k) || !exact(m, ['joinedAtMs', 'actual', 'projected']) || !int(m.joinedAtMs, f.window.startAtMs, f.window.endAtMs - 1) || !int(m.actual, 0, 3) || !int(m.projected, m.actual, 3))
            return fail();
    return f;
}
function updateOccasionForecast(raw, realm, e, id, projected, now) {
    if (!hash(id) || !int(now, e.joinedAtMs, e.endAtMs - 1) || !int(e.achieved, 0, 3) || !int(projected, e.achieved, 3))
        return fail();
    const event = e.id, w = identity(e);
    verifyWindow(w, event);
    const f = raw ? checkOccasionForecast(raw, event, realm) : { id: event, realm, window: w, revision: 0, marks: {}, runAtMs: w.endAtMs, attempts: 0 };
    const prior = f.marks[id];
    if (prior && (prior.joinedAtMs !== e.joinedAtMs || prior.actual > e.achieved))
        return fail();
    if (!prior && Object.keys(f.marks).length >= exports.OCCASION_FORECAST_LIMIT)
        throw Error('OCCASION_FORECAST_LIMIT');
    if (prior && prior.actual === e.achieved && prior.projected === projected)
        return { forecast: f, changed: false };
    return { forecast: checkOccasionForecast({ ...f, revision: f.revision + 1, marks: { ...f.marks, [id]: { joinedAtMs: e.joinedAtMs, actual: e.achieved, projected } } }, event, realm), changed: true };
}
function totals(f) { const rows = Object.values(f.marks), sum = (key) => [1, 2, 3].map(i => rows.filter(m => m[key] >= i).length); return { participants: rows.length, actual: sum('actual'), projected: sum('projected') }; }
function closeOccasionForecast(f, now) {
    checkOccasionForecast(f, f.id, f.realm);
    if (now < f.window.endAtMs)
        throw Error('OCCASION_FORECAST_NOT_READY');
    const t = totals(f);
    return checkOccasionFinal({ id: f.id, realm: f.realm, window: f.window, closedAtMs: f.window.endAtMs, participants: t.participants, tiers: t.projected, revision: f.revision }, f.id, f.realm);
}
function checkOccasionFinal(raw, id, realm) {
    const a = raw;
    if (!exact(a, ['id', 'realm', 'window', 'closedAtMs', 'participants', 'tiers', 'revision']) || a.id !== id || a.realm !== realm || !(0, kingdoms_1.validKingdom)(realm) || !int(a.participants, 0, exports.OCCASION_FORECAST_LIMIT) || !int(a.revision, a.participants) || !Array.isArray(a.tiers) || a.tiers.length !== 3)
        return fail();
    verifyWindow(a.window, id);
    if (a.closedAtMs !== a.window.endAtMs)
        return fail();
    let max = a.participants;
    for (const n of a.tiers) {
        if (!int(n, 0, max))
            return fail();
        max = n;
    }
    return a;
}
function retryOccasionForecast(f, now) { const attempts = Math.min(10, f.attempts + 1); return { ...f, attempts, runAtMs: Math.max(now, f.window.endAtMs) + Math.min(900000, 30000 * 2 ** (attempts - 1)) }; }
function forecastView(f, a, now) {
    if (f && a)
        return fail();
    if (a)
        return { id: a.id, status: 'FINALIZED', participants: a.participants, tiers: a.tiers, closedAtMs: a.closedAtMs, milestones: a.tiers.map((count, i) => ({ tier: i + 1, count, target: occasions_1.COMMUNITY_TARGETS[i], reached: count >= occasions_1.COMMUNITY_TARGETS[i] })) };
    if (!f)
        return null;
    const t = totals(f);
    return { id: f.id, status: now >= f.window.endAtMs ? 'AWAITING_FINALIZATION' : 'PROJECTED', participants: t.participants, tiers: t.projected, actual: t.actual, closedAtMs: f.window.endAtMs, milestones: t.projected.map((count, i) => ({ tier: i + 1, count, target: occasions_1.COMMUNITY_TARGETS[i], reached: count >= occasions_1.COMMUNITY_TARGETS[i] })) };
}
const FINAL_HISTORY_LIMIT = 8;
function checkOccasionHistory(raw, realm) {
    if (raw === undefined)
        return { revision: 0, events: [] };
    const h = raw;
    if (!exact(h, ['revision', 'events']) || !int(h.revision) || !Array.isArray(h.events) || h.events.length !== Math.min(h.revision, FINAL_HISTORY_LIMIT))
        return fail();
    let cutoff = -1;
    const ids = new Set();
    for (const a of h.events) {
        checkOccasionFinal(a, a.id, realm);
        if (a.closedAtMs < cutoff || ids.has(a.id))
            return fail();
        ids.add(a.id);
        cutoff = a.closedAtMs;
    }
    return h;
}
function appendOccasionHistory(h, a) {
    if (h.events.some(e => e.id === a.id))
        return fail();
    return checkOccasionHistory({ revision: h.revision + 1, events: [...h.events, a].sort((x, y) => x.closedAtMs - y.closedAtMs || x.id.localeCompare(y.id)).slice(-FINAL_HISTORY_LIMIT) }, a.realm);
}

},
"./occasions":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMMUNITY_TARGETS = exports.validEventId = exports.windowId = exports.occasionTemplate = exports.OCCASIONS = void 0;
exports.checkedWindow = checkedWindow;
exports.checkCalendar = checkCalendar;
exports.nextCalendar = nextCalendar;
exports.defaultCalendar = defaultCalendar;
exports.foundingCalendar = foundingCalendar;
exports.checkOccasions = checkOccasions;
exports.enrollOccasion = enrollOccasion;
exports.recordOccasion = recordOccasion;
exports.occasionGift = occasionGift;
exports.occasionHonors = occasionHonors;
exports.occasionView = occasionView;
exports.emptyPublic = emptyPublic;
exports.checkPublic = checkPublic;
exports.publicUpdate = publicUpdate;
exports.publicView = publicView;
const realm_1 = require("./realm");
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
const stage = (requires, reward) => ({ requires, reward });
exports.OCCASIONS = [
    { id: 'BUILDERS_CONGRESS_V1', castle: 1, realm: 1, stages: [stage({ build: 1, collect: 500 }, gift(700, 500, 200, { SPEED_BUILD_15M: 1 })), stage({ build: 3, collect: 2500 }, gift(1500, 1300, 400, { SPEED_BUILD_15M: 2 })), stage({ build: 6, collect: 7500 }, gift(3500, 3000, 900, { FORGE_MATERIAL: 2 }))] },
    { id: 'HARVEST_FAIR_V1', castle: 1, realm: 1, stages: [stage({ collect: 1500, build: 1 }, gift(600, 700, 200, { SPEED_5M: 2 })), stage({ collect: 6000, build: 3 }, gift(1800, 2100, 550, { SPEED_30M: 1 })), stage({ collect: 18000, build: 5 }, gift(4000, 4500, 1200, { REFINE_MATERIAL: 2 }))] },
    { id: 'SCHOLARS_FORUM_V1', castle: 2, realm: 2, stages: [stage({ research: 1, collect: 1000 }, gift(600, 800, 250, { SPEED_RESEARCH_15M: 1 })), stage({ research: 3, collect: 5000 }, gift(1800, 2300, 600, { SPEED_RESEARCH_15M: 2 })), stage({ research: 6, collect: 15000 }, gift(4200, 5000, 1400, { HERO_XP_BOOK: 3 }))] },
    { id: 'CARAVAN_FAIR_V1', castle: 2, realm: 2, stages: [stage({ explore: 1, collect: 1000 }, gift(700, 700, 350, { FORGE_MATERIAL: 1 })), stage({ explore: 3, collect: 5000 }, gift(2000, 2000, 850, { SPEED_30M: 1 })), stage({ explore: 6, collect: 15000 }, gift(4500, 4500, 2000, { REFINE_MATERIAL: 2 }))] },
    { id: 'ROYAL_MUSTER_FAIR_V1', castle: 3, realm: 3, stages: [stage({ train: 50, promote: 10 }, gift(1000, 650, 300, { SPEED_TRAIN_15M: 1 })), stage({ train: 200, promote: 50 }, gift(2400, 1800, 700, { SPEED_PROMOTE_15M: 2 })), stage({ train: 600, promote: 200 }, gift(5500, 4500, 1600, { DEVELOPMENT_MEDAL: 1 }))] },
    { id: 'HERO_REVIEW_V1', castle: 4, realm: 4, stages: [stage({ hero: 1, research: 1 }, gift(700, 700, 350, { HERO_XP_BOOK: 2 })), stage({ hero: 3, research: 3 }, gift(2200, 2200, 900, { HERO_XP_BOOK: 3 })), stage({ hero: 6, research: 6 }, gift(4800, 4800, 1800, { REFINE_MATERIAL: 3 }))] }
];
const occasionTemplate = (id) => exports.OCCASIONS.find(t => t.id === id);
exports.occasionTemplate = occasionTemplate;
const HOUR = 3600000, CYCLE = 72 * HOUR, DURATION = 48 * HOUR, HISTORY = 10;
const fail = (reason) => { throw Error(reason); };
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const windowId = (w) => w.template + '-' + w.startAtMs + '-' + w.endAtMs;
exports.windowId = windowId;
const validEventId = (id) => typeof id === 'string' && id.length <= 100 && /^[A-Z_0-9]+-[0-9]+-[0-9]+$/.test(id);
exports.validEventId = validEventId;
const key = (t, i) => t + ':' + i;
const allKeys = new Set(exports.OCCASIONS.flatMap(t => t.stages.map((_, i) => key(t.id, i + 1))));
function checkedWindow(x) {
    if (!exact(x, ['template', 'startAtMs', 'endAtMs']) || !(0, exports.occasionTemplate)(x.template) || !int(x.startAtMs) || !int(x.endAtMs) || x.endAtMs - x.startAtMs < 24 * HOUR || x.endAtMs - x.startAtMs > 7 * 24 * HOUR)
        return fail('OCCASION_CALENDAR_INTEGRITY');
    return x;
}
function checkCalendar(x) {
    if (!exact(x, ['version', 'revision', 'windows']) || x.version !== 1 || !int(x.revision, 1) || !Array.isArray(x.windows) || x.windows.length > 24)
        return fail('OCCASION_CALENDAR_INTEGRITY');
    let end = -1;
    for (const raw of x.windows) {
        const w = checkedWindow(raw);
        if (w.startAtMs < end)
            return fail('OCCASION_CALENDAR_INTEGRITY');
        end = w.endAtMs;
    }
    return x;
}
/** Only future windows may be introduced. A currently open one retains its exact terms. */
function nextCalendar(previous, future, expectedRevision, now) {
    if (!int(now) || !int(expectedRevision) || expectedRevision !== (previous?.revision ?? 0) || !Array.isArray(future))
        return fail('OCCASION_CALENDAR_CONFLICT');
    const current = (previous ? checkCalendar(previous).windows : defaultCalendar(now)).find(w => w.startAtMs <= now && now < w.endAtMs);
    const futureWindows = future.map(checkedWindow);
    if (futureWindows.some(w => w.startAtMs <= now))
        return fail('OCCASION_CALENDAR_FUTURE_ONLY');
    return checkCalendar({ version: 1, revision: expectedRevision + 1, windows: [...(current ? [current] : []), ...futureWindows] });
}
function defaultCalendar(now) {
    if (!int(now, 0, Number.MAX_SAFE_INTEGER - 5 * CYCLE))
        return fail('INVALID_TIME');
    const cycle = Math.floor(now / CYCLE);
    return Array.from({ length: 5 }, (_, i) => cycle + i - 1).filter(i => i >= 0).map(i => ({ template: exports.OCCASIONS[i % exports.OCCASIONS.length].id, startAtMs: i * CYCLE, endAtMs: i * CYCLE + DURATION }));
}
/** Each newly founded realm starts at cycle zero, regardless of global calendar age. */
function foundingCalendar(openedAtMs, now) {
    if (!int(openedAtMs, 0, now) || !int(now, 0, Number.MAX_SAFE_INTEGER - 5 * CYCLE))
        return fail('INVALID_TIME');
    const cycle = Math.floor((now - openedAtMs) / CYCLE);
    return Array.from({ length: 5 }, (_, i) => cycle + i - 1).filter(i => i >= 0).map(i => ({ template: exports.OCCASIONS[i % exports.OCCASIONS.length].id, startAtMs: openedAtMs + i * CYCLE, endAtMs: openedAtMs + i * CYCLE + DURATION }));
}
const reached = (t, p) => t.stages.filter(s => Object.entries(s.requires).every(([k, v]) => (p[k] ?? 0) >= v)).length;
function checkEnrollment(x) {
    if (!exact(x, ['template', 'startAtMs', 'endAtMs', 'id', 'joinedAtMs', 'progress', 'achieved']))
        return fail('OCCASION_INTEGRITY');
    const w = checkedWindow({ template: x.template, startAtMs: x.startAtMs, endAtMs: x.endAtMs });
    if (x.id !== (0, exports.windowId)(w) || !int(x.joinedAtMs, w.startAtMs, w.endAtMs - 1) || !plain(x.progress) || !int(x.achieved, 0, 3))
        return fail('OCCASION_INTEGRITY');
    const t = (0, exports.occasionTemplate)(w.template), cap = t.stages[2].requires;
    for (const [k, v] of Object.entries(x.progress))
        if (!Object.hasOwn(cap, k) || !int(v, 1, cap[k]))
            return fail('OCCASION_INTEGRITY');
    if (reached(t, x.progress) !== x.achieved)
        return fail('OCCASION_INTEGRITY');
    return x;
}
function checkOccasions(a, mode) {
    const x = a?.occasions;
    if (x === undefined)
        return;
    if (!exact(x, ['mode', 'active', 'history', 'earned', 'claimed']) || !['PERSONAL', 'SHARED'].includes(x.mode) || (mode && x.mode !== mode) || !Array.isArray(x.history) || x.history.length > HISTORY || !plain(x.earned) || !plain(x.claimed))
        return fail('OCCASION_INTEGRITY');
    const active = checkEnrollment(x.active), observed = {}, observedProgress = {};
    let end = -1;
    for (const raw of [...x.history, active]) {
        const e = checkEnrollment(raw);
        if (e.startAtMs < end)
            return fail('OCCASION_INTEGRITY');
        end = e.endAtMs;
        for (const [k, v] of Object.entries(e.progress))
            observedProgress[k] = (observedProgress[k] ?? 0) + v;
        for (let i = 1; i <= e.achieved; i++)
            observed[key(e.template, i)] = (observed[key(e.template, i)] ?? 0) + 1;
    }
    const earned = x.earned, claimed = x.claimed;
    for (const [k, v] of Object.entries(earned))
        if (!allKeys.has(k) || !int(v, 1, Math.floor(active.endAtMs / (24 * HOUR))))
            return fail('OCCASION_INTEGRITY');
    for (const [k, v] of Object.entries(claimed))
        if (!allKeys.has(k) || !int(v, 1, earned[k] ?? 0))
            return fail('OCCASION_INTEGRITY');
    const required = {};
    let joined = 0;
    for (const t of exports.OCCASIONS) {
        joined += earned[key(t.id, 1)] ?? 0;
        for (let i = 1; i <= 3; i++) {
            const n = earned[key(t.id, i)] ?? 0, next = earned[key(t.id, i + 1)] ?? 0;
            if (n < (observed[key(t.id, i)] ?? 0) || next > n)
                return fail('OCCASION_INTEGRITY');
            for (const [k, v] of Object.entries(t.stages[i - 1].requires))
                required[k] = (required[k] ?? 0) + (n - next) * v;
        }
    }
    if (!int(joined, 0, Math.floor(active.endAtMs / (24 * HOUR))))
        return fail('OCCASION_INTEGRITY');
    for (const k of new Set([...Object.keys(required), ...Object.keys(observedProgress)]))
        if (Math.max(required[k] ?? 0, observedProgress[k] ?? 0) > (a?.counts[k] ?? 0))
            return fail('OCCASION_INTEGRITY');
    return x;
}
function eligible(s, w) { const t = (0, exports.occasionTemplate)(w.template); return s.buildings.CASTLE >= t.castle && (0, realm_1.realmLevelForState)(s) >= t.realm; }
function enrollOccasion(s, id, now, calendar, mode) {
    const w = calendar.find(w => (0, exports.windowId)(w) === id && w.startAtMs <= now && now < w.endAtMs);
    if (!w)
        return fail('OCCASION_WINDOW_CHANGED');
    if (!eligible(s, w))
        return fail('OCCASION_LOCKED');
    const a = s.activities, old = checkOccasions(a, mode);
    if (old && old.active.endAtMs > w.startAtMs)
        return fail('OCCASION_ALREADY_ENROLLED');
    a.occasions = { mode, active: { ...w, id, joinedAtMs: now, progress: {}, achieved: 0 }, history: old ? [...old.history, old.active].slice(-HISTORY) : [], earned: old?.earned ?? {}, claimed: old?.claimed ?? {} };
}
function recordOccasion(a, k, n, at) {
    const l = a.occasions;
    if (!l)
        return;
    const e = l.active;
    if (at < e.joinedAtMs || at >= e.endAtMs || !int(n, 1))
        return;
    const t = (0, exports.occasionTemplate)(e.template), max = t.stages[2].requires[k];
    if (max === undefined)
        return;
    e.progress[k] = Math.min(max, (e.progress[k] ?? 0) + Math.min(n, max));
    const hit = reached(t, e.progress);
    for (let i = e.achieved + 1; i <= hit; i++) {
        const id = key(e.template, i);
        l.earned[id] = (l.earned[id] ?? 0) + 1;
    }
    e.achieved = hit;
}
function occasionGift(a, t, tier, ordinal) {
    const l = checkOccasions(a), r = (0, exports.occasionTemplate)(t), k = key(t, tier);
    if (!l || !r || !int(tier, 1, 3) || (l.claimed[k] ?? 0) + 1 !== ordinal || ordinal > (l.earned[k] ?? 0))
        return fail('OCCASION_REWARD_NOT_AVAILABLE');
    l.claimed[k] = ordinal;
    return r.stages[tier - 1].reward;
}
function occasionHonors(a) {
    const l = checkOccasions(a), earned = l?.earned ?? {};
    return { stages: Object.values(earned).reduce((n, v) => n + v, 0), completed: exports.OCCASIONS.reduce((n, t) => n + (earned[key(t.id, 3)] ?? 0), 0), breadth: exports.OCCASIONS.filter(t => (earned[key(t.id, 3)] ?? 0) > 0).length };
}
function occasionView(s, now, calendar = s.sharedRealmPoints === undefined ? defaultCalendar(now) : []) {
    const l = checkOccasions(s.activities), e = l?.active;
    const windows = calendar.filter(w => w.endAtMs > now).map(w => { const t = (0, exports.occasionTemplate)(w.template); return { ...w, id: (0, exports.windowId)(w), castle: t.castle, realm: t.realm, status: now < w.startAtMs ? 'UPCOMING' : 'OPEN', eligible: eligible(s, w), canEnroll: w.startAtMs <= now && now < w.endAtMs && eligible(s, w) && (!e || e.endAtMs <= w.startAtMs), stages: t.stages }; });
    const active = e ? { ...e, status: now < e.endAtMs ? 'OPEN' : 'CLOSED', stages: (0, exports.occasionTemplate)(e.template).stages.map((st, i) => ({ ...st, tier: i + 1, achieved: e.achieved > i })) } : null;
    const rewards = exports.OCCASIONS.flatMap(t => t.stages.map((st, i) => { const k = key(t.id, i + 1), earned = l?.earned[k] ?? 0, claimed = l?.claimed[k] ?? 0; return { template: t.id, tier: i + 1, earned, claimed, available: earned - claimed, claimNumber: claimed + 1, reward: st.reward }; }));
    return { windows, active, history: l?.history ?? [], honors: occasionHonors(s.activities), rewards, available: rewards.reduce((n, r) => n + r.available, 0) };
}
exports.COMMUNITY_TARGETS = [2, 3, 5];
function emptyPublic(w) { return { window: { template: w.template, startAtMs: w.startAtMs, endAtMs: w.endAtMs }, participants: 0, tiers: [0, 0, 0], revision: 0 }; }
function checkPublic(raw, w) {
    if (!exact(raw, ['window', 'participants', 'tiers', 'revision']) || (0, exports.windowId)(checkedWindow(raw.window)) !== (0, exports.windowId)(w) || !int(raw.participants) || !Array.isArray(raw.tiers) || raw.tiers.length !== 3 || !int(raw.revision, raw.participants, Math.min(Number.MAX_SAFE_INTEGER, Number(raw.participants) * 4)))
        return fail('OCCASION_PUBLIC_INTEGRITY');
    let max = raw.participants;
    for (const n of raw.tiers) {
        if (!int(n, 0, max))
            return fail('OCCASION_PUBLIC_INTEGRITY');
        max = n;
    }
    return raw;
}
function publicUpdate(publicDoc, prior, e) {
    const p = structuredClone(checkPublic(publicDoc, e));
    checkEnrollment(e);
    if (prior !== undefined && (!exact(prior, ['joinedAtMs', 'achieved']) || prior.joinedAtMs !== e.joinedAtMs || !int(prior.achieved, 0, e.achieved) || p.participants < 1 || p.tiers.slice(0, Number(prior.achieved)).some(n => n < 1)))
        return fail('OCCASION_PUBLIC_INTEGRITY');
    const old = prior;
    const changed = !old || old.achieved < e.achieved;
    if (!old)
        p.participants++;
    for (let i = old?.achieved ?? 0; i < e.achieved; i++)
        p.tiers[i]++;
    if (changed)
        p.revision++;
    return { ledger: checkPublic(p, e), mark: { joinedAtMs: e.joinedAtMs, achieved: e.achieved }, changed };
}
function publicView(p) { return { ...p, id: (0, exports.windowId)(p.window), milestones: p.tiers.map((count, i) => ({ tier: i + 1, count, target: exports.COMMUNITY_TARGETS[i], reached: count >= exports.COMMUNITY_TARGETS[i] })) }; }

},
"./palace":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PALACE_PARTICIPANT_LIMIT = exports.PALACE_RANKING_LIMIT = exports.PALACE_HISTORY_LIMIT = exports.emptyPalace = exports.PALACE_REQUIRED_LEVEL = void 0;
exports.rankTeams = rankTeams;
exports.palaceEndOf = palaceEndOf;
exports.advancePalace = advancePalace;
exports.updatePalace = updatePalace;
exports.palaceView = palaceView;
exports.palaceArchive = palaceArchive;
exports.checkPalaceArchive = checkPalaceArchive;
exports.checkPalaceWinner = checkPalaceWinner;
const realm_1 = require("./realm");
const palaceCampaign_1 = require("./palaceCampaign");
/** Server-owned weekly stewardship contest. No client scores or paid entries. */
exports.PALACE_REQUIRED_LEVEL = 10;
const WEEK = 604800000;
const validTag = (x) => typeof x === 'string' && /^[A-Z][A-Z0-9]{2,7}$/.test(x);
function rankTeams(roster, projection) {
    const scores = projection ? new Map(projection.map(p => [p.id, p.points])) : null;
    const groups = new Map();
    for (const m of roster) {
        const members = groups.get(m.tag) ?? [];
        members.push({ id: m.id, points: scores?.get(m.id) ?? m.points });
        groups.set(m.tag, members);
    }
    const entries = [...groups].map(([tag, members]) => { const positive = rank(members), best = positive.slice(0, 5), points = best.reduce((n, m) => n + m.points, 0); if (!valid(points))
        fail('PALACE_INVALID_SCORE'); return { row: { tag, points, contributors: positive.length, counted: best.length }, ids: best.map(m => m.id) }; }).filter(x => x.row.contributors >= 2).sort((a, b) => b.row.points - a.row.points || (a.row.tag < b.row.tag ? -1 : a.row.tag > b.row.tag ? 1 : 0));
    return { teams: groups.size, eligible: entries.length, ranking: entries.slice(0, 20).map(x => x.row), leader: entries[0]?.row ?? null, winningIds: entries[0]?.ids ?? [] };
}
function publicTeams(result) { const { winningIds, ...view } = result; return view; }
const emptyPalace = () => ({ round: null, history: [] });
exports.emptyPalace = emptyPalace;
exports.PALACE_HISTORY_LIMIT = 8, exports.PALACE_RANKING_LIMIT = 20;
// Bounded single-document emulator implementation; production must shard/index registrations.
exports.PALACE_PARTICIPANT_LIMIT = 500;
function valid(n) { return Number.isSafeInteger(n) && n >= 0; }
function fail(reason) { throw new Error(reason); }
// The same UTC week anchor as palaceWindow. End is Saturday 19:00 UTC.
function palaceEndOf(weekId) { return weekId * WEEK - 259200000 + 5 * 86400000 + 19 * 3600000; }
function validLeader(x) {
    if (!x || typeof x !== 'object')
        return false;
    const row = x;
    return typeof row.id === 'string' && /^[a-f0-9]{64}$/.test(row.id) && valid(row.points);
}
function rank(scores) { return scores.filter(x => x.points > 0).sort((a, b) => b.points - a.points); }
function assertActiveRound(r) {
    if (!valid(r.weekId) || !valid(r.participants) || !Array.isArray(r.ranking) || r.ranking.length > exports.PALACE_RANKING_LIMIT || r.ranking.length > r.participants || r.ranking.some((x, i) => !validLeader(x) || x.points === 0 || (i > 0 && r.ranking[i - 1].points < x.points)) || new Set(r.ranking.map(x => x.id)).size !== r.ranking.length)
        fail('PALACE_STATE_INCONSISTENT');
    if (r.basis !== undefined && r.basis !== palaceCampaign_1.CAMPAIGN_BASIS)
        fail('PALACE_STATE_INCONSISTENT');
    if (r.basis === palaceCampaign_1.CAMPAIGN_BASIS) {
        if (!Array.isArray(r.teamRoster) || !Array.isArray(r.projections) || r.teamRoster.length > r.participants)
            fail('PALACE_STATE_INCONSISTENT');
        const scores = new Map(r.projections.map(x => [x.id, x.points]));
        if (r.teamRoster.some(x => !validLeader(x) || !validTag(x.tag) || (scores.get(x.id) ?? -1) < x.points) || new Set(r.teamRoster.map(x => x.id)).size !== r.teamRoster.length)
            fail('PALACE_STATE_INCONSISTENT');
    }
    else if (r.teamRoster !== undefined)
        fail('PALACE_STATE_INCONSISTENT');
    const first = r.ranking[0];
    if (first ? (!validLeader(r.leader) || r.leader.id !== first.id || r.leader.points !== first.points) : r.leader !== null)
        fail('PALACE_STATE_INCONSISTENT');
    if (r.projections !== undefined) {
        if (!Array.isArray(r.projections) || r.participants > exports.PALACE_PARTICIPANT_LIMIT || r.projections.length !== r.participants || r.projections.some(x => !validLeader(x)))
            fail('PALACE_STATE_INCONSISTENT');
        const scores = new Map(r.projections.map(x => [x.id, x.points]));
        if (scores.size !== r.participants || r.ranking.some(x => (scores.get(x.id) ?? -1) < x.points))
            fail('PALACE_STATE_INCONSISTENT');
    }
}
function advancePalace(old, now) {
    if (!valid(now))
        fail('PALACE_INVALID_TIME');
    const r = old.round;
    if (!r)
        return old;
    assertActiveRound(r);
    if (now < palaceEndOf(r.weekId))
        return old;
    const { projections, teamRoster, ...round } = r;
    const ranking = projections ? rank(projections).slice(0, exports.PALACE_RANKING_LIMIT) : round.ranking;
    return { round: null, history: [{ ...round, ranking, leader: ranking[0] ?? null, closedAtMs: palaceEndOf(r.weekId), scoring: projections ? 'CUTOFF' : 'LEGACY', ...(projections ? { finalScores: projections } : {}), ...(teamRoster ? { teamResult: rankTeams(teamRoster, projections) } : {}) }, ...old.history].slice(0, exports.PALACE_HISTORY_LIMIT) };
}
function updatePalace(old, member, action, weekId, id, personalPoints, realmLevel, now, forecastPoints, campaign) {
    if (forecastPoints !== undefined && (!valid(forecastPoints) || forecastPoints < personalPoints))
        fail('PALACE_INVALID_FORECAST');
    if (!valid(personalPoints) || !valid(weekId) || !/^[a-f0-9]{64}$/.test(id))
        fail('PALACE_INVALID_DATA');
    const window = (0, realm_1.palaceWindow)(now, realmLevel);
    if (weekId !== window.weekId)
        fail('PALACE_WEEK_CHANGED');
    if (window.phase !== 'OPEN')
        fail('PALACE_NOT_OPEN');
    const base = advancePalace(old, now);
    const r = base.round ?? { weekId, participants: 0, leader: null, ranking: [], ...(forecastPoints !== undefined ? { projections: [] } : {}), ...(campaign ? { basis: palaceCampaign_1.CAMPAIGN_BASIS, teamRoster: [] } : {}) };
    if (r.weekId !== weekId)
        fail('PALACE_WEEK_CHANGED');
    const existing = member?.weekId === weekId ? member : undefined;
    if (action === 'JOIN') {
        if (existing)
            return { ledger: base, member: existing, changed: base !== old, memberChanged: false };
        if (r.basis === palaceCampaign_1.CAMPAIGN_BASIS && (!campaign || (campaign.tag !== null && !validTag(campaign.tag)) || forecastPoints === undefined))
            fail('PALACE_INVALID_TEAM');
        const participants = r.participants + 1;
        if (!valid(participants) || (r.projections && participants > exports.PALACE_PARTICIPANT_LIMIT))
            fail('PALACE_LIMIT');
        if (r.projections && (forecastPoints === undefined || r.projections.length !== r.participants || r.projections.some(x => x.id === id)))
            fail('PALACE_STATE_INCONSISTENT');
        const nextRound = { ...r, participants, ...(r.teamRoster && campaign?.tag ? { teamRoster: [...r.teamRoster, { id, tag: campaign.tag, points: 0 }] } : {}), ...(r.projections ? { projections: [...r.projections, { id, points: forecastPoints - personalPoints }] } : {}) };
        return { ledger: { ...base, round: nextRound }, member: { weekId, baseline: personalPoints, points: 0, ...(r.basis === palaceCampaign_1.CAMPAIGN_BASIS ? { basis: palaceCampaign_1.CAMPAIGN_BASIS, teamTag: campaign.tag } : {}) }, changed: true, memberChanged: true };
    }
    if (action !== 'RECORD')
        fail('PALACE_INVALID_ACTION');
    if (!existing)
        fail('PALACE_JOIN_REQUIRED');
    if (!valid(existing.baseline) || !valid(existing.points) || personalPoints < existing.baseline || existing.points > personalPoints - existing.baseline)
        fail('PALACE_INVALID_MEMBER');
    if (r.basis === palaceCampaign_1.CAMPAIGN_BASIS) {
        const row = r.teamRoster.find(x => x.id === id);
        if (existing.basis !== palaceCampaign_1.CAMPAIGN_BASIS || existing.teamTag === undefined || (existing.teamTag !== null && !validTag(existing.teamTag)) || (row?.tag ?? null) !== existing.teamTag || (row && row.points !== existing.points))
            fail('PALACE_INVALID_MEMBER');
    }
    const points = personalPoints - existing.baseline;
    const teamChanged = !!r.teamRoster?.some(x => x.id === id && x.points !== points);
    const teamRoster = teamChanged ? r.teamRoster.map(x => x.id === id ? { ...x, points } : x) : r.teamRoster;
    let projectionChanged = false;
    let projections = r.projections;
    if (projections) {
        if (forecastPoints === undefined || projections.length !== r.participants || !projections.some(x => x.id === id))
            fail('PALACE_STATE_INCONSISTENT');
        const projected = forecastPoints - existing.baseline;
        projectionChanged = projections.some(x => x.id === id && x.points !== projected);
        if (projectionChanged)
            projections = projections.map(x => x.id === id ? { id, points: projected } : x);
    }
    if (points === existing.points)
        return { ledger: projectionChanged ? { ...base, round: { ...r, projections } } : base, member: existing, changed: base !== old || projectionChanged, memberChanged: false };
    // Stable sort: first to record an equal score keeps precedence. Keep only the top 20.
    const ranking = [...r.ranking.filter(x => x.id !== id), { id, points }].sort((a, b) => b.points - a.points).slice(0, exports.PALACE_RANKING_LIMIT);
    const rankingChanged = ranking.length !== r.ranking.length || ranking.some((x, i) => x.id !== r.ranking[i]?.id || x.points !== r.ranking[i]?.points);
    const leader = ranking[0] ?? null;
    return { ledger: rankingChanged || projectionChanged || teamChanged ? { ...base, round: { ...r, ranking, leader, ...(teamRoster ? { teamRoster } : {}), ...(projections ? { projections } : {}) } } : base, member: { ...existing, points }, changed: base !== old || rankingChanged || projectionChanged || teamChanged, memberChanged: true };
}
function palaceView(old, member, personalPoints, realmLevel, now, id) {
    const ledger = advancePalace(old, now), window = (0, realm_1.palaceWindow)(now, realmLevel);
    const r = ledger.round?.weekId === window.weekId ? ledger.round : null;
    const mine = member?.weekId === window.weekId ? member : undefined;
    const last = ledger.history[0] ?? null;
    const currentResult = ledger.history.find(x => x.weekId === window.weekId);
    const projected = r?.projections?.find(x => x.id === id);
    // Closed score must include cutoff completions even when the member never returned.
    const finalRank = currentResult?.finalScores?.find(x => x.id === id) ?? currentResult?.ranking.find(x => x.id === id);
    const finalRankIndex = currentResult ? rank(currentResult.finalScores ?? currentResult.ranking).findIndex(x => x.id === id) : -1;
    const liveRankIndex = r?.ranking.findIndex(x => x.id === id) ?? -1;
    const lastPersonal = last?.finalScores?.find(x => x.id === id) ?? last?.ranking.find(x => x.id === id);
    // A term expires at the end of the next weekly contest, even if it has no entrants.
    const liveTeams = r?.teamRoster ? rankTeams(r.teamRoster) : null;
    const forecastTeams = r?.teamRoster ? rankTeams(r.teamRoster, r.projections) : null;
    const teams = liveTeams ?? currentResult?.teamResult ?? null;
    const teamCrown = last?.teamResult?.leader && now < last.closedAtMs + WEEK ? { ...last.teamResult.leader, untilMs: last.closedAtMs + WEEK } : null;
    const crown = last?.leader && now < last.closedAtMs + WEEK ? { ...last.leader, untilMs: last.closedAtMs + WEEK } : null;
    return { ...window, mode: 'SHARED_EMULATOR', contest: 'STEWARDSHIP', participants: r?.participants ?? (last?.weekId === window.weekId ? last.participants : 0), leader: r?.leader ?? (last?.weekId === window.weekId ? last.leader : null), ranking: r?.ranking ?? (last?.weekId === window.weekId ? last.ranking : []), joined: !!mine, personalPoints: finalRank?.points ?? mine?.points ?? 0, personalRank: currentResult ? (finalRankIndex >= 0 ? finalRankIndex + 1 : null) : (liveRankIndex >= 0 ? liveRankIndex + 1 : null), lastPersonalResult: last && lastPersonal ? { weekId: last.weekId, points: lastPersonal.points } : null, scoring: r?.projections || currentResult?.scoring === 'CUTOFF' ? 'CUTOFF' : 'LEGACY', rankingProvisional: window.phase === 'OPEN', projectedPersonalPoints: projected?.points ?? null, unrecordedPoints: window.phase === 'OPEN' && mine ? Math.max(0, personalPoints - mine.baseline - mine.points) : 0, crown, isRuler: crown?.id === id, basis: r?.basis ?? currentResult?.basis ?? 'LEGACY', nextBasis: palaceCampaign_1.CAMPAIGN_BASIS, teamTag: mine?.teamTag ?? null, teams: teams ? publicTeams(teams) : null, projectedTeams: forecastTeams ? publicTeams(forecastTeams) : null, teamCrown, history: ledger.history.map(({ finalScores, teamResult, ...result }) => ({ ...result, ...(teamResult ? { teamResult: publicTeams(teamResult) } : {}) })) };
}
function palaceArchive(result) {
    if (result.basis !== palaceCampaign_1.CAMPAIGN_BASIS)
        return null;
    if (!result.finalScores || !result.teamResult)
        fail('PALACE_ARCHIVE_INVALID');
    return checkPalaceArchive({ weekId: result.weekId, closedAtMs: result.closedAtMs, scores: result.finalScores, winningIds: result.teamResult.winningIds, winningTag: result.teamResult.leader?.tag ?? null, winningPoints: result.teamResult.leader?.points ?? 0 }, result.weekId);
}
function checkPalaceArchive(raw, weekId) {
    const a = raw;
    if (!a || a.weekId !== weekId || !valid(weekId) || a.closedAtMs !== palaceEndOf(weekId) || !Array.isArray(a.scores) || a.scores.length > exports.PALACE_PARTICIPANT_LIMIT || a.scores.some(x => !validLeader(x)) || new Set(a.scores.map(x => x.id)).size !== a.scores.length || !Array.isArray(a.winningIds) || a.winningIds.length > 5 || a.winningIds.length === 1 || new Set(a.winningIds).size !== a.winningIds.length || a.winningIds.some(id => !a.scores.some(x => x.id === id && x.points > 0)))
        fail('PALACE_ARCHIVE_INVALID');
    if (a.winningTag !== undefined || a.winningPoints !== undefined) {
        const points = a.winningIds.reduce((n, id) => n + a.scores.find(x => x.id === id).points, 0);
        if (a.winningPoints !== points || !valid(points) || (a.winningIds.length ? !validTag(a.winningTag) : a.winningTag !== null))
            fail('PALACE_ARCHIVE_INVALID');
    }
    return a;
}
// A finalized campaign is the sole source of the royal term. Validate the winning
// alliance summary against the frozen individual cutoff scores before granting authority.
function checkPalaceWinner(r) {
    if (!r.teamResult)
        return null;
    const t = r.teamResult, a = palaceArchive(r);
    if (!a || !Array.isArray(t.ranking) || t.ranking.length > exports.PALACE_RANKING_LIMIT || !valid(t.teams) || t.teams > r.participants || !valid(t.eligible) || t.eligible > t.teams || t.eligible > Math.floor(r.participants / 2) || a.scores.length !== r.participants || t.ranking.length !== Math.min(t.eligible, exports.PALACE_RANKING_LIMIT) || new Set(t.ranking.map(x => x.tag)).size !== t.ranking.length)
        fail('PALACE_ARCHIVE_INVALID');
    for (const [i, row] of t.ranking.entries()) {
        if (!validTag(row.tag) || !valid(row.points) || row.points === 0 || !valid(row.contributors) || row.contributors < 2 || row.contributors > r.participants || row.counted !== Math.min(5, row.contributors) || i > 0 && (t.ranking[i - 1].points < row.points || t.ranking[i - 1].points === row.points && t.ranking[i - 1].tag >= row.tag))
            fail('PALACE_ARCHIVE_INVALID');
    }
    const head = t.ranking[0];
    if (!head) {
        if (t.leader !== null || a.winningIds.length)
            fail('PALACE_ARCHIVE_INVALID');
        return null;
    }
    if (!t.leader || t.leader.tag !== head.tag || t.leader.points !== head.points || t.leader.contributors !== head.contributors || t.leader.counted !== head.counted || a.winningIds.length !== head.counted || a.scores.length !== r.participants || a.winningIds.reduce((n, id) => n + a.scores.find(x => x.id === id).points, 0) !== head.points)
        fail('PALACE_ARCHIVE_INVALID');
    return head.tag;
}

},
"./palaceCampaign":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PALACE_PRIZES = exports.PALACE_TRIAL_POINTS = exports.PALACE_LOGISTICS_POINTS = exports.PALACE_FRONTIER_POINTS = exports.CAMPAIGN_BASIS = void 0;
exports.palaceScoreParts = palaceScoreParts;
exports.palaceScore = palaceScore;
exports.prizeView = prizeView;
exports.palacePrize = palacePrize;
const realm_1 = require("./realm");
exports.CAMPAIGN_BASIS = 'CAMPAIGN_V2';
exports.PALACE_FRONTIER_POINTS = [0, 120, 360, 720], exports.PALACE_LOGISTICS_POINTS = [0, 80, 200, 360, 600], exports.PALACE_TRIAL_POINTS = 100;
function palaceScoreParts(s, realmPoints = (0, realm_1.contribution)(s)) {
    return { development: realmPoints, frontier: Object.values(s.frontier?.regions ?? {}).reduce((n, r) => n + exports.PALACE_FRONTIER_POINTS[r.earned.length], 0), logistics: Object.values(s.logistics ?? {}).reduce((n, r) => n + exports.PALACE_LOGISTICS_POINTS[r.level], 0), trials: Object.keys(s.trials?.earned ?? {}).length * exports.PALACE_TRIAL_POINTS };
}
function palaceScore(s, realmPoints) { return Object.values(palaceScoreParts(s, realmPoints)).reduce((a, b) => a + b, 0); }
exports.PALACE_PRIZES = [
    { tier: 1, minimum: 30, team: false, reward: { resources: { wheat: 1000, iron: 1000, gold: 500 }, items: { SPEED_BUILD_15M: 1 } } },
    { tier: 2, minimum: 250, team: false, reward: { resources: { wheat: 3500, iron: 3500, gold: 1750 }, items: { SPEED_RESEARCH_15M: 2 } } },
    { tier: 3, minimum: 800, team: false, reward: { resources: { wheat: 9000, iron: 9000, gold: 4500 }, items: { FORGE_MATERIAL: 3 } } },
    { tier: 4, minimum: 30, team: true, reward: { resources: { wheat: 5000, iron: 5000, gold: 2500 }, items: { DEVELOPMENT_MEDAL: 2 } } }
];
function prizeView(s, context) {
    const bits = s.palacePrizes?.[String(context.weekId)] ?? 0;
    return { ...context, prizes: exports.PALACE_PRIZES.map(p => ({ ...p, eligible: context.points >= p.minimum && (!p.team || context.winner), claimed: !!(bits & (1 << (p.tier - 1))) })) };
}
function palacePrize(s, weekId, tier, context) {
    if (s.sharedRealmPoints === undefined || !context || context.weekId !== weekId)
        throw Error('PALACE_SHARED_ONLY');
    const p = prizeView(s, context).prizes.find(p => p.tier === tier);
    if (!p?.eligible)
        throw Error('PALACE_PRIZE_LOCKED');
    if (p.claimed)
        throw Error('PALACE_PRIZE_CLAIMED');
    const claims = s.palacePrizes ?? (s.palacePrizes = {}), key = String(weekId);
    if (!Object.hasOwn(claims, key) && Object.keys(claims).length >= 5200)
        throw Error('PALACE_PRIZE_LIMIT');
    claims[key] = (claims[key] ?? 0) | (1 << (tier - 1));
    return p.reward;
}

},
"./personalDeadlines":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PERSONAL_DEADLINE_BATCH = void 0;
exports.personalDeadlineKey = personalDeadlineKey;
exports.personalDeadline = personalDeadline;
exports.checkPersonalDeadline = checkPersonalDeadline;
exports.samePersonalDeadline = samePersonalDeadline;
exports.retryPersonalDeadline = retryPersonalDeadline;
const node_crypto_1 = require("node:crypto");
const kingdoms_1 = require("./kingdoms");
exports.PERSONAL_DEADLINE_BATCH = 20;
const time = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const hash = (v) => (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(v)).digest('hex');
const validUid = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !/[\/\u0000]/.test(v) && v !== '.' && v !== '..' && !/^__.*__$/.test(v);
function personalDeadlineKey(uid) { if (!validUid(uid))
    throw Error('PERSONAL_DEADLINE_INTEGRITY'); return hash(['personal-v1', uid]); }
// No passive production task, no polling per second, and no device timer. An active
// construction/training/etc. or a VIP modifier boundary is sufficient to wake the player.
function personalDeadline(uid, realm, s) {
    if (!(0, kingdoms_1.validKingdom)(realm))
        throw Error('PERSONAL_DEADLINE_INTEGRITY');
    const id = personalDeadlineKey(uid), jobs = s.jobs.map(j => [j.id, j.kind, j.target, j.endsAtMs, j.amount]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const vip = s.vip.activeUntilMs > s.production.atMs ? s.vip.activeUntilMs : null;
    const due = Math.min(...s.jobs.map(j => j.endsAtMs), vip ?? Infinity);
    if (due === Infinity)
        return null;
    if (!time(due))
        throw Error('PERSONAL_DEADLINE_INTEGRITY');
    return { id, uid, realm, dueAtMs: due, runAtMs: due, attempts: 0, signature: hash([jobs, vip]) };
}
function checkPersonalDeadline(raw, id, realm) {
    const t = raw;
    if (!t || typeof t !== 'object' || Array.isArray(t) || Object.keys(t).length !== 7 || !['id', 'uid', 'realm', 'dueAtMs', 'runAtMs', 'attempts', 'signature'].every(k => Object.hasOwn(t, k)) || !validUid(t.uid) || t.id !== id || id !== personalDeadlineKey(t.uid) || t.realm !== realm || !(0, kingdoms_1.validKingdom)(realm) || !time(t.dueAtMs) || !time(t.runAtMs) || t.runAtMs < t.dueAtMs || !time(t.attempts) || t.attempts > 10 || typeof t.signature !== 'string' || !/^[a-f0-9]{64}$/.test(t.signature))
        throw Error('PERSONAL_DEADLINE_INTEGRITY');
    return t;
}
function samePersonalDeadline(a, b) { return a.id === b.id && a.realm === b.realm && a.dueAtMs === b.dueAtMs && a.signature === b.signature; }
function retryPersonalDeadline(t, now) { const attempts = Math.min(10, t.attempts + 1); return { ...t, attempts, runAtMs: Math.max(now, t.dueAtMs) + Math.min(900000, 30000 * 2 ** (attempts - 1)) }; }

},
"./practice":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPractice = exports.guild = exports.PROJECTS = void 0;
exports.guildView = guildView;
exports.practice = practice;
// Local preview only. Simulated alliance, never a multiplayer API.
const engine_1 = require("./engine");
exports.PROJECTS = [
    { id: 'GRANARY', castle: 2, resource: 'wheat', unit: 500, target: 5, reward: { wheat: 1000, iron: 1500, gold: 500 }, item: 'SPEED_BUILD_15M', count: 1 },
    { id: 'WORKSHOP', castle: 4, resource: 'iron', unit: 750, target: 6, reward: { wheat: 3000, iron: 1500, gold: 900 }, item: 'FORGE_MATERIAL', count: 2 },
    { id: 'LIBRARY', castle: 6, resource: 'wheat', unit: 1000, target: 8, reward: { wheat: 3000, iron: 3000, gold: 1800 }, item: 'HERO_XP_BOOK', count: 4 },
    { id: 'ROYAL_HALL', castle: 10, resource: 'iron', unit: 1500, target: 10, reward: { wheat: 8000, iron: 4000, gold: 4000 }, item: 'DEVELOPMENT_MEDAL', count: 2 },
];
const guild = (s) => s.practiceGuild ?? { joined: false, contribution: 0, claimed: false };
exports.guild = guild;
const isPractice = (raw) => typeof raw?.type === 'string' && raw.type.startsWith('PRACTICE_GUILD_');
exports.isPractice = isPractice;
function guildView(s) { const g = (0, exports.guild)(s); const projects = exports.PROJECTS.map((p, i) => { const progress = g.projects?.[p.id] ?? { donations: 0, claimed: false }; const unlocked = g.joined && s.buildings.CASTLE >= p.castle && (i === 0 || g.projects?.[exports.PROJECTS[i - 1].id]?.claimed === true); return { ...p, ...progress, unlocked }; }); return { ...g, level: 1 + projects.filter(p => p.claimed).length, projectList: projects }; }
function practice(state, raw, id = 'practice-local', now = state.production.atMs) {
    const projectAction = raw.type === 'PRACTICE_GUILD_PROJECT_DONATE' || raw.type === 'PRACTICE_GUILD_PROJECT_REWARD';
    if (Object.keys(raw).sort().join(',') !== (projectAction ? 'project,type' : 'type'))
        throw Error('INVALID_ACTION_FIELDS');
    const s = structuredClone(state);
    const g = s.practiceGuild = { ...(0, exports.guild)(s) };
    switch (raw.type) {
        case 'PRACTICE_GUILD_JOIN':
            if (g.joined)
                throw Error('ALREADY_JOINED');
            g.joined = true;
            break;
        case 'PRACTICE_GUILD_DONATE':
            if (!g.joined)
                throw Error('JOIN_REQUIRED');
            if (g.contribution >= 1000)
                throw Error('GOAL_COMPLETE');
            if (s.resources.wheat < 500)
                throw Error('INSUFFICIENT_RESOURCES');
            s.resources.wheat -= 500;
            g.contribution += 100;
            break;
        case 'PRACTICE_GUILD_REWARD':
            if (!g.joined || g.contribution < 1000)
                throw Error('GOAL_LOCKED');
            if (g.claimed)
                throw Error('ALREADY_CLAIMED');
            if (s.resources.gold + 1500 > 1e12)
                throw Error('BALANCE_LIMIT');
            g.claimed = true;
            s.resources.gold += 1500;
            s.inventory.SPEED_BUILD_15M += 2;
            break;
        case 'PRACTICE_GUILD_PROJECT_DONATE':
        case 'PRACTICE_GUILD_PROJECT_REWARD': {
            const p = guildView(s).projectList.find(x => x.id === raw.project);
            if (!p)
                throw Error('INVALID_PROJECT');
            if (!p.unlocked)
                throw Error('PROJECT_LOCKED');
            if (p.claimed)
                throw Error('ALREADY_CLAIMED');
            const record = { donations: p.donations, claimed: p.claimed };
            if (raw.type === 'PRACTICE_GUILD_PROJECT_DONATE') {
                if (record.donations >= p.target)
                    throw Error('GOAL_COMPLETE');
                if (s.resources[p.resource] < p.unit)
                    throw Error('INSUFFICIENT_RESOURCES');
                s.resources[p.resource] -= p.unit;
                record.donations++;
            }
            else {
                if (record.donations !== p.target)
                    throw Error('GOAL_LOCKED');
                for (const k of ['wheat', 'iron', 'gold']) {
                    if (s.resources[k] + p.reward[k] > 1e12)
                        throw Error('BALANCE_LIMIT');
                    s.resources[k] += p.reward[k];
                }
                if (!Number.isSafeInteger(s.inventory[p.item] + p.count))
                    throw Error('INVENTORY_LIMIT');
                s.inventory[p.item] += p.count;
                record.claimed = true;
            }
            (g.projects ?? (g.projects = {}))[p.id] = record;
            break;
        }
        default: throw Error('UNKNOWN_ACTION');
    }
    (0, engine_1.recordTreasury)(s, state.resources, id, raw.type, typeof raw.project === 'string' ? raw.project : '', now);
    s.revision = state.revision + 1;
    return s;
}

},
"./protocol":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.strategyCatalog = strategyCatalog;
const warLoot_1 = require("./warLoot");
const hospital_1 = require("./hospital");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const diplomacy_1 = require("./diplomacy");
const landContests_1 = require("./landContests");
const seatFunds_1 = require("./seatFunds");
const regionalSeats_1 = require("./regionalSeats");
const worldLand_1 = require("./worldLand");
const wildlifeMap_1 = require("./wildlifeMap");
const kingdoms_1 = require("./kingdoms");
const exchange_1 = require("./exchange");
const palaceCampaign_1 = require("./palaceCampaign");
const allianceCharters_1 = require("./allianceCharters");
const occasions_1 = require("./occasions");
const frontier_1 = require("./frontier");
const logistics_1 = require("./logistics");
const provinces_1 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const commerce_1 = require("./commerce");
const strategy_1 = require("./strategy");
const world_1 = require("./world");
const rewards_1 = require("./rewards");
const catalog_1 = require("./catalog");
const realm_1 = require("./realm");
/** Versioned, identical catalog for offline preview and emulator transport. */
function strategyCatalog() { return { warLoot: warLoot_1.WAR_LOOT_RULES, hospital: { priorities: hospital_1.HOSPITAL_PRIORITIES, overflowPreserved: true }, matchup: matchup_1.MATCHUP_RULES, standingGarrison: { sharedOnly: true, actions: garrison_1.GARRISON_ACTIONS }, combatDoctrine: { doctrines: (0, combatDoctrine_1.doctrineCatalog)(), fortification: combatDoctrine_1.FORTIFICATION_RULES }, reinforcements: { sharedOnly: true, ...reinforcements_1.SUPPORT_RULES }, marchBoost: { sharedOnly: true, ...marchBoosts_1.MARCH_BOOST_RULES }, rally: { sharedOnly: true, ...rallies_1.RALLY_RULES }, cityMarch: { sharedOnly: true, ...cityMarch_1.MARCH_RULES }, diplomacy: { sharedOnly: true, kinds: diplomacy_1.PACT_KINDS, ...diplomacy_1.DIPLOMACY_RULES }, landContests: { sharedOnly: true, ...landContests_1.CONTEST_RULES }, regionalSeats: { sharedOnly: true, ...regionalSeats_1.SEAT_RULES, fund: seatFunds_1.FUND_RULES }, territory: { sharedOnly: true, flagTiers: worldLand_1.FLAG_TIERS, claimCost: worldLand_1.CLAIM_COST, developmentTiers: worldLand_1.LAND_DEVELOP_TIERS }, wildlife: { sharedOnly: true, automaticAction: 'START_WILD_AUTO', automaticSettlement: true, legacyManualSupported: true, levels: wildlifeMap_1.WILD_LEVELS, dailyLimit: wildlifeMap_1.WILD_LIMIT, range: wildlifeMap_1.WILD_RANGE }, kingdoms: (0, kingdoms_1.kingdomCatalog)(), ruleset: catalog_1.RULESET, regionalExchange: { sharedOnly: true, boardLimit: exchange_1.EXCHANGE_BOARD_LIMIT, ttlMs: exchange_1.EXCHANGE_TTL, lots: exchange_1.EXCHANGE_LOTS.map((l, i) => ({ ...l, tier: i + 1, fee: (0, exchange_1.exchangeFee)(l.amount) })) }, palaceCampaign: { basis: palaceCampaign_1.CAMPAIGN_BASIS, minimumTeamContributors: 2, maximumCounted: 5, frontierPoints: palaceCampaign_1.PALACE_FRONTIER_POINTS, logisticsPoints: palaceCampaign_1.PALACE_LOGISTICS_POINTS, trialPoints: palaceCampaign_1.PALACE_TRIAL_POINTS, prizes: palaceCampaign_1.PALACE_PRIZES, sharedOnly: true }, frontier: { stages: frontier_1.FRONTIER_STAGES, communityTargets: frontier_1.FRONTIER_TARGETS }, logistics: { regions: logistics_1.REGION_COUNT, levels: logistics_1.STATION_LEVELS, ranges: [0, 1, 2, 3, 4].map(logistics_1.routeRange) }, allianceCharters: { templates: allianceCharters_1.ALLIANCE_CHARTERS, weekMs: allianceCharters_1.CHARTER_WEEK_MS, maxParticipants: allianceCharters_1.CHARTER_ROUND_LIMIT }, royalOccasions: { templates: occasions_1.OCCASIONS, communityTargets: occasions_1.COMMUNITY_TARGETS }, provinces: { directory: (0, provinces_1.provinceDirectory)(), works: provinces_1.PROVINCE_WORKS }, bannerTrials: trials_1.TRIALS, dailyTasks: daily_1.DAILY, seasonal: { requiredRealm: season_1.SEASON_REALM_LEVEL, weekMs: season_1.SEASON_WEEK_MS, routes: season_1.SEASON_ROUTES }, buildings: catalog_1.BUILDINGS, troops: catalog_1.TROOPS, heroShards: catalog_1.HERO_SHARDS, heroRarities: catalog_1.HERO_RARITIES, heroCostMultipliers: catalog_1.HERO_COST_MULT, heroTimeMultipliers: catalog_1.HERO_TIME_MULT, weaponCostMultipliers: catalog_1.WEAPON_COST_MULT, weaponTimeMultipliers: catalog_1.WEAPON_TIME_MULT, skins: catalog_1.SKINS, items: catalog_1.ITEMS, goldShop: catalog_1.GOLD_SHOP, commerce: commerce_1.COMMERCE, research: catalog_1.RESEARCH, milestones: rewards_1.MILESTONES, strategy: { castleTimes: strategy_1.CASTLE_TIME_ANCHORS, troopBuildings: strategy_1.TROOP_BUILDING, troopBaseStats: strategy_1.TROOP_BASE_STATS, heroSpecialties: strategy_1.HERO_SPECIALTIES, vipThresholds: strategy_1.VIP_THRESHOLDS, buildingRequirements: Object.fromEntries(Object.keys(catalog_1.BUILDINGS).map(b => [b, Array.from({ length: 29 }, (_, i) => (0, strategy_1.prerequisites)(b, i + 2))])), troopTiers: Object.fromEntries(Object.keys(catalog_1.TROOPS).map(t => [t, Array.from({ length: 10 }, (_, i) => (0, strategy_1.troopStats)(t, i + 1))])) }, world: { realm: world_1.REALM, size: world_1.WORLD_SIZE, chunkSize: world_1.CHUNK_SIZE, caravans: world_1.CARAVANS }, realmProgress: { maxLevel: realm_1.REALM_MAX, gates: realm_1.REALM_GATES, thresholds: Array.from({ length: realm_1.REALM_MAX }, (_, i) => (0, realm_1.realmThreshold)(i + 1)), troopNormalLevels: realm_1.TROOP_NORMAL_LEVELS, maxHazm: realm_1.HAZM_MAX } }; }

},
"./provinces":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.provinceDirectory = exports.provinceWork = exports.validProvince = exports.PROVINCE_WORKS = exports.PROVINCE_COUNT = exports.PROVINCE_SIZE = void 0;
exports.provinceAt = provinceAt;
exports.provinceBounds = provinceBounds;
exports.emptyProvince = emptyProvince;
exports.checkProvince = checkProvince;
exports.parseProvinceCommand = parseProvinceCommand;
exports.checkProvincePlayer = checkProvincePlayer;
exports.localProvince = localProvince;
exports.provinceView = provinceView;
exports.provinceBonuses = provinceBonuses;
exports.provinceTransition = provinceTransition;
const realm_1 = require("./realm");
const world_1 = require("./world");
const logistics_1 = require("./logistics");
exports.PROVINCE_SIZE = logistics_1.REGION_SIZE, exports.PROVINCE_COUNT = logistics_1.REGION_COUNT;
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const st = (castle, realm, activity, orders, minutes, w, i, g, item) => ({ castle, realm, activity, orders, durationMs: minutes * 60000, cost: res(w, i, g), reward: { resources: res(Math.floor(w / 2), Math.floor(i / 2), Math.floor(g / 2)), items: item } });
exports.PROVINCE_WORKS = [
    { id: 'ROADS_V1', counter: 'explore', property: 'BUILD', stages: [
            st(2, 1, 1, 2, 5, 600, 300, 100, { SPEED_BUILD_15M: 1 }), st(5, 3, 4, 3, 20, 2000, 1200, 500, { SPEED_BUILD_15M: 2 }), st(10, 8, 12, 4, 60, 6500, 4000, 1500, { DEVELOPMENT_MEDAL: 1 }), st(15, 15, 30, 5, 180, 18000, 12000, 4000, { DEVELOPMENT_MEDAL: 2 })
        ] },
    { id: 'IRRIGATION_V1', counter: 'collect', property: 'WHEAT', stages: [
            st(2, 1, 1500, 2, 5, 500, 400, 100, { SPEED_5M: 1 }), st(5, 3, 10000, 3, 20, 1800, 1800, 400, { SPEED_30M: 1 }), st(10, 8, 40000, 4, 60, 5500, 6000, 1200, { FORGE_MATERIAL: 2 }), st(15, 15, 100000, 5, 180, 15000, 17000, 3500, { DEVELOPMENT_MEDAL: 2 })
        ] },
    { id: 'ARCHIVE_V1', counter: 'research', property: 'RESEARCH', stages: [
            st(3, 2, 1, 2, 5, 400, 600, 150, { HERO_XP_BOOK: 1 }), st(6, 4, 3, 3, 25, 1800, 2400, 600, { SPEED_RESEARCH_15M: 2 }), st(11, 9, 8, 4, 75, 5500, 7000, 1800, { REFINE_MATERIAL: 2 }), st(16, 16, 18, 5, 210, 14000, 19000, 4500, { DEVELOPMENT_MEDAL: 2 })
        ] },
    { id: 'CLINIC_V1', counter: 'build', property: 'HEAL', stages: [
            st(3, 2, 2, 2, 5, 500, 500, 150, { SPEED_5M: 2 }), st(6, 4, 6, 3, 25, 2200, 1800, 500, { SPEED_HEAL_15M: 1 }), st(11, 9, 18, 4, 75, 6500, 5000, 1500, { SPEED_HEAL_15M: 3 }), st(16, 16, 40, 5, 210, 19000, 14000, 4000, { DEVELOPMENT_MEDAL: 2 })
        ] }
];
const keys = ['wheat', 'iron', 'gold'];
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const exact = (v, fields) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === fields.length && fields.every(k => Object.hasOwn(v, k));
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function need(ok, reason = 'PROVINCE_INTEGRITY') { if (!ok)
    throw Error(reason); }
const validProvince = (p) => integer(p, 0, exports.PROVINCE_COUNT - 1);
exports.validProvince = validProvince;
const provinceWork = (id) => exports.PROVINCE_WORKS.find(w => w.id === id);
exports.provinceWork = provinceWork;
function provinceAt(x, y) { need((0, world_1.validCoord)(x) && (0, world_1.validCoord)(y), 'INVALID_PROVINCE'); return (0, logistics_1.regionAt)(x, y); }
function provinceBounds(region) { need((0, exports.validProvince)(region), 'INVALID_PROVINCE'); const x = (region % 4) * exports.PROVINCE_SIZE, y = Math.floor(region / 4) * exports.PROVINCE_SIZE; return { minX: x, maxX: x + 249, minY: y, maxY: y + 249 }; }
const provinceDirectory = () => Array.from({ length: exports.PROVINCE_COUNT }, (_, region) => ({ region, ...provinceBounds(region) }));
exports.provinceDirectory = provinceDirectory;
const key = (work, tier) => work + ':' + tier;
const limit = (m, d) => m === 'PERSONAL' ? 1 : d.orders;
function emptyProvince(region, mode) { need((0, exports.validProvince)(region) && (mode === 'PERSONAL' || mode === 'SHARED')); return { region, mode, revision: 0, works: Object.fromEntries(exports.PROVINCE_WORKS.map(w => [w.id, []])) }; }
function checkProvince(raw, region, mode) {
    need(exact(raw, ['region', 'mode', 'revision', 'works']) && raw.region === region && raw.mode === mode && integer(raw.revision, 0, 256) && exact(raw.works, exports.PROVINCE_WORKS.map(w => w.id)));
    let total = 0;
    for (const w of exports.PROVINCE_WORKS) {
        const rows = raw.works[w.id];
        need(Array.isArray(rows) && rows.length <= w.stages.length);
        let priorEnd = 0;
        for (let i = 0; i < rows.length; i++) {
            const r = rows[i], d = w.stages[i], target = limit(mode, d);
            need(exact(r, ['orders', 'firstAtMs', 'lastAtMs', 'readyAtMs']) && integer(r.orders, 1, target) && integer(r.firstAtMs, priorEnd) && integer(r.lastAtMs, r.firstAtMs) && integer(r.readyAtMs));
            need((r.orders === target && r.readyAtMs === r.lastAtMs + d.durationMs) || (r.orders < target && r.readyAtMs === 0 && i === rows.length - 1));
            if (r.orders === 1)
                need(r.firstAtMs === r.lastAtMs);
            priorEnd = r.readyAtMs;
            total += r.orders;
        }
    }
    need(total === raw.revision);
    return raw;
}
function parseProvinceCommand(raw) {
    need(exact(raw, ['type', 'region', 'work', 'tier']) && (raw.type === 'PLEDGE' || raw.type === 'CLAIM') && (0, exports.validProvince)(raw.region) && !!(0, exports.provinceWork)(raw.work) && integer(raw.tier, 1, 4), 'INVALID_PROVINCE_COMMAND');
    return { type: raw.type, region: raw.region, work: raw.work, tier: raw.tier };
}
function checkProvincePlayer(s, expected) {
    const data = s.province;
    if (data === undefined)
        return;
    need(s.home && (0, world_1.validCoord)(s.home.x) && (0, world_1.validCoord)(s.home.y) && map(data) && (data.mode === 'PERSONAL' || data.mode === 'SHARED') && (!expected || data.mode === expected) && map(data.entries));
    need(exact(data, data.mode === 'PERSONAL' ? ['mode', 'entries', 'local'] : ['mode', 'entries']));
    const entries = data.entries;
    need(Object.keys(entries).length <= 16);
    for (const [k, e] of Object.entries(entries)) {
        const [id, t, ...rest] = k.split(':'), w = (0, exports.provinceWork)(id), tier = Number(t);
        need(!rest.length && w && integer(tier, 1, 4) && key(id, tier) === k && exact(e, ['region', 'pledgedAtMs', 'claimedAtMs']) && (0, exports.validProvince)(e.region) && integer(e.pledgedAtMs, 0, s.production.atMs) && (e.claimedAtMs === null || integer(e.claimedAtMs, e.pledgedAtMs + w.stages[tier - 1].durationMs, s.production.atMs)));
        // A player may join higher communal levels independently. Each stage can be pledged only once realm-wide.
        need(s.buildings.CASTLE >= w.stages[tier - 1].castle && (s.activities?.counts[w.counter] ?? 0) >= w.stages[tier - 1].activity);
    }
    if (data.mode === 'PERSONAL') {
        const region = provinceAt(s.home.x, s.home.y), ledger = checkProvince(data.local, region, 'PERSONAL');
        need(Object.keys(entries).length === ledger.revision);
        for (const w of exports.PROVINCE_WORKS)
            for (const [i, r] of ledger.works[w.id].entries()) {
                const e = entries[key(w.id, i + 1)];
                need(e && e.region === region && e.pledgedAtMs === r.firstAtMs && (e.claimedAtMs === null || e.claimedAtMs >= r.readyAtMs));
            }
    }
}
function localProvince(s) { if (!s.home)
    return null; const region = provinceAt(s.home.x, s.home.y); return s.province?.mode === 'PERSONAL' ? checkProvince(s.province.local, region, 'PERSONAL') : emptyProvince(region, 'PERSONAL'); }
const entries = (s) => s.province?.entries ?? {};
const funded = (r, now) => !!r && r.readyAtMs > 0 && r.readyAtMs <= now;
function blockers(s, l, w, tier, now) {
    const d = w.stages[tier - 1], rows = l.works[w.id], r = rows[tier - 1], own = entries(s)[key(w.id, tier)], result = [];
    if (!s.home)
        result.push('JOIN_WORLD_REQUIRED');
    if (own)
        result.push('PROVINCE_ALREADY_PLEDGED');
    if (tier > 1 && !funded(rows[tier - 2], now))
        result.push('PROVINCE_PREVIOUS_REQUIRED');
    if (r && r.orders >= limit(l.mode, d))
        result.push('PROVINCE_STAGE_FUNDED');
    if (s.buildings.CASTLE < d.castle)
        result.push('CASTLE_LEVEL_REQUIRED');
    if ((0, realm_1.realmLevelForState)(s) < d.realm)
        result.push('REALM_LEVEL_REQUIRED');
    if ((s.activities?.counts[w.counter] ?? 0) < d.activity)
        result.push('PROVINCE_ACTIVITY_REQUIRED');
    if (keys.some(k => s.resources[k] < d.cost[k]))
        result.push('INSUFFICIENT_RESOURCES');
    return result;
}
function provinceView(s, l, now) {
    checkProvince(l, l.region, l.mode);
    checkProvincePlayer(s, l.mode);
    return { mode: l.mode, region: l.region, bounds: provinceBounds(l.region), revision: l.revision, home: s.home ? provinceAt(s.home.x, s.home.y) : null, serverTimeMs: now,
        directory: (0, exports.provinceDirectory)(), participations: Object.entries(entries(s)).map(([k, e]) => ({ work: k.split(':')[0], tier: Number(k.split(':')[1]), ...e })),
        works: exports.PROVINCE_WORKS.map(w => ({ id: w.id, counter: w.counter, property: w.property, stages: w.stages.map((d, i) => {
                const tier = i + 1, r = l.works[w.id][i], own = entries(s)[key(w.id, tier)], b = blockers(s, l, w, tier, now);
                if (own?.region === l.region) {
                    need(r && own.pledgedAtMs >= r.firstAtMs && own.pledgedAtMs <= r.lastAtMs && (own.claimedAtMs === null || (r.readyAtMs > 0 && own.claimedAtMs >= r.readyAtMs)));
                }
                return { tier, ...d, target: limit(l.mode, d), fundedOrders: r?.orders ?? 0, readyAtMs: r?.readyAtMs ?? 0, phase: funded(r, now) ? 'COMPLETE' : r?.readyAtMs ? 'BUILDING' : i > 0 && !funded(l.works[w.id][i - 1], now) ? 'LOCKED' : 'FUNDING',
                    own: own ?? null, activityProgress: s.activities?.counts[w.counter] ?? 0, blockers: b, canPledge: b.length === 0, canClaim: own?.region === l.region && own.claimedAtMs === null && funded(r, now) };
            }) })) };
}
function provinceBonuses(s) { return exports.PROVINCE_WORKS.map(w => ({ property: w.property, value: w.stages.reduce((n, _, i) => n + (entries(s)[key(w.id, i + 1)]?.claimedAtMs != null ? 1 : 0), 0), source: 'PROVINCE:' + w.id })); }
function provinceTransition(s, l, raw, now) {
    const a = parseProvinceCommand(raw);
    need(integer(now) && a.region === l.region);
    checkProvince(l, a.region, l.mode);
    checkProvincePlayer(s, l.mode);
    need(s.home, 'JOIN_WORLD_REQUIRED');
    if (l.mode === 'PERSONAL')
        need(a.region === provinceAt(s.home.x, s.home.y), 'INVALID_PROVINCE');
    const w = (0, exports.provinceWork)(a.work), d = w.stages[a.tier - 1], k = key(w.id, a.tier), rows = l.works[w.id], old = rows[a.tier - 1];
    const ledger = structuredClone(l), p = structuredClone(s.province ?? { mode: l.mode, entries: {} }), rowsNext = ledger.works[w.id];
    if (a.type === 'PLEDGE') {
        const b = blockers(s, l, w, a.tier, now);
        need(!b.length, b[0]);
        need(!old || now >= old.lastAtMs, 'PROVINCE_TIME_CHANGED');
        const total = (old?.orders ?? 0) + 1;
        rowsNext[a.tier - 1] = { orders: total, firstAtMs: old?.firstAtMs ?? now, lastAtMs: now, readyAtMs: total === limit(l.mode, d) ? now + d.durationMs : 0 };
        ledger.revision++;
        p.entries[k] = { region: l.region, pledgedAtMs: now, claimedAtMs: null };
    }
    else {
        const e = p.entries[k];
        need(e && e.region === l.region && e.claimedAtMs === null, 'PROVINCE_REWARD_UNAVAILABLE');
        need(old && e.pledgedAtMs >= old.firstAtMs && e.pledgedAtMs <= old.lastAtMs, 'PROVINCE_INTEGRITY');
        need(funded(old, now), 'PROVINCE_NOT_COMPLETE');
        e.claimedAtMs = now;
    }
    if (l.mode === 'PERSONAL')
        p.local = ledger;
    return { ledger, player: p, cost: a.type === 'PLEDGE' ? structuredClone(d.cost) : res(0, 0, 0), gift: a.type === 'CLAIM' ? structuredClone(d.reward) : null };
}

},
"./rallies":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rallyTotals = exports.rallyLimits = exports.rallyBusy = exports.rallyAway = exports.rallyTravel = exports.unitCount = exports.rallyAction = exports.RALLY_ACTIONS = exports.RALLY_RULES = void 0;
exports.rallyQuote = rallyQuote;
exports.targetBlockers = targetBlockers;
exports.enrollRally = enrollRally;
exports.openRally = openRally;
exports.verifyRallyMember = verifyRallyMember;
exports.departRally = departRally;
exports.leaveRally = leaveRally;
exports.closeAssembly = closeAssembly;
exports.verifyRallyDefender = verifyRallyDefender;
exports.boostRallyOutbound = boostRallyOutbound;
exports.rallyReturnTiming = rallyReturnTiming;
exports.recallRally = recallRally;
exports.boostRallyReturn = boostRallyReturn;
exports.settleRally = settleRally;
exports.returnRally = returnRally;
exports.checkRallyRecord = checkRallyRecord;
exports.checkRallyState = checkRallyState;
exports.rallyPersonalView = rallyPersonalView;
exports.rallyView = rallyView;
const warLoot_1 = require("./warLoot");
const matchup_1 = require("./matchup");
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const marchBoosts_1 = require("./marchBoosts");
const world_1 = require("./world");
const kingdoms_1 = require("./kingdoms");
const alliance_1 = require("./alliance");
const formations_1 = require("./formations");
const cityMarch_1 = require("./cityMarch");
const warProperties_1 = require("./warProperties");
exports.RALLY_RULES = { castle: 8, minMembers: 2, assemblyMs: 10 * 60000, minAssemblyMs: 2 * 60000, maxMembers: 5, defensePercent: 160, maxCapacity: 30000, historyLimit: 24 };
exports.RALLY_ACTIONS = ['OPEN_RALLY', 'JOIN_RALLY', 'LEAVE_RALLY', 'CANCEL_RALLY', 'LAUNCH_RALLY', 'RECALL_RALLY', 'BOOST_RALLY_MARCH'];
const rallyAction = (v) => exports.RALLY_ACTIONS.includes(v);
exports.rallyAction = rallyAction;
const fail = (r) => { throw Error('RALLY_' + r); };
const int = (n, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const point = (p) => exact(p, ['x', 'y']) && (0, world_1.validCoord)(p.x) && (0, world_1.validCoord)(p.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const xy = (p) => ({ x: p.x, y: p.y });
const uid = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');
const unitCount = (u) => Object.values(u).reduce((n, v) => n + v, 0);
exports.unitCount = unitCount;
// Fictional map speed is the slowest tier's integer speed; mixed corps move together.
const rallyTravel = (a, b, speed) => cityMarch_1.MARCH_RULES.baseMs + Math.ceil((0, world_1.distance)(a, b) * cityMarch_1.MARCH_RULES.tileMs * 8 / speed);
exports.rallyTravel = rallyTravel;
const rallyAway = (s) => (0, exports.unitCount)(s.rallyDuty?.units ?? {});
exports.rallyAway = rallyAway;
const rallyBusy = (s, slot, hero) => !!s.rallyDuty && (slot > 0 && s.rallyDuty.slot === slot || hero > 0 && s.rallyDuty.hero === hero);
exports.rallyBusy = rallyBusy;
const rallyLimits = (s) => ({ maxMembers: Math.min(5, 3 + Number(s.buildings.CASTLE >= 15) + Number(s.buildings.CASTLE >= 22)), capacity: Math.min(exports.RALLY_RULES.maxCapacity, (0, formations_1.formationCapacity)(s) * (s.buildings.CASTLE >= 22 ? 4 : 3)) });
exports.rallyLimits = rallyLimits;
const rallyTotals = (r) => Object.values(r.entries).reduce((a, e) => ({ units: a.units + e.count, score: a.score + e.score, members: a.members + 1 }), { units: 0, score: 0, members: 0 });
exports.rallyTotals = rallyTotals;
function rallyQuote(s, target, slot, now, r) {
    const f = (0, formations_1.formationSummary)(s, slot), terms = (0, warProperties_1.corpsTerms)(s, slot, now), dist = s.home ? (0, world_1.distance)(s.home, target) : 999;
    const cost = { wheat: 150 + f.count + dist * 5, iron: 60 + Math.ceil(f.count / 4), gold: 35 }, blockers = [];
    if (!s.home || dist === 0 || dist > cityMarch_1.MARCH_RULES.range)
        blockers.push('RALLY_RANGE');
    if (s.buildings.CASTLE < exports.RALLY_RULES.castle)
        blockers.push('RALLY_CASTLE_REQUIRED');
    if (s.cityMarch || s.rallyDuty || s.supportDuty)
        blockers.push('RALLY_PARTY_BUSY');
    if (s.shieldUntilMs > now)
        blockers.push('MARCH_SHIELDED');
    if ((s.cityCooldownUntilMs ?? 0) > now || (s.rallyCooldownUntilMs ?? 0) > now)
        blockers.push('MARCH_COOLDOWN');
    if (!f.ready || !f.hero || f.count < cityMarch_1.MARCH_RULES.minUnits)
        blockers.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(s, slot, f.hero) || (0, exports.rallyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (r && (r.phase !== 'ASSEMBLY' || now >= r.expiresAtMs))
        blockers.push('RALLY_ASSEMBLY_CLOSED');
    if (r && ((0, exports.rallyTotals)(r).members >= r.maxMembers || (0, exports.rallyTotals)(r).units + f.count > r.capacity))
        blockers.push('RALLY_CAPACITY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, hero: f.hero, count: f.count, score: terms.attackScore, speed: terms.speed, durationMs: terms.speed ? (0, exports.rallyTravel)(s.home ?? target, target, terms.speed) : 0, cost, distance: dist, eligible: !blockers.length, blockers };
}
function targetBlockers(captain, target, now, protectedRelation) {
    const b = [];
    if (!captain.home || !target?.home || target.home.realm !== captain.home.realm || same(captain.home, target.home))
        b.push('MARCH_TARGET_UNAVAILABLE');
    if (!target || target.buildings.CASTLE < exports.RALLY_RULES.castle || captain.buildings.CASTLE < exports.RALLY_RULES.castle)
        b.push('RALLY_CASTLE_REQUIRED');
    if (target && Math.abs(captain.buildings.CASTLE - target.buildings.CASTLE) > cityMarch_1.MARCH_RULES.maxCastleGap)
        b.push('MARCH_LEVEL_GAP');
    if (captain.home && target?.home && (0, world_1.distance)(captain.home, target.home) > cityMarch_1.MARCH_RULES.range)
        b.push('RALLY_RANGE');
    if (target?.cityMarch || target?.rallyDuty)
        b.push('RALLY_PARTY_BUSY');
    if ((target?.shieldUntilMs ?? 0) > now)
        b.push('MARCH_SHIELDED');
    if ((target?.cityCooldownUntilMs ?? 0) > now || (target?.rallyCooldownUntilMs ?? 0) > now)
        b.push('MARCH_COOLDOWN');
    if (protectedRelation)
        b.push('MARCH_PACT_OR_ALLY');
    return b;
}
function reserve(s, units) { for (const [k, n] of Object.entries(units)) {
    if (!s.troops[k] || s.troops[k].available < n)
        fail('RESERVATION_INTEGRITY');
    s.troops[k].available -= n;
} }
function enrollRally(s, r, user, identity, epoch, slot, now) {
    const q = rallyQuote(s, r.target, slot, now, r);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    if (Object.hasOwn(r.entries, identity) || s.rallyReports?.some(x => x.id === r.id))
        fail('ALREADY_JOINED');
    const units = { ...(0, formations_1.getFormation)(s, slot).units };
    reserve(s, units);
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const profile = (0, matchup_1.profileFor)((0, warProperties_1.corpsTerms)(s, slot, now, units, q.hero), 'ATTACK');
    const home = xy(s.home);
    r.entries[identity] = { profile, uid: user, identity, epoch, home, slot, hero: q.hero, count: q.count, score: q.score, speed: q.speed, joinedAtMs: now };
    r.revision++;
    s.rallyDuty = { id: r.id, tag: r.tag, realm: r.realm, role: 'MEMBER', home, target: r.target, slot, hero: q.hero, units, score: q.score, profile, breakdown: (0, warProperties_1.scoreBreakdown)((0, warProperties_1.corpsTerms)(s, slot, now, units, q.hero), 'ATTACK'), speed: q.speed, joinedAtMs: now, departAtMs: null, arriveAtMs: null, returnAtMs: null, wounded: {}, deadlineVersion: 1 };
    return q;
}
function openRally(s, role, tag, id, realm, user, identity, epoch, targetUid, targetToken, target, old, slot, now) {
    if (role !== 'LEADER' && role !== 'OFFICER')
        fail('STAFF_REQUIRED');
    if (old && old.phase !== 'CLOSED')
        fail('ACTIVE');
    const r = { id, realm, tag, revision: old?.revision ?? 0, captain: identity, targetUid, targetToken, target, openedAtMs: now, expiresAtMs: now + exports.RALLY_RULES.assemblyMs, ...(0, exports.rallyLimits)(s), phase: 'ASSEMBLY', entries: {}, departAtMs: null, arriveAtMs: null, defenseScore: null, closedAtMs: null, outcome: null };
    const quote = enrollRally(s, r, user, identity, epoch, slot, now);
    return { r, quote };
}
const rallyBaseEnd = (r) => r.departAtMs + Math.max(...Object.values(r.entries).map(e => (0, exports.rallyTravel)(e.home, r.target, e.speed)));
const mirroredBoost = (t, r) => (0, marchBoosts_1.sameBoosts)(t.outboundBoosts, r.outboundBoosts) && t.outboundBaseEndMs === (r.outboundBoosts ? rallyBaseEnd(r) : undefined);
function verifyRallyMember(s, r, e) {
    const t = s.rallyDuty;
    if (!t || t.id !== r.id || t.tag !== r.tag || t.realm !== r.realm || t.role !== 'MEMBER' || !same(t.home, e.home) || !same(t.target, r.target) || t.slot !== e.slot || t.hero !== e.hero || t.score !== e.score || !(0, matchup_1.sameProfile)(t.profile, e.profile) || t.speed !== e.speed || (0, exports.unitCount)(t.units) !== e.count || t.joinedAtMs !== e.joinedAtMs || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.lootVersion !== r.lootVersion || !mirroredBoost(t, r) || t.returnAtMs !== null)
        return fail('PAIR_INTEGRITY');
    return t;
}
function departRally(r, players, d, now) {
    if (r.phase !== 'ASSEMBLY' || now < r.openedAtMs + exports.RALLY_RULES.minAssemblyMs || now >= r.expiresAtMs || (0, exports.rallyTotals)(r).members < exports.RALLY_RULES.minMembers)
        fail('LAUNCH_NOT_READY');
    for (const [id, e] of Object.entries(r.entries))
        verifyRallyMember(players.get(id), r, e);
    const duration = Math.max(...Object.values(r.entries).map(e => (0, exports.rallyTravel)(e.home, r.target, e.speed)));
    r.phase = 'MARCHING';
    r.lootVersion = 1;
    r.departAtMs = now;
    r.arriveAtMs = now + duration;
    r.revision++;
    for (const s of players.values()) {
        s.rallyDuty.departAtMs = now;
        s.rallyDuty.arriveAtMs = r.arriveAtMs;
        s.rallyDuty.deadlineVersion = 1;
        s.rallyDuty.lootVersion = 1;
    }
    const guard = (0, garrison_1.reserveDefense)(d), terms = (0, warProperties_1.corpsTerms)(d, guard.slot, now, guard.units, guard.hero), score = Math.floor(terms.defenseScore * exports.RALLY_RULES.defensePercent / 100);
    d.rallyDuty = { ...guard, lootVersion: 1, lootProtection: (0, warLoot_1.treasuryProtection)(d), id: r.id, tag: r.tag, realm: r.realm, role: 'DEFENDER', home: xy(d.home), target: r.target, score, profile: (0, matchup_1.profileFor)(terms, 'RALLY_DEFENSE'), breakdown: (0, warProperties_1.scoreBreakdown)(terms, 'RALLY_DEFENSE'), speed: terms.speed, joinedAtMs: now, departAtMs: now, arriveAtMs: r.arriveAtMs, returnAtMs: null, wounded: {}, deadlineVersion: 1 };
    r.defenseScore = score;
    r.defenseProfile = d.rallyDuty.profile;
}
function release(s, t) { if (!(0, garrison_1.restoreStanding)(s, t))
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].available += n - w;
        s.troops[k].wounded += w;
    } delete s.rallyDuty; }
function append(s, t, outcome, atMs, groupScore, opponentScore, match, fortWear, loot) { s.rallyReports = [...(s.rallyReports ?? []), { ...(loot ? { loot } : {}), ...(fortWear ? { fortWear } : {}), ...(match ? { match } : {}), ...(t.breakdown ? { breakdown: t.breakdown } : {}), id: t.id, tag: t.tag, realm: t.realm, role: t.role, outcome, atMs, units: (0, exports.unitCount)(t.units), wounded: (0, exports.unitCount)(t.wounded), ownScore: t.score, groupScore, opponentScore, target: t.target }].slice(-exports.RALLY_RULES.historyLimit); }
function leaveRally(s, r, id, now) {
    if (r.phase !== 'ASSEMBLY' || now >= r.expiresAtMs || r.captain === id || !r.entries[id])
        fail('LEAVE_DENIED');
    const t = verifyRallyMember(s, r, r.entries[id]);
    append(s, t, 'LEFT', now, (0, exports.rallyTotals)(r).score, 0);
    release(s, t);
    delete r.entries[id];
    r.revision++;
    // Cannot rejoin the same rally after leaving; preserved private reports detect duplicate participation.
}
function closeAssembly(r, players, now, expired) {
    if (r.phase !== 'ASSEMBLY' || expired && now < r.expiresAtMs || !expired && now >= r.expiresAtMs)
        fail('ASSEMBLY_CLOSED');
    const at = expired ? r.expiresAtMs : now, score = (0, exports.rallyTotals)(r).score, outcome = expired ? 'EXPIRED' : 'CANCELLED';
    for (const [id, e] of Object.entries(r.entries)) {
        const s = players.get(id), t = verifyRallyMember(s, r, e);
        append(s, t, outcome, at, score, 0);
        release(s, t);
    }
    r.phase = 'CLOSED';
    r.closedAtMs = at;
    r.outcome = outcome;
    r.revision++;
}
function wound(t, rate) { t.wounded = Object.fromEntries(Object.entries(t.units).map(([k, n]) => [k, Math.floor(n * rate / 100)]).filter(([, n]) => Number(n) > 0)); }
function verifyRallyDefender(r, d) {
    const t = d.rallyDuty;
    if (!t || t.role !== 'DEFENDER' || t.id !== r.id || t.tag !== r.tag || t.realm !== r.realm || t.score !== r.defenseScore || !(0, matchup_1.sameProfile)(t.profile, r.defenseProfile) || !same(t.home, r.target) || !same(t.target, r.target) || t.departAtMs !== r.departAtMs || t.arriveAtMs !== r.arriveAtMs || t.lootVersion !== r.lootVersion || !mirroredBoost(t, r) || t.returnAtMs !== null)
        return fail('PAIR_INTEGRITY');
    return t;
}
function boostRallyOutbound(r, players, d, captain, item, now) {
    if (r.phase !== 'MARCHING' || r.departAtMs === null || players.get(r.captain) !== captain)
        fail('PAIR_INTEGRITY');
    const duties = [verifyRallyDefender(r, d), ...Object.entries(r.entries).map(([id, e]) => verifyRallyMember(players.get(id), r, e))], base = rallyBaseEnd(r);
    const q = (0, marchBoosts_1.spendBoost)(captain, r.departAtMs, base, r.outboundBoosts, 'OUTBOUND', item, now);
    r.outboundBoosts = structuredClone(q.steps);
    r.arriveAtMs = q.endsAtMs;
    r.revision++;
    for (const t of duties) {
        t.outboundBaseEndMs = base;
        t.outboundBoosts = structuredClone(q.steps);
        t.arriveAtMs = q.endsAtMs;
        t.deadlineVersion = 1;
    }
    return q;
}
function rallyOutbound(t) {
    if (t.departAtMs === null || t.arriveAtMs === null)
        return fail('STATE_INTEGRITY');
    return (0, marchBoosts_1.travelTimeline)(t.departAtMs, t.outboundBaseEndMs ?? t.arriveAtMs, t.outboundBoosts, 'OUTBOUND');
}
function rallyReturnTiming(t) {
    if (t.arriveAtMs === null)
        return fail('STATE_INTEGRITY');
    const start = t.returnStartedAtMs ?? t.arriveAtMs, duration = (0, exports.rallyTravel)(t.home, t.target, t.speed);
    const fraction = t.returnStartedAtMs === undefined ? 1000000 : rallyOutbound(t).at(start);
    const baseEnd = start + Math.max(cityMarch_1.MARCH_RULES.baseMs, Math.ceil(duration * fraction / 1000000));
    return { start, baseEnd, fraction };
}
function recallRally(r, players, d, now) {
    if (r.phase !== 'MARCHING' || r.departAtMs === null || r.arriveAtMs === null || now < r.departAtMs || now >= r.arriveAtMs)
        fail('RECALL_NOT_READY');
    const t = verifyRallyDefender(r, d), total = (0, exports.rallyTotals)(r).score;
    for (const [id, e] of Object.entries(r.entries)) {
        const p = players.get(id), m = verifyRallyMember(p, r, e);
        m.returnStartedAtMs = now;
        m.deadlineVersion = 1;
        const timing = rallyReturnTiming(m);
        m.returnAtMs = timing.baseEnd;
        append(p, m, 'RECALLED', now, total, 0);
        p.rallyCooldownUntilMs = m.returnAtMs + cityMarch_1.MARCH_RULES.attackerCooldownMs;
    }
    // Recall before combat: no wounded, no supply refund and no newly awarded defender cooldown.
    append(d, t, 'RECALLED', now, t.score, 0);
    release(d, t);
    r.phase = 'CLOSED';
    r.outcome = 'RECALLED';
    r.closedAtMs = now;
    r.revision++;
}
function boostRallyReturn(s, item, now) {
    const t = s.rallyDuty;
    if (!t || t.role !== 'MEMBER' || t.returnAtMs === null || t.arriveAtMs === null)
        throw Error('MARCH_BOOST_PHASE');
    const timing = rallyReturnTiming(t), q = (0, marchBoosts_1.spendBoost)(s, timing.start, timing.baseEnd, t.returnBoosts, 'RETURN', item, now);
    t.returnBoosts = structuredClone(q.steps);
    t.returnAtMs = q.endsAtMs;
    t.deadlineVersion = 1;
    return q;
}
function settleRally(r, players, d, now, supportScore = 0, match) {
    if (r.phase !== 'MARCHING' || r.arriveAtMs === null || now < r.arriveAtMs)
        fail('NOT_READY');
    const t = verifyRallyDefender(r, d);
    const total = (0, exports.rallyTotals)(r).score, defense = t.score + supportScore, attackers = Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile }));
    const result = match ?? (0, matchup_1.resolveMatch)(attackers, [{ score: t.score, profile: t.profile }, ...(supportScore ? [{ score: supportScore }] : [])]);
    if (result) {
        (0, matchup_1.checkMatch)(result, total, defense);
        if (!(0, matchup_1.matchingSides)(result.attackers, attackers) || !(0, matchup_1.includesSide)(result.defenders, t.score, t.profile))
            return fail('PAIR_INTEGRITY');
    }
    const win = result?.attackerWon ?? total > defense, at = r.arriveAtMs, out = win ? 'VICTORY' : 'DEFEAT';
    const participants = Object.entries(r.entries).map(([id, e]) => { const p = players.get(id), m = verifyRallyMember(p, r, e); wound(m, win ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : cityMarch_1.MARCH_RULES.loserWoundedPercent); return { id, state: p, units: m.units, wounded: m.wounded }; });
    const loot = r.lootVersion === 1 ? (0, warLoot_1.settleLoot)(d, t.lootProtection, participants, r.id, now, win) : undefined;
    for (const [id, e] of Object.entries(r.entries)) {
        const p = players.get(id), m = verifyRallyMember(p, r, e);
        append(p, m, out, at, total, defense, result, undefined, loot?.receipts.get(id));
        m.returnAtMs = at + (0, exports.rallyTravel)(m.home, r.target, m.speed);
        m.deadlineVersion = 1;
        p.rallyCooldownUntilMs = m.returnAtMs + cityMarch_1.MARCH_RULES.attackerCooldownMs;
        returnRally(p, now);
    }
    wound(t, win ? cityMarch_1.MARCH_RULES.loserWoundedPercent : cityMarch_1.MARCH_RULES.winnerWoundedPercent);
    append(d, t, win ? 'DEFEAT' : 'VICTORY', at, defense, total, result, (0, combatDoctrine_1.wearFortification)(d, t.breakdown, 'RALLY', !win), loot?.loss);
    d.rallyCooldownUntilMs = at + cityMarch_1.MARCH_RULES.defenderCooldownMs;
    release(d, t);
    r.phase = 'CLOSED';
    r.outcome = out;
    r.closedAtMs = at;
    r.revision++;
    if (supportScore > 0)
        r.reinforcementScore = supportScore;
    if (result)
        r.match = result;
}
function returnRally(s, now) { const t = s.rallyDuty; if (!t || t.returnAtMs === null || now < t.returnAtMs)
    return false; release(s, t); return true; }
function checkRallyRecord(raw, tag) {
    if (raw === undefined)
        return null;
    const r = raw;
    if (!exact(r, ['id', 'realm', 'tag', 'revision', 'captain', 'targetUid', 'targetToken', 'target', 'openedAtMs', 'expiresAtMs', 'maxMembers', 'capacity', 'phase', 'entries', 'departAtMs', 'arriveAtMs', 'defenseScore', 'closedAtMs', 'outcome', ...(r?.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(r?.reinforcementScore !== undefined ? ['reinforcementScore'] : []), ...(r?.lootVersion !== undefined ? ['lootVersion'] : []), ...(r?.defenseProfile !== undefined ? ['defenseProfile'] : []), ...(r?.match !== undefined ? ['match'] : [])]) || r.lootVersion !== undefined && (r.lootVersion !== 1 || r.departAtMs === null) || !(0, alliance_1.validId)(r.id) || !(0, kingdoms_1.validKingdom)(r.realm) || r.tag !== tag || !(0, alliance_1.validTag)(tag) || !int(r.revision, 1) || !(0, alliance_1.validId)(r.captain) || !uid(r.targetUid) || !(0, alliance_1.validId)(r.targetToken) || !point(r.target) || !int(r.openedAtMs) || r.expiresAtMs !== r.openedAtMs + exports.RALLY_RULES.assemblyMs || !int(r.maxMembers, 3, 5) || !int(r.capacity, 300, exports.RALLY_RULES.maxCapacity) || !['ASSEMBLY', 'MARCHING', 'CLOSED'].includes(r.phase) || !map(r.entries) || !Object.hasOwn(r.entries, r.captain))
        return fail('RECORD_INTEGRITY');
    const ids = new Set();
    for (const [id, e] of Object.entries(r.entries)) {
        if (!exact(e, ['uid', 'identity', 'epoch', 'home', 'slot', 'hero', 'count', 'score', 'speed', 'joinedAtMs', ...(e?.profile !== undefined ? ['profile'] : [])]) || !(0, alliance_1.validId)(id) || id !== e.identity || !uid(e.uid) || e.uid === r.targetUid || ids.has(e.uid) || typeof e.epoch !== 'string' || !/^\d+:\d+$/.test(e.epoch) || !point(e.home) || same(e.home, r.target) || (0, world_1.distance)(e.home, r.target) > cityMarch_1.MARCH_RULES.range || !int(e.slot, 1, 3) || !int(e.hero, 1, 10) || !int(e.count, cityMarch_1.MARCH_RULES.minUnits, 10000) || !int(e.score, 1) || ![8, 10, 14].includes(e.speed) || !int(e.joinedAtMs, r.openedAtMs, r.expiresAtMs - 1))
            return fail('RECORD_INTEGRITY');
        if (e.profile !== undefined)
            (0, matchup_1.checkProfile)(e.profile, e.score, e.count);
        ids.add(e.uid);
    }
    const totals = (0, exports.rallyTotals)(r);
    if (r.reinforcementScore !== undefined && (!int(r.reinforcementScore, 1) || r.phase !== 'CLOSED' || !['VICTORY', 'DEFEAT'].includes(r.outcome ?? '')))
        return fail('RECORD_INTEGRITY');
    if (totals.members > r.maxMembers || totals.units > r.capacity)
        return fail('RECORD_INTEGRITY');
    if (r.defenseProfile !== undefined) {
        if (r.defenseScore === null)
            return fail('RECORD_INTEGRITY');
        (0, matchup_1.checkProfile)(r.defenseProfile, r.defenseScore);
    }
    if (r.match !== undefined) {
        if (r.phase !== 'CLOSED' || !['VICTORY', 'DEFEAT'].includes(r.outcome ?? ''))
            return fail('RECORD_INTEGRITY');
        (0, matchup_1.checkMatch)(r.match, totals.score, r.defenseScore + (r.reinforcementScore ?? 0), r.outcome === 'VICTORY');
        if (!(0, matchup_1.matchingSides)(r.match.attackers, Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile }))) || !(0, matchup_1.includesSide)(r.match.defenders, r.defenseScore, r.defenseProfile))
            return fail('RECORD_INTEGRITY');
    }
    if (r.phase === 'CLOSED' && ['VICTORY', 'DEFEAT'].includes(r.outcome ?? '') && r.reinforcementScore === undefined && r.defenseScore !== null) {
        const expected = (0, matchup_1.resolveMatch)(Object.values(r.entries).map(e => ({ score: e.score, profile: e.profile })), [{ score: r.defenseScore, profile: r.defenseProfile }]);
        if (!!expected !== !!r.match || r.match && r.match.defenders.length !== 1)
            return fail('RECORD_INTEGRITY');
    }
    const launched = r.departAtMs !== null;
    if (launched ? (!int(r.departAtMs, r.openedAtMs + exports.RALLY_RULES.minAssemblyMs, r.expiresAtMs - 1) || r.arriveAtMs !== (0, marchBoosts_1.travelTimeline)(r.departAtMs, rallyBaseEnd(r), r.outboundBoosts, 'OUTBOUND').end || Object.values(r.entries).some(e => e.joinedAtMs > r.departAtMs) || !int(r.defenseScore, 1) || totals.members < exports.RALLY_RULES.minMembers) : r.arriveAtMs !== null || r.defenseScore !== null || r.outboundBoosts !== undefined)
        return fail('RECORD_INTEGRITY');
    if (r.phase === 'ASSEMBLY' ? (launched || r.closedAtMs !== null || r.outcome !== null) : r.phase === 'MARCHING' ? (!launched || r.closedAtMs !== null || r.outcome !== null) : launched ? (r.outcome === 'RECALLED' ? (!int(r.closedAtMs, r.departAtMs, r.arriveAtMs - 1) || r.outboundBoosts?.some(b => b.atMs > r.closedAtMs)) : (r.closedAtMs !== r.arriveAtMs || r.outcome !== ((r.match?.attackerWon ?? totals.score > r.defenseScore + (r.reinforcementScore ?? 0)) ? 'VICTORY' : 'DEFEAT'))) : !(r.outcome === 'EXPIRED' ? r.closedAtMs === r.expiresAtMs : r.outcome === 'CANCELLED' && int(r.closedAtMs, r.openedAtMs, r.expiresAtMs - 1)))
        return fail('RECORD_INTEGRITY');
    return r;
}
function checkRallyState(s) {
    if (s.rallyCooldownUntilMs !== undefined && !int(s.rallyCooldownUntilMs))
        fail('STATE_INTEGRITY');
    const reports = s.rallyReports ?? [];
    if (!Array.isArray(reports) || reports.length > exports.RALLY_RULES.historyLimit)
        fail('STATE_INTEGRITY');
    const ids = new Set();
    let last = 0;
    for (const r of reports) {
        if (!exact(r, ['id', 'tag', 'realm', 'role', 'outcome', 'atMs', 'units', 'wounded', 'ownScore', 'groupScore', 'opponentScore', 'target', ...(r?.breakdown !== undefined ? ['breakdown'] : []), ...(r?.match !== undefined ? ['match'] : []), ...(r?.fortWear !== undefined ? ['fortWear'] : []), ...(r?.loot !== undefined ? ['loot'] : [])]) || !(0, alliance_1.validId)(r.id) || ids.has(r.id) || !(0, alliance_1.validTag)(r.tag) || !(0, kingdoms_1.validKingdom)(r.realm) || !['MEMBER', 'DEFENDER'].includes(r.role) || !['VICTORY', 'DEFEAT', 'CANCELLED', 'LEFT', 'EXPIRED', 'RECALLED'].includes(r.outcome) || !int(r.atMs, last) || !int(r.units, 0, 10000) || !int(r.wounded, 0, r.units) || r.outcome === 'RECALLED' && (r.wounded !== 0 || r.opponentScore !== 0) || !int(r.ownScore, 1) || !int(r.groupScore, 1) || !int(r.opponentScore) || !point(r.target))
            fail('STATE_INTEGRITY');
        if (r.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(r.breakdown, r.ownScore, r.role === 'MEMBER' ? 'ATTACK' : 'RALLY_DEFENSE');
        if (r.match !== undefined) {
            if (!['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, matchup_1.checkMatch)(r.match, r.role === 'MEMBER' ? r.groupScore : r.opponentScore, r.role === 'MEMBER' ? r.opponentScore : r.groupScore, r.role === 'MEMBER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        if (r.role === 'DEFENDER' && ['VICTORY', 'DEFEAT'].includes(r.outcome) && r.breakdown?.fortificationCondition !== undefined && r.breakdown.fortificationLevel > 0 && r.fortWear === undefined)
            fail('STATE_INTEGRITY');
        if (r.fortWear !== undefined) {
            if (r.role !== 'DEFENDER' || !['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, combatDoctrine_1.checkFortWear)(r.fortWear, r.breakdown, 'RALLY', r.outcome === 'VICTORY');
        }
        if (r.loot !== undefined) {
            if (!['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, warLoot_1.checkLootReceipt)(r.loot, r.role === 'MEMBER' ? r.outcome === 'VICTORY' : r.outcome === 'DEFEAT');
        }
        ids.add(r.id);
        last = r.atMs;
    }
    const t = s.rallyDuty;
    if (t === undefined)
        return;
    if (!exact(t, ['id', 'tag', 'realm', 'role', 'home', 'target', 'slot', 'hero', 'units', 'score', 'speed', 'joinedAtMs', 'departAtMs', 'arriveAtMs', 'returnAtMs', 'wounded', ...(t?.lootVersion !== undefined ? ['lootVersion'] : []), ...(t?.lootProtection !== undefined ? ['lootProtection'] : []), ...(t?.breakdown !== undefined ? ['breakdown'] : []), ...(t?.profile !== undefined ? ['profile'] : []), ...(t?.standingSince !== undefined ? ['standingSince'] : []), ...(t?.outboundBoosts !== undefined ? ['outboundBoosts', 'outboundBaseEndMs'] : []), ...(t?.returnBoosts !== undefined ? ['returnBoosts'] : []), ...(t?.returnStartedAtMs !== undefined ? ['returnStartedAtMs'] : []), ...(t?.deadlineVersion !== undefined ? ['deadlineVersion'] : [])]) || t.deadlineVersion !== undefined && t.deadlineVersion !== 1 || !(0, alliance_1.validId)(t.id) || !(0, alliance_1.validTag)(t.tag) || !s.home || t.realm !== s.home.realm || !point(t.home) || !point(t.target) || !same(s.home, t.home) || !['MEMBER', 'DEFENDER'].includes(t.role) || s.cityMarch || !int(t.slot, 0, 3) || !int(t.hero, 0, 10) || !map(t.units) || !map(t.wounded) || Object.entries(t.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || Object.entries(t.wounded).some(([k, n]) => !int(n, 1, t.units[k] ?? 0)) || (0, exports.unitCount)(t.units) > (0, formations_1.formationCapacity)(s) || !int(t.score, 1) || t.speed !== (0, warProperties_1.corpsTerms)(s, 0, 0, t.units, 0).speed || !int(t.joinedAtMs))
        fail('STATE_INTEGRITY');
    (0, warLoot_1.checkLootDuty)(t);
    if (t.lootVersion !== undefined && t.departAtMs === null)
        fail('STATE_INTEGRITY');
    if (t.breakdown !== undefined)
        (0, combatDoctrine_1.checkScoreBreakdown)(t.breakdown, t.score, t.role === 'MEMBER' ? 'ATTACK' : 'RALLY_DEFENSE');
    (0, garrison_1.checkStandingDuty)(s, t, t.departAtMs ?? t.joinedAtMs);
    if (t.profile !== undefined)
        (0, matchup_1.checkProfile)(t.profile, t.score, (0, exports.unitCount)(t.units), t.units, t.breakdown?.doctrine, t.breakdown ? Math.floor(t.breakdown.base * t.breakdown.scalePercent / 100) : t.score);
    if (t.role === 'MEMBER' && (t.slot === 0 || t.hero === 0 || (0, exports.unitCount)(t.units) < cityMarch_1.MARCH_RULES.minUnits || same(t.home, t.target) || (0, world_1.distance)(t.home, t.target) > cityMarch_1.MARCH_RULES.range) || t.role === 'DEFENDER' && (!same(t.home, t.target) || t.departAtMs === null) || t.slot === 0 && (t.hero !== 0 || (0, exports.unitCount)(t.units) !== 0) || t.slot > 0 && (!t.hero || !s.heroes[String(t.hero)]?.unlocked || !(0, exports.unitCount)(t.units)))
        fail('STATE_INTEGRITY');
    if (t.departAtMs === null ? t.arriveAtMs !== null || t.returnAtMs !== null || t.outboundBoosts !== undefined : !int(t.departAtMs, t.joinedAtMs) || !int(t.arriveAtMs, t.departAtMs + 1, t.departAtMs + cityMarch_1.MARCH_RULES.baseMs + cityMarch_1.MARCH_RULES.range * cityMarch_1.MARCH_RULES.tileMs))
        fail('STATE_INTEGRITY');
    if (t.departAtMs !== null) {
        const base = t.outboundBaseEndMs ?? t.arriveAtMs;
        if (!int(base, t.departAtMs + cityMarch_1.MARCH_RULES.baseMs, t.departAtMs + cityMarch_1.MARCH_RULES.baseMs + cityMarch_1.MARCH_RULES.range * cityMarch_1.MARCH_RULES.tileMs) || t.role === 'MEMBER' && base < t.departAtMs + (0, exports.rallyTravel)(t.home, t.target, t.speed) || t.arriveAtMs !== (0, marchBoosts_1.travelTimeline)(t.departAtMs, base, t.outboundBoosts, 'OUTBOUND').end)
            fail('STATE_INTEGRITY');
    }
    if (t.returnStartedAtMs !== undefined && (t.departAtMs === null || t.arriveAtMs === null || t.returnAtMs === null || !int(t.returnStartedAtMs, t.departAtMs, t.arriveAtMs - 1) || t.outboundBoosts?.some(b => b.atMs > t.returnStartedAtMs)))
        fail('STATE_INTEGRITY');
    if (t.returnAtMs === null ? (ids.has(t.id) || Object.keys(t.wounded).length > 0 || t.returnBoosts !== undefined) : t.role !== 'MEMBER' || !ids.has(t.id) || t.arriveAtMs === null)
        fail('STATE_INTEGRITY');
    if (t.returnAtMs !== null) {
        const timing = rallyReturnTiming(t);
        if (t.returnAtMs !== (0, marchBoosts_1.travelTimeline)(timing.start, timing.baseEnd, t.returnBoosts, 'RETURN').end)
            fail('STATE_INTEGRITY');
    }
    // Check conflict using a copy without its own rally duty.
    if (t.slot > 0 && (0, cityMarch_1.marchSlotBusy)({ ...s, rallyDuty: undefined }, t.slot, t.hero))
        fail('STATE_INTEGRITY');
    if (t.returnAtMs !== null) {
        const r = reports.find(x => x.id === t.id), timing = rallyReturnTiming(t), rate = r.outcome === 'RECALLED' ? 0 : r.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : cityMarch_1.MARCH_RULES.loserWoundedPercent;
        if ((r.loot !== undefined) !== (t.lootVersion === 1 && r.outcome !== 'RECALLED'))
            fail('STATE_INTEGRITY');
        if (r.loot)
            (0, warLoot_1.checkLootReceipt)(r.loot, r.outcome === 'VICTORY', r.outcome === 'VICTORY' ? (0, warLoot_1.lootCapacity)(t.units, t.wounded) : 0);
        if (!['VICTORY', 'DEFEAT', 'RECALLED'].includes(r.outcome) || (r.outcome === 'RECALLED') !== (t.returnStartedAtMs !== undefined) || r.atMs !== timing.start || r.units !== (0, exports.unitCount)(t.units) || r.wounded !== (0, exports.unitCount)(t.wounded) || r.ownScore !== t.score || r.match !== undefined && !(0, matchup_1.includesSide)(r.match.attackers, t.score, t.profile) || !(0, combatDoctrine_1.sameScoreBreakdown)(t.breakdown, r.breakdown) || r.role !== t.role || r.realm !== t.realm || r.tag !== t.tag || !same(r.target, t.target) || Object.entries(t.units).some(([k, n]) => (t.wounded[k] ?? 0) !== Math.floor(n * rate / 100)) || s.rallyCooldownUntilMs !== timing.baseEnd + cityMarch_1.MARCH_RULES.attackerCooldownMs)
            fail('STATE_INTEGRITY');
    }
}
function rallyPersonalView(s, now) {
    const t = s.rallyDuty;
    let speedups = [], movement = null;
    if (t?.role === 'MEMBER' && t.departAtMs !== null && t.arriveAtMs !== null) {
        const returning = t.returnAtMs !== null, timing = returning ? rallyReturnTiming(t) : null, start = timing?.start ?? t.departAtMs, base = timing?.baseEnd ?? t.outboundBaseEndMs ?? t.arriveAtMs, trail = returning ? t.returnBoosts : t.outboundBoosts, phase = returning ? 'RETURN' : 'OUTBOUND';
        const progress = (0, marchBoosts_1.travelTimeline)(start, base, trail, phase).at(now);
        speedups = (0, marchBoosts_1.boostOptions)(s, start, base, trail, phase, now);
        movement = { atMs: now, progressPpm: timing ? Math.floor(timing.fraction * (1000000 - progress) / 1000000) : progress };
    }
    return { active: t ? { ...t, speedups, movement, phase: t.returnAtMs !== null ? 'RETURNING' : t.departAtMs === null ? 'ASSEMBLY' : now < t.arriveAtMs ? 'MARCHING' : 'READY' } : null, reports: s.rallyReports ?? [], cooldownUntilMs: s.rallyCooldownUntilMs ?? 0 };
}
function rallyView(r, id, now) { if (!r)
    return null; const { targetUid, targetToken, defenseProfile, entries, ...publicFields } = r; return { ...publicFields, defenseScore: r.phase === 'CLOSED' && (r.outcome === 'VICTORY' || r.outcome === 'DEFEAT') ? r.defenseScore + (r.reinforcementScore ?? 0) : null, ...(0, exports.rallyTotals)(r), mine: Object.hasOwn(entries, id), captainMe: r.captain === id, canRecall: r.phase === 'MARCHING' && r.captain === id && now < r.arriveAtMs, canLaunch: r.phase === 'ASSEMBLY' && r.captain === id && now >= r.openedAtMs + exports.RALLY_RULES.minAssemblyMs && now < r.expiresAtMs && (0, exports.rallyTotals)(r).members >= exports.RALLY_RULES.minMembers, entries: Object.values(entries).map(({ uid, epoch, ...e }) => e) }; }

},
"./rallyDeadlines":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rallyReturnKey = exports.rallyGroupKey = exports.RALLY_DEADLINE_BATCH = void 0;
exports.rallyGroupDeadline = rallyGroupDeadline;
exports.rallyReturnDeadline = rallyReturnDeadline;
exports.checkRallyDeadline = checkRallyDeadline;
exports.verifyRallyDeadline = verifyRallyDeadline;
exports.retryRallyDeadline = retryRallyDeadline;
// Internal realm-scoped tasks. Group tasks track the current assembly/march.
// Personal return tasks survive replacement of the alliance board.
const node_crypto_1 = require("node:crypto");
const alliance_1 = require("./alliance");
const kingdoms_1 = require("./kingdoms");
exports.RALLY_DEADLINE_BATCH = 20;
const rallyGroupKey = (id) => 'g_' + id;
exports.rallyGroupKey = rallyGroupKey;
const rallyReturnKey = (id, uid) => 'r_' + id + '_' + (0, node_crypto_1.createHash)('sha256').update(uid).digest('hex');
exports.rallyReturnKey = rallyReturnKey;
const fail = () => { throw Error('RALLY_DEADLINE_INTEGRITY'); };
const validUid = (uid) => typeof uid === 'string' && uid.length > 0 && uid.length <= 128 && !uid.includes('/');
const validTime = (n) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
function rallyGroupDeadline(r) {
    if (r.phase === 'CLOSED')
        return null;
    if (!(0, kingdoms_1.validKingdom)(r.realm))
        return fail();
    const dueAtMs = r.phase === 'ASSEMBLY' ? r.expiresAtMs : r.arriveAtMs;
    if (!validTime(dueAtMs))
        return fail();
    return { id: (0, exports.rallyGroupKey)(r.id), realm: r.realm, tag: r.tag, rallyId: r.id, phase: r.phase === 'ASSEMBLY' ? 'ASSEMBLY' : 'ARRIVAL', uid: null, dueAtMs, runAtMs: dueAtMs, attempts: 0 };
}
function rallyReturnDeadline(uid, t) {
    if (!validUid(uid) || !(0, kingdoms_1.validKingdom)(t.realm) || t.role !== 'MEMBER' || !validTime(t.returnAtMs))
        return fail();
    return { id: (0, exports.rallyReturnKey)(t.id, uid), realm: t.realm, tag: t.tag, rallyId: t.id, phase: 'RETURN', uid, dueAtMs: t.returnAtMs, runAtMs: t.returnAtMs, attempts: 0 };
}
function checkRallyDeadline(raw, id, realm) {
    const t = raw, keys = ['id', 'realm', 'tag', 'rallyId', 'phase', 'uid', 'dueAtMs', 'runAtMs', 'attempts'];
    if (!t || typeof t !== 'object' || Array.isArray(t) || Object.keys(t).length !== keys.length || !keys.every(k => Object.hasOwn(t, k)) || t.id !== id || !(0, kingdoms_1.validKingdom)(realm) || t.realm !== realm || !(0, alliance_1.validTag)(t.tag) || !(0, alliance_1.validId)(t.rallyId) || !validTime(t.dueAtMs) || !validTime(t.runAtMs) || t.runAtMs < t.dueAtMs || !Number.isSafeInteger(t.attempts) || t.attempts < 0 || t.attempts > 10 || t.attempts === 0 && t.runAtMs !== t.dueAtMs)
        return fail();
    if (t.phase === 'RETURN') {
        if (!validUid(t.uid) || id !== (0, exports.rallyReturnKey)(t.rallyId, t.uid))
            return fail();
    }
    else if (!['ASSEMBLY', 'ARRIVAL'].includes(t.phase) || t.uid !== null || id !== (0, exports.rallyGroupKey)(t.rallyId))
        return fail();
    return t;
}
function verifyRallyDeadline(t, expected) {
    if (!expected || t.id !== expected.id || t.realm !== expected.realm || t.tag !== expected.tag || t.rallyId !== expected.rallyId || t.phase !== expected.phase || t.uid !== expected.uid || t.dueAtMs !== expected.dueAtMs)
        fail();
}
// A failing reservation must not starve later due work. Only queue scheduling changes;
// the authoritative event deadline remains untouched.
function retryRallyDeadline(t, now) {
    const attempts = Math.min(10, t.attempts + 1), delay = Math.min(15 * 60000, 30000 * 2 ** (attempts - 1));
    return { ...t, attempts, runAtMs: Math.max(now, t.dueAtMs) + delay };
}

},
"./realm":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TROOP_NORMAL_LEVELS = exports.REALM_GATES = exports.HAZM_MAX = exports.REALM_MAX = void 0;
exports.realmThreshold = realmThreshold;
exports.realmLevel = realmLevel;
exports.hazmLevel = hazmLevel;
exports.troopTierView = troopTierView;
exports.trainingTier = trainingTier;
exports.contributionBreakdown = contributionBreakdown;
exports.contribution = contribution;
exports.contributionDelta = contributionDelta;
exports.palaceWindow = palaceWindow;
exports.realmPointsForState = realmPointsForState;
exports.realmLevelForState = realmLevelForState;
exports.hazmQuote = hazmQuote;
exports.realmView = realmView;
exports.promotionTerms = promotionTerms;
const catalog_1 = require("./catalog");
// v0.5.28: deterministic preview rules. Never treat a device score as a shared realm score.
exports.REALM_MAX = 100, exports.HAZM_MAX = 10;
exports.REALM_GATES = [{ id: 'PALACE', level: 10 }, { id: 'NEW_CIVIC_BUILDINGS', level: 15 }, { id: 'ADVANCED_HEROES', level: 20 }, { id: 'SEASONAL_TASKS', level: 25 }, { id: 'ADVANCED_TROOPS', level: 30 }];
function realmThreshold(level) { if (!Number.isInteger(level) || level < 1 || level > exports.REALM_MAX)
    throw Error('INVALID_REALM_LEVEL'); return 100 * (level - 1) ** 2; }
function realmLevel(points) { if (!Number.isSafeInteger(points) || points < 0)
    throw Error('INVALID_REALM_POINTS'); return Math.min(exports.REALM_MAX, 1 + Math.floor(Math.sqrt(points / 100))); }
function hazmLevel(s, b) { return s.hazm?.[b] ?? 0; }
// One authoritative unlock schedule for quote, execution and Android rendering.
exports.TROOP_NORMAL_LEVELS = [1, 4, 7, 10, 13, 16, 19, 22, 25, 30];
const troopBuilding = { INFANTRY: 'BARRACKS_1', CAVALRY: 'BARRACKS_2', ARCHER: 'ARCHERY_RANGE', SIEGE: 'BARRACKS_2' };
function troopTierView(s, t, tier) { if (!Number.isInteger(tier) || tier < 1 || tier > 10)
    throw Error('INVALID_TROOPS'); const building = troopBuilding[t], requiredNormal = exports.TROOP_NORMAL_LEVELS[tier - 1], requiredHazm = tier === 10 ? 10 : 0; return { tier, building, requiredNormal, requiredHazm, unlocked: t !== 'SIEGE' && s.buildings[building] >= requiredNormal && hazmLevel(s, building) >= requiredHazm }; }
function trainingTier(s, t) { for (let tier = 10; tier >= 1; tier--)
    if (troopTierView(s, t, tier).unlocked)
        return tier; return 0; }
// Capped permanent achievements, not cash, inventory balances, or repeatedly cancelled jobs.
function contributionBreakdown(s) { return { buildings: Object.values(s.buildings).reduce((n, l) => n + 10 * (l * l - 1), 0), research: Object.values(s.research).reduce((n, l) => n + 200 * l, 0), hazm: Object.values(s.hazm ?? {}).reduce((n, l) => n + 1000 * l, 0), training: Math.min(100000, Math.floor((s.activities?.counts.train ?? 0) / 10)), promotion: Math.min(50000, Math.floor((s.activities?.counts.promote ?? 0) / 10)), provinces: Object.values(s.province?.entries ?? {}).filter(e => e.claimedAtMs !== null).length * 100, ...(s.regionalSeatHonors ? { regionalSeats: Math.min(24, s.regionalSeatHonors) * 25 } : {}) }; }
function contribution(s) { return Object.values(contributionBreakdown(s)).reduce((total, n) => total + n, 0); }
// High-water aggregation helper; called inside the authenticated emulator transaction.
function contributionDelta(previous, current) { if (![previous, current].every(n => Number.isSafeInteger(n) && n >= 0))
    throw Error('INVALID_REALM_POINTS'); const accepted = Math.max(previous, current); return { accepted, delta: accepted - previous }; }
function palaceWindow(now, level) { if (!Number.isSafeInteger(now) || now < 0)
    throw Error('INVALID_TIME'); const week = 604800000, monday = Math.floor((now + 259200000) / week) * week - 259200000; const start = monday + 5 * 86400000 + 15 * 3600000, end = start + 4 * 3600000; const phase = level < 10 ? 'LOCKED' : now < start ? 'SCHEDULED' : now < end ? 'OPEN' : 'CLOSED'; return { phase, requiredLevel: 10, startAtMs: start, endAtMs: end, nextStartAtMs: now >= end ? start + week : start, weekId: Math.floor((now + 259200000) / week) }; }
const support = { FARM_1: 'MINE_1', MINE_1: 'GOLD_1', GOLD_1: 'FARM_1', BARRACKS_1: 'HOSPITAL', BARRACKS_2: 'ROYAL_CAMP', ARCHERY_RANGE: 'BARRACKS_1', HOSPITAL: 'FARM_1', ROYAL_CAMP: 'BARRACKS_1' };
function realmPointsForState(s) { return s.sharedRealmPoints ?? contribution(s); }
function realmLevelForState(s) { return realmLevel(realmPointsForState(s)); }
function hazmQuote(s, b, level = realmLevelForState(s)) {
    const current = hazmLevel(s, b);
    if (current >= exports.HAZM_MAX)
        return null;
    const target = current + 1;
    const [w, i, g] = catalog_1.BUILDINGS[b];
    const factor = 1.30 ** 28 * 1.45 * 1.20 ** (target - 1);
    const cost = { wheat: Math.ceil(w * factor), iron: Math.ceil(i * factor), gold: Math.ceil(g * 1.28 ** 28 * 1.45 * 1.20 ** (target - 1)) };
    const durationMs = Math.ceil(86400 * (b === 'CASTLE' ? 24 : 10) * 1.14 ** (target - 1)) * 1000;
    const requiredRealm = 10 + 3 * target;
    const requirements = [];
    const add = (building, normal, hazm) => { const currentNormal = s.buildings[building], currentHazm = hazmLevel(s, building); requirements.push({ building, normal, hazm, currentNormal, currentHazm, met: currentNormal >= normal && currentHazm >= hazm }); };
    add(b, 30, current);
    if (b === 'CASTLE') {
        for (const key of Object.keys(catalog_1.BUILDINGS))
            if (key !== 'CASTLE')
                add(key, 30, target - 1);
    }
    else {
        add('CASTLE', 30, target);
        add(support[b], 30, target - 1);
    }
    const branch = b === 'CASTLE' || b === 'ROYAL_CAMP' ? 'CONSTRUCTION' : b === 'FARM_1' || b === 'MINE_1' || b === 'GOLD_1' ? 'ECONOMY' : 'TRAINING';
    const requiredResearch = 15 + Math.ceil(target / 2), research = { branch, required: requiredResearch, current: s.research[branch], met: s.research[branch] >= requiredResearch };
    const deficit = Object.fromEntries(Object.keys(cost).map(k => [k, Math.max(0, cost[k] - s.resources[k])]));
    const afterCollection = Object.fromEntries(Object.keys(cost).map(k => [k, Math.max(0, deficit[k] - s.production.pending[k])]));
    const blockers = [];
    if (requirements.some(r => !r.met))
        blockers.push('HAZM_REQUIREMENTS');
    if (!research.met)
        blockers.push('RESEARCH_REQUIREMENTS');
    if (level < requiredRealm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (s.jobs.some(j => j.kind === 'BUILD' || j.kind === 'HAZM' || j.kind === 'FORTIFICATION' || j.kind === 'FORTIFICATION_REPAIR'))
        blockers.push('QUEUE_BUSY');
    if (Object.keys(cost).some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { building: b, current, target, cost, durationMs, requiredRealm, requirements, research, deficit, afterCollection, blockers, ready: blockers.length === 0, storageBonusPercent: ['FARM_1', 'MINE_1', 'GOLD_1'].includes(b) ? 8 * target : 0, bonusPercent: 2 * target };
}
function realmView(s, now) { const personalPoints = contribution(s), points = realmPointsForState(s), level = realmLevel(points); return { mode: s.sharedRealmPoints === undefined ? 'PERSONAL_PREVIEW' : 'SHARED_EMULATOR', level, points, personalPoints, contributions: contributionBreakdown(s), threshold: realmThreshold(level), nextThreshold: level === 100 ? null : realmThreshold(level + 1), gates: exports.REALM_GATES.map(g => ({ ...g, unlocked: level >= g.level, implemented: g.id === 'PALACE' || g.id === 'ADVANCED_HEROES' || g.id === 'NEW_CIVIC_BUILDINGS' || g.id === 'SEASONAL_TASKS' })), palace: palaceWindow(now, level), hazm: Object.keys(catalog_1.BUILDINGS).map(building => ({ building, current: hazmLevel(s, building), next: hazmQuote(s, building, level), job: s.jobs.find(j => j.kind === 'HAZM' && j.target === building) ?? null })) }; }
function promotionTerms(t, from, to, amount) { if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > 10 || to <= from || !Number.isInteger(amount) || amount < 1 || amount > 10000)
    throw Error('INVALID_TROOPS'); const [w, i, g, sec] = catalog_1.TROOPS[t]; let wheat = 0, iron = 0, gold = 0, seconds = 0; for (let tier = from; tier < to; tier++) {
    const delta = 1.24 ** tier - 1.24 ** (tier - 1);
    wheat += Math.ceil(w * delta);
    iron += Math.ceil(i * delta);
    gold += Math.ceil(g * delta);
    seconds += Math.ceil(sec * 1.16 ** tier * .5);
} return { cost: { wheat: wheat * amount, iron: iron * amount, gold: gold * amount }, durationMs: seconds * amount * 1000 }; }

},
"./realmRegistry":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registryCapacity = registryCapacity;
exports.checkedRegistry = checkedRegistry;
exports.bootstrapRegistry = bootstrapRegistry;
exports.realmEntry = realmEntry;
exports.admitRealm = admitRealm;
// Server-owned admissions and immutable founding epochs. A slot counts a lifetime admission,
// including transfers; departing cannot reopen capacity or recycle realm identities.
const kingdoms_1 = require("./kingdoms");
const stageAccess_1 = require("./stageAccess");
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const fail = (code = 'INTEGRITY') => { throw Error('KINGDOM_REGISTRY_' + code); };
function registryCapacity(env) {
    if ((0, stageAccess_1.access)(env).mode !== 'STAGE' || env.BTT_STAGE_DYNAMIC_KINGDOMS !== 'true')
        return null;
    const raw = env.BTT_STAGE_KINGDOM_CAPACITY ?? '500';
    if (!/^\d{1,3}$/.test(raw) || !int(Number(raw), 2, 500))
        return fail('CONFIG');
    return Number(raw);
}
function checkedRegistry(raw, capacity, now) {
    const r = raw;
    if (!int(now) || !int(capacity, 2, 500) || !exact(r, ['version', 'revision', 'capacity', 'entries']) || r.version !== 1 || r.capacity !== capacity || !int(r.revision, 1) || !Array.isArray(r.entries) || r.entries.length < 1 || r.entries.length > kingdoms_1.MAX_KINGDOMS)
        return fail();
    let last = 0, founding = false, admissions = 0;
    for (const [i, e] of r.entries.entries()) {
        if (!exact(e, ['id', 'number', 'capacity', 'admitted', 'openedAtMs', 'origin']) || e.number !== i + 1 || e.id !== 'demo-realm-' + e.number || !(0, kingdoms_1.validKingdom)(e.id) || !int(e.capacity, 2) || !int(e.admitted, 0, e.capacity))
            return fail();
        if (e.origin === 'LEGACY') {
            if (founding || i >= kingdoms_1.KINGDOMS.length || e.openedAtMs !== null || e.capacity < 500)
                return fail();
        }
        else if (e.origin === 'FOUNDING') {
            if (e.capacity !== capacity || !int(e.openedAtMs, last, now) || e.admitted === 0)
                return fail();
            founding = true;
            last = e.openedAtMs;
        }
        else
            return fail();
        admissions += e.admitted;
    }
    if (!int(admissions) || r.revision > admissions + 1)
        return fail();
    return r;
}
function bootstrapRegistry(capacity, legacy) {
    if (!int(capacity, 2, 500) || legacy.length !== kingdoms_1.KINGDOMS.length || legacy.some(e => !int(e.contributors) || typeof e.exists !== 'boolean' || !e.exists && e.contributors !== 0))
        return fail();
    if (!legacy.some(e => e.exists))
        return null;
    return { version: 1, revision: 1, capacity, entries: kingdoms_1.KINGDOMS.map((k, i) => ({ ...k, capacity: Math.max(k.capacity, legacy[i].contributors), admitted: legacy[i].contributors, openedAtMs: null, origin: 'LEGACY' })) };
}
function realmEntry(r, id) {
    return r.entries.find(e => e.id === id) ?? fail('NOT_OPEN');
}
function admitRealm(r, capacity, now, destination) {
    if (r)
        checkedRegistry(r, capacity, now);
    const entries = r ? structuredClone(r.entries) : [];
    let e = destination ? entries.find(e => e.id === destination) : entries.find(e => e.admitted < e.capacity);
    if (destination && !e)
        return fail('NOT_OPEN');
    if (!e) {
        if (entries.length >= kingdoms_1.MAX_KINGDOMS)
            return fail('LIMIT');
        const number = entries.length + 1;
        e = { id: ('demo-realm-' + number), number, capacity, admitted: 0, openedAtMs: now, origin: 'FOUNDING' };
        entries.push(e);
    }
    if (e.admitted >= e.capacity)
        throw Error('KINGDOM_CAPACITY');
    e.admitted++;
    return { id: e.id, registry: checkedRegistry({ version: 1, revision: (r?.revision ?? 0) + 1, capacity, entries }, capacity, now), created: !r?.entries.some(x => x.id === e.id) };
}

},
"./regionalSeats":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptySeat = exports.seatStart = exports.seatWeek = exports.seatAction = exports.SEAT_ACTIONS = exports.SEAT_RULES = void 0;
exports.checkSeat = checkSeat;
exports.checkSeatTicket = checkSeatTicket;
exports.seatTicketMatches = seatTicketMatches;
exports.seatRanking = seatRanking;
exports.steward = steward;
exports.seatLandEligible = seatLandEligible;
exports.seatAccess = seatAccess;
exports.supportQuote = supportQuote;
exports.supportSeat = supportSeat;
exports.claimQuote = claimQuote;
exports.claimSeat = claimSeat;
exports.seatView = seatView;
const alliance_1 = require("./alliance");
const worldLand_1 = require("./worldLand");
const provinces_1 = require("./provinces");
const season_1 = require("./season");
const kingdoms_1 = require("./kingdoms");
exports.SEAT_RULES = { castle: 8, minLand: 3, dailyLimit: 3, weeklyLimit: 12, minMembers: 2, minUnits: 6, awardUnits: 3, maxParticipants: 500, honorCap: 24, honorRealmPoints: 25, cost: { wheat: 1600, iron: 900, gold: 120 }, award: { wheat: 3000, iron: 1800, gold: 200 }, weekMs: season_1.SEASON_WEEK_MS };
exports.SEAT_ACTIONS = ['SUPPORT_REGIONAL_SEAT', 'CLAIM_REGIONAL_SEAT'];
const seatAction = (x) => exports.SEAT_ACTIONS.includes(x);
exports.seatAction = seatAction;
const fail = (x) => { throw Error('SEAT_' + x); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const map = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const exact = (x, k) => map(x) && Object.keys(x).length === k.length && k.every(v => Object.hasOwn(x, v));
exports.seatWeek = season_1.seasonWeek;
const seatStart = (week) => week * season_1.SEASON_WEEK_MS - 259200000;
exports.seatStart = seatStart;
const epoch = (m) => m.joinedAtMs + ':' + (m.joinedRevision ?? 0);
const validEpoch = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x);
const emptySeat = (region, week) => ({ region, week, revision: 0, entries: {} });
exports.emptySeat = emptySeat;
function checkSeat(raw, region, week) {
    if (!(0, provinces_1.validProvince)(region) || !int(week, 1))
        return fail('INTEGRITY');
    if (raw === undefined)
        return (0, exports.emptySeat)(region, week);
    const r = raw;
    if (!exact(r, ['week', 'region', 'revision', 'entries']) || r.week !== week || r.region !== region || !int(r.revision, 0, exports.SEAT_RULES.maxParticipants * exports.SEAT_RULES.weeklyLimit) || !map(r.entries) || Object.keys(r.entries).length > exports.SEAT_RULES.maxParticipants)
        return fail('INTEGRITY');
    let sum = 0;
    for (const [id, e] of Object.entries(r.entries)) {
        if (!(0, alliance_1.validId)(id) || !exact(e, ['tag', 'epoch', 'days', 'units', 'firstAtMs', 'lastAtMs']) || !(0, alliance_1.validTag)(e.tag) || !validEpoch(e.epoch) || !Array.isArray(e.days) || e.days.length !== 7 || e.days.some(d => !int(d, 0, exports.SEAT_RULES.dailyLimit)) || !int(e.units, 1, exports.SEAT_RULES.weeklyLimit) || e.days.reduce((a, b) => a + b, 0) !== e.units || !int(e.firstAtMs, (0, exports.seatStart)(week), (0, exports.seatStart)(week + 1) - 1) || !int(e.lastAtMs, e.firstAtMs, (0, exports.seatStart)(week + 1) - 1) || !e.days[Math.floor((e.firstAtMs - (0, exports.seatStart)(week)) / 86400000)] || !e.days[Math.floor((e.lastAtMs - (0, exports.seatStart)(week)) / 86400000)] || e.days.some((d, i) => d > 0 && (i < Math.floor((e.firstAtMs - (0, exports.seatStart)(week)) / 86400000) || i > Math.floor((e.lastAtMs - (0, exports.seatStart)(week)) / 86400000))))
            return fail('INTEGRITY');
        sum += e.units;
    }
    if (sum !== r.revision)
        return fail('INTEGRITY');
    return r;
}
function checkSeatTicket(raw, week) {
    if (raw === undefined)
        return null;
    const t = raw;
    if (!exact(t, ['realm', 'week', 'region', 'tag', 'epoch', 'units', 'claimed']) || !(0, kingdoms_1.validKingdom)(t.realm) || t.week !== week || !(0, provinces_1.validProvince)(t.region) || !(0, alliance_1.validTag)(t.tag) || !validEpoch(t.epoch) || !int(t.units, 1, exports.SEAT_RULES.weeklyLimit) || typeof t.claimed !== 'boolean' || t.claimed && t.units < exports.SEAT_RULES.awardUnits)
        return fail('INTEGRITY');
    return t;
}
function seatTicketMatches(t, r, id, realm) {
    const e = r.entries[id];
    if (!t) {
        if (e)
            return fail('INTEGRITY');
        return;
    }
    // A ticket for another region/kingdom is expected to have no entry in this board.
    if (t.realm !== realm || t.region !== r.region) {
        if (e)
            return fail('INTEGRITY');
        return;
    }
    if (!e || t.tag !== e.tag || t.epoch !== e.epoch || t.units !== e.units)
        return fail('INTEGRITY');
}
function seatRanking(r) {
    const teams = new Map();
    for (const e of Object.values(r.entries)) {
        const t = teams.get(e.tag) ?? { tag: e.tag, units: 0, members: 0, firstAtMs: e.firstAtMs };
        t.units += e.units;
        t.members++;
        t.firstAtMs = Math.min(t.firstAtMs, e.firstAtMs);
        teams.set(e.tag, t);
    }
    return [...teams.values()].map(t => ({ ...t, qualified: t.units >= exports.SEAT_RULES.minUnits && t.members >= exports.SEAT_RULES.minMembers })).sort((a, b) => Number(b.qualified) - Number(a.qualified) || b.units - a.units || b.members - a.members || a.firstAtMs - b.firstAtMs || a.tag.localeCompare(b.tag));
}
function steward(r) { return seatRanking(r).find(t => t.qualified) ?? null; }
function seatLandEligible(a, region) {
    const p = a.flag ? (0, worldLand_1.parseTile)(a.flag) : null;
    return !!p && (0, provinces_1.provinceAt)(p.x, p.y) === region && a.plots.filter(k => { const q = (0, worldLand_1.parseTile)(k); return (0, provinces_1.provinceAt)(q.x, q.y) === region; }).length >= exports.SEAT_RULES.minLand;
}
function seatAccess(s, m, region) {
    const blockers = [];
    if (!s.home)
        blockers.push('JOIN_WORLD_REQUIRED');
    if (s.buildings.CASTLE < exports.SEAT_RULES.castle)
        blockers.push('SEAT_CASTLE_REQUIRED');
    if (!m)
        blockers.push('SEAT_ALLIANCE_REQUIRED');
    else {
        const a = (0, worldLand_1.checkAllianceLand)(m.land, m.tag);
        if (!seatLandEligible(a, region))
            blockers.push('SEAT_LAND_REQUIRED');
    }
    return blockers;
}
function supportQuote(s, m, r, t, id, realm, now) {
    seatTicketMatches(t, r, id, realm);
    const b = seatAccess(s, m, r.region), entry = r.entries[id], day = Math.floor((now - (0, exports.seatStart)(r.week)) / 86400000);
    if ((0, exports.seatWeek)(now) !== r.week)
        b.push('SEAT_WEEK_CHANGED');
    if (t?.claimed && t.region === r.region && t.realm === realm)
        return fail('INTEGRITY');
    if (t && (t.region !== r.region || t.realm !== realm || t.tag !== m?.tag || t.epoch !== (m ? epoch(m.member) : null)))
        b.push('SEAT_PARTICIPATION_PINNED');
    if (entry && entry.units >= exports.SEAT_RULES.weeklyLimit)
        b.push('SEAT_WEEKLY_LIMIT');
    if (entry && entry.days[day] >= exports.SEAT_RULES.dailyLimit)
        b.push('SEAT_DAILY_LIMIT');
    if (!entry && Object.keys(r.entries).length >= exports.SEAT_RULES.maxParticipants)
        b.push('SEAT_CAPACITY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < exports.SEAT_RULES.cost[k]))
        b.push('INSUFFICIENT_RESOURCES');
    return { eligible: !b.length, blockers: b, cost: exports.SEAT_RULES.cost, units: entry?.units ?? 0, today: entry?.days[day] ?? 0 };
}
function supportSeat(s, m, r, t, id, realm, now) {
    const q = supportQuote(s, m, r, t, id, realm, now);
    if (!q.eligible || !m)
        throw Error(q.blockers[0] ?? 'SEAT_ALLIANCE_REQUIRED');
    const next = structuredClone(r), prior = next.entries[id], day = Math.floor((now - (0, exports.seatStart)(r.week)) / 86400000);
    const e = prior ?? { tag: m.tag, epoch: epoch(m.member), days: Array(7).fill(0), units: 0, firstAtMs: now, lastAtMs: now };
    if (now < e.lastAtMs)
        return fail('INTEGRITY');
    e.days[day]++;
    e.units++;
    e.lastAtMs = now;
    next.entries[id] = e;
    next.revision++;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const ticket = { realm, region: r.region, week: r.week, tag: e.tag, epoch: e.epoch, units: e.units, claimed: false };
    checkSeat(next, r.region, r.week);
    seatTicketMatches(ticket, next, id, realm);
    return { round: next, ticket };
}
function claimQuote(s, m, r, t, id, realm, now) {
    seatTicketMatches(t, r, id, realm);
    const b = [], w = steward(r);
    if ((0, exports.seatWeek)(now) <= r.week)
        b.push('SEAT_AWARD_WINDOW');
    if (!t || t.realm !== realm || t.region !== r.region || !w || t.tag !== w.tag || t.units < exports.SEAT_RULES.awardUnits)
        b.push('SEAT_AWARD_NOT_EARNED');
    else if (t.claimed)
        b.push('SEAT_AWARD_CLAIMED');
    if (!m || !t || m.tag !== t.tag || epoch(m.member) !== t.epoch)
        b.push('SEAT_MEMBERSHIP_CHANGED');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] + exports.SEAT_RULES.award[k] > 1_000_000_000_000))
        b.push('BALANCE_LIMIT');
    return { eligible: !b.length, blockers: b, reward: exports.SEAT_RULES.award };
}
function claimSeat(s, m, r, t, id, realm, now) {
    const q = claimQuote(s, m, r, t, id, realm, now);
    if (!q.eligible || !t)
        throw Error(q.blockers[0] ?? 'SEAT_AWARD_NOT_EARNED');
    return { ticket: { ...t, claimed: true }, reward: { ...q.reward } };
}
function seatView(s, m, current, previous, awardRound, t, old, id, realm, now) {
    const ranking = seatRanking(current), rows = ranking.slice(0, 20), mine = ranking.find(x => x.tag === m?.tag) ?? null;
    return { region: current.region, week: current.week, revision: current.revision, endsAtMs: (0, exports.seatStart)(current.week + 1), ranking: rows, mine, teamCount: ranking.length, steward: steward(previous), termUntilMs: (0, exports.seatStart)(current.week + 1), support: supportQuote(s, m, current, t, id, realm, now), award: { week: awardRound.week, revision: awardRound.revision, winner: steward(awardRound), ...claimQuote(s, m, awardRound, old, id, realm, now) }, pinnedRegion: t?.region ?? null, awardRegion: old?.region ?? null, claimed: old?.region === awardRound.region && old.claimed === true };
}

},
"./reinforcements":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.supportLinks = exports.supportBusy = exports.supportAway = exports.supportCount = exports.supportAction = exports.SUPPORT_ACTIONS = exports.SUPPORT_RULES = void 0;
exports.threatened = threatened;
exports.supportQuote = supportQuote;
exports.supportLink = supportLink;
exports.dispatchSupport = dispatchSupport;
exports.supportReturnTiming = supportReturnTiming;
exports.verifySupportPair = verifySupportPair;
exports.boostSupportOutbound = boostSupportOutbound;
exports.extensionQuote = extensionQuote;
exports.extendStation = extendStation;
exports.verifySupportReturn = verifySupportReturn;
exports.boostSupportReturn = boostSupportReturn;
exports.beginSupportReturn = beginSupportReturn;
exports.returnSupport = returnSupport;
exports.checkSupportRecord = checkSupportRecord;
exports.checkSupportIndex = checkSupportIndex;
exports.checkSupportState = checkSupportState;
exports.supportView = supportView;
const matchup_1 = require("./matchup");
const combatDoctrine_1 = require("./combatDoctrine");
const world_1 = require("./world");
const alliance_1 = require("./alliance");
const kingdoms_1 = require("./kingdoms");
const formations_1 = require("./formations");
const warProperties_1 = require("./warProperties");
const cityMarch_1 = require("./cityMarch");
const marchBoosts_1 = require("./marchBoosts");
exports.SUPPORT_RULES = { castle: 8, maxCorps: 2, scorePercent: 80, historyLimit: 24, range: 120, stationMs: 24 * 3600000, maxStationMs: 7 * 24 * 3600000 };
exports.SUPPORT_ACTIONS = ['SEND_REINFORCEMENT', 'STATION_REINFORCEMENT', 'EXTEND_REINFORCEMENT', 'RECALL_REINFORCEMENT', 'DISMISS_REINFORCEMENT', 'BOOST_REINFORCEMENT'];
const supportAction = (v) => exports.SUPPORT_ACTIONS.includes(v);
exports.supportAction = supportAction;
const fail = (x) => { throw Error('SUPPORT_' + x); };
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (a) => !!a && typeof a === 'object' && !Array.isArray(a);
const exact = (a, keys) => map(a) && Object.keys(a).length === keys.length && keys.every(k => Object.hasOwn(a, k));
const point = (p) => exact(p, ['x', 'y']) && (0, world_1.validCoord)(p.x) && (0, world_1.validCoord)(p.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const xy = (p) => ({ x: p.x, y: p.y });
const supportCount = (u) => Object.values(u).reduce((a, b) => a + b, 0);
exports.supportCount = supportCount;
const supportAway = (s) => (0, exports.supportCount)(s.supportDuty?.units ?? {});
exports.supportAway = supportAway;
const supportBusy = (s, slot, hero) => !!s.supportDuty && (slot > 0 && s.supportDuty.slot === slot || hero > 0 && s.supportDuty.hero === hero);
exports.supportBusy = supportBusy;
const supportLinks = (s) => s.incomingSupports ?? [];
exports.supportLinks = supportLinks;
function threatened(s) {
    const c = (0, cityMarch_1.cityDuties)(s).find(t => t.role === 'DEFENDER' && t.returnAtMs === null);
    if (c)
        return { id: c.id, kind: 'CITY', endsAtMs: c.arriveAtMs };
    const r = s.rallyDuty;
    if (r?.role === 'DEFENDER' && r.arriveAtMs !== null)
        return { id: r.id, kind: 'RALLY', endsAtMs: r.arriveAtMs };
    return null;
}
function supportQuote(source, host, slot, now, allied, standing = false) {
    const f = (0, formations_1.formationSummary)(source, slot), t = (0, warProperties_1.corpsTerms)(source, slot, now);
    const dist = source.home && host?.home ? (0, world_1.distance)(source.home, host.home) : 0, speed = t.speed || 8, durationMs = source.home && host?.home ? (0, cityMarch_1.marchDuration)(source.home, host.home, speed) : 0;
    const cost = { wheat: 80 + f.count + dist * 4 + (standing ? 2 * f.count : 0), iron: 40 + Math.ceil(f.count / 5) + (standing ? Math.ceil(f.count / 4) : 0), gold: 20 + (standing ? 30 : 0) };
    const b = [], battle = host ? threatened(host) : null, links = host ? (0, exports.supportLinks)(host) : [];
    if (!source.home || !host?.home || source.home.realm !== host.home.realm || same(source.home, host.home))
        b.push('SUPPORT_TARGET');
    if (!allied)
        b.push('SUPPORT_ALLIANCE_REQUIRED');
    if (source.buildings.CASTLE < exports.SUPPORT_RULES.castle || !host || host.buildings.CASTLE < exports.SUPPORT_RULES.castle)
        b.push('SUPPORT_CASTLE_REQUIRED');
    if (source.cityMarch || source.rallyDuty || source.supportDuty || (0, exports.supportLinks)(source).length || host?.supportDuty)
        b.push('SUPPORT_BUSY');
    if (source.shieldUntilMs > now)
        b.push('MARCH_SHIELDED');
    if (dist > exports.SUPPORT_RULES.range)
        b.push('SUPPORT_RANGE');
    if (standing) {
        if (battle)
            b.push('SUPPORT_STATION_THREAT');
    }
    else if (!battle || battle.endsAtMs <= now)
        b.push('SUPPORT_NO_THREAT');
    else if (now + durationMs > battle.endsAtMs)
        b.push('SUPPORT_TOO_LATE');
    if (links.length >= exports.SUPPORT_RULES.maxCorps || host && links.reduce((n, x) => n + x.count, 0) + f.count > (0, formations_1.formationCapacity)(host))
        b.push('SUPPORT_CAPACITY');
    if (!f.ready || !f.hero || f.count < cityMarch_1.MARCH_RULES.minUnits)
        b.push('FORMATION_NOT_READY');
    if ((0, cityMarch_1.marchSlotBusy)(source, slot, f.hero))
        b.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => source.resources[k] < cost[k]))
        b.push('INSUFFICIENT_RESOURCES');
    return { slot, hero: f.hero, count: f.count, score: Math.max(1, Math.floor(t.fieldDefenseScore * exports.SUPPORT_RULES.scorePercent / 100)), speed, durationMs, cost, battle, ...(standing ? { stationUntilMs: now + exports.SUPPORT_RULES.stationMs } : {}), eligible: !b.length, blockers: b };
}
function supportLink(r) {
    const t = r.duty;
    return { ...(t.stationUntilMs !== undefined ? { stationUntilMs: t.stationUntilMs } : {}), id: t.id, battleId: t.battleId, kind: t.kind, identity: r.senderIdentity, from: t.from, count: (0, exports.supportCount)(t.units), score: t.score, arriveAtMs: t.arriveAtMs };
}
function dispatchSupport(source, host, record, id, tag, slot, now, standing = false) {
    const q = supportQuote(source, host, slot, now, true, standing);
    if (!q.eligible || !standing && !q.battle)
        throw Error(q.blockers[0] ?? 'SUPPORT_NO_THREAT');
    const units = { ...(0, formations_1.getFormation)(source, slot).units };
    for (const [k, n] of Object.entries(units)) {
        if (source.troops[k].available < n)
            fail('RESERVATION_INTEGRITY');
        source.troops[k].available -= n;
    }
    for (const k of ['wheat', 'iron', 'gold'])
        source.resources[k] -= q.cost[k];
    const duty = { id, realm: source.home.realm, tag, from: xy(source.home), to: xy(host.home), battleId: standing ? id : q.battle.id, kind: standing ? 'STANDING' : q.battle.kind, ...(standing ? { stationUntilMs: now + exports.SUPPORT_RULES.stationMs } : {}), slot, hero: q.hero, units, score: q.score, profile: (0, matchup_1.profileFor)((0, warProperties_1.corpsTerms)(source, slot, now, units, q.hero), 'SUPPORT'), breakdown: (0, warProperties_1.scoreBreakdown)((0, warProperties_1.corpsTerms)(source, slot, now, units, q.hero), 'SUPPORT'), speed: q.speed, departAtMs: now, arriveAtMs: now + q.durationMs, returnStartedAtMs: null, returnAtMs: null, wounded: {}, outcome: null };
    const r = { ...record, duty };
    source.supportDuty = structuredClone(duty);
    host.incomingSupports = [...(0, exports.supportLinks)(host), supportLink(r)];
    return r;
}
const outbound = (t) => (0, marchBoosts_1.travelTimeline)(t.departAtMs, t.departAtMs + (0, cityMarch_1.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND');
function supportReturnTiming(t) {
    if (t.returnStartedAtMs === null)
        return fail('STATE_INTEGRITY');
    const start = t.returnStartedAtMs, fraction = outbound(t).at(start);
    return { start, fraction, baseEnd: start + Math.max(cityMarch_1.MARCH_RULES.baseMs, Math.ceil((0, cityMarch_1.marchDuration)(t.from, t.to, t.speed) * fraction / 1000000)) };
}
const canonical = (v) => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : map(v) ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
function verifySupportPair(r, source, host) {
    if (!source.supportDuty || canonical(source.supportDuty) !== canonical(r.duty) || r.duty.returnAtMs !== null || !source.home || !host.home || !same(source.home, r.duty.from) || !same(host.home, r.duty.to) || source.home.realm !== r.duty.realm || host.home.realm !== r.duty.realm || !(0, exports.supportLinks)(host).some(x => canonical(x) === canonical(supportLink(r))))
        fail('PAIR_INTEGRITY');
    const battle = threatened(host);
    if (r.duty.kind !== 'STANDING' && (!battle || battle.id !== r.duty.battleId || battle.kind !== r.duty.kind))
        fail('PAIR_INTEGRITY');
}
function boostSupportOutbound(r, source, host, item, now) {
    verifySupportPair(r, source, host);
    const threat = threatened(host);
    if (r.duty.kind === 'STANDING' ? now >= r.duty.stationUntilMs : !threat || now >= threat.endsAtMs)
        fail('NO_THREAT');
    const t = r.duty, q = (0, marchBoosts_1.spendBoost)(source, t.departAtMs, t.departAtMs + (0, cityMarch_1.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND', item, now);
    t.outboundBoosts = q.steps;
    t.arriveAtMs = q.endsAtMs;
    source.supportDuty = structuredClone(t);
    host.incomingSupports = (0, exports.supportLinks)(host).map(x => x.id === t.id ? supportLink(r) : x);
    return q;
}
function extensionQuote(t, source, host, now) {
    const count = (0, exports.supportCount)(t.units), cost = { wheat: 2 * count, iron: Math.ceil(count / 4), gold: 30 };
    const until = (t.stationUntilMs ?? 0) + exports.SUPPORT_RULES.stationMs, eligible = t.kind === 'STANDING' && t.returnAtMs === null && now < t.stationUntilMs && now >= t.arriveAtMs && !threatened(host) && until <= t.departAtMs + exports.SUPPORT_RULES.maxStationMs && ['wheat', 'iron', 'gold'].every(k => source.resources[k] >= cost[k]);
    return { cost, until, eligible };
}
function extendStation(r, source, host, now) {
    verifySupportPair(r, source, host);
    const q = extensionQuote(r.duty, source, host, now);
    if (!q.eligible)
        return fail('STATION_EXTEND_UNAVAILABLE');
    for (const k of ['wheat', 'iron', 'gold'])
        source.resources[k] -= q.cost[k];
    r.duty.stationUntilMs = q.until;
    source.supportDuty = structuredClone(r.duty);
    host.incomingSupports = (0, exports.supportLinks)(host).map(x => x.id === r.duty.id ? supportLink(r) : x);
    return q;
}
function verifySupportReturn(r, source) {
    if (!source.supportDuty || canonical(source.supportDuty) !== canonical(r.duty) || r.duty.returnAtMs === null || !source.home || source.home.realm !== r.duty.realm || !same(source.home, r.duty.from))
        fail('PAIR_INTEGRITY');
}
function boostSupportReturn(r, source, item, now) {
    verifySupportReturn(r, source);
    const t = r.duty, timing = supportReturnTiming(t), q = (0, marchBoosts_1.spendBoost)(source, timing.start, timing.baseEnd, t.returnBoosts, 'RETURN', item, now);
    t.returnBoosts = q.steps;
    t.returnAtMs = q.endsAtMs;
    source.supportDuty = structuredClone(t);
    return q;
}
function beginSupportReturn(r, source, host, at, outcome, now, match, engagement) {
    verifySupportPair(r, source, host);
    const t = r.duty;
    if (at < t.departAtMs || at > now || t.outboundBoosts?.some(b => b.atMs > at))
        fail('PAIR_INTEGRITY');
    const combat = ['VICTORY', 'DEFEAT'].includes(outcome);
    if (combat && t.arriveAtMs > at || outcome === 'LATE' && t.arriveAtMs <= at)
        fail('PAIR_INTEGRITY');
    if (t.kind === 'STANDING') {
        if (outcome === 'EXPIRED' ? at !== t.stationUntilMs : at >= t.stationUntilMs)
            fail('PAIR_INTEGRITY');
        if (combat) {
            const b = threatened(host);
            if (!engagement || b?.id !== engagement.battleId || b.kind !== engagement.kind || b.endsAtMs !== at)
                fail('PAIR_INTEGRITY');
            t.engagement = engagement;
        }
        else if (engagement || outcome === 'LATE' || outcome === 'CANCELLED')
            fail('PAIR_INTEGRITY');
    }
    else if (engagement || outcome === 'EXPIRED')
        fail('PAIR_INTEGRITY');
    const rate = outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0;
    t.wounded = Object.fromEntries(Object.entries(t.units).map(([k, n]) => [k, Math.floor(n * rate / 100)]).filter(([, n]) => Number(n) > 0));
    t.returnStartedAtMs = at;
    t.outcome = outcome;
    t.returnAtMs = supportReturnTiming(t).baseEnd;
    source.supportDuty = structuredClone(t);
    source.supportReports = [...(source.supportReports ?? []), { ...(t.engagement ? { engagement: t.engagement } : {}), ...(match ? { match } : {}), ...(t.breakdown ? { breakdown: t.breakdown } : {}), id: t.id, realm: t.realm, tag: t.tag, to: t.to, battleId: t.battleId, kind: t.kind, outcome, atMs: at, count: (0, exports.supportCount)(t.units), wounded: (0, exports.supportCount)(t.wounded), score: t.score }].slice(-exports.SUPPORT_RULES.historyLimit);
    const rest = (0, exports.supportLinks)(host).filter(x => x.id !== t.id);
    if (rest.length)
        host.incomingSupports = rest;
    else
        delete host.incomingSupports;
    returnSupport(source, now);
}
function returnSupport(s, now) {
    const t = s.supportDuty;
    if (!t || t.returnAtMs === null || now < t.returnAtMs)
        return false;
    for (const [k, n] of Object.entries(t.units)) {
        const w = t.wounded[k] ?? 0;
        s.troops[k].available += n - w;
        s.troops[k].wounded += w;
    }
    delete s.supportDuty;
    return true;
}
const outcomes = ['VICTORY', 'DEFEAT', 'LATE', 'RECALLED', 'DISMISSED', 'CANCELLED', 'EXPIRED'];
const kinds = ['CITY', 'RALLY', 'STANDING'];
const validEngagement = (e) => exact(e, ['kind', 'battleId']) && ['CITY', 'RALLY'].includes(e.kind) && (0, alliance_1.validId)(e.battleId);
function validStation(kind, battleId, id, until, depart, arrive) { return kind === 'STANDING' ? id === battleId && int(until, depart + exports.SUPPORT_RULES.stationMs, depart + exports.SUPPORT_RULES.maxStationMs) && (until - depart) % exports.SUPPORT_RULES.stationMs === 0 && until > arrive : until === undefined; }
function validClosure(kind, outcome, engagement) { return kind === 'STANDING' ? ['VICTORY', 'DEFEAT'].includes(outcome ?? '') ? validEngagement(engagement) : engagement === undefined && outcome !== 'LATE' && outcome !== 'CANCELLED' : engagement === undefined && outcome !== 'EXPIRED'; }
const validUnits = (u, limit = 10000) => map(u) && Object.entries(u).every(([k, n]) => /^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, limit));
function checkDuty(raw) {
    const t = raw;
    if (!exact(t, ['id', 'realm', 'tag', 'from', 'to', 'battleId', 'kind', 'slot', 'hero', 'units', 'score', 'speed', 'departAtMs', 'arriveAtMs', 'returnStartedAtMs', 'returnAtMs', 'wounded', 'outcome', ...(t?.stationUntilMs !== undefined ? ['stationUntilMs'] : []), ...(t?.engagement !== undefined ? ['engagement'] : []), ...(t?.breakdown !== undefined ? ['breakdown'] : []), ...(t?.profile !== undefined ? ['profile'] : []), ...(t?.outboundBoosts !== undefined ? ['outboundBoosts'] : []), ...(t?.returnBoosts !== undefined ? ['returnBoosts'] : [])]) || !(0, alliance_1.validId)(t.id) || !(0, alliance_1.validId)(t.battleId) || !(0, kingdoms_1.validKingdom)(t.realm) || !(0, alliance_1.validTag)(t.tag) || !point(t.from) || !point(t.to) || same(t.from, t.to) || (0, world_1.distance)(t.from, t.to) > exports.SUPPORT_RULES.range || !kinds.includes(t.kind) || !int(t.slot, 1, 3) || !int(t.hero, 1, 10) || !validUnits(t.units) || !validUnits(t.wounded) || (0, exports.supportCount)(t.units) < cityMarch_1.MARCH_RULES.minUnits || (0, exports.supportCount)(t.units) > 10000 || !int(t.score, 1) || ![8, 10, 14].includes(t.speed) || !int(t.departAtMs) || outbound(t).end !== t.arriveAtMs || !validStation(t.kind, t.battleId, t.id, t.stationUntilMs, t.departAtMs, t.arriveAtMs) || !validClosure(t.kind, t.outcome, t.engagement))
        return fail('STATE_INTEGRITY');
    if (t.breakdown !== undefined)
        (0, combatDoctrine_1.checkScoreBreakdown)(t.breakdown, t.score, 'SUPPORT');
    if (t.profile !== undefined)
        (0, matchup_1.checkProfile)(t.profile, t.score, (0, exports.supportCount)(t.units), t.units, t.breakdown?.doctrine, t.breakdown ? Math.floor(t.breakdown.base * t.breakdown.scalePercent / 100) : t.score);
    if (t.returnAtMs === null) {
        if (t.returnStartedAtMs !== null || t.outcome !== null || Object.keys(t.wounded).length || t.returnBoosts !== undefined)
            return fail('STATE_INTEGRITY');
    }
    else {
        if (t.outcome === null || !outcomes.includes(t.outcome) || !int(t.returnStartedAtMs, t.departAtMs) || t.outboundBoosts?.some(b => b.atMs > t.returnStartedAtMs) || ['VICTORY', 'DEFEAT'].includes(t.outcome) && t.returnStartedAtMs < t.arriveAtMs || t.outcome === 'LATE' && t.returnStartedAtMs >= t.arriveAtMs || t.kind === 'STANDING' && (t.outcome === 'EXPIRED' ? t.returnStartedAtMs !== t.stationUntilMs : t.returnStartedAtMs >= t.stationUntilMs))
            return fail('STATE_INTEGRITY');
        const timing = supportReturnTiming(t), rate = t.outcome === 'VICTORY' ? cityMarch_1.MARCH_RULES.winnerWoundedPercent : t.outcome === 'DEFEAT' ? cityMarch_1.MARCH_RULES.loserWoundedPercent : 0;
        if (t.returnAtMs !== (0, marchBoosts_1.travelTimeline)(timing.start, timing.baseEnd, t.returnBoosts, 'RETURN').end || Object.entries(t.units).some(([k, n]) => (t.wounded[k] ?? 0) !== Math.floor(n * rate / 100)) || Object.keys(t.wounded).some(k => !t.units[k]))
            return fail('STATE_INTEGRITY');
    }
    return t;
}
const uid = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');
function checkSupportRecord(raw, id, realm) {
    const r = raw;
    if (!exact(r, ['senderUid', 'hostUid', 'senderIdentity', 'hostIdentity', 'senderEpoch', 'hostEpoch', 'duty']) || !uid(r.senderUid) || !uid(r.hostUid) || r.senderUid === r.hostUid || !(0, alliance_1.validId)(r.senderIdentity) || !(0, alliance_1.validId)(r.hostIdentity) || r.senderIdentity === r.hostIdentity || !/^\d+:\d+$/.test(r.senderEpoch) || !/^\d+:\d+$/.test(r.hostEpoch))
        return fail('RECORD_INTEGRITY');
    const t = checkDuty(r.duty);
    if (t.id !== id || t.realm !== realm)
        return fail('RECORD_INTEGRITY');
    return r;
}
function checkSupportIndex(raw) {
    if (raw === undefined)
        return {};
    if (!map(raw) || Object.keys(raw).length > 100)
        return fail('INDEX_INTEGRITY');
    const senders = new Set(), hosts = new Map();
    for (const [id, value] of Object.entries(raw)) {
        const entry = value;
        if (!(0, alliance_1.validId)(id) || !exact(entry, ['sender', 'host']) || !(0, alliance_1.validId)(entry.sender) || !(0, alliance_1.validId)(entry.host) || entry.sender === entry.host || senders.has(entry.sender))
            return fail('INDEX_INTEGRITY');
        senders.add(entry.sender);
        hosts.set(entry.host, (hosts.get(entry.host) ?? 0) + 1);
    }
    if ([...hosts].some(([h, n]) => senders.has(h) || n > exports.SUPPORT_RULES.maxCorps))
        return fail('INDEX_INTEGRITY');
    return raw;
}
function checkSupportState(s) {
    const links = (0, exports.supportLinks)(s), threat = threatened(s), seen = new Set(), ids = new Set();
    if (s.incomingSupports !== undefined && (!Array.isArray(links) || !links.length || links.length > exports.SUPPORT_RULES.maxCorps || s.supportDuty))
        fail('STATE_INTEGRITY');
    for (const l of links) {
        if (!exact(l, ['id', 'battleId', 'kind', 'identity', 'from', 'count', 'score', 'arriveAtMs', ...(l?.stationUntilMs !== undefined ? ['stationUntilMs'] : [])]) || !(0, alliance_1.validId)(l.id) || seen.has(l.id) || (l.kind === 'STANDING' ? (l.battleId !== l.id || !int(l.stationUntilMs, l.arriveAtMs + 1)) : l.stationUntilMs !== undefined || l.battleId !== threat?.id || l.kind !== threat?.kind) || !(0, alliance_1.validId)(l.identity) || ids.has(l.identity) || !point(l.from) || !s.home || same(l.from, s.home) || !int(l.count, cityMarch_1.MARCH_RULES.minUnits, 10000) || !int(l.score, 1) || !int(l.arriveAtMs))
            fail('STATE_INTEGRITY');
        seen.add(l.id);
        ids.add(l.identity);
    }
    if (links.reduce((n, l) => n + l.count, 0) > (0, formations_1.formationCapacity)(s))
        fail('STATE_INTEGRITY');
    const reports = s.supportReports ?? [];
    if (s.supportReports === null || !Array.isArray(reports) || reports.length > exports.SUPPORT_RULES.historyLimit)
        fail('STATE_INTEGRITY');
    let last = 0;
    const history = new Set();
    for (const r of reports) {
        if (!exact(r, ['id', 'realm', 'tag', 'to', 'battleId', 'kind', 'outcome', 'atMs', 'count', 'wounded', 'score', ...(r?.engagement !== undefined ? ['engagement'] : []), ...(r?.breakdown !== undefined ? ['breakdown'] : []), ...(r?.match !== undefined ? ['match'] : [])]) || !(0, alliance_1.validId)(r.id) || history.has(r.id) || !(0, kingdoms_1.validKingdom)(r.realm) || !(0, alliance_1.validTag)(r.tag) || !point(r.to) || !(0, alliance_1.validId)(r.battleId) || !kinds.includes(r.kind) || !outcomes.includes(r.outcome) || !int(r.atMs, last) || !int(r.count, cityMarch_1.MARCH_RULES.minUnits, 10000) || !int(r.wounded, 0, r.count) || !['VICTORY', 'DEFEAT'].includes(r.outcome) && r.wounded !== 0 || !int(r.score, 1) || r.kind === 'STANDING' && r.battleId !== r.id || !validClosure(r.kind, r.outcome, r.engagement))
            fail('STATE_INTEGRITY');
        if (r.breakdown !== undefined)
            (0, combatDoctrine_1.checkScoreBreakdown)(r.breakdown, r.score, 'SUPPORT');
        if (r.match !== undefined) {
            if (!['VICTORY', 'DEFEAT'].includes(r.outcome))
                fail('STATE_INTEGRITY');
            (0, matchup_1.checkMatch)(r.match, r.match.attackRaw, r.match.defenseRaw, r.outcome === 'DEFEAT');
            if (!r.match.defenders.some(d => d.score === r.score))
                fail('STATE_INTEGRITY');
        }
        history.add(r.id);
        last = r.atMs;
    }
    const t = s.supportDuty;
    if (t === undefined)
        return;
    checkDuty(t);
    if (!s.home || s.home.realm !== t.realm || !same(s.home, t.from) || !s.heroes[String(t.hero)]?.unlocked || (0, exports.supportCount)(t.units) > (0, formations_1.formationCapacity)(s) || Object.keys(t.units).some(k => !s.troops[k]) || (0, warProperties_1.corpsTerms)(s, 0, 0, t.units, 0).speed !== t.speed || (0, cityMarch_1.marchSlotBusy)({ ...s, supportDuty: undefined }, t.slot, t.hero) || (0, cityMarch_1.cityDuties)(s).some(x => x.role === 'ATTACKER') || s.rallyDuty?.role === 'MEMBER')
        fail('STATE_INTEGRITY');
    if (t.returnAtMs === null ? history.has(t.id) : !reports.some(r => r.id === t.id && r.atMs === t.returnStartedAtMs && r.outcome === t.outcome && r.battleId === t.battleId && r.realm === t.realm && r.tag === t.tag && r.kind === t.kind && canonical(r.engagement ?? null) === canonical(t.engagement ?? null) && same(r.to, t.to) && r.count === (0, exports.supportCount)(t.units) && r.wounded === (0, exports.supportCount)(t.wounded) && r.score === t.score && (!r.match || (0, matchup_1.includesSide)(r.match.defenders, t.score, t.profile)) && (0, combatDoctrine_1.sameScoreBreakdown)(t.breakdown, r.breakdown)))
        fail('STATE_INTEGRITY');
}
function supportView(s, now) {
    const t = s.supportDuty, threat = threatened(s);
    if (!t)
        return { active: null, incoming: (0, exports.supportLinks)(s), threat, reports: s.supportReports ?? [] };
    const out = outbound(t), timing = t.returnAtMs !== null ? supportReturnTiming(t) : null;
    const back = timing ? (0, marchBoosts_1.travelTimeline)(timing.start, timing.baseEnd, t.returnBoosts, 'RETURN') : null;
    const progress = timing && back ? Math.floor(timing.fraction * (1000000 - back.at(now)) / 1000000) : out.at(now);
    const speedups = timing ? (0, marchBoosts_1.boostOptions)(s, timing.start, timing.baseEnd, t.returnBoosts, 'RETURN', now) : (0, marchBoosts_1.boostOptions)(s, t.departAtMs, t.departAtMs + (0, cityMarch_1.marchDuration)(t.from, t.to, t.speed), t.outboundBoosts, 'OUTBOUND', now);
    return { active: { ...t, extension: t.kind === 'STANDING' && t.returnAtMs === null ? { cost: { wheat: 2 * (0, exports.supportCount)(t.units), iron: Math.ceil((0, exports.supportCount)(t.units) / 4), gold: 30 }, until: t.stationUntilMs + exports.SUPPORT_RULES.stationMs, eligible: now >= t.arriveAtMs && now < t.stationUntilMs && t.stationUntilMs + exports.SUPPORT_RULES.stationMs <= t.departAtMs + exports.SUPPORT_RULES.maxStationMs } : null, phase: timing ? 'RETURNING' : now >= t.arriveAtMs ? 'STATIONED' : 'MARCHING', movement: { atMs: now, progressPpm: progress }, speedups }, incoming: (0, exports.supportLinks)(s), threat, reports: s.supportReports ?? [] };
}

},
"./rewards":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MILESTONES = void 0;
// Fixed one-time milestones, no paid/random rewards and no client-supplied quantities.
exports.MILESTONES = { CASTLE_2: { castle: 2, hero: 2, shards: 20, item: 'SPEED_5M', count: 2 }, CASTLE_5: { castle: 5, hero: 3, shards: 30, item: 'FORGE_MATERIAL', count: 1 }, CASTLE_10: { castle: 10, hero: 4, shards: 50, item: 'XP_BOOK', count: 3 }, CASTLE_15: { castle: 15, hero: 5, shards: 80, item: 'SHIELD_8H', count: 1 }, CASTLE_20: { castle: 20, hero: 6, shards: 100, item: 'FORGE_MATERIAL', count: 1 }, CASTLE_25: { castle: 25, hero: 7, shards: 150, item: 'SPEED_1H', count: 2 }, CASTLE_30: { castle: 30, hero: 8, shards: 200, item: 'SHIELD_24H', count: 1 } };

},
"./royal":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHAPTERS = void 0;
exports.chapterById = chapterById;
exports.royalChapters = royalChapters;
const heritage_1 = require("./heritage");
exports.CHAPTERS = [
    { id: 'FOUNDATION', castle: 2, requirements: { build: 3, collect: 1000 }, resources: { wheat: 1800, iron: 1200, gold: 500 }, items: { HERO_XP_BOOK: 2 }, hero: 1, shards: 5 },
    { id: 'CRAFT', castle: 4, requirements: { build: 12, research: 3 }, resources: { wheat: 3500, iron: 2500, gold: 1000 }, items: { FORGE_MATERIAL: 2, REFINE_MATERIAL: 1 }, hero: 2, shards: 10 },
    { id: 'EXPLORATION', castle: 6, requirements: { explore: 10, collect: 10000 }, resources: { wheat: 7500, iron: 5000, gold: 2000 }, items: { SPEED_BUILD_15M: 2, HERO_XP_BOOK: 4 }, hero: 3, shards: 15 },
    { id: 'ACADEMY', castle: 10, requirements: { research: 12, hero: 10 }, resources: { wheat: 15000, iron: 12000, gold: 5000 }, items: { DEVELOPMENT_MEDAL: 2, REFINE_MATERIAL: 3 }, hero: 4, shards: 25 },
    { id: 'PROSPERITY', castle: 15, requirements: { build: 70, collect: 100000, explore: 30 }, resources: { wheat: 45000, iron: 35000, gold: 15000 }, items: { DEVELOPMENT_MEDAL: 3, HERO_XP_BOOK: 8 }, hero: 7, shards: 50 },
    { id: 'ROYAL_LEGACY', castle: 20, requirements: { build: 120, research: 30, hero: 40, explore: 60 }, resources: { wheat: 100000, iron: 85000, gold: 35000 }, items: { DEVELOPMENT_MEDAL: 5, REFINE_MATERIAL: 5 }, hero: 9, shards: 80 },
    { id: 'CIVILIZATION', castle: 22, requirements: { heritage: 12, academy: 15, deliveries: 12 }, resources: { wheat: 120000, iron: 95000, gold: 45000 }, items: { DEVELOPMENT_MEDAL: 5, FORGE_MATERIAL: 6 }, hero: 9, shards: 30 },
    { id: 'GOLDEN_AGE', castle: 26, requirements: { heritage: 22, academy: 25, deliveries: 25, skins: 1 }, resources: { wheat: 180000, iron: 150000, gold: 65000 }, items: { DEVELOPMENT_MEDAL: 6, HERO_XP_BOOK: 12 }, hero: 10, shards: 40 },
    { id: 'ETERNAL_KINGDOM', castle: 30, requirements: { heritage: 28, academy: 35, deliveries: 45, research: 60 }, resources: { wheat: 250000, iron: 200000, gold: 100000 }, items: { DEVELOPMENT_MEDAL: 8, REFINE_MATERIAL: 10 }, hero: 10, shards: 60 },
];
function chapterById(id) { return exports.CHAPTERS.find(c => c.id === id); }
function royalChapters(s) { const claimed = s.royalChapters ?? []; const counts = { ...s.activities?.counts, heritage: (0, heritage_1.basicHeritageTotal)(s), academy: Object.values(s.academy ?? {}).reduce((a, v) => a + v, 0), deliveries: Object.values(s.civic?.deliveries ?? {}).reduce((a, d) => a + (d.completed ?? (d.status === 'CLAIMED' ? 1 : 0)), 0), skins: s.skins.filter(k => k !== 'DEFAULT').length }; return exports.CHAPTERS.map((c, i) => { const requirements = Object.entries(c.requirements).map(([key, target]) => ({ key, target, progress: counts[key] ?? 0 })); const previous = i === 0 || claimed.includes(exports.CHAPTERS[i - 1].id); const done = claimed.includes(c.id); return { ...c, requirements, claimed: done, previous, ready: !done && previous && s.buildings.CASTLE >= c.castle && requirements.every(r => r.progress >= r.target) }; }); }

},
"./royalCourt":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REIGN_HISTORY_LIMIT = exports.DECREES = exports.OFFICES = exports.DECREE_INTERVAL = exports.ARRIVAL_INTERVAL = exports.ROYAL_WEEK = void 0;
exports.royalTerm = royalTerm;
exports.readCourt = readCourt;
exports.storedCourt = storedCourt;
exports.courtArchive = courtArchive;
exports.checkCourtArchive = checkCourtArchive;
exports.parseCourt = parseCourt;
exports.courtView = courtView;
exports.transitionCourt = transitionCourt;
exports.checkReignHistory = checkReignHistory;
exports.appendReignHistory = appendReignHistory;
const alliance_1 = require("./alliance");
const palace_1 = require("./palace");
const royalPatronage_1 = require("./royalPatronage");
exports.ROYAL_WEEK = 604800000, exports.ARRIVAL_INTERVAL = 21600000, exports.DECREE_INTERVAL = 43200000;
exports.OFFICES = ['CHANCELLOR', 'TREASURER', 'STEWARD'];
exports.DECREES = ['HARVEST', 'ROADS', 'SCHOLARSHIP', 'COOPERATION'];
const fail = (message) => { throw Error('COURT_' + message); };
const int = (x) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const isOffice = (x) => exports.OFFICES.includes(x);
const isDecree = (x) => exports.DECREES.includes(x);
const validEpoch = (x) => typeof x === 'string' && /^\d{1,16}:\d{1,16}$/.test(x);
const types = ['CROWN', 'ARRIVAL', 'DECREE', 'APPOINT', 'CLEAR_OFFICE', 'SPONSOR'];
function royalTerm(ledger, now) {
    const r = ledger.history[0];
    if (!r || !int(r.closedAtMs) || !int(r.weekId) || now < r.closedAtMs || now >= r.closedAtMs + exports.ROYAL_WEEK)
        return null;
    const tag = (0, palace_1.checkPalaceWinner)(r);
    if (!tag || !(0, alliance_1.validTag)(tag))
        return null;
    return { weekId: r.weekId, tag, startsAtMs: r.closedAtMs, untilMs: r.closedAtMs + exports.ROYAL_WEEK };
}
function empty(term) { return { ...term, revision: 0, kingId: null, kingEpoch: null, offices: {}, officeEpochs: {}, agenda: null, lastArrivalAtMs: null, lastDecreeAtMs: null, history: [] }; }
function readCourt(raw, term) {
    if (raw === undefined)
        return empty(term);
    const c = raw;
    if (!c || !int(c.weekId) || c.weekId > term.weekId)
        return fail('INTEGRITY');
    if (c.weekId < term.weekId)
        return empty(term);
    if (c.tag !== term.tag || c.startsAtMs !== term.startsAtMs || c.untilMs !== term.untilMs || !int(c.revision) || !(c.kingId === null ? c.kingEpoch === null : (0, alliance_1.validId)(c.kingId) && validEpoch(c.kingEpoch)) || !c.officeEpochs || typeof c.officeEpochs !== 'object' || Array.isArray(c.officeEpochs) || !c.offices || typeof c.offices !== 'object' || Array.isArray(c.offices) || Object.entries(c.offices).some(([k, v]) => !isOffice(k) || !(0, alliance_1.validId)(v) || v === c.kingId) || Object.keys(c.officeEpochs).length !== Object.keys(c.offices).length || Object.keys(c.offices).some(k => !validEpoch(c.officeEpochs[k])) || new Set(Object.values(c.offices)).size !== Object.values(c.offices).length || !(c.agenda === null || isDecree(c.agenda)) || ![c.lastArrivalAtMs, c.lastDecreeAtMs].every(x => x === null || int(x) && x >= term.startsAtMs && x < term.untilMs) || !Array.isArray(c.history) || c.history.length !== Math.min(c.revision, 24) || c.history.some((n, i) => !types.includes(n.type) || !int(n.atMs) || n.atMs < term.startsAtMs || n.atMs >= term.untilMs || i > 0 && n.atMs < c.history[i - 1].atMs || !(0, alliance_1.validId)(n.actor) || !(n.target === null || (0, alliance_1.validId)(n.target)) || !(n.value === null || isOffice(n.value) || isDecree(n.value)) || ((n.type === 'CROWN' || n.type === 'APPOINT') ? !(0, alliance_1.validId)(n.target) : n.target !== null) || ((n.type === 'DECREE' || n.type === 'SPONSOR') ? !isDecree(n.value) : (n.type === 'APPOINT' || n.type === 'CLEAR_OFFICE') ? !isOffice(n.value) : n.value !== null)))
        return fail('INTEGRITY');
    if (c.patronage !== undefined) {
        const p = (0, royalPatronage_1.checkPatronage)(c.patronage, term), notes = c.history.filter(n => n.type === 'SPONSOR');
        if (notes.length > 1 || notes.some(n => n.actor !== p.issuedBy || n.atMs !== p.issuedAtMs || n.value !== p.policy) || !notes.length && (c.history.length < 24 || c.history[0]?.atMs < p.issuedAtMs))
            return fail('INTEGRITY');
    }
    else if (c.history.some(n => n.type === 'SPONSOR'))
        return fail('INTEGRITY');
    return structuredClone(c);
}
function storedCourt(raw) {
    const c = raw;
    if (!c || Object.keys(c).some(k => !['weekId', 'tag', 'startsAtMs', 'untilMs', 'revision', 'kingId', 'kingEpoch', 'offices', 'officeEpochs', 'agenda', 'lastArrivalAtMs', 'lastDecreeAtMs', 'history', 'patronage'].includes(k)) || !int(c.weekId) || !(0, alliance_1.validTag)(c.tag) || !int(c.startsAtMs) || c.startsAtMs !== (0, palace_1.palaceEndOf)(c.weekId) || c.untilMs !== c.startsAtMs + exports.ROYAL_WEEK)
        return fail('INTEGRITY');
    return readCourt(c, { weekId: c.weekId, tag: c.tag, startsAtMs: c.startsAtMs, untilMs: c.untilMs });
}
function courtArchive(c) { return { weekId: c.weekId, expiredAtMs: c.untilMs, court: storedCourt(c) }; }
function checkCourtArchive(raw, weekId) {
    const a = raw;
    if (!a || !Object.hasOwn(a, 'court') || Object.keys(a).length !== 3 || a.weekId !== weekId)
        return fail('ARCHIVE_INTEGRITY');
    const c = storedCourt(a.court);
    if (c.weekId !== weekId || a.expiredAtMs !== c.untilMs)
        return fail('ARCHIVE_INTEGRITY');
    return { weekId, expiredAtMs: a.expiredAtMs, court: c };
}
function parseCourt(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return fail('INVALID_COMMAND');
    const c = raw;
    if (Object.keys(c).length !== 5 || !['type', 'weekId', 'revision', 'target', 'value'].every(k => Object.hasOwn(c, k)) || !types.includes(c.type) || !int(c.weekId) || !int(c.revision))
        return fail('INVALID_COMMAND');
    if ((c.type === 'CROWN' || c.type === 'APPOINT') ? !(0, alliance_1.validId)(c.target) : c.target !== null)
        return fail('INVALID_COMMAND');
    if ((c.type === 'DECREE' || c.type === 'SPONSOR') ? !isDecree(c.value) : c.type === 'APPOINT' || c.type === 'CLEAR_OFFICE' ? !isOffice(c.value) : c.value !== null)
        return fail('INVALID_COMMAND');
    return { type: c.type, weekId: c.weekId, revision: c.revision, target: c.target, value: c.value };
}
const member = (g, id) => !g || g.closed || !id ? undefined : g.members.find(m => m.id === id);
const epoch = (m) => m.joinedAtMs + ':' + (m.joinedRevision ?? 0);
function courtView(c, g, id, now, calendarEditable = true) {
    if (!c)
        return { term: null, kingId: null, isKing: false, canCrown: false, canAnnounce: false, canDecree: false, offices: {}, agenda: null, notice: null, history: [], candidates: [], patronage: null, patronageOptions: [] };
    const incumbent = member(g, c.kingId), king = incumbent && epoch(incumbent) === c.kingEpoch ? c.kingId : null, leader = member(g, id)?.role === 'LEADER', isKing = king === id;
    const slot = isKing && calendarEditable && !c.patronage ? (0, royalPatronage_1.patronageSlot)(c, now) : null;
    const patronageOptions = slot ? exports.DECREES.filter(k => royalPatronage_1.PATRONAGE_TEMPLATES[k] !== slot.template).map(policy => ({ policy, window: { ...slot, template: royalPatronage_1.PATRONAGE_TEMPLATES[policy] } })) : [];
    const notice = [...c.history].reverse().find(n => (n.type === 'ARRIVAL' && now - n.atMs < 1800000 || n.type === 'CROWN' && now - n.atMs < 3600000 || (n.type === 'DECREE' || n.type === 'SPONSOR') && now - n.atMs < 7200000) && (n.type === 'CROWN' ? n.target === king : n.actor === king)) ?? null;
    return { term: { weekId: c.weekId, tag: c.tag, startsAtMs: c.startsAtMs, untilMs: c.untilMs, revision: c.revision }, kingId: king, isKing, canCrown: leader && !king, canAnnounce: isKing && (c.lastArrivalAtMs === null || now >= c.lastArrivalAtMs + exports.ARRIVAL_INTERVAL), canDecree: isKing && (c.lastDecreeAtMs === null || now >= c.lastDecreeAtMs + exports.DECREE_INTERVAL), offices: king ? Object.fromEntries(Object.entries(c.offices).filter(([k, v]) => { const m = member(g, v); return m && epoch(m) === c.officeEpochs[k]; })) : {}, agenda: king ? c.agenda : null, notice, history: c.history, patronage: c.patronage ?? null, patronageOptions, candidates: leader && !king || isKing ? g.members.map(m => ({ id: m.id, role: m.role })) : [] };
}
function transitionCourt(c, g, id, a, now, calendarEditable = true) {
    if (now < c.startsAtMs || now >= c.untilMs || a.weekId !== c.weekId)
        return fail('TERM_CHANGED');
    if (a.revision !== c.revision)
        return fail('REVISION_CONFLICT');
    const view = courtView(c, g, id, now, calendarEditable), next = structuredClone(c);
    if (a.type === 'CROWN') {
        if (!view.canCrown || !member(g, a.target))
            return fail('CROWN_FORBIDDEN');
        next.kingId = a.target;
        next.kingEpoch = epoch(member(g, a.target));
        next.offices = {};
        next.officeEpochs = {};
        next.agenda = null;
    }
    else {
        if (!view.isKing)
            return fail('KING_REQUIRED');
        if (a.type === 'ARRIVAL') {
            if (!view.canAnnounce)
                return fail('ARRIVAL_COOLDOWN');
            next.lastArrivalAtMs = now;
        }
        if (a.type === 'DECREE') {
            if (!view.canDecree)
                return fail('DECREE_COOLDOWN');
            next.agenda = a.value;
            next.lastDecreeAtMs = now;
        }
        if (a.type === 'SPONSOR') {
            if (!calendarEditable || next.patronage)
                return fail('PATRONAGE_UNAVAILABLE');
            next.patronage = (0, royalPatronage_1.sponsorFestival)(c, id, a.value, now);
        }
        if (a.type === 'APPOINT') {
            if (!member(g, a.target) || a.target === id || Object.values(view.offices).includes(a.target))
                return fail('OFFICE_FORBIDDEN');
            for (const k of exports.OFFICES)
                if (next.offices[k] === a.target) {
                    delete next.offices[k];
                    delete next.officeEpochs[k];
                }
            next.offices[a.value] = a.target;
            next.officeEpochs[a.value] = epoch(member(g, a.target));
        }
        if (a.type === 'CLEAR_OFFICE') {
            if (!next.offices[a.value])
                return fail('OFFICE_VACANT');
            delete next.offices[a.value];
            delete next.officeEpochs[a.value];
        }
    }
    next.revision++;
    next.history = [...next.history, { type: a.type, atMs: now, actor: id, target: a.target, value: a.value }].slice(-24);
    return next;
}
exports.REIGN_HISTORY_LIMIT = 8;
function checkReignHistory(raw) {
    if (raw === undefined)
        return { revision: 0, terms: [] };
    const h = raw;
    if (!h || Object.keys(h).length !== 2 || !int(h.revision) || !Array.isArray(h.terms) || h.terms.length !== Math.min(h.revision, exports.REIGN_HISTORY_LIMIT))
        return fail('ARCHIVE_INTEGRITY');
    let week = -1;
    for (const t of h.terms) {
        if (!t || Object.keys(t).length !== 7 || !int(t.weekId) || t.weekId <= week || !(0, alliance_1.validTag)(t.tag) || t.startsAtMs !== (0, palace_1.palaceEndOf)(t.weekId) || t.untilMs !== t.startsAtMs + exports.ROYAL_WEEK || !(t.lastAppointedKingId === null || (0, alliance_1.validId)(t.lastAppointedKingId)) || !int(t.decisions) || !Object.hasOwn(t, 'patronage'))
            return fail('ARCHIVE_INTEGRITY');
        if (t.patronage !== null)
            (0, royalPatronage_1.checkPatronage)(t.patronage, t);
        week = t.weekId;
    }
    return h;
}
function appendReignHistory(h, c) {
    if (h.terms.some(t => t.weekId >= c.weekId))
        return fail('ARCHIVE_INTEGRITY');
    const summary = { weekId: c.weekId, tag: c.tag, startsAtMs: c.startsAtMs, untilMs: c.untilMs, lastAppointedKingId: c.kingId, decisions: c.revision, patronage: c.patronage ?? null };
    return checkReignHistory({ revision: h.revision + 1, terms: [...h.terms, summary].slice(-exports.REIGN_HISTORY_LIMIT) });
}

},
"./royalDispatches":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mailStatus = exports.MAIL_LIMIT = void 0;
exports.checkMailbox = checkMailbox;
exports.dispatches = dispatches;
exports.mailView = mailView;
exports.markDispatch = markDispatch;
const node_crypto_1 = require("node:crypto");
exports.MAIL_LIMIT = 120;
const fail = () => { throw Error('MAIL_INTEGRITY'); };
const idValid = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const integer = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const token = (v, max = 160) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const mailStatus = (v) => v === 'UNREAD' || v === 'READ' || v === 'ARCHIVED';
exports.mailStatus = mailStatus;
function checkMailbox(raw) {
    if (raw === undefined)
        return { version: 1, revision: 0, marks: {} };
    const m = raw;
    if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).length !== 3 || m.version !== 1 || !integer(m.revision) || !m.marks || typeof m.marks !== 'object' || Array.isArray(m.marks) || Object.keys(m.marks).length > exports.MAIL_LIMIT || Object.entries(m.marks).some(([id, status]) => !idValid(id) || status !== 'READ' && status !== 'ARCHIVED'))
        return fail();
    return m;
}
// The inbox is a bounded read model of authoritative, retained reports; it is not a reward source.
// No client-authored text, sender, attachment, coordinates, or report contents are accepted.
function dispatches(uid, s, now, compensations = []) {
    const rows = [], seen = new Set();
    function add(category, source, kind, target, atMs, point, units, wounded, resourceChange) {
        if (!token(source) || !token(kind) || !token(target) || !integer(atMs) || point && (!integer(point.x) || !integer(point.y) || point.x > 999 || point.y > 999) || units !== undefined && !integer(units) || wounded !== undefined && !integer(wounded))
            return fail();
        if (resourceChange && (!['wheat', 'iron', 'gold'].every(k => Number.isSafeInteger(resourceChange[k]) && Math.abs(resourceChange[k]) <= 1_000_000_000_000)))
            return fail();
        if (atMs > now)
            return;
        const id = (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(['dispatch-v1', uid, category, source, kind, target, atMs])).digest('hex');
        if (seen.has(id))
            return;
        seen.add(id);
        rows.push({ id, category, kind, target, atMs, x: point?.x ?? null, y: point?.y ?? null, units: units ?? null, wounded: wounded ?? null, resourceChange: resourceChange ?? null });
    }
    const loot = (r, loss) => r ? { wheat: r.wheat ? (loss ? -r.wheat : r.wheat) : 0, iron: r.iron ? (loss ? -r.iron : r.iron) : 0, gold: r.gold ? (loss ? -r.gold : r.gold) : 0 } : undefined;
    for (const j of s.completionLog)
        add('WORK', j.id, j.kind, j.target, j.atMs, undefined, undefined, undefined, s.treasuryLedger?.find(e => e.id === j.id && e.kind === 'COMPLETE_' + j.kind && e.atMs === j.atMs)?.delta);
    for (const r of s.cityReports ?? [])
        add('BATTLE', r.id, r.outcome, r.role, r.atMs, r.to, r.units, r.wounded, loot(r.loot?.resources, r.role === 'DEFENDER'));
    for (const r of s.rallyReports ?? [])
        add('RALLY', r.id, r.outcome, r.role, r.atMs, r.target, r.units, r.wounded, loot(r.loot?.resources, r.role === 'DEFENDER'));
    for (const r of s.supportReports ?? [])
        add('SUPPORT', r.id, r.outcome, r.kind, r.atMs, r.to, r.count, r.wounded);
    for (const r of s.wildlife?.history ?? [])
        add('WILDLIFE', r.id, r.status, String(r.level), r.atMs, r, undefined, undefined, r.reward);
    for (const r of s.exchange?.history ?? [])
        add('TRADE', r.id, r.status, r.give, r.atMs);
    // Completed expeditions already have a work receipt. Only canceled caravans need another entry.
    for (const r of s.expeditionHistory ?? [])
        if (r.status === 'CANCELLED')
            add('CARAVAN', r.id, r.status, r.resource, r.atMs, r);
    for (const r of compensations)
        add('COMPENSATION', r.id, r.reason, r.scope, r.claimedAtMs, undefined, undefined, undefined, r.reward.resources);
    return rows.sort((a, b) => b.atMs - a.atMs || a.id.localeCompare(b.id)).slice(0, exports.MAIL_LIMIT);
}
function mailView(m, rows) {
    const messages = rows.map(row => ({ ...row, status: m.marks[row.id] ?? 'UNREAD' }));
    return { revision: m.revision, unread: messages.filter(x => x.status === 'UNREAD').length, archived: messages.filter(x => x.status === 'ARCHIVED').length, retained: messages.length, messages };
}
function markDispatch(m, rows, id, status, revision) {
    if (!idValid(id) || !(0, exports.mailStatus)(status) || !integer(revision))
        throw Error('MAIL_INVALID_COMMAND');
    if (!rows.some(r => r.id === id))
        throw Error('MAIL_NOT_AVAILABLE');
    const current = m.marks[id] ?? 'UNREAD';
    if (current === status)
        return { mailbox: m, changed: false };
    if (m.revision !== revision)
        throw Error('MAIL_REVISION_CONFLICT');
    if (m.revision >= Number.MAX_SAFE_INTEGER)
        return fail();
    const ids = new Set(rows.map(r => r.id)), marks = Object.fromEntries(Object.entries(m.marks).filter(([key]) => ids.has(key)));
    if (status === 'UNREAD')
        delete marks[id];
    else
        marks[id] = status;
    return { mailbox: checkMailbox({ version: 1, revision: m.revision + 1, marks }), changed: true };
}

},
"./royalPatronage":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PATRONAGE_TEMPLATES = exports.PATRONAGE_NOTICE_MS = void 0;
exports.patronageSlot = patronageSlot;
exports.checkPatronage = checkPatronage;
exports.sponsorFestival = sponsorFestival;
exports.sponsoredCalendar = sponsoredCalendar;
// A king may sponsor one pre-defined public festival per reign, not create arbitrary rewards.
const alliance_1 = require("./alliance");
const occasions_1 = require("./occasions");
exports.PATRONAGE_NOTICE_MS = 3600000;
exports.PATRONAGE_TEMPLATES = { HARVEST: 'HARVEST_FAIR_V1', ROADS: 'CARAVAN_FAIR_V1', SCHOLARSHIP: 'SCHOLARS_FORUM_V1', COOPERATION: 'BUILDERS_CONGRESS_V1' };
const fail = () => { throw Error('COURT_PATRONAGE_INTEGRITY'); };
const exact = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const int = (x) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const validPolicy = (x) => typeof x === 'string' && Object.hasOwn(exports.PATRONAGE_TEMPLATES, x);
function patronageSlot(term, now) {
    if (!int(now) || now < term.startsAtMs || now >= term.untilMs)
        return null;
    return (0, occasions_1.defaultCalendar)(now).find(w => w.startAtMs >= now + exports.PATRONAGE_NOTICE_MS && w.endAtMs <= term.untilMs) ?? null;
}
function checkPatronage(raw, term) {
    const p = raw;
    if (!exact(p, ['weekId', 'tag', 'issuedAtMs', 'issuedBy', 'policy', 'original', 'window']) || p.weekId !== term.weekId || p.tag !== term.tag || !(0, alliance_1.validTag)(p.tag) || !int(p.issuedAtMs) || !(0, alliance_1.validId)(p.issuedBy) || !validPolicy(p.policy) || !exact(p.original, ['template', 'startAtMs', 'endAtMs']) || !exact(p.window, ['template', 'startAtMs', 'endAtMs']))
        return fail();
    const slot = patronageSlot(term, p.issuedAtMs);
    if (!slot || (0, occasions_1.windowId)(slot) !== (0, occasions_1.windowId)(p.original) || p.window.startAtMs !== slot.startAtMs || p.window.endAtMs !== slot.endAtMs || p.window.template !== exports.PATRONAGE_TEMPLATES[p.policy] || p.window.template === slot.template)
        return fail();
    return p;
}
function sponsorFestival(term, king, policy, now) {
    const slot = patronageSlot(term, now);
    if (!slot || !validPolicy(policy) || exports.PATRONAGE_TEMPLATES[policy] === slot.template)
        throw Error('COURT_PATRONAGE_UNAVAILABLE');
    return checkPatronage({ weekId: term.weekId, tag: term.tag, issuedAtMs: now, issuedBy: king, policy, original: { ...slot }, window: { ...slot, template: exports.PATRONAGE_TEMPLATES[policy] } }, term);
}
// An accepted slot is immutable; later administrative windows cannot erase it or overlap it.
function sponsoredCalendar(calendar, p, now) {
    if (!p || now >= p.window.endAtMs)
        return calendar;
    const selected = p.window;
    return [...calendar.filter(w => w.endAtMs <= selected.startAtMs || w.startAtMs >= selected.endAtMs), { ...selected }].sort((a, b) => a.startAtMs - b.startAtMs);
}

},
"./season":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seasonRoute = exports.SEASON_ROUTES = exports.SEASON_HISTORY_LIMIT = exports.SEASON_WEEK_MS = exports.SEASON_REALM_LEVEL = void 0;
exports.seasonWeek = seasonWeek;
exports.checkSeason = checkSeason;
exports.validateSeasonCatalog = validateSeasonCatalog;
exports.enrollSeason = enrollSeason;
exports.recordSeason = recordSeason;
exports.seasonGift = seasonGift;
exports.seasonView = seasonView;
const realm_1 = require("./realm");
const catalog_1 = require("./catalog");
exports.SEASON_REALM_LEVEL = 25, exports.SEASON_WEEK_MS = 604800000, exports.SEASON_HISTORY_LIMIT = 8;
const MONDAY_SHIFT = 259200000;
const gift = (wheat, iron, gold, items) => ({ resources: { wheat, iron, gold }, items });
// IDs are reward versions; future revisions add a new ID, never edit a previously earned reward.
exports.SEASON_ROUTES = [
    { id: 'ROYAL_WORKS_V1', castle: 4, stages: [
            { requires: { build: 2, collect: 6000 }, reward: gift(1200, 1000, 300, { SPEED_BUILD_15M: 1 }) },
            { requires: { build: 5, collect: 20000 }, reward: gift(3500, 3000, 900, { SPEED_BUILD_15M: 2 }) },
            { requires: { build: 9, collect: 50000 }, reward: gift(8000, 7000, 2200, { DEVELOPMENT_MEDAL: 1 }) }
        ] },
    { id: 'HARVEST_ROADS_V1', castle: 3, stages: [
            { requires: { collect: 8000, explore: 2 }, reward: gift(1000, 1000, 400, { FORGE_MATERIAL: 1 }) },
            { requires: { collect: 30000, explore: 5 }, reward: gift(3000, 3000, 1200, { SPEED_30M: 1 }) },
            { requires: { collect: 75000, explore: 10 }, reward: gift(7500, 6500, 3000, { REFINE_MATERIAL: 2 }) }
        ] },
    { id: 'HOUSE_OF_KNOWLEDGE_V1', castle: 6, stages: [
            { requires: { research: 2, hero: 1 }, reward: gift(1200, 1000, 400, { HERO_XP_BOOK: 2 }) },
            { requires: { research: 4, hero: 3 }, reward: gift(3500, 3000, 1000, { SPEED_RESEARCH_15M: 2 }) },
            { requires: { research: 8, hero: 6 }, reward: gift(7500, 6500, 2500, { REFINE_MATERIAL: 3 }) }
        ] },
    { id: 'ROYAL_MUSTER_V1', castle: 8, stages: [
            { requires: { train: 100, promote: 50 }, reward: gift(1600, 1100, 400, { SPEED_TRAIN_15M: 1 }) },
            { requires: { train: 400, promote: 150 }, reward: gift(4000, 2800, 1200, { SPEED_PROMOTE_15M: 2 }) },
            { requires: { train: 1000, promote: 400 }, reward: gift(9000, 6500, 2800, { DEVELOPMENT_MEDAL: 1 }) }
        ] }
];
const seasonRoute = (id) => exports.SEASON_ROUTES.find(r => r.id === id);
exports.seasonRoute = seasonRoute;
const fail = (reason) => { throw Error(reason); };
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const exact = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
const keyFor = (route, tier) => route + ':' + tier;
const allKeys = new Set(exports.SEASON_ROUTES.flatMap(r => r.stages.map((_, i) => keyFor(r.id, i + 1))));
function seasonWeek(now) { if (!integer(now, 0, Number.MAX_SAFE_INTEGER - MONDAY_SHIFT - exports.SEASON_WEEK_MS))
    return fail('INVALID_TIME'); return Math.floor((now + MONDAY_SHIFT) / exports.SEASON_WEEK_MS); }
const weekStart = (week) => week * exports.SEASON_WEEK_MS - MONDAY_SHIFT;
function reached(route, progress) { let n = 0; for (const stage of route.stages) {
    if (!Object.entries(stage.requires).every(([k, v]) => (progress[k] ?? 0) >= v))
        break;
    n++;
} return n; }
function checkEnrollment(raw) {
    if (!exact(raw, ['week', 'route', 'joinedAtMs', 'progress', 'achieved']) || !integer(raw.week) || !integer(raw.joinedAtMs) || seasonWeek(raw.joinedAtMs) !== raw.week || !plain(raw.progress) || !integer(raw.achieved, 0, 3))
        return fail('SEASON_INTEGRITY');
    const r = (0, exports.seasonRoute)(raw.route);
    if (!r)
        return fail('SEASON_INTEGRITY');
    const max = r.stages.at(-1).requires;
    for (const [k, v] of Object.entries(raw.progress)) {
        if (!Object.hasOwn(max, k) || !integer(v, 0, max[k]))
            return fail('SEASON_INTEGRITY');
    }
    if (reached(r, raw.progress) !== raw.achieved)
        return fail('SEASON_INTEGRITY');
    return raw;
}
function checkSeason(raw) {
    if (!exact(raw, ['active', 'history', 'earned', 'claimed']) || !Array.isArray(raw.history) || raw.history.length > exports.SEASON_HISTORY_LIMIT || !plain(raw.earned) || !plain(raw.claimed))
        return fail('SEASON_INTEGRITY');
    const current = checkEnrollment(raw.active);
    let last = -1;
    for (const row of raw.history) {
        const e = checkEnrollment(row);
        if (e.week <= last || e.week >= current.week)
            return fail('SEASON_INTEGRITY');
        last = e.week;
    }
    const earned = raw.earned, claimed = raw.claimed;
    for (const [k, v] of Object.entries(earned))
        if (!allKeys.has(k) || !integer(v, 1, current.week + 1))
            return fail('SEASON_INTEGRITY');
    for (const [k, v] of Object.entries(claimed))
        if (!allKeys.has(k) || !integer(v, 1, earned[k] ?? 0))
            return fail('SEASON_INTEGRITY');
    // Every observed enrollment must be reflected in the ledger; higher stages cannot outnumber lower stages.
    const known = {};
    for (const e of [...raw.history, current])
        for (let tier = 1; tier <= e.achieved; tier++) {
            const k = keyFor(e.route, tier);
            known[k] = (known[k] ?? 0) + 1;
        }
    for (const r of exports.SEASON_ROUTES)
        for (let tier = 1; tier <= r.stages.length; tier++) {
            const k = keyFor(r.id, tier), n = earned[k] ?? 0;
            if (n < (known[k] ?? 0) || (tier > 1 && n > (earned[keyFor(r.id, tier - 1)] ?? 0)))
                return fail('SEASON_INTEGRITY');
        }
    const totalStageOne = exports.SEASON_ROUTES.reduce((n, r) => n + (earned[keyFor(r.id, 1)] ?? 0), 0);
    if (!integer(totalStageOne, 0, current.week + 1))
        return fail('SEASON_INTEGRITY');
    return raw;
}
function validateSeasonCatalog() {
    const ids = new Set();
    for (const route of exports.SEASON_ROUTES) {
        if (ids.has(route.id) || !integer(route.castle, 1, 30) || route.stages.length !== 3)
            fail('SEASON_CATALOG');
        ids.add(route.id);
        let prev = {};
        for (const stage of route.stages) {
            if (Object.keys(stage.requires).length !== 2 || Object.keys(prev).some(k => !Object.hasOwn(stage.requires, k)) || Object.entries(stage.requires).some(([k, v]) => !integer(v, (prev[k] ?? 0) + 1, 1000000)))
                fail('SEASON_CATALOG');
            if (Object.values(stage.reward.resources).some(v => !integer(v, 0, 1000000)) || Object.entries(stage.reward.items).some(([k, v]) => !Object.hasOwn(catalog_1.ITEMS, k) || !integer(v, 1, 100)))
                fail('SEASON_CATALOG');
            prev = stage.requires;
        }
    }
}
function enrollSeason(s, id, week, now) {
    const r = (0, exports.seasonRoute)(id);
    if (!r)
        return fail('INVALID_SEASON_ROUTE');
    const actual = seasonWeek(now);
    if (week !== actual)
        return fail('SEASON_ROUND_CHANGED');
    if ((0, realm_1.realmLevelForState)(s) < exports.SEASON_REALM_LEVEL)
        return fail('REALM_LEVEL_REQUIRED');
    if (s.buildings.CASTLE < r.castle)
        return fail('CASTLE_LEVEL_REQUIRED');
    const a = s.activities;
    const old = a.season === undefined ? undefined : checkSeason(a.season);
    if (old && old.active.week >= actual)
        return fail('SEASON_ALREADY_ENROLLED');
    const e = { week: actual, route: r.id, joinedAtMs: now, progress: {}, achieved: 0 };
    a.season = { active: e, history: old ? [...old.history, old.active].slice(-exports.SEASON_HISTORY_LIMIT) : [], earned: old?.earned ?? {}, claimed: old?.claimed ?? {} };
}
function recordSeason(a, k, n, at) {
    if (!a.season)
        return;
    const ledger = checkSeason(a.season), e = ledger.active;
    if (at < e.joinedAtMs || seasonWeek(at) !== e.week || !integer(n, 1))
        return;
    const route = (0, exports.seasonRoute)(e.route), max = route.stages.at(-1).requires[k];
    if (max === undefined)
        return;
    // Saturate to final-stage target: no uncapped counters in a rotating event.
    e.progress[k] = Math.min(max, (e.progress[k] ?? 0) + Math.min(n, max));
    const hit = reached(route, e.progress);
    for (let tier = e.achieved + 1; tier <= hit; tier++) {
        const key = keyFor(e.route, tier);
        ledger.earned[key] = (ledger.earned[key] ?? 0) + 1;
    }
    e.achieved = hit;
}
function seasonGift(a, id, tier, claimNumber) {
    const r = (0, exports.seasonRoute)(id), stage = r?.stages[tier - 1];
    if (!stage || !a?.season)
        return fail('SEASON_REWARD_NOT_READY');
    const l = checkSeason(a.season), key = keyFor(id, tier), next = (l.claimed[key] ?? 0) + 1;
    if (claimNumber !== next)
        return fail('SEASON_CLAIM_CHANGED');
    if (next > (l.earned[key] ?? 0))
        return fail('SEASON_REWARD_NOT_READY');
    l.claimed[key] = next;
    return structuredClone(stage.reward);
}
function seasonView(s, now) {
    const week = seasonWeek(now), level = (0, realm_1.realmLevelForState)(s), l = s.activities?.season === undefined ? undefined : checkSeason(s.activities.season);
    const active = l?.active.week === week ? l.active : null;
    const history = l ? (active ? l.history : [...l.history, l.active].slice(-exports.SEASON_HISTORY_LIMIT)) : [];
    const routes = exports.SEASON_ROUTES.map(r => ({ id: r.id, castle: r.castle, eligible: level >= exports.SEASON_REALM_LEVEL && s.buildings.CASTLE >= r.castle && !active, selected: active?.route === r.id,
        stages: r.stages.map((stage, i) => ({ tier: i + 1, requirements: Object.entries(stage.requires).map(([counter, target]) => ({ counter, target, progress: active?.route === r.id ? active.progress[counter] ?? 0 : 0 })), achieved: active?.route === r.id && active.achieved >= i + 1, reward: stage.reward })) }));
    const rewards = exports.SEASON_ROUTES.flatMap(r => r.stages.map((stage, i) => { const k = keyFor(r.id, i + 1), earned = l?.earned[k] ?? 0, claimed = l?.claimed[k] ?? 0; return { route: r.id, tier: i + 1, earned, claimed, available: earned - claimed, claimNumber: claimed + 1, reward: stage.reward }; }));
    return { week, startAtMs: weekStart(week), endAtMs: weekStart(week + 1), realmLevel: level, requiredRealm: exports.SEASON_REALM_LEVEL, active, history: history.slice().reverse(), routes, rewards, available: rewards.reduce((n, r) => n + r.available, 0) };
}

},
"./seatFunds":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fundAction = exports.FUND_ACTIONS = exports.FUND_RULES = void 0;
exports.checkFund = checkFund;
exports.fundView = fundView;
exports.transitionFund = transitionFund;
const alliance_1 = require("./alliance");
const provinces_1 = require("./provinces");
const regionalSeats_1 = require("./regionalSeats");
exports.FUND_RULES = { slots: 20, castle: 3, grant: { wheat: 1500, iron: 750, gold: 150 }, deposit: { wheat: 30000, iron: 15000, gold: 3000 } };
exports.FUND_ACTIONS = ['OPEN_SEAT_FUND', 'CLAIM_SEAT_FUND', 'CLOSE_SEAT_FUND'];
const fundAction = (x) => exports.FUND_ACTIONS.includes(x);
exports.fundAction = fundAction;
const fail = (why) => { throw Error('SEAT_FUND_' + why); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const keys = ['region', 'week', 'tag', 'sponsor', 'createdAtMs', 'revision', 'claims', 'closedAtMs', 'refundUnits'];
function checkFund(raw, region, week) {
    if (!(0, provinces_1.validProvince)(region) || !int(week, 1))
        return fail('INTEGRITY');
    if (raw === undefined)
        return null;
    const f = raw;
    if (!plain(f) || Object.keys(f).length !== keys.length || !keys.every(k => Object.hasOwn(f, k)) || f.region !== region || f.week !== week || !(0, alliance_1.validTag)(f.tag) || !(0, alliance_1.validId)(f.sponsor) || !int(f.createdAtMs, (0, regionalSeats_1.seatStart)(week), (0, regionalSeats_1.seatStart)(week + 1) - 1) || !plain(f.claims) || Object.keys(f.claims).length > exports.FUND_RULES.slots || Object.entries(f.claims).some(([id, at]) => !(0, alliance_1.validId)(id) || !int(at, f.createdAtMs, (0, regionalSeats_1.seatStart)(week + 1) - 1)))
        return fail('INTEGRITY');
    const count = Object.keys(f.claims).length;
    if (!int(f.revision, 1, exports.FUND_RULES.slots + 2) || f.revision !== 1 + count + Number(f.closedAtMs !== null) || !(f.closedAtMs === null ? f.refundUnits === 0 : int(f.closedAtMs, (0, regionalSeats_1.seatStart)(week + 1)) && f.refundUnits === exports.FUND_RULES.slots - count))
        return fail('INTEGRITY');
    return f;
}
const amounts = (units) => ({ wheat: exports.FUND_RULES.grant.wheat * units, iron: exports.FUND_RULES.grant.iron * units, gold: exports.FUND_RULES.grant.gold * units });
function fundView(s, m, f, winner, region, week, id, now) {
    const count = f ? Object.keys(f.claims).length : 0, open = [], claim = [], close = [];
    if ((0, regionalSeats_1.seatWeek)(now) !== week)
        open.push('SEAT_FUND_TERM_CHANGED');
    if (f)
        open.push('SEAT_FUND_EXISTS');
    if (!s.home || s.buildings.CASTLE < 8)
        open.push('SEAT_FUND_SPONSOR_CASTLE_REQUIRED');
    if (!winner || !m || m.tag !== winner || m.member.role !== 'LEADER' || !(0, regionalSeats_1.seatLandEligible)(m.land, region))
        open.push('SEAT_FUND_STEWARD_REQUIRED');
    if (Object.keys(exports.FUND_RULES.deposit).some(k => s.resources[k] < exports.FUND_RULES.deposit[k]))
        open.push('INSUFFICIENT_RESOURCES');
    if (!f)
        claim.push('SEAT_FUND_NOT_OPEN');
    if ((0, regionalSeats_1.seatWeek)(now) !== week || f?.closedAtMs != null)
        claim.push('SEAT_FUND_TERM_CHANGED');
    if (!s.home || (0, provinces_1.provinceAt)(s.home.x, s.home.y) !== region || s.buildings.CASTLE < exports.FUND_RULES.castle)
        claim.push('SEAT_FUND_RESIDENT_REQUIRED');
    if (f && Object.hasOwn(f.claims, id))
        claim.push('SEAT_FUND_ALREADY_RECEIVED');
    if (count >= exports.FUND_RULES.slots)
        claim.push('SEAT_FUND_EMPTY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] + exports.FUND_RULES.grant[k] > 1_000_000_000_000))
        claim.push('BALANCE_LIMIT');
    if (!f || f.sponsor !== id)
        close.push('SEAT_FUND_SPONSOR_REQUIRED');
    if ((0, regionalSeats_1.seatWeek)(now) <= week)
        close.push('SEAT_FUND_TERM_ACTIVE');
    if (f?.closedAtMs != null)
        close.push('SEAT_FUND_CLOSED');
    if (f && f.closedAtMs === null && ['wheat', 'iron', 'gold'].some(k => s.resources[k] + amounts(exports.FUND_RULES.slots - count)[k] > 1_000_000_000_000))
        close.push('BALANCE_LIMIT');
    return { region, week, revision: f?.revision ?? 0, tag: f?.tag ?? null, slots: exports.FUND_RULES.slots, distributed: count, remaining: f && f.closedAtMs === null ? exports.FUND_RULES.slots - count : 0, closed: !!f && f.closedAtMs !== null, endsAtMs: (0, regionalSeats_1.seatStart)(week + 1),
        open: { eligible: !open.length, blockers: open, cost: exports.FUND_RULES.deposit }, claim: { eligible: !claim.length, blockers: claim, reward: exports.FUND_RULES.grant }, close: { eligible: !close.length, blockers: close, refund: f && f.closedAtMs === null ? amounts(exports.FUND_RULES.slots - count) : amounts(0) } };
}
function transitionFund(s, m, f, winner, region, week, id, now, type) {
    const q = fundView(s, m, f, winner, region, week, id, now);
    if (type === 'OPEN_SEAT_FUND') {
        if (!q.open.eligible || !winner)
            throw Error(q.open.blockers[0] ?? 'SEAT_FUND_STEWARD_REQUIRED');
        for (const k of ['wheat', 'iron', 'gold'])
            s.resources[k] -= q.open.cost[k];
        const fund = { region, week, tag: winner, sponsor: id, createdAtMs: now, revision: 1, claims: {}, closedAtMs: null, refundUnits: 0 };
        return { fund, grant: null };
    }
    const part = type === 'CLAIM_SEAT_FUND' ? q.claim : q.close;
    if (!part.eligible || !f)
        throw Error(part.blockers[0] ?? 'SEAT_FUND_NOT_OPEN');
    const next = structuredClone(f);
    next.revision++;
    let grant;
    if (type === 'CLAIM_SEAT_FUND') {
        next.claims[id] = now;
        grant = { ...q.claim.reward };
    }
    else {
        next.closedAtMs = now;
        next.refundUnits = exports.FUND_RULES.slots - Object.keys(next.claims).length;
        grant = q.close.refund;
    }
    checkFund(next, region, week);
    return { fund: next, grant };
}

},
"./sharedRealm":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyRealm = void 0;
exports.cleanPlayer = cleanPlayer;
exports.withRealm = withRealm;
exports.reconcileRealm = reconcileRealm;
exports.sharedRealmView = sharedRealmView;
const realm_1 = require("./realm");
const emptyRealm = () => ({ points: 0, revision: 0, contributors: 0 });
exports.emptyRealm = emptyRealm;
function valid(n) { return Number.isSafeInteger(n) && n >= 0; }
function cleanPlayer(s) {
    const { sharedRealmPoints: discard, ...player } = s;
    return player;
}
function withRealm(s, points) {
    if (!valid(points))
        throw Error('INVALID_REALM_POINTS');
    return { ...cleanPlayer(s), sharedRealmPoints: points };
}
function reconcileRealm(ledger, member, state) {
    if (![ledger.points, ledger.revision, ledger.contributors].every(valid))
        throw Error('INVALID_REALM_LEDGER');
    const previous = member?.points ?? 0, baseline = member?.baseline ?? 0;
    if (!valid(previous) || !valid(baseline) || baseline > previous || previous - baseline > ledger.points || (member && ledger.contributors === 0))
        throw Error('INVALID_REALM_MEMBER');
    const { accepted, delta } = (0, realm_1.contributionDelta)(previous, (0, realm_1.contribution)(cleanPlayer(state)));
    const first = member === undefined;
    const changed = first || delta > 0;
    const next = { points: ledger.points + delta, revision: ledger.revision + (changed ? 1 : 0), contributors: ledger.contributors + (first ? 1 : 0) };
    if (!Object.values(next).every(valid))
        throw Error('REALM_LEDGER_LIMIT');
    return { ledger: next, member: { points: accepted, ...(member?.baseline !== undefined ? { baseline } : {}) }, changed, delta };
}
function sharedRealmView(ledger, member, now) {
    const level = (0, realm_1.realmLevel)(ledger.points);
    return { mode: 'SHARED_EMULATOR', ...ledger, level, personalPoints: member.points, threshold: (0, realm_1.realmThreshold)(level), nextThreshold: level === 100 ? null : (0, realm_1.realmThreshold)(level + 1), gates: realm_1.REALM_GATES.map(g => ({ ...g, unlocked: level >= g.level })), palace: (0, realm_1.palaceWindow)(now, level) };
}

},
"./stageAccess":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STAGE_WRITE_LIMIT = exports.STAGE_READ_LIMIT = exports.STAGE_WINDOW_MS = exports.STAGE_PROTOCOL = void 0;
exports.access = access;
exports.stageAllowed = stageAllowed;
exports.takeBudget = takeBudget;
exports.STAGE_PROTOCOL = 1;
const stageProject = /^btt-stage-[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?$/;
const safeUid = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) && !/^(internal-|practice-|demo-)/i.test(v);
function access(env) {
    if (env.BTT_STAGE_ENABLED !== 'true') {
        return env.FUNCTIONS_EMULATOR === 'true' && !!env.FIRESTORE_EMULATOR_HOST && !!env.FIREBASE_AUTH_EMULATOR_HOST && env.GCLOUD_PROJECT === 'demo-break-the-thrones' ? { mode: 'DEMO' } : { mode: 'CLOSED' };
    }
    const project = env.BTT_STAGE_PROJECT;
    if (!project || !stageProject.test(project) || env.GCLOUD_PROJECT !== project || (env.GOOGLE_CLOUD_PROJECT !== undefined && env.GOOGLE_CLOUD_PROJECT !== project) || env.FUNCTIONS_EMULATOR === 'true' || env.FIRESTORE_EMULATOR_HOST !== undefined || env.FIREBASE_AUTH_EMULATOR_HOST !== undefined || env.DATASTORE_EMULATOR_HOST !== undefined)
        return { mode: 'CLOSED' };
    try {
        if (env.FIREBASE_CONFIG !== undefined && JSON.parse(env.FIREBASE_CONFIG)?.projectId !== project)
            return { mode: 'CLOSED' };
        const ids = JSON.parse(env.BTT_STAGE_UIDS ?? '[]');
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || !ids.every(safeUid) || new Set(ids).size !== ids.length)
            return { mode: 'CLOSED' };
        return { mode: 'STAGE', project, uids: new Set(ids) };
    }
    catch {
        return { mode: 'CLOSED' };
    }
}
function stageAllowed(config, auth) {
    if (!safeUid(auth.uid) || !config.uids.has(auth.uid) || !auth.token || typeof auth.token !== 'object')
        return false;
    const t = auth.token, f = t.firebase;
    return t.aud === config.project && t.iss === 'https://securetoken.google.com/' + config.project && t.sub === auth.uid && t.email_verified === true && t.bttStage === true && (f?.sign_in_provider === 'password' || f?.sign_in_provider === 'google.com');
}
exports.STAGE_WINDOW_MS = 60_000;
exports.STAGE_READ_LIMIT = 150, exports.STAGE_WRITE_LIMIT = 45;
function takeBudget(raw, now, read) {
    if (!Number.isSafeInteger(now) || now < 0)
        throw Error('STAGE_BUDGET_INTEGRITY');
    const window = Math.floor(now / exports.STAGE_WINDOW_MS);
    let b = { version: 1, window, reads: 0, writes: 0 };
    if (raw !== undefined) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('STAGE_BUDGET_INTEGRITY');
        const r = raw;
        if (Object.keys(r).sort().join(',') !== 'reads,version,window,writes' || r.version !== 1 || !Number.isSafeInteger(r.window) || r.window < 0 || r.window > window || !Number.isSafeInteger(r.reads) || r.reads < 0 || r.reads > exports.STAGE_READ_LIMIT || !Number.isSafeInteger(r.writes) || r.writes < 0 || r.writes > exports.STAGE_WRITE_LIMIT)
            throw Error('STAGE_BUDGET_INTEGRITY');
        if (r.window === window)
            b = { ...r };
    }
    if (read ? b.reads >= exports.STAGE_READ_LIMIT : b.writes >= exports.STAGE_WRITE_LIMIT)
        throw Error('STAGE_RATE_LIMIT');
    if (read)
        b.reads++;
    else
        b.writes++;
    return b;
}

},
"./stageScheduler":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SCHEDULER_BATCH = exports.SCHEDULER_MAX_WAVES = exports.SCHEDULER_STALE_MS = exports.SCHEDULER_SOFT_MS = exports.SCHEDULER_LEASE_MS = exports.SCHEDULER_INTERVAL_MS = exports.SCHEDULER_NAME = exports.SCHEDULER_REGION = void 0;
exports.schedulerProject = schedulerProject;
exports.eventSlot = eventSlot;
exports.checkSummary = checkSummary;
exports.readScheduler = readScheduler;
exports.claimScheduler = claimScheduler;
exports.ownsScheduler = ownsScheduler;
exports.finishScheduler = finishScheduler;
exports.schedulerView = schedulerView;
// Persistent scheduler coordination, not game state. Lane transactions own all game changes.
const stageAccess_1 = require("./stageAccess");
const maintenance_1 = require("./maintenance");
exports.SCHEDULER_REGION = 'us-central1', exports.SCHEDULER_NAME = 'stageMaintenance';
exports.SCHEDULER_INTERVAL_MS = 60_000, exports.SCHEDULER_LEASE_MS = 180_000, exports.SCHEDULER_SOFT_MS = 45_000, exports.SCHEDULER_STALE_MS = 180_000;
exports.SCHEDULER_MAX_WAVES = Math.ceil(maintenance_1.LANES.length / maintenance_1.MAX_LANES_PER_TICK);
exports.SCHEDULER_BATCH = maintenance_1.MAX_MAINTENANCE_BATCH;
const int = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const tok = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const exact = (v, k) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === k.length && k.every(x => Object.hasOwn(v, x));
const fail = () => { throw Error('STAGE_SCHEDULER_INTEGRITY'); };
function schedulerProject(env) {
    const cfg = (0, stageAccess_1.access)(env);
    return cfg.mode === 'STAGE' && env.BTT_STAGE_SCHEDULER_ENABLED === 'true' ? cfg.project : null;
}
function eventSlot(project, event, now) {
    const name = 'projects/' + project + '/locations/' + exports.SCHEDULER_REGION + '/jobs/firebase-schedule-' + exports.SCHEDULER_NAME + '-' + exports.SCHEDULER_REGION;
    if (event.jobName !== name || typeof event.scheduleTime !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(event.scheduleTime) || !int(now))
        throw Error('STAGE_SCHEDULER_EVENT');
    const at = Date.parse(event.scheduleTime);
    if (!int(at) || at > now + 15_000 || now - at > 3 * exports.SCHEDULER_INTERVAL_MS)
        throw Error('STAGE_SCHEDULER_EVENT');
    return Math.floor(at / exports.SCHEDULER_INTERVAL_MS);
}
function checkSummary(raw) {
    const r = raw;
    if (!exact(r, ['waves', 'attempted', 'succeeded', 'failed', 'invalid', 'degraded', 'leased', 'saturated', 'remainingDue', 'examined', 'cutoff']) ||
        !['waves', 'attempted', 'succeeded', 'failed', 'invalid', 'degraded', 'leased', 'saturated', 'remainingDue', 'examined'].every(k => int(r[k])) ||
        r.waves > exports.SCHEDULER_MAX_WAVES || r.attempted > exports.SCHEDULER_MAX_WAVES * maintenance_1.MAX_LANES_PER_TICK || r.attempted > r.waves * maintenance_1.MAX_LANES_PER_TICK || r.succeeded + r.failed !== r.attempted || r.saturated > r.attempted || r.invalid > maintenance_1.MAX_REGISTRY_LANES || r.degraded > maintenance_1.MAX_REGISTRY_LANES || r.leased > maintenance_1.MAX_REGISTRY_LANES || r.remainingDue > maintenance_1.MAX_REGISTRY_LANES || r.examined > 10000 || typeof r.cutoff !== 'boolean')
        return fail();
    return r;
}
function readScheduler(raw) {
    if (raw === undefined)
        return null;
    const s = raw;
    if (!exact(s, ['version', 'epoch', 'slot', 'startedAtMs', 'lease', 'recoveries', 'last']) || s.version !== 1 || !int(s.epoch) || s.epoch < 1 || !int(s.slot) || !int(s.startedAtMs) || s.startedAtMs > Number.MAX_SAFE_INTEGER - exports.SCHEDULER_LEASE_MS || s.slot > Math.floor((s.startedAtMs + 15000) / exports.SCHEDULER_INTERVAL_MS) || !int(s.recoveries) || s.recoveries >= s.epoch)
        return fail();
    if (s.lease !== null && (!exact(s.lease, ['token', 'untilMs']) || !tok(s.lease.token) || !int(s.lease.untilMs) || s.lease.untilMs !== s.startedAtMs + exports.SCHEDULER_LEASE_MS))
        return fail();
    if (s.last !== null) {
        if (!exact(s.last, ['slot', 'finishedAtMs', 'summary']) || !int(s.last.slot) || !int(s.last.finishedAtMs) || s.last.slot > s.slot || s.last.finishedAtMs + 15000 < s.last.slot * exports.SCHEDULER_INTERVAL_MS)
            return fail();
        checkSummary(s.last.summary);
        if (s.lease === null ? (s.last.slot !== s.slot || s.last.finishedAtMs < s.startedAtMs || s.last.finishedAtMs >= s.startedAtMs + exports.SCHEDULER_LEASE_MS) : (s.last.slot >= s.slot || s.last.finishedAtMs > s.startedAtMs))
            return fail();
    }
    else if (s.lease === null)
        return fail();
    return s;
}
function claimScheduler(prior, slot, token, now) {
    if (!int(slot) || !tok(token) || !int(now) || now > Number.MAX_SAFE_INTEGER - exports.SCHEDULER_LEASE_MS || slot > Math.floor((now + 15000) / exports.SCHEDULER_INTERVAL_MS))
        return fail();
    if (prior && now < prior.startedAtMs)
        return fail();
    if (prior && (slot <= prior.slot || prior.lease && prior.lease.untilMs > now))
        return null;
    return readScheduler({ version: 1, epoch: (prior?.epoch ?? 0) + 1, slot, startedAtMs: now, lease: { token, untilMs: now + exports.SCHEDULER_LEASE_MS }, recoveries: (prior?.recoveries ?? 0) + Number(!!prior?.lease), last: prior?.last ?? null });
}
function ownsScheduler(prior, slot, epoch, token, now) {
    return !!prior?.lease && prior.slot === slot && prior.epoch === epoch && prior.lease.token === token && now >= prior.startedAtMs && now < prior.lease.untilMs;
}
function finishScheduler(prior, slot, epoch, token, now, summary) {
    checkSummary(summary);
    if (!ownsScheduler(prior, slot, epoch, token, now))
        return null;
    return readScheduler({ ...prior, lease: null, last: { slot, finishedAtMs: now, summary } });
}
function schedulerView(enabled, raw, now) {
    const base = { serverTimeMs: now, enabled, intervalMs: exports.SCHEDULER_INTERVAL_MS, status: 'DISABLED', lastStartAtMs: null, lastFinishAtMs: null, summary: null };
    if (!enabled)
        return base;
    try {
        const s = readScheduler(raw);
        if (!s)
            return { ...base, status: 'AWAITING_FIRST_TICK' };
        const last = s.last, summary = last?.summary ?? null;
        const status = now < s.startedAtMs || last && now < last.finishedAtMs ? 'INTEGRITY_ERROR' : s.lease ? (s.lease.untilMs <= now ? 'STALE' : 'RUNNING') :
            !last || now - last.finishedAtMs >= exports.SCHEDULER_STALE_MS ? 'STALE' :
                summary.failed || summary.invalid || summary.degraded ? 'DEGRADED' : summary.cutoff || summary.remainingDue || summary.saturated || summary.leased ? 'PARTIAL' : 'HEALTHY';
        return { ...base, status, lastStartAtMs: s.startedAtMs, lastFinishAtMs: last?.finishedAtMs ?? null, summary };
    }
    catch {
        return { ...base, status: 'INTEGRITY_ERROR' };
    }
}

},
"./strategy":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commanderXpRequired = exports.heroXpRequired = exports.VIP_THRESHOLDS = exports.HERO_SPECIALTIES = exports.TROOP_BASE_STATS = exports.TROOP_BUILDING = exports.CASTLE_TIME_ANCHORS = void 0;
exports.castleSeconds = castleSeconds;
exports.prerequisites = prerequisites;
exports.troopBatchLimit = troopBatchLimit;
exports.troopWorkTerms = troopWorkTerms;
exports.jobQueueBusy = jobQueueBusy;
exports.troopStats = troopStats;
exports.vipLevel = vipLevel;
exports.vipBenefits = vipBenefits;
exports.vipView = vipView;
exports.supportsSpeedup = supportsSpeedup;
exports.speedupMatches = speedupMatches;
exports.speedupOptions = speedupOptions;
exports.heroStats = heroStats;
exports.heroUpgradeCost = heroUpgradeCost;
exports.weaponUpgradeCost = weaponUpgradeCost;
exports.heroDossiers = heroDossiers;
exports.weaponDossiers = weaponDossiers;
exports.modifiers = modifiers;
exports.camp = camp;
exports.commanderProgress = commanderProgress;
exports.derived = derived;
const garrison_1 = require("./garrison");
const combatDoctrine_1 = require("./combatDoctrine");
const reinforcements_1 = require("./reinforcements");
const rallies_1 = require("./rallies");
const cityMarch_1 = require("./cityMarch");
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
const palaceCampaign_1 = require("./palaceCampaign");
const frontier_1 = require("./frontier");
const occasions_1 = require("./occasions");
const provinces_1 = require("./provinces");
const daily_1 = require("./daily");
const trials_1 = require("./trials");
const season_1 = require("./season");
const charters_1 = require("./charters");
const characterProgress_1 = require("./characterProgress");
const realm_1 = require("./realm");
const logistics_1 = require("./logistics");
const world_1 = require("./world");
const court_1 = require("./court");
const heritage_1 = require("./heritage");
const civic_1 = require("./civic");
const academy_1 = require("./academy");
const decoration_1 = require("./decoration");
const adventures_1 = require("./adventures");
const royal_1 = require("./royal");
const formations_1 = require("./formations");
const activities_1 = require("./activities");
const catalog_1 = require("./catalog");
// Provisional GDD 0.2 rules. Percentages are additive and capped per property.
exports.CASTLE_TIME_ANCHORS = [[2, 600], [3, 1200], [4, 2400], [5, 3600], [10, 21600], [15, 86400], [20, 259200], [25, 604800], [30, 1814400]];
exports.TROOP_BUILDING = { INFANTRY: 'BARRACKS_1', CAVALRY: 'BARRACKS_2', ARCHER: 'ARCHERY_RANGE', SIEGE: 'BARRACKS_2' };
exports.TROOP_BASE_STATS = { INFANTRY: [10, 13, 18, 8, 12], CAVALRY: [14, 9, 15, 14, 10], ARCHER: [15, 7, 12, 10, 10], SIEGE: [17, 6, 14, 5, 20] };
exports.HERO_SPECIALTIES = ['ECONOMY', 'INFANTRY', 'CAVALRY', 'ARCHER', 'CONSTRUCTION', 'HEAL', 'TRAINING', 'RESEARCH', 'CAMP', 'ECONOMY'];
exports.VIP_THRESHOLDS = [0, 100, 300, 600, 1000, 1600, 2400, 3400, 4700, 6300, 8200, 10500, 13200, 16300, 20000];
function castleSeconds(target) { for (let i = 1; i < exports.CASTLE_TIME_ANCHORS.length; i++) {
    const [a, x] = exports.CASTLE_TIME_ANCHORS[i - 1], [b, y] = exports.CASTLE_TIME_ANCHORS[i];
    if (target <= b)
        return Math.ceil(x * (y / x) ** ((target - a) / (b - a)));
} return 1814400; }
// All dependency edges descend in (level, castle-first order); no circular lock.
const BUILDING_SUPPORT = {
    FARM_1: ['MINE_1', 'ROYAL_CAMP'], MINE_1: ['FARM_1', 'GOLD_1'], GOLD_1: ['MINE_1', 'FARM_1'],
    BARRACKS_1: ['FARM_1', 'HOSPITAL'], BARRACKS_2: ['MINE_1', 'ROYAL_CAMP'],
    ARCHERY_RANGE: ['BARRACKS_1', 'MINE_1'], HOSPITAL: ['FARM_1', 'GOLD_1'], ROYAL_CAMP: ['BARRACKS_1', 'HOSPITAL']
};
function prerequisites(b, target) {
    const buildings = {};
    if (b !== 'CASTLE') {
        buildings.CASTLE = target;
        const [first, second] = BUILDING_SUPPORT[b];
        if (target >= 3)
            buildings[first] = target - 1;
        if (target >= 10)
            buildings[second] = target - 2;
        return { buildings, research: 0, medals: 0 };
    }
    // Fixed rotation shared by every player; the current castle level determines the same table.
    const order = ['FARM_1', 'MINE_1', 'GOLD_1', 'BARRACKS_1', 'HOSPITAL', 'ROYAL_CAMP', 'BARRACKS_2', 'ARCHERY_RANGE'];
    if (target >= 3) {
        const n = [5, 4, 5, 6, 4, 6, 5, 7][(target - 3) % 8];
        const start = ((target - 3) * 3) % order.length;
        for (let i = 0; i < n; i++)
            buildings[order[(start + i) % order.length]] = Math.max(1, target - (i < 2 ? 1 : 2));
    }
    return { buildings, research: target >= 10 ? Math.floor(target / 2) : 0, medals: target >= 15 ? 1 : 0 };
}
/** One authoritative batch limit and price calculation for both engine and read-only boards. */
function troopBatchLimit(s, t, kind) {
    const l = s.buildings[exports.TROOP_BUILDING[t]];
    return kind === 'HEAL' ? Math.min(10000, s.buildings.HOSPITAL * 500) : kind === 'PROMOTE' ? Math.min(10000, l * 500) : l < 5 ? 500 : l < 10 ? 1000 : l < 15 ? 2500 : l < 25 ? 5000 : 10000;
}
function troopWorkTerms(t, tier, n, healing) {
    const [w, i, g, sec] = catalog_1.TROOPS[t], factor = 1.24 ** (tier - 1), discount = healing ? 0.4 : 1;
    return { cost: { wheat: Math.ceil(w * factor * discount) * n, iron: Math.ceil(i * factor * discount) * n, gold: Math.ceil(g * factor * discount) * n }, durationMs: Math.ceil(sec * 1.16 ** (tier - 1) * discount) * n * 1000 };
}
function jobQueueBusy(s, kind, target) {
    const training = (k) => k === 'TRAIN' || k === 'PROMOTE', research = (k) => k === 'RESEARCH' || k === 'ACADEMY';
    return s.jobs.some(j => ((['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(kind)) && (['BUILD', 'HAZM', 'FORTIFICATION', 'FORTIFICATION_REPAIR'].includes(j.kind))) || (research(kind) && research(j.kind)) || (['HEAL', 'HEAL_GROUP'].includes(kind) && ['HEAL', 'HEAL_GROUP'].includes(j.kind)) || (training(kind) && training(j.kind) && j.target.split(':')[0] === target.split(':')[0]) || j.kind === kind && (kind === 'BUILD' || kind === 'HEAL' || kind === 'RESEARCH' || kind === 'HERITAGE' || kind === 'LOGISTICS' || j.target === target));
}
function troopStats(t, tier) { const [attack, defense, health, speed, load] = exports.TROOP_BASE_STATS[t], n = tier - 1; return { attack: Math.round(attack * 1.22 ** n), defense: Math.round(defense * 1.22 ** n), health: Math.round(health * 1.22 ** n), speed, load: Math.round(load * 1.12 ** n), power: Math.round(catalog_1.TROOPS[t][4] * 1.26 ** n) }; }
function vipLevel(points) { return exports.VIP_THRESHOLDS.filter(p => p <= points).length; }
// Read-only progression and tool eligibility. The reducer uses the same scope rules.
function vipBenefits(level) {
    const v = {};
    for (const k of ['WHEAT', 'IRON', 'GOLD'])
        v[k] = Math.min(level, 3) * 2;
    if (level >= 4)
        v.BUILD = Math.min(level - 3, 3) * 3;
    if (level >= 7) {
        v.TRAIN = Math.min(level - 6, 3) * 3;
        v.HEAL = Math.min(level - 6, 3) * 2;
    }
    if (level >= 10)
        v.CAMP = Math.min(level - 9, 6) * 2;
    return v;
}
function vipView(s, now) { const level = vipLevel(s.vip.points), next = exports.VIP_THRESHOLDS[level] ?? null; return { level, points: s.vip.points, threshold: exports.VIP_THRESHOLDS[Math.max(0, level - 1)], nextThreshold: next, remainingPoints: next === null ? 0 : Math.max(0, next - s.vip.points), active: s.vip.activeUntilMs > now, activeUntilMs: s.vip.activeUntilMs, benefits: vipBenefits(level), nextBenefits: next === null ? null : vipBenefits(level + 1), supplyAvailable: s.lastSupplyDay !== Math.floor(now / 86400000) }; }
function supportsSpeedup(kind) { return !['EXPLORE', 'ROYAL_JOURNEY', 'CIVIC_DELIVERY', 'BANNER_TRIAL', 'FRONTIER'].includes(kind); }
function speedupMatches(kind, item) { if (!item.startsWith('SPEED_') || !Object.hasOwn(catalog_1.ITEMS, item) || !supportsSpeedup(kind))
    return false; const scope = item.match(/^SPEED_(BUILD|TRAIN|HEAL|RESEARCH|PROMOTE)_/); return !scope || scope[1] === kind || (scope[1] === 'BUILD' && (kind === 'HAZM' || kind === 'LOGISTICS' || kind === 'FORTIFICATION' || kind === 'FORTIFICATION_REPAIR')) || (scope[1] === 'HEAL' && kind === 'HEAL_GROUP') || (scope[1] === 'RESEARCH' && kind === 'ACADEMY'); }
function speedupOptions(s, now) { return Object.fromEntries(s.jobs.filter(j => j.endsAtMs > now && supportsSpeedup(j.kind)).map(j => [j.id, Object.keys(catalog_1.ITEMS).filter(k => s.inventory[k] > 0 && speedupMatches(j.kind, k)).map(item => ({ item, count: s.inventory[item], durationMs: catalog_1.ITEMS[item], effectiveMs: Math.min(catalog_1.ITEMS[item], j.endsAtMs - now) }))])); }
function heroStats(s, id, includeEquipment = true) { const h = s.heroes[String(id)]; if (!h?.unlocked)
    return null; const rarity = [1, 1, 1, 1.2, 1.2, 1.2, 1.5, 1.5, 1.35, 1.65][id - 1]; const mult = rarity * (1 + (h.level - 1) * .035) * (1 + (h.stars - 1) * .18); const weaponId = includeEquipment ? (s.equippedHero === id ? s.equippedWeapon : (s.heroLoadouts?.[String(id)] ?? 0)) : 0; const w = weaponId ? s.weapons[String(weaponId)] : null; const weapon = w?.owned ? w.level + (w.refine ?? 0) * 5 : 0; return { specialty: exports.HERO_SPECIALTIES[id - 1], health: Math.round(1000 * mult + weapon * 12), attack: Math.round(100 * mult + weapon * 3), defense: Math.round(80 * mult + weapon * 2), skill: h.skill, weaponId }; }
// Shared read-only progression requirements; reducer uses the same cost and XP helpers.
const heroXpRequired = (level) => Math.round(80 * level ** 1.5);
exports.heroXpRequired = heroXpRequired;
function heroUpgradeCost(id, level) { return { gold: Math.ceil(5000 * level ** 1.8 * catalog_1.HERO_COST_MULT[id - 1]), durationMs: 180000 * level * catalog_1.HERO_TIME_MULT[id - 1] }; }
function weaponUpgradeCost(id, level) { return { iron: Math.ceil(25000 * level ** 1.9 * catalog_1.WEAPON_COST_MULT[id - 1]), gold: Math.ceil(8000 * level ** 1.7 * catalog_1.WEAPON_COST_MULT[id - 1]), durationMs: 90000 * level ** 2 * catalog_1.WEAPON_TIME_MULT[id - 1] }; }
function heroDossiers(s) {
    return Object.fromEntries(Object.entries(s.heroes).map(([key, h]) => {
        const id = Number(key), job = s.jobs.find(j => j.kind === 'HERO' && j.target === key), stats = heroStats(s, id), cost = heroUpgradeCost(id, h.level), gate = (0, characterProgress_1.heroGate)(s, id), levelCap = (0, characterProgress_1.heroLevelCap)(s, id), star = (0, characterProgress_1.starTerms)(s, id), skill = (0, characterProgress_1.skillTerms)(s, id), shards = h.unlocked ? (star?.shards ?? 0) : catalog_1.HERO_SHARDS[id - 1];
        const nextStats = h.unlocked && h.level < 100 ? heroStats({ ...s, heroes: { ...s.heroes, [key]: { ...h, level: h.level + 1 } } }, id) : null;
        return [key, { ...h, rarity: catalog_1.HERO_RARITIES[id - 1], specialty: exports.HERO_SPECIALTIES[id - 1], active: s.equippedHero === id, away: (0, adventures_1.adventureState)(s).active.some(j => j.hero === id) || (0, trials_1.trials)(s).active?.hero === id || (0, frontier_1.frontier)(s).active?.hero === id || s.wildlife?.active?.hero === id || s.landDuty?.hero === id || (0, cityMarch_1.marchBusy)(s, 0, id) || s.rallyDuty?.hero === id, stats, nextStats, job: job ?? null, gate, levelCap, honors: (0, characterProgress_1.heroHonors)(s, id), starRequirement: star, xpRequired: h.level < 100 ? (0, exports.heroXpRequired)(h.level) : 0, shardsRequired: shards, upgrade: h.unlocked && h.level < 100 ? cost : null, skillRequirement: skill, books: s.inventory.HERO_XP_BOOK, canRecruit: !h.unlocked && gate.met && h.shards >= shards, canXp: h.unlocked && h.level < levelCap && !job && s.inventory.HERO_XP_BOOK > 0, canUpgrade: h.unlocked && h.level < levelCap && !job && s.resources.gold >= cost.gold, canStar: h.unlocked && !!star?.met, canSkill: h.unlocked && !!skill?.met }];
    }));
}
function weaponDossiers(s) {
    return Object.fromEntries(Object.entries(s.weapons).map(([key, w]) => {
        const id = Number(key), refine = w.refine ?? 0, job = s.jobs.find(j => j.kind === 'WEAPON' && j.target === key), cost = weaponUpgradeCost(id, w.level), assigned = Object.keys(s.heroes).find(h => heroStats(s, Number(h))?.weaponId === id), gate = (0, characterProgress_1.gearGate)(s, id), forgeRequired = (0, characterProgress_1.gearForgeMaterials)(id), levelCap = (0, characterProgress_1.gearLevelCap)(s), refineTerms = (0, characterProgress_1.gearRefineTerms)(s, id);
        return [key, { ...w, refine, gate, forgeRequired, levelCap, refineMaterialRequired: refineTerms?.material ?? 0, assignedHero: assigned ? Number(assigned) : 0, active: s.equippedWeapon === id, job: job ?? null, upgrade: w.owned && w.level < 100 ? cost : null, refineRequirement: refineTerms?.level ?? 0, forgeMaterials: s.inventory.FORGE_MATERIAL, refineMaterials: s.inventory.REFINE_MATERIAL, canCraft: !w.owned && gate.met && s.inventory.FORGE_MATERIAL >= forgeRequired, canUpgrade: w.owned && w.level < levelCap && !job && s.resources.iron >= cost.iron && s.resources.gold >= cost.gold, canRefine: w.owned && !job && !!refineTerms?.met }];
    }));
}
function modifiers(s, now) {
    const sources = [];
    const add = (source, property, value) => { if (value > 0)
        sources.push({ source, property, value }); };
    const skin = [0, ...(0, decoration_1.skinValues)(s, s.activeSkin).bonus];
    add('SKIN', 'BUILD', skin[1]);
    add('SKIN', 'WHEAT', skin[2]);
    add('SKIN', 'IRON', skin[3]);
    add('SKIN', 'GOLD', skin[4]);
    add('SKIN', 'HEAL', skin[5]);
    add('SKIN', 'CAVALRY', skin[6]);
    for (const k of ['WHEAT', 'IRON', 'GOLD']) {
        add('RESEARCH', k, s.research.ECONOMY * 2);
        add('COMMANDER', k, s.commander.skills.ECONOMY);
    }
    add('RESEARCH', 'BUILD', s.research.CONSTRUCTION * 2);
    add('COMMANDER', 'BUILD', s.commander.skills.CONSTRUCTION);
    add('RESEARCH', 'TRAIN', s.research.TRAINING * 2);
    add('COMMANDER', 'TRAIN', s.commander.skills.TRAINING);
    add('RESEARCH', 'CAMP', s.research.TRAINING);
    const h = heroStats(s, s.equippedHero);
    if (h) {
        const v = Math.floor(s.heroes[String(s.equippedHero)].level / 5) + s.heroes[String(s.equippedHero)].stars * 2 + h.skill * 2;
        if (h.specialty === 'ECONOMY') {
            for (const k of ['WHEAT', 'IRON', 'GOLD'])
                add('HERO', k, v);
        }
        else
            add('HERO', { CONSTRUCTION: 'BUILD', TRAINING: 'TRAIN' }[h.specialty] ?? h.specialty, v);
        const w = s.weapons[String(s.equippedWeapon)];
        if (w?.owned) {
            const prop = ['INFANTRY', 'CAVALRY', 'INFANTRY', 'ARCHER'][s.equippedWeapon - 1];
            add('WEAPON', prop, Math.ceil(w.level / 2) + (w.refine ?? 0) * 2);
        }
    }
    if (s.vip.activeUntilMs > now) {
        for (const [k, v] of Object.entries(vipBenefits(vipLevel(s.vip.points))))
            add('VIP', k, v);
    }
    for (const key of Object.keys(academy_1.ACADEMY)) {
        const d = academy_1.ACADEMY[key];
        add('ACADEMY:' + key, d.property, (0, academy_1.studyLevel)(s, key) * d.bonus);
    }
    for (const key of Object.keys(heritage_1.HERITAGE)) {
        const d = heritage_1.HERITAGE[key];
        if (d.property !== 'STORAGE' && d.property !== 'TRADE')
            add('HERITAGE:' + key, d.property, (0, heritage_1.heritageLevel)(s, key) * d.bonus);
    }
    for (const [b, p] of Object.entries({ CASTLE: 'BUILD', FARM_1: 'WHEAT', MINE_1: 'IRON', GOLD_1: 'GOLD', ROYAL_CAMP: 'CAMP', HOSPITAL: 'HEAL', BARRACKS_1: 'TRAIN', BARRACKS_2: 'TRAIN', ARCHERY_RANGE: 'TRAIN' })) {
        add('HAZM:' + b, p, (0, realm_1.hazmLevel)(s, b) * 2);
    }
    for (const p of (0, provinces_1.provinceBonuses)(s))
        add(p.source, p.property, p.value);
    const totals = { BUILD: 0, TRAIN: 0, HEAL: 0, RESEARCH: 0, WHEAT: 0, IRON: 0, GOLD: 0, CAMP: 0, INFANTRY: 0, CAVALRY: 0, ARCHER: 0 };
    for (const x of sources)
        totals[x.property] = Math.min(100, totals[x.property] + x.value);
    return { sources, totals };
}
function camp(s, now) { const n = s.buildings.ROYAL_CAMP - 1; const capacity = Math.floor((1000 + 500 * n + 100 * n * n) * (100 + modifiers(s, now).totals.CAMP) / 100); let occupied = (0, adventures_1.awayCount)(s) + (0, trials_1.trialAway)(s) + (0, frontier_1.frontierAway)(s) + (0, wildlife_1.wildlifeAway)(s) + (0, landContests_1.dutyAway)(s) + (0, cityMarch_1.marchAway)(s) + (0, rallies_1.rallyAway)(s) + (0, reinforcements_1.supportAway)(s) + (0, garrison_1.stationedCount)(s), reserved = 0; for (const t of Object.values(s.troops))
    occupied += t.available + t.wounded; for (const j of s.jobs) {
    if (j.kind === 'TRAIN')
        reserved += j.amount;
    else if (j.kind === 'HEAL' || j.kind === 'HEAL_GROUP' || j.kind === 'PROMOTE')
        occupied += j.amount;
} return { capacity, occupied, reserved, free: Math.max(0, capacity - occupied - reserved) }; }
const commanderXpRequired = (level) => Math.round(100 * level ** 1.45);
exports.commanderXpRequired = commanderXpRequired;
function commanderProgress(s) {
    const { level, xp } = s.commander, required = level < 100 ? (0, exports.commanderXpRequired)(level) : null;
    return { level, xp, required, percent: required === null ? 100 : Math.min(100, Math.floor(100 * xp / required)) };
}
function derived(s, now) { const m = modifiers(s, now); let troopPower = 0; for (const [key, v] of Object.entries(s.troops)) {
    const [t, tier] = key.split(':');
    troopPower += troopStats(t, Number(tier)).power * (v.available + v.wounded);
} for (const j of s.jobs)
    if (j.kind === 'HEAL_GROUP') {
        for (const [key, n] of Object.entries(j.treatment)) {
            const [t, tier] = key.split(':');
            troopPower += troopStats(t, Number(tier)).power * n;
        }
    }
    else if (j.kind === 'HEAL' || j.kind === 'PROMOTE') {
        const [t, tier] = (j.source ?? j.target).split(':');
        troopPower += troopStats(t, Number(tier)).power * j.amount;
    } for (const j of [...(0, adventures_1.adventureState)(s).active, ...((0, trials_1.trials)(s).active ? [(0, trials_1.trials)(s).active] : []), ...((0, frontier_1.frontier)(s).active ? [(0, frontier_1.frontier)(s).active] : []), ...(s.wildlife?.active ? [s.wildlife.active] : []), ...(s.landDuty ? [s.landDuty] : []), ...(0, cityMarch_1.cityDuties)(s), ...(s.rallyDuty ? [s.rallyDuty] : []), ...(s.supportDuty ? [s.supportDuty] : []), ...(s.standingGarrison ? [s.standingGarrison] : [])])
    for (const [key, n] of Object.entries(j.units)) {
        const [t, tier] = key.split(':');
        troopPower += troopStats(t, Number(tier)).power * n;
    } const components = { buildings: Object.values(s.buildings).reduce((a, l) => a + l * l * 50, 0) + Object.values(s.hazm ?? {}).reduce((a, l) => a + l * 5000, 0) + (0, combatDoctrine_1.fortificationLevel)(s) ** 2 * 90, troops: troopPower, commander: s.commander.level * 100, heroes: Object.keys(s.heroes).reduce((a, k) => { const h = heroStats(s, Number(k), false); return a + (h ? h.attack + h.defense + Math.floor(h.health / 10) : 0); }, 0), equipment: Object.values(s.weapons).reduce((a, w) => a + (w.owned ? w.level * 50 + (w.refine ?? 0) * 100 : 0), 0), research: Object.values(s.research).reduce((a, l) => a + l * 100, 0) + Object.values(s.academy ?? {}).reduce((a, l) => a + l * 150, 0), heritage: Object.values(s.heritage ?? {}).reduce((a, l) => a + l * 200, 0), skins: s.skins.reduce((n, k) => n + (0, decoration_1.skinLevel)(s, k) * 100, 0) }; return { commanderProgress: commanderProgress(s), palaceScoreParts: (0, palaceCampaign_1.palaceScoreParts)(s), frontier: (0, frontier_1.frontierView)(s, now), logistics: (0, logistics_1.logisticsView)(s), provincePersonal: s.sharedRealmPoints === undefined && s.province?.mode !== 'SHARED' && s.home ? (0, provinces_1.provinceView)(s, (0, provinces_1.localProvince)(s), now) : null, daily: (0, daily_1.dailyView)(s.activities ?? (0, activities_1.freshActivities)(), now), trials: (0, trials_1.trialView)(s, now), season: (0, season_1.seasonView)(s, now), royalEvents: (0, occasions_1.occasionView)(s, now), charters: (0, charters_1.charterView)(s), realmProgress: (0, realm_1.realmView)(s, now), caravanFleet: (0, world_1.caravanFleetView)(s), caravans: (0, world_1.caravanOptions)(s.buildings.CASTLE, (0, heritage_1.heritageLevel)(s, 'CARAVANSERAI')), heroDossiers: heroDossiers(s), weaponDossiers: weaponDossiers(s), vipStatus: vipView(s, now), speedupOptions: speedupOptions(s, now), courtRewards: (0, court_1.courtRewards)(s, now), royalTitles: (0, court_1.titleView)(s), heritage: (0, heritage_1.heritageView)(s), heritageStorageBonus: (0, heritage_1.heritageBonus)(s, 'STORAGE'), heritageTradeBonus: (0, heritage_1.heritageBonus)(s, 'TRADE'), storage: { wheat: (0, heritage_1.storageCapacity)(s, s.buildings.FARM_1, 'FARM_1'), iron: (0, heritage_1.storageCapacity)(s, s.buildings.MINE_1, 'MINE_1'), gold: (0, heritage_1.storageCapacity)(s, s.buildings.GOLD_1, 'GOLD_1') }, civic: (0, civic_1.civicView)(s, now), academy: (0, academy_1.academyView)(s), decorations: (0, decoration_1.decorations)(s), adventures: (0, adventures_1.adventureView)(s), royalChapters: (0, royal_1.royalChapters)(s), formations: [1, 2, 3].map(slot => (0, formations_1.formationSummary)(s, slot)), weekly: (0, activities_1.weeklyGoals)(s.activities ?? (0, activities_1.freshActivities)(), now), buildingRequirements: Object.fromEntries(Object.entries(s.buildings).map(([b, l]) => [b, l >= 30 ? null : prerequisites(b, l + 1)])), goals: (0, activities_1.goals)(s.activities ?? (0, activities_1.freshActivities)()), troopCatalog: Object.fromEntries(Object.keys(catalog_1.TROOPS).filter(t => t !== 'SIEGE').map(t => [t, Array.from({ length: 10 }, (_, i) => ({ ...troopStats(t, i + 1), ...(0, realm_1.troopTierView)(s, t, i + 1) }))])), heroStats: Object.fromEntries(Object.keys(s.heroes).map(k => [k, heroStats(s, Number(k))])), camp: camp(s, now), modifiers: m, vipLevel: vipLevel(s.vip.points), vipActive: s.vip.activeUntilMs > now, shieldActive: s.shieldUntilMs > now, power: Object.values(components).reduce((a, v) => a + v, 0), components }; }

},
"./trials":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trialBusy = exports.trialAway = exports.trials = exports.trialStage = exports.TRIALS = void 0;
exports.trialView = trialView;
exports.startTrial = startTrial;
exports.finishTrial = finishTrial;
exports.cancelTrial = cancelTrial;
exports.trialGift = trialGift;
exports.checkTrials = checkTrials;
const landContests_1 = require("./landContests");
const wildlife_1 = require("./wildlife");
// Original abstract banner challenges. Fixed fictional game scores; no randomness or paid entry.
const frontier_1 = require("./frontier");
const formations_1 = require("./formations");
const adventures_1 = require("./adventures");
const strategy_1 = require("./strategy");
const res = (wheat, iron, gold) => ({ wheat, iron, gold });
const stage = (id, castle, realm, units, score, minutes, wheat, iron, gold, item) => ({ id, castle, realm, units, score, durationMs: minutes * 60000, cost: res(wheat, iron, 0), reward: { resources: res(wheat * 2, iron * 2, gold), items: item } });
exports.TRIALS = [
    stage('BANNER_01', 2, 1, 25, 125, 3, 100, 40, 200, { HERO_XP_BOOK: 1 }),
    stage('BANNER_02', 3, 1, 50, 280, 5, 250, 100, 350, { SPEED_TRAIN_15M: 1 }),
    stage('BANNER_03', 5, 2, 100, 550, 10, 500, 250, 650, { FORGE_MATERIAL: 1 }),
    stage('BANNER_04', 7, 3, 180, 1100, 15, 1000, 500, 1200, { HERO_XP_BOOK: 2 }),
    stage('BANNER_05', 9, 5, 300, 2200, 25, 1800, 900, 2200, { REFINE_MATERIAL: 1 }),
    stage('BANNER_06', 12, 7, 500, 4300, 40, 3000, 1600, 3500, { DEVELOPMENT_MEDAL: 1 }),
    stage('BANNER_07', 15, 10, 800, 7800, 60, 5500, 3000, 6000, { FORGE_MATERIAL: 2 }),
    stage('BANNER_08', 17, 12, 1100, 12000, 90, 8500, 5000, 10000, { REFINE_MATERIAL: 2 }),
    stage('BANNER_09', 20, 15, 1500, 18000, 120, 14000, 8000, 16000, { DEVELOPMENT_MEDAL: 2 }),
    stage('BANNER_10', 23, 20, 2000, 27000, 180, 22000, 13000, 25000, { HERO_XP_BOOK: 6 }),
    stage('BANNER_11', 26, 25, 2600, 39000, 240, 34000, 20000, 40000, { DEVELOPMENT_MEDAL: 3 }),
    stage('BANNER_12', 30, 30, 3400, 55000, 360, 50000, 30000, 60000, { DEVELOPMENT_MEDAL: 4, REFINE_MATERIAL: 4 }),
];
const trialStage = (id) => exports.TRIALS.find(s => s.id === id);
exports.trialStage = trialStage;
const RETRY_MS = 300000, HISTORY_LIMIT = 24;
const trials = (s) => s.trials ?? { earned: {}, history: [], retryAtMs: 0 };
exports.trials = trials;
const mutable = (s) => s.trials ?? (s.trials = (0, exports.trials)(s));
const trialAway = (s) => Object.values((0, exports.trials)(s).active?.units ?? {}).reduce((a, b) => a + b, 0);
exports.trialAway = trialAway;
const trialBusy = (s, slot, hero) => { const a = (0, exports.trials)(s).active; return !!a && (a.slot === slot || (hero > 0 && a.hero === hero)); };
exports.trialBusy = trialBusy;
const sum = (u) => Object.values(u).reduce((a, b) => a + b, 0);
const unitPower = (u) => Object.entries(u).reduce((p, [key, n]) => { const [t, tier] = key.split(':'); return p + (0, strategy_1.troopStats)(t, Number(tier)).power * n; }, 0);
const variety = (u) => Math.max(0, new Set(Object.keys(u).map(k => k.split(':')[0])).size - 1) * 5;
const scoreWith = (u, heroPower) => { const p = unitPower(u), v = variety(u); return { unitPower: p, heroPower, variety: v, score: Math.floor(p * (100 + v) / 100) + heroPower }; };
function terms(s, slot) { const f = (0, formations_1.getFormation)(s, slot), h = (0, strategy_1.heroStats)(s, f.hero); return scoreWith(f.units, h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0); }
function previousClaimed(s, stage) { const i = exports.TRIALS.indexOf(stage); return i === 0 || (0, exports.trials)(s).earned[exports.TRIALS[i - 1].id]?.claimed === true; }
const realm_1 = require("./realm");
function need(ok, reason) { if (!ok)
    throw Error(reason); }
function choices(s, stage, slot, now) {
    const state = (0, exports.trials)(s), f = (0, formations_1.formationSummary)(s, slot), t = terms(s, slot), blockers = [];
    if (s.buildings.CASTLE < stage.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if ((0, realm_1.realmLevelForState)(s) < stage.realm)
        blockers.push('REALM_LEVEL_REQUIRED');
    if (!previousClaimed(s, stage))
        blockers.push('TRIAL_PREVIOUS_REQUIRED');
    if (state.earned[stage.id])
        blockers.push('TRIAL_COMPLETE');
    if (state.active)
        blockers.push('TRIAL_ACTIVE');
    if (now < state.retryAtMs)
        blockers.push('TRIAL_COOLDOWN');
    if (!f.ready || !f.hero || f.count < stage.units)
        blockers.push('FORMATION_NOT_READY');
    if (((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || (0, frontier_1.frontierBusy)(s, slot, f.hero) || (0, wildlife_1.wildlifeBusy)(s, slot, f.hero) || (0, landContests_1.dutyBusy)(s, slot, f.hero)))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => stage.cost[k] > s.resources[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { slot, count: f.count, hero: f.hero, ...t, expected: t.score >= stage.score ? 'SUCCESS' : 'RETRY', eligible: blockers.length === 0, blockers };
}
function trialView(s, now) {
    const a = (0, exports.trials)(s);
    return { active: a.active ?? null, history: a.history, completed: Object.keys(a.earned).length, unclaimed: Object.values(a.earned).filter(r => !r.claimed).length, retryAtMs: a.retryAtMs,
        stages: exports.TRIALS.map(st => ({ ...st, previous: previousClaimed(s, st), earned: a.earned[st.id] ?? null, formations: [1, 2, 3].map(slot => choices(s, st, slot, now)) })) };
}
function startTrial(s, stageId, slot, id, now) {
    const st = (0, exports.trialStage)(stageId);
    need(st, 'INVALID_TRIAL');
    const q = choices(s, st, slot, now);
    need(q.eligible, q.blockers[0] ?? 'TRIAL_NOT_READY');
    const f = (0, formations_1.getFormation)(s, slot), u = { ...f.units };
    for (const [k, n] of Object.entries(u)) {
        need(s.troops[k]?.available >= n, 'FORMATION_NOT_READY');
        s.troops[k].available -= n;
    }
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= st.cost[k];
    const active = { id, stage: st.id, slot, hero: f.hero, units: u, terms: terms(s, slot), startsAtMs: now, endsAtMs: now + st.durationMs };
    // Score is frozen. It uses the original formation counts, not availability after reservation.
    mutable(s).active = active;
    return { id, kind: 'BANNER_TRIAL', target: st.id, amount: 1, startsAtMs: now, endsAtMs: active.endsAtMs, ruleset: s.ruleset, cost: { ...st.cost } };
}
function release(s, a, percent) {
    let wounded = 0;
    for (const [key, n] of Object.entries(a.units)) {
        const w = Math.floor(n * percent / 100), stack = s.troops[key] ?? (s.troops[key] = { available: 0, wounded: 0 });
        stack.available += n - w;
        stack.wounded += w;
        wounded += w;
    }
    return wounded;
}
function log(s, result) { s.history = [...s.history, result].slice(-HISTORY_LIMIT); }
function finishTrial(s, j) {
    const state = mutable(s), a = state.active, st = (0, exports.trialStage)(j.target);
    need(a && st && a.id === j.id && a.stage === st.id && !state.earned[st.id], 'TRIAL_INTEGRITY');
    const success = a.terms.score >= st.score, wounded = release(s, a, success ? 5 : 15);
    const result = { id: a.id, stage: a.stage, score: a.terms.score, atMs: j.endsAtMs, status: success ? 'SUCCESS' : 'RETRY', wounded };
    if (success) {
        state.earned[st.id] = { id: a.id, score: a.terms.score, atMs: j.endsAtMs, wounded, claimed: false };
        state.retryAtMs = 0;
    }
    else
        state.retryAtMs = j.endsAtMs + RETRY_MS;
    log(state, result);
    delete state.active;
    return success;
}
function cancelTrial(s, id, now) {
    const state = mutable(s), a = state.active;
    need(a && a.id === id && now < a.endsAtMs, 'TRIAL_NOT_ACTIVE');
    release(s, a, 0);
    log(state, { id: a.id, stage: a.stage, score: a.terms.score, atMs: now, status: 'CANCELLED', wounded: 0 });
    state.retryAtMs = now + RETRY_MS;
    delete state.active;
}
function trialGift(s, id) {
    const st = (0, exports.trialStage)(id), a = mutable(s).earned[id];
    need(st && a && !a.claimed, 'TRIAL_REWARD_UNAVAILABLE');
    a.claimed = true;
    return structuredClone(st.reward);
}
const int = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const map = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const check = (ok) => { if (!ok)
    throw Error('TRIAL_INTEGRITY'); };
const validId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128;
function checkTrials(s) {
    const a = s.trials, jobs = s.jobs.filter(j => j.kind === 'BANNER_TRIAL');
    if (a === undefined) {
        check(jobs.length === 0 && (s.activities?.counts.trial ?? 0) === 0);
        return;
    }
    need(map(a) && map(a.earned) && Array.isArray(a.history) && a.history.length <= HISTORY_LIMIT && int(a.retryAtMs), 'TRIAL_INTEGRITY');
    const ids = new Set();
    let previous = true;
    for (const st of exports.TRIALS) {
        const r = a.earned[st.id];
        if (r === undefined) {
            previous = false;
            continue;
        }
        need(previous && map(r) && validId(r.id) && !ids.has(r.id) && int(r.score, st.score) && int(r.atMs) && int(r.wounded, 0, 500) && typeof r.claimed === 'boolean', 'TRIAL_INTEGRITY');
        ids.add(r.id);
        previous = r.claimed;
    }
    check(Object.keys(a.earned).every(id => !!(0, exports.trialStage)(id)) && (s.activities?.counts.trial ?? 0) === Object.keys(a.earned).length);
    const logIds = new Set();
    let last = 0;
    for (const r of a.history) {
        need(map(r) && validId(r.id) && !logIds.has(r.id) && int(r.atMs, last) && int(r.score) && int(r.wounded, 0, 1500) && ['SUCCESS', 'RETRY', 'CANCELLED'].includes(r.status), 'TRIAL_INTEGRITY');
        const st = (0, exports.trialStage)(r.stage);
        need(st, 'TRIAL_INTEGRITY');
        if (r.status === 'SUCCESS') {
            const earned = a.earned[r.stage];
            check(earned && earned.id === r.id && earned.atMs === r.atMs && earned.score === r.score && earned.wounded === r.wounded);
        }
        else {
            check(!ids.has(r.id));
            if (r.status === 'RETRY')
                check(r.score < st.score);
            else
                check(r.wounded === 0);
        }
        logIds.add(r.id);
        last = r.atMs;
    }
    if (a.active === undefined) {
        check(jobs.length === 0);
        return;
    }
    const r = a.active;
    need(map(r), 'TRIAL_INTEGRITY');
    const st = (0, exports.trialStage)(r.stage);
    need(st && validId(r.id) && !ids.has(r.id) && !logIds.has(r.id) && !a.earned[r.stage] && previousClaimed(s, st) && int(r.slot, 1, 3) && int(r.hero, 1, 10) && s.heroes[String(r.hero)].unlocked && map(r.units) && map(r.terms) && int(r.startsAtMs) && int(r.endsAtMs) && r.endsAtMs === r.startsAtMs + st.durationMs, 'TRIAL_INTEGRITY');
    for (const [k, n] of Object.entries(r.units))
        check(/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) && int(n, 1, 10000));
    check(sum(r.units) >= st.units && sum(r.units) <= (0, formations_1.formationCapacity)(s));
    check(int(r.terms.heroPower, 0, 2000));
    const score = scoreWith(r.units, r.terms.heroPower);
    check(score.score === r.terms.score && score.unitPower === r.terms.unitPower && score.variety === r.terms.variety);
    check(!(0, adventures_1.adventureState)(s).active.some(j => j.slot === r.slot || j.hero === r.hero));
    const j = jobs[0];
    check(jobs.length === 1 && j.id === r.id && j.target === r.stage && j.amount === 1 && j.startsAtMs === r.startsAtMs && j.endsAtMs === r.endsAtMs && ['wheat', 'iron', 'gold'].every(k => j.cost[k] === st.cost[k]));
}

},
"./warLoot":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WAR_LOOT_RULES = void 0;
exports.treasuryProtection = treasuryProtection;
exports.protectionView = protectionView;
exports.lootCapacity = lootCapacity;
exports.checkLootResources = checkLootResources;
exports.checkLootReceipt = checkLootReceipt;
exports.checkLootDuty = checkLootDuty;
exports.emptyLoot = emptyLoot;
exports.settleLoot = settleLoot;
const engine_1 = require("./engine");
const heritage_1 = require("./heritage");
const strategy_1 = require("./strategy");
exports.WAR_LOOT_RULES = { version: 1, exposedPercent: 10, maxBalance: 1_000_000_000_000, maxCargo: 5_000_000 };
const keys = ['wheat', 'iron', 'gold'];
const buildings = ['FARM_1', 'MINE_1', 'GOLD_1'];
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
const sum = (r) => keys.reduce((n, k) => n + r[k], 0);
const int = (n, min, max) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
function treasuryProtection(s) {
    return Object.fromEntries(keys.map((k, i) => [k, (0, heritage_1.storageCapacity)(s, s.buildings[buildings[i]], buildings[i])]));
}
function protectionView(s) {
    const limits = treasuryProtection(s), protectedBalance = zero(), exposed = zero();
    for (const k of keys) {
        protectedBalance[k] = Math.min(s.resources[k], limits[k]);
        exposed[k] = s.resources[k] - protectedBalance[k];
    }
    return { limits, protected: protectedBalance, exposed, exposedPercent: exports.WAR_LOOT_RULES.exposedPercent };
}
function lootCapacity(units, wounded) {
    const n = Object.entries(units).reduce((a, [key, n]) => { const [t, l] = key.split(':'); return a + (n - (wounded[key] ?? 0)) * (0, strategy_1.troopStats)(t, Number(l)).load; }, 0);
    if (!int(n, 0, exports.WAR_LOOT_RULES.maxCargo))
        throw Error('WAR_LOOT_INTEGRITY');
    return n;
}
function checkLootResources(r) {
    const x = r;
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== 3 || keys.some(k => !int(x[k], 0, exports.WAR_LOOT_RULES.maxBalance)))
        throw Error('WAR_LOOT_INTEGRITY');
    return x;
}
function checkLootReceipt(r, canTransfer, expectedCapacity) {
    const x = r;
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).length !== 2 || !int(x.capacity, 0, exports.WAR_LOOT_RULES.maxCargo) || !canTransfer && x.capacity !== 0 || expectedCapacity !== undefined && x.capacity !== expectedCapacity)
        throw Error('WAR_LOOT_INTEGRITY');
    const res = checkLootResources(x.resources);
    if (sum(res) > x.capacity || !canTransfer && sum(res) !== 0)
        throw Error('WAR_LOOT_INTEGRITY');
}
function checkLootDuty(d) {
    if (d.lootVersion === undefined) {
        if (d.lootProtection !== undefined)
            throw Error('WAR_LOOT_INTEGRITY');
        return;
    }
    if (d.lootVersion !== 1)
        throw Error('WAR_LOOT_INTEGRITY');
    if (d.role === 'DEFENDER') {
        checkLootResources(d.lootProtection);
        if (keys.some(k => d.lootProtection[k] > 1_000_000))
            throw Error('WAR_LOOT_INTEGRITY');
    }
    else if (d.lootProtection !== undefined)
        throw Error('WAR_LOOT_INTEGRITY');
}
function emptyLoot() { return { capacity: 0, resources: zero() }; }
// Integer largest-remainder apportioning with recipient caps; products bounded by 5e6².
function apportion(total, caps) {
    const cap = caps.reduce((a, b) => a + b, 0), n = Math.min(total, cap);
    if (!cap)
        return caps.map(() => 0);
    const out = caps.map(x => Math.floor(n * x / cap));
    let left = n - out.reduce((a, b) => a + b, 0);
    const order = caps.map((c, i) => ({ i, rem: (n * c) % cap })).sort((a, b) => b.rem - a.rem || a.i - b.i);
    for (const { i } of order)
        if (left && out[i] < caps[i]) {
            out[i]++;
            left--;
        }
    if (left)
        throw Error('WAR_LOOT_INTEGRITY');
    return out;
}
/** Commit in same trusted transaction as battle. No client or pending production is used.
 * Limit by unprotected resources, surviving fictional cargo and receiving balance headroom.
 * Resource and member distributions deterministic; transfer at confirmed settlement (not on phone/return). */
function settleLoot(defender, protection, participants, battleId, now, win) {
    checkLootResources(protection);
    const ordered = [...participants].sort((a, b) => a.id.localeCompare(b.id)), receipts = new Map();
    if (!ordered.length || ordered.length > 5 || new Set(ordered.map(p => p.id)).size !== ordered.length || ordered.some(p => p.state === defender) || new Set(ordered.map(p => p.state)).size !== ordered.length)
        throw Error('WAR_LOOT_INTEGRITY');
    for (const p of ordered)
        receipts.set(p.id, { capacity: win ? lootCapacity(p.units, p.wounded) : 0, resources: zero() });
    const capacity = ordered.reduce((n, p) => n + receipts.get(p.id).capacity, 0), loss = { capacity, resources: zero() };
    if (!win)
        return { receipts, loss };
    if (capacity > exports.WAR_LOOT_RULES.maxCargo)
        throw Error('WAR_LOOT_INTEGRITY');
    const before = { ...defender.resources }, balances = ordered.map(p => ({ ...p.state.resources })), remaining = ordered.map(p => receipts.get(p.id).capacity);
    const exposure = keys.map(k => Math.min(capacity, Math.floor(Math.max(0, before[k] - protection[k]) * exports.WAR_LOOT_RULES.exposedPercent / 100)));
    const budgets = apportion(capacity, exposure);
    for (const [idx, k] of keys.entries()) {
        const allocations = apportion(budgets[idx], ordered.map((p, i) => Math.min(remaining[i], exports.WAR_LOOT_RULES.maxBalance - p.state.resources[k])));
        for (const [i, p] of ordered.entries()) {
            const n = allocations[i];
            p.state.resources[k] += n;
            remaining[i] -= n;
            receipts.get(p.id).resources[k] = n;
            loss.resources[k] += n;
        }
        defender.resources[k] -= loss.resources[k];
    }
    for (const [i, p] of ordered.entries()) {
        checkLootReceipt(receipts.get(p.id), true);
        (0, engine_1.recordTreasury)(p.state, balances[i], 'war:' + battleId, 'WAR_LOOT_GAIN', battleId, Math.max(now, p.state.production.atMs));
    }
    checkLootReceipt(loss, true);
    (0, engine_1.recordTreasury)(defender, before, 'war:' + battleId, 'WAR_LOOT_LOSS', battleId, Math.max(now, defender.production.atMs));
    return { receipts, loss };
}

},
"./warProperties":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.corpsTerms = corpsTerms;
exports.warCorpsView = warCorpsView;
exports.scoreBreakdown = scoreBreakdown;
const combatDoctrine_1 = require("./combatDoctrine");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
function corpsTerms(s, slot, now, units = (0, formations_1.getFormation)(s, slot).units, hero = (0, formations_1.getFormation)(s, slot).hero) {
    const h = (0, strategy_1.heroStats)(s, hero), weapon = h?.weaponId ?? 0;
    // The city's selected hero may not be the commander of this corps. Never copy its weapon by accident.
    const context = { ...s, equippedHero: hero, equippedWeapon: weapon };
    const m = (0, strategy_1.modifiers)(context, now), rows = Object.entries(units).sort(([a], [b]) => a.localeCompare(b)).map(([key, count]) => {
        const [type, level] = key.split(':'), t = type, stats = (0, strategy_1.troopStats)(t, Number(level)), bonus = m.totals[t] ?? 0;
        const attack = Math.floor(count * stats.attack * (100 + bonus) / 100), defense = Math.floor(count * stats.defense * (100 + bonus) / 100), health = Math.floor(count * stats.health * (100 + bonus) / 100);
        return { key, count, type, tier: Number(level), base: stats, bonus, attack, defense, health, load: count * stats.load, speed: stats.speed };
    });
    const total = rows.reduce((n, r) => ({ count: n.count + r.count, attack: n.attack + r.attack, defense: n.defense + r.defense, health: n.health + r.health, load: n.load + r.load, speed: Math.min(n.speed, r.speed) }), { count: 0, attack: 0, defense: 0, health: 0, load: 0, speed: 1000 });
    const heroAttack = h ? h.attack + Math.floor(h.health / 10) + h.skill * 25 : 0, heroDefense = h ? h.defense + Math.floor(h.health / 10) + h.skill * 25 : 0;
    const baseWalls = s.buildings.CASTLE * 60 + s.buildings.ROYAL_CAMP * 20;
    const doctrine = (0, combatDoctrine_1.doctrineTerms)((0, combatDoctrine_1.doctrineOf)(s, slot), rows), attackBase = total.attack + Math.floor(total.health / 10) + heroAttack, defenseBase = total.defense + Math.floor(total.health / 10) + heroDefense;
    const fieldDefenseScore = defenseBase + doctrine.defenseBonus;
    const fortification = (0, combatDoctrine_1.fortificationTerms)((0, combatDoctrine_1.fortificationLevel)(s), baseWalls, fieldDefenseScore, (0, combatDoctrine_1.fortificationCondition)(s));
    const walls = baseWalls + fortification.wallBonus;
    return { slot, hero, weapon, heroStats: h, capacity: (0, formations_1.formationCapacity)(s), rows, ...total, speed: rows.length ? total.speed : 0, attackScore: attackBase + doctrine.attackBonus, defenseScore: fieldDefenseScore + walls + fortification.garrisonBonus, attackBase, defenseBase, fieldDefenseScore, baseWalls, walls, doctrine, fortification, propertySources: m.sources.filter(x => ['INFANTRY', 'CAVALRY', 'ARCHER'].includes(x.property)), propertyTotals: { INFANTRY: m.totals.INFANTRY, CAVALRY: m.totals.CAVALRY, ARCHER: m.totals.ARCHER } };
}
function warCorpsView(s, now) {
    return { doctrines: (0, combatDoctrine_1.doctrineCatalog)(), fortification: (0, combatDoctrine_1.fortificationQuote)(s), presetSlots: 3, capacity: (0, formations_1.formationCapacity)(s), capacitySources: { base: 200, castle: s.buildings.CASTLE * 100, commander: s.commander.level * 20, research: s.research.TRAINING * 50 }, corps: [1, 2, 3].map(slot => ({ ...corpsTerms(s, slot, now), ready: (0, formations_1.formationSummary)(s, slot).ready, doctrineLocked: (0, combatDoctrine_1.doctrineBusy)(s, slot) })) };
}
// Persist this arithmetic at dispatch. Later hero, research and fortification changes cannot rewrite a battle.
function scoreBreakdown(t, mode) {
    const defending = mode === 'CITY_DEFENSE' || mode === 'RALLY_DEFENSE', attack = mode === 'ATTACK', scalePercent = mode === 'SUPPORT' ? 80 : mode === 'RALLY_DEFENSE' ? 160 : 100;
    const base = attack ? t.attackBase : t.defenseBase, doctrineBonus = attack ? t.doctrine.attackBonus : t.doctrine.defenseBonus;
    const walls = defending ? t.baseWalls : 0, fortificationLevel = defending ? t.fortification.level : 0, fortificationBonus = defending ? t.fortification.wallBonus + t.fortification.garrisonBonus : 0;
    return { mode, doctrine: t.doctrine.doctrine, base, doctrineBonus, walls, fortificationLevel, ...(defending ? { fortificationCondition: t.fortification.condition } : {}), fortificationBonus, scalePercent, score: Math.max(mode === 'SUPPORT' ? 1 : 0, Math.floor((base + doctrineBonus + walls + fortificationBonus) * scalePercent / 100)) };
}

},
"./wildlife":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wildlifeAway = exports.emptyLease = void 0;
exports.checkWildLease = checkWildLease;
exports.wildPhase = wildPhase;
exports.wildView = wildView;
exports.wildlife = wildlife;
exports.wildlifeBusy = wildlifeBusy;
exports.wildlifeQuote = wildlifeQuote;
exports.launchWild = launchWild;
exports.expireWild = expireWild;
exports.resolveWild = resolveWild;
exports.recordWildReward = recordWildReward;
exports.checkWildState = checkWildState;
const landContests_1 = require("./landContests");
const kingdoms_1 = require("./kingdoms");
const world_1 = require("./world");
const wildlifeMap_1 = require("./wildlifeMap");
const formations_1 = require("./formations");
const strategy_1 = require("./strategy");
const adventures_1 = require("./adventures");
const trials_1 = require("./trials");
const frontier_1 = require("./frontier");
const alliance_1 = require("./alliance");
const fail = (why) => { throw Error('WILD_' + why); };
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const map = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => map(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const op = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(x) && !/^__.*__$/.test(x);
const sum = (u) => Object.values(u).reduce((a, b) => a + b, 0);
function unitPower(u) { return Object.entries(u).reduce((a, [k, n]) => { const [t, l] = k.split(':'); return a + (0, strategy_1.troopStats)(t, Number(l)).power * n; }, 0); }
const emptyLease = () => ({ revision: 0, owner: null, operation: null, readyAtMs: 0, expiresAtMs: 0, respawnAtMs: 0 });
exports.emptyLease = emptyLease;
function checkWildLease(raw, p) {
    if (!(0, wildlifeMap_1.wildTier)(p))
        return fail('INTEGRITY');
    if (raw === undefined)
        return (0, exports.emptyLease)();
    const l = raw;
    if (!exact(l, ['revision', 'owner', 'operation', 'readyAtMs', 'expiresAtMs', 'respawnAtMs', ...(l?.autoVersion === 1 ? ['autoVersion'] : [])]) || ![l.revision, l.readyAtMs, l.expiresAtMs, l.respawnAtMs].every(v => int(v)) ||
        (l.owner === null ? l.autoVersion !== undefined || l.operation !== null || l.readyAtMs !== 0 || l.expiresAtMs !== 0 : !(0, alliance_1.validId)(l.owner) || !op(l.operation) || l.readyAtMs === 0 || l.expiresAtMs !== l.readyAtMs + wildlifeMap_1.WILD_GRACE_MS || l.respawnAtMs !== 0) || l.revision === 0 && (l.owner !== null || l.respawnAtMs !== 0))
        return fail('INTEGRITY');
    return l;
}
function wildPhase(l, now) { return l.owner !== null && (l.autoVersion === 1 || now < l.expiresAtMs) ? 'ENGAGED' : now < l.respawnAtMs ? 'RESPAWNING' : 'AVAILABLE'; }
function wildView(p, l, now, owner) { const a = (0, wildlifeMap_1.wildAnchorAt)(p.x, p.y); return { ...a, revision: l.revision, phase: wildPhase(l, now), nextAtMs: wildPhase(l, now) === 'ENGAGED' ? (l.autoVersion === 1 ? l.readyAtMs : l.expiresAtMs) : wildPhase(l, now) === 'RESPAWNING' ? l.respawnAtMs : null, mine: l.owner === owner && (l.autoVersion === 1 || now < l.expiresAtMs), automatic: l.autoVersion === 1 }; }
function wildlife(s, now = 0) { return s.wildlife ?? { day: Math.floor(now / 86400000), attempts: 0, completed: 0, history: [] }; }
const wildlifeAway = (s) => sum(s.wildlife?.active?.units ?? {});
exports.wildlifeAway = wildlifeAway;
function wildlifeBusy(s, slot, hero) { const a = s.wildlife?.active; return !!a && (a.slot === slot || hero > 0 && a.hero === hero); }
function wildlifeQuote(s, p, l, now, slot, occupied) {
    const d = (0, wildlifeMap_1.wildTier)(p);
    if (!d)
        return fail('INVALID_SITE');
    const a = wildlife(s, now), f = (0, formations_1.formationSummary)(s, slot), h = (0, strategy_1.heroStats)(s, f.hero), heroPower = h ? Math.floor((h.attack + h.defense + h.health / 10) / 5) + h.skill * 5 : 0;
    const score = f.power + heroPower, blockers = [];
    if (occupied)
        blockers.push('WILD_SITE_OCCUPIED');
    if (wildPhase(l, now) !== 'AVAILABLE')
        blockers.push('WILD_NOT_AVAILABLE');
    if (!s.home || (0, world_1.distance)(s.home, p) > wildlifeMap_1.WILD_RANGE)
        blockers.push('WILD_RANGE');
    if (s.buildings.CASTLE < d.castle)
        blockers.push('CASTLE_LEVEL_REQUIRED');
    if (a.active)
        blockers.push('WILD_ACTIVE');
    if (a.day === Math.floor(now / 86400000) && a.attempts >= wildlifeMap_1.WILD_LIMIT)
        blockers.push('WILD_DAILY_LIMIT');
    if (!f.ready || !f.hero || f.count < d.units || score < d.score)
        blockers.push('FORMATION_NOT_READY');
    if ((0, adventures_1.adventureState)(s).active.some(j => j.slot === slot || j.hero === f.hero) || (0, trials_1.trials)(s).active?.slot === slot || (0, trials_1.trials)(s).active?.hero === f.hero || (0, frontier_1.frontier)(s).active?.slot === slot || (0, frontier_1.frontier)(s).active?.hero === f.hero || (0, landContests_1.dutyBusy)(s, slot, f.hero))
        blockers.push('FORMATION_OR_HERO_AWAY');
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < d.cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    const durationMs = d.workMs + Math.max(1, s.home ? (0, world_1.distance)(s.home, p) : wildlifeMap_1.WILD_RANGE) * 20000;
    return { slot, hero: f.hero, score, heroPower, count: f.count, requiredScore: d.score, requiredUnits: d.units, cost: d.cost, reward: d.reward, durationMs, eligible: blockers.length === 0, blockers };
}
function launchWild(s, p, l, owner, id, slot, now, occupied, automatic = false) {
    const q = wildlifeQuote(s, p, l, now, slot, occupied);
    if (!q.eligible)
        throw Error(q.blockers[0]);
    const f = (0, formations_1.getFormation)(s, slot), units = { ...f.units }, a = wildlife(s, now), day = Math.floor(now / 86400000);
    for (const [k, n] of Object.entries(units))
        s.troops[k].available -= n;
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    const active = { ...p, id, realm: s.home.realm, slot, hero: f.hero, units, score: q.score, heroPower: q.heroPower, level: (0, wildlifeMap_1.wildTier)(p).level, startedAtMs: now, readyAtMs: now + q.durationMs, expiresAtMs: now + q.durationMs + wildlifeMap_1.WILD_GRACE_MS, spawnRevision: l.revision + 1, ...(automatic ? { autoVersion: 1 } : {}) };
    s.wildlife = { ...a, day, attempts: (a.day === day ? a.attempts : 0) + 1, active };
    const lease = { revision: active.spawnRevision, owner, operation: id, readyAtMs: active.readyAtMs, expiresAtMs: active.expiresAtMs, respawnAtMs: 0, ...(automatic ? { autoVersion: 1 } : {}) };
    return { lease, active };
}
function release(s, status, now) {
    const a = s.wildlife, t = a.active;
    for (const [key, n] of Object.entries(t.units))
        s.troops[key].available += n;
    a.history = [...a.history, { x: t.x, y: t.y, realm: t.realm, id: t.id, level: t.level, atMs: now, status }].slice(-24);
    if (status === 'COMPLETE')
        a.completed++;
    delete a.active;
}
function expireWild(s, now) { if (s.wildlife?.active && s.wildlife.active.autoVersion !== 1 && now >= s.wildlife.active.expiresAtMs) {
    release(s, 'EXPIRED', s.wildlife.active.expiresAtMs);
    return true;
} return false; }
function resolveWild(s, p, l, owner, jobId, now, cancel) {
    const t = s.wildlife?.active;
    if (!t || t.id !== jobId || t.x !== p.x || t.y !== p.y || t.realm !== s.home?.realm)
        return fail('NO_ACTIVE');
    const owns = l.owner === owner && l.operation === t.id && l.revision === t.spawnRevision && l.readyAtMs === t.readyAtMs && l.expiresAtMs === t.expiresAtMs && l.autoVersion === t.autoVersion;
    if (t.autoVersion === 1) {
        if (!owns)
            return fail('LEASE_INTEGRITY');
        if (cancel && now >= t.readyAtMs)
            return fail('AUTO_READY');
        if (!cancel && now < t.readyAtMs)
            return fail('NOT_READY');
        const at = cancel ? now : t.readyAtMs, d = (0, wildlifeMap_1.wildTier)(p);
        release(s, cancel ? 'CANCELLED' : 'COMPLETE', at);
        return { lease: { ...(0, exports.emptyLease)(), revision: l.revision + 1, respawnAtMs: at + (cancel ? 60000 : d.respawnMs) }, changed: true, reward: cancel ? null : { ...d.reward } };
    }
    if (!owns && now < t.expiresAtMs)
        return fail('LEASE_INTEGRITY');
    if (!cancel && now < t.readyAtMs)
        return fail('NOT_READY');
    if (cancel && !owns) {
        release(s, 'EXPIRED', now);
        return { lease: l, changed: false, reward: null };
    }
    if (now >= t.expiresAtMs) {
        release(s, 'EXPIRED', now);
        return { lease: l, changed: false, reward: null };
    }
    const d = (0, wildlifeMap_1.wildTier)(p);
    release(s, cancel ? 'CANCELLED' : 'COMPLETE', now);
    return { lease: { ...(0, exports.emptyLease)(), revision: l.revision + 1, respawnAtMs: cancel ? now + 60000 : now + d.respawnMs }, changed: true, reward: cancel ? null : { ...d.reward } };
}
// Record the credited resources and any discarded overflow, not just the catalogue promise.
function recordWildReward(s, reward) {
    const h = s.wildlife?.history.at(-1), d = h && (0, wildlifeMap_1.wildTier)(h);
    if (!h || h.status !== 'COMPLETE' || !d || h.reward || h.overflow)
        return fail('INTEGRITY');
    const overflow = { ...reward };
    for (const k of ['wheat', 'iron', 'gold']) {
        if (!int(reward[k], 0, d.reward[k]))
            return fail('INTEGRITY');
        overflow[k] = d.reward[k] - reward[k];
    }
    h.reward = { ...reward };
    h.overflow = overflow;
}
function checkWildReward(h) {
    if (h.reward === undefined && h.overflow === undefined)
        return true;
    const d = (0, wildlifeMap_1.wildTier)(h);
    if (!d || h.status !== 'COMPLETE' || !exact(h.reward, ['wheat', 'iron', 'gold']) || !exact(h.overflow, ['wheat', 'iron', 'gold']))
        return false;
    return ['wheat', 'iron', 'gold'].every(k => int(h.reward[k], 0, d.reward[k]) && int(h.overflow[k], 0, d.reward[k]) && h.reward[k] + h.overflow[k] === d.reward[k]);
}
function checkWildState(s) {
    const a = s.wildlife;
    if (a === undefined)
        return;
    if (!map(a) || Object.keys(a).some(k => !['day', 'attempts', 'completed', 'history', 'active'].includes(k)) || !int(a.day) || !int(a.attempts, 0, wildlifeMap_1.WILD_LIMIT) || !int(a.completed, 0, Number.MAX_SAFE_INTEGER - 1) || !Array.isArray(a.history) || a.history.length > 24)
        return fail('INTEGRITY');
    let last = 0;
    const ids = new Set();
    for (const h of a.history) {
        if (!exact(h, ['id', 'realm', 'x', 'y', 'level', 'atMs', 'status', ...(h?.reward !== undefined || h?.overflow !== undefined ? ['reward', 'overflow'] : [])]) || !op(h.id) || ids.has(h.id) || !(0, kingdoms_1.validKingdom)(h.realm) || (0, wildlifeMap_1.wildTier)(h)?.level !== h.level || !int(h.atMs, last) || !['COMPLETE', 'CANCELLED', 'EXPIRED'].includes(h.status) || !checkWildReward(h))
            return fail('INTEGRITY');
        ids.add(h.id);
        last = h.atMs;
    }
    if (a.completed < a.history.filter(h => h.status === 'COMPLETE').length)
        return fail('INTEGRITY');
    const t = a.active;
    if (!t)
        return;
    if (!exact(t, ['id', 'realm', 'x', 'y', 'slot', 'hero', 'units', 'score', 'heroPower', 'level', 'startedAtMs', 'readyAtMs', 'expiresAtMs', 'spawnRevision', ...(t.autoVersion === 1 ? ['autoVersion'] : [])]) || !s.home || t.realm !== s.home.realm || !op(t.id) || ids.has(t.id) || !int(t.slot, 1, 3) || !int(t.hero, 1, 10) || !s.heroes[String(t.hero)]?.unlocked || !map(t.units) || !Object.keys(t.units).length || Object.entries(t.units).some(([k, n]) => !/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k) || !int(n, 1, 10000) || !s.troops[k]) || !int(t.startedAtMs, last) || !int(t.heroPower, 0, 100000) || !int(t.score) || !int(t.spawnRevision, 1) || a.attempts === 0 || a.day !== Math.floor(t.startedAtMs / 86400000))
        return fail('INTEGRITY');
    const d = (0, wildlifeMap_1.wildTier)(t);
    if (!d || d.level !== t.level || s.buildings.CASTLE < d.castle || sum(t.units) < d.units || sum(t.units) > (0, formations_1.formationCapacity)(s) || t.score !== unitPower(t.units) + t.heroPower || t.score < d.score || (0, world_1.distance)(s.home, t) > wildlifeMap_1.WILD_RANGE || t.readyAtMs !== t.startedAtMs + d.workMs + Math.max(1, (0, world_1.distance)(s.home, t)) * 20000 || t.expiresAtMs !== t.readyAtMs + wildlifeMap_1.WILD_GRACE_MS || (0, adventures_1.adventureState)(s).active.some(j => j.slot === t.slot || j.hero === t.hero) || (0, trials_1.trials)(s).active?.slot === t.slot || (0, trials_1.trials)(s).active?.hero === t.hero || (0, frontier_1.frontier)(s).active?.slot === t.slot || (0, frontier_1.frontier)(s).active?.hero === t.hero)
        return fail('INTEGRITY');
}

},
"./wildlifeMap":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WILD_RANGE = exports.WILD_LIMIT = exports.WILD_GRACE_MS = exports.WILD_LEVELS = exports.WILD_TYPES = void 0;
exports.wildAnchor = wildAnchor;
exports.wildAnchorAt = wildAnchorAt;
exports.wildTier = wildTier;
// Fictional historical wildlife sites. Static anchors, dynamic leases per kingdom.
const world_1 = require("./world");
exports.WILD_TYPES = ['WOLF', 'BOAR', 'BEAR'];
exports.WILD_LEVELS = [
    { level: 1, type: 'WOLF', castle: 3, score: 120, units: 20, workMs: 120000, respawnMs: 300000, cost: { wheat: 100, iron: 20, gold: 0 }, reward: { wheat: 240, iron: 100, gold: 60 } },
    { level: 2, type: 'BOAR', castle: 7, score: 650, units: 100, workMs: 240000, respawnMs: 600000, cost: { wheat: 300, iron: 100, gold: 0 }, reward: { wheat: 650, iron: 280, gold: 180 } },
    { level: 3, type: 'BEAR', castle: 12, score: 2500, units: 300, workMs: 480000, respawnMs: 900000, cost: { wheat: 800, iron: 350, gold: 0 }, reward: { wheat: 1600, iron: 850, gold: 500 } }
];
exports.WILD_GRACE_MS = 600000, exports.WILD_LIMIT = 8, exports.WILD_RANGE = 64;
function wildAnchor(cx, cy) {
    if (!(0, world_1.validChunk)(cx) || !(0, world_1.validChunk)(cy) || (cx + cy * 2) % 4 !== 0)
        return null;
    const x = cx * 32 + (cx === 31 ? 7 : 19), y = cy * 32 + (cy === 31 ? 7 : 19);
    const tier = exports.WILD_LEVELS[(Math.floor(cx / 4) + cy) % 3];
    return { x, y, level: tier.level, type: tier.type };
}
function wildAnchorAt(x, y) { if (!(0, world_1.validCoord)(x) || !(0, world_1.validCoord)(y))
    return null; const a = wildAnchor(Math.floor(x / 32), Math.floor(y / 32)); return a && a.x === x && a.y === y ? a : null; }
function wildTier(p) { const a = wildAnchorAt(p.x, p.y); return a ? exports.WILD_LEVELS[a.level - 1] : undefined; }

},
"./world":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CARAVANS = exports.distance = exports.tileKey = exports.chunkKey = exports.validChunk = exports.validCoord = exports.REALM = exports.CHUNK_COUNT = exports.CHUNK_SIZE = exports.WORLD_SIZE = void 0;
exports.nodes = nodes;
exports.visibleNodes = visibleNodes;
exports.visibleResource = visibleResource;
exports.nodeById = nodeById;
exports.reserved = reserved;
exports.candidate = candidate;
exports.expeditionQuote = expeditionQuote;
exports.caravanMode = caravanMode;
exports.caravanOptions = caravanOptions;
exports.caravanQuote = caravanQuote;
exports.resourceSite = resourceSite;
exports.playerCaravanQuote = playerCaravanQuote;
exports.playerResourceSite = playerResourceSite;
exports.activeExpeditions = activeExpeditions;
exports.caravanCapacity = caravanCapacity;
exports.caravanFleetView = caravanFleetView;
const kingdoms_1 = require("./kingdoms");
// Original fictional world, isolated emulator only. All positions are game coordinates.
const logistics_1 = require("./logistics");
exports.WORLD_SIZE = 1000, exports.CHUNK_SIZE = 32, exports.CHUNK_COUNT = Math.ceil(exports.WORLD_SIZE / exports.CHUNK_SIZE);
exports.REALM = 'demo-realm-1';
const validCoord = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < exports.WORLD_SIZE;
exports.validCoord = validCoord;
const validChunk = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < exports.CHUNK_COUNT;
exports.validChunk = validChunk;
const chunkKey = (x, y) => `${x}_${y}`;
exports.chunkKey = chunkKey;
const tileKey = (x, y) => `${x}_${y}`;
exports.tileKey = tileKey;
function nodes(cx, cy) {
    if (!(0, exports.validChunk)(cx) || !(0, exports.validChunk)(cy))
        throw new Error('INVALID_CHUNK');
    const result = [];
    for (let i = 0; i < 3; i++) {
        const x = cx * 32 + 1 + i * 2, y = cy * 32 + 1 + i * 2;
        if (!(0, exports.validCoord)(x) || !(0, exports.validCoord)(y))
            continue;
        const resource = ['wheat', 'iron', 'gold'][i];
        result.push({ x, y, id: `${cx}_${cy}_${i}`, resource, amount: resource === 'gold' ? 100 : 300 });
    }
    return result;
}
// Dense canonical identifiers remain readable for accepted legacy journeys. New public sites use a sparse, balanced atlas.
function visibleNodes(cx, cy) {
    const all = nodes(cx, cy);
    return (cx % 4 === 0 && cy % 4 === 0) || (cx % 5 === 0 && cy % 5 === 0) ? all : all.filter((_, i) => i === (cx * 7 + cy * 11) % 3);
}
function visibleResource(id) { const n = nodeById(id); return !!n && visibleNodes(Math.floor(n.x / 32), Math.floor(n.y / 32)).some(p => p.id === id); }
function nodeById(id) { if (typeof id !== 'string' || !/^\d{1,2}_\d{1,2}_[0-2]$/.test(id))
    return; const [x, y] = id.split('_').map(Number); if (!(0, exports.validChunk)(x) || !(0, exports.validChunk)(y))
    return; return nodes(x, y).find(n => n.id === id); }
function reserved(x, y) { return nodes(Math.floor(x / 32), Math.floor(y / 32)).some(n => n.x === x && n.y === y); }
// Bounded deterministic probing; 7919 is coprime with 1,000,000.
function candidate(seed, i) { const k = ((seed >>> 0) + i * 7919) % 1000000; return { x: k % 1000, y: Math.floor(k / 1000) }; }
const distance = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
exports.distance = distance;
function expeditionQuote(home, id, range = 64) { const n = nodeById(id); if (!n || !(0, kingdoms_1.validKingdom)(home.realm) || !(0, exports.validCoord)(home.x) || !(0, exports.validCoord)(home.y) || (0, exports.distance)(home, n) > range)
    return undefined; const travelMs = Math.max(1, (0, exports.distance)(home, n)) * 10000; return { node: n, travelMs, roundTripMs: 2 * travelMs + 60000 }; }
// Civilian caravan profiles. Classic trips retain their original amounts and deadlines.
// All quantities, prices and time are determined by the shared game engine.
exports.CARAVANS = {
    SMALL: { castle: 1, inn: 0, cargo: 1, gatherMs: 60000, wheat: 0, iron: 0 },
    MERCHANT: { castle: 7, inn: 1, cargo: 4, gatherMs: 240000, wheat: 80, iron: 20 },
    ROYAL: { castle: 15, inn: 3, cargo: 12, gatherMs: 720000, wheat: 240, iron: 60 },
};
function caravanMode(raw) { return typeof raw === 'string' && Object.hasOwn(exports.CARAVANS, raw); }
function caravanOptions(castle, inn) { return Object.keys(exports.CARAVANS).map(mode => { const d = exports.CARAVANS[mode]; return { mode, ...d, unlocked: castle >= d.castle && inn >= d.inn }; }); }
function caravanQuote(home, id, mode, castle, inn, profile) {
    const base = expeditionQuote(home, id, (0, logistics_1.routeRange)(profile?.homeLevel));
    if (!base || !caravanMode(mode))
        return undefined;
    const d = exports.CARAVANS[mode], travelMs = profile ? Math.ceil(base.travelMs * (100 - (0, logistics_1.travelReduction)(profile)) / 100) : base.travelMs;
    return { mode, node: base.node, castle: d.castle, inn: d.inn, unlocked: castle >= d.castle && inn >= d.inn, amount: Math.floor(base.node.amount * d.cargo * (100 + (profile ? (0, logistics_1.cargoBonus)(profile) : 0)) / 100), cost: { wheat: d.wheat, iron: d.iron, gold: 0 }, travelMs, gatherMs: d.gatherMs, roundTripMs: travelMs * 2 + d.gatherMs, ...(profile ? { profile } : {}) };
}
function resourceSite(home, node, castle, inn, profile) {
    const base = caravanQuote(home, node.id, 'SMALL', castle, inn, profile);
    return { ...node, roundTripMs: base?.roundTripMs ?? null, travelMs: base?.travelMs ?? null, caravans: base ? Object.keys(exports.CARAVANS).map(mode => caravanQuote(home, node.id, mode, castle, inn, profile)) : [] };
}
function activeProfile(s, x, y) { const p = (0, logistics_1.routeProfile)(s, x, y); return p.homeLevel || p.stationLevel || p.roadLevels ? p : undefined; }
function playerCaravanQuote(s, id, mode) { const n = nodeById(id); if (!s.home || !n)
    return undefined; return caravanQuote(s.home, id, mode, s.buildings.CASTLE, s.heritage?.CARAVANSERAI ?? 0, activeProfile(s, n.x, n.y)); }
function playerResourceSite(s, n) { if (!s.home)
    throw Error('JOIN_WORLD_REQUIRED'); return resourceSite(s.home, n, s.buildings.CASTLE, s.heritage?.CARAVANSERAI ?? 0, activeProfile(s, n.x, n.y)); }
function activeExpeditions(s) { return [...(s.expedition ? [s.expedition] : []), ...(s.extraExpeditions ?? [])]; }
function caravanCapacity(s) { const castle = s.buildings.CASTLE, inn = s.heritage?.CARAVANSERAI ?? 0; return castle >= 22 && inn >= 4 ? 3 : castle >= 12 && inn >= 2 ? 2 : 1; }
function caravanFleetView(s) { const active = activeExpeditions(s); return { capacity: caravanCapacity(s), active: active.length, occupiedNodes: active.map(e => e.nodeId), slots: [{ castle: 1, inn: 0 }, { castle: 12, inn: 2 }, { castle: 22, inn: 4 }] }; }

},
"./worldDeadlines":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WORLD_DEADLINE_BATCH = void 0;
exports.worldDeadlineKey = worldDeadlineKey;
exports.worldDeadline = worldDeadline;
exports.checkWorldDeadline = checkWorldDeadline;
exports.retryWorldDeadline = retryWorldDeadline;
// Private, bounded realm jobs. Keys bind the canonical event, location, and player.
const node_crypto_1 = require("node:crypto");
const kingdoms_1 = require("./kingdoms");
const world_1 = require("./world");
exports.WORLD_DEADLINE_BATCH = 20;
function worldDeadlineKey(realm, kind, p, eventId, uid) { return (0, node_crypto_1.createHash)('sha256').update(JSON.stringify([realm, kind, p.x, p.y, eventId, uid])).digest('hex'); }
function worldDeadline(realm, kind, p, eventId, uid, dueAtMs) {
    const id = worldDeadlineKey(realm, kind, p, eventId, uid);
    return checkWorldDeadline({ id, realm, kind, x: p.x, y: p.y, eventId, uid, dueAtMs, runAtMs: dueAtMs, attempts: 0 }, id, realm);
}
function checkWorldDeadline(raw, id, realm) {
    const t = raw, keys = ['id', 'realm', 'kind', 'x', 'y', 'eventId', 'uid', 'dueAtMs', 'runAtMs', 'attempts'];
    if (!t || typeof t !== 'object' || Array.isArray(t) || Object.keys(t).length !== keys.length || !keys.every(k => Object.hasOwn(t, k)) || t.id !== id || t.realm !== realm || !(0, kingdoms_1.validKingdom)(realm) || !['WILD', 'CONTEST', 'DUTY'].includes(t.kind) || !(0, world_1.validCoord)(t.x) || !(0, world_1.validCoord)(t.y) || typeof t.eventId !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(t.eventId) || /^__.*__$/.test(t.eventId) || (t.kind === 'CONTEST' ? t.uid !== null : typeof t.uid !== 'string' || !t.uid || t.uid.includes('/') || t.uid.length > 128) || !Number.isSafeInteger(t.dueAtMs) || t.dueAtMs < 1 || !Number.isSafeInteger(t.runAtMs) || t.runAtMs < t.dueAtMs || !Number.isSafeInteger(t.attempts) || t.attempts < 0 || t.attempts > 10 || worldDeadlineKey(realm, t.kind, t, t.eventId, t.uid) !== id)
        throw Error('WORLD_DEADLINE_INTEGRITY');
    return t;
}
function retryWorldDeadline(t, now) { const attempts = Math.min(10, t.attempts + 1); return { ...t, attempts, runAtMs: Math.max(now, t.dueAtMs) + Math.min(900000, 30000 * 2 ** (attempts - 1)) }; }

},
"./worldFieldMissions":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fieldMissionPhase = fieldMissionPhase;
exports.fieldMissionView = fieldMissionView;
const wildlifeMap_1 = require("./wildlifeMap");
const kinds = new Set(['INFANTRY', 'CAVALRY', 'ARCHER', 'SIEGE']);
function composition(units) {
    let unitCount = 0;
    const types = new Set();
    for (const [key, count] of Object.entries(units)) {
        const type = key.split(':')[0];
        if (!kinds.has(type) || !Number.isSafeInteger(count) || count < 0)
            throw new Error('Invalid field mission units');
        if (count > 0) {
            types.add(type);
            unitCount += count;
        }
    }
    if (!Number.isSafeInteger(unitCount) || unitCount <= 0)
        throw new Error('Invalid field mission count');
    return { unitCount, troopKind: (types.size === 1 ? [...types][0] : 'MIXED') };
}
function fieldMissionPhase(m, now) {
    if (now >= m.visibleUntilMs)
        return 'EXPIRED';
    if (m.kind === 'CONTEST')
        return 'RESERVED';
    if (now < (m.arrivesAtMs ?? m.workEndsAtMs))
        return 'OUTBOUND';
    if (now < m.workEndsAtMs)
        return 'WORKING';
    return m.returnAtMs !== null ? 'RETURNING' : 'AWAITING';
}
function fieldMissionView(s) {
    const home = s.home;
    if (!home)
        return [];
    const from = { x: home.x, y: home.y }, rows = [];
    const f = s.frontier?.active;
    if (f)
        rows.push({ id: f.id, kind: 'FRONTIER', from, target: { x: f.x, y: f.y }, slot: f.slot, ...composition(f.units),
            startsAtMs: f.startsAtMs, arrivesAtMs: f.arrivesAtMs, workEndsAtMs: f.workEndsAtMs, returnAtMs: f.endsAtMs, visibleUntilMs: f.endsAtMs });
    const w = s.wildlife?.active;
    if (w && w.realm === home.realm) {
        const tier = wildlifeMap_1.WILD_LEVELS[w.level - 1];
        if (!tier)
            throw new Error('Invalid wildlife tier');
        // Wildlife uses travel + work; its server completion releases units, not a return journey.
        rows.push({ id: w.id, kind: 'WILDLIFE', from, target: { x: w.x, y: w.y }, slot: w.slot, ...composition(w.units),
            startsAtMs: w.startedAtMs, arrivesAtMs: w.readyAtMs - tier.workMs, workEndsAtMs: w.readyAtMs, returnAtMs: null,
            visibleUntilMs: w.autoVersion === 1 ? w.readyAtMs : w.expiresAtMs });
    }
    const l = s.landDuty;
    if (l && l.realm === home.realm)
        rows.push({ id: l.id, kind: 'CONTEST', from, target: { x: l.x, y: l.y }, slot: l.slot, ...composition(l.units),
            startsAtMs: l.startedAtMs, arrivesAtMs: null, workEndsAtMs: l.endsAtMs, returnAtMs: null, visibleUntilMs: l.endsAtMs });
    return rows;
}

},
"./worldLand":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.protectedLand = exports.emptyAllianceLand = exports.emptyLand = exports.landAction = exports.LAND_ACTIONS = exports.CLAIM_COST = exports.LAND_DEVELOP_TIERS = exports.FLAG_TIERS = exports.LAND_CAP = void 0;
exports.parseTile = parseTile;
exports.checkLandBoard = checkLandBoard;
exports.neighbors = neighbors;
exports.connected = connected;
exports.checkAllianceLand = checkAllianceLand;
exports.landQuote = landQuote;
exports.changeLand = changeLand;
const alliance_1 = require("./alliance");
const world_1 = require("./world");
const wildlifeMap_1 = require("./wildlifeMap");
const fail = (why) => { throw Error('LAND_' + why); };
const int = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const map = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => map(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
exports.LAND_CAP = [0, 8, 16, 32];
exports.FLAG_TIERS = [{ level: 1, castle: 3, capacity: 8, cost: { wheat: 1200, iron: 800, gold: 200 } }, { level: 2, castle: 8, capacity: 16, cost: { wheat: 5000, iron: 3000, gold: 900 } }, { level: 3, castle: 15, capacity: 32, cost: { wheat: 14000, iron: 10000, gold: 3000 } }];
exports.LAND_DEVELOP_TIERS = [{ level: 1, castle: 6, flag: 1, cost: { wheat: 2000, iron: 1200, gold: 150 } }, { level: 2, castle: 12, flag: 2, cost: { wheat: 4500, iron: 3000, gold: 600 } }, { level: 3, castle: 18, flag: 3, cost: { wheat: 10000, iron: 6500, gold: 1600 } }];
exports.CLAIM_COST = { wheat: 250, iron: 150, gold: 25 };
exports.LAND_ACTIONS = ['CLAIM_LAND', 'PLANT_FLAG', 'UPGRADE_FLAG', 'DEVELOP_LAND', 'RELEASE_LAND'];
const landAction = (v) => exports.LAND_ACTIONS.includes(v);
exports.landAction = landAction;
const emptyLand = () => ({ revision: 0, plots: {} });
exports.emptyLand = emptyLand;
const emptyAllianceLand = (tag) => ({ tag, revision: 0, plots: [], flag: null, level: 0 });
exports.emptyAllianceLand = emptyAllianceLand;
function parseTile(key) {
    if (!/^\d{1,3}_\d{1,3}$/.test(key))
        return fail('INTEGRITY');
    const [x, y] = key.split('_').map(Number);
    if (!(0, world_1.validCoord)(x) || !(0, world_1.validCoord)(y) || (0, world_1.tileKey)(x, y) !== key)
        return fail('INTEGRITY');
    return { x, y };
}
const protectedLand = (x, y) => (0, world_1.reserved)(x, y) || !!(0, wildlifeMap_1.wildAnchorAt)(x, y);
exports.protectedLand = protectedLand;
function checkLandBoard(raw, cx, cy) {
    if (raw === undefined)
        return (0, exports.emptyLand)();
    const b = raw;
    if (!exact(b, ['revision', 'plots']) || !int(b.revision) || !map(b.plots) || Object.keys(b.plots).length > 1024 || Object.keys(b.plots).length > b.revision)
        return fail('INTEGRITY');
    for (const [key, p] of Object.entries(b.plots)) {
        const q = parseTile(key);
        if (!(exact(p, ['x', 'y', 'tag', 'claimedAtMs', 'flagLevel']) || exact(p, ['x', 'y', 'tag', 'claimedAtMs', 'flagLevel', 'development']) && p.flagLevel === 0 && int(p.development) && p.development !== undefined && p.development >= 1 && p.development <= 3) || p.x !== q.x || p.y !== q.y || Math.floor(q.x / world_1.CHUNK_SIZE) !== cx || Math.floor(q.y / world_1.CHUNK_SIZE) !== cy || (0, exports.protectedLand)(q.x, q.y) || !(0, alliance_1.validTag)(p.tag) || !int(p.claimedAtMs) || !int(p.flagLevel) || p.flagLevel > 3)
            return fail('INTEGRITY');
    }
    return b;
}
function neighbors(p) { return [{ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y }, { x: p.x, y: p.y - 1 }, { x: p.x, y: p.y + 1 }].filter(q => (0, world_1.validCoord)(q.x) && (0, world_1.validCoord)(q.y)).map(q => (0, world_1.tileKey)(q.x, q.y)); }
function connected(keys) { if (!keys.length)
    return true; const left = new Set(keys), queue = [keys[0]]; left.delete(keys[0]); while (queue.length) {
    for (const k of neighbors(parseTile(queue.shift())))
        if (left.delete(k))
            queue.push(k);
} return left.size === 0; }
function checkAllianceLand(raw, tag) {
    if (raw === undefined)
        return (0, exports.emptyAllianceLand)(tag);
    const a = raw;
    if (!exact(a, ['tag', 'revision', 'plots', 'flag', 'level']) || a.tag !== tag || !(0, alliance_1.validTag)(tag) || !int(a.revision) || !int(a.level) || a.level > 3 || !Array.isArray(a.plots) || a.plots.length > (a.level === 0 ? 1 : exports.LAND_CAP[a.level]) || a.revision < a.plots.length || new Set(a.plots).size !== a.plots.length || a.plots.some(k => typeof k !== 'string' || (0, exports.protectedLand)(parseTile(k).x, parseTile(k).y)) || !connected(a.plots) || !(a.level === 0 ? a.flag === null : typeof a.flag === 'string' && a.plots.includes(a.flag)))
        return fail('INTEGRITY');
    return a;
}
const zero = () => ({ wheat: 0, iron: 0, gold: 0 });
function landQuote(s, role, a, b, p, occupied, kind) {
    const key = (0, world_1.tileKey)(p.x, p.y), plot = b.plots[key], blockers = [];
    let cost = zero(), capacity = a ? (a.level === 0 ? 1 : exports.LAND_CAP[a.level]) : 0;
    if (!s.home)
        blockers.push('JOIN_WORLD_REQUIRED');
    if (!a || !(role === 'LEADER' || role === 'OFFICER'))
        blockers.push('LAND_STAFF_REQUIRED');
    if ((0, exports.protectedLand)(p.x, p.y) || occupied)
        blockers.push('LAND_TILE_RESERVED');
    if (a && ((plot?.tag === a.tag) !== a.plots.includes(key) || ((a.flag === key) !== Boolean(plot?.tag === a.tag && plot?.flagLevel)) || a.flag === key && a.level !== plot?.flagLevel))
        return fail('INTEGRITY');
    if (plot && plot.tag !== a?.tag)
        blockers.push('LAND_OTHER_ALLIANCE');
    if (a && s.home) {
        const mine = plot?.tag === a.tag && a.plots.includes(key);
        switch (kind) {
            case 'CLAIM_LAND':
                cost = { ...exports.CLAIM_COST };
                if (s.buildings.CASTLE < 3)
                    blockers.push('LAND_CASTLE_REQUIRED');
                if (mine)
                    blockers.push('LAND_ALREADY_OWNED');
                if (a.plots.length >= capacity)
                    blockers.push('LAND_CAPACITY');
                if (a.plots.length === 0 ? (0, world_1.distance)(s.home, p) > 24 : !neighbors(p).some(k => a.plots.includes(k)))
                    blockers.push('LAND_CONNECTION_REQUIRED');
                break;
            case 'PLANT_FLAG':
                cost = { ...exports.FLAG_TIERS[0].cost };
                if (s.buildings.CASTLE < exports.FLAG_TIERS[0].castle)
                    blockers.push('LAND_CASTLE_REQUIRED');
                if (a.flag !== null)
                    blockers.push('LAND_FLAG_EXISTS');
                if (a.plots.length ? !mine : (0, world_1.distance)(s.home, p) > 24)
                    blockers.push('LAND_CONNECTION_REQUIRED');
                break;
            case 'UPGRADE_FLAG': {
                const tier = a.level === 3 ? undefined : exports.FLAG_TIERS[a.level];
                if (a.flag !== key || !mine)
                    blockers.push('LAND_FLAG_REQUIRED');
                if (!tier)
                    blockers.push('LAND_LEVEL_LIMIT');
                else {
                    cost = { ...tier.cost };
                    if (s.buildings.CASTLE < tier.castle)
                        blockers.push('LAND_CASTLE_REQUIRED');
                }
                break;
            }
            case 'DEVELOP_LAND': {
                if (!mine)
                    blockers.push('LAND_NOT_OWNED');
                if (!a.flag || plot?.flagLevel)
                    blockers.push('LAND_DEVELOP_PARCEL_REQUIRED');
                const level = plot?.development ?? 0, tier = level === 3 ? undefined : exports.LAND_DEVELOP_TIERS[level];
                if (!tier)
                    blockers.push('LAND_DEVELOP_MAX');
                else {
                    cost = { ...tier.cost };
                    if (s.buildings.CASTLE < tier.castle)
                        blockers.push('LAND_CASTLE_REQUIRED');
                    if (a.level < tier.flag)
                        blockers.push('LAND_DEVELOP_FLAG_LEVEL');
                }
                break;
            }
            case 'RELEASE_LAND':
                if (!mine)
                    blockers.push('LAND_NOT_OWNED');
                if (a.flag === key && a.plots.length > 1 || !connected(a.plots.filter(k => k !== key)))
                    blockers.push('LAND_CONNECTION_REQUIRED');
                break;
        }
    }
    if (['wheat', 'iron', 'gold'].some(k => s.resources[k] < cost[k]))
        blockers.push('INSUFFICIENT_RESOURCES');
    return { type: kind, eligible: blockers.length === 0, blockers, cost, capacity };
}
function changeLand(s, role, old, board, p, occupied, kind, now) {
    const q = landQuote(s, role, old, board, p, occupied, kind);
    if (!q.eligible || !old)
        throw Error(q.blockers[0] ?? 'LAND_STAFF_REQUIRED');
    const a = structuredClone(old), b = structuredClone(board), key = (0, world_1.tileKey)(p.x, p.y);
    for (const k of ['wheat', 'iron', 'gold'])
        s.resources[k] -= q.cost[k];
    if (kind === 'RELEASE_LAND') {
        delete b.plots[key];
        a.plots = a.plots.filter(k => k !== key);
        if (a.flag === key) {
            a.flag = null;
            a.level = 0;
        }
    }
    else if (kind === 'CLAIM_LAND') {
        a.plots.push(key);
        b.plots[key] = { ...p, tag: a.tag, claimedAtMs: now, flagLevel: 0 };
    }
    else if (kind === 'PLANT_FLAG') {
        if (!a.plots.includes(key))
            a.plots.push(key);
        a.flag = key;
        a.level = 1;
        b.plots[key] = { ...p, tag: a.tag, claimedAtMs: b.plots[key]?.claimedAtMs ?? now, flagLevel: 1 };
    }
    else if (kind === 'DEVELOP_LAND') {
        b.plots[key].development = ((b.plots[key].development ?? 0) + 1);
    }
    else {
        a.level = (a.level + 1);
        b.plots[key].flagLevel = a.level;
    }
    a.plots.sort();
    a.revision++;
    b.revision++;
    checkAllianceLand(a, a.tag);
    checkLandBoard(b, Math.floor(p.x / world_1.CHUNK_SIZE), Math.floor(p.y / world_1.CHUNK_SIZE));
    return { a, b, quote: q };
}

},
"./worldSector":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTOR_PAGE_SIZE = void 0;
exports.containsTile = containsTile;
exports.sectorQuery = sectorQuery;
exports.sectorBounds = sectorBounds;
exports.checkCell = checkCell;
exports.checkHomeCell = checkHomeCell;
exports.sectorPage = sectorPage;
exports.sectorView = sectorView;
const kingdoms_1 = require("./kingdoms");
const provinces_1 = require("./provinces");
const world_1 = require("./world");
exports.SECTOR_PAGE_SIZE = 100;
const fail = (reason) => { throw Error(reason); };
const map = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function containsTile(cx, cy, x, y) { return (0, world_1.validCoord)(x) && (0, world_1.validCoord)(y) && Math.floor(x / world_1.CHUNK_SIZE) === cx && Math.floor(y / world_1.CHUNK_SIZE) === cy; }
function sectorQuery(cx, cy, after) {
    if (!(0, world_1.validChunk)(cx) || !(0, world_1.validChunk)(cy))
        return fail('INVALID_SECTOR');
    if (after !== null) {
        if (typeof after !== 'string' || !/^\d{1,3}_\d{1,3}$/.test(after))
            return fail('INVALID_SECTOR');
        const [x, y] = after.split('_').map(Number);
        if (!containsTile(cx, cy, x, y) || (0, world_1.tileKey)(x, y) !== after || (0, world_1.reserved)(x, y))
            return fail('INVALID_SECTOR');
    }
    return { cx, cy, after: after };
}
function sectorBounds(cx, cy) {
    if (!(0, world_1.validChunk)(cx) || !(0, world_1.validChunk)(cy))
        return fail('INVALID_SECTOR');
    return { minX: cx * world_1.CHUNK_SIZE, maxX: Math.min(world_1.WORLD_SIZE - 1, (cx + 1) * world_1.CHUNK_SIZE - 1), minY: cy * world_1.CHUNK_SIZE, maxY: Math.min(world_1.WORLD_SIZE - 1, (cy + 1) * world_1.CHUNK_SIZE - 1) };
}
function checkCell(id, raw, cx, cy) {
    if (!map(raw) || Object.keys(raw).length !== 3 || !['x', 'y', 'kind'].every(k => Object.hasOwn(raw, k)) || raw.kind !== 'CASTLE' || !(0, world_1.validCoord)(raw.x) || !(0, world_1.validCoord)(raw.y) || !containsTile(cx, cy, raw.x, raw.y) || (0, world_1.tileKey)(raw.x, raw.y) !== id || (0, world_1.reserved)(raw.x, raw.y))
        return fail('WORLD_CELL_INTEGRITY');
    return { x: raw.x, y: raw.y, kind: 'CASTLE' };
}
function checkHomeCell(home, raw) {
    if (!(0, kingdoms_1.validKingdom)(home.realm) || !(0, world_1.validCoord)(home.x) || !(0, world_1.validCoord)(home.y))
        return fail('WORLD_CELL_INTEGRITY');
    return checkCell((0, world_1.tileKey)(home.x, home.y), raw, Math.floor(home.x / world_1.CHUNK_SIZE), Math.floor(home.y / world_1.CHUNK_SIZE));
}
function sectorPage(query, rows) {
    if (rows.length > exports.SECTOR_PAGE_SIZE + 1)
        return fail('WORLD_CELL_INTEGRITY');
    let last = query.after ?? '';
    const castles = rows.map(row => {
        if (typeof row.id !== 'string' || row.id <= last)
            return fail('WORLD_CELL_INTEGRITY');
        const castle = checkCell(row.id, row.data, query.cx, query.cy);
        last = row.id;
        return castle;
    });
    return { castles: castles.slice(0, exports.SECTOR_PAGE_SIZE), nextCursor: rows.length > exports.SECTOR_PAGE_SIZE ? rows[exports.SECTOR_PAGE_SIZE - 1].id : null };
}
// Projection is read-only at the common server instant; the persisted revision is the action token.
function sectorView(query, rows, state, persistedRevision, now) {
    if (!state.home)
        return fail('JOIN_WORLD_REQUIRED');
    const home = state.home, page = sectorPage(query, rows), bounds = sectorBounds(query.cx, query.cy);
    const regions = [...new Set([(0, provinces_1.provinceAt)(bounds.minX, bounds.minY), (0, provinces_1.provinceAt)(bounds.minX, bounds.maxY), (0, provinces_1.provinceAt)(bounds.maxX, bounds.minY), (0, provinces_1.provinceAt)(bounds.maxX, bounds.maxY)])].sort((a, b) => a - b).map(region => ({ region, ...(0, provinces_1.provinceBounds)(region) }));
    return { realm: home.realm, cx: query.cx, cy: query.cy, bounds, regions, homeProvince: (0, provinces_1.provinceAt)(home.x, home.y), home: { ...home }, playerRevision: persistedRevision, serverTimeMs: now,
        ...page, nodes: (0, world_1.nodes)(query.cx, query.cy).map(n => (0, world_1.playerResourceSite)(state, n)),
        balance: { ...state.resources }, fleet: (0, world_1.caravanFleetView)(state), active: (0, world_1.activeExpeditions)(state), history: state.expeditionHistory ?? [] };
}

},
"./worldTraffic":function(module,exports,require,process){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sameRoute = exports.trafficAfter = exports.cleanupKey = exports.routeKey = exports.TRAFFIC_RULES = void 0;
exports.readRoute = readRoute;
exports.routeSnapshots = routeSnapshots;
exports.routeSectors = routeSectors;
exports.sighting = sighting;
exports.trafficView = trafficView;
const cityMarch_1 = require("./cityMarch");
const rallies_1 = require("./rallies");
const reinforcements_1 = require("./reinforcements");
const marchBoosts_1 = require("./marchBoosts");
const world_1 = require("./world");
const kingdoms_1 = require("./kingdoms");
const alliance_1 = require("./alliance");
exports.TRAFFIC_RULES = { candidates: 48, visible: 24, horizonMs: 15000, cleanupBatch: 8 };
const SCALE = 1000000, MAX_TRAVEL = (0, cityMarch_1.marchDuration)({ x: 0, y: 0 }, { x: cityMarch_1.MARCH_RULES.range, y: 0 }, 8);
const int = (x, min = 0, max = Number.MAX_SAFE_INTEGER) => typeof x === 'number' && Number.isSafeInteger(x) && x >= min && x <= max;
const exact = (x, k) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === k.length && k.every(y => Object.hasOwn(x, y));
const point = (x) => exact(x, ['x', 'y']) && (0, world_1.validCoord)(x.x) && (0, world_1.validCoord)(x.y);
const xy = (p) => ({ x: p.x, y: p.y });
const fixedExpiry = (r) => r.departMs + 2 * MAX_TRAVEL + (r.kind === 'SUPPORT' ? reinforcements_1.SUPPORT_RULES.maxStationMs : 0);
const pad = (n) => String(n).padStart(16, '0');
const routeKey = (r) => pad(fixedExpiry(r)) + '_' + r.kind + '_' + r.id + '_' + r.from.x + '_' + r.from.y;
exports.routeKey = routeKey;
const cleanupKey = (r) => pad(r.endMs) + '_' + (0, exports.routeKey)(r);
exports.cleanupKey = cleanupKey;
const trafficAfter = (now) => pad(now) + '~';
exports.trafficAfter = trafficAfter;
const sameRoute = (a, b) => (0, exports.routeKey)(a) === (0, exports.routeKey)(b) && a.realm === b.realm && a.to.x === b.to.x && a.to.y === b.to.y && a.leg === b.leg && a.anchorMs === b.anchorMs && a.progressPpm === b.progressPpm && a.endMs === b.endMs;
exports.sameRoute = sameRoute;
function readRoute(raw, realm, key, cleanup = false) {
    const r = raw;
    if (!exact(r, ['version', 'realm', 'kind', 'id', 'from', 'to', 'departMs', 'leg', 'anchorMs', 'progressPpm', 'endMs']) || r.version !== 1 || r.realm !== realm || !(0, kingdoms_1.validKingdom)(r.realm) || !['CITY', 'RALLY', 'SUPPORT'].includes(r.kind) || !(0, alliance_1.validId)(r.id) || !point(r.from) || !point(r.to) || (0, world_1.distance)(r.from, r.to) < 1 || (0, world_1.distance)(r.from, r.to) > cityMarch_1.MARCH_RULES.range || !int(r.departMs) || !int(r.anchorMs, r.departMs) || !int(r.progressPpm, 0, SCALE) || !int(r.endMs, r.anchorMs + 1) || !int(fixedExpiry(r)) || r.endMs > fixedExpiry(r) || !['OUTBOUND', 'RETURN'].includes(r.leg) || r.leg === 'OUTBOUND' && (r.progressPpm === SCALE || r.endMs > r.departMs + MAX_TRAVEL) || r.leg === 'RETURN' && r.progressPpm === 0)
        return null;
    return (cleanup ? (0, exports.cleanupKey)(r) : (0, exports.routeKey)(r)) === key ? r : null;
}
// Canonical path snapshots use the last authoritative acceleration anchor, not the
// requesting device's time. Defenders, assembly, stationary support and due work are not moving.
function routeSnapshots(s, now) {
    if (!s.home || !(0, kingdoms_1.validKingdom)(s.home.realm))
        return [];
    const realm = s.home.realm, result = [];
    function add(kind, id, from, to, departMs, leg, t, reached = SCALE) {
        if (t.end <= now)
            return;
        const progressPpm = leg === 'OUTBOUND' ? t.progress : Math.floor(reached * (SCALE - t.progress) / SCALE);
        if (leg === 'RETURN' && progressPpm === 0 || leg === 'OUTBOUND' && progressPpm === SCALE)
            return;
        const r = { version: 1, realm, kind, id, from: xy(from), to: xy(to), departMs, leg, anchorMs: t.anchor, progressPpm, endMs: t.end };
        // Motion is secondary to authoritative gameplay. Unexpected old records are
        // omitted rather than blocking an otherwise valid operation.
        if (readRoute(r, realm, (0, exports.routeKey)(r)))
            result.push(r);
    }
    for (const d of (0, cityMarch_1.cityDuties)(s)) {
        if (d.role !== 'ATTACKER')
            continue;
        const out = (0, cityMarch_1.cityOutbound)(d);
        if (d.returnAtMs === null)
            add('CITY', d.id, d.from, d.to, d.departAtMs, 'OUTBOUND', out);
        else {
            const report = s.cityReports?.find(r => r.id === d.id);
            if (!report)
                continue;
            const back = (0, marchBoosts_1.travelTimeline)(report.atMs, (0, cityMarch_1.cityReturnBase)(d, report.atMs, report.outcome === 'RECALLED'), d.returnBoosts, 'RETURN');
            add('CITY', d.id, d.from, d.to, d.departAtMs, 'RETURN', back, out.at(report.atMs));
        }
    }
    const r = s.rallyDuty;
    if (r?.role === 'MEMBER' && r.departAtMs !== null && r.arriveAtMs !== null) {
        if (r.returnAtMs === null)
            add('RALLY', r.id, r.home, r.target, r.departAtMs, 'OUTBOUND', (0, marchBoosts_1.travelTimeline)(r.departAtMs, r.outboundBaseEndMs ?? r.arriveAtMs, r.outboundBoosts, 'OUTBOUND'));
        else {
            const t = (0, rallies_1.rallyReturnTiming)(r);
            add('RALLY', r.id, r.home, r.target, r.departAtMs, 'RETURN', (0, marchBoosts_1.travelTimeline)(t.start, t.baseEnd, r.returnBoosts, 'RETURN'), t.fraction);
        }
    }
    const d = s.supportDuty;
    if (d) {
        if (d.returnAtMs === null)
            add('SUPPORT', d.id, d.from, d.to, d.departAtMs, 'OUTBOUND', (0, marchBoosts_1.travelTimeline)(d.departAtMs, d.departAtMs + (0, cityMarch_1.marchDuration)(d.from, d.to, d.speed), d.outboundBoosts, 'OUTBOUND'));
        else {
            const t = (0, reinforcements_1.supportReturnTiming)(d);
            add('SUPPORT', d.id, d.from, d.to, d.departAtMs, 'RETURN', (0, marchBoosts_1.travelTimeline)(t.start, t.baseEnd, d.returnBoosts, 'RETURN'), t.fraction);
        }
    }
    return result;
}
const rect = (cx, cy) => ({ left: cx * world_1.CHUNK_SIZE - .5, right: Math.min(world_1.WORLD_SIZE, (cx + 1) * world_1.CHUNK_SIZE) - .5, top: cy * world_1.CHUNK_SIZE - .5, bottom: Math.min(world_1.WORLD_SIZE, (cy + 1) * world_1.CHUNK_SIZE) - .5 });
// Liang-Barsky interval of a line within the renderer's exact cell bounds.
function clip(from, to, cx, cy) {
    const b = rect(cx, cy), dx = to.x - from.x, dy = to.y - from.y;
    let lo = 0, hi = 1;
    for (const [p, q] of [[-dx, from.x - b.left], [dx, b.right - from.x], [-dy, from.y - b.top], [dy, b.bottom - from.y]]) {
        if (p === 0) {
            if (q < 0)
                return null;
            continue;
        }
        const t = q / p;
        if (p < 0)
            lo = Math.max(lo, t);
        else
            hi = Math.min(hi, t);
        if (lo > hi)
            return null;
    }
    return [lo, hi];
}
function routeSectors(r) {
    const list = [];
    for (let y = Math.floor(Math.min(r.from.y, r.to.y) / world_1.CHUNK_SIZE); y <= Math.floor(Math.max(r.from.y, r.to.y) / world_1.CHUNK_SIZE); y++)
        for (let x = Math.floor(Math.min(r.from.x, r.to.x) / world_1.CHUNK_SIZE); x <= Math.floor(Math.max(r.from.x, r.to.x) / world_1.CHUNK_SIZE); x++)
            if (clip(r.from, r.to, x, y))
                list.push({ x, y });
    return list;
}
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
function routeAt(r, now) {
    const fraction = Math.max(0, Math.min(1, (now - r.anchorMs) / (r.endMs - r.anchorMs)));
    const p = r.progressPpm / SCALE;
    return lerp(r.from, r.to, r.leg === 'OUTBOUND' ? p + (1 - p) * fraction : p * (1 - fraction));
}
function owned(s, r) {
    // A defender's local city mirror already represents the incoming army. For rally
    // the member route is tied to the member's own coordinates, not to the group id alone.
    if (r.kind === 'CITY')
        return (0, cityMarch_1.cityDuties)(s).some(t => t.id === r.id);
    if (r.kind === 'RALLY')
        return s.rallyDuty?.id === r.id && s.rallyDuty.role === 'MEMBER' && s.rallyDuty.home.x === r.from.x && s.rallyDuty.home.y === r.from.y;
    return s.supportDuty?.id === r.id;
}
function sighting(r, cx, cy, now) {
    if (!(0, world_1.validChunk)(cx) || !(0, world_1.validChunk)(cy) || now < r.anchorMs || now >= r.endMs)
        return null;
    const p = routeAt(r, now), b = rect(cx, cy);
    if (p.x < b.left || p.x >= b.right || p.y < b.top || p.y >= b.bottom)
        return null;
    const end = Math.min(r.endMs, now + exports.TRAFFIC_RULES.horizonMs), next = routeAt(r, end), interval = clip(p, next, cx, cy);
    if (!interval)
        return null;
    const untilMs = now + Math.floor((end - now) * interval[1]);
    if (untilMs <= now)
        return null;
    const q = routeAt(r, untilMs);
    if (p.x === q.x && p.y === q.y)
        return null;
    // No operation id, source/destination tile, account, alliance, count, rank,
    // speedup inventory, score, hero, route deadline or private combat fields.
    return { kind: r.kind, leg: r.leg, point: p, next: q, atMs: now, untilMs };
}
function trafficView(rows, state, cx, cy, now) {
    const realm = state.home?.realm;
    if (!(0, kingdoms_1.validKingdom)(realm))
        throw Error('JOIN_WORLD_REQUIRED');
    const visible = [];
    let degraded = false;
    const unique = new Map(), conflicts = new Set();
    for (const row of rows.slice(0, exports.TRAFFIC_RULES.candidates)) {
        const r = readRoute(row.data, realm, row.id, true);
        if (!r || !routeSectors(r).some(p => p.x === cx && p.y === cy)) {
            degraded = true;
            continue;
        }
        const key = (0, exports.routeKey)(r), prior = unique.get(key);
        if (conflicts.has(key))
            continue;
        if (prior) {
            degraded = true; // fail closed for unexpected conflicting copies; do not draw a duplicate
            unique.delete(key);
            conflicts.add(key);
            continue;
        }
        unique.set(key, r);
    }
    for (const r of unique.values())
        if (!owned(state, r)) {
            const v = sighting(r, cx, cy, now);
            if (v)
                visible.push(v);
        }
    return { observedAtMs: now, sightings: visible.slice(0, exports.TRAFFIC_RULES.visible), limited: rows.length > exports.TRAFFIC_RULES.candidates || visible.length > exports.TRAFFIC_RULES.visible, degraded };
}

}});
})();
