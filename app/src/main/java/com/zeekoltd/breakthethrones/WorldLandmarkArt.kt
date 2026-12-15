package com.zeekoltd.breakthethrones

/** Original orthographic, 512 px transparent world art, separate from menu icons. */
internal fun worldLandmarkArt(id:String):Int?=when(id){
    "MOON_GARDEN"->R.drawable.btt_landmark_moon_garden
    "CRYSTAL_CAVE"->R.drawable.btt_landmark_crystal_cave
    "PHOENIX_LIBRARY"->R.drawable.btt_landmark_phoenix_library
    "DRAGON_SANCTUARY"->R.drawable.btt_landmark_dragon_sanctuary
    "STAR_TEMPLE"->R.drawable.btt_landmark_star_temple
    "CROWN_ARCHIVE"->R.drawable.btt_landmark_crown_archive
    "CELESTIAL_GATE"->R.drawable.btt_landmark_celestial_gate
    "ETERNAL_ATLAS"->R.drawable.btt_landmark_eternal_atlas
    else->null
}
