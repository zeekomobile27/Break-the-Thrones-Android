#!/usr/bin/env python3
"""Crop generated Phase 1 sprite sheets and export optimized Android assets."""
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "art/source/phase1/generated"
RES = ROOT / "app/src/main/res/drawable-nodpi"
ASSETS = ROOT / "app/src/main/assets/scene"
UNIT_ASSETS = ASSETS / "units"
UNIT_ASSETS.mkdir(parents=True, exist_ok=True)

def clean_transparency(image):
    image = image.convert("RGBA")
    alpha = image.getchannel("A").point(lambda a: 0 if a < 20 else a)
    rgb = Image.composite(image.convert("RGB"), Image.new("RGB", image.size), alpha)
    result = rgb.convert("RGBA")
    result.putalpha(alpha)
    return result

def crop_sheet(filename, cols, rows, names, folder=RES, quality=91):
    folder.mkdir(parents=True, exist_ok=True)
    image = Image.open(SRC / filename).convert("RGBA")
    for i, name in enumerate(names):
        col, row = i % cols, i // cols
        bounds = (round(col * image.width / cols), round(row * image.height / rows),
                  round((col + 1) * image.width / cols), round((row + 1) * image.height / rows))
        cell = image.crop(bounds)
        alpha = cell.getchannel("A")
        # Generator transparency fringe is often alpha 1..4; clear it to avoid colored halos.
        cell = clean_transparency(cell)
        alpha = cell.getchannel("A")
        bbox = alpha.getbbox()
        if bbox:
            cell = cell.crop(bbox)
        # Do not preserve generator RGB noise beneath transparent pixels; it bleeds
        # into adjacent pixels under bilinear texture filtering on Android.
        alpha = cell.getchannel("A")
        rgb = Image.composite(cell.convert("RGB"), Image.new("RGB", cell.size), alpha)
        cell = rgb.convert("RGBA")
        cell.putalpha(alpha)
        cell.save(folder / f"{name}.webp", "WEBP", quality=quality, method=4)

BUILDINGS = [
    "city_castle_new", "city_palace", "city_gatehouse", "city_watchtower",
    "city_infantry_barracks", "city_cavalry_barracks", "city_healing_house", "city_library",
    "city_farm", "city_iron_mine", "city_gold_mine", "city_forge",
]
BUILDING_IDS = ["castle_new", "palace", "gatehouse", "watchtower", "infantry_barracks", "cavalry_barracks", "healing_house", "library", "farm", "iron_mine", "gold_mine", "forge"]
UI_ICONS = [
    "phase1_icon_gold", "phase1_icon_iron", "phase1_icon_wheat", "phase1_icon_wood",
    "phase1_icon_research", "phase1_icon_infantry", "phase1_icon_cavalry", "phase1_icon_healing",
    "phase1_icon_blacksmith", "phase1_icon_storage", "phase1_icon_crown", "phase1_icon_gate",
    "phase1_icon_quest", "phase1_icon_settings", "phase1_icon_arena", "phase1_icon_cart",
]
HEROES = [f"phase1_hero_{i}" for i in range(1, 9)]

crop_sheet("buildings_atlas.png", 4, 3, BUILDINGS)
for skin in ("pyramid", "peacock", "diamond"):
    crop_sheet(f"buildings_{skin}_atlas.png", 4, 3, [f"city_{skin}_{name}" for name in BUILDING_IDS])
