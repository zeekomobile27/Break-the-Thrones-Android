extends "res://tests/market_live_smoke.gd"
## End-to-end through the actual hero roster and live-store entry, using
## fixture-only account receipts. No real account, no live service writes.
const HERO=preload("res://scripts/strategy/hero_panel.gd")
const ASSET=preload("res://scripts/strategy/overnight_assets.gd")
class HeroSession extends Node:
	var calls:Array[Dictionary]=[]
	func hero_request(req:Dictionary)->Dictionary:
		calls.append(req.duplicate())
		await get_tree().process_frame
		return {"ok":true,"hero":{"schemaVersion":1,"hero":"road-companion","revision":1,"serverTimeMs":1800000000000,"homeTier":3,"minimumHome":2,"chapterComplete":true,"recruitAvailable":false,"level":1,"maxLevel":3,"lockedCompanions":2,"training":null,"trainingDurationMs":1200000,"receipt":null}}

var folder:=""
func _settle()->void:
	for i in 4:await process_frame

func _wait_model(panel:Control)->void:
	var deadline:=Time.get_ticks_msec()+20000
	while Time.get_ticks_msec()<deadline:
		if is_instance_valid(panel.preview) and panel.preview.ready_for_display:return
		await create_timer(.07).timeout
	assert(false,"Actual selected hero failed to load")

func _snap(name:String)->void:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw
	assert(root.get_texture().get_image().save_png(folder.path_join(name+".png"))==OK)

func _lion_storm_timing(model:Node3D,view:Control)->void:
	# Drive the actual selected model at identical fixed deltas. This tests
	# strike cadence independent of how slowly a software GL runner renders.
	var storm:Node3D=model.lightning
	var original_base:Transform3D=model.base.transform
	var original_body:Transform3D=model.palace.transform
	var original_camera:Transform3D=view.camera.transform
	var start:float=model.elapsed
	var center:float=model.float_center
	var height:float=model.bob_height
	var shape_ids:Dictionary={}
	var alpha_min:=1.0
	var alpha_max:=0.0
	var changes:int=storm.shape_updates
	model.set_process(false)
	storm.set_process(false)
	for i in 468:
		model._process(1.0/60.0)
		storm._process(1.0/60.0)
		shape_ids[storm.mesh.get_instance_id()]=true
		var expected:=center+sin((start+float(i+1)/60.0)*TAU/7.8)*height
		assert(absf(model.floating.position.y-expected)<.0001,"Levitation cadence changed")
		for arc in 4:
			var brightness:float=storm._flash_intensity(arc)
			alpha_min=minf(alpha_min,brightness)
			alpha_max=maxf(alpha_max,brightness)
	assert(model.base.transform.is_equal_approx(original_base) and model.palace.transform.is_equal_approx(original_body))
	assert(view.camera.transform.is_equal_approx(original_camera))
	assert(shape_ids.size()==9 and storm.shape_updates-changes>78 and storm.shape_updates-changes<190)
	assert(alpha_min>=.23 and alpha_max>.94)
	assert(storm.body==model.palace and storm.body_paths.size()==7 and storm.segment_count==56)
	assert(storm.batch.instance_count==60 and storm.batch.visible_instance_count==60)
	assert(storm.get_child_count()==1 and storm.visual is MultiMeshInstance3D)
	assert(storm.batch.custom_aabb.encloses(model.bounds))
	# The centerlines cover the lion in all azimuth quadrants from the rock
	# to the mane, and are kept precisely attached to the moving palace.
	var quadrants:Dictionary={}
	var y_min:=INF
	var y_max:=-INF
	var index:=4
	for path:Array in storm.body_paths:
		for p:Vector3 in path:
			quadrants[Vector2i(1 if p.x>=0.0 else -1,1 if p.z>=0.0 else -1)]=true
			y_min=minf(y_min,p.y)
			y_max=maxf(y_max,p.y)
		for j in path.size()-1:
			var transform:Transform3D=storm.pose_transforms[index]
			# _process() samples at 30Hz; slow levitation can move by at most
			# a tiny additional fraction of the model between two poses.
			assert(transform.origin.distance_to(storm.to_local(model.palace.to_global(path[j])))<model.footprint*.002)
			assert((transform*Vector3.UP).distance_to(storm.to_local(model.palace.to_global(path[j+1])))<model.footprint*.002)
			assert(storm.pose_alphas[index]>=.32 and storm.pose_alphas[index]<=1.0)
			index+=1
	assert(quadrants.size()==4 and y_min<.26 and y_max>1.69 and index==60)
	var arrays:Array=storm.mesh.surface_get_arrays(0)
	assert(arrays[Mesh.ARRAY_VERTEX].size()==280 and arrays[Mesh.ARRAY_INDEX].size()==672)
	assert(model.dust.amount==20 and model.dust.emission_shape==CPUParticles3D.EMISSION_SHAPE_RING)
	var dust_texture:Texture2D=model.dust.mesh.material.albedo_texture
	assert(dust_texture!=null and dust_texture.get_size()==Vector2(64,64))
	var dust_image:=dust_texture.get_image()
	assert(dust_image!=null and dust_image.get_pixel(0,0).a==0.0 and dust_image.get_pixel(32,32).a>.15)
	if DisplayServer.get_name()!="headless":
		# The headless dummy renderer does not retain MultiMesh transforms.
		# Native GL must retain all four transforms, real anchor endpoints and
		# per-instance local alpha, otherwise visual evidence is not accepted.
		for i in 60:
			var transform:Transform3D=storm.batch.get_instance_transform(i)
			assert(transform.is_equal_approx(storm.pose_transforms[i]))
			if i>=4:continue
			assert(transform.origin.distance_to(storm.to_local(storm.starts[i].global_position))<.005)
			assert((transform*Vector3.UP).distance_to(storm.to_local(storm.ends[i].global_position))<.005)
			var alpha:float=storm.batch.get_instance_color(i).a
			assert(alpha>=.23 and alpha<=1.01)
	model.set_process(true)
	storm.set_process(true)
	print("PASS fast lion storm: 9 reusable patterns, four actual gap/crown anchors + 56 surface segments, one draw batch, feathered dust, original 7.8s levitation")

