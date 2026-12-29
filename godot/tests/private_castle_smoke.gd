extends SceneTree
## Test-only authoritative shaped receipts; no calls to production services.
func _initialize()->void:
	call_deferred("_run")

func _receipt(tier:int,farm:int,expanded:bool)->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Castle","homeTier":tier,"farmTier":farm,"expanded":expanded}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":tier,"memberCount":1,"ownSeat":44,"ownRevision":tier,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}

func _touch(index:int,pos:Vector2,pressed:bool)->void:
	var t:=InputEventScreenTouch.new()
	t.index=index
	t.position=pos
	t.pressed=pressed
	root.push_input(t,true)

func _drag(index:int,pos:Vector2,relative:Vector2)->void:
	var d:=InputEventScreenDrag.new()
	d.index=index
	d.position=pos
	d.relative=relative
	root.push_input(d,true)

func _tap_region(scene:Node3D,key:String)->void:
	scene.private_court.focus_region(key)
	var pt:Vector2=scene.private_court._point(scene.private_court.CENTERS[key])
	assert(scene.private_court.play_rect.has_point(pt))
	scene.private_court._tap(pt)
	assert(scene.private_selection==key and scene.private_court.modal.visible)

func _run()->void:
	var scene:Node3D=load("res://scenes/strategy/live_village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	assert(not scene.world_ready and not scene.private_view and not is_instance_valid(scene.private_court))
	var carried:VillageSession=scene.session
	scene._strategy_ready(_receipt(0,0,false))
	await process_frame
	var fixed:Control=scene.private_court
	assert(scene.private_view and fixed.is_visible_in_tree() and not scene.root_geometry.is_visible_in_tree() and not scene.village_hud.visible)
	assert(scene.own_seat==44 and scene.lots[44].tier==0)
	assert(fixed.loaded_tier==0 and fixed.loaded_farm==0 and not fixed.loaded_expanded)
	assert(fixed.resources=={"gold":500,"wood":400,"stone":400,"marble":80})
	assert(scene.lots[44].residence.get_child_count()>0 and scene.home_bounds_by_tier.has(0))
	assert(fixed.estate.visible and fixed.estate_camera.current and fixed.estate_camera.projection==Camera3D.PROJECTION_ORTHOGONAL)
	assert(fixed.estate.find_children("*","MeshInstance3D",true,false).size()>50)
	assert(fixed.estate.court_residents.size()>=3)
	var fixed_basis:Basis=fixed.estate_camera.global_basis
	var start_position:Vector3=fixed.estate_camera.global_position
	assert(fixed.buttons.size()==14 and fixed.atlas.size()>=18)
	var before_pan:Vector2=fixed.pan
	var before_heading:float=scene.yaw
	var before_pitch:float=scene.pitch
	var button_pos:Vector2=fixed.buttons.village.position
	var center:Vector2=fixed.play_rect.get_center()
	_touch(0,center,true)
	_drag(0,center+Vector2(-45,-70),Vector2(-45,-70))
	_touch(0,center+Vector2(-45,-70),false)
	assert(fixed.pan.x<before_pan.x and fixed.pan.y<before_pan.y)
	assert(fixed.estate_camera.global_position.distance_to(start_position)>0.1)
	assert(fixed_basis.is_equal_approx(fixed.estate_camera.global_basis))
	assert(fixed.buttons.village.position==button_pos)
	assert(scene.yaw==before_heading and scene.pitch==before_pitch and scene.fingers.is_empty())
	assert(scene.private_selection=="")
	var after_pan:Vector2=fixed.pan
	_touch(0,center,true)
	_drag(0,center+Vector2(30,35),Vector2(30,35))
	_touch(0,center+Vector2(30,35),false)
	assert(fixed.pan.x>after_pan.x and fixed.pan.y>after_pan.y)
	# Multi-touch has no rotate, tilt or accidental action; scene panning only.
	var prior:Vector2=fixed.pan
	_touch(0,center,true)
	_touch(1,center+Vector2(55,0),true)
	_drag(0,center+Vector2(-20,40),Vector2(-20,40))
	_drag(1,center+Vector2(90,-40),Vector2(35,-40))
	_touch(1,center+Vector2(90,-40),false)
	_touch(0,center+Vector2(-20,40),false)
	assert(fixed.pan==prior and scene.yaw==before_heading and scene.pitch==before_pitch)
	assert(scene.private_selection=="")
	for button in scene.find_children("*","Button",true,false):
		assert(button.text not in ["↶","↷","+","−","↑","↓","العليا","Top","تحريك ✓","Pan ✓","دوران ✓","Orbit ✓"])
	_tap_region(scene,"keep")
	assert(fixed.modal_buttons.upgrade.visible and not fixed.modal_buttons.upgrade.disabled)
	_tap_region(scene,"farm")
	assert(fixed.modal_buttons.farm.visible and fixed.modal_buttons.farm.disabled)
	_tap_region(scene,"mine")
	assert(not fixed.modal_buttons.upgrade.visible and not fixed.modal_buttons.expand.visible and not fixed.modal_buttons.farm.visible)
	scene._request_action("upgrade")
	assert(scene.pending_action.is_empty() and scene.lots[44].tier==0)
	# Receipt changes only, 3D exterior building remains real tier geometry.
	scene._strategy_ready(_receipt(1,0,false))
	assert(fixed.loaded_tier==1 and fixed.estate.keep_root.get_child_count()==1)
	assert(fixed.estate.keep_root.get_child(0).scene_file_path.ends_with("referenceprivatekeep1.glb"))
	var outside:Node3D=scene.lots[44].residence
	assert(outside.get_child(1).scene_file_path==scene.HOME_LEVELS[0].resource_path)
	# Architectural identity, not a different low-detail building: both
	# views instance exactly the same packed scene and mesh resources.
	var close_keep:Node3D=fixed.estate.keep_root.get_child(0)
	var distant_keep:Node3D=outside.get_child(1)
	assert(close_keep.scene_file_path==distant_keep.scene_file_path)
	var close_meshes:=close_keep.find_children("*","MeshInstance3D",true,false)
	var map_meshes:=distant_keep.find_children("*","MeshInstance3D",true,false)
	assert(close_meshes.size()==map_meshes.size() and not close_meshes.is_empty())
	for i in close_meshes.size():
		assert(close_meshes[i].mesh==map_meshes[i].mesh)
	assert(distant_keep.scale.is_equal_approx(Vector3.ONE*.62))
	var first_width:float=scene.home_bounds_by_tier[1].size.x
	scene._strategy_ready(_receipt(5,3,true))
	assert(scene.private_view and scene.session==carried and fixed.loaded_tier==5)
	assert(scene.lots[44].residence.get_child(1).scene_file_path==scene.HOME_LEVELS[4].resource_path)
	assert(scene.home_bounds_by_tier[5].size.x>first_width)
	assert(fixed.loaded_farm==3 and fixed.loaded_expanded)
	assert(fixed.estate.loaded_tier==5 and fixed.estate.crop_root.get_child_count()>0)
	assert(fixed.estate.keep_root.get_child(0).scene_file_path.ends_with("referenceprivatekeep5.glb"))
	assert(fixed.estate.keep_root.get_child(0).scene_file_path==scene.lots[44].residence.get_child(1).scene_file_path)
	var outer_bounds:AABB=scene.home_bounds_by_tier[5]
	assert(outer_bounds.size.x<12.4 and outer_bounds.size.z<11.0)
	print("PASS private and outdoor castles share the same packed geometry and imported meshes, fitting parcel")
	_tap_region(scene,"farm")
	assert(fixed.modal_buttons.farm.visible and fixed.modal_buttons.farm.disabled)
	scene.language="en"
	scene._update_info()
	assert(fixed.language=="en" and "Farms" in fixed.modal_detail.text)
	fixed._hud_pressed("heroes")
	assert("Not available" in fixed.modal_detail.text and not fixed.modal_buttons.upgrade.visible)
	scene._show_village()
	assert(not scene.private_view and scene.root_geometry.is_visible_in_tree() and not fixed.is_visible_in_tree() and scene.village_hud.visible)
	assert(scene.session==carried and scene.camera.current and not fixed.estate.visible)
	assert(scene.lots.size()==100 and scene.npc_homes.size()==20 and is_instance_valid(scene.royal_palace))
	scene._focus_own()
	assert(scene.private_view and scene.session==carried and fixed.loaded_tier==5)
	_tap_region(scene,"gate")
	fixed._modal_pressed("village")
	assert(not scene.private_view and scene.session==carried)
	scene._signed_out()
	assert(not scene.world_ready and not scene.private_view and not fixed.is_visible_in_tree())
	print("PASS fixed-perspective authenticated 3D castle, drag on both axes, no rotate, fixed illustrated HUD, authoritative receipts and same-session return to 3D village")
	quit()
