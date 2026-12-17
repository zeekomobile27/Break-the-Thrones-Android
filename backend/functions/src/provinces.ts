// Original fictional regional charter works. The server owns all ledgers, costs and time.
// No player-to-player transfers, randomized rewards, expiry or real-money entry.
import type {State,Resources} from './engine';
import type {Gift} from './civic';
import type {Counter} from './activities';
import {realmLevelForState} from './realm';
import {validCoord} from './world';
import {REGION_SIZE,REGION_COUNT,regionAt} from './logistics';

export const PROVINCE_SIZE=REGION_SIZE, PROVINCE_COUNT=REGION_COUNT;
export type ProvinceMode='PERSONAL'|'SHARED';
type Property='BUILD'|'WHEAT'|'RESEARCH'|'HEAL';
type Stage={castle:number;realm:number;activity:number;orders:number;durationMs:number;cost:Resources;reward:Gift};
type Work={id:string;counter:Counter;property:Property;stages:readonly Stage[]};
const res=(wheat:number,iron:number,gold:number):Resources=>({wheat,iron,gold});
const st=(castle:number,realm:number,activity:number,orders:number,minutes:number,w:number,i:number,g:number,item:Gift['items']):Stage=>({castle,realm,activity,orders,durationMs:minutes*60000,cost:res(w,i,g),reward:{resources:res(Math.floor(w/2),Math.floor(i/2),Math.floor(g/2)),items:item}});
export const PROVINCE_WORKS:readonly Work[]=[
 {id:'ROADS_V1',counter:'explore',property:'BUILD',stages:[
  st(2,1,1,2,5,600,300,100,{SPEED_BUILD_15M:1}),st(5,3,4,3,20,2000,1200,500,{SPEED_BUILD_15M:2}),st(10,8,12,4,60,6500,4000,1500,{DEVELOPMENT_MEDAL:1}),st(15,15,30,5,180,18000,12000,4000,{DEVELOPMENT_MEDAL:2})]},
 {id:'IRRIGATION_V1',counter:'collect',property:'WHEAT',stages:[
  st(2,1,1500,2,5,500,400,100,{SPEED_5M:1}),st(5,3,10000,3,20,1800,1800,400,{SPEED_30M:1}),st(10,8,40000,4,60,5500,6000,1200,{FORGE_MATERIAL:2}),st(15,15,100000,5,180,15000,17000,3500,{DEVELOPMENT_MEDAL:2})]},
 {id:'ARCHIVE_V1',counter:'research',property:'RESEARCH',stages:[
  st(3,2,1,2,5,400,600,150,{HERO_XP_BOOK:1}),st(6,4,3,3,25,1800,2400,600,{SPEED_RESEARCH_15M:2}),st(11,9,8,4,75,5500,7000,1800,{REFINE_MATERIAL:2}),st(16,16,18,5,210,14000,19000,4500,{DEVELOPMENT_MEDAL:2})]},
 {id:'CLINIC_V1',counter:'build',property:'HEAL',stages:[
  st(3,2,2,2,5,500,500,150,{SPEED_5M:2}),st(6,4,6,3,25,2200,1800,500,{SPEED_HEAL_15M:1}),st(11,9,18,4,75,6500,5000,1500,{SPEED_HEAL_15M:3}),st(16,16,40,5,210,19000,14000,4000,{DEVELOPMENT_MEDAL:2})]}
];
const keys=['wheat','iron','gold'] as const;
const integer=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(v:unknown,fields:string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function need(ok:unknown,reason='PROVINCE_INTEGRITY'):asserts ok{if(!ok)throw Error(reason);}
export const validProvince=(p:unknown):p is number=>integer(p,0,PROVINCE_COUNT-1);
export const provinceWork=(id:unknown)=>PROVINCE_WORKS.find(w=>w.id===id);
export function provinceAt(x:number,y:number){need(validCoord(x)&&validCoord(y),'INVALID_PROVINCE');return regionAt(x,y);}
export function provinceBounds(region:number){need(validProvince(region),'INVALID_PROVINCE');const x=(region%4)*PROVINCE_SIZE,y=Math.floor(region/4)*PROVINCE_SIZE;return {minX:x,maxX:x+249,minY:y,maxY:y+249};}
export const provinceDirectory=()=>Array.from({length:PROVINCE_COUNT},(_,region)=>({region,...provinceBounds(region)}));
type StageRecord={orders:number;firstAtMs:number;lastAtMs:number;readyAtMs:number};
export type ProvinceLedger={region:number;mode:ProvinceMode;revision:number;works:Record<string,StageRecord[]>};
type Entry={region:number;pledgedAtMs:number;claimedAtMs:number|null};
export type ProvincePlayer={mode:ProvinceMode;entries:Record<string,Entry>;local?:ProvinceLedger};
export type ProvinceCommand={type:'PLEDGE'|'CLAIM';region:number;work:string;tier:number};
const key=(work:string,tier:number)=>work+':'+tier;
const limit=(m:ProvinceMode,d:Stage)=>m==='PERSONAL'?1:d.orders;
export function emptyProvince(region:number,mode:ProvinceMode):ProvinceLedger{need(validProvince(region)&&(mode==='PERSONAL'||mode==='SHARED'));return {region,mode,revision:0,works:Object.fromEntries(PROVINCE_WORKS.map(w=>[w.id,[]]))};}
export function checkProvince(raw:unknown,region:number,mode:ProvinceMode):ProvinceLedger{
 need(exact(raw,['region','mode','revision','works'])&&raw.region===region&&raw.mode===mode&&integer(raw.revision,0,256)&&exact(raw.works,PROVINCE_WORKS.map(w=>w.id)));
 let total=0;
 for(const w of PROVINCE_WORKS){const rows=raw.works[w.id];need(Array.isArray(rows)&&rows.length<=w.stages.length);let priorEnd=0;
  for(let i=0;i<rows.length;i++){const r=rows[i],d=w.stages[i],target=limit(mode,d);
   need(exact(r,['orders','firstAtMs','lastAtMs','readyAtMs'])&&integer(r.orders,1,target)&&integer(r.firstAtMs,priorEnd)&&integer(r.lastAtMs,r.firstAtMs)&&integer(r.readyAtMs));
   need((r.orders===target&&r.readyAtMs===r.lastAtMs+d.durationMs)||(r.orders<target&&r.readyAtMs===0&&i===rows.length-1));
   if(r.orders===1)need(r.firstAtMs===r.lastAtMs);
   priorEnd=r.readyAtMs;total+=r.orders;
  }
 }
 need(total===raw.revision);return raw as unknown as ProvinceLedger;
}
export function parseProvinceCommand(raw:unknown):ProvinceCommand{
 need(exact(raw,['type','region','work','tier'])&&(raw.type==='PLEDGE'||raw.type==='CLAIM')&&validProvince(raw.region)&&!!provinceWork(raw.work)&&integer(raw.tier,1,4),'INVALID_PROVINCE_COMMAND');
 return {type:raw.type as ProvinceCommand['type'],region:raw.region as number,work:raw.work as string,tier:raw.tier as number};
}
export function checkProvincePlayer(s:State,expected?:ProvinceMode){
 const data=s.province;
 if(data===undefined)return;
 need(s.home&&validCoord(s.home.x)&&validCoord(s.home.y)&&map(data)&&(data.mode==='PERSONAL'||data.mode==='SHARED')&&(!expected||data.mode===expected)&&map(data.entries));
 need(exact(data,data.mode==='PERSONAL'?['mode','entries','local']:['mode','entries']));
 const entries=data.entries;need(Object.keys(entries).length<=16);
 for(const [k,e] of Object.entries(entries)){
  const [id,t,...rest]=k.split(':'),w=provinceWork(id),tier=Number(t);need(!rest.length&&w&&integer(tier,1,4)&&key(id,tier)===k&&exact(e,['region','pledgedAtMs','claimedAtMs'])&&validProvince(e.region)&&integer(e.pledgedAtMs,0,s.production.atMs)&&(e.claimedAtMs===null||integer(e.claimedAtMs,e.pledgedAtMs+w.stages[tier-1].durationMs,s.production.atMs)));
  // A player may join higher communal levels independently. Each stage can be pledged only once realm-wide.
  need(s.buildings.CASTLE>=w.stages[tier-1].castle&&(s.activities?.counts[w.counter]??0)>=w.stages[tier-1].activity);
 }
 if(data.mode==='PERSONAL'){
  const region=provinceAt(s.home.x,s.home.y),ledger=checkProvince(data.local,region,'PERSONAL');
  need(Object.keys(entries).length===ledger.revision);
  for(const w of PROVINCE_WORKS)for(const [i,r] of ledger.works[w.id].entries()){
   const e=entries[key(w.id,i+1)];need(e&&e.region===region&&e.pledgedAtMs===r.firstAtMs&&(e.claimedAtMs===null||e.claimedAtMs>=r.readyAtMs));
  }
 }
}
export function localProvince(s:State){if(!s.home)return null;const region=provinceAt(s.home.x,s.home.y);return s.province?.mode==='PERSONAL'?checkProvince(s.province.local,region,'PERSONAL'):emptyProvince(region,'PERSONAL');}
const entries=(s:State)=>s.province?.entries??{};
const funded=(r:StageRecord|undefined,now:number)=>!!r&&r.readyAtMs>0&&r.readyAtMs<=now;
function blockers(s:State,l:ProvinceLedger,w:Work,tier:number,now:number){
 const d=w.stages[tier-1],rows=l.works[w.id],r=rows[tier-1],own=entries(s)[key(w.id,tier)],result:string[]=[];
 if(!s.home)result.push('JOIN_WORLD_REQUIRED');
 if(own)result.push('PROVINCE_ALREADY_PLEDGED');
 if(tier>1&&!funded(rows[tier-2],now))result.push('PROVINCE_PREVIOUS_REQUIRED');
 if(r&&r.orders>=limit(l.mode,d))result.push('PROVINCE_STAGE_FUNDED');
 if(s.buildings.CASTLE<d.castle)result.push('CASTLE_LEVEL_REQUIRED');
 if(realmLevelForState(s)<d.realm)result.push('REALM_LEVEL_REQUIRED');
 if((s.activities?.counts[w.counter]??0)<d.activity)result.push('PROVINCE_ACTIVITY_REQUIRED');
 if(keys.some(k=>s.resources[k]<d.cost[k]))result.push('INSUFFICIENT_RESOURCES');
 return result;
}
export function provinceView(s:State,l:ProvinceLedger,now:number){
 checkProvince(l,l.region,l.mode);checkProvincePlayer(s,l.mode);
 return {mode:l.mode,region:l.region,bounds:provinceBounds(l.region),revision:l.revision,home:s.home?provinceAt(s.home.x,s.home.y):null,serverTimeMs:now,
  directory:provinceDirectory(),participations:Object.entries(entries(s)).map(([k,e])=>({work:k.split(':')[0],tier:Number(k.split(':')[1]),...e})),
  works:PROVINCE_WORKS.map(w=>({id:w.id,counter:w.counter,property:w.property,stages:w.stages.map((d,i)=>{
   const tier=i+1,r=l.works[w.id][i],own=entries(s)[key(w.id,tier)],b=blockers(s,l,w,tier,now);
   if(own?.region===l.region){need(r&&own.pledgedAtMs>=r.firstAtMs&&own.pledgedAtMs<=r.lastAtMs&&(own.claimedAtMs===null||(r.readyAtMs>0&&own.claimedAtMs>=r.readyAtMs)));}
   return {tier,...d,target:limit(l.mode,d),fundedOrders:r?.orders??0,readyAtMs:r?.readyAtMs??0,phase:funded(r,now)?'COMPLETE':r?.readyAtMs?'BUILDING':i>0&&!funded(l.works[w.id][i-1],now)?'LOCKED':'FUNDING',
    own:own??null,activityProgress:s.activities?.counts[w.counter]??0,blockers:b,canPledge:b.length===0,canClaim:own?.region===l.region&&own.claimedAtMs===null&&funded(r,now)};
  })}))};
}
export function provinceBonuses(s:State){return PROVINCE_WORKS.map(w=>({property:w.property,value:w.stages.reduce((n,_,i)=>n+(entries(s)[key(w.id,i+1)]?.claimedAtMs!=null?1:0),0),source:'PROVINCE:'+w.id}));}
export function provinceTransition(s:State,l:ProvinceLedger,raw:unknown,now:number){
 const a=parseProvinceCommand(raw);need(integer(now)&&a.region===l.region);checkProvince(l,a.region,l.mode);checkProvincePlayer(s,l.mode);
 need(s.home,'JOIN_WORLD_REQUIRED');
 if(l.mode==='PERSONAL')need(a.region===provinceAt(s.home.x,s.home.y),'INVALID_PROVINCE');
 const w=provinceWork(a.work)!,d=w.stages[a.tier-1],k=key(w.id,a.tier),rows=l.works[w.id],old=rows[a.tier-1];
 const ledger=structuredClone(l),p:ProvincePlayer=structuredClone(s.province??{mode:l.mode,entries:{}}),rowsNext=ledger.works[w.id];
 if(a.type==='PLEDGE'){
  const b=blockers(s,l,w,a.tier,now);need(!b.length,b[0]);
  need(!old||now>=old.lastAtMs,'PROVINCE_TIME_CHANGED');
  const total=(old?.orders??0)+1;
  rowsNext[a.tier-1]={orders:total,firstAtMs:old?.firstAtMs??now,lastAtMs:now,readyAtMs:total===limit(l.mode,d)?now+d.durationMs:0};
  ledger.revision++;p.entries[k]={region:l.region,pledgedAtMs:now,claimedAtMs:null};
 }else{
  const e=p.entries[k];need(e&&e.region===l.region&&e.claimedAtMs===null,'PROVINCE_REWARD_UNAVAILABLE');
  need(old&&e.pledgedAtMs>=old.firstAtMs&&e.pledgedAtMs<=old.lastAtMs,'PROVINCE_INTEGRITY');
  need(funded(old,now),'PROVINCE_NOT_COMPLETE');e.claimedAtMs=now;
 }
 if(l.mode==='PERSONAL')p.local=ledger;
 return {ledger,player:p,cost:a.type==='PLEDGE'?structuredClone(d.cost):res(0,0,0),gift:a.type==='CLAIM'?structuredClone(d.reward):null};
}
