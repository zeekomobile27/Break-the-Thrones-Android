// Server-only ledger. A host must supply a versioned reward and upgrade policy.
// The live callable supplies none until a distribution policy is approved.
import {DomainError} from './allocation.mjs';

export const SHARD_HISTORY_LIMIT=32;
export const SHARD_ACTIONS=['claim_shard_reward','upgrade_with_shards'];
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(id);
const validKey=key=>typeof key==='string'&&/^[a-z0-9-]{1,40}$/.test(key);
const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=10000;
const decline=(code,message)=>{throw new DomainError(code,message);};

export function readShards(state,policy){
 const book=state===undefined?{policy:policy.id,entries:[]}:state;
 if(!validKey(policy.id)||!book||book.policy!==policy.id||!Array.isArray(book.entries)||book.entries.length>SHARD_HISTORY_LIMIT)
  decline('failed-precondition','HERO_SHARD_LEDGER_INVALID');
 const claims=new Set(),spent=new Map(),requests=new Map();
 let balance=0,lastAt=0;
 for(const [revision,event] of book.entries.entries()){
  if(!event||!validId(event.id)||requests.has(event.id)||!validAmount(event.amount)||!Number.isSafeInteger(event.at)||event.at<=0||event.at<lastAt||
     !Number.isInteger(event.heroRevision)||event.heroRevision<0||event.heroRevision>5)
   decline('failed-precondition','HERO_SHARD_LEDGER_INVALID');
  if(event.action==='claim_shard_reward'){
   if(!validKey(event.key)||claims.has(event.key)||event.amount!==policy.rewards[event.key]?.amount)
    decline('failed-precondition','HERO_SHARD_LEDGER_INVALID');
   claims.add(event.key);
   balance+=event.amount;
  }else if(event.action==='upgrade_with_shards'){
   if(!Number.isInteger(event.key)||event.key<2||event.key>3||spent.has(event.key)||event.amount!==policy.upgrades[event.key]||balance<event.amount)
    decline('failed-precondition','HERO_SHARD_LEDGER_INVALID');
   spent.set(event.key,event);
   balance-=event.amount;
  }else decline('failed-precondition','HERO_SHARD_LEDGER_INVALID');
  requests.set(event.id,{event,revision});
  lastAt=event.at;
 }
 return {book,claims,spent,requests,balance,lastAt,revision:book.entries.length};
}

export function changeShards(ledger,policy,req,hero,time,member){
 if(ledger.revision!==req.expectedShardRevision||hero.revision!==req.expectedRevision)
  decline('failed-precondition','HERO_SHARD_STATE_CHANGED');
 if(ledger.revision>=SHARD_HISTORY_LIMIT)decline('resource-exhausted','HERO_SHARD_LEDGER_FULL');
 let key,amount;
 if(req.action==='claim_shard_reward'){
  key=req.reward;
  const rule=Object.hasOwn(policy.rewards,key)?policy.rewards[key]:null;
  if(!rule||!validAmount(rule.amount)||ledger.claims.has(key)||!rule.eligible({member,hero}))
   decline('failed-precondition','HERO_SHARD_REWARD_UNAVAILABLE');
  amount=rule.amount;
 }else{
  key=hero.level+1;
  amount=policy.upgrades[key];
  if(hero.level<1||hero.level>=3||hero.training||!validAmount(amount)||ledger.spent.has(key)||ledger.balance<amount)
   decline('failed-precondition','HERO_SHARD_UPGRADE_UNAVAILABLE');
 }
 const entry={action:req.action,id:req.requestId,key,amount,at:Math.max(time,ledger.lastAt),heroRevision:hero.revision};
 return {book:{...ledger.book,entries:[...ledger.book.entries,entry]},entry};
}

export function shardProjection(ledger,policy,hero,member){
 return {
  balance:ledger.balance,revision:ledger.revision,upgradeCount:ledger.spent.size,
  availableRewards:Object.entries(policy.rewards).filter(([key,rule])=>!ledger.claims.has(key)&&rule.eligible({member,hero})).map(([key,rule])=>({key,amount:rule.amount})),
  upgradeCost:hero.level>=1&&hero.level<3&&!hero.training?(policy.upgrades[hero.level+1]??0):0
 };
}
