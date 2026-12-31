// A permanent, account-scoped welcome grant, not a repeatable purchase.
// Absent marker is a valid legacy player. Invalid existing markers fail closed.
import {DomainError} from './allocation.mjs';
export const STARTER_PACK_ACTION='claim_starter_pack';
export const STARTER_PACK_VERSION=1;
export const STARTER_PACK_RESOURCES=Object.freeze({gold:300,wood:250,stone:300,marble:40,wheat:100});
const fail=(code,message)=>{throw new DomainError(code,message);};
const safeInt=n=>Number.isSafeInteger(n)&&n>=0;
function claimed(p){
 if(p.starterPackClaim===undefined)return false;
 const claim=p.starterPackClaim;
 if(!claim||claim.version!==STARTER_PACK_VERSION||!safeInt(claim.claimedAtMs))
  fail('failed-precondition','STARTER_PACK_STATE_INVALID');
 return true;
}
export function projectStarterPack(p){
 return {version:STARTER_PACK_VERSION,claimed:claimed(p),resources:STARTER_PACK_RESOURCES};
}
export function claimStarterPack(p,nowMs){
 if(claimed(p))fail('failed-precondition','STARTER_PACK_ALREADY_CLAIMED');
 if(!safeInt(nowMs))fail('internal','PRODUCTION_CLOCK_INVALID');
 const resources={...p.resources};
 for(const [key,amount] of Object.entries(STARTER_PACK_RESOURCES)){
  const old=resources[key]??(key==='wheat'?0:NaN);
  if(!safeInt(old))fail('failed-precondition','STARTER_PACK_STATE_INVALID');
  if(!safeInt(old+amount))fail('resource-exhausted','RESOURCE_LIMIT');
  resources[key]=old+amount;
 }
 return {...p,resources,starterPackClaim:{version:STARTER_PACK_VERSION,claimedAtMs:nowMs}};
}
