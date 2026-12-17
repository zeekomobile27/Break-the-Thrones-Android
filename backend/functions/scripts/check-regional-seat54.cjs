// Test the production callable code with bounded, transactional in-memory document and query reads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),ts=require('typescript'),{randomUUID}=require('node:crypto');
const w=require('../lib/world'),{sectorQuery,sectorBounds,sectorPage,checkCell,SECTOR_PAGE_SIZE}=require('../lib/worldSector');
const {initialState,applyAction}=require('../lib/engine'),{assertPlayerIntegrity}=require('../lib/integrity'),{realmThreshold}=require('../lib/realm'),{seasonWeek}=require('../lib/season');
const docs=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),read=p=>({id:p.split('/').at(-1),exists:docs.has(p),data:()=>clone(docs.get(p))});
let queue=Promise.resolve(),clock=Date.parse('2026-12-14T00:30:00Z'),queryReads=0,largest=0;
function query(p,c){const n=(x)=>query(p,{...c,...x});return {query:true,orderBy:f=>{assert.equal(f,'__name__');return n({ordered:true});},limit:limit=>n({limit}),startAfter:after=>n({after}),get:async()=>{
 assert(c.ordered&&c.limit<=101);largest=Math.max(c.limit,largest);
 const rows=[...docs.keys()].filter(k=>k.startsWith(p+'/')&&!k.slice(p.length+1).includes('/')).map(read).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).filter(d=>c.after===undefined||d.id>c.after).slice(0,c.limit);
 queryReads+=rows.length;return {docs:rows,size:rows.length};
 }};}
