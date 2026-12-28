import {checkLiveAccount,checkedProfile,initialLiveAccount,profileView,recentAuthentication,type LiveAccount} from './liveAccount';
import {JOURNALED_METHODS,hasRequestId,parseJournal,newReceipt,journalStatus,type JournalRequest} from './operationJournal';
import {SIEGE_POINT,SIEGE_RULES,readSiege,siegeResult,siegeAttendance,siegeQuote,joinSiege,releaseSiege,matchesSiegeEntry,boostSiege,recallSiege,siegeSpeedups,siegePersonalReport,claimSiegePrize} from './palaceSiege';
import {fieldMissionView} from './worldFieldMissions';
import {COMPENSATION_RULES,campaignId,validOperator,checkCampaignSpec,newDraft,checkCampaign,approveCampaign,revokeCampaign,campaignPhase,checkActiveCampaigns,activeAfter,eligibility,receiptOf,checkReceipt,checkAuditReceipt,checkClaimHistory,appendClaim,publicCampaign,type Campaign,type CompensationReceipt} from './compensations';
import {cityOperations} from './cityOperations';
import {checkMailbox,dispatches,mailView,mailSummary,markDispatch,markDispatchesRead} from './royalDispatches';
import {personalDeadline,personalDeadlineKey,checkPersonalDeadline,samePersonalDeadline,retryPersonalDeadline,PERSONAL_DEADLINE_BATCH,type PersonalDeadline} from './personalDeadlines';
import {resolveMatch,type Side,type MatchResult} from './matchup';
import {setGarrisonPlan,stationGarrison,replenishGarrison,releaseGarrison,garrisonView} from './garrison';
import {supportAction,supportQuote,supportView,supportLinks,supportEligibleAt,threatened,dispatchSupport,verifySupportPair,verifySupportReturn,boostSupportOutbound,boostSupportReturn,extendStation,beginSupportReturn,returnSupport,checkSupportRecord,checkSupportIndex,type SupportRecord,type SupportOutcome,type BattleKind} from './reinforcements';
import {rallyGroupKey,rallyReturnKey,rallyGroupDeadline,rallyReturnDeadline,checkRallyDeadline,verifyRallyDeadline,retryRallyDeadline,RALLY_DEADLINE_BATCH} from './rallyDeadlines';
import {marchDeadline,checkMarchDeadline,verifyMarchDeadline,checkMarchRetry,retryMarchDeadline,MARCH_DEADLINE_BATCH,type MarchDeadline} from './marchDeadlines';
import {swapRallyCorps,swapRallyOptions,rallyAction,rallyQuote,rallyPersonalView,rallyView,checkRallyRecord,verifyRallyMember,verifyRallyDefender,targetBlockers,openRally,enrollRally,leaveRally,closeAssembly,departRally,settleRally,rallyTotals,boostRallyOutbound,boostRallyReturn,recallRally,returnRally,type RallyRecord} from './rallies';
import {marchAction,marchQuote,launchMarch,finishMarch,verifyMarchPair,verifyCityReturn,checkMarchRecord,marchView,cityDuties,cityDuty,dueMarches,returnMarch,boostCityOutbound,boostCityReturn,type MarchRecord} from './cityMarch';
import {checkPact,checkDiplomacy,pactKey,pactLive,tradeLive,pactPhase,validatePairIndex,viewPact,parseDiplomacy,diplomacyOptions,transitionDiplomacy,diplomacyCounts,type DiplomacyContext} from './diplomacy';
import {CONTEST_RULES,contestAction,checkContest,checkLock,lockFor,lockMatches,checkContestIndex,indexTransition,checkContestHistory,appendContestHistory,topology,openContestQuote,joinContestQuote,openContest,joinContest,resolveContest,contestView,type Contest,type ContestLock} from './landContests';
import {fundAction,checkFund,fundView,transitionFund,FUND_ACTIONS} from './seatFunds';
import {SEAT_RULES,seatAction,seatWeek,checkSeat,checkSeatTicket,seatView,supportSeat,claimSeat,steward,seatLandEligible,type SeatMembership} from './regionalSeats';
import {connected,territoryPlan,territoryBorder,territoryShape,landCapacity,TERRITORY_PAGE_SIZE,TERRITORY_PLAN_LIMIT,type TerritoryStep,landAction,LAND_ACTIONS,checkLandBoard,checkAllianceLand,landQuote,changeLand,protectedLand,parseTile,type LandBoard,type Plot} from './worldLand';
import {wildAnchor,wildAnchorAt,nearbyWildAnchors,WILD_LIMIT} from './wildlifeMap';
import {checkWildLease,wildView,wildlife,wildlifeQuote,launchWild,resolveWild,recordWildReward,automaticWild,recallWild,wildTimeline,wildSpeedups,boostWild} from './wildlife';
import {worldDeadline,worldDeadlineKey,checkWorldDeadline,retryWorldDeadline,WORLD_DEADLINE_BATCH,type WorldDeadline} from './worldDeadlines';
import {expireDuty} from './landContests';
import {AsyncLocalStorage} from 'node:async_hooks';
import {registryCapacity,checkedRegistry,bootstrapRegistry,admitRealm,realmEntry,type RealmRegistry} from './realmRegistry';
import {KINGDOMS,FIRST_KINGDOM,validKingdom,residenceId,residence,chooseKingdom,moveBlockers,transferResidence,detachRegional,RELOCATION_COOLDOWN,activeMobilityWork,regionalPending,freeTransferStatus,mobilityEffects,mobilityCandidates,checkedMobilityReceipt,type MobilityReceipt,type KingdomId} from './kingdoms';
import {exchangeCommand,exchangeAccess,checkExchangeBoard,emptyExchangeBoard,liveOffers,viewOffer,postExchange,cancelExchange,acceptExchange,dayVolume,opposite,exchangeFee,EXCHANGE_LOTS,type ExchangeBoard} from './exchange';
import {CAMPAIGN_BASIS,campaignProgress,palaceScore,palaceScoreParts,prizeView,type PalacePrizeContext} from './palaceCampaign';
import {FRONTIER_TARGETS,frontierRegion,emptyFrontierPublic,checkFrontierPublic,frontierMark,reportFrontier,type FrontierContext} from './frontier';
import {checkOccasions,checkCalendar,defaultCalendar,foundingCalendar,occasionView,checkPublic,emptyPublic,publicUpdate,publicView,windowId,type Enrollment,type Window} from './occasions';
import {checkOccasionForecast,updateOccasionForecast,checkOccasionFinal,closeOccasionForecast,retryOccasionForecast,forecastView,checkOccasionHistory,appendOccasionHistory,OCCASION_DEADLINE_BATCH,type OccasionForecast} from './occasionForecasts';
import {sponsoredCalendar} from './royalPatronage';
import {provinceAt,validProvince,checkProvince,emptyProvince,provinceView,parseProvinceCommand,checkProvincePlayer} from './provinces';
import {assertPlayerIntegrity,exactFields,IntegrityError,validReceipt} from './integrity';
import {strategyCatalog} from './protocol';
import {realmLevel,palaceWindow,contribution} from './realm';
import {palaceEndOf,emptyPalace,advancePalace,updatePalace,palaceView,palaceTeamRace,palaceArchive,checkPalaceArchive,type PalaceLedger,type PalaceMember,type PalaceAction} from './palace';
import {derived} from './strategy';
import {createHash,randomUUID} from 'node:crypto';
import {viewSignals,landViews,type ViewWrite} from './liveViewSignals';
import {LANES,lanesFor,MAX_LANES_PER_TICK,MAX_MAINTENANCE_BATCH,readLane,eligibleAt,claimLane,finishLane,type Lane} from './maintenance';
import {NOTICE_MS,newCalendarDraft,readCalendarDraft,publishCalendar,readPublication} from './contentCalendar';
import {CHUNK_SIZE,chunkKey,tileKey,candidate,reserved,visibleNodes,visibleResource,nodeById,playerResourceSite,validCoord,type Point} from './world';
import {cityAppearance,appearanceRecord,readCityAppearance,equalCityAppearance,sameCityAppearance} from './cityAppearance';
import {TRAFFIC_RULES,routeSnapshots,routeKey,cleanupKey,sameRoute,readRoute,trafficAfter,routeSectors,sighting,trafficView,longRoute,type RouteSnapshot} from './worldTraffic';
import {checkHomeCell,sectorQuery,sectorView,sectorPage,sectorBounds,viewportBatch,SECTOR_PAGE_SIZE,CASTLE_DIRECTORY_PAGE_SIZE,castleDirectoryPoint,castleDirectoryPage} from './worldSector';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,FieldPath,type Transaction,type DocumentSnapshot,type DocumentReference,type DocumentData} from 'firebase-admin/firestore';
import {emptyRealm,reconcileRealm,withRealm,cleanPlayer,sharedRealmView,type RealmLedger,type RealmMember} from './sharedRealm';
import {onCall,HttpsError,type CallableRequest} from 'firebase-functions/v2/https';
import {access,stageAllowed,liveAllowed,takeBudget,STAGE_PROTOCOL,type Identity} from './stageAccess';
import {schedulerProject,eventSlot,readScheduler,claimScheduler,ownsScheduler,finishScheduler,schedulerView,checkSummary,SCHEDULER_REGION,SCHEDULER_BATCH,SCHEDULER_MAX_WAVES,SCHEDULER_SOFT_MS,type ScheduleSummary} from './stageScheduler';
import {militaryView} from './military';
import {GameError,initialState,migrate,parseAction,applyAction,applyProvinceCommand,settle,settlePersonal,previewAction,administrationView,Action,State} from './engine';
import {RULESET} from './catalog';
const bootAccess=access(process.env);
if(bootAccess.mode==='STAGE'||bootAccess.mode==='LIVE')initializeApp({projectId:bootAccess.project});else initializeApp();
const db=getFirestore();
const options={region:SCHEDULER_REGION,maxInstances:2,timeoutSeconds:20} as const;
function guard(auth:Identity|undefined):string{
 const mode=access(process.env);if(mode.mode==='CLOSED')throw new HttpsError('failed-precondition','DEMO_ONLY');
 if(!auth)throw new HttpsError('unauthenticated','AUTH_REQUIRED');
 if(mode.mode==='STAGE'&&!stageAllowed(mode,auth))throw new HttpsError('permission-denied','STAGE_FORBIDDEN');
 if(mode.mode==='LIVE'&&!liveAllowed(mode,auth))throw new HttpsError('permission-denied','LIVE_FORBIDDEN');
 return auth.uid;
}
function demoGuard(){if(access(process.env).mode!=='DEMO')throw new HttpsError('failed-precondition','DEMO_ONLY');}
function workerGuard(){if(access(process.env).mode==='CLOSED')throw new HttpsError('failed-precondition','DEMO_ONLY');}
async function stageBudget(uid:string,name:string,data:unknown){
 if(Buffer.byteLength(JSON.stringify(data??null),'utf8')>32_768)throw new HttpsError('invalid-argument','STAGE_REQUEST_TOO_LARGE');
 const ref=db.collection(realmCollection()).doc('demo-operations').collection('stageRequestLimits').doc(uid);
 try{await db.runTransaction(async tx=>{const d=await tx.get(ref);
  if(liveMode())await liveAccountFence(tx,uid,name==='getSessionContract'||name==='getLiveProfile'||name==='syncState',name==='requestLiveDeletion');
  const read=/^(get|preview)/.test(name)&&name!=='getLiveProfile',now=Date.now();
  if(liveMode()){
   const global=db.collection(realmCollection()).doc('demo-operations').collection('liveLimits').doc('aggregate');
   const total=await tx.get(global),all=takeBudget(total.exists?total.data():undefined,now,read,400,120);
   const next=takeBudget(d.exists?d.data():undefined,now,read,90,30);
   tx.set(global,all);tx.set(ref,next);
  }else tx.set(ref,takeBudget(d.exists?d.data():undefined,now,read));});}
 catch(e){if(e instanceof Error&&e.message==='STAGE_RATE_LIMIT')throw new HttpsError('resource-exhausted','STAGE_RATE_LIMIT');if(e instanceof Error&&e.message==='STAGE_BUDGET_INTEGRITY')throw new HttpsError('unavailable','STAGE_BUDGET_INTEGRITY');throw e;}
}
const journalScope=new AsyncLocalStorage<JournalRequest&{uid:string}>();
function journalRequest(method:unknown,raw:unknown){
 try{return parseJournal(method,raw);}catch(e){throw new HttpsError('invalid-argument',e instanceof Error?e.message:'JOURNAL_INVALID_REQUEST');}
}
function playerCall<R>(name:string,handler:(request:CallableRequest<unknown>)=>R){
 return onCall(options,request=>{
  const invoke=()=>{
   if(!JOURNALED_METHODS.has(name)||!hasRequestId(request.data))return handler(request);
   const uid=guard(request.auth),j=journalRequest(name,request.data);
   return journalScope.run({...j,uid},()=>handler({...request,data:j.payload}));
  };
  const mode=access(process.env).mode;
  if(mode!=='STAGE'&&mode!=='LIVE')return invoke();
  const uid=guard(request.auth);return stageBudget(uid,name,request.data).then(invoke);
 });
}
function liveMode(){return access(process.env).mode==='LIVE';}
// Forward Firestore methods to the original transaction, preserving overloads and
// return values. Publish only after the handler has completed all canonical reads and
// writes. Firestore commits both or neither, including retries and remote settlements.
function runViewTransaction<T>(fn:(tx:Transaction)=>Promise<T>):Promise<T>{
 return db.runTransaction(async raw=>{
  if(!liveMode())return fn(raw);
  const changes:ViewWrite[]=[];
  let proxy:Transaction;
  proxy=new Proxy(raw,{get(target,key){
   const method=Reflect.get(target,key,target);
   if(typeof method!=='function')return method;
   if(key==='set'||key==='create'||key==='update'||key==='delete')return (...args:unknown[])=>{
    const result=Reflect.apply(method,target,args);
    const ref=args[0] as DocumentReference;
    if(typeof ref?.path==='string')changes.push({path:ref.path,value:key==='delete'?null:args[1]});
    return result===target?proxy:result;
   };
   return method.bind(target);
  }}) as Transaction;
  const result=await fn(proxy);
  for(const [path,signal] of [...viewSignals(changes,Date.now()),...landViews(changes)]){
   const parts=path.split('/');
   let ref=db.collection(parts[0]).doc(parts[1]);
   for(let i=2;i<parts.length;i+=2)ref=ref.collection(parts[i]).doc(parts[i+1]);
   raw.set(ref,signal);
  }
  return result;
 });
}

function playerCollection(){return liveMode()?'livePlayers':'demoPlayers';}
function realmCollection(){return liveMode()?'liveRealms':'demoRealms';}
function liveAccountRef(uid:string){return db.collection('liveAccounts').doc(uid);}
function liveOnly(){if(!liveMode())throw new HttpsError('failed-precondition','LIVE_ONLY');}
// Read both tombstones in the same transaction as mutations; never ingest old saves or balances.
async function liveAccountFence(tx:Transaction,uid:string,allowMissing=false,allowPending=false):Promise<LiveAccount|null>{
 if(!liveMode())return null;
 const [a,legacy]=await Promise.all([tx.get(liveAccountRef(uid)),tx.get(db.collection('users').doc(uid))]);
 if(legacy.exists&&(legacy.data()?.ownerUid!==uid||legacy.data()?.deletionPending!==false))throw new HttpsError('permission-denied','LIVE_ACCOUNT_DISABLED');
 if(!a.exists){if(allowMissing)return null;throw new HttpsError('failed-precondition','LIVE_PROFILE_REQUIRED');}
 let account:LiveAccount;
 try{account=checkLiveAccount(a.data(),uid);}catch{throw new HttpsError('failed-precondition','LIVE_ACCOUNT_INTEGRITY');}
 if(account.deletionPending&&!allowPending)throw new HttpsError('permission-denied','LIVE_ACCOUNT_DISABLED');
 return account;
}
function stateRef(uid:string){return db.collection(playerCollection()).doc(uid);}
function object(raw:unknown,keys:string[]):Record<string,unknown>{if(!exactFields(raw,keys))throw new HttpsError('invalid-argument','INVALID_FIELDS');return raw as Record<string,unknown>;}
function fingerprint(a:Action){return JSON.stringify(Object.fromEntries(Object.keys(a).sort().map(k=>[k,a[k]])));}
function rethrow(e:unknown):never{if(e instanceof HttpsError)throw e;if(e instanceof GameError)throw new HttpsError('failed-precondition',e.reason);if(e instanceof IntegrityError)throw new HttpsError('failed-precondition','STATE_INTEGRITY_FAILED');if(e instanceof Error&&['BALANCE_LIMIT','FORMATION_NOT_READY','FORMATION_OR_HERO_AWAY','INSUFFICIENT_RESOURCES'].includes(e.message))throw new HttpsError('failed-precondition',e.message);if(e instanceof Error&&/^(PALACE|OCCASION|FRONTIER|EXCHANGE|KINGDOM|COURT|LAND|WILD|WORLD|SEAT|CONTEST|DIPLOMACY|MARCH|RALLY|SUPPORT|GARRISON|MATCHUP)_[A-Z_]+$/.test(e.message))throw new HttpsError('failed-precondition',e.message);throw e;}
export const getSessionContract=playerCall('getSessionContract',request=>{
 const uid=guard(request.auth);object(request.data,[]);const env=access(process.env);
 return {environment:env.mode,...(env.mode==='LIVE'?{region:SCHEDULER_REGION}:{}),project:env.mode==='STAGE'||env.mode==='LIVE'?env.project:'demo-break-the-thrones',uid,protocolVersion:STAGE_PROTOCOL,operationJournalVersion:1,ruleset:RULESET,serverTimeMs:Date.now()};
});
// Profile/account endpoints are deliberately LIVE-only, never callable in demo/stage.
export const getLiveProfile=playerCall('getLiveProfile',async request=>{
 liveOnly();const uid=guard(request.auth);object(request.data,[]);
 return runViewTransaction(async tx=>{
  const old=await liveAccountFence(tx,uid,true);
  if(old)return profileView(old);
  const fresh=initialLiveAccount(uid,request.auth?.token,Date.now());
  tx.create(liveAccountRef(uid),fresh);return profileView(fresh);
 });
});
export const updateLiveProfile=playerCall('updateLiveProfile',async request=>{
 liveOnly();const uid=guard(request.auth),data=object(request.data,['operationId','expectedRevision','profile']);
 const op=data.operationId,rev=data.expectedRevision;
 if(typeof op!=='string'||!/^[-a-zA-Z0-9_]{16,80}$/.test(op)||typeof rev!=='number'||!Number.isSafeInteger(rev)||rev<1)throw new HttpsError('invalid-argument','LIVE_PROFILE_INPUT');
 let profile;try{profile=checkedProfile(data.profile);}catch{throw new HttpsError('invalid-argument','LIVE_PROFILE_INPUT');}
 const fingerprint=createHash('sha256').update(JSON.stringify({rev,profile:{displayName:profile.displayName,avatarKind:profile.avatarKind,avatarResource:profile.avatarResource,avatarBase64:profile.avatarBase64}})).digest('hex');
 const receipt=liveAccountRef(uid).collection('profileReceipts').doc(op);
 return runViewTransaction(async tx=>{
  const a=(await liveAccountFence(tx,uid))!,prior=await tx.get(receipt);
  if(prior.exists){
   const p=prior.data();if(p?.fingerprint!==fingerprint)throw new HttpsError('already-exists','LIVE_PROFILE_OPERATION_REUSED');
   if(!Number.isSafeInteger(p.revision)||p.revision> a.revision)throw new HttpsError('failed-precondition','LIVE_ACCOUNT_INTEGRITY');
   return {...profileView(a),acceptedRevision:p.revision,replayed:true};
  }
  if(a.revision!==rev)throw new HttpsError('aborted','LIVE_PROFILE_CONFLICT');
  const next=checkLiveAccount({...a,revision:a.revision+1,updatedAtMs:Date.now(),profile},uid);
  tx.set(liveAccountRef(uid),next);tx.create(receipt,{fingerprint,revision:next.revision,atMs:next.updatedAtMs});
  return {...profileView(next),acceptedRevision:next.revision,replayed:false};
 });
});
export const requestLiveDeletion=playerCall('requestLiveDeletion',async request=>{
 liveOnly();const uid=guard(request.auth),data=object(request.data,['confirm']);
 if(data.confirm!==true||!recentAuthentication(request.auth?.token,Date.now()))throw new HttpsError('failed-precondition','LIVE_RECENT_AUTH_REQUIRED');
 return runViewTransaction(async tx=>{
  const a=(await liveAccountFence(tx,uid,false,true))!;
  if(a.deletionPending)return {deletionPending:true,requestedAtMs:a.updatedAtMs,replayed:true};
  const now=Date.now(),next=checkLiveAccount({...a,deletionPending:true,revision:a.revision+1,updatedAtMs:now},uid);
  tx.set(liveAccountRef(uid),next);
  // Durable owner-review queue: no automatic erase, refund or release of shared assets.
  tx.create(db.collection('liveDeletionRequests').doc(uid),{schemaVersion:1,ownerUid:uid,requestedAtMs:now,status:'PENDING_REVIEW'});
  return {deletionPending:true,requestedAtMs:now,replayed:false};
 });
});
export const getCatalog=playerCall('getCatalog',request=>{
 guard(request.auth);object(request.data,[]);const catalog=strategyCatalog();
 if(access(process.env).mode!=='STAGE')return catalog;
 return (async()=>{try{
  const registry=registryFrom((await registryRef().get()).data(),Date.now());
  if(registryCapacity(process.env)===null)return catalog;
  const entries=registry?.entries??[];
  const legacy=registry?[]:await Promise.all(KINGDOMS.map(k=>realmDoc(k.id).get()));
  const kingdoms=registry?entries.map(({id,number,capacity})=>({id,number,capacity})):legacy.some(d=>d.exists)?KINGDOMS:[];
  return {...catalog,kingdoms:{...catalog.kingdoms,kingdoms,dynamic:true}};
 }catch(e){return rethrow(e);}})();
});
// The same transaction owns the player, operation receipt and contribution high-water mark.
// Clients cannot provide any of these records or a kingdom score.
const realmScope=new AsyncLocalStorage<KingdomId>();
const registryScope=new AsyncLocalStorage<RealmRegistry|null>();
function registryRef(){return db.collection(realmCollection()).doc('demo-operations').collection('configuration').doc('kingdomRegistry');}
function fixedRealm(id:KingdomId){return KINGDOMS.find(k=>k.id===id);}
function validRealmLedger(ledger:RealmLedger){if(![ledger.points,ledger.revision,ledger.contributors].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('KINGDOM_POPULATION_INTEGRITY');return ledger;}
function registryFrom(raw:unknown,now:number){
 const capacity=registryCapacity(process.env);
 if(raw!==undefined&&capacity===null)throw Error('KINGDOM_REGISTRY_MODE');
 return raw===undefined?null:checkedRegistry(raw,capacity!,now);
}
async function activeMaintenanceRealms(){
 if(access(process.env).mode!=='STAGE')return KINGDOMS.map(k=>k.id);
 const r=registryFrom((await registryRef().get()).data(),Date.now());
 // Until bootstrap, old fixed kingdoms still need to be serviced if they exist.
 if(!r&&registryCapacity(process.env)!==null){
  const legacy=await Promise.all(KINGDOMS.map(k=>realmDoc(k.id).get()));
  return legacy.some(d=>d.exists)?KINGDOMS.map(k=>k.id):[];
 }
 return r?r.entries.map(e=>e.id):KINGDOMS.map(k=>k.id);
}
function currentRealm(){const id=realmScope.getStore();if(!id)throw Error('KINGDOM_CONTEXT');return id;}
async function assertWorkerRealm(realm:KingdomId){
 if(!(await activeMaintenanceRealms()).includes(realm))throw Error('KINGDOM_REGISTRY_NOT_OPEN');
}
function realmDoc(id:KingdomId){return db.collection(realmCollection()).doc(id);}
function realmRef(){return realmDoc(currentRealm());}
function personalDeadlineRef(realm:KingdomId,id:string){return realmDoc(realm).collection('personalDeadlines').doc(id);}
function cityVisualRef(p:Point,realm=currentRealm()){return realmDoc(realm).collection('cityVisuals').doc(tileKey(p.x,p.y));}
function writeCityVisual(tx:Transaction,state:State){
 if(state.home)tx.set(cityVisualRef(state.home,residenceId(state)),appearanceRecord(state));
}
function trafficCells(realm:KingdomId,cx:number,cy:number){return realmDoc(realm).collection('chunks').doc(chunkKey(cx,cy)).collection('traffic');}
function trafficQueue(realm:KingdomId){return realmDoc(realm).collection('trafficExpiry');}
function longTraffic(realm:KingdomId){return realmDoc(realm).collection('longTraffic');}
function trafficRefs(r:RouteSnapshot){
 return longRoute(r)?[longTraffic(r.realm).doc(cleanupKey(r))]:routeSectors(r).map(p=>trafficCells(r.realm,p.x,p.y).doc(cleanupKey(r)));
}
function writeTraffic(tx:Transaction,r:RouteSnapshot){
 for(const ref of trafficRefs(r))tx.set(ref,r);
 tx.set(trafficQueue(r.realm).doc(cleanupKey(r)),r);
}
function deleteTraffic(tx:Transaction,r:RouteSnapshot){
 for(const ref of trafficRefs(r))tx.delete(ref);
 tx.delete(trafficQueue(r.realm).doc(cleanupKey(r)));
}
// Track the already-read canonical player snapshot without any extra Firestore read.
// This also covers remote participants (recall at the source, group settlement, support
// dismissal) whose write plan does not carry an explicit previous State.
const trafficReads=new WeakMap<Transaction,Map<string,RouteSnapshot[]>>();
function trafficReadMap(tx:Transaction){let map=trafficReads.get(tx);if(!map){map=new Map();trafficReads.set(tx,map);}return map;}
async function readPlayerDoc(tx:Transaction,ref:DocumentReference){
 const doc=await tx.get(ref);
 if(ref.path.split('/').length===2&&ref.path.split('/')[0]===playerCollection()){
  let prior:RouteSnapshot[]=[];
  if(doc.exists&&!requiresSync(doc)){try{prior=routeSnapshots(doc.data() as State,Date.now());}catch{/* readPlayer validates the real state */}}
  trafficReadMap(tx).set(ref.path,prior);
 }
 return doc;
}
function updateTraffic(tx:Transaction,ref:DocumentReference,state:State,previous?:State){
 const now=Date.now(),next=routeSnapshots(state,now),cache=trafficReadMap(tx),prior=cache.get(ref.path)??(previous?routeSnapshots(previous,now):[]);
 for(const r of prior){
  const n=next.find(x=>routeKey(x)===routeKey(r)&&x.realm===r.realm);
  if(!n)deleteTraffic(tx,r);
  else if(cleanupKey(r)!==cleanupKey(n))deleteTraffic(tx,r);
 }
 for(const r of next)if(!prior.some(p=>sameRoute(p,r)))writeTraffic(tx,r);
 cache.set(ref.path,next);
}
async function readTraffic(tx:Transaction,player:State,cx:number,cy:number,now:number){
 const realm=currentRealm(),[page,longPage]=await Promise.all([
  tx.get(trafficCells(realm,cx,cy).orderBy(FieldPath.documentId()).startAfter(trafficAfter(now)).limit(TRAFFIC_RULES.candidates+1)),
  tx.get(longTraffic(realm).orderBy(FieldPath.documentId()).startAfter(trafficAfter(now)).limit(TRAFFIC_RULES.candidates+1))]);
 return trafficView(page.docs.map(d=>({id:d.id,data:d.data()})),player,cx,cy,now,longPage.docs.map(d=>({id:d.id,data:d.data()})));
}
function writePlayer(tx:Transaction,ref:DocumentReference,state:State,previous?:State){
 const uid=ref.path.split('/')[1];if(ref.path!==playerCollection()+'/'+uid)throw Error('PERSONAL_DEADLINE_INTEGRITY');
 const realm=residenceId(state),task=personalDeadline(uid,realm,state),work=personalDeadlineRef(realm,personalDeadlineKey(uid));
 tx.set(ref,state);if(task)tx.set(work,task);else tx.delete(work);
 // Separate from occupancy: a visual record alone can never create a castle.
 if(state.home&&!sameCityAppearance(previous,state))writeCityVisual(tx,state);
 updateTraffic(tx,ref,state,previous);
}
function memberRef(uid:string,realm=currentRealm()){return realmDoc(realm).collection('contributions').doc(uid);}
function scopedTransaction<T>(uid:string,fn:(tx:Transaction)=>Promise<T>,allocate=false,registrationToken?:unknown){
 const j=journalScope.getStore();
 if(j&&j.uid!==uid)throw new HttpsError('internal','JOURNAL_SCOPE_INVALID');
 return runViewTransaction(async tx=>{
  const account=await liveAccountFence(tx,uid,allocate&&registrationToken!==undefined);
  const fresh=liveMode()&&allocate&&registrationToken!==undefined&&!account?initialLiveAccount(uid,registrationToken,Date.now()):null;
  const receipt=j?stateRef(uid).collection('requestReceipts').doc(j.id):null;
  if(j&&receipt){
   const existing=await tx.get(receipt),status=journalStatus(j,existing.data(),existing.exists).status;
   if(status==='ACCEPTED')throw new HttpsError('already-exists','JOURNAL_ALREADY_ACCEPTED');
   if(status==='CLOSED')throw new HttpsError('failed-precondition','JOURNAL_CLOSED');
   if(status==='CONFLICT')throw new HttpsError('failed-precondition','JOURNAL_ID_REUSED');
   if(status==='UNVERIFIED')throw new HttpsError('unavailable','JOURNAL_RECEIPT_INCONSISTENT');
  }
  const invoke=async()=>{
  const player=await readPlayerDoc(tx,stateRef(uid));let id=residenceId(player.exists?player.data() as State:undefined);
  let registry:RealmRegistry|null=null,changed=false;
  if(access(process.env).mode==='STAGE'){
   const now=Date.now(),capacity=registryCapacity(process.env),record=await tx.get(registryRef());
   registry=registryFrom(record.data(),now);
   if(capacity!==null){
    if(!registry){
     const legacy=await Promise.all(KINGDOMS.map(k=>tx.get(realmDoc(k.id))));
     registry=bootstrapRegistry(capacity,legacy.map(d=>({exists:d.exists,contributors:d.exists?validRealmLedger(d.data() as RealmLedger).contributors:0})));
     changed=!!registry;
     if(player.exists&&!allocate)throw new GameError('SYNC_REQUIRED');
    }
    if(allocate&&!player.exists){
     const admission=admitRealm(registry,capacity,now),prior=registry?.entries.find(e=>e.id===admission.id);
     const ledger=await tx.get(realmDoc(admission.id));
     if(admission.created&&ledger.exists||!admission.created&&(ledger.exists?validRealmLedger(ledger.data() as RealmLedger).contributors:0)!==prior!.admitted)throw Error('KINGDOM_REGISTRY_LEDGER');
     id=admission.id;registry=admission.registry;changed=true;
    }else if(player.exists){
     if(!registry)throw Error('KINGDOM_REGISTRY_NOT_OPEN');
     const entry=realmEntry(registry,id);
     {
      const [ledger,member]=await Promise.all([tx.get(realmDoc(id)),tx.get(memberRef(uid,id))]);
      if(!ledger.exists||!member.exists||validRealmLedger(ledger.data() as RealmLedger).contributors!==entry.admitted)throw Error('KINGDOM_REGISTRY_LEDGER');
     }
    }
    if(allocate||player.exists){
     const result=await registryScope.run(registry,()=>realmScope.run(id,()=>fn(tx)));
     // New player and allocation are committed together, after all handler reads.
     if(changed)tx.set(registryRef(),registry!);
     return result;
    }
   }
  }
  if(allocate&&!player.exists&&liveMode())id=FIRST_KINGDOM;
  else if(allocate&&!player.exists){const docs=await Promise.all(KINGDOMS.map(k=>tx.get(realmDoc(k.id))));id=chooseKingdom(Object.fromEntries(KINGDOMS.map((k,i)=>[k.id,docs[i].exists?(docs[i].data() as RealmLedger).contributors:0])));}
  if(!fixedRealm(id))throw Error('KINGDOM_DESTINATION');
  return registryScope.run(null,()=>realmScope.run(id,()=>fn(tx)));
  };
  const result=await invoke();
  if(fresh)tx.create(liveAccountRef(uid),fresh);
  if(j&&receipt){
   const record=newReceipt(j,'ACCEPTED',Date.now());tx.create(receipt,record);
   return {...result,journalReceipt:{method:j.method,requestId:j.id,status:record.status,recordedAtMs:record.recordedAtMs}};
  }
  return result;
 });
}
// Status remains readable even if the player moved kingdoms, lost membership, or
// the gameplay state cannot be loaded. Closing fences late in-flight execution.
async function resolveJournal(request:CallableRequest<unknown>,close:boolean){
 const uid=guard(request.auth),data=object(request.data,['method','request']),j=journalRequest(data.method,data.request);
 const ref=stateRef(uid).collection('requestReceipts').doc(j.id);
 return runViewTransaction(async tx=>{
  await liveAccountFence(tx,uid);
  const existing=await tx.get(ref);let result=journalStatus(j,existing.data(),existing.exists);
  if(close&&result.status==='NOT_FOUND'){
   const record=newReceipt(j,'CLOSED',Date.now());tx.create(ref,record);result={status:record.status,recordedAtMs:record.recordedAtMs};
  }
  return {...result,method:j.method,requestId:j.id,serverTimeMs:Date.now()};
 });
}
export const getPendingOperation=playerCall('getPendingOperation',request=>resolveJournal(request,false));
export const closePendingOperation=playerCall('closePendingOperation',request=>resolveJournal(request,true));

function readRealm(realm:DocumentSnapshot,member:DocumentSnapshot){
 const ledger=realm.exists?realm.data() as RealmLedger:emptyRealm();
 return {ledger,member:member.exists?member.data() as RealmMember:undefined};
}
function commitRealm(tx:Transaction,uid:string,plan:ReturnType<typeof reconcileRealm>){
 if(plan.changed){tx.set(realmRef(),plan.ledger,{merge:true});tx.set(memberRef(uid),plan.member);}
}
function response(state:State,now:number,plan:ReturnType<typeof reconcileRealm>){
 const player=assertPlayerIntegrity(cleanPlayer(state)),context=withRealm(player,plan.ledger.points),military=militaryView(context,now);
 return {serverTimeMs:now,state:player,derived:{...derived(context,now),administration:administrationView(context,now),military,cityOperations:cityOperations(player,now,military.command),cityWar:marchView(player,now),rally:rallyPersonalView(player,now),reinforcements:supportView(player,now),sharedRealm:sharedRealmView(plan.ledger,plan.member,now)}};
}
function readPlayer(doc:DocumentSnapshot,now:number){const s=assertPlayerIntegrity(cleanPlayer(migrate(doc.data(),now)));try{if(residenceId(s)!==currentRealm())throw Error('realm');checkProvincePlayer(s,'SHARED');checkOccasions(s.activities,'SHARED');}catch{throw new IntegrityError('shared.mode');}return s;}
function settledPlayer(doc:DocumentSnapshot,now:number){return assertPlayerIntegrity(settle(doc.exists?readPlayer(doc,now):initialState(now),now));}
function requiresSync(doc:DocumentSnapshot){const raw=doc.data();return !doc.exists||raw?.schemaVersion!==2||raw?.ruleset!==RULESET||Object.hasOwn(raw??{},'developmentTargets')||Object.hasOwn(raw??{},'sharedRealmPoints');}
export const syncState=playerCall('syncState',async request=>{
 const uid=guard(request.auth);object(request.data,[]);const ref=stateRef(uid);
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m]=await Promise.all([readPlayerDoc(tx,ref),tx.get(realmRef()),tx.get(memberRef(uid))]);const now=Date.now();
  let state=settledPlayer(doc,now);if(!doc.exists)state.kingdom={id:currentRealm(),freeUsed:false,assignedAtMs:now,lastTransferAtMs:null,lastRelocateAtMs:null};const owner=await registerCityPlan(tx,uid,state);
  const supportDefense=await automaticSupportDefensePlan(tx,uid,state,now);
  const auto=supportDefense?null:await automaticMarchPlan(tx,uid,state,now);if(auto)state=auto.state;
  const rally=supportDefense?null:await automaticRallyPlan(tx,uid,state,now);if(rally)state=rally.state;
  const rallyRepair=await repairLegacyRallyDeadline(tx,uid,state);
  const wildAuto=await automaticWildPlan(tx,uid,state,now);if(wildAuto)state=wildAuto.state;
  const base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,state);
  const changed=requiresSync(doc)||state.revision!==doc.data()?.revision;
  const task=changed?null:personalDeadline(uid,currentRealm(),state);
  let repairVisual=false;
  if(state.home){
   const [cell,visual]=await Promise.all([tx.get(cityCell(state.home)),tx.get(cityVisualRef(state.home))]);
   if(cell.exists){checkHomeCell(state.home,cell.data());repairVisual=!equalCityAppearance(readCityAppearance(visual.data(),currentRealm(),state.home),cityAppearance(state));}
  }
  const trafficRepairs:RouteSnapshot[]=[];
  const priorRoutes=doc.exists&&!requiresSync(doc)?routeSnapshots(doc.data() as State,now):[];
  for(const route of routeSnapshots(state,now).filter(r=>!changed||priorRoutes.some(p=>sameRoute(p,r)))){
   const q=await tx.get(trafficQueue(route.realm).doc(cleanupKey(route)));
   const saved=readRoute(q.data(),route.realm,cleanupKey(route),true);
   if(!saved||!sameRoute(saved,route)){trafficRepairs.push(route);continue;}
   // Repair the currently visible sector as well, even if its cleanup task survived.
   const sector=longRoute(route)?null:routeSectors(route).find(p=>sighting(route,p.x,p.y,now)!==null);
   if(longRoute(route)||sector){
    const cell=await tx.get(longRoute(route)?longTraffic(route.realm).doc(cleanupKey(route)):trafficCells(route.realm,sector!.x,sector!.y).doc(cleanupKey(route)));
    const current=readRoute(cell.data(),route.realm,cleanupKey(route),true);
    if(!current||!sameRoute(current,route))trafficRepairs.push(route);
   }
  }
  let repairTask=false;
  if(task){
   const existing=await tx.get(personalDeadlineRef(currentRealm(),task.id));
   try{repairTask=!existing.exists||!samePersonalDeadline(checkPersonalDeadline(existing.data(),task.id,currentRealm()),task);}catch{repairTask=true;}
  }
  await recordEnrolledPalace(tx,uid,now,plan,state);
  if(repairTask&&task)tx.set(personalDeadlineRef(currentRealm(),task.id),task);
  if(owner)tx.set(owner,{uid});
  if(supportDefense)for(const w of supportDefense)commitMarchWrite(tx,w);
  if(auto)for(const w of auto.writes)commitMarchWrite(tx,w);
  if(rally)for(const w of rally.writes)commitMarchWrite(tx,w);
  if(rallyRepair)commitMarchWrite(tx,rallyRepair);
  if(wildAuto)for(const w of wildAuto.writes)commitMarchWrite(tx,w);
  const oldSupport=doc.data()?.supportDuty;if(oldSupport?.returnAtMs!=null&&oldSupport.returnAtMs<=now&&state.supportDuty?.id!==oldSupport.id)tx.delete(supportReturnRef(oldSupport.id));
  const priorDuty=doc.data()?.rallyDuty;
  if(priorDuty?.returnAtMs!=null&&priorDuty.returnAtMs<=now&&state.rallyDuty?.id!==priorDuty.id)tx.delete(rallyDeadlineRef(rallyReturnKey(priorDuty.id,uid)));
  const previous=doc.exists&&!requiresSync(doc)?doc.data() as State:undefined;
  if(changed)writePlayer(tx,ref,state,previous);
  if(repairVisual&&(!changed||sameCityAppearance(previous,state)))writeCityVisual(tx,state);
  for(const route of trafficRepairs)writeTraffic(tx,route);
  commitRealm(tx,uid,plan);return response(state,now,plan);
 },true,request.auth?.token);}catch(e){return rethrow(e);}
});
async function execute(uid:string,data:Record<string,unknown>){
 const {operationId,expectedRevision}=data;
 if(typeof operationId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(operationId)||/^__.*__$/.test(operationId)||typeof expectedRevision!=='number'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new HttpsError('invalid-argument','INVALID_INPUT');
 let action:Action;try{action=parseAction(data.action);if(action.type==='PLEDGE_LOCAL_PROVINCE'||action.type==='CLAIM_LOCAL_PROVINCE')throw new GameError('PROVINCE_LOCAL_ONLY');}catch(e){if(e instanceof GameError)throw new HttpsError('invalid-argument',e.reason);throw e;}
 const key=fingerprint(action),ref=stateRef(uid),op=ref.collection('operations').doc(operationId);
 try{return await scopedTransaction(uid,async tx=>{
  const [record,doc,r,m]=await Promise.all([tx.get(op),readPlayerDoc(tx,ref),tx.get(realmRef()),tx.get(memberRef(uid))]);const now=Date.now();
  if(!doc.exists)throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const old=readPlayer(doc,now),base=readRealm(r,m);
  if(record.exists){const prior=record.data()!;if(!validReceipt(prior,old.revision))throw new HttpsError('failed-precondition','OPERATION_RECEIPT_INCONSISTENT');const priorKey=prior.actionKey??fingerprint({type:'UPGRADE_BUILDING',building:prior.building});
   if(priorKey!==key||prior.expectedRevision!==expectedRevision)throw new HttpsError('already-exists','OPERATION_ID_REUSED');
   const state=settle(old,now),plan=reconcileRealm(base.ledger,base.member,state);
   await recordEnrolledPalace(tx,uid,now,plan,state);
   if(requiresSync(doc)||state.revision!==old.revision)writePlayer(tx,ref,state,old);
   commitRealm(tx,uid,plan);return {...response(state,now,plan),acceptedRevision:prior.acceptedRevision,replayed:true};
  }
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  if(old.revision!==expectedRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
  const settled=settle(old,now),before=reconcileRealm(base.ledger,base.member,settled);
  if(wildPending(settled,now)&&action.type!=='FINISH_WILD')throw Error('WILD_SYNC_REQUIRED');
  if(dueMarches(settled,now).length)throw Error('MARCH_SYNC_REQUIRED');
  if(settled.rallyDuty?.returnAtMs===null&&settled.rallyDuty.arriveAtMs!==null&&now>=settled.rallyDuty.arriveAtMs)throw Error('RALLY_SYNC_REQUIRED');
  if(marchAction(action.type)||rallyAction(action.type)||supportAction(action.type)){
   const result=supportAction(action.type)?await planSupportAction(tx,uid,settled,action,operationId,now,old.revision):rallyAction(action.type)?await planRallyAction(tx,uid,settled,action,operationId,now,old.revision):await planCityMarch(tx,uid,settled,action,operationId,now,old.revision);
   const remoteMember=result.other?await tx.get(memberRef(result.other.uid)):null;
   const remotePlan=result.other?reconcileRealm(base.ledger,remoteMember?.exists?remoteMember.data() as RealmMember:undefined,result.other.state):null;
   const plan=reconcileRealm(remotePlan?.ledger??base.ledger,base.member,result.state);
   await recordEnrolledPalace(tx,uid,now,plan,result.state);
   if(remotePlan?.changed&&result.other){tx.set(memberRef(result.other.uid),remotePlan.member);if(!plan.changed)tx.set(realmRef(),remotePlan.ledger,{merge:true});}
   for(const w of result.writes)commitMarchWrite(tx,w);
   writePlayer(tx,ref,result.state,old);tx.create(op,{actionKey:key,expectedRevision,acceptedRevision:result.state.revision,createdAtMs:now});commitRealm(tx,uid,plan);
   return {...response(result.state,now,plan),fieldAction:result.view,acceptedRevision:result.state.revision,replayed:false};
  }
  if(worldFieldAction(action)||seatAction(action.type)||fundAction(action.type)||contestAction(action.type)){
   const result=contestAction(action.type)?await planContestAction(tx,uid,settled,action,operationId,now,old.revision):fundAction(action.type)?await planFundAction(tx,uid,settled,action,operationId,now,old.revision):seatAction(action.type)?await planSeatAction(tx,uid,settled,action,operationId,now,old.revision):await planFieldAction(tx,uid,settled,action,operationId,now,old.revision);
   const plan=reconcileRealm(base.ledger,base.member,result.state);
   await recordEnrolledPalace(tx,uid,now,plan,result.state);
   for(const write of result.writes)commitMarchWrite(tx,write);
   writePlayer(tx,ref,result.state,old);tx.create(op,{actionKey:key,expectedRevision,acceptedRevision:result.state.revision,createdAtMs:now});commitRealm(tx,uid,plan);
   return {...response(result.state,now,plan),fieldAction:result.view,acceptedRevision:result.state.revision,replayed:false};
  }
  requireVisibleResource(action);
  if(kingdomMove(action)){
   const move=await planKingdomMove(tx,uid,settled,action,now,old.revision,before);
   const receipt:MobilityReceipt={kind:move.transfer?'TRANSFER':'RELOCATE',from:settled.home! as MobilityReceipt['from'],to:move.state.home! as MobilityReceipt['to'],atMs:now,revision:move.state.revision};
   if(move.transfer){
    tx.delete(ref.collection('mobility').doc('RELOCATE'));
    if(move.registry)tx.set(registryRef(),move.registry);
    tx.delete(personalDeadlineRef(currentRealm(),personalDeadlineKey(uid)));
    commitRealm(tx,uid,before);
    tx.set(realmDoc(move.destination),move.plan.ledger,{merge:true});tx.create(memberRef(uid,move.destination),move.plan.member);
    tx.create(ref.collection('kingdomTransfers').doc(operationId),{from:currentRealm(),to:move.destination,oldHome:settled.home,newHome:move.state.home,atMs:now,regional:move.archive});
    tx.set(realmRef().collection('departedResidents').doc(allianceIdentity(uid)),{atMs:now});
   }else{await recordEnrolledPalace(tx,uid,now,before,move.state);commitRealm(tx,uid,before);}
   tx.set(ref.collection('mobility').doc(receipt.kind),receipt);
   tx.delete(cityVisualRef(settled.home!));tx.delete(move.source);tx.create(move.target,{x:move.state.home!.x,y:move.state.home!.y,kind:'CASTLE'});tx.delete(move.sourceOwner);tx.create(move.targetOwner,{uid});
   writePlayer(tx,ref,move.state,old);tx.create(op,{actionKey:key,expectedRevision,acceptedRevision:move.state.revision,createdAtMs:now});
   return {...response(move.state,now,move.plan),acceptedRevision:move.state.revision,replayed:false};
  }
  if(exchangeCommand(action)){
   const trade=await planExchange(tx,uid,settled,action,operationId,now,old.revision);
   const other=trade.partner?await tx.get(memberRef(trade.partner.uid)):null;
   const remotePlan=trade.partner?reconcileRealm(base.ledger,other?.exists?other.data() as RealmMember:undefined,trade.partner.state):null;
   const plan=reconcileRealm(remotePlan?.ledger??base.ledger,base.member,trade.state);
   await recordEnrolledPalace(tx,uid,now,plan,trade.state);
   if(remotePlan?.changed&&trade.partner){tx.set(memberRef(trade.partner.uid),remotePlan.member);if(!plan.changed)tx.set(realmRef(),remotePlan.ledger,{merge:true});}
   commitExchange(tx,trade);writePlayer(tx,ref,trade.state,old);tx.create(op,{actionKey:key,expectedRevision,acceptedRevision:trade.state.revision,createdAtMs:now});commitRealm(tx,uid,plan);
   return {...response(trade.state,now,plan),acceptedRevision:trade.state.revision,replayed:false};
  }
  // Preserve the submitted revision contract: settlement and action are one atomic commit.
  const calendar=action.type==='ENROLL_OCCASION'?await readOccasionCalendar(tx,now):action.type==='REPORT_OCCASION'?[]:undefined;
  const field=frontierCommand(action)?await readFrontierContext(tx,uid,settled,action.region as number):undefined;
  const prize=action.type==='CLAIM_PALACE_PRIZE'?await readPalacePrize(tx,uid,action.weekId as number,now):undefined;
  const state=cleanPlayer(applyAction(withRealm({...settled,revision:old.revision},before.ledger.points),action,operationId,now,calendar,field?.context,prize));
  const fieldReport=action.type==='REPORT_FRONTIER'&&field?reportFrontier(field.context.public,field.mark,frontierRegion(state,action.region as number).earned.length):undefined;
  const eventWrites=occasionCommand(action)?await planOccasionReports(tx,uid,settled,state):[];
  const plan=reconcileRealm(base.ledger,base.member,state);
  await recordEnrolledPalace(tx,uid,now,plan,state);
  commitOccasionReports(tx,eventWrites);if(fieldReport?.changed&&field){tx.set(field.ref,fieldReport.public);tx.set(field.member,{achieved:fieldReport.reported});}writePlayer(tx,ref,state,old);tx.create(op,{actionKey:key,expectedRevision,acceptedRevision:state.revision,createdAtMs:now});commitRealm(tx,uid,plan);
  return {...response(state,now,plan),acceptedRevision:state.revision,replayed:false};
 });}catch(e){return rethrow(e);}
}
export const gameAction=playerCall('gameAction',request=>execute(guard(request.auth),object(request.data,['operationId','expectedRevision','action'])));
export const upgradeBuilding=playerCall('upgradeBuilding',request=>{const uid=guard(request.auth),data=object(request.data,['operationId','expectedRevision','building']);return execute(uid,{operationId:data.operationId,expectedRevision:data.expectedRevision,action:{type:'UPGRADE_BUILDING',building:data.building}});});

function cells(cx:number,cy:number,realm=currentRealm()){return realmDoc(realm).collection('chunks').doc(chunkKey(cx,cy)).collection('cells');}
function worldFailure(e:unknown):never{
 if(e instanceof Error&&e.message==='INVALID_SECTOR')throw new HttpsError('invalid-argument','INVALID_SECTOR');
 if(e instanceof Error&&['WORLD_CELL_INTEGRITY','JOIN_WORLD_REQUIRED'].includes(e.message))throw new HttpsError('failed-precondition',e.message);
 return rethrow(e);
}
export const joinWorld=playerCall('joinWorld',async request=>{
 const uid=guard(request.auth);object(request.data,[]);const ref=stateRef(uid);
 const seed=createHash('sha256').update(uid).digest().readUInt32BE(0);
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m]=await Promise.all([readPlayerDoc(tx,ref),tx.get(realmRef()),tx.get(memberRef(uid))]);const now=Date.now();if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const old=readPlayer(doc,now),settled=assertPlayerIntegrity(settle(old,now)),base=readRealm(r,m);
  if(old.home){
   const h=old.home,cell=await tx.get(cells(Math.floor(h.x/CHUNK_SIZE),Math.floor(h.y/CHUNK_SIZE)).doc(tileKey(h.x,h.y)));
   checkHomeCell(h,cell.data());
   const owner=await registerCityPlan(tx,uid,settled),visual=await tx.get(cityVisualRef(h));
   const plan=reconcileRealm(base.ledger,base.member,settled);
   await recordEnrolledPalace(tx,uid,now,plan,settled);
   if(owner)tx.set(owner,{uid});
   if(settled.revision!==old.revision)writePlayer(tx,ref,settled,old);
   if(!equalCityAppearance(readCityAppearance(visual.data(),currentRealm(),h),cityAppearance(settled))&&(settled.revision===old.revision||sameCityAppearance(old,settled)))writeCityVisual(tx,settled);
   commitRealm(tx,uid,plan);return {...response(settled,now,plan),replayed:true};
  }
  for(let i=0;i<32;i++){
   const p=candidate(seed,i);if(protectedLand(p.x,p.y))continue;
   const cell=cells(Math.floor(p.x/CHUNK_SIZE),Math.floor(p.y/CHUNK_SIZE)).doc(tileKey(p.x,p.y));
   if((await tx.get(cell)).exists||await hasPlot(tx,p)||(await tx.get(cityOwnerRef(p))).exists)continue;
   const state:State={...settled,home:{...p,realm:currentRealm()},revision:settled.revision+1};
   const plan=reconcileRealm(base.ledger,base.member,state);
   await recordEnrolledPalace(tx,uid,now,plan,state);
   tx.create(cell,{x:p.x,y:p.y,kind:'CASTLE'});tx.create(cityOwnerRef(p),{uid});writePlayer(tx,ref,state);commitRealm(tx,uid,plan);return {...response(state,now,plan),replayed:false};
  }throw new HttpsError('resource-exhausted','WORLD_ALLOCATION_BUSY');
 });}catch(e){return worldFailure(e);}
});
// Discover every occupied castle in the caller's own kingdom without scanning 1024 sectors.
export const getKingdomCastles=playerCall('getKingdomCastles',async request=>{
 const uid=guard(request.auth),data=object(request.data,['after']);
 try{
  if(data.after!==null)castleDirectoryPoint(data.after);
  return await scopedTransaction(uid,async tx=>{
   const player=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),old=readPlayer(player,now),h=old.home;
   if(!h)throw new HttpsError('failed-precondition','JOIN_WORLD_REQUIRED');
   let query=realmRef().collection('cityOwners').orderBy(FieldPath.documentId()).limit(CASTLE_DIRECTORY_PAGE_SIZE+1).select();
   if(typeof data.after==='string')query=query.startAfter(data.after);
   const page=await tx.get(query);
   const points=page.docs.map(d=>castleDirectoryPoint(d.id));
   const [location,...occupancy]=await Promise.all([tx.get(cityCell(h)),...points.map(p=>tx.get(cityCell(p)))]);
   checkHomeCell(h,location.data());
   const result=castleDirectoryPage(data.after,page.docs.map((d,i)=>({id:d.id,data:occupancy[i].data()})));
   return {realm:currentRealm(),home:{x:h.x,y:h.y},serverTimeMs:now,...result};
  });
 }catch(e){return worldFailure(e);}
});

