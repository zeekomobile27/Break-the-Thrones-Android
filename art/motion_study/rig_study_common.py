"""Review-only actual mesh and skeleton helpers; no gameplay/server access."""
import bpy,numpy as np
from mathutils import Vector
NAMES=['Front_Hoof_L','Hind_Hoof_R','Front_Hoof_R','Hind_Hoof_L']
def import_model(source):
 bpy.ops.wm.read_factory_settings(use_empty=True)
 bpy.ops.import_scene.gltf(filepath=str(source))
 scene=bpy.context.scene
 rigs=[o for o in scene.objects if o.type=='ARMATURE']
 horse=next(r for r in rigs if 'Front_Hoof_L' in r.pose.bones)
 mesh=next(o for o in scene.objects if o.type=='MESH' and 'Bay_Horse' in o.name and all(n in o.vertex_groups for n in NAMES))
 indices={}
 for name in NAMES:
  g=mesh.vertex_groups[name].index
  indices[name]=[v.index for v in mesh.data.vertices if any(w.group==g and w.weight>.6 for w in v.groups)]
  assert len(indices[name])>4
 return scene,rigs,horse,mesh,indices
def update():bpy.context.view_layer.update()
def evaluated_feet(mesh,indices):
 deps=bpy.context.evaluated_depsgraph_get();obj=mesh.evaluated_get(deps);ev=obj.to_mesh()
 try:
  feet={}
  for n,ids in indices.items():
   xyz=np.array([tuple(obj.matrix_world@ev.vertices[i].co) for i in ids])
   lo=xyz[:,2].min();sole=np.mean(xyz[xyz[:,2]<=lo+.012],axis=0);sole[2]=lo
   feet[n]=Vector(sole)
  return feet
 finally:obj.to_mesh_clear()
def target_chain(rig,chain,target):
 pts=[rig.pose.bones[n].head.copy() for n in chain]
 lens=[(b-a).length for a,b in zip(pts,pts[1:])];root=pts[0].copy()
 if (target-root).length>=sum(lens)-1e-5:return False,100.
 for _ in range(32):
  pts[-1]=target.copy()
  for i in range(2,-1,-1):
   ray=pts[i]-pts[i+1];pts[i]=pts[i+1]+ray.normalized()*lens[i]
  pts[0]=root.copy()
  for i in range(3):
   ray=pts[i+1]-pts[i];pts[i+1]=pts[i]+ray.normalized()*lens[i]
  if (pts[-1]-target).length<.00045:break
 for i in range(3):
  bone=rig.pose.bones[chain[i]]
  current=rig.pose.bones[chain[i+1]].head-bone.head
  planned=pts[i+1]-pts[i]
  if current.length<1e-7 or planned.length<1e-7:return False,100.
  swing=current.normalized().rotation_difference(planned.normalized())
  mat=swing.to_matrix().to_4x4()@bone.matrix;mat.translation=bone.head.copy()
  bone.matrix=mat;update()
 return True,(rig.pose.bones[chain[-1]].head-target).length
def ease(f):f=max(0,min(1,f));return f*f*(3-2*f)
def sample_pose(scene,rigs,clip,phase):
 for rig in rigs:
  action=next(a for a in bpy.data.actions if a.name==clip+'_'+rig.name)
  rig.animation_data.use_nla=False;rig.animation_data.action=action
 a=rigs[0].animation_data.action
 begin,end=map(float,a.frame_range)
 frame=begin+(end-begin)*phase
 scene.frame_set(int(frame),subframe=frame-int(frame));update()
 return {r.name:{b.name:b.matrix_basis.copy() for b in r.pose.bones} for r in rigs}
def blend_matrix(a,b,t):
 al,ar,asc=a.decompose();bl,br,bsc=b.decompose()
 from mathutils import Matrix
 return Matrix.LocRotScale(al.lerp(bl,t),ar.slerp(br,t),asc.lerp(bsc,t))
