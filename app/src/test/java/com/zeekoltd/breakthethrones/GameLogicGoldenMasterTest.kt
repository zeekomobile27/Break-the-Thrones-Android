package com.zeekoltd.breakthethrones

import org.junit.Assert.assertEquals
import org.junit.Test

/** Golden values copied from the unchanged original MapPlot formulas. */
class GameLogicGoldenMasterTest {
    private fun plot(id: String, type: ResourceType, level: Int) =
        MapPlot(id, id, 0, 0, type, level)

    @Test fun castleCostAndUpgradeTimeAreUnchangedAroundExponentThreshold() {
        val level9 = plot("CASTLE", ResourceType.NONE, 9)
        assertEquals(607500L, level9.getCostWheat())
        assertEquals(486000L, level9.getCostIron())
        assertEquals(100559L, level9.getCostGold())
        assertEquals(9395L, level9.getUpgradeTimeSeconds())

        val level10 = plot("CASTLE", ResourceType.NONE, 10)
        assertEquals(3962232L, level10.getCostWheat())
        assertEquals(3169786L, level10.getCostIron())
        assertEquals(635462L, level10.getCostGold())
        assertEquals(56920L, level10.getUpgradeTimeSeconds())
    }

    @Test fun resourcePlotsRetainOriginalCostsAndRewards() {
        val farm = plot("FARM_1", ResourceType.WHEAT, 10)
        assertEquals(1267914L, farm.getCostWheat())
        assertEquals(792446L, farm.getCostIron())
        assertEquals(119149L, farm.getCostGold())
        assertEquals(3000L, farm.getReward())
        assertEquals(5000L, farm.getPowerProvided())
        assertEquals(4000, farm.getExpReward())
    }

    @Test fun trainingCapacityGoldenThresholdsRemainStable() {
        assertEquals(500, plot("BARRACKS_1", ResourceType.NONE, 4).getMaxTrainingCapacity())
        assertEquals(1000, plot("BARRACKS_1", ResourceType.NONE, 5).getMaxTrainingCapacity())
        assertEquals(2500, plot("BARRACKS_1", ResourceType.NONE, 10).getMaxTrainingCapacity())
        assertEquals(5000, plot("BARRACKS_1", ResourceType.NONE, 15).getMaxTrainingCapacity())
        assertEquals(10000, plot("BARRACKS_1", ResourceType.NONE, 25).getMaxTrainingCapacity())
    }
}
