#!/usr/bin/env python3
"""Build the calibrated city ground and editable Blender scene from app/assets/scene/city_layout.json.
The JSON is the only source for roads, plots, entrances, canals, bridges and anchors.
"""
import argparse, json, math, os
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
LAYOUT = ROOT / 'app/src/main/assets/scene/city_layout.json'
OUT_BLEND = ROOT / 'art/source/phase1/blender/phase1_city_geometry.blend'
OUT_PNG = ROOT / 'art/source/phase1/generated/city_terrain_calibrated_source.png'
RUNTIME_WEBP = ROOT / 'app/src/main/res/drawable-nodpi/city_terrain_base.webp'

with LAYOUT.open() as f:
    DATA = json.load(f)
W = DATA['world']['width']; H = DATA['world']['height']
T = DATA['terrain']; SW, SH = T['source_size']; CL, CT, CR, CB = T['core_bounds']
ELEV = math.radians(DATA['world']['camera']['elevation_from_ground_degrees'])
AZ = math.radians(DATA['world']['camera']['azimuth_from_north_degrees'])
SCALE = DATA['world']['camera']['scale_reference_px_per_meter']
ORTHO_HEIGHT = SH / SCALE

# Camera-facing ground basis: horizontal screen-right and ground-depth vectors.
RIGHT = Vector((math.cos(AZ), math.sin(AZ), 0.0))
DEPTH = Vector((-math.sin(AZ), math.cos(AZ), 0.0))

def ground(x, y, z=0.0):
    # Coordinates are screen-projected pixels relative to the home world rectangle.
    sx = x + CL
    sy = y + CT
    return RIGHT * ((sx - SW / 2) / SCALE) + DEPTH * ((SH / 2 - sy) / (SCALE * math.sin(ELEV))) + Vector((0,0,z))

def mat(name, color, rough=0.85, noise_scale=22.0, bump=0.12):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    n=m.node_tree.nodes; l=m.node_tree.links; bs=n.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1); bs.inputs['Roughness'].default_value=rough
    tex=n.new('ShaderNodeTexNoise'); tex.inputs['Scale'].default_value=noise_scale; tex.inputs['Detail'].default_value=4.0; tex.inputs['Roughness'].default_value=.72
    ramp=n.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position=.22; ramp.color_ramp.elements[0].color=(*(v*.70 for v in color),1); ramp.color_ramp.elements[1].position=.78; ramp.color_ramp.elements[1].color=(*(min(1,v*1.22) for v in color),1)
    bumpn=n.new('ShaderNodeBump'); bumpn.inputs['Strength'].default_value=bump; bumpn.inputs['Distance'].default_value=.06
    l.new(tex.outputs['Fac'],ramp.inputs['Fac']); l.new(ramp.outputs['Color'],bs.inputs['Base Color']); l.new(tex.outputs['Fac'],bumpn.inputs['Height']); l.new(bumpn.outputs['Normal'],bs.inputs['Normal'])
    return m

def material_obj(obj, material): obj.data.materials.append(material); return obj

def mesh_poly(name, points, z, material, bevel=0.0):
    verts=[ground(p[0],p[1],z) for p in points]
    mesh=bpy.data.meshes.new(name+'_mesh'); mesh.from_pydata(verts,[],[list(range(len(verts)))]); mesh.materials.append(material)
    obj=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(obj)
    if bevel:
        mod=obj.modifiers.new('Worn softened edges','BEVEL'); mod.width=bevel; mod.segments=2
        obj.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL')
    return obj

