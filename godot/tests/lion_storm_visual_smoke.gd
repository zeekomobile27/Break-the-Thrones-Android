extends SceneTree
## Short actual exported preview: no village construction or server traffic.
const PREVIEW=preload("res://scripts/strategy/lion_preview_panel.gd")
func _initialize()->void:
	call_deferred("_run")

func _render()->void:
	if DisplayServer.get_name()=="headless":
		await process_frame
		return
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw

func _run()->void:
	root.size=Vector2i(720,1600)
	var panel:Control=PREVIEW.new()
	root.add_child(panel)
	panel.present("ar",false)
	await _render()
	assert(is_instance_valid(panel.model) and root.disable_3d)
	var model:Node3D=panel.model
	model.set_process(false)
	var storm:Node3D=model.lightning
	storm.set_process(false)
	assert(storm.segment_count==56 and storm.body_paths.size()==7)
	var folder:=OS.get_environment("LOTV_LION_STORM_VISUAL")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	for i in 4:
		model._process(.081)
		storm._process(.081)
		await _render()
		assert(storm.batch.visible_instance_count==60 and storm.mesh.get_surface_count()==1 and storm.get_child_count()==1)
		# The dummy headless renderer need not retain instance buffers. The
		# real GL preview verifies all exact uploaded poses and local alphas.
		if DisplayServer.get_name()!="headless":
			for j in 60:
				assert(storm.batch.get_instance_transform(j).is_equal_approx(storm.pose_transforms[j]))
				assert(absf(storm.batch.get_instance_color(j).a-storm.pose_alphas[j])<.015)
			if not folder.is_empty():
				assert(root.get_texture().get_image().save_png(folder.path_join("full-lion-storm-%d.png"%i))==OK)
	panel.clear()
	assert(not root.disable_3d)
	panel.free()
	print("PASS LION_FULL_STORM_VISUAL actual preview: 60 live segments in one surface batch, model-local shell and four fixed/moving anchors")
	quit()
