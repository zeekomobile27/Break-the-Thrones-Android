package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class LiveCityCommandPolicyTest {
    @Test fun sharedMemoryRejectsOldAccountAndOldSessionCallbacks() {
        LiveGameMemory.clear()
        val first=LiveGameMemory.begin("test-a")
        assertTrue(LiveGameMemory.read("test-a")!!.pending)
        LiveGameMemory.pending(first,false)
        assertFalse(LiveGameMemory.read("test-a")!!.pending)
        assertNull(LiveGameMemory.read("test-b"))
        val second=LiveGameMemory.begin("test-b")
        LiveGameMemory.pending(first,false)
        LiveGameMemory.invalidateSnapshot(first)
        assertNull(LiveGameMemory.read("test-a"))
        assertTrue(LiveGameMemory.read("test-b")!!.pending)
        LiveGameMemory.pending(second,false)
        assertFalse(LiveGameMemory.read("test-b")!!.pending)
        val again=LiveGameMemory.begin("test-b")
        LiveGameMemory.pending(second,false)
        assertTrue(LiveGameMemory.read("test-b")!!.pending)
        LiveGameMemory.pending(again,false)
        assertFalse(LiveGameMemory.read("test-b")!!.pending)
        LiveGameMemory.clear()
        assertNull(LiveGameMemory.read("test-b"))
    }

    @Test fun oldQuoteCannotAuthorizeChangedQuantityOrRevision() {
        val policy = LiveCityCommandPolicy(17)
        val old = policy.select("TRAIN:1")!!
        val latest = policy.select("TRAIN:25")!!
        assertFalse(policy.accepts(old,17,17,1000))
        assertFalse(policy.accepts(latest,16,17,1000))
        assertFalse(policy.accepts(latest,17,18,1000))
        assertFalse(policy.ready(17,1000))
        assertTrue(policy.accepts(latest,17,17,1000))
        assertFalse(policy.ready(18,1001))
        assertTrue(policy.ready(17,1001))
        assertEquals(latest,policy.begin(17,1001))
        assertNull(policy.begin(17,1002))
        assertNull(policy.select("TRAIN:26"))
        assertFalse(policy.accepts(latest,17,17,1003))
    }

    @Test fun expiryAndInvalidDraftCannotBeConfirmed() {
        val policy = LiveCityCommandPolicy(0)
        val quote=policy.select("HEAL:1")!!
        assertTrue(policy.accepts(quote,0,0,1000))
        assertFalse(policy.ready(0,999))
        assertTrue(policy.ready(0,30999))
        assertFalse(policy.ready(0,31000))
        assertNull(policy.begin(0,31000))
        assertNull(policy.select(null))
        assertFalse(policy.accepts(quote,0,0,32000))
        assertNull(policy.begin(0,32000))
    }

    @Test fun nearestRankTimingPercentilesAreDeterministic() {
        assertEquals(0L, LivePerformanceTrace.percentile(emptyList(),95))
        assertEquals(2L, LivePerformanceTrace.percentile(listOf(4L,1L,2L,3L),50))
        assertEquals(95L, LivePerformanceTrace.percentile((100L downTo 1L).toList(),95))
    }

    @Test fun timingHistoryIsBoundedAndExcludesArbitraryLabels() {
        repeat(100){LivePerformanceTrace.record("test_city_117",it.toLong(),20,it%2==0)}
        LivePerformanceTrace.record("invalid label with spaces",15)
        val report=LivePerformanceTrace.report()
        assertTrue(report.contains("test_city_117 | n=80 | ok=40 | p50=59ms | p95=95ms | avgBytes=20"))
        assertFalse(report.contains("invalid label"))
    }

    @Test fun cityWorkDisplayMatchesServerTerms() {
        assertEquals(CityWorkEstimate(CityWorkPrice(16L,10L,0L),5000L),CityWorkMath.heal("INFANTRY",1,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(874L,552L,0L),141000L),CityWorkMath.heal("INFANTRY",5,23,47))
        assertEquals(CityWorkEstimate(CityWorkPrice(1110000L,700000L,0L),95000000L),CityWorkMath.heal("INFANTRY",10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(18L,12L,0L),6000L),CityWorkMath.heal("ARCHER",1,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(989L,667L,0L),157000L),CityWorkMath.heal("ARCHER",5,23,47))
        assertEquals(CityWorkEstimate(CityWorkPrice(1250000L,840000L,0L),100000000L),CityWorkMath.heal("ARCHER",10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(22L,14L,0L),6000L),CityWorkMath.heal("CAVALRY",1,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(1219L,782L,0L),173000L),CityWorkMath.heal("CAVALRY",5,23,47))
        assertEquals(CityWorkEstimate(CityWorkPrice(1530000L,980000L,0L),115000000L),CityWorkMath.heal("CAVALRY",10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(26L,20L,2L),8000L),CityWorkMath.heal("SIEGE",1,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(1426L,1104L,115L),235000L),CityWorkMath.heal("SIEGE",5,23,47))
        assertEquals(CityWorkEstimate(CityWorkPrice(1810000L,1390000L,140000L),155000000L),CityWorkMath.heal("SIEGE",10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(10L,6L,0L),7000L),CityWorkMath.promote("INFANTRY",1,2,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(18557L,11781L,0L),6131000L),CityWorkMath.promote("INFANTRY",1,10,77,57))
        assertEquals(CityWorkEstimate(CityWorkPrice(980000L,620000L,0L),215000000L),CityWorkMath.promote("INFANTRY",8,10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(11L,8L,0L),8000L),CityWorkMath.promote("ARCHER",1,2,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(20867L,14168L,0L),6671000L),CityWorkMath.promote("ARCHER",1,10,77,57))
        assertEquals(CityWorkEstimate(CityWorkPrice(1100000L,740000L,0L),235000000L),CityWorkMath.promote("ARCHER",8,10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(14L,9L,0L),9000L),CityWorkMath.promote("CAVALRY",1,2,1,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(25487L,16247L,0L),7700000L),CityWorkMath.promote("CAVALRY",1,10,77,57))
        assertEquals(CityWorkEstimate(CityWorkPrice(1340000L,850000L,0L),270000000L),CityWorkMath.promote("CAVALRY",8,10,10000,100))
        assertEquals(CityWorkEstimate(CityWorkPrice(1000L,800L,250L),60000L),CityWorkMath.research(0,0))
        assertEquals(CityWorkEstimate(CityWorkPrice(10000L,8000L,2500L),452000L),CityWorkMath.research(9,33))
        assertEquals(CityWorkEstimate(CityWorkPrice(20000L,16000L,5000L),600000L),CityWorkMath.research(19,100))
        assertNull(CityWorkMath.promote("SIEGE",1,2,1,0))
        assertNull(CityWorkMath.promote("INFANTRY",3,2,1,0))
        assertNull(CityWorkMath.heal("INFANTRY",1,10001,0))
        assertNull(CityWorkMath.research(20,0))
        assertNull(CityWorkMath.effective(1000,-1))
    }

    @Test fun cityGroupTreatmentMatchesServerAllocationAndBudget() {
        val wounded=mapOf("INFANTRY:1" to 20,"ARCHER:2" to 30,"CAVALRY:3" to 13,"SIEGE:1" to 2,"INFANTRY:10" to 5)
        val wallet=CityWorkPrice(550L,450L,20L)
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(16L,10L,0L),5000L),mapOf("INFANTRY:1" to 1)),CityWorkMath.group(wounded,wallet,"FAST",1,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(112L,70L,0L),35000L),mapOf("INFANTRY:1" to 7)),CityWorkMath.group(wounded,wallet,"FAST",7,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(192L,120L,0L),60000L),mapOf("INFANTRY:1" to 12)),CityWorkMath.group(wounded,wallet,"FAST",12,10000,0))
        assertNull(CityWorkMath.group(wounded,wallet,"FAST",70,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(111L,70L,0L),19000L),mapOf("INFANTRY:10" to 1)),CityWorkMath.group(wounded,wallet,"ELITE",1,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(546L,346L,0L),103000L),mapOf("INFANTRY:10" to 4,"CAVALRY:3" to 3)),CityWorkMath.group(wounded,wallet,"ELITE",7,10000,0))
        assertNull(CityWorkMath.group(wounded,wallet,"ELITE",12,10000,0))
        assertNull(CityWorkMath.group(wounded,wallet,"ELITE",70,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(23L,15L,0L),7000L),mapOf("ARCHER:2" to 1)),CityWorkMath.group(wounded,wallet,"BALANCED",1,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(267L,174L,2L),64000L),mapOf("ARCHER:2" to 2,"CAVALRY:3" to 2,"INFANTRY:1" to 1,"INFANTRY:10" to 1,"SIEGE:1" to 1)),CityWorkMath.group(wounded,wallet,"BALANCED",7,10000,0))
        assertEquals(CityTreatmentEstimate(CityWorkEstimate(CityWorkPrice(477L,311L,4L),112000L),mapOf("ARCHER:2" to 3,"CAVALRY:3" to 3,"INFANTRY:1" to 2,"INFANTRY:10" to 2,"SIEGE:1" to 2)),CityWorkMath.group(wounded,wallet,"BALANCED",12,10000,0))
        assertNull(CityWorkMath.group(wounded,wallet,"BALANCED",70,10000,0))
        assertNull(CityWorkMath.group(wounded,wallet,"FAST",11,10,0))
        assertEquals(0,CityWorkPrice(0,0,0).affordable(CityWorkPrice(1,0,0),100))
        assertEquals(3,CityWorkPrice(9,100,0).affordable(CityWorkPrice(3,1,0),10))
    }

    @Test fun directRewardClaimsAreExplicitlyAllowlisted() {
        for (type in listOf("CLAIM_GOAL","CLAIM_WEEKLY","CLAIM_DAILY","CLAIM_SUPPLY","CLAIM_MILESTONE","CLAIM_ROYAL_CHAPTER"))
            assertTrue(CityRewardCommandPolicy.supports(type))
        for (type in listOf("CLAIM_REWARD_PLAN","CLAIM_PALACE_PRIZE","BUY_ITEM","VIP_ACTIVATE","ATTACK_CITY",""))
            assertFalse(CityRewardCommandPolicy.supports(type))
    }

    @Test fun directCharacterCommandsRequireKnownTermsAndMatchingRuleset() {
        val types=listOf("HERO_XP","RECRUIT_HERO","UPGRADE_HERO","STAR_HERO","HERO_SKILL","EQUIP_HERO",
            "CLAIM_HERO_HONOR","CRAFT_WEAPON","UPGRADE_WEAPON","REFINE_WEAPON","ASSIGN_WEAPON","XP_BOOK","COMMANDER_SKILL")
        for(type in types) {
            assertTrue(CharacterCommandPolicy.direct(CityWorkMath.RULESET,type,true))
            assertFalse(CharacterCommandPolicy.direct(CityWorkMath.RULESET,type,false))
            assertFalse(CharacterCommandPolicy.direct("unknown-rules",type,true))
        }
        for(type in listOf("BUY_ITEM","TRANSFER_RESOURCES","ATTACK_CITY","EQUIP_WEAPON","CLAIM_REWARD_PLAN",""))
            assertFalse(CharacterCommandPolicy.direct(CityWorkMath.RULESET,type,true))
    }

    @Test fun gearProjectionAddsOnlyTheDifferenceAndRejectsUnknownTerms() {
        assertEquals(1,EquipmentDisplayMath.rating(1,0))
        assertEquals(150,EquipmentDisplayMath.rating(100,10))
        assertNull(EquipmentDisplayMath.rating(101,0))
        assertNull(EquipmentDisplayMath.rating(1,-1))
        assertEquals(CharacterCombatStats(1300,175,130),
            EquipmentDisplayMath.afterAssignment(CharacterCombatStats(1120,130,100),10,25))
        assertEquals(CharacterCombatStats(1000,100,80),
            EquipmentDisplayMath.afterAssignment(CharacterCombatStats(1120,130,100),10,0))
        assertNull(EquipmentDisplayMath.afterAssignment(CharacterCombatStats(1,1,1),150,0))
        assertNull(EquipmentDisplayMath.afterAssignment(CharacterCombatStats(1000,100,80),0,151))
        assertEquals(1,EquipmentDisplayMath.skillIncrease(0))
        assertEquals(100,EquipmentDisplayMath.skillIncrease(99))
        assertEquals(100,EquipmentDisplayMath.skillIncrease(100))
        assertNull(EquipmentDisplayMath.skillIncrease(-1))
    }
}
