package com.zeekoltd.breakthethrones

import android.content.Context
import android.content.Intent

/** Explicit, internal preview route. No real account identifier or saved state travels in an Intent. */
data class PreviewCityRoute(val slot: String, val external: Boolean) {
    init { require(if (BuildConfig.BTT_LIVE_SERVER) slot == "P" && !external else if (BuildConfig.BTT_STAGE_PREVIEW) slot == "S" && !external else slot in (if (external) listOf("A", "B") else listOf("A", "B", "C", "D", "E"))) }

    fun city(context: Context): Intent = Intent(context, if (BuildConfig.BTT_LIVE_SERVER) MainActivity::class.java else OfflineStrategyActivity::class.java)
        .putExtra(SLOT, slot).putExtra(EXTERNAL, external)
    fun council(context: Context, section: Section): Intent =
        Intent().setClassName(context.packageName, if (BuildConfig.BTT_LIVE_SERVER) when(section) { Section.WORLD -> "com.zeekoltd.breakthethrones.BattlefieldActivity"; Section.PALACE -> "com.zeekoltd.breakthethrones.PalaceActivity"; else -> "com.zeekoltd.breakthethrones.KingdomSceneActivity" } else "com.zeekoltd.breakthethrones.SharedAllianceActivity")
            .putExtra(SLOT, slot).putExtra(EXTERNAL, external).putExtra(SECTION, section.name)

    enum class Section(val destination: ConnectedCityDestination? = null) {
        ALLIANCE, WORLD, PALACE, MAIL, OCCASIONS, PROVINCES, FRONTIER, ARMY, FORMATIONS, COMMAND_REPORTS, HEROES, EQUIPMENT, PERSONNEL, DIPLOMACY, CHARTERS, CITY_MARCHES, RALLIES, JOURNEYS, TRIALS, OPERATIONS,
        KINGDOMS(ConnectedCityDestination.KINGDOMS),
        ROYAL_COURT(ConnectedCityDestination.ROYAL_COURT),
        SEASONS(ConnectedCityDestination.SEASONS),
        TERRITORY(ConnectedCityDestination.TERRITORY),
        ALLIANCE_COORDINATION(ConnectedCityDestination.ALLIANCE_COORDINATION),
        EXCHANGE(ConnectedCityDestination.EXCHANGE),
        DEVELOPMENT(ConnectedCityDestination.DEVELOPMENT),
        CASTLE_ROADMAP(ConnectedCityDestination.CASTLE_ROADMAP),
        WORK_SPEEDUPS(ConnectedCityDestination.WORK_SPEEDUPS),
        WORK_RECEIPTS(ConnectedCityDestination.WORK_RECEIPTS),
        PRODUCTION(ConnectedCityDestination.PRODUCTION),
        LOGISTICS(ConnectedCityDestination.LOGISTICS),
        TRADE(ConnectedCityDestination.TRADE),
        HERITAGE(ConnectedCityDestination.HERITAGE),
        ACADEMY(ConnectedCityDestination.ACADEMY),
        COMPENSATIONS(ConnectedCityDestination.COMPENSATIONS)
    }
    companion object {
        private const val SLOT = "btt.preview.city.slot"
        private const val EXTERNAL = "externalEmulator"
        private const val SECTION = "btt.preview.city.section"
        fun read(intent: Intent): PreviewCityRoute? {
            if (!BuildConfig.BTT_OFFLINE_PREVIEW && !BuildConfig.BTT_STAGE_PREVIEW && !BuildConfig.BTT_LIVE_SERVER) return null
            val slot = intent.getStringExtra(SLOT) ?: run { require(!BuildConfig.BTT_STAGE_PREVIEW); require(!BuildConfig.BTT_LIVE_SERVER); return null }
            return PreviewCityRoute(slot, intent.getBooleanExtra(EXTERNAL, false))
        }
        fun section(intent: Intent): Section = Section.values().firstOrNull { it.name == intent.getStringExtra(SECTION) } ?: Section.ALLIANCE
    }
}
