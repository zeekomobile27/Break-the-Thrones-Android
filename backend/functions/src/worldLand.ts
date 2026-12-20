// Kingdom-scoped alliance parcels. All data belongs to the shared emulator.
import type {State,Resources} from './engine';
import {validTag,type Role} from './alliance';
import {validCoord,tileKey,CHUNK_SIZE,reserved,distance,type Point} from './world';
import {wildAnchorAt} from './wildlifeMap';
const fail=(why:string):never=>{throw Error('LAND_'+why);};
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const map=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[])=>map(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const LAND_CAP=[0,8,16,32] as const;
export const FLAG_TIERS=[{level:1,castle:3,capacity:8,cost:{wheat:1200,iron:800,gold:200}},{level:2,castle:8,capacity:16,cost:{wheat:5000,iron:3000,gold:900}},{level:3,castle:15,capacity:32,cost:{wheat:14000,iron:10000,gold:3000}}] as const;
export const LAND_DEVELOP_TIERS=[{level:1,castle:6,flag:1,cost:{wheat:2000,iron:1200,gold:150}},{level:2,castle:12,flag:2,cost:{wheat:4500,iron:3000,gold:600}},{level:3,castle:18,flag:3,cost:{wheat:10000,iron:6500,gold:1600}}] as const;
export const CLAIM_COST:Resources={wheat:250,iron:150,gold:25};
export const LAND_ACTIONS=['CLAIM_LAND','PLANT_FLAG','UPGRADE_FLAG','DEVELOP_LAND','RELEASE_LAND'] as const;
export type LandAction=typeof LAND_ACTIONS[number];
export const landAction=(v:unknown):v is LandAction=>LAND_ACTIONS.includes(v as LandAction);
export type Plot=Point & {tag:string;claimedAtMs:number;flagLevel:0|1|2|3;development?:1|2|3};
export type LandBoard={revision:number;plots:Record<string,Plot>};
export type AllianceLand={tag:string;revision:number;plots:string[];flag:string|null;level:0|1|2|3};
export const emptyLand=():LandBoard=>({revision:0,plots:{}});
export const emptyAllianceLand=(tag:string):AllianceLand=>({tag,revision:0,plots:[],flag:null,level:0});
export function parseTile(key:string):Point{
 if(!/^\d{1,3}_\d{1,3}$/.test(key))return fail('INTEGRITY');
 const [x,y]=key.split('_').map(Number);if(!validCoord(x)||!validCoord(y)||tileKey(x,y)!==key)return fail('INTEGRITY');return {x,y};
}
export const protectedLand=(x:number,y:number)=>reserved(x,y)||!!wildAnchorAt(x,y);
export function checkLandBoard(raw:unknown,cx:number,cy:number):LandBoard{
 if(raw===undefined)return emptyLand();const b=raw as LandBoard;
 if(!exact(b,['revision','plots'])||!int(b.revision)||!map(b.plots)||Object.keys(b.plots).length>1024||Object.keys(b.plots).length>b.revision)return fail('INTEGRITY');
 for(const [key,p] of Object.entries(b.plots)){
  const q=parseTile(key);if(!(exact(p,['x','y','tag','claimedAtMs','flagLevel'])||exact(p,['x','y','tag','claimedAtMs','flagLevel','development'])&&p.flagLevel===0&&int(p.development)&&p.development!==undefined&&p.development>=1&&p.development<=3)||p.x!==q.x||p.y!==q.y||Math.floor(q.x/CHUNK_SIZE)!==cx||Math.floor(q.y/CHUNK_SIZE)!==cy||protectedLand(q.x,q.y)||!validTag(p.tag)||!int(p.claimedAtMs)||!int(p.flagLevel)||p.flagLevel>3)return fail('INTEGRITY');
 }
 return b;
}
export function neighbors(p:Point){return [{x:p.x-1,y:p.y},{x:p.x+1,y:p.y},{x:p.x,y:p.y-1},{x:p.x,y:p.y+1}].filter(q=>validCoord(q.x)&&validCoord(q.y)).map(q=>tileKey(q.x,q.y));}
export function connected(keys:string[]){if(!keys.length)return true;const left=new Set(keys),queue=[keys[0]];left.delete(keys[0]);while(queue.length){for(const k of neighbors(parseTile(queue.shift()!)))if(left.delete(k))queue.push(k);}return left.size===0;}
export function checkAllianceLand(raw:unknown,tag:string):AllianceLand{
 if(raw===undefined)return emptyAllianceLand(tag);const a=raw as AllianceLand;
 if(!exact(a,['tag','revision','plots','flag','level'])||a.tag!==tag||!validTag(tag)||!int(a.revision)||!int(a.level)||a.level>3||!Array.isArray(a.plots)||a.plots.length>(a.level===0?1:LAND_CAP[a.level])||a.revision<a.plots.length||new Set(a.plots).size!==a.plots.length||a.plots.some(k=>typeof k!=='string'||protectedLand(parseTile(k).x,parseTile(k).y))||!connected(a.plots)||!(a.level===0?a.flag===null:typeof a.flag==='string'&&a.plots.includes(a.flag)))return fail('INTEGRITY');return a;
}
const zero=()=>({wheat:0,iron:0,gold:0});
export function landQuote(s:State,role:Role|null,a:AllianceLand|null,b:LandBoard,p:Point,occupied:boolean,kind:LandAction){
 const key=tileKey(p.x,p.y),plot=b.plots[key],blockers:string[]=[];
 let cost:Resources=zero(),capacity=a?(a.level===0?1:LAND_CAP[a.level]):0;
 if(!s.home)blockers.push('JOIN_WORLD_REQUIRED');
 if(!a||!(role==='LEADER'||role==='OFFICER'))blockers.push('LAND_STAFF_REQUIRED');
 if(protectedLand(p.x,p.y)||occupied)blockers.push('LAND_TILE_RESERVED');
 if(a&&((plot?.tag===a.tag)!==a.plots.includes(key)||((a.flag===key)!==Boolean(plot?.tag===a.tag&&plot?.flagLevel))||a.flag===key&&a.level!==plot?.flagLevel))return fail('INTEGRITY');
 if(plot&&plot.tag!==a?.tag)blockers.push('LAND_OTHER_ALLIANCE');
 if(a&&s.home){
  const mine=plot?.tag===a.tag&&a.plots.includes(key);
  switch(kind){
   case 'CLAIM_LAND':
    cost={...CLAIM_COST};if(s.buildings.CASTLE<3)blockers.push('LAND_CASTLE_REQUIRED');
    if(mine)blockers.push('LAND_ALREADY_OWNED');
    if(a.plots.length>=capacity)blockers.push('LAND_CAPACITY');
    if(a.plots.length===0?distance(s.home,p)>24:!neighbors(p).some(k=>a.plots.includes(k)))blockers.push('LAND_CONNECTION_REQUIRED');break;
   case 'PLANT_FLAG':
    cost={...FLAG_TIERS[0].cost};if(s.buildings.CASTLE<FLAG_TIERS[0].castle)blockers.push('LAND_CASTLE_REQUIRED');
    if(a.flag!==null)blockers.push('LAND_FLAG_EXISTS');
    if(a.plots.length? !mine :distance(s.home,p)>24)blockers.push('LAND_CONNECTION_REQUIRED');break;
   case 'UPGRADE_FLAG':{
    const tier=a.level===3?undefined:FLAG_TIERS[a.level];if(a.flag!==key||!mine)blockers.push('LAND_FLAG_REQUIRED');
    if(!tier)blockers.push('LAND_LEVEL_LIMIT');else{cost={...tier.cost};if(s.buildings.CASTLE<tier.castle)blockers.push('LAND_CASTLE_REQUIRED');}break;}
   case 'DEVELOP_LAND':{
    if(!mine)blockers.push('LAND_NOT_OWNED');
    if(!a.flag||plot?.flagLevel)blockers.push('LAND_DEVELOP_PARCEL_REQUIRED');
    const level=plot?.development??0,tier=level===3?undefined:LAND_DEVELOP_TIERS[level];
    if(!tier)blockers.push('LAND_DEVELOP_MAX');else{cost={...tier.cost};if(s.buildings.CASTLE<tier.castle)blockers.push('LAND_CASTLE_REQUIRED');if(a.level<tier.flag)blockers.push('LAND_DEVELOP_FLAG_LEVEL');}
    break;}
   case 'RELEASE_LAND':
    if(!mine)blockers.push('LAND_NOT_OWNED');
    if(a.flag===key&&a.plots.length>1||!connected(a.plots.filter(k=>k!==key)))blockers.push('LAND_CONNECTION_REQUIRED');break;
  }
 }
 if((['wheat','iron','gold'] as const).some(k=>s.resources[k]<cost[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {type:kind,eligible:blockers.length===0,blockers,cost,capacity};
}
export function changeLand(s:State,role:Role|null,old:AllianceLand|null,board:LandBoard,p:Point,occupied:boolean,kind:LandAction,now:number){
 const q=landQuote(s,role,old,board,p,occupied,kind);if(!q.eligible||!old)throw Error(q.blockers[0]??'LAND_STAFF_REQUIRED');
 const a=structuredClone(old),b=structuredClone(board),key=tileKey(p.x,p.y);
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=q.cost[k];
 if(kind==='RELEASE_LAND'){delete b.plots[key];a.plots=a.plots.filter(k=>k!==key);if(a.flag===key){a.flag=null;a.level=0;}}
 else if(kind==='CLAIM_LAND'){a.plots.push(key);b.plots[key]={...p,tag:a.tag,claimedAtMs:now,flagLevel:0};}
 else if(kind==='PLANT_FLAG'){if(!a.plots.includes(key))a.plots.push(key);a.flag=key;a.level=1;b.plots[key]={...p,tag:a.tag,claimedAtMs:b.plots[key]?.claimedAtMs??now,flagLevel:1};}
 else if(kind==='DEVELOP_LAND'){b.plots[key].development=((b.plots[key].development??0)+1) as 1|2|3;}
 else{a.level=(a.level+1) as 1|2|3;b.plots[key].flagLevel=a.level;}
 a.plots.sort();a.revision++;b.revision++;
 checkAllianceLand(a,a.tag);checkLandBoard(b,Math.floor(p.x/CHUNK_SIZE),Math.floor(p.y/CHUNK_SIZE));return {a,b,quote:q};
}

// Bounded orders for the alliance's own connected territory. No client cost or result.
export const TERRITORY_PLAN_LIMIT=6,TERRITORY_PAGE_SIZE=12;
export type TerritoryStep=Point & {type:'CLAIM_LAND'|'DEVELOP_LAND';boardRevision:number};
export function validTerritoryPlan(raw:unknown):raw is TerritoryStep[]{
 if(!Array.isArray(raw)||raw.length<1||raw.length>TERRITORY_PLAN_LIMIT)return false;
 const keys=new Set<string>();
 for(const p of raw){
  if(!exact(p,['type','x','y','boardRevision'])||!['CLAIM_LAND','DEVELOP_LAND'].includes(p.type as string)||
   !validCoord(p.x)||!validCoord(p.y)||!int(p.boardRevision))return false;
  const k=tileKey(p.x,p.y);if(keys.has(k))return false;keys.add(k);
 }
 return true;
}
export const landCapacity=(a:AllianceLand)=>a.level===0?1:LAND_CAP[a.level];
export function territoryBorder(a:AllianceLand){
 const own=new Set(a.plots);
 return [...new Set(a.plots.flatMap(k=>neighbors(parseTile(k))))].filter(k=>!own.has(k)&&!protectedLand(parseTile(k).x,parseTile(k).y)).map(parseTile).sort((a,b)=>a.y-b.y||a.x-b.x);
}
export function territoryShape(a:AllianceLand,plots:Plot[]){
 if(plots.length!==a.plots.length||new Set(plots.map(p=>tileKey(p.x,p.y))).size!==plots.length||plots.some(p=>!a.plots.includes(tileKey(p.x,p.y))||p.tag!==a.tag||p.flagLevel!==(a.flag===tileKey(p.x,p.y)?a.level:0)))return fail('INTEGRITY');
 const levels=plots.reduce((n,p)=>n+(p.development??0),0),developed=plots.filter(p=>p.development).length;
 return {used:a.plots.length,capacity:landCapacity(a),level:a.level,developed,developmentLevels:levels,frontier:territoryBorder(a).length};
}
// Reuses each existing single-tile rule, accumulating the actual costs. The input player's
// balance and original boards remain unchanged if any step is invalid.
export function territoryPlan(s:State,role:Role|null,old:AllianceLand,boards:Map<string,LandBoard>,occupied:Set<string>,steps:TerritoryStep[],now:number){
 if(!validTerritoryPlan(steps))return fail('INVALID_PLAN');
 const working={...s,resources:{...s.resources}},nextBoards=new Map(boards);let a=old;
 const rows:{type:TerritoryStep['type'];x:number;y:number;before:Plot|null;after:Plot;cost:Resources}[]=[];
 for(const p of steps){
  const cx=Math.floor(p.x/CHUNK_SIZE),cy=Math.floor(p.y/CHUNK_SIZE),chunk=cx+'_'+cy,key=tileKey(p.x,p.y);
  const original=boards.get(chunk),b=nextBoards.get(chunk);
  if(!original||!b||original.revision!==p.boardRevision)return fail('REVISION_CONFLICT');
  const before=b.plots[key]??null,q=changeLand(working,role,a,b,{x:p.x,y:p.y},occupied.has(key),p.type,now);
  a=q.a;nextBoards.set(chunk,q.b);
  rows.push({type:p.type,x:p.x,y:p.y,before,after:q.b.plots[key],cost:q.quote.cost});
 }
 const cost=Object.fromEntries((['wheat','iron','gold'] as const).map(k=>[k,s.resources[k]-working.resources[k]])) as Resources;
 return {a,boards:nextBoards,rows,cost,balance:working.resources};
}
