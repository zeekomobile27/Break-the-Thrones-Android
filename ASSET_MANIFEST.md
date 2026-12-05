# سجل الأصول — الحالة بعد إصلاح التكليف النهائي الحالي

هذا جرد قياس مأخوذ من موارد Android الموجودة في مساحة العمل، وليس دليلًا على إعادة تصميم كاملة. ملف الراية `app/src/main/assets/scene/flags/royal_banner_frames.webp` استُبدل في موضعه، وأضيف فحص لجميع الإطارات؛ إجمالي الصور WebP حاليًا 17 ملفًا / 3,341,868 بايت. لا تزال 90 صورة PNG أصلية بحسب التدقيق السابق دون إعادة تصميم، لذلك الإنتاج الفني الشامل غير مكتمل. المراجع النصية لا تكشف كل الاستخدامات الديناميكية.

## صور موارد Android (109 ملفًا)

| الأصل | الأبعاد | الحجم | مرجع/وظيفة قابلة للاكتشاف |
|---|---:|---:|---|
| `app/src/main/res/drawable/bg_arena_battlefield.png` | 1080×1920 | 2,908,700 B | app/src/main/res/layout/activity_arena.xml |
| `app/src/main/res/drawable/bg_battlefield_1.png` | 1080×1920 | 2,863,831 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_battlefield_2.png` | 1080×1920 | 2,536,097 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_battlefield_3.png` | 1080×1920 | 3,814,742 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_city_diamond.png` | 1080×1920 | 4,217,779 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_city_peacock.png` | 1080×1920 | 4,191,958 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_city_pyramid.png` | 1080×1920 | 4,147,249 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_dialog_dark.png` | 1000×1200 | 1,301,075 B | app/src/main/res/layout/dialog_arena_rewards.xml؛ app/src/main/res/layout/dialog_speedup.xml؛ app/src/main/res/layout/dialog_arena_leaderboard.xml |
| `app/src/main/res/drawable/bg_mobs_city_isometric.png` | 1080×1920 | 4,005,750 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/bg_palace_ground.png` | 1080×1920 | 2,806,392 B | app/src/main/res/layout/activity_palace.xml |
| `app/src/main/res/drawable/bg_top_hud_blank.png` | 2160×400 | 949,306 B | app/src/main/res/layout/activity_main.xml؛ app/src/main/res/layout/activity_arena.xml؛ app/src/main/res/layout/activity_palace.xml |
| `app/src/main/res/drawable/ic_arena_leaderboard.png` | 500×500 | 368,858 B | app/src/main/res/layout/activity_arena.xml |
| `app/src/main/res/drawable/ic_arena_rewards.png` | 500×500 | 461,212 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/activity_arena.xml |
| `app/src/main/res/drawable/ic_battle_map.png` | 512×512 | 289,212 B | app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_build_castle.png` | 512×512 | 380,198 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/ic_castle_default.png` | 512×512 | 380,198 B | app/src/main/res/layout/dialog_decorations.xml |
| `app/src/main/res/drawable/ic_castle_diamond.png` | 512×512 | 584,825 B | app/src/main/res/layout/dialog_store.xml؛ app/src/main/res/layout/dialog_decorations.xml |
| `app/src/main/res/drawable/ic_castle_peacock.png` | 512×512 | 636,610 B | app/src/main/res/layout/dialog_store.xml؛ app/src/main/res/layout/dialog_decorations.xml |
| `app/src/main/res/drawable/ic_castle_pyramid.png` | 512×512 | 571,658 B | app/src/main/res/layout/dialog_store.xml؛ app/src/main/res/layout/dialog_decorations.xml |
| `app/src/main/res/drawable/ic_floating_event.png` | 512×512 | 82,277 B | app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_hospital_wounded.png` | 500×500 | 336,523 B | app/src/main/java/com/zeekoltd/breakthethrones/MainActivity.kt |
| `app/src/main/res/drawable/ic_item_legend_medal.png` | 500×500 | 491,182 B | app/src/main/java/com/zeekoltd/breakthethrones/ArenaDialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_store.xml |
| `app/src/main/res/drawable/ic_launcher.png` | 512×512 | 507,412 B | app/src/main/java/com/zeekoltd/breakthethrones/NotificationReceiver.kt |
| `app/src/main/res/drawable/ic_legion_attack_back.png` | 512×512 | 259,250 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/ic_legion_attack_go.png` | 512×512 | 250,143 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/ic_legion_enemy_attack.png` | 500×500 | 235,874 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/ic_legion_gather_back.png` | 500×500 | 186,170 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/ic_legion_gather_go.png` | 500×500 | 114,720 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/ic_menu_bag.png` | 512×512 | 330,041 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_store.xml؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_menu_heroes.png` | 500×500 | 380,514 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/activity_main.xml؛ app/src/main/res/layout/activity_arena.xml |
| `app/src/main/res/drawable/ic_menu_quests.png` | 500×500 | 431,038 B | app/src/main/res/layout/activity_main.xml؛ app/src/main/res/layout/activity_arena.xml؛ app/src/main/res/layout/item_quest.xml |
| `app/src/main/res/drawable/ic_menu_store.png` | 512×512 | 389,977 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_store.xml؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_pointer_hand.png` | 512×512 | 119,450 B | app/src/main/java/com/zeekoltd/breakthethrones/SpotlightView.kt |
| `app/src/main/res/drawable/ic_resource_gold.png` | 512×512 | 433,554 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaDialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/GameModels.kt |
| `app/src/main/res/drawable/ic_resource_iron.png` | 400×400 | 242,766 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaDialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/GameModels.kt |
| `app/src/main/res/drawable/ic_resource_wheat.png` | 400×400 | 187,829 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaDialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/GameModels.kt |
| `app/src/main/res/drawable/ic_settings_gear.png` | 400×400 | 195,886 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/RewardedAdsManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt |
| `app/src/main/res/drawable/ic_speedup_15m.png` | 500×500 | 330,215 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_speedup.xml؛ app/src/main/res/layout/dialog_bag.xml |
| `app/src/main/res/drawable/ic_speedup_1h.png` | 500×500 | 297,964 B | app/src/main/java/com/zeekoltd/breakthethrones/ArenaDialogManager.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_speedup.xml |
| `app/src/main/res/drawable/ic_speedup_2h.png` | 500×500 | 298,642 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_speedup.xml؛ app/src/main/res/layout/dialog_bag.xml |
| `app/src/main/res/drawable/ic_speedup_30m.png` | 500×500 | 333,341 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_speedup.xml؛ app/src/main/res/layout/dialog_bag.xml |
| `app/src/main/res/drawable/ic_speedup_5m.png` | 500×500 | 305,835 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_speedup.xml؛ app/src/main/res/layout/dialog_bag.xml |
| `app/src/main/res/drawable/ic_speedup_8h.png` | 500×500 | 330,085 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/dialog_speedup.xml؛ app/src/main/res/layout/dialog_bag.xml |
| `app/src/main/res/drawable/ic_ui_ad_video.png` | 500×500 | 355,657 B | app/src/main/res/layout/dialog_store.xml؛ app/src/main/res/layout/dialog_ad_confirm.xml؛ app/src/main/res/layout/dialog_summoning_tavern.xml |
| `app/src/main/res/drawable/ic_ui_arena.png` | 512×512 | 330,857 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaActivity.kt؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_ui_castle_rewards.png` | 512×512 | 384,799 B | app/src/main/java/com/zeekoltd/breakthethrones/ArenaActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_ui_formation.png` | 500×500 | 531,716 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt |
| `app/src/main/res/drawable/ic_ui_palace.png` | 512×512 | 424,206 B | app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_ui_tavern.png` | 500×500 | 407,383 B | app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_ui_weapons.png` | 500×500 | 453,408 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaActivity.kt؛ app/src/main/res/layout/item_weapon.xml |
| `app/src/main/res/drawable/ic_user_frame.png` | 500×500 | 202,073 B | app/src/main/java/com/zeekoltd/breakthethrones/PalaceActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/ArenaActivity.kt؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable/ic_vip_crown.png` | 500×500 | 179,500 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/MainActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/DialogManager.kt |
| `app/src/main/res/drawable/ic_weapon_dragon_spear.png` | 500×500 | 238,687 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt |
| `app/src/main/res/drawable/ic_weapon_flame_sword.png` | 500×500 | 257,757 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt |
| `app/src/main/res/drawable/ic_weapon_ice_axe.png` | 500×500 | 413,446 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt |
| `app/src/main/res/drawable/ic_weapon_titan_shield.png` | 500×500 | 488,874 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt |
| `app/src/main/res/drawable/img_avatar_assassin.png` | 512×512 | 475,628 B | app/src/main/java/com/zeekoltd/breakthethrones/MainActivity.kt؛ app/src/main/res/layout/dialog_avatar_selection.xml |
| `app/src/main/res/drawable/img_avatar_emperor.png` | 512×512 | 451,380 B | app/src/main/java/com/zeekoltd/breakthethrones/MainActivity.kt؛ app/src/main/res/layout/dialog_avatar_selection.xml |
| `app/src/main/res/drawable/img_avatar_king.png` | 512×512 | 470,775 B | app/src/main/java/com/zeekoltd/breakthethrones/MainActivity.kt؛ app/src/main/res/layout/dialog_avatar_selection.xml |
| `app/src/main/res/drawable/img_avatar_knight.png` | 512×512 | 403,429 B | app/src/main/java/com/zeekoltd/breakthethrones/MainActivity.kt؛ app/src/main/res/layout/dialog_avatar_selection.xml |
| `app/src/main/res/drawable/img_default_avatar.png` | 500×500 | 474,097 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/PalaceActivity.kt؛ app/src/main/java/com/zeekoltd/breakthethrones/GameModels.kt |
| `app/src/main/res/drawable/img_enemy_castle_1.png` | 600×600 | 520,925 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt |
| `app/src/main/res/drawable/img_enemy_castle_10.png` | 600×600 | 617,028 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_2.png` | 600×600 | 625,112 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_3.png` | 600×600 | 597,671 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_4.png` | 600×600 | 563,262 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_5.png` | 600×600 | 496,756 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_6.png` | 600×600 | 608,304 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_7.png` | 600×600 | 495,033 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_8.png` | 600×600 | 549,064 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_enemy_castle_9.png` | 600×600 | 544,761 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_grand_palace.png` | 1024×1024 | 1,253,958 B | app/src/main/res/layout/activity_palace.xml |
| `app/src/main/res/drawable/img_guide_character.png` | 500×500 | 299,879 B | app/src/main/java/com/zeekoltd/breakthethrones/SpotlightView.kt |
| `app/src/main/res/drawable/img_hero_1.png` | 500×500 | 332,493 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_2.png` | 500×500 | 277,072 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_3.png` | 500×500 | 362,156 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_4.png` | 500×500 | 399,068 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_5.png` | 500×500 | 420,933 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_6.png` | 500×500 | 447,927 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_7.png` | 500×500 | 397,678 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_8.png` | 500×500 | 356,580 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/layout/dialog_heroes.xml |
| `app/src/main/res/drawable/img_hero_splash.png` | 1080×1920 | 1,040,515 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/img_imperial_gate.png` | 1080×1920 | 3,382,932 B | app/src/main/res/layout/activity_main.xml؛ app/src/main/res/layout/activity_arena.xml؛ app/src/main/res/layout/activity_palace.xml |
| `app/src/main/res/drawable/img_marching_legion.png` | 512×512 | 273,765 B | app/src/main/res/layout/activity_arena.xml |
| `app/src/main/res/drawable/img_node_gold.png` | 600×600 | 496,415 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/img_node_iron.png` | 600×600 | 659,212 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/img_node_wheat.png` | 600×600 | 480,593 B | app/src/main/java/com/zeekoltd/breakthethrones/GameState.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/img_ruins.png` | 600×600 | 490,428 B | app/src/main/java/com/zeekoltd/breakthethrones/BattlefieldActivity.kt؛ app/src/main/res/raw/keep.xml |
| `app/src/main/res/drawable/img_splash_bg.png` | 1080×1920 | 2,077,994 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/drawable/zeeko30.png` | 720×1280 | 831,814 B | app/src/main/res/layout/activity_language.xml |
| `app/src/main/res/drawable-nodpi/city_castle_new.webp` | 436×332 | 53,126 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_cavalry_barracks.webp` | 510×315 | 58,888 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_farm.webp` | 445×305 | 51,496 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_forge.webp` | 469×323 | 55,160 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_gold_mine.webp` | 497×341 | 65,216 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_healing_house.webp` | 468×341 | 60,272 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_infantry_barracks.webp` | 509×338 | 56,352 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_iron_mine.webp` | 480×341 | 60,586 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt |
| `app/src/main/res/drawable-nodpi/city_palace.webp` | 494×341 | 67,158 B | app/src/main/java/com/zeekoltd/breakthethrones/PalaceActivity.kt |
| `app/src/main/res/drawable-nodpi/city_terrain_base.webp` | 948×1659 | 533,670 B | app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldSceneView.kt؛ app/src/main/res/layout/activity_main.xml |
| `app/src/main/res/drawable-nodpi/ic_sultan_adaptive_foreground.png` | 108×108 | 13,278 B | app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml |
| `app/src/main/res/drawable-nodpi/ic_sultan_monochrome.png` | 108×108 | 3,015 B | app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml |
| `app/src/main/res/drawable-nodpi/palace_fountain.webp` | 768×505 | 108,414 B | app/src/main/java/com/zeekoltd/breakthethrones/PalaceActivity.kt |
| `app/src/main/res/drawable-nodpi/store_icon_sultan_512.png` | 512×512 | 498,724 B | لم يظهر مرجع نصي مباشر؛ قد يكون مرجع موارد أو استخدامًا ديناميكيًا |
| `app/src/main/res/mipmap-hdpi/ic_launcher.png` | 72×72 | 11,597 B | app/src/main/java/com/zeekoltd/breakthethrones/NotificationReceiver.kt |
| `app/src/main/res/mipmap-mdpi/ic_launcher.png` | 48×48 | 5,399 B | app/src/main/java/com/zeekoltd/breakthethrones/NotificationReceiver.kt |
| `app/src/main/res/mipmap-xhdpi/ic_launcher.png` | 96×96 | 19,914 B | app/src/main/java/com/zeekoltd/breakthethrones/NotificationReceiver.kt |
| `app/src/main/res/mipmap-xxhdpi/ic_launcher.png` | 144×144 | 42,981 B | app/src/main/java/com/zeekoltd/breakthethrones/NotificationReceiver.kt |
| `app/src/main/res/mipmap-xxxhdpi/ic_launcher.png` | 192×192 | 74,360 B | app/src/main/java/com/zeekoltd/breakthethrones/NotificationReceiver.kt |

