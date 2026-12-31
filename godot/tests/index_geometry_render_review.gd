extends "res://tests/occupied_village_stress.gd"
## Offline graphical A/B ONLY. Actual loaded village + courtyard, same
## camera, object transforms and material references, no backend requests.
## Rebind only repeated procedural vertex buffers and retain every triangle.
const VILLAGE_INDEX_SOURCE=preload("res://scripts/strategy/village.gd")
const BIRD_INDEX_SOURCE=preload("res://scripts/strategy/village_bird.gd")
var indexed_to_original:Dictionary={}
var mapped_nodes:Array[Dictionary]=[]
var mapped_multimeshes:Dictionary={}
var frames_per_sample:=2

func _pair_mesh(indexed:ArrayMesh,original:ArrayMesh)->void:
	assert(indexed!=null and original!=null and indexed.get_surface_count()==1 and original.get_surface_count()==1)
	assert(indexed.get_aabb().is_equal_approx(original.get_aabb()))
	assert(indexed.surface_get_array_index_len(0)==original.surface_get_array_len(0))
	# Render exactly the same shared material object, including texture
	# filter and normal-scale settings made by the loaded production scene.
	original.surface_set_material(0,indexed.surface_get_material(0))
	indexed_to_original[indexed.get_instance_id()]={"indexed":indexed,"original":original}

func _make_mesh_pairs()->void:
	var generator:Node3D=VILLAGE_INDEX_SOURCE.new()
	generator.legacy_unindexed_repeated_mesh_review=true
	for key in scene.orchard_tree_meshes:
		_pair_mesh(scene.orchard_tree_meshes[key],generator._orchard_tree_mesh(key))
	_pair_mesh(scene.frontage_plants_mesh,generator._frontage_plant_mesh())
	_pair_mesh(scene.climbing_blossom_mesh,generator._wall_climber_mesh())
	for key in scene.farm_leaf_meshes:
		_pair_mesh(scene.farm_leaf_meshes[key],generator._farm_leaf_mesh(key))
	BIRD_INDEX_SOURCE.legacy_unindexed_mesh_review=true
	_pair_mesh(BIRD_INDEX_SOURCE._body_mesh,BIRD_INDEX_SOURCE._build_body())
	for i in 2:
		var side:float=-1.0 if i==0 else 1.0
		_pair_mesh(BIRD_INDEX_SOURCE._inner_meshes[i],BIRD_INDEX_SOURCE._build_inner(side))
		_pair_mesh(BIRD_INDEX_SOURCE._outer_meshes[i],BIRD_INDEX_SOURCE._build_outer(side))
	BIRD_INDEX_SOURCE.legacy_unindexed_mesh_review=false
	generator.free()
	for node in scene.find_children("*","GeometryInstance3D",true,false):
		var mesh:Mesh=null
		var mm:MultiMesh=null
		if node is MeshInstance3D:
			mesh=node.mesh
		elif node is MultiMeshInstance3D and node.multimesh!=null:
			mm=node.multimesh
			mesh=mm.mesh
		if mesh==null or not indexed_to_original.has(mesh.get_instance_id()):continue
		var pair:Dictionary=indexed_to_original[mesh.get_instance_id()]
		mapped_nodes.append({"node":node,"pair":pair,"transform":node.global_transform,
			"shadow":node.cast_shadow,"layers":node.layers,"visible":node.visible,
			"lod":node.lod_bias,"begin":node.visibility_range_begin,"end":node.visibility_range_end})
		if mm!=null:
			mapped_multimeshes[mm.get_instance_id()]={"mm":mm,"pair":pair,"buffer":mm.buffer,"count":mm.instance_count}
	assert(mapped_nodes.size()>100 and not mapped_multimeshes.is_empty() and indexed_to_original.size()>=8)
	print("INDEX_RENDER paired_meshes=",indexed_to_original.size()," actual_geometry_nodes=",mapped_nodes.size()," multimesh_buffers=",mapped_multimeshes.size())

func _bind_index_mode(indexed:bool)->void:
	var key:="indexed" if indexed else "original"
	for row in mapped_multimeshes.values():
		var mm:MultiMesh=row.mm
		mm.mesh=row.pair[key]
		assert(mm.buffer==row.buffer and mm.instance_count==row.count)
	for row in mapped_nodes:
		var node:GeometryInstance3D=row.node
		if node is MeshInstance3D:node.mesh=row.pair[key]
		assert(node.global_transform.is_equal_approx(row.transform) and node.cast_shadow==row.shadow and node.layers==row.layers and node.visible==row.visible)
		assert(node.lod_bias==row.lod and node.visibility_range_begin==row.begin and node.visibility_range_end==row.end)
		var selected:Mesh=node.mesh if node is MeshInstance3D else node.multimesh.mesh
		assert(selected==row.pair[key])
		assert(selected.surface_get_material(0)==row.pair.indexed.surface_get_material(0))

