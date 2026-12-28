package com.zeekoltd.breakthethrones

import android.view.View
import android.Manifest
import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.Dialog
import android.content.Context 
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.AnimationUtils
import android.view.animation.LinearInterpolator
import android.view.animation.TranslateAnimation
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope


import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.io.File
import java.io.FileOutputStream
import java.util.Locale

class MainActivity : CitySceneActivity() {
    override val useConnectedCity: Boolean get() = BuildConfig.BTT_LIVE_SERVER
    override fun attachBaseContext(newBase: android.content.Context) {
        super.attachBaseContext(newBase)
    }


    private lateinit var tvTotalGold: TextView
    private lateinit var tvTotalIron: TextView
    private lateinit var tvTotalWheat: TextView
    private lateinit var tvPlayerLevel: TextView
    private lateinit var pbPlayerMP: ProgressBar
    private lateinit var imgMainPlayerAvatar: ImageView
    private lateinit var tvVipTimerUI: TextView 
    private lateinit var tvMainTotalPower: TextView 
    private lateinit var tvWeeklyTimerUI: TextView
    private lateinit var imgFloatingCastleEvent: ImageView
    
    private lateinit var imgImperialGate: ImageView
    
    private val gameHandler = Handler(Looper.getMainLooper())
    private var doubleBackToExitPressedOnce = false
    private var isActivityResumed = false
    private var gameInitialized = false
    private var gameInitStarted = false
    private var localLoadRunning = false
    
    private var isReportDialogOpen = false
    private var isNewsPlaying = false

    private var displayedGold = -1L
    private var displayedIron = -1L
    private var displayedWheat = -1L
    private var displayedPower = -1L
    private var goldAnimator: ValueAnimator? = null
    private var ironAnimator: ValueAnimator? = null
    private var wheatAnimator: ValueAnimator? = null
    private var powerAnimator: ValueAnimator? = null

    private val requestPermissionLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { isGranted: Boolean ->
        if (!isGranted) {
            Toast.makeText(this, LanguageManager.tr("تنبيه: لن تصلك إشعارات اكتمال البناء والتدريب!", "Warning: You won't receive building and training notifications!"), Toast.LENGTH_LONG).show()
        }
    }

    private val pickImageLauncher = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (BuildConfig.BTT_LIVE_SERVER) return@registerForActivityResult
        uri?.let {
            val internalPath = copyImageToInternalStorage(it)
            if (internalPath != null) {
                GameState.selectedAvatarUri = internalPath
                PlayerSaveStorage.prefs(this)
                    .edit().putString("PLAYER_CUSTOM_AVATAR", internalPath).apply()
                
                GameState.saveGameData(this)
                updateAvatarImages()
                SoundManager.playClick()
                DialogManager.showGameMessage(this, LanguageManager.tr("تغيير الصورة", "Change Avatar"), LanguageManager.tr("تم حفظ صورتك الملكية في خزائن اللعبة!", "Your royal avatar has been saved in the empire's vaults!"), R.drawable.ic_vip_crown)
            } else {
                DialogManager.showGameMessage(this, LanguageManager.tr("خطأ", "Error"), LanguageManager.tr("فشل في حفظ الصورة!", "Failed to save the image!"), R.drawable.ic_settings_gear)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (BuildConfig.BTT_LIVE_SERVER) return
        setContentView(R.layout.activity_main)
        listOf(R.id.btnRoyalCamp,R.id.btnStrategyAlliance,R.id.btnStrategyEvents,R.id.strategyBanner).forEach { findViewById<View>(it)?.visibility = View.GONE }
        SceneViewportController.bind(this)
        EdgeToEdgeImmersive.apply(this)
        LanguageManager.init(this)
        PlayerSaveStorage.convertLegacyAnonymous(this)
        // The city is kept invisible until the account check and local restore are complete.
        // Do not decode the default castle or display any placeholder player state.
        imgImperialGate = findViewById(R.id.imgImperialGate)
        TransitionHelper.openGate(this, imgImperialGate)
        SceneViewportController.fitText(findViewById(R.id.tvPlayerLevel))
        SoundManager.init(this)
        // Do not load player state, start timers, or run game UI before the privacy decision.
        DialogManager.showPrivacyPolicyDialog(this) {
            DialogManager.showAdPrivacyChoiceDialog(this, isInitial = true) {
                DialogManager.showInitialAccountChoice(this) {
                    if (!gameInitialized && !gameInitStarted && !isFinishing) beginGameInitialization()
                }
            }
        }
    }

    private var nextCloudRetryAt = 0L

    private fun beginGameInitialization() {
        if (gameInitialized || gameInitStarted || isFinishing || isDestroyed) return
        gameInitStarted = true
        showStartupLoading()
        // Let the loading overlay reach a rendered frame before touching account storage.
        val overlay = findViewById<View>(R.id.startupLoadingOverlay)
        overlay.post { overlay.postOnAnimation {
            if (!isFinishing && !isDestroyed && !gameInitialized) checkStartupAccount()
        } }
    }

    private fun showStartupLoading() {
        findViewById<TextView>(R.id.tvStartupLoadingTitle).text = LanguageManager.tr("يرجى الانتظار", "Please wait")
        findViewById<TextView>(R.id.tvStartupLoadingMessage).text = LanguageManager.tr("جارٍ تحميل بيانات اللعبة…", "Loading game data…")
        findViewById<View>(R.id.startupLoadingOverlay).visibility = View.VISIBLE
    }

    private fun hideStartupLoading() {
        findViewById<View>(R.id.startupLoadingOverlay).visibility = View.GONE
    }

    private fun checkStartupAccount() {
        val before = PlayerSaveStorage.localIdentity(this)
        FirebaseAccountRepository.currentUser(this)?.takeIf { FirebaseAccountRepository.canCloudSync(it) }?.let { PlayerSaveStorage.recordGuestForGoogle(this, before, it.uid) }
        val identity = PlayerSaveStorage.activateCurrentSession(this)
        PlayerSaveStorage.migrateLegacyOnce(this, identity)
        val user = FirebaseAccountRepository.currentUser(this)
        if (!FirebaseAccountRepository.canCloudSync(user) || user?.uid != identity) {
            startLocalGameAfterAccountCheck()
            return
        }
        val generation = PlayerSaveStorage.identityGeneration(this)
        val prefs = PlayerSaveStorage.forIdentity(this, identity)
        CloudSaveRepository.invalidateServerCheck(this, identity)
        var settled = false
        fun current() = !isFinishing && !isDestroyed &&
            FirebaseAccountRepository.currentUser(this)?.uid == identity &&
            PlayerSaveStorage.localIdentity(this) == identity && PlayerSaveStorage.identityGeneration(this) == generation
        fun finishCheck(snapshot: CloudSaveRepository.Snapshot?, error: Exception?) {
            if (settled || !current()) return
            settled = true
            val hasLocal = PlayerSaveStorage.hasProgress(this, identity)
            val ok = if (snapshot == null || error != null) false else if (snapshot.hasProgress) {
                val localRevision = prefs.getLong("LAST_CLOUD_REVISION", 0L)
                if (!hasLocal || snapshot.revision > localRevision) {
                    GameState.restoreCloudSnapshot(this, snapshot.json, snapshot.revision, snapshot.playerProfile, snapshot.profileRevision)
                } else if (snapshot.profileRevision > prefs.getLong("CLOUD_PROFILE_REVISION", 0L)) {
                    GameState.restoreCloudProfileOnly(this, snapshot.playerProfile, snapshot.profileRevision)
                } else true
            } else {
                // Only a confirmed empty server account may receive guest progress.
                val imported = PlayerSaveStorage.importPendingGuest(this, identity)
                if (snapshot.playerProfile == null) prefs.edit().remove("CLOUD_PROFILE_SYNCED_FINGERPRINT").remove("CLOUD_PROFILE_REVISION").commit()
                imported && GameState.restoreCloudProfileOnly(this, snapshot.playerProfile, snapshot.profileRevision)
            }
            if (ok) {
                prefs.edit().remove("PENDING_LOCAL_GUEST").remove("CLOUD_CONFLICT_OVERRIDE_REVISION").remove("CLOUD_PROFILE_OVERRIDE_REVISION").commit()
                CloudSaveRepository.confirmServerCheck(this, identity)
                startLocalGameAfterAccountCheck {
                    // Commit only after the complete local state is loaded, not when the worker starts.
                    GameState.saveGameData(this) { saved -> if (saved) runOnUiThread {
                        if (current()) {
                            if (snapshot?.hasProgress == false) CloudSaveRepository.markLocalProgressForUpload(this, identity)
                            CloudSaveRepository.onForeground(this)
                        }
                    } }
                }
            } else {
                CloudSaveRepository.invalidateServerCheck(this, identity)
                nextCloudRetryAt = android.os.SystemClock.elapsedRealtime() + 120_000L
                if (hasLocal) startLocalGameAfterAccountCheck()
                else {
                    hideStartupLoading()
                    DialogManager.showStartupCloudChoice(this,
                    LanguageManager.tr("تعذر الاتصال", "Connection unavailable"),
                    LanguageManager.tr("لم نتمكن من فتح تقدمك. تحقق من اتصال الإنترنت وحاول مجددًا، أو تابع كضيف.", "We couldn't load your progress. Check your internet connection and try again, or continue as a guest."),
                    LanguageManager.tr("إعادة المحاولة", "Try again"), LanguageManager.tr("المتابعة كضيف", "Continue as guest"),
                    onConfirm = { gameInitStarted = false; beginGameInitialization() },
                    onCancel = {
                        if (current()) {
                            FirebaseAccountRepository.signOut(this)
                            PlayerSaveStorage.activateIdentity(this, PlayerSaveStorage.localGuestIdentity(this))
                            startLocalGameAfterAccountCheck()
                        }
                    })
                }
            }
        }
        val timeout = Runnable { finishCheck(null, IllegalStateException("Connection timed out")) }
        gameHandler.postDelayed(timeout, 35_000L)
        FirebaseAccountRepository.ensureCurrentProfile(this) { error -> runOnUiThread {
            if (!current() || settled) return@runOnUiThread
            if (error != null) { gameHandler.removeCallbacks(timeout); finishCheck(null, error) }
            else CloudSaveRepository.restore(this) { snapshot, restoreError -> runOnUiThread {
                gameHandler.removeCallbacks(timeout); finishCheck(snapshot, restoreError)
            } }
        } }
    }

    private var cloudRetryRunning = false
    private fun retryCloudWhenReady() {
        if (!gameInitialized || !isActivityResumed || !hasWindowFocus() || cloudRetryRunning ||
            GameState.savesSuppressedForDeletion || RewardedAdsManager.hasUnsettledRequest() ||
            android.os.SystemClock.elapsedRealtime() < nextCloudRetryAt) return
        val identity = PlayerSaveStorage.localIdentity(this)
        if (!CloudSaveRepository.needsServerCheck(this, identity)) return
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
        val network = cm.activeNetwork ?: return
        if (cm.getNetworkCapabilities(network)?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED) != true) return
        nextCloudRetryAt = android.os.SystemClock.elapsedRealtime() + 120_000L
        cloudRetryRunning = true
        val generation = PlayerSaveStorage.identityGeneration(this)
        val prefs = PlayerSaveStorage.forIdentity(this, identity)
        var finished = false
        fun valid() = !isFinishing && !isDestroyed && PlayerSaveStorage.localIdentity(this) == identity &&
            PlayerSaveStorage.identityGeneration(this) == generation && FirebaseAccountRepository.currentUser(this)?.uid == identity
        fun finishRetry() { finished = true; cloudRetryRunning = false }
        val timeout = Runnable { finishRetry() }
        gameHandler.postDelayed(timeout, 35_000L)
        FirebaseAccountRepository.ensureCurrentProfile(this) { profileError -> runOnUiThread {
            if (finished || !valid()) return@runOnUiThread
            if (profileError != null) { gameHandler.removeCallbacks(timeout); finishRetry() }
            else CloudSaveRepository.restore(this) { snapshot, error -> runOnUiThread {
                if (finished || !valid()) return@runOnUiThread
                gameHandler.removeCallbacks(timeout)
                if (error != null || snapshot == null) { finishRetry(); return@runOnUiThread }
                val newer = (snapshot.hasProgress && snapshot.revision > prefs.getLong("LAST_CLOUD_REVISION", 0L)) ||
                    snapshot.profileRevision > prefs.getLong("CLOUD_PROFILE_REVISION", 0L)
                if (newer) {
                    if (!hasWindowFocus() || !isActivityResumed) { finishRetry(); return@runOnUiThread }
                    GameState.saveGameData(this) { saved -> runOnUiThread {
                        finishRetry()
                        if (saved && valid() && hasWindowFocus() && isActivityResumed) {
                            GameState.beginIdentityTransition()
                            recreate()
                        }
                    } }
                } else {
                    if (snapshot.playerProfile == null) prefs.edit().remove("CLOUD_PROFILE_SYNCED_FINGERPRINT").remove("CLOUD_PROFILE_REVISION").commit()
                    CloudSaveRepository.confirmServerCheck(this, identity)
                    if (!snapshot.hasProgress) CloudSaveRepository.markLocalProgressForUpload(this, identity)
                    CloudSaveRepository.onForeground(this)
                    finishRetry()
                }
            } }
        } }
    }

