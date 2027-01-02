extends Node3D
## Local, non-authoritative hero performance actor. Exact existing four
## imported hero meshes, material/texture resources and skin bindings.
## Additional in-place motion clips are generated once per actor from the
## imported idle/walk (cloth and hair preserved) plus anatomical joint IK.
## No ownership, collision damage, targeting, networking or purchases.
const ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const FIRE=preload("res://scripts/strategy/hero_trial_flame_blade.gd")
const LIGHTNING=preload("res://scripts/strategy/cosmetic_lightning.gd")
const SPORTS={"walk":1.25,"run":2.40,"duck":.72}
const CLIP_LENGTH={"idle":3.0416667,"walk":.94,"run":.64,"duck":1.24,"strike":1.12}
# AnimationLibrary contains only immutable baked relative track paths and
# keyframes. Every actor keeps its own AnimationPlayer/time/pose. Reuse
# clips for the same exact imported hero across repeated local rehearsals.
static var _trial_clip_cache:Dictionary={}

var slot:=-1
var model:Node3D
var facing:Node3D
var skeleton:Skeleton3D
var animation_player:AnimationPlayer
var weapon:Node3D
var blade_start:Node3D
var blade_tip:Node3D
var active_motion:=""
var configured:=false
var _yard_strike:=false
var bone:Dictionary={}
var neutral:Array[Transform3D]=[]
var feet:Array[Vector3]=[]
var feet_basis:Array[Quaternion]=[]
var sword_side:="R"
var sword_axis_local:=Vector3.UP
var forward:=Vector3.BACK
var rig_scale:=1.0
var hip_y:=0.0
var _model_height:=1.75
var ground_sampler:Callable
var _ground_adjust:Array[float]=[0.0,0.0]
var authored_blade_mesh:MeshInstance3D
var authored_blade_surface:=-1
var authored_blade_vertex:=-1

func configure(which:int,practice_only:bool=false,yard_only:bool=false)->bool:
	if configured or not is_inside_tree() or which<0 or which>=4:return false
	slot=which
	_yard_strike=yard_only and slot<2
	var res:=load(ASSETS.hero_path(slot)) as PackedScene
	if res==null:return false
	model=res.instantiate() as Node3D
	if model==null:return false
	facing=Node3D.new()
	facing.name="ApprovedHeroFacing"
	add_child(facing)
	facing.rotation.y=ASSETS.hero_yaw_for(ASSETS.hero_path(slot))
	facing.add_child(model)
	forward=ASSETS.hero_authored_front(ASSETS.hero_path(slot))
	var rigs:=model.find_children("*","Skeleton3D",true,false)
	var players:=model.find_children("*","AnimationPlayer",true,false)
	if rigs.size()!=1 or players.is_empty():return false
	skeleton=rigs[0]
	animation_player=players[0]
	if not animation_player.has_animation("HeroIdle") or not animation_player.has_animation("HeroWalk"):return false
	for i in skeleton.get_bone_count():bone[skeleton.get_bone_name(i)]=i
	for k in ["root","pelvis","spine","chest","head","upperarm.L","upperarm.R","forearm.L","forearm.R","wrist.L","wrist.R","thigh.L","thigh.R","shin.L","shin.R","foot.L","foot.R"]:
		if not bone.has(k):return false
	animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
	animation_player.play("HeroIdle")
	animation_player.advance(0.0)
	skeleton.force_update_all_bone_transforms()
	rig_scale=skeleton.global_transform.basis.x.length()
	if rig_scale<.001:return false
	# Imported body height (actual sampled skin bounds: 1.70–1.80 m).
	_model_height=[1.80,1.70,1.70,1.72][slot]
	for i in skeleton.get_bone_count():neutral.append(skeleton.get_bone_pose(i))
	hip_y=_pos("pelvis").y
	for side in ["L","R"]:
		var i:int=bone["foot."+side]
		feet.append(skeleton.get_bone_global_pose(i).origin)
		feet_basis.append(skeleton.get_bone_global_pose(i).basis.orthonormalized().get_rotation_quaternion())
	sword_side="R" if slot in [0,1] else "L"
	if slot==0:
		_curl_first_grip()
		_add_magic_blade()
	else:
		if not _measure_existing_blade():return false
		if slot==2:_attach_lightning()
	var cache_key:="%s:%s:%s"%[ASSETS.hero_path(slot),str(practice_only),str(_yard_strike)]
	var lib:AnimationLibrary=_trial_clip_cache.get(cache_key)
	if lib==null:
		lib=AnimationLibrary.new()
		# Gate-clear run-only practices never play walk or duck. Keep the
		# complete five clips for the isolated articulation/geometry review.
		var states:Array=["idle","run","strike"] if practice_only else ["idle","walk","run","duck","strike"]
		for state in states:lib.add_animation(state,_bake(state))
		_trial_clip_cache[cache_key]=lib
	animation_player.stop()
	animation_player.add_animation_library("trial",lib)
	animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_IDLE
	configured=true
	set_process(false)
	set_motion("idle")
	return true

