import {validCaravanPlan,caravanChildId,caravanPlanPreview,type CaravanOrder} from './caravanPlan';
import {DEVELOPMENT_GROUPS,developmentGroup,validDevelopmentPlan,developmentChildId,developmentJobs,castleRoadmap} from './cityDevelopment';
import {validCommandPlan,commandPlanError,commitCommandPlan,commandPlanPreview,type CommandSlots} from './commandPlanner';
import {validSpeedPlan,validCancelPlan,speedPlanQuote,recordWork,refundFor,canCancel,type SpeedOrder,type WorkReceipt} from './workOrders';
import {validReadinessPlan,groupTerms,promotionSources,type ModernizationPlan,type PromotionSources,type ReadinessTraining} from './modernization';
import {validTerritoryPlan} from './worldLand';
import {PLAN_TROOPS,validPersonnelPlan,personnelTarget,personnelChildId,validWorkJobId,personnelPlanJobs,type BarracksPlan,type TreatmentPlan} from './personnelPlan';
import {heroCommitted,validEquipmentPlan,equipmentPlanError,commitEquipmentPlan,equipmentPlanPreview,formationComparison} from './characterCommand';
import {hospitalCapacity,treatmentTerms,validHospitalPriority,treatmentQuote,type HospitalPriority,type TreatmentUnits} from './hospital';
import type {StandingGarrison} from './garrison';
import {validDoctrine,doctrineBusy,fortificationQuote,fortificationLevel,repairQuote,finishRepair,type Doctrine} from './combatDoctrine';
import {returnSupport,type SupportDuty,type SupportReport,type SupportLink} from './reinforcements';
import {validMarchBoostItem,validTravelPhase} from './marchBoosts';
import {heroStats,commanderXpRequired} from './strategy';
import {returnRally,type RallyDuty,type RallyReport} from './rallies';
import {returnMarch,cityDuties,marchBusy,marchSlotBusy,type MarchDuty,type BattleReport} from './cityMarch';
import {releaseSiege,type SiegeDuty} from './palaceSiege';
import {expireDuty,type LandDuty} from './landContests';
import {validProvince} from './provinces';
import {expireWild,type WildState} from './wildlife';
import {validKingdom,type KingdomResidence} from './kingdoms';
import {validExchangeResource,validExchangeId,type ExchangeState} from './exchange';
import {palacePrize,type PalacePrizeContext} from './palaceCampaign';
import {frontier,frontierRegion,startFrontier,finishFrontier,cancelFrontier,frontierGift,frontierCommunityGift,type Frontier,type FrontierContext} from './frontier';
import {validRegion,stationQuote,finishStation,recordDelivery,type Logistics,type RouteProfile} from './logistics';
import {occasionTemplate,validEventId,defaultCalendar,enrollOccasion,occasionGift,checkOccasions,type Window} from './occasions';
import {provinceTransition,localProvince,provinceWork,type ProvincePlayer,type ProvinceLedger} from './provinces';
import {dailyId,dailyGift} from './daily';
import {trialStage,startTrial,finishTrial,cancelTrial,trialGift,type TrialState} from './trials';
import {seasonRoute,enrollSeason,seasonGift} from './season';
import {charterById,charterView} from './charters';
import {heroGate,heroLevelCap,starTerms,skillTerms,gearGate,gearForgeMaterials,gearLevelCap,gearRefineTerms,skinGate,HERO_HONORS,honorView,type HeroHonor} from './characterProgress';
import {hazmLevel,hazmQuote,promotionTerms,troopTierView,realmLevelForState} from './realm';
import {isTitle,titleView,courtRewards,validRewardClaims,rewardClaimPlan,type RewardClaim,RoyalTitle} from './court';
import {HERITAGE,Heritage,heritageLevel,heritageQuote,storageCapacity} from './heritage';
import {Civic,Gift,offerById,campaignById,startDelivery,finishDelivery,cancelDelivery,deliveryGift,enroll,campaignGift} from './civic';
import {ACADEMY,Study,studyLevel,studyQuote} from './academy';
import {skinUpgradeQuote} from './decoration';
import {AdventureState,siteById,launch,finishJourney,cancelJourney,letter} from './adventures';
import {chapterById,royalChapters} from './royal';
import {Formation,formationCapacity,getFormation} from './formations';
import {GOALS,Goal,Activities,freshActivities,count,WEEKLY,WeeklyGoal,weeklyAt} from './activities';
import {normalBuildingTerms,prerequisites,TROOP_BUILDING,modifiers,camp,derived,supportsSpeedup,speedupMatches,heroXpRequired,heroUpgradeCost,weaponUpgradeCost,troopBatchLimit,troopWorkTerms,jobQueueBusy} from './strategy';
import {Home,playerCaravanQuote,caravanMode,CaravanMode,activeExpeditions,caravanCapacity,visibleResource} from './world';
import {MILESTONES,Milestone} from './rewards';
import {BUILDINGS,TROOPS,HERO_SHARDS,SKINS,RESEARCH,ITEMS,RULESET,HERO_COST_MULT,HERO_TIME_MULT,WEAPON_COST_MULT,WEAPON_TIME_MULT,GOLD_SHOP,Building,Troop,Skin,Research,Item,has} from './catalog';
export {BUILDINGS,RULESET,Building};
export type Resources={wheat:number;iron:number;gold:number};
const KEYS=['wheat','iron','gold'] as const;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
const MAX_BALANCE=1_000_000_000_000;
export type Job={id:string;kind:'FORTIFICATION_REPAIR'|'FORTIFICATION'|'HAZM'|'BUILD'|'TRAIN'|'PROMOTE'|'HEAL'|'HEAL_GROUP'|'HERO'|'WEAPON'|'RESEARCH'|'EXPLORE'|'ROYAL_JOURNEY'|'ACADEMY'|'CIVIC_DELIVERY'|'HERITAGE'|'BANNER_TRIAL'|'LOGISTICS'|'FRONTIER';target:string;amount:number;startsAtMs:number;endsAtMs:number;ruleset:string;cost:Resources;source?:string;treatment?:TreatmentUnits;promotionSources?:PromotionSources};
type Hero={level:number;stars:number;shards:number;xp:number;unlocked:boolean;skill:number};
type Weapon={level:number;owned:boolean;refine?:number};
type Stack={available:number;wounded:number};
export type Expedition={id:string;nodeId:string;startsAtMs:number;arrivesAtMs:number;gatherEndsAtMs?:number;profile?:RouteProfile;mode?:CaravanMode;endsAtMs:number;x:number;y:number;resource:keyof Resources;amount:number};
export type TreasuryEntry={id:string;kind:string;target:string;atMs:number;delta:Resources;balance:Resources};
export type State={workHistory?:WorkReceipt[];fortificationDamage?:number;standingGarrison?:StandingGarrison;warDoctrines?:Record<string,Doctrine>;fortificationLevel?:number;supportDuty?:SupportDuty;incomingSupports?:SupportLink[];supportReports?:SupportReport[];rallyDuty?:RallyDuty;rallyReports?:RallyReport[];rallyCooldownUntilMs?:number;cityMarch?:MarchDuty;extraCityMarches?:MarchDuty[];cityGarrison?:number;cityReports?:BattleReport[];cityCooldownUntilMs?:number;landDuty?:LandDuty;palaceDuty?:SiegeDuty;regionalSeatHonors?:number;wildlife?:WildState;kingdom?:KingdomResidence;exchange?:ExchangeState;palacePrizes?:Record<string,number>;frontier?:Frontier;logistics?:Logistics;province?:ProvincePlayer;trials?:TrialState;sharedRealmPoints?:number;claimedCharters?:string[];heroHonors?:HeroHonor[];hazm?:Partial<Record<Building,number>>;treasuryLedger?:TreasuryEntry[];extraExpeditions?:Expedition[];royalTitle?:RoyalTitle|'NONE';schemaVersion:2;ruleset:string;revision:number;resources:Resources;buildings:Record<Building,number>;jobs:Job[];production:{atMs:number;pending:Resources;remainder:Resources};troops:Record<string,Stack>;commander:{level:number;xp:number;skills:Record<Research,number>;points:number};heroes:Record<string,Hero>;weapons:Record<string,Weapon>;equippedHero:number;equippedWeapon:number;heroLoadouts?:Record<string,number>;formations?:Record<string,Formation>;skins:Skin[];activeSkin:Skin;skinLevels?:Partial<Record<Skin,number>>;research:Record<Research,number>;academy?:Partial<Record<Study,number>>;inventory:Record<Item,number>;shieldUntilMs:number;vip:{points:number;activeUntilMs:number};lastSupplyDay?:number;activities?:Activities;royalChapters?:string[];adventures?:AdventureState;civic?:Civic;heritage?:Partial<Record<Heritage,number>>;expeditionHistory?:{id:string;nodeId:string;x:number;y:number;resource:keyof Resources;amount:number;profile?:RouteProfile;mode?:CaravanMode;atMs:number;status:'COMPLETE'|'CANCELLED'}[];completionLog:{id:string;kind:string;target:string;atMs:number}[];home?:Home;claimedMilestones?:Milestone[];expedition?:Expedition;lastExpedition?:{id:string;resource:keyof Resources;amount:number;mode?:CaravanMode;endsAtMs:number}};
function removeExpedition(s:State,id:string){const remaining=activeExpeditions(s).filter(e=>e.id!==id);if(remaining.length){s.expedition=remaining[0];if(remaining.length>1)s.extraExpeditions=remaining.slice(1);else delete s.extraExpeditions;}else{delete s.expedition;delete s.extraExpeditions;}}
export class GameError extends Error{constructor(public readonly reason:string){super(reason);}}
function need(ok:unknown,reason:string):asserts ok{if(!ok)throw new GameError(reason);}
export const isBuilding=(v:unknown):v is Building=>has(BUILDINGS,v);
const freshLevels=()=>({ECONOMY:0,CONSTRUCTION:0,TRAINING:0});
export function initialState(now=0):State{return {schemaVersion:2,ruleset:RULESET,revision:0,resources:{wheat:10000,iron:10000,gold:5000},buildings:{CASTLE:1,FARM_1:1,MINE_1:1,GOLD_1:1,BARRACKS_1:1,BARRACKS_2:1,HOSPITAL:1,ARCHERY_RANGE:1,ROYAL_CAMP:1},jobs:[],production:{atMs:now,pending:zero(),remainder:zero()},troops:{},commander:{level:1,xp:0,skills:freshLevels(),points:0},heroes:Object.fromEntries(HERO_SHARDS.map((_,i)=>[String(i+1),{level:1,stars:i===0?1:0,shards:0,xp:0,unlocked:i===0,skill:0}])),weapons:Object.fromEntries([1,2,3,4].map(i=>[String(i),{level:1,owned:false}])),equippedHero:0,equippedWeapon:0,skins:['DEFAULT'],activeSkin:'DEFAULT',research:freshLevels(),inventory:Object.fromEntries(Object.keys(ITEMS).map(k=>[k,0])) as Record<Item,number>,shieldUntilMs:0,vip:{points:0,activeUntilMs:0},completionLog:[],activities:freshActivities()};}
// Only previous isolated demo snapshots can be migrated; never import Android or production balances.
export function migrate(raw:unknown,now:number):State{const old=raw as any;need(old&&typeof old==='object','INVALID_STATE');if(old.schemaVersion===2){if(old.ruleset===RULESET){if(Object.hasOwn(old,'developmentTargets')){const n=structuredClone(old);delete n.developmentTargets;return n as State;}return old as State;}need(old.ruleset==='gdd-0.1-economy-demo','UNSUPPORTED_RULESET');const n=structuredClone(old) as State;n.ruleset=RULESET;n.buildings.ARCHERY_RANGE=1;n.buildings.ROYAL_CAMP=1;n.vip={points:0,activeUntilMs:0};n.completionLog=[];n.inventory={...initialState(now).inventory,...n.inventory};n.revision++;return n;}need(old.schemaVersion===1&&old.ruleset==='gdd-0.1','UNSUPPORTED_SCHEMA');const s=initialState(now);need(Number.isSafeInteger(old.revision)&&old.revision>=0,'INVALID_REVISION');s.revision=old.revision+1;for(const k of KEYS){need(Number.isSafeInteger(old.resources?.[k])&&old.resources[k]>=0&&old.resources[k]<=MAX_BALANCE,'INVALID_BALANCE');s.resources[k]=old.resources[k];}for(const k of Object.keys(BUILDINGS) as Building[]){if(k==='ARCHERY_RANGE'||k==='ROYAL_CAMP')continue;need(Number.isInteger(old.buildings?.[k])&&old.buildings[k]>=1&&old.buildings[k]<=30,'INVALID_BUILDING');s.buildings[k]=old.buildings[k];}if(old.job){const j=old.job;need(isBuilding(j.building)&&j.fromLevel===s.buildings[j.building as Building]&&j.toLevel===j.fromLevel+1&&j.toLevel<=30&&Number.isSafeInteger(j.startsAtMs)&&Number.isSafeInteger(j.endsAtMs)&&j.endsAtMs>=j.startsAtMs&&typeof j.id==='string','INVALID_LEGACY_JOB');s.jobs.push({id:j.id,kind:'BUILD',target:j.building,amount:1,startsAtMs:j.startsAtMs,endsAtMs:j.endsAtMs,ruleset:'gdd-0.1',cost:j.cost});}return s;}
function add(s:State,c:Resources){for(const k of KEYS)need(Number.isSafeInteger(c[k])&&c[k]>=0&&s.resources[k]+c[k]<=MAX_BALANCE,'BALANCE_LIMIT');for(const k of KEYS)s.resources[k]+=c[k];}
function pay(s:State,c:Resources){for(const k of KEYS)need(Number.isSafeInteger(c[k])&&c[k]>=0&&s.resources[k]>=c[k],'INSUFFICIENT_RESOURCES');for(const k of KEYS)s.resources[k]-=c[k];}
function cost(wheat:number,iron:number,gold:number):Resources{return {wheat,iron,gold};}
export function quote(b:Building,level:number){need(isBuilding(b)&&Number.isInteger(level)&&level>=1&&level<30,'LEVEL_LIMIT');return normalBuildingTerms(b,level);}
function researchQuote(level:number){return {cost:cost(1000*(level+1),800*(level+1),250*(level+1)),durationMs:60000*(level+1)};}
function speed(s:State,kind:Job['kind'],target:string,now:number){const m=modifiers(s,now).totals;return 100+((kind==='BUILD'||kind==='HAZM'||kind==='FORTIFICATION'||kind==='FORTIFICATION_REPAIR')?m.BUILD:kind==='TRAIN'||kind==='PROMOTE'?m.TRAIN:(kind==='HEAL'||kind==='HEAL_GROUP')?m.HEAL:(kind==='RESEARCH'||kind==='ACADEMY')?m.RESEARCH:0)+(kind==='TRAIN'&&target.startsWith('CAVALRY')?Math.min(100-m.TRAIN,m.CAVALRY):0);}
function addXp(s:State,xp:number){s.commander.xp+=xp;while(s.commander.level<100){const req=commanderXpRequired(s.commander.level);if(s.commander.xp<req)break;s.commander.xp-=req;s.commander.level++;s.commander.points++;}if(s.commander.level===100)s.commander.xp=0;}
function production(s:State,until:number){const p=s.production;const elapsed=Math.max(0,until-p.atMs);if(!elapsed)return;const levels=[s.buildings.FARM_1,s.buildings.MINE_1,s.buildings.GOLD_1];const m=modifiers(s,p.atMs).totals;const den=360000000;for(let i=0;i<3;i++){const k=KEYS[i];const rate=(i===2?150:300)*levels[i]*(100+m[(['WHEAT','IRON','GOLD'] as const)[i]]);const cap=storageCapacity(s,levels[i],(['FARM_1','MINE_1','GOLD_1'] as const)[i]);const room=cap-p.pending[k];if(room<=0||elapsed>=Math.ceil((room*den-p.remainder[k])/rate)){p.pending[k]=cap;p.remainder[k]=0;}else{const amount=elapsed*rate+p.remainder[k];p.pending[k]+=Math.floor(amount/den);p.remainder[k]=amount%den;}}p.atMs=until;}
function stack(s:State,target:string){return s.troops[target]??(s.troops[target]={available:0,wounded:0});}
function complete(s:State,j:Job){const a=s.activities??(s.activities=freshActivities());switch(j.kind){case 'FORTIFICATION':case 'HAZM':case 'BUILD':count(a,'build',1,j.endsAtMs);break;case 'TRAIN':count(a,'train',j.amount,j.endsAtMs);break;case 'PROMOTE':count(a,'promote',j.amount,j.endsAtMs);break;case 'RESEARCH':case 'ACADEMY':count(a,'research',1,j.endsAtMs);break;case 'EXPLORE':case 'ROYAL_JOURNEY':count(a,'explore',1,j.endsAtMs);break;case 'HERO':count(a,'hero',1,j.endsAtMs);break;}switch(j.kind){case 'FORTIFICATION_REPAIR':finishRepair(s,j);break;case 'FORTIFICATION':need(fortificationLevel(s)<10,'STATE_INCONSISTENT');s.fortificationLevel=fortificationLevel(s)+1;addXp(s,300*s.fortificationLevel);break;case 'FRONTIER':if(finishFrontier(s,j)){count(a,'explore',1,j.endsAtMs);addXp(s,200);}break;case 'LOGISTICS':finishStation(s,j);addXp(s,200);break;case 'HAZM':{need(isBuilding(j.target)&&s.buildings[j.target]===30&&hazmLevel(s,j.target)<10,'STATE_INCONSISTENT');(s.hazm??(s.hazm={}))[j.target]=hazmLevel(s,j.target)+1;addXp(s,1200);break;}case 'HERITAGE':{const k=j.target as Heritage;need(has(HERITAGE,k)&&heritageLevel(s,k)<4,'STATE_INCONSISTENT');(s.heritage??(s.heritage={}))[k]=heritageLevel(s,k)+1;addXp(s,200);break;}case 'CIVIC_DELIVERY':finishDelivery(s,j);break;case 'BUILD':need(isBuilding(j.target)&&s.buildings[j.target]<30,'STATE_INCONSISTENT');s.buildings[j.target]++;addXp(s,400*s.buildings[j.target]);s.vip.points+=20*s.buildings[j.target];break;case 'HEAL_GROUP':for(const [k,n] of Object.entries(j.treatment!))stack(s,k).available+=n;addXp(s,Math.min(j.amount,1000));break;case 'TRAIN':case 'PROMOTE':case 'HEAL':stack(s,j.target).available+=j.amount;addXp(s,Math.min(j.amount,1000));break;case 'HERO':s.heroes[j.target].level++;addXp(s,100);break;case 'WEAPON':s.weapons[j.target].level++;addXp(s,100);break;case 'ACADEMY':{const k=j.target as Study;need(has(ACADEMY,k)&&studyLevel(s,k)<5,'STATE_INCONSISTENT');(s.academy??(s.academy={}))[k]=studyLevel(s,k)+1;addXp(s,150);break;}case 'RESEARCH':s.research[j.target as Research]++;addXp(s,100);break;case 'BANNER_TRIAL':if(finishTrial(s,j)){count(a,'trial',1,j.endsAtMs);addXp(s,150);}break;case 'ROYAL_JOURNEY':finishJourney(s,j.id,j.endsAtMs);addXp(s,100);break;case 'EXPLORE':{const e=activeExpeditions(s).find(e=>e.id===j.id);need(e,'STATE_INCONSISTENT');const amount=Math.min(e.amount,MAX_BALANCE-s.resources[e.resource]);s.resources[e.resource]+=amount;recordDelivery(s,e.x,e.y,e.resource,amount);s.lastExpedition={id:e.id,resource:e.resource,amount,mode:e.mode??'SMALL',endsAtMs:j.endsAtMs};s.expeditionHistory=[...(s.expeditionHistory??[]),{id:e.id,nodeId:e.nodeId,x:e.x,y:e.y,resource:e.resource,amount,mode:e.mode??'SMALL',...(e.profile?{profile:e.profile}:{}),atMs:j.endsAtMs,status:'COMPLETE' as const}].slice(-24);removeExpedition(s,e.id);addXp(s,20);break;}}}
/** Bounded record of actual spendable balance movements, not passive stock production. */
export function recordTreasury(s:State,before:Resources,id:string,kind:string,target:string,atMs:number){
 const delta=zero();for(const k of KEYS)delta[k]=s.resources[k]-before[k];
 if(KEYS.some(k=>delta[k]!==0))s.treasuryLedger=[...(s.treasuryLedger??[]),{id,kind,target,atMs,delta,balance:{...s.resources}}].slice(-80);
}
function actionTarget(a:Action):string{for(const k of ['weekId','region','eventId','template','work','task','stage','season','charter','building','branch','resource','item','offer','campaign','site','goal','chapter','skin','milestone','nodeId','jobId','hero','weapon','project','troop']){const v=a[k];if(typeof v==='string'||typeof v==='number')return String(v);}return '';}
function produceThrough(s:State,until:number){const expiry=s.vip.activeUntilMs;if(expiry>s.production.atMs&&expiry<until)production(s,expiry);production(s,until);}
function advance(s:State,now:number){need(Number.isSafeInteger(now)&&now>=0,'INVALID_TIME');now=Math.max(now,s.production.atMs);expireWild(s,now);expireDuty(s,now);releaseSiege(s,now);returnMarch(s,now);returnRally(s,now);returnSupport(s,now);advancePersonal(s,now);}
// Personal work cannot release field reservations or settle another worker's battle.
function advancePersonal(s:State,now:number){const due=s.jobs.filter(j=>j.endsAtMs<=now).sort((a,b)=>a.endsAtMs-b.endsAtMs||a.id.localeCompare(b.id));for(const j of due){produceThrough(s,Math.max(j.endsAtMs,s.production.atMs));const before={...s.resources};complete(s,j);recordWork(s,j,j.endsAtMs,'COMPLETE');recordTreasury(s,before,j.id,'COMPLETE_'+j.kind,j.target,j.endsAtMs);s.completionLog.push({id:j.id,kind:j.kind,target:j.target,atMs:j.endsAtMs});s.completionLog=s.completionLog.slice(-32);}s.jobs=s.jobs.filter(j=>j.endsAtMs>now);produceThrough(s,now);}
export function settle(state:State,now:number):State{if(!(state.supportDuty?.returnAtMs!=null&&now>=state.supportDuty.returnAtMs)&&!(state.rallyDuty?.returnAtMs!=null&&now>=state.rallyDuty.returnAtMs)&&!cityDuties(state).some(t=>t.returnAtMs!==null&&now>=t.returnAtMs)&&!(state.palaceDuty&&now>=state.palaceDuty.returnAtMs)&&!(state.landDuty&&now>=state.landDuty.endsAtMs)&&!(state.wildlife?.active&&state.wildlife.active.autoVersion!==1&&state.wildlife.active.autoVersion!==2&&now>=state.wildlife.active.expiresAtMs)&&!state.jobs.some(j=>j.endsAtMs<=now)&&!(state.vip.activeUntilMs>state.production.atMs&&state.vip.activeUntilMs<=now)&&now-state.production.atMs<60000)return state;const s=structuredClone(state);advance(s,now);s.revision++;return s;}
/** Only called by the private deadline worker; the common engine remains the sole source of job results. */
export function settlePersonal(state:State,now:number):State{
 need(Number.isSafeInteger(now)&&now>=0,'INVALID_TIME');
 if(!state.jobs.some(j=>j.endsAtMs<=now)&&!(state.vip.activeUntilMs>state.production.atMs&&state.vip.activeUntilMs<=now))return state;
 const s=structuredClone(state);advancePersonal(s,Math.max(now,s.production.atMs));s.revision++;return s;
}
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
export type Action={type:string;[key:string]:unknown};
function fields(a:Action,names:string[]){need(Object.keys(a).length===names.length+1&&['type',...names].every(k=>Object.hasOwn(a,k)),'INVALID_ACTION_FIELDS');}
function validFormationPlan(raw:unknown):raw is Record<string,number>{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
 const entries=Object.entries(raw);return entries.length<=30&&entries.every(([k,n])=>/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)&&int(n,1,10000));
}
type GroupPlans=Record<string,Record<string,number>>;
function validGroupPlans(raw:unknown):raw is GroupPlans {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
 const rows=Object.entries(raw);
 return rows.length>=2&&rows.length<=3&&rows.every(([key,u])=>/^[123]$/.test(key)&&validFormationPlan(u)&&Object.keys(u).length>0);
}
export function parseAction(raw:unknown):Action{need(raw&&typeof raw==='object'&&!Array.isArray(raw),'INVALID_ACTION');const a=raw as Action;need(typeof a.type==='string','INVALID_ACTION');switch(a.type){case 'CLAIM_REWARD_PLAN':fields(a,['claims']);need(validRewardClaims(a.claims),'INVALID_REWARD_PLAN');break;case 'RECALL_PALACE_CORPS':fields(a,['jobId']);need(typeof a.jobId==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(a.jobId),'INVALID_PALACE_ACTION');break;case 'BOOST_PALACE_MARCH':fields(a,['jobId','phase','item']);need(typeof a.jobId==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(a.jobId)&&validTravelPhase(a.phase)&&validMarchBoostItem(a.item),'INVALID_PALACE_ACTION');break;case 'CLAIM_PALACE_SIEGE_PRIZE':fields(a,['weekId']);need(int(a.weekId,0,Number.MAX_SAFE_INTEGER),'INVALID_PALACE_ACTION');break;case 'JOIN_PALACE_SIEGE':fields(a,['weekId','slot','siegeRevision','tag']);need(int(a.weekId,0,Number.MAX_SAFE_INTEGER)&&int(a.slot,1,3)&&int(a.siegeRevision,0,100)&&typeof a.tag==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(a.tag),'INVALID_PALACE_ACTION');break;case 'APPLY_TERRITORY_PLAN':fields(a,['tag','allianceRevision','steps']);need(typeof a.tag==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(a.tag)&&int(a.allianceRevision,0,Number.MAX_SAFE_INTEGER)&&validTerritoryPlan(a.steps),'LAND_INVALID_PLAN');break;case 'SET_GARRISON_PLAN':fields(a,['slot','hero','units']);need(int(a.slot,1,3)&&int(a.hero,1,10)&&validFormationPlan(a.units),'INVALID_GARRISON');break;case 'STATION_CITY_GARRISON':fields(a,['slot']);need(int(a.slot,1,3),'INVALID_GARRISON');break;case 'REPLENISH_CITY_GARRISON':case 'RELEASE_CITY_GARRISON':fields(a,[]);break;case 'SET_WAR_DOCTRINE':fields(a,['slot','doctrine']);need(int(a.slot,1,3)&&validDoctrine(a.doctrine),'INVALID_DOCTRINE');break;case 'REPAIR_FORTIFICATION':case 'UPGRADE_FORTIFICATION':fields(a,[]);break;case 'STATION_REINFORCEMENT':case 'SEND_REINFORCEMENT':fields(a,['x','y','slot','targetToken']);need(int(a.x,0,999)&&int(a.y,0,999)&&int(a.slot,1,3)&&typeof a.targetToken==='string'&&/^[a-f0-9]{64}$/.test(a.targetToken),'INVALID_SUPPORT');break;case 'EXTEND_REINFORCEMENT':case 'RECALL_REINFORCEMENT':case 'DISMISS_REINFORCEMENT':fields(a,['reinforcementId']);need(typeof a.reinforcementId==='string'&&/^[a-f0-9]{64}$/.test(a.reinforcementId),'INVALID_SUPPORT');break;case 'BOOST_REINFORCEMENT':fields(a,['reinforcementId','phase','item']);need(typeof a.reinforcementId==='string'&&/^[a-f0-9]{64}$/.test(a.reinforcementId)&&validTravelPhase(a.phase)&&validMarchBoostItem(a.item),'INVALID_SUPPORT');break;case 'BOOST_CITY_MARCH':case 'BOOST_RALLY_MARCH':fields(a,[a.type==='BOOST_CITY_MARCH'?'marchId':'rallyId','phase','item']);need(typeof a[a.type==='BOOST_CITY_MARCH'?'marchId':'rallyId']==='string'&&/^[a-f0-9]{64}$/.test(a[a.type==='BOOST_CITY_MARCH'?'marchId':'rallyId'] as string)&&validTravelPhase(a.phase)&&validMarchBoostItem(a.item),'INVALID_MARCH_BOOST');break;case 'OPEN_RALLY':fields(a,['x','y','slot','targetToken']);need(int(a.x,0,999)&&int(a.y,0,999)&&int(a.slot,1,3)&&typeof a.targetToken==='string'&&/^[a-f0-9]{64}$/.test(a.targetToken),'INVALID_RALLY');break;case 'SWAP_RALLY_CORPS':case 'JOIN_RALLY':case 'LEAVE_RALLY':case 'CANCEL_RALLY':case 'LAUNCH_RALLY':case 'RECALL_RALLY':fields(a,(a.type==='JOIN_RALLY'||a.type==='SWAP_RALLY_CORPS')?['rallyId','rallyRevision','slot']:['rallyId','rallyRevision']);need(typeof a.rallyId==='string'&&/^[a-f0-9]{64}$/.test(a.rallyId)&&int(a.rallyRevision,1,Number.MAX_SAFE_INTEGER)&&((a.type!=='JOIN_RALLY'&&a.type!=='SWAP_RALLY_CORPS')||int(a.slot,1,3)),'INVALID_RALLY');break;case 'START_CITY_MARCH':fields(a,['x','y','slot','targetToken']);need(int(a.x,0,999)&&int(a.y,0,999)&&int(a.slot,1,3)&&typeof a.targetToken==='string'&&/^[a-f0-9]{64}$/.test(a.targetToken),'INVALID_MARCH');break;case 'RECALL_CITY_MARCH':fields(a,['marchId']);need(typeof a.marchId==='string'&&/^[a-f0-9]{64}$/.test(a.marchId),'INVALID_MARCH');break;case 'SET_CITY_GARRISON':fields(a,['slot']);need(int(a.slot,0,3),'INVALID_MARCH');break;case 'OPEN_LAND_CONTEST':case 'JOIN_LAND_CONTEST':case 'RESOLVE_LAND_CONTEST':fields(a,a.type==='RESOLVE_LAND_CONTEST'?['x','y','landRevision','contestRevision']:['x','y','landRevision','contestRevision','slot']);need(int(a.x,0,999)&&int(a.y,0,999)&&int(a.landRevision,0,Number.MAX_SAFE_INTEGER)&&int(a.contestRevision,0,Number.MAX_SAFE_INTEGER)&&(a.type==='RESOLVE_LAND_CONTEST'||int(a.slot,1,3)),'INVALID_CONTEST');break;case 'OPEN_SEAT_FUND':case 'CLAIM_SEAT_FUND':case 'CLOSE_SEAT_FUND':case 'SUPPORT_REGIONAL_SEAT':case 'CLAIM_REGIONAL_SEAT':fields(a,['region','week','seatRevision']);need(validProvince(a.region)&&int(a.week,1,Number.MAX_SAFE_INTEGER)&&int(a.seatRevision,0,6000),'INVALID_SEAT');break;case 'CLAIM_LAND':case 'PLANT_FLAG':case 'UPGRADE_FLAG':case 'DEVELOP_LAND':case 'RELEASE_LAND':fields(a,['x','y','landRevision']);need(int(a.x,0,999)&&int(a.y,0,999)&&int(a.landRevision,0,Number.MAX_SAFE_INTEGER),'INVALID_LAND');break;case 'BOOST_WILD_MARCH':fields(a,['x','y','jobId','phase','item']);need(int(a.x,0,999)&&int(a.y,0,999)&&typeof a.jobId==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(a.jobId)&&validTravelPhase(a.phase)&&validMarchBoostItem(a.item),'INVALID_MARCH_BOOST');break;case 'START_WILD_ROUND_TRIP':case 'START_WILD_AUTO':case 'START_WILD':fields(a,['x','y','spawnRevision','slot']);need(int(a.x,0,999)&&int(a.y,0,999)&&int(a.spawnRevision,0,Number.MAX_SAFE_INTEGER)&&int(a.slot,1,3),'INVALID_WILD');break;case 'FINISH_WILD':case 'CANCEL_WILD':fields(a,['x','y','jobId']);need(int(a.x,0,999)&&int(a.y,0,999)&&typeof a.jobId==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(a.jobId),'INVALID_WILD');break;case 'TRANSFER_KINGDOM':fields(a,['destination']);need(validKingdom(a.destination),'KINGDOM_DESTINATION');break;case 'RELOCATE_CITY':fields(a,['x','y']);need(int(a.x,0,999)&&int(a.y,0,999),'KINGDOM_DESTINATION');break;case 'POST_EXCHANGE':fields(a,['give','tier']);need(validExchangeResource(a.give)&&int(a.tier,1,4),'INVALID_EXCHANGE');break;case 'ACCEPT_EXCHANGE':case 'CANCEL_EXCHANGE':fields(a,['offerId']);need(validExchangeId(a.offerId),'INVALID_EXCHANGE');break;case 'ACCEPT_TREATY_EXCHANGE':fields(a,['offerId','partnerTag','pactRevision']);need(validExchangeId(a.offerId)&&typeof a.partnerTag==='string'&&/^[A-Z][A-Z0-9]{2,7}$/.test(a.partnerTag)&&int(a.pactRevision,1,Number.MAX_SAFE_INTEGER),'INVALID_EXCHANGE');break;case 'CLAIM_PALACE_PRIZE':fields(a,['weekId','tier']);need(int(a.weekId,0,Number.MAX_SAFE_INTEGER)&&int(a.tier,1,4),'INVALID_PALACE_PRIZE');break;case 'START_FRONTIER':fields(a,['region','tier','slot']);need(validRegion(a.region)&&int(a.tier,1,3)&&int(a.slot,1,3),'INVALID_FRONTIER');break;case 'CANCEL_FRONTIER':fields(a,['jobId']);need(typeof a.jobId==='string'&&a.jobId.length>0&&a.jobId.length<=80,'INVALID_JOB');break;case 'CLAIM_FRONTIER':case 'CLAIM_FRONTIER_COMMUNITY':fields(a,['region','tier']);need(validRegion(a.region)&&int(a.tier,1,3),'INVALID_FRONTIER');break;case 'REPORT_FRONTIER':fields(a,['region']);need(validRegion(a.region),'INVALID_FRONTIER');break;case 'UPGRADE_LOGISTICS_STATION':fields(a,['region']);need(validRegion(a.region),'INVALID_REGION');break;case 'ENROLL_OCCASION':case 'REPORT_OCCASION':fields(a,['eventId']);need(validEventId(a.eventId),'INVALID_OCCASION');break;case 'CLAIM_OCCASION':fields(a,['template','tier','claimNumber']);need(!!occasionTemplate(a.template)&&int(a.tier,1,3)&&int(a.claimNumber,1,Number.MAX_SAFE_INTEGER),'INVALID_OCCASION_REWARD');break;case 'PLEDGE_LOCAL_PROVINCE':case 'CLAIM_LOCAL_PROVINCE':fields(a,['work','tier']);need(!!provinceWork(a.work)&&int(a.tier,1,4),'INVALID_PROVINCE_COMMAND');break;case 'CLAIM_DAILY':fields(a,['task','claimNumber']);need(dailyId(a.task)&&int(a.claimNumber,1,Number.MAX_SAFE_INTEGER),'INVALID_DAILY_TASK');break;case 'START_BANNER_TRIAL':fields(a,['stage','slot']);need(!!trialStage(a.stage)&&int(a.slot,1,3),'INVALID_TRIAL');break;case 'CANCEL_BANNER_TRIAL':fields(a,['jobId']);need(typeof a.jobId==='string'&&a.jobId.length>0&&a.jobId.length<=80,'INVALID_JOB');break;case 'CLAIM_BANNER_TRIAL':fields(a,['stage']);need(!!trialStage(a.stage),'INVALID_TRIAL');break;case 'ENROLL_SEASON':fields(a,['season','week']);need(!!seasonRoute(a.season)&&int(a.week,0,Number.MAX_SAFE_INTEGER),'INVALID_SEASON_ROUTE');break;case 'CLAIM_SEASON':fields(a,['season','tier','claimNumber']);need(!!seasonRoute(a.season)&&int(a.tier,1,3)&&int(a.claimNumber,1,Number.MAX_SAFE_INTEGER),'INVALID_SEASON_REWARD');break;case 'CLAIM_CHARTER':fields(a,['charter']);need(!!charterById(a.charter),'INVALID_CHARTER');break;case 'CLAIM_HERO_HONOR':fields(a,['honor']);need(has(HERO_HONORS,a.honor),'INVALID_HERO_HONOR');break;case 'SET_ROYAL_TITLE':fields(a,['title']);need(isTitle(a.title),'INVALID_TITLE');break;case 'BUILD_HERITAGE':fields(a,['project']);need(has(HERITAGE,a.project),'INVALID_HERITAGE');break;case 'ACCEPT_DELIVERY':fields(a,['offer']);need(!!offerById(a.offer),'INVALID_OFFER');break;case 'CANCEL_DELIVERY':case 'CLAIM_DELIVERY':fields(a,['offer']);need(typeof a.offer==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(a.offer),'INVALID_OFFER');break;case 'START_CAMPAIGN':fields(a,['campaign']);need(!!campaignById(a.campaign),'INVALID_CAMPAIGN');break;case 'CLAIM_CAMPAIGN':fields(a,['campaign','tier']);need(typeof a.campaign==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(a.campaign)&&int(a.tier,1,3),'INVALID_CAMPAIGN');break;case 'STUDY_ACADEMY':fields(a,['study']);need(has(ACADEMY,a.study),'INVALID_STUDY');break;case 'START_ROYAL_JOURNEY':fields(a,['site','slot']);need(!!siteById(a.site)&&int(a.slot,1,3),'INVALID_JOURNEY');break;case 'CANCEL_ROYAL_JOURNEY':fields(a,['jobId']);need(typeof a.jobId==='string'&&a.jobId.length<=80,'INVALID_JOB');break;case 'CLAIM_ROYAL_LETTER':fields(a,['site']);need(!!siteById(a.site),'INVALID_SITE');break;case 'UPGRADE_HAZM':case 'UPGRADE_BUILDING':fields(a,['building']);need(isBuilding(a.building),'INVALID_BUILDING');break;case 'COLLECT':fields(a,[]);break;case 'COLLECT_RESOURCE':fields(a,['resource']);need(KEYS.includes(a.resource as keyof Resources),'INVALID_RESOURCE');break;case 'SET_COMMAND_PLAN':fields(a,['slots','loadouts','reserve']);need(validCommandPlan(a.slots,a.loadouts,a.reserve),'INVALID_COMMAND_PLAN');break;case 'SET_CORPS_GROUP':fields(a,['plans','reserve']);need(validGroupPlans(a.plans)&&int(a.reserve,0,50)&&[0,10,25,50].includes(a.reserve),'INVALID_FORMATION');break;case 'SET_FORMATION_PLAN':fields(a,['slot','hero','units']);need(int(a.slot,1,3)&&int(a.hero,0,10)&&validFormationPlan(a.units),'INVALID_FORMATION');break;case 'SET_FORMATION_UNIT':fields(a,['slot','troop','tier','amount']);need(int(a.slot,1,3)&&has(TROOPS,a.troop)&&a.troop!=='SIEGE'&&int(a.tier,1,10)&&int(a.amount,0,10000),'INVALID_FORMATION');break;case 'SET_FORMATION_HERO':fields(a,['slot','hero']);need(int(a.slot,1,3)&&int(a.hero,0,10),'INVALID_FORMATION');break;case 'CLEAR_FORMATION':fields(a,['slot']);need(int(a.slot,1,3),'INVALID_FORMATION');break;case 'CLAIM_WEEKLY':fields(a,['goal']);need(has(WEEKLY,a.goal),'INVALID_GOAL');break;case 'CLAIM_GOAL':fields(a,['goal']);need(has(GOALS,a.goal),'INVALID_GOAL');break;case 'START_MODERNIZATION':fields(a,['groups',...(Object.hasOwn(a,'training')?['training']:[]),...(Object.hasOwn(a,'treatment')?['treatment']:[])]);need(validReadinessPlan(a.groups,a.training??{},a.treatment??{})&&(!Object.hasOwn(a,'training')||a.training!==null)&&(!Object.hasOwn(a,'treatment')||a.treatment!==null),'INVALID_MODERNIZATION');break;case 'START_DEVELOPMENT_PLAN':fields(a,['orders']);need(validDevelopmentPlan(a.orders),'INVALID_DEVELOPMENT_PLAN');for(const order of a.orders)parseAction(order);break;case 'START_PERSONNEL_PLAN':fields(a,['barracks','treatment']);need(validPersonnelPlan(a.barracks,a.treatment),'INVALID_PERSONNEL_PLAN');break;case 'HEAL_GROUP':fields(a,['priority','amount']);need(validHospitalPriority(a.priority)&&int(a.amount,1,10000),'INVALID_TREATMENT');break;case 'TRAIN':case 'HEAL':fields(a,['troop','tier','amount']);need(has(TROOPS,a.troop)&&int(a.tier,1,10)&&int(a.amount,1,10000),'INVALID_TROOPS');break;case 'PROMOTE':fields(a,Object.hasOwn(a,'toTier')?['troop','tier','amount','toTier']:['troop','tier','amount']);need(has(TROOPS,a.troop)&&int(a.tier,1,9)&&int(a.amount,1,10000)&&(!Object.hasOwn(a,'toTier')||(int(a.toTier,2,10)&&Number(a.toTier)>Number(a.tier))),'INVALID_TROOPS');break;case 'VIP_ACTIVATE':fields(a,['item']);need(has(ITEMS,a.item)&&a.item.startsWith('VIP_'),'INVALID_VIP');break;case 'HERO_XP':fields(a,['hero']);need(int(a.hero,1,10),'INVALID_HERO');break;case 'CLAIM_SUPPLY':fields(a,[]);break;case 'BUY_ITEM':fields(a,['item','amount']);need(has(GOLD_SHOP,a.item)&&int(a.amount,1,100),'INVALID_SHOP_ITEM');break;case 'SPEEDUP_WORK_PLAN':fields(a,['orders']);need(validSpeedPlan(a.orders),'INVALID_WORK_PLAN');break;case 'CANCEL_WORK_PLAN':fields(a,['orders']);need(validCancelPlan(a.orders),'INVALID_WORK_PLAN');break;case 'CANCEL_JOB':fields(a,['jobId']);need(validWorkJobId(a.jobId),'INVALID_JOB');break;case 'REFINE_WEAPON':fields(a,['weapon']);need(int(a.weapon,1,4),'INVALID_WEAPON');break;case 'UPGRADE_SKIN':fields(a,['skin']);need(has(SKINS,a.skin)&&a.skin!=='DEFAULT','INVALID_SKIN');break;case 'BUY_SKIN':case 'EQUIP_SKIN':fields(a,['skin']);need(has(SKINS,a.skin),'INVALID_SKIN');break;case 'RECRUIT_HERO':case 'UPGRADE_HERO':case 'STAR_HERO':case 'HERO_SKILL':case 'EQUIP_HERO':fields(a,['hero']);need(int(a.hero,a.type==='EQUIP_HERO'?0:1,10),'INVALID_HERO');break;case 'SET_HERO_LOADOUTS':fields(a,['loadouts']);need(validEquipmentPlan(a.loadouts),'INVALID_LOADOUT');break;case 'ASSIGN_WEAPON':fields(a,['hero','weapon']);need(int(a.hero,1,10)&&int(a.weapon,0,4),'INVALID_ASSIGNMENT');break;case 'CRAFT_WEAPON':case 'UPGRADE_WEAPON':case 'EQUIP_WEAPON':fields(a,['weapon']);need(int(a.weapon,a.type==='EQUIP_WEAPON'?0:1,4),'INVALID_WEAPON');break;case 'RESEARCH':case 'COMMANDER_SKILL':fields(a,['branch']);need(RESEARCH.includes(a.branch as Research),'INVALID_BRANCH');break;case 'SPEEDUP':fields(a,['jobId','item']);need(validWorkJobId(a.jobId)&&has(ITEMS,a.item)&&a.item.startsWith('SPEED_'),'INVALID_SPEEDUP');break;case 'SHIELD':fields(a,['item']);need(has(ITEMS,a.item)&&a.item.startsWith('SHIELD_'),'INVALID_SHIELD');break;case 'XP_BOOK':fields(a,[]);break;case 'CLAIM_MILESTONE':fields(a,['milestone']);need(has(MILESTONES,a.milestone),'INVALID_MILESTONE');break;case 'CLAIM_ROYAL_CHAPTER':fields(a,['chapter']);need(!!chapterById(a.chapter),'INVALID_CHAPTER');break;case 'CANCEL_EXPEDITION':if(Object.hasOwn(a,'jobId')){fields(a,['jobId']);need(validWorkJobId(a.jobId),'INVALID_JOB');}else fields(a,[]);break;case 'START_CARAVAN_PLAN':fields(a,['orders']);need(validCaravanPlan(a.orders),'INVALID_CARAVAN_PLAN');break;case 'EXPLORE_CARAVAN':need(caravanMode(a.mode),'INVALID_CARAVAN');fields(a,['nodeId','mode']);need(typeof a.nodeId==='string'&&/^\d{1,2}_\d{1,2}_[0-2]$/.test(a.nodeId),'INVALID_NODE');break;case 'EXPLORE':fields(a,['nodeId']);need(typeof a.nodeId==='string'&&/^\d{1,2}_\d{1,2}_[0-2]$/.test(a.nodeId),'INVALID_NODE');break;default:throw new GameError('UNKNOWN_ACTION');}return a;}
export function grantBoundedResources(s:State,c:Resources):Resources{const actual={...c};for(const k of KEYS){need(Number.isSafeInteger(c[k])&&c[k]>=0,'INVALID_BALANCE');actual[k]=Math.min(c[k],MAX_BALANCE-s.resources[k]);}add(s,actual);return actual;}
export function grantGift(s:State,g:Gift){add(s,g.resources);for(const [key,n] of Object.entries(g.items)){const k=key as Item;need(Number.isSafeInteger(s.inventory[k]+n),'INVENTORY_LIMIT');s.inventory[k]+=n;}if(g.hero!==undefined){const h=s.heroes[String(g.hero)];need(h&&Number.isSafeInteger(h.shards+(g.shards??0)),'INVENTORY_LIMIT');h.shards+=g.shards??0;}}
function civicAction(f:()=>void){try{f();}catch(e){throw new GameError((e as Error).message);}}
function use(s:State,i:Item){need(s.inventory[i]>0,'ITEM_NOT_OWNED');s.inventory[i]--;}
function job(s:State,id:string,kind:Job['kind'],target:string,amount:number,c:Resources,ms:number,now:number,source?:string){need(!jobQueueBusy(s,kind,target),'QUEUE_BUSY');pay(s,c);s.jobs.push({id,kind,target,amount,startsAtMs:now,endsAtMs:now+Math.max(1000,Math.ceil(ms*100/speed(s,kind,target,now)/1000)*1000),ruleset:RULESET,cost:c,...(source?{source}:{})});}
// Shared single/batch reducer. The outer transaction commits only after every order succeeds.
function queueTroop(s:State,id:string,t:Troop,tier:number,n:number,kind:'TRAIN'|'HEAL'|'PROMOTE',now:number,toTier=tier+1){
 const key=`${t}:${tier}`;
 if(kind==='PROMOTE'){
  need(t!=='SIEGE','SIEGE_NOT_ENABLED');
  need(toTier>tier&&troopTierView(s,t,toTier).unlocked,'TIER_LOCKED');
  need(n<=troopBatchLimit(s,t,kind),'CAPACITY');
  need(stack(s,key).available>=n,'NOT_ENOUGH_AVAILABLE');
  const q=promotionTerms(t,tier,toTier,n);stack(s,key).available-=n;
  job(s,id,kind,`${t}:${toTier}`,n,q.cost,q.durationMs,now,key);return;
 }
 need(n<=troopBatchLimit(s,t,kind),'CAPACITY');
 if(kind==='TRAIN'){
  need(t!=='SIEGE','SIEGE_NOT_ENABLED');need(troopTierView(s,t,tier).unlocked,'TIER_LOCKED');
  need(camp(s,now).free>=n,'CAMP_CAPACITY');
 }else{need(stack(s,key).wounded>=n,'NOT_ENOUGH_WOUNDED');stack(s,key).wounded-=n;}
 const q=troopWorkTerms(t,tier,n,kind==='HEAL');job(s,id,kind,key,n,q.cost,q.durationMs,now);
}
function queueExactTreatment(s:State,id:string,units:TreatmentPlan,now:number){
 const n=Object.values(units).reduce((a,b)=>a+b,0);
 need(n>0&&n<=Math.min(hospitalCapacity(s),troopBatchLimit(s,'INFANTRY','HEAL')),'CAPACITY');
 need(!jobQueueBusy(s,'HEAL_GROUP','HOSPITAL'),'QUEUE_BUSY');
 for(const [key,amount] of Object.entries(units))need((s.troops[key]?.wounded??0)>=amount,'NOT_ENOUGH_WOUNDED');
 const q=treatmentTerms(units);
 for(const [key,amount] of Object.entries(units))stack(s,key).wounded-=amount;
 job(s,id,'HEAL_GROUP','HOSPITAL',n,q.cost,q.durationMs,now);
 s.jobs.at(-1)!.treatment={...units};
}
// Only the dedicated server transaction may supply a SHARED province ledger.
export function applyProvinceCommand(state:State,ledger:ProvinceLedger,raw:unknown,id:string,now:number){
 const s=structuredClone(state);advance(s,now);now=Math.max(now,s.production.atMs);
 const before={...s.resources},result=applyProvinceMutation(s,ledger,raw,now);
 recordTreasury(s,before,id,'PROVINCE_'+(raw as {type:string}).type,(raw as {work:string}).work,now);
 s.revision=state.revision+1;return {state:s,ledger:result};
}
function applyProvinceMutation(s:State,ledger:ProvinceLedger,raw:unknown,now:number):ProvinceLedger {
 let result:ReturnType<typeof provinceTransition>|undefined;
 civicAction(()=>{result=provinceTransition(s,ledger,raw,now);});
 const r=result!;pay(s,r.cost);if(r.gift){grantGift(s,r.gift);addXp(s,100);}s.province=r.player;return r.ledger;
}
function cancelWork(s:State,j:Job,now:number){
 if(j.kind==='PROMOTE')for(const [key,n] of Object.entries(promotionSources(j)))stack(s,key).available+=n;
 if(j.kind==='HEAL')stack(s,j.target).wounded+=j.amount;
 if(j.kind==='HEAL_GROUP')for(const [key,n] of Object.entries(j.treatment!))stack(s,key).wounded+=n;
 add(s,refundFor(j));recordWork(s,j,now,'CANCELLED');s.jobs=s.jobs.filter(x=>x.id!==j.id);
}
function checkedSpeedPlan(s:State,orders:SpeedOrder[],now:number){try{return speedPlanQuote(s,orders,now);}catch(e){throw new GameError((e as Error).message);}}
function startCaravan(s:State,nodeId:unknown,mode:CaravanMode,id:string,now:number){need(s.home,'JOIN_WORLD_REQUIRED');const fleet=activeExpeditions(s);need(fleet.length<caravanCapacity(s),'EXPEDITION_ACTIVE');need(!fleet.some(e=>e.nodeId===nodeId),'EXPEDITION_SITE_BUSY');const q=playerCaravanQuote(s,nodeId,mode);need(q,'NODE_UNAVAILABLE');need(q.unlocked,'CARAVAN_REQUIREMENTS');pay(s,q.cost);const n=q.node;const endsAtMs=now+q.roundTripMs;const e:Expedition={id,nodeId:n.id,startsAtMs:now,arrivesAtMs:now+q.travelMs,gatherEndsAtMs:now+q.travelMs+q.gatherMs,mode,...(q.profile&&(q.profile.homeLevel||q.profile.stationLevel||q.profile.roadLevels)?{profile:q.profile}:{}),endsAtMs,x:n.x,y:n.y,resource:n.resource,amount:q.amount};if(!s.expedition)s.expedition=e;else(s.extraExpeditions??(s.extraExpeditions=[])).push(e);s.jobs.push({id,kind:'EXPLORE',target:n.id,amount:1,startsAtMs:now,endsAtMs,ruleset:RULESET,cost:q.cost});}
export function applyAction(state:State,raw:unknown,id:string,now:number,calendar?:Window[],frontierContext?:FrontierContext,prizeContext?:PalacePrizeContext):State{const a=parseAction(raw);let s=structuredClone(state);advance(s,now);now=Math.max(now,s.production.atMs);const balanceBefore={...s.resources};switch(a.type){
case 'SET_WAR_DOCTRINE':{const slot=a.slot as number;need(!doctrineBusy(s,slot),'FORMATION_OR_HERO_AWAY');(s.warDoctrines??(s.warDoctrines={}))[String(slot)]=a.doctrine as Doctrine;break;}
case 'REPAIR_FORTIFICATION':{const q=repairQuote(s);need(q.eligible,q.blockers[0]??'FORTIFICATION_REPAIR_UNNEEDED');job(s,id,'FORTIFICATION_REPAIR','WALLS',q.damage,q.resources,q.durationMs,now);break;}
case 'UPGRADE_FORTIFICATION':{const q=fortificationQuote(s);need(q.eligible,q.blockers[0]??'FORTIFICATION_REQUIREMENTS');job(s,id,'FORTIFICATION','WALLS',1,q.resources,q.durationMs,now);break;}
case 'RECALL_PALACE_CORPS':case 'BOOST_PALACE_MARCH':case 'CLAIM_PALACE_SIEGE_PRIZE':case 'JOIN_PALACE_SIEGE':case 'APPLY_TERRITORY_PLAN':case 'SET_GARRISON_PLAN':case 'STATION_CITY_GARRISON':case 'REPLENISH_CITY_GARRISON':case 'RELEASE_CITY_GARRISON':case 'STATION_REINFORCEMENT':case 'EXTEND_REINFORCEMENT':case 'SEND_REINFORCEMENT':case 'RECALL_REINFORCEMENT':case 'DISMISS_REINFORCEMENT':case 'BOOST_REINFORCEMENT':case 'BOOST_CITY_MARCH':case 'BOOST_RALLY_MARCH':case 'OPEN_RALLY':case 'SWAP_RALLY_CORPS':case 'JOIN_RALLY':case 'LEAVE_RALLY':case 'CANCEL_RALLY':case 'LAUNCH_RALLY':case 'RECALL_RALLY':case 'START_CITY_MARCH':case 'RECALL_CITY_MARCH':case 'SET_CITY_GARRISON':case 'OPEN_LAND_CONTEST':case 'JOIN_LAND_CONTEST':case 'RESOLVE_LAND_CONTEST':case 'OPEN_SEAT_FUND':case 'CLAIM_SEAT_FUND':case 'CLOSE_SEAT_FUND':case 'SUPPORT_REGIONAL_SEAT':case 'CLAIM_REGIONAL_SEAT':case 'CLAIM_LAND':case 'PLANT_FLAG':case 'UPGRADE_FLAG':case 'DEVELOP_LAND':case 'RELEASE_LAND':case 'BOOST_WILD_MARCH':case 'START_WILD_ROUND_TRIP':case 'START_WILD_AUTO':case 'START_WILD':case 'FINISH_WILD':case 'CANCEL_WILD':throw new GameError('WORLD_SHARED_ONLY');
case 'TRANSFER_KINGDOM':case 'RELOCATE_CITY':throw new GameError('KINGDOM_SHARED_ONLY');
case 'START_FRONTIER':civicAction(()=>{s.jobs.push(startFrontier(s,a.region as number,a.tier as number,a.slot as number,id,now));});break;
case 'CANCEL_FRONTIER':{const j=s.jobs.find(j=>j.kind==='FRONTIER'&&j.id===a.jobId);need(j,'FRONTIER_NOT_ACTIVE');civicAction(()=>cancelFrontier(s,j.id,now));s.jobs=s.jobs.filter(x=>x.id!==j.id);break;}
case 'POST_EXCHANGE':case 'ACCEPT_EXCHANGE':case 'ACCEPT_TREATY_EXCHANGE':case 'CANCEL_EXCHANGE':throw new GameError('EXCHANGE_SHARED_ONLY');
case 'CLAIM_PALACE_PRIZE':civicAction(()=>grantGift(s,palacePrize(s,a.weekId as number,a.tier as number,prizeContext)));break;
case 'CLAIM_FRONTIER':civicAction(()=>grantGift(s,frontierGift(s,a.region as number,a.tier as number)));break;
case 'REPORT_FRONTIER':need(s.sharedRealmPoints!==undefined&&frontierRegion(s,a.region as number).earned.length>0,'FRONTIER_REPORT_UNAVAILABLE');break;
case 'CLAIM_FRONTIER_COMMUNITY':civicAction(()=>grantGift(s,frontierCommunityGift(s,a.region as number,a.tier as number,frontierContext)));break;
case 'UPGRADE_LOGISTICS_STATION':{const region=a.region as number,q=stationQuote(s,region);need(q,'LEVEL_LIMIT');need(q.met,'LOGISTICS_REQUIREMENTS');job(s,id,'LOGISTICS',String(region),q.level,q.cost,q.durationMs,now);break;}
case 'ENROLL_OCCASION':civicAction(()=>{s.activities??=freshActivities();need(s.sharedRealmPoints===undefined||calendar!==undefined,'OCCASION_SERVER_CALENDAR_REQUIRED');enrollOccasion(s,a.eventId as string,now,calendar??defaultCalendar(now),s.sharedRealmPoints===undefined?'PERSONAL':'SHARED');});break;
case 'REPORT_OCCASION':need(s.sharedRealmPoints!==undefined&&calendar!==undefined,'OCCASION_SHARED_ONLY');need(checkOccasions(s.activities,'SHARED')?.active.id===a.eventId,'OCCASION_NOT_ENROLLED');break;
case 'CLAIM_OCCASION':civicAction(()=>grantGift(s,occasionGift(s.activities,a.template as string,a.tier as number,a.claimNumber as number)));break;
case 'PLEDGE_LOCAL_PROVINCE':case 'CLAIM_LOCAL_PROVINCE':{
 need(s.sharedRealmPoints===undefined&&s.province?.mode!=='SHARED','PROVINCE_LOCAL_ONLY');const l=localProvince(s);need(l,'JOIN_WORLD_REQUIRED');
 applyProvinceMutation(s,l,{type:a.type==='PLEDGE_LOCAL_PROVINCE'?'PLEDGE':'CLAIM',region:l.region,work:a.work,tier:a.tier},now);break;}
case 'CLAIM_REWARD_PLAN':{
 const claims=a.claims as RewardClaim[],plan=rewardClaimPlan(s,claims,now);
 need(plan,'REWARD_PLAN_CHANGED');
 // Only rows already earned at the start of this plan are eligible. Subsequent
 // claims can advance ordinal counters, but cannot expand the selected grant.
 let i=0;
 for(const selected of plan.rows){
  for(let n=0;n<selected.count;n++){
   const row=courtRewards(s,now).entries.find(r=>r.id===selected.id);
   need(row&&JSON.stringify(row.reward)===JSON.stringify(selected.reward),'REWARD_PLAN_CHANGED');
   const next=applyAction(s,row.action,id+':Q'+i++,now,calendar,frontierContext,prizeContext);
   next.revision=s.revision;s=next;
  }
 }
 break;
}
case 'CLAIM_DAILY':civicAction(()=>grantGift(s,dailyGift(s.activities??(s.activities=freshActivities()),a.task,a.claimNumber as number)));break;
case 'START_BANNER_TRIAL':civicAction(()=>{s.jobs.push(startTrial(s,a.stage as string,a.slot as number,id,now));});break;
case 'CANCEL_BANNER_TRIAL':{const j=s.jobs.find(j=>j.kind==='BANNER_TRIAL'&&j.id===a.jobId);need(j,'TRIAL_NOT_ACTIVE');civicAction(()=>cancelTrial(s,j.id,now));s.jobs=s.jobs.filter(x=>x.id!==j.id);break;}
case 'CLAIM_BANNER_TRIAL':civicAction(()=>grantGift(s,trialGift(s,a.stage as string)));break;
case 'ENROLL_SEASON':civicAction(()=>{s.activities??=freshActivities();enrollSeason(s,a.season as string,a.week as number,now);});break;
case 'CLAIM_SEASON':civicAction(()=>grantGift(s,seasonGift(s.activities,a.season as string,a.tier as number,a.claimNumber as number)));break;
case 'SET_ROYAL_TITLE':{const title=a.title as RoyalTitle|'NONE';need(title==='NONE'||titleView(s).entries.some(t=>t.id===title&&t.unlocked),'TITLE_LOCKED');s.royalTitle=title;break;}
case 'CLAIM_CHARTER':{const c=charterView(s).entries.find(c=>c.id===a.charter)!;need(!c.claimed,'ALREADY_CLAIMED');need(c.ready,'CHARTER_LOCKED');grantGift(s,c.reward);(s.claimedCharters??(s.claimedCharters=[])).push(c.id);break;}
case 'BUILD_HERITAGE':{const key=a.project as Heritage,q=heritageQuote(s,key);need(q,'LEVEL_LIMIT');need(realmLevelForState(s)>=q.requiredRealm,'REALM_LEVEL_REQUIRED');need(s.buildings.CASTLE>=q.castle&&s.research[q.branch]>=q.basicLevel&&(!q.requires||heritageLevel(s,q.requires)>=q.requiresLevel),'HERITAGE_REQUIREMENTS');job(s,id,'HERITAGE',key,1,q.resources,q.durationMs,now);break;}
case 'ACCEPT_DELIVERY':civicAction(()=>{s.jobs.push(startDelivery(s,a.offer as string,id,now));});break;
case 'CANCEL_DELIVERY':civicAction(()=>cancelDelivery(s,a.offer as string));break;
case 'CLAIM_DELIVERY':civicAction(()=>grantGift(s,deliveryGift(s,a.offer as string,now)));break;
case 'START_CAMPAIGN':civicAction(()=>enroll(s,a.campaign as string));break;
case 'CLAIM_CAMPAIGN':civicAction(()=>grantGift(s,campaignGift(s,a.campaign as string,a.tier as number)));break;
case 'STUDY_ACADEMY':{const key=a.study as Study,q=studyQuote(s,key);need(q,'LEVEL_LIMIT');need(s.buildings.CASTLE>=q.castle&&s.research[q.branch]>=q.basicLevel,'RESEARCH_REQUIREMENTS');job(s,id,'ACADEMY',key,1,q.resources,q.durationMs,now);break;}
case 'START_ROYAL_JOURNEY':{try{s.jobs.push(launch(s,a.site as string,a.slot as number,id,now));}catch(e){throw new GameError((e as Error).message);}break;}
case 'CANCEL_ROYAL_JOURNEY':{const j=s.jobs.find(j=>j.id===a.jobId&&j.kind==='ROYAL_JOURNEY');need(j,'JOURNEY_NOT_FOUND');cancelJourney(s,j.id);s.jobs=s.jobs.filter(x=>x.id!==j.id);break;}
case 'CLAIM_ROYAL_LETTER':{const m=letter(s,a.site);need(m&&!m.claimed,'MAIL_NOT_AVAILABLE');grantGift(s,m.reward);m.claimed=true;break;}

case 'UPGRADE_HAZM':{const b=a.building as Building,q=hazmQuote(s,b);need(q,'LEVEL_LIMIT');need(q.ready,q.blockers[0]??'HAZM_REQUIREMENTS');job(s,id,'HAZM',b,1,q.cost,q.durationMs,now);break;}
case 'UPGRADE_BUILDING':{const b=a.building as Building,l=s.buildings[b];need(b==='CASTLE'||l<s.buildings.CASTLE,'CASTLE_LEVEL_REQUIRED');const q=quote(b,l),req=prerequisites(b,l+1);for(const [key,level] of Object.entries(req.buildings))need(s.buildings[key as Building]>=level,'BUILDING_REQUIREMENT:'+key+':'+level);need(s.research.CONSTRUCTION>=req.research,'RESEARCH_REQUIREMENTS');if(req.medals){need(s.inventory.DEVELOPMENT_MEDAL>=req.medals,'MEDAL_REQUIRED');s.inventory.DEVELOPMENT_MEDAL-=req.medals;}job(s,id,'BUILD',b,1,q.cost,q.durationMs,now);break;}
case 'CLAIM_ROYAL_CHAPTER':{const c=chapterById(a.chapter)!;const view=royalChapters(s).find(x=>x.id===c.id)!;need(!view.claimed,'ALREADY_CLAIMED');need(view.ready,'CHAPTER_LOCKED');grantGift(s,{resources:c.resources,items:c.items,hero:c.hero,shards:c.shards});(s.royalChapters??(s.royalChapters=[])).push(c.id);break;}
case 'CANCEL_EXPEDITION':{const fleet=activeExpeditions(s);need(a.jobId!==undefined||fleet.length<=1,'EXPEDITION_ID_REQUIRED');const e=a.jobId===undefined?fleet[0]:fleet.find(e=>e.id===a.jobId);const j=s.jobs.find(j=>j.id===e?.id&&j.kind==='EXPLORE');need(e&&j,'EXPEDITION_NOT_FOUND');add(s,j.cost);s.jobs=s.jobs.filter(j=>j.id!==e.id);s.expeditionHistory=[...(s.expeditionHistory??[]),{id:e.id,nodeId:e.nodeId,x:e.x,y:e.y,resource:e.resource,amount:0,mode:e.mode??'SMALL',...(e.profile?{profile:e.profile}:{}),atMs:now,status:'CANCELLED' as const}].slice(-24);removeExpedition(s,e.id);break;}
case 'COLLECT':case 'COLLECT_RESOURCE':{const keys=a.type==='COLLECT'?KEYS:[a.resource as keyof Resources];const collected=zero();for(const k of keys)collected[k]=s.production.pending[k];add(s,collected);count(s.activities??(s.activities=freshActivities()),'collect',KEYS.reduce((n,k)=>n+collected[k],0),now);for(const k of keys)s.production.pending[k]=0;break;}
case 'SET_COMMAND_PLAN':{
 const slots=a.slots as CommandSlots,loadouts=a.loadouts as Record<string,number>,error=commandPlanError(s,slots,loadouts,Number(a.reserve));
 need(!error,error??'INVALID_COMMAND_PLAN');commitCommandPlan(s,slots,loadouts);break;
}
case 'SET_CORPS_GROUP':{
 const plans=a.plans as GroupPlans;
 const totals:Record<string,number>={},heroes=new Set<number>();
 for(const [key,units] of Object.entries(plans)){
  const slot=Number(key),hero=getFormation(s,slot).hero;
  need(!marchSlotBusy(s,slot,hero),'FORMATION_OR_HERO_AWAY');
  need(!hero||!heroes.has(hero),'DUPLICATE_COMMANDER');
  if(hero)heroes.add(hero);
  need(Object.values(units).reduce((n,v)=>n+v,0)<=formationCapacity(s),'FORMATION_CAPACITY');
  for(const [k,n] of Object.entries(units))totals[k]=(totals[k]??0)+n;
 }
 for(const [k,n] of Object.entries(totals)){
  const available=s.troops[k]?.available??0;
  need(n<=available,'NOT_ENOUGH_AVAILABLE');
  need(n<=Math.floor(available*(100-Number(a.reserve))/100),'RESERVE_TOO_LOW');
 }
 // No writes before validating every member. Preserve each preset's chosen commander.
 const next={...s.formations};
 for(const [key,units] of Object.entries(plans))next[key]={hero:getFormation(s,Number(key)).hero,units:{...units}};
 s.formations=next;
 break;
}
case 'SET_FORMATION_PLAN':{
 const slot=a.slot as number,hero=a.hero as number,units=a.units as Record<string,number>;
 need(!marchSlotBusy(s,slot,0),'FORMATION_OR_HERO_AWAY');need(!hero||s.heroes[String(hero)]?.unlocked,'HERO_REQUIREMENTS');
 need(Object.values(units).reduce((n,v)=>n+v,0)<=formationCapacity(s),'FORMATION_CAPACITY');
 for(const [k,n] of Object.entries(units))need(n<=(s.troops[k]?.available??0),'NOT_ENOUGH_AVAILABLE');
 (s.formations??(s.formations={}))[String(slot)]={hero,units:{...units}};break;
}
case 'SET_FORMATION_UNIT':{need(!marchSlotBusy(s,a.slot as number,0),'FORMATION_OR_HERO_AWAY');const f=getFormation(s,a.slot as number),key=`${a.troop}:${a.tier}`,n=a.amount as number;need(n<=(s.troops[key]?.available??0),'NOT_ENOUGH_AVAILABLE');if(n===0)delete f.units[key];else f.units[key]=n;need(Object.values(f.units).reduce((total,v)=>total+v,0)<=formationCapacity(s),'FORMATION_CAPACITY');(s.formations??(s.formations={}))[String(a.slot)]=f;break;}
case 'SET_FORMATION_HERO':{need(!marchSlotBusy(s,a.slot as number,0),'FORMATION_OR_HERO_AWAY');const h=a.hero as number;need(!h||s.heroes[String(h)].unlocked,'HERO_REQUIREMENTS');const f=getFormation(s,a.slot as number);f.hero=h;(s.formations??(s.formations={}))[String(a.slot)]=f;break;}
case 'CLEAR_FORMATION':need(!marchSlotBusy(s,a.slot as number,0),'FORMATION_OR_HERO_AWAY');delete (s.formations??(s.formations={}))[String(a.slot)];break;
case 'CLAIM_WEEKLY':{const k=a.goal as WeeklyGoal,g=WEEKLY[k],activity=s.activities??(s.activities=freshActivities()),w=activity.weekly=weeklyAt(activity,now);need((w.earned[k]??0)>(w.claimed[k]??0),'GOAL_LOCKED');grantGift(s,{resources:g.resources,items:{[g.item]:g.count}});w.claimed[k]=(w.claimed[k]??0)+1;break;}
case 'CLAIM_GOAL':{const id=a.goal as Goal,g=GOALS[id],activity=s.activities??(s.activities=freshActivities());need(!activity.claimed.includes(id),'ALREADY_CLAIMED');need((activity.counts[g.counter]??0)>=g.target,'GOAL_LOCKED');grantGift(s,{resources:g.resources,items:{[g.item]:g.count}});activity.claimed.push(id);break;}
case 'HEAL_GROUP':{const q=treatmentQuote(s,a.priority as HospitalPriority,a.amount as number,now);need(q.eligible,q.blockers[0]??'INVALID_TREATMENT');for(const [k,n] of Object.entries(q.units))stack(s,k).wounded-=n;job(s,id,'HEAL_GROUP','HOSPITAL',q.requested,q.cost,q.durationMs,now);s.jobs.at(-1)!.treatment=q.units;break;}
case 'TRAIN':case 'HEAL':{queueTroop(s,id,a.troop as Troop,a.tier as number,a.amount as number,a.type,now);break;}
case 'PROMOTE':{queueTroop(s,id,a.troop as Troop,a.tier as number,a.amount as number,'PROMOTE',now,(a.toTier??(a.tier as number)+1) as number);break;}
case 'START_MODERNIZATION':{
 const groups=a.groups as ModernizationPlan;
 for(const t of PLAN_TROOPS){
  const group=groups[t];if(!group)continue;
  const target=personnelTarget(s,t);need(group.targetTier===target,'TIER_CHANGED');
  const child=personnelChildId(id,t);need(!s.jobs.some(j=>j.id===child)&&!s.completionLog.some(j=>j.id===child),'JOB_ALREADY_EXISTS');
  const q=groupTerms(t,target,group.units);
  need(q.count<=troopBatchLimit(s,t,'PROMOTE'),'CAPACITY');
  need(!jobQueueBusy(s,'PROMOTE',t+':'+target),'QUEUE_BUSY');
  for(const [key,n] of Object.entries(group.units))need((s.troops[key]?.available??0)>=n,'NOT_ENOUGH_AVAILABLE');
  for(const [key,n] of Object.entries(group.units))stack(s,key).available-=n;
  job(s,child,'PROMOTE',t+':'+target,q.count,q.cost,q.durationMs,now);
  s.jobs.at(-1)!.promotionSources={...group.units};
 }
 const training=(a.training??{}) as ReadinessTraining,treatment=(a.treatment??{}) as TreatmentPlan;
 for(const t of PLAN_TROOPS){const order=training[t];if(!order)continue;
  need(order.tier===personnelTarget(s,t),'TIER_CHANGED');const child=personnelChildId(id,t);
  need(!s.jobs.some(j=>j.id===child)&&!s.completionLog.some(j=>j.id===child),'JOB_ALREADY_EXISTS');
  queueTroop(s,child,t,order.tier,order.amount,'TRAIN',now);
 }
 if(Object.keys(treatment).length){need(!s.jobs.some(j=>j.id===id)&&!s.completionLog.some(j=>j.id===id),'JOB_ALREADY_EXISTS');queueExactTreatment(s,id,treatment,now);}
 break;
}
case 'START_DEVELOPMENT_PLAN':{
 const orders=a.orders as Action[];
 // Child actions use the same reducers as standalone work. The outer result
 // is the only published state, and carries just one player revision.
 for(let i=0;i<orders.length;i++){
  const child=developmentChildId(id,i),order=orders[i];
  need(!s.jobs.some(j=>j.id===child)&&!s.completionLog.some(j=>j.id===child)&&!(s.workHistory??[]).some(j=>j.id===child),'JOB_ALREADY_EXISTS');
  const next=applyAction(s,order,child,now,calendar,frontierContext,prizeContext);
  need(next.jobs.some(j=>j.id===child),'DEVELOPMENT_JOB_MISSING');
  next.revision=s.revision;s=next;
 }
 break;
}
case 'START_PERSONNEL_PLAN':{
 const barracks=a.barracks as BarracksPlan,treatment=a.treatment as TreatmentPlan;
 // Child IDs are independent jobs. No partial plan is ever persisted if a later queue is invalid.
 for(const t of PLAN_TROOPS){const order=barracks[t];if(!order)continue;
  const child=personnelChildId(id,t);need(!s.jobs.some(j=>j.id===child)&&!s.completionLog.some(j=>j.id===child),'JOB_ALREADY_EXISTS');
  queueTroop(s,child,t,order.tier,order.amount,order.kind,now,order.kind==='PROMOTE'?personnelTarget(s,t):order.tier+1);
 }
 if(Object.keys(treatment).length){need(!s.jobs.some(j=>j.id===id)&&!s.completionLog.some(j=>j.id===id),'JOB_ALREADY_EXISTS');queueExactTreatment(s,id,treatment,now);}
 break;
}
case 'VIP_ACTIVATE':{const item=a.item as Item;const until=Math.max(now,s.vip.activeUntilMs)+ITEMS[item];need(until<=now+90*86400000,'VIP_DURATION_LIMIT');use(s,item);s.vip.activeUntilMs=until;break;}
case 'HERO_XP':{const h=s.heroes[String(a.hero)];need(h.unlocked&&h.level<100,'HERO_REQUIREMENTS');need(h.level<heroLevelCap(s,a.hero as number),'HERO_LEVEL_CAP');need(!s.jobs.some(j=>j.kind==='HERO'&&j.target===String(a.hero)),'QUEUE_BUSY');use(s,'HERO_XP_BOOK');h.xp+=ITEMS.HERO_XP_BOOK;while(h.level<heroLevelCap(s,a.hero as number)&&h.xp>=heroXpRequired(h.level)){h.xp-=heroXpRequired(h.level);h.level++;count(s.activities??(s.activities=freshActivities()),'hero',1,now);}if(h.level===100)h.xp=0;break;}
case 'BUY_ITEM':{const item=a.item as keyof typeof GOLD_SHOP,n=a.amount as number;pay(s,cost(0,0,GOLD_SHOP[item]*n));s.inventory[item]+=n;break;}
case 'CANCEL_JOB':{const j=s.jobs.find(j=>j.id===a.jobId);need(j&&canCancel(j.kind),'JOB_NOT_FOUND');cancelWork(s,j,now);break;}
case 'CANCEL_WORK_PLAN':{const orders=a.orders as {jobId:string;endsAtMs:number}[];const selected=orders.map(r=>{const j=s.jobs.find(j=>j.id===r.jobId);need(j&&j.endsAtMs===r.endsAtMs&&canCancel(j.kind),'WORK_ORDER_CHANGED');return j;});for(const j of selected)cancelWork(s,j,now);break;}
case 'SPEEDUP_WORK_PLAN':{const q=checkedSpeedPlan(s,a.orders as SpeedOrder[],now);for(const [k,n] of Object.entries(q.used))s.inventory[k as Item]-=n!;for(const r of q.rows)s.jobs.find(j=>j.id===r.jobId)!.endsAtMs=r.newEndsAtMs;advance(s,now);break;}
case 'REFINE_WEAPON':{const w=s.weapons[String(a.weapon)],r=w.refine??0;const q=gearRefineTerms(s,a.weapon as number);need(w.owned&&q&&w.level>=q.level,'WEAPON_REQUIREMENTS');need(!s.jobs.some(j=>j.kind==='WEAPON'&&j.target===String(a.weapon)),'QUEUE_BUSY');need(s.inventory.REFINE_MATERIAL>=q.material,'ITEM_NOT_OWNED');s.inventory.REFINE_MATERIAL-=q.material;w.refine=r+1;break;}
case 'CLAIM_SUPPLY':{const day=Math.floor(now/86400000);need(s.lastSupplyDay!==day,'ALREADY_CLAIMED');s.lastSupplyDay=day;const l=s.buildings.CASTLE;grantGift(s,{resources:zero(),items:{HERO_XP_BOOK:2,FORGE_MATERIAL:1,REFINE_MATERIAL:1,VIP_1H:1,SPEED_5M:1,SHIELD_8H:1,...(l>=10?{DEVELOPMENT_MEDAL:1}:{})}});for(const [key,h] of Object.entries(s.heroes))if(h.unlocked||heroGate(s,Number(key)).met){need(Number.isSafeInteger(h.shards+1),'INVENTORY_LIMIT');h.shards+=1;}need(Number.isSafeInteger(s.vip.points+25),'INVENTORY_LIMIT');s.vip.points+=25;break;}
case 'UPGRADE_SKIN':{const skin=a.skin as Skin;need(s.skins.includes(skin),'SKIN_NOT_OWNED');const q=skinUpgradeQuote(s,skin);need(q,'LEVEL_LIMIT');need(s.buildings.CASTLE>=q.castle,'CASTLE_LEVEL_REQUIRED');need(s.inventory.FORGE_MATERIAL>=q.material,'ITEM_NOT_OWNED');pay(s,cost(0,0,q.gold));s.inventory.FORGE_MATERIAL-=q.material;(s.skinLevels??(s.skinLevels={}))[skin]=q.level;break;}
case 'BUY_SKIN':case 'EQUIP_SKIN':{const skin=a.skin as Skin;if(!s.skins.includes(skin)){need(a.type==='BUY_SKIN','SKIN_NOT_OWNED');need(skinGate(s,skin).met,'SKIN_GATE');pay(s,cost(0,0,SKINS[skin][0]));s.skins.push(skin);}s.activeSkin=skin;break;}
case 'CLAIM_HERO_HONOR':{const key=a.honor as HeroHonor,q=honorView(s,key);need(!q.claimed,'ALREADY_CLAIMED');need(q.ready,'HERO_HONOR_LOCKED');const h=s.heroes[String(q.hero)];need(Number.isSafeInteger(h.shards+q.shards),'INVENTORY_LIMIT');h.shards+=q.shards;(s.heroHonors??(s.heroHonors=[])).push(key);break;}
case 'RECRUIT_HERO':{const h=s.heroes[String(a.hero)],req=HERO_SHARDS[(a.hero as number)-1];need(!h.unlocked&&h.shards>=req,'HERO_REQUIREMENTS');need(heroGate(s,a.hero as number).met,'HERO_GATE');h.shards-=req;h.unlocked=true;h.stars=1;break;}
case 'UPGRADE_HERO':{const h=s.heroes[String(a.hero)];need(h.unlocked&&h.level<100,'HERO_REQUIREMENTS');need(h.level<heroLevelCap(s,a.hero as number),'HERO_LEVEL_CAP');const q=heroUpgradeCost(a.hero as number,h.level);job(s,id,'HERO',String(a.hero),1,cost(0,0,q.gold),q.durationMs,now);break;}
case 'STAR_HERO':{const h=s.heroes[String(a.hero)],req=HERO_SHARDS[(a.hero as number)-1]*h.stars;need(h.unlocked&&h.stars<6&&h.shards>=req,'HERO_REQUIREMENTS');need(starTerms(s,a.hero as number)?.met,'HERO_STAR_REQUIREMENTS');h.shards-=req;h.stars++;break;}
case 'HERO_SKILL':{const h=s.heroes[String(a.hero)];need(h.unlocked&&h.skill<10,'HERO_REQUIREMENTS');const q=skillTerms(s,a.hero as number)!;need(h.level>=q.level&&h.stars>=q.stars,'HERO_SKILL_REQUIREMENTS');pay(s,cost(0,0,q.gold));h.skill++;break;}
case 'EQUIP_HERO':{need(a.hero===0||s.heroes[String(a.hero)].unlocked,'HERO_REQUIREMENTS');const old=s.equippedHero;const load=s.heroLoadouts??(s.heroLoadouts={});if(old)load[String(old)]=s.equippedWeapon;else if(s.equippedWeapon&&a.hero&&!Object.values(load).includes(s.equippedWeapon)){need(!heroCommitted(s,a.hero as number),'FORMATION_OR_HERO_AWAY');load[String(a.hero)]=s.equippedWeapon;}s.equippedHero=a.hero as number;s.equippedWeapon=load[String(a.hero)]??0;break;}
case 'CRAFT_WEAPON':{const w=s.weapons[String(a.weapon)];need(!w.owned,'ALREADY_OWNED');need(gearGate(s,a.weapon as number).met,'GEAR_GATE');const material=gearForgeMaterials(a.weapon as number);need(s.inventory.FORGE_MATERIAL>=material,'ITEM_NOT_OWNED');s.inventory.FORGE_MATERIAL-=material;w.owned=true;break;}
case 'UPGRADE_WEAPON':{const w=s.weapons[String(a.weapon)];need(w.owned&&w.level<100,'WEAPON_REQUIREMENTS');need(w.level<gearLevelCap(s),'GEAR_LEVEL_CAP');const q=weaponUpgradeCost(a.weapon as number,w.level);job(s,id,'WEAPON',String(a.weapon),1,cost(0,q.iron,q.gold),q.durationMs,now);break;}
case 'SET_HERO_LOADOUTS':{const next=a.loadouts as Record<string,number>,error=equipmentPlanError(s,next);need(!error,error??'INVALID_LOADOUT');commitEquipmentPlan(s,next);break;}
case 'ASSIGN_WEAPON':{const hero=a.hero as number,weapon=a.weapon as number;const committed=Array.from({length:10},(_,i)=>i+1).filter(h=>heroCommitted(s,h));need(committed.every(h=>hero!==h&&(!weapon||heroStats(s,h)?.weaponId!==weapon)),'FORMATION_OR_HERO_AWAY');need(s.heroes[String(hero)].unlocked,'HERO_REQUIREMENTS');need(!weapon||s.weapons[String(weapon)].owned,'WEAPON_REQUIREMENTS');const load=s.heroLoadouts??(s.heroLoadouts={});if(s.equippedHero)load[String(s.equippedHero)]=s.equippedWeapon;if(weapon){for(const key of Object.keys(load))if(load[key]===weapon)delete load[key];if(s.equippedWeapon===weapon)s.equippedWeapon=0;}load[String(hero)]=weapon;if(s.equippedHero)s.equippedWeapon=load[String(s.equippedHero)]??0;break;}
case 'EQUIP_WEAPON':{const committed=Array.from({length:10},(_,i)=>i+1).filter(h=>heroCommitted(s,h));need(committed.every(h=>s.equippedHero!==h&&(!a.weapon||heroStats(s,h)?.weaponId!==a.weapon)),'FORMATION_OR_HERO_AWAY');need(a.weapon===0||s.weapons[String(a.weapon)].owned,'WEAPON_REQUIREMENTS');const load=s.heroLoadouts??(s.heroLoadouts={});if(s.equippedHero){for(const key of Object.keys(load))if(a.weapon&&load[key]===a.weapon)delete load[key];load[String(s.equippedHero)]=a.weapon as number;}else need(!a.weapon||!Object.values(load).includes(a.weapon as number),'WEAPON_ASSIGNED');s.equippedWeapon=a.weapon as number;break;}
case 'RESEARCH':{const b=a.branch as Research,l=s.research[b];need(l<20&&s.buildings.CASTLE>=l+1,'RESEARCH_REQUIREMENTS');const q=researchQuote(l);job(s,id,'RESEARCH',b,1,q.cost,q.durationMs,now);break;}
case 'COMMANDER_SKILL':{const b=a.branch as Research;need(s.commander.points>0&&s.commander.skills[b]<20,'SKILL_REQUIREMENTS');s.commander.points--;s.commander.skills[b]++;break;}
case 'SPEEDUP':{const j=s.jobs.find(j=>j.id===a.jobId);need(j,'JOB_NOT_FOUND');need(supportsSpeedup(j.kind),'EXPEDITION_SPEEDUP_UNSUPPORTED');const item=a.item as Item;need(speedupMatches(j.kind,item),'SPEEDUP_KIND_MISMATCH');use(s,item);j.endsAtMs=Math.max(now,j.endsAtMs-ITEMS[item]);advance(s,now);break;}
case 'SHIELD':{need(!s.cityMarch&&!s.rallyDuty&&!s.supportDuty,'MARCH_PARTY_BUSY');need(s.shieldUntilMs<=now,'SHIELD_ACTIVE');need(activeExpeditions(s).length===0,'ACTIVITY_ACTIVE');const item=a.item as Item;use(s,item);s.shieldUntilMs=now+ITEMS[item];break;}
case 'XP_BOOK':use(s,'XP_BOOK');addXp(s,ITEMS.XP_BOOK);break;
case 'CLAIM_MILESTONE':{const m=a.milestone as Milestone,r=MILESTONES[m];const claimed=s.claimedMilestones??(s.claimedMilestones=[]);need(!claimed.includes(m),'ALREADY_CLAIMED');need(s.buildings.CASTLE>=r.castle,'MILESTONE_LOCKED');grantGift(s,{resources:zero(),items:{[r.item]:r.count},hero:r.hero,shards:r.shards});claimed.push(m);break;}
case 'START_CARAVAN_PLAN':{
 const orders=a.orders as CaravanOrder[];
 need(s.home,'JOIN_WORLD_REQUIRED');
 need(activeExpeditions(s).length+orders.length<=caravanCapacity(s),'EXPEDITION_ACTIVE');
 // Validate every selected destination before reserving any work, then use the canonical single-caravan reducer.
 for(let i=0;i<orders.length;i++){
  const o=orders[i],child=caravanChildId(id,i);
  need(visibleResource(o.nodeId),'WORLD_RESOURCE_RETIRED');
  need(!s.jobs.some(j=>j.id===child)&&!s.completionLog.some(j=>j.id===child)&&!(s.expeditionHistory??[]).some(e=>e.id===child),'JOB_ALREADY_EXISTS');
 }
 for(let i=0;i<orders.length;i++){const o=orders[i];startCaravan(s,o.nodeId,o.mode,caravanChildId(id,i),now);}
 break;
}
case 'EXPLORE':case 'EXPLORE_CARAVAN':startCaravan(s,a.nodeId,a.type==='EXPLORE'?'SMALL':a.mode as CaravanMode,id,now);break;

} if(a.type!=='SPEEDUP'&&a.type!=='SPEEDUP_WORK_PLAN'&&a.type!=='START_DEVELOPMENT_PLAN'&&a.type!=='CLAIM_REWARD_PLAN')recordTreasury(s,balanceBefore,id,a.type,actionTarget(a),now);s.revision=state.revision+1;return s;}
export function startUpgrade(s:State,b:Building,id:string,now:number){return applyAction(s,{type:'UPGRADE_BUILDING',building:b},id,now);}

