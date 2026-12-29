extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene = load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	assert(scene != null and scene.get_script() != null)
	assert(scene.lots.size()==100)
	assert(scene.HOME_LEVELS.size()==3)
	assert(scene.HOME_LEVELS[0].resource_path != scene.HOME_LEVELS[1].resource_path)
	assert(scene.HOME_LEVELS[1].resource_path != scene.HOME_LEVELS[2].resource_path)
	# Shared plot coordinate plan remains exactly the one approved by the owner.
	assert(scene.lots[0].position == Vector3(-75.5,0,-63))
	assert(scene.lots[99].position == Vector3(75.5,0,63))
	assert(scene.wall_material.albedo_texture != null)
	assert(scene.floor_material.albedo_texture != null)
	print("Shared wall texture: ", scene.wall_material.albedo_texture.resource_path)
	print("Shared earth texture: ", scene.floor_material.albedo_texture.resource_path)
	var names := {}
	for plot in scene.lots:
		assert(not names.has(plot.id))
		names[plot.id]=true
	scene._select(54)
	var before: int = scene.lots[54].tier
	scene.lots[54].tier=mini(before+1,3)
	scene._build_plot(54)
	assert(scene.lots[54].visual.get_child_count()>0)
	scene._zoom(100.0)
	assert(scene.desired_distance==195.0)
	scene._zoom(0.001)
	assert(scene.desired_distance==7.5)
	print("PASS 100 unique plots, approved coordinates, three authored home models, visual upgrade and bounded camera")
	quit()
