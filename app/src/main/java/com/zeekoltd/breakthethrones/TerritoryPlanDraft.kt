package com.zeekoltd.breakthethrones

/** Client-only selection; real costs, ownership and revisions are validated by the server. */
internal data class TerritoryFunds(val wheat:Long,val iron:Long,val gold:Long){
    init { require(listOf(wheat,iron,gold).all{it in 0..1_000_000_000_000L}) }
    operator fun plus(b:TerritoryFunds)=TerritoryFunds(wheat+b.wheat,iron+b.iron,gold+b.gold)
    fun covers(b:TerritoryFunds)=wheat>=b.wheat&&iron>=b.iron&&gold>=b.gold
}
internal data class TerritoryOrder(val type:String,val x:Int,val y:Int,val boardRevision:Long,val cost:TerritoryFunds){
    init{require(type in setOf("CLAIM_LAND","DEVELOP_LAND")&&x in 0..999&&y in 0..999&&boardRevision>=0&&listOf(cost.wheat,cost.iron,cost.gold).all{it<=100_000_000})}
}
internal class TerritoryPlanDraft(val orders:List<TerritoryOrder>,val limit:Int,val free:Int,val balance:TerritoryFunds){
    init{require(limit in 1..6&&free in 0..32&&orders.size<=44&&orders.map{it.x to it.y}.distinct().size==orders.size)}
    data class Check(val valid:Boolean,val claims:Int,val cost:TerritoryFunds,val affordable:Boolean)
    fun check(selected:Set<Int>):Check{
        if(selected.any{it !in orders.indices})return Check(false,0,TerritoryFunds(0,0,0),false)
        val chosen=selected.map{orders[it]};val cost=chosen.fold(TerritoryFunds(0,0,0)){sum,p->sum+p.cost}
        val claims=chosen.count{it.type=="CLAIM_LAND"};val affordable=balance.covers(cost)
        return Check(chosen.size in 1..limit&&claims<=free&&affordable,claims,cost,affordable)
    }
}
