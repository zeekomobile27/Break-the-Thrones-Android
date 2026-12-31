// NPC exchange only: fixed server-priced bundles, no real money or PVP.
// Every buy price exceeds the matching sell price. A bounded account-local
// daily counter prevents unrestricted resource conversion or duplicate credit.
import {DomainError} from './allocation.mjs';
export const MARKET_ACTIONS=Object.freeze(['market_buy','market_sell']);
export const MARKET_VERSION=1;
export const MARKET_DAILY_LIMIT=20;
const DAY=86400000;
const row=(quantity,buyGold,sellGold)=>Object.freeze({quantity,buyGold,sellGold});
export const MARKET_GOODS=Object.freeze({
 wheat:row(25,14,6),wood:row(20,16,8),stone:row(20,20,10),marble:row(10,24,12)
});
const fail=(code,message)=>{throw new DomainError(code,message);};
const int=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export const isMarketAction=action=>MARKET_ACTIONS.includes(action);
export const validGood=good=>typeof good==='string'&&Object.hasOwn(MARKET_GOODS,good);
export function validateMarketRequest(raw){
 if(!validGood(raw.good)||!int(raw.marketVersion,1,1000))fail('invalid-argument','MARKET_REQUEST_INVALID');
}
function marketDay(p,nowMs){
 if(!int(nowMs))fail('internal','MARKET_CLOCK_INVALID');
 const day=Math.floor(nowMs/DAY);
 const state=p.marketDayV1;
 if(state===undefined)return {day,count:0};
 if(!state||!int(state.day)||!int(state.count,0,MARKET_DAILY_LIMIT))fail('failed-precondition','MARKET_STATE_INVALID');
 // If a clock ever moves backward, don't reset a previously spent allowance.
 if(state.day>day)return {day:state.day,count:MARKET_DAILY_LIMIT};
 return state.day===day?{day,count:state.count}:{day,count:0};
}
export function projectMarket(p,nowMs){
 const current=marketDay(p,nowMs);
 return {version:MARKET_VERSION,unlocked:p.homeTier>=1,maxTradesPerDay:MARKET_DAILY_LIMIT,
  remaining:MARKET_DAILY_LIMIT-current.count,goods:MARKET_GOODS};
}
export function mutateMarket(p,raw,nowMs){
 validateMarketRequest(raw);
 if(!isMarketAction(raw.action))fail('invalid-argument','MARKET_REQUEST_INVALID');
 if(raw.marketVersion!==MARKET_VERSION)fail('failed-precondition','MARKET_QUOTE_CHANGED');
 if(p.homeTier<1)fail('failed-precondition','MARKET_LOCKED');
 const d=marketDay(p,nowMs);
 if(d.count>=MARKET_DAILY_LIMIT)fail('resource-exhausted','MARKET_DAILY_LIMIT');
 const quote=MARKET_GOODS[raw.good],resources={...p.resources};
 const gold=resources.gold,good=resources[raw.good]??(raw.good==='wheat'?0:NaN);
 if(!int(gold)||!int(good))fail('failed-precondition','MARKET_STATE_INVALID');
 const buy=raw.action==='market_buy',price=buy?quote.buyGold:quote.sellGold;
 if(buy&&gold<price||!buy&&good<quote.quantity)fail('resource-exhausted','RESOURCES_INSUFFICIENT');
 const nextGold=gold+(buy?-price:price),nextGood=good+(buy?quote.quantity:-quote.quantity);
 if(!int(nextGold)||!int(nextGood))fail('resource-exhausted','RESOURCE_LIMIT');
 resources.gold=nextGold;resources[raw.good]=nextGood;
 return {next:{...p,resources,marketDayV1:{day:d.day,count:d.count+1}},
  details:{good:raw.good,version:MARKET_VERSION,quantity:quote.quantity,gold:price}};
}
export function marketReceipt(raw,details){
 // Replays retain the original exact quote. Do not re-price a historical
 // receipt from a future catalog or allow a malformed stored receipt through.
 if(!details||details.good!==raw.good||details.version!==raw.marketVersion||
  !int(details.quantity,1,1000)||!int(details.gold,1,1000))fail('failed-precondition','MARKET_RECEIPT_INVALID');
 return {good:details.good,version:details.version,quantity:details.quantity,gold:details.gold};
}