func _pos(k:String)->Vector3:
	return skeleton.get_bone_global_pose(bone[k]).origin

func _rot(k:String)->Quaternion:
	return skeleton.get_bone_global_pose(bone[k]).basis.orthonormalized().get_rotation_quaternion()

func _set_global_rotation(k:String,q:Quaternion)->void:
	var i:int=bone[k]
	var parent:=skeleton.get_bone_parent(i)
	var parent_q:=Quaternion.IDENTITY if parent<0 else skeleton.get_bone_global_pose(parent).basis.orthonormalized().get_rotation_quaternion()
	skeleton.set_bone_pose_rotation(i,(parent_q.inverse()*q).normalized())

func _global_add(k:String,axis:Vector3,angle:float)->void:
	_set_global_rotation(k,Quaternion(axis.normalized(),angle)*_rot(k))

func _shift_global(k:String,delta:Vector3)->void:
	var i:int=bone[k]
	var parent:=skeleton.get_bone_parent(i)
	var local_delta:=delta if parent<0 else skeleton.get_bone_global_pose(parent).basis.inverse()*delta
	skeleton.set_bone_pose_position(i,skeleton.get_bone_pose_position(i)+local_delta)

func _aim_joint(k:String,child:String,want:Vector3)->void:
	var current:=_pos(child)-_pos(k)
	var desired:=want-_pos(k)
	if current.length_squared()<.00000001 or desired.length_squared()<.00000001:return
	_set_global_rotation(k,Quaternion(current.normalized(),desired.normalized())*_rot(k))

func _two_segment(upper:String,lower:String,end:String,target:Vector3,pole:Vector3)->void:
	var p0:=_pos(upper)
	var a:=p0.distance_to(_pos(lower))
	var b:=_pos(lower).distance_to(_pos(end))
	var v:=target-p0
	if a<.0001 or b<.0001 or v.length_squared()<.00000001:return
	var axis:=v.normalized()
	var dist:=clampf(v.length(),absf(a-b)+.0005,(a+b)*.996)
	var along:=(a*a-b*b+dist*dist)/(2.0*dist)
	var knee_y:=sqrt(maxf(0.0,a*a-along*along))
	var bend:=pole-axis*pole.dot(axis)
	if bend.length_squared()<.000001:bend=Vector3.RIGHT-axis*axis.x
	if bend.length_squared()<.000001:bend=Vector3.UP-axis*axis.y
	bend=bend.normalized()
	var joint:=p0+axis*along+bend*knee_y
	_aim_joint(upper,lower,joint)
	_aim_joint(lower,end,p0+axis*dist)

func _sample(base:String,t:float)->void:
	for i in neutral.size():skeleton.set_bone_pose(i,neutral[i])
	animation_player.play(base)
	animation_player.seek(clampf(t,0.0,animation_player.get_animation(base).length-.00001),true)
	animation_player.advance(0.0)

