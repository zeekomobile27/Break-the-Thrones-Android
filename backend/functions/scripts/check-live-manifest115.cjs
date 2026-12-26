const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),path=require('node:path');
const base={...process.env};
for(const k of Object.keys(base))if(k.startsWith('BTT_STAGE_')||k.startsWith('BTT_LIVE_')||k.endsWith('EMULATOR_HOST')||['FUNCTIONS_EMULATOR','GCLOUD_PROJECT','GOOGLE_CLOUD_PROJECT','FIREBASE_CONFIG'].includes(k))delete base[k];
const env={...base,BTT_LIVE_ENABLED:'true',BTT_LIVE_PROJECT:'break-the-thrones',GCLOUD_PROJECT:'break-the-thrones',FIREBASE_CONFIG:'{"projectId":"break-the-thrones"}',BTT_LIVE_SCHEDULER_ENABLED:'true'};
execFileSync(process.execPath,['-e',`
const assert=require('node:assert/strict'),api=require('./lib/index');
const entries=Object.entries(api).filter(([name,fn])=>fn?.__endpoint);
const callable=entries.filter(([,fn])=>fn.__endpoint.callableTrigger);
assert(callable.length>=45);
for(const [name,fn] of entries)assert.deepEqual(fn.__endpoint.region,['europe-west1'],name);
assert(api.stageMaintenance.__endpoint.scheduleTrigger);
assert.equal(entries.filter(([,fn])=>fn.__endpoint.scheduleTrigger).length,1);
assert(entries.every(([name])=>!name.startsWith('internal')));
assert.equal(api.internalStageOperations.runStageScheduled.__endpoint,undefined);
assert.equal(require('./package.json').engines.node,'24');
console.log('PASS 115 real SDK manifest: '+callable.length+' callables and one private scheduler in europe-west1, Node 24, no admin callable');
`],{cwd:path.resolve(__dirname,'..'),env,stdio:'inherit'});
