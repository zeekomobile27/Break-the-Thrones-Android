"""Godot imported external shared textures as UI-style images, leaving mipmaps
disabled. Force mipmaps on 3D world textures before the final reimport.
This is a real runtime sampling fix; no postprocessing of screenshots.
"""
from pathlib import Path
root=Path(__file__).resolve().parent.parent/'godot/art'
count=0
for p in root.rglob('*.import'):
    if p.name.rsplit('.',2)[-2].lower() not in ('jpg','jpeg','png','webp'):continue
    data=p.read_text()
    if 'importer="texture"' not in data:continue
    before=data
    # RGBA stores scalar blend masks, not albedo; do not alter data via
    # GPU block compression, alpha-border filling or premultiplication.
    if p.name in ("terrain_macro_masks.png.import","terrain_noise_lattice.png.import"):
        import re
        data=re.sub(r'^compress/mode=\d+$','compress/mode=0',data,flags=re.M)
        data=data.replace('mipmaps/generate=true','mipmaps/generate=false')
        data=data.replace('process/fix_alpha_border=true','process/fix_alpha_border=false')
        data=data.replace('process/premult_alpha=true','process/premult_alpha=false')
        if data!=before:p.write_text(data)
        continue
    data=data.replace('mipmaps/generate=false','mipmaps/generate=true')
    # Standard hardware-compressed textures with mips (Android ETC2, desktop
    # S3TC) avoid shipping lossless full-resolution image copies. Preserve
    # the same geometry and normal/roughness channels.
    import re
    data=re.sub(r'^compress/mode=\d+$','compress/mode=2',data,flags=re.M)
    if data!=before:p.write_text(data)
    assert 'mipmaps/generate=true' in data
    count+=1
assert count>=30
print(f'PASS {count} 3D textures configured for VRAM compression and mipmapped sampling')
