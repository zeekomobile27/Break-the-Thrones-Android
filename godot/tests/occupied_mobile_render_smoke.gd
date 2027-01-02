extends "res://tests/local_castles_preview_smoke.gd"
## Actual 100-plot mobile path. Native checks the 278 renderer against the
## shared stream in the very same viewport/pose, not a toy geometry scene.
var graphical:=false
var output:=""

func _frame_metrics(label:String)->Dictionary:
	RenderingServer.render_loop_enabled=true
	await process_frame
	await RenderingServer.frame_post_draw
	RenderingServer.render_loop_enabled=false
	var rid:=root.get_viewport_rid()
	var typ:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
	var sh:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW
	var p:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
	var c:=RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME
	var result:Dictionary={"calls":RenderingServer.viewport_get_render_info(rid,typ,c),
		"triangles":RenderingServer.viewport_get_render_info(rid,typ,p),
		"shadows":RenderingServer.viewport_get_render_info(rid,sh,p),
		"textures":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TEXTURE_MEM_USED),
		"video":RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_VIDEO_MEM_USED)}
	assert(result.calls>0 and result.triangles>0 and result.shadows==0)
	var image:=root.get_texture().get_image()
	assert(image.get_size()==Vector2i(720,1600))
	if not output.is_empty():
		DirAccess.make_dir_recursive_absolute(output)
		assert(image.save_png(output.path_join(label+".png"))==OK)
	print("OCCUPIED_MOBILE_NATIVE ",label," ",result)
	result.image=image
	return result

func _pixel_difference(a:Image,b:Image,region:Rect2i=Rect2i())->float:
	var changed:=0
	var samples:=0
	if region.size==Vector2i.ZERO:region=Rect2i(Vector2i.ZERO,a.get_size())
	region=region.intersection(Rect2i(Vector2i.ZERO,a.get_size()))
	for y in range(region.position.y+1,region.end.y,4):
		for x in range(region.position.x+1,region.end.x,4):
			var old:=a.get_pixel(x,y)
			var new:=b.get_pixel(x,y)
			if maxf(absf(old.r-new.r),maxf(absf(old.g-new.g),absf(old.b-new.b)))>.12:changed+=1
			samples+=1
	return float(changed)/maxi(1,samples)

func _projected_rect(camera:Camera3D,box:AABB)->Rect2i:
	var extent:=Rect2()
	var first:=true
	for i in 8:
		var p:=box.get_endpoint(i)
		if camera.is_position_behind(p):continue
		var screen:=camera.unproject_position(p)
		if first:
			extent=Rect2(screen,Vector2.ZERO)
			first=false
		else:extent=extent.expand(screen)
	if first:return Rect2i()
	return Rect2i(extent.grow(1.0)).intersection(Rect2i(Vector2i.ZERO,root.size))

func _verify_stream(scene:Node3D,stream:Node3D)->void:
	var source_ids:Dictionary={}
	var placements:=0
	for group in stream.groups.values():
		for band in group.selected:
			var selected:Array=group.selected[band]
			if selected.is_empty():continue
			var batch:MultiMeshInstance3D=group.nodes[band]
			var mm:=batch.multimesh
			assert(batch.visible and mm.mesh==group.mesh)
			var count:=0
			for row in selected:
				assert(row.source.is_inside_tree())
				if row.npc_stock:
					assert(row.source.visible and row.source.layers==0 and row.source_layers==batch.layers)
				else:assert(not row.source.visible)
				assert(row.source.get_instance_id() not in source_ids)
				source_ids[row.source.get_instance_id()]=true
				assert(row.mesh==mm.mesh and row.source.cast_shadow==batch.cast_shadow and row.source_layers==batch.layers)
				if not row.architecture or stream._distance_to_bounds(scene.camera.global_position,row.bounds)<40.0:
					assert(row.detail_factor==1.0,"Close or nonarchitecture asset LOD is unchanged")
				for transform:Transform3D in row.transforms:
					assert(mm.custom_aabb.grow(.015).encloses(transform*mm.mesh.get_aabb()))
					if graphical:
						assert(mm.get_instance_transform(count).is_equal_approx(transform),"Native GPU transform differs from source")
					count+=1
			assert(count==int(batch.get_meta("active_count")) and count<=mm.instance_count)
			if graphical:assert(mm.visible_instance_count==count)
			placements+=count
	assert(placements==stream.current_visible_instances)
	assert(stream.patch_count==100 and stream.merged_patch.mesh.surface_get_array_len(0)>0)
	assert(stream.current_batched_draws<stream.current_original_draws)
	# The authored per-surface native LOD estimate may conservatively
	# retain more geometry at a transition, never less. The 100 tiny
	# merged ground patches add at most 1,600 triangles outside the view.
	assert(stream.current_batched_triangles<=int(stream.current_original_triangles*1.035)+1600)
	assert(scene.render_quality_mode=="high" and root.mesh_lod_threshold==scene.MOBILE_VILLAGE_LOD_PIXELS and is_equal_approx(root.scaling_3d_scale,0.8) and root.msaa_3d==Viewport.MSAA_2X)