    private fun startLocalGameAfterAccountCheck(onReady: () -> Unit = {}) {
        if (gameInitialized || localLoadRunning || isFinishing || isDestroyed) return
        localLoadRunning = true
        showStartupLoading()
        val identity = PlayerSaveStorage.activateCurrentSession(this)
        val appContext = applicationContext
        val generation = PlayerSaveStorage.identityGeneration(appContext)
        fun sameIdentity() = PlayerSaveStorage.localIdentity(appContext) == identity &&
            PlayerSaveStorage.identityGeneration(appContext) == generation
        lifecycleScope.launch {
            // Restore/decrypt and process offline progress without blocking the UI or its spinner.
            // Serialize the state mutation with the existing GameState save lock.
            val loaded = withContext(Dispatchers.IO) {
                synchronized(GameState) {
                    if (!sameIdentity()) false else try {
                        PlayerSaveStorage.migrateLegacyOnce(appContext, identity)
                        LocalNotificationManager.restoreScheduledNotifications(appContext)
                        GameState.initializeDataLists()
                        GameState.loadGameDataAndProcessOffline(appContext)
                        GameState.refreshTranslations()
                        GameState.calculatePower()
                        sameIdentity()
                    } catch (error: Exception) {
                        android.util.Log.e("MainActivity", "Unable to load player state", error)
                        false
                    }
                }
            }
            localLoadRunning = false
            if (isFinishing || isDestroyed) return@launch
            if (!loaded || !sameIdentity()) {
                hideStartupLoading()
                DialogManager.showStartupCloudChoice(this@MainActivity,
                    LanguageManager.tr("تعذر تحميل البيانات", "Unable to load data"),
                    LanguageManager.tr("لم يكتمل تحميل تقدمك. حاول مجددًا دون بدء لعبة جديدة.", "Your progress could not be loaded. Try again without starting a new game."),
                    LanguageManager.tr("إعادة المحاولة", "Try again"), LanguageManager.tr("خروج", "Exit"),
                    onConfirm = { recreate() }, onCancel = { finish() })
                return@launch
            }
            initializeGameAfterPrivacy()
            onReady()
        }
    }

    private fun castleSprite(): Int = GameState.activeCastleSkin.sprite

    fun refreshCastleSkin() {
        if (!gameInitialized) return
        val img = findViewById<View>(R.id.plotCastle)?.findViewById<ImageView>(R.id.imgBuilding) ?: return
        val sprite = castleSprite()
        if (img.tag != sprite) {
            img.setImageResource(sprite)
            img.tag = sprite
            (img.parent as? View)?.requestLayout()
        }
    }

