extends "res://tests/local_castles_preview_smoke.gd"
## Force the same memory-qualified path in an offline, actual scene. The
## normal low/unknown memory path is covered by mobile_startup_budget_smoke.
func _run()->void:
	root.size=Vector2i(720,1600)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflinePreviewSession.new()
	scene.add_child(session);session.verified=true;scene.session=session
	var receipt:=_receipt()
	scene.boot_snapshot=receipt
	scene.local_village_preview_enabled=true
	scene.defer_exterior_build=true
	scene.mobile_runtime_budget=true
	scene.switch_cache_review=true
	root.add_child(scene)
	await process_frame
	assert(scene.private_view and root.mesh_lod_threshold==3.0)
	var estate:Node3D=scene.private_court.estate
	var cold_start:=Time.get_ticks_usec()
	scene._show_village()
	var cold:=Time.get_ticks_usec()-cold_start
	assert(scene.exterior_ready and not scene.private_view and root.mesh_lod_threshold==2.0)
	assert(scene.private_court.estate==estate and not estate.visible and estate.process_mode==Node.PROCESS_MODE_DISABLED)
	var exterior:Node3D=scene.root_geometry
	var renderer:Node3D=scene.occupied_plot_renderer
	var warm:Array[int]=[]
	for i in 4:
		var t:=Time.get_ticks_usec()
		scene._focus_own()
		warm.append(Time.get_ticks_usec()-t)
		assert(scene.private_view and scene.root_geometry==exterior and not exterior.visible and exterior.process_mode==Node.PROCESS_MODE_DISABLED)
		assert(scene.private_court.estate==estate and estate.visible and root.mesh_lod_threshold==3.0)
		t=Time.get_ticks_usec()
		scene._show_village()
		warm.append(Time.get_ticks_usec()-t)
		assert(scene.root_geometry==exterior and scene.occupied_plot_renderer==renderer and exterior.visible and not estate.visible)
		assert(root.mesh_lod_threshold==2.0 and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)
		assert(scene.snapshot==receipt and session.attempted_network==0)
	scene._evict_inactive_world()
	assert(scene.private_court.estate==null and scene.root_geometry==exterior)
	scene._focus_own()
	assert(scene.private_view and scene.root_geometry==exterior and not exterior.visible)
	scene._evict_inactive_world()
	assert(not scene.exterior_ready and scene.root_geometry!=exterior and scene.private_court.estate.visible)
	print("PASS MOBILE_SCENE_SWITCH_CACHE cold_us=",cold," warm_us=",warm," evictions=",scene._switch_cache_evictions)
	scene.free()
	quit()
