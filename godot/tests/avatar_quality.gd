extends SceneTree
# Production avatar quality guard. Uses the exact shipped GLB rather than dummy art.

var errors := PackedStringArray()

func _expect(condition: bool, why: String) -> void:
	if not condition:
		errors.append(why)

func _init() -> void:
	call_deferred("_run")

func _collect(n: Node, meshes: Array[MeshInstance3D], rigs: Array[Skeleton3D], players: Array[AnimationPlayer]) -> void:
	if n is MeshInstance3D:
		meshes.append(n)
	if n is Skeleton3D:
		rigs.append(n)
	if n is AnimationPlayer:
		players.append(n)
	for c in n.get_children():
		_collect(c, meshes, rigs, players)

func _run() -> void:
	var avatar := ValleyAvatarVisual.new()
	root.add_child(avatar)
	_expect(avatar.load_character(), "Actual production avatar failed to instantiate")
	var meshes: Array[MeshInstance3D] = []
	var rigs: Array[Skeleton3D] = []
	var players: Array[AnimationPlayer] = []
	_collect(avatar, meshes, rigs, players)
	_expect(meshes.size() >= 15 and rigs.size() == 1 and players.size() > 0, "Expected actual anatomical meshes and one rig/animation player")
	var skin_maps := 0
	var linen_maps := 0
	var morphs := 0
	for mesh in meshes:
		if not mesh.mesh:
			continue
		morphs += mesh.get_blend_shape_count()
		for i in range(mesh.mesh.get_surface_count()):
			var mat := mesh.get_active_material(i) as StandardMaterial3D
			if not mat:
				continue
			_expect(mat.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED, "Opaque avatar material incorrectly uses blending: " + str(mat.resource_name))
			if "skin" in mat.resource_name.to_lower() and mat.albedo_texture:
				skin_maps += 1
			if "linen" in mat.resource_name.to_lower() and mat.albedo_texture and mat.normal_texture:
				linen_maps += 1
	_expect(skin_maps > 0 and linen_maps > 0, "Actual skin albedo and woven linen normal maps missing")
	_expect(morphs >= 3, "Face variations and eyelid morph absent")
	if rigs.size() == 1 and players.size() > 0:
		var rig := rigs[0]
		var anim := players[0]
		_expect(rig.get_bone_count() >= 100, "Missing anatomical rig")
		var idle_name := ""
		var walk_name := ""
		var run_name := ""
		for n in anim.get_animation_list():
			if "idle" in String(n).to_lower():
				idle_name = n
			elif "walk" in String(n).to_lower():
				walk_name = n
			elif "run" in String(n).to_lower():
				run_name = n
		_expect(not idle_name.is_empty() and not walk_name.is_empty() and not run_name.is_empty(), "Locomotion clips unavailable")
		if not walk_name.is_empty():
			var ankle := rig.find_bone("foot.L")
			if ankle < 0:
				# Some importers replace '.' with '_'.
				ankle = rig.find_bone("foot_L")
			_expect(ankle >= 0, "Cannot identify articulated ankle")
			if ankle >= 0:
				anim.play(walk_name)
				anim.seek(0, true)
				rig.force_update_all_bone_transforms()
				var a := rig.get_bone_global_pose(ankle).origin
				anim.seek(anim.get_animation(walk_name).length * 0.72, true)
				rig.force_update_all_bone_transforms()
				var b := rig.get_bone_global_pose(ankle).origin
				_expect(a.distance_to(b) > 0.08, "Walk ankle did not move; not a keyframe-name-only test")
				print("Walk actual pose ankle displacement: ", a.distance_to(b))
	avatar.queue_free()
	if errors.is_empty():
		print("PASS avatar quality: ", meshes.size(), " genuine mesh pieces, opaque skin/linen PBR, face morphs, articulated gait")
		quit(0)
	else:
		for e in errors:
			push_error(e)
		quit(1)
