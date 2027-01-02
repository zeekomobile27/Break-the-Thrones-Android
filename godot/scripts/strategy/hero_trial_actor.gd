extends Node3D
## Local, non-authoritative hero performance actor. Exact existing four
## imported hero meshes, material/texture resources and skin bindings.
## Additional in-place motion clips are generated once per actor from the
## imported idle/walk (cloth and hair preserved) plus anatomical joint IK.
## No ownership, collision damage, targeting, networking or purchases.
const ASSETS=preload("res://scripts/strategy/overnight_assets.gd")
const FIRE=preload("res://scripts/strategy/hero_trial_flame_blade.gd")
const ARCHERY=preload("res://scripts/strategy/hero_trial_archery.gd")
const LIGHTNING=preload("res://scripts/strategy/cosmetic_lightning.gd")
const SPORTS={"walk":1.25,"run":2.40,"duck":.72}
const CLIP_LENGTH={"idle":3.0416667,"walk":.94,"run":.64,"duck":1.24,"strike":2.25,"equip":.55,"stow":.66}
# AnimationLibrary contains only immutable baked relative track paths and
# keyframes. Every actor keeps its own AnimationPlayer/time/pose. Reuse
# clips for the same exact imported hero across repeated local rehearsals.
static var _trial_clip_cache:Dictionary={}
# Compact exact AnimationLibraries built offline from the authored models.
# Explicit paths are selected by the Android resource closure.
const PRACTICE_CLIPS=[
	["res://art/character/trial_palace_0.res","res://art/character/trial_palace_1.res","res://art/character/trial_palace_2.res","res://art/character/trial_palace_3.res"],
	["res://art/character/trial_house_0.res","res://art/character/trial_house_1.res","res://art/character/trial_house_2.res","res://art/character/trial_house_3.res"]
]
var used_prebuilt_clips:=false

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
var bone:Dictionary={}
var neutral:Array[Transform3D]=[]
var feet:Array[Vector3]=[]
var feet_basis:Array[Quaternion]=[]
var bow_mode:=false
var archery:Node3D
var archery_target:=Vector3.INF
var roof_fire_archery:=false
var bow_side:="L"
var sword_side:="R"
var sword_axis_local:=Vector3.UP
var _blade_reach:=1.0
var _under_awning:=false
var forward:=Vector3.BACK
var rig_scale:=1.0
var hip_y:=0.0
var _model_height:=1.75
var ground_sampler:Callable
var _ground_adjust:Array[float]=[0.0,0.0]
var authored_blade_mesh:MeshInstance3D
var authored_blade_surface:=-1
var authored_blade_vertex:=-1

