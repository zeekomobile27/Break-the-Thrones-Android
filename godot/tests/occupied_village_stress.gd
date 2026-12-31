extends SceneTree
## LOCAL SYNTHETIC STRESS FIXTURE ONLY. Actual production scene, 100 receipt-
## shaped plots, no Firebase/Auth/Cloud calls and no real accounts. This file
## is a test-only entry point; it is never referenced by the shipped app.
class OfflineStressSession extends VillageSession:
	var requests:Array[Dictionary]=[]
	var attempted_network:=0
	func _ready()->void:pass
	func _process(_delta:float)->void:pass
	func restore(_strategy_first:bool=false)->void:
		attempted_network+=1
		push_error("STRESS FIXTURE: attempted real session restoration")
	func strategy_request(action:Dictionary)->void:
		requests.append(action.duplicate(true))
	func _post(_url:String,_body:String,_headers_value:PackedStringArray)->Dictionary:
		attempted_network+=1
		push_error("STRESS FIXTURE: blocked outbound HTTP")
		return {"ok":false,"error":"STRESS_FIXTURE_NETWORK_BLOCKED"}

const MIXED_TIERS:Array[int]=[1,2,5,10]
var scene:Node3D
var session:OfflineStressSession
var graphical:=false
var output:=""
var triangle_cache:Dictionary={}

func _initialize()->void:call_deferred("_run")

func _receipt(full:bool)->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	for i in 100:
		if not full and i!=44:continue
		var tier:int=MIXED_TIERS[i%MIXED_TIERS.size()]
		var developed:=i%3==0 and i!=44
		plots[i]={"seat":i,"name":"SYNTHETIC_STRESS_%03d"%i,"homeTier":tier,"farmTier":1+i%3 if developed else 0,"expanded":developed}
	var price={"gold":10,"wood":20,"stone":30,"marble":0}
	var prices:Array=[]
	for i in 10:prices.append(price.duplicate())
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001",
		"villageName":{"ar":"LOCAL SYNTHETIC STRESS ONLY","en":"LOCAL SYNTHETIC STRESS ONLY"},
		"revision":2 if full else 1,"memberCount":100 if full else 1,"ownSeat":44,"ownRevision":1,
		"resources":{"gold":500,"wood":400,"stone":400,"marble":80,"wheat":0},
		"catalog":{"home":prices,"farm":[price,price,price],"expand":price},
		"plots":plots,"receipt":null}

func _mesh_triangles(mesh:Mesh)->int:
	# Authored indexed triangles, NOT actual visible/frustum or shadow work.
	# Cache by shared mesh instance so we don't read 100 identical buffers.
	var id:=mesh.get_instance_id()
	if triangle_cache.has(id):return triangle_cache[id]
	var count:=0
	for surface in mesh.get_surface_count():
		var arrays:Array=mesh.surface_get_arrays(surface)
		if arrays.is_empty() or arrays[Mesh.ARRAY_VERTEX]==null:continue
		var index:Variant=arrays[Mesh.ARRAY_INDEX]
		count+=int((index.size() if index!=null and index.size()>0 else arrays[Mesh.ARRAY_VERTEX].size())/3.0)
	triangle_cache[id]=count
	return count

