import {dutyBusy} from './landContests';
// Abstract fictional encounters; all outcomes are deterministic and server-authoritative.
import type {State,Resources} from './engine';
import {validKingdom} from './kingdoms';
import {distance,type Point} from './world';
import {wildAnchorAt,wildTier,WILD_GRACE_MS,WILD_LIMIT,WILD_RANGE} from './wildlifeMap';
import {formationSummary,getFormation,formationCapacity} from './formations';
import {heroStats,troopStats} from './strategy';
import {adventureState} from './adventures';
import {trials} from './trials';
import {frontier} from './frontier';
import type {Troop} from './catalog';
import {validId} from './alliance';
const fail=(why:string):never=>{throw Error('WILD_'+why);};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const map=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>map(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const op=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(x)&&!/^__.*__$/.test(x);
const sum=(u:Record<string,number>)=>Object.values(u).reduce((a,b)=>a+b,0);
function unitPower(u:Record<string,number>){return Object.entries(u).reduce((a,[k,n])=>{const [t,l]=k.split(':');return a+troopStats(t as Troop,Number(l)).power*n;},0);}
export type WildLease={revision:number;owner:string|null;operation:string|null;readyAtMs:number;expiresAtMs:number;respawnAtMs:number;autoVersion?:1};
export type WildTrip=Point & {id:string;realm:string;slot:number;hero:number;units:Record<string,number>;score:number;heroPower:number;level:number;startedAtMs:number;readyAtMs:number;expiresAtMs:number;spawnRevision:number;autoVersion?:1};
export type WildResult=Point & {id:string;realm:string;level:number;atMs:number;status:'COMPLETE'|'CANCELLED'|'EXPIRED';reward?:Resources;overflow?:Resources};
export type WildState={day:number;attempts:number;completed:number;active?:WildTrip;history:WildResult[]};
export const emptyLease=():WildLease=>({revision:0,owner:null,operation:null,readyAtMs:0,expiresAtMs:0,respawnAtMs:0});
export function checkWildLease(raw:unknown,p:Point):WildLease{
 if(!wildTier(p))return fail('INTEGRITY');if(raw===undefined)return emptyLease();const l=raw as WildLease;
 if(!exact(l,['revision','owner','operation','readyAtMs','expiresAtMs','respawnAtMs',...(l?.autoVersion===1?['autoVersion']:[])])||![l.revision,l.readyAtMs,l.expiresAtMs,l.respawnAtMs].every(v=>int(v))||
 (l.owner===null?l.autoVersion!==undefined||l.operation!==null||l.readyAtMs!==0||l.expiresAtMs!==0:!validId(l.owner)||!op(l.operation)||l.readyAtMs===0||l.expiresAtMs!==l.readyAtMs+WILD_GRACE_MS||l.respawnAtMs!==0)||l.revision===0&&(l.owner!==null||l.respawnAtMs!==0))return fail('INTEGRITY');return l;
}
export function wildPhase(l:WildLease,now:number){return l.owner!==null&&(l.autoVersion===1||now<l.expiresAtMs)?'ENGAGED':now<l.respawnAtMs?'RESPAWNING':'AVAILABLE';}
export function wildView(p:Point,l:WildLease,now:number,owner:string){const a=wildAnchorAt(p.x,p.y)!;return {...a,revision:l.revision,phase:wildPhase(l,now),nextAtMs:wildPhase(l,now)==='ENGAGED'?(l.autoVersion===1?l.readyAtMs:l.expiresAtMs):wildPhase(l,now)==='RESPAWNING'?l.respawnAtMs:null,mine:l.owner===owner&&(l.autoVersion===1||now<l.expiresAtMs),automatic:l.autoVersion===1};}
export function wildlife(s:State,now=0):WildState{return s.wildlife??{day:Math.floor(now/86400000),attempts:0,completed:0,history:[]};}
export const wildlifeAway=(s:State)=>sum(s.wildlife?.active?.units??{});
export function wildlifeBusy(s:State,slot:number,hero:number){const a=s.wildlife?.active;return !!a&&(a.slot===slot||hero>0&&a.hero===hero);}
export function wildlifeQuote(s:State,p:Point,l:WildLease,now:number,slot:number,occupied:boolean){
 const d=wildTier(p);if(!d)return fail('INVALID_SITE');
 const a=wildlife(s,now),f=formationSummary(s,slot),h=heroStats(s,f.hero),heroPower=h?Math.floor((h.attack+h.defense+h.health/10)/5)+h.skill*5:0;
 const score=f.power+heroPower,blockers:string[]=[];
 if(occupied)blockers.push('WILD_SITE_OCCUPIED');
 if(wildPhase(l,now)!=='AVAILABLE')blockers.push('WILD_NOT_AVAILABLE');
 if(!s.home||distance(s.home,p)>WILD_RANGE)blockers.push('WILD_RANGE');
 if(s.buildings.CASTLE<d.castle)blockers.push('CASTLE_LEVEL_REQUIRED');
 if(a.active)blockers.push('WILD_ACTIVE');
 if(a.day===Math.floor(now/86400000)&&a.attempts>=WILD_LIMIT)blockers.push('WILD_DAILY_LIMIT');
 if(!f.ready||!f.hero||f.count<d.units||score<d.score)blockers.push('FORMATION_NOT_READY');
 if(adventureState(s).active.some(j=>j.slot===slot||j.hero===f.hero)||trials(s).active?.slot===slot||trials(s).active?.hero===f.hero||frontier(s).active?.slot===slot||frontier(s).active?.hero===f.hero||dutyBusy(s,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]<d.cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 const durationMs=d.workMs+Math.max(1,s.home?distance(s.home,p):WILD_RANGE)*20000;
 return {slot,hero:f.hero,score,heroPower,count:f.count,requiredScore:d.score,requiredUnits:d.units,cost:d.cost,reward:d.reward,durationMs,eligible:blockers.length===0,blockers};
}
export function launchWild(s:State,p:Point,l:WildLease,owner:string,id:string,slot:number,now:number,occupied:boolean,automatic=false){
 const q=wildlifeQuote(s,p,l,now,slot,occupied);if(!q.eligible)throw Error(q.blockers[0]);
 const f=getFormation(s,slot),units={...f.units},a=wildlife(s,now),day=Math.floor(now/86400000);
 for(const [k,n] of Object.entries(units))s.troops[k].available-=n;
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.cost[k];
 const active:WildTrip={...p,id,realm:s.home!.realm,slot,hero:f.hero,units,score:q.score,heroPower:q.heroPower,level:wildTier(p)!.level,startedAtMs:now,readyAtMs:now+q.durationMs,expiresAtMs:now+q.durationMs+WILD_GRACE_MS,spawnRevision:l.revision+1,...(automatic?{autoVersion:1 as const}:{})};
 s.wildlife={...a,day,attempts:(a.day===day?a.attempts:0)+1,active};
 const lease:WildLease={revision:active.spawnRevision,owner,operation:id,readyAtMs:active.readyAtMs,expiresAtMs:active.expiresAtMs,respawnAtMs:0,...(automatic?{autoVersion:1 as const}:{})};
 return {lease,active};
}
function release(s:State,status:WildResult['status'],now:number){
 const a=s.wildlife!,t=a.active!;for(const [key,n] of Object.entries(t.units))s.troops[key].available+=n;
 a.history=[...a.history,{x:t.x,y:t.y,realm:t.realm,id:t.id,level:t.level,atMs:now,status}].slice(-24);
 if(status==='COMPLETE')a.completed++;delete a.active;
}
export function expireWild(s:State,now:number){if(s.wildlife?.active&&s.wildlife.active.autoVersion!==1&&now>=s.wildlife.active.expiresAtMs){release(s,'EXPIRED',s.wildlife.active.expiresAtMs);return true;}return false;}
export function resolveWild(s:State,p:Point,l:WildLease,owner:string,jobId:string,now:number,cancel:boolean){
 const t=s.wildlife?.active;if(!t||t.id!==jobId||t.x!==p.x||t.y!==p.y||t.realm!==s.home?.realm)return fail('NO_ACTIVE');
 const owns=l.owner===owner&&l.operation===t.id&&l.revision===t.spawnRevision&&l.readyAtMs===t.readyAtMs&&l.expiresAtMs===t.expiresAtMs&&l.autoVersion===t.autoVersion;
 if(t.autoVersion===1){
  if(!owns)return fail('LEASE_INTEGRITY');
  if(cancel&&now>=t.readyAtMs)return fail('AUTO_READY');
  if(!cancel&&now<t.readyAtMs)return fail('NOT_READY');
  const at=cancel?now:t.readyAtMs,d=wildTier(p)!;
  release(s,cancel?'CANCELLED':'COMPLETE',at);
  return {lease:{...emptyLease(),revision:l.revision+1,respawnAtMs:at+(cancel?60000:d.respawnMs)},changed:true,reward:cancel?null:{...d.reward}};
 }
 if(!owns&&now<t.expiresAtMs)return fail('LEASE_INTEGRITY');
 if(!cancel&&now<t.readyAtMs)return fail('NOT_READY');
 if(cancel&&!owns){release(s,'EXPIRED',now);return {lease:l,changed:false,reward:null};}
 if(now>=t.expiresAtMs){release(s,'EXPIRED',now);return {lease:l,changed:false,reward:null};}
 const d=wildTier(p)!;
 release(s,cancel?'CANCELLED':'COMPLETE',now);
 return {lease:{...emptyLease(),revision:l.revision+1,respawnAtMs:cancel?now+60000:now+d.respawnMs},changed:true,reward:cancel?null:{...d.reward}};
}
// Record the credited resources and any discarded overflow, not just the catalogue promise.
export function recordWildReward(s:State,reward:Resources){
 const h=s.wildlife?.history.at(-1),d=h&&wildTier(h);if(!h||h.status!=='COMPLETE'||!d||h.reward||h.overflow)return fail('INTEGRITY');
 const overflow={...reward};for(const k of ['wheat','iron','gold'] as const){if(!int(reward[k],0,d.reward[k]))return fail('INTEGRITY');overflow[k]=d.reward[k]-reward[k];}
 h.reward={...reward};h.overflow=overflow;
}
function checkWildReward(h:WildResult){
 if(h.reward===undefined&&h.overflow===undefined)return true;
 const d=wildTier(h);if(!d||h.status!=='COMPLETE'||!exact(h.reward,['wheat','iron','gold'])||!exact(h.overflow,['wheat','iron','gold']))return false;
 return (['wheat','iron','gold'] as const).every(k=>int(h.reward![k],0,d.reward[k])&&int(h.overflow![k],0,d.reward[k])&&h.reward![k]+h.overflow![k]===d.reward[k]);
}
export function checkWildState(s:State){
 const a=s.wildlife;if(a===undefined)return;
 if(!map(a)||Object.keys(a).some(k=>!['day','attempts','completed','history','active'].includes(k))||!int(a.day)||!int(a.attempts,0,WILD_LIMIT)||!int(a.completed,0,Number.MAX_SAFE_INTEGER-1)||!Array.isArray(a.history)||a.history.length>24)return fail('INTEGRITY');
 let last=0;const ids=new Set<string>();
 for(const h of a.history){if(!exact(h,['id','realm','x','y','level','atMs','status',...(h?.reward!==undefined||h?.overflow!==undefined?['reward','overflow']:[])])||!op(h.id)||ids.has(h.id)||!validKingdom(h.realm)||wildTier(h)?.level!==h.level||!int(h.atMs,last)||!['COMPLETE','CANCELLED','EXPIRED'].includes(h.status)||!checkWildReward(h))return fail('INTEGRITY');ids.add(h.id);last=h.atMs;}
 if(a.completed<a.history.filter(h=>h.status==='COMPLETE').length)return fail('INTEGRITY');
 const t=a.active;if(!t)return;
 if(!exact(t,['id','realm','x','y','slot','hero','units','score','heroPower','level','startedAtMs','readyAtMs','expiresAtMs','spawnRevision',...(t.autoVersion===1?['autoVersion']:[])])||!s.home||t.realm!==s.home.realm||!op(t.id)||ids.has(t.id)||!int(t.slot,1,3)||!int(t.hero,1,10)||!s.heroes[String(t.hero)]?.unlocked||!map(t.units)||!Object.keys(t.units).length||Object.entries(t.units).some(([k,n])=>!/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)||!int(n,1,10000)||!s.troops[k])||!int(t.startedAtMs,last)||!int(t.heroPower,0,100000)||!int(t.score)||!int(t.spawnRevision,1)||a.attempts===0||a.day!==Math.floor(t.startedAtMs/86400000))return fail('INTEGRITY');
 const d=wildTier(t);if(!d||d.level!==t.level||s.buildings.CASTLE<d.castle||sum(t.units)<d.units||sum(t.units)>formationCapacity(s)||t.score!==unitPower(t.units)+t.heroPower||t.score<d.score||distance(s.home,t)>WILD_RANGE||t.readyAtMs!==t.startedAtMs+d.workMs+Math.max(1,distance(s.home,t))*20000||t.expiresAtMs!==t.readyAtMs+WILD_GRACE_MS||adventureState(s).active.some(j=>j.slot===t.slot||j.hero===t.hero)||trials(s).active?.slot===t.slot||trials(s).active?.hero===t.hero||frontier(s).active?.slot===t.slot||frontier(s).active?.hero===t.hero)return fail('INTEGRITY');
}
