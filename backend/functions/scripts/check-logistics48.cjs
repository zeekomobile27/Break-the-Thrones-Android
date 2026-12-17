const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const E=require('../lib/engine'),W=require('../lib/world'),L=require('../lib/logistics'),I=require('../lib/integrity'),S=require('../lib/strategy'),P=require('../lib/protocol'),V=require('../lib/worldSector');
let now=Date.parse('2026-12-17T00:00:00Z'),serial=0;
const keys=['wheat','iron','gold'],home={realm:W.REALM,x:530,y:530},region=L.regionAt(home.x,home.y),sites= W.nodes(16,16);
const rich=()=>{const s=E.initialState(now);s.home={...home};s.buildings.CASTLE=22;s.heritage={CARAVANSERAI:4};s.resources={wheat:1e8,iron:1e8,gold:1e8};return s;};
const act=(s,a,t=now)=>E.applyAction(s,a,'logistics-'+(++serial),t);
const launch=(s,id,mode='ROYAL')=>act(s,{type:'EXPLORE_CARAVAN',nodeId:id,mode});
function finish(s,until){now=until;const n=E.settle(s,now);I.assertPlayerIntegrity(n);return n;}
const stationAction={type:'UPGRADE_LOGISTICS_STATION',region};
const travel=(s,n)=>{s=launch(s,n.id);return finish(s,s.expedition.endsAtMs);};
function reject(s,action,reason){const before=structuredClone(s);assert.throws(()=>act(s,action),new RegExp(reason));assert.deepEqual(s,before);}
let s=rich();
assert.equal(P.strategyCatalog().logistics.regions,16);assert.deepEqual(P.strategyCatalog().logistics.ranges,[64,88,112,136,160]);
for(let y=0;y<4;y++)for(let x=0;x<4;x++)assert.equal(L.regionAt(x*250+249,y*250+249),y*4+x);
assert.equal(L.logisticsView(s).regions.length,16);
assert.deepEqual(W.playerCaravanQuote(s,sites[0].id,'SMALL'),W.caravanQuote(home,sites[0].id,'SMALL',22,4));
reject(s,stationAction,'LOGISTICS_REQUIREMENTS');reject(s,{...stationAction,region:16},'INVALID_REGION');reject(s,{...stationAction,cost:0},'INVALID_ACTION_FIELDS');
s=launch(s,sites[0].id);const cancelled=s.expedition.id;s=act(s,{type:'CANCEL_EXPEDITION',jobId:cancelled});assert.equal(s.logistics,undefined);
let capped=rich();capped.resources.wheat=1e12;capped=launch(capped,sites[0].id,'SMALL');capped=finish(capped,capped.expedition.endsAtMs);assert.equal(capped.logistics,undefined);
console.log('PASS logistics: canonical region boundaries, catalog, legacy quote parity, locked and malformed commands, cancellation and zero-credit exclusion');
for(let i=0;i<3;i++)s=travel(s,sites[i]);
assert.equal(L.station(s,region).level,0);assert.equal(L.logisticsView(s).regions[region].totalTrips,3);
const preview=E.previewAction(s,stationAction,now),before=structuredClone(s);
s=act(s,stationAction);let j=s.jobs.find(x=>x.kind==='LOGISTICS');assert.deepEqual(preview.job.cost,j.cost);assert.equal(preview.job.endsAtMs,j.endsAtMs);assert.deepEqual(before.resources.wheat-s.resources.wheat,j.cost.wheat);I.assertPlayerIntegrity(s);reject(s,stationAction,'QUEUE_BUSY');
let rollback=act(s,{type:'CANCEL_JOB',jobId:j.id});assert.equal(L.station(rollback,region).level,0);assert.equal(rollback.resources.wheat,s.resources.wheat+600);I.assertPlayerIntegrity(rollback);
// Launch during construction and settle at exact station deadline. Its original quote must remain frozen.
s=launch(s,sites[0].id);const oldTrip=structuredClone(s.expedition);
s=finish(s,j.endsAtMs);assert.equal(L.station(s,region).level,1);assert.deepEqual(s.expedition,oldTrip);
assert.equal(L.logisticsView(s).range,88);assert.equal(W.playerCaravanQuote(s,sites[0].id,'ROYAL').amount,3780);
s=finish(s,oldTrip.endsAtMs);assert.equal(L.station(s,region).trips.wheat,2);
for(let level=2;level<=4;level++){
 const q=L.stationQuote(s,region);while(L.logisticsView(s).regions[region].totalTrips<q.trips||L.logisticsView(s).regions[region].totalDelivered<q.delivered)s=travel(s,sites[serial%3]);
 assert(L.stationQuote(s,region).eligible);
 s=act(s,stationAction);j=s.jobs.find(x=>x.kind==='LOGISTICS');I.assertPlayerIntegrity(s);
 if(level===2){s.inventory.SPEED_5M=1;s=act(s,{type:'SPEEDUP',jobId:j.id,item:'SPEED_5M'});assert.equal(s.jobs.find(x=>x.id===j.id).endsAtMs,j.endsAtMs-300000);}
 s=finish(s,s.jobs.find(x=>x.id===j.id).endsAtMs);assert.equal(L.station(s,region).level,level);
}
assert.equal(L.logisticsView(s).range,160);reject(s,stationAction,'LEVEL_LIMIT');
const far=W.nodes(20,16)[0];assert.equal(W.caravanQuote(home,far.id,'SMALL',22,4),undefined);assert(W.playerCaravanQuote(s,far.id,'SMALL'));
const quote=W.playerCaravanQuote(s,sites[1].id,'ROYAL');assert.equal(quote.amount,4320);assert.equal(quote.travelMs,W.expeditionQuote(home,sites[1].id).travelMs*0.8);
s=launch(s,sites[1].id);const frozen=structuredClone(s.expedition);I.assertPlayerIntegrity(s);
const corrupt=fn=>{const n=structuredClone(s);fn(n);assert.throws(()=>I.assertPlayerIntegrity(n),/STATE_INTEGRITY_FAILED/);};
corrupt(n=>n.expedition.profile.stationLevel=5);corrupt(n=>n.expedition.amount++);corrupt(n=>n.expedition.arrivesAtMs++);corrupt(n=>n.logistics[region].trips.gold+=100);corrupt(n=>n.logistics[region].level=5);corrupt(n=>n.logistics['16']=n.logistics[region]);
s=finish(s,frozen.endsAtMs);assert.equal(s.expeditionHistory.at(-1).amount,4320);assert.equal(s.expeditionHistory.at(-1).profile.stationLevel,4);
console.log('PASS logistics: all four levels through real trips, exact deadlines, one queue, cancellation refund, speedup, frozen journey, expanded range, forged-state rejection');
// Actual sector quotes match the personalized source, and the offline bundle uses identical quotes.
const sector=V.sectorView({cx:20,cy:16,after:null},[],s,s.revision,now);assert.deepEqual(sector.nodes[0],W.playerResourceSite(s,far));
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../../../app/src/main/assets/btt/strategy.js'),'utf8'),ctx);
const request=(method,state,action)=>JSON.parse(JSON.stringify(ctx.bttOffline(JSON.stringify({method,state,action,now,id:'vm-id',revision:state.revision}))));
const view=request('sync',s);assert(view.ok);assert.equal(view.result.derived.logistics.range,160);const remote=view.result.derived.localNodes.find(n=>n.id===far.id);assert.deepEqual(remote,W.playerResourceSite(s,far));
const a={type:'EXPLORE_CARAVAN',nodeId:far.id,mode:'SMALL'},offline=request('preview',s,a),server=E.previewAction(s,a,now);assert(offline.ok);assert.deepEqual(offline.result.expedition,server.expedition);assert.deepEqual(offline.result.balanceDelta,server.balanceDelta);
console.log('PASS logistics: sector and offline VM share personalized quote, route expansion, preview and settlement');