func _audit_plot_geometry(label:String)->void:
	var stats:Dictionary={"mesh_nodes":0,"multimesh_nodes":0,"instanced_copies":0,"authored_base_triangles":0,"surface_submissions_before_culling":0}
	var meshes:Dictionary={}
	var distinct_keep_resources:Dictionary={}
	var stage_counts:Dictionary={}
	for lot in scene.lots:
		for node in lot.visual.find_children("*","GeometryInstance3D",true,false):
			if not node.visible:continue
			var mesh:Mesh=null
			var copies:=1
			if node is MeshInstance3D:
				mesh=node.mesh
				stats.mesh_nodes+=1
			elif node is MultiMeshInstance3D and node.multimesh!=null:
				mesh=node.multimesh.mesh
				copies=node.multimesh.instance_count
				stats.multimesh_nodes+=1
				stats.instanced_copies+=copies
			if mesh==null:continue
			meshes[mesh.get_instance_id()]=true
			stats.authored_base_triangles+=_mesh_triangles(mesh)*copies
			stats.surface_submissions_before_culling+=mesh.get_surface_count()
		var tier:int=int(lot.tier)
		if tier<=0:continue
		var appearance:Node3D=lot.residence.get_node("ReceiptCastleAppearance")
		var stage:int=scene.CASTLE_APPEARANCE.stage_for(tier)
		assert(appearance.get_meta("appearance_stage")==stage)
		assert(appearance.get_meta("appearance_skin")==scene.CASTLE_APPEARANCE.FREE_SKIN)
		stage_counts[stage]=int(stage_counts.get(stage,0))+1
		var ids:Array[int]=[]
		var components:=appearance.find_children("*","MeshInstance3D",true,false)
		if appearance is MeshInstance3D:components.push_front(appearance)
		for part in components:
			assert(part.mesh!=null)
			ids.append(part.mesh.get_instance_id())
		assert(not ids.is_empty())
		ids.sort()
		# All 25 copies of each stage share the same real imported mesh
		# resources rather than duplicating one model's vertex buffers.
		if distinct_keep_resources.has(stage):assert(ids==distinct_keep_resources[stage])
		else:distinct_keep_resources[stage]=ids
	stats["unique_mesh_resources"]=meshes.size()
	stats["geometry_tree_nodes"]=scene.root_geometry.find_children("*","Node",true,false).size()
	# Engine-wide memory/resources (not scoped plot memory or APK size).
	stats["engine_static_memory_bytes"]=int(Performance.get_monitor(Performance.MEMORY_STATIC))
	stats["engine_resource_count"]=int(Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT))
	print("STRESS_AUTHORED ",label," ",JSON.stringify(stats)," stage_counts=",stage_counts)

