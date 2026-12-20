package com.zeekoltd.breakthethrones

/** Non-authoritative draft. Server repeats all affordability, queue and stock checks. */
internal data class PersonnelOrderOption(
    val key:String,val troop:String,val kind:String,val tier:Int,val targetTier:Int,
    val max:Int,val cost:Map<String,Long>
)
internal class PersonnelPlanDraft(
    val options:List<PersonnelOrderOption>,val free:Long,val treatmentLimit:Int,
    val balance:Map<String,Long>
){
    data class Check(val valid:Boolean,val reason:String,val training:Long,val healing:Long,val cost:Map<String,Long>)
    fun check(amounts:Map<String,Int>):Check{
        val total=mutableMapOf("wheat" to 0L,"iron" to 0L,"gold" to 0L)
        var train=0L;var heal=0L;val used=mutableSetOf<String>()
        fun result(reason:String)=Check(reason.isEmpty(),reason,train,heal,total.toMap())
        if(amounts.isEmpty())return result("EMPTY")
        for((key,n) in amounts){
            val option=options.singleOrNull{it.key==key}?:return result("INVALID")
            if(n !in 1..option.max)return result("INVALID")
            if(option.kind=="HEAL")heal+=n
            else {
                if(!used.add(option.troop))return result("QUEUE")
                if(option.kind=="TRAIN")train+=n
            }
            for(k in total.keys){
                val cost=option.cost[k]?:return result("INVALID")
                if(cost<0 || cost>1_000_000_000_000L)return result("INVALID")
                total[k]=total.getValue(k)+cost*n
            }
        }
        if(train>free)return result("CAMP")
        if(heal>treatmentLimit)return result("HOSPITAL")
        if(total.any{(k,v)->v>(balance[k]?:0L)})return result("RESOURCES")
        return result("")
    }
}
