package com.zeekoltd.breakthethrones

/** Local ordering only. The server always previews and authorizes the selected action. */
internal data class DispatchChoice(
    val slot:Int,val score:Long,val durationMs:Long,val wheat:Long,val iron:Long,val gold:Long,
    val eligible:Boolean,val cutoffMs:Long?=null,val assemblyEndMs:Long?=null
){
    init {
        require(slot in 1..3 && listOf(score,durationMs,wheat,iron,gold).all{it>=0})
    }
    fun slack(now:Long)=cutoffMs?.let{it-now-durationMs}
    fun ready(now:Long)=eligible && (slack(now)?:0)>=0 && (assemblyEndMs==null || now<assemblyEndMs)
}
internal enum class DispatchOrder { POWER, SPEED, SUPPLY }
internal fun sortedChoices(rows:List<DispatchChoice>,order:DispatchOrder,now:Long):List<DispatchChoice>{
    require(rows.map{it.slot}.distinct().size==rows.size)
    val byMetric=when(order){
        DispatchOrder.POWER->compareByDescending<DispatchChoice>{it.score}.thenBy{it.durationMs}
        DispatchOrder.SPEED->compareBy<DispatchChoice>{it.durationMs}.thenByDescending{it.score}
        DispatchOrder.SUPPLY->compareBy<DispatchChoice>{it.wheat}.thenBy{it.iron}.thenBy{it.gold}.thenByDescending{it.score}
    }
    return rows.sortedWith(compareByDescending<DispatchChoice>{it.ready(now)}.then(byMetric).thenBy{it.slot})
}
internal fun assemblyReady(now:Long,earliest:Long,expiry:Long,missing:Int)=
    missing==0 && now>=earliest && now<expiry
