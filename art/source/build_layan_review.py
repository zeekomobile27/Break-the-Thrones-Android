"""Review-only original Layan asset for Lords of the Valley.
Genuine adult female MakeHuman CC0 anatomy, independently fitted handwoven
robe and headscarf, actual articulated rig and conversational gestures.
No male character mesh, no game state, no exposed concealed body geometry.
Run via tools/generate_layan_review.py. Visual approval is always separate.
"""
import bpy, math, json, hashlib, sys
import numpy as np
from mathutils import Vector, Quaternion, Matrix
from mathutils.bvhtree import BVHTree
from pathlib import Path

args=sys.argv[sys.argv.index('--')+1:]
if len(args)!=3:raise RuntimeError('expected verified source directory, texture directory, review GLB')
src,tex,out=map(Path,args)
out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
# Genuine MakeHuman base + female adult morphology (not a male mesh recolor).
verts=[];uvs=[];faces={};group=''
for line in (src/'base.obj').open():
    if line.startswith('v '):verts.append(tuple(map(float,line.split()[1:4])))
    elif line.startswith('vt '):uvs.append(tuple(map(float,line.split()[1:3])))
    elif line.startswith('g '):group=line.split(maxsplit=1)[1].strip()
    elif line.startswith('f '):faces.setdefault(group,[]).append([tuple(int(x)-1 for x in f.split('/')[:2]) for f in line.split()[1:]])
v=np.asarray(verts,dtype=float)
def delta(name):
    d=np.zeros_like(v)
    for line in (src/name).open():
        t=line.split()
        if len(t)==4 and t[0].isdigit():d[int(t[0])]=list(map(float,t[1:]))
    return d
v+=delta('adult-female.target')+.18*delta('head-oval.target')+.08*delta('head-age-incr.target')
body_idx=np.unique([i for face in faces['body'] for i,_ in face])
ground=v[body_idx,1].min()
v=np.column_stack((v[:,0]*.1,-v[:,2]*.1,(v[:,1]-ground)*.1))
height=float(v[body_idx,2].max())
assert 1.50<height<1.75,('adult female height',height)
sk=json.loads((src/'default.mhskel').read_text())
weight_data=json.loads((src/'default_weights.mhw').read_text())['weights']
def joint(n):return Vector(v[sk['joints'][n]].mean(axis=0))
arm=bpy.data.armatures.new('Layan_AnatomicalSkeleton');rig=bpy.data.objects.new('Layan_Rig',arm)
bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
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
weights={}
for name,rows in weight_data.items():
    if name not in arm.bones:continue
    for i,val in rows:
        if val>0:weights.setdefault(i,[]).append((name,float(val)))
models=[];weight_errors=[]
def bind(obj,bindings):
    if len(bindings)!=len(obj.data.vertices):raise RuntimeError('skin vertex count mismatch')
    vg={}
    for i,items in enumerate(bindings):
        valid=[(name,float(w)) for name,w in items if w>0 and name in arm.bones]
        valid=sorted(valid,key=lambda x:-x[1])[:4]
        total=sum(w for _,w in valid)
        if total<1e-8:raise RuntimeError(('unbound vertex',obj.name,i))
        for name,w in valid:
            if name not in vg:vg[name]=obj.vertex_groups.new(name=name)
            vg[name].add([i],w/total,'REPLACE')
    for q in obj.data.vertices:
        err=abs(sum(g.weight for g in q.groups)-1.)
        if err>1e-5:weight_errors.append((obj.name,q.index,err))
    mod=obj.modifiers.new('Layan_AnatomicalSkin','ARMATURE');mod.object=rig
    obj.parent=rig;models.append(obj)
def obj_mesh(name,points,polys,mat,bindings,uv_faces=None):
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(points,[],polys);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj);mesh.materials.append(mat)
    for p in mesh.polygons:p.use_smooth=True
    if uv_faces:
        uv=mesh.uv_layers.new(name='UVMap')
        for poly,row in zip(mesh.polygons,uv_faces):
            for li,xy in zip(poly.loop_indices,row):uv.data[li].uv=xy
    bind(obj,bindings)
    return obj
def original_geometry(name,group,test,mat,adjust=lambda p:p):
    rows=[f for f in faces[group] if test(v[[i for i,_ in f]])]
    idx=sorted({i for f in rows for i,_ in f});lookup={i:k for k,i in enumerate(idx)}
    if not idx:raise RuntimeError('missing anatomy/cloth '+name)
    return obj_mesh(name,[tuple(adjust(v[i].copy())) for i in idx],[[lookup[i] for i,_ in f] for f in rows],mat,
        [weights.get(i,[]) for i in idx],[[uvs[u] for _,u in f] for f in rows])
def material(name,color,rough=.8,metal=0):
    m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    return m
def image_pixels(path,size):
    im=bpy.data.images.load(str(path),check_existing=False)
    if tuple(im.size)!=(size,size):im.scale(size,size)
    a=np.empty(size*size*4,dtype=np.float32);im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(size,size,4)
def generated_img(name,arr):
    h,w=arr.shape[:2];im=bpy.data.images.new(name,width=w,height=h,alpha=True)
    im.pixels.foreach_set(np.asarray(arr,np.float32).ravel())
    generated=tex/'layan-generated';generated.mkdir(parents=True,exist_ok=True)
    im.filepath_raw=str((generated/(name+'.png')).resolve());im.file_format='PNG';im.save();im.pack()
    return im
def attach_texture(mat,img,normal=None):
    nt=mat.node_tree;bs=nt.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(1,1,1,1)
    t=nt.nodes.new('ShaderNodeTexImage');t.image=img;nt.links.new(t.outputs['Color'],bs.inputs['Base Color'])
    if normal is not None:
        n=nt.nodes.new('ShaderNodeTexImage');n.image=normal
        nm=nt.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.40
        nt.links.new(n.outputs['Color'],nm.inputs['Color']);nt.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
    return mat
