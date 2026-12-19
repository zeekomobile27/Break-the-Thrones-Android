// Virtual game compensation only. The player never supplies a reward, audience or amount.
import {ITEMS,type Item} from './catalog';
import {validKingdom,type KingdomId} from './kingdoms';
import type {Resources,State} from './engine';
import {createHash} from 'node:crypto';

export const COMPENSATION_RULES={maxActive:16,maxDurationMs:14*86400000,maxDelayMs:7*86400000,maxResource:1_000_000,maxResources:2_000_000,maxItems:50,historyLimit:32} as const;
export const COMPENSATION_ITEMS=Object.keys(ITEMS).filter(k=>k.startsWith('SPEED_')||k.startsWith('SHIELD_')||['XP_BOOK','HERO_XP_BOOK','FORGE_MATERIAL','REFINE_MATERIAL'].includes(k)) as Item[];
export const REASONS=['MAINTENANCE','SERVICE_INTERRUPTION','CORRECTION','KINGDOM_CELEBRATION'] as const;
export type Reason=typeof REASONS[number];
export type Scope='PLAYER'|'KINGDOM'|'ALL';
export type Reward={resources:Resources;items:Partial<Record<Item,number>>};
export type CampaignSpec={scope:Scope;realm:KingdomId|null;targetUid:string|null;reason:Reason;reward:Reward;delayMs:number;durationMs:number};
export type Campaign={version:1;id:string;spec:CampaignSpec;createdBy:string;createdAtMs:number;approvedBy:string|null;approvedAtMs:number|null;startsAtMs:number|null;endsAtMs:number|null;revokedBy:string|null;revokedAtMs:number|null;revision:number};
export type ActiveCampaigns={version:1;ids:{id:string;endsAtMs:number}[]};
export type CompensationReceipt={version:1;id:string;campaignId:string;claimedAtMs:number;acceptedRevision:number;scope:Scope;reason:Reason;reward:Reward;campaignDigest:string};
export type ClaimHistory={version:1;receipts:CompensationReceipt[]};
const fail=(code='INTEGRITY'):never=>{throw Error('COMPENSATION_'+code);};
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:unknown,keys:string[])=>map(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const int=(v:unknown,lo=0,hi=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi;
export const campaignId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(v)&&!/^__.*__$/.test(v);
export const validOperator=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{3,64}$/.test(v)&&!/^__.*__$/.test(v);
export const validUid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\/\u0000-\u001f\u007f]/.test(v)&&v!=='.'&&v!=='..'&&!/^__.*__$/.test(v);
const scopeValid=(v:unknown):v is Scope=>v==='PLAYER'||v==='KINGDOM'||v==='ALL';
const reasonValid=(v:unknown):v is Reason=>REASONS.includes(v as Reason);
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function checkReward(raw:unknown):Reward{
 const r=raw as Reward;
 if(!exact(r,['resources','items'])||!exact(r.resources,['wheat','iron','gold'])||!Object.values(r.resources).every(v=>int(v,0,COMPENSATION_RULES.maxResource))||Object.values(r.resources).reduce((n,v)=>n+v,0)>COMPENSATION_RULES.maxResources||!map(r.items))return fail();
 const entries=Object.entries(r.items);
 if(entries.some(([k,v])=>!COMPENSATION_ITEMS.includes(k as Item)||!int(v,1,COMPENSATION_RULES.maxItems))||entries.reduce((n,[,v])=>n+v,0)>COMPENSATION_RULES.maxItems||Object.values(r.resources).every(v=>!v)&&entries.length===0)return fail();
 return {resources:{wheat:r.resources.wheat,iron:r.resources.iron,gold:r.resources.gold},items:Object.fromEntries(entries.sort(([a],[b])=>a.localeCompare(b)))};
}
export function checkCampaignSpec(raw:unknown):CampaignSpec{
 const s=raw as CampaignSpec;
 if(!exact(s,['scope','realm','targetUid','reason','reward','delayMs','durationMs'])||!scopeValid(s.scope)||!reasonValid(s.reason)||!int(s.delayMs,0,COMPENSATION_RULES.maxDelayMs)||!int(s.durationMs,60000,COMPENSATION_RULES.maxDurationMs))return fail('INVALID_SPEC');
 if(s.scope==='PLAYER'?(!validUid(s.targetUid)||s.realm!==null):s.scope==='KINGDOM'?(!validKingdom(s.realm)||s.targetUid!==null):(s.realm!==null||s.targetUid!==null))return fail('INVALID_SPEC');
 let reward:Reward;try{reward=checkReward(s.reward);}catch{return fail('INVALID_SPEC');}
 return {scope:s.scope,realm:s.realm,targetUid:s.targetUid,reason:s.reason,reward,delayMs:s.delayMs,durationMs:s.durationMs};
}
export function newDraft(id:string,spec:unknown,actor:string,now:number):Campaign{
 if(!campaignId(id)||!validOperator(actor)||!int(now))return fail('INVALID_SPEC');
 return {version:1,id,spec:checkCampaignSpec(spec),createdBy:actor,createdAtMs:now,approvedBy:null,approvedAtMs:null,startsAtMs:null,endsAtMs:null,revokedBy:null,revokedAtMs:null,revision:0};
}
export function checkCampaign(raw:unknown,id:string):Campaign{
 const c=raw as Campaign;
 if(!exact(c,['version','id','spec','createdBy','createdAtMs','approvedBy','approvedAtMs','startsAtMs','endsAtMs','revokedBy','revokedAtMs','revision'])||c.version!==1||c.id!==id||!campaignId(id)||!validOperator(c.createdBy)||!int(c.createdAtMs)||!int(c.revision,0,2))return fail();
 let spec:CampaignSpec;try{spec=checkCampaignSpec(c.spec);}catch{return fail();}
 const approved=c.approvedBy!==null;
 if(approved?(!validOperator(c.approvedBy)||c.approvedBy===c.createdBy||!int(c.approvedAtMs,c.createdAtMs)||c.startsAtMs!==c.approvedAtMs+spec.delayMs||c.endsAtMs!==c.startsAtMs+spec.durationMs||!int(c.endsAtMs)):(c.approvedAtMs!==null||c.startsAtMs!==null||c.endsAtMs!==null))return fail();
 const revoked=c.revokedBy!==null;
 if(revoked?(!validOperator(c.revokedBy)||!int(c.revokedAtMs,c.approvedAtMs??c.createdAtMs)):(c.revokedAtMs!==null))return fail();
 if(c.revision!==Number(approved)+Number(revoked))return fail();
 return {...c,spec};
}
export function campaignDigest(c:Campaign){return hash([c.id,c.spec,c.createdBy,c.createdAtMs,c.approvedBy,c.approvedAtMs,c.startsAtMs,c.endsAtMs]);}
export function approveCampaign(c:Campaign,actor:string,now:number):Campaign{
 if(!validOperator(actor)||actor===c.createdBy) return fail('SEPARATION_REQUIRED');
 if(c.revokedBy!==null)return fail('REVOKED');
 if(c.approvedBy!==null){if(c.approvedBy!==actor)return fail('ALREADY_APPROVED');return c;}
 if(!int(now,c.createdAtMs)||!int(now+c.spec.delayMs+c.spec.durationMs))return fail();
 return {...c,approvedBy:actor,approvedAtMs:now,startsAtMs:now+c.spec.delayMs,endsAtMs:now+c.spec.delayMs+c.spec.durationMs,revision:1};
}
export function revokeCampaign(c:Campaign,actor:string,now:number):Campaign{
 if(!validOperator(actor)||!int(now,c.approvedAtMs??c.createdAtMs))return fail();
 if(c.revokedBy!==null){if(c.revokedBy!==actor)return fail('ALREADY_REVOKED');return c;}
 return {...c,revokedBy:actor,revokedAtMs:now,revision:c.revision+1};
}
export function campaignPhase(c:Campaign,now:number){return c.revokedBy!==null?'REVOKED':c.approvedAtMs===null?'DRAFT':now<c.startsAtMs!?'SCHEDULED':now>=c.endsAtMs!?'EXPIRED':'OPEN';}
export function checkActiveCampaigns(raw:unknown):ActiveCampaigns{
 if(raw===undefined)return {version:1,ids:[]};
 const a=raw as ActiveCampaigns;
 if(!exact(a,['version','ids'])||a.version!==1||!Array.isArray(a.ids)||a.ids.length>COMPENSATION_RULES.maxActive||a.ids.some(x=>!exact(x,['id','endsAtMs'])||!campaignId(x.id)||!int(x.endsAtMs))||new Set(a.ids.map(x=>x.id)).size!==a.ids.length)return fail();
 return a;
}
export function activeAfter(a:ActiveCampaigns,c:Campaign,now:number):ActiveCampaigns{
 const ids=a.ids.filter(x=>x.endsAtMs>now&&x.id!==c.id);
 if(c.approvedBy!==null&&c.revokedBy===null&&c.endsAtMs!>now)ids.push({id:c.id,endsAtMs:c.endsAtMs!});
 if(ids.length>COMPENSATION_RULES.maxActive)return fail('CAPACITY');
 return {version:1,ids:ids.sort((a,b)=>a.id.localeCompare(b.id))};
}
// Only one free inter-kingdom transfer currently exists. Its archived from-realm is
// necessary when a player moves after the approval cutoff. Future multi-transfer
// support must replace this helper with a verified interval history.
export function eligibility(c:Campaign,uid:string,s:State,formerRealm?:KingdomId){
 if(c.approvedAtMs===null)return false;
 if(c.spec.scope==='PLAYER')return c.spec.targetUid===uid;
 const k=s.kingdom;
 if(!k||k.assignedAtMs>c.approvedAtMs)return false;
 if(c.spec.scope==='ALL')return true;
 if(k.lastTransferAtMs!==null&&k.lastTransferAtMs>c.approvedAtMs){if(!formerRealm)return fail('RESIDENCE_HISTORY');return formerRealm===c.spec.realm;}
 return k.id===c.spec.realm;
}
export function receiptOf(c:Campaign,uid:string,now:number,acceptedRevision:number):CompensationReceipt{
 if(campaignPhase(c,now)!=='OPEN'||!validUid(uid)||!int(acceptedRevision,1))return fail();
 return {version:1,id:hash(['compensation-receipt-v1',c.id,uid]),campaignId:c.id,claimedAtMs:now,acceptedRevision,scope:c.spec.scope,reason:c.spec.reason,reward:c.spec.reward,campaignDigest:campaignDigest(c)};
}
export function checkReceipt(raw:unknown,uid:string,c:Campaign,revision:number):CompensationReceipt{
 const r=checkHistoryReceipt(raw,uid);
 if(r.campaignId!==c.id||r.scope!==c.spec.scope||r.reason!==c.spec.reason||r.campaignDigest!==campaignDigest(c)||JSON.stringify(r.reward)!==JSON.stringify(c.spec.reward)||r.acceptedRevision>revision||c.approvedAtMs===null||r.claimedAtMs<c.startsAtMs!||r.claimedAtMs>=c.endsAtMs!||c.revokedAtMs!==null&&r.claimedAtMs>c.revokedAtMs)return fail();
 return r;
}
function checkHistoryReceipt(raw:unknown,uid:string):CompensationReceipt{
 const r=raw as CompensationReceipt;
 if(!exact(r,['version','id','campaignId','claimedAtMs','acceptedRevision','scope','reason','reward','campaignDigest'])||r.version!==1||!campaignId(r.campaignId)||r.id!==hash(['compensation-receipt-v1',r.campaignId,uid])||!int(r.claimedAtMs)||!int(r.acceptedRevision,1)||!scopeValid(r.scope)||!reasonValid(r.reason)||typeof r.campaignDigest!=='string'||!/^[a-f0-9]{64}$/.test(r.campaignDigest))return fail();
 return {version:1,id:r.id,campaignId:r.campaignId,claimedAtMs:r.claimedAtMs,acceptedRevision:r.acceptedRevision,scope:r.scope,reason:r.reason,reward:checkReward(r.reward),campaignDigest:r.campaignDigest};
}
export function checkAuditReceipt(raw:unknown,id:string,c:Campaign):CompensationReceipt{
 const r=raw as CompensationReceipt;
 if(!exact(r,['version','id','campaignId','claimedAtMs','acceptedRevision','scope','reason','reward','campaignDigest'])||r.version!==1||typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||r.id!==id||r.campaignId!==c.id||r.scope!==c.spec.scope||r.reason!==c.spec.reason||r.campaignDigest!==campaignDigest(c)||!int(r.acceptedRevision,1)||!int(r.claimedAtMs)||c.approvedAtMs===null||r.claimedAtMs<c.startsAtMs!||r.claimedAtMs>=c.endsAtMs!||c.revokedAtMs!==null&&r.claimedAtMs>c.revokedAtMs||JSON.stringify(checkReward(r.reward))!==JSON.stringify(c.spec.reward))return fail();
 return {...r,reward:c.spec.reward};
}
export function checkClaimHistory(raw:unknown,uid:string):ClaimHistory{
 if(raw===undefined)return {version:1,receipts:[]};
 const h=raw as ClaimHistory;
 if(!exact(h,['version','receipts'])||h.version!==1||!Array.isArray(h.receipts)||h.receipts.length>COMPENSATION_RULES.historyLimit)return fail();
 const receipts=h.receipts.map(r=>checkHistoryReceipt(r,uid));
 if(new Set(receipts.map(r=>r.campaignId)).size!==receipts.length||receipts.some((r,i)=>i>0&&(r.claimedAtMs<receipts[i-1].claimedAtMs||r.acceptedRevision<=receipts[i-1].acceptedRevision)))return fail();
 return {version:1,receipts};
}
export function appendClaim(h:ClaimHistory,r:CompensationReceipt,uid:string){
 if(h.receipts.some(x=>x.campaignId===r.campaignId))return fail();
 return checkClaimHistory({version:1,receipts:[...h.receipts,r].slice(-COMPENSATION_RULES.historyLimit)},uid);
}
export function publicCampaign(c:Campaign,now:number,claimed:boolean){
 return {id:c.id,scope:c.spec.scope,reason:c.spec.reason,reward:c.spec.reward,startsAtMs:c.startsAtMs,endsAtMs:c.endsAtMs,phase:claimed?'CLAIMED':campaignPhase(c,now)};
}
