import {treasuryProtection,settleLoot,checkLootDuty,checkLootReceipt,lootCapacity,type LootReceipt} from './warLoot';
import {profileFor,checkProfile,resolveMatch,checkMatch,includesSide,type Profile,type MatchResult} from './matchup';
import {stationedBusy,reserveDefense,restoreStanding,checkStandingDuty,garrisonView} from './garrison';
import {checkScoreBreakdown,sameScoreBreakdown,wearFortification,checkFortWear,type FortWear,type ScoreBreakdown} from './combatDoctrine';
import {supportBusy} from './reinforcements';
import {travelTimeline,boostOptions,spendBoost,sameBoosts,type TravelBoost,type TravelPhase} from './marchBoosts';
import {rallyBusy} from './rallies';
import {troopReceipt,checkTroopReceipt,type TroopReceipt,scoreBreakdown,corpsTerms} from './warProperties';
// Rules for the fictional shared-city battle system; only server state determines scores.
import type {State,Resources} from './engine';
import type {Troop} from './catalog';
import {formationSummary,getFormation,formationCapacity} from './formations';
import {troopStats,heroStats,modifiers} from './strategy';
import {distance,validCoord,WORLD_SIZE,type Point} from './world';
import {validKingdom} from './kingdoms';
import {validId} from './alliance';
import {adventureState} from './adventures';
import {trials} from './trials';
import {frontier} from './frontier';
export const MARCH_RULES={castle:8,maxCastleGap:5,range:WORLD_SIZE-1,minUnits:100,baseMs:60000,tileMs:6000,defenderCooldownMs:6*3600000,attackerCooldownMs:30*60000,winnerWoundedPercent:8,loserWoundedPercent:25,historyLimit:24,secondCastle:12,secondCamp:10,thirdCastle:20,thirdCamp:18,thirdResearch:6,maxOutgoing:3} as const;
export const MARCH_ACTIONS=['SET_GARRISON_PLAN','STATION_CITY_GARRISON','REPLENISH_CITY_GARRISON','RELEASE_CITY_GARRISON','START_CITY_MARCH','RECALL_CITY_MARCH','SET_CITY_GARRISON','BOOST_CITY_MARCH'] as const;
export const marchAction=(type:unknown)=>MARCH_ACTIONS.includes(type as typeof MARCH_ACTIONS[number]);
type Units=Record<string,number>;
type Outcome='VICTORY'|'DEFEAT'|'RECALLED';
export type MarchDuty={lootVersion?:1;lootProtection?:Resources;profile?:Profile;standingSince?:number;breakdown?:ScoreBreakdown;id:string;realm:string;role:'ATTACKER'|'DEFENDER';from:Point;to:Point;slot:number;hero:number;units:Units;score:number;speed?:number;outboundBoosts?:TravelBoost[];returnBoosts?:TravelBoost[];departAtMs:number;arriveAtMs:number;returnAtMs:number|null;wounded:Units};
export type BattleReport={troopReceipt?:TroopReceipt;loot?:LootReceipt;fortWear?:FortWear;match?:MatchResult;breakdown?:ScoreBreakdown;id:string;realm:string;role:MarchDuty['role'];from:Point;to:Point;outcome:Outcome;atMs:number;ownScore:number;otherScore:number;wounded:number;units:number};
export type MarchRecord={lootVersion?:1;id:string;realm:string;attackerUid:string;defenderUid:string;from:Point;to:Point;speed?:number;outboundBoosts?:TravelBoost[];returnBoosts?:TravelBoost[];departAtMs:number;arriveAtMs:number;closedAtMs:number|null;resolution:'BATTLE'|'RECALLED'|null};
const fail=(x:string):never=>{throw Error('MARCH_'+x);};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const map=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>map(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const point=(p:unknown):p is Point=>exact(p,['x','y'])&&validCoord((p as Point).x)&&validCoord((p as Point).y);
const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
const xy=(p:Point):Point=>({x:p.x,y:p.y});
export const marchCount=(u:Units)=>Object.values(u).reduce((a,b)=>a+b,0);
// Keep the first duty in the legacy field; the bounded extension is optional for old saves.
export const cityDuties=(s:State):MarchDuty[]=>[...(s.cityMarch?[s.cityMarch]:[]),...(s.extraCityMarches??[])];
export const cityDuty=(s:State,id:string)=>cityDuties(s).find(t=>t.id===id);
export const outgoingLimit=(s:State)=>s.buildings.CASTLE>=MARCH_RULES.thirdCastle&&s.buildings.ROYAL_CAMP>=MARCH_RULES.thirdCamp&&s.research.TRAINING>=MARCH_RULES.thirdResearch?3:s.buildings.CASTLE>=MARCH_RULES.secondCastle&&s.buildings.ROYAL_CAMP>=MARCH_RULES.secondCamp?2:1;
export const outgoingCount=(s:State)=>cityDuties(s).filter(t=>t.role==='ATTACKER').length;
export const hasIncoming=(s:State)=>cityDuties(s).some(t=>t.role==='DEFENDER');
export const dueMarches=(s:State,now:number)=>cityDuties(s).filter(t=>t.returnAtMs===null&&t.arriveAtMs<=now).sort((a,b)=>a.arriveAtMs-b.arriveAtMs||a.id.localeCompare(b.id));
export const marchAway=(s:State)=>cityDuties(s).reduce((n,t)=>n+marchCount(t.units),0);
export const marchBusy=(s:State,slot:number,hero:number)=>stationedBusy(s,slot,hero)||supportBusy(s,slot,hero)||cityDuties(s).some(t=>t.slot===slot&&slot>0||hero>0&&t.hero===hero);
export const marchHeroes=(s:State)=>[...cityDuties(s).map(t=>t.hero),s.supportDuty?.hero??0,s.standingGarrison?.hero??0].filter(n=>n>0);
export const marchDuration=(a:Point,b:Point,speed=8)=>MARCH_RULES.baseMs+Math.ceil(distance(a,b)*MARCH_RULES.tileMs*8/speed);
const validSpeed=(v:unknown):v is number=>v===8||v===10||v===14;
type Route=Pick<MarchDuty,'from'|'to'|'speed'|'departAtMs'|'arriveAtMs'|'outboundBoosts'>;
export function cityOutbound(t:Route){return travelTimeline(t.departAtMs,t.departAtMs+marchDuration(t.from,t.to,t.speed),t.outboundBoosts,'OUTBOUND');}
export function cityReturnBase(t:Route,at:number,recall:boolean){
 const duration=marchDuration(t.from,t.to,t.speed);
 if(!recall)return at+duration;
 // Old recalls retain exact elapsed-time semantics; accelerated recalls use distance already travelled.
 return at+Math.max(MARCH_RULES.baseMs,t.outboundBoosts?Math.ceil(duration*cityOutbound(t).at(at)/1000000):at-t.departAtMs);
}
export function boostCityOutbound(a:State,d:State,r:MarchRecord,item:unknown,now:number){
 verifyMarchPair(r,a,d);const x=cityDuty(a,r.id)!,y=cityDuty(d,r.id)!;
 const q=spendBoost(a,x.departAtMs,x.departAtMs+marchDuration(x.from,x.to,x.speed),x.outboundBoosts,'OUTBOUND',item,now);
 for(const t of [x,y,r]){t.outboundBoosts=structuredClone(q.steps);t.arriveAtMs=q.endsAtMs;}
 return q;
}
export function verifyCityReturn(s:State,r:MarchRecord){
 const t=cityDuty(s,r.id);if(!t||t.role!=='ATTACKER'||t.returnAtMs===null||r.resolution===null||r.closedAtMs===null||t.realm!==r.realm||!same(t.from,r.from)||!same(t.to,r.to)||t.departAtMs!==r.departAtMs||t.arriveAtMs!==r.arriveAtMs||t.speed!==r.speed||t.lootVersion!==r.lootVersion||!sameBoosts(t.outboundBoosts,r.outboundBoosts)||!sameBoosts(t.returnBoosts,r.returnBoosts))return fail('PAIR_INTEGRITY');
 const report=s.cityReports?.find(x=>x.id===r.id);if(!report||report.atMs!==r.closedAtMs||(report.outcome==='RECALLED')!==(r.resolution==='RECALLED'))return fail('PAIR_INTEGRITY');
 const base=cityReturnBase(r,r.closedAtMs,r.resolution==='RECALLED');
 if(travelTimeline(r.closedAtMs,base,r.returnBoosts,'RETURN').end!==t.returnAtMs)return fail('PAIR_INTEGRITY');
 return {t,base,closedAtMs:r.closedAtMs};
}
export function boostCityReturn(s:State,r:MarchRecord,item:unknown,now:number){
 const {t,base,closedAtMs}=verifyCityReturn(s,r);
 const q=spendBoost(s,closedAtMs,base,t.returnBoosts,'RETURN',item,now);
 t.returnBoosts=structuredClone(q.steps);r.returnBoosts=structuredClone(q.steps);t.returnAtMs=q.endsAtMs;
 // Never shorten existing city protection from another battle or bypass the original cooldown.
 return q;
}

const dutySpeed=(t:MarchDuty)=>corpsSpeed(t.units);
function corpsSpeed(units:Units){return Math.min(...Object.keys(units).map(k=>troopStats(k.split(':')[0] as Troop,Number(k.split(':')[1])).speed));}
function setDuties(s:State,list:MarchDuty[]){if(list.length)s.cityMarch=list[0];else delete s.cityMarch;if(list.length>1)s.extraCityMarches=list.slice(1);else delete s.extraCityMarches;}
function addDuty(s:State,t:MarchDuty){setDuties(s,[...cityDuties(s),t]);}

export function marchSlotBusy(s:State,slot:number,hero:number){return marchBusy(s,slot,hero)||rallyBusy(s,slot,hero)||adventureState(s).active.some(j=>j.slot===slot||j.hero===hero)||trials(s).active?.slot===slot||trials(s).active?.hero===hero||frontier(s).active?.slot===slot||frontier(s).active?.hero===hero||s.palaceDuty?.slot===slot||s.palaceDuty?.hero===hero||s.landDuty?.slot===slot||s.landDuty?.hero===hero||s.wildlife?.active?.slot===slot||s.wildlife?.active?.hero===hero;}

export function marchQuote(a:State,d:State|null,slot:number,now:number,relationBlocked:boolean){
 const f=formationSummary(a,slot),terms=corpsTerms(a,slot,now),speed=validSpeed(terms.speed)?terms.speed:8,dist=a.home&&d?.home?distance(a.home,d.home):0,durationMs=a.home&&d?.home?marchDuration(a.home,d.home,speed):0;
 const cost:Resources={wheat:100+f.count+dist*5,iron:50+Math.ceil(f.count/4),gold:25};
 const blockers:string[]=[];
 if(!a.home||!d?.home||a.home.realm!==d.home.realm||same(a.home,d.home))blockers.push('MARCH_TARGET_UNAVAILABLE');
 if(a.buildings.CASTLE<MARCH_RULES.castle||!d||d.buildings.CASTLE<MARCH_RULES.castle)blockers.push('MARCH_CASTLE_REQUIRED');
 if(d&&Math.abs(a.buildings.CASTLE-d.buildings.CASTLE)>MARCH_RULES.maxCastleGap)blockers.push('MARCH_LEVEL_GAP');
 if(dist>MARCH_RULES.range)blockers.push('MARCH_RANGE');
 // An outbound fleet is not immunity from incoming attacks. A city may defend once while its other corps are away.
 if(hasIncoming(a)||d&&hasIncoming(d)||a.rallyDuty||d?.rallyDuty||a.supportDuty)blockers.push('MARCH_PARTY_BUSY');
 if(outgoingCount(a)>=outgoingLimit(a))blockers.push('MARCH_FLEET_FULL');
 if(d?.home&&cityDuties(a).some(t=>t.role==='ATTACKER'&&same(t.to,d.home!)))blockers.push('MARCH_TARGET_ALREADY_BOOKED');
 if((a.cityCooldownUntilMs??0)>now||(d?.cityCooldownUntilMs??0)>now||(a.rallyCooldownUntilMs??0)>now||(d?.rallyCooldownUntilMs??0)>now)blockers.push('MARCH_COOLDOWN');
 if(a.shieldUntilMs>now||(d?.shieldUntilMs??0)>now)blockers.push('MARCH_SHIELDED');
 if(relationBlocked)blockers.push('MARCH_PACT_OR_ALLY');
 if(!f.ready||f.count<MARCH_RULES.minUnits||!f.hero)blockers.push('FORMATION_NOT_READY');
 if(marchSlotBusy(a,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if((['wheat','iron','gold'] as const).some(k=>a.resources[k]<cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {slot,count:f.count,hero:f.hero,score:terms.attackScore,speed,limit:outgoingLimit(a),used:outgoingCount(a),distance:dist,durationMs,cost,eligible:!blockers.length,blockers};
}
function reserve(s:State,units:Units){for(const [k,n] of Object.entries(units)){if(!s.troops[k]||s.troops[k].available<n)return fail('RESERVATION_INTEGRITY');s.troops[k].available-=n;}}
export function launchMarch(a:State,d:State,id:string,slot:number,now:number,relationBlocked:boolean){
 const q=marchQuote(a,d,slot,now,relationBlocked);if(!q.eligible)throw Error(q.blockers[0]);
 const from=xy(a.home!),to=xy(d.home!),base={lootVersion:1 as const,id,realm:a.home!.realm,from,to,departAtMs:now,arriveAtMs:now+q.durationMs,speed:q.speed,returnAtMs:null,wounded:{}};
 const f=getFormation(a,slot),units={...f.units};reserve(a,units);for(const k of ['wheat','iron','gold'] as const)a.resources[k]-=q.cost[k];
 addDuty(a,{...base,role:'ATTACKER',slot,hero:f.hero,units,score:q.score,profile:profileFor(corpsTerms(a,slot,now,units,f.hero),'ATTACK'),breakdown:scoreBreakdown(corpsTerms(a,slot,now,units,f.hero),'ATTACK')});
 const guard=reserveDefense(d),terms=corpsTerms(d,guard.slot,now,guard.units,guard.hero);
 addDuty(d,{...base,...guard,lootProtection:treasuryProtection(d),role:'DEFENDER',score:terms.defenseScore,profile:profileFor(terms,'CITY_DEFENSE'),breakdown:scoreBreakdown(terms,'CITY_DEFENSE')});
 return q;
}
const wounds=(u:Units,rate:number)=>Object.fromEntries(Object.entries(u).map(([k,n])=>[k,Math.floor(n*rate/100)]).filter(([,n])=>Number(n)>0)) as Units;
function report(s:State,t:MarchDuty,other:MarchDuty,outcome:Outcome,atMs:number,wounded:Units,match?:MatchResult,fortWear?:FortWear,loot?:LootReceipt){
 const entry:BattleReport={troopReceipt:troopReceipt(t.units,wounded),...(loot?{loot}:{}),...(fortWear?{fortWear}:{}),...(match?{match}:{}),...(t.breakdown?{breakdown:t.breakdown}:{}),id:t.id,realm:t.realm,role:t.role,from:t.from,to:t.to,outcome,atMs,ownScore:t.score,otherScore:outcome==='RECALLED'?0:other.score,wounded:marchCount(wounded),units:marchCount(t.units)};
 s.cityReports=[...(s.cityReports??[]),entry].sort((a,b)=>a.atMs-b.atMs||a.id.localeCompare(b.id)).slice(-MARCH_RULES.historyLimit);
}
function release(s:State,t:MarchDuty){if(!restoreStanding(s,t))for(const [k,n] of Object.entries(t.units)){const w=t.wounded[k]??0;s.troops[k].available+=n-w;s.troops[k].wounded+=w;}setDuties(s,cityDuties(s).filter(j=>j.id!==t.id));}
export function finishMarch(a:State,d:State,now:number,recall:boolean,id=a.cityMarch?.id,supportScore=0,match?:MatchResult){
 const x=id?cityDuty(a,id):undefined,y=id?cityDuty(d,id):undefined;if(!x||!y||x.role!=='ATTACKER'||y.role!=='DEFENDER'||x.id!==y.id||x.returnAtMs!==null||y.returnAtMs!==null||x.realm!==y.realm||!same(x.from,y.from)||!same(x.to,y.to)||x.departAtMs!==y.departAtMs||x.arriveAtMs!==y.arriveAtMs||x.speed!==y.speed||x.lootVersion!==y.lootVersion||!sameBoosts(x.outboundBoosts,y.outboundBoosts))return fail('PAIR_INTEGRITY');
 if(!int(now,x.departAtMs)||recall&&now>=x.arriveAtMs||!recall&&now<x.arriveAtMs)return fail('NOT_READY');
 const at=recall?now:x.arriveAtMs,defense={...y,score:y.score+(recall?0:supportScore)};
 const result=recall?undefined:match??resolveMatch([{score:x.score,profile:x.profile}],[{score:y.score,profile:y.profile},...(supportScore?[{score:supportScore}]:[])]);
 if(result){checkMatch(result,x.score,defense.score);if(!includesSide(result.attackers,x.score,x.profile)||!includesSide(result.defenders,y.score,y.profile))return fail('PAIR_INTEGRITY');}
 const win=result?.attackerWon??x.score>defense.score;
 const aW=recall?{}:wounds(x.units,win?MARCH_RULES.winnerWoundedPercent:MARCH_RULES.loserWoundedPercent),dW=recall?{}:wounds(y.units,win?MARCH_RULES.loserWoundedPercent:MARCH_RULES.winnerWoundedPercent);
 const loot=!recall&&x.lootVersion===1?settleLoot(d,y.lootProtection!,[{id:x.id,state:a,units:x.units,wounded:aW}],x.id,now,win):undefined;
 report(a,x,defense,recall?'RECALLED':win?'VICTORY':'DEFEAT',at,aW,result,undefined,loot?.receipts.get(x.id));report(d,defense,x,recall?'RECALLED':win?'DEFEAT':'VICTORY',at,dW,result,recall?undefined:wearFortification(d,y.breakdown,'CITY',!win),loot?.loss);
 x.wounded=aW;y.wounded=dW;x.returnAtMs=cityReturnBase(x,at,recall);
 a.cityCooldownUntilMs=Math.max(a.cityCooldownUntilMs??0,x.returnAtMs+MARCH_RULES.attackerCooldownMs);if(!recall)d.cityCooldownUntilMs=Math.max(d.cityCooldownUntilMs??0,at+MARCH_RULES.defenderCooldownMs);
 release(d,y);returnMarch(a,now);
 return {outcome:recall?'RECALLED':win?'VICTORY':'DEFEAT',atMs:at,returnAtMs:x.returnAtMs};
}
export function returnMarch(s:State,now:number){let changed=false;for(const t of cityDuties(s))if(t.returnAtMs!==null&&now>=t.returnAtMs){release(s,t);changed=true;}return changed;}
export function checkMarchRecord(raw:unknown,id:string):MarchRecord{
 const r=raw as MarchRecord;
 if(!exact(r,['id','realm','attackerUid','defenderUid','from','to','departAtMs','arriveAtMs','closedAtMs','resolution',...(r?.lootVersion!==undefined?['lootVersion']:[]),...(r?.speed!==undefined?['speed']:[]),...(r?.outboundBoosts!==undefined?['outboundBoosts']:[]),...(r?.returnBoosts!==undefined?['returnBoosts']:[])])||r?.lootVersion!==undefined&&r.lootVersion!==1||(r?.speed!==undefined&&!validSpeed(r.speed))||!validId(id)||r.id!==id||!validKingdom(r.realm)||typeof r.attackerUid!=='string'||typeof r.defenderUid!=='string'||!r.attackerUid||!r.defenderUid||r.attackerUid===r.defenderUid||!point(r.from)||!point(r.to)||same(r.from,r.to)||distance(r.from,r.to)>MARCH_RULES.range||!int(r.departAtMs)||r.arriveAtMs!==cityOutbound(r).end||r.resolution===null&&r.returnBoosts!==undefined||r.returnBoosts!==undefined&&(r.closedAtMs===null||travelTimeline(r.closedAtMs,cityReturnBase(r,r.closedAtMs,r.resolution==='RECALLED'),r.returnBoosts,'RETURN').end<=r.closedAtMs)||!(r.resolution===null?r.closedAtMs===null:r.resolution==='BATTLE'?r.closedAtMs===r.arriveAtMs:r.resolution==='RECALLED'&&int(r.closedAtMs,r.departAtMs,r.arriveAtMs-1)))return fail('RECORD_INTEGRITY');if(r.resolution==='RECALLED'&&r.outboundBoosts?.some(b=>b.atMs>r.closedAtMs!))return fail('RECORD_INTEGRITY');return r;
}
export function verifyMarchPair(r:MarchRecord,a:State,b:State){
 for(const [s,role,home] of [[a,'ATTACKER',r.from],[b,'DEFENDER',r.to]] as const){const t=cityDuty(s,r.id);if(!t||r.resolution!==null||t.id!==r.id||t.realm!==r.realm||t.role!==role||!s.home||!same(s.home,home)||!same(t.from,r.from)||!same(t.to,r.to)||t.departAtMs!==r.departAtMs||t.arriveAtMs!==r.arriveAtMs||t.speed!==r.speed||t.lootVersion!==r.lootVersion||!sameBoosts(t.outboundBoosts,r.outboundBoosts)||t.returnAtMs!==null)return fail('PAIR_INTEGRITY');}
}
export function checkCityState(s:State){
 if(s.cityGarrison!==undefined&&!int(s.cityGarrison,0,3)||s.cityCooldownUntilMs!==undefined&&!int(s.cityCooldownUntilMs))return fail('STATE_INTEGRITY');
 const entries=s.cityReports??[];if(!Array.isArray(entries)||entries.length>MARCH_RULES.historyLimit)return fail('STATE_INTEGRITY');
 const ids=new Set<string>();let last=0;
 for(const r of entries){if(!exact(r,['id','realm','role','from','to','outcome','atMs','ownScore','otherScore','wounded','units',...(r?.troopReceipt!==undefined?['troopReceipt']:[]),...(r?.breakdown!==undefined?['breakdown']:[]),...(r?.match!==undefined?['match']:[]),...(r?.fortWear!==undefined?['fortWear']:[]),...(r?.loot!==undefined?['loot']:[])])||!validId(r.id)||ids.has(r.id)||!validKingdom(r.realm)||!point(r.from)||!point(r.to)||!['ATTACKER','DEFENDER'].includes(r.role)||!['VICTORY','DEFEAT','RECALLED'].includes(r.outcome)||!int(r.atMs,last)||!int(r.ownScore)||!int(r.otherScore)||!int(r.units,0,10000)||!int(r.wounded,0,r.units)||r.outcome==='RECALLED'&&(r.wounded!==0||r.otherScore!==0))return fail('STATE_INTEGRITY');checkTroopReceipt(r.troopReceipt,r.units,r.wounded,r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:r.outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0);if(r.breakdown!==undefined)checkScoreBreakdown(r.breakdown,r.ownScore,r.role==='ATTACKER'?'ATTACK':'CITY_DEFENSE',r.role==='DEFENDER');if(r.match!==undefined){if(r.outcome==='RECALLED')return fail('STATE_INTEGRITY');checkMatch(r.match,r.role==='ATTACKER'?r.ownScore:r.otherScore,r.role==='ATTACKER'?r.otherScore:r.ownScore,r.role==='ATTACKER'?r.outcome==='VICTORY':r.outcome==='DEFEAT');}if(r.role==='DEFENDER'&&r.outcome!=='RECALLED'&&r.breakdown?.fortificationCondition!==undefined&&r.breakdown.fortificationLevel>0&&r.fortWear===undefined)return fail('STATE_INTEGRITY');if(r.fortWear!==undefined){if(r.role!=='DEFENDER'||r.outcome==='RECALLED')return fail('STATE_INTEGRITY');checkFortWear(r.fortWear,r.breakdown,'CITY',r.outcome==='VICTORY');}if(r.loot!==undefined){if(r.outcome==='RECALLED')return fail('STATE_INTEGRITY');checkLootReceipt(r.loot,r.role==='ATTACKER'?r.outcome==='VICTORY':r.outcome==='DEFEAT');}ids.add(r.id);last=r.atMs;}
 if(s.cityMarch!==undefined&&!map(s.cityMarch))return fail('STATE_INTEGRITY');
 if(s.extraCityMarches!==undefined&&(!s.cityMarch||!Array.isArray(s.extraCityMarches)||s.extraCityMarches.length<1||s.extraCityMarches.length>3))return fail('STATE_INTEGRITY');
 const duties=cityDuties(s),seen=new Set<string>(),slots=new Set<number>(),heroes=new Set<number>(),targets=new Set<string>();
 if(outgoingCount(s)>outgoingLimit(s)||duties.filter(t=>t?.role==='DEFENDER').length>1||duties.length>4)return fail('STATE_INTEGRITY');
 for(const t of duties){
 if(!t||seen.has(t.id)||t.slot>0&&slots.has(t.slot)||t.hero>0&&heroes.has(t.hero))return fail('STATE_INTEGRITY');
 seen.add(t.id);if(t.slot>0)slots.add(t.slot);if(t.hero>0)heroes.add(t.hero);
 
 if(!exact(t,['id','realm','role','from','to','slot','hero','units','score','departAtMs','arriveAtMs','returnAtMs','wounded',...(t.lootVersion!==undefined?['lootVersion']:[]),...(t.lootProtection!==undefined?['lootProtection']:[]),...(t.breakdown!==undefined?['breakdown']:[]),...(t.profile!==undefined?['profile']:[]),...(t.standingSince!==undefined?['standingSince']:[]),...(t.speed!==undefined?['speed']:[]),...(t.outboundBoosts!==undefined?['outboundBoosts']:[]),...(t.returnBoosts!==undefined?['returnBoosts']:[])])||(t.speed!==undefined&&!validSpeed(t.speed))||!validId(t.id)||!s.home||t.realm!==s.home.realm||!point(t.from)||!point(t.to)||same(t.from,t.to)||distance(t.from,t.to)>MARCH_RULES.range||!['ATTACKER','DEFENDER'].includes(t.role)||!same(s.home,t.role==='ATTACKER'?t.from:t.to)||!int(t.slot,0,3)||!int(t.hero,0,10)||!map(t.units)||!map(t.wounded)||Object.entries(t.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!int(n,1,10000)||!s.troops[k])||Object.entries(t.wounded).some(([k,n])=>!int(n,1,t.units[k]??0))||marchCount(t.units)>formationCapacity(s)||!int(t.score,1)||!int(t.departAtMs)||t.arriveAtMs!==cityOutbound(t).end)return fail('STATE_INTEGRITY');
 checkLootDuty(t);if(t.breakdown!==undefined)checkScoreBreakdown(t.breakdown,t.score,t.role==='ATTACKER'?'ATTACK':'CITY_DEFENSE');checkStandingDuty(s,t,t.departAtMs);if(t.profile!==undefined)checkProfile(t.profile,t.score,marchCount(t.units),t.units,t.breakdown?.doctrine,t.breakdown?Math.floor(t.breakdown.base*t.breakdown.scalePercent/100):t.score);
 if(t.role==='ATTACKER'){const key=t.to.x+':'+t.to.y;if(targets.has(key)||t.speed!==undefined&&t.speed!==dutySpeed(t))return fail('STATE_INTEGRITY');targets.add(key);}
 if(t.role==='ATTACKER'&&(t.slot===0||t.hero===0||marchCount(t.units)<MARCH_RULES.minUnits)||t.slot===0&&(t.hero!==0||marchCount(t.units)!==0)||t.slot>0&&(!t.hero||!s.heroes[String(t.hero)]?.unlocked||!marchCount(t.units)))return fail('STATE_INTEGRITY');
 if(t.returnAtMs===null?(ids.has(t.id)||Object.keys(t.wounded).length>0||t.returnBoosts!==undefined):t.role!=='ATTACKER'||!ids.has(t.id)||!int(t.returnAtMs,t.departAtMs+1,t.arriveAtMs+marchDuration(t.from,t.to,t.speed)))return fail('STATE_INTEGRITY');
 if(t.returnAtMs!==null){const r=entries.find(x=>x.id===t.id)!;checkTroopReceipt(r.troopReceipt,r.units,r.wounded,r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:r.outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0,t.units,t.wounded);const rate=r.outcome==='RECALLED'?0:r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:MARCH_RULES.loserWoundedPercent;
  if((r.loot!==undefined)!==(t.lootVersion===1&&r.outcome!=='RECALLED'))return fail('STATE_INTEGRITY');if(r.loot)checkLootReceipt(r.loot,r.outcome==='VICTORY',r.outcome==='VICTORY'?lootCapacity(t.units,t.wounded):0);
  const expectedReturn=travelTimeline(r.atMs,cityReturnBase(t,r.atMs,r.outcome==='RECALLED'),t.returnBoosts,'RETURN').end;
  if(r.realm!==t.realm||r.role!==t.role||!same(r.from,t.from)||!same(r.to,t.to)||r.ownScore!==t.score||r.match!==undefined&&!includesSide(r.match.attackers,t.score,t.profile)||!sameScoreBreakdown(t.breakdown,r.breakdown)||r.units!==marchCount(t.units)||r.wounded!==marchCount(t.wounded)||Object.keys(wounds(t.units,rate)).some(k=>t.wounded[k]!==wounds(t.units,rate)[k])||Object.keys(t.wounded).length!==Object.keys(wounds(t.units,rate)).length||!int(r.atMs,t.departAtMs,t.arriveAtMs)||r.outcome!=='RECALLED'&&r.atMs!==t.arriveAtMs||r.outcome==='RECALLED'&&(r.atMs>=t.arriveAtMs||t.outboundBoosts?.some(b=>b.atMs>r.atMs))||t.returnAtMs!==expectedReturn||(s.cityCooldownUntilMs??0)<cityReturnBase(t,r.atMs,r.outcome==='RECALLED')+MARCH_RULES.attackerCooldownMs)return fail('STATE_INTEGRITY');
 }
 if(t.slot>0&&(adventureState(s).active.some(j=>j.slot===t.slot||j.hero===t.hero)||trials(s).active?.slot===t.slot||trials(s).active?.hero===t.hero||frontier(s).active?.slot===t.slot||frontier(s).active?.hero===t.hero||s.landDuty?.slot===t.slot||s.landDuty?.hero===t.hero||s.wildlife?.active?.slot===t.slot||s.wildlife?.active?.hero===t.hero))return fail('STATE_INTEGRITY');
 }
}
export function marchView(s:State,now:number){
 const duties=cityDuties(s).map(t=>{
  const out=cityOutbound(t),r=t.returnAtMs!==null?s.cityReports?.find(x=>x.id===t.id):undefined;
  const back=r?travelTimeline(r.atMs,cityReturnBase(t,r.atMs,r.outcome==='RECALLED'),t.returnBoosts,'RETURN'):null;
  const ppm=back&&r?Math.floor(out.at(r.atMs)*(1000000-back.at(now))/1000000):out.at(now);
  const speedups=t.role!=='ATTACKER'?[]:back&&r?boostOptions(s,r.atMs,cityReturnBase(t,r.atMs,r.outcome==='RECALLED'),t.returnBoosts,'RETURN',now):boostOptions(s,t.departAtMs,t.departAtMs+marchDuration(t.from,t.to,t.speed),t.outboundBoosts,'OUTBOUND',now);
  return {...t,phase:t.returnAtMs!==null?'RETURNING':now<t.arriveAtMs?t.role==='ATTACKER'?'MARCHING':'INCOMING':'READY',movement:{atMs:now,progressPpm:ppm},speedups};
 });
 const limit=outgoingLimit(s),used=outgoingCount(s);
 return {standing:garrisonView(s,now),garrison:s.cityGarrison??1,cooldownUntilMs:s.cityCooldownUntilMs??0,active:duties[0]??null,activeMarches:duties,command:{limit,used,free:Math.max(0,limit-used),incoming:hasIncoming(s),requirements:{second:{castle:MARCH_RULES.secondCastle,camp:MARCH_RULES.secondCamp},third:{castle:MARCH_RULES.thirdCastle,camp:MARCH_RULES.thirdCamp,research:MARCH_RULES.thirdResearch}}},reports:s.cityReports??[]};
}
