"""Review-only pose study using the existing rig and independent saddle.
This resident is only a fit/animation stand-in, not the final companion.
No production scene or data, and no actual gameplay or combat.
"""
import bpy,sys,pathlib,json,math,os,numpy as np
from mathutils import Vector,Matrix,Quaternion
from mathutils.bvhtree import BVHTree
horse_path,gear_path,rider_path,out,src=map(pathlib.Path,sys.argv[sys.argv.index('--')+1:]);out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
def load(p):
 before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(p));return [o for o in bpy.data.objects if o not in before]
horse_objects=load(horse_path);horse_rig=next(o for o in horse_objects if o.type=='ARMATURE');horse_body=next(o for o in horse_objects if o.type=='MESH' and o.name.startswith('Bay_Horse_Body'))
idle_action=next(a for a in bpy.data.actions if "walk" in a.name.lower())
walk_end=round(float(idle_action.frame_range[1]-idle_action.frame_range[0]))+1
assert walk_end>=20 and walk_end<=120
def clear_pose(rig):
 rig.animation_data_clear()
 for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)
 bpy.context.view_layer.update()
clear_pose(horse_rig)
gear=load(gear_path)
riders=load(rider_path);rig=next(o for o in riders if o.type=='ARMATURE');clear_pose(rig)
for o in riders:
 if o.type!='MESH':continue
 n=o.name.lower();hide=(n.startswith('outfit0') and not n.startswith('outfit02_')) or 'long_folded_robe' in n or 'wrapped_linen_pleat' in n or n.startswith('icosphere') or n=='woven_trousers'
 o.hide_render=hide;o.hide_viewport=hide
for o in horse_objects:
 if o.name.lower().startswith('icosphere'):o.hide_render=True
# The existing resident's trousers are deliberately cropped below the robe.
# A mounted study needs a complete, modest new tailored trouser mesh using
# the same licensed helper geometry, bone names and adult source morphology.
assert (src/'base.obj').is_file()
verts=[];uvs=[];faces={};group=''
for line in (src/'base.obj').open():
 if line.startswith('v '):verts.append(tuple(map(float,line.split()[1:4])))
 elif line.startswith('vt '):uvs.append(tuple(map(float,line.split()[1:3])))
 elif line.startswith('g '):group=line.split(maxsplit=1)[1].strip()
 elif line.startswith('f '):faces.setdefault(group,[]).append([tuple(int(i)-1 for i in x.split('/')[:2]) for x in line.split()[1:]])
v=np.asarray(verts,dtype=float)
def delta(name):
 d=np.zeros_like(v)
 for line in (src/name).open():
  t=line.split()
  if len(t)==4 and t[0].isdigit():d[int(t[0])]=list(map(float,t[1:]))
 return d
adult=delta('adult-male.target');v+=adult;head_blend=np.clip((v[:,1]-14.9)/.65,0,1)*.29
v+=(delta('adult-age.target')-adult)*head_blend[:,None];v+=.21*delta('head-square.target')+.24*delta('chin-shape.target')+.20*delta('brow-lower.target')
ground=min(v[i][1] for f in faces['body'] for i,_ in f);v=np.column_stack((v[:,0]*.1,-v[:,2]*.1,(v[:,1]-ground)*.1))
weights={}
for name,rows in json.loads((src/'default_weights.mhw').read_text())['weights'].items():
 if name in rig.data.bones:
  for index,value in rows:weights.setdefault(index,[]).append((name,float(value)))
selected=[f for f in faces['helper-tights'] if np.max(v[[i for i,_ in f],2])<1.045 and np.min(v[[i for i,_ in f],2])>.10]
indices=sorted({i for f in selected for i,_ in f});lookup={i:j for j,i in enumerate(indices)}
points=[]
for i in indices:
 x,y,z=v[i];fold=1+.016*math.sin(math.atan2(y+.02,x)*9+z*13)
 points.append((x*1.038*fold,-.02+(y+.02)*1.045*fold,z))
