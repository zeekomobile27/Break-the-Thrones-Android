package com.zeekoltd.breakthethrones

import android.app.Activity
import android.os.Handler
import android.os.Looper
import com.unity3d.mediation.LevelPlay
import com.unity3d.mediation.LevelPlayAdError
import com.unity3d.mediation.LevelPlayAdInfo
import com.unity3d.mediation.LevelPlayConfiguration
import com.unity3d.mediation.LevelPlayInitError
import com.unity3d.mediation.LevelPlayInitListener
import com.unity3d.mediation.LevelPlayInitRequest
import com.unity3d.mediation.rewarded.LevelPlayReward
import com.unity3d.mediation.rewarded.LevelPlayRewardedAd
import com.unity3d.mediation.rewarded.LevelPlayRewardedAdListener
import java.lang.ref.WeakReference
import com.zeekoltd.breakthethrones.ads.RewardCallbackGate
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner

/** Tap-to-request, rewarded-only LevelPlay flow. No app-start or background preloading. */
object RewardedAdsManager {
    private const val LOAD_TIMEOUT_MS = 60_000L
    private const val CLOSE_GRACE_MS = 5_000L
    private val main = Handler(Looper.getMainLooper())
    private var initialized = false
    private var initializing = false
    private var initializationSequence = 0L
    private var activeInitialization: Long? = null
    private var active: Request? = null

    private data class Request(
        val activity: WeakReference<Activity>,
        val onRewarded: () -> Unit,
        val onAdClosed: () -> Unit,
        val onAdStarted: () -> Unit,
        var ad: LevelPlayRewardedAd? = null,
        val rewardGate: RewardCallbackGate = RewardCallbackGate(),
        var closed: Boolean = false,
        var finished: Boolean = false,
        var loadStarted: Boolean = false,
        var initializationAttempt: Long? = null,
        var demoCancellation: Runnable? = null,
        var timeout: Runnable? = null
    )

    /** Kept for compatibility; initialization is intentionally deferred until a player taps. */
    fun init(context: android.content.Context) = Unit

    fun cancelFor(activity: Activity) {
        val request = active ?: return
        if (request.activity.get() === activity) {
            DialogManager.dismissRewardedConfirmationAtAdStart()
            finish(request)
        }
    }

