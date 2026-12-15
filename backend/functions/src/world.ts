// Original fictional world, isolated emulator only. All positions are game coordinates.
export const WORLD_SIZE=1000, CHUNK_SIZE=32, CHUNK_COUNT=Math.ceil(WORLD_SIZE/CHUNK_SIZE);
export const REALM='demo-realm-1';
export type Point={x:number;y:number};
export type Home=Point & {realm:string};
export type ResourceNode=Point & {id:string;resource:'wheat'|'iron'|'gold';amount:number};
export const validCoord=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<WORLD_SIZE;
export const validChunk=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<CHUNK_COUNT;
export const chunkKey=(x:number,y:number)=>`${x}_${y}`;
export const tileKey=(x:number,y:number)=>`${x}_${y}`;
export function nodes(cx:number,cy:number):ResourceNode[]{
 if(!validChunk(cx)||!validChunk(cy))throw new Error('INVALID_CHUNK');
 const result:ResourceNode[]=[];
 for(let i=0;i<3;i++){const x=cx*32+1+i*2,y=cy*32+1+i*2;if(!validCoord(x)||!validCoord(y))continue;const resource=(['wheat','iron','gold'] as const)[i];result.push({x,y,id:`${cx}_${cy}_${i}`,resource,amount:resource==='gold'?100:300});}return result;
}
export function nodeById(id:unknown):ResourceNode|undefined{if(typeof id!=='string'||!/^\d{1,2}_\d{1,2}_[0-2]$/.test(id))return;const [x,y]=id.split('_').map(Number);if(!validChunk(x)||!validChunk(y))return;return nodes(x,y).find(n=>n.id===id);}
export function reserved(x:number,y:number){return nodes(Math.floor(x/32),Math.floor(y/32)).some(n=>n.x===x&&n.y===y);}
// Bounded deterministic probing; 7919 is coprime with 1,000,000.
export function candidate(seed:number,i:number):Point{const k=((seed>>>0)+i*7919)%1000000;return {x:k%1000,y:Math.floor(k/1000)};}
export const distance=(a:Point,b:Point)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
export function expeditionQuote(home:Home,id:unknown){const n=nodeById(id);if(!n||home.realm!==REALM||!validCoord(home.x)||!validCoord(home.y)||distance(home,n)>64) return undefined;const travelMs=Math.max(1,distance(home,n))*10000;return {node:n,travelMs,roundTripMs:2*travelMs+60000};}

// Civilian caravan profiles. Classic trips retain their original amounts and deadlines.
// All quantities, prices and time are determined by the shared game engine.
export const CARAVANS={
 SMALL:{castle:1,inn:0,cargo:1,gatherMs:60000,wheat:0,iron:0},
 MERCHANT:{castle:7,inn:1,cargo:4,gatherMs:240000,wheat:80,iron:20},
 ROYAL:{castle:15,inn:3,cargo:12,gatherMs:720000,wheat:240,iron:60},
} as const;
export type CaravanMode=keyof typeof CARAVANS;
export function caravanMode(raw:unknown):raw is CaravanMode{return typeof raw==='string'&&Object.hasOwn(CARAVANS,raw);}
export function caravanOptions(castle:number,inn:number){return (Object.keys(CARAVANS) as CaravanMode[]).map(mode=>{const d=CARAVANS[mode];return {mode,...d,unlocked:castle>=d.castle&&inn>=d.inn};});}
export function caravanQuote(home:Home,id:unknown,mode:CaravanMode,castle:number,inn:number){
 const base=expeditionQuote(home,id);if(!base||!caravanMode(mode))return undefined;
 const d=CARAVANS[mode],travelMs=base.travelMs;
 return {mode,node:base.node,castle:d.castle,inn:d.inn,unlocked:castle>=d.castle&&inn>=d.inn,amount:base.node.amount*d.cargo,cost:{wheat:d.wheat,iron:d.iron,gold:0},travelMs,gatherMs:d.gatherMs,roundTripMs:travelMs*2+d.gatherMs};
}

export function resourceSite(home:Home,node:ResourceNode,castle:number,inn:number){
 const base=expeditionQuote(home,node.id);
 return {...node,roundTripMs:base?.roundTripMs??null,travelMs:base?.travelMs??null,caravans:base?(Object.keys(CARAVANS) as CaravanMode[]).map(mode=>caravanQuote(home,node.id,mode,castle,inn)!):[]};
}

// Civilian fleet slots: preserve single-trip saves and freeze existing journey terms.
import type {State} from './engine';
export function activeExpeditions(s:State){return [...(s.expedition?[s.expedition]:[]),...(s.extraExpeditions??[])];}
export function caravanCapacity(s:State){const castle=s.buildings.CASTLE,inn=s.heritage?.CARAVANSERAI??0;return castle>=22&&inn>=4?3:castle>=12&&inn>=2?2:1;}
export function caravanFleetView(s:State){const active=activeExpeditions(s);return {capacity:caravanCapacity(s),active:active.length,occupiedNodes:active.map(e=>e.nodeId),slots:[{castle:1,inn:0},{castle:12,inn:2},{castle:22,inn:4}]};}
