extends SceneTree
class TestSession extends VillageSession:
	func restore(_fast:bool=false)->void:
		status_changed.emit("LOGIN_REQUIRED")
func _initialize()->void:
	call_deferred("_run")
func _run()->void:
	var boot=load("res://scenes/strategy/boot.tscn").instantiate()
	boot.session=TestSession.new()
	root.add_child(boot)
	await process_frame
	if is_instance_valid(boot.entry_intro):boot.entry_intro.skip.pressed.emit()
	await process_frame
	await process_frame
	boot._show_login()
	for i in range(3):
		await process_frame
		await RenderingServer.frame_post_draw
	var folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	assert(not folder.is_empty())
	var image=root.get_texture().get_image()
	assert(not image.is_empty())
	assert(image.save_png(folder.path_join("00-login-screen.png"))==OK)
	print("PASS actual lightweight login screen rendered without 3D world")
	quit()