mesh=bpy.data.meshes.new('Review_Full_Mounted_Trousers');mesh.from_pydata(points,[],[[lookup[i] for i,_ in f] for f in selected]);mesh.update();pants=bpy.data.objects.new('Review_Full_Mounted_Trousers',mesh);bpy.context.scene.collection.objects.link(pants)
old_pants=next(o for o in riders if o.name.lower()=='woven_trousers');pants.data.materials.append(old_pants.data.materials[0]);uv=mesh.uv_layers.new(name='UVMap')
for poly,row in zip(mesh.polygons,selected):
 poly.use_smooth=True
 for li,(_,ui) in zip(poly.loop_indices,row):uv.data[li].uv=uvs[ui]
groups={}
for idx,i in enumerate(indices):
 items=sorted(weights.get(i,[('root',1)]),key=lambda pair:-pair[1])[:4];total=sum(w for _,w in items)
 assert total>0
 for name,w in items:
  if name not in groups:groups[name]=pants.vertex_groups.new(name=name)
  groups[name].add([idx],w/total,'REPLACE')
mod=pants.modifiers.new('Measured_Remapped_Rig','ARMATURE');mod.object=rig;pants.parent=rig;riders.append(pants)
print('Complete mounted trousers',len(points),'vertices',len(selected),'faces; concealed anatomy not exported')
rig.location=Vector((0,.135,.825));bpy.context.view_layer.update()
def update():bpy.context.view_layer.update()
def point(n):return rig.pose.bones[n].head.copy()
def aim(n,direction):
 b=rig.pose.bones[n];direction=Vector(direction)
 if direction.length<1e-8:return
 current=(b.tail-b.head).normalized();delta=current.rotation_difference(direction.normalized());m=delta.to_matrix().to_4x4()@b.matrix;m.translation=b.head.copy();b.matrix=m;b.location=(0,0,0);b.scale=(1,1,1);update()
def chain(names,target,pole):
 a,b,c,d=[rig.pose.bones[n] for n in names];start=a.head.copy();l1=a.bone.length+b.bone.length;l2=c.bone.length+d.bone.length
 ray=Vector(target)-start;dist=ray.length
 assert abs(l1-l2)+.001<dist<l1+l2-.001,(names[0],dist,l1,l2)
 axis=ray.normalized();bend=Vector(pole)-axis*Vector(pole).dot(axis);assert bend.length>1e-5;bend.normalize();along=(l1*l1+dist*dist-l2*l2)/(2*dist);mid=start+axis*along+bend*math.sqrt(max(0,l1*l1-along*along))
 for n in names[:2]:aim(n,mid-point(n))
 for n in names[2:]:aim(n,Vector(target)-point(n))
 return float((rig.pose.bones[names[-1]].tail-target).length)
