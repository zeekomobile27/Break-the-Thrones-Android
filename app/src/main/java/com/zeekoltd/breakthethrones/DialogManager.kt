package com.zeekoltd.breakthethrones

import android.app.Activity
import android.app.Dialog
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.text.InputType
import android.widget.Toast
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import androidx.browser.customtabs.CustomTabsIntent
import com.unity3d.mediation.LevelPlayPrivacySettings
import org.json.JSONArray
import java.util.Locale
import kotlin.random.Random

object DialogManager {

    private var adLoadingDialog: Dialog? = null
    private var adLoadingAttemptId: String? = null

    fun showAdLoadingDialog(activity: Activity, attemptId: String, onCancel: () -> Unit) {
        if (activity.isFinishing || activity.isDestroyed) return
        hideAdLoadingDialog()
        SoundManager.playWindowOpen()
        adLoadingAttemptId = attemptId
        adLoadingDialog = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar).apply {
            setContentView(R.layout.dialog_ad_loading)
            setCancelable(false)
            findViewById<TextView>(R.id.tvAdLoadingTitle)?.text = LanguageManager.tr("جاري تحميل الإعلان", "Loading ad")
            findViewById<TextView>(R.id.tvAdLoadingMessage)?.text = LanguageManager.tr("الإعلان قيد التحميل، يرجى الانتظار.", "Your ad is loading. Please wait.")
            findViewById<Button>(R.id.btnCancelAdLoading)?.apply {
                text = LanguageManager.tr("إلغاء", "Cancel")
                setOnClickListener { SoundManager.playClick(); onCancel() }
            }
            setOnDismissListener { findViewById<View>(R.id.pbAdLoading)?.let { it.clearAnimation(); it.visibility = View.GONE } }
            show()
        }
    }

    fun hideAdLoadingDialog(attemptId: String? = null) {
        if (attemptId != null && adLoadingAttemptId != attemptId) return
        val dialog = adLoadingDialog
        adLoadingDialog = null
        adLoadingAttemptId = null
        try {
            dialog?.findViewById<View>(R.id.pbAdLoading)?.let { it.clearAnimation(); it.visibility = View.GONE }
            if (dialog?.isShowing == true) dialog.dismiss()
        } catch (_: Exception) { }
    }

    private fun updateUI(activity: Activity) {
        if (activity is MainActivity) activity.updateHudUI() else if (activity is ArenaActivity) activity.refreshArenaUI()
    }

    fun showGameMessage(context: Context, title: String, message: String, iconResId: Int) {
        SoundManager.playWindowOpen()
        val d = GameDialog(context, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        d.findViewById<TextView>(R.id.tvMessageTitle)?.text = title
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = message
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(iconResId)
        val btnOk = d.findViewById<Button>(R.id.btnMessageOk)
        btnOk?.text = LanguageManager.tr("موافق", "OK")
        btnOk?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    fun showBattleReportDialog(activity: Activity, report: BattleReport) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_battle_report)

        d.findViewById<TextView>(R.id.tvReportMainTitle)?.text = LanguageManager.tr("التقرير 📜", "Report 📜")
        d.findViewById<TextView>(R.id.tvMyTroopsHeader)?.text = LanguageManager.tr("قواتك", "Your Troops")
        d.findViewById<TextView>(R.id.tvEnemyNameHeader)?.text = LanguageManager.tr("العدو", "Enemy")
        d.findViewById<TextView>(R.id.tvMyTroopsDetailsHeader)?.text = LanguageManager.tr("تفاصيل قواتك", "Your Troops Details")
        d.findViewById<TextView>(R.id.tvMyColClass)?.text = LanguageManager.tr("الفئة", "Tier")
        d.findViewById<TextView>(R.id.tvMyColCount)?.text = LanguageManager.tr("العدد", "Count")
        d.findViewById<TextView>(R.id.tvMyColSurvived)?.text = LanguageManager.tr("ناجون", "Survived")
        d.findViewById<TextView>(R.id.tvMyColWounded)?.text = LanguageManager.tr("جرحى", "Wounded")
        d.findViewById<TextView>(R.id.tvMyColDead)?.text = LanguageManager.tr("قتلى", "Dead")
        d.findViewById<TextView>(R.id.tvEnemyTroopsHeader)?.text = LanguageManager.tr("تفاصيل قوات العدو", "Enemy Troops Details")
        d.findViewById<TextView>(R.id.tvEnemyColClass)?.text = LanguageManager.tr("الفئة", "Tier")
        d.findViewById<TextView>(R.id.tvEnemyColCount)?.text = LanguageManager.tr("العدد", "Count")
        d.findViewById<TextView>(R.id.tvEnemyColSurvived)?.text = LanguageManager.tr("ناجون", "Survived")
        d.findViewById<TextView>(R.id.tvEnemyColWounded)?.text = LanguageManager.tr("جرحى", "Wounded")
        d.findViewById<TextView>(R.id.tvEnemyColDead)?.text = LanguageManager.tr("قتلى", "Dead")
        
        val tvResult = d.findViewById<TextView>(R.id.tvReportResult)
        val imgResultIcon = d.findViewById<ImageView>(R.id.imgReportResultIcon)
        val tvRounds = d.findViewById<TextView>(R.id.tvReportRounds)

        if (report.isVictory) {
            tvResult?.text = report.title
            tvResult?.setTextColor(Color.parseColor("#2ECC71"))
            imgResultIcon?.setImageResource(R.drawable.ic_vip_crown)
        } else {
            tvResult?.text = report.title
            tvResult?.setTextColor(Color.parseColor("#E74C3C"))
            imgResultIcon?.setImageResource(R.drawable.ic_speedup_1h) 
        }
        tvRounds?.text = LanguageManager.tr("عدد الجولات: ${report.battleRounds}", "Battle Rounds: ${report.battleRounds}")

        d.findViewById<TextView>(R.id.tvReportLootWheat)?.text = if (report.lootWheat >= 0) "+${formatResourceNumber(report.lootWheat)}" else "${formatResourceNumber(report.lootWheat)}"
        d.findViewById<TextView>(R.id.tvReportLootIron)?.text = if (report.lootIron >= 0) "+${formatResourceNumber(report.lootIron)}" else "${formatResourceNumber(report.lootIron)}"
        d.findViewById<TextView>(R.id.tvReportLootGold)?.text = if (report.lootGold >= 0) "+${formatResourceNumber(report.lootGold)}" else "${formatResourceNumber(report.lootGold)}"
        
        val colorLoot = if (report.lootWheat < 0 || report.lootIron < 0) Color.parseColor("#E74C3C") else Color.parseColor("#2ECC71")
        d.findViewById<TextView>(R.id.tvReportLootWheat)?.setTextColor(colorLoot)
        d.findViewById<TextView>(R.id.tvReportLootIron)?.setTextColor(colorLoot)
        d.findViewById<TextView>(R.id.tvReportLootGold)?.setTextColor(colorLoot)

        d.findViewById<TextView>(R.id.tvMyTotalPower)?.text = LanguageManager.tr("خسائر القوة: ${formatResourceNumber(report.myPowerLost)}", "Power Lost: ${formatResourceNumber(report.myPowerLost)}")
        d.findViewById<TextView>(R.id.tvMyAttack)?.text = LanguageManager.tr("مكافأة الهجوم: +${(report.myAtkBuff * 100).toInt()}%", "Attack Bonus: +${(report.myAtkBuff * 100).toInt()}%")
        d.findViewById<TextView>(R.id.tvMyDefense)?.text = LanguageManager.tr("مكافأة الدفاع: +${(report.myDefBuff * 100).toInt()}%", "Defense Bonus: +${(report.myDefBuff * 100).toInt()}%")
        d.findViewById<TextView>(R.id.tvMyHp)?.text = LanguageManager.tr("مكافأة الصحة: +${(report.myHpBuff * 100).toInt()}%", "HP Bonus: +${(report.myHpBuff * 100).toInt()}%")
        d.findViewById<TextView>(R.id.tvMyDamage)?.text = LanguageManager.tr("الضرر بالعدو: ${formatResourceNumber(report.enemyPowerLost)}", "Damage Dealt: ${formatResourceNumber(report.enemyPowerLost)}")

        d.findViewById<TextView>(R.id.tvEnemyNameHeader)?.text = report.enemyName
        d.findViewById<TextView>(R.id.tvEnemyTotalPower)?.text = LanguageManager.tr("خسائر القوة: ${formatResourceNumber(report.enemyPowerLost)}", "Power Lost: ${formatResourceNumber(report.enemyPowerLost)}")
        d.findViewById<TextView>(R.id.tvEnemyAttack)?.text = LanguageManager.tr("مكافأة الهجوم: +${(report.enemyAtkBuff * 100).toInt()}%", "Attack Bonus: +${(report.enemyAtkBuff * 100).toInt()}%")
        d.findViewById<TextView>(R.id.tvEnemyDefense)?.text = LanguageManager.tr("مكافأة الدفاع: +${(report.enemyDefBuff * 100).toInt()}%", "Defense Bonus: +${(report.enemyDefBuff * 100).toInt()}%")
        d.findViewById<TextView>(R.id.tvEnemyHp)?.text = LanguageManager.tr("مكافأة الصحة: +${(report.enemyHpBuff * 100).toInt()}%", "HP Bonus: +${(report.enemyHpBuff * 100).toInt()}%")
        d.findViewById<TextView>(R.id.tvEnemyDamage)?.text = LanguageManager.tr("الضرر بك: ${formatResourceNumber(report.myPowerLost)}", "Damage Taken: ${formatResourceNumber(report.myPowerLost)}")

        fun buildTroopsTable(containerId: Int, jsonStr: String) {
            val container = d.findViewById<LinearLayout>(containerId)
            container?.removeAllViews()
            
            if (jsonStr.isEmpty() || jsonStr == "[]") {
                val tv = TextView(activity).apply { text = LanguageManager.tr("لا توجد تفاصيل", "No details"); setTextColor(Color.GRAY); textSize = 12f; setPadding(10,10,10,10); gravity = Gravity.CENTER }
                container?.addView(tv)
                return
            }
            
            try {
                val array = JSONArray(jsonStr)
                for (i in 0 until array.length()) {
                    val obj = array.getJSONObject(i)
                    val type = obj.getString("type")
                    val tier = obj.getInt("tier")
                    val sent = obj.getLong("sent")
                    val survived = obj.getLong("survived")
                    val wounded = obj.getLong("wounded")
                    val dead = obj.getLong("dead")
                    
                    val typeName = if (type == "INFANTRY") LanguageManager.tr("مشاة", "Infantry") else LanguageManager.tr("فرسان", "Cavalry")
                    val label = "$typeName T$tier"

                    val row = LinearLayout(activity).apply {
                        orientation = LinearLayout.HORIZONTAL
                        weightSum = 5f
                        setPadding(4, 12, 4, 12)
                        setBackgroundResource(if (i % 2 == 0) android.R.color.transparent else R.color.black) 
                    }
                    
                    val createTv = { text: String, weight: Float, colorStr: String ->
                        TextView(activity).apply {
                            this.text = text
                            this.setTextColor(Color.parseColor(colorStr))
                            this.textSize = 10f
                            this.setTypeface(null, android.graphics.Typeface.BOLD)
                            this.gravity = Gravity.CENTER
                            this.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, weight)
                        }
                    }

                    row.addView(createTv(label, 1.2f, "#F4D03F"))
                    row.addView(createTv(formatResourceNumber(sent), 1.0f, "#FFFFFF"))
                    row.addView(createTv(formatResourceNumber(survived), 0.9f, "#2ECC71"))
                    row.addView(createTv(formatResourceNumber(wounded), 1.0f, "#E67E22"))
                    row.addView(createTv(formatResourceNumber(dead), 0.9f, "#E74C3C"))

                    container?.addView(row)
                }
            } catch (e: Exception) { e.printStackTrace() }
        }

        buildTroopsTable(R.id.layoutMyTroopsContainer, report.atkTroopsJson)
        buildTroopsTable(R.id.layoutEnemyTroopsContainer, report.defTroopsJson)

        val btnClose = d.findViewById<Button>(R.id.btnReportClose)
        btnClose?.text = LanguageManager.tr("مغادرة", "Leave")
        btnClose?.setOnClickListener { 
            SoundManager.playClick()
            d.dismiss() 
        }

        d.show()
    }

    fun showPrivacyPolicyDialog(activity: Activity, onAccepted: () -> Unit) {
        val prefs = activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val isAccepted = prefs.getBoolean("PRIVACY_ACCEPTED", false)
        
        if (isAccepted) {
            onAccepted()
            return
        }

        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_privacy_policy) 
        d.setCancelable(false) 
        
        d.findViewById<TextView>(R.id.tvMessageTitle)?.text = LanguageManager.tr("سياسة الخصوصية", "Privacy Policy")
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = LanguageManager.tr("أهلاً بك في كسر العروش!\nيرجى قراءة والموافقة على سياسة الخصوصية وشروط الاستخدام للمتابعة.", "Welcome to Break the Thrones!\nPlease read and accept our Privacy Policy and Terms of Service to continue.")

        val btnAccept = d.findViewById<Button>(R.id.btnAcceptPolicy)
        val btnRead = d.findViewById<Button>(R.id.btnReadPolicy)
        
        btnAccept?.text = LanguageManager.tr("موافقة", "ACCEPT")
        btnRead?.text = LanguageManager.tr("السياسة", "POLICY")
        
        btnRead?.setOnClickListener {
            SoundManager.playClick()
            val url = "https://zeekoltd.com/privacy-policy/break-the-thrones/"
            try {
                val builder = CustomTabsIntent.Builder()
                builder.setShowTitle(true)
                val customTabsIntent = builder.build()
                customTabsIntent.launchUrl(activity, Uri.parse(url))
            } catch (e: Exception) {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                activity.startActivity(intent)
            }
        }

        btnAccept?.setOnClickListener {
            SoundManager.playClick()
            prefs.edit().putBoolean("PRIVACY_ACCEPTED", true).apply()
            d.dismiss()
            onAccepted()
        }
        d.show()
    }

    /** Separate ad choice after the app privacy policy. Local play remains available on decline. */
    fun showAdPrivacyChoiceDialog(activity: Activity, isInitial: Boolean, onComplete: (Boolean) -> Unit) {
        if (activity.isFinishing || activity.isDestroyed) return
        val prefs = activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        if (isInitial && prefs.getInt("ADS_PRIVACY_POLICY_VERSION", 0) == RewardedAdsManager.CURRENT_PRIVACY_POLICY_VERSION && prefs.getInt("ADS_PRIVACY_CHOICE", -1) in 0..1) {
            onComplete(prefs.getInt("ADS_PRIVACY_CHOICE", 0) == 1)
            return
        }
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_ad_privacy_choice)
        d.setCancelable(!isInitial)
        d.findViewById<TextView>(R.id.tvAdPrivacyTitle)?.text = LanguageManager.tr("اختيار خصوصية الإعلانات", "Ad privacy choice")
        d.findViewById<TextView>(R.id.tvAdPrivacyText)?.text = LanguageManager.tr(
            "اختيار مستقل عن قبول سياسة الخصوصية. عند السماح، قد تعالج LevelPlay وشبكات الإعلان المتصلة بيانات تقنية ومعرّفات إعلانية لازمة لطلب إعلان مكافأة وعرضه وقياسه. يمكنك الرفض ومتابعة اللعب محليًا، ويمكنك تغيير اختيارك لاحقًا من الإعدادات. لا نطلب هذا الاختيار لتسجيل الدخول أو للحفظ المحلي. تطبق الشبكات وإشارات الموافقة بحسب إعدادها والمنطقة ومتطلبات النظام.",
            "This choice is separate from accepting the privacy policy. If allowed, LevelPlay and its connected ad networks may process technical data and advertising identifiers needed to request, show, and measure a rewarded ad. You may decline and continue local play, and change your choice later in Settings. This choice is not needed for sign-in or local saves. Network consent signals are applied according to network setup, region, and applicable requirements."
        )
        d.findViewById<Button>(R.id.btnAdPrivacyAccept)?.apply {
            text = LanguageManager.tr("السماح", "Allow")
            setOnClickListener {
                if (!prefs.edit().putInt("ADS_PRIVACY_CHOICE", 1).putInt("ADS_PRIVACY_POLICY_VERSION", RewardedAdsManager.CURRENT_PRIVACY_POLICY_VERSION).commit()) return@setOnClickListener
                LevelPlayPrivacySettings.setGDPRConsent(true)
                LevelPlayPrivacySettings.setCCPA(true)
                d.dismiss()
                onComplete(true)
            }
        }
        d.findViewById<Button>(R.id.btnAdPrivacyDecline)?.apply {
            text = LanguageManager.tr("رفض الإعلانات", "Decline ads")
            setOnClickListener {
                if (!prefs.edit().putInt("ADS_PRIVACY_CHOICE", 0).putInt("ADS_PRIVACY_POLICY_VERSION", RewardedAdsManager.CURRENT_PRIVACY_POLICY_VERSION).commit()) return@setOnClickListener
                LevelPlayPrivacySettings.setGDPRConsent(false)
                LevelPlayPrivacySettings.setCCPA(true)
                RewardedAdsManager.revokePrivacyConsent()
                d.dismiss()
                onComplete(false)
            }
        }
        d.findViewById<Button>(R.id.btnAdPrivacyCancel)?.apply {
            if (isInitial) visibility = View.GONE else {
                visibility = View.VISIBLE
                text = LanguageManager.tr("إلغاء", "Cancel")
                setOnClickListener { d.dismiss(); onComplete(prefs.getInt("ADS_PRIVACY_CHOICE", -1) == 1) }
            }
        }
        d.setOnCancelListener { onComplete(prefs.getInt("ADS_PRIVACY_CHOICE", -1) == 1) }
        d.show()
    }

    /** First-run account choice; guest mode is also available offline without Firebase. */
    fun showInitialAccountChoice(activity: Activity, onComplete: () -> Unit) {
        if (activity.isFinishing || activity.isDestroyed) return
        val prefs = activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        if (prefs.getBoolean("STARTUP_ACCOUNT_CHOICE_DONE", false) || FirebaseAccountRepository.currentUser(activity) != null) {
            prefs.edit().putBoolean("STARTUP_ACCOUNT_CHOICE_DONE", true).commit()
            onComplete()
            return
        }
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_startup_account)
        d.setCancelable(false)
        d.findViewById<TextView>(R.id.tvStartupAccountTitle)?.text = LanguageManager.tr("مرحبًا بك", "Welcome")
        d.findViewById<TextView>(R.id.tvStartupAccountBody)?.text = LanguageManager.tr("العب كضيف على هذا الجهاز، أو سجّل الدخول لحفظ تقدمك ومتابعة اللعب على أجهزة أخرى.", "Play as a guest on this device, or sign in to save your progress and play on other devices.")
        val guest = d.findViewById<Button>(R.id.btnStartupGuest)
        val google = d.findViewById<Button>(R.id.btnStartupGoogle)
        val email = d.findViewById<Button>(R.id.btnStartupEmail)
        val progress = d.findViewById<ProgressBar>(R.id.pbStartupAccount)
        guest?.text = LanguageManager.tr("تخطي واللعب كضيف", "Skip and play as guest")
        email?.text = LanguageManager.tr("تسجيل الدخول بالبريد الإلكتروني", "Sign in with email")
        google?.text = LanguageManager.tr("تسجيل الدخول بحساب جوجل", "Sign in with Google")
        fun lockUi(locked: Boolean) {
            guest?.isEnabled = !locked; google?.isEnabled = !locked; email?.isEnabled = !locked
            progress?.visibility = if (locked) View.VISIBLE else View.GONE
        }
        fun finishChoice(localOnly: Boolean) {
            prefs.edit().putBoolean("STARTUP_ACCOUNT_CHOICE_DONE", true).putBoolean("GUEST_AUTH_OPT_OUT", localOnly).commit()
            d.dismiss()
            onComplete()
        }
        guest?.setOnClickListener {
            SoundManager.playClick()
            FirebaseAccountRepository.guest(activity) {
                PlayerSaveStorage.activateIdentity(activity, PlayerSaveStorage.localGuestIdentity(activity))
                finishChoice(true)
            }
        }
        google?.setOnClickListener {
            SoundManager.playClick(); lockUi(true)
            val oldIdentity = PlayerSaveStorage.localIdentity(activity)
            GoogleSignInFlow.signIn(activity) { error -> activity.runOnUiThread {
                if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                val user = FirebaseAccountRepository.currentUser(activity)
                if (error == null && FirebaseAccountRepository.canCloudSync(user) && user != null) {
                    PlayerSaveStorage.recordGuestForGoogle(activity, oldIdentity, user.uid)
                    finishChoice(false)
                } else {
                    lockUi(false)
                    if (!AccountMessages.cancelled(error)) showGameMessage(activity, AccountMessages.signInTitle(), AccountMessages.signInError(error), R.drawable.ic_settings_gear)
                }
            } }
        }
        email?.setOnClickListener {
            SoundManager.playClick()
            val oldIdentity = PlayerSaveStorage.localIdentity(activity)
            lockUi(true)
            showStartupEmailDialog(activity) { success ->
                val signed = FirebaseAccountRepository.currentUser(activity)
                if (success && FirebaseAccountRepository.canCloudSync(signed) && signed != null) {
                    PlayerSaveStorage.recordGuestForGoogle(activity, oldIdentity, signed.uid)
                    finishChoice(false)
                } else lockUi(false)
            }
        }
        d.show()
    }

    private fun showStartupEmailDialog(activity: Activity, onResult: (Boolean) -> Unit) {
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_email_account)
        d.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        d.findViewById<TextView>(R.id.tvEmailTitle)?.text = LanguageManager.tr("حساب البريد الإلكتروني", "Email account")
        val address = d.findViewById<EditText>(R.id.etEmailAddress)
        val password = d.findViewById<EditText>(R.id.etEmailPassword)
        val signIn = d.findViewById<Button>(R.id.btnEmailSignIn)
        val create = d.findViewById<Button>(R.id.btnEmailCreate)
        val reset = d.findViewById<Button>(R.id.btnEmailReset)
        val cancel = d.findViewById<Button>(R.id.btnEmailCancel)
        address?.hint = LanguageManager.tr("البريد الإلكتروني", "Email address")
        password?.hint = LanguageManager.tr("كلمة المرور", "Password")
        signIn?.text = LanguageManager.tr("تسجيل الدخول", "Sign in")
        create?.text = LanguageManager.tr("إنشاء حساب", "Create account")
        reset?.text = LanguageManager.tr("استعادة كلمة المرور", "Reset password")
        cancel?.text = LanguageManager.tr("رجوع", "Back")
        var busy = false
        var completed = false
        fun finish(success: Boolean) {
            if (completed) return
            completed = true; d.dismiss(); onResult(success)
        }
        fun lock(locked: Boolean) {
            busy = locked
            listOf(signIn, create, reset, cancel, address, password).forEach { it?.isEnabled = !locked }
            d.setCancelable(!locked)
        }
        fun message(title: String, body: String) = showGameMessage(activity, title, body, R.drawable.ic_settings_gear)
        fun runAuth(resetOnly: Boolean = false, action: ((Exception?) -> Unit) -> Unit) {
            if (busy) return
            val email = address?.text?.toString()?.trim().orEmpty()
            if (!android.util.Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
                message(LanguageManager.tr("البريد الإلكتروني", "Email"), LanguageManager.tr("أدخل بريدًا إلكترونيًا صحيحًا.", "Enter a valid email address.")); return
            }
            lock(true)
            action { error -> activity.runOnUiThread {
                if (activity.isFinishing || activity.isDestroyed || completed) return@runOnUiThread
                lock(false)
                if (error == null && resetOnly) {
                    message(LanguageManager.tr("استعادة كلمة المرور", "Reset password"), LanguageManager.tr("إذا كان البريد مسجلًا، سيصلك رابط لتغيير كلمة المرور.", "If the email is registered, you will receive a password reset link."))
                } else if (error == null) finish(true)
                else message(if (error is FirebaseAccountRepository.EmailVerificationRequired) LanguageManager.tr("تأكيد البريد الإلكتروني", "Verify your email") else AccountMessages.signInTitle(), AccountMessages.signInError(error))
            } }
        }
        cancel?.setOnClickListener { if (!busy) finish(false) }
        d.setOnCancelListener { if (!busy && !completed) { completed = true; onResult(false) } }
        signIn?.setOnClickListener {
            if (password?.text.isNullOrBlank()) message(LanguageManager.tr("كلمة المرور مطلوبة", "Password required"), "")
            else runAuth { FirebaseAccountRepository.emailSignIn(activity, address?.text?.toString().orEmpty(), password?.text?.toString().orEmpty(), it) }
        }
        create?.setOnClickListener {
            if ((password?.text?.length ?: 0) < 6) message(LanguageManager.tr("كلمة المرور قصيرة", "Password too short"), LanguageManager.tr("استخدم 6 أحرف على الأقل.", "Use at least 6 characters."))
            else runAuth { FirebaseAccountRepository.emailCreate(activity, address?.text?.toString().orEmpty(), password?.text?.toString().orEmpty(), it) }
        }
        reset?.setOnClickListener { runAuth(resetOnly = true) { FirebaseAccountRepository.resetPassword(activity, address?.text?.toString().orEmpty(), it) } }
        d.show()
    }

    fun showStarterPackDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        d.setCancelable(false) 

        d.findViewById<TextView>(R.id.tvMessageTitle)?.text = LanguageManager.tr("هدية الإمبراطور", "Emperor Gift")
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = LanguageManager.tr(
            "أيها المهيب، استلم إمدادات بناء إمبراطوريتك الأولى لتسريع نهضتك!\n\nالمكافأة:\n+ 500K قمح\n+ 500K حديد\n+ 250K ذهب",
            "Your Majesty, claim your imperial supplies to accelerate your empire's rise!\n\nReward:\n+ 500K Wheat\n+ 500K Iron\n+ 250K Gold"
        )
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_menu_store)
        
        val btnClaim = d.findViewById<Button>(R.id.btnMessageOk)
        btnClaim?.text = LanguageManager.tr("فتح", "Open")
        
        btnClaim?.setOnClickListener {
            SoundManager.playClick()
            GameState.totalGold += 250000
            GameState.totalIron += 500000
            GameState.totalWheat += 500000
            GameState.isStarterPackClaimed = true
            
            GameState.saveGameData(activity)
            updateUI(activity)
            d.dismiss()
            
            showGameMessage(activity, LanguageManager.tr("بداية أسطورية!", "Legendary Start!"), LanguageManager.tr("تم إيداع الموارد في خزائن الإمبراطورية بنجاح!", "Resources deposited into vaults!"), R.drawable.ic_resource_gold)
        }
        d.show()
    }

    private fun showAdConfirmDialog(context: Context, onConfirm: () -> Unit) {
        val d = GameDialog(context, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_ad_confirm)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("مكافأة الإعلانات", "Ad Reward")
        d.findViewById<TextView>(R.id.tvAdMessage)?.text = LanguageManager.tr("هل ترغب بمشاهدة إعلان قصير\nللحصول على هذه المكافأة فوراً؟", "Watch a short ad to get this reward instantly?")
        
        val btnConfirm = d.findViewById<Button>(R.id.btnConfirmAd)
        val btnCancel = d.findViewById<Button>(R.id.btnCancelAd)
        
        btnConfirm?.text = LanguageManager.tr("مشاهدة", "Watch")
        btnCancel?.text = LanguageManager.tr("إلغاء", "Cancel")

        btnConfirm?.setOnClickListener { SoundManager.playClick(); d.dismiss(); onConfirm() }
        btnCancel?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    fun showLevelUpDialog(activity: Activity, newLevel: Int) {
        SoundManager.playWindowOpen() 
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_level_up); d.setCancelable(false) 
        d.findViewById<TextView>(R.id.tvLevelUpMessage)?.text = LanguageManager.tr("مستوى $newLevel", "Level $newLevel")
        val goldReward = (newLevel * 5000L); val ironReward = (newLevel * 2000L); val wheatReward = (newLevel * 3000L)
        val medalReward = if (newLevel % 2 == 0) 1 else 0 

        d.findViewById<TextView>(R.id.tvRewardGold)?.text = "+${formatResourceNumber(goldReward)}"
        d.findViewById<TextView>(R.id.tvRewardIron)?.text = "+${formatResourceNumber(ironReward)}"
        d.findViewById<TextView>(R.id.tvRewardWheat)?.text = "+${formatResourceNumber(wheatReward)}"
        
        val tvMedal = d.findViewById<TextView>(R.id.tvRewardMedals)
        val imgMedal = d.findViewById<ImageView>(R.id.imgRewardMedal) 

        if (medalReward > 0) { 
            tvMedal?.text = LanguageManager.tr("+$medalReward دعوة ملكية", "+$medalReward Royal Summon")
            imgMedal?.setImageResource(R.drawable.ic_item_legend_medal)
            tvMedal?.visibility = View.VISIBLE
            imgMedal?.visibility = View.VISIBLE 
        } else { 
            tvMedal?.visibility = View.GONE
            imgMedal?.visibility = View.GONE 
        }

        val btnCollect = d.findViewById<Button>(R.id.btnCollectLevelReward)
        btnCollect?.text = LanguageManager.tr("استلام", "Claim")
        btnCollect?.setOnClickListener {
            SoundManager.playClick()
            GameState.totalGold += goldReward; GameState.totalIron += ironReward; GameState.totalWheat += wheatReward; GameState.summonMedals += medalReward
            GameState.saveGameData(activity); updateUI(activity); d.dismiss()
            showGameMessage(activity, LanguageManager.tr("غنائم ملكية", "Royal Spoils"), LanguageManager.tr("تمت إضافة المكافآت لخزانتك بنجاح!", "Rewards added to treasury!"), R.drawable.ic_resource_gold)
        }
        d.show()
    }

    fun showPlayerProfileDialog(activity: Activity, onPickImage: () -> Unit, onChangeName: () -> Unit) {
        if (activity.isFinishing || activity.isDestroyed) return
        try { openPlayerProfileDialog(activity, onPickImage, onChangeName) }
        catch (error: Exception) {
            android.util.Log.e("BTTAccount", "Could not open player profile", error)
            android.widget.Toast.makeText(activity, LanguageManager.tr("تعذر فتح الملف الشخصي. حاول مرة أخرى.", "Couldn't open your profile. Try again."), android.widget.Toast.LENGTH_SHORT).show()
        }
    }

    private fun openPlayerProfileDialog(activity: Activity, onPickImage: () -> Unit, onChangeName: () -> Unit) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_player_profile)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("معلومات القائد", "Commander Info")
        d.findViewById<Button>(R.id.btnChangePic)?.text = LanguageManager.tr("تغيير الصورة", "Change Avatar")
        d.findViewById<TextView>(R.id.tvProfilePowerLabel)?.text = LanguageManager.tr("القوة الإجمالية:", "Total Power:")
        d.findViewById<TextView>(R.id.tvProfileBuildingPowerLabel)?.text = LanguageManager.tr("قوة المباني:", "Building Power:")
        d.findViewById<TextView>(R.id.tvProfileTroopsPowerLabel)?.text = LanguageManager.tr("قوة الجيش:", "Troops Power:")
        d.findViewById<TextView>(R.id.tvProfileHeroesPowerLabel)?.text = LanguageManager.tr("قوة الأبطال:", "Heroes Power:")
        d.findViewById<TextView>(R.id.tvProfileWeaponsPowerLabel)?.text = LanguageManager.tr("قوة الأسلحة:", "Weapons Power:")
        
        try {
            d.findViewById<TextView>(R.id.tvProfileName)?.text = GameState.playerName
            d.findViewById<TextView>(R.id.tvProfileLevel)?.text = LanguageManager.tr("مستوى القائد: ${GameState.playerLevel}", "Commander Lv: ${GameState.playerLevel}")
            d.findViewById<TextView>(R.id.tvProfilePower)?.text = formatResourceNumber(GameState.playerPower)
            d.findViewById<TextView>(R.id.tvProfileBuildingPower)?.text = formatResourceNumber(GameState.totalBuildingsPower)
            d.findViewById<TextView>(R.id.tvProfileTroopsPower)?.text = formatResourceNumber(GameState.totalTroopsPower)
            d.findViewById<TextView>(R.id.tvProfileHeroesPower)?.text = formatResourceNumber(GameState.totalHeroesPower)
            d.findViewById<TextView>(R.id.tvProfileWeaponsPower)?.text = formatResourceNumber(GameState.totalWeaponsPower)

            val maxExp = GameState.playerLevel * 1000; val expPercent = ((GameState.playerExp.toFloat() / maxExp.toFloat()) * 100).toInt()
            d.findViewById<ProgressBar>(R.id.pbProfileEXP)?.progress = expPercent; d.findViewById<TextView>(R.id.tvProfileEXP)?.text = "${GameState.playerExp}/$maxExp"
            
            val imgProfileAvatar = d.findViewById<ImageView>(R.id.imgProfileAvatar)
            if (GameState.selectedAvatarUri != null) imgProfileAvatar?.setImageURI(Uri.parse(GameState.selectedAvatarUri))
            
            d.findViewById<Button>(R.id.btnChangePic)?.setOnClickListener { SoundManager.playClick(); onPickImage(); d.dismiss() }
            
            d.findViewById<ImageView>(R.id.btnChangeName)?.setOnClickListener { SoundManager.playClick(); onChangeName(); d.dismiss() }
        } catch (e: Exception) { e.printStackTrace() }
        
        val btnClose = d.findViewById<Button>(R.id.btnClose)
        btnClose?.text = LanguageManager.tr("إغلاق", "Close")
        btnClose?.setOnClickListener { SoundManager.playClick(); d.dismiss() }

        d.setOnDismissListener {
            if (GameState.tutorialStep == 9 && activity is MainActivity) {
                GameState.tutorialStep = 10; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
    }

    fun showVipDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_vip)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("الامتيازات الملكية (VIP)", "Royal Privileges (VIP)")
        d.findViewById<TextView>(R.id.tvVipFeaturesTitle)?.text = LanguageManager.tr("✨ مميزات التفعيل:", "✨ Activation Features:")
        d.findViewById<TextView>(R.id.tvVipFeature1)?.text = LanguageManager.tr("1. تسريع الجمع بنسبة 25%", "1. Gathering speed +25%")
        d.findViewById<TextView>(R.id.tvVipFeature2)?.text = LanguageManager.tr("2. خصم 20% من وقت البناء والتدريب", "2. Building & Training time -20%")
        d.findViewById<TextView>(R.id.tvVipFeature3)?.text = LanguageManager.tr("3. تفعيل رفع الصورة الخاصة من المعرض", "3. Upload custom avatar from gallery")
        d.findViewById<TextView>(R.id.tvVip8hTitle)?.text = LanguageManager.tr("VIP 8 ساعات", "VIP 8 Hours")
        d.findViewById<TextView>(R.id.tvVip24hTitle)?.text = LanguageManager.tr("VIP 24 ساعة", "VIP 24 Hours")
        d.findViewById<TextView>(R.id.tvVip7dTitle)?.text = LanguageManager.tr("VIP 7 أيام", "VIP 7 Days")
        
        val tvStatus = d.findViewById<TextView>(R.id.tvVipStatusDialog)

        fun refreshVipUI() {
            if (GameState.isVipActive()) { 
                tvStatus?.text = LanguageManager.tr("حالة الـ VIP: مفعّل \uD83C\uDF1F", "VIP Status: Active \uD83C\uDF1F")
                tvStatus?.setTextColor(Color.parseColor("#2ECC71")) 
            } else { 
                tvStatus?.text = LanguageManager.tr("حالة الـ VIP: غير مفعل", "VIP Status: Inactive")
                tvStatus?.setTextColor(Color.parseColor("#FF5252")) 
            }
            d.findViewById<TextView>(R.id.tvCountVip8h)?.text = LanguageManager.tr("المملوك: ${GameState.countVip8h}", "Owned: ${GameState.countVip8h}")
            d.findViewById<TextView>(R.id.tvCountVip24h)?.text = LanguageManager.tr("المملوك: ${GameState.countVip24h}", "Owned: ${GameState.countVip24h}")
            d.findViewById<TextView>(R.id.tvCountVip7d)?.text = LanguageManager.tr("المملوك: ${GameState.countVip7d}", "Owned: ${GameState.countVip7d}")

            val btn8h = d.findViewById<Button>(R.id.btnUseVip8h)
            if (GameState.countVip8h > 0) { 
                btn8h?.text = LanguageManager.tr("تفعيل", "Activate")
                btn8h?.setTextColor(Color.WHITE) 
            } else { 
                btn8h?.text = LanguageManager.tr("شراء 200K", "Buy 200K")
                btn8h?.setTextColor(Color.parseColor("#F4D03F")) 
            }
            
            val btn24h = d.findViewById<Button>(R.id.btnUseVip24h)
            if (GameState.countVip24h > 0) { 
                btn24h?.text = LanguageManager.tr("تفعيل", "Activate")
                btn24h?.setTextColor(Color.WHITE) 
            } else { 
                btn24h?.text = LanguageManager.tr("شراء 500K", "Buy 500K")
                btn24h?.setTextColor(Color.parseColor("#F4D03F")) 
            }
            
            val btn7d = d.findViewById<Button>(R.id.btnUseVip7d)
            if (GameState.countVip7d > 0) { 
                btn7d?.text = LanguageManager.tr("تفعيل", "Activate")
                btn7d?.setTextColor(Color.WHITE) 
            } else { 
                btn7d?.text = LanguageManager.tr("شراء 3M ذهب", "Buy 3M Gold")
                btn7d?.setTextColor(Color.parseColor("#F4D03F")) 
            }
        }

        fun addVipTime(millis: Long) {
            val now = System.currentTimeMillis()
            if (GameState.vipEndTime < now) GameState.vipEndTime = now + millis else GameState.vipEndTime += millis
            GameState.saveGameData(activity); refreshVipUI()
            if (activity is MainActivity) activity.updateVipUI(System.currentTimeMillis())
            showGameMessage(activity, LanguageManager.tr("تفعيل ناجح", "Activated"), LanguageManager.tr("تم تفعيل الامتيازات الملكية بنجاح!", "Royal privileges activated successfully!"), R.drawable.ic_vip_crown)
        }

        refreshVipUI()
        d.findViewById<Button>(R.id.btnUseVip8h)?.setOnClickListener { SoundManager.playClick(); if (GameState.countVip8h > 0) { GameState.countVip8h--; addVipTime(28800000L) } else if (GameState.totalGold >= 200000) { GameState.totalGold -= 200000; updateUI(activity); addVipTime(28800000L) } else showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("رصيد الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnUseVip24h)?.setOnClickListener { SoundManager.playClick(); if (GameState.countVip24h > 0) { GameState.countVip24h--; addVipTime(86400000L) } else if (GameState.totalGold >= 500000) { GameState.totalGold -= 500000; updateUI(activity); addVipTime(86400000L) } else showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("رصيد الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnUseVip7d)?.setOnClickListener { SoundManager.playClick(); if (GameState.countVip7d > 0) { GameState.countVip7d--; addVipTime(604800000L) } else if (GameState.totalGold >= 3000000) { GameState.totalGold -= 3000000; updateUI(activity); addVipTime(604800000L) } else showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("رصيد الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("مغادرة", "Leave")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        d.show()
    }

    fun showBagDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_bag)

        val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("حقيبة القائد", "Commander Bag")
        d.findViewById<TextView>(R.id.tvBagResBoxTitle)?.text = LanguageManager.tr("صندوق موارد", "Resource Box")
        d.findViewById<Button>(R.id.btnUseBagResBox)?.text = LanguageManager.tr("فتح", "Open")
        d.findViewById<TextView>(R.id.tvBagGoldBoxTitle)?.text = LanguageManager.tr("صندوق ذهب", "Gold Box")
        d.findViewById<Button>(R.id.btnUseBagGoldBox)?.text = LanguageManager.tr("فتح", "Open")
        d.findViewById<TextView>(R.id.tvBagSpeedup5mTitle)?.text = LanguageManager.tr("تسريع (5 دقائق)", "Speedup (5m)")
        d.findViewById<Button>(R.id.btnUseBagSpeedup5m)?.text = LanguageManager.tr("استخدام", "Use")
        d.findViewById<TextView>(R.id.tvBagSpeedup15mTitle)?.text = LanguageManager.tr("تسريع (15 دقيقة)", "Speedup (15m)")
        d.findViewById<Button>(R.id.btnUseBagSpeedup15m)?.text = LanguageManager.tr("استخدام", "Use")
        d.findViewById<TextView>(R.id.tvBagSpeedup30mTitle)?.text = LanguageManager.tr("تسريع (30 دقيقة)", "Speedup (30m)")
        d.findViewById<Button>(R.id.btnUseBagSpeedup30m)?.text = LanguageManager.tr("استخدام", "Use")
        d.findViewById<TextView>(R.id.tvBagSpeedup1hTitle)?.text = LanguageManager.tr("تسريع (ساعة)", "Speedup (1h)")
        d.findViewById<Button>(R.id.btnUseBagSpeedup1h)?.text = LanguageManager.tr("استخدام", "Use")
        d.findViewById<TextView>(R.id.tvBagSpeedup2hTitle)?.text = LanguageManager.tr("تسريع (ساعتين)", "Speedup (2h)")
        d.findViewById<Button>(R.id.btnUseBagSpeedup2h)?.text = LanguageManager.tr("استخدام", "Use")
        d.findViewById<TextView>(R.id.tvBagSpeedup8hTitle)?.text = LanguageManager.tr("تسريع (8 ساعات)", "Speedup (8h)")
        d.findViewById<Button>(R.id.btnUseBagSpeedup8h)?.text = LanguageManager.tr("استخدام", "Use")

        fun refreshBagUI() {
            d.findViewById<TextView>(R.id.tvBagSpeedup5m)?.text = LanguageManager.tr("الكمية: ${GameState.countSpeedup5m}", "Amount: ${GameState.countSpeedup5m}")
            d.findViewById<TextView>(R.id.tvBagSpeedup15m)?.text = LanguageManager.tr("الكمية: ${GameState.countSpeedup15m}", "Amount: ${GameState.countSpeedup15m}")
            d.findViewById<TextView>(R.id.tvBagSpeedup30m)?.text = LanguageManager.tr("الكمية: ${GameState.countSpeedup30m}", "Amount: ${GameState.countSpeedup30m}")
            d.findViewById<TextView>(R.id.tvBagSpeedup1h)?.text = LanguageManager.tr("الكمية: ${GameState.countSpeedup1Hour}", "Amount: ${GameState.countSpeedup1Hour}")
            d.findViewById<TextView>(R.id.tvBagSpeedup2h)?.text = LanguageManager.tr("الكمية: ${GameState.countSpeedup2h}", "Amount: ${GameState.countSpeedup2h}")
            d.findViewById<TextView>(R.id.tvBagSpeedup8h)?.text = LanguageManager.tr("الكمية: ${GameState.countSpeedup8Hour}", "Amount: ${GameState.countSpeedup8Hour}")
            d.findViewById<TextView>(R.id.tvBagResBox)?.text = LanguageManager.tr("الكمية: ${GameState.countResourceBox}", "Amount: ${GameState.countResourceBox}")
            d.findViewById<TextView>(R.id.tvBagGoldBox)?.text = LanguageManager.tr("الكمية: ${GameState.countGoldBox}", "Amount: ${GameState.countGoldBox}")
        }
        refreshBagUI()

        val speedupMsg = LanguageManager.tr("استخدم التسريع من المبنى أو السلاح أو دار الشفاء مباشرة!", "Use speedup from the building, weapon, or hospital directly!")
        d.findViewById<Button>(R.id.btnUseBagSpeedup5m)?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("ملاحظة", "Note"), speedupMsg, R.drawable.ic_speedup_5m) }
        d.findViewById<Button>(R.id.btnUseBagSpeedup15m)?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("ملاحظة", "Note"), speedupMsg, R.drawable.ic_speedup_15m) }
        d.findViewById<Button>(R.id.btnUseBagSpeedup30m)?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("ملاحظة", "Note"), speedupMsg, R.drawable.ic_speedup_30m) }
        d.findViewById<Button>(R.id.btnUseBagSpeedup1h)?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("ملاحظة", "Note"), speedupMsg, R.drawable.ic_speedup_1h) }
        d.findViewById<Button>(R.id.btnUseBagSpeedup2h)?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("ملاحظة", "Note"), speedupMsg, R.drawable.ic_speedup_2h) }
        d.findViewById<Button>(R.id.btnUseBagSpeedup8h)?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("ملاحظة", "Note"), speedupMsg, R.drawable.ic_speedup_8h) }

        d.findViewById<Button>(R.id.btnUseBagResBox)?.setOnClickListener {
            SoundManager.playClick()
            if (GameState.countResourceBox > 0) {
                GameState.countResourceBox--
                val resAmount = (2500.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 3.2 else 2.5) * 0.15).toLong() 
                GameState.totalWheat += resAmount; GameState.totalIron += resAmount
                if(Random.nextInt(100) == 0) { 
                    GameState.countVip8h++
                    showGameMessage(activity, LanguageManager.tr("صندوق أسطوري!", "Legendary Chest!"), LanguageManager.tr("حصلت على ${formatResourceNumber(resAmount)} قمح وحديد\nومبروك! وجدت بطاقة VIP 8 ساعات!", "Got ${formatResourceNumber(resAmount)} Wheat & Iron\nCongrats! Found an 8h VIP Card!"), R.drawable.ic_vip_crown) 
                } 
                else { 
                    showGameMessage(activity, LanguageManager.tr("مكافأة", "Reward"), LanguageManager.tr("حصلت على ${formatResourceNumber(resAmount)} قمح و ${formatResourceNumber(resAmount)} حديد!", "Got ${formatResourceNumber(resAmount)} Wheat & Iron!"), R.drawable.ic_resource_wheat) 
                }
                updateUI(activity); GameState.saveGameData(activity); refreshBagUI()
            } else showGameMessage(activity, LanguageManager.tr("فارغ", "Empty"), LanguageManager.tr("لا تملك صناديق موارد!", "No resource chests!"), R.drawable.ic_menu_bag)
        }

        d.findViewById<Button>(R.id.btnUseBagGoldBox)?.setOnClickListener {
            SoundManager.playClick()
            if (GameState.countGoldBox > 0) {
                GameState.countGoldBox--
                val goldAmount = (800.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 2.9 else 2.2) * 0.15).toLong() 
                GameState.totalGold += goldAmount; updateUI(activity); GameState.saveGameData(activity); refreshBagUI()
                showGameMessage(activity, LanguageManager.tr("مكافأة", "Reward"), LanguageManager.tr("حصلت على ${formatResourceNumber(goldAmount)} ذهب!", "Got ${formatResourceNumber(goldAmount)} Gold!"), R.drawable.ic_resource_gold)
            } else showGameMessage(activity, LanguageManager.tr("فارغ", "Empty"), LanguageManager.tr("لا تملك صناديق ذهب!", "No gold chests!"), R.drawable.ic_menu_bag)
        }
        
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }

        d.setOnDismissListener {
            if (GameState.tutorialStep == 21 && activity is MainActivity) {
                GameState.tutorialStep = 22; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
    }

    fun showQuestsDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_quests)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("سجل المهام الإمبراطوري", "Imperial Quests Log")
        d.findViewById<TextView>(R.id.tvQuestsInfo)?.text = LanguageManager.tr("أنجز المهام اليومية لتسريع نهضة مدينتك!", "Complete daily quests to accelerate your city's rise!")
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إغلاق", "Close")
        
        val container = d.findViewById<LinearLayout>(R.id.layoutQuestsContainer); container?.removeAllViews() 
        val inflater = LayoutInflater.from(activity)
        val playerMultiplier = GameState.playerLevel * 2000L
        
        GameState.dailyQuestsList.forEach { quest ->
            val view = inflater.inflate(R.layout.item_quest, container, false)
            val tvTitle = view.findViewById<TextView>(R.id.tvQuestTitle); val pbProgress = view.findViewById<ProgressBar>(R.id.pbQuestProgress)
            val tvProgressText = view.findViewById<TextView>(R.id.tvQuestProgressText); val tvReward = view.findViewById<TextView>(R.id.tvQuestReward); val btnClaim = view.findViewById<Button>(R.id.btnClaimQuest)
            
            tvTitle.text = quest.title
            val dynamicGold = quest.rewardGold + playerMultiplier
            val dynamicWheat = quest.rewardWheat + playerMultiplier
            val dynamicIron = quest.rewardIron + playerMultiplier
            
            var rText = LanguageManager.tr("المكافأة: ${formatResourceNumber(dynamicGold)} ذهب", "Reward: ${formatResourceNumber(dynamicGold)} Gold")
            if (quest.rewardWheat > 0) rText += LanguageManager.tr(" + ${formatResourceNumber(dynamicWheat)} قمح", " + ${formatResourceNumber(dynamicWheat)} Wheat")
            if (quest.rewardIron > 0) rText += LanguageManager.tr(" + ${formatResourceNumber(dynamicIron)} حديد", " + ${formatResourceNumber(dynamicIron)} Iron")
            tvReward.text = rText
            
            pbProgress.max = quest.targetAmount; pbProgress.progress = quest.currentAmount; tvProgressText.text = "${quest.currentAmount} / ${quest.targetAmount}"
            
            if (quest.isCollected) { 
                btnClaim.text = LanguageManager.tr("مستلمة", "Claimed")
                btnClaim.setTextColor(Color.parseColor("#2ECC71"))
                btnClaim.isEnabled = false 
            } else if (quest.isCompleted) {
                btnClaim.text = LanguageManager.tr("استلام", "Claim")
                btnClaim.setTextColor(Color.WHITE)
                btnClaim.setOnClickListener {
                    SoundManager.playClick()
                    GameState.totalGold += dynamicGold; GameState.totalWheat += dynamicWheat; GameState.totalIron += dynamicIron
                    quest.isCollected = true; updateUI(activity); GameState.saveGameData(activity)
                    btnClaim.text = LanguageManager.tr("مستلمة", "Claimed")
                    btnClaim.setTextColor(Color.parseColor("#2ECC71"))
                    btnClaim.isEnabled = false
                    showGameMessage(activity, LanguageManager.tr("مكتملة", "Complete"), LanguageManager.tr("تم استلام المكافأة بنجاح!", "Reward claimed!"), R.drawable.ic_resource_gold)
                }
            } else { 
                btnClaim.text = LanguageManager.tr("مقفلة", "Locked")
                btnClaim.setTextColor(Color.parseColor("#7F8C8D"))
                btnClaim.isEnabled = false 
            }
            container?.addView(view)
        }
        
        d.findViewById<View>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        
        d.setOnDismissListener {
            if (GameState.tutorialStep == 7 && activity is MainActivity) {
                GameState.tutorialStep = 8; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
    }

    fun showWeeklyQuestsDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_quests)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("سجل المهام الإمبراطوري", "Imperial Quests Log")
        d.findViewById<TextView>(R.id.tvQuestsInfo)?.text = LanguageManager.tr("أنجز المهام اليومية لتسريع نهضة مدينتك!", "Complete daily quests to accelerate your city's rise!")
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إغلاق", "Close")
        
        val container = d.findViewById<LinearLayout>(R.id.layoutQuestsContainer); container?.removeAllViews() 
        val inflater = LayoutInflater.from(activity)
        val playerMultiplier = GameState.playerLevel * 5000L 
        
        GameState.weeklyQuestsList.forEach { quest ->
            val view = inflater.inflate(R.layout.item_quest, container, false)
            val tvTitle = view.findViewById<TextView>(R.id.tvQuestTitle); val pbProgress = view.findViewById<ProgressBar>(R.id.pbQuestProgress)
            val tvProgressText = view.findViewById<TextView>(R.id.tvQuestProgressText); val tvReward = view.findViewById<TextView>(R.id.tvQuestReward); val btnClaim = view.findViewById<Button>(R.id.btnClaimQuest)
            
            if (quest.rewardMedals > 0) {
                view.findViewById<ImageView>(R.id.imgQuestIcon)?.setImageResource(R.drawable.ic_item_legend_medal)
            }
            
            tvTitle.text = quest.title
            val dynamicGold = quest.rewardGold + playerMultiplier
            val dynamicWheat = quest.rewardWheat + playerMultiplier
            val dynamicIron = quest.rewardIron + playerMultiplier
            
            var rText = LanguageManager.tr("المكافأة: ${formatResourceNumber(dynamicGold)} ذهب", "Reward: ${formatResourceNumber(dynamicGold)} Gold")
            if (quest.rewardWheat > 0) rText += LanguageManager.tr(" + ${formatResourceNumber(dynamicWheat)} قمح", " + ${formatResourceNumber(dynamicWheat)} Wheat")
            if (quest.rewardIron > 0) rText += LanguageManager.tr(" + ${formatResourceNumber(dynamicIron)} حديد", " + ${formatResourceNumber(dynamicIron)} Iron")
            if (quest.rewardMedals > 0) rText += LanguageManager.tr("\n+ ${quest.rewardMedals} دعوة ملكية", "\n+ ${quest.rewardMedals} Summon")
            tvReward.text = rText
            
            pbProgress.max = quest.targetAmount; pbProgress.progress = quest.currentAmount; tvProgressText.text = "${quest.currentAmount} / ${quest.targetAmount}"
            
            if (quest.isCollected) { 
                btnClaim.text = LanguageManager.tr("مستلمة", "Claimed")
                btnClaim.setTextColor(Color.parseColor("#2ECC71"))
                btnClaim.isEnabled = false 
            } else if (quest.isCompleted) {
                btnClaim.text = LanguageManager.tr("استلام", "Claim")
                btnClaim.setTextColor(Color.WHITE)
                btnClaim.setOnClickListener {
                    SoundManager.playClick()
                    GameState.totalGold += dynamicGold; GameState.totalWheat += dynamicWheat; GameState.totalIron += dynamicIron; GameState.summonMedals += quest.rewardMedals
                    quest.isCollected = true; updateUI(activity); GameState.saveGameData(activity)
                    btnClaim.text = LanguageManager.tr("مستلمة", "Claimed")
                    btnClaim.setTextColor(Color.parseColor("#2ECC71"))
                    btnClaim.isEnabled = false
                    val icon = if (quest.rewardMedals > 0) R.drawable.ic_item_legend_medal else R.drawable.ic_resource_gold
                    showGameMessage(activity, LanguageManager.tr("إنجاز!", "Achievement!"), LanguageManager.tr("تم استلام غنائم المهمة الملحمية!", "Epic quest spoils claimed!"), icon)
                }
            } else { 
                btnClaim.text = LanguageManager.tr("مقفلة", "Locked")
                btnClaim.setTextColor(Color.parseColor("#7F8C8D"))
                btnClaim.isEnabled = false 
            }
            container?.addView(view)
        }
        d.findViewById<View>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    fun showCastleRewardsDialog(activity: Activity, castleLevel: Int) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_castle_rewards)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("مكافآت الإمبراطورية", "Empire Rewards")
        d.findViewById<TextView>(R.id.tvCastleRewardsInfo)?.text = LanguageManager.tr("طوّر قلعتك لتحصل على هذه الغنائم النفيسة!", "Upgrade your castle to get these precious spoils!")
        
        val container = d.findViewById<LinearLayout>(R.id.layoutCastleRewardsContainer); container?.removeAllViews() 
        val inflater = LayoutInflater.from(activity)

        val milestones = listOf(
            Triple(5, LanguageManager.tr("قلعة مستوى 5", "Castle Lv 5"), LanguageManager.tr("مكافأة: صندوق موارد x1 + 10K ذهب", "Reward: Res Box x1 + 10K Gold")), 
            Triple(10, LanguageManager.tr("قلعة مستوى 10", "Castle Lv 10"), LanguageManager.tr("مكافأة: تسريع 8س x1 + صندوق ذهب x1", "Reward: Speedup 8h x1 + Gold Box x1")), 
            Triple(15, LanguageManager.tr("قلعة مستوى 15", "Castle Lv 15"), LanguageManager.tr("مكافأة: VIP 8س x1 + صندوق موارد x2\n+ 20 شظية بطل", "Reward: VIP 8h x1 + Res Box x2\n+ 20 Hero Shards")), 
            Triple(20, LanguageManager.tr("قلعة مستوى 20", "Castle Lv 20"), LanguageManager.tr("مكافأة: 5 دعوات + 2M موارد + 500K ذهب", "Reward: 5 Summons + 2M Res + 500K Gold")),
            Triple(25, LanguageManager.tr("قلعة مستوى 25", "Castle Lv 25"), LanguageManager.tr("مكافأة: 7M موارد + 1M ذهب", "Reward: 7M Res + 1M Gold")),
            Triple(30, LanguageManager.tr("قلعة مستوى 30", "Castle Lv 30"), LanguageManager.tr("مكافأة: 12M موارد + 4M ذهب\n+ 30 شظية بطل", "Reward: 12M Res + 4M Gold\n+ 30 Hero Shards")),
            Triple(35, LanguageManager.tr("قلعة مستوى 35", "Castle Lv 35"), LanguageManager.tr("مكافأة: 20M موارد + 7M ذهب", "Reward: 20M Res + 7M Gold")),
            Triple(40, LanguageManager.tr("قلعة مستوى 40", "Castle Lv 40"), LanguageManager.tr("مكافأة: 30M موارد + 12M ذهب", "Reward: 30M Res + 12M Gold"))
        )

        milestones.forEach { (reqLevel, title, rewardText) ->
            val view = inflater.inflate(R.layout.item_quest, container, false)
            val icon = view.findViewById<ImageView>(R.id.imgQuestIcon); val tvTitle = view.findViewById<TextView>(R.id.tvQuestTitle); val pbProgress = view.findViewById<ProgressBar>(R.id.pbQuestProgress)
            val tvProgressText = view.findViewById<TextView>(R.id.tvQuestProgressText); val tvReward = view.findViewById<TextView>(R.id.tvQuestReward); val btnClaim = view.findViewById<Button>(R.id.btnClaimQuest)
            
            when (reqLevel) { 
                5 -> icon.setImageResource(R.drawable.ic_resource_gold)
                10 -> icon.setImageResource(R.drawable.ic_speedup_8h)
                15 -> icon.setImageResource(R.drawable.ic_vip_crown)
                20 -> icon.setImageResource(R.drawable.ic_item_legend_medal)
                else -> icon.setImageResource(R.drawable.ic_ui_castle_rewards) 
            }
            
            tvTitle.text = title; tvReward.text = rewardText; pbProgress.max = reqLevel; pbProgress.progress = if (castleLevel > reqLevel) reqLevel else castleLevel; tvProgressText.text = "${pbProgress.progress} / $reqLevel"

            if (GameState.claimedCastleRewards.contains(reqLevel)) { 
                btnClaim.text = LanguageManager.tr("مستلمة", "Claimed")
                btnClaim.setTextColor(Color.parseColor("#2ECC71"))
                btnClaim.isEnabled = false 
            } else if (castleLevel >= reqLevel) {
                btnClaim.text = LanguageManager.tr("استلام", "Claim")
                btnClaim.setTextColor(Color.WHITE)
                btnClaim.setOnClickListener {
                    SoundManager.playClick()
                    GameState.claimedCastleRewards.add(reqLevel)
                    when (reqLevel) { 
                        5 -> { GameState.countResourceBox += 1; GameState.totalGold += 10000 }
                        10 -> { GameState.countSpeedup8Hour += 1; GameState.countGoldBox += 1 }
                        15 -> { 
                            GameState.countVip8h += 1; GameState.countResourceBox += 2
                            GameState.myHeroes.find { it.id == 2 }?.let { it.shardsOwned += 20 }
                        }
                        20 -> { GameState.summonMedals += 5; GameState.totalGold += 500000; GameState.totalWheat += 2000000; GameState.totalIron += 2000000 }
                        25 -> { GameState.totalWheat += 7000000; GameState.totalIron += 7000000; GameState.totalGold += 1000000 }
                        30 -> { 
                            GameState.totalWheat += 12000000; GameState.totalIron += 12000000; GameState.totalGold += 4000000 
                            GameState.myHeroes.find { it.id == 4 }?.let { it.shardsOwned += 30 }
                        }
                        35 -> { GameState.totalWheat += 20000000; GameState.totalIron += 20000000; GameState.totalGold += 7000000 }
                        40 -> { GameState.totalWheat += 30000000; GameState.totalIron += 30000000; GameState.totalGold += 12000000 }
                    }
                    updateUI(activity); GameState.saveGameData(activity)
                    btnClaim.text = LanguageManager.tr("مستلمة", "Claimed")
                    btnClaim.setTextColor(Color.parseColor("#2ECC71"))
                    btnClaim.isEnabled = false
                    showGameMessage(activity, LanguageManager.tr("غنائم القلعة", "Castle Spoils"), LanguageManager.tr("تم استلام المكافآت الأسطورية بنجاح!", "Legendary rewards claimed successfully!"), R.drawable.ic_ui_castle_rewards)
                }
            } else { 
                btnClaim.text = LanguageManager.tr("مقفلة", "Locked")
                btnClaim.setTextColor(Color.parseColor("#7F8C8D"))
                btnClaim.isEnabled = false 
            }
            container?.addView(view)
        }
        
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق السجل", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }

        d.setOnDismissListener {
            if (GameState.tutorialStep == 11 && activity is MainActivity) {
                GameState.tutorialStep = 12; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
    }

    fun showHeroesDialog(activity: Activity) {
        if (activity.isFinishing || activity.isDestroyed) return
        val heroes = GameState.myHeroes.toList()
        if (heroes.isEmpty()) return
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_heroes)
        val safe = d.findViewById<FrameLayout>(R.id.heroSafeContent) ?: return
        val ctx = safe.context
        val ar = LanguageManager.currentLang != "en"
        safe.layoutDirection = if (ar) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        fun tr(a: String, e: String) = LanguageManager.tr(a, e)
        fun dp(value: Int): Int = (value * ctx.resources.displayMetrics.density + 0.5f).toInt()
        fun textView(id: Int) = requireNotNull(d.findViewById<TextView>(id))
        fun color(hex: String) = Color.parseColor(hex)
        val gold = color("#FFD780")
        val muted = color("#DDCBB1")
        val green = color("#86DBA5")
        val handler = Handler(Looper.getMainLooper())
        val roster = requireNotNull(d.findViewById<LinearLayout>(R.id.heroRoster))
        val rosterScroll = requireNotNull(d.findViewById<android.widget.HorizontalScrollView>(R.id.heroRosterScroll))
        val skillRows = requireNotNull(d.findViewById<LinearLayout>(R.id.heroSkillRows))
        val shardImage = requireNotNull(d.findViewById<ImageView>(R.id.imgHeroShard))
        d.findViewById<LinearLayout>(R.id.heroRightPane)?.layoutDirection = if (ar) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR
        val faces = intArrayOf(R.drawable.hall_face_1, R.drawable.hall_face_2, R.drawable.hall_face_3, R.drawable.hall_face_4,
            R.drawable.hall_face_5, R.drawable.hall_face_6, R.drawable.hall_face_7, R.drawable.hall_face_8)
        fun face(h: Hero) = faces.getOrNull(h.id - 1) ?: h.iconResId
        val detailScroll = requireNotNull(d.findViewById<android.widget.ScrollView>(R.id.heroDetailsScroll))
        val overlay = requireNotNull(d.findViewById<View>(R.id.heroInfoOverlay))
        val mainContent = requireNotNull(d.findViewById<View>(R.id.heroMainContent))
        val overlayPanels = listOf(R.id.heroShowcase, R.id.heroStatsPanel, R.id.heroSkillsPanel, R.id.heroShardsPanel)
        fun closeHeroOverlay() {
            overlay.visibility = View.GONE
            mainContent.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        }
        fun openHeroOverlay(panel: Int, title: String) {
            SoundManager.playClick()
            overlayPanels.forEach { id -> d.findViewById<View>(id)?.visibility = if (id == panel) View.VISIBLE else View.GONE }
            textView(R.id.tvHeroOverlayTitle).text = title
            mainContent.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            overlay.visibility = View.VISIBLE
            detailScroll.scrollTo(0, 0)
            detailScroll.post { detailScroll.scrollTo(0, 0) }
        }
        val sideActions = listOf(
            Triple(R.id.btnHeroStats, R.id.tvHeroStatsSide, tr("الخصائص", "Stats")),
            Triple(R.id.btnHeroSkills, R.id.tvHeroSkillsSide, tr("المهارات", "Skills")),
            Triple(R.id.btnHeroInfo, R.id.tvHeroInfoSide, tr("السيرة", "Bio")),
            Triple(R.id.btnHeroShardInfo, R.id.tvHeroShardSide, tr("الشظايا", "Shards"))
        )
        val sidePanels = listOf(R.id.heroStatsPanel, R.id.heroSkillsPanel, R.id.heroShowcase, R.id.heroShardsPanel)
        sideActions.forEachIndexed { index, (buttonId, labelId, title) ->
            textView(labelId).text = title
            d.findViewById<View>(buttonId)?.apply {
                contentDescription = title
                setOnClickListener { openHeroOverlay(sidePanels[index], title) }
            }
        }
        d.findViewById<Button>(R.id.btnHeroOverlayClose)?.apply {
            text = tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); closeHeroOverlay() }
        }
        d.setOnKeyListener { _, keyCode, event ->
            if (keyCode == android.view.KeyEvent.KEYCODE_BACK && overlay.visibility == View.VISIBLE) {
                if (event.action == android.view.KeyEvent.ACTION_UP) closeHeroOverlay()
                true
            } else false
        }
        val portrait = requireNotNull(d.findViewById<HeroIdleView>(R.id.heroPortrait)).apply { setCloseUp(true) }
        val statsRows = requireNotNull(d.findViewById<LinearLayout>(R.id.heroStatsRows))
        val shardProgress = requireNotNull(d.findViewById<ProgressBar>(R.id.heroShardProgress))
        val upgradeProgress = requireNotNull(d.findViewById<ProgressBar>(R.id.heroUpgradeProgress))
        val action = requireNotNull(d.findViewById<Button>(R.id.btnHeroAction))
        val collection = textView(R.id.tvHeroCollection)
        val selectedName = textView(R.id.tvSelectedHeroName)
        val selectedRarity = textView(R.id.tvSelectedHeroRarity)
        val selectedRole = textView(R.id.tvSelectedHeroRole)
        val selectedLore = textView(R.id.tvSelectedHeroLore)
        val selectedPower = textView(R.id.tvSelectedHeroPower)
        val shardTitle = textView(R.id.tvHeroShardTitle)
        val shardCount = textView(R.id.tvHeroShardCount)
        val shardHint = textView(R.id.tvHeroShardHint)
        val upgradeInfo = textView(R.id.tvHeroUpgradeInfo)
        textView(R.id.tvDialogTitle).text = tr("الأبطال", "Heroes")
        textView(R.id.tvHeroSkillsTitle).text = tr("مهارات البطل", "Hero abilities")
        textView(R.id.tvHeroStatsTitle).text = tr("الخصائص", "Attributes")
        textView(R.id.tvHeroUpgradeTitle).text = tr("تطوير البطل", "Hero development")
        val close = requireNotNull(d.findViewById<Button>(R.id.btnClose))
        close.text = ""
        close.contentDescription = tr("إغلاق", "Close")
        close.setOnClickListener { SoundManager.playClick(); d.dismiss() }

        fun rarityColor(h: Hero) = when (h.rarity) {
            Rarity.COMMON -> color("#B9D2C0")
            Rarity.RARE -> color("#6DBDFF")
            Rarity.LEGENDARY -> color("#D9A3FF")
        }
        fun stars(h: Hero) = when (h.rarity) {
            Rarity.COMMON -> "★★★"
            Rarity.RARE -> "★★★★"
            Rarity.LEGENDARY -> "★★★★★"
        }
        fun rarityName(h: Hero) = when (h.rarity) {
            Rarity.COMMON -> tr("شائع", "Common")
            Rarity.RARE -> tr("نادر", "Rare")
            Rarity.LEGENDARY -> tr("أسطوري", "Legendary")
        }
        fun role(h: Hero): Pair<String, String> = when (h.id) {
            1 -> tr("قائد الطليعة", "Vanguard commander") to tr("رحالة من البيداء يجمع بين الهجوم والدفاع وصمود القوات.", "A wanderer of the dunes who balances attack, defense and troop endurance.")
            2 -> tr("قائد المشاة", "Infantry commander") to tr("حارس القوافل الليلية؛ يتميز بدعم هجوم المشاة.", "A guardian of night caravans, specializing in infantry attack.")
            3 -> tr("قائد الفرسان", "Cavalry commander") to tr("قائد من المرتفعات يدعم هجوم الفرسان وصمود القوات.", "A highland leader who supports cavalry attack and troop endurance.")
            4 -> tr("قائد الرماة", "Archer commander") to tr("رامٍ من سهول الرمال؛ يتميز بدعم الرماة وسرعة القوات.", "An archer of the sandy plains, specializing in archers and troop speed.")
            5 -> tr("قائد متوازن", "Balanced commander") to tr("فارس العاصفة؛ يجمع بين القوة والدفاع والحيوية.", "A knight of the storm, balancing attack, defense and vitality.")
            6 -> tr("خبير الحصار", "Siege specialist") to tr("مخطط من مدن الساحل؛ يدعم هجوم قوات الحصار وحيويتها.", "A strategist from coastal cities who supports siege attack and endurance.")
            7 -> tr("قائدة الجيوش", "Royal commander") to tr("قائدة رايات المملكة؛ تدعم الهجوم والدفاع والحيوية والسرعة.", "Commander of the royal banners, supporting attack, defense, vitality and speed.")
            8 -> tr("حارسة الأسرار", "Keeper of secrets") to tr("حارسة أسرار المجد؛ تمنح القوات خصائص قتالية متوازنة عالية.", "Keeper of the realm's secrets, granting strong balanced troop attributes.")
            else -> tr("بطل المملكة", "Realm hero") to ""
        }
        fun frame(h: Hero, active: Boolean): android.graphics.drawable.GradientDrawable =
            android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(color(if (active) "#503329" else "#362216"), color("#21140D"))).apply {
                cornerRadius = dp(10).toFloat()
                setStroke(dp(if (active) 2 else 1), if (active && h.rarity == Rarity.LEGENDARY) color("#F2A3FF") else if (active) gold else color("#B18A4D"))
            }
        fun label(size: Float, textColor: Int, bold: Boolean = false) = TextView(ctx).apply {
            textSize = size
            setTextColor(textColor)
            gravity = Gravity.CENTER
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        fun put(view: TextView, value: String) { if (view.text.toString() != value) view.text = value }
        fun percentage(value: Double): String = String.format(Locale.US, "%.1f", value * 100).removeSuffix(".0") + "%"
        data class RosterCard(val hero: Hero, val root: LinearLayout, val status: TextView)
        val cards = mutableListOf<RosterCard>()
        var selected = heroes.firstOrNull { it.isUnlocked } ?: heroes.first()
        var renderedId = -1
        var renderedLevel = -1
        var renderedUnlocked = false

        fun showStats(h: Hero) {
            statsRows.removeAllViews()
            skillRows.removeAllViews()
            val next = h.copy(level = h.level + 1)
            data class Stat(val name: String, val current: Double, val future: Double)
            val stats = listOf(
                Stat(tr("هجوم القوات", "Troop attack"), h.getCurrentAttackBuff(), next.getCurrentAttackBuff()),
                Stat(tr("دفاع القوات", "Troop defense"), h.getCurrentDefenseBuff(), next.getCurrentDefenseBuff()),
                Stat(tr("حيوية القوات", "Troop HP"), h.getCurrentHpBuff(), next.getCurrentHpBuff()),
                Stat(tr("سرعة القوات", "Troop speed"), h.getCurrentSpeedBuff(), next.getCurrentSpeedBuff()),
                Stat(tr("هجوم المشاة", "Infantry attack"), h.getCurrentInfAtkBuff(), next.getCurrentInfAtkBuff()),
                Stat(tr("هجوم الفرسان", "Cavalry attack"), h.getCurrentCavAtkBuff(), next.getCurrentCavAtkBuff()),
                Stat(tr("هجوم الرماة", "Archer attack"), h.getCurrentArcAtkBuff(), next.getCurrentArcAtkBuff()),
                Stat(tr("هجوم الحصار", "Siege attack"), h.getCurrentSiegeAtkBuff(), next.getCurrentSiegeAtkBuff())
            )
            fun row(name: String, now: String, future: String, heading: Boolean = false, icon: Int = 0) {
                val line = LinearLayout(ctx).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    setPadding(dp(3), dp(8), dp(3), dp(8))
                    if (heading) setBackgroundColor(color("#553B2A1E"))
                }
                val nameText = label(14f, if (heading) gold else muted, heading).apply { text = name; gravity = Gravity.START or Gravity.CENTER_VERTICAL }
                val curText = label(13f, if (heading) gold else Color.WHITE, heading).apply { text = now }
                val nextText = label(13f, if (heading) gold else green, true).apply { text = future }
                if (icon != 0) line.addView(ImageView(ctx).apply { setImageResource(icon); scaleType = ImageView.ScaleType.FIT_CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(20), dp(20)))
                line.addView(nameText, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1.8f))
                line.addView(curText, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                line.addView(nextText, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                statsRows.addView(line, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
                if (!heading) statsRows.addView(View(ctx).apply { setBackgroundColor(color("#446B5136")) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)))
            }
            row(tr("الخاصية", "Attribute"), tr("الحالي", "Current"), tr("التالي", "Next"), true)
            val statIcons = intArrayOf(R.drawable.hall_stat_1, R.drawable.hall_stat_2, R.drawable.hall_stat_3)
            stats.forEachIndexed { index, stat -> row(stat.name, "+${percentage(stat.current)}", "+${percentage(stat.future)}", icon = statIcons.getOrNull(index) ?: 0) }
            row(tr("القوة", "Power"), formatResourceNumber(h.getCurrentPower()), formatResourceNumber(next.getCurrentPower()))
            // These are previews of existing bonuses, not new or independently upgradeable skills.
            val skillIcons = intArrayOf(R.drawable.hall_skill_4, R.drawable.hall_skill_3, R.drawable.hall_skill_1, R.drawable.hall_skill_2)
            val skillLabels = listOf(tr("الهجوم", "Attack"), tr("الدفاع", "Defense"), tr("الحيوية", "HP"), tr("السرعة", "Speed"))
            val values = listOf(h.getCurrentAttackBuff(), h.getCurrentDefenseBuff(), h.getCurrentHpBuff(), h.getCurrentSpeedBuff())
            for (i in 0..1) {
                val line = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER; setPadding(0, dp(4), 0, dp(3)) }
                for (j in 0..1) {
                    val index = i * 2 + j
                    val tile = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(dp(2), dp(2), dp(2), dp(2)) }
                    tile.addView(ImageView(ctx).apply { setImageResource(skillIcons[index]); scaleType = ImageView.ScaleType.FIT_CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(dp(54), dp(54)))
                    tile.addView(label(14f, muted, true).apply { text = skillLabels[index] })
                    tile.addView(label(14f, gold, true).apply { text = "+${percentage(values[index])}" })
                    line.addView(tile, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                }
                skillRows.addView(line, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            }
        }

        fun refresh() {
            val h = selected
            val now = System.currentTimeMillis()
            put(collection, tr("تم تجنيد ${heroes.count { it.isUnlocked }} من ${heroes.size} أبطال • مرر لاختيار بطل", "${heroes.count { it.isUnlocked }}/${heroes.size} recruited • Swipe to select"))
            cards.forEach { card ->
                val item = card.hero
                val status = when {
                    item.isUpgrading -> tr("قيد التطوير", "Upgrading")
                    item.isUnlocked -> tr("المستوى ${item.level}", "Level ${item.level}")
                    else -> "${item.shardsOwned}/${item.shardsRequired}"
                }
                put(card.status, status)
                card.status.setTextColor(if (item.isUnlocked) green else muted)
                card.root.contentDescription = "${item.name}, ${rarityName(item)}, $status"
            }
            if (renderedId != h.id) {
                portrait.setHero(h.iconResId, h.id)
                put(textView(R.id.tvHeroPortraitName), h.name)
                put(textView(R.id.tvHeroPortraitStars), stars(h))
                shardImage.setImageResource(face(h))
                cards.forEach { card ->
                    card.root.isSelected = card.hero.id == h.id
                    card.root.background = frame(card.hero, card.root.isSelected)
                }
                put(selectedName, h.name)
                val (title, lore) = role(h)
                put(selectedRole, title)
                put(selectedLore, lore)
            }
            put(selectedRarity, "${rarityName(h)} • " + if (h.isUnlocked) tr("المستوى ${h.level}", "Level ${h.level}") else tr("غير مجند", "Not recruited"))
            selectedRarity.setTextColor(rarityColor(h))
            put(selectedPower, if (h.isUnlocked) tr("قوة البطل: ${formatResourceNumber(h.getCurrentPower())}", "Hero power: ${formatResourceNumber(h.getCurrentPower())}") else tr("القوة عند التجنيد: ${formatResourceNumber(h.getCurrentPower())}", "Power after recruitment: ${formatResourceNumber(h.getCurrentPower())}"))
            put(shardTitle, tr("شظايا ${h.name}", "${h.name} shards"))
            if (h.isUnlocked) {
                put(shardCount, tr("الشظايا المتبقية: ${h.shardsOwned}", "Remaining shards: ${h.shardsOwned}"))
                put(shardHint, tr("تم تجنيد البطل • التطوير بالذهب", "Recruited • Upgrade with gold"))
                shardProgress.visibility = View.GONE
            } else {
                put(shardCount, "\u200E${h.shardsOwned} / ${h.shardsRequired}\u200E")
                val needed = (h.shardsRequired - h.shardsOwned).coerceAtLeast(0)
                put(shardHint, if (needed == 0) tr("الشظايا مكتملة، يمكنك التجنيد", "Enough shards to recruit") else tr("متبقي $needed • قاعة الأساطير والمهام", "$needed needed • Hall of Legends and quests"))
                shardProgress.visibility = View.VISIBLE
                shardProgress.max = h.shardsRequired.coerceAtLeast(1)
                shardProgress.progress = h.shardsOwned.coerceIn(0, shardProgress.max)
            }
            d.findViewById<View>(R.id.heroCostRow)?.visibility = if (h.isUnlocked && !h.isUpgrading) View.VISIBLE else View.GONE
            if (!h.isUnlocked) {
                upgradeProgress.visibility = View.GONE
                put(upgradeInfo, tr("اجمع الشظايا الخاصة بالبطل لتجنيده وفتح تطويره.", "Collect this hero's shards to recruit and unlock upgrades."))
                action.isEnabled = true
                action.alpha = 1f
                action.setTextColor(color("#38210D"))
                put(action, tr("تجنيد", "Recruit"))
            } else if (h.isUpgrading) {
                val remaining = (h.upgradeEndTime - now).coerceAtLeast(0L)
                val total = h.totalUpgradeTime.coerceAtLeast(1L)
                upgradeProgress.visibility = View.VISIBLE
                upgradeProgress.progress = (((1.0 - remaining.toDouble() / total) * 1000).toInt()).coerceIn(0, 1000)
                put(upgradeInfo, tr("الترقية إلى المستوى ${h.level + 1}", "Upgrading to level ${h.level + 1}"))
                action.isEnabled = false
                action.alpha = 0.8f
                action.setTextColor(color("#38210D"))
                put(action, formatTimeMillis(remaining))
            } else {
                upgradeProgress.visibility = View.GONE
                val cost = h.getUpgradeCostGold()
                val duration = formatTimeMillis(h.getUpgradeTimeSeconds() * 1000L)
                put(upgradeInfo, tr("المستوى ${h.level} ← ${h.level + 1}", "Level ${h.level} → ${h.level + 1}"))
                put(textView(R.id.tvHeroCostGold), formatResourceNumber(cost))
                put(textView(R.id.tvHeroCostTime), duration)
                textView(R.id.tvHeroCostGold).contentDescription = tr("التكلفة: ${formatResourceNumber(cost)} ذهب", "Cost: ${formatResourceNumber(cost)} gold")
                textView(R.id.tvHeroCostTime).contentDescription = tr("المدة: $duration", "Time: $duration")
                action.isEnabled = true
                action.alpha = 1f
                action.setTextColor(color("#38210D"))
                put(action, tr("ترقية", "Upgrade"))
            }
            if (renderedId != h.id || renderedLevel != h.level || renderedUnlocked != h.isUnlocked) {
                showStats(h)
                renderedId = h.id
                renderedLevel = h.level
                renderedUnlocked = h.isUnlocked
            }
        }

        heroes.forEach { h ->
            val card = LinearLayout(ctx).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                background = frame(h, h.id == selected.id)
                setPadding(dp(5), dp(5), dp(5), dp(5))
                isClickable = true
                isFocusable = true
            }
            card.addView(ImageView(ctx).apply { setImageResource(face(h)); scaleType = ImageView.ScaleType.FIT_CENTER; importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(65)))
            val name = label(10f, Color.WHITE, true).apply { text = h.name; minLines = 2; maxLines = 2 }
            card.addView(name, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            card.addView(label(12f, gold, true).apply { text = stars(h) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            val status = label(10f, muted, true)
            card.addView(status, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
            val params = LinearLayout.LayoutParams(dp(82), ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(4) }
            roster.addView(card, params)
            cards.add(RosterCard(h, card, status))
            card.setOnClickListener {
                if (selected.id != h.id) {
                    SoundManager.playClick()
                    selected = h
                    refresh()
                    detailScroll.scrollTo(0, 0)
                }
            }
        }
        fun choose(offset: Int) {
            val index = heroes.indexOf(selected).coerceAtLeast(0)
            selected = heroes[(index + offset + heroes.size) % heroes.size]
            SoundManager.playClick()
            refresh()
            val card = cards.firstOrNull { it.hero.id == selected.id }?.root
            if (card != null) rosterScroll.post { rosterScroll.smoothScrollTo((card.left - (rosterScroll.width - card.width) / 2).coerceAtLeast(0), 0) }
            detailScroll.scrollTo(0, 0)
        }
        d.findViewById<Button>(R.id.btnHeroPrev)?.apply { contentDescription = tr("البطل السابق", "Previous hero"); setOnClickListener { choose(-1) } }
        d.findViewById<Button>(R.id.btnHeroNext)?.apply { contentDescription = tr("البطل التالي", "Next hero"); setOnClickListener { choose(1) } }
        d.findViewById<Button>(R.id.btnHeroHelp)?.apply {
            contentDescription = tr("مساعدة", "Help")
            setOnClickListener { showGameMessage(activity, tr("الأبطال", "Heroes"), tr("اختر بطلاً من الأعلى أو الأسهم. النجوم توضح الندرة. اجمع شظاياه للتجنيد، ثم طوّره بالذهب. الخصائص تعرض المستوى الحالي والتالي.", "Choose a hero above or using the arrows. Stars indicate rarity. Collect shards to recruit, then upgrade using gold. Attributes show current and next level."), selected.iconResId) }
        }
        d.findViewById<Button>(R.id.btnHeroShards)?.apply {
            contentDescription = tr("الحصول على الشظايا", "Get shards")
            setOnClickListener { SoundManager.playClick(); d.dismiss(); showSummoningTavernDialog(activity) }
        }
        action.setOnClickListener {
            SoundManager.playClick()
            val h = selected
            if (!h.isUnlocked) {
                if (h.shardsOwned >= h.shardsRequired) {
                    h.isUnlocked = true
                    h.shardsOwned -= h.shardsRequired
                    GameState.calculatePower()
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    refresh()
                    showGameMessage(activity, tr("تجنيد", "Recruit"), tr("تم تجنيد ${h.name} بنجاح!", "${h.name} recruited successfully!"), h.iconResId)
                } else {
                    showGameMessage(activity, tr("الشظايا غير مكتملة", "Not enough shards"), tr("اجمع المزيد من الشظايا من قاعة الأساطير أو من المهام!", "Collect more shards from the Hall of Legends or quests!"), h.iconResId)
                }
            } else if (!h.isUpgrading) {
                val cost = h.getUpgradeCostGold()
                if (GameState.totalGold >= cost) {
                    GameState.totalGold -= cost
                    h.isUpgrading = true
                    h.totalUpgradeTime = h.getUpgradeTimeSeconds() * 1000L
                    h.upgradeEndTime = System.currentTimeMillis() + h.totalUpgradeTime
                    GameState.addQuestProgress(QuestType.UPGRADE_HERO, 1)
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    refresh()
                    LocalNotificationManager.scheduleEvent(activity, 4000 + h.id, "hero_upgrade", h.name, delayMillis = h.totalUpgradeTime)
                } else {
                    showGameMessage(activity, tr("عذراً", "Sorry"), tr("تحتاج ${formatResourceNumber(cost)} ذهب للترقية!", "You need ${formatResourceNumber(cost)} gold to upgrade!"), R.drawable.ic_resource_gold)
                }
            }
        }
        fun finishDueUpgrades() {
            val now = System.currentTimeMillis()
            var changed = false
            heroes.forEach { h ->
                if (h.isUnlocked && h.isUpgrading && h.upgradeEndTime <= now) {
                    h.isUpgrading = false
                    h.level++
                    changed = true
                }
            }
            if (changed) {
                GameState.calculatePower()
                updateUI(activity)
                GameState.saveGameData(activity)
            }
        }
        val tick = object : Runnable {
            override fun run() {
                if (!d.isShowing || activity.isFinishing || activity.isDestroyed) return
                finishDueUpgrades()
                refresh()
                handler.postDelayed(this, 1000L)
            }
        }
        d.setOnDismissListener {
            handler.removeCallbacksAndMessages(null)
            if (GameState.tutorialStep == 13 && activity is MainActivity) {
                GameState.tutorialStep = 14
                GameState.saveGameData(activity)
                activity.checkAndRunSpotlightTutorial()
            }
        }
        finishDueUpgrades()
        refresh()
        d.show()
        rosterScroll.post {
            cards.firstOrNull { it.hero.id == selected.id }?.root?.let { card ->
                rosterScroll.scrollTo((card.left - (rosterScroll.width - card.width) / 2).coerceAtLeast(0), 0)
            }
        }
        d.window?.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(color("#24150C")))
        d.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        val windowContent = d.window?.findViewById<View>(android.R.id.content)
        if (windowContent != null) {
            windowContent.setPadding(0, 0, 0, 0)
            val base = intArrayOf(safe.paddingLeft, safe.paddingTop, safe.paddingRight, safe.paddingBottom)
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(windowContent) { _, insets ->
                val reserved = insets.getInsetsIgnoringVisibility(androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout())
                safe.setPadding(base[0] + reserved.left, base[1] + reserved.top, base[2] + reserved.right, base[3] + reserved.bottom)
                insets
            }
            androidx.core.view.ViewCompat.requestApplyInsets(windowContent)
        }
        handler.postDelayed(tick, 1000L)
    }

    fun showCastleMainDialog(activity: Activity, p: MapPlot) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_castle_main)
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = p.name
        d.findViewById<TextView>(R.id.tvDialogInfo)?.text = LanguageManager.tr("أيها المُهيب، القلعة هي رمز هيبتك.\nقوة: ${formatResourceNumber(GameState.playerPower)}", "Your Majesty, the Castle is your symbol.\nPower: ${formatResourceNumber(GameState.playerPower)}")
        
        val btnUpgrade = d.findViewById<Button>(R.id.btnCastleUpgrade)
        btnUpgrade?.apply { 
            text = LanguageManager.tr("تطوير", "Upgrade")
            setOnClickListener { SoundManager.playClick(); d.dismiss(); showUpgradeDialog(activity, p) } 
        }
        d.findViewById<Button>(R.id.btnCastleDecorations)?.apply { 
            text = LanguageManager.tr("الزينة", "Skins")
            setOnClickListener { SoundManager.playClick(); d.dismiss(); showDecorationsDialog(activity) } 
        }
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        
        d.setOnShowListener {
            if (GameState.tutorialStep == 1 && activity is MainActivity && btnUpgrade != null) {
                val root = d.window?.decorView as? ViewGroup
                root?.let { SpotlightView.show(activity, it, btnUpgrade, LanguageManager.tr("اضغط هنا لتطوير القلعة ورفع قوتك!", "Tap here to upgrade the Castle and increase your power!")) { GameState.tutorialStep = 2; GameState.saveGameData(activity) } }
            }
        }
        d.show()
    }

    fun showBarracksMenuDialog(activity: Activity, p: MapPlot) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_castle_main) 
        val isInfantry = p.idCode == "BARRACKS_1"
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = p.name
        d.findViewById<TextView>(R.id.tvDialogInfo)?.text = if (isInfantry) {
            LanguageManager.tr("المشاة هم درع الإمبراطورية الصلب.", "Infantry are the solid shield of the Empire.")
        } else {
            LanguageManager.tr("الفرسان هم القوة الضاربة السريعة.", "Cavalry are the fast strike force.")
        }
        
        d.findViewById<Button>(R.id.btnCastleUpgrade)?.apply { 
            text = LanguageManager.tr("تطوير", "Upgrade")
            setOnClickListener { SoundManager.playClick(); d.dismiss(); showUpgradeDialog(activity, p) } 
        }
        
        val btnTrainMenu = d.findViewById<Button>(R.id.btnCastleDecorations)
        btnTrainMenu?.apply { 
            text = LanguageManager.tr("تدريب", "Train")
            setOnClickListener { SoundManager.playClick(); d.dismiss(); showTrainTroopsDialog(activity, p) } 
        }
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        
        d.setOnShowListener {
            if (GameState.tutorialStep == 4 && activity is MainActivity && btnTrainMenu != null) {
                val root = d.window?.decorView as? ViewGroup
                root?.let { SpotlightView.show(activity, it, btnTrainMenu, LanguageManager.tr("هنا يتم إعداد الجيوش.. اختر تدريب القوات!", "Here armies are prepared.. choose Train Troops!")) { GameState.tutorialStep = 5; GameState.saveGameData(activity) } }
            }
        }
        d.show()
    }

    fun showHospitalDialog(activity: Activity, p: MapPlot) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_hospital)

        d.findViewById<TextView>(R.id.tvHospitalDesc)?.text = LanguageManager.tr("عالج قواتك المصابة ليعودوا إلى المعركة", "Heal your wounded troops to return them to battle")

        fun refreshHospitalUI() {
            d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("دار الشفاء (مستوى ${p.level})", "Hospital (Lv. ${p.level})")
            
            val woundedInf = GameState.playerTroops.filter { it.type == TroopType.INFANTRY }.sumOf { it.wounded }
            val woundedCav = GameState.playerTroops.filter { it.type == TroopType.CAVALRY }.sumOf { it.wounded }
            val totalWounded = GameState.playerTroops.sumOf { it.wounded }

            d.findViewById<TextView>(R.id.tvWoundedInfantry)?.text = LanguageManager.tr("المشاة الجرحى: ${formatResourceNumber(woundedInf)}", "Wounded Infantry: ${formatResourceNumber(woundedInf)}")
            d.findViewById<TextView>(R.id.tvWoundedCavalry)?.text = LanguageManager.tr("الفرسان الجرحى: ${formatResourceNumber(woundedCav)}", "Wounded Cavalry: ${formatResourceNumber(woundedCav)}")
            
            val tvHealCostWheat = d.findViewById<TextView>(R.id.tvHealCostWheat)
            val tvHealCostIron = d.findViewById<TextView>(R.id.tvHealCostIron)
            val tvHealCostGold = d.findViewById<TextView>(R.id.tvHealCostGold)
            val tvHealTime = d.findViewById<TextView>(R.id.tvHealTime)
            val btnAction = d.findViewById<Button>(R.id.btnHealAction)

            if (totalWounded == 0L) {
                tvHealCostWheat?.text = "0"; tvHealCostIron?.text = "0"; tvHealCostGold?.text = "0"; tvHealTime?.text = "00:00"
                btnAction?.text = LanguageManager.tr("لا جرحى", "No Wounded")
                btnAction?.isEnabled = false; btnAction?.setBackgroundColor(Color.GRAY)
            } else {
                var costWheat = 0L; var costIron = 0L; var costGold = 0L; var healTimeSec = 0L
                GameState.playerTroops.forEach {
                    if (it.wounded > 0) {
                        val stats = GameState.getTroopStats(it.type, it.tier)
                        costWheat += (it.wounded * stats.trainCostWheat * 0.3).toLong()
                        costIron += (it.wounded * stats.trainCostIron * 0.3).toLong()
                        
                        if (it.tier >= 4) {
                            costGold += (it.wounded * 10L) 
                        }
                        
                        healTimeSec += (it.wounded * stats.trainTimeSeconds * 0.3).toLong()
                    }
                }
                
                if (GameState.isVipActive()) healTimeSec = (healTimeSec * 0.8).toLong()
                healTimeSec = CastleSkin.faster(healTimeSec, GameState.activeCastleSkin.heal)

                tvHealCostWheat?.text = formatResourceNumber(costWheat)
                tvHealCostIron?.text = formatResourceNumber(costIron)
                tvHealCostGold?.text = formatResourceNumber(costGold)
                tvHealTime?.text = formatTimeSec(healTimeSec)
                
                btnAction?.text = LanguageManager.tr("علاج الجميع", "Heal All")
                btnAction?.isEnabled = true
                btnAction?.setBackgroundResource(R.drawable.bg_btn_gold_border)

                btnAction?.setOnClickListener {
                    SoundManager.playClick()
                    if (GameState.totalWheat >= costWheat && GameState.totalIron >= costIron && GameState.totalGold >= costGold) {
                        GameState.totalWheat -= costWheat
                        GameState.totalIron -= costIron
                        GameState.totalGold -= costGold
                        
                        GameState.isHealing = true
                        GameState.healingTotalTime = healTimeSec * 1000L
                        GameState.healingEndTime = System.currentTimeMillis() + GameState.healingTotalTime

                        GameState.playerTroops.forEach {
                            if (it.wounded > 0) {
                                it.healing += it.wounded
                                it.wounded = 0L
                            }
                        }

                        GameState.saveGameData(activity); updateUI(activity)
                        
                        LocalNotificationManager.scheduleEvent(activity, 1001, "healing", delayMillis = healTimeSec * 1000L)

                        showGameMessage(activity, LanguageManager.tr("دار الشفاء", "Hospital"), LanguageManager.tr("بدأ علاج الجرحى. استخدم التسريع إن أردت عودتهم فوراً!", "Healing has started. Use speedups if you need them right away!"), R.drawable.ic_settings_gear)
                        d.dismiss()
                    } else showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الموارد لا تكفي لعلاج جميع الجرحى!", "Not enough resources to heal all wounded!"), R.drawable.ic_resource_wheat)
                }
            }
        }
        refreshHospitalUI()
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("تراجع", "Back")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        d.show()
    }

    fun showTrainTroopsDialog(activity: Activity, p: MapPlot) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_train_troops)

        d.findViewById<TextView>(R.id.tvTier1Label)?.text = LanguageManager.tr("ف1", "T1")
        d.findViewById<TextView>(R.id.tvTier1Desc)?.text = LanguageManager.tr("عادي", "Normal")
        d.findViewById<TextView>(R.id.tvTier2Label)?.text = LanguageManager.tr("ف2", "T2")
        d.findViewById<TextView>(R.id.tvTier2Desc)?.text = LanguageManager.tr("قوي", "Strong")
        d.findViewById<TextView>(R.id.tvTier3Label)?.text = LanguageManager.tr("ف3", "T3")
        d.findViewById<TextView>(R.id.tvTier3Desc)?.text = LanguageManager.tr("نخبة", "Elite")
        d.findViewById<TextView>(R.id.tvTier4Label)?.text = LanguageManager.tr("ف4", "T4")
        d.findViewById<TextView>(R.id.tvTier4Desc)?.text = LanguageManager.tr("أسطوري", "Legendary")
        d.findViewById<TextView>(R.id.tvTier5Label)?.text = LanguageManager.tr("ف5", "T5")
        d.findViewById<TextView>(R.id.tvTier5Desc)?.text = LanguageManager.tr("إمبراطوري", "Imperial")

        val type = if (p.idCode == "BARRACKS_1") TroopType.INFANTRY else TroopType.CAVALRY
        var currentTier = 1
        var stats = GameState.getTroopStats(type, currentTier)
        
        val maxCapacity = p.getMaxTrainingCapacity()
        var currentAmt = maxCapacity / 2 

        val tvTroopTitle = d.findViewById<TextView>(R.id.tvTroopTitle)
        val tvCurrentTroops = d.findViewById<TextView>(R.id.tvCurrentTroops)
        val tvTrainInfo = d.findViewById<TextView>(R.id.tvTrainInfo)
        
        val seekTrain = d.findViewById<SeekBar>(R.id.seekTrainTroops)
        val tvSelectedAmount = d.findViewById<TextView>(R.id.tvSelectedTrainAmount)
        val tvMaxAmount = d.findViewById<TextView>(R.id.tvMaxTrainCapacity)

        val btnConfirm = d.findViewById<Button>(R.id.btnConfirmTrain)
        
        tvMaxAmount?.text = LanguageManager.tr("الحد الأقصى: $maxCapacity", "Max: $maxCapacity")
        seekTrain?.max = maxCapacity
        seekTrain?.progress = currentAmt

        fun updateCosts() {
            tvSelectedAmount?.text = currentAmt.toString()
            d.findViewById<TextView>(R.id.tvTrainCostWheat)?.text = formatResourceNumber((currentAmt * stats.trainCostWheat))
            d.findViewById<TextView>(R.id.tvTrainCostIron)?.text = formatResourceNumber((currentAmt * stats.trainCostIron))
            btnConfirm?.text = LanguageManager.tr("تدريب فوري", "Train") + " ($currentAmt)"
        }

        fun refreshTierUI() {
            val tiers = listOf(
                d.findViewById<LinearLayout>(R.id.btnTier1),
                d.findViewById<LinearLayout>(R.id.btnTier2),
                d.findViewById<LinearLayout>(R.id.btnTier3),
                d.findViewById<LinearLayout>(R.id.btnTier4),
                d.findViewById<LinearLayout>(R.id.btnTier5)
            )
            tiers.forEachIndexed { index, layout ->
                if (index + 1 == currentTier) {
                    layout?.setBackgroundResource(R.drawable.bg_btn_gold_border)
                } else {
                    layout?.setBackgroundResource(R.drawable.bg_inner_frame)
                }
            }
            
            stats = GameState.getTroopStats(type, currentTier)
            val ownedTroops = GameState.playerTroops.filter { it.type == type && it.tier == currentTier }.sumOf { it.count }
            val typeName = if (type == TroopType.INFANTRY) LanguageManager.tr("مشاة", "Infantry") else LanguageManager.tr("فرسان", "Cavalry")
            
            tvTroopTitle?.text = LanguageManager.tr("تدريب القوات", "Train Troops") + " $typeName (T$currentTier)"
            tvCurrentTroops?.text = LanguageManager.tr("القوات المملوكة: 0", "Owned Troops: 0").replace("0", formatResourceNumber(ownedTroops))
            tvTrainInfo?.text = LanguageManager.tr("قوة الوحدة: 5 | الحمولة: 10", "Unit Power: ${stats.baseAtk} | Load: ${stats.loadCapacity}").replace("5", stats.baseAtk.toString()).replace("10", stats.loadCapacity.toString())
            
            updateCosts()
        }

        fun onTierClicked(tier: Int, reqLevel: Int) {
            SoundManager.playClick()
            if (p.level < reqLevel) {
                showGameMessage(activity, LanguageManager.tr("مستوى غير كافٍ", "Insufficient Level"), LanguageManager.tr("يجب ترقية الثكنة للمستوى $reqLevel لتدريب قوات T$tier!", "Upgrade Barracks to level $reqLevel to train T$tier troops!"), R.drawable.ic_settings_gear)
            } else {
                currentTier = tier
                refreshTierUI()
            }
        }

        d.findViewById<LinearLayout>(R.id.btnTier1)?.setOnClickListener { onTierClicked(1, 1) }
        d.findViewById<LinearLayout>(R.id.btnTier2)?.setOnClickListener { onTierClicked(2, 15) }
        d.findViewById<LinearLayout>(R.id.btnTier3)?.setOnClickListener { onTierClicked(3, 25) }
        d.findViewById<LinearLayout>(R.id.btnTier4)?.setOnClickListener { onTierClicked(4, 40) }
        d.findViewById<LinearLayout>(R.id.btnTier5)?.setOnClickListener { onTierClicked(5, 60) }

        seekTrain?.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) { currentAmt = progress; updateCosts() }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}; override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })

        btnConfirm?.setOnClickListener {
            if (currentAmt == 0) { 
                SoundManager.playClick()
                showGameMessage(activity, LanguageManager.tr("تنبيه", "Warning"), LanguageManager.tr("الرجاء تحديد عدد الجنود للتدريب!", "Please select the number of troops to train!"), R.drawable.ic_settings_gear)
                return@setOnClickListener 
            }
            val totalW = currentAmt * stats.trainCostWheat
            val totalI = currentAmt * stats.trainCostIron
            
            if (GameState.totalWheat >= totalW && GameState.totalIron >= totalI) {
                SoundManager.playTrain()
                GameState.totalWheat -= totalW; GameState.totalIron -= totalI; p.isTraining = true; p.trainingAmount = currentAmt
                
                PlayerSaveStorage.prefs(activity).edit().putInt("TRAIN_TIER_${p.idCode}", currentTier).apply()
                
                var tTimeMillis = when(currentTier) {
                    1, 2 -> (currentAmt * 1000L) / 3L
                    3 -> (currentAmt * 1000L) / 2L
                    4 -> currentAmt * 1000L
                    5 -> currentAmt * 1500L
                    else -> currentAmt * 1000L
                }
                
                if(GameState.isVipActive()) tTimeMillis = (tTimeMillis * 0.8).toLong()
                if (type == TroopType.CAVALRY) tTimeMillis = CastleSkin.faster(tTimeMillis, GameState.activeCastleSkin.cavalry)
                
                p.trainingTotalTime = tTimeMillis
                p.trainingEndTime = System.currentTimeMillis() + p.trainingTotalTime
                p.collectTimer = 0L 
                
                updateUI(activity); GameState.saveGameData(activity); d.dismiss()
                
                LocalNotificationManager.scheduleEvent(activity, 2000 + (p.idCode.hashCode() and 0x7FFFFFFF) % 10000, "training", p.name, delayMillis = p.trainingTotalTime)
                
                if (GameState.tutorialStep == 5 && activity is MainActivity) {
                    GameState.tutorialStep = 6; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
                }

                showGameMessage(activity, LanguageManager.tr("معسكر التدريب", "Training Camp"), LanguageManager.tr("بدأ تدريب القوات بنجاح!", "Troop training started successfully!"), R.drawable.ic_settings_gear) 
            } else { 
                SoundManager.playClick()
                showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الموارد لا تكفي للتدريب!", "Not enough resources to train troops!"), R.drawable.ic_resource_wheat) 
            }
        }
        
        refreshTierUI()
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        
        d.setOnShowListener {
            if (GameState.tutorialStep == 5 && activity is MainActivity && btnConfirm != null) {
                val root = d.window?.decorView as? ViewGroup
                root?.let { SpotlightView.show(activity, it, btnConfirm, LanguageManager.tr("ممتاز! اضغط لتأكيد التدريب فوراً.", "Great! Tap to confirm training immediately.")) {} }
            }
        }
        d.show()
    }

    fun showUpgradeDialog(activity: Activity, p: MapPlot) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_upgrade_building)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("مبنى", "Building")
        d.findViewById<TextView>(R.id.tvDialogInfo)?.text = LanguageManager.tr("الترقية ستعزز القوة.", "Upgrading will increase power.")

        val cW = p.getCostWheat(); val cI = p.getCostIron(); val cG = p.getCostGold(); var uSec = p.getUpgradeTimeSeconds()
        if(GameState.isVipActive()) uSec = (uSec * 0.8).toLong()
        uSec = CastleSkin.faster(uSec, GameState.activeCastleSkin.build)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("${p.name} (مستوى ${p.level})", "${p.name} (Level ${p.level})")
        d.findViewById<TextView>(R.id.tvCostWheat)?.text = "${formatResourceNumber(cW)} / ${formatResourceNumber(GameState.totalWheat)}"
        d.findViewById<TextView>(R.id.tvCostIron)?.text = "${formatResourceNumber(cI)} / ${formatResourceNumber(GameState.totalIron)}"
        d.findViewById<TextView>(R.id.tvCostGold)?.text = "${formatResourceNumber(cG)} / ${formatResourceNumber(GameState.totalGold)}"
        d.findViewById<TextView>(R.id.tvUpgradeTime)?.text = formatTimeSec(uSec)

        val btnUpgrade = d.findViewById<Button>(R.id.btnUpgrade)
        val tvInfo = d.findViewById<TextView>(R.id.tvDialogInfo)
        var canUpgrade = true
        var errMsg = ""
        val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1

        if (p.idCode == "CASTLE") { 
            if (GameState.myPlots.any { it.idCode != "CASTLE" && it.level < p.level }) { 
                canUpgrade = false
                errMsg = LanguageManager.tr("رقِّ جميع المباني للمستوى ${p.level} أولاً!", "Upgrade all buildings to level ${p.level} first!") 
            } 
        } else { 
            if (p.level >= castleLevel && p.level > 1) { 
                canUpgrade = false
                errMsg = LanguageManager.tr("تتطلب قلعة مستوى ${p.level + 1} أولاً!", "Requires Castle level ${p.level + 1} first!") 
            } 
        }

        if (GameState.totalWheat < cW || GameState.totalIron < cI || GameState.totalGold < cG) { 
            canUpgrade = false
            errMsg += if (errMsg.isNotEmpty()) {
                LanguageManager.tr("\nالموارد غير كافية!", "\nInsufficient resources!")
            } else {
                LanguageManager.tr("الموارد غير كافية!", "Insufficient resources!")
            }
        }

        if (!canUpgrade) { 
            btnUpgrade?.text = LanguageManager.tr("مقفلة", "Locked")
            btnUpgrade?.setTextColor(Color.parseColor("#FF5252"))
            tvInfo?.text = errMsg
            tvInfo?.setTextColor(Color.parseColor("#FF5252")) 
        } else {
            btnUpgrade?.text = LanguageManager.tr("تطوير", "Upgrade")
            btnUpgrade?.setTextColor(Color.WHITE)
            tvInfo?.text = LanguageManager.tr("الترقية ستعزز قوة الإمبراطورية.", "Upgrading will increase your empire's power.")
            tvInfo?.setTextColor(Color.WHITE)
            btnUpgrade?.setOnClickListener {
                SoundManager.playClick()
                GameState.totalWheat -= cW; GameState.totalIron -= cI; GameState.totalGold -= cG
                p.isUpgrading = true; p.totalUpgradeTime = uSec * 1000; p.upgradeEndTime = System.currentTimeMillis() + p.totalUpgradeTime; p.collectTimer = 0L
                updateUI(activity); GameState.saveGameData(activity); d.dismiss()
                
                LocalNotificationManager.scheduleEvent(activity, 3000 + (p.idCode.hashCode() and 0x7FFFFFFF) % 10000, "construction", p.name, p.level + 1, p.totalUpgradeTime)
                
                if (GameState.tutorialStep == 2 && activity is MainActivity) {
                    GameState.tutorialStep = 3; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
                }

                showGameMessage(activity, LanguageManager.tr("أعمال البناء", "Construction"), LanguageManager.tr("بدأ التطوير بنجاح!", "Upgrade started successfully!"), R.drawable.ic_settings_gear) 
            }
        }
        
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        
        d.setOnShowListener {
            if (GameState.tutorialStep == 2 && activity is MainActivity && btnUpgrade != null && canUpgrade) {
                val root = d.window?.decorView as? ViewGroup
                root?.let { SpotlightView.show(activity, it, btnUpgrade, LanguageManager.tr("الآن اضغط على 'تطوير' للبدء في البناء.", "Now tap 'Upgrade' to begin construction.")) {} }
            }
        }
        d.show()
    }

    fun showSpeedupDialog(activity: Activity, p: MapPlot?, w: Weapon? = null, isHealingSpeedup: Boolean = false) {
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_speedup)

        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("تسريع الوقت", "Time Speedup")
        d.findViewById<TextView>(R.id.tvSpeedup5mTitle)?.text = LanguageManager.tr("5 دقائق", "5 minutes")
        d.findViewById<TextView>(R.id.tvSpeedup15mTitle)?.text = LanguageManager.tr("15 دقيقة", "15 minutes")
        d.findViewById<TextView>(R.id.tvSpeedup30mTitle)?.text = LanguageManager.tr("30 دقيقة", "30 minutes")
        d.findViewById<TextView>(R.id.tvSpeedup1hTitle)?.text = LanguageManager.tr("ساعة واحدة", "1 hour")
        d.findViewById<TextView>(R.id.tvSpeedup2hTitle)?.text = LanguageManager.tr("ساعتين", "2 hours")
        d.findViewById<TextView>(R.id.tvSpeedup8hTitle)?.text = LanguageManager.tr("8 ساعات", "8 hours")

        val tvRemaining = d.findViewById<TextView>(R.id.tvRemainingTime)
        val tvCount5m = d.findViewById<TextView>(R.id.tvSpeedupCount5m); val btnUse5m = d.findViewById<Button>(R.id.btnUseSpeedup5m)
        val tvCount15m = d.findViewById<TextView>(R.id.tvSpeedupCount15m); val btnUse15m = d.findViewById<Button>(R.id.btnUseSpeedup15m)
        val tvCount30m = d.findViewById<TextView>(R.id.tvSpeedupCount30m); val btnUse30m = d.findViewById<Button>(R.id.btnUseSpeedup30m)
        val tvCount1h = d.findViewById<TextView>(R.id.tvSpeedupCount1h); val btnUse1h = d.findViewById<Button>(R.id.btnUseSpeedup1h)
        val tvCount2h = d.findViewById<TextView>(R.id.tvSpeedupCount2h); val btnUse2h = d.findViewById<Button>(R.id.btnUseSpeedup2h)
        val tvCount8h = d.findViewById<TextView>(R.id.tvSpeedupCount8h); val btnUse8h = d.findViewById<Button>(R.id.btnUseSpeedup8h)

        fun refreshSpeedupUI() {
            tvCount5m?.text = LanguageManager.tr("الكمية: 0", "Amount: 0").replace("0", "${GameState.countSpeedup5m}")
            tvCount15m?.text = LanguageManager.tr("الكمية: 0", "Amount: 0").replace("0", "${GameState.countSpeedup15m}")
            tvCount30m?.text = LanguageManager.tr("الكمية: 0", "Amount: 0").replace("0", "${GameState.countSpeedup30m}")
            tvCount1h?.text = LanguageManager.tr("الكمية: 0", "Amount: 0").replace("0", "${GameState.countSpeedup1Hour}")
            tvCount2h?.text = LanguageManager.tr("الكمية: 0", "Amount: 0").replace("0", "${GameState.countSpeedup2h}")
            tvCount8h?.text = LanguageManager.tr("الكمية: 0", "Amount: 0").replace("0", "${GameState.countSpeedup8Hour}")
            
            val useTxt = LanguageManager.tr("استخدام", "Use")
            btnUse5m?.text = useTxt; btnUse15m?.text = useTxt; btnUse30m?.text = useTxt
            btnUse1h?.text = useTxt; btnUse2h?.text = useTxt; btnUse8h?.text = useTxt

            val cAv = Color.WHITE; val cEm = Color.parseColor("#555555")
            btnUse5m?.setTextColor(if(GameState.countSpeedup5m > 0) cAv else cEm); btnUse15m?.setTextColor(if(GameState.countSpeedup15m > 0) cAv else cEm); btnUse30m?.setTextColor(if(GameState.countSpeedup30m > 0) cAv else cEm); btnUse1h?.setTextColor(if(GameState.countSpeedup1Hour > 0) cAv else cEm); btnUse2h?.setTextColor(if(GameState.countSpeedup2h > 0) cAv else cEm); btnUse8h?.setTextColor(if(GameState.countSpeedup8Hour > 0) cAv else cEm)
        }
        refreshSpeedupUI()

        val handler = Handler(Looper.getMainLooper()); val runnable = object : Runnable { 
            override fun run() { 
                val remaining = if (isHealingSpeedup) GameState.healingEndTime - System.currentTimeMillis() else if (p != null) { if (p.isUpgrading) p.upgradeEndTime - System.currentTimeMillis() else p.trainingEndTime - System.currentTimeMillis() } else if (w != null) w.upgradeEndTime - System.currentTimeMillis() else 0L
                if (remaining > 0) { 
                    tvRemaining?.text = LanguageManager.tr("الوقت المتبقي: 00:00:00", "Remaining Time: 00:00:00").replace("00:00:00", formatTimeMillis(remaining))
                    handler.postDelayed(this, 1000) 
                } else d.dismiss() 
            } 
        }
        handler.post(runnable)

        fun applySpeedup(millis: Long, name: String, iconId: Int) { 
            if (isHealingSpeedup) { 
                GameState.healingEndTime -= millis 
                val rem = GameState.healingEndTime - System.currentTimeMillis()
                if (rem > 0) LocalNotificationManager.scheduleEvent(activity, 1001, "healing", delayMillis = rem) else LocalNotificationManager.cancelNotification(activity, 1001)
            }
            else if (p != null) { 
                if (p.isUpgrading) { 
                    p.upgradeEndTime -= millis 
                    val rem = p.upgradeEndTime - System.currentTimeMillis()
                    val nId = 3000 + (p.idCode.hashCode() and 0x7FFFFFFF) % 10000
                    if (rem > 0) LocalNotificationManager.scheduleEvent(activity, nId, "construction", p.name, p.level + 1, rem) else LocalNotificationManager.cancelNotification(activity, nId)
                } 
                else { 
                    p.trainingEndTime -= millis 
                    val rem = p.trainingEndTime - System.currentTimeMillis()
                    val nId = 2000 + (p.idCode.hashCode() and 0x7FFFFFFF) % 10000
                    if (rem > 0) LocalNotificationManager.scheduleEvent(activity, nId, "training", p.name, delayMillis = rem) else LocalNotificationManager.cancelNotification(activity, nId)
                } 
            }
            if (w != null) { 
                w.upgradeEndTime -= millis 
                val rem = w.upgradeEndTime - System.currentTimeMillis()
                val nId = 5000 + w.id
                if (rem > 0) LocalNotificationManager.scheduleEvent(activity, nId, "weapon_forging", delayMillis = rem) else LocalNotificationManager.cancelNotification(activity, nId)
            }
            GameState.saveGameData(activity); refreshSpeedupUI()
            showGameMessage(activity, LanguageManager.tr("تسريع الوقت", "Speed Up Time"), LanguageManager.tr("تم خصم $name من الوقت المتبقي!", "$name deducted from remaining time!"), iconId) 
        }

        btnUse5m?.setOnClickListener { SoundManager.playClick(); if (GameState.countSpeedup5m > 0) { GameState.countSpeedup5m--; applySpeedup(300000L, LanguageManager.tr("5 دقائق", "5 minutes"), R.drawable.ic_speedup_5m) } else { d.dismiss(); showStoreDialog(activity) } }
        btnUse15m?.setOnClickListener { SoundManager.playClick(); if (GameState.countSpeedup15m > 0) { GameState.countSpeedup15m--; applySpeedup(900000L, LanguageManager.tr("15 دقيقة", "15 minutes"), R.drawable.ic_speedup_15m) } else { d.dismiss(); showStoreDialog(activity) } }
        btnUse30m?.setOnClickListener { SoundManager.playClick(); if (GameState.countSpeedup30m > 0) { GameState.countSpeedup30m--; applySpeedup(1800000L, LanguageManager.tr("30 دقيقة", "30 minutes"), R.drawable.ic_speedup_30m) } else { d.dismiss(); showStoreDialog(activity) } }
        btnUse1h?.setOnClickListener { SoundManager.playClick(); if (GameState.countSpeedup1Hour > 0) { GameState.countSpeedup1Hour--; applySpeedup(3600000L, LanguageManager.tr("ساعة", "1 hour"), R.drawable.ic_speedup_1h) } else { d.dismiss(); showStoreDialog(activity) } }
        btnUse2h?.setOnClickListener { SoundManager.playClick(); if (GameState.countSpeedup2h > 0) { GameState.countSpeedup2h--; applySpeedup(7200000L, LanguageManager.tr("ساعتين", "2 hours"), R.drawable.ic_speedup_2h) } else { d.dismiss(); showStoreDialog(activity) } }
        btnUse8h?.setOnClickListener { SoundManager.playClick(); if (GameState.countSpeedup8Hour > 0) { GameState.countSpeedup8Hour--; applySpeedup(28800000L, LanguageManager.tr("8 ساعات", "8 hours"), R.drawable.ic_speedup_8h) } else { d.dismiss(); showStoreDialog(activity) } }

        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("مغادرة", "Leave")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        d.setOnDismissListener { handler.removeCallbacks(runnable) }
        d.show()
    }

    fun showStoreDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_store)

        val tabs = listOf(R.id.btnStoreBuild, R.id.btnStoreResources, R.id.btnStoreSkins, R.id.btnStoreWar)
        val sections = listOf(R.id.storeSectionBuild, R.id.storeSectionResources, R.id.storeSectionSkins, R.id.storeSectionWar)
        val titles = listOf(LanguageManager.tr("أدوات البناء", "Construction Tools"), LanguageManager.tr("الموارد", "Resources"),
            LanguageManager.tr("الزينات", "Decorations"), LanguageManager.tr("أدوات الحرب", "War Tools"))
        val scroll = d.findViewById<android.widget.ScrollView>(R.id.storeScroll)
        val weaponsHandler = Handler(Looper.getMainLooper())
        val weaponsContainer = d.findViewById<LinearLayout>(R.id.storeWeaponsContainer)
        fun selectSection(index: Int) {
            weaponsHandler.removeCallbacksAndMessages(null)
            weaponsContainer?.removeAllViews()
            tabs.forEachIndexed { i, id -> d.findViewById<Button>(id)?.isSelected = i == index }
            sections.forEachIndexed { i, id -> d.findViewById<View>(id)?.visibility = if (i == index) View.VISIBLE else View.GONE }
            if (index == 2) d.findViewById<LinearLayout>(R.id.castleSkinGrid)?.let { populateCastleSkinGrid(activity, it, true) }
            if (index == 3) weaponsContainer?.let { populateWeapons(activity, it, weaponsHandler, true) }
            scroll?.scrollTo(0, 0)
        }
        tabs.forEachIndexed { index, id ->
            d.findViewById<Button>(id)?.apply {
                text = titles[index]
                setOnClickListener { SoundManager.playClick(); selectSection(index) }
            }
        }
        d.findViewById<TextView>(R.id.tvStoreWeaponsHeading)?.text = LanguageManager.tr("الأسلحة • ورشة الحدادة", "Weapons • Blacksmith Workshop")
        selectSection(0)

        val prefs = activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val handler = Handler(Looper.getMainLooper())
        var timerRunnable: Runnable? = null

        val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        
        val goldReward = (800.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 2.9 else 2.2) * 0.05).toLong()
        val ironReward = (2000.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 3.2 else 2.5) * 0.05).toLong()
        val wheatReward = (2500.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 3.2 else 2.5) * 0.05).toLong()

        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("المتجر", "Store")
        
        
        d.findViewById<TextView>(R.id.tvSpeedup5mLabel)?.text = LanguageManager.tr("تسريع 5د", "5m Speedup")
        d.findViewById<TextView>(R.id.tvSpeedup15mLabel)?.text = LanguageManager.tr("تسريع 15د", "15m Speedup")
        d.findViewById<TextView>(R.id.tvSpeedup30mBuyLabel)?.text = LanguageManager.tr("تسريع 30د", "30m Speedup")
        d.findViewById<TextView>(R.id.tvSpeedup1hLabel)?.text = LanguageManager.tr("تسريع 1س", "1h Speedup")
        d.findViewById<TextView>(R.id.tvSpeedup2hLabel)?.text = LanguageManager.tr("تسريع 2س", "2h Speedup")
        d.findViewById<TextView>(R.id.tvSpeedup8hLabel)?.text = LanguageManager.tr("تسريع 8س", "8h Speedup")
        
        d.findViewById<TextView>(R.id.tvAdSpeedupLabel)?.text = LanguageManager.tr("تسريع 30د", "30m Speedup")
        d.findViewById<TextView>(R.id.tvAdBoxLabel)?.text = LanguageManager.tr("صندوق مواد", "Material Box")
        d.findViewById<TextView>(R.id.tvAdRandomLabel)?.text = LanguageManager.tr("صندوق الحظ", "Lucky Box")
        d.findViewById<TextView>(R.id.tvAdMedalLabel)?.text = LanguageManager.tr("دعوة ملكية", "Royal Summon")

        val freeText = LanguageManager.tr("مجانًا", "Free")
        d.findViewById<TextView>(R.id.tvFree1)?.text = freeText
        d.findViewById<TextView>(R.id.tvFree2)?.text = freeText
        d.findViewById<TextView>(R.id.tvFree3)?.text = freeText
        d.findViewById<TextView>(R.id.tvFree4)?.text = freeText
        d.findViewById<TextView>(R.id.tvFree5)?.text = freeText
        d.findViewById<TextView>(R.id.tvFree6)?.text = freeText
        d.findViewById<TextView>(R.id.tvFree7)?.text = freeText

        val buyText = LanguageManager.tr("شراء", "Buy")
        d.findViewById<Button>(R.id.btnBuySpeedup5m)?.text = buyText
        d.findViewById<Button>(R.id.btnBuySpeedup15m)?.text = buyText
        d.findViewById<Button>(R.id.btnBuySpeedup30m)?.text = buyText
        d.findViewById<Button>(R.id.btnBuySpeedup1h)?.text = buyText
        d.findViewById<Button>(R.id.btnBuySpeedup2h)?.text = buyText
        d.findViewById<Button>(R.id.btnBuySpeedup8h)?.text = buyText
        
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إغلاق", "Close")

        val btnAdSpeedup = d.findViewById<Button>(R.id.btnAdSpeedup)
        val btnAdGold = d.findViewById<Button>(R.id.btnAdGold)
        val btnAdIron = d.findViewById<Button>(R.id.btnAdIron)
        val btnAdWheat = d.findViewById<Button>(R.id.btnAdWheat)
        val btnAdMaterialBox = d.findViewById<Button>(R.id.btnAdMaterialBox)
        val btnAdRandomBox = d.findViewById<Button>(R.id.btnAdRandomBox)
        val btnAdMedal = d.findViewById<Button>(R.id.btnAdMedal)
        
        val adButtons = listOf(btnAdSpeedup, btnAdGold, btnAdIron, btnAdWheat, btnAdMaterialBox, btnAdRandomBox, btnAdMedal)


        d.findViewById<TextView>(R.id.tvAdGoldLabel)?.text = LanguageManager.tr("${formatResourceNumber(goldReward)} ذهب", "${formatResourceNumber(goldReward)} Gold")
        d.findViewById<TextView>(R.id.tvAdIronLabel)?.text = LanguageManager.tr("${formatResourceNumber(ironReward)} حديد", "${formatResourceNumber(ironReward)} Iron")
        d.findViewById<TextView>(R.id.tvAdWheatLabel)?.text = LanguageManager.tr("${formatResourceNumber(wheatReward)} قمح", "${formatResourceNumber(wheatReward)} Wheat")

        fun updateAdButtonsState() {
            timerRunnable?.let { handler.removeCallbacks(it) }
            timerRunnable = null
            val lastAdTime = prefs.getLong("LAST_STORE_AD_TIME", 0L)
            val now = System.currentTimeMillis()
            val remaining = 120_000L - (now - lastAdTime)

            if (remaining > 0) {
                adButtons.forEach { btn -> 
                    btn?.isEnabled = false
                    btn?.alpha = 0.5f 
                    btn?.setTextColor(Color.parseColor("#BDC3C7")) 
                }
                
                timerRunnable = object : Runnable {
                    override fun run() {
                        val currRemaining = 120_000L - (System.currentTimeMillis() - prefs.getLong("LAST_STORE_AD_TIME", 0L))
                        if (currRemaining > 0) {
                            val min = (currRemaining / 60000).toInt()
                            val sec = ((currRemaining % 60000) / 1000).toInt()
                            val timeText = String.format(Locale.US, "%02d:%02d", min, sec)
                            adButtons.forEach { it?.text = timeText }
                            handler.postDelayed(this, 1000)
                        } else {
                            updateAdButtonsState()
                        }
                    }
                }
                handler.post(timerRunnable!!)
            } else {
                adButtons.forEach { btn -> 
                    btn?.isEnabled = true
                    btn?.alpha = 1.0f 
                    btn?.setTextColor(Color.WHITE)
                    btn?.text = LanguageManager.tr("مشاهدة إعلان", "Watch Ad")
                }


            }
        }

        fun startCooldown() {
            prefs.edit().putLong("LAST_STORE_AD_TIME", System.currentTimeMillis()).apply()
            if (d.isShowing) updateAdButtonsState()
        }

        updateAdButtonsState()


        d.findViewById<Button>(R.id.btnBuySpeedup5m)?.setOnClickListener { SoundManager.playClick(); if (GameState.totalGold >= 1000) { GameState.totalGold -= 1000; GameState.countSpeedup5m++; updateUI(activity); GameState.saveGameData(activity); DialogManager.showGameMessage(activity, LanguageManager.tr("شراء ناجح", "Purchased"), LanguageManager.tr("تم شراء التسريع بنجاح!", "Speedup purchased successfully!"), R.drawable.ic_speedup_5m) } else DialogManager.showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnBuySpeedup15m)?.setOnClickListener { SoundManager.playClick(); if (GameState.totalGold >= 3000) { GameState.totalGold -= 3000; GameState.countSpeedup15m++; updateUI(activity); GameState.saveGameData(activity); DialogManager.showGameMessage(activity, LanguageManager.tr("شراء ناجح", "Purchased"), LanguageManager.tr("تم شراء التسريع بنجاح!", "Speedup purchased successfully!"), R.drawable.ic_speedup_15m) } else DialogManager.showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnBuySpeedup30m)?.setOnClickListener { SoundManager.playClick(); if (GameState.totalGold >= 5000) { GameState.totalGold -= 5000; GameState.countSpeedup30m++; updateUI(activity); GameState.saveGameData(activity); DialogManager.showGameMessage(activity, LanguageManager.tr("شراء ناجح", "Purchased"), LanguageManager.tr("تم شراء التسريع بنجاح!", "Speedup purchased successfully!"), R.drawable.ic_speedup_30m) } else DialogManager.showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnBuySpeedup1h)?.setOnClickListener { SoundManager.playClick(); if (GameState.totalGold >= 15000) { GameState.totalGold -= 15000; GameState.countSpeedup1Hour++; updateUI(activity); GameState.saveGameData(activity); DialogManager.showGameMessage(activity, LanguageManager.tr("شراء ناجح", "Purchased"), LanguageManager.tr("تم شراء التسريع بنجاح!", "Speedup purchased successfully!"), R.drawable.ic_speedup_1h) } else DialogManager.showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnBuySpeedup2h)?.setOnClickListener { SoundManager.playClick(); if (GameState.totalGold >= 28000) { GameState.totalGold -= 28000; GameState.countSpeedup2h++; updateUI(activity); GameState.saveGameData(activity); DialogManager.showGameMessage(activity, LanguageManager.tr("شراء ناجح", "Purchased"), LanguageManager.tr("تم شراء التسريع بنجاح!", "Speedup purchased successfully!"), R.drawable.ic_speedup_2h) } else DialogManager.showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }
        d.findViewById<Button>(R.id.btnBuySpeedup8h)?.setOnClickListener { SoundManager.playClick(); if (GameState.totalGold >= 100000) { GameState.totalGold -= 100000; GameState.countSpeedup8Hour++; updateUI(activity); GameState.saveGameData(activity); DialogManager.showGameMessage(activity, LanguageManager.tr("شراء ناجح", "Purchased"), LanguageManager.tr("تم شراء التسريع بنجاح!", "Speedup purchased successfully!"), R.drawable.ic_speedup_8h) } else DialogManager.showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("الذهب غير كافٍ!", "Not enough gold!"), R.drawable.ic_resource_gold) }

        btnAdGold?.setOnClickListener { 
            SoundManager.playClick()
            showAdConfirmDialog(activity) { 
                RewardedAdsManager.showRewardedAd(activity, onRewarded = { 
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    GameState.totalGold += goldReward
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    DialogManager.showGameMessage(activity, LanguageManager.tr("مكافأة ملكية", "Royal Reward"), LanguageManager.tr("حصلت على ${formatResourceNumber(goldReward)} ذهب!", "You got ${formatResourceNumber(goldReward)} Gold!"), R.drawable.ic_resource_gold)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.GOLD) 
            }
        }

        btnAdIron?.setOnClickListener { 
            SoundManager.playClick()
            showAdConfirmDialog(activity) { 
                RewardedAdsManager.showRewardedAd(activity, onRewarded = { 
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    GameState.totalIron += ironReward
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    DialogManager.showGameMessage(activity, LanguageManager.tr("مكافأة ملكية", "Royal Reward"), LanguageManager.tr("حصلت على ${formatResourceNumber(ironReward)} حديد!", "You got ${formatResourceNumber(ironReward)} Iron!"), R.drawable.ic_resource_iron)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.IRON) 
            }
        }

        btnAdWheat?.setOnClickListener { 
            SoundManager.playClick()
            showAdConfirmDialog(activity) { 
                RewardedAdsManager.showRewardedAd(activity, onRewarded = { 
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    GameState.totalWheat += wheatReward
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    DialogManager.showGameMessage(activity, LanguageManager.tr("مكافأة ملكية", "Royal Reward"), LanguageManager.tr("حصلت على ${formatResourceNumber(wheatReward)} قمح!", "You got ${formatResourceNumber(wheatReward)} Wheat!"), R.drawable.ic_resource_wheat)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.WHEAT) 
            }
        }

        btnAdMaterialBox?.setOnClickListener { 
            SoundManager.playClick()
            showAdConfirmDialog(activity) { 
                RewardedAdsManager.showRewardedAd(activity, onRewarded = { 
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    val boxGold = (800.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 2.9 else 2.2) * 0.02).toLong()
                    val boxMat = (2500.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 3.2 else 2.5) * 0.02).toLong()
                    GameState.totalGold += boxGold
                    GameState.totalIron += boxMat
                    GameState.totalWheat += boxMat
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    DialogManager.showGameMessage(activity, LanguageManager.tr("صندوق الغنائم", "Spoils Box"), LanguageManager.tr("تم إضافة ${formatResourceNumber(boxGold)} ذهب و ${formatResourceNumber(boxMat)} حديد وقمح!", "Added ${formatResourceNumber(boxGold)} Gold and ${formatResourceNumber(boxMat)} Iron and Wheat!"), R.drawable.ic_menu_bag)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.RESOURCE_BOX) 
            }
        }

        btnAdSpeedup?.setOnClickListener { 
            SoundManager.playClick()
            showAdConfirmDialog(activity) { 
                RewardedAdsManager.showRewardedAd(activity, onRewarded = { 
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    GameState.countSpeedup30m++
                    GameState.saveGameData(activity)
                    DialogManager.showGameMessage(activity, LanguageManager.tr("مكافأة الإعلان", "Ad Reward"), LanguageManager.tr("حصلت على تسريع 30 دقيقة!", "You got a 30m Speedup!"), R.drawable.ic_speedup_30m)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.SPEEDUP) 
            } 
        }

        btnAdRandomBox?.setOnClickListener {
            SoundManager.playClick()
            showAdConfirmDialog(activity) {
                RewardedAdsManager.showRewardedAd(activity, onRewarded = {
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    val isJackpot = Random.nextInt(10000) == 0
                    if (isJackpot) {
                        GameState.totalWheat += 5000000
                        GameState.totalIron += 5000000
                        GameState.totalGold += 1000000
                        GameState.countSpeedup8Hour += 1
                        DialogManager.showGameMessage(activity, LanguageManager.tr("الجائزة الكبرى!", "Jackpot!"), LanguageManager.tr("مستحيل! لقد حالفك الحظ الأسطوري وحصلت على:\n5M قمح\n5M حديد\n1M ذهب\nتسريع 8 ساعات!", "Incredible! Legendary luck rewarded you with:\n5M Wheat\n5M Iron\n1M Gold\n8h Speedup!"), R.drawable.ic_vip_crown)
                    } else {
                        val r = Random.nextInt(4)
                        when(r) {
                            0 -> { val w = (2500.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 3.2 else 2.5) * 0.03).toLong(); GameState.totalWheat += w; DialogManager.showGameMessage(activity, LanguageManager.tr("صندوق الحظ", "Lucky Box"), LanguageManager.tr("حصلت على ${formatResourceNumber(w)} قمح!", "You got ${formatResourceNumber(w)} Wheat!"), R.drawable.ic_resource_wheat) }
                            1 -> { val i = (2000.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 3.2 else 2.5) * 0.03).toLong(); GameState.totalIron += i; DialogManager.showGameMessage(activity, LanguageManager.tr("صندوق الحظ", "Lucky Box"), LanguageManager.tr("حصلت على ${formatResourceNumber(i)} حديد!", "You got ${formatResourceNumber(i)} Iron!"), R.drawable.ic_resource_iron) }
                            2 -> { val g = (800.0 * java.lang.Math.pow(castleLevel.toDouble(), if (castleLevel >= 10) 2.9 else 2.2) * 0.03).toLong(); GameState.totalGold += g; DialogManager.showGameMessage(activity, LanguageManager.tr("صندوق الحظ", "Lucky Box"), LanguageManager.tr("حصلت على ${formatResourceNumber(g)} ذهب!", "You got ${formatResourceNumber(g)} Gold!"), R.drawable.ic_resource_gold) }
                            3 -> { GameState.countSpeedup30m += 1; DialogManager.showGameMessage(activity, LanguageManager.tr("صندوق الحظ", "Lucky Box"), LanguageManager.tr("حصلت على تسريع 30 دقيقة!", "You got a 30m Speedup!"), R.drawable.ic_speedup_30m) }
                        }
                    }
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.RANDOM_BOX)
            }
        }

        btnAdMedal?.setOnClickListener {
            SoundManager.playClick()
            showAdConfirmDialog(activity) {
                RewardedAdsManager.showRewardedAd(activity, onRewarded = {
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    GameState.summonMedals += 1
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    DialogManager.showGameMessage(activity, LanguageManager.tr("دعوة ملكية", "Royal Summon"), LanguageManager.tr("تم إضافة 1 دعوة ملكية إلى رصيدك!", "1 Royal Summon added to your balance!"), R.drawable.ic_item_legend_medal)
                    startCooldown()
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.SUMMON)
            }
        }

        d.findViewById<Button>(R.id.btnClose)?.apply {
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }

        d.setOnDismissListener {
            weaponsHandler.removeCallbacksAndMessages(null)
            timerRunnable?.let { handler.removeCallbacks(it) }
            if (GameState.tutorialStep == 23 && activity is MainActivity) {
                GameState.tutorialStep = 24; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
        d.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        // Unlike other immersive dialogs, store controls reserve even transient system-bar space.
        val windowContent = d.window?.findViewById<View>(android.R.id.content)
        val safe = d.findViewById<View>(R.id.storeSafeContent)
        if (windowContent != null && safe != null) {
            windowContent.setPadding(0, 0, 0, 0)
            val base = intArrayOf(safe.paddingLeft, safe.paddingTop, safe.paddingRight, safe.paddingBottom)
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(windowContent) { _, insets ->
                val reserved = insets.getInsetsIgnoringVisibility(androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout())
                safe.setPadding(base[0] + reserved.left, base[1] + reserved.top, base[2] + reserved.right, base[3] + reserved.bottom)
                insets
            }
            androidx.core.view.ViewCompat.requestApplyInsets(windowContent)
        }
    }

    fun showDecorationsDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_decorations)
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("خزانة الزينات", "Castle Skins")
        d.findViewById<LinearLayout>(R.id.castleSkinGrid)?.let { populateCastleSkinGrid(activity, it, false) }
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            gravity = Gravity.CENTER
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        d.show()
    }

    /** Build one responsive two-column catalog for both the store and wardrobe. */
    private fun populateCastleSkinGrid(activity: Activity, grid: LinearLayout, inStore: Boolean) {
        val ctx = grid.context
        fun dp(n: Int) = (n * ctx.resources.displayMetrics.density + .5f).toInt()
        grid.removeAllViews()
        val gold = Color.parseColor("#FFD780")
        val heading = TextView(ctx).apply {
            text = LanguageManager.tr("زينات القلعة", "Castle Skins")
            textSize = 18f; setTextColor(gold); gravity = Gravity.CENTER
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        if (inStore) grid.addView(heading, LinearLayout.LayoutParams(-1, -2))
        val balance = TextView(ctx).apply {
            text = LanguageManager.tr("الذهب: ", "Gold: ") + String.format(Locale.US, "%,d", GameState.totalGold)
            textSize = 13f; setTextColor(gold); gravity = Gravity.CENTER
            setPadding(0, dp(4), 0, dp(8))
        }
        grid.addView(balance, LinearLayout.LayoutParams(-1, -2))
        CastleSkin.values().toList().chunked(2).forEach { pair ->
            val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.TOP }
            grid.addView(row, LinearLayout.LayoutParams(-1, -2))
            pair.forEach { skin ->
                val owned = GameState.ownsCastleSkin(skin)
                val active = GameState.activeCastleSkin == skin
                val card = LinearLayout(ctx).apply {
                    orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
                    setPadding(dp(6), dp(8), dp(6), dp(8))
                    background = android.graphics.drawable.GradientDrawable(
                        android.graphics.drawable.GradientDrawable.Orientation.TOP_BOTTOM,
                        intArrayOf(0xF23F2517.toInt(), 0xF2191010.toInt())
                    ).apply { cornerRadius = dp(8).toFloat(); setStroke(dp(if (active) 2 else 1), if (active) gold else skin.tint) }
                }
                row.addView(card, LinearLayout.LayoutParams(0, -2, 1f).apply { setMargins(dp(3), dp(4), dp(3), dp(4)) })
                val image = ImageView(ctx).apply {
                    setImageResource(skin.sprite); scaleType = ImageView.ScaleType.FIT_CENTER
                    contentDescription = skin.title(); adjustViewBounds = false
                }
                card.addView(image, LinearLayout.LayoutParams(-1, dp(108)))
                fun label(value: String, size: Float, color: Int, min: Int, bold: Boolean = false) {
                    val textView = TextView(ctx).apply {
                        text = value; textSize = size; setTextColor(color); gravity = Gravity.CENTER
                        minHeight = dp(min); setPadding(dp(2), dp(3), dp(2), dp(3))
                        if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
                    }
                    card.addView(textView, LinearLayout.LayoutParams(-1, -2))
                }
                label(skin.title(), 14f, gold, 39, true)
                label(skin.rarity(), 12f, skin.tint, 23, true)
                label(skin.benefits(), 12f, Color.WHITE, 67)
                val price = if (skin.price == 0L) LanguageManager.tr("مجانية", "Free") else
                    String.format(Locale.US, "%,d", skin.price) + LanguageManager.tr(" ذهب", " Gold")
                label(price, 12f, gold, 25, true)
                val button = Button(ctx).apply {
                    text = when {
                        active -> LanguageManager.tr("مركبة", "Equipped")
                        owned -> LanguageManager.tr("تركيب", "Equip")
                        else -> LanguageManager.tr("شراء", "Buy")
                    }
                    setAllCaps(false); textSize = 12f; gravity = Gravity.CENTER; textAlignment = View.TEXT_ALIGNMENT_CENTER
                    setTextColor(if (active) 0xFF8CDF9B.toInt() else Color.WHITE)
                    setPadding(dp(3), 0, dp(3), 0); minWidth = 0; minimumWidth = 0
                    setBackgroundResource(R.drawable.bg_btn_gold_border)
                    isEnabled = !active
                }
                card.addView(button, LinearLayout.LayoutParams(-1, dp(44)))
                fun applySelection(allowPurchase: Boolean) {
                    if (activity.isFinishing || activity.isDestroyed) return
                    if (!GameState.buyOrEquipCastleSkin(skin, allowPurchase)) {
                        showGameMessage(activity, LanguageManager.tr("تعذر الشراء", "Purchase unavailable"),
                            if (GameState.totalGold < skin.price) LanguageManager.tr("الذهب غير كافٍ.", "Not enough gold.") else LanguageManager.tr("حاول مرة أخرى.", "Please try again."), R.drawable.ic_resource_gold)
                        return
                    }
                    if (activity is MainActivity) activity.refreshCastleSkin()
                    updateUI(activity)
                    GameState.saveGameData(activity)
                    populateCastleSkinGrid(activity, grid, inStore)
                }
                button.setOnClickListener {
                    SoundManager.playClick()
                    if (GameState.ownsCastleSkin(skin)) applySelection(false)
                    else if (GameState.totalGold < skin.price) showGameMessage(activity, LanguageManager.tr("الذهب غير كافٍ", "Not enough gold"), LanguageManager.tr("اجمع المزيد من الذهب لشراء هذه الزينة.", "Collect more gold to purchase this skin."), R.drawable.ic_resource_gold)
                    else showStyledChoiceDialog(activity, skin.title(),
                        LanguageManager.tr("هل تريد شراء هذه الزينة مقابل $price وتركيبها؟", "Purchase and equip this skin for $price?"),
                        LanguageManager.tr("شراء", "Buy"), LanguageManager.tr("إلغاء", "Cancel"), { applySelection(true) }, {})
                }
            }
        }
    }

    fun showSummoningTavernDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_summoning_tavern) 
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("قاعة الأساطير", "Hall of Legends")
        d.findViewById<TextView>(R.id.tvPremiumSummonTitle)?.text = LanguageManager.tr("استدعاء أسطوري", "Legendary Summon")
        d.findViewById<TextView>(R.id.tvPremiumSummonDesc)?.text = LanguageManager.tr("يستهلك 1 دعوة ملكية", "Consumes 1 Royal Summon")
        d.findViewById<Button>(R.id.btnSummonPremium)?.text = LanguageManager.tr("استدعاء", "Summon")
        d.findViewById<TextView>(R.id.tvAdSummonTitle)?.text = LanguageManager.tr("استدعاء مجاني", "Free Summon")
        d.findViewById<TextView>(R.id.tvAdSummonDesc)?.text = LanguageManager.tr("شاهد إعلان لجمع الشظايا", "Watch Ad to collect shards")
        d.findViewById<Button>(R.id.btnSummonAd)?.text = LanguageManager.tr("مشاهدة", "Watch")
        
        val tvMedals = d.findViewById<TextView>(R.id.tvSummonMedals)
        tvMedals?.text = LanguageManager.tr("دعوات ملكية: 0", "Royal Summons: 0").replace("0", "${GameState.summonMedals}")

        d.findViewById<Button>(R.id.btnSummonAd)?.setOnClickListener {
            SoundManager.playClick()
            showAdConfirmDialog(activity) {
                RewardedAdsManager.showRewardedAd(activity, onRewarded = {
                    GameState.addQuestProgress(QuestType.WATCH_ADS, 1)
                    val luckyHero = GameState.myHeroes[Random.nextInt(0, 4)]; val shardsCount = if (Random.nextInt(100) < 10) 2 else 1
                    luckyHero.shardsOwned += shardsCount; GameState.saveGameData(activity)
                    showGameMessage(activity, LanguageManager.tr("استدعاء ناجح!", "Successful Summon!"), LanguageManager.tr("حصلت على $shardsCount شظية لـ ${luckyHero.name}", "You got $shardsCount shards for ${luckyHero.name}"), R.drawable.ic_ui_tavern)
                }, onAdClosed = {}, rewardType = RewardedAdsManager.RewardType.HERO_SHARDS)
            }
        }

        d.findViewById<Button>(R.id.btnSummonPremium)?.setOnClickListener {
            SoundManager.playClick()
            if (GameState.summonMedals > 0) {
                GameState.summonMedals--; val luckyHero = GameState.myHeroes[Random.nextInt(2, GameState.myHeroes.size)]; val shardsCount = Random.nextInt(2, 5)
                luckyHero.shardsOwned += shardsCount
                if (Random.nextInt(100) < 1) { 
                    GameState.countVip8h++
                    showGameMessage(activity, LanguageManager.tr("استدعاء أسطوري!", "Legendary Summon!"), LanguageManager.tr("حصلت على $shardsCount شظية لـ ${luckyHero.name}\nوبطاقة VIP 8 ساعات!", "You got $shardsCount shards for ${luckyHero.name}\nand an 8h VIP Card!"), R.drawable.ic_item_legend_medal) 
                } else { 
                    showGameMessage(activity, LanguageManager.tr("استدعاء مبهر!", "Epic Summon!"), LanguageManager.tr("حصلت على $shardsCount شظايا لـ ${luckyHero.name}", "You got $shardsCount shards for ${luckyHero.name}"), R.drawable.ic_item_legend_medal) 
                }
                tvMedals?.text = LanguageManager.tr("دعوات ملكية: 0", "Royal Summons: 0").replace("0", "${GameState.summonMedals}")
                GameState.saveGameData(activity)
            } else showGameMessage(activity, LanguageManager.tr("عذراً", "Sorry"), LanguageManager.tr("لا تملك دعوات ملكية!", "You have no royal summons!"), R.drawable.ic_item_legend_medal)
        }
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("مغادرة", "Leave")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }

        d.setOnDismissListener {
            if (GameState.tutorialStep == 19 && activity is MainActivity) {
                GameState.tutorialStep = 20; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
    }

    private fun showAccountDialog(activity: Activity) {
        if (RewardedAdsManager.hasUnsettledRequest()) {
            showGameMessage(activity, LanguageManager.tr("الإعلان جارٍ", "Ad in progress"), LanguageManager.tr("يمكنك تغيير حسابك بعد انتهاء الإعلان.", "You can change your account after the ad finishes."), R.drawable.ic_settings_gear)
            return
        }
        val oldIdentity = PlayerSaveStorage.localIdentity(activity)
        val current = FirebaseAccountRepository.currentUser(activity)
        val signedIn = FirebaseAccountRepository.isRegisteredAccount(current)
        val cloudEnabled = FirebaseAccountRepository.canCloudSync(current)
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_account_menu)
        d.findViewById<TextView>(R.id.tvAccountMenuTitle)?.text = LanguageManager.tr("الحساب", "Account")
        d.findViewById<TextView>(R.id.tvAccountMenuBody)?.text = if (cloudEnabled)
            LanguageManager.tr("أنت مسجل الدخول. يُحفظ تقدمك تلقائيًا عند الاتصال بالإنترنت.", "You're signed in. Your progress is saved automatically when online.") + "\n" + current?.email.orEmpty()
        else if (signedIn) LanguageManager.tr("أكد بريدك الإلكتروني ثم سجّل الخروج والدخول مرة أخرى لتفعيل الحفظ السحابي.", "Verify your email, then sign out and sign in again to enable cloud saving.")
        else LanguageManager.tr("تقدمك محفوظ على هذا الجهاز. سجّل الدخول لحفظ تقدمك عبر الإنترنت.", "Your progress is saved on this device. Sign in to save it online.")
        val google = d.findViewById<Button>(R.id.btnAccountMenuGoogle)
        val guest = d.findViewById<Button>(R.id.btnAccountMenuGuest)
        val close = d.findViewById<Button>(R.id.btnAccountMenuClose)
        val email = d.findViewById<Button>(R.id.btnAccountMenuEmail)
        email?.text = LanguageManager.tr("تسجيل الدخول بالبريد الإلكتروني", "Sign in with email")
        email?.visibility = if (signedIn) View.GONE else View.VISIBLE
        google?.text = LanguageManager.tr("تسجيل الدخول بحساب جوجل", "Sign in with Google")
        google?.visibility = if (signedIn) View.GONE else View.VISIBLE
        guest?.text = LanguageManager.tr("تسجيل الخروج", "Sign out")
        guest?.visibility = if (current != null) View.VISIBLE else View.GONE
        close?.apply { text = LanguageManager.tr("إغلاق", "Close"); setOnClickListener { d.dismiss() } }
        val spinner = d.findViewById<ProgressBar>(R.id.pbAccountMenu)
        fun lock(locked: Boolean) {
            google?.isEnabled = !locked; email?.isEnabled = !locked; guest?.isEnabled = !locked; close?.isEnabled = !locked
            d.setCancelable(!locked)
            spinner?.visibility = if (locked) View.VISIBLE else View.GONE
        }
        fun openCity() {
            d.dismiss()
            val intent = Intent(activity, MainActivity::class.java).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK) }
            activity.startActivity(intent)
            activity.finish()
        }
        fun saveAndTransition(action: () -> Unit) {
            if (GameState.savesSuppressedForDeletion || RewardedAdsManager.hasUnsettledRequest()) return
            lock(true)
            GameState.saveGameData(activity) { saved -> activity.runOnUiThread {
                if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                if (!saved) { lock(false); showGameMessage(activity, LanguageManager.tr("تعذرت العملية", "Couldn't continue"), LanguageManager.tr("حاول مرة أخرى. تقدمك لم يُحذف.", "Please try again. Your progress has not been deleted."), R.drawable.ic_settings_gear) }
                else { GameState.beginIdentityTransition(); CloudSaveRepository.cancelPendingForIdentity(activity, oldIdentity); action() }
            } }
        }
        fun finishSignIn(error: Exception?, showError: Boolean = true) {
            if (activity.isFinishing || activity.isDestroyed) return
            val signed = FirebaseAccountRepository.currentUser(activity)
            if (error != null || signed == null || !FirebaseAccountRepository.canCloudSync(signed)) {
                GameState.cancelIdentityTransition(); lock(false)
                if (showError && !AccountMessages.cancelled(error)) showGameMessage(activity, AccountMessages.signInTitle(), AccountMessages.signInError(error), R.drawable.ic_settings_gear)
                return
            }
            PlayerSaveStorage.recordGuestForGoogle(activity, oldIdentity, signed.uid)
            PlayerSaveStorage.activateIdentity(activity, signed.uid)
            activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit()
                .putBoolean("STARTUP_ACCOUNT_CHOICE_DONE", true).putBoolean("GUEST_AUTH_OPT_OUT", false).commit()
            openCity()
        }
        google?.setOnClickListener {
            SoundManager.playClick(); saveAndTransition {
                GoogleSignInFlow.signIn(activity) { error -> activity.runOnUiThread { finishSignIn(error) } }
            }
        }
        email?.setOnClickListener {
            SoundManager.playClick(); saveAndTransition {
                try {
                    showStartupEmailDialog(activity) { success ->
                        if (success) finishSignIn(null) else { GameState.cancelIdentityTransition(); lock(false) }
                    }
                } catch (error: Exception) {
                    android.util.Log.e("BTTAccount", "Could not open email form", error)
                    GameState.cancelIdentityTransition(); lock(false)
                    android.widget.Toast.makeText(activity, AccountMessages.signInError(error), android.widget.Toast.LENGTH_SHORT).show()
                }
            }
        }
        guest?.setOnClickListener {
            SoundManager.playClick(); saveAndTransition {
                // A best-effort final sync, only if the server copy was already checked.
                fun leave() {
                    FirebaseAccountRepository.signOut(activity)
                    PlayerSaveStorage.activateIdentity(activity, PlayerSaveStorage.localGuestIdentity(activity))
                    activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit()
                        .putBoolean("STARTUP_ACCOUNT_CHOICE_DONE", true).putBoolean("GUEST_AUTH_OPT_OUT", true).commit()
                    openCity()
                }
                if (cloudEnabled && !CloudSaveRepository.needsServerCheck(activity, oldIdentity)) {
                    CloudSaveRepository.save(activity) { error -> activity.runOnUiThread {
                        if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                        if (error == null) leave() else {
                            GameState.cancelIdentityTransition(); lock(false)
                            showStyledChoiceDialog(activity, LanguageManager.tr("تعذر مزامنة التقدم", "Couldn't sync progress"),
                                LanguageManager.tr("تقدمك محفوظ على هذا الجهاز. قد لا يظهر آخر تقدمك على الأجهزة الأخرى إذا سجلت الخروج الآن.", "Your progress is saved on this device. Your latest progress may not appear on other devices if you sign out now."),
                                LanguageManager.tr("تسجيل الخروج", "Sign out"), LanguageManager.tr("إلغاء", "Cancel"),
                                onConfirm = { GameState.beginIdentityTransition(); leave() }, onCancel = {})
                        }
                    } }
                } else leave()
            }
        }
        d.show()
    }

    fun showStartupCloudChoice(activity: Activity, title: String, message: String, confirm: String, cancel: String, onConfirm: () -> Unit, onCancel: () -> Unit) {
        if (!activity.isFinishing && !activity.isDestroyed) showStyledChoiceDialog(activity, title, message, confirm, cancel, onConfirm, onCancel, false)
    }

    private fun showStyledChoiceDialog(activity: Activity, title: String, message: String, confirm: String, cancel: String, onConfirm: () -> Unit, onCancel: () -> Unit, cancelable: Boolean = true) {
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_choice_custom)
        d.setCancelable(cancelable)
        d.findViewById<TextView>(R.id.tvChoiceTitle)?.text = title
        d.findViewById<TextView>(R.id.tvChoiceBody)?.text = message
        d.findViewById<Button>(R.id.btnChoiceConfirm)?.apply { text = confirm; setOnClickListener { d.dismiss(); onConfirm() } }
        d.findViewById<Button>(R.id.btnChoiceCancel)?.apply { text = cancel; setOnClickListener { d.dismiss(); onCancel() } }
        d.show()
    }

    private fun showStyledMessageDialog(activity: Activity, title: String, message: String, onClose: () -> Unit) {
        showStyledChoiceDialog(activity, title, message, LanguageManager.tr("حسنًا", "OK"), LanguageManager.tr("إغلاق", "Close"), onClose, onClose)
    }

    fun showSettingsDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_settings)
        listOf(R.id.btnToggleMusic, R.id.btnToggleSfx, R.id.btnToggleLanguage, R.id.btnGameGuide,
            R.id.btnContactSupport, R.id.btnPrivacyPolicy, R.id.btnAccount, R.id.btnAdsPrivacy,
            R.id.btnDeleteAccount, R.id.btnClose).forEach { id ->
            d.findViewById<Button>(id)?.apply {
                gravity = Gravity.CENTER
                textAlignment = View.TEXT_ALIGNMENT_CENTER
                setAllCaps(false)
            }
        }

        val prefs = activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        var isMusicOn = prefs.getBoolean("MUSIC", true); var isSfxOn = prefs.getBoolean("SFX", true)
        val btnMusic = d.findViewById<Button>(R.id.btnToggleMusic); val btnSfx = d.findViewById<Button>(R.id.btnToggleSfx)

        fun updateButtonState(btn: Button?, isOn: Boolean) { 
            if (isOn) { 
                btn?.text = LanguageManager.tr("مفعل", "ON")
                btn?.setTextColor(Color.parseColor("#2ECC71")) 
            } else { 
                btn?.text = LanguageManager.tr("معطل", "OFF")
                btn?.setTextColor(Color.parseColor("#FF5252")) 
            } 
        }
        updateButtonState(btnMusic, isMusicOn); updateButtonState(btnSfx, isSfxOn)

        btnMusic?.setOnClickListener { SoundManager.playClick(); isMusicOn = !isMusicOn; prefs.edit().putBoolean("MUSIC", isMusicOn).apply(); updateButtonState(btnMusic, isMusicOn); SoundManager.updateSettings(isMusicOn, isSfxOn) }
        btnSfx?.setOnClickListener { SoundManager.playClick(); isSfxOn = !isSfxOn; prefs.edit().putBoolean("SFX", isSfxOn).apply(); updateButtonState(btnSfx, isSfxOn); SoundManager.updateSettings(isMusicOn, isSfxOn) }
        
        val btnLanguage = d.findViewById<Button>(R.id.btnToggleLanguage)
        val tvCurrentLangLabel = d.findViewById<TextView>(R.id.tvLanguageLabel)
        
        fun refreshSettingsTexts() {
            d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("الإعدادات", "Settings")
            d.findViewById<TextView>(R.id.tvMusicLabel)?.text = LanguageManager.tr("الموسيقى الملحمية", "Epic Music")
            d.findViewById<TextView>(R.id.tvSfxLabel)?.text = LanguageManager.tr("المؤثرات الصوتية", "Sound Effects")
            tvCurrentLangLabel?.text = LanguageManager.tr("اللغة", "Language")
            btnLanguage?.text = if (LanguageManager.currentLang == "en") "English" else "العربية"
            
            d.findViewById<Button>(R.id.btnGameGuide)?.text = LanguageManager.tr("📖 الدليل", "📖 Guide")
            d.findViewById<Button>(R.id.btnContactSupport)?.text = LanguageManager.tr("📞 الدعم", "📞 Support")
            d.findViewById<Button>(R.id.btnPrivacyPolicy)?.text = LanguageManager.tr("🔒 الخصوصية", "🔒 Privacy")
            d.findViewById<Button>(R.id.btnAccount)?.text = if (FirebaseAccountRepository.isRegisteredAccount(FirebaseAccountRepository.currentUser(activity))) LanguageManager.tr("الحساب", "Account") else LanguageManager.tr("تسجيل الدخول", "Sign in")
            d.findViewById<Button>(R.id.btnDeleteAccount)?.text = LanguageManager.tr("حذف الحساب والبيانات", "Delete Account and Data")
            d.findViewById<Button>(R.id.btnAdsPrivacy)?.text = LanguageManager.tr("خصوصية الإعلانات", "Ad privacy settings")
            d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إغلاق", "Close")
            d.findViewById<TextView>(R.id.tvCopyright)?.text = LanguageManager.tr("جميع الحقوق محفوظة ZEEKO ORG ©", "All Rights Reserved ZEEKO ORG ©")
            
            updateButtonState(btnMusic, isMusicOn)
            updateButtonState(btnSfx, isSfxOn)
        }
        refreshSettingsTexts()

        btnLanguage?.setOnClickListener {
            SoundManager.playClick()
            val nextLang = if (LanguageManager.currentLang == "en") "ar" else "en"
            LanguageManager.setLanguage(activity, nextLang)
            GameState.refreshTranslations()
            refreshSettingsTexts()
            
            if (activity is MainActivity) {
                activity.applyLanguageTexts()
                activity.updateHudUI()
            } else if (activity is BattlefieldActivity) {
                activity.applyLanguageTexts(); activity.updateHudUI()
            } else if (activity is ArenaActivity) {
                activity.applyLanguageTexts()
            } else if (activity is PalaceActivity) {
                activity.applyLanguageTexts(); activity.updateHudUI()
            }
        }

        d.findViewById<Button>(R.id.btnGameGuide)?.setOnClickListener { 
            SoundManager.playClick()
            d.dismiss()
            showCustomInfoDialog(
                activity, 
                LanguageManager.tr("دليل الإمبراطورية", "Empire Guide"), 
                LanguageManager.tr(
                    "أهلاً بك في كسر العروش!\n\n• المدينة: هنا تبني جيشك وتطور مبانيك الأساسية لزيادة قوتك.\n• الأبطال: قادة جيوشك، يمكنك ترقيتهم بجمع الشظايا من قاعة الأساطير.\n• الساحة: واجه خصومًا محاكيين وتقدم في التصنيف لتحصل على الجوائز الأسبوعية.\n• المعارك: أرسل فيالقك للهجوم على القلاع المجاورة أو جمع الموارد.\n• دار الشفاء: لا تنسَ علاج جنودك الجرحى بعد كل معركة لتجنب خسارتهم.\n\nتذكر أن الحفظ يتم تلقائياً باستمرار لضمان عدم ضياع تقدمك.",
                    "Welcome to Break the Thrones!\n\n• City: Build your army and upgrade your buildings to expand your might.\n• Heroes: Leaders of your legions; upgrade them with shards from the Tavern.\n• Arena: Face simulated opponents and climb the local ranking for weekly rewards.\n• Battlefield: Dispatch legions to invade hostile castles or gather resources.\n• Hospital: Treat your wounded troops after battle to prevent casualties.\n\nProgress is auto-saved continuously."
                )
            ) 
        }
        
        d.findViewById<Button>(R.id.btnContactSupport)?.setOnClickListener { 
            SoundManager.playClick()
            d.dismiss()
            val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:support@zeekoltd.com")).apply {
                putExtra(Intent.EXTRA_SUBJECT, LanguageManager.tr("كسر العروش – الدعم", "Break the Thrones – Support"))
            }
            try {
                if (intent.resolveActivity(activity.packageManager) == null) throw android.content.ActivityNotFoundException()
                activity.startActivity(Intent.createChooser(intent, LanguageManager.tr("إرسال رسالة للدعم", "Email support")))
            } catch (_: android.content.ActivityNotFoundException) {
                val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Support email", "support@zeekoltd.com"))
                showGameMessage(activity, LanguageManager.tr("البريد غير متاح", "Email app unavailable"), LanguageManager.tr("تم نسخ support@zeekoltd.com. أرسِل رسالتك من تطبيق البريد.", "support@zeekoltd.com was copied. Send your message from an email app."), R.drawable.ic_settings_gear)
            }
        }
        
        d.findViewById<Button>(R.id.btnPrivacyPolicy)?.setOnClickListener { 
            SoundManager.playClick()
            val url = "https://zeekoltd.com/privacy-policy/break-the-thrones/"
            try {
                val builder = CustomTabsIntent.Builder()
                builder.setShowTitle(true)
                val customTabsIntent = builder.build()
                customTabsIntent.launchUrl(activity, Uri.parse(url))
            } catch (e: Exception) {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                activity.startActivity(intent)
            }
        }

        d.findViewById<Button>(R.id.btnAdsPrivacy)?.setOnClickListener {
            SoundManager.playClick()
            showAdPrivacyChoiceDialog(activity, isInitial = false) { }
        }
        d.findViewById<Button>(R.id.btnAccount)?.setOnClickListener {
            SoundManager.playClick()
            d.dismiss()
            activity.window.decorView.post {
                if (activity.isFinishing || activity.isDestroyed) return@post
                try { showAccountDialog(activity) }
                catch (error: Exception) {
                    android.util.Log.e("BTTAccount", "Could not open account window", error)
                    android.widget.Toast.makeText(activity, LanguageManager.tr("تعذر فتح الحساب. حاول مرة أخرى.", "Couldn't open your account. Try again."), android.widget.Toast.LENGTH_SHORT).show()
                }
            }
        }
        d.findViewById<Button>(R.id.btnDeleteAccount)?.setOnClickListener {
            SoundManager.playClick()
            showStyledChoiceDialog(activity, LanguageManager.tr("حذف الحساب والبيانات؟", "Delete account and data?"), LanguageManager.tr(
                "سيُحذف حسابك في اللعبة وتقدمك المحفوظ على الجهاز والإنترنت. لن يُحذف حسابك في جوجل. قد نحتفظ بمعرّف تقني لمنع استرجاع البيانات المحذوفة. لا يمكن التراجع عن الحذف.",
                "Your game account and progress on this device and online will be deleted. Your Google account will not be deleted. A technical identifier may be retained to prevent deleted data from returning. This cannot be undone."
            ), LanguageManager.tr("حذف ومتابعة", "Delete and continue"), LanguageManager.tr("إلغاء", "Cancel"), {
                    val identity = PlayerSaveStorage.localIdentity(activity)
                    val avatar = GameState.selectedAvatarUri
                    var remoteDeletionStarted = false
                    GameState.savesSuppressedForDeletion = true
                    fun stopWithError(error: Exception?) {
                        if (!remoteDeletionStarted) GameState.savesSuppressedForDeletion = false
                        activity.runOnUiThread { showStyledMessageDialog(activity,
                            LanguageManager.tr("لم يكتمل الحذف", "Deletion did not complete"),
                            AccountMessages.signInError(error) + if (remoteDeletionStarted) LanguageManager.tr("\nتعذر إكمال الحذف. حاول مرة أخرى أو تواصل مع الدعم.", "\nDeletion is incomplete. Try again or contact support.") else "") { } }
                    }
                    fun finishDeletion(error: Exception?) {
                        if (error != null) { stopWithError(error); return }
                        activity.runOnUiThread {
                            GameState.beginIdentityTransition()
                            val removed = PlayerSaveStorage.deleteLocalIdentity(activity, identity, avatar)
                            LocalNotificationManager.cancelForIdentity(activity, identity)
                            GameState.selectedAvatarUri = null
                            val settings = activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
                            FirebaseAccountRepository.signOut(activity)
                            PlayerSaveStorage.activateIdentity(activity, PlayerSaveStorage.localGuestIdentity(activity))
                            settings.edit().remove("DELETE_PENDING_UID").putBoolean("GUEST_AUTH_OPT_OUT", true).putBoolean("STARTUP_ACCOUNT_CHOICE_DONE", false).commit()
                            GameState.savesSuppressedForDeletion = false
                            if (!removed) { showStyledMessageDialog(activity, LanguageManager.tr("أُزيل الحساب من الخادم", "Account removed from server"), LanguageManager.tr("تعذر مسح بعض الملفات المحلية. لم تُنقل هذه الملفات إلى الضيف. تواصل مع الدعم مع ذكر وقت العملية.", "Some local files could not be cleared. They were not copied to the guest. Contact support with the time of this attempt.")) { activity.recreate() }; return@runOnUiThread }
                            val launch = Intent(activity, SplashActivity::class.java).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK) }
                            activity.startActivity(launch)
                            activity.finishAffinity()
                        }
                    }
                    val user = FirebaseAccountRepository.currentUser(activity)
                    if (user == null) {
                        val removed = PlayerSaveStorage.deleteLocalIdentity(activity, identity, avatar)
                        if (removed) {
                            GameState.beginIdentityTransition()
                            LocalNotificationManager.cancelForIdentity(activity, identity)
                            GameState.selectedAvatarUri = null
                            PlayerSaveStorage.activateIdentity(activity, PlayerSaveStorage.localGuestIdentity(activity))
                            activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit().putBoolean("GUEST_AUTH_OPT_OUT", true).putBoolean("STARTUP_ACCOUNT_CHOICE_DONE", false).commit()
                            val launch = Intent(activity, SplashActivity::class.java).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK) }
                            activity.startActivity(launch); activity.finishAffinity()
                        } else stopWithError(IllegalStateException("Could not clear local guest data."))
                    } else {
                        val providers = user.providerData.map { it.providerId }.toSet()
                        fun afterReauthentication(error: Exception?) {
                            if (error != null) { stopWithError(error); return }
                            remoteDeletionStarted = true
                            activity.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).edit().putString("DELETE_PENDING_UID", user.uid).commit()
                            FirebaseAccountRepository.deleteAccount(activity, ::finishDeletion)
                        }
                        when {
                            "password" in providers -> {
                                val authDialog = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
                                authDialog.setContentView(R.layout.dialog_delete_reauth)
                                authDialog.findViewById<TextView>(R.id.tvDeleteReauthTitle)?.text = LanguageManager.tr("تحقق من هويتك", "Verify your identity")
                                val email = authDialog.findViewById<EditText>(R.id.etDeleteEmail)?.apply { setText(user.email.orEmpty()); hint = LanguageManager.tr("البريد الإلكتروني", "Email") }
                                val password = authDialog.findViewById<EditText>(R.id.etDeletePassword)?.apply { hint = LanguageManager.tr("كلمة المرور للتأكيد", "Password to verify") }
                                authDialog.findViewById<Button>(R.id.btnDeleteReauthConfirm)?.apply { text = LanguageManager.tr("تحقق ثم احذف", "Verify and delete"); setOnClickListener { FirebaseAccountRepository.reauthenticatePassword(activity, email?.text?.toString().orEmpty(), password?.text?.toString().orEmpty(), ::afterReauthentication); authDialog.dismiss() } }
                                authDialog.findViewById<Button>(R.id.btnDeleteReauthCancel)?.apply { text = LanguageManager.tr("إلغاء", "Cancel"); setOnClickListener { GameState.savesSuppressedForDeletion = false; authDialog.dismiss() } }
                                authDialog.setOnCancelListener { GameState.savesSuppressedForDeletion = false }
                                authDialog.show()
                            }
                            "google.com" in providers -> GoogleSignInFlow.reauthenticate(activity, ::afterReauthentication)
                            user.isAnonymous -> FirebaseAccountRepository.deleteAccount(activity, ::finishDeletion)
                            else -> stopWithError(IllegalStateException("This sign-in provider cannot reauthenticate here. Contact support to complete deletion."))
                        }
                    }
                }, {})
        }

        d.findViewById<View>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        EdgeToEdgeImmersive.showSettings(activity, d)
    }


    fun showCustomInfoDialog(context: Context, title: String, content: String) {
        SoundManager.playWindowOpen()
        val d = GameDialog(context, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_info_custom)

        d.findViewById<TextView>(R.id.tvInfoTitle)?.text = title
        
        val scrollView = d.findViewById<View>(R.id.scrollViewText)
        val tvBody = d.findViewById<TextView>(R.id.tvInfoBody)

        scrollView?.visibility = View.VISIBLE
        tvBody?.text = content

        val btnClose = d.findViewById<Button>(R.id.btnInfoClose)
        btnClose?.text = LanguageManager.tr("إغلاق", "Close")
        btnClose?.setOnClickListener { 
            SoundManager.playClick()
            d.dismiss() 
        }
        d.show()
    }

    fun showWeaponsDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_weapons)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("ورشة الحدادة", "Blacksmith Workshop")
        d.findViewById<TextView>(R.id.tvWeaponsInfo)?.text = LanguageManager.tr("اصنع وطوّر الأسلحة الأسطورية لتعزيز قوة الفيلق!", "Forge and upgrade legendary weapons to boost your legion's power!")
        d.findViewById<Button>(R.id.btnClose)?.apply {
            text = LanguageManager.tr("إغلاق", "Close")
            setOnClickListener { SoundManager.playClick(); d.dismiss() }
        }
        
        val container = d.findViewById<LinearLayout>(R.id.layoutWeaponsContainer)
        val handler = Handler(Looper.getMainLooper())
        container?.let { populateWeapons(activity, it, handler, false) }
        d.setOnDismissListener { handler.removeCallbacksAndMessages(null) }
        d.show()
    }

    private fun populateWeapons(activity: Activity, container: LinearLayout, handler: Handler, inStore: Boolean) {
        val inflater = LayoutInflater.from(activity)

        container.removeAllViews()
            
        GameState.arsenal.forEach { weapon ->
            val view = inflater.inflate(R.layout.item_weapon, container, false)
            val imgIcon = view.findViewById<ImageView>(R.id.imgWeaponIcon); imgIcon.setImageResource(weapon.iconResId)
            val tvWeaponName = view.findViewById<TextView>(R.id.tvWeaponName)
            val tvWeaponPower = view.findViewById<TextView>(R.id.tvWeaponPower)
            val tvWeaponCost = view.findViewById<TextView>(R.id.tvWeaponCost)
            val btnAction = view.findViewById<Button>(R.id.btnUpgradeWeapon)
            if (inStore) {
                view.setBackgroundResource(R.drawable.bg_store_card)
                btnAction.gravity = Gravity.CENTER
                btnAction.textAlignment = View.TEXT_ALIGNMENT_CENTER
                btnAction.setAllCaps(false)
                btnAction.includeFontPadding = true
                val dp = activity.resources.displayMetrics.density
                btnAction.minHeight = (44 * dp + .5f).toInt()
                btnAction.layoutParams = btnAction.layoutParams.apply { height = ViewGroup.LayoutParams.WRAP_CONTENT }
                val pad = (4 * dp + .5f).toInt()
                btnAction.setPadding(pad, pad, pad, pad)
            }

            fun updateWeaponItemUI() {
                val rarityName = when(weapon.rarity) { 
                    Rarity.COMMON -> LanguageManager.tr("شائع", "Common")
                    Rarity.RARE -> LanguageManager.tr("نادر", "Rare")
                    Rarity.LEGENDARY -> LanguageManager.tr("أسطوري", "Legendary")
                }
                val rarityColor = when(weapon.rarity) { Rarity.COMMON -> "#BDC3C7"; Rarity.RARE -> "#3498DB"; Rarity.LEGENDARY -> "#9B59B6" }
                
                tvWeaponName.apply { 
                    text = LanguageManager.tr("${weapon.name} (مستوى ${weapon.level})", "${weapon.name} (Lv. ${weapon.level})")
                    setTextColor(Color.parseColor(rarityColor)) 
                }
                
                val atkBuffPercent = (weapon.getCurrentAttackBuff() * 100).toInt()
                val defBuffPercent = (weapon.getCurrentDefenseBuff() * 100).toInt()
                tvWeaponPower.text = LanguageManager.tr("هجوم: +$atkBuffPercent% | دفاع: +$defBuffPercent%", "ATK: +$atkBuffPercent% | DEF: +$defBuffPercent%")
                
                tvWeaponCost.text = LanguageManager.tr("التكلفة: ${formatResourceNumber(weapon.getCostIron())} حديد + ${formatResourceNumber(weapon.getCostGold())} ذهب", "Cost: ${formatResourceNumber(weapon.getCostIron())} Iron + ${formatResourceNumber(weapon.getCostGold())} Gold")
                
                if (weapon.isUpgrading) {
                    val remaining = weapon.upgradeEndTime - System.currentTimeMillis()
                    if (remaining > 0) {
                        btnAction.text = formatTimeMillis(remaining); btnAction.setTextColor(Color.parseColor("#F4D03F"))
                        
                        btnAction.setOnClickListener { 
                            SoundManager.playClick()
                            showSpeedupDialog(activity, null, weapon) 
                        }
                        
                        handler.removeCallbacksAndMessages(weapon.id)
                        handler.postDelayed({ updateWeaponItemUI() }, weapon.id, 1000)
                    } else { 
                        weapon.isUpgrading = false; weapon.level++; GameState.calculatePower(); GameState.saveGameData(activity)
                        updateWeaponItemUI() 
                    }
                } else {
                    btnAction.text = if (weapon.isOwned) LanguageManager.tr("ترقية", "Upgrade") else LanguageManager.tr("صناعة", "Forge")
                    btnAction.setTextColor(Color.WHITE)
                    
                    btnAction.setOnClickListener {
                        val costIron = weapon.getCostIron()
                        val costGold = weapon.getCostGold()
                        
                        if (GameState.totalIron >= costIron && GameState.totalGold >= costGold) {
                            SoundManager.playBlacksmith()
                            GameState.totalIron -= costIron; GameState.totalGold -= costGold
                            
                            weapon.isOwned = true
                            weapon.isUpgrading = true
                            weapon.totalUpgradeTime = weapon.getUpgradeTimeSeconds() * 1000
                            weapon.upgradeEndTime = System.currentTimeMillis() + weapon.totalUpgradeTime
                            
                            GameState.addQuestProgress(QuestType.UPGRADE_WEAPON, 1)

                            updateUI(activity)
                            GameState.saveGameData(activity)
                            
                            updateWeaponItemUI()
                            
                            LocalNotificationManager.scheduleEvent(activity, 5000 + weapon.id, "weapon_forging", weapon.name, delayMillis = weapon.totalUpgradeTime)
                        } else { 
                            SoundManager.playClick()
                            showGameMessage(activity, LanguageManager.tr("موارد غير كافية", "Insufficient Resources"), LanguageManager.tr("تنقصك الموارد لصناعة أو ترقية السلاح!", "Not enough resources to forge or upgrade weapon!"), R.drawable.ic_resource_iron) 
                        }
                    }
                }
            }
            
            updateWeaponItemUI()
            container.addView(view)
        }
    }

    fun showHeroSelectorDialog(activity: Activity, onSelected: (Hero) -> Unit) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_quests) 
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("اختر بطلاً", "Select a Hero")
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إغلاق", "Close")
        val container = d.findViewById<LinearLayout>(R.id.layoutQuestsContainer); container?.removeAllViews()

        val availableHeroes = GameState.myHeroes.filter { it.isUnlocked }
        if (availableHeroes.isEmpty()) {
            val tv = TextView(activity).apply { text = LanguageManager.tr("لا أبطال متاحين!", "No heroes available!"); setTextColor(Color.GRAY); textSize = 14f; setPadding(20,20,20,20) }
            container?.addView(tv)
        } else {
            availableHeroes.forEach { hero ->
                val btn = Button(activity).apply {
                    val statusText = if (GameState.isHeroBusy(hero.id)) LanguageManager.tr(" (مشغول)", " (Busy)") else ""
                    val atkBuffPercent = (hero.getCurrentAttackBuff() * 100).toInt()
                    text = "${hero.name} (${LanguageManager.tr("هجوم", "ATK")} +$atkBuffPercent%)$statusText"
                    
                    if (GameState.isHeroBusy(hero.id)) {
                        setTextColor(Color.GRAY); setBackgroundResource(R.drawable.bg_inner_frame)
                    } else {
                        setTextColor(Color.WHITE); setBackgroundResource(R.drawable.bg_btn_gold_border)
                        setOnClickListener { SoundManager.playClick(); onSelected(hero); d.dismiss() }
                    }
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 10, 0, 10) }
                }
                container?.addView(btn)
            }
        }
        d.findViewById<View>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    fun showWeaponSelectorDialog(activity: Activity, onSelected: (Weapon) -> Unit) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_quests) 
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("اختر سلاحاً", "Select a Weapon")
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إغلاق", "Close")
        val container = d.findViewById<LinearLayout>(R.id.layoutQuestsContainer); container?.removeAllViews()

        val availableWeapons = GameState.arsenal.filter { it.isOwned } 
        if (availableWeapons.isEmpty()) {
            val tv = TextView(activity).apply { text = LanguageManager.tr("لا أسلحة متاحة!", "No weapons available!"); setTextColor(Color.GRAY); textSize = 14f; setPadding(20,20,20,20) }
            container?.addView(tv)
        } else {
            availableWeapons.forEach { weapon ->
                val btn = Button(activity).apply {
                    val statusText = if (GameState.isWeaponBusy(weapon.id)) LanguageManager.tr(" (مشغول)", " (Busy)") else ""
                    val atkBuffPercent = (weapon.getCurrentAttackBuff() * 100).toInt()
                    text = "${weapon.name} (${LanguageManager.tr("هجوم", "ATK")} +$atkBuffPercent%)$statusText"
                    
                    if (GameState.isWeaponBusy(weapon.id)) {
                        setTextColor(Color.GRAY); setBackgroundResource(R.drawable.bg_inner_frame)
                    } else {
                        setTextColor(Color.WHITE); setBackgroundResource(R.drawable.bg_btn_gold_border)
                        setOnClickListener { SoundManager.playClick(); onSelected(weapon); d.dismiss() }
                    }
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { setMargins(0, 10, 0, 10) }
                }
                container?.addView(btn)
            }
        }
        d.findViewById<View>(R.id.btnClose)?.setOnClickListener { SoundManager.playClick(); d.dismiss() }
        d.show()
    }

    fun showFormationDialog(activity: Activity) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_formation)
        
        d.findViewById<TextView>(R.id.tvDialogTitle)?.text = LanguageManager.tr("تجهيز الفيلق الملكي (الدفاع/الهجوم)", "Prepare Royal Legion (Def/Atk)")
        d.findViewById<TextView>(R.id.tvHeroesLabel)?.text = LanguageManager.tr("أبطال الفيلق", "Legion Heroes")
        d.findViewById<TextView>(R.id.tvLockHero2)?.text = LanguageManager.tr("قلعة 5", "Castle 5")
        d.findViewById<TextView>(R.id.tvLockHero3)?.text = LanguageManager.tr("قلعة 10", "Castle 10")
        d.findViewById<TextView>(R.id.tvLockHero4)?.text = LanguageManager.tr("قلعة 15", "Castle 15")
        d.findViewById<TextView>(R.id.tvWeaponsLabel)?.text = LanguageManager.tr("ترسانة الفيلق (الأسلحة)", "Legion Arsenal (Weapons)")
        d.findViewById<TextView>(R.id.tvLockWeapon2)?.text = LanguageManager.tr("قلعة 5", "Castle 5")
        d.findViewById<TextView>(R.id.tvLockWeapon3)?.text = LanguageManager.tr("قلعة 10", "Castle 10")
        d.findViewById<TextView>(R.id.tvLockWeapon4)?.text = LanguageManager.tr("قلعة 15", "Castle 15")
        d.findViewById<TextView>(R.id.tvTroopsTitle)?.text = LanguageManager.tr("قوات الفيلق الأساسية", "Basic Legion Troops")
        d.findViewById<TextView>(R.id.tvInfantryLabel)?.text = LanguageManager.tr("المشاة 🛡️", "Infantry 🛡️")
        d.findViewById<TextView>(R.id.tvCavalryLabel)?.text = LanguageManager.tr("الفرسان 🐎", "Cavalry 🐎")
        d.findViewById<Button>(R.id.btnSaveFormation)?.text = LanguageManager.tr("موافق", "OK")
        d.findViewById<Button>(R.id.btnClose)?.text = LanguageManager.tr("إلغاء الأمر", "Cancel Order")
        
        val castleLevel = GameState.myPlots.find { it.idCode == "CASTLE" }?.level ?: 1
        val tvPower = d.findViewById<TextView>(R.id.tvFormationPower)

        d.findViewById<SeekBar>(R.id.seekFormationInfantry)?.visibility = View.GONE
        d.findViewById<TextView>(R.id.tvFormationInfantryMax)?.visibility = View.GONE
        d.findViewById<TextView>(R.id.tvFormationInfantrySelected)?.visibility = View.GONE
        d.findViewById<SeekBar>(R.id.seekFormationCavalry)?.visibility = View.GONE
        d.findViewById<TextView>(R.id.tvFormationCavalryMax)?.visibility = View.GONE
        d.findViewById<TextView>(R.id.tvFormationCavalrySelected)?.visibility = View.GONE
        
        val tvInfo = d.findViewById<TextView>(R.id.tvDialogInfo)
        if (tvInfo != null) tvInfo.text = LanguageManager.tr("اختر قادة الدفاع والأسلحة.\nالمدينة محمية بكل الجنود السالمين المتواجدين فيها تلقائياً.", "Choose defense heroes and weapons.\nThe city is defended automatically by all available healthy troops.")

        val heroSlots = listOf(Triple(d.findViewById<FrameLayout>(R.id.slotHero1), d.findViewById<ImageView>(R.id.imgHero1), d.findViewById<ImageView>(R.id.imgAddHero1)), Triple(d.findViewById<FrameLayout>(R.id.slotHero2), d.findViewById<ImageView>(R.id.imgHero2), d.findViewById<ImageView>(R.id.imgAddHero2)), Triple(d.findViewById<FrameLayout>(R.id.slotHero3), d.findViewById<ImageView>(R.id.imgHero3), d.findViewById<ImageView>(R.id.imgAddHero3)), Triple(d.findViewById<FrameLayout>(R.id.slotHero4), d.findViewById<ImageView>(R.id.imgHero4), d.findViewById<ImageView>(R.id.imgAddHero4)))
        val lockHeroes = listOf(null, d.findViewById<View>(R.id.layoutLockHero2), d.findViewById<View>(R.id.layoutLockHero3), d.findViewById<View>(R.id.layoutLockHero4))
        val weaponSlots = listOf(Triple(d.findViewById<FrameLayout>(R.id.slotWeapon1), d.findViewById<ImageView>(R.id.imgWeapon1), d.findViewById<ImageView>(R.id.imgAddWeapon1)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon2), d.findViewById<ImageView>(R.id.imgWeapon2), d.findViewById<ImageView>(R.id.imgAddWeapon2)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon3), d.findViewById<ImageView>(R.id.imgWeapon3), d.findViewById<ImageView>(R.id.imgAddWeapon3)), Triple(d.findViewById<FrameLayout>(R.id.slotWeapon4), d.findViewById<ImageView>(R.id.imgWeapon4), d.findViewById<ImageView>(R.id.imgAddWeapon4)))
        val lockWeapons = listOf(null, d.findViewById<View>(R.id.layoutLockWeapon2), d.findViewById<View>(R.id.layoutLockWeapon3), d.findViewById<View>(R.id.layoutLockWeapon4))
        val unlockLevels = listOf(1, 5, 10, 15)

        fun updateFormationPower() {
            var heroDefBuff = 0.0; var wpDefBuff = 0.0
            GameState.myHeroes.filter { it.isUnlocked && it.isEquipped }.forEach { heroDefBuff += it.getCurrentDefenseBuff() }
            GameState.arsenal.filter { it.isOwned && it.isEquipped }.forEach { wpDefBuff += it.getCurrentDefenseBuff() }
            val totalDefBuff = 1.0 + heroDefBuff + wpDefBuff + GameState.activeCastleSkin.defense / 100.0
            
            var baseDef = 0.0
            GameState.playerTroops.forEach { 
                baseDef += it.count * GameState.getTroopStats(it.type, it.tier).baseDef 
            }
            
            val totalPower = (baseDef * totalDefBuff).toLong()
            tvPower?.text = LanguageManager.tr("قوة الدفاع الإجمالية: 🛡️ 0", "Total Defense Power: 🛡️ 0").replace("0", formatResourceNumber(totalPower))
        }

        fun refreshFormationUI() {
            updateFormationPower()
            val equippedHeroes = GameState.myHeroes.filter { it.isUnlocked && it.isEquipped }; val equippedWeapons = GameState.arsenal.filter { it.isOwned && it.isEquipped }

            for (i in 0..3) {
                val (slot, imgFull, imgAdd) = heroSlots[i]; val lock = lockHeroes[i]; val reqLevel = unlockLevels[i]
                if (castleLevel < reqLevel) { lock?.visibility = View.VISIBLE; imgFull?.visibility = View.GONE; imgAdd?.visibility = View.GONE; slot?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("مقفلة", "Locked"), LanguageManager.tr("تحتاج قلعة $reqLevel لفتح الخانة!", "Need Castle level $reqLevel to unlock!"), R.drawable.ic_settings_gear) } } 
                else { lock?.visibility = View.GONE; if (i < equippedHeroes.size) { imgFull?.visibility = View.VISIBLE; imgAdd?.visibility = View.GONE; val hero = equippedHeroes[i]; imgFull?.setImageResource(hero.iconResId); slot?.setOnClickListener { SoundManager.playClick(); hero.isEquipped = false; GameState.saveGameData(activity); refreshFormationUI() } } 
                else { imgFull?.visibility = View.GONE; imgAdd?.visibility = View.VISIBLE; slot?.setOnClickListener { SoundManager.playClick(); showHeroSelectorDialog(activity) { selectedHero -> selectedHero.isEquipped = true; GameState.saveGameData(activity); refreshFormationUI() } } } }
            }

            for (i in 0..3) {
                val (slot, imgFull, imgAdd) = weaponSlots[i]; val lock = lockWeapons[i]; val reqLevel = unlockLevels[i]
                if (castleLevel < reqLevel) { lock?.visibility = View.VISIBLE; imgFull?.visibility = View.GONE; imgAdd?.visibility = View.GONE; slot?.setOnClickListener { SoundManager.playClick(); showGameMessage(activity, LanguageManager.tr("مقفلة", "Locked"), LanguageManager.tr("تحتاج قلعة $reqLevel لفتح الخانة!", "Need Castle level $reqLevel to unlock!"), R.drawable.ic_settings_gear) } } 
                else { lock?.visibility = View.GONE; if (i < equippedWeapons.size) { imgFull?.visibility = View.VISIBLE; imgAdd?.visibility = View.GONE; val weapon = equippedWeapons[i]; imgFull?.setImageResource(weapon.iconResId); slot?.setOnClickListener { SoundManager.playClick(); weapon.isEquipped = false; GameState.saveGameData(activity); refreshFormationUI() } } 
                else { imgFull?.visibility = View.GONE; imgAdd?.visibility = View.VISIBLE; slot?.setOnClickListener { SoundManager.playClick(); showWeaponSelectorDialog(activity) { selectedWeapon -> selectedWeapon.isEquipped = true; GameState.saveGameData(activity); refreshFormationUI() } } } }
            }
        }
        refreshFormationUI()

        val btnSave = d.findViewById<Button>(R.id.btnSaveFormation)
        btnSave?.setOnClickListener { 
            SoundManager.playClick()
            showGameMessage(activity, LanguageManager.tr("التشكيلة جاهزة", "Formation Ready"), LanguageManager.tr("تم حفظ التشكيلة الدفاعية بنجاح!", "Defensive formation saved successfully!"), R.drawable.ic_ui_formation)
            updateUI(activity)
            d.dismiss() 
        }
        
        val btnClose = d.findViewById<Button>(R.id.btnClose)
        btnClose?.setOnClickListener { SoundManager.playClick(); d.dismiss() }

        d.setOnDismissListener {
            if (GameState.tutorialStep == 17 && activity is MainActivity) {
                GameState.tutorialStep = 18; GameState.saveGameData(activity); activity.checkAndRunSpotlightTutorial()
            }
        }
        d.show()
    }

    fun showForceUpdateDialog(activity: Activity, message: String, url: String) {
        SoundManager.playWindowOpen()
        val d = GameDialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
        d.setContentView(R.layout.dialog_game_message)
        d.setCancelable(false) 
        
        d.findViewById<TextView>(R.id.tvMessageTitle)?.text = LanguageManager.tr("تحديث هام ⚔️", "Important Update ⚔️")
        d.findViewById<TextView>(R.id.tvMessageBody)?.text = message
        d.findViewById<ImageView>(R.id.imgMessageIcon)?.setImageResource(R.drawable.ic_settings_gear)
        
        val btnUpdate = d.findViewById<Button>(R.id.btnMessageOk)
        btnUpdate?.text = LanguageManager.tr("تحديث اللعبة", "Update Game")
        btnUpdate?.setBackgroundResource(R.drawable.bg_btn_gold_border)
        
        btnUpdate?.setOnClickListener {
            SoundManager.playClick()
            try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                activity.startActivity(intent)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
        d.show()
    }

    private fun formatResourceNumber(num: Long): String = when { num >= 1_000_000 -> String.format(Locale.US, "%.1fM", num / 1_000_000.0); num >= 1_000 -> String.format(Locale.US, "%.1fK", num / 1_000.0); else -> num.toString() }
    private fun formatTimeSec(seconds: Long): String = String.format(Locale.US, "%02d:%02d:%02d", seconds / 3600, (seconds % 3600) / 60, seconds % 60)
    private fun formatTimeMillis(millis: Long): String = formatTimeSec(millis / 1000)
}