func _compare_native(scene:Node3D,stream:Node3D,label:String,at:Vector3,zoom:float)->void:
	scene._stop_camera_motion()
	scene.desired_focus=at
	scene.desired_distance=zoom
	scene._sync_camera(1.0)
	stream.sync_camera(true)
	stream.legacy_review=true
	stream.invalidate()
	# Reproduce build 278's precise mobile overview adapter, which was
	# absent at close and grouped estimated-2x2 architecture at far zoom.
	if zoom>=64.0:
		var prior:Node3D=scene.enable_distant_architecture_review()
		prior.update_mode()
	var baseline:=await _frame_metrics(label+"-278")
	if is_instance_valid(scene.distant_architecture_review):
		scene.distant_architecture_review.invalidate()
		scene.distant_architecture_review.free()
		scene.distant_architecture_review=null
	stream.legacy_review=false
	stream.sync_camera(true)
	_verify_stream(scene,stream)
	var result:=await _frame_metrics(label+"-exact-stream")
	var diff:=_pixel_difference(baseline.image,result.image)
	var changed_sum:=0.0
	var weight:=0
	var close_max:=0.0
	for holder in stream.holders:
		var rect:=_projected_rect(scene.camera,holder.bounds)
		if not rect.has_area() or rect.get_area()<64:continue
		var local_diff:=_pixel_difference(baseline.image,result.image,rect)
		weight+=rect.get_area()
		changed_sum+=local_diff*rect.get_area()
		if holder.index==scene.own_seat and zoom<64.0:close_max=local_diff
	var architecture_roi:=changed_sum/maxi(1,weight)
	print("OCCUPIED_MOBILE_IMAGE_ROI ",label," parcel_roi_diff=",architecture_roi," near_owner_roi_diff=",close_max)
	assert(architecture_roi<.18 and close_max<.075,"Changed appearance within actual projected castle region")
	print("OCCUPIED_MOBILE_COMPARE ",label," calls ",baseline.calls," -> ",result.calls,
		" primitives ",baseline.triangles," -> ",result.triangles,
		" texture_bytes ",baseline.textures," -> ",result.textures," changed_sample_ratio=",diff)
	# Count actual native renderer work, assert significant total frame
	# submission benefit and no compensating triangle workload regression.
	assert(result.calls<=int(baseline.calls*.83))
	assert(result.triangles<=int(baseline.triangles*.90)+3200)
	assert(stream.current_distant_architecture_count>0)
	if baseline.textures>0:assert(result.textures<=baseline.textures+4194304)
	assert(diff<.05,"Candidate materially changed the original high-quality image")

