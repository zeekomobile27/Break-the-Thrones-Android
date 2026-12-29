// Server-only strategy village domain. The legacy 4-house movement data stays
// intact; all new strategy state lives in a separate namespace. One existing
// callable handles the requests. There is no client-side authoritative economy.
import {DomainError} from './allocation.mjs';
export const STRATEGY_CAPACITY=100;
export const NPC_HOME_COUNT=20;
export const MAX_HOME_LEVEL=5;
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
  home:Object.freeze([cost(10,20,20),cost(30,45,50),cost(75,90,100),cost(150,150,160,20),cost(300,250,270,60)]),
  farm:Object.freeze([cost(15,20,8),cost(35,45,18),cost(75,75,40)]),
  expand:cost(35,35,45)
});
const ownKeys=Object.keys(START);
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
 if(!['enter','snapshot','build','upgrade','farm','expand'].includes(action))err('invalid-argument','ACTION_INVALID');
 const keys=action==='enter'?['action','name']:action==='snapshot'?['action']:['action','requestId','expectedRevision'];
 if(Object.keys(raw).some(k=>!keys.includes(k)))err('invalid-argument','ACTION_FIELDS_INVALID');
 if(!['enter','snapshot'].includes(action)){
  if(typeof raw.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(raw.requestId)||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)err('invalid-argument','ACTION_INVALID');
 }
 return raw;
}
function makeVillage(ordinal){
 const [ar,en]=names[(ordinal-1)%names.length];const suffix=ordinal>names.length?' '+ordinal:'';
 return {schemaVersion:STRATEGY_SCHEMA,id:villageId(ordinal),ordinal,nameAr:ar+suffix,nameEn:en+suffix,revision:0,memberCount:0,slots:Array.from({length:STRATEGY_CAPACITY},()=>null)};
}
function validLevels(slot){return slot&&Number.isInteger(slot.homeTier)&&slot.homeTier>=0&&slot.homeTier<=MAX_HOME_LEVEL&&Number.isInteger(slot.farmTier)&&slot.farmTier>=0&&slot.farmTier<=MAX_FARM_LEVEL&&typeof slot.expanded==='boolean';}
function assertVillage(v){
 if(!v||v.schemaVersion!==STRATEGY_SCHEMA||!Number.isInteger(v.ordinal)||v.ordinal<1||v.id!==villageId(v.ordinal)||!Array.isArray(v.slots)||v.slots.length!==STRATEGY_CAPACITY||!Number.isInteger(v.revision)||v.revision<0||!Number.isInteger(v.memberCount)||v.memberCount!==v.slots.filter(Boolean).length||v.slots.some(s=>s&&(!validLevels(s)||typeof s.uid!=='string'||typeof s.name!=='string')))err('failed-precondition','VILLAGE_STATE_INVALID');
}
function assertMember(p,v,uid){
 if(!p||p.status!=='active'||p.schemaVersion!==STRATEGY_SCHEMA||!Number.isInteger(p.seat)||p.seat<0||p.seat>=STRATEGY_CAPACITY||p.ordinal!==v.ordinal||v.slots[p.seat]?.uid!==uid||!validLevels(p)||!p.resources||ownKeys.some(k=>!Number.isSafeInteger(p.resources[k])||p.resources[k]<0)||!Number.isSafeInteger(p.revision)||p.revision<0)err('permission-denied','MEMBERSHIP_INVALID');
 const slot=v.slots[p.seat];
 if(slot.homeTier!==p.homeTier||slot.farmTier!==p.farmTier||slot.expanded!==p.expanded||slot.name!==p.name)err('failed-precondition','MEMBERSHIP_OUT_OF_SYNC');
}
function response(p,v,receipt=null){
 return {schemaVersion:STRATEGY_SCHEMA,villageId:v.id,villageName:{ar:v.nameAr,en:v.nameEn},capacity:STRATEGY_CAPACITY,npcHomes:NPC_HOME_COUNT,revision:v.revision,memberCount:v.memberCount,ownSeat:p.seat,ownRevision:p.revision,resources:{...p.resources},catalog:STRATEGY_PRICES,
  plots:v.slots.map((s,i)=>s?{seat:i,name:s.name,homeTier:s.homeTier,farmTier:s.farmTier,expanded:s.expanded}:null),receipt};
}
function mutate(p,raw){
 let price,next={...p,resources:{...p.resources},revision:p.revision+1,lastRequestId:raw.requestId,lastAction:raw.action};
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
   price=STRATEGY_PRICES.farm[p.farmTier];next.farmTier=p.farmTier+1;break;
  default:err('invalid-argument','ACTION_INVALID');
 }
 if(ownKeys.some(k=>p.resources[k]<price[k]))err('resource-exhausted','RESOURCES_INSUFFICIENT');
 for(const k of ownKeys)next.resources[k]-=price[k];
 return next;
}
export async function strategyAction(store,uid,request){
 validUid(uid);const raw=validateRequest(request);
 return store.run(async tx=>{
  const pp=PLAYER(uid),p=await tx.read(pp);
  if(p){
   if(p.status!=='active')err('permission-denied','ACCOUNT_UNAVAILABLE');
   if(!Number.isSafeInteger(p.ordinal)||p.ordinal<1)err('failed-precondition','MEMBERSHIP_INVALID');
   const vp=VILLAGE(p.ordinal),v=await tx.read(vp);assertVillage(v);assertMember(p,v,uid);
   if(raw.action==='enter'||raw.action==='snapshot')return response(p,v);
   // Exact repeat after a lost response is idempotent; older requests with
   // stale expected revision are refused, even if their ID is replayed.
   if(p.lastRequestId===raw.requestId){
    if(p.lastAction!==raw.action)err('invalid-argument','REQUEST_ID_REUSED');
    return response(p,v,{requestId:raw.requestId,action:raw.action,replayed:true});
   }
   if(p.revision!==raw.expectedRevision)err('failed-precondition','STRATEGY_STATE_CHANGED');
   const next=mutate(p,raw),slots=v.slots.slice();
   slots[p.seat]={...slots[p.seat],homeTier:next.homeTier,farmTier:next.farmTier,expanded:next.expanded};
   const updated={...v,slots,revision:v.revision+1};
   tx.write(pp,{...next,updatedAt:tx.serverTime()});tx.write(vp,updated);
   return response(next,updated,{requestId:raw.requestId,action:raw.action,replayed:false});
  }
  if(raw.action!=='enter')err('failed-precondition','STRATEGY_ENTER_REQUIRED');
  if(raw.name==null)return {schemaVersion:STRATEGY_SCHEMA,needsName:true};
  const name=validName(raw.name),alloc=await tx.read(REG);
  if(alloc&&alloc.schemaVersion!==STRATEGY_SCHEMA)err("failed-precondition","ALLOCATOR_SCHEMA_INVALID");
  const ordinal=alloc?.openVillage??1;
  if(!Number.isSafeInteger(ordinal)||ordinal<1||ordinal>999999)err('failed-precondition','ALLOCATION_INVALID');
  const vp=VILLAGE(ordinal),existing=await tx.read(vp),v=existing??makeVillage(ordinal);assertVillage(v);
  if(v.memberCount>=STRATEGY_CAPACITY)err('failed-precondition','ALLOCATOR_FULL');
  const seat=v.slots.findIndex(s=>s===null);
  if(seat<0)err('failed-precondition','ALLOCATOR_FULL');
  const player={schemaVersion:STRATEGY_SCHEMA,status:'active',ordinal,seat,name,homeTier:0,farmTier:0,expanded:false,resources:{...START},revision:0};
  const slots=v.slots.slice();slots[seat]={uid,name,homeTier:0,farmTier:0,expanded:false};
  const updated={...v,slots,revision:v.revision+1,memberCount:v.memberCount+1};
  const na={schemaVersion:STRATEGY_SCHEMA,openVillage:updated.memberCount===STRATEGY_CAPACITY?ordinal+1:ordinal};
  tx.create(pp,{...player,createdAt:tx.serverTime()});
  if(existing)tx.write(vp,updated);else tx.create(vp,updated);
  if(alloc)tx.write(REG,na);else tx.create(REG,na);
  return response(player,updated);
 });
}