export const getSector=playerCall('getSector',async request=>{
 const uid=guard(request.auth),data=object(request.data,['cx','cy','after']);
 try{
  const search=sectorQuery(data.cx,data.cy,data.after);
  return await scopedTransaction(uid,async tx=>{
   const player=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),old=readPlayer(player,now);
   if(!old.home)throw new HttpsError('failed-precondition','JOIN_WORLD_REQUIRED');
   const h=old.home;
   let q=cells(search.cx,search.cy).orderBy(FieldPath.documentId()).limit(SECTOR_PAGE_SIZE+1);
   if(search.after!==null)q=q.startAfter(search.after);
   // Same transaction and validation as before. Independent reads travel together,
   // instead of making the world entry wait for each Firestore round trip in series.
   const projected=assertPlayerIntegrity(settle(old,now));
   const anchor=wildAnchor(search.cx,search.cy);
   const [location,page,land,wild,contestIndex,member,traffic]=await Promise.all([
    tx.get(cells(Math.floor(h.x/CHUNK_SIZE),Math.floor(h.y/CHUNK_SIZE)).doc(tileKey(h.x,h.y))),tx.get(q),
    readLand(tx,search.cx,search.cy),
    anchor?Promise.all([tx.get(wildRef(anchor)),tx.get(cityCell(anchor))]):Promise.resolve(null),
    readContestIndex(tx,search.cx,search.cy),charterMembership(tx,uid),
    readTraffic(tx,projected,search.cx,search.cy,now)
   ]);
   checkHomeCell(h,location.data());
   const view=sectorView(search,page.docs.map(d=>({id:d.id,data:d.data()})),projected,old.revision,now);
   const [visuals,ownContest]=await Promise.all([Promise.all(view.castles.map(c=>tx.get(cityVisualRef(c)))),member?readContestLock(tx,member.tag):Promise.resolve(null)]);
   const castleAppearances=view.castles.flatMap((c,i)=>{const a=c.x===h.x&&c.y===h.y?cityAppearance(old):readCityAppearance(visuals[i].data(),currentRealm(),c);return a?[{x:c.x,y:c.y,appearance:a}]:[];});
   let creatures:ReturnType<typeof wildView>[]=[];
   if(anchor&&wild&&!wild[1].exists)creatures=[wildView(anchor,checkWildLease(wild[0].data(),anchor),now,allianceIdentity(uid))];
   for(const mark of Object.values(contestIndex.board.items)){const plot=land.board.plots[tileKey(mark.x,mark.y)];if(!plot||plot.tag!==mark.holder||plot.flagLevel!==0)throw Error('CONTEST_INDEX_INTEGRITY');}
   return {...view,traffic,fieldMissions:fieldMissionView(projected),castleAppearances,homeAppearance:cityAppearance(old),cityWar:marchView(projected,now),rally:rallyPersonalView(projected,now),reinforcements:supportView(projected,now),contests:Object.values(contestIndex.board.items),ownContest,landDuty:projected.landDuty??null,nodes:visibleNodes(search.cx,search.cy).map(n=>playerResourceSite(projected,n)),landRevision:land.board.revision,territory:Object.values(land.board.plots),creatures,wildlifeDirectory:nearbyWildAnchors(h),wildlife:{active:projected.wildlife?.active??null,history:projected.wildlife?.history??[],completed:projected.wildlife?.completed??0,dailyLimit:WILD_LIMIT}};
  });
 }catch(e){return worldFailure(e);}
});

// Display-only batch: same canonical cells, lands and appearance records as getSector,
 // but no command quotes, private armies, inventory or repeated profile reads.
export const getViewportSectors=playerCall('getViewportSectors',async request=>{
 const uid=guard(request.auth),data=object(request.data,['sectors']);
 try{
  const queries=viewportBatch(data.sectors);
  return await scopedTransaction(uid,async tx=>{
   const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),old=readPlayer(doc,now),h=old.home;
   if(!h)throw new HttpsError('failed-precondition','JOIN_WORLD_REQUIRED');
   const home=await tx.get(cityCell(h));checkHomeCell(h,home.data());
   const projected=assertPlayerIntegrity(settle(old,now));
   const sectors=await Promise.all(queries.map(async search=>{
    const {cx,cy}=search;
    const anchor=wildAnchor(cx,cy);
    const [page,land,contests,wild]=await Promise.all([
     tx.get(cells(cx,cy).orderBy(FieldPath.documentId()).limit(SECTOR_PAGE_SIZE+1)),
     readLand(tx,cx,cy),readContestIndex(tx,cx,cy),
     anchor?Promise.all([tx.get(wildRef(anchor)),tx.get(cityCell(anchor))]):Promise.resolve(null)]);
    const rows=sectorPage(search,page.docs.map(d=>({id:d.id,data:d.data()})));
    const visuals=await Promise.all(rows.castles.map(c=>tx.get(cityVisualRef(c))));
    const castles=rows.castles.map((c,i)=>({...c,appearance:c.x===h.x&&c.y===h.y?cityAppearance(old):readCityAppearance(visuals[i].data(),currentRealm(),c)}));
    for(const mark of Object.values(contests.board.items)){
     const plot=land.board.plots[tileKey(mark.x,mark.y)];if(!plot||plot.tag!==mark.holder||plot.flagLevel!==0)throw Error('CONTEST_INDEX_INTEGRITY');
    }
    const territory=Object.values(land.board.plots).map(p=>({x:p.x,y:p.y,tag:p.tag,flagLevel:p.flagLevel,development:p.development??0,contested:!!contests.board.items[tileKey(p.x,p.y)]}));
    const nodes=visibleNodes(cx,cy).map(n=>({id:n.id,x:n.x,y:n.y,resource:n.resource}));
    const creatures: {x:number;y:number;type:string;level:number;phase:string;nextAtMs:number|null;revision:number}[]=[];
    if(anchor&&wild&&!wild[1].exists){
     const a=wildView(anchor,checkWildLease(wild[0].data(),anchor),now,allianceIdentity(uid));
     creatures.push({x:a.x,y:a.y,type:a.type,level:a.level,phase:a.phase,nextAtMs:a.nextAtMs,revision:a.revision});
    }
    return {cx,cy,bounds:sectorBounds(cx,cy),castles,nodes,territory,creatures,more:rows.nextCursor!==null};
   }));
   return {realm:currentRealm(),home:{x:h.x,y:h.y},playerRevision:old.revision,serverTimeMs:now,balance:{...projected.resources},sectors};
  });
 }catch(e){return worldFailure(e);}
});

// A map-only request, no sync, no world atlas reads, no automatic background polling.
export const getSectorTraffic=playerCall('getSectorTraffic',async request=>{
 const uid=guard(request.auth),data=object(request.data,['cx','cy']);
 try{
  const search=sectorQuery(data.cx,data.cy,null);
  return await scopedTransaction(uid,async tx=>{
   const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),player=readPlayer(doc,now);
   if(!player.home)throw new HttpsError('failed-precondition','JOIN_WORLD_REQUIRED');
   return {realm:currentRealm(),cx:search.cx,cy:search.cy,playerRevision:player.revision,...await readTraffic(tx,player,search.cx,search.cy,now)};
  });
 }catch(e){return worldFailure(e);}
});
// One authoritative anonymous sighting read for up to three visible sectors.
export const getViewportTraffic=playerCall('getViewportTraffic',async request=>{
 const uid=guard(request.auth),data=object(request.data,['sectors']);
 try{
  const queries=viewportBatch(data.sectors);
  return await scopedTransaction(uid,async tx=>{
   const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),player=readPlayer(doc,now);
   if(!player.home)throw new HttpsError('failed-precondition','JOIN_WORLD_REQUIRED');
   const realm=currentRealm();
   const longPage=await tx.get(longTraffic(realm).orderBy(FieldPath.documentId()).startAfter(trafficAfter(now)).limit(TRAFFIC_RULES.candidates+1));
   const longRows=longPage.docs.map(d=>({id:d.id,data:d.data()}));
   const sectors=await Promise.all(queries.map(async q=>{
    const page=await tx.get(trafficCells(realm,q.cx,q.cy).orderBy(FieldPath.documentId()).startAfter(trafficAfter(now)).limit(TRAFFIC_RULES.candidates+1));
    return {cx:q.cx,cy:q.cy,...trafficView(page.docs.map(d=>({id:d.id,data:d.data()})),player,q.cx,q.cy,now,longRows)};
   }));
   return {realm,playerRevision:player.revision,sectors};
  });
 }catch(e){return worldFailure(e);}
});
export const previewGameAction=playerCall('previewGameAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['action','expectedRevision']);
 if(typeof data.expectedRevision!=='number'||!Number.isSafeInteger(data.expectedRevision)||data.expectedRevision<0)throw new HttpsError('invalid-argument','INVALID_REVISION');
 let action:Action;try{action=parseAction(data.action);if(action.type==='PLEDGE_LOCAL_PROVINCE'||action.type==='CLAIM_LOCAL_PROVINCE')throw new GameError('PROVINCE_LOCAL_ONLY');}catch(e){if(e instanceof GameError)throw new HttpsError('invalid-argument',e.reason);throw e;}
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid))]);const now=Date.now();
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const old=readPlayer(doc,now);if(old.revision!==data.expectedRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
  const state=settle(old,now),base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,state);
  if(wildPending(state,now)&&action.type!=='FINISH_WILD')throw Error('WILD_SYNC_REQUIRED');
  if(dueMarches(state,now).length)throw Error('MARCH_SYNC_REQUIRED');
  if(state.rallyDuty?.returnAtMs===null&&state.rallyDuty.arriveAtMs!==null&&now>=state.rallyDuty.arriveAtMs)throw Error('RALLY_SYNC_REQUIRED');
  if(marchAction(action.type)||rallyAction(action.type)||supportAction(action.type)){
   const next=supportAction(action.type)?await planSupportAction(tx,uid,state,action,'preview-support',now,old.revision,true):rallyAction(action.type)?await planRallyAction(tx,uid,state,action,'preview-rally',now,old.revision,true):await planCityMarch(tx,uid,state,action,'preview-city-march',now,old.revision,true);
   return {serverTimeMs:now,revision:old.revision,balanceDelta:Object.fromEntries(['wheat','iron','gold'].map(k=>[k,next.state.resources[k as keyof State['resources']]-state.resources[k as keyof State['resources']]])),itemDelta:Object.fromEntries(Object.entries(next.state.inventory).map(([k,v])=>[k,v-state.inventory[k as keyof State["inventory"]]]).filter(([,v])=>v!==0)),heroShardDelta:{},job:null,expedition:null,fieldAction:next.view,projected:derived(withRealm(next.state,plan.ledger.points),now)};
  }
  if(worldFieldAction(action)||seatAction(action.type)||fundAction(action.type)||contestAction(action.type)){
   const next=contestAction(action.type)?await planContestAction(tx,uid,state,action,'preview-field-operation',now,old.revision):fundAction(action.type)?await planFundAction(tx,uid,state,action,'preview-field-operation',now,old.revision):seatAction(action.type)?await planSeatAction(tx,uid,state,action,'preview-field-operation',now,old.revision):await planFieldAction(tx,uid,state,action,'preview-field-operation',now,old.revision);
   return {serverTimeMs:now,revision:old.revision,balanceDelta:Object.fromEntries(['wheat','iron','gold'].map(k=>[k,next.state.resources[k as keyof State['resources']]-state.resources[k as keyof State['resources']]])),itemDelta:Object.fromEntries(Object.entries(next.state.inventory).map(([k,v])=>[k,v-state.inventory[k as keyof State['inventory']]]).filter(([,v])=>v!==0)),heroShardDelta:{},job:null,expedition:null,fieldAction:next.view,projected:derived(withRealm(next.state,plan.ledger.points),now)};
  }
  requireVisibleResource(action);
  if(kingdomMove(action)){
   const move=await planKingdomMove(tx,uid,state,action,now,old.revision,plan);
   return {serverTimeMs:now,revision:old.revision,balanceDelta:{wheat:0,iron:0,gold:0},itemDelta:{},heroShardDelta:{},job:null,expedition:null,kingdomMove:{from:currentRealm(),to:move.destination,home:move.state.home,regionalArchive:move.transfer,effects:move.transfer?mobilityEffects(state):null},projected:derived(withRealm(move.state,move.plan.ledger.points),now)};
  }
  if(exchangeCommand(action)){
   const trade=await planExchange(tx,uid,state,action,'preview-exchange',now,old.revision);
   return {serverTimeMs:now,revision:old.revision,balanceDelta:Object.fromEntries(['wheat','iron','gold'].map(k=>[k,trade.state.resources[k as keyof State['resources']]-state.resources[k as keyof State['resources']]])),itemDelta:{},heroShardDelta:{},job:null,expedition:null,projected:derived(withRealm(trade.state,plan.ledger.points),now)};
  }
  const calendar=action.type==='ENROLL_OCCASION'?await readOccasionCalendar(tx,now):action.type==='REPORT_OCCASION'?[]:undefined;
  const field=frontierCommand(action)?await readFrontierContext(tx,uid,state,action.region as number):undefined;
  const prize=action.type==='CLAIM_PALACE_PRIZE'?await readPalacePrize(tx,uid,action.weekId as number,now):undefined;
  const preview=previewAction(withRealm({...state,revision:old.revision},plan.ledger.points),action,now,calendar,field?.context,prize);
  if(action.type==='REPORT_FRONTIER'&&field)reportFrontier(field.context.public,field.mark,frontierRegion(state,action.region as number).earned.length);
  return {serverTimeMs:now,...preview};
 });}catch(e){return rethrow(e);}
});

// Regional community commissions: one aggregate per province plus private member high-water marks.
function frontierCommand(a:Action){return a.type==='REPORT_FRONTIER'||a.type==='CLAIM_FRONTIER_COMMUNITY';}
function frontierRef(region:number){return realmRef().collection('frontier').doc(String(region));}
async function readFrontierContext(tx:Transaction,uid:string,state:State,region:number){
 const ref=frontierRef(region),member=ref.collection('members').doc(uid),[doc,m]=await Promise.all([tx.get(ref),tx.get(member)]);
 const pub=doc.exists?checkFrontierPublic(doc.data(),region):emptyFrontierPublic(region),mark=m.exists?m.data():undefined;
 const context:FrontierContext={public:pub,reported:frontierMark(pub,mark,frontierRegion(state,region).earned.length)};
 return {ref,member,mark,context};
}
export const getFrontierRegion=playerCall('getFrontierRegion',async request=>{
 const uid=guard(request.auth),data=object(request.data,['region']);if(!validProvince(data.region))throw new HttpsError('invalid-argument','INVALID_FRONTIER');
 const region=data.region;
 try{return await scopedTransaction(uid,async tx=>{
  const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),state=settle(old,now);if(!state.home)throw new GameError('JOIN_WORLD_REQUIRED');
  const {context}=await readFrontierContext(tx,uid,state,region),r=frontierRegion(state,region);
  return {playerRevision:old.revision,serverTimeMs:now,region,reported:context.reported,completed:r.earned.length,communityClaimed:r.communityClaimed,canReport:r.earned.length>context.reported,
   milestones:context.public.tiers.map((count,i)=>({tier:i+1,count,target:FRONTIER_TARGETS[i],ready:count>=FRONTIER_TARGETS[i]&&context.reported>=i+1&&r.earned.length>=i+1&&r.communityClaimed===i}))};
 });}catch(e){return rethrow(e);}
});

// Palace records are separate from player saves. Read-only outside these callables.
function siegeRef(week:number){return realmRef().collection('palaceSieges').doc(String(week));}
function siegeClaimRef(week:number,actor:string){return siegeRef(week).collection('claims').doc(actor);}
function palaceRef(){return realmRef().collection('governance').doc('palace');}
function palaceMemberRef(uid:string){return palaceRef().collection('members').doc(uid);}
function palaceIdentity(uid:string){return createHash('sha256').update(`palace:${currentRealm()}:${uid}`).digest('hex');}
/** Normal sync/action records eligible completed work for an enrolled player.
 * No reads outside the open window, no enrollment or score provided by the device.
 * Must run before any transaction write; at most one extra read for non-members.
 */
async function recordEnrolledPalace(tx:Transaction,uid:string,now:number,plan:ReturnType<typeof reconcileRealm>,state:State){
 const forecastWrite=await planOccasionForecast(tx,uid,state,now);
 const level=realmLevel(plan.ledger.points),window=palaceWindow(now,level);
 if(window.phase!=='OPEN'){if(forecastWrite)commitMarchWrite(tx,forecastWrite);return;}
 const entry=await tx.get(palaceMemberRef(uid));
 const member=entry.exists?entry.data() as PalaceMember:undefined;
 if(!member||member.weekId!==window.weekId){if(forecastWrite)commitMarchWrite(tx,forecastWrite);return;}
 const p=await tx.get(palaceRef());
 const ledger=p.exists?p.data() as PalaceLedger:emptyPalace();
 if(ledger.round?.weekId!==window.weekId)throw new HttpsError('failed-precondition','PALACE_STATE_INCONSISTENT');
 const campaign=ledger.round.basis===CAMPAIGN_BASIS,points=campaign?palaceScore(state,plan.member.points):plan.member.points;
 const forecast=palaceForecast(state,plan.member.points,window.endAtMs,campaign);
 const result=updatePalace(ledger,member,'RECORD',window.weekId,palaceIdentity(uid),points,level,now,forecast);
 if(forecastWrite)commitMarchWrite(tx,forecastWrite);
 if(result.changed)tx.set(palaceRef(),result.ledger);
 if(result.memberChanged)tx.set(palaceMemberRef(uid),result.member);
}
// Project only already accepted work through the exclusive closing boundary.
function palaceForecast(state:State,personalPoints:number,endAtMs:number,campaign=false){
 const future=settle(state,endAtMs-1),base=Math.max(personalPoints,contribution(future));
 return campaign?palaceScore(future,base):base;
}
function palaceArchiveRef(weekId:number){return palaceRef().collection('archives').doc(String(weekId));}
async function archiveClosedPalace(tx:Transaction,old:PalaceLedger,next:PalaceLedger){
 if(!old.round||next.round?.weekId===old.round.weekId)return;
 const result=next.history.find(r=>r.weekId===old.round!.weekId);
 if(!result)throw Error('PALACE_ARCHIVE_INVALID');
 const value=palaceArchive(result);if(!value)return;
 const ref=palaceArchiveRef(value.weekId),doc=await tx.get(ref);
 if(doc.exists)throw Error('PALACE_ARCHIVE_CONFLICT');
 tx.create(ref,value);
}
async function readPalacePrize(tx:Transaction,uid:string,weekId:number,now:number):Promise<PalacePrizeContext>{
 const doc=await tx.get(palaceArchiveRef(weekId));if(!doc.exists)throw Error('PALACE_PRIZE_NOT_FINALIZED');
 const a=checkPalaceArchive(doc.data(),weekId);if(now<a.closedAtMs)throw Error('PALACE_PRIZE_NOT_FINALIZED');
 const id=palaceIdentity(uid);return {weekId,points:a.scores.find(x=>x.id===id)?.points??0,winner:a.winningIds.includes(id)};
}
async function registeredPalaceTeam(tx:Transaction,uid:string){
 const id=allianceIdentity(uid),link=allianceLink(await tx.get(allianceLinkRef(id)));
 if(link.tag===null)return null;
 const doc=await tx.get(allianceRef(link.tag));if(!doc.exists)throw Error('PALACE_TEAM_INTEGRITY');
 const guild=checkGuild(doc.data() as Guild,link.tag);
 if(guild.closed||!guild.members.some(m=>m.id===id))throw Error('PALACE_TEAM_INTEGRITY');
 return link.tag;
}
function palaceResponse(ledger:PalaceLedger,entry:PalaceMember|undefined,state:State,basePoints:number,level:number,now:number,id:string){
 const window=palaceWindow(now,level),campaign=ledger.round?.weekId===window.weekId?ledger.round.basis===CAMPAIGN_BASIS:entry?.weekId===window.weekId&&entry.basis===CAMPAIGN_BASIS;
 const parts=palaceScoreParts(state,basePoints),active=window.phase==='OPEN'&&entry?.weekId===window.weekId&&campaign;
 let progress=null;
 if(active&&entry?.baselineParts){
  const future=settle(state,window.endAtMs-1),futureParts=palaceScoreParts(future,Math.max(basePoints,contribution(future)));
  progress=campaignProgress(entry.baselineParts,parts,futureParts,entry.points,entry.baseline);
 }
 const teamRace=active?palaceTeamRace(ledger.round,entry,id):null;
 return {...palaceView(ledger,entry,campaign?palaceScore(state,basePoints):basePoints,level,now,id),scoreParts:parts,campaignProgress:progress,teamRace,awards:ledger.history.filter(r=>r.basis===CAMPAIGN_BASIS).map(r=>prizeView(state,{weekId:r.weekId,points:r.finalScores?.find(x=>x.id===id)?.points??0,winner:r.teamResult?.winningIds.includes(id)??false}))};
}
export const getPalacePrizes=playerCall('getPalacePrizes',async request=>{
 const uid=guard(request.auth),data=object(request.data,['weekId']);if(typeof data.weekId!=='number'||!Number.isSafeInteger(data.weekId)||data.weekId<0)throw new HttpsError('invalid-argument','INVALID_PALACE_ACTION');
 const weekId=data.weekId;
 try{return await scopedTransaction(uid,async tx=>{
  const doc=await readPlayerDoc(tx,stateRef(uid)),now=Date.now();if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  return {serverTimeMs:now,award:prizeView(readPlayer(doc,now),await readPalacePrize(tx,uid,weekId,now))};
 });}catch(e){return palaceFailure(e);}
});
function palaceFailure(e:unknown):never{
 if(e instanceof Error&&e.message.startsWith('PALACE_'))throw new HttpsError('failed-precondition',e.message);
 return rethrow(e);
}
async function personalSiegeReport(tx:Transaction,round:ReturnType<typeof readSiege>,actor:string,now:number){
 const raw=round.entries[actor]?(await tx.get(siegeClaimRef(round.weekId,actor))).data():undefined;
 return siegePersonalReport(round,actor,raw,now);
}
export const getPalaceSiegeReport=playerCall('getPalaceSiegeReport',async request=>{
 const uid=guard(request.auth),data=object(request.data,['weekId']),week=data.weekId;
 if(typeof week!=='number'||!Number.isSafeInteger(week)||week<0)throw new HttpsError('invalid-argument','INVALID_PALACE_ACTION');
 try{return await scopedTransaction(uid,async tx=>{
  const now=Date.now(),player=await readPlayerDoc(tx,stateRef(uid));
  if(requiresSync(player))throw new GameError('SYNC_REQUIRED');readPlayer(player,now);
  if(week>palaceWindow(now,10).weekId)throw Error('PALACE_WEEK_CHANGED');
  const round=readSiege((await tx.get(siegeRef(week))).data(),week);
  return {realm:currentRealm(),serverTimeMs:now,report:await personalSiegeReport(tx,round,allianceIdentity(uid),now)};
 });}catch(e){return palaceFailure(e);}
});
export const getPalace=playerCall('getPalace',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m,p,entry]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid)),tx.get(palaceRef()),tx.get(palaceMemberRef(uid))]);
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),base=readRealm(r,m),old=p.exists?p.data() as PalaceLedger:emptyPalace(),ledger=advancePalace(old,now);
  const state=settle(readPlayer(doc,now),now),points=Math.max(base.member?.points??0,contribution(state));
  const level=realmLevel(base.ledger.points),window=palaceWindow(now,level),actor=allianceIdentity(uid);
  const [roundDoc,previousDoc,membership]=await Promise.all([tx.get(siegeRef(window.weekId)),window.weekId>0?tx.get(siegeRef(window.weekId-1)):Promise.resolve(null),charterMembership(tx,uid)]);
  const round=readSiege(roundDoc.data(),window.weekId),previous=previousDoc?.exists?readSiege(previousDoc.data(),window.weekId-1):null;
  const [personal,previousPersonal]=await Promise.all([personalSiegeReport(tx,round,actor,now),previous?personalSiegeReport(tx,previous,actor,now):Promise.resolve(null)]);
  const siege={...window,personal,previousPersonal,rules:SIEGE_RULES,target:SIEGE_POINT,revision:round.revision,tag:membership?.tag??null,registered:!!round.entries[actor],duty:state.palaceDuty??null,speedups:siegeSpeedups(state,now),board:siegeResult(round,now),attendance:siegeAttendance(round,now),previous:previous?{weekId:previous.weekId,...siegeResult(previous,now)}:null,options:[1,2,3].map(slot=>siegeQuote(state,round,membership?.tag??null,actor,slot,level,now))};
  await archiveClosedPalace(tx,old,ledger);
  if(ledger!==old)tx.set(palaceRef(),ledger);
  return {serverTimeMs:now,palace:palaceResponse(ledger,entry.exists?entry.data() as PalaceMember:undefined,state,points,realmLevel(base.ledger.points),now,palaceIdentity(uid)),siege};
 });}catch(e){return palaceFailure(e);}
});
export const palaceAction=playerCall('palaceAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['type','weekId']);
 if((data.type!=='JOIN'&&data.type!=='RECORD')||typeof data.weekId!=='number'||!Number.isSafeInteger(data.weekId)||data.weekId<0)throw new HttpsError('invalid-argument','INVALID_PALACE_ACTION');
 const type=data.type as PalaceAction,weekId=data.weekId,ref=stateRef(uid);
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m,p,entry]=await Promise.all([readPlayerDoc(tx,ref),tx.get(realmRef()),tx.get(memberRef(uid)),tx.get(palaceRef()),tx.get(palaceMemberRef(uid))]);
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),state=settle(old,now),base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,state);
  const id=palaceIdentity(uid),level=realmLevel(plan.ledger.points),ledger=p.exists?p.data() as PalaceLedger:emptyPalace();
  const window=palaceWindow(now,level);
  const member=entry.exists?entry.data() as PalaceMember:undefined;
  const campaign=ledger.round?.weekId===window.weekId?ledger.round.basis===CAMPAIGN_BASIS:true;
  const points=campaign?palaceScore(state,plan.member.points):plan.member.points;
  const forecast=window.phase==='OPEN'?palaceForecast(state,plan.member.points,window.endAtMs,campaign):undefined;
  const team=campaign&&window.phase==='OPEN'&&type==='JOIN'&&member?.weekId!==weekId?{tag:await registeredPalaceTeam(tx,uid),baselineParts:palaceScoreParts(state,plan.member.points)}:undefined;
  const result=updatePalace(ledger,member,type,weekId,id,points,level,now,forecast,team);
  await archiveClosedPalace(tx,ledger,result.ledger);
  if(state.revision!==old.revision)writePlayer(tx,ref,state);
  commitRealm(tx,uid,plan);
  if(result.changed)tx.set(palaceRef(),result.ledger);
  if(result.memberChanged)tx.set(palaceMemberRef(uid),result.member);
  return {...response(state,now,plan),palace:palaceResponse(result.ledger,result.member,state,plan.member.points,level,now,id)};
 });}catch(e){return palaceFailure(e);}
});

