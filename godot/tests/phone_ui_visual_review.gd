extends SceneTree
## Actual production scenes at the reported Android device's portrait size
## and Arabic *system* locale. A local server-shaped test receipt only.
var scene:Node3D
var folder:String
var geometry_only:=false

func _initialize()->void:
	call_deferred("_run")

func _snap(file:String)->void:
	if geometry_only:
		await process_frame
		return
	for i in 4:
		await process_frame
		await RenderingServer.frame_post_draw
	var frame:=root.get_texture().get_image()
	assert(frame.get_size()==Vector2i(720,1600),"portrait screenshot must be actual 720×1600")
	assert(frame.save_png(folder.path_join(file))==OK)
	print("Actual Arabic-system phone portrait: ",file)

func _render_sample(label:String)->void:
	# Same camera, same actual Godot production scene; collect rendering
	# counters at a completed draw, not from the headless dummy renderer.
	for i in 2:
		await process_frame
		await RenderingServer.frame_post_draw
	var rid:=root.get_viewport_rid()
	var vp:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
	var shadow:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW
	var primitives:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
	var calls:=RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME
	var started:=Time.get_ticks_usec()
	await process_frame
	await RenderingServer.frame_post_draw
	print("RENDER_PROFILE ",label,
		" visible_primitives=",RenderingServer.viewport_get_render_info(rid,vp,primitives),
		" visible_draw_calls=",RenderingServer.viewport_get_render_info(rid,vp,calls),
		" shadow_primitives=",RenderingServer.viewport_get_render_info(rid,shadow,primitives),
		" shadow_draw_calls=",RenderingServer.viewport_get_render_info(rid,shadow,calls),
		" software_render_frame_wall_ms=",float(Time.get_ticks_usec()-started)/1000.0)

func _profile_orchards(groves:Node3D)->void:
	if geometry_only:return
	# Control sample is the exact 245 grove policy: same 84 transforms,
	# same material and casts, one whole-valley batch per component,
	# original scanned olives at all distances. No changes to camera,
	# HUD, palace, terrain, workers or other scene geometry.
	var baseline:=Node3D.new()
	baseline.name="TestOnly245WholeValleyBatch"
	groves.get_parent().add_child(baseline)
	for group in groves.get_children():
		var kind:int=group.get_meta("species_kind")
		var points:Array[Transform3D]=[]
		points.assign(group.get_meta("authored_tree_placements"))
		if kind==0:
			scene._orchard_import_batch(baseline,scene.REFERENCE_TREE,points,1.0,true,.30,0.0,0.0)
		elif kind==3:
			scene._orchard_import_batch(baseline,scene.PALM_LOD,points,.84,true,.55,0.0,0.0)
		else:
			scene._orchard_mesh_batch(baseline,scene._orchard_tree_mesh(kind+4),points,true,.55)
	groves.hide()
	await _render_sample("245_control_whole_valley_batches")
	baseline.free()
	groves.show()
	await _render_sample("optimized_spatial_batches_and_olive_lod")

func _check_arc(arc:Control)->void:
	assert(arc.is_open(),"real scene contextual arc unexpectedly closed")
	assert(arc.get_global_rect().size.distance_to(root.get_visible_rect().size)<.1)
	assert(not arc.is_layout_rtl())
	for i in arc._cards.size():
		var card:Control=arc._cards[i]
		var b:Rect2=arc.layout_boxes[i]
		var physical:Rect2=card.get_global_rect()
		assert(physical.position.distance_to(b.position)<.1 and physical.size.distance_to(b.size)<.1,"actual rendered card does not match visible layout")
		assert(arc.safe_rect.encloses(physical))
		for child in card.get_children():
			assert(physical.grow(.1).encloses(child.get_global_rect()),"icon/text clipped beyond action's real rectangle")

func _check_hud(hud:Control,keys:Array)->void:
	assert(not hud.is_layout_rtl(),"HUD still mirrors Arabic OS coordinates")
	var s:Rect2=hud.buttons.settings.get_global_rect()
	assert(s.position.x>=hud.size.x-82*hud.unit and hud.hud_top.encloses(s),"settings and resource columns overlap")
	for i in keys.size():
		var r:Rect2=hud.buttons[keys[i]].get_global_rect()
		assert(hud.hud_bottom.encloses(r) and absf(r.position.x-hud.size.x*i/5.0)<.1,"footer icon is cropped/missing")