def curve_line(name, points, width, material, z=.035):
    cu=bpy.data.curves.new(name+'_curve','CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=width/(2*SCALE); cu.bevel_resolution=3
    spl=cu.splines.new('POLY'); spl.points.add(len(points)-1)
    for i,p in enumerate(points): spl.points[i].co=(*ground(p[0],p[1],z),1)
    ob=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(ob); cu.materials.append(material); return ob

def block(name, x,y,w,d,h, material, z=0.0):
    # Dimensions are based on screen-space extents converted through the exact projection.
    corners=[(x-w/2,y-d/2),(x+w/2,y-d/2),(x+w/2,y+d/2),(x-w/2,y+d/2)]
    ob=mesh_poly(name+'_base',corners,z,material)
    sol=ob.modifiers.new('Masonry depth','SOLIDIFY'); sol.thickness=h
    ob.modifiers.new('Stone edge bevel','BEVEL').width=.035
    return ob

# Clear the startup cube and preserve one self-contained, editable scene.
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
    if c.name != 'Collection': bpy.data.collections.remove(c)
scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'; scene.eevee.taa_render_samples=8
scene.render.resolution_x=SW; scene.render.resolution_y=SH; scene.render.resolution_percentage=50
scene.render.image_settings.file_format='PNG'; scene.render.film_transparent=False
scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.render.image_settings.color_mode='RGBA'

# Materials are intentionally restrained and layered, not flat cartoon colors.
soil=mat('Warm compacted limestone earth',(.34,.29,.20),noise_scale=34,bump=.16)
road=mat('Ancient ochre road stone',(.48,.39,.27),noise_scale=46,bump=.20)
road_edge=mat('Road edging cut sandstone',(.56,.46,.33),noise_scale=34,bump=.10)
plot=mat('Plot pale limestone paving',(.53,.45,.34),noise_scale=56,bump=.17)
plot_inset=mat('Plot inset warm paving',(.41,.34,.25),noise_scale=42,bump=.16)
water=mat('Irrigation water muted teal',(.055,.20,.19),rough=.22,noise_scale=12,bump=.28)
bridge=mat('Bridge aged timber and stone',(.27,.20,.13),noise_scale=28,bump=.24)
green=mat('Garden soil and low planting',(.13,.20,.11),noise_scale=26,bump=.20)
stone=mat('Fountain honed limestone',(.62,.54,.40),noise_scale=44,bump=.09)

# Full terrain sheet: 2200x2000 projected pixels map to a 22x20m orthographic sheet.
mesh=bpy.data.meshes.new('calibrated_ground_mesh'); corners=[(0,0),(SW,0),(SW,SH),(0,SH)]
mesh.from_pydata([ground(x-CL,y-CT,-.08) for x,y in corners],[],[[0,1,2,3]]); mesh.materials.append(soil)
base=bpy.data.objects.new('CITY_GROUND_FULL_EXTENT_2200x2000',mesh); bpy.context.collection.objects.link(base)

# Raised stone plinths occupy the authored footprints; edge dimensions are exact JSON geometry.
for b in DATA['buildings']:
    pts=b['ground_footprint']; mesh_poly('PLOT_'+b['id'],pts,.018,plot,.012)
    # inset garden / paved center follows the footprint without touching adjoining roads
    cx,cy=b['world_position']; inner=[(cx+(x-cx)*.82,cy+(y-cy)*.82) for x,y in pts]
    mesh_poly('PLOT_INSET_'+b['id'],inner,.024,plot_inset)
    # Visible but non-rendered calibration markers remain available in the blend file.
    p=ground(*b['ground_anchor'],.04)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=6, radius=.08, location=p)
    bpy.context.object.name='ANCHOR_'+b['id']; bpy.context.object.hide_render=True
    ep=b['entrance']['position']; p=ground(*ep,.04)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=6, radius=.07, location=p)
    bpy.context.object.name='ENTRANCE_'+b['id']; bpy.context.object.hide_render=True

