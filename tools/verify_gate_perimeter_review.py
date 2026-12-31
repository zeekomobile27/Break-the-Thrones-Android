import pathlib,struct,json,numpy as np,sys,collections
def load(path):
 a=pathlib.Path(path).read_bytes();n=struct.unpack_from('<I',a,12)[0];g=json.loads(a[20:20+n]);b=a[28+n:]
 def ar(i):
  x=g['accessors'][i];v=g['bufferViews'][x['bufferView']]
  dt={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[x['componentType']];l={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[x['type']];size=np.dtype(dt).itemsize
  return np.ndarray((x['count'],l),dtype=dt,buffer=b,offset=v.get('byteOffset',0)+x.get('byteOffset',0),strides=(v.get('byteStride',l*size),size))
 output=collections.Counter();total=0;gate=0
 for p in g['meshes'][0]['primitives']:
  attrs=p['attributes'];idx=ar(p['indices']).reshape(-1,3);pos=ar(attrs['POSITION'])[idx]
  total+=len(pos)
  in_region=(pos[:,:,0].max(1)>=-1.8)&(pos[:,:,0].min(1)<=1.8)&(pos[:,:,2].max(1)>=3.1)&(pos[:,:,2].min(1)<=5.28)
  gate+=int(in_region.sum())
  idx=idx[~in_region]
  pieces=[ar(attrs[k])[idx] for k in sorted(attrs)]
  name=g['materials'][p['material']]['name']
  for ii in range(len(idx)):
   output[(name, *(x[ii].tobytes() for x in pieces))]+=1
 return total,gate,output
argv=sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else sys.argv[1:];l=load(argv[0]);r=load(argv[1]);print({'original_triangles':l[0],'candidate_triangles':r[0],'original_gate_region':l[1],'candidate_gate_region':r[1],'identical_non_gate_triangle_payloads':sum((l[2]&r[2]).values()),'original_non_gate':sum(l[2].values()),'candidate_non_gate':sum(r[2].values()),'original_only_non_gate':sum((l[2]-r[2]).values()),'candidate_only_non_gate':sum((r[2]-l[2]).values())})
assert l[2]==r[2], 'Non-gate authored mesh data changed'
