import type {Resources} from './engine';
import {exactFields} from './integrity';
import {validTag} from './alliance';

/** Cooperative construction. All amounts are virtual game resources, not purchases.
 * No withdrawal, player-to-player transfer, random reward or personal power bonus. */
export const RESOURCE_KEYS=['wheat','iron','gold'] as const;
export type Resource=typeof RESOURCE_KEYS[number];
const PROJECTS=[
 {id:'GRANARY',realm:1,previous:null,base:{wheat:20000,iron:12000,gold:4000}},
 {id:'CARAVANSERAI',realm:10,previous:'GRANARY',base:{wheat:80000,iron:60000,gold:20000}},
 {id:'LIBRARY',realm:20,previous:'CARAVANSERAI',base:{wheat:240000,iron:180000,gold:60000}},
] as const;
export type ProjectId=typeof PROJECTS[number]['id'];
const ids=PROJECTS.map(p=>p.id);
export const MAX_DONATION=100000;
const zero=():Resources=>({wheat:0,iron:0,gold:0});
const fail=(reason:string):never=>{throw Error('ALLIANCE_'+reason);};
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
function projectId(x:unknown):x is ProjectId{return typeof x==='string'&&ids.includes(x as ProjectId);}
function resource(x:unknown):x is Resource{return typeof x==='string'&&RESOURCE_KEYS.includes(x as Resource);}
function amounts(x:unknown):x is Resources{return exactFields(x,RESOURCE_KEYS)&&RESOURCE_KEYS.every(k=>int(x[k]));}
export type Progress={completed:number;funded:Resources};
export type Ledger={tag:string;revision:number;projects:Record<ProjectId,Progress>};
export type Personal={tag:string;total:Resources};
export type Donation={tag:string;project:ProjectId;stage:number;resource:Resource;amount:number;expectedRevision:number};
export const emptyProjects=(tag:string):Ledger=>({tag,revision:0,projects:{GRANARY:{completed:0,funded:zero()},CARAVANSERAI:{completed:0,funded:zero()},LIBRARY:{completed:0,funded:zero()}}});
export const emptyPersonal=(tag:string):Personal=>({tag,total:zero()});
export function terms(project:ProjectId,stage:number):Resources{
 const p=PROJECTS.find(p=>p.id===project);if(!p||!int(stage,1,3))return fail('INVALID_PROJECT_COMMAND');
 return {wheat:p.base.wheat*stage**2,iron:p.base.iron*stage**2,gold:p.base.gold*stage**2};
}
export function parseDonation(raw:unknown):Donation{
 if(!exactFields(raw,['tag','project','stage','resource','amount','expectedRevision'])||!validTag(raw.tag)||!projectId(raw.project)||!int(raw.stage,1,3)||!resource(raw.resource)||!int(raw.amount,1,MAX_DONATION)||!int(raw.expectedRevision))return fail('INVALID_PROJECT_COMMAND');
 return {tag:raw.tag,project:raw.project,stage:raw.stage,resource:raw.resource,amount:raw.amount,expectedRevision:raw.expectedRevision};
}
export function checkProjects(raw:unknown,tag:string):Ledger{
 if(!validTag(tag)||!exactFields(raw,['tag','revision','projects'])||raw.tag!==tag||!int(raw.revision)||!exactFields(raw.projects,ids))return fail('PROJECT_INTEGRITY');
 let completed=0, funding=0;
 for(const p of PROJECTS){const s=raw.projects[p.id];
  if(!exactFields(s,['completed','funded'])||!int(s.completed,0,3)||!amounts(s.funded))return fail('PROJECT_INTEGRITY');
  const cost=s.completed===3?zero():terms(p.id,s.completed+1);
  const funded=s.funded;
  if(RESOURCE_KEYS.some(k=>funded[k]>cost[k])||(s.completed<3&&RESOURCE_KEYS.every(k=>funded[k]===cost[k])))return fail('PROJECT_INTEGRITY');
  const hasProgress=s.completed>0||RESOURCE_KEYS.some(k=>funded[k]>0);
  if(hasProgress&&p.previous&&(raw.projects[p.previous] as Progress)?.completed!==3)return fail('PROJECT_INTEGRITY');
  completed+=s.completed;funding+=RESOURCE_KEYS.reduce((n,k)=>n+funded[k],0);
 }
 if(raw.revision<completed||(raw.revision===0&&(completed>0||funding>0)))return fail('PROJECT_INTEGRITY');
 return raw as Ledger;
}
function lifetime(l:Ledger):Resources{
 const total=zero();for(const p of PROJECTS){const x=l.projects[p.id];for(let n=1;n<=x.completed;n++){const c=terms(p.id,n);for(const k of RESOURCE_KEYS)total[k]+=c[k];}for(const k of RESOURCE_KEYS)total[k]+=x.funded[k];}return total;
}
export function checkPersonal(raw:unknown,l:Ledger):Personal{
 if(!exactFields(raw,['tag','total'])||raw.tag!==l.tag||!amounts(raw.total))return fail('PROJECT_INTEGRITY');
 const total=raw.total,all=lifetime(l);if(RESOURCE_KEYS.some(k=>total[k]>all[k]))return fail('PROJECT_INTEGRITY');return raw as Personal;
}
function open(l:Ledger,id:ProjectId,realm:number){const p=PROJECTS.find(p=>p.id===id)!;return realm>=p.realm&&(!p.previous||l.projects[p.previous].completed===3);}
export function projectView(l:Ledger,p:Personal,realm:number){
 checkProjects(l,l.tag);checkPersonal(p,l);if(!int(realm,1,100))return fail('PROJECT_INTEGRITY');
 return {tag:l.tag,revision:l.revision,level:1+PROJECTS.reduce((n,x)=>n+l.projects[x.id].completed,0),maxLevel:10,maxDonation:MAX_DONATION,personalTotal:p.total,allianceTotal:lifetime(l),projects:PROJECTS.map(x=>{
  const s=l.projects[x.id],stage=s.completed===3?null:s.completed+1,cost=stage===null?zero():terms(x.id,stage);
  return {id:x.id,realmRequired:x.realm,previous:x.previous,completed:s.completed,stage,unlocked:open(l,x.id,realm),cost,funded:s.funded,remaining:{wheat:cost.wheat-s.funded.wheat,iron:cost.iron-s.funded.iron,gold:cost.gold-s.funded.gold}};
 })};
}
export function contribute(old:Ledger,personal:Personal,balance:Resources,raw:Donation,realm:number){
 const c=parseDonation(raw);checkProjects(old,c.tag);checkPersonal(personal,old);if(!amounts(balance)||!int(realm,1,100)||old.revision>=Number.MAX_SAFE_INTEGER)return fail('PROJECT_INTEGRITY');
 if(!open(old,c.project,realm))return fail('PROJECT_LOCKED');
 const l=structuredClone(old),p=structuredClone(personal),s=l.projects[c.project];
 if(s.completed===3||c.stage!==s.completed+1)return fail('PROJECT_STAGE_CHANGED');
 const cost=terms(c.project,c.stage),k=c.resource;
 if(c.amount>cost[k]-s.funded[k])return fail('PROJECT_OVERFUND');
 if(c.amount>balance[k])return fail('PROJECT_INSUFFICIENT_RESOURCES');
 const resources={...balance,[k]:balance[k]-c.amount};s.funded[k]+=c.amount;p.total[k]+=c.amount;l.revision++;
 const completed=RESOURCE_KEYS.every(r=>s.funded[r]===cost[r]);if(completed){s.completed++;s.funded=zero();}
 checkProjects(l,c.tag);checkPersonal(p,l);
 return {ledger:l,personal:p,resources,completed};
}
