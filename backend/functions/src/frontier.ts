import {dutyBusy} from './landContests';
import {wildlifeBusy} from './wildlife';
// Original fictional regional commissions. Fixed game points, no random or paid entry.
import type {State,Job,Resources} from './engine';
import type {Gift} from './civic';
import {getFormation,formationSummary,formationCapacity} from './formations';
import {adventureState} from './adventures';
import {trials} from './trials';
import {troopStats,heroStats} from './strategy';
import type {Troop} from './catalog';
import {realmLevelForState} from './realm';
import {regionAt,validRegion,routeRange,homeLevel,routeProfile,travelReduction,validRouteProfile,type RouteProfile} from './logistics';
import {nodes,distance,expeditionQuote,nodeById,type ResourceNode} from './world';
const keys=['wheat','iron','gold'] as const;
const res=(wheat:number,iron:number,gold:number):Resources=>({wheat,iron,gold});
const stage=(castle:number,realm:number,units:number,score:number,minutes:number,cost:Resources,reward:Gift,community:Gift)=>({castle,realm,units,score,workMs:minutes*60000,cost,reward,community});
export const FRONTIER_STAGES=[
 stage(3,1,25,200,3,res(150,80,0),{resources:res(350,220,150),items:{HERO_XP_BOOK:1}},{resources:res(200,100,100),items:{SPEED_5M:1}}),
 stage(8,5,100,700,10,res(800,450,100),{resources:res(1700,1000,650),items:{FORGE_MATERIAL:2}},{resources:res(1000,600,350),items:{SPEED_TRAIN_15M:1}}),
 stage(15,12,300,2500,25,res(2700,1600,400),{resources:res(6000,3500,2000),items:{REFINE_MATERIAL:2,DEVELOPMENT_MEDAL:1}},{resources:res(3000,1800,1000),items:{DEVELOPMENT_MEDAL:1}})
] as const;
export const FRONTIER_TARGETS=[2,3,5] as const;
type Units=Record<string,number>;
type Score={unitPower:number;heroPower:number;score:number};
type Mission={id:string;region:number;tier:number;nodeId:string;x:number;y:number;slot:number;hero:number;units:Units;terms:Score;profile:RouteProfile;startsAtMs:number;arrivesAtMs:number;workEndsAtMs:number;endsAtMs:number};
type Result={id:string;region:number;tier:number;nodeId:string;score:number;atMs:number;status:'SUCCESS'|'RETRY'|'CANCELLED';wounded:number};
type Earned=Result & {claimed:boolean};
type Region={earned:Earned[];communityClaimed:number};
export type Frontier={regions:Record<string,Region>;active?:Mission;history:Result[];retryAtMs:number};
export const frontier=(s:State):Frontier=>s.frontier??{regions:{},history:[],retryAtMs:0};
const mut=(s:State)=>s.frontier??(s.frontier=frontier(s));
const emptyRegion=():Region=>({earned:[],communityClaimed:0});
export const frontierRegion=(s:State,region:number)=>frontier(s).regions[String(region)]??emptyRegion();
const mutableRegion=(s:State,region:number)=>mut(s).regions[String(region)]??(mut(s).regions[String(region)]=emptyRegion());
const sum=(u:Units)=>Object.values(u).reduce((n,v)=>n+v,0);
export const frontierAway=(s:State)=>sum(frontier(s).active?.units??{});
export const frontierBusy=(s:State,slot:number,hero:number)=>{const m=frontier(s).active;return !!m&&(m.slot===slot||(hero>0&&m.hero===hero));};
function scoreWith(units:Units,heroPower:number):Score{const unitPower=Object.entries(units).reduce((a,[k,n])=>{const [t,tier]=k.split(':');return a+troopStats(t as Troop,Number(tier)).power*n;},0);return {unitPower,heroPower,score:unitPower+heroPower};}
function terms(s:State,slot:number){const f=getFormation(s,slot),h=heroStats(s,f.hero);return scoreWith(f.units,h?Math.floor((h.attack+h.defense+h.health/10)/5)+h.skill*5:0);}
// Nearest existing resource-site landmark per region; no new castle collisions or geometry changes.
export function frontierSites(s:State):Map<number,ResourceNode>{
 const result=new Map<number,ResourceNode>(),home=s.home;if(!home)return result;
 const range=routeRange(homeLevel(s)),radius=Math.ceil(range/32),cx=Math.floor(home.x/32),cy=Math.floor(home.y/32);
 for(let y=Math.max(0,cy-radius);y<=Math.min(31,cy+radius);y++)for(let x=Math.max(0,cx-radius);x<=Math.min(31,cx+radius);x++)for(const n of nodes(x,y)){
  const d=distance(home,n);if(d>range)continue;const region=regionAt(n.x,n.y),old=result.get(region);
  if(!old||d<distance(home,old)||d===distance(home,old)&&n.id<old.id)result.set(region,n);
 }
 return result;
}
function timeQuote(s:State,n:ResourceNode,tier:number,p=routeProfile(s,n.x,n.y)){
 const q=s.home&&expeditionQuote(s.home,n.id,routeRange(p.homeLevel));if(!q)return null;
 const travelMs=Math.ceil(q.travelMs*(100-travelReduction(p))/100),workMs=FRONTIER_STAGES[tier-1].workMs;
 return {travelMs,workMs,durationMs:2*travelMs+workMs,profile:p};
}
function choices(s:State,region:number,tier:number,slot:number,now:number,n:ResourceNode|undefined){
 const d=FRONTIER_STAGES[tier-1],r=frontierRegion(s,region),a=frontier(s),f=formationSummary(s,slot),t=terms(s,slot),blockers:string[]=[];
 if(!s.home||!n)blockers.push('FRONTIER_UNREACHABLE');
 if(s.buildings.CASTLE<d.castle)blockers.push('CASTLE_LEVEL_REQUIRED');
 if(realmLevelForState(s)<d.realm)blockers.push('REALM_LEVEL_REQUIRED');
 if(r.earned.length>=tier)blockers.push('FRONTIER_COMPLETE');
 else if(r.earned.length!==tier-1||tier>1&&!r.earned[tier-2]?.claimed)blockers.push('FRONTIER_PREVIOUS_REQUIRED');
 if(a.active)blockers.push('FRONTIER_ACTIVE');
 if(now<a.retryAtMs)blockers.push('FRONTIER_COOLDOWN');
 if(!f.ready||!f.hero||f.count<d.units)blockers.push('FORMATION_NOT_READY');
 if(adventureState(s).active.some(j=>j.slot===slot||j.hero===f.hero)||trialBusyLocal(s,slot,f.hero)||wildlifeBusy(s,slot,f.hero)||dutyBusy(s,slot,f.hero))blockers.push('FORMATION_OR_HERO_AWAY');
 if(keys.some(k=>s.resources[k]<d.cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {slot,count:f.count,hero:f.hero,...t,expected:t.score>=d.score?'SUCCESS':'RETRY',eligible:blockers.length===0,blockers};
}
function trialBusyLocal(s:State,slot:number,hero:number){const a=trials(s).active;return !!a&&(a.slot===slot||a.hero===hero);}
export function frontierView(s:State,now:number){
 const a=frontier(s),sites=frontierSites(s);
 return {joined:!!s.home,active:a.active??null,history:a.history,retryAtMs:a.retryAtMs,totalCompleted:Object.values(a.regions).reduce((n,r)=>n+r.earned.length,0),totalClaimed:Object.values(a.regions).reduce((n,r)=>n+r.earned.filter(e=>e.claimed).length,0),
  regions:Array.from({length:16},(_,region)=>{const r=frontierRegion(s,region),n=sites.get(region);
   return {region,site:n??null,completed:r.earned.length,communityClaimed:r.communityClaimed,stages:FRONTIER_STAGES.map((d,i)=>({...d,tier:i+1,earned:r.earned[i]??null,route:n?timeQuote(s,n,i+1):null,formations:n?[1,2,3].map(slot=>choices(s,region,i+1,slot,now,n)):[]}))};
  })};
}
export function startFrontier(s:State,region:number,tier:number,slot:number,id:string,now:number):Job{
 const n=frontierSites(s).get(region),d=FRONTIER_STAGES[tier-1];if(!validRegion(region)||!d||!n)throw Error('FRONTIER_UNREACHABLE');
 const q=choices(s,region,tier,slot,now,n);if(!q.eligible)throw Error(q.blockers[0]);const route=timeQuote(s,n,tier)!;
 const f=getFormation(s,slot),score=terms(s,slot),units={...f.units};
 for(const [k,v] of Object.entries(units))s.troops[k].available-=v;
 for(const k of keys)s.resources[k]-=d.cost[k];
 const active:Mission={id,region,tier,nodeId:n.id,x:n.x,y:n.y,slot,hero:f.hero,units,terms:score,profile:route.profile,startsAtMs:now,arrivesAtMs:now+route.travelMs,workEndsAtMs:now+route.travelMs+route.workMs,endsAtMs:now+route.durationMs};
 mut(s).active=active;
 return {id,kind:'FRONTIER',target:String(region)+':'+tier,amount:1,startsAtMs:now,endsAtMs:active.endsAtMs,ruleset:s.ruleset,cost:{...d.cost}};
}
function release(s:State,a:Mission,percent:number){let wounded=0;for(const [k,n] of Object.entries(a.units)){const w=Math.floor(n*percent/100),stack=s.troops[k]??(s.troops[k]={available:0,wounded:0});stack.available+=n-w;stack.wounded+=w;wounded+=w;}return wounded;}
function record(s:State,a:Mission,atMs:number,status:Result['status'],wounded:number){const log:Result={id:a.id,region:a.region,tier:a.tier,nodeId:a.nodeId,score:a.terms.score,atMs,status,wounded};const v=mut(s);v.history=[...v.history,log].slice(-24);delete v.active;return log;}
export function finishFrontier(s:State,j:Job){
 const a=mut(s),m=a.active;if(!m||m.id!==j.id)throw Error('FRONTIER_INTEGRITY');
 const d=FRONTIER_STAGES[m.tier-1],r=frontierRegion(s,m.region);if(r.earned.length!==m.tier-1)throw Error('FRONTIER_INTEGRITY');
 const success=m.terms.score>=d.score,log=record(s,m,j.endsAtMs,success?'SUCCESS':'RETRY',release(s,m,success?5:15));
 if(success){mutableRegion(s,m.region).earned.push({...log,claimed:false});a.retryAtMs=0;}else a.retryAtMs=j.endsAtMs+300000;
 return success;
}
export function cancelFrontier(s:State,id:string,now:number){const a=mut(s),m=a.active;if(!m||m.id!==id||now>=m.endsAtMs)throw Error('FRONTIER_NOT_ACTIVE');record(s,m,now,'CANCELLED',release(s,m,0));a.retryAtMs=now+300000;}
export function frontierGift(s:State,region:number,tier:number){const r=frontierRegion(s,region),e=r.earned[tier-1];if(!e||e.claimed)throw Error('FRONTIER_REWARD_UNAVAILABLE');e.claimed=true;return structuredClone(FRONTIER_STAGES[tier-1].reward);}
export type FrontierPublic={region:number;tiers:[number,number,number];revision:number};
export type FrontierContext={public:FrontierPublic;reported:number};
export const emptyFrontierPublic=(region:number):FrontierPublic=>({region,tiers:[0,0,0],revision:0});
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function check(ok:unknown):asserts ok{if(!ok)throw Error('FRONTIER_INTEGRITY');}
export function checkFrontierPublic(raw:unknown,region:number):FrontierPublic{
 check(map(raw)&&Object.keys(raw).length===3&&raw.region===region&&validRegion(region)&&Array.isArray(raw.tiers)&&raw.tiers.length===3&&raw.tiers.every(n=>int(n,0,1e9))&&raw.tiers[0]>=raw.tiers[1]&&raw.tiers[1]>=raw.tiers[2]&&int(raw.revision,raw.tiers[0],raw.tiers.reduce((a,b)=>a+b,0)));
 return raw as FrontierPublic;
}
export function reportFrontier(p:FrontierPublic,prior:unknown,earned:number){
 p=structuredClone(checkFrontierPublic(p,p.region));check(int(earned,1,3));const reported=frontierMark(p,prior,earned);
 for(let i=reported;i<earned;i++)p.tiers[i]++;if(reported<earned)p.revision++;
 return {public:checkFrontierPublic(p,p.region),reported:earned,changed:reported<earned};
}
export function frontierMark(p:FrontierPublic,prior:unknown,earned:number){
 checkFrontierPublic(p,p.region);if(prior===undefined)return 0;
 check(map(prior)&&Object.keys(prior).length===1&&int(prior.achieved,1,earned)&&p.tiers.slice(0,prior.achieved).every(n=>n>0));
 return prior.achieved;
}
export function frontierCommunityGift(s:State,region:number,tier:number,ctx?:FrontierContext){
 const r=frontierRegion(s,region);
 if(s.sharedRealmPoints===undefined||!ctx||ctx.public.region!==region||ctx.reported<tier||r.earned.length<tier||r.communityClaimed!==tier-1||ctx.public.tiers[tier-1]<FRONTIER_TARGETS[tier-1])throw Error('FRONTIER_COMMUNITY_UNAVAILABLE');
 r.communityClaimed=tier;return structuredClone(FRONTIER_STAGES[tier-1].community);
}
function checkResult(r:Result){
 check(map(r)&&typeof r.id==='string'&&r.id.length>0&&r.id.length<=128&&validRegion(r.region)&&int(r.tier,1,3)&&int(r.score)&&int(r.atMs)&&int(r.wounded,0,1500)&&['SUCCESS','RETRY','CANCELLED'].includes(r.status));
 const n=nodeById(r.nodeId);check(n&&regionAt(n.x,n.y)===r.region);const d=FRONTIER_STAGES[r.tier-1];
 check(r.status==='SUCCESS'?r.score>=d.score&&r.wounded<=500:r.status==='RETRY'?r.score<d.score:r.wounded===0);
}
export function checkFrontier(s:State){
 const a=s.frontier,jobs=s.jobs.filter(j=>j.kind==='FRONTIER');if(a===undefined){check(jobs.length===0);return;}
 check(s.home&&map(a)&&map(a.regions)&&Array.isArray(a.history)&&a.history.length<=24&&int(a.retryAtMs));
 const ids=new Map<string,Earned>();let total=0;
 for(const [key,r] of Object.entries(a.regions)){
  check(validRegion(Number(key))&&String(Number(key))===key&&map(r)&&Array.isArray(r.earned)&&r.earned.length>=1&&r.earned.length<=3&&int(r.communityClaimed,0,r.earned.length));
  for(let i=0;i<r.earned.length;i++){const e=r.earned[i];checkResult(e);check(e.status==='SUCCESS'&&e.region===Number(key)&&e.tier===i+1&&typeof e.claimed==='boolean'&&!ids.has(e.id)&&(i===0||r.earned[i-1].claimed&&e.atMs>=r.earned[i-1].atMs));ids.set(e.id,e);total++;}
 }
 check(total<=(s.activities?.counts.explore??0));
 const historyIds=new Set<string>();let last=0;
 for(const r of a.history){checkResult(r);check(!historyIds.has(r.id)&&r.atMs>=last);historyIds.add(r.id);last=r.atMs;const e=ids.get(r.id);if(r.status==='SUCCESS')check(e&&e.region===r.region&&e.tier===r.tier&&e.nodeId===r.nodeId&&e.score===r.score&&e.atMs===r.atMs&&e.wounded===r.wounded);else check(!e);}
 if(!a.active){check(jobs.length===0);return;}
 const m=a.active,n=nodeById(m.nodeId);check(map(m)&&n&&validRegion(m.region)&&regionAt(n.x,n.y)===m.region&&m.x===n.x&&m.y===n.y&&int(m.tier,1,3)&&int(m.slot,1,3)&&int(m.hero,1,10)&&s.heroes[String(m.hero)].unlocked&&typeof m.id==='string'&&m.id.length>0&&!ids.has(m.id)&&!historyIds.has(m.id)&&map(m.units)&&map(m.terms)&&validRouteProfile(s,m.profile,n.x,n.y)&&int(m.startsAtMs)&&int(m.endsAtMs));
 const d=FRONTIER_STAGES[m.tier-1],r=frontierRegion(s,m.region),q=timeQuote(s,n,m.tier,m.profile);check(q&&r.earned.length===m.tier-1&&(m.tier===1||r.earned[m.tier-2].claimed)&&s.buildings.CASTLE>=d.castle);
 check(m.arrivesAtMs===m.startsAtMs+q.travelMs&&m.workEndsAtMs===m.arrivesAtMs+q.workMs&&m.endsAtMs===m.startsAtMs+q.durationMs);
 for(const [k,v] of Object.entries(m.units))check(/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)&&int(v,1,10000));
 check(sum(m.units)>=d.units&&sum(m.units)<=formationCapacity(s)&&int(m.terms.heroPower,0,2000));const t=scoreWith(m.units,m.terms.heroPower);check(t.unitPower===m.terms.unitPower&&t.score===m.terms.score);
 check(!adventureState(s).active.some(j=>j.slot===m.slot||j.hero===m.hero)&&!trialBusyLocal(s,m.slot,m.hero));
 const j=jobs[0];check(jobs.length===1&&j.id===m.id&&j.target===String(m.region)+':'+m.tier&&j.amount===1&&j.startsAtMs===m.startsAtMs&&j.endsAtMs===m.endsAtMs&&keys.every(k=>j.cost[k]===d.cost[k]));
}
