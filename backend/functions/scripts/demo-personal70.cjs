// Existing isolated Firebase integration job only; never accesses a real project.
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const project='demo-break-the-thrones';
if((process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!==project)||(process.env.FIRESTORE_EMULATOR_HOST&&!['127.0.0.1:8080','localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST))||(process.env.FIREBASE_AUTH_EMULATOR_HOST&&!['127.0.0.1:9099','localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST)))throw Error('DEMO_PERSONAL_ISOLATION_REQUIRED');
let app,db;
(async()=>{
 await fetch('http://127.0.0.1:8080/',{signal:AbortSignal.timeout(3000)});
 await fetch('http://127.0.0.1:9099/',{signal:AbortSignal.timeout(3000)});
 Object.assign(process.env,{GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FUNCTIONS_EMULATOR:'true'});
 const api=require('../lib/index'),{getApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
 app=getApp();db=getFirestore(app);assert.equal(app.options.projectId??process.env.GCLOUD_PROJECT,project);
 const {initialState,applyAction}=require('../lib/engine'),{personalDeadline,personalDeadlineKey}=require('../lib/personalDeadlines');
 const now=Date.now(),past=now-120000,uid='personal70-'+randomUUID(),realm='demo-realm-3',ref=db.collection('demoPlayers').doc(uid),work=db.collection('demoRealms').doc(realm).collection('personalDeadlines').doc(personalDeadlineKey(uid));
 const s=initialState(past);s.kingdom={id:realm,freeUsed:false,assignedAtMs:past,lastTransferAtMs:null,lastRelocateAtMs:null};
 const accepted=applyAction(s,{type:'RESEARCH',branch:'ECONOMY'},randomUUID(),past);assert(accepted.jobs[0].endsAtMs<now);
 const batch=db.batch();batch.create(ref,accepted);batch.create(work,personalDeadline(uid,realm,accepted));await batch.commit();
 const results=await Promise.all(Array.from({length:5},()=>api.internalPersonalMaintenance.runPersonalDeadlineBatch(realm)));
 assert.equal(results.reduce((n,x)=>n+x.failed,0),0);
 assert.equal(results.reduce((n,x)=>n+x.settled,0),1);
 assert.equal(results.reduce((n,x)=>n+x.completedJobs,0),1);
 const settled=(await ref.get()).data();assert.equal(settled.research.ECONOMY,1);assert.equal(settled.jobs.length,0);assert(!(await work.get()).exists);
 const auth={uid},box=await api.getRoyalDispatches.run({auth,data:{}});assert.equal(box.unread,1);
 const request={auth,data:{id:box.messages[0].id,status:'READ',revision:box.revision}};
 const replies=await Promise.all(Array.from({length:5},()=>api.royalDispatchAction.run(request)));
 assert.equal(replies.filter(x=>!x.replayed).length,1);assert.equal((await api.getRoyalDispatches.run({auth,data:{}})).unread,0);
 assert.deepEqual((await ref.get()).data(),settled);
 console.log('PASS BTT_PERSONAL_EMULATOR: real concurrent Firestore deadline and mailbox transactions, one completion and one acknowledgment');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(db)await db.terminate();if(app)await require('firebase-admin/app').deleteApp(app);});
