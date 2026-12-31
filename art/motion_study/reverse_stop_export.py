"""Export the neutral-first representation of a real stop clip, so Blender
does not bake a moving parent bone into the rider inverse-bind matrices.
The glTF track samples will be reversed back by append_clips.py."""
import bpy,sys,pathlib
args=sys.argv[sys.argv.index('--')+1:];src,out=map(pathlib.Path,args[:2]);name=args[2] if len(args)>2 else 'MountedStopReverse_Review'
assert name.startswith('MountedStopReverse_Review')
bpy.ops.wm.open_mainfile(filepath=str(src));s=bpy.context.scene
for r in [o for o in s.objects if o.type=='ARMATURE']:
 action=r.animation_data.action;action.name=name
 for f in action.fcurves:
  for k in f.keyframe_points:
   k.co.x=s.frame_start+s.frame_end-k.co.x;k.interpolation='LINEAR'
  f.update()
s.frame_set(s.frame_start)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_animations=True,export_animation_mode='ACTIVE_ACTIONS',export_frame_range=True,export_force_sampling=True,export_optimize_animation_size=False,export_nla_strips_merged_animation_name=name)
print('STOP_NEUTRAL_FIRST_EXPORT')
