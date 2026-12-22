package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class ConnectedCityDestinationTest {
    @Test fun everyDestinationIsUniqueAndBounded() {
        val all = ConnectedCityDestination.values().toList()
        assertEquals(16, all.size)
        assertEquals(all.size, all.map { listOf(it.tab, it.work, it.operation, it.kingdom, it.charter, it.mail, it.territory, it.coordination) }.distinct().size)
        for (d in all) {
            assertTrue(d.tab in 0..8)
            assertTrue(d.work in 0..7 && d.operation in 0..5)
            assertTrue(d.kingdom in 0..6 && d.charter in 0..5 && d.mail in 0..2)
            assertTrue(d.work == 0 || d.tab == 4)
            assertTrue(d.operation == 0 || d.tab == 4 && d.work == 5)
            assertTrue(d.kingdom == 0 || d.tab == 7)
            assertTrue(d.charter == 0 || d.tab == 8)
            assertTrue(d.mail == 0 || d.tab == 5)
            assertTrue(!d.territory || d.tab == 0)
            assertTrue(!d.coordination || d.tab == 0 && !d.territory)
            assertEquals(d, PreviewCityRoute.Section.valueOf(d.name).destination)
        }
    }

    @Test fun workDesksAndKingdomRoutesOpenTheExpectedPanels() {
        assertEquals(4, ConnectedCityDestination.DEVELOPMENT.operation)
        assertEquals(5, ConnectedCityDestination.CASTLE_ROADMAP.operation)
        assertEquals(2, ConnectedCityDestination.WORK_SPEEDUPS.operation)
        assertEquals(3, ConnectedCityDestination.WORK_RECEIPTS.operation)
        assertEquals(1, ConnectedCityDestination.PRODUCTION.operation)
        assertEquals(5, ConnectedCityDestination.KINGDOMS.kingdom)
        assertEquals(6, ConnectedCityDestination.ROYAL_COURT.kingdom)
        assertEquals(4, ConnectedCityDestination.EXCHANGE.charter)
        assertEquals(2, ConnectedCityDestination.COMPENSATIONS.mail)
        assertTrue(ConnectedCityDestination.TERRITORY.territory)
        assertTrue(ConnectedCityDestination.ALLIANCE_COORDINATION.coordination)
        assertNull(PreviewCityRoute.Section.WORLD.destination)
        assertNull(PreviewCityRoute.Section.ARMY.destination)
    }
}
