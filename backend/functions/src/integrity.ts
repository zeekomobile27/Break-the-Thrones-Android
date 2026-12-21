import {validWorkHistory} from './workOrders';
import {checkModernizationJob} from './modernization';
import {checkTreatmentJob} from './hospital';
import {checkStandingGarrison} from './garrison';
import {checkDoctrineState} from './combatDoctrine';
import {checkSupportState} from './reinforcements';
import {checkRallyState} from './rallies';
import {checkCityState} from './cityMarch';
import {checkSiegeDuty} from './palaceSiege';
import {checkDuty} from './landContests';
import {checkWildState} from './wildlife';
import {validKingdom,checkResidence} from './kingdoms';
import {checkExchange} from './exchange';
import {checkFrontier} from './frontier';
import {checkLogistics,validRouteProfile,cargoBonus} from './logistics';
import {checkCharterActive,charterHonors} from './allianceCharters';
import {checkOccasions} from './occasions';
import {checkCivic} from './civic';
import {checkProvincePlayer} from './provinces';
import {checkDaily} from './daily';
import {checkTrials} from './trials';
import {checkSeason} from './season';
import {BUILDINGS,ITEMS,RESEARCH,RULESET,TROOPS,has} from './catalog';
import type {State,Job} from './engine';
import {activeExpeditions,validCoord,REALM,caravanMode,caravanQuote,caravanCapacity,nodeById,CARAVANS} from './world';
import {siteById,journeyLimit} from './adventures';
import {formationCapacity} from './formations';

/** Fail closed on corrupt server snapshots. Never repair a balance by resetting a player.
 * This is a structural/accounting check, not a proof of legitimate provenance. */
