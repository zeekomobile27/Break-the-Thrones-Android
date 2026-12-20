import {palaceWindow} from './realm';
import {CAMPAIGN_BASIS,checkPalaceParts,type PalaceScoreParts} from './palaceCampaign';
/** Server-owned weekly stewardship contest. No client scores or paid entries. */
export const PALACE_REQUIRED_LEVEL=10;
const WEEK=604800000;
export type PalaceLeader={id:string;points:number};
type TeamMember=PalaceLeader & {tag:string};
type TeamStanding={tag:string;points:number;contributors:number;counted:number};
type TeamResult={teams:number;eligible:number;ranking:TeamStanding[];leader:TeamStanding|null;winningIds:string[]};
const validTag=(x:unknown):x is string=>typeof x==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(x);
export function rankTeams(roster:TeamMember[],projection?:PalaceLeader[]):TeamResult{
 const scores=projection?new Map(projection.map(p=>[p.id,p.points])):null;
 const groups=new Map<string,PalaceLeader[]>();
 for(const m of roster){const members=groups.get(m.tag)??[];members.push({id:m.id,points:scores?.get(m.id)??m.points});groups.set(m.tag,members);}
 const entries=[...groups].map(([tag,members])=>{const positive=rank(members),best=positive.slice(0,5),points=best.reduce((n,m)=>n+m.points,0);if(!valid(points))fail('PALACE_INVALID_SCORE');return {row:{tag,points,contributors:positive.length,counted:best.length},ids:best.map(m=>m.id)};}).filter(x=>x.row.contributors>=2).sort((a,b)=>b.row.points-a.row.points||(a.row.tag<b.row.tag?-1:a.row.tag>b.row.tag?1:0));
 return {teams:groups.size,eligible:entries.length,ranking:entries.slice(0,20).map(x=>x.row),leader:entries[0]?.row??null,winningIds:entries[0]?.ids??[]};
}
function publicTeams(result:TeamResult){const {winningIds,...view}=result;return view;}
export type PalaceRound={weekId:number;participants:number;leader:PalaceLeader|null;ranking:PalaceLeader[];projections?:PalaceLeader[];basis?:typeof CAMPAIGN_BASIS;teamRoster?:TeamMember[]};
export type PalaceResult=Omit<PalaceRound,'projections'|'teamRoster'> & {closedAtMs:number;scoring?:'CUTOFF'|'LEGACY';finalScores?:PalaceLeader[];teamResult?:TeamResult};
export type PalaceLedger={round:PalaceRound|null;history:PalaceResult[]};
export type PalaceMember={weekId:number;baseline:number;points:number;basis?:typeof CAMPAIGN_BASIS;teamTag?:string|null;baselineParts?:PalaceScoreParts};
export type PalaceAction='JOIN'|'RECORD';
export const emptyPalace=():PalaceLedger=>({round:null,history:[]});
export const PALACE_HISTORY_LIMIT=8, PALACE_RANKING_LIMIT=20;
// Bounded single-document emulator implementation; production must shard/index registrations.
export const PALACE_PARTICIPANT_LIMIT=500;
function valid(n:number){return Number.isSafeInteger(n)&&n>=0;}
function fail(reason:string):never{throw new Error(reason);}
// The same UTC week anchor as palaceWindow. End is Saturday 19:00 UTC.
export function palaceEndOf(weekId:number){return weekId*WEEK-259200000+5*86400000+19*3600000;}
function validLeader(x:unknown):x is PalaceLeader{
 if(!x||typeof x!=='object')return false;
 const row=x as PalaceLeader;
 return typeof row.id==='string'&&/^[a-f0-9]{64}$/.test(row.id)&&valid(row.points);
}
function rank(scores:PalaceLeader[]){return scores.filter(x=>x.points>0).sort((a,b)=>b.points-a.points);}
function assertActiveRound(r:PalaceRound){
 if(!valid(r.weekId)||!valid(r.participants)||!Array.isArray(r.ranking)||r.ranking.length>PALACE_RANKING_LIMIT||r.ranking.length>r.participants||r.ranking.some((x,i)=>!validLeader(x)||x.points===0||(i>0&&r.ranking[i-1].points<x.points))||new Set(r.ranking.map(x=>x.id)).size!==r.ranking.length)fail('PALACE_STATE_INCONSISTENT');
 if(r.basis!==undefined&&r.basis!==CAMPAIGN_BASIS)fail('PALACE_STATE_INCONSISTENT');
 if(r.basis===CAMPAIGN_BASIS){
  if(!Array.isArray(r.teamRoster)||!Array.isArray(r.projections)||r.teamRoster.length>r.participants)fail('PALACE_STATE_INCONSISTENT');
  const scores=new Map(r.projections.map(x=>[x.id,x.points]));
  if(r.teamRoster.some(x=>!validLeader(x)||!validTag(x.tag)||(scores.get(x.id)??-1)<x.points)||new Set(r.teamRoster.map(x=>x.id)).size!==r.teamRoster.length)fail('PALACE_STATE_INCONSISTENT');
 }else if(r.teamRoster!==undefined)fail('PALACE_STATE_INCONSISTENT');
 const first=r.ranking[0];
 if(first?(!validLeader(r.leader)||r.leader.id!==first.id||r.leader.points!==first.points):r.leader!==null)fail('PALACE_STATE_INCONSISTENT');
 if(r.projections!==undefined){
  if(!Array.isArray(r.projections)||r.participants>PALACE_PARTICIPANT_LIMIT||r.projections.length!==r.participants||r.projections.some(x=>!validLeader(x)))fail('PALACE_STATE_INCONSISTENT');
  const scores=new Map(r.projections.map(x=>[x.id,x.points]));
  if(scores.size!==r.participants||r.ranking.some(x=>(scores.get(x.id)??-1)<x.points))fail('PALACE_STATE_INCONSISTENT');
 }
}

