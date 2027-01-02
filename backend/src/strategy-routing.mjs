// Instance-local routing hints only. Never store user/auth records, balances,
// receipts, ownership, or village document data. Every request still reads
// and validates the live player and village in a single transaction.
const ROUTE_HINT_LIMIT=512;
const ROUTE_HINT_TTL_MS=60_000;
const storeRouteHints=new WeakMap();
export function routeHints(store){
 let hints=storeRouteHints.get(store);
 if(!hints){hints=new Map();storeRouteHints.set(store,hints);}
 return hints;
}
export function hintedOrdinal(hints,uid,nowMs){
 const entry=hints.get(uid);
 if(!entry)return null;
 if(nowMs<entry.at||nowMs-entry.at>=ROUTE_HINT_TTL_MS){hints.delete(uid);return null;}
 return entry.ordinal;
}
export function rememberOrdinal(hints,uid,ordinal,nowMs){
 if((hints.get(uid)?.at??-1)>nowMs)return;
 hints.delete(uid);
 if(!Number.isSafeInteger(ordinal)||ordinal<1)return;
 hints.set(uid,{ordinal,at:nowMs});
 if(hints.size>ROUTE_HINT_LIMIT) hints.delete(hints.keys().next().value);
}

// Story and hero routes use the same store-scoped hints as strategy. The
// callback still runs its existing exact membership and action validations.
// A hint only chooses which two current docs may be read together.
export async function runRoutedExisting(store,uid,now,{playerPath,villagePath,validPlayer,readOnly=false},work){
 const hints=routeHints(store),hint=hintedOrdinal(hints,uid,now);
 let confirmedOrdinal=null;
 const out=await store.run(async tx=>{
   confirmedOrdinal=null;
   const path=playerPath(uid);
   const batch=hint!==null&&typeof tx.readMany==='function'
      ?await tx.readMany([path,villagePath(hint)]):null;
   const p=batch?batch[0]:await tx.read(path);
   validPlayer(p);
   const v=batch&&p.ordinal===hint?batch[1]:await tx.read(villagePath(p.ordinal));
   const result=await work(tx,path,p,v);
   confirmedOrdinal=p.ordinal;
   return result;
 },{readOnly});
 rememberOrdinal(hints,uid,confirmedOrdinal,now);
 return out;
}
