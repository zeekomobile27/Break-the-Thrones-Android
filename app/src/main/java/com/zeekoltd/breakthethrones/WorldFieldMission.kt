package com.zeekoltd.breakthethrones

/** Private, server-issued timeline; rendering never releases troops or awards rewards. */
internal enum class FieldMissionKind { FRONTIER, WILDLIFE, CONTEST }
internal enum class FieldMissionPhase { OUTBOUND, WORKING, RETURNING, RESERVED, AWAITING, EXPIRED }
internal data class WorldFieldMission(
    val id:String,val kind:FieldMissionKind,val from:WorldPoint,val target:WorldPoint,
    val slot:Int,val unitCount:Long,val troopKind:String,val startsAtMs:Long,val arrivesAtMs:Long?,
    val workEndsAtMs:Long,val returnAtMs:Long?,val visibleUntilMs:Long
) {
    init {
        require(id.length in 1..128 && slot in 1..3 && unitCount in 1L..9_007_199_254_740_991L)
        require(troopKind in setOf("INFANTRY","CAVALRY","ARCHER","SIEGE","MIXED"))
        require(listOf(from,target).all{it.x in 0f..999f && it.y in 0f..999f && it.x==it.x.toInt().toFloat() && it.y==it.y.toInt().toFloat()})
        require(startsAtMs>=0L && workEndsAtMs>=startsAtMs && visibleUntilMs>=workEndsAtMs)
        when(kind){
            FieldMissionKind.CONTEST -> require(workEndsAtMs>startsAtMs && arrivesAtMs==null && returnAtMs==null && visibleUntilMs==workEndsAtMs)
            FieldMissionKind.WILDLIFE -> {
                require(arrivesAtMs!=null && arrivesAtMs>startsAtMs)
                if(returnAtMs==null)require(arrivesAtMs<workEndsAtMs)
                else require(returnAtMs>workEndsAtMs && visibleUntilMs==returnAtMs)
            }
            FieldMissionKind.FRONTIER -> require(arrivesAtMs!=null && arrivesAtMs>startsAtMs && arrivesAtMs<workEndsAtMs && returnAtMs!=null && returnAtMs>workEndsAtMs && visibleUntilMs==returnAtMs)
        }
    }
    fun phase(now:Long):FieldMissionPhase=when {
        now>=visibleUntilMs -> FieldMissionPhase.EXPIRED
        kind==FieldMissionKind.CONTEST -> FieldMissionPhase.RESERVED
        arrivesAtMs!=null && now<minOf(arrivesAtMs,workEndsAtMs) -> FieldMissionPhase.OUTBOUND
        now<workEndsAtMs -> FieldMissionPhase.WORKING
        returnAtMs!=null -> FieldMissionPhase.RETURNING
        else -> FieldMissionPhase.AWAITING
    }
    fun deadline(now:Long):Long=when(phase(now)){
        FieldMissionPhase.OUTBOUND -> arrivesAtMs!!
        FieldMissionPhase.WORKING,FieldMissionPhase.RESERVED -> workEndsAtMs
        FieldMissionPhase.RETURNING -> returnAtMs!!
        FieldMissionPhase.AWAITING,FieldMissionPhase.EXPIRED -> visibleUntilMs
    }
    private fun fraction(now:Long,start:Long,end:Long)=((now-start).toDouble()/(end-start).coerceAtLeast(1L)).coerceIn(0.0,1.0).toFloat()
    private fun returnOrigin():WorldPoint=if(arrivesAtMs!=null && workEndsAtMs<arrivesAtMs)
        worldLerp(from,target,fraction(workEndsAtMs,startsAtMs,arrivesAtMs)) else target
    fun position(now:Long):WorldPoint=when(phase(now)){
        FieldMissionPhase.OUTBOUND -> worldLerp(from,target,fraction(now,startsAtMs,arrivesAtMs!!))
        FieldMissionPhase.RETURNING -> worldLerp(returnOrigin(),from,fraction(now,workEndsAtMs,returnAtMs!!))
        FieldMissionPhase.EXPIRED -> if(returnAtMs!=null)from else target
        else -> target
    }
    fun mark(now:Long):CityMarchMark? {
        if(now<startsAtMs)return null
        val phase=phase(now)
        if(phase==FieldMissionPhase.EXPIRED)return null
        val back=phase==FieldMissionPhase.RETURNING
        val moving=back || phase==FieldMissionPhase.OUTBOUND
        val start=if(back)workEndsAtMs else startsAtMs
        val end=if(back)returnAtMs!! else arrivesAtMs ?: workEndsAtMs
        val origin=when {back -> returnOrigin();kind==FieldMissionKind.CONTEST -> target;else -> from}
        val goal=if(back)from else target
        return CityMarchMark(origin,goal,start,end,null,null,false,slot,
            stationed=!moving,unitCount=unitCount,troopKind=troopKind,fieldId=id,
            fieldKind=kind.name,fieldPhase=phase.name,fieldDeadline=deadline(now),fieldExpires=visibleUntilMs)
    }
}
