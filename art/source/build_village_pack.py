"""Build editable modular historical architecture and a deterministic Unity mesh pack.
Mesh coordinates are explicitly Unity x/y/z from Blender x/z/y (reversed winding).
No external concept images, no geometry from the retired game.
Run: blender -b -t 6 --python art/source/build_village_pack.py -- backend/world/village-001.json output
"""
import bpy,sys,math,json,struct,zipfile,os,random,tempfile
from pathlib import Path
from mathutils import Vector,Matrix
args=sys.argv[sys.argv.index('--')+1:]
layout=json.loads(Path(args[0]).read_text());dest=Path(args[1]);dest.mkdir(parents=True,exist_ok=True)
# Reuse only original new LOTV architecture definitions; do not render or export the source review.
source=Path(__file__).with_name('build_family_courtyard.py')
prefix=source.read_text().split('# Review presentation only.')[0]
# The original generator reads output from argv; use a private temporary output.
saved=sys.argv[:];sys.argv=[sys.argv[0],'--',str(dest)]
exec(compile(prefix,str(source),'exec'),globals())
sys.argv=saved
rng=random.Random(63001)
pivot.rotation_euler.z=0;bpy.context.view_layer.update()
house=[o for o in baseobjects if o.type=='MESH' and o.parent!=pivot]
door=[o for o in baseobjects if o.type=='MESH' and o.parent==pivot]
well=[o for o in land.objects if o.name.startswith('Well_')]
stall=[o for o in bpy.data.objects if o.name.startswith(('Stall_','Market_counter','Market_earthenware'))]
palmA=[o for o in land.objects if o.name.startswith('DatePalm_A')]
palmB=[o for o in land.objects if o.name.startswith('DatePalm_B')]
# World landscape made at the final authoritative dimensions.
terrain=collection('Final landscape')
block('Compacted village soil',(-.0,-.5,-.085),(48,45,.16),ground,terrain,.0)
# Long rock-lined channel at eastern edge, crossable only at actual bridge.
for side in [-1,1]:
    for j in range(88):
        y=-21+j*.47
        if -1.4<y<1.4:continue
        o=block('Channel bank',(20.45+side*.48,y,.10),(.30,.45,.20),stone2 if j%3 else stone,terrain,.045)
        o.rotation_euler.z=rng.uniform(-.05,.05)
block('Flowing channel',(20.45,-.5,.025),(.63,41,.035),water,terrain,.002)
for j in range(13):
    block('Acacia footbridge',(20.45,-1.32+j*.22,.135),(1.4,.20,.15),wood2,terrain,.018)
# Footway paving paths, irregular individually worn stones, no flat image.
for j in range(18):
    y=-5.10+j*.59
    for k in range(12):
        x=-3.25+k*.59
        if x*x+y*y<1.9:continue
        o=block('Worn square sandstone',(x+rng.uniform(-.06,.06),y+rng.uniform(-.05,.05),.020),(.54,.52,.055),stone2 if rng.random()<.7 else stone,terrain,.035)
        o.rotation_euler.z=rng.uniform(-.09,.09)
# Furrowed farm beds northwest. Short grain made from actual pointed leaf meshes.
earth=material('LOTV_Irrigated_soil',(.31,.20,.108),.89,59)
crop=material('LOTV_Barley_stems',(.32,.43,.12),.86,60)
grain=material('LOTV_Barley_ears',(.66,.48,.18),.82,61)
for row in range(5):
    x=-22.1+row*.72
    block('Field raised furrow',(x,.0,.05),(.48,10.3,.12),earth,terrain,.075)
    vs=[];fs=[]
    for j in range(39):
        y=-4.75+j*.24+rng.uniform(-.07,.07);h=rng.uniform(.39,.62)
        for side in [-1,1]:
            xx=x+side*.07
            n=len(vs);vs.extend([(xx-.018,y,.10),(xx+.018,y,.10),(xx+side*.06,y+.02,.10+h),(xx+side*.04,y,.10+h)])
            fs.append((n,n+1,n+2,n+3))
            n=len(vs);vs.extend([(xx,y,.26),(xx+side*.15,y+.02,.36),(xx+side*.18,y+.04,.46),(xx+side*.02,y+.02,.30)]);fs.append((n,n+1,n+2,n+3))
    mesh_object('Barley leaf row',vs,fs,crop,terrain)
