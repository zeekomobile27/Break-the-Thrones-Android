// Manual integration only. Never included in npm test or production callable.
// No non-loopback target, production project, user UID, ADC, or live claims.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {request as localHttp,Agent as LocalAgent} from 'node:http';
import {pathToFileURL} from 'node:url';

const PROJECT='demo-lotv-offline';
const HOST='127.0.0.1:8089';
const ALLOC='lotv_strategy_v2_allocator/current';
const VILLAGE='lotv_strategy_v2_villages/village-000001';
const player=uid=>'lotv_strategy_v2_players/'+uid;
const START=1_800_000_000_000;
const CLOCK=()=>START;
const AFTER=()=>START+5*60_000;
const BASE={gold:500,wood:400,stone:400,marble:80,wheat:0};
const STARTER={gold:800,wood:650,stone:700,marble:120,wheat:100};
const projectVars=['GOOGLE_CLOUD_PROJECT','GCP_PROJECT','FIREBASE_PROJECT','GOOGLE_CLOUD_QUOTA_PROJECT'];
const credentialVars=['FIREBASE_CONFIG','GOOGLE_APPLICATION_CREDENTIALS','GOOGLE_APPLICATION_CREDENTIALS_JSON',
 'FIREBASE_TOKEN','GOOGLE_OAUTH_ACCESS_TOKEN','GOOGLE_ACCESS_TOKEN','CLOUDSDK_AUTH_ACCESS_TOKEN',
 'CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE','GCLOUD_KEYFILE_JSON','GOOGLE_CLOUD_KEYFILE_JSON','FIREBASE_SERVICE_ACCOUNT'];

export function requireLocalEmulator(env=process.env){
 // Must be called before importing ANY Firebase Admin or the real adapter.
 // Reject exact string mismatches, not suffix/domain checks or DNS resolution.
 if(env.FIRESTORE_EMULATOR_HOST!==HOST)throw new Error('EMULATOR_GUARD: require FIRESTORE_EMULATOR_HOST='+HOST);
 if(env.GCLOUD_PROJECT!==PROJECT)throw new Error('EMULATOR_GUARD: require GCLOUD_PROJECT='+PROJECT);
 for(const k of projectVars)if(env[k]!==undefined&&env[k]!==''&&env[k]!==PROJECT)
  throw new Error('EMULATOR_GUARD: conflicting project environment '+k);
 for(const k of credentialVars)if(env[k]!==undefined&&env[k]!=='')
  throw new Error('EMULATOR_GUARD: unset credential/config environment '+k);
 return Object.freeze({projectId:PROJECT,host:HOST});
}

