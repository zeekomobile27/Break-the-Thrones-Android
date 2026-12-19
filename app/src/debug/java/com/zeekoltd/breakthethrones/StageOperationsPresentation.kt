package com.zeekoltd.breakthethrones

import org.json.JSONObject

/** Tester-facing aggregate diagnostics. No scheduler commands, identifiers or private leases. */
object StageOperationsPresentation {
    private fun tr(ar: String, en: String) = LanguageManager.tr(ar, en)
    fun describe(value: JSONObject): String {
        val state = when (value.getString("status")) {
            "DISABLED" -> tr("التشغيل الدوري غير مفعّل في بيئة الاختبار.", "Scheduled operations are disabled in staging.")
            "AWAITING_FIRST_TICK" -> tr("بانتظار أول دورة تشغيل للخادم.", "Awaiting the first server cycle.")
            "RUNNING" -> tr("الخادم يعالج المواعيد الآن.", "Server is processing deadlines.")
            "HEALTHY" -> tr("اكتملت آخر دورة دون إخفاق مسار.", "Last cycle completed without lane failure.")
            "PARTIAL" -> tr("اكتملت دورة محدودة؛ توجد أعمال لم تُفحص بعد أو مسارات بلغت الحد.", "Bounded cycle completed; some work may remain or lanes reached their limit.")
            "DEGRADED" -> tr("بعض المسارات تحتاج إعادة معالجة أو مراجعة.", "Some lanes need retry or review.")
            "STALE" -> tr("لا توجد إشارة تشغيل حديثة؛ حالة العمال غير مؤكدة.", "No recent heartbeat; worker health is unconfirmed.")
            "INTEGRITY_ERROR" -> tr("تعذر التحقق من سلامة سجل التشغيل.", "Operations record integrity could not be verified.")
            else -> throw IllegalStateException("STAGE_STATUS_UNKNOWN")
        }
        val server = value.getLong("serverTimeMs")
        val last = if (value.isNull("lastFinishAtMs")) null else value.getLong("lastFinishAtMs")
        val summary = value.optJSONObject("summary")
        val lines = mutableListOf(state)
        if (last != null && last in 0L..server) {
            val age = (server - last) / 1000L
            lines.add(tr("آخر دورة منذ $age ثانية.", "Last cycle: $age seconds ago."))
        }
        if (summary != null) {
            val attempted = summary.getInt("attempted")
            val succeeded = summary.getInt("succeeded")
            val failed = summary.getInt("failed")
            val invalid = summary.getInt("invalid")
            check(attempted in 0..20 && succeeded in 0..attempted && failed == attempted - succeeded && invalid in 0..193)
            lines.add(tr("المسارات: $succeeded/$attempted ناجحة · $failed إخفاق · $invalid غير سليم", "Lanes: $succeeded/$attempted OK · $failed failed · $invalid invalid"))
        }
        return lines.joinToString("\n")
    }
}