# Original historical palette, tinted from pinned CC0 woven rough linen. The
# original fiber texture and normal map are genuine; no modern logos/patterns.
linen=image_pixels(tex/'rough_linen_diff.jpg',512)
grain=np.clip(linen[:,:,:3].mean(axis=2)/max(.01,float(linen[:,:,:3].mean())),.65,1.40)
norm=bpy.data.images.load(str(tex/'rough_linen_nor_gl.jpg'),check_existing=True);norm.colorspace_settings.name='Non-Color'
def cloth(name,color):
    arr=np.ones((512,512,4),dtype=np.float32);arr[:,:,:3]=np.clip(grain[:,:,None]*np.array(color),0,1)
    return attach_texture(material(name,color,.91),generated_img(name+'_woven_albedo',arr),norm)
robe=cloth('Layan_Dusty_madder_robe',(.40,.24,.20))
shawl=cloth('Layan_Deep_indigo_headscarf',(.15,.23,.27))
trim=cloth('Layan_Unbleached_flax_trim',(.58,.47,.30))
scarf_trim=cloth('Layan_Subtle_scarf_binding',(.35,.30,.24))
belt=cloth('Layan_Woven_waist_sash',(.24,.12,.09))
skin=material('Layan_Adult_female_bronze_skin',(.68,.53,.42),.84)
skin.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.25
leather=material('Layan_Dark_tanned_leather',(.12,.071,.035),.88)
sclera=material('Layan_Natural_sclera',(.78,.73,.64),.39)
iris=material('Layan_Deep_brown_iris',(.095,.051,.028),.35)
pupil=material('Layan_Pupil',(.008,.006,.005),.30)

# Only the adult face/head and hands are exported as skin. The entire
# concealed body surface is absent, not hidden behind an opaque placeholder.
wrist={}
for sg,L in [(1,'L'),(-1,'R')]:
    b=arm.bones['wrist.'+L];wrist[L]=(np.asarray(b.head_local),np.asarray((b.tail_local-b.head_local).normalized()))
def hand_progress(points,L):
    p,d=wrist[L];return (points-p)@d
head=original_geometry('Layan_Exposed_face','body',lambda p:np.all(p[:,2]>1.378),skin)
hands={}
for sg,L in [(1,'L'),(-1,'R')]:
    hands[L]=original_geometry('Layan_Exposed_hand_'+L,'body',lambda p,sg=sg,L=L:np.all(p[:,0]*sg>.32) and np.all(hand_progress(p,L)>-.027),skin)

# Strip all unused UV skin texels. The production-quality female photo atlas
# is licensed, but no hidden torso/anatomy texture is needed by this model.
N=1024;original=image_pixels(tex/'layan_female_bronze.png',N)
mask=np.zeros((N,N),dtype=bool)
for ob in [head,*hands.values()]:
    uv=ob.data.uv_layers.active.data
    for poly in ob.data.polygons:
        row=np.array([tuple(uv[i].uv) for i in poly.loop_indices])*(N-1)
        for k in range(1,len(row)-1):
            a,b,c=row[0],row[k],row[k+1]
            lo=np.maximum(0,np.floor(np.minimum(np.minimum(a,b),c)).astype(int)-2)
            hi=np.minimum(N-1,np.ceil(np.maximum(np.maximum(a,b),c)).astype(int)+2)
            yy,xx=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
            pts=np.stack((xx,yy),axis=-1);ab=b-a;ac=c-a
            den=ab[0]*ac[1]-ab[1]*ac[0]
            if abs(den)<1e-8:continue
            d=pts-a;u=(d[...,0]*ac[1]-d[...,1]*ac[0])/den;w=(ab[0]*d[...,1]-ab[1]*d[...,0])/den
            mask[lo[1]:hi[1]+1,lo[0]:hi[0]+1]|=(u>=-.03)&(w>=-.03)&(u+w<=1.03)
for _ in range(4):
    mask=np.logical_or.reduce([mask,np.roll(mask,1,axis=0),np.roll(mask,-1,axis=0),np.roll(mask,1,axis=1),np.roll(mask,-1,axis=1)])
# Blender byte-image pixels and the emitted PNG retain source sRGB encoding.
# Convert explicitly to linear light, attenuate only the original exposed
# complexion a little (red slightly more than green/blue), and preserve
# highlights and all fine photo detail; then encode back to sRGB. Neutral
# lighting already shows natural bronze, so no dramatic recolor.
def to_linear(x):return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def to_srgb(x):return np.where(x<=.0031308,x*12.92,1.055*np.maximum(x,0)**(1/2.4)-.055)
rgb=np.clip(original[mask,:3],0,1);linear=to_linear(rgb)
luma=linear@np.array([.2126,.7152,.0722])
highlight=np.clip((luma-.42)/.36,0,1);highlight=highlight*highlight*(3-2*highlight)
strength=.76+.22*highlight
factor=1-strength[:,None]*(1-np.array([.65,.72,.74]))
toned=to_srgb(linear*factor)
masked=np.empty_like(original);masked[:]=[.62,.47,.38,1];masked[mask]=original[mask];masked[mask,:3]=toned
skin_tone_audit={'source_srgb_mean':rgb.mean(axis=0).tolist(),'review_srgb_mean':toned.mean(axis=0).tolist(),
    'source_linear_luma_mean':float(luma.mean()),'review_linear_luma_mean':float((to_linear(toned)@np.array([.2126,.7152,.0722])).mean()),
    'highlight_strength_min':float(strength.min()),'highlight_strength_max':float(strength.max())}
coverage=float(mask.mean());assert .005<coverage<.45,('unexpected skin UV coverage',coverage)
attach_texture(skin,generated_img('Layan_face_and_hands_only',masked))

# Loose upper gown based on actual continuous helper surface. A full front
# chest radius, ample sleeves and a high closure, not skin-tight body shapes.
def upper_test(p):
    if not np.all(p[:,2]>.86):return False
    if np.max(p[:,2])>1.432:return False
    for sg,L in [(1,'L'),(-1,'R')]:
        if np.all(p[:,0]*sg>.27) and np.any(hand_progress(p,L)>-.010):return False
    return True
def smoothstep(x):
    t=float(np.clip(x,0,1));return t*t*(3-2*t)