## أطالس المشهد داخل APK (6 ملفًا)

| الأصل | الأبعاد | الحجم |
|---|---:|---:|
| `app/src/main/assets/scene/farm/farmer_frames.webp` | 2172×724 | 322,878 B |
| `app/src/main/assets/scene/flags/royal_banner_frames.webp` | 2172×400 | 23,574 B |
| `app/src/main/assets/scene/guards/guard_patrol_frames.webp` | 2172×724 | 311,658 B |
| `app/src/main/assets/scene/healer/healer_frames.webp` | 2172×724 | 310,098 B |
| `app/src/main/assets/scene/miner/miner_frames.webp` | 2172×724 | 392,566 B |
| `app/src/main/assets/scene/worker/smith_frames.webp` | 2172×724 | 413,346 B |

## أصول المرحلة الرابعة الجديدة

الصور المصدرية الكبيرة محفوظة في `art/source/phase4/` ولا تدخل موارد APK. أصول التشغيل الجديدة الستة (خمسة أطالس WebP ونافورة WebP) مجموعها **1,469,188 بايت**. مصادر PNG الستة مجموعها **9,623,339 بايت**. تتضمن الأطالس عامل المزرعة، حارسًا، منقّبًا، معالجًا، وقماش راية، إضافة إلى خامة نافورة؛ أما العامل في الحدادة فموروث من المرحلة الثالثة. الأصول مرسومة محليًا وفق الزمن ولا ترسل Firebase.

