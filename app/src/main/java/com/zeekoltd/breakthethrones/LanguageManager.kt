package com.zeekoltd.breakthethrones

import android.content.Context

object LanguageManager {
    var currentLang: String = "ar"

    fun localizedContext(context: Context): Context {
        val selected = context.getSharedPreferences("MobsOfGlorySettings", Context.MODE_PRIVATE)
            .getString("APP_LANGUAGE", "ar") ?: "ar"
        val config = android.content.res.Configuration(context.resources.configuration)
        val direction = config.screenLayout and android.content.res.Configuration.SCREENLAYOUT_LAYOUTDIR_MASK
        config.setLocale(java.util.Locale.forLanguageTag(if (selected == "en") "en" else "ar"))
        // Preserve the existing scene geometry and layout direction; only localize text resources.
        config.screenLayout = (config.screenLayout and android.content.res.Configuration.SCREENLAYOUT_LAYOUTDIR_MASK.inv()) or direction
        return android.view.ContextThemeWrapper(context, 0).apply { applyOverrideConfiguration(config) }
    }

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
