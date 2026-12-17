// Local administrator only; no new Firebase rules or callable. Usage: node scripts/set-royal-calendar46.cjs calendar.json 0
const fs=require('node:fs'),{initializeApp}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{nextCalendar}=require('../lib/occasions');
(async()=>{
 if(process.env.GCLOUD_PROJECT!=='demo-break-the-thrones'||! /^(127\.0\.0\.1|localhost):[0-9]+$/.test(process.env.FIRESTORE_EMULATOR_HOST??''))throw Error('EMULATOR_ONLY');
 if(process.argv.length!==4||!/^\d+$/.test(process.argv[3]))throw Error('Usage: calendar.json expectedRevision');
 const raw=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),expected=Number(process.argv[3]);
 initializeApp({projectId:'demo-break-the-thrones'});const db=getFirestore(),ref=db.collection('demoRealms').doc('demo-realm-1').collection('configuration').doc('royalOccasions');
 const result=await db.runTransaction(async tx=>{const old=await tx.get(ref);const next=nextCalendar(old.exists?old.data():undefined,raw,expected,Date.now());tx.set(ref,next);return next;});
 console.log(JSON.stringify(result,null,2));await db.terminate();
})().catch(e=>{console.error(e.message);process.exitCode=1;});
