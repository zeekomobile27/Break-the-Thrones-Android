"""Render a consistent 3D castle progression atlas for Phase 1.

Run from the repo root with:
  blender -b -noaudio --python tools/build_phase1_castles.py

The same orthographic camera renders all 16 transparent sprites and the source
calibration board. Each output keeps one world scale and a ground-contact base.
"""
from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "art/source/phase1/blender"
MASTER = ART / "phase1_castle_studio.blend"
RENDER = ART / "castle_camera_contact_sheet.png"
PNG_DIR = ROOT / "art/source/phase1/generated/castle_progression"
WEBP_DIR = PNG_DIR / "preview_webp"
ART.mkdir(parents=True, exist_ok=True)
PNG_DIR.mkdir(parents=True, exist_ok=True)
WEBP_DIR.mkdir(parents=True, exist_ok=True)

ELEVATION_DEG = 60.0             # from the horizontal ground plane
AZIMUTH_DEG = 45.0               # clockwise from north (+Y)
ASSET_ORTHO_SCALE = 16.0         # identical for all 16 game sprites
ASSET_CAMERA_TARGET_Z = 4.15
ASSET_SIZE = 512
STYLES = ("base", "pyramid", "peacock", "diamond")
TIERS = (1, 2, 3, 4)             # game levels 1–4, 5–9, 10–14, 15+
STONE = ("base", "pyramid", "peacock", "diamond")


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for item in list(datablocks):
            if item.users == 0:
                datablocks.remove(item)


def material(name: str, color: tuple[float, float, float], roughness: float = .72, metallic: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if name in ("warm cut sandstone", "pale limestone", "deep sandstone seams", "fired brick", "pale faceted stone", "dark oak"):
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 18.0 if name != "dark oak" else 7.0
        noise.inputs["Detail"].default_value = 3.0
        noise.inputs["Roughness"].default_value = .78
        ramp = nodes.new("ShaderNodeValToRGB")
        base = Vector(color)
        ramp.color_ramp.elements[0].position = .22
        ramp.color_ramp.elements[0].color = (*(base*.76), 1.0)
        ramp.color_ramp.elements[1].position = .78
        ramp.color_ramp.elements[1].color = (*(base*1.15), 1.0)
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .19
        bump.inputs["Distance"].default_value = .075
        links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def create_materials() -> dict[str, bpy.types.Material]:
    return {
        "sand": material("warm cut sandstone", (.61, .43, .27)),
        "limestone": material("pale limestone", (.76, .64, .45)),
        "shadow_stone": material("deep sandstone seams", (.38, .27, .16)),
        "brick": material("fired brick", (.43, .17, .095)),
        "wood": material("dark oak", (.17, .085, .035)),
        "door": material("aged gate wood", (.105, .055, .026)),
        "gold": material("aged brass", (.58, .34, .075), .34, .58),
        "teal": material("glazed turquoise", (.025, .25, .23), .29, .2),
        "peacock_blue": material("deep peacock enamel", (.025, .12, .22), .3, .2),
        "lapis": material("lapis roof tile", (.055, .13, .34), .31, .14),
        "silver": material("pale faceted stone", (.62, .68, .70), .39, .12),
        "crystal": material("blue crystal", (.09, .25, .47), .24, .28),
        "flag": material("royal claret cloth", (.32, .025, .055), .85),
        "ground": material("studio neutral warm ground", (.46, .42, .34), .95),
    }


MATS: dict[str, bpy.types.Material] = {}


def set_origin(x: float, y: float) -> None:
    global OX, OY
    OX, OY = x, y


OX = OY = 0.0


def add_box(name: str, x: float, y: float, z: float, dx: float, dy: float, dz: float,
            mat: str, bevel: float = .06) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1, location=(OX+x, OY+y, z+dz/2))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (dx, dy, dz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(MATS[mat])
    if bevel:
        mod = obj.modifiers.new("worn stone arris", "BEVEL")
        mod.width = min(bevel, dx*.12, dy*.12, dz*.12)
        mod.segments = 2
        mod.profile = .5
        obj.modifiers.new("weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def add_cylinder(name: str, x: float, y: float, z: float, radius: float, depth: float,
                 mat: str, vertices: int = 16, bevel: float = .04) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth,
                                       location=(OX+x, OY+y, z+depth/2))
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(MATS[mat])
    if bevel:
        mod = obj.modifiers.new("softened stone edge", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new("weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def add_roof(name: str, x: float, y: float, base_z: float, radius: float, height: float,
             mat: str, sides: int = 8, rotation: float = math.pi/8) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=radius, radius2=.05,
                                   depth=height, location=(OX+x, OY+y, base_z+height/2),
                                   rotation=(0, 0, rotation))
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(MATS[mat])
    obj.modifiers.new("roof edge normals", "WEIGHTED_NORMAL")
    return obj


