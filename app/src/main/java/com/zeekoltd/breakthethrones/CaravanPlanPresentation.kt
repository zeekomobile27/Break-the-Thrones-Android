package com.zeekoltd.breakthethrones

import org.json.JSONArray
import org.json.JSONObject

/** Bounded server projection; no local calculation of cargo, unlocks or travel times. */
internal class CaravanPlanData(snap: StrategySnapshot) {
    private val raw = snap.derived.getJSONObject("caravanPlan")
    private val home = snap.state.optJSONObject("home")
    val joined = raw.getBoolean("joined")
    val capacity = raw.getInt("capacity")
    val active = raw.getInt("active")
    val free = raw.getInt("free")
    val realm = home?.getString("realm").orEmpty()
    val balance = supplies(snap.state.getJSONObject("resources"))
    val options: List<CaravanChoice>
    init {
        require(raw.getLong("revision") == snap.revision && joined == (home != null))
        val activeTrips = listOfNotNull(snap.state.optJSONObject("expedition")) +
            objects(snap.state.optJSONArray("extraExpeditions"), 2)
        require(capacity in 1..3 && active == activeTrips.size && free == capacity - active && free in 0..3)
        val occupied = activeTrips.map { it.getString("nodeId") }.toSet()
        val sites = objects(raw.getJSONArray("sites"), 12)
        require(sites.map { it.getString("id") }.distinct().size == sites.size)
        require(joined || sites.isEmpty())
        options = sites.flatMap { node ->
            val id = node.getString("id"); require(id !in occupied)
            val x = node.getInt("x"); val y = node.getInt("y"); val resource = node.getString("resource")
            val rows = objects(node.getJSONArray("caravans"), 3)
            require(rows.map { it.getString("mode") }.distinct().size == rows.size)
            rows.filter { it.getBoolean("unlocked") }.map { q ->
                CaravanChoice(id, q.getString("mode"), resource, x, y,
                    q.getLong("amount"), q.getLong("roundTripMs"), supplies(q.getJSONObject("cost")))
            }
        }
    }
    companion object {
        fun objects(array: JSONArray?, limit: Int): List<JSONObject> {
            if (array == null) return emptyList()
            require(array.length() <= limit)
            return (0 until array.length()).map { array.getJSONObject(it) }
        }
        fun supplies(o: JSONObject) = CaravanSupplies(o.getLong("wheat"), o.getLong("iron"), o.getLong("gold"))
    }
}
internal object CaravanPlanPresentation {
    private fun t(ar: String, en: String) = LanguageManager.tr(ar, en)
    fun title() = t("تخطيط أسطول القوافل", "Caravan fleet planner")
    fun resource(id: String) = when(id) {
        "wheat" -> t("قمح", "Wheat")
        "iron" -> t("حديد", "Iron")
        else -> t("ذهب", "Gold")
    }
    fun mode(id: String) = when(id) {
        "MERCHANT" -> t("قافلة التجار", "Merchant caravan")
        "ROYAL" -> t("القافلة الملكية", "Royal caravan")
        else -> t("قافلة صغيرة", "Small caravan")
    }
    fun supplies(c: CaravanSupplies) = "${resource("wheat")} ${c.wheat} • ${resource("iron")} ${c.iron} • ${resource("gold")} ${c.gold}"
    fun choice(c: CaravanChoice) = "${mode(c.mode)} • ${resource(c.resource)} +${c.amount} • (${c.x}, ${c.y})"
    fun action(draft: CaravanPlanDraft): JSONObject = JSONObject().put("type","START_CARAVAN_PLAN")
        .put("orders", JSONArray().apply { draft.orders().forEach { put(JSONObject().put("nodeId",it.nodeId).put("mode",it.mode)) } })
    /** Check quote covers exactly the selected destinations and totals before displaying confirmation. */
    fun quoteText(action: JSONObject, quote: JSONObject): String {
        val plan = quote.getJSONObject("caravanPlan")
        val orders = CaravanPlanData.objects(action.getJSONArray("orders"), 3)
        val trips = CaravanPlanData.objects(plan.getJSONArray("trips"), 3)
        require(orders.isNotEmpty() && orders.size == trips.size)
        require(orders.zip(trips).all { (o,e) -> o.getString("nodeId")==e.getString("nodeId") && o.getString("mode")==e.getString("mode") })
        val total = trips.fold(CaravanSupplies.ZERO) { a,e -> a + CaravanPlanData.supplies(e.getJSONObject("cost")) }
        require(total == CaravanPlanData.supplies(plan.getJSONObject("cost")))
        val balanceDelta = quote.getJSONObject("balanceDelta")
        require(balanceDelta.getLong("wheat") == -total.wheat && balanceDelta.getLong("iron") == -total.iron && balanceDelta.getLong("gold") == -total.gold)
        val cargo = trips.groupBy { it.getString("resource") }.mapValues { (_,v) -> v.sumOf { it.getLong("amount") } }
        val nominal = CaravanPlanData.supplies(plan.getJSONObject("cargo"))
        require(nominal == CaravanSupplies(cargo["wheat"] ?: 0L,cargo["iron"] ?: 0L,cargo["gold"] ?: 0L))
        val lines = trips.map { e ->
            val start=e.getLong("startsAtMs");val arrival=e.getLong("arrivesAtMs");val gather=e.getLong("gatherEndsAtMs");val end=e.getLong("endsAtMs")
            require(start<=arrival && arrival<=gather && gather<=end)
            "${mode(e.getString("mode"))} • ${resource(e.getString("resource"))} +${e.getLong("amount")} • (${e.getInt("x")}, ${e.getInt("y")})\n"+
                t("المؤونة: ", "Supplies: ")+supplies(CaravanPlanData.supplies(e.getJSONObject("cost")))+"\n"+
                t("الوصول: ", "Arrival: ")+OccasionPresentation.date(arrival)+"\n"+t("انتهاء الجمع: ", "Gather ends: ")+OccasionPresentation.date(gather)+"\n"+t("العودة: ", "Return: ")+OccasionPresentation.date(end)
        }
        require(plan.getLong("latestReturnAtMs") == trips.maxOf { it.getLong("endsAtMs") })
        return (lines + listOf(t("إجمالي المؤونة: ", "Total supplies: ")+supplies(total),
            t("الحمولة الاسمية: ", "Nominal cargo: ")+supplies(nominal),
            t("الرصيد بعد الإطلاق: ", "Balance after dispatch: ")+supplies(CaravanPlanData.supplies(plan.getJSONObject("balanceAfter"))),
            t("تبدأ كل الرحلات معًا أو لا تبدأ أي رحلة. تُضاف الحمولة عند عودة كل قافلة وفق سعة الرصيد.", "All trips launch together or none launch. Cargo is credited at each return subject to the balance limit."))).joinToString("\n\n")
    }
}
