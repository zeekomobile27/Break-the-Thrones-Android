// Pure projection and source/asset contracts. Android runtime is verified separately.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {fieldMissionView,fieldMissionPhase}=require('../lib/worldFieldMissions');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const home={realm:'demo-realm-1',x:100,y:200},start=1_800_000_000_000,arrive=start+60000,work=arrive+120000,back=work+60000;
const f={id:'frontier-id',x:102,y:205,slot:1,units:{'INFANTRY:1':10,'CAVALRY:2':6},startsAtMs:start,arrivesAtMs:arrive,workEndsAtMs:work,endsAtMs:back};
const w={id:'hunt-id',realm:home.realm,x:99,y:195,slot:2,units:{'ARCHER:1':7,'INFANTRY:1':0},level:1,startedAtMs:start,readyAtMs:work,expiresAtMs:work+600000,autoVersion:1};
const l={id:'contest-id',realm:home.realm,x:100,y:201,slot:3,units:{'CAVALRY:1':8,'CAVALRY:2':9},startedAtMs:start,endsAtMs:back};
const s={home,frontier:{active:f},wildlife:{active:w},landDuty:l};
const before=structuredClone(s),[frontier,hunt,reserve]=fieldMissionView(s);
assert.deepEqual(s,before);assert.equal(frontier.troopKind,'MIXED');assert.equal(frontier.unitCount,16);
assert.equal(hunt.troopKind,'ARCHER');assert.equal(hunt.unitCount,7);assert.equal(reserve.troopKind,'CAVALRY');assert.equal(reserve.unitCount,17);
for(const [m,timeline] of [[frontier,[[start,'OUTBOUND'],[arrive-1,'OUTBOUND'],[arrive,'WORKING'],[work-1,'WORKING'],[work,'RETURNING'],[back-1,'RETURNING'],[back,'EXPIRED']]],[hunt,[[start,'OUTBOUND'],[arrive,'WORKING'],[work-1,'WORKING'],[work,'EXPIRED']]],[reserve,[[start,'RESERVED'],[back-1,'RESERVED'],[back,'EXPIRED']]]])
 for(const [at,phase] of timeline)assert.equal(fieldMissionPhase(m,at),phase);
assert.deepEqual(fieldMissionView({}),[]);
const legacy=structuredClone(s);delete legacy.wildlife.active.autoVersion;
const legacyHunt=fieldMissionView(legacy)[1];assert.equal(legacyHunt.visibleUntilMs,w.expiresAtMs);assert.equal(fieldMissionPhase(legacyHunt,work),'AWAITING');assert.equal(fieldMissionPhase(legacyHunt,w.expiresAtMs),'EXPIRED');assert.equal(legacyHunt.returnAtMs,null);
const other=structuredClone(s);other.wildlife.active.realm='demo-realm-2';other.landDuty.realm='demo-realm-2';
assert.deepEqual(fieldMissionView(other).map(m=>m.kind),['FRONTIER']);
for(const units of [{},{'INFANTRY:1':-1},{'INFANTRY:1':1.5},{'UNKNOWN:1':2},{'INFANTRY:1':Number.MAX_SAFE_INTEGER,'ARCHER:1':1}]){
 const corrupt=structuredClone(s);corrupt.frontier.active.units=units;assert.throws(()=>fieldMissionView(corrupt));
}
assert.deepEqual(Object.keys(frontier).sort(),['id','kind','from','target','slot','unitCount','troopKind','ranks','startsAtMs','arrivesAtMs','workEndsAtMs','returnAtMs','visibleUntilMs'].sort());
console.log('PASS 79 field projection: all three slots, mixed/zero-count units, exact boundary phases, legacy manual grace, wrong kingdom suppression and corrupt composition rejection');
const renderer=read('app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt'),model=read('app/src/main/java/com/zeekoltd/breakthethrones/WorldFieldMission.kt'),bridge=read('app/src/debug/java/com/zeekoltd/breakthethrones/SharedSectorMap.kt'),ui=read('app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt'),source=read('backend/functions/src/index.ts');
assert(source.includes('fieldMissions:fieldMissionView(projected)'));
assert(!source.slice(source.indexOf("export const getSectorTraffic"),source.indexOf("export const getWorldTile")).includes('fieldMissionView('));
assert.deepEqual(frontier.ranks,{INFANTRY:10,CAVALRY:6,ARCHER:0,SIEGE:0});
assert.equal(reserve.ranks.CAVALRY,17);
for(let mask=1;mask<8;mask++){
 const units={},expected={SIEGE:0};
 ['INFANTRY','CAVALRY','ARCHER'].forEach((type,i)=>{
   const n=(mask&(1<<i))?i+1:0;
   units[type+':1']=n;units[type+':10']=2*n;expected[type]=3*n;
 });
 const state=structuredClone(s);
 for(const duty of [state.frontier.active,state.landDuty,state.wildlife.active])duty.units=units;
 for(const mission of fieldMissionView(state)){
   assert.deepEqual(mission.ranks,expected);
   assert.equal(mission.unitCount,Object.values(expected).reduce((a,b)=>a+b,0));
 }
}
assert(renderer.includes('if(m.observed || m.incoming) ArmyRanks.unknown'));
assert(renderer.includes('ArmyArt.frame(')&&bridge.includes('ranks=details'));
assert(renderer.includes('drawnCorps=corps')&&renderer.includes('opaqueHit(mark.bitmap,mark.box,event.x,event.y)')&&renderer.includes('fieldMarchClick?.invoke(corpsHit.mark.fieldId)'));
assert(renderer.includes('fieldMissions.mapNotNull{it.mark(now)}')&&renderer.includes('if(m.moving(now))'));
assert(model.includes('worldLerp(returnOrigin(),from')&&model.includes('FieldMissionPhase.EXPIRED)return null'));
assert(bridge.includes('missions.map{it.slot}.distinct().size==missions.size')&&bridge.includes('setFieldMissions(fieldMissions)'));
assert(ui.includes('status.removeCallbacks(updateStatus)')&&ui.includes('locate(m.position(current.now()))')&&ui.includes('map.onFieldMarchClick'));
const hashes=new Set();let bytes=0;
for(const kind of ['infantry','cavalry','archer'])for(const direction of ['n','ne','e','se','s','sw'])for(let frame=0;frame<2;frame++){
 const name='btt_world_'+kind+'_'+direction+'_'+frame;
 const data=fs.readFileSync(path.join(root,'app/src/main/res/drawable-nodpi',name+'.webp'));
 assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WEBP');
 assert.equal(data.toString('ascii',12,16),'VP8X');assert(data[20]&0x10,'alpha channel required');
 assert.equal(data.readUIntLE(24,3)+1,224);assert.equal(data.readUIntLE(27,3)+1,224);
 assert(data.length<60000);bytes+=data.length;hashes.add(crypto.createHash('sha256').update(data).digest('hex'));
}
assert.equal(hashes.size,36);assert(bytes<1500000);
console.log('PASS 79 Android source and asset contracts: 36 distinct alpha WebP frames, exact dimensions, bounded bytes '+bytes+', private art selection, phase navigation and last-drawn alpha hit (static checks only)');

const atlas=fs.readFileSync(path.join(root,'app/src/main/res/drawable-nodpi/btt_army_atlas.png'));
assert.equal(atlas.readUInt32BE(16),1402);assert.equal(atlas.readUInt32BE(20),1122);
assert.equal(atlas[25],6);assert(atlas.length<2000000);
console.log('PASS 88 seven private compositions across three mission types, tier aggregation, generic contacts and RGBA atlas');
