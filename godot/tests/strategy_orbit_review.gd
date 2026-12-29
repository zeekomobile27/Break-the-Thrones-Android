extends SceneTree
## Silent real-engine orbit, not a mobile frame-rate benchmark.
var scene: Node3D
func _initialize() -> void:
	call_deferred("_run")
func _run() -> void:
	var folder := OS.get_environment("LOTV_ORBIT_FRAMES")
	assert(not folder.is_empty())
	DirAccess.make_dir_recursive_absolute(folder)
	scene=load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	scene.focus=Vector3(0,0,5)
	scene.desired_focus=scene.focus
	for i in range(36):
		var t:=float(i)/35.0
		scene.yaw=TAU*t
		scene.pitch=lerpf(0.48,1.14,sin(t*PI))
		scene.distance=lerpf(22,52,sin(t*PI))
		scene.desired_distance=scene.distance
		scene._sync_camera(1.0)
		await process_frame
		await RenderingServer.frame_post_draw
		var frame:=root.get_texture().get_image()
		assert(not frame.is_empty())
		assert(frame.save_png(folder.path_join("orbit-%03d.png"%i))==OK)
	print("PASS real 360-degree orbital scene render, 36 frames")
	quit()
