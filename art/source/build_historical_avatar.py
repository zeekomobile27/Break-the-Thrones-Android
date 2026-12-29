"""Historical male traveler, original outfit on licensed MakeHuman CC0 anatomy.
Base, adult morph, skeleton and skin weights from pinned MakeHuman assets.
The exported meshes omit all concealed body geometry and do not contain nudity.
Blender 4.3.2: blender -b -t 6 --python build_historical_avatar.py -- <assets-dir> <output-dir>
"""
import bpy, math, json, random, sys
import numpy as np
from mathutils import Vector,Quaternion,Matrix
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from retarget_cmu import extract as extract_cmu, sample as cmu_sample
args=sys.argv[sys.argv.index('--')+1:];src=Path(args[0]);out=Path(args[1]);out.mkdir(exist_ok=True,parents=True)
textures=Path(args[2]) if len(args)>2 else None
glb=Path(args[3]) if len(args)>3 else None
if not textures:raise RuntimeError('Run tools/generate-godot-avatar.py to fetch and verify production UV/PBR maps.')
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
def target_delta(path):
    d=np.zeros_like(v)
    for l in (src/path).open():
        t=l.split()
        if len(t)==4 and t[0].isdigit():d[int(t[0])]=list(map(float,t[1:]))
    return d
adult=target_delta('adult-male.target')
v+=adult
# A mature adult facial build (same licensed anatomical topology); blend only the
# facial region, leaving body/limb proportions and clothing-helper positions intact.
face_y=v[:,1]
head_blend=np.clip((face_y-14.9)/.65,0,1)*.29
v+=(target_delta('adult-age.target')-adult)*head_blend[:,None]
v+=.21*target_delta('head-square.target')+.24*target_delta('chin-shape.target')+.20*target_delta('brow-lower.target')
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
linen=material('Natural_handwoven_linen',(.15,.40,.38),'cloth',.91)
embroidered_tunic=material('Natural_linen_embroidered_tunic',(.15,.40,.38),'cloth',.91)
woven_trim=material('Gold_woven_tunic_trim',(.50,.32,.12),'cloth',.90)
woven_belt=material('Dyed_madder_woven_sash',(.22,.095,.047),'cloth',.92)
headcloth_border=material('Ivory_headcloth_woven_border',(.75,.68,.53),'cloth',.91)
linen_light=material('Ivory_woven_headcloth',(.68,.59,.43),'cloth',.91)
ochre=material('Dyed_madder_wool',(.12,.045,.020),'cloth',.92)
dark=material('Dark_historic_leather',(.053,.025,.014),'leather',.83)
thread=material('Gold_ochre_embroidery',(.46,.25,.069),'cloth',.9)
black=material('Dark_beard_hair',(.015,.011,.007),'plain',.78)
sclera=material('Eye_sclera',(.50,.46,.40),'plain',.38)
iris=material('Warm_dark_iris',(.052,.027,.014),'plain',.35)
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
head_cut=1.464
body,body_indices=geometry('Exposed_face_neck_hands','body',
    lambda p: np.all(((p[:,2]>1.505)|((p[:,2]>1.465)&(np.abs(p[:,0])<.060))) | ((np.abs(p[:,0])>.408)&(p[:,1]<-.12))),skin)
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
# Three original adult facial variations. Keep eye/neck interfaces coherent.
basis=body.shape_key_add(name='Basis')
for label,wide,nose,jaw in [('Face02',1.055,.008,1.08),('Face03',.958,-.004,.93)]:
    key=body.shape_key_add(name=label)
    for i,j in enumerate(body_indices):
        x,y,z=v[j]
        if z<1.52:continue
        fade=max(0,min(1,(z-1.52)/.06))*max(0,min(1,(1.735-z)/.06))
        jfactor=1+(jaw-1)*math.exp(-((z-1.574)/.040)**2)*fade
        key.data[i].co.x=x*(1+(wide-1)*fade)*jfactor
        key.data[i].co.y=y-nose*math.exp(-(x/.033)**2-((z-1.646)/.034)**2)*fade
# Subtle eyelid blink morph follows the eye socket contours; only upper/lower rim.
blink=body.shape_key_add(name='Blink')
for i,j in enumerate(body_indices):
    x,y,z=v[j]
    if .014<abs(x)<.052 and 1.627<z<1.66 and y<-.115:
        # Actual eye centers at +/-0.0293, z=1.6403, front -Y.
        weight=math.exp(-((abs(x)-.0293)/.016)**4-((z-1.645)/.013)**4)
        blink.data[i].co.z=z+(1.638-z)*weight*.97

# Original garments shaped from the licensed continuous anatomical clothing helper(s).
# Tights cover the body and arms; long broad dress is generated from tailored skirt helper.
def robe_upper(p):
    x,y,z=p
    # Cover the anatomical chest with loose woven cloth. Refit torso
    # cross sections, roll soft vertical folds and blend into original shoulder.
    if abs(x)>.225:
        side=1 if x>0 else -1
        # Broad sleeve clearance around original limb, including elbow fold.
        return (x*1.022,y*1.055,z-.007*math.sin(x*45+math.atan2(y,z-1.2)*7))
    if 1.04<z<1.435 and abs(x)<.235:
        rx=float(np.interp(z,[1.04,1.12,1.26,1.35,1.435],[.173,.183,.205,.211,.205]))
        ry=float(np.interp(z,[1.04,1.12,1.26,1.35,1.435],[.141,.150,.156,.159,.145]))
        cy=-.028;ang=math.atan2((y-cy)/ry,x/rx)
        fold=1+.035*math.cos(ang*10+.22*math.sin(z*17))+.018*math.sin(ang*5+z*13)
        f=max(0,min(1,(z-1.04)/.045,(1.435-z)/.04,(.235-abs(x))/.04))
        targetx=rx*math.cos(ang)*fold;targety=cy+ry*math.sin(ang)*fold
        return ((1-f)*x*1.07+f*targetx,(1-f)*(cy+(y-cy)*1.11)+f*targety,z)
    return (x*1.055,-.02+(y+.02)*1.08,z)
upper,upper_indices=geometry('Long_linen_tunic_and_sleeves','helper-tights',
    lambda p: np.all(p[:,2]>.968) and np.max(np.abs(p[:,0]))<.485,linen,robe_upper)
