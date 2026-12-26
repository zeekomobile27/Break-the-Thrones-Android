// Real HTTPS smoke, explicitly invoked by the owner AFTER approving billing/deployment.
// No credentials, IDs, balances or raw HTTP responses are logged. No automatic retries.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const project=process.env.BTT_STAGE_PROJECT;
if(!/^btt-stage-[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?$/.test(project??'')||process.argv[2]!==project||
 !['--verify','--exercise'].includes(process.argv[3])||process.argv.length!==4||
 Object.keys(process.env).some(k=>/EMULATOR_HOST$/.test(k))||process.env.FUNCTIONS_EMULATOR==='true')throw Error('STAGE_EXPLICIT_PROJECT_REQUIRED');
const exercise=process.argv[3]==='--exercise';
const config=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../app/btt-stage-google-services.json'),'utf8'));
if(config.project_info.project_id!==project)throw Error('STAGE_CONFIG_MISMATCH');
const client=config.client.filter(c=>c.client_info.android_client_info.package_name==='com.zeekoltd.breakthethrones.stagepreview');
if(client.length!==1)throw Error('STAGE_ANDROID_REGISTRATION_REQUIRED');
const key=client[0].api_key[0].current_key;
const tokens=['A','B'].map(slot=>process.env['BTT_STAGE_TOKEN_'+slot]);
if(tokens.some(t=>!t)||tokens[0]===tokens[1])throw Error('STAGE_TWO_DISTINCT_TOKENS_REQUIRED');
async function call(token,name,data={}){
 const res=await fetch('https://europe-west1-'+project+'.cloudfunctions.net/'+name,{method:'POST',redirect:'error',
  headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify({data}),signal:AbortSignal.timeout(60000)});
 const json=await res.json();if(!res.ok||json.error){const e=Error('STAGE_CALL_'+name);e.status=json.error?.status;throw e;}
 return json.result;
}
const a=(name,data)=>call(tokens[0],name,data),b=(name,data)=>call(tokens[1],name,data);
const verify=(c)=>{assert.equal(c.environment,'STAGE');assert.equal(c.project,project);assert.equal(c.protocolVersion,1);assert.equal(c.operationJournalVersion,1);assert.equal(c.ruleset,'gdd-0.2-strategy-demo');};
async function direct(token,route,method='GET'){
 const r=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/'+route+'?key='+encodeURIComponent(key),
  {method,redirect:'error',headers:{Authorization:'Bearer '+token,...(method==='PATCH'?{'Content-Type':'application/json'}:{})},
   ...(method==='PATCH'?{body:JSON.stringify({fields:{probe:{booleanValue:true}}})}:{}),signal:AbortSignal.timeout(30000)});
 return r.status;
}
(async()=>{
 await assert.rejects(call(null,'getSessionContract'),e=>e.status==='UNAUTHENTICATED');
 const ca=await a('getSessionContract'),cb=await b('getSessionContract');verify(ca);verify(cb);assert.notEqual(ca.uid,cb.uid);
 assert.equal(await direct(tokens[0],'demoPlayers/'+encodeURIComponent(cb.uid)),403);
 console.log('PASS live Stage: verified two distinct approved accounts, unauthenticated denial and cross-account direct Firestore read denial.');
 if(!exercise)return;
 // Exercise intentionally changes fresh test accounts. Never resets or imports any state.
 const first=await a('syncState'),second=await b('syncState');
 for(const snap of [first,second]){
  assert.equal(snap.state.buildings.CASTLE,1);assert.equal(snap.state.jobs.length,0);assert.equal(snap.state.completionLog.length,0);
  assert.deepEqual(snap.state.resources,{wheat:10000,iron:10000,gold:5000});
 }
 assert.equal(await direct(tokens[0],'stageAccessProbe/'+randomUUID(),'PATCH'),403);
 const A=await a('joinWorld'),B=await b('joinWorld');assert.equal(A.state.home.realm,B.state.home.realm);assert.notDeepEqual(A.state.home,B.state.home);
 const home=A.state.home;
 let cursor=null,found=false;
 for(let i=0;i<6;i++){
  const page=await b('getSector',{cx:Math.floor(home.x/32),cy:Math.floor(home.y/32),after:cursor});
  assert.equal(page.realm,home.realm);
  if(page.castles.some(c=>c.x===home.x&&c.y===home.y)){
   const castle=page.castles.find(c=>c.x===home.x&&c.y===home.y);
   assert(!Object.hasOwn(castle,'uid')&&!Object.hasOwn(castle,'resources'));found=true;break;
  }
  cursor=page.nextCursor;if(!cursor)break;
 }
 assert(found);
 const act={type:'UPGRADE_BUILDING',building:'CASTLE'};
 const q=await a('previewGameAction',{expectedRevision:A.state.revision,action:act});
 const req={operationId:randomUUID(),expectedRevision:A.state.revision,action:act};
 const answers=await Promise.all([a('gameAction',req),a('gameAction',req)]);
 assert.equal(answers.filter(r=>r.replayed).length,1);
 for(const r of answers)for(const k of ['wheat','iron','gold'])assert.equal(r.state.resources[k],A.state.resources[k]+q.balanceDelta[k]);
 const next=await a('syncState');
 const tr=await a('gameAction',{operationId:randomUUID(),expectedRevision:next.state.revision,action:{type:'TRAIN',troop:'INFANTRY',tier:1,amount:10}});
 assert(tr.state.jobs.some(j=>j.kind==='TRAIN')||tr.state.troops['INFANTRY:1']?.available===10);
 const afterB=await b('syncState');assert.deepEqual(afterB.state.resources,B.state.resources);assert.equal(afterB.state.jobs.length,0);
 assert.equal(afterB.derived.military.defense.threat,null);
 console.log('PASS live Stage: distinct castles in one kingdom, public sector and write denial, real build quote and concurrent single debit, training and independent second account.');
 console.log('Next: verify server scheduler from two phones after deadlines; this script does not claim overnight settlement or device/UI success.');
})().catch(()=>{console.error('Stage smoke failed. Inspect isolated server logs; do not rerun mutations automatically. Existing account progress was not reset.');process.exitCode=1;});