// Alliance API: separate ledgers, no extra reads in regular city/game actions.
import {parseCommand,isCoordination,parseCoordination,coordinate,checkGuild,checkLink,transition,viewGuild,allianceHistory,directoryQuery,directoryPage,DIRECTORY_PAGE_SIZE,validTag,type Guild,type Link} from './alliance';
function allianceIdentity(uid:string,realm=currentRealm()){return createHash('sha256').update(`alliance:${realm}:${uid}`).digest('hex');}
function allianceRef(tag:string){return realmRef().collection('alliances').doc(tag);}
function allianceLinkRef(id:string){return realmRef().collection('allianceMemberships').doc(id);}
function allianceLink(doc:DocumentSnapshot):Link{return doc.exists?checkLink(doc.data()):{tag:null};}
function allianceFailure(e:unknown):never{
 if(e instanceof Error&&/^ALLIANCE_[A-Z_]+$/.test(e.message))throw new HttpsError(e.message==='ALLIANCE_REVISION_CONFLICT'?'aborted':['ALLIANCE_INVALID_COMMAND','ALLIANCE_INVALID_PROJECT_COMMAND','ALLIANCE_INVALID_DIRECTORY'].includes(e.message)?'invalid-argument':'failed-precondition',e.message);
 return rethrow(e);
}
export const getAlliance=playerCall('getAlliance',async request=>{
 const uid=guard(request.auth),data=object(request.data,['tag']);
 if(data.tag!==null&&!validTag(data.tag))throw new HttpsError('invalid-argument','ALLIANCE_INVALID_TAG');
 try{return await scopedTransaction(uid,async tx=>{
  const id=allianceIdentity(uid);const [player,entry]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(allianceLinkRef(id))]);if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const link=allianceLink(entry),tag=(data.tag??link.tag) as string|null,now=Date.now();
  if(tag===null)return {serverTimeMs:now,selfId:id,membership:link.tag,alliance:null};
  const doc=await tx.get(allianceRef(tag));if(!doc.exists){if(link.tag===tag)throw Error('ALLIANCE_INTEGRITY');return {serverTimeMs:now,selfId:id,membership:link.tag,alliance:null};}
  const guild=checkGuild(doc.data() as Guild,tag);if((link.tag===tag)!==guild.members.some(m=>m.id===id))throw Error('ALLIANCE_INTEGRITY');
  return {serverTimeMs:now,selfId:id,membership:link.tag,alliance:viewGuild(guild,id,now)};
 });}catch(e){return allianceFailure(e);}
});
// Public filtered directory with a fixed upper read budget; no enumeration of roster contents.
// A fresh getAlliance view is required before the caller submits an admission command.
export const getAllianceDirectory=playerCall('getAllianceDirectory',async request=>{
 const uid=guard(request.auth),data=object(request.data,['prefix','after']);
 try{
  const search=directoryQuery(data.prefix,data.after);
  return await scopedTransaction(uid,async tx=>{const player=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  let query=realmRef().collection('alliances').where('closed','==',false).orderBy(FieldPath.documentId());
  if(search.after!==null)query=query.startAfter(search.after);
  else if(search.prefix)query=query.startAt(search.prefix);
  if(search.prefix)query=query.endAt(search.prefix+'\uf8ff');
  const page=await tx.get(query.limit(DIRECTORY_PAGE_SIZE+1)),result=directoryPage(page.docs.map(d=>({tag:d.id,guild:d.data() as Guild})),search);
  return {serverTimeMs:Date.now(),prefix:search.prefix,...result};});
 }catch(e){return allianceFailure(e);}
});
export const allianceAction=playerCall('allianceAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['operationId','command']),op=data.operationId;
 if(typeof op!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(op)||/^__.*__$/.test(op))throw new HttpsError('invalid-argument','INVALID_INPUT');
 try{const c=isCoordination(data.command)?parseCoordination(data.command):parseCommand(data.command),key=JSON.stringify(c);
 return await scopedTransaction(uid,async tx=>{const id=allianceIdentity(uid),gref=allianceRef(c.tag),lref=allianceLinkRef(id),receipt=stateRef(uid).collection('allianceOperations').doc(op),legacy=realmDoc(FIRST_KINGDOM).collection('allianceMemberships').doc(allianceIdentity(uid,FIRST_KINGDOM)).collection('operations').doc(op);
  const [player,r,g,l,oldReceipt]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(receipt),tx.get(gref),tx.get(lref),tx.get(legacy)]);
  if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  if(r.exists||oldReceipt.exists){const prior=(r.exists?r:oldReceipt).data()!;if(prior.key!==key)throw new HttpsError('already-exists','OPERATION_ID_REUSED');if(!Number.isSafeInteger(prior.revision)||prior.revision<1)throw Error('ALLIANCE_INTEGRITY');return {tag:c.tag,acceptedRevision:prior.revision,replayed:true};}
  if('boardRevision' in c){
   const now=Date.now(),guild=coordinate(g.exists?g.data() as Guild:undefined,id,allianceLink(l),c,now);
   tx.set(gref,guild);tx.create(receipt,{key,realm:currentRealm(),revision:guild.revision,createdAtMs:now});
   return {tag:c.tag,acceptedRevision:guild.revision,replayed:false};
  }
  const target=c.target===null?undefined:allianceLinkRef(c.target),targetDoc=target?await tx.get(target):undefined;
  if(c.target!==null&&c.type==='APPROVE'&&(await tx.get(realmRef().collection('departedResidents').doc(c.target))).exists)throw Error('KINGDOM_RESIDENT_DEPARTED');
  const now=Date.now(),oldLink=allianceLink(l),oldTarget=targetDoc?allianceLink(targetDoc):undefined;
  const result=transition(g.exists?g.data() as Guild:undefined,id,oldLink,oldTarget,c,now);
  if(['LEAVE','REMOVE','CLOSE'].includes(c.type))await assertSiegeMembershipMutable(tx,c.tag,c.type==='REMOVE'?c.target!:id,now,c.type==='CLOSE');
  if(c.type==='LEAVE'||c.type==='REMOVE'){const who=c.type==='LEAVE'?id:c.target!;await assertContestMembershipMutable(tx,c.tag,who,now);const {r}=await readRally(tx,c.tag);if(r&&r.phase!=='CLOSED'&&r.entries[who])throw Error('RALLY_MEMBERSHIP_LOCKED');}
  if(c.type==='CLOSE'){const {r}=await readRally(tx,c.tag);if(r&&r.phase!=='CLOSED')throw Error('RALLY_MEMBERSHIP_LOCKED');if(diplomacyCounts(await readDiplomacyIndex(tx,c.tag),now).active)throw Error('DIPLOMACY_PACT_ACTIVE');if(await readContestLock(tx,c.tag))throw Error('LAND_CONTEST_LOCKED');const land=checkAllianceLand((await tx.get(allianceLandRef(c.tag))).data(),c.tag);if(land.plots.length)throw Error('LAND_RELEASE_BEFORE_CLOSE');}
  if(['LEAVE','REMOVE','CLOSE'].includes(c.type)){
   const idx=checkSupportIndex((await tx.get(supportIndexRef(c.tag))).data()),who=c.type==='REMOVE'?c.target:id;
   if(Object.values(idx).some(x=>c.type==='CLOSE'||x.sender===who||x.host===who))throw Error('SUPPORT_MEMBERSHIP_LOCKED');
  }
  tx.set(gref,result.guild);if(result.actorLink.tag!==oldLink.tag)tx.set(lref,result.actorLink);if(target&&result.targetLink&&result.targetLink.tag!==oldTarget?.tag)tx.set(target,result.targetLink);
  tx.create(receipt,{key,realm:currentRealm(),revision:result.guild.revision,createdAtMs:now});return {tag:c.tag,acceptedRevision:result.guild.revision,replayed:false};
 });}catch(e){return allianceFailure(e);}
});

// Cooperative projects have their own bounded ledger. Normal city requests incur no new reads.
import {emptyProjects,emptyPersonal,checkProjects,checkPersonal,parseDonation,projectView,contribute} from './allianceProjects';
import {recordTreasury} from './engine';
function projectRef(tag:string){return allianceRef(tag).collection('cooperation').doc('projects');}
function projectPersonalRef(tag:string,id:string){return projectRef(tag).collection('members').doc(id);}
function requireProjectMember(g:DocumentSnapshot,l:DocumentSnapshot,tag:string,id:string){
 if(allianceLink(l).tag!==tag)throw Error('ALLIANCE_NOT_MEMBER');
 if(!g.exists)throw Error('ALLIANCE_INTEGRITY');
 const guild=checkGuild(g.data() as Guild,tag);
 if(guild.closed||!guild.members.some(m=>m.id===id))throw Error('ALLIANCE_INTEGRITY');
}
export const getAllianceProjects=playerCall('getAllianceProjects',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{const id=allianceIdentity(uid);
  const [player,l,r]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(allianceLinkRef(id)),tx.get(realmRef())]);
  if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const tag=allianceLink(l).tag,now=Date.now();if(tag===null)throw Error('ALLIANCE_NOT_MEMBER');
  const [g,p,m]=await Promise.all([tx.get(allianceRef(tag)),tx.get(projectRef(tag)),tx.get(projectPersonalRef(tag,id))]);
  requireProjectMember(g,l,tag,id);
  const ledger=p.exists?checkProjects(p.data(),tag):emptyProjects(tag),personal=m.exists?checkPersonal(m.data(),ledger):emptyPersonal(tag);
  const state=readPlayer(player,now),level=realmLevel((r.exists?r.data() as RealmLedger:emptyRealm()).points);
  return {serverTimeMs:now,playerRevision:state.revision,balance:state.resources,realmLevel:level,cooperation:projectView(ledger,personal,level)};
 });}catch(e){return allianceFailure(e);}
});
export const donateAllianceProject=playerCall('donateAllianceProject',async request=>{
 const uid=guard(request.auth),data=object(request.data,['operationId','donation']),op=data.operationId;
 if(typeof op!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(op)||/^__.*__$/.test(op))throw new HttpsError('invalid-argument','INVALID_INPUT');
 try{
  const c=parseDonation(data.donation),key=JSON.stringify(c),ref=stateRef(uid),receipt=ref.collection('projectOperations').doc(op);
  return await scopedTransaction(uid,async tx=>{
   const id=allianceIdentity(uid);const [doc,record,r,m]=await Promise.all([readPlayerDoc(tx,ref),tx.get(receipt),tx.get(realmRef()),tx.get(memberRef(uid))]);
   if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),old=readPlayer(doc,now),base=readRealm(r,m);
   if(record.exists){
    const prior=record.data()!;
    if(prior.key!==key)throw new HttpsError('already-exists','OPERATION_ID_REUSED');
    if(!validReceipt(prior,old.revision)||prior.expectedRevision!==c.expectedRevision||typeof prior.completed!=='boolean'||!Number.isSafeInteger(prior.projectRevision)||prior.projectRevision<1)throw Error('ALLIANCE_PROJECT_INTEGRITY');
    // Replay is safe even after leaving the alliance; no private project or roster data returned.
    const state=settle(old,now),plan=reconcileRealm(base.ledger,base.member,state);
    await recordEnrolledPalace(tx,uid,now,plan,state);
    if(state.revision!==old.revision)writePlayer(tx,ref,state);commitRealm(tx,uid,plan);
    return {...response(state,now,plan),acceptedRevision:prior.acceptedRevision,projectRevision:prior.projectRevision,completed:prior.completed,replayed:true};
   }
   if(old.revision!==c.expectedRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
   const pref=projectRef(c.tag),mref=projectPersonalRef(c.tag,id);
   const [g,l,p,personalDoc]=await Promise.all([tx.get(allianceRef(c.tag)),tx.get(allianceLinkRef(id)),tx.get(pref),tx.get(mref)]);
   requireProjectMember(g,l,c.tag,id);
   const ledger=p.exists?checkProjects(p.data(),c.tag):emptyProjects(c.tag),personal=personalDoc.exists?checkPersonal(personalDoc.data(),ledger):emptyPersonal(c.tag);
   const settled=settle(old,now),plan=reconcileRealm(base.ledger,base.member,settled);
   const result=contribute(ledger,personal,settled.resources,c,realmLevel(plan.ledger.points));
   const state=structuredClone(settled);state.resources=result.resources;state.revision=old.revision+1;
   recordTreasury(state,settled.resources,`alliance-project:${op}`,'ALLIANCE_PROJECT',`${c.tag}:${c.project}:${c.stage}`,Math.max(now,state.production.atMs));
   assertPlayerIntegrity(state);
   await recordEnrolledPalace(tx,uid,now,plan,state);
   writePlayer(tx,ref,state);tx.set(pref,result.ledger);tx.set(mref,result.personal);
   tx.create(receipt,{key,expectedRevision:c.expectedRevision,acceptedRevision:state.revision,projectRevision:result.ledger.revision,completed:result.completed,createdAtMs:now});commitRealm(tx,uid,plan);
   return {...response(state,now,plan),acceptedRevision:state.revision,projectRevision:result.ledger.revision,completed:result.completed,replayed:false};
  });
 }catch(e){return allianceFailure(e);}
});

// Civilian timed-job assistance, limited per job across all alliances. No resource transfers.
import {validId} from './alliance';
import {emptyHelp,checkHelp,helpView,openHelp,applyHelp,validJobId} from './allianceHelp';
function helpRef(tag:string){return allianceRef(tag).collection('cooperation').doc('help');}
function helpTicket(uid:string,jobId:string){return stateRef(uid).collection('helpTickets').doc(createHash('sha256').update(jobId).digest('hex'));}
async function helpContext(tx:Transaction,uid:string){
 const id=allianceIdentity(uid),[player,link]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(allianceLinkRef(id))]);
 if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
 const tag=allianceLink(link).tag;if(!tag)throw Error('ALLIANCE_NOT_MEMBER');
 const [g,b]=await Promise.all([tx.get(allianceRef(tag)),tx.get(helpRef(tag))]);
 requireProjectMember(g,link,tag,id);
 const guild=checkGuild(g.data() as Guild,tag),board=b.exists?checkHelp(b.data(),tag):emptyHelp(tag);
 for(const e of board.entries)if(allianceIdentity(e.ownerUid)!==e.ownerId)throw Error('ALLIANCE_HELP_INTEGRITY');
 return {id,player,tag,guild,board};
}
export const getAllianceHelp=playerCall('getAllianceHelp',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{const c=await helpContext(tx,uid),now=Date.now();return {tag:c.tag,serverTimeMs:now,selfId:c.id,requests:helpView(c.board,c.guild,c.id,now)};});}catch(e){return allianceFailure(e);}
});
export const requestAllianceHelp=playerCall('requestAllianceHelp',async request=>{
 const uid=guard(request.auth),data=object(request.data,['jobId']);if(!validJobId(data.jobId))throw new HttpsError('invalid-argument','ALLIANCE_HELP_INVALID_JOB');const jobId=data.jobId;
 try{return await scopedTransaction(uid,async tx=>{
  const c=await helpContext(tx,uid),ticket=helpTicket(uid,jobId),t=await tx.get(ticket),now=Date.now();
  if(t.exists){const p=t.data()!;if(p.jobId!==jobId)throw Error('ALLIANCE_HELP_INTEGRITY');return {replayed:true,tag:p.tag,jobId};}
  const s=readPlayer(c.player,now),job=s.jobs.find(j=>j.id===jobId);if(!job)throw Error('ALLIANCE_HELP_JOB_UNAVAILABLE');
  const board=openHelp(c.board,c.guild,c.id,uid,job,now);tx.set(helpRef(c.tag),board);tx.create(ticket,{jobId,tag:c.tag,createdAtMs:now});return {replayed:false,tag:c.tag,jobId};
 });}catch(e){return allianceFailure(e);}
});
export const giveAllianceHelp=playerCall('giveAllianceHelp',async request=>{
 const uid=guard(request.auth),data=object(request.data,['ownerId','jobId']);if(!validId(data.ownerId)||!validJobId(data.jobId))throw new HttpsError('invalid-argument','ALLIANCE_HELP_INVALID_JOB');
 try{return await scopedTransaction(uid,async tx=>{
  const c=await helpContext(tx,uid),now=Date.now(),e=c.board.entries.find(x=>x.ownerId===data.ownerId&&x.jobId===data.jobId);
  if(!e||!c.guild.members.some(m=>m.id===e.ownerId&&m.joinedAtMs===e.joinedAtMs))throw Error('ALLIANCE_HELP_JOB_UNAVAILABLE');
  if(e.ownerId===c.id)throw Error('ALLIANCE_HELP_SELF');
  if(e.helpers.includes(c.id))return {replayed:true,reducedMs:0,jobId:e.jobId,helpCount:e.helpers.length};
  const target=stateRef(e.ownerUid),[doc,link,r,m,t]=await Promise.all([readPlayerDoc(tx,target),tx.get(allianceLinkRef(e.ownerId)),tx.get(realmRef()),tx.get(memberRef(e.ownerUid)),tx.get(helpTicket(e.ownerUid,e.jobId))]);
  if(requiresSync(doc)||allianceLink(link).tag!==c.tag||!t.exists||t.data()?.tag!==c.tag||t.data()?.jobId!==e.jobId)throw Error('ALLIANCE_HELP_INTEGRITY');
  const result=applyHelp(readPlayer(doc,now),e,c.id,now),state=assertPlayerIntegrity(result.state),base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,state);
  const board=checkHelp({...c.board,entries:c.board.entries.map(x=>x.ownerId===e.ownerId?result.entry:x)},c.tag);
  await recordEnrolledPalace(tx,e.ownerUid,now,plan,state);writePlayer(tx,target,state);tx.set(helpRef(c.tag),board);commitRealm(tx,e.ownerUid,plan);
  return {replayed:false,reducedMs:result.reducedMs,jobId:e.jobId,helpCount:result.entry.helpers.length};
 });}catch(e){return allianceFailure(e);}
});

// One read-only consistent snapshot for the royal alliance panel. No extra reads on normal city actions.
export const getAllianceDashboard=playerCall('getAllianceDashboard',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{const id=allianceIdentity(uid);
  const [player,l]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(allianceLinkRef(id))]);
  if(requiresSync(player))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const tag=allianceLink(l).tag,now=Date.now(),state=readPlayer(player,now);
  if(tag===null)return {serverTimeMs:now,playerRevision:state.revision,realm:currentRealm(),selfId:id,membership:null,alliance:null,cooperation:null,requests:[],history:[],ownJobs:[]};
  const [g,p,m,b,r]=await Promise.all([tx.get(allianceRef(tag)),tx.get(projectRef(tag)),tx.get(projectPersonalRef(tag,id)),tx.get(helpRef(tag)),tx.get(realmRef())]);
  requireProjectMember(g,l,tag,id);
  const guild=checkGuild(g.data() as Guild,tag),board=b.exists?checkHelp(b.data(),tag):emptyHelp(tag);
  for(const e of board.entries)if(allianceIdentity(e.ownerUid)!==e.ownerId)throw Error('ALLIANCE_HELP_INTEGRITY');
  const ledger=p.exists?checkProjects(p.data(),tag):emptyProjects(tag),personal=m.exists?checkPersonal(m.data(),ledger):emptyPersonal(tag);
  const level=realmLevel((r.exists?r.data() as RealmLedger:emptyRealm()).points);
  const candidates=state.jobs.filter(j=>['BUILD','HAZM','FORTIFICATION','FORTIFICATION_REPAIR','HEAL','HEAL_GROUP','RESEARCH','ACADEMY','HERITAGE'].includes(j.kind)&&j.startsAtMs<=now&&j.endsAtMs>now);
  // Read only this member's existing tickets, never other players' states.
  const tickets=await Promise.all(candidates.map(j=>tx.get(helpTicket(uid,j.id))));
  const ownJobs=candidates.map((j,i)=>({id:j.id,kind:j.kind,target:j.target,endsAtMs:j.endsAtMs,canRequest:!tickets[i].exists&&j.endsAtMs-j.startsAtMs>=10}));
  return {serverTimeMs:now,realm:currentRealm(),selfId:id,membership:tag,alliance:viewGuild(guild,id,now),playerRevision:state.revision,balance:state.resources,realmLevel:level,
   cooperation:projectView(ledger,personal,level),requests:helpView(board,guild,id,now),history:allianceHistory(guild,id),ownJobs};
 });}catch(e){return allianceFailure(e);}
});

// Bounded regional boards. All read/write authority stays on the emulator server.
function provinceRef(region:number){return realmRef().collection('provinces').doc(String(region));}
function provinceFailure(e:unknown):never{
 if(e instanceof Error&&e.message==='INVALID_PROVINCE_COMMAND')throw new HttpsError('invalid-argument',e.message);
 if(e instanceof Error&&/^(PROVINCE_[A-Z_]+|JOIN_WORLD_REQUIRED|CASTLE_LEVEL_REQUIRED|REALM_LEVEL_REQUIRED|INSUFFICIENT_RESOURCES)$/.test(e.message))throw new HttpsError('failed-precondition',e.message);
 return rethrow(e);
}
function readProvince(p:DocumentSnapshot,region:number){return p.exists?checkProvince(p.data(),region,'SHARED'):emptyProvince(region,'SHARED');}
export const getProvince=playerCall('getProvince',async request=>{
 const uid=guard(request.auth),data=object(request.data,['region']),region=data.region;
 if(!validProvince(region))throw new HttpsError('invalid-argument','INVALID_PROVINCE');
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m,p]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid)),tx.get(provinceRef(region))]);if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),state=settle(old,now),base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,state);
  return {playerRevision:old.revision,balance:state.resources,...provinceView(withRealm(state,plan.ledger.points),readProvince(p,region),now)};
 });}catch(e){return provinceFailure(e);}
});
function provinceRequest(raw:Record<string,unknown>){
 const command=parseProvinceCommand(raw.command),revision=raw.expectedRevision,provinceRevision=raw.expectedProvinceRevision;
 if(typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0||typeof provinceRevision!=='number'||!Number.isSafeInteger(provinceRevision)||provinceRevision<0||provinceRevision>256)throw new HttpsError('invalid-argument','INVALID_REVISION');
 return {command,revision,provinceRevision};
}
export const previewProvinceAction=playerCall('previewProvinceAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['expectedRevision','expectedProvinceRevision','command']);
 try{const q=provinceRequest(data);return await scopedTransaction(uid,async tx=>{
  const [doc,r,m,p]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid)),tx.get(provinceRef(q.command.region))]);if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),ledger=readProvince(p,q.command.region);if(old.revision!==q.revision||ledger.revision!==q.provinceRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
  const settled=settle(old,now),base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,settled),state=withRealm({...settled,revision:old.revision},plan.ledger.points);
  const projected=applyProvinceCommand(state,ledger,q.command,'preview-province',now);
  assertPlayerIntegrity(cleanPlayer(projected.state));
  const balanceDelta=Object.fromEntries(['wheat','iron','gold'].map(k=>[k,projected.state.resources[k as keyof State['resources']]-state.resources[k as keyof State['resources']]]));
  const itemDelta=Object.fromEntries(Object.keys(state.inventory).map(k=>[k,projected.state.inventory[k as keyof State['inventory']]-state.inventory[k as keyof State['inventory']]]).filter(([,n])=>n!==0));
  return {playerRevision:old.revision,provinceRevision:ledger.revision,balanceDelta,itemDelta,projected:provinceView(projected.state,projected.ledger,now)};
 });}catch(e){return provinceFailure(e);}
});
export const provinceAction=playerCall('provinceAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['operationId','expectedRevision','expectedProvinceRevision','command']),op=data.operationId;
 if(typeof op!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(op)||/^__.*__$/.test(op))throw new HttpsError('invalid-argument','INVALID_INPUT');
 try{const q=provinceRequest(data),region=q.command.region,ref=stateRef(uid),receipt=ref.collection('operations').doc(op),key=JSON.stringify({type:'PROVINCE_V1',command:q.command,provinceRevision:q.provinceRevision});
  return await scopedTransaction(uid,async tx=>{
   const pref=provinceRef(region);const [doc,r,m,p,record]=await Promise.all([readPlayerDoc(tx,ref),tx.get(realmRef()),tx.get(memberRef(uid)),tx.get(pref),tx.get(receipt)]);if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
   const now=Date.now(),old=readPlayer(doc,now),base=readRealm(r,m),ledger=readProvince(p,region);
   if(!old.home)throw Error('JOIN_WORLD_REQUIRED');
   const h=old.home;checkHomeCell(h,(await tx.get(cells(Math.floor(h.x/CHUNK_SIZE),Math.floor(h.y/CHUNK_SIZE)).doc(tileKey(h.x,h.y)))).data());
   const settled=settle(old,now),before=reconcileRealm(base.ledger,base.member,settled);
   if(record.exists){
    const prior=record.data()!;
    if(!validReceipt(prior,old.revision))throw new HttpsError('failed-precondition','OPERATION_RECEIPT_INCONSISTENT');
    if(prior.actionKey!==key||prior.expectedRevision!==q.revision)throw new HttpsError('already-exists','OPERATION_ID_REUSED');
    const view=provinceView(withRealm(settled,before.ledger.points),ledger,now);
    await recordEnrolledPalace(tx,uid,now,before,settled);
    if(settled.revision!==old.revision)writePlayer(tx,ref,settled);commitRealm(tx,uid,before);
    return {...response(settled,now,before),province:view,acceptedRevision:prior.acceptedRevision,replayed:true};
   }
   if(old.revision!==q.revision||ledger.revision!==q.provinceRevision)throw new HttpsError('aborted','REVISION_CONFLICT');
   const next=applyProvinceCommand(withRealm({...settled,revision:old.revision},before.ledger.points),ledger,q.command,op,now),state=assertPlayerIntegrity(cleanPlayer(next.state));
   const plan=reconcileRealm(base.ledger,base.member,state),view=provinceView(withRealm(state,plan.ledger.points),next.ledger,now);
   await recordEnrolledPalace(tx,uid,now,plan,state);
   writePlayer(tx,ref,state);if(next.ledger.revision!==ledger.revision)tx.set(pref,next.ledger);
   tx.create(receipt,{actionKey:key,expectedRevision:q.revision,acceptedRevision:state.revision,createdAtMs:now});commitRealm(tx,uid,plan);
   return {...response(state,now,plan),province:view,acceptedRevision:state.revision,replayed:false};
  });
 }catch(e){return provinceFailure(e);}
});

// Calendar overrides are administrator-provisioned emulator records, never client writes.
function occasionCalendarRef(){return realmRef().collection('configuration').doc('royalOccasions');}
async function readOccasionSchedule(tx:Transaction,now:number){
 const [d,c]=await Promise.all([tx.get(occasionCalendarRef()),tx.get(royalCourtRef())]);
 const registry=registryScope.getStore(),foundation=registry?realmEntry(registry,currentRealm()).openedAtMs:null;
 const config=d.exists?checkCalendar(d.data()):null,base=config?.windows??(foundation===null?defaultCalendar(now):foundingCalendar(foundation,now)),patronage=c.exists?storedCourt(c.data()).patronage:undefined;
 return {revision:config?.revision??0,openedAtMs:foundation,calendarOrigin:config?'PUBLISHED':foundation===null?'LEGACY':'FOUNDING',windows:sponsoredCalendar(base,patronage,now),patronage:patronage&&now<patronage.window.endAtMs?patronage:null};
}
async function readOccasionCalendar(tx:Transaction,now:number){return (await readOccasionSchedule(tx,now)).windows;}
function occasionCommand(a:Action){return a.type==='ENROLL_OCCASION'||a.type==='REPORT_OCCASION';}
function eventRef(id:string){return realmRef().collection('royalOccasions').doc(id);}
function eventMemberRef(id:string,uid:string){return eventRef(id).collection('members').doc(uid);}
function readPublic(d:DocumentSnapshot,w:Window){return d.exists?checkPublic(d.data(),w):emptyPublic(w);}
async function planOccasionReports(tx:Transaction,uid:string,before:State,after:State){
 const old=checkOccasions(before.activities,'SHARED')?.active,next=checkOccasions(after.activities,'SHARED')?.active;
 const events=[...(old&&old.id!==next?.id?[old]:[]),...(next?[next]:[])];
 return Promise.all(events.map(async(e:Enrollment)=>{
  const ref=eventRef(e.id),member=eventMemberRef(e.id,uid),[pub,mark]=await Promise.all([tx.get(ref),tx.get(member)]);
  return {ref,member,...publicUpdate(readPublic(pub,e),mark.exists?mark.data():undefined,e)};
 }));
}
function commitOccasionReports(tx:Transaction,rows:Awaited<ReturnType<typeof planOccasionReports>>){for(const r of rows)if(r.changed){tx.set(r.ref,r.ledger);tx.set(r.member,r.mark);}}
export const getRoyalEvents=playerCall('getRoyalEvents',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid))]);
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),s=settle(old,now),base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,s);
  const schedule=await readOccasionSchedule(tx,now),calendar=schedule.windows,own=checkOccasions(s.activities,'SHARED')?.active;
  const current=calendar.find(w=>w.startAtMs<=now&&now<w.endAtMs),windows=[...(current?[current]:[]),...(own&&windowId(own)!==(current?windowId(current):'')?[own]:[])];
  const aggregate=await Promise.all(windows.map(async w=>publicView(readPublic(await tx.get(eventRef(windowId(w))),w))));
  const ownMark=own?await tx.get(eventMemberRef(own.id,uid)):undefined;
  if(own){const p=aggregate.find(p=>p.id===own.id)!;publicUpdate(p?{window:p.window,participants:p.participants,tiers:p.tiers,revision:p.revision}:emptyPublic(own),ownMark?.exists?ownMark.data():undefined,own);}
  const forecasts=(await Promise.all(windows.map(w=>readOccasionForecastView(tx,w,now)))).filter(x=>x!==null);
  const finalHistory=checkOccasionHistory((await tx.get(occasionHistoryRef())).data(),currentRealm()).events;
  return {playerRevision:old.revision,serverTimeMs:now,...occasionView(withRealm(s,plan.ledger.points),now,calendar),calendarRevision:schedule.revision,calendarOrigin:schedule.calendarOrigin,openedAtMs:schedule.openedAtMs,calendarNoticeMs:NOTICE_MS,calendarCoverageUntilMs:calendar.length?Math.max(...calendar.map(w=>w.endAtMs)):null,patronage:schedule.patronage,forecasts,finalHistory,aggregate,recorded:ownMark?.exists?ownMark.data()!.achieved:null};
 });}catch(e){return rethrow(e);}
});

// Joint weekly charters: bounded public rounds and permanent per-player claim tickets.
// Normal city actions count elapsed work in the player's private active charter and make no extra DB reads.
import {ALLIANCE_CHARTERS,CHARTER_PAGE_SIZE,CHARTER_ROUND_LIMIT,charterWeek,charterStart,charterKey,validCharterCursor,charterTemplate,membershipEpoch,checkRound,checkTicket,checkCharterActive,openCharter,enrollCharter,reportCharter,claimCharter,charterRoundView,parseCharterCommand,charterHonors,markCharterHonor,emptyPrestige,checkPrestige,prestigeCrossing,awardPrestige,prestigeView,type CharterPrestige,type CharterRound,type CharterTicket,type CharterCommand} from './allianceCharters';
import {freshActivities} from './activities';
import {grantGift,grantBoundedResources} from './engine';
function charterRef(tag:string,week:number){return allianceRef(tag).collection('charters').doc(charterKey(week));}
function charterTickets(uid:string){return currentRealm()===FIRST_KINGDOM?stateRef(uid).collection('charterTickets'):stateRef(uid).collection('kingdomCharters').doc(currentRealm()).collection('tickets');}
function charterTicketRef(uid:string,week:number){return charterTickets(uid).doc(charterKey(week));}
function charterFailure(e:unknown):never{
 if(e instanceof Error&&/^CHARTER_[A-Z_]+$/.test(e.message))throw new HttpsError(e.message==='CHARTER_REVISION_CONFLICT'?'aborted':e.message==='CHARTER_INVALID_COMMAND'?'invalid-argument':'failed-precondition',e.message);
 return allianceFailure(e);
}
async function charterMembership(tx:Transaction,uid:string){
 const id=allianceIdentity(uid),l=await tx.get(allianceLinkRef(id)),tag=allianceLink(l).tag;
 if(!tag)return null;
 const g=await tx.get(allianceRef(tag));requireProjectMember(g,l,tag,id);const guild=checkGuild(g.data() as Guild,tag);
 return {tag,guild,member:guild.members.find(m=>m.id===id)!};
}
async function charterReadTicketDoc(tx:Transaction,d:DocumentSnapshot,week:number){
 if(!d.exists)return null;const tag=d.data()?.tag;if(!validTag(tag))throw Error('CHARTER_TICKET_INTEGRITY');
 const p=await tx.get(charterRef(tag,week));if(!p.exists)throw Error('CHARTER_ROUND_INTEGRITY');
 const round=checkRound(p.data(),tag,week),ticket=checkTicket(d.data(),round);return {round,ticket};
}
async function charterReadTicket(tx:Transaction,uid:string,week:number){return charterReadTicketDoc(tx,await tx.get(charterTicketRef(uid,week)),week);}
async function charterProjectLevel(tx:Transaction,tag:string){
 const p=await tx.get(projectRef(tag)),ledger=p.exists?checkProjects(p.data(),tag):emptyProjects(tag);
 return 1+Object.values(ledger.projects).reduce((n,p)=>n+p.completed,0);
}
function charterPrestigeRef(tag:string){return allianceRef(tag).collection('cooperation').doc('charterPrestige');}
async function readCharterPrestige(tx:Transaction,tag:string){const d=await tx.get(charterPrestigeRef(tag));return d.exists?checkPrestige(d.data(),tag):emptyPrestige(tag);}
type CharterWrite={previous?:CharterRound;round:CharterRound;ticket?:CharterTicket;roundChanged:boolean;newTicket?:boolean};
async function planCharter(tx:Transaction,uid:string,old:State,settled:State,c:CharterCommand,now:number,level:number,operationId:string){
 const state=structuredClone(settled),active=checkCharterActive(state.activities),writes:CharterWrite[]=[];
 const member=c.type==='CLAIM'?null:await charterMembership(tx,uid);
 if(c.type==='OPEN'||c.type==='ENROLL'){
  if(!member||member.tag!==c.tag)throw Error('CHARTER_NOT_MEMBER');
  if(charterWeek(now)!==c.week)throw Error('CHARTER_WINDOW_CHANGED');
  const existing=await tx.get(charterRef(c.tag,c.week));
  if(c.type==='OPEN'){
   if(member.guild.revision!==c.guildRevision)throw Error('CHARTER_REVISION_CONFLICT');
   if(existing.exists)throw Error('CHARTER_ALREADY_OPEN');
   if(!state.home)throw Error('CHARTER_WORLD_REQUIRED');
   const [projectLevel,prestige]=await Promise.all([charterProjectLevel(tx,c.tag),readCharterPrestige(tx,c.tag)]);
   const round=openCharter(c.tag,c.week,c.route,now,member.guild.members.length,member.member,state.buildings.CASTLE,level,projectLevel,prestige.stages);
   writes.push({round,roundChanged:true});
  }else{
   if(!existing.exists)throw Error('CHARTER_NOT_OPEN');
   const round=checkRound(existing.data(),c.tag,c.week);
   if(round.route!==c.route)throw Error('CHARTER_WINDOW_CHANGED');
   const ticketDoc=await tx.get(charterTicketRef(uid,c.week));if(ticketDoc.exists)throw Error('CHARTER_ALREADY_ENROLLED');
   // Old, still-valid participation is reported atomically before replacement.
   if(active&&active.week<c.week&&active.tag===member.tag&&active.epoch===membershipEpoch(member.member)){
    const previous=await charterReadTicket(tx,uid,active.week);if(!previous)throw Error('CHARTER_TICKET_INTEGRITY');
    const updated=reportCharter(previous.round,previous.ticket,active,member.member);
    if(updated.changed)writes.push({previous:previous.round,round:updated.round,ticket:updated.ticket,roundChanged:true});
   }
   const next=enrollCharter(state,round,member.member,now);
   (state.activities??(state.activities=freshActivities())).allianceCharter=next.active;
   writes.push({round:next.round,ticket:next.ticket,roundChanged:true,newTicket:true});
  }
 }else{
  const entry=await charterReadTicket(tx,uid,c.week);if(!entry)throw Error('CHARTER_NOT_ENROLLED');
  if(c.type==='REPORT'){
   if(!active||active.week!==c.week||!member||member.tag!==entry.ticket.tag)throw Error('CHARTER_MEMBERSHIP_CHANGED');
   const result=reportCharter(entry.round,entry.ticket,active,member.member);
   if(result.changed)writes.push({previous:entry.round,round:result.round,ticket:result.ticket,roundChanged:true});
  }else{
   const result=claimCharter(entry.round,entry.ticket,c.tier);grantGift(state,result.reward);markCharterHonor(state.activities??(state.activities=freshActivities()),entry.ticket.route,c.tier);
   recordTreasury(state,settled.resources,operationId,'ALLIANCE_CHARTER',entry.ticket.tag+':'+entry.ticket.route+':'+c.tier,Math.max(now,state.production.atMs));
   writes.push({round:entry.round,ticket:result.ticket,roundChanged:false});
  }
 }
 const prestigeWrites=new Map<string,CharterPrestige>();
 for(const w of writes)if(w.previous&&prestigeCrossing(w.previous,w.round).stages>0){
  const tag=w.round.tag,prior=prestigeWrites.get(tag)??await readCharterPrestige(tx,tag);
  const result=awardPrestige(prior,w.previous,w.round);if(result.changed)prestigeWrites.set(tag,result.ledger);
 }
 state.revision=old.revision+1;assertPlayerIntegrity(state);
 return {state,writes,prestigeWrites:[...prestigeWrites.values()]};
}
function commitCharter(tx:Transaction,uid:string,writes:CharterWrite[],prestigeWrites:CharterPrestige[]){
 for(const p of prestigeWrites)tx.set(charterPrestigeRef(p.tag),p);
 for(const w of writes){
  if(w.roundChanged)tx.set(charterRef(w.round.tag,w.round.week),w.round);
  if(w.ticket){const ref=charterTicketRef(uid,w.ticket.week);if(w.newTicket)tx.create(ref,w.ticket);else tx.set(ref,w.ticket);}
 }
}
export const getAllianceCharters=playerCall('getAllianceCharters',async request=>{
 const uid=guard(request.auth),data=object(request.data,['after']);
 if(data.after!==null&&!validCharterCursor(data.after))throw new HttpsError('invalid-argument','CHARTER_INVALID_CURSOR');
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,r,m]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid))]);
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),s=settle(old,now),base=readRealm(r,m),realm=reconcileRealm(base.ledger,base.member,s);
  const level=realmLevel(realm.ledger.points),week=charterWeek(now),active=checkCharterActive(s.activities),member=await charterMembership(tx,uid);
  let current:ReturnType<typeof charterRoundView>|null=null,projectLevel=0,prestige:ReturnType<typeof prestigeView>|null=null;
  const ownCurrent=await charterReadTicket(tx,uid,week);
  if(member){
   const p=await tx.get(charterRef(member.tag,week));projectLevel=await charterProjectLevel(tx,member.tag);prestige=prestigeView(await readCharterPrestige(tx,member.tag));
   if(p.exists){const round=checkRound(p.data(),member.tag,week);current=charterRoundView(round,ownCurrent?.ticket.tag===member.tag?ownCurrent.ticket:null);}
  }
  const ownActive=active?(active.week===week?ownCurrent:await charterReadTicket(tx,uid,active.week)):null;
  if(active&&(!ownActive||active.tag!==ownActive.ticket.tag||active.route!==ownActive.ticket.route||active.epoch!==ownActive.ticket.epoch||active.joinedAtMs!==ownActive.ticket.joinedAtMs||active.achieved<ownActive.ticket.reported))throw Error('CHARTER_ACTIVE_INTEGRITY');
  const query=charterTickets(uid).orderBy(FieldPath.documentId());
  const page=await tx.get((data.after===null?query:query.startAfter(data.after)).limit(CHARTER_PAGE_SIZE+1));
  if(page.docs.length>CHARTER_PAGE_SIZE+1)throw Error('CHARTER_TICKET_INTEGRITY');
  const history=await Promise.all(page.docs.slice(0,CHARTER_PAGE_SIZE).map(async d=>{
   if(!validCharterCursor(d.id))throw Error('CHARTER_TICKET_INTEGRITY');
   const row=await charterReadTicketDoc(tx,d,Number(d.id));if(!row)throw Error('CHARTER_TICKET_INTEGRITY');
   return charterRoundView(row.round,row.ticket);
  }));
  const membershipValid=!!(active&&ownActive&&member?.tag===active.tag&&membershipEpoch(member.member)===active.epoch);const canReport=!!(membershipValid&&active&&ownActive&&active.achieved>ownActive.ticket.reported);
  const canEnroll=!!(current&&member&&!ownCurrent&&s.home&&s.buildings.CASTLE>=charterTemplate(current.route)!.castle&&current.participants<CHARTER_ROUND_LIMIT);
  return {playerRevision:old.revision,serverTimeMs:now,week,endAtMs:charterStart(week+1),membership:member?.tag??null,role:member?.member.role??null,guildRevision:member?.guild.revision??null,projectLevel,realmLevel:level,castle:s.buildings.CASTLE,hasHome:!!s.home,
   prestige,honors:charterHonors(s.activities),templates:ALLIANCE_CHARTERS.map(t=>({...t,eligible:!!s.home&&s.buildings.CASTLE>=t.castle&&level>=t.realm&&projectLevel>=t.projectLevel&&(prestige?.stages??0)>=t.prestigeRequired})),current,canEnroll,ownWeek:ownCurrent?.ticket.tag??null,
   active:active&&ownActive?{...active,reported:ownActive.ticket.reported,membershipValid,canReport,round:charterRoundView(ownActive.round,ownActive.ticket)}:null,
   history,nextCursor:page.docs.length>CHARTER_PAGE_SIZE?page.docs[CHARTER_PAGE_SIZE-1].id:null};
 });}catch(e){return charterFailure(e);}
});
function charterRevision(x:unknown):number{if(typeof x!=='number'||!Number.isSafeInteger(x)||x<0)throw new HttpsError('invalid-argument','INVALID_REVISION');return x;}
export const previewAllianceCharter=playerCall('previewAllianceCharter',async request=>{
 const uid=guard(request.auth),data=object(request.data,['expectedRevision','command']),rev=charterRevision(data.expectedRevision);
 try{const c=parseCharterCommand(data.command);return await scopedTransaction(uid,async tx=>{
  const [doc,r,m]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(realmRef()),tx.get(memberRef(uid))]);const now=Date.now();
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');const old=readPlayer(doc,now);
  if(old.revision!==rev)throw new HttpsError('aborted','REVISION_CONFLICT');
  const settled=settle(old,now),base=readRealm(r,m),realm=reconcileRealm(base.ledger,base.member,settled);
  const out=await planCharter(tx,uid,old,settled,c,now,realmLevel(realm.ledger.points),'preview-charter');
  return {playerRevision:old.revision,balanceDelta:Object.fromEntries(['wheat','iron','gold'].map(k=>[k,out.state.resources[k as keyof State['resources']]-settled.resources[k as keyof State['resources']]])),itemDelta:Object.fromEntries(Object.keys(settled.inventory).map(k=>[k,out.state.inventory[k as keyof State['inventory']]-settled.inventory[k as keyof State['inventory']]]).filter(([,v])=>v!==0)),rounds:out.writes.map(w=>charterRoundView(w.round,w.ticket??null)),prestige:out.prestigeWrites.map(prestigeView)};
 });}catch(e){return charterFailure(e);}
});
export const allianceCharterAction=playerCall('allianceCharterAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['operationId','expectedRevision','command']),rev=charterRevision(data.expectedRevision),op=data.operationId;
 if(typeof op!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(op)||/^__.*__$/.test(op))throw new HttpsError('invalid-argument','INVALID_INPUT');
 try{const c=parseCharterCommand(data.command),key=fingerprint(c),ref=stateRef(uid),receipt=ref.collection('charterOperations').doc(op);
 return await scopedTransaction(uid,async tx=>{
  const [doc,rec,r,m]=await Promise.all([readPlayerDoc(tx,ref),tx.get(receipt),tx.get(realmRef()),tx.get(memberRef(uid))]);const now=Date.now();
  if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const old=readPlayer(doc,now),settled=settle(old,now),base=readRealm(r,m),before=reconcileRealm(base.ledger,base.member,settled);
  if(rec.exists){const prior=rec.data()!;
   if(prior.key!==key||prior.expectedRevision!==rev)throw new HttpsError('already-exists','OPERATION_ID_REUSED');
   if(!validReceipt(prior,old.revision))throw Error('CHARTER_RECEIPT_INTEGRITY');
   await recordEnrolledPalace(tx,uid,now,before,settled);
   if(settled.revision!==old.revision)writePlayer(tx,ref,settled);commitRealm(tx,uid,before);
   return {...response(settled,now,before),acceptedRevision:prior.acceptedRevision,replayed:true};
  }
  if(old.revision!==rev)throw new HttpsError('aborted','REVISION_CONFLICT');
  const out=await planCharter(tx,uid,old,settled,c,now,realmLevel(before.ledger.points),op),plan=reconcileRealm(base.ledger,base.member,out.state);
  await recordEnrolledPalace(tx,uid,now,plan,out.state);
  commitCharter(tx,uid,out.writes,out.prestigeWrites);writePlayer(tx,ref,out.state);tx.create(receipt,{key,expectedRevision:rev,acceptedRevision:out.state.revision,createdAtMs:now});commitRealm(tx,uid,plan);
  return {...response(out.state,now,plan),acceptedRevision:out.state.revision,replayed:false};
 });}catch(e){return charterFailure(e);}
});


