"""Historical male traveler, original outfit on licensed MakeHuman CC0 anatomy.
Base, adult morph, skeleton and skin weights from pinned MakeHuman assets.
The exported meshes omit all concealed body geometry and do not contain nudity.
Blender 4.3.2: blender -b -t 6 --python build_historical_avatar.py -- <assets-dir> <output-dir>
"""
import bpy, math, json, random, sys
import numpy as np
from mathutils import Vector,Quaternion,Matrix
from pathlib import Path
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
linen=material('Natural_handwoven_linen',(.39,.31,.21),'cloth',.91)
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
    vtx=[];faces=[];weights=[];N=80;R=25
    for j in range(R):
        t=j/(R-1);z=1.06-.74*t
        rx=.18+.15*t;ry=.155+.13*t
        for k in range(N):
            a=math.tau*k/N;fold=1+(.018+.085*t)*sin(a*13+.45*sin(t*9))+.025*sin(a*5+t*4)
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
    return custom('Long_folded_robe',vtx,faces,linen,weights)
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
ring_mesh('Wide_fabric_sash',[(0,-.021,.989,.221,.199),(0,-.021,1.012,.222,.201),(0,-.021,1.052,.222,.201),(0,-.021,1.065,.220,.198)],ochre,'spine05',64,9)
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
    custom('Folded_linen_cuff_'+L,cv,cf,linen,[[('lowerarm02.'+L,1)]]*len(cv))

# Fitted soft boots over the real ankle positions.
for side,L in [(1,'L'),(-1,'R')]:
    x=side*.19
    ring_mesh('Stitched_leather_boot_'+L,[(x,-.008,.075,.058,.095),(x,-.017,.13,.065,.069),(x,-.015,.22,.065,.059),(x,-.012,.32,.072,.061)],dark,'lowerleg02.'+L,36,5)
    ellipsoid('Leather_boot_toe_'+L,(x,-.092,.062),(.057,.108,.043),dark,'foot.'+L)
    ellipsoid('Layered_sole_'+L,(x,-.090,.025),(.059,.112,.016),dark,'foot.'+L)
# Cloth cap fitted down onto the real forehead and cranium (actual skull max z=1.748).
# Base is continuous, overlapping pleats are small folds on its surface, not floating tubes.
centerx,centery=0,-.048
cap=ring_mesh('Folded_headwrap',[(0,centery,1.679,.088,.112),(0,centery,1.693,.093,.113),(0,centery,1.719,.094,.109),(0,centery,1.747,.088,.100),(0,centery,1.771,.069,.078),(0,centery,1.783,.030,.037),(0,centery,1.787,.001,.001)],linen_light,'head',80,7)
for layer in range(3):
    points=[]
    for i in range(129):
        a=math.tau*i/128
        rad=.092-.001*layer+.002*sin(a*3+layer)
        points.append((rad*cos(a),centery+rad*1.20*sin(a),1.693+layer*.016+.010*sin(a+layer*.7)))
    tube_mesh('Wrapped_linen_pleat',points,.006,linen_light,'head',10)
# Natural hanging tail behind the head, individual cloth folds across width and a mild twist toward shoulders.
tailv=[];tailf=[];tw=[];N=15;R=18
for j in range(R):
    t=j/(R-1);z=1.712-.215*t
    for k in range(N):
        u=k/(N-1)*2-1
        tailv.append((.048+.018*t+u*(.036-.005*t),.046+.043*t+.005*cos(u*math.pi*3)+.01*t*sin(u*3),z+.011*t*u))
        tw.append([('head',1-.75*t),('neck01',.35*t),('spine01',.4*t)])
for j in range(R-1):
    for k in range(N-1):
        a=j*N+k;tailf.append((a,a+1,a+N+1,a+N))
tail=custom('Headwrap_tail',tailv,tailf,linen_light,tw)
# Beard is a carefully rasterized UV stubble mask on the actual lower jaw below,
# not hair polygons over the nose, eyes, or mouth. The real UV material supplies brows.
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
        upper_bound=1.548+.063*side
        jaw=smooth(1.515,1.535,z)*(1-smooth(upper_bound-.014,upper_bound+.010,z))*smooth(-.07,-.12,y)
        # Deliberately small moustache, above lip and below nose (actual anatomical positions).
        moust=smooth(.010,.017,ax)*(1-smooth(.033,.046,ax))*smooth(1.566,1.572,z)*(1-smooth(1.58,1.591,z))*smooth(-.145,-.17,y)*.7
        brow_z=1.662+.005*np.sin(np.clip((ax-.015)/.046,0,1)*math.pi)
        brow=(1-smooth(.001,.0035,abs(z-brow_z)))*smooth(.011,.018,ax)*(1-smooth(.055,.063,ax))*smooth(-.105,-.126,y)*.68
        value=np.maximum(np.maximum(jaw,moust),brow)*inside
        region=m[lo[1]:hi[1]+1,lo[0]:hi[0]+1];np.maximum(region,value,out=region)
