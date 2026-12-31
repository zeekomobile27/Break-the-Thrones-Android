"""Independent imported GLB actual geometry and continuity review. No live
scene, server/player data, route unlock or publication."""
import pathlib,sys,json,math
import bpy,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from rig_study_common import import_model,evaluated_feet,update,NAMES,ease,sample_pose
args=sys.argv[sys.argv.index('--')+1:];src=pathlib.Path(args[0]);files=list(map(pathlib.Path,args[1:-1]));out=pathlib.Path(args[-1]);assert files
s,rigs,horse,body,sole=import_model(src)
# These are actual weighted leg skin regions, not collision proxy boxes.
groups={n:[body.vertex_groups[n.replace('Hoof',seg)].index for seg in ['Upper','Lower','Cannon','Hoof']] for n in NAMES}
body.data.calc_loop_triangles();dominant=[]
for v in body.data.vertices:
 sums={n:sum(w.weight for w in v.groups if w.group in ids) for n,ids in groups.items()};n=max(sums,key=sums.get);dominant.append(n if sums[n]>.65 else None)
tris={n:[tuple(t.vertices) for t in body.data.loop_triangles if all(dominant[v]==n for v in t.vertices)] for n in NAMES}
def set_clip(clip,phase):
 for r in rigs:
  a=next(a for a in bpy.data.actions if a.name==clip+'_'+r.name)
  r.animation_data.use_nla=False;r.animation_data.action=a
 a=horse.animation_data.action;begin,end=map(float,a.frame_range);frame=begin+(end-begin)*phase
 s.frame_set(int(frame),subframe=frame-int(frame));update()
def all_meshes():
 deps=bpy.context.evaluated_depsgraph_get();d={}
 for o in s.objects:
  if o.type!='MESH':continue
  ev=o.evaluated_get(deps);m=ev.to_mesh()
  try:d[o.name]=np.array([tuple(ev.matrix_world@v.co) for v in m.vertices],dtype=np.float32)
  finally:ev.to_mesh_clear()
 return d
def geom_diff(a,b):
 assert a.keys()==b.keys();samples=0;err=0.
 for k in a:
  assert a[k].shape==b[k].shape;samples+=len(a[k]);err=max(err,float(np.max(np.linalg.norm(a[k]-b[k],axis=1))))
 return {'vertices':samples,'max_world_error':err}
def collision():
 ev=body.evaluated_get(bpy.context.evaluated_depsgraph_get());m=ev.to_mesh()
 try:
  v=[ev.matrix_world@q.co for q in m.vertices]
  bv={n:BVHTree.FromPolygons(v,tris[n],all_triangles=True) for n in NAMES};return [(n,o,len(bv[n].overlap(bv[o]))) for i,n in enumerate(NAMES) for o in NAMES[i+1:] if bv[n].overlap(bv[o])]
 finally:ev.to_mesh_clear()
result={}
for file in files:
 r=json.loads(file.read_text());mode=r['mode'];clip='MountedStart_Review' if mode=='start' else 'MountedStop_Review'
 phase=r['walk_phase'];T=r['duration'];D=r['distance'];order=r['order']
 if abs(phase-.890625)>1e-6:clip+=f'_P{round(phase*10000):04d}'
 clips=('MountedIdle','MountedWalk') if mode=='start' else ('MountedWalk','MountedIdle')
 endpoints=[]
 for i,c in enumerate(clips):
  set_clip(c,0 if c=='MountedIdle' else phase);expected=all_meshes()
  set_clip(clip,float(i));actual=all_meshes()
  q=geom_diff(expected,actual);endpoints.append(q);assert q['max_world_error']<.0001,(mode,i,q)
 roots=lambda t:Vector((0,-D*((t/T)**2 if mode=='start' else (2*t/T-(t/T)**2)),0))
 set_clip(clips[0],0 if clips[0]=='MountedIdle' else phase);a=evaluated_feet(body,sole)
 set_clip(clips[1],0 if clips[1]=='MountedIdle' else phase);b=evaluated_feet(body,sole)
 windows=[(0.,.29),(.19,.51),(.46,.78),(.71,1.)];schedule={n:windows[k] for k,n in enumerate(order)}
 errs=[];slips=[];min_sole=1.;collisions=[];last=None
 for i in range(round(T*60)+1):
  t=i/60;set_clip(clip,t/T);feet=evaluated_feet(body,sole);root=roots(t);row={}
  for n in NAMES:
   s0,s1=schedule[n];f=max(0,min(1,(t/T-s0)/(s1-s0)));q=ease(f)
   desired=a[n].lerp(b[n]+roots(T),q);desired.z+=.065*math.sin(math.pi*f)**2
   actual=feet[n]+root;errs.append((actual-desired).length);min_sole=min(min_sole,actual.z);swing=0<f<1
   row[n]=(actual,desired,swing)
   if last:
    p,q,sw=last[n]
    if not sw and not swing and (q-desired).length<1e-5:slips.append((p-actual).length*60)
  if i%3==0:
   for record in collision():collisions.append([i,*record])
  last=row
 result[clip]={'frames':round(T*60)+1,'endpoint_actual_vertex_proof':endpoints,'max_target_error':max(errs),'p90_target_error':float(np.percentile(errs,90)),'min_sole':min_sole,'p90_planted_slip':float(np.percentile(slips,90)),'median_planted_slip':float(np.median(slips)),'interleg_mesh_contacts':collisions}
 print(clip,result[clip],flush=True)
 assert not collisions and max(errs)<.03 and result[clip]['p90_planted_slip']<.09,'transition review failed; no live activation'
out.write_text(json.dumps({'review_only':True,**result},indent=2))
print('TRANSITION_IMPORTED_ACTUAL_GEOMETRY_PASS')
