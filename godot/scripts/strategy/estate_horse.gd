extends Node3D
## Genuine authored skinned horse model, not assembled geometric limbs.
## Local +Z is the muzzle direction. The parent moves this node on a route.
const MODEL_PATH="res://art/character/estate_horse.glb"
const HORSE_SCALE:=.86
var model:Node3D
var player:AnimationPlayer
var skeleton:Skeleton3D
var idle_clip:StringName
var walk_clip:StringName
var head_bone:=-1
var _lead_in_head:Vector3
var _initialized:=false
var _walking:=false
var _ambient_notifier:VisibleOnScreenNotifier3D
var _ambient_relevant:=true
var _ambient_check:=0.0
var _ambient_process_mode:=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_IDLE

func setup()->void:
	if _initialized:return
	var packed:=load(MODEL_PATH) as PackedScene
	assert(packed!=null,"Missing genuine horse asset")
	model=packed.instantiate() as Node3D
	add_child(model)
	model.scale=Vector3.ONE*HORSE_SCALE
	player=model.find_children("*","AnimationPlayer",true,false)[0] as AnimationPlayer
	_ambient_process_mode=player.callback_mode_process
	skeleton=model.find_children("*","Skeleton3D",true,false)[0] as Skeleton3D
	for clip in player.get_animation_list():
		var name_lower:=str(clip).to_lower()
		if "idle" in name_lower:idle_clip=clip
		if "walk" in name_lower:walk_clip=clip
	assert(not idle_clip.is_empty() and not walk_clip.is_empty())
	player.get_animation(idle_clip).loop_mode=Animation.LOOP_LINEAR
	player.get_animation(walk_clip).loop_mode=Animation.LOOP_LINEAR
	head_bone=skeleton.find_bone("Head")
	assert(head_bone>=0 and skeleton.get_bone_count()>=30)
	# Anchor to the authored jaw while keeping the rope in the wrapper's local
	# coordinate system; re-evaluate the actual deforming bone every frame.
	var rest_muzzle:=Vector3(0,1.72,1.46)*HORSE_SCALE
	var in_skeleton:=skeleton.to_local(to_global(rest_muzzle))
	_lead_in_head=skeleton.get_bone_global_rest(head_bone).affine_inverse()*in_skeleton
	_initialized=true
	player.play(idle_clip)
	player.advance(0.0)

func set_motion(walking:bool,speed:float=.81)->void:
	if not _initialized:setup()
	if walking!=_walking:
		_walking=walking
		player.play(walk_clip if walking else idle_clip,.22)
	player.speed_scale=clampf(speed/.95,.55,1.65) if walking else 1.0

# Match the existing ambient resident suspension. The conservative envelope
# includes the handler/lead, nearby shadow and limb motion, so the real rig
# resumes before the horse itself enters the frame. Route progress remains
# continuous in private_court even with offscreen bone evaluation suspended.
func enable_ambient_culling()->void:
	if DisplayServer.get_name()=="headless" or is_instance_valid(_ambient_notifier):return
	assert(_initialized and player!=null)
	_ambient_process_mode=player.callback_mode_process
	_ambient_notifier=VisibleOnScreenNotifier3D.new()
	_ambient_notifier.name="HorseAnimationVisibility"
	_ambient_notifier.aabb=AABB(Vector3(-5.5,-.8,-5.5),Vector3(11,4.5,11))
	add_child(_ambient_notifier)
	_ambient_notifier.screen_entered.connect(func():_set_ambient_relevance(true))
	_ambient_notifier.screen_exited.connect(func():_set_ambient_relevance(false))

func animation_relevant()->bool:
	return _ambient_relevant

func _set_ambient_relevance(value:bool)->void:
	if _ambient_relevant==value:return
	_ambient_relevant=value
	if player:
		player.callback_mode_process=_ambient_process_mode if value else AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL

func _process(delta:float)->void:
	if not is_instance_valid(_ambient_notifier):return
	_ambient_check+=delta
	if _ambient_check>=.20:
		_ambient_check=0.0
		_set_ambient_relevance(is_visible_in_tree() and _ambient_notifier.is_on_screen())

func lead_point()->Vector3:
	if not _initialized:return Vector3(0,1.48,1.25)
	var point:=skeleton.get_bone_global_pose(head_bone)*_lead_in_head
	return to_local(skeleton.to_global(point))
