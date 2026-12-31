# Review-only emitted model with raised pointed gatehouse (not live).
# Keep the existing entrance width, z coordinates, and wall perimeter;
# only adjust the gate jamb / cap in a separate copy of the generator.
import importlib.util,os,sys,pathlib,zipfile,json
src=pathlib.Path(sys.argv[1]).resolve()
out=pathlib.Path(sys.argv[2]).resolve();out.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(src/'tools'))
spec=importlib.util.spec_from_file_location("generator",src/'tools/generate-godot-assets.py')
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
s=(src/'tools/private_castle_art.py').read_text()
a=s.index('def castle_walls():')
b=s.index('def castle_keep(',a)
fn=s[a:b]
assert fn.count('gate_h=2.22')==1
# Replay the original gate draws on a throwaway builder, then restore that
# precise post-gate RNG state to preserve every subsequent corner tower,
# paving and facade detail byte-for-byte outside the gate region.
i=fn.index('    # Central square gatehouse')
j=fn.index('    # Sandstone square corner towers',i)
old_gate=fn[i:j]
new_gate=old_gate.replace('gate_open,1.12,.52','gate_open,2.55,.50')
assert new_gate.count('gate_open,2.55,.50')==2
fn=fn[:i]+'    real_a=a\n    a=Palace(1)\n    a.rng.setstate(real_a.rng.getstate())\n    gate_h=2.22\n'+old_gate+'    gate_rng=a.rng.getstate()\n    a=real_a\n    gate_h=3.57\n'+new_gate+'    a.rng.setstate(gate_rng)\n'+fn[j:]
import private_castle_art as art
scope=dict(vars(art));exec(compile(fn,'gate-portal-review','exec'),scope)
mod.castle_walls=scope['castle_walls']
photos=mod.fetch_maps(pathlib.Path(sys.argv[3]))
with zipfile.ZipFile(src/'art/source_packs/VillageGeometry.lotvpack') as z:
    manifest=json.loads(z.read('manifest.json'))
    mod.convert(z,manifest,'ReferenceCastleWalls',out/'referencecastlewalls_portal_review.glb',photos)
print("PASS separate review-only gate prototype")