func _capture_counters()->Dictionary:
	var rid:=root.get_viewport_rid()
	var vp:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
	var sh:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW
	var prim:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
	var calls:=RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME
	return {"visible_primitives":RenderingServer.viewport_get_render_info(rid,vp,prim),
		"visible_draws":RenderingServer.viewport_get_render_info(rid,vp,calls),
		"shadow_primitives":RenderingServer.viewport_get_render_info(rid,sh,prim),
		"shadow_draws":RenderingServer.viewport_get_render_info(rid,sh,calls)}

func _sample_index_mode(label:String,indexed:bool,screenshot:bool)->Dictionary:
	_bind_index_mode(indexed)
	# Warm the new submission path and same viewport once after rebinding.
	await process_frame
	await RenderingServer.frame_post_draw
	var samples:Array[float]=[]
	for i in frames_per_sample:
		var start:=Time.get_ticks_usec()
		await process_frame
		await RenderingServer.frame_post_draw
		samples.append(float(Time.get_ticks_usec()-start)/1000.0)
	samples.sort()
	var counters:=_capture_counters()
	if screenshot:
		var image:=root.get_texture().get_image()
		assert(not image.is_empty() and image.save_png(output.path_join(label+("-indexed" if indexed else "-original")+".png"))==OK)
	return {"wall_ms":samples,"counters":counters,"mean_ms":(samples[0]+samples[-1])*.5}

func _compare_render(label:String)->void:
	var legacy:Array[float]=[]
	var optimized:Array[float]=[]
	var camera:Camera3D=scene.private_court.estate_camera if scene.private_view else scene.camera
	var pose:Transform3D=camera.global_transform
	for pair in 3:
		for indexed in ([false,true] if pair%2==0 else [true,false]):
			var sample:Dictionary=await _sample_index_mode(label,indexed,pair==0)
			assert(camera.current and camera.global_transform.is_equal_approx(pose))
			assert(sample.counters.visible_primitives>0 and sample.counters.visible_draws>0)
			if indexed:optimized.append(sample.mean_ms)
			else:legacy.append(sample.mean_ms)
			print("INDEX_RENDER ",label," pair=",pair," indexed=",indexed," ",JSON.stringify(sample))
	legacy.sort()
	optimized.sort()
	print("INDEX_RENDER_MEDIAN ",label," original_ms=",legacy," indexed_ms=",optimized," medians=",legacy[1],"/",optimized[1])
	_bind_index_mode(true)

func _run()->void:
	graphical=DisplayServer.get_name()!="headless"
	assert(graphical,"Render probe requires real rendered frames, not headless")
	output=OS.get_environment("LOTV_INDEX_RENDER_OUTPUT_DIR")
	assert(not output.is_empty())
	assert(DirAccess.make_dir_recursive_absolute(output)==OK)
	root.size=Vector2i(540,960)
	await process_frame
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	session=OfflineStressSession.new()
	scene.add_child(session)
	session.verified=true
	scene.session=session
	scene.boot_snapshot=_receipt(false)
	root.add_child(scene)
	assert(scene.world_ready and scene.private_view and scene.own_seat==44)
	scene._strategy_ready(_receipt(true))
	assert(scene.snapshot.memberCount==100 and scene.private_view and scene.private_court.estate_camera.current)
	_make_mesh_pairs()
	# Freeze all simulation/animation/gesture clocks and nearly freeze
	# shader TIME too. Physics, account, camera controls untouched in normal
	# gameplay; tiny nonzero time scale affects this test process only.
	scene.process_mode=Node.PROCESS_MODE_DISABLED
	Engine.time_scale=.000001
	print("INDEX_RENDER desktop resolution=",root.size," renderer=",RenderingServer.call("get_current_rendering_method") if RenderingServer.has_method("get_current_rendering_method") else "unknown")
	await _compare_render("private-default")
	scene._show_village()
	scene.desired_focus=scene.lots[44].position
	scene.desired_distance=24.0
	scene._sync_camera(1.0)
	assert(scene.camera.current and not scene.private_view)
	await _compare_render("full-village-owner-close")
	Engine.time_scale=1.0
	assert(session.attempted_network==0 and session.requests.is_empty())
	print("PASS INDEX_RENDER same genuine geometry/camera/material/transforms across paired renders, original versus indexed buffers, no backend traffic")
	quit(0)