# Every immutable sector must be represented exactly once, including
# transitions from whole-map to local blocks and back. Local plans are
# admitted only when their full AABB is inside the camera at a matching
# imported LOD signature, so every counted surface is a real saved
# submission opportunity, not an off-screen sector.
func _verify_overview_local_plans(stream:Node3D)->int:
	var local_count:=0
	var raw_bytes:=0
	var representation:Dictionary={}
	for sector in stream.overview_buckets.values():
		representation[sector.node.get_instance_id()]=int(sector.node.visible)
	for parent in stream.overview_aggregates:
		if not parent.active:continue
		for sector in parent.sectors:representation[sector.node.get_instance_id()]+=1
	for plan in stream.overview_local_aggregates:
		raw_bytes+=plan.aggregate.node.multimesh.instance_count*12*4
		if not plan.active:continue
		assert(not plan.aggregate.npc_stock)
		local_count+=(plan.sectors.size()-1)*plan.aggregate.node.multimesh.mesh.get_surface_count()
		for sector in plan.sectors:representation[sector.node.get_instance_id()]+=1
	for n in representation.values():assert(n==1,"Duplicate or missing overview sector")
	assert(raw_bytes==stream.overview_local_buffer_bytes and raw_bytes<=stream.OVERVIEW_LOCAL_BUFFER_BUDGET)
	assert(stream.overview_local_aggregates.size()<=stream.OVERVIEW_LOCAL_PLAN_LIMIT)
	return local_count

