package com.zeekoltd.breakthethrones

import android.content.Context

object LanguageManager {
    var currentLang: String = "ar"

    fun init(context: Context) {
        val prefs = context.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        // إذا لم يجد لغة محفوظة، سيعتبرها العربية افتراضياً
        currentLang = prefs.getString("APP_LANGUAGE", "ar") ?: "ar"
    }

    fun setLanguage(context: Context, lang: String) {
        currentLang = lang
        val prefs = context.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
        prefs.edit().putString("APP_LANGUAGE", lang).apply()
    }

    fun tr(ar: String, en: String): String {
        return if (currentLang == "en") en else ar
    }
}