func configure(which:int,practice_only:bool=false,yard_only:bool=false,use_archery:bool=false,roof_fire:bool=false,force_bake:bool=false,prepared_model:PackedScene=null)->bool:
	if configured or not is_inside_tree() or which<0 or which>=4:return false
	slot=which
	bow_mode=use_archery
	roof_fire_archery=roof_fire and bow_mode
	_under_awning=yard_only and slot in [0,2]
	var res:PackedScene=prepared_model if prepared_model!=null else load(ASSETS.hero_path(slot)) as PackedScene
	if res==null:return false
	model=res.instantiate() as Node3D
	if model==null:return false
	facing=Node3D.new()
	facing.name="ApprovedHeroFacing"
	add_child(facing)
	facing.rotation.y=ASSETS.hero_yaw_for(ASSETS.hero_path(slot))
	facing.add_child(model)
	# Approved heroes retain their previous native screen-space detail.
	# Only scenery uses the new mobile geometric LOD threshold.
	for mesh_node in model.find_children("*","MeshInstance3D",true,false):
		mesh_node.lod_bias*=get_viewport().mesh_lod_threshold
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
	if bow_mode:
		# Remove decorative swords and the shield for the two-handed bow
		# pose. Keep the exact original skinned people, cloth and textures.
		_hide_archery_conflicts()
		archery=ARCHERY.new()
		add_child(archery)
		archery.setup(slot,roof_fire_archery)
		weapon=archery
		process_priority=10
	elif slot==0:
		_curl_first_grip()
		_add_magic_blade()
	else:
		if not _measure_existing_blade():return false
		if slot==2:_attach_lightning()
	skeleton.force_update_all_bone_transforms()
	if not bow_mode:
		var grip_bone:=_pos("wrist."+sword_side)
		_blade_reach=(weapon.transform*blade_tip.position).length()*rig_scale if slot==0 else rig_scale*grip_bone.distance_to(skeleton.to_local(blade_tip.global_position))
	var cache_key:="%s:%s:%s:%s:%s"%[ASSETS.hero_path(slot),str(practice_only),str(_under_awning),str(bow_mode),str(roof_fire_archery)]
	var lib:AnimationLibrary=null if force_bake else _trial_clip_cache.get(cache_key)
	if lib==null and not force_bake and practice_only and not yard_only and bow_mode:
		var baked_path:String=PRACTICE_CLIPS[1 if roof_fire_archery else 0][slot]
		if ResourceLoader.exists(baked_path):
			lib=load(baked_path) as AnimationLibrary
			if lib!=null:
				for required in ["idle","run","strike","equip","stow"]:
					if not lib.has_animation(required):lib=null;break
			if lib!=null:
				used_prebuilt_clips=true
				_trial_clip_cache[cache_key]=lib
		# A signed APK must include these exact build artifacts, rather
		# than unexpectedly running costly animation synthesis on a phone.
		if lib==null and OS.has_feature("android"):return false
	if lib==null:
		lib=AnimationLibrary.new()
		# Gate-clear run-only practices never play walk or duck. Keep the
		# complete five clips for the isolated articulation/geometry review.
		var states:Array=["idle","run","strike"] if practice_only else ["idle","walk","run","duck","strike"]
		if bow_mode:states.append_array(["equip","stow"])
		for state in states:lib.add_animation(state,_bake(state))
		_trial_clip_cache[cache_key]=lib
	animation_player.stop()
	animation_player.add_animation_library("trial",lib)
	animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_IDLE
	if bow_mode:animation_player.animation_finished.connect(_archery_transition_finished)
	configured=true
	set_process(bow_mode)
	set_motion("idle")
	if bow_mode:_sync_archery()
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
		if not bow_mode:_aim_blade((forward*.98+Vector3.UP*.13).normalized(),1.0)
	else:
		# The holding hand remains driven by the original authored animation.
		# A light forward blade correction prevents ground dragging.
		if not bow_mode:_aim_blade((forward*.90+Vector3.UP*.16+away*.16).normalized(),.42)
	if ducking and slot==3 and not bow_mode:
		# Keep the shield tucked in front; never swing it through the wall.
		var other:="R" if sword_side=="L" else "L"
		var upper:="upperarm."+other
		var sh:=_pos(upper)
		var out:=Vector3(signf(sh.x),0,0)
		_two_segment(upper,"forearm."+other,"wrist."+other,sh+(out*.09+forward*.18-Vector3.UP*.19)/rig_scale,out)
	if bow_mode:_archery_carry()
	elif slot==0:_curl_first_grip()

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
	if not bow_mode:_guide_blade((forward*blade_forward-Vector3.UP*blade_drop+away*lerpf(.07,.14,recovery)).normalized())
	var other:="R" if sword_side=="L" else "L"
	var sh:=_pos("upperarm."+other)
	var outward:=Vector3(signf(sh.x),0,0)
	var c:=-swing
	var shield:=slot==3 and not bow_mode
	var pump:float=.085 if shield else .19
	var target:Vector3=sh+(outward*(.12 if shield else .075)+forward*((.11 if shield else .015)+pump*c)-Vector3.UP*(.26+.025*c))/rig_scale
	_two_segment("upperarm."+other,"forearm."+other,"wrist."+other,target,outward+Vector3.DOWN*.65-forward*.40)
	if bow_mode:_archery_carry()
	elif slot==0:_curl_first_grip()

