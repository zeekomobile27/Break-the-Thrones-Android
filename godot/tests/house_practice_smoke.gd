extends "res://tests/route_frontage_smoke.gd"
const Planner=preload("res://scripts/strategy/house_practice_route.gd")

func _capture(name:String)->void:
	var dir:=OS.get_environment("LOTV_HOUSE_PRACTICE_VISUAL")
	if dir.is_empty() or DisplayServer.get_name()=="headless":return
	DirAccess.make_dir_recursive_absolute(dir)
	# The native screenshot is real GL; between captures the fixture only
	# drives logic and animation. No need to spend Mesa CPU shadow rendering
	# hundreds of intermediate synthetic simulation frames.
	var was_enabled:=RenderingServer.render_loop_enabled
	RenderingServer.render_loop_enabled=true
	await process_frame
	await RenderingServer.frame_post_draw
	assert(root.get_texture().get_image().save_png(dir.path_join(name+".png"))==OK)
	RenderingServer.render_loop_enabled=was_enabled

func _run()->void:
	root.size=Vector2i(720,1600)
	var render_before:=RenderingServer.render_loop_enabled
	if DisplayServer.get_name()!="headless":RenderingServer.render_loop_enabled=false
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	if OS.get_environment("LOTV_TEST_LAZY_MOBILE")=="1":
		scene.defer_exterior_build=true
		scene.mobile_runtime_budget=true
	var session:=OfflineSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	var fixture:=_receipt()
	scene.boot_snapshot=fixture.duplicate(true)
	root.add_child(scene)
	await process_frame
	scene._show_village()
	await process_frame
	assert(scene.world_ready and scene.exterior_ready and not scene.private_view and scene.npc_homes.size()==20)
	var planner:=Planner.new()
	planner.setup(scene)
	var home_marks:Array[Dictionary]=[]
	for mark in scene.landmarks:
		if mark.kind!="resident":continue
		home_marks.append(mark)
		scene._select_landmark(mark)
		assert(scene.outdoor_arc._actions.any(func(a):return a.id=="house_practice" and not a.disabled))
		assert(scene.selected_landmark.node==scene.npc_homes[int(mark.index)])
		assert(not planner.targets(int(mark.index)).is_empty())
		var route:=planner.plan(44,int(mark.index))
		assert(not route.is_empty(),"Missing house practice route "+str(mark.index))
		for t in route.tracks:
			for i in range(2,t.size()):
				assert(planner.segment_clear(t[i-1],t[i]),"NPC route intersects an obstacle")
		var ends:Array[Vector2]=[]
		for t in route.tracks:ends.append(t[-1])
		ends.sort_custom(func(a,b):return a.x+a.y<b.x+b.y)
		for i in range(1,ends.size()):assert(absf(ends[i].distance_to(ends[i-1])-1.35)<.01)
	assert(home_marks.size()==20)
	# The action must not be exposed on a real player-owned parcel.
	scene._select(43)
	assert(not scene.outdoor_arc._actions.any(func(a):return a.id=="house_practice"))
	# Exercise every seat gate (all four architectural tiers) plus all NPC
	# destinations. A separately checked direct-gate prefix remains outside
	# the actual mansion wall; the rest uses the validated obstacle solver.
	var seats_checked:=0
	if DisplayServer.get_name()=="headless":
		for seat in 100:
			var result:=planner.plan(seat,seat%20)
			assert(not result.is_empty(),"No route from seat "+str(seat))
			seats_checked+=1
			var start:Vector2=result.tracks[0][0]
			var origin:Vector3=scene.lots[seat].position
			assert(start.distance_to(Vector2(origin.x,origin.z+5.4))<.01)
			if seat%25==0:await process_frame
	else:
		for seat in [0,9,44,90,99]:
			assert(not planner.plan(seat,seat%20).is_empty())
			seats_checked+=1
	# Use the actual context action (not direct test scene setup).
	var chosen:=2
	scene._select_landmark(home_marks[chosen])
	# Drive the genuine card signal path.
	var clicked:=false
	for i in scene.outdoor_arc._actions.size():
		if scene.outdoor_arc._actions[i].id=="house_practice":
			scene.outdoor_arc._act(i)
			clicked=true
			break
	assert(clicked)
	var pending:Node=scene.house_practice
	assert(is_instance_valid(pending) and pending.phase=="loading" and root.disable_3d and pending.loading_cover.visible)
	# Exercise cancellation at the first asynchronous yield. Its viewport
	# ownership must be restored, and the stale coroutine cannot enter a
	# second run. Start the real card again for the complete rehearsal.
	pending.cancel()
	assert(not root.disable_3d and not scene._palace_practice_active() and pending.loading_viewport==null)
	await process_frame
	scene._select_landmark(home_marks[chosen])
	for i in scene.outdoor_arc._actions.size():
		if scene.outdoor_arc._actions[i].id=="house_practice":
			scene.outdoor_arc._act(i)
			break
	assert(pending.phase=="loading" and root.disable_3d and pending.loading_cover.visible)
	var loading_started:=Time.get_ticks_msec()
	var until:=loading_started+30000
	while not is_instance_valid(scene.house_practice) or scene.house_practice.phase=="loading":
		assert(Time.get_ticks_msec()<until,"NPC practice loading timeout: phase=%s heroes=%d"%[str(pending.phase),pending.actors.size()])
		await process_frame
	var trial:Node=scene.house_practice
	assert(not root.disable_3d and trial.loading_viewport==null and not trial.loading_cover.visible)
	print("HOUSE_PRACTICE native-independent loading ms=",Time.get_ticks_msec()-loading_started)
	assert(trial.active and trial.phase=="march" and trial.actors.size()==4 and not scene.private_view and scene.camera.current)
	assert(scene._palace_practice_active() and not trial._road_restore.is_empty())
	for hero in trial.actors:
		for required:String in ["idle","run","strike"]:assert(hero.animation_player.has_animation("trial/"+required))
		for omitted:String in ["walk","duck"]:assert(not hero.animation_player.has_animation("trial/"+omitted))
	var originals:Array[Dictionary]=trial._road_restore.duplicate()
	var target_transform:Transform3D=scene.npc_homes[chosen].global_transform
	trial.set_process(false)
	await _capture("house-gate-start")
	var count:=0
	var motions:Dictionary={}
	while trial.active and trial.phase=="march":
		assert(not scene.private_view)
		scene._process(.10)
		trial._process(.10)
		for a in trial.actors:
			if a.visible:
				motions[a.active_motion]=true
				a.animation_player.advance(.10)
		count+=1
		assert(count<8000,"NPC practice did not arrive")
		if count==80:await _capture("house-route-running")
		if count%100==0:await process_frame
	assert(trial.active and trial.phase=="strike")
	assert(motions.has("run") and not motions.has("walk") and not motions.has("duck"))
	for a in trial.actors:assert(a.active_motion=="strike")
	var start_tip:Vector3=trial.actors[0].blade_tip.global_position
	var excursion:=0.0
	for i in range(12):
		await create_timer(.075).timeout
		excursion=maxf(excursion,trial.actors[0].blade_tip.global_position.distance_to(start_tip))
	assert(excursion>.12)
	await _capture("house-formation-strike")
	for i in range(62):trial._process(.1)
	assert(trial.phase=="burning" and is_instance_valid(trial.fire_fx))
	assert(trial.fire_fx.flames.emitting and trial.fire_fx.smoke.emitting and trial.fire_fx.flames.amount==72 and trial.fire_fx.smoke.amount==56)
	assert(trial.fire_fx.get_child_count()==3)
	assert(trial.fire_fx.fire_texture.get_size()==Vector2(64,96) and trial.fire_fx.smoke_texture.get_size()==Vector2(64,64))
	# CPUParticles update at rendering boundaries. Warm the real GL
	# simulation for two actual draws, then capture the third. Do not
	# report a black or uninitialized particle buffer as visual proof.
	if DisplayServer.get_name()!="headless":
		RenderingServer.render_loop_enabled=true
		for i in 2:
			await process_frame
			await RenderingServer.frame_post_draw
	await _capture("house-fire-black-smoke")
	if DisplayServer.get_name()!="headless":RenderingServer.render_loop_enabled=false
	assert(scene.npc_homes[chosen].global_transform==target_transform and scene.snapshot==fixture and session.attempted_network==0)
	var retained_fx:Node=trial.fire_fx
	trial.cancel()
	await process_frame
	assert(not is_instance_valid(retained_fx) and not trial.active and trial._road_restore.is_empty() and trial.actors.is_empty() and not scene._palace_practice_active())
	for row in originals:assert(row.node.get_ref().material_override==row.material)
	assert(scene.npc_homes[chosen].global_transform==target_transform and scene.snapshot==fixture and session.attempted_network==0)
	print("PASS HOUSE_PRACTICE all 20 NPC action cards, ",seats_checked," gate-route fixtures, four run-only heroes, side-by-side sword rehearsal, two real flame/smoke particle batches, reversible effects and zero network; steps=",count)
	scene.free()
	RenderingServer.render_loop_enabled=render_before
	quit()
