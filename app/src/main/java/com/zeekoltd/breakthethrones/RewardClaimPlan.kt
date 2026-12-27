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

/** A transient selection only. Entitlements, debit and payout remain server-owned. */
internal class RewardClaimDraft(available: List<Pair<String, Long>>) {
    private val limits = available.toMap()
    private val chosen = linkedMapOf<String, Int>()
    init { RewardClaimPlanner.suggest(available) }
    val total: Int get() = chosen.values.sum()
    fun count(id: String): Int = chosen[id] ?: 0
    fun maximum(id: String): Int = minOf(limits[id] ?: 0L,
        (RewardClaimPlanner.LIMIT - total + count(id)).toLong()).toInt()
    fun set(id: String, count: Int): Boolean {
        if (!limits.containsKey(id) || count !in 0..maximum(id)) return false
        if (count == 0) chosen.remove(id) else chosen[id] = count
        return true
    }
    fun clear() = chosen.clear()
    fun suggest() {
        clear()
        RewardClaimPlanner.suggest(limits.toList()).forEach { chosen[it.id] = it.count }
    }
    fun selections(): List<RewardClaimSelection> = limits.keys.mapNotNull { id ->
        chosen[id]?.let { RewardClaimSelection(id, it) }
    }
}

internal object RewardPlanPresentation {
    fun action(rows: List<JSONObject>): JSONObject? {
        val selected = RewardClaimPlanner.suggest(rows.map { it.getString("id") to it.getLong("available") })
        return selectedAction(selected)
    }

    fun selectedAction(selected: List<RewardClaimSelection>): JSONObject? {
        if (selected.isEmpty()) return null
        RewardClaimPlanner.verify(selected, selected, selected.sumOf { it.count })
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
