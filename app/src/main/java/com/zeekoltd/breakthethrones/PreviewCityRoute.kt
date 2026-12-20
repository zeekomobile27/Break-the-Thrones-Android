package com.zeekoltd.breakthethrones

import android.content.Context
import android.content.Intent

/** Explicit, internal preview route. No real account identifier or saved state travels in an Intent. */
data class PreviewCityRoute(val slot: String, val external: Boolean) {
    init { require(if (BuildConfig.BTT_STAGE_PREVIEW) slot == "S" && !external else slot in (if (external) listOf("A", "B") else listOf("A", "B", "C", "D", "E"))) }

    fun city(context: Context): Intent = Intent(context, OfflineStrategyActivity::class.java)
        .putExtra(SLOT, slot).putExtra(EXTERNAL, external)
    fun council(context: Context, section: Section): Intent =
        Intent().setClassName(context.packageName, "com.zeekoltd.breakthethrones.SharedAllianceActivity")
            .putExtra(SLOT, slot).putExtra(EXTERNAL, external).putExtra(SECTION, section.name)

    enum class Section {
        ALLIANCE, WORLD, PALACE, MAIL, OCCASIONS, PROVINCES, FRONTIER, ARMY, FORMATIONS, COMMAND_REPORTS, HEROES, EQUIPMENT, PERSONNEL, DIPLOMACY, CHARTERS, CITY_MARCHES, RALLIES, JOURNEYS, TRIALS, OPERATIONS
    }
    companion object {
        private const val SLOT = "btt.preview.city.slot"
        private const val EXTERNAL = "externalEmulator"
        private const val SECTION = "btt.preview.city.section"
        fun read(intent: Intent): PreviewCityRoute? {
            if (!BuildConfig.BTT_OFFLINE_PREVIEW) return null
            val slot = intent.getStringExtra(SLOT) ?: run { require(!BuildConfig.BTT_STAGE_PREVIEW); return null }
            return PreviewCityRoute(slot, intent.getBooleanExtra(EXTERNAL, false))
        }
        fun section(intent: Intent): Section = Section.values().firstOrNull { it.name == intent.getStringExtra(SECTION) } ?: Section.ALLIANCE
    }
}
