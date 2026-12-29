extends Node3D
class_name ValleyAvatarVisual

const MODEL := "res://art/character/historical_traveler.glb"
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

func load_character(appearance: Dictionary = {}) -> bool:
	var scene = load(MODEL)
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
	for child in node.get_children():
		_find_nodes(child)

func apply_appearance(appearance: Dictionary) -> void:
	var face = str(appearance.get("face", "face01"))
	var hair = str(appearance.get("hair", "hair01"))
	var clothing = str(appearance.get("clothing", "robe01"))
	for mesh_node in _meshes:
		if mesh_node.mesh == null:
			continue
		for i in range(mesh_node.get_blend_shape_count()):
			var shape = String(mesh_node.mesh.get_blend_shape_name(i)).to_lower()
			if shape.ends_with("face02"):
				mesh_node.set_blend_shape_value(i, 1.0 if face == "face02" else 0.0)
			elif shape.ends_with("face03"):
				mesh_node.set_blend_shape_value(i, 1.0 if face == "face03" else 0.0)
		var name_lower = String(mesh_node.name).to_lower()
		if "headwrap_tail" in name_lower:
			mesh_node.visible = hair == "hair01"
		if "wrapped_linen_pleat" in name_lower:
			mesh_node.visible = hair != "hair03"
		var tint = Color.WHITE
		if "robe" in name_lower or "linen_tunic" in name_lower or "linen_cuff" in name_lower:
			tint = Color(1.34,0.69,0.49) if clothing == "robe02" else (Color(0.65,0.82,1.05) if clothing == "robe03" else Color.WHITE)
		elif "headwrap" in name_lower or "wrapped_linen" in name_lower:
			tint = Color(0.79,0.84,0.81) if hair == "hair02" else (Color(0.76,0.57,0.40) if hair == "hair03" else Color.WHITE)
		# Always tint from the immutable imported material. Returning to the original
		# option must not accumulate color multiplication or permanently darken a face.
		var originals: Array = _base_materials.get(mesh_node, [])
		for i in range(min(mesh_node.mesh.get_surface_count(), originals.size())):
			var original = originals[i]
			if original is StandardMaterial3D:
				if tint == Color.WHITE or "woven_tunic_trim" in original.resource_name.to_lower():
					mesh_node.set_surface_override_material(i, null)
				else:
					var material: StandardMaterial3D = original.duplicate()
					material.albedo_color = original.albedo_color * tint
					mesh_node.set_surface_override_material(i, material)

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
	var nominal := 2.94 if _motion_state == "run" else 1.13
	_target_animation_speed = 1.0 if _motion_state == "idle" else clampf(speed / nominal, 0.55, 1.72)

func _process(delta: float) -> void:
	if _animation:
		_animation.speed_scale = lerpf(_animation.speed_scale, _target_animation_speed, 1.0 - exp(-12.0 * delta))
	_clock += delta
	if _clock >= _blink_at:
		_blink_remaining = 0.18
		_blink_at = _clock + randf_range(3.0, 7.0)
	_blink_remaining = maxf(0.0, _blink_remaining - delta)
	var weight = sin((_blink_remaining / 0.18) * PI) if _blink_remaining > 0.0 else 0.0
	for mesh_node in _meshes:
		if not mesh_node.mesh:
			continue
		for index in range(mesh_node.get_blend_shape_count()):
			if String(mesh_node.mesh.get_blend_shape_name(index)).to_lower().ends_with("blink"):
				mesh_node.set_blend_shape_value(index, weight)
