package com.zeekoltd.breakthethrones

import android.app.Activity
import android.app.Instrumentation
import android.os.Bundle
import org.json.JSONObject

/** Separate opt-in emulator smoke test, never part of release APK. */
class BackendSmokeRunner : Instrumentation() {
    private var practiceOnly = false
    override fun onCreate(arguments: Bundle?) {
        super.onCreate(arguments)
        practiceOnly = arguments?.getString("practiceOnly") == "true"
        start()
    }
    override fun onStart() {
        val result = Bundle()
        try {
            if (practiceOnly) {
                check(BuildConfig.BTT_OFFLINE_PREVIEW)
                verifyLocalCouncil()
                result.putString("stream", "\nBTT_LOCAL_COUNCIL_ANDROID_PASS\nBTT_LOCAL_COUNCIL_UI_PASS\n")
                finish(Activity.RESULT_OK, result)
                return
            }
            val a = BackendDemoClient(); val b = BackendDemoClient()
            check(a.signInNewDemo() != b.signInNewDemo())
            val initial = a.sync(); check(initial.state.getJSONObject("resources").getLong("wheat") == 10000L)
            check(a.catalog().getJSONObject("world").getInt("size") == 1000)
            val kingdoms=a.kingdoms()
            val kingdomId=initial.state.getJSONObject("kingdom").getString("id")
            check(kingdoms.getString("realm")==kingdomId && kingdoms.getString("freeStatus")=="LOCKED")
            check(kingdoms.getJSONArray("kingdoms").length()==3 && !kingdoms.getBoolean("paidTransferEnabled"))
            check(a.royalCourt().getString("realm")==kingdomId)
            val exchange = a.allianceExchange()
            check(exchange.isNull("membership") && exchange.getJSONArray("offers").length() == 0)
            check(exchange.getJSONObject("access").getJSONArray("lots").length() == 4)
            check(a.catalog().getJSONObject("regionalExchange").getLong("ttlMs") == 86400000L)
            val exchangeDenied = runCatching {
                a.preview(JSONObject().put("type","POST_EXCHANGE").put("give","wheat").put("tier",1))
            }.exceptionOrNull()
            check(exchangeDenied is BackendDemoClient.ApiError && exchangeDenied.status == "FAILED_PRECONDITION")

            // Seasonal catalog and gate must agree through the actual Android callable transport.
            val seasons = a.catalog().getJSONObject("seasonal")
            check(seasons.getInt("requiredRealm") == 25)
            check(seasons.getJSONArray("routes").length() == 4)
            val seasonState = initial.derived.getJSONObject("season")
            check(seasonState.getInt("requiredRealm") == 25)
            check(seasonState.isNull("active"))
            val seasonRoutes = seasonState.getJSONArray("routes")
            check((0 until seasonRoutes.length()).none { seasonRoutes.getJSONObject(it).getBoolean("eligible") })
            val denied = runCatching {
                a.preview(JSONObject().put("type", "ENROLL_SEASON").put("season", "ROYAL_WORKS_V1").put("week", seasonState.getLong("week")))
            }.exceptionOrNull()
            check(denied is BackendDemoClient.ApiError && denied.status == "FAILED_PRECONDITION")
            check(a.snapshot()!!.revision == initial.revision)

            val action = JSONObject().put("type", "UPGRADE_BUILDING").put("building", "CASTLE")
            val quote = a.preview(action); check(quote.getJSONObject("balanceDelta").getLong("wheat") == -2500L)
            check(a.snapshot()!!.revision == initial.revision)
            val done = a.execute(action); check(!done.getBoolean("replayed")); check(!a.hasPending())
            val state = a.snapshot()!!; check(state.state.getJSONObject("resources").getLong("wheat") == 7500L)
            val deadline = state.state.getJSONArray("jobs").getJSONObject(0).getLong("endsAtMs")
            check(state.remainingMs(deadline) > 0)
            check(b.sync().state.getJSONObject("resources").getLong("wheat") == 10000L)
            val ah = a.join().state.getJSONObject("home"); val bh = b.join().state.getJSONObject("home")
            check(ah.getInt("x") != bh.getInt("x") || ah.getInt("y") != bh.getInt("y"))
            val sector = a.sector(ah.getInt("x") / 32, ah.getInt("y") / 32)
            val seat = a.regionalSeat(ah.getInt("y") / 250 * 4 + ah.getInt("x") / 250, null)
            check(seat.getString("realm") == kingdomId)
            check(seat.getLong("playerRevision") == a.snapshot()!!.revision)
            check(!seat.getJSONObject("support").getBoolean("eligible"))
            check(seat.getJSONObject("fund").getInt("slots") == 20)
            check(!seat.getJSONObject("award").getBoolean("eligible"))
            val tile = a.worldTile(ah.getInt("x"), ah.getInt("y"))
            check(tile.getString("kind") == "CASTLE" && tile.getBoolean("isHome"))
            check(tile.getString("realm") == kingdomId && !tile.getJSONObject("relocation").getBoolean("eligible"))
            check(tile.getJSONArray("landOptions").length() == 5)
            check(tile.getJSONArray("contestHistory").length() == 0 && tile.isNull("contest"))
            check(tile.getJSONArray("challengeOptions").length() == 0)
            check(sector.getJSONArray("contests").length() <= 1024)
            check(sector.isNull("ownContest") && sector.isNull("landDuty"))
            val deniedContest=runCatching { a.preview(JSONObject().put("type","OPEN_LAND_CONTEST").put("x",ah.getInt("x")).put("y",ah.getInt("y")).put("slot",1).put("landRevision",tile.getLong("landRevision")).put("contestRevision",tile.getLong("contestRevision"))) }.exceptionOrNull()
            check(deniedContest is BackendDemoClient.ApiError && deniedContest.status == "FAILED_PRECONDITION")
            check(sector.getJSONArray("territory").length() <= 1024 && sector.getJSONArray("creatures").length() <= 1)
            check(sector.getJSONObject("home").getInt("x") == ah.getInt("x"))
            check(sector.getJSONObject("home").getInt("y") == ah.getInt("y"))
            check(sector.getLong("playerRevision") == a.snapshot()!!.revision)
            check(sector.getJSONObject("bounds").getInt("maxX") <= 999)
            check(sector.getJSONObject("fleet").getInt("active") == 0)
            val invalidSector = runCatching { a.sector(ah.getInt("x") / 32, ah.getInt("y") / 32, "1000_0") }.exceptionOrNull()
            check(invalidSector is BackendDemoClient.ApiError && invalidSector.status == "INVALID_ARGUMENT")
            val castles = sector.getJSONArray("castles")
            check((0 until castles.length()).any { val p = castles.getJSONObject(it); p.getInt("x") == ah.getInt("x") && p.getInt("y") == ah.getInt("y") })
            val node = sector.getJSONArray("nodes").getJSONObject(0).getString("id")
            a.execute(JSONObject().put("type", "EXPLORE").put("nodeId", node))
            val active = a.sync().state.getJSONObject("expedition")
            check(active.getString("nodeId") == node)
            val region = ah.getInt("y") / 250 * 4 + ah.getInt("x") / 250
            val logistics = a.sync().derived.getJSONObject("logistics")
            check(logistics.getInt("homeRegion") == region && logistics.getInt("range") == 64)
            check(logistics.getJSONArray("regions").length() == 16)
            val lockedStation = runCatching { a.preview(JSONObject().put("type","UPGRADE_LOGISTICS_STATION").put("region",region)) }.exceptionOrNull()
            check(lockedStation is BackendDemoClient.ApiError && lockedStation.status == "FAILED_PRECONDITION")
            val frontier=a.frontierRegion(region)
            check(frontier.getInt("completed")==0 && frontier.getInt("reported")==0 && frontier.getJSONArray("milestones").length()==3)
            val deniedFrontier=runCatching { a.preview(JSONObject().put("type","START_FRONTIER").put("region",region).put("tier",1).put("slot",1)) }.exceptionOrNull()
            check(deniedFrontier is BackendDemoClient.ApiError && deniedFrontier.status=="FAILED_PRECONDITION")
            val deniedReport=runCatching { a.preview(JSONObject().put("type","REPORT_FRONTIER").put("region",region)) }.exceptionOrNull()
            check(deniedReport is BackendDemoClient.ApiError && deniedReport.status=="FAILED_PRECONDITION")
            check(b.frontierRegion(region).getInt("reported")==0)
            val province = a.province(region)
            check(province.getInt("home") == region && province.getJSONArray("directory").length() == 16)
            val works = province.getJSONArray("works")
            check(works.length() == 4 && (0 until works.length()).sumOf { works.getJSONObject(it).getJSONArray("stages").length() } == 16)
            check(province.getJSONArray("participations").length() == 0)
            check(b.province(region).getJSONArray("participations").length() == 0)
            val commandProvince = JSONObject().put("type","PLEDGE").put("region",region).put("work","ROADS_V1").put("tier",1)
            val lockedRegion = runCatching { a.previewProvince(commandProvince,province.getLong("playerRevision"),province.getLong("revision")) }.exceptionOrNull()
            check(lockedRegion is BackendDemoClient.ApiError && lockedRegion.status == "FAILED_PRECONDITION")
            val events = a.royalEvents()
            val otherEvents = b.royalEvents()
            check(events.isNull("active") && otherEvents.isNull("active"))
            check(events.getJSONArray("rewards").length() == 18 && events.getLong("available") == 0L)
            check(events.getJSONArray("windows").length() > 0)
            check(events.getJSONArray("windows").getJSONObject(0).getJSONArray("stages").length() == 3)
            val activeSector = a.sector(ah.getInt("x") / 32, ah.getInt("y") / 32)
            check(activeSector.getJSONArray("active").getJSONObject(0).getString("id") == active.getString("id"))
            check(b.sector(ah.getInt("x") / 32, ah.getInt("y") / 32).getJSONArray("active").length() == 0)
            a.execute(JSONObject().put("type","CANCEL_EXPEDITION").put("jobId",active.getString("id")))
            val afterCancel = a.sector(ah.getInt("x") / 32, ah.getInt("y") / 32)
            check(afterCancel.getJSONArray("active").length() == 0)
            check(afterCancel.getJSONArray("history").getJSONObject(0).getString("status") == "CANCELLED")
            val afterLogistics = a.sync().derived.getJSONObject("logistics").getJSONArray("regions")
            check((0 until afterLogistics.length()).all { afterLogistics.getJSONObject(it).getLong("totalTrips") == 0L })
            // The common transport contract is tested with isolated emulator accounts.
            val first: StrategyGateway = EmulatorStrategyGateway()
            val second: StrategyGateway = EmulatorStrategyGateway()
            try {
                check(first.openProfile() != second.openProfile())
                first.sync()
                val baseline = second.sync().derived.getJSONObject("sharedRealm").getLong("points")
                fun act(kind: String, fields: JSONObject = JSONObject()): JSONObject =
                    first.execute(fields.put("type", kind))
                act("CLAIM_SUPPLY")
                act("TRAIN", JSONObject().put("troop", "INFANTRY").put("tier", 1).put("amount", 10))
                check(requireNotNull(first.snapshot()).derived.getJSONObject("military").getJSONObject("totals").getInt("training") == 10)
                check(second.sync().derived.getJSONObject("military").getJSONObject("totals").getInt("training") == 0)
                val job = requireNotNull(first.snapshot()).state.getJSONArray("jobs").getJSONObject(0)
                act("SPEEDUP", JSONObject().put("jobId", job.getString("id")).put("item", "SPEED_5M"))
                val progression = requireNotNull(first.snapshot()).derived
                check(progression.getJSONObject("trials").getJSONArray("stages").length() == 12)
                val tasks = progression.getJSONObject("daily").getJSONArray("tasks")
                val trainTask = (0 until tasks.length()).map { tasks.getJSONObject(it) }.single { it.getString("id") == "TRAIN_25" }
                check(trainTask.getInt("progress") == 10 && trainTask.getInt("available") == 0)
                val lockedTrial = runCatching { first.preview(JSONObject().put("type", "START_BANNER_TRIAL").put("stage", "BANNER_01").put("slot", 1)) }.exceptionOrNull()
                check(lockedTrial != null)
                val soldiers = progression.getJSONObject("military")
                check(soldiers.getJSONObject("totals").getInt("available") == 10)
                check(soldiers.getJSONObject("totals").getInt("training") == 0)
                act("SET_FORMATION_HERO",JSONObject().put("slot",1).put("hero",1))
                act("SET_FORMATION_UNIT",JSONObject().put("slot",1).put("troop","INFANTRY").put("tier",1).put("amount",10))
                check(requireNotNull(first.snapshot()).derived.getJSONObject("military").getJSONArray("formations").getJSONObject(0).getBoolean("operational"))
                check(second.sync().derived.getJSONObject("military").getJSONArray("formations").getJSONObject(0).getInt("count") == 0)
                val one = requireNotNull(first.snapshot()).derived.getJSONObject("sharedRealm")
                val two = second.sync().derived.getJSONObject("sharedRealm")
                check(one.getLong("personalPoints") == 1L && two.getLong("personalPoints") == 0L)
                check(one.getLong("points") == baseline + 1L && two.getLong("points") == baseline + 1L)
                check(!requireNotNull(first.snapshot()).state.has("sharedRealmPoints"))
            } finally { first.close(); second.close() }
            val palace = a.palace().getJSONObject("palace")
            check(palace.getInt("requiredLevel") == 10)
            check(palace.getString("contest") == "STEWARDSHIP")
            check(!palace.getBoolean("joined"))
            check(palace.getLong("endAtMs") - palace.getLong("startAtMs") == 14_400_000L)
            check(b.palace().getJSONObject("palace").getLong("weekId") == palace.getLong("weekId"))
            check(palace.getString("nextBasis") == "CAMPAIGN_V2")
            check(palace.getJSONObject("scoreParts").getLong("frontier") == 0L)
            check(palace.getJSONArray("awards").length() <= 8)
            val palaceRules=a.catalog().getJSONObject("palaceCampaign")
            check(palaceRules.getInt("maximumCounted") == 5 && palaceRules.getJSONArray("prizes").length() == 4)
            val unclosed=runCatching { a.palacePrizes(palace.getLong("weekId")+1L) }.exceptionOrNull()
            check(unclosed is BackendDemoClient.ApiError && unclosed.status == "FAILED_PRECONDITION")
            // Dashboard contract through actual callable transport (not a UI test).
            val tag = "D" + java.util.UUID.randomUUID().toString().replace("-", "").take(6).uppercase(java.util.Locale.ROOT)
            fun command(type: String, revision: Long, mode: String? = null, target: String? = null) =
                JSONObject().put("type", type).put("tag", tag).put("revision", revision)
                    .put("target", target ?: JSONObject.NULL).put("mode", mode ?: JSONObject.NULL)
            fun op() = java.util.UUID.randomUUID().toString()
            check(a.allianceDashboard().isNull("membership"))
            val createId = op()
            a.allianceAction(createId, command("CREATE", 0L, "OPEN"))
            check(a.allianceAction(createId, command("CREATE", 0L, "OPEN")).getBoolean("replayed"))
            val lookup = b.allianceDirectory(tag)
            check(lookup.getString("prefix") == tag && lookup.isNull("nextCursor"))
            val entry = lookup.getJSONArray("entries").getJSONObject(0)
            check(entry.getString("tag") == tag && entry.getInt("memberCount") == 1)
            check(!entry.has("members") && !entry.has("requests") && !entry.has("selfId"))
            b.allianceAction(op(), command("JOIN", 1L))
            check(b.allianceDirectory(tag).getJSONArray("entries").getJSONObject(0).getInt("memberCount") == 2)
            val dashboard = b.allianceDashboard()
            check(dashboard.getString("membership") == tag)
            check(dashboard.getJSONObject("cooperation").getInt("level") == 1)
            check(dashboard.getJSONArray("history").length() == 2)
            check(dashboard.getJSONObject("alliance").getString("role") == "MEMBER")
            val charterBoard = a.allianceCharters(null)
            check(charterBoard.getJSONArray("templates").length() == 5 && charterBoard.isNull("current"))
            val openCharter = JSONObject().put("type","OPEN").put("tag",tag).put("week",charterBoard.getLong("week")).put("route","BUILDERS_OATH_V1").put("guildRevision",charterBoard.getLong("guildRevision"))
            val charterQuote = a.previewAllianceCharter(openCharter,charterBoard.getLong("playerRevision"))
            check(charterQuote.getJSONObject("balanceDelta").getLong("gold")==0L && a.allianceCharters(null).isNull("current"))
            a.allianceCharterAction(openCharter,charterBoard.getLong("playerRevision"))
            val enrollment = b.allianceCharters(null)
            check(enrollment.getBoolean("canEnroll"))
            b.allianceCharterAction(JSONObject().put("type","ENROLL").put("tag",tag).put("week",enrollment.getLong("week")).put("route","BUILDERS_OATH_V1"),enrollment.getLong("playerRevision"))
            check(a.allianceCharters(null).getJSONObject("current").getInt("participants")==1)
            a.allianceAction(op(), command("REMOVE", 2L, target = dashboard.getString("selfId")))
            check(b.allianceDashboard().isNull("membership"))
            val archivedCharter=b.allianceCharters(null)
            check(archivedCharter.getJSONArray("history").length()==1 && !archivedCharter.getJSONObject("active").getBoolean("membershipValid"))
            a.allianceAction(op(), command("CLOSE", 3L))
            check(b.allianceDirectory(tag).getJSONArray("entries").length() == 0)
            // Simulate a committed action whose response was lost, then recreate the client.
            val journal = DemoSessionJournal(targetContext, "smoke_" + java.util.UUID.randomUUID().toString().take(12))
            try {
                val original = BackendDemoClient(journal)
                val savedUid = original.openOrResumeDemo()
                val before = original.sync()
                val upgrade = JSONObject().put("type", "UPGRADE_BUILDING").put("building", "CASTLE")
                val accepted = original.execute(upgrade)
                val acceptedJob = accepted.getJSONObject("state").getJSONArray("jobs").getJSONObject(0)
                val exactRequest = JSONObject().put("operationId", acceptedJob.getString("id"))
                    .put("expectedRevision", before.revision).put("action", upgrade)
                val saved = requireNotNull(journal.read())
                journal.write(saved.put("pending", JSONObject().put("name", "gameAction").put("data", exactRequest.toString())))
                original.close()
                val restored = BackendDemoClient(journal)
                check(restored.openOrResumeDemo() == savedUid)
                check(restored.hasPending())
                val repeated = restored.retryPending()
                check(repeated.getBoolean("replayed"))
                check(!restored.hasPending())
                check(restored.sync().state.getJSONObject("resources").getLong("wheat") == 7500L)
                val home = restored.join().state.getJSONObject("home")
                val joined = requireNotNull(journal.read())
                journal.write(joined.put("pending",JSONObject().put("name","joinWorld").put("data","{}")))
                restored.close()
                val rejoined = BackendDemoClient(journal)
                try {
                    check(rejoined.openOrResumeDemo() == savedUid && rejoined.hasPending())
                    val replayHome = rejoined.retryPending().getJSONObject("state").getJSONObject("home")
                    check(replayHome.getInt("x") == home.getInt("x") && replayHome.getInt("y") == home.getInt("y"))
                    check(!rejoined.hasPending())
                } finally { rejoined.close() }
            } finally { journal.clearForTest() }
            var extra = ""
            if (BuildConfig.BTT_OFFLINE_PREVIEW) {
                val uiTag = "U" + java.util.UUID.randomUUID().toString().replace("-", "").take(6).uppercase(java.util.Locale.ROOT)
                a.allianceAction(op(), command("CREATE", 0L, "OPEN").put("tag", uiTag))
                verifySharedAllianceUi(uiTag)
                extra = "BTT_SHARED_ALLIANCE_UI_PASS\nBTT_SHARED_WORLD_UI_PASS\nBTT_MILITARY_UI_PASS\n"
            }
            result.putString("stream", "\nBTT_ANDROID_BRIDGE_PASS\nBTT_SHARED_REALM_ANDROID_PASS\nBTT_PALACE_ANDROID_PASS\nBTT_JOURNAL_ANDROID_PASS\nBTT_DASHBOARD_ANDROID_PASS\nBTT_SEASON_ANDROID_PASS\nBTT_DIRECTORY_ANDROID_PASS\nBTT_WORLD_SECTOR_ANDROID_PASS\nBTT_MILITARY_ANDROID_PASS\nBTT_PROGRESSION_ANDROID_PASS\nBTT_PROVINCE_ANDROID_PASS\nBTT_OCCASION_ANDROID_PASS\nBTT_CHARTER_ANDROID_PASS\nBTT_LOGISTICS_ANDROID_PASS\nBTT_FRONTIER_ANDROID_PASS\nBTT_PALACE_CAMPAIGN_ANDROID_PASS\nBTT_EXCHANGE_ANDROID_PASS\nBTT_KINGDOM_ANDROID_PASS\nBTT_WORLD_TILE_ANDROID_PASS\nBTT_REGIONAL_SEAT_ANDROID_PASS\nBTT_LAND_CONTEST_ANDROID_PASS\n" + extra)
            finish(Activity.RESULT_OK, result)
        } catch (e: Throwable) {
            result.putString("stream", "\nBTT_ANDROID_BRIDGE_FAIL: ${e.javaClass.simpleName}: ${e.message}\n")
            finish(Activity.RESULT_CANCELED, result)
        }
    }