def upper_fit(p):
    x,y,z=p
    base=np.array((x*1.075,-.03+(y+.03)*1.085,z))
    if .94<z<1.38:
        cy=-.045
        # Rounded, loose shoulder/chest profile rather than broad square
        # shoulder line; keep full modest clearance and the waist seam.
        rx=np.interp(z,[.94,1.08,1.18,1.25,1.31,1.36],[.181,.195,.202,.202,.194,.174])
        ry=np.interp(z,[.94,1.08,1.18,1.25,1.31,1.36],[.153,.157,.170,.174,.155,.116])
        ang=math.atan2((y-cy)/ry,x/rx)
        fold=1+.016*math.sin(12*ang+z*15)
        fit=np.array([rx*math.cos(ang)*fold,cy+ry*math.sin(ang)*fold,z])
        fade=smoothstep((z-.94)/.035)*smoothstep((1.38-z)/.055)
        base=base*(1-fade)+fit*fade
    if abs(x)>.175:
        L='L' if x>0 else 'R'
        joint_names=['upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']
        joints=[np.asarray(arm.bones[n+'.'+L].head_local) for n in joint_names]
        candidates=[]
        for a,b in zip(joints,joints[1:]):
            d=b-a;q=a+np.clip((p-a)@d/(d@d),0,1)*d
            candidates.append((float(np.linalg.norm(p-q)),q))
        _,q=min(candidates,key=lambda row:row[0])
        progress=float(hand_progress(p[None,:],L)[0])
        scale=1.08+.08*np.clip((-progress-.018)/.06,0,1)
        sleeve=q+(p-q)*scale
        # Blend the actual sleeve centerline continuously into the torso
        # across the shoulder; distal forearm/cuff remains bit-for-bit fit.
        blend=smoothstep((abs(x)-.175)/.085)
        base=base*(1-blend)+sleeve*blend
    return tuple(base)
upper=original_geometry('Layan_Loose_long_sleeved_gown','helper-tights',upper_test,robe,upper_fit)
# Restrained rest-space smoothing only at shoulder seam/upper chest.
# No vertex deletion, no reweighting, no changes at wrist or lower skirt.
adj=[[] for _ in upper.data.vertices]
for e in upper.data.edges:
    a,b=e.vertices;adj[a].append(b);adj[b].append(a)
coords=np.asarray([tuple(x.co) for x in upper.data.vertices],float)
orig_coords=coords.copy()
weights_smooth=np.array([smoothstep((p[2]-1.16)/.075)*smoothstep((1.39-p[2])/.055)*smoothstep((.268-abs(p[0]))/.052) for p in coords])
for _ in range(4):
    prev=coords.copy()
    for i,neigh in enumerate(adj):
        if neigh and weights_smooth[i]>0:
            coords[i]=prev[i]+.32*weights_smooth[i]*(prev[neigh].mean(axis=0)-prev[i])
for i,p in enumerate(coords):upper.data.vertices[i].co=tuple(p)
upper.data.update()
shoulder_smooth_max=float(np.max(np.linalg.norm(coords-orig_coords,axis=1)))
assert shoulder_smooth_max<.04,('excessive shoulder smoothing',shoulder_smooth_max)
# Distal woven cuff follows the forearm, not the fingers/wrist flex.
# Preserve all original skin bindings further up the sleeve.
for vert in upper.data.vertices:
    p=np.asarray(vert.co)
    if abs(p[0])<.30:continue
    L='L' if p[0]>0 else 'R'
    progress=float(hand_progress(p[None,:],L)[0])
    blend=float(np.clip((progress+.055)/.035,0,1))
    if blend<=0:continue
    target='lowerarm02.'+L
    vg=upper.vertex_groups.get(target) or upper.vertex_groups.new(name=target)
    old={q.group:q.weight for q in vert.groups}
    combined={idx:w*(1-blend) for idx,w in old.items()}
    combined[vg.index]=combined.get(vg.index,0)+blend
    keep=sorted([(idx,w) for idx,w in combined.items() if w>1e-8],key=lambda row:-row[1])[:4]
    normalizer=sum(w for _,w in keep)
    for idx in old:upper.vertex_groups[idx].remove([vert.index])
    for idx,w in keep:upper.vertex_groups[idx].add([vert.index],w/normalizer,'REPLACE')
    if abs(sum(q.weight for q in vert.groups)-1.)>1e-5:weight_errors.append((upper.name,vert.index,'cuff taper'))

# Continuous loose folded full-length gown; no legs or body visible below it.
P=[];F=[];W=[];U=[];rings=36;segments=72
# Join the skirt directly to the measured torso surface rather than
# exposing the edge of a wide rigid tube under the fitted sash.
upper_vertices=[tuple(q.co) for q in upper.data.vertices]
upper_torso_faces=[tuple(poly.vertices) for poly in upper.data.polygons if all(abs(upper_vertices[i][0])<.265 for i in poly.vertices)]
upper_torso=BVHTree.FromPolygons(upper_vertices,upper_torso_faces,all_triangles=False)
waist_support={}
for j in range(rings):
    t=j/(rings-1);z=.97-.876*t;rx=.196+.105*t;ry=.164+.094*t
    for k in range(segments):
        a=math.tau*k/segments;fold=1+(.024+.068*t)*math.sin(a*11+.37*math.sin(t*7))+.015*math.sin(a*5+t*4)
        x=rx*math.cos(a)*fold;y=-.035+ry*math.sin(a)*fold
        height=z+.006*t*math.sin(a*7)
        if t<.16:
            center=Vector((0,-.035,height));radial=Vector((x,y+.035,0));u=radial.normalized()
            if t<.065:
                hit=upper_torso.ray_cast(center+.265*u,-u,.265)[0]
                assert hit is not None,('skirt seam ray missed upper robe',j,k)
                measured=(hit-center).dot(u)+.004
                assert .075<measured<.245
                waist_support[k]=measured
            measured=waist_support[k]
            fitted=measured+(radial.length-measured)*smoothstep(t/.16)
            x=fitted*u.x;y=-.035+fitted*u.y
        P.append((x,y,height))
        W.append([('spine05',1-t*.65),('root',t*.65)])
