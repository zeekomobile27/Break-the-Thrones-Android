"""Verify resource deduplication at generator output; not an APK estimate."""
import hashlib,json,struct
from pathlib import Path
world=Path(__file__).resolve().parent.parent/'godot/art/world'
shared=world/'shared_textures'
paths=list(shared.glob('*.jpg'))+list(shared.glob('*.png'))
assert paths
hashes={hashlib.sha256(p.read_bytes()).hexdigest():p for p in paths}
assert len(hashes)==len(paths)
refs={}
for p in world.glob('*.glb'):
    data=p.read_bytes()
    n=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+n])
    for image in doc.get('images',[]):
        if 'uri' in image:
            target=p.parent/image['uri']
            assert target.is_file()
            refs[target]=refs.get(target,0)+1
assert any(n>1 for n in refs.values())
total=sum(p.stat().st_size for p in refs)
avoided=sum(p.stat().st_size*(n-1) for p,n in refs.items())
print(f'Shared image files: {len(refs)}; unique bytes: {total:,}; duplicated bytes avoided: {avoided:,}')
print('Raw generated world meshes plus shared image bytes:',f'{sum(p.stat().st_size for p in world.glob("*.glb"))+total:,}')
print('APK and installed size require a later signed Android export; not built during visual review.')

# Account separately for the active reference scene and all generated assets.
# Old project meshes remain for rollback and the old scene, not a future APK.
import re
scripts=world.parent.parent/'scripts/strategy'
active={world/name for script in [scripts/'village.gd',scripts/'private_court.gd',scripts/'castle_appearance.gd'] for name in re.findall(r'res://art/world/([^"]+?\.glb)',script.read_text())}
active_textures=set()
for p in active:
    data=p.read_bytes()
    n=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+n])
    active_textures.update(p.parent/im['uri'] for im in doc.get('images',[]) if 'uri' in im)
print('Active reference-world models + shared textures (excluding avatar, engine and old scene):',f'{sum(p.stat().st_size for p in active|active_textures):,} bytes')

# All three real olive detail levels preserve the identical pinned textures.
# Count triangles from the actual index accessors, not file-size guesses.
def olive_detail(name):
    raw=(world/name).read_bytes()
    n=struct.unpack_from('<I',raw,12)[0]
    d=json.loads(raw[20:20+n])
    triangles=sum(d['accessors'][q['indices']]['count']//3 for mesh in d['meshes'] for q in mesh['primitives'])
    tex={q['uri'] for q in d['images'] if 'uri' in q}
    assert tex
    return triangles,tex
near,near_tex=olive_detail('reference_tree.glb')
medium,medium_tex=olive_detail('reference_tree_far.glb')
far,far_tex=olive_detail('reference_tree_overview.glb')
assert near>50000 and medium<=22000 and 0<far<=10200 and near_tex==medium_tex==far_tex
print(f'PASS original scan-derived olive geometry near/medium/overview {near:,}/{medium:,}/{far:,}; same {len(near_tex)} content-addressed textures')
