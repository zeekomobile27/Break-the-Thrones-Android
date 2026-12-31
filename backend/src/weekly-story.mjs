// Generic, review-only server domain for later weekly chapters. This module is
// deliberately not wired to a callable/client. The real release catalog is
// empty: no future story details or real chapter are published in this source.
import {createHash} from 'node:crypto';
import {DomainError} from './allocation.mjs';
import {STORY_WEEK_MS,STORY_BEATS,completedFirstChapter,verifyMember} from './story.mjs';

const FIRST='heirs-oath', SCHEMA=1, MAX_CHAPTERS=52, MAX_BEATS=16;
const PLAYER=uid=>'lotv_strategy_v2_players/'+uid;
const VILLAGE=ordinal=>'lotv_strategy_v2_villages/village-'+String(ordinal).padStart(6,'0');
const fail=(code,message)=>{throw new DomainError(code,message);};
const invalid=()=>fail('failed-precondition','WEEKLY_STORY_STATE_INVALID');
const badCatalog=()=>fail('failed-precondition','WEEKLY_STORY_CATALOG_INVALID');
const exactKeys=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
 Object.keys(obj).length===keys.length&&Object.keys(obj).every(k=>keys.includes(k));
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(id);
const validKey=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,49}$/.test(id);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const validTime=n=>integer(n,1,Number.MAX_SAFE_INTEGER-STORY_WEEK_MS);
const validRevision=n=>integer(n,0,MAX_BEATS);
const sha=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const previousDigest=c=>sha({chapter:c.chapter,startedAtMs:c.startedAtMs,revision:c.revision,
 beginRequestId:c.beginRequestId??null,completedAtMs:c.completedAtMs??null,
 choices:c.choices.map(x=>({beat:x.beat,choice:x.choice,requestId:x.requestId,atMs:x.atMs??null}))});

// Server-owned catalog only. Definitions are cloned and frozen at startup;
// existing fingerprints are checked on every read. Append future releases;
// never alter a definition/version that has already accepted decisions.
function compileCatalog(releases){
 if(!Array.isArray(releases)||releases.length>MAX_CHAPTERS)badCatalog();
 const used=new Set([FIRST]);let previousRelease=null;
 return Object.freeze(Array.from(releases,(raw,index)=>{
  if(!exactKeys(raw,['id','week','version','releaseAtMs','beats'])||
    !validKey(raw.id)||used.has(raw.id)||raw.week!==index+2||
    !integer(raw.version,1,1000)||!validTime(raw.releaseAtMs)||
    (previousRelease!==null&&raw.releaseAtMs<previousRelease+STORY_WEEK_MS)||
    !Array.isArray(raw.beats)||raw.beats.length<1||raw.beats.length>MAX_BEATS)badCatalog();
  used.add(raw.id);previousRelease=raw.releaseAtMs;
  const beatIds=new Set();
  const beats=Object.freeze(Array.from(raw.beats,b=>{
   if(!exactKeys(b,['id','minimumHome','choices'])||!validKey(b.id)||beatIds.has(b.id)||
      !integer(b.minimumHome,0,10)||!Array.isArray(b.choices)||b.choices.length<2||b.choices.length>4||
      [...b.choices].some(c=>!validKey(c))||new Set(b.choices).size!==b.choices.length)badCatalog();
   beatIds.add(b.id);
   return Object.freeze({id:b.id,minimumHome:b.minimumHome,choices:Object.freeze([...b.choices])});
  }));
  const def={id:raw.id,week:raw.week,version:raw.version,releaseAtMs:raw.releaseAtMs,beats};
  return Object.freeze({...def,fingerprint:sha(def)});
 }));
}
function request(raw){
 const keys=raw?.action==='open'?['action']:
  raw?.action==='begin'?['action','chapter','requestId','expectedRevision']:
  raw?.action==='choose'?['action','chapter','requestId','expectedRevision','beat','choice']:null;
 if(!keys||!exactKeys(raw,keys))fail('invalid-argument','WEEKLY_STORY_REQUEST_INVALID');
 if(raw.action!=='open'&&(!validKey(raw.chapter)||!validId(raw.requestId)||!validRevision(raw.expectedRevision)))
  fail('invalid-argument','WEEKLY_STORY_REQUEST_INVALID');
 if(raw.action==='choose'&&(!validKey(raw.beat)||!validKey(raw.choice)))fail('invalid-argument','WEEKLY_STORY_REQUEST_INVALID');
 return raw;
}