# Editable, viewport-only volumes make the reference scene reviewable in 3D without
# baking placeholder buildings into the operational terrain render.
volume_mat=mat('Viewport reference volume warm stone',(.42,.34,.25),noise_scale=20,bump=.05)
heights={'CASTLE':6.0,'FARM_1':2.5,'MINE_1':2.7,'GOLD_1':2.7,'BARRACKS_1':3.3,'BARRACKS_2':3.4,'HOSPITAL':3.2}
for b in DATA['buildings']:
    pts=b['ground_footprint']; h=heights.get(b['id'],3.0)
    bottom=[ground(x,y,.035) for x,y in pts]; top=[ground(x,y,h) for x,y in pts]
    verts=[tuple(v) for v in bottom+top]; n=len(pts)
    faces=[tuple(range(n,2*n)),tuple(reversed(range(n)))] + [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    me=bpy.data.meshes.new('REF_VOLUME_'+b['id']+'_mesh');me.from_pydata(verts,[],faces);me.materials.append(volume_mat)
    ob=bpy.data.objects.new('REF_VOLUME_'+b['id']+'_viewport_only',me);bpy.context.collection.objects.link(ob)
    ob.hide_render=True;ob.display_type='WIRE'

# Walled city boundary: broken southern section opens onto the royal causeway.
wall_mat=mat('Weathered honey limestone battlements',(.43,.35,.25),noise_scale=38,bump=.19)
wall_top=mat('Sunlit cut wall coping',(.62,.52,.38),noise_scale=48,bump=.12)
def raised_wall(name, points, height=.52, radius=.105, material=wall_mat):
    cu=bpy.data.curves.new(name+'_curve','CURVE'); cu.dimensions='3D'; cu.resolution_u=1
    cu.bevel_depth=radius; cu.bevel_resolution=3
    spl=cu.splines.new('POLY'); spl.points.add(len(points)-1)
    for i,p in enumerate(points):
        pos=ground(p[0],p[1],height); spl.points[i].co=(*pos,1)
    ob=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(ob); cu.materials.append(material)
    return ob
raised_wall('NORTH_WALL',[(52,65),(250,65),(450,65),(650,65),(848,65)],.52,.12)
raised_wall('WEST_WALL',[(52,65),(48,400),(55,800),(48,1200),(55,1535)],.52,.12)
raised_wall('EAST_WALL',[(848,65),(852,400),(845,800),(852,1200),(845,1535)],.52,.12)
raised_wall('SOUTH_WALL_WEST',[(55,1535),(190,1538),(355,1542),(390,1543)],.52,.12)
raised_wall('SOUTH_WALL_EAST',[(510,1543),(545,1542),(710,1538),(845,1535)],.52,.12)
# Four corner keeps and the monumental south gate mark a coherent city edge.
for i,(x,y) in enumerate(((52,65),(848,65),(52,1535),(848,1535),(390,1543),(510,1543))):
    loc=ground(x,y,.05); bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.31 if y<100 else .25,depth=1.15,location=loc+Vector((0,0,.58)))
    ob=bpy.context.object; ob.name=f'WALL_TOWER_{i:02d}'; material_obj(ob,wall_mat)
    p=ground(x,y,1.17); bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.37 if y<100 else .30,depth=.12,location=p)
    material_obj(bpy.context.object,wall_top)
# A raised gate threshold and inset approach visually connect the exterior to the main avenue.
mesh_poly('SOUTH_GATE_THRESHOLD',[(390,1510),(510,1510),(510,1578),(390,1578)],.045,road_edge,.035)
# Roads sourced from the shared screen-space paths; pale curbs frame the hand-shaped lanes.
for r in DATA['roads']:
    curve_line('ROAD_'+r['id'],r['points'],r['width'],road,.006)
    curve_line('ROAD_EDGE_'+r['id'],r['points'],r['width']+7,road_edge,.002)
# Re-cut inner road surface on top of curb so the road remains crisp and continuous.
for r in DATA['roads']: curve_line('ROAD_SURFACE_'+r['id'],r['points'],r['width']-7,road,.008)

# Canal, banks and stone bridges aligned to authored road/canal intersections.
for c in DATA['canals']:
    w=c['width']; x=c['points'][0][0]
    curve_line('CANAL_BANK_'+c['id'],c['points'],w+2*c.get('bank_width',8),road_edge,.002)
    curve_line('CANAL_WATER_'+c['id'],c['points'],w,water,.012)
for br in DATA['bridges']:
    x,y=br['center']; w,h=br['size']
    mesh_poly('BRIDGE_'+br['id'],[(x-w/2,y-h/2),(x+w/2,y-h/2),(x+w/2,y+h/2),(x-w/2,y+h/2)],.10,bridge,.025)
    # subtle transverse timber joints
    for off in (-.30,0,.30): curve_line('BRIDGE_JOINT_'+br['id']+str(off),[(x-w*.42,y+h*off),(x+w*.42,y+h*off)],3,road_edge,.112)

# Public court and fountain; asset stays scene-attached and explicit in the JSON.
for plaza in DATA['plazas']:
    mesh_poly('PLAZA_'+plaza['id'],plaza['polygon'],.032,stone,.018)
    fp=plaza.get('fountain')
    if fp:
        p=ground(fp[0],fp[1],.08); bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=.39,depth=.20,location=p)
        ob=bpy.context.object; ob.name='FOUNTAIN_BASIN_'+plaza['id']; material_obj(ob,plot)
        p=ground(fp[0],fp[1],.205); bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=.29,depth=.025,location=p)
        ob=bpy.context.object; ob.name='FOUNTAIN_WATER_'+plaza['id']; material_obj(ob,water)
        p=ground(fp[0],fp[1],.34); bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.075,depth=.22,location=p)
        ob=bpy.context.object; ob.name='FOUNTAIN_JET_'+plaza['id']; material_obj(ob,stone)

