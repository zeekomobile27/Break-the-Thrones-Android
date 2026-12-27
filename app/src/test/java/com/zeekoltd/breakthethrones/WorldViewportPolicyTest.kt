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

    @Test fun angledProjectionPreservesCanonicalCoordinatesAndGestureAnchor(){
        val bounds=WorldBounds(0f,999f,0f,999f)
        val pose=WorldCameraPose(416.25f,507.5f,1.85f)
        val projection=WorldProjection(480,900,pose,true)
        for(x in 380..450 step 7)for(y in 470..540 step 7){
            val p=projection.screen(x.toFloat(),y.toFloat())
            val w=projection.world(p.x,p.y)
            assertEquals(x.toFloat(),w.x,.001f);assertEquals(y.toFloat(),w.y,.001f)
        }
        val anchor=projection.world(137f,315f)
        val zoom=projection.zoomAt(1.30f,137f,315f,bounds)
        val after=WorldProjection(480,900,zoom,true).world(137f,315f)
        assertEquals(anchor.x,after.x,.001f);assertEquals(anchor.y,after.y,.001f)
        val moved=WorldProjection(480,900,projection.pan(35f,-22f,bounds),true).screen(anchor.x,anchor.y)
        assertEquals(172f,moved.x,.001f);assertEquals(293f,moved.y,.001f)
        for(h in WorldHeading.entries)assertEquals(WorldHeading.entries[(h.ordinal+2)%16],projection.cameraHeading(h))
        val keys=worldViewportSectors(480,900,pose,angled=true)
        assertTrue(keys.isNotEmpty()&&keys.size<=12)
        val edge=worldViewportSectors(480,900,WorldCameraPose(999f,999f,.55f),angled=true)
        assertEquals(WorldSectorKey(31,31),edge.first())
        assertTrue(edge.all{it.cx in 0..31&&it.cy in 0..31})
    }
    @Test fun stationarySectorsRefreshAndFailingPagesRetryWithoutStarvation(){
        val a=WorldSectorKey(15,15);val b=WorldSectorKey(16,15)
        val keys=listOf(a,b);val cache=WorldViewportCache<String>()
        val reads=WorldViewportReads()
        assertEquals(a,reads.next(keys,1000){cache.age(it,1000)})
        reads.start(1000);reads.finish(a,1000,false)
        assertTrue(reads.degraded(keys))
        assertNull(reads.next(keys,4000){cache.age(it,4000)})
        assertEquals(b,reads.next(keys,5000){cache.age(it,5000)})
        reads.start(5000);cache.put(b,"b",5000);reads.finish(b,5000,true)
        assertEquals(a,reads.next(keys,9000){cache.age(it,9000)})
        reads.start(9000);cache.put(a,"a",9000);reads.finish(a,9000,true)
        assertFalse(reads.degraded(keys))
        assertNull(reads.next(keys,20_000){cache.age(it,20_000)})
        assertEquals(a,reads.next(keys,39_000){cache.age(it,39_000)})
        cache.put(a,"a2",39_000)
        assertEquals(b,reads.next(keys,65_000){cache.age(it,65_000)})
        cache.expire(a,65_000);assertNull(cache.get(a,65_000))
        assertEquals(listOf("a2","b"),cache.lastConfirmed(keys))
    }
}