for j in range(rings-1):
    t=j/(rings-1);q=(j+1)/(rings-1)
    for k in range(segments):
        a=j*segments+k;b=j*segments+(k+1)%segments
        F.append((a,a+segments,b+segments,b))
        U.append([(k/segments*5,t*4),(k/segments*5,q*4),((k+1)/segments*5,q*4),((k+1)/segments*5,t*4)])
lower=obj_mesh('Layan_Full_length_folded_gown',P,F,robe,W,U)
lower.data.materials.append(trim)
for poly in lower.data.polygons:
    if poly.index//segments>=rings-3:poly.material_index=1

# The independently authored head covering follows the measured adult head
# envelope, with a shaped face opening and cloth drape into both shoulders.
# Full scalp and neck remain modestly covered; actual face stays exposed.
# Lower scarf drape envelops the ACTUAL fitted upper-gown cross sections,
# not a guessed radius through the chest. The opening follows a smooth oval
# arch above the forehead. Delicate binding stops where the opening closes.
control=np.array([
 (1.265,.202,.174,-.044,.83),(1.295,.186,.156,-.045,.68),
 (1.335,.121,.115,-.052,.54),(1.365,.100,.113,-.057,.52),
 (1.392,.086,.109,-.060,.90),(1.420,.090,.116,-.063,1.19),
 (1.450,.100,.122,-.056,1.27),(1.480,.107,.129,-.057,1.32),
 (1.510,.107,.124,-.049,1.31),(1.535,.096,.115,-.048,1.23),
 (1.555,.089,.112,-.047,1.00),(1.574,.078,.106,-.045,.57),
 (1.585,.072,.099,-.046,0.001),(1.595,.067,.088,-.047,.001),
 (1.612,.043,.062,-.048,.001),(1.627,.010,.016,-.048,.001)])
gown_points=np.asarray([tuple(q.co) for q in upper.data.vertices],float)
zs=sorted(set(np.r_[np.linspace(1.265,1.627,33),control[:,0]]))
profiles=[]
for z in zs:
    rx,ry,cy,opening=[float(np.interp(z,control[:,0],control[:,k])) for k in range(1,5)]
    if z<=1.365:
        # Actual nearby garment vertices, including shoulder seam but not
        # distal sleeves. The lower drape has positive cloth clearance.
        near=gown_points[(np.abs(gown_points[:,2]-z)<.020)&(np.abs(gown_points[:,0])<.257)]
        if len(near)>5:
            rx=max(rx,float(np.max(np.abs(near[:,0])))+.014)
            ry=max(ry,float(np.max(np.abs(near[:,1]-cy)))+.014)
            radial=np.sqrt((near[:,0]/rx)**2+((near[:,1]-cy)/ry)**2)
            extra=max(1.,float(radial.max())*1.065);rx*=extra;ry*=extra
    if z>1.535:
        # Top of the window is a rounded ellipse: half width follows sqrt
        # of distance to its crown, eliminating the two sharp peak edges.
        q=float(np.clip((z-1.535)/.050,0,1))
        half_width=.090*math.sqrt(max(0,1-q*q))
        opening=math.asin(min(.985,half_width/max(.01,rx))) if z<1.585 else .001
    profiles.append((z,rx,ry,cy,opening))
# Smooth only the lower profile lateral curve, but never shrink any radius
# below its already verified rest-space garment envelope.
orig_profiles=np.array(profiles,float)
prof=orig_profiles.copy()
for _ in range(3):
    prev=prof.copy()
    for j in range(1,len(prof)-1):
        if prof[j,0]<1.377:
            for k in (1,2):prof[j,k]=max(orig_profiles[j,k],.25*prev[j-1,k]+.5*prev[j,k]+.25*prev[j+1,k])
