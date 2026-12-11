package com.zeekoltd.breakthethrones

/** Stable resource keys are independent of Android's generated numeric IDs. */
enum class CastleSkin(
    val key: String, val sprite: Int, val titleAr: String, val titleEn: String,
    val rarityAr: String, val rarityEn: String, val tint: Int, val price: Long,
    val build: Int = 0, val wheat: Int = 0, val iron: Int = 0, val heal: Int = 0,
    val cavalry: Int = 0, val march: Int = 0, val gold: Int = 0, val all: Int = 0,
    val attack: Int = 0, val defense: Int = 0
) {
    DEFAULT("city_building_castle", R.drawable.city_building_castle, "القلعة الأساسية", "Royal Castle", "عادية", "Common", 0xFFB9A17C.toInt(), 0),
    AMETHYST("city_castle_skin_amethyst", R.drawable.city_castle_skin_amethyst, "قلعة الجمشت", "Amethyst Castle", "نادرة", "Rare", 0xFFD58BFF.toInt(), 2_000_000, build = 5, wheat = 5),
    EMERALD("city_castle_skin_emerald", R.drawable.city_castle_skin_emerald, "قلعة الزمرد", "Emerald Castle", "ملحمية", "Epic", 0xFF55DE91.toInt(), 4_000_000, heal = 8, iron = 8),
    INFERNO("city_castle_skin_inferno", R.drawable.city_castle_skin_inferno, "قلعة الجحيم", "Inferno Citadel", "ملحمية", "Epic", 0xFFFF8C53.toInt(), 6_000_000, cavalry = 10, march = 5),
    LUNAR("city_castle_skin_lunar", R.drawable.city_castle_skin_lunar, "قلعة الهلال", "Lunar Citadel", "أسطورية", "Legendary", 0xFF65BFFF.toInt(), 8_000_000, gold = 12, attack = 8),
    COSMIC("city_castle_skin_cosmic", R.drawable.city_castle_skin_cosmic, "قلعة العرش الكوني", "Cosmic Throne", "خرافية", "Mythic", 0xFFFFD66F.toInt(), 10_000_000, all = 15, defense = 10, heal = 5);

    fun title() = LanguageManager.tr(titleAr, titleEn)
    fun rarity() = LanguageManager.tr(rarityAr, rarityEn)
    fun benefits(): String {
        val lines = mutableListOf<String>()
        fun add(value: Int, ar: String, en: String) { if (value > 0) lines.add(LanguageManager.tr(ar, en) + " +$value%") }
        add(build, "سرعة البناء", "Building speed")
        add(wheat, "إنتاج القمح", "Wheat yield")
        add(iron, "إنتاج الحديد", "Iron yield")
        add(heal, "سرعة العلاج", "Healing speed")
        add(cavalry, "سرعة تدريب الفرسان", "Cavalry training speed")
        add(march, "سرعة المسير", "March speed")
        add(gold, "إنتاج الذهب", "Gold yield")
        add(all, "إنتاج جميع الموارد", "All city resource yields")
        add(attack, "هجوم القوات", "Troop attack")
        add(defense, "دفاع القوات", "Troop defense")
        return if (lines.isEmpty()) LanguageManager.tr("المظهر الأساسي", "Original appearance") else lines.joinToString("\n")
    }
    fun resourcePercent(type: ResourceType): Int = when (type) {
        ResourceType.GOLD -> all + gold
        ResourceType.IRON -> all + iron
        ResourceType.WHEAT -> all + wheat
        ResourceType.NONE -> 0
    }
    companion object {
        fun fromKey(key: String?): CastleSkin = when (key) {
            "bg_city_pyramid" -> INFERNO
            "bg_city_peacock" -> LUNAR
            "bg_city_diamond" -> COSMIC
            else -> values().firstOrNull { it.key == key } ?: DEFAULT
        }
        /** A speed bonus changes rate, not the already running timer. */
        fun faster(duration: Long, percent: Int): Long = if (duration <= 0L || percent <= 0) duration else
            (duration / (1.0 + percent / 100.0)).toLong().coerceAtLeast(1L)
    }
}
