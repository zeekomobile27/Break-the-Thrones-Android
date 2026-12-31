extends Node3D
class_name ValleyAvatarVisual

const MODEL := "res://art/character/reference_resident.glb"
# Individual authentic beard strands are subpixel at this distance. The
# photographed/anatomical skin atlas already includes the trimmed lower-jaw
# stubble and sideburns. Keep the exact strand mesh, material and weights
# on close ambient residents; distant views retain the real textured face.
const AMBIENT_FIBER_END:=12.0
const AMBIENT_FIBER_MARGIN:=1.5
@export var model_path: String = MODEL
var _model: Node3D
var _animation: AnimationPlayer
var _idle := ""
var _walk := ""
var _run := ""
var _meshes: Array[MeshInstance3D] = []
var _base_materials: Dictionary = {}
var _motion_state := "idle"
var _target_animation_speed := 1.0
var _blink_at := 3.0
var _blink_remaining := 0.0
var _clock := 0.0
var _blink_targets:Array[Dictionary]=[]
var _last_blink_weight:=-1.0
var _ambient_notifier:VisibleOnScreenNotifier3D
var _ambient_relevant:=true
var _ambient_check:=0.0
var _animation_process_mode:=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_IDLE

func load_character(appearance: Dictionary = {}) -> bool:
	var scene = load(model_path)
	if not scene is PackedScene:
		return false
	_model = scene.instantiate()
	if not _model is Node3D:
		return false
	add_child(_model)
	_find_nodes(_model)
	if _animation:
		for name in _animation.get_animation_list():
			var lower = String(name).to_lower()
			if "idle" in lower:
				_idle = String(name)
			elif "walk" in lower:
				_walk = String(name)
			elif "run" in lower:
				_run = String(name)
		for clip in [_idle, _walk, _run]:
			if not clip.is_empty():
				_animation.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
		set_motion(0.0)
	apply_appearance(appearance)
	return true

func _find_nodes(node: Node) -> void:
	if node is AnimationPlayer and not _animation:
		_animation = node
	if node is MeshInstance3D:
		_meshes.append(node)
		var materials: Array[Material] = []
		if node.mesh:
			for i in range(node.mesh.get_surface_count()):
				materials.append(node.get_active_material(i))
		_base_materials[node] = materials
		# Resolve blendshape names once; no per-frame lowercase/name scan.
		for index in range(node.get_blend_shape_count()):
			if String(node.mesh.get_blend_shape_name(index)).to_lower().ends_with("blink"):
				_blink_targets.append({"mesh":node,"index":index})
	for child in node.get_children():
		_find_nodes(child)

func apply_appearance(appearance: Dictionary) -> void:
	var face = str(appearance.get("face", "face01"))
	# The server maps full outfits onto the original validated robe/hair fields.
	# Existing mismatched profiles migrate by the robe choice; no hidden headwrap.
	var clothing = str(appearance.get("clothing", "robe01"))
	var outfit := "outfit01_"
	if clothing == "robe02":
		outfit = "outfit02_"
	elif clothing == "robe03":
		outfit = "outfit03_"
	for mesh_node in _meshes:
		if mesh_node.mesh == null:
			continue
		for i in range(mesh_node.get_blend_shape_count()):
			var shape = String(mesh_node.mesh.get_blend_shape_name(i)).to_lower()
			if shape.ends_with("face02"):
				mesh_node.set_blend_shape_value(i, 1.0 if face == "face02" else 0.0)
			elif shape.ends_with("face03"):
				mesh_node.set_blend_shape_value(i, 1.0 if face == "face03" else 0.0)
		var name_lower := String(mesh_node.name).to_lower()
		# Distinct geometry + materials, not tint-only variations.
		if name_lower.begins_with("outfit0"):
			mesh_node.visible = name_lower.begins_with(outfit)

func set_motion(speed: float) -> void:
	if not _animation:
		return
	# Hysteresis prevents rapid idle/walk/run switching during network interpolation.
	if speed < (0.07 if _motion_state != "idle" else 0.13):
		_motion_state = "idle"
	elif speed > (2.23 if _motion_state == "run" else 2.57):
		_motion_state = "run"
	else:
		_motion_state = "walk"
	var clip: String = _idle if _motion_state == "idle" else (_run if _motion_state == "run" else _walk)
	if clip.is_empty():
		return
	if String(_animation.current_animation) != clip or not _animation.is_playing():
		_animation.play(clip, 0.20)
	# Derived from each authored foot-contact phase, reducing sliding as the
	# server changes actual velocity. Running cadence is distinct from walking.
	var nominal := 2.67 if _motion_state == "run" else 1.15
	_target_animation_speed = 1.0 if _motion_state == "idle" else clampf(speed / nominal, 0.55, 1.72)

func enable_ambient_culling()->void:
	# This budget is strictly for the shipped ambient resident, never a
	# selectable/player close-up or a future avatar model.
	if model_path==MODEL:
		for mesh_node in _meshes:
			if String(mesh_node.name).begins_with("Anatomical_beard_hair_fibers"):
				mesh_node.visibility_range_end=AMBIENT_FIBER_END
				mesh_node.visibility_range_end_margin=AMBIENT_FIBER_MARGIN
				mesh_node.set_meta("strategy_beard_fibers",true)
	# Only ambient world characters opt in; no effect on previews or
	# network-driven player motion. Headless contract tests stay deterministic.
	if DisplayServer.get_name()=="headless" or is_instance_valid(_ambient_notifier):return
	_ambient_notifier=VisibleOnScreenNotifier3D.new()
	_ambient_notifier.name="AmbientAnimationVisibility"
	# Include neighboring ground/shadow and the limb motion envelope.
	_ambient_notifier.aabb=AABB(Vector3(-3.0,-.5,-3.0),Vector3(6.0,3.5,6.0))
	add_child(_ambient_notifier)
	if _animation:_animation_process_mode=_animation.callback_mode_process
	_ambient_notifier.screen_entered.connect(func():_set_ambient_relevance(true))
	_ambient_notifier.screen_exited.connect(func():_set_ambient_relevance(false))

func animation_relevant()->bool:
	return _ambient_relevant

func _set_ambient_relevance(value:bool)->void:
	if _ambient_relevant==value:return
	_ambient_relevant=value
	if _animation:
		# Manual mode pauses evaluation without stopping the current clip or
		# mutating its time/pose. Restore original mode on reentry.
		_animation.callback_mode_process=_animation_process_mode if value else AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL

func _process(delta: float) -> void:
	if is_instance_valid(_ambient_notifier):
		_ambient_check+=delta
		if _ambient_check>=.20:
			_ambient_check=0.0
			_set_ambient_relevance(is_visible_in_tree() and _ambient_notifier.is_on_screen())
	if _animation and _ambient_relevant:
		_animation.speed_scale = lerpf(_animation.speed_scale, _target_animation_speed, 1.0 - exp(-12.0 * delta))
	_clock += delta
	if _clock >= _blink_at:
		_blink_remaining = 0.18
		_blink_at = _clock + randf_range(3.0, 7.0)
	_blink_remaining = maxf(0.0, _blink_remaining - delta)
	if not _ambient_relevant:return
	var weight = sin((_blink_remaining / 0.18) * PI) if _blink_remaining > 0.0 else 0.0
	if is_equal_approx(weight,_last_blink_weight):return
	_last_blink_weight=weight
	for target in _blink_targets:
		target.mesh.set_blend_shape_value(target.index,weight)
