package com.zeekoltd.breakthethrones

import android.view.View
import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.view.animation.AccelerateInterpolator
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale
import kotlin.random.Random

class BattlefieldActivity : KingdomSceneActivity() {
    override val useConnectedKingdom: Boolean get() = BuildConfig.BTT_LIVE_SERVER

    private lateinit var tvTotalGold: TextView
    private lateinit var tvTotalIron: TextView
    private lateinit var tvTotalWheat: TextView
    private lateinit var tvPlayerLevel: TextView
    private lateinit var pbPlayerMP: ProgressBar
    private lateinit var imgBattlefieldBackground: ImageView
    private lateinit var tvMainTotalPower: TextView 
    private lateinit var imgMainPlayerAvatar: ImageView
    
    private lateinit var imgImperialGate: ImageView
    
    private val gameHandler = Handler(Looper.getMainLooper())
    private var isActivityResumed = false
    
    private var isReportDialogOpen = false
    private var isNewsPlaying = false
    private var isRegionClearDialogOpen = false

    private var displayedGold = -1L
    private var displayedIron = -1L
    private var displayedWheat = -1L
    private var displayedPower = -1L
    private var goldAnimator: ValueAnimator? = null
    private var ironAnimator: ValueAnimator? = null
    private var wheatAnimator: ValueAnimator? = null
    private var powerAnimator: ValueAnimator? = null

    private val animatingBackgroundMarches = mutableSetOf<Long>()

    // إضافة دالة تثبيت حجم الخط لضمان عدم تأثر الشاشة بتغيير حجم الخط في إعدادات هاتف المستخدم
    override fun attachBaseContext(newBase: Context) {
        val configuration = android.content.res.Configuration(newBase.resources.configuration)
        configuration.fontScale = 1.0f 
        val context = newBase.createConfigurationContext(configuration)
        super.attachBaseContext(LanguageManager.localizedContext(context))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(BuildConfig.BTT_LIVE_SERVER)return
        setContentView(R.layout.activity_battlefield)
        SceneViewportController.bind(this)
        EdgeToEdgeImmersive.apply(this)

        SoundManager.init(this)

        if (GameState.battlefieldNodes.isEmpty()) {
            GameState.generateRegion(GameState.currentRegionLevel)
            GameState.saveGameData(this)
        }

        initViews()
        setupActionListeners()
        
        GameState.calculatePower()
        updateHudUI()
        renderBattlefield()
        startGameLoop()
        
        TransitionHelper.openGate(this, imgImperialGate)
        
        applyLanguageTexts()
    }

    fun applyLanguageTexts() {
        findViewById<TextView>(R.id.tvSettingsText)?.text = LanguageManager.tr("إعدادات", "Settings")
        findViewById<TextView>(R.id.tvNavHeroesText)?.text = LanguageManager.tr("أبطال", "Heroes")
        findViewById<TextView>(R.id.tvNavQuestsText)?.text = LanguageManager.tr("مهام", "Quests")
        findViewById<TextView>(R.id.tvNavCityText)?.text = LanguageManager.tr("مدينة", "City")
        findViewById<TextView>(R.id.tvNavStoreText)?.text = LanguageManager.tr("متجر", "Store")
        findViewById<TextView>(R.id.tvNavBagText)?.text = LanguageManager.tr("حقيبة", "Bag")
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
        
        val prefs = getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val isMusicOn = prefs.getBoolean("MUSIC", true)
        val isSfxOn = prefs.getBoolean("SFX", true)
        SoundManager.updateSettings(isMusicOn, isSfxOn)
        
        GameState.calculatePower()
        applyLanguageTexts()
        updateHudUI()
        updateAvatarImage() 
        renderBattlefield()
        SoundManager.playBGM(this, R.raw.bgm_arena) 
        
        gameHandler.post { 
            checkPendingReports() 
            checkRegionClearedUI()
        }
    }

