"""Actual game avatar stop/start clip study, using the real source walk+
idle clips and fixed world-foot targets. Review-only, not a live movement
implementation. No game/authority data."""
import pathlib,sys,json,math,itertools
import bpy,numpy as np
from mathutils import Vector,Matrix
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from rig_study_common import import_model,evaluated_feet,target_chain,ease,update,sample_pose,blend_matrix,NAMES
args=sys.argv[sys.argv.index('--')+1:];source,out=map(pathlib.Path,args[:2]);mode=args[2];assert mode in ('start','stop')
out.mkdir(parents=True,exist_ok=True)
scene,rigs,horse,mesh,indices=import_model(source)
# Both source poses are sampled at exact source clip phases (no leading
# frame drift). The selected walk phase minimizes the measured neutral gap.
phase=float(args[3]) if len(args)>3 else .890625
assert 0.<=phase<1.
idle=sample_pose(scene,rigs,'MountedIdle',0.)
idle_feet=evaluated_feet(mesh,indices)
walk=sample_pose(scene,rigs,'MountedWalk',phase)
walk_feet=evaluated_feet(mesh,indices)
pose_a,pose_b=(idle,walk) if mode=='start' else (walk,idle)
feet_a,feet_b=(idle_feet,walk_feet) if mode=='start' else (walk_feet,idle_feet)
# Capture exact hoof local orientation and sole-space offset at endpoints.
def activate(pose):
 for r in rigs:
  for b in r.pose.bones:b.matrix_basis=pose[r.name][b.name]
 update()
for o in scene.objects:
 if o.animation_data:o.animation_data_clear()
activate(pose_a)
foot_a={n:horse.pose.bones[n].matrix.copy() for n in NAMES}
activate(pose_b)
foot_b={n:horse.pose.bones[n].matrix.copy() for n in NAMES}
chains={n:[n.replace('Hoof',k) for k in ['Upper','Lower','Cannon','Hoof']] for n in NAMES}
FPS=24;T=1.0;V=1.4933695;D=.5*V*T
# Native actor offset at virtual path speed. It is only measured here, not
# an encoded gameplay path or actual movement command.
def root(t):
 u=max(0,min(1,t/T))
 distance=D*u*u if mode=='start' else D*(2*u-u*u)
 return Vector((0,-distance,0))
root_end=root(T)
windows=[(0.,.29),(.19,.51),(.46,.78),(.71,1.)]
def schedule_for(order):
 return {n:windows[k] for k,n in enumerate(order)}
def desired(t,schedule,n):
 u=t/T;s0,s1=schedule[n];f=max(0,min(1,(u-s0)/(s1-s0)));q=ease(f)
 p=feet_a[n].lerp(feet_b[n]+root_end,q)
 p.z+=.065*(math.sin(math.pi*f)**2)
 return p,f
# Choose before touching animation state: score the virtual skeleton's
# reach, avoid forcing a raised initial/final hoof to hover outside a swing.
def blend_body(t):
 f=ease(t/T)
 for r in rigs:
  for b in r.pose.bones:b.matrix_basis=blend_matrix(pose_a[r.name][b.name],pose_b[r.name][b.name],f)
 update()
def score_schedule(order):
 schedule=schedule_for(order);penalty=0.;max_over=0.
 for n in NAMES:
  s0,s1=schedule[n]
  penalty+=max(0.,feet_a[n].z-.012)*s0*8.+max(0.,feet_b[n].z-.012)*(1-s1)*8.
 for t in np.linspace(0,T,13):
  blend_body(float(t));r=root(float(t))
  for n in NAMES:
   world,f=desired(float(t),schedule,n)
   local=world-r
   m=foot_a[n].to_quaternion().slerp(foot_b[n].to_quaternion(),ease(f))
   offseta=foot_a[n].to_quaternion().inverted()@(foot_a[n].translation-feet_a[n])
   offsetb=foot_b[n].to_quaternion().inverted()@(foot_b[n].translation-feet_b[n])
   target=local+m@(offseta.lerp(offsetb,ease(f)))
   p=[horse.pose.bones[x].head.copy() for x in chains[n]]
   total=sum((b-a).length for a,b in zip(p,p[1:]));extension=(target-p[0]).length-total
   max_over=max(max_over,extension)
   penalty+=max(0.,extension+.006)**2*1000.
   # Prefer a shorter virtual ankle excursion from the actual base pose.
   penalty+=(target-p[-1]).length_squared*.08
 return penalty,max_over
# Evaluate geometry poses once per time for all candidate schedules.
# Expensive solve is reserved for best candidates.
rank=[]
for order in itertools.permutations(NAMES):
 p,over=score_schedule(order);rank.append((p,over,order))
