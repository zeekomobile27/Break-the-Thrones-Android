"""Keep the real resident rig, three outfits and idle/walk; omit close-up
facial morphs and the unused player sprint clip from the strategic client.
Source is the already generated licensed original avatar. No new model or
fake sprite; a compact actual skinned glTF with strictly referenced buffers.
"""
import json,struct,pathlib
root=pathlib.Path(__file__).resolve().parent.parent/'godot/art/character'
source=root/'historical_traveler.glb';out=root/'reference_resident.glb'
data=source.read_bytes()
magic,ver,total=struct.unpack_from('<4sII',data,0);assert magic==b'glTF' and ver==2
n=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+n]);binary=data[28+n:]
for m in doc['meshes']:
    m.pop('weights',None)
    if 'extras' in m:m['extras'].pop('targetNames',None)
    for p in m['primitives']:p.pop('targets',None)
for nd in doc['nodes']:nd.pop('weights',None)
animations=[]
for anim in doc.get('animations',[]):
    if 'run' in anim.get('name','').lower():continue
    channels=[c for c in anim['channels'] if c.get('target',{}).get('path')!='weights']
    used=sorted(set(c['sampler'] for c in channels));mapping={old:i for i,old in enumerate(used)}
    anim['channels']=channels
    anim['samplers']=[anim['samplers'][i] for i in used]
    for c in channels:c['sampler']=mapping[c['sampler']]
    if channels:animations.append(anim)
doc['animations']=animations
acc_refs=set()
for m in doc['meshes']:
    for p in m['primitives']:
        acc_refs.update(p['attributes'].values())
        if 'indices' in p:acc_refs.add(p['indices'])
for skin in doc.get('skins',[]):
    if 'inverseBindMatrices' in skin:acc_refs.add(skin['inverseBindMatrices'])
for a in animations:
    for s in a['samplers']:acc_refs.update((s['input'],s['output']))
used=sorted(acc_refs); remap={old:i for i,old in enumerate(used)}
doc['accessors']=[doc['accessors'][i] for i in used]
for m in doc['meshes']:
    for p in m['primitives']:
        p['attributes']={k:remap[v] for k,v in p['attributes'].items()}
        if 'indices' in p:p['indices']=remap[p['indices']]
for skin in doc.get('skins',[]):
    if 'inverseBindMatrices' in skin:skin['inverseBindMatrices']=remap[skin['inverseBindMatrices']]
for a in animations:
    for s in a['samplers']:s['input']=remap[s['input']];s['output']=remap[s['output']]
view_refs=[]
for a in doc['accessors']:
    if 'bufferView' in a:view_refs.append((a,'bufferView'))
    for sub in a.get('sparse',{}).values():
        if isinstance(sub,dict) and 'bufferView' in sub:view_refs.append((sub,'bufferView'))
for im in doc.get('images',[]):
    if 'bufferView' in im:view_refs.append((im,'bufferView'))
views=sorted(set(obj[k] for obj,k in view_refs));mapping={v:i for i,v in enumerate(views)}
old=doc['bufferViews'];new=[];buf=bytearray()
for v in views:
    row=old[v].copy();assert row.get('buffer',0)==0
    start=row.get('byteOffset',0);size=row['byteLength']
    buf.extend(b'\0'*(-len(buf)%4));row['byteOffset']=len(buf);buf.extend(binary[start:start+size]);new.append(row)
for obj,k in view_refs:obj[k]=mapping[obj[k]]
doc['bufferViews']=new;buf.extend(b'\0'*(-len(buf)%4));doc['buffers']=[{'byteLength':len(buf)}]
meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(meta)+8+len(buf))+struct.pack('<I4s',len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
assert any('walk' in a.get('name','').lower() for a in animations)
assert any('idle' in a.get('name','').lower() for a in animations)
print(f'PASS compact skinned strategy resident: {len(data):,} -> {out.stat().st_size:,} bytes; true idle and walk retained')
