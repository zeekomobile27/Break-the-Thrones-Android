const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../lib/engine'),S=require('../lib/strategy'),W=require('../lib/world'),V=require('../lib/worldSector');
const root=path.resolve(__dirname,'../../..');
const file=p=>fs.readFileSync(path.join(root,p),'utf8');
const main='app/src/main/java/com/zeekoltd/breakthethrones/';
const city=file(main+'CitySceneActivity.kt'),policy=file(main+'LiveCityCommandPolicy.kt');
const world=file('app/src/main/java/com/zeekoltd/breakthethrones/KingdomSceneActivity.kt');
const from=(src,a,b)=>src.slice(src.indexOf('private fun '+a+'('),src.indexOf('private fun '+b+'(',src.indexOf('private fun '+a+'(')+1));
const send=from(city,'sendCity','collectNow');
assert.equal((send.match(/client\.executeAtRevision\(/g)||[]).length,1);
assert(!/client\.(preview|sync)\(/.test(send));
assert(send.includes('client.hasPending()')&&send.includes('client.snapshot()?.revision!=revision'));
assert(send.indexOf('accept(updated)')<send.indexOf('afterReceipt?.invoke()'));
assert(from(city,'claimCityReward','sendCity').includes('afterReceipt={'));
assert(from(city,'showOriginalRewardTreasury','showOriginalRewardConfirmation').includes('CityRewardCommandPolicy.supports'));
for(const t of ['CLAIM_GOAL','CLAIM_WEEKLY','CLAIM_DAILY','CLAIM_SUPPLY','CLAIM_MILESTONE','CLAIM_ROYAL_CHAPTER'])assert(policy.includes('"'+t+'"'));
for(const t of ['CLAIM_REWARD_PLAN','BUY_ITEM','CLAIM_PALACE_PRIZE'])assert(!policy.includes('"'+t+'"'));
assert(world.includes('prioritizeWorldRead(fullKey,lightKey)'));
assert(from(world,'coordinates','frontierBoard').includes('if(navigate)locate(WorldPoint(a.toFloat(),b.toFloat())) else openWorldTile(a,b)'));
assert(from(world,'worldTargets','imageAction').includes('viewportCache.lastConfirmed(viewportKeys)'));
assert(world.includes('options.add(t("فحص إحداثيات","Inspect coordinates") to {coordinates(inspect=true)})'));
let now=Date.parse('2026-12-27T12:00:00Z'), state=E.initialState(now);
state.resources={wheat:10000000,iron:10000000,gold:10000000};
let n=0;
for(const building of ['CASTLE','FARM_1','MINE_1']){
 state=E.applyAction(state,{type:'UPGRADE_BUILDING',building},'b125-'+(++n),now);
 now=state.jobs[0].endsAtMs;state=E.settle(state,now);
}
now+=5*3600000;state=E.applyAction(state,{type:'COLLECT'},'collect125',now);
const d=S.derived(state,now);
const task=d.daily.tasks.find(t=>t.id==='BUILD_1');
assert(task.available>0);
const actions=[
 {type:'CLAIM_GOAL',goal:'BUILD_3'},
 {type:'CLAIM_WEEKLY',goal:'BUILD_3'},
 {type:'CLAIM_DAILY',task:task.id,claimNumber:task.claimNumber},
 {type:'CLAIM_SUPPLY'},
 {type:'CLAIM_MILESTONE',milestone:'CASTLE_2'},
 {type:'CLAIM_ROYAL_CHAPTER',chapter:'FOUNDATION'}
];
for(const a of actions){
 const before=structuredClone(state),q=E.previewAction(state,a,now);
 const actual=E.applyAction(state,a,'claim125-'+(++n),now);
 assert.deepEqual(state,before);
 for(const k of ['wheat','iron','gold'])assert.equal(actual.resources[k]-state.resources[k],q.balanceDelta[k]);
 for(const [k,v] of Object.entries(q.itemDelta||{}))assert.equal((actual.inventory[k]||0)-(state.inventory[k]||0),v);
 assert.throws(()=>E.applyAction(actual,a,'duplicate125-'+n,now));
 assert.throws(()=>E.applyAction(state,{...a,amount:999},'forged125-'+n,now));
}
console.log('PASS 125: six fixed direct entitlement actions, exact preview/commit deltas, duplicate and forged amount rejection.');
// Independent viewer projections share identical castle cells; viewer-private state is not mixed.
const available=[];
for(let x=32;x<64&&available.length<2;x++)for(let y=64;y<96&&available.length<2;y++)if(!W.reserved(x,y))available.push({x,y,kind:'CASTLE'});
assert.equal(available.length,2);
const rows=available.map(c=>({id:W.tileKey(c.x,c.y),data:c})).sort((a,b)=>a.id<b.id?-1:1);
const query=V.sectorQuery(1,2,null);
const viewers=available.map((c,i)=>{
 const personal=E.initialState(now);personal.home={realm:W.REALM,x:c.x,y:c.y};personal.resources.gold+=i*123;
 return V.sectorView(query,rows,personal,personal.revision,now);
});
assert.deepEqual(viewers[0].castles,viewers[1].castles);
assert.equal(viewers[0].castles.length,2);
assert.notDeepEqual(viewers[0].home,viewers[1].home);
assert.equal(viewers[1].balance.gold-viewers[0].balance.gold,123);
assert(viewers[0].castles.every(c=>Object.keys(c).sort().join(',')==='kind,x,y'));
assert.throws(()=>V.sectorQuery(1,2,'999_999'),/INVALID_SECTOR/);
assert.throws(()=>V.sectorView(query,[{id:'999_999',data:{x:999,y:999,kind:'CASTLE'}}],{...E.initialState(now),home:viewers[0].home},0,now),/WORLD_CELL_INTEGRITY/);
console.log('PASS 125: two-viewer same-sector projection, distinct private balances/home, canonical castle-only DTO, invalid sector rejection. Source and local engine, not a deployed-server or Android test.');
