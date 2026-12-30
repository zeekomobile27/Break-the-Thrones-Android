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

func setup()->void:
	if _initialized:return
	var packed:=load(MODEL_PATH) as PackedScene
	assert(packed!=null,"Missing genuine horse asset")
	model=packed.instantiate() as Node3D
	add_child(model)
	model.scale=Vector3.ONE*HORSE_SCALE
	player=model.find_children("*","AnimationPlayer",true,false)[0] as AnimationPlayer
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

func lead_point()->Vector3:
	if not _initialized:return Vector3(0,1.48,1.25)
	var point:=skeleton.get_bone_global_pose(head_bone)*_lead_in_head
	return to_local(skeleton.to_global(point))