def skirt_fit(p):
    x,y,z=p
    # Keep body-matched waist but lessen native skirt width, add vertical folds.
    t=max(0,min(1,(1.05-z)/.77))
    angle=math.atan2(y+.02,x)
    fold=1+(.035+.025*t)*math.sin(14*angle+.75*math.sin(z*9))
    return (x*(.80+.12*t)*fold,(y+.015)*(.88+.1*t)*fold-.015,.26+(z-.13)*.92)
# Maintain a continuous garment-to-sash seam while pelvis pitches and breathes.
spine=upper.vertex_groups.get('spine05') or upper.vertex_groups.new(name='spine05')
for vert in upper.data.vertices:
    if abs(vert.co.x)>.23:continue
    f=max(0,min(1,(1.16-vert.co.z)/.10))
    if f<=0:continue
    old={g.group:g.weight for g in vert.groups}
    for idx,w0 in old.items():
        g=upper.vertex_groups[idx]
        g.add([vert.index],w0*(1-f)+(f if g.name=='spine05' else 0),'REPLACE')
    if spine.index not in old:spine.add([vert.index],f,'REPLACE')
# The robe skirt is authored as a continuous tailored cloth mesh below.
# Undergarment/trousers and riding boots, no exposed lower skin.
trousers,_=geometry('Woven_trousers','helper-tights',
    lambda p: np.max(p[:,2])<.42 and np.min(p[:,2])>.13,linen_light,
    lambda p:(p[0]*1.025,p[1]*1.035,p[2]))
# Vest uses torso of tights, sleeveless, fitted over upper cloth.
def vest_fit(p):
    x,y,z=p;return (x*1.135,y*1.23,z+.006)
# A continuous sleeveless overlay is authored below; no clipped helper edge.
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
# Continuous vertically folded outer robe. Avoid overlapping anatomical helpers
# (which exposed light triangles in the earlier review). The skirt follows the
# leg swing with weighted folds, while the waist remains anchored.
def robe_surface():
    vtx=[];faces=[];weights=[];N=96;R=36
    for j in range(R):
        t=j/(R-1);z=1.06-.74*t
        rx=.18+.15*t;ry=.155+.13*t
        for k in range(N):
            a=math.tau*k/N;fold=1+(.018+.105*t)*sin(a*13+.55*sin(t*9))+.035*sin(a*5+t*4)+.014*sin(a*7-t*16)
            x=rx*cos(a)*fold;y=-.005+ry*sin(a)*fold
            vtx.append((x,y,z+.012*t*sin(a*6+.4)))
            leg=.68*t**1.25;right=(1+math.tanh(x*8))/2
            # Waist follows the pelvis; the hem follows both thighs and a small amount
            # of knee articulation so feet can clear the robe while still keeping drape.
            knee=.18*leg*t
            weights.append([('spine05',1-leg),('upperleg01.L',(leg-knee)*right),('upperleg01.R',(leg-knee)*(1-right)),('lowerleg01.L',knee*right),('lowerleg01.R',knee*(1-right))])
    for j in range(R-1):
        for k in range(N):
            a=j*N+k;b=j*N+(k+1)%N;faces.append((a,a+N,b+N,b))
    obj=custom('Long_folded_robe',vtx,faces,linen,weights)
    obj.data.materials.append(woven_trim)
    uv=obj.data.uv_layers.new(name='UVMap')
    for poly in obj.data.polygons:
        j,k=divmod(poly.index,N)
        # 3.5-6 cm continuous woven/embroidered hem band with golden border lines.
        edge=j>=R-4
        poly.material_index=1 if edge else 0
        a,b=(k/N*((16 if edge else 6))),(k+1)/N*((16 if edge else 6))
        q=(j-(R-4))/3 if edge else j/(R-1)*4
        d=(j+1-(R-4))/3 if edge else (j+1)/(R-1)*4
        for li,val in zip(poly.loop_indices,[(a,q),(a,d),(b,d),(b,q)]):uv.data[li].uv=val
    return obj
lower=robe_surface()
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
# A woven waist wrap over one robe, no overlapping torso panels.
sash=ring_mesh('Wide_fabric_sash',[(0,-.021,.989,.221,.199),(0,-.021,1.012,.222,.201),(0,-.021,1.052,.222,.201),(0,-.021,1.065,.220,.198)],woven_belt,'spine05',64,9)
uv=sash.data.uv_layers.new(name='UVMap')
for poly in sash.data.polygons:
    j,k=divmod(poly.index,64)
    a,b=k/64*11,(k+1)/64*11
    q,d=j/3,(j+1)/3
    for li,val in zip(poly.loop_indices,[(a,q),(b,q),(b,d),(a,d)]):uv.data[li].uv=val
ellipsoid('Forged_bronze_clasp',(0,-.223,1.026),(.027,.009,.016),bronze,'spine05')
ellipsoid('Handmade_leather_pouch',(.193,-.045,.951),(.045,.036,.065),dark,'spine05')
# Soft folded cuffs along the real forearm centerline. Sleeve ends are not a
# cropped polygon edge and no uncovered skin gaps appear when elbows bend.
for L in ['L','R']:
    fore=rig.data.bones['lowerarm02.'+L];wrist=rig.data.bones['wrist.'+L].head_local.copy()
    axis=(fore.tail_local-fore.head_local).normalized();perp=axis.cross(Vector((0,0,1))).normalized();other=axis.cross(perp).normalized()
    cv=[];cf=[];N=40
    for j,(d,r) in enumerate([(-.075,.050),(-.05,.051),(-.010,.040),(.009,.038),(.010,.032),(-.014,.033),(-.045,.042),(-.075,.044)]):
        for k in range(N):
            a=math.tau*k/N;radius=r*(1+.04*sin(a*7+j*.4))
            cv.append(wrist+axis*d+radius*(perp*cos(a)+other*sin(a)))
    for j in range(8):
        for k in range(N):
            a=j*N+k;b=j*N+(k+1)%N;cf.append((a,b,((j+1)%8)*N+(k+1)%N,((j+1)%8)*N+k))
    cuff=custom('Folded_linen_cuff_'+L,cv,cf,linen,[[('lowerarm02.'+L,1)]]*len(cv))
    cuff.data.materials.append(woven_trim)
    uv=cuff.data.uv_layers.new(name='UVMap')
    for poly in cuff.data.polygons:
        j,k=divmod(poly.index,N)
        poly.material_index=1 if j<3 else 0
        a,b=k/N*3,(k+1)/N*3
        q,d=(j/3,(j+1)/3) if j<3 else (j/8,(j+1)/8)
        for li,val in zip(poly.loop_indices,[(a,q),(b,q),(b,d),(a,d)]):uv.data[li].uv=val

