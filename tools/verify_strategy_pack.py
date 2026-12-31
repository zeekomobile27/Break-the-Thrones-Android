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
    "daily_life_contract.gd",
    "daily_life_panel.gd",
    "starter_pack_panel.gd",
    "story_panel.gd",
    "story_text.gd",
    "weekly_intro_stage.gd",
    "hero_panel.gd",
    "hero_model_preview.gd",
    "hero_preview_loader.gd",
    "hero_showroom.gd",
    "hero_showroom_skin.gd",
    "hero-window.svg",
    "hall-stone.jpg",
    "hall-inlay.jpg",
    "road_companion_idle.glb",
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
    "referenceestatecourt.glb",
    "referenceestatekeep1.glb",
    "referenceestatekeep2.glb",
    "referenceestatekeep5.glb",
    "referenceprivatekeep1.glb",
    "referenceprivatekeep2.glb",
    "referenceprivatekeep5.glb",
    "private_court.gd",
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
