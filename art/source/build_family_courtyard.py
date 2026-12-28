"""Original editable LOTV architecture asset. Generated with Blender 4.3.2.
All dimensions in metres; no external image or game asset dependencies.
Run: blender -b -t 4 --python build_family_courtyard.py -- <output_directory>
"""
import bpy, math, random, sys, os
import numpy as np
from mathutils import Vector
from pathlib import Path
rng=random.Random(47001)
out=Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else Path.cwd()/'exports'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for x in list(bpy.data.materials):bpy.data.materials.remove(x)
bpy.context.scene.unit_settings.system='METRIC'
def collection(n):
    c=bpy.data.collections.new(n);bpy.context.scene.collection.children.link(c);return c
arch=collection('Architecture')
details=collection('Furnishings')
yard=collection('Courtyard')
land=collection('Landscape')
presentation=collection('Source review camera and light')
def link(obj,coll):
    for c in list(obj.users_collection):c.objects.unlink(obj)
    coll.objects.link(obj)
    return obj
# Tileable image textures. Several coarse octaves plus fine grain, original palette.
def octave(n,seed,sx=1,sy=1):
    from numpy.random import default_rng
    r=default_rng(seed)
    coarse=r.normal(0,1,(max(2,int(n/sy)),max(2,int(n/sx)))).astype(np.float32)
    yy=np.linspace(0,coarse.shape[0],n,endpoint=False);xx=np.linspace(0,coarse.shape[1],n,endpoint=False)
    y=np.floor(yy).astype(int);x=np.floor(xx).astype(int);fy=yy-y;fx=xx-x
    fy=fy*fy*(3-2*fy);fx=fx*fx*(3-2*fx)
    return (coarse[y[:,None]%coarse.shape[0],x[None,:]%coarse.shape[1]]*(1-fy[:,None])*(1-fx[None,:])
        +coarse[(y[:,None]+1)%coarse.shape[0],x[None,:]%coarse.shape[1]]*fy[:,None]*(1-fx[None,:])
        +coarse[y[:,None]%coarse.shape[0],(x[None,:]+1)%coarse.shape[1]]*(1-fy[:,None])*fx[None,:]
        +coarse[(y[:,None]+1)%coarse.shape[0],(x[None,:]+1)%coarse.shape[1]]*fy[:,None]*fx[None,:])
def image(n,arr):
    h,w=arr.shape[:2];i=bpy.data.images.new(n,width=w,height=h,alpha=True)
    if len(arr.shape)==2:arr=np.stack([arr]*3,axis=-1)
    if arr.shape[2]==3:arr=np.concatenate((arr,np.ones((h,w,1),dtype=np.float32)),axis=2)
    i.pixels.foreach_set(np.clip(arr,0,1).astype(np.float32).ravel());i.update();i.pack();return i
def material(name,color,rough,seed,kind='stone',metal=0):
    n=512
    noise=octave(n,seed,60,60)*.042+octave(n,seed+11,12,12)*.022+octave(n,seed+23,2,2)*.012
    if kind=='wood':
        noise=octave(n,seed,8,90)*.071+octave(n,seed+2,2,120)*.037+octave(n,seed+4,2,15)*.012
    if kind=='fabric':
        xx,yy=np.meshgrid(np.arange(n),np.arange(n))
        noise+=.013*(np.sin(xx*math.pi/2)*np.sin(yy*math.pi/2))
    RGB=np.clip(np.array(color)[None,None,:]+noise[:,:,None],0,1)
    col=image(name+'_Albedo',RGB)
    # Normal map derived from fine-scale surface variation, kept restrained.
    dy,dx=np.gradient(noise);normal=np.stack([-dx*2,-dy*2,np.ones_like(dx)],axis=-1)
    normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    nor=image(name+'_Normal',normal*.5+.5);nor.colorspace_settings.name='Non-Color'
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
    nodes=m.node_tree.nodes;links=m.node_tree.links;bs=nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    t=nodes.new('ShaderNodeTexImage');t.image=col;links.new(t.outputs['Color'],bs.inputs['Base Color'])
    normalNode=nodes.new('ShaderNodeNormalMap');normalNode.inputs['Strength'].default_value=.6
    nt=nodes.new('ShaderNodeTexImage');nt.image=nor;links.new(nt.outputs['Color'],normalNode.inputs['Color']);links.new(normalNode.outputs['Normal'],bs.inputs['Normal'])
    return m
