"""Build reduced-detail meshes directly from approved original village geometry.
Run with Blender: blender -b -t 2 --python art/source/build_village_lod.py
No images, primitive proxies, material changes, or changes to collision layout.
"""
import bpy,json,pathlib,zipfile,struct
ROOT=pathlib.Path(__file__).resolve().parents[2]
PACKS=ROOT/'unity/Assets/Art/SourcePacks'
BASE=PACKS/'VillageGeometry.lotvpack'
OUT=PACKS/'VillageLod.lotvpack'
TARGET={'House','Stall','Well','PalmA','PalmB'}
RATIOS=(.48,.19)
def make_reduced(raw,ratio,smooth):
    n,ni=struct.unpack_from('<II',raw)
    rows=list(struct.iter_unpack('<8f',raw[8:8+32*n]))
    indices=list(struct.unpack_from('<%dI'%ni,raw,8+32*n))
    # Weld positions only; each original face retains its separate UV corners.
    pos=[]; inv=[]; known={}
    for v in rows:
        k=tuple(round(f,6) for f in v[:3])
        if k not in known:known[k]=len(pos);pos.append(v[:3])
        inv.append(known[k])
    faces=[];uv=[]
    for i in range(0,ni,3):
        tri=indices[i:i+3]
        face=tuple(inv[j] for j in tri)
        if len(set(face))<3:continue
        faces.append(face);uv.extend(rows[j][6:8] for j in tri)
    if len(faces)<100:return raw
    mesh=bpy.data.meshes.new('LOTV original geometry')
    mesh.from_pydata(pos,[],faces);mesh.update()
    layer=mesh.uv_layers.new(name='UVMap')
    for p in mesh.polygons:
        p.use_smooth=smooth
        for li in p.loop_indices:layer.data[li].uv=uv[li]
    obj=bpy.data.objects.new('Decimation source',mesh);bpy.context.collection.objects.link(obj)
    mod=obj.modifiers.new('Original geometry reduction','DECIMATE')
    mod.decimate_type='COLLAPSE';mod.ratio=ratio;mod.use_collapse_triangulate=True
    evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    reduced=evaluated.to_mesh();reduced.calc_loop_triangles()
    out=[];remap={};idx=[]
    for tri in reduced.loop_triangles:
        for li in tri.loops:
            loop=reduced.loops[li];vert=reduced.vertices[loop.vertex_index]
            normal=reduced.corner_normals[li].vector
            tex=reduced.uv_layers.active.data[li].uv
            row=tuple(vert.co)+tuple(normal)+tuple(tex)
            key=tuple(round(f,6) for f in row)
            if key not in remap:remap[key]=len(out);out.append(row)
            idx.append(remap[key])
    evaluated.to_mesh_clear();bpy.data.objects.remove(obj,do_unlink=True);bpy.data.meshes.remove(mesh)
    if len(idx)<3 or len(idx)>=ni:return raw
    return struct.pack('<II',len(out),len(idx))+b''.join(struct.pack('<8f',*v) for v in out)+struct.pack('<%dI'%len(idx),*idx)
with zipfile.ZipFile(BASE) as src,zipfile.ZipFile(OUT,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=8) as dst:
    source=json.loads(src.read('manifest.json'))
    manifest={'schema':1,'sceneRevision':source['sceneRevision'],'chunks':[]}
    for c in source['chunks']:
        if c['module'] not in TARGET:continue
        original=src.read(c['path'])
        for i,ratio in enumerate(RATIOS,1):
            raw=make_reduced(original,ratio,any(t in c['material'] for t in ('Pottery','Terracotta','Bark','Palm','Linen')))
            v,ni=struct.unpack_from('<II',raw)
            path=f'lod{i}/{c["path"]}'
            dst.writestr(path,raw)
            manifest['chunks'].append(dict(module=c['module']+'_LOD'+str(i),material=c['material'],path=path,vertices=v,triangles=ni//3))
    dst.writestr('manifest.json',json.dumps(manifest,separators=(',',':')))
print('LOD source pack bytes:',OUT.stat().st_size)
