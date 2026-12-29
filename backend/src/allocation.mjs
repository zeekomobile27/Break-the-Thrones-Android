// LOTV: server-only, dependency-free transactional village domain.
// The adapter must serialize all reads/writes in one durable transaction.
import {createHash} from 'node:crypto';
export const CAPACITY = 4;
export const DEFAULT_REGION_LIMIT = 1000;
const BASE_NAMES = [
  ['عين الوادي','Ayn Al-Wadi'], ['حصن الرمل','Sand Fort'],
  ['وادي النخيل','Palm Valley'], ['قرية النبع','The Spring'],
  ['باب الجبل','Mountain Gate'], ['سهل السدر','Sidr Plain'],
  ['دار القافلة','Caravan Haven'], ['ظل الساقية','Canal Shade']
];
export class DomainError extends Error {
  constructor(code, message) {super(message); this.code = code;}
}
const error = (code,msg) => {throw new DomainError(code,msg);};
const normalize = s => s.normalize('NFKC').trim().replace(/ +/g,' ');
export function nameKey(value) {
  return normalize(value).toLocaleLowerCase('en')
    .replace(/[\u064B-\u065F\u0670\u0640]/g,'');
}
function validateName(value,label) {
  if(typeof value !== 'string' || value.length > 100) error('invalid-argument',label+' missing');
  const n=normalize(value);
  const size=[...n].length;
  if(size<2 || size>28 || !/^[\p{Script=Arabic}\p{Script=Latin}\p{N}]+(?:[ -][\p{Script=Arabic}\p{Script=Latin}\p{N}]+)*$/u.test(n))
    error('invalid-argument', label+' invalid');
  // Reject invisible/control characters (including those in Arabic Unicode blocks).
  if(/[\p{C}]/u.test(n)) error('invalid-argument',label+' invalid');
  return n;
}
const allowedAppearance = Object.freeze({
  face:['face01','face02','face03'], hair:['hair01','hair02','hair03'],
  clothing:['robe01','robe02','robe03'], crest:['palm','moon','spring','mountain']
});
// Stable server-authoritative complete outfit IDs.
export const OUTFITS=Object.freeze({
  outfit01:Object.freeze({hair:'hair01',clothing:'robe01'}),
  outfit02:Object.freeze({hair:'hair02',clothing:'robe02'}),
  outfit03:Object.freeze({hair:'hair03',clothing:'robe03'})
});
export function validateCreation(raw) {
  if(!raw || typeof raw!=='object') error('invalid-argument','Creation data required');
  const appearance={};
  for(const [k,values] of Object.entries(allowedAppearance)) {
    if(!values.includes(raw[k])) error('invalid-argument', k+' invalid');
    appearance[k]=raw[k];
  }
  return {playerName:validateName(raw.playerName,'playerName'),
    familyName:validateName(raw.familyName,'familyName'),
    language:raw.language==='ar'?'ar':'en', ...appearance};
}
function validateVerifiedUid(uid) {
  if(typeof uid!=='string' || !uid || uid.length>128 || /[\/\p{C}]/u.test(uid))
    error('unauthenticated','No verified Firebase UID');
}
const paths = {
  player:uid=>'lotv_v1_players/'+uid,
  region:id=>'lotv_v1_regions/'+id,
  village:(r,v)=>'lotv_v1_regions/'+r+'/villages/'+v,
  family:id=>'lotv_v1_families/'+id
};
const idFor = n=>'village-'+String(n).padStart(5,'0');
function makeVillage(id,ordinal) {
  const [ar,en]=BASE_NAMES[(ordinal-1)%BASE_NAMES.length];
  const suffix=ordinal>BASE_NAMES.length?' '+String(ordinal):'';
  return {id, ordinal, nameAr:ar+suffix, nameEn:en+suffix, slots:[null,null,null,null], schemaVersion:1};
}
function response(p,v){
  // Never include other UIDs, private names, emails, accounts, or inventory.
  return {regionId:p.regionId, villageId:v.id, villageName:{ar:v.nameAr,en:v.nameEn},
    ownSeat:p.seat, ownFamilyId:p.familyId, playerName:p.playerName,
    familyName:p.familyName, face:p.face,hair:p.hair,clothing:p.clothing,
    crest:p.crest, language:p.language,
    occupants:v.slots.map((s,seat)=>s?{seat,playerName:s.playerName,
      familyName:s.familyName,crest:s.crest,face:s.face,hair:s.hair,clothing:s.clothing}:null)};
}
// Transaction adapter contract: run(work), read(path)-> object|null,
// create(path, value), write(path,value), serverTime() (an authoritative sentinel).
// Authentication is performed by the caller's Firebase wrapper, not by a UID in request data.
export async function enterVillage(store, verifiedUid, rawCreation, config={}){
  validateVerifiedUid(verifiedUid);
  const regionId=config.regionId??'region-0001';
  const regionLimit=config.regionLimit??DEFAULT_REGION_LIMIT;
  if(!/^region-[0-9]{4,8}$/.test(regionId)||!Number.isInteger(regionLimit)||regionLimit<4)
    error('internal','Invalid server allocation configuration');
  const ppath=paths.player(verifiedUid);
  return store.run(async tx=>{
    const player=await tx.read(ppath);
    if(player){
      if(player.status!=='active') error('permission-denied','Account unavailable');
      const village=await tx.read(paths.village(player.regionId,player.villageId));
      if(!village || village.slots[player.seat]?.uid!==verifiedUid)
        error('failed-precondition','Membership integrity check failed');
      return response(player,village); // retry/relogin: same permanent seat
    }
    if(rawCreation==null)return {needsCreation:true};
    const creation=validateCreation(rawCreation);
    const rpath=paths.region(regionId);
    const loadedRegion=await tx.read(rpath);
    const region=loadedRegion??{id:regionId,memberCount:0,schemaVersion:1};
    if(!Number.isInteger(region.memberCount)||region.memberCount<0) error('failed-precondition','Region state corrupt');
    if(region.memberCount>=regionLimit) error('resource-exhausted','Region at configured capacity');
    const ordinal=Math.floor(region.memberCount/CAPACITY)+1;
    const villageId=idFor(ordinal);
    const vpath=paths.village(regionId,villageId);
    const loadedVillage=await tx.read(vpath);
    const village=loadedVillage??makeVillage(villageId,ordinal);
    if(village.slots.length!==CAPACITY) error('failed-precondition','Invalid village capacity');
    const occupied=village.slots.filter(Boolean).length;
    if(occupied!==region.memberCount%CAPACITY) error('failed-precondition','Allocation state inconsistent');
    const seat=village.slots.indexOf(null);
    if(seat<0) error('failed-precondition','No vacant seat');
    if(village.slots.some(s=>s && nameKey(s.familyName)===nameKey(creation.familyName))) error('already-exists','Family name exists in assigned village');
    const familyId='family-'+createHash('sha256').update(verifiedUid).digest('hex').slice(0,32);
    const fpath=paths.family(familyId);
    if(await tx.read(fpath)) error('failed-precondition','Existing family without player record');
    const p={uid:verifiedUid,regionId,villageId,seat,familyId,...creation,
      status:'active',schemaVersion:1,createdAt:tx.serverTime()};
    village.slots[seat]={uid:verifiedUid,playerName:p.playerName,familyName:p.familyName,
      crest:p.crest,face:p.face,hair:p.hair,clothing:p.clothing};
    const nextRegion={...region,memberCount:region.memberCount+1};
    tx[loadedRegion?'write':'create'](rpath,nextRegion);
    tx[loadedVillage?'write':'create'](vpath,village);
    tx.create(ppath,p);
    tx.create(fpath,{id:familyId,ownerUid:verifiedUid,regionId,villageId,seat,
      name:p.familyName,crest:p.crest,schemaVersion:1,createdAt:tx.serverTime()});
    return response(p,village);
  });
}