// Pure guard fixtures; no Admin imports, credential values, IO or network.
export function guardSelfTest(){
 const good={FIRESTORE_EMULATOR_HOST:HOST,GCLOUD_PROJECT:PROJECT,GOOGLE_CLOUD_PROJECT:PROJECT};
 assert.deepEqual(requireLocalEmulator(good),{projectId:PROJECT,host:HOST});
 for(const x of [undefined,'localhost:8089','[::1]:8089','127.0.0.2:8089','127.0.0.1:8080',
  'https://127.0.0.1:8089','127.0.0.1:8089/other','firestore.googleapis.com:443',' 127.0.0.1:8089'])
  assert.throws(()=>requireLocalEmulator({...good,FIRESTORE_EMULATOR_HOST:x}),/EMULATOR_GUARD/);
 for(const x of [undefined,'','break-the-thrones','demo-other','demo-lotv-offline '])
  assert.throws(()=>requireLocalEmulator({...good,GCLOUD_PROJECT:x}),/EMULATOR_GUARD/);
 for(const k of projectVars)assert.throws(()=>requireLocalEmulator({...good,[k]:'other-project'}),/EMULATOR_GUARD/);
 for(const k of credentialVars)assert.throws(()=>requireLocalEmulator({...good,[k]:'synthetic-fixture-only'}),/EMULATOR_GUARD/);
 console.log('PASS pure local emulator environment guard (no Admin initialization or network).');
}
function clearProxyForThisProcess(){
 // Loopback-only direct gRPC/HTTP, never route an emulator request via a
 // configured external proxy. These changes affect only this test process.
 for(const k of ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy','GRPC_PROXY','grpc_proxy'])
  delete process.env[k];
 process.env.NO_PROXY='127.0.0.1';process.env.no_proxy='127.0.0.1';process.env.NODE_USE_ENV_PROXY='0';
}
async function confirmFreshLocalAllocator(){
 requireLocalEmulator();
 // Exact local socket, no redirects, no production token. Magic emulator
 // owner header is not a real Google access token. GET only.
 await new Promise((resolve,reject)=>{
  const agent=new LocalAgent({keepAlive:false});
  const req=localHttp({hostname:'127.0.0.1',port:8089,method:'GET',agent,
   path:'/v1/projects/'+PROJECT+'/databases/(default)/documents/'+ALLOC,headers:{Authorization:'Bearer owner'}},res=>{
   let body='',tooLarge=false;
   res.setEncoding('utf8');
   res.on('data',chunk=>{if(body.length+chunk.length>16_384){tooLarge=true;res.destroy(new Error('EMULATOR_PREFLIGHT: oversized local response'));}else body+=chunk;});
   res.on('error',reject);
   res.on('end',()=>{
    agent.destroy();
    if(tooLarge||res.statusCode!==404)return reject(new Error('EMULATOR_PREFLIGHT: fresh dedicated demo allocator required; no writes made'));
    try{
     const parsed=JSON.parse(body);
     if(parsed.error?.code!==404||parsed.error?.status!=='NOT_FOUND')throw new Error('unexpected local response');
     resolve();
    }catch{reject(new Error('EMULATOR_PREFLIGHT: unexpected local Firestore response; no writes made'))}
   });
  });
  req.setTimeout(5000,()=>req.destroy(new Error('EMULATOR_PREFLIGHT: local emulator timeout')));
  req.on('error',err=>{agent.destroy();reject(err)});req.end();
 });
}
function exactResources(r,wanted){assert.deepEqual(r.resources,wanted);}
function domainRejected(r,code,message){
 assert.equal(r.status,'rejected');
 assert.equal(r.reason.code,code);assert.equal(r.reason.message,message);
}

export async function runIntegration(){
 const guarded=requireLocalEmulator();
 clearProxyForThisProcess();
 // Verify a fresh local emulator before importing Admin or any adapter.
 await confirmFreshLocalAllocator();
 const {initializeApp,deleteApp}=await import('firebase-admin/app');
 const {getFirestore,FieldValue}=await import('firebase-admin/firestore');
 const {firestoreStore}=await import('../src/firestore-adapter.mjs');
 const {strategyAction}=await import('../src/strategy.mjs');
 const {storyAction,STORY_BEATS}=await import('../src/story.mjs');
 const {weeklyStoryAction}=await import('../src/weekly-story.mjs');
 // Admin's proven emulator path uses the explicit project and insecure
 // loopback Firestore channel. No credential file, key, token or auth
 // service is supplied or requested. Never import production callable.
 const token=randomUUID().replaceAll('-','');
 const A='emulator-fixture-a-'+token,B='emulator-fixture-b-'+token;
 const names=new Map([[A,'Fixture Alpha'],[B,'Fixture Beta']]);
 const paths=[player(A),player(B),ALLOC,VILLAGE];
 const sessions=[];
 let cleanupAllowed=false;
 async function newSession(label){
  const safe=requireLocalEmulator();assert.deepEqual(safe,guarded);
  const app=initializeApp({projectId:PROJECT},'lotv-fixture-'+label+'-'+token);
  try{
   assert.equal(app.options.projectId,PROJECT);
   const db=getFirestore(app);
   // Defense in depth beyond the explicit FIRESTORE_EMULATOR_HOST env.
   db.settings({host:HOST,ssl:false});
   const s={app,db,store:firestoreStore(db,()=>FieldValue.serverTimestamp()),closed:false};
   sessions.push(s);return s;
  }catch(e){await deleteApp(app);throw e;}
 }
 async function close(s){
  if(s.closed)return;
  try{await s.db.terminate()}finally{await deleteApp(s.app);s.closed=true;}
 }
 async function cleanup(s){
  assert.deepEqual(requireLocalEmulator(),guarded);
  // Never broad-delete a collection/project. Only the four exact fixture
  // documents, only after fresh preflight and rechecking membership. If
  // another client inserted unrelated state, stop without deleting it.
  await s.db.runTransaction(async tx=>{
   const returned=await tx.getAll(...paths.map(p=>s.db.doc(p)));
   const byPath=new Map(returned.map(doc=>[doc.ref.path,doc]));
   const docs=paths.map(p=>byPath.get(p));
   assert(docs.every(Boolean),'incomplete local cleanup read; no deletion');
   for(let i=0;i<2;i++)if(docs[i].exists){
    const uid=i===0?A:B,p=docs[i].data();
    assert.equal(p.name,names.get(uid),'unexpected non-fixture player; cleanup refused');
    assert.equal(p.ordinal,1,'unexpected player village; cleanup refused');
   }
   if(docs[2].exists){
    const a=docs[2].data();assert.equal(a.schemaVersion,2);assert.equal(a.openVillage,1,'unexpected allocator; cleanup refused');
   }
   if(docs[3].exists){
    const v=docs[3].data();assert.equal(v.id,'village-000001');assert.equal(v.ordinal,1);
    assert(Array.isArray(v.slots)&&v.slots.length===100);
    const members=v.slots.filter(Boolean);
    assert(members.every(x=>names.get(x.uid)===x.name&&names.has(x.uid)),'foreign emulator village membership; cleanup refused');
    assert.equal(members.length,v.memberCount);
   }
   for(const doc of docs)if(doc.exists)tx.delete(doc.ref);
  });
  const after=await s.db.getAll(...paths.map(p=>s.db.doc(p)));
  assert(after.every(d=>!d.exists));console.log('PASS exact synthetic document cleanup on local emulator only.');
 }
 const run=(s,uid,raw,now=CLOCK)=>strategyAction(s.store,uid,raw,{now});
 const snapshot=(s,uid,now=CLOCK)=>run(s,uid,{action:'snapshot'},now);
 const mutate=(s,uid,revision,action,requestId,fields={},now=CLOCK)=>run(s,uid,{action,expectedRevision:revision,requestId,...fields},now);
 let error=null;
 try{
  const first=await newSession('initial'),second=await newSession('parallel');
  const preflight=await first.db.getAll(...paths.map(p=>first.db.doc(p)));
  assert(preflight.every(d=>!d.exists),'dedicated demo fixture paths must be empty before writes');
  cleanupAllowed=true;
  // Real concurrent Firestore transactions, separate Admin clients.
  const enters=await Promise.all([
   run(first,A,{action:'enter',name:names.get(A)}),
   run(second,B,{action:'enter',name:names.get(B)})]);
  assert.equal(enters[0].villageId,'village-000001');assert.equal(enters[1].villageId,enters[0].villageId);
  assert.notEqual(enters[0].ownSeat,enters[1].ownSeat);
  let a=await snapshot(first,A),b=await snapshot(second,B);
  assert.equal(a.memberCount,2);assert.equal(b.memberCount,2);assert.equal(a.plots[a.ownSeat].homeTier,1);
  assert.equal(b.plots[b.ownSeat].homeTier,1);assert.equal(a.ownRevision,0);assert.equal(b.ownRevision,0);
  exactResources(a,BASE);exactResources(b,BASE);
  const villageRevision=a.revision;
  console.log('PASS concurrent real allocator, same village and distinct starting seats.');
  const attempts=await Promise.all([
   mutate(first,A,0,'claim_starter_pack','emulator_starter_shared_001'),
   mutate(second,A,0,'claim_starter_pack','emulator_starter_shared_001'),
   mutate(second,B,0,'claim_starter_pack','emulator_starter_other_001')]);
  assert.equal(attempts.slice(0,2).filter(r=>r.receipt.replayed).length,1);
  assert(!attempts[2].receipt.replayed);
  a=await snapshot(first,A);b=await snapshot(second,B);
  exactResources(a,STARTER);exactResources(b,STARTER);
  assert(a.starterPack.claimed&&b.starterPack.claimed);assert.equal(a.ownRevision,1);assert.equal(b.ownRevision,1);
  assert.equal(a.revision,villageRevision);
  await assert.rejects(mutate(first,A,1,'claim_starter_pack','emulator_starter_reject_001'),{code:'failed-precondition',message:'STARTER_PACK_ALREADY_CLAIMED'});
  await assert.rejects(mutate(second,B,1,'claim_starter_pack','emulator_starter_reject_002'),{code:'failed-precondition',message:'STARTER_PACK_ALREADY_CLAIMED'});
  console.log('PASS exact concurrent starter receipt and independent balances (one durable grant per fixture).');
  const race=await Promise.allSettled([
   mutate(first,A,1,'upgrade','emulator_upgrade_race_a'),
   mutate(second,A,1,'upgrade','emulator_upgrade_race_b')]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  domainRejected(race.find(x=>x.status==='rejected'),'failed-precondition','STRATEGY_STATE_CHANGED');
  a=await snapshot(first,A);b=await snapshot(second,B);
  assert.equal(a.ownRevision,2);assert.equal(a.plots[a.ownSeat].homeTier,2);
  assert.equal(b.plots[b.ownSeat].homeTier,1);exactResources(b,STARTER);
  exactResources(a,{gold:770,wood:605,stone:650,marble:120,wheat:100});
  await assert.rejects(mutate(first,A,2,'upgrade','emulator_forged_seat_001',{seat:b.ownSeat}),{code:'invalid-argument',message:'ACTION_FIELDS_INVALID'});
  await assert.rejects(mutate(first,A,2,'upgrade','emulator_forged_uid_001',{uid:B}),{code:'invalid-argument',message:'ACTION_FIELDS_INVALID'});
  assert.equal((await snapshot(second,B)).ownRevision,1);
  console.log('PASS real conflicting revision race and forged seat/UID request rejection.');
  // Real transactions concurrently mutate the private story and economy
  // fields on the same document without overwriting each other.
  const [story,hired]=await Promise.all([
   storyAction(first.store,A,{action:'open'},{now:CLOCK}),
   mutate(second,A,2,'hire_worker','emulator_hire_farm_001')]);
  assert.equal(story.revision,0);assert.equal(hired.production.hiredWorkers,1);
  a=await mutate(first,A,3,'assign_worker','emulator_assign_farm_001',{site:'farm'});
  a=await mutate(first,A,4,'start_production','emulator_start_farm_001',{site:'farm'});
  assert.equal(a.production.sites.farm.active,true);assert.equal(a.production.sites.farm.stock,0);
  const collects=await Promise.all([
   mutate(first,A,5,'collect_production','emulator_collect_exact_001',{site:'farm'},AFTER),
   mutate(second,A,5,'collect_production','emulator_collect_exact_001',{site:'farm'},AFTER)]);
  assert.equal(collects.filter(r=>r.receipt.replayed).length,1);
  for(const r of collects){assert.equal(r.receipt.resource,'wheat');assert.equal(r.receipt.amount,25);}
  a=await snapshot(first,A,AFTER);assert.equal(a.ownRevision,6);assert.equal(a.resources.wheat,125);
  assert.equal(a.dailyLife.tasks.grain.progress,25);
  a=await mutate(first,A,6,'market_sell','emulator_market_wheat_001',{good:'wheat',marketVersion:a.market.version},AFTER);
  assert.equal(a.receipt.marketTrade.quantity,25);assert.equal(a.receipt.marketTrade.gold,6);
  exactResources(a,{gold:746,wood:605,stone:650,marble:120,wheat:100});
  assert.equal(a.dailyLife.tasks.surplus.progress,1);
  const grain={task:'grain',dailyVersion:a.dailyLife.version,dailyDay:a.dailyLife.day};
  const claims=await Promise.all([
   mutate(first,A,7,'claim_daily_task','emulator_daily_grain_001',grain,AFTER),
   mutate(second,A,7,'claim_daily_task','emulator_daily_grain_001',grain,AFTER)]);
  assert.equal(claims.filter(r=>r.receipt.replayed).length,1);
  assert(claims.every(r=>r.receipt.dailyClaim.reputation===1));
  a=await snapshot(first,A,AFTER);
  a=await mutate(first,A,8,'claim_daily_task','emulator_daily_surplus_001',{task:'surplus',dailyVersion:a.dailyLife.version,dailyDay:a.dailyLife.day},AFTER);
  assert.equal(a.dailyLife.reputation,2);exactResources(a,{gold:746,wood:605,stone:650,marble:120,wheat:100});
  const pick={action:'choose',expectedRevision:0,beat:STORY_BEATS[0].id,choice:STORY_BEATS[0].choices[0],requestId:'emulator_story_choice_001'};
  const choices=await Promise.all([storyAction(first.store,A,pick,{now:AFTER}),storyAction(second.store,A,pick,{now:AFTER})]);
  assert.equal(choices.filter(r=>r.receipt.replayed).length,1);assert(choices.every(r=>r.revision===1));
  const otherStory=await storyAction(second.store,B,{action:'open'},{now:AFTER});assert.equal(otherStory.revision,0);
  const nextStory=await weeklyStoryAction(first.store,A,{action:'open'},{now:AFTER});assert(!nextStory.nextChapterPublished);
  b=await snapshot(second,B,AFTER);exactResources(b,STARTER);assert.equal(b.dailyLife.reputation,0);
  assert.equal(b.production.hiredWorkers,0);assert.equal(b.ownRevision,1);
  console.log('PASS real production receipt (simulated five server minutes), NPC market, daily and weekly-v1 isolation.');
  // Tear down both process-local clients to discard route hints/connection,
  // then independently read durable Firestore records via a fresh named app.
  await close(first);await close(second);
  const reconnect=await newSession('reconnected');
  const aa=await snapshot(reconnect,A,AFTER),bb=await snapshot(reconnect,B,AFTER);
  exactResources(aa,{gold:746,wood:605,stone:650,marble:120,wheat:100});exactResources(bb,STARTER);
  assert.equal(aa.ownRevision,9);assert.equal(bb.ownRevision,1);assert.equal(aa.dailyLife.reputation,2);
  assert(aa.starterPack.claimed&&bb.starterPack.claimed);
  assert.equal(aa.memberCount,2);assert.equal(aa.plots[aa.ownSeat].homeTier,2);assert.equal(bb.plots[bb.ownSeat].homeTier,1);
  assert(!JSON.stringify(aa).includes(B));assert(!JSON.stringify(bb).includes(A));
  const storyAfter=await storyAction(reconnect.store,A,{action:'open'},{now:AFTER});assert.equal(storyAfter.revision,1);
  const p=await reconnect.db.doc(player(A)).get(),q=await reconnect.db.doc(player(B)).get();
  assert(p.exists&&q.exists);
  assert.equal(p.data().starterPackClaim.version,1);assert.equal(q.data().starterPackClaim.version,1);
  assert.equal(p.data().seat,aa.ownSeat);assert.equal(q.data().seat,bb.ownSeat);
  assert.notEqual(p.data().seat,q.data().seat);
  assert.equal(p.data().storyV1.revision,1);assert.equal(q.data().storyV1.revision,0);
  assert(p.data().updatedAt&&typeof p.data().updatedAt.toMillis==='function');
  console.log('PASS fresh named Admin reconnect, durable receipt/production/story/account read-back.');
 }catch(e){error=e}
 finally{
  try{
   if(cleanupAllowed){
    const available=sessions.find(s=>!s.closed)??await newSession('cleanup');
    await cleanup(available);
   }
  }catch(cleanupError){if(!error)error=cleanupError;else console.error('Local fixture cleanup also failed:',cleanupError.message)}
  for(const s of sessions)try{await close(s)}catch(closeError){if(!error)error=closeError;}
 }
 if(error)throw error;
 console.log('PASS REAL LOCAL FIRESTORE EMULATOR integration, demo project only; not a production or real-auth test.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length===3&&process.argv[2]==='--guard-self-test')guardSelfTest();
 else if(process.argv.length!==2)throw new Error('Unexpected integration arguments');
 else await runIntegration();
}
