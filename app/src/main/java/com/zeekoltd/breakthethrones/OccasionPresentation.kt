package com.zeekoltd.breakthethrones

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Uses the already adopted historical illustration library; no new camera or scene geometry. */
object OccasionPresentation {
    fun title(id: String): String = when(id) {
        "BUILDERS_CONGRESS_V1" -> LanguageManager.tr("ملتقى البنّائين","Builders' congress")
        "HARVEST_FAIR_V1" -> LanguageManager.tr("موسم الحصاد","Harvest fair")
        "SCHOLARS_FORUM_V1" -> LanguageManager.tr("مجلس العلماء","Scholars' forum")
        "CARAVAN_FAIR_V1" -> LanguageManager.tr("ملتقى القوافل","Caravan fair")
        "ROYAL_MUSTER_FAIR_V1" -> LanguageManager.tr("استعراض الديوان","Royal muster")
        "HERO_REVIEW_V1" -> LanguageManager.tr("مجلس القادة","Heroes' review")
        else -> LanguageManager.tr("مناسبة ملكية","Royal occasion")
    }
    fun art(id: String): Int = when(id) {
        "BUILDERS_CONGRESS_V1" -> R.drawable.btt_art_project
        "HARVEST_FAIR_V1" -> R.drawable.btt_art_wheat_farm
        "SCHOLARS_FORUM_V1" -> R.drawable.btt_art_wisdom
        "CARAVAN_FAIR_V1" -> R.drawable.btt_art_caravan
        "ROYAL_MUSTER_FAIR_V1" -> R.drawable.btt_art_legion
        "HERO_REVIEW_V1" -> R.drawable.btt_art_heroes
        else -> R.drawable.btt_art_festival
    }
    fun error(reason: String): String? = when(reason) {
        "OCCASION_WINDOW_CHANGED" -> LanguageManager.tr("تغير موعد المناسبة. حدّث الجدول.","The occasion window changed. Refresh the calendar.")
        "OCCASION_ALREADY_ENROLLED" -> LanguageManager.tr("لديك مشاركة في هذه الفترة بالفعل.","Already enrolled during this period.")
        "OCCASION_LOCKED" -> LanguageManager.tr("لم تتحقق شروط القلعة أو المملكة.","Castle or realm requirements are not met.")
        "OCCASION_REWARD_NOT_AVAILABLE" -> LanguageManager.tr("الاستحقاق غير متاح أو مستلم بالفعل. حدّث المكافآت.","Reward unavailable or already claimed. Refresh rewards.")
        "OCCASION_NOT_ENROLLED" -> LanguageManager.tr("لم تسجل في هذه المناسبة.","You are not enrolled in this occasion.")
        "OCCASION_PUBLIC_INTEGRITY","OCCASION_CALENDAR_INTEGRITY","OCCASION_INTEGRITY" -> LanguageManager.tr("تعذر التحقق من سجل المناسبة. لم يُعتمد الطلب.","Occasion record could not be verified. Request not accepted.")
        else -> null
    }
    fun date(ms: Long): String = SimpleDateFormat("dd/MM HH:mm 'UTC'",Locale.US).apply { timeZone=TimeZone.getTimeZone("UTC") }.format(Date(ms))
}
