extends SceneTree
## Actual production scene via a test-only server-shaped receipt, no Cloud API.
var scene:Node3D
var folder:String
func _initialize()->void:
	call_deferred("_run")
func _receipt(tier:int,farm:int,expanded:bool)->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"حصن الوادي","homeTier":tier,"farmTier":farm,"expanded":expanded}
	var price:={"gold":80,"wood":60,"stone":50,"marble":5}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":tier,"memberCount":1,"ownSeat":44,"ownRevision":tier,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
func _snap(file:String)->void:
	for i in 4:
		await process_frame
		await RenderingServer.frame_post_draw
	var image:=root.get_texture().get_image()
	assert(not image.is_empty() and image.save_png(folder.path_join(file))==OK)
	print("Actual private castle portrait render: ",file)
func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():folder="/tmp/lotv-preview"
	DirAccess.make_dir_recursive_absolute(folder)
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	scene._strategy_ready(_receipt(0,0,false))
	await _snap("12-private-starter.png")
	scene._strategy_ready(_receipt(1,0,false))
	scene._focus_own()
	await _snap("16-private-tier1.png")
	scene._strategy_ready(_receipt(3,2,true))
	scene._focus_own()
	await _snap("13-private-developed.png")
	# Opposite side, close enough to judge market stonework and actual fields.
	scene.pitch=.63
	scene.yaw=PI+.32
	scene.desired_focus=Vector3(0,0,-1.5)
	scene.desired_distance=37.0
	scene._sync_camera(1)
	await _snap("14-private-reverse.png")
	scene._show_village()
	scene._select(44)
	scene.panel.hide()
	scene.selection.hide()
	scene.pitch=.72
	scene.yaw=PI*.5
	scene.desired_focus=scene.lots[44].position
	scene.desired_distance=17.0
	scene._sync_camera(1)
	await _snap("15-castle-on-map.png")
	print("PASS real authenticated-scene portrait views of private courtyard, expanded farms, reverse and corresponding map castle")
	quit()
