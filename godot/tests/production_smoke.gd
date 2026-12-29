extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	root.size = Vector2i(720,1280)
	await process_frame
	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	# Test only UI and actual 3D scene instantiation; no Firebase request or fabricated live session.
	assert(scene.world.layout.get("sceneRevision") == "lotv-village-001-8ff575a7c86f")
	assert(scene.world.doors.size() == 4)
	assert(scene.npcs.size() == 3)
	assert(scene.home_labels.size() == 4)
	assert(not scene.session.is_joined)
	assert(not scene.game_active)
	assert(scene.ui.state == "login")
	var visual = scene.npcs[0].visual
	assert(visual._animation != null)
	assert(not visual._idle.is_empty() and not visual._walk.is_empty() and not visual._run.is_empty())
	visual.set_motion(1.65)
	assert("Walk" in String(visual._animation.current_animation))
	visual.set_motion(3.4)
	assert("Run" in String(visual._animation.current_animation))
	scene.world.set_door_open(0,true)
	assert(scene.world.doors[0].opened)
	scene.world.set_door_open(0,false)
	assert(not scene.world.doors[0].opened)
	scene.ui.language = "ar"
	scene.ui.show_login()
	assert(scene.ui.t("عربي","English") == "عربي")
	scene.ui.toggle_language()
	assert(scene.ui.t("عربي","English") == "English")
	assert(scene.ui.root.layout_direction == Control.LAYOUT_DIRECTION_LTR)
	scene.ui.toggle_language()
	assert(scene.ui.root.layout_direction == Control.LAYOUT_DIRECTION_RTL)
	scene.ui.show_creation()
	assert(scene.ui.crest.item_count == 4)
	assert(scene.ui.outfit_choice.item_count == 3)
	await process_frame
	_assert_modal_inside_screen(scene.ui)
	# Exercise portrait HUD / camera / touch through the real scene's methods.
	# No Firebase account is used; this is an isolated layout fixture, not an online session.
	assert(ProjectSettings.get_setting("display/window/handheld/orientation") == 1)
	assert(ProjectSettings.get_setting("display/window/size/viewport_width") < ProjectSettings.get_setting("display/window/size/viewport_height"))
	assert(root.get_visible_rect().size.x < root.get_visible_rect().size.y)
	scene.on_joined({"ownSeat":0,"familyName":"الهلال","playerName":"مسافر","occupants":[]},Vector3(0,0,0))
	assert(not scene.session.is_joined)
	for lang in ["ar","en"]:
		root.size = Vector2i(720,1280) if lang == "ar" else Vector2i(720,1600)
		await process_frame
		scene.ui.language = lang
		scene.ui._apply_direction()
		scene.ui.show_world()
		await process_frame
		await process_frame
		var safe: Rect2 = scene.ui._safe_rect
		var run: Rect2 = scene.ui.run_button.get_global_rect()
		var top: Rect2 = scene.ui.top_panel.get_global_rect()
		var joy: Vector2 = scene.ui.joystick_center()
		assert(top.encloses(scene.ui.wardrobe_button.get_global_rect()), "Wardrobe fits near Quality")
		assert(scene.ui.blocks_world_touch(scene.ui.wardrobe_button.get_global_rect().get_center()))
		assert(run.get_center().x > safe.get_center().x, "Run must remain on physical right in both languages")
		assert(joy.x < safe.get_center().x)
		assert(not run.intersects(Rect2(joy-Vector2(90,90),Vector2(180,180))), "Run must not overlap the joystick")
		assert(safe.encloses(run) and safe.encloses(top), "HUD must stay within portrait safe bounds")
		assert(scene.ui.blocks_world_touch(run.get_center()))
		assert(scene.ui.blocks_world_touch(top.get_center()))
		assert(not scene.ui.blocks_world_touch(joy) and scene.ui.is_joystick_touch(joy))
		# Every quarter-turn and intermediate angle must preserve camera-relative motion.
		for yaw in [0.0,PI/4,PI/2,PI,3*PI/2]:
			scene.camera.position = Vector3(0,2.0,-4.0).rotated(Vector3.UP,yaw)
			scene.camera.look_at(Vector3(0,0.8,0))
			var basis: Basis = scene.camera.global_transform.basis
			var right: Vector3 = scene.camera_relative_direction(Vector2.RIGHT,basis)
			var left: Vector3 = scene.camera_relative_direction(Vector2.LEFT,basis)
			var forward: Vector3 = scene.camera_relative_direction(Vector2(0,1),basis)
			var back: Vector3 = scene.camera_relative_direction(Vector2(0,-1),basis)
			assert(right.dot(basis.x) > 0.99 and left.dot(basis.x) < -0.99)
			assert(forward.dot(-basis.z) > 0.90 and back.dot(-basis.z) < -0.90)
			var projected: Vector2 = scene.camera.unproject_position(Vector3.ZERO)
			assert(scene.camera.unproject_position(right*0.25).x > projected.x)
			assert(scene.camera.unproject_position(left*0.25).x < projected.x)
			assert(scene.camera.unproject_position(forward*0.25).y < projected.y)
			assert(scene.camera.unproject_position(back*0.25).y > projected.y)
			assert(scene.camera_relative_direction(Vector2(1,1),basis).length() <= 1.001)
		for vector in [Vector2.RIGHT,Vector2.LEFT,Vector2.UP,Vector2.DOWN]:
			var down := InputEventScreenTouch.new()
			down.index = 0
			down.position = joy
			down.pressed = true
			scene._input(down)
			assert(scene.move_touch == 0)
			var drag := InputEventScreenDrag.new()
			drag.index = 0
			drag.position = joy+vector*76.0
			scene._input(drag)
			assert(scene.movement.is_equal_approx(Vector2(vector.x,-vector.y)))
			down.pressed = false
			scene._input(down)
			assert(scene.move_touch == -1 and scene.movement == Vector2.ZERO)
		var button_touch := InputEventScreenTouch.new()
		button_touch.index = 0
		button_touch.position = run.get_center()
		button_touch.pressed = true
		scene._input(button_touch)
		assert(scene.move_touch == -1 and scene.look_touch == -1)
		var free_touch := InputEventScreenTouch.new()
		free_touch.index = 1
		free_touch.position = safe.get_center()
		free_touch.pressed = true
		scene._input(free_touch)
		assert(scene.look_touch == 1 and scene.move_touch == -1)
		var orbit := InputEventScreenDrag.new()
		orbit.index = 1
		orbit.position = free_touch.position + Vector2(80,0)
		orbit.relative = Vector2(80,0)
		var prior_yaw: float = scene.camera_yaw
		scene._input(orbit)
		assert(not is_equal_approx(scene.camera_yaw,prior_yaw))
		var second_touch := InputEventScreenTouch.new()
		second_touch.index = 2
		second_touch.position = orbit.position+Vector2(100,0)
		second_touch.pressed = true
		scene._input(second_touch)
		assert(scene.zoom_touch == 2)
		var pinch := InputEventScreenDrag.new()
		pinch.index = 2
		pinch.position = second_touch.position+Vector2(40,0)
		var before_zoom: float = scene.camera_distance
		scene._input(pinch)
		assert(scene.camera_distance < before_zoom)
		second_touch.pressed = false
		scene._input(second_touch)
		free_touch.pressed = false
		scene._input(free_touch)
		assert(scene.look_touch == -1 and scene.zoom_touch == -1)
		var before: Dictionary = scene.membership.duplicate(true)
		scene.ui.show_wardrobe(-1)
		await process_frame
		await process_frame
		_assert_modal_inside_screen(scene.ui)
		assert(scene.ui._wardrobe_choices.size() == 3)
		assert(is_instance_valid(scene.ui.wardrobe_preview))
		assert(scene.ui.wardrobe_preview.get_viewport() is SubViewport)
		scene.ui._select_outfit(2)
		assert(scene.ui._wardrobe_selected == 2 and not scene.ui._wardrobe_apply.disabled)
		assert(scene.membership == before and not scene.session.is_joined)
		scene.ui.wardrobe_saving(true)
		assert(scene.ui._wardrobe_apply.disabled and scene.ui._wardrobe_cancel.disabled)
		scene.ui.wardrobe_saving(false,"test")
		assert(not scene.ui._wardrobe_apply.disabled)
		scene.on_close_wardrobe()
		assert(scene.ui.state == "world" and scene.membership == before)
	# Validate unoccluded full-body portrait framing at the ordinary village center.
	scene.avatar.position = Vector3(0,0,0)
	scene.camera_yaw = 0.0
	scene.camera_pitch = scene.CAMERA_DEFAULT_PITCH
	scene.camera_distance = scene.CAMERA_DEFAULT_DISTANCE
	scene.actual_camera_distance = scene.camera_distance
	scene.camera_pivot = scene.avatar.position+Vector3(0,scene.CAMERA_PIVOT_HEIGHT,0)
	scene._update_camera(1.0)
	var visible: Rect2 = scene.get_viewport().get_visible_rect()
	assert(visible.has_point(scene.camera.unproject_position(scene.avatar.position)))
	assert(visible.has_point(scene.camera.unproject_position(scene.avatar.position+Vector3(0,1.85,0))))
	# All four real server spawn coordinates have camera clearance without the
	# character's head/feet clipping out of the portrait frame.
	root.size = Vector2i(720,1280)
	await process_frame
	for seat in range(4):
		scene.camera_distance = scene.CAMERA_DEFAULT_DISTANCE
		scene.on_joined({"ownSeat":seat,"familyName":"test","playerName":"test","occupants":[]},scene.world.get_spawn(seat))
		await physics_frame
		await process_frame
		visible = scene.get_viewport().get_visible_rect()
		assert(scene.actual_camera_distance > 1.8)
		assert(visible.has_point(scene.camera.unproject_position(scene.avatar.position)))
		assert(visible.has_point(scene.camera.unproject_position(scene.avatar.position+Vector3(0,1.85,0))))
	assert(scene._quality_mode == 1 and Engine.max_fps == 60)
	scene.on_quality()
	assert(scene._quality_mode == 2 and Engine.max_fps == 60)
	scene.on_quality()
	assert(scene._quality_mode == 0 and Engine.max_fps == 30)
	scene.on_quality()
	assert(scene._quality_mode == 1 and Engine.max_fps == 60)
	scene.on_signed_out()
	scene.ui.show_login()
	await process_frame
	_assert_modal_inside_screen(scene.ui)
	print("PASS portrait orientation, safe-area HUD in Arabic/English, screen-relative joystick at all tested yaw angles, touch release, orbit/pinch, all four spawn framings, quality modes and GUI hit regions")
	var prior := {"regionId":"region-0001","villageId":"village-00001","ownFamilyId":"family-test","ownSeat":0,"playerName":"test","familyName":"test","face":"face01","crest":"palm","language":"en","hair":"hair01","clothing":"robe01","occupants":[{"hair":"hair01","clothing":"robe01"},null,null,null]}
	var confirmed := prior.duplicate(true)
	confirmed["hair"] = "hair03"
	confirmed["clothing"] = "robe03"
	confirmed["outfit"] = "outfit03"
	confirmed["occupants"][0] = {"hair":"hair03","clothing":"robe03"}
	assert(scene.session._valid_outfit_membership(confirmed,prior,"outfit03"))
	assert(not scene.session._valid_outfit_membership(prior,prior,"outfit03"))
	confirmed["clothing"] = "robe02"
	assert(not scene.session._valid_outfit_membership(confirmed,prior,"outfit03"))
	assert(scene.outfit_index(prior) == 0)
	prior["hair"] = "hair02"
	assert(scene.outfit_index(prior) == -1)
	print("PASS wardrobe preview, safe HUD, no writes on preview/cancel, server confirmation")
	print("PASS production scene, 4 doors, genuine animated avatar, 3 residents, Arabic/English, no offline session")
	quit()

func _assert_modal_inside_screen(ui: ValleyUI) -> void:
	assert(ui._safe_rect.encloses(ui.modal.get_global_rect()), "Portrait modal must stay inside safe display bounds")
