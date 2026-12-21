// Joint planning for the original fictional army templates. No dispatch, new units,
// purchases, target information, or modification of already committed formations.
import type {State} from './engine';
import type {Troop} from './catalog';
import {formationCapacity,getFormation} from './formations';
import {journeyScore} from './adventures';
import {marchSlotBusy} from './cityMarch';
import {equipmentAssignments,equipmentPlanError,commitEquipmentPlan,heroCommitted,validEquipmentPlan,formationComparison,equipmentPlanPreview} from './characterCommand';
import {DOCTRINES,doctrineOf,validDoctrine,doctrineTerms,type Doctrine} from './combatDoctrine';
import {corpsTerms,type WarUnits} from './warProperties';
import {modifiers,camp,troopStats} from './strategy';

export type CommandSlot={hero:number;units:WarUnits;doctrine:Doctrine};
export type CommandSlots=Record<string,CommandSlot>;
export const RESERVE_OPTIONS=[0,10,25,50] as const;
const SLOTS=[1,2,3] as const;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const int=(v:unknown,min:number,max:number):v is number=>Number.isSafeInteger(v)&&Number(v)>=min&&Number(v)<=max;
const keyValid=(k:string)=>/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k);
const total=(r:WarUnits)=>Object.values(r).reduce((n,v)=>n+v,0);
const usableCount=(n:number,reserve:number)=>Math.floor(n/100)*(100-reserve)+Math.floor((n%100)*(100-reserve)/100);
const countStock=(s:State)=>Object.fromEntries(Object.entries(s.troops).filter(([k,v])=>keyValid(k)&&v.available>0).map(([k,v])=>[k,v.available]));
const slotPlan=(s:State,slot:number):CommandSlot=>({...getFormation(s,slot),doctrine:doctrineOf(s,slot)});
export function validCommandPlan(slots:unknown,loadouts:unknown,reserve:unknown):slots is CommandSlots{
 if(!map(slots)||!validEquipmentPlan(loadouts)||!RESERVE_OPTIONS.includes(reserve as typeof RESERVE_OPTIONS[number]))return false;
 const rows=Object.entries(slots);
 return rows.length>0&&rows.length<=3&&rows.every(([k,row])=>{
  if(!/^[123]$/.test(k)||!map(row)||Object.keys(row).length!==3||!int(row.hero,1,10)||!validDoctrine(row.doctrine)||!map(row.units))return false;
  const u=Object.entries(row.units);
  return u.length>0&&u.length<=30&&u.every(([key,n])=>keyValid(key)&&int(n,1,10000))&&u.reduce((a,[,n])=>a+Number(n),0)<=10000;
 });
}
/** Canonical group availability. Individual templates may share troops, but a
 * claimed simultaneous-ready subset must not over-allocate any exact grade. */
export function groupReadiness(s:State,slots:CommandSlots,reserve=0){
 const cap=formationCapacity(s),stock=countStock(s),requested:WarUnits={},leaders=new Map<number,number>(),blockers:{slot:number;reason:string}[]=[];
 const rows=Object.entries(slots).sort(([a],[b])=>Number(a)-Number(b)).map(([k,p])=>{
  const slot=Number(k),n=total(p.units),reasons:string[]=[];
  if(!n)reasons.push('EMPTY_FORMATION');
  if(n>cap)reasons.push('FORMATION_CAPACITY');
  if(!p.hero||!s.heroes[String(p.hero)]?.unlocked)reasons.push('HERO_REQUIRED');
  if(marchSlotBusy(s,slot,0)||heroCommitted(s,p.hero))reasons.push('FORMATION_OR_HERO_AWAY');
  if(p.hero)leaders.set(p.hero,(leaders.get(p.hero)??0)+1);
  for(const [key,count] of Object.entries(p.units))requested[key]=(requested[key]??0)+count;
  return {slot,hero:p.hero,count:n,capacity:cap,reasons};
 });
 for(const row of rows){
  if(row.hero&&(leaders.get(row.hero)??0)>1)row.reasons.push('DUPLICATE_COMMANDER');
  for(const reason of row.reasons)blockers.push({slot:row.slot,reason});
 }
 const tiers=[...new Set([...Object.keys(stock),...Object.keys(requested)])].sort().map(key=>{
  const available=stock[key]??0,used=requested[key]??0,usable=usableCount(available,reserve);
  return {key,available,requested:used,remaining:Math.max(0,available-used),requiredReserve:available-usable,deficit:Math.max(0,used-usable)};
 });
 return {slots:rows,ready:rows.length>0&&!blockers.length&&!tiers.some(r=>r.deficit>0),count:total(requested),available:total(stock),remaining:tiers.reduce((n,r)=>n+r.remaining,0),reserve,blockers,tiers:tiers.filter(r=>r.available>0||r.requested>0)};
}
export function commandPlanError(s:State,slots:CommandSlots,loadouts:Record<string,number>,reserve:number):string|null{
 const eq=equipmentPlanError(s,loadouts);if(eq)return eq;
 const selected=new Set(Object.values(slots).map(p=>String(p.hero))),current=equipmentAssignments(s);
 if(Object.keys(current).some(k=>!selected.has(k)&&loadouts[k]!==current[k]))return 'COMMAND_UNSELECTED_LOADOUT';
 if(s.equippedHero===0&&s.equippedWeapon>0&&Object.values(loadouts).includes(s.equippedWeapon))return 'COMMAND_LOOSE_WEAPON';
 const group=groupReadiness(s,slots,reserve);
 if(group.blockers.length)return group.blockers[0].reason;
 if(group.tiers.some(r=>r.requested>r.available))return 'NOT_ENOUGH_AVAILABLE';
 if(group.tiers.some(r=>r.deficit>0))return 'RESERVE_TOO_LOW';
 return null;
}
export function commitCommandPlan(s:State,slots:CommandSlots,loadouts:Record<string,number>){
 const formations={...s.formations},doctrines={...s.warDoctrines};
 for(const [k,p] of Object.entries(slots)){formations[k]={hero:p.hero,units:{...p.units}};doctrines[k]=p.doctrine;}
 s.formations=formations;s.warDoctrines=doctrines;commitEquipmentPlan(s,loadouts);
}
const objective=(v:ReturnType<typeof corpsTerms>)=>v.attackScore+v.fieldDefenseScore;
const sortPower=(a:string,b:string)=>{
 const stat=(k:string)=>{const [t,n]=k.split(':');return troopStats(t as Troop,Number(n)).power;};
 return stat(b)-stat(a)||a.localeCompare(b);
};
type Profile='BALANCED'|'HIGH_TIER';
/** Deterministic bulk allocation, not a per-unit loop. Equalize the count
 * across selected slots; balanced retains proportional original type mix,
 * high-tier uses the strongest game grades first. */
