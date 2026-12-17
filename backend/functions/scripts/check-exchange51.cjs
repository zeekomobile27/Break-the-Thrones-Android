const assert=require('node:assert/strict'),E=require('../lib/engine'),X=require('../lib/exchange'),I=require('../lib/integrity'),P=require('../lib/protocol');
const now=Date.parse('2026-12-19T12:00:00Z'),id=n=>n.toString(16).padStart(64,'0');
const member=(n,at=now)=>({id:id(n),joinedAtMs:at,joinedRevision:1});
const m=member(1),n=member(2),roster=[m,n];
function city(region=10,station=0,frontier=0){
 const s=E.initialState(now);s.home={realm:'demo-realm-1',x:region%4*250+50,y:Math.floor(region/4)*250+50};
 s.buildings.CASTLE=30;s.resources={wheat:100000,iron:100000,gold:100000};
 if(station)s.logistics={[region]:{level:station}};
 if(frontier)s.frontier={regions:{[region]:{earned:Array(frontier).fill({})}}};
 return s;
}
let a=city(),b=city(),board=X.emptyExchangeBoard('AAA');
assert.equal(X.exchangeAccess(a).lots[0].eligible,true);assert.equal(X.exchangeAccess(a).lots[1].eligible,false);
assert.throws(()=>X.postExchange(a,board,'a',m,roster,id(2),'wheat',2,now),/EXCHANGE_REQUIREMENTS/);
board=X.postExchange(a,board,'a',m,roster,id(1),'wheat',1,now);assert.equal(a.resources.wheat,99490);assert.equal(board.offers.length,1);
assert.throws(()=>X.postExchange(a,board,'a',m,roster,id(2),'iron',1,now),/EXCHANGE_SLOTS_FULL/);
I.assertPlayerIntegrity(a);
const view=X.viewOffer(board.offers[0],n.id,X.exchangeAccess(b),now);assert.equal(view.want,'iron');assert(!('ownerUid' in view)&&!('ownerId' in view)&&!('epoch' in view));
assert.throws(()=>X.acceptExchange(structuredClone(a),structuredClone(a),board,board.offers[0],m.id,now),/EXCHANGE_SELF_TRADE/);
let old=structuredClone(board);board=X.acceptExchange(b,a,board,board.offers[0],n.id,now+1);assert.equal(board.offers.length,0);assert.equal(a.resources.iron,100500);assert.equal(b.resources.wheat,100500);assert.equal(b.resources.iron,99490);assert.equal(a.resources.wheat+b.resources.wheat,199990);assert.equal(a.resources.iron+b.resources.iron,199990);
assert.equal(a.exchange.completed,1);assert.equal(b.exchange.dayVolume,500);assert.equal(a.exchange.open.length,0);I.assertPlayerIntegrity(a);I.assertPlayerIntegrity(b);
assert.throws(()=>X.acceptExchange(structuredClone(b),structuredClone(a),old,old.offers[0],n.id,now),/EXCHANGE_ESCROW_INTEGRITY/);
console.log('PASS regional exchange: fixed 1:1 escrow, exact fee conservation, membership-safe visibility, duplicate and self rejection');
let p=city(),q=city(11,3,2),r=city(10,3,2);let round=X.emptyExchangeBoard('AAA');
round=X.postExchange(r,round,'r',m,roster,id(3),'iron',4,now);assert.equal(X.viewOffer(round.offers[0],n.id,X.exchangeAccess(q),now).eligible,true);assert.equal(X.viewOffer(round.offers[0],n.id,X.exchangeAccess(city(9,2,1)),now).eligible,false);
assert.throws(()=>X.acceptExchange(structuredClone(p),structuredClone(r),round,round.offers[0],n.id,now),/EXCHANGE_REQUIREMENTS/);
assert.equal(X.reachable(3,4,4),false);assert.equal(X.reachable(9,10,2),false);
round=X.acceptExchange(q,r,round,round.offers[0],n.id,now);assert.equal(q.exchange.dayVolume,15000);assert.equal(r.exchange.volume,15000);
let escrow=city();round=X.postExchange(escrow,X.emptyExchangeBoard('AAA'),'a',m,roster,id(4),'wheat',1,now);
assert.equal(X.liveOffers(round,roster,now+X.EXCHANGE_TTL).length,0);assert.equal(X.liveOffers(round,[{...m,joinedRevision:2},n],now).length,0);
assert.throws(()=>X.cancelExchange(structuredClone(escrow),X.emptyExchangeBoard('AAA'),escrow.exchange.open[0],'a',m,now),/EXCHANGE_ESCROW_INTEGRITY/);
const reclaimed=X.cancelExchange(escrow,X.emptyExchangeBoard('AAA'),escrow.exchange.open[0],'a',m,now+X.EXCHANGE_TTL);assert.equal(escrow.resources.wheat,99990);assert.equal(escrow.exchange.history[0].status,'EXPIRED');
assert.throws(()=>I.assertPlayerIntegrity({...escrow,exchange:{...escrow.exchange,dayVolume:50001}}),/STATE_INTEGRITY_FAILED/);
assert.throws(()=>X.checkExchangeBoard({...round,offers:[...round.offers,...round.offers]},'AAA'),/EXCHANGE_BOARD_INTEGRITY/);
assert.throws(()=>E.applyAction(city(),{type:'POST_EXCHANGE',give:'wheat',tier:1},'local',now),/EXCHANGE_SHARED_ONLY/);
assert.equal(P.strategyCatalog().regionalExchange.lots.length,4);
console.log('PASS regional exchange: four progressive lots, station and frontier gates, adjacent regions, membership epoch, expiry recovery, corrupt ledger denial and offline isolation');
// Exercise all four trade lots with actual completed station jobs and frontier missions.
// Trusted mature-city initial fixture, no forged station level or earned-mission result.
const W=require('../lib/world'),L=require('../lib/logistics'),C=require('../lib/palaceCampaign');
let clock=now,serial=0;
const act=(s,a)=>E.applyAction(s,a,'ex51-'+(++serial),clock);
function close(s,j){clock=j.endsAtMs;s=E.settle(s,clock);I.assertPlayerIntegrity(s);return s;}
function mature(){
 const s=E.initialState(clock);s.home={realm:W.REALM,x:530,y:530};for(const k of Object.keys(s.buildings))s.buildings[k]=30;
 s.heritage={CARAVANSERAI:3};s.resources={wheat:1e8,iron:1e8,gold:1e8};s.troops['INFANTRY:1']={available:1500,wounded:0};s.formations={'1':{hero:1,units:{'INFANTRY:1':800}}};return s;
}
function ready(){
 let s=mature();const sites=W.nodes(16,16);
 for(let tier=1;tier<=3;tier++){
  const q=L.stationQuote(s,10);
  while(!L.stationQuote(s,10).met){
   s=act(s,{type:'EXPLORE_CARAVAN',nodeId:sites[serial%3].id,mode:'ROYAL'});s=close(s,s.expedition);
  }
  s=act(s,{type:'UPGRADE_LOGISTICS_STATION',region:10});s=close(s,s.jobs.find(j=>j.kind==='LOGISTICS'));assert.equal(L.station(s,10).level,tier);
 }
 for(let tier=1;tier<=2;tier++){
  s=act(s,{type:'START_FRONTIER',region:10,tier,slot:1});s=close(s,s.frontier.active);s=act(s,{type:'CLAIM_FRONTIER',region:10,tier});I.assertPlayerIntegrity(s);
 }
 assert(X.exchangeAccess(s).lots.every(l=>l.eligible));return s;
}
let seller=ready(),buyer=ready(),b0=X.emptyExchangeBoard('AAA'),mm=member(21),nn=member(22),ms=[mm,nn];const beforeSeller=C.palaceScore(seller,100),beforeBuyer=C.palaceScore(buyer,100);
for(let tier=1;tier<=4;tier++){
 b0=X.postExchange(seller,b0,'seller',mm,ms,id(100+tier),'wheat',tier,clock);
 b0=X.acceptExchange(buyer,seller,b0,b0.offers[0],nn.id,clock);I.assertPlayerIntegrity(seller);I.assertPlayerIntegrity(buyer);
}
assert.equal(seller.exchange.volume,22000);assert.equal(buyer.exchange.volume,22000);assert.equal(C.palaceScore(seller,100),beforeSeller);assert.equal(C.palaceScore(buyer,100),beforeBuyer);
assert.equal(X.dayVolume(seller,clock),22000);assert.equal(X.dayVolume(seller,(Math.floor(clock/86400000)+1)*86400000),0);
console.log('PASS regional exchange: all four lots through actual caravan deliveries, station jobs, verified frontier missions, no artificial palace points and daily reset');
