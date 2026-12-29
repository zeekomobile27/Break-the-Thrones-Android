extends SceneTree
## Test-only receipts; this harness never contacts the production server.
func _initialize()->void:
	call_deferred("_run")

func _receipt(tier:int,farm:int,expanded:bool)->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Castle","homeTier":tier,"farmTier":farm,"expanded":expanded}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":tier,"memberCount":1,"ownSeat":44,"ownRevision":tier,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}

func _tap_region(scene:Node3D,key:String)->void:
	var box:AABB=scene.private_court.regions[key]
	scene.desired_focus=box.get_center()
	scene.desired_focus.y=0
	scene.yaw=0
	scene.pitch=1.52
	scene.desired_distance=19.0
	scene._sync_camera(1)
	var point:Vector2=scene.camera.unproject_position(box.get_center())
	assert(root.get_visible_rect().has_point(point))
	scene._pick(point)
	assert(scene.private_selection==key)

func _run()->void:
	var scene:Node3D=load("res://scenes/strategy/live_village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	assert(not scene.world_ready and not scene.private_view and not is_instance_valid(scene.private_court))
	var carried:VillageSession=scene.session
	scene._strategy_ready(_receipt(0,0,false))
	assert(scene.private_view and scene.private_court.is_visible_in_tree() and not scene.root_geometry.is_visible_in_tree())
	assert(scene.own_seat==44 and scene.lots[44].tier==0)
	assert(scene.private_court.loaded_tier==0 and scene.private_court.keep_root.get_child_count()==0)
	assert(scene.private_court.crop_root.get_child_count()==0)
	assert(scene.lots[44].residence.get_child_count()>0 and scene.home_bounds_by_tier.has(0))
	assert(scene.private_court.water.mesh.get_surface_count()==1 and scene.private_court.regions.size()==5)
	assert(scene.game_environment.sky==scene.castle_sky)
	# The production private court accepts the same gestures, with a
	# courtyard-specific zoom limit and no camera-control buttons.
	var center:=root.get_visible_rect().get_center()
	var touch:=InputEventScreenTouch.new()
	touch.index=0
	touch.pressed=true
	touch.position=center
	root.push_input(touch,true)
	var drag:=InputEventScreenDrag.new()
	drag.index=0
	drag.relative=Vector2(120,25)
	drag.position=center+drag.relative
	var before:Vector3=scene.desired_focus
	root.push_input(drag,true)
	assert(scene.desired_focus.distance_to(before)>.3)
	touch.pressed=false
	touch.position=drag.position
	root.push_input(touch,true)
	assert(scene.fingers.is_empty() and scene.private_selection=="")
	# One-finger movement coasts only within the court and is stopped by
	# navigation. A zoom-out at any anchor is limited before projection.
	scene._stop_camera_motion()
	scene._zoom(200.0,center+Vector2(40,20))
	assert(is_equal_approx(scene.desired_distance,58.0))
	scene._focus_own()
	assert(not scene.pan_gliding)
	for button in scene.find_children("*","Button",true,false):
		assert(button.text not in ["↶","↷","+","−","↑","↓","العليا","Top","تحريك ✓","Pan ✓","دوران ✓","Orbit ✓"])
	_tap_region(scene,"keep")
	assert(scene.upgrade_button.visible and not scene.upgrade_button.disabled)
	_tap_region(scene,"farm")
	assert(scene.farm_button.visible and scene.farm_button.disabled)
	_tap_region(scene,"mine")
	assert(not scene.upgrade_button.visible and not scene.expand_button.visible and not scene.farm_button.visible)
	scene._request_action("upgrade")
	assert(scene.pending_action.is_empty() and scene.lots[44].tier==0)
	# The actual same keep model appears on the map and in its enlarged court.
	scene._strategy_ready(_receipt(1,0,false))
	assert(scene.private_court.keep_root.get_child_count()==1)
	assert(scene.private_court.keep_root.get_child(0).scene_file_path==scene.HOME_LEVELS[0].resource_path)
	var outside:Node3D=scene.lots[44].residence
	assert(outside.get_child(1).scene_file_path==scene.HOME_LEVELS[0].resource_path)
	var first_width:float=scene.home_bounds_by_tier[1].size.x
	# Verified receipt updates private and corresponding map castle and crops.
	scene._strategy_ready(_receipt(5,3,true))
	assert(scene.private_view and scene.session==carried)
	assert(scene.private_court.keep_root.get_child(0).scene_file_path==scene.HOME_LEVELS[4].resource_path)
	assert(scene.lots[44].residence.get_child(1).scene_file_path==scene.HOME_LEVELS[4].resource_path)
	assert(scene.home_bounds_by_tier[5].size.x>first_width)
	assert(scene.private_court.loaded_farm==3 and scene.private_court.loaded_expanded)
	assert(scene.private_court.crop_root.has_node("ServerFarmGrowth"))
	_tap_region(scene,"farm")
	assert(scene.farm_button.visible and scene.farm_button.disabled)
	scene.language="en"
	scene._update_info()
	assert("My castle" in scene.title_label.text and "Farms" in scene.info.text)
	scene._show_village()
	assert(not scene.private_view and scene.root_geometry.is_visible_in_tree() and not scene.private_court.is_visible_in_tree())
	assert(scene.game_environment.sky==scene.original_sky and scene.session==carried)
	assert(scene.lots.size()==100 and scene.npc_homes.size()==20 and is_instance_valid(scene.royal_palace))
	scene._focus_own()
	assert(scene.private_view and scene.session==carried and scene.private_court.loaded_tier==5)
	_tap_region(scene,"gate")
	scene._focus_landmark()
	assert(not scene.private_view and scene.session==carried)
	scene._signed_out()
	assert(not scene.world_ready and not scene.private_view and not scene.private_court.is_visible_in_tree())
	print("PASS authenticated private court default, level-zero foundation, unified map/interior keep, receipt-only farms and expansion, read-only mine, bilingual navigation, animated river and same-session village round trip")
	quit()
