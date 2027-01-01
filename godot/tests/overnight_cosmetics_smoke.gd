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

func _snap_hands(preview:Control,slot:int)->void:
	# Actual renderer-only anatomy review. This temporary camera edit is in
	# the CI test harness, never in the production player window.
	if folder.is_empty() or DisplayServer.get_name()=="headless":return
	var camera:Camera3D=preview.display_camera
	var prior:=camera.transform
	var prior_size:=camera.size
	var prior_h_offset:=camera.h_offset
	var rigs:Array[Node]=preview.preview_instance.find_children("*","Skeleton3D",true,false)
	var names:=[["wrist.L","hand.L","LeftHand","LeftWrist"],["wrist.R","hand.R","RightHand","RightWrist"]]
	for side in 2:
		var rig:Skeleton3D=null
		var bone:=-1
		for item in rigs:
			var sk:=item as Skeleton3D
			for candidate in names[side]:
				bone=sk.find_bone(candidate)
				if bone>=0:rig=sk;break
			if rig!=null:break
		if rig==null:
			print("HAND_REVIEW_MARKER_NOT_FOUND slot=",slot," side=",side)
			continue
		var center:=rig.to_global(rig.get_bone_global_pose(bone).origin)
		var fingers:=rig.find_bone("finger2-1.L" if side==0 else "finger2-1.R")
		if fingers>=0:center=center.lerp(rig.to_global(rig.get_bone_global_pose(fingers).origin),.42)
		camera.size=.46
		camera.h_offset=0.0
		camera.position=center+Vector3(sin(preview.display_yaw)*3.0,.30,cos(preview.display_yaw)*3.0)
		camera.look_at(center)
		for i in 3:
			await process_frame
			await RenderingServer.frame_post_draw
		var label:="left" if side==0 else "right"
		var image:Image=preview.viewport.get_texture().get_image()
		assert(image.save_png(folder.path_join("overnight-hero-%d-%s-hand.png"%[slot,label]))==OK)
		print("PASS actual wrist close-up slot=",slot," side=",label)
	camera.transform=prior
	camera.size=prior_size
	camera.h_offset=prior_h_offset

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
	assert(storm.batch.instance_count==4 and storm.batch.visible_instance_count==4)
	var arrays:Array=storm.mesh.surface_get_arrays(0)
	assert(arrays[Mesh.ARRAY_VERTEX].size()==360 and arrays[Mesh.ARRAY_INDEX].size()==864)
	assert(model.dust.amount==20 and model.dust.emission_shape==CPUParticles3D.EMISSION_SHAPE_RING)
	var dust_texture:Texture2D=model.dust.mesh.material.albedo_texture
	assert(dust_texture!=null and dust_texture.get_size()==Vector2(64,64))
	var dust_image:=dust_texture.get_image()
	assert(dust_image!=null and dust_image.get_pixel(0,0).a==0.0 and dust_image.get_pixel(32,32).a>.15)
	if DisplayServer.get_name()!="headless":
		# The headless dummy renderer does not retain MultiMesh transforms.
		# Native GL must retain all four transforms, real anchor endpoints and
		# per-instance local alpha, otherwise visual evidence is not accepted.
		for i in 4:
			var transform:Transform3D=storm.batch.get_instance_transform(i)
			assert(transform.origin.distance_to(storm.to_local(storm.starts[i].global_position))<.005)
			assert((transform*Vector3.UP).distance_to(storm.to_local(storm.ends[i].global_position))<.005)
			var alpha:float=storm.batch.get_instance_color(i).a
			assert(alpha>=.23 and alpha<=1.01)
	model.set_process(true)
	storm.set_process(true)
	print("PASS fast lion storm: 9 reusable patterns, four actual anchors, one draw batch, feathered dust, original 7.8s levitation")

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
	assert(hero.preview.model_path==ASSET.HERO_PATHS[0])
	assert(hero.roster.get_child_count()==5)
	var portrait_ids:Dictionary={}
	for i in 4:
		var portrait:Texture2D=hero.roster.get_child(i).icon
		assert(portrait!=null and portrait.get_size()==Vector2(128,128))
		portrait_ids[portrait.get_instance_id()]=true
	assert(portrait_ids.size()==4,"Each roster slot must show its actual distinct portrait")
	var before:=hero.snapshot.duplicate(true)
	var last_view:Control=hero.preview
	for slot in [1,2,3]:
		hero._choose_slot(slot)
		await _wait_model(hero)
		await _settle()
		assert(not is_instance_valid(last_view),"Prior avatar/viewport retained")
		var preview:=hero.preview
		assert(preview.model_path==ASSET.HERO_PATHS[slot] and preview.on_foot and preview.supports_walk())
		assert(preview.preview_instance.find_children("*","Skeleton3D",true,false).size()>=1)
		assert(preview.showroom.find_children("*","MeshInstance3D",true,false).size()==13)
		assert(preview.viewport.own_world_3d and root.disable_3d)
		var facing:Vector3=preview.model_facing.global_basis*ASSET.hero_authored_front(preview.model_path)
		var toward:Vector3=preview.display_camera.global_position-preview.model_facing.global_position
		toward.y=0
		assert(facing.normalized().dot(toward.normalized())>.90,"Preview model not oriented toward default camera")
		assert(str(preview.loop_clip).contains("HeroIdle"))
		assert(hero.snapshot==before and _button(hero,"استقبال الرفيق مجانًا")==null)
		hero._action("recruit")
		assert(fake.calls.size()==1,"Preview slot made a readiness request")
		if slot==2:
			var fx:Node3D=preview.preview_instance.find_child("WolfSwordElectricity",true,false)
			assert(fx!=null and fx.starts.size()==1 and fx.ends.size()==1,"Wolf arc missing actual model anchors")
			await create_timer(.2).timeout
			assert(fx.starts[0].global_position.distance_to(fx.ends[0].global_position)>.01)
			assert(fx.mesh.get_surface_count()==1 and fx.blade_sheath)
			var geometry:Array=fx.mesh.surface_get_arrays(0)
			var vertices:PackedVector3Array=geometry[Mesh.ARRAY_VERTEX]
			var a:Vector3=fx.to_local(fx.starts[0].global_position)
			var b:Vector3=fx.to_local(fx.ends[0].global_position)
			var direction:Vector3=b-a
			var axis:Vector3=direction.normalized()
			var outside:=0
			for vertex in vertices:
				var along:float=(vertex-a).dot(axis)
				var radial:float=(vertex-a-axis*along).length()
				assert(along>-.04 and along<direction.length()+.04 and radial<.13,"Sword FX must stay near blade, not character")
				if radial>.04:outside+=1
			assert(outside>vertices.size()/3 and vertices.size()>900,"Visible branched arcs must leave the buried blade axis")
		await _snap("overnight-hero-%d-idle"%slot)
		await _snap_hands(preview,slot)
		assert(preview.toggle_walk() and str(preview.loop_clip).contains("HeroWalk"))
		await create_timer(.25).timeout
		await _snap("overnight-hero-%d-walk"%slot)
		last_view=preview
	hero.close()
	await _settle()
	assert(not root.disable_3d and not is_instance_valid(last_view) and fake.calls.size()==1)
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
	print("PASS local integration of three preview-only avatars, isolated sword FX, fixed lion base / animated palace, own-only reversible trial, unchanged receipts and no network actions")
	quit()