profiles=[tuple(row) for row in prof]
P=[];F=[];W=[];U=[];S=72
# The R7 neck/head profile is numerically clear, but its lower horizontal
# ring looked like armor. Preserve the rounded head and safe rear neck.
# Below the neck, author an asymmetrically descending shawl: short over the
# shoulder tops, soft long folds down the upper chest and back. Fit each
# angular ray to the local ACTUAL gown, not one broad circular shoulder
# envelope, so cloth lies close and falls vertically without lateral wings.
drape_start=1.372
drape_radii=[];hem_heights=[]
for j,(z,rx,ry,cy,opening) in enumerate(profiles):
    ring=[]
    for k in range(S+1):
        # Below the face, bring the two edges together into a narrow
        # naturally overlapping-looking front seam. The neck opening and
        # actual face geometry above 1.392m remain untouched. An open
        # mantle all the way down created two rigid shoulder epaulettes.
        draped_opening=opening
        if z<1.392:
            draped_opening=.004+(opening-.004)*smoothstep((z-1.345)/.047)
        seam_shift=.065*smoothstep((1.392-z)/.127) if z<1.392 else 0.
        a=seam_shift+draped_opening+(math.tau-2*draped_opening)*k/S
        fold=1+.017*math.sin(a*9+(z-1.265)*12)+.006*math.sin(a*17-(z-1.265)*8)
        rear=max(0.,-math.cos(a))
        pad=.018*math.exp(-((z-1.375)/.032)**4)*rear
        bx=(rx*fold+pad)*math.sin(a);by=-(ry*fold+pad)*math.cos(a)
        radius=math.hypot(bx,by);ux=bx/max(radius,1e-8);uy=by/max(radius,1e-8)
        height=z+.0012*math.sin(a*5)
        s=0.
        if z<drape_start:
            s=float(np.clip((drape_start-z)/(drape_start-1.265),0,1))
            theta=math.atan2(ux,-uy);side=abs(ux);front=max(0.,-uy)
            # Back and frontal tails descend to chest height; side hem is
            # naturally higher over each shoulder. A slight asymmetric
            # cloth fall is reflected in geometry, not a painted shadow.
            edge_z=1.182+.166*side**2.3-.025*front**2+.007*math.sin(theta+.8)
            height=drape_start-s*(drape_start-edge_z)+.002*s*math.sin(theta*7+1.5*s)
            # Measured gown support along the exact angular ray at this
            # actual height. Neighbors in angle/z give a conservative
            # fabric clearance margin while preserving a compact drape.
            near=gown_points[np.abs(gown_points[:,2]-height)<.022]
            if len(near)>0:
                ang=np.arctan2(near[:,0],-(near[:,1]-cy))
                delta=np.abs((ang-theta+math.pi)%math.tau-math.pi)
                section=near[delta<.22]
            else:section=np.empty((0,3))
            if len(section)>2:
                r=np.sqrt(section[:,0]**2+(section[:,1]-cy)**2)
                # Support over actual shoulder/chest folds. Positive
                # small diagonal cloth folds never subtract clearance.
                required=float(r.max())+.023+.002*side
            else:
                required=.012+math.hypot(float(np.interp(height,control[:,0],control[:,1]))*ux,
                                          float(np.interp(height,control[:,0],control[:,2]))*uy)
            # An envelope over nearby angular samples can form lateral
            # hard shelves; use the actual fitted robe ray wherever it
            # intersects and keep the conservative fallback for holes.
            ray_dir=Vector((ux,uy,0));ray_center=Vector((0,cy,height))
            surface=upper_torso.ray_cast(ray_center+.31*ray_dir,-ray_dir,.31)[0]
            measured_ray=False
            if surface is not None:
                exact=(surface-ray_center).dot(ray_dir)
                if .035<exact<.275:
                    required=exact+.022+.002*side
                    measured_ray=True
            blend=smoothstep(s/.27)
            # Once the robe is measured at the true drape height, the
            # old wider unwarped horizontal envelope is unnecessary.
            radius=required if measured_ray else max(required,radius*(1-blend)+required*blend)
            radius+=.0045*s*(.5+.5*math.sin(theta*7+1.2*s+.65*math.sin(theta*3)))
            if j==0:hem_heights.append(height);drape_radii.append(radius)
        ring.append((radius,ux,uy,height,s))
    # Smooth local angular radius variation without ever removing measured
    # support. This rounds the cloth folds instead of sharp triangle facets.
    rs=np.array([q[0] for q in ring]);radius_floor=rs.copy()
    if z<drape_start:
        for _ in range(2):
            prev=rs.copy()
            for k in range(1,S):rs[k]=max(radius_floor[k],.22*prev[k-1]+.56*prev[k]+.22*prev[k+1])
    for k,(_,ux,uy,height,s) in enumerate(ring):
        P.append((rs[k]*ux,cy+rs[k]*uy,height))
        blend=smoothstep((z-1.30)/.11)
        # Long hanging ends primarily follow upper torso rather than
        # swinging rigidly with the head; upper scarf remains identical.
        neck=(1-blend)*.66*(1-.63*s)
        W.append([('head',blend),('neck01',neck),('spine02',1-blend-neck)])
drape_hem_audit={'min_height_m':min(hem_heights),'max_height_m':max(hem_heights),'max_radius_m':max(drape_radii),'height_spread_m':max(hem_heights)-min(hem_heights)}
for j in range(len(profiles)-1):
    for k in range(S):
        a=j*(S+1)+k;b=a+1
        F.append((a,b,b+S+1,a+S+1))
        U.append([(k/S*3,j/(len(profiles)-1)*2),((k+1)/S*3,j/(len(profiles)-1)*2),((k+1)/S*3,(j+1)/(len(profiles)-1)*2),(k/S*3,(j+1)/(len(profiles)-1)*2)])
top=len(P);P.append((0,-.048,1.630));W.append([('head',1)])
for k in range(S):
    a=(len(profiles)-1)*(S+1)+k;F.append((a,a+1,top));U.append([(k/S*3,2),((k+1)/S*3,2),(.5,2.02)])
hood=obj_mesh('Layan_Draped_indigo_headscarf',P,F,shawl,W,U)
hood.data.materials.append(scarf_trim)
for poly in hood.data.polygons:
    j,k=divmod(poly.index,S)
    if j<len(profiles)-1 and k in (0,S-1) and 1.385<profiles[j][0]<1.585 and profiles[j][4]>.06:poly.material_index=1
for m in [robe,shawl,trim,belt,scarf_trim]:m.use_backface_culling=False

# Modest fabric waist sash, closed soft leather shoes and actual eye sockets.
# Use the authored upper robe and skirt meshes to fit the woven sash
# along actual torso rays, rather than a detached elliptical belt.
P=[];F=[];W=[];U=[];sash_gap=[];sash_floor=[];sash_rows=6;sash_segments=96
robe_trees=[]
for cloth_obj in (upper,lower):
    cloth_verts=[tuple(q.co) for q in cloth_obj.data.vertices]
    torso_faces=[tuple(poly.vertices) for poly in cloth_obj.data.polygons if all(abs(cloth_verts[i][0])<.265 for i in poly.vertices)]
    robe_trees.append(BVHTree.FromPolygons(cloth_verts,torso_faces,all_triangles=False))
for j in range(sash_rows):
    t=j/(sash_rows-1)
    for k in range(sash_segments):
        a=math.tau*k/sash_segments;u=Vector((math.cos(a),math.sin(a),0))
        z=.982+.037*t+.0016*math.sin(a*3+.5)+.0010*math.sin(a*7+t*1.6)
        center=Vector((0,-.035,z));origin=center+.265*u
        hits=[tree.ray_cast(origin,-u,.265)[0] for tree in robe_trees]
        outer=[(h-center).dot(u) for h in hits if h is not None]
        assert outer,('sash ray missed garment',j,k)
        base=max(outer);assert .075<base<.245,('invalid sash radius',base,j,k)
        gap=.010+.0018*math.sin(math.pi*t)**2+.0012*(.5+.5*math.sin(a*9+1.3*t))
        P.append(tuple(center+(base+gap)*u));W.append([('spine05',1)])
        sash_gap.append(gap);sash_floor.append(base)
for j in range(sash_rows-1):
    t=j/(sash_rows-1);q=(j+1)/(sash_rows-1)
    for k in range(sash_segments):
        n=(k+1)%sash_segments;a=j*sash_segments+k;b=j*sash_segments+n
        F.append((a,b,b+sash_segments,a+sash_segments))
        U.append([(k/sash_segments*3,t),((k+1)/sash_segments*3,t),((k+1)/sash_segments*3,q),(k/sash_segments*3,q)])