func _lion_storm_frames(model:Node3D)->void:
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	# Capture a compact sequence at consecutive discharge states from the real
	# store viewport. Leave the UI and camera unchanged. Wait long enough for
	# the actual particle system to warm up first, even on slow GL runners.
	await create_timer(.6).timeout
	var storm:Node3D=model.lightning
	storm.set_process(false)
	model.set_process(false)
	for i in 4:
		model._process(.055)
		storm._process(.055)
		await process_frame
		await RenderingServer.frame_post_draw
		assert(root.get_texture().get_image().save_png(folder.path_join("overnight-lion-storm-%d.png"%i))==OK)
	model.set_process(true)
	storm.set_process(true)

func _button(node:Node,caption:String)->Button:
	if node is Button and node.text==caption:return node
	for child in node.get_children():
		var found:=_button(child,caption)
		if found!=null:return found
	return null

func _run()->void:
	TranslationServer.set_locale("ar_SA")
	root.size=Vector2i(720,1600)
	folder=OS.get_environment("LOTV_OVERNIGHT_VISUAL_DIR")
	if not folder.is_empty():DirAccess.make_dir_recursive_absolute(folder)
	for path in ASSET.HERO_PATHS:assert(ResourceLoader.exists(path),"Required hero missing: "+path)
	assert(ASSET.lion_available())
	var fake:=HeroSession.new()
	root.add_child(fake)
	var hero:=HERO.new()
	root.add_child(hero)
	hero.open_for(fake,"ar")
	await _wait_model(hero)
	await _settle()
	assert(hero.preview.slot==0 and hero.preview.ready_for_display)
	assert(hero.roster.get_child_count()==5)
	var portrait_ids:Dictionary={}
	for i in 4:
		var roster_texture:Texture2D=hero.roster.get_child(i).icon
		assert(roster_texture!=null and roster_texture.get_size()==Vector2(128,128))
		portrait_ids[roster_texture.get_instance_id()]=true
	assert(portrait_ids.size()==4,"Each roster slot must show its actual distinct portrait")
	var before:=hero.snapshot.duplicate(true)
	var selected:Control=hero.preview
	var hall:Node3D=selected.hall
	var captures:int=selected.hall_capture_count
	for slot in 4:
		hero._choose_slot(slot)
		await _wait_model(hero)
		await _settle()
		assert(hero.preview==selected and selected.slot==slot and selected.ready_for_display)
		assert(selected.hall==hall and selected.hall_capture_count==captures)
		assert(selected.find_children("*","Skeleton3D",true,false).is_empty())
		assert(selected.hall.find_children("*","MeshInstance3D",true,false).size()==13)
		assert(selected.hall_viewport.own_world_3d and root.disable_3d)
		assert(hero.snapshot==before)
		if slot>0:
			assert(_button(hero,"استقبال الرفيق مجانًا")==null)
			hero._action("recruit")
			assert(fake.calls.size()==1,"Preview slot made a readiness request")
		selected.set_motion_active(false)
		selected.portrait_material.set_shader_parameter("motion_time",.11)
		await _snap("overnight-portrait-%d-phase0"%slot)
		selected.portrait_material.set_shader_parameter("motion_time",.87)
		await _snap("overnight-portrait-%d-phase1"%slot)
		selected.set_motion_active(true)
	hero.trial_unlock_button.pressed.emit()
	await _settle()
	assert(hero.trial_claimed and not hero.trial_attack_button.disabled and hero.snapshot==before and fake.calls.size()==1)
	hero.close()
	await _settle()
	assert(not root.disable_3d and not is_instance_valid(selected) and not is_instance_valid(hall) and fake.calls.size()==1)
	hero.queue_free()
	fake.queue_free()
	await _settle()
	var data:=_fixture()
	data.plots[45]={"seat":45,"name":"Unaffected neighbor","homeTier":3,"farmTier":0,"expanded":false}
	data.memberCount=2
	var scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	var server:=TestSession.new()
	server.verified=true
	scene.add_child(server)
	scene.session=server
	scene.boot_snapshot=data.duplicate(true)
	root.add_child(scene)
	await _settle()
	assert(scene.world_ready and scene.private_view and scene.snapshot==data)
	var neighbor:Node3D=scene.lots[45].residence
	var neighbor_keep:Node3D=neighbor.get_node("ReceiptCastleAppearance")
	var original_resources:Dictionary=scene.snapshot.resources.duplicate(true)
	scene._open_store()
	await _settle()
	scene.store_panel._choose(2)
	await _settle()
	var preview_button:=_button(scene.store_panel,"معاينة الزينة")
	assert(preview_button!=null and not preview_button.disabled)
	preview_button.pressed.emit()
	await _settle()
	var modal:Control=scene.lion_preview_panel
	assert(modal.visible and scene._production_overlay_open() and root.disable_3d)
	assert(modal.model!=null and not modal.apply_button.disabled)
	var model:Node3D=modal.model
	var base:Transform3D=model.base.transform
	var body_y:float=model.floating.position.y
	await create_timer(.4).timeout
	assert(model.base.transform.is_equal_approx(base),"Base moved")
	assert(absf(body_y-model.floating.position.y)>.001,"Palace did not levitate")
	assert(model.lightning.starts.size()==4 and model.lightning.ends.size()==4)
	var crown_start:Node3D=model.palace.find_child("LionCrownArcStart",true,false)
	var crown_end:Node3D=model.palace.find_child("LionCrownArcEnd",true,false)
	if crown_start!=null and crown_end!=null:
		assert(model.lightning.starts[3]==crown_start and model.lightning.ends[3]==crown_end)
		print("PASS actual lion crown anchors imported and linked")
	assert(model.dust.amount==20 and model.lightning.mesh.get_surface_count()==1)
	_lion_storm_timing(model,modal)
	assert(model.thunder.stream is AudioStreamWAV and model.thunder.stream.get_length()>1.5 and model.thunder.volume_db< -15.0)
	await _lion_storm_frames(model)
	await _snap("overnight-lion-store")
	modal.apply_button.pressed.emit()
	await _settle()
	assert(not modal.visible and not root.disable_3d and scene.local_lion_test_seat==44)
	assert(scene.snapshot==data and scene.snapshot.resources==original_resources and server.requests.is_empty())
	assert(scene.lots[45].residence==neighbor and neighbor.get_node("ReceiptCastleAppearance")==neighbor_keep)
	var own:=scene.lots[44].residence as Node3D
	assert(own.has_node("FloatingLionDecoration") and own.has_node("LionMarbleCourtyard"))
	var tile:MeshInstance3D=own.get_node("LionMarbleCourtyard")
	assert(tile.mesh.get_surface_count()==2)
	# The actual wall generator has interior ground top .06 and entry
	# paving top .1025. The marble must be above both, never hidden.
	assert(tile.get_aabb().end.y>.1025 and tile.get_aabb().position.y>.1025)
	assert(is_equal_approx(own.get_node("FloatingLionDecoration").position.y,tile.get_aabb().end.y))
	var marble:=tile.mesh.surface_get_material(1) as StandardMaterial3D
	assert(marble!=null and marble.albedo_texture!=null and marble.normal_texture!=null and marble.roughness_texture!=null)
	assert(own.get_children().any(func(n):return n.has_meta("distant_architecture_kind") and n.get_meta("distant_architecture_kind")=="walls"))
	assert(scene.private_court.estate.keep_root.has_node("FloatingLionDecoration"))
	var estate_tile:MeshInstance3D=scene.private_court.estate.keep_root.get_node("LionMarbleCourtyard")
	assert(estate_tile.get_aabb().end.y>.1025)
	assert(is_equal_approx(scene.private_court.estate.keep_root.get_node("FloatingLionDecoration").position.y,estate_tile.get_aabb().end.y))
	var outdoor_lion:Node3D=own.get_node("FloatingLionDecoration")
	var fitted:AABB=outdoor_lion.transform*outdoor_lion.bounds
	assert(absf(outdoor_lion.rotation.y-scene.VILLAGE_YAW)<.001 and maxf(fitted.size.x,fitted.size.z)<8.9)
	await _snap("overnight-lion-estate")
	scene._show_village()
	await _settle()
	assert(own.is_visible_in_tree() and not scene.private_court.estate.is_visible_in_tree())
	await _snap("overnight-lion-village")
	# An authoritative refresh does not manufacture a second decoration or
	# alter the same-level original neighbor plot.
	scene._strategy_ready(data.duplicate(true))
	await _settle()
	assert(scene.lots[44].residence==own and scene.lots[45].residence==neighbor)
	scene._open_store()
	scene.store_panel._choose(2)
	await _settle()
	_button(scene.store_panel,"معاينة الزينة").pressed.emit()
	await _settle()
	assert(modal.enabled_now)
	modal.apply_button.pressed.emit()
	await _settle()
	assert(scene.local_lion_test_seat==-1 and scene.lots[44].residence.has_node("ReceiptCastleAppearance"))
	assert(not scene.lots[44].residence.has_node("FloatingLionDecoration") and not scene.lots[44].residence.has_node("LionMarbleCourtyard"))
	assert(scene.private_court.estate.keep_root.has_node("ReceiptCastleAppearance") and not scene.private_court.estate.keep_root.has_node("LionMarbleCourtyard"))
	assert(scene.snapshot==data and server.requests.is_empty())
	scene._signed_out()
	assert(scene.local_lion_test_seat==-1)
	print("PASS local integration of four living portraits, fixed lion base / animated palace, own-only reversible trial, unchanged receipts and no network actions")
	quit()
