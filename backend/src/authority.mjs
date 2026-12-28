import {randomUUID} from 'node:crypto';
// One process may serve authoritative rooms for the private 001 deployment.
// Cloud Run can briefly overlap revisions even with max-instances=1. A durable
// fencing lease prevents divergent simulations; no Firestore write per movement.
export class AuthorityLease {
  constructor(db,{clock=Date.now,ttlMs=45000,instanceId=randomUUID()}={}){
    this.db=db;this.clock=clock;this.ttlMs=ttlMs;this.instanceId=instanceId;this.validUntil=0;
    this.ref=db.doc('lotv_v1_authority/room-host');
  }
  async acquire(){
    const expires=await this.db.runTransaction(async tx=>{
      const snap=await tx.get(this.ref),old=snap.exists?snap.data():null,now=this.clock();
      if(old&&old.owner!==this.instanceId&&old.expiresAt>now)return 0;
      const next=now+this.ttlMs;
      tx.set(this.ref,{owner:this.instanceId,expiresAt:next,schemaVersion:1});return next;
    });
    this.validUntil=expires;return this.active;
  }
  get active(){return this.validUntil>this.clock()+3000;}
  async release(){
    this.validUntil=0;
    await this.db.runTransaction(async tx=>{
      const s=await tx.get(this.ref);
      if(s.exists&&s.data().owner===this.instanceId)tx.delete(this.ref);
    });
  }
}
