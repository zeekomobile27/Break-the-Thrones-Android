package com.zeekoltd.breakthethrones

internal object CommandPlanPresentation {
    private fun t(ar: String, en: String) = LanguageManager.tr(ar, en)
    fun profile(id: String) = if (id == "HIGH_TIER") t("أعلى الدرجات المتاحة", "Highest available tiers") else t("توزيع متوازن", "Balanced distribution")
    fun doctrine(id: String) = when (id) {
        "INFANTRY_GUARD" -> t("حرس المشاة", "Infantry guard")
        "CAVALRY_WING" -> t("جناح الفرسان", "Cavalry wing")
        "ARCHER_RANK" -> t("صف الرماة", "Archer rank")
        "COMBINED_ARMS" -> t("القوات المشتركة", "Combined arms")
        "ADAPTIVE" -> t("العقيدة المتكيفة", "Adaptive")
        else -> t("متوازنة", "Balanced")
    }
    fun error(id: String): String? = when (id) {
        "INVALID_COMMAND_PLAN" -> t("الخطة غير صالحة. أعد المعاينة.", "Invalid command plan. Preview again.")
        "COMMAND_UNSELECTED_LOADOUT" -> t("لا يمكن تغيير معدات قائد خارج الخطة.", "Equipment outside the selected plan cannot change.")
        "COMMAND_LOOSE_WEAPON" -> t("السلاح غير المعين في المدينة يبقى محفوظًا.", "Loose city equipment stays unchanged.")
        "DUPLICATE_COMMANDER" -> t("القائد مستخدم في أكثر من فيلق", "Commander shared by multiple corps")
        "EMPTY_FORMATION" -> t("التشكيل فارغ", "Empty formation")
        "FORMATION_CAPACITY" -> t("تجاوز سعة الفيلق", "Corps capacity exceeded")
        "HERO_REQUIRED" -> t("يلزم قائد متاح", "An available commander is required")
        "FORMATION_OR_HERO_AWAY" -> t("الفيلق أو القائد محجوز", "Corps or commander committed")
        "NOT_ENOUGH_AVAILABLE" -> t("القوات المتاحة غير كافية", "Insufficient available units")
        "RESERVE_TOO_LOW" -> t("لا يتحقق احتياطي الدرجات المحدد", "Selected tier reserve cannot be met")
        else -> null
    }
}
