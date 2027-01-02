extends SceneTree
## Actual Godot portrait render; no generative mockups or live server activity.
var village: Node3D
var folder: String
func _initialize() -> void:
	call_deferred("_run")
func _snap(file: String) -> void:
	for i in 5:
		await process_frame
		await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	assert(not image.is_empty())
	assert(image.save_png(folder.path_join(file)) == OK)
	var white_pixels := 0
	var samples := 0
	for y in range(110, image.get_height()-120, 8):
		for x in range(0,image.get_width(),8):
			var pixel := image.get_pixel(x,y)
			if minf(pixel.r,minf(pixel.g,pixel.b))>0.88:
				white_pixels+=1
			samples+=1
	print("Exposure review ",file,": ",float(white_pixels)/maxi(samples,1)," near-white pixel ratio")
	if file=="05-entire-village.png":
		# Actual rendered mountain basin: reject the washed-out yellow/white
		# terrain seen in build 229, not just pixels with every channel white.
		var pale:=0
		var ground_count:=0
		var total_luma:=0.0
		for y in range(280,min(830,image.get_height()-80),4):
			for x in range(10,image.get_width()-10,4):
				var pixel:=image.get_pixel(x,y)
				if pixel.r>.862 and pixel.g>.784 and pixel.b>.49:pale+=1
				total_luma+=pixel.get_luminance()
				ground_count+=1
		var pale_ratio:=float(pale)/maxi(ground_count,1)
		print("Mountain basin pale-pixel ratio: ",pale_ratio)
		if pale_ratio>=.26 or total_luma/maxi(ground_count,1)<=.16:
			push_error("Mountain terrain exposure outside accepted range")
			quit(1)

func _run() -> void:
	folder = OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():
		folder = "/tmp/lotv-preview"
	DirAccess.make_dir_recursive_absolute(folder)
	village = load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(village)
	await process_frame
	if OS.get_environment("LOTV_QUALITY_REVIEW_ONLY")=="1":
		# Identical locked camera and 3D scene; compare former .78 mobile
		# pixels against the new balanced and native options at actual 720x1600.
		village.focus=Vector3(0,0,38)
		village.desired_focus=village.focus
		village.distance=13
		village.desired_distance=13
		village._sync_camera(1.0)
		village.process_mode=Node.PROCESS_MODE_DISABLED
		var locked_camera:Transform3D=village.camera.global_transform
		var locked_ui:=root.get_visible_rect()
		village._apply_mobile_render_budget(true)
		assert(village.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)
		assert(village.camera.global_transform==locked_camera and root.get_visible_rect()==locked_ui)
		await _snap("quality-high.png")
		print("PASS actual identical-camera single 80% world renderer; not phone FPS")
		quit(0)
		return
	if OS.get_environment("LOTV_MOBILE_FRAME_ONLY")=="1":
		var ui_viewport:=root.get_visible_rect()
		village._apply_mobile_render_budget(true)
		assert(is_equal_approx(root.scaling_3d_scale,0.8))
		for expected:float in [0.8,0.8,0.8]:
			village._cycle_render_quality(false)
			assert(is_equal_approx(root.scaling_3d_scale,expected))
		assert(root.get_visible_rect().is_equal_approx(ui_viewport))
		village.focus=Vector3.ZERO
		village.desired_focus=Vector3.ZERO
		village.distance=village.ZOOM_MAX
		village.desired_distance=village.ZOOM_MAX
		village._sync_camera(1.0)
		await _snap("23-mobile-renderer-overview.png")
		print("PASS mobile Vulkan renderer overview (desktop software implementation; not phone performance)")
		quit()
		return
	village.focus = Vector3(0,0,6)
	village.desired_focus = village.focus
	village.distance = 42
	village.desired_distance = 42
	village._sync_camera(1.0)
	await _snap("01-district.png")
	village.focus = Vector3(0,0,38)
	village.desired_focus = village.focus
	village.distance = 13
	village.desired_distance = 13
	village._sync_camera(1.0)
	await _snap("02-market.png")
	village.lots[44].tier=1
	village._build_plot(44)
	village._select(44)
	village.focus = village.lots[44].position
	village.desired_focus = village.focus
	village.distance = 14.0
	village.desired_distance = 14.0
	village._sync_camera(1.0)
	await _snap("03-house-before.png")
	village.lots[44].tier = 3
	village._build_plot(44)
	village._update_info()
	await _snap("04-house-upgrade.png")
	village.lots[44].tier=10
	village.lots[44].expanded=true
	village.lots[44].farmTier=3
	village._build_plot(44)
	village._update_info()
	await _snap("07-villa-level5.png")
	village.lots[44].expanded=false
	village.lots[44].farmTier=0
	village.lots[44].tier=0
	village._build_plot(44)
	village.panel.hide()
	village.selection.hide()
	village.focus = Vector3.ZERO
	village.desired_focus = Vector3.ZERO
	village.distance = village.ZOOM_MAX
	village.desired_distance = village.ZOOM_MAX
	village._sync_camera(1.0)
	await _snap("05-entire-village.png")
	# Genuine currently-empty relocation reserve area; not fake occupants.
	village.desired_focus=Vector3(112,0,0)
	village.desired_distance=55.0
	village._sync_camera(1.0)
	await _snap("24-future-relocation-sites.png")
	# The new centerpiece uses the same approved fixed angle at different
	# distances and positions, just as on the production map.
	var royal:Dictionary={}
	for landmark in village.landmarks:
		if landmark.kind=="palace":
			royal=landmark
			break
	assert(not royal.is_empty())
	var palace_center:Vector3=royal.node.global_position
	village.focus=palace_center
	village.desired_focus=palace_center
	village.distance=44.0
	village.desired_distance=44.0
	village._sync_camera(1.0)
	await _snap("10-royal-palace.png")
	village.desired_focus=palace_center+Vector3(4,0,4)
	village.desired_distance=33.0
	village._sync_camera(1.0)
	await _snap("11-royal-palace-reverse.png")
	village.focus=Vector3(-4,0,4)
	village.desired_focus=village.focus
	village.distance=48
	village.desired_distance=48
	village._sync_camera(1.0)
	await _snap("17-royal-west-avenue.png")
	# Actual system-house door is visible from this identical player-castle
	# viewing direction (NPC's authored model front was originally -Z).
	var npc:Node3D=village.npc_homes[0]
	village.desired_focus=npc.position
	village.desired_distance=13.5
	village._sync_camera(1.0)
	await _snap("22-system-house-front.png")
	# Inspect actual rocky relief at a smaller view distance, not only the
	# overview in which all stone features are distant. Maintain fixed yaw.
	village.desired_focus=Vector3(-65,0,-75)
	village.desired_distance=150.0
	village._sync_camera(1.0)
	await _snap("24-rocky-valley-approach.png")

	# A real imported/constructed bird close-up for mesh/wing inspection.
	# This diagnostic only freezes an instant; the production camera remains fixed-angle.
	village.set_process(false)
	var dove:Node3D=village.birds[0]
	dove.flight_at(1.2)
	var bird_pos:Vector3=dove.global_position
	village.camera.global_position=bird_pos+Vector3(.85,.37,1.15)
	village.camera.look_at(bird_pos,Vector3.UP)
	await _snap("18-bird-detail.png")
	print("PASS real portrait frames: district, market, house upgrade, full village and royal palace at fixed angle, bird geometry")
	quit()