world_to_rider=rig.matrix_world.inverted()
def solve_pose(foot_x,foot_z,pole_y,root_z=.825):
 rig.location.z=root_z;update();world_to_rider=rig.matrix_world.inverted()
 clear_pose(rig);results={}
 for side,sign in [('L',1),('R',-1)]:
  foot_world=Vector((sign*foot_x,.10,foot_z));hand_world=Vector((sign*.16,-.25,1.88))
  foot=world_to_rider@foot_world;hand=world_to_rider@hand_world
  leg_names=[n+'.'+side for n in ['upperleg01','upperleg02','lowerleg01','lowerleg02']]
  arm_names=[n+'.'+side for n in ['upperarm01','upperarm02','lowerarm01','lowerarm02']]
  results['leg_'+side]=chain(leg_names,foot,(sign*1.0,pole_y,0));aim('foot.'+side,(0,-1,-.12))
  results['arm_'+side]=chain(arm_names,hand,(sign*.80,.40,-.50));aim('wrist.'+side,(0,-1,-.10))
  # Actual virtual hand rig: rotate palm inward along the forearm axis;
  # flex the anatomical joints progressively around one measured bend axis.
  wb=rig.pose.bones['wrist.'+side];axis=(wb.tail-wb.head).normalized()
  index=point('finger2-1.'+side);little=point('finger5-1.'+side)
  forward=((index+little)*.5-point('wrist.'+side)).normalized()
  palm=(index-little).cross(forward).normalized()
  if palm.x*sign>0:palm=-palm
  wanted=Vector((-sign,0,-.20));wanted-=axis*wanted.dot(axis);palm-=axis*palm.dot(axis)
  if palm.length>1e-6 and wanted.length>1e-6:
   palm.normalize();wanted.normalize()
   angle=math.atan2(axis.dot(palm.cross(wanted)),palm.dot(wanted))
   m=Quaternion(axis,angle).to_matrix().to_4x4()@wb.matrix;m.translation=wb.head.copy();wb.matrix=m;wb.location=(0,0,0);wb.scale=(1,1,1);update()
  index=point('finger2-1.'+side);little=point('finger5-1.'+side)
  forward=((index+little)*.5-point('wrist.'+side)).normalized()
  palm=(index-little).cross(forward).normalized()
  if palm.x*sign>0:palm=-palm
  bend=forward.cross(palm).normalized()
  for digit in range(2,6):
   for seg,angle in [(1,.48),(2,.67),(3,.40)]:
    name=f'finger{digit}-{seg}.{side}'
    bone=rig.pose.bones[name];direction=(bone.tail-bone.head).normalized()
    aim(name,Quaternion(bend,angle+.025*(digit-2))@direction)
  for seg in range(1,4):
   name=f'finger1-{seg}.{side}';bone=rig.pose.bones[name];direction=(bone.tail-bone.head).normalized()
   aim(name,direction+palm*(.14+.04*seg)+(index-bone.head).normalized()*.28)
 update();return results

def bvh(obj):
 dep=bpy.context.evaluated_depsgraph_get();ev=obj.evaluated_get(dep);mesh=ev.to_mesh()
 try:
  mesh.calc_loop_triangles();p=[ev.matrix_world@x.co for x in mesh.vertices];tris=[tuple(t.vertices) for t in mesh.loop_triangles]
  return BVHTree.FromPolygons(p,tris,all_triangles=True),p,tris
 finally:ev.to_mesh_clear()
horse_tree,_,_=bvh(horse_body)
visible=[o for o in riders if o.type=='MESH' and not o.hide_render and not o.name.lower().startswith('anatomical_beard')]
def inspect_contacts(objects):
 records={}
 for o in objects:
  tree,p,tris=bvh(o);overlaps=tree.overlap(horse_tree)
  if overlaps:
   centers=[sum((p[i] for i in tris[j]),Vector())/3.0 for j,_ in overlaps]
   records[o.name]={'count':len(overlaps),'bounds':[[round(min(v[i] for v in centers),3),round(max(v[i] for v in centers),3)] for i in range(3)]}
 return records
samples=[];best=None
pants_boots=[o for o in visible if 'trousers' in o.name.lower() or 'boot' in o.name.lower() or 'sole' in o.name.lower()]
for root_z in [.765,.785,.805,.825]:
 for foot_x,foot_z in [(.44,1.02),(.46,1.02),(.48,1.02),(.50,1.02),(.46,1.06),(.48,1.06),(.50,1.06)]:
  for pole_y in [-.60,-.25]:
   try:errors=solve_pose(foot_x,foot_z,pole_y,root_z)
   except AssertionError as e:samples.append({'target':[foot_x,foot_z,pole_y,root_z],'unreachable':str(e)});continue
   contacts=inspect_contacts(visible);count=sum(q['count'] for q in contacts.values())
   samples.append({'target':[foot_x,foot_z,pole_y,root_z],'contacts':contacts,'count':count,'max_endpoint_error':max(errors.values())})
   key=(count,root_z,abs(foot_x-.44)+abs(foot_z-1.02))
   if best is None or key<best[0]:best=(key,(foot_x,foot_z,pole_y,root_z))