def add_sphere(name: str, x: float, y: float, z: float, sx: float, sy: float, sz: float,
               mat: str) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1,
                                        location=(OX+x, OY+y, z))
    obj = bpy.context.object
    obj.name = name
    obj.scale = (sx, sy, sz)
    obj.data.materials.append(MATS[mat])
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def add_tower(name: str, x: float, y: float, z: float, height: float, radius: float,
              style: str, tier: int) -> None:
    stone = "silver" if style == "diamond" else "limestone" if tier >= 3 else "sand"
    roof = {"base": "brick", "pyramid": "lapis", "peacock": "teal", "diamond": "crystal"}[style]
    add_cylinder(name + " drum", x, y, z, radius, height, stone, vertices=12 if style == "diamond" else 16)
    add_cylinder(name + " crown band", x, y, z+height-.2, radius*1.08, .22, "gold" if style == "peacock" else "shadow_stone", vertices=16)
    if style == "peacock":
        add_sphere(name + " turquoise cupola", x, y, z+height+.45, radius*.93, radius*.93, .72, roof)
        add_roof(name + " finial", x, y, z+height+1.02, radius*.26, .75, "gold", sides=6)
    elif style == "diamond":
        add_roof(name + " cut crystal roof", x, y, z+height, radius*1.12, 1.35, roof, sides=6, rotation=0)
        add_cylinder(name + " silver collar", x, y, z+height-.05, radius*1.18, .18, "gold", vertices=8)
    else:
        sides = 4 if style == "pyramid" else 8
        add_roof(name + " tiled roof", x, y, z+height, radius*1.12, 1.25 if tier < 3 else 1.55,
                 roof, sides=sides, rotation=math.pi/4 if style == "pyramid" else math.pi/8)
    # Four restrained merlons on the exposed parapet ring.
    if style == "base" and tier == 1:
        for dx, dy in ((-1,0),(1,0),(0,-1),(0,1)):
            add_box(name + " merlon", x+dx*radius*.78, y+dy*radius*.78,
                    z+height-.02, .28, .28, .36, stone, .035)


def add_arch_gate(style: str, tier: int) -> None:
    stone = "silver" if style == "diamond" else "limestone"
    front = -3.77
    add_box("gate shadow recess", 0, front-.015, .3, 1.5, .12, 1.85, "door", .015)
    add_box("oak gate", 0, front-.085, .28, 1.08, .11, 1.55, "wood", .025)
    # Stone jambs and block-built curved lintel make the opening read as an arch.
    add_box("gate left jamb", -.83, front-.10, 0, .28, .72, 2.15, stone)
    add_box("gate right jamb", .83, front-.10, 0, .28, .72, 2.15, stone)
    for i in range(7):
        angle = math.pi * i / 6
        x, z = .72*math.cos(angle), 2.12 + .72*math.sin(angle)
        block = add_box("gate arch voussoir", x, front-.10, z, .30, .74, .31, stone, .035)
        block.rotation_euler[1] = -angle
    add_box("gate lintel", 0, front-.10, 2.78, 2.1, .78, .22, "gold" if style == "peacock" else stone)
    # Carved medallion at the arch crown.
    add_sphere("gate crown boss", 0, front-.51, 2.94, .18, .11, .18,
               "gold" if style in ("peacock", "pyramid") else "crystal" if style == "diamond" else "brick")
    # Visible gate planks and hand-forged studs retain readable scale.
    for x in (-.34, 0, .34):
        add_box("oak gate plank", x, front-.15, .38, .035, .025, 1.24, "gold" if x == 0 else "shadow_stone", .008)
    for z in (.55, 1.05, 1.55):
        for x in (-.42, .42):
            add_sphere("gate iron stud", x, front-.18, z, .045, .025, .045, "gold")