const STRIKE_TIMES: Array[float] = [0.0,.12,.30,.53,.64,.77,.88,.98,1.09,1.19,1.32,1.45,1.70,2.04,2.25]
# The first move is the lift. The second lowers on the same right side.
# Only then does the cut travel left, with the wrist kept at waist height.
const STRIKE_HAND: Array[Vector3] = [
	Vector3(.14,-.28,.26),Vector3(.14,-.28,.26),Vector3(.25,-.01,.20),
	Vector3(.24,.30,.09),Vector3(.24,.30,.09),Vector3(.24,.035,.22),
	Vector3(.25,-.39,.24),Vector3(.25,-.39,.24),Vector3(.12,-.39,.43),
	Vector3(-.18,-.39,.42),Vector3(-.33,-.39,.34),Vector3(-.34,-.39,.33),
	Vector3(-.13,-.32,.37),Vector3(.14,-.28,.26),Vector3(.14,-.28,.26)
]
const STRIKE_BLADE: Array[Vector3] = [
	Vector3(.22,-.11,.97),Vector3(.22,-.11,.97),Vector3(.65,.53,.55),
	Vector3(.36,.91,-.11),Vector3(.36,.91,-.11),Vector3(.89,.43,.18),
	Vector3(.92,0,.39),Vector3(.92,0,.39),Vector3(.49,0,.87),
	Vector3(-.61,0,.79),Vector3(-.94,0,.34),Vector3(-.94,0,.34),
	Vector3(-.39,.10,.91),Vector3(.22,-.11,.97),Vector3(.22,-.11,.97)
]

func _strike_curve(path:Array[Vector3],t:float)->Vector3:
	var j:=0
	while j<STRIKE_TIMES.size()-2 and t>STRIKE_TIMES[j+1]:j+=1
	var dt:float=STRIKE_TIMES[j+1]-STRIKE_TIMES[j]
	var u:=clampf((t-STRIKE_TIMES[j])/dt,0.0,1.0)
	var a:Vector3=path[j]
	var b:Vector3=path[j+1]
	if a.is_equal_approx(b):return a
	var left:=Vector3.ZERO
	var right:=Vector3.ZERO
	if j>0 and not a.is_equal_approx(path[j-1]):
		left=(b-path[j-1])*dt/(STRIKE_TIMES[j+1]-STRIKE_TIMES[j-1])
	if j+2<STRIKE_TIMES.size() and not b.is_equal_approx(path[j+2]):
		right=(path[j+2]-a)*dt/(STRIKE_TIMES[j+2]-STRIKE_TIMES[j])
	return a*(2*u*u*u-3*u*u+1)+left*(u*u*u-2*u*u+u)+b*(-2*u*u*u+3*u*u)+right*(u*u*u-u*u)

