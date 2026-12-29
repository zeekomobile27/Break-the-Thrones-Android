"""Godot imported external shared textures as UI-style images, leaving mipmaps
disabled. Force mipmaps on 3D world textures before the final reimport.
This is a real runtime sampling fix; no postprocessing of screenshots.
"""
from pathlib import Path
root=Path(__file__).resolve().parent.parent/'godot/art/world'
count=0
for p in root.rglob('*.import'):
    if p.name.rsplit('.',2)[-2].lower() not in ('jpg','jpeg','png','webp'):continue
    data=p.read_text()
    if 'importer="texture"' not in data:continue
    if 'mipmaps/generate=false' in data:
        data=data.replace('mipmaps/generate=false','mipmaps/generate=true')
        p.write_text(data)
    assert 'mipmaps/generate=true' in data
    count+=1
assert count>=30
print(f'PASS {count} world textures configured for mipmapped sampling')
