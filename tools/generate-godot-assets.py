#!/usr/bin/env python3
"""Convert the original LOTV Blender-authored geometry bundles to Godot-native glTF.
No paid tooling or Unity runtime required. Source data is CC0/original, see art/README.md.
"""
import argparse, json, math, struct, zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
def align(buf):
    buf.extend(b'\x00' * (-len(buf)%4))
def convert(z, manifest, module, output):
    doc={"asset":{"version":"2.0","generator":"LOTV source geometry converter"},"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"name":module,"mesh":0}],"meshes":[{"name":module,"primitives":[]}],"materials":[],"textures":[],"images":[],"samplers":[{"wrapS":10497,"wrapT":10497,"minFilter":9987,"magFilter":9729}],"accessors":[],"bufferViews":[],"buffers":[{}]}
    buf=bytearray()
    def view(data,target=None):
        align(buf); n=len(doc['bufferViews']); v={"buffer":0,"byteOffset":len(buf),"byteLength":len(data)}
        if target:v['target']=target
        doc['bufferViews'].append(v); buf.extend(data); return n
    def accessor(data,count,ctype,typ,target,bounds=None):
        v={"bufferView":view(data,target),"componentType":ctype,"count":count,"type":typ}
        if bounds:v.update(min=bounds[0],max=bounds[1])
        i=len(doc['accessors']);doc['accessors'].append(v);return i
    def tex(path):
        i=len(doc['images']);doc['images'].append({"bufferView":view(z.read(path)),"mimeType":"image/png"});doc['textures'].append({"source":i,"sampler":0});return {"index":i}
    mats={m["name"]:m for m in manifest['materials']};matids={}
    for c in manifest['chunks']:
        if c['module']!=module:continue
        name=c['material']; m=mats[name]
        if name not in matids:
            p={"metallicFactor":m["metallic"],"roughnessFactor":m["roughness"]}
            if m['albedo']:p['baseColorTexture']=tex(m['albedo'])
            else:p['baseColorFactor']=m['color']
            mat={"name":name,"pbrMetallicRoughness":p}
            if m['normal']:mat['normalTexture']={**tex(m['normal']),"scale":.65}
            if 'Palm' in name or 'Barley' in name:mat['doubleSided']=True
            matids[name]=len(doc['materials']);doc['materials'].append(mat)
        raw=z.read(c['path']);nv,ni=struct.unpack_from('<II',raw)
        assert nv==c['vertices'] and ni==c['triangles']*3 and len(raw)==8+nv*32+ni*4
        rows=list(struct.iter_unpack('<8f',raw[8:8+nv*32]));assert all(math.isfinite(x) for v in rows for x in v)
        bounds=([min(v[j] for v in rows) for j in range(3)],[max(v[j] for v in rows) for j in range(3)])
        # The source pack already has outward CCW winding in this numerical frame.
        # In glTF UV origin is upper-left; source UV is Blender's lower-left.
        pos=accessor(b''.join(struct.pack('<3f',*v[:3]) for v in rows),nv,5126,"VEC3",34962,bounds)
        norm=accessor(b''.join(struct.pack('<3f',*v[3:6]) for v in rows),nv,5126,"VEC3",34962)
        uv=accessor(b''.join(struct.pack('<2f',v[6],1-v[7]) for v in rows),nv,5126,"VEC2",34962)
        indices=struct.unpack_from('<%dI'%ni,raw,8+nv*32); assert max(indices)<nv
        # 16 bit mesh index buffers save RAM on mobile where possible.
        index=accessor(struct.pack('<%dH'%ni,*indices) if nv<65536 else raw[8+nv*32:], ni,5123 if nv<65536 else 5125,"SCALAR",34963)
        doc['meshes'][0]['primitives'].append({"attributes":{"POSITION":pos,"NORMAL":norm,"TEXCOORD_0":uv},"indices":index,"material":matids[name]})
    align(buf);doc['buffers'][0]['byteLength']=len(buf)
    meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
    output.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(meta)+8+len(buf))+struct.pack('<I4s',len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\x00')+buf)
def main():
    p=argparse.ArgumentParser();p.add_argument('--source',type=Path,default=ROOT/'art/source_packs');p.add_argument('--output',type=Path,default=ROOT/'godot/art/world');a=p.parse_args()
    if not a.source.exists():a.source=ROOT/'unity/Assets/Art/SourcePacks'
    a.output.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(a.source/'VillageGeometry.lotvpack') as z:
        m=json.loads(z.read('manifest.json'))
        layout=json.loads((a.source/'VillageLayout.json').read_text());assert layout['sceneRevision']==m['sceneRevision']
        for module in sorted({c['module'] for c in m['chunks']}):convert(z,m,module,a.output/(module.lower()+'.glb'))
        (a.output/'layout.json').write_text(json.dumps(layout,separators=(',',':'))+'\n')
if __name__=='__main__':main()
