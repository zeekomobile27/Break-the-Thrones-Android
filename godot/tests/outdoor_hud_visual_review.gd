extends SceneTree
## Actual live village scene rendering; only test harness supplies receipt.
var scene:Node3D
var folder:String
func _initialize()->void:
	call_deferred("_run")
func _snap(file:String)->void:
	for i in 4:
		await process_frame
		await RenderingServer.frame_post_draw
	var image:=root.get_texture().get_image()
	assert(not image.is_empty() and image.save_png(folder.path_join(file))==OK)
	print("Actual outdoor HUD frame: ",file)
func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():folder="/tmp/lotv-preview"
	DirAccess.make_dir_recursive_absolute(folder)
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"حصن الوادي","homeTier":2,"farmTier":0,"expanded":false}
	var price:={"gold":80,"wood":60,"stone":50,"marble":5}
	scene._strategy_ready({"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":2,"memberCount":1,"ownSeat":44,"ownRevision":2,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}})
	scene._show_village()
	await _snap("30-outdoor-royal-hud.png")
	scene._select(44)
	assert(scene.outdoor_arc.is_open())
	await _snap("31-outdoor-own-castle-action.png")
	scene.outdoor_arc._dismiss()
	scene.language="en"
	scene._update_info()
	scene._focus_market()
	scene._sync_camera(1.0)
	await _snap("32-outdoor-market-en.png")
	quit(0)