func _gait(state:String,phase:float)->void:
	if state=="run":
		_run_gait(phase)
		return
	var ducking:=state=="duck"
	var stride:=.571392 if ducking else .705
	var lift:=.067 if ducking else .075
	var stance:=.64 if ducking else .60
	var baseline_y:=.27 if ducking else .085
	if ducking and slot==0:baseline_y=.24
	var bounce:float=.012*cos(phase*TAU*2.0)
	var pelvis:=_pos("pelvis")
	var lateral:=Vector3.UP.cross(forward).normalized()
	_shift_global("pelvis",Vector3(0,hip_y-(baseline_y+bounce)/rig_scale-pelvis.y,0))
	_global_add("spine",lateral,deg_to_rad(33.0 if ducking else 3.5))
	_global_add("chest",lateral,deg_to_rad(12.0 if ducking else 1.5))
	if ducking:
		_global_add("head",lateral,deg_to_rad(-15.0))
	else:
		_global_add("chest",Vector3.UP,sin(phase*TAU)*deg_to_rad(3.0))
	for j in 2:
		var side:String=["L","R"][j]
		var u:=fposmod(phase+float(j)*.5,1.0)
		var z:=0.0
		var y:=0.0
		var pitch:=0.0
		if u<stance:
			z=lerpf(stride*.5,-stride*.5,u/stance)
		else:
			var swing:=(u-stance)/(1.0-stance)
			z=lerpf(-stride*.5,stride*.5,smoothstep(0.0,1.0,swing))
			y=lift*pow(sin(swing*PI),1.25)
			pitch=sin(swing*TAU)*deg_to_rad(10.0)
		# The wolf source boot vertices have small residual pelvis weights.
		# Calibrate the actual rendered sole, not the nominal ankle origin.
		var sole:float=(.046 if ducking else .015) if slot==2 else 0.0
		var target:Vector3=feet[j]+(forward*z+Vector3.UP*(y+sole))/rig_scale
		_two_segment("thigh."+side,"shin."+side,"foot."+side,target,forward)
		_set_global_rotation("foot."+side,Quaternion(lateral,pitch)*feet_basis[j])
	var weapon_upper:="upperarm."+sword_side
	var weapon_lower:="forearm."+sword_side
	var weapon_wrist:="wrist."+sword_side
	var sign_:float=signf(_pos(weapon_upper).x)
	var away:=Vector3(sign_,0,0)
	var s:=_pos(weapon_upper)
	if ducking:
		var t:Vector3=s+(away*.13+forward*.25-Vector3.UP*.21)/rig_scale
		_two_segment(weapon_upper,weapon_lower,weapon_wrist,t,away+Vector3.DOWN*.55)
		_aim_blade((forward*.98+Vector3.UP*.13).normalized(),1.0)
	else:
		# The holding hand remains driven by the original authored animation.
		# A light forward blade correction prevents ground dragging.
		_aim_blade((forward*.90+Vector3.UP*.16+away*.16).normalized(),.42)
	if ducking and slot==3:
		# Keep the shield tucked in front; never swing it through the wall.
		var other:="R" if sword_side=="L" else "L"
		var upper:="upperarm."+other
		var sh:=_pos(upper)
		var out:=Vector3(signf(sh.x),0,0)
		_two_segment(upper,"forearm."+other,"wrist."+other,sh+(out*.09+forward*.18-Vector3.UP*.19)/rig_scale,out)
	if slot==0:_curl_first_grip()

