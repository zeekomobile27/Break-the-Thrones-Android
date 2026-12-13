package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.LayoutInflater
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.pow
import kotlin.math.roundToLong

/** Installable offline preview using the same rules engine; never uploads its state. */
class OfflineStrategyActivity : AppCompatActivity() {
    private data class Plot(val key: String, val slot: Int, val sprite: Int, val ar: String, val en: String, val resource: String? = null, val icon: Int = 0)
    private val plots = listOf(
        Plot("CASTLE", R.id.plotCastle, R.drawable.city_building_castle, "القلعة", "Castle"),
        Plot("FARM_1", R.id.plotFarmR1, R.drawable.city_building_wheat, "مزرعة القمح", "Wheat Farm", "wheat", R.drawable.ic_resource_wheat),
        Plot("MINE_1", R.id.plotHospitalM1, R.drawable.city_building_iron, "منجم الحديد", "Iron Mine", "iron", R.drawable.ic_resource_iron),
        Plot("GOLD_1", R.id.plotFarmR2, R.drawable.city_building_gold, "منجم الذهب", "Gold Mine", "gold", R.drawable.ic_resource_gold),
        Plot("BARRACKS_1", R.id.plotBarracksL1, R.drawable.city_building_infantry, "ثكنة المشاة", "Infantry Barracks"),
        Plot("BARRACKS_2", R.id.plotBarracksL2, R.drawable.city_building_cavalry, "ثكنة الفرسان", "Cavalry Barracks"),
        Plot("ARCHERY_RANGE", R.id.plotArcheryRange, R.drawable.ic_ui_formation, "ثكنة الرماة • مؤقت", "Archery • draft"),
        Plot("HOSPITAL", R.id.plotHospitalM2, R.drawable.city_building_hospital, "دار الشفاء", "Hospital")
    )
    private lateinit var client: OfflineStrategyClient
    private val worker = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private var snapshot: OfflineStrategyClient.Snapshot? = null
    private var shopPrices: JSONObject? = null
    private var opened = false // accessed only on worker
    private var busy = false
    private var stale = true
    private var nextSync = 0L
    private var foreground = false
    private val seenCompletions = mutableSetOf<String>()
    var activeDialog: AlertDialog? = null
        private set
    val uiReady: Boolean get() = snapshot != null && !busy && !stale && activeDialog == null
    private fun tr(ar: String, en: String) = LanguageManager.tr(ar, en)
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(LanguageManager.localizedContext(newBase))
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!BuildConfig.BTT_OFFLINE_PREVIEW) { finish(); return }
        LanguageManager.init(this)
        client = OfflineStrategyClient(this)
        setContentView(R.layout.activity_offline_strategy)
        SceneViewportController.bind(this)
        EdgeToEdgeImmersive.apply(this)
        // All visible controls not connected to this demo remain inert. Never call MainActivity or GameState.
        listOf(R.id.layoutAvatarClick, R.id.layoutWeeklyQuestsClick,
            R.id.btnNavArena, R.id.layoutTavernClick,
            R.id.btnNavPalace).forEach { id ->
            findViewById<View>(id)?.apply { isEnabled = false; isClickable = false; alpha = .4f }
        }
        listOf(R.id.badgeBag, R.id.badgeCastleRewards, R.id.badgeQuests, R.id.badgeStore,
            R.id.badgeTavern, R.id.badgeWeeklyQuests, R.id.imgFloatingCastleEvent, R.id.pbPlayerHP).forEach { id ->
            findViewById<View>(id)?.visibility = View.INVISIBLE
        }
        findViewById<TextView>(R.id.tvVipTimerUI).text = "—"
        findViewById<TextView>(R.id.tvWeeklyTimerUI).text = "—"
        findViewById<TextView>(R.id.tvNavCityText).text = tr("مزامنة", "Sync")
        for (p in plots) {
            val slot = findViewById<FrameLayout>(p.slot)
            val v = LayoutInflater.from(this).inflate(R.layout.item_map_building, slot, false)
            slot.addView(v)
            val img = v.findViewById<ImageView>(R.id.imgBuilding)
            img.setImageResource(p.sprite); img.tag = p.sprite
            img.contentDescription = tr(p.ar, p.en)
            img.setOnClickListener { openPlot(p) }
            v.findViewById<CityBuildingNameplateView>(R.id.tvCityBuildingName).apply {
                bind(tr(p.ar, p.en), null); setOnClickListener { openPlot(p) }
            }
            v.findViewById<View>(R.id.layoutUpgradeProgress).setOnClickListener { openPlot(p) }
            v.findViewById<ImageView>(R.id.imgCollect).apply {
                visibility = View.GONE
                if (p.resource != null) { setImageResource(p.icon); setOnClickListener { if (uiReady) quote(action("COLLECT"), tr("جمع جميع الموارد", "Collect all resources")) } }
            }
        }
        findViewById<View>(R.id.btnSettings).setOnClickListener {
            if (uiReady) choices(tr("لغة المعاينة", "Preview language"), listOf("العربية" to { LanguageManager.setLanguage(this, "ar"); recreate() }, "English" to { LanguageManager.setLanguage(this, "en"); recreate() }))
        }
        findViewById<TextView>(R.id.btnRoyalCamp).apply { text = tr("المعسكر", "Camp"); setOnClickListener { if (uiReady) showCamp() } }
        findViewById<TextView>(R.id.btnStrategyAlliance).apply { text = tr("التحالف • لاحقًا", "Alliance • later"); isEnabled = false; alpha = .5f }
        findViewById<TextView>(R.id.btnStrategyEvents).apply { text = tr("الإمدادات", "Supply"); setOnClickListener { if (uiReady) quote(action("CLAIM_SUPPLY"),tr("استلام الإمدادات المجانية", "Claim free supplies")) } }
        findViewById<TextView>(R.id.strategyBanner).text = tr("معاينة محلية • لا بيانات إنتاج", "Offline preview • no production data")
        findViewById<View>(R.id.layoutVipClick).setOnClickListener { if (uiReady) showVip() }
        findViewById<View>(R.id.btnNavHeroes).setOnClickListener { if (uiReady) showHeroes() }
        findViewById<View>(R.id.layoutWeaponsClick).setOnClickListener { if (uiReady) showWeapons() }
        findViewById<View>(R.id.layoutFormationClick).setOnClickListener { if (uiReady) showCamp() }
        findViewById<View>(R.id.btnNavQuests).setOnClickListener { if (uiReady) showResearch() }
        findViewById<View>(R.id.btnNavCity).setOnClickListener { refresh() }
        findViewById<View>(R.id.btnNavStore).setOnClickListener { if (uiReady) choices(tr("المتجر التجريبي", "Demo shop"),listOf(tr("الزينات", "Skins") to { showSkins() },tr("الأدوات بالذهب", "Tools for gold") to { showGoldShop() })) }
        findViewById<View>(R.id.btnNavBag).setOnClickListener { if (uiReady) showInventory() }
        findViewById<View>(R.id.layoutCastleRewardsClick).setOnClickListener { if (uiReady) showMilestones() }
        for (id in listOf(R.id.tvTotalWheat, R.id.tvTotalIron, R.id.tvTotalGold, R.id.tvMainTotalPower, R.id.tvPlayerLevel)) {
            findViewById<TextView>(id).apply { text = "—"; SceneViewportController.fitText(this) }
        }
        findViewById<View>(R.id.imgImperialGate).visibility = View.INVISIBLE
        findViewById<View>(R.id.sceneViewport).visibility = View.VISIBLE
        refresh()
    }
    override fun onResume() { super.onResume(); foreground = true; handler.removeCallbacks(tick); handler.post(tick) }
    override fun onPause() { foreground = false; handler.removeCallbacks(tick); super.onPause() }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) EdgeToEdgeImmersive.apply(this) }
    override fun onDestroy() { handler.removeCallbacksAndMessages(null); activeDialog?.dismiss(); worker.shutdown(); if (::client.isInitialized) client.close(); super.onDestroy() }
    private val tick = object : Runnable {
        override fun run() {
            renderTimers()
            if (foreground && !busy && !stale && activeDialog == null && (SystemClock.elapsedRealtime() >= nextSync || jobs().any { snapshot?.remainingMs(it.getLong("endsAtMs")) == 0L } || (snapshot?.derived?.optBoolean("vipActive") == true && snapshot?.remainingMs(snapshot!!.state.getJSONObject("vip").getLong("activeUntilMs")) == 0L))) refresh()
            if (foreground) handler.postDelayed(this, 1000L)
        }
    }
    private fun status() {
        findViewById<TextView>(R.id.tvMainTotalPower).text = when {
            busy -> tr("تحديث…", "Updating…")
            stale -> tr("تعذر تحميل المعاينة", "Preview unavailable")
            else -> snapshot?.derived?.optLong("power")?.toString() ?: "—"
        }
    }
    private fun <T> work(block: () -> T, done: (T) -> Unit) {
        if (busy || isFinishing || isDestroyed) return
        busy = true; status()
        worker.execute {
            val result = runCatching(block)
            handler.post {
                if (!isFinishing && !isDestroyed) {
                    busy = false
                    result.fold(onSuccess = { nextSync = SystemClock.elapsedRealtime() + 15000L; done(it) }, onFailure = {
                        stale = it !is OfflineStrategyClient.ApiError || it.status == "ABORTED"
                        Toast.makeText(this, tr("تعذر تنفيذ العملية؛ اضغط تحديث للمحاولة: ", "Action failed; tap Refresh to retry: ") + (it.message ?: "UNKNOWN"), Toast.LENGTH_LONG).show()
                    })
                    status()
                }
            }
        }
    }
    private fun refresh() {
        if (activeDialog != null) return
        work({
            if (!opened) { client.openLocalProfile(); opened = true }
            if (shopPrices == null) shopPrices = client.catalog().getJSONObject("goldShop")
            if (client.hasPending()) client.retryPending()
            client.sync()
        }) { accept(it) }
    }
    private fun accept(state: OfflineStrategyClient.Snapshot) {
        val first = snapshot == null
        snapshot = state; stale = false
        val s = state.state
        val log = s.getJSONArray("completionLog")
        for (i in 0 until log.length()) {
            val c = log.getJSONObject(i)
            if (seenCompletions.add(c.getString("id")) && !first) {
                val name = plots.firstOrNull { it.key == c.getString("target") }?.let { tr(it.ar,it.en) } ?: c.getString("target")
                Toast.makeText(this, if(c.getString("kind") == "BUILD") tr("تم تطوير $name", "$name upgraded") else tr("اكتملت العملية: $name", "Completed: $name"), Toast.LENGTH_SHORT).show()
            }
        }
        val res = s.getJSONObject("resources")
        findViewById<TextView>(R.id.tvTotalWheat).text = res.getLong("wheat").toString()
        findViewById<TextView>(R.id.tvTotalIron).text = res.getLong("iron").toString()
        findViewById<TextView>(R.id.tvTotalGold).text = res.getLong("gold").toString()
        val commander = s.getJSONObject("commander"); val level = commander.getInt("level")
        findViewById<TextView>(R.id.tvPlayerLevel).text = tr("مستوى $level", "Lv. $level")
        val required = (100 * level.toDouble().pow(1.45)).roundToLong().coerceAtLeast(1L)
        findViewById<ProgressBar>(R.id.pbPlayerMP).progress = if (level >= 100) 100 else (100 * commander.getLong("xp") / required).toInt().coerceIn(0, 100)
        val building = s.getJSONObject("buildings"); val pending = s.getJSONObject("production").getJSONObject("pending")
        for (p in plots) {
            val v = findViewById<View>(p.slot)
            v.findViewById<CityBuildingNameplateView>(R.id.tvCityBuildingName).bind(tr(p.ar, p.en), building.getInt(p.key))
            if (p.key == "CASTLE") {
                val sprite = CastleSkin.values().firstOrNull { it.name == s.getString("activeSkin") }?.sprite ?: p.sprite
                v.findViewById<ImageView>(R.id.imgBuilding).apply { if (tag != sprite) { setImageResource(sprite); tag = sprite; requestLayout() } }
            }
            v.findViewById<View>(R.id.imgCollect).visibility = if (p.resource != null && pending.getLong(p.resource) > 0L) View.VISIBLE else View.GONE
        }
        renderTimers(); status()
    }
    private fun jobs(): List<JSONObject> {
        val list = snapshot?.state?.getJSONArray("jobs") ?: return emptyList()
        return (0 until list.length()).map { list.getJSONObject(it) }
    }
    private fun jobFor(p: Plot): JSONObject? = jobs().firstOrNull { j ->
        val kind = j.getString("kind"); val target = j.getString("target")
        (kind == "BUILD" && target == p.key) || (kind == "HEAL" && p.key == "HOSPITAL") ||
            (kind in setOf("TRAIN", "PROMOTE") && ((p.key == "BARRACKS_1" && target.startsWith("INFANTRY:")) || (p.key == "ARCHERY_RANGE" && target.startsWith("ARCHER:")) || (p.key == "BARRACKS_2" && target.startsWith("CAVALRY:"))))
    }
    private fun timer(ms: Long): String { val sec = (ms + 999) / 1000; return String.format(Locale.US, "%02d:%02d:%02d", sec / 3600, sec / 60 % 60, sec % 60) }
    private fun renderTimers() {
        val s = snapshot ?: return
        val vip = s.state.getJSONObject("vip")
        findViewById<TextView>(R.id.tvVipTimerUI).text = timer(s.remainingMs(vip.getLong("activeUntilMs")))
        for (p in plots) {
            val v = findViewById<View>(p.slot); val job = jobFor(p)
            val panel = v.findViewById<View>(R.id.layoutUpgradeProgress)
            panel.visibility = if (job == null) View.GONE else View.VISIBLE
            if (job != null) {
                val end = job.getLong("endsAtMs"); val start = job.getLong("startsAtMs"); val left = s.remainingMs(end)
                v.findViewById<TextView>(R.id.tvUpgradeTimer).text = if (left == 0L) tr("مزامنة", "Sync") else timer(left)
                v.findViewById<ProgressBar>(R.id.pbUpgrade).progress = (100 - left * 100 / (end - start).coerceAtLeast(1L)).toInt().coerceIn(0, 100)
            }
        }
    }
    private fun action(type: String, vararg fields: Pair<String, Any>) = JSONObject().put("type", type).apply { fields.forEach { put(it.first, it.second) } }
    private fun dialog(builder: AlertDialog.Builder) {
        if (!foreground || isFinishing || isDestroyed) return
        val d = builder.create(); activeDialog = d
        d.setOnDismissListener { if (activeDialog === d) activeDialog = null }
        d.show()
    }
    private fun choices(title: String, entries: List<Pair<String, () -> Unit>>) {
        dialog(AlertDialog.Builder(this).setTitle(title).setItems(entries.map { it.first }.toTypedArray()) { _, i -> entries[i].second() }.setNegativeButton(tr("إغلاق", "Close"), null))
    }
    private fun quote(a: JSONObject, title: String) {
        if (busy || stale) return
        work({ client.preview(a) }) { q ->
            val delta = q.getJSONObject("balanceDelta")
            val lines = listOf("wheat" to tr("قمح", "Wheat"), "iron" to tr("حديد", "Iron"), "gold" to tr("ذهب", "Gold")).map { (k, label) ->
                val n = delta.getLong(k); "$label: ${if (n > 0) "+" else ""}$n"
            }.toMutableList()
            q.optJSONObject("itemDelta")?.let { changes -> for(k in changes.keys()) lines.add("$k: ${changes.getLong(k)}") }
            q.optJSONObject("projected")?.optJSONObject("camp")?.let { lines.add(tr("سعة المعسكر المتاحة: ", "Free camp capacity: ") + it.getLong("free")) }
            q.optJSONObject("job")?.let { lines.add(tr("المدة: ", "Duration: ") + timer(it.getLong("endsAtMs") - it.getLong("startsAtMs"))) }
            lines.add(tr("معاينة محلية. النتيجة النهائية بعد التأكيد.", "Offline preview. Final state after confirmation."))
            dialog(AlertDialog.Builder(this).setTitle(title).setMessage(lines.joinToString("\n"))
                .setNegativeButton(tr("إلغاء", "Cancel"), null).setPositiveButton(tr("تأكيد", "Confirm")) { _, _ ->
                    work({ client.execute(a); requireNotNull(client.snapshot()) }) { accept(it) }
                })
        }
    }
    private fun openPlot(p: Plot) {
        if (!uiReady) return
        val s = requireNotNull(snapshot).state
        val level = s.getJSONObject("buildings").getInt(p.key)
        val upgrade = tr("تطوير المبنى", "Upgrade building")
        // Primary castle tap exposes the server quote directly.
        if (p.key == "CASTLE" && jobFor(p) == null) { quote(action("UPGRADE_BUILDING", "building" to p.key), upgrade); return }
        val entries = mutableListOf<Pair<String, () -> Unit>>()
        val running = jobFor(p)
        if (running != null) { entries.add(tr("تسريع العملية", "Speed up job") to { speedups(running) }); entries.add(tr("إلغاء العملية • استرجاع نصف الموارد", "Cancel • half resource refund") to { quote(action("CANCEL_JOB", "jobId" to running.getString("id")), tr("إلغاء العملية", "Cancel job")) }) }
        else entries.add(upgrade to { quote(action("UPGRADE_BUILDING", "building" to p.key), upgrade) })
        if (p.resource != null) entries.add(tr("جمع جميع الموارد", "Collect all resources") to { quote(action("COLLECT"), tr("جمع جميع الموارد", "Collect all resources")) })
        if (p.key in setOf("BARRACKS_1", "BARRACKS_2", "ARCHERY_RANGE")) entries.add(tr("تدريب", "Train") to { train(p) })
        if (p.key == "HOSPITAL") entries.add(tr("علاج", "Heal") to { heal() })
        choices("${tr(p.ar,p.en)} • $level", entries)
    }
    private fun troopName(t: String): String = when(t) { "INFANTRY" -> tr("مشاة", "Infantry"); "CAVALRY" -> tr("فرسان", "Cavalry"); "ARCHER" -> tr("رماة", "Archers"); else -> tr("حصار", "Siege") }
    private fun train(p: Plot) {
        val types = when(p.key) { "BARRACKS_1" -> listOf("INFANTRY"); "ARCHERY_RANGE" -> listOf("ARCHER"); else -> listOf("CAVALRY") }
        choices(tr("نوع الوحدة", "Unit type"), types.map { t -> troopName(t) to {
            val maxTier = 1 + (requireNotNull(snapshot).state.getJSONObject("buildings").getInt(p.key)-1)/3
            choices(tr("الدرجة", "Tier"), (1..maxTier).map { tier -> "T$tier" to { quantity("TRAIN", t, tier, 10000) } })
        } })
    }
    private fun quantity(type: String, troop: String, tier: Int, max: Int) {
        val edit = EditText(this).apply { inputType = android.text.InputType.TYPE_CLASS_NUMBER; setText("1"); hint = "1–$max" }
        val title = "${when(type) { "TRAIN" -> tr("تدريب", "Train"); "PROMOTE" -> tr("ترقية القوات", "Promote"); else -> tr("علاج", "Heal") }} ${troopName(troop)} T$tier"
        dialog(AlertDialog.Builder(this).setTitle(title).setView(edit).setNegativeButton(tr("إلغاء", "Cancel"), null).setPositiveButton(tr("معاينة", "Preview")) { _, _ ->
            val count = edit.text.toString().toIntOrNull()
            if (count != null && count in 1..max) quote(action(type, "troop" to troop, "tier" to tier, "amount" to count), title)
            else Toast.makeText(this, tr("عدد غير صالح", "Invalid amount"), Toast.LENGTH_SHORT).show()
        })
    }
    private fun heal() {
        val troops = requireNotNull(snapshot).state.getJSONObject("troops")
        val entries = troops.keys().asSequence().mapNotNull { key ->
            val n = troops.getJSONObject(key).getInt("wounded"); val t = key.substringBefore(':'); val tier = key.substringAfter(':').toIntOrNull() ?: return@mapNotNull null
            if (n > 0) ("${troopName(t)} T$tier • $n" to { quantity("HEAL", t, tier, minOf(n,10000)) }) else null
        }.toList()
        if (entries.isEmpty()) dialog(AlertDialog.Builder(this).setMessage(tr("لا توجد وحدات مصابة مسجلة", "No wounded units recorded")).setPositiveButton(tr("إغلاق", "Close"), null))
        else choices(tr("دار الشفاء", "Hospital"), entries)
    }
    private fun showGoldShop() {
        val prices=shopPrices ?: return
        choices(tr("أدوات بالذهب الافتراضي", "Tools for virtual gold"),prices.keys().asSequence().sorted().map { k -> "$k • ${prices.getLong(k)} ${tr("ذهب", "gold")}" to { quote(action("BUY_ITEM","item" to k,"amount" to 1),k) } }.toList())
    }
    private fun showSkins() {
        val s = requireNotNull(snapshot).state; val owned = s.getJSONArray("skins")
        val keys = (0 until owned.length()).map { owned.getString(it) }.toSet()
        choices(tr("الزينات", "Skins"), CastleSkin.values().map { skin ->
            val has = skin.name in keys; val title = tr(skin.titleAr, skin.titleEn)
            (title + if (has) tr(" • مملوكة", " • Owned") else " • ${skin.price}") to {
                quote(action(if (has) "EQUIP_SKIN" else "BUY_SKIN", "skin" to skin.name), title)
            }
        })
    }
    private fun showInventory() {
        val inv = requireNotNull(snapshot).state.getJSONObject("inventory")
        val labels = inv.keys().asSequence().sorted().map { "$it × ${inv.getInt(it)}" }.toList()
        dialog(AlertDialog.Builder(this).setTitle(tr("المخزون المؤكد", "Confirmed inventory")).setMessage(labels.joinToString("\n")).setPositiveButton(tr("إغلاق", "Close"), null))
    }
    private fun speedups(job: JSONObject) {
        val inv = requireNotNull(snapshot).state.getJSONObject("inventory")
        val entries = inv.keys().asSequence().filter { it.startsWith("SPEED_") && inv.getInt(it) > 0 }.sorted().map { key ->
            "$key × ${inv.getInt(key)}" to { quote(action("SPEEDUP", "jobId" to job.getString("id"), "item" to key), tr("تسريع العملية", "Speed up job")) }
        }.toList()
        if (entries.isEmpty()) dialog(AlertDialog.Builder(this).setMessage(tr("لا توجد تسريعات مملوكة", "No owned speedups")).setPositiveButton(tr("إغلاق", "Close"), null))
        else choices(tr("التسريعات", "Speedups"), entries)
    }
    private fun showCamp() {
        val snap = requireNotNull(snapshot); val s = snap.state; val camp = snap.derived.getJSONObject("camp")
        val level = s.getJSONObject("buildings").getInt("ROYAL_CAMP")
        val entries = mutableListOf<Pair<String, () -> Unit>>()
        val j = jobs().firstOrNull { it.getString("target") == "ROYAL_CAMP" }
        entries.add(if (j == null) tr("ترقية المعسكر", "Upgrade camp") to { quote(action("UPGRADE_BUILDING", "building" to "ROYAL_CAMP"),tr("ترقية المعسكر", "Upgrade camp")) } else tr("تسريع المعسكر", "Speed up camp") to { speedups(j) })
        val ts = s.getJSONObject("troops")
        for (k in ts.keys().asSequence().sorted()) {
            val unit = ts.getJSONObject(k); val t = k.substringBefore(':'); val tier = k.substringAfter(':').toInt(); val n = unit.getInt("available")
            if(n>0 || unit.getInt("wounded")>0) entries.add("${troopName(t)} T$tier • $n / ${unit.getInt("wounded")}" to {
                if (n>0 && tier<10 && t!="SIEGE") quantity("PROMOTE",t,tier,minOf(n,10000))
                else Toast.makeText(this,tr("لا توجد ترقية متاحة", "No promotion available"),Toast.LENGTH_SHORT).show()
            })
        }
        choices(tr("المعسكر", "Camp")+" $level\n${camp.getLong("occupied")} + ${camp.getLong("reserved")} / ${camp.getLong("capacity")}",entries)
    }
    private fun showVip() {
        val s=requireNotNull(snapshot); val inv=s.state.getJSONObject("inventory"); val entries=mutableListOf<Pair<String,()->Unit>>()
        for(k in inv.keys().asSequence().filter { (it.startsWith("VIP_") || it.startsWith("SHIELD_")) && inv.getInt(it)>0 }.sorted()) entries.add("$k × ${inv.getInt(k)}" to { quote(action(if(k.startsWith("VIP_")) "VIP_ACTIVATE" else "SHIELD", "item" to k), k) })
        entries.add(tr("الإمدادات المجانية", "Free supplies") to { quote(action("CLAIM_SUPPLY"),tr("استلام", "Claim")) })
        choices("VIP ${s.derived.getInt("vipLevel")} • ${timer(s.remainingMs(s.state.getJSONObject("vip").getLong("activeUntilMs")))}", entries)
    }
    private fun showHeroes() {
        val namesAr=listOf("صقر البيداء","ضرغام الليل","غضب الجبال","رعد الصحراء","سيف العاصفة","كاسر الأمواج","أميرة الحرب","ساحرة المجد","ملحمي • تجريبي","خرافي • تجريبي")
        val namesEn=listOf("Desert Falcon","Night Lion","Mountain Wrath","Desert Thunder","Storm Sword","Wave Breaker","War Princess","Glory Witch","Epic • draft","Mythic • draft")
        val snap=requireNotNull(snapshot);val heroes=snap.state.getJSONObject("heroes")
        choices(tr("الأبطال", "Heroes"),(1..10).map { id -> val h=heroes.getJSONObject(id.toString());val name=tr(namesAr[id-1],namesEn[id-1]); "$name • Lv ${h.getInt("level")} • ★${h.getInt("stars")}" to {
            val stats=snap.derived.getJSONObject("heroStats").optJSONObject(id.toString());val actions=if(!h.getBoolean("unlocked")) listOf("RECRUIT_HERO") else listOf("HERO_XP","UPGRADE_HERO","STAR_HERO","HERO_SKILL","EQUIP_HERO")
            val title=name+"\n${tr("الشظايا", "Shards")}: ${h.getInt("shards")}"+(stats?.let { "\nHP ${it.getInt("health")} • ATK ${it.getInt("attack")} • DEF ${it.getInt("defense")}\n${it.getString("specialty")}" }?:"")
            val labels=mapOf("RECRUIT_HERO" to tr("تجنيد", "Recruit"),"HERO_XP" to tr("كتاب خبرة", "XP book"),"UPGRADE_HERO" to tr("ترقية المستوى", "Upgrade"),"STAR_HERO" to tr("ترقية النجوم", "Star upgrade"),"HERO_SKILL" to tr("ترقية المهارة", "Skill upgrade"),"EQUIP_HERO" to tr("تجهيز", "Equip"))
            choices(title,actions.map { a -> requireNotNull(labels[a]) to { quote(action(a,"hero" to id),requireNotNull(labels[a])) } })
        } })
    }
    private fun showWeapons() {
        val names=listOf(tr("سيف اللهب الملعون","Cursed Flame Sword"),tr("فأس الجليد","Ice Axe"),tr("درع الجبابرة","Titan Shield"),tr("رمح التنين","Dragon Spear"));val weapons=requireNotNull(snapshot).state.getJSONObject("weapons")
        choices(tr("المعدات", "Equipment"),(1..4).map { id -> val w=weapons.getJSONObject(id.toString()); val name=names[id-1]; "$name • Lv ${w.getInt("level")}" to {
            val actions=if(w.getBoolean("owned")) listOf("UPGRADE_WEAPON" to tr("تطوير", "Upgrade"),"REFINE_WEAPON" to tr("صقل", "Refine"),"EQUIP_WEAPON" to tr("تجهيز", "Equip")) else listOf("CRAFT_WEAPON" to tr("تصنيع", "Craft"))
            choices(name,actions.map { (a,label) -> label to { quote(action(a,"weapon" to id),label) } })
        } } + listOf(tr("نزع السلاح", "Unequip weapon") to { quote(action("EQUIP_WEAPON","weapon" to 0),tr("نزع السلاح", "Unequip weapon")) }))
    }
    private fun showResearch() {
        val s=requireNotNull(snapshot).state
        choices(tr("الأبحاث ومهارات القائد", "Research & commander skills"),listOf("ECONOMY","CONSTRUCTION","TRAINING").flatMap { b -> listOf(
            "${tr("بحث", "Research")} $b • ${s.getJSONObject("research").getInt(b)}" to { quote(action("RESEARCH","branch" to b), b) },
            "${tr("مهارة", "Skill")} $b" to { quote(action("COMMANDER_SKILL","branch" to b),b) }) })
    }
    private fun showMilestones() {
        choices(tr("مكافآت القلعة", "Castle milestones"), listOf(2,5,10,15,20,25,30).map { level ->
            tr("مستوى $level", "Level $level") to { quote(action("CLAIM_MILESTONE", "milestone" to "CASTLE_$level"), tr("استلام المكافأة", "Claim reward")) }
        })
    }
}
