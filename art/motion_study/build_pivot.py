"""Build review-only 90 degree virtual turns on the original idle rig."""
import pathlib,sys,json,math
import numpy as np,bpy
from mathutils import Vector,Matrix
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent))
from rig_study_common import import_model,evaluated_feet,target_chain,ease,update,NAMES
source,out=map(pathlib.Path,sys.argv[sys.argv.index('--')+1:][:2]);direction=int(sys.argv[-1]);assert direction in (-1,1)
out.mkdir(exist_ok=True,parents=True)
scene,rigs,rig,mesh,indices=import_model(source)
names=NAMES if direction>0 else ['Front_Hoof_R','Hind_Hoof_L','Front_Hoof_L','Hind_Hoof_R']
scene.frame_set(1);update()
base_basis={o.name:{b.name:b.matrix_basis.copy() for b in o.pose.bones} for o in rigs}
for o in scene.objects:
 if o.animation_data:o.animation_data_clear()
 if o.type=='ARMATURE':
  for b in o.pose.bones:b.matrix_basis=base_basis[o.name][b.name]
update()
base_feet=evaluated_feet(mesh,indices)
base={b.name:b.matrix.copy() for b in rig.pose.bones}
chains={n:[n.replace('Hoof',seg) for seg in ['Upper','Lower','Cannon','Hoof']] for n in names}
center=Vector((.000431806,-.210191667,0))
def rot(angle):return Matrix.Rotation(angle,3,'Z')
def around(v,a):return center+rot(a)@(v-center)
STAGE=.875;STAGES=4;DURATION=STAGE*STAGES;FPS=24
scene.render.fps=FPS;scene.frame_start=1;scene.frame_end=round(DURATION*FPS)+1
def frame_state(t):
 stage=min(STAGES-1,int(t/STAGE));frac=min(1,max(0,(t-stage*STAGE)/STAGE));a0=direction*stage*math.pi/2/STAGES;a1=direction*(stage+1)*math.pi/2/STAGES
 yaw=a0+(a1-a0)*ease(frac);feet={}
 for i,n in enumerate(names):
  start=.04+i*.23;end=start+.20;f=max(0,min(1,(frac-start)/(end-start)));f2=ease(f);a=a0+(a1-a0)*f2
  lift=.085*math.sin(math.pi*f)**2;world=around(base_feet[n],a);world.z+=lift
  feet[n]=(around(world,-yaw),a-yaw,f>0 and f<1,world)
 return yaw,feet
rows=[];bad=[];max_error=0.
for frame in range(scene.frame_start,scene.frame_end+1):
 t=min(DURATION,(frame-1)/FPS);scene.frame_set(frame)
 for n in base_basis[rig.name]:rig.pose.bones[n].matrix_basis=base_basis[rig.name][n]
 update();yaw,targets=frame_state(t)
 for n,(target,local_yaw,swing,world) in targets.items():
  offset=base[n].translation-base_feet[n];goal=target+rot(local_yaw)@offset;ok,err=target_chain(rig,chains[n],goal)
  if not ok:bad.append([frame,n,'unreachable',err]);continue
  max_error=max(max_error,err);mat=rot(local_yaw).to_4x4()@base[n];mat.translation=rig.pose.bones[n].head.copy();rig.pose.bones[n].matrix=mat;update()
 actual=evaluated_feet(mesh,indices);row={'t':t,'yaw':yaw,'feet':{}}
 for n,(target,local_yaw,swing,world) in targets.items():
  measured=around(actual[n],yaw);row['feet'][n]={'swing':swing,'world':list(measured),'target':list(world),'error':(measured-world).length}
 for n in {n for chain in chains.values() for n in chain}:
  b=rig.pose.bones[n];b.rotation_mode='QUATERNION';b.keyframe_insert('rotation_quaternion',frame=frame,group=n);b.keyframe_insert('location',frame=frame,group=n)
 rows.append(row)
rig.animation_data.action.name='MountedPivotLeft_Review' if direction>0 else 'MountedPivotRight_Review'
errors=[q['error'] for r in rows for q in r['feet'].values()];slips=[]
for a,b in zip(rows,rows[1:]):
 for n in names:
  x,y=a['feet'][n],b['feet'][n]
  if not x['swing'] and not y['swing'] and (Vector(x['target'])-Vector(y['target'])).length<1e-5:slips.append((Vector(x['world'])-Vector(y['world'])).length*FPS)
report={'review_only':True,'direction':direction,'final_yaw':rows[-1]['yaw'],'frames':len(rows),'source':source.name,'max_ankle_solve_error':max_error,'unreachable':bad,'sole_error_median':float(np.median(errors)),'sole_error_max':max(errors),'virtual_planted_slip_p90':float(np.percentile(slips,90)),'virtual_planted_slip_median':float(np.median(slips)),'base_feet':{n:list(p) for n,p in base_feet.items()},'samples':rows}
(out/'pivot-report.json').write_text(json.dumps(report,indent=2))
assert not bad and max(errors)<.002 and report['virtual_planted_slip_p90']<.02
scene.frame_set(1);bpy.ops.wm.save_as_mainfile(filepath=str(out/'pivot-review.blend'))
print('PIVOT_REVIEW_ONLY',json.dumps({k:v for k,v in report.items() if k!='samples'}),flush=True)
