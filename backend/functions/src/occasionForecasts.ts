// Bounded server-owned projection of existing accepted work at the occasion cutoff.
// Unlike actual personal achievements a projection may decrease after cancellation.
import {checkedWindow,windowId,COMMUNITY_TARGETS,type Enrollment,type Window} from './occasions';
import {validKingdom,type KingdomId} from './kingdoms';
export const OCCASION_FORECAST_LIMIT=500,OCCASION_DEADLINE_BATCH=20;
type Mark={joinedAtMs:number;actual:number;projected:number};
export type OccasionForecast={id:string;realm:KingdomId;window:Window;revision:number;marks:Record<string,Mark>;runAtMs:number;attempts:number};
export type OccasionFinal={id:string;realm:KingdomId;window:Window;closedAtMs:number;participants:number;tiers:[number,number,number];revision:number};
const fail=():never=>{throw Error('OCCASION_FORECAST_INTEGRITY');};
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:unknown,keys:string[])=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const int=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const hash=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const identity=(w:Window)=>({template:w.template,startAtMs:w.startAtMs,endAtMs:w.endAtMs});
function verifyWindow(w:Window,id:string){if(windowId(checkedWindow(w))!==id)return fail();}
export function checkOccasionForecast(raw:unknown,id:string,realm:KingdomId):OccasionForecast{
 const f=raw as OccasionForecast;
 if(!exact(f,['id','realm','window','revision','marks','runAtMs','attempts'])||f.id!==id||f.realm!==realm||!validKingdom(realm)||!plain(f.marks)||Object.keys(f.marks).length>OCCASION_FORECAST_LIMIT||!int(f.revision,Object.keys(f.marks).length)||!int(f.attempts,0,10))return fail();
 verifyWindow(f.window,id);if(!int(f.runAtMs,f.window.endAtMs))return fail();
 for(const [k,m] of Object.entries(f.marks))if(!hash(k)||!exact(m,['joinedAtMs','actual','projected'])||!int(m.joinedAtMs,f.window.startAtMs,f.window.endAtMs-1)||!int(m.actual,0,3)||!int(m.projected,m.actual,3))return fail();
 return f;
}
export function updateOccasionForecast(raw:OccasionForecast|undefined,realm:KingdomId,e:Enrollment,id:string,projected:number,now:number){
 if(!hash(id)||!int(now,e.joinedAtMs,e.endAtMs-1)||!int(e.achieved,0,3)||!int(projected,e.achieved,3))return fail();
 const event=e.id,w=identity(e);verifyWindow(w,event);
 const f=raw?checkOccasionForecast(raw,event,realm):{id:event,realm,window:w,revision:0,marks:{},runAtMs:w.endAtMs,attempts:0};
 const prior=f.marks[id];
 if(prior&&(prior.joinedAtMs!==e.joinedAtMs||prior.actual>e.achieved))return fail();
 if(!prior&&Object.keys(f.marks).length>=OCCASION_FORECAST_LIMIT)throw Error('OCCASION_FORECAST_LIMIT');
 if(prior&&prior.actual===e.achieved&&prior.projected===projected)return {forecast:f,changed:false};
 return {forecast:checkOccasionForecast({...f,revision:f.revision+1,marks:{...f.marks,[id]:{joinedAtMs:e.joinedAtMs,actual:e.achieved,projected}}},event,realm),changed:true};
}
function totals(f:OccasionForecast){const rows=Object.values(f.marks),sum=(key:'actual'|'projected')=>[1,2,3].map(i=>rows.filter(m=>m[key]>=i).length) as [number,number,number];return {participants:rows.length,actual:sum('actual'),projected:sum('projected')};}
export function closeOccasionForecast(f:OccasionForecast,now:number):OccasionFinal{
 checkOccasionForecast(f,f.id,f.realm);if(now<f.window.endAtMs)throw Error('OCCASION_FORECAST_NOT_READY');
 const t=totals(f);return checkOccasionFinal({id:f.id,realm:f.realm,window:f.window,closedAtMs:f.window.endAtMs,participants:t.participants,tiers:t.projected,revision:f.revision},f.id,f.realm);
}
export function checkOccasionFinal(raw:unknown,id:string,realm:KingdomId):OccasionFinal{
 const a=raw as OccasionFinal;
 if(!exact(a,['id','realm','window','closedAtMs','participants','tiers','revision'])||a.id!==id||a.realm!==realm||!validKingdom(realm)||!int(a.participants,0,OCCASION_FORECAST_LIMIT)||!int(a.revision,a.participants)||!Array.isArray(a.tiers)||a.tiers.length!==3)return fail();
 verifyWindow(a.window,id);if(a.closedAtMs!==a.window.endAtMs)return fail();
 let max=a.participants;for(const n of a.tiers){if(!int(n,0,max))return fail();max=n;}
 return a;
}
export function retryOccasionForecast(f:OccasionForecast,now:number){const attempts=Math.min(10,f.attempts+1);return {...f,attempts,runAtMs:Math.max(now,f.window.endAtMs)+Math.min(900000,30000*2**(attempts-1))};}
export function forecastView(f:OccasionForecast|null,a:OccasionFinal|null,now:number){
 if(f&&a)return fail();
 if(a)return {id:a.id,status:'FINALIZED',participants:a.participants,tiers:a.tiers,closedAtMs:a.closedAtMs,milestones:a.tiers.map((count,i)=>({tier:i+1,count,target:COMMUNITY_TARGETS[i],reached:count>=COMMUNITY_TARGETS[i]}))};
 if(!f)return null;const t=totals(f);
 return {id:f.id,status:now>=f.window.endAtMs?'AWAITING_FINALIZATION':'PROJECTED',participants:t.participants,tiers:t.projected,actual:t.actual,closedAtMs:f.window.endAtMs,milestones:t.projected.map((count,i)=>({tier:i+1,count,target:COMMUNITY_TARGETS[i],reached:count>=COMMUNITY_TARGETS[i]}))};
}
export type OccasionFinalHistory={revision:number;events:OccasionFinal[]};
const FINAL_HISTORY_LIMIT=8;
export function checkOccasionHistory(raw:unknown,realm:KingdomId):OccasionFinalHistory{
 if(raw===undefined)return {revision:0,events:[]};
 const h=raw as OccasionFinalHistory;
 if(!exact(h,['revision','events'])||!int(h.revision)||!Array.isArray(h.events)||h.events.length!==Math.min(h.revision,FINAL_HISTORY_LIMIT))return fail();
 let cutoff=-1;const ids=new Set<string>();for(const a of h.events){checkOccasionFinal(a,a.id,realm);if(a.closedAtMs<cutoff||ids.has(a.id))return fail();ids.add(a.id);cutoff=a.closedAtMs;}
 return h;
}
export function appendOccasionHistory(h:OccasionFinalHistory,a:OccasionFinal){
 if(h.events.some(e=>e.id===a.id))return fail();
 return checkOccasionHistory({revision:h.revision+1,events:[...h.events,a].sort((x,y)=>x.closedAtMs-y.closedAtMs||x.id.localeCompare(y.id)).slice(-FINAL_HISTORY_LIMIT)},a.realm);
}
