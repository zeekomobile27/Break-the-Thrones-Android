package com.zeekoltd.breakthethrones

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.text.style.ImageSpan
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateInterpolator
import android.view.animation.Animation
import android.view.animation.TranslateAnimation
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.pow
import kotlin.random.Random
import com.zeekoltd.breakthethrones.scene.WorldSceneView

class ArenaActivity : AppCompatActivity() {

    private lateinit var tvTotalGold: TextView
    private lateinit var tvTotalIron: TextView
    private lateinit var tvTotalWheat: TextView
    private lateinit var tvPlayerLevel: TextView
    private lateinit var tvMainTotalPower: TextView
    private lateinit var imgMainPlayerAvatar: ImageView
    
    private lateinit var tvSeasonTimer: TextView
    private lateinit var tvArenaRank: TextView
    private lateinit var tvArenaScore: TextView
    
    private lateinit var layoutGhostCastle: View
    private lateinit var imgMarchingLegion: ImageView
    private lateinit var imgArenaBackground: ImageView
    private lateinit var layoutAttackPrompt: View
    
    private lateinit var imgImperialGate: ImageView
    private var arenaScene: WorldSceneView? = null

    private val arenaHandler = Handler(Looper.getMainLooper())
    private val REGEN_TIME_MS = 3600000L 
    
    private var isActivityResumed = false 
    private var isReportDialogOpen = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        GameAnalytics.log(this, "arena_opened")
        registerBackHandler()
        setContentView(R.layout.activity_arena)
        EdgeToEdge.install(this)

        initViews()
        installArenaScene()
        setupActionListeners()
        startArenaLoop()
        
        imgMarchingLegion.visibility = View.INVISIBLE
        
        val floatAnim = TranslateAnimation(0f, 0f, -10f, 10f)
        floatAnim.duration = 800; floatAnim.repeatMode = Animation.REVERSE; floatAnim.repeatCount = Animation.INFINITE
        layoutAttackPrompt.startAnimation(floatAnim)
        
        TransitionHelper.openGate(this, imgImperialGate)
        