# In-place running is synchronized with the route speed. The planted foot
# travels backwards by exactly speed * stride-period during stance; the
# other foot folds under the body, then extends forward before touchdown.
# This keeps the original skinned hero, cloth, hair and sword bindings.
func _run_gait(phase:float)->void:
	var lateral:=Vector3.UP.cross(forward).normalized()
	var angle:=TAU*phase
	var stance:=.43
	var stride:=float(SPORTS["run"])*float(CLIP_LENGTH["run"])*stance
	var center:=(feet[0].dot(forward)+feet[1].dot(forward))*.5
	# Animate realistic forward heel recovery and follow-through rather than
	# lifting the legs together in a constant, deep crouch.
	var targets:Array[Vector3]=[]
	var pitches:Array[float]=[]
	var soles:=.019 if slot==2 else 0.0
	for j in 2:
		var u:=fposmod(phase+float(j)*.5,1.0)
		var z:=0.0
		var y:=0.0
		var pitch:=0.0
		if u<stance:
			var v:=u/stance
			# Slow, small heel/forefoot roll; ankle lift compensates for
			# pitch so the rendered boot does not dig into the terrain.
			z=lerpf(stride*.50,-stride*.50,v)
			pitch=deg_to_rad(-5.0*(1.0-smoothstep(0.0,.20,v))+8.0*smoothstep(.74,1.0,v))
			y=.012*(1.0-smoothstep(0.0,.20,v))+.018*smoothstep(.74,1.0,v)
		else:
			var v:=(u-stance)/(1.0-stance)
			# Peak recovery occurs earlier than peak forward reach.
			z=lerpf(-stride*.50,stride*.50,smoothstep(.10,.93,v))
			y=.018*(1.0-v)+.012*v+.32*pow(sin(PI*pow(v,.78)),1.40)
			pitch=deg_to_rad(lerpf(8.0,-5.0,v)+28.0*sin(PI*v)*(1.0-v)-12.0*sin(PI*v)*v)
		var foot:=feet[j]+forward*(center-feet[j].dot(forward))
		targets.append(foot+(forward*z+Vector3.UP*(y+soles))/rig_scale)
		pitches.append(pitch)
	# Use the true two-bone length per imported character. Keep the pelvis
	# substantially taller than the old always-crouched cycle, but limit
	# reach at touchdown so the leading leg doesn't pull off the ground.
	var pelvis:=_pos("pelvis")
	var body_y:=hip_y-(.055+.030*cos((phase-.14)*TAU*2.0))/rig_scale
	var sway:=lateral*(.012*cos(angle))/rig_scale
	_shift_global("pelvis",Vector3(0,body_y-pelvis.y,0)+sway+forward*.012/rig_scale)
	_global_add("pelvis",Vector3.UP,cos(angle)*deg_to_rad(5.0))
	_global_add("pelvis",forward,sin(angle)*deg_to_rad(2.5))
	# Clamp vertical reach using the actual approved model's leg lengths.
	# Retain a small margin for keyframe interpolated poses between samples.
	var safe_drop:=0.0
	for j in 2:
		var side:String=["L","R"][j]
		var h:=_pos("thigh."+side)
		var k:=_pos("shin."+side)
		var ankle:=_pos("foot."+side)
		var length:float=(h.distance_to(k)+k.distance_to(ankle))*.988
		var offset:Vector3=targets[j]-h
		var horizontal:float=Vector2(offset.x,offset.z).length()
		var max_vertical:=sqrt(maxf(.000001,length*length-horizontal*horizontal))
		safe_drop=maxf(safe_drop,h.y-targets[j].y-max_vertical)
	if safe_drop>0.0:_shift_global("pelvis",Vector3.DOWN*safe_drop)
	# A springy torso with shoulder rotation countering the pelvis, modest
	# lean changes at impact/push-off and a head that looks toward the path.
	_global_add("spine",lateral,deg_to_rad(19.0+2.0*cos((phase-.20)*TAU*2.0)))
	_global_add("chest",lateral,deg_to_rad(5.0))
	_global_add("chest",Vector3.UP,-cos(angle)*deg_to_rad(10.0))
	_global_add("chest",forward,-sin(angle)*deg_to_rad(3.0))
	_global_add("head",lateral,deg_to_rad(-9.0))
	for j in 2:
		var side:String=["L","R"][j]
		_two_segment("thigh."+side,"shin."+side,"foot."+side,targets[j],forward+lateral*.05*([-1,1][j]))
		_set_global_rotation("foot."+side,Quaternion(lateral,pitches[j])*feet_basis[j])
	var weapon_upper:="upperarm."+sword_side
	var weapon_lower:="forearm."+sword_side
	var weapon_wrist:="wrist."+sword_side
	var s:=_pos(weapon_upper)
	var away:=Vector3(signf(s.x),0,0)
	# Opposing arm/leg phase: the leading left foot means right arm
	# forward. Both hands no longer point forward for the full cycle.
	var swing:=cos(angle)*(1.0 if sword_side=="R" else -1.0)
	# The elbow leads the arm swing. The point trails down on the forward
	# stroke and rolls up on recovery. Keeping extension on recovery also
	# leaves clearance when the hand leads through a narrow arch.
	var hand_target:=s+(away*(.07 if slot==2 else .105)+forward*(.075+.115*swing)-Vector3.UP*(.27-.055*swing))/rig_scale
	_two_segment(weapon_upper,weapon_lower,weapon_wrist,hand_target,away+Vector3.DOWN*.55-forward*.30)
	var recovery:=.5-.5*swing
	var blade_forward:=lerpf(.48,.69 if slot==2 else .73,recovery)
	var blade_drop:=lerpf(.87,.65,recovery)
	_guide_blade((forward*blade_forward-Vector3.UP*blade_drop+away*lerpf(.07,.14,recovery)).normalized())
	var other:="R" if sword_side=="L" else "L"
	var sh:=_pos("upperarm."+other)
	var outward:=Vector3(signf(sh.x),0,0)
	var c:=-swing
	var shield:=slot==3
	var pump:float=.085 if shield else .19
	var target:Vector3=sh+(outward*(.12 if shield else .075)+forward*((.11 if shield else .015)+pump*c)-Vector3.UP*(.26+.025*c))/rig_scale
	_two_segment("upperarm."+other,"forearm."+other,"wrist."+other,target,outward+Vector3.DOWN*.65-forward*.40)
	if slot==0:_curl_first_grip()

# Monotone Hermite interpolation preserves the intended extremes of a
# sweep while carrying velocity through intermediate keys. Smoothstep per
# segment caused the weapon to briefly stop between every authored pose.
func _stroke_curve(times:Array[float],values:Array[float],i:int,t:float)->float:
	var h:=times[i+1]-times[i]
	var u:=clampf((t-times[i])/h,0.0,1.0)
	var slope:=(values[i+1]-values[i])/h
	var v0:=0.0
	var v1:=0.0
	if i>0:
		var previous:=(values[i]-values[i-1])/(times[i]-times[i-1])
		if previous*slope>0.0:v0=2.0*previous*slope/(previous+slope)
	if i<values.size()-2:
		var following:=(values[i+2]-values[i+1])/(times[i+2]-times[i+1])
		if following*slope>0.0:v1=2.0*following*slope/(following+slope)
	var u2:=u*u
	var u3:=u2*u
	return (2.0*u3-3.0*u2+1.0)*values[i]+(u3-2.0*u2+u)*h*v0+(-2.0*u3+3.0*u2)*values[i+1]+(u3-u2)*h*v1

