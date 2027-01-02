extends "res://tests/route_frontage_smoke.gd"
## Actual authorized game scenes, real four skinned rigs, fake/local session only.
class PracticeSession extends VillageSession:
	var attempted_network:=0
	var opens:=0
	func _ready()->void:pass
	func _process(_delta:float)->void:pass
	func restore(_strategy_first:bool=false)->void:attempted_network+=1
	func strategy_request(_action:Dictionary)->void:attempted_network+=1
	func _post(_url:String,_body:String,_headers_value:PackedStringArray)->Dictionary:
		attempted_network+=1
		return {"ok":false,"error":"LOCAL_TEST"}
	func hero_request(req:Dictionary)->Dictionary:
		assert(req.action=="open","Local unlock may not mutate heroes")
		opens+=1
		await get_tree().process_frame
		return {"ok":true,"hero":{"schemaVersion":1,"hero":"road-companion","revision":0,"serverTimeMs":1800000000000,"homeTier":1,"minimumHome":2,"chapterComplete":false,"recruitAvailable":false,"level":0,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":0,"receipt":null}}

func _frames(n:int)->void:
	for i in n:await process_frame

func _run()->void:
	root.size=Vector2i(720,1600)
	var render_before:=RenderingServer.render_loop_enabled
	if DisplayServer.get_name()!="headless":RenderingServer.render_loop_enabled=false
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	if OS.get_environment("LOTV_TEST_LAZY_MOBILE")=="1":
		scene.defer_exterior_build=true
		scene.mobile_runtime_budget=true
	var session:=PracticeSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	var fixture:=_receipt()
	scene.boot_snapshot=fixture.duplicate(true)
	root.add_child(scene)
	await _frames(5)
	assert(scene.world_ready and scene.private_view and scene.own_seat==44 and session.attempted_network==0)
	scene.private_court._hud_pressed("heroes")
	await _frames(8)
	var panel:Control=scene.private_court.hero_panel
	assert(is_instance_valid(panel) and panel.visible and not panel.trial_claimed and session.opens==1)
	panel.claim_all_for_trial()
	assert(scene.palace_trial_claimed and panel.trial_claimed and panel.snapshot.level==0 and session.opens==1)
	panel._request_palace_trial()
	var until:=Time.get_ticks_msec()+40000
	while not is_instance_valid(scene.palace_practice) or scene.palace_practice.phase=="loading":
		assert(Time.get_ticks_msec()<until,"Trial loading timeout")
		await process_frame
	var trial:Node=scene.palace_practice
	assert(trial.active and trial.phase in ["gate_prepare","march"] and trial.actors.size()==4 and not root.disable_3d)
	for a in trial.actors:assert(a.animation_player.has_animation("trial/run") and not a.animation_player.has_animation("trial/walk") and not a.animation_player.has_animation("trial/duck"))
	assert(not scene.private_view and scene.camera.current,"Must cut to the real exterior gate without an indoor run")
	var own_origin:Vector3=scene.lots[44].position
	var expected_gate:Vector3=own_origin+Vector3(0,.125,trial.EXIT_CLEARANCE_Z)
	assert(trial.actors[0].position.distance_to(expected_gate)<.30)
	_assert_tree_clearance(trial.raw_data.routes)
	var palace_source:MeshInstance3D=scene.royal_palace.find_child("ReferencePalace",true,false)
	assert(is_instance_valid(palace_source) and palace_source.visible)
	var original_mesh:=palace_source.mesh
	var original_overlay:=palace_source.material_overlay
	var original_transform:=palace_source.global_transform
	var forbidden_damage:=preload("res://scripts/strategy/practice_building_damage.gd").new()
	scene.add_child(forbidden_damage)
	assert(not forbidden_damage.prepare(scene.royal_palace,true))
	assert(not forbidden_damage.prepare(scene.royal_palace,false))
	forbidden_damage.free()
	assert(trial.boost_button.visible and not trial.boost_enabled)
	await process_frame
	var boost_rect:Rect2=trial.boost_button.get_global_rect()
	assert(boost_rect.size.x>80 and boost_rect.position.x>=0 and boost_rect.end.x<=720.01,"Boost must fit portrait HUD")
	assert(not boost_rect.intersects(trial.follow_button.get_global_rect()),"Boost overlaps follow button")
	var boost50_rect:Rect2=trial.boost_50_button.get_global_rect()
	assert(boost50_rect.size.x>80 and boost50_rect.position.x>=0 and boost50_rect.end.x<=720.01 and not boost50_rect.intersects(boost_rect))
	# Accelerated deterministic offline simulation; actual frame capture only
	# at representative poses. The runtime uses real clock/delta and never
	# jumps between these samples within the same architectural scene.
	trial.set_process(false)
	var exterior_exit_seen:=false
	var own_exit_crossed:Array[bool]=[false,false,false,false]
	var gate_seen:=false
	var fountain_seen:=false
	var moving_seen:=false
	var seen_states:Dictionary={}
	var steps:=0
	var boosted_speed:=0.0
	var boost_tested:=false
	var boost_50_tested:=false
	var boosted_50_speed:=0.0
	var prior_speed:float=trial.current_speed
	var prior_phase:String=trial.phase
	var prior_pos:=Vector3.ZERO
	var ratio_samples:Dictionary={0:0,25:0,50:0}
	var folder:=OS.get_environment("LOTV_PALACE_PRACTICE_VISUAL")
	while trial.active and trial.phase!="capturing":
		# Continue ambient resident movement when advancing this synthetic clock.
		assert(not scene.private_view,"The rehearsal must not enter the private estate")
		var before_progress:float=trial.progress
		scene._process(.10)
		trial._process(.10)
		if not trial.active:break
		assert(palace_source.visible and palace_source.mesh==original_mesh and palace_source.material_overlay==original_overlay)
		if trial.phase in ["march","formation"] and trial.blocked_seconds==0.0 and trial.progress>before_progress+.001:
			assert(absf((trial.progress-before_progress)/.1-trial.current_speed)<.001)
			var exact:float=trial.RUN_SPEED*(1.0+float(trial.boost_percent)/100.0)
			if absf(trial.current_speed-exact)<.001:ratio_samples[trial.boost_percent]+=1
		if trial.boost_percent==25:boosted_speed=maxf(boosted_speed,trial.current_speed)
		if trial.boost_percent==50:boosted_50_speed=maxf(boosted_50_speed,trial.current_speed)
		if not boost_tested and trial.phase=="march" and trial.progress>8.0:
			var previous_eta:String=trial.detail.text
			trial.boost_button.pressed.emit()
			assert(trial.boost_enabled and trial.detail.text!=previous_eta and trial.detail.text.contains("≈"))
			boost_tested=true
		if boost_tested and not boost_50_tested and boosted_speed>=trial.RUN_SPEED*trial.MARCH_BOOST-.001 and ratio_samples[25]>=15:
			var previous_eta:String=trial.detail.text
			trial.boost_50_button.pressed.emit()
			assert(trial.boost_percent==50 and trial.detail.text!=previous_eta)
			boost_50_tested=true
		if not boost_tested:assert(is_equal_approx(trial.current_speed,trial.RUN_SPEED),"Unboosted gait changed speed")
		assert(absf(trial.current_speed-prior_speed)<=trial.BOOST_ACCELERATION*.10+.001,"Abrupt speed change")
		prior_speed=trial.current_speed
		for a in trial.actors:
			if not a.visible:continue
			if a.ground_sampler.is_valid():a._process(.10)
			else:a.animation_player.advance(.10)
			seen_states[a.active_motion]=true
			if a.active_motion=="run":assert(absf(a.animation_player.speed_scale-trial.current_speed/trial.RUN_SPEED)<.002)
		if trial.phase==prior_phase and trial.phase in ["march","formation"] and steps>0:
			assert(trial.actors[0].global_position.distance_to(prior_pos)<.55,"Actor jumped within same scene")
		for slot in trial.actors.size():
			var a:Node3D=trial.actors[slot]
			if a.visible and absf(a.position.x-own_origin.x)<.05 and absf(a.position.z-own_origin.z-4.21)<.35:own_exit_crossed[slot]=true
		prior_pos=trial.actors[0].global_position
		prior_phase=trial.phase
		var p:=prior_pos
		if trial.phase=="march" and not exterior_exit_seen:
			exterior_exit_seen=true
			assert(p.distance_to(expected_gate)<.55)
			# Historical artifact filename; now captures the actual exterior exit.
			await _capture(folder,"practice-estate-exit")
		if trial.phase in ["march","formation"]:
			if not moving_seen and trial.progress>8:
				moving_seen=true
				assert(scene.camera.current and not scene.private_view)
				await _capture(folder,"practice-road")
			if absf(p.x)<.8 and p.z>12.0 and p.z<15.0 and not gate_seen:
				gate_seen=true
				await _capture(folder,"practice-palace-portal")
		if trial.phase=="formation" and absf(p.x)>2.0 and p.z>5.4 and p.z<10.3 and not fountain_seen:
			fountain_seen=true
			await _capture(folder,"practice-fountain-detour")
		steps+=1
		assert(steps<8000,"Trial did not finish")
		if steps%60==0:await process_frame
	assert(trial.active and trial.phase=="capturing","Actual capture rehearsal aborted")
	assert(own_exit_crossed.all(func(v):return v),"All four heroes must run through actual own gate")
	assert(boost_tested and boosted_speed>trial.RUN_SPEED+.25 and boosted_speed<=trial.RUN_SPEED*trial.MARCH_BOOST+.001,"March boost never accelerated the route: "+str(boosted_speed))
	assert(boost_50_tested and boosted_50_speed>trial.RUN_SPEED*trial.MARCH_BOOST+.15 and boosted_50_speed<=trial.RUN_SPEED*trial.MARCH_BOOST_50+.001,"Boost 50% did not reach its selected cadence: "+str(boosted_50_speed))
	assert(exterior_exit_seen and gate_seen and fountain_seen and moving_seen,"Missing stage capture %s"%str([exterior_exit_seen,gate_seen,fountain_seen,moving_seen]))
	var cached_library:AnimationLibrary=trial.actors[0].animation_player.get_animation_library("trial")
	var expected:Array[float]=[-2.025,2.025,-.675,.675]
	for i in 4:
		var a:Node3D=trial.actors[i]
		assert(is_equal_approx(a.position.x,expected[i]) and absf(a.position.z-1.38)<.002 and absf(angle_difference(a.rotation.y,PI))<.002)
		assert(a.active_motion=="idle")
	assert(seen_states.has("run") and not seen_states.has("walk") and not seen_states.has("duck"))
	# The entire royal model, doors, perimeters and geometry remain intact.
	assert(not trial.boost_button.visible and not trial.boost_50_button.visible and trial.boost_percent==50)
	assert(ratio_samples[0]>=15 and ratio_samples[25]>=15 and ratio_samples[50]>=15)
	for i in 36:trial._process(.1)
	assert(trial.phase=="capturing" and trial.capture_seconds>3.0 and palace_source.visible)
	assert(palace_source.mesh==original_mesh and palace_source.material_overlay==original_overlay and palace_source.global_transform==original_transform)
	await _capture(folder,"practice-four-line")
	for i in 26:trial._process(.1)
	assert(trial.phase=="captured" and is_instance_valid(trial.capture_banner))
	assert(trial.bar.value==100 and trial.capture_banner.get_child_count()==3)
	assert(palace_source.visible and palace_source.material_overlay==original_overlay and palace_source.mesh==original_mesh)
	assert(scene.root_geometry.find_child("LocalPracticeBuildingDamage",true,false)==null)
	await _capture(folder,"practice-palace-captured")
	assert(scene.snapshot==fixture and session.attempted_network==0 and session.opens==1)
	assert(not trial.original_terrain.is_empty(),"Trial road overlay not applied")
	var retained_banner:Node=trial.capture_banner
	var forward_tracks:Array[Dictionary]=trial.actor_tracks.duplicate()
	var outward_total:float=trial.total_distance
	for i in 20:
		if trial.phase=="returning":break
		trial._process(.1)
	assert(trial.phase=="returning" and trial.boost_button.visible and trial.boost_50_button.visible and trial.boost_percent==50)
	var return_steps:=0
	var return_samples:=0
	var max_reverse_error:=0.0
	var reverse_boost:=0.0
	var own_return_crossed:Array[bool]=[false,false,false,false]
	while trial.active:
		assert(trial.phase=="returning" and not scene.private_view)
		scene._process(.10)
		trial._process(.10)
		if not trial.active:break
		for i in 4:
			var actor:Node3D=trial.actors[i]
			var expect:Vector3=trial._sample_point(forward_tracks[i],outward_total-trial.progress-i*trial.SPACING)
			max_reverse_error=maxf(max_reverse_error,actor.position.distance_to(expect))
			if actor.visible and actor.active_motion=="run":
				if absf(actor.position.x-own_origin.x)<.05 and absf(actor.position.z-own_origin.z-4.21)<.35:own_return_crossed[i]=true
				assert(absf(actor.animation_player.speed_scale-trial.current_speed/trial.RUN_SPEED)<.002)
				if actor.ground_sampler.is_valid():actor._process(.1)
				else:actor.animation_player.advance(.1)
				return_samples+=1
			elif not actor.visible:
				assert(actor.position.z-own_origin.z<2.27,"Hero disappeared before entering courtyard")
		if return_steps==15:
			trial.boost_button.pressed.emit()
			assert(trial.boost_percent==25)
		if return_steps>30:reverse_boost=maxf(reverse_boost,trial.current_speed)
		return_steps+=1
		assert(return_steps<8000)
		if return_steps%100==0:await process_frame
	assert(max_reverse_error<.01 and reverse_boost>=trial.RUN_SPEED*trial.MARCH_BOOST-.001 and return_samples>100)
	await _frames(2)
	assert(not is_instance_valid(retained_banner))
	print("PALACE_RETURN steps=",return_steps," mirrored path error=",max_reverse_error," measured return boost=",reverse_boost," outbound exact progression samples=",ratio_samples)
	assert(not trial.active and trial.actors.is_empty() and trial.original_terrain.is_empty() and not scene.private_view and scene.camera.current and not root.disable_3d)
	assert(own_return_crossed.all(func(v):return v),"Must return through real arch and leave village camera active")
	# Explicit player action alone opens the private view.
	scene._focus_own()
	scene.private_court._hud_pressed("heroes")
	await _frames(5)
	assert(scene.private_court.hero_panel.trial_claimed and scene.palace_trial_claimed)
	assert(scene.snapshot==fixture and session.attempted_network==0)
	# Reentering another trial must reuse immutable clips, but own its own
	# separate AnimationPlayer, pose and per-actor timeline.
	var actor_factory:=load("res://scripts/strategy/hero_trial_actor.gd") as Script
	var check_actor:Node3D=actor_factory.new()
	scene.add_child(check_actor)
	check_actor.hide()
	assert(check_actor.configure(0,true,false,true))
	assert(check_actor.animation_player.get_animation_library("trial")==cached_library)
	check_actor.free()
	print("PASS PALACE_REHEARSAL intact palace control, four real animated heroes, direct exterior exit, run-only travel, tree-clear village roads, palace portal and fountain detour, 1.35m side-by-side row, +25%/+50% march boost and restored terrain; steps=",steps," boost 25/50 m/s=",boosted_speed,"/",boosted_50_speed," states=",seen_states)
	scene.free()
	RenderingServer.render_loop_enabled=render_before
	quit()

func _assert_tree_clearance(routes:Array)->void:
	var trees:Array[Dictionary]=[]
	var windbreak_count:=0
	for n in scene.root_geometry.find_children("*","Node3D",true,false):
		if str(n.name).begins_with("SharedOrchardSpecies_") and n.has_meta("authored_tree_placements"):
			for xf:Transform3D in n.get_meta("authored_tree_placements"):
				var p:Vector3=n.to_global(xf.origin)
				trees.append({"p":Vector2(p.x,p.z),"setback":3.0})
				windbreak_count+=1
		elif str(n.name) in ["SilveryOlive","FruitBearingCitrus","MediterraneanCypress","FullDatePalm"]:
			var p:Vector3=n.global_position
			trees.append({"p":Vector2(p.x,p.z),"setback":2.0})
	assert(windbreak_count==28,"All authored windbreak trees must remain")
	var checked:=0
	var min_margin:=1000.0
	for route:Array in routes:
		for i in range(1,route.size()):
			var a:=Vector2(float(route[i-1][0]),float(route[i-1][1]))
			var b:=Vector2(float(route[i][0]),float(route[i][1]))
			for t:Dictionary in trees:
				var p:Vector2=t.p
				var distance:=p.distance_to(Geometry2D.get_closest_point_to_segment(p,a,b))
				var margin:=distance-float(t.setback)
				assert(margin>-.001,"A real exterior tree still overlaps the road corridor at "+str(p))
				min_margin=minf(min_margin,margin)
				checked+=1
	print("TREE_ROUTE_CLEARANCE all 100 roads / visible trees=",trees.size()," checks=",checked," minimum setback margin=",min_margin)

func _capture(folder:String,name:String)->void:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	DirAccess.make_dir_recursive_absolute(folder)
	var was_enabled:=RenderingServer.render_loop_enabled
	RenderingServer.render_loop_enabled=true
	await process_frame
	await RenderingServer.frame_post_draw
	assert(root.get_texture().get_image().save_png(folder.path_join(name+".png"))==OK)
	RenderingServer.render_loop_enabled=was_enabled
