package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class LiveWorldNavigationTest {
    @Test fun monotonicSessionMetadataIsBounded() {
        assertFalse(LiveReadPolicy.fresh(-1, 0, 120000))
        assertFalse(LiveReadPolicy.fresh(100, 99, 120000))
        assertTrue(LiveReadPolicy.fresh(100, 120099, 120000))
        assertFalse(LiveReadPolicy.fresh(100, 120100, 120000))
    }
    @Test fun adjacentSectorPreservesZoomAndOtherAxis() {
        val b = WorldBounds(32f,63f,64f,95f)
        val p = WorldCameraPose(63f,80f,2.2f)
        val east = WorldSectorNavigation.next(b,p,65f,10f,48f)!!
        assertEquals(2,east.cx);assertEquals(2,east.cy)
        assertEquals(WorldCameraPose(65f,80f,2.2f),east.pose)
        val north = WorldSectorNavigation.next(b,p,-12f,-65f,48f)!!
        assertEquals(1,north.cx);assertEquals(1,north.cy)
        assertEquals(WorldCameraPose(63f,62f,2.2f),north.pose)
    }
    @Test fun routeDirectionIsAutomaticInAllSixteenSectors() {
        val origin=WorldPoint(400f,400f)
        val vectors=(0 until 16).map { i -> val angle=i*Math.PI/8; kotlin.math.sin(angle).toFloat()*100f to -kotlin.math.cos(angle).toFloat()*100f }
        vectors.forEachIndexed { index,(dx,dy) ->
            val target=WorldPoint(origin.x+dx,origin.y+dy)
            assertEquals(WorldHeading.entries[index],armyHeadingToward(origin,target))
            assertEquals(WorldHeading.entries[(index+8)%16],armyHeadingToward(target,origin))
        }
    }
    @Test fun jitterAndKingdomEdgesDoNotRequestAnotherSector() {
        val b = WorldBounds(992f,999f,0f,31f)
        val p = WorldCameraPose(999f,0f,2f)
        assertNull(WorldSectorNavigation.next(b,p,47f,0f,48f))
        assertNull(WorldSectorNavigation.next(b,p,100f,0f,48f))
        assertNull(WorldSectorNavigation.next(b,p,0f,-100f,48f))
        assertNull(WorldSectorNavigation.next(b,p,Float.NaN,0f,48f))
    }
}
