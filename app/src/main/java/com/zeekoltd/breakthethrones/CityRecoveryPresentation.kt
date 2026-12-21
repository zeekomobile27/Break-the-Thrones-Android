package com.zeekoltd.breakthethrones

internal object CityRecoveryPresentation {
    private fun t(ar:String,en:String)=LanguageManager.tr(ar,en)
    fun kind(id:String)=when(id){
        "PERSONAL"->t("البناء والتدريب والعلاج والأعمال الشخصية","Personal work queues")
        "CITY"->t("مسيرات القلاع","City marches")
        "RALLY"->t("الحشود","Rallies")
        "SUPPORT"->t("الدعم والتمركز","Reinforcements and stationing")
        "WILD"->t("مهمات البرية","Wilderness missions")
        "PALACE"->t("القصر","Palace")
        "CONTEST"->t("منافسة الإقليم","Territory contest")
        "DUTY"->t("عودة فيلق الإقليم","Territory corps return")
        else->t("عمل غير معروف","Unknown work")
    }
    fun phase(id:String)=when(id){
        "WORK"->t("الإكمال","Completion")
        "ARRIVAL"->t("الوصول","Arrival")
        "RETURN"->t("العودة","Return")
        "ASSEMBLY"->t("التجمع","Assembly")
        "STATION"->t("انتهاء التمركز","Station expiry")
        "SETTLEMENT"->t("التسوية","Settlement")
        else->t("مرحلة غير معروفة","Unknown phase")
    }
    fun status(id:String)=when(id){
        "HEALTHY"->t("سليم","Healthy")
        "DEFERRED"->t("إعادة محاولة مجدولة","Retry scheduled")
        "MISSING"->t("طابور مفقود","Queue missing")
        "MISMATCHED"->t("موعد أو سجل غير مطابق","Queue mismatch")
        "STALE"->t("سجل زائد أو قديم","Stale queue")
        "REPAIRED"->t("تم إصلاح الجدولة","Scheduling repaired")
        "UNVERIFIED"->t("تعذر التحقق من السجل الأصلي","Canonical record unverified")
        else->t("حالة غير معروفة","Unknown status")
    }
}