# Layered sandstone horizon, continuous smoothed heightfield rather than polygonal rocks.
ridge=material('LOTV_Distant_sandstone',(.37,.267,.172),.97,87)
verts=[];faces=[]
segments=128;bands=18
for j in range(bands):
    r=25+j*3.0
    for i in range(segments):
        a=i*math.tau/segments
        silhouette=5+4.0*math.sin(a*5+.7)**2+2.2*math.sin(a*11+1.4)**2
        slope=math.exp(-((r-43)/16)**2)*silhouette
        # Inner boundary at ground, irregular strata and narrow eroded gullies.
        h=(slope*(1+0.15*math.sin(a*37+r*.5)+.12*math.sin(a*19-r*.23)))*min(1,(r-25)/10)-.5
        verts.append((r*math.cos(a),r*math.sin(a),h))
for j in range(bands-1):
  for i in range(segments):
    k=(i+1)%segments;faces.append((j*segments+i,j*segments+k,(j+1)*segments+k,(j+1)*segments+i))
o=mesh_object('Layered sandstone valley horizon',verts,faces,ridge,terrain,1.4)
for f in o.data.polygons:f.use_smooth=True
# Merchant goods are modeled, not printed on textures. Small sacks / earthen
# vessels, woven trays, date clusters, indigo cloth, copper bowls.
marketExtra=collection('Market stock')
for x,y,z,scale in [(4.72,1.30,1.0,.68),(5.23,1.35,1.0,.53),(5.9,1.37,1.0,.56),(6.45,1.30,1.0,.83)]:
    lathe('Terracotta merchandise',[(.09,0),(.24,.04),(.30,.25),(.15,.45),(.15,.54),(.12,.56),(.11,.47),(.22,.16),(.06,.03)],(x,y,z),clay2,scale,marketExtra,20)
for q in range(2):
    x=5.25+q*.58;y=1.09
    lathe('Woven shallow date tray',[(.025,0),(.24,.01),(.27,.055),(.23,.07),(.19,.035),(.02,.03)],(x,y,1.006),wood2,.77,marketExtra,24)
    for j in range(20):
        a=rng.uniform(0,math.tau);rad=rng.uniform(0,.14)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8,ring_count=5,location=(x+math.cos(a)*rad,y+math.sin(a)*rad,1.065+rng.uniform(0,.028)))
        ob=bpy.context.object;ob.name='Market date fruit';ob.scale=(.026,.048,.024);ob.rotation_euler.z=a;addmat(ob,clay);link(ob,marketExtra)
for j in range(3):
    x=4.9+j*.54;y=2.03
    lathe('Woven grain sack',[(.09,0),(.21,.03),(.22,.26),(.14,.42),(.11,.44),(.11,.49),(.01,.49)],(x,y,.04),linen,.83,marketExtra,20)
    cylinder('Sack tie',(x-.10,y,.43),(x+.10,y,.43),.014,wood2,marketExtra,8)
stall+=list(marketExtra.objects)
# Small gravel, scrub and tufts across the margins. Low-profiles do not alter the collision map.
vs=[];fs=[]
for j in range(620):
    x=rng.uniform(-23,23);y=rng.uniform(-22,21)
    if abs(x)<8 and abs(y)<7 or any(abs(x-h['x'])<3.4 and abs(y-h['z'])<7 for h in layout['houses']):continue
    a=rng.uniform(.035,.105);b=rng.uniform(.035,.095);k=len(vs)
    vs.extend([(x-a,y-b,.01),(x+a,y-b,.01),(x+a,y+b,.01),(x-a,y+b,.01),(x+rng.uniform(-a/2,a/2),y,.035+rng.uniform(.005,.04))])
    fs.extend([(k,k+1,k+4),(k+1,k+2,k+4),(k+2,k+3,k+4),(k+3,k,k+4)])
