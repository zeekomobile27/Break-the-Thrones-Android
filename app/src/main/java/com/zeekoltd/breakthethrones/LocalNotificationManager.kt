package com.zeekoltd.breakthethrones

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONObject

/** Local reminders remain scoped to the save identity and translated when delivered. */
object LocalNotificationManager {
    private const val PREFS = "BTT_NotificationSchedule"
    private const val KEY = "events"

    fun scheduleNotification(context: Context, id: Int, title: String, message: String, delayMillis: Long) {
        val lang = context.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE).getString("APP_LANGUAGE", "ar") ?: "ar"
        schedule(context, id, System.currentTimeMillis() + delayMillis.coerceAtLeast(0L), title, message, lang, null, "", 0)
    }

    fun scheduleEvent(context: Context, id: Int, eventKey: String, subject: String = "", level: Int = 0, delayMillis: Long) {
        val stableSubject = stableSubjectKey(eventKey, subject)
        schedule(context, id, System.currentTimeMillis() + delayMillis.coerceAtLeast(0L), "", "", "", eventKey, stableSubject, level)
    }

    private fun stableSubjectKey(event: String, subject: String): String = when (event) {
        "construction", "training" -> GameState.myPlots.firstOrNull { it.name == subject || it.idCode == subject }?.idCode ?: subject
        "hero_upgrade" -> GameState.myHeroes.firstOrNull { it.name == subject }?.id?.toString() ?: subject
        "weapon_forging" -> GameState.arsenal.firstOrNull { it.name == subject }?.id?.toString() ?: subject
        else -> subject
    }

    private fun schedule(context: Context, id: Int, at: Long, title: String, body: String, lang: String, event: String?, subject: String, level: Int) {
        val identity = PlayerSaveStorage.localIdentity(context)
        val alarmCode = alarmCode(identity, id)
        val key = storageKey(identity, id)
        val all = read(context)
        all.put(key, JSONObject().put("eventId", id).put("ownerIdentity", identity).put("alarmCode", alarmCode)
            .put("at", at).put("title", title).put("body", body).put("lang", lang).put("event", event ?: "")
            .put("subject", subject).put("level", level))
        persist(context, all)
        scheduleAlarm(context, alarmCode, id, identity, at, title, body, event ?: "", subject, level)
    }

    private fun alarmCode(identity: String, id: Int) = 31 * identity.hashCode() + id
    private fun storageKey(identity: String, id: Int) = "$identity|$id"

    private fun scheduleAlarm(context: Context, alarmCode: Int, eventId: Int, identity: String, at: Long, title: String, body: String, event: String, subject: String, level: Int) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, NotificationReceiver::class.java).apply {
            action = "com.zeekoltd.breakthethrones.ALARM_${alarmCode}"
            putExtra("notification_id", eventId); putExtra("owner_identity", identity)
            putExtra("title", title); putExtra("message", body)
            putExtra("event_key", event); putExtra("subject", subject); putExtra("level", level)
        }
        val pi = PendingIntent.getBroadcast(context, alarmCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        try { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi) else am.set(AlarmManager.RTC_WAKEUP, at, pi) }
        catch (_: SecurityException) { am.set(AlarmManager.RTC_WAKEUP, at, pi) }
    }

    fun cancelNotification(context: Context, id: Int) {
        val identity = PlayerSaveStorage.localIdentity(context)
        cancel(context, alarmCode(identity, id))
        val all = read(context); all.remove(storageKey(identity, id)); all.remove(id.toString()); persist(context, all)
    }

    fun consume(context: Context, id: Int, identity: String) {
        val all = read(context); all.remove(storageKey(identity, id)); persist(context, all)
    }

    fun restoreScheduledNotifications(context: Context) {
        val all = read(context)
        val keys = all.keys()
        while (keys.hasNext()) {
            val value = all.optJSONObject(keys.next()) ?: continue
            val identity = value.optString("ownerIdentity", "legacy")
            val eventId = value.optInt("eventId", -1)
            val alarmCode = value.optInt("alarmCode", eventId)
            if (eventId < 0) continue
            val at = value.optLong("at", 0L).coerceAtLeast(System.currentTimeMillis() + 1_000L)
            scheduleAlarm(context, alarmCode, eventId, identity, at, value.optString("title"), value.optString("body"), value.optString("event"), value.optString("subject"), value.optInt("level"))
        }
    }

    fun cancelForIdentity(context: Context, identity: String) {
        val all = read(context)
        val keys = all.keys()
        val toRemove = mutableListOf<String>()
        while (keys.hasNext()) {
            val key = keys.next()
            val event = all.optJSONObject(key) ?: continue
            if (event.optString("ownerIdentity") == identity || (event.optString("ownerIdentity").isBlank() && identity == PlayerSaveStorage.localGuestIdentity(context))) {
                cancel(context, event.optInt("alarmCode", event.optInt("eventId", key.toIntOrNull() ?: -1)))
                toRemove += key
            }
        }
        toRemove.forEach(all::remove)
        persist(context, all)
    }

    fun cancelAll(context: Context) {
        val all = read(context); val keys = all.keys()
        val codes = mutableListOf<Int>()
        while (keys.hasNext()) all.optJSONObject(keys.next())?.let { codes += it.optInt("alarmCode", it.optInt("eventId", -1)) }
        codes.filter { it >= 0 }.forEach { cancel(context, it) }
        persist(context, JSONObject())
    }

    private fun cancel(context: Context, code: Int) {
        if (code < 0) return
        val intent = Intent(context, NotificationReceiver::class.java).apply { action = "com.zeekoltd.breakthethrones.ALARM_$code" }
        val pi = PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pi)
        pi.cancel()
    }

    private fun read(context: Context) = runCatching {
        JSONObject(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "{}") ?: "{}")
    }.getOrDefault(JSONObject())

    private fun persist(context: Context, value: JSONObject) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, value.toString()).commit()
    }
}