// Alliance exchange: actual two-account barter. Only the server reads partner saves.
function exchangeRef(tag:string){return allianceRef(tag).collection('cooperation').doc('regionalExchange');}
async function readExchangeBoard(tx:Transaction,tag:string){const d=await tx.get(exchangeRef(tag));return d.exists?checkExchangeBoard(d.data(),tag):emptyExchangeBoard(tag);}
type ExchangePlan={state:State;board:ExchangeBoard;changed:boolean;partner?:{uid:string;state:State}};
async function planExchange(tx:Transaction,uid:string,settled:State,a:Action,op:string,now:number,revision:number):Promise<ExchangePlan>{
 const state=structuredClone(settled),member=await charterMembership(tx,uid),id=allianceIdentity(uid);
 let board:ExchangeBoard,next:ExchangeBoard,target:string,partner:ExchangePlan['partner'];
 if(a.type==='CANCEL_EXCHANGE'){
  const own=state.exchange?.open.find(o=>o.id===a.offerId);if(!own)throw Error('EXCHANGE_OFFER_UNAVAILABLE');
  board=await readExchangeBoard(tx,own.tag);
  next=cancelExchange(state,board,own,uid,member?.tag===own.tag?member.member:null,now);target=own.id;
 }else{
  if(!member)throw Error('EXCHANGE_NOT_MEMBER');
  let sellerTag=member.tag,sellerGuild=member.guild;
  if(a.type==='ACCEPT_TREATY_EXCHANGE'){
   const tag=a.partnerTag as string;if(tag===member.tag)throw Error('EXCHANGE_PACT_REQUIRED');
   const pact=(await readPactPair(tx,member.tag,tag,now)).pact;
   if(!tradeLive(pact,now))throw Error('EXCHANGE_PACT_REQUIRED');
   if(a.pactRevision!==pact!.revision)throw Error('EXCHANGE_PACT_CHANGED');
   const other=await tx.get(allianceRef(tag));if(!other.exists)throw Error('EXCHANGE_PACT_REQUIRED');
   sellerGuild=checkGuild(other.data() as Guild,tag);if(sellerGuild.closed)throw Error('EXCHANGE_PACT_REQUIRED');
   sellerTag=tag;
  }
  board=await readExchangeBoard(tx,sellerTag);
  if(a.type==='POST_EXCHANGE'){
   target=createHash('sha256').update('exchange:'+currentRealm()+':'+uid+':'+op).digest('hex');
   next=postExchange(state,board,uid,member.member,member.guild.members,target,a.give as 'wheat'|'iron',a.tier as number,now);
  }else if(a.type==='ACCEPT_EXCHANGE'||a.type==='ACCEPT_TREATY_EXCHANGE'){
   const offer=liveOffers(board,sellerGuild.members,now).find(o=>o.id===a.offerId);
   if(!offer)throw Error('EXCHANGE_OFFER_UNAVAILABLE');
   if(offer.ownerUid===uid||offer.ownerId===id)throw Error('EXCHANGE_SELF_TRADE');
   if(allianceIdentity(offer.ownerUid)!==offer.ownerId)throw Error('EXCHANGE_BOARD_INTEGRITY');
   const [remote,link]=await Promise.all([readPlayerDoc(tx,stateRef(offer.ownerUid)),tx.get(allianceLinkRef(offer.ownerId))]);
   if(requiresSync(remote)||allianceLink(link).tag!==sellerTag)throw Error('EXCHANGE_OFFER_UNAVAILABLE');
   const original=readPlayer(remote,now),prior=settle(original,now),seller=structuredClone(prior);
   next=acceptExchange(state,seller,board,offer,id,now);target=offer.id;
   // Remote jobs settle first; no trade generates development or palace points.
   seller.revision=original.revision+1;recordTreasury(seller,prior.resources,target,'EXCHANGE_SALE',target,Math.max(now,seller.production.atMs));assertPlayerIntegrity(seller);
   partner={uid:offer.ownerUid,state:seller};
  }else throw Error('EXCHANGE_INVALID_ACTION');
 }
 state.revision=revision+1;recordTreasury(state,settled.resources,op,a.type,target,Math.max(now,state.production.atMs));assertPlayerIntegrity(state);
 return {state,board:next,changed:next!==board,partner};
}
function commitExchange(tx:Transaction,plan:ExchangePlan){
 if(plan.changed)tx.set(exchangeRef(plan.board.tag),plan.board);
 if(plan.partner)writePlayer(tx,stateRef(plan.partner.uid),plan.partner.state);
}
export const getAllianceExchange=playerCall('getAllianceExchange',async request=>{
 const uid=guard(request.auth),data=object(request.data,Object.hasOwn(request.data??{},'marketTag')?['marketTag']:[]);
 if(data.marketTag!==undefined&&data.marketTag!==null&&!validTag(data.marketTag))throw new HttpsError('invalid-argument','EXCHANGE_INVALID_MARKET');
 try{return await scopedTransaction(uid,async tx=>{
  const doc=await readPlayerDoc(tx,stateRef(uid)),now=Date.now();if(requiresSync(doc))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const old=readPlayer(doc,now),state=settle(old,now),member=await charterMembership(tx,uid),access=exchangeAccess(state),id=allianceIdentity(uid);
  const marketTag=(data.marketTag??member?.tag??null) as string|null,foreign=!!marketTag&&marketTag!==member?.tag;
  const pact=member&&foreign?(await readPactPair(tx,member.tag,marketTag!,now)).pact:null;
  let marketGuild=member?.guild??null;
  if(foreign){marketGuild=null;if(member&&tradeLive(pact,now)){const d=await tx.get(allianceRef(marketTag!));if(d.exists){const g=checkGuild(d.data() as Guild,marketTag!);if(!g.closed)marketGuild=g;}}}
  const board=marketGuild?await readExchangeBoard(tx,marketGuild.tag):null;
  const visible=board&&marketGuild?liveOffers(board,marketGuild.members,now).map(o=>{const v=viewOffer(o,id,access,now);return {...v,eligible:v.eligible&&state.resources[v.want]>=v.amount+v.fee&&dayVolume(state,now)+v.amount<=access.dailyCap};}):[];
  const own=(state.exchange?.open??[]).map(({epoch,...o})=>({...o,amount:EXCHANGE_LOTS[o.tier-1].amount,want:opposite(o.give),fee:exchangeFee(EXCHANGE_LOTS[o.tier-1].amount),expired:now>=o.expiresAtMs,membershipValid:member?.tag===o.tag&&membershipEpoch(member.member)===epoch}));
  return {playerRevision:old.revision,serverTimeMs:now,membership:member?.tag??null,marketTag,marketAvailable:!!marketGuild,treaty:member&&pact?viewPact(pact,member.tag,now):null,access,revision:board?.revision??null,offers:visible,own,history:state.exchange?.history??[],completed:state.exchange?.completed??0,volume:state.exchange?.volume??0,dailyVolume:dayVolume(state,now)};
 });}catch(e){return rethrow(e);}
});

// Kingdom transfers/relocations are shared-only, server-allocated, atomic world operations.
function kingdomMove(a:Action){return a.type==='TRANSFER_KINGDOM'||a.type==='RELOCATE_CITY';}
function cityCell(h:{x:number;y:number},realm=currentRealm()){return cells(Math.floor(h.x/CHUNK_SIZE),Math.floor(h.y/CHUNK_SIZE),realm).doc(tileKey(h.x,h.y));}
async function mobilityContext(tx:Transaction,uid:string,state:State,now:number,ledger:RealmLedger){
 const [link,entry]=await Promise.all([tx.get(allianceLinkRef(allianceIdentity(uid))),tx.get(palaceMemberRef(uid))]);
 const window=palaceWindow(now,realmLevel(ledger.points)),member=allianceLink(link).tag!==null;
 return {member,palaceEnrolled:window.phase==='OPEN'&&entry.exists&&entry.data()?.weekId===window.weekId};
}
async function planKingdomMove(tx:Transaction,uid:string,settled:State,a:Action,now:number,revision:number,before:ReturnType<typeof reconcileRealm>){
 const state=structuredClone(settled),transfer=a.type==='TRANSFER_KINGDOM',prior=residence(state,now);
 const ctx=await mobilityContext(tx,uid,state,now,before.ledger),blockers=moveBlockers(state,ctx.member,ctx.palaceEnrolled,now,transfer?'TRANSFER':'RELOCATE');
 if(blockers.length)throw new GameError(blockers[0]);
 const h=state.home!,source=cityCell(h);checkHomeCell(h,(await tx.get(source)).data());
 let registry:RealmRegistry|null=null;
 let destination=prior.id,plan=before,archive:ReturnType<typeof detachRegional>|null=null,point:{x:number;y:number}|undefined;
 if(transfer){
  if(!validKingdom(a.destination)||a.destination===prior.id)throw Error('KINGDOM_DESTINATION');
  destination=a.destination;
  const catalog=registryScope.getStore(),entry=catalog?realmEntry(catalog,destination):fixedRealm(destination);
  if(!entry)throw Error('KINGDOM_DESTINATION');
  const [d,m]=await Promise.all([tx.get(realmDoc(destination)),tx.get(memberRef(uid,destination))]);
  const ledger=d.exists?d.data() as RealmLedger:emptyRealm();
  if(m.exists)throw Error('KINGDOM_ALREADY_REGISTERED');
  validRealmLedger(ledger);
  if(catalog){if(ledger.contributors!==realmEntry(catalog,destination).admitted)throw Error('KINGDOM_REGISTRY_LEDGER');registry=admitRealm(catalog,catalog.capacity,now,destination).registry;}
  else if(ledger.contributors>=entry.capacity)throw Error('KINGDOM_CAPACITY');
  const seed=createHash('sha256').update(uid+':'+destination).digest().readUInt32BE(0);
  for(let i=0;i<32;i++){const p=candidate(seed,i);if(!protectedLand(p.x,p.y)&&!(await tx.get(cityCell(p,destination))).exists&&!await hasPlot(tx,p,destination)){point=p;break;}}
  if(!point)throw Error('KINGDOM_ALLOCATION_BUSY');
  state.kingdom=transferResidence(state,destination,now);archive=detachRegional(state);
  const baseline=contribution(state);
  plan={ledger:{...ledger,contributors:ledger.contributors+1,revision:ledger.revision+1},member:{points:baseline,baseline},changed:true,delta:0};
 }else{
  point={x:a.x as number,y:a.y as number};
  if((point.x===h.x&&point.y===h.y)||protectedLand(point.x,point.y))throw Error('KINGDOM_DESTINATION');
  if((await tx.get(cityCell(point))).exists||await hasPlot(tx,point))throw Error('KINGDOM_CELL_OCCUPIED');
  state.kingdom={...prior,lastRelocateAtMs:now};
 }
 state.home={...point,realm:destination};state.revision=revision+1;
 assertPlayerIntegrity(state);
 const sourceOwner=cityOwnerRef(h),targetOwner=cityOwnerRef(point,destination),[aOwner,bOwner]=await Promise.all([tx.get(sourceOwner),tx.get(targetOwner)]);
 if(aOwner.exists&&readCityOwner(aOwner)!==uid||bOwner.exists)throw Error('MARCH_OWNER_INTEGRITY');
 return {state,source,target:cityCell(point,destination),sourceOwner,targetOwner,destination,transfer,archive,plan,registry};
}
async function nearbyRelocations(tx:Transaction,state:State){
 if(!state.home)return [];
 const candidates=mobilityCandidates(state.home.x,state.home.y).filter(p=>!protectedLand(p.x,p.y));
 const chunks=new Map<string,ReturnType<typeof readLand>>();
 for(const p of candidates){const cx=Math.floor(p.x/32),cy=Math.floor(p.y/32),key=chunkKey(cx,cy);if(!chunks.has(key))chunks.set(key,readLand(tx,cx,cy));}
 const results=await Promise.all(candidates.map(async p=>{
  const [cell,land,owner]=await Promise.all([tx.get(cityCell(p)),chunks.get(chunkKey(Math.floor(p.x/32),Math.floor(p.y/32)))!,tx.get(cityOwnerRef(p))]);
  return !cell.exists&&!owner.exists&&!land.board.plots[tileKey(p.x,p.y)]?p:null;
 }));
 return results.filter(p=>p!==null).slice(0,6);
}
export const getKingdoms=playerCall('getKingdoms',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new GameError('SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),state=settle(old,now),r=residence(state,now);
  const registry=registryScope.getStore(),kingdoms=registry?.entries??KINGDOMS;
  const entries=await Promise.all(kingdoms.map(k=>tx.get(realmDoc(k.id))));
  const list=kingdoms.map((k,i)=>{const ledger=validRealmLedger(entries[i].exists?entries[i].data() as RealmLedger:emptyRealm()),entry=registry?realmEntry(registry,k.id):null;
   if(entry&&entry.admitted!==ledger.contributors)throw Error('KINGDOM_REGISTRY_LEDGER');
   return {id:k.id,number:k.number,capacity:k.capacity,registered:ledger.contributors,level:realmLevel(ledger.points),available:ledger.contributors<k.capacity,openedAtMs:entry?.openedAtMs??null,ageMs:entry?.openedAtMs==null?null:now-entry.openedAtMs,origin:entry?.origin??'LEGACY'};});
  const current=entries[kingdoms.findIndex(k=>k.id===r.id)],ctx=await mobilityContext(tx,uid,state,now,current.exists?current.data() as RealmLedger:emptyRealm());
  const transferBlockers=moveBlockers(state,ctx.member,ctx.palaceEnrolled,now,'TRANSFER'),relocateBlockers=moveBlockers(state,ctx.member,ctx.palaceEnrolled,now,'RELOCATE'),receiptRef=stateRef(uid).collection('mobility');
  const [transferReceipt,relocateReceipt,suggestions]=await Promise.all([tx.get(receiptRef.doc('TRANSFER')),tx.get(receiptRef.doc('RELOCATE')),relocateBlockers.length?Promise.resolve([]):nearbyRelocations(tx,state)]);
  const clearance={work:activeMobilityWork(state),pending:regionalPending(state),effects:mobilityEffects(state),transferReceipt:checkedMobilityReceipt(transferReceipt.data(),'TRANSFER',state,now),relocateReceipt:checkedMobilityReceipt(relocateReceipt.data(),'RELOCATE',state,now),suggestions};
  return {realm:r.id,serverTimeMs:now,playerRevision:old.revision,home:state.home??null,castle:state.buildings.CASTLE,freeStatus:freeTransferStatus(state,now),transferBlockers,relocateBlockers,relocateNextAtMs:r.lastRelocateAtMs===null?null:r.lastRelocateAtMs+RELOCATION_COOLDOWN,paidTransferEnabled:false,kingdoms:list,clearance};
 });}catch(e){return rethrow(e);}
});

// The king is nominated by the leader of this kingdom's winning alliance after finalization.
import {ROYAL_WEEK,royalTerm,readCourt,courtView,transitionCourt,parseCourt,storedCourt,courtArchive,checkReignHistory,appendReignHistory,type Court} from './royalCourt';
function royalCourtRef(){return realmRef().collection('governance').doc('royalCourt');}
function courtHistoryRef(){return realmRef().collection('governance').doc('royalReignHistory');}
function courtArchiveRef(weekId:number){return realmRef().collection('royalCourtArchives').doc(String(weekId));}
async function verifyRoyalArchive(tx:Transaction,prior:PalaceLedger,ledger:PalaceLedger,weekId:number){
 // A newly closed round is being archived in this very transaction.
 if(prior.round?.weekId===weekId&&ledger.round?.weekId!==weekId)return;
 const result=ledger.history.find(r=>r.weekId===weekId);
 if(!result)throw Error('PALACE_ARCHIVE_INVALID');const expected=palaceArchive(result);
 const raw=await tx.get(palaceArchiveRef(weekId));if(!expected||!raw.exists)throw Error('PALACE_ARCHIVE_INVALID');
 const archived=checkPalaceArchive(raw.data(),weekId);
 if(archived.scores.length!==expected.scores.length||archived.scores.some((x,i)=>x.id!==expected.scores[i].id||x.points!==expected.scores[i].points)||archived.winningIds.length!==expected.winningIds.length||archived.winningIds.some((x,i)=>x!==expected.winningIds[i])||(archived.winningTag!==undefined&&archived.winningTag!==expected.winningTag))throw Error('PALACE_ARCHIVE_INVALID');
}
async function planRoyalLifecycle(tx:Transaction,prior:PalaceLedger,ledger:PalaceLedger,doc:DocumentSnapshot,now:number,includeHistory=false){
 const w=palaceWindow(now,10),week=now>=w.endAtMs?w.weekId:w.weekId-1;
 const old=doc.exists?storedCourt(doc.data()):null;
 const sr=week>=0?siegeRef(week):null,raw=sr?await tx.get(sr):null,round=raw?.exists?readSiege(raw.data(),week):null;
 const victory=round?siegeResult(round,now):null,cutoff=round?palaceEndOf(week):0;
 const siegeWrite=round&&!round.result?{ref:sr!,value:{...round,result:victory!}}:null;
 const militaryTerm=victory?.winner&&now>=cutoff&&now<cutoff+ROYAL_WEEK?{weekId:week,tag:victory.winner,startsAtMs:cutoff,untilMs:cutoff+ROYAL_WEEK}:null;
 const term=militaryTerm??royalTerm(ledger,now);
 if(term&&!militaryTerm)await verifyRoyalArchive(tx,prior,ledger,term.weekId);
 if(old&&now<old.startsAtMs)throw Error('COURT_INTEGRITY');
 const expired=!!old&&now>=old.untilMs;
 if(old&&!expired&&(!term||term.weekId!==old.weekId||term.tag!==old.tag))throw Error('COURT_INTEGRITY');
 if(old&&expired&&term&&term.weekId<=old.weekId)throw Error('COURT_INTEGRITY');
 let history=checkReignHistory(undefined),archive:null|{ref:DocumentReference;value:ReturnType<typeof courtArchive>}=null;
 if(expired||includeHistory){
  const h=await tx.get(courtHistoryRef());history=checkReignHistory(h.data());
 }
 if(expired){
  const ref=courtArchiveRef(old!.weekId);if((await tx.get(ref)).exists)throw Error('COURT_ARCHIVE_INTEGRITY');
  archive={ref,value:courtArchive(old!)};history=appendReignHistory(history,old!);
 }
 const court=term?readCourt(old&&!expired?old:undefined,term):null;
 const started=!!court&&(!old||expired);
 return {court,history,archive,expired,started,changed:expired||started,siegeWrite};
}
function commitRoyalLifecycle(tx:Transaction,plan:Awaited<ReturnType<typeof planRoyalLifecycle>>,override?:Court){
 if(plan.siegeWrite)tx.set(plan.siegeWrite.ref,plan.siegeWrite.value);
 if(plan.archive){tx.create(plan.archive.ref,plan.archive.value);tx.set(courtHistoryRef(),plan.history);}
 if(override)tx.set(royalCourtRef(),override);
 else if(plan.changed){if(plan.court)tx.set(royalCourtRef(),plan.court);else tx.delete(royalCourtRef());}
}
async function royalContext(tx:Transaction,uid:string,now:number){
 const [player,p,c]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(palaceRef()),tx.get(royalCourtRef())]);
 if(requiresSync(player))throw new GameError('SYNC_REQUIRED');readPlayer(player,now);
 const prior=p.exists?p.data() as PalaceLedger:emptyPalace(),ledger=advancePalace(prior,now),lifecycle=await planRoyalLifecycle(tx,prior,ledger,c,now,true),court=lifecycle.court,id=allianceIdentity(uid);
 if(!court)return {prior,ledger,court:null,guild:null,id,lifecycle,calendarEditable:false};
 const g=await tx.get(allianceRef(court.tag)),guild=g.exists?checkGuild(g.data() as Guild,court.tag):null;
 const calendarEditable=courtView(court,guild,id,now).isKing&&!court.patronage&&!(await tx.get(occasionCalendarRef())).exists;
 return {prior,ledger,court,guild,id,lifecycle,calendarEditable};
}
export const getRoyalCourt=playerCall('getRoyalCourt',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const now=Date.now(),c=await royalContext(tx,uid,now);
  await archiveClosedPalace(tx,c.prior,c.ledger);if(c.ledger!==c.prior)tx.set(palaceRef(),c.ledger);commitRoyalLifecycle(tx,c.lifecycle);
  return {realm:currentRealm(),serverTimeMs:now,...courtView(c.court,c.guild,c.id,now,c.calendarEditable),pastTerms:c.lifecycle.history.terms};
 });}catch(e){return rethrow(e);}
});
export const royalCourtAction=playerCall('royalCourtAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['operationId','command']),op=data.operationId;
 if(typeof op!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(op)||/^__.*__$/.test(op))throw new HttpsError('invalid-argument','INVALID_INPUT');
 let command:ReturnType<typeof parseCourt>;try{command=parseCourt(data.command);}catch{throw new HttpsError('invalid-argument','COURT_INVALID_COMMAND');}
 try{return await scopedTransaction(uid,async tx=>{
  const receipt=stateRef(uid).collection('royalOperations').doc(op),record=await tx.get(receipt),key=JSON.stringify(command),now=Date.now(),c=await royalContext(tx,uid,now);
  if(record.exists){const saved=record.data()!;if(saved.key!==key||saved.realm!==currentRealm())throw new HttpsError('already-exists','OPERATION_ID_REUSED');await archiveClosedPalace(tx,c.prior,c.ledger);if(c.ledger!==c.prior)tx.set(palaceRef(),c.ledger);commitRoyalLifecycle(tx,c.lifecycle);return {realm:currentRealm(),serverTimeMs:now,...courtView(c.court,c.guild,c.id,now,c.calendarEditable),pastTerms:c.lifecycle.history.terms,replayed:true};}
  if(!c.court)throw Error('COURT_NO_TERM');
  const next=transitionCourt(c.court,c.guild,c.id,command,now,c.calendarEditable);
  await archiveClosedPalace(tx,c.prior,c.ledger);if(c.ledger!==c.prior)tx.set(palaceRef(),c.ledger);
  commitRoyalLifecycle(tx,c.lifecycle,next);tx.create(receipt,{key,realm:currentRealm(),weekId:next.weekId,revision:next.revision,atMs:now});
  return {realm:currentRealm(),serverTimeMs:now,...courtView(next,c.guild,c.id,now,c.calendarEditable),pastTerms:c.lifecycle.history.terms,replayed:false};
 });}catch(e){if(e instanceof Error&&e.message==='COURT_REVISION_CONFLICT')throw new HttpsError('aborted',e.message);return rethrow(e);}
});

