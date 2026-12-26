// Private, read-only castle defense intelligence. No enemy data or battle outcome is projected.
// The battle's frozen defense is used even if walls, hero, research or VIP change later.
import type {State} from './engine';
import {cityDuties} from './cityMarch';
import {RALLY_RULES} from './rallies';
import {defenseSelection} from './garrison';
import {supportLinks,supportEligibleAt} from './reinforcements';
import {corpsTerms,scoreBreakdown} from './warProperties';

const count=(units:Record<string,number>)=>Object.values(units).reduce((n,v)=>n+v,0);
export function defenseReadiness(s:State,now:number){
 const city=cityDuties(s).find(t=>t.role==='DEFENDER'&&t.returnAtMs===null);
 const rally=s.rallyDuty?.role==='DEFENDER'?s.rallyDuty:undefined;
 const duty=city??rally;
 const cutoff=duty?.arriveAtMs??null;
 const kind=city?'CITY':rally?'RALLY':null;
 if((city&&rally)||(duty&&cutoff===null))throw Error('DEFENSE_VIEW_INTEGRITY');
 const guard=duty??defenseSelection(s);
 const terms=duty?null:corpsTerms(s,guard.slot,now,guard.units,guard.hero);
 const mode=duty?'COMMITTED':s.standingGarrison?'STANDING':guard.slot>0?'PRESET':'WALLS';
 const cityScore=terms?.defenseScore??(city?.score??null);
 const rallyScore=terms?Math.floor(terms.defenseScore*RALLY_RULES.defensePercent/100):(rally?.score??null);
 const reserves=supportLinks(s).map(link=>{
  const at=cutoff??now;
  const eligible=supportEligibleAt(link,at)&&(link.kind==='STANDING'||duty!==undefined&&link.kind===kind&&link.battleId===duty.id);
  const status=link.kind==='STANDING'&&link.stationUntilMs!<=now?'EXPIRY_DUE':link.arriveAtMs>now?'TRAVELING':'ARRIVED';
  const cutoffStatus=cutoff===null?'NO_BATTLE':link.kind!=='STANDING'&&(link.kind!==kind||link.battleId!==duty!.id)?'OTHER_BATTLE':link.kind==='STANDING'&&link.stationUntilMs!<=cutoff?'EXPIRES':link.arriveAtMs>cutoff?'LATE':'ELIGIBLE';
  // No identity, target token, enemy strength, route, or unsupported prediction.
  return {id:link.id,kind:link.kind,count:link.count,score:link.score,arriveAtMs:link.arriveAtMs,stationUntilMs:link.stationUntilMs??null,status,cutoffStatus,eligible};
 }).sort((a,b)=>a.arriveAtMs-b.arriveAtMs||a.id.localeCompare(b.id));
 const eligible=reserves.filter(r=>r.eligible);
 const supportScore=eligible.reduce((n,r)=>n+r.score,0);
 const supportUnits=eligible.reduce((n,r)=>n+r.count,0);
 const base=duty?.score??null;
 const future=[cutoff,s.shieldUntilMs,...reserves.flatMap(r=>[r.arriveAtMs,r.stationUntilMs])].filter((v):v is number=>v!==null&&v>now);
 return {schema:1,playerRevision:s.revision,observedAtMs:now,realm:s.home?.realm??null,mode,configuredSlot:s.cityGarrison??1,slot:guard.slot,hero:guard.hero,ownUnits:count(guard.units),
  cityScore,rallyScore,breakdown:duty?.breakdown??(terms?scoreBreakdown(terms,'CITY_DEFENSE'):null),
  shieldUntilMs:s.shieldUntilMs>now?s.shieldUntilMs:null,
  threat:duty?{kind,cutoffMs:cutoff,settlementDue:now>=cutoff!,frozenBaseScore:base,eligibleAlliedScore:supportScore,eligibleAlliedUnits:supportUnits,combinedUnadjustedScore:base!+supportScore}:null,
  reserves,stationedAlliedUnits:reserves.filter(r=>r.status==='ARRIVED'&&(r.kind!=='STANDING'||r.stationUntilMs!>now)).reduce((n,r)=>n+r.count,0),
  nextAtMs:future.length?Math.min(...future):null};
}