# Compare exactly the same fixture/counters as the prior baseline. Additional
# assertions prove resource sharing is exact and each farm has its own buffer.
func _verify_farm_cache(label:String)->void:
	var seen_buffers:Dictionary={}
	var tier_counts:Dictionary={}
	var expanded:=0
	for lot in scene.lots:
		if not lot.expanded:continue
		expanded+=1
		var holder:Node3D=lot.visual.get_node("ReceiptFarmStrip")
		assert(is_equal_approx(holder.rotation.y,PI/2))
		var soil:MeshInstance3D=holder.get_node("FarmStripSoil")
		var soil_mesh:=soil.mesh as PlaneMesh
		assert(soil_mesh!=null and soil_mesh==scene.farm_soil_mesh and soil.position.is_equal_approx(Vector3(-5.42,.03,0)))
		assert(soil_mesh.size.is_equal_approx(Vector2(1.38,6.3)))
		var soil_material:=soil_mesh.material as StandardMaterial3D
		assert(soil_material!=null and soil_material.albedo_color==Color(.49,.38,.23))
		assert(soil_material.uv1_scale==Vector3(1,3.2,1))
		for key in ["FarmStripBorderSouth","FarmStripBorderNorth"]:
			var border:MeshInstance3D=holder.get_node(key)
			var border_mesh:=border.mesh as BoxMesh
			assert(border_mesh!=null and border_mesh==scene.farm_border_mesh and border_mesh.size.is_equal_approx(Vector3(1.38,.30,.20)))
			assert(border.position.is_equal_approx(Vector3(-5.42,.16,-3.16 if key.ends_with("South") else 3.16)))
			assert(border_mesh.material==scene.wall_material)
		var tier:int=lot.farmTier
		if tier==0:
			assert(not holder.has_node("FarmStripCrops"))
			continue
		tier_counts[tier]=int(tier_counts.get(tier,0))+1
		var crops:MultiMeshInstance3D=holder.get_node("FarmStripCrops")
		var mm:MultiMesh=crops.multimesh
		assert(mm.mesh==scene.farm_leaf_meshes[tier] and mm.instance_count==22+tier*10)
		assert(not seen_buffers.has(mm.get_instance_id()))
		seen_buffers[mm.get_instance_id()]=true
		var mat:StandardMaterial3D=mm.mesh.surface_get_material(0)
		assert(mat==scene.farm_crop_materials[1 if tier==1 else 2])
		assert(mat.albedo_color==(Color(.23,.39,.12) if tier==1 else Color(.30,.46,.16)))
		assert(mat.cull_mode==BaseMaterial3D.CULL_DISABLED)
		var arrays:Array=mm.mesh.surface_get_arrays(0)
		var vertices:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
		var uvs:PackedVector2Array=arrays[Mesh.ARRAY_TEX_UV]
		assert(uvs.size()==vertices.size())
		var raw_indices:Variant=arrays[Mesh.ARRAY_INDEX]
		var indexed:bool=raw_indices!=null and raw_indices.size()>0
		assert((raw_indices.size()==42 and vertices.size()<=42) if indexed else vertices.size()==42)
		var cursor:=0
		for branch in range(7):
			var a:=TAU*float(branch)/7.0
			var direction:=Vector3(cos(a),0,sin(a))
			var across:=Vector3(-sin(a),0,cos(a))*.025
			var height:=.24+tier*.10+float(branch%3)*.025
			var tip:=direction*.16+Vector3(0,height,0)
			var middle:=direction*.06+Vector3(0,height*.62,0)
			var vein:=Vector3(0,.025,0)
			for pos in [vein,middle-across,middle+across,middle-across,tip,middle+across]:
				var vertex:int=int(raw_indices[cursor]) if indexed else cursor
				assert(vertex>=0 and vertex<vertices.size())
				assert(vertices[vertex].is_equal_approx(pos))
				assert(uvs[vertex].is_equal_approx(Vector2(pos.x*2.0,pos.y*2.0)))
				cursor+=1
		if graphical:
			for i in mm.instance_count:
				var row:=i/3
				var p:=Vector3(-5.42-.45+float(i%3)*.45,.20+tier*.05,-2.9+float(row)*5.8/float((mm.instance_count+2)/3))
				assert(mm.get_instance_transform(i).is_equal_approx(Transform3D(Basis(Vector3.UP,float(i)*.77),p)))
	assert(expanded>0 and seen_buffers.size()>0)
	print("STRESS_FARM_CACHE ",label," expanded=",expanded," tiers=",tier_counts," independent_buffers=",seen_buffers.size(),
		" shared_leaf_meshes=",scene.farm_leaf_meshes.size()," shared_crop_materials=",scene.farm_crop_materials.size(),
		" exact soil/borders/leaf vertices/UV/material verified")

func _pose(label:String,focus:Vector3,zoom:float)->void:
	scene._stop_camera_motion()
	scene.desired_focus=focus
	scene.desired_distance=zoom
	scene._sync_camera(1.0)
	# The graphical test can opt into the alternate distant submission;
	# apply its policy after this direct test pose, as the real frame does.
	if is_instance_valid(scene.distant_architecture_review):scene.distant_architecture_review.update_mode()
	assert(scene.camera.current and not scene.private_view)
	assert(is_equal_approx(scene.camera_yaw,scene.VILLAGE_YAW))
	assert(is_equal_approx(scene.camera_pitch,scene.VILLAGE_PITCH))
	await process_frame
	if not graphical:return
	# Real completed-frame viewport counters (desktop renderer, NOT phone).
	for i in 2:
		await process_frame
		await RenderingServer.frame_post_draw
	var vp:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
	var shadow:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW
	var primitives:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
	var calls:=RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME
	var rid:=root.get_viewport_rid()
	var elapsed:Array[float]=[]
	for i in 5:
		var start:=Time.get_ticks_usec()
		await process_frame
		await RenderingServer.frame_post_draw
		elapsed.append(float(Time.get_ticks_usec()-start)/1000.0)
	elapsed.sort()
	print("STRESS_RENDER ",label," visible_primitives=",RenderingServer.viewport_get_render_info(rid,vp,primitives),
		" visible_draw_calls=",RenderingServer.viewport_get_render_info(rid,vp,calls),
		" shadow_primitives=",RenderingServer.viewport_get_render_info(rid,shadow,primitives),
		" shadow_draw_calls=",RenderingServer.viewport_get_render_info(rid,shadow,calls),
		" median_wall_ms=",elapsed[2]," max_wall_ms=",elapsed[-1],
		" resolution=",root.size," renderer=",RenderingServer.call("get_current_rendering_method") if RenderingServer.has_method("get_current_rendering_method") else "unknown")
	if not output.is_empty():
		var frame:=root.get_texture().get_image()
		assert(not frame.is_empty() and frame.save_png(output.path_join(label+".png"))==OK)

