"""Reproducible production avatar builder: CC0 MakeHuman anatomy + genuine UV photo skin and woven linen PBR maps."""
import hashlib, os, pathlib, runpy, sys, tempfile, urllib.request, zipfile, time
root=pathlib.Path(__file__).resolve().parent.parent
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
out=pathlib.Path(args[-1]).resolve() if args else root/'godot/art/character/historical_traveler.glb'
out.parent.mkdir(parents=True,exist_ok=True)
source=root/'third_party/makehuman'
runpy.run_path(str(source/'fetch_assets.py'))
cache=pathlib.Path(os.environ.get('RUNNER_TEMP',tempfile.gettempdir()))/'lotv-human'
cache.mkdir(parents=True,exist_ok=True)
def get(name,url,sha):
    p=cache/name
    def valid(): return p.exists() and hashlib.sha256(p.read_bytes()).hexdigest()==sha
    if valid():return p
    for k in range(3):
        try:
            with urllib.request.urlopen(url,timeout=90) as response,p.open('wb') as f:
                while True:
                    chunk=response.read(1024*1024)
                    if not chunk:break
                    f.write(chunk)
            if valid():return p
            raise ValueError('asset integrity mismatch')
        except Exception:
            if p.exists():p.unlink()
            if k==2:raise
            time.sleep(2)
# Exact official collection; extract just the authored bronze skin, never the unused full-body assets.
skin_pack=get('skins02.zip','https://files.makehumancommunity.org/asset_packs/skins02/skins02_cc0.zip','1613f1ef3afca53094511d26620ed7cf1d2dedc29ed3d384d60bdebe250698ae')
with zipfile.ZipFile(skin_pack) as z:
    name='skins/toigo_light_skin_male_bronze/young_lightskinned_male_diffuse_Bronze.png'
    (cache/'skin.png').write_bytes(z.read(name))
for name,sha in [('rough_linen_diff','04897d7611d7390ddf5b2c6f7273f448dfc48341fdbd1f4f207fa30b331d7f57'),('rough_linen_nor_gl','e2402166d1a489f7414814e69e1836ab672aa24e30bec2d41fea356f81687e53'),('brown_leather_nor_gl','506a0b7650c2dea285e247f26ed2d0d6ec38fc10dd584359f0d203e9c082236d')]:
    asset=name.replace('_diff','').replace('_nor_gl','')
    get(name+'.jpg','https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+asset+'/'+name+'_1k.jpg',sha)
# CMU captures, pinned BVH conversion mirror. Fetch only two takes, never ship raw motion files.
for name,take,sha in [
 ('cmu_walk.bvh','35_02','4176075057ea0ac8bcf5f45765746041852609964aa7766483f24a88a9e42355'),
 ('cmu_run.bvh','35_17','50c6469efea1edbba0f7acd46b1fa72e0b74b78e1698aa1b441990bd2a78d730')]:
    get(name,'https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/09a07f54f3bbb58797325f009282d0b2048a2871/data/035/'+take+'.bvh',sha)
sys.argv=['blender','--',str(source),str(cache/'generated'),str(cache),str(out)]
runpy.run_path(str(root/'art/source/build_historical_avatar.py'),run_name='__main__')
