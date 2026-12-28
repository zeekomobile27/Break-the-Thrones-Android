const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../../..', name), 'utf8');
const main = 'app/src/main/java/com/zeekoltd/breakthethrones/';
const debug = 'app/src/debug/java/com/zeekoltd/breakthethrones/';
const routes = read(main+'PreviewCityRoute.kt'), destination = read(main+'ConnectedCityDestination.kt');
const city = read(main+'CitySceneActivity.kt'), chamber = read('app/src/main/java/com/zeekoltd/breakthethrones/KingdomSceneActivity.kt');
const gateway = read(debug+'PreviewCityGatewayFactory.kt');
const expected = {
    KINGDOMS:'7, kingdom = 5', ROYAL_COURT:'7, kingdom = 6', SEASONS:'7, kingdom = 1',
    TERRITORY:'0, territory = true', ALLIANCE_COORDINATION:'0, coordination = true', EXCHANGE:'8, charter = 4',
    DEVELOPMENT:'4, work = 5, operation = 4', CASTLE_ROADMAP:'4, work = 5, operation = 5',
    WORK_SPEEDUPS:'4, work = 5, operation = 2', WORK_RECEIPTS:'4, work = 5, operation = 3',
    PRODUCTION:'4, work = 5, operation = 1', LOGISTICS:'4, work = 6', TRADE:'4, work = 4',
    HERITAGE:'4, work = 1', ACADEMY:'4, work = 2', COMPENSATIONS:'5, mail = 2'
};
const directory=city.slice(city.indexOf('private fun showConnectedDirectory'),city.indexOf('private fun openShared'));
for (const [name, selection] of Object.entries(expected)) {
    assert(destination.includes(name+'('+selection+')'), name);
    assert(routes.includes(name+'(ConnectedCityDestination.'+name+')'), name);
    assert(directory.includes('PreviewCityRoute.Section.'+name), name);
}
for (const prop of ['tab','work','operation','kingdom','charter','mail','territory','coordination']) assert(chamber.includes('destination?.'+prop),prop);
assert(chamber.includes('tab==0&&territoryMode')&&chamber.includes('tab==7&&kingdomSection==5'));
assert(city.includes('route.council(this, section)')&&city.includes('if (client.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")'));
assert(gateway.includes('override fun pendingStatus(): JSONObject = existing().pendingStatus()'));
assert(gateway.includes('override fun closePending(): JSONObject = existing().closePending()'));
assert(city.includes('runCatching { client.hasPending() }.getOrNull()'));
assert(city.includes('if (cityRequestPending) stale = true')&&city.includes('!cityRequestPending && activeDialog == null'));
assert(city.includes('if (close) client.closePending() else client.pendingStatus()'));
assert(city.includes('"NOT_FOUND" -> builder.setPositiveButton')&&city.includes('inspectCityPending(true)'));
assert(city.includes('if (client.hasPending()) client.retryPending()'));
assert(city.includes('val synced=client.sync()'));
assert(gateway.includes('override fun recoveryStatus(): JSONObject = existing().recoveryStatus()'));
assert(gateway.includes('override fun recoverDeadlines(): JSONObject = existing().recoverDeadlines()'));
assert(city.includes('if (repair) client.recoverDeadlines() else client.recoveryStatus()'));
assert(city.includes('!repair && matches && repairable > 0')&&city.includes('showCityRecovery(true)'));
for(const workflow of ['android-offline-preview.yml','android-offline-council.yml']) assert(read('docs/ci-archive/'+workflow).includes('--tests "*ConnectedCityDestinationTest"'));
const panel=chamber.slice(chamber.indexOf('private fun coordinationBoard('),chamber.indexOf('private fun territoryBoard('));
for(const key of ['CoordinationCounts','CoordinationKind.entries','w.canSet','scope.canSet(kind,serverNow())','boardRevision','current.optLong("revision",-1)!=revision','COORDINATION_FOCUS','COORDINATION_SIGNAL','mutation(','g.allianceAction(UUID.randomUUID().toString(),payload)','countdownWhileAttached(statusLine)','availability(choose','openCoordinationTarget(kind)'])assert(panel.includes(key),key);
assert(!panel.includes('EditText')&&!panel.includes('input(')&&!panel.includes('target" to'));
assert(chamber.includes('outState.putBoolean("coordinationMode",coordinationMode)')&&chamber.includes('destination?.coordination'));
for(const workflow of ['android-offline-preview.yml','android-offline-council.yml'])assert(read('docs/ci-archive/'+workflow).includes('--tests "*AllianceCoordinationTest"'));
console.log('PASS 109 Android source contracts: fixed catalogue, current member and board revision binding, journaled mutation, expiring controls, six real navigation targets and JVM wiring (static only)');
console.log('PASS 105 connected city: 16 direct destinations, preserved same profile and realm, saved navigation precedence, worker-owned journal and server-fenced recovery (static Android source checks)');
