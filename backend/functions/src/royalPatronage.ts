// A king may sponsor one pre-defined public festival per reign, not create arbitrary rewards.
import {validId,validTag} from './alliance';
import {defaultCalendar,windowId,type Window} from './occasions';
export const PATRONAGE_NOTICE_MS=3600000;
export const PATRONAGE_TEMPLATES={HARVEST:'HARVEST_FAIR_V1',ROADS:'CARAVAN_FAIR_V1',SCHOLARSHIP:'SCHOLARS_FORUM_V1',COOPERATION:'BUILDERS_CONGRESS_V1'} as const;
export type PatronagePolicy=keyof typeof PATRONAGE_TEMPLATES;
export type PatronageTerm={weekId:number;tag:string;startsAtMs:number;untilMs:number};
export type RoyalPatronage={weekId:number;tag:string;issuedAtMs:number;issuedBy:string;policy:PatronagePolicy;original:Window;window:Window};
const fail=():never=>{throw Error('COURT_PATRONAGE_INTEGRITY');};
const exact=(x:unknown,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const int=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const validPolicy=(x:unknown):x is PatronagePolicy=>typeof x==='string'&&Object.hasOwn(PATRONAGE_TEMPLATES,x);
export function patronageSlot(term:PatronageTerm,now:number){
 if(!int(now)||now<term.startsAtMs||now>=term.untilMs)return null;
 return defaultCalendar(now).find(w=>w.startAtMs>=now+PATRONAGE_NOTICE_MS&&w.endAtMs<=term.untilMs)??null;
}
export function checkPatronage(raw:unknown,term:PatronageTerm):RoyalPatronage{
 const p=raw as RoyalPatronage;
 if(!exact(p,['weekId','tag','issuedAtMs','issuedBy','policy','original','window'])||p.weekId!==term.weekId||p.tag!==term.tag||!validTag(p.tag)||!int(p.issuedAtMs)||!validId(p.issuedBy)||!validPolicy(p.policy)||!exact(p.original,['template','startAtMs','endAtMs'])||!exact(p.window,['template','startAtMs','endAtMs']))return fail();
 const slot=patronageSlot(term,p.issuedAtMs);
 if(!slot||windowId(slot)!==windowId(p.original)||p.window.startAtMs!==slot.startAtMs||p.window.endAtMs!==slot.endAtMs||p.window.template!==PATRONAGE_TEMPLATES[p.policy]||p.window.template===slot.template)return fail();
 return p;
}
export function sponsorFestival(term:PatronageTerm,king:string,policy:unknown,now:number){
 const slot=patronageSlot(term,now);
 if(!slot||!validPolicy(policy)||PATRONAGE_TEMPLATES[policy]===slot.template)throw Error('COURT_PATRONAGE_UNAVAILABLE');
 return checkPatronage({weekId:term.weekId,tag:term.tag,issuedAtMs:now,issuedBy:king,policy,original:{...slot},window:{...slot,template:PATRONAGE_TEMPLATES[policy]}},term);
}
// An accepted slot is immutable; later administrative windows cannot erase it or overlap it.
export function sponsoredCalendar(calendar:Window[],p:RoyalPatronage|undefined,now:number){
 if(!p||now>=p.window.endAtMs)return calendar;
 const selected=p.window;return [...calendar.filter(w=>w.endAtMs<=selected.startAtMs||w.startAtMs>=selected.endAtMs),{...selected}].sort((a,b)=>a.startAtMs-b.startAtMs);
}
