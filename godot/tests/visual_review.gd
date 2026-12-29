extends SceneTree
## Local-only visual review of the production scene; no authentication, simulated
## server responses, persistence, or network operations. Never exported in APK.

func _initialize() -> void:
	call_deferred("_run")

func _capture(path: String) -> void:
	for i in range(5):
		await process_frame
		await RenderingServer.frame_post_draw
	var capture := root.get_texture().get_image()
	assert(capture != null and not capture.is_empty())
	assert(capture.get_height() > capture.get_width(), "Portrait review image required")
	assert(capture.save_png(path) == OK)

func _run() -> void:
	var output := OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	assert(not output.is_empty())
	DirAccess.make_dir_recursive_absolute(output)
	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	# Render production opening UI; no real account or retained identity.
	scene.ui.language = "ar"
	scene.ui.show_login()
	await _capture(output.path_join("01-login-portrait.png"))
	# Review actual 3D avatar through its production appearance constructor.
	# This is a render fixture only and never enables the in-game session.
	var visual = scene._new_visual({"face":"face01","hair":"hair01","clothing":"robe01"})
	assert(visual != null)
	scene.add_child(visual)
	visual.position = Vector3(0,0,-6)
	visual.rotation.y = 0
	scene.ui.root.hide()
	scene.camera.position = visual.position + Vector3(0,1.38,2.8)
	scene.camera.look_at(visual.position + Vector3(0,0.96,0))
	await _capture(output.path_join("02-character-front.png"))
	scene.camera.position = visual.position + Vector3(0,1.8,-3.1)
	scene.camera.look_at(visual.position + Vector3(0,1.1,0))
	await _capture(output.path_join("03-character-behind.png"))
	visual.set_motion(1.65)
	await create_timer(0.32).timeout
	await _capture(output.path_join("04-character-walk.png"))
	visual.queue_free()
	await process_frame
	scene.camera.position = Vector3(0,1.65,4.5)
	scene.camera.look_at(Vector3(-5.5,1.18,2.5))
	await _capture(output.path_join("06-market.png"))
	scene.camera.position = Vector3(-13,1.65,5.85)
	scene.camera.look_at(Vector3(-13,1.55,10))
	await _capture(output.path_join("07-house-courtyard.png"))
	# Exercise the actual HUD/third-person layout using an explicitly local fixture.
	# is_joined remains false, so game physics cannot send room input.
	scene.ui.root.show()
	scene.on_joined({"ownSeat":0,"familyName":"الهلال","playerName":"مسافر","occupants":[]},scene.world.get_spawn(0))
	assert(not scene.session.is_joined)
	await create_timer(0.4).timeout
	await _capture(output.path_join("05-portrait-hud.png"))
	# Render the production wardrobe without submitting any authenticated change.
	scene.ui.show_wardrobe(0,0)
	assert(not scene.session.is_joined)
	await _capture(output.path_join("08-wardrobe.png"))
	scene.ui._select_outfit(1)
	await _capture(output.path_join("09-wardrobe-caravan.png"))
	scene.ui._select_outfit(2)
	await _capture(output.path_join("10-wardrobe-artisan.png"))
	assert(not scene.session.is_joined)
	print("PASS rendered portrait visual-review images; no live account or phone performance claim.")
	quit()