func _receipt()->Dictionary:
	var plots:Array=[]
	plots.resize(100)
	plots[44]={"seat":44,"name":"القاضي","homeTier":4,"farmTier":1,"expanded":true}
	var price:={"gold":80,"wood":60,"stone":50,"marble":5}
	var definitions:={"farm":{"resource":"wheat","capacity":100,"unitsPerMinute":5},"marble":{"resource":"marble","capacity":30,"unitsPerMinute":1},"mine":{"resource":"gold","capacity":60,"unitsPerMinute":2},"wood":{"resource":"wood","capacity":120,"unitsPerMinute":4},"stone":{"resource":"stone","capacity":90,"unitsPerMinute":3}}
	var sites:Dictionary={}
	for key in definitions:
		var d:Dictionary=definitions[key].duplicate()
		d.merge({"workers":0,"active":false,"stock":0,"unlocked":true,"nextTickAtMs":null})
		sites[key]=d
	return {"schemaVersion":2,"capacity":100,"npcHomes":20,"villageId":"village-000001","villageName":{"ar":"عين الوادي","en":"Ayn Al-Wadi"},"revision":4,"memberCount":1,"ownSeat":44,"ownRevision":4,"serverTimeMs":1700000000000,"resources":{"gold":185,"wood":40,"stone":17,"marble":60,"wheat":0},"plots":plots,"catalog":{"home":[price,price,price,price,price],"farm":[price,price,price],"expand":price,"production":{"hireGold":30,"maxWorkers":5,"sites":definitions}},"production":{"hiredWorkers":0,"availableWorkers":0,"sites":sites}}

func _run()->void:
	geometry_only=OS.get_environment("LOTV_PHONE_UI_GEOMETRY_ONLY")=="1"
	folder=OS.get_environment("LOTV_VISUAL_REVIEW_DIR")
	if folder.is_empty():folder="/tmp/lotv-phone-ui"
	DirAccess.make_dir_recursive_absolute(folder)
	TranslationServer.set_locale("ar_SA")
	root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size=Vector2i(720,1280)
	root.size=Vector2i(720,1600)
	await process_frame
	await process_frame
	assert(root.get_visible_rect().size.distance_to(Vector2(720,1600))<.1)
	scene=load("res://scenes/strategy/live_village.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	scene.language="ar"
	scene._strategy_ready(_receipt())
	await process_frame
	assert(scene.private_view)
	var fixed:Control=scene.private_court
	_check_hud(fixed,["heroes","tasks","village","market","bag"])
	var groves:Node3D=fixed.estate.get_node("HistoricalEstateCountryside/DistantCultivatedGroves")
	var orchard_batches:=groves.find_children("*","MultiMeshInstance3D",true,false)
	assert(groves.get_child_count()==4 and orchard_batches.size()>=4)
	for batch in orchard_batches:
		assert(batch.multimesh.instance_count>0 and batch.multimesh.instance_count<=batch.get_parent().get_meta("authored_tree_placements").size())
		if not geometry_only:
			for i in batch.multimesh.instance_count:
				assert(batch.multimesh.get_instance_transform(i).is_equal_approx(batch.get_meta("authored_placements")[i]),"GPU orchard transform mismatch")
	await _profile_orchards(groves)
	await _snap("40-phone-ar-private-terrace-overview.png")
	fixed.focus_region("keep")
	await _snap("41-phone-ar-private-keep-close.png")
	fixed.focus_region("marble")
	await process_frame
	fixed.select_region("marble")
	await process_frame
	_check_hud(fixed,["heroes","tasks","village","market","bag"])
	_check_arc(fixed.arc)
	await _snap("36-phone-ar-private-workshop-arc.png")
	fixed._close_modal()
	scene._show_village()
	await process_frame
	_check_hud(scene.outdoor_royal_hud,["heroes","tasks","castle","market","bag"])
	await _snap("37-phone-ar-outdoor-hud.png")
	var npc:Dictionary={}
	for landmark in scene.landmarks:
		if landmark.kind=="resident":
			npc=landmark
			break
	assert(not npc.is_empty())
	var npc_position:Vector3=npc.node.global_position
	var right:=Vector3(cos(scene.VILLAGE_YAW),0,-sin(scene.VILLAGE_YAW))
	# Put the resident's home left of center as in the user's real screenshot.
	scene.desired_focus=npc_position+right*4.0
	scene.desired_distance=28.0
	scene._sync_camera(1.0)
	var projected:Vector2=scene.camera.unproject_position(npc.node.global_transform*npc.bounds.get_center())
	assert(projected.x<420 and projected.x>0)
	scene._pick(projected)
	assert(scene.selected_landmark.kind=="resident")
	await process_frame
	_check_arc(scene.outdoor_arc)
	await _snap("38-phone-ar-resident-arc.png")
	scene.outdoor_arc._dismiss()
	var reserve:Vector3=scene.relocation_plots[79]
	scene.desired_focus=reserve+right*2.0
	scene.desired_distance=40.0
	scene._sync_camera(1.0)
	scene._pick(scene.camera.unproject_position(reserve+Vector3(0,.08,0)))
	assert(scene.selected_landmark.kind=="relocation")
	await process_frame
	_check_arc(scene.outdoor_arc)
	await _snap("39-phone-ar-empty-site-arc.png")
	print("PASS production phone Arabic-system 720x1600: workshop and residence/reserve icons, complete HUD; ","geometry only" if geometry_only else "actual rendered images")
	quit(0)