// World ownership and wildlife share the same realm transaction as the player and castle cell.
function worldFieldAction(a:Action){return landAction(a.type)||['RECALL_PALACE_CORPS','BOOST_PALACE_MARCH','CLAIM_PALACE_SIEGE_PRIZE','JOIN_PALACE_SIEGE','APPLY_TERRITORY_PLAN','START_WILD_ROUND_TRIP','START_WILD_AUTO','START_WILD','FINISH_WILD','CANCEL_WILD','BOOST_WILD_MARCH'].includes(a.type);}
function requireVisibleResource(a:Action){if((a.type==='EXPLORE'||a.type==='EXPLORE_CARAVAN')&&!visibleResource(a.nodeId))throw Error('WORLD_RESOURCE_RETIRED');}
function landRef(cx:number,cy:number,realm=currentRealm()){return realmDoc(realm).collection('chunks').doc(chunkKey(cx,cy)).collection('land').doc('board');}
async function readLand(tx:Transaction,cx:number,cy:number,realm=currentRealm()){const ref=landRef(cx,cy,realm),d=await tx.get(ref);return {ref,board:checkLandBoard(d.data(),cx,cy)};}
function allianceLandRef(tag:string){return allianceRef(tag).collection('territory').doc('ledger');}
async function hasPlot(tx:Transaction,p:Point,realm=currentRealm()){return !!(await readLand(tx,Math.floor(p.x/32),Math.floor(p.y/32),realm)).board.plots[tileKey(p.x,p.y)];}
function wildRef(p:Point){return realmRef().collection('wildlife').doc(tileKey(p.x,p.y));}
async function fieldTile(tx:Transaction,uid:string,s:State,p:Point,now:number){
 const key=tileKey(p.x,p.y),cx=Math.floor(p.x/32),cy=Math.floor(p.y/32);
 if(!s.home)throw new GameError('JOIN_WORLD_REQUIRED');
 const [cell,land,homeCell,member]=await Promise.all([tx.get(cityCell(p)),readLand(tx,cx,cy),tx.get(cityCell(s.home)),charterMembership(tx,uid)]);
 checkHomeCell(s.home,homeCell.data());
 if(cell.exists)checkHomeCell({...p,realm:currentRealm()},cell.data());
 const plot=land.board.plots[key]??null;
 if(cell.exists&&plot)throw Error('LAND_INTEGRITY');
 const ownRef=member?allianceLandRef(member.tag):null,own=member?checkAllianceLand((await tx.get(ownRef!)).data(),member.tag):null;
 const anchor=wildAnchorAt(p.x,p.y),wildDoc=anchor&&!cell.exists?await tx.get(wildRef(p)):null,lease=wildDoc?checkWildLease(wildDoc.data(),p):null;
 const canonical= [0,1,2].map(i=>nodeById(cx+'_'+cy+'_'+i)).find(n=>n?.x===p.x&&n?.y===p.y);
 const resource=canonical&&visibleResource(canonical.id)?playerResourceSite(s,canonical):null;
 const kind=cell.exists?'CASTLE':plot?'TERRITORY':resource?'RESOURCE':anchor?'WILDLIFE':canonical?'PROTECTED':'EMPTY';
 return {p,cell,land,member,ownRef,own,plot,anchor,lease,resource,kind,now};
}
async function planSiegePrize(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 const week=a.weekId as number;if(week>palaceWindow(now,10).weekId)throw Error('PALACE_WEEK_CHANGED');
 const actor=allianceIdentity(uid),ref=siegeRef(week),receipt=siegeClaimRef(week,actor);
 const [r,c]=await Promise.all([tx.get(ref),tx.get(receipt)]),round=readSiege(r.data(),week);
 const result=claimSiegePrize(round,actor,c.data(),now),state=structuredClone(settled),prior={...state.resources};
 grantGift(state,result.reward);
 state.revision=rev+1;recordTreasury(state,prior,id,a.type,'palace-siege:'+week,now);assertPlayerIntegrity(state);
 const writes:MarchWrite[]=[{ref:receipt,value:result.receipt}];
 if(result.round!==round)writes.push({ref,value:result.round});
 return {state,writes,view:{type:a.type,palaceSiegeReport:result.report}};
}
async function planSiegeAction(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 const state=structuredClone(settled),prior={...state.resources};
 if(!state.home)throw Error('JOIN_WORLD_REQUIRED');
 const [realm,member,cell]=await Promise.all([tx.get(realmRef()),charterMembership(tx,uid),tx.get(cityCell(state.home))]);
 checkHomeCell(state.home,cell.data());
 if(!member||member.tag!==a.tag)throw Error('PALACE_SIEGE_MEMBERSHIP_REQUIRED');
 const level=realmLevel(realm.exists?(realm.data() as RealmLedger).points:0),w=palaceWindow(now,level);
 if(w.weekId!==a.weekId)throw Error('PALACE_WEEK_CHANGED');
 const ref=siegeRef(w.weekId),round=readSiege((await tx.get(ref)).data(),w.weekId);
 if(round.revision!==a.siegeRevision)throw new HttpsError('aborted','PALACE_SIEGE_REVISION_CONFLICT');
 const dutyId=createHash('sha256').update(JSON.stringify([currentRealm(),uid,id])).digest('hex');
 const result=joinSiege(state,round,member.tag,allianceIdentity(uid),a.slot as number,level,dutyId,now);
 state.revision=rev+1;recordTreasury(state,prior,id,a.type,'palace:'+w.weekId,now);assertPlayerIntegrity(state);
 const writes:MarchWrite[]=[{ref,value:result.round},worldDeadlineWrite(worldDeadline(currentRealm(),'PALACE',SIEGE_POINT,result.duty.id,uid,result.duty.returnAtMs))];
 return {state,writes,view:{type:a.type,duty:result.duty,quote:result.quote,board:siegeResult(result.round,now)}};
}
async function planFieldAction(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 if(a.type==='BOOST_PALACE_MARCH'||a.type==='RECALL_PALACE_CORPS'){
  const state=structuredClone(settled),duty=state.palaceDuty;
  if(!duty||!state.home||duty.realm!==currentRealm())throw Error('PALACE_SIEGE_DUTY_CHANGED');
  const ref=siegeRef(duty.weekId),deadline=worldDeadline(currentRealm(),'PALACE',SIEGE_POINT,duty.id,uid,duty.returnAtMs);
  const [doc,task,cell]=await Promise.all([tx.get(ref),tx.get(worldDeadlineRef(deadline.id)),tx.get(cityCell(state.home))]);
  checkHomeCell(state.home,cell.data());
  const priorTask=checkWorldDeadline(task.data(),deadline.id,currentRealm());
  if(priorTask.dueAtMs!==duty.returnAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');
  const round=readSiege(doc.data(),duty.weekId),result=a.type==='RECALL_PALACE_CORPS'?recallSiege(state,round,allianceIdentity(uid),a.jobId as string,now):boostSiege(state,round,allianceIdentity(uid),a.jobId as string,a.phase as 'OUTBOUND'|'RETURN',a.item,now);
  state.revision=rev+1;assertPlayerIntegrity(state);
  const writes:MarchWrite[]=[{ref,value:result.round}];
  if(result.duty.returnAtMs!==priorTask.dueAtMs)writes.push(worldDeadlineWrite(worldDeadline(currentRealm(),'PALACE',SIEGE_POINT,duty.id,uid,result.duty.returnAtMs)));
  return {state,writes,view:{type:a.type,duty:result.duty,recovery:result.recovery,...('recall' in result?{recall:result.recall}:{boost:result.boost}),board:siegeResult(result.round,now)}};
 }
 if(a.type==='CLAIM_PALACE_SIEGE_PRIZE')return planSiegePrize(tx,uid,settled,a,id,now,rev);
 if(a.type==='JOIN_PALACE_SIEGE')return planSiegeAction(tx,uid,settled,a,id,now,rev);
 if(a.type==='APPLY_TERRITORY_PLAN')return planAllianceTerritory(tx,uid,settled,a,id,now,rev);
 // Legacy launches remain available only in isolated rehearsal. Existing trips may finish.
 if((access(process.env).mode==='STAGE'||liveMode())&&['START_WILD','START_WILD_AUTO'].includes(a.type))throw Error('WILD_ROUND_TRIP_REQUIRED');
 const p={x:a.x as number,y:a.y as number},state=structuredClone(settled),prior={...state.resources};
 const ctx=await fieldTile(tx,uid,state,p,now),writes:MarchWrite[]=[];
 let view:object;
 if(landAction(a.type)){
  if(ctx.member&&await readContestLock(tx,ctx.member.tag))throw Error('LAND_CONTEST_LOCKED');
  if(a.landRevision!==ctx.land.board.revision)throw new HttpsError('aborted','LAND_REVISION_CONFLICT');
  if(ctx.own){
   const boards=new Map<string,LandBoard>([[chunkKey(Math.floor(p.x/32),Math.floor(p.y/32)),ctx.land.board]]);
   for(const key of ctx.own.plots){
    const q=parseTile(key),cx=Math.floor(q.x/32),cy=Math.floor(q.y/32),chunk=chunkKey(cx,cy);
    if(!boards.has(chunk))boards.set(chunk,(await readLand(tx,cx,cy)).board);
    const plot=boards.get(chunk)!.plots[key];
    if(!plot||plot.tag!==ctx.own.tag||plot.flagLevel!==(ctx.own.flag===key?ctx.own.level:0))throw Error('LAND_INTEGRITY');
   }
   for(const board of boards.values())for(const [key,plot] of Object.entries(board.plots))if(plot.tag===ctx.own.tag&&!ctx.own.plots.includes(key))throw Error('LAND_INTEGRITY');
  }
  const next=changeLand(state,ctx.member?.member.role??null,ctx.own,ctx.land.board,p,ctx.cell.exists,a.type,now);
  writes.push({ref:ctx.land.ref,value:next.b},{ref:ctx.ownRef!,value:next.a});view={type:a.type,x:p.x,y:p.y,territory:next.b.plots[tileKey(p.x,p.y)]??null,allianceLand:next.a,quote:next.quote};
 }else{
  if(!ctx.anchor||!ctx.lease)throw Error('WILD_INVALID_SITE');
  const owner=allianceIdentity(uid);
  if(a.type==='START_WILD'||a.type==='START_WILD_AUTO'||a.type==='START_WILD_ROUND_TRIP'){
   if(a.spawnRevision!==ctx.lease.revision)throw new HttpsError('aborted','WILD_REVISION_CONFLICT');
   const automatic=a.type==='START_WILD_ROUND_TRIP'?2:a.type==='START_WILD_AUTO';
   const result=launchWild(state,p,ctx.lease,owner,id,a.slot as number,now,ctx.cell.exists,automatic);
   if(automatic)writes.push(worldDeadlineWrite(worldDeadline(currentRealm(),'WILD',p,id,uid,result.active.readyAtMs)));
   writes.push({ref:wildRef(p),value:result.lease});view={type:a.type,encounter:result.active,timeline:wildTimeline(result.active,state.home!),site:wildView(p,result.lease,now,owner)};
   }else if((a.type==='CANCEL_WILD'||a.type==='BOOST_WILD_MARCH')&&state.wildlife?.active?.autoVersion===2){
   const trip=state.wildlife.active,taskId=worldDeadlineKey(currentRealm(),'WILD',p,trip.id,uid),task=await tx.get(worldDeadlineRef(taskId));
   if(task.exists&&checkWorldDeadline(task.data(),taskId,currentRealm()).dueAtMs!==trip.readyAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');
   const result=a.type==='BOOST_WILD_MARCH'?boostWild(state,p,ctx.lease,owner,a.jobId as string,a.phase as 'OUTBOUND'|'RETURN',a.item,now):recallWild(state,p,ctx.lease,owner,a.jobId as string,now);
   writes.push({ref:wildRef(p),value:result.lease},worldDeadlineWrite(worldDeadline(currentRealm(),'WILD',p,result.active.id,uid,result.active.readyAtMs)));
   view={type:a.type,encounter:result.active,timeline:wildTimeline(result.active,state.home!),site:wildView(p,result.lease,now,owner),reward:null,...('boost' in result?{boost:result.boost}:{})};
  }else{
   if(a.type==='BOOST_WILD_MARCH')throw Error('WILD_NO_ACTIVE');
   const trip=state.wildlife?.active,automatic=automaticWild(trip?.autoVersion);
   const result=resolveWild(state,p,ctx.lease,owner,a.jobId as string,now,a.type==='CANCEL_WILD');
   let reward:State['resources']|null=result.reward;
   if(reward){if(automatic){reward=grantBoundedResources(state,reward);recordWildReward(state,reward);}else grantGift(state,{resources:reward,items:{}});}
   if(result.changed)writes.push({ref:wildRef(p),value:result.lease});
   if(automatic)writes.push({ref:worldDeadlineRef(worldDeadlineKey(currentRealm(),'WILD',p,trip!.id,uid)),value:null});
   view={type:a.type,site:wildView(p,result.lease,now,owner),reward};
  }
 }
 state.revision=rev+1;recordTreasury(state,prior,id,a.type,tileKey(p.x,p.y),now);assertPlayerIntegrity(state);
 return {state,writes,view};
}
export const getWorldTile=playerCall('getWorldTile',async request=>{
 const uid=guard(request.auth),data=object(request.data,['x','y']);
 if(!validCoord(data.x)||!validCoord(data.y))throw new HttpsError('invalid-argument','INVALID_TILE');
 const p={x:data.x,y:data.y};
 try{return await scopedTransaction(uid,async tx=>{
  const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new GameError('SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),s=settle(old,now),ctx=await fieldTile(tx,uid,s,p,now);
  const blockers=moveBlockers(s,false,false,now,'RELOCATE');
  if(ctx.kind!=='EMPTY')blockers.push('KINGDOM_CELL_OCCUPIED');
  const [ownContest,contestDoc,historyDoc,rival,diplomatic,target]=await Promise.all([
   ctx.member?readContestLock(tx,ctx.member.tag):Promise.resolve(null),
   tx.get(contestRef(p)),tx.get(contestHistoryRef(p)),
   ctx.plot&&ctx.plot.tag!==ctx.member?.tag?tx.get(allianceLandRef(ctx.plot.tag)).then(d=>checkAllianceLand(d.data(),ctx.plot!.tag)):Promise.resolve(null),
   ctx.plot&&ctx.member&&ctx.plot.tag!==ctx.member.tag?readPactPair(tx,ctx.member.tag,ctx.plot.tag,now):Promise.resolve(null),
   ctx.cell.exists&&!(s.home?.x===p.x&&s.home?.y===p.y)?cityTarget(tx,uid,s,p,now):Promise.resolve(null)
  ]);
  const landOptions=LAND_ACTIONS.map(type=>{const q=landQuote(s,ctx.member?.member.role??null,ctx.own,ctx.land.board,p,ctx.cell.exists,type);return ownContest?{...q,eligible:false,blockers:[...q.blockers,'LAND_CONTEST_LOCKED']}:q;});
  const contest=checkContest(contestDoc.data(),p),contestHistory=checkContestHistory(historyDoc.data()),viewer=allianceIdentity(uid);
  const [rivalLock,board]=await Promise.all([
   rival?readContestLock(tx,rival.tag):Promise.resolve(null),
   target&&ctx.member?readRally(tx,ctx.member.tag).then(v=>v.r):Promise.resolve(null)
  ]);
  const diplomacy=diplomatic?.pact??null;
  const challengeOptions=ctx.plot?[1,2,3].map(slot=>{const q=openContestQuote(s,ctx.member?.member.role??null,ctx.own,rival,p,ctx.plot,contest,ownContest,rivalLock,now,slot);return pactLive(diplomacy,now)?{...q,eligible:false,blockers:[...q.blockers,'CONTEST_PACT_ACTIVE']}:q;}):[];
  const joinOptions=contest&&contest.resolvedAtMs===null?[1,2,3].map(slot=>joinContestQuote(s,contest,ctx.member?.tag??null,viewer,slot,now)):[];

  const attackOptions=ctx.cell.exists&&!(s.home?.x===p.x&&s.home?.y===p.y)?[1,2,3].map(slot=>marchQuote(s,target?.state??null,slot,now,target?.protected??false)):[];
  const rallyOptions=target&&ctx.member?[1,2,3].map(slot=>{const q=rallyQuote(s,p,slot,now,null),b=[...q.blockers,...targetBlockers(s,target.state,now,target.protected)];if(!['LEADER','OFFICER'].includes(ctx.member!.member.role))b.push('RALLY_STAFF_REQUIRED');if(board&&board.phase!=='CLOSED')b.push('RALLY_ACTIVE');return {...q,eligible:b.length===0,blockers:[...new Set(b)]};}):[];
  const reinforcementOptions=target&&ctx.member&&target.tag===ctx.member.tag?[1,2,3].map(slot=>supportQuote(s,target.state,slot,now,true)):[];
  const stationOptions=target&&ctx.member&&target.tag===ctx.member.tag?[1,2,3].map(slot=>supportQuote(s,target.state,slot,now,true,true)):[];
  const castleAppearance=target?cityAppearance(target.state):ctx.cell.exists&&s.home?.x===p.x&&s.home?.y===p.y?cityAppearance(s):null;
  return {realm:currentRealm(),serverTimeMs:now,playerRevision:old.revision,...p,castleAppearance,reinforcementOptions,stationOptions,rallyOptions,cityTarget:target?{token:target.token,castle:target.state.buildings.CASTLE,alliance:target.tag}:null,attackOptions,cityWar:marchView(s,now),diplomacy:diplomacy&&ctx.member?viewPact(diplomacy,ctx.member.tag,now):null,contestHistory:contestHistory.results,contest:contestView(contest,now,viewer),contestRevision:contest?.revision??0,challengeOptions,joinOptions,ownContest,landDuty:s.landDuty??null,kind:ctx.kind,isHome:s.home?.x===p.x&&s.home?.y===p.y,landRevision:ctx.land.board.revision,territory:ctx.plot,allianceLand:ctx.own,landOptions,relocation:{eligible:blockers.length===0,blockers},resource:ctx.resource,creature:ctx.lease?{...wildView(p,ctx.lease,now,allianceIdentity(uid)),formations:[1,2,3].map(slot=>wildlifeQuote(s,p,ctx.lease!,now,slot,ctx.cell.exists))}:null,active:s.wildlife?.active??null,activeTimeline:s.wildlife?.active?wildTimeline(s.wildlife.active,s.home!):null,activeSpeedups:wildSpeedups(s,now)};
 });}catch(e){return rethrow(e);}
});

// Each province has one independent weekly competition, with immutable past boards.
// A private player ticket pins exactly one region and one membership epoch per week.
function seatRef(region:number,week:number){return realmRef().collection('regionalSeats').doc(region+'_'+week);}
function seatTicketRef(uid:string,week:number){return stateRef(uid).collection('regionalSeatTickets').doc(String(week));}
// Read only the exact chunk documents needed by the connected territory and requested border.
async function verifiedTerritory(tx:Transaction,tag:string,extra:Point[]=[]){
 const land=checkAllianceLand((await tx.get(allianceLandRef(tag))).data(),tag),boards=new Map<string,LandBoard>();
 for(const p of [...land.plots.map(parseTile),...extra]){
  const cx=Math.floor(p.x/32),cy=Math.floor(p.y/32),key=chunkKey(cx,cy);
  if(!boards.has(key))boards.set(key,(await readLand(tx,cx,cy)).board);
 }
 const plots=land.plots.map(key=>{const p=parseTile(key),plot=boards.get(chunkKey(Math.floor(p.x/32),Math.floor(p.y/32)))!.plots[key];
  if(!plot||plot.tag!==tag||plot.flagLevel!==(key===land.flag?land.level:0))throw Error('LAND_INTEGRITY');return plot;});
 for(const board of boards.values())for(const [key,p] of Object.entries(board.plots))if(p.tag===tag&&!land.plots.includes(key))throw Error('LAND_INTEGRITY');
 return {land,boards,plots};
}
async function verifiedSeatLand(tx:Transaction,tag:string){return (await verifiedTerritory(tx,tag)).land;}
async function planAllianceTerritory(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 const state=structuredClone(settled),before={...state.resources},steps=a.steps as TerritoryStep[];
 if(!state.home)throw Error('JOIN_WORLD_REQUIRED');
 const member=await charterMembership(tx,uid);if(!member||!['LEADER','OFFICER'].includes(member.member.role))throw Error('LAND_STAFF_REQUIRED');
 if(a.tag!==member.tag)throw new HttpsError('aborted','LAND_REVISION_CONFLICT');
 if(await readContestLock(tx,member.tag))throw Error('LAND_CONTEST_LOCKED');
 const {land,boards}=await verifiedTerritory(tx,member.tag,steps);
 if(a.allianceRevision!==land.revision)throw new HttpsError('aborted','LAND_REVISION_CONFLICT');
 const cells=await Promise.all(steps.map(p=>tx.get(cityCell(p)))),occupied=new Set<string>();
 for(const [i,d] of cells.entries())if(d.exists){const p=steps[i];checkHomeCell({...p,realm:currentRealm()},d.data());occupied.add(tileKey(p.x,p.y));}
 for(const p of steps)if(boards.get(chunkKey(Math.floor(p.x/32),Math.floor(p.y/32)))!.revision!==p.boardRevision)throw new HttpsError('aborted','LAND_REVISION_CONFLICT');
 const result=territoryPlan(state,member.member.role,land,boards,occupied,steps,now);
 const writes:MarchWrite[]=[{ref:allianceLandRef(member.tag),value:result.a}];
 for(const [key,board] of result.boards)if(board!==boards.get(key)){const [cx,cy]=key.split('_').map(Number);writes.push({ref:landRef(cx,cy),value:board});}
 state.resources=result.balance;state.revision=rev+1;recordTreasury(state,before,id,a.type,member.tag,now);assertPlayerIntegrity(state);
 return {state,writes,view:{type:a.type,territoryPlan:{tag:member.tag,steps:result.rows,cost:result.cost,before:{used:land.plots.length,capacity:landCapacity(land),revision:land.revision},after:{used:result.a.plots.length,capacity:landCapacity(result.a),revision:result.a.revision}}}};
}
export const getAllianceTerritory=playerCall('getAllianceTerritory',async request=>{
 const uid=guard(request.auth),data=object(request.data,['page']),page=data.page;
 if(typeof page!=='number'||!Number.isSafeInteger(page)||page<0||page>6)throw new HttpsError('invalid-argument','LAND_INVALID_PAGE');
 try{return await scopedTransaction(uid,async tx=>{
  const [doc,member]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),charterMembership(tx,uid)]);
  if(requiresSync(doc))throw new GameError('SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),s=settle(old,now);
  const base={realm:currentRealm(),playerRevision:old.revision,serverTimeMs:now};
  if(!member)return {...base,territory:null};
  if(!s.home)throw Error('JOIN_WORLD_REQUIRED');
  const home=await tx.get(cityCell(s.home));checkHomeCell(s.home,home.data());
  const {land,boards,plots}=await verifiedTerritory(tx,member.tag),shape=territoryShape(land,plots);
  const border=territoryBorder(land),pages=Math.max(1,Math.ceil(border.length/TERRITORY_PAGE_SIZE)),selected=Math.min(page,pages-1),candidates=border.slice(selected*TERRITORY_PAGE_SIZE,(selected+1)*TERRITORY_PAGE_SIZE);
  const lock=await readContestLock(tx,member.tag);let contest=null;
  if(lock){const c=checkContest((await tx.get(contestRef(lock))).data(),lock);if(!c||c.resolvedAtMs!==null)throw Error('CONTEST_LOCK_INTEGRITY');lockMatches(lock,c,lock.side);
   if(land.revision!==(lock.side==='CHALLENGER'?c.challengerRevision:c.holderRevision))throw Error('CONTEST_LAND_INTEGRITY');
   contest=contestView(c,now,allianceIdentity(uid));}
  const candidatesCells=await Promise.all(candidates.map(p=>tx.get(cityCell(p))));
  for(const p of candidates){const cx=Math.floor(p.x/32),cy=Math.floor(p.y/32),key=chunkKey(cx,cy);
   if(!boards.has(key))boards.set(key,(await readLand(tx,cx,cy)).board);}
  for(const b of boards.values())for(const [key,p] of Object.entries(b.plots))if(p.tag===member.tag&&!land.plots.includes(key))throw Error('LAND_INTEGRITY');
  function quote(p:Point,type:'CLAIM_LAND'|'DEVELOP_LAND'|'UPGRADE_FLAG'|'RELEASE_LAND'|'PLANT_FLAG',occupied:boolean){
   const b=boards.get(chunkKey(Math.floor(p.x/32),Math.floor(p.y/32)))!,q=landQuote(s,member!.member.role,land,b,p,occupied,type);
   return {...q,...(lock?{eligible:false,blockers:[...q.blockers,'LAND_CONTEST_LOCKED']}:{}),boardRevision:b.revision};
  }
  const rows=plots.map(p=>({...p,region:provinceAt(p.x,p.y),critical:!connected(land.plots.filter(k=>k!==tileKey(p.x,p.y)))||p.flagLevel>0&&land.plots.length>1,
   defense:land.level*CONTEST_RULES.flagDefense+(p.development??0)*CONTEST_RULES.developmentDefense,
   option:quote(p,p.flagLevel?'UPGRADE_FLAG':land.flag?'DEVELOP_LAND':'PLANT_FLAG',false),release:quote(p,'RELEASE_LAND',false)}));
  const expansion=candidates.map((p,i)=>{
   const cell=candidatesCells[i],b=boards.get(chunkKey(Math.floor(p.x/32),Math.floor(p.y/32)))!,plot=b.plots[tileKey(p.x,p.y)];
   if(cell.exists){checkHomeCell({...p,realm:currentRealm()},cell.data());if(plot)throw Error('LAND_INTEGRITY');}
   return {...p,region:provinceAt(p.x,p.y),kind:cell.exists?'CASTLE':plot?'TERRITORY':'EMPTY',tag:plot?.tag??null,option:quote(p,'CLAIM_LAND',cell.exists)};
  });
  const region=land.flag?provinceAt(parseTile(land.flag).x,parseTile(land.flag).y):null;
  const seat=region===null?null:{region,parcels:rows.filter(p=>p.region===region).length,required:SEAT_RULES.minLand,eligible:seatLandEligible(land,region),castle:SEAT_RULES.castle,
   steward:steward(checkSeat((await tx.get(seatRef(region,seatWeek(now)-1))).data(),region,seatWeek(now)-1))};
  return {...base,territory:{tag:member.tag,role:member.member.role,revision:land.revision,flag:land.flag,shape,rows,expansion,page:selected,pages,planLimit:TERRITORY_PLAN_LIMIT,contest,seat,balance:s.resources}};
 });}catch(e){return worldFailure(e);}
});
async function seatMembership(tx:Transaction,uid:string):Promise<SeatMembership>{
 const m=await charterMembership(tx,uid);if(!m)return null;
 return {tag:m.tag,member:m.member,land:await verifiedSeatLand(tx,m.tag)};
}
async function planSeatAction(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 const region=a.region as number,week=a.week as number,activeWeek=seatWeek(now),support=a.type==='SUPPORT_REGIONAL_SEAT';
 if(support?week!==activeWeek:week>=activeWeek)throw Error('SEAT_WEEK_CHANGED');
 const ref=seatRef(region,week),ticketRef=seatTicketRef(uid,week);
 const [d,t,m]=await Promise.all([tx.get(ref),tx.get(ticketRef),seatMembership(tx,uid)]);
 const round=checkSeat(d.data(),region,week),ticket=checkSeatTicket(t.data(),week),state=structuredClone(settled),prior={...state.resources};
 if(a.seatRevision!==round.revision)throw new HttpsError('aborted','SEAT_REVISION_CONFLICT');
 const writes:{ref:DocumentReference;value:DocumentData}[]=[];let view:object;
 if(support){const next=supportSeat(state,m,round,ticket,allianceIdentity(uid),currentRealm(),now);
  writes.push({ref,value:next.round},{ref:ticketRef,value:next.ticket});view={type:a.type,region,week,units:next.ticket.units};
 }else{const next=claimSeat(state,m,round,ticket,allianceIdentity(uid),currentRealm(),now);
  grantGift(state,{resources:next.reward,items:{}});state.regionalSeatHonors=Math.min(SEAT_RULES.honorCap,(state.regionalSeatHonors??0)+1);writes.push({ref:ticketRef,value:next.ticket});view={type:a.type,region,week,reward:next.reward};
 }
 state.revision=rev+1;recordTreasury(state,prior,id,a.type,'seat:'+region+':'+week,now);assertPlayerIntegrity(state);
 return {state,writes,view};
}
export const getRegionalSeat=playerCall('getRegionalSeat',async request=>{
 const uid=guard(request.auth),data=object(request.data,['region','awardWeek']);if(!validProvince(data.region))throw new HttpsError('invalid-argument','INVALID_REGION');const region=data.region;
 try{return await scopedTransaction(uid,async tx=>{
  const now=Date.now(),week=seatWeek(now),doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new GameError('SYNC_REQUIRED');
  const old=readPlayer(doc,now),s=settle(old,now);if(!s.home)throw new GameError('JOIN_WORLD_REQUIRED');
  const awardWeek=data.awardWeek===null?week-1:data.awardWeek;
  if(typeof awardWeek!=='number'||!Number.isSafeInteger(awardWeek)||awardWeek<1||awardWeek>=week)throw new HttpsError('invalid-argument','INVALID_SEAT_WEEK');
  const [r,p,t,pt,m]=await Promise.all([tx.get(seatRef(region,week)),tx.get(seatRef(region,week-1)),tx.get(seatTicketRef(uid,week)),tx.get(seatTicketRef(uid,awardWeek)),seatMembership(tx,uid)]);
  const archive=awardWeek===week-1?p:await tx.get(seatRef(region,awardWeek));
  const previous=checkSeat(p.data(),region,week-1),winner=steward(previous);
  let activeSteward=false;
  if(winner){const g=await tx.get(allianceRef(winner.tag));if(!g.exists)throw Error('SEAT_INTEGRITY');const guild=checkGuild(g.data() as Guild,winner.tag);
   if(!guild.closed)activeSteward=seatLandEligible(await verifiedSeatLand(tx,winner.tag),region);
  }
  const view=seatView(s,m,checkSeat(r.data(),region,week),previous,checkSeat(archive.data(),region,awardWeek),checkSeatTicket(t.data(),week),checkSeatTicket(pt.data(),awardWeek),allianceIdentity(uid),currentRealm(),now);
  const [fundDoc,archiveFundDoc]=await Promise.all([tx.get(seatFundRef(region,week)),tx.get(seatFundRef(region,awardWeek))]);
  const fund=checkFund(fundDoc.data(),region,week),oldFund=checkFund(archiveFundDoc.data(),region,awardWeek);
  return {realm:currentRealm(),serverTimeMs:now,playerRevision:old.revision,honors:s.regionalSeatHonors??0,...view,steward:activeSteward?view.steward:null,pastWinner:winner,
   fund:fundView(s,m,fund,activeSteward?winner!.tag:null,region,week,allianceIdentity(uid),now),archiveFund:fundView(s,m,oldFund,null,region,awardWeek,allianceIdentity(uid),now)};
 });}catch(e){return rethrow(e);}
});

function seatFundRef(region:number,week:number){return realmRef().collection('regionalSeatFunds').doc(region+'_'+week);}
async function planFundAction(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 const region=a.region as number,week=a.week as number,type=a.type as typeof FUND_ACTIONS[number],active=seatWeek(now);
 if(type==='CLOSE_SEAT_FUND'?week>=active:week!==active)throw Error('SEAT_FUND_TERM_CHANGED');
 const ref=seatFundRef(region,week),d=await tx.get(ref),f=checkFund(d.data(),region,week);
 if(a.seatRevision!==(f?.revision??0))throw new HttpsError('aborted','SEAT_FUND_REVISION_CONFLICT');
 let m:SeatMembership=null,winner:string|null=null;
 if(type==='OPEN_SEAT_FUND'){
  const [p,member]=await Promise.all([tx.get(seatRef(region,week-1)),seatMembership(tx,uid)]);
  winner=steward(checkSeat(p.data(),region,week-1))?.tag??null;m=member;
 }
 const state=structuredClone(settled),prior={...state.resources};
 const result=transitionFund(state,m,f,winner,region,week,allianceIdentity(uid),now,type);
 if(result.grant)grantGift(state,{resources:result.grant,items:{}});
 state.revision=rev+1;recordTreasury(state,prior,id,type,'seat-fund:'+region+':'+week,now);assertPlayerIntegrity(state);
 return {state,writes:[{ref,value:result.fund}],view:{type,region,week,grant:result.grant}};
}

function contestRef(p:Point){return realmRef().collection('landContests').doc(tileKey(p.x,p.y));}
function contestHistoryRef(p:Point){return realmRef().collection('landContestHistory').doc(tileKey(p.x,p.y));}
function contestLockRef(tag:string){return allianceRef(tag).collection('territory').doc('contestLock');}
async function readContestLock(tx:Transaction,tag:string){return checkLock((await tx.get(contestLockRef(tag))).data(),tag);}
// A registered contributor cannot be transferred to a rival roster during the scoring period.
// Noncontributors are unaffected; expiry releases membership even before title settlement.
async function assertSiegeMembershipMutable(tx:Transaction,tag:string,id:string,now:number,close:boolean){
 const w=palaceWindow(now,10);if(w.phase!=='OPEN')return;
 const r=readSiege((await tx.get(siegeRef(w.weekId))).data(),w.weekId);
 if(close?Object.values(r.entries).some(e=>e.tag===tag):r.entries[id]?.tag===tag)throw Error('PALACE_SIEGE_MEMBER_RESERVED');
}
async function assertContestMembershipMutable(tx:Transaction,tag:string,id:string,now:number){
 const lock=await readContestLock(tx,tag);if(!lock)return;
 const contest=checkContest((await tx.get(contestRef(lock))).data(),lock);
 if(!contest||contest.resolvedAtMs!==null)throw Error('CONTEST_LOCK_INTEGRITY');
 lockMatches(lock,contest,lock.side);
 const entry=contest.entries[id];
 if(entry&&entry.side===lock.side&&now<contest.endsAtMs)throw Error('CONTEST_MEMBER_RESERVED');
}

function contestIndexRef(cx:number,cy:number){return realmRef().collection('chunks').doc(chunkKey(cx,cy)).collection('land').doc('contests');}
async function readContestIndex(tx:Transaction,cx:number,cy:number){const ref=contestIndexRef(cx,cy),doc=await tx.get(ref);return {ref,board:checkContestIndex(doc.data(),cx,cy)};}
async function readContestGuild(tx:Transaction,tag:string){
 const d=await tx.get(allianceRef(tag));if(!d.exists||checkGuild(d.data() as Guild,tag).closed)throw Error('CONTEST_GUILD_INTEGRITY');
 return verifiedSeatLand(tx,tag);
}
async function activeContestContext(tx:Transaction,c:Contest,plot:Plot|null){
 const [challenger,holder,aLock,bLock]=await Promise.all([readContestGuild(tx,c.challenger),readContestGuild(tx,c.holder),readContestLock(tx,c.challenger),readContestLock(tx,c.holder)]);
 lockMatches(aLock,c,'CHALLENGER');lockMatches(bLock,c,'HOLDER');
 if(challenger.revision!==c.challengerRevision||holder.revision!==c.holderRevision||holder.level!==c.holderFlagLevel||(plot?.development??0)!==c.holderDevelopment||topology(challenger,holder,c,plot).length)throw Error('CONTEST_LAND_INTEGRITY');
 return {challenger,holder};
}
async function planContestAction(tx:Transaction,uid:string,settled:State,a:Action,id:string,now:number,rev:number){
 const p={x:a.x as number,y:a.y as number},state=structuredClone(settled),prior={...settled.resources},key=tileKey(p.x,p.y),actor=allianceIdentity(uid);
 const cx=Math.floor(p.x/32),cy=Math.floor(p.y/32),ref=contestRef(p);
 const [ctx,doc,index]=await Promise.all([fieldTile(tx,uid,state,p,now),tx.get(ref),readContestIndex(tx,cx,cy)]);
 const old=checkContest(doc.data(),p);
 if(a.contestRevision!==(old?.revision??0)||a.landRevision!==ctx.land.board.revision)throw new HttpsError('aborted','CONTEST_REVISION_CONFLICT');
 const writes:{ref:DocumentReference;value:DocumentData|null}[]=[];let next:Contest;
 if(a.type==='OPEN_LAND_CONTEST'){
  if(!ctx.member||!ctx.plot||!ctx.own||ctx.plot.tag===ctx.member.tag)throw Error('CONTEST_RIVAL_REQUIRED');
  if(pactLive((await readPactPair(tx,ctx.member.tag,ctx.plot.tag,now)).pact,now))throw Error('CONTEST_PACT_ACTIVE');
  const [challenger,holder,challengerLock,holderLock]=await Promise.all([readContestGuild(tx,ctx.member.tag),readContestGuild(tx,ctx.plot.tag),readContestLock(tx,ctx.member.tag),readContestLock(tx,ctx.plot.tag)]);
  const identity=createHash('sha256').update('land-contest:'+currentRealm()+':'+uid+':'+id).digest('hex');
  next=openContest(state,ctx.member.member.role,challenger,holder,p,ctx.plot,old,challengerLock,holderLock,now,a.slot as number,actor,identity);
  writes.push({ref:contestLockRef(next.challenger),value:lockFor(next,'CHALLENGER')},{ref:contestLockRef(next.holder),value:lockFor(next,'HOLDER')},{ref:index.ref,value:indexTransition(index.board,next,true)});
 }else{
  if(!old||old.resolvedAtMs!==null)throw Error('CONTEST_NOT_OPEN');
  const {challenger,holder}=await activeContestContext(tx,old,ctx.plot);
  const mark=index.board.items[key];if(!mark||mark.id!==old.id||mark.challenger!==old.challenger||mark.holder!==old.holder||mark.endsAtMs!==old.endsAtMs)throw Error('CONTEST_INDEX_INTEGRITY');
  if(a.type==='JOIN_LAND_CONTEST')next=joinContest(state,old,ctx.member?.tag??null,actor,a.slot as number,now);
  else{
   const settlement=await contestSettlementWrites(tx,old,challenger,holder,ctx.land,index,now);
   next=settlement.contest;writes.push(...settlement.writes);
  }
 }
 writes.push({ref,value:next});
 if(a.type==='OPEN_LAND_CONTEST')writes.push(worldDeadlineWrite(worldDeadline(currentRealm(),'CONTEST',p,next.id,null,next.endsAtMs)));
 if(a.type==='OPEN_LAND_CONTEST'||a.type==='JOIN_LAND_CONTEST')writes.push(worldDeadlineWrite(worldDeadline(currentRealm(),'DUTY',p,next.id,uid,next.endsAtMs)));
 state.revision=rev+1;recordTreasury(state,prior,id,a.type,key,now);assertPlayerIntegrity(state);
 return {state,writes,view:{type:a.type,contest:contestView(next,now,actor),duty:state.landDuty??null}};
}

async function contestSettlementWrites(tx:Transaction,old:Contest,challenger:ReturnType<typeof checkAllianceLand>,holder:ReturnType<typeof checkAllianceLand>,land:Awaited<ReturnType<typeof readLand>>,index:Awaited<ReturnType<typeof readContestIndex>>,now:number){
 if(now<old.endsAtMs)throw Error('CONTEST_NOT_READY');
 const mark=index.board.items[tileKey(old.x,old.y)];
 if(!mark||mark.id!==old.id||mark.challenger!==old.challenger||mark.holder!==old.holder||mark.endsAtMs!==old.endsAtMs)throw Error('CONTEST_INDEX_INTEGRITY');
 const result=resolveContest(old,challenger,holder,land.board,old.endsAtMs),next=result.contest;
 const archive=realmRef().collection('landContestArchive').doc(next.id),historyRef=contestHistoryRef(old);
 const [archiveDoc,historyDoc]=await Promise.all([tx.get(archive),tx.get(historyRef)]);
 if(archiveDoc.exists)throw Error('CONTEST_ARCHIVE_INTEGRITY');
 const writes:MarchWrite[]=[{ref:historyRef,value:appendContestHistory(checkContestHistory(historyDoc.data()),next)},{ref:archive,value:next},{ref:contestLockRef(next.challenger),value:null},{ref:contestLockRef(next.holder),value:null},{ref:index.ref,value:indexTransition(index.board,next,false)},{ref:worldDeadlineRef(worldDeadlineKey(currentRealm(),'CONTEST',old,old.id,null)),value:null}];
 if(result.changed)writes.push({ref:land.ref,value:result.board},{ref:allianceLandRef(next.challenger),value:result.challenger},{ref:allianceLandRef(next.holder),value:result.holder});
 return {contest:next,writes};
}

// Inter-alliance agreements are canonical per kingdom and always bilateral.
function pactRef(a:string,b:string){return realmRef().collection('diplomacyPacts').doc(pactKey(a,b));}
function diplomacyIndexRef(tag:string){return allianceRef(tag).collection('diplomacy').doc('partners');}
async function readDiplomacyIndex(tx:Transaction,tag:string){return checkDiplomacy((await tx.get(diplomacyIndexRef(tag))).data(),tag);}
async function readPactPair(tx:Transaction,a:string,b:string,now:number){
 const [doc,own,other]=await Promise.all([tx.get(pactRef(a,b)),readDiplomacyIndex(tx,a),readDiplomacyIndex(tx,b)]);
 const pact=checkPact(doc.data(),a,b);validatePairIndex(pact,own,other,now);return {pact,own,other};
}
async function diplomacyContext(tx:Transaction,uid:string,state:State,partner:string,now:number){
 const member=await charterMembership(tx,uid);if(!member||member.tag===partner)throw Error('DIPLOMACY_INVALID_PARTNER');
 const tag=member.tag;
 const [pair,remote,aLock,bLock,ownLand,otherLand]=await Promise.all([
  readPactPair(tx,tag,partner,now),tx.get(allianceRef(partner)),readContestLock(tx,tag),readContestLock(tx,partner),
  verifiedSeatLand(tx,tag),verifiedSeatLand(tx,partner)]);
 const other=remote.exists?checkGuild(remote.data() as Guild,partner):null;
 // If both locks refer to the same contest, acceptance cannot cancel or override it.
 if(aLock&&bLock&&aLock.id===bLock.id&&(aLock.x!==bLock.x||aLock.y!==bLock.y||aLock.side===bLock.side))throw Error('CONTEST_LOCK_INTEGRITY');
 const contest=!!aLock&&!!bLock&&aLock.id===bLock.id;
 const ctx:DiplomacyContext={tag,role:member.member.role,castle:state.buildings.CASTLE,hasHome:!!state.home,ownMembers:member.guild.members.length,otherMembers:other?.members.length??0,ownFlag:!!ownLand.flag,otherFlag:!!otherLand.flag,rivalExists:!!other&&!other.closed,contest};
 return {...pair,ctx};
}
export const getAllianceDiplomacy=playerCall('getAllianceDiplomacy',async request=>{
 const uid=guard(request.auth),data=object(request.data,['partner']);
 if(data.partner!==null&&!validTag(data.partner))throw new HttpsError('invalid-argument','DIPLOMACY_INVALID_PARTNER');
 try{return await scopedTransaction(uid,async tx=>{
  const now=Date.now(),doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw new GameError('SYNC_REQUIRED');
  const player=readPlayer(doc,now),member=await charterMembership(tx,uid);
  if(!member)return {realm:currentRealm(),serverTimeMs:now,playerRevision:player.revision,membership:null,role:null,counts:null,relations:[],selected:null};
  const board=await readDiplomacyIndex(tx,member.tag);
  const relations=await Promise.all(Object.keys(board.partners).sort().map(async partner=>{
   const {pact}=await readPactPair(tx,member.tag,partner,now);if(!pact)throw Error('DIPLOMACY_INDEX_INTEGRITY');return viewPact(pact,member.tag,now);
  }));
  let selected=null;
  if(data.partner!==null){const partner=data.partner as string,c=await diplomacyContext(tx,uid,player,partner,now);
   selected={partner,revision:c.pact?.revision??0,pact:viewPact(c.pact,member.tag,now),options:diplomacyOptions(c.ctx,c.pact,c.own,c.other,now)};
  }
  return {realm:currentRealm(),serverTimeMs:now,playerRevision:player.revision,membership:member.tag,role:member.member.role,counts:diplomacyCounts(board,now),relations,selected};
 });}catch(e){return rethrow(e);}
});
export const diplomacyAction=playerCall('diplomacyAction',async request=>{
 const uid=guard(request.auth),data=object(request.data,['operationId','command']),op=data.operationId;
 if(typeof op!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(op)||/^__.*__$/.test(op))throw new HttpsError('invalid-argument','INVALID_INPUT');
 let cmd:ReturnType<typeof parseDiplomacy>;try{cmd=parseDiplomacy(data.command);}catch{throw new HttpsError('invalid-argument','DIPLOMACY_INVALID_COMMAND');}
 try{return await scopedTransaction(uid,async tx=>{
  const now=Date.now(),ref=stateRef(uid),receipt=ref.collection('diplomacyOperations').doc(op),[doc,record]=await Promise.all([readPlayerDoc(tx,ref),tx.get(receipt)]),key=JSON.stringify(cmd);
  if(requiresSync(doc))throw new GameError('SYNC_REQUIRED');const player=readPlayer(doc,now);
  if(record.exists){
   const prior=record.data()!;if(prior.key!==key||prior.realm!==currentRealm())throw new HttpsError('already-exists','OPERATION_ID_REUSED');
   if(!validTag(prior.tag)||!Number.isSafeInteger(prior.revision)||prior.revision<1)throw Error('DIPLOMACY_RECEIPT_INTEGRITY');
   return {tag:prior.tag,partner:cmd.partner,acceptedRevision:prior.revision,replayed:true};
  }
  const c=await diplomacyContext(tx,uid,player,cmd.partner,now);
  const next=transitionDiplomacy(c.ctx,c.pact,c.own,c.other,cmd,now);
  tx.set(pactRef(c.own.tag,c.other.tag),next.pact);tx.set(diplomacyIndexRef(c.own.tag),next.a);tx.set(diplomacyIndexRef(c.other.tag),next.b);
  tx.create(receipt,{key,realm:currentRealm(),tag:c.own.tag,revision:next.pact.revision,atMs:now});
  return {tag:c.own.tag,partner:cmd.partner,acceptedRevision:next.pact.revision,replayed:false};
 });}catch(e){if(e instanceof Error&&e.message==='DIPLOMACY_REVISION_CONFLICT')throw new HttpsError('aborted',e.message);return rethrow(e);}
});

// Private coordinate ownership deliberately remains separate from the public map cell schema.
function cityOwnerRef(p:Point,realm=currentRealm()){return realmDoc(realm).collection('cityOwners').doc(tileKey(p.x,p.y));}
function readCityOwner(d:DocumentSnapshot){const raw=d.data();if(!d.exists||!exactFields(raw,['uid'])||typeof raw?.uid!=='string'||!raw.uid)return (()=>{throw Error('MARCH_OWNER_INTEGRITY');})();return raw.uid as string;}
async function registerCityPlan(tx:Transaction,uid:string,state:State){
 if(!state.home)return null;
 const h=state.home,ref=cityOwnerRef(h),owner=await tx.get(ref);
 if(owner.exists){if(readCityOwner(owner)!==uid)throw Error('MARCH_OWNER_INTEGRITY');return null;}
 const cell=await tx.get(cityCell(h));
 // Old isolated fixtures may have no map cell; do not invent an owner for nonexistent land.
 if(!cell.exists)return null;checkHomeCell(h,cell.data());
 return ref;
}
function marchToken(uid:string,p:Point){return createHash('sha256').update('city-target:'+currentRealm()+':'+uid+':'+tileKey(p.x,p.y)).digest('hex');}
async function cityTarget(tx:Transaction,uid:string,source:State,p:Point,now:number){
 const [cell,owner]=await Promise.all([tx.get(cityCell(p)),tx.get(cityOwnerRef(p))]);
 if(!cell.exists||!owner.exists)return null;checkHomeCell({...p,realm:currentRealm()},cell.data());
 const targetUid=readCityOwner(owner);if(targetUid===uid)return null;
 const doc=await readPlayerDoc(tx,stateRef(targetUid));if(requiresSync(doc))return null;
 const old=readPlayer(doc,now);if(!old.home||old.home.x!==p.x||old.home.y!==p.y)throw Error('MARCH_OWNER_INTEGRITY');
 // Project due training/healing and completed returns before booking the garrison.
 const state=structuredClone(settle(old,now)),a=await charterMembership(tx,uid),b=await charterMembership(tx,targetUid);
 const blocked=!!a&&!!b&&(a.tag===b.tag||pactLive((await readPactPair(tx,a.tag,b.tag,now)).pact,now));
 return {uid:targetUid,state,token:marchToken(targetUid,p),tag:b?.tag??null,protected:blocked};
}
function marchRef(id:string){return realmRef().collection('cityMarches').doc(id);}
type MarchWrite={ref:DocumentReference;value:DocumentData|null};
function commitMarchWrite(tx:Transaction,w:MarchWrite){
 // Any definitive city march revision supersedes an older delayed work record.
 if(w.ref.path.split('/').length===4&&w.ref.path.split('/')[0]===realmCollection()&&w.ref.path.split('/')[2]==='cityMarchDeadlines')tx.delete(cityDeadlineRetryRef(w.ref.path.split('/').at(-1)!));
 if(w.value===null)tx.delete(w.ref);
 else if(w.ref.path.split('/').length===2&&w.ref.path.split('/')[0]===playerCollection())writePlayer(tx,w.ref,w.value as State);
 else tx.set(w.ref,w.value);
}
function deadlineRef(id:string){return realmRef().collection('cityMarchDeadlines').doc(id);}
function cityDeadlineRetryRef(id:string){return realmRef().collection('cityMarchDeadlineRetries').doc(id);}
function deadlineWrite(r:MarchRecord,now:number):MarchWrite{const t=marchDeadline(r);return {ref:deadlineRef(r.id),value:t.phase==='RETURN'&&t.dueAtMs<=now?null:t};}

async function marchPair(tx:Transaction,uid:string,state:State,now:number,id:string){
 const t=cityDuty(state,id);if(!t||t.returnAtMs!==null)throw Error('MARCH_NO_ACTIVE');
 const ref=marchRef(t.id),doc=await tx.get(ref),r=checkMarchRecord(doc.data(),t.id);
 if(r.realm!==currentRealm()||uid!==(t.role==='ATTACKER'?r.attackerUid:r.defenderUid))throw Error('MARCH_PAIR_INTEGRITY');
 const otherUid=t.role==='ATTACKER'?r.defenderUid:r.attackerUid,remote=await readPlayerDoc(tx,stateRef(otherUid));
 if(requiresSync(remote))throw Error('MARCH_PAIR_INTEGRITY');
 const other=structuredClone(readPlayer(remote,now));
 const a=t.role==='ATTACKER'?state:other,b=t.role==='ATTACKER'?other:state;
 verifyMarchPair(r,a,b);
 const [ac,bc,ao,bo]=await Promise.all([tx.get(cityCell(r.from)),tx.get(cityCell(r.to)),tx.get(cityOwnerRef(r.from)),tx.get(cityOwnerRef(r.to))]);
 checkHomeCell(a.home!,ac.data());checkHomeCell(b.home!,bc.data());
 if(readCityOwner(ao)!==r.attackerUid||readCityOwner(bo)!==r.defenderUid)throw Error('MARCH_OWNER_INTEGRITY');
 return {ref,r,otherUid,other,a,b};
}
// Private reserve records, separate from public map cells and bounded alliance index.
function supportRef(id:string){return realmRef().collection('reinforcements').doc(id);}
function supportIndexRef(tag:string){return realmRef().collection('reinforcementIndexes').doc(tag);}
function supportReturnRef(id:string){return realmRef().collection('reinforcementReturns').doc(id);}
function supportReturnWrite(r:SupportRecord,source:State):MarchWrite{
 const t=r.duty,station=t.returnAtMs===null&&t.kind==='STANDING',dueAtMs=station?t.stationUntilMs!:t.returnAtMs;
 return {ref:supportReturnRef(t.id),value:source.supportDuty?.id===t.id&&dueAtMs!==null?{id:t.id,realm:t.realm,uid:r.senderUid,dueAtMs,runAtMs:dueAtMs,attempts:0,...(station?{phase:'STATION'}:{})}:null};
}
async function supportMembership(tx:Transaction,r:SupportRecord){
 const [a,b]=await Promise.all([charterMembership(tx,r.senderUid),charterMembership(tx,r.hostUid)]);
 if(!a||!b||a.tag!==r.duty.tag||b.tag!==r.duty.tag||allianceIdentity(r.senderUid)!==r.senderIdentity||allianceIdentity(r.hostUid)!==r.hostIdentity||membershipEpoch(a.member)!==r.senderEpoch||membershipEpoch(b.member)!==r.hostEpoch)throw Error('SUPPORT_MEMBERSHIP_CHANGED');
}
function requireSupportIndex(r:SupportRecord,idx:ReturnType<typeof checkSupportIndex>){
 const x=idx[r.duty.id];if(!x||x.sender!==r.senderIdentity||x.host!==r.hostIdentity)throw Error('SUPPORT_INDEX_INTEGRITY');
}
async function supportPlayer(tx:Transaction,uid:string,now:number){
 const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw Error('SUPPORT_PAIR_INTEGRITY');
 return structuredClone(readPlayer(doc,now));
}
async function readSupport(tx:Transaction,id:string){return checkSupportRecord((await tx.get(supportRef(id))).data(),id,currentRealm());}
async function planSupportAction(tx:Transaction,uid:string,initial:State,a:Action,op:string,now:number,revision:number,preview=false){
 const state=structuredClone(initial),writes:MarchWrite[]=[],prior={...state.resources};let view:object;
 if(a.type==='SEND_REINFORCEMENT'||a.type==='STATION_REINFORCEMENT'){
  const standing=a.type==='STATION_REINFORCEMENT';
  const p={x:a.x as number,y:a.y as number},target=await cityTarget(tx,uid,state,p,now);
  const own=await charterMembership(tx,uid);if(!own||!target||target.tag!==own.tag)throw Error('SUPPORT_ALLIANCE_REQUIRED');
  if(a.targetToken!==target.token)throw Error('MARCH_TARGET_CHANGED');
  const host=await charterMembership(tx,target.uid);if(!host||host.tag!==own.tag)throw Error('SUPPORT_ALLIANCE_REQUIRED');
  await verifyRallyHome(tx,uid,state);await verifyRallyHome(tx,target.uid,target.state);
  const id=createHash('sha256').update((preview?'support-preview:':'support:')+currentRealm()+':'+uid+':'+op).digest('hex'),idxRef=supportIndexRef(own.tag),idx=checkSupportIndex((await tx.get(idxRef)).data());
  if(!preview&&(await tx.get(supportRef(id))).exists)throw Error('SUPPORT_RECORD_INTEGRITY');
  if(Object.values(idx).some(x=>x.sender===allianceIdentity(uid)||x.host===allianceIdentity(uid)||x.sender===allianceIdentity(target.uid)))throw Error('SUPPORT_BUSY');
  const r=dispatchSupport(state,target.state,{senderUid:uid,hostUid:target.uid,senderIdentity:allianceIdentity(uid),hostIdentity:allianceIdentity(target.uid),senderEpoch:membershipEpoch(own.member),hostEpoch:membershipEpoch(host.member)},id,own.tag,a.slot as number,now,standing);
  idx[id]={sender:r.senderIdentity,host:r.hostIdentity};checkSupportIndex(idx);checkSupportRecord(r,id,currentRealm());target.state.revision++;assertPlayerIntegrity(target.state);
  writes.push({ref:supportRef(id),value:r},{ref:idxRef,value:idx},{ref:stateRef(target.uid),value:target.state});if(standing)writes.push(supportReturnWrite(r,state));
  recordTreasury(state,prior,op,a.type,id,Math.max(now,state.production.atMs));view={type:a.type,reinforcement:state.supportDuty};
 }else{
  const id=a.reinforcementId as string,r=await readSupport(tx,id),t=r.duty;
  if(a.type==='BOOST_REINFORCEMENT'&&a.phase==='RETURN'){
   if(r.senderUid!==uid)throw Error('SUPPORT_PERMISSION');
   await verifyRallyHome(tx,uid,state);
   const boost=boostSupportReturn(r,state,a.item,now);checkSupportRecord(r,id,currentRealm());
   writes.push({ref:supportRef(id),value:r},supportReturnWrite(r,state));view={type:a.type,boost,reinforcement:state.supportDuty};
  }else{
   const dismiss=a.type==='DISMISS_REINFORCEMENT';
   if(uid!==(dismiss?r.hostUid:r.senderUid)||t.returnAtMs!==null||a.type==='BOOST_REINFORCEMENT'&&a.phase!=='OUTBOUND')throw Error('SUPPORT_PERMISSION');
   const otherUid=dismiss?r.senderUid:r.hostUid,other=await supportPlayer(tx,otherUid,now),source=dismiss?other:state,host=dismiss?state:other;
   await supportMembership(tx,r);await verifyRallyHome(tx,r.senderUid,source);await verifyRallyHome(tx,r.hostUid,host);
   verifySupportPair(r,source,host);const threat=threatened(host);
   if(t.kind==='STANDING'&&now>=t.stationUntilMs!)throw Error('SUPPORT_SYNC_REQUIRED');
   if(threat&&now>=threat.endsAtMs)throw Error('SUPPORT_NO_THREAT');
   const ref=supportIndexRef(t.tag),idx=checkSupportIndex((await tx.get(ref)).data());requireSupportIndex(r,idx);
   if(a.type==='EXTEND_REINFORCEMENT'){
    const extension=extendStation(r,source,host,now);recordTreasury(state,prior,op,a.type,id,Math.max(now,state.production.atMs));writes.push(supportReturnWrite(r,source));view={type:a.type,extension,reinforcement:source.supportDuty};
   }else if(a.type==='BOOST_REINFORCEMENT'){
    const boost=boostSupportOutbound(r,source,host,a.item,now);view={type:a.type,boost,reinforcement:source.supportDuty};
   }else{
    if(a.type!=='RECALL_REINFORCEMENT'&&!dismiss)throw Error('SUPPORT_PERMISSION');
    beginSupportReturn(r,source,host,now,dismiss?'DISMISSED':'RECALLED',now);delete idx[id];
    writes.push({ref,value:idx},supportReturnWrite(r,source));view={type:a.type,reinforcement:r.duty};
   }
   other.revision++;assertPlayerIntegrity(other);checkSupportRecord(r,id,currentRealm());writes.push({ref:supportRef(id),value:r},{ref:stateRef(otherUid),value:other});
  }
 }
 state.revision=revision+1;assertPlayerIntegrity(state);return {state,writes,view,other:null};
}
// Load all attached corps first. Settlement may not use any unverified client value.
async function closeDefensiveSupports(tx:Transaction,hostUid:string,host:State,battleId:string,kind:BattleKind,at:number,now:number,attack:number,baseDefense:number,recall:boolean,override?:{uid:string,state:State},sides?:{attackers:Side[];defender:Side}){
 const links=supportLinks(host);
 if(!links.length)return {score:0,writes:[] as MarchWrite[],match:!recall&&sides?resolveMatch(sides.attackers,[sides.defender]):undefined};
 const entries:{r:SupportRecord,source:State}[]=[];
 for(const l of links){
  const r=await readSupport(tx,l.id);
  if(r.hostUid!==hostUid||r.duty.kind!=='STANDING'&&(r.duty.battleId!==battleId||r.duty.kind!==kind))throw Error('SUPPORT_PAIR_INTEGRITY');
  const source=override?.uid===r.senderUid?override.state:await supportPlayer(tx,r.senderUid,now);
  await supportMembership(tx,r);await verifyRallyHome(tx,r.senderUid,source);verifySupportPair(r,source,host);
  entries.push({r,source});
 }
 const tag=entries[0].r.duty.tag,idxRef=supportIndexRef(tag),idx=checkSupportIndex((await tx.get(idxRef)).data());
 if(entries.some(x=>x.r.duty.tag!==tag))throw Error('SUPPORT_INDEX_INTEGRITY');
 const arrived=entries.filter(({r})=>supportEligibleAt(r.duty,at));
 const score=recall?0:arrived.reduce((n,{r})=>n+r.duty.score,0),match=!recall&&sides?resolveMatch(sides.attackers,[sides.defender,...arrived.map(({r})=>({score:r.duty.score,profile:r.duty.profile}))]):undefined;
 const win=match?!match.attackerWon:attack<=baseDefense+score,writes:MarchWrite[]=[];
 for(const {r,source} of entries){
  requireSupportIndex(r,idx);const standing=r.duty.kind==='STANDING',expired=standing&&r.duty.stationUntilMs!<=at;
  if(standing&&!expired&&(recall||r.duty.arriveAtMs>at))continue;
  const outcome:SupportOutcome=expired?'EXPIRED':recall?'CANCELLED':r.duty.arriveAtMs>at?'LATE':win?'VICTORY':'DEFEAT',combat=['VICTORY','DEFEAT'].includes(outcome);
  beginSupportReturn(r,source,host,expired?r.duty.stationUntilMs!:at,outcome,now,combat?match:undefined,standing&&combat?{kind,battleId}:undefined);delete idx[r.duty.id];source.revision++;assertPlayerIntegrity(source);checkSupportRecord(r,r.duty.id,currentRealm());
  writes.push({ref:supportRef(r.duty.id),value:r},supportReturnWrite(r,source));if(override?.uid!==r.senderUid)writes.push({ref:stateRef(r.senderUid),value:source});
 }
 if(writes.length)writes.push({ref:idxRef,value:idx});return {score,writes,match};
}
async function automaticSupportDefensePlan(tx:Transaction,uid:string,source:State,now:number):Promise<MarchWrite[]|null>{
 const t=source.supportDuty;if(!t||t.returnAtMs!==null)return null;
 const r=await readSupport(tx,t.id);if(r.senderUid!==uid)throw Error('SUPPORT_PAIR_INTEGRITY');
 const host=await supportPlayer(tx,r.hostUid,now);verifySupportPair(r,source,host);
 const threat=threatened(host),expired=t.kind==='STANDING'&&t.stationUntilMs!<=now;
 if(expired&&(!threat||threat.endsAtMs>=t.stationUntilMs!)){
  await supportMembership(tx,r);await verifyRallyHome(tx,r.senderUid,source);await verifyRallyHome(tx,r.hostUid,host);
  const ref=supportIndexRef(t.tag),idx=checkSupportIndex((await tx.get(ref)).data());requireSupportIndex(r,idx);
  beginSupportReturn(r,source,host,t.stationUntilMs!,'EXPIRED',now);delete idx[t.id];source.revision++;host.revision++;
  assertPlayerIntegrity(source);assertPlayerIntegrity(host);checkSupportRecord(r,t.id,currentRealm());
  return [{ref:stateRef(r.hostUid),value:host},{ref:supportRef(t.id),value:r},{ref,value:idx},supportReturnWrite(r,source)];
 }
 if(!threat||threat.endsAtMs>now)return null;
 const plan=threat.kind==='CITY'?await automaticMarchPlan(tx,r.hostUid,host,now,threat.id,{uid,state:source}):await automaticRallyPlan(tx,r.hostUid,host,now,{uid,state:source});
 if(!plan)throw Error('SUPPORT_PAIR_INTEGRITY');return [{ref:stateRef(r.hostUid),value:plan.state},...plan.writes];
}
async function automaticMarchPlan(tx:Transaction,uid:string,initial:State,now:number,onlyId?:string,override?:{uid:string,state:State}){
 const due=dueMarches(initial,now).filter(t=>onlyId===undefined||t.id===onlyId);if(!due.length)return null;
 const state=structuredClone(initial),writes:MarchWrite[]=[],remotes=new Set<string>();
 for(const t of due){
  const pair=await marchPair(tx,uid,state,now,t.id);
  // Reciprocal simultaneous battles and duplicate city targets are not permitted by launch.
  if(remotes.has(pair.otherUid))throw Error('MARCH_PAIR_INTEGRITY');remotes.add(pair.otherUid);
  if(supportLinks(pair.b).length&&writes.length)break;
  const x=cityDuty(pair.a,t.id)!,y=cityDuty(pair.b,t.id)!,support=await closeDefensiveSupports(tx,pair.r.defenderUid,pair.b,t.id,'CITY',t.arriveAtMs,now,x.score,y.score,false,override,{attackers:[{score:x.score,profile:x.profile}],defender:{score:y.score,profile:y.profile}});
  finishMarch(pair.a,pair.b,now,false,t.id,support.score,support.match);pair.other.revision++;assertPlayerIntegrity(pair.other);
  writes.push(...support.writes);
  const closed:MarchRecord={...pair.r,resolution:'BATTLE',closedAtMs:t.arriveAtMs};writes.push({ref:pair.ref,value:closed},{ref:stateRef(pair.otherUid),value:pair.other},deadlineWrite(closed,now));
  if(support.writes.length)break;
 }
 state.revision++;assertPlayerIntegrity(state);return {state,writes};
}
async function planCityMarch(tx:Transaction,uid:string,initial:State,a:Action,op:string,now:number,revision:number,preview=false){
 const state=structuredClone(initial),writes:MarchWrite[]=[];let view:object,other:{uid:string,state:State}|null=null;
 if(a.type==='SET_GARRISON_PLAN'){
  const comparison=setGarrisonPlan(state,a.slot as number,a.hero as number,a.units as Record<string,number>,now);
  view={type:a.type,garrisonComparison:comparison,standing:garrisonView(state,now)};
 }else if(a.type==='STATION_CITY_GARRISON'){
  stationGarrison(state,a.slot as number,now);view={type:a.type,standing:garrisonView(state,now)};
 }else if(a.type==='REPLENISH_CITY_GARRISON'){
  const added=replenishGarrison(state);view={type:a.type,added,standing:garrisonView(state,now)};
 }else if(a.type==='RELEASE_CITY_GARRISON'){
  releaseGarrison(state);view={type:a.type,standing:garrisonView(state,now)};
 }else if(a.type==='SET_CITY_GARRISON'){
  if(state.standingGarrison)throw Error('GARRISON_ALREADY_STATIONED');
  if(!state.home||state.buildings.CASTLE<8)throw Error('MARCH_CASTLE_REQUIRED');
  if(state.cityMarch||state.rallyDuty)throw Error('MARCH_PARTY_BUSY');
  state.cityGarrison=a.slot as number;view={type:a.type,garrison:state.cityGarrison};
 }else if(a.type==='START_CITY_MARCH'){
  if(!state.home)throw Error('MARCH_TARGET_UNAVAILABLE');
  const [ownCell,ownOwner]=await Promise.all([tx.get(cityCell(state.home)),tx.get(cityOwnerRef(state.home))]);checkHomeCell(state.home,ownCell.data());
  if(readCityOwner(ownOwner)!==uid)throw Error('MARCH_OWNER_INTEGRITY');
  const p={x:a.x as number,y:a.y as number},target=await cityTarget(tx,uid,state,p,now);
  if(!target)throw Error('MARCH_TARGET_UNAVAILABLE');
  if(a.targetToken!==target.token)throw Error('MARCH_TARGET_CHANGED');
  const id=createHash('sha256').update((preview?'city-march-preview:':'city-march:')+currentRealm()+':'+uid+':'+op).digest('hex');
  const prior={...state.resources},quote=launchMarch(state,target.state,id,a.slot as number,now,target.protected);
  const t=cityDuty(state,id)!,record:MarchRecord={lootVersion:t.lootVersion,id,realm:currentRealm(),attackerUid:uid,defenderUid:target.uid,from:t.from,to:t.to,speed:t.speed!,departAtMs:t.departAtMs,arriveAtMs:t.arriveAtMs,closedAtMs:null,resolution:null},ref=marchRef(id);
  if(!preview&&(await tx.get(ref)).exists)throw Error('MARCH_RECORD_INTEGRITY');
  target.state.revision++;assertPlayerIntegrity(target.state);recordTreasury(state,prior,op,a.type,tileKey(p.x,p.y),Math.max(now,state.production.atMs));
  writes.push({ref,value:record},{ref:stateRef(target.uid),value:target.state},deadlineWrite(record,now));other={uid:target.uid,state:target.state};
  view={type:a.type,march:t,quote};
 }else if(a.type==='BOOST_CITY_MARCH'){
  const t=cityDuty(state,a.marchId as string);if(!t||t.role!=='ATTACKER'||(a.phase==='RETURN')!==(t.returnAtMs!==null))throw Error('MARCH_BOOST_PHASE');
  if(a.phase==='OUTBOUND'){
   const pair=await marchPair(tx,uid,state,now,t.id),q=boostCityOutbound(pair.a,pair.b,pair.r,a.item,now);
   checkMarchRecord(pair.r,t.id);pair.other.revision++;assertPlayerIntegrity(pair.other);
   writes.push({ref:pair.ref,value:pair.r},{ref:stateRef(pair.otherUid),value:pair.other},deadlineWrite(pair.r,now));
   view={type:a.type,boost:q,march:cityDuty(state,t.id)};
  }else{
   const ref=marchRef(t.id),r=checkMarchRecord((await tx.get(ref)).data(),t.id);
   if(r.attackerUid!==uid||r.realm!==currentRealm())throw Error('MARCH_PAIR_INTEGRITY');
   const q=boostCityReturn(state,r,a.item,now);checkMarchRecord(r,t.id);
   writes.push({ref,value:r},deadlineWrite(r,now));view={type:a.type,boost:q,march:cityDuty(state,t.id)};
  }
 }else{
  const t=cityDuty(state,a.marchId as string);if(!t||t.role!=='ATTACKER'||t.returnAtMs!==null)throw Error('MARCH_NO_ACTIVE');
  const pair=await marchPair(tx,uid,state,now,t.id),support=await closeDefensiveSupports(tx,pair.r.defenderUid,pair.b,t.id,'CITY',now,now,0,0,true),result=finishMarch(pair.a,pair.b,now,true,t.id);writes.push(...support.writes);
  pair.other.revision++;assertPlayerIntegrity(pair.other);
  const closed:MarchRecord={...pair.r,closedAtMs:now,resolution:'RECALLED'};writes.push({ref:pair.ref,value:closed},{ref:stateRef(pair.otherUid),value:pair.other},deadlineWrite(closed,now));
  view={type:a.type,...result,march:cityDuty(state,t.id)??null};
 }
 state.revision=revision+1;assertPlayerIntegrity(state);return {state,writes,view,other};
}

// Realm-scoped cooperative corps. All participant reservations and outcomes commit atomically.
function rallyRef(tag:string){return realmRef().collection('allianceRallies').doc(tag);}
function rallyDeadlineRef(id:string){return realmRef().collection('rallyDeadlines').doc(id);}
function rallyGroupWrite(r:RallyRecord):MarchWrite{return {ref:rallyDeadlineRef(rallyGroupKey(r.id)),value:rallyGroupDeadline(r)};}
function rallyReturnWrite(uid:string,s:State):MarchWrite{
 const t=s.rallyDuty;if(!t||t.returnAtMs===null)throw Error('RALLY_DEADLINE_INTEGRITY');
 const task=rallyReturnDeadline(uid,t);return {ref:rallyDeadlineRef(task.id),value:task};
}
function rallyClosedWrites(r:RallyRecord,players:Map<string,State>):MarchWrite[]{
 const writes:MarchWrite[]=[];
 for(const [id,s] of players){const e=r.entries[id];if(s.rallyDuty?.id===r.id&&s.rallyDuty.returnAtMs!==null)writes.push(rallyReturnWrite(e.uid,s));}
 return writes;
}
async function readRally(tx:Transaction,tag:string){const ref=rallyRef(tag),r=checkRallyRecord((await tx.get(ref)).data(),tag);if(r&&r.realm!==currentRealm())throw Error('RALLY_RECORD_INTEGRITY');return {ref,r};}
async function verifyRallyHome(tx:Transaction,uid:string,s:State){if(!s.home)throw Error('RALLY_PAIR_INTEGRITY');const [cell,owner]=await Promise.all([tx.get(cityCell(s.home)),tx.get(cityOwnerRef(s.home))]);checkHomeCell(s.home,cell.data());if(readCityOwner(owner)!==uid)throw Error('RALLY_PAIR_INTEGRITY');}
async function rallyPlayers(tx:Transaction,r:RallyRecord,uid:string,state:State,now:number){
 const players=new Map<string,State>();
 for(const [id,e] of Object.entries(r.entries)){
  if(allianceIdentity(e.uid)!==id)throw Error('RALLY_PAIR_INTEGRITY');
  const doc=e.uid===uid?null:await readPlayerDoc(tx,stateRef(e.uid));if(doc&&requiresSync(doc))throw Error('RALLY_PAIR_INTEGRITY');
  const s=doc?structuredClone(readPlayer(doc,now)):state;
  verifyRallyMember(s,r,e);await verifyRallyHome(tx,e.uid,s);
  const m=await charterMembership(tx,e.uid);if(!m||m.tag!==r.tag||membershipEpoch(m.member)!==e.epoch)throw Error('RALLY_MEMBERSHIP_CHANGED');
  players.set(id,s);
 }
 return players;
}
function rallyWrites(r:RallyRecord,players:Map<string,State>,uid:string){const writes:MarchWrite[]=[];for(const [id,s] of players){const e=r.entries[id];if(e.uid!==uid){s.revision++;assertPlayerIntegrity(s);writes.push({ref:stateRef(e.uid),value:s});}}return writes;}
function checkRallyTarget(s:State,target:Awaited<ReturnType<typeof cityTarget>>,now:number,token:string){if(!target||target.token!==token)throw Error('MARCH_TARGET_CHANGED');const b=targetBlockers(s,target.state,now,target.protected);if(b.length)throw Error(b[0]);return target;}
async function planRallyAction(tx:Transaction,uid:string,initial:State,a:Action,op:string,now:number,revision:number,preview=false){
 const state=structuredClone(initial);
 if(a.type==='BOOST_RALLY_MARCH'&&a.phase==='RETURN'){
  await verifyRallyHome(tx,uid,state);
  if(state.rallyDuty?.id!==a.rallyId)throw Error('MARCH_BOOST_PHASE');
  const boost=boostRallyReturn(state,a.item,now);state.revision=revision+1;assertPlayerIntegrity(state);
  return {state,writes:[rallyReturnWrite(uid,state)],view:{type:a.type,boost,rallyDuty:state.rallyDuty},other:null};
 }
 let swap:ReturnType<typeof swapRallyCorps>|undefined;
 const member=await charterMembership(tx,uid);if(!member)throw Error('RALLY_NOT_MEMBER');
 const id=allianceIdentity(uid),read=await readRally(tx,member.tag),prior={...state.resources},writes:MarchWrite[]=[];let r=read.r,other:{uid:string,state:State}|null=null,boost:ReturnType<typeof boostRallyOutbound>|undefined;
 await verifyRallyHome(tx,uid,state);
 if(a.type==='OPEN_RALLY'){
  const p={x:a.x as number,y:a.y as number},target=checkRallyTarget(state,await cityTarget(tx,uid,state,p,now),now,a.targetToken as string);
  const rid=createHash('sha256').update((preview?'rally-preview:':'rally:')+currentRealm()+':'+uid+':'+op).digest('hex');
  r=openRally(state,member.member.role,member.tag,rid,currentRealm(),uid,id,membershipEpoch(member.member),target.uid,target.token,p,r,a.slot as number,now).r;
 }else{
  if(!r||r.id!==a.rallyId)throw Error('RALLY_NOT_FOUND');
  if(a.type!=='BOOST_RALLY_MARCH'&&r.revision!==a.rallyRevision)throw new HttpsError('aborted','RALLY_REVISION_CONFLICT');
  if(a.type==='BOOST_RALLY_MARCH'){
   if(id!==r.captain||!['LEADER','OFFICER'].includes(member.member.role))throw Error('RALLY_STAFF_REQUIRED');
   if(r.phase!=='MARCHING'||a.phase!=='OUTBOUND')throw Error('MARCH_BOOST_PHASE');
   const players=await rallyPlayers(tx,r,uid,state,now),doc=await readPlayerDoc(tx,stateRef(r.targetUid));
   if(requiresSync(doc))throw Error('RALLY_PAIR_INTEGRITY');
   const defender=structuredClone(readPlayer(doc,now));await verifyRallyHome(tx,r.targetUid,defender);
   boost=boostRallyOutbound(r,players,defender,state,a.item,now);
   defender.revision++;assertPlayerIntegrity(defender);writes.push({ref:stateRef(r.targetUid),value:defender},...rallyWrites(r,players,uid));
  }else if(a.type==='RECALL_RALLY'){
   if(id!==r.captain||!['LEADER','OFFICER'].includes(member.member.role))throw Error('RALLY_STAFF_REQUIRED');
   if(r.phase!=='MARCHING')throw Error('RALLY_RECALL_NOT_READY');
   const players=await rallyPlayers(tx,r,uid,state,now),doc=await readPlayerDoc(tx,stateRef(r.targetUid));
   if(requiresSync(doc))throw Error('RALLY_PAIR_INTEGRITY');
   const defender=structuredClone(readPlayer(doc,now));await verifyRallyHome(tx,r.targetUid,defender);
   const support=await closeDefensiveSupports(tx,r.targetUid,defender,r.id,'RALLY',now,now,0,0,true);writes.push(...support.writes);
   recallRally(r,players,defender,now);
   defender.revision++;assertPlayerIntegrity(defender);writes.push({ref:stateRef(r.targetUid),value:defender},...rallyWrites(r,players,uid),...rallyClosedWrites(r,players));
  }else if(a.type==='JOIN_RALLY'||a.type==='SWAP_RALLY_CORPS'){
   if(a.type==='SWAP_RALLY_CORPS'&&(r.phase!=='ASSEMBLY'||now>=r.expiresAtMs))throw Error('RALLY_ASSEMBLY_CLOSED');
   const target=checkRallyTarget(state,await cityTarget(tx,uid,state,r.target,now),now,r.targetToken);if(target.uid!==r.targetUid)throw Error('MARCH_TARGET_CHANGED');
   if(a.type==='SWAP_RALLY_CORPS')swap=swapRallyCorps(state,r,uid,id,membershipEpoch(member.member),a.slot as number,now);
   else enrollRally(state,r,uid,id,membershipEpoch(member.member),a.slot as number,now);
  }else if(a.type==='LEAVE_RALLY'){leaveRally(state,r,id,now);}
  else{
   if(id!==r.captain||!['LEADER','OFFICER'].includes(member.member.role))throw Error('RALLY_STAFF_REQUIRED');
   if(r.phase!=='ASSEMBLY')throw Error('RALLY_ASSEMBLY_CLOSED');
   const players=await rallyPlayers(tx,r,uid,state,now);
   if(a.type==='CANCEL_RALLY')closeAssembly(r,players,now,false);
   else if(a.type==='LAUNCH_RALLY'){
    const target=checkRallyTarget(state,await cityTarget(tx,uid,state,r.target,now),now,r.targetToken);if(target.uid!==r.targetUid)throw Error('MARCH_TARGET_CHANGED');
    for(const s of players.values()){const b=targetBlockers(s,target.state,now,target.protected);if(b.length)throw Error(b[0]);}
    departRally(r,players,target.state,now);target.state.revision++;assertPlayerIntegrity(target.state);other={uid:target.uid,state:target.state};writes.push({ref:stateRef(target.uid),value:target.state});
   }else throw Error('RALLY_INVALID_ACTION');
   writes.push(...rallyWrites(r,players,uid));
  }
 }
 recordTreasury(state,prior,op,a.type,r.id,Math.max(now,state.production.atMs));
 state.revision=revision+1;assertPlayerIntegrity(state);checkRallyRecord(r,r.tag);writes.push({ref:read.ref,value:r},rallyGroupWrite(r));
 return {state,writes,view:{type:a.type,rally:rallyView(r,id,now),...(swap?{swap}:{}),...(boost?{boost}:{})},other};
}
// v0.5.61 duties lacked a private queue. Repair once on a real authenticated sync,
// after checking the canonical state and ownership. New duties already carry the marker.
async function repairLegacyRallyDeadline(tx:Transaction,uid:string,s:State):Promise<MarchWrite|null>{
 const t=s.rallyDuty;if(!t||t.deadlineVersion===1)return null;
 await verifyRallyHome(tx,uid,s);
 let expected;
 if(t.returnAtMs!==null)expected=rallyReturnDeadline(uid,t);
 else{
  const {r}=await readRally(tx,t.tag);
  if(!r||r.id!==t.id||r.phase==='CLOSED')throw Error('RALLY_PAIR_INTEGRITY');
  if(t.role==='MEMBER'){
   const entry=r.entries[allianceIdentity(uid)];if(!entry||entry.uid!==uid)throw Error('RALLY_PAIR_INTEGRITY');
   verifyRallyMember(s,r,entry);
  }else{if(r.targetUid!==uid)throw Error('RALLY_PAIR_INTEGRITY');verifyRallyDefender(r,s);}
  expected=rallyGroupDeadline(r);if(!expected)throw Error('RALLY_DEADLINE_INTEGRITY');
 }
 const ref=rallyDeadlineRef(expected.id),doc=await tx.get(ref);let write:MarchWrite|null={ref,value:expected};
 if(doc.exists){
  try{verifyRallyDeadline(checkRallyDeadline(doc.data(),expected.id,expected.realm),expected);write=null;}catch{/* canonical validated task can be repaired */}
 }
 t.deadlineVersion=1;s.revision++;assertPlayerIntegrity(s);return write;
}
async function automaticRallyPlan(tx:Transaction,uid:string,initial:State,now:number,override?:{uid:string,state:State}){
 const t=initial.rallyDuty;if(!t||t.returnAtMs!==null||t.arriveAtMs!==null&&now<t.arriveAtMs)return null;
 const state=structuredClone(initial),{ref,r}=await readRally(tx,t.tag);
 if(!r||r.id!==t.id||r.phase==='CLOSED')throw Error('RALLY_PAIR_INTEGRITY');
 if(r.phase==='ASSEMBLY'&&now<r.expiresAtMs)return null;
 if(t.role==='MEMBER'&&!r.entries[allianceIdentity(uid)]||t.role==='DEFENDER'&&r.targetUid!==uid)throw Error('RALLY_PAIR_INTEGRITY');
 const players=await rallyPlayers(tx,r,uid,state,now),writes:MarchWrite[]=[];
 if(r.phase==='ASSEMBLY')closeAssembly(r,players,now,true);
 else{
  const ddoc=r.targetUid===uid?null:await readPlayerDoc(tx,stateRef(r.targetUid));if(ddoc&&requiresSync(ddoc))throw Error('RALLY_PAIR_INTEGRITY');
  const d=ddoc?structuredClone(readPlayer(ddoc,now)):state;await verifyRallyHome(tx,r.targetUid,d);
  const support=await closeDefensiveSupports(tx,r.targetUid,d,r.id,'RALLY',r.arriveAtMs!,now,rallyTotals(r).score,r.defenseScore!,false,override,{attackers:Object.values(r.entries).map(e=>({score:e.score,profile:e.profile})),defender:{score:r.defenseScore!,profile:r.defenseProfile}});writes.push(...support.writes);
  settleRally(r,players,d,now,support.score,support.match);if(ddoc){d.revision++;assertPlayerIntegrity(d);writes.push({ref:stateRef(r.targetUid),value:d});}
 }
 writes.push(...rallyWrites(r,players,uid));state.revision++;assertPlayerIntegrity(state);checkRallyRecord(r,r.tag);writes.push({ref,value:r},rallyGroupWrite(r),...rallyClosedWrites(r,players));return {state,writes};
}
export const getAllianceRally=playerCall('getAllianceRally',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const doc=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(doc))throw Error('RALLY_SYNC_REQUIRED');
  const now=Date.now(),old=readPlayer(doc,now),s=settle(old,now),member=await charterMembership(tx,uid),id=allianceIdentity(uid),r=member?(await readRally(tx,member.tag)).r:null;
  const target=r&&r.phase==='ASSEMBLY'?await cityTarget(tx,uid,s,r.target,now):null;
  const joinOptions=r&&r.phase==='ASSEMBLY'&&!r.entries[id]?[1,2,3].map(slot=>{const q=rallyQuote(s,r.target,slot,now,r),b=[...q.blockers,...targetBlockers(s,target?.state??null,now,target?.protected??false)];if(!target||target.token!==r.targetToken||target.uid!==r.targetUid)b.push('MARCH_TARGET_CHANGED');return {...q,eligible:b.length===0,blockers:[...new Set(b)]};}):[];
  const swapOptions=r&&member&&r.phase==='ASSEMBLY'&&r.entries[id]?swapRallyOptions(s,r,uid,id,membershipEpoch(member.member),now).map(q=>{
   const blockers=[...new Set([...q.blockers,...targetBlockers(s,target?.state??null,now,target?.protected??false)])];
   if(!target||target.token!==r.targetToken||target.uid!==r.targetUid)blockers.push('MARCH_TARGET_CHANGED');
   return {...q,eligible:blockers.length===0,blockers};
  }):[];
  return {serverTimeMs:now,playerRevision:old.revision,rally:rallyView(r,id,now),personal:rallyPersonalView(s,now),joinOptions,swapOptions};
 });}catch(e){return rethrow(e);}
});

