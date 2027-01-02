extends "res://tests/private_hud_idle_review.gd"
## Same production camera and HUD paint with all original labels and bars.
## Count only actual GDScript draw work (not GPU or handset FPS).
func _sample_pan(legacy:bool)->Dictionary:
	fixed.legacy_full_hud_pan_redraw_review=legacy
	fixed.target=Vector2.ZERO
	fixed._sync_estate_camera(1.0)
	await process_frame
	await process_frame
	fixed.observed_draws=0
	fixed.observed_draw_us.clear()
	fixed.retained_draws=0
	fixed.retained_draw_us.clear()
	var pins:Array=[]
	for i in 30:
		fixed.target=Vector2(sin(float(i)*.22)*13.0,cos(float(i)*.22)*9.0)
		fixed._sync_estate_camera(1.0)
		await process_frame
		# Wait for the real queued draw rather than executing draw methods
		# outside their CanvasItem draw notifications.
		await process_frame
		pins.append(fixed.pins_rendered.duplicate())
	var total:=0
	for us in fixed.observed_draw_us:total+=us
	assert(fixed.observed_draws==30)
	assert(fixed.retained_draws==(30 if legacy else 0))
	return {"draws":fixed.observed_draws,"static_draws":fixed.retained_draws,"total_us":total,"pins":pins}

func _refresh_static(label:String)->void:
	var before:int=fixed.retained_draws
	fixed.queue_redraw()
	await process_frame
	await process_frame
	await process_frame
	assert(fixed.retained_draws>before,"Static HUD failed to update: "+label)
	print("HUD_RETAINED_UPDATE ",label)

func _run()->void:
	root.size=Vector2i(720,1600)
	await process_frame
	var data:=_receipt(false)
	data.starterPack={"version":1,"claimed":false,"resources":GRANT.duplicate()}
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	scene.set_script(ProbeEntry)
	scene.defer_exterior_build=true
	scene.mobile_runtime_budget=true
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
	fixed.capture_trace=false
	fixed._stop_motion()
	var old:Array[int]=[]
	var new:Array[int]=[]
	for i in 3:
		var a:Dictionary
		var b:Dictionary
		if i%2==0:
			a=await _sample_pan(true)
			b=await _sample_pan(false)
		else:
			b=await _sample_pan(false)
			a=await _sample_pan(true)
		assert(a.pins==b.pins,"Retained HUD changed projected pin layout")
		old.append(a.total_us)
		new.append(b.total_us)
		print("PRIVATE_HUD_PAN_PAIR ",i," legacy_draws=",a.draws,"/",a.static_draws," retained_draws=",b.draws,"/",b.static_draws," actual_draw_us=",a.total_us,"/",b.total_us," identical_projected_pins=30")
	old.sort()
	new.sort()
	print("PRIVATE_HUD_PAN_MEDIAN total30_us=",old[1],"/",new[1]," reduction_pct=",100.0*(1.0-float(new[1])/float(old[1])))
	fixed.resources.gold+=1
	await _refresh_static("receipt resources")
	fixed.language="en"
	await _refresh_static("language")
	fixed.story_presentation_mode=true
	fixed.queue_redraw()
	await process_frame
	await process_frame
	assert(not fixed._static_hud.visible)
	fixed.story_presentation_mode=false
	await _refresh_static("story restore")
	assert(fixed._static_hud.visible)
	assert(session.attempted_network==0 and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)
	print("PASS PRIVATE_HUD_PAN_RETAINED fixed paint preserved, same projected labels, no per-pan fixed HUD rebuild, high quality and zero network")
	scene.free()
	quit(0)
