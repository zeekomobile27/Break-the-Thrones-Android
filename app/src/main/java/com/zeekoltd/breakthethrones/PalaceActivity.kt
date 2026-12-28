package com.zeekoltd.breakthethrones

import android.view.View
import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

class PalaceActivity : KingdomSceneActivity() {
    override val useConnectedKingdom: Boolean get() = BuildConfig.BTT_LIVE_SERVER
    override fun attachBaseContext(newBase: android.content.Context) {
        super.attachBaseContext(LanguageManager.localizedContext(newBase))
    }


    private lateinit var tvTotalGold: TextView
    private lateinit var tvTotalIron: TextView
    private lateinit var tvTotalWheat: TextView
    private lateinit var tvPlayerLevel: TextView
    private lateinit var pbPlayerMP: ProgressBar
    private lateinit var tvMainTotalPower: TextView
    private lateinit var imgMainPlayerAvatar: ImageView
    
    private lateinit var imgGrandPalace: ImageView
    
    private lateinit var imgImperialGate: ImageView

    private val gameHandler = Handler(Looper.getMainLooper())
    private var isActivityResumed = false

    private var displayedGold = -1L
    private var displayedIron = -1L
    private var displayedWheat = -1L
    private var displayedPower = -1L
    private var goldAnimator: ValueAnimator? = null
    private var ironAnimator: ValueAnimator? = null
    private var wheatAnimator: ValueAnimator? = null
    private var powerAnimator: ValueAnimator? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(BuildConfig.BTT_LIVE_SERVER)return
        setContentView(R.layout.activity_palace)
        SceneViewportController.bind(this)
        EdgeToEdgeImmersive.apply(this)

        initViews()
        setupActionListeners()
        
        GameState.calculatePower()
        updateHudUI()
        startGameLoop()
        
