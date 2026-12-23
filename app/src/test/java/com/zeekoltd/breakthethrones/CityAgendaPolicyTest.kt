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
    @Test fun privateMailDigestRejectsMismatchesAndExpires() {
        val raw = mapOf("realm" to "demo-realm-1", "playerRevision" to 7,
            "revision" to 3, "serverTimeMs" to 100, "unread" to 4, "archived" to 1, "retained" to 6)
        val digest = CityMailDigest.parse(raw, "demo-realm-1", 7, 99, 1000)
        assertEquals(4, digest.unread)
        assertTrue(digest.validFor("demo-realm-1", 7, 90_999L))
        assertFalse(digest.validFor("demo-realm-1", 7, 91_000L))
        assertFalse(digest.validFor("demo-realm-2", 7, 1000))
        assertFalse(digest.validFor("demo-realm-1", 8, 1000))
        assertFalse(digest.validFor("demo-realm-1", 7, 999))
        assertTrue(CityMailDigest.shouldRead(0, -1))
        assertFalse(CityMailDigest.shouldRead(29_999, 0))
        assertTrue(CityMailDigest.shouldRead(30_000, 0))
        assertTrue(runCatching { CityMailDigest.parse(raw, "demo-realm-2", 7, 99, 1000) }.isFailure)
        assertTrue(runCatching { CityMailDigest.parse(raw, "demo-realm-1", 8, 99, 1000) }.isFailure)
        assertTrue(runCatching { CityMailDigest.parse(raw, "demo-realm-1", 7, 101, 1000) }.isFailure)
        assertTrue(runCatching { CityMailDigest.parse(raw + ("unread" to 6), "demo-realm-1", 7, 99, 1000) }.isFailure)
        assertTrue(runCatching { CityMailDigest.parse(raw + ("messages" to emptyList<String>()), "demo-realm-1", 7, 99, 1000) }.isFailure)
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
