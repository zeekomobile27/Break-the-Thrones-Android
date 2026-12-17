import {dutyBusy} from './landContests';
import {wildlifeBusy} from './wildlife';
// Original abstract banner challenges. Fixed fictional game scores; no randomness or paid entry.
import {frontierBusy} from './frontier';
import type {State,Resources,Job} from './engine';
import type {Gift} from './civic';
import {formationSummary,formationCapacity,getFormation} from './formations';
import {adventureState} from './adventures';
import {heroStats,troopStats} from './strategy';
import type {Troop} from './catalog';
type Stage={id:string;castle:number;realm:number;units:number;score:number;durationMs:number;cost:Resources;reward:Gift};
const res=(wheat:number,iron:number,gold:number)=>({wheat,iron,gold});
const stage=(id:string,castle:number,realm:number,units:number,score:number,minutes:number,wheat:number,iron:number,gold:number,item:Gift['items']):Stage=>({id,castle,realm,units,score,durationMs:minutes*60000,cost:res(wheat,iron,0),reward:{resources:res(wheat*2,iron*2,gold),items:item}});
export const TRIALS:readonly Stage[]=[
 stage('BANNER_01',2,1,25,125,3,100,40,200,{HERO_XP_BOOK:1}),
 stage('BANNER_02',3,1,50,280,5,250,100,350,{SPEED_TRAIN_15M:1}),
 stage('BANNER_03',5,2,100,550,10,500,250,650,{FORGE_MATERIAL:1}),
 stage('BANNER_04',7,3,180,1100,15,1000,500,1200,{HERO_XP_BOOK:2}),
 stage('BANNER_05',9,5,300,2200,25,1800,900,2200,{REFINE_MATERIAL:1}),
 stage('BANNER_06',12,7,500,4300,40,3000,1600,3500,{DEVELOPMENT_MEDAL:1}),
 stage('BANNER_07',15,10,800,7800,60,5500,3000,6000,{FORGE_MATERIAL:2}),
 stage('BANNER_08',17,12,1100,12000,90,8500,5000,10000,{REFINE_MATERIAL:2}),
 stage('BANNER_09',20,15,1500,18000,120,14000,8000,16000,{DEVELOPMENT_MEDAL:2}),
 stage('BANNER_10',23,20,2000,27000,180,22000,13000,25000,{HERO_XP_BOOK:6}),
 stage('BANNER_11',26,25,2600,39000,240,34000,20000,40000,{DEVELOPMENT_MEDAL:3}),
 stage('BANNER_12',30,30,3400,55000,360,50000,30000,60000,{DEVELOPMENT_MEDAL:4,REFINE_MATERIAL:4}),
];
export const trialStage=(id:unknown)=>TRIALS.find(s=>s.id===id);
const RETRY_MS=300000, HISTORY_LIMIT=24;
type Units=Record<string,number>;
type Score={unitPower:number;heroPower:number;variety:number;score:number};
export type Trial={id:string;stage:string;slot:number;hero:number;units:Units;terms:Score;startsAtMs:number;endsAtMs:number};
type Result={id:string;stage:string;score:number;atMs:number;status:'SUCCESS'|'RETRY'|'CANCELLED';wounded:number};
type Earned={id:string;score:number;atMs:number;wounded:number;claimed:boolean};
export type TrialState={active?:Trial;earned:Record<string,Earned>;history:Result[];retryAtMs:number};
export const trials=(s:State):TrialState=>s.trials??{earned:{},history:[],retryAtMs:0};
const mutable=(s:State)=>s.trials??(s.trials=trials(s));
export const trialAway=(s:State)=>Object.values(trials(s).active?.units??{}).reduce((a,b)=>a+b,0);
export const trialBusy=(s:State,slot:number,hero:number)=>{const a=trials(s).active;return !!a&&(a.slot===slot||(hero>0&&a.hero===hero));};
const sum=(u:Units)=>Object.values(u).reduce((a,b)=>a+b,0);
const unitPower=(u:Units)=>Object.entries(u).reduce((p,[key,n])=>{const [t,tier]=key.split(':');return p+troopStats(t as Troop,Number(tier)).power*n;},0);
const variety=(u:Units)=>Math.max(0,new Set(Object.keys(u).map(k=>k.split(':')[0])).size-1)*5;
const scoreWith=(u:Units,heroPower:number):Score=>{const p=unitPower(u),v=variety(u);return {unitPower:p,heroPower,variety:v,score:Math.floor(p*(100+v)/100)+heroPower};};
function terms(s:State,slot:number){const f=getFormation(s,slot),h=heroStats(s,f.hero);return scoreWith(f.units,h?Math.floor((h.attack+h.defense+h.health/10)/5)+h.skill*5:0);}
function previousClaimed(s:State,stage:Stage){const i=TRIALS.indexOf(stage);return i===0||trials(s).earned[TRIALS[i-1].id]?.claimed===true;}
import {realmLevelForState as level} from './realm';
function need(ok:unknown,reason:string):asserts ok{if(!ok)throw Error(reason);}
function choices(s:State,stage:Stage,slot:number,now:number){
 const state=trials(s),f=formationSummary(s,slot),t=terms(s,slot),blockers:string[]=[];
 if(s.buildings.CASTLE<stage.castle)blockers.push('CASTLE_LEVEL_REQUIRED');
 if(level(s)<stage.realm)blockers.push('REALM_LEVEL_REQUIRED');
 if(!previousClaimed(s,stage))blockers.push('TRIAL_PREVIOUS_REQUIRED');
 if(state.earned[stage.id])blockers.push('TRIAL_COMPLETE');
 if(state.active)blockers.push('TRIAL_ACTIVE');
 if(now<state.retryAtMs)blockers.push('TRIAL_COOLDOWN');
 if(!f.ready||!f.hero||f.count<stage.units)blockers.push('FORMATION_NOT_READY');
 if((adventureState(s).active.some(j=>j.slot===slot||j.hero===f.hero)||frontierBusy(s,slot,f.hero)||wildlifeBusy(s,slot,f.hero)||dutyBusy(s,slot,f.hero)))blockers.push('FORMATION_OR_HERO_AWAY');
 if((['wheat','iron','gold'] as const).some(k=>stage.cost[k]>s.resources[k]))blockers.push('INSUFFICIENT_RESOURCES');
 return {slot,count:f.count,hero:f.hero,...t,expected:t.score>=stage.score?'SUCCESS':'RETRY',eligible:blockers.length===0,blockers};
}
export function trialView(s:State,now:number){
 const a=trials(s);
 return {active:a.active??null,history:a.history,completed:Object.keys(a.earned).length,unclaimed:Object.values(a.earned).filter(r=>!r.claimed).length,retryAtMs:a.retryAtMs,
 stages:TRIALS.map(st=>({...st,previous:previousClaimed(s,st),earned:a.earned[st.id]??null,formations:[1,2,3].map(slot=>choices(s,st,slot,now))}))};
}
export function startTrial(s:State,stageId:string,slot:number,id:string,now:number):Job{
 const st=trialStage(stageId);need(st,'INVALID_TRIAL');const q=choices(s,st,slot,now);need(q.eligible,q.blockers[0]??'TRIAL_NOT_READY');
 const f=getFormation(s,slot),u={...f.units};for(const [k,n] of Object.entries(u)){need(s.troops[k]?.available>=n,'FORMATION_NOT_READY');s.troops[k].available-=n;}
 for(const k of ['wheat','iron','gold'] as const)s.resources[k]-=st.cost[k];
 const active:Trial={id,stage:st.id,slot,hero:f.hero,units:u,terms:terms(s,slot),startsAtMs:now,endsAtMs:now+st.durationMs};
 // Score is frozen. It uses the original formation counts, not availability after reservation.
 mutable(s).active=active;
 return {id,kind:'BANNER_TRIAL',target:st.id,amount:1,startsAtMs:now,endsAtMs:active.endsAtMs,ruleset:s.ruleset,cost:{...st.cost}};
}
function release(s:State,a:Trial,percent:number){
 let wounded=0;for(const [key,n] of Object.entries(a.units)){const w=Math.floor(n*percent/100),stack=s.troops[key]??(s.troops[key]={available:0,wounded:0});stack.available+=n-w;stack.wounded+=w;wounded+=w;}
 return wounded;
}
function log(s:TrialState,result:Result){s.history=[...s.history,result].slice(-HISTORY_LIMIT);}
export function finishTrial(s:State,j:Job){
 const state=mutable(s),a=state.active,st=trialStage(j.target);need(a&&st&&a.id===j.id&&a.stage===st.id&&!state.earned[st.id],'TRIAL_INTEGRITY');
 const success=a.terms.score>=st.score,wounded=release(s,a,success?5:15);
 const result:Result={id:a.id,stage:a.stage,score:a.terms.score,atMs:j.endsAtMs,status:success?'SUCCESS':'RETRY',wounded};
 if(success){state.earned[st.id]={id:a.id,score:a.terms.score,atMs:j.endsAtMs,wounded,claimed:false};state.retryAtMs=0;}else state.retryAtMs=j.endsAtMs+RETRY_MS;
 log(state,result);delete state.active;return success;
}
export function cancelTrial(s:State,id:string,now:number){
 const state=mutable(s),a=state.active;need(a&&a.id===id&&now<a.endsAtMs,'TRIAL_NOT_ACTIVE');
 release(s,a,0);log(state,{id:a.id,stage:a.stage,score:a.terms.score,atMs:now,status:'CANCELLED',wounded:0});state.retryAtMs=now+RETRY_MS;delete state.active;
}
export function trialGift(s:State,id:string):Gift{
 const st=trialStage(id),a=mutable(s).earned[id];need(st&&a&&!a.claimed,'TRIAL_REWARD_UNAVAILABLE');a.claimed=true;return structuredClone(st.reward);
}
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const map=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const check=(ok:unknown):void=>{if(!ok)throw Error('TRIAL_INTEGRITY');};
const validId=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=128;
export function checkTrials(s:State){
 const a=s.trials,jobs=s.jobs.filter(j=>j.kind==='BANNER_TRIAL');if(a===undefined){check(jobs.length===0&&(s.activities?.counts.trial??0)===0);return;}
 need(map(a)&&map(a.earned)&&Array.isArray(a.history)&&a.history.length<=HISTORY_LIMIT&&int(a.retryAtMs),'TRIAL_INTEGRITY');
 const ids=new Set<string>();let previous=true;
 for(const st of TRIALS){
  const r=a.earned[st.id];if(r===undefined){previous=false;continue;}
  need(previous&&map(r)&&validId(r.id)&&!ids.has(r.id)&&int(r.score,st.score)&&int(r.atMs)&&int(r.wounded,0,500)&&typeof r.claimed==='boolean','TRIAL_INTEGRITY');
  ids.add(r.id);previous=r.claimed;
 }
 check(Object.keys(a.earned).every(id=>!!trialStage(id))&&(s.activities?.counts.trial??0)===Object.keys(a.earned).length);
 const logIds=new Set<string>();let last=0;
 for(const r of a.history){
  need(map(r)&&validId(r.id)&&!logIds.has(r.id)&&int(r.atMs,last)&&int(r.score)&&int(r.wounded,0,1500)&&['SUCCESS','RETRY','CANCELLED'].includes(r.status),'TRIAL_INTEGRITY');
  const st=trialStage(r.stage);need(st,'TRIAL_INTEGRITY');
  if(r.status==='SUCCESS'){const earned=a.earned[r.stage];check(earned&&earned.id===r.id&&earned.atMs===r.atMs&&earned.score===r.score&&earned.wounded===r.wounded);}
  else {check(!ids.has(r.id));if(r.status==='RETRY')check(r.score<st.score);else check(r.wounded===0);}
  logIds.add(r.id);last=r.atMs;
 }
 if(a.active===undefined){check(jobs.length===0);return;}
 const r=a.active;need(map(r),'TRIAL_INTEGRITY');const st=trialStage(r.stage);need(st&&validId(r.id)&&!ids.has(r.id)&&!logIds.has(r.id)&&!a.earned[r.stage]&&previousClaimed(s,st)&&int(r.slot,1,3)&&int(r.hero,1,10)&&s.heroes[String(r.hero)].unlocked&&map(r.units)&&map(r.terms)&&int(r.startsAtMs)&&int(r.endsAtMs)&&r.endsAtMs===r.startsAtMs+st.durationMs,'TRIAL_INTEGRITY');
 for(const [k,n] of Object.entries(r.units))check(/^(INFANTRY|CAVALRY|ARCHER):(?:[1-9]|10)$/.test(k)&&int(n,1,10000));
 check(sum(r.units)>=st.units&&sum(r.units)<=formationCapacity(s));
 check(int(r.terms.heroPower,0,2000));const score=scoreWith(r.units,r.terms.heroPower);
 check(score.score===r.terms.score&&score.unitPower===r.terms.unitPower&&score.variety===r.terms.variety);
 check(!adventureState(s).active.some(j=>j.slot===r.slot||j.hero===r.hero));
 const j=jobs[0];check(jobs.length===1&&j.id===r.id&&j.target===r.stage&&j.amount===1&&j.startsAtMs===r.startsAtMs&&j.endsAtMs===r.endsAtMs&&(['wheat','iron','gold'] as const).every(k=>j.cost[k]===st.cost[k]));
}
