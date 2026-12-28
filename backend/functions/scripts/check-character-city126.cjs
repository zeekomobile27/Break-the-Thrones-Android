const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../lib/engine'),S=require('../lib/strategy'),C=require('../lib/catalog');
const root=path.resolve(__dirname,'../../..'),main='app/src/main/java/com/zeekoltd/breakthethrones/';
const city=fs.readFileSync(path.join(root,main,'CitySceneActivity.kt'),'utf8');
const policy=fs.readFileSync(path.join(root,main,'LiveCityCommandPolicy.kt'),'utf8');
const from=(a,b)=>city.slice(city.indexOf('private fun '+a+'('),city.indexOf('private fun '+b+'(',city.indexOf('private fun '+a+'(')+1));
const now=Date.parse('2026-12-27T12:00:00Z');let seq=0;
function rich(){
 const s=E.initialState(now);s.resources={wheat:1e9,iron:1e9,gold:1e9};
 s.buildings.CASTLE=30;s.sharedRealmPoints=990000;s.research.ECONOMY=20;
 s.heroes['1'].level=5;s.heroes['1'].shards=100;
 s.heroes['2'].shards=100;s.inventory.HERO_XP_BOOK=10;s.inventory.XP_BOOK=10;
 s.inventory.FORGE_MATERIAL=10;s.inventory.REFINE_MATERIAL=10;s.commander.points=5;
 return s;
}
function act(s,a){return E.applyAction(s,a,'character126-'+(++seq),now)}
const actions=[
 ['HERO_XP',{hero:1}],['RECRUIT_HERO',{hero:2}],['UPGRADE_HERO',{hero:1}],['STAR_HERO',{hero:1}],
 ['HERO_SKILL',{hero:1}],['EQUIP_HERO',{hero:2},s=>{s.heroes['2'].unlocked=true;s.heroes['2'].stars=1}],
 ['CLAIM_HERO_HONOR',{honor:'H9_I'}],['CRAFT_WEAPON',{weapon:1}],
 ['UPGRADE_WEAPON',{weapon:1},s=>{s.weapons['1'].owned=true}],
 ['REFINE_WEAPON',{weapon:1},s=>{s.weapons['1'].owned=true}],
 ['ASSIGN_WEAPON',{hero:1,weapon:1},s=>{s.weapons['1'].owned=true}],
 ['XP_BOOK',{}],['COMMANDER_SKILL',{branch:'ECONOMY'}]
];
for(const [type,params,setup] of actions){
 const s=rich();if(setup)setup(s);const a={type,...params};
 const before=structuredClone(s),q=E.previewAction(s,a,now),next=act(s,a);
 assert.deepEqual(s,before);assert(policy.includes('"'+type+'"'));
 assert(city.includes('"'+type+'"'));
 for(const k of ['wheat','iron','gold'])assert.equal(next.resources[k]-s.resources[k],q.balanceDelta[k],type+': '+k);
 for(const [k,v] of Object.entries(q.itemDelta||{}))assert.equal((next.inventory[k]||0)-(s.inventory[k]||0),v);
 if(q.job)assert.equal(next.jobs.find(j=>j.kind===q.job.kind&&j.target===q.job.target).endsAtMs,q.job.endsAtMs);
 assert.throws(()=>act(s,{...a,amount:999}),/INVALID_ACTION_FIELDS/);
 if(type==='CLAIM_HERO_HONOR')assert.throws(()=>act(next,a),/ALREADY_CLAIMED/);
}
assert.equal(C.ITEMS.HERO_XP_BOOK,250);assert.equal(C.ITEMS.XP_BOOK,100);
console.log('PASS 126: all 13 fixed commands agree with authoritative preview, reject forged amounts, preserve original state; honor cannot be claimed twice.');
// Compare local display-only stat formula with server transfer over a range of equipment and hero levels.
for(const [l,r] of [[1,0],[15,2],[60,5],[100,10]]){
 let s=rich();s.heroes['2'].unlocked=true;s.heroes['2'].stars=2;s.heroes['2'].level=12;
 s.weapons['1']={owned:true,level:l,refine:r};s.weapons['2']={owned:true,level:5,refine:1};
 s=act(s,{type:'ASSIGN_WEAPON',hero:1,weapon:1});
 s=act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:2});
 const h1=S.heroStats(s,1),h2=S.heroStats(s,2),rating=l+r*5;
 const next=act(s,{type:'ASSIGN_WEAPON',hero:2,weapon:1});
 for(const [key,coef] of [['health',12],['attack',3],['defense',2]]){
  assert.equal(S.heroStats(next,1)[key],h1[key]-rating*coef);
  assert.equal(S.heroStats(next,2)[key],h2[key]+(rating-10)*coef);
 }
 assert.equal(S.weaponDossiers(next)['1'].assignedHero,2);
 assert.equal(S.weaponDossiers(next)['2'].assignedHero,0);
 assert.equal(S.heroStats(next,1).weaponId,0);
 assert.throws(()=>act(next,{type:'ASSIGN_WEAPON',hero:3,weapon:1}),/HERO_REQUIREMENTS/);
 assert.throws(()=>act(next,{type:'ASSIGN_WEAPON',hero:2,weapon:4}),/WEAPON_REQUIREMENTS/);
 const unequipped=act(next,{type:'ASSIGN_WEAPON',hero:2,weapon:0});
 assert.equal(S.weaponDossiers(unequipped)['1'].assignedHero,0);
}
for(const branch of ['ECONOMY','CONSTRUCTION','TRAINING']){
 for(const high of [false,true]){
  const s=rich();if(high){s.research[branch]=20;s.commander.skills[branch]=19;s.heroes['1'].level=100;s.heroes['1'].skill=10;s.heroes['1'].stars=6;}
  const before=S.modifiers(s,now).totals,next=act(s,{type:'COMMANDER_SKILL',branch}),after=S.modifiers(next,now).totals;
  for(const key of Object.keys(before)){
   const affected=({ECONOMY:['WHEAT','IRON','GOLD'],CONSTRUCTION:['BUILD'],TRAINING:['TRAIN']})[branch].includes(key);
   assert.equal(after[key],affected?Math.min(100,before[key]+1):before[key]);
  }
  assert.equal(next.commander.points,s.commander.points-1);
 }
}
console.log('PASS 126: gear transfer/unequip removes previous owner, matches health/attack/defense deltas; commander bonuses retain server cap.');
const send=from('sendCity','collectNow'),character=from('sendCharacter','sendCity');
assert.equal((send.match(/client\.executeAtRevision\(/g)||[]).length,1);
assert(!/client\.(preview|sync)\(/.test(send));
assert(character.includes('CharacterCommandPolicy.direct')&&character.includes('keepWindow=true')&&character.includes('quote(command'));
assert(send.includes('if(!retained)d?.dismiss()')&&send.includes('if(activeDialog===d)activeDialog=null'));
assert(send.indexOf('accept(updated)')<send.indexOf('afterReceipt?.invoke()'));
assert(!from('originalCommandButton','originalArt').includes('dismiss()'));
assert(from('showOriginalHeroEquipment','showOriginalSpeedups').includes('EquipmentDisplayMath.afterAssignment'));
for(const id of [9,10])for(const prefix of ['img_hero_','hall_face_','hall_portrait_'])
 assert(fs.statSync(path.join(root,'app/src/main/res/drawable',prefix+id+'.webp')).size>1000);
console.log('PASS 126: single execution route, guarded fallback, retained receipt window, and six character art assets. Local engine and source test only; Android device/server deployment not exercised.');
