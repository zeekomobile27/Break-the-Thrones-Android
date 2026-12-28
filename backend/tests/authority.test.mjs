import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AuthorityLease} from '../src/authority.mjs';
test('two processes cannot share the movement authority; expired lease fenced before takeover',async()=>{
 let data=null,now=100000;
 const db={doc:p=>p,runTransaction:fn=>fn({get:async()=>({exists:data!==null,data:()=>data}),
  set:(_r,d)=>{data=d;},delete:()=>{data=null;}})};
 const a=new AuthorityLease(db,{clock:()=>now,instanceId:'a'}),b=new AuthorityLease(db,{clock:()=>now,instanceId:'b'});
 assert(await a.acquire());assert(!await b.acquire());now+=43000;assert(!a.active);
 assert(!await b.acquire());now+=3000;assert(await b.acquire());
 await a.release();assert.equal(data.owner,'b');assert(b.active);
 await b.release();assert.equal(data,null);
});
