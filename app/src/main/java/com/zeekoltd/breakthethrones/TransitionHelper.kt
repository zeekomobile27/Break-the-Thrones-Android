package com.zeekoltd.breakthethrones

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
    private enum class Phase { CLOSING, HANDOFF, OPENING }
    private class GateSession(val gate: View, var phase: Phase) {
        var pending: Runnable? = null
        var preDraw: android.view.ViewTreeObserver.OnPreDrawListener? = null
    }
    private val transitions = java.util.WeakHashMap<Activity, GateSession>()

    private fun isCurrent(activity: Activity, session: GateSession) =
        transitions[activity] === session && !activity.isFinishing && !activity.isDestroyed

    private fun schedule(session: GateSession, delay: Long, action: () -> Unit) {
        session.pending?.let { handler.removeCallbacks(it) }
        val task = Runnable { session.pending = null; action() }
        session.pending = task
        handler.postDelayed(task, delay)
    }

    private fun removePreDraw(session: GateSession) {
        session.preDraw?.let { listener ->
            val observer = session.gate.viewTreeObserver
            if (observer.isAlive) observer.removeOnPreDrawListener(listener)
        }
        session.preDraw = null
    }

    private fun stopPending(session: GateSession) {
        session.pending?.let { handler.removeCallbacks(it) }
        session.pending = null
        removePreDraw(session)
        session.gate.animate().setListener(null).cancel()
    }

    private fun clear(activity: Activity, gate: View? = null) {
        val session = transitions.remove(activity)
        session?.let { stopPending(it) }
        (session?.gate ?: gate)?.let { resetGate(it) }
    }

    private fun prepare(gate: View) {
        gate.animate().setListener(null).cancel()
        gate.bringToFront()
        gate.alpha = 1f
        gate.visibility = View.VISIBLE
    }

    fun closeGateAndNavigate(activity: Activity, gateView: View, targetIntent: Intent) {
        if (activity.isFinishing || activity.isDestroyed || transitions.containsKey(activity)) return
        val travel = gateView.height
        // A layout not yet measured cannot safely start an animation; do not lose the tap.
        if (travel <= 0) {
            gateView.post { if (gateView.height > 0) closeGateAndNavigate(activity, gateView, targetIntent) }
            return
        }
        val session = GateSession(gateView, Phase.CLOSING)
        transitions[activity] = session
        gateView.translationY = -travel.toFloat()
        prepare(gateView)
        playSound(activity, R.raw.sfx_gate_drop)
        gateView.animate().translationY(0f).setDuration(ANIM_DURATION)
            .setInterpolator(AccelerateInterpolator(1.5f)).start()
        schedule(session, ANIM_DURATION + CLOSE_WAIT) {
            if (!isCurrent(activity, session)) return@schedule
            // Pin the old Activity's gate fully closed THROUGH onPause. Only onStop,
            // when this Activity is no longer visible, may release the old overlay.
            gateView.animate().setListener(null).cancel()
            gateView.translationY = 0f
            session.phase = Phase.HANDOFF
            targetIntent.putExtra(EXTRA_GATE, true)
            if (targetIntent.component?.className == MainActivity::class.java.name) {
                targetIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            try {
                activity.startActivity(targetIntent)
                activity.overridePendingTransition(0, 0)
            } catch (_: RuntimeException) {
                clear(activity); stopSound()
            }
        }
    }

    fun openGate(activity: Activity, gateView: View) {
        if (!activity.intent.getBooleanExtra(EXTRA_GATE, false)) {
            if (transitions[activity]?.phase != Phase.OPENING) clear(activity, gateView)
            return
        }
        activity.intent.removeExtra(EXTRA_GATE)
        clear(activity, gateView)
        val session = GateSession(gateView, Phase.OPENING)
        transitions[activity] = session
        gateView.translationY = 0f
        prepare(gateView)
        // First destination frame must already contain the closed, full-window gate.
        // Wait until this frame has been laid out before timing the rise.
        val listener = object : android.view.ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                if (gateView.width <= 0 || gateView.height <= 0) return true
                removePreDraw(session)
                gateView.post {
                    if (!isCurrent(activity, session)) return@post
                    schedule(session, OPEN_DELAY) {
                        if (!isCurrent(activity, session)) return@schedule
                        playSound(activity, R.raw.sfx_gate_rise)
                        gateView.animate().translationY(-gateView.height.toFloat()).setDuration(ANIM_DURATION)
                            .setInterpolator(DecelerateInterpolator(1.5f)).start()
                        schedule(session, ANIM_DURATION + 100L) {
                            if (isCurrent(activity, session)) clear(activity)
                        }
                    }
                }
                return true
            }
        }
        session.preDraw = listener
        gateView.viewTreeObserver.addOnPreDrawListener(listener)
        gateView.invalidate()
    }

    fun onResume(activity: Activity, gateView: View?) {
        // Recovery if startActivity returned to this Activity without reaching onStop.
        if (transitions[activity]?.phase == Phase.HANDOFF) clear(activity, gateView)
    }

    fun onPause(activity: Activity, gateView: View?) {
        if (transitions[activity]?.phase != Phase.HANDOFF) {
            clear(activity, gateView)
            stopSound()
        }
    }

    fun onStop(activity: Activity, gateView: View?) {
        clear(activity, gateView)
    }

    fun cancel(activity: Activity, gateView: View?) { clear(activity, gateView) }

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
