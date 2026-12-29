import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import WebSocket from 'ws';
import {createSocketServer} from '../src/socket-server.mjs';
import {compileLayout} from '../src/layout.mjs';
import {authenticateRoom} from '../src/membership.mjs';
const fixture={schemaVersion:1,sceneRevision:'unit-test-only',spawns:[
  {x:0,z:0},{x:1,z:0},{x:2,z:0},{x:3,z:0}],
  bounds:{xMin:-10,xMax:10,zMin:-10,zMax:10},
  blocked:[{xMin:4,xMax:5,zMin:-1,zMax:1}]};
const member=(uid,seat,key='region-0001/village-00001')=>({uid,seat,roomKey:key,
  villageId:key.split('/')[1],playerName:'P'+seat,familyName:'F'+seat,appearance:{},
  expiresAt:Date.now()+60000});
test('socket transport: authenticated join, isolation, movement, session replacement, rejection',async t=>{
  const members=new Map([['a',member('a',0)],['b',member('b',1)],
    ['c',member('c',0,'region-0002/village-00001')]]);
  const server=createSocketServer({layout:compileLayout(fixture),authenticate:async token=>{
    if(!members.has(token))throw Error('denied');
    return members.get(token);
  }});
  server.http.listen(0,'127.0.0.1');await once(server.http,'listening');
  t.after(()=>server.shutdown());
  const url='ws://127.0.0.1:'+server.http.address().port+'/v1/room';
  async function connect(token,revision=fixture.sceneRevision){
    const s=new WebSocket(url),history=[];
    s.on('message',raw=>history.push(JSON.parse(raw)));
    await once(s,'open');s.send(JSON.stringify({type:'auth',idToken:token,sceneRevision:revision}));
    return {s,history};
  }
  async function waitFor(c,predicate){
    const end=Date.now()+2500;
    while(Date.now()<end){const m=c.history.find(predicate);if(m)return m;await new Promise(r=>setTimeout(r,20));}
    throw Error('Expected socket message absent: '+JSON.stringify(c.history));
  }
  const a=await connect('a');await waitFor(a,m=>m.type==='joined');
  const b=await connect('b');await waitFor(b,m=>m.type==='joined');
  const c=await connect('c');await waitFor(c,m=>m.type==='joined');
  const snap=await waitFor(a,m=>m.type==='snapshot'&&m.players.length===2);
  assert.equal(snap.players.length,2);
  assert.equal((await waitFor(c,m=>m.type==='snapshot')).players.length,1);
  a.s.send(JSON.stringify({type:'input',sequence:1,x:1,z:0,sprint:false}));
  await waitFor(a,m=>m.type==='snapshot'&&m.ack===1&&m.players.some(p=>p.seat===0&&p.x>0));
  // Simulate verified membership after the callable commits an outfit. The
  // unchanged Cloud Run protocol replaces the connection without a new seat,
  // preserves the current position, and exposes new appearance to other peers.
  members.get('a').appearance={face:'face01',hair:'hair02',clothing:'robe02'};
  const replaced=once(a.s,'close');const again=await connect('a');
  const rejoined=await waitFor(again,m=>m.type==='joined');
  assert.equal(rejoined.seat,0); assert(rejoined.position.x>0);
  assert.equal((await replaced)[0],1008);
  const outfitSnap=await waitFor(b,m=>m.type==='snapshot'&&m.players.some(p=>p.seat===0&&p.appearance?.clothing==='robe02'));
  assert.equal(outfitSnap.players.find(p=>p.seat===0).appearance.hair,'hair02');
  const bad=await connect('unknown');assert.equal((await once(bad.s,'close'))[0],1008);
  const wrong=await connect('a','wrong-revision');assert.equal((await once(wrong.s,'close'))[0],1008);
  // Client B sees A leave, while the different region remains isolated.
  await new Promise(r=>{again.s.once('close',r);again.s.close();});
  await waitFor(b,m=>m.type==='snapshot'&&m.players.length===1);
});
test('layout prevents collisions with wall radius; malformed scene rejected',()=>{
  const layout=compileLayout(fixture);
  assert.equal(layout.isWalkable(3.5,0),true);
  assert.equal(layout.isWalkable(3.8,0),false);
  assert.equal(layout.isWalkable(10,0),false);
  assert.throws(()=>compileLayout({...fixture,spawns:Array(4).fill({x:0,z:0})}));
});
test('room auth rejects forged membership and reads only verified UID',async()=>{
  const auth={
    verifyIdToken:async(token,revoke)=>{assert.equal(revoke,true);return {uid:'verified',exp:Date.now()/1000+60,firebase:{sign_in_provider:'password'}};},
    getUser:async uid=>{assert.equal(uid,'verified');return {disabled:false,emailVerified:true};}
  };
  const player={status:'active',regionId:'region-0001',villageId:'village-00001',seat:1};
  const data={'lotv_v1_players/verified':player,
    'lotv_v1_regions/region-0001/villages/village-00001':{slots:[null,{uid:'someone-else'},null,null]}};
  const db={doc:path=>path,runTransaction:work=>work({get:async path=>({exists:!!data[path],data:()=>data[path]})})};
  await assert.rejects(()=>authenticateRoom(auth,db,'real-token-fixture-length-32-xxxx'),{code:'permission-denied'});
  data['lotv_v1_regions/region-0001/villages/village-00001'].slots[1].uid='verified';
  const verified=await authenticateRoom(auth,db,'real-token-fixture-length-32-xxxx');
  assert.equal(verified.uid,'verified');assert.equal(verified.seat,1);
});
test('cloud idle authority is reacquired on demand before a socket upgrade',async t=>{
 let active=false,acquisitions=0;
 const server=createSocketServer({layout:compileLayout(fixture),
   authority:()=>active,ensureAuthority:async()=>{acquisitions++;active=true;return true;},
   authenticate:async()=>member('a',0)});
 server.http.listen(0,'127.0.0.1');await once(server.http,'listening');
 t.after(()=>server.shutdown());
 const url='ws://127.0.0.1:'+server.http.address().port+'/v1/room';
 const s=new WebSocket(url);
 await once(s,'open'); assert.equal(acquisitions,1);
 const next=once(s,'message');s.send(JSON.stringify({type:'auth',idToken:'fixture',sceneRevision:fixture.sceneRevision}));
 const [payload]=await next;assert.equal(JSON.parse(payload).type,'joined');
 s.close();await once(s,'close');
 active=false;
 const res=await fetch('http://127.0.0.1:'+server.http.address().port+'/healthz');
 assert.equal(res.status,200);assert.equal(acquisitions,2);
});

test('public root liveness is minimal and cannot access room data or acquire authority',async t=>{
 let acquisitions=0,authCalls=0;
 const server=createSocketServer({layout:compileLayout(fixture),
   authority:()=>false,ensureAuthority:async()=>{acquisitions++;return false;},
   authenticate:async()=>{authCalls++;throw Error('denied');}});
 server.http.listen(0,'127.0.0.1');await once(server.http,'listening');
 t.after(()=>server.shutdown());
 const base='http://127.0.0.1:'+server.http.address().port;
 const root=await fetch(base+'/');
 assert.equal(root.status,200);
 assert.equal(await root.text(),'Lords of the Valley room service');
 assert.equal(root.headers.get('cache-control'),'no-store');
 const head=await fetch(base+'/',{method:'HEAD'});
 assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal((await fetch(base+'/v1/room')).status,404);
 assert.equal((await fetch(base+'/',{method:'POST'})).status,404);
 assert.equal(acquisitions,0);assert.equal(authCalls,0);
});
