package com.zeekoltd.breakthethrones

/** Unsaved UI draft only. It cannot reserve troops or persist game state. */
internal class FormationPlanDraft(val capacity:Int,val available:Map<String,Int>,val unlockedHeroes:Set<Int>){
    init {
        require(capacity in 1..10000 && available.size<=30 && available.values.all{it>=0} && available.keys.all(::validKey))
        require(unlockedHeroes.all{it in 1..10})
    }
    internal data class Check(val total:Long,val invalidKeys:Set<String>,val capacityExceeded:Boolean,val validHero:Boolean){
        val valid:Boolean get()=invalidKeys.isEmpty()&&!capacityExceeded&&validHero
        fun canStation(hero:Int,minUnits:Int)=valid&&hero>0&&minUnits>0&&total>=minUnits
    }
    fun check(hero:Int,inputs:Map<String,String>):Check{
        val invalid=linkedSetOf<String>();var total=0L
        for((key,text) in inputs){
            val n=text.trim().toIntOrNull()
            if(n==null || n<0 || n>10000 || !validKey(key) || key !in available || n>(available[key] ?: 0)) invalid.add(key)
            if(n!=null && n>0)total+=n.toLong()
        }
        return Check(total,invalid,total>capacity,hero==0 || hero in unlockedHeroes)
    }
    /** The payload is assembled only from the same validated draft shown by the editor. */
    fun unitsForSave(hero:Int,inputs:Map<String,String>):Map<String,Int>? {
        if(!check(hero,inputs).valid)return null
        return inputs.mapValues{it.value.trim().toInt()}.filterValues{it>0}
    }
    private fun validKey(key:String)=Regex("(INFANTRY|CAVALRY|ARCHER):([1-9]|10)").matches(key)
}
