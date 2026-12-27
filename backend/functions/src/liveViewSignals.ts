// Server-only, atomic invalidation signals. All authority and private dossiers remain
// in their original collections. No UID, raw operation key, target or amount is published
// in a realm signal. Signals are coalesced per transaction and bounded by shard.
import {createHash,randomUUID} from 'node:crypto';
export type ViewSignal={version:1;event:string;atMs:number;revision:number|null;activeUntilMs:number|null;mailChanged:boolean;profileChanged:boolean};
export type ViewWrite={path:string;value:unknown};
const realm=(v:string)=>/^demo-realm-(?:[1-9]|[12][0-9]|3[0-2])$/.test(v);
const shard=(s:string)=>createHash('sha256').update(s).digest().readUInt32BE(0)%8;
const topic=(r:string,kind:string,key:string)=>['liveViewRealms',r,kind,key].join('/');
const validChunk=(s:string)=>/^(?:[0-9]|[12][0-9]|3[01])_(?:[0-9]|[12][0-9]|3[01])$/.test(s);
const tileChunk=(s:string)=>{if(!/^\d{1,3}_\d{1,3}$/.test(s))return null;const [x,y]=s.split('_').map(Number);return x<=999&&y<=999?Math.floor(x/32)+'_'+Math.floor(y/32):null;};
const rev=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
// Only these public board categories need a shared invalidation. Never echo their data.
const boards=new Set(['alliances','allianceMemberships','allianceRallies','governance','regionalSeats','landContests','landContestHistory','landContestArchive','diplomacy','occasions','frontier','provinceBoards','provinceSeats','charters','exchange','palace','royalCourt','realmEvents','compensations','regionalFunds','province','provinces','palaceSieges','royalCourtArchives','configuration','occasionForecasts','occasionFinals','royalOccasions']);
export function viewSignals(writes:ViewWrite[],now:number,event=randomUUID()):Map<string,ViewSignal>{
 const out=new Map<string,ViewSignal>();
 const add=(path:string,revision:number|null=null,activeUntilMs:number|null=null,mailChanged=false,profileChanged=false)=>{
  const previous=out.get(path);
  out.set(path,{version:1,event,atMs:now,revision:revision===null?previous?.revision??null:Math.max(revision,previous?.revision??0),activeUntilMs:Math.max(activeUntilMs??0,previous?.activeUntilMs??0)||null,mailChanged:mailChanged||previous?.mailChanged===true,profileChanged:profileChanged||previous?.profileChanged===true});
 };
 for(const w of writes){
  const p=w.path.split('/'),v=w.value as Record<string,unknown>|null;
  if(p[0]==='livePlayers'&&p.length===2){add('liveViewPlayers/'+p[1],rev(v?.revision));continue;}
  if(p[0]==='livePlayers'&&p.length===4&&p[2]==='private'){add('liveViewPlayers/'+p[1],null,null,true);continue;}
  if(p[0]==='liveAccounts'&&p.length===2){add('liveViewPlayers/'+p[1],null,null,false,true);continue;}
  if(p[0]==='liveRealms'&&p[1]==='demo-operations'&&p.length===4&&
   (p[2]==='compensationCampaigns'||p[2]==='administration'&&p[3]==='activeCompensations')){
    add('liveViewGlobal/compensations',null,null,true);continue;
  }
  if(p[0]!=='liveRealms'||!realm(p[1]))continue;
  const r=p[1],kind=p[2];
  if(p.length===2){add(topic(r,'boards',String(shard(event))));continue;}
  if(kind==='chunks'&&p.length===6&&validChunk(p[3])&&p[4]==='land'){
   add(topic(r,'sectors',p[3]));
   add(topic(r,'boards',String(shard(w.path))));
   continue;
  }
  if(kind==='wildlife'&&p.length===4){const k=tileChunk(p[3]);if(k)add(topic(r,'sectors',k));continue;}
  // Expiry queue is the single canonical event per route (not one pulse per crossed sector).
  if(kind==='trafficExpiry'&&p.length===4){add(topic(r,'traffic',String(shard(w.path))),null,now+60_000);continue;}
  if(kind==='cityVisuals'||kind==='cityOwners'||kind==='chunks'||kind==='longTraffic')continue;
  if(boards.has(kind))add(topic(r,'boards',String(shard(w.path))));
 }
 return out;
}

// Direct read-model for land. No claim timestamp, operation ID, membership,
// contest participants, investment or other private fields cross the boundary.
import {checkLandBoard} from './worldLand';
import {checkContestIndex} from './landContests';
export type PublicLandView={version:1;revision:number;plots:{x:number;y:number;tag:string;flagLevel:number;development:number}[]};
export type PublicContestView={version:1;revision:number;points:{x:number;y:number}[]};
export function landViews(writes:ViewWrite[]):Map<string,PublicLandView|PublicContestView>{
 const out=new Map<string,PublicLandView|PublicContestView>();
 for(const w of writes){
  const p=w.path.split('/');
  if(p[0]!=='liveRealms'||!realm(p[1])||p.length!==6||p[2]!=='chunks'||!validChunk(p[3])||p[4]!=='land')continue;
  const [cx,cy]=p[3].split('_').map(Number);
  if(p[5]==='board'){
   const b=checkLandBoard(w.value??undefined,cx,cy);
   out.set(topic(p[1],'lands',p[3]),{version:1,revision:b.revision,plots:Object.values(b.plots).map(a=>({x:a.x,y:a.y,tag:a.tag,flagLevel:a.flagLevel,development:a.development??0}))});
  }else if(p[5]==='contests'){
   const b=checkContestIndex(w.value??undefined,cx,cy);
   out.set(topic(p[1],'contests',p[3]),{version:1,revision:b.revision,points:Object.values(b.items).map(a=>({x:a.x,y:a.y}))});
  }
 }
 return out;
}
