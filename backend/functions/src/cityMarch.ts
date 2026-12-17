// Rules for the fictional shared-city battle system; only server state determines scores.
import type {State,Resources} from './engine';
import type {Troop} from './catalog';
import {formationSummary,getFormation,formationCapacity} from './formations';
import {troopStats,heroStats,modifiers} from './strategy';
import {distance,validCoord,type Point} from './world';
import {validKingdom} from './kingdoms';
import {validId} from './alliance';
import {adventureState} from './adventures';
import {trials} from './trials';
import {frontier} from './frontier';
export const MARCH_RULES={castle:8,maxCastleGap:5,range:120,minUnits:100,baseMs:60000,tileMs:6000,defenderCooldownMs:6*3600000,attackerCooldownMs:30*60000,winnerWoundedPercent:8,loserWoundedPercent:25,historyLimit:24} as const;
export const MARCH_ACTIONS=['START_CITY_MARCH','RECALL_CITY_MARCH','SET_CITY_GARRISON'] as const;
export const marchAction=(type:unknown)=>MARCH_ACTIONS.includes(type as typeof MARCH_ACTIONS[number]);
type Units=Record<string,number>;
type Outcome='VICTORY'|'DEFEAT'|'RECALLED';
export type MarchDuty={id:string;realm:string;role:'ATTACKER'|'DEFENDER';from:Point;to:Point;slot:number;hero:number;units:Units;score:number;departAtMs:number;arriveAtMs:number;returnAtMs:number|null;wounded:Units};
export type BattleReport={id:string;realm:string;role:MarchDuty['role'];from:Point;to:Point;outcome:Outcome;atMs:number;ownScore:number;otherScore:number;wounded:number;units:number};
export type MarchRecord={id:string;realm:string;attackerUid:string;defenderUid:string;from:Point;to:Point;departAtMs:number;arriveAtMs:number;closedAtMs:number|null;resolution:'BATTLE'|'RECALLED'|null};
const fail=(x:string):never=>{throw Error('MARCH_'+x);};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const map=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>map(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const point=(p:unknown):p is Point=>exact(p,['x','y'])&&validCoord((p as Point).x)&&validCoord((p as Point).y);
const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
const xy=(p:Point):Point=>({x:p.x,y:p.y});
export const marchCount=(u:Units)=>Object.values(u).reduce((a,b)=>a+b,0);
export const marchAway=(s:State)=>marchCount(s.cityMarch?.units??{});
export const marchBusy=(s:State,slot:number,hero:number)=>!!s.cityMarch&&(s.cityMarch.slot===slot&&slot>0||hero>0&&s.cityMarch.hero===hero);
export const marchDuration=(a:Point,b:Point)=>MARCH_RULES.baseMs+distance(a,b)*MARCH_RULES.tileMs;
export function marchSlotBusy(s:State,slot:number,hero:number){return marchBusy(s,slot,hero)||adventureState(s).active.some(j=>j.slot===slot||j.hero===hero)||trials(s).active?.slot===slot||trials(s).active?.hero===hero||frontier(s).active?.slot===slot||frontier(s).active?.hero===hero||s.landDuty?.slot===slot||s.landDuty?.hero===hero||s.wildlife?.active?.slot===slot||s.wildlife?.active?.hero===hero;}
function combatScore(s:State,units:Units,hero:number,defender:boolean,now:number){
 const bonuses=modifiers(s,now).totals,h=heroStats(s,hero);
 const troop=Object.entries(units).reduce((n,[k,v])=>{const [type,level]=k.split(':'),stats=troopStats(type as Troop,Number(level)),base=(defender?stats.defense:stats.attack)+Math.floor(stats.health/10);return n+Math.floor(v*base*(100+(bonuses[type as 'INFANTRY'|'CAVALRY'|'ARCHER']??0))/100);},0);
 return troop+(h?(defender?h.defense:h.attack)+Math.floor(h.health/10)+h.skill*25:0)+(defender?s.buildings.CASTLE*60+s.buildings.ROYAL_CAMP*20:0);
}
export function marchQuote(a:State,d:State|null,slot:number,now:number,relationBlocked:boolean){
 const f=formationSummary(a,slot),dist=a.home&&d?.home?distance(a.home,d.home):0,durationMs=a.home&&d?.home?marchDuration(a.home,d.home):0;
 const cost:Resources={wheat:100+f.count+dist*5,iron:50+Math.ceil(f.count/4),gold:25};
 const blockers:string[]=[];
 if(!a.home||!d?.home||a.home.realm!==d.home.realm||same(a.home,d.home))blockers.push('MARCH_TARGET_UNAVAILABLE');
 if(a.buildings.CASTLE<MARCH_RULES.castle||!d||d.buildings.CASTLE<MARCH_RULES.castle)blockers.push('MARCH_CASTLE_REQUIRED');
 if(d&&Math.abs(a.buildings.CASTLE-d.buildings.CASTLE)>MARCH_RULES.maxCastleGap)blockers.push('MARCH_LEVEL_GAP');
 if(dist>MARCH_RULES.range)blockers.push('MARCH_RANGE');
 if(a.cityMarch||d?.cityMarch)blockers.push('MARCH_PARTY_BUSY');
 if((a.cityCooldownUntilMs??0)>now||(d?.cityCooldownUntilMs??0)>now)blockers.push('MARCH_COOLDOWN');
 if(a.shieldUntilMs>now||(d?.shieldUntilMs??0)>now)blockers.push('MARCH_SHIELDED');
 if(relationBlocked)blockers.push('MARCH_PACT_OR_ALLY');
 if(!f.ready||f.count<MARCH_RULES.minUnits||!f.hero)blockers.push('FORMATION_NOT_READY');
 if(marchSlotBusy(a,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if((['wheat','iron','gold'] as const).some(k=>a.resources[k]<cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {slot,count:f.count,hero:f.hero,score:combatScore(a,getFormation(a,slot).units,f.hero,false,now),distance:dist,durationMs,cost,eligible:!blockers.length,blockers};
}
function reserve(s:State,units:Units){for(const [k,n] of Object.entries(units)){if(!s.troops[k]||s.troops[k].available<n)return fail('RESERVATION_INTEGRITY');s.troops[k].available-=n;}}
export function launchMarch(a:State,d:State,id:string,slot:number,now:number,relationBlocked:boolean){
 const q=marchQuote(a,d,slot,now,relationBlocked);if(!q.eligible)throw Error(q.blockers[0]);
 const from=xy(a.home!),to=xy(d.home!),base={id,realm:a.home!.realm,from,to,departAtMs:now,arriveAtMs:now+q.durationMs,returnAtMs:null,wounded:{}};
 const f=getFormation(a,slot),units={...f.units};reserve(a,units);for(const k of ['wheat','iron','gold'] as const)a.resources[k]-=q.cost[k];
 a.cityMarch={...base,role:'ATTACKER',slot,hero:f.hero,units,score:q.score};
 const garrison=d.cityGarrison??1,g=getFormation(d,garrison),ready=garrison>0&&formationSummary(d,garrison).ready&&!!g.hero&&!marchSlotBusy(d,garrison,g.hero);
 const defenders=ready?{...g.units}:{},hero=ready?g.hero:0;
 reserve(d,defenders);d.cityMarch={...base,role:'DEFENDER',slot:ready?garrison:0,hero,units:defenders,score:combatScore(d,defenders,hero,true,now)};
 return q;
}
const wounds=(u:Units,rate:number)=>Object.fromEntries(Object.entries(u).map(([k,n])=>[k,Math.floor(n*rate/100)]).filter(([,n])=>Number(n)>0)) as Units;
function report(s:State,t:MarchDuty,other:MarchDuty,outcome:Outcome,atMs:number,wounded:Units){
 const entry:BattleReport={id:t.id,realm:t.realm,role:t.role,from:t.from,to:t.to,outcome,atMs,ownScore:t.score,otherScore:outcome==='RECALLED'?0:other.score,wounded:marchCount(wounded),units:marchCount(t.units)};
 s.cityReports=[...(s.cityReports??[]),entry].slice(-MARCH_RULES.historyLimit);
}
function release(s:State,t:MarchDuty){for(const [k,n] of Object.entries(t.units)){const w=t.wounded[k]??0;s.troops[k].available+=n-w;s.troops[k].wounded+=w;}delete s.cityMarch;}
export function finishMarch(a:State,d:State,now:number,recall:boolean){
 const x=a.cityMarch,y=d.cityMarch;if(!x||!y||x.role!=='ATTACKER'||y.role!=='DEFENDER'||x.id!==y.id||x.returnAtMs!==null||y.returnAtMs!==null||x.realm!==y.realm||!same(x.from,y.from)||!same(x.to,y.to)||x.departAtMs!==y.departAtMs||x.arriveAtMs!==y.arriveAtMs)return fail('PAIR_INTEGRITY');
 if(!int(now,x.departAtMs)||recall&&now>=x.arriveAtMs||!recall&&now<x.arriveAtMs)return fail('NOT_READY');
 const at=recall?now:x.arriveAtMs,win=x.score>y.score;
 const aW=recall?{}:wounds(x.units,win?MARCH_RULES.winnerWoundedPercent:MARCH_RULES.loserWoundedPercent),dW=recall?{}:wounds(y.units,win?MARCH_RULES.loserWoundedPercent:MARCH_RULES.winnerWoundedPercent);
 report(a,x,y,recall?'RECALLED':win?'VICTORY':'DEFEAT',at,aW);report(d,y,x,recall?'RECALLED':win?'DEFEAT':'VICTORY',at,dW);
 x.wounded=aW;y.wounded=dW;x.returnAtMs=recall?at+Math.max(MARCH_RULES.baseMs,at-x.departAtMs):at+marchDuration(x.from,x.to);
 a.cityCooldownUntilMs=x.returnAtMs+MARCH_RULES.attackerCooldownMs;if(!recall)d.cityCooldownUntilMs=at+MARCH_RULES.defenderCooldownMs;
 release(d,y);returnMarch(a,now);
 return {outcome:a.cityReports!.at(-1)!.outcome,atMs:at,returnAtMs:x.returnAtMs};
}
export function returnMarch(s:State,now:number){const t=s.cityMarch;if(!t||t.returnAtMs===null||now<t.returnAtMs)return false;release(s,t);return true;}
export function checkMarchRecord(raw:unknown,id:string):MarchRecord{
 const r=raw as MarchRecord;
 if(!exact(r,['id','realm','attackerUid','defenderUid','from','to','departAtMs','arriveAtMs','closedAtMs','resolution'])||!validId(id)||r.id!==id||!validKingdom(r.realm)||typeof r.attackerUid!=='string'||typeof r.defenderUid!=='string'||!r.attackerUid||!r.defenderUid||r.attackerUid===r.defenderUid||!point(r.from)||!point(r.to)||same(r.from,r.to)||distance(r.from,r.to)>MARCH_RULES.range||!int(r.departAtMs)||r.arriveAtMs!==r.departAtMs+marchDuration(r.from,r.to)||!(r.resolution===null?r.closedAtMs===null:r.resolution==='BATTLE'?r.closedAtMs===r.arriveAtMs:r.resolution==='RECALLED'&&int(r.closedAtMs,r.departAtMs,r.arriveAtMs-1)))return fail('RECORD_INTEGRITY');return r;
}
export function verifyMarchPair(r:MarchRecord,a:State,b:State){
 for(const [s,role,home] of [[a,'ATTACKER',r.from],[b,'DEFENDER',r.to]] as const){const t=s.cityMarch;if(!t||r.resolution!==null||t.id!==r.id||t.realm!==r.realm||t.role!==role||!s.home||!same(s.home,home)||!same(t.from,r.from)||!same(t.to,r.to)||t.departAtMs!==r.departAtMs||t.arriveAtMs!==r.arriveAtMs||t.returnAtMs!==null)return fail('PAIR_INTEGRITY');}
}
export function checkCityState(s:State){
 if(s.cityGarrison!==undefined&&!int(s.cityGarrison,0,3)||s.cityCooldownUntilMs!==undefined&&!int(s.cityCooldownUntilMs))return fail('STATE_INTEGRITY');
 const entries=s.cityReports??[];if(!Array.isArray(entries)||entries.length>MARCH_RULES.historyLimit)return fail('STATE_INTEGRITY');
 const ids=new Set<string>();let last=0;
 for(const r of entries){if(!exact(r,['id','realm','role','from','to','outcome','atMs','ownScore','otherScore','wounded','units'])||!validId(r.id)||ids.has(r.id)||!validKingdom(r.realm)||!point(r.from)||!point(r.to)||!['ATTACKER','DEFENDER'].includes(r.role)||!['VICTORY','DEFEAT','RECALLED'].includes(r.outcome)||!int(r.atMs,last)||!int(r.ownScore)||!int(r.otherScore)||!int(r.units,0,10000)||!int(r.wounded,0,r.units)||r.outcome==='RECALLED'&&(r.wounded!==0||r.otherScore!==0))return fail('STATE_INTEGRITY');ids.add(r.id);last=r.atMs;}
 const t=s.cityMarch;if(t===undefined)return;
 if(!exact(t,['id','realm','role','from','to','slot','hero','units','score','departAtMs','arriveAtMs','returnAtMs','wounded'])||!validId(t.id)||!s.home||t.realm!==s.home.realm||!point(t.from)||!point(t.to)||same(t.from,t.to)||distance(t.from,t.to)>MARCH_RULES.range||!['ATTACKER','DEFENDER'].includes(t.role)||!same(s.home,t.role==='ATTACKER'?t.from:t.to)||!int(t.slot,0,3)||!int(t.hero,0,10)||!map(t.units)||!map(t.wounded)||Object.entries(t.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!int(n,1,10000)||!s.troops[k])||Object.entries(t.wounded).some(([k,n])=>!int(n,1,t.units[k]??0))||marchCount(t.units)>formationCapacity(s)||!int(t.score,1)||!int(t.departAtMs,last&&t.returnAtMs===null?last:0)||t.arriveAtMs!==t.departAtMs+marchDuration(t.from,t.to))return fail('STATE_INTEGRITY');
 if(t.role==='ATTACKER'&&(t.slot===0||t.hero===0||marchCount(t.units)<MARCH_RULES.minUnits)||t.slot===0&&(t.hero!==0||marchCount(t.units)!==0)||t.slot>0&&(!t.hero||!s.heroes[String(t.hero)]?.unlocked||!marchCount(t.units)))return fail('STATE_INTEGRITY');
 if(t.returnAtMs===null?(ids.has(t.id)||Object.keys(t.wounded).length>0):t.role!=='ATTACKER'||!ids.has(t.id)||!int(t.returnAtMs,t.departAtMs+MARCH_RULES.baseMs,t.arriveAtMs+marchDuration(t.from,t.to)))return fail('STATE_INTEGRITY');
 if(t.returnAtMs!==null){const r=entries.find(x=>x.id===t.id)!;const rate=r.outcome==='RECALLED'?0:r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:MARCH_RULES.loserWoundedPercent;
  const expectedReturn=r.outcome==='RECALLED'?r.atMs+Math.max(MARCH_RULES.baseMs,r.atMs-t.departAtMs):t.arriveAtMs+marchDuration(t.from,t.to);
  if(r.realm!==t.realm||r.role!==t.role||!same(r.from,t.from)||!same(r.to,t.to)||r.ownScore!==t.score||r.units!==marchCount(t.units)||r.wounded!==marchCount(t.wounded)||Object.keys(wounds(t.units,rate)).some(k=>t.wounded[k]!==wounds(t.units,rate)[k])||Object.keys(t.wounded).length!==Object.keys(wounds(t.units,rate)).length||!int(r.atMs,t.departAtMs,t.arriveAtMs)||r.outcome!=='RECALLED'&&r.atMs!==t.arriveAtMs||r.outcome==='RECALLED'&&r.atMs>=t.arriveAtMs||t.returnAtMs!==expectedReturn||s.cityCooldownUntilMs!==t.returnAtMs+MARCH_RULES.attackerCooldownMs)return fail('STATE_INTEGRITY');
 }
 if(t.slot>0&&(adventureState(s).active.some(j=>j.slot===t.slot||j.hero===t.hero)||trials(s).active?.slot===t.slot||trials(s).active?.hero===t.hero||frontier(s).active?.slot===t.slot||frontier(s).active?.hero===t.hero||s.landDuty?.slot===t.slot||s.landDuty?.hero===t.hero||s.wildlife?.active?.slot===t.slot||s.wildlife?.active?.hero===t.hero))return fail('STATE_INTEGRITY');
}
export function marchView(s:State,now:number){const t=s.cityMarch;return {garrison:s.cityGarrison??1,cooldownUntilMs:s.cityCooldownUntilMs??0,active:t?{...t,phase:t.returnAtMs!==null?'RETURNING':now<t.arriveAtMs?t.role==='ATTACKER'?'MARCHING':'INCOMING':'READY'}:null,reports:s.cityReports??[]};}
