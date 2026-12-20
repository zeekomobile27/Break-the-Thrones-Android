import {corpsTerms} from './warProperties';
// Canonical equipment roster; no client-supplied stats or extra ownership records.
import type {State} from './engine';
import {cityDuties,marchSlotBusy} from './cityMarch';
import {heroStats} from './strategy';
import {adventureState} from './adventures';
import {frontier} from './frontier';
import {trials} from './trials';
import {getFormation} from './formations';
import type {corpsCommandView} from './corpsCommand';

export const heroCommitted=(s:State,hero:number)=>hero>0&&marchSlotBusy(s,-1,hero);
export function equipmentAssignments(s:State):Record<string,number>{
 return Object.fromEntries(Array.from({length:10},(_,i)=>i+1).filter(id=>s.heroes[String(id)].unlocked)
  .map(id=>[String(id),id===s.equippedHero?s.equippedWeapon:s.heroLoadouts?.[String(id)]??0]));
}
export function validEquipmentPlan(raw:unknown):raw is Record<string,number>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
 const pairs=Object.entries(raw);
 return pairs.length<=10&&pairs.every(([k,v])=>/^(?:[1-9]|10)$/.test(k)&&Number.isInteger(v)&&v>=0&&v<=4);
}
// Validate the entire next roster before any mutation. Zero means unequipped, never an item.
export function equipmentPlanError(s:State,next:Record<string,number>):string|null{
 const current=equipmentAssignments(s),keys=Object.keys(current);
 if(Object.keys(next).length!==keys.length||keys.some(k=>!Object.hasOwn(next,k)))return 'LOADOUT_ROSTER_CHANGED';
 const assigned=new Set<number>();
 for(const k of keys){
  const weapon=next[k];
  if(weapon&&!s.weapons[String(weapon)]?.owned)return 'WEAPON_REQUIREMENTS';
  if(weapon&&assigned.has(weapon))return 'WEAPON_ASSIGNED';
  if(weapon)assigned.add(weapon);
  if(weapon!==current[k]&&heroCommitted(s,Number(k)))return 'FORMATION_OR_HERO_AWAY';
 }
 return null;
}
export function commitEquipmentPlan(s:State,next:Record<string,number>){
 // Call only after validation. Preserve legacy loose city equipment unless reassigned.
 const loose=s.equippedHero===0&&!Object.values(next).includes(s.equippedWeapon)?s.equippedWeapon:0;
 s.heroLoadouts={...next};
 s.equippedWeapon=s.equippedHero?next[String(s.equippedHero)]??0:loose;
}
// Scores are from the immutable mission snapshot, never reconstructed from today's character stats.
function committedScore(s:State,d:ReturnType<typeof corpsCommandView>['duties'][number]):number|null{
 switch(d.kind){
  case 'CITY': return cityDuties(s).find(t=>t.id===d.id)?.score??null;
  case 'RALLY': return s.rallyDuty?.score??null;
  case 'SUPPORT': return s.supportDuty?.score??null;
  case 'FRONTIER': return frontier(s).active?.terms.score??null;
  case 'WILDLIFE': return s.wildlife?.active?.score??null;
  case 'PALACE': return s.palaceDuty?.attack??null;
  case 'CONTEST': return s.landDuty?.score??null;
  case 'JOURNEY': return adventureState(s).active.find(t=>t.id===d.id)?.score??null;
  case 'TRIAL': return trials(s).active?.terms.score??null;
  case 'GARRISON': return null; // live standing defence, not a dispatched battle
 }
}
export function characterCommandView(s:State,command:ReturnType<typeof corpsCommandView>){
 const assignments=equipmentAssignments(s);
 const heroes=Object.entries(assignments).map(([key,weapon])=>{
  const id=Number(key),base=heroStats(s,id,false)!,stats=heroStats(s,id)!;
  const duty=command.duties.find(d=>d.hero===id&&d.slot>0);
  if(heroCommitted(s,id)!==!!duty)throw Error('MILITARY_LEDGER_INTEGRITY');
  return {id,weapon,city:s.equippedHero===id,locked:heroCommitted(s,id),
   presets:[1,2,3].filter(slot=>getFormation(s,slot).hero===id),
   duty:duty?{id:duty.id,kind:duty.kind,slot:duty.slot,phase:duty.phase,deadlineMs:duty.deadlineMs,lockedScore:committedScore(s,duty)}:null,
   equipmentBonus:{health:stats.health-base.health,attack:stats.attack-base.attack,defense:stats.defense-base.defense}};
 });
 const weapons=Array.from({length:4},(_,i)=>{
  const id=i+1,owner=heroes.find(h=>h.weapon===id);
  return {id,owned:s.weapons[String(id)].owned,owner:owner?.id??0,locked:owner?.locked??false,
   looseCity:s.equippedHero===0&&s.equippedWeapon===id};
 });
 return {assignments,heroes,weapons};
}

// Preview only changes to future corps templates. Existing duty scores are unaffected.
export function equipmentPlanPreview(before:State,after:State,now:number){
 const old=equipmentAssignments(before),next=equipmentAssignments(after);
 const changes=Object.keys(next).filter(k=>old[k]!==next[k]).map(k=>({hero:Number(k),before:old[k],after:next[k]}));
 const corps=[1,2,3].filter(slot=>changes.some(c=>c.hero===getFormation(after,slot).hero)).map(slot=>{
  const a=corpsTerms(before,slot,now),b=corpsTerms(after,slot,now);
  return {slot,hero:b.hero,attackBefore:a.attackScore,attackAfter:b.attackScore,defenseBefore:a.defenseScore,defenseAfter:b.defenseScore};
 });
 return {assignments:next,changes,corps};
}

// Both sides use one settlement time and the same combat calculations as dispatch.
export function formationComparison(before:State,after:State,slot:number,now:number){
 const stats=(s:State)=>{
  const t=corpsTerms(s,slot,now);
  return {count:t.count,attackScore:t.attackScore,fieldDefenseScore:t.fieldDefenseScore,
   health:t.health,load:t.load,speed:t.speed,doctrine:t.doctrine.doctrine,
   attackBonus:t.doctrine.attackBonus,defenseBonus:t.doctrine.defenseBonus,
   slowest:t.rows.filter(row=>row.speed===t.speed).map(row=>row.key)};
 };
 return {slot,before:stats(before),after:stats(after)};
}
