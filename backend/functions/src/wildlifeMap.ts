// Fictional historical wildlife sites. Static anchors, dynamic leases per kingdom.
import {validChunk,validCoord,distance,type Point} from './world';
export const WILD_TYPES=['WOLF','BOAR','BEAR'] as const;
export const WILD_LEVELS=[
 {level:1,type:'WOLF',castle:3,score:120,units:20,workMs:120000,respawnMs:300000,cost:{wheat:100,iron:20,gold:0},reward:{wheat:240,iron:100,gold:60}},
 {level:2,type:'BOAR',castle:7,score:650,units:100,workMs:240000,respawnMs:600000,cost:{wheat:300,iron:100,gold:0},reward:{wheat:650,iron:280,gold:180}},
 {level:3,type:'BEAR',castle:12,score:2500,units:300,workMs:480000,respawnMs:900000,cost:{wheat:800,iron:350,gold:0},reward:{wheat:1600,iron:850,gold:500}}
] as const;
export const WILD_GRACE_MS=600000,WILD_LIMIT=8,WILD_RANGE=64;
export function wildAnchor(cx:number,cy:number){
 if(!validChunk(cx)||!validChunk(cy)||(cx+cy*2)%4!==0)return null;
 const x=cx*32+(cx===31?7:19),y=cy*32+(cy===31?7:19);
 const tier=WILD_LEVELS[(Math.floor(cx/4)+cy)%3];
 return {x,y,level:tier.level,type:tier.type};
}
export function wildAnchorAt(x:unknown,y:unknown){if(!validCoord(x)||!validCoord(y))return null;const a=wildAnchor(Math.floor(x/32),Math.floor(y/32));return a&&a.x===x&&a.y===y?a:null;}
export function wildTier(p:Point){const a=wildAnchorAt(p.x,p.y);return a?WILD_LEVELS[a.level-1]:undefined;}

/** Static discovery only: actual availability, lease and command eligibility come from the tile API. */
export function nearbyWildAnchors(home:Point){
 if(!validCoord(home.x)||!validCoord(home.y))return [];
 const minX=Math.max(0,Math.floor((home.x-WILD_RANGE)/32)),maxX=Math.min(31,Math.floor((home.x+WILD_RANGE)/32));
 const minY=Math.max(0,Math.floor((home.y-WILD_RANGE)/32)),maxY=Math.min(31,Math.floor((home.y+WILD_RANGE)/32));
 const sites:Array<NonNullable<ReturnType<typeof wildAnchor>> & {distance:number}>=[];
 for(let cy=minY;cy<=maxY;cy++)for(let cx=minX;cx<=maxX;cx++){
  const a=wildAnchor(cx,cy);if(!a)continue;
  const d=distance(home,a);if(d<=WILD_RANGE)sites.push({...a,distance:d});
 }
 return sites.sort((a,b)=>a.distance-b.distance||a.y-b.y||a.x-b.x);
}
