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
	# Damage presentation must affect a disposable simulated castle mesh,
	# never the corresponding real NPC architecture or any player lot.
	var architecture:Array[MeshInstance3D]=[]
	for home in scene.npc_homes:
		var imported:=home.find_child("ReferenceHome1",true,false) as MeshInstance3D
		assert(is_instance_valid(imported) and imported.visible and not imported.has_meta("sector_instance_source"))
		architecture.append(imported)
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
		# Every exterior path must stay outside building envelopes. The
		# only traversed gate is the owner's departure/return gate.
		var home:Node3D=scene.npc_homes[int(mark.index)]
		var ends:Array[Vector2]=[]
		var bounds:AABB=route.bounds
		assert(route.sides.count(1)==4)
		var roof_local:AABB=AABB(Vector3(-2.0,2.86,-.3),Vector3(4,0.05,3.8))
		for slot in 4:
			var t:PackedVector2Array=route.tracks[slot]
			for i in range(int(route.road_start_index)+1,t.size()):
				assert(planner.segment_clear(t[i-1],t[i]),"Exterior route touches an obstacle")
			var end:=t[-1]
			ends.append(end)
			assert(planner.point_clear(end))
			assert(end.y>bounds.end.z+.985)
			assert(absf(end.y-route.ends[0].y)<.02,"All four archers must align on the front road")
			var roof:Vector3=home.to_local(route.roofs[slot])
			assert(roof_local.has_point(roof),"Arrow target must be on the central roof")
			var toward:=Vector2(route.roofs[slot].x,route.roofs[slot].z)-end
			assert(absf(angle_difference(route.headings[slot],atan2(toward.x,toward.y)))<.005)
		for i in 4:
			for j in range(i+1,4):assert(ends[i].distance_to(ends[j])>=1.75)
	assert(home_marks.size()==20)
	# The action must not be exposed on a real player-owned parcel.
	scene._select(43)
	assert(not scene.outdoor_arc._actions.any(func(a):return a.id=="house_practice"))
	# Exercise every seat gate (all four architectural tiers) plus all NPC
	# destinations. The separately checked gate prefix starts in the real
	# courtyard and traverses the gate; the rest uses the obstacle solver.
	var seats_checked:=0
	if DisplayServer.get_name()=="headless":
		for seat in 100:
			var result:=planner.plan(seat,seat%20)
			assert(not result.is_empty(),"No route from seat "+str(seat))
			seats_checked+=1
			var start:Vector2=result.tracks[0][0]
			var origin:Vector3=scene.lots[seat].position
			assert(start.distance_to(Vector2(origin.x,origin.z+(2.25 if int(scene.lots[seat].tier)==1 else 2.55)))<.01)
			assert(result.approach.has(Vector2(origin.x,origin.z+4.0)) and result.approach.has(Vector2(origin.x,origin.z+5.4)))
			if seat%25==0:await process_frame
	else:
		for seat in [0,9,44,90,99]:
			assert(not planner.plan(seat,seat%20).is_empty())
			seats_checked+=1
	# Use the actual context action (not direct test scene setup).
	var chosen:=0
	var initial_camera_layers:int=scene.camera.cull_mask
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
	assert(is_instance_valid(pending) and pending.phase=="loading" and not root.disable_3d)
	# Exercise cancellation at the first asynchronous yield. The real map
	# must stay visible, and the stale coroutine cannot start a second run. Start the real card again for the complete rehearsal.
	pending.cancel()
	assert(not root.disable_3d and not scene._palace_practice_active() and pending.warm_viewport==null)
	await process_frame
	scene._select_landmark(home_marks[chosen])
	for i in scene.outdoor_arc._actions.size():
		if scene.outdoor_arc._actions[i].id=="house_practice":
			scene.outdoor_arc._act(i)
			break
	assert(pending.phase=="loading" and not root.disable_3d)
	var loading_started:=Time.get_ticks_msec()
	var until:=loading_started+30000
	while not is_instance_valid(scene.house_practice) or scene.house_practice.phase=="loading":
		assert(Time.get_ticks_msec()<until,"NPC practice loading timeout: phase=%s heroes=%d"%[str(pending.phase),pending.actors.size()])
		await process_frame
	var trial:Node=scene.house_practice
	assert(not root.disable_3d and trial.warm_viewport==null)
	print("HOUSE_PRACTICE native-independent loading ms=",Time.get_ticks_msec()-loading_started)
	assert(trial.active and trial.phase=="march" and trial.actors.size()==4 and not scene.private_view and scene.camera.current)
	assert(scene._palace_practice_active() and not trial._road_restore.is_empty())
	for hero in trial.actors:
		if ResourceLoader.exists(hero.PRACTICE_CLIPS[1][hero.slot]):assert(hero.used_prebuilt_clips,"Practice uses build-time clips")
		for required:String in ["idle","run","equip","strike","stow"]:assert(hero.animation_player.has_animation("trial/"+required))
		for omitted:String in ["walk","duck"]:assert(not hero.animation_player.has_animation("trial/"+omitted))
	assert(is_instance_valid(trial.fake_castle) and trial.fake_castle.get_meta("local_simulated_player_castle") and not trial.fake_castle.visible)
	assert(trial.damage_fx.source!=architecture[chosen] and trial.damage_fx.source.mesh==architecture[chosen].mesh)
	assert(architecture[chosen].visible and architecture[chosen].material_overlay==null)
	assert(trial.damage_fx._warm_layers.is_empty())
	assert(not trial.damage_fx.ruin.visible and not trial.damage_fx.rubble.visible)
	assert(not trial.damage_fx.fire_fx.flames.emitting)
	assert(not trial.damage_fx.fire_fx.smoke.emitting)
	assert(scene.camera.cull_mask==initial_camera_layers,"Camera layers must be restored after GL warmup")
	assert(not trial.boost_enabled and trial.boost_button.visible)
	await process_frame
	var boost_rect:Rect2=trial.boost_button.get_global_rect()
	assert(boost_rect.size.x>80 and boost_rect.position.x>=0 and boost_rect.end.x<=720.01,"Boost must fit portrait HUD")
	assert(not boost_rect.intersects(trial.follow_button.get_global_rect()),"Boost overlaps follow button")
	var boost50_rect:Rect2=trial.boost_50_button.get_global_rect()
	assert(boost50_rect.size.x>80 and boost50_rect.position.x>=0 and boost50_rect.end.x<=720.01 and not boost50_rect.intersects(boost_rect))
	var originals:Array[Dictionary]=trial._road_restore.duplicate()
	var target_transform:Transform3D=scene.npc_homes[chosen].global_transform
	trial.set_process(false)
	await _capture("house-gate-start")
	var count:=0
	var boost_tested:=false
	var boost_50_tested:=false
	var boosted_50_speed:=0.0
	var prior_speed:float=trial.current_speed
	var boosted_speed:=0.0
	var motions:Dictionary={}
	var arrival_steps:=[-1,-1,-1,-1]
	var shot_steps:=[-1,-1,-1,-1]
	var saw_gate:=false
	var own_exit_crossed:Array[bool]=[false,false,false,false]
	var own_origin:Vector3=scene.lots[scene.own_seat].position
	var ratio_samples:Dictionary={0:0,25:0,50:0}
	while trial.active and trial.phase=="march":
		assert(not scene.private_view)
		var before_progress:float=trial.progress
		scene._process(.10)
		trial._process(.10)
		if trial.phase=="march":
			if trial.blocked_seconds==0.0 and trial.progress>before_progress+.001:
				assert(absf((trial.progress-before_progress)/.1-trial.current_speed)<.001)
				var exact:float=trial.RUN_SPEED*(1.0+float(trial.boost_percent)/100.0)
				if absf(trial.current_speed-exact)<.001:ratio_samples[trial.boost_percent]+=1
			assert(architecture[chosen].visible!=trial.volley_started and architecture[chosen].material_overlay==null)
			if trial.boost_percent==25:boosted_speed=maxf(boosted_speed,trial.current_speed)
			if trial.boost_percent==50:boosted_50_speed=maxf(boosted_50_speed,trial.current_speed)
			if not boost_tested and trial.progress>8.0:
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
		for i in trial.actors.size():
			var a:Node3D=trial.actors[i]
			if a.visible:
				if absf(a.position.x-own_origin.x)<.05 and absf(a.position.z-own_origin.z-4.21)<.35:own_exit_crossed[i]=true
				motions[a.active_motion]=true
				if a.active_motion=="run":assert(absf(a.animation_player.speed_scale-trial.current_speed/trial.RUN_SPEED)<.002)
				var remaining:float=float(trial.tracks[i].length)-trial._actor_distance(i,trial.progress)
				if arrival_steps[i]<0 and remaining<=.005:
					assert(a.active_motion=="equip","The bow must leave its shoulder on the row arrival frame")
					arrival_steps[i]=count
				a.animation_player.advance(.10)
				a._sync_archery()
				if shot_steps[i]<0 and a.archery.shot_count>0:shot_steps[i]=count
		count+=1
		assert(count<8000,"NPC practice did not arrive")
		if count==80:await _capture("house-route-running")
		var lead:Vector3=trial.actors[0].global_position
		var gate:Vector2=trial.plan.tracks[0][-1]
		if not saw_gate and Vector2(lead.x,lead.z).distance_to(gate)<.30:
			saw_gate=true
			await _capture("house-front-gate")
		if count%100==0:await process_frame
	assert(trial.active and trial.phase=="strike" and saw_gate)
	assert(own_exit_crossed.all(func(v):return v),"All heroes must run through the own outer arch")
	assert(boost_tested and boosted_speed>trial.RUN_SPEED+.25 and boosted_speed<=trial.RUN_SPEED*trial.MARCH_BOOST+.001)
	assert(boost_50_tested and boosted_50_speed>trial.RUN_SPEED*trial.MARCH_BOOST+.15 and boosted_50_speed<=trial.RUN_SPEED*trial.MARCH_BOOST_50+.001,"Boost 50% did not reach its selected cadence: "+str(boosted_50_speed))
	assert(trial.boost_percent==50 and not trial.boost_button.visible and not trial.boost_50_button.visible)
	assert(ratio_samples[0]>=15 and ratio_samples[25]>=15 and ratio_samples[50]>=15)
	assert(motions.has("run") and not motions.has("walk") and not motions.has("duck"))
	# Capture each first release. Waiting for the whole row while idle
	# would miss this bound for the earlier arrivals.
	assert(arrival_steps.all(func(step):return step>=0))
	for i in 23:
		if not shot_steps.has(-1):break
		for j in trial.actors.size():
			var a:Node3D=trial.actors[j]
			assert(a.active_motion in ["equip","strike"])
			a.animation_player.advance(.1)
			a._sync_archery()
			if shot_steps[j]<0 and a.archery.shot_count>0:shot_steps[j]=count+i
		trial._process(.1)
	for i in 4:
		assert(shot_steps[i]>=arrival_steps[i] and shot_steps[i]-arrival_steps[i]<=20)
		print("HOUSE_FIRST_ARROW slot=",i," delay_seconds=",float(shot_steps[i]-arrival_steps[i])*.1)
	for i in 4:
		var a:Node3D=trial.actors[i]
		assert(a.active_motion=="strike")
		var target:Vector2=trial.plan.tracks[i][-1]
		assert(Vector2(a.global_position.x,a.global_position.z).distance_to(target)<.005)
		assert(absf(angle_difference(a.rotation.y,float(trial.plan.headings[i])))<.005)
		var world_to_screen:Vector2=scene.camera.unproject_position(a.global_position+Vector3.UP*.8)
		assert(world_to_screen.x>0 and world_to_screen.x<720.0,"front lineup must be in frame")
	assert(is_instance_valid(trial.damage_fx) and trial.damage_fx.source!=architecture[chosen])
	assert(not architecture[chosen].visible and architecture[chosen].material_overlay==null)
	assert(trial.fake_castle.visible and trial.damage_fx.source.is_visible_in_tree() and trial.damage_fx.source.material_overlay==trial.damage_fx.crack_material)
	var start_tip:Vector3=trial.actors[0].archery.upper_tip.global_position
	var excursion:=0.0
	for i in range(12):
		await create_timer(.075).timeout
		excursion=maxf(excursion,trial.actors[0].archery.upper_tip.global_position.distance_to(start_tip))
	assert(excursion>.12)
	var lifted:Array[float]=[0.0,0.0,0.0,0.0]
	for i in 10:
		for j in trial.actors.size():
			var a:Node3D=trial.actors[j]
			a.animation_player.advance(.1)
			a._sync_archery()
			a.skeleton.force_update_all_bone_transforms()
			var left:float=(a._pos("foot.L").y-a.feet[0].y)*a.rig_scale
			var right:float=(a._pos("foot.R").y-a.feet[1].y)*a.rig_scale
			lifted[j]=maxf(lifted[j],minf(left,right))
		trial._process(.1)
	assert(trial.phase=="strike" and trial.damage_fx.crack_material.get_shader_parameter("crack_progress")>0.0)
	assert(lifted.all(func(height):return height<.040),"Rehearsal lifted both feet off the ground")
	print("HOUSE_STRIKE maximum simultaneous ankle lift=",lifted)
	if DisplayServer.get_name()!="headless" and not OS.get_environment("LOTV_HOUSE_PRACTICE_VISUAL").is_empty():
		# Show the four arrows prepared for release at chest height.
		for j in trial.actors.size():
			var a:Node3D=trial.actors[j]
			a.animation_player.seek(a.animation_player.current_animation_length*(.52+.006*j),true)
			a.skeleton.force_update_all_bone_transforms()
	await _capture("house-formation-strike")
	var impact_cpu_us:=0
	for i in 100:
		if trial.phase=="burning":break
		for a in trial.actors:
			assert(a.active_motion=="strike","No pause or stow before collapse")
			a.animation_player.advance(.1)
			a._sync_archery()
		var step_started:=Time.get_ticks_usec()
		trial._process(.1)
		if trial.phase=="burning":impact_cpu_us=Time.get_ticks_usec()-step_started
	print("HOUSE_IMPACT_CONTROLLER_US ",impact_cpu_us)
	assert(trial.phase=="burning" and is_instance_valid(trial.fire_fx),"House must collapse on final roof impact: "+str(trial.phase))
	assert(trial.actors.all(func(a):return a.active_motion=="stow"),"Stow starts on the collapse frame")
	assert(trial.actors.reduce(func(sum,a):return sum+a.archery.impact_count,0)>=12)
	assert(trial.damage_fx.collapse_age<=.10)
	assert(trial.fire_fx.flames.emitting and trial.fire_fx.smoke.emitting and trial.fire_fx.flames.amount==72 and trial.fire_fx.smoke.amount==56)
	assert(trial.fire_fx.get_child_count()==3 and trial.fire_fx.embers.emitting)
	assert(not architecture[chosen].visible and architecture[chosen].material_overlay==null and trial.damage_fx.ruin.visible and trial.damage_fx.broken_core.visible)
	assert(not trial.damage_fx.source.visible)
	for i in architecture.size():
		if i!=chosen:assert(architecture[i].visible and architecture[i].material_overlay==null)
	# The owner-approved compact architecture changes the old 19,995-face stock.
	# Measure the actual untouched imported mesh independently of the ruin builder.
	var stock_mesh:=architecture[chosen].mesh as ArrayMesh
	assert(stock_mesh!=null and stock_mesh.get_surface_count()>0)
	var expected_stock_triangles:=0
	var expected_stock_vertices:=0
	for surface in stock_mesh.get_surface_count():
		if stock_mesh.surface_get_primitive_type(surface)!=Mesh.PRIMITIVE_TRIANGLES:continue
		var vertex_count:=stock_mesh.surface_get_array_len(surface)
		var index_count:=stock_mesh.surface_get_array_index_len(surface)
		expected_stock_vertices+=vertex_count
		expected_stock_triangles+=int((index_count if index_count>0 else vertex_count)/3.0)
	# Exact build-time ReferenceHome1 generator count for compact architectural bevels.
	assert(expected_stock_triangles==10539,"Unexpected optimized ReferenceHome1 mesh triangle count")
	assert(trial.damage_fx.stock_triangles==expected_stock_triangles and trial.damage_fx.standing_triangles>0 and trial.damage_fx.standing_triangles<expected_stock_triangles)
	assert(trial.damage_fx.stock_vertices==expected_stock_vertices and trial.damage_fx.standing_vertices<trial.damage_fx.stock_vertices)
	print("HOUSE_DAMAGE verified imported stock triangles=",expected_stock_triangles," standing=",trial.damage_fx.standing_triangles)
	assert(trial.damage_fx.rubble.multimesh.instance_count==68)
	for i in 14:trial.damage_fx._process(.1)
	assert(trial.damage_fx.state=="ruined")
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
	var retained_damage:Node=trial.damage_fx
	var retained_simulation:Node=trial.fake_castle
	var forward_tracks:Array[Dictionary]=trial.tracks.duplicate()
	var outward_total:float=trial.total_distance
	for i in 36:
		if trial.phase=="returning":break
		for a in trial.actors:a.animation_player.advance(.1)
		trial._process(.1)
	assert(trial.phase=="returning" and trial.boost_button.visible and trial.boost_50_button.visible and trial.boost_percent==50)
	var return_steps:=0
	var return_samples:=0
	var max_reverse_error:=0.0
	var reverse_boost:=0.0
	var own_return_crossed:Array[bool]=[false,false,false,false]
	while trial.active:
		assert(trial.phase=="returning" and not scene.private_view and is_instance_valid(retained_fx))
		scene._process(.10)
		trial._process(.10)
		if not trial.active:break
		for i in 4:
			var actor:Node3D=trial.actors[i]
			var expect:Vector3=trial._point_at(forward_tracks[i],outward_total-trial.progress-i*trial.march_spacing)
			max_reverse_error=maxf(max_reverse_error,actor.position.distance_to(expect))
			if actor.visible and actor.active_motion=="run":
				if absf(actor.position.x-own_origin.x)<.05 and absf(actor.position.z-own_origin.z-4.21)<.35:own_return_crossed[i]=true
				assert(absf(actor.animation_player.speed_scale-trial.current_speed/trial.RUN_SPEED)<.002)
				actor.animation_player.advance(.1)
				return_samples+=1
			elif not actor.visible:
				assert(actor.position.z-own_origin.z<2.27,"Hero hid before fully entering courtyard")
		if return_steps==15:
			trial.boost_button.pressed.emit()
			assert(trial.boost_percent==25)
		if return_steps>30:reverse_boost=maxf(reverse_boost,trial.current_speed)
		return_steps+=1
		assert(return_steps<8000)
		if return_steps%100==0:await process_frame
	assert(max_reverse_error<.01 and reverse_boost>=trial.RUN_SPEED*trial.MARCH_BOOST-.001 and return_samples>100)
	await process_frame
	assert(not scene.private_view and scene.camera.current and own_return_crossed.all(func(v):return v),"Return must stay in the village after crossing")
	print("HOUSE_RETURN steps=",return_steps," mirrored path error=",max_reverse_error," measured return boost=",reverse_boost," outbound exact progression samples=",ratio_samples)
	# The mobile private switch may free the entire exterior; rebuild it
	# to inspect that all NPC architecture is intact and receipt unchanged.
	if not is_instance_valid(architecture[0]):
		scene._show_village()
		await process_frame
		architecture.clear()
		for h in scene.npc_homes:architecture.append(h.find_child("ReferenceHome1",true,false))
		originals.clear()
	assert(not is_instance_valid(retained_fx) and not is_instance_valid(retained_damage) and not is_instance_valid(retained_simulation) and not trial.active and trial._road_restore.is_empty() and trial.actors.is_empty() and not scene._palace_practice_active())
	for row in originals:assert(row.node.get_ref().material_override==row.material)
	for imported in architecture:assert(imported.visible and imported.material_overlay==null)
	assert(scene.npc_homes[chosen].global_transform==target_transform and scene.snapshot==fixture and session.attempted_network==0)
	print("PASS HOUSE_PRACTICE all 20 NPC action cards, ",seats_checked," gate-route fixtures, four run-only heroes, one frontal road row of four roof-fire archers, +25%/+50% march boost, simulated player castle only, no real NPC or player damage, reversible effects and zero network; steps=",count," boost 25/50 m/s=",boosted_speed,"/",boosted_50_speed)
	scene.free()
	RenderingServer.render_loop_enabled=render_before
	quit()
