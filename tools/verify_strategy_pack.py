"""Verify Android exports contain the strategic app and no review harness.
This is a resource-presence check, not a signature or runtime test. Never print
runtime config or extract credentials.
"""
import pathlib
import sys
import zipfile

# Declare resources once as text; only the PCK presence predicate encodes them.
# Both direct Android assets and a single Godot PCK must contain these modules.
COMMON_REQUIRED = (
    "mobile_render_cache.gd",
    "mobile_render_cache.res",
    "trial_palace_0.res",
    "trial_palace_1.res",
    "trial_palace_2.res",
    "trial_palace_3.res",
    "trial_house_0.res",
    "trial_house_1.res",
    "trial_house_2.res",
    "trial_house_3.res",

    "local_exit_diagnostics.gd",
    "practice_march.gd",
    "practice_model_loader.gd",
    "hero_portrait_loader.gd",
    "ui/branding/kingdom_banners_icon.png",
    "ui/branding/kingdom_banners_login_background.jpg",
    "economy_feedback.gd",
    "economy_intent_queue.gd",
    "ui/branding/kingdom_banners_adaptive_foreground_864.png",
    "ui/branding/kingdom_banners_adaptive_background_864.png",
    "ui/branding/kingdom_banners_native_splash_864.png",
    "ui/branding/kingdom_banners_icon_background.png",
    "legacy_splash.gd",
    "profile_panel.gd",
    "profile_portraits.gd",
    "onboarding_cinematic.tscn",
    "onboarding_cinematic.gd",
    "ui/legacy_splash/img_splash_bg.png",
    "ui/legacy_splash/img_hero_splash.webp",
    "assets/cinematic/01_palace.jpg",
    "assets/cinematic/02_ring.jpg",
    "assets/cinematic/03_storm.jpg",
    "assets/cinematic/04_captives.jpg",
    "assets/cinematic/05_heir.jpg",
    "assets/cinematic/audio/01_palace.ogg",
    "assets/cinematic/audio/02_ring.ogg",
    "assets/cinematic/audio/03_storm.ogg",
    "assets/cinematic/audio/04_captives.ogg",
    "assets/cinematic/audio/05_heir.ogg",
    "castle_appearance.gd",
    "reference_resident.glb",
    "estate_horse.glb",
    "estate_horse.gd",
    "context_arc.gd",
    "outdoor_royal_hud.gd",
    "production_panel.gd",
    "production_coordinator.gd",
    "market_contract.gd",
    "distant_plot_batches.gd",
    "occupied_plot_renderer.gd",
    "daily_life_contract.gd",
    "daily_life_panel.gd",
    "starter_pack_panel.gd",
    "story_panel.gd",
    "story_text.gd",
    "weekly_intro_stage.gd",
    "hero_panel.gd",
    "hero_living_portrait.gd",
    "hero_living_portrait.gdshader",
    "hero_trial_actor.gd",
    "hero_trial_flame_blade.gd",
    "palace_practice.gd",
    "house_practice.gd",
    "house_practice_route.gd",
    "house_practice_fire.gd",
    "practice_building_damage.gd",
    "practice_wall_cracks.gdshader",
    "palace_practice_road_mask.png",
    "palace_practice_routes.json",
    "palace_practice_staging.json",
    "ui/showroom/living/road-companion.png",
    "ui/showroom/living/royal-warrior.png",
    "ui/showroom/living/wolf-knight.png",
    "ui/showroom/living/sun-knight.png",
    "ui/showroom/living/road-companion-motion.png",
    "ui/showroom/living/royal-warrior-motion.png",
    "ui/showroom/living/wolf-knight-motion.png",
    "ui/showroom/living/sun-knight-motion.png",
    "hero_showroom.gd",
    "hero_showroom_skin.gd",
    # Exact reference-derived showroom art actually referenced by the
    # approved production HeroShowroom/Skin scripts. The previous three
    # decorative assets were superseded and are not in the export closure.
    "roster-road-companion.png",
    "roster-royal-warrior.png",
    "roster-wolf-knight.png",
    "roster-sun-knight.png",
    "hero-window-reference.png",
    "hero-stage-frame-reference.png",
    "hero-control-reference.png",
    "hero-control-hover-reference.png",
    "hero-control-pressed-reference.png",
    "hero-control-disabled-reference.png",
    "hero-control-selected-reference.png",
    "hero-level-badge.svg",
    "hero-arrow-left.svg",
    "hero-arrow-right.svg",
    "reference-hall-atlas.jpg",
    "reference-hall-distant.jpg",
    "road_companion_idle.glb",
    "female_warrior.glb",
    "wolf_warrior.glb",
    "white_knight.glb",
    "lion_base.glb",
    "lion_palace.glb",
    "overnight_assets.gd",
    "cosmetic_lightning.gd",
    "lion_decoration.gd",
    "lion_storm.gd",
    "lion_preview_panel.gd",
    "b10dabea976d68baa976a0d4e8dac58789df8d26a1b50697f320106f1b00a229.jpg",
    "77c2a9b549a6a408659f8197be91945aeb0abc33e697f1dd2ce24ee8dc7c2bc0.jpg",
    "a3e9f373d22aebc449af73f6a18c9817e2146f17e567a083609ba8fbb62a72f5.jpg",
    "market_story_stage.gd",
    "layan_story.glb",
    "royal_window.gd",
    "store_panel.gd",
    "card-frame.svg",
    "hero-stage.svg",
    "referencehome1.glb",
    "reference_tree.glb",
    "reference_tree_far.glb",
    "reference_tree_overview.glb",
    "referencecastlewalls.glb",
    "referencemountedcastlewalls.glb",
    "public_valley_road_mask.png",
    "assets/sky/overcast-afternoon.jpg",
    "terrain_noise_lattice.png",
    "referenceestatecourt.glb",
    "referenceestatekeep1.glb",
    "referenceestatekeep2.glb",
    "referenceestatekeep5.glb",
    "referenceprivatekeep1.glb",
    "referenceprivatekeep2.glb",
    "referenceprivatekeep5.glb",
    "private_court.gd",
    "private_resident_batches.gd",
    "fixed_castle.gd",
    "wood-gold.svg",
    "castle-icons.svg",
    "icons/profile.png",
    "icons/castle.png",
    "icons/missions.png",
    "referencepalace.glb",
    "royal_water.gd",
    "village_bird.gd",
    "referenceterrain.glb",
    "village_session.gd",
    "resident_request_contract.gd",
    "resident_request_panel.gd",
)
PCK_REQUIRED = COMMON_REQUIRED + (
    "boot.tscn",
    "boot.gd",
    "live_village.tscn",
    "live_entry.gd",
)
DIRECT_REQUIRED = COMMON_REQUIRED + (
    "scenes/strategy/boot.tscn",
    "scripts/strategy/boot.gd",
    "lotv-auth-seal.png",
    "scripts/strategy/live_entry.gd",
    "scripts/strategy/village.gd",
    "secure_session.gd",
)
FORBIDDEN = (
    "overcast_afternoon_smoke.gd",
    "private_pan_stress_276.gd",
    "daylight.hdr",
    "occupied_village_stress.gd",
    "market_live_smoke.gd",
    "daily_life_smoke.gd",
    "resident_request_smoke.gd",
    "weekly_intro_scene_review.gd",
    "repeated_mesh_index_review.gd",
    "strategy_preview.gd",
    "historical_traveler.glb",
    "layan_review.glb",
    "mounted_companion_idle_review.glb",
    "road_companion_review.glb",
    "market_story_stage_smoke.gd",
    "hero_model_preview_smoke.gd",
    "royal_window_skin_smoke.gd",
    "royal_archive_layout_smoke.gd",
    "royal_remaining_layout_smoke.gd",
    "owner_hero_preview_smoke.gd",
    "hero_showroom_smoke.gd",
    "hero_showroom_owner_smoke.gd",
    "overnight_cosmetics_smoke.gd",
    "overnight_missing_asset_review.gd",
    "performance_269_smoke.gd",
    "hero_trial_motion_smoke.gd",
    "palace_practice_smoke.gd",
    "private-valley.jpg",
    "workers.png",
) + tuple(
    f"referencecastle{i}.glb" for i in range(1, 6)
) + tuple(
    f"reference{view}keep{i}.glb"
    for view in ("private", "estate") for i in (3, 4)
)