rng_np=np.random.default_rng(884)
dots=np.clip(rng_np.normal(.62,.22,m.shape),.14,.93)
strength=(m*dots*.75)[:,:,None]
skinarr=skinarr*np.array([.88,.79,.71])[None,None,:]
skinarr=skinarr*(1-strength)+np.array([.035,.024,.019])[None,None,:]*strength
skintex=save_pixels('Real_sun_warmed_skin',skinarr)
# Vertex-color multiplier was exported twice in the old FBX and turned the skin clay-dark.
for attr in list(body.data.color_attributes):body.data.color_attributes.remove(attr)
attach_tex(skin,skintex);skin.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.62
skin.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.28
skin.node_tree.nodes.get('Principled BSDF').inputs['Subsurface Weight'].default_value=.06
cloth_orig,cl=source_pixels(textures/'rough_linen_diff.jpg')
linen_n=bpy.data.images.load(str(textures/'rough_linen_nor_gl.jpg'));linen_n.colorspace_settings.name='Non-Color';linen_n.pack()
leather_n=bpy.data.images.load(str(textures/'brown_leather_nor_gl.jpg'));leather_n.colorspace_settings.name='Non-Color';leather_n.pack()
gray=cl.mean(axis=2);grain=np.clip(gray/max(.001,float(np.median(gray))),.48,1.6)
for ma,tint in [(linen,(.53,.43,.29)),(linen_light,(.75,.68,.53)),(ochre,(.22,.095,.047)),(thread,(.56,.36,.14))]:
    im=save_pixels(ma.name,grain[:,:,None]*np.array(tint)[None,None,:]);attach_tex(ma,im,linen_n,.16)
# Leather colored warm brown, with real grain normal map rather than flat black plastic.
attach_tex(dark,save_pixels('Warm_leather',np.array([.14,.073,.035])[None,None,:]*grain[:,:,None]),leather_n,.25)
# True PBR opaque surfaces throughout: no alpha blend sorting across limbs/clothing.
for ma in [skin,linen,linen_light,ochre,dark,thread,black,sclera,iris,pupil,bronze]:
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
for poly in upper.data.polygons:
    for li in poly.loop_indices:
        x,y,z=upper.data.vertices[upper.data.loops[li].vertex_index].co
        upper.data.uv_layers.active.data[li].uv=((math.atan2(y+.025,x)/math.tau+.5)*4,z*5)
# Supply true UVs for generated curved garments / equipment where primitive
# geometry lacks them. Cylindrical coordinates use existing 3D shape.
for obj in models:
    if obj.data.uv_layers:continue
    layer=obj.data.uv_layers.new(name='UVMap')
    for p in obj.data.polygons:
        for li in p.loop_indices:
            co=obj.data.vertices[obj.data.loops[li].vertex_index].co
            layer.data[li].uv=((math.atan2(co.y,co.x)/math.tau+.5)*4,co.z*5)

# True skeletal locomotion with analytic two-link IK for feet and wrists.
# The source rig has split humerus, forearm, thigh and shin bones. Pose them in
# armature space with exact chain lengths (and planted feet in stance), avoiding
# the earlier arbitrary Euler-like swings and stiff A-pose. Not mocap.
rig.animation_data_create()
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
    rootp=rig.pose.bones['root'];hipdrop=(-.092 if running else -.048) if moving else -.025
    bob=(.017 if running else .011)*cos(phase*2) if moving else .006*sin(phase)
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
        if moving:
            duty=.43 if running else .59;amp=.40 if running else .30
            if q<duty:
                f=q/duty;y=-amp+2*amp*f
                z=.061+.016*sin(math.pi*f)**8
                footpitch=.10*sin(math.pi*2*f)
            else:
                f=(q-duty)/(1-duty)
                smoothstep=f*f*(3-2*f);y=amp-2*amp*smoothstep
                z=.061+(.21 if running else .115)*sin(math.pi*f)**1.15
                footpitch=-.23*sin(math.pi*f)
            x=side*(.103+.009*sin(math.pi*q)**2)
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
        chain(['upperarm01.'+L,'upperarm02.'+L,'lowerarm01.'+L,'lowerarm02.'+L],(wx,wy,wz),(-side*.23,.85,-.38))
        # Hanging relaxed palms; the forearm angle changes naturally with the arm swing.
        aim('wrist.'+L,(side*.025,-.06,-1.0) if not running else (side*.06,-.80,-.5))
        index=point('finger2-1.'+L);pinky=point('finger5-1.'+L)
        forward=((index+pinky)*.5-point('wrist.'+L)).normalized()
        palm=(index-pinky).cross(forward).normalized()
        thumb=point('finger1-2.'+L)
        if (thumb-(index+pinky)*.5).dot(palm)<0:palm=-palm
        curl=.64 if running else .22
        for digit in range(2,6):
            for seg in range(1,4):
                n=f'finger{digit}-{seg}.{L}'
                if n not in rig.pose.bones:continue
                b=rig.pose.bones[n];axis=(b.tail-b.head).normalized();d=axis+palm*curl*(1+.15*seg)
                aim(n,d)

    update()
def action(name,frames):
    a=bpy.data.actions.new(name);a.use_fake_user=True;rig.animation_data.action=a
    animated={'root','spine04','spine02','spine01','head'}
    for L in ['L','R']:
        animated.update(n+'.'+L for n in ['upperleg01','upperleg02','lowerleg01','lowerleg02','foot','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist'])
        animated.update(f'finger{d}-{s}.{L}' for d in range(2,6) for s in range(1,4) if f'finger{d}-{s}.{L}' in rig.pose.bones)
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
idle=action('Idle_Breathing',105);walk=action('Walk_InPlace',27);run=action('Run_InPlace',19)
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
