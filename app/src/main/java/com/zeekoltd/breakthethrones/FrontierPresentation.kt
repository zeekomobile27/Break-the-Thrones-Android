package com.zeekoltd.breakthethrones

/** Original, historical-themed fictional mission labels shared by the two previews. */
object FrontierPresentation {
    private fun t(ar:String,en:String)=LanguageManager.tr(ar,en)
    fun title(tier:Int):String=when(tier){
        1 -> t("استطلاع الإقليم","Regional survey")
        2 -> t("حماية المعبر","Passage commission")
        3 -> t("عهد الحامية","Garrison commission")
        else -> t("مهمة إقليمية","Regional commission")
    }
    fun target(value:String):String=ProvincePresentation.region(value.substringBefore(':').toIntOrNull() ?: 0)+" • "+title(value.substringAfter(':').toIntOrNull() ?: 0)
    fun status(id:String):String=when(id){
        "SUCCESS" -> t("ناجحة","Successful")
        "RETRY" -> t("تحتاج محاولة جديدة","Retry required")
        "CANCELLED" -> t("ملغاة","Cancelled")
        else -> id
    }
    fun phase(now:Long,arrival:Long,workEnd:Long,end:Long):String=when{
        now>=end -> t("جاهزة للتسوية","Ready to settle")
        now<arrival -> t("في الطريق","En route")
        now<workEnd -> t("تنفيذ المهمة","Commission underway")
        else -> t("في العودة","Returning")
    }
    fun blocker(id:String):String=when(id){
        "FRONTIER_UNREACHABLE" -> t("الإقليم خارج مدى الإمداد","Region outside logistics range")
        "CASTLE_LEVEL_REQUIRED" -> t("مستوى القلعة غير كافٍ","Castle level too low")
        "REALM_LEVEL_REQUIRED" -> t("مستوى المملكة غير كافٍ","Realm level too low")
        "FRONTIER_COMPLETE" -> t("المهمة منجزة","Commission completed")
        "FRONTIER_PREVIOUS_REQUIRED" -> t("استلم مكافأة المرحلة السابقة","Claim the preceding stage")
        "FRONTIER_ACTIVE" -> t("هناك مهمة ميدانية جارية","A field commission is active")
        "FRONTIER_COOLDOWN" -> t("انتظر فترة الاستراحة","Wait for retry cooldown")
        "FORMATION_NOT_READY" -> t("التشكيل غير مكتمل","Formation is not ready")
        "FORMATION_OR_HERO_AWAY" -> t("التشكيل أو البطل في رحلة","Formation or hero away")
        "INSUFFICIENT_RESOURCES" -> t("الموارد غير كافية","Insufficient resources")
        else -> id
    }
}
