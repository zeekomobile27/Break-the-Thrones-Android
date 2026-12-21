package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class CaravanPlanDraftTest {
    private val wheat = CaravanChoice("15_15_0","MERCHANT","wheat",481,481,1200,600_000,CaravanSupplies(80,20,0))
    private val wheatSmall = wheat.copy(mode="SMALL",amount=300,durationMs=100_000,cost=CaravanSupplies.ZERO)
    private val iron = CaravanChoice("15_15_1","ROYAL","iron",483,483,3600,1_200_000,CaravanSupplies(240,60,0))
    private val gold = CaravanChoice("15_15_2","SMALL","gold",485,485,100,100_000,CaravanSupplies.ZERO)
    private val all = listOf(wheat,wheatSmall,iron,gold)

    @Test fun combinedBudgetAndReplacementWithSameSite() {
        val d=CaravanPlanDraft()
        d.bind("A:kingdom",1,3,all,CaravanSupplies(300,80,0))
        assertTrue(d.select(wheat))
        assertFalse(d.select(iron))
        assertTrue(d.select(wheatSmall))
        assertTrue(d.select(iron));assertTrue(d.select(gold))
        assertEquals(3,d.orders().size)
        assertEquals(CaravanSupplies(240,60,0),d.cost())
        assertFalse(d.select(wheat))
        d.remove(iron.nodeId)
        assertTrue(d.select(wheat));assertEquals(2,d.orders().size)
    }
    @Test fun slotCapacityAndRevisionAccountScope() {
        val d=CaravanPlanDraft()
        val budget=CaravanSupplies(1000,1000,1000)
        d.bind("A:realm1",1,1,all,budget)
        assertTrue(d.select(wheat));assertFalse(d.select(gold))
        d.bind("A:realm1",1,1,all,budget);assertEquals(1,d.orders().size)
        d.bind("A:realm1",2,1,all,budget);assertTrue(d.orders().isEmpty())
        assertTrue(d.select(gold))
        d.bind("B:realm1",2,1,all,budget);assertTrue(d.orders().isEmpty())
        assertTrue(d.select(wheat))
        d.bind("B:realm2",2,0,all,budget);assertTrue(d.orders().isEmpty());assertFalse(d.select(wheat))
    }
    @Test fun noUnknownOrRetiredOptionRetained() {
        val d=CaravanPlanDraft();val budget=CaravanSupplies(1000,1000,1000)
        d.bind("A:realm1",1,3,all,budget)
        assertFalse(d.select(wheat.copy(amount=1000)))
        assertTrue(d.select(wheat))
        d.bind("A:realm1",1,3,listOf(iron,gold),budget)
        assertTrue(d.orders().isEmpty());assertFalse(d.select(wheat))
    }
    @Test fun suggestionsRemainOptionalAndNeverReplaceExistingOrders() {
        val d=CaravanPlanDraft()
        d.bind("A:realm",1,3,all,CaravanSupplies(300,80,0))
        assertTrue(d.select(iron))
        d.suggest()
        assertEquals(3,d.orders().size)
        assertEquals(iron,d.orders().first())
        assertEquals(setOf("wheat","iron","gold"),d.orders().map{it.resource}.toSet())
        assertTrue(d.cost().fits(CaravanSupplies(300,80,0)))
        assertEquals(CaravanSupplies(300,3600,100),d.nominalCargo())
        d.clear();d.suggest("gold")
        assertEquals(listOf(gold),d.orders())
    }
}
