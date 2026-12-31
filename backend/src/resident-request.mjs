// Optional rotating delivery to one of the 20 authentic system-owned homes.
// Identity derives from validated village ordinal and actual resident index,
// never an invented player, a client-selected reward, or a network side effect.
import {DomainError} from './allocation.mjs';
import {projectDaily,creditResidentDeliveryReputation,RESIDENT_DELIVERY_REPUTATION} from './daily-life.mjs';
export const RESIDENT_ACTION='deliver_resident_request';
export const RESIDENT_VERSION=1;
export const RESIDENT_HOME_COUNT=20;
const DAY=86400000;
const goods=Object.freeze([
 Object.freeze({resource:'wheat',quantity:10}),
 Object.freeze({resource:'wood',quantity:8}),
 Object.freeze({resource:'stone',quantity:6}),
 Object.freeze({resource:'marble',quantity:3})
]);
const MAX_DAY=Math.floor(Number.MAX_SAFE_INTEGER/DAY)-1;
const fail=(code,message)=>{throw new DomainError(code,message);};
const int=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const contractIdValid=id=>typeof id==='string'&&/^resident-v1-[0-9]{1,6}-[0-9]{1,9}-[0-9]{1,2}$/.test(id);
export function validateResidentRequest(raw){
 if(!contractIdValid(raw.contractId)||!int(raw.residentIndex,0,RESIDENT_HOME_COUNT-1)||!int(raw.contractDay,0,MAX_DAY)||!int(raw.contractVersion,1,1000))
  fail('invalid-argument','RESIDENT_REQUEST_INVALID');
}
function dayOf(nowMs){
 if(!int(nowMs)||Math.floor(nowMs/DAY)>MAX_DAY)fail('internal','RESIDENT_CLOCK_INVALID');
 return Math.floor(nowMs/DAY);
}
export function residentOffer(ordinal,day){
 if(!int(ordinal,1,999999)||!int(day,0,MAX_DAY))fail('failed-precondition','RESIDENT_STATE_INVALID');
 const turn=day+ordinal-1;
 const residentIndex=turn%RESIDENT_HOME_COUNT;
 const good=goods[turn%goods.length];
 return {version:RESIDENT_VERSION,contractId:'resident-v1-'+ordinal+'-'+day+'-'+residentIndex,ordinal,day,residentIndex,
  resource:good.resource,quantity:good.quantity,reputation:RESIDENT_DELIVERY_REPUTATION,expiresAtMs:(day+1)*DAY};
}
function validMarker(marker){
 if(!marker||!int(marker.ordinal,1,999999)||!int(marker.day,0,MAX_DAY))fail('failed-precondition','RESIDENT_STATE_INVALID');
 const expected=residentOffer(marker.ordinal,marker.day);
 if(Object.keys(expected).some(k=>marker[k]!==expected[k]))fail('failed-precondition','RESIDENT_STATE_INVALID');
 return expected;
}
function state(p,nowMs){
 const day=dayOf(nowMs),offer=residentOffer(p.ordinal,day);
 const marker=p.residentRequestV1===undefined?null:validMarker(p.residentRequestV1);
 return {offer,marker,backward:!!marker&&marker.day>day,completed:!!marker&&marker.day===day};
}
export function projectResidentRequest(p,nowMs){
 const {offer,marker,backward,completed}=state(p,nowMs);
 // Completed history for today's offer remains truthful even after a future
 // relocation. No player can claim a second resident in a different village.
 const shown=completed?marker:offer;
 return {...shown,available:!completed&&!backward&&projectDaily(p,nowMs).available,completed};
}
export function mutateResidentRequest(p,raw,nowMs){
 validateResidentRequest(raw);
 if(raw.action!==RESIDENT_ACTION)fail('invalid-argument','RESIDENT_REQUEST_INVALID');
 if(raw.contractVersion!==RESIDENT_VERSION)fail('failed-precondition','RESIDENT_QUOTE_CHANGED');
 const {offer,backward,completed}=state(p,nowMs);
 if(p.homeTier<1||backward||!projectDaily(p,nowMs).available)fail('failed-precondition','RESIDENT_UNAVAILABLE');
 if(raw.contractDay!==offer.day)fail('failed-precondition','RESIDENT_EXPIRED');
 if(completed)fail('failed-precondition','RESIDENT_ALREADY_DELIVERED');
 if(raw.contractId!==offer.contractId||raw.residentIndex!==offer.residentIndex)fail('failed-precondition','RESIDENT_WRONG_HOME');
 const resources={...p.resources};
 const owned=resources[offer.resource]??(offer.resource==='wheat'?0:NaN);
 if(!int(owned))fail('failed-precondition','RESIDENT_STATE_INVALID');
 if(owned<offer.quantity)fail('resource-exhausted','RESOURCES_INSUFFICIENT');
 resources[offer.resource]=owned-offer.quantity;
 const next=creditResidentDeliveryReputation({...p,resources,residentRequestV1:offer},nowMs);
 return {next,details:offer};
}
export function residentReceipt(raw,details){
 const quote=validMarker(details);
 if(quote.contractId!==raw.contractId||quote.residentIndex!==raw.residentIndex||quote.day!==raw.contractDay||quote.version!==raw.contractVersion)
  fail('failed-precondition','RESIDENT_RECEIPT_INVALID');
 return quote;
}
