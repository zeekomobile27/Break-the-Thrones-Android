const fs=require('node:fs'),path=require('node:path'),test=require('node:test');
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,updateDoc,deleteDoc,collection,getDocs}=require('firebase/firestore');
test('final live rules deny every direct client read/write, even owner and claims',async t=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local emulator required');
 const env=await initializeTestEnvironment({projectId:'demo-break-the-thrones',firestore:{rules:fs.readFileSync(path.join(__dirname,'../backend/firestore.live.rules'),'utf8')}});
 t.after(()=>env.cleanup());
 const rows=['livePlayers/rules114-a','liveRealms/rules114-realm','liveAccounts/rules114-a','liveAccounts/rules114-a/profileReceipts/rules114-op','liveDeletionRequests/rules114-a','users/rules114-a','users/rules114-a/saves/current','users/rules114-a/playerProfile/current','demoPlayers/rules114-a'];
 await env.withSecurityRulesDisabled(async c=>{for(const row of rows)await setDoc(doc(c.firestore(),row),{probe:true});});
 const contexts=[env.unauthenticatedContext(),env.authenticatedContext('rules114-b'),env.authenticatedContext('rules114-a',{email_verified:true,bttLive:true,admin:true,firebase:{sign_in_provider:'google.com'}})];
 for(const c of contexts){const db=c.firestore();for(const row of rows){const d=doc(db,row);await assertFails(getDoc(d));await assertFails(setDoc(d,{probe:false}));await assertFails(updateDoc(d,{probe:false}));await assertFails(deleteDoc(d));}await assertFails(getDocs(collection(db,'livePlayers')));}
});

test('115 transition preserves legacy owner rights but denies direct live state',async t=>{
 const env=await initializeTestEnvironment({projectId:'demo-break-the-thrones',firestore:{rules:fs.readFileSync(path.join(__dirname,'../backend/firestore.transition115.rules'),'utf8')}});
 t.after(()=>env.cleanup());
 const uid='rules115-owner',other='rules115-other';
 await env.withSecurityRulesDisabled(async c=>{
  await setDoc(doc(c.firestore(),'users/'+uid),{ownerUid:uid,deletionPending:false});
  await setDoc(doc(c.firestore(),'livePlayers/'+uid),{probe:true});
  await setDoc(doc(c.firestore(),'liveRealms/demo-realm-1'),{probe:true});
 });
 const attrs={email_verified:true,firebase:{sign_in_provider:'google.com'}};
 for(const context of [env.unauthenticatedContext(),env.authenticatedContext(other,attrs),env.authenticatedContext(uid,attrs)]){
  const db=context.firestore();
  for(const row of ['livePlayers/'+uid,'liveRealms/demo-realm-1','liveAccounts/'+uid,'liveDeletionRequests/'+uid]){
   const d=doc(db,row);await assertFails(getDoc(d));await assertFails(setDoc(d,{gold:999999}));
  }
 }
 const own=env.authenticatedContext(uid,attrs).firestore();
 const {assertSucceeds}=require('@firebase/rules-unit-testing');
 await assertSucceeds(getDoc(doc(own,'users/'+uid)));
 await assertFails(getDoc(doc(env.authenticatedContext(other,attrs).firestore(),'users/'+uid)));
});
