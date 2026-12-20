package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

/** JVM coverage of the exact Kotlin timeline used by the map without an Android emulator. */
class WorldFieldMissionTest {
    private val home=WorldPoint(100f,200f)
    private val target=WorldPoint(110f,210f)
    private val start=1_000L
    private val arrival=3_000L
    private val work=5_000L
    private val back=7_000L
    private fun frontier()=WorldFieldMission("f",FieldMissionKind.FRONTIER,home,target,1,300,"INFANTRY",start,arrival,work,back,back)

    @Test fun frontierUsesOnlyAuthoritativeLegs(){
        val m=frontier()
        assertNull(m.mark(start-1))
        assertEquals(FieldMissionPhase.OUTBOUND,m.phase(start))
        assertEquals(WorldPoint(105f,205f),m.position(2_000L))
        assertEquals(.5f,m.mark(2_000L)!!.progress(2_000L),.0001f)
        assertEquals(arrival,m.deadline(2_000L))
        assertEquals(FieldMissionPhase.WORKING,m.phase(arrival))
        assertEquals(target,m.position(arrival))
        assertTrue(m.mark(arrival)!!.stationed)
        assertFalse(m.mark(arrival)!!.moving(arrival))
        assertEquals(work,m.deadline(arrival))
        assertEquals(FieldMissionPhase.RETURNING,m.phase(work))
        val returning=m.mark(6_000L)!!
        assertEquals(target,returning.from)
        assertEquals(home,returning.to)
        assertTrue(returning.moving(6_000L))
        assertEquals(WorldPoint(105f,205f),m.position(6_000L))
        assertEquals(back,m.deadline(6_000L))
        assertEquals(FieldMissionPhase.EXPIRED,m.phase(back))
        assertNull(m.mark(back));assertEquals(home,m.position(back))
    }
    @Test fun automaticHuntHasNoFabricatedReturn(){
        val m=WorldFieldMission("w",FieldMissionKind.WILDLIFE,home,target,2,80,"ARCHER",start,arrival,work,null,work)
        assertEquals(FieldMissionPhase.OUTBOUND,m.phase(start))
        assertEquals(FieldMissionPhase.WORKING,m.phase(arrival))
        assertEquals(target,m.position(work-1))
        assertNull(m.mark(work))
        assertEquals(FieldMissionPhase.EXPIRED,m.phase(work))
    }
    @Test fun roundTripHuntHasActualReturningLeg(){
        val m=WorldFieldMission("w2",FieldMissionKind.WILDLIFE,home,target,2,80,"ARCHER",start,arrival,work,back,back)
        assertEquals(FieldMissionPhase.WORKING,m.phase(arrival))
        assertEquals(FieldMissionPhase.RETURNING,m.phase(work))
        assertEquals(WorldPoint(105f,205f),m.position(6_000L))
        assertEquals(target,m.mark(work)!!.from)
        assertEquals(home,m.mark(work)!!.to)
        assertNull(m.mark(back));assertEquals(home,m.position(back))
    }
    @Test fun recalledHuntStartsReturnAtTheActualPartialPosition(){
        val turn=2_000L
        val end=3_000L
        val m=WorldFieldMission("recall",FieldMissionKind.WILDLIFE,home,target,2,80,"ARCHER",start,arrival,turn,end,end)
        assertEquals(FieldMissionPhase.RETURNING,m.phase(turn))
        assertEquals(WorldPoint(105f,205f),m.position(turn))
        assertEquals(WorldPoint(105f,205f),m.mark(turn)!!.from)
        assertEquals(WorldPoint(102.5f,202.5f),m.position(2_500L))
        assertNull(m.mark(end))
        val immediate=m.copy(workEndsAtMs=start,returnAtMs=start+1000,visibleUntilMs=start+1000)
        assertEquals(home,immediate.position(start))
        assertEquals(FieldMissionPhase.RETURNING,immediate.phase(start))
        assertThrows(IllegalArgumentException::class.java){m.copy(returnAtMs=turn)}
    }
    @Test fun legacyHuntWaitsAtTargetWithoutMotion(){
        val m=WorldFieldMission("w",FieldMissionKind.WILDLIFE,home,target,2,80,"ARCHER",start,arrival,work,null,back)
        assertEquals(FieldMissionPhase.AWAITING,m.phase(work))
        val mark=m.mark(work)!!
        assertFalse(mark.moving(work))
        assertEquals(1f,mark.progress(work),.0001f)
        assertEquals(back,m.deadline(work))
        assertNull(m.mark(back))
    }
    @Test fun contestIsReservationNotAJourney(){
        val m=WorldFieldMission("c",FieldMissionKind.CONTEST,home,target,3,40,"CAVALRY",start,null,work,null,work)
        assertEquals(FieldMissionPhase.RESERVED,m.phase(start))
        val mark=m.mark(start)!!
        assertEquals(target,mark.from);assertEquals(target,mark.to)
        assertFalse(mark.moving(start));assertEquals(40L,mark.unitCount!!)
        assertEquals("c",mark.fieldId);assertNull(m.mark(work))
    }
    @Test fun invalidTimelinesAndCompositionsRejected(){
        val m=frontier()
        assertThrows(IllegalArgumentException::class.java){m.copy(slot=4)}
        assertThrows(IllegalArgumentException::class.java){m.copy(unitCount=0L)}
        assertThrows(IllegalArgumentException::class.java){m.copy(troopKind="UNKNOWN")}
        assertThrows(IllegalArgumentException::class.java){m.copy(arrivesAtMs=start)}
        assertThrows(IllegalArgumentException::class.java){m.copy(returnAtMs=work)}
        assertThrows(IllegalArgumentException::class.java){m.copy(visibleUntilMs=back+1)}
        assertThrows(IllegalArgumentException::class.java){m.copy(target=WorldPoint(1.1f,2f))}
    }
    @Test fun boostedJourneyRetainsAnchoredMovementInBothLegs(){
        val m=WorldFieldMission("boost",FieldMissionKind.WILDLIFE,home,target,2,80,"ARCHER",1000,2500,4500,6000,6000,
            FieldMotion(2000,500000,5500,500000,1000000))
        assertEquals(WorldPoint(105f,205f),m.position(2000))
        assertEquals(.5f,m.mark(2000)!!.progress(2000),.0001f)
        assertEquals(WorldPoint(107.5f,207.5f),m.position(2250))
        assertEquals(WorldPoint(105f,205f),m.position(5500))
        assertEquals(.5f,m.mark(5500)!!.progress(5500),.0001f)
        assertEquals(home,m.position(6000));assertNull(m.mark(6000))
    }
    @Test fun boostedRecallUsesActualTurnPosition(){
        val m=WorldFieldMission("recall-boost",FieldMissionKind.WILDLIFE,home,target,2,80,"ARCHER",1000,3000,2500,4500,4500,
            FieldMotion(2000,500000,2500,0,750000))
        assertEquals(WorldPoint(107.5f,207.5f),m.position(2500))
        assertEquals(WorldPoint(107.5f,207.5f),m.mark(2500)!!.from)
        assertEquals(WorldPoint(103.75f,203.75f),m.position(3500))
        assertThrows(IllegalArgumentException::class.java){m.copy(motion=m.motion!!.copy(turnPpm=1000000))}
    }
}