// All legacy v1 choices remain exactly where they were. Future chapter
// transactions validate and reference that immutable completed first chapter,
// rather than migrating, rewriting or awarding something for it.
function firstChapter(p){
 if(p.storyV1===undefined)fail('failed-precondition','STORY_OPEN_REQUIRED');
 const complete=completedFirstChapter(p.storyV1);
 return {chapter:FIRST,week:1,startedAtMs:p.storyV1.startedAtMs,lastActionAtMs:p.storyV1.startedAtMs,
  revision:p.storyV1.revision,choices:p.storyV1.choices,complete,beats:STORY_BEATS};
}
function validateLedger(raw,first,catalog){
 if(raw===undefined)return {schemaVersion:SCHEMA,chapters:[]};
 if(!exactKeys(raw,['schemaVersion','chapters'])||raw.schemaVersion!==SCHEMA||
    !Array.isArray(raw.chapters)||raw.chapters.length<1||raw.chapters.length>catalog.length)invalid();
 const used=new Set(first.choices.map(c=>c.requestId));
 let prev=first;
 for(let i=0;i<raw.chapters.length;i++){
  const c=raw.chapters[i],def=catalog[i];
  if(!exactKeys(c,['chapter','week','version','fingerprint','startedAtMs','lastActionAtMs','completedAtMs',
                  'beginRequestId','previousRevision','previousDigest','revision','choices'])||
     !prev.complete||c.chapter!==def.id||c.week!==def.week||c.version!==def.version||c.fingerprint!==def.fingerprint||
     !validTime(c.startedAtMs)||c.startedAtMs<Math.max(prev.startedAtMs+STORY_WEEK_MS,prev.lastActionAtMs,def.releaseAtMs)||
     !validId(c.beginRequestId)||used.has(c.beginRequestId)||c.previousRevision!==prev.revision||c.previousDigest!==previousDigest(prev)||
     !integer(c.revision,0,def.beats.length)||!Array.isArray(c.choices)||c.choices.length!==c.revision||
     !validTime(c.lastActionAtMs))invalid();
  used.add(c.beginRequestId);
  let last=c.startedAtMs;
  for(let j=0;j<c.choices.length;j++){
   const x=c.choices[j],b=def.beats[j];
   if(!exactKeys(x,['beat','choice','requestId','atMs'])||x.beat!==b.id||!b.choices.includes(x.choice)||
      !validId(x.requestId)||used.has(x.requestId)||!validTime(x.atMs)||x.atMs<last)invalid();
   last=x.atMs;used.add(x.requestId);
  }
  const complete=c.revision===def.beats.length;
  if(c.lastActionAtMs!==last||c.completedAtMs!==(complete?last:null))invalid();
  prev={...c,complete};
 }
 return raw;
}
function currentChapter(first,ledger,catalog){
 if(!ledger.chapters.length)return first;
 const index=ledger.chapters.length-1,c=ledger.chapters[index],def=catalog[index];
 return {...c,beats:def.beats,complete:c.revision===def.beats.length};
}
function nextState(current,ledger,catalog,now){
 const next=catalog[ledger.chapters.length];
 const earliest=Math.max(current.startedAtMs+STORY_WEEK_MS,current.lastActionAtMs,next?.releaseAtMs??0);
 const published=Boolean(next&&now>=next.releaseAtMs);
 return {next,earliest,published,eligible:published&&current.complete&&now>=earliest};
}
function project(first,ledger,catalog,p,now,receipt=null){
 const c=currentChapter(first,ledger,catalog),n=nextState(c,ledger,catalog,now);
 const beat=c.beats[c.revision];
 return {schemaVersion:SCHEMA,chapter:c.chapter,week:c.week,revision:c.revision,startedAtMs:c.startedAtMs,
  serverTimeMs:now,complete:c.complete,homeTier:p.homeTier,
  beat:beat?{id:beat.id,minimumHome:beat.minimumHome,available:p.homeTier>=beat.minimumHome,choices:[...beat.choices]}:null,
  choices:c.choices.map(({beat,choice})=>({beat,choice})),
  nextChapterPublished:n.published,nextChapterEarliestMs:n.earliest,nextChapterEligible:n.eligible,
  nextChapterId:n.published&&c.complete?n.next.id:null,receipt};
}
function existingRequest(first,ledger,id){
 if(first.choices.some(x=>x.requestId===id))return {action:'legacy'};
 for(const c of ledger.chapters){
  if(c.beginRequestId===id)return {action:'begin',chapter:c.chapter,revision:c.previousRevision};
  const index=c.choices.findIndex(x=>x.requestId===id);
  if(index>=0)return {action:'choose',chapter:c.chapter,revision:index,beat:c.choices[index].beat,choice:c.choices[index].choice};
 }
 return null;
}
function replayMatches(req,old){
 return old.action===req.action&&old.chapter===req.chapter&&old.revision===req.expectedRevision&&
  (old.action==='begin'||old.beat===req.beat&&old.choice===req.choice);
}
function receipt(req,replayed){
 return {requestId:req.requestId,action:req.action,chapter:req.chapter,
  ...(req.action==='choose'?{beat:req.beat,choice:req.choice}:{}),replayed};
}

