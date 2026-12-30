"""Fetch and optimize the licensed rigged Bay Horse. Run under Blender 4.3.2.
Original: Bay Horse by vinish.dev, CC BY 4.0. See art/ESTATE-HORSE-LICENSE.md.
"""
import bpy, hashlib, json, os, pathlib, struct, subprocess, tempfile
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'godot/art/character/estate_horse.glb'
URL = 'https://vinish-models.pages.dev/horses/bay-horse.glb'
SHA256 = '85615b21bd84c26502be1f3350a0e5026d114851a7b16065bb37be489651b54f'
CREDIT = '"Bay Horse" by vinish.dev (https://vinish.dev/free-3d-models/horses), CC BY 4.0. Optimized and recolored for Lords of the Valley.'
def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def read_glb(path):
    raw=path.read_bytes(); magic,version,total=struct.unpack_from('<4sII',raw)
    assert magic==b'glTF' and version==2 and total==len(raw)
    n=struct.unpack_from('<I',raw,12)[0]
    return json.loads(raw[20:20+n]),raw[28+n:]
def write_glb(path,doc,data):
    meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4);data+=b'\0'*(-len(data)%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(meta)+8+len(data))+struct.pack('<I4s',len(meta),b'JSON')+meta+struct.pack('<I4s',len(data),b'BIN\0')+data)
def main():
    c=pathlib.Path(os.environ.get('RUNNER_TEMP',tempfile.gettempdir()))/'lotv-estate-horse'/SHA256;c.mkdir(parents=True,exist_ok=True)
    original=c/'bay-horse.glb'
    if not original.is_file() or sha(original)!=SHA256:
        tmp=c/'download.glb';subprocess.run(['curl','--fail','--location','--silent','--show-error','--retry','3','--connect-timeout','12','--max-time','120',URL,'-o',str(tmp)],check=True)
        assert sha(tmp)==SHA256,'Bay Horse source changed: reject unpinned bytes';tmp.replace(original)
    src,_=read_glb(original);assert src.get('asset',{}).get('extras',{}).get('license')=='CC BY 4.0'
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=str(original))
    body=next(o for o in bpy.context.scene.objects if o.type=='MESH' and len(o.data.polygons)>50000)
    arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    ad=arm.animation_data
    for t in list(ad.nla_tracks):
        if t.name not in ('Idle','Walk'):ad.nla_tracks.remove(t)
    for t in ad.nla_tracks:
        t.mute=False
        for st in t.strips:st.action.name=t.name;st.name=t.name
    assert {t.name for t in ad.nla_tracks}=={'Idle','Walk'}
    ad.action=None
    # Preserve armature modifier and artist UVs/weights through topology decimation.
    bpy.ops.object.select_all(action='DESELECT');body.select_set(True);bpy.context.view_layer.objects.active=body
    mod=body.modifiers.new(name='Mobile topology optimization',type='DECIMATE');mod.ratio=.40;mod.use_collapse_triangulate=True
    bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name)
    assert 30000<len(body.data.polygons)<48000
    for poly in body.data.polygons:poly.use_smooth=True
    # Select only the original horse mesh and its armature, not custom bone widgets.
    bpy.ops.object.select_all(action='DESELECT');body.select_set(True);arm.select_set(True);bpy.context.view_layer.objects.active=arm
    OUT.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_image_format='AUTO',export_apply=False,export_force_sampling=True)
    doc,binary=read_glb(OUT);assert len(doc.get('skins',[]))==1 and len(doc['skins'][0]['joints'])>=30
    for mat in doc['materials']:
        if mat.get('name')=='Coat':mat['pbrMetallicRoughness']['baseColorFactor']=[.32,.25,.22,1];mat['pbrMetallicRoughness']['roughnessFactor']=.62
    doc['asset']['copyright']=CREDIT;doc['asset']['extras']={'title':'Bay Horse, mobile adaptation','author':'vinish.dev','license':'CC BY 4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/','source':'https://vinish.dev/free-3d-models/horses','changes':'Reduced mesh polygon count and darkened coat; original author animation rig retained.'}
    write_glb(OUT,doc,binary)
    anims={a.get('name','') for a in doc['animations']};tris=sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])
    assert len(doc['meshes'])==1 and len(anims)==2 and all(any(k.lower() in a.lower() for a in anims) for k in ('Walk','Idle')),anims
    assert 30000<tris<48000 and OUT.stat().st_size<5500000
    print(f'PASS licensed horse {tris:,} triangles, {len(doc["skins"][0]["joints"])} bones, {sorted(anims)}, {OUT.stat().st_size:,} bytes')
if __name__=='__main__':main()