        TransitionHelper.openGate(this, imgImperialGate)
        applyLanguageTexts()
    }

    fun applyLanguageTexts() {
        findViewById<TextView>(R.id.tvPalaceTitle)?.text = LanguageManager.tr("قصر المجد", "Palace of Glory")
        findViewById<TextView>(R.id.tvPalaceSubtitle)?.text = LanguageManager.tr("حدث احتلال قصر المجد قريباً", "Palace Occupation Event Coming Soon")
        findViewById<TextView>(R.id.tvSettingsText)?.text = LanguageManager.tr("الإعدادات", "Settings")
        findViewById<TextView>(R.id.tvNavHeroesText)?.text = LanguageManager.tr("الأبطال", "Heroes")
        findViewById<TextView>(R.id.tvNavQuestsText)?.text = LanguageManager.tr("المهام", "Quests")
        findViewById<TextView>(R.id.tvNavCityText)?.text = LanguageManager.tr("المدينة", "City")
        findViewById<TextView>(R.id.tvNavStoreText)?.text = LanguageManager.tr("المتجر", "Store")
        findViewById<TextView>(R.id.tvNavBagText)?.text = LanguageManager.tr("الحقيبة", "Bag")
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !isFinishing && !isDestroyed) EdgeToEdgeImmersive.apply(this)
    }

    override fun onResume() {
        super.onResume()
        if(BuildConfig.BTT_LIVE_SERVER)return
        TransitionHelper.onResume(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        EdgeToEdgeImmersive.apply(this)
        CloudSaveRepository.onForeground(this)
        isActivityResumed = true
        GameState.onAppResume(this)
        
        val prefs = getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val isMusicOn = prefs.getBoolean("MUSIC", true)
        val isSfxOn = prefs.getBoolean("SFX", true)
        SoundManager.updateSettings(isMusicOn, isSfxOn)
        
        GameState.calculatePower()
        applyLanguageTexts()
        updateHudUI()
        updateAvatarImage()
        
        SoundManager.playBGM(this, R.raw.bgm_arena) 
    }

    override fun onPause() {
        if(BuildConfig.BTT_LIVE_SERVER){super.onPause();return}
        TransitionHelper.onPause(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        RewardedAdsManager.onHostPaused(this)
        super.onPause()
        isActivityResumed = false
        GameState.onAppPause()
        GameState.saveGameData(this) { saved -> if (saved) CloudSaveRepository.onBackground(this) }
        
        SoundManager.pauseBGM()
    }
    
    override fun onStop() {
        super.onStop()
        if(BuildConfig.BTT_LIVE_SERVER)return
        TransitionHelper.onStop(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
    }

    override fun onDestroy() {
        if(BuildConfig.BTT_LIVE_SERVER){super.onDestroy();return}
        TransitionHelper.cancel(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        super.onDestroy()
        isActivityResumed = false
    }

    override fun onBackPressed() {
        if(BuildConfig.BTT_LIVE_SERVER){super.onBackPressed();return}
        SoundManager.playClick()
        TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, MainActivity::class.java))
    }

    private fun initViews() {
        tvTotalGold = findViewById(R.id.tvTotalGold)
        tvTotalIron = findViewById(R.id.tvTotalIron)
        tvTotalWheat = findViewById(R.id.tvTotalWheat)
        tvPlayerLevel = findViewById(R.id.tvPlayerLevel)
        pbPlayerMP = findViewById(R.id.pbPlayerMP)
        tvMainTotalPower = findViewById(R.id.tvMainTotalPower)
        
        val avatarView = findViewById<ImageView>(resources.getIdentifier("imgMainPlayerAvatar", "id", packageName))
        if(avatarView != null) imgMainPlayerAvatar = avatarView

        imgImperialGate = findViewById(R.id.imgImperialGate)
        
        imgGrandPalace = findViewById(R.id.imgGrandPalace)
        
        updateAvatarImage()
    }
    
    private fun updateAvatarImage() {
        if (::imgMainPlayerAvatar.isInitialized && GameState.selectedAvatarUri != null) { 
            try { 
                imgMainPlayerAvatar.setImageURI(Uri.parse(GameState.selectedAvatarUri)) 
            } catch (e: Exception) { 
                imgMainPlayerAvatar.setImageResource(R.drawable.img_default_avatar) 
            } 
        }
    }

    private fun setupActionListeners() {
        findViewById<View>(R.id.btnSettings)?.setOnClickListener { SoundManager.playClick(); DialogManager.showSettingsDialog(this) }
        findViewById<View>(R.id.layoutAvatarClick)?.setOnClickListener { SoundManager.playClick(); DialogManager.showGameMessage(this, LanguageManager.tr("ملف الإمبراطور", "Emperor Profile"), LanguageManager.tr("يمكنك تغيير اسمك وصورتك من داخل المدينة الرئيسية.", "You can change your name and avatar from within the main city."), R.drawable.ic_user_frame) }
        
        imgGrandPalace.setOnClickListener {
            SoundManager.playWindowOpen()
            DialogManager.showCustomInfoDialog(
                this,
                LanguageManager.tr("🏰 عرش الإمبراطورية (قريباً)", "🏰 Throne of the Empire (Coming Soon)"),
                LanguageManager.tr(
                    "أيها المهيب! قصر المجد هو قلب السيرفر النابض. قريباً ستشتعل النيران وتُقرع طبول الحرب الملحمية!\n\nمن ينجح في السيطرة على هذا القصر والصمود أمام تحالفات الأعداء سيُتوج حاكماً مطلقاً للمدينة لمدة أسبوع كامل! 👑\n\nبصفتك الحاكم، ستحصل على:\n• امتيازات ملكية ومكافآت أسطورية ضخمة جداً.\n• سلطة إصدار أوامر ملكية تُطبق على جميع اللاعبين في السيرفر.\n• لقب 'الإمبراطور الأعظم' الذي سيرعب كل من يقرأ اسمك.\n\nجهّز فيالقك، طوّر أبطالك، واصقل أسلحتك... فعرش المجد لا يقبل القسمة على اثنين!",
                    "Your Majesty! The Palace of Glory is the beating heart of the server. Soon the fires will ignite and the drums of epic war will beat!\n\nWhoever manages to control this palace and withstand enemy alliances will be crowned the absolute ruler of the city for a whole week! 👑\n\nAs the ruler, you will receive:\n• Royal privileges and massive legendary rewards.\n• The authority to issue royal decrees applied to all players on the server.\n• The title of 'Supreme Emperor' that will strike fear into anyone who reads your name.\n\nPrepare your legions, upgrade your heroes, and forge your weapons... The Throne of Glory cannot be shared!"
                )
            )
        }

        findViewById<View>(R.id.btnNavCity)?.setOnClickListener { 
            SoundManager.playClick()
            TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, MainActivity::class.java))
        }
        
        findViewById<View>(R.id.btnNavHeroes)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showHeroesDialog(this) }
        findViewById<View>(R.id.btnNavQuests)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showQuestsDialog(this) }
        findViewById<View>(R.id.btnNavBag)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showBagDialog(this) }
        findViewById<View>(R.id.btnNavStore)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showStoreDialog(this) }
    }

    private fun startGameLoop() {
        gameHandler.post(object : Runnable {
            override fun run() {
                if (!isActivityResumed) {
                    gameHandler.postDelayed(this, 1000L)
                    return
                }

                val needsUpdate = GameState.processActiveMarches(this@PalaceActivity)
                if (needsUpdate) {
                    updateHudUI()
                }
                
                updateNotificationBadges()
                
                gameHandler.postDelayed(this, 1000L)
            }
        })
    }

    private fun animateResourceText(tv: TextView, start: Long, end: Long, prefix: String, onUpdate: (Long) -> Unit): ValueAnimator {
        val animator = ValueAnimator.ofFloat(start.toFloat(), end.toFloat())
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
        findViewById<View>(R.id.badgeStore)?.visibility = View.VISIBLE
        findViewById<View>(R.id.badgeBag)?.visibility = if (GameState.hasBagItems()) View.VISIBLE else View.GONE
    }

    private fun formatResourceNumber(num: Long): String = when { 
        num >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", num / 1_000_000_000.0)
        num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0)
        num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0)
        else -> num.toString() 
    }
}

