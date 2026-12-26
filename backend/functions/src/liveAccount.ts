// Private profile and explicit deletion request. Never a source of game balances.
import {exactFields} from './integrity';
export type Profile={displayName:string;avatarKind:'default'|'builtin'|'custom';avatarResource:string;avatarBase64:string};
export type LiveAccount={schemaVersion:1;ownerUid:string;revision:number;createdAtMs:number;updatedAtMs:number;deletionPending:boolean;profile:Profile};
const fail=()=>{throw Error('LIVE_ACCOUNT_INTEGRITY');};
const int=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const safeName=(v:unknown):v is string=>typeof v==='string'&&v===v.trim()&&[...v].length>=1&&[...v].length<=32&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v);
const keys=['displayName','avatarKind','avatarResource','avatarBase64'];
export function checkedProfile(raw:unknown):Profile{
 if(!exactFields(raw,keys))return fail();
 const p=raw as Profile;
 if(!safeName(p.displayName)||typeof p.avatarResource!=='string'||typeof p.avatarBase64!=='string')return fail();
 if(p.avatarKind==='default'&&p.avatarResource===''&&p.avatarBase64==='')return p;
 if(p.avatarKind==='builtin'&&['king','knight','assassin','emperor'].includes(p.avatarResource)&&p.avatarBase64==='')return p;
 if(p.avatarKind==='custom'&&p.avatarResource===''&&p.avatarBase64.length<=28000&&/^[A-Za-z0-9+/]+={0,2}$/.test(p.avatarBase64)){
  const bytes=Buffer.from(p.avatarBase64,'base64');
  if(bytes.length>=20&&bytes.length<=21000&&bytes.toString('base64')===p.avatarBase64&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)===bytes.length-8)return p;
 }
 return fail();
}
export function checkLiveAccount(raw:unknown,uid:string):LiveAccount{
 if(!exactFields(raw,['schemaVersion','ownerUid','revision','createdAtMs','updatedAtMs','deletionPending','profile']))return fail();
 const a=raw as LiveAccount;
 if(a.schemaVersion!==1||a.ownerUid!==uid||!int(a.revision)||a.revision<1||a.revision>1_000_000_000||!int(a.createdAtMs)||!int(a.updatedAtMs)||a.updatedAtMs<a.createdAtMs||typeof a.deletionPending!=='boolean')return fail();
 checkedProfile(a.profile);return a;
}
export function initialLiveAccount(uid:string,token:unknown,now:number):LiveAccount{
 const t=token as {name?:unknown}|undefined;
 const name=typeof t?.name==='string'?[...t.name.trim()].slice(0,32).join(''):'';
 return checkLiveAccount({schemaVersion:1,ownerUid:uid,revision:1,createdAtMs:now,updatedAtMs:now,deletionPending:false,profile:{displayName:safeName(name)?name:'Player',avatarKind:'default',avatarResource:'',avatarBase64:''}},uid);
}
export function profileView(a:LiveAccount){return {revision:a.revision,profile:a.profile,deletionPending:a.deletionPending,updatedAtMs:a.updatedAtMs};}
export function recentAuthentication(token:unknown,now:number):boolean{
 const seconds=(token as {auth_time?:unknown}|undefined)?.auth_time;
 return int(seconds)&&seconds*1000<=now+5000&&now-seconds*1000<=300000;
}
