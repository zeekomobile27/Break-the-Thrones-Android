package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class PersonnelPlanDraftTest {
    private fun option(key:String,troop:String,kind:String,max:Int=100)=PersonnelOrderOption(key,troop,kind,1,2,max,mapOf("wheat" to 2L,"iron" to 3L,"gold" to 1L))
    private val options=listOf(option("I","INFANTRY","TRAIN"),option("C","CAVALRY","TRAIN"),option("P","INFANTRY","PROMOTE"),option("H","INFANTRY","HEAL"),option("J","CAVALRY","HEAL"))
    private fun draft(free:Long=100,cap:Int=100,gold:Long=1000)=PersonnelPlanDraft(options,free,cap,mapOf("wheat" to 1000L,"iron" to 1000L,"gold" to gold))
    @Test fun aggregatesOnlyTrainingAgainstFreeCampAndExactHealingAgainstHospital(){
        val result=draft().check(mapOf("I" to 40,"C" to 30,"H" to 15,"J" to 20))
        assertTrue(result.valid);assertEquals(70L,result.training);assertEquals(35L,result.healing)
        assertEquals(315L,result.cost.getValue("iron"))
        assertTrue(draft(free=0).check(mapOf("P" to 100,"H" to 20)).valid)
    }
    @Test fun rejectsSharedCapacityEvenWhenEachOrderFits(){
        assertEquals("CAMP",draft().check(mapOf("I" to 60,"C" to 60)).reason)
        assertEquals("HOSPITAL",draft().check(mapOf("H" to 60,"J" to 60)).reason)
        assertEquals("RESOURCES",draft(gold=90).check(mapOf("I" to 50,"H" to 50)).reason)
    }
    @Test fun rejectsDuplicateBarracksMalformedOrUnavailableSelection(){
        assertEquals("QUEUE",draft().check(mapOf("I" to 1,"P" to 1)).reason)
        assertFalse(draft().check(mapOf("I" to 101)).valid)
        assertFalse(draft().check(mapOf("unknown" to 1)).valid)
        assertFalse(draft().check(emptyMap()).valid)
    }
}