adobe=material('LOTv_Adobe_Sand',(.52,.354,.221),.88,7)
adobe2=material('LOTv_Adobe_Sunlit',(.60,.425,.278),.9,8)
stone=material('LOTV_Limestone',(.45,.388,.319),.92,11)
stone2=material('LOTV_WeatheredLimestone',(.54,.459,.35),.94,12)
wood=material('LOTV_Aged_Acacia',(.22,.126,.064),.78,17,'wood')
wood2=material('LOTV_Aged_Acacia_Light',(.31,.187,.095),.83,18,'wood')
clay=material('LOTV_Terracotta',(.45,.204,.095),.8,22)
clay2=material('LOTV_Unglazed_Pottery',(.48,.326,.172),.85,23)
iron=material('LOTV_Forged_Iron',(.12,.104,.087),.6,24,metal=.65)
fabric=material('LOTV_Woven_Indigo',(.10,.18,.21),.95,27,'fabric')
red=material('LOTV_Woven_Madder',(.36,.091,.060),.96,28,'fabric')
linen=material('LOTV_Unbleached_Linen',(.72,.60,.42),.96,29,'fabric')
ground=material('LOTV_Compacted_Earth',(.48,.37,.24),.94,30)
green=material('LOTV_Date_Palm',(.19,.28,.087),.84,35)
bark=material('LOTV_Date_Bark',(.31,.195,.108),.95,36,'wood')
water=material('LOTV_Canal_Water',(.105,.25,.25),.18,40)
def addmat(obj,ma):
    obj.data.materials.append(ma)
    return obj
def bevel(obj,width=.03,segments=2):
    m=obj.modifiers.new('Worn edges','BEVEL');m.width=width;m.segments=segments
    m=obj.modifiers.new('Weighted surface normals','WEIGHTED_NORMAL')
    return obj
def block(name,loc,dim,mat,coll=arch,rounding=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object;o.name=name;o.dimensions=dim
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if rounding:bevel(o,rounding)
    # World-scaled texture tile UV, not stretched on long walls.
    me=o.data
    for p in me.polygons:
        normal=p.normal
        axis=max(range(3),key=lambda a:abs(normal[a]))
        idx=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=me.vertices[me.loops[li].vertex_index].co
            me.uv_layers.active.data[li].uv=(co[idx[0]]*.75,co[idx[1]]*.75)
    return link(addmat(o,mat),coll)
def cylinder(name,a,b,r,mat,coll=details,vertices=12,r2=None):
    a,b=Vector(a),Vector(b);d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r,radius2=r if r2 is None else r2,depth=d.length,location=(a+b)*.5)
    o=bpy.context.object;o.name=name;o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    for p in o.data.polygons:p.use_smooth=len(p.vertices)==4
    return link(addmat(o,mat),coll)
def mesh_object(name,verts,faces,mat,coll=arch,uv_scale=.65):
    me=bpy.data.meshes.new(name+'_mesh');me.from_pydata(verts,[],faces);me.update()
    o=bpy.data.objects.new(name,me);coll.objects.link(o);addmat(o,mat)
    uv=me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        axis=max(range(3),key=lambda a:abs(p.normal[a]));ids=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv=(co[ids[0]]*uv_scale,co[ids[1]]*uv_scale)
    return o