# Fitted soft boots over the real ankle positions.
for side,L in [(1,'L'),(-1,'R')]:
    x=side*.19
    ring_mesh('Stitched_leather_boot_'+L,[(x,-.008,.075,.058,.095),(x,-.017,.13,.065,.069),(x,-.015,.22,.065,.059),(x,-.012,.32,.072,.061)],dark,'lowerleg02.'+L,36,5)
    ellipsoid('Leather_boot_toe_'+L,(x,-.092,.062),(.057,.108,.043),dark,'foot.'+L)
    ellipsoid('Layered_sole_'+L,(x,-.090,.025),(.059,.112,.016),dark,'foot.'+L)
# Cloth cap fitted down onto the real forehead and cranium (actual skull max z=1.748).
# Base is continuous, overlapping pleats are small folds on its surface, not floating tubes.
centerx,centery=0,-.048
cap=ring_mesh('Folded_headwrap',[(0,centery,1.679,.092,.114),(0,centery,1.693,.103,.120),(.003,centery,1.719,.107,.119),(.007,centery,1.747,.101,.110),(.006,centery,1.776,.084,.089),(.005,centery,1.797,.045,.052),(.003,centery,1.803,.001,.001)],linen_light,'head',80,7)
for layer in range(5):
    points=[]
    for i in range(129):
        a=math.tau*i/128
        rad=.104-.0017*max(0,layer-1)+.004*sin(a*3+layer)
        points.append((rad*cos(a),centery+rad*1.13*sin(a),1.690+layer*.020+.014*sin(a+layer*.55)))
    tube_mesh('Wrapped_linen_pleat',points,.0068,linen_light,'head',10)
# Natural hanging tail behind the head, individual cloth folds across width and a mild twist toward shoulders.
tailv=[];tailf=[];tw=[];N=27;R=34
for j in range(R):
    t=j/(R-1);z=1.712-.405*t
    for k in range(N):
        u=k/(N-1)*2-1
        width=.038+.048*sin(t*math.pi/2)
        x=.035+.085*t+u*width
        y=.050+.138*(t**.92)+.009*cos(u*math.pi*3.5+t*2)+.014*t*sin(u*4+t*3)
        tailv.append((x,y,z+.037*t*u+.010*t*cos(u*math.pi*2)))
        # Stable drape: attached at the wrap, resting along upper back below neck.
        head_w=max(0,1-1.65*t)
        neck_w=(1-head_w)*max(0,.75-1.05*t)
        tw.append([('head',head_w),('neck01',neck_w),('spine01',1-head_w-neck_w)])
for j in range(R-1):
    for k in range(N-1):
        a=j*N+k;tailf.append((a,a+1,a+N+1,a+N))
tail=custom('Headwrap_tail',tailv,tailf,headcloth_border,tw)
uv=tail.data.uv_layers.new(name='UVMap')
for poly in tail.data.polygons:
    j,k=divmod(poly.index,N-1)
    a,b=k/(N-1),(k+1)/(N-1)
    q,d=j/(R-1),(j+1)/(R-1)
    for li,val in zip(poly.loop_indices,[(a,q),(b,q),(b,d),(a,d)]):uv.data[li].uv=val
# Beard is a carefully rasterized UV stubble mask on the actual lower jaw below,
# not hair polygons over the nose, eyes, or mouth. The real UV material supplies brows.
# Actual dark beard strands anchored on the anatomical jaw; not a pasted-on mask.
# Short irregular tapering clumps and longer lower-chin fibers are lit in 3D.
hair_vertices=[];hair_faces=[];hair_weights=[];hair_deltas=[]
hair_rng=random.Random(4117)
for poly in body.data.polygons:
    ids=list(poly.vertices)
    for tri in [(ids[0],ids[k],ids[k+1]) for k in range(1,len(ids)-1)]:
        p0,p1,p2=[body.data.vertices[i].co.copy() for i in tri]
        normal=(p1-p0).cross(p2-p0)
        area=normal.length*.5
        if area<1e-9:continue
        normal.normalize()
        for sample_index in range(min(50,int(area*1250000+hair_rng.random()))):
            a=hair_rng.random();b=hair_rng.random()
            if a+b>1:a,b=1-a,1-b
            wts=(1-a-b,a,b);rootp=p0*wts[0]+p1*wts[1]+p2*wts[2]
            x,y,z=rootp;ax=abs(x)
            if ax>.096 or y>-.075 or z<1.518 or z>1.675:continue
            up=1.556+.057*max(0,min(1,(ax-.027)/.043))
            jaw=z<up and not (ax<.033 and z>1.553)
            sideburn=.058<ax<.091 and 1.598<z<1.675
            moustache=ax<.034 and 1.577<z<1.595 and y<-.143
            if not (jaw or sideburn or moustache):continue
            if hair_rng.random() < .14:continue
            length=hair_rng.uniform(.006,.018) * (1.38 if jaw and z<1.555 else .67 if moustache else 1.0)
            tangent=Vector((hair_rng.uniform(-.1,.1),-.20 if y<-.10 else .06,-1))
            tangent-=normal*tangent.dot(normal)
            if tangent.length<1e-6:tangent=Vector((1,0,0))
            tangent.normalize()
            lateral=tangent.cross(normal).normalized()
            start=rootp+normal*.0013
            middle=rootp+normal*(length*.38)+tangent*(length*.43)
            end=rootp+normal*(length*.43)+tangent*(length*.83)
            width=hair_rng.uniform(.00045,.00115)
            offset=len(hair_vertices)
            hair_vertices.extend([start-lateral*width,start+lateral*width,middle-lateral*width*.65,middle+lateral*width*.65,end])
            hair_faces.extend([(offset,offset+1,offset+3,offset+2),(offset+2,offset+3,offset+4)])
            hair_weights.extend([[('head',1)]]*5)
            delta=[sum(((body.data.shape_keys.key_blocks[key].data[i].co-body.data.shape_keys.key_blocks['Basis'].data[i].co)*wt for i,wt in zip(tri,wts)),Vector((0,0,0))) for key in ('Face02','Face03')]
            hair_deltas.extend([delta]*5)
if hair_vertices:
    beard=custom('Anatomical_beard_hair_fibers',hair_vertices,hair_faces,black,hair_weights)
    beard.shape_key_add(name='Basis')
    for j,key in enumerate(('Face02','Face03')):
        sh=beard.shape_key_add(name=key)
        for i,val in enumerate(hair_deltas):sh.data[i].co+=val[j]