def add_keep(style: str, tier: int) -> None:
    height = 3.25 + (tier-1)*1.15
    stone = "silver" if style == "diamond" else "limestone" if tier >= 3 else "sand"
    if style == "pyramid":
        add_box("stepped keep foundation", 0, .45, .25, 4.8, 4.4, .65, "shadow_stone")
        levels = 2 + tier
        for i in range(levels):
            width = 4.45 - i*.36
            depth = 4.05 - i*.34
            z = .9 + i*.76
            add_box("pyramid keep terrace", 0, .48, z, width, depth, .78, "sand" if i%2 else "limestone", .075)
            add_box("lapis terrace inlay", 0, .48, z+.67, width*.96, depth*.96, .11, "lapis", .015)
        peakz = .9 + levels*.76
        add_box("upper sanctuary", 0, .48, peakz, 1.9, 1.8, 1.2, "limestone")
        add_roof("pyramid sanctuary roof", 0, .48, peakz+1.18, 1.5, 1.75, "lapis", 4, 0)
        # Front stair aligns with the gate axis.
        for i in range(levels+1):
            add_box("pyramid entry stair", 0, -1.48-i*.18, .12+i*.32, 1.25+i*.27, .45, .3, "limestone", .04)
    elif style == "peacock":
        add_cylinder("pavilion lower drum", 0, .5, .2, 2.45, height*.50, "teal", vertices=20)
        add_cylinder("pavilion gilded cornice", 0, .5, .2+height*.50, 2.65, .3, "gold", vertices=20)
        add_cylinder("pavilion upper drum", 0, .5, .5+height*.50, 1.95, height*.31, "limestone", vertices=20)
        add_sphere("pavilion onion dome", 0, .5, .5+height*.83, 1.85, 1.85, 1.32, "teal")
        add_roof("pavilion crown", 0, .5, height*1.35, .38, .9, "gold", 8)
        # Gold pilasters and turquoise recessed panels create a distinct facade.
        for angle in range(0, 360, 45):
            rad = math.radians(angle)
            x, y = 2.4*math.cos(rad), .5+2.4*math.sin(rad)
            add_cylinder("pavilion pilaster", x, y, .45, .095, height*.45, "gold", vertices=8, bevel=.02)
        for side in (-1,1):
            add_roof("peacock wing pavilion", side*3.15, .45, .45, .95, 2.5+tier*.27, "teal", 8)
    elif style == "diamond":
        add_box("faceted keep plinth", 0, .45, .25, 4.65, 4.25, .55, "silver")
        add_cylinder("octagonal keep", 0, .45, .8, 2.12, height, "silver", vertices=8, bevel=.07)
        add_cylinder("crystal cornice", 0, .45, .8+height-.18, 2.28, .25, "gold", vertices=8)
        add_roof("cut sapphire spire", 0, .45, .8+height, 2.30, 2.1+tier*.2, "crystal", 4, math.pi/4)
        for side in (-1,1):
            add_tower("diamond flank turret", side*2.35, .45, .45, 2.2+tier*.42, .53, style, tier)
    else:
        add_box("central keep plinth", 0, .45, .25, 4.7, 4.2, .62, "shadow_stone")
        add_box("central keep lower hall", 0, .45, .87, 4.1, 3.7, height*.62, stone, .1)
        lower_top = .87 + height*.62
        add_box("central keep upper hall", 0, .45, lower_top, 3.25, 3.0, height*.38, "sand", .08)
        add_box("keep roof deck", 0, .45, lower_top+height*.38, 3.62, 3.34, .25, "gold", .035)
        roofz = lower_top+height*.38+.25
        add_roof("claret keep roof", 0, .45, roofz, 1.9, 1.55+tier*.18, "brick", 8)
        for dx in (-1,1):
            add_box("keep side wing", dx*2.45, .45, .45, 1.2, 3.4, 2.0+tier*.25, "sand")
            add_roof("side wing roof", dx*2.45, .45, 2.45+tier*.25, .85, .92, "brick", 4, 0)


