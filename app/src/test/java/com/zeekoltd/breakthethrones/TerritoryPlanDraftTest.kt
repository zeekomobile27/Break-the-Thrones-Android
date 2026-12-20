package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class TerritoryPlanDraftTest {
    private val claims=TerritoryFunds(250,150,25)
    private val develop=TerritoryFunds(2000,1200,150)
    private val rows=listOf(
        TerritoryOrder("CLAIM_LAND",511,520,9,claims),
        TerritoryOrder("CLAIM_LAND",512,520,8,claims),
        TerritoryOrder("DEVELOP_LAND",513,520,8,develop)
    )
    @Test fun exactGroupCostAndCapacity(){
        val draft=TerritoryPlanDraft(rows,6,2,TerritoryFunds(2500,1500,200))
        val q=draft.check(setOf(0,1,2));assertTrue(q.valid);assertEquals(2,q.claims)
        assertEquals(TerritoryFunds(2500,1500,200),q.cost)
        assertFalse(draft.check(emptySet()).valid);assertFalse(draft.check(setOf(3)).valid)
    }
    @Test fun capacityAndBalanceNotSilentlyClamped(){
        val draft=TerritoryPlanDraft(rows,6,1,TerritoryFunds(2200,1350,175))
        assertFalse(draft.check(setOf(0,1)).valid)
        val q=draft.check(setOf(0,2));assertFalse(q.valid);assertFalse(q.affordable)
        assertTrue(draft.check(setOf(2)).valid)
        assertFalse(TerritoryPlanDraft(rows,1,2,TerritoryFunds(10000,10000,10000)).check(setOf(0,1)).valid)
    }
    @Test fun badCoordinatesAndDuplicateOptionsRejected(){
        assertTrue(runCatching{TerritoryOrder("CLAIM_LAND",1000,520,0,claims)}.isFailure)
        assertTrue(runCatching{TerritoryOrder("RELEASE_LAND",500,520,0,claims)}.isFailure)
        assertTrue(runCatching{TerritoryPlanDraft(listOf(rows[0],rows[0]),6,1,claims)}.isFailure)
    }
}
