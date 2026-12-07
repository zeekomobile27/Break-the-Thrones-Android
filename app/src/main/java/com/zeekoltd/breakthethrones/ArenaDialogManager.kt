package com.zeekoltd.breakthethrones

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Color
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.text.style.ImageSpan
import android.view.LayoutInflater
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.core.content.ContextCompat
import java.util.Locale

object ArenaDialogManager {

    fun showLeaderboardDialog(activity: Activity) {
        val d = Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_arena_leaderboard)

        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("تصنيف الساحة", "Arena Rank")

        val container = d.findViewById<LinearLayout>(R.id.layoutLeaderboardContainer) ?: return
        container.removeAllViews()

        if (BuildConfig.FIREBASE_ENABLED) {
            d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("ملفات اللاعبين", "Player profiles")
            val note = TextView(activity).apply {
                text = LanguageManager.tr("هذه ملفات عامة فقط، وليست ترتيبًا تنافسيًا. مباريات الساحة هنا محاكاة فردية.", "These are public profiles only, not a competitive ranking. Arena matches here are single-player simulations.")
                setTextColor(Color.LTGRAY); textSize = 13f; setPadding(16, 12, 16, 16)
            }
            container.addView(note)
            val status = TextView(activity).apply {
                text = LanguageManager.tr("جارٍ تحميل الملفات…", "Loading profiles…")
                setTextColor(Color.WHITE); textSize = 14f; setPadding(16, 12, 16, 12)
            }
            container.addView(status)
            val more = Button(activity).apply { text = LanguageManager.tr("تحميل المزيد", "Load more"); visibility = View.GONE }
            container.addView(more)
            var cursor: com.google.firebase.firestore.DocumentSnapshot? = null
            val repository = com.zeekoltd.breakthethrones.data.PlayerDirectoryRepository()
            fun loadPage() {
                more.isEnabled = false
                repository.nextPage(cursor, 20) { result ->
                    if (activity.isFinishing || activity.isDestroyed || !d.isShowing) return@nextPage
                    result.onSuccess { page ->
                        cursor = page.nextCursor
                        status.text = if (page.players.isEmpty() && cursor == null) LanguageManager.tr("لا توجد ملفات عامة بعد.", "There are no public profiles yet.") else ""
                        page.players.forEach { (_, profile) ->
                            val row = LayoutInflater.from(activity).inflate(R.layout.item_arena_player, container, false)
                            row.findViewById<TextView>(R.id.tvPlayerRank).text = "•"
                            row.findViewById<TextView>(R.id.tvPlayerName).text = profile.displayName
                            row.findViewById<TextView>(R.id.tvPlayerScore).apply { text = ""; visibility = View.GONE }
                            row.findViewById<ImageView>(R.id.imgPublicAvatar).setImageResource(when (profile.avatarId) {
                                "king" -> R.drawable.img_avatar_king
                                "knight" -> R.drawable.img_avatar_knight
                                "assassin" -> R.drawable.img_avatar_assassin
                                "emperor" -> R.drawable.img_avatar_emperor
                                else -> R.drawable.img_default_avatar
                            })
                            container.addView(row, container.indexOfChild(more))
                        }
                        more.visibility = if (cursor != null) View.VISIBLE else View.GONE
                        more.isEnabled = true
                    }.onFailure {
                        status.text = LanguageManager.tr("تعذر تحميل الملفات. تحقق من الاتصال ثم أعد المحاولة.", "Could not load profiles. Check the connection and retry.")
                        more.visibility = View.VISIBLE
                        more.isEnabled = true
                    }
                }
            }
            more.setOnClickListener { loadPage() }
            d.findViewById<Button>(R.id.btnClose)?.apply {
                text = LanguageManager.tr("إغلاق", "Close")
                setOnClickListener { d.dismiss() }
            }
            d.show()
            loadPage()
            return
        }

        val inflater = LayoutInflater.from(activity)
        val sortedLeaderboard = GameState.arenaLeaderboard.sortedByDescending { it.score }

