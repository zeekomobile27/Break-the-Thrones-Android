import {DomainError} from './allocation.mjs';
import {verifiedAccountUid} from './firestore-adapter.mjs';

// Membership comes from the same durable allocation used by the callable.
// No seat, village, UID or appearance from a socket packet is trusted.
export async function authenticateRoom(auth, db, idToken){
  if(typeof idToken!=='string'||idToken.length<32||idToken.length>8192)
    throw new DomainError('unauthenticated','Token required');
  const decoded=await auth.verifyIdToken(idToken,true);
  const uid=await verifiedAccountUid(auth,{uid:decoded.uid,token:decoded});
  if(typeof uid!=='string'||uid.includes('/')||!Number.isFinite(decoded.exp)||decoded.exp<=Date.now()/1000)
    throw new DomainError('unauthenticated','Invalid identity');
  return db.runTransaction(async tx=>{
    const p=await tx.get(db.doc('lotv_v1_players/'+uid));
    const player=p.exists?p.data():null;
    if(!player||player.status!=='active'||!/^region-\d{4,8}$/.test(player.regionId)
      ||!/^village-\d{5,}$/.test(player.villageId)||!Number.isInteger(player.seat)
      ||player.seat<0||player.seat>3)throw new DomainError('permission-denied','Village assignment required');
    const v=await tx.get(db.doc('lotv_v1_regions/'+player.regionId+'/villages/'+player.villageId));
    const village=v.exists?v.data():null;
    if(!Array.isArray(village?.slots)||village.slots.length!==4||village.slots[player.seat]?.uid!==uid)
      throw new DomainError('permission-denied','Membership integrity failed');
    return {uid,roomKey:player.regionId+'/'+player.villageId,villageId:player.villageId,
      seat:player.seat,playerName:player.playerName,familyName:player.familyName,
      appearance:{face:player.face,hair:player.hair,clothing:player.clothing,crest:player.crest},
      expiresAt:decoded.exp*1000};
  });
}