# Offset from shoulder (outward, up, forward) and blade directions for each
# character. The flame wielder cuts up, the crowned fighter cuts down, the
# wolf drives a short diagonal through the target, and the knight sweeps
# across from behind the shield. The two awning lanes use a lower guard.
const STRIKE_TIMES:Array[float]=[0.0,.19,.29,.40,.50,.65,.83,1.0]
const STRIKE_REACH:Array[float]=[.15,.045,.17,.34,.35,.24,.16,.15]
const STRIKE_HAND_HEIGHTS=[
	[-.27,-.39,-.35,-.24,-.13,-.16,-.26,-.27],
	[-.27,.08,.10,-.07,-.26,-.34,-.28,-.27],
	[-.28,-.28,-.23,-.17,-.22,-.29,-.28,-.28],
	[-.25,-.18,-.15,-.16,-.20,-.24,-.27,-.25],
]
const STRIKE_BLADE_HEIGHTS=[
	[.06,-.49,-.67,-.08,.65,.35,.12,.06],
	[.10,.61,.69,.22,-.56,-.34,.04,.10],
	[.03,.36,.44,.10,-.42,-.24,.05,.03],
	[.09,.13,.17,.16,-.05,-.15,.03,.09],
]
const STRIKE_BLADE_SIDE=[
	[.13,.29,.27,.16,.06,.07,.13,.13],
	[.13,.21,.18,.09,-.10,-.13,.08,.13],
	[.10,.13,.10,.055,.04,.065,.085,.10],
	[.13,.37,.36,.16,-.30,-.37,.06,.13],
]
const AWNING_HAND:Array[float]=[-.30,-.35,-.34,-.27,-.23,-.29,-.31,-.30]
const AWNING_BLADE:Array[float]=[.04,-.24,-.44,-.10,.27,.21,.07,.04]
const AWNING_CUT:Array[float]=[.01,.22,.18,.03,-.24,-.26,.06,.01]

func _strike(phase:float)->void:
	var segment:=0
	while segment<STRIKE_TIMES.size()-2 and phase>STRIKE_TIMES[segment+1]:segment+=1
	var load_weight:=smoothstep(0.0,.21,phase)*(1.0-smoothstep(.23,.40,phase))
	var drive:=smoothstep(.23,.42,phase)*(1.0-smoothstep(.53,.79,phase))
	var follow:=smoothstep(.39,.57,phase)*(1.0-smoothstep(.65,.89,phase))
	var lateral:=Vector3.UP.cross(forward).normalized()
	var upper:="upperarm."+sword_side
	var lower:="forearm."+sword_side
	var wrist:="wrist."+sword_side
	var side_sign:=signf(_pos(upper).x)
	var away:=Vector3(side_sign,0,0)
	var hip_turn:=side_sign*deg_to_rad(-10.0*load_weight+14.0*drive+5.0*follow)
	var chest_turn:=side_sign*deg_to_rad(15.0*load_weight-20.0*drive-8.0*follow)
	var stance_drop:=.19 if _yard_strike and slot==0 else (.115 if _yard_strike else .065)
	# Shift from the rear leg over the lead leg before the blade accelerates.
	# Both ankles stay on their support points throughout the strike.
	_shift_global("pelvis",(forward*(-.075*load_weight+.105*drive+.028*follow)+away*(.036*load_weight-.029*drive)-Vector3.UP*(stance_drop+.085*load_weight+.05*follow))/rig_scale)
	_global_add("pelvis",lateral,deg_to_rad(5.0*load_weight+7.0*drive))
	_global_add("pelvis",Vector3.UP,hip_turn)
	_global_add("spine",lateral,deg_to_rad(7.0+(20.0 if slot==2 else 17.0)*load_weight+9.0*follow-9.0*drive))
	_global_add("spine",Vector3.UP,chest_turn*.40)
	_global_add("chest",lateral,deg_to_rad(8.0*load_weight-8.0*drive+10.0*follow))
	_global_add("chest",Vector3.UP,chest_turn*.60)
	_global_add("chest",forward,side_sign*deg_to_rad(7.0*load_weight-8.0*drive+5.0*follow))
	_global_add("head",lateral,deg_to_rad(-4.0-8.0*load_weight-7.0*follow+4.0*drive))
	_global_add("head",Vector3.UP,-(hip_turn+chest_turn)*.58)
	for j in 2:
		var side:String="L" if j==0 else "R"
		var lead:=side!=sword_side
		var stagger:=.115 if lead else -.145
		var sole:=.019 if slot==2 else .0
		var foot_target:=feet[j]+(forward*stagger+Vector3.UP*sole)/rig_scale
		_two_segment("thigh."+side,"shin."+side,"foot."+side,foot_target,forward)
		var pivot:=Quaternion(Vector3.UP,side_sign*deg_to_rad((2.0 if lead else 10.0)*drive))
		_set_global_rotation("foot."+side,pivot*feet_basis[j])

	var hand_keys:Array[float]=Array(STRIKE_HAND_HEIGHTS[slot],TYPE_FLOAT,&"",null)
	var blade_keys:Array[float]=Array(STRIKE_BLADE_HEIGHTS[slot],TYPE_FLOAT,&"",null)
	var side_keys:Array[float]=Array(STRIKE_BLADE_SIDE[slot],TYPE_FLOAT,&"",null)
	if _yard_strike:
		hand_keys=AWNING_HAND
		blade_keys=AWNING_CUT if slot==1 else AWNING_BLADE
	var hand_y:=_stroke_curve(STRIKE_TIMES,hand_keys,segment,phase)
	var hand_z:=_stroke_curve(STRIKE_TIMES,STRIKE_REACH,segment,phase)
	if slot==2:hand_z-=.04*drive
	var arm_width:float=[.15,.12,.065,.12][slot]
	if _yard_strike:arm_width=minf(arm_width,.09)
	var reach_x:=arm_width+(.045 if slot==2 else .07)*load_weight-.05*drive
	var shoulder:=_pos(upper)
	var target:=shoulder+(away*reach_x+Vector3.UP*hand_y+forward*hand_z)/rig_scale
	_two_segment(upper,lower,wrist,target,away+Vector3.DOWN*.48-forward*.38*load_weight)
	var blade_y:=_stroke_curve(STRIKE_TIMES,blade_keys,segment,phase)
	var blade_side:=_stroke_curve(STRIKE_TIMES,side_keys,segment,phase)
	_guide_blade((forward*(1.0-.60*absf(blade_y)) + Vector3.UP*blade_y + away*blade_side).normalized())

	var other:="R" if sword_side=="L" else "L"
	var off_upper:="upperarm."+other
	var sh:=_pos(off_upper)
	var outward:=Vector3(signf(sh.x),0,0)
	var brace:=.17 if slot==3 else .07
	var shield_width:=.08+.035*load_weight if slot==3 else .11+.05*load_weight
	var off_target:=sh+(outward*shield_width+forward*(brace+.10*load_weight-.10*drive)-Vector3.UP*(.29-.04*drive))/rig_scale
	_two_segment(off_upper,"forearm."+other,"wrist."+other,off_target,outward+Vector3.DOWN*.30)
	if slot==0:_curl_first_grip()