function distribute(stock:WarUnits,slots:number[],cap:number,reserve:number,profile:Profile){
 const usable=Object.fromEntries(Object.entries(stock).map(([k,n])=>[k,usableCount(n,reserve)]).filter(([,n])=>Number(n)>0)) as WarUnits;
 const max=Math.min(slots.length*cap,total(usable)),keys=Object.keys(usable).sort(sortPower),selected:WarUnits={};
 let left=max;
 if(profile==='BALANCED'&&total(usable)>0){
  const sum=total(usable);
  for(const k of keys){const n=Number.isSafeInteger(usable[k]*max)?Math.floor(usable[k]*max/sum):Number(BigInt(usable[k])*BigInt(max)/BigInt(sum));if(n>0)selected[k]=n;left-=n;}
  for(const k of keys){if(left<=0)break;const room=usable[k]-(selected[k]??0),n=Math.min(room,1,left);if(n>0)selected[k]=(selected[k]??0)+n;left-=n;}
 }else for(const k of keys){const n=Math.min(left,usable[k]);if(n>0)selected[k]=n;left-=n;if(!left)break;}
 const plans=Object.fromEntries(slots.map(slot=>[String(slot),{} as WarUnits])),counts=Object.fromEntries(slots.map(slot=>[String(slot),0]));
 for(const k of keys){
  const n=selected[k]??0;if(!n)continue;
  const even=Math.floor(n/slots.length);
  for(const slot of slots){const id=String(slot);if(even){plans[id][k]=even;counts[id]+=even;}}
  for(let r=0;r<n%slots.length;r++){
   const id=String([...slots].sort((a,b)=>counts[String(a)]-counts[String(b)]||a-b)[0]);
   plans[id][k]=(plans[id][k]??0)+1;counts[id]++;
  }
 }
 if(Object.values(counts).some(n=>n>cap)||Object.values(counts).reduce((a,b)=>a+b,0)!==max)throw Error('COMMAND_PLAN_INTEGRITY');
 return plans;
}
function bestDoctrine(s:State,slot:number,units:WarUnits,hero:number,now:number):Doctrine{
 const rows=corpsTerms(s,slot,now,units,hero).rows,original=doctrineOf(s,slot);
 // ADAPTIVE depends on opponents; do not invent target-dependent benefits.
 const candidates=DOCTRINES.filter(d=>d!=='ADAPTIVE').map(d=>({d,q:doctrineTerms(d,rows)}));
 return candidates.sort((a,b)=>(b.q.attackBonus+b.q.defenseBonus)-(a.q.attackBonus+a.q.defenseBonus)||Number(b.d===original)-Number(a.d===original)||a.d.localeCompare(b.d))[0].d;
}
function proposal(s:State,now:number,reserve:number,profile:Profile){
 const stock=countStock(s),free=SLOTS.filter(slot=>!marchSlotBusy(s,slot,0)),heroes=Object.keys(equipmentAssignments(s)).map(Number).filter(id=>!heroCommitted(s,id)).sort((a,b)=>a-b);
 const slots=free.slice(0,Math.min(free.length,heroes.length,Object.values(stock).reduce((n,v)=>n+usableCount(v,reserve),0)));
 if(!slots.length)return null;
 const units=distribute(stock,slots,formationCapacity(s),reserve,profile),plans:CommandSlots={},remaining=[...heroes];
 // Choose the highest actual current-template evaluation for each apportioned slot.
 for(const slot of slots){
  const key=String(slot),u=units[key];if(!total(u))continue;
  const choices=remaining.map(h=>({h,score:objective(corpsTerms(s,slot,now,u,h))})).sort((a,b)=>b.score-a.score||a.h-b.h);
  const hero=choices[0].h;remaining.splice(remaining.indexOf(hero),1);
  plans[key]={hero,units:u,doctrine:bestDoctrine(s,slot,u,hero,now)};
 }
 const old=equipmentAssignments(s),loadouts={...old},selected=new Set(Object.values(plans).map(p=>String(p.hero)));
 const retained=new Set(Object.entries(old).filter(([k,v])=>!selected.has(k)&&v>0).map(([,v])=>v));
 if(s.equippedHero===0&&s.equippedWeapon>0)retained.add(s.equippedWeapon);
 const pool=[1,2,3,4].filter(id=>s.weapons[String(id)]?.owned&&!retained.has(id));
 // Only equipment that is unassigned or owned by selected/busy-free leaders can be moved.
 for(const k of selected)loadouts[k]=0;
 const projected={...s,heroLoadouts:{...loadouts},equippedWeapon:s.equippedHero?loadouts[String(s.equippedHero)]??0:s.equippedWeapon,
  formations:{...s.formations},warDoctrines:{...s.warDoctrines}};
 for(const [k,p] of Object.entries(plans)){
  const slot=Number(k),id=String(p.hero);projected.warDoctrines[k]=p.doctrine;
  const candidates=[0,...pool].map(w=>{
   const context={...projected,heroLoadouts:{...projected.heroLoadouts,[id]:w},equippedWeapon:p.hero===projected.equippedHero?w:projected.equippedWeapon};
   return {w,score:objective(corpsTerms(context,slot,now,p.units,p.hero))};
  }).sort((a,b)=>b.score-a.score||Number(b.w===old[id])-Number(a.w===old[id])||a.w-b.w);
  const w=candidates[0].w;loadouts[id]=w;
  if(w)pool.splice(pool.indexOf(w),1);
  projected.heroLoadouts[id]=w;if(p.hero===projected.equippedHero)projected.equippedWeapon=w;
  p.doctrine=bestDoctrine(projected,slot,p.units,p.hero,now);
 }
 const error=commandPlanError(s,plans,loadouts,reserve);
 if(error)throw Error('COMMAND_PLAN_INTEGRITY:'+error);
 const copy={...s,formations:{...s.formations},warDoctrines:{...s.warDoctrines}};
 commitCommandPlan(copy,plans,loadouts);
 return {profile,reserve,slots:plans,loadouts,...commandPlanPreview(s,copy,plans,now,reserve)};
}
export function commandPlanPreview(before:State,after:State,slots:CommandSlots,now:number,reserve:number){
 const rows=Object.keys(slots).sort().map(key=>{
  const slot=Number(key),t=corpsTerms(after,slot,now);
  return {...formationComparison(before,after,slot,now),heroBefore:getFormation(before,slot).hero,hero:t.hero,weapon:t.weapon,
   doctrine:t.doctrine.doctrine,journeyBefore:journeyScore(before,slot),journeyAfter:journeyScore(after,slot),units:getFormation(after,slot).units,propertyTotals:t.propertyTotals,propertySources:t.propertySources};
 });
 const a=modifiers(before,now).totals,b=modifiers(after,now).totals;
 const equipment=equipmentPlanPreview(before,after,now).changes;
 const otherCorps=SLOTS.filter(slot=>!Object.hasOwn(slots,String(slot))&&equipment.some(e=>e.hero===getFormation(before,slot).hero))
  .map(slot=>formationComparison(before,after,slot,now));
 return {rows,readiness:groupReadiness(after,slots,reserve),equipment,otherCorps,
  cityProperties:Object.keys(b).filter(k=>a[k as keyof typeof a]!==b[k as keyof typeof b]).map(k=>({key:k,before:a[k as keyof typeof a],after:b[k as keyof typeof b]})),
  campBefore:camp(before,now),campAfter:camp(after,now),untouched:SLOTS.filter(slot=>!Object.hasOwn(slots,String(slot)))};
}
export function commandPlannerView(s:State,now:number){
 const groups:number[][]=[[1],[2],[3],[1,2],[1,3],[2,3],[1,2,3]];
 const current=groups.map(slots=>{const g=groupReadiness(s,Object.fromEntries(slots.map(slot=>[String(slot),slotPlan(s,slot)])));return {group:slots,...g,tiers:g.tiers.filter(r=>r.deficit>0)};});
 const availableHeroes=Object.keys(equipmentAssignments(s)).map(Number).filter(id=>!heroCommitted(s,id));
 const availableSlots=SLOTS.filter(slot=>!marchSlotBusy(s,slot,0));
 const options=[proposal(s,now,0,'HIGH_TIER'),proposal(s,now,10,'BALANCED'),proposal(s,now,25,'HIGH_TIER'),proposal(s,now,50,'BALANCED')].filter(p=>p!==null);
 return {current,availableHeroes,availableSlots,options};
}