def build_castle(style: str, tier: int, x: float = 0, y: float = 0) -> None:
    set_origin(x, y)
    stone = "silver" if style == "diamond" else "limestone" if tier >= 3 else "sand"
    add_box("castle spread plinth", 0, 0, 0, 8.6, 7.7, .42, stone, .09)
    add_box("front apron", 0, -4.38, 0, 4.3, 1.1, .24, "limestone" if style != "diamond" else "silver", .035)
    # Outer curtain wall with stable footprint, increasing in height by tier.
    wall_h = 1.7 + tier*.28
    add_box("north curtain", 0, 3.35, .35, 7.6, .55, wall_h, stone)
    add_box("south curtain", 0, -3.35, .35, 7.6, .55, wall_h, stone)
    add_box("west curtain", -3.52, 0, .35, .55, 6.15, wall_h, stone)
    add_box("east curtain", 3.52, 0, .35, .55, 6.15, wall_h, stone)
    # Repeating stone courses and pilasters add material scale without changing footprint.
    for z in (.78, 1.48, 2.18, 2.88):
        if z < .35 + wall_h:
            add_box("south wall carved course", 0, -3.64, z, 6.85, .035, .055, "limestone" if style != "diamond" else "gold", .008)
    for xx in (-2.65, -1.45, 1.45, 2.65):
        add_box("south wall pilaster", xx, -3.66, .45, .12, .10, wall_h-.1, "limestone" if style != "diamond" else "gold", .018)
    for xx in (-2.2, 2.2):
        add_box("arrow slit recess", xx, -3.70, 1.35+tier*.07, .16, .035, .66, "shadow_stone", .012)
    # Battlements continue between the corner towers.
    for xx in (-2.65,-1.75,-.85,.85,1.75,2.65):
        add_box("south wall merlon", xx, -3.34, .35+wall_h, .36, .62, .34, stone, .035)
        add_box("north wall merlon", xx, 3.34, .35+wall_h, .36, .62, .34, stone, .035)
    for yy in (-2.35,-1.45,-.55,.55,1.45,2.35):
        add_box("east wall merlon", 3.52, yy, .35+wall_h, .62, .36, .34, stone, .035)
        add_box("west wall merlon", -3.52, yy, .35+wall_h, .62, .36, .34, stone, .035)
    # Corner towers scale structurally with each visual tier.
    corner_h = 2.3 + tier*.62
    for xx in (-3.47, 3.47):
        for yy in (-3.28, 3.28):
            add_tower("curtain corner tower", xx, yy, .36, corner_h, .62 + tier*.035, style, tier)
    add_arch_gate(style, tier)
    add_keep(style, tier)
    # New flanking guard towers and elevated standards appear with progression.
    if tier >= 2:
        for xx in (-2.15, 2.15):
            add_tower("gatehouse flanking tower", xx, -3.35, .45, 3.0+tier*.38, .45, style, tier)
    if tier >= 3:
        for xx in (-2.65, 2.65):
            add_tower("inner wall watchtower", xx, 2.15, .46, 3.0+tier*.40, .42, style, tier)
    if tier >= 4:
        # Raised rear bastion and a second keep roofline make the final tier distinct.
        add_box("high rear bastion", 0, 2.35, .48, 4.8, 1.45, 2.7, stone)
        for xx in (-1.95, 1.95):
            add_tower("rear bastion turret", xx, 2.25, 3.18, 2.35, .40, style, tier)
    # Upper-storey windows and stone framing; level tiers gain a second row.
    window_y = -1.53 if style != "peacock" else -1.88
    for z in (2.15, 3.5 if tier >= 3 else -99):
        if z < 0:
            continue
        for xx in (-1.05, 1.05):
            add_box("arched dark window", xx, window_y, z, .42, .075, .64, "shadow_stone", .035)
            add_box("window lintel", xx, window_y-.045, z+.36, .58, .10, .10, "gold" if style == "peacock" else "limestone", .025)
            for dx in (-.25,.25):
                add_box("window jamb", xx+dx, window_y-.045, z, .08, .10, .68, "limestone" if style != "diamond" else "gold", .018)
    # Shared entrance stair and visible metalwork.
    for i in range(3):
        add_box("gate approach step", 0, -4.1-i*.32, .04+i*.15, 2.0+i*.42, .45, .18, "limestone" if style != "diamond" else "silver", .03)
    # Claret banners on basic castles, metal/colored standards on special skins.
    if tier >= 2:
        for xx, yy in ((-3.5,-3.3),(3.5,3.3)):
            pole = add_cylinder("banner pole", xx, yy, corner_h+.55, .045, 1.65, "gold", vertices=8, bevel=.012)
            add_box("banner cloth", xx+.28, yy, corner_h+.85, .55, .08, .84,
                    "flag" if style == "base" else "teal" if style == "peacock" else "lapis" if style == "pyramid" else "crystal", .02)


