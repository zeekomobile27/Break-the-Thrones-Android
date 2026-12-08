package com.zeekoltd.breakthethrones

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import kotlin.random.Random

class NotificationReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            LocalNotificationManager.restoreScheduledNotifications(context)
            return
        }
        LanguageManager.init(context)
        val ownerIdentity = intent.getStringExtra("owner_identity").orEmpty()
        if (ownerIdentity.isBlank() || ownerIdentity != PlayerSaveStorage.localIdentity(context)) return
        val notificationId = intent.getIntExtra("notification_id", -1)
        if (notificationId >= 0) LocalNotificationManager.consume(context, notificationId, ownerIdentity)
        val event = intent.getStringExtra("event_key").orEmpty()
        val subject = intent.getStringExtra("subject").orEmpty()
        val level = intent.getIntExtra("level", 0)
        val localized = localize(event, subject, level)

        if (MobsApplication.isActivityVisible()) return

        val title = localized?.first ?: LanguageManager.tr("كسر العروش", "Break the Thrones")
        val message = localized?.second ?: (intent.getStringExtra("message")?.takeIf { it.isNotBlank() } ?: LanguageManager.tr("أيها القائد، إمبراطوريتك بحاجة إليك!", "Commander, your empire needs you!"))
        showNotification(context, title, message)
    }

    private fun localize(event: String, subjectKey: String, level: Int): Pair<String, String>? {
        val subject = localizedSubject(event, subjectKey)
        return when (event) {
        "construction" -> LanguageManager.tr("أعمال البناء", "Construction") to LanguageManager.tr("اكتمل تطوير $subject إلى المستوى $level.", "$subject upgrade to level $level is complete.")
        "training" -> LanguageManager.tr("معسكر التدريب", "Training Camp") to LanguageManager.tr("اكتمل تدريب القوات في $subject.", "Troop training at $subject is complete.")
        "healing" -> LanguageManager.tr("دار الشفاء", "Hospital") to LanguageManager.tr("تعافى الجنود الجرحى وأصبحوا جاهزين.", "Wounded troops have recovered and are ready.")
        "hero_upgrade" -> LanguageManager.tr("قاعة الأساطير", "Hall of Legends") to LanguageManager.tr("اكتملت ترقية البطل $subject.", "Hero $subject upgrade is complete.")
        "weapon_forging" -> LanguageManager.tr("الحدادة", "Blacksmith") to LanguageManager.tr("اكتمل تجهيز السلاح $subject.", "Weapon $subject is ready.")
        "season_end" -> LanguageManager.tr("انتهى الموسم", "Season ended") to LanguageManager.tr("انتهى موسم الساحة. عُد لاستلام الجوائز.", "The Arena season ended. Return to claim rewards.")
        "surprise_attack" -> LanguageManager.tr("هجوم مباغت", "Surprise attack") to LanguageManager.tr("هناك هجوم محاكى قادم من $subject. افتح اللعبة لمتابعة الحالة.", "A simulated attack from $subject is approaching. Open the game to review it.")
        else -> null
        }
    }

    private fun localizedSubject(event: String, key: String): String {
        val entries: Map<String, Pair<String, String>> = when (event) {
            "construction", "training" -> mapOf(
                "CASTLE" to ("القلعة المركزية" to "Central Castle"), "FARM_1" to ("مزرعة القمح" to "Wheat Farm"),
                "MINE_1" to ("منجم الحديد" to "Iron Mine"), "GOLD_1" to ("منجم الذهب" to "Gold Mine"),
                "BARRACKS_1" to ("ثكنة المشاة" to "Infantry Barracks"), "BARRACKS_2" to ("ثكنة الفرسان" to "Cavalry Barracks"),
                "HOSPITAL" to ("دار الشفاء" to "Hospital"))
            "hero_upgrade" -> mapOf("1" to ("صقر البيداء" to "Desert Falcon"), "2" to ("ضرغام الليل" to "Night Lion"),
                "3" to ("غضب الجبال" to "Mountain Wrath"), "4" to ("رعد الصحراء" to "Desert Thunder"),
                "5" to ("سيف العاصفة" to "Storm Sword"), "6" to ("كاسر الأمواج" to "Wave Breaker"),
                "7" to ("أميرة الحرب" to "War Princess"), "8" to ("ساحرة المجد" to "Glory Witch"))
            "weapon_forging" -> mapOf("1" to ("سيف اللهب الملعون" to "Cursed Flame Sword"), "2" to ("فأس الجليد" to "Ice Axe"),
                "3" to ("درع الجبابرة" to "Titan Shield"), "4" to ("رمح التنين الأسطوري" to "Legendary Dragon Spear"))
            else -> emptyMap()
        }
        val pair = entries[key] ?: return key
        return if (LanguageManager.currentLang == "en") pair.second else pair.first
    }

    private fun showNotification(context: Context, title: String, message: String) {
        val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "mobs_of_glory_channel"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, LanguageManager.tr("إشعارات الإمبراطورية", "Empire Notifications"), NotificationManager.IMPORTANCE_HIGH).apply {
                description = LanguageManager.tr("تنبيهات البناء، التدريب، والأحداث", "Alerts for building, training, and events")
                enableLights(true)
                enableVibration(true)
            }
            notificationManager.createNotificationChannel(channel)
        }

        val tapIntent = Intent(context, SplashActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        }
        
        val pendingIntentFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE else PendingIntent.FLAG_UPDATE_CURRENT
        val pendingIntent = PendingIntent.getActivity(context, 0, tapIntent, pendingIntentFlags)

        val builder = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_launcher) 
            .setContentTitle(title)
            .setContentText(message)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(pendingIntent)

        notificationManager.notify(Random.nextInt(), builder.build())
    }
}
