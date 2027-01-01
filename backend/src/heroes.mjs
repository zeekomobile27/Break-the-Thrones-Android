// First incremental companion roster. No combat, equipment purchases or
// spendable rewards. Readiness training is free, server-timed and private.
// The remaining two basic companions are not selectable until their missions
// have real server/gameplay implementations.
import {DomainError} from './allocation.mjs';
import {runRoutedExisting} from './strategy-routing.mjs';
import {completedFirstChapter} from './story.mjs';
const SCHEMA=1;
const HERO='road-companion';
const MIN_HOME=2;
const PLAYER=uid=>'lotv_strategy_v2_players/'+uid;
const VILLAGE=n=>'lotv_strategy_v2_villages/village-'+String(n).padStart(6,'0');
const fail=(code,message)=>{throw new DomainError(code,message);};
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(id);
export const READINESS_TRAINING_MS=Object.freeze({1:20*60000,2:90*60000});
const MAX_LEVEL=3,MAX_HISTORY=1+(MAX_LEVEL-1)*2;
const validTime=n=>Number.isSafeInteger(n)&&n>0&&n<=Number.MAX_SAFE_INTEGER-READINESS_TRAINING_MS[2];
const MUTATIONS=['recruit','start_training','finish_training'];
function request(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('invalid-argument','HERO_REQUEST_INVALID');
 const keys=raw.action==='open'?['action']:MUTATIONS.includes(raw.action)?['action','requestId','expectedRevision','hero']:null;
 if(!keys||Object.keys(raw).length!==keys.length||Object.keys(raw).some(k=>!keys.includes(k)))fail('invalid-argument','HERO_REQUEST_INVALID');
 if(raw.action!=='open'&&(!validId(raw.requestId)||!Number.isInteger(raw.expectedRevision)||raw.expectedRevision<0||raw.expectedRevision>MAX_HISTORY||raw.hero!==HERO))fail('invalid-argument','HERO_REQUEST_INVALID');
 return raw;
}
function verifyMember(p,v,uid){
 if(!p||p.status!=='active'||p.schemaVersion!==2||!Number.isInteger(p.ordinal)||p.ordinal<1||p.ordinal>999999||!Number.isInteger(p.seat)||p.seat<0||p.seat>=100||!Number.isInteger(p.homeTier)||p.homeTier<0||p.homeTier>1000)fail('permission-denied','HERO_MEMBERSHIP_REQUIRED');
 const slot=v?.slots?.[p.seat];
 if(v?.schemaVersion!==2||v.id!==VILLAGE(p.ordinal).split('/').pop()||v.ordinal!==p.ordinal||!Array.isArray(v.slots)||v.slots.length!==100||slot?.uid!==uid||slot.homeTier!==p.homeTier||slot.farmTier!==p.farmTier||slot.expanded!==p.expanded||slot.name!==p.name)fail('permission-denied','HERO_MEMBERSHIP_REQUIRED');
}
// Replay the bounded immutable ledger. A corrupted or out-of-sequence record
// fails closed; readiness isn't trusted from cached or client-supplied numbers.
function derive(state){
 if(!state||state.schemaVersion!==SCHEMA||state.hero!==HERO||!Array.isArray(state.history)||state.history.length>MAX_HISTORY)fail('failed-precondition','HERO_STATE_INVALID');
 let level=0,training=null,lastAtMs=0;
 const ids=new Set();
 for(const row of state.history){
  if(!row||!validId(row.requestId)||ids.has(row.requestId)||!validTime(row.atMs)||row.atMs<lastAtMs)fail('failed-precondition','HERO_STATE_INVALID');
  if(row.action==='recruit'){
   if(level!==0||lastAtMs!==0||training!==null)fail('failed-precondition','HERO_STATE_INVALID');
   level=1;
  }else if(row.action==='start_training'){
   if(level<1||level>=MAX_LEVEL||training!==null)fail('failed-precondition','HERO_STATE_INVALID');
   training={startedAtMs:row.atMs,readyAtMs:row.atMs+READINESS_TRAINING_MS[level],targetLevel:level+1};
  }else if(row.action==='finish_training'){
   if(!training||row.atMs<training.readyAtMs)fail('failed-precondition','HERO_STATE_INVALID');
   level=training.targetLevel;training=null;
  }else fail('failed-precondition','HERO_STATE_INVALID');
  ids.add(row.requestId);lastAtMs=row.atMs;
 }
 return {level,training,lastAtMs,revision:state.history.length};
}
function eligible(p){
 return {home:p.homeTier>=MIN_HOME,story:completedFirstChapter(p.storyV1)};
}
function project(s,p,clock,receipt=null){
 const d=derive(s),req=eligible(p),now=Math.max(clock,d.lastAtMs);
 const training=d.training?{...d.training,ready:now>=d.training.readyAtMs,remainingMs:Math.max(0,d.training.readyAtMs-now)}:null;
 return {schemaVersion:SCHEMA,hero:HERO,revision:d.revision,serverTimeMs:now,homeTier:p.homeTier,minimumHome:MIN_HOME,chapterComplete:req.story,
  recruitAvailable:d.level===0&&req.home&&req.story,level:d.level,maxLevel:MAX_LEVEL,training,
  trainingDurationMs:d.level>0&&d.level<MAX_LEVEL&&!training?READINESS_TRAINING_MS[d.level]:0,
  lockedCompanions:2,receipt};
}
export async function heroAction(store,uid,raw,{now=Date.now}={}){
 if(typeof uid!=='string'||!/^[^/\p{C}]{1,128}$/u.test(uid))fail('unauthenticated','AUTH_REQUIRED');
 const req=request(raw),clock=now();
 if(!validTime(clock))fail('failed-precondition','HERO_CLOCK_INVALID');
 return runRoutedExisting(store,uid,clock,{playerPath:PLAYER,villagePath:VILLAGE,validPlayer:p=>{
  if(!p||p.status!=='active'||!Number.isInteger(p.ordinal)||p.ordinal<1||p.ordinal>999999)fail('permission-denied','HERO_MEMBERSHIP_REQUIRED');
 }},async(tx,path,p,v)=>{
  verifyMember(p,v,uid);
  const s=p.heroV1===undefined?{schemaVersion:SCHEMA,hero:HERO,history:[]}:p.heroV1;
  const d=derive(s),time=Math.max(clock,d.lastAtMs);
  if(req.action==='open')return project(s,p,time);
  const prior=s.history.findIndex(r=>r.requestId===req.requestId);
  if(prior>=0){
   if(req.expectedRevision!==prior||s.history[prior].action!==req.action)fail('invalid-argument','HERO_REQUEST_REUSED');
   return project(s,p,time,{requestId:req.requestId,action:req.action,replayed:true});
  }
  if(req.expectedRevision!==d.revision)fail('failed-precondition','HERO_STATE_CHANGED');
  if(req.action==='recruit'){
   const gate=eligible(p);
   if(d.level!==0)fail('failed-precondition','HERO_ALREADY_RECRUITED');
   if(!gate.home||!gate.story)fail('failed-precondition','HERO_REQUIREMENTS_NOT_MET');
  }else if(req.action==='start_training'){
   if(d.level<1||d.level>=MAX_LEVEL||d.training)fail('failed-precondition','HERO_TRAINING_UNAVAILABLE');
  }else if(req.action==='finish_training'){
   if(!d.training||time<d.training.readyAtMs)fail('failed-precondition','HERO_TRAINING_NOT_READY');
  }
  const next={...s,history:[...s.history,{action:req.action,requestId:req.requestId,atMs:time}]};
  derive(next);
  tx.write(path,{...p,heroV1:next});
  return project(next,p,time,{requestId:req.requestId,action:req.action,replayed:false});
 });
}
