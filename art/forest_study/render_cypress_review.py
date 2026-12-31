import bpy,sys,pathlib
from mathutils import Vector
folder=pathlib.Path(sys.argv[sys.argv.index('--')+1]);bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene;s.world=bpy.data.worlds.new('Review sky');s.world.color=(.36,.36,.36)
for i,name in enumerate(['cypress_near','cypress_mid','cypress_far']):
 before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(folder/(name+'.glb')))
 for ob in set(bpy.data.objects)-before:
  if ob.parent is None:ob.location.x+=(i-1)*3.
bpy.ops.mesh.primitive_plane_add(size=20,location=(0,0,-.015))
mat=bpy.data.materials.new('Dry soil');mat.diffuse_color=(.24,.23,.15,1.);bpy.context.object.data.materials.append(mat)
bpy.ops.object.camera_add(location=(4,-12,7));cam=bpy.context.object;s.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=10.5;cam.rotation_euler=(Vector((0,0,2.05))-cam.location).to_track_quat('-Z','Y').to_euler()
for loc,e,size in [((5,-6,8),1550,5),((-4,3,5),520,5)]:
 bpy.ops.object.light_add(type='AREA',location=loc);l=bpy.context.object;l.data.energy=e;l.data.size=size;l.rotation_euler=(Vector((0,0,2))-l.location).to_track_quat('-Z','Y').to_euler()
s.render.engine='CYCLES';s.cycles.samples=20;s.cycles.use_denoising=False;s.render.resolution_x=1200;s.render.resolution_y=720;s.render.resolution_percentage=100
s.render.filepath=str(folder/'cypress-lods.png');bpy.ops.render.render(write_still=True)
cam.location=(1.5,-6,3.1);cam.data.ortho_scale=4.9;cam.rotation_euler=(Vector((-3,0,2))-cam.location).to_track_quat('-Z','Y').to_euler()
s.render.resolution_x=620;s.render.resolution_y=780;s.render.filepath=str(folder/'cypress-near-detail.png');bpy.ops.render.render(write_still=True)
