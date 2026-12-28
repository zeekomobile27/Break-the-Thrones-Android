"""Historical male traveler, original outfit on licensed MakeHuman CC0 anatomy.
Base, adult morph, skeleton and skin weights from pinned MakeHuman assets.
The exported meshes omit all concealed body geometry and do not contain nudity.
Blender 4.3.2: blender -b -t 6 --python build_historical_avatar.py -- <assets-dir> <output-dir>
"""
import bpy, math, json, random, sys
import numpy as np
from mathutils import Vector,Quaternion
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:];src=Path(args[0]);out=Path(args[1]);out.mkdir(exist_ok=True,parents=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
rng=random.Random(1775)
# Parse the source OBJ preserving original indices (required for the morph and weights).
verts=[];uvs=[];faces={};group=''
for l in (src/'base.obj').open():
    if l.startswith('v '):verts.append(tuple(map(float,l.split()[1:4])))
    elif l.startswith('vt '):uvs.append(tuple(map(float,l.split()[1:3])))
    elif l.startswith('g '):group=l.split(maxsplit=1)[1].strip()
    elif l.startswith('f '):
        f=[tuple(int(i)-1 for i in x.split('/')[:2]) for x in l.split()[1:]]
        faces.setdefault(group,[]).append(f)
v=np.asarray(verts,dtype=float)
for l in (src/'adult-male.target').open():
    t=l.split()
    if len(t)==4 and t[0].isdigit():v[int(t[0])]+=list(map(float,t[1:]))
ground_y=min(v[i][1] for f in faces['body'] for i,_ in f)
v=np.column_stack((v[:,0]*.1,-v[:,2]*.1,(v[:,1]-ground_y)*.1))
sk=json.loads((src/'default.mhskel').read_text());w=json.loads((src/'default_weights.mhw').read_text())['weights']
def joint(n):return Vector(v[sk['joints'][n]].mean(axis=0))
arm=bpy.data.armatures.new('LOTV_human_anatomical_skeleton');rig=bpy.data.objects.new('LOTV_human_rig',arm);bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for n,b in sk['bones'].items():
    bone=arm.edit_bones.new(n);bone.head=joint(b['head']);bone.tail=joint(b['tail'])
    if bone.length<.0005:bone.tail.z+=.001
for n,b in sk['bones'].items():
    if b['parent']:arm.edit_bones[n].parent=arm.edit_bones[b['parent']]
    plane=sk['planes'].get(b.get('rotation_plane'))
    if plane:
        a,c,d=[joint(i) for i in plane];normal=(c-a).cross(d-a)
        if normal.length>.0001:arm.edit_bones[n].align_roll(normal.normalized())
bpy.ops.object.mode_set(mode='OBJECT')
# Material photographs not used: original deterministic albedo patterns + geometry.
def material(name,base,kind='plain',rough=.8,metal=0):
    m=bpy.data.materials.new(name);m.diffuse_color=(*base,1);m.use_nodes=True
    nodes=m.node_tree.nodes;links=m.node_tree.links;bs=nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*base,1);bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    if kind=='skin':
        bs.inputs['Subsurface Weight'].default_value=.085
        bs.inputs['Subsurface Radius'].default_value=(1,.38,.18)
        attr=nodes.new('ShaderNodeVertexColor');attr.layer_name='Complexion';links.new(attr.outputs['Color'],bs.inputs['Base Color'])
    noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value={'skin':150,'cloth':220,'leather':100,'plain':15}.get(kind,35);noise.inputs['Detail'].default_value=3
    bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.15 if kind=='skin' else .24;bump.inputs['Distance'].default_value=.0009 if kind=='skin' else .002
    links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    if kind!='skin':
        ramp=nodes.new('ShaderNodeValToRGB')
        for i,scale in [(0,.62),(1,1.45)]:ramp.color_ramp.elements[i].color=tuple(min(1,c*scale) for c in base)+(1,)
        links.new(noise.outputs['Fac'],ramp.inputs[0]);links.new(ramp.outputs['Color'],bs.inputs['Base Color'])
    return m
