package com.zeekoltd.breakthethrones

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.Gravity
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.EditText
import android.widget.ArrayAdapter
import android.widget.Spinner
import android.widget.AdapterView
import android.text.TextWatcher
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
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
open class CitySceneActivity : AppCompatActivity() {
    protected open val useConnectedCity: Boolean get() = true
    private data class Plot(val key: String, val slot: Int, val sprite: Int, val ar: String, val en: String, val resource: String? = null, val icon: Int = 0)
    private val plots = listOf(
        Plot("CASTLE", R.id.plotCastle, R.drawable.city_building_castle, "القلعة", "Castle"),
        Plot("FARM_1", R.id.plotFarmR1, R.drawable.city_building_wheat, "مزرعة القمح", "Wheat Farm", "wheat", R.drawable.ic_resource_wheat),
        Plot("MINE_1", R.id.plotHospitalM1, R.drawable.city_building_iron, "منجم الحديد", "Iron Mine", "iron", R.drawable.ic_resource_iron),
        Plot("GOLD_1", R.id.plotFarmR2, R.drawable.city_building_gold, "منجم الذهب", "Gold Mine", "gold", R.drawable.ic_resource_gold),
        Plot("BARRACKS_1", R.id.plotBarracksL1, R.drawable.city_building_infantry, "ثكنة المشاة", "Infantry Barracks"),
        Plot("BARRACKS_2", R.id.plotBarracksL2, R.drawable.city_building_cavalry, "ثكنة الفرسان", "Cavalry Barracks"),
        Plot("ARCHERY_RANGE", R.id.plotArcheryRange, R.drawable.city_building_archery, "ثكنة الرماة", "Archery Barracks"),
        Plot("HOSPITAL", R.id.plotHospitalM2, R.drawable.city_building_hospital, "دار الشفاء", "Hospital")
    )
    private lateinit var client: StrategyGateway
    private var cityRoute: PreviewCityRoute? = null
    private var reminderSession = ""
    private val reminderControls = OperationReminderControls(this) { reconcileReminder() }
    private fun reconcileReminder() {
        val confirmed = snapshot ?: return
        if (!foreground && !busy && !stale && !cityRequestPending)
            OperationReminderManager.reconcile(this, reminderSession, cityRoute, confirmed)
    }
    private val worker = Executors.newSingleThreadExecutor()
    private val handler = Handler(Looper.getMainLooper())
    private var snapshot: StrategySnapshot? = null
    private var shopPrices: JSONObject? = null
    private var commerceCatalog: JSONObject? = null
    private var catalogLoading = false
    private var catalogFailed = false
    private var opened = false // accessed only on worker
    private var sessionAttached=false
    private val frameProbe by lazy { LiveFrameProbe("city_frames") }
    private var busy = false
    private var stale = true
    private var nextSync = 0L
    private val ownerObserver = Any()
    private var cityBackgroundSync=false
    private var cityViewsReady=false
    private var cityViewRevision=-1L
    private var cityViewRetryAt=0L
    private var cityDetailDirty=true
    private fun connectCityViews(){
        if(!BuildConfig.BTT_LIVE_SERVER)return
        val uid=startupUid ?: return
        cityViewsReady=false;cityViewRetryAt=0L
        LiveOwnerView.observe(this,uid,ownerObserver,{pulse->
            if(pulse.revision!=null)cityViewRevision=maxOf(cityViewRevision,pulse.revision)
            if(pulse.mailChanged)cityDetailDirty=true
            if(pulse.profileChanged){profileDirty=true;lastProfileAttempt=-1L}
            consumeCityViews()
        },{ready->cityViewsReady=ready; if(ready)consumeCityViews()})
    }
    private fun consumeCityViews(){
        if(!BuildConfig.BTT_LIVE_SERVER||!foreground||!sessionAttached||!cityViewsReady||busy||stale||cityRequestPending||isFinishing||isDestroyed)return
        val current=snapshot?:return
        val elapsed=SystemClock.elapsedRealtime()
        if(cityViewRevision>current.revision&&elapsed>=cityViewRetryAt){
            cityViewRetryAt=elapsed+2_500L
            // A confirmed revision is a notification, never an economic snapshot.
            cityBackgroundSync=true
            work({client.sync()},failure={cityBackgroundSync=false}){cityBackgroundSync=false;accept(it);refreshRetainedWindow()}
        }
    }
    private var cityAgenda:CityAgendaSnapshot?=null
    private var cityMailDigest: CityMailDigest? = null
    private var lastMailAttempt = -1L // Worker only; never driven by the countdown.
    private data class CityRefresh(val snapshot: StrategySnapshot, val mailAttempted: Boolean, val mail: CityMailDigest?, val account: JSONObject? = null)
    private var liveProfile: JSONObject? = null
    private var profileDirty = true
    private var profileScreenOpen = false
    private var liveDetailsRunning = false
    private val liveDetailsWorker = Executors.newSingleThreadExecutor()
    private var liveDetailsTransport: LiveCallableTransport? = null // read-only worker
    private var lastProfileAttempt = -1L
    // Optional reads never hold the city loading gate or change economic state.
    private fun loadLiveDetails() {
        if (!BuildConfig.BTT_LIVE_SERVER || !foreground || profileScreenOpen || activeDialog != null || busy || stale || cityRequestPending || liveDetailsRunning || isFinishing || isDestroyed) return
        val confirmed = snapshot ?: return
        val elapsed = SystemClock.elapsedRealtime()
        val account = profileDirty && !LiveReadPolicy.fresh(lastProfileAttempt, elapsed, 30_000L)
        val mail = !account && (!cityViewsReady || cityDetailDirty || cityMailDigest==null) && !LiveReadPolicy.fresh(lastMailAttempt,elapsed,if(cityViewsReady)3_000L else 60_000L)
        if (!account && !mail) return
        liveDetailsRunning = true
        if (account) lastProfileAttempt = elapsed else {lastMailAttempt = elapsed;cityDetailDirty=false}
        liveDetailsWorker.execute {
            val result = runCatching {
                // These two independently authenticated, read-only views never take
                // the mutation journal's lock or delay the player's command queue.
                val transport=liveDetailsTransport ?: LiveCallableTransport(applicationContext).also{ it.open();liveDetailsTransport=it }
                if (account) transport.call("getLiveProfile",JSONObject()).getJSONObject("profile")
                else transport.call("getRoyalDispatches",JSONObject().put("summary",true))
            }
            handler.post {
                liveDetailsRunning = false
                if (!isFinishing && !isDestroyed && foreground && !profileScreenOpen && !stale && !cityRequestPending &&
                    LiveSession.auth(this).currentUser?.uid==startupUid &&
                    snapshot?.revision == confirmed.revision && mailRealm(snapshot ?: confirmed) == mailRealm(confirmed)) {
                    result.getOrNull()?.let { raw ->
                        if (account) {
                            liveProfile = raw; profileDirty = false
                            LiveProfileArt.bind(findViewById<ImageView>(R.id.imgMainPlayerAvatar), raw)
                            val realm=mailRealm(confirmed).orEmpty().substringAfterLast('-')
                            findViewById<TextView>(R.id.strategyBanner).apply {
                                text=tr("المملكة $realm","Kingdom $realm")+" • "+raw.optString("displayName")+" • "+tr("العمليات","Operations")+" "+(cityAgenda?.rows?.size ?: 0)
                                SceneViewportController.fitText(this)
                            }
                        } else {
                            cityMailDigest = runCatching {
                                CityMailDigest.parse(raw.keys().asSequence().associateWith { raw.get(it) }, requireNotNull(mailRealm(confirmed)), confirmed.revision, confirmed.serverMs, SystemClock.elapsedRealtime())
                            }.getOrNull()
                            renderMailIndicator()
                        }
                    }
                }
            }
        }
    }
    private fun mailRealm(s: StrategySnapshot): String? =
        s.state.optJSONObject("kingdom")?.optString("id")?.takeIf { it.isNotEmpty() }
            ?: s.state.optJSONObject("home")?.optString("realm")?.takeIf { it.isNotEmpty() }
    private fun visibleMail(): CityMailDigest? {
        val s = snapshot ?: return null
        if (stale || cityRequestPending || cityRoute == null) return null
        return cityMailDigest?.takeIf { it.validFor(mailRealm(s), s.revision, SystemClock.elapsedRealtime()) }
    }
    private fun renderMailIndicator() {
        val digest = visibleMail()
        val rewards = (snapshot?.derived?.optJSONObject("courtRewards")?.optInt("count") ?: 0) > 0
        val visible = !stale && !cityRequestPending && (rewards || (digest?.unread ?: 0) > 0)
        findViewById<View>(R.id.badgeTavern)?.visibility = if (visible) View.VISIBLE else View.INVISIBLE
        findViewById<View>(R.id.layoutTavernClick)?.contentDescription = when {
            digest != null -> tr("البريد • غير مقروء: ", "Mail • unread: ") + digest.unread
            else -> tr("البريد", "Mail")
        }
    }
    private val developmentDraft=CityDevelopmentDraft()
    private val caravanPlanDraft=CaravanPlanDraft()
    private var agendaDialog:android.app.Dialog?=null
    private var agendaFilter=0
    private val agendaTimers=mutableListOf<Pair<TextView,Long>>()
    private var lastAgendaSync=-1L
    private var pausedAt=-1L
    private var resumeSync=false
    private var foreground = false
    private var worldDialog:android.app.Dialog? = null
    private var worldCamera:WorldCameraPose? = null
    private var selectedCaravanId:String? = null
    private var focusedLandmarkId:String? = null
    private var lastWorldDeadlineSync=0L
    private fun activeCaravans():List<JSONObject>{
        val state=snapshot?.state ?: return emptyList()
        val extra=state.optJSONArray("extraExpeditions")
        return (listOfNotNull(state.optJSONObject("expedition"))+(0 until (extra?.length() ?: 0)).mapNotNull{extra?.optJSONObject(it)}).distinctBy{it.optString("id")}
    }
    private fun caravanLimit()=snapshot?.derived?.optJSONObject("caravanFleet")?.optInt("capacity",1) ?: 1
    private var worldResourceFilter:String? = null
    private var worldAmbient=true
    private var worldProvinceBorders=false
    private var worldAtlas:WorldSiteIndex? = null
    private var worldAtlasKey:String? = null // built on worker, read on main after completion
    private data class LiveWindow(val dialog:android.app.Dialog,val label:TextView,val deadline:Long,val reopen:()->Unit,val formatter:((Long)->String)?=null)
    private var liveWindow:LiveWindow?=null
    private data class OperationMeter(val job:JSONObject,val text:TextView,val bar:ProgressBar)
    private var operationsDialog:android.app.Dialog?=null
    private val operationMeters=mutableListOf<OperationMeter>()
    private var operationFilter=0
    private val seenCompletions = mutableSetOf<String>()
    var activeDialog: android.app.Dialog? = null
        private set
    private var cityRequestPending = false
    private var startupUid: String? = null
    private var startupStarted = 0L
    private var transitioning = false
    private val livePreviewEpoch = java.util.concurrent.atomic.AtomicLong()
    private fun loadingVisible() = BuildConfig.BTT_LIVE_SERVER && findViewById<View>(R.id.startupLoadingOverlay).visibility == View.VISIBLE
    private fun startupStage(message: String) {
        if (!loadingVisible() || isFinishing || isDestroyed) return
        findViewById<TextView>(R.id.tvStartupLoadingMessage).text = message
    }
    private fun showLoading(message: String) {
        if (!BuildConfig.BTT_LIVE_SERVER) return
        findViewById<View>(R.id.startupLoadingOverlay).apply { visibility = View.VISIBLE; bringToFront(); requestFocus() }
        findViewById<View>(R.id.sceneViewport).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        findViewById<TextView>(R.id.tvStartupLoadingTitle).text = tr("يرجى الانتظار", "Please wait")
        startupStage(message)
        findViewById<View>(R.id.startupLoadingProgress).visibility = View.VISIBLE
        findViewById<View>(R.id.startupRetry).visibility = View.GONE
        findViewById<View>(R.id.startupChangeAccount).visibility = View.GONE
    }
    private fun startupFailure() {
        if (!loadingVisible()) return
        findViewById<View>(R.id.startupLoadingProgress).visibility = View.GONE
        startupStage(if (cityRequestPending) tr("توجد عملية محفوظة. تحقق من إيصال الخادم قبل المتابعة.", "A saved operation needs server receipt verification.") else tr("تعذر تحديث بيانات اللعبة. تحقق من الاتصال وأعد المحاولة.", "Could not update game data. Check your connection and retry."))
        findViewById<TextView>(R.id.startupRetry).apply {
            visibility = View.VISIBLE
            text = if (cityRequestPending) tr("استعادة العملية", "Recover operation") else tr("إعادة المحاولة", "Retry")
        }
        findViewById<View>(R.id.startupChangeAccount).visibility = View.VISIBLE
    }
    val uiReady: Boolean get() = (!BuildConfig.BTT_LIVE_SERVER || sessionAttached) && snapshot != null && (!busy || cityBackgroundSync) && !stale && !cityRequestPending && activeDialog == null && !transitioning && !loadingVisible()
    private fun safeUi(name: String, block: () -> Unit) {
        if (isFinishing || isDestroyed) return
        try { block() } catch (e: Exception) {
            android.util.Log.e("BTTOfflineUI", "Window/action: $name", e)
            getSharedPreferences("btt_offline_ui_diagnostics", Context.MODE_PRIVATE).edit()
                .putString("last", "$name\n${android.util.Log.getStackTraceString(e).take(12000)}").apply()
            activeDialog?.dismiss(); activeDialog = null
            if (loadingVisible()) { stale = true; startupFailure() }
            Toast.makeText(this, tr("تعذر فتح النافذة. يمكنك متابعة اللعب وإعادة المحاولة.", "Could not open window. You can keep playing and retry."), Toast.LENGTH_LONG).show()
        }
    }
    private fun View.safeClick(block: (View) -> Unit) {
        setOnClickListener { v -> safeUi(v.contentDescription?.toString() ?: v.id.toString()) {
            if(busy && activeDialog?.isShowing==true) Toast.makeText(this@CitySceneActivity,tr("جارٍ تحديث الحالة، حاول بعد اكتماله.","Updating state. Try again when it completes."),Toast.LENGTH_SHORT).show()
            else block(v)
        } }
    }
    private fun tr(ar: String, en: String) = LanguageManager.tr(ar, en)
    override fun attachBaseContext(newBase: Context) = super.attachBaseContext(LanguageManager.localizedContext(newBase))
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!useConnectedCity) return
        if (!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER) { finish(); return }
        if(BuildConfig.BTT_LIVE_SERVER) {
            liveDetailsWorker.execute { rankSheet.prepareToDraw() }
            HeroIdleView.prewarm(resources)
            WorldSceneView.prewarm(resources)
        }
        LanguageManager.init(this)
        worldAmbient=getSharedPreferences("btt_offline_world_ui",Context.MODE_PRIVATE).getBoolean("ambient",true)
        savedInstanceState?.let { saved ->
            if(saved.containsKey("btt.map.zoom")) {
                val x=saved.getFloat("btt.map.x");val y=saved.getFloat("btt.map.y");val z=saved.getFloat("btt.map.zoom")
                if(x.isFinite()&&y.isFinite()&&z.isFinite())worldCamera=WorldCameraPose(x,y,z)
                worldResourceFilter=saved.getString("btt.map.filter")
                focusedLandmarkId=saved.getString("btt.map.landmark")
            }
        }
        cityRoute = try { PreviewCityRoute.read(intent) } catch (_: IllegalArgumentException) {
            finish(); return
        }
        reminderSession = OperationReminderManager.activate(this)
        if (BuildConfig.BTT_LIVE_SERVER && runCatching { LiveSession.auth(this).currentUser }.getOrNull() == null) {
            LiveEntryActivity.signOutAndExit(this); return
        }
        try { client = PreviewCityGatewayFactory.create(this, cityRoute) }
        catch (e: Exception) {
            if (BuildConfig.BTT_LIVE_SERVER) { LiveEntryActivity.signOutAndExit(this); return }
            throw e
        }
        setContentView(if (BuildConfig.BTT_LIVE_SERVER) R.layout.activity_main else R.layout.activity_offline_strategy)
        if (BuildConfig.BTT_LIVE_SERVER) {
            startupUid = LiveSession.auth(this).currentUser?.uid
            startupStarted = SystemClock.elapsedRealtime()
            if (LiveGameMemory.read(startupUid)?.let { !it.pending && it.snapshot != null } != true) showLoading(tr("جارٍ تحديث بيانات اللعبة • الاتصال بالخادم", "Updating game data • connecting"))
            findViewById<View>(R.id.startupRetry).setOnClickListener {
                if (!busy) {
                    if (cityRequestPending) showCityPending()
                    else { showLoading(tr("جارٍ الاتصال بالخادم", "Connecting to server")); refresh() }
                }
            }
            findViewById<View>(R.id.startupChangeAccount).setOnClickListener {
                if (!busy) LiveEntryActivity.signOutAndExit(this)
            }
        }
        SceneViewportController.bind(this)
        EdgeToEdgeImmersive.apply(this)
        listOf(R.id.layoutVipClick,R.id.layoutCastleRewardsClick,R.id.layoutWeeklyQuestsClick,R.id.btnNavArena,R.id.layoutTavernClick,R.id.layoutWeaponsClick,R.id.layoutFormationClick,R.id.btnNavPalace,R.id.btnRoyalCamp,R.id.btnStrategyAlliance,R.id.btnStrategyEvents).forEach { id ->
            findViewById<View>(id)?.elevation = dp(8).toFloat()
        }
        // All visible controls not connected to this demo remain inert. Never call MainActivity or GameState.
        findViewById<View>(R.id.layoutAvatarClick).safeClick { if (uiReady) {if(BuildConfig.BTT_LIVE_SERVER)showOriginalProfile()else showProperties()} }
        listOf(R.id.tvTotalWheat,R.id.tvTotalIron,R.id.tvTotalGold).forEach { id ->
            (findViewById<View>(id).parent as? View)?.safeClick { if(uiReady)showAdministration(1) }
        }
        findViewById<View>(R.id.strategyBanner).safeClick { if(cityRequestPending)showCityPending() else if(uiReady){showCityAgenda()}else refresh() }
        if(BuildConfig.BTT_LIVE_SERVER)findViewById<View>(R.id.strategyBanner).setOnLongClickListener{
            AlertDialog.Builder(this).setTitle(tr("قياس الأداء","Performance measurements"))
                .setMessage(LivePerformanceTrace.report().ifEmpty{tr("لا توجد قياسات بعد","No samples yet")})
                .setPositiveButton(tr("إغلاق","Close"),null).show();true
        }
        listOf(R.id.badgeBag, R.id.badgeCastleRewards, R.id.badgeQuests, R.id.badgeStore,
            R.id.badgeTavern, R.id.badgeWeeklyQuests, R.id.imgFloatingCastleEvent, R.id.pbPlayerHP).forEach { id ->
            findViewById<View>(id)?.visibility = View.INVISIBLE
        }
        findViewById<TextView>(R.id.tvVipTimerUI).text = "—"
        findViewById<TextView>(R.id.tvWeeklyTimerUI).visibility = View.GONE
        findViewById<TextView>(R.id.tvNavCityText).text = tr("العالم", "World")
        findViewById<TextView>(R.id.tvNavArenaText).text = tr("الرحلات", "Expeditions")
        findViewById<TextView>(R.id.tvNavQuestsText).text = tr("المهام", "Missions")
        findViewById<TextView>(R.id.tvPalaceText).text = tr("القصر", "Palace")
        findViewById<TextView>(R.id.tvTavernText).text = tr("البريد", "Mail")
        findViewById<TextView>(R.id.tvWeeklyQuestsText).apply {
            text = tr("المهام\nالأسبوعية", "Weekly\nmissions")
            maxLines = 2; ellipsize = null; gravity = Gravity.CENTER
        }
        for (p in plots) {
            val slot = findViewById<FrameLayout>(p.slot)
            val v = LayoutInflater.from(this).inflate(R.layout.item_map_building, slot, false)
            slot.addView(v)
            val img = v.findViewById<ImageView>(R.id.imgBuilding)
            img.setImageResource(p.sprite); img.tag = p.sprite
            img.contentDescription = tr(p.ar, p.en)
            img.safeClick { openPlot(p) }
            v.findViewById<CityBuildingNameplateView>(R.id.tvCityBuildingName).apply {
                bind(tr(p.ar, p.en), null); safeClick { openPlot(p) }
            }
            v.findViewById<View>(R.id.layoutUpgradeProgress).safeClick { openPlot(p) }
            v.findViewById<ImageView>(R.id.imgCollect).apply {
                visibility = View.GONE
                if (p.resource != null) { setImageResource(p.icon); safeClick { if(uiReady){if(BuildConfig.BTT_LIVE_SERVER)collectNow(p) else quote(action("COLLECT_RESOURCE","resource" to p.resource),tr("جمع المورد","Collect resource"))} } }
            }
        }
        if(!BuildConfig.BTT_LIVE_SERVER)findViewById<View>(R.id.btnSettings).setOnLongClickListener { refresh(); true }
        findViewById<View>(R.id.btnSettings).safeClick {
            if (cityRequestPending) { showCityPending(); return@safeClick }
            if (BuildConfig.BTT_LIVE_SERVER || uiReady) {
                val items = mutableListOf<Pair<String, () -> Unit>>(
                    "العربية" to { LanguageManager.setLanguage(this, "ar"); recreate() },
                    "English" to { LanguageManager.setLanguage(this, "en"); recreate() },
                    tr("آخر خطأ في الواجهة", "Last UI error") to { showDiagnostic() }
                )
                if(BuildConfig.BTT_LIVE_SERVER){
                    items.add(tr("الملف الشخصي","Player profile") to {
                        profileDirty=true;profileScreenOpen=true
                        startActivity(android.content.Intent(this,LiveProfileActivity::class.java))
                    })
                    items.add(tr("تسجيل الخروج","Sign out") to {LiveEntryActivity.signOutAndExit(this)})
                    if(stale)items.add(tr("إعادة الاتصال بالخادم","Retry server connection") to {activeDialog?.dismiss();refresh()})
                    if(uiReady)items.add(tr("دليل أنظمة المملكة","Kingdom systems directory") to {showConnectedDirectory()})
                }
                // Debug preview only: independent practice or external emulator accounts; no local save import.
                val shared = android.content.Intent().setClassName(packageName, "com.zeekoltd.breakthethrones.SharedAllianceActivity")
                if (BuildConfig.BTT_OFFLINE_PREVIEW && shared.resolveActivity(packageManager) != null) {
                    if (cityRoute == null) {
                        items.add(tr("المدينة والمملكة المترابطتان — الحساب A", "Connected city & kingdom — Profile A") to {
                            startActivity(PreviewCityRoute("A", false).city(this))
                        })
                        items.add(tr("مجلس التحالف — عالم التدريب", "Alliance chamber — practice world") to { startActivity(shared) })
                    } else items.add(tr("دليل أنظمة المملكة", "Kingdom systems directory") to { showConnectedDirectory() })
                }
                choices(if(BuildConfig.BTT_LIVE_SERVER)tr("الإعدادات","Settings")else tr("إعدادات المعاينة", "Preview settings"), items)
            }
        }
        sideIcon(R.id.btnRoyalCamp, R.drawable.btt_art_camp, tr("المعسكر", "Camp")) { if(BuildConfig.BTT_LIVE_SERVER)showCityBuildingActions("ROYAL_CAMP",R.id.btnRoyalCamp) else showCamp() }
        sideIcon(R.id.btnStrategyAlliance, R.drawable.btt_art_alliance, tr("التحالف", "Alliance")) { showAlliance() }
        sideIcon(R.id.btnStrategyEvents, R.drawable.btt_art_events, tr("الأحداث", "Events")) { showEvents() }
        replaceIcon(R.id.layoutVipClick, R.drawable.btt_art_vip)
        replaceIcon(R.id.layoutWeaponsClick, R.drawable.btt_art_weapons)
        replaceIcon(R.id.layoutFormationClick, R.drawable.btt_art_legion)
        replaceIcon(R.id.btnNavHeroes, R.drawable.btt_art_heroes)
        replaceIcon(R.id.btnNavQuests, R.drawable.btt_art_academy)
        replaceIcon(R.id.btnNavStore, R.drawable.btt_art_shop)
        replaceIcon(R.id.btnNavBag, R.drawable.btt_art_bag)
        replaceIcon(R.id.layoutWeeklyQuestsClick, R.drawable.btt_art_weekly)
        replaceIcon(R.id.layoutCastleRewardsClick, R.drawable.btt_art_treasury)
        replaceIcon(R.id.btnNavCity, R.drawable.btt_art_world)
        replaceIcon(R.id.btnNavArena, R.drawable.btt_art_world)
        replaceIcon(R.id.btnNavPalace, R.drawable.btt_art_palace)
        replaceIcon(R.id.layoutTavernClick, R.drawable.btt_art_mail)
        findViewById<View>(R.id.btnNavArena).safeClick { if (uiReady) showTravelHub() }
        findViewById<View>(R.id.btnNavPalace).safeClick { if (uiReady) showPalace() }
        findViewById<View>(R.id.layoutTavernClick).safeClick { if (uiReady) showRoyalMail() }
        findViewById<View>(R.id.layoutWeeklyQuestsClick).safeClick { if (uiReady) showWeekly() }
        findViewById<TextView>(R.id.strategyBanner).text = cityRoute?.let {
            if (BuildConfig.BTT_LIVE_SERVER) tr("جارٍ الاتصال بالمملكة","Connecting to kingdom")
            else if (BuildConfig.BTT_STAGE_PREVIEW) tr("مدينة اختبار الخادم", "Server staging city")
            else if (it.external) tr("مدينة مشتركة تجريبية • ${it.slot}", "Shared test city • ${it.slot}")
            else tr("مدينة المملكة • تدريب محلي ${it.slot}", "Kingdom city • local practice ${it.slot}")
        } ?: tr("مجلس المملكة • معاينة محلية", "Kingdom council • offline preview")
        findViewById<View>(R.id.layoutVipClick).safeClick { if (uiReady) showVip() }
        findViewById<View>(R.id.btnNavHeroes).safeClick { if (uiReady) showHeroes() }
        findViewById<View>(R.id.layoutWeaponsClick).safeClick { if (uiReady) showWeapons() }
        findViewById<View>(R.id.layoutFormationClick).safeClick { if (uiReady) showFormations() }
        findViewById<View>(R.id.btnNavQuests).safeClick { if (uiReady) { if(BuildConfig.BTT_LIVE_SERVER)showMissionPage(false)else showProgressHub() } }
        findViewById<View>(R.id.btnNavCity).safeClick { if (uiReady || (BuildConfig.BTT_LIVE_SERVER && snapshot!=null && sessionAttached && !cityRequestPending && (!busy||cityBackgroundSync))) showWorld() else refresh() }
        findViewById<View>(R.id.btnNavStore).safeClick { if (uiReady) showShopHub() }
        findViewById<View>(R.id.btnNavBag).safeClick { if (uiReady) showInventory() }
        findViewById<View>(R.id.layoutCastleRewardsClick).safeClick { if (uiReady) showMilestones() }
        for (id in listOf(R.id.tvTotalWheat, R.id.tvTotalIron, R.id.tvTotalGold, R.id.tvMainTotalPower, R.id.tvPlayerLevel)) {
            findViewById<TextView>(id).apply { text = "—"; SceneViewportController.fitText(this) }
        }
        findViewById<View>(R.id.imgImperialGate).visibility = View.INVISIBLE
        findViewById<View>(R.id.sceneViewport).visibility = View.VISIBLE
        if (BuildConfig.BTT_LIVE_SERVER) {
            val warm=LiveGameMemory.read(startupUid)
            if (warm != null && !warm.pending) warm.snapshot?.let(::accept)
            findViewById<View>(R.id.startupLoadingOverlay).postOnAnimation { if (!isFinishing && !isDestroyed) refresh() }
        }
        else refresh()
    }
    override fun onSaveInstanceState(outState: Bundle) {
        if (!useConnectedCity) { super.onSaveInstanceState(outState); return }
        worldCamera?.let { pose->outState.putFloat("btt.map.x",pose.x);outState.putFloat("btt.map.y",pose.y);outState.putFloat("btt.map.zoom",pose.zoom) }
        outState.putString("btt.map.filter",worldResourceFilter)
        outState.putString("btt.map.landmark",focusedLandmarkId)
        super.onSaveInstanceState(outState)
    }
    override fun onResume() {
        super.onResume(); if (!useConnectedCity) return; foreground=true
        if(BuildConfig.BTT_LIVE_SERVER && startupUid != null){
            if(LiveSession.auth(this).currentUser?.uid != startupUid){LiveEntryActivity.signOutAndExit(this);return}
            val cached=LiveGameMemory.read(startupUid)
            if(cached?.pending==true){cityRequestPending=true;stale=true}
            else if(cached?.snapshot!=null && !busy){
                cityRequestPending=false
                if(snapshot==null || cached.snapshot.revision>requireNotNull(snapshot).revision) {
                    accept(cached.snapshot);refreshRetainedWindow()
                }
            }
        }
        connectCityViews()
        if(BuildConfig.BTT_LIVE_SERVER){
            frameProbe.start(window)
            LiveFrameProbe.navigation(findViewById(R.id.sceneViewport),intent.getLongExtra("btt.nav.started",0L),"world_to_city_frame")
            intent.removeExtra("btt.nav.started")
            if(profileScreenOpen){profileScreenOpen=false;profileDirty=true}
            if(profileDirty)lastProfileAttempt=-1L
        }
        if (!OperationReminderManager.current(this, reminderSession)) {
            reminderSession = OperationReminderManager.activate(this)
            if(!BuildConfig.BTT_LIVE_SERVER) resumeSync = true
        }
        OperationReminderManager.pauseSchedule(this, reminderSession)
        OperationReminderManager.dismissNotice(this)
        if(!BuildConfig.BTT_LIVE_SERVER && pausedAt>=0L && SystemClock.elapsedRealtime()-pausedAt>=CityAgendaPolicy.RETRY_GAP_MS)resumeSync=true
        handler.removeCallbacks(tick);handler.post(tick)
    }
    override fun onPause() { if (!useConnectedCity) { super.onPause(); return }; clearCityBuildingActions();foreground=false;if(BuildConfig.BTT_LIVE_SERVER){frameProbe.stop();LiveOwnerView.detach(ownerObserver);cityViewsReady=false};pausedAt=SystemClock.elapsedRealtime();handler.removeCallbacks(tick);reconcileReminder();super.onPause() }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (useConnectedCity && hasFocus) EdgeToEdgeImmersive.apply(this) }
    override fun onDestroy() {
        if (!useConnectedCity) { worker.shutdown(); liveDetailsWorker.shutdownNow(); super.onDestroy(); return }
        if(BuildConfig.BTT_LIVE_SERVER){frameProbe.stop();LiveOwnerView.detach(ownerObserver)}
        handler.removeCallbacksAndMessages(null)
        activeDialog?.dismiss()
        if (::client.isInitialized) {
            // The shared client's WebView completes on main; never wait for its worker on main.
            if (cityRoute != null) worker.execute { client.close() } else client.close()
        }
        worker.shutdown()
        liveDetailsWorker.shutdownNow()
        super.onDestroy()
    }

    /** All links retain the current city journal/profile, including the authenticated stage slot. */
    private fun showConnectedDirectory(group: Int = 0) {
        if (cityRoute == null || busy || stale || cityRequestPending) return
        activeDialog?.dismiss()
        val title = tr("دليل أنظمة المملكة", "Kingdom systems directory")
        fun link(ar: String, en: String, section: PreviewCityRoute.Section): Pair<String, () -> Unit> =
            tr(ar, en) to { openShared(section) }
        val entries: List<Pair<String, () -> Unit>> = when (group) {
            1 -> listOf(
                link("خطة تطوير المدينة", "City development plan", PreviewCityRoute.Section.DEVELOPMENT),
                link("خارطة تطوير القلعة", "Castle roadmap", PreviewCityRoute.Section.CASTLE_ROADMAP),
                link("الإنتاج وتوقعات الموارد", "Production and forecasts", PreviewCityRoute.Section.PRODUCTION),
                link("مركز التسريعات", "Speedup desk", PreviewCityRoute.Section.WORK_SPEEDUPS),
                link("إيصالات الأعمال", "Work receipts", PreviewCityRoute.Section.WORK_RECEIPTS),
                link("الأبحاث", "Academy", PreviewCityRoute.Section.ACADEMY),
                link("المعالم والتراث", "Heritage", PreviewCityRoute.Section.HERITAGE)
            )
            2 -> listOf(
                link("مجلس التحالف", "Alliance chamber", PreviewCityRoute.Section.ALLIANCE),
                link("تنسيق التحالف", "Alliance coordination", PreviewCityRoute.Section.ALLIANCE_COORDINATION),
                link("أراضي التحالف", "Alliance territory", PreviewCityRoute.Section.TERRITORY),
                link("المعاهدات", "Charters", PreviewCityRoute.Section.CHARTERS),
                link("الدبلوماسية", "Diplomacy", PreviewCityRoute.Section.DIPLOMACY),
                link("سوق المقايضة", "Barter market", PreviewCityRoute.Section.EXCHANGE),
                link("التجارة", "Trade", PreviewCityRoute.Section.TRADE),
                link("شبكة الإمداد", "Logistics", PreviewCityRoute.Section.LOGISTICS)
            )
            3 -> listOf(
                link("خريطة العالم", "World map", PreviewCityRoute.Section.WORLD),
                link("الممالك والانتقال", "Kingdoms and relocation", PreviewCityRoute.Section.KINGDOMS),
                link("العرش الملكي", "Royal throne", PreviewCityRoute.Section.ROYAL_COURT),
                link("القصر", "Palace", PreviewCityRoute.Section.PALACE),
                link("المواسم", "Seasons", PreviewCityRoute.Section.SEASONS),
                link("الأقاليم", "Provinces", PreviewCityRoute.Section.PROVINCES),
                link("المناسبات الملكية", "Royal occasions", PreviewCityRoute.Section.OCCASIONS),
                link("التعويضات", "Compensations", PreviewCityRoute.Section.COMPENSATIONS)
            )
            4 -> listOf(
                link("قيادة الفيالق", "Corps command", PreviewCityRoute.Section.ARMY),
                link("التشكيلات", "Formations", PreviewCityRoute.Section.FORMATIONS),
                link("الأبطال", "Heroes", PreviewCityRoute.Section.HEROES),
                link("المعدات", "Equipment", PreviewCityRoute.Section.EQUIPMENT),
                link("شؤون القوات", "Personnel", PreviewCityRoute.Section.PERSONNEL),
                link("المسيرات", "Marches", PreviewCityRoute.Section.CITY_MARCHES),
                link("الحشود", "Rallies", PreviewCityRoute.Section.RALLIES),
                link("التقارير", "Reports", PreviewCityRoute.Section.COMMAND_REPORTS),
                link("البريد الملكي", "Royal mail", PreviewCityRoute.Section.MAIL)
            )
            else -> listOf(
                tr("العمران والاقتصاد", "Development & economy") to { showConnectedDirectory(1) },
                tr("التحالف والتجارة والإمداد", "Alliance, trade & logistics") to { showConnectedDirectory(2) },
                tr("العالم والممالك والعرش", "World, kingdoms & throne") to { showConnectedDirectory(3) },
                tr("الجيش والقيادة والمراسلات", "Army, command & correspondence") to { showConnectedDirectory(4) },
                tr("سلامة العمليات المحفوظة", "Saved work integrity") to { showCityRecovery() }
            )
        }
        choices(title, if (group == 0) entries else entries + (tr("العودة إلى الدليل", "Back to directory") to { showConnectedDirectory() }))
    }

    private fun openShared(section: PreviewCityRoute.Section,focus:KingdomFocus?=null) {
        val route = cityRoute ?: return
        if ((busy && !cityBackgroundSync) || (!BuildConfig.BTT_LIVE_SERVER && stale) || cityRequestPending || isFinishing || isDestroyed) return
        val target = route.council(this, section)
        if (section == PreviewCityRoute.Section.WORLD) {
            target.putExtra("openWorld", true)
            val realm=snapshot?.state?.optJSONObject("home")?.optString("realm")
            if(focus!=null && focus.matches(realm)){
                target.putExtra("btt.world.realm",focus.realm).putExtra("tileX",focus.x).putExtra("tileY",focus.y)
            }
        }
        if (target.resolveActivity(packageManager) == null) return
        activeDialog?.dismiss()
        activeDialog = null
        if (BuildConfig.BTT_LIVE_SERVER) {
            // Keep the original city's View tree and gateway alive. The world and
            // board screens use the same session; no sync/close on this UI action.
            target.putExtra("btt.return.city", true).putExtra("btt.nav.started",SystemClock.elapsedRealtime())
            if(section==PreviewCityRoute.Section.WORLD)target.addFlags(android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            startActivity(target)
            return
        }
        // Release ownership before opening the new screen. A pending request cannot be replaced.
        work({
            if (client.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            client.close()
        }, failure = {
            transitioning = false
            findViewById<View>(R.id.imgImperialGate).visibility = View.INVISIBLE
        }) {
            startActivity(target)
            finish()
        }
    }
    private val tick = object : Runnable {
        override fun run() {
            consumeCityViews()
            renderTimers()
            renderMailIndicator()
            val ops=operationsDialog
            if(ops?.isShowing==true&&activeDialog===ops){
                val current=snapshot
                if(current!=null){
                    for(m in operationMeters){
                        val end=m.job.optLong("endsAtMs");val start=m.job.optLong("startsAtMs");val left=current.remainingMs(end)
                        m.text.text=tr("المتبقي: ","Remaining: ")+timer(left)
                        val total=(end-start).coerceAtLeast(1L);m.bar.progress=(1000.0*(total-left)/total).toInt().coerceIn(0,1000)
                    }
                    if(foreground&&!busy&&!stale&&jobs().any{current.remainingMs(it.optLong("endsAtMs"))==0L}&&SystemClock.elapsedRealtime()>=nextSync){
                        work({client.sync()}){updated->accept(updated);if(activeDialog===ops)showOperations(operationFilter)}
                    }
                }
            }
            val live=liveWindow
            if(live!=null && activeDialog===live.dialog){
                val left=snapshot?.remainingMs(live.deadline)?:0L
                live.label.text=live.formatter?.invoke(left) ?: (tr("المتبقي: ","Remaining: ")+timer(left))
                if(foreground&&!busy&&!stale&&left==0L&&(cityRoute==null||CityAgendaPolicy.shouldSync(SystemClock.elapsedRealtime(),nextSync,lastAgendaSync,true,false))){
                    if(cityRoute!=null)lastAgendaSync=SystemClock.elapsedRealtime()
                    work({client.sync()}){updated->accept(updated);if(activeDialog===live.dialog){live.dialog.dismiss();live.reopen()}}
                }
            }
            val shown=worldDialog
            val expeditions=activeCaravans()
            val landmarkDue=activeLandmarkJourneys().any{it.optLong("endsAtMs")>0L&&snapshot?.remainingMs(it.optLong("endsAtMs"))==0L}
            val caravanDue=expeditions.any{it.optLong("endsAtMs")>0L&&snapshot?.remainingMs(it.optLong("endsAtMs"))==0L}
            val elapsed=SystemClock.elapsedRealtime()
            if(foreground && !busy && !stale && shown?.isShowing==true && activeDialog===shown && (caravanDue||landmarkDue) && (lastWorldDeadlineSync==0L||elapsed-lastWorldDeadlineSync>=5000L)) {
                lastWorldDeadlineSync=elapsed
                work({client.sync()}) { updated -> accept(updated); if(activeDialog===shown)showWorld() }
            }
            val agenda=cityAgenda
            val agendaShown=agendaDialog?.takeIf{it.isShowing && activeDialog===it}
            if(agendaShown==null && agendaDialog!=null){agendaDialog=null;agendaTimers.clear()}
            if(agendaShown!=null){
                for((label,end) in agendaTimers){
                    val left=snapshot?.remainingMs(end) ?: 0L
                    label.text=if(left==0L)agendaPhase(AgendaPhase.AWAITING)else tr("المرحلة التالية بعد: ","Next transition: ")+timer(left)
                }
            }
            if(BuildConfig.BTT_LIVE_SERVER && foreground && stale && !busy && !cityRequestPending && snapshot!=null && activeDialog==null && elapsed>=nextSync) {
                nextSync=elapsed+15_000L;refresh()
            }
            if (foreground && !busy && !stale) {
                val due=jobs().any { snapshot?.remainingMs(it.optLong("endsAtMs")) == 0L }
                val vipDue=snapshot?.derived?.optBoolean("vipActive") == true && snapshot?.remainingMs(snapshot?.state?.optJSONObject("vip")?.optLong("activeUntilMs") ?: 0L) == 0L
                if(cityRoute!=null){
                    val operationDue=agenda?.nextAtMs?.let{snapshot?.remainingMs(it)==0L}==true
                    val sync=(!cityViewsReady || operationDue||due||vipDue||resumeSync) && CityAgendaPolicy.shouldSync(elapsed,nextSync,lastAgendaSync,operationDue||due||vipDue,resumeSync)
                    if(sync && (activeDialog==null || agendaShown!=null)){
                        if(agendaShown==null)refresh()
                        else{
                            lastAgendaSync=elapsed
                            work({client.sync()}){updated->accept(updated);if(activeDialog===agendaShown)showCityAgenda(agendaFilter)}
                        }
                    }else if(sync && activeDialog!=null && activeDialog !is AlertDialog && (operationDue||due||vipDue) && elapsed>=nextSync){
                        lastAgendaSync=elapsed
                        work({client.sync()}){updated->accept(updated)}
                    }
                }else if(agendaShown!=null && elapsed>=nextSync && (resumeSync||due||vipDue||agenda?.nextAtMs?.let{snapshot?.remainingMs(it)==0L}==true)){
                    work({client.sync()}){updated->accept(updated);if(activeDialog===agendaShown)showCityAgenda(agendaFilter)}
                }else if(activeDialog==null && (elapsed>=nextSync || due || vipDue || resumeSync))refresh()
                else if(activeDialog!=null && activeDialog !is AlertDialog && (due||vipDue) && elapsed>=nextSync){
                    work({client.sync()}){updated->accept(updated)}
                }
            }
            if (foreground) {
                loadLiveDetails()
                handler.postDelayed(this, 1000L)
            }
        }
    }
    private fun status() {
        if (cityRequestPending) findViewById<TextView>(R.id.strategyBanner).apply {
            text = tr("طلب محفوظ • اضغط للتحقق", "Saved request • tap to recover")
            contentDescription = text
            SceneViewportController.fitText(this)
        }
        if (BuildConfig.BTT_LIVE_SERVER && snapshot != null) {
            // Network/pending indicators belong to the status strip, not the
            // confirmed economic counters. Stale state remains non-actionable.
            findViewById<TextView>(R.id.tvMainTotalPower).text = snapshot?.derived?.optLong("power")?.toString() ?: "—"
            if(stale && !cityRequestPending)findViewById<TextView>(R.id.strategyBanner).apply {
                text=tr("جارٍ استعادة الاتصال…","Reconnecting…")
                contentDescription=text
                SceneViewportController.fitText(this)
            }
            return
        }
        findViewById<TextView>(R.id.tvMainTotalPower).text = when {
            busy && snapshot == null -> tr("تحديث…", "Updating…")
            cityRequestPending -> tr("طلب محفوظ ينتظر التحقق", "Saved request pending")
            stale -> if (cityRoute != null) tr("حدّث اتصال المدينة", "Refresh city session") else tr("تعذر تحميل المعاينة", "Preview unavailable")
            else -> snapshot?.derived?.optLong("power")?.toString() ?: "—"
        }
    }
    private fun <T> work(block: () -> T, failure: ((Throwable) -> Unit)? = null, done: (T) -> Unit) {
        if (busy || isFinishing || isDestroyed || BuildConfig.BTT_LIVE_SERVER && LiveSession.auth(this).currentUser?.uid!=startupUid) { cityBackgroundSync=false;return }
        OperationReminderManager.pauseSchedule(this, reminderSession)
        busy = true; status()
        worker.execute {
            val result = runCatching(block)
            // Read the persistent journal on its owning worker, never in a UI callback.
            val pendingAtEnd = if (cityRoute != null && opened) runCatching { client.hasPending() }.getOrNull() else null
            handler.post {
                if (!isFinishing && !isDestroyed && (!BuildConfig.BTT_LIVE_SERVER || LiveSession.auth(this).currentUser?.uid==startupUid)) {
                    busy = false;cityBackgroundSync=false
                    if (pendingAtEnd != null) cityRequestPending = pendingAtEnd
                    if (cityRequestPending) stale = true
                    result.fold(onSuccess = { nextSync = SystemClock.elapsedRealtime() + (if(cityRoute==null)15000L else CityAgendaPolicy.SHARED_IDLE_MS); safeUi("worker result") { done(it); reconcileReminder() } }, onFailure = {
                        stale = stale || cityRequestPending || snapshot == null || it !is StrategyApiError || it.status == "ABORTED"
                        if(BuildConfig.BTT_LIVE_SERVER && stale)nextSync=SystemClock.elapsedRealtime()+15_000L
                        if (cityRequestPending) { activeDialog?.dismiss(); activeDialog = null }
                        if (loadingVisible()) startupFailure()
                        failure?.invoke(it)
                        if (failure == null && !loadingVisible()) Toast.makeText(this, (if(BuildConfig.BTT_LIVE_SERVER)tr("تعذر تنفيذ العملية: ","Action not completed: ")else tr("تعذر تنفيذ العملية؛ اضغط تحديث للمحاولة: ", "Action failed; tap Refresh to retry: ")) + (if(it.message=="LOGISTICS_REQUIREMENTS")tr("شروط محطة القوافل غير مكتملة","Station requirements are not met") else CityDevelopmentPresentation.error(it.message.orEmpty()) ?: CommandPlanPresentation.error(it.message.orEmpty()) ?: WorkOrderPresentation.error(it.message.orEmpty()) ?: OccasionPresentation.error(it.message.orEmpty()) ?: it.message ?: "UNKNOWN"), Toast.LENGTH_LONG).show()
                    })
                    status()
                }
            }
        }
    }
    private fun showCityRecovery(repair: Boolean = false) {
        if (cityRoute == null || busy || stale || cityRequestPending) return
        val revision = snapshot?.revision ?: return
        activeDialog?.dismiss()
        work({
            if (client.hasPending()) throw java.io.IOException("EMULATOR_OPERATION_PENDING")
            if (client.snapshot()?.revision != revision) throw StrategyApiError("ABORTED", "REVISION_CONFLICT")
            if (repair) client.recoverDeadlines() else client.recoveryStatus()
        }) { report ->
            val rows = councilArray(report, "rows")
            val repairable = report.getInt("repairable")
            val repaired = report.getInt("repaired")
            val unverified = report.getInt("unverified")
            val matches = report.getLong("playerRevision") == revision
            val lines = mutableListOf<String>()
            lines.add(tr("مراجعة الحساب", "Account revision") + ": " + report.getLong("playerRevision"))
            lines.add(tr("قابل للإصلاح", "Repairable") + ": $repairable • " +
                tr("أُصلح", "Repaired") + ": $repaired • " + tr("تعذر التحقق", "Unverified") + ": $unverified")
            if (rows.isEmpty()) lines.add(tr("لا توجد سجلات جدولة للفحص.", "No scheduling records to inspect."))
            for (row in rows) {
                lines.add(CityRecoveryPresentation.kind(row.getString("kind")) + " • " +
                    CityRecoveryPresentation.phase(row.getString("phase")) + " • " +
                    CityRecoveryPresentation.status(row.getString("status")))
                if (!row.isNull("dueAtMs")) lines.add(tr("الموعد الأصلي: ", "Original deadline: ") + OccasionPresentation.date(row.getLong("dueAtMs")))
                if (!row.isNull("runAtMs") && row.optLong("runAtMs") != row.optLong("dueAtMs"))
                    lines.add(tr("المحاولة التالية: ", "Next retry: ") + OccasionPresentation.date(row.getLong("runAtMs")))
            }
            lines.add(tr("الإصلاح يعيد جدولة السجلات المؤكدة فقط، دون منح قوات أو موارد أو تغيير النتائج.", "Repair only restores verified scheduling records, without granting troops or resources or changing outcomes."))
            if (unverified > 0) lines.add(tr("السجلات غير المؤكدة تحتاج فحص الخادم ولم يُصلحها النظام تلقائيًا.", "Unverified canonical records require server investigation and were not automatically repaired."))
            if (!matches) {
                stale = true
                lines.add(tr("تغيرت مراجعة الحساب؛ حدّث المدينة قبل إجراء آخر.", "Account revision changed; refresh the city before another action."))
            }
            val builder = AlertDialog.Builder(this).setTitle(tr("سلامة العمليات المحفوظة", "Saved work integrity"))
                .setMessage(lines.joinToString("\n\n")).setNegativeButton(tr("إغلاق", "Close"), null)
            if (!repair && matches && repairable > 0) {
                builder.setPositiveButton(tr("إصلاح الجدولة", "Repair scheduling")) { _, _ ->
                    activeDialog?.dismiss()
                    dialog(AlertDialog.Builder(this).setTitle(tr("تأكيد الإصلاح", "Confirm repair"))
                        .setMessage(tr("سيعيد الخادم بناء الطوابير القابلة للتحقق فقط.", "The server will restore verified scheduling records only."))
                        .setNegativeButton(tr("رجوع", "Back"), null)
                        .setPositiveButton(tr("تأكيد", "Confirm")) { _, _ -> showCityRecovery(true) })
                }
            } else if (repair || !matches) {
                builder.setPositiveButton(tr("تحديث المدينة", "Refresh city")) { _, _ ->
                    activeDialog?.dismiss(); refresh()
                }
            }
            dialog(builder)
        }
    }

    private fun showCityPending() {
        if (cityRoute == null || busy || !cityRequestPending) return
        activeDialog?.dismiss()
        choices(tr("استعادة العملية المحفوظة", "Recover saved operation"), listOf(
            tr("فحص إيصال السيرفر", "Check server receipt") to { inspectCityPending(false) },
            tr("إعادة الطلب الأصلي وتحديث الحالة", "Retry original request and refresh") to {
                activeDialog?.dismiss(); refresh()
            }
        ))
    }

    private fun inspectCityPending(close: Boolean) {
        if (cityRoute == null || busy || !cityRequestPending) return
        activeDialog?.dismiss()
        work({
            if (!client.hasPending()) throw java.io.IOException("NO_PENDING_OPERATION")
            if (close) client.closePending() else client.pendingStatus()
        }) { receipt ->
            val result = receipt.getString("status")
            // CLOSED is the only fence that permits abandoning an unaccepted request.
            // ACCEPTED always uses the existing exact-replay recovery path.
            stale = true
            val message = when (result) {
                "ACCEPTED" -> tr("اعتمد السيرفر الطلب. استعد الحالة دون تنفيذ جديد.", "Server accepted the request. Restore state without a new execution.")
                "CLOSED" -> tr("أغلق السيرفر الطلب غير المعتمد ومنع تنفيذه لاحقًا.", "Server fenced the unaccepted request against future execution.")
                "NOT_FOUND" -> tr("لا يوجد إيصال مؤكد؛ قد يكون الطلب قيد المعالجة.", "No confirmed receipt yet; the request may still be in flight.")
                "LEGACY" -> tr("طلب قديم بلا إيصال موحد؛ أعد الطلب نفسه فقط.", "Legacy request without a universal receipt; retry the same request only.")
                "CONFLICT" -> tr("معرف الطلب مرتبط بمحتوى مختلف. لم يُحذف الطلب.", "Request ID conflicts with another payload. The request was retained.")
                else -> tr("لم يمكن التحقق من الطلب. بقي محفوظًا.", "The request could not be verified and remains saved.")
            }
            val builder = AlertDialog.Builder(this).setTitle(tr("إيصال العملية", "Operation receipt"))
                .setMessage(message).setNegativeButton(tr("إغلاق", "Close"), null)
            when (result) {
                "ACCEPTED", "CLOSED", "LEGACY" -> builder.setPositiveButton(tr("استعادة وتحديث", "Restore & refresh")) { _, _ ->
                    activeDialog?.dismiss(); refresh()
                }
                "NOT_FOUND" -> builder.setPositiveButton(tr("إغلاق الطلب غير المعتمد", "Fence unaccepted request")) { _, _ ->
                    activeDialog?.dismiss()
                    dialog(AlertDialog.Builder(this)
                        .setTitle(tr("تأكيد إغلاق الطلب", "Confirm request closure"))
                        .setMessage(tr("يمنع هذا تنفيذ الطلب لاحقًا إن لم يكن معتمدًا؛ ولا يلغي أي عملية سبق اعتمادها.", "This prevents future execution if unaccepted; it cannot undo an already accepted operation."))
                        .setNegativeButton(tr("رجوع", "Back"), null)
                        .setPositiveButton(tr("تأكيد", "Confirm")) { _, _ -> inspectCityPending(true) })
                }
            }
            dialog(builder)
        }
    }

    private fun refresh(after: (() -> Unit)? = null) {
        if (activeDialog?.isShowing == true) return
        activeDialog = null
        if(cityRoute!=null && !busy)lastAgendaSync=SystemClock.elapsedRealtime()
        if (BuildConfig.BTT_LIVE_SERVER) {
            if(!busy && sessionAttached && snapshot!=null && !cityRequestPending)cityBackgroundSync=true
            if (loadingVisible() && !busy) showLoading(tr("جارٍ تحديث بيانات اللعبة","Updating game data"))
            work({
                val attaching = !opened
                if (!opened) {
                    val uid = client.openProfile()
                    check(uid == startupUid) { "LIVE_AUTH_REQUIRED" }
                    opened = true
                }
                if (client.hasPending()) {
                    handler.post { startupStage(tr("جارٍ التحقق من العملية المحفوظة", "Verifying saved operation")) }
                    client.retryPending(); client.syncAfterAcceptedMutation()
                } else {
                    handler.post { startupStage(tr("جارٍ تحميل بيانات المدينة", "Loading confirmed city data")) }
                    val cached = if(attaching) client.snapshot()?.takeIf { it.state.optJSONObject("home") != null } else null
                    cached ?: client.sync()
                }
            },failure={cityBackgroundSync=false}) { confirmed ->
                cityBackgroundSync=false
                sessionAttached=true
                accept(confirmed)
                after?.invoke()
                handler.post { loadLiveDetails(); prefetchLiveCatalog() }
            }
            return
        }
        work({
            if (!opened) { client.openProfile(); opened = true }
            if (shopPrices == null || commerceCatalog == null) {
                val catalog = client.catalog(); shopPrices = catalog.getJSONObject("goldShop"); commerceCatalog = catalog.getJSONObject("commerce")
            }
            if (client.hasPending()) client.retryPending()
            val synced=client.sync()
            val account = if(BuildConfig.BTT_LIVE_SERVER && profileDirty)client.accountProfile().getJSONObject("profile") else null
            if (cityRoute == null) prepareOfflineAtlas(synced)
            val elapsed = SystemClock.elapsedRealtime()
            val attempt = cityRoute != null && CityMailDigest.shouldRead(elapsed, lastMailAttempt)
            val mail = if (attempt) {
                lastMailAttempt = elapsed
                runCatching {
                    val raw = client.royalMailSummary()
                    CityMailDigest.parse(raw.keys().asSequence().associateWith { raw.get(it) }, requireNotNull(mailRealm(synced)),
                        synced.revision, synced.serverMs, SystemClock.elapsedRealtime())
                }.getOrNull()
            } else null
            CityRefresh(synced, attempt, mail, account)
        }) {
            if (it.mailAttempted) cityMailDigest = it.mail
            it.account?.let { p -> liveProfile=p; profileDirty=false; LiveProfileArt.bind(findViewById<ImageView>(R.id.imgMainPlayerAvatar),p) }
            accept(it.snapshot); after?.invoke()
        }
    }
    private fun prepareOfflineAtlas(snap:StrategySnapshot) {
        val home=snap.state.optJSONObject("home") ?: return
        val nodes=snap.derived.optJSONArray("localNodes") ?: return
        val nearby=OfflineWorldAtlas.nearby((0 until nodes.length()).mapNotNull{nodes.optJSONObject(it)})
        val x=home.optInt("x",500);val y=home.optInt("y",500)
        val key="$x,$y:"+nearby.map{it.id}.sorted().joinToString(",")
        if(worldAtlasKey==key&&worldAtlas!=null)return
        worldAtlas=runCatching {
            val catalog=OfflineWorldAtlas.read(applicationContext)
            val canonical=catalog.associateBy{it.id}
            check(nearby.all{canonical[it.id]==it})
            fullPreviewAtlas(WorldPoint(x.toFloat(),y.toFloat()),nearby,catalog)
        }.onFailure{android.util.Log.e("BTTWorldAtlas","Atlas unavailable; using nearby sites",it)}.getOrNull()
        worldAtlasKey=key
    }
    private fun accept(state: StrategySnapshot) {
        val first = snapshot == null
        if (BuildConfig.BTT_LIVE_SERVER) {
            check(startupUid != null && LiveSession.auth(this).currentUser?.uid == startupUid && state.revision >= 0L && state.serverMs > 0L && !cityRequestPending) { "LIVE_CITY_IDENTITY_OR_PENDING" }
        }
        val renderStarted = SystemClock.elapsedRealtime()
        val agenda=try{CityAgendaSnapshot(state)}catch(e:Exception){stale=true;cityAgenda=null;throw e}
        cityAgenda=agenda;resumeSync=false
        if(snapshot?.revision!=state.revision && !BuildConfig.BTT_LIVE_SERVER)clearCityBuildingActions()
        snapshot = state; stale = false
        val s = state.state
        cityRoute?.let { route ->
            val realm = s.optJSONObject("home")?.optString("realm").orEmpty().substringAfterLast('-')
            val label = if (BuildConfig.BTT_LIVE_SERVER) tr("الخادم الحقيقي","Live server") else if (BuildConfig.BTT_STAGE_PREVIEW) tr("اختبار الخادم", "Server staging") else if (route.external) tr("اختبار مشترك", "Shared test") else tr("تدريب محلي", "Local practice")
            findViewById<TextView>(R.id.strategyBanner).apply {
                text=tr("المملكة $realm","Kingdom $realm")+" • "+(if(BuildConfig.BTT_LIVE_SERVER)liveProfile?.optString("displayName").orEmpty()else route.slot)+" • "+if(agenda!=null)tr("العمليات ${agenda.rows.size}","Operations ${agenda.rows.size}")else label
                contentDescription=tr("ديوان عمليات المدينة • $label","City operation desk • $label")
                SceneViewportController.fitText(this)
            }
        }
        if(cityRoute==null)findViewById<TextView>(R.id.strategyBanner).apply {
            text=tr("عمليات المدينة","City operations")+" • "+agenda.rows.size
            contentDescription=tr("ديوان عمليات المدينة","City operation desk")
            SceneViewportController.fitText(this)
        }
        renderMailIndicator()
        val log = s.getJSONArray("completionLog")
        for (i in 0 until log.length()) {
            val c = log.getJSONObject(i)
            if (seenCompletions.add(c.getString("id")) && !first) {
                val name = if(c.getString("kind")=="FRONTIER")FrontierPresentation.target(c.getString("target")) else if(c.getString("kind")=="LOGISTICS")ProvincePresentation.region(c.getString("target").toIntOrNull() ?: 0) else if(c.getString("kind")=="HERITAGE")heritageName(c.getString("target")) else plots.firstOrNull { it.key == c.getString("target") }?.let { tr(it.ar,it.en) } ?: c.getString("target")
                Toast.makeText(this, if(c.getString("kind") == "BUILD") tr("تم تطوير $name", "$name upgraded") else tr("اكتملت العملية: $name", "Completed: $name"), Toast.LENGTH_SHORT).show()
            }
        }
        val res = s.getJSONObject("resources")
        findViewById<TextView>(R.id.tvTotalWheat).text = res.getLong("wheat").toString()
        findViewById<TextView>(R.id.tvTotalIron).text = res.getLong("iron").toString()
        findViewById<TextView>(R.id.tvTotalGold).text = res.getLong("gold").toString()
        val commander = s.getJSONObject("commander"); val level = commander.getInt("level")
        findViewById<TextView>(R.id.tvPlayerLevel).text = tr("مستوى $level", "Lv. $level")
        val commanderProgress = state.derived.getJSONObject("commanderProgress")
        check(commanderProgress.getInt("level") == level && commanderProgress.getLong("xp") == commander.getLong("xp"))
        findViewById<ProgressBar>(R.id.pbPlayerMP).progress = commanderProgress.getInt("percent").coerceIn(0, 100)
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
        if (BuildConfig.BTT_LIVE_SERVER) {
            LivePerformanceTrace.record("city_render", SystemClock.elapsedRealtime() - renderStarted)
            if (loadingVisible()) {
                findViewById<View>(R.id.startupLoadingOverlay).visibility = View.GONE
                findViewById<View>(R.id.sceneViewport).importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
                findViewById<View>(R.id.sceneViewport).postOnAnimation {
                    if (!isDestroyed) LivePerformanceTrace.record("city_first_frame", SystemClock.elapsedRealtime() - startupStarted)
                }
            }
        }
    }
    private fun jobs(): List<JSONObject> {
        val list = snapshot?.state?.getJSONArray("jobs") ?: return emptyList()
        return (0 until list.length()).map { list.getJSONObject(it) }
    }
    private fun jobFor(p: Plot, currentJobs: List<JSONObject> = jobs()): JSONObject? = currentJobs.firstOrNull { j ->
        val kind = j.getString("kind"); val target = j.getString("target")
        (kind in setOf("BUILD", "HAZM") && target == p.key) || (kind in setOf("HEAL","HEAL_GROUP") && p.key == "HOSPITAL") ||
            (kind in setOf("TRAIN", "PROMOTE") && ((p.key == "BARRACKS_1" && target.startsWith("INFANTRY:")) || (p.key == "ARCHERY_RANGE" && target.startsWith("ARCHER:")) || (p.key == "BARRACKS_2" && target.startsWith("CAVALRY:"))))
    }
    private fun timer(ms: Long): String { val sec = (ms.coerceAtLeast(0L) + 999L) / 1000; return String.format(Locale.US, "%02d:%02d:%02d", sec / 3600, sec / 60 % 60, sec % 60) }
    /** Local display forecast only. Never written back or used as an amount/receipt.
     * Stop extrapolation at the first known modifier-changing deadline. */
    private fun producedHint(s:StrategySnapshot,key:String):Long{
        val confirmed=s.state.getJSONObject("production").getJSONObject("pending").optLong(key)
        if(!BuildConfig.BTT_LIVE_SERVER)return confirmed
        val admin=s.derived.optJSONObject("administration")?:return confirmed
        val rows=admin.optJSONArray("production")?:return confirmed
        val row=(0 until rows.length()).mapNotNull{rows.optJSONObject(it)}.firstOrNull{it.optString("resource")==key}?:return confirmed
        val asOf=admin.optLong("asOfMs",s.serverMs)
        val cap=row.optLong("capacity",0L);val base=row.optLong("pending",confirmed)
        val perHour=row.optDouble("perHour",0.0)
        if(cap<=0L||base !in 0L..cap||!perHour.isFinite()||perHour<0.0)return confirmed
        var estimatedNow=s.serverMs+(SystemClock.elapsedRealtime()-s.receivedElapsedMs).coerceAtLeast(0L)
        val vip=s.state.optJSONObject("vip")?.optLong("activeUntilMs")?:0L
        if(vip>asOf)estimatedNow=minOf(estimatedNow,vip)
        jobs().forEach{val end=it.optLong("endsAtMs");if(end>asOf)estimatedNow=minOf(estimatedNow,end)}
        val extra=((estimatedNow-asOf).coerceAtLeast(0L).toDouble()*perHour/3_600_000.0).coerceIn(0.0,(cap-base).toDouble()).toLong()
        return base+extra
    }
    private fun renderTimers() {
        val s = snapshot ?: return
        val vip = s.state.getJSONObject("vip")
        findViewById<TextView>(R.id.tvVipTimerUI).text = timer(s.remainingMs(vip.getLong("activeUntilMs")))
        val currentJobs = jobs()
        for (p in plots) {
            val v = findViewById<View>(p.slot); val job = jobFor(p, currentJobs)
            if(BuildConfig.BTT_LIVE_SERVER&&p.resource!=null){
                v.findViewById<View>(R.id.imgCollect).visibility=if(producedHint(s,p.resource)>0L)View.VISIBLE else View.GONE
            }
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
    private fun showDiagnostic() {
        val report = getSharedPreferences("btt_offline_ui_diagnostics", Context.MODE_PRIVATE).getString("last", null)
        val msg = TextView(this).apply { text = report ?: tr("لا يوجد خطأ مسجل", "No recorded error"); setTextIsSelectable(true); setPadding(dp(12), dp(12), dp(12), dp(12)) }
        val scroll = ScrollView(this).apply { addView(msg) }
        dialog(AlertDialog.Builder(this).setTitle(tr("تشخيص الواجهة", "UI diagnostics")).setView(scroll).setPositiveButton(tr("إغلاق", "Close"), null))
    }
    private fun choices(title: String, entries: List<Pair<String, () -> Unit>>) {
        dialog(AlertDialog.Builder(this).setTitle(title).setItems(entries.map { it.first }.toTypedArray()) { _, i -> safeUi(title) { entries[i].second() } }.setNegativeButton(tr("إغلاق", "Close"), null))
    }
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    private fun firstImage(v: View): ImageView? {
        if (v is ImageView) return v
        if (v is ViewGroup) for (i in 0 until v.childCount) firstImage(v.getChildAt(i))?.let { return it }
        return null
    }
    private fun replaceIcon(id: Int, art: Int) {
        findViewById<View>(id)?.let { firstImage(it) }?.apply { setImageResource(art); background = null; setPadding(0,0,0,0); scaleType = ImageView.ScaleType.FIT_CENTER }
    }
    private fun sideIcon(id: Int, art: Int, label: String, click: () -> Unit) {
        findViewById<TextView>(id).apply {
            text = label; contentDescription = label; background = null
            val image = androidx.appcompat.content.res.AppCompatResources.getDrawable(this@CitySceneActivity, art)!!
            image.setBounds(0,0,dp(36),dp(36)); setCompoundDrawables(null,image,null,null)
            setPadding(0,0,0,0); compoundDrawablePadding = 0; isEnabled = true; isFocusable = true
            safeClick { if (uiReady) click() }
        }
    }
    private fun actionArt(label:String,title:String):Int {
        val l=label.substringBefore('\n').lowercase(Locale.ROOT)
        val keys=listOf(
            R.drawable.btt_art_treasury to listOf("استلام","مكافأة","claim","reward"),
            R.drawable.btt_art_speed to listOf("تسريع","speed up","speedup"),
            R.drawable.btt_art_archery to listOf("رماة","archer"),
            R.drawable.btt_art_infantry to listOf("مشاة","infantry"),
            R.drawable.btt_art_cavalry to listOf("فرسان","cavalry"),
            R.drawable.btt_art_hospital to listOf("علاج","شفاء","heal","hospital"),
            R.drawable.btt_art_legion to listOf("فيلق","فيالق","formation","legion"),
            R.drawable.btt_art_camp to listOf("معسكر","تدريب","camp","train"),
            R.drawable.btt_art_shards to listOf("شظايا","shards","recruit","تجنيد"),
            R.drawable.btt_art_xp to listOf("خبرة","xp book"),
            R.drawable.btt_art_refine to listOf("صقل","refine"),
            R.drawable.btt_art_forge to listOf("تصنيع","craft","forge"),
            R.drawable.btt_art_equipment to listOf("سلاح","معدات","weapon","equipment"),
            R.drawable.btt_art_heroes to listOf("بطل","أبطال","hero"),
            R.drawable.btt_art_wisdom to listOf("بحث","أبحاث","research","academy","أكاديمية"),
            R.drawable.btt_art_trade to listOf("عقد","تجارة","تسليم","trade","contract","delivery"),
            R.drawable.btt_art_world to listOf("خريطة","رحلة","رحلات","map","expedition","journey"),
            R.drawable.btt_art_alliance to listOf("تحالف","تبرع","alliance","donate"),
            R.drawable.btt_art_project to listOf("عمران","مشروع","بناء","ترقية","upgrade","project","build"),
            R.drawable.btt_art_vip to listOf("vip"),
            R.drawable.btt_art_shield to listOf("حماية","shield","protection"),
            R.drawable.btt_art_weekly to listOf("مهام","mission","weekly"),
            R.drawable.btt_art_mail to listOf("بريد","mail","سجل","journal"),
            R.drawable.btt_art_operations to listOf("تحديث","عملية","operations","refresh","cancel","إلغاء"),
            R.drawable.btt_art_palace to listOf("قصر","فصل","palace","chapter"),
            R.drawable.btt_art_shop to listOf("متجر","شراء","shop","buy"),
            R.drawable.btt_art_bag to listOf("حقيبة","inventory"),
            R.drawable.btt_art_governance to listOf("خصائص","properties"),
            R.drawable.btt_art_titles to listOf("ألقاب","لقب","title"))
        return keys.firstOrNull{(_,terms)->terms.any{l.contains(it)}}?.first
            ?:keys.firstOrNull{(_,terms)->terms.any{title.lowercase(Locale.ROOT).contains(it)}}?.first
            ?:R.drawable.btt_art_goals
    }
    // The same royal header is used by every new full-screen preview window.
    private fun royalChoices(title: String, entries: List<Pair<String, () -> Unit>>, icon: Int = 0, detail: String = "", extra: View? = null, rowIcons: List<Int> = emptyList(), tileMenu:Boolean=false,liveDeadline:Long=0L,onDeadline:(()->Unit)?=null,topContent:View?=null,customContent:View?=null,backTo:(()->Unit)?=null,fullMap:Boolean=false,liveFormatter:((Long)->String)?=null) {
        if (!foreground || isFinishing || isDestroyed) return
        activeDialog?.dismiss()
        val root = FrameLayout(this).apply { setBackgroundColor(Color.rgb(18,25,39)) }
        root.addView(ImageView(this).apply { setImageResource(R.drawable.bg_hero_hall_wood); scaleType = ImageView.ScaleType.CENTER_CROP; alpha = .48f }, FrameLayout.LayoutParams(-1,-1))
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(5),dp(5),dp(5),dp(8)) }
        root.addView(column, FrameLayout.LayoutParams(-1,-1))
        val header = FrameLayout(this).apply { layoutDirection = View.LAYOUT_DIRECTION_LTR }
        column.addView(header, LinearLayout.LayoutParams(-1,dp(if(fullMap)56 else 70)))
        header.addView(ImageView(this).apply { setImageResource(R.drawable.btt_royal_header); scaleType = ImageView.ScaleType.FIT_CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, FrameLayout.LayoutParams(-1,-1))
        val overlay = FrameLayout(this).apply { layoutDirection = View.LAYOUT_DIRECTION_LTR }
        header.addView(overlay,FrameLayout.LayoutParams(-1,-1))
        val back = View(this).apply { contentDescription = tr("رجوع", "Back"); isFocusable = true }
        val help = View(this).apply { contentDescription = tr("معلومات", "Information"); isFocusable = true }
        val close = View(this).apply { contentDescription = tr("إغلاق", "Close"); isFocusable = true }
        val heading=androidx.appcompat.widget.AppCompatTextView(this).apply {
            text=title;setTextColor(0xFFFFE6AD.toInt());gravity=Gravity.CENTER;maxLines=2;includeFontPadding=false
            setPadding(dp(2),0,dp(2),0)
            androidx.core.widget.TextViewCompat.setAutoSizeTextTypeUniformWithConfiguration(this,9,15,1,android.util.TypedValue.COMPLEX_UNIT_SP)
        }
        listOf(back,heading,help,close).forEach{overlay.addView(it,FrameLayout.LayoutParams(1,1))}
        overlay.addOnLayoutChangeListener { _, l, t, r, b, oldL, oldT, oldR, oldB ->
            if(r-l!=oldR-oldL||b-t!=oldB-oldT){
                val regions=royalHeaderRegions(r-l,b-t)
                fun place(v:View,region:HeaderRegion){v.layoutParams=FrameLayout.LayoutParams(region.width,region.height,Gravity.TOP or Gravity.LEFT).apply{leftMargin=region.left;topMargin=region.top}}
                place(back,regions.back);place(heading,regions.title);place(help,regions.help);place(close,regions.close)
            }
        }
        topContent?.let { column.addView(it,LinearLayout.LayoutParams(-1,-2)) }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        if(fullMap && extra!=null){
            if(detail.isNotBlank())column.addView(storeLabel(detail,11f,true).apply { maxLines=1; ellipsize=android.text.TextUtils.TruncateAt.END },LinearLayout.LayoutParams(-1,-2))
            column.addView(extra,LinearLayout.LayoutParams(-1,0,1f))
        } else column.addView(scroll,LinearLayout.LayoutParams(-1,0,1f))
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(8),dp(8),dp(8),dp(8)); gravity = Gravity.CENTER_HORIZONTAL }
        scroll.addView(body,FrameLayout.LayoutParams(-1,-2))
        customContent?.let { body.addView(it,LinearLayout.LayoutParams(-1,-2)) }
        if (icon != 0) body.addView(ImageView(this).apply { setImageResource(icon); scaleType=ImageView.ScaleType.FIT_CENTER },LinearLayout.LayoutParams(-1,dp(if(icon in heroPortraits) 215 else if(icon==R.drawable.img_grand_palace) 170 else 94)))
        if (detail.isNotBlank()) body.addView(TextView(this).apply { text=detail; textSize=14f; gravity=Gravity.CENTER; setTextColor(0xFFFFE6AD.toInt()); setPadding(dp(10),dp(9),dp(10),dp(9)); setBackgroundResource(R.drawable.hall_panel) },LinearLayout.LayoutParams(-1,-2))
        val liveLabel=if(liveDeadline>0L&&onDeadline!=null)TextView(this).apply { text=liveFormatter?.invoke(snapshot?.remainingMs(liveDeadline)?:0L) ?: (tr("المتبقي: ","Remaining: ")+timer(snapshot?.remainingMs(liveDeadline)?:0L));textSize=17f;setTextColor(0xFFFFD477.toInt());gravity=Gravity.CENTER;setPadding(dp(6),dp(8),dp(6),dp(8));setBackgroundResource(R.drawable.hall_panel) } else null
        if(liveLabel!=null)body.addView(liveLabel,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
        if(!fullMap)extra?.let { val h=(resources.displayMetrics.heightPixels/resources.displayMetrics.density*.66f).toInt().coerceIn(420,680);body.addView(it,LinearLayout.LayoutParams(-1,dp(h))) }
        val d = android.app.Dialog(this, android.R.style.Theme_Material_NoActionBar)
        d.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
        d.setContentView(root)
        activeDialog = d; d.setOnDismissListener { if(activeDialog === d) activeDialog = null; if(worldDialog===d)worldDialog=null; if(liveWindow?.dialog===d)liveWindow=null; if(operationsDialog===d){operationsDialog=null;operationMeters.clear()} }
        if(liveLabel!=null&&onDeadline!=null)liveWindow=LiveWindow(d,liveLabel,liveDeadline,onDeadline,liveFormatter)
        back.safeClick { d.dismiss(); backTo?.invoke() }; close.safeClick { d.dismiss() }
        d.setOnKeyListener { _, key, event ->
            if(key==android.view.KeyEvent.KEYCODE_BACK){
                if(event.action==android.view.KeyEvent.ACTION_UP && !event.isCanceled)safeUi("royal back"){d.dismiss();backTo?.invoke()}
                true
            } else false
        }
        help.safeClick { Toast.makeText(this,if(BuildConfig.BTT_LIVE_SERVER)tr("تُعتمد العمليات من خادم المملكة.","Operations are authorized by the kingdom server.")else tr("هذه معاينة محلية؛ لا اتصال بحسابات اللاعبين الآخرين.","Local preview; no connection to other players."),Toast.LENGTH_LONG).show() }
        if(fullMap && extra!=null){
            // Fixed equal-width primary actions. Secondary actions use the More menu.
            val actions=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
            for((i,entry) in entries.withIndex()){
                val button=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;background=royalTileBackground();setPadding(dp(2),dp(3),dp(2),dp(3));isFocusable=true;contentDescription=entry.first}
                val art=rowIcons.getOrNull(i)?.takeIf{it!=0} ?: actionArt(entry.first,title)
                button.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(26),dp(26)))
                button.addView(androidx.appcompat.widget.AppCompatTextView(this).apply{
                    text=entry.first;setTextColor(0xFFFFE6AD.toInt());gravity=Gravity.CENTER;maxLines=2;includeFontPadding=false
                    androidx.core.widget.TextViewCompat.setAutoSizeTextTypeUniformWithConfiguration(this,8,11,1,android.util.TypedValue.COMPLEX_UNIT_SP)
                },LinearLayout.LayoutParams(-1,dp(26)))
                actions.addView(button,LinearLayout.LayoutParams(0,dp(58),1f).apply{setMargins(dp(1),dp(2),dp(1),dp(2))})
                button.safeClick{d.dismiss();entry.second()}
            }
            column.addView(actions,LinearLayout.LayoutParams(-1,-2))
        } else if(tileMenu) {
            var pairRow:LinearLayout?=null
            for((i,entry) in entries.withIndex()) {
                if(i%2==0) {
                    val newRow=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; gravity=Gravity.TOP }
                    body.addView(newRow,LinearLayout.LayoutParams(-1,-2));pairRow=newRow
                }
                val tile=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; gravity=Gravity.CENTER; background=royalTileBackground(); setPadding(dp(8),dp(12),dp(8),dp(12)); isClickable=true; isFocusable=true }
                val art=rowIcons.getOrNull(i)?.takeIf{it!=0}?:actionArt(entry.first,title)
                tile.addView(ImageView(this).apply { setImageResource(art); scaleType=ImageView.ScaleType.FIT_CENTER; importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO },LinearLayout.LayoutParams(-1,dp(86)))
                tile.addView(TextView(this).apply { text=entry.first; textSize=14f; setTextColor(0xFFFFE6AD.toInt()); setTypeface(typeface,android.graphics.Typeface.BOLD); gravity=Gravity.CENTER; minHeight=dp(48); setPadding(dp(2),dp(4),dp(2),0) },LinearLayout.LayoutParams(-1,-2))
                pairRow?.addView(tile,LinearLayout.LayoutParams(0,-2,1f).apply { setMargins(dp(3),dp(4),dp(3),dp(4)) })
                tile.safeClick { d.dismiss(); entry.second() }
                if(i==entries.lastIndex && i%2==0)pairRow?.addView(View(this),LinearLayout.LayoutParams(0,1,1f))
            }
        } else for ((i,entry) in entries.withIndex()) {
            val row=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; gravity=Gravity.CENTER_VERTICAL; background=royalTileBackground(); setPadding(dp(9),dp(9),dp(9),dp(9)); isClickable=true; isFocusable=true }
            val art=rowIcons.getOrNull(i)?.takeIf { it!=0 } ?: actionArt(entry.first,title)
            row.addView(ImageView(this).apply { setImageResource(art); scaleType=ImageView.ScaleType.FIT_CENTER; importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO },LinearLayout.LayoutParams(dp(58),dp(72)))
            val stack=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setPadding(dp(8),0,dp(5),0) }
            row.addView(stack,LinearLayout.LayoutParams(0,-2,1f))
            val lines=entry.first.split('\n').filter { it.isNotBlank() }
            val heading=lines.firstOrNull()?:entry.first
            stack.addView(TextView(this).apply { text=heading; textSize=15f; setTextColor(0xFFFFD477.toInt()); setTypeface(typeface,android.graphics.Typeface.BOLD); gravity=Gravity.START; minHeight=dp(26) },LinearLayout.LayoutParams(-1,-2))
            for(line in lines.drop(1)) stack.addView(TextView(this).apply { text=line; textSize=12.5f; setTextColor(0xFFF2E3C6.toInt()); gravity=Gravity.START; setPadding(0,dp(3),0,dp(3)) },LinearLayout.LayoutParams(-1,-2))
            val ratios=Regex("([0-9]+)/([0-9]+)").findAll(entry.first).mapNotNull { m -> val n=m.groupValues[1].toLongOrNull();val total=m.groupValues[2].toLongOrNull();if(n!=null&&total!=null&&total>0) ((n.toDouble()/total).coerceIn(0.0,1.0)*100).toInt() else null }.toList()
            if(ratios.isNotEmpty()) stack.addView(ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply { max=100; progress=ratios.minOrNull()?:0; progressDrawable=resources.getDrawable(R.drawable.gold_progress_bar,theme); contentDescription=tr("أقل نسبة من المتطلبات", "Lowest requirement progress") },LinearLayout.LayoutParams(-1,dp(8)).apply { topMargin=dp(5) })
            row.addView(TextView(this).apply { text=if(LanguageManager.currentLang=="ar") "‹" else "›"; textSize=24f; gravity=Gravity.CENTER; setTextColor(0xFFE0BE72.toInt()); importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO },LinearLayout.LayoutParams(dp(16),-2))
            body.addView(row,LinearLayout.LayoutParams(-1,-2).apply { topMargin=dp(7) })
            row.safeClick { d.dismiss(); entry.second() }
        }
        d.show(); d.window?.apply { setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT)); setLayout(-1,-1); decorView.systemUiVisibility = this@CitySceneActivity.window.decorView.systemUiVisibility }
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(column) { view, insets ->
            val safe=insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout())
            view.setPadding(dp(5)+safe.left,dp(5)+safe.top,dp(5)+safe.right,dp(8)+safe.bottom); insets
        }
        androidx.core.view.ViewCompat.requestApplyInsets(column)
    }
    private val heroPortraits = listOf(R.drawable.img_hero_1,R.drawable.img_hero_2,R.drawable.img_hero_3,R.drawable.img_hero_4,R.drawable.img_hero_5,R.drawable.img_hero_6,R.drawable.img_hero_7,R.drawable.img_hero_8,R.drawable.img_hero_9,R.drawable.img_hero_10)
    private fun heroName(id:Int):String {
        val ar=listOf("صقر البيداء","ضرغام الليل","غضب الجبال","رعد الصحراء","سيف العاصفة","كاسر الأمواج","أميرة الحرب","ساحرة المجد","بطل المملكة","قائد المملكة")
        val en=listOf("Desert Falcon","Night Lion","Mountain Wrath","Desert Thunder","Storm Sword","Wave Breaker","War Princess","Glory Witch","Royal champion","Royal commander")
        return if(id in 1..10) tr(ar[id-1],en[id-1]) else tr("بطل","Hero")
    }
    private fun itemName(k:String):String {
        val names=mapOf("XP_BOOK" to tr("كتاب خبرة القائد","Commander XP book"),"HERO_XP_BOOK" to tr("كتاب خبرة البطل","Hero XP book"),"FORGE_MATERIAL" to tr("مادة تصنيع","Forge material"),"REFINE_MATERIAL" to tr("مادة صقل","Refining material"),"DEVELOPMENT_MEDAL" to tr("وسام التطوير","Development medal"))
        names[k]?.let { return it }
        val parts=k.split('_');val tail=parts.lastOrNull() ?: ""
        val duration=tail.dropLast(1)+" "+when(tail.lastOrNull()){'M'->tr("دقيقة","min");'H'->tr("ساعة","hr");'D'->tr("يوم","days");else->""}
        return when {
            k.startsWith("VIP_")->"VIP • $duration"
            k.startsWith("SHIELD_")->tr("درع حماية","Protection shield")+" • $duration"
            k.startsWith("SPEED_")->tr("تسريع","Speedup")+" "+when(parts.getOrNull(1)){"BUILD"->tr("البناء","building");"TRAIN"->tr("التدريب","training");"HEAL"->tr("العلاج","healing");"RESEARCH"->tr("الأبحاث","research");"PROMOTE"->tr("الترقية","promotion");else->tr("عام","general")}+" • $duration"
            else->k
        }
    }
    private fun itemIcon(k:String):Int=when {
        k=="XP_BOOK"->R.drawable.btt_art_commander_xp
        k=="HERO_XP_BOOK"->R.drawable.btt_art_xp
        k=="FORGE_MATERIAL"->R.drawable.btt_art_forge
        k=="REFINE_MATERIAL"->R.drawable.btt_art_refine
        k=="DEVELOPMENT_MEDAL"->R.drawable.btt_art_medal
        k=="SPEED_5M"->R.drawable.btt_tool_speed_5m
        k=="SPEED_15M"->R.drawable.btt_tool_speed_15m
        k=="SPEED_30M"->R.drawable.btt_tool_speed_30m
        k=="SPEED_1H"->R.drawable.btt_tool_speed_1h
        k=="SPEED_2H"->R.drawable.btt_tool_speed_2h
        k=="SPEED_8H"->R.drawable.btt_tool_speed_8h
        k=="SHIELD_8H"->R.drawable.btt_tool_shield_8h
        k=="SHIELD_24H"->R.drawable.btt_tool_shield_24h
        k=="SHIELD_3D"->R.drawable.btt_tool_shield_3d
        k=="SHIELD_7D"->R.drawable.btt_tool_shield_7d
        k=="VIP_1H"->R.drawable.btt_tool_vip_1h
        k=="VIP_8H"->R.drawable.btt_tool_vip_8h
        k=="VIP_24H"->R.drawable.btt_tool_vip_24h
        k=="VIP_3D"->R.drawable.btt_tool_vip_3d
        k=="VIP_7D"->R.drawable.btt_tool_vip_7d
        k=="VIP_30D"->R.drawable.btt_tool_vip_30d
        k=="SPEED_BUILD_15M"->R.drawable.btt_tool_speed_build_15m
        k=="SPEED_TRAIN_15M"->R.drawable.btt_tool_speed_train_15m
        k=="SPEED_HEAL_15M"->R.drawable.btt_tool_speed_heal_15m
        k=="SPEED_RESEARCH_15M"->R.drawable.btt_tool_speed_research_15m
        k=="SPEED_PROMOTE_15M"->R.drawable.btt_tool_speed_promote_15m
        k.startsWith("VIP_")->R.drawable.btt_art_vip
        k.startsWith("SHIELD_")->R.drawable.btt_art_shield
        k.startsWith("SPEED_")->R.drawable.btt_art_speed
        else->R.drawable.btt_art_bag
    }
    private fun civicArt(id:String):Int=when(id){
        "GRAIN_ROAD","HARVEST_CARAVAN","HARVEST"->R.drawable.btt_art_wheat_farm
        "IRON_GUILD","FOUNDRY_ORDER"->R.drawable.btt_art_iron_mine
        "ARTISAN_FAIR"->R.drawable.btt_art_forge
        "ROYAL_EXCHANGE"->R.drawable.btt_art_gold_mine
        "ROYAL_EXPORT"->R.drawable.btt_art_trade
        "SCHOLAR_CARAVAN","SCHOLAR_ORDER","SCHOLARS"->R.drawable.btt_art_wisdom
        "BUILDERS"->R.drawable.btt_art_project
        "HERO_SCHOOL"->R.drawable.btt_art_heroes
        "CAMP_SCHOOL"->R.drawable.btt_art_camp
        "EXPLORERS"->R.drawable.btt_art_world
        "CROWN_TREATY"->R.drawable.btt_art_governance
        else->R.drawable.btt_art_caravan
    }
    private fun resourceName(k: String) = when(k) { "wheat" -> tr("قمح", "Wheat"); "iron" -> tr("حديد", "Iron"); else -> tr("ذهب", "Gold") }
    private fun showWorld() {
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.WORLD); return }
        val snap=requireNotNull(snapshot)
        val home=snap.state.optJSONObject("home") ?: return
        val nodes=snap.derived.optJSONArray("localNodes") ?: org.json.JSONArray()
        val list=(0 until nodes.length()).mapNotNull { nodes.optJSONObject(it) }.filter { it.has("id") && it.has("x") && it.has("y") && it.has("roundTripMs") && it.has("amount") && it.has("resource") }
        val active=activeCaravans()
        selectedCaravanId=selectedCaravanId?.takeIf{id->active.any{it.optString("id")==id}} ?: active.firstOrNull()?.optString("id")
        val entries=mutableListOf<Pair<String,()->Unit>>()
        val arts=mutableListOf<Int>()
        fun add(name:String,art:Int,run:()->Unit){entries.add(name to run);arts.add(art)}
        add(tr("تحديث", "Refresh"),R.drawable.btt_art_operations){activeDialog?.dismiss();refresh { showWorld() }}
        add(tr("الموارد", "Resources"),R.drawable.btt_art_supply_wheat){showResourceDirectory(list)}
        if(active.isNotEmpty())add(tr("القوافل", "Caravans")+" ${active.size}/${caravanLimit()}",R.drawable.btt_art_caravan){showCaravanFleet()}
        else add(tr("الأطلس", "Atlas"),R.drawable.btt_art_world){showAdventures()}
        add(tr("التجارة", "Trade"),R.drawable.btt_art_trade){showTrade()}
        add(tr("المزيد", "More"),R.drawable.btt_art_governance){showWorldTools()}
        val names=listOf("wheat","iron","gold").associateWith{resourceName(it)}
        val map=OfflineWorldMap(this,home,list,active,{snap.serverMs+SystemClock.elapsedRealtime()-snap.receivedElapsedMs},names,{activeDialog?.dismiss()},worldAtlas) { ids ->
            safeUi("map site") {
                val selected=list.filter{it.optString("id") in ids}
                if(ids.size==1&&selected.size==1)showCaravanOptions(selected.first())
                else if(ids.size==1)worldAtlas?.byId(ids.first())?.let{showDistantWorldSite(it)}
                else {
                    val rows=ids.mapNotNull{id->
                        val n=selected.firstOrNull{it.optString("id")==id}
                        val site=worldAtlas?.byId(id)
                        when {
                            n!=null -> (resourceName(n.optString("resource"))+" • ${n.optInt("x")}, ${n.optInt("y")}") to {showCaravanOptions(n)}
                            site!=null -> (resourceName(site.resource)+" • ${site.x}, ${site.y}") to {showDistantWorldSite(site)}
                            else -> null
                        }
                    }
                    if(rows.isNotEmpty())royalChoices(tr("اختر الموقع","Choose site"),rows,backTo={showWorld()})
                }
            }
        }
        map.onGroundClick{x,y->safeUi("world tile"){
            val shared=android.content.Intent().setClassName(packageName,"com.zeekoltd.breakthethrones.SharedAllianceActivity")
                .putExtra("openWorld",true).putExtra("tileX",x).putExtra("tileY",y)
            val dialog=AlertDialog.Builder(this).setTitle(tr("قطعة أرض","Land tile")+" • $x,$y")
                .setMessage(tr("هذه خريطة شخصية. إدارة الأراضي والرايات والنقل المشترك متاحة في عالم التدريب المستقل.","This is the personal map. Shared land, banners and relocation are available in the separate practice world."))
                .setNegativeButton(tr("إغلاق","Close"),null)
            if(BuildConfig.BTT_OFFLINE_PREVIEW&&shared.resolveActivity(packageManager)!=null)dialog.setPositiveButton(tr("فتح الموقع المشترك","Open shared tile")){_,_->startActivity(shared)}
            dialog.show()
        }}
        val landmarks=worldLandmarkItems()
        map.setLandmarks(landmarks){id->safeUi("landmark"){focusedLandmarkId=id;openWorldLandmark(id)}}
        focusedLandmarkId=focusedLandmarkId?.takeIf{id->landmarks.any{it.id==id}}
        map.focusLandmark(focusedLandmarkId)
        if(worldResourceFilter=="landmarks"&&landmarks.isEmpty())worldResourceFilter=null
        map.restoreCamera(worldCamera,worldResourceFilter){pose,filter->worldCamera=pose;worldResourceFilter=filter}
        map.setAmbientEnabled(worldAmbient)
        map.setProvinceBorders(worldProvinceBorders)
        map.selectCaravan(selectedCaravanId)
        map.onCaravanClick{id->safeUi("caravan") {selectedCaravanId=id;showExpedition(id)}}
        val status=when {
            worldAtlas==null -> tr("الأطلس غير متاح • المواقع القريبة فقط","Atlas unavailable • nearby sites only")
            active.isEmpty() -> tr("اختر موقعًا • عالم محلي 1000 × 1000", "Select a site • local 1000 × 1000 world")
            else -> tr("القوافل الجارية", "Active caravans")+" ${active.size}/${caravanLimit()}"
        }
        royalChoices(tr("خريطة المملكة", "Kingdom map"),entries,detail=status,extra=worldMapPanel(map),rowIcons=arts,fullMap=true)
        worldDialog=activeDialog
    }
    private fun showProvinceWorks(selected:Int=0){
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.PROVINCES); return }
        val snap=requireNotNull(snapshot);val p=snap.derived.optJSONObject("provincePersonal")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val bounds=p.getJSONObject("bounds");val region=p.getInt("region")
        val head=councilCard(panel,R.drawable.btt_art_world,ProvincePresentation.region(region),
            bounds.getInt("minX").toString()+", "+bounds.getInt("minY")+" – "+bounds.getInt("maxX")+", "+bounds.getInt("maxY"),true)
        head.addView(storeLabel(tr("معاينة شخصية: مساهمة واحدة تكفي لبدء الإنشاء. الأقاليم المشتركة منفصلة في عالم التدريب.","Personal preview: one contribution starts construction. Shared provinces are separate in the practice world.")))
        val arr=p.getJSONArray("works");val works=(0 until arr.length()).map{arr.getJSONObject(it)}
        val index=selected.coerceIn(works.indices);val w=works[index];val id=w.getString("id")
        val intro=councilCard(panel,ProvincePresentation.art(id),ProvincePresentation.work(id),ProvincePresentation.property(w.getString("property")))
        intro.addView(storeLabel(tr("كل مرحلة مستلمة تمنح خاصية دائمة 1%، حتى 4% لهذا المسار.","Each claimed stage grants a permanent 1% property, up to 4% for this track.")))
        val stages=w.getJSONArray("stages")
        var deadline=0L
        for(i in 0 until stages.length()){
            val st=stages.getJSONObject(i);val tier=st.getInt("tier");val phase=st.getString("phase")
            val card=councilCard(panel,ProvincePresentation.art(id),tr("المرحلة","Stage")+" "+tier,ProvincePresentation.phase(phase),st.getBoolean("canClaim"))
            val funded=st.getLong("fundedOrders");val target=st.getLong("target")
            card.addView(storeLabel(tr("المساهمات","Contributions")+" $funded/$target"));councilProgress(card,funded,target)
            card.addView(storeLabel(tr("القلعة","Castle")+" "+st.getInt("castle")+" • "+tr("المملكة","Realm")+" "+st.getInt("realm")))
            val activity=st.getLong("activity")
            card.addView(requirementCard(ProvincePresentation.art(id),ProvincePresentation.activity(w.getString("counter")),st.getLong("activityProgress"),activity))
            card.addView(storeLabel(tr("مؤونة المشروع","Project supplies"),14f,true));card.addView(rewardPanel(JSONObject().put("resources",st.getJSONObject("cost")),true))
            card.addView(storeLabel(tr("مدة الإنشاء","Construction time")+" "+timer(st.getLong("durationMs"))))
            card.addView(storeLabel(tr("الاستحقاق","Entitlement"),14f,true));card.addView(rewardPanel(st.getJSONObject("reward")))
            val own=st.optJSONObject("own")
            if(own!=null){
                if(!own.isNull("claimedAtMs"))card.addView(storeLabel(tr("استلمت المكافأة وفعلت الخاصية.","Reward claimed and property activated.")))
                else if(st.getBoolean("canClaim"))councilButton(card,tr("استلام الاستحقاق","Claim entitlement")){
                    quote(action("CLAIM_LOCAL_PROVINCE","work" to id,"tier" to tier),ProvincePresentation.work(id)){showProvinceWorks(index)}
                }
                else {
                    val end=st.getLong("readyAtMs")
                    if(end>0L&&snap.remainingMs(end)>0L){
                        card.addView(storeLabel(tr("المتبقي: ","Remaining: ")+timer(snap.remainingMs(end))))
                        if(deadline==0L||end<deadline)deadline=end
                    } else councilButton(card,tr("تحديث الحالة","Refresh state")){refresh{showProvinceWorks(index)}}
                }
            } else {
                val blockers=st.getJSONArray("blockers")
                for(k in 0 until blockers.length())card.addView(storeLabel(ProvincePresentation.blocker(blockers.getString(k)),11f))
                councilButton(card,tr("معاينة المساهمة","Preview contribution"),st.getBoolean("canPledge")){
                    quote(action("PLEDGE_LOCAL_PROVINCE","work" to id,"tier" to tier),ProvincePresentation.work(id)){showProvinceWorks(index)}
                }
            }
        }
        councilButton(panel,tr("خزانة الاستحقاقات","Reward treasury")){showCourtRewards(2)}
        royalChoices(tr("ديوان الأقاليم","Province council"),emptyList(),topContent=royalTabs(works.map{ProvincePresentation.work(it.getString("id"))},index){showProvinceWorks(it)},customContent=panel,
            backTo={showWorldTools()},liveDeadline=deadline,onDeadline={showProvinceWorks(index)})
    }
    private fun showLogistics(selected:Int?=null){
        val snap=requireNotNull(snapshot)
        val data=snap.derived.optJSONObject("logistics") ?: return
        val regions=data.optJSONArray("regions") ?: return
        val index=(selected ?: data.optInt("homeRegion")).coerceIn(0,15)
        val r=regions.getJSONObject(index)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val header=councilCard(panel,R.drawable.btt_art_caravan,tr("شبكة الإمداد الإقليمية","Regional logistics"),tr("مدى القوافل","Caravan range")+" "+data.optInt("range"))
        header.addView(storeLabel(tr("كل مستوى في إقليم القلعة يوسع المدى 24 وحدة. طرق القوافل المستلمة تخفض زمن السير 2% لكل مرحلة.","Each home station level adds 24 range. Claimed home roads reduce travel time 2% per stage.")))
        header.addView(storeLabel(tr("تخفيض زمن الطرق","Road travel reduction")+" "+(data.optInt("roadLevels")*2)+"%"))
        val choices=(0 until regions.length()).map{ i -> ProvincePresentation.region(i)+" • "+regions.getJSONObject(i).optInt("level")+"/4"+(if(regions.getJSONObject(i).optBoolean("reachable")) "" else " • "+tr("بعيد","Distant")) }
        councilButton(header,tr("اختيار الإقليم","Choose province")){
            royalChoices(tr("محطات الأقاليم","Regional stations"),choices.mapIndexed{i,label->label to {showLogistics(i)}},rowIcons=choices.map{R.drawable.btt_art_caravan},backTo={showLogistics(index)})
        }
        val c=councilCard(panel,R.drawable.btt_art_caravan,ProvincePresentation.region(index),tr("مستوى المحطة","Station level")+" "+r.optInt("level")+"/4",index==data.optInt("homeRegion"))
        if(!r.optBoolean("reachable"))c.addView(storeLabel(tr("خارج المدى الجغرافي الحالي","Outside current geographic range")))
        councilProgress(c,r.optLong("level"),4L)
        c.addView(storeLabel(tr("خفض زمن السير","Travel reduction")+" "+r.optInt("travelReduction")+"% • "+tr("زيادة الحمولة","Cargo bonus")+" "+r.optInt("cargoBonus")+"%"))
        for(k in listOf("wheat","iron","gold")){
            c.addView(storeLabel(resourceName(k)+" • "+tr("رحلات","Trips")+" "+r.getJSONObject("trips").optLong(k)+" • "+tr("حمولة مستلمة","Delivered")+" "+r.getJSONObject("delivered").optLong(k)))
        }
        val q=r.optJSONObject("next")
        if(q!=null){
            val next=councilCard(panel,R.drawable.btt_art_project,tr("ترقية المحطة","Station upgrade"),tr("المستوى","Level")+" "+q.optInt("level"))
            next.addView(requirementCard(R.drawable.btt_art_castle,tr("القلعة","Castle"),snap.state.getJSONObject("buildings").optLong("CASTLE"),q.optLong("castle")))
            next.addView(requirementCard(R.drawable.btt_art_caravan,tr("خان القوافل","Caravanserai"),snap.state.optJSONObject("heritage")?.optLong("CARAVANSERAI") ?: 0L,q.optLong("inn")))
            next.addView(requirementCard(R.drawable.btt_art_caravan,tr("رحلات مكتملة بحمولة","Completed loaded trips"),r.optLong("totalTrips"),q.optLong("trips")))
            next.addView(requirementCard(R.drawable.btt_art_trade,tr("أنواع الموارد","Resource types"),r.optLong("types"),q.optLong("types")))
            next.addView(requirementCard(R.drawable.btt_art_granary,tr("إجمالي الحمولة المستلمة","Total delivered"),r.optLong("totalDelivered"),q.optLong("delivered")))
            next.addView(rewardPanel(JSONObject().put("resources",q.getJSONObject("cost")),true))
            next.addView(storeLabel(tr("مدة الإنشاء","Construction time")+" "+timer(q.optLong("durationMs"))))
            if(q.optBoolean("busy"))next.addView(storeLabel(tr("توجد محطة قيد الإنشاء","A station is under construction")))
            if(!q.optBoolean("affordable"))next.addView(storeLabel(tr("الموارد غير كافية","Insufficient resources")))
            councilButton(next,tr("معاينة الترقية","Preview upgrade"),q.optBoolean("eligible")){
                quote(action("UPGRADE_LOGISTICS_STATION","region" to index),ProvincePresentation.region(index)){showLogistics(index)}
            }
        }
        val j=r.optJSONObject("job")
        if(j!=null){
            c.addView(storeLabel(tr("المتبقي","Remaining")+" "+timer(snap.remainingMs(j.optLong("endsAtMs")))))
            councilButton(c,tr("إدارة البناء","Manage construction")){showOperationDetail(j,ProvincePresentation.region(index))}
        }
        councilButton(panel,tr("إقليم القلعة","Home province")){showLogistics(data.optInt("homeRegion"))}
        councilButton(panel,tr("العودة للقوافل","Caravan fleet")){showCaravanFleet()}
        royalChoices(tr("محطات القوافل","Caravan stations"),emptyList(),customContent=panel,backTo={showWorldTools()},
            liveDeadline=j?.optLong("endsAtMs") ?: 0L,onDeadline={showLogistics(index)})
    }
    private fun showFrontier(region:Int?=null){
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.FRONTIER); return }
        val snap=requireNotNull(snapshot);val data=snap.derived.optJSONObject("frontier") ?: return
        val rs=data.optJSONArray("regions") ?: return
        val home=snap.state.optJSONObject("home") ?: return
        val index=(region ?: (home.optInt("y")/250*4+home.optInt("x")/250)).coerceIn(0,15)
        val r=rs.getJSONObject(index);val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val head=councilCard(panel,R.drawable.btt_art_world,tr("ديوان المهام الميدانية","Regional commissions"),tr("الإنجازات","Completed")+" "+data.optInt("totalCompleted")+"/48")
        val names=(0 until rs.length()).map{i->val v=rs.getJSONObject(i);ProvincePresentation.region(i)+" • "+v.optInt("completed")+"/3"+(if(v.isNull("site")) " • "+tr("بعيد","Distant") else "")}
        councilButton(head,tr("اختيار الإقليم","Choose province")){royalChoices(tr("الأقاليم","Provinces"),names.mapIndexed{i,label->label to {showFrontier(i)}},rowIcons=names.map{R.drawable.btt_art_world},backTo={showFrontier(index)})}
        val active=data.optJSONObject("active")
        var phaseLabel:TextView?=null
        val now=snap.serverMs+SystemClock.elapsedRealtime()-snap.receivedElapsedMs
        if(active!=null){
            val ac=councilCard(panel,R.drawable.btt_art_legion,FrontierPresentation.title(active.optInt("tier")),ProvincePresentation.region(active.optInt("region")))
            val arrival=active.optLong("arrivesAtMs");val workEnd=active.optLong("workEndsAtMs");val end=active.optLong("endsAtMs")
            val phaseView=storeLabel(FrontierPresentation.phase(now,arrival,workEnd,end)+" • "+timer(snap.remainingMs(end)));phaseLabel=phaseView;ac.addView(phaseView)
            ac.addView(storeLabel(tr("التشكيل","Formation")+" "+active.optInt("slot")+" • "+tr("نقاط المهمة المثبتة","Locked score")+" "+active.getJSONObject("terms").optLong("score")))
            councilButton(ac,tr("عرض الوجهة على الخريطة","Locate destination")){worldCamera=WorldCameraPose(active.optInt("x").toFloat(),active.optInt("y").toFloat(),1f);showWorld()}
            councilButton(ac,tr("معاينة الإلغاء","Preview cancellation"),now<end){quote(action("CANCEL_FRONTIER","jobId" to active.optString("id")),FrontierPresentation.title(active.optInt("tier"))){showFrontier(index)}}
        } else if(data.optLong("retryAtMs")>now)head.addView(storeLabel(tr("فترة الاستراحة","Retry cooldown")+" "+timer(snap.remainingMs(data.optLong("retryAtMs")))))
        val site=r.optJSONObject("site")
        val regionCard=councilCard(panel,R.drawable.btt_art_world,ProvincePresentation.region(index),tr("المراحل المنجزة","Completed stages")+" "+r.optInt("completed")+"/3",true)
        councilProgress(regionCard,r.optLong("completed"),3L)
        if(site!=null)councilButton(regionCard,tr("موقع المهمة","Commission site")+" • "+site.optInt("x")+", "+site.optInt("y")){worldCamera=WorldCameraPose(site.optInt("x").toFloat(),site.optInt("y").toFloat(),1f);showWorld()}
        else regionCard.addView(storeLabel(tr("لا موقع ضمن مدى الإمداد الحالي","No site within current logistics range")))
        val stages=r.getJSONArray("stages")
        for(i in 0 until stages.length()){
            val st=stages.getJSONObject(i);val tier=st.optInt("tier");val e=st.optJSONObject("earned")
            val c=councilCard(panel,R.drawable.btt_art_legion,FrontierPresentation.title(tier),tr("المرحلة","Stage")+" "+tier,e!=null)
            c.addView(storeLabel(tr("القلعة","Castle")+" "+st.optInt("castle")+" • "+tr("المملكة","Realm")+" "+st.optInt("realm")))
            c.addView(storeLabel(tr("الحد الأدنى للوحدات","Minimum units")+" "+st.optInt("units")+" • "+tr("نقاط النجاح","Success score")+" "+st.optLong("score")))
            if(e!=null){
                c.addView(storeLabel(FrontierPresentation.status(e.optString("status"))+" • "+e.optLong("score")+" • "+tr("إلى العلاج","In care")+" "+e.optInt("wounded")))
                if(!e.optBoolean("claimed")){
                    c.addView(rewardPanel(st.getJSONObject("reward")))
                    councilButton(c,tr("استلام الاستحقاق","Claim entitlement")){quote(action("CLAIM_FRONTIER","region" to index,"tier" to tier),FrontierPresentation.title(tier)){showFrontier(index)}}
                } else c.addView(storeLabel(tr("تم استلام الاستحقاق","Entitlement claimed")))
                continue
            }
            c.addView(rewardPanel(JSONObject().put("resources",st.getJSONObject("cost")),true))
            c.addView(rewardPanel(st.getJSONObject("reward")))
            val route=st.optJSONObject("route")
            if(route!=null)c.addView(storeLabel(tr("زمن السير ذهابًا وإيابًا","Round-trip travel")+" "+timer(route.optLong("travelMs")*2L)+" • "+tr("المهمة","Commission")+" "+timer(route.optLong("workMs"))))
            if(i!=r.optInt("completed"))continue
            val fs=st.getJSONArray("formations")
            for(j in 0 until fs.length()){
                val f=fs.getJSONObject(j);val slot=f.optInt("slot")
                val points=f.optLong("score")
                c.addView(storeLabel(tr("التشكيل","Formation")+" "+slot+" • "+f.optInt("count")+" • "+points+"/"+st.optLong("score")))
                councilProgress(c,points,st.optLong("score"))
                val bs=f.getJSONArray("blockers")
                for(k in 0 until bs.length())c.addView(storeLabel(FrontierPresentation.blocker(bs.getString(k)),11f))
                if(f.optBoolean("eligible"))councilButton(c,(if(f.optString("expected")=="SUCCESS")tr("معاينة الانطلاق","Preview departure") else tr("معاينة محاولة غير كافية النقاط","Preview below-target attempt"))+" • "+slot){
                    quote(action("START_FRONTIER","region" to index,"tier" to tier,"slot" to slot),FrontierPresentation.title(tier)){showFrontier(index)}
                }
            }
        }
        councilButton(panel,tr("إعداد التشكيلات","Manage formations")){showFormations()}
        val history=data.optJSONArray("history")
        if(history!=null&&history.length()>0){
            val c=councilCard(panel,R.drawable.btt_art_mail,tr("تقارير المهام","Commission reports"),tr("آخر النتائج","Recent results"))
            for(i in (0 until history.length()).reversed()){
                val e=history.getJSONObject(i);if(e.optInt("region")!=index)continue
                c.addView(storeLabel(FrontierPresentation.title(e.optInt("tier"))+" • "+FrontierPresentation.status(e.optString("status"))+" • "+e.optLong("score")))
            }
        }
        val end=active?.optLong("endsAtMs") ?: data.optLong("retryAtMs")
        royalChoices(tr("المهام الميدانية","Regional commissions"),emptyList(),customContent=panel,backTo={showWorldTools()},
            liveDeadline=if(end>now)end else 0L,onDeadline={showFrontier(index)},liveFormatter={left->
                if(active!=null){
                    val tickNow=snap.serverMs+SystemClock.elapsedRealtime()-snap.receivedElapsedMs
                    phaseLabel?.text=FrontierPresentation.phase(tickNow,active.optLong("arrivesAtMs"),active.optLong("workEndsAtMs"),active.optLong("endsAtMs"))+" • "+timer(left)
                }
                tr("المتبقي","Remaining")+" "+timer(left)
            })
    }
    private fun showWorldTools(){
        val rows=mutableListOf<Pair<String,()->Unit>>(tr("أطلس المملكة","Kingdom atlas") to {showAdventures()},tr("مركز العمليات","Operations") to {showOperations()},tr("سجل الرحلات","Journey journal") to {showExpeditionJournal()},tr("ديوان العمران","Civic works") to {showHeritage()})
        val icons=mutableListOf(R.drawable.btt_art_world,R.drawable.btt_art_operations,R.drawable.btt_art_mail,R.drawable.btt_art_project)
        rows.add(tr("ديوان الأقاليم","Province council") to {showProvinceWorks()});icons.add(R.drawable.btt_art_governance)
        if(worldAtlas!=null){
            rows.add(tr("إحداثيات المملكة","Kingdom coordinates") to {showWorldCoordinates()});icons.add(R.drawable.btt_art_world)
            if(worldLandmarkItems().isNotEmpty()){rows.add(tr("دليل المعالم على الخريطة","Map landmark directory") to {showWorldLandmarkDirectory()});icons.add(R.drawable.btt_art_world)}
        }
        rows.add((if(worldProvinceBorders)tr("إخفاء حدود الأقاليم","Hide province borders") else tr("إظهار حدود الأقاليم","Show province borders")) to {worldProvinceBorders=!worldProvinceBorders;showWorld()});icons.add(R.drawable.btt_art_world)
        rows.add(tr("المهام الميدانية","Regional commissions") to {showFrontier()});icons.add(R.drawable.btt_art_legion)
        rows.add(tr("شبكة الإمداد","Logistics network") to {showLogistics()});icons.add(R.drawable.btt_art_caravan)
        rows.add(tr("إدارة القوافل","Manage caravans") to {showCaravanFleet()});icons.add(R.drawable.btt_art_caravan)
        rows.add((if(worldAmbient)tr("إيقاف المؤثرات","Reduce motion") else tr("تشغيل المؤثرات","Enable motion")) to {
            worldAmbient=!worldAmbient;getSharedPreferences("btt_offline_world_ui",Context.MODE_PRIVATE).edit().putBoolean("ambient",worldAmbient).apply();showWorld()
        });icons.add(R.drawable.btt_art_world)
        royalChoices(tr("شؤون العالم","World services"),rows,rowIcons=icons,tileMenu=true,backTo={showWorld()})
    }
    private fun worldMapPanel(map:OfflineWorldMap):View {
        val root=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        val filters=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; gravity=Gravity.CENTER }
        val tools=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; gravity=Gravity.CENTER }
        fun button(row:LinearLayout,label:String,art:Int,click:()->Unit):TextView {
            val v=androidx.appcompat.widget.AppCompatTextView(this).apply {
                text=label; textSize=11f; gravity=Gravity.CENTER;
                androidx.core.widget.TextViewCompat.setAutoSizeTextTypeUniformWithConfiguration(this,8,11,1,android.util.TypedValue.COMPLEX_UNIT_SP); setTextColor(0xFFFFE6AD.toInt()); setBackgroundResource(R.drawable.hall_panel); minHeight=dp(38); includeFontPadding=false; maxLines=1; isFocusable=true
                if(art!=0) { val drawable=androidx.appcompat.content.res.AppCompatResources.getDrawable(this@CitySceneActivity,art); drawable?.setBounds(0,0,dp(19),dp(19)); setCompoundDrawables(null,drawable,null,null) }
                safeClick { if(row===filters){for(i in 0 until row.childCount)row.getChildAt(i).alpha=.65f;alpha=1f};click() }
            }
            row.addView(v,LinearLayout.LayoutParams(0,-2,1f).apply { setMargins(dp(2),dp(2),dp(2),dp(2)) });return v
        }
        button(filters,tr("الكل","All"),R.drawable.btt_art_world){map.filterResource(null)}
        button(filters,resourceName("wheat"),R.drawable.ic_resource_wheat){map.filterResource("wheat")}
        button(filters,resourceName("iron"),R.drawable.ic_resource_iron){map.filterResource("iron")}
        button(filters,resourceName("gold"),R.drawable.ic_resource_gold){map.filterResource("gold")}
        if(worldAtlas!=null)button(filters,tr("المعالم","Landmarks"),R.drawable.btt_art_world){map.filterResource("landmarks")}
        val filterIndex=listOf(null,"wheat","iron","gold","landmarks").indexOf(map.selectedResource()).coerceAtLeast(0)
        for(i in 0 until filters.childCount)filters.getChildAt(i).alpha=if(i==filterIndex)1f else .65f
        button(tools,"−",0){map.changeZoom(.8f)}
        button(tools,tr("قلعتي","Home"),R.drawable.btt_art_castle){map.centerHome()}
        if(worldAtlas!=null)button(tools,tr("إحداثيات","Coordinates"),R.drawable.btt_art_world){showWorldCoordinates()}
        if(activeCaravans().isNotEmpty()){
            var following=false
            val followButton=button(tools,tr("تتبّع","Follow"),R.drawable.btt_art_caravan){map.setCaravanFollow(!following)}
            map.setCaravanFollow(false){enabled->following=enabled;followButton.text=if(enabled)tr("إيقاف","Stop") else tr("تتبّع","Follow");followButton.alpha=if(enabled)1f else .78f}
        }
        button(tools,"+",0){map.changeZoom(1.25f)}
        root.addView(filters,LinearLayout.LayoutParams(-1,-2));root.addView(map,LinearLayout.LayoutParams(-1,0,1f));root.addView(tools,LinearLayout.LayoutParams(-1,-2));return root
    }
    private fun focusWorldCaravan(id:String?=selectedCaravanId) {
        val snap=requireNotNull(snapshot);val e=activeCaravans().firstOrNull{it.optString("id")==id} ?: activeCaravans().firstOrNull() ?: return showWorld()
        selectedCaravanId=e.optString("id")
        val h=snap.state.getJSONObject("home")
        if(cityRoute!=null){
            val focus=KingdomFocus(h.getString("realm"),e.getInt("x"),e.getInt("y"))
            openShared(PreviewCityRoute.Section.WORLD,focus);return
        }
        val home=WorldPoint(h.optInt("x",500).toFloat(),h.optInt("y",500).toFloat())
        val target=worldAtlas?.at(e.optInt("x"),e.optInt("y"))?.visualPoint ?: WorldPoint(e.optInt("x").toFloat(),e.optInt("y").toFloat())
        val timeline=CaravanTimeline(e.optLong("startsAtMs"),e.optLong("arrivesAtMs"),e.optLong("gatherEndsAtMs",e.optLong("arrivesAtMs")+60000L),e.optLong("endsAtMs"))
        val now=snap.serverMs+SystemClock.elapsedRealtime()-snap.receivedElapsedMs
        val position=worldCaravanFocus(home,target,timeline,now)
        worldCamera=WorldCameraPose(position.x,position.y,worldCamera?.zoom ?: 1f)
        showWorld()
    }
    private fun showDistantWorldSite(site:WorldMapSite) {
        val home=requireNotNull(snapshot).state.getJSONObject("home")
        val distance=maxOf(kotlin.math.abs(site.x-home.optInt("x")),kotlin.math.abs(site.y-home.optInt("y")))
        val text=tr("الإحداثيات الأصلية","Canonical coordinates")+": ${site.x}, ${site.y}\n"+
            tr("المسافة بوحدات العالم","Distance in world units")+": $distance\n"+
            tr("هذا الموقع ظاهر للاستعراض فقط. لا توجد قافلة متاحة له وفق نطاق المحرك الحالي. لا يتغير رصيدك عند زيارته.","This site is visible for browsing only. No caravan is available under the current engine range. Visiting does not change your balance.")
        royalChoices(resourceName(site.resource),listOf(tr("العودة إلى الخريطة","Back to map") to {showWorld()}),resourceSiteArt(site.resource),text,backTo={showWorld()})
    }
    private fun showWorldCoordinates() {
        val home=requireNotNull(snapshot).state.getJSONObject("home")
        val current=worldCamera ?: WorldCameraPose(home.optInt("x",500).toFloat(),home.optInt("y",500).toFloat(),1f)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(8),dp(8),dp(8),dp(8))}
        panel.addView(storeLabel(tr("انتقل إلى أي نقطة في المملكة التجريبية (0–999). لا ينقل هذا قلعتك.","Browse any point in the local kingdom (0–999). This does not relocate your castle."),13f))
        fun field(axis:String,value:Int):EditText {
            panel.addView(storeLabel(axis,13f,true))
            return EditText(this).apply {
                inputType=android.text.InputType.TYPE_CLASS_NUMBER
                setText(value.toString());setSingleLine(true);setTextColor(0xFFFFE6AD.toInt());hint="0–999"
                contentDescription=axis;layoutDirection=View.LAYOUT_DIRECTION_LTR
                panel.addView(this,LinearLayout.LayoutParams(-1,-2))
            }
        }
        val x=field("X",current.x.toInt());val y=field("Y",current.y.toInt())
        worldAtlas?.let{atlas->
            val overview=WorldAtlasOverviewView(this,atlas,WorldPoint(home.optInt("x",500).toFloat(),home.optInt("y",500).toFloat()),WorldPoint(current.x,current.y)){px,py->x.setText(px.toString());y.setText(py.toString())}
            overview.contentDescription=tr("نظرة عامة؛ اضغط لاختيار الإحداثيات","Realm overview; tap to choose coordinates")
            overview.setLandmarks(worldLandmarkItems())
            val homePoint=WorldPoint(home.optInt("x",500).toFloat(),home.optInt("y",500).toFloat())
            val local=atlasWindow(homePoint,true).normalized(WorldPoint(current.x,current.y))!=null
            overview.setLocalMode(local)
            val tabsHost=FrameLayout(this)
            fun displayTabs(mode:Int){
                tabsHost.removeAllViews()
                tabsHost.addView(royalTabs(listOf(tr("محيط القلعة","Castle region"),tr("كل المملكة","Entire realm")),mode){next->overview.setLocalMode(next==0);displayTabs(next)},FrameLayout.LayoutParams(-1,-2))
            }
            displayTabs(if(local)0 else 1)
            panel.addView(tabsHost,0)
            panel.addView(overview,1,LinearLayout.LayoutParams(-1,dp(250)))
            panel.addView(storeLabel(tr("الدائرة الزرقاء: القلعة • المعيّن: معلم • الحلقة الفاتحة: النقطة المختارة","Blue circle: castle • diamond: landmark • light ring: selected point"),11f,true),2)
        }
        val button=storeLabel(tr("انتقال الكاميرا","Go to coordinates"),15f,true).apply{background=royalTileBackground(true);minHeight=dp(44)}
        button.safeClick {
            val px=parseWorldCoordinate(x.text.toString());val py=parseWorldCoordinate(y.text.toString())
            if(px==null||py==null){if(px==null)x.error=tr("من 0 إلى 999","0 to 999");if(py==null)y.error=tr("من 0 إلى 999","0 to 999")}
            else {worldCamera=WorldCameraPose(px.toFloat(),py.toFloat(),current.zoom);showWorld()}
        }
        panel.addView(button,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
        royalChoices(tr("إحداثيات المملكة","Kingdom coordinates"),emptyList(),customContent=panel,backTo={showWorld()})
    }
    private fun resourceSiteArt(resource:String):Int=when(resource){"wheat"->R.drawable.img_node_wheat;"iron"->R.drawable.img_node_iron;else->R.drawable.img_node_gold}
    private fun caravanName(mode:String):String=when(mode){"MERCHANT"->tr("قافلة التجار","Merchant caravan");"ROYAL"->tr("القافلة الملكية","Royal caravan");else->tr("قافلة صغيرة","Small caravan")}
    private fun showResourceDirectory(list:List<JSONObject>,resourceIndex:Int=0,sortIndex:Int=0) {
        val snap=requireNotNull(snapshot)
        val balances=snap.state.getJSONObject("resources")
        val kinds=listOf(null,"wheat","iron","gold")
        val resource=kinds.getOrNull(resourceIndex)
        fun available(n:JSONObject):List<JSONObject>{
            val a=n.optJSONArray("caravans") ?: org.json.JSONArray()
            return (0 until a.length()).mapNotNull{a.optJSONObject(it)}.filter{q->
                val cost=q.optJSONObject("cost") ?: JSONObject()
                q.optBoolean("unlocked")&&listOf("wheat","iron","gold").all{balances.optLong(it)>=cost.optLong(it)}
            }
        }
        fun rate(n:JSONObject,q:JSONObject):Double= cargoRate(q.optLong("amount"),(q.optJSONObject("cost")?:JSONObject()).optLong(n.optString("resource")),q.optLong("roundTripMs")) ?: 0.0
        // Compare only like-for-like resources; never rank gold against wheat by raw count.
        val candidates=list.filter{resource==null||it.optString("resource")==resource}
        val choices=candidates.associate { n->n.optString("id") to available(n) }
        fun optionsFor(n:JSONObject)=choices[n.optString("id")].orEmpty()
        val ordered=when(sortIndex){
            1->if(resource==null)candidates.sortedWith(compareBy<JSONObject>{it.optString("resource")}.thenByDescending{n->optionsFor(n).maxOfOrNull{rate(n,it)}?:0.0}) else candidates.sortedByDescending{n->optionsFor(n).maxOfOrNull{rate(n,it)}?:0.0}
            2->if(resource==null)candidates.sortedWith(compareBy<JSONObject>{it.optString("resource")}.thenByDescending{n->optionsFor(n).maxOfOrNull{it.optLong("amount")}?:0L}) else candidates.sortedByDescending{n->optionsFor(n).maxOfOrNull{it.optLong("amount")}?:0L}
            else->candidates.sortedBy{it.optLong("roundTripMs",Long.MAX_VALUE)}
        }
        val tabs=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        tabs.addView(royalTabs(listOf(tr("الكل","All"),resourceName("wheat"),resourceName("iron"),resourceName("gold")),resourceIndex){showResourceDirectory(list,it,sortIndex)})
        tabs.addView(royalTabs(listOf(tr("الأقرب","Nearest"),tr("المعدل في الساعة","Per hour"),tr("أكبر حمولة","Largest cargo")),sortIndex){showResourceDirectory(list,resourceIndex,it)})
        val rows=ordered.map{n->
            val options=optionsFor(n);val best=if(sortIndex==2)options.maxByOrNull{it.optLong("amount")} else options.maxByOrNull{rate(n,it)}
            val details=if(best==null)tr("لا قافلة متاحة وفق الموارد الحالية","No affordable caravan") else "${caravanName(best.optString("mode"))} • ${best.optLong("amount")}\n${tr("المدة","Duration")}: ${timer(best.optLong("roundTripMs"))} • ${tr("صافي المورد/ساعة","Net resource/hour")}: ${String.format(Locale.US,"%.1f",rate(n,best))}"
            "${resourceName(n.optString("resource"))} • (${n.optInt("x")}, ${n.optInt("y")})\n$details" to {showCaravanOptions(n)}
        }
        royalChoices(tr("دليل الموارد","Resource directory"),rows,detail=(if(ordered.isEmpty())tr("لا توجد مواقع من هذا النوع ضمن المنطقة المعروضة.\n","No sites of this type in the displayed area.\n") else "")+tr("المعدل في الساعة يخص المورد المختار فقط؛ لا يحوّل مؤونة القمح والحديد إلى ذهب. اختر الموقع لمراجعة التكلفة الكاملة.","Hourly rate is for the selected resource only; supplies are not converted into gold. Open a site to review all costs."),rowIcons=ordered.map{resourceSiteArt(it.optString("resource"))},topContent=tabs,backTo={showWorld()})
    }
    private fun showCaravanOptions(node:JSONObject){
        val snap=requireNotNull(snapshot)
        val resource=node.optString("resource")
        val options=node.optJSONArray("caravans") ?: org.json.JSONArray()
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(ImageView(this).apply{setImageResource(resourceSiteArt(resource));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(115)))
        panel.addView(storeLabel("${resourceName(resource)} • (${node.optInt("x")}, ${node.optInt("y")})",16f,true))
        councilButton(panel,tr("مهام هذا الإقليم","Regional commissions")){showFrontier(node.optInt("y")/250*4+node.optInt("x")/250)}
        val fleet=activeCaravans();val hasActive=fleet.size>=caravanLimit();val siteBusy=fleet.any{it.optString("nodeId")==node.optString("id")}
        panel.addView(storeLabel("${tr("القوافل الجارية","Active caravans")} ${fleet.size}/${caravanLimit()}",13f,true))
        if(hasActive)panel.addView(storeLabel(tr("جميع خانات القوافل مشغولة.","All caravan slots are occupied."),13f))
        if(siteBusy)panel.addView(storeLabel(tr("توجد قافلة لك في هذا الموقع.","One of your caravans already uses this site."),13f))
        for(i in 0 until options.length()){
            val q=options.optJSONObject(i) ?: continue
            val mode=q.optString("mode")
            val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(8),dp(8),dp(8),dp(8));background=royalTileBackground()}
            card.addView(ImageView(this).apply{setImageResource(R.drawable.btt_art_caravan);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(66)))
            card.addView(storeLabel(caravanName(mode),16f,true))
            q.optJSONObject("profile")?.let{p->card.addView(storeLabel(tr("خفض زمن السير","Travel reduction")+" "+(5*p.optInt("stationLevel")+2*p.optInt("roadLevels"))+"% • "+tr("زيادة الحمولة","Cargo bonus")+" "+(5*p.optInt("stationLevel"))+"%"))}
            card.addView(requirementCard(R.drawable.btt_art_castle,tr("مستوى القلعة","Castle level"),snap.state.getJSONObject("buildings").optLong("CASTLE"),q.optLong("castle")))
            if(q.optInt("inn")>0)card.addView(requirementCard(R.drawable.btt_art_caravan,tr("خان القوافل","Caravanserai"),snap.state.optJSONObject("heritage")?.optLong("CARAVANSERAI")?:0L,q.optLong("inn")))
            card.addView(storeLabel(tr("الحمولة عند العودة","Cargo on return"),13f,true))
            card.addView(rewardPanel(JSONObject().put("resources",JSONObject().put(resource,q.optLong("amount")))))
            val costs=q.optJSONObject("cost") ?: JSONObject()
            card.addView(storeLabel(if(costs.optLong("wheat")+costs.optLong("iron")==0L)tr("بدون تكلفة","No cost") else tr("مؤونة القافلة","Caravan supplies"),13f,true))
            card.addView(rewardPanel(JSONObject().put("resources",costs),true))
            val net=q.optLong("amount")-costs.optLong(resource)
            val rate=cargoRate(q.optLong("amount"),costs.optLong(resource),q.optLong("roundTripMs"))
            card.addView(storeLabel("${tr("صافي المورد بعد مؤونته","Net selected resource after supplies")}: $net",13f,true))
            if(rate!=null)card.addView(storeLabel("${tr("صافي المورد في الساعة","Net selected resource per hour")}: ${String.format(Locale.US,"%.1f",rate)}",12f))
            card.addView(storeLabel("${tr("ذهاب وعودة", "Travel both ways")}: ${timer(q.optLong("travelMs")*2)}  •  ${tr("جمع", "Gathering")}: ${timer(q.optLong("gatherMs"))}\n${tr("المدة الكلية", "Total duration")}: ${timer(q.optLong("roundTripMs"))}",12f))
            val balances=snap.state.getJSONObject("resources")
            val enough=listOf("wheat","iron","gold").all{balances.optLong(it)>=costs.optLong(it)}
            val ready=q.optBoolean("unlocked")&&!hasActive&&!siteBusy&&enough
            val button=storeLabel(when{siteBusy->tr("الموقع مشغول","Site occupied");hasActive->tr("الخانات مشغولة","Slots occupied");!q.optBoolean("unlocked")->tr("المتطلبات غير مكتملة","Requirements not met");!enough->tr("الموارد غير كافية","Insufficient resources");else->tr("معاينة الانطلاق","Preview departure")},14f,true).apply{background=royalTileBackground(ready);isEnabled=ready;alpha=if(ready)1f else .65f;minHeight=dp(42)}
            if(ready)button.safeClick{activeDialog?.dismiss();quote(action("EXPLORE_CARAVAN","nodeId" to node.optString("id"),"mode" to mode),caravanName(mode)){showWorld()}}
            card.addView(button,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
            panel.addView(card,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
        }
        royalChoices(tr("اختيار القافلة","Choose caravan"),emptyList(),customContent=panel,backTo={showWorld()})
    }
    private fun heritageName(id:String):String=when(id){
        "QANAT"->tr("قنوات الري","Irrigation qanats");"GRANARY"->tr("صوامع الغلال","Granaries");"FOUNDRY"->tr("دار السبك","Foundry");"CARAVANSERAI"->tr("خان القوافل","Caravanserai");"MINT"->tr("دار السكة","Royal mint");"LIBRARY"->tr("دار الحكمة","House of wisdom");"BIMARISTAN"->tr("البيمارستان","Bimaristan");"ROYAL_RESERVOIR"->tr("الخزان الملكي","Royal reservoir");"GRAND_BAZAAR"->tr("السوق الكبير","Grand bazaar");"OBSERVATORY"->tr("المرصد الفلكي","Observatory");else->tr("منشأة عمرانية","Civic work")
    }
    private fun heritageArt(id:String):Int=when(id){"QANAT"->R.drawable.btt_art_qanat;"GRANARY"->R.drawable.btt_art_granary;"FOUNDRY"->R.drawable.btt_art_forge;"CARAVANSERAI"->R.drawable.btt_art_caravan;"MINT"->R.drawable.btt_art_mint;"LIBRARY"->R.drawable.btt_art_wisdom;"BIMARISTAN"->R.drawable.btt_art_bimaristan;"ROYAL_RESERVOIR"->R.drawable.btt_art_qanat;"GRAND_BAZAAR"->R.drawable.btt_art_trade;"OBSERVATORY"->R.drawable.btt_art_wisdom;else->R.drawable.btt_art_project}
    private fun heritageProperty(k:String)=when(k){"STORAGE"->tr("سعة تخزين الإنتاج","Production storage");"TRADE"->tr("سرعة التسليم التجاري","Trade delivery speed");else->studyProperty(k)}
    private fun showHeritage() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalHeritage();return}
        val snap=requireNotNull(snapshot);val arr=snap.derived.optJSONArray("heritage")?:org.json.JSONArray()
        val projects=(0 until arr.length()).mapNotNull{arr.optJSONObject(it)}
        val rows=projects.map{d->val id=d.optString("id"); val status=when{d.optBoolean("active")->timer(snap.remainingMs(d.optLong("endsAtMs")));d.optInt("level")>=4->tr("مكتملة","Complete");d.optBoolean("eligible")->tr("متاحة","Available");else->tr("متطلبات","Requirements")};"${heritageName(id)}\n${d.optInt("level")}/4 • $status\n${heritageProperty(d.optString("property"))} +${d.optInt("bonus")}%" to {showHeritageDetail(id)}}
        royalChoices(tr("ديوان العمران","Civic works"),rows+listOf(tr("تحديث الديوان","Refresh works") to {refresh{showHeritage()}},tr("العودة للأحداث","Back to events") to {showEvents()}),R.drawable.city_building_castle,tr("عشر منشآت حضارية، منها ثلاث متقدمة مرتبطة بمستوى المملكة. تُفعّل الخصائص بعد اكتمال المشروع.","Ten historically inspired civic works, including three advanced realm-gated projects. Bonuses activate upon completion."),rowIcons=projects.map{heritageArt(it.optString("id"))}+listOf(R.drawable.btt_art_academy,R.drawable.btt_art_events))
    }
    private fun showHeritageDetail(id:String) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalHeritage(id);return}
        val snap=requireNotNull(snapshot);val arr=snap.derived.optJSONArray("heritage")?:org.json.JSONArray();val d=(0 until arr.length()).mapNotNull{arr.optJSONObject(it)}.firstOrNull{it.optString("id")==id}?:return showHeritage()
        val name=heritageName(id);val q=d.optJSONObject("next");val rows=mutableListOf<Pair<String,()->Unit>>();val art=mutableListOf<Int>();var detail="${d.optInt("level")}/4\n${heritageProperty(d.optString("property"))} +${d.optInt("bonus")}%"
        val job=jobs().firstOrNull{it.optString("kind")=="HERITAGE"&&it.optString("target")==id}
        if(job!=null){detail+="\n${tr("المتبقي","Remaining")}: ${timer(snap.remainingMs(job.optLong("endsAtMs")))}";rows.add(tr("إدارة المشروع","Manage work") to {showOperationDetail(job,name)});art.add(R.drawable.ic_speedup_15m)}
        else if(q!=null){val r=q.optJSONObject("resources")?:JSONObject();detail+="\n${tr("القلعة","Castle")}: ${q.optInt("castle")} • ${branchName(q.optString("branch"))}: ${q.optInt("basicLevel")}\n${civicResources(r)}\n${tr("المدة","Duration")}: ${timer(q.optLong("durationMs"))}";if(q.optInt("requiredRealm")>0)detail+="\n${tr("مستوى المملكة المطلوب","Required realm level")}: ${q.optInt("requiredRealm")} • ${tr("الحالي","Current")}: ${snap.derived.optJSONObject("realmProgress")?.optInt("level")?:1}";if(!q.isNull("requires"))detail+="\n${tr("المتطلب","Requires")}: ${heritageName(q.optString("requires"))} ${q.optInt("requiresLevel")}";val deficit=d.optJSONObject("deficit");if(deficit!=null&&listOf("wheat","iron","gold").any{deficit.optLong(it)>0})detail+="\n${tr("الموارد الناقصة","Missing resources")}: ${councilResources(deficit)}";if(d.optBoolean("eligible")){rows.add(tr("معاينة وتأكيد البناء","Preview and confirm work") to {quote(action("BUILD_HERITAGE","project" to id),name){showHeritageDetail(id)}});art.add(heritageArt(id))}}
        rows.add(tr("تحديث الحالة","Refresh") to {refresh{showHeritageDetail(id)}});art.add(R.drawable.btt_art_academy);rows.add(tr("العودة للديوان","Back to works") to {showHeritage()});art.add(R.drawable.city_building_castle)
        royalChoices(name,rows,heritageArt(id),detail,rowIcons=art,liveDeadline=job?.optLong("endsAtMs")?:0L,onDeadline={showHeritageDetail(id)})
    }
    private fun showExpeditionJournal() {
        val history=requireNotNull(snapshot).state.optJSONArray("expeditionHistory") ?: org.json.JSONArray()
        val rows=mutableListOf<Pair<String,()->Unit>>()
        rows.add(tr("العودة إلى الخريطة", "Back to map") to { showWorld() })
        val format=java.text.SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US).apply { timeZone=java.util.TimeZone.getTimeZone("UTC") }
        for(i in (0 until history.length()).reversed()) {
            val e=history.optJSONObject(i) ?: continue;val completed=e.optString("status")=="COMPLETE"
            val title=if(completed) tr("رحلة مكتملة", "Completed expedition") else tr("رحلة ملغاة", "Cancelled expedition")
            val details="$title • ${caravanName(e.optString("mode"))} • (${e.optInt("x")}, ${e.optInt("y")})\n${resourceName(e.optString("resource"))} +${e.optLong("amount")} • ${format.format(java.util.Date(e.optLong("atMs")))} UTC"
            rows.add(details to { Toast.makeText(this,details,Toast.LENGTH_LONG).show() })
        }
        royalChoices(tr("سجل الرحلات", "Expedition journal"),rows,R.drawable.btt_art_mail,tr("آخر 24 رحلة مكتملة أو ملغاة منذ هذا التحديث، دون احتساب الرحلات القديمة مرة أخرى.","Last 24 completed or cancelled expeditions since this update; old trips are not counted again."))
    }
    private fun showCaravanPlan() {
        val snap = snapshot ?: return
        val data = CaravanPlanData(snap)
        if (!data.joined) return
        caravanPlanDraft.bind((cityRoute?.slot ?: "solo")+":"+data.realm,snap.revision,data.free,data.options,data.balance)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val head=councilCard(panel,R.drawable.btt_art_caravan,CaravanPlanPresentation.title(),
            tr("جارية","Active")+" ${data.active}/${data.capacity} • "+tr("متاحة","Free")+" ${data.free}")
        head.addView(storeLabel(tr("المؤونة المشتركة يجب أن تكفي جميع الرحلات، والحمولة تُمنح عند العودة.","Shared supplies must cover every trip; cargo is credited on return."),13f))
        councilButton(head,tr("اقتراح متوازن للخانات الحرة","Suggest balanced free slots"),caravanPlanDraft.canFill()){
            caravanPlanDraft.suggest();showCaravanPlan()
        }
        councilButton(head,tr("تحديث الخيارات","Refresh options")){activeDialog?.dismiss();refresh{showCaravanPlan()}}
        for(kind in listOf("wheat","iron","gold")){
            val c=councilCard(panel,resourceSiteArt(kind),resourceName(kind),"")
            val choices=data.options.filter{it.resource==kind && caravanPlanDraft.canSelect(it)}
            councilButton(c,tr("اختيار موقع وقافلة","Choose site and caravan"),choices.isNotEmpty()){
                royalChoices(resourceName(kind),choices.map{ q ->
                    (CaravanPlanPresentation.choice(q)+"\n"+timer(q.durationMs)+" • "+CaravanPlanPresentation.supplies(q.cost)) to {
                        if(snapshot?.revision==snap.revision&&caravanPlanDraft.select(q))showCaravanPlan()
                        else {activeDialog?.dismiss();refresh{showCaravanPlan()}}
                    }
                },rowIcons=choices.map{resourceSiteArt(it.resource)},backTo={showCaravanPlan()})
            }
            councilButton(c,tr("تعبئة الخانات بهذا المورد","Fill remaining slots with this resource"),caravanPlanDraft.canFill(kind)){
                caravanPlanDraft.suggest(kind);showCaravanPlan()
            }
        }
        val selected=caravanPlanDraft.orders()
        for(q in selected){
            val c=councilCard(panel,resourceSiteArt(q.resource),CaravanPlanPresentation.choice(q),timer(q.durationMs))
            c.addView(storeLabel(CaravanPlanPresentation.supplies(q.cost),13f))
            councilButton(c,tr("إزالة من الخطة","Remove from plan")){caravanPlanDraft.remove(q.nodeId);showCaravanPlan()}
        }
        panel.addView(storeLabel(tr("المؤونة الكلية: ","Total supplies: ")+CaravanPlanPresentation.supplies(caravanPlanDraft.cost()),14f,true))
        panel.addView(storeLabel(tr("الحمولة الاسمية: ","Nominal cargo: ")+CaravanPlanPresentation.supplies(caravanPlanDraft.nominalCargo()),14f,true))
        councilButton(panel,tr("معاينة وإطلاق الخطة","Preview and dispatch plan")+" (${selected.size}/${data.free})",selected.isNotEmpty()){
            activeDialog?.dismiss()
            quote(CaravanPlanPresentation.action(caravanPlanDraft),CaravanPlanPresentation.title()){
                caravanPlanDraft.clear();showCaravanFleet()
            }
        }
        royalChoices(CaravanPlanPresentation.title(),emptyList(),customContent=panel,backTo={showCaravanFleet()})
    }
    private fun showCaravanFleet(){
        val snap=requireNotNull(snapshot);val fleet=activeCaravans();val limit=caravanLimit()
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(storeLabel("${tr("القوافل الجارية","Active caravans")} ${fleet.size}/$limit",16f,true))
        councilButton(panel,CaravanPlanPresentation.title()){showCaravanPlan()}
        val slots=snap.derived.optJSONObject("caravanFleet")?.optJSONArray("slots") ?: org.json.JSONArray()
        if(limit<slots.length()){
            val next=slots.optJSONObject(limit)
            if(next!=null){
                panel.addView(storeLabel(tr("فتح الخانة التالية","Unlock next slot"),14f,true))
                panel.addView(requirementCard(R.drawable.btt_art_castle,tr("القلعة","Castle"),snap.state.optJSONObject("buildings")?.optLong("CASTLE")?:0L,next.optLong("castle")))
                panel.addView(requirementCard(R.drawable.btt_art_caravan,tr("خان القوافل","Caravanserai"),snap.state.optJSONObject("heritage")?.optLong("CARAVANSERAI")?:0L,next.optLong("inn")))
            }
        }
        val clocks=mutableListOf<Pair<TextView,Long>>()
        for(e in fleet){
            val id=e.optString("id");val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground();setPadding(dp(8),dp(6),dp(8),dp(6))}
            card.addView(storeLabel(caravanName(e.optString("mode"))+" • (${e.optInt("x")}, ${e.optInt("y")})",15f,true))
            card.addView(rewardPanel(JSONObject().put("resources",JSONObject().put(e.optString("resource"),e.optLong("amount")))))
            val clock=storeLabel(timer(snap.remainingMs(e.optLong("endsAtMs"))),13f,true)
            clocks.add(clock to e.optLong("endsAtMs"));card.addView(clock)
            val buttons=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            val details=storeLabel(tr("التفاصيل","Details"),13f,true).apply{background=royalTileBackground();minHeight=dp(40);safeClick{showExpedition(id)}}
            val locate=storeLabel(tr("تحديد الموقع","Locate"),13f,true).apply{background=royalTileBackground();minHeight=dp(40);safeClick{focusWorldCaravan(id)}}
            buttons.addView(details,LinearLayout.LayoutParams(0,-2,1f));buttons.addView(locate,LinearLayout.LayoutParams(0,-2,1f));card.addView(buttons)
            panel.addView(card,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(6)})
        }
        if(fleet.isEmpty())panel.addView(storeLabel(tr("لا توجد قوافل جارية","No active caravans"),13f))
        royalChoices(tr("إدارة القوافل","Caravan fleet"),listOf(tr("العودة للخريطة","Back to map") to {showWorld()},tr("سجل الرحلات","Journey journal") to {showExpeditionJournal()},tr("شبكة الإمداد","Logistics network") to {showLogistics()}),rowIcons=listOf(R.drawable.btt_art_world,R.drawable.btt_art_mail,R.drawable.btt_art_caravan),customContent=panel,liveDeadline=fleet.minOfOrNull{it.optLong("endsAtMs")}?:0L,onDeadline={showCaravanFleet()},backTo={showWorld()},liveFormatter={left->
            for((label,end) in clocks)label.text=timer(snapshot?.remainingMs(end)?:0L)
            tr("أقرب عودة: ","Next return: ")+timer(left)
        })
    }
    private fun showExpedition(id:String?=null) {
        val snap=requireNotNull(snapshot)
        val e=activeCaravans().firstOrNull{id==null||it.optString("id")==id} ?: return showCaravanFleet()
        val selectedId=e.optString("id")
        val arrival=e.optLong("arrivesAtMs")
        val timeline=CaravanTimeline(e.optLong("startsAtMs"),arrival,e.optLong("gatherEndsAtMs",arrival+60000L),e.optLong("endsAtMs"))
        fun phaseName(phase:CaravanPhase)=when(phase){CaravanPhase.OUTBOUND->tr("الذهاب","Outbound");CaravanPhase.GATHERING->tr("جمع الموارد","Gathering");CaravanPhase.RETURNING->tr("العودة","Returning");CaravanPhase.COMPLETE->tr("بانتظار تأكيد الاكتمال","Awaiting completion")}
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        for((phase,duration) in listOf(CaravanPhase.OUTBOUND to (timeline.arrivesAt-timeline.startsAt),CaravanPhase.GATHERING to (timeline.gatherEndsAt-timeline.arrivesAt),CaravanPhase.RETURNING to (timeline.endsAt-timeline.gatherEndsAt))){
            val icon=if(phase==CaravanPhase.GATHERING)resourceSiteArt(e.optString("resource")) else R.drawable.btt_art_caravan
            val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL;background=royalTileBackground();setPadding(dp(8),dp(6),dp(8),dp(6))}
            row.addView(ImageView(this).apply{setImageResource(icon);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(44),dp(44)))
            row.addView(storeLabel(phaseName(phase),14f,true),LinearLayout.LayoutParams(0,-2,1f));row.addView(storeLabel(timer(duration),13f))
            panel.addView(row,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(4)})
        }
        val rows=mutableListOf<Pair<String,()->Unit>>()
        rows.add(tr("العودة إلى الخريطة", "Back to map") to { showWorld() })
        rows.add(tr("تحديد الموقع", "Locate") to { focusWorldCaravan(selectedId) })
        rows.add(tr("تحديث الحالة", "Refresh state") to { refresh { showExpedition(selectedId) } })
        if(snap.remainingMs(timeline.endsAt)>0L)rows.add(tr("إلغاء القافلة واسترجاع المؤونة", "Cancel caravan and refund supplies") to { quote(action("CANCEL_EXPEDITION","jobId" to selectedId),tr("إلغاء الرحلة", "Cancel expedition")){showCaravanFleet()} })
        royalChoices(caravanName(e.optString("mode")),rows,R.drawable.btt_art_caravan,"(${e.optInt("x")}, ${e.optInt("y")}) • ${resourceName(e.optString("resource"))} +${e.optInt("amount")}",liveDeadline=timeline.endsAt,onDeadline={showCaravanFleet()},customContent=panel,backTo={showCaravanFleet()},liveFormatter={left->
            val frame=timeline.at(timeline.endsAt-left)
            "${phaseName(frame.phase)} • ${(frame.totalProgress*100).toInt()}%\n${tr("المرحلة الحالية","Current phase")}: ${timer(frame.phaseRemainingMs)}\n${tr("المتبقي الكلي","Total remaining")}: ${timer(frame.remainingMs)}"
        })
    }
    private fun chapterName(id:String):String=when(id){
        "FOUNDATION"->tr("تأسيس المملكة","Founding");"CRAFT"->tr("عصر الصناعة","Craft");"EXPLORATION"->tr("عصر الاستكشاف","Exploration");"ACADEMY"->tr("الأكاديمية الملكية","Academy");"PROSPERITY"->tr("عصر الازدهار","Prosperity");"ROYAL_LEGACY"->tr("الإرث الملكي","Royal legacy");"CIVILIZATION"->tr("نهضة الحضارة","Civilization");"GOLDEN_AGE"->tr("العصر الذهبي","Golden age");"ETERNAL_KINGDOM"->tr("المملكة الخالدة","Eternal kingdom");else->id
    }
    private fun chapterArt(id:String):Int=when(id){
        "FOUNDATION"->R.drawable.btt_art_castle;"CRAFT"->R.drawable.btt_art_forge;"EXPLORATION"->R.drawable.btt_art_world;"ACADEMY"->R.drawable.btt_art_academy;"PROSPERITY"->R.drawable.btt_art_caravan;"ROYAL_LEGACY"->R.drawable.btt_art_titles;"CIVILIZATION"->R.drawable.btt_art_project;"GOLDEN_AGE"->R.drawable.btt_art_mint;else->R.drawable.btt_art_palace
    }
    private fun chapterStatus(c:JSONObject):String=when {
        c.optBoolean("claimed")->tr("مستلمة","Claimed");c.optBoolean("ready")->tr("جاهزة للاستلام","Ready to claim");!c.optBoolean("previous")->tr("الفصل السابق مطلوب","Previous chapter required");else->tr("قيد التقدم","In progress")
    }
    private fun showPalace() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalChapters();return}
        val snap=requireNotNull(snapshot);val chapters=snap.derived.optJSONArray("royalChapters") ?: org.json.JSONArray()
        val list=(0 until chapters.length()).mapNotNull { chapters.optJSONObject(it) }
        val rows=list.mapIndexed { i,c ->
            val name=chapterName(c.optString("id"));val req=c.optJSONArray("requirements")?:org.json.JSONArray()
            val met=(0 until req.length()).count { idx-> val r=req.optJSONObject(idx);r!=null&&r.optLong("progress")>=r.optLong("target") }
            "${i+1}. $name\n${chapterStatus(c)} • $met/${req.length()}" to { showChapter(c) }
        }
        royalChoices(tr("القصر الملكي","Royal palace"),listOf(tr("مجلس إدارة المملكة","Kingdom council") to {showAdministration()},tr("مستوى المملكة وموعد القصر","Realm level & palace schedule") to {showRealmProgress()},tr("راية القصر والتحالفات","Palace alliance banner") to {showPalaceCampaign()})+rows,R.drawable.img_grand_palace,"${tr("الفصول المستلمة","Claimed chapters")}: ${list.count { it.optBoolean("claimed") }}/${list.size}",rowIcons=listOf(R.drawable.btt_art_governance,R.drawable.img_grand_palace,R.drawable.btt_art_alliance)+list.map { chapterArt(it.optString("id")) })
    }
    private fun showPalaceCampaign() {
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.PALACE); return }
        val parts=requireNotNull(snapshot).derived.optJSONObject("palaceScoreParts") ?: JSONObject()
        val panel=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        panel.addView(storeLabel(tr("رصيد الإنجاز الشخصي — معاينة فقط","Personal achievement basis — preview only"),16f,true))
        val categories=listOf("development" to tr("التنمية","Development"),"frontier" to tr("المهام الميدانية","Frontier"),"logistics" to tr("محطات الإمداد","Logistics"),"trials" to tr("تحديات الرايات","Trials"))
        for ((key,label) in categories) panel.addView(storeLabel("$label • "+parts.optLong(key),14f))
        panel.addView(storeLabel(tr("الجولة المشتركة تبدأ عند مستوى المملكة 10. يحتسب التقدم بعد التسجيل؛ يتأهل التحالف بمساهمين على الأقل، وتجمع أفضل خمس نتائج.","The shared round opens at realm level 10. Only progress after enrollment counts; a team needs two contributors and its best five scores are counted."),14f))
        panel.addView(storeLabel(tr("المكافآت والنتائج المشتركة تبقى داخل عالم التدريب ولا تنتقل للمدينة الشخصية.","Shared prizes and results remain in the practice world, never the personal city."),13f))
        val rows=mutableListOf<Pair<String,()->Unit>>()
        val icons=mutableListOf<Int>()
        val shared=android.content.Intent().setClassName(packageName,"com.zeekoltd.breakthethrones.SharedAllianceActivity").putExtra("openPalace",true)
        if (BuildConfig.BTT_OFFLINE_PREVIEW && shared.resolveActivity(packageManager)!=null) {
            rows.add(tr("فتح ديوان القصر — عالم التدريب","Open shared palace — practice world") to {startActivity(shared)})
            icons.add(R.drawable.btt_art_governance)
        }
        rows.add(tr("العودة إلى القصر","Back to palace") to {showPalace()})
        icons.add(R.drawable.img_grand_palace)
        royalChoices(tr("راية القصر","Palace banner"),rows,R.drawable.img_grand_palace,rowIcons=icons,customContent=panel,backTo={showPalace()})
    }
    private fun metricArt(k:String):Int=when(k){"build"->R.drawable.btt_art_project;"collect"->R.drawable.btt_art_granary;"research"->R.drawable.btt_art_academy;"academy"->R.drawable.btt_art_wisdom;"hero"->R.drawable.btt_art_heroes;"explore"->R.drawable.btt_art_world;"heritage"->R.drawable.btt_art_governance;"deliveries"->R.drawable.btt_art_trade;"skins"->R.drawable.btt_art_castle;else->R.drawable.btt_art_goals}
    private fun requirementCard(art:Int,label:String,value:Long,required:Long):View {
        val target=required.coerceAtLeast(1);val n=value.coerceIn(0,target)
        val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL;background=royalTileBackground(n==target);setPadding(dp(8),dp(6),dp(8),dp(6))}
        row.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(48),dp(48)))
        val content=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(8),0,dp(4),0)}
        content.addView(storeLabel(label,13f,true),LinearLayout.LayoutParams(-1,-2));content.addView(storeLabel("$n / $target",12f),LinearLayout.LayoutParams(-1,-2))
        content.addView(ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=100;progress=(n.toDouble()/target*100).toInt();progressDrawable=resources.getDrawable(R.drawable.gold_progress_bar,theme);contentDescription="$n / $target"},LinearLayout.LayoutParams(-1,dp(7)))
        row.addView(content,LinearLayout.LayoutParams(0,-2,1f));return row
    }
    private fun rewardPanel(r:JSONObject,cost:Boolean=false):View {
        val result=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};val chips=mutableListOf<Pair<Int,String>>()
        val res=r.optJSONObject("resources")?:JSONObject();for(k in listOf("wheat","iron","gold")){val n=res.optLong(k);if(n>0)chips.add((when(k){"wheat"->R.drawable.ic_resource_wheat;"iron"->R.drawable.ic_resource_iron;else->R.drawable.ic_resource_gold}) to "${resourceName(k)} ${if(cost)"−" else "+"}$n")}
        val items=r.optJSONObject("items")?:JSONObject();for(k in items.keys()){val n=items.optInt(k);if(n>0)chips.add(itemIcon(k) to "${itemName(k)} ×$n")}
        if(r.optInt("shards")>0)chips.add(R.drawable.btt_art_shards to "${heroName(r.optInt("hero"))} ×${r.optInt("shards")}")
        for(group in chips.chunked(3)){val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL};for((art,label)in group)row.addView(missionRewardChip(art,label),LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(2),dp(3),dp(2),dp(3))});repeat(3-group.size){row.addView(View(this),LinearLayout.LayoutParams(0,1,1f))};result.addView(row,LinearLayout.LayoutParams(-1,-2))}
        return result
    }
    private fun showChapter(c:JSONObject) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalChapters(c.optString("id"));return}
        val id=c.optString("id");val name=chapterName(id);val req=c.optJSONArray("requirements")?:org.json.JSONArray()
        val rows=mutableListOf<Pair<String,()->Unit>>()
        if(c.optBoolean("ready")) rows.add(tr("استلام المكافأة","Claim reward") to { quote(action("CLAIM_ROYAL_CHAPTER","chapter" to id),name) })
        rows.add(tr("العودة إلى الفصول","Back to chapters") to { showPalace() })
        val requirements=(0 until req.length()).mapNotNull { req.optJSONObject(it) }
        val reward=JSONObject().put("resources",c.optJSONObject("resources")?:JSONObject()).put("items",c.optJSONObject("items")?:JSONObject()).put("hero",c.optInt("hero")).put("shards",c.optInt("shards"))
        val castle=requireNotNull(snapshot).state.getJSONObject("buildings").optInt("CASTLE")
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(ImageView(this).apply{setImageResource(chapterArt(id));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(104)))
        panel.addView(storeLabel(chapterStatus(c),16f,true),LinearLayout.LayoutParams(-1,-2))
        panel.addView(requirementCard(R.drawable.btt_art_castle,tr("مستوى القلعة","Castle level"),castle.toLong(),c.optLong("castle")),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(6)})
        for(r in requirements){val k=r.optString("key");panel.addView(requirementCard(metricArt(k),civicCounterName(k),r.optLong("progress"),r.optLong("target")),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(6)})}
        panel.addView(storeLabel(tr("مكافآت الفصل","Chapter rewards"),16f,true),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(12)})
        panel.addView(rewardPanel(reward),LinearLayout.LayoutParams(-1,-2))
        royalChoices(name,rows,rowIcons=if(c.optBoolean("ready"))listOf(R.drawable.btt_art_treasury,R.drawable.btt_art_palace) else listOf(R.drawable.btt_art_palace),customContent=panel,backTo={showPalace()})
    }
    private fun bannerName(id:String)=tr("راية التحدي","Challenge banner")+" "+(id.substringAfterLast('_').toIntOrNull()?:0)
    private fun bannerStatus(r:String)=when(r){
        "SUCCESS"->tr("ناجح","Success");"RETRY"->tr("يحتاج تطويرًا","Needs development");"CANCELLED"->tr("ملغى","Cancelled");else->r
    }
    private fun showBannerTrials(){
        val snap=requireNotNull(snapshot);val b=snap.derived.optJSONObject("trials")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val summary=councilCard(panel,R.drawable.btt_art_legion,tr("تحديات الراية","Banner challenges"),tr("المراحل المكتملة","Completed stages")+" "+b.optInt("completed")+"/12",true)
        councilProgress(summary,b.optLong("completed"),12L)
        councilButton(summary,tr("إعداد التشكيلات","Manage formations")){showFormations()}
        val active=b.optJSONObject("active")
        if(active!=null){
            val card=councilCard(panel,R.drawable.btt_art_operations,bannerName(active.optString("stage")),tr("التقييم المحفوظ","Locked score")+" "+active.optJSONObject("terms")?.optLong("score"))
            card.addView(storeLabel(tr("المدة المتبقية: ","Remaining: ")+timer(snap.remainingMs(active.optLong("endsAtMs")))))
            councilButton(card,tr("إلغاء وإعادة الوحدات دون رد المؤونة","Cancel and return units without supply refund")){quote(action("CANCEL_BANNER_TRIAL","jobId" to active.getString("id")),tr("إلغاء التحدي","Cancel challenge")){showBannerTrials()}}
        }
        if(snap.remainingMs(b.optLong("retryAtMs"))>0)panel.addView(storeLabel(tr("مهلة إعادة المحاولة: ","Retry cooldown: ")+timer(snap.remainingMs(b.optLong("retryAtMs")))))
        val stages=b.optJSONArray("stages")?:org.json.JSONArray()
        for(i in 0 until stages.length()){
            val st=stages.getJSONObject(i);val id=st.getString("id");val earned=st.optJSONObject("earned")
            val status=when {
                earned?.optBoolean("claimed")==true->tr("مستلمة","Claimed")
                earned!=null->tr("مكافأة مستحقة","Reward available")
                !st.optBoolean("previous")->tr("المرحلة السابقة مطلوبة","Previous stage required")
                else->tr("القلعة","Castle")+" "+st.optInt("castle")+" • "+tr("المملكة","Realm")+" "+st.optInt("realm")
            }
            val tile=councilCard(panel,R.drawable.btt_art_legion,bannerName(id),status,earned!=null&&!earned.optBoolean("claimed"))
            councilButton(tile,tr("عرض التفاصيل","View details")){showBannerDetail(id)}
        }
        val history=b.optJSONArray("history")?:org.json.JSONArray()
        if(history.length()>0)panel.addView(storeLabel(tr("آخر النتائج","Recent results"),16f,true))
        for(i in history.length()-1 downTo 0){
            val r=history.getJSONObject(i)
            councilCard(panel,R.drawable.btt_art_mail,bannerName(r.optString("stage")),bannerStatus(r.optString("status"))+" • "+tr("التقييم","Score")+" "+r.optLong("score")+" • "+tr("للعلاج","Care")+" "+r.optInt("wounded"))
        }
        val deadline=active?.optLong("endsAtMs")?:b.optLong("retryAtMs")
        royalChoices(tr("تحديات الراية","Banner challenges"),emptyList(),customContent=panel,backTo={showEventSection(1)},liveDeadline=if(snap.remainingMs(deadline)>0) deadline else 0L,onDeadline={showBannerTrials()})
    }
    private fun showBannerDetail(id:String){
        val snap=requireNotNull(snapshot);val stages=snap.derived.optJSONObject("trials")?.optJSONArray("stages")?:return
        val st=(0 until stages.length()).mapNotNull{stages.optJSONObject(it)}.firstOrNull{it.optString("id")==id}?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val card=councilCard(panel,R.drawable.btt_art_legion,bannerName(id),tr("القلعة","Castle")+" "+st.optInt("castle")+" • "+tr("المملكة","Realm")+" "+st.optInt("realm"))
        card.addView(storeLabel(tr("الوحدات اللازمة","Required units")+" "+st.optInt("units")+" • "+tr("التقييم المطلوب","Required score")+" "+st.optLong("score")))
        card.addView(storeLabel(tr("المؤونة والمدة","Supplies and duration")+" • "+timer(st.optLong("durationMs"))))
        card.addView(rewardPanel(JSONObject().put("resources",st.getJSONObject("cost")),true))
        card.addView(storeLabel(tr("المكافآت الثابتة","Fixed rewards"),15f,true))
        card.addView(rewardPanel(st.getJSONObject("reward")))
        val earned=st.optJSONObject("earned")
        if(earned!=null){
            card.addView(storeLabel(tr("التقييم","Score")+" "+earned.optLong("score")+" • "+tr("للعلاج","Care")+" "+earned.optInt("wounded")))
            councilButton(card,if(earned.optBoolean("claimed")) tr("مستلمة","Claimed") else tr("استلام المكافأة","Claim reward"),!earned.optBoolean("claimed")){quote(action("CLAIM_BANNER_TRIAL","stage" to id),bannerName(id)){showBannerDetail(id)}}
        } else {
            card.addView(storeLabel(tr("النتائج ثابتة؛ تُحجز الوحدات إلى نهاية التحدي.","Fixed results; units remain reserved until completion.")))
            val formations=st.optJSONArray("formations")?:org.json.JSONArray()
            for(i in 0 until formations.length()){
                val f=formations.getJSONObject(i);val slot=f.optInt("slot")
                val ready=f.optBoolean("eligible")&&f.optString("expected")=="SUCCESS"
                val tile=councilCard(panel,R.drawable.btt_art_camp,tr("التشكيل","Formation")+" "+slot,tr("الوحدات","Units")+" "+f.optInt("count")+" • "+tr("التقييم","Score")+" "+f.optLong("score")+"/"+st.optLong("score"),ready)
                val blockers=f.optJSONArray("blockers")?:org.json.JSONArray()
                for(k in 0 until blockers.length())tile.addView(storeLabel(when(val reason=blockers.optString(k)){
                    "TRIAL_PREVIOUS_REQUIRED"->tr("استلم مكافأة المرحلة السابقة أولًا","Claim previous reward first")
                    "TRIAL_ACTIVE"->tr("تحدٍّ نشط بالفعل","Challenge already active")
                    "TRIAL_COOLDOWN"->tr("انتظر انتهاء مهلة المحاولة","Wait for retry cooldown")
                    "FORMATION_NOT_READY"->tr("التشكيل غير جاهز أو العدد غير كافٍ","Formation not ready or insufficient count")
                    "FORMATION_OR_HERO_AWAY"->tr("التشكيل أو البطل في رحلة","Formation or hero away")
                    "REALM_LEVEL_REQUIRED"->tr("مستوى المملكة غير كافٍ","Realm level too low")
                    else->councilBlocker(reason)
                },11f))
                councilButton(tile,if(ready) tr("بدء التحدي","Start challenge") else tr("غير جاهز","Not ready"),ready){quote(action("START_BANNER_TRIAL","stage" to id,"slot" to slot),bannerName(id)){showBannerTrials()}}
            }
            councilButton(panel,tr("تجهيز التشكيلات","Manage formations")){showFormations()}
        }
        royalChoices(bannerName(id),emptyList(),customContent=panel,backTo={showBannerTrials()})
    }
    private fun showDailyMissions(){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalDaily();return}
        val snap=requireNotNull(snapshot);val b=snap.derived.optJSONObject("daily")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val summary=councilCard(panel,R.drawable.btt_art_weekly,tr("المهام اليومية","Daily missions"),tr("المكافآت المتاحة","Rewards available")+" "+b.optInt("available"),true)
        summary.addView(storeLabel(tr("تتجدد يوميًا بتوقيت UTC؛ لا تضيع المكافآت المستحقة.","Renews daily in UTC; earned rewards never expire.")))
        val tasks=b.optJSONArray("tasks")?:org.json.JSONArray()
        for(i in 0 until tasks.length()){
            val task=tasks.getJSONObject(i);val id=task.getString("id");val ready=task.optInt("available")>0
            val card=councilCard(panel,missionIcon(id),missionTitle(id),task.optLong("progress").toString()+" / "+task.optLong("target"),ready)
            councilProgress(card,task.optLong("progress"),task.optLong("target"))
            card.addView(rewardPanel(task.getJSONObject("reward")))
            if(ready)councilButton(card,tr("استلام المكافأة","Claim reward")+" • "+task.optInt("available")){quote(action("CLAIM_DAILY","task" to id,"claimNumber" to task.getLong("claimNumber")),missionTitle(id)){showDailyMissions()}}
            else if(task.optLong("progress")<task.optLong("target"))councilButton(card,tr("الانتقال إلى المهمة","Go to task")){goToMission(id)}
            else card.addView(storeLabel(tr("مستلمة لهذا اليوم","Claimed for today")))
        }
        royalChoices(tr("المهام اليومية","Daily missions"),emptyList(),customContent=panel,backTo={showEvents()},liveDeadline=b.optLong("endsAtMs"),onDeadline={showDailyMissions()})
    }
    private fun showEvents() = showEventSection(0)
    private fun showEventSection(selected:Int) {
        val tabs=listOf(tr("التقدم","Progress"),tr("العالم","World"),tr("المملكة","Kingdom"))
        val snap=requireNotNull(snapshot)
        val goals=snap.derived.optJSONArray("goals")?:org.json.JSONArray()
        val ready=(0 until goals.length()).mapNotNull{goals.optJSONObject(it)}.count{!it.optBoolean("claimed")&&it.optLong("progress")>=it.optLong("target")}
        val weekly=snap.derived.optJSONObject("weekly")?.optJSONArray("goals")?:org.json.JSONArray()
        val weeklyReady=(0 until weekly.length()).mapNotNull{weekly.optJSONObject(it)}.sumOf{it.optInt("available")}
        val dailyReady=snap.derived.optJSONObject("daily")?.optLong("available")?:0L
        val seasonalReady=snap.derived.optJSONObject("season")?.optLong("available")?:0L
        val occasionReady=snap.derived.optJSONObject("royalEvents")?.optLong("available")?:0L
        val rows:List<Pair<String,()->Unit>>;val art:List<Int>
        when(selected){
            0->{rows=listOf(tr("المهام اليومية","Daily missions")+" • $dailyReady" to {showDailyMissions()},tr("الأهداف الدائمة","Permanent goals")+" • $ready" to {showGoals()},tr("المهام الأسبوعية","Weekly missions")+" • $weeklyReady" to {showWeekly()},tr("الحملات الملكية","Royal campaigns") to {showCampaigns()},tr("المناسبات الملكية","Royal occasions")+" • $occasionReady" to {showRoyalOccasions()},tr("المهام الموسمية","Seasonal commissions")+" • $seasonalReady" to {showSeasonBoard()},tr("مواثيق المملكة","Royal charters") to {showCharters()},tr("مكافآت القلعة","Castle rewards") to {showMilestones()},tr("خزانة الاستحقاقات","Reward treasury") to {showCourtRewards(0)},tr("الألقاب الملكية","Royal titles") to {showTitles()});art=listOf(R.drawable.btt_art_weekly,R.drawable.btt_art_goals,R.drawable.btt_art_weekly,R.drawable.btt_art_festival,R.drawable.btt_art_governance,R.drawable.btt_art_events,R.drawable.btt_art_project,R.drawable.btt_art_castle,R.drawable.btt_art_treasury,R.drawable.btt_art_titles)}
            1->{rows=listOf(tr("تحديات الراية","Banner challenges") to {showBannerTrials()},tr("تحديات العالم","World challenges") to {showAdventures()},tr("التجارة والقوافل","Trade & caravans") to {showTrade()},tr("خريطة المملكة","Kingdom map") to {showWorld()},tr("مركز العمليات","Operations center")+" • ${jobs().size}" to {showOperations()});art=listOf(R.drawable.btt_art_legion,R.drawable.btt_art_monster,R.drawable.btt_art_trade,R.drawable.btt_art_world,R.drawable.btt_art_operations)}
            else->{rows=listOf(tr("ديوان الأقاليم","Province council") to {showProvinceWorks()},tr("فصول القصر","Palace chapters") to {showPalace()},tr("التعاون والعمران","Cooperation & heritage") to {showCivilHub()},tr("البريد الملكي","Royal mail") to {showRoyalMail()},tr("الأكاديمية الملكية","Royal academy") to {showAcademy()},tr("الألقاب الملكية","Royal titles") to {showTitles()},tr("خزانة الاستحقاقات","Reward treasury") to {showCourtRewards(0)});art=listOf(R.drawable.btt_art_governance,R.drawable.btt_art_palace,R.drawable.btt_art_project,R.drawable.btt_art_mail,R.drawable.btt_art_academy,R.drawable.btt_art_titles,R.drawable.btt_art_treasury)}
        }
        val hero=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground(true);setPadding(dp(8),dp(8),dp(8),dp(8))}
        hero.addView(ImageView(this).apply{setImageResource(if(selected==1)R.drawable.btt_art_world else R.drawable.img_grand_palace);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(116)))
        hero.addView(storeLabel(tabs[selected.coerceIn(0,2)],18f,true),LinearLayout.LayoutParams(-1,-2))
        hero.addView(storeLabel(if(selected==0)tr("مكافآت المهام: ${ready+weeklyReady+seasonalReady+dailyReady+occasionReady}","Mission rewards: ${ready+weeklyReady+seasonalReady+dailyReady+occasionReady}") else if(selected==1)tr("العمليات الجارية: ${jobs().size}","Active operations: ${jobs().size}") else tr("تقدم المملكة والتحالف","Kingdom and alliance progress"),12f),LinearLayout.LayoutParams(-1,-2))
        if(BuildConfig.BTT_LIVE_SERVER){
            val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
            royalLedgerTiles(panel,rows,art)
            originalLedger(tr("مركز الأحداث","Event center"),if(selected==1)R.drawable.btt_art_world else R.drawable.img_grand_palace,panel,royalTabs(tabs,selected){showEventSection(it)})
            return
        }
        royalChoices(tr("مركز الأحداث","Event center"),rows,rowIcons=art,tileMenu=true,topContent=royalTabs(tabs,selected){showEventSection(it)},customContent=hero)
    }
    private fun showProgressHub() {
        if(BuildConfig.BTT_LIVE_SERVER){showEventSection(0);return}
        royalChoices(tr("المهام والتقدم","Missions & progress"),listOf(
            tr("المهام اليومية","Daily missions") to {showDailyMissions()},
            tr("الأهداف الدائمة","Permanent goals") to { showGoals() },
            tr("المهام الأسبوعية","Weekly missions") to { showWeekly() },
            tr("الحملات الملكية","Royal campaigns") to { showCampaigns() },
            tr("المناسبات الملكية","Royal occasions") to {showRoyalOccasions()},
            tr("المهام الموسمية","Seasonal commissions") to { showSeasonBoard() },
            tr("مواثيق المملكة","Royal charters") to { showCharters() },
            tr("مكافآت القلعة","Castle rewards") to { showMilestones() },
            tr("مركز الأحداث","Event center") to { showEvents() },
            tr("الأبحاث والقائد","Research & commander") to { showResearch() }
        ),rowIcons=listOf(R.drawable.btt_art_weekly,R.drawable.btt_art_goals,R.drawable.btt_art_weekly,R.drawable.btt_art_festival,R.drawable.btt_art_governance,R.drawable.btt_art_events,R.drawable.btt_art_project,R.drawable.btt_art_castle,R.drawable.btt_art_events,R.drawable.btt_art_academy),tileMenu=true)
    }
    private fun showCivilHub() {
        royalChoices(tr("التعاون والعمران","Cooperation & heritage"),listOf(
            tr("ديوان العمران","Civic works") to { showHeritage() },
            (if(BuildConfig.BTT_LIVE_SERVER)tr("التحالف","Alliance") else tr("التحالف التدريبي","Practice alliance")) to { showAlliance() },
            tr("الأكاديمية الملكية","Royal academy") to { showAcademy() },
            tr("خصائص المملكة","Kingdom properties") to { showProperties() },
            tr("مركز الأحداث","Event center") to { showEvents() }
        ),rowIcons=listOf(R.drawable.btt_art_project,R.drawable.btt_art_alliance,R.drawable.btt_art_academy,R.drawable.btt_art_governance,R.drawable.btt_art_events),tileMenu=true)
    }
    private fun civicName(id:String):String = when(id) {
        "GRAIN_ROAD" -> tr("طريق الحبوب", "Grain road")
        "IRON_GUILD" -> tr("رابطة المعادن", "Iron guild")
        "ARTISAN_FAIR" -> tr("سوق الحرفيين", "Artisan fair")
        "SCHOLAR_CARAVAN" -> tr("قافلة العلماء", "Scholar caravan")
        "ROYAL_EXCHANGE" -> tr("التبادل الملكي", "Royal exchange")
        "CROWN_TREATY" -> tr("ميثاق التاج", "Crown treaty")
        "HARVEST_CARAVAN" -> tr("قافلة الحصاد", "Harvest caravan")
        "FOUNDRY_ORDER" -> tr("طلب المسبك", "Foundry order")
        "SCHOLAR_ORDER" -> tr("طلب العلماء", "Scholar order")
        "ROYAL_EXPORT" -> tr("الصادرات الملكية", "Royal export")
        "BUILDERS" -> tr("نهضة المعمار", "Builders' renaissance")
        "HARVEST" -> tr("ازدهار الحصاد", "Harvest prosperity")
        "SCHOLARS" -> tr("نهضة العلوم", "Scholars' renaissance")
        "HERO_SCHOOL" -> tr("مدرسة الأبطال", "Hero school")
        "EXPLORERS" -> tr("رواد العالم", "World explorers")
        "CAMP_SCHOOL" -> tr("أكاديمية المعسكر", "Camp academy")
        else -> id
    }
    private fun civicResources(r:JSONObject):String = listOf("wheat","iron","gold").joinToString(" | ") { k -> "${resourceName(k)} ${r.optLong(k)}" }
    private fun civicReward(r:JSONObject):String {
        val items=r.optJSONObject("items") ?: JSONObject()
        val rr=r.optJSONObject("resources") ?: JSONObject();val parts=mutableListOf<String>();for(k in listOf("wheat","iron","gold"))if(rr.optLong(k)>0)parts.add("${resourceName(k)} +${rr.optLong(k)}")
        for(k in items.keys()) parts.add("${itemName(k)} ×${items.optInt(k)}")
        if(r.has("hero")) parts.add("${tr("شظايا البطل", "Hero shards")} ${heroName(r.optInt("hero"))} ×${r.optInt("shards")}")
        return parts.joinToString(" • ")
    }
    private fun showTrade() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalTrade();return}
        val civic=requireNotNull(snapshot).derived.optJSONObject("civic")?:JSONObject()
        royalChoices(tr("دار التجارة","Trade house"),listOf(
            tr("العقود التأسيسية","Founding contracts") to { showTradeList(0) },
            tr("القوافل الدورية","Recurring caravans") to { showTradeList(1) },
            tr("التسليمات والمكافآت","Deliveries & rewards") to { showTradeList(2) }
        ),detail="${tr("التسليمات الجارية","Active deliveries")}: ${civic.optInt("activeDeliveries")}/${civic.optInt("deliveryLimit")}",rowIcons=listOf(R.drawable.btt_art_trade,R.drawable.btt_art_caravan,R.drawable.btt_art_treasury),tileMenu=true)
    }
    private fun tradeStatus(o:JSONObject):String=when(o.optString("status")) {
        "ACTIVE"->tr("قيد التسليم","In delivery");"READY"->tr("جاهز للاستلام","Ready to claim");"CLAIMED"->tr("مكتمل","Complete");"COOLDOWN"->tr("بانتظار التجديد","Renews later");else->if(o.optBoolean("eligible")&&o.optBoolean("affordable",true))tr("متاح","Available") else tr("متطلبات ناقصة","Requirements missing")
    }
    private fun showTradeList(group:Int) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalTrade(group);return}
        val snap=requireNotNull(snapshot);val a=snap.derived.optJSONObject("civic")?.optJSONArray("offers")?:org.json.JSONArray()
        val list=(0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { o-> when(group){0->o.optLong("repeatMs")==0L;1->o.optLong("repeatMs")>0L;else->o.optString("status") in setOf("ACTIVE","READY")} }
        val rows=list.map { o-> "${civicName(o.optString("id"))}\n${tradeStatus(o)} • ${tr("القلعة","Castle")} ${o.optInt("castle")}" to { showTradeOffer(o) } }+listOf(tr("عودة إلى دار التجارة","Back to trade house") to {showTrade()})
        royalChoices(when(group){0->tr("العقود التأسيسية","Founding contracts");1->tr("القوافل الدورية","Recurring caravans");else->tr("التسليمات والمكافآت","Deliveries & rewards")},rows,detail=if(list.isEmpty())tr("لا توجد تسليمات جارية أو جاهزة.","No active or ready deliveries.")else "",rowIcons=list.map { civicArt(it.optString("id")) }+R.drawable.btt_art_world)
    }
    private fun showTradeOffer(o:JSONObject) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalTrade(if(o.optLong("repeatMs")>0)1 else 0,o.optString("id"));return}
        val id=o.optString("id");val name=civicName(id);val rows=mutableListOf<Pair<String,()->Unit>>()
        when(o.optString("status")) {
            "ACTIVE" -> rows.add(tr("إلغاء التسليم واستعادة كامل الموارد", "Cancel delivery and refund resources") to { quote(action("CANCEL_DELIVERY","offer" to id),name) })
            "READY" -> rows.add(tr("استلام المكافأة", "Claim reward") to { quote(action("CLAIM_DELIVERY","offer" to id),name) })
            "OPEN" -> if(o.optBoolean("eligible")&&o.optBoolean("affordable",true)) rows.add(tr("قبول العقد", "Accept contract") to { quote(action("ACCEPT_DELIVERY","offer" to id),name) })
        }
        rows.add(tr("تحديث العقد", "Refresh contract") to { refresh { showTrade() } })
        rows.add(tr("العودة إلى العقود", "Back to contracts") to { showTrade() })
        val status=when(o.optString("status")) {
            "ACTIVE"->tr("التسليم الجاري", "Delivery in progress")+" • "+timer(requireNotNull(snapshot).remainingMs(o.optLong("endsAtMs")))
            "COOLDOWN"->tr("التجديد بعد", "Renews in")+" • "+timer(requireNotNull(snapshot).remainingMs(o.optLong("nextAtMs")))
            "READY"->tr("جاهز للاستلام", "Ready to claim")
            "CLAIMED"->tr("مكتمل", "Complete")
            else->if(o.optBoolean("eligible"))tr("متاح", "Available") else tr("مغلق", "Locked")
        }
        val repeat=if(o.optLong("repeatMs")>0) "\n${tr("التسليمات المكتملة", "Completed deliveries")}: ${o.optInt("completed")}" else ""
        val blockers=o.optJSONArray("blockers")?:org.json.JSONArray()
        val missing=(0 until blockers.length()).mapNotNull { i->when(val k=blockers.optString(i)){"CASTLE"->tr("مستوى القلعة","Castle level");"PREVIOUS"->tr("العقد السابق","Previous contract");"QUEUE"->tr("طابور التسليم ممتلئ","Delivery queue full");"wheat","iron","gold"->resourceName(k);else->null} }.joinToString(" • ")
        val requirements="\n${tr("متطلب القلعة","Castle requirement")}: ${o.optInt("castle")}"+(if(o.has("previous"))"\n${tr("العقد السابق","Previous contract")}: ${civicName(o.optString("previous"))}" else "")+(if(o.optString("status")=="OPEN"&&missing.isNotBlank())"\n${tr("المتطلبات الناقصة","Missing requirements")}: $missing" else "")

        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(ImageView(this).apply{setImageResource(civicArt(id));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(96)))
        panel.addView(storeLabel(status+requirements+repeat+"\n${tr("مدة التسليم", "Delivery duration")}: ${timer(o.optLong("effectiveDurationMs",o.optLong("durationMs")))}",13f),LinearLayout.LayoutParams(-1,-2))
        panel.addView(storeLabel(tr("التكلفة","Cost"),15f,true),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(10)})
        panel.addView(rewardPanel(JSONObject().put("resources",o.optJSONObject("cost")?:JSONObject()),true),LinearLayout.LayoutParams(-1,-2))
        panel.addView(storeLabel(tr("المكافآت","Rewards"),15f,true),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(10)})
        panel.addView(rewardPanel(o.optJSONObject("reward")?:JSONObject()),LinearLayout.LayoutParams(-1,-2))
        royalChoices(name,rows,customContent=panel,backTo={showTrade()})
    }
    private fun showCampaigns() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalCampaign();return}
        val civic=requireNotNull(snapshot).derived.optJSONObject("civic") ?: JSONObject()
        val campaigns=civic.optJSONArray("campaigns") ?: org.json.JSONArray()
        val rows=mutableListOf<Pair<String,()->Unit>>()
        rows.add(tr("تحديث التقدم", "Refresh progress") to { refresh { showCampaigns() } })
        for(i in 0 until campaigns.length()) {
            val c=campaigns.optJSONObject(i) ?: continue;val id=c.optString("id");val name=civicName(id)
            val status=if(c.optBoolean("started")) "${tr("التقدم", "Progress")}: ${c.optLong("progress")}" else if(c.optBoolean("eligible")) tr("متاحة للبدء", "Available to start") else tr("مغلقة", "Locked")
            rows.add("$name • $status\n${tr("القلعة", "Castle")} ${c.optInt("castle")}" to { showCampaign(c) })
        }
        royalChoices(tr("الحملات الملكية", "Royal campaigns"),rows,R.drawable.btt_art_events,tr("ست حملات دائمة. يُحتسب التقدم من لحظة البدء، ولا تنتهي المكافآت.", "Six permanent campaigns. Progress starts at enrollment; rewards do not expire."),rowIcons=listOf(R.drawable.btt_art_events)+(0 until campaigns.length()).map { civicArt(campaigns.optJSONObject(it)?.optString("id")?:"") })
    }
    private fun seasonName(id:String):String=when(id){
        "ROYAL_WORKS_V1"->tr("نهضة العمران","Royal works")
        "HARVEST_ROADS_V1"->tr("طرق الحصاد","Harvest roads")
        "HOUSE_OF_KNOWLEDGE_V1"->tr("دار المعرفة","House of knowledge")
        "ROYAL_MUSTER_V1"->tr("ديوان الجند","Royal muster")
        else->tr("المهام الموسمية","Seasonal commissions")
    }
    private fun seasonArt(id:String):Int=when(id){
        "ROYAL_WORKS_V1"->R.drawable.btt_art_project
        "HARVEST_ROADS_V1"->R.drawable.btt_art_caravan
        "HOUSE_OF_KNOWLEDGE_V1"->R.drawable.btt_art_academy
        "ROYAL_MUSTER_V1"->R.drawable.btt_art_legion
        else->R.drawable.btt_art_festival
    }
    private fun seasonCounter(key:String):String=if(key=="train")tr("الوحدات المدربة المكتملة","Units trained")else civicCounterName(key)
    private fun seasonCounterArt(key:String):Int=if(key=="train"||key=="promote")R.drawable.btt_art_legion else metricArt(key)
    private fun seasonDate(week:Long):String{
        val format=java.text.SimpleDateFormat("yyyy-MM-dd",Locale.US)
        format.timeZone=java.util.TimeZone.getTimeZone("UTC")
        return format.format(java.util.Date(week*604800000L-259200000L))
    }
    private fun seasonTime(ms:Long):String{
        val hours=(ms.coerceAtLeast(0L)+3599999L)/3600000L
        return tr("${hours/24} يوم • ${hours%24} ساعة","${hours/24}d • ${hours%24}h")
    }
    private fun showRoyalOccasions(tab:Int=0,detail:String=""){
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.OCCASIONS); return }
        val snap=snapshot?:return
        val view=snap.derived.optJSONObject("royalEvents")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val active=view.optJSONObject("active")
        val windows=councilArray(view,"windows")
        val head=councilCard(panel,R.drawable.btt_art_governance,tr("المناسبات الملكية","Royal occasions"),
            tr("معاينة فردية • الاستحقاقات لا تنتهي","Personal preview • earned rewards never expire"),true)
        head.addView(storeLabel(tr("المكافآت المتاحة","Available rewards")+" • "+view.optLong("available"),14f,true))
        val honors=view.optJSONObject("honors")?:JSONObject()
        head.addView(storeLabel(tr("مراحل مكتسبة","Earned stages")+" "+honors.optLong("stages")+" • "+tr("أنواع مكتملة","Completed types")+" "+honors.optInt("breadth")+"/6"))
        var deadline=0L
        when(tab){
            0->{
                for(w in windows){
                    val id=w.getString("id");val template=w.getString("template");val open=w.optString("status")=="OPEN"
                    val next=if(open)w.getLong("endAtMs") else w.getLong("startAtMs")
                    if(deadline==0L||next<deadline)deadline=next
                    val c=councilCard(panel,OccasionPresentation.art(template),OccasionPresentation.title(template),
                        OccasionPresentation.date(w.getLong("startAtMs"))+" — "+OccasionPresentation.date(w.getLong("endAtMs")),open)
                    c.addView(storeLabel(if(open)tr("التسجيل مفتوح","Enrollment open")else tr("قادمة","Upcoming"),14f,true))
                    c.addView(storeLabel(tr("القلعة","Castle")+" "+w.optInt("castle")+" • "+tr("المملكة","Realm")+" "+w.optInt("realm")))
                    councilButton(c,if(detail==id)tr("إخفاء الشروط","Hide requirements")else tr("عرض المراحل والمكافآت","View stages and rewards")){showRoyalOccasions(0,if(detail==id)"" else id)}
                    if(detail==id)for((index,st) in councilArray(w,"stages").withIndex()){
                        c.addView(storeLabel(tr("المرحلة","Stage")+" "+(index+1),14f,true))
                        val req=st.getJSONObject("requires")
                        for(k in req.keys())c.addView(storeLabel(seasonCounter(k)+" • "+councilNumber(req.optLong(k))))
                        c.addView(rewardPanel(st.getJSONObject("reward")))
                    }
                    val selected=active?.optString("id")==id
                    councilButton(c,if(selected)tr("عرض تقدمي","My progress")else tr("معاينة التسجيل المجاني","Preview free enrollment"),selected||w.optBoolean("canEnroll")){
                        if(selected)showRoyalOccasions(1)else quote(action("ENROLL_OCCASION","eventId" to id),OccasionPresentation.title(template)){showRoyalOccasions(1)}
                    }
                }
                if(windows.none{it.optString("status")=="OPEN"})panel.addView(storeLabel(tr("لا توجد مناسبة مفتوحة الآن.","No occasion is open now.")))
            }
            1->{
                if(active==null)panel.addView(storeLabel(tr("لم تسجل في مناسبة بعد.","You have not enrolled in an occasion yet.")))
                else {
                    val template=active.getString("template");val open=active.optString("status")=="OPEN"
                    if(open)deadline=active.getLong("endAtMs")
                    val c=councilCard(panel,OccasionPresentation.art(template),OccasionPresentation.title(template),if(open)tr("جارية","Active")else tr("منتهية","Closed"),true)
                    councilProgress(c,active.optLong("achieved"),3)
                    c.addView(storeLabel(tr("يحتسب الإنجاز بعد التسجيل وقبل الإغلاق.","Only activity completed after enrollment and before closing counts."),12f))
                    val progress=active.getJSONObject("progress")
                    for(st in councilArray(active,"stages")){
                        val stage=councilCard(panel,OccasionPresentation.art(template),tr("المرحلة","Stage")+" "+st.optInt("tier"),if(st.optBoolean("achieved"))tr("مكتسبة","Earned")else tr("الشروط","Requirements"),st.optBoolean("achieved"))
                        val req=st.getJSONObject("requires")
                        for(k in req.keys())stage.addView(requirementCard(seasonCounterArt(k),seasonCounter(k),progress.optLong(k),req.optLong(k)))
                        stage.addView(rewardPanel(st.getJSONObject("reward")))
                    }
                }
                councilButton(panel,tr("المكافآت المكتسبة","Earned rewards")){showRoyalOccasions(2)}
            }
            2->{
                val rewards=councilArray(view,"rewards").filter{it.optLong("earned")>0}
                if(rewards.isEmpty())panel.addView(storeLabel(tr("لا توجد استحقاقات بعد.","No entitlements yet.")))
                for(r in rewards){
                    val template=r.getString("template");val tier=r.getInt("tier")
                    val c=councilCard(panel,OccasionPresentation.art(template),OccasionPresentation.title(template)+" • "+tier,tr("متاحة","Available")+" "+r.optLong("available"),r.optLong("available")>0)
                    c.addView(rewardPanel(r.getJSONObject("reward")))
                    councilButton(c,tr("استلام واحدة","Claim one"),r.optLong("available")>0){quote(action("CLAIM_OCCASION","template" to template,"tier" to tier,"claimNumber" to r.getLong("claimNumber")),OccasionPresentation.title(template)){showRoyalOccasions(2)}}
                }
            }
            else->{
                val history=councilArray(view,"history").reversed()
                if(history.isEmpty())panel.addView(storeLabel(tr("لا يوجد سجل سابق.","No previous enrollment.")))
                for(h in history){
                    val template=h.getString("template");val c=councilCard(panel,OccasionPresentation.art(template),OccasionPresentation.title(template),OccasionPresentation.date(h.getLong("startAtMs")))
                    councilProgress(c,h.optLong("achieved"),3)
                }
            }
        }
        councilButton(panel,tr("تحديث","Refresh")){refresh{showRoyalOccasions(tab,detail)}}
        royalChoices(tr("المناسبات الملكية","Royal occasions"),emptyList(),topContent=royalTabs(listOf(tr("الجدول","Calendar"),tr("تقدمي","Progress"),tr("المكافآت","Rewards"),tr("السجل","History")),tab){showRoyalOccasions(it)},
            customContent=panel,backTo={showEventSection(0)},liveDeadline=deadline,onDeadline={refresh{showRoyalOccasions(tab,detail)}},liveFormatter={tr("تغيير الجدول بعد: ","Calendar changes in: ")+seasonTime(it)})
    }
    private fun showSeasonBoard(tab:Int=0){
        val snap=snapshot?:return;val season=snap.derived.optJSONObject("season")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val active=season.optJSONObject("active")
        val level=season.optInt("realmLevel");val required=season.optInt("requiredRealm")
        val overview=councilCard(panel,R.drawable.btt_art_festival,tr("ديوان المهام الموسمية","Seasonal commissions"),tr("دورة أسبوعية • اختيار مسار واحد","Weekly cycle • choose one route"),active!=null)
        overview.addView(storeLabel(tr("المملكة: $level / $required","Realm: $level / $required"),14f,true))
        overview.addView(storeLabel(tr("معاينة محلية • تقدم حسابك فقط","Local preview • personal progress only"),11f))
        overview.addView(storeLabel(tr("تبدأ الدورة كل اثنين 00:00 UTC","Cycle starts Monday 00:00 UTC"),11f))
        overview.addView(storeLabel(if(active!=null)tr("المسار المختار: ","Selected route: ")+seasonName(active.optString("route")) else if(level<required)tr("تُفتح المشاركة عند مستوى المملكة 25","Participation unlocks at realm level 25")else tr("اختر المسار الأنسب لتطور مدينتك","Choose the route that fits your city"),13f))
        overview.addView(storeLabel(tr("المكافآت المكتسبة لا تنتهي عند إغلاق الدورة.","Earned rewards remain claimable after the cycle ends."),12f))
        when(tab){
            0->for(route in councilArray(season,"routes")){
                val id=route.optString("id");val selected=route.optBoolean("selected")
                val text=when{selected->tr("مسارك الحالي","Your current route");active!=null->tr("تم اختيار مسار آخر","Another route selected");level<required->tr("شرط المملكة غير مكتمل","Realm requirement not met");!route.optBoolean("eligible")->tr("شرط القلعة غير مكتمل","Castle requirement not met");else->tr("متاح للاختيار","Available")}
                val card=councilCard(panel,seasonArt(id),seasonName(id),text+" • "+tr("القلعة","Castle")+" ${route.optInt("castle")}",selected)
                if(selected){val done=councilArray(route,"stages").count{it.optBoolean("achieved")};councilProgress(card,done.toLong(),3L);card.addView(storeLabel(tr("المراحل المكتملة: $done / 3","Stages completed: $done / 3")))}
                councilButton(card,tr("الشروط والمكافآت","Requirements & rewards")){showSeasonRoute(id)}
            }
            1->{
                val rewards=councilArray(season,"rewards").filter{it.optLong("earned")>0}
                if(rewards.isEmpty())panel.addView(storeLabel(tr("لا توجد مكافآت موسمية مكتسبة بعد.","No seasonal rewards earned yet.")))
                for(r in rewards){
                    val id=r.optString("route");val stage=r.optInt("tier");val available=r.optLong("available")
                    val card=councilCard(panel,seasonArt(id),seasonName(id)+" • "+tr("المرحلة","Stage")+" $stage",tr("متاح: $available • مستلم: ${r.optLong("claimed")}","Available: $available • Claimed: ${r.optLong("claimed")}"),available>0)
                    card.addView(rewardPanel(r.optJSONObject("reward")?:JSONObject()),LinearLayout.LayoutParams(-1,-2))
                    councilButton(card,if(available>0)tr("استلام مكافأة واحدة","Claim one reward")else tr("تم استلام جميع المكافآت","All rewards claimed"),available>0){
                        quote(action("CLAIM_SEASON","season" to id,"tier" to stage,"claimNumber" to r.optLong("claimNumber")),seasonName(id)){showSeasonBoard(1)}
                    }
                }
            }
            2->{
                val history=councilArray(season,"history")
                if(history.isEmpty())panel.addView(storeLabel(tr("لا توجد دورات سابقة مسجلة.","No previous cycles recorded.")))
                for(h in history){
                    val id=h.optString("route");val completed=h.optInt("achieved");val card=councilCard(panel,seasonArt(id),seasonName(id),seasonDate(h.optLong("week"))+" • "+tr("المراحل المكتملة: $completed / 3","Completed stages: $completed / 3"))
                    councilProgress(card,completed.toLong(),3L)
                    val progress=h.optJSONObject("progress")?:JSONObject()
                    for(k in progress.keys())card.addView(storeLabel(seasonCounter(k)+": "+councilNumber(progress.optLong(k))))
                }
                panel.addView(storeLabel(tr("يعرض السجل آخر 8 دورات مشاركة؛ تبقى جميع الاستحقاقات محفوظة.","Shows the last 8 joined cycles; all earned rewards are retained."),11f))
            }
        }
        councilButton(panel,tr("تحديث التقدم","Refresh progress")){refresh{showSeasonBoard(tab)}}
        royalChoices(tr("المهام الموسمية","Seasonal commissions"),emptyList(),
            topContent=royalTabs(listOf(tr("المسارات","Routes"),tr("المكافآت","Rewards"),tr("السجل","History")),tab){showSeasonBoard(it)},
            customContent=panel,backTo={showEventSection(0)},liveDeadline=season.optLong("endAtMs"),
            onDeadline={showSeasonBoard(tab)},liveFormatter={tr("الدورة التالية بعد: ","Next cycle in: ")+seasonTime(it)})
    }
    private fun showSeasonRoute(id:String){
        val snap=snapshot?:return;val season=snap.derived.optJSONObject("season")?:return
        val route=councilArray(season,"routes").firstOrNull{it.optString("id")==id}?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val selected=route.optBoolean("selected")
        val card=councilCard(panel,seasonArt(id),seasonName(id),tr("متطلب القلعة: ${route.optInt("castle")}","Castle requirement: ${route.optInt("castle")}"),selected)
        val eligible=route.optBoolean("eligible")
        if(eligible){
            card.addView(storeLabel(tr("الاختيار مجاني ونهائي لهذه الدورة. يُحتسب الإنجاز بعد الانضمام.","Free selection, fixed for this cycle. Progress counts after joining.")))
            councilButton(card,tr("اختيار هذا المسار","Select this route")){quote(action("ENROLL_SEASON","season" to id,"week" to season.optLong("week")),seasonName(id)){showSeasonRoute(id)}}
        }else card.addView(storeLabel(if(selected)tr("مسارك المختار لهذه الدورة","Your selected route this cycle")else tr("المشاركة غير متاحة لهذا المسار الآن","This route is not currently available")))
        for(stage in councilArray(route,"stages")){
            val tier=stage.optInt("tier");val done=stage.optBoolean("achieved")
            val stageCard=councilCard(panel,seasonArt(id),tr("المرحلة $tier","Stage $tier"),if(done)tr("اكتملت • المكافأة محفوظة","Completed • reward saved")else tr("أكمل جميع الشروط","Complete every requirement"),done)
            for(req in councilArray(stage,"requirements")){
                val k=req.optString("counter");stageCard.addView(requirementCard(seasonCounterArt(k),seasonCounter(k),req.optLong("progress"),req.optLong("target")),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
            }
            stageCard.addView(rewardPanel(stage.optJSONObject("reward")?:JSONObject()),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
        }
        if(selected){
            when(id){
                "ROYAL_WORKS_V1"->{councilButton(panel,tr("إدارة المباني","Manage buildings")){showAdministration()};councilButton(panel,tr("العودة إلى المدينة لجمع الموارد","Return to city to collect")){}}
                "HARVEST_ROADS_V1"->{councilButton(panel,tr("فتح خريطة المملكة","Open kingdom map")){showWorld()};councilButton(panel,tr("العودة إلى المدينة لجمع الموارد","Return to city to collect")){}}
                "HOUSE_OF_KNOWLEDGE_V1"->{councilButton(panel,tr("فتح الأبحاث","Open research")){showResearch()};councilButton(panel,tr("فتح الأبطال","Open heroes")){showHeroes()}}
                "ROYAL_MUSTER_V1"->councilButton(panel,tr("فتح المعسكر","Open camp")){showCamp()}
            }
        }
        councilButton(panel,tr("عرض المكافآت المكتسبة","View earned rewards")){showSeasonBoard(1)}
        councilButton(panel,tr("تحديث التقدم","Refresh progress")){refresh{showSeasonRoute(id)}}
        royalChoices(seasonName(id),emptyList(),customContent=panel,backTo={showSeasonBoard()},
            liveDeadline=season.optLong("endAtMs"),onDeadline={showSeasonBoard()},liveFormatter={tr("الدورة التالية بعد: ","Next cycle in: ")+seasonTime(it)})
    }
    private fun civicCounterName(key:String):String = when(key) {
        "build" -> tr("ترقيات المباني المكتملة", "Completed building upgrades")
        "collect" -> tr("الموارد المجموعة", "Resources collected")
        "research" -> tr("الأبحاث المكتملة", "Completed research")
        "hero" -> tr("مستويات الأبطال المكتسبة", "Hero levels gained")
        "explore" -> tr("الرحلات المكتملة", "Completed journeys")
        "promote" -> tr("الوحدات المرقاة", "Promoted units")
        "heritage" -> tr("مستويات العمران المكتملة","Completed civic levels")
        "academy" -> tr("مستويات الأكاديمية المكتملة","Completed academy levels")
        "deliveries" -> tr("التسليمات المستلمة","Claimed deliveries")
        "skins" -> tr("الزينات المملوكة","Owned skins")
        else -> key
    }
    private fun showCampaign(c:JSONObject) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalCampaign(c.optString("id"));return}
        val id=c.optString("id");val name=civicName(id);val rows=mutableListOf<Pair<String,()->Unit>>()
        if(c.optBoolean("eligible")) rows.add(tr("بدء الحملة", "Start campaign") to { quote(action("START_CAMPAIGN","campaign" to id),name) })
        val milestones=c.optJSONArray("milestones") ?: org.json.JSONArray()
        for(i in 0 until milestones.length()) {
            val m=milestones.optJSONObject(i) ?: continue;val tier=m.optInt("tier");val target=m.optLong("target");val ready=m.optBoolean("ready")
            val status=if(m.optBoolean("claimed")) tr("مستلمة", "Claimed") else if(ready) tr("استلام المكافأة", "Claim reward") else tr("غير مكتملة", "Incomplete")
            rows.add("${tr("المرحلة", "Milestone")} $tier • ${minOf(c.optLong("progress"),target)}/$target • $status\n${civicReward(m.optJSONObject("reward") ?: JSONObject())}" to { if(ready)quote(action("CLAIM_CAMPAIGN","campaign" to id,"tier" to tier),name) else showCampaigns() })
        }
        rows.add(tr("العودة إلى الحملات", "Back to campaigns") to { showCampaigns() })
        royalChoices(name,rows,R.drawable.btt_art_events,civicCounterName(c.optString("counter"))+"\n"+tr("المراحل مترابطة؛ استلم مكافأة كل مرحلة بالترتيب.", "Claim milestones in order."))
    }
    private fun agendaPhase(phase:AgendaPhase):String=when(phase){
        AgendaPhase.RUNNING->tr("قيد التنفيذ","Running")
        AgendaPhase.ACTIVE->tr("مفعّل","Active")
        AgendaPhase.AWAITING->if(cityRoute!=null)tr("بانتظار تحديث السيرفر","Awaiting server update")else tr("بانتظار تحديث المدينة","Awaiting city refresh")
        AgendaPhase.OUTBOUND->tr("في طريق الذهاب","Outbound")
        AgendaPhase.RETURNING->tr("في طريق العودة","Returning")
        AgendaPhase.ASSEMBLY->tr("تجميع الحشد","Assembly")
        AgendaPhase.STATIONED->tr("متمركز","Stationed")
        AgendaPhase.DEFENDING->tr("دفاع محجوز","Defense committed")
        AgendaPhase.WORKING->tr("تنفيذ المهمة","Working")
        AgendaPhase.RESERVED->tr("محجوز للمنافسة","Reserved")
        AgendaPhase.GATHERING->tr("جمع الموارد","Gathering")
    }
    private fun agendaTitle(r:AgendaRow):String=when(r.group){
        AgendaGroup.WORK->operationName(r.kind)
        AgendaGroup.CARAVAN->tr("قافلة موارد","Resource caravan")+" • "+resourceName(r.subject.orEmpty())
        AgendaGroup.PROTECTION->if(r.kind=="VIP") "VIP" else tr("حماية القلعة","Castle protection")
        AgendaGroup.ARMY->when(r.kind){
            "CITY"->if(r.defender)tr("دفاع القلعة","Castle defense")else tr("مسيرة عسكرية","Army march")
            "RALLY"->if(r.defender)tr("دفاع ضد حشد","Rally defense")else tr("حشد التحالف","Alliance rally")
            "SUPPORT"->tr("تعزيز الحلفاء","Allied reinforcement")
            "GARRISON"->tr("الحامية الدائمة","Standing garrison")
            "FRONTIER"->tr("مهمة إقليمية","Regional mission")
            "WILDLIFE"->tr("مواجهة البرية","Wilderness encounter")
            "CONTEST"->tr("منافسة أرض","Land contest")
            "PALACE"->tr("احتلال القصر","Palace occupation")
            "JOURNEY"->tr("رحلة ملكية","Royal journey")
            "TRIAL"->tr("تحدي الراية","Banner trial")
            else->tr("مهمة الجيش","Army duty")
        }
    }
    private fun agendaArt(r:AgendaRow):Int=when(r.group){
        AgendaGroup.WORK->operationArt(r.kind,r.subject.orEmpty())
        AgendaGroup.CARAVAN->R.drawable.btt_art_caravan
        AgendaGroup.PROTECTION->if(r.kind=="VIP")R.drawable.btt_art_vip else R.drawable.btt_art_shield
        AgendaGroup.ARMY->if(r.kind in setOf("CITY","RALLY"))R.drawable.btt_art_battle else if(r.kind in setOf("FRONTIER","WILDLIFE","CONTEST"))R.drawable.btt_art_world else R.drawable.btt_art_legion
    }
    private fun manageAgenda(r:AgendaRow){
        val current=cityAgenda?.rows?.firstOrNull{it.key==r.key} ?: return
        when(current.group){
            AgendaGroup.CARAVAN->showExpedition(current.id)
            AgendaGroup.WORK->{
                val job=jobs().firstOrNull{it.optString("id")==current.jobId} ?: return
                when(job.getString("kind")){
                    "CIVIC_DELIVERY"->showTrade()
                    "LOGISTICS"->showLogistics(job.optString("target").toIntOrNull())
                    else->showOperationDetail(job,operationTarget(current.kind,current.subject.orEmpty()))
                }
            }
            AgendaGroup.PROTECTION->if(current.kind=="VIP")showVip()else showProtection()
            AgendaGroup.ARMY->when(current.kind){
                "FRONTIER"->if(cityRoute!=null)openShared(PreviewCityRoute.Section.FRONTIER)else showFrontier(current.region)
                "JOURNEY"->if(cityRoute!=null)openShared(PreviewCityRoute.Section.JOURNEYS)else showAdventures(1)
                "TRIAL"->if(cityRoute!=null)openShared(PreviewCityRoute.Section.TRIALS)else showBannerTrials()
                "CITY","SUPPORT","GARRISON"->openShared(PreviewCityRoute.Section.CITY_MARCHES)
                "RALLY"->openShared(PreviewCityRoute.Section.RALLIES)
                "PALACE"->openShared(PreviewCityRoute.Section.PALACE)
                "WILDLIFE","CONTEST"->openShared(PreviewCityRoute.Section.WORLD,current.target)
                else->openShared(PreviewCityRoute.Section.ARMY)
            }
        }
    }
    private fun showCityAgenda(filter:Int=0){
        val agenda=cityAgenda ?: run{showAdministration();return}
        val snap=snapshot ?: return
        agendaFilter=filter
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val counts=agenda.counts
        val head=councilCard(panel,R.drawable.btt_art_operations,tr("ديوان العمليات","Operations desk"),
            tr("أعمال ${counts.jobs} • فيالق ${counts.army} • قوافل ${counts.caravans}","Jobs ${counts.jobs} • Duties ${counts.army} • Caravans ${counts.caravans}"))
        head.addView(storeLabel(tr("خارج المعسكر: ${counts.away} • الحامية: ${counts.stationed}","Away: ${counts.away} • Garrison: ${counts.stationed}"),13f))
        if(counts.incoming>0)head.addView(storeLabel(tr("دفاع نشط: ${counts.incoming}","Active defense: ${counts.incoming}"),15f,true))
        if(cityRoute!=null)councilButton(head,tr("جاهزية دفاع القلعة والتعزيزات","Castle defense readiness & reserves")){openShared(PreviewCityRoute.Section.CITY_MARCHES)}
        head.addView(storeLabel(if(BuildConfig.BTT_STAGE_PREVIEW||BuildConfig.BTT_LIVE_SERVER)tr("حالة الخادم المعتمدة","Server-confirmed snapshot")else if(cityRoute!=null)tr("حالة عالم التدريب المعزول","Isolated practice snapshot")else tr("حالة المدينة الفردية","Solo city snapshot"),12f))
        councilButton(head,tr("تحديث العمليات","Refresh operations")){activeDialog?.dismiss();refresh{showCityAgenda(filter)}}
        if(cityRoute!=null)councilButton(head,tr("سلامة العمليات المحفوظة","Saved work integrity")){showCityRecovery()}
        councilButton(head,tr("إعدادات تذكيرات العمليات","Operation reminder settings")){reminderControls.show()}
        val filters=listOf(tr("الكل","All"),tr("أعمال المدينة","City works"),tr("الجيش","Army"),tr("القوافل","Caravans"),tr("الحماية","Protection"))
        for(indices in listOf(0..2,3..4)){
            val filterRow=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            panel.addView(filterRow,LinearLayout.LayoutParams(-1,-2))
            for(index in indices){
                val filterButton=storeLabel(filters[index],13f,true).apply{
                    background=royalTileBackground();minHeight=dp(44);gravity=Gravity.CENTER
                    alpha=if(index==filter) 1f else .72f
                    isSelected=index==filter
                    safeClick{showCityAgenda(index)}
                }
                filterRow.addView(filterButton,LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(2),dp(3),dp(2),dp(3))})
            }
        }
        val selected=agenda.rows.filter{filter==0||it.group.ordinal+1==filter}
        val clocks=mutableListOf<Pair<TextView,Long>>()
        if(selected.isEmpty())panel.addView(storeLabel(tr("لا توجد عمليات جارية.","No active operations."),14f,true))
        for(r in selected){
            val subject=if(r.group==AgendaGroup.WORK && r.subject!=null)operationTarget(r.kind,r.subject)else ""
            val c=councilCard(panel,agendaArt(r),agendaTitle(r),listOf(agendaPhase(r.phase),subject).filter{it.isNotBlank()}.joinToString(" • "))
            r.slot?.let{slot->
                val label=if(slot==0)tr("دفاع المدينة","City defense")else tr("الفيلق $slot • القوات ${r.unitCount}","Corps $slot • Troops ${r.unitCount}")
                c.addView(storeLabel(label,13f))
            }
            r.target?.let{c.addView(storeLabel("X: ${it.x} • Y: ${it.y}",13f))}
            r.nextAtMs?.let{end->
                val left=snap.remainingMs(end)
                val clock=storeLabel(if(left==0L)agendaPhase(AgendaPhase.AWAITING)else tr("المرحلة التالية بعد: ","Next transition: ")+timer(left),14f,true)
                c.addView(clock);clocks.add(clock to end)
            }
            councilButton(c,tr("إدارة العملية","Manage operation")){manageAgenda(r)}
            if(cityRoute!=null && r.target!=null && r.target.matches(agenda.realm))councilButton(c,tr("عرض الهدف على الخريطة","Locate target")){openShared(PreviewCityRoute.Section.WORLD,r.target)}
        }
        val links=councilCard(panel,R.drawable.btt_art_governance,tr("مجلس القيادة","Command council"),"")
        if(cityRoute!=null){
            councilButton(links,tr("دليل أنظمة المملكة","Kingdom systems directory")){showConnectedDirectory()}
            councilButton(links,tr("قيادة الفيالق","Corps command")){openShared(PreviewCityRoute.Section.ARMY)}
            councilButton(links,tr("البريد والتقارير","Mail & reports")){openShared(PreviewCityRoute.Section.COMMAND_REPORTS)}
        }else{
            councilButton(links,tr("التشكيلات","Formations")){showFormations()}
            councilButton(links,tr("البريد والتقارير","Mail & reports")){showRoyalMail()}
        }
        councilButton(links,tr("إدارة المدينة","City administration")){showAdministration()}
        if(BuildConfig.BTT_LIVE_SERVER)originalLedger(tr("عمليات المملكة","Kingdom operations"),R.drawable.btt_art_operations,panel)
        else royalChoices(tr("عمليات المملكة","Kingdom operations"),emptyList(),customContent=panel)
        agendaDialog=activeDialog;agendaTimers.clear();agendaTimers.addAll(clocks)
    }
    private fun operationName(kind:String):String = when(kind) {
        "FORTIFICATION_REPAIR" -> tr("إصلاح التحصينات", "Fortification repair"); "FORTIFICATION" -> tr("التحصينات", "Fortifications"); "HAZM" -> tr("الحزم", "Hazm"); "BUILD" -> tr("البناء", "Construction"); "TRAIN" -> tr("التدريب", "Training"); "PROMOTE" -> tr("الترقية", "Promotion"); "HEAL","HEAL_GROUP" -> tr("العلاج", "Healing")
        "RESEARCH","ACADEMY" -> tr("الأبحاث", "Research"); "HERO" -> tr("الأبطال", "Heroes"); "WEAPON" -> tr("المعدات", "Equipment")
        "FRONTIER" -> tr("المهام الميدانية","Regional commissions"); "LOGISTICS" -> tr("محطات القوافل","Caravan stations"); "HERITAGE" -> tr("العمران", "Civic works"); "EXPLORE","ROYAL_JOURNEY" -> tr("الرحلات", "Journeys"); "CIVIC_DELIVERY" -> tr("التسليم التجاري", "Trade delivery"); "BANNER_TRIAL" -> tr("تحديات الراية","Banner challenges"); else -> kind
    }
    private fun operationTarget(kind:String,target:String):String=when(kind){"FRONTIER"->FrontierPresentation.target(target);"LOGISTICS"->ProvincePresentation.region(target.toIntOrNull() ?: 0);"BANNER_TRIAL"->bannerName(target);"HERITAGE"->heritageName(target);"CIVIC_DELIVERY"->civicName(target);"ROYAL_JOURNEY"->adventureName(target);"ACADEMY"->studyName(target);"RESEARCH"->branchName(target);"HERO"->heroName(target.toIntOrNull()?:0);"TRAIN","PROMOTE","HEAL"->troopName(target.substringBefore(':'))+" T"+target.substringAfter(':');"WEAPON"->when(target){"1"->tr("سيف اللهب الملعون","Cursed Flame Sword");"2"->tr("فأس الجليد","Ice Axe");"3"->tr("درع الجبابرة","Titan Shield");"4"->tr("رمح التنين","Dragon Spear");else->tr("المعدات","Equipment")};"EXPLORE"->tr("موقع الموارد","Resource site");else->plots.firstOrNull{it.key==target}?.let{tr(it.ar,it.en)}?:if(target=="ROYAL_CAMP")tr("المعسكر","Camp")else target}
    private fun operationArt(kind:String,target:String):Int=when(kind){"FRONTIER"->R.drawable.btt_art_legion;"LOGISTICS"->R.drawable.btt_art_caravan;"BANNER_TRIAL"->R.drawable.btt_art_legion;"HERITAGE"->heritageArt(target);"ACADEMY"->R.drawable.btt_art_wisdom;"RESEARCH"->branchArt(target);"BUILD","HAZM"->R.drawable.btt_art_research_construction;"TRAIN"->R.drawable.btt_art_research_training;"PROMOTE"->R.drawable.btt_art_legion;"HEAL","HEAL_GROUP"->R.drawable.btt_art_hospital;"HERO"->heroPortraits.getOrNull((target.toIntOrNull()?:0)-1)?:R.drawable.btt_art_heroes;"WEAPON"->R.drawable.btt_art_equipment;"CIVIC_DELIVERY"->R.drawable.btt_art_caravan;"EXPLORE","ROYAL_JOURNEY"->R.drawable.btt_art_world;else->R.drawable.btt_art_operations}
    private fun availableSpeedups(j:JSONObject):List<JSONObject>{val a=snapshot?.derived?.optJSONObject("speedupOptions")?.optJSONArray(j.optString("id"))?:return emptyList();return (0 until a.length()).mapNotNull{a.optJSONObject(it)}}
    private fun showOperations(filter:Int=0) {
        if(BuildConfig.BTT_LIVE_SERVER&&filter==0&&cityAgenda!=null){showCityAgenda();return}
        val snap=requireNotNull(snapshot);val all=jobs().sortedBy{it.optLong("endsAtMs")}
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val filters=listOf(tr("الكل","All"),tr("البناء","Construction"),tr("الرحلات","Journeys"),tr("الأبحاث","Research"),tr("أخرى","Other"))
        fun category(kind:String)=when(kind){"BUILD","HAZM","HERITAGE","LOGISTICS"->1;"EXPLORE","ROYAL_JOURNEY","CIVIC_DELIVERY","BANNER_TRIAL","FRONTIER"->2;"RESEARCH","ACADEMY"->3;else->4}
        val selected=all.filter{filter==0||category(it.optString("kind"))==filter}
        val meters=mutableListOf<OperationMeter>()
        val overview=councilCard(panel,R.drawable.btt_art_operations,tr("الأعمال الجارية","Active work"),"${selected.size} / ${all.size}")
        councilButton(overview,tr("إدارة الطوابير والتسريعات","Queue & speedup desk")){showWorkDesk()}
        councilButton(overview,tr("إعدادات تذكيرات العمليات","Operation reminder settings")){reminderControls.show()}
        councilButton(overview,tr("تحديث البيانات","Refresh data")){refresh{showOperations(filter)}}
        for(j in selected){
            val kind=j.optString("kind");val target=j.optString("target");val name=operationTarget(kind,target)
            val card=councilCard(panel,operationArt(kind,target),name,operationName(kind))
            val left=snap.remainingMs(j.optLong("endsAtMs"));val total=(j.optLong("endsAtMs")-j.optLong("startsAtMs")).coerceAtLeast(1L)
            val text=storeLabel(tr("المتبقي: ","Remaining: ")+timer(left),17f,true);card.addView(text)
            val bar=ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=1000;progress=(1000.0*(total-left)/total).toInt().coerceIn(0,1000);progressTintList=android.content.res.ColorStateList.valueOf(0xFFE3B968.toInt())}
            card.addView(bar,LinearLayout.LayoutParams(-1,dp(12)));meters.add(OperationMeter(j,text,bar))
            councilButton(card,tr("إدارة العملية","Manage operation")){when(kind){"FRONTIER"->showFrontier(target.substringBefore(':').toIntOrNull());"BANNER_TRIAL"->showBannerTrials();"CIVIC_DELIVERY"->showTrade();"ROYAL_JOURNEY"->showAdventures(1);"EXPLORE"->showExpedition(j.optString("id"));else->showOperationDetail(j,name)}}
        }
        if(selected.isEmpty())panel.addView(storeLabel(tr("لا توجد أعمال في هذا القسم","No active work in this section")))
        councilButton(panel,tr("سجل العمليات المكتملة","Completed operations")){showAdministration(4)}
        royalChoices(tr("مركز العمليات","Operations center"),emptyList(),customContent=panel,topContent=royalTabs(filters,filter){showOperations(it)},backTo={showAdministration()})
        operationsDialog=activeDialog;operationMeters.clear();operationMeters.addAll(meters);operationFilter=filter
    }
    private fun workDeskTitle(j:JSONObject):String {
        val kind=j.getString("kind");val target=j.getString("target")
        return operationName(kind)+" • "+operationTarget(kind,target)
    }
    private fun workDeskResources(o:JSONObject):String = listOf("wheat","iron","gold").joinToString(" • "){k->resourceName(k)+" "+o.getLong(k)}
    private fun workDeskUnits(o:JSONObject?):String {
        val units=o?:return ""
        return units.keys().asSequence().sorted().joinToString(" • "){k->troopName(k.substringBefore(':'))+" T"+k.substringAfter(':')+" × "+units.getLong(k)}
    }
    private fun showWorkManual(j:JSONObject) {
        val options=availableSpeedups(j)
        val left=snapshot?.remainingMs(j.getLong("endsAtMs"))?:0L
        val entries=options.mapNotNull{o->
            val key=o.getString("item")
            val max=WorkOrderPresentation.maxQuantity(left,o.getLong("durationMs"),o.getInt("count"))
            if(max<=0) null else itemName(key)+" × "+max to {
                val edit=EditText(this).apply{inputType=android.text.InputType.TYPE_CLASS_NUMBER;setSingleLine(true);setText("1")}
                dialog(AlertDialog.Builder(this).setTitle(itemName(key)).setMessage("1 – $max").setView(edit)
                    .setNegativeButton(tr("إلغاء","Cancel"),null).setPositiveButton(tr("معاينة","Preview")){_,_->
                        val n=edit.text.toString().toIntOrNull()
                        if(n!=null&&n in 1..max){
                            val order=JSONObject().put("jobId",j.getString("id")).put("endsAtMs",j.getLong("endsAtMs")).put("items",JSONObject().put(key,n))
                            quote(action("SPEEDUP_WORK_PLAN","orders" to org.json.JSONArray().put(order)),workDeskTitle(j)){showWorkDesk()}
                        }else{Toast.makeText(this,tr("عدد غير صالح","Invalid quantity"),Toast.LENGTH_SHORT).show();showWorkDesk()}
                    })
            }
        }
        royalChoices(tr("اختيار أدوات التسريع","Choose speedups"),entries,R.drawable.btt_art_speed,backTo={showWorkDesk()})
    }
    private fun showWorkDesk(history:Boolean=false) {
        val d=snapshot?.derived?.optJSONObject("workOrders")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val heading=councilCard(panel,R.drawable.btt_art_operations,tr("إدارة الأعمال","Work desk"),tr("الطوابير والحجوزات","Queues & reservations"))
        councilButton(heading,tr("تحديث البيانات","Refresh data")){refresh{showWorkDesk(history)}}
        if(!history)councilButton(heading,tr("خطة تطوير المدينة","City development plan")){showDevelopmentPlan()}
        if(history){
            val records=councilArray(d,"history")
            if(records.isEmpty())panel.addView(storeLabel(tr("لا توجد إيصالات جديدة بعد","No new receipts yet")))
            for(j in records){
                val done=j.getString("status")=="COMPLETE"
                val c=councilCard(panel,operationArt(j.getString("kind"),j.getString("target")),workDeskTitle(j),if(done)tr("مكتمل","Completed") else tr("ملغى","Cancelled"))
                c.addView(storeLabel(OccasionPresentation.date(j.getLong("atMs"))+" • "+tr("الكمية","Amount")+" "+j.getLong("amount")))
                val units=workDeskUnits(j.optJSONObject("units"))
                if(units.isNotEmpty())c.addView(storeLabel(units))
                c.addView(storeLabel(tr("التكلفة الأصلية","Original cost")+" • "+workDeskResources(j.getJSONObject("cost"))))
                if(!done)c.addView(storeLabel(tr("المسترد","Refund")+" • "+workDeskResources(j.getJSONObject("refund"))))
            }
        }else{
            val shared=d.optJSONObject("shared")
            if(shared!=null){
                val c=councilCard(panel,R.drawable.btt_art_speed,tr("التسريع المشترك","Shared speedup plan"),tr("دون تجاوز المواعيد في الاقتراح","Suggested without overshooting deadlines"))
                c.addView(storeLabel(tr("الوقت الإجمالي المختصر","Total time saved")+" • "+timer(shared.getLong("effectiveMs"))))
                councilButton(c,tr("معاينة التسريع المشترك","Preview shared speedup")){quote(action("SPEEDUP_WORK_PLAN","orders" to shared.getJSONArray("orders")),tr("تسريع الطوابير","Speed up queues")){showWorkDesk()}}
            }
            for(f in councilArray(d,"horizons")){
                val c=councilCard(panel,R.drawable.btt_art_camp,tr("توقع اكتمال الأعمال","Projected completions"),tr("خلال ساعات","Hours ahead")+" "+f.getInt("hours"))
                c.addView(storeLabel(tr("تدريب","Training")+" "+f.getLong("trained")+" • "+tr("ترقية","Promotion")+" "+f.getLong("promoted")+" • "+tr("علاج","Healing")+" "+f.getLong("healed")))
            }
            val rows=councilArray(d,"rows")
            for(j in rows){
                val c=councilCard(panel,operationArt(j.getString("kind"),j.getString("target")),workDeskTitle(j),tr("متبقٍ عند التحديث","Remaining at refresh")+" "+timer(j.getLong("remainingMs")))
                c.addView(storeLabel(tr("الكمية","Amount")+" "+j.getLong("amount")))
                val units=workDeskUnits(j.optJSONObject("units"));if(units.isNotEmpty())c.addView(storeLabel(units))
                for(key in listOf("noWaste","finish")){
                    val plan=j.optJSONObject(key)?:continue
                    if(key=="finish" && j.optJSONObject("noWaste")?.optInt("completed")==1)continue
                    val name=if(key=="finish")tr("معاينة الإتمام","Preview completion") else tr("تسريع دون هدر","Speed up without waste")
                    councilButton(c,name+" • "+timer(plan.getLong("effectiveMs"))){quote(action("SPEEDUP_WORK_PLAN","orders" to plan.getJSONArray("orders")),workDeskTitle(j)){showWorkDesk()}}
                }
                if(availableSpeedups(j).isNotEmpty())councilButton(c,tr("اختيار عدد التسريعات","Choose speedup quantity")){showWorkManual(j)}
                val refund=j.optJSONObject("refundable")
                if(refund!=null)councilButton(c,tr("معاينة الإلغاء","Preview cancellation")){quote(action("CANCEL_JOB","jobId" to j.getString("id")),workDeskTitle(j)){showWorkDesk()}}
            }
            val cancellable=rows.filter{it.optJSONObject("refundable")!=null}.take(16)
            if(cancellable.size>1)councilButton(panel,tr("اختيار أعمال للإلغاء","Select work to cancel")){
                val checks=BooleanArray(cancellable.size)
                dialog(AlertDialog.Builder(this).setTitle(tr("اختر الأعمال فقط","Select work orders")).setMultiChoiceItems(cancellable.map{workDeskTitle(it)}.toTypedArray(),checks){_,i,on->checks[i]=on}
                    .setNegativeButton(tr("رجوع","Back"),null).setPositiveButton(tr("معاينة","Preview")){_,_->
                        val selected=org.json.JSONArray()
                        for(i in cancellable.indices)if(checks[i]){val j=cancellable[i];selected.put(JSONObject().put("jobId",j.getString("id")).put("endsAtMs",j.getLong("endsAtMs")))}
                        if(selected.length()>0)quote(action("CANCEL_WORK_PLAN","orders" to selected),tr("إلغاء الأعمال المحددة","Cancel selected work")){showWorkDesk()}
                    })
            }
        }
        royalChoices(tr("ديوان الطوابير","Work desk"),emptyList(),customContent=panel,topContent=royalTabs(listOf(tr("الأعمال","Work"),tr("الإيصالات","Receipts")),if(history)1 else 0){showWorkDesk(it==1)},backTo={showOperations()})
    }
    private fun showOperationDetail(j:JSONObject,label:String){
        if(BuildConfig.BTT_LIVE_SERVER && jobs().any{it.optString("id")==j.optString("id")}){showOriginalSpeedups(j.getString("id"));return}
        val kind=j.optString("kind");val id=j.optString("id");val options=availableSpeedups(j)
        val rows=options.map{o->val k=o.optString("item");"${itemName(k)} ×${o.optInt("count")}\n${tr("الوقت المختصر","Time saved")}: ${timer(o.optLong("effectiveMs"))}" to {quote(action("SPEEDUP","jobId" to id,"item" to k),label){showOperations()}}}.toMutableList()
        val arts=options.map{itemIcon(it.optString("item"))}.toMutableList()
        val cancellable=councilArray(snapshot?.derived?.optJSONObject("workOrders") ?: JSONObject(),"rows").any{it.optString("id")==id && it.optJSONObject("refundable")!=null}
        if(cancellable){
            rows.add(tr("معاينة إلغاء العملية والاسترداد","Preview operation cancellation and refund") to {quote(action("CANCEL_JOB","jobId" to id),label){showOperations()}})
            arts.add(R.drawable.btt_art_operations)
        }
        rows.add(tr("العودة إلى العمليات","Back to operations") to {showOperations()});arts.add(R.drawable.btt_art_operations)
        royalChoices(operationName(kind),rows,operationArt(kind,j.optString("target")),label,rowIcons=arts,liveDeadline=j.optLong("endsAtMs"),onDeadline={showOperations()},backTo={showOperations()})
    }
    private fun missionTitle(id:String):String {
        val n=id.substringAfterLast('_').toIntOrNull()?:0
        val amount=String.format(Locale.US,"%,d",n)
        return when(id.substringBefore('_')){
            "BUILD"->tr("ترقية $amount مبانٍ","Upgrade $amount buildings")
            "TRAIN"->tr("تدريب $amount وحدة","Train $amount units")
            "PROMOTE"->tr("ترقية $amount وحدة","Promote $amount units")
            "RESEARCH"->tr("إكمال $amount أبحاث","Complete $amount researches")
            "EXPLORE"->tr("إكمال $amount رحلات","Complete $amount expeditions")
            "HERO"->tr("رفع مستويات الأبطال $amount مرة","Gain $amount hero levels")
            "COLLECT"->tr("جمع $amount مورد","Collect $amount resources")
            "TRIAL"->tr("إكمال $amount تحديات راية","Complete $amount banner challenges")
            else->tr("هدف ملكي","Royal goal")
        }
    }
    private fun missionIcon(id:String):Int=when(id.substringBefore('_')){"TRIAL"->R.drawable.btt_art_legion;"BUILD"->R.drawable.btt_art_project;"TRAIN"->R.drawable.btt_art_camp;"PROMOTE"->R.drawable.btt_art_legion;"RESEARCH"->R.drawable.btt_art_academy;"EXPLORE"->R.drawable.btt_art_world;"HERO"->R.drawable.btt_art_heroes;"COLLECT"->R.drawable.btt_art_granary;else->R.drawable.btt_art_goals}
    private fun missionCategory(id:String):Int=when(id.substringBefore('_')){"BUILD","COLLECT"->1;"RESEARCH","HERO"->2;"EXPLORE"->3;"TRAIN","PROMOTE","TRIAL"->4;else->0}
    private fun goToMission(id:String){
        when(id.substringBefore('_')){
            "BUILD","COLLECT"->{activeDialog?.dismiss()}
            "RESEARCH"->showResearch()
            "HERO"->showHeroes()
            "EXPLORE"->showWorld()
            "TRAIN"->{activeDialog?.dismiss()}
            "PROMOTE"->showCamp()
            "TRIAL"->showBannerTrials()
            else->showEvents()
        }
    }
    private fun missionRewardChip(art:Int,label:String):View=LinearLayout(this).apply{
        orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;setPadding(dp(2),dp(3),dp(2),dp(3));background=royalTileBackground()
        addView(ImageView(this@CitySceneActivity).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER;contentDescription=label},LinearLayout.LayoutParams(-1,dp(32)))
        addView(storeLabel(label,10f),LinearLayout.LayoutParams(-1,-2))
    }
    private fun missionBoard(weeklyMode:Boolean,category:Int):View {
        val snap=requireNotNull(snapshot);val weekly=snap.derived.optJSONObject("weekly")
        val source=(if(weeklyMode)weekly?.optJSONArray("goals") else snap.derived.optJSONArray("goals"))?:org.json.JSONArray()
        val entries=(0 until source.length()).mapNotNull{source.optJSONObject(it)}.filter{category==0||missionCategory(it.optString("id"))==category}
        val readyCount=entries.count{if(weeklyMode)it.optInt("available")>0 else !it.optBoolean("claimed")&&it.optLong("progress")>=it.optLong("target")}
        val content=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        if(!weeklyMode)content.addView(royalTabs(listOf(tr("الكل","All"),tr("العمران","City"),tr("المعرفة","Knowledge"),tr("العالم","World"),tr("القوات","Troops")),category){showMissionPage(false,it)},LinearLayout.LayoutParams(-1,-2))
        content.addView(storeLabel(tr("أهداف جاهزة للاستلام: $readyCount","Goals ready to claim: $readyCount"),15f,true),LinearLayout.LayoutParams(-1,-2))
        if(weeklyMode)content.addView(storeLabel(tr("تتجدد كل اثنين؛ تبقى المكافآت المكتسبة متاحة.","Renews Monday; earned rewards remain available."),11f),LinearLayout.LayoutParams(-1,-2))
        val ordered=entries.sortedBy{g->if(weeklyMode)if(g.optInt("available")>0)0 else 1 else if(g.optBoolean("claimed"))2 else if(g.optLong("progress")>=g.optLong("target"))0 else 1}
        for(g in ordered){
            val id=g.optString("id");val target=g.optLong("target").coerceAtLeast(1L);val achieved=g.optLong("progress").coerceIn(0L,target)
            val ready=if(weeklyMode)g.optInt("available")>0 else !g.optBoolean("claimed")&&achieved==target
            val claimed=!weeklyMode&&g.optBoolean("claimed")
            val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(10),dp(10),dp(10),dp(10));background=royalTileBackground(ready)}
            val heading=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
            heading.addView(ImageView(this).apply{setImageResource(missionIcon(id));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(65),dp(65)))
            val texts=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
            texts.addView(storeLabel(missionTitle(id),15f,true),LinearLayout.LayoutParams(-1,-2));texts.addView(storeLabel("$achieved / $target",12f),LinearLayout.LayoutParams(-1,-2));heading.addView(texts,LinearLayout.LayoutParams(0,-2,1f));card.addView(heading,LinearLayout.LayoutParams(-1,-2))
            card.addView(ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=100;this.progress=(achieved.toDouble()/target*100).toInt();progressDrawable=resources.getDrawable(R.drawable.gold_progress_bar,theme);contentDescription="$achieved / $target"},LinearLayout.LayoutParams(-1,dp(9)).apply{topMargin=dp(5);bottomMargin=dp(8)})
            val reward=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
            val res=g.optJSONObject("resources")?:JSONObject()
            for(k in listOf("wheat","iron","gold")){val amount=res.optLong(k);if(amount>0)reward.addView(missionRewardChip(when(k){"wheat"->R.drawable.ic_resource_wheat;"iron"->R.drawable.ic_resource_iron;else->R.drawable.ic_resource_gold},"${resourceName(k)} +$amount"),LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=dp(3)})}
            val item=g.optString("item");if(item.isNotBlank())reward.addView(missionRewardChip(itemIcon(item),"×${g.optInt("count")}"),LinearLayout.LayoutParams(0,-2,1f))
            card.addView(reward,LinearLayout.LayoutParams(-1,-2))
            if(item.isNotBlank())card.addView(storeLabel(itemName(item),11f),LinearLayout.LayoutParams(-1,-2))
            val status=if(ready)tr("استلام المكافأة","Claim reward")+(if(weeklyMode)" ×${g.optInt("available")}" else "") else if(claimed)tr("تم الاستلام","Claimed") else tr("قيد التقدم","In progress")
            val button=storeLabel(status,14f,true).apply{minHeight=dp(44);background=royalTileBackground(ready);isEnabled=ready;alpha=if(ready)1f else .65f}
            if(ready)button.safeClick {
                val command=action(if(weeklyMode)"CLAIM_WEEKLY" else "CLAIM_GOAL","goal" to id)
                if(BuildConfig.BTT_LIVE_SERVER){
                    val d=activeDialog as? GameDialog ?: return@safeClick
                    claimCityReward(command,snap.revision,d){showOriginalMissions(weeklyMode,category)}
                }else{activeDialog?.dismiss();quote(command,missionTitle(id))}
            }
            card.addView(button,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(7)})
            if(!ready&&!claimed&&achieved<target){
                val go=storeLabel(tr("انتقال إلى المهمة","Go to objective"),13f,true).apply{minHeight=dp(44);background=royalTileBackground()}
                go.safeClick{activeDialog?.dismiss();goToMission(id)}
                card.addView(go,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
            }
            content.addView(card,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(9)})
        }
        return content
    }
    private fun showGoals() = showMissionPage(false)
    private fun showWeekly() = showMissionPage(true)
    private fun showMissionPage(weeklyMode:Boolean,category:Int=0){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalMissions(weeklyMode,category);return}
        val links=if(weeklyMode)emptyList<Pair<String,()->Unit>>() else listOf(tr("الإمدادات المجانية","Free supplies") to {quote(action("CLAIM_SUPPLY"),tr("الإمدادات المجانية","Free supplies"))})
        royalChoices(tr("المهام الملكية","Royal missions"),links,rowIcons=listOf(R.drawable.btt_art_treasury),topContent=royalTabs(listOf(tr("الأهداف الدائمة","Permanent goals"),tr("المهام الأسبوعية","Weekly missions")),if(weeklyMode)1 else 0){showMissionPage(it==1)},customContent=missionBoard(weeklyMode,category),backTo={showEventSection(0)})
    }
    private fun showAlliance() {
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.ALLIANCE); return }
        val snap=snapshot ?: return
        val g=snap.derived.optJSONObject("practiceGuild") ?: return
        val joined=g.optBoolean("joined");val n=g.optInt("contribution")
        val projects=g.optJSONArray("projectList") ?: org.json.JSONArray()
        val content=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val header=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground();setPadding(dp(8),dp(10),dp(8),dp(10))}
        header.addView(ImageView(this).apply{setImageResource(R.drawable.btt_art_alliance);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(100)))
        header.addView(storeLabel(tr("التحالف التدريبي","Practice alliance"),18f,true),LinearLayout.LayoutParams(-1,-2))
        header.addView(storeLabel(tr("معاينة محلية فقط • لا يوجد أعضاء حقيقيون","Local preview only • no live members"),12f),LinearLayout.LayoutParams(-1,-2))
        header.addView(storeLabel(tr("المستوى: ${g.optInt("level",1)} / 5","Level: ${g.optInt("level",1)} / 5"),16f,true),LinearLayout.LayoutParams(-1,-2))
        fun button(parent:LinearLayout,label:String,enabled:Boolean,actionData:JSONObject,title:String){
            val view=storeLabel(label,14f,true).apply{minHeight=dp(46);background=royalTileBackground(enabled);isEnabled=enabled;alpha=if(enabled)1f else .65f}
            if(enabled)view.safeClick{activeDialog?.dismiss();quote(actionData,title){showAlliance()}}
            parent.addView(view,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
        }
        fun meter(parent:LinearLayout,value:Int,target:Int){
            parent.addView(storeLabel("$value / $target",13f,true),LinearLayout.LayoutParams(-1,-2))
            parent.addView(ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{
                max=100;progress=(value.toDouble()/target.coerceAtLeast(1)*100).toInt().coerceIn(0,100)
                progressDrawable=resources.getDrawable(R.drawable.gold_progress_bar,theme);contentDescription="$value / $target"
            },LinearLayout.LayoutParams(-1,dp(10)).apply{topMargin=dp(5);bottomMargin=dp(6)})
        }
        if(!joined)button(header,tr("الانضمام إلى التحالف","Join alliance"),true,action("PRACTICE_GUILD_JOIN"),tr("انضمام","Join"))
        val shared=android.content.Intent().setClassName(packageName,"com.zeekoltd.breakthethrones.SharedAllianceActivity").putExtra("openCharters",true)
        if(BuildConfig.BTT_OFFLINE_PREVIEW&&shared.resolveActivity(packageManager)!=null){
            val enterCity=storeLabel(tr("دخول مدينة المملكة المترابطة • الحساب A","Enter connected kingdom city • Profile A"),15f,true).apply {
                minHeight=dp(46)
                background=royalTileBackground()
                safeClick {
                    activeDialog?.dismiss()
                    startActivity(PreviewCityRoute("A", false).city(this@CitySceneActivity))
                }
            }
            header.addView(enterCity,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(8)})
            val chamber=android.content.Intent().setClassName(packageName,"com.zeekoltd.breakthethrones.SharedAllianceActivity")
            councilButton(header,tr("فتح مجلس التحالف — عالم التدريب","Open alliance chamber — practice world")){startActivity(chamber)}
            councilButton(header,tr("ديوان المعاهدات — عالم التدريب","Shared charter chamber — practice world")){startActivity(shared)}
            val exchange=android.content.Intent().setClassName(packageName,"com.zeekoltd.breakthethrones.SharedAllianceActivity").putExtra("openExchange",true)
            councilButton(header,tr("سوق المقايضة — عالم التدريب","Regional barter market — practice world")){startActivity(exchange)}
        }
        content.addView(header,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(9)})
        if(joined){
            val legacy=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground();setPadding(dp(10),dp(8),dp(10),dp(10))}
            legacy.addView(storeLabel(tr("المشروع الأول","Founding project"),16f,true),LinearLayout.LayoutParams(-1,-2))
            meter(legacy,n,1000)
            legacy.addView(storeLabel(tr("المكافأة: 1500 ذهب + تسريع بناء 15 دقيقة ×2","Reward: 1500 gold + 15m build speedup ×2"),12f),LinearLayout.LayoutParams(-1,-2))
            val claimed=g.optBoolean("claimed")
            val wheat=snap.state.optJSONObject("resources")?.optLong("wheat")?:0L
            val label=when{claimed->tr("تم الاستلام","Claimed");n>=1000->tr("استلام المكافأة","Claim reward");wheat<500->tr("القمح غير كافٍ • 500","Insufficient wheat • 500");else->tr("تبرع بـ 500 قمح • +100 مساهمة","Donate 500 wheat • +100 contribution")}
            button(legacy,label,!claimed&&(n>=1000||wheat>=500),action(if(n>=1000)"PRACTICE_GUILD_REWARD" else "PRACTICE_GUILD_DONATE"),tr("المشروع الأول","Founding project"))
            content.addView(legacy,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(9)})
        }
        val names=mapOf("GRANARY" to tr("مخزن الحبوب","Granary"),"WORKSHOP" to tr("ورشة التحالف","Workshop"),"LIBRARY" to tr("المكتبة","Library"),"ROYAL_HALL" to tr("القاعة الملكية","Royal hall"))
        val art=mapOf("GRANARY" to R.drawable.btt_art_granary,"WORKSHOP" to R.drawable.btt_art_forge,"LIBRARY" to R.drawable.btt_landmark_phoenix_library,"ROYAL_HALL" to R.drawable.btt_art_governance)
        content.addView(storeLabel(tr("مشاريع التحالف","Alliance projects"),17f,true),LinearLayout.LayoutParams(-1,-2))
        for(i in 0 until projects.length()){
            val project=projects.optJSONObject(i) ?: continue
            val id=project.optString("id");val name=names[id]?:id
            val donations=project.optInt("donations");val target=project.optInt("target")
            val claimed=project.optBoolean("claimed");val unlocked=project.optBoolean("unlocked")
            val resource=project.optString("resource");val unit=project.optLong("unit")
            val balance=snap.state.optJSONObject("resources")?.optLong(resource)?:0L
            val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground();setPadding(dp(9),dp(8),dp(9),dp(10))}
            val heading=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
            heading.addView(ImageView(this).apply{setImageResource(art[id]?:R.drawable.btt_art_project);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(84),dp(78)))
            val labels=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
            labels.addView(storeLabel(name,16f,true),LinearLayout.LayoutParams(-1,-2))
            labels.addView(storeLabel(tr("متطلب القلعة: ${project.optInt("castle")}","Castle requirement: ${project.optInt("castle")}"),12f),LinearLayout.LayoutParams(-1,-2))
            if(!unlocked&&i>0)labels.addView(storeLabel(tr("أكمل المشروع السابق","Complete previous project"),11f),LinearLayout.LayoutParams(-1,-2))
            heading.addView(labels,LinearLayout.LayoutParams(0,-2,1f));card.addView(heading,LinearLayout.LayoutParams(-1,-2))
            meter(card,donations,target)
            val reward=project.optJSONObject("reward")?:JSONObject()
            val chips=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
            for((key,icon) in listOf("wheat" to R.drawable.ic_resource_wheat,"iron" to R.drawable.ic_resource_iron,"gold" to R.drawable.ic_resource_gold)){
                chips.addView(missionRewardChip(icon,"+${reward.optLong(key)}"),LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=dp(3)})
            }
            val item=project.optString("item")
            chips.addView(missionRewardChip(itemIcon(item),"×${project.optInt("count")}"),LinearLayout.LayoutParams(0,-2,1f))
            card.addView(storeLabel(tr("المكافأة عند اكتمال المشروع","Reward on completion"),12f,true),LinearLayout.LayoutParams(-1,-2))
            card.addView(chips,LinearLayout.LayoutParams(-1,-2))
            card.addView(storeLabel(itemName(item),11f),LinearLayout.LayoutParams(-1,-2))
            val label=when{claimed->tr("تم الاستلام","Claimed");!joined->tr("انضم أولاً","Join first");!unlocked->tr("مغلق","Locked");donations>=target->tr("استلام المكافأة","Claim reward");balance<unit->tr("المورد غير كافٍ: $unit ${resourceName(resource)}","Insufficient resource: $unit ${resourceName(resource)}");else->tr("تبرع: $unit ${resourceName(resource)}","Donate: $unit ${resourceName(resource)}")}
            button(card,label,joined&&unlocked&&!claimed&&(donations>=target||balance>=unit),action(if(donations>=target)"PRACTICE_GUILD_PROJECT_REWARD" else "PRACTICE_GUILD_PROJECT_DONATE","project" to id),name)
            content.addView(card,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(9)})
        }
        royalChoices(tr("التحالف التدريبي","Practice alliance"),emptyList(),customContent=content)
    }
    private fun adventureName(id:String):String = when(id) {
        "MOON_GARDEN" -> tr("الحدائق الملكية", "Royal gardens")
        "CRYSTAL_CAVE" -> tr("منجم الجبل", "Mountain mine")
        "PHOENIX_LIBRARY" -> tr("دار الكتب", "House of manuscripts")
        "DRAGON_SANCTUARY" -> tr("دار القوافل", "Caravan courtyard")
        "STAR_TEMPLE" -> tr("المرصد الفلكي", "Observatory")
        "CROWN_ARCHIVE" -> tr("أرشيف التاج", "Crown archive")
        "CELESTIAL_GATE" -> tr("بوابة المملكة", "Kingdom gate")
        "ETERNAL_ATLAS" -> tr("دار الخرائط", "House of maps")
        else -> id
    }
    private fun rewardText(reward:JSONObject):String {
        val r=reward.optJSONObject("resources") ?: JSONObject()
        val items=reward.optJSONObject("items") ?: JSONObject()
        val itemText=items.keys().asSequence().joinToString(" • "){ k -> "${itemName(k)} ×${items.optInt(k)}" }
        return "${resourceName("wheat")} +${r.optLong("wheat")} | ${resourceName("iron")} +${r.optLong("iron")} | ${resourceName("gold")} +${r.optLong("gold")}\n$itemText\n${tr("شظايا البطل", "Hero shards")} ${heroName(reward.optInt("hero"))} ×${reward.optInt("shards")}"
    }
    private fun adventureArt(id:String):Int=worldLandmarkArt(id)?:when(id){
        "MOON_GARDEN"->R.drawable.btt_art_qanat;"CRYSTAL_CAVE"->R.drawable.btt_art_refine;"PHOENIX_LIBRARY"->R.drawable.btt_art_wisdom;"DRAGON_SANCTUARY"->R.drawable.btt_art_monster;"STAR_TEMPLE"->R.drawable.btt_art_academy;"CROWN_ARCHIVE"->R.drawable.btt_art_titles;"CELESTIAL_GATE"->R.drawable.btt_art_castle;else->R.drawable.btt_art_world
    }
    private fun activeLandmarkJourneys():List<JSONObject> {
        val a=snapshot?.derived?.optJSONObject("adventures")?.optJSONArray("active") ?: return emptyList()
        return (0 until a.length()).mapNotNull{a.optJSONObject(it)}
    }
    private fun worldLandmarkItems():List<WorldLandmark> {
        val atlas=worldAtlas ?: return emptyList()
        val snap=snapshot ?: return emptyList();val h=snap.state.optJSONObject("home") ?: return emptyList()
        val home=WorldPoint(h.optInt("x",500).toFloat(),h.optInt("y",500).toFloat())
        val anchors=landmarkAnchors(home,atlas)
        val a=snap.derived.optJSONObject("adventures") ?: return emptyList()
        val sites=a.optJSONArray("sites") ?: org.json.JSONArray();val running=a.optJSONArray("active") ?: org.json.JSONArray()
        val active=(0 until running.length()).mapNotNull{running.optJSONObject(it)}.associateBy{it.optString("site")}
        return (0 until sites.length()).mapNotNull{sites.optJSONObject(it)}.mapNotNull{site->
            val id=site.optString("id");val point=anchors[id] ?: return@mapNotNull null;val journey=active[id]
            val status=when{journey!=null->LandmarkStatus.ACTIVE;site.optBoolean("completed")->LandmarkStatus.COMPLETE;site.optBoolean("open")->LandmarkStatus.OPEN;else->LandmarkStatus.LOCKED}
            val text=when(status){LandmarkStatus.ACTIVE->tr("جارية","Active");LandmarkStatus.COMPLETE->tr("مكتملة","Complete");LandmarkStatus.OPEN->tr("مفتوحة","Open");LandmarkStatus.LOCKED->tr("مغلقة","Locked")}
            WorldLandmark(id,point,adventureName(id),adventureArt(id),status,text,journey?.optLong("endsAtMs")?:0L,tr("تحديث","Sync"),journey?.optLong("startsAtMs",-1L)?:-1L)
        }
    }
    private fun focusWorldLandmark(id:String){
        val item=worldLandmarkItems().firstOrNull{it.id==id} ?: return showAdventures()
        focusedLandmarkId=id;worldCamera=WorldCameraPose(item.point.x,item.point.y,1.35f);worldResourceFilter="landmarks";showWorld()
    }
    private fun showWorldLandmarkDirectory(){
        val snap=snapshot ?: return
        val items=orderedLandmarks(worldLandmarkItems())
        if(items.isEmpty()){showAdventures();return}
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val done=items.count{it.status==LandmarkStatus.COMPLETE}
        val active=items.count{it.status==LandmarkStatus.ACTIVE}
        panel.addView(requirementCard(R.drawable.btt_art_world,tr("المعالم المكتملة","Completed landmarks"),done.toLong(),items.size.toLong()))
        panel.addView(storeLabel(tr("الجارية: $active • اختر معلمًا لتحديده مباشرة","Active: $active • Select a landmark to locate it"),13f,true))
        val now=snap.serverMs+SystemClock.elapsedRealtime()-snap.receivedElapsedMs
        val rows=items.map{item->
            val status=landmarkStatusText(item,now,::timer)
            (item.name+"\n"+status+" • X: ${item.point.x.toInt()} / Y: ${item.point.y.toInt()}") to {focusWorldLandmark(item.id)}
        }
        royalChoices(tr("دليل معالم المملكة","Kingdom landmark directory"),rows,rowIcons=items.map{worldLandmarkArt(it.id)?:it.art},tileMenu=true,customContent=panel,backTo={showWorld()})
    }
    private fun openWorldLandmark(id:String,refreshExpired:Boolean=true){
        val a=snapshot?.derived?.optJSONObject("adventures") ?: return
        val running=a.optJSONArray("active") ?: org.json.JSONArray()
        val journey=(0 until running.length()).mapNotNull{running.optJSONObject(it)}.firstOrNull{it.optString("site")==id}
        if(journey!=null){
            val snap=snapshot ?: return
            if(refreshExpired&&!busy&&snap.remainingMs(journey.optLong("endsAtMs"))<=0L){activeDialog?.dismiss();refresh{openWorldLandmark(id,false)}}
            else showJourney(journey)
            return
        }
        val sites=a.optJSONArray("sites") ?: org.json.JSONArray()
        (0 until sites.length()).mapNotNull{sites.optJSONObject(it)}.firstOrNull{it.optString("id")==id}?.let{showAdventureSite(it)}
    }
    private fun showAdventures(selected:Int=0) {
        val snap=requireNotNull(snapshot);val a=snap.derived.optJSONObject("adventures") ?: JSONObject()
        val siteArray=a.optJSONArray("sites") ?: org.json.JSONArray();val activeArray=a.optJSONArray("active") ?: org.json.JSONArray()
        val sites=(0 until siteArray.length()).mapNotNull{siteArray.optJSONObject(it)}
        val active=(0 until activeArray.length()).mapNotNull{activeArray.optJSONObject(it)}
        val completed=sites.count{it.optBoolean("completed")}
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(requirementCard(R.drawable.btt_art_world,tr("معالم مكتشفة","Discovered landmarks"),completed.toLong(),sites.size.toLong()))
        panel.addView(storeLabel("${tr("رحلات جارية","Active journeys")} ${active.size}/${a.optInt("limit",1)} • ${tr("رسائل جاهزة","Rewards in mail")} ${a.optInt("unclaimed")}",12f,true))
        val mappedLandmarks=worldLandmarkItems()
        val firstMapped=mappedLandmarks.firstOrNull{it.status==LandmarkStatus.ACTIVE} ?: mappedLandmarks.firstOrNull{it.status==LandmarkStatus.OPEN} ?: mappedLandmarks.firstOrNull()
        if(firstMapped!=null){val openMap=storeLabel(tr("دليل المعالم على الخريطة","Map landmark directory"),14f,true).apply{background=royalTileBackground(true);minHeight=dp(44);safeClick{showWorldLandmarkDirectory()}};panel.addView(openMap)}
        val rows=mutableListOf<Pair<String,()->Unit>>()
        val arts=mutableListOf<Int>()
        if(selected==1){
            for(j in active){val id=j.optString("site");rows.add("${adventureName(id)}\n${heroName(j.optInt("hero"))} • ${timer(snap.remainingMs(j.optLong("endsAtMs")))}" to {showJourney(j)});arts.add(worldLandmarkArt(id)?:adventureArt(id))}
        }else{
            val filtered=if(selected==2)sites.filter{it.optBoolean("completed")} else sites.filter{!it.optBoolean("completed")}
            for(site in filtered){val id=site.optString("id");val running=active.firstOrNull{it.optString("site")==id};val status=when{site.optBoolean("completed")->tr("مكتملة","Complete");running!=null->tr("جارية","Active");site.optBoolean("open")->tr("مفتوحة","Open");else->tr("مغلقة","Locked")};rows.add("${adventureName(id)}\n$status • ${tr("قلعة","Castle")} ${site.optInt("castle")}" to {if(running!=null)showJourney(running) else showAdventureSite(site)});arts.add(worldLandmarkArt(id)?:adventureArt(id))}
        }
        if(rows.isEmpty())panel.addView(storeLabel(tr("لا توجد رحلات في هذا القسم","No journeys in this section"),13f))
        rows.add(tr("إعداد الفيالق","Manage formations") to {showFormations()});arts.add(R.drawable.btt_art_legion)
        rows.add(tr("البريد الملكي","Royal mail") to {showRoyalMail()});arts.add(R.drawable.btt_art_mail)
        rows.add(tr("تحديث","Refresh") to {refresh{showAdventures(selected)}});arts.add(R.drawable.btt_art_operations)
        royalChoices(tr("أطلس المملكة","Kingdom atlas"),rows,rowIcons=arts,tileMenu=true,topContent=royalTabs(listOf(tr("المعالم","Landmarks"),tr("الجارية","Active"),tr("المكتملة","Completed")),selected){showAdventures(it)},customContent=panel,backTo={showWorld()})
    }
    private fun showAdventureSite(site:JSONObject) {
        val snap=requireNotNull(snapshot);val id=site.optString("id");val name=adventureName(id)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(ImageView(this).apply{setImageResource(worldLandmarkArt(id)?:adventureArt(id));scaleType=ImageView.ScaleType.FIT_CENTER;contentDescription=name},LinearLayout.LayoutParams(-1,dp(180)))
        panel.addView(requirementCard(R.drawable.btt_art_castle,tr("مستوى القلعة","Castle level"),snap.state.getJSONObject("buildings").optLong("CASTLE"),site.optLong("castle")))
        panel.addView(storeLabel("${tr("مدة الاستكشاف","Exploration time")}: ${timer(site.optLong("durationMs"))}",14f,true))
        panel.addView(storeLabel(tr("المكافأة في البريد بعد العودة","Rewards by mail after return"),13f,true))
        panel.addView(rewardPanel(site.optJSONObject("reward") ?: JSONObject()))
        val options=site.optJSONArray("formations") ?: org.json.JSONArray()
        if(site.optBoolean("open")&&!site.optBoolean("active")&&!site.optBoolean("completed"))for(i in 0 until options.length()){
            val f=options.optJSONObject(i) ?: continue;val slot=f.optInt("slot");val ready=f.optBoolean("ready")
            val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground(ready);setPadding(dp(8),dp(6),dp(8),dp(6))}
            card.addView(storeLabel("${tr("الفيلق","Formation")} $slot • ${heroName(f.optInt("hero"))}",15f,true))
            card.addView(requirementCard(R.drawable.btt_art_camp,tr("الوحدات","Units"),f.optLong("count"),site.optLong("units")))
            card.addView(requirementCard(R.drawable.btt_art_goals,tr("نقاط التحدي","Challenge score"),f.optLong("score"),site.optLong("score")))
            val go=storeLabel(if(ready)tr("معاينة الانطلاق","Preview departure") else tr("مراجعة التشكيل","Review formation"),13f,true).apply{minHeight=dp(42);background=royalTileBackground(ready)}
            go.safeClick{activeDialog?.dismiss();if(ready)quote(action("START_ROYAL_JOURNEY","site" to id,"slot" to slot),name){showAdventures(1)} else showFormations()}
            card.addView(go);panel.addView(card,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(7)})
        }
        val links=mutableListOf<Pair<String,()->Unit>>(tr("إعداد الفيالق","Manage formations") to {showFormations()});val icons=mutableListOf(R.drawable.btt_art_legion)
        if(worldLandmarkItems().any{it.id==id}){links.add(tr("تحديد المعلم على الخريطة","Locate landmark on map") to {focusWorldLandmark(id)});icons.add(R.drawable.btt_art_world)}
        royalChoices(name,links,rowIcons=icons,customContent=panel,backTo={showAdventures()})
    }
    private fun showJourney(j:JSONObject) {
        val snap=requireNotNull(snapshot);val end=j.optLong("endsAtMs");val left=snap.remainingMs(end);val rows=mutableListOf<Pair<String,()->Unit>>()
        rows.add(tr("تحديث الحالة", "Refresh state") to { refresh { showAdventures(1) } })
        if(worldLandmarkItems().any{it.id==j.optString("site")})rows.add(tr("تحديد المعلم على الخريطة","Locate landmark on map") to {focusWorldLandmark(j.optString("site"))})
        if(left>0L)rows.add(tr("إلغاء الرحلة وإعادة الوحدات دون مكافأة", "Cancel and return units without reward") to { quote(action("CANCEL_ROYAL_JOURNEY","jobId" to j.optString("id")),tr("إلغاء الرحلة", "Cancel journey")){showAdventures(1)} })
        val units=j.optJSONObject("units") ?: JSONObject();val total=units.keys().asSequence().sumOf { units.optInt(it) }
        royalChoices(adventureName(j.optString("site")),rows,worldLandmarkArt(j.optString("site"))?:adventureArt(j.optString("site")),"${tr("الفيلق", "Formation")} ${j.optInt("slot")} • ${heroName(j.optInt("hero"))} • ${tr("الوحدات", "Units")} $total\n${tr("النقاط عند البدء", "Score at departure")}: ${j.optInt("score")}",liveDeadline=end,onDeadline={showAdventures(2)},backTo={showAdventures(1)})
    }
    private fun titleName(id:String):String=when(id){
        "PACT_STEWARD","ALLIANCE_LEGATE","ROYAL_ENVOY"->AllianceCharterPresentation.honor(id);
        "ROYAL_HOST"->tr("راعي المناسبات","Royal host");"FESTIVAL_STEWARD"->tr("أمين الاحتفالات","Festival steward");"CROWN_DIPLOMAT"->tr("سفير التاج","Crown diplomat");"FOUNDER"->tr("مؤسس المملكة","Kingdom founder");"ARCHITECT"->tr("مهندس العمران","Royal architect");"SCHOLAR"->tr("عالم المملكة","Kingdom scholar");"MERCHANT"->tr("سيد القوافل","Caravan master");"EXPLORER"->tr("رائد الآفاق","Pathfinder");"PATRON"->tr("راعي الأبطال","Patron of heroes");"CIVIC_STEWARD"->tr("والي العمران","Civic steward");"ACADEMIC"->tr("حكيم الأكاديمية","Academy sage");"CURATOR"->tr("أمين الزينات","Royal curator");"CHRONICLER"->tr("مؤرخ التاج","Crown chronicler");"SOVEREIGN"->tr("صاحب العرش","Sovereign");"LEGACY"->tr("صاحب الإرث الخالد","Eternal legacy");else->tr("بلا لقب","No title")
    }
    private fun titleMetric(id:String):String=when(id){
        "PACT_CLAIMS"->tr("مراحل معاهدات مستلمة","Claimed charter stages");"PACT_FINISHED"->tr("معاهدات مكتملة الاستلام","Fully claimed charters");"PACT_BREADTH"->tr("أنواع معاهدات مكتملة","Distinct completed charter types");
        "OCCASION_STAGES"->tr("مراحل المناسبات المكتسبة","Earned occasion stages");"OCCASION_COMPLETED"->tr("المناسبات المكتملة","Completed occasions");"OCCASION_BREADTH"->tr("أنواع المناسبات المكتملة","Distinct completed occasion types");"CASTLE"->tr("مستوى القلعة","Castle level");"BUILD"->tr("ترقيات المباني","Building upgrades");"RESEARCH"->tr("الأبحاث المكتملة","Completed research");"DELIVERY"->tr("التسليمات المستلمة","Claimed deliveries");"EXPLORE"->tr("الرحلات المكتملة","Completed expeditions");"HERO"->tr("مستويات الأبطال المكتسبة","Hero levels gained");"HERITAGE"->tr("مستويات العمران","Civic levels");"ACADEMY"->tr("مستويات الأكاديمية","Academy levels");"SKINS"->tr("الزينات المملوكة","Owned skins");else->tr("فصول القصر المستلمة","Claimed chapters")
    }
    private fun titleArt(metric:String):Int=when(metric){"CASTLE"->R.drawable.btt_art_castle;"BUILD"->R.drawable.btt_art_project;"RESEARCH"->R.drawable.btt_art_academy;"ACADEMY"->R.drawable.btt_art_wisdom;"DELIVERY"->R.drawable.btt_art_trade;"EXPLORE"->R.drawable.btt_art_world;"HERO"->R.drawable.btt_art_heroes;"HERITAGE"->R.drawable.btt_art_governance;"SKINS"->R.drawable.btt_art_castle;else->R.drawable.btt_art_titles}
    private fun showTitles(){
        val t=requireNotNull(snapshot).derived.optJSONObject("royalTitles")?:JSONObject()
        val selected=t.optString("selected","NONE");val all=t.optJSONArray("entries")?:org.json.JSONArray()
        val entries=(0 until all.length()).mapNotNull{all.optJSONObject(it)}
        val body=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val summary=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground(true);setPadding(dp(8),dp(8),dp(8),dp(8))}
        summary.addView(ImageView(this).apply{setImageResource(R.drawable.btt_art_titles);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(96)))
        summary.addView(storeLabel(titleName(selected),18f,true),LinearLayout.LayoutParams(-1,-2))
        summary.addView(storeLabel(tr("الألقاب المفتوحة","Unlocked titles")+": ${t.optInt("unlocked")}/${entries.size}",12f),LinearLayout.LayoutParams(-1,-2))
        summary.addView(storeLabel(tr("ألقاب شرفية من الإنجازات، دون خصائص إضافية.","Honorary titles earned from progress; no bonus stats."),11f),LinearLayout.LayoutParams(-1,-2))
        if(selected!="NONE")summary.addView(storeLabel(tr("إزالة اللقب","Remove title"),13f,true).apply{minHeight=dp(44);background=royalTileBackground();safeClick{activeDialog?.dismiss();quote(action("SET_ROYAL_TITLE","title" to "NONE"),tr("إزالة اللقب","Remove title")){showTitles()}}},LinearLayout.LayoutParams(-1,-2))
        body.addView(summary,LinearLayout.LayoutParams(-1,-2))
        for(e in entries.sortedBy{if(it.optString("id")==selected)0 else if(it.optBoolean("unlocked"))1 else 2}){
            val id=e.optString("id");val metric=e.optString("metric");val target=e.optLong("target").coerceAtLeast(1L);val progress=e.optLong("progress").coerceIn(0L,target);val unlocked=e.optBoolean("unlocked")
            val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground(id==selected);setPadding(dp(8),dp(8),dp(8),dp(8))}
            val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
            row.addView(ImageView(this).apply{setImageResource(titleArt(metric));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(68),dp(68)))
            val info=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};info.addView(storeLabel(titleName(id),15f,true));info.addView(storeLabel(titleMetric(metric)+": $progress / $target",12f));row.addView(info,LinearLayout.LayoutParams(0,-2,1f));card.addView(row)
            card.addView(ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=100;this.progress=(progress.toDouble()/target*100).toInt();progressDrawable=resources.getDrawable(R.drawable.gold_progress_bar,theme)},LinearLayout.LayoutParams(-1,dp(8)))
            val button=storeLabel(if(id==selected)tr("اللقب الحالي","Current title") else if(unlocked)tr("اعتماد اللقب","Equip title") else tr("قيد التقدم","In progress"),13f,true).apply{minHeight=dp(44);background=royalTileBackground(unlocked);isEnabled=unlocked&&id!=selected}
            if(unlocked&&id!=selected)button.safeClick{activeDialog?.dismiss();quote(action("SET_ROYAL_TITLE","title" to id),titleName(id)){showTitles()}}
            card.addView(button,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(6)});body.addView(card,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(7)})
        }
        royalChoices(tr("الألقاب الملكية","Royal titles"),emptyList(),customContent=body,backTo={showEventSection(2)})
    }
    private fun courtGroup(g:String):String=when(g){"OCCASION"->tr("مناسبة ملكية","Royal occasion");"DAILY"->tr("مهمة يومية","Daily mission");"BANNER"->tr("تحدي راية","Banner challenge");"PROVINCE"->tr("عمل إقليمي","Regional work");"SEASON"->tr("مهمة موسمية","Seasonal commission");"GOAL"->tr("هدف دائم","Permanent goal");"WEEKLY"->tr("مهمة أسبوعية","Weekly mission");"CASTLE"->tr("مكافأة القلعة","Castle reward");"CHAPTER"->tr("فصل ملكي","Royal chapter");"TRADE"->tr("تسليم تجاري","Trade delivery");"CAMPAIGN"->tr("حملة ملكية","Royal campaign");"CHARTER"->tr("ميثاق ملكي","Royal charter");else->tr("رسالة ملكية","Royal letter")}
    private fun courtSubject(row:JSONObject):String{
        val id=row.optString("subject");return when(row.optString("group")){"OCCASION"->OccasionPresentation.title(id)+" • "+row.optInt("tier");"DAILY","GOAL","WEEKLY"->missionTitle(id);"BANNER"->bannerName(id);"PROVINCE"->ProvincePresentation.work(id)+" • "+row.optInt("tier");"CASTLE"->tr("القلعة","Castle")+" ${id.substringAfter('_')}";"CHAPTER"->chapterName(id);"TRADE"->civicName(id);"CAMPAIGN"->civicName(id)+" • "+tr("المرحلة","Tier")+" ${row.optInt("tier")}";"SEASON"->seasonName(id)+" • "+tr("المرحلة","Tier")+" ${row.optInt("tier")}";"CHARTER"->charterName(id);else->adventureName(id)}
    }
    private fun showCourtRewards(selected:Int){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalRewardTreasury(selected);return}
        val court=requireNotNull(snapshot).derived.optJSONObject("courtRewards")?:JSONObject();val arr=court.optJSONArray("entries")?:org.json.JSONArray()
        val all=(0 until arr.length()).mapNotNull{arr.optJSONObject(it)};val groups=when(selected){1->setOf("DAILY","GOAL","WEEKLY","CAMPAIGN","CHARTER","SEASON","OCCASION");2->setOf("TRADE","LETTER","BANNER","PROVINCE");3->setOf("CASTLE","CHAPTER");else->emptySet<String>()}
        val visible=if(selected==0)all else all.filter{it.optString("group") in groups}
        val body=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        body.addView(storeLabel(tr("المكافآت المتاحة","Available rewards")+": ${court.optInt("count")}",17f,true),LinearLayout.LayoutParams(-1,-2))
        body.addView(storeLabel(tr("تُستلم من مصدرها الأصلي مرة واحدة؛ لا مكافآت مكررة.","Claims use their original source; no duplicate rewards."),11f),LinearLayout.LayoutParams(-1,-2))
        if(visible.isEmpty())body.addView(storeLabel(tr("لا توجد استحقاقات جاهزة هنا.","No ready rewards here."),14f),LinearLayout.LayoutParams(-1,-2))
        RewardPlanPresentation.action(visible)?.let { plan ->
            body.addView(storeLabel(tr("معاينة استلام دفعة", "Preview reward batch") + " • " + RewardPlanPresentation.total(plan),15f,true).apply {
                minHeight=dp(48);background=royalTileBackground(true)
                safeClick { activeDialog?.dismiss();quote(plan,tr("استلام دفعة استحقاقات", "Claim reward batch")){showCourtRewards(selected)} }
            },LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(8)})
        }
        for(e in visible){
            val g=e.optString("group");val r=e.optJSONObject("reward")?:JSONObject();val a=e.optJSONObject("action")?:continue
            val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground(true);setPadding(dp(8),dp(8),dp(8),dp(8))}
            val heading=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
            heading.addView(ImageView(this).apply{setImageResource(when(g){"DAILY","GOAL","WEEKLY"->missionIcon(e.optString("subject"));"BANNER"->R.drawable.btt_art_legion;"OCCASION"->OccasionPresentation.art(e.optString("subject"));"PROVINCE"->ProvincePresentation.art(e.optString("subject"));"CHAPTER"->chapterArt(e.optString("subject"));"CASTLE"->R.drawable.btt_art_castle;"TRADE"->civicArt(e.optString("subject"));"CAMPAIGN"->civicArt(e.optString("subject"));"SEASON"->seasonArt(e.optString("subject"));"CHARTER"->charterArt(e.optString("subject"));else->R.drawable.btt_art_mail});scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(64),dp(64)))
            val text=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};text.addView(storeLabel(courtSubject(e),15f,true));text.addView(storeLabel(courtGroup(g)+" • ×${e.optInt("available",1)}",12f));heading.addView(text,LinearLayout.LayoutParams(0,-2,1f));card.addView(heading)
            val chips=mutableListOf<Pair<Int,String>>();val res=r.optJSONObject("resources")?:JSONObject()
            for(k in listOf("wheat","iron","gold")){val n=res.optLong(k);if(n>0)chips.add((when(k){"wheat"->R.drawable.ic_resource_wheat;"iron"->R.drawable.ic_resource_iron;else->R.drawable.ic_resource_gold}) to "${resourceName(k)} +$n")}
            val items=r.optJSONObject("items")?:JSONObject();for(k in items.keys())chips.add(itemIcon(k) to "${itemName(k)} ×${items.optLong(k)}")
            if(r.optInt("shards")>0)chips.add(R.drawable.btt_art_shards to "${heroName(r.optInt("hero"))} ×${r.optInt("shards")}")
            for(chunk in chips.chunked(3)){val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL};for((art,label)in chunk)row.addView(missionRewardChip(art,label),LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=dp(3)});repeat(3-chunk.size){row.addView(View(this),LinearLayout.LayoutParams(0,1,1f))};card.addView(row,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(3)})}
            card.addView(storeLabel(tr("استلام مكافأة واحدة","Claim one reward"),14f,true).apply{minHeight=dp(44);background=royalTileBackground(true);safeClick{activeDialog?.dismiss();quote(a,courtSubject(e)){showCourtRewards(selected)}}},LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(7)})
            if(e.optLong("available")>1L)RewardPlanPresentation.action(listOf(e))?.let { plan ->
                card.addView(storeLabel(tr("معاينة استلام المتراكم", "Preview backlog claim") + " • " + RewardPlanPresentation.total(plan),13f,true).apply {
                    minHeight=dp(44);background=royalTileBackground();safeClick{activeDialog?.dismiss();quote(plan,courtSubject(e)){showCourtRewards(selected)}}
                },LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
            }
            body.addView(card,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(8)})
        }
        royalChoices(tr("خزانة الاستحقاقات","Reward treasury"),listOf(tr("تحديث الاستحقاقات","Refresh rewards") to {refresh{showCourtRewards(selected)}}),topContent=royalTabs(listOf(tr("الكل","All"),tr("المهام","Missions"),tr("العالم","World"),tr("القصر","Palace")),selected){showCourtRewards(it)},customContent=body,backTo={showRoyalMail()})
    }
    private fun showRoyalMail() {
        val snap=requireNotNull(snapshot);val a=snap.derived.optJSONObject("adventures") ?: JSONObject();val mail=a.optJSONArray("mail") ?: org.json.JSONArray()
        val rows=mutableListOf<Pair<String,()->Unit>>()
        if (cityRoute != null) {
            val digest = visibleMail()
            val count = digest?.let { " • " + tr("غير مقروء: ", "Unread: ") + it.unread }.orEmpty()
            rows.add((tr("البريد الملكي المشترك والتعويضات", "Kingdom mail & compensations") + count) to { openShared(PreviewCityRoute.Section.MAIL) })
        }
        rows.add(tr("خزانة الاستحقاقات", "Reward treasury") to { showCourtRewards(0) })
        rows.add(tr("تحديث البريد", "Refresh mail") to { refresh { showRoyalMail() } })
        rows.add(tr("سجل العمليات الملكية", "Royal operations log") to { showReports() })
        for(i in (0 until mail.length()).reversed()) {
            val m=mail.optJSONObject(i) ?: continue;val name=adventureName(m.optString("site"));val reward=m.optJSONObject("reward") ?: JSONObject();val claimed=m.optBoolean("claimed")
            val status=if(claimed)tr("مستلمة", "Claimed") else tr("استلام المرفقات", "Claim attachments")
            rows.add("$name • $status\n${rewardText(reward)}" to { if(!claimed)quote(action("CLAIM_ROYAL_LETTER","site" to m.optString("site")),name) else showRoyalMail() })
        }
        royalChoices(tr("البريد الملكي", "Royal mail"),rows,R.drawable.btt_art_mail,"${tr("رسائل بمكافآت متاحة", "Unclaimed reward letters")}: ${a.optInt("unclaimed")}\n${tr("مرفقات الرحلات لا تنتهي، وتُستلم مرة واحدة. هذا بريد النظام وليس رسائل لاعبين.", "Journey attachments never expire and can be claimed once. System mail, not player messages.")}")
    }
    private fun showReports() {
        val s=requireNotNull(snapshot).state;val log=s.getJSONArray("completionLog"); val entries=(0 until log.length()).reversed().map { i -> val r=log.getJSONObject(i); "${operationName(r.getString("kind"))} • ${if(r.getString("kind")=="FRONTIER")FrontierPresentation.target(r.getString("target")) else if(r.getString("kind")=="LOGISTICS")ProvincePresentation.region(r.getString("target").toIntOrNull() ?: 0) else if(r.getString("kind")=="HERITAGE")heritageName(r.getString("target")) else r.getString("target")}" to { Toast.makeText(this,tr("عملية مكتملة", "Completed operation"),Toast.LENGTH_SHORT).show() } }
        royalChoices(tr("السجل الملكي", "Royal log"),entries,R.drawable.btt_art_mail,tr("سجل العمليات المحلية المكتملة، وليس بريدًا من لاعبين آخرين.","Local completion log, not messages from other players."))
    }
    private data class LiveCommandChoice(val label: String, val action: JSONObject, val max: Int = 0,
                                         val unitTerms: JSONObject? = null, val trainSpeed: Int = 0)

    private fun liveCommandError(error: Throwable): String {
        val reason=error.message.orEmpty()
        return CityDevelopmentPresentation.error(reason) ?: WorkOrderPresentation.error(reason) ?: when(reason) {
            "INSUFFICIENT", "INSUFFICIENT_RESOURCES" -> tr("الموارد غير كافية","Insufficient resources")
            "ALREADY_CLAIMED" -> tr("تم استلام هذه المكافأة سابقًا","This reward was already claimed")
            "GOAL_LOCKED", "MILESTONE_LOCKED", "CHAPTER_LOCKED" -> tr("لم تكتمل شروط المكافأة","Reward requirements are not met")
            "HERO_REQUIREMENTS","HERO_GATE","HERO_STAR_REQUIREMENTS","HERO_SKILL_REQUIREMENTS","HERO_HONOR_LOCKED" -> tr("شروط تطوير البطل غير مكتملة","Hero requirements not met")
            "HERO_LEVEL_CAP","GEAR_LEVEL_CAP" -> tr("بلغت الحد الحالي للمستوى","Current level cap reached")
            "WEAPON_REQUIREMENTS","GEAR_GATE" -> tr("شروط تطوير المعدة غير مكتملة","Equipment requirements not met")
            "ITEM_NOT_OWNED" -> tr("المواد أو الأدوات غير كافية","Insufficient items or materials")
            "FORMATION_OR_HERO_AWAY" -> tr("البطل أو المعدة مرتبط بمهمة جارية","Hero or equipment committed to a mission")
            "SKILL_REQUIREMENTS" -> tr("النقاط أو شروط المهارة غير متاحة","Skill points or requirements unavailable")
            "QUEUE_BUSY" -> tr("يوجد عمل جارٍ في الطابور نفسه","This queue already has an active order")
            "CAPACITY", "CAMP_CAPACITY" -> tr("العدد يتجاوز السعة المتاحة","Available capacity exceeded")
            "TIER_LOCKED" -> tr("درجة الجنود غير مفتوحة","Troop tier is locked")
            "NOT_ENOUGH_WOUNDED" -> tr("العدد أكبر من المصابين","Not enough wounded troops")
            "NOT_ENOUGH_AVAILABLE" -> tr("القوات المتاحة غير كافية","Not enough available troops")
            "CASTLE_LEVEL_REQUIRED" -> tr("يرجى تطوير القلعة أولاً","Upgrade the castle first")
            else -> tr("راجع الشروط والاتصال","Check requirements and connection")
        }
    }
    // Production only: original royal layouts, populated exclusively from the confirmed snapshot.
    private var retainedOriginalLayout=0
    private var retainedRefresh:(()->Unit)?=null
    private var heroOpenSection=-1
    private var heroSelectedId=-1
    private var storeCurrentTab=-1
    private val storeScrolls=mutableMapOf<Int,Int>()
    private fun refreshRetainedWindow() {
        if(activeDialog?.isShowing==true && !busy && !stale && !cityRequestPending)
            retainedRefresh?.invoke()
    }
    private fun originalWindow(layout:Int, scroll:Boolean=false, retain:Boolean=false, bind:(GameDialog)->Unit) {
        if(!BuildConfig.BTT_LIVE_SERVER || !foreground || (busy&&!cityBackgroundSync) || stale || cityRequestPending || isFinishing || isDestroyed || snapshot==null)return
        clearCityBuildingActions()
        val existing=activeDialog as? GameDialog
        if(retain && existing!=null && existing.isShowing && retainedOriginalLayout==layout){
            val started=SystemClock.elapsedRealtime()
            if(liveWindow?.dialog===existing)liveWindow=null
            bind(existing)
            existing.window?.decorView?.postOnAnimation { LivePerformanceTrace.record("city_window_rebind_frame",SystemClock.elapsedRealtime()-started) }
            return
        }
        activeDialog?.dismiss()
        retainedOriginalLayout=if(retain)layout else 0
        retainedRefresh=null
        if(layout==R.layout.dialog_heroes){heroOpenSection=-1;heroSelectedId=-1}
        if(layout==R.layout.dialog_store){storeCurrentTab=-1;storeScrolls.clear()}
        val d=GameDialog(this,android.R.style.Theme_Translucent_NoTitleBar)
        val openStart=SystemClock.elapsedRealtime()
        val root=layoutInflater.inflate(layout,null)
        root.isFocusableInTouchMode=true
        if(scroll){
            val viewport=ScrollView(this).apply{isFillViewport=true;isVerticalScrollBarEnabled=false}
            viewport.addView(root,FrameLayout.LayoutParams(-1,-2))
            d.setContentView(viewport)
        }else d.setContentView(root)
        activeDialog=d
        d.setOnDismissListener {
            livePreviewEpoch.incrementAndGet()
            if(activeDialog===d){activeDialog=null;retainedOriginalLayout=0;retainedRefresh=null}
            if(liveWindow?.dialog===d)liveWindow=null
            if(agendaDialog===d){agendaDialog=null;agendaTimers.clear()}
        }
        d.findViewById<View>(R.id.btnClose)?.apply{contentDescription=tr("إغلاق","Close");setOnClickListener{if(!busy)d.dismiss()}}
        try{bind(d);root.requestFocus();d.show();root.postOnAnimation{LivePerformanceTrace.record("city_window_frame",SystemClock.elapsedRealtime()-openStart)}}catch(error:Exception){d.dismiss();if(activeDialog===d)activeDialog=null;throw error}
        d.window?.apply{setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT));setLayout(-1,-1);setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN)}
    }
    private fun originalText(d:GameDialog,id:Int,value:String):TextView =
        requireNotNull(d.findViewById<TextView>(id)).apply{if(text.toString()!=value)text=value}
    private fun originalPanel(d:GameDialog,button:Int):LinearLayout {
        val b=requireNotNull(d.findViewById<View>(button))
        val parent=b.parent as LinearLayout
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        parent.addView(panel,parent.indexOfChild(b),LinearLayout.LayoutParams(dp(220),-2))
        return panel
    }
    private fun originalButton(parent:LinearLayout,label:String,run:()->Unit) {
        val button=storeLabel(label,14f,true).apply{minHeight=dp(46);background=royalTileBackground(true);isFocusable=true}
        parent.addView(button,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
        button.safeClick{if(!busy&&!stale&&!cityRequestPending){activeDialog?.dismiss();run()}}
    }
    private fun originalCommandButton(parent:LinearLayout,label:String,run:()->Unit) {
        val button=originalActionButton(parent,label)
        button.isFocusable=true
        button.safeClick{if(!busy&&!stale&&!cityRequestPending)run()}
    }
    private fun originalArt(parent:LinearLayout,art:Int,height:Int=95) {
        parent.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},LinearLayout.LayoutParams(-1,dp(height)))
    }
    private fun originalCard(parent:LinearLayout,art:Int,name:String,detail:String):LinearLayout =
        councilCard(parent,art,name,detail)
    private fun originalDeadline(d:GameDialog,label:TextView,job:JSONObject,reopen:()->Unit) {
        val end=job.optLong("endsAtMs")
        if(end>0){label.text=timer(snapshot?.remainingMs(end)?:0);liveWindow=LiveWindow(d,label,end,reopen)}
    }
    private fun originalQueue(d:GameDialog,panel:LinearLayout,confirm:TextView,label:TextView,job:JSONObject,reopen:()->Unit){
        confirm.text=tr("تسريع","Speed up")
        confirm.setOnClickListener{if(!busy&&!stale)showOriginalSpeedups(job.getString("id"),back=reopen)}
        originalDeadline(d,label,job,reopen)
        originalButton(panel,tr("إلغاء العملية","Cancel job")){quote(action("CANCEL_JOB","jobId" to job.getString("id")),tr("إلغاء العملية","Cancel job"),reopen)}
    }

    /** Same-window confirmation. Only the latest verified server quote is executable. */
    private fun originalQuote(d:GameDialog,confirm:TextView,panel:LinearLayout,request:()->JSONObject?,
                              render:(JSONObject?)->Unit,reopen:()->Unit,showBalances:Boolean=false):()->Unit {
        val rev=requireNotNull(snapshot).revision
        val policy=LiveCityCommandPolicy(rev)
        val label=confirm.text.toString()
        val result=storeLabel("",12f,true)
        val retry=storeLabel(tr("إعادة التحقق","Refresh quote"),13f,true).apply{
            minHeight=dp(45);setBackgroundResource(R.drawable.hall_dark_button);visibility=View.GONE
        }
        panel.addView(result);panel.addView(retry)
        var pending:Runnable?=null
        var expiry:Runnable?=null
        var submitted=false
        fun visible()=activeDialog===d&&d.isShowing&&!isFinishing&&!isDestroyed
        fun valid()=visible()&&foreground&&!busy&&!stale&&!cityRequestPending&&!resumeSync&&snapshot?.revision==rev&&!submitted
        fun invalidate(){confirm.isEnabled=false;render(null)}
        lateinit var change:()->Unit
        change = update@{
            if(submitted||!visible())return@update
            pending?.let{handler.removeCallbacks(it)};expiry?.let{handler.removeCallbacks(it)}
            invalidate();retry.visibility=View.GONE
            val epoch=livePreviewEpoch.incrementAndGet()
            if(!valid()){
                policy.select(null);result.text=tr("تغيرت حالة المدينة. أعد تحديثها.","City state changed. Refresh it.");retry.visibility=View.VISIBLE;return@update
            }
            val ticket=policy.select(request()?.toString())
            if(ticket==null){result.text=tr("اختر كمية صالحة أو استوفِ الشروط.","Choose a valid quantity or meet the requirements.");return@update}
            result.text=tr("جارٍ التحقق من الخادم…","Checking server quote…")
            val launch=Runnable {
                if(!valid()||!policy.isCurrent(ticket)||livePreviewEpoch.get()!=epoch)return@Runnable
                worker.execute {
                    val response=runCatching {
                        if(livePreviewEpoch.get()!=epoch || client.hasPending() || client.snapshot()?.revision!=rev)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                        client.preview(JSONObject(ticket.payload))
                    }
                    handler.post {
                        if(!visible()||!policy.isCurrent(ticket)||livePreviewEpoch.get()!=epoch)return@post
                        val q=response.getOrNull()
                        val detail=q?.let{runCatching{quoteLines(JSONObject(ticket.payload),it)}.getOrNull()}
                        if(valid()&&q!=null&&detail!=null&&policy.accepts(ticket,q.optLong("revision",-1),rev,SystemClock.elapsedRealtime())){
                            render(q);result.text=(listOf(tr("معاينة معتمدة من الخادم","Server quote confirmed"))+(if (showBalances) detail else detail.drop(3))).joinToString("\n");confirm.text=label;confirm.isEnabled=true
                            val expires=Runnable {
                                if(visible()&&!submitted&&policy.isCurrent(ticket)){
                                    policy.select(null);invalidate();result.text=tr("انتهت صلاحية المعاينة.","Quote expired.");retry.visibility=View.VISIBLE
                                }
                            };expiry=expires;handler.postDelayed(expires,LiveCityCommandPolicy.QUOTE_TTL_MS)
                        }else{
                            policy.select(null);invalidate();result.text=response.exceptionOrNull()?.let{liveCommandError(it)}?:tr("تغيرت البيانات؛ أعد التحقق.","Data changed; refresh quote.");retry.visibility=View.VISIBLE
                            if(q!=null|| (response.exceptionOrNull() as? StrategyApiError)?.status=="ABORTED"){
                                retry.text=tr("تحديث حالة المدينة","Refresh city");retry.setOnClickListener{if(!busy){d.dismiss();refresh(reopen)}}
                            }
                        }
                    }
                }
            }
            pending=launch
            handler.postDelayed(launch,LiveCityCommandPolicy.DEBOUNCE_MS)
        }
        retry.setOnClickListener{if(!busy&&!submitted){if(stale||snapshot?.revision!=rev){d.dismiss();refresh(reopen)}else change()}}
        confirm.isEnabled=false
        confirm.setOnClickListener{
            if(!valid()){change();return@setOnClickListener}
            val ticket=policy.begin(rev,SystemClock.elapsedRealtime())?:run{change();return@setOnClickListener}
            submitted=true;confirm.isEnabled=false;retry.visibility=View.GONE;d.setCancelable(false)
            fun freezeInputs(view:View){
                if(view is EditText||view is Spinner||view is android.widget.SeekBar)view.isEnabled=false
                if(view is ViewGroup)for(i in 0 until view.childCount)freezeInputs(view.getChildAt(i))
            }
            d.window?.decorView?.let{freezeInputs(it)}
            result.text=tr("جارٍ اعتماد العملية…","Committing operation…")
            work({
                if(client.hasPending()||client.snapshot()?.revision!=ticket.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                client.executeAtRevision(JSONObject(ticket.payload),ticket.revision);requireNotNull(client.snapshot())
            },failure={
                submitted=false
                if(cityRequestPending)showCityPending()
                else if(visible()){d.setCancelable(true);result.text=liveCommandError(it);retry.text=tr("تحديث حالة المدينة","Refresh city");retry.visibility=View.VISIBLE;retry.setOnClickListener{d.dismiss();refresh(reopen)}}
            }){confirmed->accept(confirmed);d.dismiss();if(foreground)reopen()}
        }
        handler.post{change()}
        return change
    }
    private fun originalCost(d:GameDialog,q:JSONObject?,ids:List<Int>,time:Int?=null) {
        val delta=q?.optJSONObject("balanceDelta")
        listOf("wheat","iron","gold").zip(ids).forEach{(k,id)->originalText(d,id,delta?.let{councilNumber(-it.getLong(k))}?:"—")}
        time?.let{id->originalText(d,id,q?.optJSONObject("job")?.let{timer(it.getLong("endsAtMs")-it.getLong("startsAtMs"))}?:"—")}
    }
    private fun showOriginalCastle(){
        val s=snapshot?:return;val level=s.state.getJSONObject("buildings").getInt("CASTLE")
        originalWindow(R.layout.dialog_castle_main,true){d->
            originalText(d,R.id.tvDialogTitle,tr("القلعة","Castle"))
            originalText(d,R.id.tvDialogInfo,tr("المستوى","Level")+" $level • "+tr("الحزم","Hazm")+" "+(s.state.optJSONObject("hazm")?.optInt("CASTLE")?:0))
            val panel=d.findViewById<LinearLayout>(R.id.layoutButtons)!!
            d.findViewById<View>(R.id.btnCastleUpgrade)!!.setOnClickListener{if(!busy)showOriginalBuilding("CASTLE"){showOriginalCastle()}}
            d.findViewById<View>(R.id.btnCastleDecorations)!!.setOnClickListener{if(!busy)showOriginalSkins()}
            originalButton(panel,tr("مكافآت القلعة","Castle rewards")){showOriginalCastleRewards()}
            originalButton(panel,tr("الأبحاث والقائد","Research & commander")){showResearch()}
            originalButton(panel,tr("المملكة وخارطة التطوير","Kingdom & development")){showAdministration()}
        }
    }
    private fun showOriginalCastleRewards(){
        val s=snapshot?:return
        val entries=s.derived.optJSONObject("courtRewards")?.let{councilArray(it,"entries")}?.filter{it.optString("group")=="CASTLE"}?:emptyList()
        originalWindow(R.layout.dialog_castle_rewards){d->
            originalText(d,R.id.tvDialogTitle,tr("مكافآت القلعة","Castle rewards"))
            originalText(d,R.id.tvCastleRewardsInfo,tr("المكافآت المتاحة","Available rewards")+" "+entries.size)
            val panel=d.findViewById<LinearLayout>(R.id.layoutCastleRewardsContainer)!!;panel.removeAllViews()
            if(entries.isEmpty())panel.addView(storeLabel(tr("لا توجد مكافآت جاهزة للاستلام","No rewards ready to claim")))
            for(e in entries){
                val a=e.optJSONObject("action")?:continue
                val card=originalCard(panel,R.drawable.btt_art_castle,courtSubject(e),tr("جاهزة للاستلام","Ready to claim"))
                e.optJSONObject("reward")?.let{card.addView(rewardPanel(it))}
                originalCommandButton(card,tr("استلام","Claim")){
                    if(CityRewardCommandPolicy.supports(a.optString("type")))claimCityReward(a,s.revision,d){showOriginalCastleRewards()}
                    else quote(a,courtSubject(e)){showOriginalCastleRewards()}
                }
            }
            RewardPlanPresentation.action(entries)?.let{plan->originalButton(panel,tr("معاينة استلام الدفعة","Preview batch claim")){quote(plan,tr("استلام المكافآت","Claim rewards")){showOriginalCastleRewards()}}}
            originalButton(panel,tr("كل المكافآت الملكية","All royal rewards")){showCourtRewards(0)}
        }
    }
    private fun showOriginalBuilding(key:String,back:(()->Unit)?=null) {
        if(BuildConfig.BTT_LIVE_SERVER){showCityBuildingFocus(key,false,back);return}
        val s=snapshot?:return
        val b=s.derived.optJSONObject("administration")?.let{councilArray(it,"buildings")}?.firstOrNull{it.optString("building")==key}?:return
        val level=b.optInt("level")
        if(level>=30){showOriginalHazm(key,back);return}
        val reopen={showOriginalBuilding(key,back)}
        originalWindow(R.layout.dialog_upgrade_building,true){d->
            originalText(d,R.id.tvDialogTitle,councilName(key))
            val info=originalText(d,R.id.tvDialogInfo,tr("المستوى","Level")+" $level → "+b.optInt("nextLevel"))
            val panel=originalPanel(d,R.id.btnUpgrade)
            originalArt(panel,councilArt(key),105)
            for(r in councilArray(b,"requirementsStatus")){
                val dep=r.optString("building")
                val card=originalCard(panel,councilArt(dep),councilName(dep),"${r.optInt("current")} / ${r.optInt("required")} "+if(r.optBoolean("met"))"✓" else "")
                if(!r.optBoolean("met"))originalButton(card,tr("فتح المبنى","Open building")){showOriginalBuilding(dep,reopen)}
            }
            for(e in councilArray(b,"effects")){
                val name=when(e.optString("key")){"POWER"->tr("القوة","Power");"PRODUCTION"->tr("الإنتاج في الساعة","Hourly production");"STORAGE"->tr("التخزين","Storage");"CAMP"->tr("سعة المعسكر","Camp capacity");"TROOP_TIER"->tr("درجة القوات","Troop tier");"HEAL_BATCH"->tr("سعة العلاج","Healing batch");"BUILDING_CAP"->tr("حد المباني","Building cap");else->continue}
                panel.addView(storeLabel(name+": "+String.format(Locale.US,"%,.1f",e.optDouble("current"))+" → "+String.format(Locale.US,"%,.1f",e.optDouble("next"))))
            }
            val req=b.optJSONObject("requirements")
            if((req?.optInt("research")?:0)>0)originalButton(panel,tr("بحث البناء","Construction research")+" ${s.state.optJSONObject("research")?.optInt("CONSTRUCTION")}/${req?.optInt("research")}"){showResearch()}
            if((req?.optInt("medals")?:0)>0)panel.addView(storeLabel(tr("أوسمة التطوير","Development medals")+" ${s.state.optJSONObject("inventory")?.optInt("DEVELOPMENT_MEDAL")}/${req?.optInt("medals")}"))
            b.optJSONArray("blockers")?.let{a->for(i in 0 until a.length())panel.addView(storeLabel(councilBlocker(a.optString(i))))}
            plots.firstOrNull{it.key==key}?.let{p->
                p.resource?.let{k->
                    val pending=s.state.getJSONObject("production").getJSONObject("pending").getLong(k)
                    val cap=s.derived.optJSONObject("storage")?.optLong(k)?:0
                    panel.addView(storeLabel(tr("جاهز للجمع","Ready to collect")+" "+councilNumber(pending)+" / "+councilNumber(cap)))
                    if(cap>0)councilProgress(panel,pending,cap)
                    originalButton(panel,tr("جمع المورد","Collect resource")){quote(action("COLLECT_RESOURCE","resource" to k),resourceName(k),reopen)}
                    originalButton(panel,tr("جمع جميع الموارد","Collect all")){quote(action("COLLECT"),tr("جمع الموارد","Collect resources"),reopen)}
                }
                if(key in setOf("BARRACKS_1","BARRACKS_2","ARCHERY_RANGE"))originalButton(panel,tr("تدريب وترقية القوات","Train & promote")){showOriginalTraining(p)}
                if(key=="HOSPITAL")originalButton(panel,tr("علاج الجرحى","Treat wounded")){showOriginalHospital()}
            }
            if(key=="CASTLE"){
                originalButton(panel,tr("زينات القلعة","Castle skins")){showSkins()}
                originalButton(panel,tr("خارطة البناء والمملكة","Construction & kingdom")){showAdministration()}
            }
            if(key=="ROYAL_CAMP")originalButton(panel,tr("القوات والمعسكر","Troops & camp")){showCamp()}
            originalButton(panel,tr("تفاصيل البناء والمزايا","Building effects & plans")){showAdministration(2)}
            back?.let{originalButton(panel,tr("المبنى السابق","Previous building"),it)}
            val confirm=originalText(d,R.id.btnUpgrade,tr("تطوير","Upgrade"))
            val costIds=listOf(R.id.tvCostWheat,R.id.tvCostIron,R.id.tvCostGold)
            originalCost(d,null,costIds,R.id.tvUpgradeTime)
            val running=b.optJSONObject("running")
            if(running!=null){info.text=tr("التطوير جارٍ","Upgrade in progress");originalQueue(d,panel,confirm,d.findViewById<TextView>(R.id.tvUpgradeTime)!!,running,reopen)}
            else if(b.optBoolean("ready"))originalQuote(d,confirm,panel,{action("UPGRADE_BUILDING","building" to key)},{q->originalCost(d,q,costIds,R.id.tvUpgradeTime)},reopen)
            else{
                confirm.isEnabled=false
                panel.addView(storeLabel(tr("تكلفة المستوى من آخر حالة مؤكدة","Next level cost from last confirmed state")+": "+councilResources(b.optJSONObject("cost"))))
                originalButton(panel,tr("تحديث الحالة","Refresh state")){refresh(reopen)}
                if(jobs().any{it.optString("kind") in setOf("BUILD","HAZM")})originalButton(panel,tr("الأعمال الجارية","Active work")){showOperations()}
            }
        }
    }
    private fun showOriginalHazm(key:String,back:(()->Unit)?=null){
        if(BuildConfig.BTT_LIVE_SERVER){showCityBuildingFocus(key,false,back);return}
        val s=snapshot?:return;val realm=s.derived.optJSONObject("realmProgress")?:return
        val row=councilArray(realm,"hazm").firstOrNull{it.optString("building")==key}?:return
        val current=row.optInt("current");val q=row.optJSONObject("next");val running=row.optJSONObject("job")
        val reopen={showOriginalHazm(key,back)}
        originalWindow(R.layout.dialog_upgrade_building,true){d->
            originalText(d,R.id.tvDialogTitle,councilName(key))
            originalText(d,R.id.tvDialogInfo,tr("الحزم","Hazm")+" $current / 10" + (if (q != null) " → ${q.optInt("target")}" else ""))
            val panel=originalPanel(d,R.id.btnUpgrade);originalArt(panel,councilArt(key),105)
            val confirm=originalText(d,R.id.btnUpgrade,tr("تطوير الحزم","Upgrade Hazm"))
            val ids=listOf(R.id.tvCostWheat,R.id.tvCostIron,R.id.tvCostGold)
            originalCost(d,null,ids,R.id.tvUpgradeTime)
            if(q!=null){
                for(r in councilArray(q,"requirements")){
                    val dep=r.optString("building")
                    val card=originalCard(panel,councilArt(dep),councilName(dep),"${r.optInt("currentNormal")}/${r.optInt("normal")} • "+tr("حزم","Hazm")+" ${r.optInt("currentHazm")}/${r.optInt("hazm")}")
                    if(dep!=key&&!r.optBoolean("met"))originalButton(card,tr("فتح المبنى","Open building")){showOriginalBuilding(dep,reopen)}
                }
                q.optJSONObject("research")?.let{r->originalButton(panel,branchName(r.optString("branch"))+" ${r.optInt("current")}/${r.optInt("required")}"){showResearch()}}
                panel.addView(storeLabel(tr("مستوى المملكة","Kingdom level")+" ${realm.optInt("level")}/${q.optInt("requiredRealm")}"))
                q.optJSONArray("blockers")?.let{a->for(i in 0 until a.length())panel.addView(storeLabel(councilBlocker(a.optString(i))))}
                panel.addView(storeLabel(tr("تكلفة من آخر حالة مؤكدة","Last confirmed cost")+": "+councilResources(q.optJSONObject("cost"))))
            }
            back?.let{originalButton(panel,tr("المبنى السابق","Previous building"),it)}
            when{
                running!=null->originalQueue(d,panel,confirm,d.findViewById<TextView>(R.id.tvUpgradeTime)!!,running,reopen)
                q?.optBoolean("ready")==true->originalQuote(d,confirm,panel,{action("UPGRADE_HAZM","building" to key)},{v->originalCost(d,v,ids,R.id.tvUpgradeTime)},reopen)
                else->{confirm.isEnabled=false;if(q==null)panel.addView(storeLabel(tr("الحزم 10 مكتملة","Hazm 10 complete")))else originalButton(panel,tr("تحديث الحالة","Refresh state")){refresh(reopen)}}
            }
            originalButton(panel,tr("تقدم المملكة","Realm progression")){showRealmProgress()}
        }
    }
    private fun originalQuantity(parent:LinearLayout,max:()->Int,changed:()->Unit):EditText {
        val bar=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
        val count=EditText(this).apply{inputType=InputType.TYPE_CLASS_NUMBER;setSingleLine();filters=arrayOf(InputFilter.LengthFilter(5));setTextColor(Color.WHITE);setText("1");contentDescription=tr("العدد","Quantity")}
        bar.addView(count,LinearLayout.LayoutParams(0,dp(48),1f))
        val all=storeLabel(tr("الحد الأقصى","Max"),13f,true).apply{minHeight=dp(48);setBackgroundResource(R.drawable.hall_dark_button);setOnClickListener{if(!busy)count.setText(max().toString())}}
        bar.addView(all);parent.addView(bar)
        count.addTextChangedListener(object:TextWatcher{
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){changed()}
            override fun afterTextChanged(s:Editable?){}
        })
        return count
    }
    private fun showOriginalTraining(p:Plot) {
        if(BuildConfig.BTT_LIVE_SERVER){showFocusedTraining(p);return}
        val s=snapshot?:return
        val t=when(p.key){"BARRACKS_1"->"INFANTRY";"ARCHERY_RANGE"->"ARCHER";else->"CAVALRY"}
        val row=s.derived.optJSONObject("modernization")?.let{councilArray(it,"rows")}?.firstOrNull{it.optString("troop")==t}?:return
        val limit=minOf(row.optJSONObject("training")?.optInt("limit")?:0,s.derived.getJSONObject("camp").optLong("free").coerceIn(0,10000).toInt())
        val tiers=s.derived.getJSONObject("troopCatalog").getJSONArray(t)
        val troops=s.state.getJSONObject("troops")
        val running=jobs().firstOrNull{it.optString("kind") in setOf("TRAIN","PROMOTE")&&it.optString("target").substringBefore(':')==t}
        val reopen={showOriginalTraining(p)}
        originalWindow(R.layout.dialog_train_troops,true){d->
            originalText(d,R.id.tvTroopTitle,tr(p.ar,p.en))
            val content=d.findViewById<LinearLayout>(R.id.layoutContent)!!
            originalText(d,R.id.tvCurrentTroops,tr("القوات الجاهزة","Ready troops")+": "+troops.keys().asSequence().filter{it.startsWith("$t:")}.sumOf{troops.getJSONObject(it).optLong("available")})
            originalText(d,R.id.tvMaxTrainCapacity,tr("سعة الدفعة","Batch capacity")+" $limit")
            val stats=originalText(d,R.id.tvTrainInfo,"")
            val countLabel=originalText(d,R.id.tvSelectedTrainAmount,"1")
            val tierRow=d.findViewById<View>(R.id.btnTier1)!!.parent as View
            tierRow.visibility=View.GONE
            val art=when(t){"INFANTRY"->R.drawable.btt_art_infantry;"CAVALRY"->R.drawable.btt_art_cavalry;else->R.drawable.btt_art_archery}
            originalArt(content,art,120)
            val troopArt=content.getChildAt(content.childCount-1)
            val unlocked=(0 until tiers.length()).filter{tiers.getJSONObject(it).optBoolean("unlocked")}
            var selected=unlocked.lastOrNull()?:-1
            var change:()->Unit={}
            val cards=mutableListOf<TextView>()
            val tierRows=mutableListOf<View>()
            fun update(){
                cards.forEachIndexed{i,v->v.background=royalTileBackground(i==selected)}
                stats.text=if(selected>=0)tiers.getJSONObject(selected).let{"T${selected+1} • ATK ${it.optInt("attack")} • DEF ${it.optInt("defense")} • HP ${it.optInt("health")}"}else tr("لا توجد درجة مفتوحة","No unlocked tier")
            }
            var line=LinearLayout(this)
            for(i in 0 until tiers.length()){
                if(i%5==0){line=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL};content.addView(line,LinearLayout.LayoutParams(-1,-2));tierRows.add(line)}
                val tier=tiers.getJSONObject(i)
                val card=storeLabel("T${i+1}\n"+if(tier.optBoolean("unlocked"))tr("متاح","Open")else "🔒",11f,true).apply{
                    minHeight=dp(48);setOnClickListener{
                        if(!busy&&i in unlocked){selected=i;update();change()}
                        else if(i !in unlocked)Toast.makeText(this@CitySceneActivity,tierRequirement(tier),Toast.LENGTH_LONG).show()
                    }
                }
                cards.add(card);line.addView(card,LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(1),dp(2),dp(1),dp(2))})
            }
            update()
            val panel=originalPanel(d,R.id.btnConfirmTrain)
            val seek=d.findViewById<android.widget.SeekBar>(R.id.seekTrainTroops)!!
            seek.max=(limit-1).coerceAtLeast(0)
            val amount=originalQuantity(content,{limit}){change()}
            val countRow=amount.parent as View
            val slider=seek.parent as View
            val current=d.findViewById<View>(R.id.tvCurrentTroops)!!
            val costRow=d.findViewById<View>(R.id.tvTrainCostWheat)!!.parent as View
            val ordered=listOf(troopArt,current)+tierRows+listOf(stats,slider,countRow,costRow)
            ordered.forEach{content.removeView(it)}
            ordered.forEach{content.addView(it)}
            seek.setOnSeekBarChangeListener(object:android.widget.SeekBar.OnSeekBarChangeListener{
                override fun onStartTrackingTouch(s:android.widget.SeekBar){}
                override fun onStopTrackingTouch(s:android.widget.SeekBar){}
                override fun onProgressChanged(s:android.widget.SeekBar,progress:Int,fromUser:Boolean){if(fromUser&&!busy){amount.setText((progress+1).toString());countLabel.text=(progress+1).toString()}}
            })
            amount.addTextChangedListener(object:TextWatcher{
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){countLabel.text=s;seek.progress=((s?.toString()?.toIntOrNull()?:1)-1).coerceIn(0,seek.max)}
                override fun afterTextChanged(s:Editable?){}
            })
            val confirm=originalText(d,R.id.btnConfirmTrain,tr("تدريب","Train"))
            val gold=storeLabel("",13f,true);content.addView(gold)
            fun costs(q:JSONObject?){originalCost(d,q,listOf(R.id.tvTrainCostWheat,R.id.tvTrainCostIron));gold.text=resourceName("gold")+": "+(q?.optJSONObject("balanceDelta")?.let{councilNumber(-it.getLong("gold"))}?:"—")}
            costs(null)
            originalButton(panel,tr("تطوير الثكنة","Upgrade barracks")){showOriginalBuilding(p.key,reopen)}
            originalButton(panel,tr("المعسكر","Camp")){showCamp()}
            if(cityRoute!=null)originalButton(panel,tr("إدارة التدريب والترقية والعلاج","Personnel operations")){openShared(PreviewCityRoute.Section.PERSONNEL)}
            val highest=row.optInt("targetTier")
            if(running==null)for(stack in councilArray(row,"available")){
                val tier=stack.optInt("tier");val count=minOf(stack.optInt("count"),row.optInt("limit"))
                if(count>0&&tier in 1 until highest)originalButton(panel,tr("ترقية","Promote")+" T$tier → T$highest • "+councilNumber(count.toLong())){
                    showLiveCommand(tr("ترقية القوات","Promote troops"),listOf(LiveCommandChoice("T$tier → T$highest",action("PROMOTE","troop" to t,"tier" to tier,"toTier" to highest),count)),art=art,after=reopen)
                }
            }
            if(running!=null){seek.isEnabled=false;amount.isEnabled=false;originalQueue(d,panel,confirm,stats,running,reopen)}
            else change=originalQuote(d,confirm,panel,{
                val n=amount.text.toString().toIntOrNull()
                if(selected in unlocked&&n!=null&&n in 1..limit)action("TRAIN","troop" to t,"tier" to (selected+1),"amount" to n)else null
            },{q->costs(q)},reopen)
        }
    }
    private fun showOriginalHospital() {
        if(BuildConfig.BTT_LIVE_SERVER){showFocusedHospital();return}
        val s=snapshot?:return;val hospital=s.derived.optJSONObject("hospital")?:return
        val troops=s.state.getJSONObject("troops")
        val limit=minOf(hospital.optInt("limit").coerceIn(0,10000),hospital.optLong("capacity").coerceIn(0,10000).toInt())
        val options=troops.keys().asSequence().sorted().mapNotNull{k->
            val n=troops.getJSONObject(k).optInt("wounded");val tier=k.substringAfter(':').toIntOrNull()?:return@mapNotNull null
            if(n>0&&limit>0)LiveCommandChoice(troopName(k.substringBefore(':'))+" T$tier • $n",action("HEAL","troop" to k.substringBefore(':'),"tier" to tier),minOf(n,limit))else null
        }.toMutableList()
        for(q in councilArray(hospital,"options"))if(q.optBoolean("eligible")&&q.optInt("max")>0){
            val priority=q.optString("priority")
            val label=when(priority){"FAST"->tr("الأسرع علاجاً","Fastest");"ELITE"->tr("الأعلى قوة","Elite");else->tr("علاج متوازن","Balanced")}
            options.add(LiveCommandChoice(label,action("HEAL_GROUP","priority" to priority),q.optInt("max")))
        }
        val reopen={showOriginalHospital()}
        originalWindow(R.layout.dialog_hospital,true){d->
            originalText(d,R.id.tvDialogTitle,tr("دار الشفاء","Hospital"))
            originalText(d,R.id.tvHospitalDesc,tr("السعة","Capacity")+" ${hospital.optLong("capacity")} • "+tr("الانتظار","Overflow")+" ${hospital.optLong("overflow")} • "+tr("العلاج","Healing")+" ${hospital.optLong("healing")}")
            fun wounds(t:String)=troops.keys().asSequence().filter{it.startsWith("$t:")}.sumOf{troops.getJSONObject(it).optLong("wounded")}
            originalText(d,R.id.tvWoundedInfantry,troopName("INFANTRY")+" "+wounds("INFANTRY"))
            originalText(d,R.id.tvWoundedCavalry,troopName("CAVALRY")+" "+wounds("CAVALRY"))
            val body=d.findViewById<LinearLayout>(R.id.layoutWoundedStats)!!
            body.addView(storeLabel(troopName("ARCHER")+" "+wounds("ARCHER")))
            val panel=originalPanel(d,R.id.btnHealAction);originalArt(panel,R.drawable.btt_art_hospital)
            var selected=0;var change:()->Unit={}
            val select=Spinner(this).apply{adapter=ArrayAdapter(this@CitySceneActivity,android.R.layout.simple_spinner_dropdown_item,options.map{it.label})}
            panel.addView(select)
            val quantity=originalQuantity(panel,{options.getOrNull(selected)?.max?:0}){change()}
            select.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
                override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){selected=position;change()}
                override fun onNothingSelected(parent:AdapterView<*>?) {}
            }
            val confirm=originalText(d,R.id.btnHealAction,tr("علاج","Heal"))
            val ids=listOf(R.id.tvHealCostWheat,R.id.tvHealCostIron,R.id.tvHealCostGold)
            originalCost(d,null,ids,R.id.tvHealTime)
            originalButton(panel,tr("تطوير دار الشفاء","Upgrade hospital")){showOriginalBuilding("HOSPITAL",reopen)}
            if(cityRoute!=null)originalButton(panel,tr("إدارة العلاج والتجنيد","Personnel operations")){openShared(PreviewCityRoute.Section.PERSONNEL)}
            val active=hospital.optJSONObject("active")
            if(active!=null){select.isEnabled=false;quantity.isEnabled=false;originalQueue(d,panel,confirm,d.findViewById<TextView>(R.id.tvHealTime)!!,active,reopen)}
            else if(options.isEmpty()){confirm.isEnabled=false;select.visibility=View.GONE;quantity.isEnabled=false;panel.addView(storeLabel(tr("لا توجد وحدات مصابة مسجلة","No wounded units recorded")))}
            else change=originalQuote(d,confirm,panel,{
                val option=options.getOrNull(selected);val n=quantity.text.toString().toIntOrNull()
                if(option!=null&&n!=null&&n in 1..option.max)JSONObject(option.action.toString()).put("amount",n)else null
            },{q->originalCost(d,q,ids,R.id.tvHealTime)},reopen)
        }
    }
    private fun showOriginalHeroes(id:Int=1,section:Int=-1){
        val snap=snapshot?:return
        val records=snap.derived.optJSONObject("heroDossiers")?:return
        val ids=records.keys().asSequence().mapNotNull{it.toIntOrNull()}.sorted().toList()
        val selected=id.takeIf{it in ids}?:ids.firstOrNull()?:return
        val h=records.getJSONObject(selected.toString());val owned=h.optBoolean("unlocked")
        val reopen={showOriginalHeroes(selected,if(section>=0)section else heroOpenSection)}
        originalWindow(R.layout.dialog_heroes, retain=true){d->
            val changedHero=heroSelectedId!=selected
            heroSelectedId=selected
            retainedRefresh={showOriginalHeroes(selected,heroOpenSection)}
            originalText(d,R.id.tvDialogTitle,tr("الأبطال","Heroes"))
            val roster=d.findViewById<LinearLayout>(R.id.heroRoster)!!
            if(roster.childCount!=ids.size || roster.tag!=ids){
                roster.removeAllViews();roster.tag=ids.toList()
                for(k in ids){
                    val tile=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;setPadding(dp(3),dp(3),dp(3),dp(3))}
                    val faces=listOf(R.drawable.hall_face_1,R.drawable.hall_face_2,R.drawable.hall_face_3,R.drawable.hall_face_4,R.drawable.hall_face_5,R.drawable.hall_face_6,R.drawable.hall_face_7,R.drawable.hall_face_8,R.drawable.hall_face_9,R.drawable.hall_face_10)
                    originalArt(tile,faces.getOrNull(k-1)?:R.drawable.btt_art_heroes,47)
                    tile.addView(storeLabel(heroName(k),10f,true))
                    tile.addView(storeLabel("",10f))
                    roster.addView(tile,LinearLayout.LayoutParams(dp(76),-2).apply{marginEnd=dp(4)})
                    tile.setOnClickListener{if(!busy||cityBackgroundSync)showOriginalHeroes(k,heroOpenSection)}
                }
            }
            for((i,k) in ids.withIndex()){
                val entry=records.getJSONObject(k.toString())
                val tile=roster.getChildAt(i) as LinearLayout
                if(tile.isSelected!=(k==selected) || tile.background==null){tile.isSelected=k==selected;tile.background=royalTileBackground(k==selected)}
                (tile.getChildAt(tile.childCount-1) as TextView).text=if(entry.optBoolean("unlocked"))"Lv ${entry.optInt("level")}" else tr("مغلق","Locked")
                if(changedHero && k==selected)tile.post{
                    val rail=d.findViewById<android.widget.HorizontalScrollView>(R.id.heroRosterScroll)
                    if(rail!=null && (tile.left<rail.scrollX || tile.right>rail.scrollX+rail.width))
                        rail.smoothScrollTo((tile.left+tile.right-rail.width)/2,0)
                }
            }
            originalText(d,R.id.tvHeroCollection,"${ids.count{records.getJSONObject(it.toString()).optBoolean("unlocked")}} / ${ids.size}")
            val portrait=d.findViewById<HeroIdleView>(R.id.heroPortrait)!!
            portrait.setCloseUp(true);portrait.setHero(dossierArt(selected),selected)
            originalText(d,R.id.tvHeroPortraitName,heroName(selected))
            originalText(d,R.id.tvHeroPortraitStars,"★ ${h.optInt("stars")}  •  Lv ${h.optInt("level")}")
            fun move(step:Int){if(!busy||cityBackgroundSync)showOriginalHeroes(ids[(ids.indexOf(selected)+step+ids.size)%ids.size],heroOpenSection)}
            d.findViewById<View>(R.id.btnHeroPrev)!!.setOnClickListener{move(-1)}
            d.findViewById<View>(R.id.btnHeroNext)!!.setOnClickListener{move(1)}
            var down=0f
            portrait.setOnTouchListener{v,e->when(e.actionMasked){android.view.MotionEvent.ACTION_DOWN->{down=e.x;true};android.view.MotionEvent.ACTION_UP->{val diff=e.x-down;if(kotlin.math.abs(diff)>dp(50))move(if(diff<0)1 else -1)else v.performClick();true};else->true}}
            val shards=h.optLong("shards");val required=h.optLong("shardsRequired")
            originalText(d,R.id.tvHeroShardCount,"$shards / $required")
            d.findViewById<ProgressBar>(R.id.heroShardProgress)?.apply{max=100;progress=if(required>0)(shards*100/required).toInt().coerceIn(0,100)else 0}
            d.findViewById<ImageView>(R.id.imgHeroShard)?.setImageResource(R.drawable.btt_art_shards)
            originalText(d,R.id.tvSelectedHeroName,heroName(selected))
            originalText(d,R.id.tvSelectedHeroRarity,rarityName(h.optString("rarity")))
            originalText(d,R.id.tvSelectedHeroRole,specialtyName(h.optString("specialty")))
            val status=if(!owned)progressionGateText(h.optJSONObject("gate"))else if(h.optBoolean("away"))tr("في مهمة","On duty")else if(h.optBoolean("active"))tr("البطل النشط","Active hero")else tr("متاح","Available")
            originalText(d,R.id.tvSelectedHeroLore,status)
            originalText(d,R.id.tvSelectedHeroPower,"Lv ${h.optInt("level")} / ${h.optInt("levelCap")}")
            originalText(d,R.id.tvHeroStatsSide,tr("الخصائص","Stats"))
            originalText(d,R.id.tvHeroSkillsSide,tr("المهارات","Skills"))
            originalText(d,R.id.tvHeroInfoSide,tr("البطل","Hero"))
            originalText(d,R.id.tvHeroShardSide,tr("الشظايا","Shards"))
            val overlay=d.findViewById<View>(R.id.heroInfoOverlay)!!
            val panels=listOf(R.id.heroShowcase,R.id.heroStatsPanel,R.id.heroSkillsPanel,R.id.heroShardsPanel)
            fun open(index:Int){
                val old=heroOpenSection
                heroOpenSection=index
                overlay.visibility=View.VISIBLE
                panels.forEachIndexed{i,p->d.findViewById<View>(p)?.visibility=if(i==index)View.VISIBLE else View.GONE}
                originalText(d,R.id.tvHeroOverlayTitle,heroName(selected))
                if(old!=index || changedHero)d.findViewById<ScrollView>(R.id.heroDetailsScroll)?.scrollTo(0,0)
            }
            if(section in 0..3)open(section) else if(heroOpenSection in 0..3)open(heroOpenSection) else overlay.visibility=View.GONE
            listOf(R.id.btnHeroInfo,R.id.btnHeroStats,R.id.btnHeroSkills,R.id.btnHeroShardInfo).forEachIndexed{i,k->d.findViewById<View>(k)!!.setOnClickListener{open(i)}}
            d.findViewById<View>(R.id.btnHeroShards)!!.setOnClickListener{open(3)}
            d.findViewById<View>(R.id.btnHeroHelp)!!.setOnClickListener{open(0)}
            d.findViewById<View>(R.id.btnHeroOverlayClose)!!.setOnClickListener{heroOpenSection=-1;overlay.visibility=View.GONE}
            val stats=d.findViewById<LinearLayout>(R.id.heroStatsRows)!!
            val actual=h.optJSONObject("stats");val next=h.optJSONObject("nextStats")
            val rows=listOf(Triple("health",tr("الحيوية","Health"),R.drawable.btt_art_hospital),
                Triple("attack",tr("الهجوم","Attack"),R.drawable.btt_art_weapons),
                Triple("defense",tr("الدفاع","Defense"),R.drawable.btt_art_shield),
                Triple("weaponId",tr("السلاح المجهز","Equipment"),R.drawable.btt_art_equipment))
            if(stats.childCount!=rows.size){
                stats.removeAllViews()
                rows.forEach{(_,title,art)->dossierLine(stats,art,title,"")}
            }
            rows.forEachIndexed{i,(key,_,_)->
                val row=stats.getChildAt(i) as LinearLayout
                val display=actual?.let{if(key=="weaponId")weaponName(it.optInt(key))
                    else it.optInt(key).toString()+(next?.let{n->" → ${n.optInt(key)}"}?:"")}.orEmpty()
                val value=row.getChildAt(2) as TextView
                if(value.text.toString()!=display)value.text=display
                row.visibility=if(actual==null)View.GONE else View.VISIBLE
            }
            val skills=d.findViewById<LinearLayout>(R.id.heroSkillRows)!!;skills.removeAllViews()
            dossierLine(skills,R.drawable.btt_art_academy,tr("المهارة","Skill"),"${h.optInt("skill")} / 10")
            dossierProgress(skills,R.drawable.btt_art_xp,tr("الخبرة","XP"),h.optLong("xp"),h.optLong("xpRequired"))
            if(owned){
                val books=h.optLong("books")
                val xpCard=originalCard(skills,R.drawable.btt_art_xp,tr("خبرة البطل","Hero experience"),tr("الكتب المتاحة","Books owned")+" "+councilNumber(books))
                if(h.optBoolean("canXp"))originalCommandButton(xpCard,tr("استخدام كتاب واحد • +250 خبرة","Use one book • +250 XP")){
                    sendCharacter(action("HERO_XP","hero" to selected),snap,d,books>0){showOriginalHeroes(selected,2)}
                }else xpCard.addView(storeLabel(if(h.optJSONObject("job")!=null)tr("تطوير جارٍ","Upgrade in progress")else if(h.optInt("level")>=h.optInt("levelCap"))tr("بلغ الحد الحالي للمستوى","Current level cap reached")else tr("لا تتوفر كتب خبرة","No XP books")))
                h.optJSONObject("starRequirement")?.let{req->
                    val card=originalCard(skills,R.drawable.btt_art_shards,tr("ترقية النجوم","Upgrade stars"),"★ ${h.optInt("stars")} → ${h.optInt("stars")+1}")
                    dossierProgress(card,R.drawable.btt_art_shards,tr("الشظايا","Shards"),shards,req.optLong("shards"))
                    card.addView(storeLabel(tr("مستوى البطل","Hero level")+" ${h.optInt("level")} / ${req.optInt("level")} • "+tr("القلعة","Castle")+" ${snap.state.getJSONObject("buildings").optInt("CASTLE")} / ${req.optInt("castle")}"))
                    if(h.optBoolean("canStar"))originalCommandButton(card,tr("ترقية النجمة","Upgrade star")+" • "+councilNumber(req.optLong("shards"))){
                        sendCharacter(action("STAR_HERO","hero" to selected),snap,d,req.optLong("shards")>0){showOriginalHeroes(selected,2)}
                    }
                }
                h.optJSONObject("skillRequirement")?.let{req->
                    val card=originalCard(skills,R.drawable.btt_art_academy,tr("تطوير المهارة","Upgrade skill"),"${h.optInt("skill")} → ${h.optInt("skill")+1}")
                    dossierLine(card,R.drawable.ic_resource_gold,resourceName("gold"),councilNumber(req.optLong("gold")))
                    card.addView(storeLabel(tr("مستوى البطل","Hero level")+" ${h.optInt("level")} / ${req.optInt("level")}   •   ★ ${h.optInt("stars")} / ${req.optInt("stars")}"))
                    if(h.optBoolean("canSkill"))originalCommandButton(card,tr("تطوير المهارة","Upgrade skill")){
                        sendCharacter(action("HERO_SKILL","hero" to selected),snap,d,req.optLong("gold")>0){showOriginalHeroes(selected,2)}
                    }
                }
                if(!h.optBoolean("active")&&!h.optBoolean("away"))originalCommandButton(skills,tr("اختيار بطل نشط","Set active hero")){
                    sendCharacter(action("EQUIP_HERO","hero" to selected),snap,d){showOriginalHeroes(selected,2)}
                }
            }
            if(owned)originalButton(skills,tr("تجهيز البطل","Equip hero")){showHeroEquipment(selected)}
            if(cityRoute!=null)originalButton(skills,tr("إدارة الأبطال والفيالق","Hero & corps management")){openShared(PreviewCityRoute.Section.HEROES)}
            val shardPanel=d.findViewById<LinearLayout>(R.id.heroShardsPanel)!!
            while(shardPanel.childCount>2)shardPanel.removeViewAt(shardPanel.childCount-1)
            originalText(d,R.id.tvHeroShardHint,progressionGateText(h.optJSONObject("gate"))+"\n$shards / $required")
            for(q in councilArray(h,"honors")){
                val card=originalCard(shardPanel,R.drawable.btt_art_shards,tr("وسام البطل","Hero honor")+" "+q.optString("id").substringAfter('_'),"+${q.optInt("shards")} • "+if(q.optBoolean("claimed"))tr("مستلم","Claimed")else progressionGateText(q.optJSONObject("gate")))
                if(q.optBoolean("ready"))originalCommandButton(card,tr("استلام","Claim")){
                    sendCharacter(action("CLAIM_HERO_HONOR","honor" to q.getString("id")),snap,d,q.optLong("shards")>0){showOriginalHeroes(selected,3)}
                }
            }
            val main=originalText(d,R.id.btnHeroAction,if(owned)tr("تطوير المستوى","Upgrade level")else tr("تجنيد البطل","Recruit hero"))
            originalText(d,R.id.tvHeroUpgradeTitle,if(owned)tr("مستوى البطل","Hero level")else tr("التجنيد","Recruitment"))
            val info=originalText(d,R.id.tvHeroUpgradeInfo,status)
            val upgrade=h.optJSONObject("upgrade")
            originalText(d,R.id.tvHeroCostGold,upgrade?.let{councilNumber(it.optLong("gold"))}?:"—")
            originalText(d,R.id.tvHeroCostTime,upgrade?.let{timer(it.optLong("durationMs"))}?:"—")
            if(!owned)info.text=tr("الشظايا المطلوبة","Required shards")+" "+councilNumber(required)+" • "+status
            else if(h.optInt("level")>=h.optInt("levelCap"))info.text=tr("بلغ الحد الحالي للمستوى","Current level cap reached")+" ${h.optInt("levelCap")}"
            else if(upgrade!=null&&snap.state.getJSONObject("resources").optLong("gold")<upgrade.optLong("gold"))info.text=tr("الذهب غير كافٍ","Not enough gold")
            d.findViewById<ProgressBar>(R.id.heroUpgradeProgress)?.apply{max=100;progress=if(h.optLong("xpRequired")>0)(h.optLong("xp")*100/h.optLong("xpRequired")).toInt().coerceIn(0,100)else 0}
            val job=h.optJSONObject("job")
            if(job!=null){main.isEnabled=true;main.alpha=1f;main.text=tr("إدارة التطوير","Manage upgrade");main.setOnClickListener{if(!busy)showOperationDetail(job,heroName(selected))};originalDeadline(d,info,job,reopen)}
            else{
                main.isEnabled=if(owned)h.optBoolean("canUpgrade")else h.optBoolean("canRecruit")
                main.alpha=if(main.isEnabled)1f else .6f
                main.setOnClickListener{if(main.isEnabled&&!busy){
                    val known=if(owned)upgrade!=null&&upgrade.optLong("gold")>0&&upgrade.optLong("durationMs")>0 else required>0
                    sendCharacter(action(if(owned)"UPGRADE_HERO" else "RECRUIT_HERO","hero" to selected),snap,d,known,reopen)
                }}
            }
        }
    }
    private fun firstOriginalScroll(root:View):ScrollView? {
        if(root is ScrollView)return root
        if(root is ViewGroup)for(i in 0 until root.childCount)firstOriginalScroll(root.getChildAt(i))?.let{return it}
        return null
    }
    private fun originalScrollBody(d:GameDialog):LinearLayout {
        val scroll=requireNotNull(firstOriginalScroll(requireNotNull(d.window).decorView))
        scroll.removeAllViews()
        return LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(6),dp(8),dp(6),dp(8));scroll.addView(this,FrameLayout.LayoutParams(-1,-2))}
    }
    private fun showOriginalWeapons(){
        val snap=snapshot?:return
        val records=snap.derived.optJSONObject("weaponDossiers")?:return
        originalLedgerWindow(tr("المعدات","Equipment"),R.drawable.btt_art_equipment,back={showOriginalHeroes()} ){_,status,body->
            val owned=(1..4).count{records.optJSONObject(it.toString())?.optBoolean("owned")==true}
            status.addView(storeLabel(tr("المعدات المملوكة","Owned equipment")+" $owned / 4",15f,true))
            val wallet=snap.state.getJSONObject("resources")
            status.addView(storeLabel(resourceName("iron")+" "+councilNumber(wallet.optLong("iron"))+"   •   "+resourceName("gold")+" "+councilNumber(wallet.optLong("gold")),13f))
            for(start in listOf(1,3)){
                val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
                for(id in start..start+1){
                    val w=records.optJSONObject(id.toString())?:continue
                    val tile=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;background=royalTileBackground(w.optBoolean("owned"));setPadding(dp(5),dp(7),dp(5),dp(7))}
                    originalArt(tile,weaponArts[id-1],108)
                    tile.addView(storeLabel(weaponName(id),14f,true).apply{minHeight=dp(38);maxLines=2})
                    val caption=if(w.optBoolean("owned"))"Lv ${w.optInt("level")} • "+tr("صقل","Refine")+" ${w.optInt("refine")}" else tr("غير مملوكة","Not owned")
                    tile.addView(storeLabel(caption,12f))
                    val owner=w.optInt("assignedHero")
                    when{
                        w.optJSONObject("job")!=null->tile.addView(storeLabel(tr("تطوير جارٍ","Upgrading"),12f,true))
                        owner>0->tile.addView(storeLabel(heroName(owner),12f))
                        !w.optBoolean("owned")&&w.optBoolean("canCraft")->tile.addView(storeLabel(tr("متاحة للتصنيع","Ready to craft"),12f,true))
                        else->tile.addView(storeLabel(if(w.optBoolean("owned"))tr("غير مجهزة","Unassigned")else tr("شروط التصنيع","Craft requirements"),12f))
                    }
                    tile.isFocusable=true
                    tile.safeClick{if(!busy&&!stale&&!cityRequestPending)showOriginalWeaponDetail(id)}
                    row.addView(tile,LinearLayout.LayoutParams(0,-1,1f).apply{setMargins(dp(3),dp(4),dp(3),dp(4))})
                }
                body.addView(row,LinearLayout.LayoutParams(-1,-2))
            }
        }
    }

    private fun gearRating(w:JSONObject?):Int? =
        if(w?.optBoolean("owned")==true)EquipmentDisplayMath.rating(w.optInt("level",-1),w.optInt("refine",-1))else null

    private fun showOriginalWeaponDetail(id:Int){
        val snap=snapshot?:return
        if(id !in 1..4)return
        val w=snap.derived.optJSONObject("weaponDossiers")?.optJSONObject(id.toString())?:return
        val owned=w.optBoolean("owned")
        val reopen={showOriginalWeaponDetail(id)}
        val wallet=snap.state.getJSONObject("resources")
        originalLedgerWindow(weaponName(id),weaponArts[id-1],back={showOriginalWeapons()}){d,status,body->
            val owner=w.optInt("assignedHero")
            status.addView(storeLabel(if(owned)"Lv ${w.optInt("level")} / ${w.optInt("levelCap")}   •   "+tr("صقل","Refine")+" ${w.optInt("refine")} / 10" else tr("غير مصنّعة","Not crafted"),15f,true))
            if(owned)status.addView(storeLabel(if(owner>0)tr("مجهزة لدى","Equipped by")+" "+heroName(owner)else tr("غير مجهزة","Unassigned"),13f))
            originalArt(body,weaponArts[id-1],178)
            val rating=gearRating(w)
            if(rating!=null){
                val stats=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;background=royalTileBackground();setPadding(dp(4),dp(4),dp(4),dp(4))}
                for((art,label) in listOf(R.drawable.btt_art_weapons to tr("هجوم","Attack")+" +${rating*3}",R.drawable.btt_art_shield to tr("دفاع","Defense")+" +${rating*2}",R.drawable.btt_art_hospital to tr("حيوية","Health")+" +${rating*12}"))
                    stats.addView(missionRewardChip(art,label),LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=dp(3)})
                body.addView(stats)
            }
            val job=w.optJSONObject("job")
            if(!owned){
                val card=originalCard(body,R.drawable.btt_art_forge,tr("تصنيع المعدة","Craft equipment"),progressionGateText(w.optJSONObject("gate")))
                dossierProgress(card,R.drawable.btt_art_forge,tr("مواد التصنيع","Forge materials"),w.optLong("forgeMaterials"),w.optLong("forgeRequired"))
                if(w.optBoolean("canCraft"))originalCommandButton(card,tr("تصنيع","Craft")){
                    sendCharacter(action("CRAFT_WEAPON","weapon" to id),snap,d,w.optLong("forgeRequired")>0,reopen)
                }
            }else{
                if(job!=null){
                    val remaining=storeLabel("",15f,true);status.addView(remaining)
                    originalDeadline(d,remaining,job,reopen)
                    originalButton(status,tr("تسريع التطوير","Speed up upgrade")){showOriginalSpeedups(job.getString("id"),back=reopen)}
                }else{
                    w.optJSONObject("upgrade")?.let{q->
                        val card=originalCard(body,R.drawable.btt_art_project,tr("تطوير المستوى","Upgrade level"),"${w.optInt("level")} → ${w.optInt("level")+1}")
                        val price=CityWorkPrice(0,q.optLong("iron",-1),q.optLong("gold",-1))
                        card.addView(storeLabel(cityPriceText(price,cityWallet(wallet)),13f,true))
                        dossierLine(card,R.drawable.btt_art_operations,tr("المدة","Duration"),timer(q.optLong("durationMs")))
                        if(w.optBoolean("canUpgrade"))originalCommandButton(card,tr("تطوير","Upgrade")){
                            sendCharacter(action("UPGRADE_WEAPON","weapon" to id),snap,d,price.iron>0&&price.gold>0&&q.optLong("durationMs")>0,reopen)
                        }else card.addView(storeLabel(if(w.optInt("level")>=w.optInt("levelCap"))tr("بلغ الحد الحالي للمستوى","Current level cap reached")else tr("الموارد غير كافية","Insufficient resources")))
                    }
                    if(w.optLong("refineMaterialRequired")>0){
                        val card=originalCard(body,R.drawable.btt_art_refine,tr("صقل المعدة","Refine equipment"),"${w.optInt("refine")} → ${w.optInt("refine")+1}")
                        dossierProgress(card,R.drawable.btt_art_refine,tr("مواد الصقل","Refine materials"),w.optLong("refineMaterials"),w.optLong("refineMaterialRequired"))
                        card.addView(storeLabel(tr("مستوى المعدة المطلوب","Required equipment level")+" ${w.optInt("level")} / ${w.optInt("refineRequirement")}"))
                        if(w.optBoolean("canRefine"))originalCommandButton(card,tr("صقل","Refine")){
                            sendCharacter(action("REFINE_WEAPON","weapon" to id),snap,d,w.optLong("refineMaterialRequired")>0,reopen)
                        }
                    }else body.addView(storeLabel(tr("اكتملت درجات الصقل","Maximum refinement")))
                }
                val hero=snap.state.optInt("equippedHero")
                originalButton(body,if(hero in 1..10)(if(owner==hero)tr("نزع التجهيز","Unequip")else tr("تجهيز للبطل","Equip hero"))+" • "+heroName(hero)else tr("اختيار البطل","Choose hero")){
                    if(hero in 1..10)showOriginalHeroEquipment(hero,if(owner==hero)0 else id) else showOriginalHeroes()
                }
            }
        }
    }
    private fun useOriginalItem(key:String,group:Int=-1){
        when{
            key=="XP_BOOK"->{
                val snap=snapshot?:return
                val d=activeDialog as? GameDialog?:return
                if(snap.state.getJSONObject("commander").optInt("level")>=100){
                    Toast.makeText(this,tr("بلغ القائد المستوى الأقصى","Commander already at maximum level"),Toast.LENGTH_SHORT).show()
                }else sendCharacter(action("XP_BOOK"),snap,d,snap.state.getJSONObject("inventory").optLong(key)>0){showOriginalInventory(group)}
            }
            key.startsWith("VIP_")->quote(action("VIP_ACTIVATE","item" to key),itemName(key)){showInventory()}
            key.startsWith("SHIELD_")->quote(action("SHIELD","item" to key),itemName(key)){showInventory()}
            key.startsWith("SPEED_")->{
                val eligible=jobs().filter{j->availableSpeedups(j).any{it.optString("item")==key}}
                if(eligible.isEmpty())Toast.makeText(this,tr("لا توجد عملية متوافقة","No compatible job"),Toast.LENGTH_SHORT).show()
                else royalChoices(tr("اختر العملية","Choose job"),eligible.map{j->operationName(j.optString("kind"))+" • "+operationTarget(j.optString("kind"),j.optString("target")) to {showOriginalSpeedups(j.getString("id"),selectedItem=key,back={showInventory()})}},itemIcon(key),backTo={showInventory()})
            }
            key=="HERO_XP_BOOK"->showHeroes()
            key=="FORGE_MATERIAL"||key=="REFINE_MATERIAL"->showWeapons()
            else->Toast.makeText(this,tr("تستخدم تلقائياً عند استيفاء الشروط","Applied by eligible upgrades"),Toast.LENGTH_SHORT).show()
        }
    }
    private fun showOriginalInventory(group:Int=-1){
        val inv=snapshot?.state?.optJSONObject("inventory")?:return
        originalWindow(R.layout.dialog_bag){d->
            originalText(d,R.id.tvDialogTitle,tr("الحقيبة","Inventory"))
            val body=originalScrollBody(d)
            body.addView(royalTabs(listOf(tr("الكل","All"))+(0..3).map{groupName(it)},group+1){showOriginalInventory(it-1)})
            val keys=inv.keys().asSequence().sorted().filter{inv.optInt(it)>0&&(group<0||itemGroup(it)==group)}.toList()
            if(keys.isEmpty())body.addView(storeLabel(tr("لا توجد أدوات مملوكة","No owned items")))
            for(k in keys){
                val card=originalCard(body,itemIcon(k),itemName(k),"× ${inv.optInt(k)}")
                if(k=="XP_BOOK")originalCommandButton(card,tr("استخدام كتاب واحد • +100 خبرة","Use one book • +100 XP")){useOriginalItem(k,group)}
                else originalButton(card,tr("استخدام","Use")){useOriginalItem(k,group)}
            }
            originalButton(body,tr("فتح المتجر","Open shop")){showOriginalStore(0)}
        }
    }
    private fun showOriginalVip(){
        val s=snapshot?:return;val v=s.derived.optJSONObject("vipStatus")?:return
        val inv=s.state.getJSONObject("inventory");val active=v.optBoolean("active")
        originalWindow(R.layout.dialog_vip){d->
            originalText(d,R.id.tvDialogTitle,"VIP ${v.optInt("level")} / 15")
            originalText(d,R.id.tvVipStatusDialog,if(active)tr("مفعّل","Active")else tr("غير مفعّل","Inactive"))
            val body=originalScrollBody(d);originalArt(body,R.drawable.btt_art_vip,115)
            val state=storeLabel(if(active)tr("مفعّل","Active")else tr("غير مفعّل","Inactive"),16f,true);body.addView(state)
            if(active)originalDeadline(d,state,JSONObject().put("endsAtMs",v.optLong("activeUntilMs"))){showOriginalVip()}
            val points=v.optLong("points")
            body.addView(storeLabel(tr("النقاط","Points")+" "+councilNumber(points)))
            if(!v.isNull("nextThreshold"))councilProgress(body,points-v.optLong("threshold"),v.optLong("nextThreshold")-v.optLong("threshold"))
            v.optJSONObject("benefits")?.let{b->for(k in b.keys())if(b.optInt(k)>0)body.addView(missionRewardChip(propertyArt(k),propertyName(k)+" +${b.optInt(k)}%"))}
            for(k in inv.keys().asSequence().filter{it.startsWith("VIP_")&&inv.optInt(it)>0}.sorted()){
                val c=originalCard(body,itemIcon(k),itemName(k),"× ${inv.optInt(k)}");originalButton(c,tr("تفعيل","Activate")){quote(action("VIP_ACTIVATE","item" to k),itemName(k)){showOriginalVip()}}
            }
            if(v.optBoolean("supplyAvailable"))originalCommandButton(body,tr("الإمدادات المجانية","Free supplies")){claimCityReward(action("CLAIM_SUPPLY"),s.revision,d){showOriginalVip()}}
            originalButton(body,tr("الحماية","Protection")){showProtection()}
            originalButton(body,tr("الخصائص","Properties")){showProperties()}
        }
    }
    private fun showOriginalStore(tab:Int=0){
        val prices=shopPrices
        val data=commerceCatalog
        val s=snapshot?:return
        if((prices==null||data==null)&&!catalogFailed)prefetchLiveCatalog()
        originalWindow(R.layout.dialog_store, retain=true){d->
            retainedRefresh={showOriginalStore(tab)}
            val scroller=d.findViewById<ScrollView>(R.id.storeScroll)!!
            val switching=storeCurrentTab!=tab
            if(switching && storeCurrentTab>=0)storeScrolls[storeCurrentTab]=scroller.scrollY
            val savedScroll=if(switching)storeScrolls[tab]?:0 else scroller.scrollY
            storeCurrentTab=tab
            originalText(d,R.id.tvDialogTitle,tr("المتجر الملكي","Royal shop"))
            val buttons=listOf(R.id.btnStoreBuild,R.id.btnStoreResources,R.id.btnStoreSkins,R.id.btnStoreWar)
            val sections=listOf(R.id.storeSectionBuild,R.id.storeSectionResources,R.id.storeSectionSkins,R.id.storeSectionWar)
            buttons.forEachIndexed{i,k->d.findViewById<View>(k)!!.apply{isSelected=i==tab;alpha=if(i==tab)1f else .7f;setOnClickListener{if(!busy||cityBackgroundSync)showOriginalStore(i)}}}
            sections.forEachIndexed{i,k->d.findViewById<LinearLayout>(k)!!.visibility=if(i==tab)View.VISIBLE else View.GONE}
            val body=d.findViewById<LinearLayout>(sections[tab])!!
            val gold=resourceName("gold")+" "+councilNumber(s.state.getJSONObject("resources").getLong("gold"))
            if((tab==0||tab==3)&&(prices==null||data==null)){
                val signature=if(catalogFailed)"catalog_retry" else "catalog_loading"
                if(body.tag!=signature){
                    body.tag=signature;body.removeAllViews()
                    body.addView(storeLabel(gold,15f,true))
                    body.addView(storeLabel(if(catalogFailed)tr("تعذر تحميل الكتالوج","Catalog unavailable")else tr("جارٍ تحميل الأسعار المعتمدة…","Loading confirmed prices…"),13f))
                    if(catalogFailed)originalCommandButton(body,tr("إعادة المحاولة","Retry")){
                        catalogFailed=false;prefetchLiveCatalog();showOriginalStore(tab)
                    }
                }else (body.getChildAt(0) as? TextView)?.let{if(it.text.toString()!=gold)it.text=gold}
                if(switching)scroller.post{scroller.scrollTo(0,savedScroll)}
                return@originalWindow
            }
            val signature=when(tab){
                2->originalSkins(s).joinToString("|"){it.toString()}
                1->"production"
                else->prices.toString()+"|"+(if(tab==3)data.toString() else "")
            }
            if(body.tag==signature && body.getChildAt(0) is TextView) {
                val label=body.getChildAt(0) as TextView
                if(label.text.toString()!=gold)label.text=gold
                if(switching)scroller.post{scroller.scrollTo(0,savedScroll)}
                return@originalWindow
            }
            body.tag=signature;body.removeAllViews()
            body.addView(storeLabel(gold,15f,true))
            if(tab==2){
                for(entry in originalSkins(s)){
                    val skin=CastleSkin.values().firstOrNull{it.name==entry.optString("id")}?:continue
                    val card=originalCard(body,skin.sprite,tr(skin.titleAr,skin.titleEn),if(entry.optBoolean("owned"))tr("مملوكة","Owned")else councilNumber(entry.optLong("price"))+" "+resourceName("gold"))
                    originalButton(card,tr("التفاصيل","Details")){showSkinDetail(skin,entry)}
                }
            }else if(tab==1){
                body.addView(storeLabel(tr("شراء الموارد والمكافآت الإعلانية غير متاح حالياً","Resource purchases and ad rewards currently unavailable")))
                originalButton(body,tr("الإنتاج والقوافل","Production & caravans")){showTrade()}
            }else{
                val confirmedPrices=requireNotNull(prices)
                for(k in confirmedPrices.keys().asSequence().sorted().filter{if(tab==0)itemGroup(it)==0||itemGroup(it)==3 else itemGroup(it)==1||itemGroup(it)==2}){
                    val card=originalCard(body,itemIcon(k),itemName(k),councilNumber(confirmedPrices.getLong(k))+" "+resourceName("gold"))
                    originalButton(card,tr("شراء","Buy")){quote(action("BUY_ITEM","item" to k,"amount" to 1),itemName(k)){showOriginalStore(tab)}}
                }
            }
            body.addView(storeLabel(tr("الدفع النقدي غير متاح حالياً","Cash payment currently unavailable")))
            originalButton(body,tr("الحقيبة","Inventory")){showInventory()}
            // Pack contents remain browseable; no simulated purchase is offered.
            if(tab==3)for(p in councilArray(requireNotNull(data),"products").filter{it.optString("category")=="packs"}){
                val card=originalCard(body,storeProductIcon(p),storeProductName(p),productContents(p));card.addView(storeLabel(tr("غير متاح للشراء النقدي","Cash purchase unavailable")))
            }
            scroller.post{scroller.scrollTo(0,savedScroll)}
        }
    }
    private fun originalSkins(s:StrategySnapshot):List<JSONObject>{
        val data=s.derived.optJSONArray("decorations")?:return emptyList()
        return (0 until data.length()).mapNotNull{data.optJSONObject(it)}
    }
    private fun showOriginalSkins(){
        val s=snapshot?:return
        originalWindow(R.layout.dialog_decorations){d->
            originalText(d,R.id.tvDialogTitle,tr("زينات القلعة","Castle skins"))
            val body=d.findViewById<LinearLayout>(R.id.castleSkinGrid)!!;body.removeAllViews()
            for(entry in originalSkins(s)){
                val skin=CastleSkin.values().firstOrNull{it.name==entry.optString("id")}?:continue
                val owned=entry.optBoolean("owned")
                val card=originalCard(body,skin.sprite,tr(skin.titleAr,skin.titleEn),when{
                    entry.optBoolean("active")->tr("مجهزة","Equipped")
                    owned->tr("مملوكة","Owned")+" • Lv "+entry.optInt("level")
                    else->entry.optLong("price").let{councilNumber(it)+" "+resourceName("gold")}
                })
                originalButton(card,tr("التفاصيل والإتقان","Details & mastery")){showSkinDetail(skin,entry)}
                if(!owned&&entry.optBoolean("canBuy"))originalButton(card,tr("شراء وتجهيز","Buy & equip")){quote(action("BUY_SKIN","skin" to skin.name),tr(skin.titleAr,skin.titleEn)){showOriginalSkins()}}
                if(owned&&!entry.optBoolean("active"))originalButton(card,tr("تجهيز","Equip")){quote(action("EQUIP_SKIN","skin" to skin.name),tr(skin.titleAr,skin.titleEn)){showOriginalSkins()}}
            }
        }
    }
    private fun showOriginalProfile(){
        val s=snapshot?:return;val p=s.derived.getJSONObject("commanderProgress");val c=s.derived.getJSONObject("components")
        originalWindow(R.layout.dialog_player_profile){d->
            originalText(d,R.id.tvProfileName,liveProfile?.optString("displayName")?.takeIf{it.isNotBlank()}?:tr("الملف الشخصي","Player profile"))
            liveProfile?.let{LiveProfileArt.bind(d.findViewById<ImageView>(R.id.imgProfileAvatar)!!,it)}
            originalText(d,R.id.tvProfileLevel,tr("المستوى","Level")+" ${p.getInt("level")}")
            originalText(d,R.id.tvProfileEXP,councilNumber(p.getLong("xp"))+" / " + (if (p.isNull("required")) "MAX" else councilNumber(p.getLong("required"))))
            d.findViewById<ProgressBar>(R.id.pbProfileEXP)?.apply{max=100;progress=p.getInt("percent").coerceIn(0,100)}
            originalText(d,R.id.tvProfilePower,councilNumber(s.derived.getLong("power")))
            listOf("buildings" to R.id.tvProfileBuildingPower,"troops" to R.id.tvProfileTroopsPower,"heroes" to R.id.tvProfileHeroesPower,"equipment" to R.id.tvProfileWeaponsPower).forEach{(key,res)->originalText(d,res,councilNumber(c.getLong(key)))}
            fun edit(){if(!busy){d.dismiss();profileDirty=true;profileScreenOpen=true;startActivity(android.content.Intent(this,LiveProfileActivity::class.java))}}
            listOf(R.id.btnChangeName,R.id.btnChangePic).forEach{id->d.findViewById<View>(id)!!.setOnClickListener{edit()}}
            val scroll=firstOriginalScroll(requireNotNull(d.window).decorView)
            val body=scroll?.getChildAt(0) as? LinearLayout
            if(body!=null){originalButton(body,tr("مهارات القائد","Commander skills")){showResearchBranch(true)};originalButton(body,tr("الأبحاث","Research")){showResearch()};originalButton(body,tr("خصائص المملكة","Kingdom properties")){showProperties()};originalButton(body,tr("مصادر القوة","Power breakdown")){showPowerBreakdown()}}
        }
    }
    private fun showOriginalMissions(weekly:Boolean,category:Int){
        val s=snapshot?:return
        originalWindow(R.layout.dialog_quests){d->
            originalText(d,R.id.tvDialogTitle,tr("المهام الملكية","Royal missions"))
            originalText(d,R.id.tvQuestsInfo,if(weekly)tr("المهام الأسبوعية","Weekly missions")else tr("الأهداف الدائمة","Permanent goals"))
            val body=d.findViewById<LinearLayout>(R.id.layoutQuestsContainer)!!;body.removeAllViews()
            body.addView(royalTabs(listOf(tr("الدائمة","Permanent"),tr("الأسبوعية","Weekly"),tr("اليومية","Daily")),if(weekly)1 else 0){if(it==2)showDailyMissions()else showOriginalMissions(it==1,0)})
            body.addView(missionBoard(weekly,category),LinearLayout.LayoutParams(-1,-2))
            originalButton(body,tr("المكافآت الملكية","Royal rewards")){showProgressHub()}
            if(!weekly && s.derived.optJSONObject("vipStatus")?.optBoolean("supplyAvailable")==true)
                originalCommandButton(body,tr("الإمدادات المجانية","Free supplies")){claimCityReward(action("CLAIM_SUPPLY"),s.revision,d){showOriginalMissions(false,category)}}
        }
    }

    // Production city: the research tree, commander, troop ledger and order controls
    // all render the authenticated snapshot. Only a server quote can authorize an action.
    private fun originalActionButton(parent:LinearLayout,label:String):TextView =
        storeLabel(label,14f,true).apply {
            minHeight=dp(48)
            background=royalTileBackground(true)
            parent.addView(this,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(6)})
        }

    private fun originalLevels(parent:LinearLayout,level:Int,maximum:Int,enabled:Boolean,onNext:()->Unit) {
        for(start in 1..maximum step 5) {
            val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            for(n in start..minOf(start+4,maximum)) {
                val next=n==level+1
                val cell=storeLabel(if(n<=level) "$n ✓" else if(next) "$n +" else n.toString(),13f,next||n<=level)
                cell.background=royalTileBackground(next&&enabled)
                cell.minHeight=dp(42)
                cell.alpha=if(n<=level||next) 1f else 0.62f
                cell.contentDescription=tr("المستوى","Level")+" $n • "+when {
                    n<=level -> tr("مكتمل","Completed")
                    next&&enabled -> tr("التالي","Next")
                    else -> tr("مغلق","Locked")
                }
                if(next&&enabled) cell.safeClick { if(!busy&&!stale&&!cityRequestPending) onNext() }
                row.addView(cell,LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(2),dp(2),dp(2),dp(2))})
            }
            parent.addView(row)
        }
    }

    private fun showOriginalResearch(tab:Int=0,branch:String="ECONOMY",selected:String="") {
        val snap=snapshot?:return
        val state=snap.state
        val derived=snap.derived
        val commander=state.getJSONObject("commander")
        val research=state.getJSONObject("research")
        val skills=commander.getJSONObject("skills")
        val branches=listOf("ECONOMY","CONSTRUCTION","TRAINING")
        val active=jobs().firstOrNull{it.optString("kind") in setOf("RESEARCH","ACADEMY")}
        val reopen={showOriginalResearch(tab,branch,selected)}
        originalWindow(R.layout.dialog_royal_research){d->
            originalText(d,R.id.tvDialogTitle,tr("الأبحاث والقائد","Research & commander"))
            val tabs=requireNotNull(d.findViewById<LinearLayout>(R.id.royalResearchTabs))
            tabs.addView(royalTabs(listOf(tr("الأبحاث","Research"),tr("الأكاديمية","Academy"),tr("القائد","Commander"),tr("الخصائص","Properties")),tab){showOriginalResearch(it)})
            val summary=requireNotNull(d.findViewById<LinearLayout>(R.id.royalResearchSummary))
            val body=requireNotNull(d.findViewById<LinearLayout>(R.id.royalResearchBody))
            if(tab==2) {
                val progress=derived.getJSONObject("commanderProgress")
                summary.addView(storeLabel(tr("مستوى القائد","Commander level")+" "+progress.getInt("level")+"   •   "+tr("النقاط المتاحة","Available points")+" "+commander.getInt("points"),15f,true))
                councilProgress(summary,progress.getLong("percent"),100L)
                summary.addView(storeLabel(tr("الخبرة","Experience")+" "+councilNumber(progress.getLong("xp"))+" / "+(if(progress.isNull("required")) "MAX" else councilNumber(progress.getLong("required")))))
                val books=state.getJSONObject("inventory").optInt("XP_BOOK")
                if(books>0&&progress.getInt("level")<100) originalCommandButton(summary,tr("استخدام كتاب واحد • +100 خبرة","Use one book • +100 XP")+"  (${books})"){
                    sendCharacter(action("XP_BOOK"),snap,d){showOriginalResearch(tab,branch,selected)}
                }
            } else if(tab!=3) {
                if(active!=null) {
                    summary.addView(storeLabel(operationTarget(active.getString("kind"),active.getString("target")),15f,true))
                    val timerLabel=storeLabel("",16f,true)
                    summary.addView(timerLabel)
                    originalDeadline(d,timerLabel,active,reopen)
                    originalButton(summary,tr("إدارة البحث الجاري","Manage active research")){showOriginalSpeedups(active.getString("id"),back=reopen)}
                } else summary.addView(storeLabel(tr("طابور الأبحاث متاح","Research queue available"),14f,true))
            } else {
                summary.addView(storeLabel(tr("قوة المملكة","Kingdom power")+" "+councilNumber(derived.getLong("power")),16f,true))
            }
            when(tab) {
                0,2 -> {
                    val values=if(tab==2) skills else research
                    val strip=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
                    for(b in branches) {
                        val tile=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;background=royalTileBackground(b==branch);setPadding(dp(3),dp(4),dp(3),dp(4))}
                        originalArt(tile,branchArt(b),58)
                        tile.addView(storeLabel(branchName(b),13f,true))
                        tile.addView(storeLabel("${values.getInt(b)} / 20",13f))
                        strip.addView(tile,LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=dp(3)})
                        tile.safeClick { if(!busy&&!stale&&!cityRequestPending) showOriginalResearch(tab,b) }
                    }
                    body.addView(strip)
                    val level=values.getInt(branch)
                    val castle=state.getJSONObject("buildings").getInt("CASTLE")
                    val eligible=level<20 && (if(tab==2) commander.getInt("points")>0 else active==null && castle>=level+1)
                    val card=originalCard(body,branchArt(branch),branchName(branch),tr("المستوى","Level")+" $level / 20")
                    originalLevels(card,level,20,eligible){showOriginalResearch(tab,branch,branch)}
                    if(level==20) card.addView(storeLabel(tr("اكتمل المسار","Path completed"),14f,true))
                    else if(tab==2) card.addView(storeLabel(tr("النقطة المطلوبة: 1","Required point: 1")))
                    else card.addView(storeLabel(tr("مستوى القلعة المطلوب","Required castle level")+" ${level+1} • "+tr("تُفعّل الخصائص عند اكتمال البحث","Bonuses activate after research completes")))
                    if(eligible&&tab==0){
                        val cost=storeLabel("",13f,true);card.addView(cost)
                        val duration=storeLabel("",13f,true);card.addView(duration)
                        val confirm=originalActionButton(card,tr("بدء البحث","Start research"))
                        val bonus=cityBonus(snap,"RESEARCH")
                        bindCityWork(d,snap,confirm,card,cost,duration,
                            snap.state.optString("ruleset")==CityWorkMath.RULESET&&bonus in 0..100,
                            {action("RESEARCH","branch" to branch)},
                            {CityWorkMath.research(level,bonus)},
                            {showOriginalResearch(tab,branch,selected)})
                    } else if(eligible&&tab==2) {
                        val totals=derived.optJSONObject("modifiers")?.optJSONObject("totals")
                        val affected=when(branch){"ECONOMY"->listOf("WHEAT","IRON","GOLD");"CONSTRUCTION"->listOf("BUILD");else->listOf("TRAIN")}
                        val known=totals!=null&&affected.all{EquipmentDisplayMath.skillIncrease(totals.optInt(it,-1))!=null}
                        if(known&&totals!=null)for(key in affected){
                            dossierLine(card,propertyArt(key),propertyName(key),"+${totals.optInt(key)}% → +${EquipmentDisplayMath.skillIncrease(totals.optInt(key))}%")
                        }
                        originalCommandButton(card,tr("اعتماد المهارة • نقطة واحدة","Learn skill • 1 point")){
                            sendCharacter(action("COMMANDER_SKILL","branch" to branch),snap,d,known){showOriginalResearch(2,branch)}
                        }
                    } else if(level<20) card.addView(storeLabel(if(tab==2) tr("لا توجد نقاط متاحة","No available points") else if(active!=null) tr("أكمل البحث الجاري أولاً","Finish the active research first") else tr("طوّر القلعة أولاً","Upgrade the castle first")))
                }
                1 -> {
                    for(study in councilArray(derived,"academy")) {
                        val id=study.getString("id")
                        val level=study.getInt("level")
                        val next=study.optJSONObject("next")
                        val card=originalCard(body,propertyArt(study.getString("property")),studyName(id),studyProperty(study.getString("property"))+" +${study.getInt("bonus")}%")
                        val eligible=study.getBoolean("eligible")&&active==null&&next!=null
                        originalLevels(card,level,5,eligible){showOriginalResearch(1,selected=id)}
                        if(next!=null) {
                            card.addView(storeLabel(tr("القلعة","Castle")+" ${next.getInt("castle")}   •   "+branchName(next.getString("branch"))+" ${next.getInt("basicLevel")}"))
                            val cost=storeLabel(councilResources(next.optJSONObject("resources")),13f,true);card.addView(cost)
                            val duration=storeLabel(tr("المدة الأساسية","Base duration")+" "+timer(next.getLong("durationMs")),13f,true);card.addView(duration)
                            if(eligible) {
                                val confirm=originalActionButton(card,tr("بدء البحث","Start research"))
                                val bonus=cityBonus(snap,"RESEARCH")
                                val price=cityWallet(next.optJSONObject("resources"))
                                bindCityWork(d,snap,confirm,card,cost,duration,
                                    snap.state.optString("ruleset")==CityWorkMath.RULESET&&bonus in 0..100&&price!=null,
                                    {action("STUDY_ACADEMY","study" to id)},
                                    {price?.let{CityWorkMath.timed(it,next.getLong("durationMs"),bonus)}},
                                    {showOriginalResearch(1,selected=id)})
                            } else card.addView(storeLabel(if(active!=null) tr("طابور الأبحاث مشغول","Research queue occupied") else tr("متطلبات غير مكتملة","Requirements not met")))
                        }
                    }
                }
                3 -> {
                    val modifiers=derived.getJSONObject("modifiers")
                    val totals=modifiers.getJSONObject("totals")
                    val sources=councilArray(modifiers,"sources")
                    for(k in listOf("WHEAT","IRON","GOLD","BUILD","TRAIN","HEAL","RESEARCH","CAMP","INFANTRY","CAVALRY","ARCHER")) {
                        val parts=sources.filter{it.optString("property")==k}
                        val card=originalCard(body,propertyArt(k),propertyName(k),"+${totals.optInt(k)}%")
                        if(selected==k) {
                            for(src in parts) card.addView(storeLabel(modifierSource(src.getString("source"))+" +${src.getInt("value")}%"))
                            card.addView(storeLabel(tr("قبل الحد","Before cap")+" +${parts.sumOf{it.getInt("value")}}%"))
                        } else originalButton(card,tr("المصادر","Sources")){showOriginalResearch(3,selected=k)}
                    }
                    originalButton(body,tr("مصادر القوة","Power breakdown")){showPowerBreakdown()}
                    originalButton(body,tr("الألقاب الملكية","Royal titles")){showTitles()}
                }
            }
            if(tab!=3) {
                originalButton(body,tr("خطة تطوير المدينة","City development plan")){showDevelopmentPlan()}
                originalButton(body,tr("ديوان العمران","Civic works")){showHeritage()}
            }
        }
    }

    private fun showOriginalCamp(tab:Int=0,selected:String="") {
        val snap=snapshot?:return
        val military=snap.derived.optJSONObject("military")?:return
        val camp=military.getJSONObject("camp")
        val totals=military.getJSONObject("totals")
        val tiers=councilArray(military,"tiers")
        val types=listOf("INFANTRY","CAVALRY","ARCHER")+(if(tiers.any{it.optString("troop")=="SIEGE"}) listOf("SIEGE") else emptyList())
        val fields=listOf("available" to tr("جاهزون","Ready"),"wounded" to tr("جرحى","Wounded"),"away" to tr("خارج المدينة","Away"),"stationed" to tr("حامية","Garrison"),"training" to tr("تدريب","Training"),"healing" to tr("علاج","Healing"),"promoting" to tr("ترقية","Promoting"))
        val reopen={showOriginalCamp(tab)}
        originalWindow(R.layout.dialog_royal_camp){d->
            originalText(d,R.id.tvDialogTitle,tr("المعسكر","Camp"))
            val status=requireNotNull(d.findViewById<LinearLayout>(R.id.royalCampStatus))
            val level=snap.state.getJSONObject("buildings").getInt("ROYAL_CAMP")
            status.addView(storeLabel(tr("المستوى","Level")+" $level   •   "+tr("السعة","Capacity")+" "+councilNumber(camp.getLong("capacity")),15f,true))
            councilProgress(status,camp.getLong("occupied")+camp.getLong("reserved"),camp.getLong("capacity"))
            status.addView(storeLabel(tr("مشغول","Occupied")+" "+councilNumber(camp.getLong("occupied"))+" • "+tr("محجوز","Reserved")+" "+councilNumber(camp.getLong("reserved"))+" • "+tr("متاح","Free")+" "+councilNumber(camp.getLong("free")),12f))
            if(military.optLong("overCapacity")>0) status.addView(storeLabel(tr("السعة متجاوزة","Over capacity")+" "+councilNumber(military.getLong("overCapacity"))))
            val tabs=requireNotNull(d.findViewById<LinearLayout>(R.id.royalCampTabs))
            tabs.addView(royalTabs(listOf(tr("الملخص","Overview"))+types.map{troopName(it)},tab){showOriginalCamp(it)})
            val body=requireNotNull(d.findViewById<LinearLayout>(R.id.royalCampBody))
            if(tab==0) {
                val overview=originalCard(body,R.drawable.btt_art_camp,tr("سجل الجيش","Army ledger"),tr("القوات حسب حالتها الفعلية","Troops by current status"))
                fields.forEach{(k,label)->overview.addView(storeLabel(label+"   "+councilNumber(totals.getLong(k)),15f,true))}
                for((i,t) in types.withIndex()) {
                    val rows=tiers.filter{it.getString("troop")==t}
                    val ready=rows.sumOf{it.getJSONObject("counts").getLong("available")}
                    val c=originalCard(body,propertyArt(t),troopName(t),tr("جاهزون","Ready")+" "+councilNumber(ready))
                    originalButton(c,tr("عرض الدرجات","View tiers")){showOriginalCamp(i+1)}
                }
                originalButton(body,tr("تطوير المعسكر","Upgrade camp")){showOriginalBuilding("ROYAL_CAMP",reopen)}
                originalButton(body,tr("خطة الجاهزية العسكرية","Army readiness plan")){showModernization()}
                originalButton(body,tr("طوابير العمل والتسريعات","Work queues & speedups")){showWorkDesk()}
                originalButton(body,tr("العمليات الجارية","Active operations")){showCityAgenda(2)}
                if(cityRoute!=null) {
                    originalButton(body,tr("قيادة الفيالق","Corps command")){openShared(PreviewCityRoute.Section.ARMY)}
                    originalButton(body,tr("إدارة القوات","Personnel management")){openShared(PreviewCityRoute.Section.PERSONNEL)}
                    originalButton(body,tr("التقارير الميدانية","Field reports")){openShared(PreviewCityRoute.Section.COMMAND_REPORTS)}
                }
            } else {
                val type=types.getOrNull(tab-1)?:return@originalWindow
                val rows=tiers.filter{it.getString("troop")==type}
                val highest=rows.filter{it.getBoolean("unlocked")}.maxOfOrNull{it.getInt("tier")}?:0
                val building=when(type){"INFANTRY"->"BARRACKS_1";"CAVALRY"->"BARRACKS_2";"ARCHER"->"ARCHERY_RANGE";else->""}
                plots.firstOrNull{it.key==building}?.let{plot->originalButton(body,tr("التدريب في الثكنة","Train in barracks")){showOriginalTraining(plot)}}
                originalButton(body,tr("المستشفى","Hospital")){showOriginalHospital()}
                for(r in rows) {
                    val tier=r.getInt("tier")
                    val key=r.getString("key")
                    val counts=r.getJSONObject("counts")
                    val stats=r.getJSONObject("stats")
                    val card=originalCard(body,propertyArt(type),troopName(type)+" T"+tier,if(r.getBoolean("unlocked")) tr("متاح","Unlocked") else tierRequirement(r))
                    card.addView(storeLabel(tr("الهجوم","Attack")+" "+stats.optLong("attack")+" • "+tr("الدفاع","Defense")+" "+stats.optLong("defense")+" • "+tr("الحيوية","Health")+" "+stats.optLong("health")))
                    card.addView(storeLabel(tr("القوة","Power")+" "+stats.optLong("power")+" • "+tr("السرعة","Speed")+" "+stats.optLong("speed")+" • "+tr("الحمولة","Load")+" "+stats.optLong("load")))
                    for((k,label) in fields) if(counts.getLong(k)>0 || k=="available" || k=="wounded") card.addView(storeLabel(label+" "+councilNumber(counts.getLong(k))))
                    val promotion=councilArray(r,"promotions").firstOrNull{it.getInt("toTier")==highest}
                    val max=promotion?.optInt("max")?:0
                    if(max>0) {
                        if(selected!=key) originalButton(card,tr("ترقية إلى","Promote to")+" T"+highest){showOriginalCamp(tab,key)}
                        else {
                            originalReveal(card)
                            var change:()->Unit={}
                            val qty=originalQuantity(card,{max}){change()}
                            card.addView(storeLabel(tr("الحد المتاح","Available maximum")+" "+max))
                            val confirm=originalActionButton(card,tr("ترقية إلى","Promote to")+" T"+highest)
                            change=originalQuote(d,confirm,card,{
                                qty.text.toString().toIntOrNull()?.takeIf{it in 1..max}?.let{n->action("PROMOTE","troop" to type,"tier" to tier,"toTier" to highest,"amount" to n)}
                            },{},reopen,showBalances=true)
                        }
                    }
                }
            }
        }
    }


    private fun originalReveal(card:View) {
        card.post {
            val rect=android.graphics.Rect(0,0,card.width,minOf(card.height,dp(320)))
            card.requestRectangleOnScreen(rect,false)
        }
    }

    private fun showOriginalDaily() {
        val snap=snapshot?:return
        val daily=snap.derived.optJSONObject("daily")?:return
        originalWindow(R.layout.dialog_quests){d->
            originalText(d,R.id.tvDialogTitle,tr("المهام الملكية","Royal missions"))
            originalText(d,R.id.tvQuestsInfo,tr("المهام اليومية","Daily missions")+" • "+tr("المكافآت المتاحة","Rewards available")+" "+daily.optInt("available"))
            val body=requireNotNull(d.findViewById<LinearLayout>(R.id.layoutQuestsContainer))
            body.removeAllViews()
            body.addView(royalTabs(listOf(tr("الدائمة","Permanent"),tr("الأسبوعية","Weekly"),tr("اليومية","Daily")),2){showOriginalMissions(it==1,0)})
            val reset=storeLabel("",14f,true)
            body.addView(reset)
            val end=daily.optLong("endsAtMs")
            if(end>0) {
                val format:(Long)->String={tr("التجديد بعد","Resets in")+" "+timer(it)}
                reset.text=format(snap.remainingMs(end))
                liveWindow=LiveWindow(d,reset,end,{showOriginalDaily()},format)
            }
            for(task in councilArray(daily,"tasks")) {
                val id=task.getString("id")
                val available=task.optInt("available")
                val card=originalCard(body,missionIcon(id),missionTitle(id),"${task.getLong("progress")} / ${task.getLong("target")}")
                councilProgress(card,task.getLong("progress"),task.getLong("target"))
                card.addView(rewardPanel(task.getJSONObject("reward")))
                if(available>0) originalCommandButton(card,tr("استلام المكافأة","Claim reward")+" • "+available){
                    claimCityReward(action("CLAIM_DAILY","task" to id,"claimNumber" to task.getLong("claimNumber")),snap.revision,d){showOriginalDaily()}
                } else if(task.getLong("progress")<task.getLong("target")) originalButton(card,tr("الانتقال إلى المهمة","Go to task")){goToMission(id)}
                else card.addView(storeLabel(tr("مستلمة","Claimed")))
            }
            originalButton(body,tr("المكافآت الملكية","Royal rewards")){showProgressHub()}
            originalButton(body,tr("الأحداث","Events")){showEvents()}
        }
    }

    private fun showOriginalHeroEquipment(hero:Int,selected:Int=-1) {
        val snap=snapshot?:return
        val weapons=snap.derived.getJSONObject("weaponDossiers")
        val heroes=snap.derived.getJSONObject("heroDossiers")
        val target=heroes.optJSONObject(hero.toString())?:return
        val actual=target.optJSONObject("stats")
        val current=actual?.optInt("weaponId",-1)?:-1
        val reopen={showOriginalHeroEquipment(hero,selected)}
        fun rating(id:Int):Int?=if(id==0)0 else gearRating(weapons.optJSONObject(id.toString()))
        fun stats(obj:JSONObject?):CharacterCombatStats?=obj?.let{CharacterCombatStats(it.optLong("health",-1),it.optLong("attack",-1),it.optLong("defense",-1))}
        originalWindow(R.layout.dialog_weapons){d->
            originalText(d,R.id.tvDialogTitle,heroName(hero))
            originalText(d,R.id.tvWeaponsInfo,tr("معدات البطل","Hero equipment"))
            val body=requireNotNull(d.findViewById<LinearLayout>(R.id.layoutWeaponsContainer))
            body.removeAllViews()
            body.addView(storeLabel(tr("التجهيز الحالي","Current gear")+" • "+weaponName(current),15f,true))
            if(!target.optBoolean("unlocked")||target.optBoolean("away"))body.addView(storeLabel(tr("لا يمكن تعديل معدات البطل أثناء مهمة أو قبل تجنيده","Cannot change equipment while the hero is away or locked"),14f,true))
            for(id in 0..4){
                val weapon=weapons.optJSONObject(id.toString())
                if(id==0&&current==0)continue
                if(id>0&&weapon?.optBoolean("owned")!=true)continue
                val owner=weapon?.optInt("assignedHero")?:0
                val name=if(id==0)tr("نزع التجهيز","Unequip")else weaponName(id)
                val detail=when{
                    id==0->tr("إعادة المعدة إلى المخزون","Return equipment to inventory")
                    owner==hero->tr("مجهزة لهذا البطل","Equipped by this hero")
                    owner>0->tr("مجهزة لدى","Equipped by")+" "+heroName(owner)
                    else->tr("متاحة","Available")
                }
                val card=originalCard(body,if(id==0)R.drawable.btt_art_equipment else weaponArts[id-1],name,detail)
                if(id>0)card.addView(storeLabel("Lv "+weapon?.optInt("level")+" • "+tr("صقل","Refine")+" "+weapon?.optInt("refine")))
                if(id==current)continue
                val source=if(owner>0)heroes.optJSONObject(owner.toString())else null
                val eligible=target.optBoolean("unlocked")&&!target.optBoolean("away")&&(owner==0||source!=null&&!source.optBoolean("away"))
                if(!eligible){
                    card.addView(storeLabel(tr("المعدة أو البطل مرتبط بمهمة","Equipment or hero committed to a mission")))
                    continue
                }
                if(selected==id){
                    originalReveal(card)
                    val old=rating(current);val next=rating(id)
                    val before=stats(actual)
                    val after=if(before!=null&&old!=null&&next!=null)EquipmentDisplayMath.afterAssignment(before,old,next)else null
                    val sourceBefore=stats(source?.optJSONObject("stats"))
                    val sourceAfter=if(sourceBefore!=null&&next!=null&&source?.optJSONObject("stats")?.optInt("weaponId")==id)EquipmentDisplayMath.afterAssignment(sourceBefore,next,0)else null
                    val known=CharacterCommandPolicy.direct(snap.state.optString("ruleset"),"ASSIGN_WEAPON",before!=null&&after!=null&&(owner==0||sourceAfter!=null))
                    if(known&&before!=null&&after!=null){
                        dossierLine(card,R.drawable.btt_art_weapons,tr("الهجوم","Attack"),"${before.attack} → ${after.attack}")
                        dossierLine(card,R.drawable.btt_art_shield,tr("الدفاع","Defense"),"${before.defense} → ${after.defense}")
                        dossierLine(card,R.drawable.btt_art_hospital,tr("الحيوية","Health"),"${before.health} → ${after.health}")
                        if(source!=null&&sourceBefore!=null&&sourceAfter!=null){
                            card.addView(storeLabel(tr("ستُنزع المعدة من","Equipment will be removed from")+" "+heroName(owner),14f,true))
                            card.addView(storeLabel(tr("الهجوم","Attack")+" ${sourceBefore.attack} → ${sourceAfter.attack}   •   "+tr("الدفاع","Defense")+" ${sourceBefore.defense} → ${sourceAfter.defense}"))
                            card.addView(storeLabel(tr("الحيوية","Health")+" ${sourceBefore.health} → ${sourceAfter.health}"))
                        }
                        originalCommandButton(card,if(owner>0)tr("تأكيد النقل","Confirm transfer")else if(id==0)tr("نزع التجهيز","Unequip")else tr("تجهيز","Equip")){
                            sendCharacter(action("ASSIGN_WEAPON","hero" to hero,"weapon" to id),snap,d,true){showOriginalHeroEquipment(hero)}
                        }
                    }else{
                        val confirm=originalActionButton(card,if(owner>0)tr("تأكيد النقل","Confirm transfer")else tr("تأكيد التجهيز","Confirm equipment"))
                        originalQuote(d,confirm,card,{action("ASSIGN_WEAPON","hero" to hero,"weapon" to id)},{},reopen,showBalances=true)
                    }
                }else originalButton(card,if(owner>0)tr("عرض النقل","Review transfer")else tr("عرض التجهيز","Review equipment")){showOriginalHeroEquipment(hero,id)}
            }
            if(cityRoute!=null)originalButton(body,tr("توزيع المعدات","Edit all assignments")){openShared(PreviewCityRoute.Section.EQUIPMENT)}
            originalButton(body,tr("عودة للبطل","Back to hero")){showOriginalHeroes(hero,2)}
        }
    }

    private fun showOriginalSpeedups(jobId:String,selectedItem:String?=null,back:(()->Unit)?=null) {
        val snap=snapshot?:return
        val job=jobs().firstOrNull{it.optString("id")==jobId}
        val done=back?:{showOperations()}
        if(job==null || snap.remainingMs(job.optLong("endsAtMs"))<=0) { done();return }
        val reopen={showOriginalSpeedups(jobId,selectedItem=selectedItem,back=done)}
        val options=availableSpeedups(job).filter { selectedItem==null || it.optString("item")==selectedItem }
        val row=snap.derived.optJSONObject("workOrders")?.let{councilArray(it,"rows").firstOrNull{r->r.optString("id")==jobId}}
        originalWindow(R.layout.dialog_speedup){d->
            originalText(d,R.id.tvDialogTitle,tr("تسريع العملية","Speed up order"))
            val label=originalText(d,R.id.tvRemainingTime,"")
            originalDeadline(d,label,job,reopen)
            val body=originalScrollBody(d)
            body.addView(storeLabel(operationTarget(job.getString("kind"),job.getString("target")),16f,true))
            if(options.isEmpty()) body.addView(storeLabel(tr("لا توجد تسريعات مملوكة متوافقة","No compatible owned speedups")))
            for(option in options) {
                val item=option.getString("item")
                val card=originalCard(body,itemIcon(item),itemName(item),"× "+councilNumber(option.getLong("count")))
                val duration=option.optLong("durationMs",option.optLong("effectiveMs"))
                val projected=storeLabel("",13f,true)
                card.addView(projected)
                val use=originalActionButton(card,tr("استخدام واحد","Use one"))
                fun drawTime(){
                    val left=snap.remainingMs(job.getLong("endsAtMs"))
                    val waste=(duration-left).coerceAtLeast(0L)
                    projected.text=timer(left)+" → "+timer((left-duration).coerceAtLeast(0L))+
                        if(waste>0L)" • "+tr("فائض","Excess")+" "+timer(waste) else ""
                    use.isEnabled=left>0 && duration>0L
                    if(left>0L && activeDialog===d && foreground)projected.postDelayed({drawTime()},1000L)
                }
                drawTime()
                use.safeClick{
                    if(snap.remainingMs(job.getLong("endsAtMs"))>0)
                        sendCity(action("SPEEDUP","jobId" to jobId,"item" to item),snap.revision,d,reopen)
                }
            }
            row?.optJSONObject("refundable")?.let{refund->
                val card=originalCard(body,R.drawable.btt_art_operations,tr("إلغاء العملية","Cancel order"),councilResources(refund))
                originalButton(card,tr("معاينة الإلغاء","Preview cancellation")){quote(action("CANCEL_JOB","jobId" to jobId),tr("إلغاء العملية","Cancel order"),done)}
            }
            originalButton(body,tr("إدارة التسريعات المتعددة","Multiple speedups")){showWorkDesk()}
            originalButton(body,tr("عودة","Back"),done)
        }
    }

    // Native production ledgers reuse approved art, the royal visual language, the
    // authenticated revision and the same quote/receipt gate as the city windows.
    private fun originalLedgerWindow(title:String,art:Int,tabs:View?=null,back:(()->Unit)?=null,
                                     bind:(GameDialog,LinearLayout,LinearLayout)->Unit) {
        originalWindow(R.layout.dialog_royal_ledger){d->
            originalText(d,R.id.tvDialogTitle,title)
            requireNotNull(d.findViewById<ImageView>(R.id.royalLedgerArt)).setImageResource(art)
            val previous=requireNotNull(d.findViewById<View>(R.id.royalLedgerBack))
            previous.contentDescription=tr("رجوع","Back")
            previous.visibility=if(back==null) View.GONE else View.VISIBLE
            if(back!=null)previous.safeClick{if(!busy&&!stale&&!cityRequestPending){d.dismiss();back()}}
            val tabRail=requireNotNull(d.findViewById<LinearLayout>(R.id.royalLedgerTabs))
            if(tabs!=null){tabRail.visibility=View.VISIBLE;tabRail.addView(tabs)}
            val status=requireNotNull(d.findViewById<LinearLayout>(R.id.royalLedgerStatus))
            val body=requireNotNull(d.findViewById<LinearLayout>(R.id.royalLedgerBody))
            bind(d,status,body)
            status.visibility=if(status.childCount>0) View.VISIBLE else View.GONE
        }
    }

    private fun originalLedger(title:String,art:Int,panel:View,tabs:View?=null,back:(()->Unit)?=null,
                               summary:String="",deadline:Long=0L,reopen:(()->Unit)?=null,
                               formatter:((Long)->String)?=null) {
        originalLedgerWindow(title,art,tabs,back){d,status,body->
            if(summary.isNotBlank())status.addView(storeLabel(summary,14f,true))
            if(deadline>0L&&reopen!=null) {
                val fmt=formatter?:{left:Long->tr("المتبقي","Remaining")+" "+timer(left)}
                val clock=storeLabel(fmt(snapshot?.remainingMs(deadline)?:0L),15f,true)
                status.addView(clock)
                liveWindow=LiveWindow(d,clock,deadline,reopen,fmt)
            }
            body.addView(panel,LinearLayout.LayoutParams(-1,-2))
        }
    }

    private fun royalLedgerTiles(parent:LinearLayout,entries:List<Pair<String,()->Unit>>,arts:List<Int>) {
        for(start in entries.indices step 2) {
            val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            for(i in start until minOf(start+2,entries.size)) {
                val (label,run)=entries[i]
                val tile=LinearLayout(this).apply {
                    orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
                    background=royalTileBackground(true);setPadding(dp(5),dp(8),dp(5),dp(8))
                    isFocusable=true;contentDescription=label
                }
                originalArt(tile,arts.getOrElse(i){R.drawable.btt_art_governance},78)
                tile.addView(storeLabel(label,14f,true).apply{minHeight=dp(48)})
                tile.safeClick{if(!busy&&!stale&&!cityRequestPending){activeDialog?.dismiss();run()}}
                row.addView(tile,LinearLayout.LayoutParams(0,-1,1f).apply{setMargins(dp(3),dp(3),dp(3),dp(4))})
            }
            if(start+1==entries.size)row.addView(View(this),LinearLayout.LayoutParams(0,1,1f))
            parent.addView(row,LinearLayout.LayoutParams(-1,-2))
        }
    }

    private fun showOriginalRewardTreasury(selected:Int) {
        val snap=snapshot?:return
        val court=snap.derived.optJSONObject("courtRewards")?:return
        val all=councilArray(court,"entries")
        val groups=when(selected){1->setOf("DAILY","GOAL","WEEKLY","CAMPAIGN","CHARTER","SEASON","OCCASION");2->setOf("TRADE","LETTER","BANNER","PROVINCE");3->setOf("CASTLE","CHAPTER");else->emptySet<String>()}
        val visible=if(selected==0)all else all.filter{it.optString("group") in groups}
        val draft=RewardClaimDraft(visible.map{it.getString("id") to it.getLong("available")})
        val tabs=listOf(tr("الكل","All"),tr("المهام","Missions"),tr("العالم","World"),tr("القصر","Palace"))
        val reopen={showOriginalRewardTreasury(selected)}
        originalLedgerWindow(tr("خزانة الاستحقاقات","Reward treasury"),R.drawable.btt_art_treasury,royalTabs(tabs,selected){showOriginalRewardTreasury(it)},{showRoyalMail()}){d,status,body->
            val label=storeLabel("",15f,true);status.addView(label)
            val counts=mutableMapOf<String,TextView>()
            fun update(){
                label.text=tr("المتاح","Available")+" ${court.optInt("count")} • "+tr("المحدد","Selected")+" ${draft.total}/24"
                for((id,v) in counts)v.text=draft.count(id).toString()
            }
            fun modified(){update()}
            val commands=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
            for((name,run) in listOf<Pair<String,()->Unit>>(tr("تحديد دفعة","Select batch") to {draft.suggest();modified()},tr("مسح التحديد","Clear") to {draft.clear();modified()})){
                val button=storeLabel(name,12f,true).apply{minHeight=dp(44);background=royalTileBackground(true);safeClick{if(!busy&&!stale)run()}}
                commands.addView(button,LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(2),dp(2),dp(2),dp(2))})
            }
            status.addView(commands)
            if(visible.isEmpty())body.addView(storeLabel(tr("لا توجد مكافآت جاهزة","No ready rewards")))
            for(e in visible){
                val id=e.getString("id");val group=e.optString("group")
                val art=when(group){"DAILY","GOAL","WEEKLY"->missionIcon(e.optString("subject"));"BANNER"->R.drawable.btt_art_legion;"OCCASION"->OccasionPresentation.art(e.optString("subject"));"PROVINCE"->ProvincePresentation.art(e.optString("subject"));"CHAPTER"->chapterArt(e.optString("subject"));"CASTLE"->R.drawable.btt_art_castle;"TRADE","CAMPAIGN"->civicArt(e.optString("subject"));"SEASON"->seasonArt(e.optString("subject"));"CHARTER"->charterArt(e.optString("subject"));else->R.drawable.btt_art_mail}
                val card=originalCard(body,art,courtSubject(e),courtGroup(group)+" • ×${e.optLong("available")}")
                card.addView(rewardPanel(e.optJSONObject("reward")?:JSONObject()))
                val controls=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
                val count=storeLabel("0",15f,true);counts[id]=count
                fun step(symbol:String,delta:Int)=storeLabel(symbol,18f,true).apply{
                    minHeight=dp(46);minimumWidth=dp(60);background=royalTileBackground(true)
                    contentDescription=if(delta>0)tr("زيادة","Increase") else tr("إنقاص","Decrease")
                    safeClick{if(!busy&&!stale&&draft.set(id,draft.count(id)+delta))modified()}
                }
                controls.addView(step("−",-1));controls.addView(count,LinearLayout.LayoutParams(0,-2,1f));controls.addView(step("+",1));card.addView(controls)
                e.optJSONObject("action")?.let{a->originalCommandButton(card,tr("استلام واحدة","Claim one")){
                    if(CityRewardCommandPolicy.supports(a.optString("type")))claimCityReward(a,snap.revision,d,reopen)
                    else quote(a,courtSubject(e),reopen)
                }}
            }
            if(visible.isNotEmpty()){
                val preview=storeLabel(tr("معاينة المحدد","Preview selection"),14f,true).apply{minHeight=dp(46);background=royalTileBackground(true)}
                status.addView(preview)
                preview.safeClick{
                    if(!busy&&!stale&&!cityRequestPending&&draft.total>0){
                        val plan=RewardPlanPresentation.selectedAction(draft.selections())
                        if(plan!=null){d.dismiss();showOriginalRewardConfirmation(selected,plan)}
                    }
                }
            }
            update()
        }
    }
    private fun showOriginalRewardConfirmation(selected:Int,plan:JSONObject) {
        val reopen={showOriginalRewardTreasury(selected)}
        originalLedgerWindow(tr("معاينة الاستلام","Reward confirmation"),R.drawable.btt_art_treasury,back=reopen){d,status,body->
            status.addView(storeLabel(tr("عدد الاستحقاقات المحددة","Selected entitlements")+" "+RewardPlanPresentation.total(plan),16f,true))
            val confirm=originalActionButton(body,tr("تأكيد الاستلام","Confirm claim"))
            val quotePanel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
            body.addView(quotePanel,0)
            originalQuote(d,confirm,quotePanel,{plan},{},reopen,showBalances=true)
        }
    }

    private fun showOriginalHeritage(selected:String="") {
        val snap=snapshot?:return
        val projects=councilArray(snap.derived,"heritage")
        val selectedProject=projects.firstOrNull{it.getString("id")==selected}
        val title=if(selectedProject==null) tr("ديوان العمران","Civic works") else heritageName(selected)
        val art=if(selectedProject==null) R.drawable.btt_art_project else heritageArt(selected)
        val reopen={showOriginalHeritage(selected)}
        originalLedgerWindow(title,art,back=if(selectedProject==null) ({showEventSection(2)}) else ({showOriginalHeritage()})){d,status,body->
            if(selectedProject==null) {
                status.addView(storeLabel(tr("المشاريع المكتملة","Completed projects")+" ${projects.count{it.optJSONObject("next")==null}} / ${projects.size}",15f,true))
                for(p in projects) {
                    val id=p.getString("id")
                    val active=p.optBoolean("active")
                    val state=when{active->tr("قيد البناء","Building");p.optJSONObject("next")==null->tr("مكتمل","Complete");p.optBoolean("eligible")->tr("متاح","Available");else->tr("متطلبات ناقصة","Requirements missing")}
                    val c=originalCard(body,heritageArt(id),heritageName(id),state+" • ${p.getInt("level")} / 4")
                    councilProgress(c,p.getLong("level"),4L)
                    c.addView(storeLabel(heritageProperty(p.getString("property"))+" +${p.getInt("bonus")}%"))
                    originalButton(c,tr("عرض المشروع","View project")){showOriginalHeritage(id)}
                }
            } else {
                val p=selectedProject
                val level=p.getInt("level")
                val next=p.optJSONObject("next")
                val job=jobs().firstOrNull{it.optString("kind")=="HERITAGE"&&it.optString("target")==selected}
                status.addView(storeLabel(tr("المستوى","Level")+" $level / 4 • "+heritageProperty(p.getString("property"))+" +${p.getInt("bonus")}%",15f,true))
                councilProgress(status,level.toLong(),4L)
                originalArt(body,heritageArt(selected),148)
                val card=originalCard(body,heritageArt(selected),title,tr("الخصائص بعد اكتمال المشروع","Bonuses activate on completion"))
                originalLevels(card,level,4,false){}
                if(job!=null) {
                    val clock=storeLabel("",17f,true)
                    status.addView(clock)
                    originalDeadline(d,clock,job,reopen)
                    originalButton(card,tr("إدارة المشروع الجاري","Manage active work")){showOriginalSpeedups(job.getString("id"),back=reopen)}
                } else if(next!=null) {
                    val castle=snap.state.getJSONObject("buildings").getLong("CASTLE")
                    val branch=next.getString("branch")
                    card.addView(requirementCard(R.drawable.btt_art_castle,tr("القلعة","Castle"),castle,next.getLong("castle")))
                    card.addView(requirementCard(branchArt(branch),branchName(branch),snap.state.getJSONObject("research").optLong(branch),next.getLong("basicLevel")))
                    if(next.optLong("requiredRealm")>0)card.addView(requirementCard(R.drawable.btt_art_governance,tr("مستوى المملكة","Realm level"),snap.derived.optJSONObject("realmProgress")?.optLong("level")?:0L,next.getLong("requiredRealm")))
                    if(!next.isNull("requires")) {
                        val dependency=next.getString("requires")
                        val current=projects.firstOrNull{it.getString("id")==dependency}?.optLong("level")?:0L
                        card.addView(requirementCard(heritageArt(dependency),heritageName(dependency),current,next.getLong("requiresLevel")))
                        if(current<next.getLong("requiresLevel"))originalButton(card,tr("فتح المشروع المطلوب","Open required project")){showOriginalHeritage(dependency)}
                    }
                    card.addView(storeLabel(tr("تكلفة المستوى","Level cost"),15f,true))
                    card.addView(rewardPanel(JSONObject().put("resources",next.getJSONObject("resources")),true))
                    card.addView(storeLabel(tr("المدة الأساسية","Base duration")+" "+timer(next.getLong("durationMs"))))
                    p.optJSONObject("deficit")?.takeIf{r->listOf("wheat","iron","gold").any{r.optLong(it)>0}}?.let{r->
                        card.addView(storeLabel(tr("الموارد الناقصة","Missing resources")+" "+councilResources(r),13f,true))
                    }
                    if(p.optBoolean("eligible")) {
                        val confirm=originalActionButton(card,tr("بدء المشروع","Start project"))
                        originalQuote(d,confirm,card,{action("BUILD_HERITAGE","project" to selected)},{},reopen,showBalances=true)
                    } else {
                        val blockers=p.optJSONArray("blockers")
                        if(blockers!=null)for(i in 0 until blockers.length())card.addView(storeLabel(councilBlocker(blockers.getString(i))))
                        originalButton(card,tr("الأبحاث المطلوبة","Research requirements")){showOriginalResearch(0,branch)}
                        originalButton(card,tr("التطوير والإنتاج","Development & production")){showAdministration(1)}
                    }
                } else card.addView(storeLabel(tr("اكتمل المشروع","Project completed"),16f,true))
            }
        }
    }

    private fun showOriginalTrade(group:Int=0,selected:String="") {
        val snap=snapshot?:return
        val civic=snap.derived.optJSONObject("civic")?:return
        val offers=councilArray(civic,"offers")
        val item=offers.firstOrNull{it.getString("id")==selected}
        val tabs=listOf(tr("تأسيسية","Founding"),tr("دورية","Recurring"),tr("التسليمات","Deliveries"))
        val reopen={showOriginalTrade(group,selected)}
        originalLedgerWindow(item?.let{civicName(it.getString("id"))}?:tr("دار التجارة","Trade house"),R.drawable.btt_art_trade,
            if(item==null) royalTabs(tabs,group){showOriginalTrade(it)} else null,
            if(item==null) ({showEventSection(1)}) else ({showOriginalTrade(group)})){d,status,body->
            status.addView(storeLabel(tr("التسليمات الجارية","Active deliveries")+" ${civic.optInt("activeDeliveries")} / ${civic.optInt("deliveryLimit")}",15f,true))
            if(item==null) {
                val rows=offers.filter{o->when(group){0->o.optLong("repeatMs")==0L;1->o.optLong("repeatMs")>0L;else->o.optString("status") in setOf("ACTIVE","READY")}}
                if(rows.isEmpty())body.addView(storeLabel(tr("لا توجد عقود في هذا القسم","No contracts in this section")))
                for(o in rows.sortedBy{if(it.optString("status")=="READY")0 else if(it.optString("status")=="ACTIVE")1 else 2}) {
                    val id=o.getString("id")
                    val c=originalCard(body,civicArt(id),civicName(id),tradeStatus(o))
                    c.addView(rewardPanel(o.optJSONObject("reward")?:JSONObject()))
                    originalButton(c,tr("عرض العقد","View contract")){showOriginalTrade(group,id)}
                }
            } else {
                val o=item
                val id=o.getString("id")
                val phase=o.getString("status")
                originalArt(body,civicArt(id),148)
                status.addView(storeLabel(tradeStatus(o),14f,true))
                val deadline=when(phase){"ACTIVE"->o.optLong("endsAtMs");"COOLDOWN"->o.optLong("nextAtMs");else->0L}
                if(deadline>0L) {
                    val format:(Long)->String={tr("المتبقي","Remaining")+" "+timer(it)}
                    val clock=storeLabel(format(snap.remainingMs(deadline)),17f,true)
                    status.addView(clock);liveWindow=LiveWindow(d,clock,deadline,reopen,format)
                }
                val card=originalCard(body,civicArt(id),civicName(id),tr("شروط العقد","Contract requirements"))
                card.addView(requirementCard(R.drawable.btt_art_castle,tr("القلعة","Castle"),snap.state.getJSONObject("buildings").getLong("CASTLE"),o.getLong("castle")))
                if(!o.isNull("previous")&&o.optString("previous").isNotEmpty()) {
                    val prior=o.getString("previous")
                    card.addView(storeLabel(tr("العقد السابق","Previous contract")+" • "+civicName(prior)))
                    if(offers.any{it.getString("id")==prior})originalButton(card,tr("فتح العقد السابق","Open previous contract")){showOriginalTrade(group,prior)}
                }
                if(o.optLong("repeatMs")>0)card.addView(storeLabel(tr("التسليمات المكتملة","Completed deliveries")+" ${o.optInt("completed")}"))
                card.addView(storeLabel(tr("مدة التسليم","Delivery duration")+" "+timer(o.optLong("effectiveDurationMs",o.optLong("durationMs")))))
                card.addView(storeLabel(tr("التكلفة","Cost"),15f,true))
                card.addView(rewardPanel(JSONObject().put("resources",o.optJSONObject("cost")?:JSONObject()),true))
                card.addView(storeLabel(tr("المكافأة","Reward"),15f,true))
                card.addView(rewardPanel(o.optJSONObject("reward")?:JSONObject()))
                val type=when(phase){"ACTIVE"->"CANCEL_DELIVERY";"READY"->"CLAIM_DELIVERY";"OPEN"->if(o.optBoolean("eligible")&&o.optBoolean("affordable",true))"ACCEPT_DELIVERY" else "";else->""}
                if(type.isNotEmpty()) {
                    val label=when(type){"CANCEL_DELIVERY"->tr("إلغاء واسترداد","Cancel & refund");"CLAIM_DELIVERY"->tr("استلام المكافأة","Claim reward");else->tr("قبول العقد","Accept contract")}
                    val confirm=originalActionButton(card,label)
                    originalQuote(d,confirm,card,{action(type,"offer" to id)},{},reopen,showBalances=true)
                } else if(phase=="OPEN") {
                    val blockers=o.optJSONArray("blockers")
                    if(blockers!=null)for(i in 0 until blockers.length()) {
                        val k=blockers.getString(i)
                        card.addView(storeLabel(when(k){"CASTLE"->tr("مستوى القلعة","Castle level");"PREVIOUS"->tr("العقد السابق","Previous contract");"QUEUE"->tr("طابور التسليم ممتلئ","Delivery queue full");"wheat","iron","gold"->resourceName(k);else->k}))
                    }
                }
            }
        }
    }

    private fun showOriginalCampaign(id:String="",selectedTier:Int=-1) {
        val civic=snapshot?.derived?.optJSONObject("civic")?:return
        val all=councilArray(civic,"campaigns")
        val item=all.firstOrNull{it.getString("id")==id}
        originalLedgerWindow(item?.let{civicName(id)}?:tr("الحملات الملكية","Royal campaigns"),if(item==null) R.drawable.btt_art_festival else civicArt(id),
            back=if(item==null) ({showEventSection(0)}) else ({showOriginalCampaign()})){d,status,body->
            if(item==null) {
                status.addView(storeLabel(tr("حملات بدأت","Enrolled campaigns")+" ${all.count{it.optBoolean("started")}} / ${all.size}",15f,true))
                for(c in all) {
                    val key=c.getString("id")
                    val card=originalCard(body,civicArt(key),civicName(key),if(c.optBoolean("started"))tr("قيد التقدم","In progress") else if(c.optBoolean("eligible"))tr("متاحة","Available") else tr("مغلقة","Locked"))
                    val milestones=councilArray(c,"milestones")
                    councilProgress(card,milestones.count{it.optBoolean("claimed")}.toLong(),milestones.size.toLong())
                    originalButton(card,tr("عرض مراحل الحملة","View milestones")){showOriginalCampaign(key)}
                }
            } else {
                val c=item
                val reopen={showOriginalCampaign(id)}
                status.addView(storeLabel(civicCounterName(c.getString("counter"))+" • "+councilNumber(c.optLong("progress")),15f,true))
                originalArt(body,civicArt(id),148)
                val castle=snapshot?.state?.getJSONObject("buildings")?.getLong("CASTLE")?:0L
                body.addView(requirementCard(R.drawable.btt_art_castle,tr("القلعة","Castle"),castle,c.getLong("castle")))
                if(c.optBoolean("eligible")&&!c.optBoolean("started")) {
                    val card=originalCard(body,R.drawable.btt_art_festival,tr("بدء الحملة","Start campaign"),tr("يحتسب التقدم بعد البدء","Progress counts after enrollment"))
                    if(selectedTier==0) {
                        val confirm=originalActionButton(card,tr("تأكيد البدء","Confirm enrollment"))
                        originalQuote(d,confirm,card,{action("START_CAMPAIGN","campaign" to id)},{},reopen,showBalances=true)
                    } else originalButton(card,tr("معاينة الانضمام","Preview enrollment")){showOriginalCampaign(id,0)}
                }
                for(m in councilArray(c,"milestones")) {
                    val tier=m.getInt("tier")
                    val target=m.getLong("target")
                    val ready=m.optBoolean("ready")
                    val card=originalCard(body,R.drawable.btt_art_treasury,tr("المرحلة","Milestone")+" $tier",when{m.optBoolean("claimed")->tr("مستلمة","Claimed");ready->tr("جاهزة للاستلام","Ready");else->tr("غير مكتملة","Incomplete")})
                    card.addView(requirementCard(R.drawable.btt_art_goals,civicCounterName(c.getString("counter")),c.optLong("progress"),target))
                    card.addView(rewardPanel(m.getJSONObject("reward")))
                    if(ready) {
                        if(selectedTier==tier) {
                            originalReveal(card)
                            val confirm=originalActionButton(card,tr("استلام المكافأة","Claim reward"))
                            originalQuote(d,confirm,card,{action("CLAIM_CAMPAIGN","campaign" to id,"tier" to tier)},{},reopen,showBalances=true)
                        } else originalButton(card,tr("معاينة المكافأة","Preview reward")){showOriginalCampaign(id,tier)}
                    }
                }
            }
        }
    }

    private fun showOriginalChapters(id:String="") {
        val snap=snapshot?:return
        val chapters=councilArray(snap.derived,"royalChapters")
        val item=chapters.firstOrNull{it.getString("id")==id}
        originalLedgerWindow(item?.let{chapterName(id)}?:tr("فصول القصر","Palace chapters"),if(item==null) R.drawable.img_grand_palace else chapterArt(id),
            back=if(item==null) ({showEventSection(2)}) else ({showOriginalChapters()})){d,status,body->
            status.addView(storeLabel(tr("الفصول المستلمة","Claimed chapters")+" ${chapters.count{it.optBoolean("claimed")}} / ${chapters.size}",15f,true))
            if(item==null) {
                originalArt(body,R.drawable.img_grand_palace,150)
                val routes=listOf(tr("القصر والمنافسة","Palace competition") to {showPalaceCampaign()},tr("مستوى المملكة","Realm level") to {showRealmProgress()},tr("إدارة المملكة","Kingdom administration") to {showAdministration()})
                royalLedgerTiles(body,routes,listOf(R.drawable.btt_art_palace,R.drawable.btt_art_governance,R.drawable.btt_art_project))
                for(c in chapters) {
                    val key=c.getString("id")
                    val card=originalCard(body,chapterArt(key),chapterName(key),chapterStatus(c))
                    val req=councilArray(c,"requirements")
                    councilProgress(card,req.count{it.optLong("progress")>=it.optLong("target")}.toLong(),req.size.toLong())
                    originalButton(card,tr("عرض الفصل","View chapter")){showOriginalChapters(key)}
                }
            } else {
                val c=item
                originalArt(body,chapterArt(id),145)
                val card=originalCard(body,chapterArt(id),chapterName(id),chapterStatus(c))
                card.addView(requirementCard(R.drawable.btt_art_castle,tr("مستوى القلعة","Castle level"),snap.state.getJSONObject("buildings").getLong("CASTLE"),c.getLong("castle")))
                for(r in councilArray(c,"requirements")) {
                    val k=r.getString("key")
                    card.addView(requirementCard(metricArt(k),civicCounterName(k),r.getLong("progress"),r.getLong("target")))
                }
                val reward=JSONObject().put("resources",c.optJSONObject("resources")?:JSONObject()).put("items",c.optJSONObject("items")?:JSONObject()).put("hero",c.optInt("hero")).put("shards",c.optInt("shards"))
                card.addView(storeLabel(tr("مكافآت الفصل","Chapter reward"),15f,true))
                card.addView(rewardPanel(reward))
                if(c.optBoolean("ready")) {
                    originalCommandButton(card,tr("استلام المكافأة","Claim reward")){
                        claimCityReward(action("CLAIM_ROYAL_CHAPTER","chapter" to id),snap.revision,d){showOriginalChapters(id)}
                    }
                }
            }
        }
    }

    private fun showLiveBuilding(p: Plot) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalBuilding(p.key);return}
        val snap = snapshot ?: return
        val b = snap.derived.optJSONObject("administration")?.let { councilArray(it,"buildings") }?.firstOrNull { it.optString("building")==p.key }
        val level = snap.state.getJSONObject("buildings").getInt(p.key)
        if (level >= 30) { showHazm(p.key); return }
        val detail = mutableListOf(tr("المستوى","Level")+" $level → "+(level+1))
        b?.let {
            detail.add(tr("آخر سعر مؤكد • قبل المعاينة", "Last confirmed estimate • before quote")+": "+councilResources(it.optJSONObject("cost")))
            detail.add(tr("المدة المقدرة", "Estimated duration")+": "+timer(it.optLong("durationMs")))
            for (r in councilArray(it,"requirementsStatus")) detail.add((if(r.optBoolean("met")) "✓ " else "• ")+councilName(r.optString("building"))+" "+r.optInt("current")+"/"+r.optInt("required"))
            it.optJSONArray("blockers")?.let { a -> for(i in 0 until a.length()) detail.add(councilBlocker(a.optString(i))) }
        }
        val extras = mutableListOf<Pair<String,()->Unit>>()
        p.resource?.let { k -> extras.add(tr("جمع المورد","Collect resource") to {quote(action("COLLECT_RESOURCE","resource" to k),tr("جمع المورد","Collect resource"))}) }
        extras.add(tr("تفاصيل المبنى وبقية الوظائف","Building details & other actions") to {openPlot(p,true)})
        showLiveCommand(tr(p.ar,p.en)+" • "+tr("تطوير","Upgrade"),listOf(LiveCommandChoice(tr("تطوير","Upgrade"),action("UPGRADE_BUILDING","building" to p.key))),
            art=p.sprite, initialDetail=detail.joinToString("\n"), extra=extras)
    }

    /**
     * Open immediately from a confirmed snapshot. Only the final server quote unlocks
     * the single journaled mutation. A changing draft never applies an older response.
     */
    private fun showLiveCommand(title: String, choices: List<LiveCommandChoice>, art: Int = 0,
                                initialDetail: String = "", extra: List<Pair<String,()->Unit>> = emptyList(),
                                after: (() -> Unit)? = null) {
        val snap = snapshot ?: return
        if (!foreground || busy || stale || cityRequestPending || choices.isEmpty() || isFinishing || isDestroyed) return
        val openedAt = SystemClock.elapsedRealtime()
        activeDialog?.dismiss()
        val policy = LiveCityCommandPolicy(snap.revision)
        val container = LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setPadding(dp(16),dp(12),dp(16),dp(12)); setBackgroundResource(R.drawable.bg_store_gradient) }
        val header = storeLabel(itemName(title),20f,true).apply { gravity=Gravity.CENTER; setTextColor(0xffffd780.toInt()) }
        container.addView(header)
        val scroll = ScrollView(this).apply { isFillViewport=false }
        val content = LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; setPadding(0,dp(8),0,dp(8)) }
        scroll.addView(content)
        container.addView(scroll,LinearLayout.LayoutParams(-1,0,1f))
        if (art != 0) content.addView(ImageView(this).apply { setImageResource(art); scaleType=ImageView.ScaleType.FIT_CENTER; contentDescription=title },LinearLayout.LayoutParams(-1,dp(132)))
        val balance = snap.state.getJSONObject("resources")
        val balanceRow = LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; setBackgroundResource(R.drawable.bg_store_card); setPadding(dp(8),dp(8),dp(8),dp(8)) }
        listOf("wheat" to R.drawable.ic_resource_wheat,"iron" to R.drawable.ic_resource_iron,"gold" to R.drawable.ic_resource_gold).forEach { (k,icon) ->
            val col = LinearLayout(this).apply { orientation=LinearLayout.VERTICAL; gravity=Gravity.CENTER }
            col.addView(ImageView(this).apply{setImageResource(icon);scaleType=ImageView.ScaleType.FIT_CENTER;contentDescription=resourceName(k)},LinearLayout.LayoutParams(dp(28),dp(28)))
            col.addView(storeLabel(councilNumber(balance.getLong(k)),12f,true).apply{gravity=Gravity.CENTER})
            balanceRow.addView(col,LinearLayout.LayoutParams(0,-2,1f))
        }
        content.addView(balanceRow)
        if(initialDetail.isNotBlank())content.addView(storeLabel(initialDetail,14f))
        val select = Spinner(this).apply { adapter=ArrayAdapter(this@CitySceneActivity,android.R.layout.simple_spinner_dropdown_item,choices.map{it.label}) }
        if(choices.size>1)content.addView(select,LinearLayout.LayoutParams(-1,dp(54)))
        val amount = EditText(this).apply { inputType=InputType.TYPE_CLASS_NUMBER; setSingleLine(); filters=arrayOf(InputFilter.LengthFilter(5)); setText("1"); setTextColor(Color.WHITE) }
        val qty = LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; gravity=Gravity.CENTER_VERTICAL }
        qty.addView(storeLabel(tr("العدد","Quantity"),14f,true))
        qty.addView(amount,LinearLayout.LayoutParams(0,dp(52),1f))
        val maxButton=android.widget.Button(this).apply{text=tr("الحد الأقصى","Max");setBackgroundResource(R.drawable.hall_dark_button);setTextColor(0xffffd780.toInt())}
        qty.addView(maxButton)
        val limit=storeLabel("",12f)
        content.addView(qty);content.addView(limit)
        val estimate = storeLabel("",13f).apply { visibility=View.GONE }
        content.addView(estimate)
        val resultCard=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL;setBackgroundResource(R.drawable.bg_store_card);setPadding(dp(12),dp(12),dp(12),dp(12)) }
        val result=storeLabel(tr("جارٍ التحقق من الخادم…","Checking server quote…"),14f,true)
        resultCard.addView(result)
        val progress=ProgressBar(this).apply { isIndeterminate=true;visibility=View.GONE }
        resultCard.addView(progress,LinearLayout.LayoutParams(dp(30),dp(30)).apply{gravity=Gravity.CENTER})
        content.addView(resultCard)
        val footer=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
        val confirm=android.widget.Button(this).apply { text=tr("تأكيد","Confirm");isEnabled=false;setBackgroundResource(R.drawable.hall_gold_button);setTextColor(0xff241609.toInt()) }
        val retry=android.widget.Button(this).apply { text=tr("إعادة التحقق","Refresh quote");visibility=View.GONE;setBackgroundResource(R.drawable.hall_dark_button);setTextColor(0xffffd780.toInt()) }
        val close=android.widget.Button(this).apply {text=tr("رجوع","Back");setBackgroundResource(R.drawable.hall_dark_button);setTextColor(0xffffd780.toInt())}
        val extraButtons=extra.map { (label, action) -> android.widget.Button(this).apply {text=label;setBackgroundResource(R.drawable.hall_dark_button);setTextColor(0xffffd780.toInt());content.addView(this);setOnClickListener{ if(!busy) { activeDialog?.dismiss(); action() } }} }
        footer.addView(confirm);footer.addView(retry);footer.addView(close);container.addView(footer)
        val d=AlertDialog.Builder(this).setView(container).create()
        var inFlight=false
        var waiting: LiveCityCommandPolicy.Ticket?=null
        var lastPayload:String?=null
        var draftInitialized=false
        var eligibleAt=0L
        var blocked=false
        var submitting=false
        fun current()=activeDialog===d && d.isShowing && !isDestroyed && !isFinishing
        fun revision()=snapshot?.revision ?: -1L
        fun valid()=current() && foreground && !busy && !stale && !cityRequestPending && !resumeSync && revision()==snap.revision
        fun needsRefresh(){
            blocked=true;waiting=null;policy.select(null);confirm.isEnabled=false;progress.visibility=View.GONE;retry.visibility=View.VISIBLE
            retry.text=tr("تحديث حالة المدينة","Refresh city state")
            result.text=tr("تغيرت الحالة أو انتهت الجلسة؛ أعد تحديث المدينة قبل الطلب.","State or session changed; refresh the city before requesting again.")
        }
        lateinit var launch: Runnable
        val expiry=Runnable {
            if(current()&&!submitting&&!policy.ready(revision(),SystemClock.elapsedRealtime())){
                confirm.isEnabled=false;retry.visibility=View.VISIBLE
                if(!blocked){retry.text=tr("إعادة التحقق","Refresh quote");result.text=tr("انتهت صلاحية المعاينة، أعد التحقق.","Quote expired; refresh it.")}
            }
        }
        launch=Runnable {
            if(!current()||inFlight||submitting||blocked)return@Runnable
            val ticket=waiting ?: return@Runnable
            if(!valid()){needsRefresh();return@Runnable}
            val delay=eligibleAt-SystemClock.elapsedRealtime()
            if(delay>0){handler.postDelayed(launch,delay);return@Runnable}
            waiting=null;inFlight=true;progress.visibility=View.VISIBLE
            val started=SystemClock.elapsedRealtime()
            val epoch=livePreviewEpoch.get()
            worker.execute {
                val response=runCatching {
                    check(livePreviewEpoch.get()==epoch) { "QUOTE_SUPERSEDED" }
                    check(!client.hasPending())
                    if(client.snapshot()?.revision!=ticket.revision)throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                    client.preview(JSONObject(ticket.payload))
                }
                LivePerformanceTrace.record("command_quote",SystemClock.elapsedRealtime()-started,ok=response.isSuccess)
                handler.post {
                    inFlight=false
                    if(!current())return@post
                    if(!valid()){needsRefresh();return@post}
                    if(policy.isCurrent(ticket)) {
                        progress.visibility=View.GONE
                        val q=response.getOrNull()
                        if(q!=null){
                            val detail=runCatching{quoteLines(JSONObject(ticket.payload),q)}
                            if(detail.isSuccess&&policy.accepts(ticket,q.optLong("revision",-1L),revision(),SystemClock.elapsedRealtime())){
                                result.text=detail.getOrThrow().joinToString("\n")
                                confirm.isEnabled=true;retry.visibility=View.GONE
                                handler.removeCallbacks(expiry);handler.postDelayed(expiry,LiveCityCommandPolicy.QUOTE_TTL_MS)
                            }else needsRefresh()
                        }else{
                            val error=response.exceptionOrNull()
                            if(error is StrategyApiError && error.status=="ABORTED") needsRefresh()
                            else {
                                result.text=tr("لم يعتمد الخادم المعاينة: ","Server did not authorize this quote: ")+(error?.let{liveCommandError(it)}?:tr("راجع الشروط والاتصال","Check requirements and connection"))
                                confirm.isEnabled=false;retry.visibility=View.VISIBLE;retry.text=tr("إعادة التحقق","Refresh quote")
                            }
                        }
                    }
                    if(waiting!=null)handler.post(launch)
                }
            }
        }
        fun change(immediate:Boolean=false){
            if(!current()||submitting||blocked)return
            if(!valid()){needsRefresh();return}
            val choice=choices[select.selectedItemPosition.coerceIn(0,choices.lastIndex)]
            val count=amount.text.toString().toIntOrNull()
            qty.visibility=if(choice.max>0)View.VISIBLE else View.GONE
            limit.visibility=qty.visibility
            limit.text=tr("متاح حتى ","Available up to ")+choice.max
            val payload=if(choice.max>0&&(count==null||count !in 1..choice.max))null else JSONObject(choice.action.toString()).apply{if(choice.max>0)put("amount",count!!)}.toString()
            // Only server-provided unit terms for this exact tier are used for
            // estimates. Other tiers wait for the authoritative quote.
            estimate.visibility=View.GONE
            val terms=choice.unitTerms
            if(payload!=null && count!=null && choice.max>0 && terms!=null){
                val cost=terms.optJSONObject("cost")
                val duration=terms.optLong("durationMs")
                if(cost!=null&&duration>0L&&choice.trainSpeed in 0..100){
                    val total=JSONObject()
                    for(k in listOf("wheat","iron","gold"))total.put(k,cost.getLong(k)*count)
                    val ms=kotlin.math.ceil(duration.toDouble()*count*100/(100+choice.trainSpeed)/1000).toLong()*1000
                    estimate.text=tr("تقدير من آخر بيانات معتمدة: ","Estimate from last confirmed data: ")+councilResources(total)+" • "+timer(ms)
                    estimate.visibility=View.VISIBLE
                }
            }
            // Spinner initialization and equal text callbacks must not schedule
            // a second read for an identical draft. Explicit retry may re-quote.
            if(!immediate && draftInitialized && payload==lastPayload)return
            draftInitialized=true;lastPayload=payload
            handler.removeCallbacks(launch);handler.removeCallbacks(expiry)
            livePreviewEpoch.incrementAndGet()
            waiting=policy.select(payload);confirm.isEnabled=false;retry.visibility=View.GONE
            result.text=if(payload==null)tr("أدخل عدداً صالحاً","Enter a valid quantity") else tr("جارٍ التحقق من السعر والمدة…","Checking cost and duration…")
            progress.visibility=if(payload==null)View.GONE else View.VISIBLE
            eligibleAt=SystemClock.elapsedRealtime()+if(immediate)0L else LiveCityCommandPolicy.DEBOUNCE_MS
            if(waiting!=null&&!inFlight)handler.postDelayed(launch,(eligibleAt-SystemClock.elapsedRealtime()).coerceAtLeast(0L))
        }
        select.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
            override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){change()}
            override fun onNothingSelected(parent:AdapterView<*>?){}
        }
        amount.addTextChangedListener(object:TextWatcher{
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){change()}
            override fun afterTextChanged(s:Editable?){}
        })
        maxButton.setOnClickListener{amount.setText(choices[select.selectedItemPosition.coerceIn(0,choices.lastIndex)].max.toString())}
        retry.setOnClickListener {
            if(blocked){d.dismiss();refresh()}else change(true)
        }
        close.setOnClickListener{if(!submitting)d.dismiss()}
        confirm.setOnClickListener {
            if(!valid()){needsRefresh();return@setOnClickListener}
            val ticket=policy.begin(revision(),SystemClock.elapsedRealtime()) ?: run {change(true);return@setOnClickListener}
            submitting=true;handler.removeCallbacks(launch);handler.removeCallbacks(expiry)
            confirm.isEnabled=false;retry.visibility=View.GONE;close.isEnabled=false;select.isEnabled=false;amount.isEnabled=false;maxButton.isEnabled=false
            extraButtons.forEach{it.isEnabled=false};d.setCancelable(false);d.setCanceledOnTouchOutside(false)
            progress.visibility=View.VISIBLE;result.text=tr("جارٍ اعتماد العملية…","Committing operation…")
            val started=SystemClock.elapsedRealtime()
            work({
                if(client.snapshot()?.revision!=ticket.revision || client.hasPending())throw StrategyApiError("ABORTED","REVISION_CONFLICT")
                client.executeAtRevision(JSONObject(ticket.payload),ticket.revision)
                requireNotNull(client.snapshot())
            }, failure = {
                LivePerformanceTrace.record("command_commit",SystemClock.elapsedRealtime()-started,ok=false)
                submitting=false
                if(cityRequestPending){showCityPending()}else if(current()){
                    d.setCancelable(true);close.isEnabled=true;needsRefresh()
                }
            }) { confirmed ->
                LivePerformanceTrace.record("command_commit",SystemClock.elapsedRealtime()-started)
                accept(confirmed);d.dismiss()
                if(foreground)after?.invoke()
            }
        }
        activeDialog=d
        d.setOnDismissListener{
            livePreviewEpoch.incrementAndGet()
            handler.removeCallbacks(launch);handler.removeCallbacks(expiry);waiting=null
            if(activeDialog===d)activeDialog=null
        }
        d.show()
        d.window?.apply{
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setLayout((resources.displayMetrics.widthPixels-dp(24)).coerceAtLeast(dp(240)),minOf((resources.displayMetrics.heightPixels*0.88f).toInt(),dp(710)))
            setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
        content.post { if(current())LivePerformanceTrace.record("command_open",SystemClock.elapsedRealtime()-openedAt) }
        change(true)
    }

    private fun quoteLines(a: JSONObject, q: JSONObject): List<String> {
        val actionJson = a.toString()
    val delta = q.getJSONObject("balanceDelta")
    val lines = listOf("wheat" to tr("قمح", "Wheat"), "iron" to tr("حديد", "Iron"), "gold" to tr("ذهب", "Gold")).map { (k, label) ->
        val n = delta.getLong(k); "$label: ${if (n > 0) "+" else ""}$n"
    }.toMutableList()
    q.optJSONObject("itemDelta")?.let { changes -> for(k in changes.keys()) lines.add("${itemName(k)}: ${changes.getLong(k)}") }
    q.optJSONObject("heroShardDelta")?.let { changes -> for(k in changes.keys()) { val n=changes.optLong(k);lines.add("${tr("شظايا", "Shards")} ${heroName(k.toIntOrNull()?:0)}: ${if(n>0) "+" else ""}$n") } }
    if(a.optString("type")=="SET_ROYAL_TITLE")lines.add(tr("اللقب المختار: ","Selected title: ")+titleName(a.optString("title")))
    q.optJSONObject("projected")?.optJSONObject("camp")?.let { lines.add(tr("سعة المعسكر المتاحة: ", "Free camp capacity: ") + it.getLong("free")) }
    q.optJSONObject("expedition")?.let { e -> lines.add("${tr("الحمولة عند العودة", "Cargo on return")}: ${resourceName(e.optString("resource"))} +${e.optLong("amount")}") }
    q.optJSONObject("job")?.let { j ->
        lines.add(tr("المدة: ", "Duration: ") + timer(j.getLong("endsAtMs") - j.getLong("startsAtMs")))
        j.optJSONObject("treatment")?.let{ u->for(k in u.keys())lines.add(troopName(k.substringBefore(':'))+" T"+k.substringAfter(':')+" × "+u.optLong(k))}
    }
    if(a.optString("type")=="CLAIM_REWARD_PLAN"){
        lines.add(tr("الاستحقاقات المحددة فقط:", "Selected earned rewards only:"))
        lines.addAll(RewardPlanPresentation.detail(JSONObject(actionJson),q){r->courtGroup(r.getString("group"))+" • "+courtSubject(r)})
        lines.add(tr("تُستلم دفعة واحدة أو تُرفض بالكامل؛ لا تُستلم أي مكافأة أخرى.", "The entire batch commits or is rejected; no other rewards are claimed."))
    }
    if(a.optString("type")=="START_CARAVAN_PLAN"){
        lines.add(CaravanPlanPresentation.quoteText(JSONObject(actionJson),q))
    }
    if(a.optString("type")=="START_DEVELOPMENT_PLAN"){
        val plan=q.optJSONObject("developmentPlan")?:run{throw StrategyApiError("ABORTED", "PREVIEW_MISMATCH")}
        for(j in councilArray(plan,"jobs")){
            lines.add(workDeskTitle(j)+" × "+j.getLong("amount")+" • "+timer(j.getLong("endsAtMs")-j.getLong("startsAtMs")))
            lines.add(workDeskResources(j.getJSONObject("cost")))
            j.optJSONObject("treatment")?.let{lines.add(workDeskUnits(it))}
            j.optString("source").takeIf{it.isNotEmpty()}?.let{lines.add(tr("من الدرجة","From tier")+" T"+it.substringAfter(':'))}
        }
        lines.add(tr("الرصيد بعد اعتماد جميع الأعمال","Balance after all orders")+": "+workDeskResources(plan.getJSONObject("balanceAfter")))
        lines.add(tr("إما بدء جميع الأعمال معًا أو رفضها جميعًا. لا تُنشأ أعمال مستقبلية.","All orders start together or none start. No future orders are scheduled."))
    }
    if(a.optString("type")=="SET_FORMATION_PLAN"){
        val target=q.optJSONObject("projected")?.let{councilArray(it,"formations")}?.firstOrNull{it.optInt("slot")==a.getInt("slot")}
        val requested=a.getJSONObject("units")
        val expected=requested.keys().asSequence().associateWith{requested.getInt(it)}
        if(target==null||target.optInt("hero",-1)!=a.getInt("hero")||formationUnits(target)!=expected){
            throw StrategyApiError("ABORTED", "PREVIEW_MISMATCH")
        }
        lines.add(tr("الفيلق","Corps")+" "+target.getInt("slot")+" • "+formationHeroName(target.getInt("hero")))
        lines.add(tr("العدد","Units")+" "+target.getInt("count")+"/"+target.getInt("capacity"))
        lines.add(tr("قوة الوحدات","Unit power")+" "+target.getLong("power"))
        lines.add(workDeskUnits(requested))
        lines.add(tr("لا تُحجز القوات قبل الإرسال","Troops are not reserved until dispatch"))
    }
    if(a.optString("type")=="SET_COMMAND_PLAN"){
        val plan=q.optJSONObject("commandPlan")?:run{throw StrategyApiError("ABORTED", "PREVIEW_MISMATCH")}
        lines.addAll(commandPlanRows(plan))
        lines.add(tr("تُحفظ القوالب المختارة دون إرسال القوات أو تغيير المهام الجارية.","Selected templates are saved without dispatching troops or altering active duties."))
    }
    if(a.optString("type")=="SPEEDUP_WORK_PLAN"){
        val plan=q.optJSONObject("workPlan")?:run{throw StrategyApiError("ABORTED", "PREVIEW_MISMATCH")}
        for(r in councilArray(plan,"rows")){
            lines.add(workDeskTitle(r)+" • "+tr("الوقت المختصر","Time saved")+" "+timer(r.getLong("effectiveMs")))
            lines.add(tr("الموعد الجديد","New deadline")+" "+OccasionPresentation.date(r.getLong("newEndsAtMs"))+" • "+tr("وقت غير مستخدم","Unused time")+" "+timer(r.getLong("wastedMs")))
        }
    }
    for(r in councilArray(q,"cancelledWork")){
        lines.add(workDeskTitle(r)+" × "+r.getLong("amount")+" • "+tr("المسترد","Refund")+" "+workDeskResources(r.getJSONObject("refund")))
        val units=workDeskUnits(r.optJSONObject("units"));if(units.isNotEmpty())lines.add(units)
    }
    if(a.optString("type")=="START_MODERNIZATION"){
        val plan=q.optJSONObject("personnelPlan")
        if(plan==null){throw StrategyApiError("ABORTED", "PREVIEW_MISMATCH")}
        for(j in councilArray(plan,"jobs")){
            val kind=j.getString("kind");val target=j.getString("target")
            lines.add(operationName(kind)+" • "+operationTarget(kind,target)+" × "+j.getLong("amount")+" • "+timer(j.getLong("endsAtMs")-j.getLong("startsAtMs")))
            val manifest=j.optJSONObject("promotionSources")?:j.optJSONObject("treatment")
            if(manifest!=null)for(key in manifest.keys())lines.add(troopName(key.substringBefore(':'))+" T"+key.substringAfter(':')+" × "+manifest.getLong(key))
        }
        val gain=councilArray(q,"modernizationPreview").sumOf{it.getLong("powerGain")}
        if(gain>0L)lines.add(tr("القوة المكتسبة عند اكتمال الترقيات","Power gained on promotion completion")+" +"+gain)
    }
    if(a.optString("type") in setOf("ASSIGN_WEAPON","EQUIP_WEAPON","EQUIP_HERO","HERO_XP","STAR_HERO","HERO_SKILL","REFINE_WEAPON")) {
        val old=snapshot?.derived?.optJSONObject("modifiers")?.optJSONObject("totals")
        val next=q.optJSONObject("projected")?.optJSONObject("modifiers")?.optJSONObject("totals")
        if(old!=null&&next!=null) for(k in next.keys()) { val from=old.optInt(k);val to=next.optInt(k);if(from!=to)lines.add("${propertyName(k)}: $from% → $to%") }
        val hero=a.optInt("hero",0);if(hero>0){val from=snapshot?.derived?.optJSONObject("heroStats")?.optJSONObject(hero.toString());val to=q.optJSONObject("projected")?.optJSONObject("heroStats")?.optJSONObject(hero.toString());if(from!=null&&to!=null){for((k,label)in listOf("health" to tr("الحيوية","Health"),"attack" to tr("الهجوم","Attack"),"defense" to tr("الدفاع","Defense"))){val before=from.optInt(k);val afterValue=to.optInt(k);if(before!=afterValue)lines.add("$label: $before → $afterValue")}}}
    }

    if(a.optString("type")=="START_FRONTIER")lines.add(tr("تثبت نقاط المهمة وتعود الوحدات عند النهاية؛ قد تحتاج وحدات إلى العلاج. المؤونة لا تسترد عند الإلغاء.","Score is locked and units return at completion; some may require care. Supplies are not refunded on cancellation."))
    if(a.optString("type")=="CANCEL_FRONTIER")lines.add(tr("تعود جميع الوحدات دون مكافأة أو استرداد المؤونة.","All units return without a reward or supply refund."))
    if(a.optString("type")=="UPGRADE_LOGISTICS_STATION")lines.add(tr("تبدأ خصائص المحطة بعد اكتمال الإنشاء، ولا تتغير الرحلات الجارية.","Station benefits begin after construction; current journeys do not change."))
    if(a.optString("type")=="PLEDGE_LOCAL_PROVINCE")lines.add(tr("تُصرف المؤونة ويبدأ الإنشاء؛ المكافأة بعد اكتمال الوقت.","Supplies are spent and construction begins; reward is available after completion."))
    if(a.optString("type")=="CLAIM_LOCAL_PROVINCE")lines.add(tr("استحقاق واحد وخاصية دائمة 1%.","One entitlement and permanent 1% property."))
    lines.add(if (cityRoute != null) tr("حساب المملكة نفسه؛ يعتمد المحرك النتيجة بعد التأكيد.", "Same kingdom profile; the engine commits only after confirmation.")
        else tr("معاينة محلية. النتيجة النهائية بعد التأكيد.", "Offline preview. Final state after confirmation."))
        return lines
    }

    private fun quote(a: JSONObject, title: String, after: (() -> Unit)? = null) {
        if (busy || stale || cityRequestPending) return
        if (BuildConfig.BTT_LIVE_SERVER) {
            showLiveCommand(title, listOf(LiveCommandChoice(title, a)), after = after)
            return
        }
        val actionJson = a.toString()
        val visibleRevision = snapshot?.revision ?: return
        work({
            if (client.snapshot()?.revision != visibleRevision) throw StrategyApiError("ABORTED", "REVISION_CONFLICT")
            client.preview(JSONObject(actionJson))
        }) { q ->
            val quotedRevision = q.getLong("revision")
            if (quotedRevision != visibleRevision) {
                stale = true
                status()
                return@work
            }
            val lines = quoteLines(JSONObject(actionJson), q)
            dialog(AlertDialog.Builder(this).setTitle(itemName(title)).setMessage(lines.joinToString("\n"))
                .setNegativeButton(tr("إلغاء", "Cancel"), null).setPositiveButton(tr("تأكيد", "Confirm")) { _, _ ->
                    work({
                        if (client.snapshot()?.revision != quotedRevision) throw StrategyApiError("ABORTED", "REVISION_CONFLICT")
                        client.executeAtRevision(JSONObject(actionJson),quotedRevision)
                        requireNotNull(client.snapshot())
                    }) { accept(it); after?.invoke() }
                })
        }
    }
    private var cityBuildingMenu: LinearLayout? = null
    private var cityBuildingSelection: String? = null
    private data class BuildingAction(val label:String,val art:Int,val run:()->Unit)
    // Keep the journal single-writer. Only local selection is allowed while a write settles.
    private var citySending=false
    // Remember navigation only. Never replay a collect, payment or other write from a tap.
    private var nextBuildingWindow:(()->Unit)?=null
    private val canSelectBuilding get() = uiReady || (citySending && foreground && !stale &&
        !cityRequestPending && activeDialog==null && !transitioning && !loadingVisible())
    // Claim buttons already identify the exact entitlement. Never credit a reward locally.
    private fun claimCityReward(command:JSONObject,revision:Long,d:GameDialog,reopen:()->Unit){
        check(CityRewardCommandPolicy.supports(command.optString("type")))
        sendCity(command,revision,d,recover=reopen,afterReceipt={
            Toast.makeText(this,tr("تم استلام المكافأة","Reward claimed"),Toast.LENGTH_SHORT).show()
            reopen()
        },keepWindow=true)
    }
    private fun sendCharacter(command:JSONObject,s:StrategySnapshot,d:GameDialog,termsKnown:Boolean=true,reopen:()->Unit){
        if(!CharacterCommandPolicy.direct(s.state.optString("ruleset"),command.optString("type"),termsKnown)){
            quote(command,tr("تأكيد العملية","Confirm action"),reopen)
            return
        }
        sendCity(command,s.revision,d,recover=reopen,afterReceipt=reopen,keepWindow=true)
    }
    private fun sendCity(command:JSONObject,revision:Long,d:GameDialog?=null,recover:(()->Unit)?=null,afterReceipt:(()->Unit)?=null,keepWindow:Boolean=false){
        if(!BuildConfig.BTT_LIVE_SERVER || busy || citySending || !foreground || isFinishing || isDestroyed ||
            cityRequestPending || (d!=null && activeDialog!==d))return
        if(stale || resumeSync || snapshot?.revision!=revision){
            d?.dismiss()
            refresh { recover?.invoke() }
            return
        }
        val type=command.getString("type")
        check(type in setOf("TRAIN","COLLECT_RESOURCE","COLLECT","UPGRADE_BUILDING","SPEEDUP","PROMOTE","HEAL","HEAL_GROUP","RESEARCH","STUDY_ACADEMY","UPGRADE_HAZM") || CityRewardCommandPolicy.supports(type) || CharacterCommandPolicy.supports(type))
        val started=SystemClock.elapsedRealtime()
        val payload=command.toString()
        livePreviewEpoch.incrementAndGet()
        citySending=true
        clearCityBuildingActions()
        // Character actions keep the selected portrait/dossier visible while the receipt arrives.
        // No economic or troop property is changed optimistically.
        val retained=keepWindow&&d!=null
        if(!retained)d?.dismiss()
        val dialogHud=if(retained)d?.window?.decorView as? FrameLayout else null
        val hud=dialogHud?:findViewById<ViewGroup>(R.id.sceneViewport)
        val indicator=ProgressBar(this).apply{
            visibility=View.INVISIBLE
            contentDescription=tr("اتصال","Connecting")
            elevation=dp(25).toFloat()
        }
        if(dialogHud!=null)hud.addView(indicator,FrameLayout.LayoutParams(dp(28),dp(28),Gravity.TOP or Gravity.END).apply{
            topMargin=dp(54);marginEnd=dp(12)
        }) else hud.addView(indicator,androidx.constraintlayout.widget.ConstraintLayout.LayoutParams(dp(28),dp(28)).apply{
            topToTop=0;endToEnd=0;topMargin=dp(76);marginEnd=dp(12)
        })
        handler.postDelayed({if(indicator.parent===hud)indicator.visibility=View.VISIBLE},800L)
        fun finishSend(ok:Boolean){
            citySending=false
            hud.removeView(indicator)
            LivePerformanceTrace.record("city_"+type,SystemClock.elapsedRealtime()-started,ok=ok)
        }
        work({
            LivePerformanceTrace.record("queue_"+type,SystemClock.elapsedRealtime()-started)
            if(client.hasPending() || client.snapshot()?.revision!=revision)
                throw StrategyApiError("ABORTED","REVISION_CONFLICT")
            client.executeAtRevision(JSONObject(payload),revision)
            requireNotNull(client.snapshot())
        },failure={error->
            finishSend(false)
            val other=cityBuildingSelection!=null
            nextBuildingWindow=null
            if(cityRequestPending){clearCityBuildingActions();if(foreground)showCityPending()}
            else if(foreground){
                Toast.makeText(this,liveCommandError(error),Toast.LENGTH_SHORT).show()
                val returnToWindow=!other&&(!retained||activeDialog===d)
                if(stale){if(retained&&activeDialog===d){d?.dismiss();if(activeDialog===d)activeDialog=null};clearCityBuildingActions();refresh{if(returnToWindow)recover?.invoke()}}
                else if(returnToWindow&&!retained)recover?.invoke()
            }
        }){updated->
            finishSend(true)
            val selected=cityBuildingSelection
            val openWindow=nextBuildingWindow
            nextBuildingWindow=null
            accept(updated)
            if(foreground && selected!=null && openWindow!=null && uiReady){
                clearCityBuildingActions()
                openWindow()
                return@work
            }
            if(foreground && selected!=null)plots.firstOrNull{it.key==selected}?.let{showCityBuildingActions(it.key,it.slot)}
            else if(retained){
                if(activeDialog===d){
                    if(retainedOriginalLayout==R.layout.dialog_heroes && foreground) {
                        afterReceipt?.invoke()
                    } else {
                        d?.dismiss()
                        if(activeDialog===d)activeDialog=null
                        if(foreground && uiReady)afterReceipt?.invoke()
                    }
                }
            }else if(foreground && uiReady)afterReceipt?.invoke()
        }
    }
    private fun collectNow(p:Plot){
        val r=p.resource?:return
        val snap=snapshot?:return
        if(!uiReady)return
        val hud=findViewById<ViewGroup>(R.id.sceneViewport)
        val source=findViewById<View>(p.slot)
        val dest=findViewById<View>(when(r){"wheat"->R.id.tvTotalWheat;"iron"->R.id.tvTotalIron;else->R.id.tvTotalGold})
        fun pos(v:View)=IntArray(2).also{v.getLocationOnScreen(it)}
        val origin=pos(hud);val start=pos(source);val end=pos(dest)
        val icon=ImageView(this).apply{setImageResource(p.icon);elevation=dp(28).toFloat()}
        hud.addView(icon,androidx.constraintlayout.widget.ConstraintLayout.LayoutParams(dp(30),dp(30)).apply{leftToLeft=0;topToTop=0})
        icon.translationX=(start[0]-origin[0]+source.width/2-dp(15)).toFloat()
        icon.translationY=(start[1]-origin[1]+source.height/2-dp(15)).toFloat()
        icon.animate().translationX((end[0]-origin[0]+dest.width/2-dp(15)).toFloat())
            .translationY((end[1]-origin[1]-dp(6)).toFloat()).scaleX(.55f).scaleY(.55f)
            .setDuration(360L).withEndAction{hud.removeView(icon)}.start()
        sendCity(action("COLLECT_RESOURCE","resource" to r),snap.revision,recover={showFocusedCollection(p)})
    }
    private fun clearCityBuildingActions() {
        cityBuildingMenu?.let{(it.parent as? ViewGroup)?.removeView(it)}
        cityBuildingMenu=null;cityBuildingSelection=null;nextBuildingWindow=null
    }
    override fun dispatchTouchEvent(event:android.view.MotionEvent):Boolean {
        if(useConnectedCity && event.actionMasked==android.view.MotionEvent.ACTION_DOWN) {
            cityBuildingMenu?.let{menu->
                val rect=android.graphics.Rect()
                if(!menu.getGlobalVisibleRect(rect)||!rect.contains(event.rawX.toInt(),event.rawY.toInt())) clearCityBuildingActions()
            }
        }
        return super.dispatchTouchEvent(event)
    }
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if(useConnectedCity && cityBuildingMenu!=null){clearCityBuildingActions();return}
        if(useConnectedCity && BuildConfig.BTT_LIVE_SERVER){moveTaskToBack(true);return}
        super.onBackPressed()
    }
    private fun openCityBuildingService(key:String) {
        when(key) {
            "ROYAL_CAMP"->showOriginalCamp()
        }
    }
    private fun buildingConstruction(key:String)=jobs().firstOrNull{
        it.optString("kind") in setOf("BUILD","HAZM")&&it.optString("target")==key
    }
    private fun showCityBuildingActions(key:String,slot:Int) {
        if(!canSelectBuilding)return
        val menuStart=SystemClock.elapsedRealtime()
        clearCityBuildingActions()
        val p=plots.firstOrNull{it.key==key}
        val s=snapshot?:return
        val level=s.state.getJSONObject("buildings").optInt(key)
        if(level<=0)return
        val revision=s.revision
        val scene=findViewById<androidx.constraintlayout.widget.ConstraintLayout>(R.id.sceneViewport)
        val map=findViewById<View>(R.id.mapContainer)
        val anchor=findViewById<View>(slot)
        if(scene.width<=0||map.height<=0||anchor.width<=0)return
        val build=buildingConstruction(key)
        val work=p?.let{jobFor(it,jobs().filterNot{job->job.optString("kind") in setOf("BUILD","HAZM")})}
        val entries=mutableListOf<BuildingAction>()
        if(p!=null&&p.resource!=null) {
            entries+=BuildingAction(tr("جمع","Collect"),p.icon){
                collectNow(p)
            }
        } else when(key) {
            "CASTLE"->entries+=BuildingAction(tr("القلعة","Castle"),R.drawable.btt_art_castle){showOriginalCastle()}
            "BARRACKS_1","BARRACKS_2","ARCHERY_RANGE"->if(p!=null)entries+=BuildingAction(tr("تدريب","Train"),when(key){"BARRACKS_1"->R.drawable.btt_art_infantry;"BARRACKS_2"->R.drawable.btt_art_cavalry;else->R.drawable.btt_art_archery}){showOriginalTraining(p)}
            "HOSPITAL"->entries+=BuildingAction(tr("علاج","Heal"),R.drawable.btt_art_hospital){showOriginalHospital()}
            "ROYAL_CAMP"->entries+=BuildingAction(tr("القوات","Troops"),R.drawable.btt_art_camp){openCityBuildingService(key)}
        }
        entries+=BuildingAction(if(build!=null)tr("تسريع","Speed up") else tr("ترقية","Upgrade"),if(build!=null)R.drawable.btt_art_speed else R.drawable.btt_art_project){
            if(build!=null)showOriginalSpeedups(build.getString("id"),back={showCityBuildingFocus(key)})
            else showCityBuildingFocus(key)
        }
        entries+=BuildingAction(tr("التفاصيل","Details"),R.drawable.btt_art_governance){showCityBuildingFocus(key,true)}
        if(work!=null&&work!==build&&work.optString("kind") !in setOf("BUILD","HAZM")){
            entries+=BuildingAction(when(work.optString("kind")){"HEAL","HEAL_GROUP"->tr("تسريع العلاج","Heal faster");"PROMOTE"->tr("تسريع القوات","Promotion");else->tr("تسريع التدريب","Train faster")},R.drawable.btt_art_speed){showOriginalSpeedups(work.getString("id"),back={showCityBuildingActions(key,slot)})}
        }
        val menu=LinearLayout(this).apply{
            orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
            setPadding(dp(3),0,dp(3),dp(2))
            elevation=dp(24).toFloat();isClickable=true
        }
        val title=councilName(key)+" • "+tr("مستوى","Lv.")+" $level"
        menu.addView(storeLabel(title,13f,true).apply{setTextColor(0xFFFFD98B.toInt());gravity=Gravity.CENTER;setBackgroundResource(R.drawable.hall_banner);setPadding(dp(16),dp(3),dp(16),dp(3))})
        val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER;layoutDirection=View.LAYOUT_DIRECTION_LTR}
        for((idx,entry) in entries.withIndex()) {
            val tile=LinearLayout(this).apply{
                orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER_HORIZONTAL;isFocusable=true;contentDescription=entry.label
                val bend=if(idx==0||idx==entries.lastIndex)0 else 18
                setPadding(0,dp(bend),0,0)
            }
            tile.addView(ImageView(this).apply{
                setImageResource(entry.art);scaleType=ImageView.ScaleType.FIT_CENTER
                setBackgroundResource(R.drawable.city_action_medallion)
                clipToOutline=true;setPadding(dp(7),dp(7),dp(7),dp(7))
            },LinearLayout.LayoutParams(dp(52),dp(52)))
            tile.addView(storeLabel(entry.label,12f,true).apply{
                gravity=Gravity.CENTER;maxLines=2;minHeight=dp(23);setBackgroundColor(0xC31B1109.toInt())
                setTextColor(0xFFFFE4AA.toInt());setPadding(dp(3),0,dp(3),0)
            })
            tile.safeClick{
                if(uiReady&&snapshot?.revision==revision){clearCityBuildingActions();entry.run()}
                else if(citySending){
                    if(idx!=0 || p?.resource==null){
                        nextBuildingWindow=entry.run
                        for(i in 0 until row.childCount)row.getChildAt(i).alpha=if(row.getChildAt(i)===tile)1f else .5f
                    }else Toast.makeText(this,tr("انتظر اكتمال الجمع السابق","Finish the previous order first"),Toast.LENGTH_SHORT).show()
                }
                else if(uiReady)showCityBuildingActions(key,slot)
            }
            row.addView(tile,LinearLayout.LayoutParams(0,-1,1f).apply{setMargins(dp(2),0,dp(2),0)})
        }
        menu.addView(row,LinearLayout.LayoutParams(-1,-2))
        val scenePos=IntArray(2);scene.getLocationOnScreen(scenePos)
        val mapPos=IntArray(2);map.getLocationOnScreen(mapPos)
        val image=p?.let{anchor.findViewById<CityBuildingImageView>(R.id.imgBuilding)}
        val actual=image?.artworkBounds()
        val point=IntArray(2);(image?:anchor).getLocationOnScreen(point)
        val left=point[0]-scenePos[0]+(actual?.left?:0f)
        val right=point[0]-scenePos[0]+(actual?.right?:anchor.width.toFloat())
        val top=point[1]-scenePos[1]+(actual?.top?:0f)
        val bottom=point[1]-scenePos[1]+(actual?.bottom?:anchor.height.toFloat())
        val width=minOf(scene.width-dp(12),entries.size*dp(83)).coerceAtLeast(1)
        menu.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED))
        val minY=(mapPos[1]-scenePos[1]).coerceAtLeast(0)
        val maxY=(minY+map.height-menu.measuredHeight).coerceAtLeast(minY)
        val x=((left+right-width)/2).toInt().coerceIn(dp(6),(scene.width-width-dp(6)).coerceAtLeast(dp(6)))
        val y=(if(bottom+dp(4)<=maxY)bottom+dp(4) else if(top-menu.measuredHeight-dp(4)>=minY)top-menu.measuredHeight-dp(4) else bottom-menu.measuredHeight*.7f).toInt().coerceIn(minY,maxY)
        scene.addView(menu,androidx.constraintlayout.widget.ConstraintLayout.LayoutParams(width,-2).apply{
            leftToLeft=0
            topToTop=0
            leftMargin=x;topMargin=y
        })
        cityBuildingMenu=menu;cityBuildingSelection=key
        menu.postOnAnimation{LivePerformanceTrace.record("city_menu_frame",SystemClock.elapsedRealtime()-menuStart)}
        menu.alpha=0.35f;menu.animate().alpha(1f).setDuration(110L).start()
    }
    private fun cityFocusArt(key:String):View {
        val map=findViewById<View>(R.id.mapContainer)
        val backdrop=findViewById<ImageView>(R.id.imgSceneBackdrop)
        val p=plots.firstOrNull{it.key==key}
        val image=p?.let{findViewById<View>(it.slot).findViewById<CityBuildingImageView>(R.id.imgBuilding)}
        val art=image?.artworkBounds()
        var scene:android.graphics.Bitmap?=null
        var sprite:android.graphics.Bitmap?=null
        var rect:android.graphics.RectF?=null
        var focus:android.graphics.RectF?=null
        if(map.width>0&&map.height>0)runCatching{
            val scale=minOf(1f,720f/map.width,1280f/map.height)
            val pos=IntArray(2);map.getLocationOnScreen(pos)
            val ground=IntArray(2);backdrop.getLocationOnScreen(ground)
            val bitmap=android.graphics.Bitmap.createBitmap((map.width*scale).toInt().coerceAtLeast(1),(map.height*scale).toInt().coerceAtLeast(1),android.graphics.Bitmap.Config.ARGB_8888)
            val canvas=android.graphics.Canvas(bitmap);canvas.scale(scale,scale)
            canvas.save();canvas.translate((ground[0]-pos[0]).toFloat(),(ground[1]-pos[1]).toFloat());backdrop.draw(canvas);canvas.restore()
            map.draw(canvas)
            scene=bitmap
            if(image!=null&&art!=null&&image.width>0&&image.height>0){
                val selected=android.graphics.Bitmap.createBitmap((image.width*scale).toInt().coerceAtLeast(1),(image.height*scale).toInt().coerceAtLeast(1),android.graphics.Bitmap.Config.ARGB_8888)
                val selectedCanvas=android.graphics.Canvas(selected);selectedCanvas.scale(scale,scale);image.draw(selectedCanvas)
                val offset=IntArray(2);image.getLocationOnScreen(offset)
                val x=(offset[0]-pos[0])*scale;val y=(offset[1]-pos[1])*scale
                rect=android.graphics.RectF(x,y,x+image.width*scale,y+image.height*scale)
                focus=android.graphics.RectF(x+art.left*scale,y+art.top*scale,x+art.right*scale,y+art.bottom*scale)
                sprite=selected
            }
        }
        return CityBuildingFocusArt(this,scene,sprite,rect,focus,requireNotNull(androidx.core.content.ContextCompat.getDrawable(this,councilArt(key)))).apply{
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
    }
    private fun focusHeader(d:GameDialog,key:String,title:String,level:String,back:(()->Unit)?=null,showBuilding:Boolean=true) {
        originalText(d,R.id.cityFocusHeading,title)
        originalText(d,R.id.cityFocusLevel,councilName(key)+" • "+level)
        val host=d.findViewById<FrameLayout>(R.id.cityFocusArt)!!
        if(showBuilding)host.addView(cityFocusArt(key),0,FrameLayout.LayoutParams(-1,-1))
        val rail=d.findViewById<LinearLayout>(R.id.cityFocusResources)!!
        val balances=snapshot?.state?.optJSONObject("resources")
        for((resource,art) in listOf("wheat" to R.drawable.ic_resource_wheat,"iron" to R.drawable.ic_resource_iron,"gold" to R.drawable.ic_resource_gold)){
            val cell=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
            cell.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(24),dp(26)))
            cell.addView(storeLabel(balances?.let{councilNumber(it.optLong(resource))}?:"—",12f,true).apply{maxLines=1})
            rail.addView(cell,LinearLayout.LayoutParams(0,-1,1f))
        }
        if(back!=null)d.findViewById<View>(R.id.btnClose)?.setOnClickListener{if(!busy){d.dismiss();back()}}
    }
    private fun focusLine(parent:LinearLayout,art:Int,label:String,value:String,met:Boolean?=null,run:(()->Unit)?=null):TextView {
        val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL;setBackgroundResource(R.drawable.city_focus_panel);setPadding(dp(7),dp(5),dp(7),dp(5));minimumHeight=dp(43)}
        row.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(dp(34),dp(34)))
        row.addView(storeLabel(label,13f,true).apply{gravity=Gravity.CENTER_VERTICAL;setPadding(dp(5),0,dp(5),0)},LinearLayout.LayoutParams(0,-2,1f))
        val result=storeLabel(value,13f,true).apply{gravity=Gravity.CENTER;setTextColor(when(met){true->0xFF9BE0A7.toInt();false->0xFFFFA393.toInt();null->0xFFF5D99B.toInt()})}
        row.addView(result,LinearLayout.LayoutParams(-2,-2))
        if(run!=null)row.safeClick{if(!busy&&!stale){activeDialog?.dismiss();run()}}
        parent.addView(row,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(3)})
        return result
    }
    private fun showCityBuildingFocus(key:String,details:Boolean=false,back:(()->Unit)?=null) {
        val s=snapshot?:return
        val b=s.derived.optJSONObject("administration")?.let{councilArray(it,"buildings")}?.firstOrNull{it.optString("building")==key}?:return
        val level=b.optInt("level")
        val realm=s.derived.optJSONObject("realmProgress")
        val hazm=if(level>=30&&realm!=null)councilArray(realm,"hazm").firstOrNull{it.optString("building")==key} else null
        val advanced=level>=30
        val next=if(advanced)hazm?.optJSONObject("next") else b
        val current=if(advanced)hazm?.optInt("current")?:0 else level
        val target=if(advanced)next?.optInt("target")?:0 else b.optInt("nextLevel")
        val running=buildingConstruction(key)
        val reopen={showCityBuildingFocus(key,details,back)}
        originalWindow(R.layout.dialog_city_building_focus){d->
            focusHeader(d,key,if(details)tr("تفاصيل المبنى","Building details") else tr("ترقية المبنى","Building upgrade"),if(advanced)tr("حزم","Hazm")+" $current / 10" else tr("مستوى","Level")+" $level",back)
            val body=d.findViewById<LinearLayout>(R.id.cityFocusBody)!!
            val confirm=originalText(d,R.id.cityFocusConfirm,if(details)tr("عرض الترقية","View upgrade") else tr("ترقية","Upgrade"))
            val clock=originalText(d,R.id.cityFocusTime,if(target>current)tr("المستوى التالي","Next level")+" $target" else tr("أقصى مستوى","Maximum level"))
            if(!details&&running==null&&target>current)next?.optLong("durationMs")?.takeIf{it>0L}?.let{clock.text=tr("المستوى التالي","Next level")+" $target • "+timer(it)}
            originalText(d,R.id.cityFocusSection,if(details)tr("خصائص المبنى","Building properties") else tr("المتطلبات والتكلفة","Requirements & cost"))
            
            if(!details&&next!=null&&target>current){
                for(r in councilArray(next,if(advanced)"requirements" else "requirementsStatus")){
                    val dep=r.optString("building");val met=r.optBoolean("met")
                    val label=if(advanced)"${r.optInt("currentNormal")}/${r.optInt("normal")} • "+tr("حزم","H")+" ${r.optInt("currentHazm")}/${r.optInt("hazm")}" else "${r.optInt("current")}/${r.optInt("required")}"
                    focusLine(body,councilArt(dep),councilName(dep),label+if(met)" ✓" else " ✗",met,if(!met&&dep!=key)({showCityBuildingFocus(dep,false,reopen)}) else null)
                }
                if(advanced){
                    next.optJSONObject("research")?.let{r->
                        val met=r.optInt("current")>=r.optInt("required")
                        focusLine(body,R.drawable.btt_art_academy,branchName(r.optString("branch")),"${r.optInt("current")}/${r.optInt("required")} "+if(met)"✓" else "✗",met){showResearch()}
                    }
                    val now=realm?.optInt("level")?:0;val needed=next.optInt("requiredRealm");val met=now>=needed
                    focusLine(body,R.drawable.btt_art_governance,tr("مستوى المملكة","Kingdom level"),"$now/$needed "+if(met)"✓" else "✗",met)
                }else{
                    val requirements=b.optJSONObject("requirements")
                    val research=requirements?.optInt("research")?:0
                    if(research>0){
                        val now=s.state.optJSONObject("research")?.optInt("CONSTRUCTION")?:0
                        focusLine(body,R.drawable.btt_art_academy,tr("بحث البناء","Construction research"),"$now/$research "+if(now>=research)"✓" else "✗",now>=research){showResearch()}
                    }
                    val medals=requirements?.optInt("medals")?:0
                    if(medals>0){
                        val now=s.state.optJSONObject("inventory")?.optInt("DEVELOPMENT_MEDAL")?:0
                        focusLine(body,R.drawable.btt_art_medal,tr("أوسمة التطوير","Development medals"),"$now/$medals "+if(now>=medals)"✓" else "✗",now>=medals)
                    }
                }
                val cost=next.optJSONObject("cost")
                val balances=s.state.optJSONObject("resources")
                for((r,art) in listOf("wheat" to R.drawable.ic_resource_wheat,"iron" to R.drawable.ic_resource_iron,"gold" to R.drawable.ic_resource_gold)){
                    val needed=cost?.optLong(r)?:0L;val owned=balances?.optLong(r)?:0L
                    if(needed>0L)focusLine(body,art,resourceName(r),councilNumber(needed)+if(owned>=needed)" ✓" else " ✗",owned>=needed)
                }
                next.optJSONArray("blockers")?.let{a->for(i in 0 until a.length())body.addView(storeLabel(councilBlocker(a.optString(i)),12f))}
            }
            if(details){
                if(advanced){
                    focusLine(body,R.drawable.btt_art_project,tr("الحزم المكتملة","Completed Hazm"),"$current / 10")
                    if(next!=null){
                        focusLine(body,R.drawable.btt_art_governance,tr("ميزة المستوى التالي","Next level bonus"),"+${next.optInt("bonusPercent")}%")
                        if(next.optInt("storageBonusPercent")>0)focusLine(body,R.drawable.btt_art_granary,tr("ميزة التخزين التالية","Next storage bonus"),"+${next.optInt("storageBonusPercent")}%")
                    }
                }
                for(e in councilArray(b,"effects")){
                    val name=when(e.optString("key")){"POWER"->tr("القوة","Power");"PRODUCTION"->tr("الإنتاج في الساعة","Hourly production");"STORAGE"->tr("التخزين","Storage");"CAMP"->tr("سعة المعسكر","Camp capacity");"TROOP_TIER"->tr("درجة القوات","Troop tier");"HEAL_BATCH"->tr("سعة العلاج","Healing batch");"BUILDING_CAP"->tr("حد المباني","Building cap");else->continue}
                    focusLine(body,councilArt(key),name,String.format(Locale.US,"%,.1f → %,.1f",e.optDouble("current"),e.optDouble("next")))
                }
                plots.firstOrNull{it.key==key}?.let{p->
                    p.resource?.let{r->
                        val pending=s.state.getJSONObject("production").getJSONObject("pending").optLong(r)
                        val capacity=s.derived.optJSONObject("storage")?.optLong(r)?:0L
                        focusLine(body,p.icon,tr("جاهز للجمع","Ready to collect"),councilNumber(pending)+" / "+councilNumber(capacity))
                        if(capacity>0)councilProgress(body,pending,capacity)
                        originalCommandButton(body,tr("جمع المورد","Collect resource")){sendCity(action("COLLECT_RESOURCE","resource" to r),s.revision,d,reopen)}
                        originalCommandButton(body,tr("جمع كل الموارد","Collect all")){sendCity(action("COLLECT"),s.revision,d,reopen)}
                    }
                    if(key in setOf("BARRACKS_1","BARRACKS_2","ARCHERY_RANGE"))originalButton(body,tr("التدريب والترقية","Training & promotion")){showOriginalTraining(p)}
                    if(key=="HOSPITAL")originalButton(body,tr("علاج الجرحى","Treat wounded")){showOriginalHospital()}
                }
                if(key=="CASTLE"){
                    originalButton(body,tr("الزينات","Skins")){showSkins()}
                    originalButton(body,tr("المكافآت","Rewards")){showOriginalCastleRewards()}
                    originalButton(body,tr("الأبحاث","Research")){showResearch()}
                }
                if(key=="ROYAL_CAMP")originalButton(body,tr("المعسكر","Camp")){showOriginalCamp()}
                originalButton(body,tr("خارطة البناء","Construction roadmap")){showAdministration(2)}
                confirm.safeClick{if(!busy&&!stale){d.dismiss();showCityBuildingFocus(key,false,back)}}
            }else if(running!=null){
                originalQueue(d,body,confirm,clock,running,reopen)
            }else if(next!=null&&target>current&&next.optBoolean("ready")){
                if(advanced){
                    val bonus=cityBonus(s,"BUILD")
                    val price=cityWallet(next.optJSONObject("cost"))
                    val expected=price?.let{CityWorkMath.timed(it,next.optLong("durationMs"),bonus)}
                    if(s.state.optString("ruleset")==CityWorkMath.RULESET&&expected!=null){
                        clock.text=tr("المستوى التالي","Next level")+" $target • "+timer(expected.durationMs)
                        confirm.isEnabled=cityWallet(s.state.optJSONObject("resources"))?.canPay(expected.price)==true
                        confirm.safeClick{
                            sendCity(action("UPGRADE_HAZM","building" to key),s.revision,d,reopen)
                        }
                    }else originalQuote(d,confirm,body,{action("UPGRADE_HAZM","building" to key)},{q->
                        q?.optJSONObject("job")?.let{clock.text=timer(it.getLong("endsAtMs")-it.getLong("startsAtMs"))}
                    },reopen)
                }else confirm.safeClick{
                    sendCity(action("UPGRADE_BUILDING","building" to key),s.revision,d,reopen)
                }
            }else{
                confirm.isEnabled=false
                if(target>current){

                    if(jobs().any{it.optString("kind") in setOf("BUILD","HAZM")})originalButton(body,tr("الأعمال الجارية","Active work")){showOperations()}
                }else body.addView(storeLabel(tr("اكتمل تطوير المبنى","Building fully upgraded"),15f,true))
            }
        }
    }
    private fun showFocusedCollection(p:Plot,all:Boolean=false,back:(()->Unit)?=null){
        val s=snapshot?:return;val resource=p.resource?:return
        val pending=s.state.getJSONObject("production").getJSONObject("pending")
        val storage=s.derived.optJSONObject("storage")
        val reopen={showFocusedCollection(p,all,back)}
        originalWindow(R.layout.dialog_city_building_focus){d->
            focusHeader(d,p.key,if(all)tr("جمع الموارد","Collect resources") else tr("جمع المورد","Collect resource"),tr("مستوى","Level")+" "+s.state.getJSONObject("buildings").getInt(p.key),back)
            originalText(d,R.id.cityFocusSection,tr("المخزون المنتج","Produced stock"))
            val body=d.findViewById<LinearLayout>(R.id.cityFocusBody)!!
            val confirm=originalText(d,R.id.cityFocusConfirm,tr("جمع","Collect"))
            val label=originalText(d,R.id.cityFocusTime,tr("الكمية من الخادم","Server-confirmed amount"))
            val resources=if(all)plots.filter{it.resource!=null} else listOf(p)
            var positive=false
            for(plot in resources){
                val r=plot.resource?:continue
                val n=producedHint(s,r);val cap=storage?.optLong(r)?:0L
                if(n>0)positive=true
                focusLine(body,plot.icon,resourceName(r),councilNumber(n)+" / "+councilNumber(cap))
                if(cap>0)councilProgress(body,n,cap)
            }
            label.text=tr("تقدير العرض • يعتمد الخادم الكمية النهائية","Display estimate • server confirms final amount")
            if(positive)confirm.safeClick{
                sendCity(if(all)action("COLLECT") else action("COLLECT_RESOURCE","resource" to resource),s.revision,d,reopen)
            }
            else{confirm.isEnabled=false;body.addView(storeLabel(tr("لا يوجد إنتاج جاهز للجمع","No production ready to collect")))}
            originalButton(body,if(all)tr("جمع هذا المورد فقط","Collect this resource only") else tr("جمع كل الموارد","Collect all")){showFocusedCollection(p,!all,back)}
            originalButton(body,tr("تطوير المبنى","Upgrade building")){showCityBuildingFocus(p.key,false,reopen)}
        }
    }
    private fun cityWallet(obj:JSONObject?):CityWorkPrice? {
        if(obj==null)return null
        val wheat=obj.optLong("wheat",-1L);val iron=obj.optLong("iron",-1L);val gold=obj.optLong("gold",-1L)
        if(minOf(wheat,iron,gold)<0L)return null
        return CityWorkPrice(wheat,iron,gold)
    }
    private fun cityBonus(s:StrategySnapshot,kind:String):Int =
        s.derived.optJSONObject("modifiers")?.optJSONObject("totals")?.optInt(kind,-1)?:-1

    private fun cityPriceText(price:CityWorkPrice,wallet:CityWorkPrice?):String =
        price.resources().filterValues{it>0L}.entries.joinToString("  •  "){(r,n)->
            resourceName(r)+" "+councilNumber(n)+(if((wallet?.resources()?.get(r)?:-1L)<n)" ✗" else "")
        }.ifEmpty{tr("مجاني","Free")}

    private fun bindCityWork(d:GameDialog,s:StrategySnapshot,confirm:TextView,panel:LinearLayout,
                             cost:TextView,clock:TextView,supported:Boolean,request:()->JSONObject?,
                             estimate:(JSONObject)->CityWorkEstimate?,recover:()->Unit):()->Unit{
        val wallet=cityWallet(s.state.optJSONObject("resources"))
        if(!supported||wallet==null){
            return originalQuote(d,confirm,panel,request,{q->
                cost.text=q?.optJSONObject("balanceDelta")?.let{delta->
                    listOf("wheat","iron","gold").joinToString(" • "){r->resourceName(r)+" "+councilNumber(-delta.optLong(r))}
                }?:tr("بانتظار التكلفة المعتمدة","Awaiting confirmed cost")
                clock.text=q?.optJSONObject("job")?.let{timer(it.getLong("endsAtMs")-it.getLong("startsAtMs"))}?:""
            },recover)
        }
        val render:()->Unit={
            val cmd=request()
            val q=cmd?.let(estimate)
            cost.text=q?.let{cityPriceText(it.price,wallet)}?:tr("اختر عدداً صالحاً","Select a valid amount")
            clock.text=q?.let{timer(it.durationMs)}?:""
            confirm.isEnabled=q!=null&&wallet.canPay(q.price)
        }
        confirm.safeClick{
            val cmd=request()
            val q=cmd?.let(estimate)
            if(cmd!=null&&q!=null&&wallet.canPay(q.price))sendCity(cmd,s.revision,d,recover)
            else render()
        }
        render()
        return render
    }

    private fun showFocusedPromotion(p:Plot,sourceTier:Int,quantity:Int=1){
        val s=snapshot?:return
        val t=when(p.key){"BARRACKS_1"->"INFANTRY";"ARCHERY_RANGE"->"ARCHER";else->"CAVALRY"}
        val row=s.derived.optJSONObject("modernization")?.let{councilArray(it,"rows")}?.firstOrNull{it.optString("troop")==t}?:return
        val target=row.optInt("targetTier")
        val available=councilArray(row,"available").firstOrNull{it.optInt("tier")==sourceTier}?.optInt("count")?:0
        val limit=minOf(available,row.optInt("limit"))
        val running=jobs().firstOrNull{it.optString("kind") in setOf("TRAIN","PROMOTE")&&it.optString("target").substringBefore(':')==t}
        if(running!=null||sourceTier !in 1 until target||limit<=0){showFocusedTraining(p);return}
        val art=when(t){"INFANTRY"->R.drawable.btt_art_infantry;"CAVALRY"->R.drawable.btt_art_cavalry;else->R.drawable.btt_art_archery}
        val reopen={showFocusedPromotion(p,sourceTier,quantity)}
        originalWindow(R.layout.dialog_city_building_focus){d->
            focusHeader(d,p.key,tr("ترقية القوات","Troop promotion"),tr("مستوى","Level")+" "+s.state.getJSONObject("buildings").getInt(p.key),{showFocusedTraining(p)})
            originalText(d,R.id.cityFocusSection,tr("ترقية الجنود الموجودين","Promote existing troops"))
            val body=d.findViewById<LinearLayout>(R.id.cityFocusBody)!!
            focusLine(body,art,troopName(t),"T$sourceTier → T$target")
            focusLine(body,art,tr("المتاح للترقية","Available for promotion"),councilNumber(limit.toLong()))
            val comparison=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER}
            fun portrait(tier:Int):LinearLayout=LinearLayout(this).apply{
                orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
                addView(ImageView(this@CitySceneActivity).apply{
                    setImageBitmap(rankPortrait(t,tier-1));scaleType=ImageView.ScaleType.CENTER_INSIDE
                },LinearLayout.LayoutParams(dp(82),dp(82)))
                addView(storeLabel(tr("الدرجة","Tier")+" "+tier,13f,true))
            }
            comparison.addView(portrait(sourceTier),LinearLayout.LayoutParams(0,-2,1f))
            comparison.addView(storeLabel("→",24f,true))
            comparison.addView(portrait(target),LinearLayout.LayoutParams(0,-2,1f))
            body.addView(comparison)
            val bonus=cityBonus(s,"TRAIN")
            val wallet=cityWallet(s.state.optJSONObject("resources"))
            val supported=s.state.optString("ruleset")==CityWorkMath.RULESET&&bonus in 0..100
            val unit=CityWorkMath.promote(t,sourceTier,target,1,bonus)
            val affordable=if(supported&&unit!=null&&wallet!=null)wallet.affordable(unit.price,limit) else limit
            var change:()->Unit={}
            val amount=originalQuantity(body,{affordable}){change()}
            val seek=android.widget.SeekBar(this).apply{max=(affordable-1).coerceAtLeast(0);isEnabled=affordable>0}
            body.addView(seek,LinearLayout.LayoutParams(-1,dp(40)))
            seek.setOnSeekBarChangeListener(object:android.widget.SeekBar.OnSeekBarChangeListener{
                override fun onStartTrackingTouch(s:android.widget.SeekBar){}
                override fun onStopTrackingTouch(s:android.widget.SeekBar){}
                override fun onProgressChanged(s:android.widget.SeekBar,progress:Int,fromUser:Boolean){if(fromUser&&!busy)amount.setText((progress+1).toString())}
            })
            amount.addTextChangedListener(object:TextWatcher{
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){seek.progress=((s?.toString()?.toIntOrNull()?:1)-1).coerceIn(0,seek.max)}
                override fun afterTextChanged(s:Editable?){}
            })
            val confirm=originalText(d,R.id.cityFocusConfirm,tr("ترقية القوات","Promote"))
            val clock=originalText(d,R.id.cityFocusTime,"")
            val cost=storeLabel("",13f,true);body.addView(cost)
            change=bindCityWork(d,s,confirm,body,cost,clock,supported,{
                val n=amount.text.toString().toIntOrNull()
                if(n!=null&&n in 1..limit)action("PROMOTE","troop" to t,"tier" to sourceTier,"toTier" to target,"amount" to n) else null
            },{cmd->CityWorkMath.promote(t,sourceTier,target,cmd.getInt("amount"),bonus)},
                {showFocusedPromotion(p,sourceTier,amount.text.toString().toIntOrNull()?:1)})
            amount.setText(quantity.coerceIn(1,affordable.coerceAtLeast(1)).toString())
            change()
        }
    }
    private val rankSheet by lazy {
        requireNotNull(android.graphics.BitmapFactory.decodeResource(resources,R.drawable.city_troop_ranks))
    }
    private val rankPortraitCache=android.util.LruCache<String,android.graphics.Bitmap>(30)
    private fun rankPortrait(type:String,index:Int):android.graphics.Bitmap{
        val key="$type:$index"
        rankPortraitCache.get(key)?.let{return it}
        val sheet=rankSheet
        val row=when(type){"INFANTRY"->0;"CAVALRY"->2;else->4}+index/5
        val cell=sheet.width/5
        val bitmap=android.graphics.Bitmap.createBitmap(sheet,index%5*cell+2,row*cell+2,cell-4,cell-4)
        rankPortraitCache.put(key,bitmap)
        return bitmap
    }
    private fun showFocusedTraining(p:Plot,preferred:Int=-1,quantity:Int=1) {
        val s=snapshot?:return
        val t=when(p.key){"BARRACKS_1"->"INFANTRY";"ARCHERY_RANGE"->"ARCHER";else->"CAVALRY"}
        val row=s.derived.optJSONObject("modernization")?.let{councilArray(it,"rows")}?.firstOrNull{it.optString("troop")==t}?:return
        val limit=minOf(row.optJSONObject("training")?.optInt("limit")?:0,s.derived.getJSONObject("camp").optLong("free").coerceIn(0,10000).toInt())
        val tiers=s.derived.getJSONObject("troopCatalog").getJSONArray(t)
        val unlocked=(0 until tiers.length()).filter{tiers.getJSONObject(it).optBoolean("unlocked")}
        val troops=s.state.getJSONObject("troops")
        val ready=troops.keys().asSequence().filter{it.startsWith("$t:")}.sumOf{troops.getJSONObject(it).optLong("available")}
        val running=jobs().firstOrNull{it.optString("kind") in setOf("TRAIN","PROMOTE")&&it.optString("target").substringBefore(':')==t}
        val art=when(t){"INFANTRY"->R.drawable.btt_art_infantry;"CAVALRY"->R.drawable.btt_art_cavalry;else->R.drawable.btt_art_archery}
        val reopen={showFocusedTraining(p)}
        originalWindow(R.layout.dialog_city_building_focus){d->
            focusHeader(d,p.key,tr("تدريب القوات","Troop training"),tr("مستوى","Level")+" "+s.state.getJSONObject("buildings").getInt(p.key),showBuilding=false)
            originalText(d,R.id.cityFocusSection,tr("اختيار درجة القوات","Choose troop tier"))
            val body=d.findViewById<LinearLayout>(R.id.cityFocusBody)!!
            val confirm=originalText(d,R.id.cityFocusConfirm,tr("تدريب","Train"))
            val clock=originalText(d,R.id.cityFocusTime,"")
            focusLine(body,art,tr("القوات الجاهزة","Ready troops"),councilNumber(ready))
            focusLine(body,R.drawable.btt_art_camp,tr("سعة التدريب المتاحة","Available batch capacity"),councilNumber(limit.toLong()))
            var selected=preferred.takeIf{it in unlocked}?:unlocked.lastOrNull()?:-1
            var change:()->Unit={}
            val header=d.findViewById<FrameLayout>(R.id.cityFocusArt)!!
            val portraits=List(minOf(10,tiers.length())){rankPortrait(t,it)}
            val portrait=ImageView(this).apply{
                scaleType=ImageView.ScaleType.FIT_CENTER
                setBackgroundColor(0xB2110A06.toInt())
            }
            header.addView(portrait,0,FrameLayout.LayoutParams(-1,-1).apply{topMargin=dp(48)})
            val rail=android.widget.HorizontalScrollView(this).apply{isHorizontalScrollBarEnabled=false}
            val cards=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
            rail.addView(cards)
            body.addView(rail,0,LinearLayout.LayoutParams(-1,dp(84)))
            val stats=storeLabel("",13f,true)
            body.addView(stats,1)
            fun update(){
                for(i in portraits.indices)cards.getChildAt(i).background=royalTileBackground(i==selected)
                if(selected in portraits.indices){
                    portrait.setImageBitmap(portraits[selected])
                    val unit=tiers.getJSONObject(selected)
                    portrait.contentDescription=troopName(t)+" "+(selected+1)
                    stats.text=listOf(tr("هجوم","ATK") to "attack",tr("دفاع","DEF") to "defense",
                        tr("حياة","HP") to "health",tr("سرعة","Speed") to "speed").joinToString("  •  "){(name,k)->name+" "+unit.optInt(k)}
                }else stats.text=tr("لا توجد درجة مفتوحة","No unlocked tier")
            }
            for(i in portraits.indices){
                val tier=tiers.getJSONObject(i)
                val tile=LinearLayout(this).apply{
                    orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;isFocusable=true
                    contentDescription=if(i in unlocked)tr("الدرجة","Tier")+" "+(i+1) else tierRequirement(tier)
                }
                val thumb=ImageView(this).apply{setImageBitmap(portraits[i]);alpha=if(i in unlocked)1f else .48f}
                tile.addView(thumb,LinearLayout.LayoutParams(dp(52),dp(52)))
                tile.addView(storeLabel(if(i in unlocked)(i+1).toString() else tr("مقفل","Locked"),11f,true))
                tile.safeClick{
                    if(i !in unlocked)stats.text=tierRequirement(tier)
                    else if(running==null){selected=i;update();change()}
                }
                cards.addView(tile,LinearLayout.LayoutParams(dp(64),-1).apply{setMargins(dp(2),0,dp(2),0)})
            }
            update()
            rail.post{if(selected in portraits.indices){
                val chosen=cards.getChildAt(selected)
                rail.scrollTo((chosen.left+chosen.right-rail.width)/2,0)
            }}
            val seek=android.widget.SeekBar(this).apply{max=(limit-1).coerceAtLeast(0);isEnabled=running==null&&limit>0;contentDescription=tr("عدد الجنود","Troop quantity")}
            body.addView(seek,LinearLayout.LayoutParams(-1,dp(36)))
            val terms=row.getJSONObject("training")
            val wallet=s.state.getJSONObject("resources")
            fun affordable():Int{
                val price=TrainingEstimate.forDisplay(t,selected+1,1,row.optInt("targetTier"),terms)?:return 0
                var cap=limit.toLong()
                for((k,v) in price.cost)if(v>0L)cap=minOf(cap,wallet.optLong(k)/v)
                return cap.toInt()
            }
            val amount=originalQuantity(body,{affordable().coerceAtLeast(1)}){change()}
            seek.setOnSeekBarChangeListener(object:android.widget.SeekBar.OnSeekBarChangeListener{
                override fun onStartTrackingTouch(s:android.widget.SeekBar){}
                override fun onStopTrackingTouch(s:android.widget.SeekBar){}
                override fun onProgressChanged(s:android.widget.SeekBar,progress:Int,fromUser:Boolean){if(fromUser&&!busy)amount.setText((progress+1).toString())}
            })
            amount.addTextChangedListener(object:TextWatcher{
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){seek.progress=((s?.toString()?.toIntOrNull()?:1)-1).coerceIn(0,seek.max)}
                override fun afterTextChanged(s:Editable?){}
            })
            val cost=storeLabel("",13f,true)
            body.addView(cost,2)
            if(running==null){
                body.removeView(seek)
                body.addView(seek,3,LinearLayout.LayoutParams(-1,dp(44)))
                val quantityBar=amount.parent as View
                body.removeView(quantityBar)
                body.addView(quantityBar,4)
            }
            if(running!=null){amount.isEnabled=false;originalQueue(d,body,confirm,clock,running,reopen)}
            else if(limit<=0||unlocked.isEmpty()){amount.isEnabled=false;confirm.isEnabled=false;cost.text=tr("لا توجد سعة تدريب متاحة","No training capacity available")}
            else {
                fun request():JSONObject?{
                    val n=amount.text.toString().toIntOrNull()?:return null
                    if(n !in 1..limit || selected !in unlocked)return null
                    return action("TRAIN","troop" to t,"tier" to selected+1,"amount" to n)
                }
                change={
                    val cmd=request()
                    val price=cmd?.let{TrainingEstimate.forDisplay(t,selected+1,it.getInt("amount"),row.optInt("targetTier"),terms)}
                    confirm.isEnabled=price!=null && price.cost.all{(k,v)->wallet.optLong(k)>=v}
                    cost.text=price?.cost?.filterValues{it>0L}?.map{(k,v)->resourceName(k)+" "+councilNumber(v)+if(wallet.optLong(k)<v)" ✗" else ""}?.joinToString("  •  ")
                        ?:tr("تحقق من العدد وبيانات التدريب","Check quantity and training data")
                    clock.text=price?.let{timer(it.time)+"   •   "+tr("الحد المتاح","Available")+" "+affordable()}?:""
                }
                confirm.safeClick{
                    request()?.let{cmd->sendCity(cmd,s.revision,d,recover={showFocusedTraining(p,selected,cmd.getInt("amount"))})}
                }
                amount.setText(quantity.coerceIn(1,limit).toString())
                change()
            }
            val highest=row.optInt("targetTier")
            if(running==null)for(stack in councilArray(row,"available")){
                val tier=stack.optInt("tier");val count=minOf(stack.optInt("count"),row.optInt("limit"))
                if(count>0&&tier in 1 until highest)originalButton(body,tr("ترقية","Promote")+" T$tier → T$highest • "+councilNumber(count.toLong())){
                    showFocusedPromotion(p,tier)
                }
            }
            originalButton(body,tr("تطوير الثكنة","Upgrade barracks")){showCityBuildingFocus(p.key,false,reopen)}
            originalButton(body,tr("المعسكر","Camp")){showOriginalCamp()}
            if(cityRoute!=null)originalButton(body,tr("إدارة التدريب والترقية والعلاج","Personnel operations")){openShared(PreviewCityRoute.Section.PERSONNEL)}
        }
    }
    private fun showFocusedHospital(preferred:String="",quantity:Int=1){
        val s=snapshot?:return
        val hospital=s.derived.optJSONObject("hospital")?:return
        val troops=s.state.getJSONObject("troops")
        val limit=minOf(hospital.optInt("limit").coerceIn(0,10000),hospital.optLong("capacity").coerceIn(0,10000).toInt())
        val options=troops.keys().asSequence().sorted().mapNotNull{k->
            val n=troops.getJSONObject(k).optInt("wounded");val tier=k.substringAfter(':').toIntOrNull()?:return@mapNotNull null
            if(n>0&&limit>0)LiveCommandChoice(troopName(k.substringBefore(':'))+" T$tier • $n",action("HEAL","troop" to k.substringBefore(':'),"tier" to tier),minOf(n,limit)) else null
        }.toMutableList()
        for(q in councilArray(hospital,"options"))if(q.optBoolean("eligible")&&q.optInt("max")>0){
            val priority=q.optString("priority")
            val name=when(priority){"FAST"->tr("الأسرع علاجاً","Fastest");"ELITE"->tr("الأعلى قوة","Elite");else->tr("علاج متوازن","Balanced")}
            options.add(LiveCommandChoice(name,action("HEAL_GROUP","priority" to priority),q.optInt("max")))
        }
        val active=hospital.optJSONObject("active")
        val bonus=cityBonus(s,"HEAL")
        val wallet=cityWallet(s.state.optJSONObject("resources"))
        val woundedStacks=troops.keys().asSequence().associateWith{k->troops.getJSONObject(k).optInt("wounded")}
        fun treatmentKey(cmd:JSONObject)=if(cmd.optString("type")=="HEAL_GROUP")cmd.optString("priority")
            else cmd.optString("troop")+":"+cmd.optInt("tier")
        val groupMatches=wallet!=null&&councilArray(hospital,"options").filter{it.optBoolean("eligible")&&it.optInt("max")>0}.all{row->
            val local=CityWorkMath.group(woundedStacks,wallet,row.optString("priority"),row.optInt("max"),limit,bonus)
            val units=row.optJSONObject("units")
            local!=null&&units!=null&&local.work.price==cityWallet(row.optJSONObject("cost"))&&
                local.work.durationMs==row.optLong("effectiveMs")&&local.units.keys==units.keys().asSequence().toSet()&&
                local.units.all{(k,n)->units.optInt(k)==n}
        }
        val supported=s.state.optString("ruleset")==CityWorkMath.RULESET&&bonus in 0..100&&groupMatches
        val reopen={showFocusedHospital(preferred,quantity)}
        originalWindow(R.layout.dialog_city_building_focus){d->
            focusHeader(d,"HOSPITAL",tr("علاج القوات","Troop treatment"),tr("مستوى","Level")+" "+s.state.getJSONObject("buildings").getInt("HOSPITAL"))
            originalText(d,R.id.cityFocusSection,tr("الجرحى والعلاج","Wounds & treatment"))
            val body=d.findViewById<LinearLayout>(R.id.cityFocusBody)!!
            val confirm=originalText(d,R.id.cityFocusConfirm,tr("علاج","Heal"))
            val clock=originalText(d,R.id.cityFocusTime,"")
            focusLine(body,R.drawable.btt_art_hospital,tr("السعة","Capacity"),councilNumber(hospital.optLong("capacity")))
            focusLine(body,R.drawable.btt_art_hospital,tr("قيد العلاج","Healing"),councilNumber(hospital.optLong("healing")))
            focusLine(body,R.drawable.btt_art_hospital,tr("الانتظار","Overflow"),councilNumber(hospital.optLong("overflow")))
            for((type,art) in listOf("INFANTRY" to R.drawable.btt_art_infantry,"CAVALRY" to R.drawable.btt_art_cavalry,"ARCHER" to R.drawable.btt_art_archery)){
                val wounded=troops.keys().asSequence().filter{it.startsWith("$type:")}.sumOf{troops.getJSONObject(it).optLong("wounded")}
                focusLine(body,art,troopName(type),councilNumber(wounded))
            }
            var selected=options.indexOfFirst{treatmentKey(it.action)==preferred}.coerceAtLeast(0)
            var change:()->Unit={}
            if(active!=null)originalQueue(d,body,confirm,clock,active,reopen)
            else if(options.isEmpty()){confirm.isEnabled=false;body.addView(storeLabel(tr("لا توجد وحدات مصابة مسجلة","No wounded units recorded")))}
            else{
                val rail=android.widget.HorizontalScrollView(this).apply{isHorizontalScrollBarEnabled=false}
                val cards=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL}
                rail.addView(cards);body.addView(rail,LinearLayout.LayoutParams(-1,-2))
                fun maximum():Int{
                    val choice=options[selected]
                    if(!supported||wallet==null||choice.action.optString("type")=="HEAL_GROUP")return choice.max
                    val unit=CityWorkMath.heal(choice.action.optString("troop"),choice.action.optInt("tier"),1,bonus)
                    return unit?.let{wallet.affordable(it.price,choice.max)}?:0
                }
                val countInput=originalQuantity(body,{maximum()}){change()}
                val seek=android.widget.SeekBar(this)
                body.addView(seek,LinearLayout.LayoutParams(-1,dp(40)))
                val chosen=storeLabel("",13f,true);body.addView(chosen)
                fun refreshChoice(){
                    for(i in 0 until cards.childCount)cards.getChildAt(i).background=royalTileBackground(i==selected)
                    chosen.text=options[selected].label+" • "+tr("الحد المتاح","Available")+" "+maximum()
                    seek.max=(maximum()-1).coerceAtLeast(0);seek.isEnabled=maximum()>0
                    val n=countInput.text.toString().toIntOrNull()?:1
                    if(n>maximum().coerceAtLeast(1))countInput.setText(maximum().coerceAtLeast(1).toString())
                    seek.progress=((countInput.text.toString().toIntOrNull()?:1)-1).coerceIn(0,seek.max)
                    change()
                }
                for((index,choice) in options.withIndex()){
                    val cmd=choice.action
                    val tile=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;setPadding(dp(4),dp(4),dp(4),dp(4))}
                    val img=ImageView(this).apply{
                        if(cmd.optString("type")=="HEAL_GROUP"||cmd.optString("troop")=="SIEGE")setImageResource(R.drawable.btt_art_hospital)
                        else setImageBitmap(rankPortrait(cmd.optString("troop"),cmd.optInt("tier").coerceIn(1,10)-1))
                        scaleType=ImageView.ScaleType.CENTER_INSIDE
                    }
                    tile.addView(img,LinearLayout.LayoutParams(dp(52),dp(52)))
                    tile.addView(storeLabel(choice.label,11f,true).apply{maxLines=2})
                    cards.addView(tile,LinearLayout.LayoutParams(dp(105),-2).apply{marginEnd=dp(3)})
                    tile.safeClick{if(!busy){selected=index;refreshChoice()}}
                }
                seek.setOnSeekBarChangeListener(object:android.widget.SeekBar.OnSeekBarChangeListener{
                    override fun onStartTrackingTouch(s:android.widget.SeekBar){}
                    override fun onStopTrackingTouch(s:android.widget.SeekBar){}
                    override fun onProgressChanged(s:android.widget.SeekBar,progress:Int,fromUser:Boolean){if(fromUser&&!busy)countInput.setText((progress+1).toString())}
                })
                countInput.addTextChangedListener(object:TextWatcher{
                    override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
                    override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){seek.progress=((s?.toString()?.toIntOrNull()?:1)-1).coerceIn(0,seek.max)}
                    override fun afterTextChanged(s:Editable?){}
                })
                val cost=storeLabel("",13f,true);body.addView(cost)
                change=bindCityWork(d,s,confirm,body,cost,clock,supported,{
                    val option=options.getOrNull(selected);val n=countInput.text.toString().toIntOrNull()
                    if(option!=null&&n!=null&&n in 1..option.max)JSONObject(option.action.toString()).put("amount",n) else null
                },{cmd->
                    if(cmd.optString("type")=="HEAL_GROUP"&&wallet!=null)
                        CityWorkMath.group(woundedStacks,wallet,cmd.getString("priority"),cmd.getInt("amount"),limit,bonus)?.work
                    else CityWorkMath.heal(cmd.optString("troop"),cmd.optInt("tier"),cmd.getInt("amount"),bonus)
                },{showFocusedHospital(treatmentKey(options[selected].action),countInput.text.toString().toIntOrNull()?:1)})
                countInput.setText(quantity.coerceIn(1,maximum().coerceAtLeast(1)).toString())
                refreshChoice()
                rail.post{val c=cards.getChildAt(selected);rail.scrollTo((c.left+c.right-rail.width)/2,0)}
            }
            originalButton(body,tr("تطوير دار الشفاء","Upgrade hospital")){showCityBuildingFocus("HOSPITAL",false,reopen)}
            if(cityRoute!=null)originalButton(body,tr("إدارة التدريب والعلاج","Personnel operations")){openShared(PreviewCityRoute.Section.PERSONNEL)}
        }
    }
    private fun openPlot(p: Plot, legacyMenu: Boolean = false) {
        if (!canSelectBuilding) return
        if(BuildConfig.BTT_LIVE_SERVER){
            if(legacyMenu)showCityBuildingFocus(p.key,true) else showCityBuildingActions(p.key,p.slot)
            return
        }
        val s = requireNotNull(snapshot).state
        val level = s.getJSONObject("buildings").getInt(p.key)
        val upgrade = tr("تطوير المبنى", "Upgrade building")
        val entries = mutableListOf<Pair<String, () -> Unit>>()
        val running = jobFor(p)
        val req = requireNotNull(snapshot).derived.optJSONObject("buildingRequirements")?.optJSONObject(p.key)
        val details = mutableListOf<String>()
        val requirements = req?.optJSONObject("buildings")
        if (requirements != null) for (k in requirements.keys()) {
            val target = requirements.optInt(k); val current = s.getJSONObject("buildings").optInt(k)
            val name = plots.firstOrNull { it.key == k }?.let { tr(it.ar, it.en) } ?: if (k == "ROYAL_CAMP") tr("المعسكر", "Camp") else k
            details.add("${if(current >= target) "✓" else "•"} $name: $current/$target")
        }
        if ((req?.optInt("research") ?: 0) > 0) details.add(tr("بحث البناء", "Construction research") + ": ${s.getJSONObject("research").optInt("CONSTRUCTION")}/${req?.optInt("research")}")
        if ((req?.optInt("medals") ?: 0) > 0) details.add(tr("وسام التطوير", "Development medal") + ": ${s.getJSONObject("inventory").optInt("DEVELOPMENT_MEDAL")}/${req?.optInt("medals")}")
        if (level >= 30) details.add(tr("المستوى 30 • الحزم ", "Level 30 • Hazm ")+ (s.optJSONObject("hazm")?.optInt(p.key)?:0))
        
        if (running != null) { entries.add(tr("تسريع العملية", "Speed up job") to { speedups(running) }); entries.add(tr("إلغاء العملية • استرجاع نصف الموارد", "Cancel • half resource refund") to { quote(action("CANCEL_JOB", "jobId" to running.getString("id")), tr("إلغاء العملية", "Cancel job")) }) }
        else if(level<30) entries.add(upgrade to { showCouncilBuilding(p.key){openPlot(p)} })
        else entries.add(tr("ترقية الحزم","Hazm upgrade") to {showHazm(p.key)})
        p.resource?.let { k ->
            val pending=s.getJSONObject("production").getJSONObject("pending").optLong(k)
            val cap=requireNotNull(snapshot).derived.optJSONObject("storage")?.optLong(k)?:level*5000L
            details.add("${tr("المخزون الجاهز للجمع","Ready to collect")}: $pending/$cap")
            entries.add(tr("جمع المورد", "Collect resource") to { quote(action("COLLECT_RESOURCE","resource" to k),tr("جمع المورد","Collect resource")) })
            entries.add(tr("جمع جميع الموارد", "Collect all resources") to { quote(action("COLLECT"), tr("جمع جميع الموارد", "Collect all resources")) })
        }
        if(p.key=="CASTLE")entries.add(tr("مجلس إدارة المملكة","Kingdom council") to {showAdministration()})
        if (p.key in setOf("BARRACKS_1", "BARRACKS_2", "ARCHERY_RANGE")) entries.add(tr("تدريب", "Train") to { train(p) })
        if (p.key == "HOSPITAL") entries.add(tr("علاج", "Heal") to { heal() })
        if(cityRoute!=null && p.key in setOf("BARRACKS_1","BARRACKS_2","ARCHERY_RANGE","HOSPITAL"))
            entries.add(tr("قيادة التدريب والترقية والعلاج","Personnel operations") to {openShared(PreviewCityRoute.Section.PERSONNEL)})
        royalChoices("${tr(p.ar,p.en)} • $level", entries,p.sprite,details.joinToString("\n"))
    }
    private fun troopName(t: String): String = when(t) { "INFANTRY" -> tr("مشاة", "Infantry"); "CAVALRY" -> tr("فرسان", "Cavalry"); "ARCHER" -> tr("رماة", "Archers"); else -> tr("حصار", "Siege") }
    private fun train(p: Plot) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalTraining(p);return}
        val types = when(p.key) { "BARRACKS_1" -> listOf("INFANTRY"); "ARCHERY_RANGE" -> listOf("ARCHER"); else -> listOf("CAVALRY") }
        choices(tr("نوع الوحدة", "Unit type"), types.map { t -> troopName(t) to {
            val level = requireNotNull(snapshot).state.getJSONObject("buildings").getInt(p.key)
            val queueCapacity = when { level<5 -> 500; level<10 -> 1000; level<15 -> 2500; level<25 -> 5000; else -> 10000 }
            val free = requireNotNull(snapshot).derived.getJSONObject("camp").optLong("free").coerceIn(0,10000).toInt()
            val maxTrain = minOf(queueCapacity,free)
            val rows=requireNotNull(snapshot).derived.getJSONObject("troopCatalog").getJSONArray(t)
            royalChoices(tr("درجات القوات", "Troop tiers"),(1..10).map { tier -> val stats=rows.getJSONObject(tier-1); "T$tier • ATK ${stats.getInt("attack")} • DEF ${stats.getInt("defense")} • HP ${stats.getInt("health")}\n"+if(stats.optBoolean("unlocked")) tr("متاح","Unlocked") else tierRequirement(stats) }.mapIndexed { i, label -> label to { if(!rows.getJSONObject(i).optBoolean("unlocked")) Toast.makeText(this,tierRequirement(rows.getJSONObject(i)),Toast.LENGTH_LONG).show() else if(maxTrain==0) Toast.makeText(this,tr("المعسكر ممتلئ","Camp is full"),Toast.LENGTH_SHORT).show() else quantity("TRAIN",t,i+1,maxTrain) } })
        } })
    }
    private fun tierRequirement(stats:JSONObject):String {
        val h=stats.optInt("requiredHazm");val l=stats.optInt("requiredNormal")
        return if(h>0) tr("يتطلب الثكنة مستوى $l • حزم $h", "Requires barracks level $l • Hazm $h") else tr("يتطلب ثكنة مستوى $l", "Requires barracks level $l")
    }
    private fun quantity(type: String, troop: String, tier: Int, max: Int, toTier: Int? = null) {
        val edit = EditText(this).apply { inputType = android.text.InputType.TYPE_CLASS_NUMBER; setText("1"); hint = "1–$max" }
        val title = "${when(type) { "TRAIN" -> tr("تدريب", "Train"); "PROMOTE" -> tr("ترقية القوات", "Promote"); else -> tr("علاج", "Heal") }} ${troopName(troop)} T$tier" + (toTier?.let { " → T$it" } ?: "")
        if (BuildConfig.BTT_LIVE_SERVER) {
            val a = action(type,"troop" to troop,"tier" to tier)
            if(type=="PROMOTE" && toTier!=null)a.put("toTier",toTier)
            showLiveCommand(title,listOf(LiveCommandChoice(title,a,max)),after={if(type=="PROMOTE")showCamp()})
            return
        }
        dialog(AlertDialog.Builder(this).setTitle(title).setView(edit).setNegativeButton(tr("إلغاء", "Cancel"), null).setPositiveButton(tr("معاينة", "Preview")) { _, _ ->
            val count = edit.text.toString().toIntOrNull()
            if (count != null && count in 1..max) { val request=action(type, "troop" to troop, "tier" to tier, "amount" to count); if(type=="PROMOTE" && toTier!=null)request.put("toTier",toTier); quote(request,title) { if(type=="PROMOTE")showCamp() } }
            else Toast.makeText(this, tr("عدد غير صالح", "Invalid amount"), Toast.LENGTH_SHORT).show()
        })
    }
    private fun heal(plot: Plot? = null) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalHospital();return}
        val troops = requireNotNull(snapshot).state.getJSONObject("troops")
        val hospital=requireNotNull(snapshot).derived.optJSONObject("hospital")
        val groups=mutableListOf<Pair<String,()->Unit>>()
        val options=hospital?.optJSONArray("options")
        if(options!=null)for(i in 0 until options.length()){
            val q=options.getJSONObject(i);val policy=q.optString("priority");val n=q.optInt("max")
            val label=when(policy){"FAST"->tr("الأسرع علاجًا","Fastest recovery");"ELITE"->tr("الأعلى قوة","Highest power");else->tr("علاج متوازن","Balanced treatment")}
            if(q.optBoolean("eligible")&&n>0)groups.add((label+" • "+n) to {quote(action("HEAL_GROUP","priority" to policy,"amount" to n),label){heal()}})
        }
        val entries = troops.keys().asSequence().mapNotNull { key ->
            val n = troops.getJSONObject(key).getInt("wounded"); val t = key.substringBefore(':'); val tier = key.substringAfter(':').toIntOrNull() ?: return@mapNotNull null
            if (n > 0) ("${troopName(t)} T$tier • $n" to { quantity("HEAL", t, tier, minOf(n,10000)) }) else null
        }.toList()
        if (entries.isEmpty() && hospital?.optJSONObject("active")==null) dialog(AlertDialog.Builder(this).setMessage(tr("لا توجد وحدات مصابة مسجلة", "No wounded units recorded")).setPositiveButton(tr("إغلاق", "Close"), null))
        else {
            if(hospital?.optJSONObject("active")!=null)groups.add(tr("العملية الجارية","Active treatment") to {showOperations()})
            val summary=if(hospital!=null)tr("السعة","Ward capacity")+" "+hospital.optLong("capacity")+" • "+tr("انتظار","Overflow")+" "+hospital.optLong("overflow")+" • "+tr("العلاج","Treatment")+" "+hospital.optLong("healing") else ""
            royalChoices(tr("دار الشفاء", "Hospital"), groups+entries,R.drawable.btt_art_hospital,summary)
        }
    }
    private fun itemGroup(k:String):Int=when {k.startsWith("SPEED_")->0;k.startsWith("VIP_")||k.startsWith("SHIELD_")->1;k.endsWith("XP_BOOK")->2;else->3}
    private fun groupName(g:Int):String=when(g){0->tr("التسريعات","Speedups");1->tr("VIP والحماية","VIP & protection");2->tr("كتب الخبرة","Experience books");else->tr("مواد التطوير","Development materials")}
    private fun groupIcon(g:Int):Int=when(g){0->R.drawable.btt_art_speed;1->R.drawable.btt_art_shield;2->R.drawable.btt_art_xp;else->R.drawable.btt_art_forge}
    private fun royalTabs(labels:List<String>,selected:Int,onSelect:(Int)->Unit):View {
        val rail=android.widget.HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled=false; isFillViewport=true }
        val tabs=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; setPadding(dp(4),dp(3),dp(4),dp(5)) }
        rail.addView(tabs,FrameLayout.LayoutParams(-2,-2))
        var current:TextView?=null
        labels.forEachIndexed { i,label ->
            val tab=TextView(this).apply {
                text=label; gravity=Gravity.CENTER; textSize=13f; minHeight=dp(46); minWidth=dp(76)
                setPadding(dp(12),dp(6),dp(12),dp(6)); setTextColor(if(i==selected)0xFFFFE6AD.toInt() else 0xFFDECDA8.toInt())
                setBackground(royalTileBackground(i==selected)); isFocusable=true; isSelected=i==selected
                setTypeface(typeface,if(i==selected)android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL)
            }
            tabs.addView(tab,LinearLayout.LayoutParams(-2,-2).apply { marginEnd=dp(5) })
            tab.safeClick { if(i!=selected) onSelect(i) }
            if(i==selected)current=tab
        }
        rail.post { current?.let { rail.smoothScrollTo((it.left-dp(8)).coerceAtLeast(0),0) } }
        return rail
    }
    private fun royalTileBackground(selected:Boolean=false):android.graphics.drawable.GradientDrawable = android.graphics.drawable.GradientDrawable(
        android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
        if(selected) intArrayOf(0xFF36567F.toInt(),0xFF172C48.toInt()) else intArrayOf(0xFF342B23.toInt(),0xFF1A1719.toInt())
    ).apply { cornerRadius=dp(8).toFloat();setStroke(dp(1),if(selected)0xFFE6BE69.toInt() else 0xFF8E7448.toInt()) }
    private fun storeLabel(value:String,size:Float=13f,bold:Boolean=false):TextView=TextView(this).apply {
        text=value;textSize=size;gravity=Gravity.CENTER;setTextColor(if(bold)0xFFFFDB8D.toInt() else 0xFFF2E3C6.toInt());if(bold)setTypeface(typeface,android.graphics.Typeface.BOLD);setPadding(dp(4),dp(3),dp(4),dp(3))
    }
    private fun storeCategoryLabels()=listOf(tr("الموارد","Resources"),tr("التسريعات","Speedups"),tr("VIP والحماية","VIP & protection"),tr("خبرة الأبطال","Experience"),tr("مواد التطوير","Materials"),tr("الزينات","Skins"),tr("الحزم","Packs"))
    private fun storeProductName(p:JSONObject):String {
        val skin=p.optString("skin");if(skin.isNotBlank())CastleSkin.values().firstOrNull { it.name==skin }?.let { return tr(it.titleAr,it.titleEn) }
        val name=tr(p.optString("ar"),p.optString("en"));if(name.isNotBlank())return name
        val items=p.optJSONObject("items");return items?.keys()?.asSequence()?.firstOrNull()?.let { itemName(it) }?:tr("عنصر","Item")
    }
    private fun storeProductIcon(p:JSONObject):Int {
        val skin=p.optString("skin");CastleSkin.values().firstOrNull { it.name==skin }?.let { return it.sprite }
        if(p.optString("category")=="packs")return when(p.optString("id")){"btt_pack_foundation"->R.drawable.btt_art_pack_foundation;"btt_pack_academy"->R.drawable.btt_art_pack_academy;"btt_pack_artisan"->R.drawable.btt_art_pack_artisan;"btt_pack_royal"->R.drawable.btt_art_pack_royal;else->R.drawable.btt_art_treasury}
        val items=p.optJSONObject("items");items?.keys()?.asSequence()?.firstOrNull()?.let { return itemIcon(it) }
        val r=p.optJSONObject("resources");return when { (r?.optInt("wheat")?:0)>0->R.drawable.btt_art_supply_wheat;(r?.optInt("iron")?:0)>0->R.drawable.btt_art_supply_iron;else->R.drawable.btt_art_supply_gold }
    }
    private fun draftPrice(p:JSONObject):String = String.format(Locale.US,"USD %.2f",p.optInt("priceCents")/100.0)
    private fun productContents(p:JSONObject):String {
        val parts=mutableListOf<String>()
        val r=p.optJSONObject("resources")
        for(k in listOf("wheat","iron","gold")) {val n=r?.optInt(k)?:0;if(n>0)parts.add("${resourceName(k)} × $n")}
        p.optJSONObject("items")?.let { items->for(k in items.keys())parts.add("${itemName(k)} × ${items.optInt(k)}") }
        if(p.optString("skin").isNotBlank())parts.add(tr("زينة قلعة واحدة","One castle skin"))
        return parts.joinToString("\n")
    }
    private fun showShopHub() { if(BuildConfig.BTT_LIVE_SERVER)showOriginalStore(0)else showStoreCategory(0) }
    private fun prefetchLiveCatalog() {
        if(!BuildConfig.BTT_LIVE_SERVER || catalogLoading || (shopPrices!=null&&commerceCatalog!=null) || startupUid==null)return
        catalogLoading=true;catalogFailed=false
        val uid=startupUid
        liveDetailsWorker.execute {
            val result=runCatching {
                val transport=liveDetailsTransport ?: LiveCallableTransport(applicationContext).also{it.open();liveDetailsTransport=it}
                transport.call("getCatalog",JSONObject())
            }
            handler.post {
                catalogLoading=false
                if(!isDestroyed && startupUid==uid && LiveSession.auth(this).currentUser?.uid==uid){
                    catalogFailed=runCatching{
                        val response=result.getOrThrow()
                        val prices=response.getJSONObject("goldShop")
                        val catalog=response.getJSONObject("commerce")
                        shopPrices=prices;commerceCatalog=catalog
                    }.isFailure
                    if(foreground && activeDialog?.isShowing==true && retainedOriginalLayout==R.layout.dialog_store)
                        refreshRetainedWindow()
                }
            }
        }
    }
    private fun loadLiveCatalog(then: () -> Unit) {
        if (shopPrices != null && commerceCatalog != null) { then(); return }
        work({client.catalog()}) { catalog ->
            shopPrices = catalog.getJSONObject("goldShop")
            commerceCatalog = catalog.getJSONObject("commerce")
            then()
        }
    }
    private fun showStoreCategory(selected:Int) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalStore(when(selected){0->1;5->2;2,3,6->3;else->0});return}
        if (BuildConfig.BTT_LIVE_SERVER && commerceCatalog == null) { loadLiveCatalog { showStoreCategory(selected) }; return }
        val data=commerceCatalog ?: return
        val cats=listOf("resources","speedups","royal","heroes","materials","skins","packs")
        val g=selected.coerceIn(0,cats.lastIndex)
        val products=data.optJSONArray("products")?:org.json.JSONArray()
        val list=(0 until products.length()).mapNotNull {products.optJSONObject(it)}.filter {it.optString("category")==cats[g]}
        val container=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL}
        val balance=requireNotNull(snapshot).state.getJSONObject("resources")
        val banner=storeLabel(if(BuildConfig.BTT_LIVE_SERVER)tr("المشتريات النقدية غير متاحة حاليًا","Cash purchases currently unavailable")else tr("كتالوج معاينة • الدفع غير مفعّل","Catalog preview • Payments disabled"),12f,true)
        container.addView(banner,LinearLayout.LayoutParams(-1,-2))
        container.addView(storeLabel("${resourceName("gold")}: ${balance.optLong("gold")}   |   ${resourceName("wheat")}: ${balance.optLong("wheat")}   |   ${resourceName("iron")}: ${balance.optLong("iron")}",11f),LinearLayout.LayoutParams(-1,-2))
        var line:LinearLayout?=null
        list.forEachIndexed {i,product->
            if(i%2==0){line=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.TOP};container.addView(line,LinearLayout.LayoutParams(-1,-2))}
            val card=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER;setPadding(dp(7),dp(7),dp(7),dp(7));background=royalTileBackground();isFocusable=true}
            card.addView(ImageView(this).apply {setImageResource(storeProductIcon(product));scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},LinearLayout.LayoutParams(-1,dp(88)))
            card.addView(storeLabel(storeProductName(product),14f,true).apply{minHeight=dp(48)},LinearLayout.LayoutParams(-1,-2))
            val items=product.optJSONObject("items");val key=items?.keys()?.asSequence()?.firstOrNull()
            val count=if(items?.length()==1&&key!=null)items.optInt(key) else 0
            val summary=when{count>0->"× $count";product.optJSONObject("resources")!=null&&items==null->productContents(product);else->tr("عرض المحتويات","View contents")}
            card.addView(storeLabel(summary,11f).apply{minHeight=dp(31)},LinearLayout.LayoutParams(-1,-2))
            card.addView(storeLabel(draftPrice(product),14f,true).apply{background=royalTileBackground(true);minHeight=dp(44);contentDescription=tr("سعر مقترح للمعاينة","Draft preview price")+" "+draftPrice(product)},LinearLayout.LayoutParams(-1,-2))
            card.safeClick {showStoreProduct(product,g)}
            line?.addView(card,LinearLayout.LayoutParams(0,-2,1f).apply{setMargins(dp(3),dp(4),dp(3),dp(4))})
            if(i==list.lastIndex&&i%2==0)line?.addView(View(this),LinearLayout.LayoutParams(0,1,1f))
        }
        val links=mutableListOf<Pair<String,()->Unit>>()
        val icons=mutableListOf<Int>()
        if(g==0){links.add(tr("مكافآت الموارد الإعلانية (غير متاحة في المعاينة)","Resource ad rewards (unavailable in preview)") to {showResourceAdCatalog()});icons.add(R.drawable.ic_resource_gold);links.add(tr("التجارة والقوافل","Trade & caravans") to {showTrade()});icons.add(R.drawable.img_node_gold)}
        if(g==5){links.add(tr("الزينات المملوكة والشراء بالذهب","Owned skins & virtual gold") to {showSkins()});icons.add(R.drawable.city_castle_skin_amethyst)}
        if(g in 1..4){val group=g-1;links.add(tr("أدوات بذهب اللعبة","Tools for earned gold") to {showGoldShop(group)});icons.add(groupIcon(group))}
        links.add(tr("الحقيبة","Inventory") to {showInventory()});icons.add(R.drawable.btt_art_bag)
        royalChoices(tr("المتجر الملكي","Royal shop"),links,rowIcons=icons,topContent=royalTabs(storeCategoryLabels(),g){showStoreCategory(it)},customContent=container)
    }
    private fun showStoreProduct(p:JSONObject,category:Int) {
        val actions=mutableListOf<Pair<String,()->Unit>>()
        val key=p.optJSONObject("items")?.takeIf {it.length()==1}?.keys()?.asSequence()?.firstOrNull()
        if(key!=null && p.optString("category")!="packs") shopPrices?.takeIf {it.has(key)}?.let { prices ->
            actions.add("${tr("شراء بذهب اللعبة","Buy with virtual gold")} • ${prices.optLong(key)}" to {quote(action("BUY_ITEM","item" to key,"amount" to 1),itemName(key))})
        }
        if(p.optString("skin").isNotBlank())actions.add(tr("عرض الزينة وشراء بذهب اللعبة","View skin & buy with gold") to {showSkins()})
        actions.add(tr("العودة إلى المتجر","Back to shop") to {showStoreCategory(category)})
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};panel.addView(ImageView(this).apply{setImageResource(storeProductIcon(p));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(122)));panel.addView(storeLabel(tr("محتويات المنتج","Product contents"),15f,true),LinearLayout.LayoutParams(-1,-2));panel.addView(rewardPanel(p),LinearLayout.LayoutParams(-1,-2));if(p.optString("skin").isNotBlank())panel.addView(storeLabel(tr("زينة قلعة واحدة","One castle skin")),LinearLayout.LayoutParams(-1,-2));panel.addView(storeLabel(tr("السعر المقترح: ","Draft price: ")+draftPrice(p),18f,true),LinearLayout.LayoutParams(-1,-2));panel.addView(storeLabel(if(BuildConfig.BTT_LIVE_SERVER)tr("الدفع النقدي غير متاح حاليًا","Cash payment currently unavailable")else tr("الدفع غير مفعّل في المعاينة","Payments disabled in preview")),LinearLayout.LayoutParams(-1,-2))
        royalChoices(storeProductName(p),actions,customContent=panel,backTo={showStoreCategory(category)})
    }
    private fun showResourceAdCatalog() {
        val offers=commerceCatalog?.optJSONArray("resourceAdOffers")?:org.json.JSONArray()
        val rows=(0 until offers.length()).mapNotNull{offers.optJSONObject(it)}.map {o->"${resourceName(o.optString("resource"))} × ${o.optInt("amount")}\n${tr("غير متاح محليًا","Unavailable offline")}" to {Toast.makeText(this,tr("لا يوجد إعلان حقيقي أو منح في المعاينة","No real ad or reward in preview"),Toast.LENGTH_SHORT).show()}}
        royalChoices(tr("مكافآت الموارد","Resource rewards"),rows,detail=tr("الإعلانات المقترحة تمنح الموارد فقط عند التحقق الفعلي لاحقًا؛ لا تمنح VIP أو أدوات أو زينات.","Proposed ads reward resources only after verification; no VIP, tools or skins."),rowIcons=listOf(R.drawable.btt_art_supply_wheat,R.drawable.btt_art_supply_iron,R.drawable.btt_art_supply_gold),backTo={showStoreCategory(0)})
    }
    private fun showGoldShop(group:Int=-1) {
        if (BuildConfig.BTT_LIVE_SERVER && shopPrices == null) { loadLiveCatalog { showGoldShop(group) }; return }
        val prices=shopPrices ?: return
        val keys=prices.keys().asSequence().sorted().filter { group<0||itemGroup(it)==group }.toList()
        val rows=keys.map { k->"${itemName(k)}\n${prices.getLong(k)} ${tr("ذهب","gold")}" to { quote(action("BUY_ITEM","item" to k,"amount" to 1),itemName(k)) } }+listOf(tr("العودة للمتجر","Back to shop") to { showShopHub() })
        royalChoices(if(group<0)tr("أدوات بالذهب الافتراضي","Tools for virtual gold")else groupName(group),rows,rowIcons=keys.map { itemIcon(it) }+R.drawable.ic_menu_store,tileMenu=true)
    }
    private fun showSkins() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalSkins();return}
        val snap = requireNotNull(snapshot); val data = snap.derived.optJSONArray("decorations") ?: org.json.JSONArray()
        val catalog = (0 until data.length()).mapNotNull { data.optJSONObject(it) }.associateBy { it.optString("id") }
        val skins = CastleSkin.values().toList()
        val rows = skins.map { skin ->
            val d = catalog[skin.name] ?: JSONObject()
            val title = tr(skin.titleAr, skin.titleEn)
            val status = when { d.optBoolean("active") -> tr("مجهزة", "Equipped"); d.optBoolean("owned") -> tr("مملوكة", "Owned"); else -> "${d.optLong("price", skin.price.toLong())} ${tr("ذهب", "gold")}" }
            "$title • $status • ${tr("مستوى", "Lv")} ${d.optInt("level",1)}" to { showSkinDetail(skin, d) }
        }
        royalChoices(tr("الزينات", "Skins"), rows, detail=tr("الأسعار الأصلية محفوظة. يمكن رفع إتقان الزينات المملوكة حتى المستوى 5؛ لا تُحتسب إضافاتها إلا أثناء تجهيزها.", "Original prices retained. Owned skins can reach mastery level 5; bonuses apply only while equipped."),rowIcons=skins.map { it.sprite },tileMenu=true)
    }
    private fun showSkinDetail(skin: CastleSkin,d:JSONObject) {
        val title=tr(skin.titleAr,skin.titleEn);val owned=d.optBoolean("owned")
        val bonus=d.optJSONArray("bonus") ?: org.json.JSONArray()
        val labels=listOf(tr("البناء","Building"),resourceName("wheat"),resourceName("iron"),resourceName("gold"),tr("العلاج","Healing"),troopName("CAVALRY"))
        val properties=labels.mapIndexedNotNull { i,label -> bonus.optInt(i).takeIf { it>0 }?.let { "$label +$it%" } }.joinToString(" • ")
        val rows=mutableListOf<Pair<String,()->Unit>>()
        if(!owned&&d.optBoolean("canBuy")) rows.add(tr("شراء وتجهيز", "Buy & equip") to { quote(action("BUY_SKIN","skin" to skin.name),title) })
        else if(owned&&!d.optBoolean("active")) rows.add(tr("تجهيز الزينة", "Equip skin") to { quote(action("EQUIP_SKIN","skin" to skin.name),title) })
        val next=d.optJSONObject("next")
        if(owned&&next!=null) rows.add("${tr("رفع الإتقان إلى", "Upgrade mastery to")} ${next.optInt("level")}\n${tr("متطلب القلعة", "Castle requirement")}: ${next.optInt("castle")} • ${next.optLong("gold")} ${tr("ذهب", "gold")} • ${tr("مواد تصنيع", "Forge materials")}: ${next.optInt("material")}" to { quote(action("UPGRADE_SKIN","skin" to skin.name),title) })
        rows.add(tr("عودة للزينات", "Back to skins") to { showSkins() })
        val gateText=if(owned) "" else "\n${progressionGateText(d.optJSONObject("gate"))}\n${tr("السعر", "Price")}: ${councilNumber(d.optLong("price"))} ${resourceName("gold")}"
        royalChoices(title,rows,skin.sprite,"${tr("مستوى الإتقان", "Mastery level")}: ${d.optInt("level",1)}\n${properties.ifBlank { tr("لا إضافات خاصة", "No special bonuses") }}$gateText")
    }
    private fun showInventory(group:Int=-1) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalInventory(group);return}
        if(group<0){
            val inv=requireNotNull(snapshot).state.getJSONObject("inventory")
            val groups=(0..3).toList()
            royalChoices(tr("الحقيبة","Inventory"),groups.map { g-> "${groupName(g)}\n${inv.keys().asSequence().count { itemGroup(it)==g&&inv.optInt(it)>0 }} ${tr("أنواع","types")}" to {showInventory(g)} },rowIcons=groups.map {groupIcon(it)},tileMenu=true)
            return
        }
        val inv = requireNotNull(snapshot).state.getJSONObject("inventory")
        val entries = inv.keys().asSequence().filter { inv.getInt(it)>0 && itemGroup(it)==group }.sorted().map { key ->
            "${itemName(key)} × ${inv.getInt(key)}" to {
                when {
                    key == "XP_BOOK" -> quote(action("XP_BOOK"),tr("خبرة القائد", "Commander XP"))
                    key.startsWith("VIP_") -> quote(action("VIP_ACTIVATE","item" to key),key)
                    key.startsWith("SHIELD_") -> quote(action("SHIELD","item" to key),key)
                    key.startsWith("SPEED_") -> { val eligible=jobs().filter{j->availableSpeedups(j).any{it.optString("item")==key}}; val options=eligible.map { j -> "${operationName(j.optString("kind"))} • ${operationTarget(j.optString("kind"),j.optString("target"))}" to {quote(action("SPEEDUP","jobId" to j.getString("id"),"item" to key),itemName(key)){showOperations()}} }; if(options.isNotEmpty()) royalChoices(tr("اختر العملية","Choose job"),options,itemIcon(key),rowIcons=eligible.map{operationArt(it.optString("kind"),it.optString("target"))}) else Toast.makeText(this,tr("لا توجد عملية متوافقة مع هذه الأداة","No compatible job for this tool"),Toast.LENGTH_SHORT).show() }
                    key == "HERO_XP_BOOK" -> showHeroes()
                    key == "FORGE_MATERIAL" || key == "REFINE_MATERIAL" -> showWeapons()
                    else -> Toast.makeText(this,tr("تستخدم تلقائيًا عند استيفاء متطلبات التطوير","Used by the corresponding upgrade"),Toast.LENGTH_SHORT).show()
                }
            }
        }.toList()
        royalChoices(groupName(group),entries+listOf(tr("العودة للحقيبة","Back to inventory") to {showInventory()}),detail=if(entries.isEmpty()) tr("لا توجد أدوات مملوكة","No owned items") else tr("اختر أداة لاستخدامها","Select an owned item"),rowIcons=inv.keys().asSequence().filter { inv.getInt(it)>0 && itemGroup(it)==group }.sorted().map { itemIcon(it) }.toList()+R.drawable.btt_art_bag,tileMenu=true)
    }
    private fun speedups(job:JSONObject){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalSpeedups(job.getString("id"));return}
        val options=availableSpeedups(job)
        if(options.isEmpty()){dialog(AlertDialog.Builder(this).setMessage(tr("لا توجد تسريعات مملوكة متوافقة مع هذه العملية","No owned speedups compatible with this job")).setPositiveButton(tr("إغلاق","Close"),null));return}
        val entries=options.map{o->val k=o.optString("item");"${itemName(k)} × ${o.optInt("count")}\n${tr("الوقت المختصر","Time saved")}: ${timer(o.optLong("effectiveMs"))}" to {quote(action("SPEEDUP","jobId" to job.optString("id"),"item" to k),itemName(k)){showOperations()}}}
        royalChoices(tr("التسريعات","Speedups"),entries,R.drawable.btt_art_speed,rowIcons=options.map{itemIcon(it.optString("item"))},liveDeadline=job.optLong("endsAtMs"),onDeadline={showOperations()})
    }
    private fun commandPlanRows(q:JSONObject):List<String> {
        val lines=mutableListOf<String>()
        for(r in councilArray(q,"rows")){
            val old=r.getJSONObject("before");val next=r.getJSONObject("after")
            val weapon=r.getInt("weapon")
            lines.add(tr("الفيلق","Corps")+" "+r.getInt("slot")+" • "+heroName(r.getInt("hero"))+" • "+(if(weapon>0)operationTarget("WEAPON",weapon.toString())else tr("بلا معدات","No equipment")))
            lines.add(CommandPlanPresentation.doctrine(r.getString("doctrine"))+" • "+tr("العدد","Units")+" "+next.getLong("count"))
            val units=r.getJSONObject("units");lines.add(workDeskUnits(units))
            lines.add(tr("الهجوم","Attack")+" "+old.getLong("attackScore")+" → "+next.getLong("attackScore")+" • "+tr("الدفاع الميداني","Field defense")+" "+old.getLong("fieldDefenseScore")+" → "+next.getLong("fieldDefenseScore"))
            lines.add(tr("الحيوية","Health")+" "+old.getLong("health")+" → "+next.getLong("health"))
            lines.add(tr("تقييم الرحلة","Journey score")+" "+r.getLong("journeyBefore")+" → "+r.getLong("journeyAfter")+" • "+tr("السرعة","Speed")+" "+next.getLong("speed")+" • "+tr("الحمولة","Load")+" "+next.getLong("load"))
            val totals=r.getJSONObject("propertyTotals")
            lines.add(listOf("INFANTRY","CAVALRY","ARCHER").joinToString(" • "){k->troopName(k)+" +"+totals.getInt(k)+"%"})
        }
        for(e in councilArray(q,"equipment"))lines.add(heroName(e.getInt("hero"))+" • "+tr("معدات","Equipment")+" "+e.getInt("before")+" → "+e.getInt("after"))
        for(r in councilArray(q,"otherCorps"))lines.add(tr("تأثير المعدات على قالب آخر","Equipment effect on another preset")+" "+r.getInt("slot")+" • "+r.getJSONObject("before").getLong("attackScore")+" → "+r.getJSONObject("after").getLong("attackScore"))
        for(e in councilArray(q,"cityProperties"))lines.add(propertyName(e.getString("key"))+" "+e.getInt("before")+"% → "+e.getInt("after")+"%")
        return lines
    }
    private fun showCommandPlanner(selected:Int=0) {
        val p=snapshot?.derived?.optJSONObject("commandPlanner")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val head=councilCard(panel,R.drawable.btt_art_legion,tr("الجاهزية المشتركة","Joint readiness"),tr("القوات والقادة المتاحون حاليًا","Available troops and commanders now"))
        for(g in councilArray(p,"current")){
            val group=g.getJSONArray("group")
            if(group.length()<2)continue
            val name=(0 until group.length()).joinToString(" + "){group.getInt(it).toString()}
            val c=councilCard(panel,R.drawable.btt_art_legion,tr("الفيالق","Corps")+" "+name,if(g.getBoolean("ready"))tr("جاهزة معًا","Jointly ready")else tr("غير جاهزة معًا","Not jointly ready"))
            c.addView(storeLabel(tr("المطلوب","Requested")+" "+g.getLong("count")+" • "+tr("المتاح","Available")+" "+g.getLong("available")))
            for(b in councilArray(g,"blockers"))c.addView(storeLabel(tr("الفيلق","Corps")+" "+b.getInt("slot")+" • "+(CommandPlanPresentation.error(b.getString("reason"))?:b.getString("reason"))))
            for(r in councilArray(g,"tiers"))c.addView(storeLabel(troopName(r.getString("key").substringBefore(':'))+" T"+r.getString("key").substringAfter(':')+" • "+tr("النقص","Deficit")+" "+r.getLong("deficit")))
        }
        val options=councilArray(p,"options")
        val active=selected.coerceIn(0,(options.size-1).coerceAtLeast(0))
        if(options.isEmpty())panel.addView(storeLabel(tr("لا توجد قوات أو قادة متاحون للتخطيط","No troops or commanders available for planning")))
        for((i,o) in options.withIndex()){
            val g=o.getJSONObject("readiness")
            val c=councilCard(panel,R.drawable.btt_art_camp,CommandPlanPresentation.profile(o.getString("profile")),tr("احتياطي كل درجة","Reserve per tier")+" "+o.getInt("reserve")+"%")
            c.addView(storeLabel(tr("داخل الخطة","In plan")+" "+g.getLong("count")+" • "+tr("خارج الخطة","Outside plan")+" "+g.getLong("remaining")))
            if(i!=active){
                councilButton(c,tr("عرض تفاصيل الخطة","Show plan details")){showCommandPlanner(i)}
                continue
            }
            for(l in commandPlanRows(o))c.addView(storeLabel(l))
            councilButton(c,tr("معاينة اعتماد القادة والمعدات والتشكيلات","Preview entire command plan")){
                quote(action("SET_COMMAND_PLAN","slots" to o.getJSONObject("slots"),"loadouts" to o.getJSONObject("loadouts"),"reserve" to o.getInt("reserve")),tr("حفظ خطة القيادة","Save command plan")){showCommandPlanner(active)}
            }
        }
        councilButton(head,tr("تحديث البيانات","Refresh data")){refresh{showCommandPlanner()}}
        royalChoices(tr("ديوان قيادة الفيالق","Joint command planner"),emptyList(),customContent=panel,backTo={showFormations()})
    }
    private fun formationHeroName(id:Int)=if(id==0)tr("دون بطل","No hero") else heroName(id)
    private fun formationUnits(f:JSONObject)=councilArray(f,"units").associate{it.getString("key") to it.getInt("count")}
    private fun showFormations() {
        if(cityRoute!=null){openShared(PreviewCityRoute.Section.FORMATIONS);return}
        val snap=snapshot?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        councilButton(panel,tr("خطة القيادة المشتركة","Joint command plan")){showCommandPlanner()}
        for(f in councilArray(snap.derived,"formations")){
            val slot=f.getInt("slot")
            val c=councilCard(panel,R.drawable.btt_art_legion,tr("الفيلق","Corps")+" "+slot,
                formationHeroName(f.getInt("hero"))+" • "+f.getInt("count")+"/"+f.getInt("capacity"))
            val ranks=ArmyRanks.fromUnits(formationUnits(f).mapValues{it.value.toLong()})
            if(ranks.total>0L)c.addView(ArmyPreviewPanel(this,::troopName).apply{showRanks(ranks)},LinearLayout.LayoutParams(-1,-2))
            c.addView(storeLabel(tr("قوة الوحدات","Unit power")+" "+f.getLong("power")))
            councilProgress(c,f.getLong("count"),f.getLong("capacity"))
            councilButton(c,tr("تجهيز الفيلق","Prepare corps")){editFormation(slot)}
        }
        councilButton(panel,tr("الرحلات الملكية والتحديات","Royal journeys & challenges")){showAdventures()}
        royalChoices(tr("الفيالق","Formations"),emptyList(),customContent=panel)
    }
    private fun editFormation(slot:Int) {
        val snap=snapshot?:return
        val f=councilArray(snap.derived,"formations").firstOrNull{it.getInt("slot")==slot}?:return
        val old=formationUnits(f)
        val troops=snap.state.getJSONObject("troops")
        val supply=(troops.keys().asSequence().toList()+old.keys).distinct()
            .filter{Regex("(INFANTRY|CAVALRY|ARCHER):([1-9]|10)").matches(it)}
            .associateWith{troops.optJSONObject(it)?.optInt("available")?:0}
            .filter{it.value>0||it.key in old}
        val heroes=snap.state.getJSONObject("heroes")
        val eligible=(1..10).filter{heroes.optJSONObject(it.toString())?.optBoolean("unlocked")==true}.toSet()
        val heroIds=listOf(0)+eligible.sorted()
        val draft=FormationPlanDraft(f.getInt("capacity"),supply,eligible)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val head=councilCard(panel,R.drawable.btt_art_legion,tr("تجهيز الفيلق","Prepare corps")+" "+slot,
            tr("التشكيل محفوظ دون حجز القوات أو إرسالها","A saved preset does not reserve or dispatch troops"))
        val picker=Spinner(this)
        picker.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_item,heroIds.map(::formationHeroName)).apply{
            setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        head.addView(picker,LinearLayout.LayoutParams(-1,dp(48)))
        picker.setSelection(heroIds.indexOf(f.getInt("hero")).coerceAtLeast(0))
        val summary=storeLabel("",15f,true)
        head.addView(summary)
        val preview=ArmyPreviewPanel(this,::troopName)
        head.addView(preview,LinearLayout.LayoutParams(-1,-2))
        val choices=(1..7).map{mask->ArmyRanks.types.take(3).filterIndexed{i,_->mask and (1 shl i)!=0}}
            .filter{group->group.size<=draft.capacity && group.all{kind->supply.any{it.key.startsWith("$kind:")&&it.value>0}}}
        val mix=Spinner(this)
        mix.adapter=ArrayAdapter(this,android.R.layout.simple_spinner_item,listOf(tr("اختر نوع التعبئة","Choose troop mix"))+
            choices.map{it.joinToString(" + "){kind->troopName(kind)}}).apply{setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)}
        head.addView(mix,LinearLayout.LayoutParams(-1,dp(48)))
        fun localButton(parent:LinearLayout,label:String,run:()->Unit):TextView=storeLabel(label,14f,true).apply{
            minHeight=dp(46);background=royalTileBackground(true);isFocusable=true
            parent.addView(this,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
            setOnClickListener{run()}
        }
        val inputs=linkedMapOf<String,EditText>()
        var filling=false
        for(kind in ArmyRanks.types.take(3)){
            val keys=supply.keys.filter{it.startsWith("$kind:")}.sortedBy{it.substringAfter(':').toInt()}
            if(keys.isEmpty())continue
            val art=when(kind){"INFANTRY"->R.drawable.btt_art_infantry;"CAVALRY"->R.drawable.btt_art_cavalry;else->R.drawable.btt_art_archery}
            val c=councilCard(panel,art,troopName(kind),tr("اختر عدد كل درجة","Choose each tier count"))
            for(key in keys){
                val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
                row.addView(storeLabel("T"+key.substringAfter(':')+" • "+tr("متاح","Available")+" "+supply.getValue(key)),LinearLayout.LayoutParams(0,-2,1f))
                val e=EditText(this).apply{
                    inputType=InputType.TYPE_CLASS_NUMBER;filters=arrayOf<InputFilter>(InputFilter.LengthFilter(5));setSingleLine(true)
                    setText((old[key]?:0).toString());setTextColor(0xFFFFE6AD.toInt());gravity=Gravity.CENTER
                    hint="0–"+minOf(supply.getValue(key),draft.capacity)
                }
                row.addView(e,LinearLayout.LayoutParams(dp(92),-2));c.addView(row);inputs[key]=e
            }
        }
        if(inputs.isEmpty())head.addView(storeLabel(tr("لا توجد قوات متاحة","No available troops")))
        fun hero()=heroIds.getOrElse(picker.selectedItemPosition){0}
        fun texts()=inputs.mapValues{it.value.text.toString()}
        var submit:TextView?=null
        fun validate():FormationPlanDraft.Check{
            val checked=draft.check(hero(),texts())
            summary.text=tr("إجمالي التشكيل","Preset total")+" "+checked.total+"/"+draft.capacity+
                if(checked.capacityExceeded) " • "+tr("تجاوز السعة","Capacity exceeded") else ""
            for((key,e) in inputs)e.error=if(key in checked.invalidKeys)"0–"+minOf(supply.getValue(key),draft.capacity) else null
            preview.showRanks(if(checked.valid)ArmyRanks.fromUnits(texts().mapValues{it.value.trim().toLong()}) else null)
            submit?.apply{isEnabled=checked.valid;alpha=if(checked.valid)1f else .55f}
            return checked
        }
        fun applyCounts(counts:Map<String,Int>){
            filling=true
            try{inputs.forEach{(key,e)->e.setText((counts[key]?:0).toString())}} finally{filling=false}
            validate()
        }
        localButton(head,tr("تعبئة بأعلى الدرجات المتاحة","Fill highest available tiers")){
            val group=choices.getOrNull(mix.selectedItemPosition-1)?:return@localButton
            applyCounts(draft.fillRanks(group.toSet()))
        }.apply{isEnabled=choices.isNotEmpty();alpha=if(isEnabled)1f else .55f}
        localButton(head,tr("استعادة الأعداد المحفوظة","Restore saved counts")){applyCounts(old)}
        localButton(head,tr("تفريغ المسودة","Clear draft")){applyCounts(emptyMap());picker.setSelection(0)}
        submit=localButton(panel,tr("معاينة حفظ التشكيل","Preview formation save")){
            if(!validate().valid||busy||stale||cityRequestPending)return@localButton
            if(snapshot?.revision!=snap.revision){activeDialog?.dismiss();refresh{showFormations()};return@localButton}
            val canonical=draft.unitsForSave(hero(),texts())?:return@localButton
            val units=JSONObject().apply{canonical.forEach{(key,n)->put(key,n)}}
            activeDialog?.dismiss()
            quote(action("SET_FORMATION_PLAN","slot" to slot,"hero" to hero(),"units" to units),tr("حفظ التشكيل كاملًا","Save complete formation")){showFormations()}
        }
        val watcher=object:TextWatcher{
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){}
            override fun afterTextChanged(s:Editable?){if(!filling)validate()}
        }
        inputs.values.forEach{it.addTextChangedListener(watcher)}
        picker.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
            override fun onItemSelected(parent:AdapterView<*>?,view:View?,position:Int,id:Long){validate()}
            override fun onNothingSelected(parent:AdapterView<*>?){validate()}
        }
        validate()
        royalChoices(tr("تشكيل الفيلق","Corps formation")+" "+slot,emptyList(),customContent=panel,backTo={showFormations()})
    }
    private fun showModernization() {
        val snap=snapshot?:return
        val m=snap.derived.optJSONObject("modernization")?:return
        val entries=mutableListOf<Pair<String,()->Unit>>()
        entries.add(tr("إدارة الطوابير والتسريعات","Queue & speedup desk") to {showWorkDesk()})
        val ready=m.getJSONObject("readiness")
        if(ready.getLong("totalWork")>0)entries.add((tr("خطة الجاهزية المتكاملة","Combined readiness plan")+"\n"+tr("علاج","Heal")+" "+ready.getLong("treatCount")+" • "+tr("ترقية","Promote")+" "+ready.getLong("promoteCount")+" • "+tr("تدريب","Train")+" "+ready.getLong("trainCount")) to {
            quote(action("START_MODERNIZATION","groups" to ready.getJSONObject("groups"),"training" to ready.getJSONObject("training"),"treatment" to ready.getJSONObject("treatment")),tr("خطة الجاهزية","Readiness plan")){showModernization()}
        })
        val all=m.getJSONObject("combined")
        if(all.getLong("count")>0)entries.add((tr("ترقية جميع الثكنات","Promote across barracks")+" • "+all.getLong("count")+" • "+tr("قوة","Power")+" +"+all.getLong("powerGain")) to {
            quote(action("START_MODERNIZATION","groups" to all.getJSONObject("groups")),tr("ترقية جماعية","Grouped promotion")){showModernization()}
        })
        for(r in councilArray(m,"rows")){
            val troop=r.getString("troop");val tier=r.getInt("targetTier");val building=r.getString("building")
            val stats=r.getJSONObject("stats")
            val title=troopName(troop)+" T"+tier+" • ATK "+stats.getInt("attack")+" • DEF "+stats.getInt("defense")+" • HP "+stats.getInt("health")
            val proposal=r.optJSONObject("proposal")
            val opts=mutableListOf<Pair<String,()->Unit>>()
            val train=r.getJSONObject("training").getInt("available")
            if(train>0)opts.add(tr("تدريب أعلى درجة","Train highest tier")+" T"+tier+" • "+train to {quantity("TRAIN",troop,tier,train)})
            if(proposal!=null)opts.add(tr("ترقية الدرجات القديمة","Promote old tiers")+" • "+r.getJSONObject("quote").getLong("count") to {
                quote(action("START_MODERNIZATION","groups" to JSONObject().put(troop,proposal)),title){showModernization()}
            })
            r.optJSONObject("development")?.optJSONObject("normal")?.let{route->
                val steps=councilArray(route,"steps")
                if(steps.isNotEmpty()){
                    val first=steps.first()
                    opts.add(tr("الخطوة التالية لفتح الدرجة","Next step to unlock tier")+" • "+councilName(first.getString("building"))+" "+first.getInt("level") to {showCouncilBuilding(first.getString("building")){showModernization()}})
                }
            }
            opts.add(tr("تطوير الثكنة","Upgrade barracks") to {showCouncilBuilding(building){showModernization()}})
            entries.add(title to {
                val target=r.optJSONObject("nextTier")
                val info=if(target!=null)tr("فتح الدرجة التالية","Next tier")+" T"+target.getInt("tier")+" • "+tierRequirement(target)else tr("أعلى درجة مفتوحة","Highest tier unlocked")
                royalChoices(title,opts,R.drawable.btt_art_camp,info+"\n"+tr("درجات قديمة متاحة","Available lower tiers")+" "+r.getLong("totalAvailable")+" • "+tr("بانتظار العلاج","Awaiting treatment")+" "+r.getLong("totalWounded"))
            })
        }
        royalChoices(tr("تجهيز الجيش","Army readiness"),entries,R.drawable.btt_art_camp,tr("تعتمد جميع الأوامر معًا بعد معاينة التكلفة والموعد. لا ترقية للوحدات المحجوزة أو المصابة.","All orders commit together after cost and deadline preview. Reserved or wounded units cannot be promoted."),backTo={showCamp()})
    }
    private fun showSoloDefense(){
        val snap=snapshot ?: return
        val d=snap.derived.optJSONObject("military")?.optJSONObject("defense") ?: return
        if(d.optInt("schema")!=1||d.optLong("playerRevision")!=snap.revision||d.optLong("observedAtMs")!=snap.serverMs)return
        val mode=if(d.optString("mode")=="PRESET")tr("تشكيل دفاع جاهز","Ready defensive preset") else tr("الأسوار فقط","Walls only")
        val details=mode+"\n"+tr("قوات الدفاع","Defensive troops")+" • "+d.getLong("ownUnits")+
            "\n"+tr("تقييم دفاع المدينة","City defense score")+" • "+d.getLong("cityScore")+
            "\n"+tr("التقييم ضد الحشد","Rating vs rally")+" • "+d.getLong("rallyScore")+
            "\n"+tr("تقييم من محرك التدريب فقط، لا توجد معارك مشتركة في هذا الوضع.","Practice engine rating only; no shared battles in this mode.")
        royalChoices(tr("جاهزية الدفاع","Defense readiness"),listOf(tr("المعسكر","Camp") to {showCamp()}),R.drawable.btt_art_battle,details)
    }
    private fun showCamp() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalCamp();return}
        val snap = requireNotNull(snapshot); val s = snap.state; val camp = snap.derived.getJSONObject("camp")
        val level = s.getJSONObject("buildings").getInt("ROYAL_CAMP")
        val entries = mutableListOf<Pair<String, () -> Unit>>()
        if(snap.derived.optJSONObject("modernization")!=null)entries.add(tr("خطة الجاهزية العسكرية","Army readiness plan") to {showModernization()})
        val j = jobs().firstOrNull { it.getString("target") == "ROYAL_CAMP" }
        if (cityRoute != null) {
            entries.add(tr("ديوان العمليات الموحد","Unified operation desk") to {showCityAgenda(2)})
            entries.add(tr("قيادة الفيالق والمسيرات والحشود", "Corps, marches & rallies") to { openShared(PreviewCityRoute.Section.ARMY) })
            entries.add(tr("إدارة التجنيد والعلاج والترقية","Recruitment, healing & promotion") to {openShared(PreviewCityRoute.Section.PERSONNEL)})
            entries.add(tr("تقارير الجيش الميدانية", "Army field reports") to { openShared(PreviewCityRoute.Section.COMMAND_REPORTS) })
        }
        if(cityRoute==null&&snap.derived.optJSONObject("military")?.optJSONObject("defense")!=null)
            entries.add(tr("تقييم دفاع القلعة (تدريب فردي)","Castle defense rating (solo practice)") to {showSoloDefense()})
        entries.add(if (j == null) tr("ترقية المعسكر", "Upgrade camp") to { showCouncilBuilding("ROYAL_CAMP") } else tr("تسريع المعسكر", "Speed up camp") to { speedups(j) })
        val ts = s.getJSONObject("troops")
        for (k in ts.keys().asSequence().sorted()) {
            val unit = ts.getJSONObject(k); val t = k.substringBefore(':'); val tier = k.substringAfter(':').toInt(); val n = unit.getInt("available")
            if(n>0 || unit.getInt("wounded")>0) entries.add("${troopName(t)} T$tier • $n / ${unit.getInt("wounded")}" to {
                if (n>0 && tier<10 && t!="SIEGE") {
                    val b=when(t){"INFANTRY"->"BARRACKS_1";"CAVALRY"->"BARRACKS_2";else->"ARCHERY_RANGE"}
                    val l=s.getJSONObject("buildings").getInt(b);val catalog=snap.derived.getJSONObject("troopCatalog").getJSONArray(t)
                    val highest=(1..10).lastOrNull{catalog.getJSONObject(it-1).optBoolean("unlocked")}?:0
                    if(highest>tier)quantity("PROMOTE",t,tier,minOf(n,10000,l*500),highest) else Toast.makeText(this,tierRequirement(catalog.getJSONObject(tier)),Toast.LENGTH_LONG).show()
                }
                else Toast.makeText(this,tr("لا توجد ترقية متاحة", "No promotion available"),Toast.LENGTH_SHORT).show()
            })
        }
        royalChoices(tr("المعسكر", "Camp"),entries,R.drawable.btt_art_camp,"$level • ${camp.getLong("occupied")} + ${camp.getLong("reserved")} / ${camp.getLong("capacity")}\n${tr("وحدات في الرحلات", "Units on journeys")}: ${snap.derived.optJSONObject("military")?.optJSONObject("totals")?.optLong("away") ?: snap.derived.optJSONObject("adventures")?.optLong("away") ?: 0L}")
    }
    private fun showVip() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalVip();return}
        val snap=requireNotNull(snapshot);val v=snap.derived.optJSONObject("vipStatus")?:return
        val inv=snap.state.getJSONObject("inventory");val level=v.optInt("level",1);val active=v.optBoolean("active")
        val content=LinearLayout(this).apply {orientation=LinearLayout.VERTICAL;setPadding(dp(4),dp(4),dp(4),dp(4))}
        content.addView(ImageView(this).apply {setImageResource(R.drawable.btt_art_vip);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(132)))
        content.addView(storeLabel("VIP $level / 15",20f,true),LinearLayout.LayoutParams(-1,-2))
        content.addView(storeLabel(if(active)tr("مفعّل","Active")else tr("غير مفعّل • المزايا غير نشطة","Inactive • Benefits disabled"),14f,true),LinearLayout.LayoutParams(-1,-2))
        val points=v.optLong("points");val threshold=v.optLong("threshold")
        if(!v.isNull("nextThreshold")) {
            val next=v.optLong("nextThreshold");content.addView(requirementCard(R.drawable.btt_art_medal,tr("النقاط نحو VIP ${level+1}","Points toward VIP ${level+1}"),(points-threshold).coerceAtLeast(0),next-threshold),LinearLayout.LayoutParams(-1,-2))
            content.addView(storeLabel(tr("النقاط الكلية: $points • المتبقية: ${v.optLong("remainingPoints")}","Total points: $points • Remaining: ${v.optLong("remainingPoints")}")),LinearLayout.LayoutParams(-1,-2))
        }else content.addView(storeLabel(tr("المستوى الأقصى • $points نقطة","Maximum level • $points points")),LinearLayout.LayoutParams(-1,-2))
        content.addView(storeLabel(tr("مزايا المستوى عند التفعيل","Level benefits when active"),15f,true),LinearLayout.LayoutParams(-1,-2))
        val b=v.optJSONObject("benefits")?:JSONObject();val nextB=v.optJSONObject("nextBenefits")
        for(k in listOf("WHEAT","IRON","GOLD","BUILD","TRAIN","HEAL","CAMP")) {
            val amount=b.optInt(k);val nextAmount=nextB?.optInt(k)?:amount
            if(amount==0&&nextAmount==0)continue
            val text=propertyName(k)+" +$amount%"+(if(nextAmount>amount)"  →  +$nextAmount%" else "")
            content.addView(missionRewardChip(propertyArt(k),text),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(4)})
        }
        val keys=inv.keys().asSequence().filter{it.startsWith("VIP_")&&inv.optInt(it)>0}.sorted().toList()
        val rows=keys.map{k->"${itemName(k)} × ${inv.optInt(k)}" to {quote(action("VIP_ACTIVATE","item" to k),itemName(k)){showVip()}}}.toMutableList()
        val arts=keys.map{itemIcon(it)}.toMutableList()
        rows.add(tr("دروع الحماية","Protection shields") to {showProtection()});arts.add(R.drawable.btt_art_shield)
        rows.add(tr("تفاصيل الخصائص","Modifier details") to {showProperties()});arts.add(R.drawable.btt_art_governance)
        if(v.optBoolean("supplyAvailable")){rows.add(tr("الإمدادات المجانية","Free supplies") to {quote(action("CLAIM_SUPPLY"),tr("استلام","Claim")){showVip()}});arts.add(R.drawable.btt_art_treasury)}
        else content.addView(storeLabel(tr("تم استلام الإمدادات اليومية","Daily supplies claimed")),LinearLayout.LayoutParams(-1,-2))
        royalChoices("VIP $level",rows,rowIcons=arts,customContent=content,liveDeadline=if(active)v.optLong("activeUntilMs")else 0L,onDeadline={showVip()})
    }
    private fun showProtection() {
        val snap=requireNotNull(snapshot);val inv=snap.state.getJSONObject("inventory");val deadline=snap.state.optLong("shieldUntilMs")
        val keys=inv.keys().asSequence().filter{it.startsWith("SHIELD_")&&inv.optInt(it)>0}.sorted().toList()
        val rows=keys.map{k->"${itemName(k)} × ${inv.optInt(k)}" to {quote(action("SHIELD","item" to k),itemName(k)){showProtection()}}}
        royalChoices(tr("حماية المملكة","Kingdom protection"),rows,R.drawable.btt_art_shield,tr("الدروع تُستهلك عند التفعيل. لا توجد منافسة جماعية في هذه المعاينة.","Shields are consumed on activation. No multiplayer competition in this preview."),rowIcons=keys.map{itemIcon(it)},liveDeadline=if(snap.remainingMs(deadline)>0)deadline else 0L,onDeadline={showProtection()},backTo={showVip()})
    }
    private fun propertyArt(k:String):Int=when(k){"WHEAT"->R.drawable.btt_art_supply_wheat;"IRON"->R.drawable.btt_art_supply_iron;"GOLD"->R.drawable.btt_art_supply_gold;"BUILD"->R.drawable.btt_art_research_construction;"TRAIN"->R.drawable.btt_art_research_training;"HEAL","HEAL_GROUP"->R.drawable.btt_art_hospital;"RESEARCH"->R.drawable.btt_art_academy;"CAMP"->R.drawable.btt_art_camp;"INFANTRY"->R.drawable.btt_art_infantry;"CAVALRY"->R.drawable.btt_art_cavalry;"ARCHER"->R.drawable.btt_art_archery;else->R.drawable.btt_art_governance}
    private fun propertyName(k:String):String=when(k){"WHEAT"->tr("إنتاج القمح","Wheat production");"IRON"->tr("إنتاج الحديد","Iron production");"GOLD"->tr("إنتاج الذهب","Gold production");"BUILD"->tr("سرعة البناء","Building speed");"TRAIN"->tr("سرعة التدريب","Training speed");"HEAL"->tr("سرعة العلاج","Healing speed");"RESEARCH"->tr("سرعة البحث","Research speed");"CAMP"->tr("سعة المعسكر","Camp capacity");"INFANTRY","CAVALRY","ARCHER"->troopName(k);else->k}
    private fun modifierSource(id:String):String=when{ id.startsWith("PROVINCE:")->ProvincePresentation.work(id.substringAfter(':'));id.startsWith("HERITAGE:")->heritageName(id.substringAfter(':'));id.startsWith("ACADEMY:")->studyName(id.substringAfter(':'));id=="HERO"->tr("البطل","Hero");id=="WEAPON"->tr("السلاح","Weapon");id=="SKIN"->tr("الزينة","Skin");id=="COMMANDER"->tr("القائد","Commander");id=="RESEARCH"->tr("البحث","Research");id=="VIP"->"VIP";else->id }
    private fun showProperties() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalResearch(3);return}
        val snap=requireNotNull(snapshot);val m=snap.derived.getJSONObject("modifiers");val totals=m.getJSONObject("totals");val sources=m.getJSONArray("sources")
        val keys=listOf("WHEAT","IRON","GOLD","BUILD","TRAIN","HEAL","RESEARCH","CAMP","INFANTRY","CAVALRY","ARCHER")
        val rows=keys.map{k->"${propertyName(k)} +${totals.optInt(k)}%" to {
            val parts=(0 until sources.length()).mapNotNull{sources.optJSONObject(it)}.filter{it.optString("property")==k}
            val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
            for(src in parts){panel.addView(missionRewardChip(propertyArt(k),"${modifierSource(src.optString("source"))} +${src.optInt("value")}%"),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})}
            val sum=parts.sumOf{it.optInt("value")};panel.addView(storeLabel(tr("المجموع قبل الحد: $sum% • الفعلي: ${totals.optInt(k)}%","Before cap: $sum% • Effective: ${totals.optInt(k)}%")),LinearLayout.LayoutParams(-1,-2))
            royalChoices(propertyName(k),emptyList(),propertyArt(k),customContent=panel,backTo={showProperties()})
        }}
        val extras=listOf(tr("مصادر قوة المملكة","Kingdom power breakdown") to {showPowerBreakdown()},tr("ديوان العمران","Civic works") to {showHeritage()},tr("الألقاب الملكية","Royal titles") to {showTitles()})
        royalChoices(tr("خصائص المملكة","Kingdom properties"),rows+extras,detail=tr("قوة المملكة: ","Kingdom power: ")+snap.derived.optLong("power")+"\n${tr("اللقب","Title")}: ${titleName(snap.derived.optJSONObject("royalTitles")?.optString("selected")?:"NONE")}\n${tr("سعة تخزين الإنتاج","Production storage")} +${snap.derived.optInt("heritageStorageBonus")}% • ${tr("سرعة التجارة","Trade speed")} +${snap.derived.optInt("heritageTradeBonus")}%",rowIcons=keys.map{propertyArt(it)}+listOf(R.drawable.btt_art_governance,R.drawable.btt_art_project,R.drawable.btt_art_titles))
    }
    private fun showPowerBreakdown(){
        val d=requireNotNull(snapshot).derived;val total=d.optLong("power");val c=d.optJSONObject("components")?:JSONObject()
        val labels=listOf(Triple("buildings",tr("المباني","Buildings"),R.drawable.btt_art_castle),Triple("troops",tr("القوات","Troops"),R.drawable.btt_art_legion),Triple("commander",tr("القائد","Commander"),R.drawable.btt_art_commander),Triple("heroes",tr("الأبطال","Heroes"),R.drawable.btt_art_heroes),Triple("equipment",tr("المعدات","Equipment"),R.drawable.btt_art_equipment),Triple("research",tr("الأبحاث","Research"),R.drawable.btt_art_academy),Triple("heritage",tr("العمران","Civic works"),R.drawable.btt_art_project),Triple("skins",tr("الزينات","Skins"),R.drawable.btt_art_palace))
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        panel.addView(storeLabel(String.format(Locale.US,"%,d",total),23f,true),LinearLayout.LayoutParams(-1,-2))
        for((k,label,art)in labels)panel.addView(requirementCard(art,label,c.optLong(k),total),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
        royalChoices(tr("مصادر قوة المملكة","Kingdom power breakdown"),emptyList(),customContent=panel,backTo={showProperties()})
    }
    private fun dossierPanel()=LinearLayout(this).apply { orientation=LinearLayout.VERTICAL }
    private fun dossierLine(panel:LinearLayout,art:Int,label:String,value:String){
        val row=LinearLayout(this).apply { orientation=LinearLayout.HORIZONTAL; gravity=Gravity.CENTER_VERTICAL; background=royalTileBackground(); setPadding(dp(7),dp(5),dp(7),dp(5)) }
        row.addView(ImageView(this).apply { setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER },LinearLayout.LayoutParams(dp(40),dp(40)))
        row.addView(storeLabel(label,13f,true),LinearLayout.LayoutParams(0,-2,1f));row.addView(storeLabel(value,13f),LinearLayout.LayoutParams(0,-2,1f))
        panel.addView(row,LinearLayout.LayoutParams(-1,-2).apply { topMargin=dp(4) })
    }
    private fun dossierProgress(panel:LinearLayout,art:Int,label:String,value:Long,target:Long){ if(target>0L)panel.addView(requirementCard(art,label,value,target),LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(4)}) }
    private fun dossierArt(id:Int)=heroPortraits.getOrNull(id-1)?:R.drawable.btt_art_heroes
    private fun rarityName(r:String)=when(r){"COMMON"->tr("عادي","Common");"RARE"->tr("نادر","Rare");"LEGENDARY"->tr("أسطوري","Legendary");"EPIC"->tr("ملحمي","Epic");"MYTHIC"->tr("خرافي","Mythic");else->r}
    private fun specialtyName(r:String)=when(r){"ECONOMY"->tr("الاقتصاد","Economy");"CONSTRUCTION"->propertyName("BUILD");"TRAINING"->propertyName("TRAIN");else->propertyName(r)}
    private val weaponArts=listOf(R.drawable.ic_weapon_flame_sword,R.drawable.ic_weapon_ice_axe,R.drawable.ic_weapon_titan_shield,R.drawable.ic_weapon_dragon_spear)
    private fun weaponName(id:Int)=if(id in 1..4)operationTarget("WEAPON",id.toString())else tr("غير مجهز","Not equipped")
    private fun progressionGateText(g:JSONObject?):String {
        if(g==null)return ""
        val castle="${tr("القلعة","Castle")}: ${g.optInt("currentCastle")}/${g.optInt("castle")}"
        val realm="${if(BuildConfig.BTT_LIVE_SERVER)tr("المملكة","Kingdom")else tr("المملكة التجريبية","Preview realm")}: ${g.optInt("currentRealm")}/${g.optInt("realm")}"
        return "$castle • $realm"
    }
    private fun showHeroes(){
        if(BuildConfig.BTT_LIVE_SERVER){
            val records=snapshot?.derived?.optJSONObject("heroDossiers")?:return
            val active=records.keys().asSequence().firstOrNull{records.optJSONObject(it)?.optBoolean("active")==true}?.toIntOrNull()?:1
            showOriginalHeroes(active);return
        }
        val records=requireNotNull(snapshot).derived.getJSONObject("heroDossiers")
        val rows=(1..10).map { id -> val h=records.getJSONObject(id.toString());val status=if(!h.optBoolean("unlocked"))tr("مغلق","Locked") else if(h.optBoolean("active"))tr("نشط","Active")else "Lv ${h.optInt("level")} • ★${h.optInt("stars")}";"${heroName(id)}\n${rarityName(h.optString("rarity"))} • $status" to {showHeroDetail(id)} }
        royalChoices(tr("الأبطال","Heroes"),rows,rowIcons=(1..10).map{dossierArt(it)},tileMenu=true)
    }
    private fun showHeroDetail(id:Int){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalHeroes(id);return}
        val h=requireNotNull(snapshot).derived.getJSONObject("heroDossiers").getJSONObject(id.toString());val panel=dossierPanel();val unlocked=h.optBoolean("unlocked")
        val status=if(!unlocked)tr("غير مجند","Not recruited")else if(h.optBoolean("away"))tr("في رحلة","On expedition")else if(h.optBoolean("active"))tr("البطل النشط","Active hero")else tr("متاح","Available")
        panel.addView(ImageView(this).apply{setImageResource(dossierArt(id));scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(220)))
        panel.addView(storeLabel("${rarityName(h.optString("rarity"))} • $status • Lv ${h.optInt("level")} • ★${h.optInt("stars")}",15f,true))
        dossierLine(panel,R.drawable.btt_art_heroes,tr("التخصص","Specialty"),specialtyName(h.optString("specialty")))
        dossierProgress(panel,R.drawable.btt_art_shards,tr("الشظايا","Shards"),h.optLong("shards"),h.optLong("shardsRequired"))
        if(!unlocked)dossierLine(panel,R.drawable.btt_art_governance,tr("شروط التجنيد","Recruitment requirements"),progressionGateText(h.optJSONObject("gate")))
        if(unlocked){
            dossierLine(panel,R.drawable.btt_art_project,tr("الحد الحالي لمستوى البطل","Current hero level cap"),"${h.optInt("levelCap")}/100")
            h.optJSONObject("starRequirement")?.let { q -> dossierLine(panel,R.drawable.btt_art_medal,tr("شرط النجمة التالية","Next star requirements"),"${tr("البطل","Hero")} ${q.optInt("level")} • ${tr("القلعة","Castle")} ${q.optInt("castle")} • ${tr("شظايا","Shards")} ${q.optInt("shards")}") }
            dossierProgress(panel,R.drawable.btt_art_xp,tr("خبرة المستوى","Level XP"),h.optLong("xp"),h.optLong("xpRequired"))
            dossierLine(panel,R.drawable.btt_art_academy,tr("مستوى المهارة","Skill level"),"${h.optInt("skill")}/10")
            panel.addView(storeLabel(tr("الأرقام بين قوسين: الزيادة عند اكتمال المستوى التالي.","Parentheses: increase after the next level completes."),11f))
            val stats=h.optJSONObject("stats");val next=h.optJSONObject("nextStats")
            if(stats!=null){for((key,label,art)in listOf(Triple("health",tr("الحيوية","Health"),R.drawable.btt_art_hospital),Triple("attack",tr("الهجوم","Attack"),R.drawable.btt_art_weapons),Triple("defense",tr("الدفاع","Defense"),R.drawable.btt_art_shield))){val value=stats.optInt(key);val delta=(next?.optInt(key)?:value)-value;dossierLine(panel,art,label,"$value" + (if (delta > 0) "  (+$delta)" else ""))}
                val w=stats.optInt("weaponId");dossierLine(panel,weaponArts.getOrNull(w-1)?:R.drawable.btt_art_equipment,tr("السلاح المجهز","Equipped item"),weaponName(w))}
            dossierLine(panel,R.drawable.btt_art_xp,tr("كتب الخبرة المملوكة","Owned XP books"),h.optInt("books").toString())
            h.optJSONObject("upgrade")?.let{dossierLine(panel,R.drawable.ic_resource_gold,tr("تكلفة المستوى التالي","Next level cost"),it.optLong("gold").toString());dossierLine(panel,R.drawable.btt_art_operations,tr("مدة التطوير","Upgrade duration"),timer(it.optLong("durationMs")))}
            h.optJSONObject("skillRequirement")?.let{dossierLine(panel,R.drawable.btt_art_academy,tr("شرط المهارة التالية","Next skill requirement"),"Lv ${it.optInt("level")} • ★${it.optInt("stars")} • ${it.optLong("gold")} ${resourceName("gold")}")}
        }
        val rows=mutableListOf<Pair<String,()->Unit>>();val icons=mutableListOf<Int>()
        fun add(type:String,label:String,art:Int,allowed:Boolean){if(allowed){rows.add(label to {quote(action(type,"hero" to id),label){showHeroDetail(id)}});icons.add(art)}}
        for(q in councilArray(h,"honors")) {
            val status=if(q.optBoolean("claimed"))tr("مستلمة","Claimed")else if(q.optBoolean("ready"))tr("متاحة","Ready")else tr("غير مكتملة","Incomplete")
            val stage=q.optString("id").substringAfter('_')
            dossierLine(panel,R.drawable.btt_art_shards,tr("وسام البطل","Hero honor")+" $stage • $status","+${q.optInt("shards")} ${tr("شظايا","Shards")}\n${progressionGateText(q.optJSONObject("gate"))}\n${tr("البحث","Research")}: ${q.optInt("currentResearch")}/${q.optInt("research")} • ${tr("الحزم","Hazm")} ${q.optInt("currentHazm")}/${q.optInt("hazm")}")
            if(q.optBoolean("ready")){val key=q.optString("id");val label=tr("استلام شظايا الوسام","Claim honor shards")+" $stage";rows.add(label to {quote(action("CLAIM_HERO_HONOR","honor" to key),label){showHeroDetail(id)}});icons.add(R.drawable.btt_art_shards)}
        }
        add("RECRUIT_HERO",tr("تجنيد البطل","Recruit hero"),R.drawable.btt_art_shards,h.optBoolean("canRecruit"))
        add("HERO_XP",tr("استخدام كتاب الخبرة","Use XP book"),R.drawable.btt_art_xp,h.optBoolean("canXp"));add("UPGRADE_HERO",tr("ترقية المستوى","Upgrade level"),R.drawable.btt_art_project,h.optBoolean("canUpgrade"));add("STAR_HERO",tr("ترقية النجوم","Upgrade stars"),R.drawable.btt_art_medal,h.optBoolean("canStar"));add("HERO_SKILL",tr("ترقية المهارة","Upgrade skill"),R.drawable.btt_art_academy,h.optBoolean("canSkill"));add("EQUIP_HERO",tr("اختيار بطل نشط","Set active hero"),R.drawable.btt_art_heroes,unlocked&&!h.optBoolean("active"))
        if(unlocked){rows.add(tr("اختيار معدات البطل","Choose hero equipment") to {showHeroEquipment(id)});icons.add(R.drawable.btt_art_equipment)}
        if(cityRoute!=null){rows.add(tr("إدارة الأبطال والفيالق","Hero & corps management") to {openShared(PreviewCityRoute.Section.HEROES)});icons.add(R.drawable.btt_art_legion)}
        val job=h.optJSONObject("job");if(job!=null){rows.add(tr("تفاصيل التطوير الجاري","Active upgrade details") to {showOperations()});icons.add(R.drawable.btt_art_operations)}
        royalChoices(heroName(id),rows,rowIcons=icons,customContent=panel,backTo={showHeroes()},liveDeadline=job?.optLong("endsAtMs")?:0L,onDeadline={showHeroDetail(id)})
    }
    private fun showHeroEquipment(hero:Int){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalHeroEquipment(hero);return}
        val snap=requireNotNull(snapshot);val weapons=snap.derived.getJSONObject("weaponDossiers")
        val rows=mutableListOf<Pair<String,()->Unit>>();val icons=mutableListOf<Int>()
        for(id in 1..4){val w=weapons.getJSONObject(id.toString());if(!w.optBoolean("owned"))continue
            val owner=w.optInt("assignedHero");val label=weaponName(id)+"\n"+if(owner>0)tr("مجهز لدى: ","Assigned to: ")+heroName(owner)else tr("متاح للتجهيز","Available")
            rows.add(label to {val title=if(owner>0&&owner!=hero)tr("نقل ${weaponName(id)} من ${heroName(owner)} إلى ${heroName(hero)}","Transfer ${weaponName(id)} from ${heroName(owner)} to ${heroName(hero)}")else tr("تجهيز ${heroName(hero)}","Equip ${heroName(hero)}");quote(action("ASSIGN_WEAPON","hero" to hero,"weapon" to id),title){showHeroDetail(hero)}});icons.add(weaponArts[id-1])
        }
        rows.add(tr("نزع تجهيز البطل","Remove hero equipment") to {quote(action("ASSIGN_WEAPON","hero" to hero,"weapon" to 0),tr("نزع التجهيز","Unequip")){showHeroDetail(hero)}});icons.add(R.drawable.btt_art_equipment)
        if(cityRoute!=null){rows.add(tr("توزيع جميع الأسلحة دفعة واحدة","Edit all weapon assignments") to {openShared(PreviewCityRoute.Section.EQUIPMENT)});icons.add(R.drawable.btt_art_equipment)}
        royalChoices(heroName(hero),rows,rowIcons=icons,backTo={showHeroDetail(hero)},detail=tr("يحتفظ كل بطل بتجهيزه؛ النقل لا يغير البطل النشط.","Each hero keeps their equipment; transfer does not change the active hero."))
    }
    private fun showWeapons(){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalWeapons();return}
        val records=requireNotNull(snapshot).derived.getJSONObject("weaponDossiers")
        royalChoices(tr("المعدات","Equipment"),(1..4).map { id->val w=records.getJSONObject(id.toString());"${weaponName(id)}\n"+ (if(w.optBoolean("owned"))"Lv ${w.optInt("level")} • ${tr("صقل","Refine")} ${w.optInt("refine")}" else tr("غير مملوك","Not owned")) to {showWeaponDetail(id)} },rowIcons=weaponArts,tileMenu=true)
    }
    private fun showWeaponDetail(id:Int){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalWeaponDetail(id);return}
        val w=requireNotNull(snapshot).derived.getJSONObject("weaponDossiers").getJSONObject(id.toString());val panel=dossierPanel()
        panel.addView(ImageView(this).apply{setImageResource(weaponArts[id-1]);scaleType=ImageView.ScaleType.FIT_CENTER},LinearLayout.LayoutParams(-1,dp(175)))
        dossierLine(panel,R.drawable.btt_art_equipment,tr("المستوى والصقل","Level & refinement"),"Lv ${w.optInt("level")} • ${w.optInt("refine")}/10")
        val assigned=w.optInt("assignedHero");dossierLine(panel,R.drawable.btt_art_heroes,tr("البطل المجهز","Assigned hero"),if(assigned>0)heroName(assigned)else tr("غير مجهز","Unassigned"))
        dossierLine(panel,R.drawable.btt_art_forge,tr("مواد التصنيع","Forge materials"),w.optInt("forgeMaterials").toString());dossierLine(panel,R.drawable.btt_art_refine,tr("مواد الصقل","Refine materials"),w.optInt("refineMaterials").toString())
        if(!w.optBoolean("owned")){dossierLine(panel,R.drawable.btt_art_governance,tr("شروط التصنيع","Craft requirements"),progressionGateText(w.optJSONObject("gate")));dossierProgress(panel,R.drawable.btt_art_forge,tr("المواد المطلوبة","Required materials"),w.optLong("forgeMaterials"),w.optLong("forgeRequired"))}
        else dossierLine(panel,R.drawable.btt_art_project,tr("الحد الحالي للمستوى","Current level cap"),"${w.optInt("levelCap")}/100")
        if(w.optInt("refineMaterialRequired")>0)dossierProgress(panel,R.drawable.btt_art_refine,tr("مواد الصقل المطلوبة","Required refine materials"),w.optLong("refineMaterials"),w.optLong("refineMaterialRequired"))
        w.optJSONObject("upgrade")?.let{dossierLine(panel,R.drawable.ic_resource_iron,tr("تكلفة الحديد","Iron cost"),it.optLong("iron").toString());dossierLine(panel,R.drawable.ic_resource_gold,tr("تكلفة الذهب","Gold cost"),it.optLong("gold").toString());dossierLine(panel,R.drawable.btt_art_operations,tr("مدة التطوير","Upgrade duration"),timer(it.optLong("durationMs")))}
        if(w.optInt("refineRequirement")>0)dossierProgress(panel,R.drawable.btt_art_refine,tr("شرط الصقل التالي","Next refinement level"),w.optLong("level"),w.optLong("refineRequirement"))
        val rows=mutableListOf<Pair<String,()->Unit>>();val icons=mutableListOf<Int>()
        fun add(type:String,label:String,art:Int,allowed:Boolean,weapon:Int=id){if(allowed){rows.add(label to {quote(action(type,"weapon" to weapon),label){showWeaponDetail(id)}});icons.add(art)}}
        add("CRAFT_WEAPON",tr("تصنيع","Craft"),R.drawable.btt_art_forge,w.optBoolean("canCraft"));add("UPGRADE_WEAPON",tr("تطوير","Upgrade"),R.drawable.btt_art_project,w.optBoolean("canUpgrade"));add("REFINE_WEAPON",tr("صقل","Refine"),R.drawable.btt_art_refine,w.optBoolean("canRefine"));add("EQUIP_WEAPON",tr("تجهيز للبطل النشط","Equip to active hero"),R.drawable.btt_art_equipment,w.optBoolean("owned")&&!w.optBoolean("active"));add("EQUIP_WEAPON",tr("نزع التجهيز","Unequip"),R.drawable.btt_art_equipment,w.optBoolean("active"),0)
        val job=w.optJSONObject("job");if(job!=null){rows.add(tr("تفاصيل التطوير الجاري","Active upgrade details") to {showOperations()});icons.add(R.drawable.btt_art_operations)}
        if(BuildConfig.BTT_LIVE_SERVER) {
            originalWindow(R.layout.dialog_weapons){d->
                originalText(d,R.id.tvDialogTitle,weaponName(id))
                val info=originalText(d,R.id.tvWeaponsInfo,tr("خصائص المعدة","Equipment properties"))
                val body=requireNotNull(d.findViewById<LinearLayout>(R.id.layoutWeaponsContainer))
                body.removeAllViews();body.addView(panel)
                for((label,run) in rows)originalButton(body,label,run)
                if(job!=null) {
                    originalDeadline(d,info,job){showWeaponDetail(id)}
                    originalButton(body,tr("إدارة التطوير","Manage upgrade")){showOriginalSpeedups(job.getString("id"),back={showWeaponDetail(id)})}
                }
                originalButton(body,tr("عودة للمعدات","Back to equipment")){showOriginalWeapons()}
            }
            return
        }
        royalChoices(weaponName(id),rows,rowIcons=icons,customContent=panel,backTo={showWeapons()},liveDeadline=job?.optLong("endsAtMs")?:0L,onDeadline={showWeaponDetail(id)})
    }
    // The council is a navigation and planning layer, not a second game engine.
    private fun councilArray(obj:JSONObject,key:String):List<JSONObject> = obj.optJSONArray(key)?.let { a -> (0 until a.length()).mapNotNull{a.optJSONObject(it)} } ?: emptyList()
    private fun councilName(key:String)=plots.firstOrNull{it.key==key}?.let{tr(it.ar,it.en)} ?: if(key=="ROYAL_CAMP")tr("المعسكر الملكي","Royal camp") else key
    private fun councilArt(key:String)=plots.firstOrNull{it.key==key}?.sprite ?: R.drawable.btt_art_camp
    private fun councilNumber(value:Long)=String.format(Locale.US,"%,d",value)
    private fun councilResources(obj:JSONObject?):String=listOf("wheat","iron","gold").joinToString("   "){ k -> "${resourceName(k)} ${councilNumber(obj?.optLong(k)?:0)}" }
    private fun councilCard(parent:LinearLayout,art:Int,title:String,subtitle:String,selected:Boolean=false):LinearLayout {
        val card=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL; background=royalTileBackground(selected);setPadding(dp(8),dp(7),dp(8),dp(8))}
        val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
        row.addView(ImageView(this).apply{setImageResource(art);scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO},LinearLayout.LayoutParams(dp(88),dp(84)))
        val text=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(8),0,0,0)}
        text.addView(storeLabel(title,17f,true).apply{gravity=Gravity.START});text.addView(storeLabel(subtitle,13f).apply{gravity=Gravity.START})
        row.addView(text,LinearLayout.LayoutParams(0,-2,1f));card.addView(row,LinearLayout.LayoutParams(-1,-2))
        parent.addView(card,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=dp(7)})
        return card
    }
    private fun councilButton(parent:LinearLayout,label:String,enabled:Boolean=true,run:()->Unit){
        val button=storeLabel(label,14f,true).apply{minHeight=dp(46);background=royalTileBackground(enabled);isEnabled=enabled;isFocusable=enabled;alpha=if(enabled)1f else .55f}
        parent.addView(button,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5)})
        if(enabled)button.safeClick{activeDialog?.dismiss();run()}
    }
    private fun councilProgress(parent:LinearLayout,value:Long,maximum:Long){
        parent.addView(ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal).apply{max=1000;progress=if(maximum>0)(1000.0*value/maximum).toInt().coerceIn(0,1000)else 0;progressTintList=android.content.res.ColorStateList.valueOf(0xFFE3B968.toInt())},LinearLayout.LayoutParams(-1,dp(10)))
    }
    private fun councilBlocker(code:String):String=when {
        code.startsWith("BUILDING_REQUIREMENT:")->code.split(':').let{tr("يتطلب ${councilName(it[1])} مستوى ${it[2]}","Requires ${councilName(it[1])} level ${it[2]}")}
        code=="RESEARCH_REQUIREMENTS"->tr("مستوى البحث المطلوب غير كافٍ","Required research level not met")
        code=="MEDAL_REQUIRED"->tr("يلزم وسام تطوير","Development medal required")
        code=="QUEUE_BUSY"->tr("قائمة الأعمال مشغولة","Work queue busy")
        code=="WAITING_FOR_COMPLETION"->tr("بانتظار اكتمال العمل الجاري","Waiting for current work")
        code=="CASTLE_LEVEL_REQUIRED"->tr("يتطلب رفع مستوى القلعة","Castle upgrade required")
        code=="INSUFFICIENT_RESOURCES"->tr("الموارد غير كافية","Insufficient resources")
        code=="HAZM_REQUIREMENTS"->tr("شروط الحزم غير مكتملة","Hazm requirements not met")
        code=="REALM_LEVEL_REQUIRED"->tr("مستوى المملكة غير كافٍ","Realm level required")
        code=="LEVEL_LIMIT"->tr("المستوى الأقصى","Maximum level")
        else->code
    }
    private fun charterTrackName(track:String):String=when(track){
        "ECONOMY"->tr("ازدهار الخزينة","Treasury prosperity")
        "KNOWLEDGE"->tr("نهضة العلوم","Renaissance of knowledge")
        "EXPLORATION"->tr("طرق التجارة والاستكشاف","Trade and exploration")
        else->tr("إرث المملكة","Kingdom legacy")
    }
    private fun charterName(id:String)=charterTrackName(id.substringBeforeLast('_'))+" • "+tr("المرحلة","Stage")+" "+id.substringAfterLast('_')
    private fun charterArt(id:String):Int=when(id.substringBefore('_')){"ECONOMY"->R.drawable.btt_art_treasury;"KNOWLEDGE"->R.drawable.btt_art_academy;"EXPLORATION"->R.drawable.btt_art_caravan;else->R.drawable.btt_art_castle}
    private fun charterMetric(key:String):String=when(key){
        "castle"->tr("مستوى القلعة","Castle level");"realm"->tr("مستوى المملكة (تجريبي)","Realm level (preview)")
        "farm"->councilName("FARM_1");"mine"->councilName("MINE_1");"goldMine"->councilName("GOLD_1")
        "economy"->branchName("ECONOMY");"construction"->branchName("CONSTRUCTION");"training"->branchName("TRAINING")
        "academy"->tr("مستويات الأكاديمية المكتملة","Completed academy levels");"heritage"->tr("مستويات العمران الأساسي","Basic civic levels")
        "advancedWorks"->tr("مستويات العمران المتقدم","Advanced civic levels");"deliveries"->tr("التسليمات المستلمة","Claimed deliveries")
        "journeys"->tr("الرحلات المكتملة","Completed journeys");"heroes"->tr("الأبطال المجندون","Recruited heroes")
        "heroLevel"->tr("أعلى مستوى بطل","Highest hero level");"equipment"->tr("المعدات المملوكة","Owned equipment")
        "refinement"->tr("مجموع مستويات الصقل","Total refinement levels");"hazmCastle"->tr("حزم القلعة","Castle Hazm")
        "hazmTotal"->tr("مجموع مستويات الحزم","Total Hazm levels");"buildings30"->tr("المباني المكتملة مستوى 30","Buildings at level 30");else->key
    }
    private fun showCharters(trackIndex:Int=0){
        val data=snapshot?.derived?.optJSONObject("charters")?:return
        val tracks=listOf("ECONOMY","KNOWLEDGE","EXPLORATION","LEGACY")
        val selected=trackIndex.coerceIn(0,tracks.lastIndex)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val summary=councilCard(panel,R.drawable.btt_art_project,tr("مواثيق المملكة","Royal charters"),"${data.optInt("claimed")} / ${data.optInt("total")} • ${tr("جاهزة","Ready")}: ${data.optInt("ready")}")
        councilProgress(summary,data.optLong("claimed"),data.optLong("total"))
        summary.addView(storeLabel(tr("إنجازات دائمة ومكافآت ثابتة؛ لا تتطلب التسجيل ولا تنتهي صلاحيتها.","Permanent achievements and fixed rewards; no enrollment or expiration."),12f))
        for(c in councilArray(data,"entries").filter{it.optString("track")==tracks[selected]}){
            val id=c.optString("id");val ready=c.optBoolean("ready");val claimed=c.optBoolean("claimed")
            val status=when{claimed->tr("مستلمة","Claimed");ready->tr("جاهزة للاستلام","Ready to claim");!c.optBoolean("previous")->tr("استلم المرحلة السابقة أولاً","Claim the previous stage first");else->tr("متطلبات غير مكتملة","Incomplete requirements")}
            val card=councilCard(panel,charterArt(id),charterName(id),status,ready)
            for(r in councilArray(c,"requirements")){
                val current=r.optLong("current");val target=r.optLong("target")
                card.addView(storeLabel(charterMetric(r.optString("key"))+"  ${councilNumber(current)} / ${councilNumber(target)}",13f))
                councilProgress(card,current,target)
            }
            card.addView(storeLabel(tr("المكافأة المحددة","Fixed reward"),14f,true))
            card.addView(rewardPanel(c.optJSONObject("reward")?:JSONObject()),LinearLayout.LayoutParams(-1,-2))
            if(ready)councilButton(card,tr("استلام المكافأة","Claim reward")){quote(action("CLAIM_CHARTER","charter" to id),charterName(id)){showCharters(selected)}}
        }
        councilButton(panel,tr("تحديث التقدم","Refresh progress")){refresh{showCharters(selected)}}
        royalChoices(tr("مواثيق المملكة","Royal charters"),emptyList(),topContent=royalTabs(listOf(tr("الاقتصاد","Economy"),tr("العلوم","Knowledge"),tr("التجارة","Trade"),tr("الإرث","Legacy")),selected){showCharters(it)},customContent=panel,backTo={showEvents()})
    }
    private fun showRealmProgress(){
        if (cityRoute != null) { openShared(PreviewCityRoute.Section.PALACE); return }
        val snap=snapshot?:return;val realm=snap.derived.optJSONObject("realmProgress")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val level=realm.optInt("level",1);val points=realm.optLong("points");val base=realm.optLong("threshold");val next=realm.optLong("nextThreshold",base)
        val shared=realm.optString("mode")=="SHARED_EMULATOR"
        val head=councilCard(panel,R.drawable.btt_art_governance,tr("مستوى المملكة","Realm level"),"$level / 100 • "+(if(shared)tr("المملكة المشتركة التجريبية","Shared emulator realm")else tr("محاكاة تقدم حسابك فقط","Personal progress simulation only")))
        head.addView(storeLabel(tr("نقاط المملكة: ","Realm points: ")+councilNumber(points)))
        if(level<100){
            councilProgress(head,(points-base).coerceAtLeast(0),(next-base).coerceAtLeast(1))
            head.addView(storeLabel(tr("المتبقي للمستوى التالي: ","Points to next level: ")+councilNumber((next-points).coerceAtLeast(0))))
        }else{councilProgress(head,1,1);head.addView(storeLabel(tr("تم بلوغ الحد الأعلى","Maximum level reached")))}
        val personal=realm.optLong("personalPoints",points)
        val breakdown=realm.optJSONObject("contributions")
        val contributionCard=councilCard(panel,R.drawable.btt_art_treasury,tr("مساهمتك في المملكة","Your realm contribution"),councilNumber(personal))
        if(breakdown!=null){
            val sources=listOf("buildings" to tr("العمران","Buildings"),"research" to tr("الأبحاث","Research"),"hazm" to tr("الحزم","Hazm"),"training" to tr("التدريب المكتمل","Completed training"),"promotion" to tr("الترقيات المكتملة","Completed promotions"),"provinces" to tr("الأعمال الإقليمية","Regional works"))
            for((key,label) in sources)contributionCard.addView(storeLabel("$label: "+councilNumber(breakdown.optLong(key))))
        }
        contributionCard.addView(storeLabel(tr("لا تُحتسب الأعمال الجارية أو الملغاة.","Pending or cancelled work does not count.")))
        val palace=realm.optJSONObject("palace")?:JSONObject();val phase=when(palace.optString("phase")){"LOCKED"->tr("مغلق حتى مستوى 10","Locked until level 10");"OPEN"->tr("نافذة الحدث التجريبية مفتوحة","Preview event window open");"CLOSED"->tr("انتهت نافذة هذا الأسبوع","This week's window ended");else->tr("موعد مجدول","Scheduled")}
        val now=snap.serverMs+(SystemClock.elapsedRealtime()-snap.receivedElapsedMs)
        val court=councilCard(panel,R.drawable.img_grand_palace,tr("قصر المملكة","Realm palace"),phase+"\n"+tr("السبت 18:00–22:00 بتوقيت الرياض","Saturday 15:00–19:00 UTC"))
        val deadline=if(palace.optString("phase")=="OPEN")palace.optLong("endAtMs")else palace.optLong("nextStartAtMs")
        if(level>=10)court.addView(storeLabel(tr("المتبقي: ","Remaining: ")+timer((deadline-now).coerceAtLeast(0))))
        court.addView(storeLabel(tr("جدول تجريبي؛ التنافس الجماعي والحكم غير متاحين بعد.","Preview schedule; shared contest and reign are not available yet.")))
        for(g in councilArray(realm,"gates")){val name=when(g.optString("id")){"PALACE"->tr("قصر المملكة","Realm palace");"NEW_CIVIC_BUILDINGS"->tr("مبانٍ مدنية جديدة","New civic buildings");"ADVANCED_HEROES"->tr("أبطال متقدمون","Advanced heroes");"SEASONAL_TASKS"->tr("مهام موسمية","Seasonal tasks");else->tr("درجات قوات متقدمة","Advanced troop tiers")};val status=if(!g.optBoolean("implemented"))tr("مخطط لاحقًا","Planned")else if(g.optBoolean("unlocked"))tr("الشرط مكتمل","Requirement met")else tr("مغلق","Locked");councilCard(panel,R.drawable.btt_art_project,name,"${tr("مستوى المملكة","Realm level")} ${g.optInt("level")} • $status")}
        councilButton(panel,tr("ديوان الأقاليم","Province council")){showProvinceWorks()};councilButton(panel,tr("المهام الموسمية","Seasonal commissions")){showSeasonBoard()};councilButton(panel,tr("مواثيق المملكة","Royal charters")){showCharters()};councilButton(panel,tr("ديوان العمران","Civic works")){showHeritage()};councilButton(panel,tr("مستويات الحزم","Hazm levels")){showHazmList()};councilButton(panel,tr("تحديث","Refresh")){refresh{showRealmProgress()}}
        royalChoices(tr("تقدم المملكة","Realm progression"),emptyList(),customContent=panel,backTo={showAdministration()},liveDeadline=if(level>=10)deadline else 0L,onDeadline={showRealmProgress()})
    }
    private fun showHazmList(){
        val realm=snapshot?.derived?.optJSONObject("realmProgress")?:return;val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        for(b in councilArray(realm,"hazm")){val k=b.optString("building");val current=b.optInt("current");val q=b.optJSONObject("next");val card=councilCard(panel,councilArt(k),councilName(k),tr("الحزم","Hazm")+" $current / 10",q?.optBoolean("ready")==true);councilButton(card,tr("شروط الحزم","Hazm requirements")){showHazm(k)}}
        royalChoices(tr("ديوان الحزم","Hazm office"),emptyList(),customContent=panel,backTo={showRealmProgress()})
    }
    private fun showHazm(key:String){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalHazm(key);return}
        val snap=snapshot?:return;val realm=snap.derived.optJSONObject("realmProgress")?:return;val row=councilArray(realm,"hazm").firstOrNull{it.optString("building")==key}?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};val current=row.optInt("current");val q=row.optJSONObject("next");val running=row.optJSONObject("job")
        val card=councilCard(panel,councilArt(key),councilName(key),tr("الحزم","Hazm")+" $current / 10",q?.optBoolean("ready")==true)
        if(running!=null){card.addView(storeLabel(tr("المتبقي: ","Remaining: ")+timer(snap.remainingMs(running.optLong("endsAtMs")))));councilButton(card,tr("إدارة العملية","Manage operation")){showOperationDetail(running,councilName(key))}}
        if(q!=null){card.addView(storeLabel(tr("المستوى التالي: ","Next level: ")+q.optInt("target")));card.addView(storeLabel(councilResources(q.optJSONObject("cost"))));card.addView(storeLabel(tr("المدة الأساسية: ","Base duration: ")+timer(q.optLong("durationMs"))));card.addView(storeLabel(tr("إضافة خاصة بالمبنى قبل السقف: ","Building bonus before cap: ")+"${q.optInt("bonusPercent")}%"))
            for(r in councilArray(q,"requirements")){val k=r.optString("building");val required=r.optInt("normal");val h=r.optInt("hazm");val c=councilCard(panel,councilArt(k),councilName(k),"${r.optInt("currentNormal")} / $required • ${tr("حزم","Hazm")} ${r.optInt("currentHazm")} / $h",r.optBoolean("met"));if(!r.optBoolean("met")&&k!=key)councilButton(c,tr("عرض المبنى","View building")){showCouncilBuilding(k)}}
            if(q.optInt("storageBonusPercent")>0)card.addView(storeLabel(tr("زيادة سعة المخزن من الحزم: ","Hazm storage bonus: ")+"${q.optInt("storageBonusPercent")}%"))
            val research=q.optJSONObject("research");if(research!=null){val branch=research.optString("branch");val label=when(branch){"CONSTRUCTION"->tr("بحث البناء","Construction research");"ECONOMY"->tr("بحث الاقتصاد","Economy research");else->tr("بحث التدريب","Training research")};val researchCard=councilCard(panel,branchArt(branch),label,"${research.optInt("current")} / ${research.optInt("required")}",research.optBoolean("met"));if(!research.optBoolean("met"))councilButton(researchCard,tr("فتح الأبحاث","Open research")){showResearch()}}
            card.addView(storeLabel(tr("الموارد الناقصة: ","Resource deficit: ")+councilResources(q.optJSONObject("deficit"))))
            card.addView(storeLabel(tr("العجز بعد جمع الإنتاج: ","Deficit after collection: ")+councilResources(q.optJSONObject("afterCollection"))))
            if(key in setOf("BARRACKS_1","BARRACKS_2","ARCHERY_RANGE") && q.optInt("target")==10)card.addView(storeLabel(tr("اكتمال هذه الترقية يفتح T10","Completion unlocks T10")))
            val needed=q.optInt("requiredRealm");val level=realm.optInt("level");val gate=councilCard(panel,R.drawable.btt_art_governance,tr("مستوى المملكة","Realm level"),"$level / $needed",level>=needed);councilButton(gate,tr("تقدم المملكة","Realm progression")){showRealmProgress()}
            val blockers=q.optJSONArray("blockers");if(blockers!=null)for(i in 0 until blockers.length())card.addView(storeLabel(councilBlocker(blockers.optString(i))))
            if(running==null)councilButton(card,tr("ترقية الحزم مستوى واحدًا","Upgrade one Hazm level"),q.optBoolean("ready")){quote(action("UPGRADE_HAZM","building" to key),councilName(key)){showHazm(key)}}
        }else card.addView(storeLabel(tr("الحزم 10 مكتملة","Hazm 10 complete")))
        royalChoices(councilName(key),emptyList(),customContent=panel,backTo={showHazmList()},liveDeadline=running?.optLong("endsAtMs")?:0L,onDeadline={showHazm(key)})
    }
    private fun developmentChoiceTitle(o:JSONObject):String {
        val a=o.getJSONObject("action")
        val level=if(o.isNull("toLevel"))"" else " → "+o.getInt("toLevel")
        val from=if(a.optString("type")=="PROMOTE")" T"+a.getInt("tier")+" → T"+a.getInt("toTier") else ""
        val treatment=if(a.optString("type")=="HEAL_GROUP")" • "+(if(a.optString("priority")=="FAST")tr("الأسرع","Fastest") else tr("الأعلى قوة","Elite first"))+" × "+a.getInt("amount") else ""
        return workDeskTitle(o)+level+from+treatment
    }
    private fun showDevelopmentPlan(){
        val snap=snapshot?:return
        val d=snap.derived.optJSONObject("administration")?.optJSONObject("development")?:return
        developmentDraft.bind("city",snap.revision)
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val header=councilCard(panel,R.drawable.btt_art_operations,tr("الأعمال المتوازية","Parallel development"),tr("عمل واحد لكل طابور مستقل","One order per independent queue"))
        councilButton(header,tr("تحديث الخيارات","Refresh options")){activeDialog?.dismiss();refresh{showDevelopmentPlan()}}
        for(g in councilArray(d,"groups")){
            val group=g.getString("group");val choices=councilArray(g,"choices")
            val selected=developmentDraft.get(group)
            val c=councilCard(panel,R.drawable.btt_art_operations,CityDevelopmentPresentation.group(group),selected?.let{it.label+" × "+it.amount}?:tr("لم يُحدد عمل","No order selected"))
            if(choices.isEmpty())c.addView(storeLabel(tr("لا توجد أعمال متاحة بالشروط والرصيد الحاليين.","No work available with current requirements and balance.")))
            else councilButton(c,tr("اختيار العمل","Choose work")){
                royalChoices(CityDevelopmentPresentation.group(group),choices.map{o->
                    val label=developmentChoiceTitle(o)
                    (label+"\n"+workDeskResources(o.getJSONObject("cost"))+(if(o.getInt("maxAmount")>1&&o.getJSONObject("action").optString("type")!="HEAL_GROUP")" • "+tr("للوحدة","per unit") else "")) to {
                        val max=o.getInt("maxAmount")
                        fun select(n:Int){
                            if(snapshot?.revision!=snap.revision){showDevelopmentPlan();return}
                            val a=JSONObject(o.getJSONObject("action").toString())
                            if(a.has("amount"))a.put("amount",n)
                            developmentDraft.select(group,a.toString(),label,n,max);showDevelopmentPlan()
                        }
                        if(o.getJSONObject("action").optString("type")=="HEAL_GROUP")select(max)
                        else if(max==1)select(1)
                        else {
                            val edit=EditText(this).apply{inputType=android.text.InputType.TYPE_CLASS_NUMBER;setSingleLine(true);setText(minOf(max,100).toString())}
                            activeDialog?.dismiss()
                            dialog(AlertDialog.Builder(this).setTitle(label).setMessage("1 – $max").setView(edit)
                                .setNegativeButton(tr("رجوع","Back")){_,_->showDevelopmentPlan()}
                                .setPositiveButton(tr("اختيار","Select")){_,_-> val n=edit.text.toString().toIntOrNull();if(n!=null&&n in 1..max)select(n) else {Toast.makeText(this,tr("عدد غير صالح","Invalid quantity"),Toast.LENGTH_SHORT).show();showDevelopmentPlan()}})
                        }
                    }
                },R.drawable.btt_art_operations,backTo={showDevelopmentPlan()})
            }
            if(selected!=null)councilButton(c,tr("إزالة الاختيار","Remove choice")){developmentDraft.clear(group);showDevelopmentPlan()}
        }
        val orders=developmentDraft.orders()
        councilButton(panel,tr("معاينة الخطة كاملة","Preview complete plan")+" ("+orders.size+")",orders.isNotEmpty()){
            val list=org.json.JSONArray();orders.forEach{list.put(JSONObject(it.actionJson))}
            quote(action("START_DEVELOPMENT_PLAN","orders" to list),tr("اعتماد الأعمال المتوازية","Start parallel development")){showDevelopmentPlan()}
        }
        royalChoices(tr("خطة تطوير المدينة","City development plan"),emptyList(),customContent=panel,backTo={showAdministration()})
    }
    private fun showCastleRoadmap(){
        val snap=snapshot?:return
        val d=snap.derived.optJSONObject("administration")?.optJSONObject("castleRoadmap")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val cap=d.isNull("target")
        val h=councilCard(panel,R.drawable.btt_art_governance,tr("خارطة تطوير القلعة","Castle roadmap"),
            if(cap)tr("اكتملت المستويات العادية","Normal levels complete") else d.getInt("current").toString()+" → "+d.getInt("target"))
        councilButton(h,tr("تحديث الخارطة","Refresh roadmap")){activeDialog?.dismiss();refresh{showCastleRoadmap()}}
        if(cap)councilButton(h,tr("مستويات الحزم","Hazm levels")){showHazm("CASTLE")}
        else {
            h.addView(storeLabel(tr("التكلفة المتبقية","Remaining cost")+": "+workDeskResources(d.getJSONObject("remainingCost"))))
            h.addView(storeLabel(tr("الموارد الناقصة حاليًا","Current shortfall")+": "+workDeskResources(d.getJSONObject("missing"))))
            h.addView(storeLabel(tr("ميداليات مطلوبة / ناقصة","Medals required / missing")+" "+d.getInt("medals")+" / "+d.getInt("missingMedals")))
            h.addView(storeLabel(tr("إجمالي أزمنة العمل الأساسية، وليس موعد انتهاء","Total base work time, not completion ETA")+": "+timer(d.getLong("baseWorkMs"))))
            for(j in councilArray(d,"steps")){
                val c=councilCard(panel,operationArt(j.getString("kind"),j.getString("target")),workDeskTitle(j),j.getInt("from").toString()+" → "+j.getInt("to"))
                if(j.getString("status")=="RUNNING")c.addView(storeLabel(tr("قيد التنفيذ","In progress")+" • "+OccasionPresentation.date(j.getLong("endsAtMs"))))
                else {
                    c.addView(storeLabel(workDeskResources(j.getJSONObject("cost"))))
                    if(j.getBoolean("readyNow"))councilButton(c,tr("معاينة بدء العمل","Preview start")){quote(j.getJSONObject("action"),workDeskTitle(j)){showCastleRoadmap()}}
                    else c.addView(storeLabel(tr("بانتظار الشروط أو الطابور أو الموارد","Waiting for requirements, queue or resources")))
                }
            }
        }
        royalChoices(tr("خارطة القلعة","Castle roadmap"),emptyList(),customContent=panel,backTo={showAdministration(2)})
    }
    private fun showAdministration(tab:Int=0,onlyReady:Boolean=false){
        val snap=snapshot?:return;val data=snap.derived.optJSONObject("administration")?:return
        val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val buildings=councilArray(data,"buildings")
        val production=councilArray(data,"production")
        val now=snap.serverMs+(SystemClock.elapsedRealtime()-snap.receivedElapsedMs)
        val labels=listOf(tr("مجلس المملكة","Council"),tr("الخزينة","Treasury"),tr("العمران","Construction"),tr("التوقعات","Forecast"),tr("السجل","Ledger"))
        fun reload(){activeDialog?.dismiss();refresh{showAdministration(tab,onlyReady)}}
        val head=councilCard(panel,R.drawable.btt_art_governance,labels[tab],tr("آخر قراءة منذ ${(now-data.optLong("asOfMs",now)).coerceAtLeast(0)/1000} ثانية","Snapshot ${(now-data.optLong("asOfMs",now)).coerceAtLeast(0)/1000}s ago"))
        councilButton(head,tr("تحديث البيانات","Refresh data")){reload()}
        if(tab==0||tab==2){
            councilButton(head,tr("خطة تطوير المدينة","City development plan")){showDevelopmentPlan()}
            councilButton(head,tr("خارطة تطوير القلعة","Castle roadmap")){showCastleRoadmap()}
        }
        if(tab==0){
            if(cityAgenda!=null){
                councilButton(head,tr("ديوان العمليات الموحد","Unified operation desk")){showCityAgenda()}
                if(cityRoute!=null)councilButton(head,tr("دليل أنظمة المملكة","Kingdom systems directory")){showConnectedDirectory()}
            }
            councilButton(head,tr("مستوى المملكة والحزم","Realm level & Hazm")){showRealmProgress()}
        }
        when(tab){
            0->{
                val ready=buildings.count{it.optBoolean("ready")}
                val treasury=councilCard(panel,R.drawable.btt_art_treasury,tr("الخزينة والإنتاج","Treasury & production"),councilResources(snap.state.optJSONObject("resources")))
                councilButton(treasury,tr("إدارة الموارد","Manage resources")){showAdministration(1)}
                val build=councilCard(panel,R.drawable.btt_art_project,tr("ديوان البناء","Construction office"),tr("$ready مبانٍ جاهزة للتطوير من ${buildings.size}","$ready of ${buildings.size} buildings ready to upgrade"))
                councilButton(build,tr("ترقية المباني","Building upgrades")){showAdministration(2)}
                val ops=councilCard(panel,R.drawable.btt_art_operations,tr("الأعمال الجارية","Active work"),"${data.optInt("activeJobs")} • ${tr("القوافل","Caravans")} ${activeCaravans().size}/${caravanLimit()}")
                councilButton(ops,tr("مركز العمليات","Operations center")){showOperations()};councilButton(ops,tr("الرحلات والقوافل","Journeys & caravans")){showTravelHub()}
                val civic=councilCard(panel,R.drawable.btt_art_trade,tr("التجارة والعمران","Trade & civic works"),tr("الطلبات التجارية ومشاريع التراث","Trade orders and heritage projects"));councilButton(civic,tr("التجارة","Trade")){showTrade()};councilButton(civic,tr("المشاريع","Projects")){showHeritage()}
            }
            1->{
                for(p in production){val k=p.optString("resource");val pending=p.optLong("pending");val capacity=p.optLong("capacity");val c=councilCard(panel,councilArt(p.optString("building")),resourceName(k),tr("الرصيد","Balance")+": "+councilNumber(p.optLong("balance"))+"\n"+tr("الإنتاج / ساعة","Production / hour")+": "+String.format(Locale.US,"%.1f",p.optDouble("perHour"))+" (+${p.optInt("bonus")}%)")
                    c.addView(storeLabel("${councilNumber(pending)} / ${councilNumber(capacity)}",16f,true));councilProgress(c,pending,capacity)
                    c.addView(storeLabel(if(pending>=capacity)tr("المخزن ممتلئ","Storage full")else tr("الامتلاء بالمعدل الحالي: ","Full at current rate: ")+timer(p.optLong("fullInMs"))))
                    councilButton(c,tr("جمع ","Collect ")+resourceName(k),pending>0){quote(action("COLLECT_RESOURCE","resource" to k),tr("جمع المورد","Collect resource")){showAdministration(1)}}
                }
                councilButton(panel,tr("جمع جميع الموارد","Collect all resources"),production.any{it.optLong("pending")>0}){quote(action("COLLECT"),tr("جمع جميع الموارد","Collect all resources")){showAdministration(1)}}
                councilButton(panel,tr("دفتر الإيرادات والمصروفات","Income & expense ledger")){showTreasuryLedger()}
                councilButton(panel,tr("تخطيط الاحتياجات المستقبلية","Plan future needs")){showAdministration(3)}
            }
            2->{
                councilButton(panel,if(onlyReady)tr("عرض جميع المباني","Show all buildings")else tr("عرض الجاهزة فقط","Show ready only")){showAdministration(2,!onlyReady)}
                val sorted=buildings.filter{!onlyReady||it.optBoolean("ready")}.sortedWith(compareByDescending<JSONObject>{it.optJSONObject("running")!=null}.thenByDescending{it.optString("building")=="CASTLE"}.thenByDescending{it.optBoolean("ready")})
                for(b in sorted){val k=b.optString("building");val level=b.optInt("level");val status=when{b.optJSONObject("running")!=null->tr("قيد التطوير","Upgrading");b.optBoolean("ready")->tr("جاهز","Ready");level>=30->tr("الحزم","Hazm");else->tr("متطلبات غير مكتملة","Requirements pending")};val card=councilCard(panel,councilArt(k),councilName(k),"${tr("المستوى","Level")} $level • $status\n"+if(level<30)councilResources(b.optJSONObject("cost"))else "",b.optBoolean("ready"));councilButton(card,tr("متطلبات الترقية","Upgrade requirements")){showCouncilBuilding(k)}}
                if(sorted.isEmpty())panel.addView(storeLabel(tr("لا توجد ترقية جاهزة حاليًا","No upgrade currently ready")))
            }
            3->{
                panel.addView(storeLabel(tr("توقع دون إنفاق أو جمع أو بدء عمليات جديدة. يشمل انتهاء الأعمال المسجلة؛ ليس رصيدًا متاحًا الآن.","Projection with no new spending, collection or jobs. Includes scheduled completions; not current spendable balance."),13f))
                for(f in councilArray(data,"forecasts")){val h=f.optInt("hours");val c=councilCard(panel,R.drawable.btt_art_granary,tr("بعد $h ساعة","After $h hours"),tr("الأعمال المتوقع اكتمالها","Scheduled completions")+": ${f.optInt("completed")}");c.addView(storeLabel(tr("الرصيد المتوقع","Projected balance"),14f,true));c.addView(storeLabel(councilResources(f.optJSONObject("balance"))));c.addView(storeLabel(tr("المخزون غير المجموع","Uncollected stock"),14f,true));c.addView(storeLabel(councilResources(f.optJSONObject("pending"))))}
                councilButton(panel,tr("العودة للخزينة","Back to treasury")){showAdministration(1)}
            }
            4->{
                councilButton(panel,tr("دفتر الخزينة","Treasury ledger")){showTreasuryLedger()}
                val log=snap.state.optJSONArray("completionLog");val entries=if(log==null)emptyList()else(0 until log.length()).mapNotNull{log.optJSONObject(it)}.sortedByDescending{it.optLong("atMs")}
                if(entries.isEmpty())panel.addView(storeLabel(tr("لا توجد أعمال مكتملة بعد","No completed work yet")))
                for(e in entries){val kind=e.optString("kind");val target=e.optString("target");val at=java.text.SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US).format(java.util.Date(e.optLong("atMs")));councilCard(panel,operationArt(kind,target),operationName(kind),operationTarget(kind,target)+"\n"+at)}
                councilButton(panel,tr("سجل القوافل","Caravan journal")){showExpeditionJournal()};councilButton(panel,tr("البريد الملكي","Royal mail")){showRoyalMail()}
            }
        }
        royalChoices(tr("مجلس إدارة المملكة","Kingdom council"),emptyList(),customContent=panel,topContent=royalTabs(labels,tab){showAdministration(it)},backTo=if(tab==0)null else ({showAdministration()}))
    }
    private fun showCouncilBuilding(key:String,backTo:(()->Unit)?=null){
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalBuilding(key,backTo);return}
        val snap=snapshot?:return;val data=snap.derived.optJSONObject("administration")?:return
        if((snap.state.optJSONObject("buildings")?.optInt(key)?:0)>=30){showHazm(key);return}
        val b=councilArray(data,"buildings").firstOrNull{it.optString("building")==key}?:return
        val level=b.optInt("level");val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val card=councilCard(panel,councilArt(key),councilName(key),if(level>=30)tr("المستوى الأقصى","Maximum level")else "$level → ${b.optInt("nextLevel")}",b.optBoolean("ready"))
        val running=b.optJSONObject("running")
        if(running!=null){card.addView(storeLabel(tr("الوقت المتبقي","Remaining time")+": "+timer(snap.remainingMs(running.optLong("endsAtMs")))));councilButton(card,tr("إدارة التطوير الجاري","Manage active upgrade")){showOperationDetail(running,councilName(key))}}
        if(level<30){
            card.addView(storeLabel(tr("التكلفة","Cost")+": "+councilResources(b.optJSONObject("cost")),14f,true));card.addView(storeLabel(tr("المدة بالمزايا الحالية","Duration with current bonuses")+": "+timer(b.optLong("durationMs"))))
            val costs=b.optJSONObject("cost")?:JSONObject();val deficit=b.optJSONObject("deficit")?:JSONObject();val after=b.optJSONObject("afterCollection")?:JSONObject()
            for(k in listOf("wheat","iron","gold")){val required=costs.optLong(k);val missing=deficit.optLong(k);card.addView(storeLabel(resourceName(k)+": ${councilNumber(required-missing)} / ${councilNumber(required)} • "+tr("العجز بعد الجمع","Deficit after collecting")+" ${councilNumber(after.optLong(k))}"));councilProgress(card,required-missing,required)}
            val effects=councilArray(b,"effects")
            if(effects.isNotEmpty()){
                val effectCard=councilCard(panel,councilArt(key),tr("فوائد المستوى التالي","Next level benefits"),tr("بالمزايا الحالية","With current bonuses"))
                for(e in effects){val label=when(e.optString("key")){"POWER"->tr("قوة المبنى","Building power");"PRODUCTION"->tr("الإنتاج في الساعة","Production per hour");"STORAGE"->tr("سعة التخزين","Storage capacity");"CAMP"->tr("سعة المعسكر","Camp capacity");"TROOP_TIER"->tr("أعلى درجة جنود مفتوحة","Highest unlocked troop tier");"HEAL_BATCH"->tr("سعة العلاج لكل دفعة","Healing per batch");"BUILDING_CAP"->tr("الحد الأعلى للمباني","Building level cap");else->e.optString("key")};effectCard.addView(storeLabel(label+": "+String.format(Locale.US,"%,.1f",e.optDouble("current"))+" → "+String.format(Locale.US,"%,.1f",e.optDouble("next"))))}
            }
            panel.addView(storeLabel(tr("شروط ترقية المستوى التالي","Next level requirements"),16f,true))
            val requirements=councilArray(b,"requirementsStatus")
            if(requirements.isEmpty())card.addView(storeLabel(tr("لا توجد شروط مبانٍ إضافية","No additional building requirements")))
            for(req in requirements){
                val dep=req.optString("building");val required=req.optInt("required");val current=req.optInt("current");val met=req.optBoolean("met")
                val row=councilCard(panel,councilArt(dep),councilName(dep),"$current / $required • "+if(met)tr("مكتمل","Met")else tr("غير مكتمل","Missing"),met)
                councilProgress(row,current.toLong(),required.toLong())
                if(!met)councilButton(row,tr("اذهب إلى المبنى","Go to building")){showCouncilBuilding(dep){showCouncilBuilding(key,backTo)}}
            }
            val req=b.optJSONObject("requirements")
            val research=req?.optInt("research")?:0
            if(research>0){val current=snap.state.optJSONObject("research")?.optInt("CONSTRUCTION")?:0;val row=councilCard(panel,R.drawable.btt_art_research_construction,tr("بحث البناء","Construction research"),"$current / $research",current>=research);councilProgress(row,current.toLong(),research.toLong());if(current<research)councilButton(row,tr("ترقية بحث البناء","Upgrade construction research")){quote(action("RESEARCH","branch" to "CONSTRUCTION"),branchName("CONSTRUCTION")){showCouncilBuilding(key,backTo)}}}
            val medals=req?.optInt("medals")?:0
            if(medals>0){val owned=snap.state.optJSONObject("inventory")?.optInt("DEVELOPMENT_MEDAL")?:0;card.addView(storeLabel(tr("أوسمة التطوير","Development medals")+": $owned / $medals",14f,true))}
            val unlocks=councilArray(b,"unlocks")
            if(unlocks.isNotEmpty()){val row=councilCard(panel,R.drawable.btt_art_project,tr("المباني المستفيدة من هذه الترقية","Buildings benefiting from this upgrade"),tr("تحقق شرطًا واحدًا؛ قد تبقى شروط أخرى.","Fulfills one condition; other requirements may remain."));for(u in unlocks){val dep=u.optString("building");councilButton(row,councilName(dep)+" • "+tr("المستوى","Level")+" ${u.optInt("nextLevel")}"){showCouncilBuilding(dep){showCouncilBuilding(key,backTo)}}}}
            val blockers=b.optJSONArray("blockers");if(blockers!=null)for(i in 0 until blockers.length())card.addView(storeLabel(councilBlocker(blockers.optString(i)),13f,true))
            if(running==null)councilButton(card,tr("ترقية المستوى التالي","Upgrade next level"),b.optBoolean("ready")){quote(action("UPGRADE_BUILDING","building" to key),councilName(key)){showCouncilBuilding(key,backTo)}}
            if(running==null && b.optJSONArray("blockers")?.let{arr->(0 until arr.length()).any{arr.optString(it)=="QUEUE_BUSY"}}==true)councilButton(card,tr("عرض أعمال البناء الجارية","View active construction")){showOperations()}
            councilButton(card,tr("إدارة الموارد","Manage resources")){showAdministration(1)}
            councilButton(card,tr("تحديث البيانات","Refresh data")){refresh{showCouncilBuilding(key,backTo)}}
        }
        royalChoices(councilName(key),emptyList(),customContent=panel,backTo=backTo?:{showAdministration(2)},liveDeadline=running?.optLong("endsAtMs")?:data.optLong("constructionEndsAtMs"),onDeadline={showCouncilBuilding(key,backTo)})
    }
    private fun treasuryActionName(kind:String):String=when(kind){
        "COLLECT","COLLECT_RESOURCE"->tr("جمع الإنتاج","Production collected")
        "UPGRADE_BUILDING"->tr("تكلفة تطوير مبنى","Building upgrade cost")
        "RESEARCH","STUDY_ACADEMY"->tr("تكلفة البحث","Research cost")
        "EXPLORE","EXPLORE_CARAVAN","START_CARAVAN_PLAN"->tr("تكلفة القافلة","Caravan cost")
        "COMPLETE_EXPLORE"->tr("عودة القافلة","Caravan return")
        "CANCEL_JOB","CANCEL_EXPEDITION","CANCEL_DELIVERY"->tr("استرداد بعد الإلغاء","Cancellation refund")
        "BUY_ITEM","BUY_SKIN"->tr("شراء من المتجر","Store purchase")
        "UPGRADE_HERO","UPGRADE_WEAPON","UPGRADE_SKIN","HERO_SKILL"->tr("تكلفة التطوير","Upgrade cost")
        "ACCEPT_DELIVERY"->tr("تكلفة الطلب التجاري","Trade order cost")
        "BUILD_HERITAGE"->tr("تكلفة مشروع عمراني","Civic project cost")
        "CLAIM_CHARTER"->tr("مكافأة ميثاق ملكي","Royal charter reward")
        "TRAIN","PROMOTE","HEAL","HEAL_GROUP"->operationName(kind)
        else->when{kind.startsWith("CLAIM_")->tr("استلام مكافأة","Reward claimed");kind.startsWith("PRACTICE_GUILD_")->tr("نشاط التحالف التجريبي","Practice guild activity");else->kind}
    }
    private fun showTreasuryLedger(filter:Int=0,page:Int=0){
        val state=snapshot?.state?:return;val entries=councilArray(state,"treasuryLedger").asReversed();val panel=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL}
        val keys=listOf("wheat","iron","gold");val filtered=entries.filter{e->val d=e.optJSONObject("delta")?:JSONObject();when(filter){1->keys.any{d.optLong(it)>0};2->keys.any{d.optLong(it)<0};else->true}}
        val income=JSONObject();val expense=JSONObject();for(k in keys){income.put(k,entries.sumOf{(it.optJSONObject("delta")?.optLong(k)?:0L).coerceAtLeast(0L)});expense.put(k,entries.sumOf{-(it.optJSONObject("delta")?.optLong(k)?:0L).coerceAtMost(0L)})}
        val head=councilCard(panel,R.drawable.btt_art_treasury,tr("الرصيد الحالي","Current balance"),councilResources(state.optJSONObject("resources")))
        head.addView(storeLabel(tr("الإيرادات المسجلة","Recorded income")+": "+councilResources(income),14f,true));head.addView(storeLabel(tr("المصروفات المسجلة","Recorded expenditure")+": "+councilResources(expense),14f,true));head.addView(storeLabel(tr("آخر ${entries.size} حركة فقط (الحد 80). لا يشمل أرصدة ما قبل التحديث أو الإنتاج غير المجموع.","Latest ${entries.size} entries only (limit 80). Excludes pre-update balances and uncollected production."),12f))
        councilButton(head,tr("تحديث السجل","Refresh ledger")){refresh{showTreasuryLedger(filter,page)}}
        val last=((filtered.size-1).coerceAtLeast(0))/12;val actual=page.coerceIn(0,last)
        if(filtered.isEmpty())panel.addView(storeLabel(tr("لا توجد حركات مسجلة بهذا التصنيف","No recorded movements in this filter")))
        for(e in filtered.drop(actual*12).take(12)){val d=e.optJSONObject("delta")?:JSONObject();val kind=e.optString("kind");val target=e.optString("target");val at=java.text.SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.US).format(java.util.Date(e.optLong("atMs")));val name=when(kind){"UPGRADE_BUILDING"->councilName(target);"COLLECT_RESOURCE"->resourceName(target);"RESEARCH"->branchName(target);"CLAIM_CHARTER"->charterName(target);"BUILD_HERITAGE"->heritageName(target);else->""};val c=councilCard(panel,R.drawable.btt_art_treasury,treasuryActionName(kind),listOf(name,at).filter{it.isNotBlank()}.joinToString(" • "))
            for(k in keys){val n=d.optLong(k);if(n!=0L)c.addView(storeLabel(resourceName(k)+": "+(if(n>0)"+" else "")+councilNumber(n),15f,true).apply{setTextColor(if(n>0)0xFFB5D79C.toInt() else 0xFFE7B0A0.toInt())})}
            c.addView(storeLabel(tr("الرصيد بعد الحركة","Balance after movement")+": "+councilResources(e.optJSONObject("balance")),12f))
        }
        if(actual>0)councilButton(panel,tr("الصفحة السابقة","Previous page")){showTreasuryLedger(filter,actual-1)}
        if(actual<last)councilButton(panel,tr("الصفحة التالية","Next page")){showTreasuryLedger(filter,actual+1)}
        royalChoices(tr("دفتر الخزينة","Treasury ledger"),emptyList(),customContent=panel,topContent=royalTabs(listOf(tr("الكل","All"),tr("إيرادات","Income"),tr("مصروفات","Expenses")),filter){showTreasuryLedger(it)},backTo={showAdministration(1)})
    }
    private fun showTravelHub(){
        royalChoices(tr("ديوان الرحلات","Travel office"),listOf(tr("خريطة المملكة","Kingdom map") to {showWorld()},tr("أسطول القوافل","Caravan fleet") to {showCaravanFleet()},tr("استكشاف المعالم","Landmark exploration") to {showAdventures()},tr("التجارة","Trade") to {showTrade()},tr("سجل القوافل","Caravan journal") to {showExpeditionJournal()}),rowIcons=listOf(R.drawable.btt_art_world,R.drawable.btt_art_caravan,R.drawable.btt_art_academy,R.drawable.btt_art_trade,R.drawable.btt_art_mail),tileMenu=true,backTo={showAdministration()})
    }

    private fun showResearch() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalResearch();return}
        royalChoices(tr("الأبحاث والقائد","Research & commander"),listOf(
            tr("الأبحاث الأساسية","Basic research") to { showResearchBranch(false) },
            tr("مهارات القائد","Commander skills") to { showResearchBranch(true) },
            tr("الأكاديمية الملكية","Royal academy") to { showAcademy() },
            tr("ديوان العمران","Civic works") to { showHeritage() },
            tr("خصائص المملكة","Kingdom properties") to { showProperties() },
            tr("العمليات الجارية","Active operations") to { showOperations() }
        ),rowIcons=listOf(R.drawable.btt_art_academy,R.drawable.btt_art_commander,R.drawable.btt_art_wisdom,R.drawable.btt_art_project,R.drawable.btt_art_governance,R.drawable.btt_art_operations),tileMenu=true)
    }
    private fun showResearchBranch(skills:Boolean) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalResearch(if(skills) 2 else 0);return}
        val s=requireNotNull(snapshot).state;val data=if(skills)s.getJSONObject("commander").getJSONObject("skills")else s.getJSONObject("research")
        val branches=listOf("ECONOMY","CONSTRUCTION","TRAINING")
        val rows=branches.map { b-> "${branchName(b)}\n${tr("المستوى","Level")}: ${data.optInt(b)}" to { quote(action(if(skills)"COMMANDER_SKILL" else "RESEARCH","branch" to b),branchName(b)) } }+listOf(tr("عودة للأبحاث والقائد","Back to research & commander") to { showResearch() })
        royalChoices(if(skills)tr("مهارات القائد","Commander skills")else tr("الأبحاث الأساسية","Basic research"),rows,detail=if(skills)"${tr("النقاط المتاحة","Available points")}: ${s.getJSONObject("commander").optInt("points")}" else "",rowIcons=branches.map {branchArt(it)}+R.drawable.btt_art_academy,tileMenu=true)
    }
    private fun branchArt(id:String):Int=when(id){"ECONOMY"->R.drawable.btt_art_research_economy;"CONSTRUCTION"->R.drawable.btt_art_research_construction;"TRAINING"->R.drawable.btt_art_research_training;else->R.drawable.btt_art_academy}
    private fun branchName(id:String):String=when(id){"ECONOMY"->tr("الاقتصاد","Economy");"CONSTRUCTION"->tr("البناء","Construction");"TRAINING"->tr("التدريب","Training");else->id}
    private fun studyName(id:String):String=when(id){"AGRICULTURE"->tr("الزراعة المتقدمة","Advanced agriculture");"METALLURGY"->tr("صناعة المعادن","Metallurgy");"TREASURY"->tr("إدارة الخزانة","Treasury");"ENGINEERING"->tr("الهندسة الملكية","Royal engineering");"MEDICINE"->tr("الطب الملكي","Royal medicine");"LOGISTICS"->tr("إدارة المعسكر","Camp administration");"SCHOLARSHIP"->tr("علوم المملكة","Royal scholarship");else->id}
    private fun studyProperty(id:String):String=when(id){"WHEAT"->resourceName("wheat");"IRON"->resourceName("iron");"GOLD"->resourceName("gold");"BUILD"->tr("سرعة البناء","Building speed");"HEAL"->tr("سرعة العلاج","Healing speed");"CAMP"->tr("سعة المعسكر","Camp capacity");"RESEARCH"->tr("سرعة الأبحاث","Research speed");else->id}
    private fun showAcademy() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalResearch(1);return}
        val snap=requireNotNull(snapshot);val arr=snap.derived.optJSONArray("academy") ?: org.json.JSONArray();val rows=mutableListOf<Pair<String,()->Unit>>()
        val j=jobs().firstOrNull { it.optString("kind") in setOf("RESEARCH","ACADEMY") }
        if(j!=null)rows.add("${tr("بحث جارٍ", "Active research")} • ${studyName(j.optString("target"))} • ${timer(snap.remainingMs(j.optLong("endsAtMs")))}" to { showStudyJob(j) })
        for(i in 0 until arr.length()) {
            val d=arr.optJSONObject(i) ?: continue;val name=studyName(d.optString("id"));val next=d.optJSONObject("next")
            val label="$name • ${d.optInt("level")}/5 • ${studyProperty(d.optString("property"))} +${d.optInt("bonus")}%"
            rows.add(label to { showStudy(d,next) })
        }
        rows.add(tr("الأبحاث الأساسية", "Basic research") to { showResearch() })
        royalChoices(tr("الأكاديمية الملكية", "Royal academy"),rows,R.drawable.btt_art_academy,tr("سبعة مسارات مستقلة، خمسة مستويات لكل مسار. تشترك مع الأبحاث الأساسية في طابور واحد. الخصائص تتغير بعد اكتمال البحث.", "Seven paths, five levels each. Shares one queue with basic research. Bonuses activate on completion."),rowIcons=(if(j!=null)listOf(R.drawable.ic_speedup_15m) else emptyList())+listOf(R.drawable.btt_art_qanat,R.drawable.btt_art_forge,R.drawable.btt_art_mint,R.drawable.btt_art_project,R.drawable.btt_art_bimaristan,R.drawable.btt_art_camp,R.drawable.btt_art_wisdom,R.drawable.btt_art_academy))
    }
    private fun showStudy(d:JSONObject,next:JSONObject?) {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalResearch(1,selected=d.getString("id"));return}
        val name=studyName(d.optString("id"));val rows=mutableListOf<Pair<String,()->Unit>>()
        var details="${studyProperty(d.optString("property"))} +${d.optInt("bonus")}%"
        if(next!=null){
            val r=next.optJSONObject("resources") ?: JSONObject()
            details+="\n${tr("القلعة", "Castle")}: ${next.optInt("castle")} • ${branchName(next.optString("branch"))}: ${next.optInt("basicLevel")}\n${resourceName("wheat")} ${r.optLong("wheat")} | ${resourceName("iron")} ${r.optLong("iron")} | ${resourceName("gold")} ${r.optLong("gold")}\n${tr("المدة الأساسية", "Base duration")}: ${timer(next.optLong("durationMs"))}"
            if(d.optBoolean("eligible"))rows.add(tr("معاينة البحث وتأكيده", "Preview and confirm research") to { quote(action("STUDY_ACADEMY","study" to d.optString("id")),name) })
        }
        rows.add(tr("عودة للأكاديمية", "Back to academy") to { showAcademy() })
        royalChoices(name,rows,R.drawable.btt_art_academy,details)
    }
    private fun showStudyJob(j:JSONObject) {
        val snap=requireNotNull(snapshot)
        royalChoices(tr("البحث الجاري", "Active research"),listOf(tr("تحديث الحالة", "Refresh state") to { refresh { showResearch() } },tr("التسريع", "Speed up") to { speedups(j) },tr("إلغاء البحث واستعادة نصف الموارد", "Cancel and refund half resources") to { quote(action("CANCEL_JOB","jobId" to j.getString("id")),tr("إلغاء البحث", "Cancel research")) }),R.drawable.btt_art_academy,"${studyName(j.optString("target"))} • ${timer(snap.remainingMs(j.optLong("endsAtMs")))}")
    }
    private fun showMilestones() {
        if(BuildConfig.BTT_LIVE_SERVER){showOriginalCastleRewards();return}
        royalChoices(tr("مكافآت القلعة", "Castle milestones"), listOf(2,5,10,15,20,25,30).map { level ->
            tr("مستوى $level", "Level $level") to { quote(action("CLAIM_MILESTONE", "milestone" to "CASTLE_$level"), tr("استلام المكافأة", "Claim reward")) }
        })
    }
}
