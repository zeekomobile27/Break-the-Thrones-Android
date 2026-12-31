// Manual local Auth emulator integration; never included in normal npm test.
// No production callable, project, real email, user credential or network.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {request as localHttp,Agent as LocalAgent} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

const PROJECT='demo-lotv-offline',HOST='127.0.0.1:9099';
const projectVars=['GOOGLE_CLOUD_PROJECT','GCP_PROJECT','FIREBASE_PROJECT','GOOGLE_CLOUD_QUOTA_PROJECT'];
const credentialVars=['FIREBASE_CONFIG','GOOGLE_APPLICATION_CREDENTIALS','GOOGLE_APPLICATION_CREDENTIALS_JSON',
 'FIREBASE_TOKEN','GOOGLE_OAUTH_ACCESS_TOKEN','GOOGLE_ACCESS_TOKEN','CLOUDSDK_AUTH_ACCESS_TOKEN',
 'CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE','GCLOUD_KEYFILE_JSON','GOOGLE_CLOUD_KEYFILE_JSON','FIREBASE_SERVICE_ACCOUNT'];
const PATH_CONFIG='/emulator/v1/projects/'+PROJECT+'/config';
const PATH_SIGNIN='/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-lotv-offline-fixture';
const PATH_ANON='/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-lotv-offline-fixture';

