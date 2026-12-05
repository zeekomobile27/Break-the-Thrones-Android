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
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) return

        // 💡 [الرادار الحديدي] نقرأ حالة اللعبة من ملف الحفظ المضمون
        val prefs = context.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        val isForeground = prefs.getBoolean("IS_FOREGROUND", false)
        
        // إذا كان اللاعب داخل اللعبة، انسحب بصمت ولا تظهر الإشعار
        if (isForeground) return 

        val title = intent.getStringExtra("title") ?: LanguageManager.tr("كسر العروش", "Break the Thrones")
        val message = intent.getStringExtra("message") ?: LanguageManager.tr("أيها القائد، إمبراطوريتك بحاجة إليك!", "Commander, your empire needs you!")
        
        showNotification(context, title, message)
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
