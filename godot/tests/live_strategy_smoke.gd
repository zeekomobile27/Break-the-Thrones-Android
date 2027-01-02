extends SceneTree
## Offline test only: inject a server-shaped contract to verify UI rendering,
## never exporting this harness or labeling it a live Firebase test.
func _initialize() -> void:
	call_deferred("_run")
func _tap_quality(button:Button)->void:
	var screen_pos:Vector2=root.get_final_transform()*button.get_global_rect().get_center()
	for pressed in [true,false]:
		var e:=InputEventMouseButton.new()
		e.button_index=MOUSE_BUTTON_LEFT
		e.position=screen_pos
		e.global_position=screen_pos
		e.pressed=pressed
		root.push_input(e)

func _run() -> void:
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	scene._render_quality_preference_path="user://lotv_quality_smoke_%d.cfg"%OS.get_process_id()
	root.add_child(scene)
	await process_frame
	assert(scene.get_script()!=null)
	assert(scene.visual_review_mode==false)
	assert(scene.world_ready==false)
	assert(scene.npc_homes.size()==20)
	assert(scene.lots.size()==100 and scene.relocation_plots.size()==80)
	assert(scene.CASTLE_APPEARANCE.stage_for(10)==scene.CASTLE_APPEARANCE.STAGE_FULL)
	for lot in scene.lots:
		assert(lot.tier==0)
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"Test Household","homeTier":1,"farmTier":0,"expanded":false}
	var price:={"gold":10,"wood":10,"stone":10,"marble":0}
	var data:={"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":1,"memberCount":1,"ownSeat":44,"ownRevision":1,"resources":{"gold":500,"wood":400,"stone":400,"marble":80},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price}}
	assert(scene._valid_snapshot(data))
	var wrong_capacity:Dictionary=data.duplicate(true)
	wrong_capacity.capacity=200
	assert(not scene._valid_snapshot(wrong_capacity))
	var wrong_plots:Dictionary=data.duplicate(true)
	wrong_plots.plots.resize(180)
	assert(not scene._valid_snapshot(wrong_plots))
	scene._strategy_ready(data)
	assert(scene.world_ready and scene.own_seat==44)
	assert(scene.lots[44].tier==1)
	assert(scene.lots[43].tier==0)
	# Native pixels by default. UI quality changes only the root 3D scale;
	# both real scenes and a fresh preferences read share the same choice.
	assert(scene.render_quality_mode=="high")
	assert(scene._render_quality_caption("ar").contains("80%") and scene._render_quality_caption("en")=="Graphics: High (80%)")
	scene._apply_mobile_render_budget(true)
	assert(is_equal_approx(root.scaling_3d_scale,0.8))
	var quality_ui_rect:=root.get_visible_rect()
	var fixed:Control=scene.private_court
	fixed._hud_pressed("settings")
	await process_frame
	assert(fixed.modal_buttons.quality.visible and fixed.modal.get_global_rect().encloses(fixed.modal_buttons.quality.get_global_rect()))
	assert(fixed.modal_buttons.quality.text==scene._render_quality_caption(scene.language))
	var old_camera:Transform3D=fixed.estate_camera.global_transform
	_tap_quality(fixed.modal_buttons.quality)
	assert(fixed.modal_buttons.quality.disabled and scene.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8))
	assert(fixed.estate_camera.global_transform==old_camera and root.get_visible_rect()==quality_ui_rect)
	assert(fixed.modal_buttons.quality.text==scene._render_quality_caption(scene.language))
	scene._load_render_quality()
	assert(scene.render_quality_mode=="high")
	fixed._close_modal()
	scene._show_village()
	await process_frame
	var outdoor:Control=scene.outdoor_royal_hud
	outdoor._pressed("settings")
	await process_frame
	assert(outdoor.modal.get_global_rect().encloses(outdoor.modal_buttons.quality.get_global_rect()))
	assert(outdoor.modal_buttons.quality.visible and outdoor.modal_buttons.quality.text==scene._render_quality_caption(scene.language))
	old_camera=scene.camera.global_transform
	_tap_quality(outdoor.modal_buttons.quality)
	assert(outdoor.modal_buttons.quality.disabled and scene.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8))
	assert(scene.camera.global_transform==old_camera and root.get_visible_rect()==quality_ui_rect)
	_tap_quality(outdoor.modal_buttons.quality)
	assert(scene.render_quality_mode=="high" and is_equal_approx(root.scaling_3d_scale,0.8))
	outdoor.hide_modal()
	var cfg:=ConfigFile.new()
	cfg.set_value("graphics","quality","smooth")
	assert(cfg.save(scene._render_quality_preference_path)==OK)
	scene._load_render_quality()
	assert(scene.render_quality_mode=="high")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(scene._render_quality_preference_path))
	scene._focus_own()
	await process_frame
	assert(scene.private_view and is_equal_approx(root.scaling_3d_scale,0.8))
	print("PASS 80% world rendering, native UI, real private/outdoor single high quality, old low preference migration, camera/UI unchanged")
	# An unverified client must not apply a local upgrade.
	scene.session.verified=false
	scene._request_upgrade()
	await process_frame
	assert(scene.lots[44].tier==1)
	# Simulate server receipt only in the test harness and check actual tier 5 geometry.
	plots[44].homeTier=5
	plots[44].expanded=true
	plots[44].farmTier=3
	data.ownRevision=5
	data.revision=5
	scene._strategy_ready(data)
	assert(scene.lots[44].tier==5 and scene.lots[44].expanded and scene.lots[44].farmTier==3)
	assert(scene.lots[44].visual.get_child_count()>1)
	# Production transition must restore the original outdoor input path and
	# put the owner's real castle in front of the camera, not the public palace.
	assert(scene.private_view)
	scene._show_village()
	await process_frame
	assert(scene.camera.current and not scene.private_view)
	assert(scene.outdoor_royal_hud.is_visible_in_tree())
	assert(scene.outdoor_royal_hud.resources.gold==500 and scene.outdoor_royal_hud.member_count==1)
	assert(not scene.title_label.is_visible_in_tree() and not scene.resource_label.is_visible_in_tree())
	assert(scene.focus.distance_to(scene.lots[44].position)<.01)
	assert(scene.camera.position.distance_to(scene.focus)<25.0)
	assert(scene.yaw==scene.VILLAGE_YAW and scene.pitch==scene.VILLAGE_PITCH)
	var center:Vector2=root.get_visible_rect().get_center()
	var before:Vector3=scene.desired_focus
	var first:=InputEventScreenTouch.new()
	first.index=0
	first.position=center
	first.pressed=true
	root.push_input(first,true)
	assert(scene.fingers.size()==1)
	var drag:=InputEventScreenDrag.new()
	drag.index=0
	drag.relative=Vector2(70,-35)
	drag.position=center+drag.relative
	root.push_input(drag,true)
	assert(scene.desired_focus.distance_to(before)>.1)
	first.position=drag.position
	first.pressed=false
	root.push_input(first,true)
	assert(scene.fingers.is_empty())
	# A new two-finger gesture must change the outdoor zoom while retaining the
	# approved fixed angle. Use production input events, not direct calls.
	scene._stop_camera_motion()
	scene._sync_camera(1.0)
	var zoom:float=scene.desired_distance
	first.position=center+Vector2(-40,0)
	first.pressed=true
	root.push_input(first,true)
	var second:=InputEventScreenTouch.new()
	second.index=1
	second.pressed=true
	second.position=center+Vector2(40,0)
	root.push_input(second,true)
	assert(scene.fingers.size()==2)
	drag.position=center+Vector2(-70,0)
	drag.relative=Vector2(-30,0)
	root.push_input(drag,true)
	var spread:=InputEventScreenDrag.new()
	spread.index=1
	spread.position=center+Vector2(70,0)
	spread.relative=Vector2(30,0)
	root.push_input(spread,true)
	scene._update_gesture()
	assert(scene.desired_distance<zoom)
	second.position=spread.position
	second.pressed=false
	root.push_input(second,true)
	first.position=drag.position
	first.pressed=false
	root.push_input(first,true)
	assert(scene.fingers.is_empty())
	print("PASS real live-scene return focuses owner castle and restores outdoor pan/pinch gesture")
	# Future relocation sites are an independent visual reserve, not new
	# seats. Real tap opens information only, never construction or moves.
	assert(scene.snapshot.capacity==100 and scene.snapshot.plots.size()==100)
	assert(scene.title_label.text.contains("200") and scene.title_label.text.contains("80"))
	var reserve:Vector3=scene.relocation_plots[79]
	scene.desired_focus=reserve
	scene.desired_distance=scene.ZOOM_MIN
	scene._sync_camera(1.0)
	scene._pick(scene.camera.unproject_position(reserve+Vector3(0,.08,0)))
	assert(scene.selected==-1 and scene.selected_landmark.kind=="relocation" and scene.selected_landmark.index==79)
	assert(scene.outdoor_arc.is_open() and not scene.panel.visible)
	assert(scene.outdoor_arc._actions.map(func(a):return a.id)==["details","move"])
	var details_rect:Rect2=scene.outdoor_arc.layout_boxes[0]
	first.position=details_rect.get_center()
	first.pressed=true
	root.push_input(first,true)
	first.pressed=false
	root.push_input(first,true)
	assert(not scene.outdoor_arc.is_open() and scene.panel.visible)
	assert(scene.info.text.contains("80") or scene.info.text.contains("احتياط"))
	assert(not scene.upgrade_button.visible and not scene.expand_button.visible and not scene.farm_button.visible)
	for action in ["build","upgrade","expand","farm","relocate"]:
		scene._request_action(action)
		assert(scene.pending_action.is_empty() and not scene.request_busy)
	assert(scene.lots[44].tier==5 and scene.snapshot.capacity==100)
	scene._clear_outdoor_selection()
	assert(not scene.panel.visible and scene.selected_landmark.is_empty())
	print("PASS live 100-player schema unchanged, 80 reserve sites visual-only; actual tap cannot send any build/upgrade/relocation request")
	# Palace is a shared building, not an authenticated player's parcel.
	var palace:Dictionary={}
	for landmark in scene.landmarks:
		if landmark.kind=="palace":
			palace=landmark
			break
	assert(not palace.is_empty())
	scene.desired_focus=palace.node.position
	scene.desired_distance=45.0
	scene._sync_camera(1.0)
	scene._select_landmark(palace)
	assert(scene.selected==-1 and not scene.selected_landmark.is_empty())
	assert(not scene.upgrade_button.visible and not scene.expand_button.visible and not scene.farm_button.visible)
	scene._request_action("upgrade")
	assert(scene.pending_action.is_empty() and scene.lots[44].tier==5)
	assert(scene.outdoor_arc.is_open() and not scene.panel.visible)
	scene.outdoor_arc._dismiss()
	assert(scene.selected==-1 and scene.selected_landmark.is_empty() and not scene.panel.visible)
	scene.desired_focus=scene.lots[44].position
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	scene._select(44)
	assert(scene.outdoor_arc.is_open() and not scene.panel.visible)
	assert(scene.outdoor_arc._actions.map(func(a):return a.id)==["details","castle"])
	scene.outdoor_arc._dismiss()
	scene.outdoor_royal_hud._pressed("settings")
	assert(scene.outdoor_royal_hud.modal.visible)
	var old_lang:String=scene.language
	scene.outdoor_royal_hud._modal_pressed("lang")
	assert(scene.language!=old_lang)
	scene.outdoor_royal_hud.hide_modal()
	scene.outdoor_royal_hud._pressed("castle")
	assert(scene.private_view and not scene.outdoor_royal_hud.is_visible_in_tree())
	scene._show_village()
	assert(not scene.outdoor_arc.is_open() and scene.outdoor_royal_hud.is_visible_in_tree())
	print("PASS palace selection is informational; player plot actions remain isolated")
	scene._signed_out()
	assert(not scene.world_ready and scene.lots[44].tier==0 and scene.account_layer.visible)
	print("PASS production strategy login gate, server-only land changes, five home models, expansion/farm presentation and logout")
	quit()
