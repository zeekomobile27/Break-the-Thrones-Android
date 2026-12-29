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
	var crafted_maps := 0
	var skin_normals := 0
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
				if mat.normal_texture:
					skin_normals += 1
			if "linen" in mat.resource_name.to_lower() and mat.albedo_texture and mat.normal_texture:
				linen_maps += 1
			if ("embroidered" in mat.resource_name.to_lower() or "woven_tunic_trim" in mat.resource_name.to_lower() or "woven_sash" in mat.resource_name.to_lower()) and mat.albedo_texture and mat.normal_texture:
				crafted_maps += 1
	_expect(skin_maps > 0 and linen_maps > 0, "Actual skin albedo and woven linen normal maps missing")
	_expect(skin_normals > 0 and crafted_maps >= 3, "Authentic stitched clothing surfaces and skin micro relief absent")
	_expect(morphs >= 3, "Face variations and eyelid morph absent")
	for outfit_number in range(1,4):
		var outfit_id := "robe%02d" % outfit_number
		avatar.apply_appearance({"clothing":outfit_id,"hair":"hair03"})
		var enabled := 0
		var hidden_other := 0
		var fitted_headwrap := 0
		for mesh in meshes:
			var n := String(mesh.name).to_lower()
			if n.begins_with("outfit0"):
				if n.begins_with("outfit%02d_" % outfit_number):
					if mesh.visible:
						enabled += 1
						if "headwrap" in n or "wrapped_linen_pleat" in n:
							fitted_headwrap += 1
				else:
					hidden_other += int(not mesh.visible)
		_expect(enabled >= 6 and fitted_headwrap >= 3 and hidden_other > 0, "Complete fitted outfit not independently selectable: " + outfit_id)
	avatar.apply_appearance({"clothing":"robe01"})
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
		for clip_name in [walk_name, run_name]:
			if clip_name.is_empty():
				continue
			var is_run: bool = clip_name == run_name
			var ankles: Array[int] = []
			var wrists: Array[int] = []
			var fingers: Array[int] = []
			for side in ["L", "R"]:
				for prefix in ["foot", "wrist", "finger2-3"]:
					var bone_idx := rig.find_bone(prefix + "." + side)
					if bone_idx < 0:
						bone_idx = rig.find_bone(prefix + "_" + side)
					_expect(bone_idx >= 0, "Missing anatomical limb bone: " + prefix + "." + side)
					if bone_idx >= 0:
						if prefix == "foot":
							ankles.append(bone_idx)
						elif prefix == "wrist":
							wrists.append(bone_idx)
						else:
							fingers.append(bone_idx)
			if ankles.size() != 2 or wrists.size() != 2 or fingers.size() != 2:
				continue
			var ankle_min := [INF, INF]
			var ankle_max := [-INF, -INF]
			var stance_min := INF
			var stance_max := -INF
			var wrist_origins: Array[Vector3] = []
			var max_wrist_displacement: float = 0.0
			var foot_initial := Vector3.ZERO
			var foot_mid := Vector3.ZERO
			anim.play(clip_name)
			var duration := anim.get_animation(clip_name).length
			for sample in range(11):
				var t := float(sample) / 10.0
				anim.seek(duration * t, true)
				rig.force_update_all_bone_transforms()
				for bone_idx in ankles + wrists + fingers:
					var transform := rig.get_bone_global_pose(bone_idx)
					_expect(transform.origin.is_finite() and transform.basis.x.is_finite() and transform.basis.y.is_finite() and transform.basis.z.is_finite(), "Non-finite actual limb pose in " + clip_name)
				var a := rig.get_bone_global_pose(ankles[0]).origin
				if sample == 0:
					foot_initial = a
				elif sample == 7:
					foot_mid = a
				if sample <= (2 if is_run else 4):
					stance_min = minf(stance_min, a.y)
					stance_max = maxf(stance_max, a.y)
				for i in range(2):
					var foot_y := rig.get_bone_global_pose(ankles[i]).origin.y
					ankle_min[i] = minf(ankle_min[i], foot_y)
					ankle_max[i] = maxf(ankle_max[i], foot_y)
					var wrist := rig.get_bone_global_pose(wrists[i]).origin
					if sample == 0:
						wrist_origins.append(wrist)
					else:
						max_wrist_displacement = maxf(max_wrist_displacement, wrist.distance_to(wrist_origins[i]))
			var ankle_displacement := foot_initial.distance_to(foot_mid)
			_expect(ankle_displacement > 0.08, "Ankle did not advance during " + clip_name)
			_expect(ankle_max[0] - ankle_min[0] > 0.075 and ankle_max[1] - ankle_min[1] > 0.075, "Both feet must alternate stance and lift in " + clip_name)
			_expect(ankle_min[0] < 0.15 and ankle_min[1] < 0.15, "Both captured feet must reach ground in " + clip_name)
			_expect(max_wrist_displacement > 0.08, "Arm swing too static in " + clip_name)
			print(clip_name, " 11 finite ankle/wrist/finger samples; ankle displacement ", ankle_displacement, ", wrist displacement ", max_wrist_displacement, ", stance elevation range ", stance_max - stance_min)
	avatar.queue_free()
	if errors.is_empty():
		print("PASS avatar quality: ", meshes.size(), " genuine mesh pieces, opaque skin/linen PBR, woven embroidery, face morphs, articulated gait")
		quit(0)
	else:
		for e in errors:
			push_error(e)
		quit(1)