# Real photo-like CC0 skin atlas, not a flat skin color. Add subtle close-cropped
# facial stubble only over the true jaw UV region; source pixels and pores remain visible.
texdir=out/'textures';texdir.mkdir(exist_ok=True)
def save_pixels(name,arr):
    h,w=arr.shape[:2];im=bpy.data.images.new(name,w,h,alpha=False)
    im.pixels.foreach_set(np.concatenate((np.clip(arr,0,1),np.ones((h,w,1))),axis=2).astype(np.float32).ravel())
    im.filepath_raw=str((texdir/(name+'.png')).resolve());im.file_format='PNG';im.save();im.pack();return im
def source_pixels(path):
    im=bpy.data.images.load(str(path));a=np.array(im.pixels[:],dtype=np.float32).reshape(im.size[1],im.size[0],4)
    return im,a[:,:,:3]
def attach_tex(ma,img,normal=None,normal_strength=.3):
    nodes=ma.node_tree.nodes;links=ma.node_tree.links;bs=nodes.get('Principled BSDF')
    for inp in ['Base Color','Alpha','Normal']:
        for link in list(bs.inputs[inp].links):links.remove(link)
    bs.inputs['Alpha'].default_value=1
    bs.inputs['Base Color'].default_value=(1,1,1,1)
    tex=nodes.new('ShaderNodeTexImage');tex.image=img;links.new(tex.outputs['Color'],bs.inputs['Base Color'])
    if normal:
        n=nodes.new('ShaderNodeTexImage');n.image=normal
        nn=nodes.new('ShaderNodeNormalMap');nn.inputs['Strength'].default_value=normal_strength
        links.new(n.outputs['Color'],nn.inputs['Color']);links.new(nn.outputs['Normal'],bs.inputs['Normal'])
def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
skinimage,skinarr=source_pixels(textures/'skin.png');H,W=skinarr.shape[:2]
m=np.zeros((H,W),np.float32)
for poly in body.data.polygons:
    coord=np.array([body.data.uv_layers.active.data[li].uv[:] for li in poly.loop_indices])*[W-1,H-1]
    pos=np.array([body.data.vertices[body.data.loops[li].vertex_index].co[:] for li in poly.loop_indices])
    if np.max(pos[:,2])<1.48 or np.max(np.abs(pos[:,0]))>.105:continue
    for j in range(1,len(coord)-1):
        a,b,c=coord[[0,j,j+1]];p0,p1,p2=pos[[0,j,j+1]]
        lo=np.maximum(0,np.floor(np.minimum(np.minimum(a,b),c)).astype(int)-1);hi=np.minimum([W-1,H-1],np.ceil(np.maximum(np.maximum(a,b),c)).astype(int)+1)
        yy,xx=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1];den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(den)<1e-8:continue
        wa=((b[1]-c[1])*(xx-c[0])+(c[0]-b[0])*(yy-c[1]))/den;wb=((c[1]-a[1])*(xx-c[0])+(a[0]-c[0])*(yy-c[1]))/den;wc=1-wa-wb
        inside=(wa>=-.015)&(wb>=-.015)&(wc>=-.015)
        q=wa[:,:,None]*p0+wb[:,:,None]*p1+wc[:,:,None]*p2;x,y,z=q[:,:,0],q[:,:,1],q[:,:,2];ax=np.abs(x)
        # The lower face only. Cheek line rises to sideburns near ear. Leave nose,
        # lips, eyes and upper cheeks clear. Texture resembles trimmed stubble.
        side=smooth(.027,.064,ax)
        upper_bound=1.557+.055*side
        jaw=smooth(1.512,1.529,z)*(1-smooth(upper_bound-.011,upper_bound+.008,z))*smooth(-.066,-.112,y)
        # Fine connected sideburn close to ear/temple, clear of cheeks and eyes.
        sideburn=smooth(.057,.075,ax)*(1-smooth(.090,.102,ax))*smooth(1.596,1.612,z)*(1-smooth(1.683,1.696,z))*smooth(-.052,-.091,y)*.84
        mouth_guard=(1-smooth(.025,.036,ax))*smooth(1.556,1.561,z)*(1-smooth(1.576,1.580,z))
        jaw*=1-mouth_guard
        # Deliberately small moustache, above lip and below nose (actual anatomical positions).
        # Upper lip ends around z=1.575; a short moustache above it (not across the lips).
        moust_t=np.clip(ax/.034,0,1)
        moust_center=1.5835+.003*(1-moust_t)-.007*moust_t**2
        moust_width=.0038+.0015*np.sin(moust_t*math.pi)
        moust=(1-smooth(moust_width*.72,moust_width+.004,np.abs(z-moust_center)))*(1-smooth(.025,.038,ax))*smooth(-.135,-.158,y)*(.62+.34*smooth(0,.009,ax))
        # Moustache transitions smoothly into beard near mouth corners while lips stay clear.
        moust*=1-mouth_guard
        brow_z=1.662+.005*np.sin(np.clip((ax-.015)/.046,0,1)*math.pi)
        brow=(1-smooth(.001,.0035,abs(z-brow_z)))*smooth(.011,.018,ax)*(1-smooth(.055,.063,ax))*smooth(-.105,-.126,y)*.68
        value=np.maximum(np.maximum(np.maximum(jaw,moust),brow),sideburn)*inside
        region=m[lo[1]:hi[1]+1,lo[0]:hi[0]+1];np.maximum(region,value,out=region)
