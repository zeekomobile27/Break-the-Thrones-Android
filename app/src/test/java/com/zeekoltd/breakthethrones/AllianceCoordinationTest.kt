package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class AllianceCoordinationTest {
    @Test fun exactExpiryAndCooldown() {
        val w=CoordinationWindow(CoordinationKind.PROJECTS,7201000L,61000L)
        assertEquals(CoordinationKind.PROJECTS,w.active(7200999L))
        assertNull(w.active(7201000L))
        assertTrue(w.canSet(null,1000L))
        assertFalse(w.canSet(CoordinationKind.RALLIES,60999L))
        assertTrue(w.canSet(CoordinationKind.RALLIES,61000L))
        assertFalse(w.canSet(CoordinationKind.PROJECTS,61000L))
        assertTrue(w.canSet(CoordinationKind.PROJECTS,7201000L))
        val cleared=CoordinationWindow(null,null,100000L)
        assertFalse(cleared.canSet(null,50000L))
        assertFalse(cleared.canSet(CoordinationKind.PALACE,99999L))
        assertTrue(cleared.canSet(CoordinationKind.PALACE,100000L))
    }

    @Test fun rejectImpossibleAggregateAndIncompleteWindow() {
        val base=CoordinationKind.entries.associateWith { 0 }
        assertEquals(50,CoordinationCounts(50,base+(CoordinationKind.PALACE to 50)).membership)
        assertTrue(runCatching{CoordinationCounts(50,base+(CoordinationKind.PALACE to 51))}.isFailure)
        assertTrue(runCatching{CoordinationCounts(1,base+(CoordinationKind.PALACE to 1)+(CoordinationKind.RALLIES to 1))}.isFailure)
        assertTrue(runCatching{CoordinationCounts(1,base-CoordinationKind.PROJECTS)}.isFailure)
        assertTrue(runCatching{CoordinationWindow(null,1000L,0L)}.isFailure)
        assertTrue(runCatching{CoordinationWindow(CoordinationKind.CITY_WORKS,null,0L)}.isFailure)
    }
}
