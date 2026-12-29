extends SceneTree
## Exercise new gestures and real imported building picking in the strategy scene.
func _initialize() -> void:
	call_deferred("_run")

func _at(scene: Node3D,point:Vector3,zoom:float,heading:float,elevation:float) -> void:
	scene.focus=point
	scene.desired_focus=point
	scene.distance=zoom
	scene.desired_distance=zoom
	scene.yaw=heading
	scene.camera_yaw=heading
	scene.pitch=elevation
	scene.camera_pitch=elevation
	scene._sync_camera(1)

func _run() -> void:
	var scene=load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	assert(not scene.orbit_touch)
	var screen:Vector2=root.get_visible_rect().get_center()
	# A touch drag pans freely without changing yaw or switching a mode.
	_at(scene,Vector3(0,0,35),45,0,.85)
	var previous:Vector3=scene.desired_focus
	var touch:=InputEventScreenTouch.new()
	touch.index=0
	touch.position=screen
	touch.pressed=true
	root.push_input(touch,true)
	var drag:=InputEventScreenDrag.new()
	drag.index=0
	drag.relative=Vector2(180,-100)
	drag.position=touch.position+drag.relative
	root.push_input(drag,true)
	assert(scene.desired_focus.distance_to(previous)>4)
	assert(is_equal_approx(scene.yaw,0))
	touch.position=drag.position
	touch.pressed=false
	root.push_input(touch,true)
	assert(scene.fingers.is_empty())
	assert(scene.selected==-1)
	# Captured world drag crosses into a header overlay before release.
	touch.pressed=true
	touch.position=screen
	root.push_input(touch,true)
	drag.position=Vector2(screen.x,50)
	drag.relative=drag.position-touch.position
	root.push_input(drag,true)
	touch.pressed=false
	touch.position=drag.position
	root.push_input(touch,true)
	assert(scene.fingers.is_empty() and scene.selected==-1)
	# Zoom preserves a particular market ground point under an off-center
	# pinch, not merely the original global camera focus.
	_at(scene,Vector3(0,0,32),35,.4,.78)
	var center:=screen+Vector2(70,40)
	var anchor:Vector3=scene._ground_at(center,scene._desired_pose())
	assert(anchor.is_finite())
	assert(scene.camera.unproject_position(anchor).distance_to(center)<.1)
	scene.fingers={0:center+Vector2(-80,0),1:center+Vector2(80,0)}
	scene._reset_gesture()
	scene.fingers={0:center+Vector2(-125,0),1:center+Vector2(125,0)}
	scene._update_gesture()
	assert(scene.desired_distance<35)
	var anchored:Vector3=scene._ground_at(center,scene._desired_pose())
	assert(anchor.distance_to(anchored)<.01)
	scene._sync_camera(1)
	assert(scene.camera.unproject_position(anchor).distance_to(center)<.1)
	scene.fingers.clear()
	scene._reset_gesture()
	# A real close view at market street level and full-map overview.
	_at(scene,Vector3(0,0,32),20,0,.36)
	scene._zoom(.1)
	scene._sync_camera(1)
	assert(scene.desired_distance==scene.ZOOM_MIN)
	assert(scene.camera.position.distance_to(scene.focus)<4.0)
	assert(scene.camera.position.y>=scene.EYE_HEIGHT_MIN)
	_at(scene,Vector3.ZERO,scene.ZOOM_MAX,PI*.25,1.55)
	for i in [0,9,90,99]:
		var at:Vector3=scene.lots[i].position
		var projected:Vector2=scene.camera.unproject_position(at)
		assert(root.get_visible_rect().has_point(projected))
		scene._pick(projected)
		assert(scene.selected==i)
	# Rotate through four cardinal angles and actually tap the roof of an
	# imported fortress on both sides of the avenue, not synthetic boxes.
	for i in [0,99]:
		scene.lots[i].tier=5
		scene._build_plot(i)
		var residence:Node3D=scene.lots[i].residence
		var bounds:AABB=scene.home_bounds_by_tier[5]
		var world_center:Vector3=residence.to_global(bounds.get_center())
		for heading in [0.,PI*.5,PI,PI*1.5]:
			_at(scene,scene.lots[i].position,22,heading,.95)
			scene._pick(scene.camera.unproject_position(world_center))
			assert(scene.selected==i)
			assert(scene.selected_landmark.is_empty())
		scene.lots[i].tier=0
		scene._build_plot(i)
	# System residences, market stalls, and the palace have distinct read-only
	# landmark selection and cannot reuse the player's upgrade action.
	for kind in ["resident","market","palace"]:
		var item:Dictionary={}
		for landmark:Dictionary in scene.landmarks:
			if landmark.kind==kind:
				item=landmark
				break
		assert(not item.is_empty())
		var node:Node3D=item.node
		var box:AABB=item.bounds
		var at:Vector3=node.to_global(box.get_center())
		_at(scene,node.global_position,32,0,1.48)
		scene._pick(scene.camera.unproject_position(at))
		assert(scene.selected==-1 and scene.selected_landmark.kind==kind)
		assert(not scene.upgrade_button.visible and scene.landmark_focus_button.visible)
		scene._focus_landmark()
		assert(scene.desired_focus.distance_to(node.global_position)<.1)
	# Camera may stand within the palace courtyard, but never a solid
	# palace volume, and nearby market clicks aren't swallowed by the
	# courtyard's broad selection envelope.
	var palace:Dictionary={}
	for landmark:Dictionary in scene.landmarks:
		if landmark.kind=="palace":
			palace=landmark
			break
	assert(not palace.is_empty() and not palace.collision_bounds.is_empty())
	_at(scene,Vector3(0,0,8),3,0,.25)
	assert(palace.bounds.has_point(palace.node.to_local(scene.camera.position)))
	for mass:AABB in palace.collision_bounds:
		assert(not mass.has_point(palace.node.to_local(scene.camera.position)))
	_at(scene,Vector3(0,0,-4),3,0,.25)
	for mass:AABB in palace.collision_bounds:
		assert(not mass.has_point(palace.node.to_local(scene.camera.position)))
	# Selection of a real plot afterwards restores the normal build control.
	_at(scene,scene.lots[0].position,30,0,1.48)
	scene._pick(scene.camera.unproject_position(scene.lots[0].position))
	assert(scene.selected==0)
	assert(scene.selected_landmark.is_empty() and scene.upgrade_button.visible)
	print("PASS one-finger free map travel, anchored off-centre market pinch, close market eye height, all four map corners, 360-degree fortress selection and independent palace/market/resident selection")
	quit()
