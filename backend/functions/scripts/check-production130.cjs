const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const m='app/src/main/java/com/zeekoltd/breakthethrones/',r='app/src/release/java/com/zeekoltd/breakthethrones/';
const gradle=read('app/build.gradle.kts'),manifest=read('app/src/live/AndroidManifest.xml'),route=read(m+'PreviewCityRoute.kt');
assert(!gradle.includes('PrepareLiveChamberSources')&&!gradle.includes('generated/bttLiveChamber')&&!gradle.includes('res.srcDir("src/stage/res")'));
assert(gradle.includes('else "1.1"')&&gradle.includes('applicationId = "com.zeekoltd.breakthethrones"'));
assert(manifest.includes('.OfflineStrategyActivity" tools:node="remove"')&&manifest.includes('.ArenaActivity" tools:node="remove"'));
assert(!manifest.includes('.MainActivity" tools:node="remove"')&&!manifest.includes('.BattlefieldActivity" tools:node="remove"')&&!manifest.includes('.PalaceActivity" tools:node="remove"'));
assert(route.includes('MainActivity::class.java')&&route.includes('BattlefieldActivity')&&route.includes('PalaceActivity')&&route.includes('KingdomSceneActivity'));
for(const [f,base,flag] of [['MainActivity','CitySceneActivity','useConnectedCity'],['BattlefieldActivity','KingdomSceneActivity','useConnectedKingdom'],['PalaceActivity','KingdomSceneActivity','useConnectedKingdom']]){
 const s=read(m+f+'.kt');assert(s.includes('class '+f+' : '+base+'()'));assert(s.includes(flag+': Boolean get() = BuildConfig.BTT_LIVE_SERVER'));
 const create=s.slice(s.indexOf('override fun onCreate'),s.indexOf('setContentView',s.indexOf('override fun onCreate')));assert(create.includes('BuildConfig.BTT_LIVE_SERVER'));
}
const city=read(m+'CitySceneActivity.kt'),world=read(m+'KingdomSceneActivity.kt'),factory=read(r+'PreviewCityGatewayFactory.kt'),gateway=read(r+'LiveStrategyGateway.kt'),memory=read(m+'LiveGameMemory.kt');
assert(city.includes('R.layout.activity_main')&&city.includes('FLAG_ACTIVITY_REORDER_TO_FRONT')&&world.includes('FLAG_ACTIVITY_REORDER_TO_FRONT'));
assert(factory.includes('session?.takeIf { it.first == uid }')&&factory.includes('gateway = null }')&&memory.includes('old.scope !== scope'));
assert(gateway.includes('@Synchronized override fun executeAtRevision')&&gateway.includes('current?.revision!=expectedRevision'));
assert(city.includes('LiveOwnerView.observe')&&world.includes('LiveOwnerView.observe')&&read(m+'LiveOwnerView.kt').includes('fun detach(key: Any)'));
const capture=world.slice(world.indexOf('private fun capture('),world.indexOf('private fun accept('));
assert(capture.includes('g.snapshot()?.takeIf')&&capture.includes('request.world) null else g.allianceDashboard()')&&capture.includes('REVISION_CONFLICT'));
assert(world.includes('page.bindConfirmed(map)')&&world.includes('آخر بيانات معتمدة • تحميل المواقع'));
assert(city.includes('existing.isShowing && retainedOriginalLayout==layout')&&city.includes('R.layout.dialog_heroes, retain=true')&&city.includes('R.layout.dialog_store, retain=true'));
assert(city.includes('body.tag==signature')&&city.includes('roster.tag!=ids')&&city.includes('frameProbe.start(window)'));
assert(read(m+'LiveFrameProbe.kt').includes('FrameMetrics.TOTAL_DURATION'));
assert(read('app/src/release/assets/btt/strategy.js').includes('LIVE_SERVER_REQUIRED'));
const source=read('backend/functions/src/index.ts');
for(const [name,next] of [['getSector','getViewportSectors'],['getViewportSectors','getSectorTraffic'],['getWorldTile',null]]){
 const f=source.slice(source.indexOf('export const '+name+'='),next?source.indexOf('export const '+next+'='):source.indexOf('// Each province has one independent weekly competition'));
 assert(f.includes('scopedTransaction')&&f.includes('Promise.all')&&!f.includes('tx.set(')&&!f.includes('tx.update(')&&!f.includes('tx.delete('));
}
console.log('PASS 130 static: production hosts and manifest, no generated debug/stage sources, per-account shared gateway and revision guard, retained scene and native dialog, actual Android timing instrumentation, read-only parallel calls.');
console.log('Static source contracts only; no APK compilation or measured frame/network latency.');
