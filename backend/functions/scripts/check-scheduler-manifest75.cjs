// Inspect the installed Firebase Functions SDK's actual manifest, without connecting to any service.
const {execFileSync}=require('node:child_process'),path=require('node:path');
const base={...process.env};
for(const k of ['FUNCTIONS_EMULATOR','FIRESTORE_EMULATOR_HOST','FIREBASE_AUTH_EMULATOR_HOST','DATASTORE_EMULATOR_HOST','GOOGLE_CLOUD_PROJECT','BTT_STAGE_ENABLED','BTT_STAGE_PROJECT','BTT_STAGE_UIDS','BTT_STAGE_SCHEDULER_ENABLED','GCLOUD_PROJECT','FIREBASE_CONFIG'])delete base[k];
const project='btt-stage-manifest',env={...base,GCLOUD_PROJECT:project,BTT_STAGE_PROJECT:project,BTT_STAGE_ENABLED:'true',BTT_STAGE_UIDS:'["StageTester"]',FIREBASE_CONFIG:JSON.stringify({projectId:project})};
const cwd=path.resolve(__dirname,'..');
function run(env,code){execFileSync(process.execPath,['-e',code],{cwd,env,stdio:'inherit'});}
const header="const assert=require('node:assert/strict'); const api=require('./lib/index.js');";
run({...env,BTT_STAGE_SCHEDULER_ENABLED:'true'},header+`
 assert.equal(api.stageMaintenance.__endpoint.scheduleTrigger.schedule,'* * * * *');
 assert.equal(api.stageMaintenance.__endpoint.scheduleTrigger.timeZone,'UTC');
 assert.equal(api.stageMaintenance.__endpoint.maxInstances,1);
 assert.equal(api.stageMaintenance.__endpoint.timeoutSeconds,120);
 assert.equal(api.stageMaintenance.__endpoint.scheduleTrigger.retryConfig.retryCount,0);
 assert.ok(api.getStageStatus.__endpoint.callableTrigger);
 assert.equal(api.internalStageOperations.runStageScheduled.__endpoint,undefined);
 console.log('PASS 75 installed Firebase SDK: scheduled manifest, bounded concurrency and no administrative callable')
`);
run({...env,BTT_STAGE_SCHEDULER_ENABLED:'false'},header+`
 assert.equal(api.stageMaintenance,undefined);
 console.log('PASS 75 installed Firebase SDK: default-disabled schedule manifest')
`);
run({...env,BTT_STAGE_SCHEDULER_ENABLED:'true',FUNCTIONS_EMULATOR:'true'},header+`
 assert.equal(api.stageMaintenance,undefined);
 console.log('PASS 75 installed Firebase SDK: conflicting emulator flag prevents schedule discovery')
`);
