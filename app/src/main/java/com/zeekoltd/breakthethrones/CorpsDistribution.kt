package com.zeekoltd.breakthethrones

/** A draft splits each available tier exactly once. It never moves units into a duty. */
internal data class CorpsDistribution(val plans:Map<Int,Map<String,Int>>,val remaining:Map<String,Int>)

internal fun distributeCorps(slots:List<Int>,capacity:Int,stock:Map<String,Int>,reserve:Int,
                             focus:String?=null):CorpsDistribution {
    require(slots.size in 2..3 && slots.distinct().size==slots.size && slots.all{it in 1..3})
    require(reserve in listOf(0,10,25,50) && capacity in 1..10000)
    val arms=ArmyRanks.types.take(3)
    require(focus==null || focus in arms)
    val pattern=Regex("(INFANTRY|CAVALRY|ARCHER):([1-9]|10)")
    require(stock.all{pattern.matches(it.key) && it.value>=0})
    val usable=stock.mapValues{(_,n)->(n.toLong()*(100-reserve)/100).toInt()}
    val pools=arms.associateWith{arm->usable.keys.filter{it.startsWith("$arm:") && usable.getValue(it)>0}
        .sortedByDescending{it.substringAfter(':').toInt()}.toMutableList()}
    val left=usable.toMutableMap()
    val remaining=stock.toMutableMap()
    val plans=slots.associateWith{linkedMapOf<String,Int>()}
    // Cycle across corps before moving to the next tier. Rotate ties between groups.
    val cycle=if(focus==null)arms else listOf(focus)+arms.filter{it!=focus}+focus
    var offset=0
    for(round in 0 until capacity){
        for(i in slots.indices){
            var key:String?=null
            for(step in cycle.indices){
                val arm=cycle[(round+step)%cycle.size]
                val pool=pools.getValue(arm)
                if(pool.isNotEmpty()){key=pool.first();break}
            }
            if(key==null)return CorpsDistribution(plans,remaining)
            val row=plans.getValue(slots[(i+offset)%slots.size])
            row[key]=(row[key]?:0)+1
            remaining[key]=remaining.getValue(key)-1
            left[key]=left.getValue(key)-1
            if(left[key]==0)pools.getValue(key.substringBefore(':')).removeAt(0)
        }
        offset=(offset+1)%slots.size
    }
    return CorpsDistribution(plans,remaining)
}
