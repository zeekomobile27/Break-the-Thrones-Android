extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	# Test only UI and actual 3D scene instantiation; no Firebase request or fabricated live session.
	assert(scene.world.layout.get("sceneRevision") == "lotv-village-001-8ff575a7c86f")
	assert(scene.world.doors.size() == 4)
	assert(scene.npcs.size() == 3)
	assert(scene.home_labels.size() == 4)
	assert(not scene.session.is_joined)
	assert(not scene.game_active)
	assert(scene.ui.state == "login")
	var visual = scene.npcs[0].visual
	assert(visual._animation != null)
	assert(not visual._idle.is_empty() and not visual._walk.is_empty() and not visual._run.is_empty())
	visual.set_motion(1.65)
	assert("Walk" in String(visual._animation.current_animation))
	visual.set_motion(3.4)
	assert("Run" in String(visual._animation.current_animation))
	scene.world.set_door_open(0,true)
	assert(scene.world.doors[0].opened)
	scene.world.set_door_open(0,false)
	assert(not scene.world.doors[0].opened)
	scene.ui.language = "ar"
	scene.ui.show_login()
	assert(scene.ui.t("عربي","English") == "عربي")
	scene.ui.toggle_language()
	assert(scene.ui.t("عربي","English") == "English")
	assert(scene.ui.root.layout_direction == Control.LAYOUT_DIRECTION_LTR)
	scene.ui.toggle_language()
	assert(scene.ui.root.layout_direction == Control.LAYOUT_DIRECTION_RTL)
	scene.ui.show_creation()
	assert(scene.ui.crest.item_count == 4)
	scene.ui.show_login()
	print("PASS production scene, 4 doors, genuine animated avatar, 3 residents, Arabic/English, no offline session")
	quit()