rng_np=np.random.default_rng(884)
# Closely cropped dark follicles with irregular density; no projecting hair cards.
dots=np.clip(rng_np.normal(.79,.19,m.shape),.24,.99)
strength=(m*dots*.91)[:,:,None]
skinarr=skinarr*np.array([.75,.62,.51])[None,None,:]
skinarr=skinarr*(1-strength)+np.array([.018,.011,.008])[None,None,:]*strength
skintex=save_pixels('Real_sun_warmed_skin',skinarr)
# Vertex-color multiplier was exported twice in the old FBX and turned the skin clay-dark.
for attr in list(body.data.color_attributes):body.data.color_attributes.remove(attr)
# Micro-surface shading from high-frequency atlas/stubble detail (not a painted
# shadow layer); gentle amplitude preserves facial likeness on mobile.
lum=skinarr.mean(axis=2)
h=(lum-(np.roll(lum,1,axis=0)+np.roll(lum,-1,axis=0)+np.roll(lum,1,axis=1)+np.roll(lum,-1,axis=1))/4)*.32 + m*dots*.065
gx=(np.roll(h,-1,axis=1)-np.roll(h,1,axis=1))*.5
gy=(np.roll(h,-1,axis=0)-np.roll(h,1,axis=0))*.5
nm=np.stack((-gx,-gy,np.ones_like(gx)),axis=2);nm/=np.linalg.norm(nm,axis=2,keepdims=True)
skin_normal=save_pixels('Real_skin_micro_normal',nm*.5+.5);skin_normal.colorspace_settings.name='Non-Color'
attach_tex(skin,skintex,skin_normal,.24);skin.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.62
skin.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.28
skin.node_tree.nodes.get('Principled BSDF').inputs['Subsurface Weight'].default_value=.06
cloth_orig,cl=source_pixels(textures/'rough_linen_diff.jpg')
linen_n=bpy.data.images.load(str(textures/'rough_linen_nor_gl.jpg'));linen_n.colorspace_settings.name='Non-Color';linen_n.pack()
leather_n=bpy.data.images.load(str(textures/'brown_leather_nor_gl.jpg'));leather_n.colorspace_settings.name='Non-Color';leather_n.pack()
gray=cl.mean(axis=2);grain=np.clip(gray/max(.001,float(np.median(gray))),.48,1.6)
base_dyed=np.array([.13,.36,.34],dtype=np.float32)
for ma,tint in [(linen,base_dyed),(linen_light,(.75,.68,.53)),(ochre,(.22,.095,.047)),(thread,(.56,.36,.14))]:
    im=save_pixels(ma.name,grain[:,:,None]*np.array(tint)[None,None,:]);attach_tex(ma,im,linen_n,.19)
# Geometric hand-embroidered repeating motif: actual linen grain with ochre
# wool thread and small decorative chevrons/diamonds, no glowing gold metal.
# Subtle micro relief is baked from the embroidering stitches' heights.
def cloth_motif(x,y):
    # normalized tile x,y, outer rows run neatly round cuff/hem.
    xf=(x%1)*2-1;yf=y*2-1
    d=np.abs(xf)+np.abs(yf)*1.1
    outer=1-smooth(.025,.055,np.abs(d-.82))
    inner=1-smooth(.018,.038,np.abs(d-.45))
    border=(1-smooth(.014,.038,np.abs(y-.09)))+(1-smooth(.014,.038,np.abs(y-.91)))
    cross=(1-smooth(.025,.050,np.abs(xf)))*(1-smooth(.13,.20,np.abs(yf)))
    return np.clip(np.maximum.reduce([outer,inner*.78,border*.94,cross*.8]),0,1)
def embroidered_normal(name,stitch):
    dy=(np.roll(stitch,-1,axis=0)-np.roll(stitch,1,axis=0))*1.65
    dx=(np.roll(stitch,-1,axis=1)-np.roll(stitch,1,axis=1))*1.65
    nm=np.stack((-dx,-dy,np.ones_like(dx)),axis=2);nm/=np.linalg.norm(nm,axis=2,keepdims=True)
    im=save_pixels(name,nm*.5+.5);im.colorspace_settings.name='Non-Color';return im
N=512; yy,xx=np.mgrid[:N,:N];u=xx/(N-1);vv=yy/(N-1)
fabricgrain=grain[(yy*2)%grain.shape[0],(xx*2)%grain.shape[1]]
thread_grain=np.clip(.90+.10*np.sin(xx*math.pi*.85)+.10*np.cos(yy*math.pi*.72),.68,1.12)
stitch=cloth_motif(u,vv)*thread_grain
trim_bg=np.array([.064,.18,.17])[None,None,:]*fabricgrain[:,:,None]
gold=np.array([.72,.48,.15])[None,None,:]*fabricgrain[:,:,None]
trim_img=save_pixels('Geometric_woven_gold_border',trim_bg*(1-stitch[:,:,None])+gold*stitch[:,:,None])
attach_tex(woven_trim,trim_img,embroidered_normal('Geometric_trim_thread_relief',stitch),.25)
# The wider waist sash has a subdued ochre textile edge instead of a blank plastic belt.
sash_st=cloth_motif(u,vv)*.83*thread_grain
sash_bg=np.array([.25,.085,.040])[None,None,:]*fabricgrain[:,:,None]
sash_gold=np.array([.64,.40,.14])[None,None,:]*fabricgrain[:,:,None]
attach_tex(woven_belt,save_pixels('Embroidered_madder_waist_wrap',sash_bg*(1-sash_st[:,:,None])+sash_gold*sash_st[:,:,None]),embroidered_normal('Woven_sash_thread_relief',sash_st),.20)
# Original pattern atlas for the front center placket and high neckline. The torso
# UV uses normalized angular coordinates, front seam at u=.25; the real texture
# is tiled across the atlas so base fabric remains continuous with sleeves.
N=1024;yy,xx=np.mgrid[:N,:N];u=xx/(N-1);vv=yy/(N-1)
g=grain[(yy*3)%grain.shape[0],(xx*4)%grain.shape[1]]
shirt=g[:,:,None]*base_dyed[None,None,:]
dx=(u-.25)/.026
placket=(1-smooth(.86,1.0,abs(dx)))*smooth(.16,.20,vv)*(1-smooth(.88,.91,vv))
shirt=shirt*(1-placket[:,:,None])+np.array([.056,.20,.18])[None,None,:]*g[:,:,None]*placket[:,:,None]
# Vertical chain of interlocking lozenges and edge couch-stitches.
mot=cloth_motif((vv-.16)*11.8, np.clip((dx+1)*.5,0,1))
placket_st=np.clip(placket*mot,0,1)
collar_mask=smooth(.85,.87,vv)*(1-smooth(.93,.945,vv))
collar_st=collar_mask*cloth_motif(u*18,np.clip((vv-.85)/.095,0,1))*.72
st=np.maximum(placket_st,collar_st)*np.clip(.86+.13*np.cos(xx*math.pi*.48)+.10*np.sin(yy*math.pi*.59),.62,1)
shirt=shirt*(1-st[:,:,None])+np.array([.73,.49,.17])[None,None,:]*g[:,:,None]*st[:,:,None]
attach_tex(embroidered_tunic,save_pixels('Embroidered_teal_tunic_atlas',shirt),embroidered_normal('Tunic_couched_thread_relief',st),.20)
# Headcloth tail: undyed woven flax with narrow subtle edge threads and fold grain.
yd,xd=np.mgrid[:1024,:512];tu=xd/511;tv=yd/1023
tg=grain[(yd*2)%grain.shape[0],(xd*2)%grain.shape[1]]
edge=np.minimum(tu,1-tu)
head_st=np.clip((1-smooth(.002,.006,abs(edge-.035)))+(1-smooth(.002,.006,abs(edge-.07)))+(1-smooth(.003,.009,abs(tv-.94))),0,1)*.5
hbase=tg[:,:,None]*np.array([.78,.71,.57])[None,None,:]
hc=hbase*(1-head_st[:,:,None])+tg[:,:,None]*np.array([.53,.39,.19])[None,None,:]*head_st[:,:,None]
attach_tex(headcloth_border,save_pixels('Ivory_woven_drape_edges',hc),linen_n,.17)
# Leather colored warm brown, with real grain normal map rather than flat black plastic.
attach_tex(dark,save_pixels('Warm_leather',np.array([.14,.073,.035])[None,None,:]*grain[:,:,None]),leather_n,.25)
# True PBR opaque surfaces throughout: no alpha blend sorting across limbs/clothing.
for ma in [skin,linen,embroidered_tunic,woven_trim,woven_belt,headcloth_border,linen_light,ochre,dark,thread,black,sclera,iris,pupil,bronze]:
    bs=ma.node_tree.nodes.get('Principled BSDF')
    for link in list(bs.inputs['Alpha'].links):ma.node_tree.links.remove(link)
    bs.inputs['Alpha'].default_value=1.0
    ma.use_backface_culling=False
    if ma in [black,sclera,iris,pupil,bronze]:
        # Blender-only color ramps previously exported blank white iris/pupil.
        for link in list(bs.inputs['Base Color'].links):ma.node_tree.links.remove(link)
        bs.inputs['Base Color'].default_value=tuple(ma.diffuse_color)
    # GLTF cannot bake procedural noise; no unverified bump links on plain colors.
    if ma in [black,sclera,iris,pupil,bronze]:
        for link in list(bs.inputs['Normal'].links):ma.node_tree.links.remove(link)
