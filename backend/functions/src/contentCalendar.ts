// Reviewed, bounded event-calendar changes. Existing open/near-term windows are frozen.
import {checkCalendar,checkedWindow,defaultCalendar,windowId,type Calendar,type Window} from './occasions';
import {validOperator,campaignId} from './compensations';
import type {RoyalPatronage} from './royalPatronage';
import {validKingdom,type KingdomId} from './kingdoms';
export const NOTICE_MS=24*3600_000,DRAFT_TTL_MS=24*3600_000,HORIZON_MS=180*NOTICE_MS;
const fail=(code:string):never=>{throw Error('CONTENT_'+code);};
const int=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export type CalendarDraft={version:1;id:string;realm:KingdomId;issuer:string;createdAtMs:number;expectedRevision:number;requested:Window[];preview:Calendar};
export type Publication={version:1;draft:CalendarDraft;reviewer:string;publishedAtMs:number;calendar:Calendar};
const same=(a:Calendar,b:Calendar)=>a.revision===b.revision&&a.windows.length===b.windows.length&&a.windows.every((w,i)=>windowId(w)===windowId(b.windows[i]));
function future(input:unknown,now:number):Window[]{
 if(!Array.isArray(input)||input.length<1||input.length>24||!int(now)||now>Number.MAX_SAFE_INTEGER-HORIZON_MS)return fail('INVALID_SCHEDULE');
 const list=input.map(checkedWindow);
 if(list.some(w=>w.startAtMs<now+NOTICE_MS||w.endAtMs>now+HORIZON_MS))return fail('NOTICE_OR_HORIZON');
 return checkCalendar({version:1,revision:1,windows:list}).windows;
}
export function planCalendar(previous:Calendar|undefined,requested:unknown,expected:number,now:number,p?:RoyalPatronage):Calendar{
 if(!int(expected)||expected!==(previous?.revision??0)||!int(expected+1))return fail('REVISION_CONFLICT');
 const list=future(requested,now),old=previous?checkCalendar(previous).windows:defaultCalendar(now),live=p&&p.window.endAtMs>now?p:undefined;
 if(live&&list.some(w=>w.startAtMs<live.window.endAtMs&&w.endAtMs>live.window.startAtMs))return fail('PATRONAGE_PROTECTED');
 const keep=old.filter(w=>w.endAtMs>now&&(w.startAtMs<now+NOTICE_MS||live&&w.startAtMs<live.window.endAtMs&&w.endAtMs>live.window.startAtMs));
 return checkCalendar({version:1,revision:expected+1,windows:[...keep,...list].sort((a,b)=>a.startAtMs-b.startAtMs)});
}
export function newCalendarDraft(id:string,realm:KingdomId,issuer:string,expected:number,requested:unknown,now:number,previous:Calendar|undefined,p?:RoyalPatronage):CalendarDraft{
 if(!campaignId(id)||!validKingdom(realm)||!validOperator(issuer))return fail('INVALID_DRAFT');
 return {version:1,id,realm,issuer,createdAtMs:now,expectedRevision:expected,requested:future(requested,now),preview:planCalendar(previous,requested,expected,now,p)};
}
export function readCalendarDraft(raw:unknown,id:string,realm:KingdomId):CalendarDraft{
 const d=raw as CalendarDraft;
 if(!exact(d,['version','id','realm','issuer','createdAtMs','expectedRevision','requested','preview'])||d.version!==1||d.id!==id||!campaignId(id)||d.realm!==realm||!validKingdom(realm)||!validOperator(d.issuer)||!int(d.createdAtMs)||!int(d.expectedRevision))return fail('DRAFT_INTEGRITY');
 const r=future(d.requested,d.createdAtMs),preview=checkCalendar(d.preview);
 if(preview.revision!==d.expectedRevision+1||r.some(w=>!preview.windows.some(x=>windowId(w)===windowId(x))))return fail('DRAFT_INTEGRITY');
 return d;
}
export function publishCalendar(d:CalendarDraft,reviewer:string,now:number,previous:Calendar|undefined,p?:RoyalPatronage):Publication{
 if(!validOperator(reviewer)||reviewer===d.issuer)return fail('SEPARATION_REQUIRED');
 if(!int(now)||now<d.createdAtMs||now>=d.createdAtMs+DRAFT_TTL_MS)return fail('DRAFT_EXPIRED');
 const calendar=planCalendar(previous,d.requested,d.expectedRevision,now,p);
 // An event crossing the freeze threshold, expiring, or being sponsored after review began
 // invalidates the preview rather than silently changing the reviewed terms.
 if(!same(calendar,d.preview))return fail('PREVIEW_CHANGED');
 return {version:1,draft:d,reviewer,publishedAtMs:now,calendar};
}
export function readPublication(raw:unknown,id:string,realm:KingdomId):Publication{
 const p=raw as Publication;
 if(!exact(p,['version','draft','reviewer','publishedAtMs','calendar'])||p.version!==1||!validOperator(p.reviewer)||!int(p.publishedAtMs))return fail('PUBLICATION_INTEGRITY');
 const d=readCalendarDraft(p.draft,id,realm);
 if(p.reviewer===d.issuer||p.publishedAtMs<d.createdAtMs||p.publishedAtMs>=d.createdAtMs+DRAFT_TTL_MS||!same(checkCalendar(p.calendar),d.preview))return fail('PUBLICATION_INTEGRITY');
 return p;
}
