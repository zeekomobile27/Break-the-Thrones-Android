package com.zeekoltd.breakthethrones

/**
 * Presentation math for the authenticated state. The executable action contains
 * only the player's selection; all charges, deadlines and eligibility are server-owned.
 */
internal data class CityWorkPrice(val wheat: Long, val iron: Long, val gold: Long) {
    operator fun plus(other: CityWorkPrice) = CityWorkPrice(wheat+other.wheat, iron+other.iron, gold+other.gold)
    operator fun times(n: Int) = CityWorkPrice(wheat*n, iron*n, gold*n)
    fun canPay(price: CityWorkPrice) = wheat>=price.wheat && iron>=price.iron && gold>=price.gold
    fun minus(price: CityWorkPrice) = CityWorkPrice(wheat-price.wheat, iron-price.iron, gold-price.gold)
    fun affordable(price: CityWorkPrice, cap: Int): Int =
        minOf(cap.toLong(), if(price.wheat>0) wheat/price.wheat else cap.toLong(),
            if(price.iron>0) iron/price.iron else cap.toLong(), if(price.gold>0) gold/price.gold else cap.toLong()).coerceAtLeast(0L).toInt()
    fun resources() = mapOf("wheat" to wheat, "iron" to iron, "gold" to gold)
}
internal data class CityWorkEstimate(val price: CityWorkPrice, val durationMs: Long)
internal data class CityTreatmentEstimate(val work: CityWorkEstimate, val units: Map<String, Int>)

