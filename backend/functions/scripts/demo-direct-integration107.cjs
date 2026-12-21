// Companion integration route for environments unable to run the Functions IPC worker.
// Real local Auth tokens + Firestore transactions/rules; direct callable handler invocation.
// This is not a substitute for the HTTP Functions emulator suite in GitHub.
const assert=require('node:assert/strict');
const project='demo-break-the-thrones';
const local=(v,host,port)=>!v||v===host+':'+port||v==='localhost:'+port;
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!==project||
 !local(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1',8080)||
 !local(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1',9099))throw Error('DEMO_107_ISOLATION_REQUIRED');
let app,db;
(async()=>{
 await fetch('http://127.0.0.1:8080/',{signal:AbortSignal.timeout(3000)});
 await fetch('http://127.0.0.1:9099/',{signal:AbortSignal.timeout(3000)});
 Object.assign(process.env,{GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FUNCTIONS_EMULATOR:'true'});
 const api=require('../lib/index'),{getApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{getAuth}=require('firebase-admin/auth');
 app=getApp();db=getFirestore(app);assert.equal(app.options.projectId??process.env.GCLOUD_PROJECT,project);
 async function account(){
  const response=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({returnSecureToken:true})});
  assert(response.ok);const d=await response.json(),token=await getAuth(app).verifyIdToken(d.idToken);assert.equal(token.uid,d.localId);
  return {token:d.idToken,call:async(name,data={})=>{
   try{return await api[name].run({auth:{uid:token.uid,token},data});}
   catch(e){e.status=e.code?.toUpperCase().replaceAll('-','_');throw e;}
  }};
 }
 const {exerciseKingdom}=require('./demo-kingdom52.cjs'),{exerciseCaravan}=require('./demo-caravan-plan107.cjs');
 const a=await account(),{source,destination}=await exerciseKingdom(a);
 for(const realm of [source,destination]){
  const url='http://127.0.0.1:8080/v1/projects/'+project+'/databases/(default)/documents/demoRealms/'+realm+'/governance/royalCourt';
  assert.equal((await fetch(url,{headers:{Authorization:'Bearer '+a.token}})).status,403);
 }
 console.log('PASS 107 DIRECT FIREBASE: real Auth and Firestore transactions/rules, free transfer, replay, denied second transfer and relocation');
 const [b,c]=await Promise.all([account(),account()]);await exerciseCaravan(b.call,c.call);
 console.log('PASS 107 DIRECT FIREBASE: real Auth and Firestore transactions, caravan plan, journal, distinct accounts and cancellation');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(db)await db.terminate();if(app)await require('firebase-admin/app').deleteApp(app);});
