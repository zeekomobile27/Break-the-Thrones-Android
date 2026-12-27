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

    @Test fun palaceOccupationPreservesMixedRanksAndReturnsOnServerTimeline(){
        val ranks=ArmyRanks(120,80,100)
        val m=WorldFieldMission("palace",FieldMissionKind.PALACE,home,target,1,300,"MIXED",start,arrival,work,back,back,ranks=ranks)
        assertEquals(FieldMissionPhase.OUTBOUND,m.phase(start))
        assertEquals(ranks,m.mark(start)!!.ranks)
        assertEquals("PALACE",m.mark(arrival)!!.fieldKind)
        assertEquals(FieldMissionPhase.WORKING,m.phase(arrival))
        assertEquals(target,m.position(work-1))
        assertEquals(FieldMissionPhase.RETURNING,m.phase(work))
        assertEquals(home,m.mark(back-1)!!.to)
        assertEquals(FieldMissionPhase.EXPIRED,m.phase(back))
        assertNull(m.mark(back))
        assertEquals(home,m.position(back))
    }

    @Test fun palaceBoostsKeepActualPositionAndDoNotShortenOccupation(){
        val m=WorldFieldMission("palace-boost",FieldMissionKind.PALACE,home,target,1,300,"MIXED",1000,2500,5000,6500,6500,
            FieldMotion(2000,500000,6000,500000,1000000),ArmyRanks(120,80,100))
        assertEquals(WorldPoint(105f,205f),m.position(2000))
        assertEquals(target,m.position(4999))
        assertEquals(target,m.position(5000))
        assertEquals(WorldPoint(105f,205f),m.position(6000))
        assertEquals(home,m.position(6500))
        assertNull(m.mark(6500))
        assertThrows(IllegalArgumentException::class.java){m.copy(motion=m.motion!!.copy(turnPpm=750000))}
        assertThrows(IllegalArgumentException::class.java){m.copy(kind=FieldMissionKind.FRONTIER)}
    }

    @Test fun boostedFieldMarksAgreeWithPositionAcrossBothLegs(){
        for(kind in listOf(FieldMissionKind.PALACE,FieldMissionKind.WILDLIFE)){
            val m=WorldFieldMission("anchors",kind,home,target,1,300,"MIXED",1000,2500,5000,6500,6500,
                FieldMotion(2000,500000,6000,500000,1000000),ArmyRanks(120,80,100))
            assertEquals(home,m.position(1000))
            assertEquals(WorldPoint(102.5f,202.5f),m.position(1500))
            assertEquals(WorldPoint(105f,205f),m.position(2000))
            assertEquals(WorldPoint(107.5f,207.5f),m.position(2250))
            assertEquals(target,m.position(2500))
            assertEquals(target,m.position(4999))
            assertEquals(target,m.position(5000))
            assertEquals(0f,m.mark(5000)!!.progress(5000),.0001f)
            assertEquals(WorldPoint(107.5f,207.5f),m.position(5500))
            assertEquals(.25f,m.mark(5500)!!.progress(5500),.0001f)
            assertEquals(WorldPoint(105f,205f),m.position(6000))
            assertEquals(WorldPoint(102.5f,202.5f),m.position(6250))
            assertEquals(home,m.position(6500))
            assertNull(m.mark(6500))
            for(now in 1000L until 6500L){
                val mark=m.mark(now)!!
                val rendered=worldLerp(mark.from,mark.to,mark.progress(now))
                assertEquals(m.position(now),rendered)
            }
        }
    }

    @Test fun palacePartialRecallTurnsAtActualPositionAndRetainsRanks(){
        val ranks=ArmyRanks(120,80,100)
        val m=WorldFieldMission("palace-recall",FieldMissionKind.PALACE,home,target,1,300,"MIXED",1000,3000,2000,3000,3000,
            FieldMotion(1500,250000,2000,0,500000),ranks)
        assertEquals(FieldMissionPhase.RETURNING,m.phase(2000))
        assertEquals(WorldPoint(105f,205f),m.position(2000))
        assertEquals(WorldPoint(102.5f,202.5f),m.position(2500))
        assertEquals(ranks,m.mark(2500)!!.ranks)
        assertEquals(home,m.position(3000))
        assertNull(m.mark(3000))
        assertThrows(IllegalArgumentException::class.java){m.copy(motion=null)}
        val immediate=m.copy(workEndsAtMs=1000,returnAtMs=2000,visibleUntilMs=2000,motion=FieldMotion(1000,0,1000,0,0))
        assertEquals(home,immediate.position(1000))
    }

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

    @Test fun sevenCompositionsEightBearingsAndReturn(){
        for(mask in 1..7){
            val units=ArmyRanks.types.take(3).mapIndexed{i,k->"$k:1" to if(mask and (1 shl i)!=0)100L else 0L}.toMap()
            val ranks=ArmyRanks.fromUnits(units)
            val duty=frontier().copy(unitCount=ranks.total,troopKind=ranks.kind,ranks=ranks)
            assertEquals(ranks,duty.mark(start)?.ranks)
            assertEquals(ranks,duty.mark(work)?.ranks)
            val rows=ranks.ranks()
            assertEquals(16,rows.size)
            assertEquals(mask and 1!=0,2 in rows)
            assertEquals(mask and 2!=0,1 in rows)
            assertEquals(mask and 4!=0,3 in rows)
            for(h in WorldHeading.entries)for(beat in 0..2){
                val figures=armyLayout(rows,h,beat)
                assertEquals(17,figures.size)
                val leader=figures.single{it.role==0}
                assertTrue(figures.all{it.x in 40f..344f && it.foot>=it.height && it.foot<384})
                assertTrue(figures.zipWithNext().all{(a,b)->a.foot<=b.foot})
                val back=armyLayout(rows,h.opposite(),0).single{it.role==0}
                assertEquals(442f,leader.foot+back.foot,3.1f)
            }
        }
    }

    @Test fun rejectInconsistentRanksAndKeepRareArms(){
        val r=ArmyRanks.fromUnits(mapOf("ARCHER:1" to 1L,"CAVALRY:10" to 9000L,"CAVALRY:1" to 999L))
        assertEquals(9999L,r.cavalry)
        assertEquals(1,r.ranks().count{it==3})
        assertTrue(runCatching{frontier().copy(ranks=r)}.isFailure)
        assertTrue(runCatching{frontier().copy(unitCount=r.total,ranks=r)}.isFailure)
        assertTrue(runCatching{ArmyRanks(-1,0,0)}.isFailure)
        assertEquals(listOf(2),ArmyRanks(1,0,0).ranks())
    }

    @Test fun balancedFillUsesHighestAvailableAndRespectsSelections(){
        val supply=mapOf("INFANTRY:1" to 99,"INFANTRY:10" to 8,"CAVALRY:3" to 1,"ARCHER:2" to 70)
        val draft=FormationPlanDraft(21,supply,emptySet())
        val plan=draft.fillRanks(ArmyRanks.types.take(3).toSet())
        assertEquals(mapOf("INFANTRY:10" to 8,"INFANTRY:1" to 2,"CAVALRY:3" to 1,"ARCHER:2" to 10),plan)
        assertEquals(mapOf("CAVALRY:3" to 1),draft.fillRanks(setOf("CAVALRY")))
        for(cap in 1..200)for(mask in 1..7){
            val d=FormationPlanDraft(cap,supply,emptySet())
            val selected=ArmyRanks.types.take(3).filterIndexed{i,_->mask and (1 shl i)!=0}.toSet()
            val result=d.fillRanks(selected)
            assertTrue(result.keys.all{it.substringBefore(':') in selected})
            assertTrue(d.check(0,result.mapValues{it.value.toString()}).valid)
            assertEquals(minOf(cap,supply.filterKeys{it.substringBefore(':') in selected}.values.sum()),result.values.sum())
        }
    }
    @Test fun sharedTierDistributionRespectsCapacityAndReserve(){
        val supply=mapOf("INFANTRY:10" to 12,"INFANTRY:2" to 53,"CAVALRY:7" to 17,"ARCHER:4" to 23)
        for(group in listOf(listOf(1,2),listOf(1,3),listOf(2,3),listOf(1,2,3)))
        for(reserve in listOf(0,10,25,50))for(cap in listOf(1,5,10,10000))
        for(focus in listOf(null,"INFANTRY","CAVALRY","ARCHER")){
            val draft=distributeCorps(group,cap,supply,reserve,focus)
            assertEquals(group,draft.plans.keys.toList())
            val sizes=draft.plans.values.map{it.values.sum()}
            assertTrue(sizes.max()-sizes.min()<=1 && sizes.max()<=cap)
            assertEquals(minOf(cap*group.size,supply.values.sumOf{it*(100-reserve)/100}),sizes.sum())
            for((k,n) in supply){
                val used=draft.plans.values.sumOf{it[k]?:0}
                assertTrue(used<=n*(100-reserve)/100)
                assertEquals(n-used,draft.remaining.getValue(k))
            }
            if(draft.remaining.getValue("INFANTRY:2")<53)assertEquals(12-12*(100-reserve)/100,draft.remaining.getValue("INFANTRY:10"))
        }
        assertTrue(runCatching{distributeCorps(listOf(2,2),10,supply,10)}.isFailure)
        assertTrue(runCatching{distributeCorps(listOf(2,3),10,supply,-1)}.isFailure)
    }

    @Test fun trackingUsesPrivateLegAndStopsAtReturn(){
        val m=frontier()
        val outbound=m.mark(2000)!!
        assertTrue(outbound.canTrack(2000))
        assertFalse(outbound.copy(incoming=true).canTrack(2000))
        assertFalse(outbound.copy(observed=true).canTrack(2000))
        assertEquals(.5f,outbound.legProgress(2000),.001f)
        val returning=m.mark(6000)!!
        assertTrue(returning.canTrack(6000))
        assertEquals(.5f,returning.legProgress(6000),.001f)
        assertFalse(returning.canTrack(7000))
        val city=CityMarchMark(home,target,1000,5000,3000,5000,false,1)
        assertEquals(0f,city.legProgress(3000),.001f)
        assertEquals(.5f,city.legProgress(4000),.001f)
        assertFalse(city.canTrack(5000))
        val recalled=city.copy(anchorMs=3000,progressPpm=300000)
        assertEquals(.15f,recalled.progress(4000),.001f)
        assertEquals(.5f,recalled.legProgress(4000),.001f)
    }
    @Test fun dispatchRankingUsesEligibleCorpsAndRechecksArrival(){
        val a=DispatchChoice(1,500,500,50,20,1,true,1500)
        val b=DispatchChoice(2,200,100,10,30,5,true)
        val c=DispatchChoice(3,900,50,2,1,0,false)
        val choices=listOf(c,b,a)
        assertEquals(0L,a.slack(1000))
        assertTrue(a.ready(1000))
        assertFalse(a.ready(1001))
        assertEquals(listOf(1,2,3),sortedChoices(choices,DispatchOrder.POWER,1000).map{it.slot})
        for(order in DispatchOrder.entries)assertEquals(2,sortedChoices(choices,order,1001).first().slot)
        assertEquals(2,sortedChoices(choices,DispatchOrder.SUPPLY,500).first().slot)
        assertEquals(2,sortedChoices(choices,DispatchOrder.SPEED,500).first().slot)
        assertTrue(runCatching{sortedChoices(listOf(a,a),DispatchOrder.POWER,500)}.isFailure)
    }
    @Test fun assemblyWindowIsHalfOpen(){
        assertFalse(assemblyReady(499,500,600,0))
        assertFalse(assemblyReady(500,500,600,1))
        assertTrue(assemblyReady(500,500,600,0))
        assertTrue(assemblyReady(599,500,600,0))
        assertFalse(assemblyReady(600,500,600,0))
        val row=DispatchChoice(1,100,200,100,10,1,true,assemblyEndMs=600)
        assertTrue(row.ready(599))
        assertFalse(row.ready(600))
    }
    @Test fun automaticFacingForAllDirections(){
        val center=WorldPoint(500f,500f)
        val offsets=listOf(0 to -1,1 to -1,1 to 0,1 to 1,0 to 1,-1 to 1,-1 to 0,-1 to -1)
        for((index,offset) in offsets.withIndex()){
            for(distance in listOf(1f,17f,499f)){
                val goal=WorldPoint(center.x+distance*offset.first,center.y+distance*offset.second)
                val h=WorldHeading.entries[index*2]
                assertEquals(h,armyHeadingToward(center,goal))
                assertEquals(h.opposite(),armyHeadingToward(goal,center))
                assertEquals(index>4,h.mirrored)
                val m=CityMarchMark(center,goal,100L,200L,300L,400L,false)
                assertEquals(h,m.heading(150))
                assertEquals(h,m.heading(299))
                assertEquals(h.opposite(),m.heading(300))
                assertEquals(goal,m.goal(299))
                assertEquals(center,m.goal(300))
            }
        }
        // Logical bearing remains independent of the ground's perspective scale.
        assertEquals(WorldHeading.NNE,armyHeadingToward(center,WorldPoint(510f,480f)))
        assertEquals(WorldHeading.S,armyHeadingToward(center,center))
    }

    @Test fun automaticFacingUsesActualReturnBoundary(){
        val m=CityMarchMark(home,target,1000,3000,5000,7000,false,1)
        for(mark in listOf(m,m.copy(rally=true),m.copy(support=true),m.copy(incoming=true))){
            assertFalse(mark.moving(999))
            assertEquals(1L,mark.nextTransitionDelay(999)!!)
            assertTrue(mark.moving(1000))
            assertEquals(.5f,mark.progress(2000),.001f)
            assertEquals(.5f,mark.legProgress(2000),.001f)
            assertEquals(WorldHeading.SE,mark.heading(2999))
            assertFalse(mark.moving(3000))
            assertEquals(2000L,mark.nextTransitionDelay(3000)!!)
            assertEquals(1L,mark.nextTransitionDelay(4999)!!)
            assertEquals(1f,mark.progress(4999),.001f)
            assertEquals(3000L,mark.deadline(4999))
            assertEquals(WorldHeading.SE,mark.heading(4999))
            assertEquals(WorldHeading.NW,mark.heading(5000))
            assertTrue(mark.moving(5000))
            assertEquals(7000L,mark.deadline(5000))
            assertEquals(1f,mark.progress(5000),.001f)
            assertEquals(.5f,mark.progress(6000),.001f)
            assertEquals(.5f,mark.legProgress(6000),.001f)
            assertFalse(mark.moving(7000))
            assertNull(mark.nextTransitionDelay(7000))
            assertEquals(0f,mark.progress(7000),.001f)
        }
        val stationed=m.copy(returnStart=null,returnEnd=null,support=true,stationed=true)
        assertEquals(WorldHeading.SE,stationed.heading(8000))
        assertEquals(1f,stationed.progress(8000),.001f)
        assertFalse(stationed.moving(8000))
    }

    @Test fun automaticFacingUsesFieldLegAndPublicSightings(){
        for(kind in listOf(FieldMissionKind.FRONTIER,FieldMissionKind.PALACE,FieldMissionKind.WILDLIFE)){
            val m=frontier().copy(kind=kind)
            assertEquals(WorldHeading.SE,m.mark(start)!!.heading(start))
            assertEquals(WorldHeading.SE,m.mark(arrival)!!.heading(arrival))
            assertFalse(m.mark(arrival)!!.moving(arrival))
            val returning=m.mark(work)!!
            assertEquals(WorldHeading.NW,returning.heading(work))
            assertEquals(home,returning.goal(work))
            assertEquals(target,returning.from)
            assertNull(m.mark(back))
        }
        val reserved=frontier().copy(kind=FieldMissionKind.CONTEST,arrivesAtMs=null,returnAtMs=null,visibleUntilMs=work)
        val reserve=reserved.mark(start)!!
        assertEquals(WorldHeading.S,reserve.heading(start))
        assertFalse(reserve.moving(start))
        val public=CityMarchMark(target,home,1000,3000,null,null,false,observed=true)
        assertEquals(WorldHeading.NW,public.heading(1000))
        assertFalse(public.canTrack(2000))
        assertFalse(public.moving(3000))
    }

    @Test fun automaticFacingWithAnchoredRecall(){
        val m=CityMarchMark(home,target,1000,5000,3000,5000,false,1,anchorMs=3000,progressPpm=300000)
        assertEquals(WorldHeading.SE,m.heading(2999))
        assertEquals(WorldHeading.NW,m.heading(3000))
        assertEquals(.3f,m.progress(3000),.001f)
        assertEquals(m.progress(2999),m.progress(3000),.001f)
        assertEquals(.15f,m.progress(4000),.001f)
        val boosted=m.copy(anchorMs=4000,progressPpm=80000,returnEnd=4500)
        assertEquals(WorldHeading.NW,boosted.heading(4000))
        assertEquals(.08f,boosted.progress(4000),.001f)
        assertEquals(.04f,boosted.progress(4250),.001f)
        assertFalse(boosted.moving(4500))
        val field=frontier().copy(kind=FieldMissionKind.WILDLIFE,workEndsAtMs=2000,returnAtMs=4000,
            visibleUntilMs=4000,motion=FieldMotion(1000,0,2000,0,500000))
        val returning=field.mark(2000)!!
        assertEquals(WorldHeading.NW,returning.heading(2000))
        assertEquals(worldLerp(home,target,.5f),returning.from)
        assertEquals(home,returning.goal(2000))
        assertEquals(field.position(1999).x,field.position(2000).x,.01f)
    }


    @Test fun independentSixteenViewRowsAndGroundedGait(){
        val rows=ArmyRanks(40,30,20).ranks()
        assertEquals((0..15).toSet(),WorldHeading.entries.map{h->armyLayout(rows,h,0).first().column}.toSet())
        for(h in WorldHeading.entries){
            val idle=armyLayout(rows,h,0)
            assertTrue(idle.all{it.frame==8})
            val walk=(1..8).map{armyLayout(rows,h,it)}
            for((i,base) in idle.withIndex()){
                assertEquals((0..7).toSet(),walk.map{it[i].frame}.toSet())
                assertTrue(walk.all{it[i].foot==base.foot&&it[i].x==base.x&&it[i].column==h.ordinal})
            }
        }
    }
}
