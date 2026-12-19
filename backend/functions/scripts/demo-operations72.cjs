// Real transaction integration in existing backend CI only (run after prior scenarios).
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const project='demo-break-the-thrones',localDb=['127.0.0.1:8080','localhost:8080'],localAuth=['127.0.0.1:9099','localhost:9099'];
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!==project||process.env.FIRESTORE_EMULATOR_HOST&&!localDb.includes(process.env.FIRESTORE_EMULATOR_HOST)||process.env.FIREBASE_AUTH_EMULATOR_HOST&&!localAuth.includes(process.env.FIREBASE_AUTH_EMULATOR_HOST))throw Error('OPERATIONS_DEMO_ISOLATION_REQUIRED');
let app,db;
(async()=>{
 await fetch('http://127.0.0.1:8080/',{signal:AbortSignal.timeout(3000)});
 await fetch('http://127.0.0.1:9099/',{signal:AbortSignal.timeout(3000)});
 Object.assign(process.env,{GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FUNCTIONS_EMULATOR:'true',BTT_DEMO_CONTENT_ROLES:JSON.stringify({'integration-issuer':'ISSUER','integration-reviewer':'REVIEWER','integration-auditor':'AUDITOR'})});
 const api=require('../lib/index'),{getApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{LANES}=require('../lib/maintenance');
 app=getApp();db=getFirestore(app);assert.equal(app.options.projectId??project,project);
 const S=api.internalScheduledMaintenance,A=api.internalContentAdmin,realm='demo-realm-3',ref=db.collection('demoRealms').doc(realm).collection('configuration').doc('royalOccasions');
 const id=randomUUID(),before=await ref.get(),revision=before.exists?before.data().revision:0,day=86400000,start=Date.now()+14*day;
 const input=[{template:'HARVEST_FAIR_V1',startAtMs:start,endAtMs:start+2*day}];
 const drafts=await Promise.all(Array.from({length:4},()=>A.draftCalendar('integration-issuer',realm,id,revision,input)));
 assert.equal(drafts.filter(x=>!x.replayed).length,1);
 assert.equal((await ref.get()).data()?.revision??0,revision);
 const approved=await Promise.all(Array.from({length:4},()=>A.approveCalendar('integration-reviewer',realm,id)));
 assert.equal(approved.filter(x=>!x.replayed).length,1);
 assert.equal((await ref.get()).data().revision,revision+1);
 assert.equal((await A.inspectCalendar('integration-auditor',realm,id)).publication.reviewer,'integration-reviewer');
 const ticks=await Promise.all(Array.from({length:5},()=>S.runMaintenanceTick(4,1)));
 const results=ticks.flatMap(x=>x.results),keys=results.map(x=>x.id+':'+x.epoch);
 assert(results.length>0);assert.equal(new Set(keys).size,keys.length);
 assert(results.every(r=>r.status==='OK'||r.status==='RETRY'||r.status==='LEASE_LOST'));
 const health=await S.maintenanceHealth();assert.equal(health.lanes.length,LANES.length);assert(health.lanes.every(l=>l.status!=='INTEGRITY_ERROR'));
 console.log('PASS BTT_OPERATIONS_EMULATOR72: real concurrent draft/review and bounded lane claims with persisted health');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(db)await db.terminate();if(app)await require('firebase-admin/app').deleteApp(app);});
