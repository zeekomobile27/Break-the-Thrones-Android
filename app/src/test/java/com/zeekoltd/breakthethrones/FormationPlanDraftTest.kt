package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class FormationPlanDraftTest {
    private val inf="INFANTRY:1"
    private val cav="CAVALRY:2"
    private val arch="ARCHER:3"
    private val draft=FormationPlanDraft(200,mapOf(inf to 150,cav to 100,arch to 80),setOf(1,2))

    @Test fun allGroupsValidatedBeforeSingleSave(){
        val result=draft.check(1,mapOf(inf to " 100 ",cav to "75",arch to "25"))
        assertTrue(result.valid);assertEquals(200L,result.total)
        assertTrue(draft.check(0,mapOf(inf to "0",cav to "0")).valid)
    }
    @Test fun garrisonRequiresCommanderAndMinimumWithoutChangingOrdinaryPresets(){
        assertTrue(draft.check(1,mapOf(inf to "100")).canStation(1,100))
        assertFalse(draft.check(1,mapOf(inf to "99")).canStation(1,100))
        assertFalse(draft.check(0,mapOf(inf to "100")).canStation(0,100))
        assertFalse(draft.check(3,mapOf(inf to "100")).canStation(3,100))
        assertFalse(draft.check(1,mapOf(inf to "151")).canStation(1,100))
    }
    @Test fun staleStockAndCapacityNeverSilentlyClamped(){
        val excess=draft.check(2,mapOf(inf to "151",cav to "50"))
        assertFalse(excess.valid);assertEquals(setOf(inf),excess.invalidKeys);assertTrue(excess.capacityExceeded)
        val capacity=draft.check(2,mapOf(inf to "130",cav to "90"))
        assertFalse(capacity.valid);assertTrue(capacity.capacityExceeded);assertTrue(capacity.invalidKeys.isEmpty())
    }
    @Test fun rejectsMalformedUnavailableAndLockedHero(){
        for(value in listOf("","-1","1.5","10001","999999999999"))assertFalse(draft.check(1,mapOf(inf to value)).valid)
        assertFalse(draft.check(1,mapOf("SIEGE:1" to "1")).valid)
        assertFalse(draft.check(1,mapOf("INFANTRY:2" to "1")).valid)
        assertFalse(draft.check(3,mapOf(inf to "50")).valid)
    }
    @Test fun canonicalPayloadOmitsZeroAndRejectsEveryInvalidDraft(){
        assertEquals(mapOf(inf to 125,arch to 75),draft.unitsForSave(1,mapOf(inf to " 125 ",cav to "0",arch to "75")))
        assertEquals(emptyMap<String,Int>(),draft.unitsForSave(0,mapOf(inf to "0")))
        assertNull(draft.unitsForSave(3,mapOf(inf to "125")))
        assertNull(draft.unitsForSave(1,mapOf(inf to "151")))
        assertNull(draft.unitsForSave(1,mapOf(inf to "125",arch to "80")))
        assertNull(draft.unitsForSave(1,mapOf(inf to "1.5")))
    }

}