skin=material('Sun_warmed_skin',(.42,.218,.126),'skin',.69)
linen=material('Natural_handwoven_linen',(.53,.43,.28),'cloth',.91)
linen_light=material('Ivory_woven_headcloth',(.68,.59,.43),'cloth',.91)
ochre=material('Dyed_madder_wool',(.22,.046,.024),'cloth',.92)
dark=material('Dark_historic_leather',(.053,.025,.014),'leather',.83)
thread=material('Gold_ochre_embroidery',(.46,.25,.069),'cloth',.9)
black=material('Dark_beard_hair',(.015,.011,.007),'plain',.78)
sclera=material('Eye_sclera',(.62,.57,.46),'plain',.35)
iris=material('Warm_dark_iris',(.105,.05,.021),'plain',.42)
pupil=material('Pupil',(.004,.004,.003),'plain',.30)
bronze=material('Aged_bronze',(.22,.107,.038),'plain',.57,.72)
models=[]
weights_by_vert={}
for n,rows in w.items():
    for i,value in rows:weights_by_vert.setdefault(i,[]).append((n,value))
def skin_weights(obj,weightsets):
    groups={}
    for i,items in enumerate(weightsets):
        total=sum(value for _,value in items)
        if total<=0:items=[('root',1)];total=1
        for n,value in items:
            if n not in groups:groups[n]=obj.vertex_groups.new(name=n)
            groups[n].add([i],value/total,'REPLACE')
    mod=obj.modifiers.new('Anatomical_deformation','ARMATURE');mod.object=rig
    obj.parent=rig;models.append(obj)
def geometry(name,group,filter_function,ma,modify=lambda p:p,extra_material=None):
    data=[];selected=[]
    for f in faces[group]:
        pos=np.asarray([v[i] for i,_ in f])
        if filter_function(pos):selected.append(f)
    indices=sorted({i for f in selected for i,_ in f});lookup={i:k for k,i in enumerate(indices)}
    xyz=[tuple(modify(v[i].copy())) for i in indices]
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(xyz,[],[[lookup[i] for i,_ in f] for f in selected]);mesh.update()
    ob=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(ob);mesh.materials.append(ma)
    if extra_material:mesh.materials.append(extra_material)
    uv=mesh.uv_layers.new(name='UVMap')
    for poly,f in zip(mesh.polygons,selected):
        for li,(_,u) in zip(poly.loop_indices,f):uv.data[li].uv=uvs[u]
        poly.use_smooth=True
    skin_weights(ob,[weights_by_vert.get(i,[('root',1)]) for i in indices])
    return ob,indices
# Only exposed face, neck and hands. Concealed torso, abdomen and lower body faces
# are intentionally omitted rather than attempting to hide them behind clothing.
head_cut=1.485
body,body_indices=geometry('Exposed_face_neck_hands','body',
    lambda p: np.all((p[:,2]>head_cut) | ((np.abs(p[:,0])>.455)&(p[:,2]>1.02))),skin)
color=body.data.color_attributes.new(name='Complexion',type='FLOAT_COLOR',domain='POINT')
for i,j in enumerate(body_indices):
    x,y,z=v[j];c=np.array([.42,.227,.134])
    face=z>1.55
    if face:
        # Cheek, lips, under-eye and chin variation; continuous position based makeup.
        flush=math.exp(-((abs(x)-.048)/.036)**2-((z-1.635)/.038)**2)*math.exp(-((y+.105)/.065)**2)
        lips=math.exp(-(x/.036)**4-((z-1.605)/.012)**2)*math.exp(-((y+.136)/.028)**2)
        beardzone=math.exp(-((z-1.575)/.042)**2)*math.exp(-((y+.09)/.077)**2)
        c+=np.array([.046,-.017,-.018])*flush+np.array([-.032,-.064,-.035])*lips-np.array([.063,.039,.019])*beardzone
    c+=rng.uniform(-.009,.009)
    color.data[i].color=(*np.clip(c,.015,.8),1)
# Original garments shaped from the licensed continuous anatomical clothing helper(s).
# Tights cover the body and arms; long broad dress is generated from tailored skirt helper.
def robe_upper(p):
    x,y,z=p
    factor=1.045
    if abs(x)>.25:factor=1.018
    return (x*factor,y*1.07,z)
upper,_=geometry('Long_linen_tunic_and_sleeves','helper-tights',
    lambda p: np.all(p[:,2]>.90) and np.max(np.abs(p[:,0]))<.465,linen,robe_upper)