// Home road bonus is awarded only on actual claim, and destination records stay separate.
let roads=rich();roads=travel(roads,sites[0]);
roads=act(roads,{type:'PLEDGE_LOCAL_PROVINCE',work:'ROADS_V1',tier:1});
assert.equal(L.routeProfile(roads,sites[0].x,sites[0].y).roadLevels,0);
now+=300000;roads=act(roads,{type:'CLAIM_LOCAL_PROVINCE',work:'ROADS_V1',tier:1});
I.assertPlayerIntegrity(roads);assert.equal(L.logisticsView(roads).roadLevels,1);
const rq=W.playerCaravanQuote(roads,sites[0].id,'SMALL');assert.equal(rq.travelMs,W.expeditionQuote(home,sites[0].id).travelMs*0.98);
let partial=rich();partial.resources.wheat=1e12-7;partial=launch(partial,sites[0].id,'SMALL');partial=finish(partial,partial.expedition.endsAtMs);
assert.equal(L.station(partial,region).delivered.wheat,7);
const neighboring=W.nodes(15,16)[0];let another=travel(roads,neighboring);assert.equal(L.station(another,L.regionAt(neighboring.x,neighboring.y)).trips.wheat,1);assert.equal(L.station(another,region).trips.wheat,1);
assert.equal(L.logisticsView(roads).regions[0].reachable,false);assert.equal(L.logisticsView(roads).regions[region].reachable,true);
console.log('PASS logistics: claimed road bonus, separate destination ledgers, exact credited rather than nominal cargo and reachable region indicator');