# Allow the current cut to finish before starting the return march.
func finish_strike_when_grounded()->bool:
	if active_motion!="strike":return true
	var phase:float=fposmod(animation_player.current_animation_position/maxf(animation_player.current_animation_length,.001),1.0)
	if phase>.19 and phase<.76:return false
	set_motion("idle",0.0)
	return true

func _guide_blade(target:Vector3)->void:
	var wrist:="wrist."+sword_side
	var forearm:="forearm."+sword_side
	var axis:=(_pos(wrist)-_pos(forearm)).normalized()
	var blade:=_rot(wrist)*sword_axis_local
	# The projected cross product stays continuous at 180 degrees and
	# naturally fades the correction if blade and forearm nearly align.
	var twist:=deg_to_rad(52.0)*axis.dot(blade.cross(target))
	_global_add(forearm,axis,twist)
	# The sword stays on the existing wrist binding. Upper/lower arm
	# positions are solved first, and forearm rotation supplies axial roll.
	_aim_blade(target,1.0)

func _aim_blade(target:Vector3,weight:float)->void:
	var wrist:="wrist."+sword_side
	var q:=_rot(wrist)
	var axis:Vector3=q*sword_axis_local
	if axis.length_squared()<.01:return
	var delta:=Quaternion(axis.normalized(),target.normalized())
	_set_global_rotation(wrist,Quaternion.IDENTITY.slerp(delta,weight)*q)

func _curl_first_grip()->void:
	# Preserve wrist and natural finger lengths; only flex the four fingers
	# and thumb into a supported closed visual grasp.
	for finger in range(2,6):
		for joint in range(1,4):
			var k:="finger%d-%d.R"%[finger,joint]
			if not bone.has(k):continue
			var i:int=bone[k]
			var angle:float=[-.45,-.74,-.45][joint-1]
			skeleton.set_bone_pose_rotation(i,(skeleton.get_bone_pose_rotation(i)*Quaternion(Vector3.RIGHT,angle)).normalized())
	for joint in range(1,4):
		var k:="finger1-%d.R"%joint
		if bone.has(k):
			var i:int=bone[k]
			skeleton.set_bone_pose_rotation(i,(skeleton.get_bone_pose_rotation(i)*Quaternion(Vector3.RIGHT,-.18)).normalized())

