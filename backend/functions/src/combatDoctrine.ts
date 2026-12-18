// Original fictional-game rules. No target information is used in a corps quote.
import type {State,Job} from './engine';
export const DOCTRINES=['BALANCED','INFANTRY_GUARD','CAVALRY_WING','ARCHER_RANK','COMBINED_ARMS','ADAPTIVE'] as const;
export type Doctrine=typeof DOCTRINES[number];
export type TroopClass='INFANTRY'|'CAVALRY'|'ARCHER';
export type DoctrineRow={type:string;count:number;attack:number;defense:number};
export const FORTIFICATION_RULES={max:10,castleBase:5,castleStep:2,campBase:2,campStep:1,wallPercentPerLevel:12,garrisonPercentPerLevel:2} as const;
export const validDoctrine=(d:unknown):d is Doctrine=>DOCTRINES.includes(d as Doctrine);
export const doctrineOf=(s:State,slot:number):Doctrine=>s.warDoctrines?.[String(slot)]??'BALANCED';
export const fortificationLevel=(s:State)=>s.fortificationLevel??0;
const total=(rows:DoctrineRow[],key:'attack'|'defense')=>rows.reduce((n,r)=>n+r[key],0);
const favored:Partial<Record<Doctrine,{type:TroopClass;attack:number;defense:number}>>={
 INFANTRY_GUARD:{type:'INFANTRY',attack:8,defense:20},
 CAVALRY_WING:{type:'CAVALRY',attack:20,defense:6},
 ARCHER_RANK:{type:'ARCHER',attack:16,defense:12}
};
export function doctrineCatalog(){return DOCTRINES.map(doctrine=>({doctrine,focus:favored[doctrine]?.type??null,attackMax:favored[doctrine]?.attack??(doctrine==='COMBINED_ARMS'?15:0),defenseMax:favored[doctrine]?.defense??(doctrine==='COMBINED_ARMS'?18:0),matchup:doctrine==='ADAPTIVE'}));}
export function doctrineTerms(doctrine:Doctrine,rows:DoctrineRow[]){
 const counts={INFANTRY:0,CAVALRY:0,ARCHER:0};
 for(const r of rows)if(Object.hasOwn(counts,r.type))counts[r.type as TroopClass]+=r.count;
 const count=Object.values(counts).reduce((a,b)=>a+b,0);
 // Combined arms requires real units of all three classes; token units give no meaningful bonus.
 const coverage=count?Math.floor(100*Math.min(...Object.values(counts))/count):0;
 const focus=favored[doctrine];
 let attackBonus=0,defenseBonus=0,attackPercent=0,defensePercent=0;
 if(focus){
  const selected=rows.filter(r=>r.type===focus.type);
  attackPercent=focus.attack;defensePercent=focus.defense;
  attackBonus=Math.floor(total(selected,'attack')*attackPercent/100);
  defenseBonus=Math.floor(total(selected,'defense')*defensePercent/100);
 }else if(doctrine==='COMBINED_ARMS'){
  attackPercent=Math.min(15,Math.floor(coverage*15/30));
  defensePercent=Math.min(18,Math.floor(coverage*18/30));
  attackBonus=Math.floor(total(rows,'attack')*attackPercent/100);
  defenseBonus=Math.floor(total(rows,'defense')*defensePercent/100);
 }
 return {doctrine,counts,coverage,attackPercent,defensePercent,attackBonus,defenseBonus};
}
export function fortificationTerms(level:number,walls:number,fieldDefense:number){
 return {level,wallBonus:Math.floor(walls*level*FORTIFICATION_RULES.wallPercentPerLevel/100),garrisonBonus:Math.floor(fieldDefense*level*FORTIFICATION_RULES.garrisonPercentPerLevel/100)};
}
export function doctrineBusy(s:State,slot:number){
 return [s.standingGarrison,s.cityMarch,...(s.extraCityMarches??[]),s.rallyDuty,s.supportDuty,s.landDuty,s.wildlife?.active].some(d=>d?.slot===slot);
}
export function fortificationQuote(s:State){
 const level=fortificationLevel(s),next=level+1,active=s.jobs.find(j=>j.kind==='FORTIFICATION')??null;
 const castle=FORTIFICATION_RULES.castleBase+next*FORTIFICATION_RULES.castleStep,camp=FORTIFICATION_RULES.campBase+next*FORTIFICATION_RULES.campStep;
 const resources={wheat:6000*next**3,iron:10000*next**3,gold:3500*next**3};
 const durationMs=next**2*30*60000;
 const blockers:string[]=[];
 if(level>=FORTIFICATION_RULES.max)blockers.push('FORTIFICATION_MAX');
 if(s.buildings.CASTLE<castle||s.buildings.ROYAL_CAMP<camp)blockers.push('FORTIFICATION_REQUIREMENTS');
 if(s.jobs.some(j=>['BUILD','HAZM','FORTIFICATION'].includes(j.kind)))blockers.push('QUEUE_BUSY');
 if((Object.keys(resources) as (keyof typeof resources)[]).some(k=>s.resources[k]<resources[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {level,next,castle,camp,resources,durationMs,power:level**2*90,nextPower:Math.min(FORTIFICATION_RULES.max,next)**2*90,active,eligible:!blockers.length,blockers};
}
export function checkDoctrineState(s:State){
 const level=fortificationLevel(s);
 if(s.fortificationLevel===null||!Number.isSafeInteger(level)||level<0||level>FORTIFICATION_RULES.max||level>0&&(s.buildings.CASTLE<FORTIFICATION_RULES.castleBase+level*FORTIFICATION_RULES.castleStep||s.buildings.ROYAL_CAMP<FORTIFICATION_RULES.campBase+level*FORTIFICATION_RULES.campStep))throw Error('FORTIFICATION_INTEGRITY');
 if(s.warDoctrines!==undefined&&(!s.warDoctrines||typeof s.warDoctrines!=='object'||Array.isArray(s.warDoctrines)||Object.entries(s.warDoctrines).some(([slot,d])=>!['1','2','3'].includes(slot)||!validDoctrine(d))))throw Error('DOCTRINE_INTEGRITY');
 const jobs=s.jobs.filter(j=>j.kind==='FORTIFICATION');
 if(jobs.length>1||jobs.length&&s.jobs.some(j=>j.kind==='BUILD'||j.kind==='HAZM'))throw Error('FORTIFICATION_QUEUE_INTEGRITY');
 if(jobs.length){const j=jobs[0],q=fortificationQuote(s);
  if(j.target!=='WALLS'||j.amount!==1||j.source!==undefined||level>=FORTIFICATION_RULES.max||s.buildings.CASTLE<q.castle||s.buildings.ROYAL_CAMP<q.camp||Object.entries(q.resources).some(([k,v])=>j.cost[k as keyof Job['cost']]!==v)||j.endsAtMs-j.startsAtMs>q.durationMs||j.endsAtMs<j.startsAtMs)throw Error('FORTIFICATION_JOB_INTEGRITY');
 }
}

export type ScoreBreakdown={mode:'ATTACK'|'CITY_DEFENSE'|'RALLY_DEFENSE'|'SUPPORT';doctrine:Doctrine;base:number;doctrineBonus:number;walls:number;fortificationLevel:number;fortificationBonus:number;scalePercent:number;score:number};
export function checkScoreBreakdown(b:unknown,score:number,mode:ScoreBreakdown['mode'],allowHostSupport=false){
 const x=b as ScoreBreakdown;
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==9||x.mode!==mode||!validDoctrine(x.doctrine))throw Error('DOCTRINE_SCORE_INTEGRITY');
 for(const k of ['base','doctrineBonus','walls','fortificationLevel','fortificationBonus','scalePercent','score'] as const)if(!Number.isSafeInteger(x[k])||x[k]<0)throw Error('DOCTRINE_SCORE_INTEGRITY');
 if(x.fortificationLevel>10||['BALANCED','ADAPTIVE'].includes(x.doctrine)&&x.doctrineBonus!==0||x.doctrineBonus>Math.floor(x.base*20/100)||x.scalePercent!==(mode==='SUPPORT'?80:mode==='RALLY_DEFENSE'?160:100)||(['ATTACK','SUPPORT'].includes(mode)&&(x.walls!==0||x.fortificationLevel!==0||x.fortificationBonus!==0))||x.fortificationLevel===0&&x.fortificationBonus!==0)throw Error('DOCTRINE_SCORE_INTEGRITY');
 if((mode==='CITY_DEFENSE'||mode==='RALLY_DEFENSE')&&x.fortificationBonus!==Math.floor(x.walls*x.fortificationLevel*FORTIFICATION_RULES.wallPercentPerLevel/100)+Math.floor((x.base+x.doctrineBonus)*x.fortificationLevel*FORTIFICATION_RULES.garrisonPercentPerLevel/100))throw Error('DOCTRINE_SCORE_INTEGRITY');
 if(x.score!==Math.max(mode==='SUPPORT'?1:0,Math.floor((x.base+x.doctrineBonus+x.walls+x.fortificationBonus)*x.scalePercent/100))||(allowHostSupport?x.score>score:x.score!==score))throw Error('DOCTRINE_SCORE_INTEGRITY');
}
export function sameScoreBreakdown(a?:ScoreBreakdown,b?:ScoreBreakdown){
 if(!a||!b)return a===b;return (Object.keys(a) as (keyof ScoreBreakdown)[]).every(k=>a[k]===b[k])&&Object.keys(a).length===Object.keys(b).length;
}
