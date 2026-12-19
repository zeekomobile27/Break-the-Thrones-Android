// Private local tool; no cloud endpoints, no live service or billing.
const fs=require('node:fs'),{setTimeout:delay}=require('node:timers/promises');
const project='demo-break-the-thrones';
if(process.env.GCLOUD_PROJECT!==project||process.env.FUNCTIONS_EMULATOR!=='true'||!['127.0.0.1:8080','localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST)||!['127.0.0.1:9099','localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST)){
 console.error('OPERATIONS_LOCAL_ONLY');process.exit(1);
}
const args=process.argv.slice(2),kind=args[0],actor=process.env.BTT_DEMO_CONTENT_ACTOR;
let app,db,stop=false;const controller=new AbortController();
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{stop=true;controller.abort();});
const emit=x=>console.log(JSON.stringify(x));
(async()=>{
 const api=require('../lib/index'),{getApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore');
 app=getApp();db=getFirestore(app);if(app.options.projectId&&app.options.projectId!==project)throw Error('OPERATIONS_LOCAL_ONLY');
 const S=api.internalScheduledMaintenance,A=api.internalContentAdmin;
 if(kind==='health'&&args.length===1)emit(await S.maintenanceHealth());
 else if(kind==='tick'&&args.length<=3)emit(await S.runMaintenanceTick(args[1]===undefined?undefined:Number(args[1]),args[2]===undefined?undefined:Number(args[2])));
 else if(kind==='serve'&&args.length<=2){
  const interval=args[1]===undefined?5000:Number(args[1]);if(!Number.isSafeInteger(interval)||interval<5000||interval>60000)throw Error('OPERATIONS_INTERVAL_INVALID');
  while(!stop){
   let wait=interval;
   try{emit(await S.runMaintenanceTick());}catch(e){console.error('OPERATIONS_TICK_FAILED',e.message);wait=Math.max(30000,interval);}
   if(!stop)try{await delay(wait,undefined,{signal:controller.signal});}catch(e){if(!stop)throw e;}
  }
 }else if(kind==='calendar-draft'&&args.length===5&&/^\d+$/.test(args[3])){
  const raw=fs.readFileSync(args[4],'utf8');if(raw.length>16384)throw Error('CONTENT_INVALID_SCHEDULE');
  emit(await A.draftCalendar(actor,args[1],args[2],Number(args[3]),JSON.parse(raw)));
 }else if(kind==='calendar-approve'&&args.length===3)emit(await A.approveCalendar(actor,args[1],args[2]));
 else if(kind==='calendar-inspect'&&args.length===3)emit(await A.inspectCalendar(actor,args[1],args[2]));
 else throw Error('Usage: health | tick [LANES] [BATCH] | serve [INTERVAL_MS] | calendar-draft REALM ID REV FILE.json | calendar-approve REALM ID | calendar-inspect REALM ID');
})().catch(e=>{console.error(e.message);process.exitCode=1;}).finally(async()=>{if(db)await db.terminate();if(app)await require('firebase-admin/app').deleteApp(app);});