## حدود الجرد الفني

الأبعاد والحجوم مقاسة من الملفات. توصيف الوظيفة مستدل من اسم الملف ومراجع النصوص، ونقاط ارتكاز أصول المدينة موثقة في `WorldScene.kt`؛ لم تُراجع بصريًا جميع الصور على جهاز، ولم يُنجز بديل لكل أصل قديم. لم تُدرج أصول المصدر عالية الدقة في موارد Android. لا تدّعي هذه القائمة أن الـ95 صورة الأصلية أعيد تصميمها.

## تحديث الراية والأطالس

- الراية: `app/src/main/assets/scene/flags/royal_banner_frames.webp` — 1828×291، أربع خلايا 457×291، 420,984 بايت، مصدرها `art/source/phase4/royal_banner_animation_strip_v2.png`؛ نقطة ارتكازها قاعدة العمود الثابتة في `WorldSceneView.drawFlutteringFlag`.
- `tools/prepare_banner_atlas.py` يعيد تجهيز الراية ويفحص تطابق المصدر؛ `tools/validate_sprite_atlases.py` يفحص 6 أطالس × 4 إطارات. الفحص الآلي PASS. لم تُختبر الحركة على جهاز.
- بقية جرد الصور والخلفيات كما في الجدول السابق؛ القصر/الساحة والعناصر والواجهات القديمة لم تُستبدل كلها.
