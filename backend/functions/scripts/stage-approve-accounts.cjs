// Owner-only CLI. This file is not a callable and never creates accounts.
const {access}=require('../lib/stageAccess');
const project=process.env.BTT_STAGE_PROJECT;
if(!project||process.argv[2]!==project||process.argv.length!==3&&!(process.argv.length===4&&process.argv[3]==='--apply')||
   Object.keys(process.env).some(k=>/EMULATOR_HOST$/.test(k))||process.env.FUNCTIONS_EMULATOR==='true'||
   (process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!==project)||
   (process.env.GOOGLE_CLOUD_PROJECT&&process.env.GOOGLE_CLOUD_PROJECT!==project))throw Error('STAGE_EXPLICIT_PROJECT_REQUIRED');
const cfg=access({BTT_STAGE_ENABLED:'true',BTT_STAGE_PROJECT:project,GCLOUD_PROJECT:project,BTT_STAGE_UIDS:process.env.BTT_STAGE_UIDS});
if(cfg.mode!=='STAGE'||cfg.uids.size<2)throw Error('STAGE_TWO_VERIFIED_ACCOUNTS_REQUIRED');
const {initializeApp,applicationDefault}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const app=initializeApp({projectId:project,credential:applicationDefault()});
const auth=getAuth(app);
(async()=>{
 const accounts=await Promise.all([...cfg.uids].map(uid=>auth.getUser(uid)));
 if(accounts.some(u=>!u.emailVerified||u.disabled||!u.email||!u.providerData.some(p=>p.providerId==='password'||p.providerId==='google.com')))throw Error('STAGE_ACCOUNT_NOT_VERIFIED');
 if(process.argv[3]==='--apply'){
  for(const u of accounts)await auth.setCustomUserClaims(u.uid,{...u.customClaims,bttStage:true});
  console.log('Approved '+accounts.length+' verified accounts in isolated Stage. Sign in again to refresh claims.');
 }else console.log('Read-only verification: '+accounts.length+' accounts eligible. No claims changed.');
})().catch(()=>{console.error('Stage account verification/approval failed; check isolated project, credentials and verification.');process.exitCode=1;});