# Continuous woven texture scale on the tunic, not the old body-helper UV mapping
# that stretched linen into broad muscle-like stripes.
upper.data.materials.append(embroidered_tunic)
for poly in upper.data.polygons:
    points=[upper.data.vertices[upper.data.loops[li].vertex_index].co for li in poly.loop_indices]
    torso=max(abs(co.x) for co in points)<.238
    poly.material_index=1 if torso else 0
    us=[math.atan2(co.y+.025,co.x)/math.tau+.5 for co in points]
    if max(us)-min(us)>.5:us=[x+1 if x<.5 else x for x in us]
    for li,co,u0 in zip(poly.loop_indices,points,us):
        if torso:
            upper.data.uv_layers.active.data[li].uv=(u0,np.clip((co.z-.96)/.62,0,1))
        else:
            upper.data.uv_layers.active.data[li].uv=(u0*4,co.z*5)
# Supply true UVs for generated curved garments / equipment where primitive
# geometry lacks them. Cylindrical coordinates use existing 3D shape.
for obj in models:
    if obj.data.uv_layers:continue
    layer=obj.data.uv_layers.new(name='UVMap')
    for p in obj.data.polygons:
        for li in p.loop_indices:
            co=obj.data.vertices[obj.data.loops[li].vertex_index].co
            layer.data[li].uv=((math.atan2(co.y,co.x)/math.tau+.5)*4,co.z*5)


# Complete, separately tailored outfit variants (merchant, caravan traveler, artisan).
# Duplicate fabric surfaces with unique cuts, then add a genuine sculpted drape panel.
# The face, hands and boots are common skinned anatomy, not separate characters.
cloth_objects=[o for o in models if any(n in o.name for n in ('Long_linen_tunic','Long_folded_robe','Wide_fabric_sash','Folded_linen_cuff','Folded_headwrap','Wrapped_linen_pleat','Headwrap_tail','Forged_bronze_clasp','Handmade_leather_pouch'))]
# Cloth panel around neck and shoulders, narrowing over upper chest with asymmetric folds.
def drape_panel(setidx,ma):
    vv=[];ff=[];ww=[];N=72;R=24
    for j in range(R):
        t=j/(R-1)
        for k in range(N):
            a=math.tau*k/N;front=max(0,-sin(a));back=max(0,sin(a));side=abs(cos(a))
            # Neck ring widens continuously onto upper shoulders; no loose intersection with arms.
            rx=.080+.159*t;ry=.09+.107*t
            fold=1+.040*sin(a*9+2*t)+.023*sin(a*5-6*t)
            x=rx*cos(a)*fold
            y=-.024+ry*sin(a)*fold
            # Merchant drape hangs left; traveler crosses high; artisan short shoulder shawl.
            depths=[.18+.10*front,.14+.16*front,.095+.065*front]
            z=1.522-t*(depths[setidx-1]+.037*side+.037*sin(a+setidx))
            z+=.012*t*sin(a*8+4*t)
            vv.append((x,y,z))
            h=max(0,1-t*1.7)*.67
            ww.append([('neck01',h),('spine01',1-h)])
    for j in range(R-1):
        for k in range(N):
            a=j*N+k;b=j*N+(k+1)%N;ff.append((a,b,b+N,a+N))
    ob=custom(f'Outfit{setidx:02d}_Layered_shoulder_drape',vv,ff,ma,ww)
    uv=ob.data.uv_layers.new(name='UVMap')
    for poly in ob.data.polygons:
        j,k=divmod(poly.index,N)
        for li,val in zip(poly.loop_indices,[(k/N*7,j/(R-1)*2),((k+1)/N*7,j/(R-1)*2),((k+1)/N*7,(j+1)/(R-1)*2),(k/N*7,(j+1)/(R-1)*2)]):uv.data[li].uv=val
    return ob
