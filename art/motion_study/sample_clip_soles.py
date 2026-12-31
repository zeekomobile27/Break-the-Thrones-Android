"""Sample actual weighted soles of each imported review animation.
Store exact GLTF clip time range and Blender evaluated poses, not fabricated
foot data. Output is only a visual test fixture."""
import sys,pathlib,json,struct,numpy as np,bpy
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from rig_study_common import import_model,evaluated_feet,NAMES,update
src,out=map(pathlib.Path,sys.argv[sys.argv.index('--')+1:])
buf=src.read_bytes();n=struct.unpack_from('<I',buf,12)[0];doc=json.loads(buf[20:20+n]);binary=buf[28+n:]
def times(clip):
 ranges=[]
 for s in clip['samplers']:
  acc=doc['accessors'][s['input']];v=doc['bufferViews'][acc['bufferView']];p=v.get('byteOffset',0)+acc.get('byteOffset',0)
  z=struct.unpack_from('<'+'f'*acc['count'],binary,p);ranges.append((min(z),max(z)))
 return min(a for a,b in ranges),max(b for a,b in ranges)
scene,rigs,horse,body,indices=import_model(src)
result={}
for clip in doc['animations']:
 name=clip['name'];begin,end=times(clip)
 for r in rigs:
  a=next(a for a in bpy.data.actions if a.name==name+'_'+r.name);r.animation_data.use_nla=False;r.animation_data.action=a
 a=horse.animation_data.action;f0,f1=map(float,a.frame_range);count=max(65,round((end-begin)*60)+1);rows=[]
 for i,phase in enumerate(np.linspace(0,1,count)):
  f=f0+(f1-f0)*phase;scene.frame_set(int(f),subframe=f-int(f));update()
  feet=evaluated_feet(body,indices)
  rows.append({'phase':float(phase),'feet':{n:{'x':float(p.x),'y':float(p.z),'z':float(-p.y)} for n,p in feet.items()}})
 result[name]={'start':begin,'end':end,'samples':rows}
 print('ACTUAL_SOLES',name,count,begin,end,flush=True)
out.write_text(json.dumps({'review_only':True,'clips':result},indent=2))