def skirt_fit(p):
    x,y,z=p
    # Keep body-matched waist but lessen native skirt width, add vertical folds.
    t=max(0,min(1,(1.05-z)/.77))
    angle=math.atan2(y+.02,x)
    fold=1+(.035+.025*t)*math.sin(14*angle+.75*math.sin(z*9))
    return (x*(.80+.12*t)*fold,(y+.015)*(.88+.1*t)*fold-.015,.26+(z-.13)*.92)
lower,_=geometry('Long_folded_robe_skirt','helper-skirt',
    lambda p: True,linen,skirt_fit)
# Undergarment/trousers and riding boots, no exposed lower skin.
trousers,_=geometry('Woven_trousers','helper-tights',
    lambda p: np.max(p[:,2])<1.01 and np.min(p[:,2])>.13,linen_light,
    lambda p:(p[0]*1.025,p[1]*1.035,p[2]))
# Vest uses torso of tights, sleeveless, fitted over upper cloth.
def vest_fit(p):
    x,y,z=p;return (x*1.09,y*1.17,z+.004)
vest,_=geometry('Sleeveless_madder_merchant_vest','helper-tights',
    lambda p: np.min(p[:,2])>1.03 and np.max(p[:,2])<1.43 and np.max(np.abs(p[:,0]))<.22,ochre,vest_fit)
def custom(name,verts,polys,ma,bindings):
    m=bpy.data.meshes.new(name);m.from_pydata(verts,[],polys);m.update();ob=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(ob);m.materials.append(ma)
    for f in m.polygons:f.use_smooth=True
    skin_weights(ob,bindings);return ob
def ring_mesh(name,profiles,ma,bone,segments=48,folds=0):
    points=[];polys=[]
    for j,(cx,cy,z,rx,ry,*rest) in enumerate(profiles):
        for k in range(segments):
            ang=2*math.pi*k/segments;f=1+(.02*math.sin(folds*ang+.33*j) if folds else 0)
            points.append((cx+rx*cos(ang)*f,cy+ry*sin(ang)*f,z))
    for j in range(len(profiles)-1):
        for k in range(segments):
            a=j*segments+k;b=j*segments+(k+1)%segments;polys.append((a,b,b+segments,a+segments))
    return custom(name,points,polys,ma,[[(bone,1)]]*len(points))
cos,sin=math.cos,math.sin
def tube_mesh(name,paths,rad,ma,bone,sides=8):
    vtx=[];polys=[]
    for i,p in enumerate(paths):
        p=Vector(p);d=Vector(paths[min(i+1,len(paths)-1)])-Vector(paths[max(i-1,0)])
        if d.length<1e-8:d=Vector((0,0,1))
        d.normalize();axis=Vector((0,0,1)) if abs(d.z)<.9 else Vector((1,0,0))
        u=d.cross(axis).normalized();q=d.cross(u).normalized()
        for j in range(sides):vtx.append(p+rad*(u*cos(j*2*math.pi/sides)+q*sin(j*2*math.pi/sides)))
    for i in range(len(paths)-1):
        for j in range(sides):polys.append((i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j))
    return custom(name,vtx,polys,ma,[[(bone,1)]]*len(vtx))
def ellipsoid(name,center,size,ma,bone):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,location=center);o=bpy.context.object;o.name=name;o.scale=size;bpy.ops.object.transform_apply(location=True,rotation=False,scale=True);o.data.materials.append(ma)
    for p in o.data.polygons:p.use_smooth=True
    skin_weights(o,[[(bone,1)]]*len(o.data.vertices));return o
# Real eyes within the anatomical orbital sockets.
for side,tag in [(1,'L'),(-1,'R')]:
    eyev=v[list({i for f in faces['helper-'+tag.lower()+'-eye'] for i,_ in f})];center=eyev.mean(axis=0)
    ellipsoid('Sclera_'+tag,center,(.014,.014,.014),sclera,'eye.'+tag)
    ellipsoid('Iris_'+tag,(center[0],center[1]-.0124,center[2]),(.0067,.0041,.0067),iris,'eye.'+tag)
    ellipsoid('Pupil_'+tag,(center[0],center[1]-.0154,center[2]),(.0032,.0015,.0032),pupil,'eye.'+tag)