// Only an existing verified, active member can change their complete cosmetic
// outfit. Both documents are written in one transaction; exact retries are free.
export async function changeOutfit(store, verifiedUid, outfit){
  validateVerifiedUid(verifiedUid);
  if(typeof outfit!=='string'||!Object.hasOwn(OUTFITS,outfit)) error('invalid-argument','OUTFIT_INVALID');
  const next=OUTFITS[outfit], ppath=paths.player(verifiedUid);
  return store.run(async tx=>{
    const p=await tx.read(ppath);
    if(!p||p.status!=='active') error('permission-denied','MEMBERSHIP_REQUIRED');
    if(!Number.isInteger(p.seat)||p.seat<0||p.seat>=CAPACITY||!/^region-[0-9]{4,8}$/.test(p.regionId)||!/^village-[0-9]{5,}$/.test(p.villageId))
      error('failed-precondition','MEMBERSHIP_INVALID');
    const vp=paths.village(p.regionId,p.villageId), v=await tx.read(vp);
    if(!Array.isArray(v?.slots)||v.slots.length!==CAPACITY||v.slots[p.seat]?.uid!==verifiedUid)
      error('failed-precondition','MEMBERSHIP_INVALID');
    const slot=v.slots[p.seat];
    if(p.hair===next.hair&&p.clothing===next.clothing&&slot.hair===next.hair&&slot.clothing===next.clothing)
      return {...response(p,v),outfit};
    const updated={...p,...next},slots=[...v.slots];
    slots[p.seat]={...slot,...next};
    const updatedVillage={...v,slots};
    tx.write(ppath,updated);
    tx.write(vp,updatedVillage);
    return {...response(updated,updatedVillage),outfit};
  });
}