# Low retaining terraces around the royal acropolis and service districts.
terrace=mat('Layered court retaining stone',(.48,.39,.28),noise_scale=44,bump=.15)
for idx, (x1,y1,x2,y2) in enumerate(((265,245,635,260),(300,710,350,720),(550,710,600,720),(300,1055,350,1065),(550,1055,600,1065))):
    raised_wall(f'TERRACE_EDGE_{idx:02d}',[(x1,y1),(x2,y2)],.24,.075,terrace)
# Fine, non-repeating paving cuts and occasional inset stones across courts.
for plaza in DATA['plazas']:
    poly=plaza['polygon']; cx=sum(p[0] for p in poly)/len(poly); cy=sum(p[1] for p in poly)/len(poly)
    for k in range(12):
        # restrained spokes articulate the paved court without a rigid square grid
        ang=2*math.pi*k/12
        x2=cx+math.cos(ang)*58; y2=cy+math.sin(ang)*35
        curve_line(f'COURT_INLAY_{plaza["id"]}_{k:02d}',[(cx,cy),(x2,y2)],1.6,road_edge,.038)
# Garden beds/trees/lantern points come from the same data, deliberately outside paths/footprints.
for i,p in enumerate(DATA['decorations']['trees']):
    loc=ground(p[0],p[1],.02)
    bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=.08,depth=.55,location=loc+Vector((0,0,.28)))
    trunk=bpy.context.object; trunk.name=f'TREE_TRUNK_{i:02d}'; material_obj(trunk,bridge)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=14,radius=.38,location=loc+Vector((0,0,.75)))
    crown=bpy.context.object; crown.name=f'TREE_CROWN_{i:02d}'; material_obj(crown,green)
    for face in crown.data.polygons: face.use_smooth=True
for i,p in enumerate(DATA['decorations']['lanterns']):
    loc=ground(p[0],p[1],.02)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.035,depth=.42,location=loc+Vector((0,0,.21)))
    ob=bpy.context.object; ob.name=f'LANTERN_POST_{i:02d}'; material_obj(ob,bridge)

# Walkability paths are visual guides in a hidden collection and are retained for authoring.
nav=bpy.data.collections.new('NAVIGATION_GUIDES_hidden_for_render'); scene.collection.children.link(nav)
for i,p in enumerate(DATA['navigation']['route_nodes']):
    loc=ground(p[0],p[1],.03)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=4,radius=.04,location=loc)
    ob=bpy.context.object; ob.name=f'ROUTE_NODE_{i:02d}'; ob.hide_render=True

# Actual orthographic camera, fixed 30-degree elevation above the ground plane and 45-degree azimuth.
target=ground(W/2,H/2,0)
cam_dir=Vector((math.sin(AZ)*math.cos(ELEV),-math.cos(AZ)*math.cos(ELEV),math.sin(ELEV)))
cam_data=bpy.data.cameras.new('CITY_ORTHOGRAPHIC_30_ELEV_45_AZ'); cam=bpy.data.objects.new('CITY_CAMERA_ORTHOGRAPHIC_30_45',cam_data); scene.collection.objects.link(cam)
cam.location=target+cam_dir*40; direction=target-cam.location; cam.rotation_euler=direction.to_track_quat('-Z','Y').to_euler(); cam_data.type='ORTHO'; cam_data.ortho_scale=ORTHO_HEIGHT; cam_data.lens=50; cam_data.sensor_fit='VERTICAL'; scene.camera=cam
# Key light screen azimuth 315 degrees, broad soft source from upper-left of image.
light_data=bpy.data.lights.new('Unified upper-left softbox','AREA'); light=bpy.data.objects.new('KEY_LIGHT_SCREEN_UPPER_LEFT',light_data); scene.collection.objects.link(light)
light.location=target-RIGHT*8+DEPTH*8+Vector((0,0,19)); light_data.energy=5200; light_data.shape='DISK'; light_data.size=11; light.rotation_euler=(target-light.location).to_track_quat('-Z','Y').to_euler()
world=bpy.data.worlds.new('Studio ambient'); world.use_nodes=True; world.node_tree.nodes['Background'].inputs['Color'].default_value=(.16,.15,.12,1); world.node_tree.nodes['Background'].inputs['Strength'].default_value=.38; scene.world=world
scene.render.filepath=str(OUT_PNG); scene.camera.data.dof.use_dof=False
scene.render.image_settings.color_depth='8'
scene.render.filepath=str(OUT_PNG)
OUT_BLEND.parent.mkdir(parents=True,exist_ok=True); OUT_PNG.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
bpy.ops.render.render(write_still=True)
print('Rendered geometry terrain:',OUT_PNG)
