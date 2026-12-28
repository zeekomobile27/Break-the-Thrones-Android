import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VillageRoom} from '../src/room.mjs';
// Test territory and fake clock only. The production layout must be exported from
// the approved Unity scene, matched with its collision paths, and independently checked.
function create(){
 let now=0;
 const layout={spawns:[{x:0,z:0},{x:1,z:0},{x:-1,z:0},{x:0,z:1}],
 isWalkable:(x,z)=>Math.abs(x)<=10 && Math.abs(z)<=10 && !(x>2&&x<4&&z>-1&&z<1)};
 const room=new VillageRoom('village-00001',layout,()=>now);
 return {room,advance:ms=>{now+=ms;},layout};
}
const member=(seat,villageId='village-00001',uid='uid'+seat)=>({uid,seat,villageId,playerName:'Player '+seat,familyName:'Family '+seat,appearance:{face:'face01'}});
test('room reflects genuine authenticated joins, not generated peers',()=>{
 const {room}=create();const a=room.join(member(0));assert.equal(room.snapshot('uid0',a.session).players.length,1);
 const b=room.join(member(1));assert.equal(room.snapshot('uid0',a.session).players.length,2);
 assert(!JSON.stringify(room.snapshot('uid0',a.session)).includes('uid1'));
 room.leave('uid1',b.session);assert.equal(room.occupancy,1);
});
test('foreign village, duplicate seat, and fifth member are refused',()=>{
 const {room}=create();for(let i=0;i<4;i++)room.join(member(i));
 assert.throws(()=>room.join(member(0,'village-00002','f')), {code:'permission-denied'});
 assert.throws(()=>room.join(member(4,'village-00001','f')), {code:'permission-denied'});
 assert.throws(()=>room.join(member(0,'village-00001','f')), {code:'resource-exhausted'});
});
test('reconnection invalidates old session; stale packet is rejected',()=>{
 const {room}=create();const a=room.join(member(0));const b=room.join(member(0));
 assert.throws(()=>room.input('uid0',a.session,{sequence:1,x:1,z:0,sprint:false}),{code:'unauthenticated'});
 room.input('uid0',b.session,{sequence:1,x:1,z:0,sprint:false});
 assert.throws(()=>room.input('uid0',b.session,{sequence:1,x:1,z:0,sprint:false}),{code:'invalid-argument'});
 assert.equal(room.occupancy,1);
});
test('server speed limit and collision boundary; client claimed position ignored',()=>{
 const {room,advance}=create();const a=room.join(member(0));
 for(let i=1;i<=50;i++){room.input('uid0',a.session,{sequence:i,x:9999,z:0,sprint:true,xPosition:9000});room.tick(.05);advance(50);}
 const p=room.snapshot('uid0',a.session).players[0];
 assert(p.x<=2&&p.x>1.5);assert(p.z===0);assert.equal(room.snapshot('uid0',a.session).ack,50);
});
test('stops stale movement when input ceases',()=>{
 const {room,advance}=create();const a=room.join(member(0));
 room.input('uid0',a.session,{sequence:1,x:1,z:0,sprint:false});room.tick(.05);
 const before=room.snapshot('uid0',a.session).players[0].x;
 advance(400);room.tick(.05);assert.equal(room.snapshot('uid0',a.session).players[0].x,before);
});
test('limits flood and invalid values',()=>{
 const {room}=create();const a=room.join(member(0));
 for(let i=1;i<=24;i++)room.input('uid0',a.session,{sequence:i,x:1,z:0,sprint:false});
 assert.throws(()=>room.input('uid0',a.session,{sequence:25,x:1,z:0,sprint:false}),{code:'resource-exhausted'});
 assert.throws(()=>room.input('uid0',a.session,{sequence:25,x:NaN,z:0,sprint:false}),{code:'invalid-argument'});
 assert.throws(()=>room.tick(1),{code:'invalid-argument'});
});
