// Regional civilian logistics. Bounded persistent records; only credited cargo counts.
import type {Resources,State,Job} from './engine';
export const REGION_SIZE=250,REGION_COUNT=16;
export const regionAt=(x:number,y:number)=>Math.floor(y/REGION_SIZE)*4+Math.floor(x/REGION_SIZE);
export const validRegion=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<REGION_COUNT;
const keys=['wheat','iron','gold'] as const;
const res=(wheat=0,iron=0,gold=0):Resources=>({wheat,iron,gold});
const cap=1_000_000_000_000;
const sum=(r:Resources)=>keys.reduce((a,k)=>a+r[k],0);
const stage=(castle:number,inn:number,trips:number,types:number,delivered:number,minutes:number,w:number,i:number,g:number)=>({castle,inn,trips,types,delivered,durationMs:minutes*60000,cost:res(w,i,g)});
export const STATION_LEVELS=[stage(3,0,3,2,600,5,1200,900,300),stage(7,1,8,3,2400,20,3500,2800,900),stage(12,2,16,3,8000,60,9000,7000,2500),stage(18,3,30,3,20000,180,22000,18000,6000)] as const;
export type Station={level:number;trips:Resources;delivered:Resources};
export type Logistics=Record<string,Station>;
export type RouteProfile={version:1;homeLevel:number;stationLevel:number;roadLevels:number};
const empty=():Station=>({level:0,trips:res(),delivered:res()});
export const station=(s:State,region:number)=>s.logistics?.[String(region)]??empty();
export const homeLevel=(s:State)=>s.home?station(s,regionAt(s.home.x,s.home.y)).level:0;
export const routeRange=(level=0)=>64+24*level;
export const travelReduction=(p:RouteProfile)=>5*p.stationLevel+2*p.roadLevels;
export const cargoBonus=(p:RouteProfile)=>5*p.stationLevel;
function roadLevels(s:State){if(!s.home)return 0;const region=regionAt(s.home.x,s.home.y);return Object.entries(s.province?.entries??{}).filter(([k,v])=>/^ROADS_V1:[1-4]$/.test(k)&&v.region===region&&v.claimedAtMs!==null).length;}
export function routeProfile(s:State,x:number,y:number):RouteProfile{ return {version:1,homeLevel:homeLevel(s),stationLevel:station(s,regionAt(x,y)).level,roadLevels:roadLevels(s)}; }
export function validRouteProfile(s:State,p:unknown,x:number,y:number,historical=false):p is RouteProfile{
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==4)return false;
 const a=p as RouteProfile,cur=routeProfile(s,x,y);
 return a.version===1&&(['homeLevel','stationLevel','roadLevels'] as const).every(k=>Number.isInteger(a[k])&&a[k]>=0&&(historical&&k!=='stationLevel'||a[k]<=cur[k])&&a[k]<=4);
}
export function recordDelivery(s:State,x:number,y:number,resource:keyof Resources,amount:number){
 if(amount<=0)return;
 const region=String(regionAt(x,y)),data=s.logistics??(s.logistics={}),v=data[region]??(data[region]=empty());
 // Saturating storage keeps long-running kingdoms well within exact JS integers.
 v.trips[resource]=Math.min(cap,v.trips[resource]+1);v.delivered[resource]=Math.min(cap,v.delivered[resource]+amount);
}
function meets(s:State,v:Station,q:typeof STATION_LEVELS[number]){
 return s.buildings.CASTLE>=q.castle&&(s.heritage?.CARAVANSERAI??0)>=q.inn&&sum(v.trips)>=q.trips&&keys.filter(k=>v.trips[k]>0).length>=q.types&&sum(v.delivered)>=q.delivered;
}
export function stationQuote(s:State,region:number){
 if(!validRegion(region))return null;
 const v=station(s,region),q=STATION_LEVELS[v.level];if(!q)return null;
 const met=!!s.home&&meets(s,v,q),affordable=keys.every(k=>s.resources[k]>=q.cost[k]),busy=s.jobs.some(j=>j.kind==='LOGISTICS');
 return {...q,level:v.level+1,met,affordable,busy,eligible:met&&affordable&&!busy};
}
export function finishStation(s:State,j:Job){
 const region=Number(j.target),q=stationQuote(s,region),v=s.logistics?.[j.target];
 if(!v||!q||!q.met||q.level!==j.amount)throw Error('STATE_INCONSISTENT');
 v.level=j.amount;
}
export function logisticsView(s:State){
 return {joined:!!s.home,homeRegion:s.home?regionAt(s.home.x,s.home.y):null,range:routeRange(homeLevel(s)),roadLevels:roadLevels(s),regions:Array.from({length:REGION_COUNT},(_,region)=>{
  const v=station(s,region),next=stationQuote(s,region),minX=(region%4)*REGION_SIZE,minY=Math.floor(region/4)*REGION_SIZE;
  const reachable=!!s.home&&Math.max(0,minX-s.home.x,s.home.x-(minX+REGION_SIZE-1),minY-s.home.y,s.home.y-(minY+REGION_SIZE-1))<=routeRange(homeLevel(s));
  return {region,reachable,...v,totalTrips:sum(v.trips),totalDelivered:sum(v.delivered),types:keys.filter(k=>v.trips[k]>0).length,travelReduction:v.level*5,cargoBonus:v.level*5,next,job:s.jobs.find(j=>j.kind==='LOGISTICS'&&j.target===String(region))??null};
 })};
}
export function checkLogistics(s:State){
 const need=(ok:unknown)=>{if(!ok)throw Error('LOGISTICS_INTEGRITY');};
 const valid=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=cap;
 let total=0;
 if(s.logistics!==undefined){
  need(s.home&&s.logistics&&typeof s.logistics==='object'&&!Array.isArray(s.logistics));
  for(const [k,v] of Object.entries(s.logistics)){
   need(validRegion(Number(k))&&String(Number(k))===k&&v&&Object.keys(v).length===3&&Number.isInteger(v.level)&&v.level>=0&&v.level<=4);
   for(const r of [v.trips,v.delivered])need(r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===3&&keys.every(key=>valid(r[key])));
   for(const key of keys)need(v.delivered[key]>=v.trips[key]&&((v.trips[key]===0)===(v.delivered[key]===0))&&v.delivered[key]/Math.max(1,v.trips[key])<=(key==='gold'?1440:4320));
   need(sum(v.trips)>0);total+=sum(v.trips);
   if(v.level)need(meets(s,v,STATION_LEVELS[v.level-1]));
  }
 }
 need(total<=(s.activities?.counts.explore??0));
 const jobs=s.jobs.filter(j=>j.kind==='LOGISTICS');need(jobs.length<=1);
 for(const j of jobs){const region=Number(j.target),q=stationQuote(s,region);need(q&&q.met&&String(region)===j.target&&j.amount===q.level&&j.endsAtMs<=j.startsAtMs+q.durationMs&&j.endsAtMs>=j.startsAtMs&&keys.every(k=>j.cost[k]===q.cost[k]));}
}
