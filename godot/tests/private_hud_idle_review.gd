extends "res://tests/occupied_village_stress.gd"
## Actual private HUD with test-only draw observer, no network/sign/deploy.
const ProbeEntry=preload("res://tests/private_hud_idle_entry_review.gd")
const GRANT={"gold":300,"wood":250,"stone":300,"marble":40,"wheat":100}
const DT:=1.0/60.0
var fixed:Control

func _frame_steps(n:int)->void:
	for i in n:
		fixed._process(DT)
		await process_frame

func _sample_idle(legacy:bool)->Dictionary:
	fixed.legacy_terminal_redraw_review=legacy
	fixed._terminal_idle_stamp.clear()
	fixed._sync_estate_camera(1.0)
	await _frame_steps(4)
	fixed.observed_draws=0
	fixed.observed_syncs=0
	fixed.observed_draw_us.clear()
	var samples:Array[int]=[]
	for i in 30:
		var start:=Time.get_ticks_usec()
		fixed._process(DT)
		samples.append(Time.get_ticks_usec()-start)
		await process_frame
	samples.sort()
	var total_step:=0
	var total_draw:=0
	for value in samples:total_step+=value
	for value in fixed.observed_draw_us:total_draw+=value
	return {"draws":fixed.observed_draws,"syncs":fixed.observed_syncs,"step_p50_us":samples[14],
		"step_p95_us":samples[28],"draw_us":fixed.observed_draw_us.duplicate(),
		"step_total_us":total_step,"draw_total_us":total_draw,"inclusive_total_us":total_step+total_draw,
		"trace":fixed.draw_trace.duplicate(true),"pins":fixed.last_pins.duplicate(), "stamp":fixed._terminal_camera_hud_stamp()}

# Timing phase only: do not collect draw trace arrays or copy hit rects
# inside the timer. The earlier and later equality checks use full tracing.
# Include the actual production _draw CPU work, not the queued redraw
# call alone, and do not count await/process-frame or native engine time.
func _measure_paired_idle()->void:
	fixed.capture_trace=false
	var old_totals:Array[int]=[]
	var new_totals:Array[int]=[]
	for pair in 3:
		for legacy in ([true,false] if pair%2==0 else [false,true]):
			var sample:Dictionary=await _sample_idle(legacy)
			assert(sample.draws==(30 if legacy else 0) and sample.syncs==(30 if legacy else 0))
			if legacy:old_totals.append(sample.inclusive_total_us)
			else:new_totals.append(sample.inclusive_total_us)
			print("HUD_IDLE_CPU_PAIR ",pair," legacy=",legacy," draws=",sample.draws," syncs=",sample.syncs,
				" step_total_us=",sample.step_total_us," actual_draw_total_us=",sample.draw_total_us,
				" step_plus_draw_total_us=",sample.inclusive_total_us," logical_frame_avg_us=",float(sample.inclusive_total_us)/30.0)
	old_totals.sort()
	new_totals.sort()
	print("HUD_IDLE_CPU_MEDIAN total30_us legacy=",old_totals," optimized=",new_totals," median=",old_totals[1],"/",new_totals[1],
		" delta_pct=",100.0*float(new_totals[1]-old_totals[1])/float(old_totals[1]))
	# Restore normal optimized path and tracing; force a fresh real paint
	# so later equivalence assertions observe the actual current HUD.
	fixed.legacy_terminal_redraw_review=false
	fixed.capture_trace=true
	fixed.queue_redraw()
	await process_frame
	await process_frame

# At every state transition compare the actually cached/queued HUD against
# a forced fresh production _draw on precisely the same state. Text, icon,
# pin calls and final placed hit rectangles must match exactly.
func _compare_fresh(label:String)->void:
	await _frame_steps(2)
	var stamp:Array=fixed._terminal_camera_hud_stamp()
	var trace:Array=fixed.draw_trace.duplicate(true)
	var pins:Array=fixed.last_pins.duplicate()
	var pose:Transform3D=fixed.estate_camera.transform
	var old_draws:int=fixed.observed_draws
	fixed.queue_redraw()
	await process_frame
	await process_frame
	assert(fixed.observed_draws>old_draws)
	assert(fixed._terminal_camera_hud_stamp()==stamp and fixed.estate_camera.transform==pose)
	assert(fixed.draw_trace==trace and fixed.last_pins==pins,"Cached HUD diverged from fresh draw: "+label)
	print("HUD_EXACT_FRESH ",label," trace=",trace.size()," pins=",pins.size())

