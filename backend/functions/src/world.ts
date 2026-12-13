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