// Preview uses the same reducer as execution; no persistence, grants or deductions.
export function previewAction(state:State,raw:unknown,now:number,calendar?:Window[],frontierContext?:FrontierContext,prizeContext?:PalacePrizeContext){
 const action=parseAction(raw), baseline=structuredClone(state);advance(baseline,now);
 const id='preview-only-no-persistence';
 const projected=applyAction(state,action,id,now,calendar,frontierContext,prizeContext);
 const balanceDelta=zero();for(const k of KEYS)balanceDelta[k]=projected.resources[k]-baseline.resources[k];
 const job=['START_PERSONNEL_PLAN','START_MODERNIZATION','START_DEVELOPMENT_PLAN','START_CARAVAN_PLAN'].includes(action.type)?undefined:projected.jobs.find(j=>j.id===id);
 const itemDelta=Object.fromEntries(Object.keys(ITEMS).map(k=>[k,projected.inventory[k as Item]-baseline.inventory[k as Item]]).filter(([,v])=>v!==0));
 const heroShardDelta=Object.fromEntries(Object.keys(projected.heroes).map(k=>[k,projected.heroes[k].shards-baseline.heroes[k].shards]).filter(([,v])=>v!==0));
 const workPlan=action.type==='SPEEDUP_WORK_PLAN'?checkedSpeedPlan(baseline,action.orders as SpeedOrder[],baseline.production.atMs):null;
 const cancelled=action.type==='CANCEL_WORK_PLAN'||action.type==='CANCEL_JOB'?baseline.jobs.filter(j=>action.type==='CANCEL_JOB'?j.id===action.jobId:(action.orders as {jobId:string}[]).some(r=>r.jobId===j.id)).map(j=>({id:j.id,kind:j.kind,target:j.target,amount:j.amount,refund:refundFor(j),units:j.kind==='PROMOTE'?promotionSources(j):j.kind==='HEAL_GROUP'?j.treatment:j.kind==='HEAL'?{[j.target]:j.amount}:null})):null;
 return {revision:state.revision,balanceDelta,itemDelta,heroShardDelta,...(action.type==='CLAIM_REWARD_PLAN'?{rewardPlan:rewardClaimPlan(baseline,action.claims as RewardClaim[],baseline.production.atMs)}:{}),...(action.type==='START_CARAVAN_PLAN'?{caravanPlan:caravanPlanPreview(projected,id,action.orders as CaravanOrder[])}:{}),...(workPlan?{workPlan}:{}),...(cancelled?{cancelledWork:cancelled}:{}),...(action.type==='START_DEVELOPMENT_PLAN'?{developmentPlan:{jobs:developmentJobs(projected,id,action.orders as Action[]),campBefore:camp(baseline,now),campAfter:camp(projected,now),balanceAfter:projected.resources}}:{}),...(action.type==='SET_COMMAND_PLAN'?{commandPlan:commandPlanPreview(baseline,projected,action.slots as CommandSlots,now,Number(action.reserve))}:{}),...(action.type==='SET_CORPS_GROUP'?{corpsGroup:Object.keys(action.plans as GroupPlans).map(slot=>formationComparison(baseline,projected,Number(slot),now))}:{}),...(action.type==='SET_FORMATION_PLAN'?{formationComparison:formationComparison(baseline,projected,Number(action.slot),now)}:{}),...(['START_PERSONNEL_PLAN','START_MODERNIZATION'].includes(action.type)?{personnelPlan:{jobs:personnelPlanJobs(projected,id),campBefore:camp(baseline,now),campAfter:camp(projected,now)}}:{}),...(action.type==='START_MODERNIZATION'?{modernizationPreview:personnelPlanJobs(projected,id).filter(j=>j.kind==='PROMOTE'&&j.promotionSources).map(j=>({target:j.target,...groupTerms(j.target.split(':')[0] as (typeof PLAN_TROOPS)[number],Number(j.target.split(':')[1]),j.promotionSources!)}))}:{}),...(action.type==='SET_HERO_LOADOUTS'?{equipmentPreview:equipmentPlanPreview(baseline,projected,now)}:{}),...(job?.kind==='FRONTIER'?{frontierMission:frontier(projected).active}:{}),expedition:job?.kind==='EXPLORE'?activeExpeditions(projected).find(e=>e.id===id)??null:null,projected:derived(projected,now),job:job?{kind:job.kind,target:job.target,startsAtMs:job.startsAtMs,endsAtMs:job.endsAtMs,cost:job.cost,...(job.treatment?{treatment:job.treatment}:{})}:null};
}

