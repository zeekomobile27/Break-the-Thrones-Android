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

    @Test fun missingCastleSectorWinsOverTrafficWithoutIncreasingBudget() {
        val a=WorldSectorKey(12,13);val b=WorldSectorKey(13,13)
        assertEquals(b,prioritizeWorldRead(b,a){it==b})
        assertEquals(a,prioritizeWorldRead(b,a){false})
        assertEquals(b,prioritizeWorldRead(b,null){false})
        assertNull(prioritizeWorldRead(null,null){true})
        val reads=WorldViewportReads()
        reads.start(1000)
        assertFalse(reads.canStart(4999))
        assertTrue(reads.canStart(5000))
    }

    @Test fun visibleCastleDirectoryUsesCanonicalCoordinatesAcrossPages() {
        val home=WorldPoint(63f,80f)
        val first=WorldMapSite("castle:63_80",63,80,"castle")
        val other=WorldMapSite("castle:64_80",64,80,"castle",appearance=WorldCastleAppearance(3,"DEFAULT"))
        val third=WorldMapSite("castle:62_79",62,79,"castle")
        val resource=WorldMapSite("wheat",65,80,"wheat")
        val invalid=WorldMapSite("outside",1000,80,"castle")
        val visible=visibleWorldCastles(listOf(first,other,third,other,resource,invalid),home)
        assertEquals(listOf(third,other),visible)
        assertEquals(listOf(third,first),visibleWorldCastles(listOf(first,other,third),WorldPoint(64f,80f)))
        assertTrue(visibleWorldCastles(listOf(first,resource),home).isEmpty())
        assertEquals(64,parseWorldCoordinate("٦٤")?:-1)
        assertNull(parseWorldCoordinate("1000"))
    }

    @Test fun kingdomDirectoryShowsRemoteCastleBeforeItsSectorLoads(){
        val home=WorldPoint(10f,10f)
        val near=WorldMapSite("castle:20_20",20,20,"castle",appearance=WorldCastleAppearance(4,"DEFAULT"))
        val remote=WorldMapSite("castle:980_980",980,980,"castle")
        val own=WorldMapSite("castle:10_10",10,10,"castle")
        val staleNear=WorldMapSite("castle:20_20",20,20,"castle")
        val resource=WorldMapSite("wheat",15,15,"wheat")
        val sites=mergeKingdomMapSites(listOf(resource,near),listOf(remote,own,staleNear,remote),home)
        assertEquals(listOf(resource,near,remote),sites)
        val index=WorldSiteIndex(sites)
        assertEquals(remote,index.visible(960f,960f,999f,999f).single())
        assertEquals(near,index.at(20,20))
        assertNull(index.at(10,10))
    }
}