export const PUBLISHED_WEEKLY_CHAPTERS=Object.freeze([]);
// Do not expose this factory or catalog input to clients. Only server boot
// configuration may instantiate a reviewed future release. The default empty
// catalog cannot create chapter 2, no matter what a device requests.
export function createWeeklyStoryAction(releases=PUBLISHED_WEEKLY_CHAPTERS){
 const catalog=compileCatalog(releases);
 return async function weeklyStoryAction(store,uid,raw,{now=Date.now}={}){
  if(typeof uid!=='string'||!/^[^/\p{C}]{1,128}$/u.test(uid))fail('unauthenticated','AUTH_REQUIRED');
  const req=request(raw),clock=now();
  if(!validTime(clock))fail('failed-precondition','STORY_CLOCK_INVALID');
  // Clock captured once before Firestore invokes/retries the transaction.
  return store.run(async tx=>{
   const path=PLAYER(uid),p=await tx.read(path);
   if(!p||p.status!=='active'||!integer(p.ordinal,1,999999))fail('permission-denied','STORY_MEMBERSHIP_REQUIRED');
   const v=await tx.read(VILLAGE(p.ordinal));verifyMember(p,v,uid);
   const first=firstChapter(p),ledger=validateLedger(p.storyWeeklyV1,first,catalog);
   const current=currentChapter(first,ledger,catalog),effectiveNow=Math.max(clock,current.lastActionAtMs);
   if(req.action==='open')return project(first,ledger,catalog,p,effectiveNow);
   const old=existingRequest(first,ledger,req.requestId);
   if(old){
    if(!replayMatches(req,old))fail('invalid-argument','WEEKLY_STORY_REQUEST_REUSED');
    return project(first,ledger,catalog,p,effectiveNow,receipt(req,true));
   }
   if(req.expectedRevision!==current.revision)fail('failed-precondition','WEEKLY_STORY_STATE_CHANGED');
   let chapters;
   if(req.action==='begin'){
    const n=nextState(current,ledger,catalog,effectiveNow);
    if(!current.complete)fail('failed-precondition','WEEKLY_STORY_PREVIOUS_INCOMPLETE');
    if(!n.published)fail('failed-precondition','WEEKLY_STORY_UNPUBLISHED');
    if(req.chapter!==n.next.id)fail('invalid-argument','WEEKLY_STORY_CHAPTER_INVALID');
    if(!n.eligible)fail('failed-precondition','WEEKLY_STORY_WAIT');
    // New starts are anchored to the current actual server time, never a
    // backdated scheduled release or the player's previous deadline.
    const d=n.next;
    const entry={chapter:d.id,week:d.week,version:d.version,fingerprint:d.fingerprint,
     startedAtMs:effectiveNow,lastActionAtMs:effectiveNow,completedAtMs:null,
     beginRequestId:req.requestId,previousRevision:current.revision,previousDigest:previousDigest(current),revision:0,choices:[]};
    chapters=[...ledger.chapters,entry];
   }else{
    if(!ledger.chapters.length||req.chapter!==current.chapter)
     fail('invalid-argument','WEEKLY_STORY_CHAPTER_INVALID');
    const b=current.beats[current.revision];
    if(!b||b.id!==req.beat||!b.choices.includes(req.choice))fail('invalid-argument','WEEKLY_STORY_CHOICE_INVALID');
    if(p.homeTier<b.minimumHome)fail('failed-precondition','STORY_GOAL_REQUIRED');
    const prior=ledger.chapters[ledger.chapters.length-1];
    const revision=prior.revision+1;
    const updated={...prior,revision,lastActionAtMs:effectiveNow,
     completedAtMs:revision===current.beats.length?effectiveNow:null,
     choices:[...prior.choices,{beat:req.beat,choice:req.choice,requestId:req.requestId,atMs:effectiveNow}]};
    chapters=[...ledger.chapters.slice(0,-1),updated];
   }
   const updated={schemaVersion:SCHEMA,chapters};
   // Validate generated state before writing. No economy revision, resources,
   // other account, shared village or first chapter mutation.
   validateLedger(updated,first,catalog);
   tx.write(path,{...p,storyWeeklyV1:updated});
   return project(first,updated,catalog,p,effectiveNow,receipt(req,false));
  });
 };
}
export const weeklyStoryAction=createWeeklyStoryAction();
