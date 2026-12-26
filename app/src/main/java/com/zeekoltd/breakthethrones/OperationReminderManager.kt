package com.zeekoltd.breakthethrones

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import com.zeekoltd.breakthethrones.OperationReminderPolicy.Group
import java.util.UUID

/**
 * Optional best-effort reminders for the last viewed strategy profile only.
 * Stores no player identifier, target, troops, balance, credentials or reward. One alarm and one
 * notice for the whole device, replaced after a new confirmed snapshot. No background network.
 */
internal object OperationReminderManager {
    private const val PREFS = "btt_operation_reminder_v1"
    private const val CHANNEL = "btt_operation_reminders"
    private const val ACTION = "com.zeekoltd.breakthethrones.REVIEW_OPERATION"
    private const val CODE = 11201
    private const val NOTICE = 11202
    private const val TAG = "btt_operation_reminder"
    private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun notificationManager(c: Context) = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private fun alarmManager(c: Context) = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    private fun alarmIntent(c: Context) = Intent(c, OperationReminderReceiver::class.java).setAction(ACTION)

    fun enabled(c: Context) = prefs(c).getBoolean("enabled", false)
    fun allowed(c: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(c).areNotificationsEnabled() &&
            (Build.VERSION.SDK_INT < 26 || notificationManager(c).getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE)

    @Synchronized fun setEnabled(c: Context, enabled: Boolean) {
        if (!prefs(c).edit().putBoolean("enabled", enabled).commit()) return
        if (!enabled) clearAlarm(c)
    }

    /** New screen/profile invalidates both earlier pending broadcasts and visible notices. */
    @Synchronized fun activate(c: Context): String {
        clearAlarm(c)
        val session = UUID.randomUUID().toString()
        return if (prefs(c).edit().putString("session", session).commit()) session else ""
    }
    @Synchronized fun current(c: Context, session: String) = session.isNotEmpty() && prefs(c).getString("session", "") == session

    @Synchronized fun invalidate(c: Context) {
        clearAlarm(c)
        prefs(c).edit().remove("session").commit()
    }
    @Synchronized fun pauseSchedule(c: Context, session: String) {
        if (current(c, session) && prefs(c).contains("alarm")) clearAlarm(c)
    }
    @Synchronized fun dismissNotice(c: Context) {
        runCatching { notificationManager(c).cancel(TAG, NOTICE) }
    }

    private fun clearAlarm(c: Context) {
        // Clear persisted capability before cancellation; late/batched delivery is inert.
        if (prefs(c).contains("alarm")) prefs(c).edit().remove("alarm").commit()
        runCatching {
            PendingIntent.getBroadcast(c, CODE, alarmIntent(c), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)?.let {
                alarmManager(c).cancel(it); it.cancel()
            }
        }
        dismissNotice(c)
    }

    private fun candidates(s: StrategySnapshot): List<OperationReminderPolicy.Candidate> =
        CityAgendaSnapshot(s).rows.mapNotNull { r ->
            // Final return/finish for jobs; next transition for duties with no final deadline.
            // Indefinite duties, such as permanent garrison, are omitted.
            val end = r.finishAtMs ?: r.nextAtMs ?: return@mapNotNull null
            OperationReminderPolicy.Candidate(Group.valueOf(r.group.name), end)
        }

    @Synchronized fun reconcile(c: Context, session: String, route: PreviewCityRoute?, snapshot: StrategySnapshot) {
        if (!current(c, session)) return
        if ((!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER) || !enabled(c) || !allowed(c)) { pauseSchedule(c, session); return }
        val plan = runCatching {
            OperationReminderPolicy.plan(snapshot.serverMs, snapshot.receivedElapsedMs, SystemClock.elapsedRealtime(), candidates(snapshot))
        }.getOrNull()
        if (plan == null) { pauseSchedule(c, session); return }
        val prior = readAlarm(c)
        // No repeated alarms on periodic identical server reads.
        if (prior != null && prior.optString("session") == session && prior.optLong("deadline") == plan.deadlineMs &&
            kotlin.math.abs(prior.optLong("elapsed") - plan.elapsedAtMs) <= 1000L) return
        clearAlarm(c)
        val token = UUID.randomUUID().toString()
        val data = JSONObject().put("session", session).put("token", token)
            .put("deadline", plan.deadlineMs).put("elapsed", plan.elapsedAtMs)
            .put("slot", route?.slot ?: "").put("external", route?.external ?: false)
        if (!prefs(c).edit().putString("alarm", data.toString()).commit()) return
        try {
            val pi = PendingIntent.getBroadcast(c, CODE, alarmIntent(c).putExtra("token", token),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            alarmManager(c).setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, plan.elapsedAtMs, pi)
        } catch (_: Exception) { clearAlarm(c) }
    }
    private fun readAlarm(c: Context) = runCatching { JSONObject(prefs(c).getString("alarm", "") ?: "") }.getOrNull()

    @Synchronized fun receive(c: Context, intent: Intent) {
        if (intent.action != ACTION || (!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER)) return
        val data = readAlarm(c) ?: return
        if (!OperationReminderPolicy.matches(prefs(c).getString("session", null), data.optString("session"),
                data.optString("token"), intent.getStringExtra("token"))) return
        val whenElapsed = data.optLong("elapsed", -1)
        if (SystemClock.elapsedRealtime() < whenElapsed) return
        // Consume before rendering. Duplicate alarm delivery and a canceled operation cannot reappear.
        if (!prefs(c).edit().remove("alarm").commit()) return
        if (!OperationReminderPolicy.deliverable(whenElapsed, SystemClock.elapsedRealtime()) ||
            !enabled(c) || !allowed(c) || MobsApplication.isActivityVisible()) return
        LanguageManager.init(c)
        val tr = LanguageManager::tr
        if (Build.VERSION.SDK_INT >= 26) notificationManager(c).createNotificationChannel(
            NotificationChannel(CHANNEL, tr("تذكيرات العمليات", "Operation reminders"), NotificationManager.IMPORTANCE_DEFAULT))
        // Stage must pass its normal authentication entry; no credentials in the notification.
        val tap = runCatching {
            if (BuildConfig.BTT_STAGE_PREVIEW || BuildConfig.BTT_LIVE_SERVER || data.optString("slot").isEmpty()) Intent(c, SplashActivity::class.java)
            else PreviewCityRoute(data.getString("slot"), data.getBoolean("external")).city(c)
        }.getOrNull() ?: return
        tap.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        val notice = NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle(tr("كسر العروش • تذكير بالعمليات", "Break the Thrones • operation reminder"))
            .setContentText(tr("حل موعد إحدى العمليات وفق آخر مزامنة. افتح اللعبة للتحقق.", "A deadline from your last sync is due. Open the game to verify."))
            .setAutoCancel(true).setOnlyAlertOnce(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(PendingIntent.getActivity(c, NOTICE, tap, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            .build()
        runCatching { notificationManager(c).notify(TAG, NOTICE, notice) }
    }
}

class OperationReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) OperationReminderManager.invalidate(context)
        else OperationReminderManager.receive(context, intent)
    }
}

/** Explicit choice; never request Android notification permission on entry. */
internal class OperationReminderControls(private val activity: AppCompatActivity, private val changed: () -> Unit) {
    private val permission = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        OperationReminderManager.setEnabled(activity, granted && OperationReminderManager.allowed(activity))
        changed()
    }
    fun label(): String = if (OperationReminderManager.enabled(activity))
        LanguageManager.tr("تذكيرات العمليات: مفعلة", "Operation reminders: on")
    else LanguageManager.tr("تذكيرات العمليات: متوقفة", "Operation reminders: off")