func _verify_overview_batches(review:Node3D,expected_active:bool)->void:
	assert(review.active==expected_active and not review.dirty)
	assert(not review.batches.is_empty() and review.raw_surface_submissions_saved>0 and review.sources_batched>0)
	var seen:Dictionary={}
	for item in review.batches:
		var batch:MultiMeshInstance3D=item.node
		assert(batch.visible==expected_active)
		assert(item.sources.size()==batch.multimesh.instance_count and item.transforms.size()==item.sources.size())
		for j in item.sources.size():
			var source:MeshInstance3D=item.sources[j]
			assert(is_instance_valid(source) and source.visible!=expected_active)
			assert(not seen.has(source.get_instance_id()))
			seen[source.get_instance_id()]=true
			assert(source.mesh==batch.multimesh.mesh and source.cast_shadow==batch.cast_shadow and source.layers==batch.layers)
			assert(source.gi_mode==batch.gi_mode and is_equal_approx(source.lod_bias,batch.lod_bias))
			assert((batch.global_transform*item.transforms[j]).is_equal_approx(source.global_transform))
			if graphical:assert(batch.multimesh.get_instance_transform(j).is_equal_approx(item.transforms[j]))
	assert(seen.size()==review.sources_batched)
	print("STRESS_DISTANT_BATCHES active=",expected_active," groups=",review.batches.size(),
		" original_instances_grouped=",seen.size()," raw_surface_submissions_saved=",review.raw_surface_submissions_saved,
		" last_rebuild_wall_ms=",float(review.last_rebuild_usec)/1000.0," exact transforms/material mesh/shadow verified")

func _pan_fixture()->void:
	scene._stop_camera_motion()
	var before:Vector3=scene.desired_focus
	var center:=root.get_visible_rect().get_center()
	var finger:=InputEventScreenTouch.new()
	finger.index=0
	finger.position=center
	finger.pressed=true
	root.push_input(finger,true)
	assert(scene.fingers.size()==1)
	var elapsed:Array[float]=[]
	var point:=center
	for relative in [Vector2(35,-12),Vector2(30,-10),Vector2(23,-9),Vector2(19,-8),Vector2(18,-7),Vector2(18,-7)]:
		var drag:=InputEventScreenDrag.new()
		drag.index=0
		drag.position=point+relative
		drag.relative=relative
		point=drag.position
		var start:=Time.get_ticks_usec()
		root.push_input(drag,true)
		await process_frame
		if graphical:
			await RenderingServer.frame_post_draw
			elapsed.append(float(Time.get_ticks_usec()-start)/1000.0)
	finger.position=point
	finger.pressed=false
	root.push_input(finger,true)
	assert(scene.fingers.is_empty() and scene.desired_focus.distance_to(before)>.1)
	assert(is_equal_approx(scene.camera_yaw,scene.VILLAGE_YAW) and is_equal_approx(scene.camera_pitch,scene.VILLAGE_PITCH))
	if graphical:
		elapsed.sort()
		print("STRESS_PAN six real input drag steps, desktop median_wall_ms=",elapsed[3]," max_wall_ms=",elapsed[-1])