// A bounded backend worker, deliberately not exported as an onCall or onRequest endpoint.
// Production scheduling/deployment is a later integration step, with the same demo guard today.
async function runCityDeadlineBatch(realm:KingdomId,limit=MARCH_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>MARCH_DEADLINE_BATCH)throw Error('MARCH_DEADLINE_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now();
 const [active,delayed]=await Promise.all([
  realmDoc(realm).collection('cityMarchDeadlines').orderBy('dueAtMs').limit(limit).get(),
  realmDoc(realm).collection('cityMarchDeadlineRetries').orderBy('runAtMs').limit(limit).get()
 ]);
 const time=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)?v:-1;
 const page=[...active.docs.map(item=>({item,retry:false,at:time(item.data()?.dueAtMs)})),...delayed.docs.map(item=>({item,retry:true,at:time(item.data()?.runAtMs)}))]
  .filter(x=>x.at<=now).sort((a,b)=>a.at-b.at||Number(a.retry)-Number(b.retry)||a.item.id.localeCompare(b.item.id)).slice(0,limit);
 const result={examined:0,arrivals:0,returns:0,skipped:0,failed:0,deferred:0,quarantined:0};
 for(const {item,retry} of page){
  const original=item.data();result.examined++;
  try{
   const code=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
    const activeRef=deadlineRef(item.id),retryRef=cityDeadlineRetryRef(item.id),ref=retry?retryRef:activeRef;
    const doc=await tx.get(ref);if(!doc.exists)return 'skipped' as const;
    if(retry&&(await tx.get(activeRef)).exists){tx.delete(retryRef);return 'skipped' as const;}
    const delayedTask=retry?checkMarchRetry(doc.data(),item.id,realm):null;
    const t=delayedTask?.task??checkMarchDeadline(doc.data(),item.id,realm);
    if(t.dueAtMs>now||delayedTask&&delayedTask.runAtMs>now)return 'skipped' as const;
    const r=checkMarchRecord((await tx.get(marchRef(t.id))).data(),t.id);verifyMarchDeadline(t,r);
    const raw=await readPlayerDoc(tx,stateRef(t.attackerUid));if(requiresSync(raw))throw Error('MARCH_PAIR_INTEGRITY');
    // A completed return can have been settled on an ordinary request before the worker.
    // Once the player legitimately changes kingdoms, there can be no old active duty.
    if(t.phase==='RETURN'&&residenceId(raw.data() as State)!==realm){tx.delete(activeRef);tx.delete(retryRef);return 'returns' as const;}
    const state=structuredClone(readPlayer(raw,now));
    if(t.phase==='ARRIVAL'){
     const pair=await marchPair(tx,t.attackerUid,state,now,t.id);
     const x=cityDuty(pair.a,t.id)!,y=cityDuty(pair.b,t.id)!,support=await closeDefensiveSupports(tx,r.defenderUid,pair.b,t.id,'CITY',r.arriveAtMs,now,x.score,y.score,false,undefined,{attackers:[{score:x.score,profile:x.profile}],defender:{score:y.score,profile:y.profile}});
     finishMarch(pair.a,pair.b,now,false,t.id,support.score,support.match);state.revision++;pair.other.revision++;
     assertPlayerIntegrity(state);assertPlayerIntegrity(pair.other);
     const closed:MarchRecord={...r,resolution:'BATTLE',closedAtMs:r.arriveAtMs};
     tx.set(marchRef(r.id),closed);writePlayer(tx,stateRef(t.attackerUid),state);writePlayer(tx,stateRef(pair.otherUid),pair.other);commitMarchWrite(tx,deadlineWrite(closed,now));for(const w of support.writes)commitMarchWrite(tx,w);
     return 'arrivals' as const;
    }
    const duty=cityDuty(state,t.id);
    if(duty){
     if(duty.role!=='ATTACKER'||duty.returnAtMs!==t.dueAtMs)throw Error('MARCH_DEADLINE_INTEGRITY');
     if(!returnMarch(state,now))throw Error('MARCH_DEADLINE_INTEGRITY');
     state.revision++;assertPlayerIntegrity(state);writePlayer(tx,stateRef(t.attackerUid),state);
    }
    tx.delete(activeRef);tx.delete(retryRef);return 'returns' as const;
   }));
   result[code]++;
  }catch(e){
   result.failed++;const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN_ERROR';
   console.error('MARCH_DEADLINE_RETRY',item.id,reason);
   try{
    const kind=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
     const a=deadlineRef(item.id),r=cityDeadlineRetryRef(item.id),ref=retry?r:a,doc=await tx.get(ref);
     if(!doc.exists||JSON.stringify(doc.data())!==JSON.stringify(original))return null;
     if(retry&&(await tx.get(a)).exists){tx.delete(r);return null;}
     let task:MarchDeadline,attempts=0;
     try{if(retry){const previous=checkMarchRetry(doc.data(),item.id,realm);task=previous.task;attempts=previous.attempts;}else task=checkMarchDeadline(doc.data(),item.id,realm);}
     catch{
      tx.set(realmRef().collection('cityMarchDeadlineFailures').doc((retry?'retry-':'active-')+item.id),{task:doc.data(),failedAtMs:now,reason});
      tx.delete(ref);return 'quarantined' as const;
     }
     tx.set(r,retryMarchDeadline(task,attempts,now));if(!retry)tx.delete(a);return 'deferred' as const;
    }));
    if(kind)result[kind]++;
   }catch(error){console.error('MARCH_DEADLINE_BACKOFF_FAILED',item.id,error instanceof Error?error.message.slice(0,160):'UNKNOWN_ERROR');}
  }
 }
 return result;
}
export const internalCityMaintenance={runCityDeadlineBatch};

