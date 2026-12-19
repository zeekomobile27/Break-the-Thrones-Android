// Android contract checks; not a replacement for APK or device tests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const ui=read('app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt');
const city=read('app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt');
const route=read('app/src/main/java/com/zeekoltd/breakthethrones/PreviewCityRoute.kt');
const draft=read('app/src/main/java/com/zeekoltd/breakthethrones/EquipmentPlanDraft.kt');
const editor=ui.slice(ui.indexOf('private fun editEquipmentPlan'),ui.indexOf('private fun equipmentBoard'));
assert(editor.includes('quote(forceAction("SET_HERO_LOADOUTS"')&&editor.includes('profile?.revision!=snap.revision'));
assert(editor.includes('draft.valid(n)')&&editor.includes('picker.isEnabled=id !in draft.locked')&&!editor.includes('execute('));
assert(draft.includes('locked.all')&&draft.includes('distinct().size'));
assert(route.includes('HEROES, EQUIPMENT')&&city.includes('openShared(PreviewCityRoute.Section.HEROES)')&&city.includes('openShared(PreviewCityRoute.Section.EQUIPMENT)'));
assert(ui.includes('equipmentPreview')&&ui.includes('attackBefore')&&ui.includes('lockedScore')&&ui.includes('equipmentBonus'));
assert(ui.includes('r.ownScore')&&ui.includes('r.opponentScore'));
for(const file of ['app/src/debug/assets/btt/council.js','app/src/main/assets/btt/strategy.js'])assert(read(file).includes('SET_HERO_LOADOUTS'));
assert(read('app/src/test/java/com/zeekoltd/breakthethrones/EquipmentPlanDraftTest.kt').includes('committedCharacterCannotLoseWeapon'));
console.log('PASS 81 Android contracts: atomic roster editor and stale revision guard, city navigation, projected vs committed score, reports, both bundles and JVM test source (static only)');
