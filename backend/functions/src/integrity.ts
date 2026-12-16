import {checkSeason} from './season';
import {BUILDINGS,ITEMS,RESEARCH,RULESET,TROOPS,has} from './catalog';
import type {State,Job} from './engine';
import {activeExpeditions,validCoord,REALM,caravanMode,caravanQuote,caravanCapacity,nodeById,CARAVANS} from './world';
import {siteById} from './adventures';

/** Fail closed on corrupt server snapshots. Never repair a balance by resetting a player.
 * This is a structural/accounting check, not a proof of legitimate provenance. */
export class IntegrityError extends Error {
 constructor(public readonly field:string){super('STATE_INTEGRITY_FAILED');}
}
const limit=1_000_000_000_000;
const integer=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const kinds=new Set<Job['kind']>(['HAZM','BUILD','TRAIN','PROMOTE','HEAL','HERO','WEAPON','RESEARCH','EXPLORE','ROYAL_JOURNEY','ACADEMY','CIVIC_DELIVERY','HERITAGE']);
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
 requireField(map(s.commander)&&integer(s.commander.level,1,100)&&integer(s.commander.xp)&&integer(s.commander.points),'commander');
 requireField(map(s.vip)&&integer(s.vip.points)&&integer(s.vip.activeUntilMs)&&integer(s.shieldUntilMs),'vip');
 if(s.activities!==undefined){requireField(map(s.activities)&&map(s.activities.counts),'activities');for(const [k,v] of Object.entries(s.activities.counts))requireField(integer(v),'activities.'+k);if(s.activities.season!==undefined){try{checkSeason(s.activities.season);}catch{throw new IntegrityError('activities.season');}}}
 requireField(Array.isArray(s.jobs)&&Array.isArray(s.completionLog),'jobs');
 const ids=new Set<string>();
 for(const j of s.jobs){requireField(map(j)&&typeof j.id==='string'&&j.id.length>0&&!ids.has(j.id)&&kinds.has(j.kind)&&typeof j.target==='string'&&j.target.length>0&&integer(j.amount,1)&&integer(j.startsAtMs)&&integer(j.endsAtMs,j.startsAtMs),'job');ids.add(j.id);amounts(j.cost,limit,'job.cost');if(['TRAIN','PROMOTE','HEAL'].includes(j.kind))requireField(troopKey(j.target),'job.troop');if(j.kind==='PROMOTE')requireField(typeof j.source==='string'&&troopKey(j.source),'job.source');}
 const completed=new Set<string>();for(const j of s.completionLog){requireField(map(j)&&typeof j.id==='string'&&!ids.has(j.id)&&!completed.has(j.id)&&integer(j.atMs),'completionLog');completed.add(j.id);}
 if(s.home!==undefined)requireField(map(s.home)&&s.home.realm===REALM&&validCoord(s.home.x)&&validCoord(s.home.y),'home');
 if(s.expedition!==undefined)requireField(map(s.expedition),'expedition');
 if(s.extraExpeditions!==undefined)requireField(Array.isArray(s.extraExpeditions),'extraExpeditions');
 const expeditionIds=new Set<string>(),expeditionNodes=new Set<string>(),fleet=activeExpeditions(s);
 requireField(fleet.length<=caravanCapacity(s),'expedition.capacity');
 for(const e of fleet){
  requireField(map(e)&&typeof e.id==='string'&&!expeditionIds.has(e.id)&&typeof e.nodeId==='string'&&!expeditionNodes.has(e.nodeId)&&integer(e.amount,1)&&integer(e.startsAtMs)&&integer(e.arrivesAtMs,e.startsAtMs)&&integer(e.endsAtMs,e.arrivesAtMs)&&s.home,'expedition');
  const mode=e.mode===undefined?'SMALL':e.mode;requireField(caravanMode(mode),'expedition.mode');
  const quote=caravanQuote(s.home,e.nodeId,mode,s.buildings.CASTLE,s.heritage?.CARAVANSERAI??0);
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
   requireField((e.status==='CANCELLED'&&e.amount===0)||(e.status==='COMPLETE'&&integer(e.amount,0,n.amount*CARAVANS[mode].cargo)),'expedition.history.amount');
   historyIds.add(e.id);
  }
 }
 const journeyIds=new Set<string>();
 if(s.adventures!==undefined){
  requireField(map(s.adventures)&&Array.isArray(s.adventures.active)&&Array.isArray(s.adventures.completed)&&Array.isArray(s.adventures.mail),'adventures');
  const sites=new Set<string>(),slots=new Set<number>(),heroes=new Set<number>();
  for(const j of s.adventures.active){
   requireField(map(j)&&typeof j.id==='string'&&!journeyIds.has(j.id)&&!!siteById(j.site)&&!sites.has(j.site)&&integer(j.slot,1,3)&&!slots.has(j.slot)&&integer(j.hero,1,10)&&!heroes.has(j.hero)&&map(j.units)&&integer(j.score)&&integer(j.startsAtMs)&&integer(j.endsAtMs,j.startsAtMs),'journey');
   for(const [key,n] of Object.entries(j.units))requireField(troopKey(key)&&integer(n,1),'journey.units');
   requireField(s.jobs.some(x=>x.kind==='ROYAL_JOURNEY'&&x.id===j.id&&x.target===j.site&&x.endsAtMs===j.endsAtMs),'journey.job');
   journeyIds.add(j.id);sites.add(j.site);slots.add(j.slot);heroes.add(j.hero);
  }
 }
 for(const j of s.jobs)if(j.kind==='ROYAL_JOURNEY')requireField(journeyIds.has(j.id),'job.journey');
 return s;
}
/** Exact own-key matching; delimiter-joined keys can collide with comma-bearing keys. */
export function exactFields(raw:unknown,keys:readonly string[]):raw is Record<string,unknown>{return map(raw)&&Object.keys(raw).length===keys.length&&keys.every(k=>Object.hasOwn(raw,k));}
export function validReceipt(raw:Record<string,unknown>,currentRevision:number){return integer(raw.expectedRevision)&&integer(raw.acceptedRevision)&&raw.acceptedRevision===raw.expectedRevision+1&&raw.acceptedRevision<=currentRevision;}
