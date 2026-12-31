"""Offline virtual animation geometry sampling for presentation review."""
import bpy,sys,pathlib,json,numpy as np
src,out=map(pathlib.Path,sys.argv[sys.argv.index('--')+1:])
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(src))
scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE' and 'Front_Hoof_L' in o.pose.bones)
names=['Front_Hoof_L','Front_Hoof_R','Hind_Hoof_L','Hind_Hoof_R']
mesh=next(o for o in scene.objects if o.type=='MESH' and 'Bay_Horse' in o.name and all(n in o.vertex_groups for n in names))
indices={}
for name in names:
 g=mesh.vertex_groups[name].index
 indices[name]=[v.index for v in mesh.data.vertices if any(w.group==g and w.weight>.6 for w in v.groups)]
 assert len(indices[name])>4
acts=[a for a in bpy.data.actions if 'MountedWalk' in a.name];start=min(float(a.frame_range[0]) for a in acts);end=max(float(a.frame_range[1]) for a in acts)
rows=[]
for frame in np.linspace(start,end,65):
 scene.frame_set(int(frame),subframe=float(frame-int(frame)));bpy.context.view_layer.update();dep=bpy.context.evaluated_depsgraph_get()
 obj=mesh.evaluated_get(dep);ev=obj.to_mesh()
 try:
  feet={}
  for n,ids in indices.items():
   xyz=np.array([tuple(obj.matrix_world@ev.vertices[i].co) for i in ids]);lo=xyz[:,2].min()
   sole=np.mean(xyz[xyz[:,2]<=lo+.012],axis=0)
   feet[n]={'x':float(sole[0]),'z':float(-sole[1]),'y':float(lo)}
  rows.append({'phase':float((frame-start)/(end-start)),'feet':feet})
 finally:obj.to_mesh_clear()
for n in names:
 print(n,'vertices',len(indices[n]),'min',min(r['feet'][n]['y'] for r in rows),'max',max(r['feet'][n]['y'] for r in rows))
out.write_text(json.dumps({'review_only':True,'source':src.name,'samples':rows},indent=2))
