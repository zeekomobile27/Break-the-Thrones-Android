#!/usr/bin/env python3
"""Apply generated Phase 1 art to stable Android drawable resource IDs."""
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "art/source/phase1/generated"
DRAWABLE = ROOT / "app/src/main/res/drawable"
NODPI = ROOT / "app/src/main/res/drawable-nodpi"
MIPMAPS = ROOT / "app/src/main/res"

def sheet_cells(filename, cols, rows):
    image = Image.open(SRC / filename).convert("RGBA")
    result = []
    for i in range(cols * rows):
        x, y = i % cols, i // cols
        bounds = (round(x * image.width / cols), round(y * image.height / rows),
                  round((x + 1) * image.width / cols), round((y + 1) * image.height / rows))
        cell = image.crop(bounds)
        alpha = cell.getchannel("A").point(lambda a: 0 if a < 20 else a)
        cell.putalpha(alpha)
        bounds = alpha.getbbox()
        if bounds:
            cell = cell.crop(bounds)
            alpha = cell.getchannel("A")
            rgb = Image.composite(cell.convert("RGB"), Image.new("RGB", cell.size), alpha)
            cell = rgb.convert("RGBA")
            cell.putalpha(alpha)
        result.append(cell)
    return result

def png_to_target(image, target, fit="contain", background=(0, 0, 0, 0)):
    target = Path(target)
    webp_target = target.with_suffix(".webp")
    original = None
    for candidate in (target, webp_target):
        if candidate.exists():
            try:
                original = Image.open(candidate)
                original.load()
                break
            except Exception:
                continue
    size = original.size if original else image.size
    canvas = Image.new("RGBA", size, background)
    if fit == "cover":
        placed = ImageOps.fit(image.convert("RGBA"), size, method=Image.Resampling.LANCZOS)
        canvas = placed
    else:
        placed = ImageOps.contain(image.convert("RGBA"), size, method=Image.Resampling.LANCZOS)
        canvas.alpha_composite(placed, ((size[0] - placed.width) // 2, (size[1] - placed.height) // 2))
    canvas.save(webp_target, "WEBP", quality=91, method=4, lossless=False)
    target.unlink(missing_ok=True)

def named_png(image, name):
    png_to_target(image, DRAWABLE / f"{name}.png")

# Resource/item/action icons retain their original resource IDs and touch behavior.
icons = sheet_cells("ui_icons_atlas.png", 4, 4)
icon_names = ["gold", "iron", "wheat", "wood", "research", "infantry", "cavalry", "healing",
              "blacksmith", "storage", "crown", "gate", "quest", "settings", "arena", "cart"]
icon = dict(zip(icon_names, icons))
icon_bindings = {
    "ic_resource_gold":"gold", "ic_resource_iron":"iron", "ic_resource_wheat":"wheat",
    "ic_settings_gear":"settings", "ic_menu_bag":"storage", "ic_menu_quests":"quest",
    "ic_menu_store":"cart", "ic_menu_heroes":"cavalry", "ic_ui_arena":"arena",
    "ic_ui_castle_rewards":"gate", "ic_ui_formation":"infantry", "ic_ui_palace":"crown",
    "ic_ui_weapons":"blacksmith", "ic_ui_tavern":"healing", "ic_arena_rewards":"storage",
    "ic_arena_leaderboard":"research", "ic_floating_event":"crown", "ic_hospital_wounded":"healing",
    "ic_item_legend_medal":"gold", "ic_vip_crown":"crown", "ic_build_castle":"gate",
    "ic_pointer_hand":"quest", "ic_ui_ad_video":"quest", "ic_battle_map":"research",
    "ic_legion_attack_back":"arena", "ic_legion_attack_go":"infantry", "ic_legion_enemy_attack":"arena",
    "ic_legion_gather_back":"cart", "ic_legion_gather_go":"cavalry",
    "ic_speedup_5m":"research", "ic_speedup_15m":"research", "ic_speedup_30m":"research",
    "ic_speedup_1h":"research", "ic_speedup_2h":"research", "ic_speedup_8h":"research",
    "ic_weapon_dragon_spear":"infantry", "ic_weapon_flame_sword":"blacksmith",
    "ic_weapon_ice_axe":"blacksmith", "ic_weapon_titan_shield":"cavalry",
}
for target, key in icon_bindings.items():
    named_png(icon[key], target)

# Replace hero and profile art while retaining all hero IDs and game data.
heroes = sheet_cells("hero_portraits_atlas.png", 4, 2)
for i, portrait in enumerate(heroes, start=1):
    named_png(portrait, f"img_hero_{i}")
for target, idx in {"img_default_avatar":0, "img_avatar_emperor":0, "img_avatar_assassin":1,
                    "img_avatar_king":7, "img_avatar_knight":2, "img_hero_splash":0,
                    "img_guide_character":1}.items():
    named_png(heroes[idx], target)

# Enemy castles become ten separate generated silhouettes, still keyed by the saved node names.
castles = sheet_cells("enemy_castles_atlas.png", 5, 2)
for i, castle in enumerate(castles, start=1):
    named_png(castle, f"img_enemy_castle_{i}")

# Specific world props use semantically matched art from the building and icon atlases.
for target, source in {
    "img_grand_palace": NODPI / "city_palace.webp",
    "img_imperial_gate": NODPI / "city_gatehouse.webp",
    "img_node_gold": NODPI / "phase1_icon_gold.webp",
    "img_node_iron": NODPI / "phase1_icon_iron.webp",
    "img_node_wheat": NODPI / "phase1_icon_wheat.webp",
    "img_ruins": NODPI / "city_watchtower.webp",
    "ic_castle_default": NODPI / "city_castle_new.webp",
    "ic_castle_pyramid": NODPI / "city_pyramid_castle_new.webp",
    "ic_castle_peacock": NODPI / "city_peacock_castle_new.webp",
    "ic_castle_diamond": NODPI / "city_diamond_castle_new.webp",
    "img_marching_legion": SRC / "marching_soldiers_source.png",
}.items():
    image = Image.open(source).convert("RGBA")
    png_to_target(image, DRAWABLE / f"{target}.png")

# Battle, arena, city-selection and palace scene plates use the same generated materials.
def scene_png(source_name, target_name, size=None):
    image = Image.open(SRC / source_name).convert("RGB")
    target = DRAWABLE / f"{target_name}.png"
    webp_target = target.with_suffix(".webp")
    dimension_source = target if target.exists() else webp_target
    if size is None and dimension_source.exists():
        try:
            size = Image.open(dimension_source).size
        except Exception:
            size = None
    if size:
        image = ImageOps.fit(image, size, method=Image.Resampling.LANCZOS)
    image.save(webp_target, "WEBP", quality=91, method=4)
    target.unlink(missing_ok=True)

scene_png("world_map_source.png", "bg_mobs_city_isometric")
scene_png("battlefield_source.png", "bg_battlefield_1")
scene_png("battlefield_2_source.png", "bg_battlefield_2")
scene_png("battlefield_3_source.png", "bg_battlefield_3")
scene_png("battlefield_source.png", "bg_arena_battlefield")
scene_png("palace_ground_source.png", "bg_palace_ground")
scene_png("city_terrain_source.png", "img_splash_bg")

# Preview plates for the three unlockable city skins: preview only; live play still renders each building separately.
def city_preview(skin):
    base = Image.open(NODPI / "city_terrain_base.webp").convert("RGBA").resize((900, 1600), Image.Resampling.LANCZOS)
    names = ["castle_new", "farm", "iron_mine", "gold_mine", "infantry_barracks", "cavalry_barracks", "healing_house"]
    ids = ["CASTLE", "FARM_1", "MINE_1", "GOLD_1", "BARRACKS_1", "BARRACKS_2", "HOSPITAL"]
    slots = {
        "CASTLE":(.50,.88,.56,.26), "FARM_1":(.20,.16,.30,.18), "MINE_1":(.056,.561,.28,.18),
        "GOLD_1":(.077,.805,.28,.18), "BARRACKS_1":(.894,.16,.30,.18),
        "BARRACKS_2":(.917,.805,.28,.18), "HOSPITAL":(.917,.561,.28,.18)
    }
    draws=[]
    for ident,name in zip(ids,names):
        bx,by,bw,bh=slots[ident]
        center_x=bx+(0.5-bx)*bw
        center_y=by+(0.5-by)*bh
        w,h=900*bw,1600*bh
        art=Image.open(NODPI/f"city_{skin}_{name}.webp").convert("RGBA")
        aspect=art.width/art.height
        out_w,out_h=(w,h) if w/h<aspect else (h*aspect,h)
        art=ImageOps.contain(art,(round(out_w),round(out_h)),Image.Resampling.LANCZOS)
        x=round(center_x*900-art.width/2); y=round(center_y*1600+1600*bh/2-art.height)
        draws.append((center_y+bh/2,art,(x,y)))
    for _,art,xy in sorted(draws, key=lambda item: item[0]): base.alpha_composite(art,xy)
    preview_png = DRAWABLE/f"bg_city_{skin}.png"
    base.convert("RGB").save(DRAWABLE/f"bg_city_{skin}.webp","WEBP",quality=91,method=4)
    preview_png.unlink(missing_ok=True)

for style in ("pyramid","peacock","diamond"):
    city_preview(style)

# Replace legacy splash and launcher imagery with a generated fortress-and-crown mark.
icon_src = Image.open(SRC / "app_icon_source.png").convert("RGB")
icon_square = ImageOps.fit(icon_src, (1024, 1024), method=Image.Resampling.LANCZOS)
icon_square.save(ROOT / "app/src/main/res/drawable-nodpi/store_icon_sultan_512.png", "PNG", optimize=True)
icon_square.resize((512,512),Image.Resampling.LANCZOS).save(DRAWABLE/"ic_launcher.png","PNG",optimize=True)
for density, size in (("mipmap-mdpi",48),("mipmap-hdpi",72),("mipmap-xhdpi",96),("mipmap-xxhdpi",144),("mipmap-xxxhdpi",192)):
    (MIPMAPS/density).mkdir(parents=True,exist_ok=True)
    icon_square.resize((size,size),Image.Resampling.LANCZOS).save(MIPMAPS/density/"ic_launcher.png","PNG",optimize=True)

# Monochrome/adaptive foreground uses a clean white mask of the original fortress silhouette.
castle = Image.open(NODPI / "city_castle_new.webp").convert("RGBA")
alpha = castle.getchannel("A")
foreground = Image.new("RGBA", (432,432), (0,0,0,0))
castle = ImageOps.contain(castle,(400,330),Image.Resampling.LANCZOS)
mask = castle.getchannel("A")
white = Image.new("RGBA",castle.size,(255,255,255,255)); white.putalpha(mask)
foreground.alpha_composite(white,((432-castle.width)//2,80))
foreground.save(NODPI/"ic_sultan_adaptive_foreground.png","PNG",optimize=True)
mono = Image.new("RGBA",(432,432),(0,0,0,0)); mono.alpha_composite(white,((432-castle.width)//2,80))
mono.save(NODPI/"ic_sultan_monochrome.png","PNG",optimize=True)
