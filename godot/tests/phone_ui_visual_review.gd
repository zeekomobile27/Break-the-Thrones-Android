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

# A/B comparison on the actual same production scene and frozen same-camera
# geometry. The control restores all v247 olive ranges (full to 48m, its
# original medium scan beyond, no overview scan). The new tier can be looked
# at separately without comparing a different camera, crop or receipt.
func _profile_olive_policy(geometry:Node3D,label:String)->void:
	if geometry_only:return
	var old:Array[Dictionary]=[]
	var process_policy:=geometry.process_mode
	geometry.process_mode=Node.PROCESS_MODE_DISABLED
	var baseline_markers:Array[MeshInstance3D]=[]
	var batched_markers:Array[MultiMeshInstance3D]=[]
	for element in geometry.find_children("*","GeometryInstance3D",true,false):
		if element.has_meta("vacant_marker_transforms"):
			var marker_batch:MultiMeshInstance3D=element
			for matrix in marker_batch.get_meta("vacant_marker_transforms"):
				var marker:=MeshInstance3D.new()
				marker.mesh=marker_batch.multimesh.mesh
				marker.cast_shadow=marker_batch.cast_shadow
				marker.transform=matrix
				marker_batch.get_parent().add_child(marker)
				baseline_markers.append(marker)
			marker_batch.hide()
			batched_markers.append(marker_batch)
			continue
		if element.has_meta("static_decor_source") or element.has_meta("static_decor_batch"):
			old.append({"node":element,"begin":element.visibility_range_begin,"end":element.visibility_range_end,"visible":element.visible})
			element.visible=element.has_meta("static_decor_source")
			continue
		if not element.has_meta("olive_detail"):continue
		old.append({"node":element,"begin":element.visibility_range_begin,"end":element.visibility_range_end,"visible":element.visible})
		var tier:int=element.get_meta("olive_detail")
		if tier==0:
			element.visibility_range_begin=0
			element.visibility_range_end=48.0
		elif tier==1:
			element.visibility_range_begin=48.0
			element.visibility_range_end=0
		else:
			element.hide()
	assert(not old.is_empty())
	await _render_samples("247_"+label+"_control")
	await _snap("51-v247-"+label+"-control.png")
	for marker in baseline_markers:marker.free()
	for batch in batched_markers:batch.show()
	for item in old:
		item.node.visibility_range_begin=item.begin
		item.node.visibility_range_end=item.end
		item.node.visible=item.visible
	await _render_samples("248_"+label+"_three_tiers_batched_decor")
	await _snap("52-v248-"+label+"-three-tiers.png")
	geometry.process_mode=process_policy

func _render_samples(label:String)->void:
	for i in 3:
		await process_frame
		await RenderingServer.frame_post_draw
	var rid:=root.get_viewport_rid()
	var vp:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE
	var shadow:=RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW
	var primitives:=RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME
	var calls:=RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME
	var elapsed:Array[float]=[]
	for i in 7:
		var started:=Time.get_ticks_usec()
		await process_frame
		await RenderingServer.frame_post_draw
		elapsed.append(float(Time.get_ticks_usec()-started)/1000.0)
	elapsed.sort()
	print("RENDER_A_B ",label,
		" visible_primitives=",RenderingServer.viewport_get_render_info(rid,vp,primitives),
		" visible_draw_calls=",RenderingServer.viewport_get_render_info(rid,vp,calls),
		" shadow_primitives=",RenderingServer.viewport_get_render_info(rid,shadow,primitives),
		" shadow_draw_calls=",RenderingServer.viewport_get_render_info(rid,shadow,calls),
		" software_render_median_wall_ms=",elapsed[3],
		" software_render_max_wall_ms=",elapsed[-1])

# Same-camera rendering comparison without modifying the real mesh asset.
# Freeze the ambient poses so an individual facial fiber is the only changed
# item between each pair; real GPU counters measure what the renderer culled.
func _profile_fiber_policy(geometry:Node3D,label:String,close_view:bool)->void:
	if geometry_only:return
	var process_policy:=geometry.process_mode
	geometry.process_mode=Node.PROCESS_MODE_DISABLED
	var old:Array[Dictionary]=[]
	var near_count:=0
	var far_count:=0
	var camera:=root.get_camera_3d()
	assert(camera!=null)
	for item in geometry.find_children("*","MeshInstance3D",true,false):
		if not item.has_meta("strategy_beard_fibers"):continue
		var distance_m:float=camera.global_position.distance_to(item.global_transform*item.get_aabb().get_center())
		var origin_m:float=camera.global_position.distance_to(item.global_position)
		if maxf(distance_m,origin_m)<10.5:near_count+=1
		if minf(distance_m,origin_m)>13.5:far_count+=1
		old.append({"node":item,"end":item.visibility_range_end,"margin":item.visibility_range_end_margin})
		item.visibility_range_end=0.0
		item.visibility_range_end_margin=0.0
	assert(not old.is_empty())
	assert(near_count>0 if close_view else far_count>0,"Expected actual close/far resident distance")
	print("FIBER_PROFILE ",label," near=",near_count," far=",far_count)
	await _render_samples("fiber_"+label+"_full_control")
	await _snap("53-fibers-"+label+"-control.png")
	for saved in old:
		saved.node.visibility_range_end=saved.end
		saved.node.visibility_range_end_margin=saved.margin
	await _render_samples("fiber_"+label+"_distance_budget")
	await _snap("54-fibers-"+label+"-budget.png")
	geometry.process_mode=process_policy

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
	await _profile_olive_policy(fixed.estate,"private-overview")
	await _snap("40-phone-ar-private-terrace-overview.png")
	if not geometry_only:
		await _profile_fiber_policy(fixed.estate,"private-overview",false)
		var saved_target:Vector2=fixed.target
		var saved_width:float=fixed.estate_camera.size
		var walker:Node3D=fixed.estate.court_residents[0].node
		# Use the exact approved camera gesture bounds and fixed perspective,
		# with a foreground resident <10.5m from the camera.
		var toward:=Vector2(sin(scene.VILLAGE_YAW),cos(scene.VILLAGE_YAW))
		fixed.target=Vector2(walker.global_position.x,walker.global_position.z)-toward*5.0
		fixed.estate_camera.size=fixed.ZOOM_MIN
		fixed._sync_estate_camera(1.0)
		await _profile_fiber_policy(fixed.estate,"private-near",true)
		fixed.target=saved_target
		fixed.estate_camera.size=saved_width
		fixed._sync_estate_camera(1.0)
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
	await _profile_olive_policy(scene.root_geometry,"village-own-parcel")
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
