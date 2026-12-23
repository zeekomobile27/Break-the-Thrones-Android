package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class RewardClaimPlanTest {
    @Test fun boundedFairBacklogAndEmptySelection() {
        val plan=RewardClaimPlanner.suggest(listOf("daily:BUILD_1" to 90L,"weekly:BUILD_3" to 5L,"castle:CASTLE_2" to 1L))
        assertEquals(listOf(RewardClaimSelection("daily:BUILD_1",18),RewardClaimSelection("weekly:BUILD_3",5),RewardClaimSelection("castle:CASTLE_2",1)),plan)
        assertEquals(24,plan.sumOf{it.count})
        assertTrue(RewardClaimPlanner.suggest(emptyList()).isEmpty())
        assertEquals(24,RewardClaimPlanner.suggest((1..30).map{"letter:SITE_$it" to 1L}).size)
    }
    @Test fun mismatchedAndDuplicatedPlansCannotBeConfirmed() {
        val plan=listOf(RewardClaimSelection("daily:BUILD_1",2),RewardClaimSelection("weekly:BUILD_3",1))
        RewardClaimPlanner.verify(plan,plan,3)
        assertTrue(runCatching { RewardClaimPlanner.verify(plan,plan.reversed(),3) }.isFailure)
        assertTrue(runCatching { RewardClaimPlanner.verify(plan,plan,4) }.isFailure)
        assertTrue(runCatching { RewardClaimPlanner.suggest(listOf("daily:BUILD_1" to 1L,"daily:BUILD_1" to 2L)) }.isFailure)
        assertTrue(runCatching { RewardClaimPlanner.suggest(listOf("bad / id" to 1L)) }.isFailure)
    }
}