    override fun onPause() {
        if(BuildConfig.BTT_LIVE_SERVER){super.onPause();return}
        TransitionHelper.onPause(this, if (::imgImperialGate.isInitialized) imgImperialGate else null)
        RewardedAdsManager.onHostPaused(this)
        super.onPause()
        isActivityResumed = false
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
        tvTotalGold = findViewById(R.id.tvTotalGold); tvTotalIron = findViewById(R.id.tvTotalIron)
        tvTotalWheat = findViewById(R.id.tvTotalWheat); tvPlayerLevel = findViewById(R.id.tvPlayerLevel)
        pbPlayerMP = findViewById(R.id.pbPlayerMP); imgBattlefieldBackground = findViewById(R.id.imgBattlefieldBackground)
        tvMainTotalPower = findViewById(R.id.tvMainTotalPower)
        
        val avatarView = findViewById<ImageView>(resources.getIdentifier("imgMainPlayerAvatar", "id", packageName))
        if(avatarView != null) imgMainPlayerAvatar = avatarView

        imgImperialGate = findViewById(R.id.imgImperialGate)

        val bgArray = arrayOf(
            resources.getIdentifier("bg_battlefield_1", "drawable", packageName),
            resources.getIdentifier("bg_battlefield_2", "drawable", packageName),
            resources.getIdentifier("bg_battlefield_3", "drawable", packageName)
        )
        val bgIndex = (GameState.currentRegionLevel - 1) % bgArray.size
        val selectedBg = if (bgArray[bgIndex] != 0) bgArray[bgIndex] else R.drawable.bg_mobs_city_isometric
        imgBattlefieldBackground.setImageResource(selectedBg)
        findViewById<ImageView>(R.id.imgSceneBackdrop)?.setImageResource(selectedBg)
        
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
        findViewById<View>(R.id.btnNavHeroes)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showHeroesDialog(this) }
        findViewById<View>(R.id.btnNavQuests)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showQuestsDialog(this) }
        findViewById<View>(R.id.btnNavStore)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showStoreDialog(this) }
        findViewById<View>(R.id.btnNavBag)?.setOnClickListener { SoundManager.playWindowOpen(); DialogManager.showBagDialog(this) }
        
        findViewById<View>(R.id.btnNavCity)?.setOnClickListener { 
            SoundManager.playClick()
            TransitionHelper.closeGateAndNavigate(this, imgImperialGate, Intent(this, MainActivity::class.java))
        }
    }

    private fun renderBattlefield() {
        for (i in 0 until 8) {
            val slotId = resources.getIdentifier("nodeSlot$i", "id", packageName)
            val slot = findViewById<FrameLayout>(slotId) ?: continue
            slot.removeAllViews() 
            
            val node = GameState.battlefieldNodes.find { it.id == i } ?: continue
            
            val mapScene = findViewById<View>(R.id.mapContainer) ?: continue
            val img = ImageView(this).apply {
                val topGap = SceneCoordinateMapper.px(mapScene, 45f).toInt()
                val bottomGap = SceneCoordinateMapper.px(mapScene, 5f).toInt()
                layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT).apply { setMargins(0, topGap, 0, bottomGap) }
                scaleType = ImageView.ScaleType.FIT_CENTER
            }
            
            val badge = TextView(this).apply {
                layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL }
                setBackgroundResource(R.drawable.bg_level_tag)
                setTextColor(Color.WHITE)
                textSize = 12f
                setTypeface(null, android.graphics.Typeface.BOLD)
                val horizontalPadding = SceneCoordinateMapper.px(mapScene, 20f).toInt()
                val verticalPadding = SceneCoordinateMapper.px(mapScene, 8f).toInt()
                setPadding(horizontalPadding, verticalPadding, horizontalPadding, verticalPadding)
                tag = "badge_$i"
            }

            val dynamicResId = resources.getIdentifier(node.imageName, "drawable", packageName)
            
            if (node.type == NodeType.ENEMY_CASTLE) {
                slot.visibility = View.VISIBLE
                if (node.isDefeated) {
                    val ruinsId = resources.getIdentifier("img_ruins", "drawable", packageName)
                    img.setImageResource(if (ruinsId != 0) ruinsId else R.drawable.ic_ui_arena)
                    img.alpha = 0.6f
                    badge.text = LanguageManager.tr("مُدمرة", "Destroyed")
                } else {
                    img.setImageResource(if (dynamicResId != 0) dynamicResId else R.drawable.ic_ui_arena)
                    img.alpha = 1.0f
                    badge.text = node.playerName
                }
            } else {
                if (node.isDefeated) {
                    slot.visibility = View.GONE
                } else {
                    slot.visibility = View.VISIBLE
                    img.alpha = 1.0f
                    img.setImageResource(if (dynamicResId != 0) dynamicResId else {
                        when (node.type) { NodeType.GOLD_MINE -> R.drawable.ic_resource_gold; NodeType.IRON_MINE -> R.drawable.ic_resource_iron; else -> R.drawable.ic_resource_wheat }
                    })
                    val prefix = when(node.type) { NodeType.GOLD_MINE -> LanguageManager.tr("ذهب", "Gold"); NodeType.IRON_MINE -> LanguageManager.tr("حديد", "Iron"); else -> LanguageManager.tr("قمح", "Wheat") }
                    badge.text = "$prefix: ${formatResourceNumber(node.resourceAmount)}"
                }
            }
            
            slot.addView(img)
            slot.addView(badge)
            
            slot.setOnClickListener {
                SoundManager.playClick()
                val activeMarch = GameState.activeMarches.find { it.targetNodeId == node.id }
                
                if (activeMarch != null) {
                    if (activeMarch.status == MarchStatus.GATHERING) {
                        showRecallConfirmDialog(node, activeMarch)
                    } else if (activeMarch.status == MarchStatus.MARCHING && activeMarch.type != MarchType.REVENGE) {
                        DialogManager.showGameMessage(this, LanguageManager.tr("مسيرة", "March"), LanguageManager.tr("فيالقك في طريقها لهذا الهدف بالفعل!", "Your legions are already on their way to this target!"), R.drawable.ic_ui_formation)
                    } else if (activeMarch.type == MarchType.REVENGE) {
                        DialogManager.showGameMessage(this, LanguageManager.tr("هجوم!", "Attack!"), LanguageManager.tr("هذه القلعة أرسلت جيشاً انتقامياً باتجاه مدينتك! استعد للدفاع!", "This castle has sent a revenge army towards your city! Prepare to defend!"), R.drawable.ic_settings_gear)
                    } else {
                        DialogManager.showGameMessage(this, LanguageManager.tr("مسيرة", "March"), LanguageManager.tr("الفيالق عائدة من هذا الهدف!", "Legions are returning from this target!"), R.drawable.ic_ui_formation)
                    }
                } else if (node.isDefeated && node.type == NodeType.ENEMY_CASTLE) {
                    DialogManager.showGameMessage(this, LanguageManager.tr("مُدمرة", "Destroyed"), LanguageManager.tr("تم تصفير هذه القلعة ونقلها إلى مقاطعة اخرى", "This castle has been zeroed and moved to another region"), R.drawable.ic_settings_gear)
                } else if (!node.isDefeated) {
                    showNodeInfoDialog(node, slot)
                }
            }
        }
        updateDynamicTimers()
    }

    private fun showNodeInfoDialog(node: BattlefieldNode, targetSlot: FrameLayout) {
        if (!isActivityResumed) return
        
        SoundManager.playWindowOpen()
        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        
        val titleTv = d.findViewById<TextView>(R.id.tvMessageTitle)
        val bodyTv = d.findViewById<TextView>(R.id.tvMessageBody)
        val iconImg = d.findViewById<ImageView>(R.id.imgMessageIcon)
        val btnAction = d.findViewById<Button>(R.id.btnMessageOk)
        
        if (node.type == NodeType.ENEMY_CASTLE) {
            titleTv?.text = "🏰 ${node.playerName}"
            bodyTv?.text = "${LanguageManager.tr("مستوى:", "Lv:")} ${node.level}\n${LanguageManager.tr("قوة:", "Pwr:")} ${formatResourceNumber(GameState.getDisplayPower(node))}"
            iconImg?.setImageResource(R.drawable.ic_ui_arena)
            btnAction?.text = LanguageManager.tr("هجوم", "Attack")
        } else {
            val resName = when(node.type) { NodeType.GOLD_MINE -> LanguageManager.tr("ذهب", "Gold"); NodeType.IRON_MINE -> LanguageManager.tr("حديد", "Iron"); else -> LanguageManager.tr("قمح", "Wheat") }
            titleTv?.text = "${LanguageManager.tr("مورد", "Resource")}: $resName"
            bodyTv?.text = "${LanguageManager.tr("مستوى:", "Lv:")} ${node.level}\n${LanguageManager.tr("متبقي:", "Rem:")} ${formatResourceNumber(node.resourceAmount)}"
            val iconRes = when(node.type) { NodeType.GOLD_MINE -> R.drawable.ic_resource_gold; NodeType.IRON_MINE -> R.drawable.ic_resource_iron; else -> R.drawable.ic_resource_wheat }
            iconImg?.setImageResource(iconRes)
            btnAction?.text = LanguageManager.tr("جمع", "Gather")
        }
        
        btnAction?.setOnClickListener {
            SoundManager.playClick()
            d.dismiss()
            showMarchSetupDialog(node, targetSlot)
        }
        d.show()
    }

    private fun showRecallConfirmDialog(node: BattlefieldNode, march: ActiveMarch) {
        if (!isActivityResumed) return
        
        SoundManager.playWindowOpen()
        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        
        d.findViewById<TextView>(R.id.tvMessageTitle)?.text = LanguageManager.tr("سحب القوات", "Recall Troops")
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = LanguageManager.tr("هل تريد سحب قواتك والعودة بما جمعوه حتى الآن؟", "Do you want to recall your troops and return with what they've gathered so far?")
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_ui_formation)
        
        val btnAction = d.findViewById<Button>(R.id.btnMessageOk)
        btnAction?.text = LanguageManager.tr("تأكيد", "Confirm")
        btnAction?.setBackgroundResource(R.drawable.bg_btn_gold_border)
        
        btnAction?.setOnClickListener {
            SoundManager.playClick()
            val now = System.currentTimeMillis()
            
            var heroSpeedBuff = 0.0
            march.heroIds.forEach { id -> GameState.myHeroes.find { it.id == id }?.let { heroSpeedBuff += it.getCurrentSpeedBuff() } }
            val gatherSpeedPerSecond = (150.0 * (1.0 + heroSpeedBuff)).toLong()

            var myMaxLoad = 0L
            march.marchTroops.forEach { troop -> myMaxLoad += (troop.count * GameState.getTroopStats(troop.type, troop.tier).loadCapacity).toLong() }

            val amountToGather = if (myMaxLoad >= node.resourceAmount) node.resourceAmount else myMaxLoad
            var gatherTimeSeconds = amountToGather / gatherSpeedPerSecond
            if (gatherTimeSeconds < 10) gatherTimeSeconds = 10L

            val totalGatherTimeMillis = gatherTimeSeconds * 1000L
            val startTime = march.gatherEndTime - totalGatherTimeMillis
            val elapsedMillis = now - startTime

            var actualGathered = (elapsedMillis / 1000L) * gatherSpeedPerSecond
            if (actualGathered < 0) actualGathered = 0
            if (actualGathered > amountToGather) actualGathered = amountToGather

            node.resourceAmount -= actualGathered
            if (node.resourceAmount <= 0) node.isDefeated = true

            when (node.type) {
                NodeType.GOLD_MINE -> march.payloadGold = actualGathered
                NodeType.IRON_MINE -> march.payloadIron = actualGathered
                NodeType.WHEAT_FARM -> march.payloadWheat = actualGathered
                else -> {}
            }

            march.status = MarchStatus.RETURNING
            march.endTime = now + march.totalTime

            GameState.saveGameData(this@BattlefieldActivity)
            d.dismiss()
            
            val resName = when(node.type) { NodeType.GOLD_MINE -> LanguageManager.tr("الذهب", "Gold"); NodeType.IRON_MINE -> LanguageManager.tr("الحديد", "Iron"); else -> LanguageManager.tr("القمح", "Wheat") }
            DialogManager.showGameMessage(this@BattlefieldActivity, LanguageManager.tr("انسحاب", "Recall"), LanguageManager.tr("القوات في طريقها للعودة محملة بـ ${formatResourceNumber(actualGathered)} من $resName!", "Troops are returning loaded with ${formatResourceNumber(actualGathered)} of $resName!"), R.drawable.ic_ui_formation)
            
            updateDynamicTimers()
        }
        d.show()
    }

    private fun showMarchSetupDialog(node: BattlefieldNode, targetSlot: FrameLayout) {
        if (!isActivityResumed) return
        
        if (GameState.activeMarches.size >= 3) {
            DialogManager.showGameMessage(this, LanguageManager.tr("تنبيه", "Warning"), LanguageManager.tr("لقد وصلت للحد الأقصى من المسيرات (3 فيالق). انتظر عودة أحدهم!", "You have reached the maximum march limit (3 legions). Wait for one to return!"), R.drawable.ic_ui_formation)
            return
        }

        val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_arena_prepare) 

        val isAttack = node.type == NodeType.ENEMY_CASTLE
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = if (isAttack) LanguageManager.tr("تجهيز", "Prepare") else LanguageManager.tr("بعثة الموارد", "Resource Mission")

        val maxMarchCapacity = GameState.getMaxMarchCapacity()

        val selectedInfantryPerTier = LongArray(5) { 0L }
        val selectedCavalryPerTier = LongArray(5) { 0L }
        var currentTier = 1

        val tvPower = d.findViewById<TextView>(R.id.tvFormationPower)
        val seekInf = d.findViewById<SeekBar>(R.id.seekPrepInfantry)
        val tvInfMax = d.findViewById<TextView>(R.id.tvPrepInfantryMax)
        val tvInfSelected = d.findViewById<TextView>(R.id.tvPrepInfantrySelected)
        val seekCav = d.findViewById<SeekBar>(R.id.seekPrepCavalry)
        val tvCavMax = d.findViewById<TextView>(R.id.tvPrepCavalryMax)
        val tvCavSelected = d.findViewById<TextView>(R.id.tvPrepCavalrySelected)
        val btnConfirm = d.findViewById<Button>(R.id.btnConfirmAttack)
        
        btnConfirm?.text = if (isAttack) LanguageManager.tr("هجوم", "Attack") else LanguageManager.tr("جمع", "Gather")
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إلغاء", "Cancel")

        d.findViewById<TextView>(R.id.tvHeroesLabel)?.text = LanguageManager.tr("أبطال الفيلق", "Legion Heroes")
        d.findViewById<TextView>(R.id.tvWeaponsLabel)?.text = LanguageManager.tr("ترسانة الفيلق (الأسلحة)", "Legion Arsenal (Weapons)")
        d.findViewById<TextView>(R.id.tvSendTroopsLabel)?.text = LanguageManager.tr("قوات الفيلق الأساسية", "Basic Legion Troops")
        d.findViewById<TextView>(R.id.tvInfantryLabel)?.text = LanguageManager.tr("المشاة 🛡️", "Infantry 🛡️")
        d.findViewById<TextView>(R.id.tvCavalryLabel)?.text = LanguageManager.tr("الفرسان 🐎", "Cavalry 🐎")
        
        d.findViewById<TextView>(R.id.tvLockHero2)?.text = LanguageManager.tr("قلعة 5", "Castle 5")
        d.findViewById<TextView>(R.id.tvLockHero3)?.text = LanguageManager.tr("قلعة 10", "Castle 10")
        d.findViewById<TextView>(R.id.tvLockHero4)?.text = LanguageManager.tr("قلعة 15", "Castle 15")
        d.findViewById<TextView>(R.id.tvLockWeapon2)?.text = LanguageManager.tr("قلعة 5", "Castle 5")
        d.findViewById<TextView>(R.id.tvLockWeapon3)?.text = LanguageManager.tr("قلعة 10", "Castle 10")
        d.findViewById<TextView>(R.id.tvLockWeapon4)?.text = LanguageManager.tr("قلعة 15", "Castle 15")

        val selectedHeroesForMarch = GameState.myHeroes.filter { it.isUnlocked && it.isEquipped && !GameState.isHeroBusy(it.id) }.toMutableList()
        val selectedWeaponsForMarch = GameState.arsenal.filter { it.isOwned && it.isEquipped && !GameState.isWeaponBusy(it.id) }.toMutableList()
        val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        
        fun getTotalSelected(): Long = selectedInfantryPerTier.sum() + selectedCavalryPerTier.sum()

        var remInf = (GameState.playerTroops.filter { it.type == TroopType.INFANTRY }.sumOf { it.count }) / 2
        for (t in 5 downTo 1) {
            val tr = GameState.playerTroops.find { it.type == TroopType.INFANTRY && it.tier == t }?.count ?: 0L
            val take = minOf(tr, remInf)
            selectedInfantryPerTier[t - 1] = take
            remInf -= take
        }
        var remCav = (GameState.playerTroops.filter { it.type == TroopType.CAVALRY }.sumOf { it.count }) / 2
        for (t in 5 downTo 1) {
            val tr = GameState.playerTroops.find { it.type == TroopType.CAVALRY && it.tier == t }?.count ?: 0L
            val take = minOf(tr, remCav)
            selectedCavalryPerTier[t - 1] = take
            remCav -= take
        }

        fun updateMarchStats() {
            var heroAtkBuff = 0.0; var wpAtkBuff = 0.0
            selectedHeroesForMarch.forEach { heroAtkBuff += it.getCurrentAttackBuff() }
            selectedWeaponsForMarch.forEach { wpAtkBuff += it.getCurrentAttackBuff() }
            
            var baseAtkPower = 0.0
            var loadPayload = 0L
            var displayPower = 0L

            for (t in 1..5) {
                val infCount = selectedInfantryPerTier[t - 1]
                val cavCount = selectedCavalryPerTier[t - 1]
                
                if (infCount > 0) {
                    val stats = GameState.getTroopStats(TroopType.INFANTRY, t)
                    baseAtkPower += infCount * stats.baseAtk
                    loadPayload += (infCount * stats.loadCapacity).toLong()
                    displayPower += infCount * stats.power
                }
                if (cavCount > 0) {
                    val stats = GameState.getTroopStats(TroopType.CAVALRY, t)
                    baseAtkPower += cavCount * stats.baseAtk
                    loadPayload += (cavCount * stats.loadCapacity).toLong()
                    displayPower += cavCount * stats.power
                }
            }
            
            val totalAtkBuff = 1.0 + heroAtkBuff + wpAtkBuff + GameState.activeCastleSkin.attack / 100.0
            val totalCombatPower = (baseAtkPower * totalAtkBuff).toLong()
            val totalSelected = getTotalSelected()
            
            if (isAttack) {
                tvPower?.text = LanguageManager.tr("قوة: ⚔️ ${formatResourceNumber(totalCombatPower)}\nسعة: $totalSelected / $maxMarchCapacity", "Power: ⚔️ ${formatResourceNumber(totalCombatPower)}\nCap: $totalSelected / $maxMarchCapacity")
                tvPower?.setTextColor(Color.WHITE)
            } else {
                var heroSpeedBuff = 0.0
                selectedHeroesForMarch.forEach { heroSpeedBuff += it.getCurrentSpeedBuff() }
                val gatherSpeed = (150.0 * (1.0 + heroSpeedBuff)).toLong()
                tvPower?.text = LanguageManager.tr("سعة: $totalSelected / $maxMarchCapacity\nحمولة: ${formatResourceNumber(loadPayload)} | سرعة: $gatherSpeed/ث", "Cap: $totalSelected / $maxMarchCapacity\nLoad: ${formatResourceNumber(loadPayload)} | Spd: $gatherSpeed/s")
                tvPower?.setTextColor(Color.WHITE)
            }
        }

        val tierLayouts = listOf(
            d.findViewById<LinearLayout>(R.id.btnPrepTier1),
            d.findViewById<LinearLayout>(R.id.btnPrepTier2),
            d.findViewById<LinearLayout>(R.id.btnPrepTier3),
            d.findViewById<LinearLayout>(R.id.btnPrepTier4),
            d.findViewById<LinearLayout>(R.id.btnPrepTier5)
        )

        fun loadTierUI() {
            tierLayouts.forEachIndexed { index, layout ->
                if (index + 1 == currentTier) {
                    layout?.setBackgroundResource(R.drawable.bg_btn_gold_border)
                } else {
                    layout?.setBackgroundResource(R.drawable.bg_inner_frame)
                }
            }
            
            val maxInfForTier = GameState.playerTroops.find { it.type == TroopType.INFANTRY && it.tier == currentTier }?.count ?: 0L
            val maxCavForTier = GameState.playerTroops.find { it.type == TroopType.CAVALRY && it.tier == currentTier }?.count ?: 0L
            
            tvInfMax?.text = LanguageManager.tr("متاح: ", "Avl: ") + "${formatResourceNumber(maxInfForTier)}"
            seekInf?.max = minOf(maxInfForTier, Int.MAX_VALUE.toLong()).toInt()
            seekInf?.progress = selectedInfantryPerTier[currentTier - 1].toInt()
            tvInfSelected?.text = formatResourceNumber(selectedInfantryPerTier[currentTier - 1])
            
            tvCavMax?.text = LanguageManager.tr("متاح: ", "Avl: ") + "${formatResourceNumber(maxCavForTier)}"
            seekCav?.max = minOf(maxCavForTier, Int.MAX_VALUE.toLong()).toInt()
            seekCav?.progress = selectedCavalryPerTier[currentTier - 1].toInt()
            tvCavSelected?.text = formatResourceNumber(selectedCavalryPerTier[currentTier - 1])
            
            updateMarchStats()
        }

        tierLayouts[0]?.setOnClickListener { SoundManager.playClick(); currentTier = 1; loadTierUI() }
        tierLayouts[1]?.setOnClickListener { SoundManager.playClick(); currentTier = 2; loadTierUI() }
        tierLayouts[2]?.setOnClickListener { SoundManager.playClick(); currentTier = 3; loadTierUI() }
        tierLayouts[3]?.setOnClickListener { SoundManager.playClick(); currentTier = 4; loadTierUI() }
        tierLayouts[4]?.setOnClickListener { SoundManager.playClick(); currentTier = 5; loadTierUI() }

        seekInf?.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, fromUser: Boolean) { 
                if (fromUser) {
                    var newInf = p.toLong()
                    val currentCav = selectedCavalryPerTier[currentTier - 1]
                    val otherTiersInf = selectedInfantryPerTier.sum() - selectedInfantryPerTier[currentTier - 1]
                    val otherTiersCav = selectedCavalryPerTier.sum() - currentCav
                    val totalOthers = otherTiersInf + otherTiersCav
                    
                    if (totalOthers + newInf + currentCav > maxMarchCapacity) {
                        var excess = (totalOthers + newInf + currentCav) - maxMarchCapacity
                        if (excess > 0 && currentCav > 0) {
                            val reduceCav = minOf(currentCav, excess)
                            selectedCavalryPerTier[currentTier - 1] -= reduceCav
                            excess -= reduceCav
                            seekCav?.progress = selectedCavalryPerTier[currentTier - 1].toInt()
                            tvCavSelected?.text = formatResourceNumber(selectedCavalryPerTier[currentTier - 1])
                        }
                        if (excess > 0) {
                            newInf -= excess
                        }
                    }
                    selectedInfantryPerTier[currentTier - 1] = newInf
                    tvInfSelected?.text = formatResourceNumber(newInf)
                    if (newInf != p.toLong()) seekInf.progress = newInf.toInt()
                    updateMarchStats() 
                }
            }
            override fun onStartTrackingTouch(s: SeekBar?) {}; override fun onStopTrackingTouch(s: SeekBar?) {}
        })

        seekCav?.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, fromUser: Boolean) { 
                if (fromUser) {
                    var newCav = p.toLong()
                    val currentInf = selectedInfantryPerTier[currentTier - 1]
                    val otherTiersInf = selectedInfantryPerTier.sum() - currentInf
                    val otherTiersCav = selectedCavalryPerTier.sum() - selectedCavalryPerTier[currentTier - 1]
                    val totalOthers = otherTiersInf + otherTiersCav
                    
                    if (totalOthers + newCav + currentInf > maxMarchCapacity) {
                        var excess = (totalOthers + newCav + currentInf) - maxMarchCapacity
                        if (excess > 0 && currentInf > 0) {
                            val reduceInf = minOf(currentInf, excess)
                            selectedInfantryPerTier[currentTier - 1] -= reduceInf
                            excess -= reduceInf
                            seekInf?.progress = selectedInfantryPerTier[currentTier - 1].toInt()
                            tvInfSelected?.text = formatResourceNumber(selectedInfantryPerTier[currentTier - 1])
                        }
                        if (excess > 0) {
                            newCav -= excess
                        }
                    }
                    selectedCavalryPerTier[currentTier - 1] = newCav
                    tvCavSelected?.text = formatResourceNumber(newCav)
                    if (newCav != p.toLong()) seekCav.progress = newCav.toInt()
                    updateMarchStats() 
                }
            }
            override fun onStartTrackingTouch(s: SeekBar?) {}; override fun onStopTrackingTouch(s: SeekBar?) {}
        })

        val heroSlots = listOf(Triple(d.findViewById<FrameLayout>(R.id.slotHero1), d.findViewById<ImageView>(R.id.imgHero1), d.findViewById<ImageView>(R.id.imgAddHero1)), Triple(d.findViewById<FrameLayout>(R.id.slotHero2), d.findViewById<ImageView>(R.id.imgHero2), d.findViewById<ImageView>(R.id.imgAddHero2)), Triple(d.findViewById<FrameLayout>(R.id.slotHero3), d.findViewById<ImageView>(R.id.imgHero3), d.findViewById<ImageView>(R.id.imgAddHero3)), Triple(d.findViewById<FrameLayout>(R.id.slotHero4), d.findViewById<ImageView>(R.id.imgHero4), d.findViewById<ImageView>(R.id.imgAddHero4)))
        val lockHeroes = listOf(null, d.findViewById<View>(R.id.layoutLockHero2), d.findViewById<View>(R.id.layoutLockHero3), d.findViewById<View>(R.id.layoutLockHero4))
        val weaponSlots = listOf(Triple(d.findViewById<FrameLayout>(R.id.slotWeapon1), d.findViewById<ImageView>(R.id.imgWeapon1), d.findViewById<ImageView>(R.id.imgAddWeapon1)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon2), d.findViewById<ImageView>(R.id.imgWeapon2), d.findViewById<ImageView>(R.id.imgAddWeapon2)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon3), d.findViewById<ImageView>(R.id.imgWeapon3), d.findViewById<ImageView>(R.id.imgAddWeapon3)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon4), d.findViewById<ImageView>(R.id.imgWeapon4), d.findViewById<ImageView>(R.id.imgAddWeapon4)))
        val lockWeapons = listOf(null, d.findViewById<View>(R.id.layoutLockWeapon2), d.findViewById<View>(R.id.layoutLockWeapon3), d.findViewById<View>(R.id.layoutLockWeapon4))
        val unlockLevels = listOf(1, 5, 10, 15)

        fun refreshSlotsUI() {
            updateMarchStats()
            for (i in 0..3) {
                val (slot, imgFull, imgAdd) = heroSlots[i]; val lock = lockHeroes[i]; val reqLevel = unlockLevels[i]
                if (castleLevel < reqLevel) {
                    lock?.visibility = View.VISIBLE; imgFull?.visibility = View.GONE; imgAdd?.visibility = View.GONE
                    slot?.setOnClickListener { SoundManager.playClick(); DialogManager.showGameMessage(this@BattlefieldActivity, LanguageManager.tr("مقفلة", "Locked"), LanguageManager.tr("تحتاج قلعة مستوى $reqLevel لفتح الخانة!", "Need Castle level $reqLevel to unlock!"), R.drawable.ic_settings_gear) }
                } else {
                    lock?.visibility = View.GONE
                    if (i < selectedHeroesForMarch.size) {
                        imgFull?.visibility = View.VISIBLE; imgAdd?.visibility = View.GONE
                        val hero = selectedHeroesForMarch[i]; imgFull?.setImageResource(hero.iconResId)
                        slot?.setOnClickListener { SoundManager.playClick(); selectedHeroesForMarch.remove(hero); refreshSlotsUI() }
                    } else {
                        imgFull?.visibility = View.GONE; imgAdd?.visibility = View.VISIBLE
                        slot?.setOnClickListener {
                            SoundManager.playClick(); DialogManager.showHeroSelectorDialog(this) { selectedHero ->
                                if (GameState.isHeroBusy(selectedHero.id)) DialogManager.showGameMessage(this@BattlefieldActivity, LanguageManager.tr("بطل مشغول", "Busy Hero"), LanguageManager.tr("هذا البطل في مسيرة هجومية أو جمع حالياً!", "This hero is currently in an attack or gathering march!"), R.drawable.ic_ui_formation)
                                else if (!selectedHeroesForMarch.contains(selectedHero)) { selectedHeroesForMarch.add(selectedHero); refreshSlotsUI() }
                            }
                        }
                    }
                }
            }

            for (i in 0..3) {
                val (slot, imgFull, imgAdd) = weaponSlots[i]; val lock = lockWeapons[i]; val reqLevel = unlockLevels[i]
                if (castleLevel < reqLevel) {
                    lock?.visibility = View.VISIBLE; imgFull?.visibility = View.GONE; imgAdd?.visibility = View.GONE
                    slot?.setOnClickListener { SoundManager.playClick(); DialogManager.showGameMessage(this@BattlefieldActivity, LanguageManager.tr("مقفلة", "Locked"), LanguageManager.tr("تحتاج قلعة مستوى $reqLevel لفتح الخانة!", "Need Castle level $reqLevel to unlock!"), R.drawable.ic_settings_gear) }
                } else {
                    lock?.visibility = View.GONE
                    if (i < selectedWeaponsForMarch.size) {
                        imgFull?.visibility = View.VISIBLE; imgAdd?.visibility = View.GONE
                        val weapon = selectedWeaponsForMarch[i]; imgFull?.setImageResource(weapon.iconResId)
                        slot?.setOnClickListener { SoundManager.playClick(); selectedWeaponsForMarch.remove(weapon); refreshSlotsUI() }
                    } else {
                        imgFull?.visibility = View.GONE; imgAdd?.visibility = View.VISIBLE
                        slot?.setOnClickListener {
                            SoundManager.playClick(); DialogManager.showWeaponSelectorDialog(this) { selectedWeapon ->
                                if (GameState.isWeaponBusy(selectedWeapon.id)) DialogManager.showGameMessage(this@BattlefieldActivity, LanguageManager.tr("سلاح مشغول", "Busy Weapon"), LanguageManager.tr("هذا السلاح مستخدم في مسيرة أخرى!", "This weapon is used in another march!"), R.drawable.ic_ui_weapons)
                                else if (!selectedWeaponsForMarch.contains(selectedWeapon)) { selectedWeaponsForMarch.add(selectedWeapon); refreshSlotsUI() }
                            }
                        }
                    }
                }
            }
        }

        refreshSlotsUI()
        loadTierUI()

        btnConfirm?.setOnClickListener {
            if (getTotalSelected() == 0L) {
                SoundManager.playClick()
                DialogManager.showGameMessage(this, LanguageManager.tr("تنبيه", "Warning"), LanguageManager.tr("حدد جنوداً للزحف!", "Select troops to march!"), R.drawable.ic_ui_formation)
                return@setOnClickListener
            }

            d.dismiss()
            val travelTime = CastleSkin.faster(3000L, GameState.activeCastleSkin.march) 
            val marchTroopsToSend = mutableListOf<TroopData>()
            
            for (t in 1..5) {
                val sInf = selectedInfantryPerTier[t - 1]
                if (sInf > 0) {
                    val troop = GameState.playerTroops.find { it.type == TroopType.INFANTRY && it.tier == t }
                    if (troop != null) {
                        troop.count -= sInf
                        marchTroopsToSend.add(TroopData(TroopType.INFANTRY, t, sInf, 0))
                    }
                }
                val sCav = selectedCavalryPerTier[t - 1]
                if (sCav > 0) {
                    val troop = GameState.playerTroops.find { it.type == TroopType.CAVALRY && it.tier == t }
                    if (troop != null) {
                        troop.count -= sCav
                        marchTroopsToSend.add(TroopData(TroopType.CAVALRY, t, sCav, 0))
                    }
                }
            }

            val newMarch = ActiveMarch(
                id = System.currentTimeMillis(),
                targetNodeId = node.id,
                type = if (isAttack) MarchType.ATTACK else MarchType.GATHER,
                marchTroops = marchTroopsToSend,
                heroIds = selectedHeroesForMarch.map { it.id },
                weaponIds = selectedWeaponsForMarch.map { it.id },
                status = MarchStatus.MARCHING,
                endTime = System.currentTimeMillis() + travelTime,
                totalTime = travelTime
            )

            GameState.activeMarches.add(newMarch)
            GameState.saveGameData(this)
            
            updateHudUI()
            startMarchAnimation(node, newMarch, targetSlot)
        }

        d.findViewById<Button>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    private fun startMarchAnimation(node: BattlefieldNode, march: ActiveMarch, slot: FrameLayout) {
        val rootLayout = findViewById<ViewGroup>(R.id.mapContainer) ?: return
        val iconSize = SceneCoordinateMapper.px(rootLayout, 250f)
        
        val cityX = rootLayout.width / 2f - (iconSize / 2f)
        val cityY = rootLayout.height.toFloat() + SceneCoordinateMapper.px(rootLayout, 300f) 
        
        val targetX = slot.x + (slot.width / 2f) - (iconSize / 2f)
        val targetY = slot.y + (slot.height / 2f) - (iconSize / 2f)

        val goImgRes = if (march.type == MarchType.ATTACK) {
            resources.getIdentifier("ic_legion_attack_go", "drawable", packageName)
        } else {
            resources.getIdentifier("ic_legion_gather_go", "drawable", packageName)
        }
        
        val marchIcon = ImageView(this).apply {
            setImageResource(if (goImgRes != 0) goImgRes else R.drawable.ic_ui_formation)
            layoutParams = ViewGroup.LayoutParams(iconSize.toInt(), iconSize.toInt())
            x = cityX; y = cityY; elevation = 50f
        }
        rootLayout.addView(marchIcon)
        SoundManager.playMarch()

        val dotsHandler = Handler(Looper.getMainLooper())
        val dotsRunnable = object : Runnable {
            override fun run() {
                createTrailingDots(rootLayout, marchIcon, "#DDDDDD")
                dotsHandler.postDelayed(this, 40)
            }
        }
        dotsHandler.post(dotsRunnable)

        marchIcon.animate().x(targetX).y(targetY).scaleX(0.7f).scaleY(0.7f)
            .setDuration(3000).setInterpolator(AccelerateInterpolator())
            .setListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    dotsHandler.removeCallbacks(dotsRunnable) 
                    rootLayout.removeView(marchIcon)
                    if (march.type == MarchType.ATTACK) { triggerHitEffects(targetX, targetY) }
                    
                    GameState.processActiveMarches(this@BattlefieldActivity)
                    updateHudUI()
                    renderBattlefield()
                    checkPendingReports()
                }
            }).start()
    }

    private fun startReturnMarchAnimation(rootLayout: ViewGroup, march: ActiveMarch, cityX: Float, cityY: Float, nodeX: Float, nodeY: Float) {
        if (animatingBackgroundMarches.contains(march.id)) return
        animatingBackgroundMarches.add(march.id)

        val iconSize = SceneCoordinateMapper.px(rootLayout, 250f)
        val backImgRes = if (march.type == MarchType.ATTACK) {
            resources.getIdentifier("ic_legion_attack_back", "drawable", packageName)
        } else {
            resources.getIdentifier("ic_legion_gather_back", "drawable", packageName)
        }
        
        val returnIcon = ImageView(this).apply {
            setImageResource(if (backImgRes != 0) backImgRes else R.drawable.ic_ui_formation)
            layoutParams = ViewGroup.LayoutParams(iconSize.toInt(), iconSize.toInt())
            x = nodeX; y = nodeY; elevation = 50f; scaleX = 0.7f; scaleY = 0.7f
        }
        rootLayout.addView(returnIcon)

        val dotsHandler = Handler(Looper.getMainLooper())
        val dotsRunnable = object : Runnable {
            override fun run() {
                createTrailingDots(rootLayout, returnIcon, "#DDDDDD")
                dotsHandler.postDelayed(this, 40)
            }
        }
        dotsHandler.post(dotsRunnable)

        val remainingTime = maxOf(100L, march.endTime - System.currentTimeMillis())
        returnIcon.animate().x(cityX).y(cityY).scaleX(1.0f).scaleY(1.0f)
            .setDuration(remainingTime).setInterpolator(DecelerateInterpolator())
            .setListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    dotsHandler.removeCallbacks(dotsRunnable) 
                    rootLayout.removeView(returnIcon) 
                    
                    march.endTime = System.currentTimeMillis() - 100
                    
                    GameState.processActiveMarches(this@BattlefieldActivity)
                    updateHudUI()
                    renderBattlefield()
                    checkPendingReports()
                }
            }).start()
    }

    private fun startRevengeMarchAnimation(rootLayout: ViewGroup, march: ActiveMarch, cityX: Float, cityY: Float, nodeX: Float, nodeY: Float) {
        if (animatingBackgroundMarches.contains(march.id)) return
        animatingBackgroundMarches.add(march.id)

        val iconSize = SceneCoordinateMapper.px(rootLayout, 250f)
        val enemyImgRes = resources.getIdentifier("ic_legion_enemy_attack", "drawable", packageName)
        
        val revengeIcon = ImageView(this).apply {
            setImageResource(if (enemyImgRes != 0) enemyImgRes else R.drawable.ic_ui_formation)
            layoutParams = ViewGroup.LayoutParams(iconSize.toInt(), iconSize.toInt())
            x = nodeX; y = nodeY; elevation = 50f; scaleX = 0.7f; scaleY = 0.7f
            if (enemyImgRes == 0) setColorFilter(Color.RED) 
        }
        rootLayout.addView(revengeIcon)

        val dotsHandler = Handler(Looper.getMainLooper())
        val dotsRunnable = object : Runnable {
            override fun run() {
                createTrailingDots(rootLayout, revengeIcon, "#8B0000") 
                dotsHandler.postDelayed(this, 40)
            }
        }
        dotsHandler.post(dotsRunnable)

        val remainingTime = maxOf(100L, march.endTime - System.currentTimeMillis())
        revengeIcon.animate().x(cityX).y(cityY).scaleX(1.0f).scaleY(1.0f)
            .setDuration(remainingTime).setInterpolator(AccelerateInterpolator())
            .setListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    dotsHandler.removeCallbacks(dotsRunnable) 
                    rootLayout.removeView(revengeIcon) 
                    triggerHitEffects(cityX, cityY) 
                    showRedFlashOverlay()
                    
                    march.endTime = System.currentTimeMillis() - 100
                    
                    GameState.processActiveMarches(this@BattlefieldActivity)
                    updateHudUI()
                    renderBattlefield()
                    checkPendingReports()
                }
            }).start()
    }

    private fun showRedFlashOverlay() {
        val rootLayout = findViewById<ViewGroup>(android.R.id.content) ?: return
        val flashView = View(this).apply {
            layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            setBackgroundColor(Color.parseColor("#66FF0000")) 
            elevation = 100f
            alpha = 0f
        }
        rootLayout.addView(flashView)
        
        flashView.animate().alpha(1f).setDuration(200).withEndAction {
            flashView.animate().alpha(0f).setDuration(500).withEndAction {
                rootLayout.removeView(flashView)
            }.start()
        }.start()
    }

    private fun createTrailingDots(rootLayout: ViewGroup, referenceView: View, colorHex: String = "#DDDDDD") {
        for (i in 0..1) {
            val dot = View(this).apply {
                val dotSize = SceneCoordinateMapper.px(rootLayout, 30f).toInt().coerceAtLeast(1)
                val jitter = SceneCoordinateMapper.px(rootLayout, 30f)
                layoutParams = ViewGroup.LayoutParams(dotSize, dotSize)
                background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(Color.parseColor(colorHex)) }
                x = referenceView.x + referenceView.width / 2f - dotSize / 2f + Random.nextFloat() * jitter * 2f - jitter
                y = referenceView.y + referenceView.height / 2f - dotSize / 2f + Random.nextFloat() * jitter * 2f - jitter
                elevation = 45f
            }
            rootLayout.addView(dot)
            dot.animate().alpha(0f).scaleX(0.4f).scaleY(0.4f).setDuration(500).withEndAction { rootLayout.removeView(dot) }.start()
        }
    }

    private fun triggerHitEffects(targetX: Float, targetY: Float) {
        SoundManager.playClash()
        val root = findViewById<ViewGroup>(R.id.mapContainer) ?: return
        for (i in 0..120) {
            val drop = View(this).apply {
                val scale = SceneCoordinateMapper.scale(root)
                val size = (Random.nextInt(20, 60) * scale).toInt().coerceAtLeast(1)
                layoutParams = ViewGroup.LayoutParams(size, size)
                background = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(Color.parseColor("#B03A2E")) }
                x = targetX + SceneCoordinateMapper.px(root, 125f); y = targetY + SceneCoordinateMapper.px(root, 125f); elevation = 60f
            }
            root.addView(drop)
            val angle = Math.toRadians(Random.nextDouble(0.0, 360.0))
            val distance = Random.nextDouble(100.0, 500.0) * SceneCoordinateMapper.scale(root)
            val endX = drop.x + (distance * Math.cos(angle)).toFloat()
            val endY = drop.y + (distance * Math.sin(angle)).toFloat()
            
            drop.animate().x(endX).y(endY).alpha(0f).scaleX(0.1f).scaleY(0.1f)
                .setDuration(Random.nextLong(200, 600))
                .setInterpolator(DecelerateInterpolator())
                .withEndAction { root.removeView(drop) }.start()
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
            
            val btnOk = d.findViewById<Button>(R.id.btnMessageOk)
            btnOk?.text = LanguageManager.tr("موافق", "OK")
            btnOk?.setOnClickListener { 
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

    private fun checkRegionClearedUI() {
        if (isRegionClearDialogOpen || !isActivityResumed) return
        val noAttackMarches = GameState.activeMarches.none { it.type == MarchType.ATTACK || it.type == MarchType.REVENGE }
        if (GameState.checkRegionCleared() && noAttackMarches) {
            isRegionClearDialogOpen = true
            val d = GameDialog(this, android.R.style.Theme_Translucent_NoTitleBar)
            d.setContentView(R.layout.dialog_game_message)
            d.setCancelable(false)
            d.findViewById<TextView>(R.id.tvMessageTitle)?.text = LanguageManager.tr("تطهير المقاطعة!", "Region Cleared!")
            d.findViewById<TextView>(R.id.tvMessageBody)?.text = LanguageManager.tr("أيها المهيب، لقد قضيت على جميع الأعداء واستوليت على ثروات المقاطعة رقم ${GameState.currentRegionLevel}!\n\nأصدر أمرك بالتقدم.", "Your Majesty, you have destroyed all enemies and seized the wealth of region ${GameState.currentRegionLevel}!\n\nGive the order to advance.")
            d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_vip_crown)
            val btnAction = d.findViewById<Button>(R.id.btnMessageOk)
            btnAction?.text = LanguageManager.tr("تقدم", "Advance")
            btnAction?.setOnClickListener {
                SoundManager.playClick()
                isRegionClearDialogOpen = false
                d.dismiss()
                GameState.activeMarches.clear()
                GameState.advanceToNextRegion()
                GameState.saveGameData(this)
                initViews() 
                renderBattlefield()
            }
            d.show()
        }
    }

    private fun updateDynamicTimers() {
        val now = System.currentTimeMillis()
        for (i in 0 until 8) {
            val slotId = resources.getIdentifier("nodeSlot$i", "id", packageName)
            val slot = findViewById<FrameLayout>(slotId) ?: continue
            val badge = slot.findViewWithTag<TextView>("badge_$i") ?: continue
            val node = GameState.battlefieldNodes.find { it.id == i } ?: continue

            val activeGathering = GameState.activeMarches.find { it.targetNodeId == node.id && it.status == MarchStatus.GATHERING }
            if (activeGathering != null) {
                val remaining = activeGathering.gatherEndTime - now
                if (remaining > 0) {
                    val s = (remaining / 1000) % 60
                    val m = (remaining / 60000)
                    badge.text = String.format(Locale.US, LanguageManager.tr("جاري الجمع %02d:%02d", "Gathering %02d:%02d"), m, s)
                    badge.setTextColor(Color.parseColor("#F4D03F"))
                } else { badge.text = LanguageManager.tr("مكتمل", "Completed") }
            } else if (node.type != NodeType.ENEMY_CASTLE) {
                if (node.isDefeated) {
                    slot.visibility = View.GONE 
                } else {
                    slot.visibility = View.VISIBLE
                    val prefix = when(node.type) { NodeType.GOLD_MINE -> LanguageManager.tr("ذهب", "Gold"); NodeType.IRON_MINE -> LanguageManager.tr("حديد", "Iron"); else -> LanguageManager.tr("قمح", "Wheat") }
                    badge.text = "$prefix: ${formatResourceNumber(node.resourceAmount)}"
                    badge.setTextColor(Color.WHITE)
                }
            }
        }
    }

    private fun checkAndAnimateBackgroundMarches() {
        if (!isActivityResumed) return
        val activeIds = GameState.activeMarches.map { it.id }.toSet()
        animatingBackgroundMarches.retainAll(activeIds)
        
        val rootLayout = findViewById<ViewGroup>(R.id.mapContainer) ?: return
        val iconSize = SceneCoordinateMapper.px(rootLayout, 250f)
        val cityX = rootLayout.width / 2f - (iconSize / 2f)
        val cityY = rootLayout.height.toFloat() + SceneCoordinateMapper.px(rootLayout, 300f) 
        
        GameState.activeMarches.filter { !animatingBackgroundMarches.contains(it.id) }.forEach { march ->
            val slotId = resources.getIdentifier("nodeSlot${march.targetNodeId}", "id", packageName)
            val slot = findViewById<FrameLayout>(slotId)
            if (slot != null) {
                val nodeX = slot.x + (slot.width / 2f) - (iconSize / 2f)
                val nodeY = slot.y + (slot.height / 2f) - (iconSize / 2f)
                if (march.status == MarchStatus.RETURNING) {
                    startReturnMarchAnimation(rootLayout, march, cityX, cityY, nodeX, nodeY)
                } else if (march.type == MarchType.REVENGE && march.status == MarchStatus.MARCHING) {
                    startRevengeMarchAnimation(rootLayout, march, cityX, cityY, nodeX, nodeY)
                }
            }
        }
    }

    private fun startGameLoop() {
        gameHandler.post(object : Runnable {
            override fun run() {
                if (!isActivityResumed) {
                    gameHandler.postDelayed(this, 1000L)
                    return
                }

                val now = System.currentTimeMillis()

                val needsUpdate = GameState.processActiveMarches(this@BattlefieldActivity)
                checkAndAnimateBackgroundMarches()

                if (needsUpdate) {
                    updateHudUI()
                    renderBattlefield()
                } else {
                    updateDynamicTimers()
                }
                
                if (GameState.pendingBattleReports.isNotEmpty()) {
                    checkPendingReports()
                }
                
                if (GameState.globalNewsQueue.isNotEmpty()) {
                    checkAndPlayGlobalNews()
                }

                checkRegionClearedUI()
                
                gameHandler.postDelayed(this, 1000L)
            }
        })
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
    }

    private fun formatResourceNumber(num: Long): String = when { 
        num >= 1_000_000_000 -> String.format(Locale.US, "%.1fB", num / 1_000_000_000.0)
        num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0)
        num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0)
        else -> num.toString() 
    }
}
