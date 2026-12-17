package com.zeekoltd.breakthethrones

/** Historical art already adopted for the corresponding city systems. */
object AllianceCharterPresentation {
    fun title(id:String):String = when(id) {
        "BUILDERS_OATH_V1" -> LanguageManager.tr("عهد البنّائين","Builders' oath")
        "GRAIN_PACT_V1" -> LanguageManager.tr("ميثاق المؤونة","Grain pact")
        "CARAVAN_LEAGUE_V1" -> LanguageManager.tr("رابطة القوافل","Caravan league")
        "ARCHIVISTS_PACT_V1" -> LanguageManager.tr("عهد دار المخطوطات","Archivists' pact")
        "GUARDIANS_OATH_V1" -> LanguageManager.tr("ميثاق الحرس","Guardians' oath")
        else -> LanguageManager.tr("معاهدة التحالف","Alliance charter")
    }
    fun art(id:String):Int = when(id) {
        "BUILDERS_OATH_V1" -> R.drawable.btt_art_project
        "GRAIN_PACT_V1" -> R.drawable.btt_art_granary
        "CARAVAN_LEAGUE_V1" -> R.drawable.btt_art_caravan
        "ARCHIVISTS_PACT_V1" -> R.drawable.btt_art_wisdom
        "GUARDIANS_OATH_V1" -> R.drawable.btt_art_legion
        else -> R.drawable.btt_art_alliance
    }
    fun honor(id:String):String = when(id) {
        "PACT_STEWARD" -> LanguageManager.tr("أمين المعاهدات","Pact steward")
        "ALLIANCE_LEGATE" -> LanguageManager.tr("مفوّض التحالف","Alliance legate")
        "ROYAL_ENVOY" -> LanguageManager.tr("مبعوث التاج","Royal envoy")
        else -> LanguageManager.tr("وسام المعاهدة","Charter honor")
    }
    fun error(reason:String):String? = when(reason) {
        "CHARTER_WINDOW_CHANGED" -> LanguageManager.tr("تغيرت الدورة. حدّث المجلس.","The cycle changed. Refresh the chamber.")
        "CHARTER_REVISION_CONFLICT" -> LanguageManager.tr("تغيرت عضوية التحالف. حدّث اللوحة.","Alliance membership changed. Refresh the board.")
        "CHARTER_ALREADY_OPEN" -> LanguageManager.tr("فُتحت معاهدة لهذا الأسبوع بالفعل.","A charter is already open for this week.")
        "CHARTER_ALREADY_ENROLLED" -> LanguageManager.tr("لك مشاركة في هذا الأسبوع بالفعل.","You already have an enrollment this week.")
        "CHARTER_MEMBERSHIP_CHANGED" -> LanguageManager.tr("تغيرت عضويتك؛ لا يمكن ترحيل تقدم جديد للمعاهدة السابقة.","Membership changed; new progress cannot be reported to the former charter.")
        "CHARTER_REWARD_UNAVAILABLE" -> LanguageManager.tr("المرحلة غير مستحقة أو سبق استلامها.","Stage reward unavailable or already claimed.")
        "CHARTER_LOCKED" -> LanguageManager.tr("لم تتحقق شروط القلعة والمملكة والمشاريع.","Castle, realm or project requirements are not met.")
        "CHARTER_WORLD_REQUIRED" -> LanguageManager.tr("خصص موقع مدينتك في العالم المشترك أولًا.","Allocate your city in the shared world first.")
        "CHARTER_FORBIDDEN","CHARTER_NOT_MEMBER" -> LanguageManager.tr("ليست لديك صلاحية لهذه العملية.","You are not authorized for this operation.")
        "CHARTER_ROUND_FULL" -> LanguageManager.tr("بلغت المعاهدة حد المشاركات لهذا الأسبوع.","The charter reached its weekly enrollment limit.")
        else -> null
    }
}