# Waist cinch, brass clasp, shoulder bag, and garment edging.
ring_mesh('Wide_leather_sash',[(0,-.009,1.00,.174,.126),(0,-.009,1.035,.18,.13),(0,-.009,1.078,.181,.13),(0,-.009,1.092,.175,.124)],dark,'spine04',48,7)
ellipsoid('Forged_bronze_clasp',(0,-.143,1.046),(.042,.013,.029),bronze,'spine04')
ellipsoid('Handmade_leather_pouch',(.179,-.035,.992),(.071,.045,.086),dark,'spine04')
for s in (-1,1):
    tube_mesh('Vest_front_cord',[(s*.028,-.138,1.09),(s*.035,-.156,1.19),(s*.059,-.177,1.29),(s*.078,-.165,1.39)],.005,thread,'spine02',10)
    for k in range(5):
        z=1.125+k*.049;x=s*(.050+.008*k);y=-.144-.023*(k/4)
        tube_mesh('Wool_embroidered_geometric_detail',[(x,y,z),(x+s*.024,y-.003,z+.019),(x+s*.049,y+.004,z)],.0028,thread,'spine02',6)
# Fitted soft boots over the real ankle positions.
for side,L in [(1,'L'),(-1,'R')]:
    x=side*.19
    ring_mesh('Stitched_leather_boot_'+L,[(x,-.008,.075,.058,.095),(x,-.017,.13,.065,.069),(x,-.015,.22,.065,.059),(x,-.012,.32,.072,.061)],dark,'lowerleg02.'+L,36,5)
    ellipsoid('Leather_boot_toe_'+L,(x,-.092,.062),(.065,.13,.056),dark,'foot.'+L)
    ellipsoid('Layered_sole_'+L,(x,-.090,.025),(.067,.132,.021),dark,'foot.'+L)
# Historical wrapped cloth. Continuous sculpted turns rather than a stack of spheres.
centerx,centery=0,-.042
ring_mesh('Folded_headwrap',[(0,-.035,1.705,.086,.10),(0,-.035,1.737,.094,.102),(0,-.035,1.770,.096,.101),(0,-.035,1.81,.073,.082),(0,-.035,1.825,.028,.038)],linen_light,'head',64,7)
for layer in range(5):
    points=[]
    for i in range(97):
        a=2*math.pi*i/96;rad=.093-.002*layer
        points.append((rad*cos(a),centery+rad*1.06*sin(a),1.72+layer*.016+.010*sin(a+layer*.9)))
    tube_mesh('Wrapped_linen_pleat',points,.0085,linen_light,'head',8)
# Hanging rear cloth, original folded geometry (covers the nape)
ring_mesh('Headwrap_tail',[(.015,.057,1.40,.052,.015),(.008,.061,1.55,.062,.015),(0,.043,1.704,.075,.020)],linen_light,'head',32,6)
# Beard follicles on actual anatomical mesh. Build one combined beard mesh
# from varied tapered strands following face geometry, not an oval beard object.
vs=[];fs=[];candidate=[]
for i in body_indices:
    x,y,z=v[i]
    if 1.535<z<1.625 and y<-.086 and abs(x)<.075 and not(abs(x)<.034 and 1.58<z<1.607):
        candidate.append(i)
for _ in range(1650):
    if not candidate:break
    i=rng.choice(candidate);x,y,z=v[i];x+=rng.uniform(-.004,.004);z+=rng.uniform(-.003,.003);y-=.001
    length=rng.uniform(.008,.023)*(1.25 if z<1.573 else 1)
    width=rng.uniform(.00035,.0007);k=len(vs);vs += [(x-width,y,z),(x+width,y,z),(x+width*.6,y-.003,z-length),(x-width*.6,y-.003,z-length)]
    fs.append((k,k+1,k+2,k+3))
if vs:custom('Short_natural_beard_infills',vs,fs,black,[[('head',1)]]*len(vs))
# Brows as tapered geometry on orbital region.
for side in (-1,1):
    p=[]
    for j in range(12):
        t=j/11; x=side*(.016+.048*t);p.append((x,-.126+.018*t,1.680+.012*sin(t*math.pi)))
    tube_mesh('Eyebrow',p,.0024,black,'head',6)
