// Server-only adapter; requires the project's firebase-admin installation.
// No deployment config or writes are executed when importing this module.
export function firestoreStore(db, serverTimestamp){
  return {
    run: (work,{readOnly=false}={}) => db.runTransaction(async transaction => {
      let writing=false;
      return work({
        read: async path => {
          if(writing) throw new Error('Firestore requires all reads before writes');
          const s=await transaction.get(db.doc(path));
          return s.exists?s.data():null;
        },
        // Batch current document reads in the same durable transaction.
        // Never serve cached documents; map snapshots by path even if reordered.
        readMany: async paths => {
          if(writing) throw new Error('Firestore requires all reads before writes');
          if(!Array.isArray(paths)||paths.length===0||new Set(paths).size!==paths.length)
            throw new Error('Invalid batch document reads');
          const refs=paths.map(path=>db.doc(path));
          const snapshots=await transaction.getAll(...refs);
          const byPath=new Map(snapshots.map(snapshot=>[snapshot.ref.path,snapshot]));
          return paths.map(path=>{
            const snapshot=byPath.get(path);
            if(!snapshot)throw new Error('Incomplete Firestore batch response');
            return snapshot.exists?snapshot.data():null;
          });
        },
        create: (path,data)=>{
          if(readOnly) throw new Error('Cannot create in a read-only transaction');
          writing=true;transaction.create(db.doc(path),data);
        },
        write: (path,data)=>{
          if(readOnly) throw new Error('Cannot write in a read-only transaction');
          writing=true;transaction.set(db.doc(path),data);
        },
        serverTime: serverTimestamp
      });
    },readOnly?{readOnly:true}:undefined)
  };
}
// Call only inside an authenticated callable route. Recheck disabled/deleted state,
// and reject anonymous/unverified accounts. Never use raw client UID.
export async function verifiedAccountUid(authService, requestAuth){
  const uid=requestAuth?.uid;
  if(!uid || requestAuth.token?.firebase?.sign_in_provider==='anonymous')
    throw Object.assign(new Error('Verified account required'),{code:'unauthenticated'});
  const user=await authService.getUser(uid).catch(e=>{
    if(e?.code==='auth/user-not-found') throw Object.assign(new Error('Account removed'),{code:'permission-denied'});
    throw e;
  });
  if(user.disabled || !user.emailVerified)
    throw Object.assign(new Error('Verified active account required'),{code:'permission-denied'});
  const since=Date.parse(user.tokensValidAfterTime??'');
  const issued=requestAuth.token?.auth_time;
  if(Number.isFinite(since)&&(!Number.isFinite(issued)||issued*1000<since))
    throw Object.assign(new Error('Account session revoked'),{code:'unauthenticated'});
  return uid;
}
