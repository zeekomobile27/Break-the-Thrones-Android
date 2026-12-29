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
func _run() -> void:
	folder = OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():
		folder = "/tmp/lotv-preview"
	DirAccess.make_dir_recursive_absolute(folder)
	village = load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(village)
	await process_frame
	village.focus = Vector3(0,0,6)
	village.desired_focus = village.focus
	village.distance = 42
	village.desired_distance = 42
	village.pitch = 0.84
	village.yaw = 0.38
	village._sync_camera(1.0)
	await _snap("01-district.png")
	village.focus = Vector3(0,0,32)
	village.desired_focus = village.focus
	village.distance = 13
	village.desired_distance = 13
	village.pitch = 0.42
	village.yaw = 0.12
	village._sync_camera(1.0)
	await _snap("02-market.png")
	village.lots[44].tier=1
	village._build_plot(44)
	village._select(44)
	village.focus = village.lots[44].position
	village.desired_focus = village.focus
	village.distance = 14.0
	village.desired_distance = 14.0
	village.pitch = 0.70
	village.yaw = 1.22
	village._sync_camera(1.0)
	await _snap("03-house-before.png")
	village.lots[44].tier = 3
	village._build_plot(44)
	village._update_info()
	await _snap("04-house-upgrade.png")
	village.lots[44].tier=5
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
	village.distance = 188
	village.desired_distance = 188
	village.pitch = 1.49
	village.yaw = 0.0
	village._sync_camera(1.0)
	await _snap("05-entire-village.png")
	# The new centerpiece is rendered from opposite directions at the same
	# actual scale and with the same renderer used by the strategy scene.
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
	village.pitch=.61
	village.yaw=.32
	village._sync_camera(1.0)
	await _snap("10-royal-palace.png")
	village.yaw=PI+.3
	village.pitch=.73
	village._sync_camera(1.0)
	await _snap("11-royal-palace-reverse.png")
	village.focus=Vector3(-4,0,4)
	village.desired_focus=village.focus
	village.distance=48
	village.desired_distance=48
	village.pitch=.68
	village.yaw=-.72
	village._sync_camera(1.0)
	await _snap("17-royal-river.png")
	# A real imported/constructed bird close-up for mesh/wing inspection.
	# This diagnostic only freezes an instant; the production camera remains free.
	village.set_process(false)
	var dove:Node3D=village.birds[0]
	dove.flight_at(1.2)
	var bird_pos:Vector3=dove.global_position
	village.camera.global_position=bird_pos+Vector3(.85,.37,1.15)
	village.camera.look_at(bird_pos,Vector3.UP)
	await _snap("18-bird-detail.png")
	print("PASS real portrait frames: district, market, house upgrade, full village and royal palace from opposite directions, bird geometry")
	quit()