internal object CityWorkMath {
    const val RULESET = "gdd-0.2-strategy-demo"
    private val zero = CityWorkPrice(0,0,0)
    // Rows generated from the server's troopWorkTerms, troopStats and promotionTerms.
    // Per unit: wheat, iron, gold, base milliseconds, power (care rows).
    private val care = mapOf(
        "INFANTRY" to arrayOf(
            longArrayOf(16, 10, 0, 5000, 4),
            longArrayOf(20, 13, 0, 6000, 5),
            longArrayOf(25, 16, 0, 7000, 6),
            longArrayOf(31, 20, 0, 8000, 8),
            longArrayOf(38, 24, 0, 9000, 10),
            longArrayOf(47, 30, 0, 11000, 13),
            longArrayOf(59, 37, 0, 12000, 16),
            longArrayOf(73, 46, 0, 14000, 20),
            longArrayOf(90, 56, 0, 16000, 25),
            longArrayOf(111, 70, 0, 19000, 32),
        ),
        "CAVALRY" to arrayOf(
            longArrayOf(22, 14, 0, 6000, 5),
            longArrayOf(28, 18, 0, 7000, 6),
            longArrayOf(34, 22, 0, 9000, 8),
            longArrayOf(42, 27, 0, 10000, 10),
            longArrayOf(53, 34, 0, 11000, 13),
            longArrayOf(65, 42, 0, 13000, 16),
            longArrayOf(80, 51, 0, 15000, 20),
            longArrayOf(100, 64, 0, 17000, 25),
            longArrayOf(123, 79, 0, 20000, 32),
            longArrayOf(153, 98, 0, 23000, 40),
        ),
        "ARCHER" to arrayOf(
            longArrayOf(18, 12, 0, 6000, 4),
            longArrayOf(23, 15, 0, 7000, 5),
            longArrayOf(28, 19, 0, 7000, 6),
            longArrayOf(35, 23, 0, 9000, 8),
            longArrayOf(43, 29, 0, 10000, 10),
            longArrayOf(53, 36, 0, 11000, 13),
            longArrayOf(66, 44, 0, 13000, 16),
            longArrayOf(82, 55, 0, 15000, 20),
            longArrayOf(101, 68, 0, 18000, 25),
            longArrayOf(125, 84, 0, 20000, 32),
        ),
        "SIEGE" to arrayOf(
            longArrayOf(26, 20, 2, 8000, 6),
            longArrayOf(33, 25, 3, 10000, 8),
            longArrayOf(40, 31, 4, 11000, 10),
            longArrayOf(50, 39, 4, 13000, 12),
            longArrayOf(62, 48, 5, 15000, 15),
            longArrayOf(77, 59, 6, 17000, 19),
            longArrayOf(95, 73, 8, 20000, 24),
            longArrayOf(118, 91, 10, 23000, 30),
            longArrayOf(146, 112, 12, 27000, 38),
            longArrayOf(181, 139, 14, 31000, 48),
        ),
    )
    private val promotion = mapOf(
        "INFANTRY" to arrayOf(
            longArrayOf(10, 6, 0, 7000),
            longArrayOf(12, 8, 0, 9000),
            longArrayOf(15, 10, 0, 10000),
            longArrayOf(19, 12, 0, 11000),
            longArrayOf(23, 15, 0, 13000),
            longArrayOf(29, 18, 0, 15000),
            longArrayOf(35, 22, 0, 17000),
            longArrayOf(44, 28, 0, 20000),
            longArrayOf(54, 34, 0, 23000),
        ),
        "CAVALRY" to arrayOf(
            longArrayOf(14, 9, 0, 9000),
            longArrayOf(17, 11, 0, 11000),
            longArrayOf(21, 13, 0, 12000),
            longArrayOf(26, 17, 0, 14000),
            longArrayOf(32, 20, 0, 16000),
            longArrayOf(39, 25, 0, 19000),
            longArrayOf(48, 31, 0, 22000),
            longArrayOf(60, 38, 0, 25000),
            longArrayOf(74, 47, 0, 29000),
        ),
        "ARCHER" to arrayOf(
            longArrayOf(11, 8, 0, 8000),
            longArrayOf(14, 9, 0, 9000),
            longArrayOf(17, 12, 0, 11000),
            longArrayOf(21, 14, 0, 12000),
            longArrayOf(26, 18, 0, 14000),
            longArrayOf(32, 22, 0, 16000),
            longArrayOf(40, 27, 0, 19000),
            longArrayOf(49, 33, 0, 22000),
            longArrayOf(61, 41, 0, 25000),
        ),
    )
    private fun price(row: LongArray)=CityWorkPrice(row[0],row[1],row[2])
    fun effective(baseMs: Long, bonus: Int): Long? {
        if(baseMs !in 1L..1_000_000_000_000L || bonus !in 0..100)return null
        val denominator=(100L+bonus)*1000L
        return ((baseMs*100L+denominator-1L)/denominator).coerceAtLeast(1L)*1000L
    }
    fun timed(price: CityWorkPrice, baseMs: Long, bonus: Int): CityWorkEstimate? {
        if(price.wheat<0 || price.iron<0 || price.gold<0)return null
        return effective(baseMs,bonus)?.let { CityWorkEstimate(price,it) }
    }
    fun research(level: Int, bonus: Int): CityWorkEstimate? {
        if(level !in 0..19)return null
        val next=level+1L
        return timed(CityWorkPrice(1000L*next,800L*next,250L*next),60_000L*next,bonus)
    }
    fun promote(type: String, from: Int, to: Int, amount: Int, bonus: Int): CityWorkEstimate? {
        if(from !in 1..9 || to !in (from+1)..10 || amount !in 1..10000)return null
        val rows=promotion[type]?:return null
        var total=zero
        var ms=0L
        for(tier in from until to){val row=rows[tier-1];total+=price(row);ms+=row[3]}
        return timed(total*amount,ms*amount,bonus)
    }
    fun heal(type: String, tier: Int, amount: Int, bonus: Int): CityWorkEstimate? {
        if(tier !in 1..10 || amount !in 1..10000)return null
        val row=care[type]?.get(tier-1)?:return null
        return timed(price(row)*amount,row[3]*amount,bonus)
    }
    private data class Stack(val key:String,val count:Int,val price:CityWorkPrice,val ms:Long,val power:Long)
    fun group(wounded:Map<String,Int>,wallet:CityWorkPrice,priority:String,amount:Int,limit:Int,bonus:Int):CityTreatmentEstimate?{
        if(amount !in 1..minOf(limit,10000) || priority !in setOf("FAST","ELITE","BALANCED") || bonus !in 0..100)return null
        val stacks=mutableListOf<Stack>()
        for((key,count) in wounded){
            if(count<=0)continue
            val tier=key.substringAfter(':').toIntOrNull()?:return null
            if(tier !in 1..10)return null
            val row=care[key.substringBefore(':')]?.get(tier-1)?:return null
            stacks.add(Stack(key,count,price(row),row[3],row[4]))
        }
        val sorted=when(priority){
            "FAST"->stacks.sortedWith(compareBy<Stack>{it.ms}.thenBy{it.key})
            "ELITE"->stacks.sortedWith(compareByDescending<Stack>{it.power}.thenBy{it.key})
            else->stacks.sortedBy{it.key}
        }
        val units=linkedMapOf<String,Int>()
        var remaining=wallet
        var total=zero
        var n=0
        var ms=0L
        fun take(row:Stack,maximum:Int):Int{
            val cap=minOf(maximum,row.count-(units[row.key]?:0),amount-n)
            val used=remaining.affordable(row.price,cap)
            if(used<=0)return 0
            units[row.key]=(units[row.key]?:0)+used
            val cost=row.price*used
            remaining=remaining.minus(cost)
            total+=cost
            n+=used
            ms+=row.ms*used
            return used
        }
        if(priority=="BALANCED"){
            while(n<amount){
                var moved=0
                for(row in sorted){moved+=take(row,1);if(n==amount)break}
                if(moved==0)break
            }
        }else for(row in sorted){take(row,amount-n);if(n==amount)break}
        if(n!=amount)return null
        return timed(total,ms,bonus)?.let{CityTreatmentEstimate(it,units)}
    }
}
