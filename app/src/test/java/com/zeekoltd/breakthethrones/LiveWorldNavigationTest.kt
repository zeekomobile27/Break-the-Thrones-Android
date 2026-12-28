package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class LiveWorldNavigationTest {
    @Test fun prefetchKeepsViewportFirstAndRespectsKingdomBounds(){
        val keys=listOf(WorldSectorKey(0,0),WorldSectorKey(0,1))
        val wanted=prefetchWorldSectors(keys,WorldCameraPose(1f,1f,2f))
        assertEquals(keys,wanted.take(keys.size))
        assertTrue(WorldSectorKey(1,1) in wanted)
        assertTrue(wanted.all{it.cx in 0..31&&it.cy in 0..31})
        assertTrue(wanted.size<=16)
        assertEquals(wanted.distinct(),wanted)
    }
    @Test fun eventRefreshHasBoundedFastLane(){
        val reads=WorldViewportReads();reads.start(1000L)
        assertFalse(reads.canStartEvent(1749L));assertTrue(reads.canStartEvent(1750L))
        assertFalse(reads.canStart(1750L))
    }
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

    @Test fun missingViewportSectorsAreBatchedWithoutIncreasingPollRate(){
        val a=WorldSectorKey(1,1);val b=WorldSectorKey(2,1);val c=WorldSectorKey(2,2);val d=WorldSectorKey(1,2)
        val keys=listOf(a,b,c,d)
        val r=WorldViewportReads()
        val ages=mutableMapOf<WorldSectorKey,Long?>()
        assertEquals(listOf(a,b,c),r.batch(keys,1000){ages[it]})
        r.start(1000)
        assertTrue(r.batch(keys,4999){ages[it]}.isEmpty())
        ages[a]=0;ages[b]=0;ages[c]=0
        assertEquals(listOf(d),r.batch(keys,5000){ages[it]})
        r.finish(d,5000,false)
        assertTrue(r.batch(keys,5001){ages[it]}.isEmpty())
        assertEquals(listOf(d),r.batch(keys,10000){ages[it]})
        ages[d]=0;ages[a]=31000;ages[b]=80000
        assertEquals(listOf(b),r.batch(keys,20000){ages[it]})
    }
    @Test fun viewportDisplayScopeRejectsOldRevisionMigrationAndUnexpectedPages(){
        val expected=WorldDisplayScope("demo-realm-1",WorldPoint(10f,10f),12L)
        val a=WorldSectorKey(0,0);val b=WorldSectorKey(1,0)
        val requested=listOf(a,b)
        assertTrue(acceptWorldDisplay(expected,expected,requested,requested))
        assertFalse(acceptWorldDisplay(expected,expected.copy(revision=11L),requested,requested))
        assertFalse(acceptWorldDisplay(expected,expected.copy(realm="demo-realm-2"),requested,requested))
        assertFalse(acceptWorldDisplay(expected,expected.copy(home=WorldPoint(11f,10f)),requested,requested))
        assertFalse(acceptWorldDisplay(expected,expected,requested,listOf(b,a)))
        assertFalse(acceptWorldDisplay(expected,expected,requested,listOf(a)))
        assertFalse(acceptWorldDisplay(expected,expected,listOf(a,a),listOf(a,a)))
    }
    @Test fun directWorldTileQuoteRequiresFreshRevisionRealmAndNoPendingState(){
        val realm="demo-realm-1"
        for(type in listOf("START_CITY_MARCH","SEND_REINFORCEMENT","STATION_REINFORCEMENT","OPEN_RALLY"))
            assertTrue(WorldTileDispatchPolicy.supports(type))
        for(type in listOf("RELOCATE_CITY","CLAIM_LAND","BOOST_CITY_MARCH","BUY_ITEM",""))
            assertFalse(WorldTileDispatchPolicy.supports(type))
        assertTrue(WorldTileDispatchPolicy.fresh(18,18,realm,realm,100_000,130_000,false))
        assertFalse(WorldTileDispatchPolicy.fresh(18,19,realm,realm,100_000,110_000,false))
        assertFalse(WorldTileDispatchPolicy.fresh(18,18,realm,"demo-realm-2",100_000,110_000,false))
        assertFalse(WorldTileDispatchPolicy.fresh(18,18,realm,realm,100_000,130_001,false))
        assertFalse(WorldTileDispatchPolicy.fresh(18,18,realm,realm,100_000,96_999,false))
        assertFalse(WorldTileDispatchPolicy.fresh(18,18,realm,realm,100_000,110_000,true))
        assertFalse(WorldTileDispatchPolicy.fresh(18,null,realm,realm,100_000,110_000,false))
    }
    @Test fun detachedOwnerOnlyReceivesMissedNotifications(){
        val session=LiveNoticeClock()
        assertNull(session.after(0))
        session.record(10,true,false)
        val city=session.after(0)!!
        assertTrue(city.mail);assertFalse(city.profile)
        assertNull(session.after(city.sequence))
        session.record(11,false,false)
        session.record(null,false,true)
        val update=session.after(city.sequence)!!
        assertEquals(11L,update.revision)
        assertFalse(update.mail);assertTrue(update.profile)
        assertTrue(session.after(0)!!.mail)
        session.record(9,false,false)
        val later=session.after(update.sequence)!!
        assertEquals(11L,later.revision)
        assertFalse(later.profile);assertFalse(later.mail)
        assertNull(LiveNoticeClock().after(0))
    }
    @Test fun disconnectedWorldRetriesAreBounded(){
        assertEquals(3000L,worldReconnectDelay(1))
        assertEquals(6000L,worldReconnectDelay(2))
        assertEquals(12000L,worldReconnectDelay(3))
        assertEquals(30000L,worldReconnectDelay(5))
        assertEquals(30000L,worldReconnectDelay(Int.MAX_VALUE))
    }
}
