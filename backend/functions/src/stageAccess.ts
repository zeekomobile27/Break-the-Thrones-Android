// Closed beta only: no production project, emulator token, or player-supplied identity.
export type Env=Record<string,string|undefined>;
export type Access={mode:'DEMO'}|{mode:'STAGE',project:string,uids:ReadonlySet<string>}|{mode:'LIVE',project:'break-the-thrones',uids:ReadonlySet<string>}|{mode:'CLOSED'};
export type Identity={uid:string,token?:unknown};
export const STAGE_PROTOCOL=1;
const stageProject=/^btt-stage-[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?$/;
const safeUid=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&! /^(internal-|practice-|demo-)/i.test(v);
export function access(env:Env):Access {
 // Original project has its own explicit gate, separate from Stage and DEMO.
 if(env.BTT_LIVE_ENABLED==='true'){
  if(env.BTT_STAGE_ENABLED==='true'||env.BTT_LIVE_PROJECT!=='break-the-thrones'||env.GCLOUD_PROJECT!=='break-the-thrones'||
    (env.GOOGLE_CLOUD_PROJECT!==undefined&&env.GOOGLE_CLOUD_PROJECT!=='break-the-thrones')||env.FUNCTIONS_EMULATOR==='true'||
    Object.keys(env).some(k=>k.endsWith('EMULATOR_HOST')&&env[k]!==undefined))return {mode:'CLOSED'};
  try{
   if(env.FIREBASE_CONFIG!==undefined&&JSON.parse(env.FIREBASE_CONFIG)?.projectId!=='break-the-thrones')return {mode:'CLOSED'};
   const ids:unknown=JSON.parse(env.BTT_LIVE_UIDS??'[]');
   if(!Array.isArray(ids)||ids.length<1||ids.length>20||!ids.every(safeUid)||new Set(ids).size!==ids.length)return {mode:'CLOSED'};
   return {mode:'LIVE',project:'break-the-thrones',uids:new Set(ids)};
  }catch{return {mode:'CLOSED'};}
 }
 if(env.BTT_LIVE_ENABLED!==undefined&&env.BTT_LIVE_ENABLED!=='false')return {mode:'CLOSED'};

 if(env.BTT_STAGE_ENABLED!=='true'){
  return env.FUNCTIONS_EMULATOR==='true'&&!!env.FIRESTORE_EMULATOR_HOST&&!!env.FIREBASE_AUTH_EMULATOR_HOST&&env.GCLOUD_PROJECT==='demo-break-the-thrones'?{mode:'DEMO'}:{mode:'CLOSED'};
 }
 const project=env.BTT_STAGE_PROJECT;
 if(!project||!stageProject.test(project)||env.GCLOUD_PROJECT!==project||(env.GOOGLE_CLOUD_PROJECT!==undefined&&env.GOOGLE_CLOUD_PROJECT!==project)||env.FUNCTIONS_EMULATOR==='true'||env.FIRESTORE_EMULATOR_HOST!==undefined||env.FIREBASE_AUTH_EMULATOR_HOST!==undefined||env.DATASTORE_EMULATOR_HOST!==undefined)return {mode:'CLOSED'};
 try{
  if(env.FIREBASE_CONFIG!==undefined&&JSON.parse(env.FIREBASE_CONFIG)?.projectId!==project)return {mode:'CLOSED'};
  const ids:unknown=JSON.parse(env.BTT_STAGE_UIDS??'[]');
  if(!Array.isArray(ids)||ids.length<1||ids.length>20||!ids.every(safeUid)||new Set(ids).size!==ids.length)return {mode:'CLOSED'};
  return {mode:'STAGE',project,uids:new Set(ids)};
 }catch{return {mode:'CLOSED'};}
}
export function stageAllowed(config:Extract<Access,{mode:'STAGE'}>,auth:Identity):boolean {
 if(!safeUid(auth.uid)||!config.uids.has(auth.uid)||!auth.token||typeof auth.token!=='object')return false;
 const t=auth.token as Record<string,unknown>,f=t.firebase as Record<string,unknown>|undefined;
 return t.aud===config.project&&t.iss==='https://securetoken.google.com/'+config.project&&t.sub===auth.uid&&t.email_verified===true&&t.bttStage===true&&(f?.sign_in_provider==='password'||f?.sign_in_provider==='google.com');
}
export function liveAllowed(config:Extract<Access,{mode:'LIVE'}>,auth:Identity):boolean {
 if(!safeUid(auth.uid)||!config.uids.has(auth.uid)||!auth.token||typeof auth.token!=='object')return false;
 const t=auth.token as Record<string,unknown>,f=t.firebase as Record<string,unknown>|undefined;
 return t.aud===config.project&&t.iss==='https://securetoken.google.com/'+config.project&&t.sub===auth.uid&&t.email_verified===true&&t.bttLive===true&&f?.sign_in_provider==='google.com';
}
export const STAGE_WINDOW_MS=60_000;
export const STAGE_READ_LIMIT=150,STAGE_WRITE_LIMIT=45;
export type Budget={version:1,window:number,reads:number,writes:number};
export function takeBudget(raw:unknown,now:number,read:boolean,readLimit=STAGE_READ_LIMIT,writeLimit=STAGE_WRITE_LIMIT):Budget {
 if(!Number.isSafeInteger(now)||now<0)throw Error('STAGE_BUDGET_INTEGRITY');
 const window=Math.floor(now/STAGE_WINDOW_MS);
 let b:Budget={version:1,window,reads:0,writes:0};
 if(raw!==undefined){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('STAGE_BUDGET_INTEGRITY');
  const r=raw as Budget;
  if(Object.keys(r).sort().join(',')!=='reads,version,window,writes'||r.version!==1||!Number.isSafeInteger(r.window)||r.window<0||r.window>window||!Number.isSafeInteger(r.reads)||r.reads<0||r.reads>readLimit||!Number.isSafeInteger(r.writes)||r.writes<0||r.writes>writeLimit)throw Error('STAGE_BUDGET_INTEGRITY');
  if(r.window===window)b={...r};
 }
 if(read?b.reads>=readLimit:b.writes>=writeLimit)throw Error('STAGE_RATE_LIMIT');
 if(read)b.reads++;else b.writes++;
 return b;
}