func _strike(phase:float)->void:
	if bow_mode:
		_archery_pose(phase*CLIP_LENGTH.strike)
		return
	var t:=phase*STRIKE_TIMES[-1]
	var upper:="upperarm."+sword_side
	var lower:="forearm."+sword_side
	var wrist:="wrist."+sword_side
	var direction:=signf(_pos(upper).x)
	var away:=Vector3(direction,0,0)
	var wind:=smoothstep(.14,.53,t)*(1.0-smoothstep(.65,.90,t))
	var cut:=smoothstep(.98,1.25,t)*(1.0-smoothstep(1.42,1.85,t))
	# The approved pose keeps both legs in the same idle stance.
	_global_add("spine",Vector3.UP,direction*deg_to_rad(-.30*wind+.40*cut))
	_global_add("chest",Vector3.UP,direction*deg_to_rad(-.55*wind+.75*cut))
	var hand:=_strike_curve(STRIKE_HAND,t)
	var blade:=_strike_curve(STRIKE_BLADE,t)
	if slot==2:hand.x*=.78
	if t>=.88 and t<=1.45:
		blade.y=0.0
	# Raise back toward the same shoulder in the two covered house lanes.
	# The waist-level cut that follows still travels in front of the actor.
	if _under_awning:
		var withdraw:=smoothstep(.10,.189,t)*(1.0-smoothstep(.85,.926,t))
		var lift:=smoothstep(.10,.189,t)*(1.0-smoothstep(.80,.875,t))
		hand.z=lerpf(hand.z,-.20,withdraw)
		blade.z=lerpf(blade.z,-.08,lift)
		blade.y=maxf(blade.y,.34*lift)
	var shoulder:=_pos(upper)
	var goal:=shoulder+(away*hand.x+Vector3.UP*hand.y+forward*hand.z)/rig_scale
	var follow:=smoothstep(.98,1.26,t)*(1.0-smoothstep(1.44,1.80,t))
	_two_segment(upper,lower,wrist,goal,away*(.75-.26*follow)+Vector3.DOWN*.40-forward*.12)
	# Keep the upper cut clear of adjacent lanes even when their animation
	# phases differ. The first actor's sword-side lane opens to the outside.
	blade=blade.normalized()
	var wrist_lateral:=away.dot(_pos(wrist)-_pos("root"))*rig_scale
	var right_limit:=1.25 if slot==0 else .52
	var left_limit:=.65 if slot==0 else .64
	var projection:=clampf(blade.x,(-left_limit-wrist_lateral)/_blade_reach,(right_limit-wrist_lateral)/_blade_reach)
	if not is_equal_approx(projection,blade.x):
		var yz:=Vector2(blade.y,blade.z).normalized()*sqrt(maxf(0.0,1.0-projection*projection))
		blade=Vector3(projection,yz.x,yz.y)
	_guide_blade(away*blade.x+Vector3.UP*blade.y+forward*blade.z)
	if slot==0:_curl_first_grip()

# Allow the current cut to finish before starting the return march.
func finish_strike_when_grounded()->bool:
	if bow_mode and active_motion in ["equip","stow"]:return false
	if active_motion!="strike":return true
	var phase:float=fposmod(animation_player.current_animation_position/maxf(animation_player.current_animation_length,.001),1.0)
	# The hips and feet are always grounded. Wait through the lift and
	# power stroke, then blend out as the weapon settles toward its guard.
	if phase>.06 and phase<.78:return false
	if bow_mode:
		set_motion("stow",1.0)
		return false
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

func _curl_first_grip(side:String="R",strength:float=1.0)->void:
	# Preserve wrist and natural finger lengths; only flex the four fingers
	# and thumb into a supported closed visual grasp.
	var direction:float=-1.0 if side=="R" else 1.0
	for finger in range(2,6):
		for joint in range(1,4):
			var k:="finger%d-%d.%s"%[finger,joint,side]
			if not bone.has(k):continue
			var i:int=bone[k]
			var angle:float=direction*strength*[.45,.74,.45][joint-1]
			skeleton.set_bone_pose_rotation(i,(skeleton.get_bone_pose_rotation(i)*Quaternion(Vector3.RIGHT,angle)).normalized())
	for joint in range(1,4):
		var k:="finger1-%d.%s"%[joint,side]
		if bone.has(k):
			var i:int=bone[k]
			skeleton.set_bone_pose_rotation(i,(skeleton.get_bone_pose_rotation(i)*Quaternion(Vector3.RIGHT,.18*direction*strength)).normalized())

func _draw_side()->String:
	return "L" if bow_side=="R" else "R"

func _hide_archery_conflicts()->void:
	for child in model.find_children("*","MeshInstance3D",true,false):
		var label:=str(child.name).to_lower()
		# The female sword has individually named metal ornament/handle
		# pieces; her separate anatomical hands are intentionally untouched.
		if "sword" in label or "golden pommel" in label or "ornament endcap" in label or "leather grip" in label or "sun shield" in label:
			child.hide()
			child.set_meta("archery_hidden_old_equipment",true)

