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
	var r:Dictionary={"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":tier,"memberCount":1,"ownSeat":44,"ownRevision":tier,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
	# Extended catalog is strictly test-only. Live backend remains max five.
	if tier>=10:
		for n in 5:r.catalog.home.append(price.duplicate())
		var defs={"farm":{"resource":"wheat","capacity":100,"unitsPerMinute":5},"marble":{"resource":"marble","capacity":30,"unitsPerMinute":1},"mine":{"resource":"gold","capacity":60,"unitsPerMinute":2},"wood":{"resource":"wood","capacity":120,"unitsPerMinute":4},"stone":{"resource":"stone","capacity":90,"unitsPerMinute":3}}
		r.catalog.production={"hireGold":30,"maxWorkers":5,"sites":defs}
		r.production={"hiredWorkers":5,"availableWorkers":0,"sites":{}}
		r.serverTimeMs=1700000000000
		r.resources.wheat=0
		for site in defs:
			r.production.sites[site]={"resource":defs[site].resource,"workers":1,"active":true,"stock":0,"capacity":defs[site].capacity,"unitsPerMinute":defs[site].unitsPerMinute+(farm if site=="farm" else 0),"unlocked":true,"nextTickAtMs":1700000060000}
	return r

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
	scene._show_village()
	scene.desired_distance=13.0
	scene._sync_camera(1.0)
	await _snap("47-map-tier1-resident-house.png")
	scene._strategy_ready(_receipt(2,2,true))
	scene._focus_own()
	await _snap("13-private-developed.png")
	scene._show_village()
	scene.desired_distance=13.0
	scene._sync_camera(1.0)
	await _snap("48-map-tier2-ground-storey.png")
	scene._strategy_ready(_receipt(5,3,true))
	scene._focus_own()
	await _snap("49-private-tier5-second-storey.png")
	scene._show_village()
	scene.desired_distance=13.0
	scene._sync_camera(1.0)
	await _snap("50-map-tier5-second-storey.png")
	var fixed:Control=scene.private_court
	scene._strategy_ready(_receipt(10,3,true))
	scene._focus_own()
	fixed.target=fixed.DEFAULT_TARGET
	fixed.estate_camera.size=fixed.DEFAULT_ZOOM
	fixed._sync_estate_camera()
	await _snap("22-private-tier5-full-facade.png")
	# Additional reference-composition shot using the very same production
	# camera; pull back only to view the complete stepped court and work sites.
	var reference_basis:Basis=fixed.estate_camera.global_basis
	fixed.estate_camera.size=clampf(37.0,fixed.ZOOM_MIN,fixed.ZOOM_MAX)
	fixed.target=fixed.DEFAULT_TARGET
	fixed._sync_estate_camera()
	assert(fixed.estate_camera.global_basis.is_equal_approx(reference_basis))
	await _snap("46-reference-interior-full.png")
	fixed.target=fixed.DEFAULT_TARGET
	fixed.estate_camera.size=fixed.DEFAULT_ZOOM
	fixed._sync_estate_camera()
	fixed.select_region("keep")
	assert(fixed.arc.is_open() and not fixed.modal.visible)
	await _snap("25-private-context-arc.png")
	fixed._close_modal()
	fixed.target=Vector2(1.2,2.0)
	fixed.estate_camera.size=17.0
	fixed._sync_estate_camera()
	await _snap("23-private-olive-courtyard-horse.png")
	fixed.focus_region("marble")
	await _snap("24-private-workshop-yard.png")
	if fixed.estate.production_workers.has("marble"):
		fixed.estate.production_workers.marble.clock=1.4
		fixed.estate._work_pose(fixed.estate.production_workers.marble)
	await _snap("27-private-production-marble.png")
	fixed.select_region("marble")
	assert(fixed.arc.is_open() and not fixed.modal.visible)
	await _snap("26-private-workshop-arc.png")
	fixed._close_modal()
	fixed.target=fixed.DEFAULT_TARGET
	fixed.estate_camera.size=fixed.DEFAULT_ZOOM
	fixed._sync_estate_camera()
	var basis:Basis=fixed.estate_camera.global_basis
	var center:Vector2=fixed.play_rect.get_center()
	fixed._zoom_at(1.48,center)
	assert(fixed.estate_camera.global_basis.is_equal_approx(basis))
	await _snap("20-private-overview.png")
	fixed._zoom_at(.46,center)
	fixed.focus_region("farm")
	# Sample the production work cycle at a reproducible instant for review.
	if fixed.estate.production_workers.has("farm"):
		var worker:Dictionary=fixed.estate.production_workers.farm
		worker.clock=2.45
		fixed.estate._work_pose(worker)
	assert(fixed.estate_camera.global_basis.is_equal_approx(basis))
	await _snap("21-private-farm-work.png")
	fixed.estate_camera.size=23.5
	fixed.focus_region("keep")
	# Pan lower/right across the fixed-view real geometry; never rotate.
	scene.private_court.focus_region("mine")
	await _snap("14-private-reverse.png")
	# Focus the separately distributed, function-specific architecture with
	# the unchanged production angle and a normal allowed zoom distance.
	fixed.estate_camera.size=19.0
	for site_file in [["mine","42-private-gold-mine.png"],["stone","43-private-stone-quarry.png"],["wood","44-private-timber-barn.png"]]:
		fixed.focus_region(site_file[0])
		assert(fixed.estate_camera.global_basis.is_equal_approx(basis))
		var worker:Dictionary=fixed.estate.production_workers[site_file[0]]
		worker.clock=1.75
		fixed.estate._work_pose(worker)
		await _snap(site_file[1])
	scene._show_village()
	# Exact production return camera before any zoom adjustment.
	assert(scene.focus.is_equal_approx(scene.lots[44].position))
	await _snap("15-castle-on-map.png")
	# Same gate-facing direction and server tier, zoomed to inspect
	# the unchanged approved exterior architecture on the map.
	scene.desired_distance=13.0
	scene._sync_camera(1.0)
	await _snap("19-exterior-same-keep.png")
	# Broader frame of the same castle, front approach with planters, road,
	# green valley and nearby settlement. No diagnostic camera rotation.
	scene.desired_distance=20.0
	scene._sync_camera(1.0)
	assert(scene.camera.global_basis.is_equal_approx(basis))
	await _snap("45-reference-exterior-full.png")
	print("PASS production fixed-perspective castle portrait views, tier HUD, pan/zoom, farm workers and corresponding 3D map castle")
	quit()
