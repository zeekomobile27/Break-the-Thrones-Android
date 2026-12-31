"""Review-only period-inspired saddle fitted to actual licensed estate horse.
No horse geometry edits and no gameplay integration. Real closed cloth/leather
meshes with sampled back and torso support, for a future mounted companion.
"""
import math,bpy,sys,pathlib,json,os,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
args=sys.argv[sys.argv.index('--')+1:];horse_path,outdir,cache=map(pathlib.Path,args);outdir.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(horse_path))
body=next(o for o in bpy.context.scene.objects if o.type=='MESH' and o.name.startswith('Bay_Horse_Body'))
verts=[tuple(body.matrix_world@v.co) for v in body.data.vertices];faces=[tuple(p.vertices) for p in body.data.polygons]
tree=BVHTree.FromPolygons(verts,faces,all_triangles=False)
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
for ob in bpy.context.scene.objects:
 if ob.name=='Icosphere':ob.hide_render=True

def mat(name,color,rough,metal=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;return m
leather=mat('Saddle_Tanned_Dark_Leather',(.055,.020,.008),.88)
edge=mat('Saddle_Hide_Binding',(.037,.012,.005),.90)
cloth=mat('Saddle_Pad_Woven_Ochre',(.11,.061,.024),.93)
trim=mat('Saddle_Pad_Woven_Indigo',(.018,.034,.041),.93)
thread=mat('Saddle_Seam_Flax',(.43,.30,.15),.9)
metal=mat('Saddle_Dull_Burnished_Bronze',(.27,.18,.075),.52,.7)
# Actual pinned CC0 linen and leather normal from the project's licensed
# source cache, exported as glTF textures rather than Blender-only nodes.

# Explicit fallback for the persistent review checkout layout.
assert cache.is_dir()
assert cache.is_dir(),cache

def normal_texture(m,path,strength):
 nt=m.node_tree;b=nt.nodes['Principled BSDF'];im=bpy.data.images.load(str(path),check_existing=True);im.colorspace_settings.name='Non-Color'
 n=nt.nodes.new('ShaderNodeTexImage');n.image=im;nm=nt.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=strength;nt.links.new(n.outputs['Color'],nm.inputs['Color']);nt.links.new(nm.outputs['Normal'],b.inputs['Normal'])
raw=bpy.data.images.load(str(cache/'rough_linen_diff.jpg'),check_existing=False);raw.scale(512,512);pixels=np.empty(512*512*4,dtype=np.float32);raw.pixels.foreach_get(pixels);pixels=pixels.reshape(512,512,4);grain=np.clip(pixels[:,:,:3].mean(axis=2)/max(.01,float(pixels[:,:,:3].mean())),.65,1.40)
for m,tint in [(cloth,(.36,.24,.15)),(trim,(.14,.24,.27))]:
 if os.environ.get('LOTV_REVIEW_MASKED_KNIGHT')=='1':tint=(.22,.15,.105) if m==cloth else (.20,.057,.045)
 im=bpy.data.images.new(m.name+'_woven_diffuse',width=512,height=512,alpha=True);arr=np.ones((512,512,4),np.float32);arr[:,:,:3]=np.clip(grain[:,:,None]*np.array(tint),0,1);im.pixels.foreach_set(arr.ravel());im.filepath_raw=str(outdir/(im.name+'.png'));im.file_format='PNG';im.save();im.pack()
 nt=m.node_tree;b=nt.nodes['Principled BSDF'];image_node=nt.nodes.new('ShaderNodeTexImage');image_node.image=im;nt.links.new(image_node.outputs['Color'],b.inputs['Base Color']);normal_texture(m,cache/'rough_linen_nor_gl.jpg',.38)
for m in [leather,edge]:normal_texture(m,cache/'brown_leather_nor_gl.jpg',.33)

def z_at(x,y):
 h=tree.ray_cast(Vector((x,y,3)),Vector((0,0,-1)),3)[0]
 return None if h is None else h.z

def max_width(y):
 for i in range(125,80,-1):
  w=i*.002
  if z_at(w,y) is not None and z_at(-w,y) is not None:return w-.006
 raise RuntimeError(('no saddle back coverage',y))
objects=[];support=[]
def closed_grid(name,rows,cols,points_bottom,points_top,base_mat,edge_mat,pattern=None):
 n=rows*cols;v=points_bottom+points_top;f=[];mi=[]
 def add(face,index):f.append(face);mi.append(index)
 for i in range(rows-1):
  for j in range(cols-1):
   a=i*cols+j;b=a+1;c=a+cols+1;d=a+cols
   idx=pattern(i,j) if pattern else 0
   add((n+a,n+b,n+c,n+d),idx);add((d,c,b,a),0)
 perimeter=list(range(cols))+[i*cols+cols-1 for i in range(1,rows)]+[n-1-i for i in range(1,cols)]+[i*cols for i in range(rows-2,0,-1)]
 for a,b in zip(perimeter,perimeter[1:]+[perimeter[0]]):add((a,b,n+b,n+a),1)
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(v,[],f);mesh.update();o=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(o);mesh.materials.append(base_mat);mesh.materials.append(edge_mat)
 uv=mesh.uv_layers.new(name='UVMap')
 for poly,index in zip(mesh.polygons,mi):
  poly.material_index=index;poly.use_smooth=True
  for li in poly.loop_indices:
   vertex=mesh.loops[li].vertex_index%n;uv.data[li].uv=((vertex%cols)/(cols-1)*2.5,(vertex//cols)/(rows-1)*2.5)
 objects.append(o);return o
# Rounded woven underlay follows the horse's actual curved back, not a flat plane.
rows,cols=29,23;bot=[];top=[]
for i in range(rows):
 v=i/(rows-1)*2-1;y=.135+.38*v;w=max_width(y)*(.89+.10*math.sqrt(max(0,1-v*v)))
 for j in range(cols):
  u=j/(cols-1)*2-1;x=u*w;z=z_at(x,y);assert z is not None
  pad=.012+.002*math.sin(math.pi*(u+1)*.5)
  bot.append((x,y,z+.008));top.append((x,y,z+.008+pad));support.append(z+.008-z)
pad=closed_grid('Review_Saddle_Cloth_Pad',rows,cols,bot,top,cloth,trim,lambda i,j:1 if i in (0,1,rows-2) or j in (0,1,cols-2) else 0)
# Broad leather side saddle skirt with thin curved edge, under the padded seat.
rows,cols=23,19;bot=[];top=[]
for i in range(rows):
 v=i/(rows-1)*2-1;y=.14+.30*v;w=min(.205,max_width(y)*.86)*(.88+.12*math.sqrt(max(0.,1-v*v)))
 for j in range(cols):
  u=j/(cols-1)*2-1;x=u*w;z=z_at(x,y);assert z is not None
  bot.append((x,y,z+.026));top.append((x,y,z+.038+.004*(1-u*u)))
skirt=closed_grid('Review_Saddle_Leather_Skirt',rows,cols,bot,top,leather,edge)
# Seat flattens the horse spine into a rounded padded saddle top with
# understated raised fore/rear ends; no contemporary sport saddle shape.
rows,cols=25,19;bot=[];top=[]
for i in range(rows):
 v=i/(rows-1)*2-1;y=.14+.245*v;w=.145*(.79+.21*math.sqrt(max(0.,1-v*v)));zc=z_at(0,y);assert zc is not None
 for j in range(cols):
  u=j/(cols-1)*2-1;x=u*w;z=z_at(x,y);assert z is not None
  rise=.047+.075*(abs(v)**3)+.012*(1-u*u)
  ztop=max(z+.057,zc+rise-.026*u*u)
  bot.append((x,y,z+.04));top.append((x,y,ztop))
seat=closed_grid('Review_Saddle_Padded_Seat',rows,cols,bot,top,leather,edge)
# Torso band fitted from radial ray measurements around the actual horse.
# This is a visual historical prop only; it is not a riding equipment guide.
rows,cols=5,65;bot=[];top=[];gaps=[]
for i in range(rows):
 y=-.065+.085*i/(rows-1);c=Vector((0,y,1.325))
 for j in range(cols):
  a=2*math.pi*j/(cols-1);u=Vector((math.cos(a),0,math.sin(a)))
  hit=tree.ray_cast(c+u*.70,-u,.70)[0]
  assert hit is not None,('girth missed surface',i,j)
  p=hit+u*.008;q=hit+u*.019;bot.append(tuple(p));top.append(tuple(q));gaps.append((p-hit).length)
girth=closed_grid('Review_Woven_Girth_Band',rows,cols,bot,top,edge,thread)
# Tactile stitched outer saddle edge, closed curves converted to real mesh.
def tube(name,pts,r,material,cyclic=False):
 curve=bpy.data.curves.new(name,'CURVE');curve.dimensions='3D';curve.resolution_u=1;curve.bevel_depth=r;curve.bevel_resolution=1
 sp=curve.splines.new('POLY');sp.points.add(len(pts)-1)
 for a,b in zip(sp.points,pts):a.co=(*b,1)
 sp.use_cyclic_u=cyclic;o=bpy.data.objects.new(name,curve);bpy.context.scene.collection.objects.link(o);curve.materials.append(material)
 bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o.select_set(False);objects.append(o);return o
# Two ornamental seat seam curves.
for side in (-1,1):
 points=[]
 for i in range(21):
  v=i/20*2-1;y=.14+.245*v;w=.145*(.79+.21*math.sqrt(max(0.,1-v*v)));u=.88*side;x=u*w
  z=max(z_at(x,y)+.057,z_at(0,y)+.047+.075*abs(v)**3+.012*(1-u*u)-.026*u*u)+.002
  points.append((x,y,z))
 tube('Review_Seat_Flax_Seam_'+str(side),points,.0023,thread)
 # Long narrow strap and a rounded bronze decorative stirrup loop. Real 3D
 # loop with finite thickness, placed away from the body; no rider yet.
 x=.292*side;z0=z_at(.19*side,.09)+.035
 tube('Review_Stirrup_Straps_'+str(side),[(.19*side,.09,z0),(x,.10,z0-.12),(x,.10,1.01),(x,.10,.91)],.016,leather)
 loop=[]
 for j in range(33):
  a=2*math.pi*j/32;loop.append((x,.10+.077*math.cos(a),.83+.092*math.sin(a)))
 tube('Review_Bronze_Stirrup_'+str(side),loop[:-1],.0125,metal,True)
# Review mesh bounds and geometry budget. The horse remains identical,
# gear nodes are distinct, rigid review objects and not yet animation-bound.
tris=0
for o in objects:
 o.data.calc_loop_triangles();tris+=len(o.data.loop_triangles)
assert tris<11000 and min(support)>.006 and min(gaps)>.007
print('PASS actual back rays',len(support),'actual torso band rays',len(gaps),'gear triangle count',tris)
report={'review_only':True,'horse_source':str(horse_path.name),'horse_body_vertices':len(verts),'back_ray_samples':len(support),'torso_samples':len(gaps),'gear_triangles':tris,'body_geometry_unchanged':True,'animated_binding_complete':False,'visual_approved':False}
(outdir/'saddle-review.json').write_text(json.dumps(report,indent=2))
# Gear-only GLB for review. Retain the original horse untouched; full scene
# is rendered separately. Numeric and aesthetic review precede any use.
bpy.ops.object.select_all(action='DESELECT')
for o in objects:o.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.export_scene.gltf(filepath=str(outdir/'saddle_review.glb'),export_format='GLB',use_selection=True,export_animations=False)
if os.environ.get('LOTV_ART_NO_BLENDER_RENDER')=='1':sys.exit(0)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=40;scene.cycles.use_denoising=False;scene.render.threads_mode='FIXED';scene.render.threads=4
scene.render.resolution_x=900;scene.render.resolution_y=700;scene.render.resolution_percentage=100;scene.world.color=(.23,.23,.23);scene.view_settings.view_transform='AgX'
def aim(obj,target):obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
for name,pos,power,size in [('Key',(-3,-4,4),600,3),('Fill',(3,-1,3),340,3),('Rim',(0,3,4),350,2.5)]:
 data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size;ob=bpy.data.objects.new(name,data);scene.collection.objects.link(ob);ob.location=pos;aim(ob,(0,0,1))
mat_ground=mat('Neutral_ground',(.16,.16,.16),.9);bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.025));bpy.context.object.data.materials.append(mat_ground)
cd=bpy.data.cameras.new('Review camera');cam=bpy.data.objects.new('Review camera',cd);scene.collection.objects.link(cam);scene.camera=cam;cd.type='ORTHO'
for name,pos,target,scale in [('horse-side',(5,0,2),(0,-.1,1.13),3.6),('saddle-detail',(3,-2,2.7),(0,.1,1.5),1.65)]:
 cam.location=pos;aim(cam,target);cd.ortho_scale=scale;scene.render.filepath=str(outdir/(name+'.png'));bpy.ops.render.render(write_still=True);print('RENDERED',name)
