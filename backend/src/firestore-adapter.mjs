// Server-only adapter; requires the project's firebase-admin installation.
// No deployment config or writes are executed when importing this module.
export function firestoreStore(db, serverTimestamp){
  return {
    run: work => db.runTransaction(async transaction => {
      let writing=false;
      return work({
        read: async path => {
          if(writing) throw new Error('Firestore requires all reads before writes');
          const s=await transaction.get(db.doc(path));
          return s.exists?s.data():null;
        },
        create: (path,data)=>{writing=true; transaction.create(db.doc(path),data);},
        write: (path,data)=>{writing=true; transaction.set(db.doc(path),data);},
        serverTime: serverTimestamp
      });
    })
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
