"""Prepare licensed original female anatomy/texture, then build Layan review art.
Run with Blender 4.3.2 in isolated review checkout; no production state.
"""
import argparse,hashlib,json,os,pathlib,runpy,sys,tempfile,time,urllib.request,zipfile
root=pathlib.Path(__file__).resolve().parent.parent
ap=argparse.ArgumentParser()
ap.add_argument('--output',required=True,help='Separate review-only .glb, never production')
ap.add_argument('--cache-dir',default=str(pathlib.Path(os.environ.get('RUNNER_TEMP',tempfile.gettempdir()))/'lotv-layan-reviewed'))
args=ap.parse_args(sys.argv[sys.argv.index('--')+1:])
out=pathlib.Path(args.output).resolve();assert out.suffix=='.glb' and 'review' in out.stem.lower()
cache=pathlib.Path(args.cache_dir).resolve();src=cache/'source';tex=cache/'textures'
src.mkdir(parents=True,exist_ok=True);tex.mkdir(parents=True,exist_ok=True)
def sha256(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def gitsha(path):
    raw=path.read_bytes();return hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
def fetch(path,url,verify):
    if path.is_file() and verify(path):return path
    for attempt in range(3):
        tmp=path.with_suffix(path.suffix+'.download')
        try:
            with urllib.request.urlopen(url,timeout=90) as response,tmp.open('wb') as f:
                while True:
                    data=response.read(1024*1024)
                    if not data:break
                    f.write(data)
            if not verify(tmp):raise RuntimeError('pinned asset integrity mismatch: '+path.name)
            tmp.replace(path);return path
        except Exception:
            if tmp.exists():tmp.unlink()
            if attempt==2:raise
            time.sleep(2)
pins=json.loads((root/'third_party/makehuman/SOURCE.json').read_text())
ref='a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
assert pins['commit']==ref
required={'base.obj','default.mhskel','default_weights.mhw','LICENSE.ASSETS.md','LICENSE.md'}
rows=[r for r in pins['files'] if r['name'] in required]
assert len(rows)==len(required)
rows+= [
 {'name':'adult-female.target','path':'makehuman/data/targets/macrodetails/caucasian-female-young.target','sha':'9d1f0cbeedc9a6a51abe33f1ebb5fa7c5a7edbf1','bytes':420559},
 {'name':'head-oval.target','path':'makehuman/data/targets/head/head-oval.target','sha':'66d8131706f7a95b763171c336801a76710f2971','bytes':36452},
 {'name':'head-age-incr.target','path':'makehuman/data/targets/head/head-age-incr.target','sha':'54440c85e23e77fa51bc0585e324806deac24e4f','bytes':59255},
]
for row in rows:
    path=src/row['name'];verify=lambda p,r=row:p.stat().st_size==r['bytes'] and gitsha(p)==r['sha']
    existing=root/'third_party/makehuman'/row['name']
    if not path.is_file() and existing.is_file() and verify(existing):path.write_bytes(existing.read_bytes())
    fetch(path,f'https://raw.githubusercontent.com/makehumancommunity/makehuman/{ref}/'+row['path'],verify)
# The official CC0 female pack is pinned byte-for-byte. Only the adult female
# bronze diffuse is extracted; no other material from the pack is retained.
pack=fetch(cache/'skins01_cc0.zip','https://files.makehumancommunity.org/asset_packs/skins01/skins01_cc0.zip',
    lambda p:p.stat().st_size==104227958 and sha256(p)=='7495ab99287053bd19ff1636114e64b608994d9f7437fea6cc75ea387f96dba9')
entry='skins/toigo_light_skin_female_bronze/young_lightskinned_female_diffuse_Bronze.png'
with zipfile.ZipFile(pack) as z:
    catalog=json.loads(z.read('packs/skins01.json'))
    meta=catalog['toigo_light_skin_female_bronze']
    explicit_license=str(meta.get('license','')).lower()
    if explicit_license and 'cc0' not in explicit_license and 'creative commons zero' not in explicit_license:raise RuntimeError('female source license not CC0')
    raw=z.read(entry)
    assert len(raw)==4172187 and hashlib.sha256(raw).hexdigest()=='535535f30bacd42111590df4b03cf3b6bcdb7db18f336ce670665ec332ab3e0b'
    (tex/'layan_female_bronze.png').write_bytes(raw)
    print('Licensed female skin pack entry:',entry,'author',meta.get('author'),'license',meta.get('license','CC0 sealed archive'))
for name,digest in [('rough_linen_diff','04897d7611d7390ddf5b2c6f7273f448dfc48341fdbd1f4f207fa30b331d7f57'),('rough_linen_nor_gl','e2402166d1a489f7414814e69e1836ab672aa24e30bec2d41fea356f81687e53')]:
    path=tex/(name+'.jpg')
    fetch(path,'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/rough_linen/'+name+'_1k.jpg',lambda p,d=digest:sha256(p)==d)
sys.argv=['blender','--',str(src),str(tex),str(out)]
runpy.run_path(str(root/'art/source/build_layan_review.py'),run_name='__main__')
