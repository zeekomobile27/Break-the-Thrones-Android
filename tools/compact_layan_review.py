"""Lossless review GLB channel pruning: remove only animation keys equal
to the target's original static rest TRS, preserving exact retained bytes.
No mesh edits, no bind changes, no visual approval. Standard Python only.
"""
import argparse,hashlib,json,math,struct
from pathlib import Path
TOL=1e-6
COMPONENT={5120:'b',5121:'B',5122:'h',5123:'H',5125:'I',5126:'f'}
COUNT={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT2':4,'MAT3':9,'MAT4':16}
def read(path):
    raw=Path(path).read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
    n,k=struct.unpack_from('<I4s',raw,12);assert k==b'JSON'
    d=json.loads(raw[20:20+n]);size,k=struct.unpack_from('<I4s',raw,20+n);assert k==b'BIN\0'
    return raw,d,raw[28+n:28+n+size]
def accessor_rows(doc,binary,i):
    a=doc['accessors'][i];assert 'sparse' not in a
    v=doc['bufferViews'][a['bufferView']];assert v.get('buffer',0)==0
    n=COUNT[a['type']];fmt='<'+COMPONENT[a['componentType']]*n
    item=struct.calcsize(fmt);stride=v.get('byteStride',item)
    offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    return [struct.unpack_from(fmt,binary,offset+stride*k) for k in range(a['count'])]
def fingerprint(doc,binary,i):
    a=doc['accessors'][i];v=doc['bufferViews'][a['bufferView']]
    size=struct.calcsize('<'+COMPONENT[a['componentType']]*COUNT[a['type']])
    stride=v.get('byteStride',size)
    start=v.get('byteOffset',0)+a.get('byteOffset',0)
    h=hashlib.sha256()
    h.update(json.dumps({k:a[k] for k in ('componentType','type','count','normalized','min','max') if k in a},sort_keys=True).encode())
    for j in range(a['count']):
        k=start+stride*j;h.update(binary[k:k+size])
    return h.hexdigest()
def rest_error(doc,binary,animation,ch):
    target=ch['target'];path=target['path'];node=doc['nodes'][target['node']]
    if 'matrix' in node or path not in ('translation','rotation','scale'):return None
    sampler=animation['samplers'][ch['sampler']]
    if sampler.get('interpolation','LINEAR') not in ('LINEAR','STEP'):return None
    a=doc['accessors'][sampler['output']]
    if a['componentType']!=5126:return None
    rest=node.get(path,{'translation':[0.,0.,0.],'rotation':[0.,0.,0.,1.],'scale':[1.,1.,1.]}[path])
    vals=accessor_rows(doc,binary,sampler['output'])
    if not vals or any(len(row)!=len(rest) or not all(math.isfinite(x) for x in row) for row in vals):return None
    if path=='rotation':
        # GLTF quaternion sign equivalence; account for exact static rotation
        # and its negation. No interpolation or transform is approximated.
        return max(min(max(abs(a-b) for a,b in zip(row,rest)),max(abs(a+b) for a,b in zip(row,rest))) for row in vals)
    return max(max(abs(a-b) for a,b in zip(row,rest)) for row in vals)
def get_mesh_fingerprints(doc,binary):
    out=[]
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            out.append(tuple((name,fingerprint(doc,binary,i)) for name,i in sorted(p['attributes'].items())))
            out.append(('indices',fingerprint(doc,binary,p['indices'])))
            for target in p.get('targets',[]):
                out.append(tuple((k,fingerprint(doc,binary,i)) for k,i in sorted(target.items())))
    for skin in doc['skins']:
        out.append(('bind',fingerprint(doc,binary,skin['inverseBindMatrices']),tuple(skin['joints'])))
    for im in doc.get('images',[]):
        if 'bufferView' in im:
            v=doc['bufferViews'][im['bufferView']];start=v.get('byteOffset',0)
            out.append(('image',hashlib.sha256(binary[start:start+v['byteLength']]).hexdigest()))
    return out
def animation_fingerprints(doc,binary):
    out=[]
    for a in doc['animations']:
        for c in a['channels']:
            s=a['samplers'][c['sampler']]
            out.append((a['name'],c['target']['node'],c['target']['path'],s.get('interpolation','LINEAR'),fingerprint(doc,binary,s['input']),fingerprint(doc,binary,s['output'])))
    return out
def compact_glb(asset):
    asset=Path(asset);raw,doc,binary=read(asset)
    assert not doc.get('extensionsRequired',[]) or not any('compression' in x.lower() or 'meshopt' in x.lower() for x in doc['extensionsRequired'])
    geometry=get_mesh_fingerprints(doc,binary)
    nodes_before=json.dumps(doc['nodes'],sort_keys=True)
    stats={};max_error=0.;dropped=0
    for a in doc['animations']:
        before=len(a['channels']);keep=[];removed={}
        for c in a['channels']:
            e=rest_error(doc,binary,a,c);path=c['target']['path']
            if e is not None and e<=TOL:
                removed[path]=removed.get(path,0)+1;dropped+=1;max_error=max(max_error,e)
            else:keep.append(c)
        assert keep,('all animation channels pruned',a['name'])
        used=sorted({c['sampler'] for c in keep});mapping={old:i for i,old in enumerate(used)}
        a['channels']=keep;a['samplers']=[a['samplers'][i] for i in used]
        for c in keep:c['sampler']=mapping[c['sampler']]
        stats[a['name']]={'before':before,'after':len(keep),'dropped_static_rest_by_path':removed}
    retained=animation_fingerprints(doc,binary)
    # Repack only referenced accessors and views, without changing any
    # retained payload or node/default TRS values.
    refs=set()
    for m in doc['meshes']:
        for p in m['primitives']:
            refs.update(p['attributes'].values())
            if 'indices' in p:refs.add(p['indices'])
            for t in p.get('targets',[]):refs.update(t.values())
    for skin in doc['skins']:refs.add(skin['inverseBindMatrices'])
    for a in doc['animations']:
        for s in a['samplers']:refs.update((s['input'],s['output']))
    used=sorted(refs);remap={old:i for i,old in enumerate(used)}
    doc['accessors']=[doc['accessors'][i] for i in used]
    for m in doc['meshes']:
        for p in m['primitives']:
            p['attributes']={k:remap[v] for k,v in p['attributes'].items()}
            if 'indices' in p:p['indices']=remap[p['indices']]
            if 'targets' in p:p['targets']=[{k:remap[v] for k,v in t.items()} for t in p['targets']]
    for skin in doc['skins']:skin['inverseBindMatrices']=remap[skin['inverseBindMatrices']]
    for a in doc['animations']:
        for s in a['samplers']:s['input']=remap[s['input']];s['output']=remap[s['output']]
    vrefs=[]
    for a in doc['accessors']:
        assert 'sparse' not in a
        vrefs.append((a,'bufferView'))
    for im in doc.get('images',[]):
        if 'bufferView' in im:vrefs.append((im,'bufferView'))
    vids=sorted({obj[k] for obj,k in vrefs});vmap={v:i for i,v in enumerate(vids)}
    old=doc['bufferViews'];new=[];buf=bytearray()
    for v in vids:
        row=old[v].copy();assert row.get('buffer',0)==0
        start=row.get('byteOffset',0);size=row['byteLength']
        buf.extend(b'\0'*(-len(buf)%4));row['byteOffset']=len(buf);buf.extend(binary[start:start+size]);new.append(row)
    for obj,k in vrefs:obj[k]=vmap[obj[k]]
    doc['bufferViews']=new;buf.extend(b'\0'*(-len(buf)%4));doc['buffers']=[{'byteLength':len(buf)}]
    assert nodes_before==json.dumps(doc['nodes'],sort_keys=True),'node/default TRS changed'
    assert geometry==get_mesh_fingerprints(doc,buf),'geometry or inverse bind/image payload changed'
    assert retained==animation_fingerprints(doc,buf),'retained animation payload changed'
    meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
    compact=struct.pack('<4sII',b'glTF',2,12+8+len(meta)+8+len(buf))+struct.pack('<I4s',len(meta),b'JSON')+meta+struct.pack('<I4s',len(buf),b'BIN\0')+buf
    asset.write_bytes(compact)
    return {'original_sha256':hashlib.sha256(raw).hexdigest(),'compacted_sha256':hashlib.sha256(compact).hexdigest(),
        'original_bytes':len(raw),'compacted_bytes':len(compact),'channel_counts':stats,'dropped_rest_channels':dropped,
        'max_rest_error':max_error,'retained_animation_payload_equal':True,'geometry_skin_image_payload_equal':True,
        'static_node_trs_unchanged':True}
def compact_verified_artifact(asset):
    asset=Path(asset);audit_path=asset.with_suffix('.json');audit=json.loads(audit_path.read_text())
    assert audit['review_only'] is True and audit['visual_approved'] is False and audit['numeric_pass'] is True and not audit['numeric_failures']
    assert audit['output_sha256']==hashlib.sha256(asset.read_bytes()).hexdigest(),'numeric report not bound to original GLB'
    if 'channel_compaction' in audit:raise RuntimeError('already compacted: use original verified GLB')
    stats=compact_glb(asset)
    audit['channel_compaction']=stats;audit['bytes']=stats['compacted_bytes'];audit['output_sha256']=stats['compacted_sha256']
    audit_path.write_text(json.dumps(audit,indent=2));return stats
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('asset');args=ap.parse_args()
    print(json.dumps(compact_verified_artifact(args.asset),indent=2))