export function advancePalace(old:PalaceLedger,now:number):PalaceLedger {
 if(!valid(now))fail('PALACE_INVALID_TIME');
 const r=old.round;if(!r)return old;assertActiveRound(r);if(now<palaceEndOf(r.weekId))return old;
 const {projections,teamRoster,...round}=r;
 const ranking=projections?rank(projections).slice(0,PALACE_RANKING_LIMIT):round.ranking;
 return {round:null,history:[{...round,ranking,leader:ranking[0]??null,closedAtMs:palaceEndOf(r.weekId),scoring:projections?'CUTOFF' as const:'LEGACY' as const,...(projections?{finalScores:projections}:{}),...(teamRoster?{teamResult:rankTeams(teamRoster,projections)}:{})},...old.history].slice(0,PALACE_HISTORY_LIMIT)};
}
export function updatePalace(old:PalaceLedger,member:PalaceMember|undefined,action:PalaceAction,weekId:number,id:string,personalPoints:number,realmLevel:number,now:number,forecastPoints?:number,campaign?:{tag:string|null;baselineParts?:PalaceScoreParts}){
 if(forecastPoints!==undefined&&(!valid(forecastPoints)||forecastPoints<personalPoints))fail('PALACE_INVALID_FORECAST');
 if(!valid(personalPoints)||!valid(weekId)||!/^[a-f0-9]{64}$/.test(id))fail('PALACE_INVALID_DATA');
 const window=palaceWindow(now,realmLevel);
 if(weekId!==window.weekId)fail('PALACE_WEEK_CHANGED');
 if(window.phase!=='OPEN')fail('PALACE_NOT_OPEN');
 const base=advancePalace(old,now);const r:PalaceRound=base.round??{weekId,participants:0,leader:null,ranking:[],...(forecastPoints!==undefined?{projections:[]} : {}),...(campaign?{basis:CAMPAIGN_BASIS,teamRoster:[]}:{})};
 if(r.weekId!==weekId)fail('PALACE_WEEK_CHANGED');
 const existing=member?.weekId===weekId?member:undefined;
 if(existing?.baselineParts!==undefined){if(existing.basis!==CAMPAIGN_BASIS)fail('PALACE_INVALID_MEMBER');checkPalaceParts(existing.baselineParts,existing.baseline);}
 if(action==='JOIN'){
  if(existing)return {ledger:base,member:existing,changed:base!==old,memberChanged:false};
  if(r.basis===CAMPAIGN_BASIS&&(!campaign||(campaign.tag!==null&&!validTag(campaign.tag))||forecastPoints===undefined))fail('PALACE_INVALID_TEAM');
  if(campaign?.baselineParts!==undefined)checkPalaceParts(campaign.baselineParts,personalPoints);
  const participants=r.participants+1;if(!valid(participants)||(r.projections&&participants>PALACE_PARTICIPANT_LIMIT))fail('PALACE_LIMIT');
  if(r.projections&&(forecastPoints===undefined||r.projections.length!==r.participants||r.projections.some(x=>x.id===id)))fail('PALACE_STATE_INCONSISTENT');
  const nextRound={...r,participants,...(r.teamRoster&&campaign?.tag?{teamRoster:[...r.teamRoster,{id,tag:campaign.tag,points:0}]}:{}),...(r.projections?{projections:[...r.projections,{id,points:forecastPoints!-personalPoints}]}:{})};
  return {ledger:{...base,round:nextRound},member:{weekId,baseline:personalPoints,points:0,...(r.basis===CAMPAIGN_BASIS?{basis:CAMPAIGN_BASIS,teamTag:campaign!.tag,...(campaign!.baselineParts?{baselineParts:{...campaign!.baselineParts}}:{})}:{})},changed:true,memberChanged:true};
 }
 if(action!=='RECORD')fail('PALACE_INVALID_ACTION');
 if(!existing)fail('PALACE_JOIN_REQUIRED');
 if(!valid(existing.baseline)||!valid(existing.points)||personalPoints<existing.baseline||existing.points>personalPoints-existing.baseline)fail('PALACE_INVALID_MEMBER');
 if(r.basis===CAMPAIGN_BASIS){
  const row=r.teamRoster!.find(x=>x.id===id);
  if(existing.basis!==CAMPAIGN_BASIS||existing.teamTag===undefined||(existing.teamTag!==null&&!validTag(existing.teamTag))||(row?.tag??null)!==existing.teamTag||(row&&row.points!==existing.points))fail('PALACE_INVALID_MEMBER');
 }
 const points=personalPoints-existing.baseline;
 const teamChanged=!!r.teamRoster?.some(x=>x.id===id&&x.points!==points);
 const teamRoster=teamChanged?r.teamRoster!.map(x=>x.id===id?{...x,points}:x):r.teamRoster;
 let projectionChanged=false;let projections=r.projections;
 if(projections){
  if(forecastPoints===undefined||projections.length!==r.participants||!projections.some(x=>x.id===id))fail('PALACE_STATE_INCONSISTENT');
  const projected=forecastPoints-existing.baseline;
  projectionChanged=projections.some(x=>x.id===id&&x.points!==projected);
  if(projectionChanged)projections=projections.map(x=>x.id===id?{id,points:projected}:x);
 }
 if(points===existing.points)return {ledger:projectionChanged?{...base,round:{...r,projections}}:base,member:existing,changed:base!==old||projectionChanged,memberChanged:false};
 // Stable sort: first to record an equal score keeps precedence. Keep only the top 20.
 const ranking=[...r.ranking.filter(x=>x.id!==id),{id,points}].sort((a,b)=>b.points-a.points).slice(0,PALACE_RANKING_LIMIT);
 const rankingChanged=ranking.length!==r.ranking.length||ranking.some((x,i)=>x.id!==r.ranking[i]?.id||x.points!==r.ranking[i]?.points);
 const leader=ranking[0]??null;
 return {ledger:rankingChanged||projectionChanged||teamChanged?{...base,round:{...r,ranking,leader,...(teamRoster?{teamRoster}:{}),...(projections?{projections}:{})}}:base,member:{...existing,points},changed:base!==old||rankingChanged||projectionChanged||teamChanged,memberChanged:true};
}
// Team's own race planning only: no private opponent membership or per-player points.
export function palaceTeamRace(r:PalaceRound|null,member:PalaceMember|undefined,id:string){
 if(!r?.teamRoster||!r.projections||!member?.teamTag||member.weekId!==r.weekId)return null;
 assertActiveRound(r);
 const team=r.teamRoster.filter(x=>x.tag===member.teamTag),projected=new Map(r.projections.map(x=>[x.id,x.points]));
 if(!team.some(x=>x.id===id))fail('PALACE_INVALID_MEMBER');
 const best=rank(team.map(x=>({id:x.id,points:projected.get(x.id)!}))),counted=best.slice(0,5),points=counted.reduce((n,m)=>n+m.points,0);
 const result=rankTeams(r.teamRoster,r.projections),leader=result.leader,position=result.ranking.findIndex(x=>x.tag===member.teamTag);
 return {tag:member.teamTag,registered:team.length,contributors:best.length,requiredContributors:2,counted:counted.length,cap:5,
  projectedPoints:points,ownCounted:counted.some(x=>x.id===id),qualified:best.length>=2,projectedRank:position<0?null:position+1,
  leader:leader?{tag:leader.tag,points:leader.points}:null,gapToLead:leader?.tag===member.teamTag?0:leader?Math.max(0,leader.points-points+1):0};
}
export function palaceView(old:PalaceLedger,member:PalaceMember|undefined,personalPoints:number,realmLevel:number,now:number,id:string){
 const ledger=advancePalace(old,now),window=palaceWindow(now,realmLevel);
 const r=ledger.round?.weekId===window.weekId?ledger.round:null;
 const mine=member?.weekId===window.weekId?member:undefined;
 const last=ledger.history[0]??null;
 const currentResult=ledger.history.find(x=>x.weekId===window.weekId);
 const projected=r?.projections?.find(x=>x.id===id);
 // Closed score must include cutoff completions even when the member never returned.
 const finalRank=currentResult?.finalScores?.find(x=>x.id===id)??currentResult?.ranking.find(x=>x.id===id);
 const finalRankIndex=currentResult?rank(currentResult.finalScores??currentResult.ranking).findIndex(x=>x.id===id):-1;
 const liveRankIndex=r?.ranking.findIndex(x=>x.id===id)??-1;
 const lastPersonal=last?.finalScores?.find(x=>x.id===id)??last?.ranking.find(x=>x.id===id);
 // A term expires at the end of the next weekly contest, even if it has no entrants.
 const liveTeams=r?.teamRoster?rankTeams(r.teamRoster):null;
 const forecastTeams=r?.teamRoster?rankTeams(r.teamRoster,r.projections):null;
 const teams=liveTeams??currentResult?.teamResult??null;
 const teamCrown=last?.teamResult?.leader&&now<last.closedAtMs+WEEK?{...last.teamResult.leader,untilMs:last.closedAtMs+WEEK}:null;
 const crown=last?.leader&&now<last.closedAtMs+WEEK?{...last.leader,untilMs:last.closedAtMs+WEEK}:null;
 return {...window,mode:'SHARED_EMULATOR',contest:'STEWARDSHIP',participants:r?.participants??(last?.weekId===window.weekId?last.participants:0),leader:r?.leader??(last?.weekId===window.weekId?last.leader:null),ranking:r?.ranking??(last?.weekId===window.weekId?last.ranking:[]),joined:!!mine,personalPoints:finalRank?.points??mine?.points??0,personalRank:currentResult?(finalRankIndex>=0?finalRankIndex+1:null):(liveRankIndex>=0?liveRankIndex+1:null),lastPersonalResult:last&&lastPersonal?{weekId:last.weekId,points:lastPersonal.points}:null,scoring:r?.projections||currentResult?.scoring==='CUTOFF'?'CUTOFF':'LEGACY',rankingProvisional:window.phase==='OPEN',projectedPersonalPoints:projected?.points??null,unrecordedPoints:window.phase==='OPEN'&&mine?Math.max(0,personalPoints-mine.baseline-mine.points):0,crown,isRuler:crown?.id===id,basis:r?.basis??currentResult?.basis??'LEGACY',nextBasis:CAMPAIGN_BASIS,teamTag:mine?.teamTag??null,teams:teams?publicTeams(teams):null,projectedTeams:forecastTeams?publicTeams(forecastTeams):null,teamCrown,history:ledger.history.map(({finalScores,teamResult,...result})=>({...result,...(teamResult?{teamResult:publicTeams(teamResult)}:{})}))};
}