assert best is not None
results=solve_pose(*best[1]);contacts=inspect_contacts(visible)
# Place virtual bronze foot-rests against the measured deformed boot sole.
# Original loose loops are removed; new fitted display geometry is generated.
# This is a screen art prop only, not real riding instructions.
def make_tube(name,points,radius,mat,cyclic=False):
 curve=bpy.data.curves.new(name,'CURVE');curve.dimensions='3D';curve.resolution_u=1;curve.bevel_depth=radius;curve.bevel_resolution=1
 sp=curve.splines.new('POLY');sp.points.add(len(points)-1);sp.use_cyclic_u=cyclic
 for a,b in zip(sp.points,points):a.co=(*b,1)
 obj=bpy.data.objects.new(name,curve);bpy.context.scene.collection.objects.link(obj);curve.materials.append(mat)
 return obj
sole_pts=[]
for ob in pants_boots:
 if 'sole' in ob.name.lower() or 'boot' in ob.name.lower():
  tree,pts,tris=bvh(ob);sole_pts+=pts
assert sole_pts
fit=[]
for sign in [-1,1]:
 candidate=[p for p in sole_pts if p.x*sign>.30]
 assert candidate
 low=min(p.z for p in candidate)
 base=[p for p in candidate if p.z<=low+.032]
 x=sum(p.x for p in base)/len(base);y=sum(p.y for p in base)/len(base)
 # Broad visual bottom rail below the actual boot rather than a dangling ring.
 old_ring=next(o for o in gear if o.name=='Review_Bronze_Stirrup_'+str(sign))
 old_strap=next(o for o in gear if o.name=='Review_Stirrup_Straps_'+str(sign))
 metal=old_ring.data.materials[0];leather=old_strap.data.materials[0];old_ring.hide_render=True;old_strap.hide_render=True
 pts=[(x,y+.095,low-.009),(x,y-.095,low-.009),(x,y-.096,low+.045),(x,y-.064,low+.13),(x,y,low+.17),(x,y+.064,low+.13),(x,y+.096,low+.045)]
 make_tube("Fitted_Review_Footrest_"+str(sign),pts,.010,metal,True)
 oldpts=[old_strap.matrix_world@v.co for v in old_strap.data.vertices]
 top=max(oldpts,key=lambda p:p.z)
 make_tube("Fitted_Review_DecorativeStrap_"+str(sign),[tuple(top),(sign*.30,.10,top.z-.15),(x,y,low+.17)],.014,leather)
 fit.append({"side":sign,"sole_min_z":low,"rail_z":low-.009,"measured_sole_vertices":len(base),"center":[x,y]})
# Decorative head/hand links for the 3D display. No physical equipment
# specification: trace actual mesh surfaces to avoid floating visual straps.
bridle=[]
horse_material=next(o for o in gear if o.name=='Review_Stirrup_Straps_1').data.materials[0]
for section_y in [-1.435,-1.175]:
 tree,verts,tri=bvh(horse_body)
 section=[p for p in verts if abs(p.y-section_y)<.025 and p.z>1.45]
 if not section:continue
 center=Vector((0,section_y,(min(p.z for p in section)+max(p.z for p in section))*.5))
 ring=[]
 for k in range(48):
  angle=math.tau*k/48;direction=Vector((math.cos(angle),0,math.sin(angle)))
  hit=horse_tree.ray_cast(center+direction*.55,-direction,.55)[0]
  if hit is not None:ring.append(tuple(hit+direction*.009))
 if len(ring)==48:
  make_tube('Review_visual_head_band_'+str(section_y),ring,.008,horse_material,True)
  bridle.append(len(ring))
