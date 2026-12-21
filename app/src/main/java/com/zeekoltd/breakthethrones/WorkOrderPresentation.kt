package com.zeekoltd.breakthethrones

/** Both preview surfaces explain stale or changed server work without retrying blindly. */
object WorkOrderPresentation {
    fun maxQuantity(remainingMs: Long, durationMs: Long, owned: Int): Int {
        if (remainingMs <= 0L || durationMs <= 0L || owned <= 0) return 0
        // One rounding tool is allowed; no additional whole item after completion.
        val useful = 1L + (remainingMs - 1L) / durationMs
        return minOf(useful, owned.toLong(), 1000L).toInt()
    }

    fun error(reason: String): String? = when (reason) {
        "WORK_ORDER_CHANGED", "JOB_NOT_FOUND" -> LanguageManager.tr("تغير موعد العمل أو انتهى؛ حدّث الطوابير وأعد المعاينة.", "The work deadline changed or completed. Refresh the queues and preview again.")
        "SPEEDUP_EXCESS" -> LanguageManager.tr("أصبح الوقت المتبقي أقل؛ أعد المعاينة لاختيار تسريعات أقل.", "Less time remains now. Preview again to use fewer speedups.")
        "SPEEDUP_KIND_MISMATCH", "EXPEDITION_SPEEDUP_UNSUPPORTED" -> LanguageManager.tr("التسريع غير متوافق مع نوع العمل.", "The speedup is not compatible with this work.")
        "ITEM_NOT_OWNED" -> LanguageManager.tr("الأدوات المملوكة غير كافية؛ حدّث الحقيبة.", "Not enough owned items. Refresh inventory.")
        "INVALID_WORK_PLAN" -> LanguageManager.tr("خطة الطوابير غير صالحة؛ أعد اختيار الأعمال.", "Invalid work plan. Select the work orders again.")
        else -> null
    }
}