func _run()->void:
	graphical=DisplayServer.get_name()!="headless"
	if graphical:RenderingServer.render_loop_enabled=false
	output=OS.get_environment("LOTV_OCCUPIED_NATIVE_VISUAL")
	root.size=Vector2i(720,1600)
	var data:=_receipt()
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=OfflinePreviewSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=data.duplicate(true)
	scene.local_village_preview_enabled=true
	scene.defer_exterior_build=true
	scene.mobile_runtime_budget=true
	root.add_child(scene)
	await process_frame
	scene._show_village()
	await process_frame
	_assert_models(scene,99,1)
	var stream:Node3D=scene.occupied_plot_renderer
	assert(stream.active and stream.holders.size()==100 and stream.groups.size()<30)
	assert(stream.npc_stock_count==20 and stream.npc_holders.size()==20)
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=260.0
	scene._sync_camera(1.0)
	stream.sync_camera()
	assert(stream.overview_active and not stream.overview_buckets.is_empty())
	var update_count:int=stream.update_count
	var overview_writes:int=stream.overview_writes
	var original_position:Vector3=scene.camera.global_position
	var local_surface_submissions_saved:=_verify_overview_local_plans(stream)
	for i in 24:
		scene._pan(Vector2(18.0 if i<12 else -18.0,5.0))
		scene._sync_camera(1.0)
		stream.sync_camera()
		assert(stream.overview_active)
		local_surface_submissions_saved+=_verify_overview_local_plans(stream)
	assert(scene.camera.global_position.distance_to(original_position)>3.0)
	print("OVERVIEW_LOCAL_COALESCING actual 99+owner, 25 poses: saved surface slots ",local_surface_submissions_saved,
		" local plans ",stream.overview_local_aggregates.size()," raw buffer bytes ",stream.overview_local_buffer_bytes)
	assert(stream.update_count==update_count and stream.overview_writes==overview_writes)
	var npc:=scene.npc_homes[3].find_child("ReferenceHome1",true,false) as MeshInstance3D
	npc.hide()
	assert(stream.npc_visible_stock_count==19 and stream.overview_writes==overview_writes+1)
	npc.show()
	assert(stream.npc_visible_stock_count==20 and stream.overview_writes==overview_writes+2)
	scene.desired_distance=175.0
	scene._sync_camera(1.0)
	stream.sync_camera()
	assert(stream.overview_active)
	scene.desired_distance=160.0
	scene._sync_camera(1.0)
	stream.sync_camera()
	assert(not stream.overview_active and stream.update_count>update_count)
	# Rehearsal swaps the home at close range, then the player may pan
	# out while the damaged copy is shown. The resident overview buffer
	# must not reintroduce the hidden original or lose its restoration.
	npc.hide()
	for cycle in 3:
		for zoom in [186.0,175.0,168.0,166.0,184.0]:
			scene.desired_distance=zoom
			scene._sync_camera(1.0)
			stream.sync_camera()
			if stream.overview_active:assert(stream.npc_visible_stock_count==19)
			assert(not npc.visible and npc.layers==0)
	npc.show()
	scene.desired_distance=260.0
	scene._sync_camera(1.0)
	stream.sync_camera()
	assert(stream.overview_active and stream.npc_visible_stock_count==20 and npc.layers==0)
	# A stock mesh with a range that may remain relevant in overview
	# uses native range culling without acquiring a second render copy.
	stream.invalidate()
	var stock_layers:=npc.layers
	npc.visibility_range_end=500.0
	stream.sync_camera()
	assert(stream.overview_active and npc.layers==stock_layers and npc.visible)
	npc.hide()
	assert(not npc.visible and npc.layers==stock_layers)
	scene.desired_distance=166.0
	scene._sync_camera(1.0)
	stream.sync_camera()
	assert(not stream.overview_active and not npc.visible and npc.layers==0)
	stream.invalidate()
	npc.visibility_range_end=0.0
	npc.show()
	print("OVERVIEW_IMMUTABLE 24 moving poses zero plot scans and zero reuploads; one sector write per NPC event")
	# Check the detailed path's per-source math independently of the
	# overview sector test above. Both modes are also rendered natively.
	stream.overview_enabled=false
	stream.invalidate()
	# The camera overview covers all original stock architecture. Test the
	# real house-practice visibility protocol on the actual source mesh,
	# without moving the camera or changing any account/receipt.
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=260.0
	scene._sync_camera(1.0)
	stream.sync_camera(true)
	assert(stream.npc_visible_stock_count==20 and stream.npc_batched_stock_draws<stream.npc_original_stock_draws)
	var original_npc_draws:int=stream.npc_original_stock_draws
	var batched_npc_draws:int=stream.npc_batched_stock_draws
	var stock:MeshInstance3D=scene.npc_homes[3].find_child("ReferenceHome1",true,false)
	assert(stock.visible and stock.layers==0)
	stock.hide()
	assert(not stock.visible and stream.npc_visible_stock_count==19)
	# Rebuild during an active rehearsal; hidden stock remains excluded.
	stream.invalidate()
	assert(not stock.visible and stock.layers!=0)
	stream.sync_camera(true)
	assert(not stock.visible and stock.layers==0 and stream.npc_visible_stock_count==19)
	stock.show()
	assert(stock.visible and stream.npc_visible_stock_count==20 and stock.layers==0)
	_verify_stream(scene,stream)
	print("NPC_STOCK_BATCH 20 actual stock sources draws ",original_npc_draws," -> ",batched_npc_draws,"; exact source/mesh/layers/transform, immediate hide/restore and receipt rebuild")
	var owner_at:Vector3=scene.lots[44].position
	# Native capture 100 real slots using the actual local preview
	# projection (same 99+owner architecture as the supplied handset test).
	if graphical:
		# Keep the existing world/UI and camera, freeze all ambient animation
		# and render only these four A/B frames. No long software GPU stress.
		scene.set_process(false)
		scene.root_geometry.process_mode=Node.PROCESS_MODE_DISABLED
		await _compare_native(scene,stream,"close-100",owner_at,43.0)
		await _compare_native(scene,stream,"overview-100",Vector3.ZERO,260.0)
		assert(stream.current_visible_plots==100 and stream.current_batched_triangles<int(stream.current_original_triangles*.75))
		scene.root_geometry.process_mode=Node.PROCESS_MODE_INHERIT
		scene.set_process(true)
		scene._stop_camera_motion()
		scene.desired_focus=owner_at
		scene.desired_distance=43.0
		scene._sync_camera(1.0)
		var center:=root.get_visible_rect().get_center()
		var before:Vector3=scene.desired_focus
		var touch:=InputEventScreenTouch.new()
		touch.index=0;touch.position=center;touch.pressed=true;root.push_input(touch,true)
		var drag:=InputEventScreenDrag.new()
		drag.index=0;drag.relative=Vector2(70,-30);drag.position=center+drag.relative
		root.push_input(drag,true)
		await process_frame
		assert(scene.desired_focus.distance_to(before)>.1 and scene.camera_yaw==scene.VILLAGE_YAW)
		await _frame_metrics("100-after-native-touch-pan")
		_verify_stream(scene,stream)
		touch.pressed=false;touch.position=drag.position;root.push_input(touch,true)
	else:
		var total_draws_original:=0
		var total_draws_batched:=0
		var worst_triangle_ratio:=0.0
		var times:Array[int]=[]
		var fingerprint:Array=[]
		for i in 100:
			scene._stop_camera_motion()
			scene.desired_focus=scene.lots[i].position
			scene.desired_distance=[13.0,24.0,43.0,64.0,130.0,260.0][i%6]
			scene._sync_camera(1.0)
			var before_sync:=Time.get_ticks_usec()
			stream.sync_camera(true)
			times.append(Time.get_ticks_usec()-before_sync)
			_verify_stream(scene,stream)
			fingerprint.append([stream.current_visible_instances,stream.current_original_triangles,stream.current_batched_triangles,stream.current_batched_draws,stream.current_visible_plots])
			total_draws_original+=stream.current_original_draws
			total_draws_batched+=stream.current_batched_draws
			worst_triangle_ratio=maxf(worst_triangle_ratio,float(stream.current_batched_triangles)/maxi(1,stream.current_original_triangles))
		times.sort()
		print("SYNC_BENCH median_us=",times[50]," p90_us=",times[90]," total_ms=",float(times.reduce(func(a,b):return a+b,0))/1000.0," fingerprint=",str(fingerprint).sha256_text())
		assert(total_draws_batched<int(total_draws_original*.48))
		print("OCCUPIED_MOBILE_STRUCTURAL 100 actual camera poses draws ",total_draws_original," -> ",total_draws_batched," worst conservative triangle ratio ",worst_triangle_ratio,
			" gpu transform slots=",stream.current_buffer_capacity," active sources=",stream.source_count," mesh groups=",stream.groups.size())
		# Actual touch input at twenty poses, five input movements each.
		var center:=root.get_visible_rect().get_center()
		var drags:=0
		for i in 20:
			scene._stop_camera_motion()
			scene.desired_focus=scene.lots[(i*7)%100].position
			scene.desired_distance=43.0
			scene._sync_camera(1.0)
			var before:Vector3=scene.desired_focus
			var touch:=InputEventScreenTouch.new()
			touch.index=0;touch.position=center;touch.pressed=true;root.push_input(touch,true)
			for j in 5:
				var drag:=InputEventScreenDrag.new()
				drag.index=0
				drag.relative=Vector2(18,-7)
				drag.position=center+drag.relative*(j+1)
				root.push_input(drag,true)
				await process_frame
				drags+=1
			touch.pressed=false
			touch.position=center+Vector2(90,-35)
			root.push_input(touch,true)
			assert(scene.desired_focus.distance_to(before)>.01)
			assert(scene.camera_yaw==scene.VILLAGE_YAW and scene.camera_pitch==scene.VILLAGE_PITCH)
		print("OCCUPIED_MOBILE_TOUCH ",drags," genuine drag events no geometry duplication")
	# A complete genuine-format synthetic receipt replaces all 99 visual
	# placeholders; no fictitious player is ever stored in a live account.
	var full:=data.duplicate(true)
	for i in 100:
		if i==44:continue
		full.plots[i]={"seat":i,"name":"SYNTHETIC_MOBILE_%03d"%i,"homeTier":[1,2,5,10][i%4],"farmTier":(i%3)+1 if i%3==0 else 0,"expanded":i%3==0}
	full.memberCount=100
	full.revision=2
	assert(scene._valid_snapshot(full))
	scene._strategy_ready(full)
	_assert_models(scene,0,100)
	var current:Node3D=scene.occupied_plot_renderer
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=260.0
	scene._sync_camera(1.0)
	current.overview_enabled=false
	current.sync_camera(true)
	assert(current.current_visible_plots==100)
	_verify_stream(scene,current)
	assert(scene.snapshot==full and session.requests.is_empty() and session.attempted_network==0)
	for i in [0,3,6,9]:
		assert(scene.lots[i].visual.has_node("ReceiptFarmStrip/FarmStripCrops"))
		assert(not scene.lots[i].residence.get_node("SharedCastleFrontageMeadow").visible)
	assert(current.current_batched_triangles<int(current.current_original_triangles*.82))
	scene._focus_own()
	assert(not scene.exterior_ready and not is_instance_valid(current))
	scene._show_village()
	assert(scene.snapshot==full and scene.occupied_plot_renderer.active)
	_assert_models(scene,0,100)
	scene.queue_free()
	await process_frame
	if graphical:RenderingServer.render_loop_enabled=true
	print("PASS 100 local preview and genuine-format synthetic receipts, exact high-quality GPU instance stream, ownership/reentry/zero outbound")
	quit(0)
