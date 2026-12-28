// Server-owned simulation core. Not a deployed transport.
// A transport must validate Firebase ID token + membership on every new connection
// and supply read-only membership from the allocation transaction.
import {randomUUID} from 'node:crypto';
import {DomainError,CAPACITY} from './allocation.mjs';
const fail=(code,message)=>{throw new DomainError(code,message);};
const finite=n=>typeof n==='number' && Number.isFinite(n);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class VillageRoom {
  #members=new Map();
  #clock;
  #layout;
  #doors=[false,false,false,false];
  constructor(villageId,layout,clock=()=>performance.now()){
    if(!villageId||!layout||!Array.isArray(layout.spawns)||layout.spawns.length!==4
        || typeof layout.isWalkable!=='function')fail('invalid-argument','Authoritative scene layout required');
    this.villageId=villageId;this.#clock=clock;this.#layout=layout;
  }
  join(verifiedMember){
    const {uid,villageId,seat,playerName,familyName,appearance}=verifiedMember??{};
    if(!uid||villageId!==this.villageId||!Number.isInteger(seat)||seat<0||seat>=CAPACITY)
      fail('permission-denied','Not a member of this village');
    const existing=this.#members.get(uid);
    if(!existing && this.#members.size>=CAPACITY)fail('resource-exhausted','Room is full');
    if([...this.#members.values()].some(m=>m.uid!==uid && m.seat===seat))fail('failed-precondition','Village seat conflict');
    const spawn=existing?.position??this.#layout.spawns[seat];
    if(!this.#layout.isWalkable(spawn.x,spawn.z,this.#doors))fail('failed-precondition','Unsafe spawn');
    const session=randomUUID();
    this.#members.set(uid,{uid,seat,session,playerName,familyName,appearance,
      position:{x:spawn.x,z:spawn.z},yaw:existing?.yaw??0,seq:0,
      direction:{x:0,z:0},speed:0,lastInput:this.#clock(),budgetAt:this.#clock(),budget:24});
    return {session,villageId:this.villageId,seat,position:{...spawn}};
  }
  #member(uid,session){
    const m=this.#members.get(uid);
    if(!m || m.session!==session) fail('unauthenticated','Invalid or superseded session');
    return m;
  }
  input(uid,session,packet){
    const m=this.#member(uid,session),now=this.#clock();
    if(!packet||!Number.isSafeInteger(packet.sequence)||packet.sequence<=m.seq
      ||!finite(packet.x)||!finite(packet.z)||typeof packet.sprint!=='boolean')
      fail('invalid-argument','Stale or invalid movement input');
    const gap=packet.sequence-m.seq;if(gap>128)fail('invalid-argument','Input sequence gap');
    // Token bucket applies only to movement commands for this authenticated
    // connection; no per-frame Firestore I/O and no user-supplied elapsed time.
    m.budget=Math.min(24,m.budget+Math.max(0,now-m.budgetAt)*.024);
    m.budgetAt=now;
    if(m.budget<1)fail('resource-exhausted','Movement input throttled');
    m.budget-=1;m.seq=packet.sequence;
    const norm=Math.max(1,Math.hypot(packet.x,packet.z));
    m.direction={x:packet.x/norm,z:packet.z/norm};
    m.speed=packet.sprint?3.4:1.65;
    m.lastInput=now;
  }
  tick(fixedStepSeconds){
    // The hosting server schedules fixed ticks. An invalid delta cannot teleport.
    if(!finite(fixedStepSeconds)||fixedStepSeconds<=0||fixedStepSeconds>.1)
      fail('invalid-argument','Invalid server tick');
    const now=this.#clock();
    for(const m of this.#members.values()){
      if(now-m.lastInput>250){m.direction={x:0,z:0};m.speed=0;}
      const {x,z}=m.position;
      const dx=m.direction.x*m.speed*fixedStepSeconds,dz=m.direction.z*m.speed*fixedStepSeconds;
      const nx=x+dx,nz=z+dz;
      if(this.#layout.isWalkable(nx,nz,this.#doors)){m.position={x:nx,z:nz};}
      else {
        // Slide along walkable world boundaries, with collision logic defined by
        // server layout rather than a client collision report.
        if(this.#layout.isWalkable(nx,z,this.#doors))m.position={x:nx,z};
        if(this.#layout.isWalkable(m.position.x,nz,this.#doors))m.position.z=nz;
      }
      if(Math.hypot(dx,dz)>.0001)m.yaw=(Math.atan2(dx,dz)*180/Math.PI+360)%360;
    }
  }
  interact(uid,session,packet){
    const m=this.#member(uid,session),now=this.#clock();
    if(!Number.isSafeInteger(packet?.requestId)||packet.requestId<1||packet.requestId<=(m.lastInteractionId??0))
      fail('invalid-argument','Invalid interaction sequence');
    if(now-(m.lastInteractionAt??-1000)<350)fail('resource-exhausted','Interaction cooldown');
    m.lastInteractionId=packet.requestId;m.lastInteractionAt=now;
    const reject=code=>({requestId:packet.requestId,ok:false,code});
    if(packet.action==='door'){
      if(packet.seat!==m.seat)return reject('not-owner');
      const d=this.#layout.doors?.[m.seat];
      if(!d||Math.hypot(m.position.x-d.point.x,m.position.z-d.point.z)>2.0)return reject('too-far');
      const next=[...this.#doors];next[m.seat]=!next[m.seat];
      if([...this.#members.values()].some(p=>!this.#layout.isWalkable(p.position.x,p.position.z,next)))
        return reject('door-obstructed');
      this.#doors=next;
      return {requestId:packet.requestId,ok:true,code:next[m.seat]?'door-open':'door-closed'};
    }
    if(packet.action==='merchant'){
      const vendor=this.#layout.merchant;
      if(!vendor||Math.hypot(m.position.x-vendor.x,m.position.z-vendor.z)>vendor.radius)
        return reject('too-far');
      return {requestId:packet.requestId,ok:true,code:'merchant-greeting'};
    }
    return reject('unknown-action');
  }
  snapshot(uid,session){
    const viewer=this.#member(uid,session);
    return {villageId:this.villageId,ack:viewer.seq,doors:[...this.#doors],players:[...this.#members.values()].map(m=>({
      seat:m.seat,playerName:m.playerName,familyName:m.familyName,appearance:m.appearance,
      x:m.position.x,z:m.position.z,yaw:m.yaw
    }))};
  }
  leave(uid,session){
    this.#member(uid,session);this.#members.delete(uid);
  }
  get occupancy(){return this.#members.size;}
}