rank.sort()
print('TRANSITION_SCHEDULES',rank[:4],flush=True)
# Preserve actual measured endpoints. Use full skeleton keys; no default
# animation pose is inherited from the previous clip.
scene.render.fps=FPS;scene.frame_start=1;scene.frame_end=round(T*FPS)+1
def solve_frame(t,schedule):
 r=root(t)
 if t<1e-8 or t>T-1e-8:
  activate(pose_a if t<1e-8 else pose_b)
  actual=evaluated_feet(mesh,indices)
  exact=feet_a if t<1e-8 else feet_b
  return [],{n:{'world':list(actual[n]+r),'target':list(exact[n]+r),'swing':False,'error':(actual[n]-exact[n]).length} for n in NAMES}
 blend_body(t);bad=[];goals={};ankle={};orient={}
 for n in NAMES:
  world,f=desired(t,schedule,n);local=world-r
  qa=foot_a[n].to_quaternion();qb=foot_b[n].to_quaternion();q=qa.slerp(qb,ease(f))
  offseta=qa.inverted()@(foot_a[n].translation-feet_a[n]);offsetb=qb.inverted()@(foot_b[n].translation-feet_b[n])
  target=local+q@(offseta.lerp(offsetb,ease(f)))
  ok,err=target_chain(horse,chains[n],target)
  if not ok or err>.004:bad.append([n,err])
  if ok:
   mat=q.to_matrix().to_4x4();mat.translation=horse.pose.bones[n].head.copy();horse.pose.bones[n].matrix=mat;update()
  goals[n]=(world,0<f<1);ankle[n]=target;orient[n]=q
 actual=evaluated_feet(mesh,indices)
 # Use actual deformed sole positions, not the rigid hoof bone offset,
 # to correct skin-weighted geometry at bent knee and ankle poses.
 if not bad:
  for _ in range(3):
   if max((goals[n][0]-r-actual[n]).length for n in NAMES)<.0015:break
   for n in NAMES:
    residual=goals[n][0]-r-actual[n]
    if residual.length<.001:continue
    ankle[n]+=residual*.88
    ok,err=target_chain(horse,chains[n],ankle[n])
    if not ok or err>.004:bad.append([n,err]);continue
    mat=orient[n].to_matrix().to_4x4();mat.translation=horse.pose.bones[n].head.copy();horse.pose.bones[n].matrix=mat;update()
   actual=evaluated_feet(mesh,indices)
   if bad:break
 return bad,{n:{'world':list(actual[n]+r),'target':list(goals[n][0]),'swing':goals[n][1],'error':(actual[n]+r-goals[n][0]).length} for n in NAMES}
# Reject any schedule with actual reach failure before publishing a clip.
chosen=None
for _,_,order in rank[:8]:
 schedule=schedule_for(order);samples=[];fail=[]
 for frame in range(scene.frame_start,scene.frame_end+1):
  t=(frame-1)/FPS
  bad,feet=solve_frame(t,schedule);fail+=list((frame,n,err) for n,err in bad);samples.append({'t':t,'root':list(root(t)),'feet':feet})
 max_err=max(q['error'] for row in samples for q in row['feet'].values())
 print('SCHEDULE_TEST',order,'fail',len(fail),'max_actual_sole_error',max_err,flush=True)
 if not fail and max_err<.008:
  chosen=(order,schedule,samples);break
if chosen is None:
 (out/'failed-schedules.json').write_text(json.dumps(rank,indent=2));raise AssertionError('No verified transition candidate; do not export')
order,schedule,samples=chosen
# Record exact pose at each sample; all bones including rider. Animation
# tracks are linear between the actual sampled poses, not a hidden cubic.
for frame in range(scene.frame_start,scene.frame_end+1):
 t=(frame-1)/FPS;bad,feet=solve_frame(t,schedule);assert not bad
 for r in rigs:
  for b in r.pose.bones:
   b.rotation_mode='QUATERNION';b.keyframe_insert('rotation_quaternion',frame=frame,group=b.name);b.keyframe_insert('location',frame=frame,group=b.name);b.keyframe_insert('scale',frame=frame,group=b.name)
clip=('MountedStart_Review' if mode=='start' else 'MountedStop_Review')+(f'_P{round(phase*10000):04d}' if len(args)>3 else '')
for r in rigs:
 action=r.animation_data.action;action.name=clip
 for c in action.fcurves:
  for k in c.keyframe_points:k.interpolation='LINEAR'
errors=[q['error'] for row in samples for q in row['feet'].values()];slips=[]
for a,b in zip(samples,samples[1:]):
 for n in NAMES:
  x,y=a['feet'][n],b['feet'][n]
  if not x['swing'] and not y['swing'] and (Vector(x['target'])-Vector(y['target'])).length<1e-5:slips.append((Vector(x['world'])-Vector(y['world'])).length*FPS)
report={'review_only':True,'mode':mode,'walk_phase':phase,'duration':T,'distance':D,'frames':len(samples),'order':order,'max_sole_error':max(errors),'p90_planted_slip':float(np.percentile(slips,90)),'min_sole':min(q['world'][2] for row in samples for q in row['feet'].values()),'samples':samples}
(out/'transition-report.json').write_text(json.dumps(report,indent=2))
scene.frame_set(scene.frame_start);bpy.ops.wm.save_as_mainfile(filepath=str(out/'transition-review.blend'))
print('TRANSITION_REVIEW_ONLY',json.dumps({k:v for k,v in report.items() if k!='samples'}),flush=True)