mesh_object('Scattered weathered gravel',vs,fs,stone,terrain)
# Actual leafy date palms: curved fronds with numerous broad individual leaflets.
for old in palmA+palmB:old.hide_render=True
def full_palm(name,x,y,scale):
    c=collection(name);top=Vector((x+.18,y,4.8*scale))
    for k in range(32):
        z=.075+(k+.5)*4.8*scale/32;lean=.18*(k/32)**2
        cylinder('Palm trunk',(x+lean,y,z-.075*scale),(x+lean+.004,y,z+.075*scale),(.22-.065*k/32)*scale,bark,c,12,r2=(.20-.061*k/32)*scale)
    for k in range(21):
        angle=k*math.tau/21+(.32 if k%2 else 0);d=Vector((math.cos(angle),math.sin(angle),0));n=Vector((-math.sin(angle),math.cos(angle),0))
        length=scale*(2.3+.55*rng.random())
        def pt(t):return top+d*(length*t)+Vector((0,0,scale*(1.05*math.sin(math.pi*t)-.72*t+(.40 if k%3==0 else 0)*t)))
        for j in range(11):cylinder('Palm frond spine',pt(j/11),pt((j+1)/11),.015*scale,green,c,6)
        vs=[];fs=[]
        for j in range(2,37):
            t=j/38
            spread=scale*(.66*math.sin(math.pi*t)+.10)
            for side in [-1,1]:
                p=pt(t);tip=p+side*n*spread+d*(.22*scale)+Vector((0,0,-.19*scale));idx=len(vs)
                # Broad tapered individual leaf with a central ridge.
                vs.extend([p-d*.027*scale,p+d*.027*scale,tip, (p+tip)*.54+Vector((0,0,.028*scale))]);fs.append((idx,idx+1,idx+3,idx+2))
        mesh_object('Mature palm leaflets',vs,fs,green,c)
    return list(c.objects)
palmA=full_palm('Palm broad A',-4.55,-5.5,1.1);palmB=full_palm('Palm broad B',7.4,3.65,.92)
# Per-material batches; each reusable module has separate mesh bounds for culling.
modules=[('House',house,Vector((0,0,0))),('Door',door,pivot.location.copy()),
         ('Well',well,Vector((6.15,-4.8,0))),('Stall',stall,Vector((5.6,1.48,0))),
         ('PalmA',palmA,Vector((-4.55,-5.5,0))),('PalmB',palmB,Vector((7.4,3.65,0))),
         ('Landscape',list(terrain.objects),Vector((0,0,0)))]
def v3(v):return (v.x,v.z,v.y)
deps=bpy.context.evaluated_depsgraph_get()
materials={};chunks=[]
for module,objs,origin in modules:
    batches={}
    for o in objs:
        if o.type!='MESH':continue
        ev=o.evaluated_get(deps);m=ev.to_mesh();m.calc_loop_triangles()
        normal_mat=ev.matrix_world.to_3x3().inverted().transposed()
        uv=m.uv_layers.active.data if m.uv_layers.active else None
        for tri in m.loop_triangles:
            mat=m.materials[tri.material_index] if len(m.materials) else ground
            name=mat.name;materials[name]=mat
            batch=batches.setdefault(name,[[],[],{}]);vertices,indices,table=batch
            # Reflection x,z,y changes handedness; reverse winding.
            for li in [tri.loops[0],tri.loops[2],tri.loops[1]]:
                loop=m.loops[li];p=ev.matrix_world@m.vertices[loop.vertex_index].co-origin
                n=(normal_mat@m.corner_normals[li].vector).normalized()
                u=uv[li].uv if uv else Vector((p.x*.8,p.y*.8))
                row=tuple(round(x,6) for x in (*v3(p),*v3(n),u.x,u.y))
                index=table.get(row)
                if index is None:index=len(vertices);vertices.append(row);table[row]=index
                indices.append(index)
        ev.to_mesh_clear()
    for name,(vertices,indices,_) in batches.items():
        chunks.append((module,name,vertices,indices))
