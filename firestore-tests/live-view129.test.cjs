const fs=require('node:fs'),path=require('node:path'),test=require('node:test');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,getDoc,setDoc,updateDoc,deleteDoc,collection,getDocs,query,limit}=require('firebase/firestore');
test('129: same-realm sanitized display only; no cross-kingdom, raw data or client writes',async t=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Local rules emulator required');
 const project='break-the-thrones',uid='rules129-a',other='rules129-b',foreign='rules129-c',disabled='rules129-d',r='demo-realm-1',r2='demo-realm-2';
 const env=await initializeTestEnvironment({projectId:project,firestore:{rules:fs.readFileSync(path.join(__dirname,'../backend/firestore.live.rules'),'utf8')}});
 t.after(()=>env.cleanup());
 const token=(id,patch={})=>({aud:project,iss:'https://securetoken.google.com/'+project,sub:id,email_verified:true,firebase:{sign_in_provider:'google.com'},...patch});
 const auth=(id,patch)=>env.authenticatedContext(id,token(id,patch)).firestore();
 const pulse={version:1,event:'12345678-1234-1234-1234-123456789012',atMs:100,revision:null,activeUntilMs:null,mailChanged:false,profileChanged:false};
 const city='liveRealms/'+r+'/cityVisuals/10_10',city2='liveRealms/'+r2+'/cityVisuals/11_11';
 const publicPaths=['boards/0','traffic/0','sectors/0_0','lands/0_0','contests/0_0'].map(k=>'liveViewRealms/'+r+'/'+k);
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  for(const [id,realm] of [[uid,r],[other,r],[foreign,r2],[disabled,r]]){
   await setDoc(doc(db,'liveAccounts/'+id),{ownerUid:id,deletionPending:id===disabled});
   await setDoc(doc(db,'livePlayers/'+id),{home:{realm,x:10,y:10},gold:100});
   await setDoc(doc(db,'liveViewPlayers/'+id),pulse);
  }
  for(const p of [city,city2,...publicPaths,'liveRealms/'+r+'/cityOwners/10_10','liveRealms/'+r+'/longTraffic/private','liveRealms/'+r+'/chunks/0_0/cells/10_10'])await setDoc(doc(db,p),{probe:true});
 });
 const a=auth(uid),b=auth(other),c=auth(foreign);
 for(const db of [a,b]){
  await assertSucceeds(getDoc(doc(db,city)));
  await assertSucceeds(getDocs(query(collection(db,'liveRealms/'+r+'/cityVisuals'),limit(501))));
  await assertFails(getDocs(collection(db,'liveRealms/'+r+'/cityVisuals')));
  await assertFails(getDocs(query(collection(db,'liveRealms/'+r+'/cityVisuals'),limit(502))));
  for(const p of publicPaths)await assertSucceeds(getDoc(doc(db,p)));
  for(const p of [city,...publicPaths]){await assertFails(setDoc(doc(db,p),{probe:false}));await assertFails(updateDoc(doc(db,p),{probe:false}));await assertFails(deleteDoc(doc(db,p)));}
  for(const p of ['liveRealms/'+r+'/cityOwners/10_10','liveRealms/'+r+'/longTraffic/private','liveRealms/'+r+'/chunks/0_0/cells/10_10','livePlayers/'+uid,'liveAccounts/'+uid])await assertFails(getDoc(doc(db,p)));
 }
 await assertSucceeds(getDoc(doc(a,'liveViewPlayers/'+uid)));
 await assertFails(getDoc(doc(b,'liveViewPlayers/'+uid)));
 await assertFails(getDocs(collection(a,'liveViewPlayers')));
 await assertFails(setDoc(doc(a,'liveViewPlayers/'+uid),pulse));
 await assertFails(getDoc(doc(a,city2)));
 await assertSucceeds(getDoc(doc(c,city2)));
 for(const db of [c,auth(disabled),auth(uid,{email_verified:false}),auth(uid,{firebase:{sign_in_provider:'password'}}),env.unauthenticatedContext().firestore()]){
  await assertFails(getDoc(doc(db,city)));for(const p of publicPaths)await assertFails(getDoc(doc(db,p)));
 }
});