export function requireLocalAuthEmulator(env=process.env){
 // Fail before dynamic Admin import or any HTTP request. Exact strings,
 // never DNS resolution or matching a host suffix.
 if(env.FIREBASE_AUTH_EMULATOR_HOST!==HOST)throw new Error('AUTH_EMULATOR_GUARD: require FIREBASE_AUTH_EMULATOR_HOST='+HOST);
 if(env.GCLOUD_PROJECT!==PROJECT)throw new Error('AUTH_EMULATOR_GUARD: require GCLOUD_PROJECT='+PROJECT);
 for(const k of projectVars)if(env[k]!==undefined&&env[k]!==''&&env[k]!==PROJECT)
  throw new Error('AUTH_EMULATOR_GUARD: conflicting project environment '+k);
 for(const k of credentialVars)if(env[k]!==undefined&&env[k]!=='')
  throw new Error('AUTH_EMULATOR_GUARD: unset credential/config environment '+k);
 if(env.FIRESTORE_EMULATOR_HOST!==undefined&&env.FIRESTORE_EMULATOR_HOST!==''&&env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8089')
  throw new Error('AUTH_EMULATOR_GUARD: conflicting nonlocal Firestore emulator environment');
 return Object.freeze({projectId:PROJECT,host:HOST});
}
export function guardSelfTest(){
 const good={FIREBASE_AUTH_EMULATOR_HOST:HOST,GCLOUD_PROJECT:PROJECT,GOOGLE_CLOUD_PROJECT:PROJECT};
 assert.deepEqual(requireLocalAuthEmulator(good),{projectId:PROJECT,host:HOST});
 for(const x of [undefined,'localhost:9099','[::1]:9099','127.0.0.2:9099','127.0.0.1:9098',
  'https://127.0.0.1:9099','127.0.0.1:9099/path','identitytoolkit.googleapis.com:443',' 127.0.0.1:9099'])
  assert.throws(()=>requireLocalAuthEmulator({...good,FIREBASE_AUTH_EMULATOR_HOST:x}),/AUTH_EMULATOR_GUARD/);
 for(const x of [undefined,'','break-the-thrones','demo-other','demo-lotv-offline '])
  assert.throws(()=>requireLocalAuthEmulator({...good,GCLOUD_PROJECT:x}),/AUTH_EMULATOR_GUARD/);
 for(const k of projectVars)assert.throws(()=>requireLocalAuthEmulator({...good,[k]:'other-project'}),/AUTH_EMULATOR_GUARD/);
 for(const k of credentialVars)assert.throws(()=>requireLocalAuthEmulator({...good,[k]:'synthetic-fixture-only'}),/AUTH_EMULATOR_GUARD/);
 assert.throws(()=>requireLocalAuthEmulator({...good,FIRESTORE_EMULATOR_HOST:'firestore.googleapis.com:443'}),/AUTH_EMULATOR_GUARD/);
 console.log('PASS pure local Auth emulator guard (no Admin initialization or network).');
}
function clearProxyForThisProcess(){
 // Direct exclusive loopback connections; only this process is affected.
 for(const k of ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy','GRPC_PROXY','grpc_proxy'])
  delete process.env[k];
 process.env.NO_PROXY='127.0.0.1';process.env.no_proxy='127.0.0.1';process.env.NODE_USE_ENV_PROXY='0';
}
async function localJson(path,payload=null){
 requireLocalAuthEmulator();
 assert([PATH_CONFIG,PATH_SIGNIN,PATH_ANON].includes(path));
 assert.equal(path===PATH_CONFIG,payload===null);
 const body=payload===null?null:JSON.stringify(payload);
 // Only a fixed allowlisted emulator endpoint on the literal local socket.
 // No redirects, no external REST key, no printed token/response/password.
 return new Promise((resolve,reject)=>{
  const agent=new LocalAgent({keepAlive:false});
  const req=localHttp({hostname:'127.0.0.1',port:9099,path,agent,
   method:body===null?'GET':'POST',
   headers:body===null?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{
   let data='';res.setEncoding('utf8');
   res.on('data',s=>{
    if(data.length+s.length>128_000)res.destroy(new Error('AUTH_EMULATOR_LOCAL: oversized response'));
    else data+=s;
   });
   res.on('error',()=>{agent.destroy();reject(new Error('AUTH_EMULATOR_LOCAL: response failed'))});
   res.on('end',()=>{
    agent.destroy();
    if(res.statusCode!==200)return reject(new Error('AUTH_EMULATOR_LOCAL: REST HTTP '+res.statusCode));
    try{resolve(JSON.parse(data));}catch{reject(new Error('AUTH_EMULATOR_LOCAL: invalid JSON response'))}
   });
  });
  req.setTimeout(5000,()=>req.destroy(new Error('AUTH_EMULATOR_LOCAL: timeout')));
  req.on('error',()=>{agent.destroy();reject(new Error('AUTH_EMULATOR_LOCAL: local request failed'));});
  if(body!==null)req.write(body);req.end();
 });
}

export async function runAuthIntegration(){
 const guarded=requireLocalAuthEmulator();
 clearProxyForThisProcess();
 // Known emulator-only configuration endpoint, read-only and project exact.
 const config=await localJson(PATH_CONFIG);
 assert(config&&typeof config==='object'&&!Array.isArray(config),'local Auth emulator config not observed');
 const {initializeApp,deleteApp}=await import('firebase-admin/app');
 const {getAuth}=await import('firebase-admin/auth');
 const {verifiedAccountUid}=await import('../src/firestore-adapter.mjs');
 const run=randomUUID().replaceAll('-','');
 const app=initializeApp({projectId:PROJECT},'lotv-auth-fixture-'+run);
 assert.equal(app.options.projectId,PROJECT);
 const auth=getAuth(app);
 const owned=new Map();
 const password='FixtureOnly-'+randomUUID(); // ephemeral synthetic emulator-only password, never printed
 const fixtureUid=tag=>'auth-fixture-'+tag+'-'+run;
 const fixtureEmail=tag=>'auth-fixture-'+tag+'-'+run+'@example.invalid';
 let stage='initial',failure=null;
 const confirmGuard=()=>assert.deepEqual(requireLocalAuthEmulator(),guarded);
 async function create(tag,verified){
  confirmGuard();
  const uid=fixtureUid(tag),email=fixtureEmail(tag);
  // Random known UID, precheck no existing fixture record. Only successfully
  // created synthetic identities are registered for exact cleanup.
  await assert.rejects(auth.getUser(uid),{code:'auth/user-not-found'});
  const user=await auth.createUser({uid,email,password,emailVerified:verified,disabled:false,displayName:'Local Auth Fixture '+tag});
  owned.set(uid,{email,anonymous:false});
  assert.equal(user.uid,uid);assert.equal(user.email,email);assert.equal(user.emailVerified,verified);
  return user;
 }
 async function decodedRequest(response,expectedUid,provider){
  confirmGuard();
  assert.equal(response.localId,expectedUid);
  assert.equal(typeof response.idToken,'string');assert(response.idToken.length>0);
  // Emulator-issued actual ID token; not a fabricated request.auth UID.
  // Default checkRevoked=false intentionally permits stale middleware claims;
  // the real verifiedAccountUid must independently recheck current user state.
  const token=await auth.verifyIdToken(response.idToken);
  assert.equal(token.uid,expectedUid);assert.equal(token.aud,PROJECT);
  assert.equal(token.iss,'https://securetoken.google.com/'+PROJECT);
  assert.equal(token.firebase.sign_in_provider,provider);
  assert(Number.isSafeInteger(token.auth_time)&&token.auth_time>0);
  return {uid:token.uid,token};
 }
 async function signin(user){
  confirmGuard();
  const r=await localJson(PATH_SIGNIN,{email:user.email,password,returnSecureToken:true});
  return decodedRequest(r,user.uid,'password');
 }
 async function cleanup(){
  confirmGuard();
  for(const [uid,expected] of owned){
   let u;
   try{u=await auth.getUser(uid)}catch(e){if(e?.code==='auth/user-not-found')continue;throw e}
   if(expected.anonymous){
    assert.equal(u.email,undefined,'unexpected anonymous identity; cleanup refused');
    assert.equal(u.providerData.length,0,'unexpected linked anonymous identity; cleanup refused');
   }else{
    assert.equal(u.email,expected.email,'unexpected fixture identity; cleanup refused');
    assert(uid.startsWith('auth-fixture-')&&uid.endsWith(run),'unexpected synthetic UID; cleanup refused');
   }
   await auth.deleteUser(uid);
   await assert.rejects(auth.getUser(uid),{code:'auth/user-not-found'});
  }
 }
 try{
  stage='confirmed account';
  const confirmed=await create('confirmed',true),confirmedRequest=await signin(confirmed);
  assert.equal(confirmedRequest.token.email_verified,true);
  assert.equal(await verifiedAccountUid(auth,confirmedRequest),confirmed.uid);
  console.log('PASS local confirmed email/password sign-in and verifiedAccountUid acceptance.');

  stage='anonymous user';
  const anon=await localJson(PATH_ANON,{returnSecureToken:true});
  assert(typeof anon.localId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(anon.localId));
  assert(!owned.has(anon.localId));
  owned.set(anon.localId,{anonymous:true,email:null});
  const anonymousRequest=await decodedRequest(anon,anon.localId,'anonymous');
  await assert.rejects(verifiedAccountUid(auth,anonymousRequest),{code:'unauthenticated',message:'Verified account required'});
  console.log('PASS actual anonymous emulator token rejected.');

  stage='unverified user';
  const unverified=await create('unverified',false),unverifiedRequest=await signin(unverified);
  assert.equal(unverifiedRequest.token.email_verified,false);
  await assert.rejects(verifiedAccountUid(auth,unverifiedRequest),{code:'permission-denied',message:'Verified active account required'});
  console.log('PASS actual unverified email user rejected.');

  stage='disabled user';
  const disabled=await create('disabled',true),disabledRequest=await signin(disabled);
  assert.equal(await verifiedAccountUid(auth,disabledRequest),disabled.uid);
  await auth.updateUser(disabled.uid,{disabled:true});
  assert((await auth.getUser(disabled.uid)).disabled);
  await assert.rejects(verifiedAccountUid(auth,disabledRequest),{code:'permission-denied',message:'Verified active account required'});
  console.log('PASS formerly authorized token rejected after disabling user.');

  stage='deleted user';
  const deleted=await create('deleted',true),deletedRequest=await signin(deleted);
  assert.equal(await verifiedAccountUid(auth,deletedRequest),deleted.uid);
  await auth.deleteUser(deleted.uid);
  await assert.rejects(verifiedAccountUid(auth,deletedRequest),{code:'permission-denied',message:'Account removed'});
  console.log('PASS formerly authorized token rejected after removing user.');

  stage='revoked session';
  // Auth timestamps are seconds-granular. Wait across at least one full
  // second boundary after the actual initial token auth_time; use the
  // emulator's real revoke operation and durable tokensValidAfterTime.
  const issued=confirmedRequest.token.auth_time*1000;
  await delay(Math.max(1250,issued+2100-Date.now()));
  await auth.revokeRefreshTokens(confirmed.uid);
  const account=await auth.getUser(confirmed.uid);
  const since=Date.parse(account.tokensValidAfterTime??'');
  assert(Number.isFinite(since)&&since>issued,'emulator did not expose later revocation threshold');
  await assert.rejects(verifiedAccountUid(auth,confirmedRequest),{code:'unauthenticated',message:'Account session revoked'});
  assert(account.emailVerified&&!account.disabled);assert.equal(account.uid,confirmed.uid);
  // Verify a genuinely fresh login after the revocation timestamp; no
  // previously revoked token or account state is restored locally.
  await delay(Math.max(150,Math.ceil(since/1000)*1000-Date.now()+150));
  const fresh=await signin(account);
  assert(fresh.token.auth_time*1000>=since);
  assert.equal(await verifiedAccountUid(auth,fresh),confirmed.uid);
  await assert.rejects(verifiedAccountUid(auth,confirmedRequest),{code:'unauthenticated',message:'Account session revoked'});
  console.log('PASS actual old token revoked; same confirmed user may sign in freshly.');
 }catch(e){
  // Never dump request bodies or raw JWTs. The stage and recognized error
  // code identify what failed without exposing even synthetic credentials.
  failure=new Error('AUTH_EMULATOR_TEST_FAILED ['+stage+'] '+(typeof e?.code==='string'?e.code:'assertion/local operation'));
 }finally{
  try{
   await cleanup();
   console.log('PASS exact tracked synthetic Auth users cleaned up (local demo only).');
  }catch(e){
   if(!failure)failure=new Error('AUTH_EMULATOR_CLEANUP_FAILED '+(typeof e?.code==='string'?e.code:'assertion/local operation'));
   else console.error('Local synthetic user cleanup also failed; discard local emulator without export.');
  }
  await deleteApp(app);
 }
 if(failure)throw failure;
 console.log('PASS REAL LOCAL AUTH EMULATOR integration; actual emulator claims and domain rechecks, not production Auth.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length===3&&process.argv[2]==='--guard-self-test')guardSelfTest();
 else if(process.argv.length!==2)throw new Error('Unexpected local Auth integration arguments');
 else await runAuthIntegration();
}
