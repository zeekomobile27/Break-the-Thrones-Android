package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class WorldViewportPolicyTest {
    @Test fun cameraCrossesBoundaryWithoutChangingWorldCoordinates(){
        val a=WorldCameraPose(63.25f,96f,2.2f)
        val b=WorldCameraPose(64.25f,96f,2.2f)
        val keys=worldViewportSectors(480,900,a)
        val next=worldViewportSectors(480,900,b)
        assertTrue(keys.any{it.cx==1})
        assertTrue(keys.any{it.cx==2})
        assertTrue(next.any{it.cx==1})
        assertTrue(next.any{it.cx==2})
        assertTrue(keys.size<=12)
        val projection=WorldProjection(480,900,b)
        val point=projection.screen(64f,96f)
        val inverse=projection.world(point.x,point.y)
        assertEquals(64f,inverse.x,.001f)
        assertEquals(96f,inverse.y,.001f)
    }
    @Test fun worldEdgesAndExcessiveZoomRemainBounded(){
        val start=worldViewportSectors(480,1000,WorldCameraPose(0f,0f,.55f))
        val end=worldViewportSectors(480,1000,WorldCameraPose(999f,999f,.55f))
        assertTrue(start.all{it.cx in 0..31&&it.cy in 0..31})
        assertTrue(end.all{it.cx in 0..31&&it.cy in 0..31})
        assertTrue(start.size<=12&&end.size<=12)
        assertEquals(WorldSectorKey(0,0),start.first())
        assertEquals(WorldSectorKey(31,31),end.first())
        assertTrue(worldViewportSectors(0,100,WorldCameraPose(20f,20f,1f)).isEmpty())
    }
    @Test fun leastRecentlyUsedAndExpiredViewsNeverCountAsFresh(){
        val cache=WorldViewportCache<String>(2,100L)
        val a=WorldSectorKey(0,0);val b=WorldSectorKey(1,0);val c=WorldSectorKey(2,0)
        cache.put(a,"a",100);cache.put(b,"b",101)
        assertEquals("a",cache.get(a,102))
        cache.put(c,"c",103)
        assertNull(cache.get(b,103))
        assertNull(cache.get(a,200))
        assertEquals(listOf("a","c"),cache.lastConfirmed(listOf(a,c)))
        assertNull(cache.get(c,102))
        cache.clear()
        assertTrue(cache.lastConfirmed(listOf(a,c)).isEmpty())
    }
}