function collection(p){return {doc:id=>ref(p+'/'+id),orderBy:f=>query(p,{}).orderBy(f)};}
function ref(p){return {path:p,collection:n=>collection(p+'/'+n),get:async()=>read(p)};}
const db={collection,runTransaction(fn){const next=queue.then(async()=>{const writes=[];let write=false;const tx={get:async r=>{assert(!write,'read after write');return r.query?r.get():read(r.path);},set:(r,data,options)=>{write=true;writes.push(()=>docs.set(r.path,clone(options?.merge?{...docs.get(r.path),...data}:data)));},delete:(r)=>{write=true;writes.push(()=>docs.delete(r.path));},create:(r,data)=>{write=true;writes.push(()=>{assert(!docs.has(r.path));docs.set(r.path,clone(data));});}};const val=await fn(tx);writes.forEach(f=>f());return val;});queue=next.catch(()=>{});return next;}};
class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
const loader=Module._load;Module._load=function(id,...args){if(id==='firebase-admin/app')return {initializeApp(){}};if(id==='firebase-admin/firestore')return {getFirestore:()=>db,FieldPath:{documentId:()=>'__name__'}};if(id==='firebase-functions/v2/https')return {onCall:(_o,f)=>f,HttpsError};return loader.call(this,id,...args);};
const file=path.resolve(__dirname,'../lib/index.mock.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));try{m._compile(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'../src/index.ts'),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);}finally{Module._load=loader;}
const api=m.exports;Object.assign(process.env,{FUNCTIONS_EMULATOR:'true',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GCLOUD_PROJECT:'demo-break-the-thrones'});const originalNow=Date.now;Date.now=()=>clock;
const call=(uid,name,data={})=>api[name]({auth:uid?{uid}:undefined,data});
const err=(reason,code)=>e=>e.message===reason&&(!code||e.code===code);
const sector=(uid,cx,cy,after=null)=>call(uid,'getSector',{cx,cy,after});
const game=(uid,s,action,operationId=randomUUID())=>call(uid,'gameAction',{operationId,expectedRevision:s.state.revision,action});
const cellPath=(x,y)=>'demoRealms/demo-realm-1/chunks/'+w.chunkKey(Math.floor(x/32),Math.floor(y/32))+'/cells/'+w.tileKey(x,y);
const L=require('../lib/logistics'),E=require('../lib/engine');
const F=require('../lib/frontier'),M=require('../lib/military');
const root1='demoRealms/demo-realm-1',root2='demoRealms/demo-realm-2',root3='demoRealms/demo-realm-3';
const root=realm=>'demoRealms/'+realm;
const cp=(h)=>root(h.realm)+'/chunks/'+w.chunkKey(Math.floor(h.x/32),Math.floor(h.y/32))+'/cells/'+w.tileKey(h.x,h.y);
const player=uid=>'demoPlayers/'+uid;
const setCastle=async(uid,l)=>{const s=clone(docs.get(player(uid)));s.buildings.CASTLE=l;docs.set(player(uid),s);return call(uid,'syncState');};
const command=(uid,type,tag,revision,target=null,mode=null)=>call(uid,'allianceAction',{operationId:randomUUID(),command:{type,tag,revision,target,mode}});
const status=uid=>call(uid,'getKingdoms');
(async()=>{
 const S=require('../lib/regionalSeats'),P=require('../lib/provinces'),region=10;
 clock=Date.parse('2026-12-14T00:30:00Z');
 const week=S.seatWeek(clock),boardPath=root1+'/regionalSeats/'+region+'_'+week;
 const ids=['alpha','beta','gamma','rival','rival2','lonely'];
 for(const [i,uid] of ids.entries()){
  await call(uid,'syncState');await call(uid,'joinWorld');const s=clone(docs.get(player(uid))),old=cp(s.home),cell=clone(docs.get(old));docs.delete(old);
  s.home={realm:w.REALM,x:500+i*4,y:520};docs.set(cp(s.home),{...cell,x:s.home.x,y:520});
  for(const k of Object.keys(s.buildings))s.buildings[k]=15;
  s.resources={wheat:1000000,iron:1000000,gold:1000000};docs.set(player(uid),s);await call(uid,'syncState');
 }
 const sync=u=>call(u,'syncState'),view=(u,r=region,awardWeek=null)=>call(u,'getRegionalSeat',{region:r,awardWeek});
 const land=async(u,type,x,y)=>{const t=await call(u,'getWorldTile',{x,y});return game(u,await sync(u),{type,x,y,landRevision:t.landRevision});};
 const action=(v,type='SUPPORT_REGIONAL_SEAT')=>({type,region:v.region,week:type==='SUPPORT_REGIONAL_SEAT'?v.week:v.award.week,seatRevision:type==='SUPPORT_REGIONAL_SEAT'?v.revision:v.award.revision});
 const support=async(u,r=region)=>game(u,await sync(u),action(await view(u,r)));
 const claim=async(u,r=region,aw=null)=>game(u,await sync(u),action(await view(u,r,aw),'CLAIM_REGIONAL_SEAT'));
 let v=await view('lonely');assert(v.support.blockers.includes('SEAT_ALLIANCE_REQUIRED'));
 await command('alpha','CREATE','AAA',0,null,'OPEN');await command('beta','JOIN','AAA',1);await command('gamma','JOIN','AAA',2);
 await command('rival','CREATE','BBB',0,null,'OPEN');await command('rival2','JOIN','BBB',1);
 assert((await view('alpha')).support.blockers.includes('SEAT_LAND_REQUIRED'));
 await land('alpha','PLANT_FLAG',511,521);await land('alpha','CLAIM_LAND',512,521);
 assert((await view('alpha')).support.blockers.includes('SEAT_LAND_REQUIRED'));await land('alpha','CLAIM_LAND',513,521);
 await land('rival','PLANT_FLAG',530,520);await land('rival','CLAIM_LAND',531,520);await land('rival','CLAIM_LAND',532,520);
 v=await view('alpha');assert(v.support.eligible);assert.equal(v.revision,0);
 const a=await sync('alpha'),req={operationId:randomUUID(),expectedRevision:a.state.revision,action:action(v)},prior=clone([...docs]),resourceBefore=clone(a.state.resources);
 const preview=await call('alpha','previewGameAction',{expectedRevision:a.state.revision,action:req.action});assert.deepEqual([...docs],prior);assert.equal(preview.balanceDelta.wheat,-S.SEAT_RULES.cost.wheat);
 const many=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',req)));assert.equal(many.filter(x=>!x.replayed).length,1);assert.equal(many[0].state.resources.wheat,resourceBefore.wheat-S.SEAT_RULES.cost.wheat);assert.equal(docs.get(boardPath).revision,1);
 await assert.rejects(game('beta',await sync('beta'),req.action),err('SEAT_REVISION_CONFLICT','aborted'));
 await support('alpha');await support('alpha');await assert.rejects(support('alpha'),err('SEAT_DAILY_LIMIT'));
 assert((await view('alpha',11)).support.blockers.includes('SEAT_PARTICIPATION_PINNED'));
 await assert.rejects(call('alpha','previewGameAction',{expectedRevision:(await sync('alpha')).state.revision,action:{...action(await view('alpha')),score:9999}}),e=>e.code==='invalid-argument');
 for(const u of ['beta','gamma','rival','rival2'])for(let i=0;i<3;i++)await support(u);
 clock+=86400000;await support('rival');await support('rival2');
 v=await view('alpha');assert.equal(v.ranking[0].tag,'AAA');assert.equal(v.ranking[0].units,9);assert.equal(v.ranking[0].members,3);assert.equal(v.ranking[1].units,8);assert.equal(v.steward,null);
 assert(!JSON.stringify(v).includes(Object.keys(docs.get(boardPath).entries)[0]));assert(!JSON.stringify(v).includes('epoch'));
 console.log('PASS regional seats: land qualification, actual resource debit, immutable preview, 20 replays, stale revisions, daily cap, fixed scoring, multi-alliance standings and privacy');
 const historical=clone(docs.get(boardPath));clock=S.seatStart(week+1);
 const closed=await view('alpha');assert.equal(closed.steward.tag,'AAA');assert.equal(closed.award.winner.tag,'AAA');assert(closed.award.eligible);assert.equal(closed.revision,0);
 const Fund=require('../lib/seatFunds'),fundAction=(f,type)=>({type,region:f.region,week:f.week,seatRevision:f.revision}),fundPath=root1+'/regionalSeatFunds/'+region+'_'+(week+1);
 assert(closed.fund.open.eligible);assert(!(await view('beta')).fund.open.eligible);
 await assert.rejects(game('beta',await sync('beta'),fundAction((await view('beta')).fund,'OPEN_SEAT_FUND')),err('SEAT_FUND_STEWARD_REQUIRED'));
 const sponsor=await sync('alpha'),openReq={action:fundAction(closed.fund,'OPEN_SEAT_FUND'),expectedRevision:sponsor.state.revision,operationId:randomUUID()};
 const fundBefore=clone([...docs]);const fq=await call('alpha','previewGameAction',{expectedRevision:sponsor.state.revision,action:openReq.action});assert.deepEqual([...docs],fundBefore);assert.equal(fq.balanceDelta.wheat,-Fund.FUND_RULES.deposit.wheat);
 const opens=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',openReq)));assert.equal(opens.filter(x=>!x.replayed).length,1);assert.equal(opens[0].state.resources.wheat,sponsor.state.resources.wheat-Fund.FUND_RULES.deposit.wheat);
 let resident=await sync('lonely'),f=(await view('lonely')).fund;assert(f.claim.eligible);assert.equal(f.remaining,20);
 const grantReq={action:fundAction(f,'CLAIM_SEAT_FUND'),expectedRevision:resident.state.revision,operationId:randomUUID()};
 const grants=await Promise.all(Array.from({length:20},()=>call('lonely','gameAction',grantReq)));assert.equal(grants.filter(x=>!x.replayed).length,1);assert.equal(grants[0].state.resources.wheat,resident.state.resources.wheat+Fund.FUND_RULES.grant.wheat);
 assert.equal((await view('lonely')).fund.remaining,19);await assert.rejects(game('lonely',await sync('lonely'),fundAction((await view('lonely')).fund,'CLAIM_SEAT_FUND')),err('SEAT_FUND_ALREADY_RECEIVED'));
 await assert.rejects(game('alpha',await sync('alpha'),fundAction((await view('alpha')).fund,'CLOSE_SEAT_FUND')),err('SEAT_FUND_TERM_CHANGED'));
 // A funded resident grant cannot be confiscated merely because a stewardship is lost.

 await assert.rejects(game('alpha',await sync('alpha'),req.action),err('SEAT_WEEK_CHANGED'));
 await assert.rejects(claim('rival'),err('SEAT_AWARD_NOT_EARNED'));
 const c=await sync('gamma'),award=action(await view('gamma'),'CLAIM_REGIONAL_SEAT'),awardReq={action:award,expectedRevision:c.state.revision,operationId:randomUUID()},points=docs.get(root1).points;
 const pre=clone([...docs]),q=await call('gamma','previewGameAction',{action:award,expectedRevision:c.state.revision});assert.deepEqual([...docs],pre);assert.equal(q.balanceDelta.gold,S.SEAT_RULES.award.gold);
 const claims=await Promise.all(Array.from({length:20},()=>call('gamma','gameAction',awardReq)));assert.equal(claims.filter(x=>!x.replayed).length,1);assert.equal(claims[0].state.resources.gold,c.state.resources.gold+S.SEAT_RULES.award.gold);assert.equal(claims[0].state.regionalSeatHonors,1);assert.equal(docs.get(root1).points,points+25);
 await assert.rejects(claim('gamma'),err('SEAT_AWARD_CLAIMED'));assert.deepEqual(docs.get(boardPath),historical);
 await command('beta','LEAVE','AAA',3);await command('beta','JOIN','AAA',4);assert((await view('beta')).award.blockers.includes('SEAT_MEMBERSHIP_CHANGED'));
 // Relinquishing a parcel removes the live stewardship title, not the immutable earned historical result.
 await land('alpha','RELEASE_LAND',513,521);v=await view('alpha');assert.equal(v.steward,null);assert.equal(v.pastWinner.tag,'AAA');assert(v.award.eligible);
 const vAfterLoss=await view('rival');assert(vAfterLoss.fund.claim.eligible);await game('rival',await sync('rival'),fundAction(vAfterLoss.fund,'CLAIM_SEAT_FUND'));
 clock=S.seatStart(week+3);
 const archive=(await view('alpha',region,week+1)).archiveFund;assert.equal(archive.distributed,2);assert(archive.close.eligible);assert.equal(archive.close.refund.wheat,27000);
 const sponsorAfter=await sync('alpha'),closeReq={action:fundAction(archive,'CLOSE_SEAT_FUND'),expectedRevision:sponsorAfter.state.revision,operationId:randomUUID()};
 const closes=await Promise.all(Array.from({length:20},()=>call('alpha','gameAction',closeReq)));assert.equal(closes.filter(x=>!x.replayed).length,1);assert.equal(closes[0].state.resources.wheat,sponsorAfter.state.resources.wheat+27000);assert.equal(docs.get(fundPath).refundUnits,18);assert.equal(2*Fund.FUND_RULES.grant.wheat+27000,Fund.FUND_RULES.deposit.wheat);
 assert(!(await view('alpha',region,week+1)).archiveFund.close.eligible);
 console.log('PASS regional fund: leader-only real deposit, immutable quote, public resident grant, 20 exact retries per action, independent of lost title, closed-term refund and resource conservation');
 // Pure capacity exercise includes every one of the 20 identical grants, a 21st denial, and corrupt ledger detection.
 const term=week+1,t0=S.seatStart(term),full={region,week:term,tag:'AAA',sponsor:'a'.repeat(64),createdAtMs:t0,revision:1,claims:{},closedAtMs:null,refundUnits:0};
 const fixture=clone(docs.get(player('alpha')));fixture.resources={wheat:1,iron:1,gold:1};
 let fullFund=full;
 for(let i=0;i<20;i++){const actor=i.toString(16).padStart(64,'0');fullFund=Fund.transitionFund(fixture,null,fullFund,null,region,term,actor,t0+1,'CLAIM_SEAT_FUND').fund;}
 assert.equal(Fund.fundView(fixture,null,fullFund,null,region,term,'f'.repeat(64),t0+1).remaining,0);
 assert.throws(()=>Fund.transitionFund(fixture,null,fullFund,null,region,term,'f'.repeat(64),t0+1,'CLAIM_SEAT_FUND'),/SEAT_FUND_EMPTY/);
 assert.throws(()=>Fund.checkFund({...fullFund,revision:999},region,term),/SEAT_FUND_INTEGRITY/);
 const capped=clone(fixture);capped.resources.gold=1000000000000;
 assert(Fund.fundView(capped,null,full,null,region,term,'f'.repeat(64),t0+1).claim.blockers.includes('BALANCE_LIMIT'));
 console.log('PASS regional fund: 20-slot hard cap, 21st claim rejected, corrupt escrow denied, resource overflow gate');

 v=await view('alpha',region,week);assert(v.award.eligible);await claim('alpha',region,week);assert((await view('alpha',region,week)).award.blockers.includes('SEAT_AWARD_CLAIMED'));assert.deepEqual(docs.get(boardPath),historical);
 console.log('PASS regional seats: cutoff, frozen result, live stewardship validation, no losing award, award retry, exact realm contribution, epoch pin and non-expiring archived award');
 docs.set(root1,{...docs.get(root1),contributors:500});await call('newrealm','syncState');await call('newrealm','joinWorld');
 const isolated=await view('newrealm',region,week);assert.equal(isolated.realm,'demo-realm-2');assert.equal(isolated.award.winner,null);assert.equal(isolated.teamCount,0);
 assert(!isolated.award.eligible);
 const generated=S.emptySeat(region,week);
 for(let i=0;i<500;i++){const id=i.toString(16).padStart(64,'0');generated.entries[id]={tag:'T'+String(i%10).padStart(2,'0'),epoch:'1:'+i,days:[3,0,0,0,0,0,0],units:3,firstAtMs:S.seatStart(week)+i,lastAtMs:S.seatStart(week)+i};generated.revision+=3;}
 S.checkSeat(generated,region,week);assert.equal(S.seatRanking(generated)[0].tag,'T00');assert(Buffer.byteLength(JSON.stringify(generated))<150000);
 const forged=clone(generated);forged.entries[Object.keys(forged.entries)[0]].units=4;assert.throws(()=>S.checkSeat(forged,region,week),/SEAT_INTEGRITY/);
 const invalid=clone(historical);invalid.revision++;docs.set(boardPath,invalid);await assert.rejects(view('alpha',region,week),err('SEAT_INTEGRITY'));docs.set(boardPath,historical);
 const {initialState,applyAction}=require('../lib/engine');assert.throws(()=>applyAction(initialState(clock),{type:'SUPPORT_REGIONAL_SEAT',region,week:S.seatWeek(clock),seatRevision:0},randomUUID(),clock),/WORLD_SHARED_ONLY/);
 process.env.FUNCTIONS_EMULATOR='false';await assert.rejects(view('alpha'),err('DEMO_ONLY'));
 console.log('PASS regional seats: cross-kingdom isolation, bounded 500-player board, deterministic tie, corrupt state rejection, offline/production closed');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>Date.now=originalNow);
