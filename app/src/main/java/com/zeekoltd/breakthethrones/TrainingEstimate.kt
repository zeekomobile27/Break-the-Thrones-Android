package com.zeekoltd.breakthethrones

import org.json.JSONObject

/** Display only. Unit terms mirror troopWorkTerms in strategy.ts. */
internal data class TrainingEstimate(val cost: Map<String,Long>, val time:Long) {
    companion object {
        // Wheat, iron, gold and milliseconds.
        private val units = mapOf(
            "INFANTRY" to arrayOf(
                longArrayOf(40, 25, 0, 12000),
                longArrayOf(50, 31, 0, 14000),
                longArrayOf(62, 39, 0, 17000),
                longArrayOf(77, 48, 0, 19000),
                longArrayOf(95, 60, 0, 22000),
                longArrayOf(118, 74, 0, 26000),
                longArrayOf(146, 91, 0, 30000),
                longArrayOf(181, 113, 0, 34000),
                longArrayOf(224, 140, 0, 40000),
                longArrayOf(278, 174, 0, 46000),
            ),
            "CAVALRY" to arrayOf(
                longArrayOf(55, 35, 0, 15000),
                longArrayOf(69, 44, 0, 18000),
                longArrayOf(85, 54, 0, 21000),
                longArrayOf(105, 67, 0, 24000),
                longArrayOf(131, 83, 0, 28000),
                longArrayOf(162, 103, 0, 32000),
                longArrayOf(200, 128, 0, 37000),
                longArrayOf(248, 158, 0, 43000),
                longArrayOf(308, 196, 0, 50000),
                longArrayOf(382, 243, 0, 58000),
            ),
            "ARCHER" to arrayOf(
                longArrayOf(45, 30, 0, 13000),
                longArrayOf(56, 38, 0, 16000),
                longArrayOf(70, 47, 0, 18000),
                longArrayOf(86, 58, 0, 21000),
                longArrayOf(107, 71, 0, 24000),
                longArrayOf(132, 88, 0, 28000),
                longArrayOf(164, 110, 0, 32000),
                longArrayOf(203, 136, 0, 37000),
                longArrayOf(252, 168, 0, 43000),
                longArrayOf(312, 208, 0, 50000),
            ),
        )
        fun forDisplay(troop:String,tier:Int,quantity:Int,highest:Int,terms:JSONObject):TrainingEstimate? {
            val table=units[troop]?:return null
            val unit=terms.optJSONObject("unit")?:return null
            val wallet=unit.optJSONObject("cost")?:return null
            val live=longArrayOf(wallet.optLong("wheat",-1L),wallet.optLong("iron",-1L),
                wallet.optLong("gold",-1L),unit.optLong("durationMs",-1L))
            if(quantity !in 1..10000 || tier !in 1..highest || highest !in 1..10)return null
            if(!live.contentEquals(table[highest-1]))return null
            val bonus=terms.optInt("trainSpeed",-1)
            if(bonus !in 0..100)return null
            val u=table[tier-1]
            val scale=(100L+bonus)*1000
            val seconds=(u[3]*quantity*100+scale-1)/scale
            return TrainingEstimate(mapOf("wheat" to u[0]*quantity,"iron" to u[1]*quantity,
                "gold" to u[2]*quantity),seconds.coerceAtLeast(1L)*1000)
        }
    }
}