export type PalaceArchive={weekId:number;closedAtMs:number;scores:PalaceLeader[];winningIds:string[];winningTag?:string|null;winningPoints?:number};
export function palaceArchive(result:PalaceResult):PalaceArchive|null{
 if(result.basis!==CAMPAIGN_BASIS)return null;
 if(!result.finalScores||!result.teamResult)fail('PALACE_ARCHIVE_INVALID');
 return checkPalaceArchive({weekId:result.weekId,closedAtMs:result.closedAtMs,scores:result.finalScores,winningIds:result.teamResult.winningIds,winningTag:result.teamResult.leader?.tag??null,winningPoints:result.teamResult.leader?.points??0},result.weekId);
}
export function checkPalaceArchive(raw:unknown,weekId:number):PalaceArchive{
 const a=raw as PalaceArchive;
 if(!a||a.weekId!==weekId||!valid(weekId)||a.closedAtMs!==palaceEndOf(weekId)||!Array.isArray(a.scores)||a.scores.length>PALACE_PARTICIPANT_LIMIT||a.scores.some(x=>!validLeader(x))||new Set(a.scores.map(x=>x.id)).size!==a.scores.length||!Array.isArray(a.winningIds)||a.winningIds.length>5||a.winningIds.length===1||new Set(a.winningIds).size!==a.winningIds.length||a.winningIds.some(id=>!a.scores.some(x=>x.id===id&&x.points>0)))fail('PALACE_ARCHIVE_INVALID');
 if(a.winningTag!==undefined||a.winningPoints!==undefined){
  const points=a.winningIds.reduce((n,id)=>n+a.scores.find(x=>x.id===id)!.points,0);
  if(a.winningPoints!==points||!valid(points)||(a.winningIds.length? !validTag(a.winningTag):a.winningTag!==null))fail('PALACE_ARCHIVE_INVALID');
 }
 return a;
}

