// Server-only strategy village domain. The legacy 4-house movement data stays
// intact; all new strategy state lives in a separate namespace. One existing
// callable handles the requests. There is no client-side authoritative economy.
import {DomainError} from './allocation.mjs';
import {PRODUCTION_ACTIONS,PRODUCTION_CATALOG,productionHasSite,validProductionSite,productionClock,settleProduction,projectProduction,mutateProduction} from './production.mjs';
import {STARTER_PACK_ACTION,projectStarterPack,claimStarterPack} from './starter-pack.mjs';
import {MARKET_ACTIONS,isMarketAction,validateMarketRequest,projectMarket,mutateMarket,marketReceipt} from './market.mjs';
import {DAILY_ACTION,validateDailyRequest,projectDaily,recordDaily,mutateDaily,dailyReceipt} from './daily-life.mjs';
import {RESIDENT_ACTION,RESIDENT_HOME_COUNT,validateResidentRequest,projectResidentRequest,mutateResidentRequest,residentReceipt} from './resident-request.mjs';
export const STRATEGY_CAPACITY=100;
export const NPC_HOME_COUNT=RESIDENT_HOME_COUNT;
export const MAX_HOME_LEVEL=10;
export const MAX_FARM_LEVEL=3;
const STRATEGY_SCHEMA=2;
const REG='lotv_strategy_v2_allocator/current';
const PLAYER=uid=>'lotv_strategy_v2_players/'+uid;
const VILLAGE=n=>'lotv_strategy_v2_villages/'+villageId(n);
const villageId=n=>'village-'+String(n).padStart(6,'0');
const names=[['عين الوادي','Ayn Al-Wadi'],['وادي النخيل','Palm Valley'],['سهل السدر','Sidr Plain'],['قرية النبع','The Spring'],['دار القافلة','Caravan Haven']];
const err=(c,m)=>{throw new DomainError(c,m);};
const START=Object.freeze({gold:500,wood:400,stone:400,marble:80});
const cost=(gold,wood,stone,marble=0)=>Object.freeze({gold,wood,stone,marble});
// Starter economy only; adjustable server-side after the owner reviews the
// progression. No actual money, ads, external payment or client-supplied price.
export const STRATEGY_PRICES=Object.freeze({
  home:Object.freeze([cost(10,20,20),cost(30,45,50),cost(75,90,100),cost(150,150,160,20),cost(300,250,270,60),cost(360,300,330,75),cost(430,360,400,90),cost(510,430,480,110),cost(610,510,570,130),cost(720,610,690,160)]),
  farm:Object.freeze([cost(15,20,8),cost(35,45,18),cost(75,75,40)]),
  expand:cost(35,35,45),
  production:PRODUCTION_CATALOG
});
const ownKeys=Object.keys(START);
const readActions=['enter','snapshot'];
const privateActions=[...PRODUCTION_ACTIONS,STARTER_PACK_ACTION,...MARKET_ACTIONS,DAILY_ACTION,RESIDENT_ACTION];
const constructionActions=['build','upgrade','farm','expand'];
const PROFILE_ACTION='profile';
export const PROFILE_AVATARS=Object.freeze(['default','road-companion','royal-warrior','wolf-knight','sun-knight']);
const avatarValid=id=>typeof id==='string'&&PROFILE_AVATARS.includes(id);
const avatarOf=record=>record.avatarId??'default';
const generatedName=(ordinal,seat)=>`فارس ${String(ordinal).padStart(6,'0')}-${String(seat+1).padStart(3,'0')}`;
const requestIdValid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(id);
// Revision remains the primary permanent stale-replay guard. Keep a compact
// recent ID ring on the same document as an additional misuse guard; no new
// request documents or Firestore operations are needed.
const REQUEST_HISTORY_LIMIT=64;
// Instance-local routing hints only. Never store user/auth records, balances,
// receipts, ownership, or village document data. Every request still reads
// and validates the live player and village in a single transaction.
const ROUTE_HINT_LIMIT=512;
const ROUTE_HINT_TTL_MS=60_000;
const storeRouteHints=new WeakMap();
function routeHints(store){
 let hints=storeRouteHints.get(store);
 if(!hints){hints=new Map();storeRouteHints.set(store,hints);}
 return hints;
}
function hintedOrdinal(hints,uid,nowMs){
 const entry=hints.get(uid);
 if(!entry)return null;
 if(nowMs<entry.at||nowMs-entry.at>=ROUTE_HINT_TTL_MS){hints.delete(uid);return null;}
 return entry.ordinal;
}
function rememberOrdinal(hints,uid,ordinal,nowMs){
 if((hints.get(uid)?.at??-1)>nowMs)return;
 hints.delete(uid);
 if(!Number.isSafeInteger(ordinal)||ordinal<1)return;
 hints.set(uid,{ordinal,at:nowMs});
 if(hints.size>ROUTE_HINT_LIMIT) hints.delete(hints.keys().next().value);
}
function validUid(uid){if(typeof uid!=='string'||!uid||uid.length>128||/[\/\p{C}]/u.test(uid))err('unauthenticated','AUTH_REQUIRED');}
function validName(name){
 if(typeof name!=='string'||name.length>100)err('invalid-argument','NAME_INVALID');
 const n=name.normalize('NFKC').trim().replace(/ +/g,' ');
 if([...n].length<2||[...n].length>28||!/^[\p{Script=Arabic}\p{Script=Latin}\p{N}]+(?:[ -][\p{Script=Arabic}\p{Script=Latin}\p{N}]+)*$/u.test(n)||/[\p{C}]/u.test(n))err('invalid-argument','NAME_INVALID');
 return n;
}
function validateRequest(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.action!=='string')err('invalid-argument','ACTION_INVALID');
 const action=raw.action;
 if(![...readActions,...constructionActions,...privateActions,PROFILE_ACTION].includes(action))err('invalid-argument','ACTION_INVALID');
 const keys=action==='enter'?['action','name','autoName']:action==='snapshot'?['action']:['action','requestId','expectedRevision',...(productionHasSite(action)?['site']:[]),...(isMarketAction(action)?['good','marketVersion']:[]),...(action===DAILY_ACTION?['task','dailyVersion','dailyDay']:[]),...(action===RESIDENT_ACTION?['contractId','residentIndex','contractDay','contractVersion']:[]),...(action===PROFILE_ACTION?['name','avatarId']:[])];
 if(Object.keys(raw).some(k=>!keys.includes(k)))err('invalid-argument','ACTION_FIELDS_INVALID');
 if(action==='enter'&&Object.hasOwn(raw,'autoName')&&(raw.autoName!==true||raw.name!=null))err('invalid-argument','AUTO_NAME_INVALID');
 if(!readActions.includes(action)){
  if(!requestIdValid(raw.requestId)||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)err('invalid-argument','ACTION_INVALID');
  if(productionHasSite(action)&&!validProductionSite(raw.site))err('invalid-argument','PRODUCTION_SITE_INVALID');
  if(isMarketAction(action))validateMarketRequest(raw);
  if(action===DAILY_ACTION)validateDailyRequest(raw);
  if(action===RESIDENT_ACTION)validateResidentRequest(raw);
  if(action===PROFILE_ACTION){validName(raw.name);if(!avatarValid(raw.avatarId))err('invalid-argument','AVATAR_INVALID');}
 }
 return action===PROFILE_ACTION?{...raw,name:validName(raw.name)}:raw;
}
function makeVillage(ordinal){
 const [ar,en]=names[(ordinal-1)%names.length];const suffix=ordinal>names.length?' '+ordinal:'';
 return {schemaVersion:STRATEGY_SCHEMA,id:villageId(ordinal),ordinal,nameAr:ar+suffix,nameEn:en+suffix,revision:0,memberCount:0,slots:Array.from({length:STRATEGY_CAPACITY},()=>null)};
}
function validLevels(slot){return slot&&Number.isInteger(slot.homeTier)&&slot.homeTier>=0&&slot.homeTier<=MAX_HOME_LEVEL&&Number.isInteger(slot.farmTier)&&slot.farmTier>=0&&slot.farmTier<=MAX_FARM_LEVEL&&typeof slot.expanded==='boolean';}
function assertVillage(v){
 if(!v||v.schemaVersion!==STRATEGY_SCHEMA||!Number.isInteger(v.ordinal)||v.ordinal<1||v.id!==villageId(v.ordinal)||!Array.isArray(v.slots)||v.slots.length!==STRATEGY_CAPACITY||!Number.isInteger(v.revision)||v.revision<0||!Number.isInteger(v.memberCount)||v.memberCount!==v.slots.filter(Boolean).length||v.slots.some(s=>s&&(!validLevels(s)||typeof s.uid!=='string'||typeof s.name!=='string'||!avatarValid(avatarOf(s)))))err('failed-precondition','VILLAGE_STATE_INVALID');
}
function assertMember(p,v,uid){
 if(!p||p.status!=='active'||p.schemaVersion!==STRATEGY_SCHEMA||!Number.isInteger(p.seat)||p.seat<0||p.seat>=STRATEGY_CAPACITY||p.ordinal!==v.ordinal||v.slots[p.seat]?.uid!==uid||!validLevels(p)||!p.resources||ownKeys.some(k=>!Number.isSafeInteger(p.resources[k])||p.resources[k]<0)||!Number.isSafeInteger(p.revision)||p.revision<0)err('permission-denied','MEMBERSHIP_INVALID');
 const slot=v.slots[p.seat];
 if(slot.homeTier!==p.homeTier||slot.farmTier!==p.farmTier||slot.expanded!==p.expanded||slot.name!==p.name||!avatarValid(avatarOf(p))||avatarOf(slot)!==avatarOf(p))err('failed-precondition','MEMBERSHIP_OUT_OF_SYNC');
}
function response(p,v,nowMs,receipt=null){
 return {schemaVersion:STRATEGY_SCHEMA,villageId:v.id,villageName:{ar:v.nameAr,en:v.nameEn},capacity:STRATEGY_CAPACITY,npcHomes:NPC_HOME_COUNT,revision:v.revision,memberCount:v.memberCount,ownSeat:p.seat,ownRevision:p.revision,profile:{name:p.name,avatarId:avatarOf(p)},resources:{...p.resources,wheat:p.resources.wheat??0},catalog:STRATEGY_PRICES,
  serverTimeMs:nowMs,production:projectProduction(p,nowMs),starterPack:projectStarterPack(p),market:projectMarket(p,nowMs),dailyLife:projectDaily(p,nowMs),residentRequest:projectResidentRequest(p,nowMs),
  plots:v.slots.map((s,i)=>s?{seat:i,name:s.name,avatarId:avatarOf(s),homeTier:s.homeTier,farmTier:s.farmTier,expanded:s.expanded}:null),receipt};
}
function requestHistory(p){
 const ids=p.recentRequestIds??[];
 if(!Array.isArray(ids)||ids.length>REQUEST_HISTORY_LIMIT||ids.some(id=>!requestIdValid(id))||(p.lastRequestId!==undefined&&!requestIdValid(p.lastRequestId)))err('failed-precondition','REQUEST_HISTORY_INVALID');
 return [...new Set([...ids,...(p.lastRequestId?[p.lastRequestId]:[])])];
}
function exactReplay(p,raw){
 // Old strategy-v2 writes have no lastExpectedRevision/lastSite fields.
 return p.lastAction===raw.action&&(p.lastSite??null)===(raw.site??null)&&
  (p.lastGood??null)===(raw.good??null)&&(p.lastMarketVersion??null)===(raw.marketVersion??null)&&
  (p.lastDailyTask??null)===(raw.task??null)&&(p.lastDailyVersion??null)===(raw.dailyVersion??null)&&(p.lastDailyDay??null)===(raw.dailyDay??null)&&
  (p.lastResidentContractId??null)===(raw.contractId??null)&&(p.lastResidentIndex??null)===(raw.residentIndex??null)&&(p.lastResidentDay??null)===(raw.contractDay??null)&&(p.lastResidentVersion??null)===(raw.contractVersion??null)&&
  (p.lastProfileName??null)===(raw.action===PROFILE_ACTION?raw.name:null)&&
  (p.lastProfileAvatarId??null)===(raw.action===PROFILE_ACTION?raw.avatarId:null)&&
  (p.lastExpectedRevision??p.revision-1)===raw.expectedRevision;
}
function mutationReceipt(raw,replayed,details=null){
 const receipt={requestId:raw.requestId,action:raw.action,replayed,...(raw.site?{site:raw.site}:{})};
 if(isMarketAction(raw.action))return {...receipt,marketTrade:marketReceipt(raw,details)};
 if(raw.action===DAILY_ACTION)return {...receipt,dailyClaim:dailyReceipt(raw,details)};
 if(raw.action===RESIDENT_ACTION)return {...receipt,residentDelivery:residentReceipt(raw,details)};
 if(raw.action==='collect_production'){
  const def=PRODUCTION_CATALOG.sites[raw.site];
  if(!details||details.resource!==def.resource||!Number.isSafeInteger(details.amount)||details.amount<=0||details.amount>def.capacity)err('failed-precondition','PRODUCTION_RECEIPT_INVALID');
  return {...receipt,resource:details.resource,amount:details.amount};
 }
 return receipt;
}
function mutate(p,raw,nowMs){
 let next,details=null;
 if(raw.action===PROFILE_ACTION){
  // Profile edits do not settle production, advance daily tasks, spend goods, or change membership.
  next={...p,name:raw.name,avatarId:raw.avatarId};
 }else if(raw.action===RESIDENT_ACTION){
  const result=mutateResidentRequest(p,raw,nowMs);next=result.next;details=result.details;
 }else if(raw.action===DAILY_ACTION){
  const result=mutateDaily(p,raw,nowMs);next=result.next;details=result.details;
 }else if(raw.action===STARTER_PACK_ACTION){
  next=claimStarterPack({...p,production:settleProduction(p,nowMs)},nowMs);
 }else if(isMarketAction(raw.action)){
  const result=mutateMarket({...p,production:settleProduction(p,nowMs)},raw,nowMs);next=result.next;details=result.details;
 }else if(PRODUCTION_ACTIONS.includes(raw.action)){
  const result=mutateProduction(p,raw,nowMs);next=result.next;details=result.details??null;
 }else{
  let price;
  next={...p,resources:{...p.resources},production:settleProduction(p,nowMs)};
  switch(raw.action){
   case 'build':
    if(p.homeTier!==0)err('failed-precondition','HOME_ALREADY_BUILT');
    price=STRATEGY_PRICES.home[0];next.homeTier=1;break;
   case 'upgrade':
    if(p.homeTier<1||p.homeTier>=MAX_HOME_LEVEL)err('failed-precondition','HOME_LEVEL_INVALID');
    price=STRATEGY_PRICES.home[p.homeTier];next.homeTier=p.homeTier+1;break;
   case 'expand':
    if(p.homeTier<1||p.expanded)err('failed-precondition','EXPANSION_INVALID');
    price=STRATEGY_PRICES.expand;next.expanded=true;break;
   case 'farm':
    if(p.homeTier<1||!p.expanded||p.farmTier>=MAX_FARM_LEVEL)err('failed-precondition','FARM_EXPANSION_REQUIRED');
    price=STRATEGY_PRICES.farm[p.farmTier];next.farmTier=p.farmTier+1;
    // Whole minutes were settled at the old rate. Start a fresh partial
    // minute so a historic interval cannot be revalued at the upgraded rate.
    next.production.sites.farm.lastAtMs=Math.max(nowMs,next.production.sites.farm.lastAtMs);
    break;
   default:err('invalid-argument','ACTION_INVALID');
  }
  if(ownKeys.some(k=>p.resources[k]<price[k]))err('resource-exhausted','RESOURCES_INSUFFICIENT');
  for(const k of ownKeys)next.resources[k]-=price[k];
 }
 if(raw.action!==PROFILE_ACTION)next=recordDaily(next,raw.action,details,nowMs);
 if(p.revision===Number.MAX_SAFE_INTEGER)err('failed-precondition','REVISION_LIMIT');
 return {next:{...next,revision:p.revision+1,lastRequestId:raw.requestId,lastAction:raw.action,lastSite:raw.site??null,lastGood:raw.good??null,lastMarketVersion:raw.marketVersion??null,lastDailyTask:raw.task??null,lastDailyVersion:raw.dailyVersion??null,lastDailyDay:raw.dailyDay??null,lastResidentContractId:raw.contractId??null,lastResidentIndex:raw.residentIndex??null,lastResidentDay:raw.contractDay??null,lastResidentVersion:raw.contractVersion??null,lastExpectedRevision:raw.expectedRevision,lastProfileName:raw.action===PROFILE_ACTION?raw.name:null,lastProfileAvatarId:raw.action===PROFILE_ACTION?raw.avatarId:null,lastReceiptDetails:details,
  recentRequestIds:[...requestHistory(p),raw.requestId].slice(-REQUEST_HISTORY_LIMIT)},details};
}
// Config is a non-request server-only argument to permit deterministic domain
// tests. The callable supplies only store, authenticated UID and raw request.
// Capture the clock once, not once per Firestore transaction retry.
export async function strategyAction(store,uid,request,{now=Date.now}={}){
 validUid(uid);const raw=validateRequest(request),nowMs=productionClock(now());
 const hints=routeHints(store),hint=hintedOrdinal(hints,uid,nowMs);
 let confirmedOrdinal=null;
 const responseData=await store.run(async tx=>{
  confirmedOrdinal=null; // reset per transaction attempt; only remember after commit
  const pp=PLAYER(uid);
  const batch=hint!==null&&typeof tx.readMany==='function'
   ?await tx.readMany([pp,VILLAGE(hint)]):null;
  const p=batch?batch[0]:await tx.read(pp);
  if(p){
   if(p.status!=='active')err('permission-denied','ACCOUNT_UNAVAILABLE');
   if(!Number.isSafeInteger(p.ordinal)||p.ordinal<1)err('failed-precondition','MEMBERSHIP_INVALID');
   // A stale hint can never select a village or authorize membership.
   // If the current player's ordinal differs, fetch its authoritative village.
   const vp=VILLAGE(p.ordinal),v=batch&&p.ordinal===hint?batch[1]:await tx.read(vp);
   assertVillage(v);assertMember(p,v,uid);confirmedOrdinal=p.ordinal;
   if(readActions.includes(raw.action))return response(p,v,nowMs);
   // Exact repeat of the most recent mutation after a lost response is
   // idempotent. A different site/expected revision is not the same request.
   if(p.lastRequestId===raw.requestId){
    if(!exactReplay(p,raw))err('invalid-argument','REQUEST_ID_REUSED');
    return response(p,v,nowMs,mutationReceipt(raw,true,p.lastReceiptDetails));
   }
   if(p.revision!==raw.expectedRevision)err('failed-precondition','STRATEGY_STATE_CHANGED');
   if(requestHistory(p).includes(raw.requestId))err('invalid-argument','REQUEST_ID_REUSED');
   const {next,details}=mutate(p,raw,nowMs);
   const receipt=mutationReceipt(raw,false,details);
   // Hiring, assignments and resource claims are private. The shared
   // village document (and its public revision) need not be written.
   if(privateActions.includes(raw.action)){
    tx.write(pp,{...next,updatedAt:tx.serverTime()});
    return response(next,v,nowMs,receipt);
   }
   const slots=v.slots.slice();
   slots[p.seat]={...slots[p.seat],homeTier:next.homeTier,farmTier:next.farmTier,expanded:next.expanded,...(raw.action===PROFILE_ACTION?{name:next.name,avatarId:next.avatarId}:{})};
   const updated={...v,slots,revision:v.revision+1};
   tx.write(pp,{...next,updatedAt:tx.serverTime()});tx.write(vp,updated);
   return response(next,updated,nowMs,receipt);
  }
  if(raw.action!=='enter')err('failed-precondition','STRATEGY_ENTER_REQUIRED');
  if(raw.name==null&&raw.autoName!==true)return {schemaVersion:STRATEGY_SCHEMA,needsName:true};
  const explicitName=raw.autoName===true?null:validName(raw.name),alloc=await tx.read(REG);
  if(alloc&&alloc.schemaVersion!==STRATEGY_SCHEMA)err("failed-precondition","ALLOCATOR_SCHEMA_INVALID");
  const ordinal=alloc?.openVillage??1;
  if(!Number.isSafeInteger(ordinal)||ordinal<1||ordinal>999999)err('failed-precondition','ALLOCATION_INVALID');
  const vp=VILLAGE(ordinal),existing=await tx.read(vp),v=existing??makeVillage(ordinal);assertVillage(v);
  if(v.memberCount>=STRATEGY_CAPACITY)err('failed-precondition','ALLOCATOR_FULL');
  const seat=v.slots.findIndex(s=>s===null);
  if(seat<0)err('failed-precondition','ALLOCATOR_FULL');
  const name=explicitName??generatedName(ordinal,seat);
  // The inherited village home is level one for genuinely new players.
  // Existing level-zero records remain untouched and can build normally.
  const player={schemaVersion:STRATEGY_SCHEMA,status:'active',ordinal,seat,name,avatarId:'default',homeTier:1,farmTier:0,expanded:false,resources:{...START},revision:0};
  const slots=v.slots.slice();slots[seat]={uid,name,avatarId:'default',homeTier:1,farmTier:0,expanded:false};
  const updated={...v,slots,revision:v.revision+1,memberCount:v.memberCount+1};
  const na={schemaVersion:STRATEGY_SCHEMA,openVillage:updated.memberCount===STRATEGY_CAPACITY?ordinal+1:ordinal};
  tx.create(pp,{...player,createdAt:tx.serverTime()});
  if(existing)tx.write(vp,updated);else tx.create(vp,updated);
  if(alloc)tx.write(REG,na);else tx.create(REG,na);
  confirmedOrdinal=ordinal;
  return response(player,updated,nowMs);
 });
 rememberOrdinal(hints,uid,confirmedOrdinal,nowMs);
 return responseData;
}
