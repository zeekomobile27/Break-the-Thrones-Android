// Private local administration tool. No deployed endpoints, no production credentials.
// Run only inside the already available isolated Firebase backend emulator.
const fs=require('node:fs');
const project='demo-break-the-thrones';
const localFirestore=['127.0.0.1:8080','localhost:8080'];
const localAuth=['127.0.0.1:9099','localhost:9099'];
if(process.env.GCLOUD_PROJECT!==project||process.env.FUNCTIONS_EMULATOR!=='true'||!localFirestore.includes(process.env.FIRESTORE_EMULATOR_HOST)||!localAuth.includes(process.env.FIREBASE_AUTH_EMULATOR_HOST)){
 console.error('COMPENSATION_ADMIN_LOCAL_ONLY');process.exit(1);
}
const actor=process.env.BTT_DEMO_COMPENSATION_ACTOR;
const args=process.argv.slice(2),kind=args[0];
let app,db;
(async()=>{
 const api=require('../lib/index'),{getApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
 app=getApp();db=getFirestore(app);const A=api.internalCompensationAdmin;
 if(app.options.projectId&&app.options.projectId!==project)throw Error('COMPENSATION_ADMIN_LOCAL_ONLY');
 let result;
 if(kind==='draft'&&args.length===3){
  const raw=fs.readFileSync(args[2],'utf8');if(raw.length>16384)throw Error('COMPENSATION_INVALID_SPEC');
  result=await A.createCompensationDraft(actor,args[1],JSON.parse(raw));
 }else if(['approve','revoke'].includes(kind)&&args.length===3&&/^[012]$/.test(args[2])){
  result=await A.reviewCompensation(actor,args[1],kind.toUpperCase(),Number(args[2]));
 }else if(kind==='inspect'&&args.length===2){
  result=await A.inspectCompensation(actor,args[1]);
 }else if(kind==='audit'&&args.length>=2&&args.length<=4){
  result=await A.compensationAuditPage(actor,args[1],args[2]==='-'||!args[2]?null:args[2],args[3]===undefined?40:Number(args[3]));
 }else throw Error('Usage: draft ID SPEC.json | approve ID REV | revoke ID REV | inspect ID | audit ID [CURSOR|-] [LIMIT]');
 console.log(JSON.stringify(result,null,2));
})().catch(e=>{console.error(e instanceof Error?e.message:'COMPENSATION_ADMIN_FAILED');process.exitCode=1;}).finally(async()=>{if(db)await db.terminate();if(app)await require('firebase-admin/app').deleteApp(app);});