# Each cut also has its own material palette obtained from actual photograph-
# textured linen and existing embroidery masks. Preserve gold stitched zones.
palette_material={}
for idx,cloth_tint,head_tint in [(2,(.39,.20,.105),(.58,.48,.34)),(3,(.39,.43,.27),(.22,.25,.24))]:
    for ma in (linen,embroidered_tunic,woven_trim,linen_light,headcloth_border):
        bs=ma.node_tree.nodes.get('Principled BSDF')
        color_node=bs.inputs['Base Color'].links[0].from_node
        im=color_node.image
        arr=np.array(im.pixels[:],dtype=np.float32).reshape(im.size[1],im.size[0],4)[:,:,:3]
        if ma in (linen_light,headcloth_border):
            remap=arr*np.array(head_tint)[None,None,:]/np.array([.75,.68,.53])[None,None,:]
        else:
            # Gold fibers have warm channels already, leave them unchanged.
            hue=np.clip((arr[:,:,1]-arr[:,:,0])/(np.maximum(arr[:,:,1],.001))*.9+.18,0,1)
            ref=np.array([.13,.36,.34]) if ma!=woven_trim else np.array([.064,.18,.17])
            target=np.array(cloth_tint)*(1 if ma!=woven_trim else .53)
            remap=arr*(1-hue[:,:,None])+arr*(target/ref)[None,None,:]*hue[:,:,None]
        variant=ma.copy();variant.name=f'{ma.name}_Outfit{idx:02d}'
        color_link=variant.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].links[0].from_node
        color_link.image=save_pixels(f'{ma.name}_Outfit{idx:02d}',remap)
        palette_material[(idx,ma.name)]=variant
for obj in cloth_objects:
    old_name=obj.name
    obj.name='Outfit01_'+old_name
    for index in (2,3):
        copy=obj.copy();copy.data=obj.data.copy();copy.name=f'Outfit{index:02d}_'+old_name
        bpy.context.collection.objects.link(copy);models.append(copy)
        for k,mat0 in enumerate(copy.data.materials):
            copy.data.materials[k]=palette_material.get((index,mat0.name),mat0)
        for vert in copy.data.vertices:
            x,y,z=vert.co
            if 'Long_folded_robe' in old_name:
                # Caravan split-cut ankle clearance; artisanal shorter practical hem.
                t=max(0,min(1,(1.06-z)/.74))
                vert.co.x=x*(1-(.11 if index==2 else .23)*t)
                vert.co.y=y*(1-(.04 if index==2 else .18)*t)
                vert.co.z=z+(.065 if index==2 else .175)*t*t
            elif 'Headwrap_tail' in old_name:
                t=max(0,min(1,(1.712-z)/.405))
                vert.co.x=x-(.13 if index==2 else .07)*t
                vert.co.z=z+(.015 if index==2 else .115)*t
            elif 'Wide_fabric_sash' in old_name:
                vert.co.z=1.026+(z-1.026)*(.78 if index==2 else .56)
# Layered cream/wool cloth at shoulders: multiple separately cut garments, not texture-only.
for index in (1,2,3):drape_panel(index,palette_material.get((index,linen_light.name),linen_light))

# CMU captured foot and hand trajectories are retargeted through analytic two-link IK.
# The source rig has split humerus, forearm, thigh and shin bones. Pose them in
# armature space with exact chain lengths (and planted feet in stance), avoiding
# the earlier arbitrary Euler-like swings and stiff A-pose. Not mocap.
rig.animation_data_create()
cmu_walk,walk_period=extract_cmu(textures/'cmu_walk.bvh',False)
cmu_run,run_period=extract_cmu(textures/'cmu_run.bvh',True)
def update():bpy.context.view_layer.update()
def point(n):return rig.pose.bones[n].head.copy()
def aim(n,direction):
    b=rig.pose.bones[n];direction=Vector(direction)
    if direction.length<1e-7:return
    current=(b.tail-b.head).normalized();delta=current.rotation_difference(direction.normalized())
    m=delta.to_matrix().to_4x4()@b.matrix;m.translation=b.head.copy();b.matrix=m
    update()
def chain(names,target,pole):
    a,b,c,d=[rig.pose.bones[n] for n in names]
    start=a.head.copy()
    length1=a.bone.length+b.bone.length;length2=c.bone.length+d.bone.length
    ray=Vector(target)-start;dist=max(.02,min(ray.length,length1+length2-.0005));axis=ray.normalized()
    # Stable bend plane. Knees bend forward toward the negative-Y direction; elbows
    # bend naturally toward the body and slightly forward.
    bend=Vector(pole)-axis*Vector(pole).dot(axis)
    if bend.length<.00001:bend=Vector((0,0,1)).cross(axis)
    bend.normalize()
    along=(length1*length1+dist*dist-length2*length2)/(2*dist);h=math.sqrt(max(0,length1**2-along**2))
    elbow=start+axis*along+bend*h
    end=start+axis*dist
    for n in names[:2]:aim(n,elbow-point(n))
    for n in names[2:]:aim(n,end-point(n))
def set_rot(n,axis,angle):
    b=rig.pose.bones[n];local=b.bone.matrix_local.to_quaternion().inverted()@Vector(axis)
    b.rotation_quaternion=Quaternion(local,angle)