// Same realm and transaction guards as every interactive military operation.
// No callable endpoint or scheduler is activated in the preview project.
async function runRallyDeadlineBatch(realm:KingdomId,limit=RALLY_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>RALLY_DEADLINE_BATCH)throw Error('RALLY_DEADLINE_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now();
 const page=await realmDoc(realm).collection('rallyDeadlines').orderBy('runAtMs').limit(limit).get();
 const result={examined:0,assemblies:0,arrivals:0,returns:0,skipped:0,failed:0,deferred:0,quarantined:0};
 for(const item of page.docs){
  const original=item.data();
  if(typeof original?.runAtMs==='number'&&original.runAtMs>now)break;
  result.examined++;
  try{
   const code=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
    const ref=rallyDeadlineRef(item.id),doc=await tx.get(ref);if(!doc.exists)return 'skipped' as const;
    const t=checkRallyDeadline(doc.data(),item.id,realm);
    if(t.runAtMs>now||t.dueAtMs>now)return 'skipped' as const;
    if(t.phase==='RETURN'){
     const raw=await readPlayerDoc(tx,stateRef(t.uid!));if(requiresSync(raw))throw Error('RALLY_PAIR_INTEGRITY');
     if(residenceId(raw.data() as State)!==realm){
      if(raw.data()?.rallyDuty?.id===t.rallyId)throw Error('RALLY_DEADLINE_INTEGRITY');
      tx.delete(ref);return 'returns' as const;
     }
     const state=structuredClone(readPlayer(raw,now)),duty=state.rallyDuty;
     if(duty?.id===t.rallyId){
      verifyRallyDeadline(t,rallyReturnDeadline(t.uid!,duty));await verifyRallyHome(tx,t.uid!,state);
      if(!returnRally(state,now))throw Error('RALLY_DEADLINE_INTEGRITY');
      state.revision++;assertPlayerIntegrity(state);writePlayer(tx,stateRef(t.uid!),state);
     }
     // Sync may already have released this reservation, or the player may have a different rally.
     tx.delete(ref);return 'returns' as const;
    }
    const {r}=await readRally(tx,t.tag);if(!r)throw Error('RALLY_DEADLINE_INTEGRITY');
    verifyRallyDeadline(t,rallyGroupDeadline(r));
    const uid=r.entries[r.captain].uid,raw=await readPlayerDoc(tx,stateRef(uid));if(requiresSync(raw))throw Error('RALLY_PAIR_INTEGRITY');
    const state=structuredClone(readPlayer(raw,now));
    if(state.rallyDuty?.id!==r.id)throw Error('RALLY_PAIR_INTEGRITY');
    const plan=await automaticRallyPlan(tx,uid,state,now);
    if(!plan)throw Error('RALLY_DEADLINE_INTEGRITY');
    writePlayer(tx,stateRef(uid),plan.state);for(const w of plan.writes)commitMarchWrite(tx,w);
    return t.phase==='ASSEMBLY'?'assemblies' as const:'arrivals' as const;
   }));
   result[code]++;
  }catch(e){
   result.failed++;
   const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN_ERROR';
   console.error('RALLY_DEADLINE_RETRY',item.id,reason);
   // Defer only the same failed job. A new acceleration or settlement wins the race.
   try{
    const kind=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
     const ref=rallyDeadlineRef(item.id),doc=await tx.get(ref);
     if(!doc.exists||JSON.stringify(doc.data())!==JSON.stringify(original))return null;
     let t;try{t=checkRallyDeadline(doc.data(),item.id,realm);}catch{
      tx.set(realmRef().collection('rallyDeadlineFailures').doc(item.id),{task:doc.data(),failedAtMs:now,reason});
      tx.delete(ref);return 'quarantined' as const;
     }
     tx.set(ref,retryRallyDeadline(t,now));return 'deferred' as const;
    }));
    if(kind)result[kind]++;
   }catch(retry){console.error('RALLY_DEADLINE_BACKOFF_FAILED',item.id,retry instanceof Error?retry.message:'UNKNOWN_ERROR');}
  }
 }
 return result;
}
function checkSupportReturnTask(raw:unknown,id:string,realm:KingdomId){
 if(!exactFields(raw,['id','realm','uid','dueAtMs','runAtMs','attempts',...((raw as {phase?:unknown})?.phase!==undefined?['phase']:[])]))throw Error('SUPPORT_DEADLINE_INTEGRITY');
 const t=raw as {id:string;realm:string;uid:string;dueAtMs:number;runAtMs:number;attempts:number;phase?:'STATION'};
 if(t.phase!==undefined&&t.phase!=='STATION'||t.id!==id||!/^[a-f0-9]{64}$/.test(id)||t.realm!==realm||typeof t.uid!=='string'||!t.uid||t.uid.length>128||t.uid.includes('/')||!Number.isSafeInteger(t.dueAtMs)||t.dueAtMs<0||!Number.isSafeInteger(t.runAtMs)||t.runAtMs<t.dueAtMs||!Number.isSafeInteger(t.attempts)||t.attempts<0||t.attempts>10||t.attempts===0&&t.runAtMs!==t.dueAtMs)throw Error('SUPPORT_DEADLINE_INTEGRITY');
 return t;
}
async function runSupportReturnBatch(realm:KingdomId,limit=MARCH_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>MARCH_DEADLINE_BATCH)throw Error('SUPPORT_DEADLINE_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now(),page=await realmDoc(realm).collection('reinforcementReturns').orderBy('runAtMs').limit(limit).get(),result={examined:0,returns:0,stationTransitions:0,skipped:0,failed:0,deferred:0,quarantined:0};
 for(const item of page.docs){
  const original=item.data();if(typeof original?.runAtMs==='number'&&original.runAtMs>now)break;result.examined++;
  try{
   const code=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
    const ref=supportReturnRef(item.id),doc=await tx.get(ref);if(!doc.exists)return 'skipped' as const;
    const task=checkSupportReturnTask(doc.data(),item.id,realm);
    if(task.runAtMs>now||task.dueAtMs>now)return 'skipped' as const;
    const r=await readSupport(tx,item.id);if(r.senderUid!==task.uid||(task.phase==='STATION'?r.duty.kind!=='STANDING'||r.duty.returnAtMs!==null||r.duty.stationUntilMs!==task.dueAtMs:r.duty.returnAtMs!==task.dueAtMs))throw Error('SUPPORT_DEADLINE_INTEGRITY');
    const raw=await readPlayerDoc(tx,stateRef(r.senderUid));if(requiresSync(raw))throw Error('SUPPORT_PAIR_INTEGRITY');
    if(residenceId(raw.data() as State)!==realm){if(raw.data()?.supportDuty?.id===item.id)throw Error('SUPPORT_DEADLINE_INTEGRITY');tx.delete(ref);return 'returns' as const;}
    const source=structuredClone(readPlayer(raw,now)),t=source.supportDuty;
    if(task.phase==='STATION'){
     if(t?.id!==item.id)throw Error('SUPPORT_DEADLINE_INTEGRITY');
     const originalRevision=source.revision,writes=await automaticSupportDefensePlan(tx,r.senderUid,source,now);
     if(!writes)throw Error('SUPPORT_DEADLINE_INTEGRITY');
     for(const w of writes)commitMarchWrite(tx,w);
     if(source.revision!==originalRevision){assertPlayerIntegrity(source);writePlayer(tx,stateRef(r.senderUid),source);}
     return source.supportDuty?.id===item.id&&source.supportDuty.returnAtMs===null?'skipped' as const:'stationTransitions' as const;
    }
    if(t?.id===item.id){
     verifySupportReturn(r,source);await verifyRallyHome(tx,r.senderUid,source);
     if(!returnSupport(source,now))throw Error('SUPPORT_DEADLINE_INTEGRITY');source.revision++;assertPlayerIntegrity(source);writePlayer(tx,stateRef(r.senderUid),source);
    }
    tx.delete(ref);return 'returns' as const;
   }));result[code]++;
  }catch(e){
   result.failed++;const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN';
   console.error('SUPPORT_DEADLINE_RETRY',item.id,reason);
   try{
    const kind=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
     const ref=supportReturnRef(item.id),doc=await tx.get(ref);
     if(!doc.exists||JSON.stringify(doc.data())!==JSON.stringify(original))return null;
     let t;try{t=checkSupportReturnTask(doc.data(),item.id,realm);}catch{
      tx.set(realmRef().collection('reinforcementReturnFailures').doc(item.id),{task:doc.data(),failedAtMs:now,reason});tx.delete(ref);return 'quarantined' as const;
     }
     const attempts=Math.min(10,t.attempts+1);tx.set(ref,{...t,attempts,runAtMs:Math.max(now,t.dueAtMs)+Math.min(900000,30000*2**(attempts-1))});return 'deferred' as const;
    }));if(kind)result[kind]++;
   }catch(retry){console.error('SUPPORT_DEADLINE_BACKOFF_FAILED',item.id,retry instanceof Error?retry.message:'UNKNOWN_ERROR');}
  }
 }
 return result;
}
async function runWarDeadlineBatch(realm:KingdomId,limit=MARCH_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>Math.min(MARCH_DEADLINE_BATCH,RALLY_DEADLINE_BATCH))throw Error('MARCH_DEADLINE_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const city=await runCityDeadlineBatch(realm,limit),rally=await runRallyDeadlineBatch(realm,limit);
 const support=await runSupportReturnBatch(realm,limit);return {city,rally,support};
}
export const internalWarMaintenance={runRallyDeadlineBatch,runWarDeadlineBatch,runSupportReturnBatch};

// All realm work is generated by accepted game operations, never a client-provided task.
function worldDeadlineRef(id:string){return realmRef().collection('worldDeadlines').doc(id);}
function worldDeadlineWrite(t:WorldDeadline):MarchWrite{return {ref:worldDeadlineRef(t.id),value:t};}
function wildPending(s:State,now:number){return !!s.wildlife?.active&&automaticWild(s.wildlife.active.autoVersion)&&s.wildlife.active.readyAtMs<=now;}
async function automaticWildPlan(tx:Transaction,uid:string,source:State,now:number){
 const trip=source.wildlife?.active;if(!trip||!automaticWild(trip.autoVersion)||now<trip.readyAtMs)return null;
 const state=structuredClone(source),ref=wildRef(trip),taskId=worldDeadlineKey(currentRealm(),'WILD',trip,trip.id,uid),taskRef=worldDeadlineRef(taskId);
 const [leaseDoc,task,home]=await Promise.all([tx.get(ref),tx.get(taskRef),tx.get(cityCell(state.home!))]);
 checkHomeCell(state.home!,home.data());
 if(task.exists){const t=checkWorldDeadline(task.data(),taskId,currentRealm());if(t.dueAtMs!==trip.readyAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');}
 const result=resolveWild(state,{x:trip.x,y:trip.y},checkWildLease(leaseDoc.data(),trip),allianceIdentity(uid),trip.id,now,false);
 if(!result.changed||(!result.reward&&trip.recallAtMs===undefined))throw Error('WORLD_DEADLINE_INTEGRITY');
 const before={...state.resources};const reward=result.reward?grantBoundedResources(state,result.reward):null;if(reward)recordWildReward(state,reward);
 recordTreasury(state,before,trip.id,trip.recallAtMs!==undefined?'CANCEL_WILD':'COMPLETE_WILD_AUTO',tileKey(trip.x,trip.y),Math.max(now,state.production.atMs));state.revision++;assertPlayerIntegrity(state);
 return {state,reward,writes:[{ref,value:result.lease},{ref:taskRef,value:null}] as MarchWrite[]};
}
async function readDeadlineContest(tx:Transaction,t:WorldDeadline){
 const current=checkContest((await tx.get(contestRef(t))).data(),t);
 if(current?.id===t.eventId){if(current.endsAtMs!==t.dueAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');return current;}
 const archived=checkContest((await tx.get(realmRef().collection('landContestArchive').doc(t.eventId))).data(),t);
 if(!archived||archived.id!==t.eventId||archived.endsAtMs!==t.dueAtMs||archived.resolvedAtMs===null)throw Error('WORLD_DEADLINE_INTEGRITY');
 return archived;
}
async function processWorldDeadline(tx:Transaction,t:WorldDeadline,now:number){
 const ref=worldDeadlineRef(t.id);
 if(t.kind==='CONTEST'){
  const contest=await readDeadlineContest(tx,t);
  if(contest.resolvedAtMs!==null){tx.delete(ref);return 'skipped' as const;}
  const cx=Math.floor(t.x/32),cy=Math.floor(t.y/32),[land,index]=await Promise.all([readLand(tx,cx,cy),readContestIndex(tx,cx,cy)]);
  const {challenger,holder}=await activeContestContext(tx,contest,land.board.plots[tileKey(t.x,t.y)]??null);
  const result=await contestSettlementWrites(tx,contest,challenger,holder,land,index,now);
  for(const w of result.writes)commitMarchWrite(tx,w);
  tx.set(contestRef(t),result.contest);return 'contests' as const;
 }
 const uid=t.uid!,raw=await readPlayerDoc(tx,stateRef(uid));
 if(requiresSync(raw))throw Error('WORLD_DEADLINE_INTEGRITY');
 const actualRealm=residenceId(raw.data() as State),actor=allianceIdentity(uid);
 if(t.kind==='WILD'){
  const trip=raw.data()?.wildlife?.active,lease=checkWildLease((await tx.get(wildRef(t))).data(),t);
  if(trip?.id!==t.eventId||trip.realm!==t.realm){
   // A stale job can never award or clear another encounter.
   if(lease.owner===actor&&lease.operation===t.eventId)throw Error('WORLD_DEADLINE_INTEGRITY');
   tx.delete(ref);return 'skipped' as const;
  }
  if(actualRealm!==t.realm||trip.x!==t.x||trip.y!==t.y||!automaticWild(trip.autoVersion)||trip.readyAtMs!==t.dueAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');
  const result=await automaticWildPlan(tx,uid,readPlayer(raw,now),now);if(!result)throw Error('WORLD_DEADLINE_INTEGRITY');
  for(const w of result.writes)commitMarchWrite(tx,w);
  writePlayer(tx,stateRef(uid),result.state);return 'wildlife' as const;
 }
 if(t.kind==='PALACE'){
  const d=raw.data()?.palaceDuty;
  if(d?.id!==t.eventId){tx.delete(ref);return 'skipped' as const;}
  if(actualRealm!==t.realm||t.x!==SIEGE_POINT.x||t.y!==SIEGE_POINT.y||d.returnAtMs!==t.dueAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');
  const state=structuredClone(readPlayer(raw,now)),duty=state.palaceDuty!,r=readSiege((await tx.get(siegeRef(duty.weekId))).data(),duty.weekId),entry=r.entries[actor];
  if(!matchesSiegeEntry(entry,duty)||!releaseSiege(state,now))throw Error('WORLD_DEADLINE_INTEGRITY');
  state.revision++;assertPlayerIntegrity(state);writePlayer(tx,stateRef(uid),state);tx.delete(ref);return 'returns' as const;
 }
 const contest=await readDeadlineContest(tx,t),entry=contest.entries[actor],d=raw.data()?.landDuty;
 if(!entry)throw Error('WORLD_DEADLINE_INTEGRITY');
 if(d?.id!==t.eventId){tx.delete(ref);return 'skipped' as const;}
 if(actualRealm!==t.realm)throw Error('WORLD_DEADLINE_INTEGRITY');
 const state=structuredClone(readPlayer(raw,now)),duty=state.landDuty!;
 if(duty.x!==t.x||duty.y!==t.y||duty.realm!==t.realm||duty.endsAtMs!==t.dueAtMs||duty.side!==entry.side||duty.score!==entry.score||duty.startedAtMs!==entry.atMs||Object.values(duty.units).reduce((n,v)=>n+v,0)!==entry.units||duty.tag!==(entry.side==='CHALLENGER'?contest.challenger:contest.holder))throw Error('WORLD_DEADLINE_INTEGRITY');
 if(!expireDuty(state,now))throw Error('WORLD_DEADLINE_INTEGRITY');
 state.revision++;assertPlayerIntegrity(state);writePlayer(tx,stateRef(uid),state);tx.delete(ref);return 'returns' as const;
}
async function runWorldDeadlineBatch(realm:KingdomId,limit=WORLD_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>WORLD_DEADLINE_BATCH)throw Error('WORLD_DEADLINE_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now(),page=await realmDoc(realm).collection('worldDeadlines').orderBy('runAtMs').limit(limit).get();
 const result={examined:0,wildlife:0,contests:0,returns:0,skipped:0,failed:0,deferred:0,quarantined:0};
 for(const item of page.docs){
  const original=item.data();if(typeof original?.runAtMs==='number'&&original.runAtMs>now)break;result.examined++;
  try{
   const outcome=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
    const doc=await tx.get(worldDeadlineRef(item.id));if(!doc.exists)return 'skipped' as const;
    const task=checkWorldDeadline(doc.data(),item.id,realm);if(task.runAtMs>now||task.dueAtMs>now)return 'skipped' as const;
    return processWorldDeadline(tx,task,now);
   }));result[outcome]++;
  }catch(e){
   result.failed++;const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN';
   console.error('WORLD_DEADLINE_RETRY',item.id,reason);
   try{
    const kind=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
     const ref=worldDeadlineRef(item.id),doc=await tx.get(ref);
     if(!doc.exists||JSON.stringify(doc.data())!==JSON.stringify(original))return null;
     let task:WorldDeadline;try{task=checkWorldDeadline(doc.data(),item.id,realm);}catch{
      tx.set(realmRef().collection('worldDeadlineFailures').doc(item.id),{task:doc.data(),failedAtMs:now,reason});tx.delete(ref);return 'quarantined' as const;
     }
     tx.set(ref,retryWorldDeadline(task,now));return 'deferred' as const;
    }));if(kind)result[kind]++;
   }catch(e){console.error('WORLD_DEADLINE_BACKOFF_FAILED',item.id,e instanceof Error?e.message:'UNKNOWN');}
  }
 }
 return result;
}
async function runVisibleRouteCleanup(realm:KingdomId,limit:number=TRAFFIC_RULES.cleanupBatch){
 workerGuard();if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>TRAFFIC_RULES.cleanupBatch)throw Error('WORLD_TRAFFIC_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now(),queue=trafficQueue(realm),page=await queue.orderBy(FieldPath.documentId()).limit(limit).get();
 const result={visualExamined:0,visualCleaned:0,visualFailed:0};
 for(const item of page.docs){
  if(item.id>trafficAfter(now))break;
  result.visualExamined++;
  try{
   const done=await runViewTransaction(async tx=>{
    const ref=queue.doc(item.id),doc=await tx.get(ref);if(!doc.exists)return false;
    const r=readRoute(doc.data(),realm,item.id,true);
    if(!r){tx.delete(ref);return true;} // disposable malformed queue, never player state
    if(r.endMs>now)return false;
    const refs=trafficRefs(r);
    const rows=await Promise.all(refs.map(p=>tx.get(p)));
    for(let i=0;i<refs.length;i++){
     const current=readRoute(rows[i].data(),realm,cleanupKey(r),true);
     if(current&&sameRoute(current,r))tx.delete(refs[i]);
    }
    tx.delete(ref);return true;
   });
   if(done)result.visualCleaned++;
  }catch(e){result.visualFailed++;console.error('WORLD_TRAFFIC_CLEANUP_FAILED',item.id);}
 }
 return result;
}
export const internalWorldMaintenance={runWorldDeadlineBatch,runVisibleRouteCleanup};

// A player with due jobs is settled from its stored state without the player's presence.
// Read all required state and contribution records before writes; one transaction per account.
async function runPersonalDeadlineBatch(realm:KingdomId,limit=PERSONAL_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>PERSONAL_DEADLINE_BATCH)throw Error('PERSONAL_DEADLINE_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now(),page=await realmDoc(realm).collection('personalDeadlines').orderBy('runAtMs').limit(limit).get();
 const counts={examined:0,settled:0,completedJobs:0,rebased:0,skipped:0,failed:0,deferred:0,quarantined:0};
 for(const row of page.docs){
  const original=row.data();if(typeof original?.runAtMs==='number'&&original.runAtMs>now)break;counts.examined++;
  try{
   const outcome=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
    const ref=personalDeadlineRef(realm,row.id),doc=await tx.get(ref);if(!doc.exists)return {kind:'skipped' as const,jobs:0};
    const t=checkPersonalDeadline(doc.data(),row.id,realm);if(t.runAtMs>now)return {kind:'skipped' as const,jobs:0};
    const p=stateRef(t.uid),[raw,r,m]=await Promise.all([readPlayerDoc(tx,p),tx.get(realmRef()),tx.get(memberRef(t.uid))]);
    if(!raw.exists||residenceId(raw.data() as State)!==realm){tx.delete(ref);return {kind:'skipped' as const,jobs:0};}
    if(requiresSync(raw))throw Error('PERSONAL_DEADLINE_SYNC_REQUIRED');
    const old=readPlayer(raw,now),expected=personalDeadline(t.uid,realm,old);
    if(!expected){tx.delete(ref);return {kind:'skipped' as const,jobs:0};}
    if(!samePersonalDeadline(t,expected)){tx.set(ref,expected);return {kind:'rebased' as const,jobs:0};}
    const state=assertPlayerIntegrity(settlePersonal(old,now));
    if(state===old)throw Error('PERSONAL_DEADLINE_INTEGRITY');
    const base=readRealm(r,m),plan=reconcileRealm(base.ledger,base.member,state);
    await recordEnrolledPalace(tx,t.uid,now,plan,state);
    writePlayer(tx,p,state);commitRealm(tx,t.uid,plan);
    return {kind:'settled' as const,jobs:old.jobs.length-state.jobs.length};
   }));
   counts[outcome.kind]++;counts.completedJobs+=outcome.jobs;
  }catch(e){
   counts.failed++;const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN';
   console.error('PERSONAL_DEADLINE_RETRY',row.id,reason);
   try{
    const kind=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
     const ref=personalDeadlineRef(realm,row.id),doc=await tx.get(ref);if(!doc.exists||JSON.stringify(doc.data())!==JSON.stringify(original))return null;
     let task:PersonalDeadline;try{task=checkPersonalDeadline(doc.data(),row.id,realm);}catch{
      tx.set(realmRef().collection('personalDeadlineFailures').doc(row.id),{task:doc.data(),failedAtMs:now,reason});tx.delete(ref);return 'quarantined' as const;
     }
     tx.set(ref,retryPersonalDeadline(task,now));return 'deferred' as const;
    }));if(kind)counts[kind]++;
   }catch(retry){console.error('PERSONAL_DEADLINE_BACKOFF_FAILED',row.id,retry instanceof Error?retry.message:'UNKNOWN');}
  }
 }
 return counts;
}
// Explicit bounded maintenance for old demo saves that never receive a new mutation.
// Cursor is a private administrative checkpoint, never exposed as callable input.
async function backfillPersonalDeadlines(after:string|null=null,limit=PERSONAL_DEADLINE_BATCH){
 workerGuard();
 if(!Number.isSafeInteger(limit)||limit<1||limit>PERSONAL_DEADLINE_BATCH||(after!==null&&(!after||after.length>128||after.includes('/')||/^__.*__$/.test(after))))throw Error('PERSONAL_DEADLINE_INVALID_BATCH');
 let query=db.collection(playerCollection()).orderBy(FieldPath.documentId()).limit(limit);
 if(after!==null)query=query.startAfter(after);
 const page=await query.get(),now=Date.now(),result={examined:0,repaired:0,unchanged:0,unsupported:0,failed:0,nextAfter:null as string|null};
 for(const entry of page.docs){
  result.examined++;
  try{
   const outcome=await runViewTransaction(async tx=>{
    const raw=await readPlayerDoc(tx,stateRef(entry.id));
    if(requiresSync(raw))return 'unsupported' as const;
    const realm=residenceId(raw.data() as State);
    return realmScope.run(realm,async()=>{
     const state=readPlayer(raw,now),expected=personalDeadline(entry.id,realm,state);
     const ref=personalDeadlineRef(realm,personalDeadlineKey(entry.id)),doc=await tx.get(ref);
     if(!expected){if(doc.exists){tx.delete(ref);return 'repaired' as const;}return 'unchanged' as const;}
     if(doc.exists){try{if(samePersonalDeadline(checkPersonalDeadline(doc.data(),expected.id,realm),expected))return 'unchanged' as const;}catch{/* rebuild from verified state */}}
     tx.set(ref,expected);return 'repaired' as const;
    });
   });result[outcome]++;
  }catch(e){result.failed++;console.error('PERSONAL_BACKFILL_FAILED',entry.id,e instanceof Error?e.message:'UNKNOWN');}
 }
 // A failed page should be retried by its caller; never silently advance over an unprocessed account.
 result.nextAfter=result.failed?after:page.docs.length===limit?page.docs.at(-1)!.id:null;
 return result;
}
export const internalPersonalMaintenance={runPersonalDeadlineBatch,backfillPersonalDeadlines};

// Queue recovery is separate from settlement: only disposable scheduling documents
// are repaired, never conserved inventories, combat records, player revisions or rewards.
// All reads precede writes; an ordinary worker or action racing recovery retries the
// transaction against fresh canonical records. A legitimate deferred retry is retained.
type RecoveryKind='PERSONAL'|'CITY'|'RALLY'|'SUPPORT'|'WILD'|'PALACE'|'CONTEST'|'DUTY';
type RecoveryStatus='HEALTHY'|'DEFERRED'|'MISSING'|'MISMATCHED'|'STALE'|'UNVERIFIED'|'REPAIRED';
type RecoveryRow={kind:RecoveryKind;phase:string;dueAtMs:number|null;runAtMs:number|null;status:RecoveryStatus};
type RecoveryWrite={ref:DocumentReference;value:DocumentData|null};
async function planAccountRecovery(tx:Transaction,uid:string,state:State,now:number){
 const realm=currentRealm(),rows:RecoveryRow[]=[],writes:RecoveryWrite[]=[];
 const note=(kind:RecoveryKind,phase:string,dueAtMs:number|null,status:RecoveryStatus,runAtMs:number|null=null)=>rows.push({kind,phase,dueAtMs,status,runAtMs});
 // An invalid dependency cannot authorize a repair. Keep checking independent queues.
 const inspect=async(kind:RecoveryKind,phase:string,due:number|null,fn:()=>Promise<void>)=>{
  try{await fn();}catch(e){if(!(e instanceof Error))throw e;note(kind,phase,due,'UNVERIFIED');}
 };
 const task=async(kind:RecoveryKind,phase:string,ref:DocumentReference,expected:DocumentData,verify:(raw:unknown)=>{runAtMs:number;attempts:number})=>{
  const doc=await tx.get(ref);
  if(doc.exists){try{const v=verify(doc.data());note(kind,phase,expected.dueAtMs,v.attempts>0?'DEFERRED':'HEALTHY',v.runAtMs);return;}catch{/* validated canonical expectation below */}}
  note(kind,phase,expected.dueAtMs,doc.exists?'MISMATCHED':'MISSING',expected.runAtMs??expected.dueAtMs);
  writes.push({ref,value:expected});
 };
 const personal=personalDeadline(uid,realm,state),personalRef=personalDeadlineRef(realm,personalDeadlineKey(uid));
 if(personal)await inspect('PERSONAL','WORK',personal.dueAtMs,()=>task('PERSONAL','WORK',personalRef,personal,raw=>{
  const t=checkPersonalDeadline(raw,personal.id,realm);if(!samePersonalDeadline(t,personal)||t.attempts===0&&t.runAtMs!==t.dueAtMs)throw Error('PERSONAL_DEADLINE_INTEGRITY');return t;
 }));
 else {const doc=await tx.get(personalRef);if(doc.exists){note('PERSONAL','WORK',null,'STALE');writes.push({ref:personalRef,value:null});}}
 for(const d of cityDuties(state))await inspect('CITY',d.returnAtMs===null?'ARRIVAL':'RETURN',d.returnAtMs??d.arriveAtMs,async()=>{
  let record:MarchRecord;
  if(d.returnAtMs===null)record=(await marchPair(tx,uid,state,now,d.id)).r;
  else{
   record=checkMarchRecord((await tx.get(marchRef(d.id))).data(),d.id);
   if(record.realm!==realm||record.attackerUid!==uid)throw Error('MARCH_PAIR_INTEGRITY');
   verifyCityReturn(state,record);await verifyRallyHome(tx,uid,state);
  }
  const expected=marchDeadline(record),active=deadlineRef(expected.id),retry=cityDeadlineRetryRef(expected.id);
  const [a,b]=await Promise.all([tx.get(active),tx.get(retry)]);
  const activeValid=()=>{try{verifyMarchDeadline(checkMarchDeadline(a.data(),expected.id,realm),record);return true;}catch{return false;}};
  const validRetry=()=>{try{const q=checkMarchRetry(b.data(),expected.id,realm);verifyMarchDeadline(q.task,record);return q;}catch{return null;}};
  if(a.exists&&activeValid()){
   if(b.exists){note('CITY',expected.phase,expected.dueAtMs,'STALE',expected.dueAtMs);writes.push({ref:retry,value:null});}
   else note('CITY',expected.phase,expected.dueAtMs,'HEALTHY',expected.dueAtMs);
   return;
  }
  const deferred=validRetry();
  if(deferred){
   if(a.exists){note('CITY',expected.phase,expected.dueAtMs,'MISMATCHED',deferred.runAtMs);writes.push({ref:active,value:null});}
   else note('CITY',expected.phase,expected.dueAtMs,'DEFERRED',deferred.runAtMs);
   return;
  }
  note('CITY',expected.phase,expected.dueAtMs,a.exists||b.exists?'MISMATCHED':'MISSING',expected.dueAtMs);
  writes.push({ref:active,value:expected});if(b.exists)writes.push({ref:retry,value:null});
 });
 const rally=state.rallyDuty;
 if(rally)await inspect('RALLY',rally.returnAtMs!==null?'RETURN':rally.arriveAtMs===null?'ASSEMBLY':'ARRIVAL',rally.returnAtMs??rally.arriveAtMs,async()=>{
  await verifyRallyHome(tx,uid,state);let expected;
  if(rally.returnAtMs!==null)expected=rallyReturnDeadline(uid,rally);
  else{
   const {r}=await readRally(tx,rally.tag);
   if(!r||r.id!==rally.id||r.phase==='CLOSED')throw Error('RALLY_PAIR_INTEGRITY');
   if(rally.role==='MEMBER'){const entry=r.entries[allianceIdentity(uid)];if(!entry||entry.uid!==uid)throw Error('RALLY_PAIR_INTEGRITY');verifyRallyMember(state,r,entry);}
   else{if(r.targetUid!==uid)throw Error('RALLY_PAIR_INTEGRITY');verifyRallyDefender(r,state);}
   expected=rallyGroupDeadline(r);if(!expected)throw Error('RALLY_DEADLINE_INTEGRITY');
  }
  await task('RALLY',expected.phase,rallyDeadlineRef(expected.id),expected,raw=>{const t=checkRallyDeadline(raw,expected.id,realm);verifyRallyDeadline(t,expected);return t;});
 });
 const support=state.supportDuty;
 if(support&&(support.returnAtMs!==null||support.kind==='STANDING'))await inspect('SUPPORT',support.returnAtMs===null?'STATION':'RETURN',support.returnAtMs??support.stationUntilMs??null,async()=>{
  const r=await readSupport(tx,support.id);if(r.senderUid!==uid)throw Error('SUPPORT_PAIR_INTEGRITY');
  await verifyRallyHome(tx,uid,state);
  if(support.returnAtMs!==null)verifySupportReturn(r,state);
  else{
   const host=await supportPlayer(tx,r.hostUid,now);verifySupportPair(r,state,host);await verifyRallyHome(tx,r.hostUid,host);await supportMembership(tx,r);
   requireSupportIndex(r,checkSupportIndex((await tx.get(supportIndexRef(support.tag))).data()));
  }
  const w=supportReturnWrite(r,state);if(!w.value)throw Error('SUPPORT_DEADLINE_INTEGRITY');const expected=w.value;
  await task('SUPPORT',expected.phase??'RETURN',w.ref,expected,raw=>{const t=checkSupportReturnTask(raw,support.id,realm);
   if(t.uid!==uid||t.phase!==expected.phase||t.dueAtMs!==expected.dueAtMs)throw Error('SUPPORT_DEADLINE_INTEGRITY');return t;});
 });
 const worldTask=(expected:WorldDeadline)=>task(expected.kind,expected.kind==='CONTEST'?'SETTLEMENT':'RETURN',worldDeadlineRef(expected.id),expected,raw=>{
  const t=checkWorldDeadline(raw,expected.id,realm);if(t.dueAtMs!==expected.dueAtMs||t.attempts===0&&t.runAtMs!==t.dueAtMs)throw Error('WORLD_DEADLINE_INTEGRITY');return t;
 });
 const trip=state.wildlife?.active;
 if(trip&&automaticWild(trip.autoVersion))await inspect('WILD','RETURN',trip.readyAtMs,async()=>{
  await verifyRallyHome(tx,uid,state);const lease=checkWildLease((await tx.get(wildRef(trip))).data(),trip);
  if(lease.owner!==allianceIdentity(uid)||lease.operation!==trip.id||lease.revision!==trip.spawnRevision||lease.readyAtMs!==trip.readyAtMs||lease.expiresAtMs!==trip.expiresAtMs||lease.autoVersion!==trip.autoVersion)throw Error('WILD_LEASE_INTEGRITY');
  await worldTask(worldDeadline(realm,'WILD',trip,trip.id,uid,trip.readyAtMs));
 });
 const palace=state.palaceDuty;
 if(palace)await inspect('PALACE','RETURN',palace.returnAtMs,async()=>{
  await verifyRallyHome(tx,uid,state);const r=readSiege((await tx.get(siegeRef(palace.weekId))).data(),palace.weekId);
  if(!matchesSiegeEntry(r.entries[allianceIdentity(uid)],palace))throw Error('WORLD_DEADLINE_INTEGRITY');
  await worldTask(worldDeadline(realm,'PALACE',SIEGE_POINT,palace.id,uid,palace.returnAtMs));
 });
 const contestTask=async(contest:Contest)=>{
  const cx=Math.floor(contest.x/32),cy=Math.floor(contest.y/32),[land,index]=await Promise.all([readLand(tx,cx,cy),readContestIndex(tx,cx,cy)]);
  await activeContestContext(tx,contest,land.board.plots[tileKey(contest.x,contest.y)]??null);
  const mark=index.board.items[tileKey(contest.x,contest.y)];
  if(!mark||mark.id!==contest.id||mark.challenger!==contest.challenger||mark.holder!==contest.holder||mark.endsAtMs!==contest.endsAtMs)throw Error('CONTEST_INDEX_INTEGRITY');
  await worldTask(worldDeadline(realm,'CONTEST',contest,contest.id,null,contest.endsAtMs));
 };
 const landDuty=state.landDuty;
 if(landDuty){
  let verified:Contest|null=null;
  await inspect('DUTY','RETURN',landDuty.endsAtMs,async()=>{
   await verifyRallyHome(tx,uid,state);
   const t=worldDeadline(realm,'DUTY',landDuty,landDuty.id,uid,landDuty.endsAtMs),contest=await readDeadlineContest(tx,t),entry=contest.entries[allianceIdentity(uid)];
   if(!entry||landDuty.side!==entry.side||landDuty.score!==entry.score||landDuty.startedAtMs!==entry.atMs||Object.values(landDuty.units).reduce((n,v)=>n+v,0)!==entry.units||landDuty.tag!==(entry.side==='CHALLENGER'?contest.challenger:contest.holder))throw Error('WORLD_DEADLINE_INTEGRITY');
   verified=contest;await worldTask(t);
  });
  const contest=verified as Contest|null;
  if(contest&&contest.resolvedAtMs===null)await inspect('CONTEST','SETTLEMENT',contest.endsAtMs,()=>contestTask(contest));
 }else{
  // A prior sync may already have released every personal duty, even though the
  // shared contest still has an outstanding canonical alliance lock. A verified
  // member of either alliance can restore only that shared scheduling record.
  await inspect('CONTEST','SETTLEMENT',null,async()=>{
   const member=await charterMembership(tx,uid);if(!member)return;
   const lock=await readContestLock(tx,member.tag);if(!lock)return;
   const contest=checkContest((await tx.get(contestRef(lock))).data(),lock);
   if(!contest||contest.resolvedAtMs!==null)throw Error('CONTEST_LOCK_INTEGRITY');
   lockMatches(lock,contest,lock.side);
   await contestTask(contest);
  });
 }
 return {rows,writes};
}
async function recoverAccount(uid:string,repair:boolean){
 return scopedTransaction(uid,async tx=>{
  const raw=await readPlayerDoc(tx,stateRef(uid)),now=Date.now();
  if(requiresSync(raw))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const state=readPlayer(raw,now),p=await planAccountRecovery(tx,uid,state,now);
  if(repair)for(const w of p.writes){if(w.value===null)tx.delete(w.ref);else tx.set(w.ref,w.value);}
  const rows=p.rows.map(r=>repair&&['MISSING','MISMATCHED','STALE'].includes(r.status)?{...r,status:'REPAIRED' as const}:r);
  return {serverTimeMs:now,playerRevision:state.revision,rows,repairable:rows.filter(r=>['MISSING','MISMATCHED','STALE'].includes(r.status)).length,repaired:rows.filter(r=>r.status==='REPAIRED').length,unverified:rows.filter(r=>r.status==='UNVERIFIED').length,documentsChanged:repair?p.writes.length:0};
 });
}
export const getRecoveryStatus=playerCall('getRecoveryStatus',async request=>{const uid=guard(request.auth);object(request.data,[]);try{return await recoverAccount(uid,false);}catch(e){return rethrow(e);}});
export const recoverDeadlines=playerCall('recoverDeadlines',async request=>{const uid=guard(request.auth);object(request.data,[]);try{return await recoverAccount(uid,true);}catch(e){return rethrow(e);}});
async function backfillRecovery(after:string|null=null,limit=10){
 workerGuard();
 if(!Number.isSafeInteger(limit)||limit<1||limit>10||after!==null&&(!after||after.length>128||after.includes('/')||/^__.*__$/.test(after)))throw Error('RECOVERY_INVALID_BATCH');
 let query=db.collection(playerCollection()).orderBy(FieldPath.documentId()).limit(limit);if(after!==null)query=query.startAfter(after);
 const page=await query.get(),result={examined:0,repaired:0,documentsChanged:0,unverified:0,failed:0,nextAfter:null as string|null};
 for(const doc of page.docs){result.examined++;try{const r=await recoverAccount(doc.id,true);result.repaired+=r.repaired;result.documentsChanged+=r.documentsChanged;result.unverified+=r.unverified;}catch{result.failed++;}}
 // Return the cursor even when some accounts require investigation, avoiding starvation.
 // Counts expose incomplete recovery; the operator can restart a sweep after investigation.
 result.nextAfter=page.docs.length===limit?page.docs.at(-1)!.id:null;return result;
}
export const internalRecovery={backfillRecovery};


