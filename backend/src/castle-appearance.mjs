// Review-only future appearance protocol. Not callable-wired. The free
// original is implicit for every legacy/new account; no additional skin,
// store, price, purchase, grant or real entitlement is published here.
import {createHash} from 'node:crypto';
import {DomainError} from './allocation.mjs';
import {verifyMember} from './story.mjs';

export const FREE_SKIN='valley_original';
export const APPEARANCE_SCHEMA=1;
const MAX_SKINS=32, HISTORY=64;
const HOUSE='original_resident_house';
const PLAYER=uid=>'lotv_strategy_v2_players/'+uid;
const VILLAGE=ordinal=>'lotv_strategy_v2_villages/village-'+String(ordinal).padStart(6,'0');
const fail=(c,m)=>{throw new DomainError(c,m);};
const invalid=()=>fail('failed-precondition','APPEARANCE_STATE_INVALID');
const catalogError=()=>fail('failed-precondition','APPEARANCE_CATALOG_INVALID');
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&Object.keys(o).every(x=>k.includes(x));
const validSkin=id=>typeof id==='string'&&/^[a-z][a-z0-9_]{2,47}$/.test(id);
const validVersion=n=>integer(n,1,1000);
const validHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const validRequest=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,80}$/.test(id);
const sha=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const identity=d=>({skinId:d.skinId,version:d.version,manifestFingerprint:d.manifestFingerprint});
const equal=(a,b)=>a.skinId===b.skinId&&a.version===b.version&&a.manifestFingerprint===b.manifestFingerprint;
const validIdentity=x=>keys(x,['skinId','version','manifestFingerprint'])&&validSkin(x.skinId)&&validVersion(x.version)&&validHash(x.manifestFingerprint);
const FREE=Object.freeze({skinId:FREE_SKIN,version:1,manifestFingerprint:sha({skinId:FREE_SKIN,version:1,asset:'existing-approved-local-catalog'})});
const STAGES=['house','ground','second','full'];
export const APPROVED_LEVEL1_ASSET=HOUSE;

export function castleStage(homeTier){
 if(!integer(homeTier,0,10))invalid();
 if(homeTier===0)return 'unbuilt';if(homeTier===1)return 'house';
 if(homeTier<5)return 'ground';if(homeTier<10)return 'second';return 'full';
}
function stageSet(raw){
 // No client path or external URL. Every optional skin must preserve the
 // original approved level-one house and have all three later asset
 // digests for EACH detail budget. Digest alone is not art approval.
 if(!keys(raw,STAGES)||raw.house!==HOUSE||!validHash(raw.ground)||!validHash(raw.second)||!validHash(raw.full)||new Set([raw.ground,raw.second,raw.full]).size!==3)catalogError();
 return Object.freeze({house:HOUSE,ground:raw.ground,second:raw.second,full:raw.full});
}
function compileCatalog(extras){
 if(!Array.isArray(extras)||extras.length>MAX_SKINS)catalogError();
 const catalog=new Map([[FREE_SKIN,FREE]]);
 for(const raw of extras){
  if(!keys(raw,['skinId','version','approvedManifestSha256','map','estate'])||
     !validSkin(raw.skinId)||catalog.has(raw.skinId)||!validVersion(raw.version)||!validHash(raw.approvedManifestSha256))catalogError();
  const row={skinId:raw.skinId,version:raw.version,approvedManifestSha256:raw.approvedManifestSha256,
   map:stageSet(raw.map),estate:stageSet(raw.estate)};
  catalog.set(raw.skinId,Object.freeze({...row,manifestFingerprint:sha(row)}));
 }
 return catalog;
}
// Future build/release authorities can populate a reviewed SERVER catalog.
// This empty list must remain empty until actual complete art is approved.
export const PUBLISHED_CASTLE_SKINS=Object.freeze([]);
function request(raw){
 if(raw?.action==='open'&&keys(raw,['action']))return raw;
 if(raw?.action==='select'&&keys(raw,['action','requestId','expectedRevision','skinId','version'])&&
    validRequest(raw.requestId)&&integer(raw.expectedRevision,0,Number.MAX_SAFE_INTEGER-1)&&
    validSkin(raw.skinId)&&validVersion(raw.version))return raw;
 fail('invalid-argument','APPEARANCE_REQUEST_INVALID');
}
function entitlements(raw){
 // This module never creates, credits or changes entitlements. A separate
 // owner-authorized system would be required; omitted deliberately.
 if(raw===undefined)return [];
 if(!keys(raw,['schemaVersion','entries'])||raw.schemaVersion!==APPEARANCE_SCHEMA||
    !Array.isArray(raw.entries)||raw.entries.length>MAX_SKINS)invalid();
 const used=new Set();
 for(const e of raw.entries){
  if(!validIdentity(e)||e.skinId===FREE_SKIN||used.has(e.skinId))invalid();
  used.add(e.skinId);
 }
 return raw.entries;
}
const owns=(owned,d)=>d.skinId===FREE_SKIN||owned.some(e=>equal(e,d));
function selection(raw,publicRaw){
 // A legacy owner with no selection records is free by default, no read
 // writes or migration. Any actual cosmetic mutation must keep private and
 // public slot identity in sync, atomically in the same transaction.
 if(raw===undefined){
  if(publicRaw!==undefined)invalid();
  return {schemaVersion:APPEARANCE_SCHEMA,revision:0,selected:identity(FREE),history:[]};
 }
 if(!keys(raw,['schemaVersion','revision','selected','history'])||raw.schemaVersion!==APPEARANCE_SCHEMA||
    !integer(raw.revision,1,Number.MAX_SAFE_INTEGER)||!validIdentity(raw.selected)||
    !keys(publicRaw,['skinId','version'])||publicRaw.skinId!==raw.selected.skinId||publicRaw.version!==raw.selected.version||
    !Array.isArray(raw.history)||raw.history.length!==Math.min(HISTORY,raw.revision))invalid();
 const used=new Set();
 for(let i=0;i<raw.history.length;i++){
  const h=raw.history[i];
  if(!keys(h,['requestId','expectedRevision','selected'])||!validRequest(h.requestId)||used.has(h.requestId)||
    h.expectedRevision!==raw.revision-raw.history.length+i||!validIdentity(h.selected))invalid();
  used.add(h.requestId);
 }
 if(!equal(raw.history[raw.history.length-1].selected,raw.selected))invalid();
 return raw;
}
function available(owned,catalog,s){
 const current=catalog.get(s.skinId);
 return Boolean(current&&equal(current,s)&&owns(owned,current));
}
function project(s,owned,p,catalog,receipt=null){
 // Old assets, unavailable catalog versions or absent ownership stay on
 // the original local appearance. No arbitrary paths are in any response.
 const current=available(owned,catalog,s.selected)?s.selected:FREE;
 const stage=castleStage(p.homeTier);
 return {schemaVersion:APPEARANCE_SCHEMA,revision:s.revision,homeTier:p.homeTier,stage,
  // Stage 1 always resolves to the original inherited house. The same
  // eligible selected ID/version is used at both scene budgets afterward.
  selected:{skinId:current.skinId,version:current.version},
  renderSkin:{skinId:stage==='house'||stage==='unbuilt'?FREE_SKIN:current.skinId,
              version:stage==='house'||stage==='unbuilt'?FREE.version:current.version},
  selectionUnavailable:!equal(current,s.selected),
  available:[{skinId:FREE_SKIN,version:FREE.version},...owned.filter(e=>available(owned,catalog,e)).map(e=>({skinId:e.skinId,version:e.version}))],
  receipt};
}
const receipt=(id,chosen,replayed)=>({requestId:id,skinId:chosen.skinId,version:chosen.version,replayed});