def configure_render(scene: bpy.types.Scene, width: int, height: int, transparent: bool = True) -> None:
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 48
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = transparent
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.65
    scene.render.resolution_percentage = 100
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.filepath = "//phase1_render.png"
    scene.render.film_transparent = transparent
    scene.world.color = (.45, .39, .29)
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Color"].default_value = (.55,.48,.36,1)
    scene.world.node_tree.nodes.get("Background").inputs["Strength"].default_value = .65


def add_camera(scene: bpy.types.Scene, target: Vector, ortho_scale: float) -> bpy.types.Object:
    az = math.radians(AZIMUTH_DEG)
    el = math.radians(ELEVATION_DEG)
    direction = Vector((math.sin(az)*math.cos(el), -math.cos(az)*math.cos(el), math.sin(el)))
    bpy.ops.object.camera_add(location=target + direction*50)
    camera = bpy.context.object
    camera.name = "PHASE1_ORTHOGRAPHIC_CAMERA_60_45"
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = ortho_scale
    camera.data["elevation_degrees_from_ground"] = ELEVATION_DEG
    camera.data["azimuth_degrees_from_north"] = AZIMUTH_DEG
    camera.data["asset_ortho_scale"] = ASSET_ORTHO_SCALE
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera
    return camera


def add_light() -> None:
    bpy.ops.object.light_add(type="AREA", location=(-11, -13, 18))
    light = bpy.context.object
    light.name = "KEY_LIGHT_UPPER_LEFT"
    light.data.energy = 4300
    light.data.shape = "DISK"
    light.data.size = 8
    light.rotation_euler = (Vector((0,0,3.8))-light.location).to_track_quat("-Z", "Y").to_euler()


