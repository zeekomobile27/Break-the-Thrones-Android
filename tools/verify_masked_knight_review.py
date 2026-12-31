"""Verify the owner's requested masked outfit is actually present in the
real runtime GLB, not a fallback or a previous model. Numerical animation
and collision checks remain in verify_mounted_companion_review.py."""
import hashlib,json,struct,sys
from pathlib import Path
p=Path(sys.argv[1]);raw=p.read_bytes();magic,ver,n=struct.unpack_from('<4sII',raw)
assert magic==b'glTF' and ver==2 and n==len(raw)
ln,tag=struct.unpack_from('<I4s',raw,12);assert tag==b'JSON'
d=json.loads(raw[20:20+ln])
named={n['name']:n for n in d['nodes'] if 'name' in n}
required=['Outfit02_Fitted_charcoal_litham','Outfit02_Weathered_conical_helm','Outfit02_Madder_wrapped_helmet_rim','Outfit02_Fitted_layered_leather_plates','Outfit02_Contoured_leather_shoulder_straps','Outfit02_Subtle_hammered_fasteners','Outfit02_Textured_leather_vest_base']
for name in required:
    assert name in named and 'mesh' in named[name] and 'skin' in named[name],f'Missing actual skinned outfit: {name}'
assert not any('Anatomical_beard_hair_fibers' in x or 'Outfit02_Folded_headwrap' in x for x in named),'previous unmasked outfit included'
materials={m['name']:m for m in d['materials']}
for name in ['Charcoal_woven_litham','Weathered_dark_iron_shell','Deep_madder_head_wrap','Weathered_lamellar_leather_tiles']:
    assert name in materials and 'baseColorTexture' in materials[name]['pbrMetallicRoughness'],f'Missing actual PBR texture: {name}'
assert len(d['animations'])==1 and d['animations'][0]['name']=='MountedIdle'
print('PASS historical masked knight actual cloth, fitted helmet, layered leather plates, shoulder straps, and original mounted animation; sha256',hashlib.sha256(raw).hexdigest())
