package com.zeekoltd.breakthethrones

/** Local editor only. All ownership, commitment and revision checks are repeated on the server. */
internal class EquipmentPlanDraft(
    val original:Map<Int,Int>,val owned:Set<Int>,val locked:Set<Int>
){
    init{
        require(original.size<=10 && original.keys.all{it in 1..10})
        require(owned.all{it in 1..4} && locked.all{it in original})
        require(original.values.all{it==0 || it in owned})
        require(original.values.filter{it>0}.distinct().size==original.values.count{it>0})
    }
    fun valid(next:Map<Int,Int>):Boolean =
        next.keys==original.keys && next.values.all{it==0 || it in owned} &&
        next.values.filter{it>0}.distinct().size==next.values.count{it>0} &&
        locked.all{next[it]==original[it]} && next!=original
}
