"""Append review-only animation data to the original joint topology.
Geometry/texture resources remain single and unchanged; all channels checked."""
import struct,json,copy,sys
from pathlib import Path
import numpy as np
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
base=Path(args[0]);sources=list(map(Path,args[1:-1]));out=Path(args[-1]);assert sources
def read(p):
 buf=p.read_bytes();n,t=struct.unpack_from('<I4s',buf,12);assert t==b'JSON'
 j=json.loads(buf[20:20+n]);m,t=struct.unpack_from('<I4s',buf,20+n);assert t==b'BIN\0'
 return j,buf[28+n:28+n+m]
a,ab=read(base);blob=bytearray(ab[:a['buffers'][0]['byteLength']])
amap={n['name']:i for i,n in enumerate(a['nodes'])};assert len(amap)==len(a['nodes'])
def parents(j):return {j['nodes'][k]['name']:n['name'] for n in j['nodes'] for k in n.get('children',[])}
def raw(j,data,i):
 d=j['accessors'][i];v=j['bufferViews'][d['bufferView']]
 n={'SCALAR':1,'VEC3':3,'VEC4':4,'MAT4':16}[d['type']];assert d['componentType']==5126
 size=n*4;start=v.get('byteOffset',0)+d.get('byteOffset',0);step=v.get('byteStride',size)
 return np.ndarray((d['count'],n),dtype='<f4',buffer=data,offset=start,strides=(step,4)).copy()
def add(d,values,cache):
 payload=values.tobytes();tag=(d['type'],d['componentType'],len(values),payload)
 if tag in cache:return cache[tag]
 while len(blob)%4:blob.append(0)
 view={'buffer':0,'byteOffset':len(blob),'byteLength':len(payload)};blob.extend(payload)
 ac={k:d[k] for k in ['type','componentType']};ac['count']=len(values);ac['bufferView']=len(a['bufferViews'])
 if 'min'in d:ac['min']=values.min(axis=0).tolist()
 if 'max'in d:ac['max']=values.max(axis=0).tolist()
 a['bufferViews'].append(view);key=len(a['accessors']);a['accessors'].append(ac);cache[tag]=key;return key
before=len(blob);clips=[];names={x['name'] for x in a['animations']}
for file in sources:
 b,bb=read(file);assert set(amap)=={n['name'] for n in b['nodes']} and parents(a)==parents(b)
 assert len(b['animations'])==1 and len(b['skins'])==2
 errors=[]
 for sk1,sk2 in zip(a['skins'],b['skins']):
  assert sk1['name']==sk2['name']
  n1=[a['nodes'][i]['name'] for i in sk1['joints']];n2=[b['nodes'][i]['name'] for i in sk2['joints']]
  A=raw(a,blob,sk1['inverseBindMatrices']);B=raw(b,bb,sk2['inverseBindMatrices'])
  assert set(n1)==set(n2)
  err=float(np.max(abs(A-B[[n2.index(n) for n in n1]])));errors.append(err);print(file.name,sk1["name"],"bind error",err,flush=True);assert err<.0001
 clip=copy.deepcopy(b['animations'][0]);reverse=clip['name'].startswith('MountedStopReverse_Review')
 if reverse:clip['name']=clip['name'].replace('MountedStopReverse_Review','MountedStop_Review',1)
 assert clip['name'] not in names;names.add(clip['name']);cache={};reduced=0
 for s in clip['samplers']:
  assert s.get('interpolation','LINEAR')=='LINEAR'
  x,y=s['input'],s['output'];t=raw(b,bb,x);v=raw(b,bb,y);assert len(t)==len(v)
  if reverse:
   t=(t[0]+t[-1]-t[::-1]).copy();v=v[::-1].copy()
  if len(v)>2 and np.array_equal(v,np.repeat(v[:1],len(v),axis=0)):
   t=t[[0,-1]];v=v[[0,-1]];reduced+=1
  s['input']=add(b['accessors'][x],t,cache);s['output']=add(b['accessors'][y],v,cache)
 for c in clip['channels']:c['target']['node']=amap[b['nodes'][c['target']['node']]['name']]
 assert len(clip['channels'])==585
 a['animations'].append(clip);clips.append({'name':clip['name'],'reduced_constant_channels':reduced,'bind_max_error':max(errors)})
a['buffers'][0]['byteLength']=len(blob)
k=json.dumps(a,separators=(',',':'),ensure_ascii=False).encode();k+=b' '*((-len(k))%4);blob.extend(b'\0'*((-len(blob))%4))
out.write_bytes(struct.pack('<4sII',b'glTF',2,12+8+len(k)+8+len(blob))+struct.pack('<I4s',len(k),b'JSON')+k+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
result={'review_only':True,'clips':clips,'new_animation_bytes':len(blob)-before,'total_bytes':out.stat().st_size}
out.with_suffix('.json').write_text(json.dumps(result,indent=2));print('CLIPS_REVIEW',result)
