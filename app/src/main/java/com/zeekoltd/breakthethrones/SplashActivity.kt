package com.zeekoltd.breakthethrones

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.LinearInterpolator
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.zeekoltd.breakthethrones.databinding.ActivitySplashBinding

class SplashActivity : AppCompatActivity() {
    override fun attachBaseContext(newBase: android.content.Context) {
        super.attachBaseContext(LanguageManager.localizedContext(newBase))
    }


    private lateinit var binding: ActivitySplashBinding
    private val splashHandler = Handler(Looper.getMainLooper())
    private var floatingAnim: ObjectAnimator? = null
    private var progressAnim: ValueAnimator? = null
    private var splashSequenceStarted = false
    private var updateFlowActive = false
    private var updateCheckCompleted = false
    private var skipUpdateResumeAfterResult = false

    private val updateLauncher = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { _ ->
        updateFlowActive = false
        updateCheckCompleted = true
        skipUpdateResumeAfterResult = true
        if (!isFinishing && !isDestroyed) startSplashSequence()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (BuildConfig.BTT_STAGE_PREVIEW) {
            startActivity(Intent().setClassName(packageName, "com.zeekoltd.breakthethrones.StageEntryActivity"))
            finish()
            return
        }
        if (BuildConfig.BTT_OFFLINE_PREVIEW) {
            startActivity(Intent(this, OfflineStrategyActivity::class.java))
            finish()
            return
        }

        binding = ActivitySplashBinding.inflate(layoutInflater)
        setContentView(binding.root)

        EdgeToEdgeImmersive.apply(this)
        
        checkPlayerStatus()
    }

    private fun checkPlayerStatus() {
        // فحص هل اختار اللغة مسبقاً أم لا
        val settingsPrefs = getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val hasSelectedLang = settingsPrefs.contains("APP_LANGUAGE")

        if (!hasSelectedLang) {
            // إذا لم يختر اللغة، نرسله لشاشة اختيار اللغة
            val intent = Intent(this, LanguageActivity::class.java)
            intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            startActivity(intent)
            overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
            finish()
            return
        }
        
        // تهيئة اللغة بما أنه قد اختارها مسبقاً
        LanguageManager.init(this)

        // The original intro video has been removed. Keep the original splash artwork
        // and continue through the existing loading transition for new and returning saves.
        PlayUpdateFlow.check(this, updateLauncher, {
            updateCheckCompleted = true
            if (!isFinishing && !isDestroyed) startSplashSequence()
        }, { updateFlowActive = true })
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !isFinishing && !isDestroyed) EdgeToEdgeImmersive.apply(this)
    }

    override fun onResume() {
        super.onResume()
        EdgeToEdgeImmersive.apply(this)
        if (!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW && updateCheckCompleted && !updateFlowActive && !skipUpdateResumeAfterResult && !isFinishing && !isDestroyed) {
            PlayUpdateFlow.resume(this, updateLauncher) { updateFlowActive = true }
        }
    }

    private fun startSplashSequence() {
        if (splashSequenceStarted || isFinishing || isDestroyed) return
        splashSequenceStarted = true
        // حركة الطفو البطيئة جداً (تمت زيادتها إلى 4.5 ثواني للاتجاه الواحد)
        floatingAnim = ObjectAnimator.ofFloat(binding.imgHeroSplash, "translationY", 0f, -20f).apply {
            duration = 2700
            repeatMode = ValueAnimator.REVERSE
            repeatCount = ValueAnimator.INFINITE
            interpolator = AccelerateDecelerateInterpolator()
            start()
        }

        // شريط التحميل (يستغرق 4 ثواني)
        progressAnim = ValueAnimator.ofInt(0, 100).apply {
        duration = 5000
        interpolator = LinearInterpolator()
        addUpdateListener { animator ->
            binding.pbSplashLoading.progress = animator.animatedValue as Int
        }
        start()
        }

        // الانتقال بعد انتهاء الـ 4 ثواني
        splashHandler.postDelayed({
            goToMainActivity()
        }, 5000)
    }

    private fun goToMainActivity() {
        if (isFinishing || isDestroyed) return
        val intent = Intent(this, if (BuildConfig.BTT_LIVE_SERVER) LiveEntryActivity::class.java else MainActivity::class.java)
        // إضافة أوامر الإلغاء الشامل لكي يعمل زر الخروج في الرئيسية بشكل صحيح
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        startActivity(intent)
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        finish()
    }

    override fun onDestroy() {
        splashHandler.removeCallbacksAndMessages(null)
        floatingAnim?.cancel(); floatingAnim = null
        progressAnim?.cancel(); progressAnim = null
        super.onDestroy()
    }

}