def check(required, forbidden, present):
    for key in required:
        # Compiled GDScript exports can use .gdc or .gd.remap; match stems.
        if not (present(key) or (key.endswith(".gd") and present(key[:-3] + ".gdc"))):
            raise RuntimeError("Missing strategic resource: " + key)
    for key in forbidden:
        if present(key) or (key.endswith(".gd") and present(key[:-3] + ".gdc")):
            raise RuntimeError("Forbidden preview resource: " + key)


def verify_package(package):
    with zipfile.ZipFile(package) as z:
        entries = set(z.namelist())

        def present(needle):
            return any(needle in name for name in entries)

        if present("strategy/live_village.tscn") or present("live_village.tscn-"):
            check(DIRECT_REQUIRED, FORBIDDEN, present)
            if any("/tests/" in "/" + name for name in entries):
                raise RuntimeError("Forbidden review test directory")
        else:
            # Some templates export a single project PCK. Check marker strings
            # without printing or extracting any resource content.
            candidates = sorted(n for n in entries if n.startswith("assets/") and n.endswith(".pck"))
            if not candidates:
                raise RuntimeError("Strategic entry scene absent from Android package")
            pck = z.read(candidates[0])

            def packed(needle):
                return needle.encode("utf-8") in pck

            check(PCK_REQUIRED, FORBIDDEN, packed)
            if packed("tests/"):
                raise RuntimeError("Forbidden review test directory")


def main():
    package = pathlib.Path(sys.argv[1])
    verify_package(package)
    print("PASS package contains live strategy entry and resident assets; no visual-review harness or old avatar asset.")
    print(f"Package file bytes: {package.stat().st_size:,}")


if __name__ == "__main__":
    main()