        sortedLeaderboard.forEachIndexed { index, player ->
            val view = inflater.inflate(R.layout.item_arena_player, container, false)
            val tvRank = view.findViewById<TextView>(R.id.tvPlayerRank)
            val tvName = view.findViewById<TextView>(R.id.tvPlayerName)
            val tvScore = view.findViewById<TextView>(R.id.tvPlayerScore)

            tvRank.text = "#${index + 1}"
            tvName.text = player.name
            tvScore.text = formatResourceNumber(player.score)

            if (player.isRealPlayer) view.setBackgroundResource(R.drawable.bg_btn_gold_border) 

            when (index) {
                0 -> tvRank.setTextColor(Color.parseColor("#FFD700"))
                1 -> tvRank.setTextColor(Color.parseColor("#C0C0C0"))
                2 -> tvRank.setTextColor(Color.parseColor("#CD7F32"))
                else -> tvRank.setTextColor(Color.parseColor("#BDC3C7"))
            }
            container.addView(view)
        }
        val btnClose = d.findViewById<Button>(R.id.btnClose)
        btnClose?.text = LanguageManager.tr("مغادرة", "Leave")
        btnClose?.setOnClickListener { d.dismiss() }
        d.show()
    }

    fun showArenaRewardsDialog(activity: Activity) {
        val d = Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_arena_rewards)

        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = if (BuildConfig.FIREBASE_ENABLED)
            LanguageManager.tr("جوائز المحاكاة الأسبوعية", "Weekly simulation prizes")
        else LanguageManager.tr("غنائم الموسم الأسبوعي التجريبي", "Demo weekly season rewards")

        val container = d.findViewById<LinearLayout>(R.id.layoutRewardsContainer)
        container?.removeAllViews()

        val rewards = listOf(
            Pair(LanguageManager.tr("الأول 🥇", "1st 🥇"), listOf(
                Triple(R.drawable.ic_resource_gold, "300K", "#F4D03F"),
                Triple(R.drawable.ic_resource_iron, "500K", "#FFFFFF"),
                Triple(R.drawable.ic_resource_wheat, "1M", "#FFFFFF"),
                Triple(R.drawable.ic_item_legend_medal, "5", "#FFD700"),
                Triple(R.drawable.ic_speedup_1h, "3", "#2ECC71")
            )),
            Pair(LanguageManager.tr("الثاني 🥈", "2nd 🥈"), listOf(
                Triple(R.drawable.ic_resource_gold, "150K", "#F4D03F"),
                Triple(R.drawable.ic_resource_iron, "250K", "#FFFFFF"),
                Triple(R.drawable.ic_resource_wheat, "500K", "#FFFFFF"),
                Triple(R.drawable.ic_item_legend_medal, "2", "#FFD700"),
                Triple(R.drawable.ic_speedup_1h, "1", "#2ECC71")
            )),
            Pair(LanguageManager.tr("الثالث 🥉", "3rd 🥉"), listOf(
                Triple(R.drawable.ic_resource_gold, "100K", "#F4D03F"),
                Triple(R.drawable.ic_resource_iron, "165K", "#FFFFFF"),
                Triple(R.drawable.ic_resource_wheat, "333K", "#FFFFFF"),
                Triple(R.drawable.ic_item_legend_medal, "1", "#FFD700"),
                Triple(R.drawable.ic_speedup_1h, "1", "#2ECC71")
            )),
            Pair(LanguageManager.tr("مراكز 4-10", "Rank 4-10"), listOf(
                Triple(R.drawable.ic_resource_gold, "50K", "#F4D03F"),
                Triple(R.drawable.ic_resource_iron, "50K", "#FFFFFF"),
                Triple(R.drawable.ic_resource_wheat, "100K", "#FFFFFF")
            )),
            Pair(LanguageManager.tr("مراكز 11-20", "Rank 11-20"), listOf(
                Triple(R.drawable.ic_resource_gold, "20K", "#F4D03F"),
                Triple(R.drawable.ic_resource_iron, "20K", "#FFFFFF"),
                Triple(R.drawable.ic_resource_wheat, "50K", "#FFFFFF")
            ))
        )

        rewards.forEach { rewardGroup ->
            val itemLayout = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(20, 20, 20, 20)
                setBackgroundResource(R.drawable.bg_inner_frame)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 0, 0, 15) }
            }

            val title = TextView(activity).apply {
                text = rewardGroup.first
                setTextColor(Color.WHITE)
                textSize = 16f
                setTypeface(null, android.graphics.Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 0, 0, 15) }
            }
            itemLayout.addView(title)

            val iconsGrid = android.widget.GridLayout(activity).apply {
                columnCount = 3
                layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT)
            }

            rewardGroup.second.forEach { rewardData ->
                val singleRewardLayout = LinearLayout(activity).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = android.view.Gravity.CENTER_VERTICAL
                    layoutParams = android.widget.GridLayout.LayoutParams().apply { setMargins(0, 0, 25, 10) }
                }

                val img = ImageView(activity).apply { setImageResource(rewardData.first); layoutParams = LinearLayout.LayoutParams(40, 40) }
                val txt = TextView(activity).apply {
                    text = rewardData.second; setTextColor(Color.parseColor(rewardData.third)); textSize = 13f; setTypeface(null, android.graphics.Typeface.BOLD); setPadding(10, 0, 0, 0)
                }

                singleRewardLayout.addView(img); singleRewardLayout.addView(txt); iconsGrid.addView(singleRewardLayout)
            }

            itemLayout.addView(iconsGrid)
            container.addView(itemLayout)
        }
        val btnClose = d.findViewById<Button>(R.id.btnClose)
        btnClose?.text = LanguageManager.tr("إغلاق", "Close")
        btnClose?.setOnClickListener { d.dismiss() }
        d.show()
    }

    // 💡 [مُصلح - الهدف الثالث] تحديث نظام تجهيز الساحة ليكون متطابقاً مع نظام الفئات الخمس (T1-T5)
    fun showPreparationDialog(activity: Activity, onConfirm: (List<TroopData>) -> Unit) {
        val d = Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_arena_prepare)

        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("تجهيز الغزوة", "Prepare Raid")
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

        val btnClose = d.findViewById<Button>(R.id.btnClose)
        btnClose?.text = LanguageManager.tr("إلغاء", "Cancel")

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
        
        btnConfirm?.text = LanguageManager.tr("هجوم", "Attack")

        fun getTotalSelected(): Long = selectedInfantryPerTier.sum() + selectedCavalryPerTier.sum()

        // 💡 تعبئة تلقائية لنصف السعة (للتسهيل على اللاعب)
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

        fun updateFormationPower() {
            var heroAtkBuff = 0.0; var wpAtkBuff = 0.0
            GameState.myHeroes.filter { it.isUnlocked && it.isEquipped && !GameState.isHeroBusy(it.id) }.forEach { heroAtkBuff += it.getCurrentAttackBuff() }
            GameState.arsenal.filter { it.isOwned && it.isEquipped && !GameState.isWeaponBusy(it.id) }.forEach { wpAtkBuff += it.getCurrentAttackBuff() }
            
            var baseAtkPower = 0.0
            for (t in 1..5) {
                val infCount = selectedInfantryPerTier[t - 1]
                val cavCount = selectedCavalryPerTier[t - 1]
                if (infCount > 0) baseAtkPower += infCount * GameState.getTroopStats(TroopType.INFANTRY, t).baseAtk
                if (cavCount > 0) baseAtkPower += cavCount * GameState.getTroopStats(TroopType.CAVALRY, t).baseAtk
            }
            
            val totalAtkBuff = 1.0 + heroAtkBuff + wpAtkBuff
            val totalCombatPower = (baseAtkPower * totalAtkBuff).toLong()
            val totalSelected = getTotalSelected()
            
            tvPower?.text = LanguageManager.tr("قوة الفيلق: ⚔️ 0", "Legion Power: ⚔️ 0").replace("0", formatResourceNumber(totalCombatPower))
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
            
            tvInfMax?.text = LanguageManager.tr("متاح: 0", "Available: 0").replace("0", formatResourceNumber(maxInfForTier))
            seekInf?.max = minOf(maxInfForTier, Int.MAX_VALUE.toLong()).toInt()
            seekInf?.progress = selectedInfantryPerTier[currentTier - 1].toInt()
            tvInfSelected?.text = formatResourceNumber(selectedInfantryPerTier[currentTier - 1])
            
            tvCavMax?.text = LanguageManager.tr("متاح: 0", "Available: 0").replace("0", formatResourceNumber(maxCavForTier))
            seekCav?.max = minOf(maxCavForTier, Int.MAX_VALUE.toLong()).toInt()
            seekCav?.progress = selectedCavalryPerTier[currentTier - 1].toInt()
            tvCavSelected?.text = formatResourceNumber(selectedCavalryPerTier[currentTier - 1])
            
            updateFormationPower()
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
                        if (excess > 0) newInf -= excess
                    }
                    selectedInfantryPerTier[currentTier - 1] = newInf
                    tvInfSelected?.text = formatResourceNumber(newInf)
                    if (newInf != p.toLong()) seekInf.progress = newInf.toInt()
                    updateFormationPower() 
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
                        if (excess > 0) newCav -= excess
                    }
                    selectedCavalryPerTier[currentTier - 1] = newCav
                    tvCavSelected?.text = formatResourceNumber(newCav)
                    if (newCav != p.toLong()) seekCav.progress = newCav.toInt()
                    updateFormationPower() 
                }
            }
            override fun onStartTrackingTouch(s: SeekBar?) {}; override fun onStopTrackingTouch(s: SeekBar?) {}
        })

        val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        val heroSlots = listOf(Triple(d.findViewById<FrameLayout>(R.id.slotHero1), d.findViewById<ImageView>(R.id.imgHero1), d.findViewById<ImageView>(R.id.imgAddHero1)), Triple(d.findViewById<FrameLayout>(R.id.slotHero2), d.findViewById<ImageView>(R.id.imgHero2), d.findViewById<ImageView>(R.id.imgAddHero2)), Triple(d.findViewById<FrameLayout>(R.id.slotHero3), d.findViewById<ImageView>(R.id.imgHero3), d.findViewById<ImageView>(R.id.imgAddHero3)), Triple(d.findViewById<FrameLayout>(R.id.slotHero4), d.findViewById<ImageView>(R.id.imgHero4), d.findViewById<ImageView>(R.id.imgAddHero4)))
        val lockHeroes = listOf(null, d.findViewById<View>(R.id.layoutLockHero2), d.findViewById<View>(R.id.layoutLockHero3), d.findViewById<View>(R.id.layoutLockHero4))
        val weaponSlots = listOf(Triple(d.findViewById<FrameLayout>(R.id.slotWeapon1), d.findViewById<ImageView>(R.id.imgWeapon1), d.findViewById<ImageView>(R.id.imgAddWeapon1)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon2), d.findViewById<ImageView>(R.id.imgWeapon2), d.findViewById<ImageView>(R.id.imgAddWeapon2)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon3), d.findViewById<ImageView>(R.id.imgWeapon3), d.findViewById<ImageView>(R.id.imgAddWeapon3)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon4), d.findViewById<ImageView>(R.id.imgWeapon4), d.findViewById<ImageView>(R.id.imgAddWeapon4)))
        val lockWeapons = listOf(null, d.findViewById<View>(R.id.layoutLockWeapon2), d.findViewById<View>(R.id.layoutLockWeapon3), d.findViewById<View>(R.id.layoutLockWeapon4))
        val unlockLevels = listOf(1, 5, 10, 15)

        fun refreshSlotsUI() {
            updateFormationPower()
            val equippedHeroes = GameState.myHeroes.filter { it.isUnlocked && it.isEquipped && !GameState.isHeroBusy(it.id) }
            val equippedWeapons = GameState.arsenal.filter { it.isOwned && it.isEquipped && !GameState.isWeaponBusy(it.id) }

            for (i in 0..3) {
                val (slot, imgFull, imgAdd) = heroSlots[i]; val lock = lockHeroes[i]; val reqLevel = unlockLevels[i]
                if (castleLevel < reqLevel) {
                    lock?.visibility = View.VISIBLE; imgFull?.visibility = View.GONE; imgAdd?.visibility = View.GONE
                    slot?.setOnClickListener { DialogManager.showGameMessage(activity, LanguageManager.tr("مقفلة", "Locked"), LanguageManager.tr("تحتاج قلعة $reqLevel لفتح الخانة!", "Need Castle $reqLevel!"), R.drawable.ic_settings_gear) }
                } else {
                    lock?.visibility = View.GONE
                    if (i < equippedHeroes.size) {
                        imgFull?.visibility = View.VISIBLE; imgAdd?.visibility = View.GONE
                        val hero = equippedHeroes[i]; imgFull?.setImageResource(HeroPortraits.drawableFor(hero.id)) 
                        slot?.setOnClickListener { SoundManager.playClick(); hero.isEquipped = false; GameState.saveGameData(activity); refreshSlotsUI() }
                    } else {
                        imgFull?.visibility = View.GONE; imgAdd?.visibility = View.VISIBLE
                        slot?.setOnClickListener { SoundManager.playClick(); DialogManager.showHeroSelectorDialog(activity) { selectedHero -> selectedHero.isEquipped = true; GameState.saveGameData(activity); refreshSlotsUI() } }
                    }
                }
            }

            for (i in 0..3) {
                val (slot, imgFull, imgAdd) = weaponSlots[i]; val lock = lockWeapons[i]; val reqLevel = unlockLevels[i]
                if (castleLevel < reqLevel) {
                    lock?.visibility = View.VISIBLE; imgFull?.visibility = View.GONE; imgAdd?.visibility = View.GONE
                    slot?.setOnClickListener { DialogManager.showGameMessage(activity, LanguageManager.tr("مقفلة", "Locked"), LanguageManager.tr("تحتاج قلعة $reqLevel لفتح الخانة!", "Need Castle $reqLevel!"), R.drawable.ic_settings_gear) }
                } else {
                    lock?.visibility = View.GONE
                    if (i < equippedWeapons.size) {
                        imgFull?.visibility = View.VISIBLE; imgAdd?.visibility = View.GONE
                        val weapon = equippedWeapons[i]; imgFull?.setImageResource(weapon.iconResId) 
                        slot?.setOnClickListener { SoundManager.playClick(); weapon.isEquipped = false; GameState.saveGameData(activity); refreshSlotsUI() }
                    } else {
                        imgFull?.visibility = View.GONE; imgAdd?.visibility = View.VISIBLE
                        slot?.setOnClickListener { SoundManager.playClick(); DialogManager.showWeaponSelectorDialog(activity) { selectedWeapon -> selectedWeapon.isEquipped = true; GameState.saveGameData(activity); refreshSlotsUI() } }
                    }
                }
            }
            if(activity is ArenaActivity) activity.refreshArenaUI()
        }

        refreshSlotsUI()
        loadTierUI()
        
        btnConfirm?.setOnClickListener {
            if (getTotalSelected() == 0L) { 
                SoundManager.playClick()
                DialogManager.showGameMessage(activity, LanguageManager.tr("تنبيه", "Warning"), LanguageManager.tr("حدد جنوداً للزحف!", "Select troops to march!"), R.drawable.ic_settings_gear) 
            } else { 
                val marchTroopsToSend = mutableListOf<TroopData>()
                for (t in 1..5) {
                    val sInf = selectedInfantryPerTier[t - 1]
                    if (sInf > 0) {
                        val troop = GameState.playerTroops.find { it.type == TroopType.INFANTRY && it.tier == t }
                        if (troop != null) { troop.count -= sInf; marchTroopsToSend.add(TroopData(TroopType.INFANTRY, t, sInf, 0)) }
                    }
                    val sCav = selectedCavalryPerTier[t - 1]
                    if (sCav > 0) {
                        val troop = GameState.playerTroops.find { it.type == TroopType.CAVALRY && it.tier == t }
                        if (troop != null) { troop.count -= sCav; marchTroopsToSend.add(TroopData(TroopType.CAVALRY, t, sCav, 0)) }
                    }
                }
                GameState.saveGameData(activity)
                d.dismiss()
                onConfirm(marchTroopsToSend) 
            }
        }
        btnClose?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    private fun appendIconWithText(context: Context, builder: SpannableStringBuilder, iconResId: Int, text: String) {
        val start = builder.length
        builder.append("  $text\n") 
        val drawable = ContextCompat.getDrawable(context, iconResId)
        drawable?.let {
            it.setBounds(0, -10, 50, 40)
            val span = ImageSpan(it, ImageSpan.ALIGN_BASELINE)
            builder.setSpan(span, start, start + 1, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
    }

    fun showBattleReportDialog(activity: Activity, damageDealt: Long, earnedScore: Long, deadTroops: Long, woundedTroops: Long) {
        SoundManager.playWindowOpen()
        val d = Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_arena_report)
        d.setCancelable(false) 
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("التقرير العسكري", "Military Report")
        d.findViewById<TextView>(R.id.tvDialogInfo)?.text = LanguageManager.tr("صمدت قلعة الأشباح كعادتها، لكن قواتك حفرت أسماءها في الصخر بدمائها!", "Ghost Castle stood strong, but your troops fought bravely!")
        d.findViewById<TextView>(R.id.tvDamageLabel)?.text = LanguageManager.tr("الضرر المُلْحَق 💥:", "Damage Dealt 💥:")
        d.findViewById<TextView>(R.id.tvScoreLabel)?.text = LanguageManager.tr("نقاط المجد 🏆:", "Glory Points 🏆:")
        d.findViewById<TextView>(R.id.tvDeadLabel)?.text = LanguageManager.tr("الشهداء 💀:", "Casualties 💀:")
        d.findViewById<TextView>(R.id.tvWoundedLabel)?.text = LanguageManager.tr("الجرحى 🩸:", "Wounded 🩸:")
        
        d.findViewById<TextView>(R.id.tvReportDamage)?.text = formatResourceNumber(damageDealt)
        d.findViewById<TextView>(R.id.tvReportScore)?.text = "+${formatResourceNumber(earnedScore)}"
        d.findViewById<TextView>(R.id.tvReportDead)?.text = formatResourceNumber(deadTroops)
        d.findViewById<TextView>(R.id.tvReportWounded)?.text = formatResourceNumber(woundedTroops)
        
        d.findViewById<Button>(R.id.btnCloseReport)?.apply {
            text = LanguageManager.tr("مغادرة", "Leave")
            setOnClickListener { 
                SoundManager.playClick()
                d.dismiss() 
            }
        }
        d.show()
    }

    private fun formatResourceNumber(num: Long): String = when { num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0); num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0); else -> num.toString() }
}
