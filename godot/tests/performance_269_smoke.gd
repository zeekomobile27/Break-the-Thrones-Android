extends "res://tests/private_castle_smoke.gd"
## Actual packed geometry and live entry, fixture-only requests.
class LocalSession extends VillageSession:
	var hero_calls:=0
	var strategy_calls:=0
	var outbound:=0
	func _ready()->void:pass
	func restore(_strategy_first:bool=false)->void:
		outbound+=1
		push_error("Performance fixture may not restore a real session")
	func strategy_request(_action:Dictionary)->void:strategy_calls+=1
	func _post(_url:String,_body:String,_headers_value:PackedStringArray)->Dictionary:
		outbound+=1
		push_error("Performance fixture may not contact an external service")
		return {"ok":false,"error":"LOCAL_ONLY"}
	func hero_request(req:Dictionary)->Dictionary:
		hero_calls+=1
		assert(req.action=="open")
		await get_tree().process_frame
		return {"ok":true,"hero":{"schemaVersion":1,"hero":"road-companion","revision":1,"serverTimeMs":1800000000000,"homeTier":3,"minimumHome":2,"chapterComplete":true,"recruitAvailable":false,"level":1,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":1200000,"receipt":null}}

const SHOWROOM=preload("res://scripts/strategy/hero_showroom.gd")

func _tick_frames(n:int)->void:
	for i in n:await process_frame

func _pose_component_review(estate:Node3D)->void:
	var rows:Array[Dictionary]=[]
	for worker in estate.production_workers.values():rows.append({"record":worker,"seated":false})
	for worker in estate.court_residents:
		if worker.role!="walk":rows.append({"record":worker,"seated":false})
	for seat in estate.seated_residents:rows.append({"record":seat,"seated":true})
	assert(rows.size()==8)
	estate.legacy_full_pose_refresh_review=false
	var compared:=0
	for row in rows:
		var sk:Skeleton3D=row.record.skeleton
		for sample in [0.0,.15,.5,1.8,2.3,3.5,4.9,5.49]:
			estate.legacy_component_pose_reset_review=true
			_review_pose_at(estate,row,sample,false)
			var expected:Array[Transform3D]=[]
			for bone in sk.get_bone_count():expected.append(sk.get_bone_global_pose(bone))
			estate.legacy_component_pose_reset_review=false
			_review_pose_at(estate,row,sample,false)
			for bone in sk.get_bone_count():
				assert(sk.get_bone_global_pose(bone)==expected[bone],"Combined native setter changed a bone")
				compared+=1
	var old:Array[int]=[]
	var new:Array[int]=[]
	for pair in 7:
		for legacy in ([true,false] if pair%2==0 else [false,true]):
			estate.legacy_component_pose_reset_review=legacy
			var start:=Time.get_ticks_usec()
			for repeat in 5:_pose_benchmark(estate,rows,false)
			var elapsed:=Time.get_ticks_usec()-start
			if pair>0:
				if legacy:old.append(elapsed)
				else:new.append(elapsed)
	estate.legacy_component_pose_reset_review=false
	old.sort()
	new.sort()
	print("POSE_NATIVE_RESET exact_all_bones=",compared," old_us=",old," optimized_us=",new," median_us=",old[3],"/",new[3]," 960 same poses each, 3 native setters reduced to 1")

func _hall_compare(a:Node3D,b:Node3D)->void:
	assert(a!=b and a.transform==b.transform and a.get_child_count()==b.get_child_count())
	var parts:=0
	for node in a.get_children():
		var other:Node=b.get_node(NodePath(str(node.name)))
		assert(other!=node and other is Node3D and node.transform==other.transform)
		if node is MeshInstance3D:
			assert(other is MeshInstance3D and node.mesh==other.mesh and node.material_override==other.material_override)
			assert(node.cast_shadow==other.cast_shadow and node.layers==other.layers and node.gi_mode==other.gi_mode and node.lod_bias==other.lod_bias)
			parts+=1
		elif node is Light3D:
			assert(other is Light3D and node.light_color==other.light_color and node.light_energy==other.light_energy and node.shadow_enabled==other.shadow_enabled)
	assert(parts==13)

func _hall_cache_review()->void:
	var host:=Node3D.new()
	root.add_child(host)
	var cache:Dictionary={}
	var a:=SHOWROOM.build(host,true,-.3,.73,cache)
	assert(cache.has("scene"))
	var b:=SHOWROOM.build(host,true,-.3,.73,cache)
	_hall_compare(a,b)
	var prior_mesh:Mesh=a.find_children("*","MeshInstance3D",true,false)[0].mesh
	var changed:=SHOWROOM.build(host,true,-.3,.69,cache)
	assert(changed.find_children("*","MeshInstance3D",true,false)[0].mesh!=prior_mesh)
	a.free();b.free();changed.free()
	cache.clear()
	var old:Array[int]=[]
	var new:Array[int]=[]
	for pair in 7:
		for use_cache in ([false,true] if pair%2==0 else [true,false]):
			var local_cache:Dictionary={}
			var first:=SHOWROOM.build(host,true,-.3,.73,local_cache if use_cache else null)
			first.free()
			var start:=Time.get_ticks_usec()
			for i in 6:
				var hall:=SHOWROOM.build(host,true,-.3,.73,local_cache if use_cache else null)
				hall.free()
			var elapsed:=Time.get_ticks_usec()-start
			if pair>0:
				if use_cache:new.append(elapsed)
				else:old.append(elapsed)
		old.sort()
		new.sort()
	print("SHOWROOM_REUSE exact_mesh_material_ids_and_transform=13 old_us=",old," cached_us=",new," median_us=",old[3],"/",new[3]," six same-pose slot switches each")
	host.free()

func _run()->void:
	root.size=Vector2i(720,1600)
	TranslationServer.set_locale("ar_SA")
	await process_frame
	var scene:Node3D=load("res://scenes/strategy/live_village.tscn").instantiate()
	var session:=LocalSession.new()
	session.verified=true
	scene.add_child(session)
	scene.session=session
	var sites:=["farm","marble","mine","wood","stone"]
	var data:=_receipt(5,2,true,_production(sites,sites))
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await _tick_frames(3)
	assert(scene.world_ready and scene.private_view and session.outbound==0)
	var estate:Node3D=scene.private_court.estate
	_pose_component_review(estate)
	_hall_cache_review()
	var old_quality:float=root.scaling_3d_scale
	var old_msaa:=root.msaa_3d
	var original_snapshot:Dictionary=scene.snapshot.duplicate(true)
	var camera:Transform3D=scene.private_court.estate_camera.global_transform
	# Actual user entry opens the opaque hero window. It disables only the
	# world, while the roster, preview and local authenticated session stay live.
	scene.legacy_covered_world_motion_review=true
	scene.private_court._hud_pressed("heroes")
	var panel:Control=scene.private_court.hero_panel
	var until:=Time.get_ticks_msec()+20000
	while not is_instance_valid(panel.preview) or not panel.preview.ready_for_display:
		assert(Time.get_ticks_msec()<until)
		await create_timer(.05).timeout
	assert(root.disable_3d and panel.preview.viewport.own_world_3d)
	assert(estate.can_process() and session.can_process() and panel.preview.preview_player.can_process())
	var old_clock:float=estate.horse_clock
	var old_pos:float=panel.preview.preview_player.current_animation_position
	await create_timer(.30).timeout
	assert(estate.horse_clock>old_clock+.20)
	assert(absf(panel.preview.preview_player.current_animation_position-old_pos)>.05)
	scene.legacy_covered_world_motion_review=false
	await _tick_frames(4)
	assert(not estate.can_process() and not scene.root_geometry.can_process())
	var frozen_clock:float=estate.horse_clock
	var frozen_pose:Transform3D=estate.horse_root.transform
	var actor_count:=0
	for player in estate.find_children("*","AnimationPlayer",true,false):
		assert(not player.can_process())
		actor_count+=1
	var anim_before:float=panel.preview.preview_player.current_animation_position
	await create_timer(.30).timeout
	assert(estate.horse_clock==frozen_clock and estate.horse_root.transform==frozen_pose)
	assert(absf(panel.preview.preview_player.current_animation_position-anim_before)>.05)
	assert(session.can_process() and panel.preview.preview_player.can_process())
	assert(scene.snapshot==original_snapshot and session.hero_calls==1 and session.strategy_calls==0 and session.outbound==0)
	print("OPAQUE_HERO actual_hidden_estate_players_suspended=",actor_count," hero_preview_active=true session_active=true")
	panel.close()
	await _tick_frames(4)
	assert(not root.disable_3d and estate.can_process() and not scene.root_geometry.can_process())
	assert(panel._showroom_session_cache.is_empty())
	assert(scene.private_court.estate_camera.global_transform==camera and root.scaling_3d_scale==old_quality and root.msaa_3d==old_msaa)
	await create_timer(.15).timeout
	assert(estate.horse_clock>frozen_clock)
	# Outdoor owner opens actual store -> lion preview. All the old exterior
	# ambient residents/birds stop only while invisible; preview bob continues.
	scene._show_village()
	await _tick_frames(3)
	assert(scene.root_geometry.can_process() and not estate.can_process())
	scene._open_store()
	scene.store_panel._choose(2)
	scene._open_lion_preview()
	await _tick_frames(4)
	assert(root.disable_3d and scene.lion_preview_panel.model!=null)
	assert(not scene.root_geometry.can_process() and not estate.can_process())
	var world_clock:float=scene.clock
	var bird:Transform3D=scene.birds[0].transform
	var lion_elapsed:float=scene.lion_preview_panel.model.elapsed
	var exterior_players:=0
	for player in scene.root_geometry.find_children("*","AnimationPlayer",true,false):
		assert(not player.can_process())
		exterior_players+=1
	await create_timer(.30).timeout
	assert(scene.clock==world_clock and scene.birds[0].transform==bird)
	assert(scene.lion_preview_panel.model.elapsed>lion_elapsed+.2 and session.can_process())
	print("OPAQUE_LION actual_hidden_exterior_players_suspended=",exterior_players," birds_frozen=",scene.birds.size()," isolated_lion_animated=true")
	scene.lion_preview_panel.close()
	await _tick_frames(3)
	assert(not root.disable_3d and scene.root_geometry.can_process() and not estate.can_process())
	await create_timer(.16).timeout
	assert(scene.clock>world_clock and scene.birds[0].transform!=bird)
	assert(scene.snapshot==original_snapshot and session.strategy_calls==0 and session.outbound==0)
	scene.queue_free()
	await _tick_frames(4)
	print("PASS 269 local actual entry: exact pose, hall cache, opaque visual-root suspension, resume, no network or receipt mutation")
	quit(0)
