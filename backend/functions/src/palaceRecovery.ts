// Server-owned virtual recovery rules. No fatalities or discarded units.
// Freeze the ruleset at dispatch: old rounds retain their original full-ready return.
export const PALACE_RECOVERY_BASIS='FIELD_RECOVERY_V1' as const;
export const PALACE_RECOVERY_RULES={basis:PALACE_RECOVERY_BASIS,stepMs:15*60*1000,stepBps:100,maxBps:1200} as const;
type Manifest=Record<string,number>;
type RecoveryDuty={arrivesAtMs:number;returnAtMs:number;recallAtMs?:number;recoveryBasis?:typeof PALACE_RECOVERY_BASIS};
const sum=(units:Manifest)=>Object.values(units).reduce((a,b)=>a+b,0);
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
/** Allocate the exact whole-army treatment count proportionally by tier.
 * Largest remainder, then stable key order: insertion order cannot change the result.
 */
export function palaceRecovery(units:Manifest,presenceMs:number,basis?:typeof PALACE_RECOVERY_BASIS){
 const total=sum(units),duration=Math.max(0,presenceMs);
 const rateBps=basis===PALACE_RECOVERY_BASIS?Math.min(PALACE_RECOVERY_RULES.maxBps,Math.floor(duration/PALACE_RECOVERY_RULES.stepMs)*PALACE_RECOVERY_RULES.stepBps):0;
 const wounded=Math.floor(total*rateBps/10000),woundedUnits:Manifest={},readyUnits:Manifest={};
 const rows=Object.entries(units).map(([key,count])=>({key,count,base:total?Math.floor(wounded*count/total):0,remainder:total?wounded*count%total:0}));
 rows.sort((a,b)=>b.remainder-a.remainder||order(a.key,b.key));
 let residual=wounded-rows.reduce((n,r)=>n+r.base,0);
 for(const row of rows){const n=row.base+(residual>0?1:0);if(residual>0)residual--;if(n)woundedUnits[row.key]=n;if(row.count-n)readyUnits[row.key]=row.count-n;}
 return {basis:basis??'LEGACY_FULL_READY',presenceMs:duration,rateBps,total,ready:total-wounded,wounded,woundedUnits,readyUnits};
}
export function palaceRecoveryView(d:RecoveryDuty,units:Manifest,cutoff:number,now:number){
 const leaveAtMs=d.recallAtMs??cutoff;
 return {...palaceRecovery(units,Math.max(0,leaveAtMs-d.arrivesAtMs),d.recoveryBasis),leaveAtMs,returnAtMs:d.returnAtMs,
  phase:now>=d.returnAtMs?'RETURN_DUE':now>=leaveAtMs?'CONFIRMED':'FORECAST'};
}
