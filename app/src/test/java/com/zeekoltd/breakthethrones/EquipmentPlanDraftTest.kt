package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class EquipmentPlanDraftTest {
    @Test fun completeSwapAndRemovalWithoutIntermediateChanges(){
        val d=EquipmentPlanDraft(mapOf(1 to 1,2 to 2,3 to 0),setOf(1,2,3),emptySet())
        assertTrue(d.valid(mapOf(1 to 2,2 to 1,3 to 0)))
        assertTrue(d.valid(mapOf(1 to 0,2 to 2,3 to 1)))
        assertFalse(d.valid(mapOf(1 to 1,2 to 1,3 to 0)))
        assertFalse(d.valid(mapOf(1 to 1,2 to 2,3 to 4)))
        assertFalse(d.valid(mapOf(1 to 2,2 to 1)))
        assertFalse(d.valid(d.original))
    }
    @Test fun committedCharacterCannotLoseWeapon(){
        val d=EquipmentPlanDraft(mapOf(1 to 1,2 to 2,3 to 0),setOf(1,2),setOf(1))
        assertFalse(d.valid(mapOf(1 to 0,2 to 2,3 to 1)))
        assertTrue(d.valid(mapOf(1 to 1,2 to 0,3 to 2)))
    }
}
