// Server-owned admissions and immutable founding epochs. A slot counts a lifetime admission,
// including transfers; departing cannot reopen capacity or recycle realm identities.
import {KINGDOMS,MAX_KINGDOMS,validKingdom,type KingdomId} from './kingdoms';
import {access,type Env} from './stageAccess';
export type RegistryEntry={id:KingdomId;number:number;capacity:number;admitted:number;openedAtMs:number|null;origin:'LEGACY'|'FOUNDING'};
export type RealmRegistry={version:1;revision:number;capacity:number;entries:RegistryEntry[]};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const fail=(code='INTEGRITY'):never=>{throw Error('KINGDOM_REGISTRY_'+code);};
export function registryCapacity(env:Env):number|null{
 if(access(env).mode!=='STAGE'||env.BTT_STAGE_DYNAMIC_KINGDOMS!=='true')return null;
 const raw=env.BTT_STAGE_KINGDOM_CAPACITY??'500';
 if(!/^\d{1,3}$/.test(raw)||!int(Number(raw),2,500))return fail('CONFIG');
 return Number(raw);
}
export function checkedRegistry(raw:unknown,capacity:number,now:number):RealmRegistry{
 const r=raw as RealmRegistry;
 if(!int(now)||!int(capacity,2,500)||!exact(r,['version','revision','capacity','entries'])||r.version!==1||r.capacity!==capacity||!int(r.revision,1)||!Array.isArray(r.entries)||r.entries.length<1||r.entries.length>MAX_KINGDOMS)return fail();
 let last=0,founding=false,admissions=0;
 for(const [i,e] of r.entries.entries()){
  if(!exact(e,['id','number','capacity','admitted','openedAtMs','origin'])||e.number!==i+1||e.id!=='demo-realm-'+e.number||!validKingdom(e.id)||!int(e.capacity,2)||!int(e.admitted,0,e.capacity))return fail();
  if(e.origin==='LEGACY'){
   if(founding||i>=KINGDOMS.length||e.openedAtMs!==null||e.capacity<500)return fail();
  }else if(e.origin==='FOUNDING'){
   if(e.capacity!==capacity||!int(e.openedAtMs,last,now)||e.admitted===0)return fail();founding=true;last=e.openedAtMs;
  }else return fail();
  admissions+=e.admitted;
 }
 if(!int(admissions)||r.revision>admissions+1)return fail();
 return r;
}
export function bootstrapRegistry(capacity:number,legacy:readonly {exists:boolean;contributors:number}[]):RealmRegistry|null{
 if(!int(capacity,2,500)||legacy.length!==KINGDOMS.length||legacy.some(e=>!int(e.contributors)||typeof e.exists!=='boolean'||!e.exists&&e.contributors!==0))return fail();
 if(!legacy.some(e=>e.exists))return null;
 return {version:1,revision:1,capacity,entries:KINGDOMS.map((k,i)=>({...k,capacity:Math.max(k.capacity,legacy[i].contributors),admitted:legacy[i].contributors,openedAtMs:null,origin:'LEGACY'}))};
}
export function realmEntry(r:RealmRegistry,id:KingdomId):RegistryEntry{
 return r.entries.find(e=>e.id===id)??fail('NOT_OPEN');
}
export function admitRealm(r:RealmRegistry|null,capacity:number,now:number,destination?:KingdomId){
 if(r)checkedRegistry(r,capacity,now);
 const entries=r?structuredClone(r.entries):[];
 let e=destination?entries.find(e=>e.id===destination):entries.find(e=>e.admitted<e.capacity);
 if(destination&&!e)return fail('NOT_OPEN');
 if(!e){
  if(entries.length>=MAX_KINGDOMS)return fail('LIMIT');
  const number=entries.length+1;e={id:('demo-realm-'+number) as KingdomId,number,capacity,admitted:0,openedAtMs:now,origin:'FOUNDING'};entries.push(e);
 }
 if(e.admitted>=e.capacity)throw Error('KINGDOM_CAPACITY');
 e.admitted++;
 return {id:e.id,registry:checkedRegistry({version:1,revision:(r?.revision??0)+1,capacity,entries},capacity,now),created:!r?.entries.some(x=>x.id===e!.id)};
}