# Real skeletal animation. Build deterministic cyclic in-place clips. Final
# touch time, foot contact and facial blink still require Unity/device QA.
rig.animation_data_create()
def quat_delta(name,axis,angle):
    rest=rig.data.bones[name].matrix_local.to_quaternion()
    local=rest.inverted()@Vector(axis)
    return Quaternion(local,angle)
def pose(t,style):
    phase=t*math.tau
    for b in rig.pose.bones:b.rotation_mode='QUATERNION';b.rotation_quaternion=Quaternion();b.location=(0,0,0)
    speed={'Idle_Breathing':0,'Walk_InPlace':.34,'Run_InPlace':.58}[style]
    for side,L in [(1,'L'),(-1,'R')]:
        a=phase+(0 if side==1 else math.pi)
        b=rig.pose.bones['upperarm01.'+L]
        b.rotation_quaternion=quat_delta(b.name,(0,1,0),side*math.radians(22)) @ quat_delta(b.name,(1,0,0),-speed*.62*sin(a))
        b=rig.pose.bones['lowerarm01.'+L];b.rotation_quaternion=quat_delta(b.name,(1,0,0),-.19-abs(sin(a))*(.12 if speed else 0))
        b=rig.pose.bones['upperleg01.'+L];b.rotation_quaternion=quat_delta(b.name,(1,0,0),speed*sin(a))
        b=rig.pose.bones['lowerleg01.'+L];b.rotation_quaternion=quat_delta(b.name,(1,0,0),-.7*max(0,sin(a+.8))*(speed/.58 if speed else 0))
        b=rig.pose.bones['foot.'+L];b.rotation_quaternion=quat_delta(b.name,(1,0,0),-.15*sin(a)*(1 if speed else 0))
    b=rig.pose.bones['spine01'];b.rotation_quaternion=quat_delta(b.name,(1,0,0),.013*sin(phase)+(.06 if style=='Run_InPlace' else 0))
    b=rig.pose.bones['head'];b.rotation_quaternion=quat_delta(b.name,(0,0,1),.025*sin(phase))
def action(name,frames):
    a=bpy.data.actions.new(name);a.use_fake_user=True;rig.animation_data.action=a
    for i in range(frames+1):
        pose(i/frames,name)
        for b in rig.pose.bones:b.keyframe_insert(data_path='rotation_quaternion',frame=i,group=b.name)
    rig.animation_data.action=None;return a
idle=action('Idle_Breathing',90);walk=action('Walk_InPlace',32);run=action('Run_InPlace',22)
rig.animation_data.action=idle;scene=bpy.context.scene;scene.frame_set(0);scene.render.fps=30;scene.unit_settings.system='METRIC'
# Frame for review only; no review scene objects in FBX.
floor=material('Neutral_review_floor',(.13,.12,.10),'plain',.96)
bpy.ops.mesh.primitive_plane_add(size=8,location=(0,0,-.01));bpy.context.object.data.materials.append(floor)
bpy.ops.object.camera_add(location=(2.45,-3.9,1.92));cam=bpy.context.object;cam.rotation_euler=(Vector((0,-.035,.94))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=59;scene.camera=cam
for loc,energy,size in [((3,-4,4),520,3),((-2,-2,3),200,2.2),((0,3,2.8),450,2.5)]:
    bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=energy;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(Vector((0,0,1))-o.location).to_track_quat('-Z','Y').to_euler()
scene.world.color=(.13,.13,.13);scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False;scene.render.resolution_x=740;scene.render.resolution_y=1040;scene.render.resolution_percentage=85
bpy.ops.wm.save_as_mainfile(filepath=str(out/'HistoricalTraveler.blend'))
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in models:o.select_set(True)
bpy.context.view_layer.objects.active=rig
# No anatomical base or helper meshes outside the fitted and clothed result exported.
bpy.ops.export_scene.fbx(filepath=str(out/'HistoricalTraveler.fbx'),use_selection=True,axis_forward='-Z',axis_up='Y',apply_unit_scale=True,add_leaf_bones=False,bake_anim=True,bake_anim_use_nla_strips=False,bake_anim_use_all_actions=True)
scene.render.filepath=str(out/'HistoricalTraveler-review.png');bpy.ops.render.render(write_still=True)
print('Exported clothed character with',len(models),'mesh objects;',len(arm.bones),'bones; actions',list(bpy.data.actions.keys()))
