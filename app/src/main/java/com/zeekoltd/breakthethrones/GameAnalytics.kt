package com.zeekoltd.breakthethrones

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.crashlytics.FirebaseCrashlytics

/** Privacy-gated analytics facade. Events contain only an allowlisted event name. */
object GameAnalytics {
    private const val SETTINGS = "MobsOfGlorySettings"
    private const val DIAGNOSTICS_ENABLED = "DIAGNOSTICS_ENABLED"

    private val allowedEvents = setOf(
        "tutorial_begin", "tutorial_complete", "login_success",
        "building_upgrade_started", "building_upgrade_completed",
        "troop_training_completed", "arena_opened",
        "rewarded_ad_requested", "rewarded_ad_failed",
        "rewarded_ad_completed", "reward_granted", "language_changed"
    )

    /** Safe in Demo and before Firebase initialization; never sends user supplied parameters. */
    fun log(context: Context?, event: String) {
        if (context == null || !BuildConfig.FIREBASE_ENABLED || event !in allowedEvents) return
        runCatching {
            if (!isOptedIn(context) || FirebaseApp.getApps(context).isEmpty()) return
            FirebaseAnalytics.getInstance(context.applicationContext).logEvent(event, null)
        }.onFailure { android.util.Log.w("GameAnalytics", "Analytics event could not be recorded") }
    }

    /** Records only exception type and stack, omitting arbitrary messages that may contain user data. */
    fun recordException(context: Context?, error: Throwable?) {
        if (context == null || error == null || !BuildConfig.FIREBASE_ENABLED) return
        runCatching {
            if (!isOptedIn(context) || FirebaseApp.getApps(context).isEmpty()) return
            val safe = RuntimeException("Non-fatal ${error.javaClass.simpleName}")
            safe.stackTrace = error.stackTrace
            FirebaseCrashlytics.getInstance().recordException(safe)
        }.onFailure { android.util.Log.w("GameAnalytics", "Crash report could not be recorded") }
    }

    private fun isOptedIn(context: Context): Boolean =
        context.applicationContext.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)
            .getBoolean(DIAGNOSTICS_ENABLED, false)
}