func _add_magic_blade()->void:
	var wrist_pose:=skeleton.get_bone_global_pose(bone["wrist.R"])
	var a:=_pos("finger2-1.R")
	var b:=_pos("finger5-1.R")
	var middle:=(a+b)*.5
	var y:=(a-b).normalized()
	var palm:=(middle-wrist_pose.origin).normalized()
	var n:=y.cross(palm).normalized()
	var tip_ref:=_pos("finger3-3.R")
	if n.dot(tip_ref-middle)<0.0:n=-n
	var z:=y.cross(n).normalized()
	var x:=y.cross(z).normalized()
	# Grip center lies just beneath the curled fingers, anchored to the
	# original wrist bone (not a screen-space or independent object).
	var center:=middle-palm*.009/rig_scale+n*.011/rig_scale
	var hand_frame:=Transform3D(Basis(x,y,z),center)
	var attachment:=BoneAttachment3D.new()
	attachment.name="RoadCompanionRightHandAttachment"
	skeleton.add_child(attachment)
	attachment.bone_name="wrist.R"
	weapon=FIRE.new()
	attachment.add_child(weapon)
	var local:=wrist_pose.affine_inverse()*hand_frame
	local.basis=local.basis.scaled(Vector3.ONE/rig_scale)
	weapon.transform=local
	sword_axis_local=(wrist_pose.basis.inverse()*y).normalized()
	blade_start=weapon.guard
	blade_tip=weapon.tip

func _measure_existing_blade()->bool:
	var wrist:="wrist."+sword_side
	var q:=_rot(wrist)
	if slot==2:
		blade_start=model.find_child("SwordFXStart",true,false) as Node3D
		blade_tip=model.find_child("SwordFXEnd",true,false) as Node3D
		if blade_start==null or blade_tip==null:return false
		var a:=skeleton.to_local(blade_start.global_position)
		var b:=skeleton.to_local(blade_tip.global_position)
		sword_axis_local=q.inverse()*(b-a).normalized()
		return true
	var needle:="owner-reference ornamental sword" if slot==1 else "straight sword"
	var mesh:MeshInstance3D
	for m in model.find_children("*","MeshInstance3D",true,false):
		if str(m.name).to_lower().contains(needle):mesh=m;break
	if mesh==null or mesh.mesh==null or mesh.skin==null:return false
	var wrist_origin:=_pos(wrist)
	var best:=wrist_origin
	var best_dist:=0.0
	var poses:Array[Transform3D]=[]
	for i in mesh.skin.get_bind_count():
		var j:=mesh.skin.get_bind_bone(i)
		if j<0:j=skeleton.find_bone(mesh.skin.get_bind_name(i))
		if j<0:return false
		poses.append(skeleton.get_bone_global_pose(j)*mesh.skin.get_bind_pose(i))
	var transform_:Transform3D=skeleton.global_transform.affine_inverse()*mesh.global_transform
	for s in mesh.mesh.get_surface_count():
		var arrays:=mesh.mesh.surface_get_arrays(s)
		var vs:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
		var inds:PackedInt32Array=arrays[Mesh.ARRAY_BONES]
		var ws:PackedFloat32Array=arrays[Mesh.ARRAY_WEIGHTS]
		var k:int=inds.size()/maxi(vs.size(),1)
		for vi in range(0,vs.size(),3):
			var p:=Vector3.ZERO
			for j in k:
				var w:=ws[vi*k+j]
				if w>.000001:p+=(poses[inds[vi*k+j]]*vs[vi])*w
			p=transform_*p
			var d:=p.distance_squared_to(wrist_origin)
			if d>best_dist:
				best=p;best_dist=d
				authored_blade_mesh=mesh
				authored_blade_surface=s
				authored_blade_vertex=vi
	if best_dist<.01:return false
	sword_axis_local=q.inverse()*(best-wrist_origin).normalized()
	# A measurement marker follows the same authored rigid sword-hand bone.
	# It is used only by validation/animation alignment, not hit logic.
	var attachment:=BoneAttachment3D.new()
	attachment.name="TrialAuthoredSwordMeasurement"
	skeleton.add_child(attachment);attachment.bone_name=wrist
	blade_tip=Marker3D.new();blade_tip.name="TrialAuthoredSwordTip"
	attachment.add_child(blade_tip);blade_tip.position=skeleton.get_bone_global_pose(bone[wrist]).affine_inverse()*best
	blade_start=Marker3D.new();blade_start.name="TrialAuthoredSwordGrip"
	attachment.add_child(blade_start);blade_start.position=Vector3.ZERO
	return true

func _attach_lightning()->void:
	var fx=LIGHTNING.new()
	fx.name="TrialWolfSwordElectricity"
	fx.blade_sheath=true
	fx.amplitude=.05
	fx.width=.004
	add_child(fx)
	fx.starts.append(blade_start)
	fx.ends.append(blade_tip)

