package com.zeekoltd.breakthethrones

import org.json.JSONArray
import org.json.JSONObject

internal data class RewardClaimSelection(val id: String, val count: Int)

internal object RewardClaimPlanner {
    const val LIMIT = 24
    private val identifier = Regex("[a-z]+:[A-Za-z0-9_:-]{1,120}")

    /** Distribute a limited batch across the current view before taking repeated backlog claims. */
    fun suggest(available: List<Pair<String, Long>>): List<RewardClaimSelection> {
        require(available.all { identifier.matches(it.first) && it.second > 0L })
        require(available.map { it.first }.distinct().size == available.size)
        val selected = linkedMapOf<String, Int>()
        var remaining = LIMIT
        for (round in 1..LIMIT) {
            for ((id, count) in available) {
                if (count < round.toLong()) continue
                selected[id] = round
                if (--remaining == 0) return selected.map { RewardClaimSelection(it.key, it.value) }
            }
        }
        return selected.map { RewardClaimSelection(it.key, it.value) }
    }

    fun verify(expected: List<RewardClaimSelection>, observed: List<RewardClaimSelection>, total: Int) {
        require(expected.isNotEmpty() && expected.size <= LIMIT && expected == observed)
        require(expected.map { it.id }.distinct().size == expected.size)
        require(expected.all { identifier.matches(it.id) && it.count in 1..LIMIT })
        require(total in 1..LIMIT && expected.sumOf { it.count } == total)
    }
}

internal object RewardPlanPresentation {
    fun action(rows: List<JSONObject>): JSONObject? {
        val selected = RewardClaimPlanner.suggest(rows.map { it.getString("id") to it.getLong("available") })
        if (selected.isEmpty()) return null
        val claims = JSONArray()
        selected.forEach { claims.put(JSONObject().put("id", it.id).put("count", it.count)) }
        return JSONObject().put("type", "CLAIM_REWARD_PLAN").put("claims", claims)
    }

    fun total(action: JSONObject): Int {
        val a = action.getJSONArray("claims")
        return (0 until a.length()).sumOf { a.getJSONObject(it).getInt("count") }
    }

    fun detail(action: JSONObject, quote: JSONObject, title: (JSONObject) -> String): List<String> {
        fun selections(a: JSONArray) = (0 until a.length()).map { i ->
            val r = a.getJSONObject(i)
            RewardClaimSelection(r.getString("id"), r.getInt("count"))
        }
        val plan = quote.getJSONObject("rewardPlan")
        val rows = plan.getJSONArray("rows")
        RewardClaimPlanner.verify(selections(action.getJSONArray("claims")), selections(rows), plan.getInt("totalClaims"))
        return (0 until rows.length()).map { i ->
            val r = rows.getJSONObject(i)
            title(r) + " ×" + r.getInt("count")
        }
    }
}
