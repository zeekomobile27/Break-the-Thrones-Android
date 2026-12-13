import {initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {GameError, initialState, isBuilding, settle, startUpgrade, State} from './engine';
initializeApp();
const db=getFirestore();
const options={region:'us-central1',maxInstances:2,timeoutSeconds:20} as const;
// This foundation cannot run against a production project. Production integration is a separate milestone.
function guard(auth:{uid:string}|undefined):string {
  if(process.env.FUNCTIONS_EMULATOR!=='true'||!process.env.FIRESTORE_EMULATOR_HOST||!process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.GCLOUD_PROJECT!=='demo-break-the-thrones')throw new HttpsError('failed-precondition','DEMO_ONLY');
  if(!auth)throw new HttpsError('unauthenticated','AUTH_REQUIRED'); return auth.uid;
}
function stateRef(uid:string){return db.collection('demoPlayers').doc(uid);}
export const syncState=onCall(options,async request=>{
  const uid=guard(request.auth); const ref=stateRef(uid);
  return db.runTransaction(async tx=>{const doc=await tx.get(ref);const now=Date.now();const old=doc.exists?doc.data() as State:initialState();const state=settle(old,now);if(!doc.exists||state!==old)tx.set(ref,state);return {serverTimeMs:now,state};});
});
export const upgradeBuilding=onCall(options,async request=>{
  const uid=guard(request.auth); const data=request.data as Record<string,unknown>|null;
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).sort().join(',')!=='building,expectedRevision,operationId')throw new HttpsError('invalid-argument','INVALID_FIELDS');
  const {operationId,building,expectedRevision}=data;
  if(typeof operationId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(operationId)||!isBuilding(building)||typeof expectedRevision!=='number'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new HttpsError('invalid-argument','INVALID_INPUT');
  const ref=stateRef(uid); const op=ref.collection('operations').doc(operationId);
  try{return await db.runTransaction(async tx=>{const [record,doc]=await Promise.all([tx.get(op),tx.get(ref)]);const now=Date.now();
    if(record.exists){const prior=record.data()!;if(prior.building!==building||prior.expectedRevision!==expectedRevision)throw new HttpsError('already-exists','OPERATION_ID_REUSED');return {serverTimeMs:now,state:doc.data() as State,acceptedRevision:prior.acceptedRevision,replayed:true};}
    if(!doc.exists)throw new HttpsError('failed-precondition','SYNC_REQUIRED');const old=doc.data() as State;
    if(old.revision!==expectedRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
    const state=startUpgrade(old,building,operationId,now);tx.set(ref,state);tx.create(op,{building,expectedRevision,acceptedRevision:state.revision,createdAtMs:now});return {serverTimeMs:now,state,acceptedRevision:state.revision,replayed:false};
  });}catch(e){if(e instanceof GameError)throw new HttpsError('failed-precondition',e.reason);throw e;}
});