export function developmentChoices(s:State,now:number){
 type Choice={group:string;kind:Job['kind'];target:string;action:Action;cost:Resources;durationMs:number;maxAmount:number;toLevel:number|null};
 const rows:Choice[]=[];
 function offer(action:Action,kind:Job['kind'],target:string,terms:{cost:Resources;durationMs:number},limit=1,toLevel:number|null=null){
  if(jobQueueBusy(s,kind,target)||limit<1)return;
  const max=Math.floor(Math.min(limit,...KEYS.map(k=>terms.cost[k]>0?s.resources[k]/terms.cost[k]:limit)));
  if(max<1)return;
  rows.push({group:developmentGroup(action)!,kind,target,action,cost:terms.cost,
   durationMs:Math.max(1000,Math.ceil(terms.durationMs*100/speed(s,kind,target,now)/1000)*1000),maxAmount:max,toLevel});
 }
 for(const b of Object.keys(BUILDINGS) as Building[]){
  const l=s.buildings[b];if(l<30&&(b==='CASTLE'||l<s.buildings.CASTLE)){
   const req=prerequisites(b,l+1);
   if(Object.entries(req.buildings).every(([k,n])=>s.buildings[k as Building]>=n)&&s.research.CONSTRUCTION>=req.research&&s.inventory.DEVELOPMENT_MEDAL>=req.medals)offer({type:'UPGRADE_BUILDING',building:b},'BUILD',b,quote(b,l),1,l+1);
  }else if(l===30){const q=hazmQuote(s,b);if(q?.ready)offer({type:'UPGRADE_HAZM',building:b},'HAZM',b,{cost:q.cost,durationMs:q.durationMs},1,hazmLevel(s,b)+1);}
 }
 const walls=fortificationQuote(s);if(walls.eligible)offer({type:'UPGRADE_FORTIFICATION'},'FORTIFICATION','WALLS',{cost:walls.resources,durationMs:walls.durationMs},1,walls.next);
 const repair=repairQuote(s);if(repair.eligible)offer({type:'REPAIR_FORTIFICATION'},'FORTIFICATION_REPAIR','WALLS',{cost:repair.resources,durationMs:repair.durationMs});
 for(const b of RESEARCH){const l=s.research[b];if(l<20&&s.buildings.CASTLE>=l+1)offer({type:'RESEARCH',branch:b},'RESEARCH',b,researchQuote(l),1,l+1);}
 for(const key of Object.keys(ACADEMY) as Study[]){const q=studyQuote(s,key);if(q&&s.buildings.CASTLE>=q.castle&&s.research[q.branch]>=q.basicLevel)offer({type:'STUDY_ACADEMY',study:key},'ACADEMY',key,{cost:q.resources,durationMs:q.durationMs},1,studyLevel(s,key)+1);}
 for(const key of Object.keys(HERITAGE) as Heritage[]){const q=heritageQuote(s,key);if(q&&realmLevelForState(s)>=q.requiredRealm&&s.buildings.CASTLE>=q.castle&&s.research[q.branch]>=q.basicLevel&&(!q.requires||heritageLevel(s,q.requires)>=q.requiresLevel))offer({type:'BUILD_HERITAGE',project:key},'HERITAGE',key,{cost:q.resources,durationMs:q.durationMs},1,heritageLevel(s,key)+1);}
 for(let region=0;region<16;region++){const q=stationQuote(s,region);if(q?.eligible)offer({type:'UPGRADE_LOGISTICS_STATION',region},'LOGISTICS',String(region),q,1,q.level);}
 const free=camp(s,now).free;
 for(const t of PLAN_TROOPS){
  const tier=personnelTarget(s,t);
  offer({type:'TRAIN',troop:t,tier,amount:1},'TRAIN',t+':'+tier,troopWorkTerms(t,tier,1,false),Math.min(free,troopBatchLimit(s,t,'TRAIN')));
  for(let from=1;from<tier;from++)offer({type:'PROMOTE',troop:t,tier:from,toTier:tier,amount:1},'PROMOTE',t+':'+tier,promotionTerms(t,from,tier,1),Math.min(s.troops[t+':'+from]?.available??0,troopBatchLimit(s,t,'PROMOTE')));
 }
 for(const [key,stack] of Object.entries(s.troops)){if(stack.wounded<=0)continue;const [t,tier]=key.split(':') as [Troop,string];
  offer({type:'HEAL',troop:t,tier:Number(tier),amount:1},'HEAL',key,troopWorkTerms(t,Number(tier),1,true),Math.min(stack.wounded,troopBatchLimit(s,t,'HEAL')));
 }
 // Full mixed treatment uses the same priority allocator as the hospital.
 const waiting=Object.values(s.troops).reduce((n,v)=>n+v.wounded,0),limit=Math.min(waiting,hospitalCapacity(s),troopBatchLimit(s,'INFANTRY','HEAL'));
 if(limit>0&&!jobQueueBusy(s,'HEAL_GROUP','HOSPITAL'))for(const priority of ['FAST','ELITE'] as const){
  let q=treatmentQuote(s,priority,limit,now);if(q.max>0&&q.max!==limit)q=treatmentQuote(s,priority,q.max,now);
  if(q.eligible)rows.push({group:'HOSPITAL',kind:'HEAL_GROUP',target:'HOSPITAL',action:{type:'HEAL_GROUP',priority,amount:q.requested},cost:q.cost,durationMs:q.effectiveMs,maxAmount:q.requested,toLevel:null});
 }
 for(const [id,h] of Object.entries(s.heroes)){const n=Number(id);if(h.unlocked&&h.level<100&&h.level<heroLevelCap(s,n)){const q=heroUpgradeCost(n,h.level);offer({type:'UPGRADE_HERO',hero:n},'HERO',id,{cost:cost(0,0,q.gold),durationMs:q.durationMs},1,h.level+1);}}
 for(const [id,w] of Object.entries(s.weapons)){const n=Number(id);if(w.owned&&w.level<100&&w.level<gearLevelCap(s)){const q=weaponUpgradeCost(n,w.level);offer({type:'UPGRADE_WEAPON',weapon:n},'WEAPON',id,{cost:cost(0,q.iron,q.gold),durationMs:q.durationMs},1,w.level+1);}}
 return {groups:DEVELOPMENT_GROUPS.map(group=>({group,choices:rows.filter(r=>r.group===group)})),maxOrders:DEVELOPMENT_GROUPS.length};
}
/** Read-only council projections. All settlement is performed on disposable copies.
 * No automatic collection, spending, grants or changes to player state. */
