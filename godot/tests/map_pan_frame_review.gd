extends "res://tests/local_castles_preview_smoke.gd"
## Touch input through the shipped portrait scene with a verified offline
## fixture. Native measurements report the runner's Compatibility renderer.

const FRAMES:=108
const NATIVE_SAMPLE_INTERVAL:=12
var native:=false
var folder:=""
var results:Dictionary={}

func _touch(at:Vector2,pressed:bool,index:int=0)->void:
	var event:=InputEventScreenTouch.new()
	event.index=index
	event.position=at
	event.pressed=pressed
	root.push_input(event,true)

func _drag(from:Vector2,to:Vector2,index:int=0)->void:
	var event:=InputEventScreenDrag.new()
	event.index=index
	event.position=to
	event.relative=to-from
	root.push_input(event,true)

func _percentiles(values:Array[float])->Dictionary:
	values.sort()
	return {
		"p50":values[ceili(.50*values.size())-1],
		"p95":values[ceili(.95*values.size())-1],
		"p99":values[ceili(.99*values.size())-1],
	}

func _draw_native()->float:
	var started:=Time.get_ticks_usec()
	RenderingServer.force_draw(false)
	RenderingServer.force_sync()
	return (Time.get_ticks_usec()-started)/1000.0

func _measure(scene:Node3D,label:String,inside:bool=false)->void:
	var rid:=root.get_viewport_rid()
	var camera:Camera3D=scene.private_court.estate_camera if inside else scene.camera
	var stream:Node3D=scene.occupied_plot_renderer if not inside else null
	var before_origin:=camera.global_position
	var scans:int=0 if inside else stream.update_count
	var uploads:int=0 if inside else stream.upload_count
	var frames:Array[float]=[]
	var rendered:Array[float]=[]
	var cpu:Array[float]=[]
	var gpu:Array[float]=[]
	var calls:Array[float]=[]
	var triangles:Array[float]=[]
	var start_nodes:=int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT))
	var start_memory:=int(Performance.get_monitor(Performance.MEMORY_STATIC))
	var peak_memory:=start_memory
	var peak_textures:=0
	var center:=root.get_visible_rect().get_center()
	var point:=center
	var moved:=0.0
	var old_origin:=before_origin
	for i in FRAMES:
		var step:=i%12
		var segment:=floori(float(i)/12.0)
		var travel:=Vector2(21.0 if segment%2==0 else -21.0,12.0 if segment%4<2 else -12.0)
		if step==0:
			point=center-travel*5.5
			_touch(point,true)
		var next:=point+travel
		var started:=Time.get_ticks_usec()
		_drag(point,next)
		point=next
		await process_frame
		frames.append((Time.get_ticks_usec()-started)/1000.0)
		# The exact portrait viewport is rendered for one moving pose per
		# gesture. Run every input update between samples, with the native
		# render loop paused while Mesa would otherwise redraw the world.
		if native and i%NATIVE_SAMPLE_INTERVAL==NATIVE_SAMPLE_INTERVAL-2:
			rendered.append(_draw_native())
			var visible:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
			calls.append(float(RenderingServer.viewport_get_render_info(rid,visible,RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME)))
			triangles.append(float(RenderingServer.viewport_get_render_info(rid,visible,RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME)))
			cpu.append(RenderingServer.viewport_get_measured_render_time_cpu(rid))
			gpu.append(RenderingServer.viewport_get_measured_render_time_gpu(rid))
			peak_textures=maxi(peak_textures,RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TEXTURE_MEM_USED))
		moved+=camera.global_position.distance_to(old_origin)
		old_origin=camera.global_position
		peak_memory=maxi(peak_memory,int(Performance.get_monitor(Performance.MEMORY_STATIC)))
		if step==11:_touch(point,false)
	assert(moved>2.0,"Benchmark did not move the actual portrait camera")
	var frame_metrics:Dictionary={
		"samples":FRAMES,
		"input_update_ms":_percentiles(frames),
		"camera_travel_m":moved,
		"nodes_start":start_nodes,
		"nodes_end":int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)),
		"godot_static_bytes_start":start_memory,
		"godot_static_bytes_peak":peak_memory,
	}
	if not inside:
		frame_metrics.plot_scans=int(stream.update_count)-scans
		frame_metrics.plot_buffer_uploads=int(stream.upload_count)-uploads
	if native:
		assert(rendered.size()==FRAMES/NATIVE_SAMPLE_INTERVAL and calls.max()>0 and triangles.max()>0)
		frame_metrics.native_render_samples=rendered.size()
		frame_metrics.native_render_wall_ms=_percentiles(rendered)
		frame_metrics.draw_calls=_percentiles(calls)
		frame_metrics.primitives=_percentiles(triangles)
		frame_metrics.texture_bytes_peak=peak_textures if peak_textures>0 else null
		frame_metrics.renderer_cpu_ms=_percentiles(cpu) if cpu.max()>0.0 else null
		frame_metrics.renderer_gpu_ms=_percentiles(gpu) if gpu.max()>0.0 else null
	results[label]=frame_metrics
	print("MAP_PAN_FRAME_REVIEW ",label," ",JSON.stringify(frame_metrics))