        applyLanguageTexts()
    }

    fun applyLanguageTexts() {
        findViewById<TextView>(R.id.tvAttackPromptText)?.text = LanguageManager.tr("هجوم", "Attack")
        findViewById<TextView>(R.id.tvSettingsText)?.text = LanguageManager.tr("إعدادات", "Settings")
        findViewById<TextView>(R.id.tvLeaderboardText)?.text = if (BuildConfig.FIREBASE_ENABLED) LanguageManager.tr("ملفات / محاكاة", "Profiles / simulation") else LanguageManager.tr("تصنيف تجريبي", "Simulation standings")
        findViewById<TextView>(R.id.tvArenaRewardsText)?.text = LanguageManager.tr("غنائم", "Spoils")
        findViewById<TextView>(R.id.tvRechargeStaminaText)?.text = LanguageManager.tr("شحن", "Refill")
        
        findViewById<TextView>(R.id.tvNavHeroesText)?.text = LanguageManager.tr("أبطال", "Heroes")
        findViewById<TextView>(R.id.tvNavQuestsText)?.text = LanguageManager.tr("مهام", "Quests")
        findViewById<TextView>(R.id.tvNavCityText)?.text = LanguageManager.tr("مدينة", "City")
        findViewById<TextView>(R.id.tvNavArenaText)?.text = LanguageManager.tr("ساحة", "Arena")
        findViewById<TextView>(R.id.tvNavBagText)?.text = LanguageManager.tr("حقيبة", "Bag")
    }

    override fun onResume() {
        super.onResume()
        isActivityResumed = true
        arenaScene?.start()
        GameState.onAppResume(this)
        
        GameState.calculatePower()
        GameState.arenaLeaderboard.find { it.isRealPlayer }?.name = GameState.playerName
        
        applyLanguageTexts()
        refreshArenaUI()
        
        SoundManager.playBGM(this, R.raw.bgm_arena)
        
        arenaHandler.post { checkPendingReports() }
    }

    override fun onPause() {
        super.onPause()
        isActivityResumed = false
        arenaScene?.stop()
        GameState.onAppPause()
        GameState.saveGameData(this)
        
        SoundManager.pauseBGM()
    }
    
    override fun onDestroy() {
        super.onDestroy()
        isActivityResumed = false
        arenaHandler.removeCallbacksAndMessages(null)
        findViewById<View>(android.R.id.content)?.clearAnimation()
        arenaScene?.release()
        arenaScene = null
    }
    
    private fun registerBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                        SoundManager.playClick()
                        TransitionHelper.closeGateAndNavigate(this@ArenaActivity, imgImperialGate, Intent(this@ArenaActivity, MainActivity::class.java))
            }
        })
    }

    private fun initViews() {
        tvTotalGold = findViewById(R.id.tvTotalGold); tvTotalIron = findViewById(R.id.tvTotalIron)
        tvTotalWheat = findViewById(R.id.tvTotalWheat); tvPlayerLevel = findViewById(R.id.tvPlayerLevel)
        tvMainTotalPower = findViewById(R.id.tvMainTotalPower)
        imgMainPlayerAvatar = findViewById(R.id.imgMainPlayerAvatar) 
        
        tvSeasonTimer = findViewById(R.id.tvSeasonTimer); tvArenaRank = findViewById(R.id.tvArenaRank)
        tvArenaScore = findViewById(R.id.tvArenaScore)

        layoutGhostCastle = findViewById(R.id.layoutGhostCastle); imgMarchingLegion = findViewById(R.id.imgMarchingLegion)
        imgArenaBackground = findViewById(R.id.imgArenaBackground); layoutAttackPrompt = findViewById(R.id.layoutAttackPrompt)
        
        imgImperialGate = findViewById(R.id.imgImperialGate)
        if (layoutGhostCastle is FrameLayout && layoutGhostCastle.findViewWithTag<View>("phase1_arena_castle") == null) {
            val castle = ImageView(this).apply {
                tag = "phase1_arena_castle"
                setImageResource(R.drawable.ic_castle_default)
                scaleType = ImageView.ScaleType.FIT_CENTER
                isClickable = false
                isFocusable = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            (layoutGhostCastle as FrameLayout).addView(castle, FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
            ))
        }
    }

    private fun installArenaScene() {
        val root = (findViewById<ViewGroup>(android.R.id.content).getChildAt(0) as? androidx.constraintlayout.widget.ConstraintLayout)
            ?: return
        imgArenaBackground.visibility = View.GONE
        val scene = WorldSceneView(this).apply {
            setBackdropOnly(R.drawable.bg_arena_battlefield)
            contentDescription = LanguageManager.tr("ساحة المعركة", "Battle arena")
        }
        arenaScene = scene
        val params = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
        ).apply {
            topToTop = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
            bottomToBottom = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
            startToStart = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
            endToEnd = androidx.constraintlayout.widget.ConstraintLayout.LayoutParams.PARENT_ID
        }
        root.addView(scene, 0, params)
        scene.start()
    }

    private fun setupActionListeners() {
        layoutGhostCastle.setOnClickListener {
            if (GameState.arenaStamina > 0) {
                SoundManager.playClick()
                ArenaDialogManager.showPreparationDialog(this) { marchTroops -> 
                    startMarchAnimation(marchTroops) 
                }
            } else {
                SoundManager.playClick()
                DialogManager.showGameMessage(this, LanguageManager.tr("نفاد الطاقة", "No Stamina"), LanguageManager.tr("لا تمتلك طاقة هجوم! انتظر قليلاً أو اشحن طاقتك.", "No attack stamina! Wait a bit or recharge."), R.drawable.ic_settings_gear)
            }
        }

        findViewById<View>(R.id.btnRechargeStamina)?.setOnClickListener {
            SoundManager.playClick()
            if (GameState.arenaStamina < 5) showStaminaAdDialog() else DialogManager.showGameMessage(this, LanguageManager.tr("طاقة ممتلئة", "Stamina Full"), LanguageManager.tr("طاقتك ممتلئة بالفعل أيها المهيب!", "Your stamina is already full, Your Majesty!"), R.drawable.ic_settings_gear)
        }

        findViewById<View>(R.id.btnLeaderboard)?.setOnClickListener { SoundManager.playWindowOpen(); ArenaDialogManager.showLeaderboardDialog(this) }
        findViewById<View>(R.id.btnArenaRewards)?.setOnClickListener { SoundManager.playWindowOpen(); ArenaDialogManager.showArenaRewardsDialog(this) }
        findViewById<View>(R.id.btnSettings)?.setOnClickListener { SoundManager.playClick(); DialogManager.showSettingsDialog(this) }
        findViewById<View>(R.id.layoutAvatarClick)?.setOnClickListener { SoundManager.playClick(); DialogManager.showGameMessage(this, LanguageManager.tr("ملف الإمبراطور", "Emperor Profile"), LanguageManager.tr("يمكنك تغيير اسمك وصورتك من داخل المدينة الرئيسية.", "You can change your name and avatar from within the main city."), R.drawable.ic_user_frame) }
        
        findViewById<View>(R.id.btnNavCity)?.setOnClickListener { 
            SoundManager.playClick()
            TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, MainActivity::class.java))
        }
        
        findViewById<View>(R.id.btnNavHeroes)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showHeroesDialog(this) }
        findViewById<View>(R.id.btnNavQuests)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showQuestsDialog(this) }
        findViewById<View>(R.id.btnNavBag)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showBagDialog(this) }
    }

    private fun showStaminaAdDialog() {
        if (!GameState.canWatchArenaAd()) {
            DialogManager.showGameMessage(this, LanguageManager.tr("الحد اليومي", "Daily Limit"), LanguageManager.tr("لقد استنفدت الحد الأقصى لمشاهدة إعلانات الطاقة اليوم (5 مرات). عُد غداً أيها المهيب!", "You have reached the daily limit for stamina ads (5 times). Come back tomorrow, Your Majesty!"), R.drawable.ic_settings_gear)
            return
        }
        
        val d = Dialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_ad_confirm)
        val btnConfirm = d.findViewById<Button>(R.id.btnConfirmAd)
        val btnCancel = d.findViewById<Button>(R.id.btnCancelAd)
        
        btnConfirm?.text = LanguageManager.tr("مشاهدة", "Watch")
        btnCancel?.text = LanguageManager.tr("إلغاء", "Cancel")

        btnConfirm?.setOnClickListener {
            SoundManager.playClick()
            RewardedAdsManager.showRewardedAd(this, onRewarded = {
                GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                GameState.recordArenaAdWatched() 
                
                GameState.arenaStamina = 5; GameState.arenaStaminaLastRegenTime = System.currentTimeMillis(); GameState.saveGameData(this)
                refreshArenaUI(); DialogManager.showGameMessage(this, LanguageManager.tr("طاقة كاملة", "Full Stamina"), LanguageManager.tr("تم شحن طاقة الهجوم بالكامل! سحقاً للأعداء!", "Attack stamina fully recharged! Crush the enemies!"), R.drawable.ic_settings_gear)
            }, onAdClosed = {}, onAdStarted = { if (d.isShowing) d.dismiss() })
        }
        btnCancel?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    private fun checkPendingReports() {
        if (!isActivityResumed || isReportDialogOpen) return
        
        if (GameState.pendingBattleReports.isNotEmpty()) {
            val report = GameState.pendingBattleReports.removeAt(0) 
            GameState.saveGameData(this)
            
            if (report.isGatherReport) {
                isReportDialogOpen = true
                SoundManager.playWindowOpen()
                val d = Dialog(this, android.R.style.Theme_Translucent_NoTitleBar)
                d.setContentView(R.layout.dialog_game_message)
                d.findViewById<TextView>(R.id.tvMessageTitle)?.text = report.title
                d.findViewById<TextView>(R.id.tvMessageBody)?.text = report.message
                val resIcon = if (report.lootGold > 0) R.drawable.ic_resource_gold else if (report.lootIron > 0) R.drawable.ic_resource_iron else R.drawable.ic_resource_wheat
                d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(resIcon)
                
                val btnOk = d.findViewById<Button>(R.id.btnMessageOk)
                btnOk?.text = LanguageManager.tr("موافق", "OK")
                btnOk?.setOnClickListener { 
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
                    arenaHandler.postDelayed({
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
        val d = Dialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        
        val tvTitle = d.findViewById<TextView>(R.id.tvMessageTitle)
        tvTitle?.text = LanguageManager.tr("⚠️ هجوم وشيك ⚠️", "⚠️ Imminent Attack ⚠️")
        tvTitle?.setTextColor(Color.parseColor("#FF5252")) 
        
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = LanguageManager.tr("العدو لم يُهزم! لقد قام بحشد قواته وهو في طريقه للانتقام من مدينتك!\n\nتجهز للدفاع فوراً!", "The enemy is not defeated! They have gathered forces and are on their way to take revenge on your city!\n\nPrepare your defenses immediately!")
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_settings_gear)
        
        val btn = d.findViewById<Button>(R.id.btnMessageOk)
        btn?.text = LanguageManager.tr("دفاع!", "Defend!")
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

    private fun startMarchAnimation(marchTroops: List<TroopData>) {
        GameState.arenaStamina--; if (GameState.arenaStamina == 4) GameState.arenaStaminaLastRegenTime = System.currentTimeMillis()
        refreshArenaUI(); layoutAttackPrompt.visibility = View.INVISIBLE
        
        SoundManager.playMarch()

        imgMarchingLegion.clearAnimation(); imgMarchingLegion.animate().cancel()
        imgMarchingLegion.scaleX = 1.0f; imgMarchingLegion.scaleY = 1.0f; imgMarchingLegion.translationX = 0f; imgMarchingLegion.translationY = 0f
        imgMarchingLegion.alpha = 1.0f; imgMarchingLegion.visibility = View.VISIBLE

        val startY = imgMarchingLegion.y + 150f 
        imgMarchingLegion.y = startY
        
        val targetY = layoutGhostCastle.y + layoutGhostCastle.height - (imgMarchingLegion.height / 2f) - 25f

        val moveAnim = ObjectAnimator.ofFloat(imgMarchingLegion, "translationY", 0f, targetY - startY)
        val scaleXAnim = ObjectAnimator.ofFloat(imgMarchingLegion, "scaleX", 1.0f, 0.4f)
        val scaleYAnim = ObjectAnimator.ofFloat(imgMarchingLegion, "scaleY", 1.0f, 0.4f)

        val animSet = AnimatorSet()
        animSet.playTogether(moveAnim, scaleXAnim, scaleYAnim)
        animSet.duration = 2200
        animSet.interpolator = AccelerateInterpolator()

        animSet.addListener(object : AnimatorListenerAdapter() {
            override fun onAnimationEnd(animation: Animator) {
                imgMarchingLegion.visibility = View.INVISIBLE; triggerHitEffects(); executeBattleCalculations(marchTroops)
            }
        })

        animSet.start()
    }

    private fun triggerHitEffects() {
        SoundManager.playClash()

        val shake = TranslateAnimation(-15f, 15f, -5f, 5f)
        shake.duration = 50; shake.repeatMode = Animation.REVERSE; shake.repeatCount = 2
        imgArenaBackground.startAnimation(shake)
        
        val container = findViewById<ViewGroup>(android.R.id.content)
        val loc = IntArray(2); layoutGhostCastle.getLocationInWindow(loc)
        val castleCenterX = loc[0] + layoutGhostCastle.width / 2f
        val castleCenterY = loc[1] + layoutGhostCastle.height / 2f

        for (i in 0..159) {
            val drop = View(this).apply {
                val size = Random.nextInt(8, 16) 
                layoutParams = FrameLayout.LayoutParams(size, size)
                background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(Color.parseColor("#E74C3C")) }
                x = castleCenterX; y = castleCenterY; elevation = 20f
            }
            container.addView(drop)
            
            val angle = Math.toRadians(Random.nextDouble(180.0, 360.0))
            val distance = Random.nextDouble(100.0, 650.0) 
            val targetX = castleCenterX + (distance * Math.cos(angle)).toFloat()
            val targetY = castleCenterY + (distance * Math.sin(angle)).toFloat()

            drop.animate().x(targetX).y(targetY).alpha(0f).scaleX(0.2f).scaleY(0.2f)
                .setDuration(Random.nextLong(400, 1200)).setInterpolator(android.view.animation.DecelerateInterpolator())
                .withEndAction { container.removeView(drop) }.start()
        }
        layoutAttackPrompt.visibility = View.VISIBLE 
    }

    private fun executeBattleCalculations(marchTroops: List<TroopData>) {
        CoroutineScope(Dispatchers.Default).launch {
            
            var heroAtkBuff = 0.0; var heroDefBuff = 0.0; var heroHpBuff = 0.0
            GameState.myHeroes.filter { it.isUnlocked && it.isEquipped }.forEach { 
                heroAtkBuff += it.getCurrentAttackBuff()
                heroDefBuff += it.getCurrentDefenseBuff()
                heroHpBuff += it.getCurrentHpBuff()
            }
            
            var wpAtkBuff = 0.0; var wpDefBuff = 0.0
            GameState.arsenal.filter { it.isOwned && it.isEquipped }.forEach { 
                wpAtkBuff += it.getCurrentAttackBuff()
                wpDefBuff += it.getCurrentDefenseBuff()
            }

            val totalAtkBuff = 1.0 + heroAtkBuff + wpAtkBuff
            val totalDefBuff = 1.0 + heroDefBuff + wpDefBuff
            val totalHpBuff = 1.0 + heroHpBuff

            val atkBuffPercent = ((heroAtkBuff + wpAtkBuff) * 100).toInt()
            val defBuffPercent = ((heroDefBuff + wpDefBuff) * 100).toInt()
            val hpBuffPercent = (heroHpBuff * 100).toInt()

            var baseAtk = 0.0; var baseDef = 0.0; var baseHp = 0.0
            var totalSent = 0L
            
            var attackerDisplayPower = 0L

            marchTroops.forEach { troop ->
                val stats = GameState.getTroopStats(troop.type, troop.tier)
                baseAtk += (troop.count * stats.baseAtk)
                baseDef += (troop.count * stats.baseDef)
                baseHp += (troop.count * stats.baseHp)
                attackerDisplayPower += (troop.count * stats.power)
                totalSent += troop.count
            }

            val myTotalAtk = baseAtk * totalAtkBuff
            val myTotalDef = baseDef * totalDefBuff
            val myTotalHp = baseHp * totalHpBuff

            val enemyAtk = 5000.0 + (GameState.playerLevel * 500.0) 
            val enemyDef = 3500.0 + (GameState.playerLevel * 300.0)
            
            val damageDealtDouble = (myTotalAtk.pow(2.0) / (myTotalAtk + enemyDef)) * Random.nextDouble(0.9, 1.1)
            val damageDealt = damageDealtDouble.toLong()
            val earnedScore = maxOf(10L, damageDealt / 15)

            var totalCasualties = (totalSent * 0.08).toLong()

            if (totalCasualties > totalSent) totalCasualties = totalSent
            if (totalCasualties < 0) totalCasualties = 0

            val totalDead = 0L
            var totalWounded = 0L

            val hospitalCap = GameState.getHospitalCapacity()
            var currentWoundedInHospital = GameState.getTotalWoundedTroops()

            marchTroops.forEach { marchTroop ->
                if (marchTroop.count > 0) {
                    val ratio = marchTroop.count.toDouble() / totalSent.coerceAtLeast(1)
                    val troopWounded = (totalCasualties * ratio).toLong()

                    val availableSpace = hospitalCap - currentWoundedInHospital
                    var admittedWounded = 0L

                    if (availableSpace > 0) {
                        admittedWounded = if (troopWounded <= availableSpace) troopWounded else availableSpace
                        currentWoundedInHospital += admittedWounded
                        
                        val mainTroopRecord = GameState.playerTroops.find { it.type == marchTroop.type && it.tier == marchTroop.tier }
                        if (mainTroopRecord != null) mainTroopRecord.wounded += admittedWounded
                    }

                    val surviving = marchTroop.count - admittedWounded
                    
                    val mainTroopRecord = GameState.playerTroops.find { it.type == marchTroop.type && it.tier == marchTroop.tier }
                    if (mainTroopRecord != null) mainTroopRecord.count += maxOf(0L, surviving)

                    totalWounded += admittedWounded
                }
            }

            var hasBonusLoot = false
            if (damageDealt >= 2000000) {
                hasBonusLoot = true
            }

            val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
            val bonusIron = (50000 + (50000 * 0.1 * castleLevel)).toLong()
            val bonusWheat = (50000 + (50000 * 0.1 * castleLevel)).toLong()
            val bonusGold = (25000 + (25000 * 0.1 * castleLevel)).toLong()

            withContext(Dispatchers.Main) {
                GameState.arenaScore += earnedScore
                GameState.arenaLeaderboard.find { it.isRealPlayer }?.score = GameState.arenaScore

                if (hasBonusLoot) {
                    GameState.totalIron += bonusIron; GameState.totalWheat += bonusWheat; GameState.totalGold += bonusGold
                }

                GameState.calculatePower()
                GameState.saveGameData(this@ArenaActivity)
                refreshArenaUI()

                arenaHandler.postDelayed({
                    showArenaBattleReport(damageDealt, earnedScore, totalDead, totalWounded, attackerDisplayPower, atkBuffPercent, defBuffPercent, hpBuffPercent)
                    
                    if (hasBonusLoot) {
                        arenaHandler.postDelayed({
                            SoundManager.playWindowOpen()
                            DialogManager.showGameMessage(this@ArenaActivity, LanguageManager.tr("دمار أسطوري!", "Legendary Destruction!"), LanguageManager.tr("ألحقت ضرراً فاق 2,000,000 بالقلعة!\n\nمكافأة فورية:\n+ ${formatResourceNumber(bonusIron)} حديد\n+ ${formatResourceNumber(bonusWheat)} قمح\n+ ${formatResourceNumber(bonusGold)} ذهب", "You dealt over 2,000,000 damage to the castle!\n\nInstant Reward:\n+ ${formatResourceNumber(bonusIron)} Iron\n+ ${formatResourceNumber(bonusWheat)} Wheat\n+ ${formatResourceNumber(bonusGold)} Gold"), R.drawable.ic_ui_castle_rewards)
                        }, 500)
                    }
                }, 800)
            }
        }
    }

    private fun showArenaBattleReport(damage: Long, scoreEarned: Long, dead: Long, wounded: Long, attackerDisplayPower: Long, atkBuffPercent: Int, defBuffPercent: Int, hpBuffPercent: Int) {
        SoundManager.playWindowOpen()
        val d = Dialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        
        val ssb = SpannableStringBuilder()
        ssb.append(LanguageManager.tr("━━━━━━ نتيجة الغزوة ━━━━━━\n", "━━━━━━ Raid Result ━━━━━━\n"))
        appendIconWithText(ssb, R.drawable.ic_ui_arena, LanguageManager.tr("قوة الفيلق: ${formatResourceNumber(attackerDisplayPower)} ⚔️", "Legion Power: ${formatResourceNumber(attackerDisplayPower)} ⚔️"))
        appendIconWithText(ssb, R.drawable.ic_ui_arena, LanguageManager.tr("الضرر المُلحق: ${formatResourceNumber(damage)}", "Damage Dealt: ${formatResourceNumber(damage)}"))
        appendIconWithText(ssb, R.drawable.ic_ui_arena, LanguageManager.tr("نقاط مكتسبة: +${formatResourceNumber(scoreEarned)}", "Points Earned: +${formatResourceNumber(scoreEarned)}"))
        
        ssb.append(LanguageManager.tr("\n━━━━━━ الخسائر ━━━━━━\n", "\n━━━━━━ Casualties ━━━━━━\n"))
        appendIconWithText(ssb, R.drawable.ic_ui_arena, LanguageManager.tr("القتلى: ${formatResourceNumber(dead)} (آمن)", "Dead: ${formatResourceNumber(dead)} (Safe)")) 
        appendIconWithText(ssb, R.drawable.ic_ui_arena, LanguageManager.tr("الجرحى: ${formatResourceNumber(wounded)}", "Wounded: ${formatResourceNumber(wounded)}"))

        ssb.append(LanguageManager.tr("\n━━━━━━ الأداء القتالي ━━━━━━\n", "\n━━━━━━ Combat Stats ━━━━━━\n"))
        appendIconWithText(ssb, R.drawable.ic_ui_weapons, LanguageManager.tr("بوفات الهجوم: +$atkBuffPercent%", "Attack Buffs: +$atkBuffPercent%"))
        appendIconWithText(ssb, R.drawable.ic_ui_formation, LanguageManager.tr("بوفات الدفاع: +$defBuffPercent%", "Defense Buffs: +$defBuffPercent%"))
        appendIconWithText(ssb, R.drawable.ic_ui_formation, LanguageManager.tr("بوفات الصحة: +$hpBuffPercent%\n", "HP Buffs: +$hpBuffPercent%\n"))
        
        d.findViewById<TextView>(R.id.tvMessageTitle)?.text = LanguageManager.tr("تقرير الساحة", "Arena Report")
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = ssb
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_ui_arena)
        
        val btnOk = d.findViewById<Button>(R.id.btnMessageOk)
        btnOk?.text = LanguageManager.tr("موافق", "OK")
        btnOk?.setOnClickListener { 
            SoundManager.playClick()
            d.dismiss() 
        }
        d.show()
    }

    private fun appendIconWithText(builder: SpannableStringBuilder, iconResId: Int, text: String) {
        val start = builder.length
        builder.append("  $text\n") 
        val drawable = ContextCompat.getDrawable(this, iconResId)
        drawable?.let {
            it.setBounds(0, -10, 50, 40)
            val span = ImageSpan(it, ImageSpan.ALIGN_BASELINE)
            builder.setSpan(span, start, start + 1, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    fun refreshArenaUI() {
        tvTotalGold.text = formatResourceNumber(GameState.totalGold); tvTotalIron.text = formatResourceNumber(GameState.totalIron)
        tvTotalWheat.text = formatResourceNumber(GameState.totalWheat); tvPlayerLevel.text = "Lv. ${GameState.playerLevel}"
        tvMainTotalPower.text = LanguageManager.tr("⚔️ القوة: ${formatResourceNumber(GameState.playerPower)}", "⚔️ Power: ${formatResourceNumber(GameState.playerPower)}")
        tvArenaScore.text = LanguageManager.tr("النقاط: ${formatResourceNumber(GameState.arenaScore)}", "Points: ${formatResourceNumber(GameState.arenaScore)}")
        
        if (GameState.selectedAvatarUri != null) {
            try { imgMainPlayerAvatar.setImageURI(Uri.parse(GameState.selectedAvatarUri)) }
            catch (e: Exception) { imgMainPlayerAvatar.setImageResource(R.drawable.img_default_avatar) }
        } else imgMainPlayerAvatar.setImageResource(R.drawable.img_default_avatar)

        GameState.arenaLeaderboard.sortByDescending { it.score }
        val playerRank = GameState.arenaLeaderboard.indexOfFirst { it.isRealPlayer } + 1
        tvArenaRank.text = if (BuildConfig.FIREBASE_ENABLED) LanguageManager.tr("محاكاة فردية", "Single-player simulation")
            else LanguageManager.tr("ترتيب المحاكاة: $playerRank", "Simulation rank: $playerRank")
    }

    private fun startArenaLoop() {
        arenaHandler.post(object : Runnable {
            override fun run() {
                try {
                    val now = System.currentTimeMillis()
                    val seasonRemaining = GameState.arenaSeasonEndTime - now
                    if (seasonRemaining > 0) {
                        val days = seasonRemaining / (24 * 3600000L); val hours = (seasonRemaining % (24 * 3600000L)) / 3600000L
                        val minutes = (seasonRemaining % 3600000L) / 60000L; val seconds = (seasonRemaining % 60000L) / 1000L
                        tvSeasonTimer.text = if (days > 0) String.format(Locale.US, LanguageManager.tr("ينتهي خلال: %d يوم و %02d:%02d:%02d", "Ends in: %d days, %02d:%02d:%02d"), days, hours, minutes, seconds) 
                                             else String.format(Locale.US, LanguageManager.tr("ينتهي خلال: %02d:%02d:%02d", "Ends in: %02d:%02d:%02d"), hours, minutes, seconds)
                    } else { GameState.checkArenaSeason(); refreshArenaUI() }

                    GameState.processAIArenaTick()
                    refreshArenaUI()

                    if (GameState.arenaStamina < 5) {
                        val timePassed = now - GameState.arenaStaminaLastRegenTime
                        if (timePassed >= REGEN_TIME_MS) {
                            val staminaEarned = (timePassed / REGEN_TIME_MS).toInt()
                            GameState.arenaStamina += staminaEarned; if (GameState.arenaStamina > 5) GameState.arenaStamina = 5
                            GameState.arenaStaminaLastRegenTime += (staminaEarned * REGEN_TIME_MS)
                            refreshArenaUI()
                        }
                    }
                    
                    val needsUpdate = GameState.processActiveMarches(this@ArenaActivity)
                    if (needsUpdate) {
                        refreshArenaUI()
                    }

                } catch (e: Exception) { e.printStackTrace() }
                arenaHandler.postDelayed(this, 1000)
            }
        })
    }

    private fun formatResourceNumber(num: Long): String = when { 
        num >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", num / 1_000_000_000.0)
        num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0)
        num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0)
        else -> num.toString() 
    }
}
