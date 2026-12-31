"""Isolated visual review: one existing avatar mesh, two actual clips.
Do not replace the production asset. Algebraic check before copying tracks."""
import json,struct,copy,sys
from pathlib import Path
import numpy as np
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
idle,walk,out=map(Path,args)
def read(p):
 b=p.read_bytes();magic,version,length=struct.unpack_from('<4sII',b)
 assert magic==b'glTF' and version==2 and length==len(b)
 n,t=struct.unpack_from('<I4s',b,12);assert t==b'JSON'
 j=json.loads(b[20:20+n]);m,t=struct.unpack_from('<I4s',b,20+n);assert t==b'BIN\0'
 blob=b[28+n:28+n+m];assert len(j['buffers'])==1
 return j,blob
a,ab=read(idle);b,bb=read(walk)
assert len(a['nodes'])==len(b['nodes'])
for x,y in zip(a['nodes'],b['nodes']):
 for k in ('name','children','mesh','skin'):assert x.get(k)==y.get(k)
assert len(a['meshes'])==len(b['meshes']) and a['materials']==b['materials']
def arr(j,data,i):
 d=j['accessors'][i];v=j['bufferViews'][d['bufferView']]
 dtype={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[d['componentType']];n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[d['type']]
 size=n*np.dtype(dtype).itemsize;s=v.get('byteOffset',0)+d.get('byteOffset',0);step=v.get('byteStride',size)
 return np.ndarray((d['count'],n),dtype,buffer=data,offset=s,strides=(step,np.dtype(dtype).itemsize)).copy()
# Derive uniform rider bind-space offset from actual vertices rather than
# assuming one source export's numeric translation.
skin_of={n['mesh']:n.get('skin') for n in a['nodes'] if 'mesh' in n}
delta=None;max_error=0.
for i,(x,y) in enumerate(zip(a['meshes'],b['meshes'])):
 assert x['name']==y['name']
 for p,q in zip(x['primitives'],y['primitives']):
  assert p.get('material')==q.get('material')
  for key in p['attributes']:
   x1=arr(a,ab,p['attributes'][key]);y1=arr(b,bb,q['attributes'][key])
   if key=='POSITION' and skin_of[i]==0:
    if delta is None:delta=np.median(y1.astype(float)-x1,axis=0)
    err=float(np.max(np.abs(x1.astype(float)+delta-y1)));max_error=max(max_error,err);assert err<2e-6,(i,key,err)
   else:assert np.array_equal(x1,y1),(i,key)
  if 'indices' in p:assert np.array_equal(arr(a,ab,p['indices']),arr(b,bb,q['indices']))
assert delta is not None
for i,(x,y) in enumerate(zip(a['skins'],b['skins'])):
 assert x['joints']==y['joints']
 A=arr(a,ab,x['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
 B=arr(b,bb,y['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
 T=np.eye(4);T[:3,3]=delta if i==0 else 0
 err=float(np.max(abs(A-B@T)));max_error=max(max_error,err);assert err<2e-6
animated={c['target']['node'] for c in b['animations'][0]['channels']}
for i,(x,y) in enumerate(zip(a['nodes'],b['nodes'])):
 if i in animated or x==y:continue
 for k in ('translation','rotation','scale'):
  if k in x or k in y:assert k in x and k in y and np.max(abs(np.asarray(x[k])-np.asarray(y[k])))<2e-6
blob=bytearray(ab[:a['buffers'][0]['byteLength']]);cache={}
def append_accessor(i):
 if i in cache:return cache[i]
 d=copy.deepcopy(b['accessors'][i]);v=copy.deepcopy(b['bufferViews'][d['bufferView']])
 assert v['buffer']==0 and 'sparse' not in d and 'extensions' not in v
 while len(blob)%4:blob.append(0)
 start=v.get('byteOffset',0);raw=bb[start:start+v['byteLength']];assert len(raw)==v['byteLength']
 v['byteOffset']=len(blob);blob.extend(raw);d['bufferView']=len(a['bufferViews']);a['bufferViews'].append(v)
 k=len(a['accessors']);a['accessors'].append(d);cache[i]=k;return k
clip=copy.deepcopy(b['animations'][0]);assert clip['name']=='MountedWalk'
for s in clip['samplers']:s['input']=append_accessor(s['input']);s['output']=append_accessor(s['output'])
a['animations'].append(clip);a['buffers'][0]['byteLength']=len(blob)
k=json.dumps(a,separators=(',',':'),ensure_ascii=False).encode();k+=b' '*((-len(k))%4);blob.extend(b'\0'*((-len(blob))%4))
out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(k)+8+len(blob))+struct.pack('<I4s',len(k),b'JSON')+k+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
res={'review_only':True,'idle_bytes':idle.stat().st_size,'walk_bytes':walk.stat().st_size,'merged_bytes':out.stat().st_size,'geometry_and_bind_algebra_max_error':max_error,'animation_channels':len(clip['channels']),'added_accessors':len(cache)}
out.with_suffix('.json').write_text(json.dumps(res,indent=2));print(res)
