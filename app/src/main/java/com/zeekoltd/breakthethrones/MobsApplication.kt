package com.zeekoltd.breakthethrones

import android.app.Application
import android.app.Activity
import android.os.Bundle
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings

class MobsApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.FIREBASE_ENABLED) {
            try {
                if (FirebaseApp.getApps(this).isNotEmpty()) {
                    FirebaseAppCheck.getInstance().installAppCheckProviderFactory(
                        PlayIntegrityAppCheckProviderFactory.getInstance()
                    )
                    val diagnosticsEnabled = getSharedPreferences("MobsOfGlorySettings", MODE_PRIVATE)
                        .getBoolean("DIAGNOSTICS_ENABLED", false)
                    com.google.firebase.analytics.FirebaseAnalytics.getInstance(this)
                        .setAnalyticsCollectionEnabled(diagnosticsEnabled)
                    com.google.firebase.crashlytics.FirebaseCrashlytics.getInstance()
                        .setCrashlyticsCollectionEnabled(diagnosticsEnabled)
                    FirebaseFirestore.getInstance().firestoreSettings = FirebaseFirestoreSettings.Builder()
                        .setPersistenceEnabled(false)
                        .build()
                }
            } catch (error: Exception) {
                // Firebase configuration is supplied only to the production flavor at build time.
                android.util.Log.e("BreakThrones", "Firebase App Check could not start", error)
            }
        }
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
            override fun onActivityStarted(activity: Activity) = Unit
            override fun onActivityResumed(activity: Activity) = Unit
            override fun onActivityPaused(activity: Activity) = Unit
            override fun onActivityStopped(activity: Activity) = Unit
            override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
            override fun onActivityDestroyed(activity: Activity) {
                RewardedAdsManager.cancelFor(activity)
            }
        })
    }
}
