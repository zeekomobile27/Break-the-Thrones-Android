package com.zeekoltd.breakthethrones

/** Private, server-issued timeline; rendering never releases troops or awards rewards. */
internal enum class FieldMissionKind { FRONTIER, WILDLIFE, CONTEST, PALACE }
internal enum class FieldMissionPhase { OUTBOUND, WORKING, RETURNING, RESERVED, AWAITING, EXPIRED }
internal data class FieldMotion(val outboundAnchorMs:Long,val outboundProgressPpm:Int,val returnAnchorMs:Long,val returnProgressPpm:Int,val turnPpm:Int)
/**
 * Reconstruct a field leg from its start, latest confirmed anchor and deadline.
 * Before the anchor this is visual interpolation, not a reconstruction of all
 * historical boosts. At and after the anchor use the server-confirmed progress.
 */
internal fun fieldLegProgress(now:Long,start:Long,end:Long,anchor:Long?,ppm:Int?):Float {
    fun fraction(a:Long,b:Long)=((now-a).toDouble()/(b-a).coerceAtLeast(1L)).coerceIn(0.0,1.0)
    if (anchor==null || ppm==null) return fraction(start,end).toFloat()
    if (now>=end) return 1f
    val at=ppm.coerceIn(0,1000000)/1000000.0
    return (if (now<anchor) at*fraction(start,anchor) else at+(1.0-at)*fraction(anchor,end)).toFloat()
}

internal data class WorldFieldMission(
    val id:String,val kind:FieldMissionKind,val from:WorldPoint,val target:WorldPoint,
    val slot:Int,val unitCount:Long,val troopKind:String,val startsAtMs:Long,val arrivesAtMs:Long?,
    val workEndsAtMs:Long,val returnAtMs:Long?,val visibleUntilMs:Long,val motion:FieldMotion?=null,val ranks:ArmyRanks?=null
) {
    init {
        require(id.length in 1..128 && slot in 1..3 && unitCount in 1L..9_007_199_254_740_991L)
        require(ranks==null || ranks.total==unitCount && ranks.kind==troopKind)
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
            FieldMissionKind.PALACE -> {
                require(arrivesAtMs!=null && arrivesAtMs>startsAtMs && returnAtMs!=null && returnAtMs>workEndsAtMs && visibleUntilMs==returnAtMs)
                require(arrivesAtMs<workEndsAtMs || motion!=null)
            }
            FieldMissionKind.FRONTIER -> require(arrivesAtMs!=null && arrivesAtMs>startsAtMs && arrivesAtMs<workEndsAtMs && returnAtMs!=null && returnAtMs>workEndsAtMs && visibleUntilMs==returnAtMs)
        }
        motion?.let { m ->
            require(kind in setOf(FieldMissionKind.WILDLIFE,FieldMissionKind.PALACE) && arrivesAtMs!=null && returnAtMs!=null)
            require(m.outboundAnchorMs>=startsAtMs && m.outboundAnchorMs<arrivesAtMs && m.outboundAnchorMs<=workEndsAtMs)
            require(m.returnAnchorMs>=workEndsAtMs && m.returnAnchorMs<returnAtMs)
            require(m.outboundProgressPpm in 0..999999 && m.returnProgressPpm in 0..999999 && m.turnPpm in 0..1000000)
            require(if(workEndsAtMs>=arrivesAtMs)m.turnPpm==1000000 else m.turnPpm in m.outboundProgressPpm..999999)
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
    private fun outbound(now:Long)=fieldLegProgress(now,startsAtMs,arrivesAtMs!!,motion?.outboundAnchorMs,motion?.outboundProgressPpm)
    private fun returning(now:Long)=fieldLegProgress(now,workEndsAtMs,returnAtMs!!,motion?.returnAnchorMs,motion?.returnProgressPpm)
    private fun returnOrigin():WorldPoint=if(arrivesAtMs!=null && workEndsAtMs<arrivesAtMs)
        worldLerp(from,target,motion?.let{it.turnPpm/1000000f}?:fraction(workEndsAtMs,startsAtMs,arrivesAtMs)) else target
    fun position(now:Long):WorldPoint=when(phase(now)){
        FieldMissionPhase.OUTBOUND -> worldLerp(from,target,outbound(now))
        FieldMissionPhase.RETURNING -> worldLerp(returnOrigin(),from,returning(now))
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
            anchorMs=if(moving)motion?.let{if(back)it.returnAnchorMs else it.outboundAnchorMs}else null,
            progressPpm=if(moving)motion?.let{if(back)it.returnProgressPpm else it.outboundProgressPpm}else null,
            stationed=!moving,unitCount=unitCount,troopKind=troopKind,fieldId=id,ranks=ranks,
            fieldKind=kind.name,fieldPhase=phase.name,fieldDeadline=deadline(now),fieldExpires=visibleUntilMs)
    }
}

/** Private map selection only. A return leg already reversed by mark() must not flip twice. */
internal fun CityMarchMark.canTrack(now:Long):Boolean =
    slot in 1..3 && !incoming && !observed && now>=depart &&
    (fieldExpires==null || now<fieldExpires) && (returnEnd==null || now<returnEnd) &&
    (fieldId!=null || stationed || moving(now))

internal fun CityMarchMark.legProgress(now:Long):Float {
    if(!moving(now))return 1f
    // Return paths may start at a boosted turnaround point. Use the confirmed
    // return window for the indicator, never infer that point from elapsed travel time.
    if(!isReturning(now))return progress(now).coerceIn(0f,1f)
    val end=returnEnd ?: return 0f
    val turn=returnStart ?: return 0f
    return ((now-turn).toDouble()/(end-turn).coerceAtLeast(1L)).coerceIn(0.0,1.0).toFloat()
}
