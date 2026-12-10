package com.zeekoltd.breakthethrones

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import com.unity3d.mediation.LevelPlay
import com.unity3d.mediation.LevelPlayAdError
import com.unity3d.mediation.LevelPlayAdInfo
import com.unity3d.mediation.LevelPlayConfiguration
import com.unity3d.mediation.LevelPlayInitError
import com.unity3d.mediation.LevelPlayInitListener
import com.unity3d.mediation.LevelPlayInitRequest
import com.unity3d.mediation.LevelPlayPrivacySettings
import com.unity3d.mediation.rewarded.LevelPlayReward
import com.unity3d.mediation.rewarded.LevelPlayRewardedAd
import com.unity3d.mediation.rewarded.LevelPlayRewardedAdListener
import java.lang.ref.WeakReference
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

/** Explicit, serialized rewarded requests. Each SDK ad object/listener belongs to exactly one attempt. */
internal object RewardedAdsManager {
    enum class State { IDLE, AWAITING_CONSENT, INITIALIZING, LOADING, SHOWING, WAITING_REWARD, TERMINAL }
    enum class RewardType { ARENA_STAMINA, GOLD, IRON, WHEAT, RESOURCE_BOX, SPEEDUP, RANDOM_BOX, SUMMON, HERO_SHARDS, OTHER }
    private enum class InitState { NOT_STARTED, RUNNING, READY, FAILED }

    private class Attempt(
        val id: String,
        val identity: String,
        val identityGeneration: Long,
        val rewardType: RewardType,
        val adUnit: String,
        val appContext: Context,
        activity: Activity,
        val onRewarded: () -> Unit,
        val onClosed: () -> Unit
    ) {
        var activity = WeakReference(activity)
        var ad: LevelPlayRewardedAd? = null
        var timeout: Runnable? = null
        var displayed = false
        var handedToSdk = false
        var closed = false
        var rewardGranted = false
        var terminal = false
        var failureShown = false
        val rewardOnce = AtomicBoolean(false)
        val closeOnce = AtomicBoolean(false)
    }

    private val main = Handler(Looper.getMainLooper())
    private var initState = InitState.NOT_STARTED
    private var state = State.IDLE
    private var active: Attempt? = null
    private val awaitingLateRewards = LinkedHashMap<String, Attempt>()
    private val queuedByIdentity = LinkedHashMap<String, MutableList<() -> Unit>>()

    fun currentState(): State = state
    fun hasUnsettledRequest(): Boolean = active != null

    fun showRewardedAd(activity: Activity, onRewarded: () -> Unit, onAdClosed: () -> Unit, rewardType: RewardType = RewardType.OTHER): Unit = onMain {
        if (active != null) return@onMain
        if (!isResumed(activity)) { fail(activity, "Request requires a foreground game screen."); return@onMain }
        if (GameState.isVipActive()) { fail(activity, LanguageManager.tr("حساب VIP لا يحتاج إلى إعلانات.", "VIP accounts do not need ads.")); return@onMain }
        if (!activity.resources.getBoolean(R.bool.ads_enabled)) {
            fail(activity, LanguageManager.tr("الإعلانات غير مفعلة لهذا الإصدار.", "Ads are disabled for this build.")); return@onMain
        }
        val prefs = activity.getSharedPreferences("MobsOfGlorySettings", Activity.MODE_PRIVATE)
        if (prefs.getInt("ADS_PRIVACY_CHOICE", -1) != 1 || prefs.getInt("ADS_PRIVACY_POLICY_VERSION", 0) != CURRENT_PRIVACY_POLICY_VERSION) {
            state = State.AWAITING_CONSENT
            DialogManager.showAdPrivacyChoiceDialog(activity, isInitial = false) { allowed ->
                state = State.IDLE
                if (allowed) showRewardedAd(activity, onRewarded, onAdClosed, rewardType)
            }
            return@onMain
        }
        val appKey = activity.getString(R.string.levelplay_app_key).trim()
        val adUnit = activity.getString(R.string.levelplay_rewarded_ad_unit_id).trim()
        if (appKey.isBlank() || adUnit.isBlank()) { fail(activity, "LevelPlay IDs are missing."); return@onMain }

        val attempt = Attempt(UUID.randomUUID().toString(), PlayerSaveStorage.localIdentity(activity), PlayerSaveStorage.identityGeneration(activity), rewardType, adUnit, activity.applicationContext, activity, onRewarded, onAdClosed)
        active = attempt
        drainQueuedRewards(attempt.identity)
        DialogManager.showAdLoadingDialog(activity, attempt.id) { cancelAttempt(attempt) }
        if (initState == InitState.READY) createAndLoad(attempt, adUnit)
        else if (initState == InitState.RUNNING) {
            state = State.INITIALIZING
            armLoadTimeout(attempt)
        } else initialize(attempt, appKey)
    }

