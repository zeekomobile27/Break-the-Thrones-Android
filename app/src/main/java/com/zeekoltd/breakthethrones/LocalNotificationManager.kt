package com.zeekoltd.breakthethrones

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

object LocalNotificationManager {
    
    fun scheduleNotification(context: Context, id: Int, title: String, message: String, delayMillis: Long) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, NotificationReceiver::class.java).apply {
            // 💡 [مُصلح] إضافة حركة فريدة جداً لمنع دمج ومسح المنبهات
            action = "com.zeekoltd.breakthethrones.ALARM_$id"
            putExtra("title", title)
            putExtra("message", message)
        }
        
        val pendingIntentFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getBroadcast(context, id, intent, pendingIntentFlags)
        
        val triggerTime = System.currentTimeMillis() + delayMillis

        try {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
        } catch (e: SecurityException) {
            alarmManager.set(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
        }
    }

    fun cancelNotification(context: Context, id: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, NotificationReceiver::class.java).apply {
            action = "com.zeekoltd.breakthethrones.ALARM_$id"
        }
        
        val pendingIntentFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getBroadcast(context, id, intent, pendingIntentFlags)
        alarmManager.cancel(pendingIntent)
    }
}
