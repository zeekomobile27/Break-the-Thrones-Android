package com.zeekoltd.breakthethrones

import android.app.Application
import android.app.Activity
import android.os.Bundle
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.AppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings

class MobsApplication : Application() {

    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.FIREBASE_ENABLED) {
            try {
                if (FirebaseApp.getApps(this).isNotEmpty()) {
                    val appCheckProvider = if (BuildConfig.APP_CHECK_DEBUG_PROVIDER) {
                        val factoryClass = Class.forName("com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory")
                        factoryClass.getMethod("getInstance").invoke(null) as AppCheckProviderFactory
                    } else PlayIntegrityAppCheckProviderFactory.getInstance()
                    FirebaseAppCheck.getInstance().installAppCheckProviderFactory(appCheckProvider)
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
                // Missing production configuration is a setup error; demo builds never enter here.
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