    private fun initialize(attempt: Attempt, appKey: String) {
        initState = InitState.RUNNING
        state = State.INITIALIZING
        armLoadTimeout(attempt)
        LevelPlayPrivacySettings.setGDPRConsent(true)
        LevelPlayPrivacySettings.setCCPA(true)
        LevelPlay.init(attempt.activity.get()?.applicationContext ?: return, LevelPlayInitRequest.Builder(appKey).build(), object : LevelPlayInitListener {
            override fun onInitSuccess(configuration: LevelPlayConfiguration) = onMain {
                initState = InitState.READY
                val current = active
                if (current != null && !current.terminal && consentStillValid(current)) createAndLoad(current, current.adUnit)
            }
            override fun onInitFailed(error: LevelPlayInitError) = onMain {
                initState = InitState.FAILED
                active?.takeIf { !it.terminal }?.let { failAttempt(it, error.errorMessage ?: "LevelPlay initialization failed") }
            }
        })
    }

    private fun createAndLoad(attempt: Attempt, adUnit: String) {
        if (!isCurrent(attempt) || attempt.terminal || !consentStillValid(attempt)) return
        val activity = attempt.activity.get() ?: run { failAttempt(attempt, "Game screen is no longer available."); return }
        if (!isResumed(activity) || GameState.isVipActive()) { failAttempt(attempt, "Request is no longer valid."); return }
        state = State.LOADING
        armLoadTimeout(attempt)
        val ad = LevelPlayRewardedAd(adUnit)
        attempt.ad = ad
        ad.setListener(object : LevelPlayRewardedAdListener {
            override fun onAdLoaded(adInfo: LevelPlayAdInfo) = onMain {
                if (!isCurrent(attempt) || attempt.terminal || attempt.closed || attempt.displayed || !consentStillValid(attempt)) return@onMain
                val currentActivity = attempt.activity.get() ?: run { failAttempt(attempt, "Game screen is no longer available."); return@onMain }
                if (!isResumed(currentActivity) || GameState.isVipActive()) { failAttempt(attempt, "Request is no longer valid."); return@onMain }
                if (!ad.isAdReady()) { failAttempt(attempt, "Rewarded ad is not ready."); return@onMain }
                // The app's cancel window ends exactly at the SDK handoff. A displayed SDK ad
                // is never dismissed programmatically; before handoff a pause/cancel invalidates it.
                attempt.handedToSdk = true
                DialogManager.hideAdLoadingDialog(attempt.id)
                armLoadTimeout(attempt) // Bounded handoff wait if onAdDisplayed never arrives.
                try { ad.showAd(currentActivity) } catch (e: RuntimeException) { failAttempt(attempt, e.localizedMessage ?: "Ad display failed") }
            }
            override fun onAdLoadFailed(error: LevelPlayAdError) = onMain {
                if (isCurrent(attempt) && !attempt.terminal && !attempt.displayed) failAttempt(attempt, error.errorMessage ?: "Ad load failed")
            }
            override fun onAdDisplayed(adInfo: LevelPlayAdInfo) = onMain {
                if (!isCurrent(attempt) || attempt.terminal || !consentStillValid(attempt)) return@onMain
                attempt.displayed = true
                removeTimeout(attempt)
                state = State.SHOWING
                DialogManager.hideAdLoadingDialog(attempt.id)
            }
            override fun onAdDisplayFailed(error: LevelPlayAdError, adInfo: LevelPlayAdInfo) = onMain {
                if (isCurrent(attempt) && !attempt.terminal) failAttempt(attempt, error.errorMessage ?: "Ad display failed")
            }
            override fun onAdClosed(adInfo: LevelPlayAdInfo) = onMain {
                if (attempt.terminal || !attempt.displayed || !attempt.closeOnce.compareAndSet(false, true)) return@onMain
                attempt.closed = true
                removeTimeout(attempt)
                DialogManager.hideAdLoadingDialog(attempt.id)
                attempt.activity.get()?.let { if (!it.isFinishing && !it.isDestroyed) runCatching(attempt.onClosed) }
                if (isCurrent(attempt)) active = null
                state = State.IDLE
                // The SDK documents reward and close as asynchronous; retain this attempt's listener
                // so a confirmed reward delivered after close cannot be credited to a later request.
                if (!attempt.rewardGranted) awaitingLateRewards[attempt.id] = attempt
                else markTerminal(attempt)
            }
            override fun onAdRewarded(reward: LevelPlayReward, adInfo: LevelPlayAdInfo) = onMain {
                if (attempt.terminal || !attempt.displayed || !attempt.rewardOnce.compareAndSet(false, true)) return@onMain
                // A displayed, completed ad may dispatch its official reward after close or after
                // consent is withdrawn. Keep this attempt bound to its original identity and honor
                // that verified SDK event exactly once; consent gates all later requests.
                attempt.rewardGranted = true
                if (GameState.savesSuppressedForDeletion) { markTerminal(attempt); return@onMain }
                val deliver = {
                    if (PlayerSaveStorage.localIdentity(attempt.appContext) == attempt.identity && PlayerSaveStorage.identityGeneration(attempt.appContext) == attempt.identityGeneration) {
                        runCatching(attempt.onRewarded)
                    } else {
                        queuedByIdentity.getOrPut(attempt.identity) { mutableListOf() }.add(attempt.onRewarded)
                    }
                }
                deliver()
                if (attempt.closed) markTerminal(attempt)
            }
            override fun onAdClicked(adInfo: LevelPlayAdInfo) = Unit
            override fun onAdInfoChanged(adInfo: LevelPlayAdInfo) = Unit
        })
        ad.loadAd()
    }