grips=[];rein_objects=[]
for side,sign in [('L',1),('R',-1)]:
 index=rig.pose.bones['finger2-2.'+side];thumb=rig.pose.bones['finger1-3.'+side]
 grip=rig.matrix_world@((index.head+thumb.tail)*.5)
 # Derive a decorative connection point on the actual horse head and
 # place the visual strand outside the sampled head/neck geometry.
 hy=-1.36;hz=1.72;direction=Vector((-sign,0,0))
 attach=horse_tree.ray_cast(Vector((sign*.8,hy,hz)),direction,.8)[0]
 if attach is None:
  hz=1.82;attach=horse_tree.ray_cast(Vector((sign*.8,hy,hz)),direction,.8)[0]
 if attach is None:continue
 attach.x+=sign*.014
 points=[tuple(attach)]
 for k in range(1,24):
  t=k/24;p=attach.lerp(grip,t);p.z-=.11*math.sin(math.pi*t)
  hit=horse_tree.ray_cast(Vector((sign*.80,p.y,p.z)),direction,.80)[0]
  if hit is not None:p.x=sign*max(sign*p.x,sign*hit.x+.025)
  points.append(tuple(p))
 points.append(tuple(grip))
 rein_objects.append((side,make_tube("Review_animated_link_"+side,points,.004,horse_material)))
 grips.append({"side":side,"actual_hand_anchor":list(grip),"actual_head_anchor":list(attach),"link_points":len(points)})
# Actual virtual assembly. Retain the independently authored rider's
# skinned pose; bind the rider mount and saddle to the measured horse skeleton.
# All geometry remains 3D; the original horse Idle animation is kept.
assert len(rein_objects)==2 and not contacts
def parent_bone(obj,bone):
 update();old=obj.matrix_world.copy();obj.parent=horse_rig;obj.parent_type='BONE';obj.parent_bone=bone
 obj.matrix_world=old;update()
 return float((obj.matrix_world.translation-old.translation).length)
def mesh_object(obj):
 if obj.type=='MESH':return obj
 bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
 bpy.ops.object.convert(target='MESH');return bpy.context.object
old_rider=rig.matrix_world.copy()
mount_error=parent_bone(rig,'Spine')
assert mount_error<1e-5
gear_nodes=[]
rein_ids={obj.name for _,obj in rein_objects}
# All visible authored saddle meshes and new curve props are separate nodes.
for obj in list(bpy.context.scene.objects):
 if obj==rig or obj==horse_rig or obj in riders or obj in horse_objects or obj.hide_render:continue
 if obj.type not in ('MESH','CURVE'):continue
 if not (obj.name.startswith('Review_') or obj.name.startswith('Fitted_Review_')):continue
 if obj.name in rein_ids:continue
 obj=mesh_object(obj)
 bone='Head' if 'head_band' in obj.name else 'Spine'
 assert parent_bone(obj,bone)<1e-5
 gear_nodes.append(obj)
rein_meshes=[]
for side,obj in rein_objects:
 obj=mesh_object(obj);old=obj.matrix_world.copy();obj.parent=horse_rig;obj.matrix_world=old
 # Skin a thin decorative strand continuously between the actual horse
 # head and the rider root, which follows the horse spine bone.
 groups={k:obj.vertex_groups.new(name=k) for k in ['Head','Neck3','Neck2','Spine']}
 for vert in obj.data.vertices:
  world=old@vert.co;t=max(0,min(1,(world.y+1.36)/(.973)))
  weights=[]
  if t<.30:weights=[('Head',1-t/.30),('Neck3',t/.30)]
  elif t<.62:weights=[('Neck3',1-(t-.30)/.32),('Neck2',(t-.30)/.32)]
  else:weights=[('Neck2',1-(t-.62)/.38),('Spine',(t-.62)/.38)]
  # Last vertices around the measured hand anchor must follow the mount.
  if t>.95:weights=[('Spine',1.0)]
  for k,w in weights:
   if w>1e-7:groups[k].add([vert.index],float(w),'REPLACE')
 mod=obj.modifiers.new('Review_Skinned_Animated_Link','ARMATURE');mod.object=horse_rig
 gear_nodes.append(obj);rein_meshes.append((side,obj))
