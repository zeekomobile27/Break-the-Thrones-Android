package com.zeekoltd.breakthethrones

/** Portrait lookup keyed by stable gameplay hero ID, never by list position. */
object HeroPortraits {
    private val portraitByHeroId = mapOf(
        1 to R.drawable.img_hero_1, // Desert Falcon
        2 to R.drawable.img_hero_4, // Night Lion: male portrait
        3 to R.drawable.img_hero_3, // Mountain Wrath
        4 to R.drawable.img_hero_5, // Desert Thunder
        5 to R.drawable.img_hero_7, // Storm Sword
        6 to R.drawable.img_hero_8, // Wave Breaker
        7 to R.drawable.img_hero_6, // War Princess
        8 to R.drawable.img_hero_2  // Glory Witch
    )

    fun drawableFor(heroId: Int): Int = portraitByHeroId[heroId] ?: R.drawable.img_default_avatar
}
