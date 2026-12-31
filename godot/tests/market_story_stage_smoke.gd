extends SceneTree
const PANEL=preload("res://scripts/strategy/story_panel.gd")
const STAGE=preload("res://scripts/strategy/market_story_stage.gd")
const START=1800000000000
class FixtureSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	func story_request(req:Dictionary)->Dictionary:
		requests.append(req.duplicate(true))
		await get_tree().process_frame
		return {"ok":true,"story":{"schemaVersion":1,"chapter":"heirs-oath","week":1,"revision":2,"startedAtMs":START,"serverTimeMs":START,"nextChapterEarliestMs":START+PANEL.WEEK_MS,"complete":false,"nextChapterPublished":false,"homeTier":2,"beat":{"id":"market-request","minimumHome":1,"available":true,"choices":["hear-witnesses","inspect-ledger"]},"choices":[{"beat":"return","choice":"listen"},{"beat":"first-home","choice":"repair"}],"receipt":null}}
var visual:=false
var folder:=""
func _initialize()->void:call_deferred("_run")
func _settle()->void:
	for i in (2 if visual else 4):await process_frame
func _shot(name:String)->void:
	if not visual:return
	for i in 2:
		await process_frame
		await RenderingServer.frame_post_draw
	var img:=root.get_texture().get_image()
	assert(img.get_size()==Vector2i(720,1600))
	assert(img.save_png(folder.path_join(name+".png"))==OK)
func _receipt()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Market story household","homeTier":2,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
func _run()->void:
	assert(ResourceLoader.exists(STAGE.MODEL),"Generate and import exact review Layan first")
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	visual=not folder.is_empty() and DisplayServer.get_name()!="headless"
	if visual:DirAccess.make_dir_recursive_absolute(folder)
	root.size=Vector2i(720,1600)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var fake:=FixtureSession.new()
	fake.verified=true
	scene.session=fake
	scene.add_child(fake)
	scene.boot_snapshot=_receipt()
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view)
	var court:Control=scene.private_court
	var private_pose:Transform3D=court.estate_camera.transform
	var outward_pose:Transform3D=scene.camera.transform
	var old_focus:Vector3=scene.focus
	var old_distance:float=scene.distance
	var resource_copy:Dictionary=scene.snapshot.resources.duplicate(true)
	for lang in ["ar","en"]:
		scene.language=lang
		scene._update_info()
		court._hud_pressed("tasks")
		await _settle()
		var panel:Control=court.story_panel
		assert(panel.visible and PANEL.valid_snapshot(panel.story) and panel.story.beat.id=="market-request")
		var req_count:=fake.requests.size()
		assert(panel._intro_available(),"market stage should be available")
		panel._start_intro()
		await _settle()
		var stage:Node=panel.intro_stage.market_stage
		assert(stage.active and panel._intro_active(),"market stage did not start")
		assert(scene.private_view and court.visible and scene.root_geometry.visible and not court.estate.visible and scene.camera.current)
		assert(stage.lane.well_clearance>1 and stage.lane.stall_clearance>1 and stage.lane.count==6 and stage.lane.unobstructed)
		assert(stage.projected.y<root.get_visible_rect().size.y*.45)
		assert(stage.actor.get_parent()==scene.root_geometry and panel.market_marker.visible)
		print("MARKET_DIRECT_VIEW ",stage.lane," projected ",stage.projected)
		var player:AnimationPlayer=stage.player
		await create_timer(.2).timeout
		assert(player.is_playing() and player.current_animation_position>0.0,"real rig animation advances")
		assert(scene.camera.global_basis.is_equal_approx(outward_pose.basis))
		assert(fake.requests.size()==req_count and scene.snapshot.resources==resource_copy)
		await _shot("market-story-narrator-"+lang)
		var count:=0
		var saw_speak:=false
		while count<8:
			panel._next_line()
			await _settle()
			count+=1
			if str(stage.current_clip).to_lower().contains("speak"):
				saw_speak=true
				await _shot("market-story-layan-"+lang)
				break
		assert(saw_speak,"actual Layan speaking animation must be selected by the existing dialogue")
		panel._stop_intro()
		await _settle()
		assert(not stage.active and not is_instance_valid(stage.actor) and not panel.market_marker.visible and court.estate_camera.current and not scene.root_geometry.visible and court.estate.visible)
		assert(court.estate_camera.transform==private_pose and scene.camera.transform==outward_pose and scene.focus==old_focus and scene.distance==old_distance)
		assert(fake.requests.size()==req_count and scene.snapshot.resources==resource_copy)
		await _shot("market-story-restored-"+lang)
		panel.close()
		await _settle()
		assert(not panel.visible)
	# Forced navigation during a scene must remove the actor and keep the normal outdoor transition.
	court._hud_pressed("tasks")
	await _settle()
	court.story_panel._start_intro()
	assert(court.story_panel.intro_stage.market_stage.active)
	scene._show_village()
	await _settle()
	assert(not scene.private_view and scene.camera.current and scene.root_geometry.visible and not court.estate.visible and not court.story_panel.visible)
	assert(not court.story_panel.intro_stage.market_stage.active and not is_instance_valid(court.story_panel.intro_stage.market_stage.actor))
	assert(fake.requests.all(func(req):return req.action=="open") and scene.snapshot.resources==resource_copy)
	scene._focus_own()
	await _settle()
	court._hud_pressed("tasks")
	await _settle()
	court.story_panel._start_intro()
	assert(court.story_panel.intro_stage.market_stage.active)
	var stage_after:Node=court.story_panel.intro_stage.market_stage
	fake.verified=false
	scene._signed_out()
	await _settle()
	assert(not is_instance_valid(stage_after) or (not stage_after.active and not is_instance_valid(stage_after.actor)))
	assert(fake.requests.all(func(req):return req.action=="open"))
	print("PASS optional actual market scene: safe lane, approved camera basis, bilingual speaking gestures, exact return and navigation cleanup, no new requests/state")
	quit()
