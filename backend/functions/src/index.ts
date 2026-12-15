import {COMMERCE} from './commerce';
import {derived,CASTLE_TIME_ANCHORS,TROOP_BUILDING,TROOP_BASE_STATS,HERO_SPECIALTIES,VIP_THRESHOLDS,prerequisites,troopStats} from './strategy';
import {createHash} from 'node:crypto';
import {REALM,WORLD_SIZE,CHUNK_SIZE,validChunk,chunkKey,tileKey,candidate,reserved,nodes,CARAVANS,resourceSite} from './world';
import {MILESTONES} from './rewards';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,FieldPath} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {GameError,initialState,migrate,parseAction,applyAction,settle,previewAction,administrationView,developmentView,Action,State} from './engine';
import {BUILDINGS,TROOPS,HERO_SHARDS,SKINS,ITEMS,RESEARCH,RULESET,HERO_RARITIES,HERO_COST_MULT,HERO_TIME_MULT,WEAPON_COST_MULT,WEAPON_TIME_MULT,GOLD_SHOP} from './catalog';
initializeApp();
const db=getFirestore();
const options={region:'us-central1',maxInstances:2,timeoutSeconds:20} as const;
function guard(auth:{uid:string}|undefined):string{if(process.env.FUNCTIONS_EMULATOR!=='true'||!process.env.FIRESTORE_EMULATOR_HOST||!process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.GCLOUD_PROJECT!=='demo-break-the-thrones')throw new HttpsError('failed-precondition','DEMO_ONLY');if(!auth)throw new HttpsError('unauthenticated','AUTH_REQUIRED');return auth.uid;}
function stateRef(uid:string){return db.collection('demoPlayers').doc(uid);}
function object(raw:unknown,keys:string[]):Record<string,unknown>{if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!==keys.sort().join(','))throw new HttpsError('invalid-argument','INVALID_FIELDS');return raw as Record<string,unknown>;}
function fingerprint(a:Action){return JSON.stringify(Object.fromEntries(Object.keys(a).sort().map(k=>[k,a[k]])));}
function rethrow(e:unknown):never{if(e instanceof GameError)throw new HttpsError('failed-precondition',e.reason);throw e;}
export const getCatalog=onCall(options,request=>{guard(request.auth);object(request.data,[]);return {ruleset:RULESET,buildings:BUILDINGS,troops:TROOPS,heroShards:HERO_SHARDS,heroRarities:HERO_RARITIES,heroCostMultipliers:HERO_COST_MULT,heroTimeMultipliers:HERO_TIME_MULT,weaponCostMultipliers:WEAPON_COST_MULT,weaponTimeMultipliers:WEAPON_TIME_MULT,skins:SKINS,items:ITEMS,goldShop:GOLD_SHOP,commerce:COMMERCE,research:RESEARCH,milestones:MILESTONES,strategy:{castleTimes:CASTLE_TIME_ANCHORS,troopBuildings:TROOP_BUILDING,troopBaseStats:TROOP_BASE_STATS,heroSpecialties:HERO_SPECIALTIES,vipThresholds:VIP_THRESHOLDS,buildingRequirements:Object.fromEntries(Object.keys(BUILDINGS).map(b=>[b,Array.from({length:29},(_,i)=>prerequisites(b as keyof typeof BUILDINGS,i+2))])),troopTiers:Object.fromEntries(Object.keys(TROOPS).map(t=>[t,Array.from({length:10},(_,i)=>troopStats(t as keyof typeof TROOPS,i+1))]))},world:{realm:REALM,size:WORLD_SIZE,chunkSize:CHUNK_SIZE,caravans:CARAVANS}};});
export const syncState=onCall(options,async request=>{const uid=guard(request.auth);object(request.data,[]);const ref=stateRef(uid);try{return await db.runTransaction(async tx=>{const doc=await tx.get(ref),now=Date.now();const raw=doc.data();const old=doc.exists?migrate(raw,now):initialState(now);const state=settle(old,now);if(!doc.exists||raw?.schemaVersion!==2||raw?.ruleset!==RULESET||state!==old)tx.set(ref,state);return {serverTimeMs:now,state,derived:{...derived(state,now),administration:administrationView(state,now),development:developmentView(state,now)}};});}catch(e){return rethrow(e);}});
async function execute(uid:string,data:Record<string,unknown>){const {operationId,expectedRevision}=data;if(typeof operationId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(operationId)||typeof expectedRevision!=='number'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new HttpsError('invalid-argument','INVALID_INPUT');let action:Action;try{action=parseAction(data.action);}catch(e){if(e instanceof GameError)throw new HttpsError('invalid-argument',e.reason);throw e;}
const key=fingerprint(action),ref=stateRef(uid),op=ref.collection('operations').doc(operationId);try{return await db.runTransaction(async tx=>{const [record,doc]=await Promise.all([tx.get(op),tx.get(ref)]);const now=Date.now();if(!doc.exists)throw new HttpsError('failed-precondition','SYNC_REQUIRED');const raw=doc.data()!,old=migrate(raw,now);if(record.exists){const prior=record.data()!;const priorKey=prior.actionKey??fingerprint({type:'UPGRADE_BUILDING',building:prior.building});if(priorKey!==key||prior.expectedRevision!==expectedRevision)throw new HttpsError('already-exists','OPERATION_ID_REUSED');return {serverTimeMs:now,state:old,derived:{...derived(old,now),administration:administrationView(old,now),development:developmentView(old,now)},acceptedRevision:prior.acceptedRevision,replayed:true};}if(raw.schemaVersion!==2||raw.ruleset!==RULESET)throw new HttpsError('failed-precondition','SYNC_REQUIRED');if(old.revision!==expectedRevision)throw new HttpsError('aborted','REVISION_CONFLICT');const state:State=applyAction(old,action,operationId,now);tx.set(ref,state);tx.create(op,{actionKey:key,expectedRevision,acceptedRevision:state.revision,createdAtMs:now});return {serverTimeMs:now,state,derived:{...derived(state,now),administration:administrationView(state,now),development:developmentView(state,now)},acceptedRevision:state.revision,replayed:false};});}catch(e){return rethrow(e);}}
export const gameAction=onCall(options,request=>execute(guard(request.auth),object(request.data,['operationId','expectedRevision','action'])));
export const upgradeBuilding=onCall(options,request=>{const uid=guard(request.auth),data=object(request.data,['operationId','expectedRevision','building']);return execute(uid,{operationId:data.operationId,expectedRevision:data.expectedRevision,action:{type:'UPGRADE_BUILDING',building:data.building}});});

function cells(cx:number,cy:number){return db.collection('demoRealms').doc(REALM).collection('chunks').doc(chunkKey(cx,cy)).collection('cells');}
export const joinWorld=onCall(options,async request=>{
 const uid=guard(request.auth);object(request.data,[]);const ref=stateRef(uid);
 const seed=createHash('sha256').update(uid).digest().readUInt32BE(0);
 try{return await db.runTransaction(async tx=>{
  const doc=await tx.get(ref),now=Date.now();if(!doc.exists)throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const old=migrate(doc.data(),now);if(doc.data()?.schemaVersion!==2||doc.data()?.ruleset!==RULESET)throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  if(old.home)return {serverTimeMs:now,state:old,derived:{...derived(old,now),administration:administrationView(old,now),development:developmentView(old,now)},replayed:true};
  for(let i=0;i<32;i++){
   const p=candidate(seed,i);if(reserved(p.x,p.y))continue;
   const cell=cells(Math.floor(p.x/CHUNK_SIZE),Math.floor(p.y/CHUNK_SIZE)).doc(tileKey(p.x,p.y));
   if((await tx.get(cell)).exists)continue;
   const state:State={...old,home:{...p,realm:REALM},revision:old.revision+1};
   tx.create(cell,{x:p.x,y:p.y,kind:'CASTLE'});tx.set(ref,state);return {serverTimeMs:now,state,derived:{...derived(state,now),administration:administrationView(state,now),development:developmentView(state,now)},replayed:false};
  }throw new HttpsError('resource-exhausted','WORLD_ALLOCATION_BUSY');
 });}catch(e){return rethrow(e);}
});
export const getSector=onCall(options,async request=>{
 const uid=guard(request.auth),data=object(request.data,['cx','cy','after']);const {cx,cy,after}=data;
 if(!validChunk(cx)||!validChunk(cy)||(after!==null&&(typeof after!=='string'||!/^\d{1,3}_\d{1,3}$/.test(after))))throw new HttpsError('invalid-argument','INVALID_SECTOR');
 const player=await stateRef(uid).get();if(!player.data()?.home)throw new HttpsError('failed-precondition','JOIN_WORLD_REQUIRED');
 let q=cells(cx,cy).orderBy(FieldPath.documentId()).limit(101);if(typeof after==='string')q=q.startAfter(after);
 const page=await q.get(),docs=page.docs.slice(0,100);return {realm:REALM,cx,cy,nodes:nodes(cx,cy).map(n=>resourceSite(player.data()!.home,n,player.data()!.buildings.CASTLE,player.data()!.heritage?.CARAVANSERAI??0)),castles:docs.map(d=>({x:d.get('x'),y:d.get('y'),kind:'CASTLE'})),nextCursor:page.size>100?docs[docs.length-1].id:null,serverTimeMs:Date.now()};
});

export const previewGameAction=onCall(options,async request=>{
 const uid=guard(request.auth),data=object(request.data,['action','expectedRevision']);
 if(typeof data.expectedRevision!=='number'||!Number.isSafeInteger(data.expectedRevision)||data.expectedRevision<0)throw new HttpsError('invalid-argument','INVALID_REVISION');
 let action:Action;try{action=parseAction(data.action);}catch(e){if(e instanceof GameError)throw new HttpsError('invalid-argument',e.reason);throw e;}
 const doc=await stateRef(uid).get(),now=Date.now();
 if(!doc.exists||doc.data()?.schemaVersion!==2||doc.data()?.ruleset!==RULESET)throw new HttpsError('failed-precondition','SYNC_REQUIRED');
 try{const state=migrate(doc.data(),now);if(state.revision!==data.expectedRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
 return {serverTimeMs:now,...previewAction(state,action,now)};}catch(e){return rethrow(e);}
});