func _touch(index:int,at:Vector2,pressed:bool)->void:
	var e:=InputEventScreenTouch.new()
	e.index=index
	e.position=at
	e.pressed=pressed
	root.push_input(e,true)

func _drag(index:int,from:Vector2,to:Vector2)->void:
	var e:=InputEventScreenDrag.new()
	e.index=index
	e.position=to
	e.relative=to-from
	root.push_input(e,true)

func _run()->void:
	root.size=Vector2i(720,1600)
	await process_frame
	var data:=_receipt(false)
	data.starterPack={"version":1,"claimed":false,"resources":GRANT.duplicate()}
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	scene.set_script(ProbeEntry)
	session=OfflineStressSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await process_frame
	assert(scene.world_ready and scene.private_view and scene._starter_pack_unclaimed())
	fixed=scene.private_court
	fixed.set_process(false)
	fixed._stop_motion()
	var legacy:=await _sample_idle(true)
	var optimized:=await _sample_idle(false)
	assert(legacy.draws==30 and legacy.syncs==30,"Expected original terminal float redraw observed in actual CPU route")
	assert(optimized.draws==0 and optimized.syncs==0,"Unchanged idle state still redraws")
	assert(legacy.trace==optimized.trace and legacy.pins==optimized.pins and legacy.stamp==optimized.stamp)
	assert(not optimized.trace.is_empty())
	print("HUD_IDLE_AB legacy_draws=",legacy.draws," optimized_draws=",optimized.draws," syncs=",legacy.syncs,"/",optimized.syncs,
		" steps_p50_us=",legacy.step_p50_us,"/",optimized.step_p50_us," p95=",legacy.step_p95_us,"/",optimized.step_p95_us)
	await _measure_paired_idle()
	await _compare_fresh("idle_with_live_ambient_animation")

	# Actual language and a fresh authoritative-shaped level/resource/bag receipt.
	scene.language="en"
	scene._update_info()
	await _compare_fresh("english")
	data.resources.gold+=300
	data.plots[44].homeTier=2
	data.plots[44].name="Offline New Owner Name"
	data.starterPack.claimed=true
	data.revision+=1
	data.ownRevision+=1
	scene._strategy_ready(data.duplicate(true))
	assert(fixed.loaded_tier==2 and fixed.resources.gold==800 and not scene._starter_pack_unclaimed())
	await _compare_fresh("receipt_resources_name_stage_and_bag")
	root.size=Vector2i(540,960)
	for i in 3:await process_frame
	await _compare_fresh("resize")
	root.size=Vector2i(720,1600)
	for i in 3:await process_frame

	fixed.focus_region("farm")
	fixed.select_region("farm")
	assert(fixed.arc.is_open())
	await _compare_fresh("selection_arc")
	fixed._close_modal()
	assert(not fixed.arc.is_open())
	await _compare_fresh("selection_closed")
	var center:Vector2=root.get_visible_rect().get_center()
	var before:Vector2=fixed.target
	_touch(0,center,true)
	_drag(0,center,center+Vector2(85,-40))
	await _frame_steps(4)
	_touch(0,center+Vector2(85,-40),false)
	assert(fixed.target.distance_to(before)>.01)
	fixed._stop_motion()
	fixed._sync_estate_camera(1.0)
	await _compare_fresh("real_pan")
	var zoom_before:float=fixed.estate_camera.size
	var a:=center+Vector2(-70,0)
	var b:=center+Vector2(70,0)
	_touch(0,a,true)
	_touch(1,b,true)
	_drag(0,a,a-Vector2(25,0))
	_drag(1,b,b+Vector2(25,0))
	await _frame_steps(4)
	_touch(0,a-Vector2(25,0),false)
	_touch(1,b+Vector2(25,0),false)
	assert(fixed.estate_camera.size<zoom_before)
	fixed._sync_estate_camera(1.0)
	await _compare_fresh("real_pinch")

	# Story presentation is another real _draw dependency. Keep actual
	# presentation callbacks outside this test: only compare paint behavior.
	fixed.story_presentation_mode=true
	fixed.queue_redraw()
	await _compare_fresh("story_hud_suppressed")
	assert(fixed.draw_trace.is_empty())
	fixed.story_presentation_mode=false
	fixed.queue_redraw()
	await _compare_fresh("story_hud_restored")
	assert(not fixed.draw_trace.is_empty())
	scene._show_village()
	scene._focus_own()
	await _compare_fresh("private_reentry")
	assert(session.requests.is_empty() and session.attempted_network==0)
	print("PASS HUD_IDLE exact cached versus fresh production draw calls/placed pin rectangles, real camera, receipts, language, resize, selection, story presentation, no backend traffic")
	quit(0)