    private fun plotSprite(id: String): Int = when (id) {
        "CASTLE" -> castleSprite()
        "FARM_1" -> R.drawable.city_building_wheat
        "MINE_1" -> R.drawable.city_building_iron
        "GOLD_1" -> R.drawable.city_building_gold
        "BARRACKS_1" -> R.drawable.city_building_infantry
        "BARRACKS_2" -> R.drawable.city_building_cavalry
        else -> R.drawable.city_building_hospital
    }

    private fun plotName(id: String): String = when (id) {
        "CASTLE" -> LanguageManager.tr("القلعة", "Castle")
        "FARM_1" -> LanguageManager.tr("مزرعة القمح", "Wheat Farm")
        "MINE_1" -> LanguageManager.tr("منجم الحديد", "Iron Mine")
        "GOLD_1" -> LanguageManager.tr("منجم الذهب", "Gold Mine")
        "BARRACKS_1" -> LanguageManager.tr("ثكنة المشاة", "Infantry Barracks")
        "BARRACKS_2" -> LanguageManager.tr("ثكنة الفرسان", "Cavalry Barracks")
        else -> LanguageManager.tr("دار الشفاء", "Hospital")
    }

    private fun initializeGameAfterPrivacy() {
        if (gameInitialized || isFinishing || isDestroyed) return
        initViews()
        // Inflate the actual saved skins and levels directly, with no default-city frame.
        GameState.myPlots.forEach { setupPlot(it) }
        setupFloatingEventIcon()
        updateHudUI()
        updateAvatarImages()
        setupActionListeners()
        applyLanguageTexts()
        gameInitialized = true
        findViewById<View>(R.id.sceneViewport).visibility = View.VISIBLE
        hideStartupLoading()
        startGameLoop()
        if (isActivityResumed) {
            val prefs = getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
            SoundManager.updateSettings(prefs.getBoolean("MUSIC", true), prefs.getBoolean("SFX", true))
            SoundManager.playBGM(this, R.raw.bgm_city)
            gameHandler.postDelayed({ showPendingOfflineMessages() }, 500L)
        }
        checkPendingLevelUps()
        gameHandler.postDelayed({ checkAndRunSpotlightTutorial() }, 1500L)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun refreshCityBuildingNameplates() {
        GameState.myPlots.forEach { plot ->
            findViewById<View>(plot.slotId)?.findViewById<CityBuildingNameplateView>(R.id.tvCityBuildingName)
                ?.bind(plotName(plot.idCode), plot.level)
        }
    }

    fun applyLanguageTexts() {
        GameState.myPlots.forEach { plot ->
            val label = plotName(plot.idCode)
            val container = findViewById<View>(plot.slotId)
            container?.findViewById<CityBuildingNameplateView>(R.id.tvCityBuildingName)?.bind(label, plot.level)
            container?.findViewById<ImageView>(R.id.imgBuilding)?.contentDescription = label
        }
        findViewById<TextView>(R.id.tvSettingsText)?.text = LanguageManager.tr("الإعدادات", "Settings")
        findViewById<TextView>(R.id.tvCastleRewardsText)?.text = LanguageManager.tr("مكافآت القلعة", "Castle Rewards")
        findViewById<TextView>(R.id.tvWeeklyQuestsText)?.text = LanguageManager.tr("المهام الأسبوعية", "Weekly Quests")
        findViewById<TextView>(R.id.tvNavArenaText)?.text = LanguageManager.tr("ساحة الغزوات", "Arena")
        findViewById<TextView>(R.id.tvTavernText)?.text = LanguageManager.tr("قاعة الأساطير", "Tavern")
        findViewById<TextView>(R.id.tvWeaponsText)?.text = LanguageManager.tr("الأسلحة", "Weapons")
        findViewById<TextView>(R.id.tvFormationText)?.text = LanguageManager.tr("الفيلق", "Formation")
        findViewById<TextView>(R.id.tvPalaceText)?.text = LanguageManager.tr("قصر المجد", "Palace")
        findViewById<TextView>(R.id.tvNavHeroesText)?.text = LanguageManager.tr("الأبطال", "Heroes")
        findViewById<TextView>(R.id.tvNavQuestsText)?.text = LanguageManager.tr("المهام", "Quests")
        findViewById<TextView>(R.id.tvNavCityText)?.text = LanguageManager.tr("خريطة المعركة", "Battle Map")
        findViewById<TextView>(R.id.tvNavStoreText)?.text = LanguageManager.tr("المتجر", "Store")
        findViewById<TextView>(R.id.tvNavBagText)?.text = LanguageManager.tr("الحقيبة", "Bag")
    }



    fun checkAndRunSpotlightTutorial() {
        if (!isActivityResumed) return 
        
        val rootLayout = window.decorView as ViewGroup
        
        when (GameState.tutorialStep) {
            0 -> {
                val btnCastleContainer = findViewById<View>(R.id.plotCastle)
                val btnCastle = btnCastleContainer?.findViewById<ImageView>(R.id.imgBuilding) ?: return
                SpotlightView.show(this, rootLayout, btnCastle, LanguageManager.tr("أهلاً بك في إمبراطوريتك يا زعيم!\nلنبدأ بترقية القلعة، قلب الإمبراطورية.", "Welcome to your empire, Chief!\nLet's start by upgrading the Castle, the heart of the empire.")) {
                    GameState.tutorialStep = 1; GameState.saveGameData(this)
                }
            }
            3 -> {
                val btnBarracksContainer = findViewById<View>(R.id.plotBarracksL1)
                val btnBarracks = btnBarracksContainer?.findViewById<ImageView>(R.id.imgBuilding) ?: return
                SpotlightView.show(this, rootLayout, btnBarracks, LanguageManager.tr("رائع! القلعة تطورت.\nالآن اضغط على الثكنة لإعداد جيشك.", "Great! The Castle has been upgraded.\nNow tap on the Barracks to prepare your army.")) {
                    GameState.tutorialStep = 4; GameState.saveGameData(this)
                }
            }
            6 -> {
                val btnQuests = findViewById<View>(R.id.btnNavQuests) ?: return
                SpotlightView.show(this, rootLayout, btnQuests, LanguageManager.tr("جيشك مستعد!\nهنا تجد المهام اليومية لتستلم جوائزك المذهلة. تصفحها وأغلق النافذة للعودة.", "Your army is ready!\nHere you will find daily quests to claim amazing rewards. Browse them and close the window to return.")) {
                    GameState.tutorialStep = 7; GameState.saveGameData(this)
                }
            }
            8 -> {
                val btnProfile = findViewById<View>(R.id.layoutAvatarClick) ?: return
                SpotlightView.show(this, rootLayout, btnProfile, LanguageManager.tr("يجب أن يعرف الجميع من هو الحاكم!\nهنا يمكنك تعديل اسمك وصورتك متى شئت. ألقِ نظرة وأغلقها.", "Everyone must know who the ruler is!\nHere you can change your name and avatar whenever you want. Take a look and close it.")) {
                    GameState.tutorialStep = 9; GameState.saveGameData(this)
                }
            }
            10 -> {
                val btnCastleRewards = findViewById<View>(R.id.layoutCastleRewardsClick) ?: return
                SpotlightView.show(this, rootLayout, btnCastleRewards, LanguageManager.tr("الترقية لها فوائد ضخمة!\nهنا تجد مكافآت كلما طورت قلعتك.", "Upgrading has huge benefits!\nHere you find rewards every time you upgrade your castle.")) {
                    GameState.tutorialStep = 11; GameState.saveGameData(this)
                }
            }
            12 -> {
                val btnHeroes = findViewById<View>(R.id.btnNavHeroes) ?: return
                SpotlightView.show(this, rootLayout, btnHeroes, LanguageManager.tr("لا قوة بلا قادة!\nهنا يمكنك ترقية وتجهيز أبطالك الملحميين.", "No power without leaders!\nHere you can upgrade and equip your epic heroes.")) {
                    GameState.tutorialStep = 13; GameState.saveGameData(this)
                }
            }
            14 -> {
                val btnWeapons = findViewById<View>(R.id.layoutWeaponsClick) ?: return
                SpotlightView.show(this, rootLayout, btnWeapons, LanguageManager.tr("الحديد والنار!\nهذه هي الحدادة، حيث تصنع الأسلحة الأسطورية لفيالقك.", "Iron and Fire!\nThis is the Blacksmith, where you forge legendary weapons for your legions.")) {
                    GameState.tutorialStep = 15; GameState.saveGameData(this)
                }
            }
            16 -> {
                val btnFormation = findViewById<View>(R.id.layoutFormationClick) ?: return
                SpotlightView.show(this, rootLayout, btnFormation, LanguageManager.tr("أين يذهب كل هذا العتاد؟\nهنا تضع جنودك وأسلحتك وأبطالك في التشكيلة الدفاعية لحماية مدينتك.", "Where does all this gear go?\nHere you deploy your troops, weapons, and heroes in the defensive formation to protect your city.")) {
                    GameState.tutorialStep = 17; GameState.saveGameData(this)
                }
            }
            18 -> {
                val btnTavern = findViewById<View>(R.id.layoutTavernClick) ?: return
                SpotlightView.show(this, rootLayout, btnTavern, LanguageManager.tr("هل تبحث عن أبطال جدد؟\nفي قاعة الأساطير تستخدم الدعوات الملكية لاستدعاء الأقوى!", "Looking for new heroes?\nIn the Hall of Legends, you use royal summons to call upon the strongest!")) {
                    GameState.tutorialStep = 19; GameState.saveGameData(this)
                }
            }
            20 -> {
                val btnBag = findViewById<View>(R.id.btnNavBag) ?: return
                SpotlightView.show(this, rootLayout, btnBag, LanguageManager.tr("خزانتك الخاصة!\nهنا تُحفظ صناديق الموارد وتسريعات البناء التي تجمعها.", "Your private vault!\nHere, resource chests and building speedups you collect are stored.")) {
                    GameState.tutorialStep = 21; GameState.saveGameData(this)
                }
            }
            22 -> {
                val btnStore = findViewById<View>(R.id.btnNavStore) ?: return
                SpotlightView.show(this, rootLayout, btnStore, LanguageManager.tr("وأخيراً، المتجر الإمبراطوري!\nيمكنك من هنا شراء التسريعات، الموارد، أو تغيير زينة مدينتك بالكامل.", "Finally, the Imperial Store!\nFrom here you can buy speedups, resources, or completely change your city's decorations.")) {
                    GameState.tutorialStep = 23; GameState.saveGameData(this)
                }
            }
            24 -> {
                if (!GameState.isStarterPackClaimed) {
                    DialogManager.showStarterPackDialog(this)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (BuildConfig.BTT_LIVE_SERVER) return
        if (::imgImperialGate.isInitialized) TransitionHelper.openGate(this, imgImperialGate)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !isFinishing && !isDestroyed) EdgeToEdgeImmersive.apply(this)
    }

    override fun onResume() {
        super.onResume()
        if (BuildConfig.BTT_LIVE_SERVER) return
        TransitionHelper.onResume(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        EdgeToEdgeImmersive.apply(this)
        isActivityResumed = true
        getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit().putBoolean("IS_FOREGROUND", true).apply()
        if (!gameInitialized) return
        CloudSaveRepository.onForeground(this)
        GameState.onAppResume(this)
        refreshCastleSkin() 
        val prefs = getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val isMusicOn = prefs.getBoolean("MUSIC", true)
        val isSfxOn = prefs.getBoolean("SFX", true)
        SoundManager.updateSettings(isMusicOn, isSfxOn)
        GameState.calculatePower()
        
        applyLanguageTexts()
        updateHudUI()
        
        SoundManager.playBGM(this, R.raw.bgm_city)
        gameHandler.post { checkPendingReports() }

        Handler(Looper.getMainLooper()).postDelayed({
            showPendingOfflineMessages()
        }, 500)
    }

    override fun onPause() {
        if (BuildConfig.BTT_LIVE_SERVER) { super.onPause(); return }
        TransitionHelper.onPause(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        RewardedAdsManager.onHostPaused(this)
        super.onPause()
        isActivityResumed = false
        getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit().putBoolean("IS_FOREGROUND", false).apply()
        
        if (gameInitialized) {
            GameState.onAppPause()
            GameState.saveGameData(this) { saved -> if (saved) CloudSaveRepository.onBackground(this) }
        }
        SoundManager.pauseBGM()
    }
    
    override fun onStop() {
        super.onStop()
        if (BuildConfig.BTT_LIVE_SERVER) return
        TransitionHelper.onStop(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
    }

    override fun onDestroy() {
        if (BuildConfig.BTT_LIVE_SERVER) { super.onDestroy(); return }
        TransitionHelper.cancel(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        super.onDestroy()
        isActivityResumed = false
        getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit().putBoolean("IS_FOREGROUND", false).apply()
        gameHandler.removeCallbacksAndMessages(null)
        goldAnimator?.cancel(); ironAnimator?.cancel(); wheatAnimator?.cancel(); powerAnimator?.cancel()
    }

    override fun onBackPressed() {
        if (BuildConfig.BTT_LIVE_SERVER) { super.onBackPressed(); return }
        if (gameInitStarted && !gameInitialized) return
        if (doubleBackToExitPressedOnce) {
            finishAffinity() 
            return
        }
        this.doubleBackToExitPressedOnce = true
        Toast.makeText(this, LanguageManager.tr("اضغط مرة أخرى للخروج من الإمبراطورية", "Press again to exit the Empire"), Toast.LENGTH_SHORT).show()
        Handler(Looper.getMainLooper()).postDelayed({ doubleBackToExitPressedOnce = false }, 2000)
    }

    private fun initViews() {
        tvTotalGold = findViewById(R.id.tvTotalGold); tvTotalIron = findViewById(R.id.tvTotalIron)
        tvTotalWheat = findViewById(R.id.tvTotalWheat); tvPlayerLevel = findViewById(R.id.tvPlayerLevel)
        pbPlayerMP = findViewById(R.id.pbPlayerMP)
        imgMainPlayerAvatar = findViewById(R.id.imgMainPlayerAvatar); tvVipTimerUI = findViewById(R.id.tvVipTimerUI)
        tvMainTotalPower = findViewById(R.id.tvMainTotalPower); tvWeeklyTimerUI = findViewById(R.id.tvWeeklyTimerUI)
        imgFloatingCastleEvent = findViewById(R.id.imgFloatingCastleEvent)
        imgImperialGate = findViewById(R.id.imgImperialGate)
    }

    private fun setupFloatingEventIcon() {
        val floatAnim = TranslateAnimation(0f, 0f, -10f, 15f)
        floatAnim.duration = 1500; floatAnim.repeatMode = android.view.animation.Animation.REVERSE
        floatAnim.repeatCount = android.view.animation.Animation.INFINITE
        imgFloatingCastleEvent.startAnimation(floatAnim)
    }

    private fun setupActionListeners() {
        findViewById<View>(R.id.btnSettings)?.setOnClickListener { SoundManager.playClick(); DialogManager.showSettingsDialog(this) }
        findViewById<View>(R.id.layoutAvatarClick)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showPlayerProfileDialog(this, onPickImage = { showAvatarSelectionDialog() }, onChangeName = { showChangeNameDialog() }) }
        findViewById<View>(R.id.layoutVipClick)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showVipDialog(this) }
        findViewById<View>(R.id.layoutCastleRewardsClick)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showCastleRewardsDialog(this, GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1) }
        
        findViewById<View>(R.id.layoutWeeklyQuestsClick)?.setOnClickListener { 
            SoundManager.playWindowOpen()
            DialogManager.showWeeklyQuestsDialog(this) 
        }

        findViewById<View>(R.id.layoutTavernClick)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showSummoningTavernDialog(this) }
        findViewById<View>(R.id.layoutWeaponsClick)?.setOnClickListener { SoundManager.playBlacksmith(); DialogManager.showWeaponsDialog(this) }
        findViewById<View>(R.id.layoutFormationClick)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showFormationDialog(this) }
        findViewById<View>(R.id.btnNavHeroes)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showHeroesDialog(this) }
        findViewById<View>(R.id.btnNavQuests)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showQuestsDialog(this) }
        findViewById<View>(R.id.btnNavBag)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showBagDialog(this) }
        findViewById<View>(R.id.btnNavStore)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showStoreDialog(this) }
        
        findViewById<View>(R.id.btnNavArena)?.setOnClickListener { 
            SoundManager.playClick()
            TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, ArenaActivity::class.java))
        }
        
        findViewById<View>(R.id.btnNavCity)?.setOnClickListener { 
            SoundManager.playClick()
            TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, BattlefieldActivity::class.java))
        } 
        
        findViewById<View>(R.id.btnNavPalace)?.setOnClickListener { 
            SoundManager.playClick()
            TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, PalaceActivity::class.java))
        }
    }

    private fun checkPendingReports() {
        if (!isActivityResumed || isReportDialogOpen) return
        
        if (GameState.pendingBattleReports.isNotEmpty()) {
            val report = GameState.pendingBattleReports.removeAt(0) 
            GameState.saveGameData(this)
            
            if (report.isGatherReport) {
                isReportDialogOpen = true
                SoundManager.playWindowOpen()
                val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
                d.setContentView(R.layout.dialog_game_message)
                d.findViewById<TextView>(R.id.tvMessageTitle)?.text = report.title
                d.findViewById<TextView>(R.id.tvMessageBody)?.text = report.message
                val resIcon = if (report.lootGold > 0) R.drawable.ic_resource_gold else if (report.lootIron > 0) R.drawable.ic_resource_iron else R.drawable.ic_resource_wheat
                d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(resIcon)
                d.findViewById<Button>(R.id.btnMessageOk)?.setOnClickListener { 
                    SoundManager.playClick()
                    d.dismiss() 
                }
                d.setOnDismissListener {
                    isReportDialogOpen = false
                    checkPendingReports()
                }
                d.show()
            } else {
                DialogManager.showBattleReportDialog(this, report)
                
                if (report.hasRevenge && report.revengeNodeId != -1) {
                    gameHandler.postDelayed({
                        showRevengeWarningDialog(report.revengeNodeId)
                    }, 500)
                }
            }
        }
    }

    private fun showRevengeWarningDialog(nodeId: Int) {
        if (!isActivityResumed) return
        isReportDialogOpen = true 
        
        SoundManager.playWindowOpen()
        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        
        val tvTitle = d.findViewById<TextView>(R.id.tvMessageTitle)
        tvTitle?.text = LanguageManager.tr("⚠️ تحذير هجوم وشيك ⚠️", "⚠️ Warning: Imminent Attack ⚠️")
        tvTitle?.setTextColor(Color.parseColor("#FF5252")) 
        
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = LanguageManager.tr("العدو لم يُهزم! لقد قام بحشد قواته المتبقية وهو في طريقه الآن للانتقام من مدينتك!\n\nتجهز للدفاع فوراً!", "The enemy is not defeated! They have gathered their remaining forces and are on their way to take revenge on your city!\n\nPrepare your defenses immediately!")
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_settings_gear)
        
        val btn = d.findViewById<Button>(R.id.btnMessageOk)
        btn?.text = LanguageManager.tr("حسناً، لنجعله يندم!", "Alright, let's make them regret it!")
        btn?.setBackgroundResource(R.drawable.bg_btn_gold_border)
        
        btn?.setOnClickListener {
            SoundManager.playClick()
            d.dismiss()
        }
        
        d.setOnDismissListener {
            isReportDialogOpen = false 
            GameState.triggerRevengeMarch(nodeId)
            checkPendingReports()
        }
        d.show()
    }

    private fun checkAndPlayGlobalNews() {
        if (!isActivityResumed || isNewsPlaying || GameState.globalNewsQueue.isEmpty()) return
        
        isNewsPlaying = true
        val newsText = GameState.globalNewsQueue.removeAt(0)
        
        val rootLayout = findViewById<ViewGroup>(R.id.sceneViewport) ?: return
        val tickerHeight = SceneCoordinateMapper.px(rootLayout, 80f).toInt().coerceAtLeast(1)
        val tickerTop = SceneCoordinateMapper.px(rootLayout, 260f).toInt().coerceAtLeast(0)
        val tickerBg = FrameLayout(this).apply {
            layoutParams = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, tickerHeight).apply {
                topToTop = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
                startToStart = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
                endToEnd = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
                topMargin = tickerTop
            }
            setBackgroundColor(Color.parseColor("#80000000")) 
            elevation = 2000f 
            translationZ = 2000f
        }
        
        val tvNews = TextView(this).apply {
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT).apply {
                gravity = Gravity.CENTER
            }
            gravity = Gravity.CENTER_VERTICAL 
            text = newsText
            setTextColor(Color.WHITE) 
            textSize = 12f 
            setSingleLine(true)
            setTypeface(null, android.graphics.Typeface.BOLD)
            val horizontalInset = SceneCoordinateMapper.px(rootLayout, 30f).toInt()
            setPadding(horizontalInset, 0, horizontalInset, 0)
            setShadowLayer(10f, 2f, 2f, Color.BLACK) 
        }
        
        tickerBg.addView(tvNews)
        rootLayout.addView(tickerBg)
        
        tickerBg.post {
            val screenWidth = rootLayout.width.toFloat()
            val textWidth = tvNews.paint.measureText(newsText)
            
            tvNews.layoutParams.width = textWidth.toInt() + SceneCoordinateMapper.px(rootLayout, 100f).toInt()
            tvNews.requestLayout()
            
            val endInset = SceneCoordinateMapper.px(rootLayout, 50f)
            tvNews.translationX = -textWidth - endInset
            
            val duration = ((screenWidth + textWidth) * 8L).toLong() 
            
            val animator = ObjectAnimator.ofFloat(tvNews, "translationX", -textWidth - endInset, screenWidth + endInset)
            animator.duration = duration
            animator.interpolator = LinearInterpolator()
            animator.repeatCount = 1 
            animator.repeatMode = ValueAnimator.RESTART
            
            animator.addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    rootLayout.removeView(tickerBg)
                    isNewsPlaying = false
                }
            })
            animator.start()
        }
    }

    private fun checkPendingLevelUps() {
        if (!isActivityResumed) {
            gameHandler.postDelayed({ checkPendingLevelUps() }, 1000)
            return
        }
        
        if (GameState.pendingLevelUpCount > 0) {
            GameState.pendingLevelUpCount--; GameState.saveGameData(this)
            DialogManager.showLevelUpDialog(this, GameState.playerLevel - GameState.pendingLevelUpCount)
            if (GameState.pendingLevelUpCount > 0) gameHandler.postDelayed({ checkPendingLevelUps() }, 500)
        }
    }

    private fun showPendingOfflineMessages() {
        if (!isActivityResumed) {
            gameHandler.postDelayed({ showPendingOfflineMessages() }, 1000)
            return
        }
        
        if (GameState.pendingOfflineMessages.isNotEmpty()) {
            val msg = GameState.pendingOfflineMessages.removeAt(0)
            
            GameState.saveGameData(this)
            
            val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
            d.setContentView(R.layout.dialog_game_message)
            
            d.findViewById<TextView>(R.id.tvMessageTitle)?.text = msg.title
            d.findViewById<TextView>(R.id.tvMessageBody)?.text = msg.body
            d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(msg.iconResId)
            
            d.findViewById<Button>(R.id.btnMessageOk)?.setOnClickListener { 
                SoundManager.playClick()
                d.dismiss() 
            }
            
            d.setOnDismissListener {
                updateHudUI() 
                showPendingOfflineMessages() 
            }
            d.show()
        }
    }

    private fun showAvatarPreviewDialog(imgResId: Int, title: String) {
        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar); d.setContentView(R.layout.dialog_avatar_preview)
        d.findViewById<ImageView>(R.id.imgPreviewAvatar)?.setImageResource(imgResId)
        d.findViewById<Button>(R.id.btnClosePreview)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }; d.show()
    }

    private fun showAvatarSelectionDialog() {
        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar); d.setContentView(R.layout.dialog_avatar_selection)
        d.findViewById<Button>(R.id.btnUseDefaultAvatar)?.setOnClickListener { SoundManager.playClick(); val defaultUri = "android.resource://$packageName/${R.drawable.img_default_avatar}"; GameState.selectedAvatarUri = defaultUri; PlayerSaveStorage.prefs(this).edit().putString("PLAYER_CUSTOM_AVATAR", defaultUri).apply(); GameState.saveGameData(this); updateAvatarImages(); DialogManager.showGameMessage(this, LanguageManager.tr("تغيير الصورة", "Change Avatar"), LanguageManager.tr("تم تعيين الصورة الافتراضية!", "Default avatar has been set!"), R.drawable.ic_vip_crown); d.dismiss() }
        fun setupPremiumAvatar(btnId: Int, imgResId: Int, cost: Long, prefKey: String, avatarName: String) {
            val btn = d.findViewById<Button>(btnId); val imageContainer = (btn?.parent as? ViewGroup)?.getChildAt(0) as? FrameLayout
            val prefs = PlayerSaveStorage.prefs(this); val isUnlocked = prefs.getBoolean(prefKey, false)
            if (isUnlocked) { btn?.text = LanguageManager.tr("استخدام", "Use"); btn?.setTextColor(android.graphics.Color.WHITE) }
            imageContainer?.setOnClickListener { SoundManager.playClick(); showAvatarPreviewDialog(imgResId, avatarName) }
            btn?.setOnClickListener { SoundManager.playClick(); if (prefs.getBoolean(prefKey, false)) { val premiumUri = "android.resource://$packageName/$imgResId"; GameState.selectedAvatarUri = premiumUri; prefs.edit().putString("PLAYER_CUSTOM_AVATAR", premiumUri).apply(); GameState.saveGameData(this); updateAvatarImages(); DialogManager.showGameMessage(this, LanguageManager.tr("تغيير الصورة", "Change Avatar"), LanguageManager.tr("تم تعيين صورتك النادرة!", "Your rare avatar has been set!"), R.drawable.ic_vip_crown); d.dismiss() } else { if (GameState.totalGold >= cost) { GameState.totalGold -= cost; prefs.edit().putBoolean(prefKey, true).apply(); updateHudUI(); GameState.saveGameData(this); btn.text = LanguageManager.tr("استخدام", "Use"); btn.setTextColor(android.graphics.Color.WHITE); DialogManager.showGameMessage(this, LanguageManager.tr("شراء ناجح", "Successful Purchase"), LanguageManager.tr("تم شراء الصورة بنجاح!", "Avatar purchased successfully!"), R.drawable.ic_resource_gold) } else DialogManager.showGameMessage(this, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("رصيد الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) } }
        }
        val cost = 50000L
        setupPremiumAvatar(R.id.btnBuyAvatarKing, R.drawable.img_avatar_king, cost, "AV_KING_UNLOCKED", LanguageManager.tr("صورة الملك", "King Avatar")); setupPremiumAvatar(R.id.btnBuyAvatarKnight, R.drawable.img_avatar_knight, cost, "AV_KNIGHT_UNLOCKED", LanguageManager.tr("صورة الفارس", "Knight Avatar")); setupPremiumAvatar(R.id.btnBuyAvatarAssassin, R.drawable.img_avatar_assassin, cost, "AV_ASSASSIN_UNLOCKED", LanguageManager.tr("شبح الليل", "Night Assassin")); setupPremiumAvatar(R.id.btnBuyAvatarEmperor, R.drawable.img_avatar_emperor, cost, "AV_EMPEROR_UNLOCKED", LanguageManager.tr("صورة الإمبراطور", "Emperor Avatar"))
        d.findViewById<Button>(R.id.btnChooseFromGallery)?.setOnClickListener { SoundManager.playClick(); if (GameState.isVipActive()) { pickImageLauncher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)); d.dismiss() } else { DialogManager.showGameMessage(this, LanguageManager.tr("ميزة حصرية", "Exclusive Feature"), LanguageManager.tr("هذه الميزة تتطلب تفعيل الـ VIP!", "This feature requires active VIP!"), R.drawable.ic_vip_crown); DialogManager.showVipDialog(this) } }
        d.findViewById<Button>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }; d.show()
    }

    private fun showChangeNameDialog() {
        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar); d.setContentView(R.layout.dialog_change_name); val input = d.findViewById<EditText>(R.id.etNewName)
        d.findViewById<Button>(R.id.btnConfirmChangeName)?.setOnClickListener { SoundManager.playClick(); val newName = input?.text.toString().trim(); if (newName.isNotEmpty()) { if (GameState.totalGold >= 500) { GameState.totalGold -= 500; GameState.playerName = newName; GameState.saveGameData(this); updateHudUI(); DialogManager.showGameMessage(this, LanguageManager.tr("تغيير الاسم", "Change Name"), LanguageManager.tr("تم تغيير اسمك إلى $newName بنجاح!", "Your name has been successfully changed to $newName!"), R.drawable.ic_vip_crown); d.dismiss() } else DialogManager.showGameMessage(this, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("رصيد الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) } else DialogManager.showGameMessage(this, LanguageManager.tr("خطأ", "Error"), LanguageManager.tr("الاسم لا يمكن أن يكون فارغاً!", "Name cannot be empty!"), R.drawable.ic_settings_gear) }
        d.findViewById<Button>(R.id.btnCancelChangeName)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }; d.show()
    }

    private fun copyImageToInternalStorage(uri: Uri): String? {
        return try {
            val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, bounds) } ?: return null
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            var sample = 1
            while (bounds.outWidth / sample > 768 || bounds.outHeight / sample > 768) sample *= 2
            val options = android.graphics.BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = android.graphics.Bitmap.Config.ARGB_8888 }
            val decoded = contentResolver.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, options) } ?: return null
            val sizeOptions = listOf(192, 160, 144, 128)
            var encoded: ByteArray? = null
            val format = if (android.os.Build.VERSION.SDK_INT >= 30) android.graphics.Bitmap.CompressFormat.WEBP_LOSSY else android.graphics.Bitmap.CompressFormat.WEBP
            for (size in sizeOptions) {
                val scale = size.toFloat() / minOf(decoded.width, decoded.height)
                val scaledWidth = (decoded.width * scale).toInt().coerceAtLeast(size)
                val scaledHeight = (decoded.height * scale).toInt().coerceAtLeast(size)
                val scaled = android.graphics.Bitmap.createScaledBitmap(decoded, scaledWidth, scaledHeight, true)
                val left = ((scaled.width - size) / 2).coerceAtLeast(0)
                val top = ((scaled.height - size) / 2).coerceAtLeast(0)
                val square = android.graphics.Bitmap.createBitmap(scaled, left, top, size, size)
                for (quality in listOf(82, 72, 62, 52)) {
                    val bytes = java.io.ByteArrayOutputStream().use { stream ->
                        if (!square.compress(format, quality, stream)) throw java.io.IOException("Avatar compression failed")
                        stream.toByteArray()
                    }
                    if (bytes.size <= 24 * 1024) { encoded = bytes; break }
                }
                if (square !== scaled) square.recycle()
                if (scaled !== decoded) scaled.recycle()
                if (encoded != null) break
            }
            decoded.recycle()
            val output = encoded ?: return null
            val file = File(filesDir, "royal_avatar_${java.util.UUID.randomUUID()}.webp")
            val temp = File(filesDir, file.name + ".tmp")
            FileOutputStream(temp).use { it.write(output); it.fd.sync() }
            if (!temp.renameTo(file)) { temp.delete(); return null }
            Uri.fromFile(file).toString()
        } catch (e: Exception) { e.printStackTrace(); null }
    }

    private fun updateAvatarImages() {
        if (GameState.selectedAvatarUri != null) { try { imgMainPlayerAvatar.setImageURI(Uri.parse(GameState.selectedAvatarUri)) } catch (e: Exception) { imgMainPlayerAvatar.setImageResource(R.drawable.img_default_avatar) } }
    }

    private fun setupPlot(plot: MapPlot) {
        val container = findViewById<FrameLayout>(plot.slotId) ?: return
        val view = container.getChildAt(0) ?: LayoutInflater.from(this).inflate(R.layout.item_map_building, container, false).also { container.addView(it) }
        val img = view.findViewById<ImageView>(R.id.imgBuilding); plot.collectIcon = view.findViewById(R.id.imgCollect); plot.layoutUpgradeProgress = view.findViewById(R.id.layoutUpgradeProgress); plot.pbUpgrade = view.findViewById(R.id.pbUpgrade); plot.tvUpgradeTimer = view.findViewById(R.id.tvUpgradeTimer)
        val sprite = plotSprite(plot.idCode)
        if (img.tag != sprite) { img.setImageResource(sprite); img.tag = sprite }
        img.isFocusable = true
        img.contentDescription = plotName(plot.idCode)
        val nameLabel = view.findViewById<CityBuildingNameplateView>(R.id.tvCityBuildingName)
        nameLabel.bind(plotName(plot.idCode), plot.level)
        nameLabel.setOnClickListener { img.performClick() }
        plot.layoutUpgradeProgress?.setOnClickListener { img.performClick() }
        if (plot.resourceType != ResourceType.NONE) { plot.collectIcon?.setImageResource(plot.resourceType.iconResId); if (plot.isReady) plot.collectIcon?.visibility = View.VISIBLE }
        
        if (plot.idCode == "HOSPITAL") {
            plot.collectIcon?.setImageResource(R.drawable.ic_hospital_wounded)
            plot.collectIcon?.visibility = View.GONE
        }
        
        img.setOnClickListener {
            if (plot.isReady && plot.resourceType != ResourceType.NONE) { collectResources(plot) } 
            else if (plot.isUpgrading || plot.isTraining) { SoundManager.playWindowOpen(); DialogManager.showSpeedupDialog(this, plot) } 
            else if (plot.idCode == "HOSPITAL") { SoundManager.playWindowOpen(); if (GameState.isHealing) { DialogManager.showSpeedupDialog(this, null, null, true) } else if (GameState.getTotalWoundedTroops() > 0) { DialogManager.showHospitalDialog(this, plot) } else { DialogManager.showUpgradeDialog(this, plot) } }
            else { SoundManager.playWindowOpen(); when (plot.idCode) { "CASTLE" -> DialogManager.showCastleMainDialog(this, plot); "BARRACKS_1", "BARRACKS_2" -> DialogManager.showBarracksMenuDialog(this, plot); else -> DialogManager.showUpgradeDialog(this, plot) } }
        }
        if (plot.idCode != "HOSPITAL") { plot.collectIcon?.setOnClickListener { collectResources(plot) } } else { plot.collectIcon?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showHospitalDialog(this, plot) } }
    }

    // The game language and device locale must not change the digits of a countdown.
    private fun formatBuildingCountdown(remainingMillis: Long): String {
        val seconds = remainingMillis.coerceAtLeast(0L) / 1000L
        return String.format(Locale.US, "%02d:%02d", seconds / 60L, seconds % 60L)
    }

    private fun collectResources(plot: MapPlot) {
        when (plot.resourceType) { ResourceType.GOLD -> SoundManager.playGold(); ResourceType.IRON -> SoundManager.playIron(); ResourceType.WHEAT -> SoundManager.playWheat(); else -> {} }
        plot.isReady = false; plot.collectTimer = 0L; plot.collectIcon?.visibility = View.GONE
        when (plot.resourceType) { ResourceType.GOLD -> GameState.totalGold += plot.getReward(); ResourceType.IRON -> GameState.totalIron += plot.getReward(); ResourceType.WHEAT -> GameState.totalWheat += plot.getReward(); else -> return }
        GameState.addQuestProgress(QuestType.COLLECT_RESOURCES, 1); playCollectionAnimation(plot); updateHudUI(); GameState.saveGameData(this)
    }

    private fun startGameLoop() {
        gameHandler.post(object : Runnable {
            override fun run() {
                if (!isActivityResumed) {
                    gameHandler.postDelayed(this, 1000)
                    return
                }

                retryCloudWhenReady()
                val now = System.currentTimeMillis()
                updateVipUI(now)
                
                val weeklyRem = GameState.weeklyQuestEndTime - now
                if (weeklyRem > 0) {
                    val d = weeklyRem / 86400000L; val h = (weeklyRem % 86400000L) / 3600000L; val m = (weeklyRem % 3600000L) / 60000L; val s = (weeklyRem % 60000L) / 1000L
                    tvWeeklyTimerUI.text = if (d > 0) String.format(Locale.US, LanguageManager.tr("%dيوم %02d:%02d:%02d", "%dd %02d:%02d:%02d"), d, h, m, s) else String.format(Locale.US, "%02d:%02d:%02d", h, m, s)
                } else tvWeeklyTimerUI.text = LanguageManager.tr("تحديث...", "Updating...")

                val needsUpdate = GameState.processActiveMarches(this@MainActivity)
                if (needsUpdate) {
                    updateHudUI()
                }

                if(GameState.pendingBattleReports.isNotEmpty()) {
                   checkPendingReports() 
                }

                if (GameState.globalNewsQueue.isNotEmpty()) {
                    checkAndPlayGlobalNews()
                }

                if (GameState.isHealing) {
                    val remHeal = GameState.healingEndTime - now; val hospitalPlot = GameState.myPlots.find { it.idCode == "HOSPITAL" }
                    if (remHeal <= 0) {
                        GameState.isHealing = false; 
                        GameState.playerTroops.forEach { tr ->
                            tr.count += tr.healing
                            tr.healing = 0L
                        }
                        GameState.calculatePower(); GameState.saveGameData(this@MainActivity); updateHudUI()
                        hospitalPlot?.layoutUpgradeProgress?.visibility = View.GONE; DialogManager.showGameMessage(this@MainActivity, LanguageManager.tr("دار الشفاء", "Hospital"), LanguageManager.tr("تم تعافي الجنود وعادوا لصفوف الجيش بقوة!", "Troops have recovered and returned to the army's ranks with power!"), R.drawable.ic_settings_gear)
                    } else { hospitalPlot?.layoutUpgradeProgress?.visibility = View.VISIBLE; hospitalPlot?.collectIcon?.visibility = View.GONE; hospitalPlot?.pbUpgrade?.progress = (((GameState.healingTotalTime - remHeal).toFloat() / GameState.healingTotalTime) * 100).toInt(); hospitalPlot?.tvUpgradeTimer?.text = formatBuildingCountdown(remHeal) }
                } else {
                    val hospitalPlot = GameState.myPlots.find { it.idCode == "HOSPITAL" }; hospitalPlot?.layoutUpgradeProgress?.visibility = View.GONE
                    if (GameState.getTotalWoundedTroops() > 0) hospitalPlot?.collectIcon?.visibility = View.VISIBLE else hospitalPlot?.collectIcon?.visibility = View.GONE
                }

                GameState.myPlots.forEach { p ->
                    if (p.isUpgrading) {
                        p.layoutUpgradeProgress?.visibility = View.VISIBLE; if (p.idCode != "HOSPITAL") p.collectIcon?.visibility = View.GONE; val rem = p.upgradeEndTime - now
                        if (rem <= 0) { p.isUpgrading = false; p.level++; GameState.playerExp += p.getExpReward(); GameState.addQuestProgress(QuestType.UPGRADE_BUILDING, 1); if(GameState.checkPlayerLevelUp(false)) { updateHudUI(); DialogManager.showLevelUpDialog(this@MainActivity, GameState.playerLevel) }; GameState.calculatePower(); updateHudUI(); GameState.saveGameData(this@MainActivity); p.layoutUpgradeProgress?.visibility = View.GONE; DialogManager.showGameMessage(this@MainActivity, LanguageManager.tr("أعمال البناء", "Construction"), LanguageManager.tr("تم تطوير ${plotName(p.idCode)} للمستوى ${p.level} بنجاح!", "${plotName(p.idCode)} successfully upgraded to level ${p.level}!"), R.drawable.ic_settings_gear) } 
                        else { p.pbUpgrade?.progress = (((p.totalUpgradeTime - rem).toFloat() / p.totalUpgradeTime) * 100).toInt(); p.tvUpgradeTimer?.text = formatBuildingCountdown(rem) }
                    } else if (p.isTraining) {
                        p.layoutUpgradeProgress?.visibility = View.VISIBLE; p.collectIcon?.visibility = View.GONE; val rem = p.trainingEndTime - now
                        if (rem <= 0) { 
                            p.isTraining = false; 
                            if (p.idCode == "BARRACKS_1") {
                                GameState.playerTroops.find { t -> t.type == TroopType.INFANTRY && t.tier == 1 }?.let { tr -> tr.count += p.trainingAmount }
                            } else if (p.idCode == "BARRACKS_2") {
                                GameState.playerTroops.find { t -> t.type == TroopType.CAVALRY && t.tier == 1 }?.let { tr -> tr.count += p.trainingAmount }
                            }
                            GameState.addQuestProgress(QuestType.TRAIN_TROOPS, p.trainingAmount); GameState.calculatePower(); updateHudUI(); GameState.saveGameData(this@MainActivity); p.layoutUpgradeProgress?.visibility = View.GONE; DialogManager.showGameMessage(this@MainActivity, LanguageManager.tr("معسكر التدريب", "Training Camp"), LanguageManager.tr("تم تدريب ${p.trainingAmount} قوات بنجاح!", "${p.trainingAmount} troops trained successfully!"), R.drawable.ic_settings_gear) 
                        } 
                        else { p.pbUpgrade?.progress = (((p.trainingTotalTime - rem).toFloat() / p.trainingTotalTime) * 100).toInt(); p.tvUpgradeTimer?.text = formatBuildingCountdown(rem) }
                    } else if (p.resourceType != ResourceType.NONE && p.idCode != "HOSPITAL") {
                        if (p.isReady) {
                            p.layoutUpgradeProgress?.visibility = View.GONE
                            p.collectIcon?.visibility = View.VISIBLE
                        } else {
                            p.layoutUpgradeProgress?.visibility = View.VISIBLE; p.collectTimer += 1000; val targetTime = if(GameState.isVipActive()) 45000L else 60000L
                            if (p.collectTimer >= targetTime) { p.isReady = true; p.layoutUpgradeProgress?.visibility = View.GONE; p.collectIcon?.visibility = View.VISIBLE } 
                            else { p.pbUpgrade?.progress = ((p.collectTimer.toFloat() / targetTime.toFloat()) * 100).toInt(); val rem = targetTime - p.collectTimer; p.tvUpgradeTimer?.text = formatBuildingCountdown(rem) }
                        }
                    }
                }

                refreshCityBuildingNameplates()
                updateNotificationBadges()
                gameHandler.postDelayed(this, 1000)
            }
        })
    }

    fun updateVipUI(now: Long) {
        if (GameState.isVipActive()) {
            val remaining = GameState.vipEndTime - now; val hours = remaining / 3600000; val minutes = (remaining % 3600000) / 60000; val seconds = (remaining % 60000) / 1000
            if (hours > 24) tvVipTimerUI.text = String.format(Locale.US, LanguageManager.tr("%d أيام", "%d days"), hours / 24) else tvVipTimerUI.text = String.format(Locale.US, "%02d:%02d:%02d", hours, minutes, seconds)
            tvVipTimerUI.setTextColor(android.graphics.Color.parseColor("#2ECC71")) 
        } else { tvVipTimerUI.text = LanguageManager.tr("VIP غير مفعل", "VIP Inactive"); tvVipTimerUI.setTextColor(android.graphics.Color.parseColor("#FF5252")) }
    }

    private fun playCollectionAnimation(plot: MapPlot) {
        val targetView = when (plot.resourceType) { ResourceType.GOLD -> tvTotalGold; ResourceType.IRON -> tvTotalIron; ResourceType.WHEAT -> tvTotalWheat; else -> tvTotalGold }
        val scene = findViewById<ViewGroup>(R.id.sceneViewport) ?: return
        val source = plot.collectIcon ?: return
        val start = SceneCoordinateMapper.pointInAncestor(source, scene)
        val target = SceneCoordinateMapper.pointInAncestor(targetView, scene)
        val iconSize = SceneCoordinateMapper.px(scene, 100f).toInt().coerceAtLeast(1)
        val flyingIcon = ImageView(this).apply { setImageResource(plot.resourceType.iconResId); layoutParams = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams(iconSize, iconSize).apply { topToTop = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID; startToStart = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID }; x = start.first; y = start.second }
        scene.addView(flyingIcon)
        flyingIcon.animate().x(target.first).y(target.second).setDuration(600).setInterpolator(AccelerateDecelerateInterpolator()).withEndAction { scene.removeView(flyingIcon); targetView.startAnimation(AnimationUtils.loadAnimation(this, android.R.anim.fade_in)) }.start()
    }

    private fun animateResourceText(tv: TextView, start: Long, end: Long, prefix: String, onUpdate: (Long) -> Unit): android.animation.ValueAnimator {
        val animator = android.animation.ValueAnimator.ofFloat(start.toFloat(), end.toFloat())
        animator.duration = 800
        animator.addUpdateListener { 
            val v = (it.animatedValue as Float).toLong()
            tv.text = "$prefix${formatResourceNumber(v)}"
            onUpdate(v)
        }
        animator.start()
        return animator
    }

    fun updateHudUI() {
        refreshCityBuildingNameplates()
        tvPlayerLevel.text = LanguageManager.tr("مستوى ${GameState.playerLevel}", "Lv. ${GameState.playerLevel}")
        pbPlayerMP.progress = ((GameState.playerExp.toFloat() / (GameState.playerLevel * 1000).toFloat()) * 100).toInt()

        if (displayedGold == -1L) displayedGold = GameState.totalGold
        if (displayedGold != GameState.totalGold) { goldAnimator?.cancel(); goldAnimator = animateResourceText(tvTotalGold, displayedGold, GameState.totalGold, "") { displayedGold = it } } 
        else tvTotalGold.text = formatResourceNumber(GameState.totalGold)

        if (displayedIron == -1L) displayedIron = GameState.totalIron
        if (displayedIron != GameState.totalIron) { ironAnimator?.cancel(); ironAnimator = animateResourceText(tvTotalIron, displayedIron, GameState.totalIron, "") { displayedIron = it } } 
        else tvTotalIron.text = formatResourceNumber(GameState.totalIron)

        if (displayedWheat == -1L) displayedWheat = GameState.totalWheat
        if (displayedWheat != GameState.totalWheat) { wheatAnimator?.cancel(); wheatAnimator = animateResourceText(tvTotalWheat, displayedWheat, GameState.totalWheat, "") { displayedWheat = it } } 
        else tvTotalWheat.text = formatResourceNumber(GameState.totalWheat)

        if (displayedPower == -1L) displayedPower = GameState.playerPower
        if (displayedPower != GameState.playerPower) { powerAnimator?.cancel(); powerAnimator = animateResourceText(tvMainTotalPower, displayedPower, GameState.playerPower, "⚔️ ") { displayedPower = it } } 
        else tvMainTotalPower.text = "⚔️ ${formatResourceNumber(GameState.playerPower)}"
        
        updateNotificationBadges()
    }

    private fun updateNotificationBadges() {
        findViewById<View>(R.id.badgeQuests)?.visibility = if (GameState.hasUnclaimedDailyQuests()) View.VISIBLE else View.GONE
        findViewById<View>(R.id.badgeWeeklyQuests)?.visibility = if (GameState.hasUnclaimedWeeklyQuests()) View.VISIBLE else View.GONE
        findViewById<View>(R.id.badgeBag)?.visibility = if (GameState.hasBagItems()) View.VISIBLE else View.GONE
        findViewById<View>(R.id.badgeTavern)?.visibility = if (GameState.hasSummonMedals()) View.VISIBLE else View.GONE
        findViewById<View>(R.id.badgeCastleRewards)?.visibility = if (GameState.hasCastleRewards()) View.VISIBLE else View.GONE
        findViewById<View>(R.id.badgeStore)?.visibility = View.VISIBLE
    }

    private fun formatResourceNumber(num: Long): String = when { 
        num >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", num / 1_000_000_000.0)
        num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0)
        num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0)
        else -> num.toString() 
    }
}
