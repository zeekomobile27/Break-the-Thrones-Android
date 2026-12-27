import {validKingdom} from './kingdoms';
import {provinceAt,provinceBounds} from './provinces';
// Shared world sector reads. No client-supplied world state, no public player identity.
import type {State} from './engine';
import {REALM,CHUNK_SIZE,WORLD_SIZE,validChunk,validCoord,tileKey,reserved,nodes,playerResourceSite,activeExpeditions,caravanFleetView,type Home} from './world';

export const SECTOR_PAGE_SIZE=100;
const fail=(reason:string):never=>{throw Error(reason);};
const map=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
type SectorQuery={cx:number;cy:number;after:string|null};
type Cell={x:number;y:number;kind:'CASTLE'};
export function containsTile(cx:number,cy:number,x:number,y:number){return validCoord(x)&&validCoord(y)&&Math.floor(x/CHUNK_SIZE)===cx&&Math.floor(y/CHUNK_SIZE)===cy;}
export function sectorQuery(cx:unknown,cy:unknown,after:unknown):SectorQuery{
 if(!validChunk(cx)||!validChunk(cy))return fail('INVALID_SECTOR');
 if(after!==null){
  if(typeof after!=='string'||!/^\d{1,3}_\d{1,3}$/.test(after))return fail('INVALID_SECTOR');
  const [x,y]=after.split('_').map(Number);
  if(!containsTile(cx,cy,x,y)||tileKey(x,y)!==after||reserved(x,y))return fail('INVALID_SECTOR');
 }
 return {cx,cy,after:after as string|null};
}
export function sectorBounds(cx:number,cy:number){
 if(!validChunk(cx)||!validChunk(cy))return fail('INVALID_SECTOR');
 return {minX:cx*CHUNK_SIZE,maxX:Math.min(WORLD_SIZE-1,(cx+1)*CHUNK_SIZE-1),minY:cy*CHUNK_SIZE,maxY:Math.min(WORLD_SIZE-1,(cy+1)*CHUNK_SIZE-1)};
}
export function checkCell(id:string,raw:unknown,cx:number,cy:number):Cell{
 if(!map(raw)||Object.keys(raw).length!==3||!['x','y','kind'].every(k=>Object.hasOwn(raw,k))||raw.kind!=='CASTLE'||!validCoord(raw.x)||!validCoord(raw.y)||!containsTile(cx,cy,raw.x,raw.y)||tileKey(raw.x,raw.y)!==id||reserved(raw.x,raw.y))return fail('WORLD_CELL_INTEGRITY');
 return {x:raw.x,y:raw.y,kind:'CASTLE'};
}
export function checkHomeCell(home:Home,raw:unknown){
 if(!validKingdom(home.realm)||!validCoord(home.x)||!validCoord(home.y))return fail('WORLD_CELL_INTEGRITY');
 return checkCell(tileKey(home.x,home.y),raw,Math.floor(home.x/CHUNK_SIZE),Math.floor(home.y/CHUNK_SIZE));
}
export function sectorPage(query:SectorQuery,rows:{id:string;data:unknown}[]){
 if(rows.length>SECTOR_PAGE_SIZE+1)return fail('WORLD_CELL_INTEGRITY');
 let last=query.after??'';
 const castles=rows.map(row=>{
  if(typeof row.id!=='string'||row.id<=last)return fail('WORLD_CELL_INTEGRITY');
  const castle=checkCell(row.id,row.data,query.cx,query.cy);last=row.id;return castle;
 });
 return {castles:castles.slice(0,SECTOR_PAGE_SIZE),nextCursor:rows.length>SECTOR_PAGE_SIZE?rows[SECTOR_PAGE_SIZE-1].id:null};
}
// Projection is read-only at the common server instant; the persisted revision is the action token.
export function sectorView(query:SectorQuery,rows:{id:string;data:unknown}[],state:State,persistedRevision:number,now:number){
 if(!state.home)return fail('JOIN_WORLD_REQUIRED');
 const home=state.home,page=sectorPage(query,rows),bounds=sectorBounds(query.cx,query.cy);
 const regions=[...new Set([provinceAt(bounds.minX,bounds.minY),provinceAt(bounds.minX,bounds.maxY),provinceAt(bounds.maxX,bounds.minY),provinceAt(bounds.maxX,bounds.maxY)])].sort((a,b)=>a-b).map(region=>({region,...provinceBounds(region)}));
 return {realm:home.realm,cx:query.cx,cy:query.cy,bounds,regions,homeProvince:provinceAt(home.x,home.y),home:{...home},playerRevision:persistedRevision,serverTimeMs:now,
  ...page,nodes:nodes(query.cx,query.cy).map(n=>playerResourceSite(state,n)),
  balance:{...state.resources},fleet:caravanFleetView(state),active:activeExpeditions(state),history:state.expeditionHistory??[]};
}

// Realm-wide read-only castle directory. Owner document IDs are indexed atomically with
// canonical cells; account IDs and all private player data never enter the projection.
export const CASTLE_DIRECTORY_PAGE_SIZE=100;
export function castleDirectoryPoint(id:unknown):{x:number;y:number}{
 if(typeof id!=='string'||!/^\d{1,3}_\d{1,3}$/.test(id))return fail('INVALID_SECTOR');
 const [x,y]=id.split('_').map(Number);
 if(!validCoord(x)||!validCoord(y)||tileKey(x,y)!==id||reserved(x,y))return fail('INVALID_SECTOR');
 return {x,y};
}
export function castleDirectoryPage(after:unknown,rows:{id:string;data:unknown}[]){
 if(after!==null)castleDirectoryPoint(after);
 if(rows.length>CASTLE_DIRECTORY_PAGE_SIZE+1)return fail('WORLD_CELL_INTEGRITY');
 let last=typeof after==='string'?after:'';
 const castles=rows.map(({id,data})=>{
  if(id<=last)return fail('WORLD_CELL_INTEGRITY');
  const p=castleDirectoryPoint(id);last=id;
  return checkCell(id,data,Math.floor(p.x/CHUNK_SIZE),Math.floor(p.y/CHUNK_SIZE));
 });
 return {castles:castles.slice(0,CASTLE_DIRECTORY_PAGE_SIZE),
  nextCursor:rows.length>CASTLE_DIRECTORY_PAGE_SIZE?rows[CASTLE_DIRECTORY_PAGE_SIZE-1].id:null};
}

// One bounded viewport read can cover neighbouring sectors without repeating the
// authenticated player/profile transaction or constructing private action dossiers.
export const VIEWPORT_BATCH_SIZE=3;
export function viewportBatch(input:unknown):SectorQuery[]{
 if(!Array.isArray(input)||input.length<1||input.length>VIEWPORT_BATCH_SIZE)return fail('INVALID_SECTOR');
 const keys=input.map(v=>{
  if(!map(v)||Object.keys(v).length!==2||!Object.hasOwn(v,'cx')||!Object.hasOwn(v,'cy'))return fail('INVALID_SECTOR');
  return sectorQuery(v.cx,v.cy,null);
 });
 if(new Set(keys.map(k=>k.cx+'_'+k.cy)).size!==keys.length)return fail('INVALID_SECTOR');
 return keys;
}