head_rest=horse_rig.matrix_world@horse_rig.pose.bones['Head'].matrix
spine_rest=horse_rig.matrix_world@horse_rig.pose.bones['Spine'].matrix
# Bake the rig's approved virtual mounted posture plus a small independent
# head glance. Hands, feet and torso remain locked to their fitted grips.
bpy.context.scene.render.fps=30
posed={b.name:b.matrix_basis.copy() for b in rig.pose.bones}
rider_idle=bpy.data.actions.new('MountedWalk_Rider')
rig.animation_data_create();rig.animation_data.action=rider_idle
for frame in sorted({1,walk_end,*[round(1+(walk_end-1)*k/4) for k in range(1,4)]}):
 for bone in rig.pose.bones:
  bone.rotation_mode='QUATERNION';bone.matrix_basis=posed[bone.name]
  if bone.name=='head':
   yaw=.040*math.sin((frame-1)/(walk_end-1)*math.tau)
   bone.rotation_quaternion=bone.rotation_quaternion@Quaternion((0,0,1),yaw)
  bone.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=bone.name)
  bone.keyframe_insert(data_path='location',frame=frame,group=bone.name)
  bone.keyframe_insert(data_path='scale',frame=frame,group=bone.name)
for fc in rider_idle.fcurves:
 for k in fc.keyframe_points:k.interpolation='LINEAR'
rig.animation_data.action=None
t=rig.animation_data.nla_tracks.new();t.name='MountedWalk';t.strips.new('MountedWalk',1,rider_idle)
horse_rig.animation_data_create();horse_rig.animation_data.action=None
t=horse_rig.animation_data.nla_tracks.new();t.name='MountedWalk';t.strips.new('MountedWalk',1,idle_action)
report_samples=[]
for frame in sorted({round(1+(walk_end-1)*k/8) for k in range(9)}):
 bpy.context.scene.frame_set(frame);update()
 horse_tree,_,_=bvh(horse_body)
 collisions=inspect_contacts(visible)
 endpoints=[]
 for side,obj in rein_meshes:
  idx=rig.pose.bones['finger2-2.'+side];th=rig.pose.bones['finger1-3.'+side]
  grip=rig.matrix_world@((idx.head+th.tail)*.5)
  tree,points,tris=bvh(obj)
  endpoint_error=min((p-grip).length for p in points)
  head_anchor=Vector(next(g['actual_head_anchor'] for g in grips if g['side']==side))
  expected_head=(horse_rig.matrix_world@horse_rig.pose.bones['Head'].matrix@head_rest.inverted())@head_anchor
  mouth_gap=min((p-expected_head).length for p in points)
  endpoints.append({"side":side,"hand_visual_link_gap_m":float(endpoint_error),"head_visual_link_gap_m":float(mouth_gap)})
 footprints=[]
 for record in fit:
  sign=record['side'];rail=Vector((record['center'][0],record['center'][1],record['rail_z']))
  expected=(horse_rig.matrix_world@horse_rig.pose.bones['Spine'].matrix@spine_rest.inverted())@rail
  boot_points=[]
  for ob in pants_boots:
   if 'boot' in ob.name.lower() or 'sole' in ob.name.lower():
    _,points,_=bvh(ob);boot_points.extend(p for p in points if p.x*sign>.25)
  footprints.append(float(min((p-expected).length for p in boot_points)))
 report_samples.append({"frame":frame,"rider_horse_contacts":collisions,"endpoints":endpoints,"foot_rest_gaps_m":footprints,
 "head_matrix":[list(row) for row in (horse_rig.matrix_world@horse_rig.pose.bones['Head'].matrix)]})
