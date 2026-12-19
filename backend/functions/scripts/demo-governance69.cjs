// Integration test for the EXISTING isolated Firebase emulator job only.
// Never deploys, uses credentials, accepts remote hosts, or mutates a real project.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
const sameProject=process.env.GCLOUD_PROJECT===undefined||process.env.GCLOUD_PROJECT===project;
const sameFirestore=process.env.FIRESTORE_EMULATOR_HOST===undefined||['127.0.0.1:8080','localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST);
const sameAuth=process.env.FIREBASE_AUTH_EMULATOR_HOST===undefined||['127.0.0.1:9099','localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST);
if(!sameProject||!sameFirestore||!sameAuth){console.error('DEMO_GOVERNANCE_ISOLATION_REQUIRED');process.exit(1);}
let app,db;
(async()=>{
 await fetch('http://127.0.0.1:8080/',{signal:AbortSignal.timeout(3000)});
 await fetch('http://127.0.0.1:9099/',{signal:AbortSignal.timeout(3000)});
 Object.assign(process.env,{GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FUNCTIONS_EMULATOR:'true'});
 const api=require('../lib/index'),{getApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
 app=getApp();db=getFirestore(app);assert.equal(app.options.projectId??process.env.GCLOUD_PROJECT,project);
 const realm='demo-realm-3',r=db.collection('demoRealms').doc(realm);
 const palace=r.collection('governance').doc('palace'),court=r.collection('governance').doc('royalCourt');
 // Dedicated empty third-realm fixture; never overwrite prior data.
 assert(!(await r.get()).exists,'integration fixture realm was already occupied');
 assert(!(await palace.get()).exists);assert(!(await court.get()).exists);
 const P=require('../lib/palace'),R=require('../lib/realm'),O=require('../lib/occasions'),Q=require('../lib/occasionForecasts');
 const now=Date.now(),current=R.palaceWindow(now,10),week=current.endAtMs<=now?current.weekId:current.weekId-1,end=P.palaceEndOf(week),start=end-14400000;
 let ledger=P.emptyPalace();
 for(const [i,id] of ['1'.repeat(64),'2'.repeat(64)].entries()){
  const joined=P.updatePalace(ledger,undefined,'JOIN',week,id,1000,10,start,1000,{tag:'TST'});
  ledger=P.updatePalace(joined.ledger,joined.member,'RECORD',week,id,1000,10,start+1000,1100+i*100).ledger;
 }
 const w=O.defaultCalendar(now).filter(x=>x.endAtMs<=now).at(-1);assert(w);
 const id=O.windowId(w),forecast=r.collection('occasionForecasts').doc(id),finalRef=r.collection('occasionFinals').doc(id);
 assert(!(await forecast.get()).exists);assert(!(await finalRef.get()).exists);
 const enrollment={...w,id,joinedAtMs:w.startAtMs,progress:{},achieved:0};
 const f=Q.updateOccasionForecast(undefined,realm,enrollment,'3'.repeat(64),2,w.startAtMs).forecast;
 const batch=db.batch();batch.create(palace,ledger);batch.create(forecast,f);await batch.commit();
 const results=await Promise.all(Array.from({length:4},()=>api.internalGovernanceMaintenance.runGovernanceDeadlineBatch(realm)));
 assert.equal(results.reduce((n,x)=>n+x.palaceClosed,0),1);assert.equal(results.reduce((n,x)=>n+x.reignsStarted,0),1);assert.equal(results.reduce((n,x)=>n+x.occasionsClosed,0),1);
 assert.equal(results.reduce((n,x)=>n+x.palaceFailed+x.failed,0),0);
 const archive=(await palace.collection('archives').doc(String(week)).get()).data();assert.equal(archive.closedAtMs,end);assert.equal(archive.winningTag,'TST');assert.equal(archive.winningPoints,300);
 assert.equal((await court.get()).data().startsAtMs,end);assert.deepEqual((await finalRef.get()).data().tiers,[1,1,0]);assert(!(await forecast.get()).exists);
 const preserved=await api.internalGovernanceMaintenance.runGovernanceDeadlineBatch(realm);assert.equal(preserved.palaceClosed,0);assert.equal(preserved.occasionsClosed,0);
 console.log('PASS BTT_GOVERNANCE_EMULATOR: actual concurrent Firestore transactions, palace/court cutoff and immutable occasion archive');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(db)await db.terminate();if(app)await require('firebase-admin/app').deleteApp(app);});