sash_fit_audit={'samples':len(sash_gap),'min_surface_offset_m':min(sash_gap),'max_surface_offset_m':max(sash_gap),'measured_robe_radius_min_m':min(sash_floor),'measured_robe_radius_max_m':max(sash_floor)}
assert sash_fit_audit['samples']==576 and .009<=min(sash_gap)<=max(sash_gap)<.014
sash=obj_mesh('Layan_Woven_sash',P,F,belt,W,U)
shoes={}
for sg,L in [(1,'L'),(-1,'R')]:
    shoes[L]=original_geometry('Layan_Closed_leather_shoe_'+L,'helper-tights',lambda p,sg=sg:np.all(p[:,0]*sg>0) and np.max(p[:,2])<.145,leather,
        lambda p:(p[0]*1.045,p[1]*1.04,max(.004,p[2]+.007)))
def eye_sphere(name,c,scale,mat,bone):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,location=c)
    o=bpy.context.object;o.name=name;o.scale=scale;bpy.ops.object.transform_apply(location=True,rotation=False,scale=True)
    o.data.materials.append(mat)
    for p in o.data.polygons:p.use_smooth=True
    bind(o,[[(bone,1)]]*len(o.data.vertices));return o
for sg,L in [(1,'L'),(-1,'R')]:
    eyev=v[list({i for f in faces['helper-'+L.lower()+'-eye'] for i,_ in f})]
    c=eyev.mean(axis=0);rx,ry,rz=np.ptp(eyev,axis=0)*.5
    eye_sphere('Layan_Eye_sclera_'+L,c,(rx,ry,rz),sclera,'head')
    eye_sphere('Layan_Brown_iris_'+L,(c[0],c[1]-ry+.0008,c[2]),(.0061,.002,.0061),iris,'head')
    eye_sphere('Layan_Pupil_'+L,(c[0],c[1]-ry-.0007,c[2]),(.0030,.0018,.0030),pupil,'head')
assert not weight_errors,weight_errors[:5]
print('Layan adult height',height,'masked UV coverage',coverage,'meshes',len(models),'bones',len(arm.bones))

def update():bpy.context.view_layer.update()
def point(n):return rig.pose.bones[n].head.copy()
def aim(n,direction):
    b=rig.pose.bones[n];direction=Vector(direction)
    if direction.length<1e-8:return
    current=(b.tail-b.head).normalized();delta=current.rotation_difference(direction.normalized())
    m=delta.to_matrix().to_4x4()@b.matrix;m.translation=b.head.copy();b.matrix=m
    # Preserve fixed anatomical bone translations and unit scale after
    # world-space aim decomposition. Never accumulate pose scale/shear.
    b.location=(0,0,0);b.scale=(1,1,1);update()
def rotate(n,axis,angle):
    b=rig.pose.bones[n];local=b.bone.matrix_local.to_quaternion().inverted()@Vector(axis);b.rotation_quaternion=Quaternion(local,angle)
def chain(names,target,pole):
    a,b,c,d=[rig.pose.bones[n] for n in names];start=a.head.copy()
    l1=a.bone.length+b.bone.length;l2=c.bone.length+d.bone.length
    ray=Vector(target)-start;dist=ray.length
    if not abs(l1-l2)+.001<dist<l1+l2-.001:raise RuntimeError(('unreachable gesture',names[0],dist,l1,l2))
    axis=ray.normalized();bend=Vector(pole)-axis*Vector(pole).dot(axis)
    if bend.length<1e-5:raise RuntimeError('degenerate bend plane')
    bend.normalize();along=(l1*l1+dist*dist-l2*l2)/(2*dist)
    mid=start+axis*along+bend*math.sqrt(max(0,l1*l1-along*along))
    for n in names[:2]:aim(n,mid-point(n))
    for n in names[2:]:aim(n,Vector(target)-point(n))
def pose_arm(sg,L,lifting,phase):
    hand=Vector((sg*(.285+.015*lifting),-.080-.245*lifting,.925+.185*lifting+.004*math.sin(phase+sg)))
    chain([n+'.'+L for n in ['upperarm01','upperarm02','lowerarm01','lowerarm02']],hand,(sg*.18,.83,-.46))
    fore=rig.pose.bones['lowerarm02.'+L];d=(fore.tail-fore.head).normalized()
    aim('wrist.'+L,(d*.96+Vector((0,-.08,-.25))*.04).normalized())
    idx=point('finger2-1.'+L);pinky=point('finger5-1.'+L)
    forward=((idx+pinky)*.5-point('wrist.'+L)).normalized()
    palm=(idx-pinky).cross(forward).normalized()
    if palm.x*sg>0:palm=-palm
    # Gentle forearm-aligned wrist twist: palm inward at rest, slightly
    # outward/up during speech. It avoids folding the hand into its cuff.
    wrist_b=rig.pose.bones['wrist.'+L];axis=(wrist_b.tail-wrist_b.head).normalized()
    current=palm-axis*palm.dot(axis)
    wanted=Vector((-sg*(1-.48*lifting),-.40*lifting,.70*lifting));wanted-=axis*wanted.dot(axis)
    if current.length>1e-6 and wanted.length>1e-6:
        current.normalize();wanted.normalize()
        angle=math.atan2(axis.dot(current.cross(wanted)),current.dot(wanted))
        angle=max(-.85,min(.85,angle))
        m=Quaternion(axis,angle).to_matrix().to_4x4()@wrist_b.matrix;m.translation=wrist_b.head.copy();wrist_b.matrix=m
        wrist_b.location=(0,0,0);wrist_b.scale=(1,1,1);update()
    idx=point('finger2-1.'+L);pinky=point('finger5-1.'+L)
    forward=((idx+pinky)*.5-point('wrist.'+L)).normalized()
    palm=(idx-pinky).cross(forward).normalized()
    if palm.x*sg>0:palm=-palm
    for digit in range(2,6):
        for seg in range(1,4):
            n=f'finger{digit}-{seg}.{L}'
            if n not in rig.pose.bones:continue
            b=rig.pose.bones[n];axis=(b.tail-b.head).normalized()
            aim(n,axis+palm*(.18+.04*(digit-2)+.03*seg)*(1-.68*lifting))

    update()
