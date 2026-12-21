import {validWorkJobId} from './personnelPlan';
import {validId,validTag,type Guild} from './alliance';
import {exactFields} from './integrity';
import {settle,type State,type Job} from './engine';
export const HELP_LIMIT=5, HELP_STEP_MS=60000;
const kinds=new Set(['BUILD','HAZM','FORTIFICATION','FORTIFICATION_REPAIR','HEAL','HEAL_GROUP','RESEARCH','ACADEMY','HERITAGE']);
export type HelpEntry={ownerId:string;ownerUid:string;joinedAtMs:number;jobId:string;kind:string;target:string;deadline:number;budgetMs:number;usedMs:number;helpers:string[]};
export type HelpBoard={tag:string;entries:HelpEntry[]};
const fail=(s:string):never=>{throw Error('ALLIANCE_HELP_'+s);};
const int=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const str=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=max;
export const validJobId=validWorkJobId;
export const emptyHelp=(tag:string):HelpBoard=>({tag,entries:[]});
export function checkHelp(raw:unknown,tag:string):HelpBoard{
 if(!validTag(tag)||!exactFields(raw,['tag','entries'])||raw.tag!==tag||!Array.isArray(raw.entries)||raw.entries.length>50)return fail('INTEGRITY');
 const owners=new Set<string>();
 for(const e of raw.entries){
  if(!exactFields(e,['ownerId','ownerUid','joinedAtMs','jobId','kind','target','deadline','budgetMs','usedMs','helpers'])||!validId(e.ownerId)||owners.has(e.ownerId)||!str(e.ownerUid,128)||e.ownerUid.includes('/')||!int(e.joinedAtMs)||!validJobId(e.jobId)||typeof e.kind!=='string'||!kinds.has(e.kind)||!str(e.target,100)||!int(e.deadline)||!int(e.budgetMs)||e.budgetMs<1||e.budgetMs>HELP_LIMIT*HELP_STEP_MS||!int(e.usedMs)||e.usedMs>e.budgetMs||!Array.isArray(e.helpers)||e.helpers.length>HELP_LIMIT||e.helpers.some(h=>!validId(h)||h===e.ownerId)||new Set(e.helpers).size!==e.helpers.length||e.usedMs<e.helpers.length||e.usedMs>e.helpers.length*HELP_STEP_MS)return fail('INTEGRITY');
  owners.add(e.ownerId);
 }
 return raw as HelpBoard;
}
export function activeHelp(board:HelpBoard,guild:Guild,now:number){
 return checkHelp(board,guild.tag).entries.filter(e=>e.deadline>now&&guild.members.some(m=>m.id===e.ownerId&&m.joinedAtMs===e.joinedAtMs));
}
export function helpView(board:HelpBoard,guild:Guild,actor:string,now:number){
 return activeHelp(board,guild,now).map(({ownerUid,...e})=>({ownerId:e.ownerId,jobId:e.jobId,kind:e.kind,target:e.target,deadline:e.deadline,budgetMs:e.budgetMs,usedMs:e.usedMs,helpCount:e.helpers.length,helpLimit:HELP_LIMIT,canHelp:e.ownerId!==actor&&!e.helpers.includes(actor)&&e.helpers.length<HELP_LIMIT&&e.usedMs<e.budgetMs}));
}
export function openHelp(board:HelpBoard,guild:Guild,ownerId:string,ownerUid:string,job:Job,now:number):HelpBoard{
 const member=guild.members.find(m=>m.id===ownerId);if(!member)return fail('NOT_MEMBER');
 if(!kinds.has(job.kind)||job.endsAtMs<=now||job.startsAtMs>now||!validJobId(job.id))return fail('JOB_UNAVAILABLE');
 const budgetMs=Math.min(HELP_LIMIT*HELP_STEP_MS,Math.floor((job.endsAtMs-job.startsAtMs)/10));if(budgetMs<1)return fail('JOB_UNAVAILABLE');
 const entries=activeHelp(board,guild,now).filter(e=>e.ownerId!==ownerId);
 entries.push({ownerId,ownerUid,joinedAtMs:member.joinedAtMs,jobId:job.id,kind:job.kind,target:job.target,deadline:job.endsAtMs,budgetMs,usedMs:0,helpers:[]});
 return checkHelp({tag:guild.tag,entries},guild.tag);
}
export function applyHelp(old:State,e:HelpEntry,helper:string,now:number){
 if(!validId(helper)||helper===e.ownerId)return fail('SELF');
 if(e.helpers.includes(helper))return {state:old,entry:e,replayed:true,reducedMs:0};
 if(e.helpers.length>=HELP_LIMIT||e.usedMs>=e.budgetMs)return fail('LIMIT');
 if(now>=e.deadline||now<old.production.atMs)return fail('JOB_UNAVAILABLE');
 const state=structuredClone(settle(old,now)),job=state.jobs.find(j=>j.id===e.jobId);
 if(!job||job.kind!==e.kind||job.target!==e.target||job.endsAtMs<=now)return fail('JOB_UNAVAILABLE');
 const reducedMs=Math.min(HELP_STEP_MS,e.budgetMs-e.usedMs,job.endsAtMs-now);
 job.endsAtMs-=reducedMs;
 const next=settle(state,now);next.revision=old.revision+1;
 return {state:next,entry:{...e,deadline:job.endsAtMs,usedMs:e.usedMs+reducedMs,helpers:[...e.helpers,helper]},replayed:false,reducedMs};
}
