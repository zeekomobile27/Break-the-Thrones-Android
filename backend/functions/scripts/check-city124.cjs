const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..');
const source=file=>fs.readFileSync(path.join(root,'app/src/main/java/com/zeekoltd/breakthethrones',file+'.kt'),'utf8');
const k=source('CityWorkEstimate'),city=source('CitySceneActivity');
const E=require('../lib/engine'),S=require('../lib/strategy'),R=require('../lib/realm'),H=require('../lib/hospital'),A=require('../lib/academy');
const now=Date.parse('2026-12-27T12:00:00Z');
const section=(from,to)=>city.slice(city.indexOf('private fun '+from+'('),city.indexOf('private fun '+to+'(',city.indexOf('private fun '+from+'(')));
let tableCases=0;
function extract(table,t){
 const tableSource=k.split('private val '+table+' = mapOf(')[1].split('    )\n')[0];
 const block=tableSource.split('"'+t+'" to arrayOf(')[1].split('        ),')[0];
 return [...block.matchAll(/longArrayOf\(([\d, ]+)\)/g)].map(a=>a[1].split(',').map(Number));
}
for(const type of ['INFANTRY','CAVALRY','ARCHER','SIEGE']){
 const rows=extract('care',type);assert.equal(rows.length,10);
 rows.forEach((row,i)=>{
  const q=S.troopWorkTerms(type,i+1,1,true);
  assert.deepEqual(row,[q.cost.wheat,q.cost.iron,q.cost.gold,q.durationMs,S.troopStats(type,i+1).power]);tableCases++;
 });
}
for(const type of ['INFANTRY','CAVALRY','ARCHER']){
 const rows=extract('promotion',type);assert.equal(rows.length,9);
 for(let from=1;from<10;from++)for(let to=from+1;to<=10;to++){
  const sum=rows.slice(from-1,to-1).reduce((a,v)=>a.map((n,i)=>n+v[i]),[0,0,0,0]);
  const q=R.promotionTerms(type,from,to,1);
  assert.deepEqual(sum,[q.cost.wheat,q.cost.iron,q.cost.gold,q.durationMs]);tableCases++;
 }
}
const dispatch=section('sendCity','collectNow'),bind=section('bindCityWork','showFocusedPromotion');
assert.equal((dispatch.match(/client\.executeAtRevision\(/g)||[]).length,1);
assert(!/client\.(sync|preview)\(/.test(dispatch));
for(const type of ['PROMOTE','HEAL','HEAL_GROUP','RESEARCH','STUDY_ACADEMY','UPGRADE_HAZM'])assert(dispatch.includes('"'+type+'"'));
assert(bind.includes('wallet.canPay(q.price)')&&bind.includes('sendCity(cmd,s.revision,d,recover)')&&bind.includes('if(!supported||wallet==null)')&&bind.includes('return originalQuote('));
assert(!bind.includes('client.')); // no UI-layer writes or previews on supported data
const promotion=section('showFocusedPromotion','showFocusedTraining'),hospital=section('showFocusedHospital','openPlot'),research=section('showOriginalResearch','showOriginalCamp');
for(const fragment of [promotion,hospital,research])assert(fragment.includes('bindCityWork('));
assert(hospital.includes('local.units.all{(k,n)->units.optInt(k)==n}'));
assert(hospital.includes('local.work.durationMs==row.optLong("effectiveMs")'));
assert(section('showCityBuildingFocus','showFocusedCollection').includes('sendCity(action("UPGRADE_HAZM"'));
const pairs={'INFANTRY:1':20,'ARCHER:2':30,'CAVALRY:3':13,'SIEGE:1':2,'INFANTRY:10':5};
let fixtures=0;
for(const boost of [0,100]){
 const s=E.initialState(now);s.buildings.HOSPITAL=20;s.resources={wheat:550,iron:450,gold:20};
 for(const [key,wounded] of Object.entries(pairs))s.troops[key]={available:0,wounded};
 if(boost===100){s.hazm={HOSPITAL:10};}
 for(const priority of ['FAST','ELITE','BALANCED'])for(const n of [1,6,7,12,70]){
  const quote=H.treatmentQuote(s,priority,n,now);const before=structuredClone(s);
  if(quote.eligible){
   const accepted=E.applyAction(s,{type:'HEAL_GROUP',priority,amount:n},'heal124-'+(++fixtures),now);
   assert.deepEqual(s,before);
   const job=accepted.jobs[0];
   assert.deepEqual(job.treatment,quote.units);
   assert.deepEqual(job.cost,quote.cost);
   assert.equal(job.endsAtMs-job.startsAtMs,quote.effectiveMs);
  }else assert.throws(()=>E.applyAction(s,{type:'HEAL_GROUP',priority,amount:n},'reject124',now));
 }
}
console.log('PASS 124: '+tableCases+' exact unit and promotion ranges; '+fixtures+' accepted grouped treatment transactions; revision-bound direct dispatch and server-preview fallback.');
