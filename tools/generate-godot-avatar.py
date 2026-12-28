"""Blender 4.3.2 conversion of the original dressed traveler FBX to rigged GLB."""
import bpy, gzip, pathlib, sys, tempfile
root=pathlib.Path(__file__).resolve().parent.parent
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
source=pathlib.Path(args[0]) if args else root/'art/source_packs/HistoricalTraveler.fbx.gz'
if not source.exists():source=root/'unity/Assets/Art/SourcePacks/HistoricalTraveler.fbx.gz'
out=pathlib.Path(args[1]) if len(args)>1 else root/'godot/art/character/historical_traveler.glb'
out.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory() as d:
    f=pathlib.Path(d)/'traveler.fbx'; f.write_bytes(gzip.decompress(source.read_bytes()))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(f))
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
keys=next(o.data.shape_keys for o in bpy.context.scene.objects if o.type=='MESH' and o.data.shape_keys)
for obj,prefix in ((rig,'LOTV_human_rig|'),(keys,'Key|')):
    ad=obj.animation_data_create();ad.action=None
    for t in list(ad.nla_tracks):ad.nla_tracks.remove(t)
    for a in bpy.data.actions:
        if not a.name.startswith(prefix):continue
        name=a.name.rsplit('|',1)[-1];t=ad.nla_tracks.new();t.name=name
        s=t.strips.new(name,int(a.frame_range[0]),a); s.name=name
        t.mute=False
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_animations=True,export_animation_mode='NLA_TRACKS',export_skins=True,export_morph=True,export_yup=True)
