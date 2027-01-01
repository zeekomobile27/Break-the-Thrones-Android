import {initializeApp,getApps} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {defineString} from 'firebase-functions/params';
import {enterVillage,changeOutfit,DomainError} from './allocation.mjs';
import {firestoreStore,verifiedAccountUid} from './firestore-adapter.mjs';
import {strategyAction} from './strategy.mjs';
import {storyAction} from './story.mjs';
import {heroAction} from './heroes.mjs';

const projectId='break-the-thrones';
const app=getApps()[0]??initializeApp({projectId});
const auth=getAuth(app),db=getFirestore(app);
const store=firestoreStore(db,()=>FieldValue.serverTimestamp());
// Optional bounded diagnostic sampling, OFF by default. No user identifiers,
// tokens, names, resources, or request payloads are logged.
const rawRate=Number(process.env.LOTV_PERF_SAMPLE_RATE??0);
const sampleRate=Number.isFinite(rawRate)?Math.max(0,Math.min(.05,rawRate)):0;
const perfActions=new Set(['enter','snapshot','build','upgrade','farm','expand','profile',
 'claim_starter_pack','claim_daily_task','deliver_resident_request','market_buy','market_sell','hire_worker','assign_worker','unassign_worker','start_production','stop_production','collect_production']);
let firstRequestInInstance=true;
const known=new Set(['unauthenticated','permission-denied','invalid-argument','failed-precondition','resource-exhausted','already-exists','internal']);

// Source only. Must verify project, function region, existing providers and rules before deploying.
const region=defineString('LOTV_REGION');
const serviceAccount=defineString('LOTV_FUNCTION_SA');
export const lotvEnterVillage=onCall({region,serviceAccount,minInstances:0,maxInstances:1,concurrency:20,memory:"256MiB",timeoutSeconds:20},async request=>{
  const start=performance.now();
  const first=firstRequestInInstance;firstRequestInInstance=false;
  const sample=sampleRate>0&&(first||Math.random()<sampleRate);
  let authMs=null,action='authentication',outcome='error';
  try{
    const uid=await verifiedAccountUid(auth,request.auth);
    authMs=performance.now()-start;
    const data=request.data;
    if(data&&typeof data==='object'&&Object.hasOwn(data,'heroes')){
      if(Object.keys(data).length!==1)throw new DomainError('invalid-argument','HERO_REQUEST_INVALID');
      action=['open','recruit','start_training','finish_training'].includes(data.heroes?.action)?'hero_'+data.heroes.action:'hero_other';
      const result=await heroAction(store,uid,data.heroes);outcome='ok';return result;
    }
    if(data&&typeof data==='object'&&Object.hasOwn(data,'story')){
      if(Object.keys(data).length!==1)throw new DomainError('invalid-argument','STORY_REQUEST_INVALID');
      action=data.story?.action==='open'?'story_open':data.story?.action==='choose'?'story_choose':'story_other';
      const result=await storyAction(store,uid,data.story);outcome='ok';return result;
    }
    if(data&&typeof data==='object'&&Object.hasOwn(data,'strategy')){
      if(Object.keys(data).length!==1)throw new DomainError('invalid-argument','ACTION_FIELDS_INVALID');
      action=perfActions.has(data.strategy?.action)?data.strategy.action:'strategy_other';
      const result=await strategyAction(store,uid,data.strategy);outcome='ok';return result;
    }
    if(data&&typeof data==='object'&&Object.hasOwn(data,'outfit')){
      if(Object.keys(data).some(k=>k!=='outfit')) throw new DomainError('invalid-argument','OUTFIT_INVALID');
      action='legacy_outfit';
      const result=await changeOutfit(store,uid,data.outfit);outcome='ok';return result;
    }
    action='legacy_entry';
    const result=await enterVillage(store,uid,data?.creation);outcome='ok';return result;
  }catch(e){
    if((e instanceof DomainError||known.has(e?.code))&&known.has(e.code))
      throw new HttpsError(e.code,e.message);
    throw new HttpsError('internal','Village allocation unavailable');
  }finally{
    if(sample)try{
      const totalMs=performance.now()-start;
      // First request is a diagnostic label, not proof of a measured cold start.
      console.info(JSON.stringify({message:'lotv_perf',action,outcome,firstRequestInInstance:first,
        totalMs:Math.round(totalMs),authMs:authMs===null?null:Math.round(authMs),
        domainMs:authMs===null?null:Math.round(Math.max(0,totalMs-authMs))}));
    }catch{} // diagnostics must never alter a successful or rejected request
  }
});