func _pinch_out(scene:Node3D,label:String)->void:
	scene._stop_camera_motion()
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=67.0
	scene._sync_camera(1.0)
	scene.occupied_plot_renderer.sync_camera(true)
	var center:=root.get_visible_rect().get_center()
	var left:=center-Vector2(132.0,0.0)
	var right:=center+Vector2(132.0,0.0)
	_touch(left,true)
	_touch(right,true,1)
	var frames:Array[float]=[]
	var rendered:Array[float]=[]
	for i in 16:
		var new_left:=left+Vector2(9.5,-1.0)
		var new_right:=right-Vector2(5.0,1.0)
		var started:=Time.get_ticks_usec()
		_drag(left,new_left)
		_drag(right,new_right,1)
		left=new_left
		right=new_right
		await process_frame
		frames.append((Time.get_ticks_usec()-started)/1000.0)
		if native and (i==5 or i==13):rendered.append(_draw_native())
	assert(scene.desired_distance>244.0 and scene.desired_focus.length()>1.0)
	_touch(left,false)
	_touch(right,false,1)
	results[label]={"samples":frames.size(),"input_update_ms":_percentiles(frames),"target_zoom_m":scene.desired_distance}
	if native:
		results[label].native_render_samples=rendered.size()
		results[label].native_render_wall_ms=_percentiles(rendered)
	print("MAP_PINCH_FRAME_REVIEW ",label," ",JSON.stringify(results[label]))

func _overview(scene:Node3D)->void:
	scene._stop_camera_motion()
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=260.0
	scene._sync_camera(1.0)
	scene.occupied_plot_renderer.sync_camera(true)
	for i in 6:await process_frame

func _capture(label:String)->Image:
	await process_frame
	_draw_native()
	var image:=root.get_texture().get_image()
	if not folder.is_empty():
		assert(image.save_png(folder.path_join(label+".png"))==OK)
	return image

func _pixel_change(reference:Image,candidate:Image)->float:
	var changes:=0
	var samples:=0
	for y in range(1,reference.get_height(),4):
		for x in range(1,reference.get_width(),4):
			var a:=reference.get_pixel(x,y)
			var b:=candidate.get_pixel(x,y)
			if maxf(absf(a.r-b.r),maxf(absf(a.g-b.g),absf(a.b-b.b)))>.12:changes+=1
			samples+=1
	return float(changes)/samples

func _run()->void:
	native=DisplayServer.get_name()!="headless"
	var render_loop_before:=RenderingServer.render_loop_enabled
	if native:RenderingServer.render_loop_enabled=false
	folder=OS.get_environment("LOTV_MAP_PAN_REVIEW_DIR")
	root.size=Vector2i(720,1600)
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflinePreviewSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt()
	scene.local_village_preview_enabled=true
	scene.defer_exterior_build=true
	scene.mobile_runtime_budget=true
	root.add_child(scene)
	await process_frame
	assert(scene.private_view)
	var old_limit:=Engine.max_fps
	Engine.max_fps=60
	if native:RenderingServer.viewport_set_measure_render_time(root.get_viewport_rid(),true)
	await _measure(scene,"interior",true)
	if native:await _capture("interior")
	scene._show_village()
	await process_frame
	_assert_models(scene,99,1)
	var original:=OS.get_environment("LOTV_BASELINE_RENDERER")
	var renderer_script:Script=scene.OCCUPIED_PLOT_RENDERER
	var prior_image:Image
	if not original.is_empty():
		var reference:=GDScript.new()
		reference.source_code=FileAccess.get_file_as_string(original)
		assert(not reference.source_code.is_empty() and reference.reload()==OK)
		_replace_renderer(scene,reference)
		await _pinch_out(scene,"pinch-baseline")
		await _overview(scene)
		await _measure(scene,"overview-baseline")
		if native:
			await _overview(scene)
			prior_image=await _capture("overview-baseline")
		_replace_renderer(scene,renderer_script)
	await _pinch_out(scene,"pinch-candidate")
	await _overview(scene)
	await _measure(scene,"overview-candidate")
	var candidate:Dictionary=results["overview-candidate"]
	if native:
		await _overview(scene)
		var current:=await _capture("overview-candidate")
		if prior_image!=null:
			var changed:=_pixel_change(prior_image,current)
			candidate.overview_visible_pixel_change=changed
			assert(changed<.06,"Overview diverged from the same reference camera")
	assert(candidate.plot_scans==0 and candidate.plot_buffer_uploads==0)
	assert(session.attempted_network==0 and session.requests.is_empty())
	if not folder.is_empty():
		var file:=FileAccess.open(folder.path_join("frame-metrics.json"),FileAccess.WRITE)
		assert(file!=null)
		file.store_string(JSON.stringify({"native_renderer":native,
			"baseline_commit":OS.get_environment("LOTV_BASELINE_COMMIT"),"scenes":results},"\t"))
	Engine.max_fps=old_limit
	scene.free()
	RenderingServer.render_loop_enabled=render_loop_before
	print("PASS MAP_PAN_FRAME_REVIEW actual touch input and zero overview uploads")
	quit()

func _replace_renderer(scene:Node3D,script:Script)->void:
	var previous:Node3D=scene.occupied_plot_renderer
	previous.invalidate()
	previous.free()
	var next:Node3D=script.new()
	scene.root_geometry.add_child(next)
	next.configure(scene)
	scene.occupied_plot_renderer=next