func _bake(state:String)->Animation:
	var seconds:float=CLIP_LENGTH[state]
	var frames:=maxi(12,int(ceil(seconds*(48.0 if state in ["run","strike"] else 24.0))))
	var anim:=Animation.new()
	anim.length=seconds
	anim.loop_mode=Animation.LOOP_LINEAR
	var root_node:=animation_player.get_node(animation_player.root_node)
	var sk_path:=str(root_node.get_path_to(skeleton))
	var rotations:Array[int]=[]
	var positions:Array[int]=[]
	var pos_bones:Array[int]=[bone["root"],bone["pelvis"]]
	for i in skeleton.get_bone_count():
		var path:=NodePath(sk_path+":"+skeleton.get_bone_name(i))
		var track:=anim.add_track(Animation.TYPE_ROTATION_3D)
		anim.track_set_path(track,path)
		rotations.append(track)
		if i in pos_bones:
			track=anim.add_track(Animation.TYPE_POSITION_3D)
			anim.track_set_path(track,path)
			positions.append(track)
	var base:="HeroIdle" if state in ["idle","strike"] else "HeroWalk"
	var source_length:=animation_player.get_animation(base).length
	for sample in frames+1:
		var phase:=float(sample)/float(frames)
		var cyclic:=0.0 if sample==frames else phase
		_sample(base,source_length*cyclic)
		if state in ["walk","run","duck"]:_gait(state,cyclic)
		elif state=="strike":_strike(cyclic)
		elif slot==0:_curl_first_grip()
		skeleton.force_update_all_bone_transforms()
		var t:=seconds*phase
		for i in rotations.size():
			anim.rotation_track_insert_key(rotations[i],t,skeleton.get_bone_pose_rotation(i))
		for j in pos_bones.size():
			anim.position_track_insert_key(positions[j],t,skeleton.get_bone_pose_position(pos_bones[j]))
	return anim

func set_motion(state:String,speed:float=1.0)->void:
	if not configured or not CLIP_LENGTH.has(state) or not animation_player.has_animation("trial/"+state):return
	var new_speed:=clampf(speed/float(SPORTS[state]),.05 if state=="run" else .63,1.75 if state=="run" else 1.40) if SPORTS.has(state) else 1.0
	animation_player.speed_scale=new_speed
	if state==active_motion:return
	var previous:=active_motion
	active_motion=state
	_ground_adjust=[0.0,0.0]
	# The stride carries the weapon lower than the raised idle guard.
	# Give that change of grip time to pass through the elbows and hands.
	var blend_time:=.20 if state=="run" and previous=="idle" else .14
	animation_player.play("trial/"+state,blend_time)
	if state=="strike":animation_player.seek(float(slot)*.028,true)
	elif state=="run":animation_player.seek(float(slot)*float(CLIP_LENGTH["run"])*.17,true)

func get_motion()->String:
	return active_motion

# Optional local ground callback used only by the staged route when crossing
# verified slopes/stairs. The regular baked animation remains the sole
# owner of all other bones. No per-triangle raycasts or physics queries here.
func set_ground_sampler(sampler:Callable)->void:
	ground_sampler=sampler
	_ground_adjust=[0.0,0.0]
	if not configured:return
	set_process(ground_sampler.is_valid())
	animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL if ground_sampler.is_valid() else AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_IDLE

func _process(delta:float)->void:
	if not configured or not ground_sampler.is_valid():return
	animation_player.advance(delta)
	if not SPORTS.has(active_motion):return
	var stance:=.64 if active_motion=="duck" else (.43 if active_motion=="run" else .60)
	var phase:=fposmod(animation_player.current_animation_position/maxf(animation_player.current_animation_length,.001),1.0)
	for j in 2:
		var side:String=["L","R"][j]
		var u:=fposmod(phase+float(j)*.5,1.0)
		var leg:="foot."+side
		var target:=_pos(leg)
		var world_foot:=skeleton.to_global(target)
		var sampled:Variant=ground_sampler.call(world_foot)
		if not (sampled is float or sampled is int) or not is_finite(float(sampled)):continue
		var diff:=clampf(float(sampled)-global_position.y,-.24,.24)
		_ground_adjust[j]=diff if u<stance else move_toward(_ground_adjust[j],diff,delta*3.4)
		if absf(_ground_adjust[j])<.006:continue
		var old_foot_rotation:=_rot(leg)
		var local_delta:=skeleton.global_transform.basis.inverse()*Vector3.UP*_ground_adjust[j]
		_two_segment("thigh."+side,"shin."+side,leg,target+local_delta,forward)
		_set_global_rotation(leg,old_foot_rotation)