    fun showRewardedAd(
        activity: Activity,
        onRewarded: () -> Unit,
        onAdClosed: () -> Unit = {},
        onAdStarted: () -> Unit = {}
    ) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            main.post { showRewardedAd(activity, onRewarded, onAdClosed, onAdStarted) }
            return
        }
        if (!isForeground(activity) || active != null || initializing) return
        if (BuildConfig.DEBUG && !BuildConfig.FIREBASE_ENABLED && BuildConfig.DEMO_REWARDED_SIMULATION_ENABLED) {
            val request = Request(WeakReference(activity), onRewarded, onAdClosed, onAdStarted)
            active = request
            GameAnalytics.log(activity, "rewarded_ad_requested")
            val simulation = runCatching {
                val simulator = Class.forName("com.zeekoltd.breakthethrones.DemoRewardedAdSimulation")
                simulator.getMethod("start", Activity::class.java, Runnable::class.java, Runnable::class.java, Runnable::class.java)
                    .invoke(null, activity,
                        Runnable {
                            if (isCurrent(request) && !request.finished) {
                                request.rewardGate.onDisplayed()
                                DialogManager.dismissRewardedConfirmationAtAdStart()
                                request.onAdStarted()
                            }
                        },
                        Runnable {
                            val host = request.activity.get()
                            if (isCurrent(request) && !request.finished && host != null && request.rewardGate.tryAcceptReward()) {
                                GameAnalytics.log(host, "rewarded_ad_completed")
                                GameAnalytics.log(host, "reward_granted")
                                request.onRewarded()
                            }
                        },
                        Runnable {
                            if (isCurrent(request) && !request.finished) {
                                request.closed = true
                                request.onAdClosed()
                                finish(request)
                            }
                        }) as? Runnable
            }.getOrNull()
            if (simulation == null) fail(request, activity, "تعذر بدء محاكاة الإعلان", "Demo ad simulation failed", "أعد فتح النسخة التجريبية.", "Restart the demo build and try again.")
            else request.demoCancellation = simulation
            return
        }
        val appKey = BuildConfig.LEVELPLAY_APP_KEY.trim()
        val adUnitId = BuildConfig.REWARDED_AD_UNIT_ID.trim()
        if (appKey.isEmpty() || (!BuildConfig.LEVELPLAY_TEST_SUITE_ENABLED && adUnitId.isEmpty())) {
            unavailable(activity)
            onAdClosed()
            return
        }

        val request = Request(WeakReference(activity), onRewarded, onAdClosed, onAdStarted)
        active = request
        GameAnalytics.log(activity, "rewarded_ad_requested")
        if (initialized) {
            loadForTap(request, adUnitId)
            return
        }
        initializing = true
        val initAttempt = ++initializationSequence
        activeInitialization = initAttempt
        request.initializationAttempt = initAttempt
        if (BuildConfig.LEVELPLAY_TEST_SUITE_ENABLED) LevelPlay.setMetaData("is_test_suite", "enable")
        val initRequest = LevelPlayInitRequest.Builder(appKey).build()
        LevelPlay.init(activity.applicationContext, initRequest, object : LevelPlayInitListener {
            override fun onInitFailed(error: LevelPlayInitError) {
                if (activeInitialization != initAttempt) return
                activeInitialization = null
                initializing = false
                if (!isCurrent(request)) return
                android.util.Log.e("LevelPlay", "Initialization failed: ${error.errorCode} ${error.errorMessage}")
                fail(request, activity, "تعذر تهيئة الإعلانات", "Ads could not be initialized.", "تحقق من الاتصال ثم حاول لاحقًا.", "Check your connection and try again later.")
            }

            override fun onInitSuccess(configuration: LevelPlayConfiguration) {
                initialized = true
                if (activeInitialization != initAttempt) {
                    // A timed-out init can complete while a newer tap is waiting.
                    val current = active
                    if (current != null && current.initializationAttempt != initAttempt) {
                        clearTimeout(current)
                        activeInitialization = null
                        initializing = false
                        current.initializationAttempt = null
                        loadForTap(current, BuildConfig.REWARDED_AD_UNIT_ID.trim())
                    }
                    return
                }
                activeInitialization = null
                initializing = false
                if (!isCurrent(request)) return
                if (BuildConfig.LEVELPLAY_TEST_SUITE_ENABLED) {
                    val host = request.activity.get()
                    if (host == null || !isForeground(host)) {
                        finish(request)
                        return
                    }
                    // The official suite is enabled only by an explicit test build and never grants rewards.
                    DialogManager.dismissRewardedConfirmationAtAdStart()
                    LevelPlay.launchTestSuite(host.applicationContext)
                    finish(request)
                } else loadForTap(request, adUnitId)
            }
        })
        armTimeout(request, LOAD_TIMEOUT_MS)
    }

    private fun loadForTap(request: Request, adUnitId: String) {
        if (!isCurrent(request) || request.finished || request.loadStarted) return
        val host = request.activity.get()
        if (host == null || !isForeground(host)) {
            finish(request)
            return
        }
        request.loadStarted = true
        val ad = LevelPlayRewardedAd(adUnitId)
        request.ad = ad
        ad.setListener(object : LevelPlayRewardedAdListener {
            override fun onAdLoaded(adInfo: LevelPlayAdInfo) {
                if (!isCurrent(request)) return
                clearTimeout(request)
                val activity = request.activity.get()
                if (activity == null || !isForeground(activity)) {
                    finish(request)
                    return
                }
                armTimeout(request, LOAD_TIMEOUT_MS)
                try { ad.showAd(activity) } catch (_: Throwable) {
                    fail(request, activity, "تعذر عرض الإعلان", "Ad could not be shown", "حاول لاحقًا.", "Try again later.")
                }
            }

            override fun onAdLoadFailed(error: LevelPlayAdError) {
                android.util.Log.w("LevelPlay", "Rewarded load failed: ${error.errorCode} ${error.errorMessage}")
                if (error.errorCode == 509) {
                    fail(request, request.activity.get(), "طلب الإعلان غير متاح", "Ad request unavailable", "لا يوجد إعلان متاح الآن.", "No ad is available right now.")
                } else {
                    fail(request, request.activity.get(), "تعذر تحميل الإعلان", "Ad could not be loaded", "حاول لاحقًا.", "Try again later.")
                }
            }

            override fun onAdDisplayed(adInfo: LevelPlayAdInfo) {
                if (!isCurrent(request) || request.finished) return
                request.rewardGate.onDisplayed()
                clearTimeout(request)
                DialogManager.dismissRewardedConfirmationAtAdStart()
                request.onAdStarted()
                armTimeout(request, 5 * 60_000L)
            }

            override fun onAdDisplayFailed(error: LevelPlayAdError, adInfo: LevelPlayAdInfo) =
                fail(request, request.activity.get(), "تعذر عرض الإعلان", "Ad could not be shown", "حاول لاحقًا.", "Try again later.")

            override fun onAdClosed(adInfo: LevelPlayAdInfo) {
                if (!isCurrent(request) || request.finished) return
                request.closed = true
                request.onAdClosed()
                clearTimeout(request)
                val cleanup = Runnable { finish(request) }
                request.timeout = cleanup
                main.postDelayed(cleanup, CLOSE_GRACE_MS)
            }

            override fun onAdClicked(adInfo: LevelPlayAdInfo) = Unit
            override fun onAdInfoChanged(adInfo: LevelPlayAdInfo) = Unit

            override fun onAdRewarded(reward: LevelPlayReward, adInfo: LevelPlayAdInfo) {
                if (!isCurrent(request) || request.finished || !request.rewardGate.tryAcceptReward()) return
                GameAnalytics.log(host, "rewarded_ad_completed")
                GameAnalytics.log(host, "reward_granted")
                request.onRewarded()
            }
        })
        armTimeout(request, LOAD_TIMEOUT_MS)
        try { ad.loadAd() } catch (_: Throwable) {
            fail(request, host, "تعذر تحميل الإعلان", "Ad could not be loaded", "حاول لاحقًا.", "Try again later.")
        }
    }

    private fun armTimeout(request: Request, delayMs: Long) {
        clearTimeout(request)
        val task = Runnable {
            if (isCurrent(request) && !request.finished) {
                if (request.initializationAttempt != null && activeInitialization == request.initializationAttempt) {
                    activeInitialization = null
                    initializing = false
                    request.initializationAttempt = null
                }
                fail(request, request.activity.get(), "انتهى وقت انتظار الإعلان", "Ad request timed out", "حاول مجددًا عندما يتوفر الاتصال.", "Retry when your connection is available.")
            }
        }
        request.timeout = task
        main.postDelayed(task, delayMs)
    }

    private fun clearTimeout(request: Request) {
        request.timeout?.let(main::removeCallbacks)
        request.timeout = null
    }

    private fun fail(request: Request, host: Activity?, titleAr: String, titleEn: String, messageAr: String, messageEn: String) {
        if (!isCurrent(request) || request.finished) return
        DialogManager.dismissRewardedConfirmationAtAdStart()
        host?.let { GameAnalytics.log(it, "rewarded_ad_failed") }
        if (host != null && !host.isFinishing && !host.isDestroyed) {
            DialogManager.showGameMessage(host, LanguageManager.tr(titleAr, titleEn), LanguageManager.tr(messageAr, messageEn), R.drawable.ic_settings_gear)
        }
        finish(request)
    }

    private fun unavailable(activity: Activity) {
        DialogManager.dismissRewardedConfirmationAtAdStart()
        DialogManager.showGameMessage(activity, LanguageManager.tr("الإعلانات غير مهيأة", "Ads are not configured"),
            LanguageManager.tr("لم يتم إعداد معرفات LevelPlay لهذه النسخة.", "LevelPlay IDs are not configured for this build."), R.drawable.ic_settings_gear)
    }

    private fun isForeground(activity: Activity): Boolean = !activity.isFinishing && !activity.isDestroyed &&
        (activity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true

    private fun finish(request: Request) {
        if (request.finished) return
        request.finished = true
        request.rewardGate.terminate()
        clearTimeout(request)
        request.demoCancellation?.run()
        request.demoCancellation = null
        request.ad?.setListener(null)
        request.ad = null
        if (active === request) active = null
        if (!request.closed) request.onAdClosed()
    }

    private fun isCurrent(request: Request) = active === request
}
