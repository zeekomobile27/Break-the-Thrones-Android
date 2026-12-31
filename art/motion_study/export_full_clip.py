"""Export an isolated Blender review clip with explicit all-bone tracks."""
import bpy,sys,pathlib
args=sys.argv[sys.argv.index('--')+1:];source,out=map(pathlib.Path,args[:2]);action_name=args[2]
bpy.ops.wm.open_mainfile(filepath=str(source));s=bpy.context.scene
s.frame_set(s.frame_start);rigs=[o for o in s.objects if o.type=='ARMATURE']
for o in rigs:
 action=o.animation_data.action if o.animation_data else None
 animated_groups={f.group.name for f in action.fcurves if f.group} if action else set()
 for b in o.pose.bones:
  b.rotation_mode='QUATERNION'
  if b.name in animated_groups:continue
  for frame in (s.frame_start,s.frame_end):
   b.keyframe_insert('rotation_quaternion',frame=frame,group=b.name);b.keyframe_insert('location',frame=frame,group=b.name);b.keyframe_insert('scale',frame=frame,group=b.name)
 o.animation_data.action.name=action_name
s.frame_set(s.frame_end if action_name.startswith('MountedStop') else s.frame_start)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_animations=True,export_animation_mode='ACTIVE_ACTIONS',export_frame_range=True,export_force_sampling=True,export_optimize_animation_size=False,export_nla_strips_merged_animation_name=action_name)
print('REVIEW_CLIP_EXPORTED')
