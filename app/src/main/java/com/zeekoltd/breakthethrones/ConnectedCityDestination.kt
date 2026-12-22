package com.zeekoltd.breakthethrones

/** Initial chamber selection for the same authenticated city profile.
 * Values identify existing chamber sections; no account data or command is carried.
 */
enum class ConnectedCityDestination(
    val tab: Int,
    val work: Int = 0,
    val operation: Int = 0,
    val kingdom: Int = 0,
    val charter: Int = 0,
    val mail: Int = 0,
    val territory: Boolean = false,
    val coordination: Boolean = false
) {
    KINGDOMS(7, kingdom = 5),
    ROYAL_COURT(7, kingdom = 6),
    SEASONS(7, kingdom = 1),
    TERRITORY(0, territory = true),
    ALLIANCE_COORDINATION(0, coordination = true),
    EXCHANGE(8, charter = 4),
    DEVELOPMENT(4, work = 5, operation = 4),
    CASTLE_ROADMAP(4, work = 5, operation = 5),
    WORK_SPEEDUPS(4, work = 5, operation = 2),
    WORK_RECEIPTS(4, work = 5, operation = 3),
    PRODUCTION(4, work = 5, operation = 1),
    LOGISTICS(4, work = 6),
    TRADE(4, work = 4),
    HERITAGE(4, work = 1),
    ACADEMY(4, work = 2),
    COMPENSATIONS(5, mail = 2)
}