def pose(t,style):
    phase=math.tau*t;moving=style!='Idle_Breathing';running=style=='Run_InPlace'
    for b in rig.pose.bones:
        b.rotation_mode='QUATERNION';b.rotation_quaternion=Quaternion();b.location=(0,0,0)
    update()
    # Vertical pelvis adjustment is expressed in the root's local bone coordinates.
    rootp=rig.pose.bones['root']
    cycle=cmu_run if running else cmu_walk
    hipdrop=(-.068 if running else -.036) if moving else -.025
    bob=float(cmu_sample(cycle,'Hips',t)[2]-np.mean(cycle['Hips'][:,2])) if moving else .006*sin(phase)
    shift=(.009*sin(phase) if moving else .014,.008*sin(phase*2),hipdrop+bob)
    rootp.location=rootp.bone.matrix_local.to_3x3().inverted()@Vector(shift)
    set_rot('spine04',(1,0,0),-.085 if running else -.015)
    set_rot('spine02',(0,0,1),.045*sin(phase) if moving else .018*sin(phase))
    set_rot('spine01',(1,0,0),.018*cos(phase) if moving else .012*sin(phase))
    set_rot('head',(0,0,1),-.035*sin(phase) if moving else .022*sin(phase*.999))
    update()
    for side,L in [(1,'L'),(-1,'R')]:
        q=(t+(0 if side==1 else .5))%1
        # Left and right feet alternate stationary contact and smooth heel lift.
        side_name='Left' if side==1 else 'Right'
        if moving:
            ankle=cmu_sample(cycle,side_name+'Foot',t)
            toe=cmu_sample(cycle,side_name+'ToeBase',t)
            # Real foot trajectories captured at 120 Hz; root displacement removed.
            # Match anatomical stance width to the MakeHuman rig, keeping measured lift.
            x=side*max(.076,abs(float(ankle[0]))+.038)
            y=float(ankle[1])
            z=max(.061,float(ankle[2]))
            footpitch=float(np.clip(math.atan2(toe[2]-ankle[2],max(.02,abs(toe[1]-ankle[1])))+0.27,-.45,.40))
        else:
            x=side*.122;y=-.024+side*.018;z=.061;footpitch=0
        chain(['upperleg01.'+L,'upperleg02.'+L,'lowerleg01.'+L,'lowerleg02.'+L],(x,y,z),(0,-1,.04))
        aim('foot.'+L,(side*.075,-cos(footpitch),-.43+sin(footpitch)))
        # Wrist targets fall naturally beside thighs (rather than fixed T or A-pose).
        arm_phase=math.tau*q
        sway=sin(arm_phase)*(.18 if running else .11) if moving else .012*sin(phase+side)
        wy=(-.15 if running else -.045)-sway
        wz=1.14 if running else .962
        if running:wz+=.05*cos(arm_phase)
        wx=side*(.226+(.013 if running else .018)*abs(sin(arm_phase)))
        if moving:
            source_shoulder=cmu_sample(cycle,side_name+'Arm',t)
            source_elbow=cmu_sample(cycle,side_name+'ForeArm',t)
            source_hand=cmu_sample(cycle,side_name+'Hand',t)
            rel=source_hand-source_shoulder
            upper=rig.pose.bones['upperarm01.'+L]
            # Measured shoulder-to-wrist trajectory, normalized to target arm length.
            hand=upper.head+Vector((side*max(.020,abs(float(rel[0]))),float(rel[1]),float(rel[2])))*1.15
            hand.x=side*max(.20,abs(hand.x))
            # Use actor's measured elbow bend plane rather than a constant pole.
            pole=Vector(source_elbow-source_shoulder)
        else:
            hand=Vector((side*.231,-.066+side*.008,.935+.006*sin(phase+side)))
            pole=Vector((side*.10,.80,-.38))
        chain(['upperarm01.'+L,'upperarm02.'+L,'lowerarm01.'+L,'lowerarm02.'+L],hand,pole)
        # The forearm and hand follow a naturally continuous axis; hanging hand is
        # turned by actual thumb landmark, not an arbitrary euler rotation.
        fore=rig.pose.bones['lowerarm02.'+L]
        faxis=(fore.tail-fore.head).normalized()
        desired=(faxis*.82+Vector((0,-.10,-.55))*.18).normalized()
        aim('wrist.'+L,desired)
        b=rig.pose.bones['wrist.'+L];d=(b.tail-b.head).normalized()
        index=point('finger2-1.'+L);pinky=point('finger5-1.'+L)
        thumb=point('finger1-2.'+L)
        current=thumb-(index+pinky)*.5;current-=d*current.dot(d)
        wanted=Vector((0,-1,0));wanted-=d*wanted.dot(d)
        if current.length>1e-6 and wanted.length>1e-6:
            current.normalize();wanted.normalize()
            angle=math.atan2(d.dot(current.cross(wanted)),current.dot(wanted))
            m=Quaternion(d,angle).to_matrix().to_4x4()@b.matrix;m.translation=b.head.copy();b.matrix=m;update()
        index=point('finger2-1.'+L);pinky=point('finger5-1.'+L)
        forward=((index+pinky)*.5-point('wrist.'+L)).normalized()
        palm=(index-pinky).cross(forward).normalized()
        # Palms face in toward the body at rest, relaxed fingers progressively curl.
        if palm.x*side>0:palm=-palm
        for digit in range(2,6):
            # Little and ring fingers curl more strongly than index; thumb remains opposed.
            base=(.36+.11*(digit-2)) if running else (.21+.07*(digit-2))
            for seg in range(1,4):
                n=f'finger{digit}-{seg}.{L}'
                if n not in rig.pose.bones:continue
                b=rig.pose.bones[n];axis=(b.tail-b.head).normalized()
                curl=base*(.72+.24*seg)+.04*sin(phase+digit)
                aim(n,axis+palm*curl)
        for seg in range(1,4):
            n=f'finger1-{seg}.{L}'
            if n not in rig.pose.bones:continue
            b=rig.pose.bones[n];axis=(b.tail-b.head).normalized()
            aim(n,axis+palm*(.14+.05*seg)+(index-b.head).normalized()*.13)

    update()
def action(name,frames):
    a=bpy.data.actions.new(name);a.use_fake_user=True;rig.animation_data.action=a
    animated={'root','spine04','spine02','spine01','head'}
    for L in ['L','R']:
        animated.update(n+'.'+L for n in ['upperleg01','upperleg02','lowerleg01','lowerleg02','foot','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist'])
        animated.update(f'finger{d}-{s}.{L}' for d in range(1,6) for s in range(1,4) if f'finger{d}-{s}.{L}' in rig.pose.bones)
    for i in range(frames+1):
        pose(i/frames,name)
        for n in animated:
            b=rig.pose.bones[n]
            b.keyframe_insert(data_path='rotation_quaternion',frame=i,group=n)
            # Analytic solving maintains exact lengths and rig constraints. Track only
            # intended local root translation; all other bones remain position-locked.
            if n=='root':b.keyframe_insert(data_path='location',frame=i,group=n)
    # 30fps baked samples (linear interpolation) and matching first/last cycle.
    for fc in a.fcurves:
        for k in fc.keyframe_points:k.interpolation='LINEAR'
    rig.animation_data.action=None
    return a
scene=bpy.context.scene;scene.render.fps=30;scene.unit_settings.system='METRIC'
idle=action('Idle_Breathing',105);walk=action('Walk_InPlace',round(30*walk_period));run=action('Run_InPlace',round(30*run_period))
for a in [idle,walk,run]:
    t=rig.animation_data.nla_tracks.new();t.name=a.name;strip=t.strips.new(a.name,0,a);strip.name=a.name
scene.frame_set(0)
# One opaque skinned character, no review geometry, no blendshape animation
# overwriting runtime face/eyelid selections.
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for ob in models:ob.select_set(True)
bpy.context.view_layer.objects.active=rig
if glb:
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_morph=True,export_yup=True,export_vertex_color='NONE')
else:
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'HistoricalTraveler.blend'))
    bpy.ops.export_scene.fbx(filepath=str(out/'HistoricalTraveler.fbx'),use_selection=True,axis_forward='-Z',axis_up='Y',apply_unit_scale=True,add_leaf_bones=False,bake_anim=True,bake_anim_use_nla_strips=True,bake_anim_use_all_actions=False,path_mode='COPY',embed_textures=True)
print('Production avatar:',len(models),'anatomical and cloth meshes;',len(arm.bones),'bones; actions',list(bpy.data.actions.keys()))
