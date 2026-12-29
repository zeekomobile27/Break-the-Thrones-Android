"""Fetch separately pinned CC0 source models and HDR sky; emit self-contained GLBs."""
from pathlib import Path
import json, hashlib, subprocess, struct, shutil
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parent.parent

def fetch_world_sources(cache, output):
    pins=json.loads((ROOT/'art/WORLD-SOURCE-PINS.json').read_text())
    def fetch(item):
        name,pin=item
        dst=cache/name; dst.parent.mkdir(parents=True,exist_ok=True)
        def valid(path):
            return path.is_file() and path.stat().st_size==pin['size'] and hashlib.sha256(path.read_bytes()).hexdigest()==pin['sha256']
        if not valid(dst):
            tmp=Path(str(dst)+'.download')
            subprocess.run(['curl','-fLsS','--retry','3','--connect-timeout','15','--max-time','90','-o',str(tmp),pin['url']],check=True)
            if not valid(tmp):tmp.unlink(missing_ok=True);raise RuntimeError('World source checksum mismatch '+name)
            tmp.replace(dst)
    with ThreadPoolExecutor(max_workers=4) as pool:list(pool.map(fetch,pins.items()))
    shutil.copyfile(cache/'daylight.hdr',output/'daylight.hdr')
    for model in ('planter_pot_clay','ceramic_pot'):
        embed_gltf(cache/model/(model+'.gltf'),output/(model+'.glb'))

def embed_gltf(source,output):
    doc=json.loads(source.read_text());assert len(doc['buffers'])==1
    buf=bytearray((source.parent/doc['buffers'][0].pop('uri')).read_bytes())
    def align():buf.extend(b'\x00'*(-len(buf)%4))
    for image in doc['images']:
        data=(source.parent/image.pop('uri')).read_bytes();align()
        image['bufferView']=len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteOffset':len(buf),'byteLength':len(data)})
        buf.extend(data)
    align();doc['buffers'][0]['byteLength']=len(buf)
    meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
    output.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(meta)+8+len(buf))+struct.pack('<I4s',len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\x00')+buf)
