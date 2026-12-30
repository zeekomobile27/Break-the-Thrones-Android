extends "res://tests/live_production_smoke.gd"
## Genuine production UI rendered with an offline server-shaped test receipt.
## The fixture never enters the production APK or accesses a live account.
var folder:String
func _snap(file:String)->void:
	for i in 4:
		await process_frame
		await RenderingServer.frame_post_draw
	var image:=root.get_texture().get_image()
	assert(not image.is_empty() and image.save_png(folder.path_join(file))==OK)
	print("Actual production UI fixture render: ",file)
func _run()->void:
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():folder="/tmp/lotv-preview"
	DirAccess.make_dir_recursive_absolute(folder)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	scene.add_child(server)
	server.verified=true
	scene.session=server
	var data:=_fixture()
	data.resources.gold=100
	data.production.hiredWorkers=2
	data.production.availableWorkers=1
	data.production.sites.farm.workers=1
	data.production.sites.farm.active=true
	data.production.sites.farm.stock=18
	data.production.sites.farm.nextTickAtMs=data.serverTimeMs+60000
	scene.boot_snapshot=data
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view)
	var fixed:Control=scene.private_court
	fixed.focus_region("farm")
	fixed.select_region("farm")
	assert(fixed.arc.is_open())
	_click_arc(fixed.arc,"produce")
	assert(scene.production_coordinator.panel.visible)
	await _snap("33-private-production-panel-ar.png")
	scene.production_coordinator.close()
	fixed._hud_pressed("market")
	var market:Dictionary={}
	for landmark:Dictionary in scene.landmarks:
		if landmark.kind=="market":market=landmark;break
	assert(not market.is_empty())
	scene.desired_focus=market.node.global_position
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	scene._select_landmark(market)
	_click_arc(scene.outdoor_arc,"hire")
	assert(scene.production_coordinator.panel.visible)
	await _snap("34-market-hire-panel-ar.png")
	scene.language="en"
	scene._update_info()
	await _snap("35-market-hire-panel-en.png")
	assert(server.requests.is_empty())
	quit(0)