    private fun armLoadTimeout(attempt: Attempt) {
        removeTimeout(attempt)
        val timeout = Runnable { if (isCurrent(attempt) && !attempt.terminal && !attempt.displayed) failAttempt(attempt, LanguageManager.tr("انتهت مهلة تهيئة أو تحميل الإعلان.", "Ad initialization or load timed out.")) }
        attempt.timeout = timeout
        main.postDelayed(timeout, LOAD_TIMEOUT_MS)
    }

    private fun removeTimeout(attempt: Attempt) { attempt.timeout?.let(main::removeCallbacks); attempt.timeout = null }

    private fun cancelAttempt(attempt: Attempt) = onMain {
        if (!isCurrent(attempt) || attempt.terminal || attempt.displayed || attempt.handedToSdk) return@onMain
        attempt.terminal = true
        removeTimeout(attempt)
        attempt.ad = null // The SDK may finish its network request; this attempt's callbacks are now ignored.
        active = null
        state = State.IDLE
        attempt.activity.clear()
        DialogManager.hideAdLoadingDialog(attempt.id)
    }
    private fun consentStillValid(attempt: Attempt): Boolean {
        val context = attempt.activity.get()?.applicationContext ?: return false
        val prefs = context.getSharedPreferences("MobsOfGlorySettings", Activity.MODE_PRIVATE)
        return prefs.getInt("ADS_PRIVACY_CHOICE", -1) == 1 && prefs.getInt("ADS_PRIVACY_POLICY_VERSION", 0) == CURRENT_PRIVACY_POLICY_VERSION
    }
    private fun isCurrent(attempt: Attempt) = active === attempt && active?.id == attempt.id
    private fun isResumed(activity: Activity) = !activity.isFinishing && !activity.isDestroyed &&
        (activity as? LifecycleOwner)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) == true

    private fun failAttempt(attempt: Attempt, reason: String) {
        if (!isCurrent(attempt) || attempt.terminal) return
        attempt.terminal = true
        removeTimeout(attempt)
        attempt.ad = null
        active = null
        state = State.TERMINAL
        DialogManager.hideAdLoadingDialog(attempt.id)
        val activity = attempt.activity.get()
        attempt.activity.clear()
        state = State.IDLE
        if (activity != null && !activity.isFinishing && !activity.isDestroyed && !attempt.failureShown) {
            attempt.failureShown = true
            fail(activity, reason)
        }
    }

    private fun markTerminal(attempt: Attempt) {
        attempt.terminal = true
        awaitingLateRewards.remove(attempt.id)
        attempt.ad = null
        attempt.activity.clear()
        if (active === attempt) active = null
        if (active == null) state = State.IDLE
    }

    private fun drainQueuedRewards(identity: String) {
        queuedByIdentity.remove(identity)?.forEach { runCatching(it) }
    }

    private fun fail(activity: Activity, reason: String) {
        android.util.Log.w("BTTAds", "Ad request failed: $reason")
        if (!activity.isFinishing && !activity.isDestroyed) DialogManager.showGameMessage(activity,
            LanguageManager.tr("الإعلان غير متاح", "Ad unavailable"),
            LanguageManager.tr("تعذر عرض الإعلان. يمكنك المحاولة لاحقًا.", "The ad could not be shown. You can try again later."),
            R.drawable.ic_settings_gear)
    }

    /** Cancels only a pending request owned by this screen; never interrupts SDK-owned presentation. */
    fun onHostPaused(activity: Activity) = onMain {
        val attempt = active ?: return@onMain
        if (attempt.activity.get() === activity && !attempt.displayed && !attempt.handedToSdk) cancelAttempt(attempt)
    }

    fun revokePrivacyConsent() = onMain {
        val attempt = active
        if (attempt != null && !attempt.displayed) failAttempt(attempt, LanguageManager.tr("أوقفتَ موافقة الإعلانات.", "Ad consent was withdrawn."))
        // A displayed, completed rewarded ad may still issue its official reward callback later.
    }

    private inline fun onMain(crossinline action: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) action() else main.post { action() }
    }

    private const val LOAD_TIMEOUT_MS = 45_000L
    const val CURRENT_PRIVACY_POLICY_VERSION = 2
}
