package com.zeekoltd.breakthethrones

/** Fictional region names and approved historical art used by both transports. */
object ProvincePresentation {
    private val ar = listOf("ساحل اللؤلؤ","سهول السنابل","وادي السدر","هضبة النحاس","مرسى القوافل","سهل الندى","وادي الينابيع","مرتفعات الحجر","ساحل المرجان","أرض النخيل","وادي الحكمة","هضبة السرو","مرسى التوابل","سهول الرمان","وادي الياقوت","جبال الزيتون")
    private val en = listOf("Pearl coast","Grain plains","Sidr valley","Copper plateau","Caravan harbor","Dew plains","Spring valley","Stone highlands","Coral coast","Palm lands","Wisdom valley","Cypress plateau","Spice harbor","Pomegranate plains","Ruby valley","Olive mountains")
    fun region(id: Int): String = LanguageManager.tr(ar.getOrElse(id) { "الإقليم" }, en.getOrElse(id) { "Province" }) + " • " + (id + 1)
    fun work(id: String): String = when (id) {
        "ROADS_V1" -> LanguageManager.tr("طرق القوافل","Caravan roads")
        "IRRIGATION_V1" -> LanguageManager.tr("قنوات الري","Irrigation canals")
        "ARCHIVE_V1" -> LanguageManager.tr("دار المعرفة","House of knowledge")
        "CLINIC_V1" -> LanguageManager.tr("دار العناية","House of care")
        else -> LanguageManager.tr("العمران الإقليمي","Regional works")
    }
    fun art(id: String): Int = when(id) {
        "ROADS_V1" -> R.drawable.btt_art_caravan
        "IRRIGATION_V1" -> R.drawable.btt_art_qanat
        "ARCHIVE_V1" -> R.drawable.btt_art_wisdom
        "CLINIC_V1" -> R.drawable.btt_art_bimaristan
        else -> R.drawable.btt_art_governance
    }
    fun phase(id: String): String = when(id) {
        "COMPLETE" -> LanguageManager.tr("مكتملة","Complete")
        "BUILDING" -> LanguageManager.tr("قيد الإنشاء","Under construction")
        "FUNDING" -> LanguageManager.tr("المساهمات مفتوحة","Contributions open")
        else -> LanguageManager.tr("تتطلب المرحلة السابقة","Previous stage required")
    }
    fun property(id: String): String = when(id) {
        "BUILD" -> LanguageManager.tr("سرعة البناء","Building speed")
        "WHEAT" -> LanguageManager.tr("إنتاج القمح","Wheat production")
        "RESEARCH" -> LanguageManager.tr("سرعة الأبحاث","Research speed")
        else -> LanguageManager.tr("سرعة العلاج","Healing speed")
    }
    fun activity(id: String): String = when(id) {
        "explore" -> LanguageManager.tr("رحلات مكتملة","Completed journeys")
        "collect" -> LanguageManager.tr("موارد مجموعة","Resources collected")
        "research" -> LanguageManager.tr("أبحاث مكتملة","Completed research")
        else -> LanguageManager.tr("ترقيات مكتملة","Completed upgrades")
    }
    fun blocker(id: String): String = when(id) {
        "JOIN_WORLD_REQUIRED" -> LanguageManager.tr("انضم إلى العالم أولاً","Join the world first")
        "PROVINCE_ALREADY_PLEDGED" -> LanguageManager.tr("ساهمت في هذه المرحلة بالفعل","Already contributed to this stage")
        "PROVINCE_PREVIOUS_REQUIRED" -> LanguageManager.tr("يلزم اكتمال المرحلة السابقة","Previous stage must be complete")
        "PROVINCE_STAGE_FUNDED" -> LanguageManager.tr("اكتملت المساهمات المطلوبة","Contributions filled")
        "CASTLE_LEVEL_REQUIRED" -> LanguageManager.tr("مستوى القلعة غير كافٍ","Castle level too low")
        "REALM_LEVEL_REQUIRED" -> LanguageManager.tr("مستوى المملكة غير كافٍ","Realm level too low")
        "PROVINCE_ACTIVITY_REQUIRED" -> LanguageManager.tr("أكمل النشاط المطلوب","Complete required activity")
        "INSUFFICIENT_RESOURCES" -> LanguageManager.tr("الرصيد غير كافٍ","Insufficient resources")
        else -> LanguageManager.tr("الشروط غير مكتملة","Requirements not met")
    }
}
