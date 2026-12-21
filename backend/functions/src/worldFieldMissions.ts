// Private presentation of the requesting player's existing duties. No new reservations,
// settlement, movement authority, storage, or publication to other players.
import {SIEGE_POINT,siegeMotion} from './palaceSiege';
import type {State} from './engine';
import type {Point} from './world';
import {automaticWild,wildTimeline,wildMotion} from './wildlife';
import {WILD_LEVELS} from './wildlifeMap';

export type FieldKind='FRONTIER'|'WILDLIFE'|'CONTEST'|'PALACE';
export type FieldPhase='OUTBOUND'|'WORKING'|'RETURNING'|'RESERVED'|'AWAITING'|'EXPIRED';
export type FieldMotion={outboundAnchorMs:number;outboundProgressPpm:number;returnAnchorMs:number;returnProgressPpm:number;turnPpm:number};
export type FieldMission={
 id:string;kind:FieldKind;from:Point;target:Point;slot:number;unitCount:number;
 ranks:Record<'INFANTRY'|'CAVALRY'|'ARCHER'|'SIEGE',number>;
 troopKind:'INFANTRY'|'CAVALRY'|'ARCHER'|'SIEGE'|'MIXED';
 startsAtMs:number;arrivesAtMs:number|null;workEndsAtMs:number;returnAtMs:number|null;visibleUntilMs:number;motion?:FieldMotion;
};
const kinds=new Set(['INFANTRY','CAVALRY','ARCHER','SIEGE']);
function composition(units:Record<string,number>):Pick<FieldMission,'unitCount'|'troopKind'|'ranks'> {
 const ranks={INFANTRY:0,CAVALRY:0,ARCHER:0,SIEGE:0};
 let unitCount=0;const types=new Set<string>();
 for(const [key,count] of Object.entries(units)){
  const type=key.split(':')[0];
  if(!kinds.has(type)||!Number.isSafeInteger(count)||count<0)throw new Error('Invalid field mission units');
  if(count>0){types.add(type);unitCount+=count;ranks[type as keyof typeof ranks]+=count;}
 }
 if(!Number.isSafeInteger(unitCount)||unitCount<=0)throw new Error('Invalid field mission count');
 return {unitCount,ranks,troopKind:(types.size===1?[...types][0]:'MIXED') as FieldMission['troopKind']};
}
export function fieldMissionPhase(m:FieldMission,now:number):FieldPhase{
 if(now>=m.visibleUntilMs)return 'EXPIRED';
 if(m.kind==='CONTEST')return 'RESERVED';
 if(now<Math.min(m.arrivesAtMs??m.workEndsAtMs,m.workEndsAtMs))return 'OUTBOUND';
 if(now<m.workEndsAtMs)return 'WORKING';
 return m.returnAtMs!==null?'RETURNING':'AWAITING';
}
export function fieldMissionView(s:State):FieldMission[]{
 const home=s.home;if(!home)return [];
 const from={x:home.x,y:home.y},rows:FieldMission[]=[];
 const f=s.frontier?.active;
 if(f)rows.push({id:f.id,kind:'FRONTIER',from,target:{x:f.x,y:f.y},slot:f.slot,...composition(f.units),
  startsAtMs:f.startsAtMs,arrivesAtMs:f.arrivesAtMs,workEndsAtMs:f.workEndsAtMs,returnAtMs:f.endsAtMs,visibleUntilMs:f.endsAtMs});
 const w=s.wildlife?.active;
 if(w&&w.realm===home.realm){
  const tier=WILD_LEVELS[w.level-1];if(!tier)throw Error("Invalid wildlife tier");
  const time=w.autoVersion===2?wildTimeline(w,home):{arrival:w.readyAtMs-tier.workMs,workEnd:w.readyAtMs,returnAt:null};
  // V2 retains the formation for a real return leg; legacy tasks retain their original deadline.
  const motion=w.autoVersion===2?wildMotion(w,home):undefined;
  rows.push({id:w.id,kind:'WILDLIFE',from,target:{x:w.x,y:w.y},slot:w.slot,...composition(w.units),
   startsAtMs:w.startedAtMs,arrivesAtMs:time.arrival,workEndsAtMs:time.workEnd,returnAtMs:time.returnAt,
   visibleUntilMs:automaticWild(w.autoVersion)?w.readyAtMs:w.expiresAtMs,...(motion?{motion}:{})});
 }
 const p=s.palaceDuty;
 if(p&&p.realm===home.realm)rows.push({id:p.id,kind:'PALACE',from,target:SIEGE_POINT,slot:p.slot,...composition(p.units),startsAtMs:p.startedAtMs,arrivesAtMs:p.arrivesAtMs,workEndsAtMs:p.recallAtMs??p.endsAtMs,returnAtMs:p.returnAtMs,visibleUntilMs:p.returnAtMs,...(p.baseTravelMs!==undefined||p.recallAtMs!==undefined?{motion:siegeMotion(p)}:{})});
 const l=s.landDuty;
 if(l&&l.realm===home.realm)rows.push({id:l.id,kind:'CONTEST',from,target:{x:l.x,y:l.y},slot:l.slot,...composition(l.units),
  startsAtMs:l.startedAtMs,arrivesAtMs:null,workEndsAtMs:l.endsAtMs,returnAtMs:null,visibleUntilMs:l.endsAtMs});
 return rows;
}
