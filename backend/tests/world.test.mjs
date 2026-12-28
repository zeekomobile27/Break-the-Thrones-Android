import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compileLayout} from '../src/layout.mjs';
import {VillageRoom} from '../src/room.mjs';
const data=JSON.parse(await readFile(new URL('../world/village-001.json',import.meta.url)));
const layout=compileLayout(data);
const member=seat=>({uid:'u'+seat,seat,villageId:'v001',playerName:'P',familyName:'F'});
test('actual world collision map has 4 independent houses, safe walking paths, closed and open doors',()=>{
 assert.equal(data.houses.length,4);
 for(const d of data.doors){
  const house=data.houses[d.seat],p=d.point;
  assert(layout.isWalkable(data.spawns[d.seat].x,data.spawns[d.seat].z));
  assert(!layout.isWalkable(p.x,p.z));
  const open=[false,false,false,false];open[d.seat]=true;
  assert(layout.isWalkable(p.x,p.z,open));
  assert(layout.isWalkable(house.x,house.z,open));
 }
 assert(layout.isWalkable(0,3));assert(!layout.isWalkable(0,0));
 assert(!layout.isWalkable(20.45,4));assert(layout.isWalkable(20.45,0));
});
test('server owns door access, distance, passage and snapshot; another seat cannot open',()=>{
 let now=0;const r=new VillageRoom('v001',layout,()=>now);
 const a=r.join(member(0)),b=r.join(member(1));
 assert.equal(r.interact('u1',b.session,{requestId:1,action:'door',seat:0}).code,'not-owner');
 assert.equal(r.interact('u0',a.session,{requestId:1,action:'door',seat:0}).code,'door-open');
 assert.equal(r.snapshot('u1',b.session).doors[0],true);
 for(let seq=1;seq<=40;seq++){now+=50;r.input('u0',a.session,{sequence:seq,x:0,z:1,sprint:false});r.tick(.05);}
 assert(r.snapshot('u0',a.session).players.find(p=>p.seat===0).z>8);
 assert.equal(r.interact('u1',b.session,{requestId:2,action:'merchant'}).code,'too-far');
});
