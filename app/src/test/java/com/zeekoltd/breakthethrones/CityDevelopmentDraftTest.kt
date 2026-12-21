package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class CityDevelopmentDraftTest {
    @Test fun oneWorkPerGroupAndCanonicalOrder() {
        val d=CityDevelopmentDraft();d.bind("A",4)
        assertTrue(d.select("HOSPITAL","heal","Heal",12,100))
        assertTrue(d.select("CONSTRUCTION","build","Build",1,1))
        assertTrue(d.select("HOSPITAL","heal2","Heal 2",5,20))
        assertEquals(listOf("CONSTRUCTION","HOSPITAL"),d.orders().map{it.group})
        assertEquals("heal2",d.get("HOSPITAL")?.actionJson)
        assertFalse(d.select("UNKNOWN","x","x",1,1))
        assertFalse(d.select("INFANTRY","x","x",101,100))
        assertFalse(d.select("INFANTRY","x","x",0,100))
        assertFalse(d.select("INFANTRY","x","x",1,10001))
        d.clear("HOSPITAL");assertEquals(1,d.orders().size)
    }
    @Test fun resyncOrDifferentProfileDiscardsStaleDraft() {
        val d=CityDevelopmentDraft();d.bind("A",2);d.select("HERO","x","x",1,1)
        d.bind("A",2);assertEquals(1,d.orders().size)
        d.bind("A",3);assertTrue(d.orders().isEmpty())
        d.select("HERO","x","x",1,1);d.bind("B",3);assertTrue(d.orders().isEmpty())
    }
}