export class IntegrityError extends Error {
 constructor(public readonly field:string){super('STATE_INTEGRITY_FAILED');}
}
const limit=1_000_000_000_000;
const integer=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const kinds=new Set<Job['kind']>(['FORTIFICATION_REPAIR','FORTIFICATION','HAZM','BUILD','TRAIN','PROMOTE','HEAL','HEAL_GROUP','HERO','WEAPON','RESEARCH','EXPLORE','ROYAL_JOURNEY','ACADEMY','CIVIC_DELIVERY','HERITAGE','BANNER_TRIAL','LOGISTICS','FRONTIER']);
function requireField(ok:unknown,field:string):asserts ok {if(!ok)throw new IntegrityError(field);}
function amounts(v:unknown,max:number,field:string){requireField(map(v),field);for(const key of ['wheat','iron','gold'])requireField(integer(v[key],0,max),field+'.'+key);}
function troopKey(v:string){const [kind,tier,...rest]=v.split(':');return !rest.length&&has(TROOPS,kind)&&/^(?:[1-9]|10)$/.test(tier??'');}
export function assertPlayerIntegrity(s:State):State {
 requireField(map(s)&&s.schemaVersion===2&&s.ruleset===RULESET,'schema');
 requireField(integer(s.revision,0,Number.MAX_SAFE_INTEGER-1),'revision');
 amounts(s.resources,limit,'resources');
 requireField(map(s.production)&&integer(s.production.atMs),'production.atMs');
 amounts(s.production.pending,limit,'production.pending');amounts(s.production.remainder,359999999,'production.remainder');
 requireField(map(s.buildings),'buildings');
 for(const k of Object.keys(BUILDINGS))requireField(integer(s.buildings[k as keyof typeof BUILDINGS],1,30),'buildings.'+k);
 requireField(Object.keys(s.buildings).length===Object.keys(BUILDINGS).length,'buildings.keys');
 if(s.hazm!==undefined){requireField(map(s.hazm),'hazm');for(const [k,v] of Object.entries(s.hazm))requireField(has(BUILDINGS,k)&&integer(v,0,10)&&(v===0||s.buildings[k]===30),'hazm.'+k);}
 requireField(map(s.research),'research');for(const k of RESEARCH)requireField(integer(s.research[k],0,20),'research.'+k);
 requireField(Object.keys(s.research).length===RESEARCH.length,'research.keys');
 requireField(map(s.inventory),'inventory');for(const k of Object.keys(ITEMS))requireField(integer(s.inventory[k as keyof typeof ITEMS]),'inventory.'+k);
 requireField(map(s.troops),'troops');for(const [k,v] of Object.entries(s.troops))requireField(troopKey(k)&&map(v)&&integer(v.available)&&integer(v.wounded)&&Number.isSafeInteger(v.available+v.wounded),'troops.'+k);
 requireField(map(s.heroes)&&map(s.weapons),'characters');
 for(let i=1;i<=10;i++){const h=s.heroes[String(i)];requireField(map(h)&&integer(h.level,1,100)&&integer(h.stars,0,6)&&integer(h.shards)&&integer(h.xp)&&integer(h.skill)&&typeof h.unlocked==='boolean','heroes.'+i);}
 for(let i=1;i<=4;i++){const w=s.weapons[String(i)];requireField(map(w)&&integer(w.level,1,100)&&typeof w.owned==='boolean'&&(w.refine===undefined||integer(w.refine,0,10)),'weapons.'+i);}
 requireField(integer(s.equippedHero,0,10)&&integer(s.equippedWeapon,0,4),'equipment.active');
 requireField(s.equippedHero===0||s.heroes[String(s.equippedHero)].unlocked,'equipment.hero');
 requireField(s.equippedWeapon===0||s.weapons[String(s.equippedWeapon)].owned,'equipment.weapon');
 // A legacy active hero may not yet have a loadout entry. It still owns its equipped item.
 const equipped=new Set<number>();
 if(s.equippedWeapon)equipped.add(s.equippedWeapon);
 if(s.heroLoadouts!==undefined){
  requireField(map(s.heroLoadouts),'equipment.loadouts');
  for(const [id,item] of Object.entries(s.heroLoadouts)){
   requireField(/^(?:[1-9]|10)$/.test(id)&&s.heroes[id].unlocked&&integer(item,0,4)&&(item===0||s.weapons[String(item)].owned),'equipment.loadout');
   if(Number(id)===s.equippedHero){requireField(item===s.equippedWeapon,'equipment.activeLoadout');continue;}
   if(item){requireField(!equipped.has(item),'equipment.duplicate');equipped.add(item);}
  }
 }
 requireField(map(s.commander)&&integer(s.commander.level,1,100)&&integer(s.commander.xp)&&integer(s.commander.points),'commander');
 requireField(map(s.vip)&&integer(s.vip.points)&&integer(s.vip.activeUntilMs)&&integer(s.shieldUntilMs),'vip');
 if(s.activities!==undefined){requireField(map(s.activities)&&map(s.activities.counts),'activities');for(const [k,v] of Object.entries(s.activities.counts))requireField(integer(v),'activities.'+k);if(s.activities.season!==undefined){try{checkSeason(s.activities.season);}catch{throw new IntegrityError('activities.season');}}}
 if(s.formations!==undefined){
  requireField(map(s.formations),'formations');
  for(const [slot,f] of Object.entries(s.formations)){
   requireField(/^[1-3]$/.test(slot)&&map(f)&&integer(f.hero,0,10)&&(f.hero===0||s.heroes[String(f.hero)].unlocked)&&map(f.units),'formation');
   let count=0;for(const [k,n] of Object.entries(f.units)){requireField(troopKey(k)&&!k.startsWith('SIEGE:')&&integer(n,1,10000),'formation.unit');count+=n;}
   // Presets may exceed today's available forces while an army is away; never erase them.
   requireField(count<=formationCapacity(s),'formation.capacity');
  }
 }
 requireField(Array.isArray(s.jobs)&&Array.isArray(s.completionLog),'jobs');
 const ids=new Set<string>();
 for(const j of s.jobs){requireField(map(j)&&typeof j.id==='string'&&j.id.length>0&&!ids.has(j.id)&&kinds.has(j.kind)&&typeof j.target==='string'&&j.target.length>0&&integer(j.amount,1)&&integer(j.startsAtMs)&&integer(j.endsAtMs,j.startsAtMs),'job');ids.add(j.id);amounts(j.cost,limit,'job.cost');if(['TRAIN','PROMOTE','HEAL'].includes(j.kind))requireField(troopKey(j.target),'job.troop');if(j.kind==='PROMOTE'&&!Object.hasOwn(j,'promotionSources'))requireField(typeof j.source==='string'&&troopKey(j.source),'job.source');}
 const militaryQueues=new Set<string>();
 for(const j of s.jobs){
  try{checkTreatmentJob(s,j);}catch{throw new IntegrityError('hospital.treatment');}
  try{checkModernizationJob(s,j);}catch{throw new IntegrityError('military.promotion.manifest');}
  if(j.kind==='HEAL_GROUP'){requireField(!militaryQueues.has('HEAL'),'military.queue');militaryQueues.add('HEAL');}
  else if(j.kind==='TRAIN'||j.kind==='PROMOTE'||j.kind==='HEAL'){
   requireField(integer(j.amount,1,10000),'military.job.amount');
   const [type,tier]=j.target.split(':');
   if(j.kind==='PROMOTE'&&!Object.hasOwn(j,'promotionSources')){
    const [from,level]=j.source!.split(':');
    requireField(type===from&&Number(level)<Number(tier)&&type!=='SIEGE','military.promotion.source');
   }
   const queue=j.kind==='HEAL'?'HEAL':'TRAIN:'+type;
   requireField(!militaryQueues.has(queue),'military.queue');militaryQueues.add(queue);
  }else if(j.kind==='HERO'||j.kind==='WEAPON'){
   const valid=j.kind==='HERO'?/^(?:[1-9]|10)$/.test(j.target)&&s.heroes[j.target].unlocked:/^[1-4]$/.test(j.target)&&s.weapons[j.target].owned;
   const queue=j.kind+':'+j.target;requireField(valid&&j.amount===1&&!militaryQueues.has(queue),'character.job');militaryQueues.add(queue);
  }
 }
 const completed=new Set<string>();for(const j of s.completionLog){requireField(map(j)&&typeof j.id==='string'&&!ids.has(j.id)&&!completed.has(j.id)&&integer(j.atMs),'completionLog');completed.add(j.id);}
 requireField(validWorkHistory(s),'workHistory');
 checkResidence(s);
 if(s.home!==undefined)requireField(map(s.home)&&validKingdom(s.home.realm)&&validCoord(s.home.x)&&validCoord(s.home.y),'home');
 try{checkProvincePlayer(s);}catch{throw new IntegrityError('province');}
 try{checkExchange(s);}catch{throw new IntegrityError('exchange');}
 try{checkLogistics(s);}catch{throw new IntegrityError('logistics');}
 if(s.expedition!==undefined)requireField(map(s.expedition),'expedition');
 if(s.extraExpeditions!==undefined)requireField(Array.isArray(s.extraExpeditions),'extraExpeditions');
 const expeditionIds=new Set<string>(),expeditionNodes=new Set<string>(),fleet=activeExpeditions(s);
 requireField(fleet.length<=caravanCapacity(s),'expedition.capacity');
 for(const e of fleet){
  requireField(map(e)&&typeof e.id==='string'&&!expeditionIds.has(e.id)&&typeof e.nodeId==='string'&&!expeditionNodes.has(e.nodeId)&&integer(e.amount,1)&&integer(e.startsAtMs)&&integer(e.arrivesAtMs,e.startsAtMs)&&integer(e.endsAtMs,e.arrivesAtMs)&&s.home,'expedition');
  const mode=e.mode===undefined?'SMALL':e.mode;requireField(caravanMode(mode),'expedition.mode');
  requireField(e.profile===undefined||validRouteProfile(s,e.profile,e.x,e.y),'expedition.profile');
  const quote=caravanQuote(s.home,e.nodeId,mode,s.buildings.CASTLE,s.heritage?.CARAVANSERAI??0,e.profile);
  requireField(quote&&quote.unlocked&&e.x===quote.node.x&&e.y===quote.node.y&&e.resource===quote.node.resource&&e.amount===quote.amount,'expedition.cargo');
  const arrival=e.startsAtMs+quote.travelMs,gather=arrival+quote.gatherMs,end=e.startsAtMs+quote.roundTripMs;
  requireField(integer(end)&&e.arrivesAtMs===arrival&&e.endsAtMs===end&&(e.gatherEndsAtMs===gather||(e.gatherEndsAtMs===undefined&&mode==='SMALL')),'expedition.timeline');
  const j=s.jobs.find(j=>j.kind==='EXPLORE'&&j.id===e.id);
  requireField(j&&j.target===e.nodeId&&j.amount===1&&j.startsAtMs===e.startsAtMs&&j.endsAtMs===end&&['wheat','iron','gold'].every(k=>j.cost[k as keyof typeof j.cost]===quote.cost[k as keyof typeof quote.cost]),'expedition.job');
  expeditionIds.add(e.id);expeditionNodes.add(e.nodeId);
 }
 for(const j of s.jobs)if(j.kind==='EXPLORE')requireField(expeditionIds.has(j.id),'job.expedition');
 if(s.expeditionHistory!==undefined){
  requireField(Array.isArray(s.expeditionHistory)&&s.expeditionHistory.length<=24,'expedition.history');
  const historyIds=new Set<string>();
  for(const e of s.expeditionHistory){
   requireField(map(e)&&typeof e.id==='string'&&e.id.length>0&&!historyIds.has(e.id)&&!expeditionIds.has(e.id)&&integer(e.atMs),'expedition.history.entry');
   const mode=e.mode===undefined?'SMALL':e.mode;requireField(caravanMode(mode),'expedition.history.mode');
   const n=nodeById(e.nodeId);requireField(n&&e.x===n.x&&e.y===n.y&&e.resource===n.resource,'expedition.history.site');
   // Credited cargo may be smaller than planned at the global balance ceiling.
   requireField(e.profile===undefined||validRouteProfile(s,e.profile,e.x,e.y,s.kingdom?.lastRelocateAtMs!==null&&s.kingdom?.lastRelocateAtMs!==undefined&&e.atMs<=s.kingdom.lastRelocateAtMs),'expedition.history.profile');
   requireField((e.status==='CANCELLED'&&e.amount===0)||(e.status==='COMPLETE'&&integer(e.amount,0,Math.floor(n.amount*CARAVANS[mode].cargo*(100+(e.profile?cargoBonus(e.profile):0))/100))),'expedition.history.amount');
   historyIds.add(e.id);
  }
 }
 const journeyIds=new Set<string>();
 if(s.adventures!==undefined){
  requireField(map(s.adventures)&&Array.isArray(s.adventures.active)&&Array.isArray(s.adventures.completed)&&Array.isArray(s.adventures.mail),'adventures');
  requireField(s.adventures.active.length<=journeyLimit(s),'journey.capacity');
  const completedSites=new Set<string>(),letters=new Set<string>();
  for(const id of s.adventures.completed){requireField(typeof id==='string'&&!!siteById(id)&&!completedSites.has(id),'journey.completed');completedSites.add(id);}
  for(const m of s.adventures.mail){
   requireField(map(m)&&typeof m.site==='string'&&m.id===m.site&&completedSites.has(m.site)&&!letters.has(m.site)&&integer(m.atMs)&&integer(m.score)&&typeof m.claimed==='boolean','journey.mail');
   const site=siteById(m.site)!;
   const r=m.reward;
   requireField(map(r)&&map(r.resources)&&map(r.items)&&r.hero===site.reward.hero&&r.shards===site.reward.shards,'journey.mail.reward');
   for(const k of ['wheat','iron','gold'] as const)requireField(r.resources[k]===site.reward.resources[k],'journey.mail.resources');
   const expected=Object.entries(site.reward.items);requireField(Object.keys(r.items).length===expected.length&&expected.every(([key,n])=>r.items[key as keyof typeof r.items]===n),'journey.mail.items');
   requireField(m.score>=site.score,'journey.mail.score');letters.add(m.site);
  }
  requireField(letters.size===completedSites.size,'journey.mail.missing');
  const sites=new Set<string>(),slots=new Set<number>(),heroes=new Set<number>();
  for(const j of s.adventures.active){
   requireField(map(j)&&typeof j.id==='string'&&!journeyIds.has(j.id)&&!!siteById(j.site)&&!sites.has(j.site)&&integer(j.slot,1,3)&&!slots.has(j.slot)&&integer(j.hero,1,10)&&!heroes.has(j.hero)&&map(j.units)&&integer(j.score)&&integer(j.startsAtMs)&&integer(j.endsAtMs,j.startsAtMs),'journey');
   const site=siteById(j.site)!;
   requireField(!completedSites.has(j.site)&&s.heroes[String(j.hero)].unlocked&&s.buildings.CASTLE>=site.castle&&j.score>=site.score&&j.endsAtMs===j.startsAtMs+site.durationMs,'journey.terms');
   let count=0;for(const [key,n] of Object.entries(j.units)){requireField(troopKey(key)&&!key.startsWith('SIEGE:')&&integer(n,1,10000),'journey.units');count+=n;}
   requireField(count>=site.units&&count<=formationCapacity(s),'journey.units.count');
   requireField(s.jobs.some(x=>x.kind==='ROYAL_JOURNEY'&&x.id===j.id&&x.target===j.site&&x.startsAtMs===j.startsAtMs&&x.endsAtMs===j.endsAtMs&&x.amount===1&&x.cost.wheat===0&&x.cost.iron===0&&x.cost.gold===0),'journey.job');
   journeyIds.add(j.id);sites.add(j.site);slots.add(j.slot);heroes.add(j.hero);
  }
 }
 for(const j of s.jobs)if(j.kind==='ROYAL_JOURNEY')requireField(journeyIds.has(j.id),'job.journey');
 try{checkCivic(s);}catch{throw new IntegrityError('civic');}
 try{checkTrials(s);}catch{throw new IntegrityError('trials');}
 if(s.palacePrizes!==undefined)requireField(map(s.palacePrizes)&&Object.keys(s.palacePrizes).length<=5200&&Object.entries(s.palacePrizes).every(([k,v])=>/^(0|[1-9][0-9]*)$/.test(k)&&Number.isSafeInteger(Number(k))&&integer(v,1,15)),'palacePrizes');
 if(s.regionalSeatHonors!==undefined)requireField(integer(s.regionalSeatHonors,0,24),'regionalSeatHonors');
 try{checkRallyState(s);}catch{throw new IntegrityError('rallyDuty');}
 try{checkDoctrineState(s);}catch{throw new IntegrityError('combatDoctrine');}
 try{checkStandingGarrison(s);}catch{throw new IntegrityError('standingGarrison');}
 try{checkCityState(s);}catch{throw new IntegrityError('cityMarch');}
 try{checkSupportState(s);}catch{throw new IntegrityError('supportDuty');}
 try{checkSiegeDuty(s);}catch{throw new IntegrityError('palaceDuty');}
 try{checkDuty(s);}catch{throw new IntegrityError('landDuty');}
 try{checkWildState(s);}catch{throw new IntegrityError('wildlife');}
 try{checkFrontier(s);}catch{throw new IntegrityError('frontier');}
 try{checkCharterActive(s.activities);charterHonors(s.activities);}catch{throw new IntegrityError('activities.allianceCharter');}
 try{checkOccasions(s.activities);}catch{throw new IntegrityError('activities.occasions');}
 try{checkDaily(s.activities?.daily,s.activities?.counts);}catch{throw new IntegrityError('activities.daily');}
 return s;
}
/** Exact own-key matching; delimiter-joined keys can collide with comma-bearing keys. */
export function exactFields(raw:unknown,keys:readonly string[]):raw is Record<string,unknown>{return map(raw)&&Object.keys(raw).length===keys.length&&keys.every(k=>Object.hasOwn(raw,k));}
export function validReceipt(raw:Record<string,unknown>,currentRevision:number){return integer(raw.expectedRevision)&&integer(raw.acceptedRevision)&&raw.acceptedRevision===raw.expectedRevision+1&&raw.acceptedRevision<=currentRevision;}
