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
script=world.parent.parent/'scripts/strategy/village.gd'
active={world/name for name in re.findall(r'res://art/world/([^"]+?\.glb)',script.read_text())}
active_textures=set()
for p in active:
    data=p.read_bytes()
    n=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+n])
    active_textures.update(p.parent/im['uri'] for im in doc.get('images',[]) if 'uri' in im)
print('Active reference-world models + shared textures (excluding avatar, engine and old scene):',f'{sum(p.stat().st_size for p in active|active_textures):,} bytes')

# Authored castle-like homes must fit the original parcels and side farm strip.
def doc_for(p):
    data=p.read_bytes()
    n=struct.unpack_from('<I',data,12)[0]
    return json.loads(data[20:20+n])
heights=[]
for level in range(1,6):
    doc=doc_for(world/f'referencehome{level}.glb')
    bounds=[doc['accessors'][p['attributes']['POSITION']] for m in doc['meshes'] for p in m['primitives']]
    lo=[min(a['min'][i] for a in bounds) for i in range(3)]
    hi=[max(a['max'][i] for a in bounds) for i in range(3)]
    assert -5.65<=lo[0] and hi[0]<=5.65,(level,lo,hi)
    assert -5.45<=lo[2] and hi[2]<4.72,(level,lo,hi)
    assert lo[1]>=-.1 and hi[1]<8.0,(level,lo,hi)
    heights.append(hi[1])
    print(f'Home {level} actual geometry envelope: {lo} to {hi}')
assert heights[0]>3.5 and heights[-1]>6.5 and heights[-1]>heights[0]+2.5
doc=doc_for(world/'referenceterrain.glb')
bounds=[doc['accessors'][p['attributes']['POSITION']] for m in doc['meshes'] for p in m['primitives']]
assert min(a['min'][0] for a in bounds)<=-199 and max(a['max'][0] for a in bounds)>=199
assert max(a['max'][1] for a in bounds)>35
print('PASS larger five-tier masonry envelopes, farm-side clearance, and sculpted mountain relief')
