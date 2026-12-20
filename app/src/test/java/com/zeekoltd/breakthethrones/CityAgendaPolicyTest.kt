package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class CityAgendaPolicyTest {
    @Test fun idleAndUrgentReadSchedule() {
        assertFalse(CityAgendaPolicy.shouldSync(44_999L,45_000L,-1,false,false))
        assertTrue(CityAgendaPolicy.shouldSync(45_000L,45_000L,-1,false,false))
        assertTrue(CityAgendaPolicy.shouldSync(10L,45_000L,-1,true,false))
        assertTrue(CityAgendaPolicy.shouldSync(10L,45_000L,-1,false,true))
        assertFalse(CityAgendaPolicy.shouldSync(4_999L,45_000L,0L,true,true))
        assertTrue(CityAgendaPolicy.shouldSync(5_000L,45_000L,0L,true,false))
        assertFalse(CityAgendaPolicy.shouldSync(5_000L,45_000L,0L,false,false))
    }
    @Test fun focusNeverCrossesKingdom() {
        val point=KingdomFocus("demo-realm-32",999,0)
        assertTrue(point.matches("demo-realm-32"))
        assertFalse(point.matches("demo-realm-1"))
        assertFalse(point.matches(null))
        assertTrue(runCatching { KingdomFocus("demo-realm-33",0,0) }.isFailure)
        assertTrue(runCatching { KingdomFocus("demo-realm-01",0,0) }.isFailure)
        assertTrue(runCatching { KingdomFocus("demo-realm-1",1000,0) }.isFailure)
        assertTrue(runCatching { KingdomFocus("demo-realm-1",0,-1) }.isFailure)
    }
}
