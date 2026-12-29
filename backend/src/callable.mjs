import {initializeApp,getApps} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {defineString} from 'firebase-functions/params';
import {enterVillage,changeOutfit,DomainError} from './allocation.mjs';
import {firestoreStore,verifiedAccountUid} from './firestore-adapter.mjs';
import {strategyAction} from './strategy.mjs';

const projectId='break-the-thrones';
const app=getApps()[0]??initializeApp({projectId});
const auth=getAuth(app),db=getFirestore(app);
const store=firestoreStore(db,()=>FieldValue.serverTimestamp());
const known=new Set(['unauthenticated','permission-denied','invalid-argument','failed-precondition','resource-exhausted','already-exists','internal']);

// Source only. Must verify project, function region, existing providers and rules before deploying.
const region=defineString('LOTV_REGION');
const serviceAccount=defineString('LOTV_FUNCTION_SA');
export const lotvEnterVillage=onCall({region,serviceAccount,minInstances:0,maxInstances:1,concurrency:20,memory:"256MiB",timeoutSeconds:20},async request=>{
  try{
    const uid=await verifiedAccountUid(auth,request.auth);
    const data=request.data;
    if(data&&typeof data==='object'&&Object.hasOwn(data,'strategy')){
      if(Object.keys(data).length!==1)throw new DomainError('invalid-argument','ACTION_FIELDS_INVALID');
      return await strategyAction(store,uid,data.strategy);
    }
    if(data&&typeof data==='object'&&Object.hasOwn(data,'outfit')){
      if(Object.keys(data).some(k=>k!=='outfit')) throw new DomainError('invalid-argument','OUTFIT_INVALID');
      return await changeOutfit(store,uid,data.outfit);
    }
    return await enterVillage(store,uid,data?.creation);
  }catch(e){
    if((e instanceof DomainError||known.has(e?.code))&&known.has(e.code))
      throw new HttpsError(e.code,e.message);
    throw new HttpsError('internal','Village allocation unavailable');
  }
});
