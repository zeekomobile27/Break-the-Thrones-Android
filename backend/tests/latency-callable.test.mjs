import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('callable latency diagnostics default off, safely sampled, and cannot change auth/result',async()=>{
 const src=readFileSync(new URL('../src/callable.mjs',import.meta.url),'utf8');
 const url=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
 const state={auth:0,domain:0,logs:[]};globalThis.lotvPerfTestState=state;
 const stubs={
  'firebase-admin/app':"export const getApps=()=>[{}];export const initializeApp=()=>({});",
  'firebase-admin/auth':"export const getAuth=()=>({});",
  'firebase-admin/firestore':"export const getFirestore=()=>({});export const FieldValue={serverTimestamp:()=>1};",
  'firebase-functions/v2/https':"export const onCall=(options,fn)=>{globalThis.lotvPerfTestState.options=options;return fn};export class HttpsError extends Error{constructor(code,msg){super(msg);this.code=code}};",
  'firebase-functions/params':"export const defineString=k=>k;",
  './allocation.mjs':"export class DomainError extends Error{constructor(code,msg){super(msg);this.code=code}};export const enterVillage=async()=>({kind:'legacy'});export const changeOutfit=async()=>({kind:'outfit'});",
  './firestore-adapter.mjs':"export const firestoreStore=()=>({});export const verifiedAccountUid=async(a,b)=>{globalThis.lotvPerfTestState.auth++;if(!b?.uid)throw Object.assign(new Error('bad auth'),{code:'unauthenticated'});return b.uid};",
  './strategy.mjs':"export const strategyAction=async()=>{globalThis.lotvPerfTestState.domain++;return{kind:'strategy'}};",
  './story.mjs':"export const storyAction=async()=>{globalThis.lotvPerfTestState.domain++;return{kind:'story'}};",
  './heroes.mjs':"export const heroAction=async()=>{globalThis.lotvPerfTestState.domain++;return{kind:'hero'}};"
 };
 let source=src;
 for(const [name,stub] of Object.entries(stubs))source=source.replace("'"+name+"'","'"+url(stub)+"'");
 const oldRate=process.env.LOTV_PERF_SAMPLE_RATE,oldConsole=console.info,oldRandom=Math.random;
 try{
  delete process.env.LOTV_PERF_SAMPLE_RATE;
  console.info=x=>state.logs.push(JSON.parse(x));
  const initial=await import(url(source));
  const request={auth:{uid:'secret-uid'},data:{strategy:{action:'enter'}}};
  assert.deepEqual(await initial.lotvEnterVillage(request),{kind:'strategy'});
  assert.equal(state.logs.length,0);
  assert.equal(state.options.minInstances,0);assert.equal(state.options.maxInstances,1);
  assert.equal(state.options.concurrency,20);
  process.env.LOTV_PERF_SAMPLE_RATE='.05';
  const diagnostic=await import(url(source+'\n// sampled instance'));
  assert.deepEqual(await diagnostic.lotvEnterVillage({auth:{uid:'secret-uid'},data:{strategy:{action:'private-untrusted-action',name:'secret-name',token:'secret-token'}}}),{kind:'strategy'});
  assert.equal(state.logs.length,1);assert.equal(state.logs[0].action,'strategy_other');
  assert.equal(state.logs[0].firstRequestInInstance,true);assert(!JSON.stringify(state.logs).includes('secret'));
  Math.random=()=>0;
  const beforeDomain=state.domain;
  await assert.rejects(diagnostic.lotvEnterVillage({auth:null,data:{strategy:{action:'enter'}}}),{code:'unauthenticated'});
  assert.equal(state.domain,beforeDomain);assert.equal(state.logs[1].action,'authentication');
  assert.equal(state.logs[1].outcome,'error');
  assert.deepEqual(await diagnostic.lotvEnterVillage({auth:{uid:'secret-uid'},data:{story:{action:'choose',choice:'secret-choice'}}}),{kind:'story'});
  assert.equal(state.logs[2].action,'story_choose');assert.equal(state.logs[2].outcome,'ok');
  assert(!JSON.stringify(state.logs).includes('secret'));
  await assert.rejects(diagnostic.lotvEnterVillage({auth:{uid:'secret-uid'},data:{story:{action:'open'},strategy:{action:'enter'}}}),{code:'invalid-argument'});
  assert.deepEqual(await diagnostic.lotvEnterVillage({auth:{uid:'secret-uid'},data:{heroes:{action:'recruit',hero:'secret-hero'}}}),{kind:'hero'});
  assert.equal(state.logs.at(-1).action,'hero_recruit');assert.equal(state.logs.at(-1).outcome,'ok');
  assert(!JSON.stringify(state.logs).includes('secret'));
  console.info=()=>{throw Error('test logging error')};
  assert.deepEqual(await diagnostic.lotvEnterVillage(request),{kind:'strategy'});
 }finally{
  if(oldRate===undefined)delete process.env.LOTV_PERF_SAMPLE_RATE;else process.env.LOTV_PERF_SAMPLE_RATE=oldRate;
  console.info=oldConsole;Math.random=oldRandom;delete globalThis.lotvPerfTestState;
 }
});