head_motion=max(float(np.max(np.abs(np.asarray(r['head_matrix'])-np.asarray(report_samples[0]['head_matrix'])))) for r in report_samples)
numeric=head_motion>1e-4 and all(not row['rider_horse_contacts'] and all(e['hand_visual_link_gap_m']<.025 and e['head_visual_link_gap_m']<.025 for e in row['endpoints']) and max(row['foot_rest_gaps_m'])<.045 for row in report_samples)
report={'review_only':True,'visual_approved':False,'rider_test_asset_is_not_final_hero':True,'selected_virtual_targets':best[1],
 'static_horse_surface_intersections':contacts,'static_numeric_pass':not contacts,'mounted_walk_animation_samples':report_samples,
 'bone_parent_error_m':mount_error,'head_motion_matrix_delta':head_motion,'rider_bone_count':len(rig.data.bones),'horse_bone_count':len(horse_rig.data.bones),
 'actual_animated_skin_and_gear':True,'numeric_clearance_pass':numeric,'notes':'review-only mounted walk animation; live gameplay and visual approval still separate'}
(out/'mounted-walk-review.json').write_text(json.dumps(report,indent=2));print('MOUNTED ANIMATION FIT',json.dumps(report),flush=True)
# Export the genuine combined rig and geometry only after actual motion checks.
# No debug spheres, hidden old outfit, test ground, camera or lights enter the GLB.
if numeric:
 # Bone display helper meshes are not game geometry. Both imported rigs
 # carry an Icosphere custom shape; glTF may otherwise include that mesh
 # even though it is unselected and hidden in Blender's render.
 for armature in (horse_rig,rig):
  for bone in armature.pose.bones:bone.custom_shape=None
 export_riders=[o for o in riders if o.type=='MESH' and not o.hide_render and not o.name.lower().startswith('icosphere')]
 for obj in list(bpy.data.objects):
  if obj.name.lower().startswith('icosphere'):bpy.data.objects.remove(obj,do_unlink=True)
 bpy.context.scene.frame_set(1);update()
 bpy.ops.object.select_all(action='DESELECT')
 for obj in [horse_rig,horse_body,rig,*export_riders,*gear_nodes]:
  if obj.hide_render:continue
  obj.select_set(True)
 bpy.context.view_layer.objects.active=horse_rig
 bpy.ops.export_scene.gltf(filepath=str(out/'mounted_companion_walk_review.glb'),export_format='GLB',use_selection=True,
  export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_yup=True,export_vertex_color='NONE')
 print('MOUNTED_WALK_GLB_EXPORTED',flush=True)
 if os.environ.get('LOTV_ART_NO_BLENDER_RENDER')=='1':sys.exit(0)
else:
 print("REVIEW MOUNTED IDLE FAILED: no combined GLB accepted",flush=True)
 if os.environ.get("LOTV_ART_NO_BLENDER_RENDER")=="1":raise RuntimeError("Mounted animated geometry gate failed")

scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=40;scene.cycles.use_denoising=False;scene.render.threads_mode='FIXED';scene.render.threads=4;scene.render.resolution_x=900;scene.render.resolution_y=870;scene.render.resolution_percentage=100;scene.world.color=(.23,.23,.23);scene.view_settings.view_transform='AgX'
def look(obj,target):obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
for name,pos,power,size in [('Key',(-3,-4,4),600,3),('Fill',(3,-1,3),340,3),('Rim',(0,3,4),350,2.5)]:
 data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;ob=bpy.data.objects.new(name,data);scene.collection.objects.link(ob);ob.location=pos;look(ob,(0,0,1))
m=bpy.data.materials.new('Neutral ground');m.diffuse_color=(.16,.16,.16,1);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.025));bpy.context.object.data.materials.append(m)
cd=bpy.data.cameras.new('Review camera');cam=bpy.data.objects.new('Review camera',cd);scene.collection.objects.link(cam);scene.camera=cam;cd.type='ORTHO'
for n,pos,target,scale,frame in [('mounted-idle-side',(5,0,2.3),(0,-.1,1.50),3.65,1),('mounted-idle-three-quarter',(4,-4,3.1),(0,-.1,1.55),3.5,49)]:
 scene.frame_set(frame);update();cam.location=pos;look(cam,target);cd.ortho_scale=scale;scene.render.filepath=str(out/(n+'.png'));bpy.ops.render.render(write_still=True);print('RENDERED',n)
