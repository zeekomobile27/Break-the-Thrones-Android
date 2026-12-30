extends SceneTree
## Exercise new gestures and real imported building picking in the strategy scene.
func _initialize() -> void:
	call_deferred("_run")

func _at(scene: Node3D,point:Vector3,zoom:float,heading:float,elevation:float) -> void:
	scene._stop_camera_motion()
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
	root.size=Vector2i(720,1600)
	await process_frame
	var scene=load("res://scenes/strategy/village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	# No direction, zoom, elevation, or mode-switch buttons remain in the HUD.
	for node in scene.find_children("*","Button",true,false):
		assert(node.text not in ["↶","↷","+","−","↑","↓","العليا","Top","تحريك ✓","Pan ✓","دوران ✓","Orbit ✓"])
	assert(scene.gesture_hint.text.contains("بإصبعين"))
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
	assert(is_equal_approx(scene.yaw,scene.VILLAGE_YAW))
	# Stable vertical sign, including above the horizon where the old
	# ground-ray fallback reversed the drag direction. Ignore inconsistent
	# relative/event screen scales; use absolute logical pointer positions.
	var vertical:Vector3=scene._camera_pan_delta(Vector2(0,25),45.0)
	var away:Vector3=-Vector3(sin(scene.VILLAGE_YAW),0,cos(scene.VILLAGE_YAW))
	assert(vertical.dot(away)>0)
	var near_horizon:Vector3=scene._camera_pan_delta(Vector2(0,26),45.0)
	assert(near_horizon.dot(vertical)>0 and near_horizon.distance_to(vertical)<.2)
	touch.position=drag.position
	touch.pressed=false
	root.push_input(touch,true)
	assert(scene.fingers.is_empty())
	assert(scene.selected==-1)
	# A brief released swipe settles naturally; no animation overshoot or
	# movement survives once the bounded momentum has decayed.
	assert(scene.pan_gliding)
	var stopped_at:Vector3=scene.desired_focus
	var release_speed:float=scene.pan_velocity.length()
	scene._update_pan_glide(.08)
	assert(scene.desired_focus.distance_to(stopped_at)>.01)
	assert(scene.pan_velocity.length()<release_speed)
	for frame in 100:scene._update_pan_glide(.016)
	assert(not scene.pan_gliding)
	var settled:Vector3=scene.desired_focus
	scene._update_pan_glide(1.0)
	assert(scene.desired_focus.is_equal_approx(settled))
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
	# A second pointer landing on the language-button overlay joins the
	# current world gesture; it must not change language or activate the UI.
	_at(scene,Vector3(0,0,32),35,.4,.78)
	var old_language:String=scene.language
	touch.index=0
	touch.position=screen
	touch.pressed=true
	root.push_input(touch,true)
	var overlay:Button=null
	for node in scene.find_children("*","Button",true,false):
		if node.text=="AR/EN":overlay=node
	assert(overlay!=null)
	var second:=InputEventScreenTouch.new()
	second.index=1
	second.pressed=true
	second.position=overlay.get_global_rect().get_center()
	root.push_input(second,true)
	assert(scene.fingers.size()==2)
	second.pressed=false
	root.push_input(second,true)
	touch.pressed=false
	root.push_input(touch,true)
	assert(scene.fingers.is_empty() and scene.language==old_language and scene.selected==-1)
	# Zoom preserves a particular market ground point under an off-center
	# pinch, not merely the original global camera focus.
	_at(scene,Vector3(0,0,32),35,.4,.78)
	var center:=screen+Vector2(70,40)
	var anchor:Vector3=scene._ground_at(center,scene._desired_pose())
	assert(anchor.is_finite())
	assert(scene.camera.unproject_position(anchor).distance_to(center)<.1)
	# Real two-pointer events instead of assigning the finger map by hand.
	var a:=InputEventScreenTouch.new()
	a.index=0
	a.pressed=true
	a.position=center+Vector2(-80,0)
	var b:=InputEventScreenTouch.new()
	b.index=1
	b.pressed=true
	b.position=center+Vector2(80,0)
	root.push_input(a,true)
	root.push_input(b,true)
	assert(scene.fingers.size()==2)
	var da:=InputEventScreenDrag.new()
	da.index=0
	da.position=center+Vector2(-125,0)
	da.relative=da.position-a.position
	var db:=InputEventScreenDrag.new()
	db.index=1
	db.position=center+Vector2(125,0)
	db.relative=db.position-b.position
	root.push_input(da,true)
	root.push_input(db,true)
	scene._update_gesture()
	assert(scene.desired_distance<35)
	var anchored:Vector3=scene._ground_at(center,scene._desired_pose())
	assert(anchor.distance_to(anchored)<.01)
	scene._sync_camera(1)
	assert(scene.camera.unproject_position(anchor).distance_to(center)<.1)
	# Twist around the same center then move both fingers vertically.
	# Neither action may rotate or tilt; vertical movement pans the map.
	var yaw_before:float=scene.yaw
	var previous_a:=da.position
	var previous_b:=db.position
	da.position=center+Vector2(-125,0).rotated(.35)
	da.relative=da.position-previous_a
	db.position=center+Vector2(125,0).rotated(.35)
	db.relative=db.position-previous_b
	root.push_input(da,true)
	root.push_input(db,true)
	scene._update_gesture()
	assert(is_equal_approx(yaw_before,scene.yaw))
	var pitch_before:float=scene.pitch
	var before_two_finger_pan:Vector3=scene.desired_focus
	da.relative=Vector2(0,100)
	da.position+=da.relative
	db.relative=Vector2(0,100)
	db.position+=db.relative
	root.push_input(da,true)
	root.push_input(db,true)
	scene._update_gesture()
	assert(is_equal_approx(scene.pitch,pitch_before))
	assert(scene.desired_focus.distance_to(before_two_finger_pan)>.5)
	a.pressed=false
	b.pressed=false
	a.position=da.position
	b.position=db.position
	root.push_input(a,true)
	root.push_input(b,true)
	assert(scene.fingers.is_empty() and not scene.pan_gliding and scene.selected==-1)
	# A real close view at market street level and full-map overview.
	_at(scene,Vector3(0,0,32),20,0,.36)
	scene._zoom(.1)
	scene._sync_camera(1)
	assert(scene.desired_distance==scene.ZOOM_MIN)
	assert(scene.camera.position.distance_to(scene.focus)<14.0)
	# With KEEP_WIDTH and a 53deg aperture, the close perspective matches
	# the private-estate 13m horizontal frame around the focused gate.
	var close_width:float=2.0*tan(deg_to_rad(scene.camera.fov)*.5)*scene.desired_distance
	assert(close_width>12.5 and close_width<13.5)
	assert(scene.camera.position.y>=scene.EYE_HEIGHT_MIN)
	_at(scene,Vector3.ZERO,scene.ZOOM_MAX,PI*.25,1.55)
	# Maximum zoom-out reproduces the requested reference framing using the
	# physically projected palace outline and actual player parcel positions.
	var palace_box:Dictionary={}
	for landmark in scene.landmarks:
		if landmark.kind=="palace":palace_box=landmark;break
	assert(not palace_box.is_empty())
	var world_bounds:AABB=palace_box.bounds
	var min_x:float=INF
	var max_x:float=-INF
	for i in 8:
		var projected:Vector2=scene.camera.unproject_position(palace_box.node.to_global(world_bounds.get_endpoint(i)))
		min_x=minf(min_x,projected.x)
		max_x=maxf(max_x,projected.x)
	var portrait_width:float=root.get_visible_rect().size.x
	var palace_width:float=(max_x-min_x)/portrait_width
	assert(palace_width>.14 and palace_width<.165)
	var player_min:float=INF
	var player_max:float=-INF
	for lot in scene.lots:
		var projected:Vector2=scene.camera.unproject_position(lot.position)
		player_min=minf(player_min,projected.x)
		player_max=maxf(player_max,projected.x)
	assert((player_max-player_min)/portrait_width>.70 and (player_max-player_min)/portrait_width<.82)
	for i in [0,9,90,99]:
		var at:Vector3=scene.lots[i].position
		var projected:Vector2=scene.camera.unproject_position(at)
		assert(root.get_visible_rect().has_point(projected))
		scene._pick(projected)
		assert(scene.selected==i)
	# Old arbitrary angle calls cannot change the basis. Every imported
	# fortress and system house shares its front heading, and remains pickable.
	for i in [0,99]:
		scene.lots[i].tier=5
		scene._build_plot(i)
		var residence:Node3D=scene.lots[i].residence
		var bounds:AABB=scene.home_bounds_by_tier[5]
		var world_center:Vector3=residence.to_global(bounds.get_center())
		assert(is_equal_approx(residence.rotation.y,scene.BUILDING_HEADING))
		var fixed_basis:Basis=scene.camera.global_basis
		for heading in [0.,PI*.5,PI,PI*1.5]:
			_at(scene,scene.lots[i].position,22,heading,.95)
			assert(scene.camera.global_basis.is_equal_approx(fixed_basis))
			scene._pick(scene.camera.unproject_position(world_center))
			assert(scene.selected==i)
			assert(scene.selected_landmark.is_empty())
		scene.lots[i].tier=0
		scene._build_plot(i)
	# Physical front vectors: the NPC mesh was authored facing -Z,
	# while player keeps and the public palace face +Z. This catches
	# the old false-positive "same rotation" check.
	var front:Vector3=Vector3.BACK
	for home:Node3D in scene.npc_homes:
		assert((home.global_basis*scene.NPC_FRONT_LOCAL).normalized().dot(front)>.999)
	for landmark in scene.landmarks:
		if landmark.kind in ["market","palace"]:
			var authored_front:Vector3=scene.NPC_FRONT_LOCAL if landmark.kind=="market" else scene.KEEP_FRONT_LOCAL
			assert((landmark.node.global_basis*authored_front).normalized().dot(front)>.999)
	# Check directional shadow projects toward left/lower screen, not
	# a head-on overbright facade. All buildings share this same sun.
	var sun:DirectionalLight3D=scene.find_children("*","DirectionalLight3D",true,false)[0]
	var shadow_dir:Vector3=-sun.global_basis.z
	var shadow_flat:=Vector3(shadow_dir.x,0,shadow_dir.z)
	var side:float=shadow_flat.normalized().dot(scene.camera.global_basis.x)
	var depth:float=shadow_flat.normalized().dot(Vector3(sin(scene.VILLAGE_YAW),0,cos(scene.VILLAGE_YAW)))
	# +Z is every building's actual front, +X its right corner.
	assert(sun.global_basis.z.x>0 and sun.global_basis.z.z>0)
	assert(side<-.90 and depth<-.32)
	assert(depth>-.50) # slightly more beside than previous (-.55 depth), still behind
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
	assert(scene.camera.global_basis.is_equal_approx(scene._desired_pose().basis))
	for mass:AABB in palace.collision_bounds:
		assert(not mass.has_point(palace.node.to_local(scene.camera.position)))
	_at(scene,Vector3(0,0,-4),3,0,.25)
	for mass:AABB in palace.collision_bounds:
		assert(not mass.has_point(palace.node.to_local(scene.camera.position)))
	# The approved 13m near frame and 260m overview stay fixed. Panning
	# allows each of the 80 separate new sites to be centered and inspected
	# without an owned-lot action or a camera penetrating the mountains.
	assert(scene.relocation_plots.size()==80)
	for i in scene.relocation_plots.size():
		var p:Vector3=scene.relocation_plots[i]
		_at(scene,p,scene.ZOOM_MIN,0,.56)
		assert(scene.focus.distance_to(p)<.1)
		var projected:Vector2=scene.camera.unproject_position(p+Vector3(0,.08,0))
		assert(root.get_visible_rect().has_point(projected))
		scene._pick(projected)
		assert(scene.selected==-1 and scene.selected_landmark.kind=="relocation" and scene.selected_landmark.index==i)
		assert(not scene.upgrade_button.visible)
	# Selection of a real plot afterwards restores the normal build control.
	_at(scene,scene.lots[0].position,30,0,1.48)
	scene._pick(scene.camera.unproject_position(scene.lots[0].position))
	assert(scene.selected==0)
	assert(scene.selected_landmark.is_empty() and scene.upgrade_button.visible)
	print("PASS fixed-heading portrait camera, 13m close frame and 15% palace overview, front-right light and backward diagonal shadows, all 80 reserve sites reachable, pan/pinch anchoring, consistent building orientation and landmark picking")
	quit()
