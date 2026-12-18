// Fictional resource economy: settlement transfers only existing spendable balances.
import type {Resources,State} from './engine';
import {recordTreasury} from './engine';
import {storageCapacity} from './heritage';
import {troopStats} from './strategy';
import type {Troop} from './catalog';
export const WAR_LOOT_RULES={version:1,exposedPercent:10,maxBalance:1_000_000_000_000,maxCargo:5_000_000} as const;
const keys=['wheat','iron','gold'] as const;
const buildings=['FARM_1','MINE_1','GOLD_1'] as const;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
const sum=(r:Resources)=>keys.reduce((n,k)=>n+r[k],0);
const int=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
export type LootReceipt={capacity:number;resources:Resources};
export type LootUnits=Record<string,number>;
export type LootParticipant={id:string;state:State;units:LootUnits;wounded:LootUnits};
export function treasuryProtection(s:State):Resources{
 return Object.fromEntries(keys.map((k,i)=>[k,storageCapacity(s,s.buildings[buildings[i]],buildings[i])])) as Resources;
}
export function protectionView(s:State){
 const limits=treasuryProtection(s),protectedBalance=zero(),exposed=zero();
 for(const k of keys){protectedBalance[k]=Math.min(s.resources[k],limits[k]);exposed[k]=s.resources[k]-protectedBalance[k];}
 return {limits,protected:protectedBalance,exposed,exposedPercent:WAR_LOOT_RULES.exposedPercent};
}
export function lootCapacity(units:LootUnits,wounded:LootUnits){
 const n=Object.entries(units).reduce((a,[key,n])=>{const [t,l]=key.split(':');return a+(n-(wounded[key]??0))*troopStats(t as Troop,Number(l)).load;},0);
 if(!int(n,0,WAR_LOOT_RULES.maxCargo))throw Error('WAR_LOOT_INTEGRITY');return n;
}
export function checkLootResources(r:unknown){
 const x=r as Resources;if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==3||keys.some(k=>!int(x[k],0,WAR_LOOT_RULES.maxBalance)))throw Error('WAR_LOOT_INTEGRITY');return x;
}
export function checkLootReceipt(r:unknown,canTransfer:boolean,expectedCapacity?:number){
 const x=r as LootReceipt;
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==2||!int(x.capacity,0,WAR_LOOT_RULES.maxCargo)||!canTransfer&&x.capacity!==0||expectedCapacity!==undefined&&x.capacity!==expectedCapacity)throw Error('WAR_LOOT_INTEGRITY');
 const res=checkLootResources(x.resources);if(sum(res)>x.capacity||!canTransfer&&sum(res)!==0)throw Error('WAR_LOOT_INTEGRITY');
}
export function checkLootDuty(d:{role:string;lootVersion?:number;lootProtection?:Resources}){
 if(d.lootVersion===undefined){if(d.lootProtection!==undefined)throw Error('WAR_LOOT_INTEGRITY');return;}
 if(d.lootVersion!==1)throw Error('WAR_LOOT_INTEGRITY');
 if(d.role==='DEFENDER'){checkLootResources(d.lootProtection);if(keys.some(k=>d.lootProtection![k]>1_000_000))throw Error('WAR_LOOT_INTEGRITY');}
 else if(d.lootProtection!==undefined)throw Error('WAR_LOOT_INTEGRITY');
}
export function emptyLoot():LootReceipt{return {capacity:0,resources:zero()};}
// Integer largest-remainder apportioning with recipient caps; products bounded by 5e6².
function apportion(total:number,caps:number[]){
 const cap=caps.reduce((a,b)=>a+b,0),n=Math.min(total,cap);if(!cap)return caps.map(()=>0);
 const out=caps.map(x=>Math.floor(n*x/cap));let left=n-out.reduce((a,b)=>a+b,0);
 const order=caps.map((c,i)=>({i,rem:(n*c)%cap})).sort((a,b)=>b.rem-a.rem||a.i-b.i);
 for(const {i} of order)if(left&&out[i]<caps[i]){out[i]++;left--;}
 if(left)throw Error('WAR_LOOT_INTEGRITY');return out;
}
/** Commit in same trusted transaction as battle. No client or pending production is used.
 * Limit by unprotected resources, surviving fictional cargo and receiving balance headroom.
 * Resource and member distributions deterministic; transfer at confirmed settlement (not on phone/return). */
export function settleLoot(defender:State,protection:Resources,participants:LootParticipant[],battleId:string,now:number,win:boolean){
 checkLootResources(protection);
 const ordered=[...participants].sort((a,b)=>a.id.localeCompare(b.id)),receipts=new Map<string,LootReceipt>();
 if(!ordered.length||ordered.length>5||new Set(ordered.map(p=>p.id)).size!==ordered.length||ordered.some(p=>p.state===defender)||new Set(ordered.map(p=>p.state)).size!==ordered.length)throw Error('WAR_LOOT_INTEGRITY');
 for(const p of ordered)receipts.set(p.id,{capacity:win?lootCapacity(p.units,p.wounded):0,resources:zero()});
 const capacity=ordered.reduce((n,p)=>n+receipts.get(p.id)!.capacity,0),loss:LootReceipt={capacity,resources:zero()};
 if(!win)return {receipts,loss};
 if(capacity>WAR_LOOT_RULES.maxCargo)throw Error('WAR_LOOT_INTEGRITY');
 const before={...defender.resources},balances=ordered.map(p=>({...p.state.resources})),remaining=ordered.map(p=>receipts.get(p.id)!.capacity);
 const exposure=keys.map(k=>Math.min(capacity,Math.floor(Math.max(0,before[k]-protection[k])*WAR_LOOT_RULES.exposedPercent/100)));
 const budgets=apportion(capacity,exposure);
 for(const [idx,k] of keys.entries()){
  const allocations=apportion(budgets[idx],ordered.map((p,i)=>Math.min(remaining[i],WAR_LOOT_RULES.maxBalance-p.state.resources[k])));
  for(const [i,p] of ordered.entries()){
   const n=allocations[i];p.state.resources[k]+=n;remaining[i]-=n;receipts.get(p.id)!.resources[k]=n;loss.resources[k]+=n;
  }
  defender.resources[k]-=loss.resources[k];
 }
 for(const [i,p] of ordered.entries()){checkLootReceipt(receipts.get(p.id),true);recordTreasury(p.state,balances[i],'war:'+battleId,'WAR_LOOT_GAIN',battleId,Math.max(now,p.state.production.atMs));}
 checkLootReceipt(loss,true);recordTreasury(defender,before,'war:'+battleId,'WAR_LOOT_LOSS',battleId,Math.max(now,defender.production.atMs));
 return {receipts,loss};
}
