// Source contracts plus actual bundle tests in check-offline and check-city-development-*.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const main='app/src/main/java/com/zeekoltd/breakthethrones/',debug='app/src/debug/java/com/zeekoltd/breakthethrones/';
const city=read(main+'CitySceneActivity.kt'),council=read('app/src/main/java/com/zeekoltd/breakthethrones/KingdomSceneActivity.kt'),plan=read(main+'RewardClaimPlan.kt');
for(const ui of [city,council]){
 assert(ui.includes('RewardPlanPresentation.action(')&&ui.includes('RewardPlanPresentation.detail('));
 assert(ui.includes('CLAIM_REWARD_PLAN')&&ui.includes('Preview reward batch')&&ui.includes('Preview backlog claim'));
 assert(/revision != quotedRevision/.test(ui));
 assert(ui.includes('heroShardDelta')&&ui.includes('itemDelta')&&ui.includes('balanceDelta'));
}
assert(plan.includes('const val LIMIT = 24')&&plan.includes('RewardClaimPlanner.verify')&&plan.includes('expected == observed'));
for(const file of ['android-offline-preview.yml','android-offline-council.yml'])assert(read('docs/ci-archive/'+file).includes('*RewardClaimPlanTest'));
assert(read('app/src/test/java/com/zeekoltd/breakthethrones/RewardClaimPlanTest.kt').includes('mismatchedAndDuplicatedPlansCannotBeConfirmed'));
assert(read('backend/functions/scripts/demo-trials44.cjs').includes('BTT_REWARD_PLAN_EMULATOR'));
console.log('PASS 111 Android source contracts: both treasury routes, bounded fair batch, exact confirmed quote, revision guards, item and shard totals, JVM and real emulator wiring (not Android compile)');