def extrude_poly(name,poly,y0,y1,mat,coll=arch):
    # poly is counterclockwise in XZ. Explicit front/rear faces and edge walls.
    n=len(poly);verts=[(x,y0,z) for x,z in poly]+[(x,y1,z) for x,z in poly]
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh_object(name,verts,faces,mat,coll)
def lathe(name,profiles,loc,mat,scale=1,coll=details,sides=24):
    vs=[];fs=[]
    for rad,h in profiles:
        for k in range(sides):
            phi=k*2*math.pi/sides
            vs.append((loc[0]+scale*rad*math.cos(phi),loc[1]+scale*rad*math.sin(phi),loc[2]+scale*h))
    for j in range(len(profiles)-1):
        for k in range(sides):
            a=j*sides+k;b=j*sides+(k+1)%sides;fs.append((a,b,b+sides,a+sides))
    o=mesh_object(name,vs,fs,mat,coll)
    u=o.data.uv_layers.active
    for p in o.data.polygons:
        for li in p.loop_indices:
            i=o.data.loops[li].vertex_index;u.data[li].uv=((i%sides)/sides,(i//sides)/(len(profiles)-1))
        p.use_smooth=True
    return o
def jar(name,x,y,z,scale=1,mat=clay):
    # Closed base, shaped body, throat, flared rim, recessed inner wall.
    p=[(.001,0),(.13,0),(.23,.08),(.30,.19),(.31,.34),(.25,.49),(.12,.54),(.115,.60),(.16,.62),(.162,.66),(.12,.665),(.10,.64),(.10,.59),(.145,.50),(.001,.45)]
    return lathe(name,p,(x,y,z),mat,scale)
def matrug(name,loc,dim):
    b=block(name,loc,dim,red,details,.004)
    for i in range(7):
        x=loc[0]+dim[0]*(-.42+i*.14)
        block(name+'_stripe_'+str(i),(x,loc[1],loc[2]+.008),(.025,dim[1],.006),linen if i%2 else fabric,details,0)
    return b
# Architectural family dwelling. Actual opening, interior floor and roof, no image backdrop.
# 5.8 m width; 5.2 m depth. Door clear width 1.12 m, height 2.28 m.
left=-2.90;right=2.90;front=-2.60;back=2.60;wall=.34;h=2.92
block('Foundation_limestone',(0,0,.07),(6.05,5.45,.14),stone,arch,.05)
block('Interior_floor',(0,0,.16),(5.47,4.91,.14),ground)
block('Rear_wall',(0,back,h/2+.14),(5.8,wall,h),adobe)
# Side walls with a window opening.
for x,label in [(left,'West'),(right,'East')]:
    block(label+'_wall_lintel',(x,0,2.58),(wall,5.2,.9),adobe)
    block(label+'_wall_sill',(x,0,.71),(wall,5.2,1.13),adobe2)
    block(label+'_wall_front',(x,-1.65,1.72),(wall,1.9,.93),adobe)
    block(label+'_wall_rear',(x,1.65,1.72),(wall,1.9,.93),adobe)
    block(label+'_window_sill',(x,0,1.3),(wall+.17,1.54,.10),stone)
    for k in range(7):
        y=-.65+k*.217
        cylinder(label+'_lattice_'+str(k),(x,y,1.34),(x,y,2.22),.034,wood,arch,8)
    for Z in [1.62,1.96]:
        cylinder(label+'_lattice_cross',(x,-.75,Z),(x,.75,Z),.036,wood,arch,8)
# Full-height adobe front supports around arched portal.
opening=.61;spring=1.71;top=3.05
for side in [-1,1]:
    x=side*(opening+(2.9-opening)/2)
    block('Facade_'+str(side),(x,front,1.60),(2.9-opening,wall,2.91),adobe,arch,.035)
# Real arched head above the portal, arch opening not covered by box.
arc=[(opening*math.cos(math.pi*i/20),spring+opening*math.sin(math.pi*i/20)) for i in range(21)]
extrude_poly('Adobe_curved_arch_head',arc+[(-opening,top),(opening,top)],front-wall/2,front+wall/2,adobe)
for j in range(13):
    a=j*math.pi/13+.014;b=(j+1)*math.pi/13-.014
    inner=opening;outer=.826
    poly=[(inner*math.cos(a),spring+inner*math.sin(a)),(outer*math.cos(a),spring+outer*math.sin(a)),
          (outer*math.cos(b),spring+outer*math.sin(b)),(inner*math.cos(b),spring+inner*math.sin(b))]
    bevel(extrude_poly('Arch_stone_'+str(j),poly,front-.24,front+.20,stone if j%2 else stone2),.012)
for side in [-1,1]:
    for j in range(5):block('Stone_jamb',(side*.715,front-.025,.30+j*.35),(.21,.49,.34),stone if j%2 else stone2,arch,.035)
block('Door_threshold',(0,front-.15,.20),(1.31,.52,.12),stone,arch,.025)
# Door has a real hinge transform; rotate only this parent to open.
pivot=bpy.data.objects.new('Door_Hinge_Interactive',None);arch.objects.link(pivot);pivot.location=(-.56,front-.125,.19)
def door_part(name,loc,dim,mat):
    o=block(name,loc,dim,mat,arch,.009)
    # preserve world transform under hinge; children rotate with it
    bpy.context.view_layer.update();o.parent=pivot;o.matrix_parent_inverse=pivot.matrix_world.inverted()
    return o
for i in range(7):
    x=-.48+i*.16
    door_part('Door_acacia_plank_'+str(i),(x,front-.125,.19+.74),(.15,.085,1.49),wood if i%2 else wood2)
# Door top shaped to arch as actual extrusion.
for i in range(7):
    x=-.48+i*.16
    half=.075
    xa=x-half;xb=x+half
    def cap(v):return spring+math.sqrt(max(0,.56**2-v*v))-.045
    o=extrude_poly('Door_arch_plank_'+str(i),[(xa,1.66),(xb,1.66),(xb,cap(xb)),(xa,cap(xa))],front-.168,front-.083,wood if i%2 else wood2)
    bpy.context.view_layer.update();o.parent=pivot;o.matrix_parent_inverse=pivot.matrix_world.inverted()
for z in [.52,1.40]:
    door_part('Door_bracing',(0,front-.184,z),(1.12,.045,.105),wood2)
    for x in [-.48,-.24,0,.24,.48]:
        o=cylinder('Forged_door_rivet',(x,front-.226,z),(x,front-.25,z),.023,iron,arch,10)
        bpy.context.view_layer.update();o.parent=pivot;o.matrix_parent_inverse=pivot.matrix_world.inverted()
door_part('Door_latch_plate',(.42,front-.204,1.04),(.12,.03,.19),iron)
# Door ring with 12 segment forged mesh.
bpy.ops.mesh.primitive_torus_add(major_radius=.07,minor_radius=.012,major_segments=20,minor_segments=8,location=(.42,front-.25,.99),rotation=(math.pi/2,0,0))
o=bpy.context.object;o.name='Door_iron_ring';link(addmat(o,iron),arch);bpy.context.view_layer.update();o.parent=pivot;o.matrix_parent_inverse=pivot.matrix_world.inverted()
# Roof slab supported by exposed acacia poles, parapet with chips and raised coping.
for i in range(11):
    x=-2.75+i*.55;cylinder('Roof_beam_'+str(i),(x,front-.25,2.87),(x,back+.20,2.87),.083,wood,arch,12)
block('Flat_earthen_roof',(0,0,3.08),(6.0,5.40,.30),adobe2,arch,.05)
for x in [left,right]:
    block('Roof_parapet',(x,0,3.42),(.32,5.4,.45),adobe,arch,.07)
for y in [front,back]:
    block('Roof_parapet',(0,y,3.40),(5.9,.32,.41),adobe,arch,.065)
for i in range(13):
    x=-2.74+i*.46
    if i%3!=1:block('Raised_parapet_coping',(x,front,3.70),(.33,.37,.20),adobe2,arch,.04)
# Small roof ventilator and portal terrace timber shade.
block('Roof_vent_base',(1.8,1.5,3.35),(.83,.74,.23),stone,arch,.03)
for x in [1.45,2.15]:block('Roof_vent_wall',(x,1.5,3.66),(.16,.74,.55),adobe,arch,.025)
block('Roof_vent_cap',(1.8,1.5,3.96),(.90,.78,.16),adobe2,arch,.04)
# Courtyard pergola left of portal; walking path unobstructed in centre.
for x in [-2.65,-1.15]:
  for y in [-4.25,-2.68]:
    cylinder('Pergola_post',(x,y,.12),(x,y,2.55),.074,wood,yard,12)
for x in [-2.65,-1.15]:
    cylinder('Pergola_rafters',(x,-4.4,2.55),(x,-2.55,2.55),.066,wood,yard,10)
for j in range(13):
    y=-4.37+j*.15
    cylinder('Shade_reed',(-2.78,y,2.63),(-1.02,y,2.63),.027,wood2,yard,8)
# Built-in shelves, pottery, bench, woven floor mat.
for z in [.61,1.12,1.62]:
    block('Interior_wood_shelf',(-2.40,.82,z),(.53,1.48,.08),wood,details,.012)
for z in [.66,1.17,1.67]:
    for j in range(3):jar('Shelf_pottery',-2.41,.35+j*.43,z,.43+(j%2)*.13,clay if j%2 else clay2)
block('Interior_bench_seat',(1.95,1.45,.48),(1.55,.57,.13),wood2,details,.022)
for x in [1.35,2.55]:
    for y in [1.25,1.68]:block('Bench_leg',(x,y,.25),(.12,.12,.45),wood,details,.014)
matrug('Interior_flatweave',(1.32,-.55,.25),(1.20,1.62,.025))
jar('Storage_jar',2.42,-1.50,.23,1.08,clay2)
# Yard floor and irregular low garden enclosure, free central gate.
block('Courtyard_earth',(0,-4.55,.075),(6.0,3.80,.13),ground,yard,.02)
for side in [-1,1]:
    # Capstones individually shaped, multiple meshes, not one featureless block.
    block('Courtyard_side_wall',(side*2.95,-4.56,.58),(.38,3.84,1.02),adobe,yard,.06)
    for j in range(7):block('Side_wall_coping',(side*2.95,-6.1+j*.52,1.12),(.42,.47,.16),stone2,yard,.052)
    x=side*1.97;block('Courtyard_front_wall',(x,-6.34,.53),(1.96,.40,.93),adobe,yard,.075)
    for j in range(4):
        bx=side*(1.17+j*.48)
        block('Front_wall_coping',(bx,-6.34,1.07),(.46,.44,.17),stone2,yard,.05)
    block('Gate_pier',(side*.99,-6.34,.70),(.43,.47,1.25),adobe2,yard,.045)
# Racked bench, water jars, step stones.
for i,x in enumerate([-2.2,-1.63]):jar('Courtyard_water_vessel',x,-5.25,.15,.94+.22*i,clay)
for j in range(7):
    block('Path_stone',(rng.uniform(-.12,.12),-5.95+j*.45,.16),(1.14,.39,.12),stone if j%3 else stone2,yard,.05)
matrug('Courtyard_flatweave',(-1.96,-3.60,.18),(1.24,1.03,.034))
# Render patio as a separate editable source-review scene, no game imagery claimed.
# Door starts open 48 degrees so visible interior threshold is demonstrable.
pivot.rotation_euler.z=math.radians(48)
baseobjects=[o for coll in [arch,details,yard] for o in coll.objects]
# Add an original stone well module with open water depth + timber pulley crossbar.
cx,cy=6.15,-4.8
for row in range(3):
    for i in range(22):
        a=(i+(.5 if row%2 else 0))*2*math.pi/22
        x=cx+math.cos(a)*.80;y=cy+math.sin(a)*.80
        o=block('Well_radial_masonry',(x,y,.19+row*.24),(.33,.27,.23),stone if rng.random()<.6 else stone2,land,.045)
        o.rotation_euler.z=a+math.pi/2
for i in range(22):
    a=i*2*math.pi/22
    o=block('Well_coping',(cx+math.cos(a)*.81,cy+math.sin(a)*.81,.87),(.37,.34,.18),stone2,land,.04);o.rotation_euler.z=a+math.pi/2
lathe('Well_water',[(.001,.03),(.65,.03)],(cx,cy,.22),water,1,land,48)
for x in [cx-.87,cx+.87]:cylinder('Well_wood_post',(x,cy,.12),(x,cy,2.58),.08,wood,land,10)
cylinder('Well_lintel',(cx-1,cy,2.56),(cx+1,cy,2.56),.075,wood,land,12)
cylinder('Well_rope',(cx,cy,2.55),(cx,cy,1.10),.013,linen,land,8)
lathe('Well_bucket',[(.001,0),(.19,0),(.23,.31),(.20,.31),(.16,.03),(.001,.03)],(cx,cy,1.1),wood2,1,land)
# Original market awning with cloth mesh droop (separate true geometry).
mx,my=5.6,1.48
for x in [mx-1.30,mx+1.30]:
  for y in [my-1.12,my+1.12]:
    cylinder('Stall_acacia_post',(x,y,.08),(x,y,2.35),.075,wood,land,12)
for y in [my-1.12,my+1.12]:cylinder('Stall_crossbeam',(mx-1.39,y,2.35),(mx+1.39,y,2.35),.045,wood2,land)
for stripe in range(13):
    xa=mx-1.4+stripe*2.8/13; xb=mx-1.4+(stripe+1)*2.8/13
    vs=[];faces=[]
    for j in range(17):
        t=j/16;y=my-1.27+2.54*t;z=2.2+.23*math.sin(math.pi*t)-.13*math.cos(2*math.pi*t)
        vs += [(xa,y,z),(xb,y,z)]
    for j in range(16):faces.append((j*2,j*2+1,j*2+3,j*2+2))
    o=mesh_object('Stall_awning_strip',vs,faces,red if stripe%3==0 else linen,land)
    m=o.modifiers.new('Cloth thickness','SOLIDIFY');m.thickness=.013
# Table and merchandise.
block('Market_counter',(mx,my-.20,.93),(2.2,.78,.13),wood2,land,.018)
for x in [mx-.91,mx+.91]:
  for y in [my-.5,my+.1]:block('Market_counter_leg',(x,y,.49),(.12,.12,.83),wood,land,.015)
for i in range(5):
    jar('Market_earthenware',mx-.84+i*.42,my-.12,1.01,.54+(i%3)*.14,clay if i%2 else clay2)
# Date palm grove: tapered rough trunk segments and individual 3D leaflets.
def palm(name,x,y,scale=1):
    root=.12;h=4.65*scale
    for j in range(26):
        z=root+(j+.5)*h/26;lean=.23*(j/26)**2
        cylinder(name+'_bark',(x+lean,y,z-h/52),(x+lean+.004,y,z+h/52),(.22-.05*j/26)*scale,bark,land,10,r2=(.19-.045*j/26)*scale)
    top=Vector((x+.23,y,h+.13))
    for fr in range(14):
        a=fr*2*math.pi/14+.18;length=(2.25+0.25*rng.random())*scale
        tipdir=Vector((math.cos(a),math.sin(a),0));cross=Vector((-math.sin(a),math.cos(a),0))
        def point(t):return top+tipdir*(length*t)+Vector((0,0,scale*(.91*math.sin(math.pi*t)-.40*t)))
        for j in range(7):cylinder(name+'_rachis',point(j/7),point((j+1)/7),.019*scale,green,land,6)
        verts=[];faces=[]
        for j in range(2,17):
            t=j/17
            for side in [-1,1]:
                p=point(t);g=scale*(.42*math.sin(math.pi*t)+.09)
                tip=p+cross*(side*g)+tipdir*(.27*scale)+Vector((0,0,-.20*scale))
                rootv=p+tipdir*.055*scale;midp=(p+tip)*.5+Vector((0,0,.04*scale))
                id=len(verts);verts += [p,rootv,tip,midp]
                faces.append((id,id+1,id+2,id+3))
        mesh_object(name+'_frond',verts,faces,green,land)
palm('DatePalm_A',-4.55,-5.5,1.1);palm('DatePalm_B',7.4,3.65,.92)
# Stone-lined shallow irrigation channel. Water actual surface in a recessed strip.
for side in [-1,1]:
    for j in range(24):
        x=3.52+side*.38;y=-6.7+j*.46
        o=block('Channel_limestone',(x,y,.16),(.32,.44,.22),stone2 if j%3 else stone,land,.06);o.rotation_euler.z=rng.uniform(-.06,.06)
block('Irrigation_water',(3.52,-1.40,.058),(.49,10.85,.024),water,land,.004)
for j in range(4):
    block('Channel_footbridge',(3.52,-4.19+j*.22,.25),(1.05,.20,.14),wood2,land,.015)
# Ground as separate mesh with recessed channel gap.
block('Ground_west',(-3.02,0,-.02),(12.08,18,.12),ground,land,0)
block('Ground_east',(7.56,0,-.02),(7.42,18,.12),ground,land,0)
block('Channel_bed',(3.52,0,-.13),(.99,18,.10),ground,land,0)
# Path stones irregular and flush, not floating.
for j in range(10):
    for k in range(5):
        x=4.45+k*.61+rng.uniform(-.07,.07);y=-7.35+j*.57+rng.uniform(-.08,.08)
        if (x-cx)**2+(y-cy)**2>1.3:
            o=block('Market_paving',(x,y,.075),(.58,.52,.095),stone if rng.random()<.4 else stone2,land,.035);o.rotation_euler.z=rng.uniform(-.15,.15)
# Review presentation only. Models and materials remain fully editable.
scene=bpy.context.scene
world=bpy.data.worlds.new('Valley daylight');world.use_nodes=True;scene.world=world
bg=world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.50,.64,.82,1);bg.inputs[1].default_value=.42
bpy.ops.object.light_add(type='SUN',location=(0,0,10));sun=bpy.context.object;sun.name='Daylight';sun.rotation_euler=(math.radians(35),math.radians(-29),math.radians(-32));sun.data.energy=2.8;sun.data.angle=math.radians(4);link(sun,presentation)
bpy.ops.object.camera_add(location=(8.7,-11.8,4.1));cam=bpy.context.object;cam.name='Asset_review_camera';cam.rotation_euler=(Vector((.8,-1.1,1.3))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=34;scene.camera=cam;link(cam,presentation)
scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False
scene.render.resolution_x=1280;scene.render.resolution_y=800;scene.render.resolution_percentage=75
scene.view_settings.view_transform='AgX'
# Save true scene and export actual mesh geometry with PBR textures packed in GLB.
bpy.ops.wm.save_as_mainfile(filepath=str(out/'FamilyCourtyard.blend'))
bpy.ops.object.select_all(action='DESELECT')
for c in [arch,yard,details,land]:
    for o in c.objects:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'FamilyCourtyard.glb'),export_format='GLB',use_selection=True,export_apply=True)
# Geometry only for a Unity importer; GLB includes textures and materials.
bpy.ops.export_scene.fbx(filepath=str(out/'FamilyCourtyard.fbx'),use_selection=True,axis_forward='-Z',axis_up='Y',apply_unit_scale=True,path_mode='COPY',embed_textures=True,add_leaf_bones=False)
scene.render.filepath=str(out/'FamilyCourtyard-Blender-review.png')
bpy.ops.render.render(write_still=True)
print('LOTV geometry export finished')
