"""Verify review artifact identity, genuine female source and actual mesh gates."""
import argparse,hashlib,json,struct
from pathlib import Path
def verify(path):
    asset=Path(path);raw=asset.read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
    n,kind=struct.unpack_from('<I4s',raw,12);assert kind==b'JSON'
    g=json.loads(raw[20:20+n]);binary=raw[28+n:]
    audit=json.loads(asset.with_suffix('.json').read_text())
    assert audit['review_only'] is True and audit['visual_approved'] is False
    assert audit['output_sha256']==hashlib.sha256(raw).hexdigest() and audit['bytes']==len(raw)
    assert audit['female_source_git_blob']=='9d1f0cbeedc9a6a51abe33f1ebb5fa7c5a7edbf1'
    assert audit['numeric_pass'] is True and not audit['numeric_failures']
    assert 1.50<audit['adult_height_m']<1.75 and .005<audit['masked_skin_uv_fraction']<.45
    assert audit['normalized_weights'] is True
    tone=audit['skin_tone_linear_audit'];assert 0<tone['review_linear_luma_mean']<tone['source_linear_luma_mean']<1
    assert .65<tone['review_linear_luma_mean']/tone['source_linear_luma_mean']<.98
    assert 0<=audit['shoulder_smooth_max_m']<.04 and audit['rounded_scarf_profile_count']>=35
    hem=audit['descending_drape_hem'];assert .10<hem['height_spread_m']<.23 and 1.10<hem['min_height_m']<1.22 and 1.28<hem['max_height_m']<1.37 and hem['max_radius_m']<.31
    assert len(g.get('skins',[]))==1 and 100<=len(g['skins'][0]['joints'])==audit['bone_count']<=190
    names=[x['name'] for x in g['nodes'] if 'mesh' in x]
    for name in audit['skin_meshes']+audit['cloth_meshes']:
        assert name in names,('missing actual mesh',name)
    assert all(name.startswith('Layan_') for name in names)
    assert not any('beard' in name.lower() or 'torso_skin' in name.lower() or 'male_body' in name.lower() for name in names)
    tri=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes'] for p in m['primitives'])
    assert tri==audit['triangle_count'] and 5000<tri<=45000 and len(raw)<=20000000
    def weights(index):
        a=g['accessors'][index];v=g['bufferViews'][a['bufferView']]
        fmt={5126:'f',5121:'B',5123:'H'}[a['componentType']]
        item=struct.calcsize('<'+fmt*4);stride=v.get('byteStride',item)
        scale={5126:1,5121:255,5123:65535}[a['componentType']]
        offset=v.get('byteOffset',0)+a.get('byteOffset',0)
        for i in range(a['count']):yield tuple(x/scale for x in struct.unpack_from('<'+fmt*4,binary,offset+i*stride))
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            at=p['attributes'];assert 'JOINTS_0' in at and 'WEIGHTS_0' in at
            for row in weights(at['WEIGHTS_0']):assert abs(sum(row)-1)<.012 and all(0<=x<=1 for x in row)
    assert len(g.get('animations',[]))==3
    compact=audit['channel_compaction']
    assert compact['compacted_sha256']==audit['output_sha256'] and compact['compacted_bytes']==len(raw)
    assert compact['dropped_rest_channels']>0 and compact['max_rest_error']<=1e-6
    assert compact['retained_animation_payload_equal'] is True and compact['geometry_skin_image_payload_equal'] is True and compact['static_node_trs_unchanged'] is True
    assert max(audit['idle_zero_bone_matrix_delta'].values())<=1e-5
    for name in ('Layan_Idle','Layan_Listen','Layan_Speak'):
        a=next(x for x in g['animations'] if name in x['name'])
        assert 25<=len(a['channels'])<=70
        count=compact['channel_counts'][a['name']]
        assert count['after']==len(a['channels']) and count['before']>count['after']
        assert count['before']-count['after']==sum(count['dropped_static_rest_by_path'].values())
        case=audit['clearance'][name];assert case['samples']==9
        assert all(case[k]==0 for k in ['face_scarf_surface_intersections','hand_sleeve_outside_cuff','hand_gown_or_scarf','gown_outside_waist_seam','scarf_above_collar_intersections','scarf_gown_outside_collar_seam','shoe_above_hem_intersections'])
        assert case['below_floor_m']<=.018 and case['max_local_scale_error']<=1e-5
    return {'triangles':tri,'bytes':len(raw),'bones':audit['bone_count'],'verified_poses':27,'numeric_pass':True,'visual_approved':False}
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('asset');args=ap.parse_args()
    print(json.dumps(verify(args.asset),indent=2))
