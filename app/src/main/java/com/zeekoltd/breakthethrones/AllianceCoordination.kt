package com.zeekoltd.breakthethrones

/** An intent is not a military reservation, command or proof of readiness. */
internal enum class CoordinationKind { CITY_WORKS, PROJECTS, REINFORCEMENTS, RALLIES, TERRITORY, PALACE }

internal data class CoordinationWindow(val kind:CoordinationKind?, val untilMs:Long?, val nextAtMs:Long) {
    init {
        require(nextAtMs>=0L && (kind==null)==(untilMs==null))
        require(untilMs==null || untilMs>0L)
    }
    fun active(now:Long):CoordinationKind? = kind?.takeIf { now<requireNotNull(untilMs) }
    fun canSet(value:CoordinationKind?,now:Long):Boolean =
        value!=active(now) && (value==null || now>=nextAtMs)
}

internal data class CoordinationCounts(val membership:Int,val counts:Map<CoordinationKind,Int>) {
    init {
        require(membership in 1..50 && counts.keys==CoordinationKind.entries.toSet())
        require(counts.values.all { it in 0..membership } && counts.values.sum()<=membership)
    }
}