func _grip_center(side:String)->Vector3:
	var wrist:=_pos("wrist."+side)
	var a:=_pos("finger2-1."+side) if bone.has("finger2-1."+side) else wrist
	var b:=_pos("finger5-1."+side) if bone.has("finger5-1."+side) else wrist
	var middle:Vector3=(a+b)*.5
	return wrist.lerp(middle,.72)

func _align_bow_hand(vertical:Vector3)->void:
	var a:="finger2-1."+bow_side
	var b:="finger5-1."+bow_side
	if not bone.has(a) or not bone.has(b):return
	var axis:=(_pos(a)-_pos(b)).normalized()
	if axis.length_squared()<.01:return
	var want:=vertical.normalized()
	if axis.dot(want)<0.0:want=-want
	var wrist:="wrist."+bow_side
	var adjustment:=Quaternion(axis,want)
	_set_global_rotation(wrist,Quaternion.IDENTITY.slerp(adjustment,.86)*_rot(wrist))

func _archery_carry()->void:
	# Bow slung across the shoulder; quiver follows the hip belt. Preserve the loose, opposing
	# arm swing of the original running rig, without a sword grip override.
	pass

func _archery_back_poses()->Array[Transform3D]:
	var chest:=skeleton.to_global(_pos("chest"))
	var pelvis:=skeleton.to_global(_pos("pelvis"))
	var up:Vector3=(chest-pelvis).normalized()
	var heading:Vector3=(skeleton.global_transform.basis*forward).normalized()
	heading=(heading-up*up.dot(heading)).normalized()
	var right:=up.cross(heading).normalized()
	var side_sign:=signf((skeleton.to_global(_pos("upperarm."+bow_side))-chest).dot(right))
	var outward:=right*side_sign
	var depth:float=[.25,.28,.35,.28][slot]
	# Lean and shoulder sway move the equipment with the torso. The
	# diagonal bow sits visibly just outside the original billowing cape.
	var bow_up:Vector3=(up*.90+outward*.43).normalized()
	var bow_right:=bow_up.cross(heading).normalized()
	var bow_basis:=Basis(bow_right,bow_up,heading).orthonormalized()
	var bow_center:=chest-heading*depth+outward*.105+up*.10
	var q_up:Vector3=(up*.96+heading*.26).normalized()
	var q_basis:=Basis(q_up.cross(heading).normalized(),q_up,heading).orthonormalized()
	# The quiver now hangs from the opposite hip/waist, not suspended
	# halfway up the back. The pelvis anchor follows the belt and stride.
	var hip_clearance:float=[.28,.32,.34,.30][slot]
	var q_center:=pelvis-outward*hip_clearance-heading*.12+up*.08
	return [Transform3D(bow_basis,bow_center),Transform3D(q_basis,q_center)]

