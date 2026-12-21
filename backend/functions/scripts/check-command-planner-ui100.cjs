const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
for(const [p,start,end] of [
 ['app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt','private fun showCommandPlanner','private fun showFormations'],
 ['app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt','private fun commandPlannerBoard','private fun formationBoard']
]){
 const ui=read(p),section=ui.slice(ui.indexOf(start),ui.indexOf(end));
 for(const key of ['commandPlanner','current','options','SET_COMMAND_PLAN','reserve','loadouts','slots','quote(','tiers','deficit'])assert(section.includes(key),p+key);
 assert(!section.includes('.execute('));assert(ui.includes('journeyBefore')&&ui.includes('journeyAfter')&&ui.includes('propertyTotals')&&ui.includes('commandPlan'));
}
const shared=read('app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt');assert(shared.includes('11->commandPlannerBoard(snap)')&&shared.includes('coerceIn(0, 11)'));
for(const p of ['app/src/debug/assets/btt/council.js','app/src/main/assets/btt/strategy.js'])assert(read(p).includes('SET_COMMAND_PLAN'));
assert(JSON.parse(read('backend/functions/package.json')).scripts['check:character-command'].includes('check-command-planner100.cjs'));
console.log('PASS 100 Android source contracts: both command planner screens, seven-group deficits, explicit preview, formation/hero/gear property display and bundled action (not Android compilation)');
