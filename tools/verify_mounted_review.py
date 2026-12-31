"""Enforce mounted review artifact identity and numeric/render prerequisites.
Actual screenshot appearance still requires human/agent visual inspection.
This verifier never claims visual approval or modifies production code.
"""
import argparse, hashlib, json, struct
from pathlib import Path
from mounted_rig_math import Gltf

def verify_asset(directory,require_clearance=False,engine_dir=None):
    root=Path(directory);asset=root/'mounted_companion_review.glb';audit=root/'mounted_companion_review.json'
    info=json.loads(audit.read_text())
    assert info['review_only'] is True and info['visual_approved'] is False
    assert hashlib.sha256(asset.read_bytes()).hexdigest()==info['output_sha256']
    assert asset.stat().st_size==info['output_bytes']
    g=Gltf(asset);nodes=[n for n in g.doc['nodes'] if 'mesh' in n];names=[n['name'] for n in nodes]
    assert 'Mounted_Full_woven_trousers' in names
    for side in ['L','R']:
        assert 'Mounted_split_robe_'+side in names and 'Mounted_stirrup_'+side in names and 'Mounted_stirrup_strap_'+side in names
    assert 'Mounted_contoured_leather_saddle' in names
    assert not any('Long_folded_robe' in n or n.startswith(('Outfit02','Outfit03')) or 'Bay_Horse' in n for n in names)
    triangles=sum(g.doc['accessors'][p['indices']]['count']//3 for m in g.doc['meshes'] for p in m['primitives'])
    assert triangles==info['triangles'] and 1000<triangles<=55000
    assert len(g.doc['meshes'])==info['mesh_count'] and len(g.doc['skins'])==1
    assert len(g.doc['skins'][0]['joints'])==info['bone_count']
    assert info['no_horse_mesh_in_rider'] is True
    for name in ['Idle','Walk']:
        anim=g.animation('Mounted_'+name);t0,t1=g.anim_range(anim)
        assert abs(t0)<1e-7 and abs(t1-info['gait'][name]['duration_seconds'])<1e-5
        assert len(anim['channels'])==info['gait'][name]['bone_rotation_channels'] and len(anim['channels'])<80
        assert info['gait'][name]['samples']==41
        for s in anim['samplers']:
            vals=g.acc(s['output'])
            assert max(abs(vals[0]-vals[-1]))<1e-6 or max(abs(vals[0]+vals[-1]))<1e-6
    if require_clearance:assert info['numeric_clearance_pass'] is True and not info['numeric_failures']
    if engine_dir is not None:
        engine=Path(engine_dir).resolve();r=json.loads((engine/'mounted_engine_review.json').read_text())
        assert r['review_only'] is True and r['visual_approved'] is False and r['actual_scene'] is True
        assert r['sha256']==info['output_sha256'] and r['numeric_clearance_pass'] is info['numeric_clearance_pass']
        assert float(r['max_attachment_error_m'])<=.002
        tack=r['reins'];assert tack['pass'] is True and tack['samples']==82
        assert tack['max_endpoint_error_m']<=.002 and tack['min_guide_side_m']>.145
        assert .50<tack['min_length_m']<=tack['max_length_m']<1.45
        assert tack['coat_overrides']>=1 and tack['stirrup_overrides']==2
        assert tack['coat_sample_count']>=100 and tack['coat_review_luma']>tack['coat_source_luma']+.025
        shots=r['actual_rendered_screenshots'];assert len(shots)==8
        for file in shots:
            p=Path(file).resolve()
            assert p.parent==engine and p.stat().st_size>10000
            with p.open('rb') as f:
                magic=f.read(8);length,chunk=struct.unpack('>I4s',f.read(8));width,height=struct.unpack('>II',f.read(8))
            assert magic==b'\x89PNG\r\n\x1a\n' and chunk==b'IHDR' and length==13
            assert width>=300 and height>=500
    return {'triangles':triangles,'meshes':info['mesh_count'],'numeric_clearance':info['numeric_clearance_pass'],'render_prerequisite':engine_dir is not None,'visual_approved':False}
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--assets-dir',required=True);ap.add_argument('--require-clearance',action='store_true');ap.add_argument('--engine-dir')
    args=ap.parse_args();print(json.dumps(verify_asset(args.assets_dir,args.require_clearance,args.engine_dir),indent=2))
