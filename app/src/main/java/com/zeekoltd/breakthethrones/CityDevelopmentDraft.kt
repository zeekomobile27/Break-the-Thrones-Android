package com.zeekoltd.breakthethrones

/** Ephemeral draft only; the server decides affordability, jobs, dates and effects. */
class CityDevelopmentDraft {
    data class Selection(val group: String, val actionJson: String, val label: String, val amount: Int)
    private var identity: String? = null
    private var revision: Long = -1
    private val selected = linkedMapOf<String, Selection>()
    fun bind(account: String, currentRevision: Long) {
        if (identity != account || revision != currentRevision) {
            selected.clear(); identity = account; revision = currentRevision
        }
    }
    fun select(group: String, actionJson: String, label: String, amount: Int, maxAmount: Int): Boolean {
        if (group !in groups || actionJson.isBlank() || amount !in 1..maxAmount || maxAmount > 10000) return false
        selected[group] = Selection(group, actionJson, label, amount)
        return true
    }
    fun clear(group: String) { selected.remove(group) }
    fun get(group: String): Selection? = selected[group]
    fun orders(): List<Selection> = groups.mapNotNull { selected[it] }
    companion object {
        val groups = listOf("CONSTRUCTION","RESEARCH","HERITAGE","LOGISTICS","INFANTRY","CAVALRY","ARCHER","HOSPITAL","HERO","WEAPON")
    }
}
object CityDevelopmentPresentation {
    private fun t(ar: String, en: String) = LanguageManager.tr(ar,en)
    fun group(group: String): String = when(group) {
        "CONSTRUCTION" -> t("طابور البناء والتحصين","Construction queue")
        "RESEARCH" -> t("طابور الأبحاث","Research queue")
        "HERITAGE" -> t("مشاريع التراث","Heritage projects")
        "LOGISTICS" -> t("محطات القوافل","Caravan stations")
        "INFANTRY" -> t("ثكنة المشاة","Infantry barracks")
        "CAVALRY" -> t("ثكنة الفرسان","Cavalry barracks")
        "ARCHER" -> t("ثكنة الرماة","Archer barracks")
        "HOSPITAL" -> t("دار الشفاء","Hospital")
        "HERO" -> t("تطوير الأبطال","Hero development")
        "WEAPON" -> t("تطوير المعدات","Equipment development")
        else -> group
    }
    fun error(reason: String): String? = when(reason) {
        "INVALID_DEVELOPMENT_PLAN" -> t("اختر عملاً واحدًا من كل طابور.","Choose one order per queue.")
        "DEVELOPMENT_JOB_MISSING", "JOB_ALREADY_EXISTS" -> t("تعذر اعتماد الخطة؛ حدّث المدينة وأعد المعاينة.","The plan could not be accepted. Refresh the city and preview again.")
        else -> null
    }
}
