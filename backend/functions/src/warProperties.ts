import {doctrineOf,doctrineTerms,fortificationLevel,fortificationCondition,fortificationTerms,fortificationQuote,doctrineBusy,doctrineCatalog} from './combatDoctrine';
// Original game statistics. Formation hero/equipment are resolved independently of the city's displayed hero.
import type {State} from './engine';
import type {Troop} from './catalog';
import {formationCapacity,getFormation,formationSummary} from './formations';
import {heroStats,modifiers,troopStats} from './strategy';
export type WarUnits=Record<string,number>;
export function corpsTerms(s:State,slot:number,now:number,units:WarUnits=getFormation(s,slot).units,hero=getFormation(s,slot).hero){
 const h=heroStats(s,hero),weapon=h?.weaponId??0;
 // The city's selected hero may not be the commander of this corps. Never copy its weapon by accident.
 const context={...s,equippedHero:hero,equippedWeapon:weapon};
 const m=modifiers(context,now),rows=Object.entries(units).sort(([a],[b])=>a.localeCompare(b)).map(([key,count])=>{
  const [type,level]=key.split(':'),t=type as Troop,stats=troopStats(t,Number(level)),bonus=m.totals[t as 'INFANTRY'|'CAVALRY'|'ARCHER']??0;
  const attack=Math.floor(count*stats.attack*(100+bonus)/100),defense=Math.floor(count*stats.defense*(100+bonus)/100),health=Math.floor(count*stats.health*(100+bonus)/100);
  return {key,count,type,tier:Number(level),base:stats,bonus,attack,defense,health,load:count*stats.load,speed:stats.speed};
 });
 const total=rows.reduce((n,r)=>({count:n.count+r.count,attack:n.attack+r.attack,defense:n.defense+r.defense,health:n.health+r.health,load:n.load+r.load,speed:Math.min(n.speed,r.speed)}),{count:0,attack:0,defense:0,health:0,load:0,speed:1000});
 const heroAttack=h?h.attack+Math.floor(h.health/10)+h.skill*25:0,heroDefense=h?h.defense+Math.floor(h.health/10)+h.skill*25:0;
 const baseWalls=s.buildings.CASTLE*60+s.buildings.ROYAL_CAMP*20;
 const doctrine=doctrineTerms(doctrineOf(s,slot),rows),attackBase=total.attack+Math.floor(total.health/10)+heroAttack,defenseBase=total.defense+Math.floor(total.health/10)+heroDefense;
 const fieldDefenseScore=defenseBase+doctrine.defenseBonus;
 const fortification=fortificationTerms(fortificationLevel(s),baseWalls,fieldDefenseScore,fortificationCondition(s));
 const walls=baseWalls+fortification.wallBonus;
 return {slot,hero,weapon,heroStats:h,capacity:formationCapacity(s),rows,...total,speed:rows.length?total.speed:0,attackScore:attackBase+doctrine.attackBonus,defenseScore:fieldDefenseScore+walls+fortification.garrisonBonus,attackBase,defenseBase,fieldDefenseScore,baseWalls,walls,doctrine,fortification,propertySources:m.sources.filter(x=>['INFANTRY','CAVALRY','ARCHER'].includes(x.property)),propertyTotals:{INFANTRY:m.totals.INFANTRY,CAVALRY:m.totals.CAVALRY,ARCHER:m.totals.ARCHER}};
}
export function warCorpsView(s:State,now:number){
 return {doctrines:doctrineCatalog(),fortification:fortificationQuote(s),presetSlots:3,capacity:formationCapacity(s),capacitySources:{base:200,castle:s.buildings.CASTLE*100,commander:s.commander.level*20,research:s.research.TRAINING*50},corps:[1,2,3].map(slot=>({...corpsTerms(s,slot,now),ready:formationSummary(s,slot).ready,doctrineLocked:doctrineBusy(s,slot)}))};
}

// Persist this arithmetic at dispatch. Later hero, research and fortification changes cannot rewrite a battle.
export function scoreBreakdown(t:ReturnType<typeof corpsTerms>,mode:import('./combatDoctrine').ScoreBreakdown['mode']){
 const defending=mode==='CITY_DEFENSE'||mode==='RALLY_DEFENSE',attack=mode==='ATTACK',scalePercent=mode==='SUPPORT'?80:mode==='RALLY_DEFENSE'?160:100;
 const base=attack?t.attackBase:t.defenseBase,doctrineBonus=attack?t.doctrine.attackBonus:t.doctrine.defenseBonus;
 const walls=defending?t.baseWalls:0,fortificationLevel=defending?t.fortification.level:0,fortificationBonus=defending?t.fortification.wallBonus+t.fortification.garrisonBonus:0;
 return {mode,doctrine:t.doctrine.doctrine,base,doctrineBonus,walls,fortificationLevel,...(defending?{fortificationCondition:t.fortification.condition}:{}),fortificationBonus,scalePercent,score:Math.max(mode==='SUPPORT'?1:0,Math.floor((base+doctrineBonus+walls+fortificationBonus)*scalePercent/100))};
}

// Own fictional army receipt, frozen at settlement. Never includes another player's tiers.
export type TroopReceipt=Record<string,{sent:number;wounded:number}>;
export function troopReceipt(units:WarUnits,wounds:WarUnits):TroopReceipt{
 return Object.fromEntries(Object.keys(units).sort().map(key=>[key,{sent:units[key],wounded:wounds[key]??0}]));
}
export function checkTroopReceipt(raw:unknown,total:number,wounded:number,rate:number,units?:WarUnits,wounds?:WarUnits){
 if(raw===undefined)return; // Historical saves before this release have aggregate counts only.
 const fail=()=>{throw Error('TROOP_RECEIPT_INTEGRITY');};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail();
 const rows=Object.entries(raw as TroopReceipt);
 if(rows.length>30||units&&rows.length!==Object.keys(units).length)return fail();
 let sent=0,injured=0;
 for(const [key,row] of rows){
  if(!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(key)||!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==2||
   !Number.isSafeInteger(row.sent)||row.sent<1||row.sent>10000||!Number.isSafeInteger(row.wounded)||row.wounded!==Math.floor(row.sent*rate/100)||
   units&&row.sent!==units[key]||wounds&&row.wounded!==(wounds[key]??0))return fail();
  sent+=row.sent;injured+=row.wounded;
 }
 if(sent!==total||injured!==wounded)return fail();
}
