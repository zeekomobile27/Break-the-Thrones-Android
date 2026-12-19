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
const {militaryView}=require('../lib/military'),{settle,previewAction}=require('../lib/engine'),{trialView}=require('../lib/trials'),{dailyView}=require('../lib/daily'),{count,freshActivities}=require('../lib/activities'),{derived}=require('../lib/strategy');
let serial=0;
const act=(s,a,t=clock)=>applyAction(s,a,'trial44-'+(++serial),t);
const stage=(s,n=0,t=clock)=>trialView(s,t).stages[n];
const daily=(s,id,t=clock)=>dailyView(s.activities??freshActivities(),t).tasks.find(k=>k.id===id);
const rich=()=>{let s=initialState(clock);s.resources={wheat:10000000,iron:10000000,gold:10000000};s.buildings.CASTLE=3;s.buildings.BARRACKS_1=3;s.buildings.ROYAL_CAMP=5;s.troops['INFANTRY:1']={available:100,wounded:0};s=act(s,{type:'SET_FORMATION_HERO',slot:1,hero:1});s=act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:40});return s;};
const start={type:'START_BANNER_TRIAL',stage:'BANNER_01',slot:1},claim={type:'CLAIM_BANNER_TRIAL',stage:'BANNER_01'};
(async()=>{
 let s=rich();const old=clone(s);assert(stage(s).formations[0].eligible);assert(!stage(s,1).previous);const q=previewAction(s,start,clock);assert.deepEqual(s,old);assert.equal(q.balanceDelta.wheat,-100);
 const before=militaryView(s,clock).camp.occupied;
 s=act(s,start);const a=s.trials.active;assert.equal(a.units['INFANTRY:1'],40);assert.equal(s.troops['INFANTRY:1'].available,60);assert.equal(militaryView(s,clock).camp.occupied,before);assert.equal(militaryView(s,clock).totals.away,40);assertPlayerIntegrity(s);
 const command=militaryView(s,clock).command;assert.equal(command.duties[0].kind,'TRIAL');assert.equal(command.duties[0].position,null);assert.equal(command.duties[0].unitCount,40);assert.equal(command.slots[0].editLocked,true);
 assert.throws(()=>act(s,{type:'SET_FORMATION_PLAN',slot:1,hero:1,units:{'INFANTRY:1':10}}),/FORMATION_OR_HERO_AWAY/);
 console.log('PASS 80 banner command: abstract challenge remains off geographic map and locks the exact slot');
 assert.throws(()=>act(s,start),/TRIAL_ACTIVE/);
 assert.throws(()=>act(s,{type:'START_ROYAL_JOURNEY',site:'MOON_GARDEN',slot:1}),/FORMATION_OR_HERO_AWAY/);
 assert.throws(()=>act(s,{type:'CANCEL_JOB',jobId:a.id}),/JOB_NOT_FOUND/);assert.throws(()=>act(s,{...start,score:9999}),/INVALID_ACTION_FIELDS/);
 for(const mutate of [b=>b.trials.active.terms.score++,b=>b.jobs.find(j=>j.id===a.id).endsAtMs++,b=>b.trials.active.units['INFANTRY:1']++,b=>delete b.trials.active,b=>b.trials.earned.BANNER_02={id:'fake',claimed:true,score:1000,atMs:clock,wounded:0}]){const bad=clone(s);mutate(bad);assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);}
 assert(settle(s,a.endsAtMs-1).trials.active);s=settle(s,a.endsAtMs);clock=a.endsAtMs;assert(!s.trials.active);assert.equal(s.troops['INFANTRY:1'].available,98);assert.equal(s.troops['INFANTRY:1'].wounded,2);assert.equal(militaryView(s,clock).camp.occupied,before);assertPlayerIntegrity(s);assert(!stage(s,1).previous);
 const gold=s.resources.gold;s=act(s,claim);assert.equal(s.resources.gold,gold+200);assert(stage(s,1).previous);assert.throws(()=>act(s,claim),/TRIAL_REWARD_UNAVAILABLE/);assertPlayerIntegrity(s);assert.deepEqual(settle(s,clock),s);
 console.log('PASS banner: pure quote, canonical reservation, exclusive hero, tamper rejection, exact deadline and one-time reward');
 s=act(s,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:1,amount:50});const next={type:'START_BANNER_TRIAL',stage:'BANNER_02',slot:1};assert.equal(stage(s,1).formations[0].expected,'RETRY');s=act(s,next);const end=s.trials.active.endsAtMs;s=settle(s,end);clock=end;assert.equal(s.trials.history.at(-1).status,'RETRY');assert.equal(s.troops['INFANTRY:1'].wounded,9);assert.equal(militaryView(s,clock).camp.occupied,before);assert(!s.trials.earned.BANNER_02);assert.throws(()=>act(s,next),/TRIAL_COOLDOWN/);assertPlayerIntegrity(s);
 clock+=300000;s=act(s,next);const cost=s.resources.wheat;s=act(s,{type:'CANCEL_BANNER_TRIAL',jobId:s.trials.active.id});assert.equal(s.resources.wheat,cost);assert.equal(s.troops['INFANTRY:1'].available,91);assert.equal(s.trials.history.at(-1).status,'CANCELLED');assertPlayerIntegrity(s);
 console.log('PASS banner: deterministic insufficient score, recovery ledger, cooldown and cancellation conservation');
 let d=initialState(clock);const day=Math.floor(clock/86400000)*86400000;const ac=d.activities??(d.activities=freshActivities());
 count(ac,'collect',1500,day+1000);count(ac,'collect',3000,day+2000);assert.equal(daily(d,'COLLECT_1500',day+3000).available,1);assert.equal(daily(d,'COLLECT_1500',day+86400000).progress,0);assert.equal(daily(d,'COLLECT_1500',day+86400000).available,1);
 count(ac,'collect',1500,day+86400000);assert.equal(daily(d,'COLLECT_1500',day+86400000).available,2);
 const dailyClaim={type:'CLAIM_DAILY',task:'COLLECT_1500',claimNumber:1};d=act(d,dailyClaim,day+86400000);assert.equal(daily(d,'COLLECT_1500',day+86400000).available,1);assert.throws(()=>act(d,dailyClaim,day+86400000),/DAILY_CLAIM_CHANGED/);
 d=act(d,{...dailyClaim,claimNumber:2},day+86400000);assert.equal(daily(d,'COLLECT_1500',day+86400000).available,0);assertPlayerIntegrity(d);const bad=clone(d);bad.activities.daily.claimed.COLLECT_1500=3;assert.throws(()=>assertPlayerIntegrity(bad),/STATE_INTEGRITY_FAILED/);
 const midnight=day+86400000;let t=initialState(midnight-600000);t=act(t,{type:'UPGRADE_BUILDING',building:'CASTLE'},midnight-600000);const deadline=t.jobs[0].endsAtMs;t=settle(t,deadline);assert.equal(daily(t,'BUILD_1',deadline).available,1);assert.equal(t.activities.daily.day,Math.floor(deadline/86400000));
 console.log('PASS daily: capped progress, rollover preserves two earned claims, stale ordinal rejection, exact job timestamp, corrupt ledger rejection');
 let full=initialState(clock);full.resources={wheat:10000000,iron:10000000,gold:10000000};Object.keys(full.buildings).forEach(k=>full.buildings[k]=30);full.research.TRAINING=10;full.research.ECONOMY=10;full.troops['INFANTRY:9']={available:10000,wounded:0};
 full=act(full,{type:'SET_FORMATION_HERO',slot:1,hero:1});full=act(full,{type:'SET_FORMATION_UNIT',slot:1,troop:'INFANTRY',tier:9,amount:3400});
 for(let i=0;i<12;i++){const st=stage(full,i);assert(st.formations[0].eligible,JSON.stringify(st.formations[0]));assert.equal(st.formations[0].expected,'SUCCESS');full=act(full,{type:'START_BANNER_TRIAL',stage:st.id,slot:1});clock=full.trials.active.endsAtMs;full=settle(full,clock);full=act(full,{type:'CLAIM_BANNER_TRIAL',stage:st.id});assertPlayerIntegrity(full);}
 assert.equal(full.activities.counts.trial,12);for(const goal of ['TRIAL_3','TRIAL_6','TRIAL_12'])full=act(full,{type:'CLAIM_GOAL',goal});assertPlayerIntegrity(full);assert.equal(trialView(full,clock).completed,12);assert.equal(full.troops['INFANTRY:9'].available+full.troops['INFANTRY:9'].wounded,10000);
 const corrupt=clone(full);corrupt.activities.counts.trial++;assert.throws(()=>assertPlayerIntegrity(corrupt),/STATE_INTEGRITY_FAILED/);
 console.log('PASS full banner chain: all twelve reachable, sequential claims, troop conservation and counter consistency');
 const vm=require('node:vm'),ctx=vm.createContext({});vm.runInContext(fs.readFileSync('../../app/src/main/assets/btt/strategy.js','utf8'),ctx);const local=rich();const response=JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method:'sync',state:local,now:clock}))));assert(response.ok);for(const k of ['trials','daily'])assert.deepEqual(response.result.derived[k],derived(response.result.state,clock)[k]);
 console.log('PASS offline bundle: same daily and banner projections as server');
 const a0=await call('a','syncState');await call('b','syncState');const seeded=rich();seeded.revision=a0.state.revision;docs.set('demoPlayers/a',seeded);const aa=await call('a','syncState');const frozen=clone([...docs]);await call('a','previewGameAction',{action:start,expectedRevision:aa.state.revision});assert.deepEqual([...docs],frozen);
 const id=randomUUID(),replies=await Promise.all([game('a',aa,start,id),game('a',aa,start,id)]);assert.equal(replies.filter(r=>r.replayed).length,1);assert.equal((await call('b','syncState')).derived.trials.completed,0);assert.equal((await call('b','syncState')).derived.trials.active,null);
 clock=replies[0].derived.trials.active.endsAtMs;const completed=await call('a','syncState');assert.equal(completed.derived.trials.unclaimed,1);const claimId=randomUUID(),claims=await Promise.all([game('a',completed,claim,claimId),game('a',completed,claim,claimId)]);assert.equal(claims.filter(r=>r.replayed).length,1);assert.equal(claims[0].derived.trials.unclaimed,0);
 console.log('PASS callable: pure preview, concurrent exact replay for dispatch and claim, account isolation');
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(call('b','syncState'),err('DEMO_ONLY'));console.log('PASS production gate remains closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Date.now=originalNow;});
