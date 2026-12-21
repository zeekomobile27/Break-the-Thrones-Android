import {caravanPlanView} from './caravanPlan';
import {commandPlannerView} from './commandPlanner';
import {workOrdersView} from './workOrders';
import {modernizationView,promotionSources} from './modernization';
import {heroCommitted} from './characterCommand';
import {stationedCount} from './garrison';
import {fortificationLevel} from './combatDoctrine';
import {supportAway} from './reinforcements';
import {rallyAway} from './rallies';
import {marchAway,cityDuties,marchBusy} from './cityMarch';
import {dutyAway} from './landContests';
import {wildlifeAway} from './wildlife';
import {palaceScoreParts} from './palaceCampaign';
import {frontierView,frontier,frontierAway} from './frontier';
import {occasionView} from './occasions';
import {localProvince,provinceView,provinceBonuses} from './provinces';
import {dailyView} from './daily';
import {trialView,trialAway,trials} from './trials';
import {seasonView} from './season';
import {charterView} from './charters';
import {heroGate,heroLevelCap,starTerms,skillTerms,gearGate,gearForgeMaterials,gearLevelCap,gearRefineTerms,heroHonors} from './characterProgress';
import {hazmLevel,realmView,troopTierView} from './realm';
import {logisticsView} from './logistics';
import {caravanOptions,caravanFleetView} from './world';
import {courtRewards,titleView} from './court';
import {HERITAGE,Heritage,heritageLevel,heritageView,heritageBonus,storageCapacity} from './heritage';
import {civicView} from './civic';
import {ACADEMY,Study,studyLevel,academyView} from './academy';
import {skinValues,decorations,skinLevel} from './decoration';
import {adventureView,adventureState,awayCount} from './adventures';
import {royalChapters} from './royal';
import {formationSummary} from './formations';
import {goals,freshActivities,weeklyGoals} from './activities';
import {Building,Troop,BUILDINGS,SKINS,TROOPS,ITEMS,Item,HERO_SHARDS,HERO_RARITIES,HERO_COST_MULT,HERO_TIME_MULT,WEAPON_COST_MULT,WEAPON_TIME_MULT} from './catalog';
import type {State,Job} from './engine';
// Provisional GDD 0.2 rules. Percentages are additive and capped per property.
export const CASTLE_TIME_ANCHORS=[[2,600],[3,1200],[4,2400],[5,3600],[10,21600],[15,86400],[20,259200],[25,604800],[30,1814400]] as const;
export const TROOP_BUILDING={INFANTRY:'BARRACKS_1',CAVALRY:'BARRACKS_2',ARCHER:'ARCHERY_RANGE',SIEGE:'BARRACKS_2'} as const;
export const TROOP_BASE_STATS={INFANTRY:[10,13,18,8,12],CAVALRY:[14,9,15,14,10],ARCHER:[15,7,12,10,10],SIEGE:[17,6,14,5,20]} as const;
export const HERO_SPECIALTIES=['ECONOMY','INFANTRY','CAVALRY','ARCHER','CONSTRUCTION','HEAL','TRAINING','RESEARCH','CAMP','ECONOMY'] as const;
export const VIP_THRESHOLDS=[0,100,300,600,1000,1600,2400,3400,4700,6300,8200,10500,13200,16300,20000] as const;
export function castleSeconds(target:number){for(let i=1;i<CASTLE_TIME_ANCHORS.length;i++){const [a,x]=CASTLE_TIME_ANCHORS[i-1],[b,y]=CASTLE_TIME_ANCHORS[i];if(target<=b)return Math.ceil(x*(y/x)**((target-a)/(b-a)));}return 1814400;}
// Same normal-building terms for the action reducer and the non-spending dependency route.
export function normalBuildingTerms(b:Building,level:number){
 const [w,i,g,t]=BUILDINGS[b],n=level-1;
 return {cost:{wheat:Math.round(w*1.30**n),iron:Math.round(i*1.30**n),gold:Math.round(g*1.28**n)},durationMs:(b==='CASTLE'?castleSeconds(level+1):Math.min(Math.ceil(t*1.43**n),Math.ceil(castleSeconds(level+1)*0.40)))*1000};
}
// All dependency edges descend in (level, castle-first order); no circular lock.
const BUILDING_SUPPORT:Record<Exclude<Building,'CASTLE'>,readonly [Building,Building]>={
 FARM_1:['MINE_1','ROYAL_CAMP'], MINE_1:['FARM_1','GOLD_1'], GOLD_1:['MINE_1','FARM_1'],
 BARRACKS_1:['FARM_1','HOSPITAL'], BARRACKS_2:['MINE_1','ROYAL_CAMP'],
 ARCHERY_RANGE:['BARRACKS_1','MINE_1'], HOSPITAL:['FARM_1','GOLD_1'], ROYAL_CAMP:['BARRACKS_1','HOSPITAL']
};
export function prerequisites(b:Building,target:number){
 const buildings:Partial<Record<Building,number>>={};
 if(b!=='CASTLE'){
  buildings.CASTLE=target;
  const [first,second]=BUILDING_SUPPORT[b];
  if(target>=3)buildings[first]=target-1;
  if(target>=10)buildings[second]=target-2;
  return {buildings,research:0,medals:0};
 }
 // Fixed rotation shared by every player; the current castle level determines the same table.
 const order:Building[]=['FARM_1','MINE_1','GOLD_1','BARRACKS_1','HOSPITAL','ROYAL_CAMP','BARRACKS_2','ARCHERY_RANGE'];
 if(target>=3){
  const n=[5,4,5,6,4,6,5,7][(target-3)%8];
  const start=((target-3)*3)%order.length;
  for(let i=0;i<n;i++)buildings[order[(start+i)%order.length]]=Math.max(1,target-(i<2?1:2));
 }

 return {buildings,research:target>=10?Math.floor(target/2):0,medals:target>=15?1:0};
}
/** One authoritative batch limit and price calculation for both engine and read-only boards. */
export function troopBatchLimit(s:State,t:Troop,kind:'TRAIN'|'HEAL'|'PROMOTE'){
 const l=s.buildings[TROOP_BUILDING[t]];
 return kind==='HEAL'?Math.min(10000,s.buildings.HOSPITAL*500):kind==='PROMOTE'?Math.min(10000,l*500):l<5?500:l<10?1000:l<15?2500:l<25?5000:10000;
}
export function troopWorkTerms(t:Troop,tier:number,n:number,healing:boolean){
 const [w,i,g,sec]=TROOPS[t],factor=1.24**(tier-1),discount=healing?0.4:1;
 return {cost:{wheat:Math.ceil(w*factor*discount)*n,iron:Math.ceil(i*factor*discount)*n,gold:Math.ceil(g*factor*discount)*n},durationMs:Math.ceil(sec*1.16**(tier-1)*discount)*n*1000};
}
export function jobQueueBusy(s:State,kind:Job['kind'],target:string){
 const training=(k:string)=>k==='TRAIN'||k==='PROMOTE',research=(k:string)=>k==='RESEARCH'||k==='ACADEMY';
 return s.jobs.some(j=>((['BUILD','HAZM','FORTIFICATION','FORTIFICATION_REPAIR'].includes(kind))&&(['BUILD','HAZM','FORTIFICATION','FORTIFICATION_REPAIR'].includes(j.kind)))||(research(kind)&&research(j.kind))||(['HEAL','HEAL_GROUP'].includes(kind)&&['HEAL','HEAL_GROUP'].includes(j.kind))||(training(kind)&&training(j.kind)&&j.target.split(':')[0]===target.split(':')[0])||j.kind===kind&&(kind==='BUILD'||kind==='HEAL'||kind==='RESEARCH'||kind==='HERITAGE'||kind==='LOGISTICS'||j.target===target));
}
export function troopStats(t:Troop,tier:number){const [attack,defense,health,speed,load]=TROOP_BASE_STATS[t],n=tier-1;return {attack:Math.round(attack*1.22**n),defense:Math.round(defense*1.22**n),health:Math.round(health*1.22**n),speed,load:Math.round(load*1.12**n),power:Math.round(TROOPS[t][4]*1.26**n)};}
export function vipLevel(points:number){return VIP_THRESHOLDS.filter(p=>p<=points).length;}
// Read-only progression and tool eligibility. The reducer uses the same scope rules.
export function vipBenefits(level:number):Partial<Record<Property,number>> {
 const v:Partial<Record<Property,number>>={};
 for(const k of ['WHEAT','IRON','GOLD'] as const)v[k]=Math.min(level,3)*2;
 if(level>=4)v.BUILD=Math.min(level-3,3)*3;
 if(level>=7){v.TRAIN=Math.min(level-6,3)*3;v.HEAL=Math.min(level-6,3)*2;}
 if(level>=10)v.CAMP=Math.min(level-9,6)*2;
 return v;
}
export function vipView(s:State,now:number){const level=vipLevel(s.vip.points),next=VIP_THRESHOLDS[level]??null;return {level,points:s.vip.points,threshold:VIP_THRESHOLDS[Math.max(0,level-1)],nextThreshold:next,remainingPoints:next===null?0:Math.max(0,next-s.vip.points),active:s.vip.activeUntilMs>now,activeUntilMs:s.vip.activeUntilMs,benefits:vipBenefits(level),nextBenefits:next===null?null:vipBenefits(level+1),supplyAvailable:s.lastSupplyDay!==Math.floor(now/86400000)};}
export function supportsSpeedup(kind:Job['kind']){return !['EXPLORE','ROYAL_JOURNEY','CIVIC_DELIVERY','BANNER_TRIAL','FRONTIER'].includes(kind);}
export function speedupMatches(kind:Job['kind'],item:string){if(!item.startsWith('SPEED_')||!Object.hasOwn(ITEMS,item)||!supportsSpeedup(kind))return false;const scope=item.match(/^SPEED_(BUILD|TRAIN|HEAL|RESEARCH|PROMOTE)_/);return !scope||scope[1]===kind||(scope[1]==='BUILD'&&(kind==='HAZM'||kind==='LOGISTICS'||kind==='FORTIFICATION'||kind==='FORTIFICATION_REPAIR'))||(scope[1]==='HEAL'&&kind==='HEAL_GROUP')||(scope[1]==='RESEARCH'&&kind==='ACADEMY');}
export function speedupOptions(s:State,now:number){return Object.fromEntries(s.jobs.filter(j=>j.endsAtMs>now&&supportsSpeedup(j.kind)).map(j=>[j.id,(Object.keys(ITEMS) as Item[]).filter(k=>s.inventory[k]>0&&speedupMatches(j.kind,k)).map(item=>({item,count:s.inventory[item],durationMs:ITEMS[item],effectiveMs:Math.min(ITEMS[item],j.endsAtMs-now)}))]));}
export function heroStats(s:State,id:number,includeEquipment=true){const h=s.heroes[String(id)];if(!h?.unlocked)return null;const rarity=[1,1,1,1.2,1.2,1.2,1.5,1.5,1.35,1.65][id-1];const mult=rarity*(1+(h.level-1)*.035)*(1+(h.stars-1)*.18);const weaponId=includeEquipment?(s.equippedHero===id?s.equippedWeapon:(s.heroLoadouts?.[String(id)]??0)):0;const w=weaponId?s.weapons[String(weaponId)]:null;const weapon=w?.owned?w.level+(w.refine??0)*5:0;return {specialty:HERO_SPECIALTIES[id-1],health:Math.round(1000*mult+weapon*12),attack:Math.round(100*mult+weapon*3),defense:Math.round(80*mult+weapon*2),skill:h.skill,weaponId};}
// Shared read-only progression requirements; reducer uses the same cost and XP helpers.
export const heroXpRequired=(level:number)=>Math.round(80*level**1.5);
export function heroUpgradeCost(id:number,level:number){return {gold:Math.ceil(5000*level**1.8*HERO_COST_MULT[id-1]),durationMs:180000*level*HERO_TIME_MULT[id-1]};}
export function weaponUpgradeCost(id:number,level:number){return {iron:Math.ceil(25000*level**1.9*WEAPON_COST_MULT[id-1]),gold:Math.ceil(8000*level**1.7*WEAPON_COST_MULT[id-1]),durationMs:90000*level**2*WEAPON_TIME_MULT[id-1]};}
export function heroDossiers(s:State){return Object.fromEntries(Object.entries(s.heroes).map(([key,h])=>{
 const id=Number(key),job=s.jobs.find(j=>j.kind==='HERO'&&j.target===key),stats=heroStats(s,id),cost=heroUpgradeCost(id,h.level),gate=heroGate(s,id),levelCap=heroLevelCap(s,id),star=starTerms(s,id),skill=skillTerms(s,id),shards=h.unlocked?(star?.shards??0):HERO_SHARDS[id-1];
 const nextStats=h.unlocked&&h.level<100?heroStats({...s,heroes:{...s.heroes,[key]:{...h,level:h.level+1}}},id):null;
 return [key,{...h,rarity:HERO_RARITIES[id-1],specialty:HERO_SPECIALTIES[id-1],active:s.equippedHero===id,away:heroCommitted(s,id),stats,nextStats,job:job??null,gate,levelCap,honors:heroHonors(s,id),starRequirement:star,xpRequired:h.level<100?heroXpRequired(h.level):0,shardsRequired:shards,upgrade:h.unlocked&&h.level<100?cost:null,skillRequirement:skill,books:s.inventory.HERO_XP_BOOK,canRecruit:!h.unlocked&&gate.met&&h.shards>=shards,canXp:h.unlocked&&h.level<levelCap&&!job&&s.inventory.HERO_XP_BOOK>0,canUpgrade:h.unlocked&&h.level<levelCap&&!job&&s.resources.gold>=cost.gold,canStar:h.unlocked&&!!star?.met,canSkill:h.unlocked&&!!skill?.met}];
}));}
export function weaponDossiers(s:State){return Object.fromEntries(Object.entries(s.weapons).map(([key,w])=>{
 const id=Number(key),refine=w.refine??0,job=s.jobs.find(j=>j.kind==='WEAPON'&&j.target===key),cost=weaponUpgradeCost(id,w.level),assigned=Object.keys(s.heroes).find(h=>heroStats(s,Number(h))?.weaponId===id),gate=gearGate(s,id),forgeRequired=gearForgeMaterials(id),levelCap=gearLevelCap(s),refineTerms=gearRefineTerms(s,id);
 return [key,{...w,refine,gate,forgeRequired,levelCap,refineMaterialRequired:refineTerms?.material??0,assignedHero:assigned?Number(assigned):0,active:s.equippedWeapon===id,job:job??null,upgrade:w.owned&&w.level<100?cost:null,refineRequirement:refineTerms?.level??0,forgeMaterials:s.inventory.FORGE_MATERIAL,refineMaterials:s.inventory.REFINE_MATERIAL,canCraft:!w.owned&&gate.met&&s.inventory.FORGE_MATERIAL>=forgeRequired,canUpgrade:w.owned&&w.level<levelCap&&!job&&s.resources.iron>=cost.iron&&s.resources.gold>=cost.gold,canRefine:w.owned&&!job&&!!refineTerms?.met}];
}));}
export type Property='BUILD'|'TRAIN'|'HEAL'|'RESEARCH'|'WHEAT'|'IRON'|'GOLD'|'CAMP'|'INFANTRY'|'CAVALRY'|'ARCHER';
export function modifiers(s:State,now:number){const sources:{source:string;property:Property;value:number}[]=[];const add=(source:string,property:Property,value:number)=>{if(value>0)sources.push({source,property,value});};const skin=[0,...skinValues(s,s.activeSkin).bonus];add('SKIN','BUILD',skin[1]);add('SKIN','WHEAT',skin[2]);add('SKIN','IRON',skin[3]);add('SKIN','GOLD',skin[4]);add('SKIN','HEAL',skin[5]);add('SKIN','CAVALRY',skin[6]);for(const k of ['WHEAT','IRON','GOLD'] as const){add('RESEARCH',k,s.research.ECONOMY*2);add('COMMANDER',k,s.commander.skills.ECONOMY);}add('RESEARCH','BUILD',s.research.CONSTRUCTION*2);add('COMMANDER','BUILD',s.commander.skills.CONSTRUCTION);add('RESEARCH','TRAIN',s.research.TRAINING*2);add('COMMANDER','TRAIN',s.commander.skills.TRAINING);add('RESEARCH','CAMP',s.research.TRAINING);const h=heroStats(s,s.equippedHero);if(h){const v=Math.floor(s.heroes[String(s.equippedHero)].level/5)+s.heroes[String(s.equippedHero)].stars*2+h.skill*2;if(h.specialty==='ECONOMY'){for(const k of ['WHEAT','IRON','GOLD'] as const)add('HERO',k,v);}else add('HERO',({CONSTRUCTION:'BUILD',TRAINING:'TRAIN'} as Record<string,Property>)[h.specialty]??h.specialty as Property,v);const w=s.weapons[String(s.equippedWeapon)];if(w?.owned){const prop=(['INFANTRY','CAVALRY','INFANTRY','ARCHER'] as const)[s.equippedWeapon-1];add('WEAPON',prop,Math.ceil(w.level/2)+(w.refine??0)*2);}}
if(s.vip.activeUntilMs>now){for(const [k,v] of Object.entries(vipBenefits(vipLevel(s.vip.points))))add('VIP',k as Property,v);}
for(const key of Object.keys(ACADEMY) as Study[]){const d=ACADEMY[key];add('ACADEMY:'+key,d.property,studyLevel(s,key)*d.bonus);}
for(const key of Object.keys(HERITAGE) as Heritage[]){const d=HERITAGE[key];if(d.property!=='STORAGE'&&d.property!=='TRADE')add('HERITAGE:'+key,d.property,heritageLevel(s,key)*d.bonus);}
for(const [b,p] of Object.entries({CASTLE:'BUILD',FARM_1:'WHEAT',MINE_1:'IRON',GOLD_1:'GOLD',ROYAL_CAMP:'CAMP',HOSPITAL:'HEAL',BARRACKS_1:'TRAIN',BARRACKS_2:'TRAIN',ARCHERY_RANGE:'TRAIN'}) as [Building,Property][]){add('HAZM:'+b,p,hazmLevel(s,b)*2);}
for(const p of provinceBonuses(s))add(p.source,p.property,p.value);
const totals:Record<Property,number>={BUILD:0,TRAIN:0,HEAL:0,RESEARCH:0,WHEAT:0,IRON:0,GOLD:0,CAMP:0,INFANTRY:0,CAVALRY:0,ARCHER:0};for(const x of sources)totals[x.property]=Math.min(100,totals[x.property]+x.value);return {sources,totals};}
export function camp(s:State,now:number){const n=s.buildings.ROYAL_CAMP-1;const capacity=Math.floor((1000+500*n+100*n*n)*(100+modifiers(s,now).totals.CAMP)/100);let occupied=awayCount(s)+trialAway(s)+frontierAway(s)+wildlifeAway(s)+dutyAway(s)+marchAway(s)+rallyAway(s)+supportAway(s)+stationedCount(s),reserved=0;for(const t of Object.values(s.troops))occupied+=t.available+t.wounded;for(const j of s.jobs){if(j.kind==='TRAIN')reserved+=j.amount;else if(j.kind==='HEAL'||j.kind==='HEAL_GROUP'||j.kind==='PROMOTE')occupied+=j.amount;}return {capacity,occupied,reserved,free:Math.max(0,capacity-occupied-reserved)};}
export const commanderXpRequired=(level:number)=>Math.round(100*level**1.45);
export function commanderProgress(s:State){
 const {level,xp}=s.commander,required=level<100?commanderXpRequired(level):null;
 return {level,xp,required,percent:required===null?100:Math.min(100,Math.floor(100*xp/required))};
}
export function derived(s:State,now:number){const m=modifiers(s,now);let troopPower=0;for(const [key,v] of Object.entries(s.troops)){const [t,tier]=key.split(':');troopPower+=troopStats(t as Troop,Number(tier)).power*(v.available+v.wounded);}for(const j of s.jobs)if(j.kind==='HEAL_GROUP'){for(const [key,n] of Object.entries(j.treatment!)){const [t,tier]=key.split(':');troopPower+=troopStats(t as Troop,Number(tier)).power*n;}}else if(j.kind==='PROMOTE'){for(const [key,n] of Object.entries(promotionSources(j))){const [t,tier]=key.split(':');troopPower+=troopStats(t as Troop,Number(tier)).power*n;}}else if(j.kind==='HEAL'){const [t,tier]=j.target.split(':');troopPower+=troopStats(t as Troop,Number(tier)).power*j.amount;}for(const j of [...adventureState(s).active,...(trials(s).active?[trials(s).active!]:[]),...(frontier(s).active?[frontier(s).active!]:[]),...(s.wildlife?.active?[s.wildlife.active]:[]),...(s.landDuty?[s.landDuty]:[]),...(s.palaceDuty?[s.palaceDuty]:[]),...cityDuties(s),...(s.rallyDuty?[s.rallyDuty]:[]),...(s.supportDuty?[s.supportDuty]:[]),...(s.standingGarrison?[s.standingGarrison]:[])])for(const [key,n] of Object.entries(j.units)){const [t,tier]=key.split(':');troopPower+=troopStats(t as Troop,Number(tier)).power*n;}const components={buildings:Object.values(s.buildings).reduce((a,l)=>a+l*l*50,0)+Object.values(s.hazm??{}).reduce((a,l)=>a+l*5000,0)+fortificationLevel(s)**2*90,troops:troopPower,commander:s.commander.level*100,heroes:Object.keys(s.heroes).reduce((a,k)=>{const h=heroStats(s,Number(k),false);return a+(h?h.attack+h.defense+Math.floor(h.health/10):0);},0),equipment:Object.values(s.weapons).reduce((a,w)=>a+(w.owned?w.level*50+(w.refine??0)*100:0),0),research:Object.values(s.research).reduce((a,l)=>a+l*100,0)+Object.values(s.academy??{}).reduce((a,l)=>a+l*150,0),heritage:Object.values(s.heritage??{}).reduce((a,l)=>a+l*200,0),skins:s.skins.reduce((n,k)=>n+skinLevel(s,k)*100,0)};return {commandPlanner:commandPlannerView(s,now),workOrders:workOrdersView(s,now),modernization:modernizationView(s,now),commanderProgress:commanderProgress(s),palaceScoreParts:palaceScoreParts(s),frontier:frontierView(s,now),logistics:logisticsView(s),provincePersonal:s.sharedRealmPoints===undefined&&s.province?.mode!=='SHARED'&&s.home?provinceView(s,localProvince(s)!,now):null,daily:dailyView(s.activities??freshActivities(),now),trials:trialView(s,now),season:seasonView(s,now),royalEvents:occasionView(s,now),charters:charterView(s),realmProgress:realmView(s,now),caravanFleet:caravanFleetView(s),caravanPlan:caravanPlanView(s),caravans:caravanOptions(s.buildings.CASTLE,heritageLevel(s,'CARAVANSERAI')),heroDossiers:heroDossiers(s),weaponDossiers:weaponDossiers(s),vipStatus:vipView(s,now),speedupOptions:speedupOptions(s,now),courtRewards:courtRewards(s,now),royalTitles:titleView(s),heritage:heritageView(s),heritageStorageBonus:heritageBonus(s,'STORAGE'),heritageTradeBonus:heritageBonus(s,'TRADE'),storage:{wheat:storageCapacity(s,s.buildings.FARM_1,'FARM_1'),iron:storageCapacity(s,s.buildings.MINE_1,'MINE_1'),gold:storageCapacity(s,s.buildings.GOLD_1,'GOLD_1')},civic:civicView(s,now),academy:academyView(s),decorations:decorations(s),adventures:adventureView(s),royalChapters:royalChapters(s),formations:[1,2,3].map(slot=>formationSummary(s,slot)),weekly:weeklyGoals(s.activities??freshActivities(),now),buildingRequirements:Object.fromEntries(Object.entries(s.buildings).map(([b,l])=>[b,l>=30?null:prerequisites(b as Building,l+1)])),goals:goals(s.activities??freshActivities()),troopCatalog:Object.fromEntries(Object.keys(TROOPS).filter(t=>t!=='SIEGE').map(t=>[t,Array.from({length:10},(_,i)=>({...troopStats(t as Troop,i+1),...troopTierView(s,t as Troop,i+1)}))])),heroStats:Object.fromEntries(Object.keys(s.heroes).map(k=>[k,heroStats(s,Number(k))])),camp:camp(s,now),modifiers:m,vipLevel:vipLevel(s.vip.points),vipActive:s.vip.activeUntilMs>now,shieldActive:s.shieldUntilMs>now,power:Object.values(components).reduce((a,v)=>a+v,0),components};}