guard = clean_transparency(Image.open(SRC / "guard_animation_atlas.png"))
# Normalize every pose into an identical cell and foot baseline so animation cannot
# make the soldier jump or change apparent scale between frames.
frame_w, frame_h = guard.width // 4, guard.height // 4
cell_w, cell_h = 256, 300
normalized = Image.new("RGBA", (cell_w * 4, cell_h * 4), (0, 0, 0, 0))
for row in range(4):
    for col in range(4):
        frame = guard.crop((col * frame_w, row * frame_h, (col + 1) * frame_w, (row + 1) * frame_h))
        bbox = frame.getchannel("A").getbbox()
        if not bbox:
            continue
        frame = clean_transparency(frame.crop(bbox))
        frame = ImageOps.contain(frame, (cell_w - 20, cell_h - 24), Image.Resampling.LANCZOS)
        cell = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
        cell.alpha_composite(frame, ((cell_w - frame.width) // 2, cell_h - frame.height - 8))
        normalized.alpha_composite(cell, (col * cell_w, row * cell_h))
normalized.save(UNIT_ASSETS / "guard_directions_atlas.webp", "WEBP", quality=91, method=4)

# Replace inherited worker clips with the new matching generated atlas. Each row
# is a distinct profession; columns are stable, authored work-cycle poses.
worker_source = clean_transparency(Image.open(SRC / "workers_animation_atlas.png"))
worker_w, worker_h = worker_source.width // 4, worker_source.height // 4
worker_targets = [
    ASSETS / "farm/farmer_frames.webp",
    ASSETS / "worker/smith_frames.webp",
    ASSETS / "miner/miner_frames.webp",
    ASSETS / "healer/healer_frames.webp",
]
for row, target in enumerate(worker_targets):
    frames = Image.new("RGBA", (worker_w * 4, 300), (0, 0, 0, 0))
    for col in range(4):
        frame = worker_source.crop((col * worker_w, row * worker_h,
                                    (col + 1) * worker_w, (row + 1) * worker_h))
        frame = clean_transparency(frame)
        bbox = frame.getchannel("A").getbbox()
        if not bbox:
            continue
        frame = frame.crop(bbox)
        frame = ImageOps.contain(frame, (worker_w - 18, 270), Image.Resampling.LANCZOS)
        cell = Image.new("RGBA", (worker_w, 300), (0, 0, 0, 0))
        cell.alpha_composite(frame, ((worker_w - frame.width) // 2, 290 - frame.height))
        frames.alpha_composite(cell, (col * worker_w, 0))
    target.parent.mkdir(parents=True, exist_ok=True)
    frames.save(target, "WEBP", quality=91, method=4)

# A cloth-only atlas lets the renderer keep the pole fixed while the banner moves.
banner_source = clean_transparency(Image.open(SRC / "royal_banner_source.png"))
banner_w = banner_source.width // 4
banner_frames = Image.new("RGBA", (banner_w * 4, 340), (0, 0, 0, 0))
for col in range(4):
    frame = clean_transparency(banner_source.crop((col * banner_w, 0, (col + 1) * banner_w, banner_source.height)))
    bbox = frame.getchannel("A").getbbox()
    if not bbox:
        continue
    frame = ImageOps.contain(frame.crop(bbox), (banner_w - 12, 320), Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (banner_w, 340), (0, 0, 0, 0))
    cell.alpha_composite(frame, (6, 10))
    banner_frames.alpha_composite(cell, (col * banner_w, 0))
flag_target = ASSETS / "flags/royal_banner_frames.webp"
flag_target.parent.mkdir(parents=True, exist_ok=True)
banner_frames.save(flag_target, "WEBP", quality=92, method=4)

fountain = clean_transparency(Image.open(SRC / "palace_fountain_source.png"))
fountain_bounds = fountain.getchannel("A").getbbox()
if fountain_bounds:
    fountain = fountain.crop(fountain_bounds)
fountain.save(RES / "palace_fountain.webp", "WEBP", quality=92, method=4)

# Convert independent opaque scene plates to WebP without alpha and fit the authored 9:16 city board.
def fit_scene(filename, output, size, mode="cover", quality=88):
    image = Image.open(SRC / filename).convert("RGB")
    if mode == "cover":
        image = ImageOps.fit(image, size, method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))
    else:
        image.thumbnail(size, Image.Resampling.LANCZOS)
    image.save(output, "WEBP", quality=quality, method=4)

fit_scene("city_terrain_source.png", RES / "city_terrain_base.webp", (900, 1600))
fit_scene("world_map_source.png", RES / "world_map_terrain.webp", (1200, 1800))
fit_scene("battlefield_source.png", RES / "battlefield_terrain.webp", (1200, 675))
fit_scene("palace_ground_source.png", RES / "palace_courtyard.webp", (900, 1600))
fit_scene("battlefield_2_source.png", RES / "battlefield_terrain_2.webp", (1200, 675))
fit_scene("battlefield_3_source.png", RES / "battlefield_terrain_3.webp", (1200, 675))