    fun show() {
        val tr = LanguageManager::tr
        val enabled = OperationReminderManager.enabled(activity)
        AlertDialog.Builder(activity).setTitle(label())
            .setMessage(tr("تذكير اختياري بأقرب موعد وفق آخر مزامنة للحساب المعروض فقط. لا يؤكد إكمال العمل؛ افتح اللعبة للتحقق. قد يؤخر النظام التنبيه. يلزم تحديث الحالة بعد إعادة تشغيل الهاتف.",
                "Optional reminder of the nearest deadline from the last sync for the displayed profile only. It does not confirm completion; open the game to verify. Android may delay it. Refresh after a device restart."))
            .setNegativeButton(tr("إغلاق", "Close"), null)
            .setPositiveButton(if (enabled) tr("إيقاف", "Turn off") else tr("تفعيل", "Turn on")) { _, _ ->
                if (enabled) { OperationReminderManager.setEnabled(activity, false); changed() }
                else if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                else if (OperationReminderManager.allowed(activity)) { OperationReminderManager.setEnabled(activity, true); changed() }
                else Toast.makeText(activity, tr("اسمح بالإشعارات من إعدادات الهاتف أولاً.", "Allow notifications in Android settings first."), Toast.LENGTH_LONG).show()
            }.show()
    }
}