export function administrationView(state:State,now:number){
 const base=structuredClone(state);advance(base,now);const time=base.production.atMs;
 const m=modifiers(base,time).totals;
 const production=KEYS.map((resource,i)=>{
  const building=(['FARM_1','MINE_1','GOLD_1'] as const)[i],level=base.buildings[building];
  const bonus=m[(['WHEAT','IRON','GOLD'] as const)[i]],rate=(i===2?150:300)*level*(100+bonus);
  const capacity=storageCapacity(base,level,building),pending=base.production.pending[resource];
  const fullInMs=Math.max(0,Math.ceil(((capacity-pending)*360000000-base.production.remainder[resource])/rate));
  return {resource,building,level,balance:base.resources[resource],pending,capacity,bonus,perHour:rate/100,fullInMs};
 });
 const forecasts=[1,6,24].map(hours=>{const future=structuredClone(base);advance(future,time+hours*3600000);return {hours,atMs:future.production.atMs,balance:future.resources,pending:future.production.pending,completed:base.jobs.filter(j=>j.endsAtMs<=future.production.atMs).length};});
 const buildingJob=base.jobs.find(j=>j.kind==='BUILD'||j.kind==='HAZM'||j.kind==='FORTIFICATION'||j.kind==='FORTIFICATION_REPAIR');
 const buildings=(Object.keys(BUILDINGS) as Building[]).map(building=>{
  const level=base.buildings[building],running=buildingJob?.target===building?buildingJob:null;
  if(level>=30)return {building,level,nextLevel:null,running,ready:false,blockers:['LEVEL_LIMIT']};
  const q=quote(building,level),req=prerequisites(building,level+1),blockers:string[]=[];
  for(const [key,required] of Object.entries(req.buildings))if(base.buildings[key as Building]<required)blockers.push('BUILDING_REQUIREMENT:'+key+':'+required);
  if(base.research.CONSTRUCTION<req.research)blockers.push('RESEARCH_REQUIREMENTS');
  if(base.inventory.DEVELOPMENT_MEDAL<req.medals)blockers.push('MEDAL_REQUIRED');
  if(buildingJob)blockers.push('QUEUE_BUSY');
  const deficit=zero(),afterCollection=zero();for(const k of KEYS){deficit[k]=Math.max(0,q.cost[k]-base.resources[k]);afterCollection[k]=Math.max(0,deficit[k]-base.production.pending[k]);}
  if(KEYS.some(k=>deficit[k]>0))blockers.push('INSUFFICIENT_RESOURCES');
  const durationMs=Math.max(1000,Math.ceil(q.durationMs*100/speed(base,'BUILD',building,time)/1000)*1000);
  const requirementsStatus=Object.entries(req.buildings).map(([key,required])=>({building:key,required,current:base.buildings[key as Building],met:base.buildings[key as Building]>=required}));
  const unlocks=(Object.keys(BUILDINGS) as Building[]).filter(key=>key!==building&&base.buildings[key]<30).flatMap(key=>{
   const needed=prerequisites(key,base.buildings[key]+1).buildings[building];
   return needed===level+1?[{building:key,nextLevel:base.buildings[key]+1}]:[];
  });
  // Compare only the immediate level's permanent building effects, without spending or changing saved state.
  const effects:{key:string;current:number;next:number}[]=[{key:'POWER',current:level*level*50,next:(level+1)*(level+1)*50}];
  const prod=production.find(p=>p.building===building);
  if(prod){effects.push({key:'PRODUCTION',current:prod.perHour,next:prod.perHour*(level+1)/level},{key:'STORAGE',current:prod.capacity,next:storageCapacity(base,level+1,building)});}
  if(building==='ROYAL_CAMP'){const future={...base,buildings:{...base.buildings,ROYAL_CAMP:level+1}};effects.push({key:'CAMP',current:camp(base,time).capacity,next:camp(future,time).capacity});}
  if(building==='HOSPITAL')effects.push({key:'HEAL_BATCH',current:level*500,next:(level+1)*500});
  if(['BARRACKS_1','BARRACKS_2','ARCHERY_RANGE'].includes(building)){const t=building==='BARRACKS_1'?'INFANTRY':building==='BARRACKS_2'?'CAVALRY':'ARCHER';const future={...base,buildings:{...base.buildings,[building]:level+1}};effects.push({key:'TROOP_TIER',current:Array.from({length:10},(_,i)=>i+1).filter(i=>troopTierView(base,t,i).unlocked).length,next:Array.from({length:10},(_,i)=>i+1).filter(i=>troopTierView(future,t,i).unlocked).length});}
  if(building==='CASTLE')effects.push({key:'BUILDING_CAP',current:level,next:level+1});
  return {building,level,nextLevel:level+1,cost:q.cost,requirements:req,requirementsStatus,unlocks,effects,deficit,afterCollection,durationMs,running,ready:blockers.length===0,blockers};
 });
 const development=developmentChoices(base,time),roadmap=castleRoadmap(base,researchQuote);
 const available=development.groups.flatMap(g=>g.choices).map(r=>JSON.stringify(r.action));
 const roadmapSteps=roadmap.steps.map(step=>({...step,readyNow:step.status==='REQUIRED'&&step.from===(step.kind==='BUILD'?base.buildings[step.target as Building]:base.research.CONSTRUCTION)&&available.includes(JSON.stringify(step.action))}));
 return {asOfMs:time,production,forecasts,buildings,castleRoadmap:{...roadmap,steps:roadmapSteps},development,activeJobs:base.jobs.length,constructionEndsAtMs:buildingJob?.endsAtMs??0};
}