def gesture(t,style):
    phase=math.tau*t
    for b in rig.pose.bones:
        b.rotation_mode='QUATERNION';b.matrix_basis=Matrix.Identity(4)
    # Quiet breath, attentive gaze and restrained adult hand movement.
    rotate('spine02',(1,0,0),.012*math.sin(phase))
    rotate('spine01',(0,0,1),.009*math.sin(phase))
    rotate('head',(0,0,1),(.055 if style=='Listen' else .024)*math.sin(phase))
    rotate('neck01',(1,0,0),.018*math.sin(phase))
    rootp=rig.pose.bones['root'];rootp.location=rootp.bone.matrix_local.to_3x3().inverted()@Vector((0,0,-.020))
    update()
    for sg,L in [(1,'L'),(-1,'R')]:
        chain([n+'.'+L for n in ['upperleg01','upperleg02','lowerleg01','lowerleg02']],(sg*.111,-.033,.070),(0,-1,.04))
        aim('foot.'+L,(sg*.075,-1,-.43))
    for sg,L in [(1,'L'),(-1,'R')]:
        pose_arm(sg,L,0.,phase)
    update()

def bvh(obj):
    dep=bpy.context.evaluated_depsgraph_get();ev=obj.evaluated_get(dep);mesh=ev.to_mesh()
    try:
        mesh.calc_loop_triangles()
        p=[ev.matrix_world@x.co for x in mesh.vertices]
        tris=[tuple(t.vertices) for t in mesh.loop_triangles]
        tree=BVHTree.FromPolygons(p,tris,all_triangles=True)
        return tree,p,tris
    finally:ev.to_mesh_clear()
def centers(p,tri):return sum((p[i] for i in tri),Vector())/3
clearance={}
def inspect_pose(style,t):
    # Conservative actual triangle surface intersections from deformed
    # mesh triangles, not image or proxy geometry.
    a,ap,at=bvh(head);b,bp,bt=bvh(hood);face_overlap=len(a.overlap(b))
    sleeve,sp,st=bvh(upper);skirt,kp,kt=bvh(lower);sash_tree,sash_p,sash_t=bvh(sash);hand_sash=0;bad_cuff=0;cuff_seam=0;hand_other=0;hand_skirt=0;hand_scarf=0;cuff_L=0;cuff_R=0
    for L,obj in hands.items():
        h,hp,ht=bvh(obj);joint=rig.matrix_world@rig.pose.bones['wrist.'+L].head
        for tri,_ in h.overlap(sleeve):
            if (centers(hp,ht[tri])-joint).length>.046:
                bad_cuff+=1
                if L=='L':cuff_L+=1
                else:cuff_R+=1
            else:cuff_seam+=1
        hand_skirt+=len(h.overlap(skirt));hand_scarf+=len(h.overlap(b));hand_sash+=len(h.overlap(sash_tree))
    hand_other=hand_skirt+hand_scarf+hand_sash
    sash_distances=[]
    for point in sash_p:
        nearest=[tree.find_nearest(point)[3] for tree in (sleeve,skirt)]
        sash_distances.append(min(d for d in nearest if d is not None))
    sash_gown_contacts=len(sash_tree.overlap(sleeve))+len(sash_tree.overlap(skirt))
    # Only intentional garment construction seams may touch. Any hand through
    # the gown or head through the scarf is a hard failure, not obscured.
    waist=len([i for i,_ in sleeve.overlap(skirt) if not .78<centers(sp,st[i]).z<1.025])
    scarf_contacts=b.overlap(sleeve)
    collar=len([i for i,_ in scarf_contacts if centers(bp,bt[i]).z>1.422])
    # Natural seam only: two cloth surfaces can touch around the actual
    # narrow high collar; shoulder/front/bust penetration is never allowed.
    def collar_seam(i):
        c=centers(bp,bt[i])
        return 1.355<c.z<1.422 and abs(c.x)<.085 and abs(c.y+.052)<.102
    scarf_outside_collar=len([i for i,_ in scarf_contacts if not collar_seam(i)])
    hem=0;floor=0.0
    for obj in shoes.values():
        sh,shp,sht=bvh(obj)
        hem+=len([i for i,_ in sh.overlap(skirt) if centers(shp,sht[i]).z>.19])
        floor=max(floor,max(0.,-min(p.z for p in shp)))
    return {'face_scarf_surface_intersections':face_overlap,'hand_sleeve_outside_cuff':bad_cuff,'cuff_seam_contacts':cuff_seam,
        'hand_gown_or_scarf':hand_other,'hand_sash':hand_sash,'sash_max_nearest_robe_m':max(sash_distances),'sash_gown_contacts':sash_gown_contacts,'hand_skirt':hand_skirt,'hand_scarf':hand_scarf,'cuff_outside_L':cuff_L,'cuff_outside_R':cuff_R,'gown_outside_waist_seam':waist,'scarf_above_collar_intersections':collar,'scarf_gown_outside_collar_seam':scarf_outside_collar,'scarf_gown_total_contacts':len(scarf_contacts),'shoe_above_hem_intersections':hem,'below_floor_m':floor}
scene=bpy.context.scene;scene.render.fps=30;scene.unit_settings.system='METRIC'
rig.animation_data_create()
animated=['root','spine02','spine01','head','neck01']
for L in ['L','R']:
    animated.extend(n+'.'+L for n in ['upperarm01','upperarm02','lowerarm01','lowerarm02','wrist','upperleg01','upperleg02','lowerleg01','lowerleg02','foot'])
    animated.extend(f'finger{d}-{s}.{L}' for d in range(2,6) for s in range(1,4))
