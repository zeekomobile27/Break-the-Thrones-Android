import {treasuryProtection,settleLoot,checkLootReceipt,checkLootDuty,lootCapacity,type LootReceipt} from './warLoot';
import {profileFor,checkProfile,sameProfile,resolveMatch,checkMatch,includesSide,matchingSides,type Profile,type MatchResult} from './matchup';
import {reserveDefense,restoreStanding,checkStandingDuty} from './garrison';
import {checkScoreBreakdown,sameScoreBreakdown,wearFortification,checkFortWear,type FortWear,type ScoreBreakdown} from './combatDoctrine';
// Bounded fictional alliance rally: one gathering per guild, multiple independent corps, server-only outcomes.
import type {State,Resources} from './engine';
import {travelTimeline,sameBoosts,spendBoost,boostOptions,type TravelBoost} from './marchBoosts';
import {distance,validCoord,type Point} from './world';
import {validKingdom} from './kingdoms';
import {validId,validTag,type Role} from './alliance';
import {formationSummary,getFormation,formationCapacity} from './formations';
import {marchSlotBusy,marchDuration,MARCH_RULES} from './cityMarch';
import {troopReceipt,checkTroopReceipt,type TroopReceipt,scoreBreakdown,corpsTerms,type WarUnits} from './warProperties';
export const RALLY_RULES={castle:8,minMembers:2,assemblyMs:10*60000,minAssemblyMs:2*60000,maxMembers:5,defensePercent:160,maxCapacity:30000,historyLimit:24} as const;
export const RALLY_ACTIONS=['OPEN_RALLY','SWAP_RALLY_CORPS','JOIN_RALLY','LEAVE_RALLY','CANCEL_RALLY','LAUNCH_RALLY','RECALL_RALLY','BOOST_RALLY_MARCH'] as const;
export const rallyAction=(v:unknown)=>RALLY_ACTIONS.includes(v as typeof RALLY_ACTIONS[number]);
type Units=WarUnits;
type Outcome='VICTORY'|'DEFEAT'|'CANCELLED'|'LEFT'|'EXPIRED'|'RECALLED';
type Phase='ASSEMBLY'|'MARCHING'|'CLOSED';
export type RallyEntry={profile?:Profile;uid:string;identity:string;epoch:string;home:Point;slot:number;hero:number;count:number;score:number;speed:number;joinedAtMs:number};
export type RallyRecord={lootVersion?:1;defenseProfile?:Profile;match?:MatchResult;id:string;realm:string;tag:string;revision:number;captain:string;targetUid:string;targetToken:string;target:Point;openedAtMs:number;expiresAtMs:number;maxMembers:number;capacity:number;phase:Phase;entries:Record<string,RallyEntry>;departAtMs:number|null;arriveAtMs:number|null;defenseScore:number|null;closedAtMs:number|null;outcome:Outcome|null;outboundBoosts?:TravelBoost[];reinforcementScore?:number};
export type RallyDuty={lootVersion?:1;lootProtection?:Resources;profile?:Profile;standingSince?:number;breakdown?:ScoreBreakdown;id:string;tag:string;realm:string;role:'MEMBER'|'DEFENDER';home:Point;target:Point;slot:number;hero:number;units:Units;score:number;speed:number;joinedAtMs:number;departAtMs:number|null;arriveAtMs:number|null;returnAtMs:number|null;wounded:Units;outboundBoosts?:TravelBoost[];outboundBaseEndMs?:number;returnBoosts?:TravelBoost[];returnStartedAtMs?:number;deadlineVersion?:1};
export type RallyReport={troopReceipt?:TroopReceipt;loot?:LootReceipt;fortWear?:FortWear;match?:MatchResult;breakdown?:ScoreBreakdown;id:string;tag:string;realm:string;role:RallyDuty['role'];outcome:Outcome;atMs:number;units:number;wounded:number;ownScore:number;groupScore:number;opponentScore:number;target:Point};
const fail=(r:string):never=>{throw Error('RALLY_'+r);};
const int=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[])=>map(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const point=(p:unknown):p is Point=>exact(p,['x','y'])&&validCoord((p as Point).x)&&validCoord((p as Point).y);
const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
const xy=(p:Point)=>({x:p.x,y:p.y});
const uid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128&&!v.includes('/');
export const unitCount=(u:Units)=>Object.values(u).reduce((n,v)=>n+v,0);
// Fictional map speed is the slowest tier's integer speed; mixed corps move together.
export const rallyTravel=(a:Point,b:Point,speed:number)=>MARCH_RULES.baseMs+Math.ceil(distance(a,b)*MARCH_RULES.tileMs*8/speed);
export const rallyAway=(s:State)=>unitCount(s.rallyDuty?.units??{});
export const rallyBusy=(s:State,slot:number,hero:number)=>!!s.rallyDuty&&(slot>0&&s.rallyDuty.slot===slot||hero>0&&s.rallyDuty.hero===hero);
export const rallyLimits=(s:State)=>({maxMembers:Math.min(5,3+Number(s.buildings.CASTLE>=15)+Number(s.buildings.CASTLE>=22)),capacity:Math.min(RALLY_RULES.maxCapacity,formationCapacity(s)*(s.buildings.CASTLE>=22?4:3))});
export const rallyTotals=(r:RallyRecord)=>Object.values(r.entries).reduce((a,e)=>({units:a.units+e.count,score:a.score+e.score,members:a.members+1}),{units:0,score:0,members:0});
export function rallyQuote(s:State,target:Point,slot:number,now:number,r:RallyRecord|null,previousCount?:number){
 const f=formationSummary(s,slot),terms=corpsTerms(s,slot,now),dist=s.home?distance(s.home,target):999;
 // Reuse the already paid mobilization cost. Shrinking never refunds supplies.
 const cost:Resources=previousCount!==undefined?
  {wheat:Math.max(0,f.count-previousCount),iron:Math.max(0,Math.ceil(f.count/4)-Math.ceil(previousCount/4)),gold:0}:
  {wheat:150+f.count+dist*5,iron:60+Math.ceil(f.count/4),gold:35},blockers:string[]=[];
 if(!s.home||dist===0||dist>MARCH_RULES.range)blockers.push('RALLY_RANGE');
 if(s.buildings.CASTLE<RALLY_RULES.castle)blockers.push('RALLY_CASTLE_REQUIRED');
 if(s.cityMarch||s.rallyDuty||s.supportDuty)blockers.push('RALLY_PARTY_BUSY');
 if(s.shieldUntilMs>now)blockers.push('MARCH_SHIELDED');
 if((s.cityCooldownUntilMs??0)>now||(s.rallyCooldownUntilMs??0)>now)blockers.push('MARCH_COOLDOWN');
 if(!f.ready||!f.hero||f.count<MARCH_RULES.minUnits)blockers.push('FORMATION_NOT_READY');
 if(marchSlotBusy(s,slot,f.hero)||rallyBusy(s,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if(r&&(r.phase!=='ASSEMBLY'||now>=r.expiresAtMs))blockers.push('RALLY_ASSEMBLY_CLOSED');
 if(r&&(rallyTotals(r).members>=r.maxMembers||rallyTotals(r).units+f.count>r.capacity))blockers.push('RALLY_CAPACITY');
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]<cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 const durationMs=terms.speed?rallyTravel(s.home??target,target,terms.speed):0;
 const groupMs=Math.max(durationMs,r?assemblyPlan(r,now).durationMs:0);
 const room=r?r.capacity-rallyTotals(r).units:rallyLimits(s).capacity;
 return {slot,hero:f.hero,count:f.count,score:terms.attackScore,speed:terms.speed,durationMs,groupMs,roomAfter:room-f.count,cost,distance:dist,eligible:!blockers.length,blockers};
}
export function targetBlockers(captain:State,target:State|null,now:number,protectedRelation:boolean){
 const b:string[]=[];
 if(!captain.home||!target?.home||target.home.realm!==captain.home.realm||same(captain.home,target.home))b.push('MARCH_TARGET_UNAVAILABLE');
 if(!target||target.buildings.CASTLE<RALLY_RULES.castle||captain.buildings.CASTLE<RALLY_RULES.castle)b.push('RALLY_CASTLE_REQUIRED');
 if(target&&Math.abs(captain.buildings.CASTLE-target.buildings.CASTLE)>MARCH_RULES.maxCastleGap)b.push('MARCH_LEVEL_GAP');
 if(captain.home&&target?.home&&distance(captain.home,target.home)>MARCH_RULES.range)b.push('RALLY_RANGE');
 if(target?.cityMarch||target?.rallyDuty)b.push('RALLY_PARTY_BUSY');
 if((target?.shieldUntilMs??0)>now)b.push('MARCH_SHIELDED');
 if((target?.cityCooldownUntilMs??0)>now||(target?.rallyCooldownUntilMs??0)>now)b.push('MARCH_COOLDOWN');
 if(protectedRelation)b.push('MARCH_PACT_OR_ALLY');
 return b;
}
function reserve(s:State,units:Units){for(const [k,n] of Object.entries(units)){if(!s.troops[k]||s.troops[k].available<n)fail('RESERVATION_INTEGRITY');s.troops[k].available-=n;}}
export function enrollRally(s:State,r:RallyRecord,user:string,identity:string,epoch:string,slot:number,now:number,previousCount?:number){
 const q=rallyQuote(s,r.target,slot,now,r,previousCount);if(!q.eligible)throw Error(q.blockers[0]);
 if(Object.hasOwn(r.entries,identity)||s.rallyReports?.some(x=>x.id===r.id))fail('ALREADY_JOINED');
 const units={...getFormation(s,slot).units};reserve(s,units);for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.cost[k];
 const profile=profileFor(corpsTerms(s,slot,now,units,q.hero),'ATTACK');const home=xy(s.home!);r.entries[identity]={profile,uid:user,identity,epoch,home,slot,hero:q.hero,count:q.count,score:q.score,speed:q.speed,joinedAtMs:now};r.revision++;
 s.rallyDuty={id:r.id,tag:r.tag,realm:r.realm,role:'MEMBER',home,target:r.target,slot,hero:q.hero,units,score:q.score,profile,breakdown:scoreBreakdown(corpsTerms(s,slot,now,units,q.hero),'ATTACK'),speed:q.speed,joinedAtMs:now,departAtMs:null,arriveAtMs:null,returnAtMs:null,wounded:{},deadlineVersion:1};
 return q;
}
export function openRally(s:State,role:Role,tag:string,id:string,realm:string,user:string,identity:string,epoch:string,targetUid:string,targetToken:string,target:Point,old:RallyRecord|null,slot:number,now:number){
 if(role!=='LEADER'&&role!=='OFFICER')fail('STAFF_REQUIRED');if(old&&old.phase!=='CLOSED')fail('ACTIVE');
 const r:RallyRecord={id,realm,tag,revision:old?.revision??0,captain:identity,targetUid,targetToken,target,openedAtMs:now,expiresAtMs:now+RALLY_RULES.assemblyMs,...rallyLimits(s),phase:'ASSEMBLY',entries:{},departAtMs:null,arriveAtMs:null,defenseScore:null,closedAtMs:null,outcome:null};
 const quote=enrollRally(s,r,user,identity,epoch,slot,now);return {r,quote};
}
const rallyBaseEnd=(r:RallyRecord)=>r.departAtMs!+Math.max(...Object.values(r.entries).map(e=>rallyTravel(e.home,r.target,e.speed)));
const mirroredBoost=(t:RallyDuty,r:RallyRecord)=>sameBoosts(t.outboundBoosts,r.outboundBoosts)&&t.outboundBaseEndMs===(r.outboundBoosts?rallyBaseEnd(r):undefined);
export function verifyRallyMember(s:State,r:RallyRecord,e:RallyEntry){
 const t=s.rallyDuty;if(!t||t.id!==r.id||t.tag!==r.tag||t.realm!==r.realm||t.role!=='MEMBER'||!same(t.home,e.home)||!same(t.target,r.target)||t.slot!==e.slot||t.hero!==e.hero||t.score!==e.score||!sameProfile(t.profile,e.profile)||t.speed!==e.speed||unitCount(t.units)!==e.count||t.joinedAtMs!==e.joinedAtMs||t.departAtMs!==r.departAtMs||t.arriveAtMs!==r.arriveAtMs||t.lootVersion!==r.lootVersion||!mirroredBoost(t,r)||t.returnAtMs!==null)return fail('PAIR_INTEGRITY');return t;
}
export function departRally(r:RallyRecord,players:Map<string,State>,d:State,now:number){
 if(r.phase!=='ASSEMBLY'||now<r.openedAtMs+RALLY_RULES.minAssemblyMs||now>=r.expiresAtMs||rallyTotals(r).members<RALLY_RULES.minMembers)fail('LAUNCH_NOT_READY');
 for(const [id,e] of Object.entries(r.entries))verifyRallyMember(players.get(id)!,r,e);
 const duration=assemblyPlan(r,now).durationMs;
 r.phase='MARCHING';r.lootVersion=1;r.departAtMs=now;r.arriveAtMs=now+duration;r.revision++;
 for(const s of players.values()){s.rallyDuty!.departAtMs=now;s.rallyDuty!.arriveAtMs=r.arriveAtMs;s.rallyDuty!.deadlineVersion=1;s.rallyDuty!.lootVersion=1;}
 const guard=reserveDefense(d),terms=corpsTerms(d,guard.slot,now,guard.units,guard.hero),score=Math.floor(terms.defenseScore*RALLY_RULES.defensePercent/100);
 d.rallyDuty={...guard,lootVersion:1,lootProtection:treasuryProtection(d),id:r.id,tag:r.tag,realm:r.realm,role:'DEFENDER',home:xy(d.home!),target:r.target,score,profile:profileFor(terms,'RALLY_DEFENSE'),breakdown:scoreBreakdown(terms,'RALLY_DEFENSE'),speed:terms.speed,joinedAtMs:now,departAtMs:now,arriveAtMs:r.arriveAtMs,returnAtMs:null,wounded:{},deadlineVersion:1};r.defenseScore=score;r.defenseProfile=d.rallyDuty.profile;
}
function release(s:State,t:RallyDuty){if(!restoreStanding(s,t))for(const [k,n] of Object.entries(t.units)){const w=t.wounded[k]??0;s.troops[k].available+=n-w;s.troops[k].wounded+=w;}delete s.rallyDuty;}
function append(s:State,t:RallyDuty,outcome:Outcome,atMs:number,groupScore:number,opponentScore:number,match?:MatchResult,fortWear?:FortWear,loot?:LootReceipt){s.rallyReports=[...(s.rallyReports??[]),{troopReceipt:troopReceipt(t.units,t.wounded),...(loot?{loot}:{}),...(fortWear?{fortWear}:{}),...(match?{match}:{}),...(t.breakdown?{breakdown:t.breakdown}:{}),id:t.id,tag:t.tag,realm:t.realm,role:t.role,outcome,atMs,units:unitCount(t.units),wounded:unitCount(t.wounded),ownScore:t.score,groupScore,opponentScore,target:t.target}].slice(-RALLY_RULES.historyLimit);}
export function leaveRally(s:State,r:RallyRecord,id:string,now:number){
 if(r.phase!=='ASSEMBLY'||now>=r.expiresAtMs||r.captain===id||!r.entries[id])fail('LEAVE_DENIED');
 const t=verifyRallyMember(s,r,r.entries[id]);append(s,t,'LEFT',now,rallyTotals(r).score,0);release(s,t);delete r.entries[id];r.revision++;
 // Cannot rejoin the same rally after leaving; preserved private reports detect duplicate participation.
}
export function closeAssembly(r:RallyRecord,players:Map<string,State>,now:number,expired:boolean){
 if(r.phase!=='ASSEMBLY'||expired&&now<r.expiresAtMs||!expired&&now>=r.expiresAtMs)fail('ASSEMBLY_CLOSED');
 const at=expired?r.expiresAtMs:now,score=rallyTotals(r).score,outcome=expired?'EXPIRED':'CANCELLED';
 for(const [id,e] of Object.entries(r.entries)){const s=players.get(id)!,t=verifyRallyMember(s,r,e);append(s,t,outcome,at,score,0);release(s,t);}
 r.phase='CLOSED';r.closedAtMs=at;r.outcome=outcome;r.revision++;
}
function wound(t:RallyDuty,rate:number){t.wounded=Object.fromEntries(Object.entries(t.units).map(([k,n])=>[k,Math.floor(n*rate/100)]).filter(([,n])=>Number(n)>0)) as Units;}
export function verifyRallyDefender(r:RallyRecord,d:State){
 const t=d.rallyDuty;if(!t||t.role!=='DEFENDER'||t.id!==r.id||t.tag!==r.tag||t.realm!==r.realm||t.score!==r.defenseScore||!sameProfile(t.profile,r.defenseProfile)||!same(t.home,r.target)||!same(t.target,r.target)||t.departAtMs!==r.departAtMs||t.arriveAtMs!==r.arriveAtMs||t.lootVersion!==r.lootVersion||!mirroredBoost(t,r)||t.returnAtMs!==null)return fail('PAIR_INTEGRITY');return t;
}
export function boostRallyOutbound(r:RallyRecord,players:Map<string,State>,d:State,captain:State,item:unknown,now:number){
 if(r.phase!=='MARCHING'||r.departAtMs===null||players.get(r.captain)!==captain)fail('PAIR_INTEGRITY');
 const duties=[verifyRallyDefender(r,d),...Object.entries(r.entries).map(([id,e])=>verifyRallyMember(players.get(id)!,r,e))],base=rallyBaseEnd(r);
 const q=spendBoost(captain,r.departAtMs!,base,r.outboundBoosts,'OUTBOUND',item,now);
 r.outboundBoosts=structuredClone(q.steps);r.arriveAtMs=q.endsAtMs;r.revision++;
 for(const t of duties){t.outboundBaseEndMs=base;t.outboundBoosts=structuredClone(q.steps);t.arriveAtMs=q.endsAtMs;t.deadlineVersion=1;}return q;
}
function rallyOutbound(t:RallyDuty){
 if(t.departAtMs===null||t.arriveAtMs===null)return fail('STATE_INTEGRITY');
 return travelTimeline(t.departAtMs,t.outboundBaseEndMs??t.arriveAtMs,t.outboundBoosts,'OUTBOUND');
}
export function rallyReturnTiming(t:RallyDuty){
 if(t.arriveAtMs===null)return fail('STATE_INTEGRITY');
 const start=t.returnStartedAtMs??t.arriveAtMs,duration=rallyTravel(t.home,t.target,t.speed);
 const fraction=t.returnStartedAtMs===undefined?1000000:rallyOutbound(t).at(start);
 const baseEnd=start+Math.max(MARCH_RULES.baseMs,Math.ceil(duration*fraction/1000000));
 return {start,baseEnd,fraction};
}
export function recallRally(r:RallyRecord,players:Map<string,State>,d:State,now:number){
 if(r.phase!=='MARCHING'||r.departAtMs===null||r.arriveAtMs===null||now<r.departAtMs||now>=r.arriveAtMs)fail('RECALL_NOT_READY');
 const t=verifyRallyDefender(r,d),total=rallyTotals(r).score;
 for(const [id,e] of Object.entries(r.entries)){
  const p=players.get(id)!,m=verifyRallyMember(p,r,e);
  m.returnStartedAtMs=now;m.deadlineVersion=1;const timing=rallyReturnTiming(m);m.returnAtMs=timing.baseEnd;
  append(p,m,'RECALLED',now,total,0);p.rallyCooldownUntilMs=m.returnAtMs+MARCH_RULES.attackerCooldownMs;
 }
 // Recall before combat: no wounded, no supply refund and no newly awarded defender cooldown.
 append(d,t,'RECALLED',now,t.score,0);release(d,t);
 r.phase='CLOSED';r.outcome='RECALLED';r.closedAtMs=now;r.revision++;
}
export function boostRallyReturn(s:State,item:unknown,now:number){
 const t=s.rallyDuty;if(!t||t.role!=='MEMBER'||t.returnAtMs===null||t.arriveAtMs===null)throw Error('MARCH_BOOST_PHASE');
 const timing=rallyReturnTiming(t),q=spendBoost(s,timing.start,timing.baseEnd,t.returnBoosts,'RETURN',item,now);
 t.returnBoosts=structuredClone(q.steps);t.returnAtMs=q.endsAtMs;t.deadlineVersion=1;return q;
}
export function settleRally(r:RallyRecord,players:Map<string,State>,d:State,now:number,supportScore=0,match?:MatchResult){
 if(r.phase!=='MARCHING'||r.arriveAtMs===null||now<r.arriveAtMs)fail('NOT_READY');
 const t=verifyRallyDefender(r,d);
 const total=rallyTotals(r).score,defense=t.score+supportScore,attackers=Object.values(r.entries).map(e=>({score:e.score,profile:e.profile}));
 const result=match??resolveMatch(attackers,[{score:t.score,profile:t.profile},...(supportScore?[{score:supportScore}]:[])]);
 if(result){checkMatch(result,total,defense);if(!matchingSides(result.attackers,attackers)||!includesSide(result.defenders,t.score,t.profile))return fail('PAIR_INTEGRITY');}
 const win=result?.attackerWon??total>defense,at=r.arriveAtMs!,out=win?'VICTORY':'DEFEAT';
 const participants=Object.entries(r.entries).map(([id,e])=>{const p=players.get(id)!,m=verifyRallyMember(p,r,e);wound(m,win?MARCH_RULES.winnerWoundedPercent:MARCH_RULES.loserWoundedPercent);return {id,state:p,units:m.units,wounded:m.wounded};});
 const loot=r.lootVersion===1?settleLoot(d,t.lootProtection!,participants,r.id,now,win):undefined;
 for(const [id,e] of Object.entries(r.entries)){const p=players.get(id)!,m=verifyRallyMember(p,r,e);append(p,m,out,at,total,defense,result,undefined,loot?.receipts.get(id));m.returnAtMs=at+rallyTravel(m.home,r.target,m.speed);m.deadlineVersion=1;p.rallyCooldownUntilMs=m.returnAtMs+MARCH_RULES.attackerCooldownMs;returnRally(p,now);}
 wound(t!,win?MARCH_RULES.loserWoundedPercent:MARCH_RULES.winnerWoundedPercent);append(d,t!,win?'DEFEAT':'VICTORY',at,defense,total,result,wearFortification(d,t.breakdown,'RALLY',!win),loot?.loss);d.rallyCooldownUntilMs=at+MARCH_RULES.defenderCooldownMs;release(d,t!);
 r.phase='CLOSED';r.outcome=out;r.closedAtMs=at;r.revision++;if(supportScore>0)r.reinforcementScore=supportScore;if(result)r.match=result;
}
export function returnRally(s:State,now:number){const t=s.rallyDuty;if(!t||t.returnAtMs===null||now<t.returnAtMs)return false;release(s,t);return true;}
export function checkRallyRecord(raw:unknown,tag:string):RallyRecord|null{
 if(raw===undefined)return null;const r=raw as RallyRecord;
 if(!exact(r,['id','realm','tag','revision','captain','targetUid','targetToken','target','openedAtMs','expiresAtMs','maxMembers','capacity','phase','entries','departAtMs','arriveAtMs','defenseScore','closedAtMs','outcome',...(r?.outboundBoosts!==undefined?['outboundBoosts']:[]),...(r?.reinforcementScore!==undefined?['reinforcementScore']:[]),...(r?.lootVersion!==undefined?['lootVersion']:[]),...(r?.defenseProfile!==undefined?['defenseProfile']:[]),...(r?.match!==undefined?['match']:[])])||r.lootVersion!==undefined&&(r.lootVersion!==1||r.departAtMs===null)||!validId(r.id)||!validKingdom(r.realm)||r.tag!==tag||!validTag(tag)||!int(r.revision,1)||!validId(r.captain)||!uid(r.targetUid)||!validId(r.targetToken)||!point(r.target)||!int(r.openedAtMs)||r.expiresAtMs!==r.openedAtMs+RALLY_RULES.assemblyMs||!int(r.maxMembers,3,5)||!int(r.capacity,300,RALLY_RULES.maxCapacity)||!['ASSEMBLY','MARCHING','CLOSED'].includes(r.phase)||!map(r.entries)||!Object.hasOwn(r.entries,r.captain))return fail('RECORD_INTEGRITY');
 const ids=new Set<string>();for(const [id,e] of Object.entries(r.entries)){if(!exact(e,['uid','identity','epoch','home','slot','hero','count','score','speed','joinedAtMs',...(e?.profile!==undefined?['profile']:[])])||!validId(id)||id!==e.identity||!uid(e.uid)||e.uid===r.targetUid||ids.has(e.uid)||typeof e.epoch!=='string'||!/^\d+:\d+$/.test(e.epoch)||!point(e.home)||same(e.home,r.target)||distance(e.home,r.target)>MARCH_RULES.range||!int(e.slot,1,3)||!int(e.hero,1,10)||!int(e.count,MARCH_RULES.minUnits,10000)||!int(e.score,1)||![8,10,14].includes(e.speed)||!int(e.joinedAtMs,r.openedAtMs,r.expiresAtMs-1))return fail('RECORD_INTEGRITY');if(e.profile!==undefined)checkProfile(e.profile,e.score,e.count);ids.add(e.uid);}
 const totals=rallyTotals(r);if(r.reinforcementScore!==undefined&&(!int(r.reinforcementScore,1)||r.phase!=='CLOSED'||!['VICTORY','DEFEAT'].includes(r.outcome??'')))return fail('RECORD_INTEGRITY');if(totals.members>r.maxMembers||totals.units>r.capacity)return fail('RECORD_INTEGRITY');
 if(r.defenseProfile!==undefined){if(r.defenseScore===null)return fail('RECORD_INTEGRITY');checkProfile(r.defenseProfile,r.defenseScore);}
 if(r.match!==undefined){if(r.phase!=='CLOSED'||!['VICTORY','DEFEAT'].includes(r.outcome??''))return fail('RECORD_INTEGRITY');checkMatch(r.match,totals.score,r.defenseScore!+(r.reinforcementScore??0),r.outcome==='VICTORY');if(!matchingSides(r.match.attackers,Object.values(r.entries).map(e=>({score:e.score,profile:e.profile})))||!includesSide(r.match.defenders,r.defenseScore!,r.defenseProfile))return fail('RECORD_INTEGRITY');}
 if(r.phase==='CLOSED'&&['VICTORY','DEFEAT'].includes(r.outcome??'')&&r.reinforcementScore===undefined&&r.defenseScore!==null){
  const expected=resolveMatch(Object.values(r.entries).map(e=>({score:e.score,profile:e.profile})),[{score:r.defenseScore,profile:r.defenseProfile}]);
  if(!!expected!==!!r.match||r.match&&r.match.defenders.length!==1)return fail('RECORD_INTEGRITY');
 }
 const launched=r.departAtMs!==null;if(launched?(!int(r.departAtMs,r.openedAtMs+RALLY_RULES.minAssemblyMs,r.expiresAtMs-1)||r.arriveAtMs!==travelTimeline(r.departAtMs!,rallyBaseEnd(r),r.outboundBoosts,'OUTBOUND').end||Object.values(r.entries).some(e=>e.joinedAtMs>r.departAtMs!)||!int(r.defenseScore,1)||totals.members<RALLY_RULES.minMembers):r.arriveAtMs!==null||r.defenseScore!==null||r.outboundBoosts!==undefined)return fail('RECORD_INTEGRITY');
 if(r.phase==='ASSEMBLY'?(launched||r.closedAtMs!==null||r.outcome!==null):r.phase==='MARCHING'?(!launched||r.closedAtMs!==null||r.outcome!==null):launched?(r.outcome==='RECALLED'?(!int(r.closedAtMs,r.departAtMs!,r.arriveAtMs!-1)||r.outboundBoosts?.some(b=>b.atMs>r.closedAtMs!)):(r.closedAtMs!==r.arriveAtMs||r.outcome!==((r.match?.attackerWon??totals.score>r.defenseScore!+(r.reinforcementScore??0))?'VICTORY':'DEFEAT'))):!(r.outcome==='EXPIRED'?r.closedAtMs===r.expiresAtMs:r.outcome==='CANCELLED'&&int(r.closedAtMs,r.openedAtMs,r.expiresAtMs-1)))return fail('RECORD_INTEGRITY');return r;
}
export function checkRallyState(s:State){
 if(s.rallyCooldownUntilMs!==undefined&&!int(s.rallyCooldownUntilMs))fail('STATE_INTEGRITY');
 const reports=s.rallyReports??[];if(!Array.isArray(reports)||reports.length>RALLY_RULES.historyLimit)fail('STATE_INTEGRITY');
 const ids=new Set<string>();let last=0;for(const r of reports){if(!exact(r,['id','tag','realm','role','outcome','atMs','units','wounded','ownScore','groupScore','opponentScore','target',...(r?.troopReceipt!==undefined?['troopReceipt']:[]),...(r?.breakdown!==undefined?['breakdown']:[]),...(r?.match!==undefined?['match']:[]),...(r?.fortWear!==undefined?['fortWear']:[]),...(r?.loot!==undefined?['loot']:[])])||!validId(r.id)||ids.has(r.id)||!validTag(r.tag)||!validKingdom(r.realm)||!['MEMBER','DEFENDER'].includes(r.role)||!['VICTORY','DEFEAT','CANCELLED','LEFT','EXPIRED','RECALLED'].includes(r.outcome)||!int(r.atMs,last)||!int(r.units,0,10000)||!int(r.wounded,0,r.units)||r.outcome==='RECALLED'&&(r.wounded!==0||r.opponentScore!==0)||!int(r.ownScore,1)||!int(r.groupScore,1)||!int(r.opponentScore)||!point(r.target))fail('STATE_INTEGRITY');checkTroopReceipt(r.troopReceipt,r.units,r.wounded,r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:r.outcome==='DEFEAT'?MARCH_RULES.loserWoundedPercent:0);if(r.breakdown!==undefined)checkScoreBreakdown(r.breakdown,r.ownScore,r.role==='MEMBER'?'ATTACK':'RALLY_DEFENSE');if(r.match!==undefined){if(!['VICTORY','DEFEAT'].includes(r.outcome))fail('STATE_INTEGRITY');checkMatch(r.match,r.role==='MEMBER'?r.groupScore:r.opponentScore,r.role==='MEMBER'?r.opponentScore:r.groupScore,r.role==='MEMBER'?r.outcome==='VICTORY':r.outcome==='DEFEAT');}if(r.role==='DEFENDER'&&['VICTORY','DEFEAT'].includes(r.outcome)&&r.breakdown?.fortificationCondition!==undefined&&r.breakdown.fortificationLevel>0&&r.fortWear===undefined)fail('STATE_INTEGRITY');if(r.fortWear!==undefined){if(r.role!=='DEFENDER'||!['VICTORY','DEFEAT'].includes(r.outcome))fail('STATE_INTEGRITY');checkFortWear(r.fortWear,r.breakdown,'RALLY',r.outcome==='VICTORY');}if(r.loot!==undefined){if(!['VICTORY','DEFEAT'].includes(r.outcome))fail('STATE_INTEGRITY');checkLootReceipt(r.loot,r.role==='MEMBER'?r.outcome==='VICTORY':r.outcome==='DEFEAT');}ids.add(r.id);last=r.atMs;}
 const t=s.rallyDuty;if(t===undefined)return;
 if(!exact(t,['id','tag','realm','role','home','target','slot','hero','units','score','speed','joinedAtMs','departAtMs','arriveAtMs','returnAtMs','wounded',...(t?.lootVersion!==undefined?['lootVersion']:[]),...(t?.lootProtection!==undefined?['lootProtection']:[]),...(t?.breakdown!==undefined?['breakdown']:[]),...(t?.profile!==undefined?['profile']:[]),...(t?.standingSince!==undefined?['standingSince']:[]),...(t?.outboundBoosts!==undefined?['outboundBoosts','outboundBaseEndMs']:[]),...(t?.returnBoosts!==undefined?['returnBoosts']:[]),...(t?.returnStartedAtMs!==undefined?['returnStartedAtMs']:[]),...(t?.deadlineVersion!==undefined?['deadlineVersion']:[])])||t.deadlineVersion!==undefined&&t.deadlineVersion!==1||!validId(t.id)||!validTag(t.tag)||!s.home||t.realm!==s.home.realm||!point(t.home)||!point(t.target)||!same(s.home,t.home)||!['MEMBER','DEFENDER'].includes(t.role)||s.cityMarch||!int(t.slot,0,3)||!int(t.hero,0,10)||!map(t.units)||!map(t.wounded)||Object.entries(t.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!int(n,1,10000)||!s.troops[k])||Object.entries(t.wounded).some(([k,n])=>!int(n,1,t.units[k]??0))||unitCount(t.units)>formationCapacity(s)||!int(t.score,1)||t.speed!==corpsTerms(s,0,0,t.units,0).speed||!int(t.joinedAtMs))fail('STATE_INTEGRITY');
 checkLootDuty(t);if(t.lootVersion!==undefined&&t.departAtMs===null)fail('STATE_INTEGRITY');if(t.breakdown!==undefined)checkScoreBreakdown(t.breakdown,t.score,t.role==='MEMBER'?'ATTACK':'RALLY_DEFENSE');checkStandingDuty(s,t,t.departAtMs??t.joinedAtMs);if(t.profile!==undefined)checkProfile(t.profile,t.score,unitCount(t.units),t.units,t.breakdown?.doctrine,t.breakdown?Math.floor(t.breakdown.base*t.breakdown.scalePercent/100):t.score);
 if(t.role==='MEMBER'&&(t.slot===0||t.hero===0||unitCount(t.units)<MARCH_RULES.minUnits||same(t.home,t.target)||distance(t.home,t.target)>MARCH_RULES.range)||t.role==='DEFENDER'&&(!same(t.home,t.target)||t.departAtMs===null)||t.slot===0&&(t.hero!==0||unitCount(t.units)!==0)||t.slot>0&&(!t.hero||!s.heroes[String(t.hero)]?.unlocked||!unitCount(t.units)))fail('STATE_INTEGRITY');
 if(t.departAtMs===null?t.arriveAtMs!==null||t.returnAtMs!==null||t.outboundBoosts!==undefined:!int(t.departAtMs,t.joinedAtMs)||!int(t.arriveAtMs,t.departAtMs+1,t.departAtMs+MARCH_RULES.baseMs+MARCH_RULES.range*MARCH_RULES.tileMs))fail('STATE_INTEGRITY');
 if(t.departAtMs!==null){
  const base=t.outboundBaseEndMs??t.arriveAtMs!;
  if(!int(base,t.departAtMs+MARCH_RULES.baseMs,t.departAtMs+MARCH_RULES.baseMs+MARCH_RULES.range*MARCH_RULES.tileMs)||t.role==='MEMBER'&&base<t.departAtMs+rallyTravel(t.home,t.target,t.speed)||t.arriveAtMs!==travelTimeline(t.departAtMs,base,t.outboundBoosts,'OUTBOUND').end)fail('STATE_INTEGRITY');
 }
 if(t.returnStartedAtMs!==undefined&&(t.departAtMs===null||t.arriveAtMs===null||t.returnAtMs===null||!int(t.returnStartedAtMs,t.departAtMs,t.arriveAtMs-1)||t.outboundBoosts?.some(b=>b.atMs>t.returnStartedAtMs!)))fail('STATE_INTEGRITY');
 if(t.returnAtMs===null?(ids.has(t.id)||Object.keys(t.wounded).length>0||t.returnBoosts!==undefined):t.role!=='MEMBER'||!ids.has(t.id)||t.arriveAtMs===null)fail('STATE_INTEGRITY');
 if(t.returnAtMs!==null){const timing=rallyReturnTiming(t);if(t.returnAtMs!==travelTimeline(timing.start,timing.baseEnd,t.returnBoosts,'RETURN').end)fail('STATE_INTEGRITY');}
 // Check conflict using a copy without its own rally duty.
 if(t.slot>0&&marchSlotBusy({...s,rallyDuty:undefined},t.slot,t.hero))fail('STATE_INTEGRITY');
 if(t.returnAtMs!==null){const r=reports.find(x=>x.id===t.id)!,timing=rallyReturnTiming(t),rate=r.outcome==='RECALLED'?0:r.outcome==='VICTORY'?MARCH_RULES.winnerWoundedPercent:MARCH_RULES.loserWoundedPercent;checkTroopReceipt(r.troopReceipt,r.units,r.wounded,rate,t.units,t.wounded);if((r.loot!==undefined)!==(t.lootVersion===1&&r.outcome!=='RECALLED'))fail('STATE_INTEGRITY');if(r.loot)checkLootReceipt(r.loot,r.outcome==='VICTORY',r.outcome==='VICTORY'?lootCapacity(t.units,t.wounded):0);if(!['VICTORY','DEFEAT','RECALLED'].includes(r.outcome)||(r.outcome==='RECALLED')!==(t.returnStartedAtMs!==undefined)||r.atMs!==timing.start||r.units!==unitCount(t.units)||r.wounded!==unitCount(t.wounded)||r.ownScore!==t.score||r.match!==undefined&&!includesSide(r.match.attackers,t.score,t.profile)||!sameScoreBreakdown(t.breakdown,r.breakdown)||r.role!==t.role||r.realm!==t.realm||r.tag!==t.tag||!same(r.target,t.target)||Object.entries(t.units).some(([k,n])=>(t.wounded[k]??0)!==Math.floor(n*rate/100))||s.rallyCooldownUntilMs!==timing.baseEnd+MARCH_RULES.attackerCooldownMs)fail('STATE_INTEGRITY');}
}
export function rallyPersonalView(s:State,now:number){
 const t=s.rallyDuty;let speedups:ReturnType<typeof boostOptions>=[],movement:{atMs:number,progressPpm:number}|null=null;
 if(t?.role==='MEMBER'&&t.departAtMs!==null&&t.arriveAtMs!==null){
  const returning=t.returnAtMs!==null,timing=returning?rallyReturnTiming(t):null,start=timing?.start??t.departAtMs,base=timing?.baseEnd??t.outboundBaseEndMs??t.arriveAtMs,trail=returning?t.returnBoosts:t.outboundBoosts,phase=returning?'RETURN':'OUTBOUND';
  const progress=travelTimeline(start,base,trail,phase).at(now);
  speedups=boostOptions(s,start,base,trail,phase,now);movement={atMs:now,progressPpm:timing?Math.floor(timing.fraction*(1000000-progress)/1000000):progress};
 }
 return {active:t?{...t,speedups,movement,phase:t.returnAtMs!==null?'RETURNING':t.departAtMs===null?'ASSEMBLY':now<t.arriveAtMs!?'MARCHING':'READY'}:null,reports:s.rallyReports??[],cooldownUntilMs:s.rallyCooldownUntilMs??0};
}
export function rallyView(r:RallyRecord|null,id:string,now:number){if(!r)return null;const {targetUid,targetToken,defenseProfile,entries,...publicFields}=r;return {...publicFields,...(r.phase==='ASSEMBLY'?{assembly:assemblyPlan(r,now)}:{}),defenseScore:r.phase==='CLOSED'&&(r.outcome==='VICTORY'||r.outcome==='DEFEAT')?r.defenseScore!+(r.reinforcementScore??0):null,...rallyTotals(r),mine:Object.hasOwn(entries,id),captainMe:r.captain===id,canRecall:r.phase==='MARCHING'&&r.captain===id&&now<r.arriveAtMs!,canLaunch:r.phase==='ASSEMBLY'&&r.captain===id&&now>=r.openedAtMs+RALLY_RULES.minAssemblyMs&&now<r.expiresAtMs&&rallyTotals(r).members>=RALLY_RULES.minMembers,entries:Object.values(entries).map(({uid,epoch,...e})=>e)};}
// Timings use the longest route, identical to departRally. No defender data enters this projection.
export function assemblyPlan(r:RallyRecord,now:number){
 const routes=Object.values(r.entries).map(e=>rallyTravel(e.home,r.target,e.speed));
 const total=rallyTotals(r),durationMs=Math.max(0,...routes);
 const launchAtMs=Math.max(now,r.openedAtMs+RALLY_RULES.minAssemblyMs);
 return {durationMs,launchAtMs,firstArrivalMs:launchAtMs+durationMs,
  missing:Math.max(0,RALLY_RULES.minMembers-total.members),freeMembers:r.maxMembers-total.members,
  freeUnits:r.capacity-total.units,windowOpen:launchAtMs<r.expiresAtMs};
}

function detachForSwap(s:State,r:RallyRecord,user:string,id:string,epoch:string,now:number){
 if(r.phase!=='ASSEMBLY'||now>=r.expiresAtMs)fail('ASSEMBLY_CLOSED');
 const e=r.entries[id];
 if(!e||e.uid!==user||e.identity!==id||e.epoch!==epoch)fail('MEMBERSHIP_CHANGED');
 const duty=verifyRallyMember(s,r,e);
 if(Object.keys(duty.wounded).length||duty.departAtMs!==null)fail('PAIR_INTEGRITY');
 release(s,duty);
 delete r.entries[id];
 return e;
}

// Run on transaction-local drafts only. A failed enrollment never writes either document.
export function swapRallyCorps(s:State,r:RallyRecord,user:string,id:string,epoch:string,slot:number,now:number){
 const old=detachForSwap(s,r,user,id,epoch,now);
 if(old.slot===slot)fail('SAME_CORPS');
 const q=enrollRally(s,r,user,id,epoch,slot,now,old.count);
 r.entries[id].joinedAtMs=old.joinedAtMs;
 s.rallyDuty!.joinedAtMs=old.joinedAtMs;
 return {previousSlot:old.slot,previousCount:old.count,slot,count:q.count,cost:q.cost};
}

export function swapRallyOptions(source:State,record:RallyRecord,user:string,id:string,epoch:string,now:number){
 if(record.phase!=='ASSEMBLY'||now>=record.expiresAtMs||!record.entries[id])return [];
 const s=structuredClone(source),r=structuredClone(record);
 const old=detachForSwap(s,r,user,id,epoch,now);
 return [1,2,3].filter(slot=>slot!==old.slot).map(slot=>rallyQuote(s,r.target,slot,now,r,old.count));
}