// No live routing in this review. Server-only catalog input; do NOT pass
// callable request content to this factory.
export function createCastleAppearanceAction(extras=PUBLISHED_CASTLE_SKINS){
 const catalog=compileCatalog(extras);
 return async function castleAppearanceAction(store,uid,raw){
  if(typeof uid!=='string'||!/^[^/\p{C}]{1,128}$/u.test(uid))fail('unauthenticated','AUTH_REQUIRED');
  const req=request(raw);
  return store.run(async tx=>{
   const path=PLAYER(uid),p=await tx.read(path);
   if(!p||p.status!=='active'||!integer(p.ordinal,1,999999))fail('permission-denied','APPEARANCE_MEMBERSHIP_REQUIRED');
   const vp=VILLAGE(p.ordinal),v=await tx.read(vp);
   verifyMember(p,v,uid);
   castleStage(p.homeTier);
   const slot=v.slots[p.seat],owned=entitlements(p.castleSkinEntitlementsV1);
   const s=selection(p.castleAppearanceV1,slot.castleAppearanceV1);
   if(req.action==='open')return project(s,owned,p,catalog);
   const old=s.history.find(h=>h.requestId===req.requestId);
   if(old){
    if(old.expectedRevision!==req.expectedRevision||old.selected.skinId!==req.skinId||old.selected.version!==req.version)
     fail('invalid-argument','APPEARANCE_REQUEST_REUSED');
    return project(s,owned,p,catalog,receipt(req.requestId,old.selected,true));
   }
   if(req.expectedRevision!==s.revision)fail('failed-precondition','APPEARANCE_STATE_CHANGED');
   const def=catalog.get(req.skinId);
   if(!def||def.version!==req.version)fail('failed-precondition','APPEARANCE_UNAVAILABLE');
   if(!owns(owned,def))fail('permission-denied','APPEARANCE_NOT_OWNED');
   if(def.skinId!==FREE_SKIN&&p.homeTier<2)fail('failed-precondition','APPEARANCE_HOME_REQUIRED');
   const chosen=identity(def);
   // Already-selected is a read-only failure; no fake receipt, no revision
   // change, and no redundant public slot write.
   if(equal(chosen,s.selected))fail('failed-precondition','APPEARANCE_ALREADY_SELECTED');
   if(s.revision===Number.MAX_SAFE_INTEGER||!integer(v.revision,0,Number.MAX_SAFE_INTEGER-1))invalid();
   const next={schemaVersion:APPEARANCE_SCHEMA,revision:s.revision+1,selected:chosen,
    history:[...s.history,{requestId:req.requestId,expectedRevision:req.expectedRevision,selected:chosen}].slice(-HISTORY)};
   const publicAppearance={skinId:chosen.skinId,version:chosen.version};
   // Validate proposed state again; neither balance/home/farm/expanded,
   // ownership ledger nor economy ownRevision changes. Public revision
   // increments exactly once to invalidate the selected map appearance.
   selection(next,publicAppearance);
   const slots=v.slots.slice();slots[p.seat]={...slot,castleAppearanceV1:publicAppearance};
   tx.write(path,{...p,castleAppearanceV1:next});
   tx.write(vp,{...v,slots,revision:v.revision+1});
   return project(next,owned,p,catalog,receipt(req.requestId,chosen,false));
  });
 };
}
export const castleAppearanceAction=createCastleAppearanceAction();
