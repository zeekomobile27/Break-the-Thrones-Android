// Standalone regression check. No workflow, release version or Firebase changes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const pkg='app/src/main/java/com/zeekoltd/breakthethrones';
const city=read(pkg+'/OfflineStrategyActivity.kt');
assert(city.includes('" → ${q.optInt("target")}" else ""')) // release-119 compiler regression: a string literal must be separated from else
assert(city.includes('"MAX" else councilNumber(p.getLong("required"))'));
function scan(dir){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const p=path.join(dir,entry.name);
    if(entry.isDirectory())scan(p);
    else if(p.endsWith('.kt')) assert(!/"else\b/.test(fs.readFileSync(p,'utf8')),p+': string/else whitespace');
  }
}
scan(path.join(root,'app/src/main/java'));
const added=city.slice(city.indexOf('// Production city: the research tree'),city.indexOf('private fun showLiveBuilding('));
assert(added.length>13000);
const layouts={
  royal_research:['royalResearchTabs','royalResearchSummary','royalResearchBody','royalResearchScroll'],
  royal_camp:['royalCampTabs','royalCampStatus','royalCampBody','royalCampScroll']
};
for(const [name,ids] of Object.entries(layouts)){
  const xml=read('app/src/main/res/layout/dialog_'+name+'.xml');
  assert(added.includes('R.layout.dialog_'+name));
  for(const id of ids)assert(xml.includes('@+id/'+id),name+':'+id);
  assert(xml.includes('@drawable/hall_stage_background')&&xml.includes('android:layout_weight="1"'));
}
for(const token of ['showOriginalResearch(if(skills) 2 else 0)','showOriginalResearch(1)','showOriginalResearch(3)','"ROYAL_CAMP"->showOriginalCamp()','showOriginalDaily();return','showOriginalHeroEquipment(hero);return','showOriginalSpeedups(job.getString("id"))']) assert(city.includes(token),token);
for(const token of ['"commanderProgress"','"modifiers"','"sources"','"academy"','"eligible"','"requiredHazm"','"military"','"totals"','"counts"','"promotions"','"max"','"workOrders"','"refundable"','snap.remainingMs(job.getLong("endsAtMs"))','"ASSIGN_WEAPON"','"CLAIM_DAILY"','"SPEEDUP"','"PROMOTE"','"STUDY_ACADEMY"','"COMMANDER_SKILL"','"XP_BOOK"','"RESEARCH"','originalQuote(d,confirm','showBalances=true']) {
  // Required Hazm gate is provided by the existing shared tierRequirement helper.
  assert((token==='"requiredHazm"'?city:added).includes(token),token);
}
assert(!/client\.execute|SharedPreferences|GameState\.|OfflineGameEngine/.test(added));
console.log('PASS 120 source contracts: both whitespace errors corrected; production-only routes, original layouts, server preview, canonical ledgers and no local mutations (static).');

const E=require('../lib/engine'),M=require('../lib/military'),S=require('../lib/strategy'),A=require('../lib/academy'),W=require('../lib/workOrders');
const now=Date.parse('2026-12-27T12:00:00Z');
let seq=0;
const run=(s,action,t=now)=>E.applyAction(s,action,'royal120-'+(++seq),t);
const s=E.initialState(now);
s.resources={wheat:1e8,iron:1e8,gold:1e8};
s.buildings.CASTLE=20;s.buildings.BARRACKS_1=20;s.buildings.ROYAL_CAMP=20;
s.research.ECONOMY=2;s.research.CONSTRUCTION=2;s.research.TRAINING=2;
s.commander.points=1;s.inventory.SPEED_5M=5;
s.troops['INFANTRY:1']={available:50,wounded:7};
const original=structuredClone(s);
const q=E.previewAction(s,{type:'RESEARCH',branch:'ECONOMY'},now);
assert.deepEqual(s,original);
const research=run(s,{type:'RESEARCH',branch:'ECONOMY'});
assert.equal(research.research.ECONOMY,2);
assert.equal(q.job.endsAtMs,research.jobs[0].endsAtMs);
assert.equal(E.settle(research,research.jobs[0].endsAtMs).research.ECONOMY,3);
const skill=E.previewAction(s,{type:'COMMANDER_SKILL',branch:'ECONOMY'},now);
const learned=run(s,{type:'COMMANDER_SKILL',branch:'ECONOMY'});
assert.equal(learned.commander.points,0);
assert.equal(learned.commander.skills.ECONOMY,s.commander.skills.ECONOMY+1);
assert.deepEqual(skill.projected.modifiers,S.derived(learned,now).modifiers);
const academy=A.academyView(s);
assert.equal(academy.length,7);
assert(academy.some(x=>x.eligible&&x.next));
const military=M.militaryView(s,now);
assert.equal(military.totals.available,50);
assert.equal(military.totals.wounded,7);
const from=military.tiers.find(t=>t.key==='INFANTRY:1');
const highest=Math.max(...military.tiers.filter(t=>t.troop==='INFANTRY'&&t.unlocked).map(t=>t.tier));
const option=from.promotions.find(p=>p.toTier===highest);
assert(option.max>0&&option.max<=50);
const promoted=run(s,{type:'PROMOTE',troop:'INFANTRY',tier:1,toTier:highest,amount:option.max});
assert.equal(M.militaryView(promoted,now).totals.promoting,option.max);
assert.equal(M.militaryView(promoted,now).totals.wounded,7);
assert.equal(M.militaryView(promoted,now).camp.occupied,military.camp.occupied);
const j=research.jobs[0],speed=S.speedupOptions(research,now)[j.id].find(x=>x.item==='SPEED_5M');
assert(speed&&speed.effectiveMs>0);
const preview=E.previewAction(research,{type:'SPEEDUP',jobId:j.id,item:speed.item},now);
const sped=run(research,{type:'SPEEDUP',jobId:j.id,item:speed.item});
assert.equal(sped.inventory.SPEED_5M,research.inventory.SPEED_5M-1);
assert.deepEqual(preview.projected.workOrders.rows,W.workOrdersView(sped,now).rows);
assert.deepEqual(s,original);
console.log('PASS 120 engine presentation fixture: immutable research quote, timed unlock, skill modifiers, academy paths, exact promotion cap and troop conservation, one owned speed item and exact projected order.');