manifest={'schema':1,'sceneRevision':layout['sceneRevision'],'materials':[],'chunks':[]}
with zipfile.ZipFile(dest/'VillageGeometry.lotvpack','w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for i,(name,ma) in enumerate(sorted(materials.items())):
    entry={'name':name,'color':list(ma.diffuse_color),'albedo':'','normal':'','metallic':0.0,'roughness':.9}
    if ma.use_nodes:
      bs=ma.node_tree.nodes.get('Principled BSDF');entry['metallic']=bs.inputs['Metallic'].default_value;entry['roughness']=bs.inputs['Roughness'].default_value
      for node in ma.node_tree.nodes:
        if node.type!='TEX_IMAGE' or not node.image:continue
        k='normal' if 'Normal' in node.image.name else 'albedo'
        im=node.image.copy();im.scale(256,256)
        f=dest/('tex-%d-%s.png'%(i,k));im.filepath_raw=str(f.resolve());im.file_format='PNG';im.save()
        entry[k]='textures/'+f.name;z.write(f,entry[k]);f.unlink();bpy.data.images.remove(im)
    manifest['materials'].append(entry)
  for i,(module,name,vertices,indices) in enumerate(chunks):
    path='mesh/%04d.bin'%i
    data=struct.pack('<II',len(vertices),len(indices))+b''.join(struct.pack('<8f',*v) for v in vertices)+struct.pack('<%dI'%len(indices),*indices)
    z.writestr(path,data);manifest['chunks'].append({'module':module,'material':name,'path':path,'vertices':len(vertices),'triangles':len(indices)//3})
  z.writestr('manifest.json',json.dumps(manifest,separators=(',',':')))
print('PACK',len(chunks),'meshes',sum(c['triangles'] for c in manifest['chunks']),'triangles unique',len(materials),'materials',(dest/'VillageGeometry.lotvpack').stat().st_size)
# Editable full 3D Blender source plus review camera. Reuse modules as instances.
instance_specs=[]
for h in layout['houses']:
    t=Matrix.Translation((h['x'],h['z'],0))@Matrix.Rotation(math.radians(h['yaw']),4,'Z')
    instance_specs.append(('Family '+str(h['seat']),house+door,t,Vector((0,0,0))))
for m in layout['market']:instance_specs.append(('Market',stall,Matrix.Translation((m['x'],m['z'],0)),Vector((5.6,1.48,0))))
instance_specs.append(('Well',well,Matrix.Identity(4),Vector((6.15,-4.8,0))))
for i,p in enumerate(layout['palms']):instance_specs.append(('Date tree',palmA if i%2==0 else palmB,Matrix.Translation((p['x'],p['z'],0)),Vector((-4.55,-5.5,0) if i%2==0 else (7.4,3.65,0))))
view=collection('Village assembled')
for title,objs,t,origin in instance_specs:
    for o in objs:
        n=o.copy();n.data=o.data;view.objects.link(n);n.parent=None;n.hide_render=False;n.hide_viewport=False;n.matrix_world=t@Matrix.Translation(-origin)@o.matrix_world
for c in [arch,yard,details,land,marketExtra,bpy.data.collections['Palm broad A'],bpy.data.collections['Palm broad B']]:
    c.hide_render=True;c.hide_viewport=True
bpy.context.scene.world=bpy.data.worlds.new('Desert sky');world=bpy.context.scene.world;world.use_nodes=True;world.node_tree.nodes.get('Background').inputs[0].default_value=(.58,.73,.92,1);world.node_tree.nodes.get('Background').inputs[1].default_value=.6
bpy.ops.object.light_add(type='SUN');sun=bpy.context.object;sun.rotation_euler=(.63,-.43,-.7);sun.data.energy=3.2;sun.data.angle=.10
bpy.ops.object.camera_add(location=(-8.5,-7.0,2.1));cam=bpy.context.object;cam.rotation_euler=(Vector((-9,10,1.48))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=29;bpy.context.scene.camera=cam
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=False
scene.render.resolution_x=1200;scene.render.resolution_y=675;scene.render.resolution_percentage=75
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Village-001.blend'))
scene.render.filepath=str(dest/'Village-001-review.png');bpy.ops.render.render(write_still=True)
