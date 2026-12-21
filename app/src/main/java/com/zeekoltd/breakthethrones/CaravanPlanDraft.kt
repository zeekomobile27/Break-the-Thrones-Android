package com.zeekoltd.breakthethrones

/** Client-side draft only. Server quote and operation journal are the authority. */
data class CaravanSupplies(val wheat: Long, val iron: Long, val gold: Long) {
    init { require(wheat in 0L..1_000_000_000_000L && iron in 0L..1_000_000_000_000L && gold in 0L..1_000_000_000_000L) }
    operator fun plus(other: CaravanSupplies) = CaravanSupplies(wheat + other.wheat, iron + other.iron, gold + other.gold)
    fun fits(balance: CaravanSupplies) = wheat <= balance.wheat && iron <= balance.iron && gold <= balance.gold
    companion object { val ZERO = CaravanSupplies(0, 0, 0) }
}

data class CaravanChoice(val nodeId: String, val mode: String, val resource: String, val x: Int, val y: Int,
                         val amount: Long, val durationMs: Long, val cost: CaravanSupplies) {
    init {
        require(nodeId == "${x / 32}_${y / 32}_${when(resource) { "wheat" -> 0; "iron" -> 1; "gold" -> 2; else -> -1 }}")
        require(x in 0..999 && y in 0..999 && resource in setOf("wheat", "iron", "gold"))
        val offset = 1 + 2 * listOf("wheat", "iron", "gold").indexOf(resource)
        require(x % 32 == offset && y % 32 == offset)
        require(mode in setOf("SMALL", "MERCHANT", "ROYAL") && amount in 1L..4320L && durationMs in 1L..4_000_000L)
        require(cost.gold == 0L && cost.wheat <= 240L && cost.iron <= 60L)
    }
}
class CaravanPlanDraft {
    private var identity = ""
    private var revision = -1L
    private var free = 0
    private var budget = CaravanSupplies.ZERO
    private var available = emptyList<CaravanChoice>()
    private val selected = linkedMapOf<String, CaravanChoice>()
    fun bind(accountAndRealm: String, currentRevision: Long, freeSlots: Int, options: List<CaravanChoice>, balance: CaravanSupplies) {
        require(accountAndRealm.isNotBlank() && currentRevision >= 0 && freeSlots in 0..3)
        require(options.size <= 36 && options.distinctBy { it.nodeId to it.mode }.size == options.size)
        if (identity != accountAndRealm || revision != currentRevision) selected.clear()
        identity = accountAndRealm; revision = currentRevision; free = freeSlots; available = options; budget = balance
        if (selected.size > free || selected.values.any { it !in available } || !cost().fits(budget)) selected.clear()
    }
    fun cost() = selected.values.fold(CaravanSupplies.ZERO) { a, b -> a + b.cost }
    fun orders() = selected.values.toList()
    fun canSelect(choice: CaravanChoice): Boolean {
        if (choice !in available || (choice.nodeId !in selected && selected.size >= free)) return false
        return (selected.values.filter { it.nodeId != choice.nodeId }.fold(choice.cost) { a, b -> a + b.cost }).fits(budget)
    }
    fun select(choice: CaravanChoice): Boolean {
        if (!canSelect(choice)) return false
        selected[choice.nodeId] = choice; return true
    }
    fun nominalCargo(): CaravanSupplies {
        val amounts = selected.values.groupBy { it.resource }.mapValues { (_, rows) -> rows.sumOf { it.amount } }
        return CaravanSupplies(amounts["wheat"] ?: 0L, amounts["iron"] ?: 0L, amounts["gold"] ?: 0L)
    }
    fun canFill(priority: String? = null) = selected.size < free &&
        available.any { it.nodeId !in selected && (priority == null || it.resource == priority) && canSelect(it) }
    /**
     * Fill free slots without replacing an existing selection. Compare rates only within
     * the same resource, and balance distinct resource types before repeating a type.
     * Explicit priority limits suggestions to that resource. Never dispatches anything.
     */
    fun suggest(priority: String? = null) {
        require(priority == null || priority in resources)
        while (canFill(priority)) {
            val candidates = available.filter { it.nodeId !in selected && (priority == null || it.resource == priority) && canSelect(it) }
            val kinds = if (priority != null) listOf(priority) else resources.sortedBy { resource -> selected.values.count { it.resource == resource } }
            val kind = kinds.first { k -> candidates.any { it.resource == k } }
            val best = candidates.filter { it.resource == kind }.sortedWith(
                compareByDescending<CaravanChoice> { c ->
                    val supply = when (kind) { "wheat" -> c.cost.wheat; "iron" -> c.cost.iron; else -> c.cost.gold }
                    (c.amount - supply).toDouble() / c.durationMs
                }.thenBy { it.durationMs }.thenBy { it.nodeId }.thenBy { it.mode }
            ).first()
            check(select(best))
        }
    }
    private val resources = listOf("wheat", "iron", "gold")
    fun remove(nodeId: String) { selected.remove(nodeId) }
    fun clear() { selected.clear() }
}
