package com.zeekoltd.breakthethrones

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.animation.AccelerateInterpolator
import android.view.animation.DecelerateInterpolator

object TransitionHelper {

    // التوقيتات المعتمدة 
    private const val ANIM_DURATION = 800L   // وقت الحركة (نزول أو رفع)
    private const val CLOSE_WAIT = 1000L      // وقت الانتظار بعد الإغلاق وقبل الانتقال
    private const val OPEN_DELAY = 400L       // وقت بقاء البوابة مغلقة في الشاشة الجديدة قبل البدء بالرفع

    // 💡 [إضافة] متغير لحفظ مشغل الصوت للتمكن من إيقافه عند تصغير اللعبة
    private var activeMediaPlayer: MediaPlayer? = null

    private const val EXTRA_GATE = "com.zeekoltd.breakthethrones.GATE_ENTRY"
    private val handler = Handler(Looper.getMainLooper())
    private val transitions = java.util.WeakHashMap<Activity, Runnable>()

    fun closeGateAndNavigate(activity: Activity, gateView: View, targetIntent: Intent) {
        if (activity.isFinishing || activity.isDestroyed || transitions.containsKey(activity)) return
        // An invisible gate participates in layout. A missing measurement must never swallow navigation.
        val travel = maxOf(gateView.height, (gateView.parent as? View)?.height ?: 0, activity.window.decorView.height)
        if (travel <= 0) {
            resetGate(gateView)
            targetIntent.putExtra(EXTRA_GATE, true)
            if (targetIntent.component?.className == MainActivity::class.java.name) {
                targetIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            activity.startActivity(targetIntent)
            activity.overridePendingTransition(0, 0)
            return
        }
        gateView.animate().setListener(null).cancel()
        gateView.translationY = -travel.toFloat()
        gateView.visibility = View.VISIBLE
        val navigate = Runnable {
            if (transitions.remove(activity) == null) return@Runnable
            if (activity.isFinishing || activity.isDestroyed) { resetGate(gateView); return@Runnable }
            targetIntent.putExtra(EXTRA_GATE, true)
            // Reuse the city instance rather than stacking a new one on every return.
            if (targetIntent.component?.className == MainActivity::class.java.name) {
                targetIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            try {
                activity.startActivity(targetIntent)
                activity.overridePendingTransition(0, 0)
            } catch (_: RuntimeException) { resetGate(gateView) }
        }
        transitions[activity] = navigate
        // Independent deadline means a cancelled animation cannot leave the screen blocked.
        handler.postDelayed(navigate, ANIM_DURATION + CLOSE_WAIT)
        playSound(activity, R.raw.sfx_gate_drop)
        gateView.animate().translationY(0f).setDuration(ANIM_DURATION)
            .setInterpolator(AccelerateInterpolator(1.5f)).start()
    }

    fun openGate(activity: Activity, gateView: View) {
        if (!activity.intent.getBooleanExtra(EXTRA_GATE, false)) {
            resetGate(gateView)
            return
        }
        activity.intent.removeExtra(EXTRA_GATE)
        gateView.animate().setListener(null).cancel()
        gateView.translationY = 0f
        gateView.visibility = View.VISIBLE
        val finish = Runnable { transitions.remove(activity); resetGate(gateView) }
        transitions[activity] = finish
        handler.postDelayed(finish, OPEN_DELAY + ANIM_DURATION + 100L)
        handler.postDelayed({
            if (transitions[activity] !== finish || activity.isFinishing || activity.isDestroyed) return@postDelayed
            playSound(activity, R.raw.sfx_gate_rise)
            gateView.animate().translationY(-gateView.height.toFloat()).setDuration(ANIM_DURATION)
                .setInterpolator(DecelerateInterpolator(1.5f)).start()
        }, OPEN_DELAY)
    }

    fun cancel(activity: Activity, gateView: View?) {
        transitions.remove(activity)?.let { handler.removeCallbacks(it) }
        gateView?.let { resetGate(it) }
        stopSound()
    }

    private fun resetGate(gateView: View) {
        gateView.animate().setListener(null).cancel()
        gateView.visibility = View.INVISIBLE
        gateView.translationY = 0f
    }

    /**
     * مشغل صوت داخلي لتأثيرات البوابة
     */
    private fun playSound(context: Context, soundResId: Int) {
        // 💡 [مُصلح] التحقق من إعدادات اللعبة لمعرفة ما إذا كانت المؤثرات الصوتية مفعلة
        val prefs = context.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val isSfxOn = prefs.getBoolean("SFX", true)
        
        // إذا كانت المؤثرات معطلة، نخرج من الدالة فوراً ولا نشغل الصوت
        if (!isSfxOn) return

        try {
            // إيقاف أي صوت سابق للبوابة إن وُجد قبل تشغيل الجديد
            stopSound()
            activeMediaPlayer = MediaPlayer.create(context, soundResId)
            activeMediaPlayer?.setOnCompletionListener { mp ->
                mp.release()
                if (activeMediaPlayer == mp) {
                    activeMediaPlayer = null
                }
            }
            activeMediaPlayer?.start()
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    /**
     * 💡 [إضافة] دالة لإيقاف صوت البوابة فوراً عند الخروج أو تصغير اللعبة
     */
    fun stopSound() {
        try {
            activeMediaPlayer?.let {
                if (it.isPlaying) {
                    it.stop()
                }
                it.release()
            }
            activeMediaPlayer = null
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }
}
