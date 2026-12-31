"""Validate review GLB geometry, real articulated animation and numerical fit."""
import hashlib,json,struct,sys
from pathlib import Path
p=Path(sys.argv[1]);report=Path(sys.argv[2]);raw=p.read_bytes()
magic,version,length=struct.unpack_from('<4sII',raw);assert magic==b'glTF' and version==2 and length==len(raw)
n,tag=struct.unpack_from('<I4s',raw,12);assert tag==b'JSON'
doc=json.loads(raw[20:20+n]);binary=raw[28+n:]
r=json.loads(report.read_text());assert r['review_only'] and not r['visual_approved'] and r['actual_animated_skin_and_gear'] and r['numeric_clearance_pass']
samples=r['mounted_walk_animation_samples'];assert len(samples)==9 and r['head_motion_matrix_delta']>1e-4
assert all(not s['rider_horse_contacts'] and max(s['foot_rest_gaps_m'])<.045 and len(s['endpoints'])==2 and all(x['hand_visual_link_gap_m']<.025 and x['head_visual_link_gap_m']<.025 for x in s['endpoints']) for s in samples)
assert sorted(len(s['joints']) for s in doc['skins'])==[32,163]
assert not any('icosphere' in x.get('name','').lower() for x in doc['nodes']+doc['meshes']), 'Bone display helper geometry leaked into review GLB'
tris=sum(doc['accessors'][m['indices']]['count']//3 for mesh in doc['meshes'] for m in mesh['primitives'])
assert 50000<tris<102000 and len(raw)<16000000
assert len(doc['animations'])==1 and doc['animations'][0]['name']=='MountedWalk'
def accessor(i):
    a=doc['accessors'][i];v=doc['bufferViews'][a['bufferView']];off=v.get('byteOffset',0)+a.get('byteOffset',0)
    k={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    assert a['componentType']==5126 and 'sparse' not in a and v.get('byteStride',k*4)==k*4
    return [struct.unpack_from('<'+'f'*k,binary,off+i*k*4) for i in range(a['count'])]
moved=[]
anim=doc['animations'][0]
for channel in anim['channels']:
    values=accessor(anim['samplers'][channel['sampler']]['output'])
    spread=max(max(column)-min(column) for column in zip(*values))
    if spread>1e-5:moved.append(doc['nodes'][channel['target']['node']]['name'])
assert len(moved)>=20 and 'Head' in moved and 'head' in moved
names=[n.get('name','').lower() for n in doc['nodes'] if 'mesh' in n]
for required in ('outfit02_long_linen_tunic','outfit02_folded_headwrap','outfit02_wide_fabric_sash'):
    assert any(required in name for name in names), required
print(json.dumps({'numeric_pass':True,'sha256':hashlib.sha256(raw).hexdigest(),'triangles':tris,'bytes':len(raw),'skins':[32,163],'moving_channels':len(moved),'motion_samples':len(samples)}))
