package com.zeekoltd.breakthethrones

import android.app.Activity
import android.os.Handler
import android.os.Looper

/** Test-only ad simulation: source exists in the demo flavor, not Cloud Test or Production. */
object DemoRewardedAdSimulation {
    @JvmStatic
    fun start(activity: Activity, onStarted: Runnable, onReward: Runnable, onClosed: Runnable): Runnable {
        val handler = Handler(Looper.getMainLooper())
        var cancelled = false
        var close: Runnable? = null
        val begin = Runnable {
            if (!cancelled && !activity.isFinishing && !activity.isDestroyed) {
                onStarted.run()
                val closeTask = Runnable {
                    if (!cancelled) {
                        onReward.run()
                        onClosed.run()
                    }
                }
                close = closeTask
                handler.postDelayed(closeTask, WATCH_DURATION_MS)
            } else if (!cancelled) onClosed.run()
        }
        handler.postDelayed(begin, LOAD_DELAY_MS)
        return Runnable {
            cancelled = true
            handler.removeCallbacks(begin)
            close?.let(handler::removeCallbacks)
        }
    }

    private const val LOAD_DELAY_MS = 900L
    private const val WATCH_DURATION_MS = 1_800L
}
