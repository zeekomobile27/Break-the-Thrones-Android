// Firebase emulator integration, real anonymous accounts; no production deployment.
const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const project='demo-break-the-thrones';
async function post(url,body,token){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error){const e=Error(JSON.stringify(d));e.status=d.error?.status;throw e;}return d;}
async function account(){const a=await post('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{returnSecureToken:true});return {token:a.idToken,call:async(name,data={})=>(await post(`http://127.0.0.1:5001/${project}/europe-west1/${name}`,{data},a.idToken)).result};}
// Real emulator only; the isolated fixture is written by this test process, never by a callable.
(async()=>{
 assert(['127.0.0.1:8080','localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST),'Firestore emulator required');
 assert(['127.0.0.1:9099','localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST),'Auth emulator required');
 const {initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
 const {realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
 const a=await account(),b=await account();const before=await a.call('syncState'),other=await b.call('syncState');
 const decoded=JSON.parse(Buffer.from(a.token.split('.')[1],'base64url').toString());const uid=decoded.user_id??decoded.sub;
 assert.equal(typeof uid,'string');assert(uid.length>0);
 const db=getFirestore(initializeApp({projectId:project})),realm=db.collection('demoRealms').doc('demo-realm-1'),player=db.collection('demoPlayers').doc(uid);
 // Only elevate the temporary isolated emulator realm; no production credentials.
 await db.runTransaction(async tx=>{
  const [r,p]=await Promise.all([tx.get(realm),tx.get(player)]);assert(p.exists&&r.exists);
  const data=r.data();tx.update(realm,{points:Math.max(data.points,realmThreshold(25)),revision:data.revision+1});
  const state=p.data();state.buildings.CASTLE=12;state.resources={wheat:100000,iron:100000,gold:100000};
  state.inventory.SPEED_BUILD_15M=2;state.production.pending={wheat:3000,iron:3000,gold:3000};tx.set(player,state);
 });
 let synced=await a.call('syncState');assert(synced.derived.season.realmLevel>=25);
 // Wait across the rare boundary instead of dropping a meaningful test.
 const left=synced.derived.season.endAtMs-synced.serverTimeMs;if(left<=90000){await new Promise(resolve=>setTimeout(resolve,left+1500));synced=await a.call('syncState');}
 const act=(x,action,operationId=randomUUID())=>a.call('gameAction',{operationId,expectedRevision:x.state.revision,action});
 const enrollment={type:'ENROLL_SEASON',season:'ROYAL_WORKS_V1',week:synced.derived.season.week},op=randomUUID();
 const race=await Promise.all([act(synced,enrollment,op),act(synced,enrollment,op)]);assert.equal(race.filter(x=>x.replayed).length,1);
 let x=await a.call('syncState');
 for(const building of ['FARM_1','MINE_1']){
  x=await act(x,{type:'UPGRADE_BUILDING',building});
  x=await act(x,{type:'SPEEDUP',jobId:x.state.jobs[0].id,item:'SPEED_BUILD_15M'});
 }
 x=await act(x,{type:'COLLECT'});assert.equal(x.derived.season.available,1);
 const row=x.derived.courtRewards.entries.find(e=>e.group==='SEASON');assert(row);
 const claimId=randomUUID();const grants=await Promise.all([act(x,row.action,claimId),act(x,row.action,claimId)]);
 assert.equal(grants.filter(r=>r.replayed).length,1);const after=await a.call('syncState');assert.equal(after.derived.season.available,0);
 assert.equal((await b.call('syncState')).derived.season.active,null);
 await assert.rejects(act(after,row.action),e=>e.status==='FAILED_PRECONDITION');
 console.log('PASS BTT_SEASON_EMULATOR: real transactions, fixed claim, account isolation and replay');
})().catch(e=>{console.error(e);process.exitCode=1;});