func _run()->void:
	graphical=DisplayServer.get_name()!="headless"
	output=OS.get_environment("LOTV_STRESS_OUTPUT_DIR")
	if graphical and not output.is_empty():DirAccess.make_dir_recursive_absolute(output)
	root.size=Vector2i(540,960) if graphical else Vector2i(720,1600)
	await process_frame
	# Baseline and full receipts go through actual production entry and the
	# same shared camera, not a simplified synthetic scene or fake visuals.
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	session=OfflineStressSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt(false)
	var boot_us:=Time.get_ticks_usec()
	root.add_child(scene)
	print("STRESS_CPU single_member_boot_scene_wall_ms=",float(Time.get_ticks_usec()-boot_us)/1000.0)
	await process_frame
	assert(scene.world_ready and scene.private_view and scene.own_seat==44)
	assert(not scene.distant_architecture_allowed and not is_instance_valid(scene.distant_architecture_review))
	assert(session.attempted_network==0 and session.requests.is_empty())
	scene._show_village()
	_audit_plot_geometry("single_member")
	var owner_at:Vector3=scene.lots[44].position
	await _pose("single-owner-close",owner_at,24.0)
	await _pose("single-entire-village",Vector3.ZERO,scene.ZOOM_MAX)
	assert(not scene.distant_architecture_allowed and not is_instance_valid(scene.distant_architecture_review))

	var full:=_receipt(true)
	assert(scene._valid_snapshot(full))
	var receipt_us:=Time.get_ticks_usec()
	scene._strategy_ready(full)
	print("STRESS_CPU set_100_occupied_receipt_wall_ms=",float(Time.get_ticks_usec()-receipt_us)/1000.0)
	assert(scene.world_ready and scene.snapshot.memberCount==100 and not scene.private_view)
	assert(scene.distant_architecture_allowed)
	assert(scene.lots.size()==100 and scene.npc_homes.size()==20 and scene.relocation_plots.size()==80)
	assert(scene.outdoor_royal_hud.member_count==100)
	var counts:Dictionary={}
	var original_ids:Array[int]=[]
	for i in scene.lots.size():
		var lot:Dictionary=scene.lots[i]
		assert(lot.tier==MIXED_TIERS[i%4] and lot.owned==(i==44))
		assert(lot.name=="SYNTHETIC_STRESS_%03d"%i)
		assert(is_instance_valid(lot.residence) and not lot.visual.has_node("VacantPlotMarkers"))
		assert(lot.residence.has_node("ReceiptCastleAppearance"))
		counts[lot.tier]=int(counts.get(lot.tier,0))+1
		original_ids.append(lot.visual.get_instance_id())
	for tier in MIXED_TIERS:assert(counts[tier]==25)
	_audit_plot_geometry("hundred_occupied")
	_verify_farm_cache("original_fixture")
	await _pose("full-owner-close",owner_at,24.0)
	# Freeze scene-level resident/horse transforms and animation for the
	# direct same-camera overview A/B; the shader clock can still advance.
	var original_process_mode:=scene.process_mode
	scene.process_mode=Node.PROCESS_MODE_DISABLED
	await _pose("full-entire-village",Vector3.ZERO,scene.ZOOM_MAX)
	# A/B using the actual same full village at the identical fixed camera.
	# Only the explicit test enables the alternative distant submission.
	assert(not is_instance_valid(scene.distant_architecture_review))
	var review:Node3D=scene.enable_distant_architecture_review()
	assert(scene.DISTANT_ARCHITECTURE_ACTIVATE_DISTANCE==review.ACTIVATE_DISTANCE and scene.distance>=review.ACTIVATE_DISTANCE)
	review.update_mode()
	_verify_overview_batches(review,true)
	await _pose("full-entire-village-instanced",Vector3.ZERO,scene.ZOOM_MAX)
	scene.process_mode=original_process_mode
	await _pose("full-owner-close-native-fallback",owner_at,24.0)
	assert(scene.distance<review.DEACTIVATE_DISTANCE)
	_verify_overview_batches(review,false)
	for i in scene.lots.size():assert(scene.lots[i].visual.get_instance_id()==original_ids[i])
	await _pose("full-southwest-street",scene.lots[0].position,42.0)
	await _pan_fixture()
	await _pose("full-northeast-street",scene.lots[99].position,42.0)
	await _pan_fixture()

	# Exact receipt changes only: same-stage level stays same visual,
	# changed-stage level rebuilds only that plot, other 98 unaffected.
	# Active overview must discard the old batches before an authoritative
	# changed-stage source is freed. Verify the synchronous original fallback.
	await _pose("full-overview-before-receipt",Vector3.ZERO,scene.ZOOM_MAX)
	_verify_overview_batches(review,true)
	var previous_batches:Array[Node3D]=[]
	for item in review.batches:previous_batches.append(item.node)
	full.plots[1].homeTier=3
	full.plots[5].homeTier=5
	full.revision+=1
	var update_us:=Time.get_ticks_usec()
	scene._strategy_ready(full.duplicate(true))
	print("STRESS_CPU two_level_updates_wall_ms=",float(Time.get_ticks_usec()-update_us)/1000.0)
	assert(not review.active and review.dirty and review.batches.is_empty())
	for old in previous_batches:assert(not is_instance_valid(old))
	for i in scene.lots.size():
		var id:int=scene.lots[i].visual.get_instance_id()
		assert(id!=original_ids[i] if i==5 else id==original_ids[i])
	assert(scene.lots[1].tier==3 and scene.lots[5].tier==5)
	review.update_mode()
	_verify_overview_batches(review,true)
	scene._focus_own()
	assert(scene.private_view and not review.active)
	_verify_overview_batches(review,false)
	scene._show_village()
	assert(not scene.private_view and not review.active)
	_verify_overview_batches(review,false)
	# Same receipt delta A/B, after all original benchmark screenshots.
	# Toggle four real existing farms between tiers while retaining the
	# rest of the authoritative village. Warm each path, alternate samples.
	await _pose("full-overview-farm-update",Vector3.ZERO,scene.ZOOM_MAX)
	_verify_overview_batches(review,true)
	var baseline:Dictionary=full.duplicate(true)
	var changed_farm:Dictionary=full.duplicate(true)
	for i in [0,3]:changed_farm.plots[i].farmTier=2
	for i in [6,9]:changed_farm.plots[i].farmTier=3
	changed_farm.plots[8].name="SYNTHETIC_STRESS_RENAMED_008"
	var farms:=[0,3,6,9]
	var clock_revision:int=full.revision
	var legacy_times:Array[int]=[]
	var partial_times:Array[int]=[]
	for pair in 4:
		for legacy in ([true,false] if pair%2==0 else [false,true]):
			# Restore exactly the same pre-change receipt, then warm/rebuild
			# overview if required before timing the next forward update.
			scene.legacy_full_plot_receipt_review=false
			clock_revision+=1
			baseline.revision=clock_revision
			scene._strategy_ready(baseline.duplicate(true))
			review.update_mode()
			_verify_overview_batches(review,true)
			var visual_ids:Array[int]=[]
			var residences:Array[int]=[]
			var old_farms:Dictionary={}
			for i in scene.lots.size():
				visual_ids.append(scene.lots[i].visual.get_instance_id())
				residences.append(scene.lots[i].residence.get_instance_id())
				if i in farms:old_farms[i]=scene.lots[i].visual.get_node("ReceiptFarmStrip")
			var old_batches:Array[Node3D]=[]
			for item in review.batches:old_batches.append(item.node)
			scene.legacy_full_plot_receipt_review=legacy
			clock_revision+=1
			changed_farm.revision=clock_revision
			var start:=Time.get_ticks_usec()
			scene._strategy_ready(changed_farm.duplicate(true))
			var elapsed:=Time.get_ticks_usec()-start
			if legacy:
				assert(not review.active and review.dirty and review.batches.is_empty())
				for node in old_batches:assert(not is_instance_valid(node))
				if pair>0:legacy_times.append(elapsed)
			else:
				_verify_overview_batches(review,true)
				for node in old_batches:assert(is_instance_valid(node))
				for i in scene.lots.size():
					assert(scene.lots[i].visual.get_instance_id()==visual_ids[i])
					assert(scene.lots[i].residence.get_instance_id()==residences[i])
				if pair>0:partial_times.append(elapsed)
			for i in farms:
				assert(not is_instance_valid(old_farms[i]))
				assert(scene.lots[i].visual.has_node("ReceiptFarmStrip/FarmStripCrops"))
			assert(scene.lots[8].name=="SYNTHETIC_STRESS_RENAMED_008")
			_verify_farm_cache("partial_farm_update")
			# Also account for the real required batch rebuild before the
			# next rendered frame, reported separately from receipt timings.
			if legacy:
				review.update_mode()
				_verify_overview_batches(review,true)
				print("STRESS_CPU legacy_farm_overview_rebuild_us=",review.last_rebuild_usec)
	scene.legacy_full_plot_receipt_review=false
	legacy_times.sort()
	partial_times.sort()
	print("STRESS_CPU four_farm_and_rename_receipt_us legacy=",legacy_times," partial=",partial_times," medians=",legacy_times[1],"/",partial_times[1])
	full=changed_farm.duplicate(true)
	# Expansion removal/re-add uses the same authoritative farm strip,
	# leaving the residence and all overview sources untouched.
	var old_residence:Node3D=scene.lots[0].residence
	full.plots[0].expanded=false
	full.plots[0].farmTier=0
	full.revision+=1
	scene._strategy_ready(full.duplicate(true))
	assert(scene.lots[0].residence==old_residence and not scene.lots[0].visual.has_node("ReceiptFarmStrip"))
	_verify_overview_batches(review,true)
	full.plots[0].expanded=true
	full.plots[0].farmTier=2
	full.revision+=1
	scene._strategy_ready(full.duplicate(true))
	assert(scene.lots[0].residence==old_residence and scene.lots[0].visual.has_node("ReceiptFarmStrip/FarmStripCrops"))
	_verify_overview_batches(review,true)
	_verify_farm_cache("all_three_tiers")
	assert(scene.farm_leaf_meshes.size()==3 and scene.farm_crop_materials.size()==2)
	assert(scene.farm_leaf_meshes[2].surface_get_material(0)==scene.farm_leaf_meshes[3].surface_get_material(0))
	# Real automatic lazy path: unlike the explicit frozen A/B above,
	# create the review adapter by the actual live-scene process at far
	# zoom only. Do not grant any fake account state or touch a server.
	review.invalidate()
	review.free()
	scene.distant_architecture_review=null
	assert(scene.distant_architecture_allowed)
	assert(not is_instance_valid(scene.distant_architecture_review))
	await _pose("full-auto-near-no-adapter",owner_at,24.0)
	assert(not is_instance_valid(scene.distant_architecture_review))
	scene.desired_focus=Vector3.ZERO
	scene.desired_distance=scene.ZOOM_MAX
	scene._sync_camera(1.0)
	for i in 4:await process_frame
	assert(is_instance_valid(scene.distant_architecture_review))
	var automatic:Node3D=scene.distant_architecture_review
	_verify_overview_batches(automatic,true)
	scene.desired_focus=owner_at
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	for i in 3:await process_frame
	_verify_overview_batches(automatic,false)
	# A single-member accepted receipt disables/frees the adapter. This
	# teardown is local synthetic data exclusively, not a sign-out/HTTP.
	var single:=_receipt(false)
	single.revision=int(full.revision)+1
	scene._strategy_ready(single)
	assert(not scene.distant_architecture_allowed and not is_instance_valid(scene.distant_architecture_review))
	assert(not is_instance_valid(automatic) and scene.snapshot.memberCount==1)
	print("PASS accepted-member policy: lazy exterior far auto enable, exact near rollback, one-member receipt teardown")
	assert(session.requests.is_empty() and session.attempted_network==0)
	print("PASS LOCAL SYNTHETIC ONLY: 100 occupied plots (25× four approved stages), 20 NPC houses, 80 separate reserves, real production receipts/pan, shared model resources, exact receipt updates, zero outbound requests")
	quit(0)
