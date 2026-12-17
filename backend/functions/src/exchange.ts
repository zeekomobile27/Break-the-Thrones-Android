// Original in-game civilian barter. No money, randomness, premiums or minted rewards.
import type {State,Action} from './engine';
import {homeLevel,regionAt,validRegion} from './logistics';
import {membershipEpoch} from './allianceCharters';
export const EXCHANGE_LOTS=[{amount:500,castle:3,station:0,frontier:0},{amount:1500,castle:7,station:1,frontier:1},{amount:5000,castle:12,station:2,frontier:1},{amount:15000,castle:18,station:3,frontier:2}] as const;
export const EXCHANGE_TTL=24*3600000, EXCHANGE_BOARD_LIMIT=100, EXCHANGE_HISTORY_LIMIT=24;
export const exchangeFee=(amount:number)=>Math.ceil(amount*2/100);
type Resource='wheat'|'iron';
export const validExchangeResource=(x:unknown):x is Resource=>x==='wheat'||x==='iron';
export const opposite=(r:Resource):Resource=>r==='wheat'?'iron':'wheat';
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const tagValid=(x:unknown):x is string=>typeof x==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(x);
export const validExchangeId=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validEpoch=(x:unknown):x is string=>typeof x==='string'&&/^\d{1,16}:\d{1,16}$/.test(x)&&x.split(':').every(v=>int(Number(v)));
const fail=(r:string):never=>{throw Error('EXCHANGE_'+r);};
export type Offer={id:string;tag:string;give:Resource;tier:number;region:number;epoch:string;createdAtMs:number;expiresAtMs:number};
export type BoardOffer=Offer & {ownerUid:string;ownerId:string};
type Closed={id:string;tag:string;side:'SELLER'|'BUYER';give:Resource;tier:number;status:'TRADED'|'CANCELLED'|'EXPIRED';atMs:number};
export type ExchangeState={open:Offer[];history:Closed[];day:number;dayVolume:number;completed:number;volume:number};
export type ExchangeBoard={tag:string;revision:number;offers:BoardOffer[]};
type Member={id:string;joinedAtMs:number;joinedRevision?:number};
const offerKeys=['id','tag','give','tier','region','epoch','createdAtMs','expiresAtMs'];
const dayAt=(now:number)=>Math.floor(now/86400000);
const amount=(o:Offer|Closed)=>EXCHANGE_LOTS[o.tier-1].amount;
const checkOffer=(x:unknown):x is Offer=>exact(x,offerKeys)&&validExchangeId(x.id)&&tagValid(x.tag)&&validExchangeResource(x.give)&&int(x.tier,1,4)&&validRegion(x.region)&&validEpoch(x.epoch)&&int(x.createdAtMs)&&int(x.expiresAtMs)&&x.expiresAtMs===x.createdAtMs+EXCHANGE_TTL&&Number(x.epoch.split(':')[0])<=x.createdAtMs;
export function stripOwner(o:BoardOffer):Offer{const {ownerUid,ownerId,...offer}=o;return offer;}
const same=(a:Offer,b:Offer)=>offerKeys.every(k=>a[k as keyof Offer]===b[k as keyof Offer]);
export const emptyExchange=():ExchangeState=>({open:[],history:[],day:0,dayVolume:0,completed:0,volume:0});
export const emptyExchangeBoard=(tag:string):ExchangeBoard=>({tag,revision:0,offers:[]});
export function exchangeAccess(s:State){
 const region=s.home?regionAt(s.home.x,s.home.y):null,station=homeLevel(s),frontier=region===null?0:(s.frontier?.regions[String(region)]?.earned.length??0);
 return {region,station,frontier,castle:s.buildings.CASTLE,slots:1+Math.floor(station/2),dailyCap:10000+station*10000,lots:EXCHANGE_LOTS.map((l,i)=>({...l,tier:i+1,fee:exchangeFee(l.amount),eligible:region!==null&&s.buildings.CASTLE>=l.castle&&station>=l.station&&frontier>=l.frontier}))};
}
export function checkExchange(s:State){
 const e=s.exchange;if(e===undefined)return;
 if(!s.home||!exact(e,['open','history','day','dayVolume','completed','volume'])||!Array.isArray(e.open)||e.open.length>3||e.open.some(o=>!checkOffer(o)||o.region!==regionAt(s.home!.x,s.home!.y))||new Set(e.open.map(o=>o.id)).size!==e.open.length||!Array.isArray(e.history)||e.history.length>EXCHANGE_HISTORY_LIMIT||!int(e.day,0,dayAt(Number.MAX_SAFE_INTEGER))||!int(e.dayVolume,0,50000)||e.dayVolume%500!==0||!int(e.completed)||!int(e.volume)||e.volume%500!==0||e.volume<e.completed*500||e.volume>e.completed*15000||e.dayVolume>e.volume||(e.completed===0&&e.volume!==0))return fail('STATE_INTEGRITY');
 const seen=new Set(e.open.map(o=>o.id));let recent=0;
 for(const h of e.history){if(!exact(h,['id','tag','side','give','tier','status','atMs'])||!validExchangeId(h.id)||!tagValid(h.tag)||!validExchangeResource(h.give)||!int(h.tier,1,4)||!['SELLER','BUYER'].includes(h.side)||!['TRADED','CANCELLED','EXPIRED'].includes(h.status)||!int(h.atMs)||seen.has(h.id)||(h.side==='BUYER'&&h.status!=='TRADED'))return fail('STATE_INTEGRITY');seen.add(h.id);if(h.status==='TRADED')recent++;}
 if(recent>e.completed)return fail('STATE_INTEGRITY');
}
export function checkExchangeBoard(raw:unknown,tag:string):ExchangeBoard{
 const b=raw as ExchangeBoard;
 if(!exact(b,['tag','revision','offers'])||!tagValid(tag)||b.tag!==tag||!int(b.revision)||!Array.isArray(b.offers)||b.offers.length>EXCHANGE_BOARD_LIMIT)return fail('BOARD_INTEGRITY');
 const ids=new Set<string>();for(const o of b.offers){
  if(!exact(o,[...offerKeys,'ownerUid','ownerId'])||!checkOffer(stripOwner(o))||o.tag!==tag||typeof o.ownerUid!=='string'||o.ownerUid.length<1||o.ownerUid.length>128||!validExchangeId(o.ownerId)||ids.has(o.id))return fail('BOARD_INTEGRITY');
  ids.add(o.id);
 }
 return b;
}
const memberMatches=(o:BoardOffer,members:Member[])=>members.some(m=>m.id===o.ownerId&&membershipEpoch(m)===o.epoch);
export const liveOffers=(b:ExchangeBoard,members:Member[],now:number)=>b.offers.filter(o=>now<o.expiresAtMs&&memberMatches(o,members));
export function viewOffer(o:BoardOffer,ownId:string,access:ReturnType<typeof exchangeAccess>,now:number){
 const {epoch,...offer}=stripOwner(o);return {...offer,own:o.ownerId===ownId,amount:amount(o),fee:exchangeFee(amount(o)),want:opposite(o.give),reachable:reachable(access.region,o.region,o.tier),eligible:access.lots[o.tier-1].eligible&&reachable(access.region,o.region,o.tier)&&o.ownerId!==ownId&&now<o.expiresAtMs};
}
export function reachable(a:number|null,b:number,tier:number){if(a===null)return false;if(a===b)return true;return tier>=3&&Math.abs(a%4-b%4)+Math.abs(Math.floor(a/4)-Math.floor(b/4))===1;}
const MAX=1_000_000_000_000;
function adjust(s:State,r:Resource,delta:number){const n=s.resources[r]+delta;if(!int(n,0,MAX))return fail(delta<0?'INSUFFICIENT_RESOURCES':'BALANCE_LIMIT');s.resources[r]=n;}
function data(s:State){return s.exchange??(s.exchange=emptyExchange());}
function checkAccess(s:State,tier:number){const a=exchangeAccess(s);if(!a.lots[tier-1]?.eligible)return fail('REQUIREMENTS');return a;}
function history(s:State,o:Offer,side:Closed['side'],status:Closed['status'],now:number){
 const e=data(s);e.history=[...e.history,{id:o.id,tag:o.tag,side,give:side==='SELLER'?o.give:opposite(o.give),tier:o.tier,status,atMs:now}].slice(-EXCHANGE_HISTORY_LIMIT);
}
export function dayVolume(s:State,now:number){const e=s.exchange;return e&&e.day===dayAt(now)?e.dayVolume:0;}
function useVolume(s:State,o:Offer,now:number){const a=exchangeAccess(s),e=data(s),next=dayVolume(s,now)+amount(o);if(next>a.dailyCap)return fail('DAILY_LIMIT');e.day=dayAt(now);e.dayVolume=next;if(!int(e.completed+1)||!int(e.volume+amount(o)))return fail('LIMIT');e.completed++;e.volume+=amount(o);}
function changedBoard(b:ExchangeBoard,offers:BoardOffer[]){return checkExchangeBoard({...b,revision:b.revision+1,offers},b.tag);}
export function postExchange(s:State,b:ExchangeBoard,uid:string,member:Member,members:Member[],id:string,give:Resource,tier:number,now:number){
 const access=checkAccess(s,tier),e=data(s);if(e.open.length>=access.slots)return fail('SLOTS_FULL');
 const live=liveOffers(b,members,now);if(live.length>=EXCHANGE_BOARD_LIMIT)return fail('BOARD_FULL');
 if(!validExchangeId(id)||e.open.some(o=>o.id===id)||live.some(o=>o.id===id))return fail('ID_CONFLICT');
 const lot=EXCHANGE_LOTS[tier-1],o:Offer={id,tag:b.tag,give,tier,region:access.region!,epoch:membershipEpoch(member),createdAtMs:now,expiresAtMs:now+EXCHANGE_TTL};
 adjust(s,give,-lot.amount-exchangeFee(lot.amount));e.open.push(o);
 return changedBoard(b,[...live,{...o,ownerUid:uid,ownerId:member.id}]);
}
export function cancelExchange(s:State,b:ExchangeBoard,o:Offer,uid:string,member:Member|null,now:number){
 const row=b.offers.find(x=>x.id===o.id);
 if(row&&(row.ownerUid!==uid||!same(stripOwner(row),o)))return fail('ESCROW_INTEGRITY');
 if(!row&&now<o.expiresAtMs&&member&&membershipEpoch(member)===o.epoch)return fail('ESCROW_INTEGRITY');
 adjust(s,o.give,amount(o));const e=data(s);e.open=e.open.filter(x=>x.id!==o.id);
 history(s,o,'SELLER',now>=o.expiresAtMs?'EXPIRED':'CANCELLED',now);
 return row?changedBoard(b,b.offers.filter(x=>x.id!==o.id)):b;
}
export function acceptExchange(buyer:State,seller:State,b:ExchangeBoard,o:BoardOffer,buyerId:string,now:number){
 if(o.ownerId===buyerId)return fail('SELF_TRADE');
 if(now>=o.expiresAtMs)return fail('EXPIRED');
 const a=checkAccess(buyer,o.tier),z=checkAccess(seller,o.tier);
 if(z.region!==o.region||!reachable(a.region,o.region,o.tier))return fail('REGION_UNREACHABLE');
 const escrow=seller.exchange?.open.find(x=>x.id===o.id);
 if(!escrow||!same(escrow,stripOwner(o)))return fail('ESCROW_INTEGRITY');
 const n=amount(o),want=opposite(o.give);
 // Validate all limits before commit; callers work on cloned states.
 useVolume(buyer,o,now);useVolume(seller,o,now);
 adjust(buyer,want,-n-exchangeFee(n));adjust(buyer,o.give,n);adjust(seller,want,n);
 seller.exchange!.open=seller.exchange!.open.filter(x=>x.id!==o.id);
 history(seller,o,'SELLER','TRADED',now);history(buyer,o,'BUYER','TRADED',now);
 return changedBoard(b,b.offers.filter(x=>x.id!==o.id));
}
export const exchangeCommand=(a:Action)=>['POST_EXCHANGE','ACCEPT_EXCHANGE','ACCEPT_TREATY_EXCHANGE','CANCEL_EXCHANGE'].includes(a.type);