def add_contact_shadow(image_path: Path) -> None:
    """Add a soft, shared-format contact shadow to the transparent render."""
    image = Image.open(image_path).convert("RGBA")
    alpha = image.getchannel("A")
    box = alpha.getbbox()
    if not box:
        return
    left, top, right, bottom = box
    bw = right-left
    shadow_layer = Image.new("RGBA", image.size, (0,0,0,0))
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    sw = max(100, int(bw*.72)); sh = max(20, int(bw*.055))
    cx = (left+right)//2 + int(bw*.035)
    cy = min(ASSET_SIZE-20, bottom + 3)
    draw.ellipse((cx-sw//2, cy-sh//2, cx+sw//2, cy+sh//2), fill=58)
    mask = mask.filter(ImageFilter.GaussianBlur(6))
    shadow_layer.putalpha(mask)
    image = Image.alpha_composite(shadow_layer, image)
    image.save(image_path)


def render_assets() -> None:
    scene = bpy.context.scene
    configure_render(scene, ASSET_SIZE, ASSET_SIZE)
    MATS.update(create_materials())
    add_camera(scene, Vector((0,0,ASSET_CAMERA_TARGET_Z)), ASSET_ORTHO_SCALE)
    add_light()
    for style in STYLES:
        for tier in TIERS:
            clear_scene()
            # Recreate the same camera, light and materials for each isolated render.
            MATS.clear(); MATS.update(create_materials())
            add_camera(scene, Vector((0,0,ASSET_CAMERA_TARGET_Z)), ASSET_ORTHO_SCALE)
            add_light()
            build_castle(style, tier)
            scene.render.filepath = str(PNG_DIR / f"castle_{style}_tier_{tier}.png")
            bpy.ops.render.render(write_still=True)
            png_path = PNG_DIR / f"castle_{style}_tier_{tier}.png"
            add_contact_shadow(png_path)
            image = Image.open(png_path).convert("RGBA")
            image.save(WEBP_DIR / f"castle_{style}_tier_{tier}.webp", "WEBP", lossless=True, method=6)


def make_calibration_board() -> None:
    scene = bpy.context.scene
    clear_scene()
    MATS.clear(); MATS.update(create_materials())
    # One metre grid on the shared ground plane; five-metre marks are darker.
    board = material("calibration board", (.20, .22, .21), .9)
    grid_minor = material("one metre grid", (.31, .34, .31), .9)
    grid_major = material("five metre grid", (.43, .42, .35), .9)
    add_box("studio ground", 0, 0, -.18, 59, 59, .25, "ground", .0)
    for i in range(-28,29):
        is_major = i % 5 == 0
        mat = grid_major if is_major else grid_minor
        thick = .026 if is_major else .012
        add_box("X grid", i, 0, -.045, thick, 58, .012, "gold" if is_major else "limestone", 0)
        add_box("Y grid", 0, i, -.043, 58, thick, .012, "gold" if is_major else "limestone", 0)
    for col, style in enumerate(STYLES):
        for row, tier in enumerate(TIERS):
            x = (col-1.5)*13.3
            y = (1.5-row)*13.4
            build_castle(style, tier, x, y)
    add_camera(scene, Vector((0,0,5.4)), 68)
    add_light()
    configure_render(scene, 2048, 2048, transparent=False)
    scene["ground_grid_spacing_m"] = 1.0
    scene["ground_grid_major_spacing_m"] = 5.0
    scene["castle_tier_level_ranges"] = "1-4, 5-9, 10-14, 15+"
    # The saved .blend is the editable model/camera/grid source for later assets.
    bpy.ops.wm.save_as_mainfile(filepath=str(MASTER))


def make_contact_sheet() -> None:
    """Arrange the 16 real transparent Blender renders on a neutral review board."""
    cell_w, cell_h = 512, 560
    image = Image.new("RGB", (cell_w*4, cell_h*4), (224, 216, 194))
    draw = ImageDraw.Draw(image)
    for row, tier in enumerate(TIERS):
        for col, style in enumerate(STYLES):
            asset = Image.open(PNG_DIR / f"castle_{style}_tier_{tier}.png").convert("RGBA")
            asset.thumbnail((490, 500), Image.Resampling.LANCZOS)
            x, y = col*cell_w, row*cell_h
            image_rgba = image.convert("RGBA")
            image_rgba.alpha_composite(asset, (x+(cell_w-asset.width)//2, y+44+(500-asset.height)//2))
            image = image_rgba.convert("RGB")
            draw = ImageDraw.Draw(image)
            draw.text((x+14, y+520), f"{style.upper()}  |  LEVEL {tier}", fill=(48, 39, 28))
    draw.text((14, 10), "ORTHOGRAPHIC SOURCE RENDERS · 60° ELEVATION · 45° AZIMUTH", fill=(48,39,28))
    image.save(RENDER, optimize=True)


def main() -> None:
    clear_scene()
    render_assets()
    make_calibration_board()
    make_contact_sheet()
    print(f"CAMERA elevation={ELEVATION_DEG} azimuth={AZIMUTH_DEG} ortho_scale={ASSET_ORTHO_SCALE}")
    print(f"Rendered {len(STYLES)*len(TIERS)} castle assets and saved {MASTER}")


if __name__ == "__main__":
    main()
