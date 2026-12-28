const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),main='app/src/main/java/com/zeekoltd/breakthethrones/',debug='app/src/debug/java/com/zeekoltd/breakthethrones/';
for(const ui of [read(main+'CitySceneActivity.kt'),read('app/src/main/java/com/zeekoltd/breakthethrones/KingdomSceneActivity.kt')]){
 for(const name of ['START_DEVELOPMENT_PLAN','developmentPlan','castleRoadmap','readyNow','developmentDraft.bind','developmentDraft.select','balanceAfter'])assert(ui.includes(name),name);
 assert(ui.includes('CityDevelopmentPresentation.group')&&ui.includes('preview')&&ui.includes('quotedRevision'));
}
const draft=read(main+'CityDevelopmentDraft.kt');for(const group of require('../lib/cityDevelopment').DEVELOPMENT_GROUPS)assert(draft.includes('"'+group+'"'));
assert(read('docs/ci-archive/android-offline-preview.yml').includes('*CityDevelopmentDraftTest'));
console.log('PASS 103 Android source contracts: two plan/roadmap surfaces, draft revision binding, server confirmation, exact quote display, CI test');