func _archery_equip(phase:float)->void:
	var side:=Vector3(signf(_pos("upperarm."+bow_side).x),0,0)
	var upper:="upperarm."+bow_side
	var lower:="forearm."+bow_side
	var wrist:="wrist."+bow_side
	var before:=_pos(wrist)
	var sh:=_pos(upper)
	var back:Transform3D=_archery_back_poses()[0]
	var grip_target:=skeleton.to_local(back.origin)
	# Reach back to the existing equipment anchor, then bring it forward.
	# IK keeps the original arm lengths and the other hand stays relaxed.
	var reach:=smoothstep(.02,.40,phase)
	var draw_out:=smoothstep(.47,.94,phase)
	var front:=sh+(side*.10+forward*.10-Vector3.UP*.29)/rig_scale
	var goal:=before.lerp(grip_target,reach).lerp(front,draw_out)
	_two_segment(upper,lower,wrist,goal,side+Vector3.UP*.25-forward*.25)
	var grip_up:Vector3=(skeleton.global_transform.basis.inverse()*back.basis.y).normalized()
	var carry_up:Vector3=(Vector3.UP*.72+forward*.69).normalized()
	_align_bow_hand(grip_up.lerp(carry_up,draw_out))
	_curl_first_grip(bow_side,smoothstep(.34,.70,phase))
	# Match the first shooting key while the right hand comes into reach.
	# This same transfer is reversed by the stow clip.
	var draw_side:=_draw_side()
	var draw_upper:="upperarm."+draw_side
	var draw_wrist:="wrist."+draw_side
	var draw_start:=_pos(draw_wrist)
	var draw_rest:=_pos(draw_upper)+(-side*.10+forward*.09-Vector3.UP*.30)/rig_scale
	var draw_goal:=draw_start.lerp(draw_rest,draw_out)
	if draw_out>0.0:
		_two_segment(draw_upper,"forearm."+draw_side,draw_wrist,draw_goal,-side+Vector3.DOWN*.26-forward*.20)

func _archery_transition_finished(clip:StringName)->void:
	if active_motion=="equip" and clip==&"trial/equip":
		set_motion("strike",1.0)
	elif active_motion=="stow" and clip==&"trial/stow":
		set_motion("idle",0.0)

func _archery_pose(t:float)->void:
	var other:=_draw_side()
	var upper:="upperarm."+bow_side
	var draw_upper:="upperarm."+other
	var side:=Vector3(signf(_pos(upper).x),0,0)
	var ready:=smoothstep(0.0,.38,t)*(1.0-smoothstep(1.58,2.08,t))
	var draw:=smoothstep(.37,.92,t)
	var release:=smoothstep(1.18,1.28,t)
	var settle:=smoothstep(1.42,2.10,t)
	# Keep feet grounded and turn only the shoulders slightly to breathe
	# life into the drawing gesture. No jumps or whole-body rotation.
	_global_add("chest",Vector3.UP,side.x*deg_to_rad(8.0*ready))
	_global_add("head",Vector3.UP,-side.x*deg_to_rad(5.0*ready))
	var sh:=_pos(upper)
	var bow_rest:=sh+(side*.10+forward*.10-Vector3.UP*.29)/rig_scale
	var bow_ready:=sh+(-side*.07+forward*(.38 if roof_fire_archery else .46)+Vector3.UP*(.20 if roof_fire_archery else -.06))/rig_scale
	var bow_goal:=bow_rest.lerp(bow_ready,ready)
	_two_segment(upper,"forearm."+bow_side,"wrist."+bow_side,bow_goal,side+Vector3.DOWN*.32)
	_align_bow_hand((Vector3.UP*.72+forward*.69).normalized().lerp(Vector3.UP,ready))
	_curl_first_grip(bow_side)
	var pull_sh:=_pos(draw_upper)
	var rest:=pull_sh+(-side*.10+forward*.09-Vector3.UP*.30)/rig_scale
	var approach:=_grip_center(bow_side)-forward*(.09/rig_scale)
	var pulled:=_pos("head")+(forward*.115+side*.04-Vector3.UP*(.08 if roof_fire_archery else .17))/rig_scale
	var pull_goal:=approach.lerp(pulled,draw)
	pull_goal+=( -side*.08-forward*.055)*release/rig_scale
	pull_goal=pull_goal.lerp(rest,settle)
	_two_segment(draw_upper,"forearm."+other,"wrist."+other,rest.lerp(pull_goal,ready),-side+Vector3.DOWN*.26-forward*.20)

func set_archery_target(target:Vector3)->void:
	archery_target=target

