// A disposable, server-written visibility index for the fictional shared kingdom.
// Gameplay, ownership, battle resolution and movement costs never read this index.
import type {State} from './engine';
import {cityDuties,cityOutbound,cityReturnBase,marchDuration,MARCH_RULES} from './cityMarch';
import {rallyReturnTiming} from './rallies';
import {supportReturnTiming,SUPPORT_RULES} from './reinforcements';
import {travelTimeline} from './marchBoosts';
import {CHUNK_SIZE,WORLD_SIZE,validCoord,validChunk,distance,type Point} from './world';
import {validKingdom,type KingdomId} from './kingdoms';
import {validId} from './alliance';
export const TRAFFIC_RULES={candidates:48,visible:24,horizonMs:15000,cleanupBatch:8} as const;
const SCALE=1000000,LEGACY_RANGE=120;
// Version 1 is the deployed short-route format. Version 2 also covers a short
// rally member synchronized to a longer group deadline, without changing v1 keys.
export const longRoute=(r:Pick<RouteSnapshot,'version'>)=>r.version===2;
const maxTravel=(r:Pick<RouteSnapshot,'version'>)=>marchDuration({x:0,y:0},{x:longRoute(r)?MARCH_RULES.range:LEGACY_RANGE,y:0},8);
const legacyTravel=()=>marchDuration({x:0,y:0},{x:LEGACY_RANGE,y:0},8);
type Kind='CITY'|'RALLY'|'SUPPORT';
type Leg='OUTBOUND'|'RETURN';
export type RouteSnapshot={version:1|2;realm:KingdomId;kind:Kind;id:string;from:Point;to:Point;departMs:number;leg:Leg;anchorMs:number;progressPpm:number;endMs:number};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const exact=(x:unknown,k:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
const point=(x:unknown):x is Point=>exact(x,['x','y'])&&validCoord((x as Point).x)&&validCoord((x as Point).y);
const xy=(p:Point):Point=>({x:p.x,y:p.y});
const fixedExpiry=(r:RouteSnapshot)=>r.departMs+2*maxTravel(r)+(r.kind==='SUPPORT'?SUPPORT_RULES.maxStationMs:0);
const pad=(n:number)=>String(n).padStart(16,'0');
export const routeKey=(r:RouteSnapshot)=>pad(fixedExpiry(r))+'_'+r.kind+'_'+r.id+'_'+r.from.x+'_'+r.from.y;
export const cleanupKey=(r:RouteSnapshot)=>pad(r.endMs)+'_'+routeKey(r);
export const trafficAfter=(now:number)=>pad(now)+'~';
export const sameRoute=(a:RouteSnapshot,b:RouteSnapshot)=>routeKey(a)===routeKey(b)&&a.realm===b.realm&&a.to.x===b.to.x&&a.to.y===b.to.y&&a.leg===b.leg&&a.anchorMs===b.anchorMs&&a.progressPpm===b.progressPpm&&a.endMs===b.endMs;
export function readRoute(raw:unknown,realm:KingdomId,key:string,cleanup=false):RouteSnapshot|null{
 const r=raw as RouteSnapshot;
 if(!exact(r,['version','realm','kind','id','from','to','departMs','leg','anchorMs','progressPpm','endMs'])||![1,2].includes(r.version)||r.realm!==realm||!validKingdom(r.realm)||!['CITY','RALLY','SUPPORT'].includes(r.kind)||!validId(r.id)||!point(r.from)||!point(r.to)||distance(r.from,r.to)<1||distance(r.from,r.to)>MARCH_RULES.range||r.version===1&&distance(r.from,r.to)>LEGACY_RANGE||r.version===2&&r.kind!=='RALLY'&&distance(r.from,r.to)<=LEGACY_RANGE||!int(r.departMs)||!int(r.anchorMs,r.departMs)||!int(r.progressPpm,0,SCALE)||!int(r.endMs,r.anchorMs+1)||!int(fixedExpiry(r))||r.endMs>fixedExpiry(r)||!['OUTBOUND','RETURN'].includes(r.leg)||r.leg==='OUTBOUND'&&(r.progressPpm===SCALE||r.endMs>r.departMs+maxTravel(r))||r.leg==='RETURN'&&r.progressPpm===0)return null;
 return (cleanup?cleanupKey(r):routeKey(r))===key?r:null;
}
// Canonical path snapshots use the last authoritative acceleration anchor, not the
// requesting device's time. Defenders, assembly, stationary support and due work are not moving.
export function routeSnapshots(s:State,now:number):RouteSnapshot[]{
 if(!s.home||!validKingdom(s.home.realm))return [];
 const realm=s.home.realm,result:RouteSnapshot[]=[];
 function add(kind:Kind,id:string,from:Point,to:Point,departMs:number,leg:Leg,t:ReturnType<typeof travelTimeline>,reached=SCALE,groupLong=false){
  if(t.end<=now)return;
  const progressPpm=leg==='OUTBOUND'?t.progress:Math.floor(reached*(SCALE-t.progress)/SCALE);
  if(leg==='RETURN'&&progressPpm===0||leg==='OUTBOUND'&&progressPpm===SCALE)return;
  const r:RouteSnapshot={version:distance(from,to)>LEGACY_RANGE||groupLong?2:1,realm,kind,id,from:xy(from),to:xy(to),departMs,leg,anchorMs:t.anchor,progressPpm,endMs:t.end};
  // Motion is secondary to authoritative gameplay. Unexpected old records are
  // omitted rather than blocking an otherwise valid operation.
  if(readRoute(r,realm,routeKey(r)))result.push(r);
 }
 for(const d of cityDuties(s)){
  if(d.role!=='ATTACKER')continue;
  const out=cityOutbound(d);
  if(d.returnAtMs===null)add('CITY',d.id,d.from,d.to,d.departAtMs,'OUTBOUND',out);
  else{
   const report=s.cityReports?.find(r=>r.id===d.id);if(!report)continue;
   const back=travelTimeline(report.atMs,cityReturnBase(d,report.atMs,report.outcome==='RECALLED'),d.returnBoosts,'RETURN');
   add('CITY',d.id,d.from,d.to,d.departAtMs,'RETURN',back,out.at(report.atMs));
  }
 }
 const r=s.rallyDuty;
 if(r?.role==='MEMBER'&&r.departAtMs!==null&&r.arriveAtMs!==null){
  const groupLong=(r.outboundBaseEndMs??r.arriveAtMs)-r.departAtMs>legacyTravel();
  if(r.returnAtMs===null)add('RALLY',r.id,r.home,r.target,r.departAtMs,'OUTBOUND',travelTimeline(r.departAtMs,r.outboundBaseEndMs??r.arriveAtMs,r.outboundBoosts,'OUTBOUND'),SCALE,groupLong);
  else{const t=rallyReturnTiming(r);add('RALLY',r.id,r.home,r.target,r.departAtMs,'RETURN',travelTimeline(t.start,t.baseEnd,r.returnBoosts,'RETURN'),t.fraction,groupLong);}
 }
 const d=s.supportDuty;
 if(d){
  if(d.returnAtMs===null)add('SUPPORT',d.id,d.from,d.to,d.departAtMs,'OUTBOUND',travelTimeline(d.departAtMs,d.departAtMs+marchDuration(d.from,d.to,d.speed),d.outboundBoosts,'OUTBOUND'));
  else{const t=supportReturnTiming(d);add('SUPPORT',d.id,d.from,d.to,d.departAtMs,'RETURN',travelTimeline(t.start,t.baseEnd,d.returnBoosts,'RETURN'),t.fraction);}
 }
 return result;
}
const rect=(cx:number,cy:number)=>({left:cx*CHUNK_SIZE-.5,right:Math.min(WORLD_SIZE,(cx+1)*CHUNK_SIZE)-.5,top:cy*CHUNK_SIZE-.5,bottom:Math.min(WORLD_SIZE,(cy+1)*CHUNK_SIZE)-.5});
// Liang-Barsky interval of a line within the renderer's exact cell bounds.
function clip(from:Point,to:Point,cx:number,cy:number):[number,number]|null{
 const b=rect(cx,cy),dx=to.x-from.x,dy=to.y-from.y;let lo=0,hi=1;
 for(const [p,q] of [[-dx,from.x-b.left],[dx,b.right-from.x],[-dy,from.y-b.top],[dy,b.bottom-from.y]]){
  if(p===0){if(q<0)return null;continue;}
  const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return null;
 }
 return [lo,hi];
}
export function routeSectors(r:RouteSnapshot):Point[]{
 const list:Point[]=[];
 for(let y=Math.floor(Math.min(r.from.y,r.to.y)/CHUNK_SIZE);y<=Math.floor(Math.max(r.from.y,r.to.y)/CHUNK_SIZE);y++)
 for(let x=Math.floor(Math.min(r.from.x,r.to.x)/CHUNK_SIZE);x<=Math.floor(Math.max(r.from.x,r.to.x)/CHUNK_SIZE);x++)
  if(clip(r.from,r.to,x,y))list.push({x,y});
 return list;
}
const lerp=(a:Point,b:Point,t:number):Point=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
function routeAt(r:RouteSnapshot,now:number):Point{
 const fraction=Math.max(0,Math.min(1,(now-r.anchorMs)/(r.endMs-r.anchorMs)));
 const p=r.progressPpm/SCALE;
 return lerp(r.from,r.to,r.leg==='OUTBOUND'?p+(1-p)*fraction:p*(1-fraction));
}
function owned(s:State,r:RouteSnapshot):boolean{
 // A defender's local city mirror already represents the incoming army. For rally
 // the member route is tied to the member's own coordinates, not to the group id alone.
 if(r.kind==='CITY')return cityDuties(s).some(t=>t.id===r.id);
 if(r.kind==='RALLY')return s.rallyDuty?.id===r.id&&s.rallyDuty.role==='MEMBER'&&s.rallyDuty.home.x===r.from.x&&s.rallyDuty.home.y===r.from.y;
 return s.supportDuty?.id===r.id;
}
export type Sighting={kind:Kind;leg:Leg;point:Point;next:Point;atMs:number;untilMs:number};
export function sighting(r:RouteSnapshot,cx:number,cy:number,now:number):Sighting|null{
 if(!validChunk(cx)||!validChunk(cy)||now<r.anchorMs||now>=r.endMs)return null;
 const p=routeAt(r,now),b=rect(cx,cy);
 if(p.x<b.left||p.x>=b.right||p.y<b.top||p.y>=b.bottom)return null;
 const end=Math.min(r.endMs,now+TRAFFIC_RULES.horizonMs),next=routeAt(r,end),interval=clip(p,next,cx,cy);
 if(!interval)return null;
 const untilMs=now+Math.floor((end-now)*interval[1]);
 if(untilMs<=now)return null;
 const q=routeAt(r,untilMs);if(p.x===q.x&&p.y===q.y)return null;
 // No operation id, source/destination tile, account, alliance, count, rank,
 // speedup inventory, score, hero, route deadline or private combat fields.
 return {kind:r.kind,leg:r.leg,point:p,next:q,atMs:now,untilMs};
}
export function trafficView(rows:{id:string;data:unknown}[],state:State,cx:number,cy:number,now:number,longRows:{id:string;data:unknown}[]=[]){
 const realm=state.home?.realm;
 if(!validKingdom(realm))throw Error('JOIN_WORLD_REQUIRED');
 const visible:Sighting[]=[];let degraded=false;
 const unique=new Map<string,RouteSnapshot>(),conflicts=new Set<string>();
 for(const [source,batch] of [['LOCAL',rows],['LONG',longRows]] as const)for(const row of batch.slice(0,TRAFFIC_RULES.candidates)){
  const r=readRoute(row.data,realm,row.id,true);
  if(!r||longRoute(r)!==(source==='LONG')){degraded=true;continue;}
  if(source==='LONG'){
   // A kingdom-wide route can legitimately be in another sector; no private route fields leave the server.
   if(!sighting(r,cx,cy,now))continue;
  }else if(!routeSectors(r).some(p=>p.x===cx&&p.y===cy)){degraded=true;continue;}
  const key=routeKey(r),prior=unique.get(key);if(conflicts.has(key))continue;
  if(prior){degraded=true; // fail closed for unexpected conflicting copies; do not draw a duplicate
   unique.delete(key);conflicts.add(key);continue;
  }
  unique.set(key,r);
 }
 for(const r of unique.values())if(!owned(state,r)){const v=sighting(r,cx,cy,now);if(v)visible.push(v);}
 return {observedAtMs:now,sightings:visible.slice(0,TRAFFIC_RULES.visible),limited:rows.length>TRAFFIC_RULES.candidates||longRows.length>TRAFFIC_RULES.candidates||visible.length>TRAFFIC_RULES.visible,degraded};
}
