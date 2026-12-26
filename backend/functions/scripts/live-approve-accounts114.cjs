// Owner-operated Cloud Shell only. Dry-run by default; never prints private UIDs.
const {initializeApp,applicationDefault}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const project='break-the-thrones';
(async()=>{
 const args=process.argv.slice(2);
 if(!args.includes('--project='+project)||args.some(a=>!['--project='+project,'--apply'].includes(a)))throw Error('Explicit original project required');
 const ids=JSON.parse(process.env.BTT_LIVE_UIDS||'[]');
 if(!Array.isArray(ids)||ids.length<2||ids.length>20||ids.some(x=>typeof x!=='string'||!/^[-a-zA-Z0-9_]{1,128}$/.test(x)||/^(internal-|practice-|demo-)/i.test(x))||new Set(ids).size!==ids.length)throw Error('Invalid approved account list');
 if(Object.keys(process.env).some(k=>k.endsWith('EMULATOR_HOST')))throw Error('Emulator environment rejected');
 const app=initializeApp({credential:applicationDefault(),projectId:project}),auth=getAuth(app),db=getFirestore(app);
 const verified=[];
 for(const uid of ids){
  const user=await auth.getUser(uid);
  if(user.disabled||!user.emailVerified||!user.providerData.some(p=>p.providerId==='google.com'))throw Error('Account is not an active verified Google account');
  const [legacy,live]=await Promise.all([db.doc('users/'+uid).get(),db.doc('liveAccounts/'+uid).get()]);
  if([legacy,live].some(d=>d.exists&&(d.data().ownerUid!==uid||d.data().deletionPending!==false)))throw Error('Account is disabled or inconsistent');
  verified.push(user);
 }
 if(args.includes('--apply'))for(const user of verified)await auth.setCustomUserClaims(user.uid,{...user.customClaims,bttLive:true});
 console.log((args.includes('--apply')?'Approved':'Dry-run verified')+' '+verified.length+' accounts; no gameplay data changed.');
})().catch(e=>{console.error('Account approval stopped: '+(e.code||'validation failed'));process.exitCode=1;});