# Solve all poses with no active Action and muted NLA tracks first. Previous
# keyframes must not be evaluated while the IK modifies actual pose matrices.
# Speak's return retraces the proven outward gesture instead of a different
# arm/wrist rotation on descent. Preserve a deterministic exact loop endpoint.
idle_zero=None;idle_eval_zero=None;baseline_audit={}
for name,style,frames in [('Layan_Idle','Idle',90),('Layan_Listen','Listen',90),('Layan_Speak','Speak',105)]:
    rig.animation_data.action=None
    for track in rig.animation_data.nla_tracks:track.mute=True
    scene.frame_set(0);update()
    solved=[]
    for i in range(frames+1):
        t=i/frames
        # Mirrored conversation gesture: same real arm/wrist poses on the
        # return. Halfway hand height has zero velocity; tiny breathing
        # remains restrained and the hand does not traverse a new path.
        safe_t=min(t,1.-t) if style=='Speak' else t
        # Speak starts from precisely the neutral Idle body, not a new
        # full-body solve. Only the right arm is independently articulated.
        gesture(safe_t,'Idle' if style=='Speak' else style)
        if style=='Speak':
            pulse=math.sin(math.pi*safe_t)**2
            if pulse>.005:
                a=rig.pose.bones['upperarm01.R']
                for b in [a,*a.children_recursive]:
                    b.rotation_mode='QUATERNION';b.matrix_basis=Matrix.Identity(4)
                update()
                pose_arm(-1,'R',pulse,math.tau*safe_t)
        state={}
        for n in animated:
            b=rig.pose.bones[n]
            q=b.rotation_quaternion.copy();q.normalize()
            if solved and q.dot(solved[-1][n][0])<0:q.negate()
            state[n]=(q,b.location.copy())
        if style=='Speak' and (i==0 or i==frames):
            state={n:(q.copy(),loc.copy()) for n,(q,loc) in idle_zero.items()}
        solved.append(state)
    if style=='Idle':idle_zero={n:(q.copy(),loc.copy()) for n,(q,loc) in solved[0].items()}
    solved[-1]={n:(q.copy(),loc.copy()) for n,(q,loc) in solved[0].items()}
    act=bpy.data.actions.new(name);act.use_fake_user=True;rig.animation_data.action=act
    for i,state in enumerate(solved):
        scene.frame_set(i)
        for n,(rotation,location) in state.items():
            b=rig.pose.bones[n];b.rotation_quaternion=rotation;b.location=location;b.scale=(1,1,1)
            b.keyframe_insert(data_path='rotation_quaternion',frame=i,group=n)
            if n=='root':b.keyframe_insert(data_path='location',frame=i,group=n)
    for fc in act.fcurves:
        for k in fc.keyframe_points:k.interpolation='LINEAR'
    # Inspect the actual baked animation playback on the real deformed
    # meshes, not only the temporary IK pose. All strict gates unchanged.
    samples=[]
    for i in sorted(set(round(k*frames/8) for k in range(9))):
        scene.frame_set(i);update()
        row=inspect_pose(style,i/frames)
        row['max_local_scale_error']=max(abs(float(x)-1.) for b in rig.pose.bones for x in b.scale)
        if i==0:
            eval_pose={b.name:np.asarray(b.matrix_basis,dtype=float).copy() for b in rig.pose.bones}
            if style=='Idle':idle_eval_zero=eval_pose
            baseline_audit[name]=max(float(np.max(np.abs(eval_pose[n]-idle_eval_zero[n]))) for n in eval_pose)
        samples.append(row)
    clearance[name]={key:max(sample[key] for sample in samples) for key in samples[0]}
    clearance[name]['samples']=len(samples)
    clearance[name]['sample_detail']=samples
    rig.animation_data.action=None
    track=rig.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,0,act);strip.name=name
    track.mute=True
for track in rig.animation_data.nla_tracks:track.mute=False
failures=[name for name,row in clearance.items() if any(row[k] for k in ['face_scarf_surface_intersections','hand_sleeve_outside_cuff','hand_gown_or_scarf','gown_outside_waist_seam','scarf_above_collar_intersections','scarf_gown_outside_collar_seam','shoe_above_hem_intersections']) or row['sash_gown_contacts'] or row['sash_max_nearest_robe_m']>.020 or row['below_floor_m']>.018 or row['max_local_scale_error']>1e-5]
if baseline_audit.get('Layan_Speak',1.)>1e-5:failures.append('speak_idle_baseline_mismatch')
scene.frame_set(0)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for ob in models:ob.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_yup=True,export_vertex_color='NONE')
compaction=None
if not failures:
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
    from compact_layan_review import compact_glb
    compaction=compact_glb(out)
raw=out.read_bytes();n=int.from_bytes(raw[12:16],'little');g=json.loads(raw[20:20+n]);tris=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes'] for p in m['primitives'])
if tris>45000:failures.append('triangle_budget')
if len(raw)>20000000:failures.append('file_budget')
if len(g.get('skins',[]))!=1:failures.append('skin_count')
report={'review_only':True,'visual_approved':False,'source_identity':'adult female morph and original historical garment; no male model','adult_height_m':height,'female_source_git_blob':'9d1f0cbeedc9a6a51abe33f1ebb5fa7c5a7edbf1',
    'masked_skin_uv_fraction':coverage,'skin_tone_linear_audit':skin_tone_audit,'shoulder_smooth_max_m':shoulder_smooth_max,'rounded_scarf_profile_count':len(profiles),'posterior_neck_air_gap_max_m':.018,'descending_drape_hem':drape_hem_audit,'sash_surface_fit':sash_fit_audit,'skin_meshes':['Layan_Exposed_face','Layan_Exposed_hand_L','Layan_Exposed_hand_R'],'cloth_meshes':[upper.name,lower.name,hood.name,sash.name],
    'triangle_count':tris,'bytes':len(raw),'bone_count':len(arm.bones),'normalized_weights':not weight_errors,'clearance':clearance,'numeric_failures':failures,'numeric_pass':not failures,
    'idle_zero_bone_matrix_delta':baseline_audit,'channel_compaction':compaction,'output_sha256':hashlib.sha256(raw).hexdigest(),'animations':[a['name'] for a in g.get('animations',[])]}
out.with_suffix('.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
if failures:raise RuntimeError('REVIEW CANDIDATE ONLY: geometry gates failed, no approval: '+str(failures))