async function runRealmMaintenanceCycle(limit=WORLD_DEADLINE_BATCH){
 workerGuard();
 if(!Number.isSafeInteger(limit)||limit<1||limit>WORLD_DEADLINE_BATCH)throw Error('WORLD_DEADLINE_INVALID_BATCH');
 const realms=[];for(const id of await activeMaintenanceRealms()){const k={id};
  const failures:{worker:string;reason:string}[]=[];
  async function attempt<T>(worker:string,run:()=>Promise<T>){
   try{return await run();}catch(e){const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN';failures.push({worker,reason});console.error('REALM_MAINTENANCE_FAILED',k.id,worker,reason);return null;}
  }
  const governance=await attempt('GOVERNANCE',()=>runGovernanceDeadlineBatch(k.id,limit)),war=await attempt('WAR',()=>runWarDeadlineBatch(k.id,limit)),world=await attempt('WORLD',()=>runWorldDeadlineBatch(k.id,limit)),personal=await attempt('PERSONAL',()=>runPersonalDeadlineBatch(k.id,limit));
  realms.push({realm:k.id,war,world,governance,personal,failures});
 }
 let compensations:null|Awaited<ReturnType<typeof pruneCompensations>>=null,compensationFailureReason:string|null=null;
 try{compensations=await pruneCompensations();}catch(e){compensationFailureReason=e instanceof Error?e.message.slice(0,160):'UNKNOWN';console.error('COMPENSATION_MAINTENANCE_FAILED',compensationFailureReason);}
 return {serverTimeMs:Date.now(),realms,compensations,compensationFailureReason};
}
export const internalRealmMaintenance={runRealmMaintenanceCycle};

// The forecast is calculated at each committed player mutation, using only accepted work.
function occasionForecastRef(id:string){return realmRef().collection('occasionForecasts').doc(id);}
function occasionFinalRef(id:string){return realmRef().collection('occasionFinals').doc(id);}
function occasionHistoryRef(){return realmRef().collection('governance').doc('occasionFinalHistory');}
async function planOccasionForecast(tx:Transaction,uid:string,state:State,now:number):Promise<MarchWrite|null>{
 const e=checkOccasions(state.activities,'SHARED')?.active;
 if(!e||now>=e.endAtMs)return null;
 const ref=occasionForecastRef(e.id),[doc,archive]=await Promise.all([tx.get(ref),tx.get(occasionFinalRef(e.id))]);
 if(archive.exists)throw Error('OCCASION_FORECAST_INTEGRITY');
 const prior=doc.exists?checkOccasionForecast(doc.data(),e.id,currentRealm()):undefined;
 const future=settle(state,e.endAtMs-1),projected=checkOccasions(future.activities,'SHARED')?.active;
 if(!projected||projected.id!==e.id)throw Error('OCCASION_FORECAST_INTEGRITY');
 const identity=createHash('sha256').update(JSON.stringify([currentRealm(),e.id,uid])).digest('hex');
 const result=updateOccasionForecast(prior,currentRealm(),e,identity,projected.achieved,now);
 return result.changed?{ref,value:result.forecast}:null;
}
async function readOccasionForecastView(tx:Transaction,w:Window,now:number){
 const id=windowId(w),[f,a]=await Promise.all([tx.get(occasionForecastRef(id)),tx.get(occasionFinalRef(id))]);
 return forecastView(f.exists?checkOccasionForecast(f.data(),id,currentRealm()):null,a.exists?checkOccasionFinal(a.data(),id,currentRealm()):null,now);
}
async function runGovernanceDeadlineBatch(realm:KingdomId,limit=OCCASION_DEADLINE_BATCH){
 workerGuard();
 if(!validKingdom(realm)||!Number.isSafeInteger(limit)||limit<1||limit>OCCASION_DEADLINE_BATCH)throw Error('OCCASION_FORECAST_INVALID_BATCH');
 await assertWorkerRealm(realm);
 const now=Date.now(),result={palaceClosed:0,reignsStarted:0,reignsExpired:0,palaceFailed:0,examined:0,occasionsClosed:0,skipped:0,failed:0,deferred:0,quarantined:0};
 try{
  const state=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
   const [p,c]=await Promise.all([tx.get(palaceRef()),tx.get(royalCourtRef())]),prior=p.exists?p.data() as PalaceLedger:emptyPalace(),ledger=advancePalace(prior,now);
   const lifecycle=await planRoyalLifecycle(tx,prior,ledger,c,now);
   await archiveClosedPalace(tx,prior,ledger);
   if(ledger!==prior)tx.set(palaceRef(),ledger);
   commitRoyalLifecycle(tx,lifecycle);
   return {palaceClosed:Number(ledger!==prior),reignsStarted:Number(lifecycle.started),reignsExpired:Number(lifecycle.expired)};
  }));Object.assign(result,state);
 }catch(e){result.palaceFailed++;console.error('GOVERNANCE_PALACE_FAILED',realm,e instanceof Error?e.message:'UNKNOWN');}
 const page=await realmDoc(realm).collection('occasionForecasts').orderBy('runAtMs').limit(limit).get();
 for(const item of page.docs){
  const original=item.data();if(typeof original?.runAtMs==='number'&&original.runAtMs>now)break;result.examined++;
  try{
   const outcome=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
    const ref=occasionForecastRef(item.id),doc=await tx.get(ref);if(!doc.exists)return 'skipped' as const;
    const f=checkOccasionForecast(doc.data(),item.id,realm);if(now<f.runAtMs||now<f.window.endAtMs)return 'skipped' as const;
    const archive=occasionFinalRef(item.id),historyRef=occasionHistoryRef(),[prior,h]=await Promise.all([tx.get(archive),tx.get(historyRef)]);if(prior.exists)throw Error('OCCASION_FORECAST_INTEGRITY');
    const final=closeOccasionForecast(f,now),history=appendOccasionHistory(checkOccasionHistory(h.data(),realm),final);
    tx.create(archive,final);tx.set(historyRef,history);tx.delete(ref);return 'occasionsClosed' as const;
   }));result[outcome]++;
  }catch(e){
   result.failed++;const reason=e instanceof Error?e.message.slice(0,160):'UNKNOWN';
   console.error('OCCASION_FORECAST_RETRY',item.id,reason);
   try{
    const category=await runViewTransaction(tx=>realmScope.run(realm,async()=>{
     const ref=occasionForecastRef(item.id),doc=await tx.get(ref);if(!doc.exists||JSON.stringify(doc.data())!==JSON.stringify(original))return null;
     let f:OccasionForecast;try{f=checkOccasionForecast(doc.data(),item.id,realm);}catch{
      tx.set(realmRef().collection('occasionForecastFailures').doc(item.id),{task:doc.data(),failedAtMs:now,reason});tx.delete(ref);return 'quarantined' as const;
     }
     tx.set(ref,retryOccasionForecast(f,now));return 'deferred' as const;
    }));if(category)result[category]++;
   }catch(retry){console.error('OCCASION_FORECAST_BACKOFF_FAILED',item.id,retry instanceof Error?retry.message:'UNKNOWN');}
  }
 }
 return result;
}
export const internalGovernanceMaintenance={runGovernanceDeadlineBatch};

// Private system correspondence. The read model never creates game rewards or modifies the city revision.
function mailboxRef(uid:string){return stateRef(uid).collection('private').doc('royalDispatches');}
function mailFailure(e:unknown):never{
 if(e instanceof Error&&e.message==='MAIL_INVALID_COMMAND')throw new HttpsError('invalid-argument',e.message);
 if(e instanceof Error&&e.message==='MAIL_REVISION_CONFLICT')throw new HttpsError('aborted',e.message);
 if(e instanceof Error&&e.message.startsWith('MAIL_'))throw new HttpsError('failed-precondition',e.message);
 return rethrow(e);
}
// The mailbox reads only recent weekly occupation ledgers. The full personal archive
// remains available from getPalaceSiegeReport regardless of this inbox window.
async function recentSiegeMail(tx:Transaction,uid:string,now:number){
 const window=palaceWindow(now,10),recent=now>=window.endAtMs?window.weekId:window.weekId-1;
 const weeks=[...new Set([...(window.phase==='OPEN'?[window.weekId]:[]),recent,recent-1])].filter(w=>w>=0),actor=allianceIdentity(uid);
 const docs=await Promise.all(weeks.map(w=>tx.get(siegeRef(w))));
 return docs.flatMap((d,i)=>{if(!d.exists)return [];const round=readSiege(d.data(),weeks[i]);return round.entries[actor]?[siegePersonalReport(round,actor,undefined,now)]:[];});
}
export const getRoyalDispatches=playerCall('getRoyalDispatches',async request=>{
 const uid=guard(request.auth),summary=exactFields(request.data,['summary']);
 if(summary){if(object(request.data,['summary']).summary!==true)throw new HttpsError('invalid-argument','INVALID_FIELDS');}else object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const [p,m,h]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(mailboxRef(uid)),tx.get(compensationHistoryRef(uid))]),now=Date.now();
  if(requiresSync(p))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const state=readPlayer(p,now),rows=dispatches(uid,state,now,checkClaimHistory(h.data(),uid).receipts,await recentSiegeMail(tx,uid,now));
  const mailbox=checkMailbox(m.data());
  return {serverTimeMs:now,playerRevision:state.revision,realm:currentRealm(),...(summary?mailSummary(mailbox,rows):mailView(mailbox,rows))};
 });}catch(e){return mailFailure(e);}
});
export const royalDispatchAction=playerCall('royalDispatchAction',async request=>{
 const uid=guard(request.auth),batch=exactFields(request.data,['ids','status','revision']),d=object(request.data,batch?['ids','status','revision']:['id','status','revision']);
 if(batch&&d.status!=='READ')throw new HttpsError('invalid-argument','MAIL_INVALID_COMMAND');
 try{return await scopedTransaction(uid,async tx=>{
  const [p,m,h]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(mailboxRef(uid)),tx.get(compensationHistoryRef(uid))]),now=Date.now();
  if(requiresSync(p))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const state=readPlayer(p,now),rows=dispatches(uid,state,now,checkClaimHistory(h.data(),uid).receipts,await recentSiegeMail(tx,uid,now)),result=batch?markDispatchesRead(checkMailbox(m.data()),rows,d.ids,d.revision):markDispatch(checkMailbox(m.data()),rows,d.id,d.status,d.revision);
  if(result.changed)tx.set(mailboxRef(uid),result.mailbox);
  return {serverTimeMs:now,playerRevision:state.revision,realm:currentRealm(),replayed:!result.changed,...mailView(result.mailbox,rows)};
 });}catch(e){return mailFailure(e);}
});

// Administrative records are separate from all playable kingdoms, never exposed as direct Firestore access.
function compensationRoot(){return db.collection(realmCollection()).doc('demo-operations');}
function compensationRef(id:string){return compensationRoot().collection('compensationCampaigns').doc(id);}
function compensationIndexRef(){return compensationRoot().collection('administration').doc('activeCompensations');}
function compensationReceiptRef(uid:string,id:string){return stateRef(uid).collection('compensationReceipts').doc(id);}
function compensationHistoryRef(uid:string){return stateRef(uid).collection('private').doc('compensationHistory');}
function compensationAuditRef(c:Campaign,r:CompensationReceipt){return compensationRef(c.id).collection('redemptions').doc(r.id);}
function compensationFailure(e:unknown):never{
 if(e instanceof Error&&e.message==='COMPENSATION_INVALID_COMMAND')throw new HttpsError('invalid-argument',e.message);
 if(e instanceof Error&&e.message==='COMPENSATION_REVISION_CONFLICT')throw new HttpsError('aborted',e.message);
 if(e instanceof Error&&e.message.startsWith('COMPENSATION_'))throw new HttpsError('failed-precondition',e.message);
 return rethrow(e);
}
// Separation of duties for trusted emulator-host operators; not a player role or a production IAM policy.
// Neither this object nor any admin function is exported as a callable.
function adminCompensationGuard(actor:string,role:'ISSUER'|'REVIEWER'|'AUDITOR',roleEnv='BTT_DEMO_COMPENSATION_ROLES'){
 demoGuard();
 if(!['127.0.0.1:8080','localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST??'')||!['127.0.0.1:9099','localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST??''))throw Error('COMPENSATION_ADMIN_LOCAL_ONLY');
 let roles:unknown;try{roles=JSON.parse(process.env[roleEnv]??'{}');}catch{throw Error('COMPENSATION_ADMIN_FORBIDDEN');}
 if(!validOperator(actor)||!roles||typeof roles!=='object'||Array.isArray(roles)||Object.keys(roles).length>20||!Object.hasOwn(roles,actor))throw Error('COMPENSATION_ADMIN_FORBIDDEN');
 const actual=(roles as Record<string,unknown>)[actor];
 if(role==='AUDITOR'?actual!=='AUDITOR'&&actual!=='REVIEWER':actual!==role)throw Error('COMPENSATION_ADMIN_FORBIDDEN');
}
async function createCompensationDraft(actor:string,id:string,spec:unknown){
 adminCompensationGuard(actor,'ISSUER');
 const draft=newDraft(id,spec,actor,Date.now()),ref=compensationRef(id);
 return runViewTransaction(async tx=>{
  const prior=await tx.get(ref);
  if(prior.exists){const c=checkCampaign(prior.data(),id);if(c.createdBy!==actor||JSON.stringify(c.spec)!==JSON.stringify(draft.spec))throw Error('COMPENSATION_ID_REUSED');return {campaign:c,replayed:true};}
  if(draft.spec.scope==='PLAYER'){
   const p=await readPlayerDoc(tx,stateRef(draft.spec.targetUid!));if(requiresSync(p))throw Error('COMPENSATION_TARGET_UNKNOWN');
   const realm=residenceId(p.data() as State);await realmScope.run(realm,async()=>readPlayer(p,Date.now()));
  }
  tx.create(ref,draft);return {campaign:draft,replayed:false};
 });
}
async function reviewCompensation(actor:string,id:string,kind:'APPROVE'|'REVOKE',expectedRevision:number){
 adminCompensationGuard(actor,'REVIEWER');
 if(!campaignId(id)||!['APPROVE','REVOKE'].includes(kind)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>2)throw Error('COMPENSATION_INVALID_COMMAND');
 return runViewTransaction(async tx=>{
  const ref=compensationRef(id),index=compensationIndexRef(),[raw,idx]=await Promise.all([tx.get(ref),tx.get(index)]),now=Date.now();
  if(!raw.exists)throw Error('COMPENSATION_NOT_AVAILABLE');
  const prior=checkCampaign(raw.data(),id),active=checkActiveCampaigns(idx.data());
  const next=kind==='APPROVE'?approveCampaign(prior,actor,now):revokeCampaign(prior,actor,now);
  if(next===prior)return {campaign:prior,replayed:true};
  if(prior.revision!==expectedRevision)throw Error('COMPENSATION_REVISION_CONFLICT');
  if(kind==='APPROVE'&&prior.spec.scope==='PLAYER'){
   const owner=await readPlayerDoc(tx,stateRef(prior.spec.targetUid!));if(requiresSync(owner))throw Error('COMPENSATION_TARGET_UNKNOWN');
  }
  const nextActive=activeAfter(active,next,now);
  tx.set(ref,checkCampaign(next,id));tx.set(index,nextActive);
  return {campaign:next,replayed:false};
 });
}
async function inspectCompensation(actor:string,id:string){
 adminCompensationGuard(actor,'AUDITOR');if(!campaignId(id))throw Error('COMPENSATION_INVALID_COMMAND');
 return runViewTransaction(async tx=>{const p=await tx.get(compensationRef(id));if(!p.exists)throw Error('COMPENSATION_NOT_AVAILABLE');const c=checkCampaign(p.data(),id);return {campaign:c,phase:campaignPhase(c,Date.now())};});
}
async function compensationAuditPage(actor:string,id:string,after:string|null=null,limit=40){
 adminCompensationGuard(actor,'AUDITOR');
 if(!campaignId(id)||after!==null&&!/^[a-f0-9]{64}$/.test(after)||!Number.isSafeInteger(limit)||limit<1||limit>40)throw Error('COMPENSATION_INVALID_COMMAND');
 return runViewTransaction(async tx=>{
  const p=await tx.get(compensationRef(id));if(!p.exists)throw Error('COMPENSATION_NOT_AVAILABLE');
  const c=checkCampaign(p.data(),id);let q=compensationRef(id).collection('redemptions').orderBy(FieldPath.documentId()).limit(limit);
  if(after!==null)q=q.startAfter(after);
  const page=await tx.get(q),rows=page.docs.map(d=>{
   const v=checkAuditReceipt(d.data(),d.id,c);
   return {id:d.id,atMs:v.claimedAtMs,reward:c.spec.reward};
  });
  const totals={resources:Object.fromEntries(Object.entries(c.spec.reward.resources).map(([k,n])=>[k,n*rows.length])),items:Object.fromEntries(Object.entries(c.spec.reward.items).map(([k,n])=>[k,n*rows.length]))};
  return {campaignId:id,count:rows.length,totals,rows,nextAfter:rows.length===limit?rows.at(-1)!.id:null};
 });
}
export const internalCompensationAdmin={createCompensationDraft,reviewCompensation,inspectCompensation,compensationAuditPage};
async function pruneCompensations(){
 workerGuard();
 return runViewTransaction(async tx=>{
  const ref=compensationIndexRef(),doc=await tx.get(ref),now=Date.now(),index=checkActiveCampaigns(doc.data());
  const expired=index.ids.filter(x=>x.endsAtMs<=now);
  const records=await Promise.all(expired.map(x=>tx.get(compensationRef(x.id))));
  for(let i=0;i<expired.length;i++){
   const c=checkCampaign(records[i].data(),expired[i].id);
   if(c.endsAtMs!==expired[i].endsAtMs||c.approvedAtMs===null||c.revokedBy!==null)throw Error('COMPENSATION_INTEGRITY');
  }
  if(expired.length)tx.set(ref,{version:1,ids:index.ids.filter(x=>x.endsAtMs>now)});
  return {examined:index.ids.length,expired:expired.length,remaining:index.ids.length-expired.length};
 });
}
export const internalCompensationMaintenance={pruneCompensations};
// Return the original realm at the approved cutoff for the current one-transfer contract.
async function compensationFormerRealm(tx:Transaction,uid:string,s:State){
 const k=s.kingdom;if(!k||k.lastTransferAtMs===null)throw Error('COMPENSATION_RESIDENCE_HISTORY');
 const page=await tx.get(stateRef(uid).collection('kingdomTransfers').orderBy(FieldPath.documentId()).limit(2));
 if(page.docs.length!==1)throw Error('COMPENSATION_RESIDENCE_HISTORY');
 const r=page.docs[0].data();
 if(!validKingdom(r.from)||r.from===k.id||r.to!==k.id||r.atMs!==k.lastTransferAtMs)throw Error('COMPENSATION_RESIDENCE_HISTORY');
 return r.from as KingdomId;
}
async function compensationEligible(tx:Transaction,uid:string,s:State,c:Campaign){
 const k=s.kingdom;
 const former=c.spec.scope==='KINGDOM'&&c.approvedAtMs!==null&&k&&k.assignedAtMs<=c.approvedAtMs&&k.lastTransferAtMs!==null&&k.lastTransferAtMs>c.approvedAtMs?await compensationFormerRealm(tx,uid,s):undefined;
 return eligibility(c,uid,s,former);
}
export const getCompensations=playerCall('getCompensations',async request=>{
 const uid=guard(request.auth);object(request.data,[]);
 try{return await scopedTransaction(uid,async tx=>{
  const [raw,idx,h]=await Promise.all([readPlayerDoc(tx,stateRef(uid)),tx.get(compensationIndexRef()),tx.get(compensationHistoryRef(uid))]),now=Date.now();
  if(requiresSync(raw))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  const state=readPlayer(raw,now),index=checkActiveCampaigns(idx.data()),history=checkClaimHistory(h.data(),uid);
  const candidates=index.ids.filter(x=>x.endsAtMs>now);
  const docs=await Promise.all(candidates.map(x=>tx.get(compensationRef(x.id))));
  const available=[];
  for(let i=0;i<docs.length;i++){
   const c=checkCampaign(docs[i].data(),candidates[i].id);
   if(c.endsAtMs!==candidates[i].endsAtMs||c.revokedBy!==null||c.approvedBy===null)throw Error('COMPENSATION_INTEGRITY');
   if(!await compensationEligible(tx,uid,state,c))continue;
   const prior=await tx.get(compensationReceiptRef(uid,c.id));
   if(prior.exists)checkReceipt(prior.data(),uid,c,state.revision);
   available.push(publicCampaign(c,now,prior.exists));
  }
  return {serverTimeMs:now,playerRevision:state.revision,unclaimed:available.filter(c=>c.phase==='OPEN').length,available:available.sort((a,b)=>a.endsAtMs!-b.endsAtMs!||a.id.localeCompare(b.id)),history:history.receipts.slice().reverse()};
 });}catch(e){return compensationFailure(e);}
});
export const claimCompensation=playerCall('claimCompensation',async request=>{
 const uid=guard(request.auth),input=object(request.data,['campaignId','expectedRevision']);
 if(!campaignId(input.campaignId)||typeof input.expectedRevision!=='number'||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)throw new HttpsError('invalid-argument','COMPENSATION_INVALID_COMMAND');
 const id=input.campaignId;
 try{return await scopedTransaction(uid,async tx=>{
  const p=stateRef(uid),r=compensationReceiptRef(uid,id),h=compensationHistoryRef(uid),[raw,cDoc,prior,hDoc]=await Promise.all([readPlayerDoc(tx,p),tx.get(compensationRef(id)),tx.get(r),tx.get(h)]),now=Date.now();
  if(requiresSync(raw))throw new HttpsError('failed-precondition','SYNC_REQUIRED');
  if(!cDoc.exists)throw Error('COMPENSATION_NOT_AVAILABLE');
  const old=readPlayer(raw,now),c=checkCampaign(cDoc.data(),id),history=checkClaimHistory(hDoc.data(),uid);
  if(prior.exists){
   const receipt=checkReceipt(prior.data(),uid,c,old.revision),audit=await tx.get(compensationAuditRef(c,receipt));
   if(!audit.exists||JSON.stringify(checkReceipt(audit.data(),uid,c,old.revision))!==JSON.stringify(receipt))throw Error('COMPENSATION_INTEGRITY');
   return {serverTimeMs:now,playerRevision:old.revision,receipt,replayed:true};
  }
  if(campaignPhase(c,now)!=='OPEN'||!await compensationEligible(tx,uid,old,c))throw Error('COMPENSATION_NOT_AVAILABLE');
  if(old.revision!==input.expectedRevision)throw Error('COMPENSATION_REVISION_CONFLICT');
  // Preserve the chronological order of due work and field transactions. The client can refresh
  // and claim again; an existing receipt always replays even when unrelated work is due.
  if(old.jobs.some(j=>j.endsAtMs<=now)||old.vip.activeUntilMs>old.production.atMs&&old.vip.activeUntilMs<=now||wildPending(old,now)||dueMarches(old,now).length||old.rallyDuty?.returnAtMs===null&&old.rallyDuty.arriveAtMs!==null&&old.rallyDuty.arriveAtMs<=now)throw Error('COMPENSATION_SYNC_REQUIRED');
  // A compensation is not a gameplay accomplishment. Do not complete jobs, change
  // activity counters or grant palace/occasion points while issuing the exact virtual gift.
  const state=structuredClone(old),before={...state.resources};
  grantGift(state,c.spec.reward);state.revision++;
  const receipt=receiptOf(c,uid,now,state.revision),nextHistory=appendClaim(history,receipt,uid);
  recordTreasury(state,before,receipt.id,'COMPENSATION',c.id,Math.max(now,state.production.atMs));assertPlayerIntegrity(state);
  writePlayer(tx,p,state);
  tx.create(r,receipt);tx.create(compensationAuditRef(c,receipt),receipt);tx.set(h,nextHistory);
  return {serverTimeMs:now,playerRevision:state.revision,receipt,replayed:false};
 });}catch(e){return compensationFailure(e);}
});

// Local operator-only coordination. Never an onCall endpoint or production scheduler.
function operationsLocalGuard(){
 demoGuard();
 if(!['127.0.0.1:8080','localhost:8080'].includes(process.env.FIRESTORE_EMULATOR_HOST??'')||!['127.0.0.1:9099','localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST??''))throw Error('MAINTENANCE_LOCAL_ONLY');
}
function laneRef(lane:Lane){return db.collection(realmCollection()).doc('demo-operations').collection('maintenanceLanes').doc(lane.id);}
async function runLane(lane:Lane,batch:number):Promise<Record<string,number>>{
 switch(lane.worker){
  case 'CITY':return runCityDeadlineBatch(lane.realm!,batch);
  case 'RALLY':return runRallyDeadlineBatch(lane.realm!,batch);
  case 'SUPPORT':return runSupportReturnBatch(lane.realm!,batch);
  case 'WORLD':{const base=await runWorldDeadlineBatch(lane.realm!,batch),remaining=Math.min(TRAFFIC_RULES.cleanupBatch,batch-base.examined);if(remaining<=0)return base;const traffic=await runVisibleRouteCleanup(lane.realm!,remaining);return {...base,...traffic,examined:base.examined+traffic.visualExamined};}
  case 'GOVERNANCE':return runGovernanceDeadlineBatch(lane.realm!,batch);
  case 'PERSONAL':return runPersonalDeadlineBatch(lane.realm!,batch);
  case 'COMPENSATION':return pruneCompensations();
 }
}
async function runMaintenanceTick(maxLanes=MAX_LANES_PER_TICK,batch=MAX_MAINTENANCE_BATCH){
 operationsLocalGuard();return maintenanceTick(maxLanes,batch);
}
type SchedulerFence={slot:number;epoch:number;token:string};
function schedulerRef(){return db.collection(realmCollection()).doc('demo-operations').collection('scheduler').doc('stageMaintenance');}
async function maintenanceTick(maxLanes:number,batch:number,exclude:ReadonlySet<string>=new Set(),fence?:SchedulerFence,lanes:readonly Lane[]=LANES){
 if(!Number.isSafeInteger(maxLanes)||maxLanes<1||maxLanes>MAX_LANES_PER_TICK||!Number.isSafeInteger(batch)||batch<1||batch>MAX_MAINTENANCE_BATCH)throw Error('MAINTENANCE_INVALID_LIMIT');
 const token=randomUUID();
 const selected=await runViewTransaction(async tx=>{
  const state=fence?readScheduler((await tx.get(schedulerRef())).data()):null;
  const docs=await Promise.all(lanes.map(l=>tx.get(laneRef(l)))),now=Date.now();
  if(fence&&(!schedulerProject(process.env)||!ownsScheduler(state,fence.slot,fence.epoch,fence.token,now)))throw Error('STAGE_SCHEDULER_LEASE_LOST');
  const invalid:string[]=[],valid=lanes.flatMap((lane,i)=>{
   try{return [{lane,state:readLane(lane,docs[i].data())}];}catch{invalid.push(lane.id);return [];}
  });
  const due=valid.filter(x=>!exclude.has(x.lane.id)&&eligibleAt(x.state)<=now).sort((a,b)=>eligibleAt(a.state)-eligibleAt(b.state)||a.lane.id.localeCompare(b.lane.id));
  const claims=due.slice(0,maxLanes).map(({lane,state})=>({lane,state:claimLane(lane,state,token,now)!}));
  for(const c of claims)tx.set(laneRef(c.lane),c.state);
  return {claims,invalid,remainingDue:due.length-claims.length};
 });
 const results=await Promise.all(selected.claims.map(async ({lane,state})=>{
  let counts:Record<string,number>|null=null;
  try{counts=await runLane(lane,batch);}catch(e){console.error('MAINTENANCE_LANE_WORKER_FAILED',lane.id,e instanceof Error?e.message.slice(0,160):'UNKNOWN');}
  try{
   const updated=await runViewTransaction(async tx=>{
    const ref=laneRef(lane),d=await tx.get(ref),prior=readLane(lane,d.data()),next=finishLane(lane,prior,state.epoch,token,Date.now(),counts,batch);
    if(next)tx.set(ref,next);return next;
   });
   return {id:lane.id,epoch:state.epoch,status:!updated?'LEASE_LOST':updated.lastFailure?'RETRY':'OK',counts};
  }catch(e){console.error('MAINTENANCE_LANE_FINISH_FAILED',lane.id,e instanceof Error?e.message.slice(0,160):'UNKNOWN');return {id:lane.id,epoch:state.epoch,status:'CHECKPOINT_FAILED',counts};}
 }));
 return {serverTimeMs:Date.now(),results,invalid:selected.invalid,remainingDue:selected.remainingDue};
}
async function maintenanceHealth(){
 operationsLocalGuard();
 const [docs,calendars]=await Promise.all([Promise.all(LANES.map(l=>laneRef(l).get())),Promise.all(KINGDOMS.map(k=>calendarRefFor(k.id).get()))]),now=Date.now();
 const content=KINGDOMS.map((k,i)=>{
  try{
   if(!calendars[i].exists)return {realm:k.id,revision:0,status:'DEFAULT_ROTATION',coverageUntilMs:null};
   const config=checkCalendar(calendars[i].data()),end=config.windows.at(-1)?.endAtMs??0;
   return {realm:k.id,revision:config.revision,status:end<=now?'COVERAGE_EXPIRED':end-now<=7*NOTICE_MS?'COVERAGE_ENDING':'PUBLISHED',coverageUntilMs:end||null};
  }catch{return {realm:k.id,status:'INTEGRITY_ERROR'};}
 });
 return {serverTimeMs:now,content,lanes:LANES.map((lane,i)=>{
  try{const s=readLane(lane,docs[i].data());return {...lane,...s,lease:s.lease?{untilMs:s.lease.untilMs}:null,status:s.lease?s.lease.untilMs<=now?'RECOVERABLE':'RUNNING':s.lastFailure?'DEGRADED':s.epoch===0?'NEW':eligibleAt(s)<=now?'DUE':'WAITING'};}catch{return {...lane,status:'INTEGRITY_ERROR'};}
 })};
}
export const internalScheduledMaintenance={runMaintenanceTick,maintenanceHealth};
// Cloud Scheduler is an additional opt-in on the closed stage project only.
// No client can choose a lane, tick time, limits, token or operational identity.
async function runStageScheduled(event:{jobName?:unknown;scheduleTime?:unknown}){
 const project=schedulerProject(process.env);if(!project)throw Error('STAGE_SCHEDULER_DISABLED');
 const token=randomUUID(),slot=eventSlot(project,event,Date.now()),ref=schedulerRef();
 const lanes=lanesFor(await activeMaintenanceRealms());
 const claimed=await runViewTransaction(async tx=>{
  const now=Date.now(),prior=readScheduler((await tx.get(ref)).data()),next=claimScheduler(prior,slot,token,now);
  if(next)tx.set(ref,next);return next;
 });
 if(!claimed)return {status:'DUPLICATE_OR_BUSY' as const};
 const fence={slot,epoch:claimed.epoch,token},seen=new Set<string>(),invalid=new Set<string>();
 const summary:ScheduleSummary={waves:0,attempted:0,succeeded:0,failed:0,invalid:0,degraded:0,leased:0,saturated:0,remainingDue:0,examined:0,cutoff:false};
 try{
  for(let wave=0;wave<SCHEDULER_MAX_WAVES;wave++){
   if(Date.now()-claimed.startedAtMs>=SCHEDULER_SOFT_MS){summary.cutoff=true;break;}
   const tick=await maintenanceTick(MAX_LANES_PER_TICK,SCHEDULER_BATCH,seen,fence,lanes);
   summary.waves++;
   for(const id of tick.invalid)invalid.add(id);
   summary.remainingDue=tick.remainingDue;
   for(const r of tick.results){
    seen.add(r.id);summary.attempted++;if(r.status==='OK')summary.succeeded++;else summary.failed++;
    summary.examined+=r.counts?.examined??0;
    // Compensation scans its fixed small active index, not a limited deadline query.
    if(!r.id.endsWith('-COMPENSATION')&&(r.counts?.examined??0)>=SCHEDULER_BATCH)summary.saturated++;
   }
   if(tick.remainingDue===0)break;
  }
  // Health includes lanes left in backoff or with a previous lease, even when not selected this minute.
  const health=await Promise.all(lanes.map(l=>laneRef(l).get())),observedAt=Date.now();
  summary.remainingDue=0;
  for(const [i,lane] of lanes.entries()){
   try{
    const state=readLane(lane,health[i].data());
    if(state.lastFailure)summary.degraded++;
    if(state.lease)summary.leased++;
    if(!seen.has(lane.id)&&eligibleAt(state)<=observedAt)summary.remainingDue++;
   }catch{invalid.add(lane.id);}
  }
  summary.invalid=invalid.size;
  const safe=checkSummary(summary);
  const committed=await runViewTransaction(async tx=>{
   const prior=readScheduler((await tx.get(ref)).data()),next=finishScheduler(prior,slot,claimed.epoch,token,Date.now(),safe);
   if(next)tx.set(ref,next);return !!next;
  });
  if(!committed)throw Error('STAGE_SCHEDULER_LEASE_LOST');
  console.info('BTT_STAGE_SCHEDULER',JSON.stringify({slot,epoch:claimed.epoch,...safe}));
  return {status:'FINISHED' as const,summary:safe};
 }catch(e){
  // Never manufacture a successful heartbeat. A crashed run is recovered after its lease.
  console.error('BTT_STAGE_SCHEDULER_FAILED',slot,claimed.epoch);
  throw e;
 }
}
export const getStageStatus=playerCall('getStageStatus',async request=>{
 guard(request.auth);object(request.data,[]);if(access(process.env).mode!=='STAGE')throw new HttpsError('failed-precondition','STAGE_ONLY');
 const enabled=!!schedulerProject(process.env);
 return schedulerView(enabled,enabled?(await schedulerRef().get()).data():undefined,Date.now());
});
export const internalStageOperations={async runMaintenanceTick(maxLanes=MAX_LANES_PER_TICK,batch=MAX_MAINTENANCE_BATCH){if(access(process.env).mode!=='STAGE')throw Error('STAGE_ONLY');return maintenanceTick(maxLanes,batch,new Set(),undefined,lanesFor(await activeMaintenanceRealms()));},runStageScheduled};
// Only the isolated explicitly enabled deployment discovers a scheduler trigger.
// Dynamic require keeps the local council runtime and previous emulators isolated.
export const stageMaintenance=schedulerProject(process.env)?
 (require('firebase-functions/v2/scheduler') as typeof import('firebase-functions/v2/scheduler')).onSchedule({
  region:SCHEDULER_REGION,schedule:'* * * * *',timeZone:'UTC',timeoutSeconds:120,maxInstances:1,concurrency:1,retryCount:0
 },async event=>{await runStageScheduled(event);}):undefined;

// Separate content operator allowlist; drafts are private, reviewed, and only then active.
function calendarAdminGuard(actor:string,role:'ISSUER'|'REVIEWER'|'AUDITOR'){
 adminCompensationGuard(actor,role,'BTT_DEMO_CONTENT_ROLES');
}
function calendarDraftRef(realm:KingdomId,id:string){return realmDoc(realm).collection('calendarDrafts').doc(id);}
function calendarPublicationRef(realm:KingdomId,id:string){return realmDoc(realm).collection('calendarPublications').doc(id);}
function calendarRefFor(realm:KingdomId){return realmDoc(realm).collection('configuration').doc('royalOccasions');}
function contentIdentity(realm:unknown,id:unknown):asserts realm is KingdomId{
 if(!validKingdom(realm)||!fixedRealm(realm)||!campaignId(id))throw Error('CONTENT_INVALID_DRAFT');
}
async function draftCalendar(actor:string,realm:KingdomId,id:string,expected:number,requested:unknown){
 calendarAdminGuard(actor,'ISSUER');contentIdentity(realm,id);
 return runViewTransaction(tx=>realmScope.run(realm,async()=>{
  const ref=calendarDraftRef(realm,id),[old,active,court]=await Promise.all([tx.get(ref),tx.get(calendarRefFor(realm)),tx.get(royalCourtRef())]);
  if(old.exists){
   const draft=readCalendarDraft(old.data(),id,realm);
   if(draft.issuer!==actor||draft.expectedRevision!==expected||!Array.isArray(requested)||requested.length!==draft.requested.length||!requested.every((w,i)=>w&&Object.keys(w).length===3&&w.template===draft.requested[i].template&&w.startAtMs===draft.requested[i].startAtMs&&w.endAtMs===draft.requested[i].endAtMs))throw Error('CONTENT_ID_REUSED');
   return {draft,replayed:true};
  }
  const draft=newCalendarDraft(id,realm,actor,expected,requested,Date.now(),active.exists?checkCalendar(active.data()):undefined,court.exists?storedCourt(court.data()).patronage:undefined);
  tx.create(ref,draft);return {draft,replayed:false};
 }));
}
async function approveCalendar(actor:string,realm:KingdomId,id:string){
 calendarAdminGuard(actor,'REVIEWER');contentIdentity(realm,id);
 return runViewTransaction(tx=>realmScope.run(realm,async()=>{
  const target=calendarRefFor(realm),pub=calendarPublicationRef(realm,id),[raw,prior,old,court]=await Promise.all([tx.get(calendarDraftRef(realm,id)),tx.get(pub),tx.get(target),tx.get(royalCourtRef())]);
  if(!raw.exists)throw Error('CONTENT_DRAFT_NOT_FOUND');
  const draft=readCalendarDraft(raw.data(),id,realm);if(draft.issuer===actor)throw Error('CONTENT_SEPARATION_REQUIRED');
  if(prior.exists)return {publication:readPublication(prior.data(),id,realm),replayed:true};
  const publication=publishCalendar(draft,actor,Date.now(),old.exists?checkCalendar(old.data()):undefined,court.exists?storedCourt(court.data()).patronage:undefined);
  tx.create(pub,publication);tx.set(target,publication.calendar);return {publication,replayed:false};
 }));
}
async function inspectCalendar(actor:string,realm:KingdomId,id:string){
 calendarAdminGuard(actor,'AUDITOR');contentIdentity(realm,id);
 return runViewTransaction(async tx=>{
  const [raw,prior,active]=await Promise.all([tx.get(calendarDraftRef(realm,id)),tx.get(calendarPublicationRef(realm,id)),tx.get(calendarRefFor(realm))]);
  if(!raw.exists)throw Error('CONTENT_DRAFT_NOT_FOUND');
  return {draft:readCalendarDraft(raw.data(),id,realm),publication:prior.exists?readPublication(prior.data(),id,realm):null,activeRevision:active.exists?checkCalendar(active.data()).revision:0};
 });
}
export const internalContentAdmin={draftCalendar,approveCalendar,inspectCalendar};