    // Fresh emulator only. No Firebase, adb reverse or real credentials.
    private fun verifyLocalCouncil() {
        val ownerJournal = DemoSessionJournal(targetContext, "local_council_A")
        val memberJournal = DemoSessionJournal(targetContext, "local_council_B")
        val a = BackendDemoClient(ownerJournal, LocalCouncilTransport(targetContext, "A"))
        val b = BackendDemoClient(memberJournal, LocalCouncilTransport(targetContext, "B"))
        val tag = "P" + java.util.UUID.randomUUID().toString().replace("-", "").take(6).uppercase(java.util.Locale.ROOT)
        fun command(type: String, rev: Long, mode: String? = null) = JSONObject().put("type", type).put("tag", tag)
            .put("revision", rev).put("target", JSONObject.NULL).put("mode", mode ?: JSONObject.NULL)
        try {
            check(a.openOrResumeDemo() != b.openOrResumeDemo())
            val a0 = a.sync(); val b0 = b.sync()
            check(a0.state.getJSONObject("buildings").getInt("CASTLE") == 18)
            check(a0.state.getJSONObject("home").getInt("x") != b0.state.getJSONObject("home").getInt("x"))
            a.allianceAction(java.util.UUID.randomUUID().toString(), command("CREATE", 0L, "OPEN"))
            b.allianceAction(java.util.UUID.randomUUID().toString(), command("JOIN", 1L))
            check(b.alliance().getString("membership") == tag)
            val before = a.sync()
            val tile = a.worldTile(511, 521)
            val flag = JSONObject().put("type", "PLANT_FLAG").put("x", 511).put("y", 521).put("landRevision", tile.getLong("landRevision"))
            val quote = a.preview(flag)
            check(quote.getJSONObject("balanceDelta").getLong("wheat") == -1200L)
            check(a.snapshot()!!.revision == before.revision)
            check(!a.execute(flag).getBoolean("replayed"))
            check(b.worldTile(511, 521).getJSONObject("territory").getString("tag") == tag)
            val time = a.sync().serverMs
            a.advancePracticeHours(1)
            check(b.sync().serverMs >= time + 3_600_000L)
        } finally { a.close(); b.close() }
        val restored = BackendDemoClient(ownerJournal, LocalCouncilTransport(targetContext, "A"))
        try {
            check(restored.openOrResumeDemo() == "practice-council-A")
            restored.sync()
            check(restored.alliance().getString("membership") == tag)
            check(restored.worldTile(511, 521).getJSONObject("territory").getString("tag") == tag)
        } finally { restored.close() }
        LanguageManager.setLanguage(targetContext, "en")
        val intent = android.content.Intent(targetContext, SharedAllianceActivity::class.java).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        val activity = startActivitySync(intent)
        try {
            fun waitText(vararg values: String, mode: Boolean = false): android.widget.TextView {
                val until = android.os.SystemClock.elapsedRealtime() + 45_000L
                var seen = ""
                while (android.os.SystemClock.elapsedRealtime() < until) {
                    var found: android.widget.TextView? = null
                    runOnMainSync {
                        val visible = mutableListOf<String>()
                        fun visit(v: android.view.View) {
                            if (!v.isShown) return
                            if (v is android.widget.TextView && v.width > 0 && v.height > 0) {
                                val value = v.text.toString()
                                visible.add(value)
                                if (value in values && (!mode || v.id == R.id.btt_council_mode)) found = v
                            }
                            if (v is android.view.ViewGroup) for (i in 0 until v.childCount) visit(v.getChildAt(i))
                        }
                        visit(activity.window.decorView)
                        seen = visible.joinToString(" | ").take(1800)
                    }
                    found?.let { return it }
                    android.os.SystemClock.sleep(150L)
                }
                error("Offline practice UI missing: ${values.joinToString(" / ")}; visible: $seen")
            }
            waitText("Offline practice world • A", "عالم تدريب دون اتصال • A", mode = true)
            waitText(tag)
            val world = waitText("World", "العالم")
            runOnMainSync { check(world.performClick()) }
            waitText("Shared world", "العالم المشترك")
        } finally { runOnMainSync { activity.finish() } }
    }