func _sync_archery()->void:
	if not is_instance_valid(archery):return
	skeleton.force_update_all_bone_transforms()
	var hand:=skeleton.to_global(_grip_center(bow_side))
	var draw_hand:=skeleton.to_global(_grip_center(_draw_side()))
	var direction:Vector3=(skeleton.global_transform.basis*forward).normalized()
	var aiming:=active_motion=="strike"
	var t:=animation_player.current_animation_position if aiming else 0.0
	var target:=archery_target if archery_target.is_finite() else global_position+direction*2.4+Vector3.UP*1.25
	var frames:=_archery_back_poses()
	var weight:=1.0 if aiming else 0.0
	if active_motion in ["equip","stow"]:
		var phase:=clampf(animation_player.current_animation_position/float(CLIP_LENGTH[active_motion]),0.0,1.0)
		if active_motion=="stow":phase=1.0-phase
		weight=smoothstep(.40,.68,phase)
	# A real shoulder attachment, visible between the garment and the bow.
	# The anchors follow the animated shoulder/pelvis rather than floating
	# at a fixed offset. Only the short leather hanger is visible while
	# sheathed; it retracts when the bow is in the hand.
	var shoulder:=skeleton.to_global(_pos("upperarm."+bow_side))
	var opposite:=skeleton.to_global(_pos("upperarm."+_draw_side()))
	var chest:=skeleton.to_global(_pos("chest"))
	var pelvis:=skeleton.to_global(_pos("pelvis"))
	var up:Vector3=(chest-pelvis).normalized()
	var shoulder_anchor:=shoulder.lerp(chest,.33)+up*.065-direction*.065
	var opposite_anchor:=opposite.lerp(chest,.58)-direction*.09
	archery.sync(hand,draw_hand,direction,aiming,t,target,frames[0],frames[1],weight)
	archery.sync_hanger(shoulder_anchor,opposite_anchor,direction)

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
	blade_start=weapon.guard
	blade_tip=weapon.tip
	sword_axis_local=(weapon.transform.basis*(blade_tip.position-blade_start.position)).normalized()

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
	var transfer:=state in ["equip","stow"]
	anim.loop_mode=Animation.LOOP_NONE if transfer else Animation.LOOP_LINEAR
	var root_node:=animation_player.get_node(animation_player.root_node)
	var sk_path:=str(root_node.get_path_to(skeleton))
	var rotations:Array[int]=[]
	var positions:Array[int]=[]
	var moving_strike_bones:Array[int]=[]
	if state=="strike":
		var holding:=bow_side if bow_mode else sword_side
		var keys:Array=["spine","chest","upperarm."+holding,"forearm."+holding,"wrist."+holding]
		if bow_mode:
			var other:=_draw_side()
			keys.append_array(["head","upperarm."+other,"forearm."+other,"wrist."+other])
		for key in keys:
			moving_strike_bones.append(bone[key])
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
	var base:="HeroIdle" if state in ["idle","strike","equip","stow"] else "HeroWalk"
	var source_length:=animation_player.get_animation(base).length
	for sample in frames+1:
		var phase:=float(sample)/float(frames)
		var cyclic:=0.0 if sample==frames and not transfer else phase
		_sample(base,0.0 if state=="strike" or transfer else source_length*cyclic)
		if state in ["walk","run","duck"]:_gait(state,cyclic)
		elif state=="strike":_strike(cyclic)
		elif transfer:_archery_equip(1.0-cyclic if state=="stow" else cyclic)
		elif bow_mode:_archery_carry()
		elif slot==0:_curl_first_grip()
		skeleton.force_update_all_bone_transforms()
		var t:=seconds*phase
		if state=="strike" and sample>0:
			for i in moving_strike_bones:
				anim.rotation_track_insert_key(rotations[i],t,skeleton.get_bone_pose_rotation(i))
		else:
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
	set_process(bow_mode or ground_sampler.is_valid())
	animation_player.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL if ground_sampler.is_valid() else AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_IDLE

func _process(delta:float)->void:
	if not configured:return
	if not ground_sampler.is_valid():
		if bow_mode and is_visible_in_tree():_sync_archery()
		return
	animation_player.advance(delta)
	if bow_mode and is_visible_in_tree():_sync_archery()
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
