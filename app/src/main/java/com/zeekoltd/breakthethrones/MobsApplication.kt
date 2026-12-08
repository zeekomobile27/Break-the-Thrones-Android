package com.zeekoltd.breakthethrones

import android.app.Application
import android.app.Activity
import android.os.Bundle
import java.util.Collections
import java.lang.ref.WeakReference

/** Application class retained for stable manifest wiring; accessibility font scaling is not overridden. */
class MobsApplication : Application(), Application.ActivityLifecycleCallbacks {
    companion object {
        private val resumed = Collections.newSetFromMap(java.util.IdentityHashMap<Activity, Boolean>())
        private var lastResumed = WeakReference<Activity>(null)
        @Synchronized fun isActivityVisible(): Boolean = resumed.isNotEmpty()
        @Synchronized fun currentResumedActivity(): Activity? = lastResumed.get()?.takeIf { resumed.contains(it) }
    }

    override fun onCreate() {
        super.onCreate()
        registerActivityLifecycleCallbacks(this)
    }

    @Synchronized override fun onActivityResumed(activity: Activity) { resumed.add(activity); lastResumed = WeakReference(activity) }
    @Synchronized override fun onActivityPaused(activity: Activity) { resumed.remove(activity); if (lastResumed.get() === activity) lastResumed.clear() }
    @Synchronized override fun onActivityDestroyed(activity: Activity) { resumed.remove(activity); if (lastResumed.get() === activity) lastResumed.clear() }
    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityStopped(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
}