    private fun verifySharedAllianceUi(tag: String) {
        LanguageManager.setLanguage(targetContext, "en")
        val intent = android.content.Intent(targetContext, SharedAllianceActivity::class.java).putExtra("externalEmulator", true).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        val activity = startActivitySync(intent)
        try {
            fun waitNode(description: String, finder: (android.view.accessibility.AccessibilityNodeInfo) -> android.view.accessibility.AccessibilityNodeInfo?): android.view.accessibility.AccessibilityNodeInfo {
                val until = android.os.SystemClock.elapsedRealtime() + 45_000L
                while (android.os.SystemClock.elapsedRealtime() < until) {
                    val root = uiAutomation.rootInActiveWindow
                    if (root != null) {
                        val found = finder(root)
                        if (found != null) return found
                    }
                    android.os.SystemClock.sleep(200L)
                }
                error("Shared alliance UI missing: $description")
            }
            fun text(expected: String) = waitNode(expected) { root ->
                val found = root.findAccessibilityNodeInfosByText(expected).firstOrNull { it.text?.toString()?.equals(expected, ignoreCase = true) == true && it.isVisibleToUser }
                found
            }
            fun click(expected: String) {
                val node = text(expected)
                check(node.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)) { "Cannot click $expected" }
            }
            fun editor(node: android.view.accessibility.AccessibilityNodeInfo): android.view.accessibility.AccessibilityNodeInfo? {
                if (node.className?.toString() == "android.widget.EditText" && node.isVisibleToUser) return node
                for (i in 0 until node.childCount) node.getChild(i)?.let { editor(it)?.let { found -> return found } }
                return null
            }
            text("Join an alliance")
            click("Browse directory")
            click("Search tag: All")
            val field = waitNode("tag editor", ::editor)
            val arg = Bundle().apply { putCharSequence(android.view.accessibility.AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, tag) }
            check(field.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_SET_TEXT, arg))
            click("Continue")
            text(tag); click("Inspect alliance")
            click("Join")
            click("Confirm")
            text("Member • Open admission")
            click("Projects")
            text("Alliance level 1/10")
            click("Help")
            text("My eligible works")
            click("Open city works")
            text("Demo city works")
            click("History")
            text("Join")
            click("World")
            // First chamber sync now registers the castle automatically.
            text("Shared world")
            click("Kingdom")
            text("Shared realm")
            click("City works")
            text("Demo city works")
            click("Heritage")
            text("Qanat")
            click("Army")
            text("Forces")
            // Scroll to the first board title only if the compact device viewport hides it.
            fun findScroll(n: android.view.accessibility.AccessibilityNodeInfo): android.view.accessibility.AccessibilityNodeInfo? {
                if(n.isScrollable && n.className?.toString()=="android.widget.ScrollView")return n
                for(i in 0 until n.childCount)n.getChild(i)?.let { findScroll(it)?.let { found->return found } }
                return null
            }
            val root=uiAutomation.rootInActiveWindow
            if(root!=null && root.findAccessibilityNodeInfosByText("Camp ledger").none{it.isVisibleToUser}){
                findScroll(root)?.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
                android.os.SystemClock.sleep(300L)
            }
            text("Camp ledger")
        } finally { runOnMainSync { activity.finish() }; waitForIdleSync() }
    }
}