// A finalized campaign is the sole source of the royal term. Validate the winning
// alliance summary against the frozen individual cutoff scores before granting authority.
export function checkPalaceWinner(r:PalaceResult):string|null{
 if(!r.teamResult)return null;
 const t=r.teamResult,a=palaceArchive(r);
 if(!a||!Array.isArray(t.ranking)||t.ranking.length>PALACE_RANKING_LIMIT||!valid(t.teams)||t.teams>r.participants||!valid(t.eligible)||t.eligible>t.teams||t.eligible>Math.floor(r.participants/2)||a.scores.length!==r.participants||t.ranking.length!==Math.min(t.eligible,PALACE_RANKING_LIMIT)||new Set(t.ranking.map(x=>x.tag)).size!==t.ranking.length)fail('PALACE_ARCHIVE_INVALID');
 for(const [i,row] of t.ranking.entries()){
  if(!validTag(row.tag)||!valid(row.points)||row.points===0||!valid(row.contributors)||row.contributors<2||row.contributors>r.participants||row.counted!==Math.min(5,row.contributors)||i>0&&(t.ranking[i-1].points<row.points||t.ranking[i-1].points===row.points&&t.ranking[i-1].tag>=row.tag))fail('PALACE_ARCHIVE_INVALID');
 }
 const head=t.ranking[0];
 if(!head){if(t.leader!==null||a.winningIds.length)fail('PALACE_ARCHIVE_INVALID');return null;}
 if(!t.leader||t.leader.tag!==head.tag||t.leader.points!==head.points||t.leader.contributors!==head.contributors||t.leader.counted!==head.counted||a.winningIds.length!==head.counted||a.scores.length!==r.participants||a.winningIds.reduce((n,id)=>n+a.scores.find(x=>x.id===id)!.points,0)!==head.points)fail('PALACE_ARCHIVE_INVALID');
 return head.tag;
}
