package com.zeekoltd.breakthethrones

import kotlin.math.*

/** Counts come from the committed duty. The standard bearer never consumes a cavalry slot. */
internal data class ArmyRanks(val infantry:Long,val cavalry:Long,val archers:Long,val siege:Long=0) {
    val counts=listOf(infantry,cavalry,archers,siege)
    val total=counts.sum()
    val kind=types.filterIndexed{index,_->counts[index]>0}.singleOrNull()?:"MIXED"
    init { require(counts.all{it in 0..9007199254740991L} && total<=9007199254740991L) }
    // Give rare contingents one place before allocating the rest proportionally.
    private val order by lazy { allocate() }
    fun ranks():List<Int> = order
    private fun allocate():List<Int> {
        val weights=listOf(cavalry,infantry,archers)
        val seats=weights.map{if(it>0)1 else 0}.toMutableList()
        if(seats.sum()==0)return emptyList()
        repeat(min(16L,total-siege).toInt()-seats.sum()){
            val i=weights.indices.maxBy{weights[it].toDouble()/(1+seats[it])}
            seats[i]++
        }
        return seats.flatMapIndexed{i,n->List(n){i+1}}
    }
    companion object {
        val types=listOf("INFANTRY","CAVALRY","ARCHER","SIEGE")
        // Uniform contact marker, independent of any opponent's actual formation.
        val unknown=ArmyRanks(16,0,0)
        fun fromUnits(units:Map<String,Long>):ArmyRanks {
            val n=LongArray(4)
            for((key,count) in units){
                val index=types.indexOf(key.substringBefore(':'))
                require(index>=0 && count>=0)
                n[index]=Math.addExact(n[index],count)
            }
            return ArmyRanks(n[0],n[1],n[2],n[3])
        }
    }
}

/** Previews only. Fill the highest tiers first. A shortage is shared by the other selected arms. */
internal fun FormationPlanDraft.fillRanks(selected:Set<String>):Map<String,Int>{
    val queues=ArmyRanks.types.take(3).filter{it in selected}.map{type->
        available.keys.filter{it.startsWith("$type:") && available.getValue(it)>0}
            .sortedByDescending{it.substringAfter(':').toInt()}.toMutableList()
    }
    val plan=mutableMapOf<String,Int>()
    var left=capacity
    while(left>0){
        val active=queues.filter{it.isNotEmpty()}
        if(active.isEmpty())break
        val share=max(1,left/active.size)
        for(q in active){
            var budget=min(share,left)
            while(budget>0 && q.isNotEmpty()){
                val key=q.first()
                val old=plan[key]?:0
                val take=min(budget,available.getValue(key)-old)
                plan[key]=old+take
                if(old+take==available.getValue(key))q.removeAt(0)
                left-=take
                budget-=take
            }
        }
    }
    return plan
}

internal data class ArmyFigure(val role:Int,val column:Int,val x:Float,val foot:Float,val height:Float)
internal fun armyLayout(rows:List<Int>,heading:WorldHeading,beat:Int):List<ArmyFigure>{
    val column=min(heading.ordinal,8-heading.ordinal)
    val a=column*PI/4
    val dx=sin(a).toFloat()
    val dy=-cos(a).toFloat()
    val width=ceil(sqrt(rows.size.toDouble())).toInt().coerceAtLeast(1)
    val depth=(rows.size+width-1)/width
    return (listOf(0)+rows).mapIndexed { i,role->
        val rank=if(i==0)-1 else (i-1)/width
        val stagger=if(width>1 && column%2==0 && column!=2) (if(rank%2==0) 7f else -7f) else 0f
        val across=if(i==0)0f else ((i-1)%width-(min(width,rows.size-rank*width)-1)*.5f)*54f+stagger
        val forward=(depth/2f-1-rank)*58f+if(i==0)25f else 0f
        val lift=if(beat!=0 && (i+rank+beat)%2==0)3f else 0f
        val foot=221f+(dy*forward+dx*across)*WorldSceneScale.GROUND_Y
        ArmyFigure(role,column,192f+dx*forward-dy*across,foot-lift,when(role){0->93f;1->74f;else->60f})
    }.sortedBy{it.foot}
}
