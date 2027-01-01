// Weekly story state is private to the authenticated owner. It is deliberately
// independent of the economy revision: choices never grant spendable resources,
// fake reputation, modify another player, or change a village slot.
import {DomainError} from './allocation.mjs';
import {runRoutedExisting} from './strategy-routing.mjs';

export const STORY_WEEK_MS=7*24*60*60*1000;
const SCHEMA=1;
const ID='heirs-oath';
const PLAYER=uid=>'lotv_strategy_v2_players/'+uid;
const VILLAGE=ordinal=>'lotv_strategy_v2_villages/village-'+String(ordinal).padStart(6,'0');
const fail=(code,message)=>{throw new DomainError(code,message);};
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(id);
const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<=Number.MAX_SAFE_INTEGER-STORY_WEEK_MS;

// First released chapter only. Unbuilt heroes, trade, council competition and
// caravans are not awarded or advanced by this module.
export const STORY_BEATS=Object.freeze([
 Object.freeze({id:'return',minimumHome:0,choices:Object.freeze(['listen','ask'])}),
 Object.freeze({id:'first-home',minimumHome:1,choices:Object.freeze(['repair','welcome'])}),
 Object.freeze({id:'market-request',minimumHome:1,choices:Object.freeze(['hear-witnesses','inspect-ledger'])}),
 Object.freeze({id:'council-petition',minimumHome:2,choices:Object.freeze(['joint-petition','peaceful-mediation'])})
]);

function request(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('invalid-argument','STORY_REQUEST_INVALID');
 const keys=raw.action==='open'?['action']:raw.action==='choose'?['action','requestId','expectedRevision','beat','choice']:[];
 if(!keys.length||Object.keys(raw).some(k=>!keys.includes(k))||Object.keys(raw).length!==keys.length)fail('invalid-argument','STORY_REQUEST_INVALID');
 if(raw.action==='choose'&&(!validId(raw.requestId)||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0||typeof raw.beat!=='string'||typeof raw.choice!=='string'))fail('invalid-argument','STORY_REQUEST_INVALID');
 return raw;
}
export function verifyMember(p,v,uid){
 if(!p||p.status!=='active'||p.schemaVersion!==2||!Number.isInteger(p.ordinal)||p.ordinal<1||p.ordinal>999999||!Number.isInteger(p.seat)||p.seat<0||p.seat>=100||!Number.isInteger(p.homeTier)||p.homeTier<0||p.homeTier>1000)fail('permission-denied','STORY_MEMBERSHIP_REQUIRED');
 const slot=v?.slots?.[p.seat];
 if(v?.schemaVersion!==2||v.id!==VILLAGE(p.ordinal).split('/').pop()||v.ordinal!==p.ordinal||!Array.isArray(v.slots)||v.slots.length!==100||slot?.uid!==uid||slot.homeTier!==p.homeTier||slot.farmTier!==p.farmTier||slot.expanded!==p.expanded||slot.name!==p.name)fail('permission-denied','STORY_MEMBERSHIP_REQUIRED');
}
function validateState(s){
 if(!s||s.schemaVersion!==SCHEMA||s.chapter!==ID||!validTime(s.startedAtMs)||!Number.isSafeInteger(s.revision)||s.revision<0||s.revision>STORY_BEATS.length||!Array.isArray(s.choices)||s.choices.length!==s.revision)fail('failed-precondition','STORY_STATE_INVALID');
 const used=new Set();
 for(let i=0;i<s.choices.length;i++){
  const row=s.choices[i],beat=STORY_BEATS[i];
  if(!row||row.beat!==beat.id||!beat.choices.includes(row.choice)||!validId(row.requestId)||used.has(row.requestId))fail('failed-precondition','STORY_STATE_INVALID');
  used.add(row.requestId);
 }
}
// Server-only prerequisite for later phases; reject any malformed story ledger.
export function completedFirstChapter(s){
 if(s===undefined)return false;
 validateState(s);return s.revision===STORY_BEATS.length;
}
function project(s,p,now,receipt=null){
 const complete=s.revision===STORY_BEATS.length;
 const beat=STORY_BEATS[s.revision];
 return {schemaVersion:SCHEMA,chapter:ID,week:1,revision:s.revision,startedAtMs:s.startedAtMs,serverTimeMs:now,nextChapterEarliestMs:s.startedAtMs+STORY_WEEK_MS,
  complete,nextChapterPublished:false,homeTier:p.homeTier,
  beat:complete?null:{id:beat.id,minimumHome:beat.minimumHome,available:p.homeTier>=beat.minimumHome,choices:[...beat.choices]},
  choices:s.choices.map(({beat,choice})=>({beat,choice})),receipt};
}
function fresh(now){return {schemaVersion:SCHEMA,chapter:ID,startedAtMs:now,revision:0,choices:[]};}

export async function storyAction(store,uid,raw,{now=Date.now}={}){
 if(typeof uid!=='string'||!/^[^/\p{C}]{1,128}$/u.test(uid))fail('unauthenticated','AUTH_REQUIRED');
 const req=request(raw),clock=now();
 if(!validTime(clock))fail('failed-precondition','STORY_CLOCK_INVALID');
 return runRoutedExisting(store,uid,clock,{playerPath:PLAYER,villagePath:VILLAGE,validPlayer:p=>{
  if(!p||p.status!=='active'||!Number.isInteger(p.ordinal)||p.ordinal<1||p.ordinal>999999)fail('permission-denied','STORY_MEMBERSHIP_REQUIRED');
 }},async(tx,path,p,v)=>{
  verifyMember(p,v,uid);
  let s=p.storyV1;
  if(s===undefined){
   if(req.action!=='open')fail('failed-precondition','STORY_OPEN_REQUIRED');
   s=fresh(clock);
   tx.write(path,{...p,storyV1:s});
   return project(s,p,clock);
  }
  validateState(s);
  // Never rewind an anchored chapter if a server clock adjustment takes place.
  const effectiveNow=Math.max(clock,s.startedAtMs);
  if(req.action==='open')return project(s,p,effectiveNow);
  const index=s.choices.findIndex(row=>row.requestId===req.requestId);
  if(index>=0){
   const prior=s.choices[index];
   if(req.expectedRevision!==index||prior.beat!==req.beat||prior.choice!==req.choice)fail('invalid-argument','STORY_REQUEST_REUSED');
   // Replaying any already committed exact choice is read-only, even when
   // another device has completed subsequent beats. Return current progress.
   return project(s,p,effectiveNow,{requestId:req.requestId,beat:req.beat,choice:req.choice,replayed:true});
  }
  if(req.expectedRevision!==s.revision)fail('failed-precondition','STORY_STATE_CHANGED');
  const step=STORY_BEATS[s.revision];
  if(!step||step.id!==req.beat||!step.choices.includes(req.choice))fail('invalid-argument','STORY_CHOICE_INVALID');
  if(p.homeTier<step.minimumHome)fail('failed-precondition','STORY_GOAL_REQUIRED');
  s={...s,revision:s.revision+1,choices:[...s.choices,{beat:req.beat,choice:req.choice,requestId:req.requestId}]};
  tx.write(path,{...p,storyV1:s});
  return project(s,p,effectiveNow,{requestId:req.requestId,beat:req.beat,choice:req.choice,replayed:false});
 });
}
